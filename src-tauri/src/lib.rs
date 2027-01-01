mod android_bridge;
mod commands;
mod metadata;
#[path = "android_native_player.rs"]
mod native_player;
#[path = "android_player.rs"]
mod player;
mod state;
mod updater;

use state::AppState;
use tauri::Manager;
use tracing::error;
use tracing_subscriber::EnvFilter;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info,cs_core=info,cs_proxy=info,cs_bridge=info"));

    let _ = tracing_subscriber::fmt().with_env_filter(filter).try_init();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let state = tauri::async_runtime::block_on(AppState::initialize(&handle, None))
                .map_err(|e| -> Box<dyn std::error::Error> { e.into() })?;
            app.manage(state);

            let startup_handle = handle.clone();
            tauri::async_runtime::spawn(async move {
                if let Some(state) = startup_handle.try_state::<AppState>() {
                    state.run_startup_tasks().await;
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_runtime_boot_state,
            commands::get_runtime_status,
            commands::restart_runtime,
            commands::get_runtime_logs,
            commands::list_repos,
            commands::add_repo,
            commands::remove_repo,
            commands::fetch_repo_plugins,
            commands::preview_repo,
            commands::fetch_suggested_repos,
            commands::list_installed_plugins,
            commands::install_plugin,
            commands::import_local_cs3,
            commands::toggle_plugin,
            commands::uninstall_plugin,
            commands::check_plugin_updates,
            commands::get_plugin_settings,
            commands::save_plugin_settings,
            commands::list_providers,
            commands::refresh_providers,
            commands::get_home_page,
            commands::search_provider,
            commands::search_all_providers,
            commands::get_media_details,
            commands::get_stream_links,
            commands::create_stream_session,
            commands::get_cast_stream_url,
            commands::get_cast_local_file_url,
            commands::get_cast_subtitle_url,
            commands::start_watch_together_host,
            commands::probe_stream_tracks,
            commands::create_subtitle_url,
            commands::get_proxy_base_url,
            commands::create_image_proxy_url,
            commands::detect_external_players,
            commands::launch_external_player,
            commands::native_player_available,
            commands::native_player_open,
            commands::native_player_command,
            commands::native_player_close,
            commands::release_player_memory,
            commands::set_window_fullscreen,
            commands::is_window_fullscreen,
            commands::set_window_popup_mode,
            commands::set_auto_pip,
            commands::set_screen_orientation,
            commands::cast_discover_devices,
            commands::cast_get_state,
            commands::cast_load_media,
            commands::cast_command,
            commands::get_biometric_status,
            commands::authenticate_biometric,
            commands::get_battery_optimization_status,
            commands::request_battery_optimization_exemption,
            commands::get_storage_directories,
            commands::pick_download_directory,
            commands::request_all_files_access,
            commands::clear_app_caches,
            commands::start_window_drag,
            commands::enrich_media_metadata,
            commands::get_actor_bio,
            commands::get_skip_segments,
            commands::list_library,
            commands::upsert_library_item,
            commands::remove_library_item,
            commands::list_watch_history,
            commands::save_watch_progress,
            commands::clear_watch_history,
            commands::delete_watch_progress,
            commands::list_profiles,
            commands::save_profile,
            commands::delete_profile,
            commands::switch_profile,
            commands::list_collections,
            commands::save_collection,
            commands::delete_collection,
            commands::get_unified_home_catalog,
            commands::get_smart_recommendations,
            commands::update_discord_presence,
            commands::clear_discord_presence,
            commands::cleanup_offline_downloads,
            commands::list_downloads,
            commands::start_download,
            commands::pause_download,
            commands::resume_download,
            commands::pause_all_downloads,
            commands::resume_all_downloads,
            commands::cancel_download,
            commands::retry_download,
            commands::delete_download,
            commands::open_downloads_folder,
            commands::get_settings,
            commands::save_settings,
            commands::get_storage_stats,
            commands::clear_dex_cache,
            commands::export_backup,
            commands::import_backup,
            commands::register_protocol_handler,
            commands::take_pending_deep_link,
            commands::get_app_version,
            commands::check_app_update,
            commands::download_and_install_update,
            commands::get_genre_catalog,
            commands::get_upcoming_releases,
            commands::list_reminders,
            commands::toggle_reminder,
            commands::list_stremio_addons,
            commands::add_stremio_addon,
            commands::toggle_stremio_addon,
            commands::remove_stremio_addon,
            commands::get_stremio_home_catalogs,
            commands::search_stremio_addons,
            commands::get_stremio_meta,
            commands::get_stremio_streams,
            commands::sync_starter_catalog,
            commands::start_lan_sync_host,
            commands::stop_lan_sync_host,
            commands::apply_lan_sync_incoming,
            commands::sync_with_lan_peer,
            commands::sync_with_folder,
            commands::get_airing_calendar,
            commands::list_plugin_statuses,
            commands::search_web_catalog,
            commands::resolve_imdb_id,
        ])
        .build(tauri::generate_context!())
        .unwrap_or_else(|err| {
            error!("Error while building CloudStream Mobile Tauri application: {err}");
            panic!("Failed to build Tauri application: {err}");
        });

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<AppState>() {
                tauri::async_runtime::block_on(state.shutdown());
            }
        }
    });
}
