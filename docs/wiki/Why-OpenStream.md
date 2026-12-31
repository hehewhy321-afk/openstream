# Why OpenStream?

OpenStream builds on the open CloudStream `.cs3` extension ecosystem with a modern **Rust + Tauri v2 + Media3** architecture engineered specifically for speed, reliability, and polished mobile UX.

| Capability | **OpenStream** (`dev.openstream.mobile`) | **Classic CloudStream** |
|---|---|---|
| **Core Streaming Engine** | Rust `cs-proxy` with **up to 6× parallel HTTP Range prefetching** & HLS segment lookahead | Standard single-connection Android HTTP client |
| **Downloads & Speed** | **Multi-connection parallel Range + HLS engine (2–8×)**, **Pause / Resume checkpoints**, **smart retry preserving bytes & headers**, live speed/ETA, expired-link detection, SAF folder picker | Basic single-connection queue without pause/resume checkpoints |
| **4K HDR Playback** | **OpenGL ES 3.0 HDR→SDR tone-mapping** (`media3-effect`), Dolby Vision fallback, **13 resize/zoom presets**, persistent **50% default brightness** | Standard playback without custom HDR→SDR tone-mapping graph |
| **Huge 4K MKV Seeking** | Built-in **chained `SeekHead → Cues` binary patcher** for instant scrubbing | Frequently slow or unseekable on 5GB+ MKVs |
| **Extensions & Add-ons** | Native `.cs3` runtime (`TmdbProvider` + built-in extractors), live health chips **+ full Stremio Add-on support** (Catalog, Search, Meta, Auto-IMDb, Streams) | `.cs3` extensions only |
| **Cross-Device Sync** | **Zero-account Phone ↔ PC LAN pairing (`cssync://`) & Cloud-Folder Sync** (`cloudstream-sync.json`, latest-`updated_at`-wins) | Account/manual backup only |
| **Airing Calendar** | Built-in **no-login TVMaze & AniList episode tracker** with `NEW` badges and custom reminders | Not built-in |
| **Visual Design & Motion** | **Apple Liquid Glass** 5-tab auto-hide dock, 5 themes, custom hex accent picker, **3D gravity-tilt hero**, Mascot Profiles & Watch Stats | Standard Material UI |
| **Universal Cast** | **Google Cast + DLNA Smart TV + LAN Offline File Range Proxy (`206`) + External Cast Apps** | Basic Chromecast only |
| **Player UX** | Direct Cinema HUD, Quality Filter Pills, swipe Volume/Brightness/Seek, **Hold-to-Speed (`1.5×–3×`)**, Sleep Timer, **2s auto-hide lock prompt**, Auto-PiP w/ RemoteActions, Audio FX / EQ | Standard player HUD |
| **Security & Profiles** | Native **BiometricPrompt + 4-digit PIN App Lock**, Startup Profile Picker & isolated **Kids Mode** | Basic account/PIN options |
| **Watch Together** | Built-in **P2P (`CS-XXXXXX`) & LAN** watch parties with live chat & reactions (cross-compatible with Desktop!) | Not built-in |
| **ISP Bypass** | One-tap **DoH** (`Cloudflare`, `Google`, `AdGuard`, `Quad9`) + **GitHub jsDelivr Proxy** | Basic DoH selector |
| **Desktop Companion** | Shared core, sync format & Watch Together rooms with [**CloudStream Desktop**](https://github.com/hehewhy321-afk/cloudstream-desktop) | Android-only |
