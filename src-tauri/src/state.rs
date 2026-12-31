use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use cs_bridge::{BridgeConfig, SidecarBridge};
use cs_core::db::Database;
use cs_core::downloads::DownloadManager;
use cs_core::models::{AppSettings, InstalledPlugin, ProviderInfo, RepositoryConfig, RuntimeStatus};
use cs_core::paths::AppPaths;
use cs_core::repo::{RepoManager, DEFAULT_RAGHAV_REPO_URL};
use cs_proxy::{DohProvider, DohResolver, ProxyServer};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{Mutex, RwLock};
use tokio::task::JoinHandle;
use tracing::{error, info, warn};
use uuid::Uuid;

use crate::metadata::MetadataCache;
use crate::native_player::NativePlayerController;

const DEFAULT_HTTP_USER_AGENT: &str = "OpenStream/2.0.0";

/// Startup progress state exposed to the frontend via `get_runtime_boot_state`
/// and `"runtime-status"` events.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeBootState {
    pub phase: String,
    pub message: String,
    pub percent: u8,
}

/// Shared application state managed by Tauri.
pub struct AppState {
    pub app_handle: AppHandle,
    pub paths: AppPaths,
    pub db: Arc<Database>,
    http_client: std::sync::RwLock<reqwest::Client>,
    pub proxy: Arc<ProxyServer>,
    pub downloads: Arc<DownloadManager>,
    pub bridge: RwLock<Option<Arc<SidecarBridge>>>,
    pub resolved_jar_path: RwLock<Option<PathBuf>>,
    pub last_java_path: RwLock<Option<PathBuf>>,
    pub last_runtime_error: RwLock<Option<String>>,
    pub last_runtime_logs: RwLock<Vec<String>>,
    pub plugin_load_errors: RwLock<HashMap<String, String>>,
    pub mpv_ipc_task: Mutex<Option<JoinHandle<()>>>,
    pub pending_deep_link: std::sync::Mutex<Option<String>>,
    pub boot_state: std::sync::Mutex<RuntimeBootState>,
    pub native_player: Arc<NativePlayerController>,
    pub metadata_cache: MetadataCache,
}

impl AppState {
    /// Initializes persistent storage, local proxy, and download manager without blocking
    /// the main window on network seeding or JVM sidecar startup.
    pub async fn initialize(
        app_handle: &AppHandle,
        initial_deep_link: Option<String>,
    ) -> anyhow::Result<Self> {
        #[cfg(target_os = "android")]
        let paths = {
            let data_dir = app_handle
                .path()
                .app_local_data_dir()
                .map_err(|e| anyhow::anyhow!("Failed to resolve Android data dir: {e}"))?;
            let cache_dir = app_handle
                .path()
                .app_cache_dir()
                .map_err(|e| anyhow::anyhow!("Failed to resolve Android cache dir: {e}"))?;
            let downloads_dir = Some(data_dir.join("downloads"));
            AppPaths::resolve_with_dirs(data_dir, cache_dir, downloads_dir)?
        };
        #[cfg(not(target_os = "android"))]
        let paths = AppPaths::resolve()?;
        paths.ensure_dirs()?;

        let db = Arc::new(Database::open(&paths.db_path)?);
        let settings = db.get_settings().unwrap_or_default();

        let http_client = build_http_client(&settings).unwrap_or_else(|err| {
            warn!("Failed to build configured HTTP client on startup ({err}); falling back to defaults");
            reqwest::Client::builder()
                .user_agent(DEFAULT_HTTP_USER_AGENT)
                .build()
                .expect("default reqwest client")
        });

        let proxy = match ProxyServer::start_with_config(
            settings.custom_user_agent.clone(),
            settings.http_proxy_url.clone(),
            settings.allow_insecure_ssl,
            Some(settings.dns_provider.clone()),
            Some(settings.stream_performance_mode.clone()),
        )
        .await
        {
            Ok(p) => Arc::new(p),
            Err(err) => {
                warn!("Failed to start cs-proxy with saved network settings ({err}); falling back to defaults");
                Arc::new(ProxyServer::start().await?)
            }
        };

        let downloads = Arc::new(DownloadManager::new(
            Arc::clone(&db),
            http_client.clone(),
        ));
        if let Err(err) = downloads.recover_interrupted_tasks() {
            warn!("Failed to mark interrupted downloads as paused on startup: {err}");
        }

        let jar_path = Some(PathBuf::from("android-art"));

        Ok(Self {
            app_handle: app_handle.clone(),
            paths,
            db,
            http_client: std::sync::RwLock::new(http_client),
            proxy,
            downloads,
            bridge: RwLock::new(None),
            resolved_jar_path: RwLock::new(jar_path),
            last_java_path: RwLock::new(Some(PathBuf::from("android-art"))),
            last_runtime_error: RwLock::new(None),
            last_runtime_logs: RwLock::new(Vec::new()),
            plugin_load_errors: RwLock::new(HashMap::new()),
            mpv_ipc_task: Mutex::new(None),
            pending_deep_link: std::sync::Mutex::new(initial_deep_link),
            boot_state: std::sync::Mutex::new(RuntimeBootState {
                phase: "starting".to_string(),
                message: "Preparing CloudStream runtime...".to_string(),
                percent: 5,
            }),
            native_player: Arc::new(NativePlayerController::new()),
            metadata_cache: MetadataCache::new(),
        })
    }

