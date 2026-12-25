<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="CloudStream Mobile Logo" width="96" height="96" />
  <h1>CloudStream Mobile</h1>
  <p><strong>Standalone Android client for CloudStream <code>.cs3</code> extensions — stream movies, TV shows, anime, and Asian dramas with an in-process ART runtime, hardware-accelerated Media3 ExoPlayer, chained MKV instant seek, Watch Together, and zero external JVM required. Built with Rust, Tauri v2 &amp; Kotlin.</strong></p>

  <p>
    <a href="https://github.com/hehewhy321-afk/cloudstream-mobile/actions/workflows/build.yml">
      <img src="https://github.com/hehewhy321-afk/cloudstream-mobile/actions/workflows/build.yml/badge.svg" alt="Build &amp; Test" />
    </a>
    <a href="https://github.com/hehewhy321-afk/cloudstream-mobile/releases">
      <img src="https://img.shields.io/github/v/release/hehewhy321-afk/cloudstream-mobile?include_prereleases&label=Release&color=f5b82e" alt="Latest Release" />
    </a>
    <a href="https://github.com/hehewhy321-afk/cloudstream-mobile/releases">
      <img src="https://img.shields.io/github/downloads/hehewhy321-afk/cloudstream-mobile/total?label=Downloads&color=22c55e" alt="Total Downloads" />
    </a>
    <a href="https://github.com/hehewhy321-afk/cloudstream-mobile/stargazers">
      <img src="https://img.shields.io/github/stars/hehewhy321-afk/cloudstream-mobile?style=flat&color=f5b82e" alt="GitHub Stars" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-GPL--3.0-blue.svg" alt="GPL-3.0 License" />
    </a>
    <img src="https://img.shields.io/badge/Platform-Android%208.0%2B%20(API%2026%2B)-181C22?logo=android&logoColor=3DDC84" alt="Android 8.0+ (API 26+)" />
    <img src="https://img.shields.io/badge/Built%20With-Rust%20%2B%20Tauri%20v2%20%2B%20Media3-orange" alt="Built with Rust, Tauri v2 and Media3" />
  </p>

  <p>
    <a href="https://github.com/hehewhy321-afk/cloudstream-mobile/releases"><strong>Download Latest APK</strong></a> ·
    <a href="#quick-start--first-time-setup-guide"><strong>Setup Guide</strong></a> ·
    <a href="#highlights--key-features"><strong>Highlights</strong></a> ·
    <a href="#adding-more-extensions--repositories"><strong>Repositories</strong></a> ·
    <a href="#architecture"><strong>Architecture</strong></a> ·
    <a href="#building-from-source"><strong>Build from Source</strong></a> ·
    <a href="#faq"><strong>FAQ</strong></a> ·
    <a href="CHANGELOG.md"><strong>Changelog</strong></a>
  </p>
</div>

<br />

<div align="center">
  <table>
    <tr>
      <td align="center"><img src="docs/screenshots/mobile-home.png" alt="Home Screen with Auto-Sliding Hero" width="205" /><br /><sub><strong>Home &amp; Hero Carousel</strong></sub></td>
      <td align="center"><img src="docs/screenshots/mobile-details.png" alt="Details Screen with Cast &amp; Actions" width="205" /><br /><sub><strong>Details, Cast &amp; Episodes</strong></sub></td>
      <td align="center"><img src="docs/screenshots/mobile-extensions.png" alt="Extensions Manager" width="205" /><br /><sub><strong>Extensions Manager</strong></sub></td>
      <td align="center"><img src="docs/screenshots/mobile-watch-together.png" alt="Watch Together Party" width="205" /><br /><sub><strong>Watch Together</strong></sub></td>
    </tr>
  </table>
</div>

---

## What is CloudStream Mobile?

