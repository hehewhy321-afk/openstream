# Quick Start Guide

Get **OpenStream** installed and streaming on Android in under two minutes.

## 1. Requirements

- Android **8.0 Oreo (API 26)** or newer
- **ARM64 (`arm64-v8a`)** device (nearly all modern Android phones & tablets)

## 2. Download & Install

1. Open [OpenStream Releases](https://github.com/hehewhy321-afk/openstream/releases/latest).
2. Download `OpenStream-v<version>-arm64.apk`.
3. Tap the downloaded APK and allow **Install unknown apps** if prompted.
4. Tap **Install**, then launch **OpenStream**.

> If Google Play Protect asks about an unknown sideloaded build, tap **More details → Install anyway**. OpenStream uses package ID `dev.openstream.mobile`, so it installs cleanly alongside other streaming apps without overwriting them.

## 3. First-Launch 3-Step Setup

1. **Pick Your Theme** — Choose **OLED Black**, **Dark**, **Slate**, **System**, or **Light** (switchable anytime under **Settings → Layout & Look**).
2. **Choose DNS / ISP Bypass (Optional)** — Keep **System DNS**, or switch in one tap to **Cloudflare (`1.1.1.1`)** or **AdGuard DoH** to bypass ISP domain blocks.
3. **Install Your First Extension Plugin** — OpenStream is a clean extension host shell; no media is bundled:
   - Select **Raghav Repo** *(pre-configured)*.
   - Install **HDHub4u** (or any plugin you prefer).
   - Tap **Finish** to load the Home screen.

## 4. Adding More Repositories

- Tap **Settings → Extensions** to browse curated repos or paste any `https://`, `cloudstreamrepo://`, `openstreamrepo://`, or `cs3repo://` link.
- Deep links clicked in your browser open directly inside OpenStream.
- If `raw.githubusercontent.com` is blocked by your ISP, enable **Settings → General → GitHub Proxy (jsDelivr)**.
