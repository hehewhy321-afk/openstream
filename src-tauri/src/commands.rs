use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use cs_core::models::{
    ActorBioResult, AiringCalendarItem, AppSettings, BackupBundle, CustomCollection,
    DetectedPlayer, DiscordPresencePayload, DownloadTask, EnrichedMediaMetadata, EpisodeReminder,
    HomePageResponse, InstalledPlugin, LibraryItem, LoadLinksResult, MediaDetails,
    PluginHealthInfo, PluginSettings, ProviderInfo, RecommendationShelf, RepoPreview,
    RepositoryConfig, RuntimeStatus, SearchItem, SitePlugin, StorageStats, StremioAddon,
    SuggestedRepo, SyncMergeReport, UpcomingRelease, UserProfile, WatchProgress,
};
use cs_core::repo::RepoManager;
use cs_proxy::{LanSyncHostInfo, StreamMediaInfo, WatchTogetherHostInfo};
use tauri::{AppHandle, Emitter, State};
use tokio::task::JoinSet;
use tracing::warn;

use crate::metadata;
use crate::native_player::{NativePlayerAvailability, NativePlayerOpenRequest};
use crate::player;
use crate::state::{AppState, RuntimeBootState};
use crate::updater::{self, UpdateCheckResult};

fn err_str(e: impl std::fmt::Display) -> String {
    format!("{e:#}")
}

fn resolve_download_dir(settings: &AppSettings, default_dir: &Path) -> PathBuf {
    if settings.download_dir.trim().is_empty() {
        default_dir.to_path_buf()
    } else {
        PathBuf::from(settings.download_dir.trim())
    }
}

#[tauri::command]
pub fn get_runtime_boot_state(state: State<'_, AppState>) -> RuntimeBootState {
    state.get_boot_state()
}

#[tauri::command]
pub async fn get_runtime_status(state: State<'_, AppState>) -> Result<RuntimeStatus, String> {
    Ok(state.runtime_status().await)
}

