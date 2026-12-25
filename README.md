# CloudStream Mobile

Standalone Android streaming client for CloudStream `.cs3` extensions, built with **Tauri v2**, **React**, **Rust**, **Kotlin (in-process ART runtime)**, and **Android Media3 ExoPlayer**.

## Features
- **In-Process `.cs3` Runtime (ART):** Loads standard CloudStream repositories (`cloudstreamrepo://`, `cs3repo://`) and `.cs3` extensions directly on Android with zero external JVM installs.
- **Native Media3 ExoPlayer:** Hardware-accelerated playback, HLS/DASH/MKV support, instant chained MKV `SeekHead -> Cues` patching for smooth scrubbing, audio & subtitle selectors on the main bar, series-only episode switcher, PiP, lock mode, and volume/brightness swipe gestures.
- **High-Speed Local Proxy (`cs-proxy`):** Parallel HTTP Range prefetcher, DNS-over-HTTPS (ISP bypass), HLS segment caching, and subtitle transcoding.
- **Mobile-First UI:** Full-bleed auto-sliding hero carousel, pull-to-refresh, state-preserving tab navigation with step-by-step Back & double-back exit, all 5 themes (`OLED Black`, `Dark`, `Slate`, `System`, `Light`) with warm yellow (`#F5B82E`) accent, redesigned Extensions, Settings, Watch Together, and Guide & Help.
- **Offline Downloads, Profiles & Collections:** Multi-profile Kids Mode, custom playlists, watch history sync, and built-in GitHub Releases APK updater.

## Development

### Prerequisites
- Node.js 20+
- Rust stable + `aarch64-linux-android` target (`rustup target add aarch64-linux-android`)
- Android Studio / JDK 17+ / Android SDK + NDK `27.0.12077973`

### Commands
```powershell
npm install
npx tsc --noEmit
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace

# Build arm64 debug APK
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:NDK_HOME = "$env:ANDROID_HOME\ndk\27.0.12077973"
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"
npm run android:build
```

## License
GPL-3.0-or-later
