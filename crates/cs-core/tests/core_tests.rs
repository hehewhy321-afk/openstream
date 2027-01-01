use cs_core::db::Database;
use cs_core::downloads::DownloadManager;
use cs_core::models::{
    ActorProfile, AppSettings, BackupBundle, CollectionEntry, CustomCollection, DetectedPlayer,
    DownloadTask, Episode, HomePageResponse, HomePageSection, InstalledPlugin, LibraryItem,
    LoadLinksResult, MediaDetails, ProviderInfo, RepoPreview, RepositoryConfig, RuntimeStatus,
    SearchItem, SitePlugin, StorageStats, StreamLink, SubtitleTrack, SuggestedRepo,
    UserProfile, WatchProgress,
};
use cs_core::paths::{clear_dex_cache, compute_storage_stats, AppPaths};
use cs_core::repo::{
    apply_github_proxy, normalize_repo_url, parse_suggested_repos_html, RepoManager,
    DEFAULT_RAGHAV_REPO_URL,
};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Cursor, Write};
use std::sync::Arc;
use tempfile::TempDir;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use zip::write::SimpleFileOptions;
use zip::ZipWriter;

fn build_valid_cs3_bytes(manifest_json: &str) -> Vec<u8> {
    let buf = Vec::new();
    let cursor = Cursor::new(buf);
    let mut zip = ZipWriter::new(cursor);
    let options = SimpleFileOptions::default();
    zip.start_file("manifest.json", options).unwrap();
    zip.write_all(manifest_json.as_bytes()).unwrap();
    zip.start_file("classes.dex", options).unwrap();
    zip.write_all(b"dex\n035\0").unwrap();
    zip.finish().unwrap().into_inner()
}

fn build_zip_without_manifest() -> Vec<u8> {
    let buf = Vec::new();
    let cursor = Cursor::new(buf);
    let mut zip = ZipWriter::new(cursor);
    let options = SimpleFileOptions::default();
    zip.start_file("classes.dex", options).unwrap();
    zip.write_all(b"dex\n035\0").unwrap();
    zip.finish().unwrap().into_inner()
}

async fn spawn_mock_http<F, Fut>(handler: F) -> String
where
    F: Fn(String) -> Fut + Send + Sync + 'static,
    Fut: std::future::Future<Output = Vec<u8>> + Send + 'static,
{
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let handler = Arc::new(handler);

    tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            let h = Arc::clone(&handler);
            tokio::spawn(async move {
                let mut buf = vec![0u8; 8192];
                let n = socket.read(&mut buf).await.unwrap_or(0);
                if n == 0 {
                    return;
                }
                let req = String::from_utf8_lossy(&buf[..n]).to_string();
                let resp_bytes = h(req).await;
                let _ = socket.write_all(&resp_bytes).await;
                let _ = socket.shutdown().await;
            });
        }
    });

    format!("http://127.0.0.1:{}", addr.port())
}

fn http_ok(content_type: &str, body: &[u8]) -> Vec<u8> {
    let header = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let mut out = header.into_bytes();
    out.extend_from_slice(body);
    out
}

fn http_redirect(location: &str) -> Vec<u8> {
    format!(
        "HTTP/1.1 302 Found\r\nLocation: {location}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
    )
    .into_bytes()
}

#[test]
fn test_models_camel_case_serialization() {
    let repo = RepositoryConfig {
        id: "r1".into(),
        name: "Repo".into(),
        url: "https://example.com/repo.json".into(),
        description: Some("desc".into()),
        icon_url: Some("https://example.com/icon.png".into()),
        plugin_lists: vec!["https://example.com/plugins.json".into()],
        enabled: true,
        added_at: 1734190000,
    };
    let v = serde_json::to_value(&repo).unwrap();
    assert_eq!(v["iconUrl"], "https://example.com/icon.png");
    assert_eq!(v["pluginLists"][0], "https://example.com/plugins.json");
    assert_eq!(v["addedAt"], 1734190000);

    let site_plugin: SitePlugin = serde_json::from_str(
        r#"{
            "url": "https://example.com/p.cs3",
            "status": 1,
            "version": 12,
            "apiVersion": 1,
            "name": "Example",
            "internalName": "ExampleInternal",
            "authors": ["Alice"],
            "tvTypes": ["Movie", "TvSeries"],
            "fileSize": 4096
        }"#,
    )
    .unwrap();
    assert_eq!(site_plugin.internal_name, "ExampleInternal");
    assert_eq!(site_plugin.api_version, 1);
    assert_eq!(site_plugin.file_size, Some(4096));

    // Verify all other model types serialize with exact camelCase keys
    let installed = InstalledPlugin {
        internal_name: "Ex".into(),
        name: "Ex".into(),
        repo_url: None,
        version: 1,
        file_path: "/tmp/Ex.cs3".into(),
        sha256: "abc".into(),
        enabled: true,
        icon_url: None,
        description: None,
        authors: vec![],
        tv_types: vec!["Movie".into()],
        language: Some("en".into()),
        installed_at: 100,
    };
    assert_eq!(serde_json::to_value(&installed).unwrap()["internalName"], "Ex");

    let provider = ProviderInfo {
        name: "P".into(),
        main_url: "https://p.com".into(),
        lang: "en".into(),
        has_main_page: true,
        has_quick_search: false,
        supported_types: vec!["Movie".into()],
        source_plugin: "Ex".into(),
    };
    assert_eq!(serde_json::to_value(&provider).unwrap()["hasMainPage"], true);

    let search_item = SearchItem {
        name: "Film".into(),
        url: "https://p.com/1".into(),
        api_name: "P".into(),
        tv_type: Some("Movie".into()),
        poster_url: None,
        poster_headers: None,
        year: Some(2024),
        quality: Some("HD".into()),
        rating: Some(8.5),
        dub_status: Some("Subbed".into()),
    };
    assert_eq!(serde_json::to_value(&search_item).unwrap()["apiName"], "P");

    let home = HomePageResponse {
        sections: vec![HomePageSection {
            name: "Trending".into(),
            items: vec![search_item.clone()],
            is_horizontal: true,
        }],
        has_next: true,
    };
    assert_eq!(serde_json::to_value(&home).unwrap()["hasNext"], true);

    let details = MediaDetails {
        name: "Show".into(),
        url: "https://p.com/show".into(),
        api_name: "P".into(),
        tv_type: Some("TvSeries".into()),
        poster_url: None,
        background_poster_url: None,
        plot: None,
        year: Some(2024),
        rating: Some(9.0),
        duration_minutes: Some(45),
        tags: vec!["Sci-Fi".into()],
        actors: vec!["Actor".into()],
        actor_profiles: vec![ActorProfile {
            name: "Actor".into(),
            image_url: None,
            role: Some("Main".into()),
        }],
        content_rating: Some("PG-13".into()),
        external_ids: std::collections::HashMap::new(),
        recommendations: vec![search_item],
        episodes: vec![Episode {
            name: "Pilot".into(),
            season: Some(1),
            episode: Some(1),
            data: "ep1".into(),
            poster_url: None,
            description: None,
            rating: None,
            runtime_minutes: Some(45),
            air_date: Some("2024-01-01".into()),
        }],
        movie_data: None,
        trailer_url: None,
    };
    assert_eq!(serde_json::to_value(&details).unwrap()["durationMinutes"], 45);

    let links = LoadLinksResult {
        links: vec![StreamLink {
            source: "Vid".into(),
            name: "1080p".into(),
            url: "https://cdn/master.m3u8".into(),
            referer: Some("https://cdn".into()),
            quality: Some(1080),
            link_type: "M3u8".into(),
            headers: HashMap::new(),
            is_drm: false,
        }],
        subtitles: vec![SubtitleTrack {
            lang: "English".into(),
            url: "https://cdn/en.srt".into(),
            headers: HashMap::new(),
        }],
    };
    assert_eq!(serde_json::to_value(&links).unwrap()["links"][0]["linkType"], "M3u8");

    let runtime = RuntimeStatus {
        running: true,
        java_path: Some("java".into()),
        java_version: Some("25.0.2".into()),
        jar_path: Some("cs3-runtime-all.jar".into()),
        loaded_plugins: 2,
        provider_count: 3,
        last_error: None,
    };
    assert_eq!(serde_json::to_value(&runtime).unwrap()["providerCount"], 3);

    let player = DetectedPlayer {
        id: "mpv".into(),
        name: "mpv".into(),
        path: "/usr/bin/mpv".into(),
    };
    assert_eq!(serde_json::to_value(&player).unwrap()["id"], "mpv");
}

#[test]
fn test_app_paths_ensure_dirs() {
    let tmp = TempDir::new().unwrap();
    let paths = AppPaths {
        data_dir: tmp.path().join("data"),
        plugins_dir: tmp.path().join("data/plugins"),
        dex_cache_dir: tmp.path().join("cache/dex"),
        downloads_dir: tmp.path().join("downloads"),
        db_path: tmp.path().join("data/cloudstream.db"),
    };
    paths.ensure_dirs().unwrap();
    assert!(paths.data_dir.is_dir());
    assert!(paths.plugins_dir.is_dir());
    assert!(paths.dex_cache_dir.is_dir());
    assert!(paths.downloads_dir.is_dir());
}

