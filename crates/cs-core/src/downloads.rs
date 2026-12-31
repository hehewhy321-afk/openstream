use crate::db::Database;
use crate::models::DownloadTask;
use crate::repo::sanitize_filename;
use anyhow::{anyhow, Context, Result};
use futures_util::StreamExt;
use reqwest::header::{
    HeaderMap, HeaderName, HeaderValue, CONTENT_RANGE, CONTENT_TYPE, ETAG, LAST_MODIFIED, RANGE,
    REFERER,
};
use reqwest::StatusCode;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashMap, VecDeque};
use std::io::{Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicU8, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::fs::File;
use tokio::io::AsyncWriteExt;
use tokio::sync::Notify;
use tokio::task::JoinSet;
use tokio_util::sync::CancellationToken;
use url::Url;
use uuid::Uuid;

const STOP_NONE: u8 = 0;
const STOP_PAUSE: u8 = 1;
const STOP_CANCEL: u8 = 2;

const MIN_CHUNKED_SIZE_BYTES: u64 = 512 * 1024;
const SMALL_CHUNK_SIZE: u64 = 256 * 1024;
const MEDIUM_CHUNK_SIZE: u64 = 2 * 1024 * 1024;
const LARGE_CHUNK_SIZE: u64 = 4 * 1024 * 1024;
const WRITE_BATCH_SIZE: usize = 128 * 1024;
const DB_CHECKPOINT_INTERVAL: Duration = Duration::from_millis(1200);
const METRICS_TICK_INTERVAL: Duration = Duration::from_millis(400);
const MAX_RETRY_ATTEMPTS: usize = 3;

#[derive(Debug)]
struct ExpiredLinkError {
    status: u16,
}

impl std::fmt::Display for ExpiredLinkError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(
            f,
            "Download link expired (HTTP {}). Re-open this title to fetch a fresh link.",
            self.status
        )
    }
}

impl std::error::Error for ExpiredLinkError {}

#[derive(Debug)]
struct StoppedError;

impl std::fmt::Display for StoppedError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Download stopped")
    }
}

impl std::error::Error for StoppedError {}

#[derive(Debug, Clone)]
struct ActiveDownloadHandle {
    cancel_token: CancellationToken,
    stop_signal: Arc<AtomicU8>,
}

