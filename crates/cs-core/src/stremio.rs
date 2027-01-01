use crate::models::{
    ActorProfile, Episode, HomePageResponse, HomePageSection, MediaDetails, SearchItem,
    StremioAddon, StreamLink, SubtitleTrack,
};
use anyhow::{anyhow, Context, Result};
use futures_util::future::join_all;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::time::Duration;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(7);
const CATALOG_TIMEOUT: Duration = Duration::from_secs(6);
const DEFAULT_UA: &str =
    "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

/// Normalizes a `stremio://` link, bare origin, or manifest URL to an `https://.../manifest.json` URL.
pub fn normalize_stremio_manifest_url(input: &str) -> String {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let lower = trimmed.to_ascii_lowercase();
    let mut url = if lower.starts_with("stremio://") {
        let rest = trimmed["stremio://".len()..].trim();
        let rest_lower = rest.to_ascii_lowercase();
        if rest_lower.starts_with("http://") || rest_lower.starts_with("https://") {
            rest.to_string()
        } else {
            format!("https://{rest}")
        }
    } else if !lower.starts_with("http://") && !lower.starts_with("https://") {
        format!("https://{trimmed}")
    } else {
        trimmed.to_string()
    };

    // Strip query/fragment only when checking for manifest suffix.
    let (base, suffix) = match url.find(['?', '#']) {
        Some(idx) => (&url[..idx], &url[idx..]),
        None => (url.as_str(), ""),
    };
    if !base.to_ascii_lowercase().ends_with("/manifest.json") {
        let trimmed_base = base.trim_end_matches('/');
        url = format!("{trimmed_base}/manifest.json{suffix}");
    }
    url
}

/// Returns the addon base URL with `/manifest.json` (and trailing slash) removed.
pub fn addon_base_url(manifest_url: &str) -> String {
    let trimmed = manifest_url.trim();
    let without_query = trimmed.split(['?', '#']).next().unwrap_or(trimmed);
    let lower = without_query.to_ascii_lowercase();
    if lower.ends_with("/manifest.json") {
        without_query[..without_query.len() - "/manifest.json".len()]
            .trim_end_matches('/')
            .to_string()
    } else {
        without_query.trim_end_matches('/').to_string()
    }
}

/// Builds a Stremio addon endpoint URL replacing `/manifest.json` with `/{resource_path}`
/// while preserving any `?query` auth/config tokens present on the manifest URL.
pub fn build_addon_endpoint_url(manifest_url: &str, resource_path: &str) -> String {
    let trimmed = manifest_url.trim();
    let (base_part, query_part) = match trimmed.find('?') {
        Some(idx) => {
            let after_q = &trimmed[idx..];
            let q = after_q.split('#').next().unwrap_or(after_q);
            (&trimmed[..idx], q)
        }
        None => (trimmed.split('#').next().unwrap_or(trimmed), ""),
    };
    let lower = base_part.to_ascii_lowercase();
    let root = if lower.ends_with("/manifest.json") {
        base_part[..base_part.len() - "/manifest.json".len()].trim_end_matches('/')
    } else {
        base_part.trim_end_matches('/')
    };
    let clean_path = resource_path.trim_start_matches('/');
    format!("{root}/{clean_path}{query_part}")
}

fn percent_encode_segment(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => out.push_str(&format!("%{b:02X}")),
        }
    }
    out
}