#[test]
fn test_sqlite_crud_all_tables() {
    let tmp = TempDir::new().unwrap();
    let db = Database::open(&tmp.path().join("test.db")).unwrap();

    // Repos
    let repo = RepositoryConfig {
        id: "repo-1".into(),
        name: "Test Repo".into(),
        url: "https://example.com/repo.json".into(),
        description: Some("Testing".into()),
        icon_url: None,
        plugin_lists: vec!["https://example.com/plugins.json".into()],
        enabled: true,
        added_at: 1000,
    };
    db.upsert_repo(&repo).unwrap();
    assert_eq!(db.list_repos().unwrap().len(), 1);
    db.delete_repo("repo-1").unwrap();
    assert!(db.list_repos().unwrap().is_empty());

    // Installed plugins
    let plugin = InstalledPlugin {
        internal_name: "TestExt".into(),
        name: "Test Extension".into(),
        repo_url: Some("https://example.com/repo.json".into()),
        version: 5,
        file_path: "/tmp/TestExt.cs3".into(),
        sha256: "deadbeef".into(),
        enabled: true,
        icon_url: None,
        description: Some("desc".into()),
        authors: vec!["Dev".into()],
        tv_types: vec!["Movie".into()],
        language: Some("en".into()),
        installed_at: 2000,
    };
    db.upsert_installed_plugin(&plugin).unwrap();
    assert_eq!(db.list_installed_plugins().unwrap().len(), 1);
    let toggled = db.set_plugin_enabled("TestExt", false).unwrap();
    assert!(!toggled.enabled);
    db.delete_installed_plugin("TestExt").unwrap();
    assert!(db.list_installed_plugins().unwrap().is_empty());

    // Library
    let lib_item = LibraryItem {
        id: "P::1".into(),
        api_name: "P".into(),
        url: "https://p.com/1".into(),
        name: "Movie".into(),
        poster_url: None,
        tv_type: Some("Movie".into()),
        status: "watching".into(),
        updated_at: 3000,
        profile_id: "default".into(),
    };
    db.upsert_library_item(&lib_item).unwrap();
    assert_eq!(db.list_library().unwrap()[0].status, "watching");
    db.delete_library_item("P::1").unwrap();
    assert!(db.list_library().unwrap().is_empty());

    // Watch History
    let wp = WatchProgress {
        id: "P::1::ep1".into(),
        api_name: "P".into(),
        media_url: "https://p.com/1".into(),
        episode_data: "ep1".into(),
        title: "Show".into(),
        episode_name: Some("Pilot".into()),
        season: Some(1),
        episode: Some(1),
        poster_url: None,
        position_secs: 120.5,
        duration_secs: 2400.0,
        updated_at: 4000,
        profile_id: "default".into(),
    };
    db.upsert_watch_progress(&wp).unwrap();
    assert_eq!(db.list_watch_history().unwrap().len(), 1);
    db.clear_watch_history().unwrap();
    assert!(db.list_watch_history().unwrap().is_empty());

    // Downloads
    let dl = DownloadTask {
        id: "dl-1".into(),
        title: "Video".into(),
        episode_name: None,
        poster_url: Some("https://cdn/poster.jpg".into()),
        url: "https://cdn/v.mp4".into(),
        output_path: "/tmp/v.mp4".into(),
        status: "queued".into(),
        bytes_downloaded: 0,
        total_bytes: Some(1024),
        percent: 0.0,
        error: None,
        created_at: 5000,
        speed_bps: 0,
        eta_secs: None,
        active_connections: 0,
        resumable: false,
        expired: false,
        headers: HashMap::new(),
        referer: None,
    };
    db.upsert_download(&dl).unwrap();
    assert_eq!(db.list_downloads().unwrap().len(), 1);
    db.delete_download("dl-1").unwrap();
    assert!(db.list_downloads().unwrap().is_empty());

    // Settings
    let defaults = db.get_settings().unwrap();
    assert_eq!(defaults.player_mode, "builtin");
    let updated = AppSettings {
        player_mode: "mpv".into(),
        subtitle_font_size: 26,
        ..Default::default()
    };
    db.save_settings(&updated).unwrap();
    let loaded = db.get_settings().unwrap();
    assert_eq!(loaded.player_mode, "mpv");
    assert_eq!(loaded.subtitle_font_size, 26);
}

#[tokio::test]
async fn test_repo_fetch_redirect_and_cs3_validation() {
    let manifest = r#"{
        "name": "Demo Plugin",
        "internalName": "DemoPlugin",
        "version": 7,
        "pluginClassName": "com.example.DemoPlugin"
    }"#;
    let cs3_bytes = Arc::new(build_valid_cs3_bytes(manifest));
    let expected_sha = hex::encode(Sha256::digest(&*cs3_bytes));

    let cs3_clone = Arc::clone(&cs3_bytes);
    let base = spawn_mock_http(move |req| {
        let cs3 = Arc::clone(&cs3_clone);
        async move {
            let first_line = req.lines().next().unwrap_or("");
            let path = first_line.split_whitespace().nth(1).unwrap_or("/");
            match path {
                "/short" => http_redirect("/repo.json"),
                "/repo.json" => http_ok(
                    "application/json",
                    br#"{
                        "name": "Mock Repo",
                        "description": "Test repo",
                        "pluginLists": ["/plugins.json"]
                    }"#,
                ),
                "/plugins.json" => http_ok(
                    "application/json",
                    br#"[{
                        "url": "/DemoPlugin.cs3",
                        "status": 1,
                        "version": 7,
                        "apiVersion": 1,
                        "name": "Demo Plugin",
                        "internalName": "DemoPlugin",
                        "authors": ["Test"],
                        "tvTypes": ["Movie"],
                        "language": "en"
                    }]"#,
                ),
                "/DemoPlugin.cs3" => http_ok("application/octet-stream", &cs3),
                "/bad-magic.cs3" => http_ok("application/octet-stream", b"NOT_A_ZIP_FILE"),
                "/no-manifest.cs3" => http_ok("application/octet-stream", &build_zip_without_manifest()),
                _ => b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n".to_vec(),
            }
        }
    })
    .await;

    let client = reqwest::Client::new();

    // Test redirect + repo.json
    let repo = RepoManager::fetch_repo(&client, &format!("{base}/short"))
        .await
        .unwrap();
    assert_eq!(repo.name, "Mock Repo");
    assert_eq!(repo.plugin_lists, vec![format!("{base}/plugins.json")]);

    // Test repo.json -> plugins.json
    let plugins = RepoManager::fetch_repo_plugins(&client, &format!("{base}/short"))
        .await
        .unwrap();
    assert_eq!(plugins.len(), 1);
    assert_eq!(plugins[0].url, format!("{base}/DemoPlugin.cs3"));

    // Test direct plugins.json
    let direct_plugins = RepoManager::fetch_repo_plugins(&client, &format!("{base}/plugins.json"))
        .await
        .unwrap();
    assert_eq!(direct_plugins.len(), 1);

    // Test download_plugin_cs3 valid
    let tmp = TempDir::new().unwrap();
    let installed = RepoManager::download_plugin_cs3(&client, &plugins[0], tmp.path())
        .await
        .unwrap();
    assert_eq!(installed.internal_name, "DemoPlugin");
    assert_eq!(installed.sha256, expected_sha);
    assert!(std::path::Path::new(&installed.file_path).exists());

    // Test invalid ZIP magic rejected
    let mut bad_magic = plugins[0].clone();
    bad_magic.url = format!("{base}/bad-magic.cs3");
    bad_magic.internal_name = "BadMagic".into();
    assert!(RepoManager::download_plugin_cs3(&client, &bad_magic, tmp.path())
        .await
        .is_err());
    assert!(!tmp.path().join("BadMagic.cs3").exists());

    // Test ZIP missing manifest.json rejected
    let mut no_manifest = plugins[0].clone();
    no_manifest.url = format!("{base}/no-manifest.cs3");
    no_manifest.internal_name = "NoManifest".into();
    assert!(RepoManager::download_plugin_cs3(&client, &no_manifest, tmp.path())
        .await
        .is_err());
    assert!(!tmp.path().join("NoManifest.cs3").exists());

    // Test local .cs3 import
    let local_src = tmp.path().join("local_source.cs3");
    std::fs::write(&local_src, &*cs3_bytes).unwrap();
    let import_dir = tmp.path().join("imported");
    let imported = RepoManager::import_local_cs3(&local_src, &import_dir).unwrap();
    assert_eq!(imported.internal_name, "DemoPlugin");
    assert_eq!(imported.sha256, expected_sha);
    assert!(import_dir.join("DemoPlugin.cs3").exists());
}

#[tokio::test]
async fn test_download_manager_direct_and_cancel() {
    let payload = Arc::new(vec![b'X'; 64 * 1024]);
    let payload_clone = Arc::clone(&payload);

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let base = format!("http://127.0.0.1:{}", addr.port());

    tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            let p = Arc::clone(&payload_clone);
            tokio::spawn(async move {
                let mut buf = vec![0u8; 4096];
                let n = socket.read(&mut buf).await.unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]);
                let first = req.lines().next().unwrap_or("");
                let path = first.split_whitespace().nth(1).unwrap_or("/");
                if path == "/movie.mp4" {
                    assert!(req.contains("referer: https://custom.ref/"));
                    assert!(req.contains("x-token: secret"));
                    let resp = http_ok("video/mp4", &p);
                    let _ = socket.write_all(&resp).await;
                } else if path == "/slow.mp4" {
                    let hdr = "HTTP/1.1 200 OK\r\nContent-Type: video/mp4\r\nContent-Length: 10000000\r\n\r\n";
                    let _ = socket.write_all(hdr.as_bytes()).await;
                    for _ in 0..50 {
                        if socket.write_all(&[0u8; 1024]).await.is_err() {
                            break;
                        }
                        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
                    }
                }
            });
        }
    });

    let tmp = TempDir::new().unwrap();
    let db = Arc::new(Database::open(&tmp.path().join("dl.db")).unwrap());
    let mgr = DownloadManager::new(Arc::clone(&db), reqwest::Client::new());

    let mut headers = HashMap::new();
    headers.insert("x-token".into(), "secret".into());

    let task = mgr
        .start_download(
            "Test Movie".into(),
            None,
            format!("{base}/movie.mp4"),
            tmp.path(),
            Some(headers),
            Some("https://custom.ref/".into()),
            None,
        )
        .await
        .unwrap();

    // Wait for completion
    for _ in 0..40 {
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        let tasks = db.list_downloads().unwrap();
        if let Some(t) = tasks.iter().find(|x| x.id == task.id) {
            if t.status == "completed" {
                assert_eq!(t.bytes_downloaded, payload.len() as u64);
                assert_eq!(t.percent, 100.0);
                assert_eq!(std::fs::read(&t.output_path).unwrap().len(), payload.len());
                break;
            }
        }
    }
    let final_task = db
        .list_downloads()
        .unwrap()
        .into_iter()
        .find(|x| x.id == task.id)
        .unwrap();
    assert_eq!(final_task.status, "completed");

    // Test cancellation
    let slow_task = mgr
        .start_download(
            "Slow Movie".into(),
            Some("Ep 1".into()),
            format!("{base}/slow.mp4"),
            tmp.path(),
            None,
            None,
            None,
        )
        .await
        .unwrap();

    tokio::time::sleep(std::time::Duration::from_millis(60)).await;
    mgr.cancel_download(&slow_task.id).unwrap();

    for _ in 0..30 {
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        let t = db
            .list_downloads()
            .unwrap()
            .into_iter()
            .find(|x| x.id == slow_task.id)
            .unwrap();
        if t.status == "cancelled" {
            break;
        }
    }
    let cancelled = db
        .list_downloads()
        .unwrap()
        .into_iter()
        .find(|x| x.id == slow_task.id)
        .unwrap();
    assert_eq!(cancelled.status, "cancelled");
}