#[derive(Debug, Clone, Default)]
struct LiveDownloadMetrics {
    speed_bps: u64,
    eta_secs: Option<u64>,
    active_connections: u32,
    bytes_downloaded: u64,
    total_bytes: Option<u64>,
    percent: f64,
    status: String,
    resumable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DirectResumeState {
    total_bytes: u64,
    chunk_size: u64,
    #[serde(default)]
    etag: Option<String>,
    #[serde(default)]
    last_modified: Option<String>,
    #[serde(default)]
    completed_chunks: BTreeSet<u64>,
    #[serde(default)]
    bytes_downloaded: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct HlsResumeState {
    media_url: String,
    total_segments: usize,
    next_write_index: usize,
    bytes_downloaded: u64,
}

struct SpeedTracker {
    last_tick: Instant,
    last_bytes: u64,
    ema_bps: f64,
}

impl SpeedTracker {
    fn new(initial_bytes: u64) -> Self {
        Self {
            last_tick: Instant::now(),
            last_bytes: initial_bytes,
            ema_bps: 0.0,
        }
    }

    fn sample(&mut self, current_bytes: u64, total_bytes: Option<u64>) -> (u64, Option<u64>) {
        let now = Instant::now();
        let elapsed = now.duration_since(self.last_tick).as_secs_f64();
        if elapsed >= 0.25 {
            let delta = current_bytes.saturating_sub(self.last_bytes) as f64;
            let inst_bps = delta / elapsed;
            if self.ema_bps <= 1.0 {
                self.ema_bps = inst_bps;
            } else {
                self.ema_bps = self.ema_bps * 0.65 + inst_bps * 0.35;
            }
            self.last_tick = now;
            self.last_bytes = current_bytes;
        }
        let speed_bps = self.ema_bps.max(0.0) as u64;
        let eta_secs = match total_bytes {
            Some(total) if total > current_bytes && speed_bps > 0 => {
                Some(((total - current_bytes) as f64 / speed_bps as f64).ceil() as u64)
            }
            Some(total) if current_bytes >= total => Some(0),
            _ => None,
        };
        (speed_bps, eta_secs)
    }
}

struct RunningSlotGuard {
    counter: Arc<AtomicUsize>,
    notify: Arc<Notify>,
}

impl Drop for RunningSlotGuard {
    fn drop(&mut self) {
        self.counter.fetch_sub(1, Ordering::AcqRel);
        self.notify.notify_waiters();
    }
}

#[derive(Clone)]
struct DownloadContext {
    db: Arc<Database>,
    client: reqwest::Client,
    metrics: Arc<Mutex<HashMap<String, LiveDownloadMetrics>>>,
    cancel: CancellationToken,
    stop_signal: Arc<AtomicU8>,
    connections: u32,
}

impl DownloadContext {
    fn is_stopped(&self) -> bool {
        self.cancel.is_cancelled() || self.stop_signal.load(Ordering::Acquire) != STOP_NONE
    }

    #[allow(clippy::too_many_arguments)]
    fn publish_metrics(
        &self,
        task_id: &str,
        status: &str,
        bytes_downloaded: u64,
        total_bytes: Option<u64>,
        percent: f64,
        speed_bps: u64,
        eta_secs: Option<u64>,
        active_connections: u32,
        resumable: bool,
    ) {
        if let Ok(mut guard) = self.metrics.lock() {
            guard.insert(
                task_id.to_string(),
                LiveDownloadMetrics {
                    speed_bps,
                    eta_secs,
                    active_connections,
                    bytes_downloaded,
                    total_bytes,
                    percent,
                    status: status.to_string(),
                    resumable,
                },
            );
        }
    }
}

pub struct DownloadManager {
    db: Arc<Database>,
    client: Arc<std::sync::RwLock<reqwest::Client>>,
    active: Arc<Mutex<HashMap<String, ActiveDownloadHandle>>>,
    metrics: Arc<Mutex<HashMap<String, LiveDownloadMetrics>>>,
    running_count: Arc<AtomicUsize>,
    slot_notify: Arc<Notify>,
}

impl DownloadManager {
    pub fn new(db: Arc<Database>, client: reqwest::Client) -> Self {
        Self {
            db,
            client: Arc::new(std::sync::RwLock::new(client)),
            active: Arc::new(Mutex::new(HashMap::new())),
            metrics: Arc::new(Mutex::new(HashMap::new())),
            running_count: Arc::new(AtomicUsize::new(0)),
            slot_notify: Arc::new(Notify::new()),
        }
    }

    pub fn set_client(&self, client: reqwest::Client) {
        if let Ok(mut guard) = self.client.write() {
            *guard = client;
        }
    }

    fn http_client(&self) -> reqwest::Client {
        self.client
            .read()
            .unwrap_or_else(|p| p.into_inner())
            .clone()
    }

    fn concurrency_settings(&self) -> (usize, u32) {
        let settings = self.db.get_settings().unwrap_or_default();
        let max_concurrent = (settings.max_concurrent_downloads as usize).clamp(1, 6);
        let connections = settings.download_concurrent_connections.clamp(1, 12);
        (max_concurrent, connections)
    }

    pub fn recover_interrupted_tasks(&self) -> Result<usize> {
        self.db.mark_interrupted_downloads_paused()
    }

    pub fn cleanup_sidecar_files(output_path: &str) {
        if output_path.trim().is_empty() {
            return;
        }
        let suffixes = [".part", ".state.json", ".state.json.tmp", ".hls.json", ".hls.json.tmp"];
        for suffix in suffixes {
            let p = PathBuf::from(format!("{output_path}{suffix}"));
            if p.exists() {
                let _ = std::fs::remove_file(&p);
            }
        }
    }

    pub fn list_downloads(&self) -> Result<Vec<DownloadTask>> {
        let mut tasks = self.db.list_downloads()?;
        let live_snapshot = self
            .metrics
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default();

        for task in &mut tasks {
            if let Some(m) = live_snapshot.get(&task.id) {
                if !m.status.is_empty() {
                    task.status = m.status.clone();
                }
                task.bytes_downloaded = m.bytes_downloaded.max(task.bytes_downloaded);
                if m.total_bytes.is_some() {
                    task.total_bytes = m.total_bytes;
                }
                task.percent = m.percent.clamp(0.0, 100.0);
                task.speed_bps = m.speed_bps;
                task.eta_secs = m.eta_secs;
                task.active_connections = m.active_connections;
                task.resumable = task.resumable || m.resumable;
            }
        }
        Ok(tasks)
    }

    pub fn list_active(&self) -> Result<Vec<DownloadTask>> {
        let active_ids: Vec<String> = {
            let guard = self
                .active
                .lock()
                .map_err(|e| anyhow!("DownloadManager lock poisoned: {e}"))?;
            guard.keys().cloned().collect()
        };
        let all = self.list_downloads()?;
        Ok(all
            .into_iter()
            .filter(|t| active_ids.contains(&t.id))
            .collect())
    }

    pub fn pause_download(&self, id: &str) -> Result<DownloadTask> {
        let handle = {
            let guard = self
                .active
                .lock()
                .map_err(|e| anyhow!("DownloadManager lock poisoned: {e}"))?;
            guard.get(id).cloned()
        };
        if let Some(h) = handle {
            h.stop_signal.store(STOP_PAUSE, Ordering::Release);
            h.cancel_token.cancel();
        }

        if let Ok(mut m) = self.metrics.lock() {
            m.remove(id);
        }

        let tasks = self.db.list_downloads()?;
        let mut task = tasks
            .into_iter()
            .find(|t| t.id == id)
            .ok_or_else(|| anyhow!("Download task not found: {id}"))?;

        if task.status == "queued" || task.status == "downloading" {
            task.status = "paused".to_string();
            task.error = None;
            task.speed_bps = 0;
            task.eta_secs = None;
            task.active_connections = 0;
            self.db.upsert_download(&task)?;
        }
        Ok(task)
    }

    pub fn pause_all_downloads(&self) -> Result<usize> {
        let tasks = self.db.list_downloads()?;
        let mut count = 0usize;
        for t in tasks {
            if (t.status == "downloading" || t.status == "queued")
                && self.pause_download(&t.id).is_ok()
            {
                count += 1;
            }
        }
        Ok(count)
    }

    pub fn cancel_download(&self, id: &str) -> Result<()> {
        let handle = {
            let guard = self
                .active
                .lock()
                .map_err(|e| anyhow!("DownloadManager lock poisoned: {e}"))?;
            guard.get(id).cloned()
        };
        if let Some(ref h) = handle {
            h.stop_signal.store(STOP_CANCEL, Ordering::Release);
            h.cancel_token.cancel();
        }
        if let Ok(mut m) = self.metrics.lock() {
            m.remove(id);
        }

        let tasks = self.db.list_downloads()?;
        if let Some(mut task) = tasks.into_iter().find(|t| t.id == id) {
            if task.status == "queued"
                || task.status == "downloading"
                || task.status == "paused"
            {
                task.status = "cancelled".to_string();
                task.speed_bps = 0;
                task.eta_secs = None;
                task.active_connections = 0;
                self.db.upsert_download(&task)?;
            }
            if handle.is_none() {
                Self::cleanup_sidecar_files(&task.output_path);
            }
        }
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn start_download(
        &self,
        title: String,
        episode_name: Option<String>,
        url: String,
        output_dir: &Path,
        headers: Option<HashMap<String, String>>,
        referer: Option<String>,
        poster_url: Option<String>,
    ) -> Result<DownloadTask> {
        tokio::fs::create_dir_all(output_dir).await.with_context(|| {
            format!(
                "Failed to create downloads directory: {}",
                output_dir.display()
            )
        })?;

        let is_hls = is_hls_url(&url);
        let ext = if is_hls {
            "ts"
        } else {
            guess_extension(&url).unwrap_or("mp4")
        };

        let base_name = match &episode_name {
            Some(ep) if !ep.trim().is_empty() => {
                format!("{} - {}", sanitize_filename(&title), sanitize_filename(ep))
            }
            _ => sanitize_filename(&title),
        };
        let output_path = unique_output_path(output_dir, &base_name, ext);
        let headers_map = headers.unwrap_or_default();

        let task = DownloadTask {
            id: Uuid::new_v4().to_string(),
            title,
            episode_name,
            poster_url,
            url: url.clone(),
            output_path: output_path.to_string_lossy().to_string(),
            status: "queued".to_string(),
            bytes_downloaded: 0,
            total_bytes: None,
            percent: 0.0,
            error: None,
            created_at: chrono::Utc::now().timestamp(),
            speed_bps: 0,
            eta_secs: None,
            active_connections: 0,
            resumable: is_hls,
            expired: false,
            headers: headers_map,
            referer,
        };

        self.db.upsert_download(&task)?;
        self.spawn_download_task(task.clone())?;
        Ok(task)
    }

    pub async fn resume_download(&self, id: &str, output_dir: &Path) -> Result<DownloadTask> {
        let tasks = self.db.list_downloads()?;
        let mut task = tasks
            .into_iter()
            .find(|t| t.id == id)
            .ok_or_else(|| anyhow!("Download task not found: {id}"))?;

        if task.status == "downloading" || task.status == "queued" || task.status == "completed" {
            return Ok(task);
        }

        // If an active handle is still shutting down from a recent pause, give it a brief moment
        self.wait_for_inactive(id, Duration::from_millis(800)).await;

        tokio::fs::create_dir_all(output_dir).await.with_context(|| {
            format!(
                "Failed to create downloads directory: {}",
                output_dir.display()
            )
        })?;

        self.ensure_output_path(&mut task, output_dir);
        task.status = "queued".to_string();
        task.error = None;
        task.expired = false;
        task.speed_bps = 0;
        task.eta_secs = None;
        task.active_connections = 0;
        self.db.upsert_download(&task)?;

        self.spawn_download_task(task.clone())?;
        Ok(task)
    }

    pub async fn resume_all_downloads(&self, output_dir: &Path) -> Result<usize> {
        let tasks = self.db.list_downloads()?;
        let mut count = 0usize;
        for t in tasks {
            if t.status == "paused" && self.resume_download(&t.id, output_dir).await.is_ok() {
                count += 1;
            }
        }
        Ok(count)
    }

    pub async fn retry_download(&self, id: &str, output_dir: &Path) -> Result<DownloadTask> {
        let tasks = self.db.list_downloads()?;
        let mut task = tasks
            .into_iter()
            .find(|t| t.id == id)
            .ok_or_else(|| anyhow!("Download task not found: {id}"))?;

        if task.status == "downloading" || task.status == "queued" {
            return Ok(task);
        }

        self.wait_for_inactive(id, Duration::from_millis(800)).await;

        tokio::fs::create_dir_all(output_dir).await.with_context(|| {
            format!(
                "Failed to create downloads directory: {}",
                output_dir.display()
            )
        })?;

        self.ensure_output_path(&mut task, output_dir);

        let part_path = PathBuf::from(format!("{}.part", task.output_path));
        let state_path = PathBuf::from(format!("{}.state.json", task.output_path));
        let hls_state_path = PathBuf::from(format!("{}.hls.json", task.output_path));

        let can_resume_checkpoint = task.status != "cancelled"
            && part_path.exists()
            && (task.bytes_downloaded > 0 || state_path.exists() || hls_state_path.exists());

        if !can_resume_checkpoint {
            Self::cleanup_sidecar_files(&task.output_path);
            task.bytes_downloaded = 0;
            task.total_bytes = None;
            task.percent = 0.0;
        }

        task.status = "queued".to_string();
        task.error = None;
        task.expired = false;
        task.speed_bps = 0;
        task.eta_secs = None;
        task.active_connections = 0;
        self.db.upsert_download(&task)?;

        self.spawn_download_task(task.clone())?;
        Ok(task)
    }

    async fn wait_for_inactive(&self, id: &str, max_wait: Duration) {
        let deadline = Instant::now() + max_wait;
        while Instant::now() < deadline {
            let is_active = self
                .active
                .lock()
                .map(|g| g.contains_key(id))
                .unwrap_or(false);
            if !is_active {
                return;
            }
            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    }

    fn ensure_output_path(&self, task: &mut DownloadTask, output_dir: &Path) {
        if task.output_path.trim().is_empty() {
            let is_hls = is_hls_url(&task.url);
            let ext = if is_hls {
                "ts"
            } else {
                guess_extension(&task.url).unwrap_or("mp4")
            };
            let base_name = match &task.episode_name {
                Some(ep) if !ep.trim().is_empty() => {
                    format!(
                        "{} - {}",
                        sanitize_filename(&task.title),
                        sanitize_filename(ep)
                    )
                }
                _ => sanitize_filename(&task.title),
            };
            task.output_path = unique_output_path(output_dir, &base_name, ext)
                .to_string_lossy()
                .to_string();
        }
    }

    fn spawn_download_task(&self, task: DownloadTask) -> Result<()> {
        let cancel_token = CancellationToken::new();
        let stop_signal = Arc::new(AtomicU8::new(STOP_NONE));
        let handle = ActiveDownloadHandle {
            cancel_token: cancel_token.clone(),
            stop_signal: Arc::clone(&stop_signal),
        };

        {
            let mut guard = self
                .active
                .lock()
                .map_err(|e| anyhow!("DownloadManager lock poisoned: {e}"))?;
            guard.insert(task.id.clone(), handle);
        }

        let (max_concurrent, connections) = self.concurrency_settings();
        let ctx = DownloadContext {
            db: Arc::clone(&self.db),
            client: self.http_client(),
            metrics: Arc::clone(&self.metrics),
            cancel: cancel_token.clone(),
            stop_signal: Arc::clone(&stop_signal),
            connections,
        };
        let active = Arc::clone(&self.active);
        let running_count = Arc::clone(&self.running_count);
        let slot_notify = Arc::clone(&self.slot_notify);
        let mut bg_task = task;

        tokio::spawn(async move {
            ctx.publish_metrics(
                &bg_task.id,
                "queued",
                bg_task.bytes_downloaded,
                bg_task.total_bytes,
                bg_task.percent,
                0,
                None,
                0,
                bg_task.resumable,
            );

            // Wait for an available concurrent download slot
            let _slot_guard = loop {
                if ctx.is_stopped() {
                    break None;
                }
                let current = running_count.load(Ordering::Acquire);
                if current < max_concurrent {
                    if running_count
                        .compare_exchange(
                            current,
                            current + 1,
                            Ordering::AcqRel,
                            Ordering::Acquire,
                        )
                        .is_ok()
                    {
                        break Some(RunningSlotGuard {
                            counter: Arc::clone(&running_count),
                            notify: Arc::clone(&slot_notify),
                        });
                    }
                    continue;
                }
                tokio::select! {
                    _ = ctx.cancel.cancelled() => {
                        break None;
                    }
                    _ = slot_notify.notified() => {}
                }
            };

            if _slot_guard.is_none() || ctx.is_stopped() {
                let signal = ctx.stop_signal.load(Ordering::Acquire);
                if signal == STOP_CANCEL {
                    Self::cleanup_sidecar_files(&bg_task.output_path);
                    bg_task.status = "cancelled".to_string();
                } else {
                    bg_task.status = "paused".to_string();
                }
                bg_task.error = None;
                bg_task.speed_bps = 0;
                bg_task.eta_secs = None;
                bg_task.active_connections = 0;
                let _ = ctx.db.upsert_download(&bg_task);
                if let Ok(mut m) = ctx.metrics.lock() {
                    m.remove(&bg_task.id);
                }
                if let Ok(mut g) = active.lock() {
                    g.remove(&bg_task.id);
                }
                return;
            }

            bg_task.status = "downloading".to_string();
            bg_task.error = None;
            let _ = ctx.db.upsert_download(&bg_task);

            let headers_map = bg_task.headers.clone();
            let referer_owned = bg_task.referer.clone();
            let is_hls = is_hls_url(&bg_task.url);

            let res = if is_hls {
                download_hls_segments(
                    &ctx,
                    &mut bg_task,
                    &headers_map,
                    referer_owned.as_deref(),
                )
                .await
            } else {
                download_direct(
                    &ctx,
                    &mut bg_task,
                    &headers_map,
                    referer_owned.as_deref(),
                )
                .await
            };

            bg_task.speed_bps = 0;
            bg_task.eta_secs = None;
            bg_task.active_connections = 0;

            match res {
                Ok(()) => {
                    bg_task.status = "completed".to_string();
                    bg_task.percent = 100.0;
                    bg_task.error = None;
                    bg_task.expired = false;
                }
                Err(err) => {
                    let signal = ctx.stop_signal.load(Ordering::Acquire);
                    if signal == STOP_PAUSE {
                        bg_task.status = "paused".to_string();
                        bg_task.error = None;
                    } else if signal == STOP_CANCEL || ctx.cancel.is_cancelled() {
                        Self::cleanup_sidecar_files(&bg_task.output_path);
                        bg_task.status = "cancelled".to_string();
                        bg_task.error = None;
                    } else if err.downcast_ref::<ExpiredLinkError>().is_some() {
                        bg_task.status = "failed".to_string();
                        bg_task.expired = true;
                        bg_task.error = Some(err.to_string());
                    } else {
                        bg_task.status = "failed".to_string();
                        bg_task.error = Some(err.to_string());
                    }
                }
            }

            let _ = ctx.db.upsert_download(&bg_task);
            if let Ok(mut m) = ctx.metrics.lock() {
                m.remove(&bg_task.id);
            }
            if let Ok(mut g) = active.lock() {
                g.remove(&bg_task.id);
            }
        });

        Ok(())
    }
}

fn is_expired_http_status(status: StatusCode) -> bool {
    matches!(
        status,
        StatusCode::UNAUTHORIZED
            | StatusCode::FORBIDDEN
            | StatusCode::NOT_FOUND
            | StatusCode::GONE
    )
}

fn is_retryable_status(status: StatusCode) -> bool {
    status == StatusCode::TOO_MANY_REQUESTS
        || status == StatusCode::REQUEST_TIMEOUT
        || status.is_server_error()
}

fn check_http_status(status: StatusCode, url: &str) -> Result<()> {
    if status.is_success() {
        return Ok(());
    }
    if is_expired_http_status(status) {
        return Err(ExpiredLinkError {
            status: status.as_u16(),
        }
        .into());
    }
    Err(anyhow!("HTTP {} for download URL: {}", status.as_u16(), url))
}

fn parse_total_from_content_range(header_val: &str) -> Option<u64> {
    // Format: "bytes 0-0/12345" or "bytes 0-0/*"
    let (_, total_part) = header_val.split_once('/')?;
    let trimmed = total_part.trim();
    if trimmed == "*" {
        return None;
    }
    trimmed.parse::<u64>().ok()
}

fn choose_chunk_size(total_bytes: u64) -> u64 {
    if total_bytes < 8 * 1024 * 1024 {
        SMALL_CHUNK_SIZE
    } else if total_bytes < 128 * 1024 * 1024 {
        MEDIUM_CHUNK_SIZE
    } else {
        LARGE_CHUNK_SIZE
    }
}

fn chunk_bounds(chunk_idx: u64, chunk_size: u64, total_bytes: u64) -> (u64, u64) {
    let start = chunk_idx * chunk_size;
    let end = (start + chunk_size).min(total_bytes).saturating_sub(1);
    (start, end)
}

fn compute_completed_bytes(completed: &BTreeSet<u64>, chunk_size: u64, total_bytes: u64) -> u64 {
    completed
        .iter()
        .map(|&idx| {
            let (s, e) = chunk_bounds(idx, chunk_size, total_bytes);
            if e >= s {
                e - s + 1
            } else {
                0
            }
        })
        .sum()
}

fn save_json_atomic<T: Serialize>(path: &Path, value: &T) -> Result<()> {
    let tmp_path = PathBuf::from(format!("{}.tmp", path.display()));
    let json = serde_json::to_vec(value)?;
    std::fs::write(&tmp_path, &json)?;
    if path.exists() {
        let _ = std::fs::remove_file(path);
    }
    std::fs::rename(&tmp_path, path)?;
    Ok(())
}

fn load_direct_state(state_path: &Path) -> Option<DirectResumeState> {
    let data = std::fs::read(state_path).ok()?;
    serde_json::from_slice(&data).ok()
}

fn load_hls_state(state_path: &Path) -> Option<HlsResumeState> {
    let data = std::fs::read(state_path).ok()?;
    serde_json::from_slice(&data).ok()
}

async fn download_direct(
    ctx: &DownloadContext,
    task: &mut DownloadTask,
    headers: &HashMap<String, String>,
    referer: Option<&str>,
) -> Result<()> {
    let base_headers = build_header_map(headers, referer)?;
    let mut probe_headers = base_headers.clone();
    probe_headers.insert(RANGE, HeaderValue::from_static("bytes=0-0"));

    let probe_resp = tokio::select! {
        _ = ctx.cancel.cancelled() => return Err(StoppedError.into()),
        r = ctx.client.get(&task.url).headers(probe_headers).send() => {
            r.with_context(|| format!("Failed to request download URL: {}", task.url))?
        }
    };

    let status = probe_resp.status();

    // Some servers return 416 for Range: bytes=0-0 on empty or quirky files — retry without Range
    if status == StatusCode::RANGE_NOT_SATISFIABLE {
        drop(probe_resp);
        let resp = tokio::select! {
            _ = ctx.cancel.cancelled() => return Err(StoppedError.into()),
            r = ctx.client.get(&task.url).headers(base_headers).send() => {
                r.with_context(|| format!("Failed to request download URL: {}", task.url))?
            }
        };
        check_http_status(resp.status(), &task.url)?;
        if is_hls_response(&resp) {
            drop(resp);
            switch_task_to_ts(ctx, task);
            return download_hls_segments(ctx, task, headers, referer).await;
        }
        task.resumable = false;
        return download_direct_stream_from_response(ctx, task, resp, 0, false).await;
    }

    check_http_status(status, &task.url)?;

    if is_hls_response(&probe_resp) {
        drop(probe_resp);
        switch_task_to_ts(ctx, task);
        return download_hls_segments(ctx, task, headers, referer).await;
    }

    let etag = probe_resp
        .headers()
        .get(ETAG)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let last_modified = probe_resp
        .headers()
        .get(LAST_MODIFIED)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());

    if status == StatusCode::PARTIAL_CONTENT {
        let total_opt = probe_resp
            .headers()
            .get(CONTENT_RANGE)
            .and_then(|v| v.to_str().ok())
            .and_then(parse_total_from_content_range);
        drop(probe_resp);

        if let Some(total_bytes) = total_opt {
            task.total_bytes = Some(total_bytes);
            task.resumable = true;
            let _ = ctx.db.upsert_download(task);

            if total_bytes >= MIN_CHUNKED_SIZE_BYTES && ctx.connections > 1 {
                return download_direct_chunked(
                    ctx,
                    task,
                    &base_headers,
                    total_bytes,
                    etag,
                    last_modified,
                )
                .await;
            }
            return download_direct_single_resumable(
                ctx,
                task,
                &base_headers,
                total_bytes,
                etag,
                last_modified,
            )
            .await;
        }

        // 206 without known total length — fall back to fresh full GET
        let resp = tokio::select! {
            _ = ctx.cancel.cancelled() => return Err(StoppedError.into()),
            r = ctx.client.get(&task.url).headers(base_headers).send() => {
                r.with_context(|| format!("Failed to request download URL: {}", task.url))?
            }
        };
        check_http_status(resp.status(), &task.url)?;
        task.resumable = false;
        return download_direct_stream_from_response(ctx, task, resp, 0, false).await;
    }

    // 200 OK: server ignored Range — stream directly from this already-open response!
    task.resumable = false;
    download_direct_stream_from_response(ctx, task, probe_resp, 0, false).await
}

fn is_hls_response(resp: &reqwest::Response) -> bool {
    resp.headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|ct| {
            let low = ct.to_ascii_lowercase();
            low.contains("mpegurl") || low.contains("x-mpegurl")
        })
        .unwrap_or(false)
}

fn switch_task_to_ts(ctx: &DownloadContext, task: &mut DownloadTask) {
    if !task.output_path.to_ascii_lowercase().ends_with(".ts") {
        let mut pb = PathBuf::from(&task.output_path);
        pb.set_extension("ts");
        task.output_path = pb.to_string_lossy().to_string();
        let _ = ctx.db.upsert_download(task);
    }
}

fn state_matches_remote(
    state: &DirectResumeState,
    total_bytes: u64,
    etag: &Option<String>,
    last_modified: &Option<String>,
) -> bool {
    if state.total_bytes != total_bytes || state.chunk_size == 0 {
        return false;
    }
    if let (Some(a), Some(b)) = (&state.etag, etag) {
        if a != b {
            return false;
        }
    }
    if let (Some(a), Some(b)) = (&state.last_modified, last_modified) {
        if a != b {
            return false;
        }
    }
    true
}

async fn download_direct_chunked(
    ctx: &DownloadContext,
    task: &mut DownloadTask,
    base_headers: &HeaderMap,
    total_bytes: u64,
    etag: Option<String>,
    last_modified: Option<String>,
) -> Result<()> {
    let final_path = PathBuf::from(&task.output_path);
    let part_path = PathBuf::from(format!("{}.part", task.output_path));
    let state_path = PathBuf::from(format!("{}.state.json", task.output_path));

    let existing_part_valid = std::fs::metadata(&part_path)
        .map(|m| m.len() == total_bytes)
        .unwrap_or(false);

    let mut resume_state = load_direct_state(&state_path)
        .filter(|s| existing_part_valid && state_matches_remote(s, total_bytes, &etag, &last_modified))
        .unwrap_or_else(|| DirectResumeState {
            total_bytes,
            chunk_size: choose_chunk_size(total_bytes),
            etag: etag.clone(),
            last_modified: last_modified.clone(),
            completed_chunks: BTreeSet::new(),
            bytes_downloaded: 0,
        });

    let chunk_size = resume_state.chunk_size;
    let num_chunks = total_bytes.div_ceil(chunk_size);
    resume_state.completed_chunks.retain(|&idx| idx < num_chunks);
    let initial_confirmed =
        compute_completed_bytes(&resume_state.completed_chunks, chunk_size, total_bytes);
    resume_state.bytes_downloaded = initial_confirmed;

    // Ensure part file exists and is pre-allocated to exact size
    let part_file = {
        let p = part_path.clone();
        let reuse = existing_part_valid && !resume_state.completed_chunks.is_empty();
        tokio::task::spawn_blocking(move || -> Result<std::fs::File> {
            let f = std::fs::OpenOptions::new()
                .read(true)
                .write(true)
                .create(true)
                .truncate(!reuse)
                .open(&p)
                .with_context(|| format!("Failed to open part file: {}", p.display()))?;
            f.set_len(total_bytes)
                .with_context(|| format!("Failed to pre-allocate part file: {}", p.display()))?;
            Ok(f)
        })
        .await??
    };

    let _ = save_json_atomic(&state_path, &resume_state);

    let remaining: VecDeque<u64> = (0..num_chunks)
        .filter(|idx| !resume_state.completed_chunks.contains(idx))
        .collect();

    task.bytes_downloaded = initial_confirmed;
    task.total_bytes = Some(total_bytes);
    task.percent = ((initial_confirmed as f64 / total_bytes as f64) * 100.0).min(100.0);
    let _ = ctx.db.upsert_download(task);

    if !remaining.is_empty() {
        let worker_count = (ctx.connections as usize).min(remaining.len()).max(1);
        let queue = Arc::new(Mutex::new(remaining));
        let state_arc = Arc::new(Mutex::new(resume_state));
        let file_arc = Arc::new(Mutex::new(part_file));
        let live_bytes = Arc::new(AtomicU64::new(initial_confirmed));
        let confirmed_bytes = Arc::new(AtomicU64::new(initial_confirmed));
        let abort_cancel = ctx.cancel.child_token();

        let mut join_set: JoinSet<Result<()>> = JoinSet::new();
        for _ in 0..worker_count {
            let client = ctx.client.clone();
            let url = task.url.clone();
            let hdrs = base_headers.clone();
            let queue_c = Arc::clone(&queue);
            let state_c = Arc::clone(&state_arc);
            let state_path_c = state_path.clone();
            let file_c = Arc::clone(&file_arc);
            let live_c = Arc::clone(&live_bytes);
            let confirmed_c = Arc::clone(&confirmed_bytes);
            let cancel_c = abort_cancel.clone();

            join_set.spawn(async move {
                loop {
                    if cancel_c.is_cancelled() {
                        return Err(StoppedError.into());
                    }
                    let chunk_idx = {
                        let mut q = queue_c
                            .lock()
                            .map_err(|e| anyhow!("Download queue lock poisoned: {e}"))?;
                        q.pop_front()
                    };
                    let Some(idx) = chunk_idx else {
                        return Ok(());
                    };

                    let (start, end) = chunk_bounds(idx, chunk_size, total_bytes);
                    let expected_len = end - start + 1;

                    fetch_and_write_chunk_with_retry(
                        &client,
                        &url,
                        &hdrs,
                        start,
                        end,
                        expected_len,
                        &file_c,
                        &live_c,
                        &cancel_c,
                    )
                    .await?;

                    let confirmed_now = {
                        let mut st = state_c
                            .lock()
                            .map_err(|e| anyhow!("Resume state lock poisoned: {e}"))?;
                        st.completed_chunks.insert(idx);
                        let sum =
                            compute_completed_bytes(&st.completed_chunks, chunk_size, total_bytes);
                        st.bytes_downloaded = sum;
                        let _ = save_json_atomic(&state_path_c, &*st);
                        sum
                    };
                    confirmed_c.store(confirmed_now, Ordering::Release);
                }
            });
        }

        let mut tracker = SpeedTracker::new(initial_confirmed);
        let mut metrics_interval = tokio::time::interval(METRICS_TICK_INTERVAL);
        metrics_interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        let mut last_db_save = Instant::now();
        let mut first_error: Option<anyhow::Error> = None;

        loop {
            tokio::select! {
                _ = ctx.cancel.cancelled() => {
                    abort_cancel.cancel();
                    if first_error.is_none() {
                        first_error = Some(StoppedError.into());
                    }
                    break;
                }
                _ = metrics_interval.tick() => {
                    let cur_live = live_bytes.load(Ordering::Acquire).min(total_bytes);
                    let cur_confirmed = confirmed_bytes.load(Ordering::Acquire).min(total_bytes);
                    let (speed_bps, eta_secs) = tracker.sample(cur_live, Some(total_bytes));
                    let pct = ((cur_live as f64 / total_bytes as f64) * 100.0).min(99.9);
                    ctx.publish_metrics(
                        &task.id,
                        "downloading",
                        cur_live,
                        Some(total_bytes),
                        pct,
                        speed_bps,
                        eta_secs,
                        worker_count as u32,
                        true,
                    );
                    if last_db_save.elapsed() >= DB_CHECKPOINT_INTERVAL {
                        last_db_save = Instant::now();
                        task.bytes_downloaded = cur_confirmed;
                        task.percent = ((cur_confirmed as f64 / total_bytes as f64) * 100.0).min(99.9);
                        let _ = ctx.db.upsert_download(task);
                    }
                }
                joined = join_set.join_next() => {
                    match joined {
                        Some(Ok(Ok(()))) => {}
                        Some(Ok(Err(err))) => {
                            if first_error.is_none() {
                                first_error = Some(err);
                            }
                            abort_cancel.cancel();
                        }
                        Some(Err(join_err)) => {
                            if first_error.is_none() {
                                first_error = Some(anyhow!("Download worker panicked: {join_err}"));
                            }
                            abort_cancel.cancel();
                        }
                        None => break,
                    }
                }
            }
        }

        // Wait for remaining workers to finish unwinding so file writes are completely flushed
        while let Some(res) = join_set.join_next().await {
            if let Ok(Err(err)) = res {
                if first_error.is_none() {
                    first_error = Some(err);
                }
            }
        }

        // Persist exact confirmed progress
        let final_confirmed = {
            if let Ok(mut st) = state_arc.lock() {
                let sum = compute_completed_bytes(&st.completed_chunks, chunk_size, total_bytes);
                st.bytes_downloaded = sum;
                let _ = save_json_atomic(&state_path, &*st);
                sum
            } else {
                confirmed_bytes.load(Ordering::Acquire)
            }
        };

        task.bytes_downloaded = final_confirmed;
        task.percent = ((final_confirmed as f64 / total_bytes as f64) * 100.0).min(100.0);

        if let Ok(f) = file_arc.lock() {
            let _ = f.sync_data();
        }
        drop(file_arc);

        if let Some(err) = first_error {
            return Err(err);
        }
    } else {
        drop(part_file);
    }

    // Final integrity check before promoting .part -> final_path
    let meta = tokio::fs::metadata(&part_path).await?;
    if meta.len() != total_bytes {
        return Err(anyhow!(
            "Downloaded file size mismatch (expected {total_bytes}, got {})",
            meta.len()
        ));
    }
    if final_path.exists() {
        let _ = tokio::fs::remove_file(&final_path).await;
    }
    tokio::fs::rename(&part_path, &final_path).await?;
    let _ = tokio::fs::remove_file(&state_path).await;
    let _ = tokio::fs::remove_file(PathBuf::from(format!("{}.state.json.tmp", task.output_path))).await;
    task.bytes_downloaded = total_bytes;
    task.total_bytes = Some(total_bytes);
    task.percent = 100.0;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
async fn fetch_and_write_chunk_with_retry(
    client: &reqwest::Client,
    url: &str,
    base_headers: &HeaderMap,
    start: u64,
    end: u64,
    expected_len: u64,
    file_arc: &Arc<Mutex<std::fs::File>>,
    live_bytes: &Arc<AtomicU64>,
    cancel: &CancellationToken,
) -> Result<()> {
    let mut attempt = 0usize;
    loop {
        if cancel.is_cancelled() {
            return Err(StoppedError.into());
        }
        let mut written_this_attempt = 0u64;
        let res = fetch_and_write_chunk_once(
            client,
            url,
            base_headers,
            start,
            end,
            expected_len,
            file_arc,
            live_bytes,
            &mut written_this_attempt,
            cancel,
        )
        .await;

        match res {
            Ok(()) => return Ok(()),
            Err(err) => {
                // Roll back live byte counter for this failed attempt so UI speed/percent stay accurate
                if written_this_attempt > 0 {
                    let prev = live_bytes.load(Ordering::Acquire);
                    live_bytes.store(prev.saturating_sub(written_this_attempt), Ordering::Release);
                }
                if cancel.is_cancelled()
                    || err.downcast_ref::<StoppedError>().is_some()
                    || err.downcast_ref::<ExpiredLinkError>().is_some()
                {
                    return Err(err);
                }
                attempt += 1;
                if attempt >= MAX_RETRY_ATTEMPTS {
                    return Err(err);
                }
                let backoff_ms = match attempt {
                    1 => 400,
                    2 => 1000,
                    _ => 2000,
                };
                tokio::select! {
                    _ = cancel.cancelled() => return Err(StoppedError.into()),
                    _ = tokio::time::sleep(Duration::from_millis(backoff_ms)) => {}
                }
            }
        }
    }
}

#[allow(clippy::too_many_arguments)]
async fn fetch_and_write_chunk_once(
    client: &reqwest::Client,
    url: &str,
    base_headers: &HeaderMap,
    start: u64,
    end: u64,
    expected_len: u64,
    file_arc: &Arc<Mutex<std::fs::File>>,
    live_bytes: &Arc<AtomicU64>,
    written_counter: &mut u64,
    cancel: &CancellationToken,
) -> Result<()> {
    let mut headers = base_headers.clone();
    headers.insert(
        RANGE,
        HeaderValue::from_str(&format!("bytes={start}-{end}"))
            .context("Invalid Range header")?,
    );

    let resp = tokio::select! {
        _ = cancel.cancelled() => return Err(StoppedError.into()),
        r = client.get(url).headers(headers).send() => r?,
    };

    let status = resp.status();
    if is_expired_http_status(status) {
        return Err(ExpiredLinkError {
            status: status.as_u16(),
        }
        .into());
    }
    if status != StatusCode::PARTIAL_CONTENT {
        if is_retryable_status(status) {
            return Err(anyhow!("Temporary HTTP {} for chunk {start}-{end}", status.as_u16()));
        }
        return Err(anyhow!(
            "Expected HTTP 206 Partial Content for range {start}-{end}, got {}",
            status.as_u16()
        ));
    }

    let mut stream = resp.bytes_stream();
    let mut write_buf: Vec<u8> = Vec::with_capacity(WRITE_BATCH_SIZE);
    let mut write_offset = start;

    loop {
        tokio::select! {
            _ = cancel.cancelled() => return Err(StoppedError.into()),
            item = stream.next() => {
                match item {
                    Some(Ok(chunk)) => {
                        let remaining = expected_len.saturating_sub(*written_counter);
                        if remaining == 0 {
                            break;
                        }
                        let take_len = (chunk.len() as u64).min(remaining) as usize;
                        let slice = &chunk[..take_len];
                        write_buf.extend_from_slice(slice);
                        *written_counter += take_len as u64;
                        live_bytes.fetch_add(take_len as u64, Ordering::AcqRel);

                        if write_buf.len() >= WRITE_BATCH_SIZE {
                            let buf_to_write = std::mem::replace(&mut write_buf, Vec::with_capacity(WRITE_BATCH_SIZE));
                            let offset = write_offset;
                            write_offset += buf_to_write.len() as u64;
                            flush_at_offset(Arc::clone(file_arc), offset, buf_to_write).await?;
                        }
                    }
                    Some(Err(e)) => return Err(e.into()),
                    None => break,
                }
            }
        }
    }

    if !write_buf.is_empty() {
        flush_at_offset(Arc::clone(file_arc), write_offset, write_buf).await?;
    }

    if *written_counter != expected_len {
        return Err(anyhow!(
            "Incomplete range chunk {start}-{end}: got {} of {expected_len} bytes",
            *written_counter
        ));
    }
    Ok(())
}

async fn flush_at_offset(
    file_arc: Arc<Mutex<std::fs::File>>,
    offset: u64,
    data: Vec<u8>,
) -> Result<()> {
    tokio::task::spawn_blocking(move || -> Result<()> {
        let mut f = file_arc
            .lock()
            .map_err(|e| anyhow!("Part file lock poisoned: {e}"))?;
        f.seek(SeekFrom::Start(offset))?;
        f.write_all(&data)?;
        Ok(())
    })
    .await?
}

async fn download_direct_single_resumable(
    ctx: &DownloadContext,
    task: &mut DownloadTask,
    base_headers: &HeaderMap,
    total_bytes: u64,
    etag: Option<String>,
    last_modified: Option<String>,
) -> Result<()> {
    let part_path = PathBuf::from(format!("{}.part", task.output_path));
    let state_path = PathBuf::from(format!("{}.state.json", task.output_path));

    let existing_len = std::fs::metadata(&part_path).map(|m| m.len()).unwrap_or(0);
    let can_append = existing_len > 0
        && existing_len < total_bytes
        && load_direct_state(&state_path)
            .map(|s| state_matches_remote(&s, total_bytes, &etag, &last_modified))
            .unwrap_or(true);

    let offset = if can_append { existing_len } else { 0 };
    let mut headers = base_headers.clone();
    if offset > 0 {
        headers.insert(
            RANGE,
            HeaderValue::from_str(&format!("bytes={offset}-"))?,
        );
    }

    let resp = tokio::select! {
        _ = ctx.cancel.cancelled() => return Err(StoppedError.into()),
        r = ctx.client.get(&task.url).headers(headers).send() => r?,
    };
    let status = resp.status();
    if is_expired_http_status(status) {
        return Err(ExpiredLinkError {
            status: status.as_u16(),
        }
        .into());
    }
    if !status.is_success() {
        return Err(anyhow!("HTTP {} for download URL: {}", status.as_u16(), task.url));
    }

    let (start_offset, append) = if offset > 0 && status == StatusCode::PARTIAL_CONTENT {
        (offset, true)
    } else {
        (0, false)
    };

    let state = DirectResumeState {
        total_bytes,
        chunk_size: total_bytes,
        etag,
        last_modified,
        completed_chunks: BTreeSet::new(),
        bytes_downloaded: start_offset,
    };
    let _ = save_json_atomic(&state_path, &state);

    let res = download_direct_stream_from_response(ctx, task, resp, start_offset, append).await;
    if res.is_ok() {
        let _ = tokio::fs::remove_file(&state_path).await;
        let _ = tokio::fs::remove_file(PathBuf::from(format!("{}.state.json.tmp", task.output_path))).await;
    }
    res
}

async fn download_direct_stream_from_response(
    ctx: &DownloadContext,
    task: &mut DownloadTask,
    resp: reqwest::Response,
    start_offset: u64,
    append: bool,
) -> Result<()> {
    let resp_len = resp.content_length();
    if let Some(len) = resp_len {
        let total = if append { start_offset + len } else { len };
        task.total_bytes = Some(total);
    } else if !append {
        task.total_bytes = None;
    }
    task.bytes_downloaded = start_offset;
    if let Some(total) = task.total_bytes {
        if total > 0 {
            task.percent = ((task.bytes_downloaded as f64 / total as f64) * 100.0).min(100.0);
        }
    }
    let _ = ctx.db.upsert_download(task);

    let final_path = PathBuf::from(&task.output_path);
    let part_path = PathBuf::from(format!("{}.part", task.output_path));
    let mut file = if append {
        tokio::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&part_path)
            .await
            .with_context(|| format!("Failed to open part file for append: {}", part_path.display()))?
    } else {
        File::create(&part_path)
            .await
            .with_context(|| format!("Failed to create part file: {}", part_path.display()))?
    };

    let mut stream = resp.bytes_stream();
    let mut tracker = SpeedTracker::new(start_offset);
    let mut last_metrics = Instant::now();
    let mut last_db_save = Instant::now();

    loop {
        tokio::select! {
            _ = ctx.cancel.cancelled() => {
                let _ = file.flush().await;
                let _ = ctx.db.upsert_download(task);
                return Err(StoppedError.into());
            }
            next_chunk = stream.next() => {
                match next_chunk {
                    Some(Ok(chunk)) => {
                        file.write_all(&chunk).await?;
                        task.bytes_downloaded += chunk.len() as u64;
                        if let Some(total) = task.total_bytes {
                            if total > 0 {
                                task.percent = ((task.bytes_downloaded as f64 / total as f64) * 100.0).min(100.0);
                            }
                        }
                        if last_metrics.elapsed() >= METRICS_TICK_INTERVAL {
                            last_metrics = Instant::now();
                            let (speed_bps, eta_secs) = tracker.sample(task.bytes_downloaded, task.total_bytes);
                            ctx.publish_metrics(
                                &task.id,
                                "downloading",
                                task.bytes_downloaded,
                                task.total_bytes,
                                task.percent,
                                speed_bps,
                                eta_secs,
                                1,
                                task.resumable,
                            );
                        }
                        if last_db_save.elapsed() >= DB_CHECKPOINT_INTERVAL {
                            last_db_save = Instant::now();
                            let _ = ctx.db.upsert_download(task);
                        }
                    }
                    Some(Err(e)) => {
                        let _ = file.flush().await;
                        let _ = ctx.db.upsert_download(task);
                        return Err(e.into());
                    }
                    None => break,
                }
            }
        }
    }

    file.flush().await?;
    drop(file);
    if final_path.exists() {
        let _ = tokio::fs::remove_file(&final_path).await;
    }
    tokio::fs::rename(&part_path, &final_path).await?;
    Ok(())
}

async fn download_hls_segments(
    ctx: &DownloadContext,
    task: &mut DownloadTask,
    headers: &HashMap<String, String>,
    referer: Option<&str>,
) -> Result<()> {
    task.resumable = true;
    let header_map = build_header_map(headers, referer)?;
    let (playlist_url, playlist_text) =
        fetch_text_checked(&ctx.client, &task.url, &header_map, &ctx.cancel).await?;

    let (media_url, media_text) = if playlist_text.contains("#EXT-X-STREAM-INF") {
        let variant_url = pick_best_variant(&playlist_text, &playlist_url)
            .context("No variant stream found in master m3u8")?;
        fetch_text_checked(&ctx.client, variant_url.as_str(), &header_map, &ctx.cancel).await?
    } else {
        (playlist_url, playlist_text)
    };

    let segments = extract_hls_segments(&media_text, &media_url);
    if segments.is_empty() {
        return Err(anyhow!("No media segments found in HLS playlist"));
    }

    let final_path = PathBuf::from(&task.output_path);
    let part_path = PathBuf::from(format!("{}.part", task.output_path));
    let state_path = PathBuf::from(format!("{}.hls.json", task.output_path));
    let total_segs = segments.len();

    let mut start_idx = 0usize;
    let mut bytes_written = 0u64;

    if let Some(saved) = load_hls_state(&state_path) {
        if saved.total_segments == total_segs
            && saved.next_write_index > 0
            && saved.next_write_index < total_segs
        {
            if let Ok(meta) = tokio::fs::metadata(&part_path).await {
                if meta.len() >= saved.bytes_downloaded && saved.bytes_downloaded > 0 {
                    if meta.len() > saved.bytes_downloaded {
                        let f = tokio::fs::OpenOptions::new()
                            .write(true)
                            .open(&part_path)
                            .await?;
                        f.set_len(saved.bytes_downloaded).await?;
                    }
                    start_idx = saved.next_write_index;
                    bytes_written = saved.bytes_downloaded;
                }
            }
        }
    }

    let mut file = if start_idx > 0 {
        tokio::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&part_path)
            .await?
    } else {
        File::create(&part_path).await?
    };

    task.bytes_downloaded = bytes_written;
    task.percent = ((start_idx as f64) / (total_segs as f64)) * 100.0;
    let _ = ctx.db.upsert_download(task);

    let concurrency = (ctx.connections as usize).clamp(2, 12);
    let remaining_segments: Vec<(usize, Url)> = segments
        .into_iter()
        .enumerate()
        .skip(start_idx)
        .collect();

    let client = ctx.client.clone();
    let cancel_c = ctx.cancel.clone();
    let mut seg_stream = futures_util::stream::iter(remaining_segments)
        .map(move |(idx, seg_url)| {
            let cli = client.clone();
            let hdrs = header_map.clone();
            let tok = cancel_c.clone();
            async move {
                let bytes = fetch_hls_segment_with_retry(&cli, seg_url.as_str(), &hdrs, &tok).await?;
                Ok::<(usize, Vec<u8>), anyhow::Error>((idx, bytes))
            }
        })
        .buffered(concurrency);

    let mut next_write_idx = start_idx;
    let mut tracker = SpeedTracker::new(bytes_written);
    let mut last_metrics = Instant::now();
    let mut last_db_save = Instant::now();
    let mut segs_since_checkpoint = 0usize;

    let mut stream_err: Option<anyhow::Error> = None;

    loop {
        tokio::select! {
            _ = ctx.cancel.cancelled() => {
                stream_err = Some(StoppedError.into());
                break;
            }
            item = seg_stream.next() => {
                match item {
                    Some(Ok((idx, bytes))) => {
                        file.write_all(&bytes).await?;
                        bytes_written += bytes.len() as u64;
                        next_write_idx = idx + 1;
                        segs_since_checkpoint += 1;

                        let pct = ((next_write_idx as f64) / (total_segs as f64)) * 100.0;
                        let est_total = if next_write_idx > 0 {
                            let avg_seg = bytes_written as f64 / next_write_idx as f64;
                            Some((avg_seg * total_segs as f64).round() as u64)
                        } else {
                            None
                        };

                        task.bytes_downloaded = bytes_written;
                        task.total_bytes = est_total;
                        task.percent = pct.min(100.0);

                        if last_metrics.elapsed() >= METRICS_TICK_INTERVAL {
                            last_metrics = Instant::now();
                            let (speed_bps, eta_secs) = tracker.sample(bytes_written, est_total);
                            ctx.publish_metrics(
                                &task.id,
                                "downloading",
                                bytes_written,
                                est_total,
                                task.percent,
                                speed_bps,
                                eta_secs,
                                concurrency as u32,
                                true,
                            );
                        }

                        if segs_since_checkpoint >= 4 || last_db_save.elapsed() >= DB_CHECKPOINT_INTERVAL {
                            segs_since_checkpoint = 0;
                            last_db_save = Instant::now();
                            let st = HlsResumeState {
                                media_url: media_url.to_string(),
                                total_segments: total_segs,
                                next_write_index: next_write_idx,
                                bytes_downloaded: bytes_written,
                            };
                            let _ = save_json_atomic(&state_path, &st);
                            let _ = ctx.db.upsert_download(task);
                        }
                    }
                    Some(Err(err)) => {
                        stream_err = Some(err);
                        break;
                    }
                    None => break,
                }
            }
        }
    }

    let _ = file.flush().await;
    drop(file);

    // Always persist exact contiguous progress on pause/failure so resume starts from next_write_idx
    if let Some(err) = stream_err {
        let st = HlsResumeState {
            media_url: media_url.to_string(),
            total_segments: total_segs,
            next_write_index: next_write_idx,
            bytes_downloaded: bytes_written,
        };
        let _ = save_json_atomic(&state_path, &st);
        task.bytes_downloaded = bytes_written;
        task.percent = ((next_write_idx as f64) / (total_segs as f64)) * 100.0;
        let _ = ctx.db.upsert_download(task);
        return Err(err);
    }

    if final_path.exists() {
        let _ = tokio::fs::remove_file(&final_path).await;
    }
    tokio::fs::rename(&part_path, &final_path).await?;
    let _ = tokio::fs::remove_file(&state_path).await;
    let _ = tokio::fs::remove_file(PathBuf::from(format!("{}.hls.json.tmp", task.output_path))).await;
    task.bytes_downloaded = bytes_written;
    task.total_bytes = Some(bytes_written);
    task.percent = 100.0;
    Ok(())
}

async fn fetch_hls_segment_with_retry(
    client: &reqwest::Client,
    url: &str,
    headers: &HeaderMap,
    cancel: &CancellationToken,
) -> Result<Vec<u8>> {
    let mut attempt = 0usize;
    loop {
        if cancel.is_cancelled() {
            return Err(StoppedError.into());
        }
        let resp_res = tokio::select! {
            _ = cancel.cancelled() => return Err(StoppedError.into()),
            r = client.get(url).headers(headers.clone()).send() => r,
        };

        let result: Result<Vec<u8>> = match resp_res {
            Ok(resp) => {
                let status = resp.status();
                if is_expired_http_status(status) {
                    return Err(ExpiredLinkError {
                        status: status.as_u16(),
                    }
                    .into());
                }
                if !status.is_success() {
                    Err(anyhow!("HTTP {} fetching HLS segment: {}", status.as_u16(), url))
                } else {
                    tokio::select! {
                        _ = cancel.cancelled() => return Err(StoppedError.into()),
                        b = resp.bytes() => b.map(|c| c.to_vec()).map_err(Into::into),
                    }
                }
            }
            Err(e) => Err(e.into()),
        };

        match result {
            Ok(b) => return Ok(b),
            Err(err) => {
                if cancel.is_cancelled()
                    || err.downcast_ref::<StoppedError>().is_some()
                    || err.downcast_ref::<ExpiredLinkError>().is_some()
                {
                    return Err(err);
                }
                attempt += 1;
                if attempt >= MAX_RETRY_ATTEMPTS {
                    return Err(err);
                }
                let backoff_ms = match attempt {
                    1 => 350,
                    2 => 900,
                    _ => 1800,
                };
                tokio::select! {
                    _ = cancel.cancelled() => return Err(StoppedError.into()),
                    _ = tokio::time::sleep(Duration::from_millis(backoff_ms)) => {}
                }
            }
        }
    }
}

async fn fetch_text_checked(
    client: &reqwest::Client,
    url: &str,
    headers: &HeaderMap,
    cancel: &CancellationToken,
) -> Result<(Url, String)> {
    let resp = tokio::select! {
        _ = cancel.cancelled() => return Err(StoppedError.into()),
        r = client.get(url).headers(headers.clone()).send() => r?,
    };
    check_http_status(resp.status(), url)?;
    let final_url = resp.url().clone();
    let text = tokio::select! {
        _ = cancel.cancelled() => return Err(StoppedError.into()),
        t = resp.text() => t?,
    };
    Ok((final_url, text))
}

fn pick_best_variant(master: &str, base_url: &Url) -> Option<Url> {
    let mut best_bw: u64 = 0;
    let mut best_url: Option<Url> = None;
    let mut pending_bw: Option<u64> = None;

    for raw in master.lines() {
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        if line.starts_with("#EXT-X-STREAM-INF:") {
            let bw = line
                .split(',')
                .find_map(|part| {
                    let p = part.trim();
                    p.strip_prefix("BANDWIDTH=")
                        .and_then(|v| v.parse::<u64>().ok())
                })
                .unwrap_or(1);
            pending_bw = Some(bw);
        } else if !line.starts_with('#') {
            if let Some(bw) = pending_bw.take() {
                if let Ok(resolved) = base_url.join(line) {
                    if best_url.is_none() || bw > best_bw {
                        best_bw = bw;
                        best_url = Some(resolved);
                    }
                }
            }
        }
    }
    best_url
}

fn extract_hls_segments(playlist: &str, base_url: &Url) -> Vec<Url> {
    let mut out = Vec::new();
    for raw in playlist.lines() {
        let line = raw.trim();
        if line.is_empty() {
            continue;
        }
        if line.starts_with("#EXT-X-MAP:") {
            if let Some(uri) = extract_quoted_uri(line) {
                if let Ok(resolved) = base_url.join(&uri) {
                    out.push(resolved);
                }
            }
        } else if !line.starts_with('#') {
            if let Ok(resolved) = base_url.join(line) {
                out.push(resolved);
            }
        }
    }
    out
}

fn extract_quoted_uri(line: &str) -> Option<String> {
    let idx = line.find("URI=\"")?;
    let rest = &line[idx + 5..];
    let end = rest.find('"')?;
    Some(rest[..end].to_string())
}

fn build_header_map(headers: &HashMap<String, String>, referer: Option<&str>) -> Result<HeaderMap> {
    let mut map = HeaderMap::new();
    for (k, v) in headers {
        if let (Ok(name), Ok(val)) = (
            HeaderName::from_bytes(k.as_bytes()),
            HeaderValue::from_str(v),
        ) {
            map.insert(name, val);
        }
    }
    if let Some(r) = referer {
        if !r.is_empty() && !map.contains_key(REFERER) {
            if let Ok(val) = HeaderValue::from_str(r) {
                map.insert(REFERER, val);
            }
        }
    }
    Ok(map)
}

fn is_hls_url(url: &str) -> bool {
    if let Ok(parsed) = Url::parse(url) {
        parsed.path().to_ascii_lowercase().ends_with(".m3u8")
    } else {
        url.to_ascii_lowercase().contains(".m3u8")
    }
}

fn guess_extension(url: &str) -> Option<&'static str> {
    let path = Url::parse(url)
        .map(|u| u.path().to_ascii_lowercase())
        .unwrap_or_else(|_| url.to_ascii_lowercase());
    if path.ends_with(".mkv") {
        Some("mkv")
    } else if path.ends_with(".webm") {
        Some("webm")
    } else if path.ends_with(".ts") {
        Some("ts")
    } else if path.ends_with(".mp4") {
        Some("mp4")
    } else {
        None
    }
}

fn unique_output_path(dir: &Path, base: &str, ext: &str) -> PathBuf {
    let first = dir.join(format!("{base}.{ext}"));
    if !first.exists() {
        return first;
    }
    for i in 1..=10_000 {
        let candidate = dir.join(format!("{base} ({i}).{ext}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("{base}-{}.{ext}", Uuid::new_v4()))
}
