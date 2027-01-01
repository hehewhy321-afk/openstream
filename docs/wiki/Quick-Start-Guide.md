# Quick Start Guide

Get **OpenStream** installed and streaming on Android in under two minutes.

## 1. Requirements

- Android **8.0 Oreo (API 26)** or newer
- ~16 MB free storage for the ARM64 APK (plus space for offline downloads if used)

## 2. Download the Right APK

Open [OpenStream Releases](https://github.com/hehewhy321-afk/openstream/releases/latest) and pick the APK matching your device:

| Build | Best For |
|---|---|
| **`arm64-v8a`** *(Recommended)* | Modern Android phones & tablets |
| **`armeabi-v7a`** | 32-bit Android TV boxes, Fire TV sticks & older/budget phones |
| **`x86_64`** | Android emulators & Chromebooks |
| **`universal`** | All-in-one APK for any supported Android device |

1. Tap the downloaded APK and allow **Install unknown apps** if prompted.
2. Tap **Install**, then launch **OpenStream**.

> **Google Play Protect note:** Because OpenStream is sideloaded from GitHub and signed with a personal release keystore (not distributed on Google Play), Play Protect may show an *"App blocked / Play Protect hasn't seen an app from this developer before"* prompt. Tap **More details → Install anyway**. OpenStream uses package ID `dev.openstream.mobile`, so it installs cleanly alongside other streaming apps without overwriting them.

## 3. First-Launch 3-Step Setup

1. **Pick Your Theme** — Choose **OLED Black**, **Dark**, **Slate**, **System**, or **Light** (switchable anytime under **Settings → Layout & Look**).
2. **Choose DNS / ISP Bypass (Optional)** — Keep **System DNS**, or switch in one tap to **Cloudflare (`1.1.1.1`)** or **AdGuard DoH** to bypass ISP domain blocks.
3. **Choose How You Want to Watch (`Server Mode` vs `Extension Mode`)**:
   - **Server Mode *(Instant · Zero Extensions)*:** Start browsing and watching movies & TV shows immediately without installing any extensions or repositories — backed by multi-server playback, auto-failover, and live server health stats.
   - **Extension Mode *(Optional)*:** Select **Raghav Repo** and install a starter `.cs3` plugin (such as **HDHub4u**) or add **Stremio add-ons** for custom sources and fast offline downloads.
   - You can switch between **Server Mode** and **Extension Mode** anytime from the Home **Source & Discover** sheet or **Settings → Home & Network**.

## 4. Adding More Extensions & Stremio Add-ons

- **CloudStream `.cs3` Repositories:** Go to **Settings → Extensions** to browse curated repos, import a local `.cs3` file, or paste any `https://`, `cloudstreamrepo://`, `openstreamrepo://`, or `cs3repo://` link. Deep links tapped in your browser open directly inside OpenStream.
- **Stremio Add-ons:** Switch to the **Stremio** tab inside **Settings → Extensions** and paste any `https://.../manifest.json` or `stremio://` URL. Enabled add-ons automatically appear as the virtual **Stremio** source in Home, Source & Discover, and Global Search.
- **ISP Blocks on GitHub:** If `raw.githubusercontent.com` is blocked by your ISP, enable **Settings → General → GitHub Proxy (jsDelivr)**.

See **[Extensions & Stremio Add-ons](Extensions-and-Stremio-Addons)** for full details and compatibility notes.