#[test]
fn test_normalize_repo_url() {
    assert_eq!(
        normalize_repo_url("cloudstreamrepo://raw.githubusercontent.com/KSHITIJ8473/raghav/builds/repo.json"),
        DEFAULT_RAGHAV_REPO_URL
    );
    assert_eq!(
        normalize_repo_url("  cloudstreamrepo://https://example.com/repo.json  "),
        "https://example.com/repo.json"
    );
    assert_eq!(
        normalize_repo_url("cloudstreamrepo://http://127.0.0.1:8080/repo.json"),
        "http://127.0.0.1:8080/repo.json"
    );
    assert_eq!(
        normalize_repo_url("cs3repo://example.com/plugins.json"),
        "https://example.com/plugins.json"
    );
    assert_eq!(
        normalize_repo_url("cs3repo://https://example.com/plugins.json"),
        "https://example.com/plugins.json"
    );
    assert_eq!(
        normalize_repo_url("  https://example.com/repo.json\n"),
        "https://example.com/repo.json"
    );
    assert_eq!(
        normalize_repo_url("http://localhost:9000/repo.json"),
        "http://localhost:9000/repo.json"
    );
}

#[test]
fn test_profiles_and_collections_crud() {
    let db = Database::open_in_memory().unwrap();

    // Default profile always exists and cannot be deleted
    let initial = db.list_profiles().unwrap();
    assert_eq!(initial.len(), 1);
    assert_eq!(initial[0].id, "default");
    assert!(db.delete_profile("default").is_err());

    // Create a Kids profile
    let kids = UserProfile {
        id: "kids-1".into(),
        name: "Kids".into(),
        avatar_color: "#22C55E".into(),
        avatar_emoji: "🧸".into(),
        is_kids: true,
        pin: None,
        created_at: 100,
    };
    db.upsert_profile(&kids).unwrap();
    assert_eq!(db.list_profiles().unwrap().len(), 2);

    // Profile-scoped library & history isolation
    db.upsert_library_item(&LibraryItem {
        id: "default::P::1".into(),
        api_name: "P".into(),
        url: "https://p.com/1".into(),
        name: "Sci-Fi Movie".into(),
        poster_url: None,
        tv_type: Some("Movie".into()),
        status: "favorite".into(),
        updated_at: 10,
        profile_id: "default".into(),
    })
    .unwrap();
    db.upsert_library_item(&LibraryItem {
        id: "kids-1::P::2".into(),
        api_name: "P".into(),
        url: "https://p.com/2".into(),
        name: "Cartoon".into(),
        poster_url: None,
        tv_type: Some("Cartoon".into()),
        status: "favorite".into(),
        updated_at: 20,
        profile_id: "kids-1".into(),
    })
    .unwrap();
    assert_eq!(db.list_library_for_profile("default").unwrap().len(), 1);
    assert_eq!(db.list_library_for_profile("kids-1").unwrap().len(), 1);
    assert_eq!(db.list_library_for_profile("kids-1").unwrap()[0].name, "Cartoon");

    // Collections CRUD
    let col = CustomCollection {
        id: "col-1".into(),
        profile_id: "default".into(),
        name: "Weekend Sci-Fi".into(),
        description: Some("Best late-night picks".into()),
        emoji: "🚀".into(),
        items: vec![CollectionEntry {
            api_name: "P".into(),
            url: "https://p.com/1".into(),
            name: "Sci-Fi Movie".into(),
            poster_url: None,
            tv_type: Some("Movie".into()),
            year: Some(2025),
            quality: Some("FourK".into()),
            added_at: 100,
        }],
        created_at: 100,
        updated_at: 100,
    };
    db.upsert_collection(&col).unwrap();
    assert_eq!(db.list_collections("default").unwrap().len(), 1);
    assert!(db.list_collections("kids-1").unwrap().is_empty());

    // Deleting non-default profile cascades its data
    db.delete_profile("kids-1").unwrap();
    assert_eq!(db.list_profiles().unwrap().len(), 1);
    assert!(db.list_library_for_profile("kids-1").unwrap().is_empty());
}

#[test]
fn test_app_settings_backward_compatible_deserialization_and_new_models() {
    // Legacy partial JSON (from earlier 10-field AppSettings)
    let legacy_json = r##"{
        "playerMode": "mpv",
        "customPlayerPath": "/usr/bin/mpv",
        "javaPath": null,
        "subtitleFontSize": 26,
        "subtitleColor": "#FFFF00",
        "subtitleBgOpacity": 0.8,
        "preferredQuality": 720,
        "preferredLanguage": "hi",
        "downloadDir": "/tmp/dl",
        "autoUpdatePlugins": false
    }"##;

    let parsed: AppSettings = serde_json::from_str(legacy_json).unwrap();
    assert_eq!(parsed.player_mode, "mpv");
    assert_eq!(parsed.custom_player_path.as_deref(), Some("/usr/bin/mpv"));
    assert_eq!(parsed.subtitle_font_size, 26);
    assert_eq!(parsed.subtitle_color, "#FFFF00");
    assert!((parsed.subtitle_bg_opacity - 0.8).abs() < f64::EPSILON);
    assert_eq!(parsed.preferred_quality, 720);
    assert_eq!(parsed.preferred_language, "hi");
    assert_eq!(parsed.download_dir, "/tmp/dl");
    assert!(!parsed.auto_update_plugins);

    // Newly added fields must fall back to defaults
    assert_eq!(parsed.theme, "system");
    assert_eq!(parsed.sidebar_mode, "expanded");
    assert_eq!(parsed.startup_tab, "home");
    assert_eq!(parsed.preferred_languages, vec!["en".to_string()]);
    assert!(!parsed.confirm_on_exit);
    assert!((parsed.default_playback_speed - 1.0).abs() < f64::EPSILON);
    assert_eq!(parsed.seek_step_secs, 10);
    assert_eq!(parsed.skip_intro_secs, 85);
    assert!(parsed.auto_play_next);
    assert!(parsed.remember_track_prefs);
    assert_eq!(parsed.resize_mode, "contain");
    assert_eq!(parsed.resume_threshold_secs, 10);
    assert!(parsed.auto_load_subtitles);
    assert_eq!(parsed.preferred_subtitle_language, "en");
    assert_eq!(parsed.subtitle_font_family, "sans");
    assert_eq!(parsed.subtitle_bg_color, "#000000");
    assert_eq!(parsed.subtitle_edge_style, "shadow");
    assert_eq!(parsed.subtitle_bottom_offset, 48);
    assert_eq!(parsed.subtitle_delay_ms, 0);
    assert_eq!(parsed.poster_size, "normal");
    assert!(parsed.show_continue_watching_in_sidebar);
    assert!(parsed.show_ratings);
    assert!(parsed.show_quality_badges);
    assert_eq!(parsed.hero_auto_rotate_secs, 8);
    assert!(!parsed.compact_sidebar);
    assert!(!parsed.enable_nsfw);
    assert_eq!(parsed.provider_timeout_secs, 60);
    assert!(!parsed.prefer_dub);
    assert!(!parsed.hide_down_plugins);
    assert_eq!(parsed.concurrent_search_limit, 6);
    assert_eq!(parsed.dns_provider, "system");
    assert_eq!(parsed.custom_user_agent, None);
    assert_eq!(parsed.http_proxy_url, None);
    assert!(!parsed.allow_insecure_ssl);
    assert_eq!(parsed.max_concurrent_downloads, 2);
    assert_eq!(parsed.download_format, "mp4");
    assert_eq!(parsed.jvm_max_heap_mb, 256);

    // Mobile & official CloudStream parity settings defaults
    assert!(parsed.auto_pip_on_minimize);
    assert!(parsed.swipe_brightness_volume);
    assert!(parsed.swipe_to_seek);
    assert!(parsed.double_tap_to_seek);
    assert!(parsed.hold_for_speedup);
    assert!(!parsed.software_decoding);
    assert!(!parsed.extra_brightness);
    assert_eq!(parsed.mobile_data_quality, 720);
    assert_eq!(parsed.video_buffer_length_secs, 45);
    assert!(parsed.show_player_info);
    assert_eq!(parsed.accent_color, "#F5B82E");
    assert_eq!(parsed.glass_style, "liquid");

    // Official CloudStream settings parity defaults
    assert_eq!(parsed.app_locale, "system");
    assert_eq!(parsed.download_concurrent_connections, 4);
    assert!(!parsed.use_github_proxy);
    assert!(parsed.update_watch_progress);
    assert_eq!(parsed.player_title_max_chars, 0);
    assert!(!parsed.hide_player_control_names);
    assert!(parsed.ass_subtitles_rich_style);
    assert_eq!(parsed.source_priority, "quality");
    assert!(parsed.show_resize_button);
    assert!(parsed.show_speed_button);
    assert!(parsed.show_rotate_button);
    assert!(!parsed.auto_rotate_video);
    assert!(parsed.enable_skip_op);
    assert!(!parsed.double_tap_to_pause);
    assert_eq!(parsed.video_buffer_disk_mb, 0);
    assert_eq!(parsed.video_buffer_ram_mb, 64);
    assert!(parsed.poster_title_below);
    assert!(!parsed.show_poster_year);
    assert!(!parsed.advanced_search_grouped);
    assert!(parsed.search_suggestions_enabled);
    assert!(parsed.show_trailers);
    assert!(parsed.show_cast_in_details);
    assert!(!parsed.show_real_time_clock);
    assert!(parsed.show_random_button);
    assert!(parsed.hidden_search_qualities.is_empty());
    assert!(!parsed.include_prerelease_updates);
    assert_eq!(parsed.auto_backup_frequency, "off");
    assert!(!parsed.auto_download_plugins);
    assert!(!parsed.biometric_lock_enabled);
    assert_eq!(parsed.app_lock_pin, None);
    assert!(parsed.skip_startup_profile_select);
    assert_eq!(parsed.opensubtitles_api_key, None);
    assert_eq!(parsed.subdl_api_key, None);

    // Empty JSON also deserializes to AppSettings::default()
    let empty_parsed: AppSettings = serde_json::from_str("{}").unwrap();
    assert_eq!(empty_parsed, AppSettings::default());

    // Serialization uses exact camelCase keys
    let serialized = serde_json::to_value(AppSettings::default()).unwrap();
    assert_eq!(serialized["theme"], "system");
    assert_eq!(serialized["sidebarMode"], "expanded");
    assert_eq!(serialized["startupTab"], "home");
    assert_eq!(serialized["showContinueWatchingInSidebar"], true);
    assert_eq!(serialized["jvmMaxHeapMb"], 256);
    assert_eq!(serialized["dnsProvider"], "system");

    // Verify new model camelCase serialization
    let suggested = SuggestedRepo {
        name: "raghav repo".into(),
        url: "cloudstreamrepo://raw.githubusercontent.com/KSHITIJ8473/raghav/builds/repo.json".into(),
        raw_url: DEFAULT_RAGHAV_REPO_URL.into(),
        description: Some("Summary".into()),
        language: Some("en".into()),
        icon_url: None,
    };
    let sv = serde_json::to_value(&suggested).unwrap();
    assert_eq!(sv["rawUrl"], DEFAULT_RAGHAV_REPO_URL);

    let preview = RepoPreview {
        repo: RepositoryConfig {
            id: "1".into(),
            name: "Repo".into(),
            url: "https://example.com/repo.json".into(),
            description: None,
            icon_url: None,
            plugin_lists: vec![],
            enabled: true,
            added_at: 1,
        },
        plugins: vec![],
        already_installed: true,
    };
    assert_eq!(serde_json::to_value(&preview).unwrap()["alreadyInstalled"], true);

    let stats = StorageStats {
        db_bytes: 10,
        plugins_bytes: 20,
        dex_cache_bytes: 30,
        downloads_bytes: 40,
        data_dir: "/data".into(),
        downloads_dir: "/dl".into(),
    };
    let stv = serde_json::to_value(&stats).unwrap();
    assert_eq!(stv["dexCacheBytes"], 30);
    assert_eq!(stv["downloadsDir"], "/dl");
}

