# Why OpenStream?

OpenStream builds on the open CloudStream `.cs3` extension ecosystem with a modern **Rust + Tauri v2 + Media3** architecture engineered specifically for speed, reliability, and polished mobile UX.

| Capability | **OpenStream** (`dev.openstream.mobile`) | **Classic CloudStream** |
|---|---|---|
| **Core Streaming Engine** | Rust `cs-proxy` with **up to 6× parallel HTTP Range prefetching** | Standard single-connection Android HTTP client |
| **Huge 4K MKV Seeking** | Built-in **chained `SeekHead → Cues` binary patcher** for instant scrubbing | Frequently slow or unseekable on 5GB+ MKVs |
| **Visual Design & Motion** | **Apple Liquid Glass** design system, 5 themes, **stretchy lava morphing dock**, dynamic accent colors & scroll-aware status-bar blur | Standard Material UI |
| **Universal Cast** | **Google Cast + DLNA Smart TV + LAN Offline File Range Proxy (`206`) + External Cast Apps** | Basic Chromecast only |
| **Download Management** | Dedicated `mode: 'download'` picker, full queue UI with retry/cancel/offline play/cast, **native folder picker** with presets | Simpler download list without full retry/cast/SAF presets |
| **Player UX** | Swipe Volume/Brightness/Seek, **Hold-for-2×**, Sleep Timer, **2-second auto-hide lock prompt**, Auto-PiP with RemoteActions, Audio FX / EQ | Standard player HUD |
| **Security & Profiles** | Native **BiometricPrompt + 4-digit PIN App Lock**, Startup Profile Picker & isolated **Kids Mode** | Basic account/pin options |
| **Watch Together** | Built-in **P2P (`CS-XXXXXX`) & LAN** watch parties with chat & emoji reactions (cross-compatible with Desktop!) | Not built-in |
| **ISP Bypass** | One-tap **DoH** (`Cloudflare`, `Google`, `AdGuard`, `Quad9`) + **GitHub jsDelivr Proxy** | Basic DoH selector |
| **Desktop Companion** | Shared codebase & room compatibility with [**CloudStream Desktop**](https://github.com/hehewhy321-afk/cloudstream-desktop) | Android-only |