    /// Updates the cached boot state and emits a `"runtime-status"` event to the frontend.
    pub fn set_boot_state(&self, phase: &str, message: &str, percent: u8) {
        let next = RuntimeBootState {
            phase: phase.to_string(),
            message: message.to_string(),
            percent,
        };
        {
            let mut guard = self
                .boot_state
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            *guard = next.clone();
        }
        if let Err(err) = self.app_handle.emit("runtime-status", &next) {
            warn!("Failed emitting runtime-status event: {err}");
        }
    }

    /// Returns the most recent runtime boot state.
    pub fn get_boot_state(&self) -> RuntimeBootState {
        self.boot_state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    /// Runs background startup tasks: connects to Android's in-process ART runtime,
    /// seeds the default repo if empty, loads enabled plugins, and checks pending deep links.
    pub async fn run_startup_tasks(&self) {
        self.set_boot_state("starting", "Starting extension runtime...", 85);

        match self.start_bridge_only(Some(&self.app_handle)).await {
            Ok(bridge) => {
                self.set_boot_state("loading_plugins", "Loading installed extensions...", 92);
                self.seed_default_repo_if_needed().await;
                self.sync_starter_catalog_on_boot();
                self.load_enabled_plugins(&bridge).await;
                let _ = self.emit_plugins_loaded().await;
                self.set_boot_state("ready", "Ready", 100);
            }
            Err(err) => {
                warn!("Android ART extension runtime could not connect on boot (non-fatal): {err}");
                self.seed_default_repo_if_needed().await;
                self.sync_starter_catalog_on_boot();
                let _ = self.emit_plugins_loaded().await;
                self.set_boot_state("error", &friendly_startup_error(&err), 0);
            }
        }

        if let Ok(port) = std::env::var("CS_ANDROID_BRIDGE_PORT") {
            let url = format!("http://127.0.0.1:{}/deeplink/take", port.trim());
            if let Ok(resp) = self.http_client().get(&url).send().await {
                if let Ok(text) = resp.text().await {
                    let trimmed = text.trim().to_string();
                    if !trimmed.is_empty() {
                        self.handle_deep_link(trimmed);
                    }
                }
            }
        }

        self.maybe_run_auto_backup();
        self.maybe_run_folder_auto_sync();
        self.emit_pending_deep_link();
    }

    fn maybe_run_folder_auto_sync(&self) {
        let settings = match self.db.get_settings() {
            Ok(s) => s,
            Err(_) => return,
        };
        if !settings.auto_sync_folder {
            return;
        }
        let Some(folder) = settings
            .sync_folder_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        else {
            return;
        };
        match crate::commands::perform_folder_sync(&self.db, folder) {
            Ok(report) => info!(
                "Auto folder sync complete: lib={} hist={} col={} repos={} profiles={}",
                report.library_merged,
                report.history_merged,
                report.collections_merged,
                report.repos_merged,
                report.profiles_merged
            ),
            Err(err) => warn!("Auto folder sync skipped ({folder}): {err}"),
        }
    }

    fn maybe_run_auto_backup(&self) {
        let settings = match self.db.get_settings() {
            Ok(s) => s,
            Err(_) => return,
        };
        let interval_secs: i64 = match settings.auto_backup_frequency.as_str() {
            "daily" => 86_400,
            "weekly" => 7 * 86_400,
            "monthly" => 30 * 86_400,
            _ => return,
        };
        let now = chrono::Utc::now().timestamp();
        let last = self
            .db
            .get_meta("last_auto_backup_at")
            .ok()
            .flatten()
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or(0);
        if now.saturating_sub(last) < interval_secs {
            return;
        }
        let Ok(bundle) = self.db.export_backup() else {
            return;
        };
        let Ok(json) = serde_json::to_string_pretty(&bundle) else {
            return;
        };
        let backup_dir = self.paths.data_dir.join("backups");
        if std::fs::create_dir_all(&backup_dir).is_ok() {
            let target = backup_dir.join("auto-backup.json");
            if std::fs::write(&target, json).is_ok() {
                let _ = self.db.set_meta("last_auto_backup_at", &now.to_string());
                info!("Automatic backup written to {}", target.display());
            }
        }
    }

    pub fn handle_deep_link(&self, url: String) {
        if let Ok(mut guard) = self.pending_deep_link.lock() {
            *guard = Some(url.clone());
        }
        let _ = self.app_handle.emit("deep-link-repo", url);
    }

    fn emit_pending_deep_link(&self) {
        if let Ok(guard) = self.pending_deep_link.lock() {
            if let Some(url) = guard.as_ref() {
                let _ = self.app_handle.emit("deep-link-repo", url.clone());
            }
        }
    }

    /// Seeds the default Raghav community repository once on first launch when no repos exist.
    pub async fn seed_default_repo_if_needed(&self) {
        let already_seeded = match self.db.get_meta("default_repo_seeded") {
            Ok(val) => val.is_some(),
            Err(err) => {
                warn!("Failed reading default_repo_seeded meta flag: {err}");
                return;
            }
        };
        if already_seeded {
            return;
        }

        let existing_repos = match self.db.list_repos() {
            Ok(list) => list,
            Err(err) => {
                warn!("Failed listing repositories before default seeding: {err}");
                return;
            }
        };
        if !existing_repos.is_empty() {
            let _ = self.db.set_meta("default_repo_seeded", "1");
            return;
        }

        let client = self.http_client();
        let repo = match tokio::time::timeout(
            Duration::from_secs(6),
            RepoManager::fetch_repo(&client, DEFAULT_RAGHAV_REPO_URL),
        )
        .await
        {
            Ok(Ok(fetched)) => fetched,
            Ok(Err(err)) => {
                warn!("Could not fetch default Raghav repo online ({err}); using offline metadata");
                fallback_raghav_repo()
            }
            Err(_) => {
                warn!("Timed out fetching default Raghav repo; using offline metadata");
                fallback_raghav_repo()
            }
        };

        if let Err(err) = self.db.upsert_repo(&repo) {
            warn!("Failed to persist seeded default Raghav repository: {err}");
            return;
        }

        if let Err(err) = self.db.set_meta("default_repo_seeded", "1") {
            warn!("Failed to record default_repo_seeded meta flag: {err}");
        } else {
            info!("Seeded default repository '{}'", repo.name);
        }
    }

    /// Reconciles the bundled `starter-sources.json` immediately and checks GitHub in the background.
    fn sync_starter_catalog_on_boot(&self) {
        let bundled = cs_core::starter_catalog::load_bundled_starter_catalog();
        if let Err(err) =
            cs_core::starter_catalog::reconcile_starter_catalog(&self.db, &bundled, "bundled")
        {
            warn!("Failed reconciling bundled starter catalog: {err}");
        }
        let db = Arc::clone(&self.db);
        let client = self.http_client();
        let use_proxy = self
            .db
            .get_settings()
            .map(|s| s.use_github_proxy)
            .unwrap_or(false);
        tauri::async_runtime::spawn(async move {
            if let Some(remote) =
                cs_core::starter_catalog::fetch_remote_starter_catalog(&client, use_proxy).await
            {
                if let Err(err) =
                    cs_core::starter_catalog::reconcile_starter_catalog(&db, &remote, "remote")
                {
                    warn!("Failed reconciling remote starter catalog: {err}");
                }
            }
        });
    }

    /// Returns a cloned `reqwest::Client` configured with current network settings.
    pub fn http_client(&self) -> reqwest::Client {
        self.http_client
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    /// Reconfigures both `ProxyServer` and the shared `reqwest::Client` from `AppSettings`.
    pub fn reconfigure_network(&self, settings: &AppSettings) -> anyhow::Result<()> {
        let next_client = build_http_client(settings)?;
        self.proxy.configure_network(
            settings.custom_user_agent.clone(),
            settings.http_proxy_url.clone(),
            settings.allow_insecure_ssl,
            Some(settings.dns_provider.clone()),
            Some(settings.stream_performance_mode.clone()),
        )?;
        self.downloads.set_client(next_client.clone());
        let mut guard = self
            .http_client
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *guard = next_client;
        Ok(())
    }

    /// Queries current providers from the bridge and emits `"plugins-loaded"` to the frontend.
    pub async fn emit_plugins_loaded(&self) -> Vec<ProviderInfo> {
        let providers = if let Some(bridge) = self.bridge.read().await.as_ref().cloned() {
            match bridge.list_providers().await {
                Ok(list) => list,
                Err(err) => {
                    warn!("Failed listing providers for plugins-loaded event: {err}");
                    Vec::new()
                }
            }
        } else {
            Vec::new()
        };

        if let Err(err) = self.app_handle.emit("plugins-loaded", &providers) {
            warn!("Failed emitting plugins-loaded event: {err}");
        }
        providers
    }

    /// Applies network and runtime sidecar changes when settings are saved or imported.
    pub async fn apply_updated_settings(
        &self,
        app_handle: &AppHandle,
        prev: &AppSettings,
        next: &AppSettings,
    ) -> anyhow::Result<()> {
        let network_changed = prev.custom_user_agent != next.custom_user_agent
            || prev.http_proxy_url != next.http_proxy_url
            || prev.allow_insecure_ssl != next.allow_insecure_ssl
            || prev.dns_provider != next.dns_provider
            || prev.stream_performance_mode != next.stream_performance_mode;

        if network_changed {
            self.reconfigure_network(next)?;
        }

        let sidecar_changed = prev.custom_user_agent != next.custom_user_agent
            || prev.http_proxy_url != next.http_proxy_url
            || prev.allow_insecure_ssl != next.allow_insecure_ssl
            || prev.java_path != next.java_path
            || prev.jvm_max_heap_mb != next.jvm_max_heap_mb
            || prev.provider_timeout_secs != next.provider_timeout_secs
            || prev.dns_provider != next.dns_provider;

        if sidecar_changed {
            if let Err(err) = self.start_or_restart_bridge(Some(app_handle)).await {
                warn!("Sidecar restart after settings update failed: {err}");
            }
        }

        Ok(())
    }

    /// Connects to the in-process Android ART extension RPC server without loading plugins yet.
    async fn start_bridge_only(
        &self,
        app_handle: Option<&AppHandle>,
    ) -> anyhow::Result<Arc<SidecarBridge>> {
        let existing = { self.bridge.write().await.take() };
        if let Some(old_bridge) = existing {
            if let Err(err) = old_bridge.shutdown().await {
                warn!("Error shutting down previous sidecar bridge: {err}");
            }
        }

        let effective_handle = app_handle.or(Some(&self.app_handle));
        let rpc_port = std::env::var("CS_ANDROID_RPC_PORT")
            .map_err(|_| anyhow::anyhow!("CS_ANDROID_RPC_PORT environment variable not set"))?;
        let addr = format!("127.0.0.1:{}", rpc_port.trim());
        let settings = self.db.get_settings().unwrap_or_default();
        let config = BridgeConfig::from_settings(&settings);
        *self.resolved_jar_path.write().await = Some(PathBuf::from("android-art"));
        *self.last_java_path.write().await = Some(PathBuf::from("android-art"));

        match SidecarBridge::connect_tcp(
            addr,
            self.paths.data_dir.clone(),
            self.paths.dex_cache_dir.clone(),
            config,
        )
        .await
        {
            Ok(bridge) => {
                let bridge = Arc::new(bridge);
                let mut rx = bridge.subscribe_notifications();
                let notif_app = effective_handle
                    .cloned()
                    .unwrap_or_else(|| self.app_handle.clone());
                tokio::spawn(async move {
                    loop {
                        match rx.recv().await {
                            Ok(notif) => {
                                if notif.method == "loadLinksProgress" {
                                    let _ = notif_app.emit("stream-link-found", &notif.params);
                                } else if notif.method == "homeSectionFound" {
                                    let _ = notif_app.emit("home-section-found", &notif.params);
                                }
                            }
                            Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {}
                            Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                        }
                    }
                });
                *self.last_runtime_error.write().await = None;
                *self.last_runtime_logs.write().await = Vec::new();
                *self.bridge.write().await = Some(Arc::clone(&bridge));
                Ok(bridge)
            }
            Err(err) => {
                let msg = format!("{err:#}");
                *self.last_runtime_error.write().await = Some(msg.clone());
                *self.last_runtime_logs.write().await =
                    msg.lines().map(|l| l.to_string()).collect();
                Err(err)
            }
        }
    }

    /// Reconnects to the Android ART extension bridge, loads all enabled plugins from SQLite,
    /// and emits `"plugins-loaded"`.
    pub async fn start_or_restart_bridge(
        &self,
        app_handle: Option<&AppHandle>,
    ) -> anyhow::Result<RuntimeStatus> {
        self.set_boot_state("starting", "Starting extension runtime...", 85);

        match self.start_bridge_only(app_handle).await {
            Ok(bridge) => {
                self.set_boot_state("loading_plugins", "Loading installed extensions...", 92);
                self.load_enabled_plugins(&bridge).await;
                let _ = self.emit_plugins_loaded().await;
                self.set_boot_state("ready", "Ready", 100);
                Ok(bridge.status().await)
            }
            Err(err) => {
                self.set_boot_state("error", &friendly_startup_error(&err), 0);
                Err(err)
            }
        }
    }

    /// Loads all enabled plugins recorded in SQLite into the active `SidecarBridge`.
    /// Loads the user's last active provider plugin first so Home starts fetching immediately,
    /// then loads any remaining enabled plugins in the background.
    async fn load_enabled_plugins(&self, bridge: &Arc<SidecarBridge>) {
        let plugins: Vec<InstalledPlugin> = match self.db.list_installed_plugins() {
            Ok(list) => list.into_iter().filter(|p| p.enabled).collect(),
            Err(err) => {
                error!("Failed to list installed plugins from SQLite: {err}");
                return;
            }
        };

        if plugins.is_empty() {
            return;
        }

        let preferred_lc = self
            .db
            .get_settings()
            .ok()
            .and_then(|s| s.last_active_provider)
            .map(|s| s.trim().to_ascii_lowercase())
            .filter(|s| !s.is_empty());

        let mut priority = Vec::new();
        let mut deferred = Vec::new();

        for plugin in plugins {
            let is_preferred = preferred_lc.as_deref().is_some_and(|pref| {
                let internal_lc = plugin.internal_name.to_ascii_lowercase();
                let name_lc = plugin.name.to_ascii_lowercase();
                internal_lc == pref
                    || name_lc == pref
                    || internal_lc.contains(pref)
                    || pref.contains(&internal_lc)
                    || name_lc.contains(pref)
                    || pref.contains(&name_lc)
            });
            if is_preferred {
                priority.push(plugin);
            } else {
                deferred.push(plugin);
            }
        }

        if priority.is_empty() && !deferred.is_empty() {
            priority.push(deferred.remove(0));
        }

        for plugin in priority {
            let path = Path::new(&plugin.file_path);
            if !path.exists() {
                warn!(
                    "Skipping enabled plugin '{}' because file does not exist: {}",
                    plugin.internal_name, plugin.file_path
                );
                self.plugin_load_errors.write().await.insert(
                    plugin.internal_name.clone(),
                    "Plugin file is missing on disk".to_string(),
                );
                continue;
            }
            match bridge.load_plugin(&plugin.internal_name, path).await {
                Ok(_) => {
                    self.plugin_load_errors
                        .write()
                        .await
                        .remove(&plugin.internal_name);
                    info!("Loaded priority plugin '{}'", plugin.internal_name);
                }
                Err(err) => {
                    let msg = format!("{err:#}");
                    self.plugin_load_errors
                        .write()
                        .await
                        .insert(plugin.internal_name.clone(), msg.clone());
                    warn!(
                        "Failed to load priority plugin '{}' on startup: {msg}",
                        plugin.internal_name
                    );
                }
            }
        }

        if !deferred.is_empty() {
            let bg_bridge = Arc::clone(bridge);
            let bg_app = self.app_handle.clone();
            let bg_errors = Arc::new(std::sync::Mutex::new(Vec::<(String, Option<String>)>::new()));
            let _ = bg_errors;
            // Clone Arc-backed references? Use app_handle.state::<AppState>() safely inside spawn
            tokio::spawn(async move {
                let mut loaded_any = false;
                let mut loaded_since_emit = 0usize;
                for plugin in deferred {
                    let path = Path::new(&plugin.file_path);
                    if !path.exists() {
                        warn!(
                            "Skipping enabled plugin '{}' because file does not exist: {}",
                            plugin.internal_name, plugin.file_path
                        );
                        #[allow(unused)]
                        if let Some(st) = bg_app.try_state::<AppState>() {
                            st.plugin_load_errors.write().await.insert(
                                plugin.internal_name.clone(),
                                "Plugin file is missing on disk".to_string(),
                            );
                        }
                        continue;
                    }
                    match bg_bridge.load_plugin(&plugin.internal_name, path).await {
                        Ok(_) => {
                            loaded_any = true;
                            loaded_since_emit += 1;
                            if let Some(st) = bg_app.try_state::<AppState>() {
                                st.plugin_load_errors
                                    .write()
                                    .await
                                    .remove(&plugin.internal_name);
                            }
                            info!("Loaded background plugin '{}'", plugin.internal_name);
                            if loaded_since_emit >= 2 {
                                loaded_since_emit = 0;
                                if let Ok(providers) = bg_bridge.list_providers().await {
                                    let _ = bg_app.emit("plugins-loaded", &providers);
                                }
                            }
                        }
                        Err(err) => {
                            let msg = format!("{err:#}");
                            if let Some(st) = bg_app.try_state::<AppState>() {
                                st.plugin_load_errors
                                    .write()
                                    .await
                                    .insert(plugin.internal_name.clone(), msg.clone());
                            }
                            warn!(
                                "Failed to load background plugin '{}' on startup: {msg}",
                                plugin.internal_name
                            );
                        }
                    }
                }
                if loaded_any {
                    if let Ok(providers) = bg_bridge.list_providers().await {
                        let _ = bg_app.emit("plugins-loaded", &providers);
                    }
                }
            });
        }
    }

    /// Returns a handle to the active `SidecarBridge`, or a helpful error if the runtime is down.
    pub async fn require_bridge(&self) -> Result<Arc<SidecarBridge>, String> {
        if let Some(bridge) = self.bridge.read().await.as_ref() {
            return Ok(Arc::clone(bridge));
        }
        let last_err = self.last_runtime_error.read().await.clone();
        Err(match last_err {
            Some(err) => format!("JVM .cs3 runtime is unavailable: {err}"),
            None => "JVM .cs3 runtime is not running".to_string(),
        })
    }

    /// Builds the current `RuntimeStatus`, even when the sidecar failed to start.
    pub async fn runtime_status(&self) -> RuntimeStatus {
        if let Some(bridge) = self.bridge.read().await.as_ref() {
            return bridge.status().await;
        }

        let jar_path = self
            .resolved_jar_path
            .read()
            .await
            .as_ref()
            .map(|p| p.to_string_lossy().into_owned());
        let java_path = self
            .last_java_path
            .read()
            .await
            .as_ref()
            .map(|p| p.to_string_lossy().into_owned());
        let last_error = self.last_runtime_error.read().await.clone();

        RuntimeStatus {
            running: false,
            java_path,
            java_version: None,
            jar_path,
            loaded_plugins: 0,
            provider_count: 0,
            last_error,
        }
    }

    /// Replaces any running mpv IPC watcher task with a new one.
    pub async fn set_mpv_ipc_task(&self, handle: JoinHandle<()>) {
        let mut guard = self.mpv_ipc_task.lock().await;
        if let Some(prev) = guard.take() {
            prev.abort();
        }
        *guard = Some(handle);
    }

    /// Cleanly terminates background tasks, native player, and the ART bridge on exit.
    pub async fn shutdown(&self) {
        self.native_player.close();

        if let Some(task) = self.mpv_ipc_task.lock().await.take() {
            task.abort();
        }

        let bridge = self.bridge.write().await.take();
        if let Some(bridge) = bridge {
            if let Err(err) = bridge.shutdown().await {
                warn!("Error shutting down SidecarBridge on exit: {err}");
            }
        }
    }
}

fn build_http_client(settings: &AppSettings) -> anyhow::Result<reqwest::Client> {
    let user_agent = settings
        .custom_user_agent
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_HTTP_USER_AGENT);

    let mut builder = reqwest::Client::builder()
        .user_agent(user_agent)
        .connect_timeout(Duration::from_secs(15));

    let doh = DohProvider::from_str_lossy(&settings.dns_provider);
    if doh != DohProvider::System {
        builder = builder.dns_resolver(std::sync::Arc::new(DohResolver::new(doh)));
    }

    if let Some(proxy_url) = settings
        .http_proxy_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let proxy = reqwest::Proxy::all(proxy_url)?;
        builder = builder.proxy(proxy);
    }

    if settings.allow_insecure_ssl {
        builder = builder.danger_accept_invalid_certs(true);
    }

    Ok(builder.build()?)
}

fn fallback_raghav_repo() -> RepositoryConfig {
    RepositoryConfig {
        id: Uuid::new_v4().to_string(),
        name: "raghav repo".to_string(),
        url: DEFAULT_RAGHAV_REPO_URL.to_string(),
        description: Some("Default pre-seeded community repository".to_string()),
        icon_url: None,
        plugin_lists: vec![
            "https://raw.githubusercontent.com/KSHITIJ8473/raghav/builds/plugins.json".to_string(),
        ],
        enabled: true,
        added_at: chrono::Utc::now().timestamp(),
    }
}

fn friendly_startup_error(err: &anyhow::Error) -> String {
    let raw = format!("{err:#}").to_ascii_lowercase();
    if raw.contains("timed out") || raw.contains("timeout") {
        return "The extension runtime took too long to start. Try restarting it.".to_string();
    }
    "The extension runtime could not start. Open Diagnostics for technical details.".to_string()
}