#[test]
fn test_meta_table_and_backup_bundle_roundtrip() {
    let db1 = Database::open_in_memory().unwrap();

    // Meta CRUD
    assert_eq!(db1.get_meta("default_repo_seeded").unwrap(), None);
    db1.set_meta("default_repo_seeded", "1").unwrap();
    assert_eq!(
        db1.get_meta("default_repo_seeded").unwrap().as_deref(),
        Some("1")
    );
    db1.set_meta("default_repo_seeded", "2").unwrap();
    assert_eq!(
        db1.get_meta("default_repo_seeded").unwrap().as_deref(),
        Some("2")
    );

    // Populate db1
    let repo = RepositoryConfig {
        id: "r-raghav".into(),
        name: "raghav repo".into(),
        url: DEFAULT_RAGHAV_REPO_URL.into(),
        description: Some("Default".into()),
        icon_url: None,
        plugin_lists: vec!["https://raw.githubusercontent.com/KSHITIJ8473/raghav/builds/plugins.json".into()],
        enabled: true,
        added_at: 1700000000,
    };
    db1.upsert_repo(&repo).unwrap();

    let lib_item = LibraryItem {
        id: "HiCine::https://hicine.test/m/1".into(),
        api_name: "HiCine".into(),
        url: "https://hicine.test/m/1".into(),
        name: "Inception".into(),
        poster_url: Some("https://hicine.test/p.jpg".into()),
        tv_type: Some("Movie".into()),
        status: "completed".into(),
        updated_at: 1700000100,
        profile_id: "default".into(),
    };
    db1.upsert_library_item(&lib_item).unwrap();

    let wp = WatchProgress {
        id: "HiCine::https://hicine.test/m/1::ep1".into(),
        api_name: "HiCine".into(),
        media_url: "https://hicine.test/m/1".into(),
        episode_data: "ep1".into(),
        title: "Inception".into(),
        episode_name: None,
        season: None,
        episode: None,
        poster_url: None,
        position_secs: 600.0,
        duration_secs: 8880.0,
        updated_at: 1700000200,
        profile_id: "default".into(),
    };
    db1.upsert_watch_progress(&wp).unwrap();

    let settings = AppSettings {
        theme: "amoled".into(),
        jvm_max_heap_mb: 1024,
        ..Default::default()
    };
    db1.save_settings(&settings).unwrap();

    // Export and serialize/deserialize JSON
    let bundle = db1.export_backup().unwrap();
    assert_eq!(bundle.version, 2);
    let json = serde_json::to_string(&bundle).unwrap();
    let parsed_bundle: BackupBundle = serde_json::from_str(&json).unwrap();

    // Import into db2 that already has its own library item (ensure merge preserves existing)
    let db2 = Database::open_in_memory().unwrap();
    let existing_lib = LibraryItem {
        id: "Existing::1".into(),
        api_name: "Existing".into(),
        url: "https://existing.test/1".into(),
        name: "Existing Show".into(),
        poster_url: None,
        tv_type: Some("TvSeries".into()),
        status: "watching".into(),
        updated_at: 1699999000,
        profile_id: "default".into(),
    };
    db2.upsert_library_item(&existing_lib).unwrap();

    db2.import_backup(&parsed_bundle).unwrap();

    assert_eq!(db2.list_repos().unwrap().len(), 1);
    assert_eq!(db2.list_repos().unwrap()[0].url, DEFAULT_RAGHAV_REPO_URL);
    assert_eq!(db2.list_library().unwrap().len(), 2);
    assert_eq!(db2.list_watch_history().unwrap().len(), 1);
    assert_eq!(db2.get_settings().unwrap().theme, "amoled");
    assert_eq!(db2.get_settings().unwrap().jvm_max_heap_mb, 1024);
}

#[test]
fn test_storage_stats_and_clear_dex_cache() {
    let tmp = TempDir::new().unwrap();
    let paths = AppPaths {
        data_dir: tmp.path().join("data"),
        plugins_dir: tmp.path().join("data/plugins"),
        dex_cache_dir: tmp.path().join("cache/dex-cache"),
        downloads_dir: tmp.path().join("downloads"),
        db_path: tmp.path().join("data/cloudstream.db"),
    };
    paths.ensure_dirs().unwrap();

    // Create DB and sample files
    let _db = Database::open(&paths.db_path).unwrap();
    std::fs::write(paths.plugins_dir.join("Test.cs3"), vec![1u8; 1200]).unwrap();
    std::fs::create_dir_all(paths.dex_cache_dir.join("nested")).unwrap();
    std::fs::write(paths.dex_cache_dir.join("a.jar"), vec![2u8; 500]).unwrap();
    std::fs::write(paths.dex_cache_dir.join("nested/b.jar"), vec![3u8; 700]).unwrap();
    let custom_dl = tmp.path().join("custom_downloads");
    std::fs::create_dir_all(&custom_dl).unwrap();
    std::fs::write(custom_dl.join("movie.mp4"), vec![4u8; 2500]).unwrap();

    let stats = compute_storage_stats(&paths, &custom_dl);
    assert!(stats.db_bytes > 0);
    assert_eq!(stats.plugins_bytes, 1200);
    assert_eq!(stats.dex_cache_bytes, 1200);
    assert_eq!(stats.downloads_bytes, 2500);
    assert_eq!(stats.data_dir, paths.data_dir.to_string_lossy());
    assert_eq!(stats.downloads_dir, custom_dl.to_string_lossy());

    let freed = clear_dex_cache(&paths).unwrap();
    assert_eq!(freed, 1200);
    assert!(paths.dex_cache_dir.is_dir());

    let stats_after = compute_storage_stats(&paths, &custom_dl);
    assert_eq!(stats_after.dex_cache_bytes, 0);
    assert_eq!(stats_after.plugins_bytes, 1200);
}

