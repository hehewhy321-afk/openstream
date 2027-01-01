use serde::{Deserialize, Deserializer, Serialize};
use std::collections::HashMap;

fn default_true() -> bool {
    true
}

fn default_one_i32() -> i32 {
    1
}

fn default_link_type() -> String {
    "Video".to_string()
}

fn default_theme() -> String {
    "system".to_string()
}

fn default_sidebar_mode() -> String {
    "expanded".to_string()
}

fn default_startup_tab() -> String {
    "home".to_string()
}

fn default_preferred_language() -> String {
    "en".to_string()
}

fn default_preferred_languages() -> Vec<String> {
    vec!["en".to_string()]
}

fn default_player_mode() -> String {
    "builtin".to_string()
}

fn default_preferred_quality() -> u32 {
    1080
}

fn default_playback_speed() -> f64 {
    1.0
}

fn default_seek_step_secs() -> u32 {
    10
}

fn default_skip_intro_secs() -> u32 {
    85
}

fn default_resize_mode() -> String {
    "contain".to_string()
}

fn default_resume_threshold_secs() -> u32 {
    10
}

fn default_subtitle_font_size() -> u32 {
    20
}

fn default_subtitle_font_family() -> String {
    "sans".to_string()
}

fn default_subtitle_color() -> String {
    "#FFFFFF".to_string()
}

fn default_subtitle_bg_color() -> String {
    "#000000".to_string()
}

fn default_subtitle_bg_opacity() -> f64 {
    0.65
}

fn default_subtitle_edge_style() -> String {
    "shadow".to_string()
}

fn default_subtitle_bottom_offset() -> u32 {
    48
}

fn default_poster_size() -> String {
    "normal".to_string()
}

fn default_hero_auto_rotate_secs() -> u32 {
    8
}

fn default_provider_timeout_secs() -> u64 {
    60
}

fn default_concurrent_search_limit() -> u32 {
    6
}

fn default_dns_provider() -> String {
    "system".to_string()
}

fn default_stream_performance_mode() -> String {
    "auto".to_string()
}

fn default_max_concurrent_downloads() -> u32 {
    2
}

fn default_download_format() -> String {
    "mp4".to_string()
}

fn default_jvm_max_heap_mb() -> u32 {
    256
}

fn default_ui_layout() -> String {
    "serivia".to_string()
}

fn default_profile_id() -> String {
    "default".to_string()
}

fn default_audio_eq_preset() -> String {
    "flat".to_string()
}

fn default_audio_eq_bands() -> Vec<f64> {
    vec![0.0, 0.0, 0.0, 0.0, 0.0]
}

fn default_offline_storage_limit_gb() -> u32 {
    10
}

fn default_mobile_data_quality() -> u32 {
    720
}

fn default_video_buffer_length_secs() -> u32 {
    45
}

fn default_accent_color() -> String {
    "#F5B82E".to_string()
}

fn default_glass_style() -> String {
    "liquid".to_string()
}

fn default_app_locale() -> String {
    "system".to_string()
}

fn default_download_concurrent_connections() -> u32 {
    4
}

fn default_source_priority() -> String {
    "quality".to_string()
}

fn default_video_buffer_ram_mb() -> u32 {
    64
}

fn default_auto_backup_frequency() -> String {
    "off".to_string()
}

fn default_nav_bar_style() -> String {
    "floating".to_string()
}

fn default_volume_boost_percent() -> u32 {
    100
}

fn default_controls_hide_secs() -> u32 {
    5
}

fn default_hold_speed_rate() -> f64 {
    2.0
}

fn default_auto_delete_watched_mode() -> String {
    "off".to_string()
}

fn default_source_search_mode() -> String {
    "all_at_once".to_string()
}

fn default_cache_size_limit_mb() -> u32 {
    256
}

