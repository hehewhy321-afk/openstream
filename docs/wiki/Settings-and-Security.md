# Settings & Security

OpenStream includes full parity with official CloudStream settings plus mobile-first controls organized across five screens.

## General

- **Content Mode & Playback Servers** (**v2.7.0**):
  - **App Content Mode**: Switch in one tap between **Server Mode (Zero-Extension)** and **Extension Mode (.cs3 & Stremio)**.
  - **Auto-Pick Fastest Server**: Ranks reliable, low-latency embed servers first using live local telemetry.
  - **Playback Servers**: Reorder priority, toggle servers on/off, inspect live `Success %` / `Avg latency`, reset stats, or **+ Add Custom Embed Server** templates (`{id}`, `{imdb}`, `{season}`, `{episode}`).
  - **Server Player Defaults**: Preferred Audio Language, Auto-Next Episode, Auto-Skip Intros & Recaps, Most Replayed Heatmap, and optional **FebBox Cookie / TorBox API Key**.
- **App & Stream Language**, **Prefer Dubbed Audio**, **Startup Screen**, **Hide Down Plugins**, **Confirm Before Exit**.
- **Downloads & Storage**:
  - **Download Path** — Interactive folder picker sheet: System Folder Browser (SAF), **App External Downloads** (recommended, zero extra permissions), **App External Movies**, **Private Internal**, or custom path.
  - **Parallel Downloads** (`1–4` simultaneous tasks).
  - **Concurrent Connections** (`2`, `4`, `6`, or `8` parallel connections per download for maximum speed).
  - **Offline Storage Limit** (`2 GB` / `5 GB` / `10 GB` / `25 GB`), **Auto-Download Next Episodes** (`Off` / `1–3 Eps`), **Auto-Delete Watched Downloads** (`Off` / `After watching` / `After 1 day` / `After 1 week`), **Clean Up Watched Downloads Now**.
  - **Wi-Fi Only Downloads**, **Charging Only Downloads**, **Warn Before Mobile Data Stream**.
  - **Disable Battery Optimization** — Keeps background downloads, LAN sync, and Watch Together alive without OS kills.
- **Home Rows & Sources**: Hide Home Sections, Source Search Order (`All at once` / `In order`), Cache Size Limit (`128 MB–1 GB`), Preload Artwork on Wi-Fi, Clear Local Cache.
- **ISP Bypass & Network**:
  - **DNS-over-HTTPS (DoH)**: System, Cloudflare, Google, AdGuard, Quad9.
  - **GitHub Proxy (jsDelivr)**: Rewrites `raw.githubusercontent.com` URLs through `cdn.jsdelivr.net` when blocked.
  - **Allow Insecure SSL**, **Provider Timeout** (`10–60s`), **HTTP Proxy URL**, **Custom User-Agent**.
- **Links & Legal**: Legal Disclaimer, GitHub Repository, and OpenStream Wiki.

## Player

- **Defaults & Engine**: `Update Watch Progress`, **Preferred Video Player** (Built-in Media3 / VLC / mpv), **Preferred Quality (Wi-Fi & Mobile Data)**, **Source Priority** (`Highest Quality`, `Fastest Start`, `HLS First`, `MP4 First`), **Streaming Acceleration** (`Auto` / `Turbo 6×` / `Data Saver`), **Default Resize Mode** (Fit, 115%/125%/135% Zoom, Crop, 18:9, 21:9, Stretch), **Default Playback Speed**.
- **Player Layout & HUD**: Video Title Max Chars, Show Player Information, Hide Control Names, toggle Resize / Speed / Rotate buttons, Auto-Rotate Video, Show Real-Time Clock, **Auto-Hide Controls After** (`3s / 5s / 8s / 10s`).
- **Player Features & Gestures**: **Keep Playing in Background**, **Hold-to-Speed Rate** (`1.5× / 2× / 2.5× / 3×`), Auto Picture-in-Picture, Auto-Play Next Episode, Skip OP/Intro (`60s / 85s / 90s`), Remember Track Preferences, Extra Brightness, Hold for 2× Speed, swipe/double-tap gestures.
- **Decoders, Audio & Buffer**: Software decoding, Night Mode compressor, ASS/SSA rich subtitle styling, **Live Subtitle Preview**, RAM/disk/length buffer controls, one-tap **Clear Video & Image Cache**.

## Layout & Look

- **Interface Style** (`Liquid Glass` vs `Classic Solid`), **Theme** (`OLED Black`, `Dark`, `Slate`, `System`, `Light`), **Custom Hex Accent Color Picker** (including White, Grey, and any favorite color).
- **Motion & Navigation**: **Navigation Bar Style** (`Floating pill` vs `Pinned bar`), **Auto-Hide Navigation on Scroll**, **3D Hero Tilt Parallax**, **Haptic Feedback**, **Ignore Safe Areas**.
- **Posters, Search & Details**: Poster size (`Compact / Normal / Large`), title below poster, show year, show quality badges, show ratings, hero auto-rotate interval, show random button, grouped search, live search suggestions, hidden search quality chips (`CAM`, `TS / HDTS`, `360p`, `480p`), show trailers, show cast panel, NSFW extensions toggle.

## Updates & Backup

- **Pre-release Updates** toggle & in-app signed APK updater (`hehewhy321-afk/openstream`).
- **Scheduled Auto-Backup** (`Off` / `Daily` / `Weekly` / `Monthly`) + manual `BackupBundle v2` JSON export/import (`openstream-backup.json`).
- **Auto-Download Repo Plugins**, one-tap **Update All Plugins**, **View Runtime Logs**, **Clear DEX Cache**, and **Redo Setup Guide**.

## Profiles, Sync & Security

- **Mascot Profiles & Kids Mode** — Isolated library, watch history, and collections per profile with optional **Startup Profile Picker** (`Who's Watching?`).
- **Zero-Account Cross-Device Sync** — **Cloud-Folder Sync** (`cloudstream-sync.json`, Auto-Sync on Launch & Exit) and **LAN Device Sync (Phone ↔ PC)** with `cssync://` pairing code & QR code. See **[Cross-Device Sync & Airing Calendar](Cross-Device-Sync-and-Calendar)**.
- **Native Biometric App Lock** — Uses Android `BiometricPrompt` (Fingerprint, Face, or Device Credential).
- **4-Digit PIN App Lock** — Liquid Glass keypad overlay (can be combined with Biometric Lock).
- **External Subtitle API Keys** — Optional **OpenSubtitles** and **SubDL** API keys.
