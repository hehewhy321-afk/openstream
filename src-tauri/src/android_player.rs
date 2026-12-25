use std::collections::HashMap;
use std::sync::Arc;

use cs_core::db::Database;
use cs_core::models::{DetectedPlayer, WatchProgress};
use serde_json::json;
use tokio::task::JoinHandle;

use crate::android_bridge;

pub fn detect_external_players() -> Vec<DetectedPlayer> {
    let Ok((200, body)) = android_bridge::get("/external/detect") else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<DetectedPlayer>>(&body).unwrap_or_default()
}

#[allow(clippy::too_many_arguments)]
pub fn launch_external_player(
    _db: Arc<Database>,
    player_id: &str,
    _custom_player_path: Option<&str>,
    url: &str,
    referer: Option<&str>,
    headers: Option<&HashMap<String, String>>,
    subtitle_url: Option<&str>,
    title: Option<&str>,
    start_secs: Option<f64>,
    _progress_context: Option<WatchProgress>,
) -> anyhow::Result<Option<JoinHandle<()>>> {
    let payload = json!({
        "playerId": player_id,
        "url": url,
        "referer": referer,
        "headers": headers,
        "subtitleUrl": subtitle_url,
        "title": title,
        "startSecs": start_secs,
    })
    .to_string();

    let (status, _) =
        android_bridge::post_json("/external/launch", &payload).map_err(|e| anyhow::anyhow!(e))?;
    if !(200..300).contains(&status) {
        anyhow::bail!("External player launch returned HTTP {status}");
    }
    Ok(None)
}