#[derive(Debug, Clone, Deserialize)]
pub struct StremioCatalogExtra {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub is_required: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StremioCatalogDef {
    #[serde(rename = "type")]
    pub media_type: String,
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub extra: Vec<StremioCatalogExtra>,
}

#[derive(Debug, Deserialize)]
struct StremioManifestDto {
    id: Option<String>,
    name: Option<String>,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    logo: Option<String>,
    #[serde(default)]
    version: Option<String>,
    #[serde(default)]
    types: Vec<String>,
    #[serde(default)]
    resources: Vec<serde_json::Value>,
    #[serde(default)]
    catalogs: Vec<StremioCatalogDef>,
}

#[derive(Debug, Deserialize)]
struct StremioCatalogResponseDto {
    #[serde(default)]
    metas: Vec<StremioMetaSummaryDto>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StremioMetaSummaryDto {
    #[serde(default)]
    id: Option<String>,
    #[serde(rename = "type", default)]
    media_type: Option<String>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    poster: Option<String>,
    #[serde(default)]
    release_info: Option<String>,
    #[serde(default)]
    imdb_rating: Option<serde_json::Value>,
}

#[derive(Debug, Deserialize)]
struct StremioMetaResponseDto {
    #[serde(default)]
    meta: Option<StremioMetaDetailDto>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StremioMetaDetailDto {
    #[serde(default)]
    id: Option<String>,
    #[serde(rename = "type", default)]
    media_type: Option<String>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    poster: Option<String>,
    #[serde(default)]
    background: Option<String>,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    release_info: Option<String>,
    #[serde(default)]
    imdb_rating: Option<serde_json::Value>,
    #[serde(default)]
    runtime: Option<String>,
    #[serde(default)]
    genres: Vec<String>,
    #[serde(default)]
    cast: Vec<String>,
    #[serde(default)]
    videos: Vec<StremioVideoDto>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StremioVideoDto {
    #[serde(default)]
    #[allow(dead_code)]
    id: Option<String>,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    season: Option<i32>,
    #[serde(default)]
    episode: Option<i32>,
    #[serde(default)]
    overview: Option<String>,
    #[serde(default)]
    thumbnail: Option<String>,
    #[serde(default)]
    released: Option<String>,
}

#[derive(Debug, Deserialize)]
struct StremioStreamResponseDto {
    #[serde(default)]
    streams: Vec<StremioStreamDto>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StremioStreamDto {
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    external_url: Option<String>,
    #[serde(default)]
    info_hash: Option<String>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    behavior_hints: Option<StremioBehaviorHintsDto>,
    #[serde(default)]
    subtitles: Vec<StremioSubtitleDto>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StremioBehaviorHintsDto {
    #[serde(default)]
    proxy_headers: Option<StremioProxyHeadersDto>,
}

#[derive(Debug, Deserialize)]
struct StremioProxyHeadersDto {
    #[serde(default)]
    request: HashMap<String, String>,
}

#[derive(Debug, Deserialize)]
struct StremioSubtitlesResponseDto {
    #[serde(default)]
    subtitles: Vec<StremioSubtitleDto>,
}

#[derive(Debug, Deserialize)]
struct StremioSubtitleDto {
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    lang: Option<String>,
}

/// Fetches and validates a Stremio add-on manifest JSON.
pub async fn fetch_stremio_manifest(
    client: &reqwest::Client,
    raw_url: &str,
) -> Result<StremioAddon> {
    let manifest_url = normalize_stremio_manifest_url(raw_url);
    if manifest_url.is_empty() {
        return Err(anyhow!("Stremio manifest URL is empty"));
    }

    let resp = client
        .get(&manifest_url)
        .timeout(REQUEST_TIMEOUT)
        .send()
        .await
        .with_context(|| format!("Failed to reach Stremio manifest: {manifest_url}"))?
        .error_for_status()
        .with_context(|| format!("HTTP error fetching Stremio manifest: {manifest_url}"))?;

    let dto: StremioManifestDto = resp
        .json()
        .await
        .with_context(|| format!("Invalid Stremio manifest JSON at {manifest_url}"))?;

    let resources = dto
        .resources
        .into_iter()
        .filter_map(|v| {
            if let Some(s) = v.as_str() {
                Some(s.to_string())
            } else {
                v.get("name").and_then(|n| n.as_str()).map(String::from)
            }
        })
        .collect::<Vec<_>>();

    let id = dto
        .id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| manifest_url.clone());
    let name = dto
        .name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| id.clone());

    Ok(StremioAddon {
        id,
        name,
        manifest_url,
        description: dto.description.filter(|s| !s.trim().is_empty()),
        logo: dto.logo.filter(|s| !s.trim().is_empty()),
        version: dto.version.filter(|s| !s.trim().is_empty()),
        types: dto.types,
        resources,
        enabled: true,
        is_official: false,
        version_code: 1,
        added_at: chrono::Utc::now().timestamp(),
    })
}

/// Parses a quality hint (in vertical pixels, e.g. 2160/1080/720/480) from a Stremio stream label.
pub fn parse_stremio_quality(text: &str) -> Option<i32> {
    let lower = text.to_ascii_lowercase();
    if lower.contains("2160p") || lower.contains("4k") || lower.contains("uhd") {
        Some(2160)
    } else if lower.contains("1440p") || lower.contains("2k") {
        Some(1440)
    } else if lower.contains("1080p") || lower.contains("fhd") {
        Some(1080)
    } else if lower.contains("720p") || lower.contains(" hd") || lower.starts_with("hd ") {
        Some(720)
    } else if lower.contains("480p") || lower.contains(" sd") {
        Some(480)
    } else if lower.contains("360p") {
        Some(360)
    } else {
        None
    }
}

fn infer_link_type(url: &str) -> String {
    let lower = url.to_ascii_lowercase();
    if lower.contains(".m3u8") || lower.contains("format=hls") || lower.contains("/hls/") {
        "M3u8".to_string()
    } else if lower.contains(".mpd") || lower.contains("format=dash") {
        "Dash".to_string()
    } else {
        "Video".to_string()
    }
}

fn is_direct_media_url(url: &str) -> bool {
    let clean = url.split(['?', '#']).next().unwrap_or(url).to_ascii_lowercase();
    clean.ends_with(".m3u8")
        || clean.ends_with(".mp4")
        || clean.ends_with(".mkv")
        || clean.ends_with(".webm")
        || clean.ends_with(".mpd")
        || clean.ends_with(".ts")
}

fn parse_year(release_info: Option<&str>) -> Option<i32> {
    let s = release_info?;
    let bytes = s.as_bytes();
    for w in bytes.windows(4) {
        if w.iter().all(|b| b.is_ascii_digit()) {
            if let Ok(text) = std::str::from_utf8(w) {
                if let Ok(y) = text.parse::<i32>() {
                    if (1900..=2100).contains(&y) {
                        return Some(y);
                    }
                }
            }
        }
    }
    None
}

fn parse_rating(val: Option<&serde_json::Value>) -> Option<f64> {
    match val? {
        serde_json::Value::Number(n) => n.as_f64(),
        serde_json::Value::String(s) => s.trim().parse::<f64>().ok(),
        _ => None,
    }
    .filter(|v| v.is_finite() && *v > 0.0)
}

fn parse_runtime_mins(runtime: Option<&str>) -> Option<i32> {
    let raw = runtime?.trim();
    let digits: String = raw.chars().take_while(|c| c.is_ascii_digit()).collect();
    digits.parse::<i32>().ok().filter(|v| *v > 0)
}

fn normalize_stremio_type(media_type: &str) -> &'static str {
    if media_type.eq_ignore_ascii_case("series")
        || media_type.eq_ignore_ascii_case("tvseries")
        || media_type.eq_ignore_ascii_case("anime")
        || media_type.eq_ignore_ascii_case("asiandrama")
    {
        "series"
    } else {
        "movie"
    }
}

fn addon_supports_resource(addon: &StremioAddon, resource: &str, media_type: &str) -> bool {
    if !addon.enabled {
        return false;
    }
    let res_ok = addon.resources.is_empty()
        || addon
            .resources
            .iter()
            .any(|r| r.eq_ignore_ascii_case(resource));
    let type_ok = addon.types.is_empty()
        || addon.types.iter().any(|t| t.eq_ignore_ascii_case(media_type));
    res_ok && type_ok
}

fn meta_summary_to_search_item(meta: StremioMetaSummaryDto, fallback_type: &str) -> Option<SearchItem> {
    let id = meta.id?.trim().to_string();
    let name = meta.name?.trim().to_string();
    if id.is_empty() || name.is_empty() {
        return None;
    }
    let kind = meta
        .media_type
        .as_deref()
        .map(normalize_stremio_type)
        .unwrap_or_else(|| normalize_stremio_type(fallback_type));
    Some(SearchItem {
        name,
        url: format!("stremio:{kind}:{id}"),
        api_name: "Stremio".to_string(),
        tv_type: Some(if kind == "series" {
            "TvSeries".to_string()
        } else {
            "Movie".to_string()
        }),
        poster_url: meta.poster.filter(|s| !s.trim().is_empty()),
        poster_headers: None,
        year: parse_year(meta.release_info.as_deref()),
        quality: None,
        rating: parse_rating(meta.imdb_rating.as_ref()),
        dub_status: None,
    })
}

fn meta_detail_to_media_details(meta: StremioMetaDetailDto, fallback_type: &str, fallback_id: &str) -> MediaDetails {
    let id = meta
        .id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(fallback_id)
        .to_string();
    let kind = meta
        .media_type
        .as_deref()
        .map(normalize_stremio_type)
        .unwrap_or_else(|| normalize_stremio_type(fallback_type));
    let mut external_ids = HashMap::new();
    if id.starts_with("tt") {
        external_ids.insert("imdb".to_string(), id.clone());
    }

    let (episodes, movie_data) = if kind == "series" {
        let mut eps = meta
            .videos
            .into_iter()
            .filter_map(|v| {
                let s = v.season.unwrap_or(1);
                let e = v.episode?;
                if s <= 0 && e <= 0 {
                    return None;
                }
                let ep_name = v
                    .name
                    .or(v.title)
                    .filter(|t| !t.trim().is_empty())
                    .unwrap_or_else(|| format!("Episode {e}"));
                let data = format!("stremio:series:{id}:{}:{}", s.max(1), e.max(1));
                Some(Episode {
                    name: ep_name,
                    season: Some(s.max(1)),
                    episode: Some(e.max(1)),
                    data,
                    poster_url: v.thumbnail.filter(|t| !t.trim().is_empty()),
                    description: v.overview.filter(|o| !o.trim().is_empty()),
                    rating: None,
                    runtime_minutes: None,
                    air_date: v.released.map(|r| r.chars().take(10).collect()),
                })
            })
            .collect::<Vec<_>>();
        eps.sort_by_key(|ep| (ep.season.unwrap_or(1), ep.episode.unwrap_or(1)));
        (eps, None)
    } else {
        (Vec::new(), Some(format!("stremio:movie:{id}")))
    };

    let actor_profiles = meta
        .cast
        .iter()
        .take(20)
        .map(|name| ActorProfile {
            name: name.clone(),
            role: None,
            image_url: None,
        })
        .collect();

    MediaDetails {
        name: meta.name.unwrap_or_else(|| id.clone()),
        url: format!("stremio:{kind}:{id}"),
        api_name: "Stremio".to_string(),
        tv_type: Some(if kind == "series" {
            "TvSeries".to_string()
        } else {
            "Movie".to_string()
        }),
        poster_url: meta.poster.filter(|s| !s.trim().is_empty()),
        background_poster_url: meta.background.filter(|s| !s.trim().is_empty()),
        plot: meta.description.filter(|s| !s.trim().is_empty()),
        year: parse_year(meta.release_info.as_deref()),
        rating: parse_rating(meta.imdb_rating.as_ref()),
        duration_minutes: parse_runtime_mins(meta.runtime.as_deref()),
        tags: meta.genres,
        actors: meta.cast,
        actor_profiles,
        content_rating: None,
        external_ids,
        recommendations: Vec::new(),
        episodes,
        movie_data,
        trailer_url: None,
    }
}

/// Fetches home catalogs exposed by enabled Stremio add-ons (up to 2 catalogs per add-on).
/// Falls back to Cinemeta top catalogs if enabled add-ons don't expose their own catalogs.
pub async fn fetch_stremio_home_catalogs(
    client: &reqwest::Client,
    addons: &[StremioAddon],
) -> HomePageResponse {
    let manifest_futs = addons
        .iter()
        .filter(|a| a.enabled && (a.resources.is_empty() || a.resources.iter().any(|r| r.eq_ignore_ascii_case("catalog"))))
        .map(|addon| {
            let client = client.clone();
            let name = addon.name.clone();
            let manifest_url = addon.manifest_url.clone();
            async move {
                let resp = client.get(&manifest_url).timeout(CATALOG_TIMEOUT).send().await.ok()?;
                if !resp.status().is_success() {
                    return None;
                }
                let dto: StremioManifestDto = resp.json().await.ok()?;
                Some((name, manifest_url, dto.catalogs))
            }
        });

    let mut targets: Vec<(String, String, StremioCatalogDef)> = Vec::new();
    for entry in join_all(manifest_futs).await.into_iter().flatten() {
        let (addon_name, manifest_url, catalogs) = entry;
        let browseable = catalogs
            .into_iter()
            .filter(|c| !c.extra.iter().any(|e| e.is_required))
            .take(2);
        for cat in browseable {
            targets.push((addon_name.clone(), manifest_url.clone(), cat));
        }
    }

    if targets.is_empty() {
        targets.push((
            "Cinemeta".to_string(),
            "https://v3-cinemeta.strem.io/manifest.json".to_string(),
            StremioCatalogDef {
                media_type: "movie".to_string(),
                id: "top".to_string(),
                name: Some("Popular Movies".to_string()),
                extra: Vec::new(),
            },
        ));
        targets.push((
            "Cinemeta".to_string(),
            "https://v3-cinemeta.strem.io/manifest.json".to_string(),
            StremioCatalogDef {
                media_type: "series".to_string(),
                id: "top".to_string(),
                name: Some("Popular Series".to_string()),
                extra: Vec::new(),
            },
        ));
    }

    let section_futs = targets.into_iter().map(|(addon_name, manifest_url, cat)| {
        let client = client.clone();
        async move {
            let endpoint = build_addon_endpoint_url(
                &manifest_url,
                &format!("catalog/{}/{}.json", cat.media_type, cat.id),
            );
            let resp = client.get(&endpoint).timeout(CATALOG_TIMEOUT).send().await.ok()?;
            if !resp.status().is_success() {
                return None;
            }
            let parsed: StremioCatalogResponseDto = resp.json().await.ok()?;
            let items = parsed
                .metas
                .into_iter()
                .filter_map(|m| meta_summary_to_search_item(m, &cat.media_type))
                .collect::<Vec<_>>();
            if items.is_empty() {
                return None;
            }
            let label = cat
                .name
                .filter(|n| !n.trim().is_empty())
                .unwrap_or_else(|| format!("{} {}", cat.media_type, cat.id));
            Some(HomePageSection {
                name: format!("{addon_name} · {label}"),
                items,
                is_horizontal: false,
            })
        }
    });

    let sections = join_all(section_futs).await.into_iter().flatten().collect();
    HomePageResponse {
        sections,
        has_next: false,
    }
}

/// Searches enabled Stremio add-ons' searchable catalogs in parallel (with Cinemeta fallback).
pub async fn search_stremio_catalogs(
    client: &reqwest::Client,
    addons: &[StremioAddon],
    query: &str,
) -> Vec<SearchItem> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }
    let encoded = percent_encode_segment(trimmed);

