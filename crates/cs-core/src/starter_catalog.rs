use crate::db::Database;
use crate::models::{RepositoryConfig, StremioAddon};
use crate::repo::apply_github_proxy;
use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::time::Duration;
use tracing::{info, warn};

pub const STARTER_CATALOG_URL: &str =
    "https://raw.githubusercontent.com/hehewhy321-afk/openstream/main/starter-sources.json";

const BUNDLED_STARTER_CATALOG_JSON: &str = include_str!("../../../starter-sources.json");

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct StarterCatalog {
    #[serde(default)]
    pub schema_version: u32,
    #[serde(default)]
    pub updated_at: Option<String>,
    #[serde(default)]
    pub repositories: Vec<StarterRepoEntry>,
    #[serde(default)]
    pub stremio_addons: Vec<StarterStremioEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StarterRepoEntry {
    pub id: String,
    pub name: String,
    pub url: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default = "default_version_code")]
    pub version_code: i64,
    #[serde(default = "default_active_status")]
    pub status: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StarterStremioEntry {
    pub id: String,
    pub name: String,
    pub manifest_url: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub version: Option<String>,
    #[serde(default = "default_version_code")]
    pub version_code: i64,
    #[serde(default = "default_active_status")]
    pub status: i32,
    #[serde(default)]
    pub types: Vec<String>,
    #[serde(default)]
    pub resources: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct StarterSyncSummary {
    pub repos_added: usize,
    pub repos_updated: usize,
    pub addons_added: usize,
    pub addons_updated: usize,
    pub source: String,
}

fn default_version_code() -> i64 {
    1
}

fn default_active_status() -> i32 {
    1
}

/// Parses the bundled offline `starter-sources.json` shipped inside the binary.
pub fn load_bundled_starter_catalog() -> StarterCatalog {
    serde_json::from_str(BUNDLED_STARTER_CATALOG_JSON).unwrap_or_default()
}

/// Fetches the latest remote starter catalog from GitHub (respecting the GitHub proxy setting).
pub async fn fetch_remote_starter_catalog(
    client: &reqwest::Client,
    use_github_proxy: bool,
) -> Option<StarterCatalog> {
    let url = apply_github_proxy(STARTER_CATALOG_URL, use_github_proxy);
    let resp = client
        .get(&url)
        .timeout(Duration::from_secs(6))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    resp.json::<StarterCatalog>().await.ok()
}

/// Reconciles official starter repos & Stremio add-ons by `versionCode` (higher wins; `status == 0` disables).
pub fn reconcile_starter_catalog(
    db: &Database,
    catalog: &StarterCatalog,
    source: &str,
) -> Result<StarterSyncSummary> {
    let mut summary = StarterSyncSummary {
        source: source.to_string(),
        ..Default::default()
    };
    let now = chrono::Utc::now().timestamp();

    // Reconcile official repositories (only touch repos not manually removed if versionCode advances).
    let existing_repos = db.list_repos().unwrap_or_default();
    for entry in &catalog.repositories {
        let meta_key = format!("starter_repo_vc:{}", entry.id);
        let prev_vc = db
            .get_meta(&meta_key)
            .ok()
            .flatten()
            .and_then(|v| v.parse::<i64>().ok())
            .unwrap_or(0);
        let existing = existing_repos
            .iter()
            .find(|r| r.id == entry.id || r.url == entry.url);

        if let Some(repo) = existing {
            if entry.version_code > prev_vc {
                let mut next = repo.clone();
                next.enabled = entry.status != 0;
                if entry.status != 0 {
                    next.name = entry.name.clone();
                    next.description = entry.description.clone().or(next.description);
                }
                db.upsert_repo(&next)?;
                db.set_meta(&meta_key, &entry.version_code.to_string())?;
                summary.repos_updated += 1;
            }
        } else if prev_vc == 0 && entry.status != 0 {
            let repo = RepositoryConfig {
                id: entry.id.clone(),
                name: entry.name.clone(),
                url: entry.url.clone(),
                description: entry.description.clone(),
                icon_url: None,
                plugin_lists: Vec::new(),
                enabled: true,
                added_at: now,
            };
            if let Err(err) = db.upsert_repo(&repo) {
                warn!("Could not insert starter repo '{}': {err}", entry.id);
            } else {
                db.set_meta(&meta_key, &entry.version_code.to_string())?;
                summary.repos_added += 1;
            }
        }
    }

    // Reconcile official Stremio add-ons by versionCode.
    let existing_addons = db.list_stremio_addons().unwrap_or_default();
    for entry in &catalog.stremio_addons {
        let existing = existing_addons
            .iter()
            .find(|a| a.id == entry.id || a.manifest_url == entry.manifest_url);
        if let Some(addon) = existing {
            if addon.is_official && entry.version_code > addon.version_code {
                let updated = StremioAddon {
                    id: entry.id.clone(),
                    name: entry.name.clone(),
                    manifest_url: entry.manifest_url.clone(),
                    description: entry.description.clone(),
                    logo: addon.logo.clone(),
                    version: entry.version.clone(),
                    types: entry.types.clone(),
                    resources: entry.resources.clone(),
                    enabled: entry.status != 0,
                    is_official: true,
                    version_code: entry.version_code,
                    added_at: addon.added_at,
                };
                db.upsert_stremio_addon(&updated)?;
                summary.addons_updated += 1;
            }
        } else if entry.status != 0 {
            let addon = StremioAddon {
                id: entry.id.clone(),
                name: entry.name.clone(),
                manifest_url: entry.manifest_url.clone(),
                description: entry.description.clone(),
                logo: None,
                version: entry.version.clone(),
                types: entry.types.clone(),
                resources: entry.resources.clone(),
                enabled: true,
                is_official: true,
                version_code: entry.version_code,
                added_at: now,
            };
            db.upsert_stremio_addon(&addon)?;
            summary.addons_added += 1;
        }
    }

    if summary.repos_added + summary.repos_updated + summary.addons_added + summary.addons_updated > 0
    {
        info!(
            "Starter catalog ({source}) synced: +{} repos, ~{} repos, +{} addons, ~{} addons",
            summary.repos_added, summary.repos_updated, summary.addons_added, summary.addons_updated
        );
    }

    Ok(summary)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_catalog_reconciles_and_retires_by_version_code() {
        let db = Database::open_in_memory().unwrap();
        let bundled = load_bundled_starter_catalog();
        assert!(!bundled.stremio_addons.is_empty());

        let first = reconcile_starter_catalog(&db, &bundled, "bundled").unwrap();
        assert_eq!(first.addons_added, bundled.stremio_addons.len());

        // Same versionCode should be a no-op
        let second = reconcile_starter_catalog(&db, &bundled, "bundled").unwrap();
        assert_eq!(second.addons_added, 0);
        assert_eq!(second.addons_updated, 0);

        // Higher versionCode with status = 0 should disable the official addon
        let mut retired = bundled.clone();
        retired.stremio_addons[0].version_code += 1;
        retired.stremio_addons[0].status = 0;
        let third = reconcile_starter_catalog(&db, &retired, "remote").unwrap();
        assert_eq!(third.addons_updated, 1);

        let addons = db.list_stremio_addons().unwrap();
        assert!(!addons[0].enabled);
    }
}