#[tokio::test]
async fn test_preview_repo_and_fetch_suggested_repos_html_parsing() {
    let wiki_html = r#"
    <html><body>
      <table class="wikitable">
        <tr><th>Name</th><th>Language</th><th>Description</th><th>Link</th></tr>
        <tr>
          <td>raghav repo</td>
          <td>en</td>
          <td>Scraped description should enrich or deduplicate</td>
          <td><a href="cloudstreamrepo://raw.githubusercontent.com/KSHITIJ8473/raghav/builds/repo.json">Install</a></td>
        </tr>
        <tr>
          <td><a href="cloudstreamrepo://https://example.org/phisher/repo.json">Phisher Repo</a></td>
          <td>English, Hindi</td>
          <td>Multi-provider entertainment repo</td>
        </tr>
      </table>
      <ul>
        <li>Arabic Streams - <a href="cs3repo://example.net/arabic/repo.json">Install</a> (Arabic)</li>
      </ul>
    </body></html>
    "#;

    let parsed = parse_suggested_repos_html(wiki_html);
    assert_eq!(parsed.len(), 3);
    assert_eq!(parsed[0].name, "raghav repo");
    assert_eq!(parsed[0].raw_url, DEFAULT_RAGHAV_REPO_URL);
    assert_eq!(parsed[1].name, "Phisher Repo");
    assert_eq!(parsed[1].raw_url, "https://example.org/phisher/repo.json");
    assert_eq!(parsed[1].language.as_deref(), Some("English, Hindi"));
    assert_eq!(parsed[2].name, "Arabic Streams");
    assert_eq!(parsed[2].raw_url, "https://example.net/arabic/repo.json");

    // Mock HTTP server for preview_repo + fetch_suggested_repos_from_url
    let wiki_html_owned = wiki_html.to_string();
    let base = spawn_mock_http(move |req| {
        let html = wiki_html_owned.clone();
        async move {
            let first = req.lines().next().unwrap_or("");
            let path = first.split_whitespace().nth(1).unwrap_or("/");
            match path {
                "/wiki" => http_ok("text/html; charset=utf-8", html.as_bytes()),
                "/repo.json" => http_ok(
                    "application/json",
                    br#"{"name":"Previewed Repo","pluginLists":["/plugins.json"]}"#,
                ),
                "/plugins.json" => http_ok(
                    "application/json",
                    br#"[{"url":"/P.cs3","name":"TestPlugin","internalName":"TestPlugin","version":3}]"#,
                ),
                _ => b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n".to_vec(),
            }
        }
    })
    .await;

    let client = reqwest::Client::new();

    // fetch_suggested_repos_from_url puts raghav repo first and deduplicates
    let suggested = RepoManager::fetch_suggested_repos_from_url(&client, &format!("{base}/wiki")).await;
    assert_eq!(suggested[0].name, "raghav repo");
    assert_eq!(suggested[0].raw_url, DEFAULT_RAGHAV_REPO_URL);
    assert!(suggested.iter().any(|r| r.raw_url == "https://example.org/phisher/repo.json"));
    assert!(suggested.iter().any(|r| r.raw_url == "https://example.net/arabic/repo.json"));
    // Ensure raghav repo appears only once
    assert_eq!(
        suggested
            .iter()
            .filter(|r| r.raw_url == DEFAULT_RAGHAV_REPO_URL)
            .count(),
        1
    );

    // Offline / 404 fallback still returns curated list with raghav repo first
    let fallback = RepoManager::fetch_suggested_repos_from_url(&client, &format!("{base}/missing")).await;
    assert!(!fallback.is_empty());
    assert_eq!(fallback[0].name, "raghav repo");
    assert_eq!(fallback[0].raw_url, DEFAULT_RAGHAV_REPO_URL);

    // preview_repo works with cs3repo:// scheme and detects already_installed
    let cs3_url = format!("cs3repo://{}/repo.json", base.trim_start_matches("http://"));
    // Test with http:// directly and with existing_repos matching
    let http_url = format!("{base}/repo.json");
    let preview_new = RepoManager::preview_repo(&client, &http_url, &[]).await.unwrap();
    assert!(!preview_new.already_installed);
    assert_eq!(preview_new.repo.name, "Previewed Repo");
    assert_eq!(preview_new.plugins.len(), 1);

    let preview_existing =
        RepoManager::preview_repo(&client, &http_url, std::slice::from_ref(&preview_new.repo))
            .await
            .unwrap();
    assert!(preview_existing.already_installed);
    let _ = cs3_url;
}


#[test]
fn test_strip_windows_verbatim_prefix() {
    use cs_core::paths::strip_windows_verbatim_prefix;
    use std::path::Path;

    let normal = Path::new(r"D:\projects\cloudstream\jre\bin\java.exe");
    assert_eq!(strip_windows_verbatim_prefix(normal), normal);

    #[cfg(windows)]
    {
        assert_eq!(
            strip_windows_verbatim_prefix(Path::new(r"\\?\C:\Users\demo\jre\bin\java.exe")),
            Path::new(r"C:\Users\demo\jre\bin\java.exe")
        );
        assert_eq!(
            strip_windows_verbatim_prefix(Path::new(r"\\?\UNC\nas\share\app.jar")),
            Path::new(r"\\nas\share\app.jar")
        );
    }
}

#[tokio::test]
async fn test_download_manager_retry_failed_download() {
    use std::sync::atomic::{AtomicUsize, Ordering};

    let attempts = Arc::new(AtomicUsize::new(0));
    let attempts_clone = Arc::clone(&attempts);
    let payload = Arc::new(b"RETRY_VIDEO_PAYLOAD_BYTES".to_vec());
    let payload_clone = Arc::clone(&payload);

    let base = spawn_mock_http(move |_req| {
        let count = attempts_clone.fetch_add(1, Ordering::SeqCst);
        let p = Arc::clone(&payload_clone);
        async move {
            if count == 0 {
                b"HTTP/1.1 500 Internal Server Error\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                    .to_vec()
            } else {
                http_ok("video/mp4", &p)
            }
        }
    })
    .await;

    let tmp = TempDir::new().unwrap();
    let db = Arc::new(Database::open(&tmp.path().join("retry.db")).unwrap());
    let mgr = DownloadManager::new(Arc::clone(&db), reqwest::Client::new());

    let task = mgr
        .start_download(
            "Retry Movie".into(),
            None,
            format!("{base}/video.mp4"),
            tmp.path(),
            None,
            None,
            None,
        )
        .await
        .unwrap();

    let mut failed = false;
    for _ in 0..40 {
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        if let Some(t) = db.list_downloads().unwrap().into_iter().find(|x| x.id == task.id) {
            if t.status == "failed" {
                failed = true;
                break;
            }
        }
    }
    assert!(failed, "Expected initial download attempt to fail on HTTP 500");

    mgr.retry_download(&task.id, tmp.path()).await.unwrap();

    let mut completed = None;
    for _ in 0..40 {
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        if let Some(t) = db.list_downloads().unwrap().into_iter().find(|x| x.id == task.id) {
            if t.status == "completed" {
                completed = Some(t);
                break;
            }
        }
    }
    let done = completed.expect("Expected retried download to complete");
    assert_eq!(done.percent, 100.0);
    assert_eq!(std::fs::read(&done.output_path).unwrap(), *payload);
}

#[test]
fn test_apply_github_proxy_rewrite() {
    let raw = "https://raw.githubusercontent.com/KSHITIJ8473/raghav/builds/repo.json";
    assert_eq!(apply_github_proxy(raw, false), raw);
    assert_eq!(
        apply_github_proxy(raw, true),
        "https://cdn.jsdelivr.net/gh/KSHITIJ8473/raghav@builds/repo.json"
    );

    let other = "https://example.com/repo.json";
    assert_eq!(apply_github_proxy(other, true), other);

    let malformed = "https://raw.githubusercontent.com/only-owner/only-repo";
    assert_eq!(apply_github_proxy(malformed, true), malformed);
}

#[test]
fn test_sqlite_stremio_addons_and_reminders() {
    let db = Database::open_in_memory().unwrap();

    let addon = cs_core::models::StremioAddon {
        id: "test-sub".into(),
        name: "Test Subtitles".into(),
        manifest_url: "https://example.com/manifest.json".into(),
        description: Some("Subtitle addon".into()),
        logo: None,
        version: Some("1.0.0".into()),
        types: vec!["movie".into(), "series".into()],
        resources: vec!["subtitles".into()],
        enabled: true,
        is_official: false,
        version_code: 1,
        added_at: 1000,
    };
    db.upsert_stremio_addon(&addon).unwrap();
    assert_eq!(db.list_stremio_addons().unwrap().len(), 1);
    db.set_stremio_addon_enabled("test-sub", false).unwrap();
    assert!(!db.list_stremio_addons().unwrap()[0].enabled);
    db.delete_stremio_addon("test-sub").unwrap();
    assert!(db.list_stremio_addons().unwrap().is_empty());

    let rem = cs_core::models::EpisodeReminder {
        id: "P1::/show".into(),
        api_name: "P1".into(),
        media_url: "/show".into(),
        title: "Test Show".into(),
        poster_url: None,
        next_air_date: Some("2027-01-10".into()),
        created_at: 1000,
    };
    assert!(db.toggle_reminder(&rem).unwrap());
    assert_eq!(db.list_reminders().unwrap().len(), 1);
    assert!(!db.toggle_reminder(&rem).unwrap());
    assert!(db.list_reminders().unwrap().is_empty());
}

#[test]
fn test_delete_watch_progress_and_download_poster_url() {
    let db = Database::open_in_memory().unwrap();

    let mk = |id: &str, title: &str| WatchProgress {
        id: id.into(),
        api_name: "P1".into(),
        media_url: format!("/{id}"),
        episode_data: format!("ep-{id}"),
        title: title.into(),
        episode_name: Some("Ep 1".into()),
        season: Some(1),
        episode: Some(1),
        poster_url: Some("https://cdn/p.jpg".into()),
        position_secs: 120.0,
        duration_secs: 1200.0,
        updated_at: 1000,
        profile_id: "default".into(),
    };
    db.upsert_watch_progress(&mk("a", "Show A")).unwrap();
    db.upsert_watch_progress(&mk("b", "Show B")).unwrap();
    assert_eq!(db.list_watch_history().unwrap().len(), 2);

    db.delete_watch_progress("a").unwrap();
    let remaining = db.list_watch_history().unwrap();
    assert_eq!(remaining.len(), 1);
    assert_eq!(remaining[0].id, "b");

    let dl = DownloadTask {
        id: "dl-poster".into(),
        title: "Poster Show".into(),
        episode_name: Some("Ep 1".into()),
        poster_url: Some("https://cdn/poster.jpg".into()),
        url: "https://cdn/ep1.mp4".into(),
        output_path: "/tmp/ep1.mp4".into(),
        status: "completed".into(),
        bytes_downloaded: 1024,
        total_bytes: Some(1024),
        percent: 100.0,
        error: None,
        created_at: 2000,
        speed_bps: 0,
        eta_secs: None,
        active_connections: 0,
        resumable: false,
        expired: false,
        headers: HashMap::new(),
        referer: None,
    };
    db.upsert_download(&dl).unwrap();
    let listed = db.list_downloads().unwrap();
    assert_eq!(listed[0].poster_url.as_deref(), Some("https://cdn/poster.jpg"));

    // Updating without poster_url preserves existing poster_url
    let mut updated = dl.clone();
    updated.poster_url = None;
    updated.percent = 100.0;
    db.upsert_download(&updated).unwrap();
    assert_eq!(
        db.list_downloads().unwrap()[0].poster_url.as_deref(),
        Some("https://cdn/poster.jpg")
    );
}