    let manifest_futs = addons
        .iter()
        .filter(|a| a.enabled && (a.resources.is_empty() || a.resources.iter().any(|r| r.eq_ignore_ascii_case("catalog"))))
        .map(|addon| {
            let client = client.clone();
            let manifest_url = addon.manifest_url.clone();
            async move {
                let resp = client.get(&manifest_url).timeout(CATALOG_TIMEOUT).send().await.ok()?;
                if !resp.status().is_success() {
                    return None;
                }
                let dto: StremioManifestDto = resp.json().await.ok()?;
                Some((manifest_url, dto.catalogs))
            }
        });

    let mut targets: Vec<(String, String, String)> = Vec::new();
    for entry in join_all(manifest_futs).await.into_iter().flatten() {
        let (manifest_url, catalogs) = entry;
        for cat in catalogs
            .into_iter()
            .filter(|c| c.extra.iter().any(|e| e.name.eq_ignore_ascii_case("search")))
            .take(2)
        {
            targets.push((manifest_url.clone(), cat.media_type, cat.id));
        }
    }

    if targets.is_empty() {
        targets.push((
            "https://v3-cinemeta.strem.io/manifest.json".to_string(),
            "movie".to_string(),
            "top".to_string(),
        ));
        targets.push((
            "https://v3-cinemeta.strem.io/manifest.json".to_string(),
            "series".to_string(),
            "top".to_string(),
        ));
    }

