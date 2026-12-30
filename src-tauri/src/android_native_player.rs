use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use tracing::warn;

use crate::android_bridge;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePlayerAvailability {
    pub available: bool,
    pub path: Option<String>,
    pub backend: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct NativePlayerTrack {
    pub id: i64,
    pub track_type: String,
    pub title: Option<String>,
    pub lang: Option<String>,
    pub codec: Option<String>,
    pub channels: Option<u32>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub selected: bool,
    pub external: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NativePlayerChapter {
    pub title: String,
    pub time: f64,
    #[serde(default)]
    pub end_time: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePlayerState {
    pub active: bool,
    pub paused: bool,
    pub paused_for_cache: bool,
    pub buffering_percent: f64,
    pub time_pos: f64,
    pub duration: f64,
    pub buffered_end: f64,
    pub volume: f64,
    pub muted: bool,
    pub speed: f64,
    pub eof_reached: bool,
    pub audio_tracks: Vec<NativePlayerTrack>,
    pub subtitle_tracks: Vec<NativePlayerTrack>,
    pub video_tracks: Vec<NativePlayerTrack>,
    #[serde(default)]
    pub chapters: Vec<NativePlayerChapter>,
    pub selected_aid: Option<i64>,
    pub selected_sid: Option<i64>,
    pub selected_vid: Option<i64>,
    pub video_ready: bool,
    #[serde(default)]
    pub video_codec: Option<String>,
    #[serde(default)]
    pub hwdec_current: Option<String>,
    #[serde(default)]
    pub video_pixel_format: Option<String>,
    #[serde(default)]
    pub demuxer_cache_bytes: Option<i64>,
    #[serde(default)]
    pub system_volume: Option<f64>,
    #[serde(default)]
    pub screen_brightness: Option<f64>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeSubtitleStyle {
    #[serde(default)]
    pub font_size: Option<u32>,
    #[serde(default)]
    pub font_family: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub bg_color: Option<String>,
    #[serde(default)]
    pub bg_opacity: Option<f64>,
    #[serde(default)]
    pub edge_style: Option<String>,
    #[serde(default)]
    pub bottom_offset: Option<u32>,
    #[serde(default)]
    pub delay_ms: Option<i64>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeExternalSubtitle {
    pub url: String,
    #[serde(default)]
    pub lang: Option<String>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub selected: bool,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativePlayerOpenRequest {
    pub url: String,
    #[serde(default)]
    pub start_secs: Option<f64>,
    #[serde(default)]
    pub volume: Option<f64>,
    #[serde(default)]
    pub muted: Option<bool>,
    #[serde(default)]
    pub playback_rate: Option<f64>,
    #[serde(default)]
    pub resize_mode: Option<String>,
    #[serde(default)]
    pub subtitles: Vec<NativeExternalSubtitle>,
    #[serde(default)]
    pub subtitle_style: Option<NativeSubtitleStyle>,
    #[serde(default)]
    pub stream_performance_mode: Option<String>,
    #[serde(default)]
    pub allow_insecure_ssl: Option<bool>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub referer: Option<String>,
    #[serde(default)]
    pub headers: Option<HashMap<String, String>>,
    #[serde(default)]
    pub audio_delay_ms: Option<i32>,
    #[serde(default)]
    pub audio_night_mode: Option<bool>,
    #[serde(default)]
    pub audio_eq_bands: Option<Vec<f64>>,
    #[serde(default)]
    pub software_decoding: Option<bool>,
    #[serde(default)]
    pub video_buffer_length_secs: Option<u32>,
    #[serde(default)]
    pub auto_rotate_video: Option<bool>,
    #[serde(default)]
    pub video_buffer_ram_mb: Option<u32>,
    #[serde(default)]
    pub volume_boost_percent: Option<u32>,
    #[serde(default)]
    pub keep_playing_in_background: Option<bool>,
}

struct PollSession {
    stop_flag: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

pub struct NativePlayerController {
    poll: Mutex<Option<PollSession>>,
}

impl Default for NativePlayerController {
    fn default() -> Self {
        Self::new()
    }
}

impl NativePlayerController {
    pub fn new() -> Self {
        Self {
            poll: Mutex::new(None),
        }
    }

    pub fn availability(&self, _app_handle: Option<&AppHandle>) -> NativePlayerAvailability {
        let ok = std::env::var("CS_ANDROID_BRIDGE_PORT")
            .ok()
            .is_some_and(|p| !p.trim().is_empty());
        NativePlayerAvailability {
            available: ok,
            path: ok.then(|| "media3-exoplayer".to_string()),
            backend: "android-media3-exoplayer".to_string(),
        }
    }

    pub fn open(
        &self,
        app_handle: &AppHandle,
        req: NativePlayerOpenRequest,
        _diag_path: Option<PathBuf>,
    ) -> Result<(), String> {
        self.stop_polling();

        let body = serde_json::to_string(&req).map_err(|e| format!("Serialize open req: {e}"))?;
        let (status, text) = android_bridge::post_json("/player/open", &body)?;
        if !(200..300).contains(&status) {
            return Err(format!("Android ExoPlayer open HTTP {status}: {text}"));
        }

        let stop_flag = Arc::new(AtomicBool::new(false));
        let thread_stop = Arc::clone(&stop_flag);
        let emit_handle = app_handle.clone();

        let handle = std::thread::Builder::new()
            .name("cs-android-player-poll".to_string())
            .spawn(move || {
                let mut seen_active = false;
                let mut inactive_polls: u32 = 0;
                while !thread_stop.load(Ordering::SeqCst) {
                    match android_bridge::get("/player/state") {
                        Ok((200, state_json)) => {
                            match serde_json::from_str::<NativePlayerState>(&state_json) {
                                Ok(state) => {
                                    if state.active {
                                        seen_active = true;
                                        inactive_polls = 0;
                                    } else {
                                        inactive_polls = inactive_polls.saturating_add(1);
                                    }
                                    let _ = emit_handle.emit("native-player-state", &state);
                                    if (seen_active && !state.active) || inactive_polls >= 40 {
                                        break;
                                    }
                                }
                                Err(err) => {
                                    warn!("Android player state deserialize error: {err}");
                                }
                            }
                        }
                        Ok(_) => {}
                        Err(e) => {
                            warn!("Android player state poll error: {e}");
                        }
                    }
                    std::thread::sleep(Duration::from_millis(150));
                }
            })
            .map_err(|e| format!("Failed spawning Android player poll thread: {e}"))?;

        *self.poll.lock().unwrap_or_else(|p| p.into_inner()) = Some(PollSession {
            stop_flag,
            thread: Some(handle),
        });

        Ok(())
    }

    pub fn command(&self, action: &str, value: Option<Value>) -> Result<(), String> {
        let body = json!({
            "action": action,
            "value": value.unwrap_or(Value::Null),
        })
        .to_string();
        let (status, _) = android_bridge::post_json("/player/command", &body)?;
        if !(200..300).contains(&status) {
            return Err(format!("Android ExoPlayer command '{action}' HTTP {status}"));
        }
        Ok(())
    }

    pub fn close(&self) {
        self.stop_polling();
        let _ = android_bridge::post_empty("/player/close");
    }

    fn stop_polling(&self) {
        let taken = self.poll.lock().unwrap_or_else(|p| p.into_inner()).take();
        if let Some(mut sess) = taken {
            sess.stop_flag.store(true, Ordering::SeqCst);
            if let Some(t) = sess.thread.take() {
                let _ = t.join();
            }
        }
    }
}

impl Drop for NativePlayerController {
    fn drop(&mut self) {
        self.stop_polling();
    }
}

pub fn trim_process_working_set() {
    // Managed by Android ART garbage collector.
}