#[tauri::command]
pub async fn restart_runtime(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<RuntimeStatus, String> {
    match state.start_or_restart_bridge(Some(&app)).await {
        Ok(status) => Ok(status),
        Err(_) => {
            let _ = state.emit_plugins_loaded().await;
            Ok(state.runtime_status().await)
        }
    }
}

#[tauri::command]
pub async fn get_runtime_logs(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    if let Some(bridge) = state.bridge.read().await.as_ref() {
        return Ok(bridge.get_logs().await);
    }
    let captured = state.last_runtime_logs.read().await.clone();
    if !captured.is_empty() {
        return Ok(captured);
    }
    if let Some(err) = state.last_runtime_error.read().await.as_ref() {
        return Ok(vec![format!("[runtime error] {err}")]);
    }
    Ok(Vec::new())
}

#[tauri::command]
pub async fn list_repos(state: State<'_, AppState>) -> Result<Vec<RepositoryConfig>, String> {
    state.db.list_repos().map_err(err_str)
}

#[tauri::command]
pub async fn add_repo(
    state: State<'_, AppState>,
    url: String,
) -> Result<RepositoryConfig, String> {
    let use_proxy = state
        .db
        .get_settings()
        .map(|s| s.use_github_proxy)
        .unwrap_or(false);
    let proxied = cs_core::repo::apply_github_proxy(url.trim(), use_proxy);
    let client = state.http_client();
    let repo = RepoManager::fetch_repo(&client, &proxied)
        .await
        .map_err(err_str)?;
    state.db.upsert_repo(&repo).map_err(err_str)?;
    Ok(repo)
}

#[tauri::command]
pub async fn remove_repo(state: State<'_, AppState>, repo_id: String) -> Result<(), String> {
    state.db.delete_repo(&repo_id).map_err(err_str)
}

#[tauri::command]
pub async fn fetch_repo_plugins(
    state: State<'_, AppState>,
    repo_url: String,
) -> Result<Vec<SitePlugin>, String> {
    let use_proxy = state
        .db
        .get_settings()
        .map(|s| s.use_github_proxy)
        .unwrap_or(false);
    let proxied = cs_core::repo::apply_github_proxy(repo_url.trim(), use_proxy);
    let client = state.http_client();
    RepoManager::fetch_repo_plugins(&client, &proxied)
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn preview_repo(
    state: State<'_, AppState>,
    url: String,
) -> Result<RepoPreview, String> {
    let use_proxy = state
        .db
        .get_settings()
        .map(|s| s.use_github_proxy)
        .unwrap_or(false);
    let proxied = cs_core::repo::apply_github_proxy(url.trim(), use_proxy);
    let existing = state.db.list_repos().map_err(err_str)?;
    let client = state.http_client();
    RepoManager::preview_repo(&client, &proxied, &existing)
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn fetch_suggested_repos(
    state: State<'_, AppState>,
) -> Result<Vec<SuggestedRepo>, String> {
    let client = state.http_client();
    Ok(RepoManager::fetch_suggested_repos(&client).await)
}

#[tauri::command]
pub async fn list_installed_plugins(
    state: State<'_, AppState>,
) -> Result<Vec<InstalledPlugin>, String> {
    state.db.list_installed_plugins().map_err(err_str)
}

#[tauri::command]
pub async fn install_plugin(
    app: AppHandle,
    state: State<'_, AppState>,
    mut plugin: SitePlugin,
) -> Result<InstalledPlugin, String> {
    let use_proxy = state
        .db
        .get_settings()
        .map(|s| s.use_github_proxy)
        .unwrap_or(false);
    plugin.url = cs_core::repo::apply_github_proxy(&plugin.url, use_proxy);
    let client = state.http_client();
    let installed =
        RepoManager::download_plugin_cs3(&client, &plugin, &state.paths.plugins_dir)
            .await
            .map_err(err_str)?;

    state
        .db
        .upsert_installed_plugin(&installed)
        .map_err(err_str)?;

    let mut load_err: Option<String> = None;
    if installed.enabled {
        if state.bridge.read().await.is_none() {
            if let Err(err) = state.start_or_restart_bridge(Some(&app)).await {
                load_err = Some(err_str(err));
            }
        }
        if load_err.is_none() {
            if let Some(bridge) = state.bridge.read().await.as_ref() {
                if let Err(err) = bridge
                    .load_plugin(&installed.internal_name, Path::new(&installed.file_path))
                    .await
                {
                    load_err = Some(err_str(err));
                }
            }
        }
        if let Some(ref e) = load_err {
            state
                .plugin_load_errors
                .write()
                .await
                .insert(installed.internal_name.clone(), e.clone());
        } else {
            state
                .plugin_load_errors
                .write()
                .await
                .remove(&installed.internal_name);
        }
    }

    let _ = state.emit_plugins_loaded().await;

    if let Some(e) = load_err {
        return Err(e);
    }

    Ok(installed)
}

#[tauri::command]
pub async fn import_local_cs3(
    app: AppHandle,
    state: State<'_, AppState>,
    file_path: String,
) -> Result<InstalledPlugin, String> {
    let installed =
        RepoManager::import_local_cs3(Path::new(&file_path), &state.paths.plugins_dir)
            .map_err(err_str)?;

    state
        .db
        .upsert_installed_plugin(&installed)
        .map_err(err_str)?;

    let mut load_err: Option<String> = None;
    if installed.enabled {
        if state.bridge.read().await.is_none() {
            if let Err(err) = state.start_or_restart_bridge(Some(&app)).await {
                load_err = Some(err_str(err));
            }
        }
        if load_err.is_none() {
            if let Some(bridge) = state.bridge.read().await.as_ref() {
                if let Err(err) = bridge
                    .load_plugin(&installed.internal_name, Path::new(&installed.file_path))
                    .await
                {
                    load_err = Some(err_str(err));
                }
            }
        }
        if let Some(ref e) = load_err {
            state
                .plugin_load_errors
                .write()
                .await
                .insert(installed.internal_name.clone(), e.clone());
        } else {
            state
                .plugin_load_errors
                .write()
                .await
                .remove(&installed.internal_name);
        }
    }

    let _ = state.emit_plugins_loaded().await;

    if let Some(e) = load_err {
        return Err(e);
    }

    Ok(installed)
}

#[tauri::command]
pub async fn toggle_plugin(
    state: State<'_, AppState>,
    internal_name: String,
    enabled: bool,
) -> Result<InstalledPlugin, String> {
    let plugin = state
        .db
        .set_plugin_enabled(&internal_name, enabled)
        .map_err(err_str)?;

    let mut load_err: Option<String> = None;
    if let Some(bridge) = state.bridge.read().await.as_ref() {
        if enabled {
            if let Err(err) = bridge
                .load_plugin(&plugin.internal_name, Path::new(&plugin.file_path))
                .await
            {
                let msg = err_str(err);
                load_err = Some(msg.clone());
                state
                    .plugin_load_errors
                    .write()
                    .await
                    .insert(plugin.internal_name.clone(), msg);
            } else {
                state
                    .plugin_load_errors
                    .write()
                    .await
                    .remove(&plugin.internal_name);
            }
        } else {
            let _ = bridge.unload_plugin(&plugin.internal_name).await;
            state
                .plugin_load_errors
                .write()
                .await
                .remove(&plugin.internal_name);
        }
    } else if !enabled {
        state
            .plugin_load_errors
            .write()
            .await
            .remove(&plugin.internal_name);
    }

    let _ = state.emit_plugins_loaded().await;

    if let Some(e) = load_err {
        return Err(e);
    }

    Ok(plugin)
}

#[tauri::command]
pub async fn uninstall_plugin(
    state: State<'_, AppState>,
    internal_name: String,
) -> Result<(), String> {
    let plugins = state.db.list_installed_plugins().map_err(err_str)?;
    let existing = plugins.into_iter().find(|p| p.internal_name == internal_name);

    if let Some(bridge) = state.bridge.read().await.as_ref() {
        let _ = bridge.unload_plugin(&internal_name).await;
    }

    state
        .plugin_load_errors
        .write()
        .await
        .remove(&internal_name);

    if let Some(plugin) = existing {
        let file = Path::new(&plugin.file_path);
        if file.exists() {
            let _ = std::fs::remove_file(file);
        }
    }

    state
        .db
        .delete_installed_plugin(&internal_name)
        .map_err(err_str)?;

    let _ = state.emit_plugins_loaded().await;

    Ok(())
}

#[tauri::command]
pub async fn check_plugin_updates(state: State<'_, AppState>) -> Result<Vec<SitePlugin>, String> {
    let installed = state.db.list_installed_plugins().map_err(err_str)?;
    if installed.is_empty() {
        return Ok(Vec::new());
    }

    let repos = state.db.list_repos().map_err(err_str)?;
    let installed_versions: HashMap<String, i64> = installed
        .into_iter()
        .map(|p| (p.internal_name, p.version))
        .collect();

    let client = state.http_client();
    let mut updates = Vec::new();
    for repo in repos.into_iter().filter(|r| r.enabled) {
        match RepoManager::fetch_repo_plugins(&client, &repo.url).await {
            Ok(remote_plugins) => {
                for remote in remote_plugins {
                    if let Some(&local_ver) = installed_versions.get(&remote.internal_name) {
                        if remote.version > local_ver {
                            updates.push(remote);
                        }
                    }
                }
            }
            Err(err) => {
                warn!("Failed to check updates from repo '{}': {err}", repo.url);
            }
        }
    }

    Ok(updates)
}

#[tauri::command]
pub async fn get_plugin_settings(
    state: State<'_, AppState>,
    plugin_id: String,
) -> Result<PluginSettings, String> {
    let bridge = state.require_bridge().await?;
    bridge.get_plugin_settings(&plugin_id).await.map_err(err_str)
}

#[tauri::command]
pub async fn save_plugin_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    plugin_id: String,
    domain_overrides: HashMap<String, String>,
    entries: HashMap<String, String>,
) -> Result<PluginSettings, String> {
    let bridge = state.require_bridge().await?;
    let updated = bridge
        .save_plugin_settings(&plugin_id, domain_overrides, entries)
        .await
        .map_err(err_str)?;
    let _ = app.emit("plugins-loaded", bridge.list_providers().await.unwrap_or_default());
    Ok(updated)
}

fn stremio_virtual_provider() -> ProviderInfo {
    ProviderInfo {
        name: "Stremio".to_string(),
        main_url: "stremio://addons".to_string(),
        lang: "en".to_string(),
        has_main_page: true,
        has_quick_search: true,
        supported_types: vec![
            "Movie".to_string(),
            "TvSeries".to_string(),
            "Anime".to_string(),
        ],
        source_plugin: "stremio-addons".to_string(),
    }
}

fn parse_stremio_uri(raw: &str) -> Option<(String, String, Option<i32>, Option<i32>)> {
    let trimmed = raw.trim();
    let rest = trimmed
        .strip_prefix("stremio:")
        .or_else(|| trimmed.strip_prefix("cinemeta:"))?;
    let parts: Vec<&str> = rest.split(':').collect();
    if parts.len() < 2 {
        return None;
    }
    let kind = parts[0].to_string();
    if parts.len() >= 4 {
        let season = parts[parts.len() - 2].parse::<i32>().ok();
        let episode = parts[parts.len() - 1].parse::<i32>().ok();
        if season.is_some() && episode.is_some() {
            let id = parts[1..parts.len() - 2].join(":");
            return Some((kind, id, season, episode));
        }
    }
    let id = parts[1..].join(":");
    if id.is_empty() {
        return None;
    }
    Some((kind, id, None, None))
}

#[tauri::command]
pub async fn list_providers(state: State<'_, AppState>) -> Result<Vec<ProviderInfo>, String> {
    let mut providers = match state.bridge.read().await.as_ref().cloned() {
        Some(bridge) => bridge.list_providers().await.unwrap_or_default(),
        None => Vec::new(),
    };
    let has_enabled_stremio = state
        .db
        .list_stremio_addons()
        .map(|list| list.iter().any(|a| a.enabled))
        .unwrap_or(false);
    if has_enabled_stremio && providers.iter().all(|p| !p.name.eq_ignore_ascii_case("Stremio")) {
        providers.push(stremio_virtual_provider());
    }
    Ok(providers)
}

#[tauri::command]
pub async fn refresh_providers(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<ProviderInfo>, String> {
    if state.bridge.read().await.is_none() {
        state
            .start_or_restart_bridge(Some(&app))
            .await
            .map_err(err_str)?;
    }

    let bridge = state.require_bridge().await?;
    let mut providers = bridge.list_providers().await.map_err(err_str)?;
    let has_enabled_stremio = state
        .db
        .list_stremio_addons()
        .map(|list| list.iter().any(|a| a.enabled))
        .unwrap_or(false);
    if has_enabled_stremio && providers.iter().all(|p| !p.name.eq_ignore_ascii_case("Stremio")) {
        providers.push(stremio_virtual_provider());
    }
    let _ = app.emit("plugins-loaded", &providers);
    Ok(providers)
}

#[tauri::command]
pub async fn get_home_page(
    state: State<'_, AppState>,
    api_name: String,
    page: u32,
    request_id: Option<String>,
) -> Result<HomePageResponse, String> {
    if api_name.eq_ignore_ascii_case("Stremio") {
        let addons = state.db.list_stremio_addons().map_err(err_str)?;
        let client = state.http_client();
        return Ok(cs_core::stremio::fetch_stremio_home_catalogs(&client, &addons).await);
    }
    let bridge = state.require_bridge().await?;
    bridge
        .get_main_page_with_request(&api_name, page, request_id.as_deref())
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn search_provider(
    state: State<'_, AppState>,
    api_name: String,
    query: String,
    page: u32,
) -> Result<Vec<SearchItem>, String> {
    if api_name.eq_ignore_ascii_case("Stremio") {
        let addons = state.db.list_stremio_addons().map_err(err_str)?;
        let client = state.http_client();
        return Ok(cs_core::stremio::search_stremio_catalogs(&client, &addons, &query).await);
    }
    let bridge = state.require_bridge().await?;
    bridge.search(&api_name, &query, page).await.map_err(err_str)
}

#[tauri::command]
pub async fn search_all_providers(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<SearchItem>, String> {
    let mut set = JoinSet::new();

    if let Some(bridge) = state.bridge.read().await.as_ref().cloned() {
        let providers = bridge.list_providers().await.unwrap_or_default();
        for provider in providers {
            let b = Arc::clone(&bridge);
            let q = query.clone();
            set.spawn(async move {
                let res = if provider.has_quick_search {
                    b.quick_search(&provider.name, &q).await
                } else {
                    b.search(&provider.name, &q, 1).await
                };
                (provider.name, res)
            });
        }
    }

    let addons = state.db.list_stremio_addons().unwrap_or_default();
    if addons.iter().any(|a| a.enabled) {
        let client = state.http_client();
        let q = query.clone();
        set.spawn(async move {
            let items = cs_core::stremio::search_stremio_catalogs(&client, &addons, &q).await;
            ("Stremio".to_string(), Ok(items))
        });
    }

    let mut results = Vec::new();
    while let Some(joined) = set.join_next().await {
        match joined {
            Ok((_name, Ok(items))) => results.extend(items),
            Ok((name, Err(err))) => warn!("Provider '{name}' failed during global search: {err}"),
            Err(err) => warn!("Search task join error: {err}"),
        }
    }

    Ok(results)
}

#[tauri::command]
pub async fn search_web_catalog(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<SearchItem>, String> {
    let client = state.http_client();
    Ok(cs_core::stremio::search_web_catalog(&client, &query).await)
}

#[tauri::command]
pub async fn resolve_imdb_id(
    state: State<'_, AppState>,
    title: String,
    year: Option<i32>,
    tv_type: Option<String>,
) -> Result<Option<String>, String> {
    let client = state.http_client();
    let media_type = tv_type
        .as_deref()
        .map(|t| {
            let low = t.to_ascii_lowercase();
            if low.contains("tv") || low.contains("series") || low.contains("anime") || low.contains("show") {
                "series"
            } else {
                "movie"
            }
        })
        .unwrap_or("movie");
    Ok(crate::metadata::resolve_imdb_id_by_title(&client, &title, media_type, year).await)
}

#[tauri::command]
pub async fn get_media_details(
    state: State<'_, AppState>,
    api_name: String,
    url: String,
) -> Result<MediaDetails, String> {
    if api_name.eq_ignore_ascii_case("Stremio")
        || api_name.eq_ignore_ascii_case("Server")
        || url.starts_with("stremio:")
        || url.starts_with("cinemeta:")
    {
        if let Some((kind, id, _, _)) = parse_stremio_uri(&url) {
            let addons = if api_name.eq_ignore_ascii_case("Server") {
                Vec::new()
            } else {
                state.db.list_stremio_addons().unwrap_or_default()
            };
            let client = state.http_client();
            let mut details = cs_core::stremio::fetch_stremio_meta(&client, &addons, &kind, &id)
                .await
                .map_err(err_str)?;
            if api_name.eq_ignore_ascii_case("Server") || url.starts_with("cinemeta:") {
                details.api_name = api_name;
                details.url = url;
            }
            return Ok(details);
        }
    }
    let bridge = state.require_bridge().await?;
    bridge.load(&api_name, &url).await.map_err(err_str)
}

#[tauri::command]
pub async fn get_stream_links(
    state: State<'_, AppState>,
    api_name: String,
    data: String,
    stream_id: Option<String>,
) -> Result<LoadLinksResult, String> {
    if api_name.eq_ignore_ascii_case("Stremio") || data.starts_with("stremio:") {
        if let Some((kind, id, season, episode)) = parse_stremio_uri(&data) {
            let addons = state.db.list_stremio_addons().map_err(err_str)?;
            let client = state.http_client();
            let (links, subtitles) = cs_core::stremio::fetch_stremio_streams(
                &client,
                &addons,
                &kind,
                &id,
                season,
                episode,
            )
            .await;
            return Ok(LoadLinksResult { links, subtitles });
        }
    }
    let bridge = state.require_bridge().await?;
    bridge
        .load_links_streaming(&api_name, &data, stream_id.as_deref())
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn create_stream_session(
    state: State<'_, AppState>,
    url: String,
    referer: Option<String>,
    headers: Option<HashMap<String, String>>,
    link_type: Option<String>,
) -> Result<String, String> {
    Ok(state.proxy.register_stream_with_kind(
        url,
        referer,
        headers.unwrap_or_default(),
        link_type.as_deref(),
    ))
}

#[tauri::command]
pub async fn get_cast_stream_url(
    state: State<'_, AppState>,
    url: String,
    referer: Option<String>,
    headers: Option<HashMap<String, String>>,
    link_type: Option<String>,
) -> Result<String, String> {
    state
        .proxy
        .register_cast_stream(
            url,
            referer,
            headers.unwrap_or_default(),
            link_type.as_deref(),
        )
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn get_cast_local_file_url(
    state: State<'_, AppState>,
    file_path: String,
) -> Result<String, String> {
    state
        .proxy
        .register_cast_local_file(PathBuf::from(file_path))
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn get_cast_subtitle_url(
    state: State<'_, AppState>,
    url: String,
    headers: Option<HashMap<String, String>>,
) -> Result<String, String> {
    state
        .proxy
        .register_cast_subtitle(url, headers.unwrap_or_default())
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn start_watch_together_host(
    state: State<'_, AppState>,
    room_code: Option<String>,
) -> Result<WatchTogetherHostInfo, String> {
    state
        .proxy
        .start_watch_together_host(room_code)
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn probe_stream_tracks(
    state: State<'_, AppState>,
    url: String,
    referer: Option<String>,
    headers: Option<HashMap<String, String>>,
) -> Result<StreamMediaInfo, String> {
    Ok(state
        .proxy
        .probe_url_tracks(&url, referer.as_deref(), &headers.unwrap_or_default())
        .await)
}

#[tauri::command]
pub async fn create_subtitle_url(
    state: State<'_, AppState>,
    url: String,
    headers: Option<HashMap<String, String>>,
) -> Result<String, String> {
    Ok(state
        .proxy
        .register_subtitle(url, headers.unwrap_or_default()))
}

#[tauri::command]
pub fn get_proxy_base_url(state: State<'_, AppState>) -> String {
    state.proxy.base_url()
}

#[tauri::command]
pub async fn create_image_proxy_url(
    state: State<'_, AppState>,
    url: String,
    referer: Option<String>,
) -> Result<String, String> {
    Ok(state.proxy.image_proxy_url(&url, referer.as_deref()))
}

#[tauri::command]
pub async fn detect_external_players() -> Result<Vec<DetectedPlayer>, String> {
    tokio::task::spawn_blocking(player::detect_external_players)
        .await
        .map_err(err_str)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn launch_external_player(
    state: State<'_, AppState>,
    player_id: String,
    url: String,
    referer: Option<String>,
    headers: Option<HashMap<String, String>>,
    subtitle_url: Option<String>,
    title: Option<String>,
    start_secs: Option<f64>,
    progress_context: Option<WatchProgress>,
) -> Result<(), String> {
    let settings = state.db.get_settings().unwrap_or_default();
    let custom_path = settings.custom_player_path.clone();
    let db = Arc::clone(&state.db);

    let handle = tokio::task::spawn_blocking(move || {
        player::launch_external_player(
            db,
            &player_id,
            custom_path.as_deref(),
            &url,
            referer.as_deref(),
            headers.as_ref(),
            subtitle_url.as_deref(),
            title.as_deref(),
            start_secs,
            progress_context,
        )
    })
    .await
    .map_err(err_str)?
    .map_err(err_str)?;

    if let Some(ipc_task) = handle {
        state.set_mpv_ipc_task(ipc_task).await;
    }

    Ok(())
}

#[tauri::command]
pub async fn native_player_available(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<NativePlayerAvailability, String> {
    let controller = Arc::clone(&state.native_player);
    tokio::task::spawn_blocking(move || controller.availability(Some(&app)))
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn native_player_open(
    app: AppHandle,
    state: State<'_, AppState>,
    mut req: NativePlayerOpenRequest,
) -> Result<(), String> {
    if req.allow_insecure_ssl.is_none() || req.stream_performance_mode.is_none() {
        if let Ok(settings) = state.db.get_settings() {
            if req.allow_insecure_ssl.is_none() {
                req.allow_insecure_ssl = Some(settings.allow_insecure_ssl);
            }
            if req.stream_performance_mode.is_none() {
                req.stream_performance_mode = Some(settings.stream_performance_mode);
            }
        }
    }
    let controller = Arc::clone(&state.native_player);
    let diag_path = Some(state.paths.data_dir.join("player-diag.json"));
    tokio::task::spawn_blocking(move || controller.open(&app, req, diag_path))
        .await
        .map_err(err_str)?
}

#[tauri::command]
pub async fn native_player_command(
    state: State<'_, AppState>,
    action: String,
    value: Option<serde_json::Value>,
) -> Result<(), String> {
    let controller = Arc::clone(&state.native_player);
    tokio::task::spawn_blocking(move || controller.command(&action, value))
        .await
        .map_err(err_str)?
}

#[tauri::command]
pub async fn native_player_close(state: State<'_, AppState>) -> Result<(), String> {
    let controller = Arc::clone(&state.native_player);
    tokio::task::spawn_blocking(move || controller.close())
        .await
        .map_err(err_str)
}

#[tauri::command]
pub fn release_player_memory(state: State<'_, AppState>) {
    state.proxy.clear_media_sessions();
    crate::native_player::trim_process_working_set();
}

#[tauri::command]
pub fn set_window_fullscreen(_window: tauri::WebviewWindow, fullscreen: bool) -> Result<(), String> {
    let body = serde_json::json!({ "fullscreen": fullscreen }).to_string();
    let _ = crate::android_bridge::post_json("/window/fullscreen", &body)?;
    Ok(())
}

#[tauri::command]
pub fn is_window_fullscreen(_window: tauri::WebviewWindow) -> Result<bool, String> {
    Ok(false)
}

#[tauri::command]
pub fn set_window_popup_mode(
    _window: tauri::WebviewWindow,
    _state: State<'_, AppState>,
    enabled: bool,
) -> Result<bool, String> {
    if enabled {
        let (status, _) = crate::android_bridge::post_empty("/window/pip")?;
        return Ok((200..300).contains(&status));
    }
    Ok(false)
}

#[tauri::command]
pub fn set_auto_pip(enabled: bool) -> Result<(), String> {
    let body = serde_json::json!({ "autoEnter": enabled }).to_string();
    let _ = crate::android_bridge::post_json("/window/pip-config", &body)?;
    Ok(())
}

#[tauri::command]
pub fn set_screen_orientation(mode: String) -> Result<(), String> {
    let body = serde_json::json!({ "mode": mode }).to_string();
    let _ = crate::android_bridge::post_json("/window/orientation", &body)?;
    Ok(())
}

#[tauri::command]
pub async fn cast_discover_devices() -> Result<serde_json::Value, String> {
    tokio::task::spawn_blocking(|| {
        let (status, text) = crate::android_bridge::get_with_timeout(
            "/cast/devices",
            std::time::Duration::from_secs(15),
        )?;
        if !(200..300).contains(&status) {
            return Err(format!("Cast discovery HTTP {status}: {text}"));
        }
        serde_json::from_str(&text).map_err(|e| format!("Cast discovery JSON error: {e}"))
    })
    .await
    .map_err(err_str)?
}

#[tauri::command]
pub async fn cast_get_state() -> Result<serde_json::Value, String> {
    tokio::task::spawn_blocking(|| {
        let (status, text) = crate::android_bridge::get("/cast/state")?;
        if !(200..300).contains(&status) {
            return Err(format!("Cast state HTTP {status}: {text}"));
        }
        serde_json::from_str(&text).map_err(|e| format!("Cast state JSON error: {e}"))
    })
    .await
    .map_err(err_str)?
}

#[tauri::command]
pub async fn cast_load_media(req: serde_json::Value) -> Result<serde_json::Value, String> {
    tokio::task::spawn_blocking(move || {
        let body = serde_json::to_string(&req).map_err(err_str)?;
        let (status, text) = crate::android_bridge::post_json_with_timeout(
            "/cast/load",
            &body,
            std::time::Duration::from_secs(20),
        )?;
        let parsed: serde_json::Value = serde_json::from_str(&text)
            .unwrap_or_else(|_| serde_json::json!({ "ok": false, "error": text }));
        if !(200..300).contains(&status) {
            let msg = parsed
                .get("error")
                .and_then(|v| v.as_str())
                .unwrap_or("Failed to cast media");
            return Err(msg.to_string());
        }
        Ok(parsed)
    })
    .await
    .map_err(err_str)?
}

#[tauri::command]
pub async fn cast_command(
    action: String,
    value: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    tokio::task::spawn_blocking(move || {
        let body = serde_json::json!({
            "action": action,
            "value": value.unwrap_or(serde_json::Value::Null),
        })
        .to_string();
        let (status, text) = crate::android_bridge::post_json("/cast/command", &body)?;
        let parsed: serde_json::Value = serde_json::from_str(&text)
            .unwrap_or_else(|_| serde_json::json!({ "ok": false, "error": text }));
        if !(200..300).contains(&status) {
            let msg = parsed
                .get("error")
                .and_then(|v| v.as_str())
                .unwrap_or("Cast command failed");
            return Err(msg.to_string());
        }
        Ok(parsed)
    })
    .await
    .map_err(err_str)?
}

#[tauri::command]
pub async fn get_biometric_status() -> Result<serde_json::Value, String> {
    tokio::task::spawn_blocking(|| {
        let (status, text) = crate::android_bridge::get("/security/biometric-status")?;
        if !(200..300).contains(&status) {
            return Err(format!("Biometric status HTTP {status}: {text}"));
        }
        serde_json::from_str(&text).map_err(|e| format!("Biometric status JSON error: {e}"))
    })
    .await
    .map_err(err_str)?
}

#[tauri::command]
pub async fn authenticate_biometric(
    title: Option<String>,
    subtitle: Option<String>,
) -> Result<serde_json::Value, String> {
    tokio::task::spawn_blocking(move || {
        let body = serde_json::json!({
            "title": title.unwrap_or_else(|| "Unlock CloudStream".to_string()),
            "subtitle": subtitle.unwrap_or_else(|| "Verify your identity to continue".to_string()),
        })
        .to_string();
        let (status, text) = crate::android_bridge::post_json_with_timeout(
            "/security/biometric-auth",
            &body,
            std::time::Duration::from_secs(65),
        )?;
        if !(200..300).contains(&status) {
            return Err(format!("Biometric auth HTTP {status}: {text}"));
        }
        serde_json::from_str(&text).map_err(|e| format!("Biometric auth JSON error: {e}"))
    })
    .await
    .map_err(err_str)?
}

#[tauri::command]
pub async fn get_battery_optimization_status() -> Result<serde_json::Value, String> {
    tokio::task::spawn_blocking(|| {
        let (status, text) = crate::android_bridge::get("/system/battery-status")?;
        if !(200..300).contains(&status) {
            return Err(format!("Battery status HTTP {status}: {text}"));
        }
        serde_json::from_str(&text).map_err(|e| format!("Battery status JSON error: {e}"))
    })
    .await
    .map_err(err_str)?
}

#[tauri::command]
pub async fn request_battery_optimization_exemption() -> Result<bool, String> {
    tokio::task::spawn_blocking(|| {
        let (status, _) = crate::android_bridge::post_empty("/system/battery-optimize")?;
        Ok((200..300).contains(&status))
    })
    .await
    .map_err(err_str)?
}

#[tauri::command]
pub async fn get_storage_directories(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let fallback_dir = state.paths.downloads_dir.to_string_lossy().into_owned();
    tokio::task::spawn_blocking(move || match crate::android_bridge::get("/storage/dirs") {
        Ok((status, text)) if (200..300).contains(&status) => {
            serde_json::from_str(&text).map_err(|e| format!("Storage dirs JSON error: {e}"))
        }
        _ => Ok(serde_json::json!({
            "internalDownloads": fallback_dir,
            "externalDownloads": fallback_dir,
            "externalMovies": fallback_dir,
            "scopedStorageOnly": false
        })),
    })
    .await
    .map_err(err_str)?
}

#[tauri::command]
pub async fn pick_download_directory() -> Result<serde_json::Value, String> {
    tokio::task::spawn_blocking(|| {
        let (status, text) = crate::android_bridge::post_json_with_timeout(
            "/storage/pick-dir",
            "{}",
            std::time::Duration::from_secs(125),
        )?;
        if !(200..300).contains(&status) {
            return Err(format!("Folder picker HTTP {status}: {text}"));
        }
        serde_json::from_str(&text).map_err(|e| format!("Folder picker JSON error: {e}"))
    })
    .await
    .map_err(err_str)?
}

#[tauri::command]
pub async fn request_all_files_access() -> Result<bool, String> {
    tokio::task::spawn_blocking(|| {
        let (status, _) = crate::android_bridge::post_empty("/storage/request-all-files")?;
        Ok((200..300).contains(&status))
    })
    .await
    .map_err(err_str)?
}

#[tauri::command]
pub async fn clear_app_caches(state: State<'_, AppState>) -> Result<u64, String> {
    state.proxy.clear_media_sessions();
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || cs_core::paths::clear_dex_cache(&paths))
        .await
        .map_err(err_str)?
        .map_err(err_str)
}

#[tauri::command]
pub fn start_window_drag(_window: tauri::WebviewWindow) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub async fn enrich_media_metadata(
    state: State<'_, AppState>,
    title: String,
    year: Option<i32>,
    tv_type: Option<String>,
    existing_actors: Option<Vec<String>>,
    imdb_id: Option<String>,
) -> Result<EnrichedMediaMetadata, String> {
    let client = state.http_client();
    let actors = existing_actors.unwrap_or_default();
    Ok(metadata::enrich_media_metadata_cached(
        &client,
        &state.metadata_cache,
        &title,
        year,
        tv_type.as_deref(),
        &actors,
        imdb_id.as_deref(),
    )
    .await)
}

#[tauri::command]
pub async fn get_actor_bio(
    state: State<'_, AppState>,
    name: String,
) -> Result<ActorBioResult, String> {
    let client = state.http_client();
    metadata::get_actor_bio_cached(&client, &state.metadata_cache, &name).await
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn get_skip_segments(
    state: State<'_, AppState>,
    title: String,
    tv_type: Option<String>,
    season: Option<i32>,
    episode: Option<i32>,
    duration_secs: Option<f64>,
    imdb_id: Option<String>,
    mal_id: Option<i64>,
) -> Result<Vec<cs_core::models::SkipSegment>, String> {
    let client = state.http_client();
    Ok(metadata::get_skip_segments_cached(
        &client,
        &state.metadata_cache,
        &title,
        tv_type.as_deref(),
        season,
        episode,
        duration_secs,
        imdb_id.as_deref(),
        mal_id,
    )
    .await)
}

fn active_profile_id_from_state(state: &AppState) -> String {
    state
        .db
        .get_settings()
        .map(|s| s.active_profile_id)
        .ok()
        .filter(|id| !id.trim().is_empty())
        .unwrap_or_else(|| "default".to_string())
}

#[tauri::command]
pub async fn list_library(
    state: State<'_, AppState>,
    profile_id: Option<String>,
) -> Result<Vec<LibraryItem>, String> {
    let pid = profile_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| active_profile_id_from_state(&state));
    state.db.list_library_for_profile(&pid).map_err(err_str)
}

#[tauri::command]
pub async fn upsert_library_item(
    state: State<'_, AppState>,
    mut item: LibraryItem,
) -> Result<LibraryItem, String> {
    if item.profile_id.trim().is_empty() || item.profile_id == "default" {
        let active_pid = active_profile_id_from_state(&state);
        item.profile_id = active_pid;
    }
    state.db.upsert_library_item(&item).map_err(err_str)?;
    Ok(item)
}

#[tauri::command]
pub async fn remove_library_item(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_library_item(&id).map_err(err_str)
}

#[tauri::command]
pub async fn list_watch_history(
    state: State<'_, AppState>,
    profile_id: Option<String>,
) -> Result<Vec<WatchProgress>, String> {
    let pid = profile_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| active_profile_id_from_state(&state));
    state
        .db
        .list_watch_history_for_profile(&pid)
        .map_err(err_str)
}

#[tauri::command]
pub async fn save_watch_progress(
    state: State<'_, AppState>,
    mut progress: WatchProgress,
) -> Result<WatchProgress, String> {
    if progress.profile_id.trim().is_empty() || progress.profile_id == "default" {
        let active_pid = active_profile_id_from_state(&state);
        progress.profile_id = active_pid;
    }
    state
        .db
        .upsert_watch_progress(&progress)
        .map_err(err_str)?;
    Ok(progress)
}

#[tauri::command]
pub async fn clear_watch_history(
    state: State<'_, AppState>,
    profile_id: Option<String>,
) -> Result<(), String> {
    let pid = profile_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| active_profile_id_from_state(&state));
    state
        .db
        .clear_watch_history_for_profile(&pid)
        .map_err(err_str)
}

#[tauri::command]
pub async fn delete_watch_progress(
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    state.db.delete_watch_progress(&id).map_err(err_str)
}

#[tauri::command]
pub async fn list_profiles(state: State<'_, AppState>) -> Result<Vec<UserProfile>, String> {
    state.db.list_profiles().map_err(err_str)
}

#[tauri::command]
pub async fn save_profile(
    state: State<'_, AppState>,
    profile: UserProfile,
) -> Result<UserProfile, String> {
    state.db.upsert_profile(&profile).map_err(err_str)?;
    Ok(profile)
}

#[tauri::command]
pub async fn delete_profile(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_profile(&id).map_err(err_str)?;
    if let Ok(mut settings) = state.db.get_settings() {
        if settings.active_profile_id == id {
            settings.active_profile_id = "default".to_string();
            let _ = state.db.save_settings(&settings);
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn switch_profile(
    state: State<'_, AppState>,
    id: String,
) -> Result<AppSettings, String> {
    let mut settings = state.db.get_settings().map_err(err_str)?;
    settings.active_profile_id = id.trim().to_string();
    state.db.save_settings(&settings).map_err(err_str)?;
    Ok(settings)
}

#[tauri::command]
pub async fn list_collections(
    state: State<'_, AppState>,
    profile_id: Option<String>,
) -> Result<Vec<CustomCollection>, String> {
    let pid = profile_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| active_profile_id_from_state(&state));
    state.db.list_collections(&pid).map_err(err_str)
}

#[tauri::command]
pub async fn save_collection(
    state: State<'_, AppState>,
    mut collection: CustomCollection,
) -> Result<CustomCollection, String> {
    if collection.profile_id.trim().is_empty() {
        collection.profile_id = active_profile_id_from_state(&state);
    }
    state.db.upsert_collection(&collection).map_err(err_str)?;
    Ok(collection)
}

#[tauri::command]
pub async fn delete_collection(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_collection(&id).map_err(err_str)
}

#[tauri::command]
pub async fn get_unified_home_catalog(
    state: State<'_, AppState>,
    kids_mode: Option<bool>,
) -> Result<HomePageResponse, String> {
    let client = state.http_client();
    Ok(metadata::get_unified_home_catalog_cached(
        &client,
        &state.metadata_cache,
        kids_mode.unwrap_or(false),
    )
    .await)
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn get_smart_recommendations(
    state: State<'_, AppState>,
    title: String,
    tv_type: Option<String>,
    genres: Option<Vec<String>>,
    actors: Option<Vec<String>>,
    year: Option<i32>,
    kids_mode: Option<bool>,
) -> Result<Vec<RecommendationShelf>, String> {
    let client = state.http_client();
    Ok(metadata::get_smart_recommendations_cached(
        &client,
        &state.metadata_cache,
        &title,
        tv_type.as_deref(),
        &genres.unwrap_or_default(),
        &actors.unwrap_or_default(),
        year,
        kids_mode.unwrap_or(false),
    )
    .await)
}

#[tauri::command]
pub async fn update_discord_presence(
    _state: State<'_, AppState>,
    _payload: DiscordPresencePayload,
) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub async fn clear_discord_presence(_state: State<'_, AppState>) -> Result<(), String> {
    Ok(())
}

#[tauri::command]
pub async fn cleanup_offline_downloads(
    state: State<'_, AppState>,
    watched_titles: Option<Vec<String>>,
) -> Result<usize, String> {
    let settings = state.db.get_settings().unwrap_or_default();
    let max_bytes = (settings.offline_storage_limit_gb as u64) * 1024 * 1024 * 1024;
    let titles = if settings.auto_delete_watched_downloads {
        watched_titles.unwrap_or_default()
    } else {
        Vec::new()
    };
    state
        .db
        .prune_offline_downloads(max_bytes, &titles)
        .map_err(err_str)
}

#[tauri::command]
pub async fn list_downloads(state: State<'_, AppState>) -> Result<Vec<DownloadTask>, String> {
    state.downloads.list_downloads().map_err(err_str)
}

#[tauri::command]
pub async fn start_download(
    state: State<'_, AppState>,
    title: String,
    episode_name: Option<String>,
    url: String,
    headers: Option<HashMap<String, String>>,
    referer: Option<String>,
    poster_url: Option<String>,
) -> Result<DownloadTask, String> {
    let settings = state.db.get_settings().unwrap_or_default();
    let download_dir = if settings.download_dir.trim().is_empty() {
        state.paths.downloads_dir.clone()
    } else {
        PathBuf::from(settings.download_dir.trim())
    };

    std::fs::create_dir_all(&download_dir).map_err(err_str)?;

    state
        .downloads
        .start_download(
            title,
            episode_name,
            url,
            &download_dir,
            headers,
            referer,
            poster_url,
        )
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn pause_download(state: State<'_, AppState>, id: String) -> Result<DownloadTask, String> {
    state.downloads.pause_download(&id).map_err(err_str)
}

#[tauri::command]
pub async fn resume_download(state: State<'_, AppState>, id: String) -> Result<DownloadTask, String> {
    let settings = state.db.get_settings().unwrap_or_default();
    let download_dir = if settings.download_dir.trim().is_empty() {
        state.paths.downloads_dir.clone()
    } else {
        PathBuf::from(settings.download_dir.trim())
    };
    state
        .downloads
        .resume_download(&id, &download_dir)
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn pause_all_downloads(state: State<'_, AppState>) -> Result<usize, String> {
    state.downloads.pause_all_downloads().map_err(err_str)
}

#[tauri::command]
pub async fn resume_all_downloads(state: State<'_, AppState>) -> Result<usize, String> {
    let settings = state.db.get_settings().unwrap_or_default();
    let download_dir = if settings.download_dir.trim().is_empty() {
        state.paths.downloads_dir.clone()
    } else {
        PathBuf::from(settings.download_dir.trim())
    };
    state
        .downloads
        .resume_all_downloads(&download_dir)
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn cancel_download(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.downloads.cancel_download(&id).map_err(err_str)
}

#[tauri::command]
pub async fn retry_download(state: State<'_, AppState>, id: String) -> Result<DownloadTask, String> {
    let settings = state.db.get_settings().unwrap_or_default();
    let download_dir = if settings.download_dir.trim().is_empty() {
        state.paths.downloads_dir.clone()
    } else {
        PathBuf::from(settings.download_dir.trim())
    };
    state
        .downloads
        .retry_download(&id, &download_dir)
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn delete_download(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let _ = state.downloads.cancel_download(&id);
    if let Ok(tasks) = state.db.list_downloads() {
        if let Some(task) = tasks.into_iter().find(|t| t.id == id) {
            let p = Path::new(&task.output_path);
            if p.exists() {
                let _ = std::fs::remove_file(p);
            }
            cs_core::downloads::DownloadManager::cleanup_sidecar_files(&task.output_path);
        }
    }
    state.db.delete_download(&id).map_err(err_str)
}

#[tauri::command]
pub async fn open_downloads_folder(
    _app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let settings = state.db.get_settings().unwrap_or_default();
    let download_dir = if settings.download_dir.trim().is_empty() {
        state.paths.downloads_dir.clone()
    } else {
        PathBuf::from(settings.download_dir.trim())
    };
    std::fs::create_dir_all(&download_dir).map_err(err_str)?;
    Err("Use the Android Files app to browse downloaded videos.".to_string())
}

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    let mut settings = state.db.get_settings().map_err(err_str)?;
    if settings.download_dir.trim().is_empty() {
        settings.download_dir = state.paths.downloads_dir.to_string_lossy().into_owned();
    }
    Ok(settings)
}

#[tauri::command]
pub async fn save_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    mut settings: AppSettings,
) -> Result<AppSettings, String> {
    if settings.download_dir.trim().is_empty() {
        settings.download_dir = state.paths.downloads_dir.to_string_lossy().into_owned();
    }
    let prev = state.db.get_settings().unwrap_or_default();

    let network_changed = prev.custom_user_agent != settings.custom_user_agent
        || prev.http_proxy_url != settings.http_proxy_url
        || prev.allow_insecure_ssl != settings.allow_insecure_ssl;
    if network_changed {
        state.reconfigure_network(&settings).map_err(err_str)?;
    }

    state.db.save_settings(&settings).map_err(err_str)?;

    let sidecar_changed = network_changed
        || prev.java_path != settings.java_path
        || prev.jvm_max_heap_mb != settings.jvm_max_heap_mb
        || prev.provider_timeout_secs != settings.provider_timeout_secs
        || prev.dns_provider != settings.dns_provider;
    if sidecar_changed {
        let _ = state.start_or_restart_bridge(Some(&app)).await;
    }

    Ok(settings)
}

#[tauri::command]
pub async fn get_storage_stats(state: State<'_, AppState>) -> Result<StorageStats, String> {
    let settings = state.db.get_settings().unwrap_or_default();
    let download_dir = resolve_download_dir(&settings, &state.paths.downloads_dir);
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || {
        cs_core::paths::compute_storage_stats(&paths, &download_dir)
    })
    .await
    .map_err(err_str)
}

#[tauri::command]
pub async fn clear_dex_cache(state: State<'_, AppState>) -> Result<u64, String> {
    let paths = state.paths.clone();
    tokio::task::spawn_blocking(move || cs_core::paths::clear_dex_cache(&paths))
        .await
        .map_err(err_str)?
        .map_err(err_str)
}

#[tauri::command]
pub async fn export_backup(
    state: State<'_, AppState>,
    file_path: String,
) -> Result<BackupBundle, String> {
    let bundle = state.db.export_backup().map_err(err_str)?;
    let json = serde_json::to_string_pretty(&bundle).map_err(err_str)?;
    let path = PathBuf::from(file_path.trim());
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent).map_err(err_str)?;
        }
    }
    std::fs::write(&path, json).map_err(err_str)?;
    Ok(bundle)
}

#[tauri::command]
pub async fn import_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    file_path: String,
) -> Result<BackupBundle, String> {
    let content = std::fs::read_to_string(file_path.trim()).map_err(err_str)?;
    let bundle: BackupBundle = serde_json::from_str(&content).map_err(err_str)?;
    let prev = state.db.get_settings().unwrap_or_default();
    state.db.import_backup(&bundle).map_err(err_str)?;
    state
        .apply_updated_settings(&app, &prev, &bundle.settings)
        .await
        .map_err(err_str)?;
    Ok(bundle)
}

#[tauri::command]
pub async fn register_protocol_handler() -> Result<String, String> {
    Ok("Deep links (cloudstreamrepo:// and cs3repo://) are registered via AndroidManifest.xml".to_string())
}

#[tauri::command]
pub async fn take_pending_deep_link(state: State<'_, AppState>) -> Result<Option<String>, String> {
    if let Ok(port) = std::env::var("CS_ANDROID_BRIDGE_PORT") {
        let url = format!("http://127.0.0.1:{}/deeplink/take", port.trim());
        if let Ok(resp) = state.http_client().get(&url).send().await {
            if let Ok(text) = resp.text().await {
                let trimmed = text.trim().to_string();
                if !trimmed.is_empty() {
                    return Ok(Some(trimmed));
                }
            }
        }
    }
    let mut guard = state
        .pending_deep_link
        .lock()
        .map_err(|e| format!("Deep link lock poisoned: {e}"))?;
    Ok(guard.take())
}

#[tauri::command]
pub fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
pub async fn check_app_update(state: State<'_, AppState>) -> Result<UpdateCheckResult, String> {
    let client = state.http_client();
    updater::check_latest_release(&client).await
}

#[tauri::command]
pub async fn download_and_install_update(
    app_handle: AppHandle,
    state: State<'_, AppState>,
    download_url: String,
    asset_name: String,
) -> Result<String, String> {
    let client = state.http_client();
    updater::download_and_install(&app_handle, &client, &download_url, &asset_name).await
}

// --- Phase 3 & 4: Genre Browse, Upcoming Calendar/Reminders, Stremio Add-ons & Starter Sync ---

#[tauri::command]
pub async fn get_genre_catalog(
    state: State<'_, AppState>,
    genre: String,
    media_type: String,
    kids_mode: bool,
) -> Result<Vec<SearchItem>, String> {
    let client = state.http_client();
    Ok(metadata::get_genre_catalog_cached(
        &client,
        &state.metadata_cache,
        &genre,
        &media_type,
        kids_mode,
    )
    .await)
}

#[tauri::command]
pub async fn get_upcoming_releases(
    state: State<'_, AppState>,
) -> Result<Vec<UpcomingRelease>, String> {
    let library = state.db.list_library().map_err(err_str)?;
    let reminders = state.db.list_reminders().map_err(err_str)?;
    let client = state.http_client();
    Ok(metadata::get_upcoming_releases_cached(
        &client,
        &state.metadata_cache,
        &library,
        &reminders,
    )
    .await)
}

#[tauri::command]
pub async fn list_reminders(state: State<'_, AppState>) -> Result<Vec<EpisodeReminder>, String> {
    state.db.list_reminders().map_err(err_str)
}

#[tauri::command]
pub async fn toggle_reminder(
    state: State<'_, AppState>,
    reminder: EpisodeReminder,
) -> Result<bool, String> {
    state.db.toggle_reminder(&reminder).map_err(err_str)
}

#[tauri::command]
pub async fn list_stremio_addons(state: State<'_, AppState>) -> Result<Vec<StremioAddon>, String> {
    state.db.list_stremio_addons().map_err(err_str)
}

#[tauri::command]
pub async fn add_stremio_addon(
    state: State<'_, AppState>,
    url: String,
) -> Result<StremioAddon, String> {
    let client = state.http_client();
    let addon = cs_core::stremio::fetch_stremio_manifest(&client, &url)
        .await
        .map_err(err_str)?;
    state.db.upsert_stremio_addon(&addon).map_err(err_str)?;
    Ok(addon)
}

#[tauri::command]
pub async fn toggle_stremio_addon(
    state: State<'_, AppState>,
    id: String,
    enabled: bool,
) -> Result<(), String> {
    state
        .db
        .set_stremio_addon_enabled(&id, enabled)
        .map_err(err_str)
}

#[tauri::command]
pub async fn remove_stremio_addon(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.db.delete_stremio_addon(&id).map_err(err_str)
}

#[tauri::command]
pub async fn get_stremio_home_catalogs(
    state: State<'_, AppState>,
) -> Result<HomePageResponse, String> {
    let addons = state.db.list_stremio_addons().map_err(err_str)?;
    let client = state.http_client();
    Ok(cs_core::stremio::fetch_stremio_home_catalogs(&client, &addons).await)
}

#[tauri::command]
pub async fn search_stremio_addons(
    state: State<'_, AppState>,
    query: String,
) -> Result<Vec<SearchItem>, String> {
    let addons = state.db.list_stremio_addons().map_err(err_str)?;
    let client = state.http_client();
    Ok(cs_core::stremio::search_stremio_catalogs(&client, &addons, &query).await)
}

#[tauri::command]
pub async fn get_stremio_meta(
    state: State<'_, AppState>,
    media_type: String,
    id: String,
) -> Result<MediaDetails, String> {
    let addons = state.db.list_stremio_addons().map_err(err_str)?;
    let client = state.http_client();
    cs_core::stremio::fetch_stremio_meta(&client, &addons, &media_type, &id)
        .await
        .map_err(err_str)
}

#[tauri::command]
pub async fn get_stremio_streams(
    state: State<'_, AppState>,
    media_type: String,
    imdb_id: String,
    season: Option<i32>,
    episode: Option<i32>,
    title: Option<String>,
    year: Option<i32>,
) -> Result<LoadLinksResult, String> {
    let addons = state.db.list_stremio_addons().map_err(err_str)?;
    if addons.iter().all(|a| !a.enabled) {
        return Ok(LoadLinksResult::default());
    }
    let client = state.http_client();
    let trimmed_id = imdb_id.trim().to_string();
    let resolved_id = if !trimmed_id.is_empty() {
        trimmed_id
    } else if let Some(t) = title.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        crate::metadata::resolve_imdb_id_by_title(&client, t, &media_type, year)
            .await
            .unwrap_or_default()
    } else {
        String::new()
    };
    if resolved_id.is_empty() {
        return Ok(LoadLinksResult::default());
    }
    let (links, subtitles) = cs_core::stremio::fetch_stremio_streams(
        &client,
        &addons,
        &media_type,
        &resolved_id,
        season,
        episode,
    )
    .await;
    Ok(LoadLinksResult { links, subtitles })
}

#[tauri::command]
pub async fn sync_starter_catalog(
    state: State<'_, AppState>,
) -> Result<cs_core::starter_catalog::StarterSyncSummary, String> {
    let use_proxy = state
        .db
        .get_settings()
        .map(|s| s.use_github_proxy)
        .unwrap_or(false);
    let client = state.http_client();
    if let Some(remote) =
        cs_core::starter_catalog::fetch_remote_starter_catalog(&client, use_proxy).await
    {
        cs_core::starter_catalog::reconcile_starter_catalog(&state.db, &remote, "remote")
            .map_err(err_str)
    } else {
        let bundled = cs_core::starter_catalog::load_bundled_starter_catalog();
        cs_core::starter_catalog::reconcile_starter_catalog(&state.db, &bundled, "bundled")
            .map_err(err_str)
    }
}

// --- Zero-Account Cross-Device Sync (Desktop v0.3.0 wire-compatible) ---

fn parse_lan_peer_target(raw_url: &str, explicit_pin: Option<&str>) -> Result<(String, String), String> {
    let trimmed = raw_url.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("Enter a peer cssync:// code or LAN URL".to_string());
    }
    if let Some(rest) = trimmed.strip_prefix("cssync://") {
        let mut parts = rest.splitn(2, '/');
        let host_port = parts.next().unwrap_or("").trim();
        let path_pin = parts
            .next()
            .unwrap_or("")
            .trim()
            .split('?')
            .next()
            .unwrap_or("")
            .trim();
        let pin = explicit_pin
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(path_pin);
        if host_port.is_empty() {
            return Err("Invalid cssync:// host".to_string());
        }
        if pin.len() < 4 {
            return Err("Missing 6-digit pairing PIN".to_string());
        }
        return Ok((format!("http://{host_port}"), pin.to_string()));
    }
    let base = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("http://{trimmed}")
    };
    let pin = explicit_pin
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Enter the 6-digit pairing PIN".to_string())?;
    Ok((base, pin.to_string()))
}

pub fn perform_folder_sync(
    db: &cs_core::db::Database,
    folder_path: &str,
) -> Result<SyncMergeReport, String> {
    let folder = PathBuf::from(folder_path.trim());
    if folder.as_os_str().is_empty() {
        return Err("Choose a sync folder first".to_string());
    }
    std::fs::create_dir_all(&folder).map_err(err_str)?;
    let target = folder.join("cloudstream-sync.json");
    let report = if target.is_file() {
        let content = std::fs::read_to_string(&target).map_err(err_str)?;
        let incoming: BackupBundle = serde_json::from_str(&content).map_err(err_str)?;
        db.merge_sync_bundle(&incoming).map_err(err_str)?
    } else {
        SyncMergeReport {
            synced_at: chrono::Utc::now().timestamp(),
            ..Default::default()
        }
    };

    let exported = db.export_backup().map_err(err_str)?;
    let json = serde_json::to_string_pretty(&exported).map_err(err_str)?;
    let tmp = folder.join("cloudstream-sync.json.tmp");
    std::fs::write(&tmp, &json).map_err(err_str)?;
    if std::fs::rename(&tmp, &target).is_err() {
        std::fs::write(&target, &json).map_err(err_str)?;
        let _ = std::fs::remove_file(&tmp);
    }
    Ok(report)
}

#[tauri::command]
pub async fn start_lan_sync_host(state: State<'_, AppState>) -> Result<LanSyncHostInfo, String> {
    let bundle = state.db.export_backup().map_err(err_str)?;
    let json = serde_json::to_string(&bundle).map_err(err_str)?;
    state.proxy.start_lan_sync_host(json).await.map_err(err_str)
}

#[tauri::command]
pub async fn stop_lan_sync_host(state: State<'_, AppState>) -> Result<(), String> {
    state.proxy.stop_lan_sync_host();
    Ok(())
}

#[tauri::command]
pub async fn apply_lan_sync_incoming(
    state: State<'_, AppState>,
) -> Result<SyncMergeReport, String> {
    let incoming_list = state.proxy.drain_lan_sync_incoming();
    let mut total = SyncMergeReport {
        synced_at: chrono::Utc::now().timestamp(),
        ..Default::default()
    };
    for raw in incoming_list {
        if let Ok(bundle) = serde_json::from_str::<BackupBundle>(&raw) {
            let r = state.db.merge_sync_bundle(&bundle).map_err(err_str)?;
            total.profiles_merged += r.profiles_merged;
            total.repos_merged += r.repos_merged;
            total.library_merged += r.library_merged;
            total.history_merged += r.history_merged;
            total.collections_merged += r.collections_merged;
            total.synced_at = r.synced_at;
        }
    }
    if let Ok(fresh) = state.db.export_backup() {
        if let Ok(json) = serde_json::to_string(&fresh) {
            state.proxy.update_lan_sync_snapshot(json);
        }
    }
    Ok(total)
}

#[tauri::command]
pub async fn sync_with_lan_peer(
    state: State<'_, AppState>,
    peer_url: String,
    pin: Option<String>,
) -> Result<SyncMergeReport, String> {
    let (base_url, resolved_pin) = parse_lan_peer_target(&peer_url, pin.as_deref())?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(err_str)?;

    let get_url = format!("{base_url}/sync/bundle?pin={resolved_pin}");
    let resp = client
        .get(&get_url)
        .send()
        .await
        .map_err(|e| format!("Could not reach peer at {base_url}: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Peer rejected sync request (HTTP {})", resp.status().as_u16()));
    }
    let body = resp.text().await.map_err(err_str)?;
    let incoming: BackupBundle = serde_json::from_str(&body)
        .map_err(|e| format!("Invalid sync bundle from peer: {e}"))?;
    let report = state.db.merge_sync_bundle(&incoming).map_err(err_str)?;

    let merged = state.db.export_backup().map_err(err_str)?;
    let merged_json = serde_json::to_string(&merged).map_err(err_str)?;
    let push_url = format!("{base_url}/sync/push?pin={resolved_pin}");
    let push_resp = client
        .post(&push_url)
        .header("Content-Type", "application/json")
        .body(merged_json)
        .send()
        .await
        .map_err(err_str)?;
    if !push_resp.status().is_success() {
        warn!("Two-way sync push returned HTTP {}", push_resp.status());
    }
    Ok(report)
}

#[tauri::command]
pub async fn sync_with_folder(
    state: State<'_, AppState>,
    folder_path: String,
) -> Result<SyncMergeReport, String> {
    let db = Arc::clone(&state.db);
    tokio::task::spawn_blocking(move || perform_folder_sync(&db, &folder_path))
        .await
        .map_err(err_str)?
}

// --- Airing Calendar & New Episode Tracker ---

#[tauri::command]
pub async fn get_airing_calendar(
    state: State<'_, AppState>,
) -> Result<Vec<AiringCalendarItem>, String> {
    let pid = active_profile_id_from_state(&state);
    let library = state.db.list_library_for_profile(&pid).map_err(err_str)?;
    let history = state
        .db
        .list_watch_history_for_profile(&pid)
        .map_err(err_str)?;
    let client = state.http_client();
    Ok(metadata::get_airing_calendar_cached(
        &client,
        &state.metadata_cache,
        &library,
        &history,
    )
    .await)
}

// --- Plugin Health Status ---

#[tauri::command]
pub async fn list_plugin_statuses(
    state: State<'_, AppState>,
) -> Result<Vec<PluginHealthInfo>, String> {
    let installed = state.db.list_installed_plugins().map_err(err_str)?;
    let providers = match state.bridge.read().await.as_ref().cloned() {
        Some(bridge) => bridge.list_providers().await.unwrap_or_default(),
        None => Vec::new(),
    };
    let errors = state.plugin_load_errors.read().await.clone();

    let mut out = Vec::with_capacity(installed.len());
    for plugin in installed {
        let matched: Vec<&ProviderInfo> = providers
            .iter()
            .filter(|p| p.source_plugin == plugin.internal_name)
            .collect();
        let err = errors.get(&plugin.internal_name).cloned();
        let status = if !plugin.enabled {
            "disabled"
        } else if !matched.is_empty() {
            "working"
        } else if err.is_some() {
            "error"
        } else if state.bridge.read().await.is_some() {
            "extractor"
        } else {
            "not_loaded"
        };
        out.push(PluginHealthInfo {
            internal_name: plugin.internal_name,
            status: status.to_string(),
            provider_count: matched.len(),
            provider_names: matched.iter().map(|p| p.name.clone()).collect(),
            has_main_page: matched.iter().any(|p| p.has_main_page),
            error: err,
        });
    }
    Ok(out)
}
