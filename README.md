<div align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="OpenStream Logo — Open-Source Android Streaming Client" width="104" height="104" />
  <h1>OpenStream</h1>
  <p><strong>Next-generation open-source Android streaming app for CloudStream <code>.cs3</code> extensions &amp; Stremio add-ons — powered by Rust, Tauri v2, Kotlin &amp; Media3 ExoPlayer with Apple Liquid Glass 5-tab auto-hide navigation, 3D gravity-tilt hero, grouped offline downloads, Mascot profiles, Watch Stats, 6× parallel streaming proxy, Universal Cast (Chromecast + DLNA), instant MKV/TS seeking, Biometric App Lock, and Watch Together (~16&nbsp;MB ARM64 APK).</strong></p>

  <p>
    <a href="https://github.com/hehewhy321-afk/openstream/actions/workflows/build.yml">
      <img src="https://github.com/hehewhy321-afk/openstream/actions/workflows/build.yml/badge.svg" alt="OpenStream CI Build &amp; Test" />
    </a>
    <a href="https://github.com/hehewhy321-afk/openstream/releases">
      <img src="https://img.shields.io/github/v/release/hehewhy321-afk/openstream?include_prereleases&label=Release&color=0A84FF" alt="Latest OpenStream Release" />
    </a>
    <a href="https://github.com/hehewhy321-afk/openstream/releases">
      <img src="https://img.shields.io/github/downloads/hehewhy321-afk/openstream/total?label=Downloads&color=22c55e" alt="OpenStream Total Downloads" />
    </a>
    <a href="https://github.com/hehewhy321-afk/openstream/stargazers">
      <img src="https://img.shields.io/github/stars/hehewhy321-afk/openstream?style=flat&color=0A84FF" alt="OpenStream GitHub Stars" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-GPL--3.0-blue.svg" alt="GPL-3.0 License" />
    </a>
    <img src="https://img.shields.io/badge/Platform-Android%208.0%2B%20(API%2026%2B)-0B0E14?logo=android&logoColor=3DDC84" alt="Android 8.0+ (API 26+)" />
    <img src="https://img.shields.io/badge/Built%20With-Rust%20%2B%20Tauri%20v2%20%2B%20Media3-0A84FF" alt="Built with Rust, Tauri v2 and Media3" />
  </p>

  <p>
    <a href="https://github.com/hehewhy321-afk/openstream/releases/latest"><strong>Download Latest APK</strong></a> ·
    <a href="https://github.com/hehewhy321-afk/openstream/wiki"><strong>Wiki &amp; Docs</strong></a> ·
    <a href="#why-openstream-instead-of-cloudstream"><strong>Why OpenStream?</strong></a> ·
    <a href="#quick-start--first-time-setup"><strong>Quick Start</strong></a> ·
    <a href="#key-features"><strong>Features</strong></a> ·
    <a href="#architecture"><strong>Architecture</strong></a> ·
    <a href="#building-from-source"><strong>Build from Source</strong></a> ·
    <a href="CHANGELOG.md"><strong>Changelog</strong></a>
  </p>
</div>

<br />

<div align="center">
  <table>
    <tr>
      <td align="center"><img src="docs/screenshots/mobile-home.png" alt="OpenStream Home &amp; 3D Tilt Hero" width="195" /><br /><sub><strong>Home &amp; 3D Tilt Hero</strong></sub></td>
      <td align="center"><img src="docs/screenshots/mobile-discover.png" alt="OpenStream Continue Watching &amp; Discovery" width="195" /><br /><sub><strong>Continue Watching &amp; Discovery</strong></sub></td>
      <td align="center"><img src="docs/screenshots/mobile-search.png" alt="OpenStream Search &amp; Pick a Mood" width="195" /><br /><sub><strong>Search &amp; Pick a Mood</strong></sub></td>
      <td align="center"><img src="docs/screenshots/mobile-stats.png" alt="OpenStream Watch Stats &amp; Most Watched" width="195" /><br /><sub><strong>Watch Stats &amp; Most Watched</strong></sub></td>
    </tr>
    <tr>
      <td align="center"><img src="docs/screenshots/mobile-sources.png" alt="OpenStream Source &amp; Discover Sheet" width="195" /><br /><sub><strong>Source &amp; Discover Sheet</strong></sub></td>
      <td align="center"><img src="docs/screenshots/mobile-filters.png" alt="OpenStream Smart Filters" width="195" /><br /><sub><strong>Smart Filters</strong></sub></td>
      <td align="center"><img src="docs/screenshots/mobile-settings.png" alt="OpenStream Look &amp; Feel Settings" width="195" /><br /><sub><strong>Look &amp; Feel Settings</strong></sub></td>
      <td align="center"><img src="docs/screenshots/mobile-profiles.png" alt="OpenStream Mascot Profiles" width="195" /><br /><sub><strong>Mascot Profiles</strong></sub></td>
    </tr>
  </table>
  <br />
  <img src="docs/screenshots/mobile-player.png" alt="OpenStream Native Media3 ExoPlayer with Offline Seeking" width="680" /><br />
  <sub><strong>Native Media3 ExoPlayer — 4K, Offline Seeking, Cast &amp; PiP</strong></sub>
