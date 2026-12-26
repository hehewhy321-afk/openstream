# Contributing to OpenStream

Thank you for contributing to **OpenStream**! This guide covers the local development environment, project layout, verification commands, and pull request workflow.

## Prerequisites

- **Node.js 20+** and `npm`
- **Rust** stable + Android target: `rustup target add aarch64-linux-android`
- **JDK 17+** (Android Studio JBR or Eclipse Temurin 17)
- **Android SDK** (`compileSdk 37`) + **NDK `27.0.12077973`**

## Repository Layout

- **`src/mobile/` & `src/`** — React 19, TypeScript, Tailwind CSS v4 frontend (Apple Liquid Glass UI, stretchy lava dock, touch VideoPlayer, Vitest suite).
- **`src-tauri/`** — Tauri v2 mobile core (`openstream_lib`), Android loopback bridge, Media3 controller, metadata enrichment, and GitHub Releases APK updater.
- **`src-tauri/gen/android/`** — Kotlin Android host (`dev.openstream.mobile`): `MainActivity`, `AndroidNativePlayer`, `AndroidCastManager`, `AndroidSecurityHelper`, `AndroidStorageHelper`, `AndroidCs3RuntimeServer`, and JUnit tests.
- **`crates/cs-core/`** — SQLite (`rusqlite`) persistence, profiles/collections, repository parser, `.cs3` validator, and downloader.
- **`crates/cs-proxy/`** — Local `axum` proxy with parallel HTTP Range prefetching, chained MKV seek patcher, DoH ISP bypass, HLS rewriting, Watch Together WebSockets, and LAN cast endpoints.
- **`crates/cs-bridge/`** — NDJSON JSON-RPC 2.0 client connecting Rust to the in-process ART `.cs3` runtime.
- **`cs3-runtime/`** — Shared Kotlin shims for `com.lagradost.cloudstream3.*` (do **not** rename these packages — `.cs3` extensions depend on them).
- **`docs/wiki/`** — Source pages for the [OpenStream Wiki](https://github.com/hehewhy321-afk/openstream/wiki).

## Verification Suite

Run before opening a pull request:

```powershell
npx tsc --noEmit
npm test
npm run build
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cd src-tauri/gen/android && ./gradlew testDebugUnitTest
```

## License

Contributions are licensed under **GPL-3.0-or-later** as specified in [LICENSE](LICENSE).