**CloudStream Mobile** is the dedicated **Android** sibling of [CloudStream Desktop](https://github.com/hehewhy321-afk/cloudstream-desktop), built on the same **Rust + Tauri v2** core (`cs-core`, `cs-proxy`, `cs-bridge`) paired with an **in-process Android ART `.cs3` runtime** and **native Media3 ExoPlayer**. Install standard `cloudstreamrepo://` repositories and `.cs3` plugins directly on your phone — with parallel HTTP Range prefetching, instant MKV seeking, DNS-over-HTTPS ISP bypass, Watch Together, and a clean mobile-first UI.

---

## Quick Start & First-Time Setup Guide

Go from APK download to streaming in under two minutes:

### Step 1 — Download the APK

Grab the latest signed Android APK from [**GitHub Releases**](https://github.com/hehewhy321-afk/cloudstream-mobile/releases):

| Architecture | File | Recommended For |
|---|---|---|
| **ARM64 (64-bit)** | `CloudStream-Mobile-v<version>-arm64.apk` *(Recommended)* | Almost all modern Android phones & tablets (Android 8.0+ / API 26+). |

### Step 2 — Install on Android

1. Tap the downloaded `.apk` file in your browser or **Files** app.
2. If prompted, enable **Install unknown apps** for your browser / file manager.
3. Tap **Install**, then open **CloudStream**. *(If Google Play Protect shows a warning for an unrecognized sideloaded tester build, tap **More details → Install anyway**.)*

### Step 3 — Follow the In-App 3-Step Quick Setup

On first launch, CloudStream Mobile guides you through a minimal 3-step setup:

1. **Choose Your Theme** — Pick **OLED Black**, **Dark**, **Slate**, **System**, or **Light** *(changeable anytime in Settings → Layout & Look)*.
2. **Configure DNS / ISP Bypass (Optional)** — Keep **System DNS**, or switch in one tap to **Cloudflare `1.1.1.1`** or **AdGuard DNS** (encrypted DNS-over-HTTPS) to bypass ISP domain blocks.
3. **Install at Least 1 Extension Plugin** — Required so your Home screen has content:
   - Select **`Raghav Repo`** *(pre-configured right inside the app)*.
   - Click **Install** on **`HDHub4u`** *(recommended starter plugin)* — or any other plugin from the list.
   - Tap **Finish** to jump straight into the Home feed.

### Step 4 — Start Streaming

- The **Home** screen loads your provider's **Latest** movies, shows, and auto-sliding hero spotlight banner automatically.
- Your active provider, preferred quality (**`1080p`** by default), theme, watch history, and profile persist across restarts.
- Want more sources? Open **Settings → Extensions**, or tap any `cloudstreamrepo://` / `cs3repo://` link in your browser to open it directly inside CloudStream.

---

## Highlights & Key Features

- **In-Process Android ART `.cs3` Runtime** — Loads real CloudStream `.cs3` extensions, `repo.json`, `plugins.json`, and `cloudstreamrepo://` / `cs3repo://` deep links natively inside the app process with zero external JVM or Termux setup.
- **Native Media3 ExoPlayer (4K / HDR / HLS / DASH / MKV)** — Hardware-accelerated playback with decoder fallback, **default `1080p` preferred quality** (won't silently downgrade to `720p` on mobile WebView caps), and an **in-place chained MKV `SeekHead → Cues` patcher** so huge 4K/5GB+ MKV files scrub instantly instead of snapping back to `0:00`.
- **Touch-First Cinema Player Controls** — Right-side vertical swipe for **Volume**, left-side swipe for **Brightness**, double-tap ±10s seek, **Audio** & **Subtitles** placed side-by-side on the main bottom bar, **series-only `<` episode switcher drawer**, **Picture-in-Picture (PiP)**, screen lock, playback speed, and audio FX / Night Mode / EQ drawer.
- **High-Speed Local Streaming Proxy (`cs-proxy`)** — Up to **6× parallel HTTP Range prefetching**, HLS playlist/key rewriting, subtitle transcoding (`.srt`/`.ass` → WebVTT), and encrypted **DNS-over-HTTPS** (`Cloudflare`, `Google`, `AdGuard`, `Quad9`).
- **Auto-Sliding Hero, Pull-to-Refresh & Smart Navigation** — 8-item auto-sliding hero carousel (2s interval, swipe + yellow pagination dots, immediate metadata swap with zero stale logos), smooth **pull-down-to-refresh**, **state-preserving tab navigation** (exact scroll position remembered on Back), step-by-step Back unwinding, and **double-back exit** on Home.
- **5 Themes with Warm Yellow Accent (`#F5B82E`)** — Switch between **OLED Black**, **Dark**, **Slate**, **System**, and **Light** in **Settings → Layout & Look** with crisp dark-overlay protection over artwork and player controls.
- **Watch Together (P2P & LAN Sync)** — Redesigned mobile UI to host or join synchronized watch parties using Internet P2P room codes (`CS-XXXXXX`) or local Wi-Fi rooms, with live chat, quick emoji reactions, and guest playback controls.
- **Extensions, Guide, Downloads & Multi-Profile Kids Mode** — Zero-overflow 2-row Installed extension cards with per-plugin domain/settings sheets, redesigned mobile **Guide & Help** with Android gestures & inline DoH quick-switcher, offline downloads with storage bar & Network Stream launcher, custom collections, and multi-profile Kids Mode.
- **In-App APK Updater** — Checks GitHub Releases automatically for new ARM64 `.apk` builds and launches Android's installer right from Settings.

> See [CHANGELOG.md](CHANGELOG.md) for detailed release notes per version.

---

## Why CloudStream Mobile?

| Feature | CloudStream Mobile (`dev.cloudstream.mobile`) | Classic Mobile Clients / Web Streams |
|---|---|---|
| **Streaming Engine** | Rust `cs-proxy` parallel Range prefetcher + Media3 ExoPlayer | Single-connection HTTP or browser-limited playback |
| **Large MKV Seeking** | In-place multi-hop `SeekHead → Cues` patcher (instant scrub) | Frequently unseekable or snaps back to `0:00` |
| **Player UX** | Swipe Volume/Brightness, side-by-side Audio/Subtitles, Series `<` picker | Nested menus or missing subtitle/audio controls |
| **Navigation & Polish** | Exact scroll restoration, double-back exit, 5 themes, pull-to-refresh | Resets scroll position or exits on a single Back tap |
| **Extra Features** | Watch Together (`CS-XXXXXX`), DoH ISP bypass, Multi-Profile Kids Mode | Typically require separate apps or manual DNS apps |

---

## Adding More Extensions & Repositories

Manage and discover repositories directly inside **Settings → Extensions**:

- **Pre-Seeded Starter Repo:** **`Raghav Repo`** (`cloudstreamrepo://raw.githubusercontent.com/KSHITIJ8473/raghav/builds/repo.json`) — recommended starter plugin: **`HDHub4u`**.
- **More Community Repositories:** Browse the [**CloudStream Extensions Wiki**](https://cloudstream.miraheze.org/wiki/List_of_extensions) or tap any `cloudstreamrepo://` / `cs3repo://` deep link in your browser to preview and add it directly in-app.
- **Per-Plugin Mirrors & Settings:** Tap **Settings** on any installed plugin card to override mirror domains or tweak extension options.

---

## Architecture

| Component | Path | Responsibility |
|---|---|---|
| **Mobile UI** | [`src/mobile/`](src/mobile/) & [`src/`](src/) | React 19, TypeScript, Tailwind CSS v4 — dedicated Android screens (`MobileHomePage`, `MobileDetailsPage`, `MobileSearchPage`, `MobileLibraryPage`, `MobileDownloadsPage`, `MobileExtensionsPage`, `MobileSettingsPage`, `MobileWatchTogetherPage`, `MobileGuidePage`) & touch `VideoPlayer`. |
| **Tauri Mobile Core** | [`src-tauri/src/`](src-tauri/src/) | Android IPC bridge (`android_bridge.rs`), Media3 poll/command controller (`android_native_player.rs`), external player intent launcher (`android_player.rs`), metadata enrichment, APK updater, and SQLite/state management. |
| **Android Host & Media3** | [`src-tauri/gen/android/`](src-tauri/gen/android/) | Kotlin `MainActivity` (edge-to-edge safe areas, PiP, `PlayerView` underlay, Back dispatch), `AndroidNativePlayer` (Media3 ExoPlayer + EQ/LoudnessEnhancer), `AndroidCs3RuntimeServer` / `AndroidCs3Loader`, and `AndroidBridgeServer`. |
| **Core Engine** | [`crates/cs-core/`](crates/cs-core/) | Canonical models, bundled SQLite (`rusqlite`), profiles/collections, repository parser, `.cs3` validator, and async downloader. |
| **Stream Proxy** | [`crates/cs-proxy/`](crates/cs-proxy/) | Local `127.0.0.1:0` `axum` server with Turbo multi-connection Range prefetching, chained MKV `SeekHead → Cues` patcher, DoH ISP bypass, HLS rewriting, Watch Together WebSockets, image proxy, and subtitle conversion. |
| **RPC Bridge** | [`crates/cs-bridge/`](crates/cs-bridge/) | TCP NDJSON JSON-RPC 2.0 client connecting Rust to the in-process Android ART `.cs3` server. |
| **Shared `.cs3` Runtime** | [`cs3-runtime/`](cs3-runtime/) | Shared Kotlin shims for `com.lagradost.cloudstream3.*`, `nicehttp`, extractors, and `PluginRuntimeLoader`, synced automatically into the Android Gradle build. |

---

## Building from Source

### Prerequisites
- **Node.js** `20+` & `npm`
- **Rust** stable + Android target: `rustup target add aarch64-linux-android`
- **JDK** `17+` (e.g., Android Studio JBR or Eclipse Temurin 17)
- **Android SDK** (`compileSdk 37`) + **NDK `27.0.12077973`**

### Run Tests & Checks
```powershell
npm install
npx tsc --noEmit
npm run build
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
```

### Build Debug APK (ARM64)
```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:NDK_HOME = "$env:ANDROID_HOME\ndk\27.0.12077973"
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
npm run android:build
```

### Build Signed Release APK (ARM64)
1. Generate a release keystore once (keep this file backed up & private — it is gitignored):
   ```powershell
   keytool -genkey -v -keystore android-release.keystore -alias cloudstream-mobile -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Create `src-tauri/gen/android/keystore.properties` (gitignored):
   ```properties
   storeFile=../../../android-release.keystore
   storePassword=YOUR_STORE_PASSWORD
   keyAlias=cloudstream-mobile
   keyPassword=YOUR_KEY_PASSWORD
   ```
3. Build the release APK:
   ```powershell
   npx tauri android build --apk --target aarch64
   ```
   Output: `src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk`

---

## FAQ

<details>
<summary><strong>Which Android versions are supported?</strong></summary>

Android **8.0 Oreo (API 26)** and newer on **ARM64 (`arm64-v8a`)** devices.
</details>

<details>
<summary><strong>Can I install this alongside CloudStream Desktop's old Android test build?</strong></summary>

Yes. CloudStream Mobile uses its own package ID (`dev.cloudstream.mobile`), so it installs cleanly alongside any old `dev.cloudstream.desktop` test APK with its own separate app data.
</details>

<details>
<summary><strong>Why do I see a Play Protect or "Unknown app" prompt when installing?</strong></summary>

Because release APKs are distributed directly through GitHub Releases / testers rather than Google Play. Tap **Allow from this source** (and **More details → Install anyway** if Play Protect asks).
</details>

<details>
<summary><strong>Which repository and plugin should I install first?</strong></summary>

In the first-launch Quick Setup, select **`Raghav Repo`** *(pre-configured)* and install **`HDHub4u`**. You can add more community repos anytime from **Settings → Extensions**.
</details>

<details>
<summary><strong>A provider is blocked or slow on my ISP — what should I do?</strong></summary>

Open **Settings → General → DNS-over-HTTPS (ISP Bypass)** (or **Settings → Guide & Help → ISP Bypass & DNS**) and switch to **Cloudflare `1.1.1.1`** or **AdGuard DoH**. You can also override mirror domains inside each plugin's **Settings** sheet.
</details>

<details>
<summary><strong>Why can't I scrub some huge MKV streams or hear audio on 4K?</strong></summary>

CloudStream Mobile includes an in-place chained MKV `SeekHead → Cues` patcher and Media3 decoder fallback specifically to handle huge 4K/5GB+ MKVs. If a specific host doesn't support byte ranges, try switching servers from the **Source** button inside the player.
</details>

---

## Contributing & License

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) and [LICENSE](LICENSE) (GNU GPL v3.0).

## Disclaimer

CloudStream Mobile is a standalone media player and extension host shell. It does **not** bundle, host, or distribute any copyrighted media content. Users are solely responsible for the third-party repositories and `.cs3` extensions they choose to install and use.