</div>

---

## What is OpenStream?

**OpenStream** (`dev.openstream.mobile`) is a modern, open-source, ad-free **Android streaming client and CloudStream alternative** fully compatible with standard CloudStream **`.cs3` extensions**, `cloudstreamrepo://`, `openstreamrepo://`, and `cs3repo://` repositories.

Built as the dedicated Android sibling to [**CloudStream Desktop**](https://github.com/hehewhy321-afk/cloudstream-desktop), OpenStream combines an **in-process Android ART `.cs3` runtime**, a **Rust `axum` parallel streaming proxy (`cs-proxy`)**, and **native Media3 ExoPlayer** inside a fluid **Apple Liquid Glass** interface. Stream movies, TV shows, anime, and dramas in 4K HDR — or download episodes offline to any folder you pick — with zero external JVM setup and zero ads.

> **Looking for documentation?** Visit the [**OpenStream Wiki**](https://github.com/hehewhy321-afk/openstream/wiki) (source markdown in [`docs/wiki/`](docs/wiki/)).

---

## Why OpenStream Instead of CloudStream?

If you already love the `.cs3` extension ecosystem, **OpenStream gives you every core feature of CloudStream plus a faster Rust engine, modern Apple Liquid Glass UI, Universal Cast, safer offline downloads, and built-in Watch Together**:

| Feature | **OpenStream** (`dev.openstream.mobile`) | **Classic CloudStream** |
|---|---|---|
| **Streaming Engine** | **Rust `cs-proxy` with up to 6× parallel HTTP Range prefetching** | Standard single-connection HTTP playback |
| **4K / Large MKV Seeking** | **Built-in chained `SeekHead → Cues` binary patcher** (instant scrub on 5GB+ MKVs) | Frequently slow or unseekable on large MKVs |
| **UI & Motion Design** | **Apple Liquid Glass** across 5 themes, **stretchy lava morphing dock**, dynamic accent colors & scroll-aware status-bar blur | Standard Material UI |
| **Casting** | **Universal Cast**: Google Cast/Chromecast + **DLNA Smart TV** + **LAN Offline File Range Proxy (`206`)** + external cast apps | Basic Chromecast only |
| **Downloads & Storage** | Dedicated download source picker (`Download Best Quality`), live queue with Cancel/Retry/Offline Play/Cast & **native SAF Folder Picker + Quick Presets** | Basic download queue without retry/cast/presets |
| **Player Controls** | Brightness/Volume/Seek swipes, **Hold-for-2×**, Sleep Timer, **2s auto-hide lock prompt**, Auto-PiP w/ RemoteActions, 5-band Audio FX / EQ | Standard player controls |
| **Security & Privacy** | Native **`BiometricPrompt` + 4-digit PIN App Lock**, Startup Profile Picker & isolated **Kids Mode** | Basic account/PIN options |
| **Watch Together** | Built-in **P2P (`CS-XXXXXX`) & LAN** watch parties with live chat & reactions (cross-compatible with Desktop!) | Not built-in |
| **ISP Bypass & Proxy** | One-tap **DoH** (`Cloudflare`, `Google`, `AdGuard`, `Quad9`) + **GitHub jsDelivr Proxy** | Basic DoH toggle |
| **Desktop Ecosystem** | Shared core & Watch Together rooms with [**CloudStream Desktop**](https://github.com/hehewhy321-afk/cloudstream-desktop) | Android-only |

---

## Key Features

- **In-Process Android ART `.cs3` Runtime & Stremio Add-ons** — Loads `.cs3` plugins, `repo.json`, `plugins.json`, Stremio add-ons, and `openstreamrepo://` / `cloudstreamrepo://` / `cs3repo://` deep links natively with zero Termux or external JVM required.
- **Native Media3 ExoPlayer (4K / HDR / HLS / DASH / MKV)** — Hardware-accelerated playback, fast stream startup, decoder fallback, software decoding toggle, configurable RAM/disk buffers, and chained MKV + local `.mp4`/`.ts` instant seeking.
- **Apple Liquid Glass 5-Tab Dock & 3D Tilt Hero** — Frosted translucent Apple Liquid Glass navigation (`Home`, `Search`, `Downloads`, `Sources`, `Your stuff`) with scroll-aware auto-hide, dynamic artwork palettes, native 3D gravity-tilt hero parallax, custom accent color picker, and 5 themes (`OLED Black`, `Dark`, `Slate`, `System`, `Light`).
- **Auto Picture-in-Picture (PiP), Mini-Player & Cinema Gestures** — Automatic PiP on direct minimize with native `Rewind 10s`, `Play/Pause`, and `Forward 10s` RemoteActions; floating mini-player strip; left/right brightness/volume swipes, horizontal swipe-to-seek, double-tap seek/pause, hold-for-2× speed, sleep timer, and 2-second auto-hiding lock prompt.
- **Grouped Offline Downloads & Smart Auto-Downloads** — Single poster card per movie/series with a clean **Series Episodes bottom sheet**, active progress rows, `All / Active / Ready / Failed` filters, retry/cancel/play offline/cast, **native Android SAF folder picker**, Quick Presets, and optional auto-download of next episodes.
- **Mascot Profiles, Mood Search & Watch Stats** — Expressive Face Maker avatars with `"Who's watching?"` switcher & Kids Mode, poster-blended **Pick a mood** search cards, **Surprise Me** & **Short on Time** discovery tools, **Most watched** leaderboard, 7-day watch chart, and habits dashboard.
- **Universal Cast (Chromecast, DLNA & Offline Files)** — Stream online links or downloaded local videos with HTTP `206` Range seeking and LAN WebVTT subtitles to Chromecasts, Smart TVs, or external cast apps.
- **Full Settings Parity, Security & Watch Together** — 40+ settings including **BiometricPrompt + 4-digit PIN App Lock**, **GitHub jsDelivr Proxy**, **DoH ISP Bypass**, **Battery Optimization Exemption**, **Auto-Backup**, **OpenSubtitles/SubDL API keys**, **P2P/LAN Watch Together** (`CS-XXXXXX`), and an **in-app signed APK updater** (`~16 MB` ARM64 build).

---

## Quick Start & First-Time Setup

1. **Download the right APK** from [**OpenStream Releases**](https://github.com/hehewhy321-afk/openstream/releases/latest):
   - **`arm64-v8a`** *(Recommended)* — Modern Android phones & tablets
   - **`armeabi-v7a`** — 32-bit Android TV boxes, Fire TV sticks & older/budget phones
   - **`x86_64`** — Emulators & Chromebooks
   - **`universal`** — All-in-one APK for any supported Android device
2. **Install on Android 8.0+ (API 26+)** — Allow *Install unknown apps* if prompted. *(OpenStream uses `dev.openstream.mobile`, so it installs cleanly alongside other apps.)*
3. **Complete the 3-step setup**:
   - Pick a theme (`OLED Black`, `Dark`, `Slate`, `System`, or `Light`).
   - Optionally enable **DNS-over-HTTPS** (`Cloudflare 1.1.1.1` / `AdGuard`) for ISP bypass.
   - Select **`Raghav Repo`** *(pre-configured)* and install a starter plugin such as **`HDHub4u`**.
4. **Start streaming or downloading!** For more tips, check the [**Quick Start Guide**](docs/wiki/Quick-Start-Guide.md) and [**ISP Bypass & Troubleshooting**](docs/wiki/ISP-Bypass-and-Troubleshooting.md).

---

## Architecture

| Component | Path | Responsibility |
|---|---|---|
| **Mobile UI** | [`src/mobile/`](src/mobile/) & [`src/`](src/) | React 19, TypeScript, Tailwind CSS v4 — Liquid Glass UI, stretchy lava dock, touch `VideoPlayer`, Vitest tests. |
| **Tauri Mobile Core** | [`src-tauri/src/`](src-tauri/src/) | Android IPC bridge, Media3 controller, metadata enrichment, APK updater (`openstream_lib`), and SQLite/state management. |
| **Android Host & Media3** | [`src-tauri/gen/android/`](src-tauri/gen/android/) | Kotlin `MainActivity`, `AndroidNativePlayer`, `AndroidCastManager`, `AndroidSecurityHelper`, `AndroidStorageHelper` (SAF picker), `AndroidCs3RuntimeServer`, and JUnit tests. |
| **Core Engine** | [`crates/cs-core/`](crates/cs-core/) | Canonical models, SQLite (`rusqlite`), profiles/collections, repository parser (`openstreamrepo://`, `cloudstreamrepo://`, `cs3repo://`), jsDelivr proxy helper, and downloader. |
| **Stream Proxy** | [`crates/cs-proxy/`](crates/cs-proxy/) | Local `axum` proxy with 6× parallel Range prefetching, chained MKV seek patcher, DoH ISP bypass, HLS rewriting, LAN cast endpoints, and Watch Together WebSockets. |
| **RPC Bridge** | [`crates/cs-bridge/`](crates/cs-bridge/) | NDJSON JSON-RPC 2.0 client connecting Rust to the in-process ART `.cs3` server. |
| **Shared `.cs3` Runtime** | [`cs3-runtime/`](cs3-runtime/) | Shared Kotlin compatibility shims for `com.lagradost.cloudstream3.*`. |

---

## Building from Source

### Prerequisites
- **Node.js** `20+` & `npm`
- **Rust** stable + Android target: `rustup target add aarch64-linux-android`
- **JDK** `17+` & **Android SDK** (`compileSdk 37`) + **NDK `27.0.12077973`**

### Run Full Verification Suite
```powershell
npm ci
npx tsc --noEmit
npm test
npm run build
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cd src-tauri/gen/android && ./gradlew testDebugUnitTest
```

### Build Signed Release APK (ARM64)
```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:NDK_HOME = "$env:ANDROID_HOME\ndk\27.0.12077973"
npx tauri android build --apk --target aarch64
```
Output: `src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk`

---

## FAQ

<details>
<summary><strong>Is OpenStream compatible with CloudStream repositories and .cs3 plugins?</strong></summary>

Yes. OpenStream runs standard CloudStream `.cs3` plugins natively inside its in-process ART runtime and supports `cloudstreamrepo://`, `openstreamrepo://`, `cs3repo://`, and direct `https://` repository URLs.
</details>

<details>
<summary><strong>Which Android versions are supported?</strong></summary>

Android **8.0 Oreo (API 26)** and newer on **ARM64 (`arm64-v8a`)** devices.
</details>

<details>
<summary><strong>Where are downloaded videos stored?</strong></summary>

Tap **Settings → General → Download Path** to choose via the native Android folder picker, quick presets (**App External Downloads**, **Public `Download/OpenStream`**, **Internal**), or a custom path.
</details>

<details>
<summary><strong>How do I bypass ISP blocks on repositories or streams?</strong></summary>

Enable **Cloudflare (`1.1.1.1`)** or **AdGuard** under **Settings → General → DNS-over-HTTPS**, and turn on **GitHub Proxy (jsDelivr)** if `raw.githubusercontent.com` is blocked.
</details>

---

## Contributing & License

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md), the [**OpenStream Wiki**](docs/wiki/Home.md), and [LICENSE](LICENSE) (GNU GPL v3.0 or later).

## Disclaimer

OpenStream is a free, open-source media player and extension host shell. It does **not** bundle, host, store, or distribute any copyrighted media content. Users are solely responsible for the third-party repositories and `.cs3` extensions they choose to install and for complying with local laws.

---
<sub>Keywords: openstream, openstream apk, cloudstream alternative, android streaming app, cs3 extensions player, open source movie player android, tauri v2 android, media3 exoplayer, mkv instant seek, chromecast dlna streaming app, watch together android</sub>