    let search_futs = targets.into_iter().map(|(manifest_url, media_type, cat_id)| {
        let client = client.clone();
        let encoded = encoded.clone();
        async move {
            let endpoint = build_addon_endpoint_url(
                &manifest_url,
                &format!("catalog/{media_type}/{cat_id}/search={encoded}.json"),
            );
            let resp = client.get(&endpoint).timeout(CATALOG_TIMEOUT).send().await.ok()?;
            if !resp.status().is_success() {
                return None;
            }
            let parsed: StremioCatalogResponseDto = resp.json().await.ok()?;
            Some(
                parsed
                    .metas
                    .into_iter()
                    .filter_map(|m| meta_summary_to_search_item(m, &media_type))
                    .collect::<Vec<_>>(),
            )
        }
    });

    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for list in join_all(search_futs).await.into_iter().flatten() {
        for item in list {
            if seen.insert(item.url.clone()) {
                out.push(item);
            }
        }
    }
    out
}

/// Parses a Cinemeta catalog search JSON payload into `SearchItem`s tagged under `"Server"`.
pub fn parse_web_catalog_search_json(json: &str, media_type: &str) -> Vec<SearchItem> {
    let kind = normalize_stremio_type(media_type);
    let Ok(parsed) = serde_json::from_str::<StremioCatalogResponseDto>(json) else {
        return Vec::new();
    };
    parsed
        .metas
        .into_iter()
        .filter_map(|m| {
            let mut item = meta_summary_to_search_item(m, kind)?;
            let id_part = item
                .url
                .strip_prefix(&format!("stremio:{kind}:"))
                .or_else(|| item.url.split(':').nth(2))
                .unwrap_or(&item.url)
                .to_string();
            item.api_name = "Server".to_string();
            item.url = format!("cinemeta:{kind}:{id_part}");
            Some(item)
        })
        .collect()
}

/// Zero-extension web catalog search backed by Cinemeta movie & series endpoints.
pub async fn search_web_catalog(client: &reqwest::Client, query: &str) -> Vec<SearchItem> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }
    let encoded = percent_encode_segment(trimmed);
    let movie_url = format!("https://v3-cinemeta.strem.io/catalog/movie/top/search={encoded}.json");
    let series_url = format!("https://v3-cinemeta.strem.io/catalog/series/top/search={encoded}.json");

    let (m_res, s_res) = tokio::join!(
        async {
            let resp = client.get(&movie_url).timeout(CATALOG_TIMEOUT).send().await.ok()?;
            if !resp.status().is_success() {
                return None;
            }
            resp.text().await.ok()
        },
        async {
            let resp = client.get(&series_url).timeout(CATALOG_TIMEOUT).send().await.ok()?;
            if !resp.status().is_success() {
                return None;
            }
            resp.text().await.ok()
        },
    );

    let mut seen = HashSet::new();
    let mut out = Vec::new();
    let movies = m_res
        .as_deref()
        .map(|t| parse_web_catalog_search_json(t, "movie"))
        .unwrap_or_default();
    let series = s_res
        .as_deref()
        .map(|t| parse_web_catalog_search_json(t, "series"))
        .unwrap_or_default();

    // Interleave movies and series so top matches of both appear cleanly
    let max_len = movies.len().max(series.len());
    for idx in 0..max_len {
        if let Some(m) = movies.get(idx) {
            if seen.insert(m.url.clone()) {
                out.push(m.clone());
            }
        }
        if let Some(s) = series.get(idx) {
            if seen.insert(s.url.clone()) {
                out.push(s.clone());
            }
        }
        if out.len() >= 40 {
            break;
        }
    }
    out
}

