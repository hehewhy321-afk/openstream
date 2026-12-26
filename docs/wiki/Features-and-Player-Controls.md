# Features & Player Controls

## Playback Engine

- **In-Process ART `.cs3` Runtime** — Loads native CloudStream `.cs3` plugins directly inside OpenStream with zero external JVM or Termux setup.
- **Native Media3 ExoPlayer** — Hardware-accelerated 4K / HDR / HLS / DASH / MKV playback with decoder fallback and configurable software decoding.
- **High-Speed Local Proxy (`cs-proxy`)** — Up to **6× parallel HTTP Range prefetching**, HLS rewriting, custom header/referer injection, and `.srt`/`.ass` → WebVTT subtitle conversion.
- **Chained MKV Instant Seek** — Multi-hop `SeekHead → Cues` patcher makes scrubbing multi-gigabyte 4K MKV files fast and reliable.

## Touch Gestures & Player Controls

| Gesture / Control | Action |
|---|---|
| Left-side vertical swipe | Adjust screen **Brightness** (with optional extra brightness mode) |
| Right-side vertical swipe | Adjust **Volume** |
| Horizontal swipe | Smooth **Swipe-to-Seek** with live timestamp preview |
| Double-tap left / right | Skip back / forward (`seekStepSecs`, configurable) |
| Double-tap center | Play / Pause (toggleable via **Double-Tap to Pause**) |
| Hold anywhere on video | **Hold-for-2×** temporary speed boost |
| Lock button | Locks screen; unlock prompt auto-hides after **2 seconds** and reveals on tap |
| Minimize / Home during playback | Automatic **Picture-in-Picture (PiP)** with Rewind, Play/Pause & Forward actions |
| Sleep Timer | Auto-stop after 15, 30, 45, or 60 minutes |
| Audio FX / Night Mode | Dynamic range compression and 5-band equalizer |

## Universal Cast

OpenStream casts both online streams **and** downloaded offline files over your local Wi-Fi:

- **Google Cast / Chromecast** (native MediaRouter + Cast Framework)
- **DLNA / UPnP Smart TVs** (SSDP discovery + SOAP `AVTransport` seek/pause/stop)
- **LAN Local File Proxy** (`/local/{file_id}/video` with HTTP `206 Partial Content` Range streaming & WebVTT subtitles)
- **External Cast Apps** (Web Video Caster, BubbleUPnP, LocalCast, VLC, System Chooser) + one-tap Copy LAN URL

## Offline Downloads & Folder Picker

- Dedicated **Download** button on movies and every episode row (`mode: 'download'` never accidentally starts video playback).
- Full Downloads list with **All / Active / Completed / Failed** filters, live progress bars, **Cancel**, **Retry**, **Delete**, **Clear Failed**, **Play Offline**, and **Cast**.
- Native **Download Folder Picker** in **Settings → General → Download Path** with Android SAF browsing, **App External Downloads** (recommended), **Public `Download/OpenStream`**, **Internal**, and custom path entry.

## Watch Together

Host or join synchronized rooms with friends using **P2P room codes** (`CS-XXXXXX`) or **local Wi-Fi LAN**, compatible with both OpenStream Android and CloudStream Desktop.

## Apple Liquid Glass UI & Stretchy Lava Dock

- Frosted translucent **Liquid Glass** surfaces across 5 themes (`OLED Black`, `Dark`, `Slate`, `System`, `Light`) plus a **Classic Solid** fallback for older devices.
- Floating bottom navigation dock with a **stretchy lava morphing capsule** and smooth compositor-only crossfades.
- Progressive scroll-aware **status-bar blur** on Home and Settings.