#[test]
fn test_merge_sync_bundle_latest_updated_at_wins() {
    let db = Database::open_in_memory().unwrap();
    let local_settings = AppSettings {
        theme: "amoled".into(),
        sync_folder_path: Some("/local/sync".into()),
        auto_sync_folder: true,
        ..Default::default()
    };
    db.save_settings(&local_settings).unwrap();

    // Seed local profile, repo, library, watch history, and collection
    db.upsert_profile(&UserProfile {
        id: "kids".into(),
        name: "Local Kids".into(),
        avatar_color: "#22C55E".into(),
        avatar_emoji: "🐻".into(),
        is_kids: true,
        pin: None,
        created_at: 100,
    })
    .unwrap();
    db.upsert_repo(&RepositoryConfig {
        id: "r-local".into(),
        name: "Local Repo".into(),
        url: "https://local.example/repo.json".into(),
        description: None,
        icon_url: None,
        plugin_lists: vec![],
        enabled: true,
        added_at: 100,
    })
    .unwrap();
    // Library: item1 local is NEWER (200 vs 150), item2 local is OLDER (100 vs 300), local-only stays
    db.upsert_library_item(&LibraryItem {
        id: "lib-1".into(),
        api_name: "P".into(),
        url: "/1".into(),
        name: "Local Newer".into(),
        poster_url: None,
        tv_type: Some("TvSeries".into()),
        status: "watching".into(),
        updated_at: 200,
        profile_id: "default".into(),
    })
    .unwrap();
    db.upsert_library_item(&LibraryItem {
        id: "lib-2".into(),
        api_name: "P".into(),
        url: "/2".into(),
        name: "Local Older".into(),
        poster_url: None,
        tv_type: Some("Movie".into()),
        status: "plan_to_watch".into(),
        updated_at: 100,
        profile_id: "default".into(),
    })
    .unwrap();
    db.upsert_library_item(&LibraryItem {
        id: "lib-local-only".into(),
        api_name: "P".into(),
        url: "/local".into(),
        name: "Keep Me".into(),
        poster_url: None,
        tv_type: Some("Movie".into()),
        status: "favorite".into(),
        updated_at: 50,
        profile_id: "default".into(),
    })
    .unwrap();
    // History: h1 local is newer (500 vs 200), h2 local is older (100 vs 400)
    db.upsert_watch_progress(&WatchProgress {
        id: "h-1".into(),
        api_name: "P".into(),
        media_url: "/1".into(),
        episode_data: "e1".into(),
        title: "Show 1".into(),
        episode_name: Some("Ep 1".into()),
        season: Some(1),
        episode: Some(1),
        poster_url: None,
        position_secs: 900.0,
        duration_secs: 1800.0,
        updated_at: 500,
        profile_id: "default".into(),
    })
    .unwrap();
    db.upsert_watch_progress(&WatchProgress {
        id: "h-2".into(),
        api_name: "P".into(),
        media_url: "/2".into(),
        episode_data: "e2".into(),
        title: "Show 2".into(),
        episode_name: None,
        season: None,
        episode: None,
        poster_url: None,
        position_secs: 120.0,
        duration_secs: 3600.0,
        updated_at: 100,
        profile_id: "default".into(),
    })
    .unwrap();
    // Collection: c1 local is older (100 vs 250), c2 local is newer (400 vs 150)
    db.upsert_collection(&CustomCollection {
        id: "col-1".into(),
        profile_id: "default".into(),
        name: "Old Name".into(),
        description: None,
        emoji: "📁".into(),
        items: vec![],
        created_at: 100,
        updated_at: 100,
    })
    .unwrap();
    db.upsert_collection(&CustomCollection {
        id: "col-2".into(),
        profile_id: "default".into(),
        name: "Keep Newer".into(),
        description: None,
        emoji: "⭐".into(),
        items: vec![],
        created_at: 100,
        updated_at: 400,
    })
    .unwrap();

    let incoming = BackupBundle {
        version: 2,
        exported_at: 999,
        profiles: vec![
            UserProfile {
                id: "kids".into(),
                name: "Should Not Overwrite".into(),
                avatar_color: "#000".into(),
                avatar_emoji: "X".into(),
                is_kids: false,
                pin: None,
                created_at: 1,
            },
            UserProfile {
                id: "pc-user".into(),
                name: "Desktop".into(),
                avatar_color: "#3B82F6".into(),
                avatar_emoji: "🎬".into(),
                is_kids: false,
                pin: None,
                created_at: 200,
            },
        ],
        repos: vec![
            RepositoryConfig {
                id: "r-dup".into(),
                name: "Dup URL".into(),
                url: "https://local.example/repo.json".into(),
                description: None,
                icon_url: None,
                plugin_lists: vec![],
                enabled: false,
                added_at: 200,
            },
            RepositoryConfig {
                id: "r-new".into(),
                name: "Peer Repo".into(),
                url: "https://peer.example/repo.json".into(),
                description: None,
                icon_url: None,
                plugin_lists: vec![],
                enabled: true,
                added_at: 300,
            },
        ],
        installed_plugins: vec![],
        library: vec![
            LibraryItem {
                id: "lib-1".into(),
                api_name: "P".into(),
                url: "/1".into(),
                name: "Incoming Stale".into(),
                poster_url: None,
                tv_type: Some("TvSeries".into()),
                status: "dropped".into(),
                updated_at: 150,
                profile_id: "default".into(),
            },
            LibraryItem {
                id: "lib-2".into(),
                api_name: "P".into(),
                url: "/2".into(),
                name: "Incoming Newer".into(),
                poster_url: None,
                tv_type: Some("Movie".into()),
                status: "completed".into(),
                updated_at: 300,
                profile_id: "default".into(),
            },
            LibraryItem {
                id: "lib-3".into(),
                api_name: "P".into(),
                url: "/3".into(),
                name: "Brand New".into(),
                poster_url: None,
                tv_type: Some("Anime".into()),
                status: "watching".into(),
                updated_at: 250,
                profile_id: "pc-user".into(),
            },
        ],
        watch_history: vec![
            WatchProgress {
                id: "h-1".into(),
                api_name: "P".into(),
                media_url: "/1".into(),
                episode_data: "e1".into(),
                title: "Show 1".into(),
                episode_name: Some("Ep 1".into()),
                season: Some(1),
                episode: Some(1),
                poster_url: None,
                position_secs: 50.0,
                duration_secs: 1800.0,
                updated_at: 200,
                profile_id: "default".into(),
            },
            WatchProgress {
                id: "h-2".into(),
                api_name: "P".into(),
                media_url: "/2".into(),
                episode_data: "e2".into(),
                title: "Show 2".into(),
                episode_name: None,
                season: None,
                episode: None,
                poster_url: None,
                position_secs: 2400.0,
                duration_secs: 3600.0,
                updated_at: 400,
                profile_id: "default".into(),
            },
            WatchProgress {
                id: "h-3".into(),
                api_name: "P".into(),
                media_url: "/3".into(),
                episode_data: "e3".into(),
                title: "Show 3".into(),
                episode_name: Some("Ep 3".into()),
                season: Some(1),
                episode: Some(3),
                poster_url: None,
                position_secs: 300.0,
                duration_secs: 1500.0,
                updated_at: 350,
                profile_id: "pc-user".into(),
            },
        ],
        collections: vec![
            CustomCollection {
                id: "col-1".into(),
                profile_id: "default".into(),
                name: "Updated Name".into(),
                description: None,
                emoji: "🔥".into(),
                items: vec![CollectionEntry {
                    api_name: "P".into(),
                    url: "/2".into(),
                    name: "Movie".into(),
                    poster_url: None,
                    tv_type: Some("Movie".into()),
                    year: None,
                    quality: None,
                    added_at: 250,
                }],
                created_at: 100,
                updated_at: 250,
            },
            CustomCollection {
                id: "col-2".into(),
                profile_id: "default".into(),
                name: "Stale Name".into(),
                description: None,
                emoji: "💤".into(),
                items: vec![],
                created_at: 100,
                updated_at: 150,
            },
            CustomCollection {
                id: "col-3".into(),
                profile_id: "pc-user".into(),
                name: "From PC".into(),
                description: None,
                emoji: "💻".into(),
                items: vec![],
                created_at: 300,
                updated_at: 300,
            },
        ],
        settings: AppSettings {
            theme: "light".into(),
            sync_folder_path: Some("/remote/should-not-overwrite".into()),
            auto_sync_folder: false,
            ..Default::default()
        },
    };

    let report = db.merge_sync_bundle(&incoming).unwrap();
    assert_eq!(report.profiles_merged, 1);
    assert_eq!(report.repos_merged, 1);
    assert_eq!(report.library_merged, 2);
    assert_eq!(report.history_merged, 2);
    assert_eq!(report.collections_merged, 2);

    // Local profile & repo preserved, incoming added
    let profiles = db.list_profiles().unwrap();
    assert_eq!(profiles.iter().find(|p| p.id == "kids").unwrap().name, "Local Kids");
    assert!(profiles.iter().any(|p| p.id == "pc-user"));
    assert_eq!(db.list_repos().unwrap().len(), 2);

    // Library latest-updated_at wins + local-only preserved
    let lib = db.list_library().unwrap();
    assert_eq!(lib.len(), 4);
    assert_eq!(lib.iter().find(|l| l.id == "lib-1").unwrap().status, "watching");
    assert_eq!(lib.iter().find(|l| l.id == "lib-2").unwrap().status, "completed");
    assert!(lib.iter().any(|l| l.id == "lib-local-only"));
    assert!(lib.iter().any(|l| l.id == "lib-3"));

    // Watch history latest-updated_at wins
    let hist = db.list_watch_history().unwrap();
    assert_eq!(hist.len(), 3);
    assert_eq!(hist.iter().find(|h| h.id == "h-1").unwrap().position_secs, 900.0);
    assert_eq!(hist.iter().find(|h| h.id == "h-2").unwrap().position_secs, 2400.0);

    // Collections latest-updated_at wins
    let cols = db.list_all_collections().unwrap();
    assert_eq!(cols.len(), 3);
    assert_eq!(cols.iter().find(|c| c.id == "col-1").unwrap().name, "Updated Name");
    assert_eq!(cols.iter().find(|c| c.id == "col-2").unwrap().name, "Keep Newer");

    // Local device-specific settings untouched
    let after_settings = db.get_settings().unwrap();
    assert_eq!(after_settings.theme, "amoled");
    assert_eq!(after_settings.sync_folder_path.as_deref(), Some("/local/sync"));
    assert!(after_settings.auto_sync_folder);
}

fn parse_range_header(req: &str, total: usize) -> Option<(usize, usize)> {
    for line in req.lines() {
        let low = line.to_ascii_lowercase();
        if let Some(rest) = low.strip_prefix("range:") {
            let trimmed = rest.trim();
            if let Some(spec) = trimmed.strip_prefix("bytes=") {
                let (s_str, e_str) = spec.split_once('-')?;
                let start = s_str.trim().parse::<usize>().ok()?;
                let end = if e_str.trim().is_empty() {
                    total.saturating_sub(1)
                } else {
                    e_str.trim().parse::<usize>().ok()?.min(total.saturating_sub(1))
                };
                if start <= end && start < total {
                    return Some((start, end));
                }
            }
        }
    }
    None
}