/// Fetches full `MediaDetails` from enabled `meta`-capable Stremio add-ons, falling back to Cinemeta.
pub async fn fetch_stremio_meta(
    client: &reqwest::Client,
    addons: &[StremioAddon],
    media_type: &str,
    id: &str,
) -> Result<MediaDetails> {
    let clean_id = id.trim();
    if clean_id.is_empty() {
        return Err(anyhow!("Stremio meta ID is empty"));
    }
    let kind = normalize_stremio_type(media_type);
    let mut candidate_urls: Vec<String> = addons
        .iter()
        .filter(|a| addon_supports_resource(a, "meta", kind))
        .map(|a| {
            build_addon_endpoint_url(
                &a.manifest_url,
                &format!("meta/{kind}/{}.json", percent_encode_segment(clean_id)),
            )
        })
        .collect();

    let cinemeta_url = format!(
        "https://v3-cinemeta.strem.io/meta/{kind}/{}.json",
        percent_encode_segment(clean_id)
    );
    if !candidate_urls.iter().any(|u| u == &cinemeta_url) {
        candidate_urls.push(cinemeta_url);
    }

    for url in candidate_urls {
        let Ok(resp) = client.get(&url).timeout(REQUEST_TIMEOUT).send().await else {
            continue;
        };
        if !resp.status().is_success() {
            continue;
        }
        let Ok(parsed) = resp.json::<StremioMetaResponseDto>().await else {
            continue;
        };
        if let Some(meta) = parsed.meta {
            return Ok(meta_detail_to_media_details(meta, kind, clean_id));
        }
    }

    Err(anyhow!("No Stremio metadata found for {kind}/{clean_id}"))
}

