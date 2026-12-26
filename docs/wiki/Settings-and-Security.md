# Settings & Security

OpenStream includes full parity with official CloudStream settings plus mobile-first enhancements organized into five screens.

## General

- **App & Stream Language**, **Prefer Dubbed Audio**, **Startup Screen**, **Hide Down Plugins**, **Confirm Before Exit**.
- **Downloads & System**:
  - **Download Path** — Opens the interactive folder picker sheet (System Folder Browser, App External Downloads, Public `Download/OpenStream` with Android 11+ All Files Access prompt, Private Internal, or manual path).
  - **Download Format** (`MP4` / `TS`), **Parallel Downloads** (`1–4`), **Concurrent Connections**.
  - **Battery Optimization Exemption** — Keeps background downloads and Watch Together alive without OS kills.
- **Networking**:
  - **DNS-over-HTTPS (DoH)**: System, Cloudflare, Google, AdGuard, Quad9.
  - **GitHub Proxy (jsDelivr)**: Rewrites `raw.githubusercontent.com` URLs through `cdn.jsdelivr.net` when blocked.
  - **HTTP Proxy URL**, **Custom User-Agent**, **Allow Insecure SSL**.
- **Links & Legal**: Legal Disclaimer, OpenStream GitHub repository, and OpenStream Wiki.

## Player

- **Defaults & Engine**: `Update Watch Progress`, **Preferred Player** (Built-in Media3 / VLC / mpv), **Wi-Fi & Mobile Data Quality**, **Source Priority** (`Highest Quality`, `Fastest Start`, `HLS First`, `MP4 First`), **Streaming Acceleration** (`Auto` / `Turbo 6×` / `Data Saver`), **Default Resize Mode**, **Default Playback Speed**.
- **HUD & Controls**: Title max chars, hide control names, toggle Resize/Speed/Rotate buttons, real-time clock, player info overlay, auto-rotate to video orientation.
- **Gestures & Behavior**: Auto-PiP on minimize, brightness/volume swipe, swipe-to-seek, double-tap seek, double-tap pause, hold-for-2×, skip OP/Intro toggle, auto-play next episode.
- **Decoders, Audio & Buffer**: Software decoding, Night Mode compressor, ASS/SSA rich subtitle styling, **Live Subtitle Preview**, RAM/disk/length buffer controls, one-tap **Clear Video & Image Cache**.

## Layout & Look

- **Interface Style** (`Liquid Glass` vs `Classic Solid`), **Theme** (`OLED Black`, `Dark`, `Slate`, `System`, `Light`), **Dynamic Accent Color** picker.
- **Posters & Feed**: Poster size, title below poster, show year, show quality badges, show ratings, hero auto-rotate interval, show random button.
- **Search & Details**: Grouped search by provider, live search suggestions, hidden search quality chips (`CAM`, `TS`, `SCR`, etc.), show trailers, show cast in details.

## Updates & Backup

- **Pre-release Updates** toggle & in-app APK updater (`hehewhy321-afk/openstream`).
- **Scheduled Auto-Backup** (`Off` / `Daily` / `Weekly` / `Monthly`) + manual JSON export/import (`openstream-backup.json`).
- **Auto-Download Repo Plugins**, one-tap **Update All Plugins**, **View Runtime Logs**, and **Redo Setup Guide**.

## Accounts & Security

- **Multi-Profile & Kids Mode** — Isolated library, watch history, and collections per profile, with optional **Startup Profile Picker** (`Who's Watching?`).
- **Native Biometric App Lock** — Uses Android `BiometricPrompt` (Fingerprint, Face, or Device Credential).
- **4-Digit PIN App Lock** — Dedicated Liquid Glass keypad overlay (can be combined with Biometric Lock).
- **External Subtitle API Keys** — Optional **OpenSubtitles** and **SubDL** API keys.