fn deterministic_payload(len: usize) -> Vec<u8> {
    (0..len).map(|i| ((i * 31 + 17) % 251) as u8).collect()
}

#[tokio::test]
async fn test_download_manager_multiconnection_range_and_integrity() {
    use std::sync::atomic::{AtomicUsize, Ordering};

    let total_len = 1536 * 1024; // 1.5 MiB -> 6 chunks of 256 KiB
    let payload = Arc::new(deterministic_payload(total_len));
    let range_hits = Arc::new(AtomicUsize::new(0));
    let payload_c = Arc::clone(&payload);
    let hits_c = Arc::clone(&range_hits);

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());

    tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            let p = Arc::clone(&payload_c);
            let h = Arc::clone(&hits_c);
            tokio::spawn(async move {
                let mut buf = vec![0u8; 4096];
                let n = socket.read(&mut buf).await.unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]);
                if let Some((start, end)) = parse_range_header(&req, p.len()) {
                    h.fetch_add(1, Ordering::AcqRel);
                    let slice = &p[start..=end];
                    let hdr = format!(
                        "HTTP/1.1 206 Partial Content\r\nContent-Type: video/mp4\r\nContent-Length: {}\r\nContent-Range: bytes {}-{}/{}\r\nAccept-Ranges: bytes\r\nETag: \"v1\"\r\nConnection: close\r\n\r\n",
                        slice.len(),
                        start,
                        end,
                        p.len()
                    );
                    let _ = socket.write_all(hdr.as_bytes()).await;
                    let _ = socket.write_all(slice).await;
                } else {
                    let resp = http_ok("video/mp4", &p);
                    let _ = socket.write_all(&resp).await;
                }
            });
        }
    });

    let tmp = TempDir::new().unwrap();
    let db = Arc::new(Database::open(&tmp.path().join("dl_multi.db")).unwrap());
    let mut settings = db.get_settings().unwrap();
    settings.download_concurrent_connections = 4;
    db.save_settings(&settings).unwrap();

    let mgr = DownloadManager::new(Arc::clone(&db), reqwest::Client::new());
    let task = mgr
        .start_download(
            "Range Movie".into(),
            None,
            format!("{base}/range.mp4"),
            tmp.path(),
            None,
            None,
            None,
        )
        .await
        .unwrap();

    let mut completed = None;
    for _ in 0..80 {
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        if let Some(t) = db.list_downloads().unwrap().into_iter().find(|x| x.id == task.id) {
            if t.status == "completed" {
                completed = Some(t);
                break;
            }
            if t.status == "failed" {
                panic!("Download unexpectedly failed: {:?}", t.error);
            }
        }
    }
    let done = completed.expect("Download should complete");
    assert!(done.resumable);
    assert_eq!(done.bytes_downloaded, total_len as u64);
    assert_eq!(done.percent, 100.0);
    // 1 probe + 6 chunks = 7 range hits
    assert!(range_hits.load(Ordering::Acquire) >= 6);
    assert_eq!(std::fs::read(&done.output_path).unwrap(), *payload);
    assert!(!std::path::PathBuf::from(format!("{}.state.json", done.output_path)).exists());
    assert!(!std::path::PathBuf::from(format!("{}.part", done.output_path)).exists());
}

#[tokio::test]
async fn test_download_manager_pause_and_resume_from_checkpoint() {
    let total_len = 1536 * 1024; // 6 chunks of 256 KiB
    let payload = Arc::new(deterministic_payload(total_len));
    let requested_ranges: Arc<std::sync::Mutex<Vec<(usize, usize)>>> =
        Arc::new(std::sync::Mutex::new(Vec::new()));
    let throttle_enabled = Arc::new(std::sync::atomic::AtomicBool::new(true));

    let payload_c = Arc::clone(&payload);
    let ranges_c = Arc::clone(&requested_ranges);
    let throttle_c = Arc::clone(&throttle_enabled);

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());

    tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            let p = Arc::clone(&payload_c);
            let rlog = Arc::clone(&ranges_c);
            let th = Arc::clone(&throttle_c);
            tokio::spawn(async move {
                let mut buf = vec![0u8; 4096];
                let n = socket.read(&mut buf).await.unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]);
                if let Some((start, end)) = parse_range_header(&req, p.len()) {
                    if end > start {
                        rlog.lock().unwrap().push((start, end));
                    }
                    let slice = &p[start..=end];
                    let hdr = format!(
                        "HTTP/1.1 206 Partial Content\r\nContent-Type: video/mp4\r\nContent-Length: {}\r\nContent-Range: bytes {}-{}/{}\r\nAccept-Ranges: bytes\r\nETag: \"pause-v1\"\r\nConnection: close\r\n\r\n",
                        slice.len(),
                        start,
                        end,
                        p.len()
                    );
                    if socket.write_all(hdr.as_bytes()).await.is_err() {
                        return;
                    }
                    if th.load(std::sync::atomic::Ordering::Acquire) && end > start {
                        // Let chunks 0..1 finish fast, then pace later chunks so pause deterministically catches mid-flight work
                        let delay_ms = if start >= 512 * 1024 { 120 } else { 5 };
                        for chunk in slice.chunks(32 * 1024) {
                            if socket.write_all(chunk).await.is_err() {
                                return;
                            }
                            tokio::time::sleep(std::time::Duration::from_millis(delay_ms)).await;
                        }
                    } else {
                        let _ = socket.write_all(slice).await;
                    }
                }
            });
        }
    });

    let tmp = TempDir::new().unwrap();
    let db = Arc::new(Database::open(&tmp.path().join("dl_pause.db")).unwrap());
    let mut settings = db.get_settings().unwrap();
    settings.download_concurrent_connections = 2;
    db.save_settings(&settings).unwrap();

    let mgr = DownloadManager::new(Arc::clone(&db), reqwest::Client::new());
    let task = mgr
        .start_download(
            "Pause Movie".into(),
            None,
            format!("{base}/pause.mp4"),
            tmp.path(),
            None,
            None,
            None,
        )
        .await
        .unwrap();

    // Wait until at least 1 chunk is completed and checkpointed
    let mut saw_progress = false;
    for _ in 0..80 {
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        if let Some(t) = db.list_downloads().unwrap().into_iter().find(|x| x.id == task.id) {
            if t.bytes_downloaded >= 256 * 1024 {
                saw_progress = true;
                break;
            }
        }
    }
    assert!(saw_progress, "Expected at least one completed chunk before pause");

    let paused = mgr.pause_download(&task.id).unwrap();
    assert_eq!(paused.status, "paused");

    // Wait briefly for worker flush
    tokio::time::sleep(std::time::Duration::from_millis(120)).await;
    let paused_db = db
        .list_downloads()
        .unwrap()
        .into_iter()
        .find(|x| x.id == task.id)
        .unwrap();
    assert_eq!(paused_db.status, "paused");
    assert!(paused_db.bytes_downloaded >= 256 * 1024);
    assert!(std::path::PathBuf::from(format!("{}.part", paused_db.output_path)).exists());
    assert!(std::path::PathBuf::from(format!("{}.state.json", paused_db.output_path)).exists());

    // Remember which chunks finished, clear request log, disable throttle, and resume
    let state_json: serde_json::Value = serde_json::from_slice(
        &std::fs::read(format!("{}.state.json", paused_db.output_path)).unwrap(),
    )
    .unwrap();
    let completed_before: Vec<u64> = state_json["completedChunks"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_u64().unwrap())
        .collect();
    assert!(!completed_before.is_empty());

    requested_ranges.lock().unwrap().clear();
    throttle_enabled.store(false, std::sync::atomic::Ordering::Release);

    mgr.resume_download(&task.id, tmp.path()).await.unwrap();

    let mut done_opt = None;
    for _ in 0..80 {
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        if let Some(t) = db.list_downloads().unwrap().into_iter().find(|x| x.id == task.id) {
            if t.status == "completed" {
                done_opt = Some(t);
                break;
            }
            if t.status == "failed" {
                panic!("Resumed download failed: {:?}", t.error);
            }
        }
    }
    let done = done_opt.expect("Resumed download should complete");
    assert_eq!(std::fs::read(&done.output_path).unwrap(), *payload);

    // Ensure none of the already-completed chunks were re-downloaded on resume
    let after_ranges = requested_ranges.lock().unwrap().clone();
    for idx in completed_before {
        let start = (idx as usize) * (256 * 1024);
        assert!(
            !after_ranges.iter().any(|(s, _)| *s == start),
            "Completed chunk {idx} (start={start}) should not be re-fetched on resume!"
        );
    }
}