/// Queries all enabled Stremio add-ons in parallel for direct HTTP/HLS streams and subtitles.
/// Preserves all valid HTTP/HTTPS streams without destructive range probes.
/// Torrent-only (`infoHash`/`magnet:`) entries are skipped and counted for diagnostics.
pub async fn fetch_stremio_streams(
    client: &reqwest::Client,
    addons: &[StremioAddon],
    media_type: &str,
    media_id: &str,
    season: Option<i32>,
    episode: Option<i32>,
) -> (Vec<StreamLink>, Vec<SubtitleTrack>) {
    let clean_id = media_id.trim();
    if clean_id.is_empty() {
        return (Vec::new(), Vec::new());
    }
    let normalized_type = normalize_stremio_type(media_type);

    let resource_id = if normalized_type == "series" {
        if clean_id.contains(':') && clean_id.split(':').count() >= 3 {
            clean_id.to_string()
        } else {
            let s = season.unwrap_or(1).max(1);
            let e = episode.unwrap_or(1).max(1);
            format!("{clean_id}:{s}:{e}")
        }
    } else {
        clean_id.to_string()
    };

    let stream_futs = addons
        .iter()
        .filter(|a| addon_supports_resource(a, "stream", normalized_type))
        .map(|addon| {
            let client = client.clone();
            let resource_id = resource_id.clone();
            async move {
                let url = build_addon_endpoint_url(
                    &addon.manifest_url,
                    &format!("stream/{normalized_type}/{resource_id}.json"),
                );
                let resp = client.get(&url).timeout(REQUEST_TIMEOUT).send().await.ok()?;
                if !resp.status().is_success() {
                    return None;
                }
                let parsed: StremioStreamResponseDto = resp.json().await.ok()?;
                let mut out_links = Vec::new();
                let mut out_subs = Vec::new();
                let mut skipped_torrents = 0usize;

                for s in parsed.streams {
                    let candidate_url = s
                        .url
                        .as_deref()
                        .map(str::trim)
                        .filter(|u| u.starts_with("http://") || u.starts_with("https://"))
                        .or_else(|| {
                            s.external_url
                                .as_deref()
                                .map(str::trim)
                                .filter(|u| {
                                    (u.starts_with("http://") || u.starts_with("https://"))
                                        && is_direct_media_url(u)
                                })
                        })
                        .map(str::to_string);

                    let Some(stream_url) = candidate_url else {
                        if s.info_hash.is_some() {
                            skipped_torrents += 1;
                        }
                        continue;
                    };

                    let label = s
                        .title
                        .as_deref()
                        .or(s.description.as_deref())
                        .or(s.name.as_deref())
                        .unwrap_or(&addon.name)
                        .lines()
                        .next()
                        .unwrap_or(&addon.name)
                        .trim()
                        .to_string();
                    let combined_hint = format!(
                        "{} {} {}",
                        s.name.as_deref().unwrap_or(""),
                        s.title.as_deref().unwrap_or(""),
                        s.description.as_deref().unwrap_or("")
                    );
                    let mut headers = s
                        .behavior_hints
                        .and_then(|bh| bh.proxy_headers)
                        .map(|ph| ph.request)
                        .unwrap_or_default();
                    if headers.keys().all(|k| !k.eq_ignore_ascii_case("user-agent")) {
                        headers.insert("User-Agent".to_string(), DEFAULT_UA.to_string());
                    }
                    let referer = headers
                        .iter()
                        .find(|(k, _)| k.eq_ignore_ascii_case("referer"))
                        .map(|(_, v)| v.clone());
                    let link_type = infer_link_type(&stream_url);
                    out_links.push(StreamLink {
                        source: format!("Stremio · {}", addon.name),
                        name: if label.is_empty() {
                            addon.name.clone()
                        } else {
                            label
                        },
                        url: stream_url,
                        referer,
                        quality: parse_stremio_quality(&combined_hint),
                        link_type,
                        headers,
                        is_drm: false,
                    });
                    for sub in s.subtitles {
                        if let Some(sub_url) = sub.url.map(|u| u.trim().to_string()) {
                            if sub_url.starts_with("http://") || sub_url.starts_with("https://") {
                                out_subs.push(SubtitleTrack {
                                    lang: sub.lang.unwrap_or_else(|| "Unknown".to_string()),
                                    url: sub_url,
                                    headers: HashMap::new(),
                                });
                            }
                        }
                    }
                }
                if skipped_torrents > 0 && out_links.is_empty() {
                    tracing::debug!(
                        "Stremio addon '{}' returned {} P2P torrent-only stream(s) without HTTP URLs",
                        addon.name,
                        skipped_torrents
                    );
                }
                Some((out_links, out_subs))
            }
        });

    let sub_futs = addons
        .iter()
        .filter(|a| addon_supports_resource(a, "subtitles", normalized_type))
        .map(|addon| {
            let client = client.clone();
            let resource_id = resource_id.clone();
            async move {
                let url = build_addon_endpoint_url(
                    &addon.manifest_url,
                    &format!("subtitles/{normalized_type}/{resource_id}.json"),
                );
                let resp = client.get(&url).timeout(REQUEST_TIMEOUT).send().await.ok()?;
                if !resp.status().is_success() {
                    return None;
                }
                let parsed: StremioSubtitlesResponseDto = resp.json().await.ok()?;
                let subs = parsed
                    .subtitles
                    .into_iter()
                    .filter_map(|sub| {
                        let sub_url = sub.url?.trim().to_string();
                        if sub_url.starts_with("http://") || sub_url.starts_with("https://") {
                            Some(SubtitleTrack {
                                lang: sub.lang.unwrap_or_else(|| "Unknown".to_string()),
                                url: sub_url,
                                headers: HashMap::new(),
                            })
                        } else {
                            None
                        }
                    })
                    .collect::<Vec<_>>();
                Some(subs)
            }
        });

    let (stream_results, sub_results) = tokio::join!(join_all(stream_futs), join_all(sub_futs));

    let mut links = Vec::new();
    let mut subtitles = Vec::new();
    let mut seen_link_urls = HashSet::new();
    let mut seen_sub_urls = HashSet::new();

    for res in stream_results.into_iter().flatten() {
        for link in res.0 {
            if seen_link_urls.insert(link.url.clone()) {
                links.push(link);
            }
        }
        for sub in res.1 {
            if seen_sub_urls.insert(sub.url.clone()) {
                subtitles.push(sub);
            }
        }
    }
    for subs in sub_results.into_iter().flatten() {
        for sub in subs {
            if seen_sub_urls.insert(sub.url.clone()) {
                subtitles.push(sub);
            }
        }
    }

    // Keep ALL valid HTTP/HLS streams (no destructive 2.5s Range probe) and sort highest quality first.
    links.sort_by_key(|a| std::cmp::Reverse(a.quality.unwrap_or(0)));

    (links, subtitles)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_stremio_urls() {
        assert_eq!(
            normalize_stremio_manifest_url("stremio://opensubtitles-v3.strem.io/manifest.json"),
            "https://opensubtitles-v3.strem.io/manifest.json"
        );
        assert_eq!(
            normalize_stremio_manifest_url("https://example.com/addon"),
            "https://example.com/addon/manifest.json"
        );
        assert_eq!(
            normalize_stremio_manifest_url("addon.example.org/"),
            "https://addon.example.org/manifest.json"
        );
        assert_eq!(
            addon_base_url("https://opensubtitles-v3.strem.io/manifest.json"),
            "https://opensubtitles-v3.strem.io"
        );
    }

    #[test]
    fn preserves_query_tokens_in_endpoint_urls() {
        assert_eq!(
            build_addon_endpoint_url(
                "https://addon.example.org/realdebrid=KEY123/manifest.json?token=abc&lang=en",
                "stream/movie/tt1234567.json"
            ),
            "https://addon.example.org/realdebrid=KEY123/stream/movie/tt1234567.json?token=abc&lang=en"
        );
    }

    #[test]
    fn parses_quality_hints() {
        assert_eq!(parse_stremio_quality("4K UHD HDR10"), Some(2160));
        assert_eq!(parse_stremio_quality("Movie.2026.1080p.WEB"), Some(1080));
        assert_eq!(parse_stremio_quality("Fast 720p stream"), Some(720));
        assert_eq!(parse_stremio_quality("Unknown quality"), None);
    }

    #[test]
    fn converts_catalog_and_meta_dtos() {
        let summary = StremioMetaSummaryDto {
            id: Some("tt0133093".to_string()),
            media_type: Some("movie".to_string()),
            name: Some("The Matrix".to_string()),
            poster: Some("https://img.example/matrix.jpg".to_string()),
            release_info: Some("1999".to_string()),
            imdb_rating: Some(serde_json::json!("8.7")),
        };
        let item = meta_summary_to_search_item(summary, "movie").expect("item");
        assert_eq!(item.api_name, "Stremio");
        assert_eq!(item.url, "stremio:movie:tt0133093");
        assert_eq!(item.year, Some(1999));
        assert_eq!(item.rating, Some(8.7));

        let detail = StremioMetaDetailDto {
            id: Some("tt0944947".to_string()),
            media_type: Some("series".to_string()),
            name: Some("Sample Show".to_string()),
            poster: None,
            background: Some("https://img.example/bg.jpg".to_string()),
            description: Some("A great show".to_string()),
            release_info: Some("2011-2019".to_string()),
            imdb_rating: Some(serde_json::json!(9.2)),
            runtime: Some("55 min".to_string()),
            genres: vec!["Drama".to_string()],
            cast: vec!["Actor A".to_string()],
            videos: vec![StremioVideoDto {
                id: Some("tt0944947:1:1".to_string()),
                title: Some("Pilot".to_string()),
                name: None,
                season: Some(1),
                episode: Some(1),
                overview: Some("Opening ep".to_string()),
                thumbnail: None,
                released: Some("2011-04-17T00:00:00Z".to_string()),
            }],
        };
        let md = meta_detail_to_media_details(detail, "series", "tt0944947");
        assert_eq!(md.external_ids.get("imdb").map(String::as_str), Some("tt0944947"));
        assert_eq!(md.episodes.len(), 1);
        assert_eq!(md.episodes[0].data, "stremio:series:tt0944947:1:1");
        assert_eq!(md.duration_minutes, Some(55));
    }
}