fn deserialize_null_default<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    T: Default + Deserialize<'de>,
    D: Deserializer<'de>,
{
    let opt = Option::deserialize(deserializer)?;
    Ok(opt.unwrap_or_default())
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RepositoryConfig {
    #[serde(default)]
    pub id: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub name: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub url: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub icon_url: Option<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub plugin_lists: Vec<String>,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub added_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SitePlugin {
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub url: String,
    #[serde(default = "default_one_i32")]
    pub status: i32,
    #[serde(default)]
    pub version: i64,
    #[serde(default = "default_one_i32")]
    pub api_version: i32,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub name: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub internal_name: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub authors: Vec<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub repository_url: Option<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub tv_types: Vec<String>,
    #[serde(default)]
    pub language: Option<String>,
    #[serde(default)]
    pub icon_url: Option<String>,
    #[serde(default)]
    pub file_size: Option<u64>,
    #[serde(default)]
    pub repo_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct InstalledPlugin {
    pub internal_name: String,
    pub name: String,
    #[serde(default)]
    pub repo_url: Option<String>,
    pub version: i64,
    pub file_path: String,
    pub sha256: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub icon_url: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub authors: Vec<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub tv_types: Vec<String>,
    #[serde(default)]
    pub language: Option<String>,
    pub installed_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProviderInfo {
    pub name: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub main_url: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub lang: String,
    #[serde(default)]
    pub has_main_page: bool,
    #[serde(default)]
    pub has_quick_search: bool,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub supported_types: Vec<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub source_plugin: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SearchItem {
    pub name: String,
    pub url: String,
    pub api_name: String,
    #[serde(default)]
    pub tv_type: Option<String>,
    #[serde(default)]
    pub poster_url: Option<String>,
    #[serde(default)]
    pub poster_headers: Option<HashMap<String, String>>,
    #[serde(default)]
    pub year: Option<i32>,
    #[serde(default)]
    pub quality: Option<String>,
    #[serde(default)]
    pub rating: Option<f64>,
    #[serde(default)]
    pub dub_status: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HomePageSection {
    pub name: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub items: Vec<SearchItem>,
    #[serde(default)]
    pub is_horizontal: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HomePageResponse {
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub sections: Vec<HomePageSection>,
    #[serde(default)]
    pub has_next: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Episode {
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub name: String,
    #[serde(default)]
    pub season: Option<i32>,
    #[serde(default)]
    pub episode: Option<i32>,
    pub data: String,
    #[serde(default)]
    pub poster_url: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub rating: Option<f64>,
    #[serde(default)]
    pub runtime_minutes: Option<i32>,
    #[serde(default)]
    pub air_date: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ActorProfile {
    pub name: String,
    #[serde(default)]
    pub image_url: Option<String>,
    #[serde(default)]
    pub role: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PluginProviderDomain {
    pub name: String,
    pub main_url: String,
    pub default_main_url: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub lang: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PluginSettingEntry {
    pub key: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct PluginSettings {
    pub plugin_id: String,
    #[serde(default)]
    pub has_custom_settings: bool,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub providers: Vec<PluginProviderDomain>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub entries: Vec<PluginSettingEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MediaDetails {
    pub name: String,
    pub url: String,
    pub api_name: String,
    #[serde(default)]
    pub tv_type: Option<String>,
    #[serde(default)]
    pub poster_url: Option<String>,
    #[serde(default)]
    pub background_poster_url: Option<String>,
    #[serde(default)]
    pub plot: Option<String>,
    #[serde(default)]
    pub year: Option<i32>,
    #[serde(default)]
    pub rating: Option<f64>,
    #[serde(default)]
    pub duration_minutes: Option<i32>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub tags: Vec<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub actors: Vec<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub actor_profiles: Vec<ActorProfile>,
    #[serde(default)]
    pub content_rating: Option<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub external_ids: HashMap<String, String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub recommendations: Vec<SearchItem>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub episodes: Vec<Episode>,
    #[serde(default)]
    pub movie_data: Option<String>,
    #[serde(default)]
    pub trailer_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StreamLink {
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub source: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub name: String,
    pub url: String,
    #[serde(default)]
    pub referer: Option<String>,
    #[serde(default)]
    pub quality: Option<i32>,
    #[serde(default = "default_link_type", deserialize_with = "deserialize_null_default")]
    pub link_type: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub headers: HashMap<String, String>,
    #[serde(default)]
    pub is_drm: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleTrack {
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub lang: String,
    pub url: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub headers: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct LoadLinksResult {
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub links: Vec<StreamLink>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub subtitles: Vec<SubtitleTrack>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LibraryItem {
    pub id: String,
    pub api_name: String,
    pub url: String,
    pub name: String,
    #[serde(default)]
    pub poster_url: Option<String>,
    #[serde(default)]
    pub tv_type: Option<String>,
    pub status: String,
    pub updated_at: i64,
    #[serde(default = "default_profile_id")]
    pub profile_id: String,
}

fn default_embed_protocol() -> String {
    "generic".to_string()
}

fn default_content_mode() -> String {
    "extensions".to_string()
}

fn default_server_lang() -> String {
    "original".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CustomEmbedServer {
    pub id: String,
    pub name: String,
    pub movie_url_template: String,
    pub tv_url_template: String,
    #[serde(default)]
    pub anime_url_template: Option<String>,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub quality_tag: Option<String>,
    #[serde(default)]
    pub audio_tag: Option<String>,
    #[serde(default = "default_embed_protocol")]
    pub protocol: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WatchProgress {
    pub id: String,
    pub api_name: String,
    pub media_url: String,
    pub episode_data: String,
    pub title: String,
    #[serde(default)]
    pub episode_name: Option<String>,
    #[serde(default)]
    pub season: Option<i32>,
    #[serde(default)]
    pub episode: Option<i32>,
    #[serde(default)]
    pub poster_url: Option<String>,
    pub position_secs: f64,
    pub duration_secs: f64,
    pub updated_at: i64,
    #[serde(default = "default_profile_id")]
    pub profile_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DownloadTask {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub episode_name: Option<String>,
    #[serde(default)]
    pub poster_url: Option<String>,
    pub url: String,
    pub output_path: String,
    pub status: String,
    #[serde(default)]
    pub bytes_downloaded: u64,
    #[serde(default)]
    pub total_bytes: Option<u64>,
    #[serde(default)]
    pub percent: f64,
    #[serde(default)]
    pub error: Option<String>,
    pub created_at: i64,
    #[serde(default)]
    pub speed_bps: u64,
    #[serde(default)]
    pub eta_secs: Option<u64>,
    #[serde(default)]
    pub active_connections: u32,
    #[serde(default)]
    pub resumable: bool,
    #[serde(default)]
    pub expired: bool,
    #[serde(default, skip_serializing_if = "HashMap::is_empty")]
    pub headers: HashMap<String, String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub referer: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    // General
    #[serde(default = "default_theme")]
    pub theme: String,
    #[serde(default = "default_startup_tab")]
    pub startup_tab: String,
    #[serde(default = "default_preferred_language")]
    pub preferred_language: String,
    #[serde(default = "default_preferred_languages")]
    pub preferred_languages: Vec<String>,
    #[serde(default)]
    pub confirm_on_exit: bool,
    #[serde(default)]
    pub last_active_provider: Option<String>,

    // Player
    #[serde(default = "default_player_mode")]
    pub player_mode: String,
    #[serde(default)]
    pub custom_player_path: Option<String>,
    #[serde(default = "default_preferred_quality")]
    pub preferred_quality: u32,
    #[serde(default = "default_playback_speed")]
    pub default_playback_speed: f64,
    #[serde(default = "default_seek_step_secs")]
    pub seek_step_secs: u32,
    #[serde(default = "default_skip_intro_secs")]
    pub skip_intro_secs: u32,
    #[serde(default = "default_true")]
    pub auto_play_next: bool,
    #[serde(default = "default_true")]
    pub remember_track_prefs: bool,
    #[serde(default = "default_resize_mode")]
    pub resize_mode: String,
    #[serde(default = "default_resume_threshold_secs")]
    pub resume_threshold_secs: u32,

    // Subtitles
    #[serde(default = "default_true")]
    pub auto_load_subtitles: bool,
    #[serde(default = "default_preferred_language")]
    pub preferred_subtitle_language: String,
    #[serde(default = "default_subtitle_font_size")]
    pub subtitle_font_size: u32,
    #[serde(default = "default_subtitle_font_family")]
    pub subtitle_font_family: String,
    #[serde(default = "default_subtitle_color")]
    pub subtitle_color: String,
    #[serde(default = "default_subtitle_bg_color")]
    pub subtitle_bg_color: String,
    #[serde(default = "default_subtitle_bg_opacity")]
    pub subtitle_bg_opacity: f64,
    #[serde(default = "default_subtitle_edge_style")]
    pub subtitle_edge_style: String,
    #[serde(default = "default_subtitle_bottom_offset")]
    pub subtitle_bottom_offset: u32,
    #[serde(default)]
    pub subtitle_delay_ms: i32,

    // Layout
    #[serde(default = "default_poster_size")]
    pub poster_size: String,
    #[serde(default = "default_true")]
    pub show_continue_watching_in_sidebar: bool,
    #[serde(default = "default_true")]
    pub show_ratings: bool,
    #[serde(default = "default_true")]
    pub show_quality_badges: bool,
    #[serde(default = "default_hero_auto_rotate_secs")]
    pub hero_auto_rotate_secs: u32,
    #[serde(default)]
    pub compact_sidebar: bool,
    #[serde(default = "default_sidebar_mode")]
    pub sidebar_mode: String,
    #[serde(default)]
    pub enable_nsfw: bool,

    // Extensions
    #[serde(default = "default_true")]
    pub auto_update_plugins: bool,
    #[serde(default = "default_provider_timeout_secs")]
    pub provider_timeout_secs: u64,
    #[serde(default)]
    pub prefer_dub: bool,
    #[serde(default)]
    pub hide_down_plugins: bool,
    #[serde(default = "default_concurrent_search_limit")]
    pub concurrent_search_limit: u32,

    // Network
    #[serde(default = "default_dns_provider")]
    pub dns_provider: String,
    #[serde(default = "default_stream_performance_mode")]
    pub stream_performance_mode: String,
    #[serde(default)]
    pub custom_user_agent: Option<String>,
    #[serde(default)]
    pub http_proxy_url: Option<String>,
    #[serde(default)]
    pub allow_insecure_ssl: bool,

    // Downloads
    #[serde(default)]
    pub download_dir: String,
    #[serde(default = "default_max_concurrent_downloads")]
    pub max_concurrent_downloads: u32,
    #[serde(default = "default_download_format")]
    pub download_format: String,

    // Runtime
    #[serde(default)]
    pub java_path: Option<String>,
    #[serde(default = "default_jvm_max_heap_mb")]
    pub jvm_max_heap_mb: u32,

    // Layout & Updates
    #[serde(default = "default_ui_layout")]
    pub ui_layout: String,
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
    #[serde(default)]
    pub skipped_update_version: Option<String>,

    // Onboarding
    #[serde(default)]
    pub has_completed_onboarding: bool,

    // Discovery & Previews
    #[serde(default)]
    pub unified_home_enabled: bool,
    #[serde(default = "default_true")]
    pub hover_previews_enabled: bool,
    #[serde(default = "default_true")]
    pub xray_on_pause: bool,
    #[serde(default = "default_true")]
    pub seek_thumbnails_enabled: bool,

    // Audio FX
    #[serde(default)]
    pub audio_delay_ms: i32,
    #[serde(default)]
    pub audio_night_mode: bool,
    #[serde(default = "default_audio_eq_preset")]
    pub audio_eq_preset: String,
    #[serde(default = "default_audio_eq_bands")]
    pub audio_eq_bands: Vec<f64>,

    // Smart Offline Storage
    #[serde(default)]
    pub auto_download_next_episodes: u32,
    #[serde(default)]
    pub auto_delete_watched_downloads: bool,
    #[serde(default = "default_offline_storage_limit_gb")]
    pub offline_storage_limit_gb: u32,

    // Integrations & Profiles
    #[serde(default = "default_true")]
    pub discord_rpc_enabled: bool,
    #[serde(default)]
    pub minimize_to_tray: bool,
    #[serde(default = "default_profile_id")]
    pub active_profile_id: String,

    // Mobile & Official CloudStream Parity Settings
    #[serde(default = "default_true")]
    pub auto_pip_on_minimize: bool,
    #[serde(default = "default_true")]
    pub swipe_brightness_volume: bool,
    #[serde(default = "default_true")]
    pub swipe_to_seek: bool,
    #[serde(default = "default_true")]
    pub double_tap_to_seek: bool,
    #[serde(default = "default_true")]
    pub hold_for_speedup: bool,
    #[serde(default)]
    pub software_decoding: bool,
    #[serde(default)]
    pub extra_brightness: bool,
    #[serde(default = "default_mobile_data_quality")]
    pub mobile_data_quality: u32,
    #[serde(default = "default_video_buffer_length_secs")]
    pub video_buffer_length_secs: u32,
    #[serde(default = "default_true")]
    pub show_player_info: bool,
    #[serde(default = "default_accent_color")]
    pub accent_color: String,
    #[serde(default = "default_glass_style")]
    pub glass_style: String,

    // Official CloudStream Full Settings Parity
    #[serde(default = "default_app_locale")]
    pub app_locale: String,
    #[serde(default = "default_download_concurrent_connections")]
    pub download_concurrent_connections: u32,
    #[serde(default)]
    pub use_github_proxy: bool,

    #[serde(default = "default_true")]
    pub update_watch_progress: bool,
    #[serde(default)]
    pub player_title_max_chars: u32,
    #[serde(default)]
    pub hide_player_control_names: bool,
    #[serde(default = "default_true")]
    pub ass_subtitles_rich_style: bool,
    #[serde(default = "default_source_priority")]
    pub source_priority: String,
    #[serde(default = "default_true")]
    pub show_resize_button: bool,
    #[serde(default = "default_true")]
    pub show_speed_button: bool,
    #[serde(default = "default_true")]
    pub show_rotate_button: bool,
    #[serde(default)]
    pub auto_rotate_video: bool,
    #[serde(default = "default_true")]
    pub enable_skip_op: bool,
    #[serde(default)]
    pub double_tap_to_pause: bool,
    #[serde(default)]
    pub video_buffer_disk_mb: u32,
    #[serde(default = "default_video_buffer_ram_mb")]
    pub video_buffer_ram_mb: u32,

    #[serde(default = "default_true")]
    pub poster_title_below: bool,
    #[serde(default)]
    pub show_poster_year: bool,
    #[serde(default)]
    pub advanced_search_grouped: bool,
    #[serde(default = "default_true")]
    pub search_suggestions_enabled: bool,
    #[serde(default = "default_true")]
    pub dynamic_artwork_color: bool,
    #[serde(default = "default_true")]
    pub show_trailers: bool,
    #[serde(default = "default_true")]
    pub show_cast_in_details: bool,
    #[serde(default)]
    pub show_real_time_clock: bool,
    #[serde(default = "default_true")]
    pub show_random_button: bool,
    #[serde(default)]
    pub hidden_search_qualities: Vec<String>,

    #[serde(default)]
    pub include_prerelease_updates: bool,
    #[serde(default = "default_auto_backup_frequency")]
    pub auto_backup_frequency: String,
    #[serde(default)]
    pub auto_download_plugins: bool,

    #[serde(default)]
    pub biometric_lock_enabled: bool,
    #[serde(default)]
    pub app_lock_pin: Option<String>,
    #[serde(default = "default_true")]
    pub skip_startup_profile_select: bool,
    #[serde(default)]
    pub opensubtitles_api_key: Option<String>,
    #[serde(default)]
    pub subdl_api_key: Option<String>,

    // v2.2.0 Expressive UX & Aligned Settings
    #[serde(default = "default_true")]
    pub haptics_enabled: bool,
    #[serde(default = "default_nav_bar_style")]
    pub nav_bar_style: String,
    #[serde(default = "default_true")]
    pub auto_hide_nav_on_scroll: bool,
    #[serde(default = "default_true")]
    pub hero_tilt_enabled: bool,
    #[serde(default)]
    pub ignore_safe_areas: bool,
    #[serde(default)]
    pub hidden_home_rows: Vec<String>,
    #[serde(default = "default_volume_boost_percent")]
    pub volume_boost_percent: u32,
    #[serde(default)]
    pub keep_playing_in_background: bool,
    #[serde(default = "default_controls_hide_secs")]
    pub controls_hide_secs: u32,
    #[serde(default = "default_hold_speed_rate")]
    pub hold_speed_rate: f64,
    #[serde(default)]
    pub warn_before_metered_stream: bool,
    #[serde(default)]
    pub wifi_only_downloads: bool,
    #[serde(default)]
    pub charging_only_downloads: bool,
    #[serde(default = "default_auto_delete_watched_mode")]
    pub auto_delete_watched_mode: String,
    #[serde(default = "default_source_search_mode")]
    pub source_search_mode: String,
    #[serde(default)]
    pub pause_watch_history: bool,
    #[serde(default = "default_true")]
    pub episode_notifications: bool,
    #[serde(default = "default_cache_size_limit_mb")]
    pub cache_size_limit_mb: u32,
    #[serde(default = "default_true")]
    pub preload_artwork: bool,

    // Cross-Device Sync (Desktop v0.3.0 compatible)
    #[serde(default)]
    pub sync_folder_path: Option<String>,
    #[serde(default)]
    pub auto_sync_folder: bool,

    // v2.7.0 Zero-Extension Server Mode
    #[serde(default = "default_content_mode")]
    pub content_mode: String,
    #[serde(default = "default_true")]
    pub server_mode_auto_pick: bool,
    #[serde(default)]
    pub server_mode_preferred_server: Option<String>,
    #[serde(default)]
    pub server_mode_auto_skip_intro: bool,
    #[serde(default = "default_true")]
    pub server_mode_auto_next: bool,
    #[serde(default = "default_server_lang")]
    pub server_mode_preferred_lang: String,
    #[serde(default)]
    pub server_mode_show_replays: bool,
    #[serde(default)]
    pub server_mode_febbox_cookie: Option<String>,
    #[serde(default)]
    pub server_mode_torbox_key: Option<String>,
    #[serde(default)]
    pub server_mode_custom_servers: Vec<CustomEmbedServer>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            theme: default_theme(),
            startup_tab: default_startup_tab(),
            preferred_language: default_preferred_language(),
            preferred_languages: default_preferred_languages(),
            confirm_on_exit: false,
            last_active_provider: None,

            player_mode: default_player_mode(),
            custom_player_path: None,
            preferred_quality: default_preferred_quality(),
            default_playback_speed: default_playback_speed(),
            seek_step_secs: default_seek_step_secs(),
            skip_intro_secs: default_skip_intro_secs(),
            auto_play_next: true,
            remember_track_prefs: true,
            resize_mode: default_resize_mode(),
            resume_threshold_secs: default_resume_threshold_secs(),

            auto_load_subtitles: true,
            preferred_subtitle_language: default_preferred_language(),
            subtitle_font_size: default_subtitle_font_size(),
            subtitle_font_family: default_subtitle_font_family(),
            subtitle_color: default_subtitle_color(),
            subtitle_bg_color: default_subtitle_bg_color(),
            subtitle_bg_opacity: default_subtitle_bg_opacity(),
            subtitle_edge_style: default_subtitle_edge_style(),
            subtitle_bottom_offset: default_subtitle_bottom_offset(),
            subtitle_delay_ms: 0,

            poster_size: default_poster_size(),
            show_continue_watching_in_sidebar: true,
            show_ratings: true,
            show_quality_badges: true,
            hero_auto_rotate_secs: default_hero_auto_rotate_secs(),
            compact_sidebar: false,
            sidebar_mode: default_sidebar_mode(),
            enable_nsfw: false,

            auto_update_plugins: true,
            provider_timeout_secs: default_provider_timeout_secs(),
            prefer_dub: false,
            hide_down_plugins: false,
            concurrent_search_limit: default_concurrent_search_limit(),

            dns_provider: default_dns_provider(),
            stream_performance_mode: default_stream_performance_mode(),
            custom_user_agent: None,
            http_proxy_url: None,
            allow_insecure_ssl: false,

            download_dir: String::new(),
            max_concurrent_downloads: default_max_concurrent_downloads(),
            download_format: default_download_format(),

            java_path: None,
            jvm_max_heap_mb: default_jvm_max_heap_mb(),

            ui_layout: default_ui_layout(),
            auto_check_updates: true,
            skipped_update_version: None,

            has_completed_onboarding: false,

            unified_home_enabled: false,
            hover_previews_enabled: true,
            xray_on_pause: true,
            seek_thumbnails_enabled: true,

            audio_delay_ms: 0,
            audio_night_mode: false,
            audio_eq_preset: default_audio_eq_preset(),
            audio_eq_bands: default_audio_eq_bands(),

            auto_download_next_episodes: 0,
            auto_delete_watched_downloads: false,
            offline_storage_limit_gb: default_offline_storage_limit_gb(),

            discord_rpc_enabled: true,
            minimize_to_tray: false,
            active_profile_id: default_profile_id(),

            auto_pip_on_minimize: true,
            swipe_brightness_volume: true,
            swipe_to_seek: true,
            double_tap_to_seek: true,
            hold_for_speedup: true,
            software_decoding: false,
            extra_brightness: false,
            mobile_data_quality: default_mobile_data_quality(),
            video_buffer_length_secs: default_video_buffer_length_secs(),
            show_player_info: true,
            accent_color: default_accent_color(),
            glass_style: default_glass_style(),

            app_locale: default_app_locale(),
            download_concurrent_connections: default_download_concurrent_connections(),
            use_github_proxy: false,

            update_watch_progress: true,
            player_title_max_chars: 0,
            hide_player_control_names: false,
            ass_subtitles_rich_style: true,
            source_priority: default_source_priority(),
            show_resize_button: true,
            show_speed_button: true,
            show_rotate_button: true,
            auto_rotate_video: false,
            enable_skip_op: true,
            double_tap_to_pause: false,
            video_buffer_disk_mb: 0,
            video_buffer_ram_mb: default_video_buffer_ram_mb(),

            poster_title_below: true,
            show_poster_year: false,
            advanced_search_grouped: false,
            search_suggestions_enabled: true,
            dynamic_artwork_color: true,
            show_trailers: true,
            show_cast_in_details: true,
            show_real_time_clock: false,
            show_random_button: true,
            hidden_search_qualities: Vec::new(),

            include_prerelease_updates: false,
            auto_backup_frequency: default_auto_backup_frequency(),
            auto_download_plugins: false,

            biometric_lock_enabled: false,
            app_lock_pin: None,
            skip_startup_profile_select: true,
            opensubtitles_api_key: None,
            subdl_api_key: None,

            haptics_enabled: true,
            nav_bar_style: default_nav_bar_style(),
            auto_hide_nav_on_scroll: true,
            hero_tilt_enabled: true,
            ignore_safe_areas: false,
            hidden_home_rows: Vec::new(),
            volume_boost_percent: default_volume_boost_percent(),
            keep_playing_in_background: false,
            controls_hide_secs: default_controls_hide_secs(),
            hold_speed_rate: default_hold_speed_rate(),
            warn_before_metered_stream: false,
            wifi_only_downloads: false,
            charging_only_downloads: false,
            auto_delete_watched_mode: default_auto_delete_watched_mode(),
            source_search_mode: default_source_search_mode(),
            pause_watch_history: false,
            episode_notifications: true,
            cache_size_limit_mb: default_cache_size_limit_mb(),
            preload_artwork: true,

            sync_folder_path: None,
            auto_sync_folder: false,

            content_mode: default_content_mode(),
            server_mode_auto_pick: true,
            server_mode_preferred_server: None,
            server_mode_auto_skip_intro: false,
            server_mode_auto_next: true,
            server_mode_preferred_lang: default_server_lang(),
            server_mode_show_replays: false,
            server_mode_febbox_cookie: None,
            server_mode_torbox_key: None,
            server_mode_custom_servers: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SuggestedRepo {
    pub name: String,
    pub url: String,
    pub raw_url: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub language: Option<String>,
    #[serde(default)]
    pub icon_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RepoPreview {
    pub repo: RepositoryConfig,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub plugins: Vec<SitePlugin>,
    #[serde(default)]
    pub already_installed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct StorageStats {
    #[serde(default)]
    pub db_bytes: u64,
    #[serde(default)]
    pub plugins_bytes: u64,
    #[serde(default)]
    pub dex_cache_bytes: u64,
    #[serde(default)]
    pub downloads_bytes: u64,
    #[serde(default)]
    pub data_dir: String,
    #[serde(default)]
    pub downloads_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BackupBundle {
    pub version: u32,
    pub exported_at: i64,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub repos: Vec<RepositoryConfig>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub installed_plugins: Vec<InstalledPlugin>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub library: Vec<LibraryItem>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub watch_history: Vec<WatchProgress>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub settings: AppSettings,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub profiles: Vec<UserProfile>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub collections: Vec<CustomCollection>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct SyncMergeReport {
    pub profiles_merged: usize,
    pub repos_merged: usize,
    pub library_merged: usize,
    pub history_merged: usize,
    pub collections_merged: usize,
    pub synced_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LanSyncHostInfo {
    pub url: String,
    pub lan_ip: String,
    pub port: u16,
    pub pin: String,
    pub qr_payload: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AiringCalendarItem {
    pub api_name: String,
    pub media_url: String,
    pub title: String,
    #[serde(default)]
    pub poster_url: Option<String>,
    #[serde(default)]
    pub status: Option<String>,
    #[serde(default)]
    pub next_episode_name: Option<String>,
    #[serde(default)]
    pub season: Option<i32>,
    #[serde(default)]
    pub episode: Option<i32>,
    #[serde(default)]
    pub air_date: Option<String>,
    #[serde(default)]
    pub air_stamp: Option<String>,
    #[serde(default)]
    pub days_until: Option<i64>,
    #[serde(default)]
    pub network: Option<String>,
    #[serde(default)]
    pub source: Option<String>,
    #[serde(default)]
    pub is_new_recent: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PluginHealthInfo {
    pub internal_name: String,
    pub status: String,
    pub provider_count: usize,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub provider_names: Vec<String>,
    #[serde(default)]
    pub has_main_page: bool,
    #[serde(default)]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeStatus {
    pub running: bool,
    #[serde(default)]
    pub java_path: Option<String>,
    #[serde(default)]
    pub java_version: Option<String>,
    #[serde(default)]
    pub jar_path: Option<String>,
    #[serde(default)]
    pub loaded_plugins: usize,
    #[serde(default)]
    pub provider_count: usize,
    #[serde(default)]
    pub last_error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DetectedPlayer {
    pub id: String,
    pub name: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct EnrichedActor {
    pub name: String,
    #[serde(default)]
    pub role: Option<String>,
    #[serde(default)]
    pub image_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct EnrichedMediaMetadata {
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub actors: Vec<EnrichedActor>,
    #[serde(default)]
    pub poster_url: Option<String>,
    #[serde(default)]
    pub backdrop_url: Option<String>,
    #[serde(default)]
    pub logo_url: Option<String>,
    #[serde(default)]
    pub imdb_id: Option<String>,
    #[serde(default)]
    pub tmdb_id: Option<i64>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub genres: Vec<String>,
    #[serde(default)]
    pub rating: Option<String>,
    #[serde(default)]
    pub duration: Option<i32>,
    #[serde(default)]
    pub director: Option<String>,
    #[serde(default)]
    pub writer: Option<String>,
    #[serde(default)]
    pub source: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct ActorBioResult {
    pub name: String,
    #[serde(default)]
    pub image_url: Option<String>,
    #[serde(default)]
    pub summary: Option<String>,
    #[serde(default)]
    pub page_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SkipSegment {
    pub skip_type: String,
    pub label: String,
    pub start_secs: f64,
    pub end_secs: f64,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UserProfile {
    pub id: String,
    pub name: String,
    pub avatar_color: String,
    pub avatar_emoji: String,
    #[serde(default)]
    pub is_kids: bool,
    #[serde(default)]
    pub pin: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CollectionEntry {
    pub api_name: String,
    pub url: String,
    pub name: String,
    #[serde(default)]
    pub poster_url: Option<String>,
    #[serde(default)]
    pub tv_type: Option<String>,
    #[serde(default)]
    pub year: Option<i32>,
    #[serde(default)]
    pub quality: Option<String>,
    #[serde(default)]
    pub added_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct CustomCollection {
    pub id: String,
    #[serde(default = "default_profile_id")]
    pub profile_id: String,
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    pub emoji: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub items: Vec<CollectionEntry>,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DiscordPresencePayload {
    pub title: String,
    pub details: String,
    pub state: String,
    #[serde(default)]
    pub duration_secs: Option<f64>,
    #[serde(default)]
    pub position_secs: Option<f64>,
    #[serde(default)]
    pub paused: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecommendationShelf {
    pub title: String,
    pub subtitle: String,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub items: Vec<SearchItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StremioAddon {
    pub id: String,
    pub name: String,
    pub manifest_url: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub logo: Option<String>,
    #[serde(default)]
    pub version: Option<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub types: Vec<String>,
    #[serde(default, deserialize_with = "deserialize_null_default")]
    pub resources: Vec<String>,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub is_official: bool,
    #[serde(default)]
    pub version_code: i64,
    pub added_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EpisodeReminder {
    pub id: String,
    pub api_name: String,
    pub media_url: String,
    pub title: String,
    #[serde(default)]
    pub poster_url: Option<String>,
    #[serde(default)]
    pub next_air_date: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UpcomingRelease {
    pub api_name: String,
    pub media_url: String,
    pub title: String,
    #[serde(default)]
    pub poster_url: Option<String>,
    #[serde(default)]
    pub next_episode_name: Option<String>,
    #[serde(default)]
    pub season: Option<i32>,
    #[serde(default)]
    pub episode: Option<i32>,
    #[serde(default)]
    pub air_date: Option<String>,
    #[serde(default)]
    pub network: Option<String>,
    pub reminded: bool,
}