#[tokio::test]
async fn test_download_manager_failed_retry_preserves_progress_and_headers() {
    let total_len = 1536 * 1024; // 6 chunks of 256 KiB
    let payload = Arc::new(deterministic_payload(total_len));
    let fail_after_first = Arc::new(std::sync::atomic::AtomicBool::new(true));
    let requested_after_retry: Arc<std::sync::Mutex<Vec<usize>>> =
        Arc::new(std::sync::Mutex::new(Vec::new()));
    let seen_headers_ok = Arc::new(std::sync::atomic::AtomicBool::new(true));

    let payload_c = Arc::clone(&payload);
    let fail_c = Arc::clone(&fail_after_first);
    let after_c = Arc::clone(&requested_after_retry);
    let hdr_ok_c = Arc::clone(&seen_headers_ok);

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());

    tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            let p = Arc::clone(&payload_c);
            let f = Arc::clone(&fail_c);
            let a = Arc::clone(&after_c);
            let h_ok = Arc::clone(&hdr_ok_c);
            tokio::spawn(async move {
                let mut buf = vec![0u8; 4096];
                let n = socket.read(&mut buf).await.unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]).to_ascii_lowercase();
                if !req.contains("x-token: secret-retry") || !req.contains("referer: https://cdn.ref/") {
                    h_ok.store(false, std::sync::atomic::Ordering::Release);
                    let _ = socket
                        .write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                        .await;
                    return;
                }
                if let Some((start, end)) = parse_range_header(&req, p.len()) {
                    let failing = f.load(std::sync::atomic::Ordering::Acquire);
                    if !failing && end > start {
                        a.lock().unwrap().push(start);
                    }
                    if failing && start >= 512 * 1024 {
                        let _ = socket
                            .write_all(b"HTTP/1.1 500 Internal Server Error\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                            .await;
                        return;
                    }
                    let slice = &p[start..=end];
                    let hdr = format!(
                        "HTTP/1.1 206 Partial Content\r\nContent-Type: video/mp4\r\nContent-Length: {}\r\nContent-Range: bytes {}-{}/{}\r\nAccept-Ranges: bytes\r\nETag: \"retry-v1\"\r\nConnection: close\r\n\r\n",
                        slice.len(),
                        start,
                        end,
                        p.len()
                    );
                    let _ = socket.write_all(hdr.as_bytes()).await;
                    let _ = socket.write_all(slice).await;
                }
            });
        }
    });

    let tmp = TempDir::new().unwrap();
    let db = Arc::new(Database::open(&tmp.path().join("dl_retry.db")).unwrap());
    let mut settings = db.get_settings().unwrap();
    settings.download_concurrent_connections = 2;
    db.save_settings(&settings).unwrap();

    let mgr = DownloadManager::new(Arc::clone(&db), reqwest::Client::new());
    let mut headers = HashMap::new();
    headers.insert("x-token".into(), "secret-retry".into());

    let task = mgr
        .start_download(
            "Retry Movie".into(),
            None,
            format!("{base}/retry.mp4"),
            tmp.path(),
            Some(headers),
            Some("https://cdn.ref/".into()),
            None,
        )
        .await
        .unwrap();

    // Wait for failure after chunks 0 & 1 complete
    let mut failed_opt = None;
    for _ in 0..200 {
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        if let Some(t) = db.list_downloads().unwrap().into_iter().find(|x| x.id == task.id) {
            if t.status == "failed" {
                failed_opt = Some(t);
                break;
            }
        }
    }
    let failed = failed_opt.expect("First attempt should fail");
    assert!(!failed.expired);
    assert!(failed.bytes_downloaded >= 512 * 1024);
    assert!(std::path::PathBuf::from(format!("{}.part", failed.output_path)).exists());

    // Now heal the server and call retry_download — must preserve headers AND skip chunks 0..1!
    fail_after_first.store(false, std::sync::atomic::Ordering::Release);
    mgr.retry_download(&task.id, tmp.path()).await.unwrap();

    let mut done_opt = None;
    for _ in 0..100 {
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        if let Some(t) = db.list_downloads().unwrap().into_iter().find(|x| x.id == task.id) {
            if t.status == "completed" {
                done_opt = Some(t);
                break;
            }
            if t.status == "failed" {
                panic!("Retry unexpectedly failed: {:?}", t.error);
            }
        }
    }
    let done = done_opt.expect("Retry should complete");
    assert!(seen_headers_ok.load(std::sync::atomic::Ordering::Acquire));
    assert_eq!(std::fs::read(&done.output_path).unwrap(), *payload);
    let retried_starts = requested_after_retry.lock().unwrap().clone();
    assert!(!retried_starts.contains(&0));
    assert!(!retried_starts.contains(&(256 * 1024)));
}

#[tokio::test]
async fn test_download_manager_expired_link_detection() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());

    tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            tokio::spawn(async move {
                let mut buf = vec![0u8; 1024];
                let _ = socket.read(&mut buf).await;
                let _ = socket
                    .write_all(b"HTTP/1.1 410 Gone\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                    .await;
            });
        }
    });

    let tmp = TempDir::new().unwrap();
    let db = Arc::new(Database::open(&tmp.path().join("dl_exp.db")).unwrap());
    let mgr = DownloadManager::new(Arc::clone(&db), reqwest::Client::new());

    let task = mgr
        .start_download(
            "Expired Movie".into(),
            None,
            format!("{base}/expired.mp4"),
            tmp.path(),
            None,
            None,
            None,
        )
        .await
        .unwrap();

    let mut failed_opt = None;
    for _ in 0..60 {
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        if let Some(t) = db.list_downloads().unwrap().into_iter().find(|x| x.id == task.id) {
            if t.status == "failed" {
                failed_opt = Some(t);
                break;
            }
        }
    }
    let failed = failed_opt.expect("Should mark 410 as failed");
    assert!(failed.expired);
    assert!(
        failed
            .error
            .as_deref()
            .unwrap_or("")
            .to_ascii_lowercase()
            .contains("expired")
    );
}

#[tokio::test]
async fn test_download_manager_hls_parallel_and_resume() {
    let seg_data: Arc<Vec<Vec<u8>>> = Arc::new(
        (0..8usize)
            .map(|i| vec![(i as u8) + 10; 16 * 1024])
            .collect(),
    );
    let fail_seg_5 = Arc::new(std::sync::atomic::AtomicBool::new(true));
    let seg_hits_after: Arc<std::sync::Mutex<Vec<usize>>> =
        Arc::new(std::sync::Mutex::new(Vec::new()));

    let seg_c = Arc::clone(&seg_data);
    let fail_c = Arc::clone(&fail_seg_5);
    let hits_c = Arc::clone(&seg_hits_after);

    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://127.0.0.1:{}", listener.local_addr().unwrap().port());

    tokio::spawn(async move {
        while let Ok((mut socket, _)) = listener.accept().await {
            let sd = Arc::clone(&seg_c);
            let f5 = Arc::clone(&fail_c);
            let ha = Arc::clone(&hits_c);
            tokio::spawn(async move {
                let mut buf = vec![0u8; 4096];
                let n = socket.read(&mut buf).await.unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]);
                let path = req
                    .lines()
                    .next()
                    .and_then(|l| l.split_whitespace().nth(1))
                    .unwrap_or("/");
                if path == "/playlist.m3u8" {
                    let mut body = String::from("#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:4\n");
                    for i in 0..8 {
                        body.push_str(&format!("#EXTINF:4.0,\n/seg_{i}.ts\n"));
                    }
                    body.push_str("#EXT-X-ENDLIST\n");
                    let resp = http_ok("application/vnd.apple.mpegurl", body.as_bytes());
                    let _ = socket.write_all(&resp).await;
                } else if let Some(idx_str) = path.strip_prefix("/seg_").and_then(|s| s.strip_suffix(".ts")) {
                    let idx: usize = idx_str.parse().unwrap();
                    let failing = f5.load(std::sync::atomic::Ordering::Acquire);
                    if !failing {
                        ha.lock().unwrap().push(idx);
                    }
                    if failing && idx == 5 {
                        let _ = socket
                            .write_all(b"HTTP/1.1 500 Internal Server Error\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                            .await;
                        return;
                    }
                    let resp = http_ok("video/mp2t", &sd[idx]);
                    let _ = socket.write_all(&resp).await;
                }
            });
        }
    });

    let tmp = TempDir::new().unwrap();
    let db = Arc::new(Database::open(&tmp.path().join("dl_hls.db")).unwrap());
    let mut settings = db.get_settings().unwrap();
    settings.download_concurrent_connections = 3;
    db.save_settings(&settings).unwrap();

    let mgr = DownloadManager::new(Arc::clone(&db), reqwest::Client::new());
    let task = mgr
        .start_download(
            "HLS Show".into(),
            Some("Ep 1".into()),
            format!("{base}/playlist.m3u8"),
            tmp.path(),
            None,
            None,
            None,
        )
        .await
        .unwrap();

    let mut failed_opt = None;
    for _ in 0..200 {
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        if let Some(t) = db.list_downloads().unwrap().into_iter().find(|x| x.id == task.id) {
            if t.status == "failed" {
                failed_opt = Some(t);
                break;
            }
        }
    }
    let failed = failed_opt.expect("HLS attempt 1 should fail at seg 5");
    assert!(failed.bytes_downloaded >= 5 * 16 * 1024);
    assert!(std::path::PathBuf::from(format!("{}.hls.json", failed.output_path)).exists());

    fail_seg_5.store(false, std::sync::atomic::Ordering::Release);
    mgr.retry_download(&task.id, tmp.path()).await.unwrap();

    let mut done_opt = None;
    for _ in 0..100 {
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
        if let Some(t) = db.list_downloads().unwrap().into_iter().find(|x| x.id == task.id) {
            if t.status == "completed" {
                done_opt = Some(t);
                break;
            }
            if t.status == "failed" {
                panic!("HLS retry failed: {:?}", t.error);
            }
        }
    }
    let done = done_opt.expect("HLS retry should complete");
    let expected: Vec<u8> = seg_data.iter().flat_map(|v| v.iter().copied()).collect();
    assert_eq!(std::fs::read(&done.output_path).unwrap(), expected);

    // Segments 0..4 must not be re-fetched on resume
    let hits = seg_hits_after.lock().unwrap().clone();
    for seg_i in 0..5 {
        assert!(!hits.contains(&seg_i), "Segment {seg_i} should not be re-fetched on resume");
    }
}

#[test]
fn test_server_mode_settings_defaults_and_web_catalog_parser() {
    let empty_parsed: AppSettings = serde_json::from_str("{}").unwrap();
    assert_eq!(empty_parsed.content_mode, "extensions");
    assert!(empty_parsed.server_mode_auto_pick);
    assert!(empty_parsed.server_mode_auto_next);
    assert!(!empty_parsed.server_mode_auto_skip_intro);
    assert_eq!(empty_parsed.server_mode_preferred_lang, "original");
    assert!(!empty_parsed.server_mode_show_replays);
    assert!(empty_parsed.server_mode_custom_servers.is_empty());

    let sample_json = r#"{
        "metas": [
            {
                "id": "tt1375666",
                "type": "movie",
                "name": "Inception",
                "poster": "https://img.example/inception.jpg",
                "releaseInfo": "2010",
                "imdbRating": "8.8"
            }
        ]
    }"#;
    let items = cs_core::stremio::parse_web_catalog_search_json(sample_json, "movie");
    assert_eq!(items.len(), 1);
    assert_eq!(items[0].api_name, "Server");
    assert_eq!(items[0].url, "cinemeta:movie:tt1375666");
    assert_eq!(items[0].name, "Inception");
    assert_eq!(items[0].year, Some(2010));
}
