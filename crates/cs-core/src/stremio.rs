use crate::models::{StremioAddon, StreamLink, SubtitleTrack};
use anyhow::{anyhow, Context, Result};
use futures_util::future::join_all;
use serde::Deserialize;
use std::collections::HashMap;
use std::time::Duration;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(7);
const PROBE_TIMEOUT: Duration = Duration::from_millis(2500);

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

/// Fast 16-byte HTTP Range liveness check to rank live direct streams above dead 403/404 links.
pub async fn probe_stream_liveness(
    client: &reqwest::Client,
    url: &str,
    headers: &HashMap<String, String>,
) -> bool {
    let mut req = client
        .get(url)
        .timeout(PROBE_TIMEOUT)
        .header(reqwest::header::RANGE, "bytes=0-15");
    for (k, v) in headers {
        if let (Ok(name), Ok(val)) = (
            reqwest::header::HeaderName::from_bytes(k.as_bytes()),
            reqwest::header::HeaderValue::from_str(v),
        ) {
            req = req.header(name, val);
        }
    }
    match req.send().await {
        Ok(resp) => {
            let status = resp.status().as_u16();
            status == 200 || status == 206 || status == 302 || status == 307
        }
        Err(_) => false,
    }
}

/// Queries all enabled Stremio add-ons in parallel for direct HTTP/HLS streams and subtitles.
/// Torrent-only (`infoHash`/`magnet:`) entries are intentionally skipped.
pub async fn fetch_stremio_streams(
    client: &reqwest::Client,
    addons: &[StremioAddon],
    media_type: &str,
    imdb_id: &str,
    season: Option<i32>,
    episode: Option<i32>,
) -> (Vec<StreamLink>, Vec<SubtitleTrack>) {
    let clean_imdb = imdb_id.trim();
    if clean_imdb.is_empty() {
        return (Vec::new(), Vec::new());
    }
    let normalized_type = if media_type.eq_ignore_ascii_case("series")
        || media_type.eq_ignore_ascii_case("tvseries")
        || media_type.eq_ignore_ascii_case("anime")
        || media_type.eq_ignore_ascii_case("asiandrama")
    {
        "series"
    } else {
        "movie"
    };

    let resource_id = if normalized_type == "series" {
        let s = season.unwrap_or(1).max(1);
        let e = episode.unwrap_or(1).max(1);
        format!("{clean_imdb}:{s}:{e}")
    } else {
        clean_imdb.to_string()
    };

    let stream_futs = addons
        .iter()
        .filter(|a| addon_supports_resource(a, "stream", normalized_type))
        .map(|addon| {
            let client = client.clone();
            let resource_id = resource_id.clone();
            async move {
                let base = addon_base_url(&addon.manifest_url);
                let url = format!("{base}/stream/{normalized_type}/{resource_id}.json");
                let resp = client.get(&url).timeout(REQUEST_TIMEOUT).send().await.ok()?;
                if !resp.status().is_success() {
                    return None;
                }
                let parsed: StremioStreamResponseDto = resp.json().await.ok()?;
                let mut out_links = Vec::new();
                let mut out_subs = Vec::new();
                for s in parsed.streams {
                    let Some(stream_url) = s.url.map(|u| u.trim().to_string()) else {
                        continue;
                    };
                    if !(stream_url.starts_with("http://") || stream_url.starts_with("https://")) {
                        continue;
                    }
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
                    let headers = s
                        .behavior_hints
                        .and_then(|bh| bh.proxy_headers)
                        .map(|ph| ph.request)
                        .unwrap_or_default();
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
                let base = addon_base_url(&addon.manifest_url);
                let url = format!("{base}/subtitles/{normalized_type}/{resource_id}.json");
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
    let mut seen_sub_urls = std::collections::HashSet::new();

    for res in stream_results.into_iter().flatten() {
        links.extend(res.0);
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

    // Probe up to 6 direct streams in parallel so dead links sink below live ones.
    let probe_count = links.len().min(6);
    if probe_count > 0 {
        let probe_futs = links.iter().take(probe_count).map(|l| {
            let client = client.clone();
            let url = l.url.clone();
            let headers = l.headers.clone();
            async move { probe_stream_liveness(&client, &url, &headers).await }
        });
        let live_flags = join_all(probe_futs).await;
        let mut ranked: Vec<(bool, StreamLink)> = links
            .into_iter()
            .enumerate()
            .map(|(i, l)| (*live_flags.get(i).unwrap_or(&true), l))
            .collect();
        ranked.sort_by(|a, b| {
            b.0.cmp(&a.0)
                .then_with(|| b.1.quality.unwrap_or(0).cmp(&a.1.quality.unwrap_or(0)))
        });
        links = ranked
            .into_iter()
            .filter_map(|(alive, l)| if alive || probe_count == 1 { Some(l) } else { None })
            .collect();
    }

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
    fn parses_quality_hints() {
        assert_eq!(parse_stremio_quality("4K UHD HDR10"), Some(2160));
        assert_eq!(parse_stremio_quality("Movie.2026.1080p.WEB"), Some(1080));
        assert_eq!(parse_stremio_quality("Fast 720p stream"), Some(720));
        assert_eq!(parse_stremio_quality("Unknown quality"), None);
    }
}
