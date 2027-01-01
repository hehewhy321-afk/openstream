# Features & Player Controls

## Playback Engine

- **In-Process ART `.cs3` Runtime** — Loads native CloudStream `.cs3` plugins (including `BasePlugin`, `TmdbProvider`, `TmdbLink`, `CrossTmdbProvider`, and built-in extractor subclasses) directly inside OpenStream with zero external JVM or Termux setup.
- **Native Media3 ExoPlayer (4K HDR→SDR Tone-Mapping)** — Hardware-accelerated 4K / HDR10 / HLG / Dolby Vision / HLS / DASH / MKV playback using `media3-effect` OpenGL ES 3.0 tone-mapping (`BT.2020 PQ/HLG` → `BT.709 / Gamma 2.2`) so 4K HDR movies look crisp and properly lit on `TextureView` without losing the glass HUD. Includes Dolby Vision base-layer fallback and software decoding toggle.
- **High-Speed Local Proxy (`cs-proxy`)** — Up to **6× parallel HTTP Range prefetching**, tuned ExoPlayer `OkHttpClient` 12-connection pool and `DefaultLoadControl` buffering, HLS segment prefetch lookahead (`Turbo: 5`, `Auto: 3`, `Saver: 2`), custom header/referer injection, and `.srt`/`.ass` → WebVTT subtitle conversion.
- **Chained MKV Instant Seek** — Multi-hop `SeekHead → Cues` patcher makes scrubbing multi-gigabyte 4K MKV files fast and reliable.

## Direct Cinema Mobile Player HUD & Gestures

The v2.5+ player restores the crisp, direct mobile cinema HUD:
- **Top Bar:** Single Back button, Speed pill, Rotate, Cast, PiP, and Mini-Player.
- **Center Controls:** Big Rewind 10s / Play-Pause / Forward 10s with direct drag-and-drop scrubber bar and live timestamp bubble.
- **Bottom Action Bar:** `Lock`, `Size`, `Source (N)`, `Audio`, `Subtitles`, `FX`, and `Next` / `Episodes`.
- **Servers Drawer with Quality Filter Pills:** Dynamic **`All`**, **`4K`**, **`1080p`**, **`720p`**, and **`SD`** filter chips plus clear source, quality, and language badges so every available stream is easy to spot.

### 13 Screen Size, Zoom & Aspect Ratio Presets
Tap **Size** in the player (or set your default in **Settings → Player → Default Resize Mode**) to pick or cycle through:
- **Zoom:** `115%`, `125%`, `135%`, `150%`
- **Fit / Fill:** `Fit (Contain)`, `Crop (Cover)`, `Fit Width`, `Fit Height`, `Stretch (Fill)`
- **Aspect Ratios:** `16:9 Widescreen`, `18:9 Full`, `21:9 Cinema`, `4:3 Classic`

### Persistent 50% Default Brightness
Player brightness now starts at **50%** instead of inheriting a dim adaptive system level, and **remembers your chosen brightness** across movies, shows, episodes, quality switches, and orientation changes until you adjust it again (system brightness is restored when exiting the player).

### Touch Gestures & Audio Controls

| Gesture / Control | Action |
|---|---|
| Left-side vertical swipe | Adjust screen **Brightness** (persisted across titles) |
| Right-side vertical swipe | Adjust **Volume** |
| Horizontal swipe | Smooth **Swipe-to-Seek** with live timestamp preview |
| Double-tap left / right | Skip back / forward (`seekStepSecs`, configurable) |
| Double-tap center | Play / Pause (toggleable via **Double-Tap to Pause**) |
| Hold anywhere on video | **Hold-to-Speed** boost (`1.5×`, `2×`, `2.5×`, or `3×`) |
| Lock button | Locks screen; unlock prompt auto-hides after **2 seconds** and reveals on tap |
| Minimize / Home during playback | Automatic **Picture-in-Picture (PiP)** with Rewind, Play/Pause & Forward RemoteActions |
| Sleep Timer | Auto-stop after 15, 30, 45, or 60 minutes |
| Audio FX / Night Mode | Dynamic range compression and 5-band equalizer |

## Zero-Extension Server Mode Player (`v2.7.0`)

When **Server Mode** is active (or when tapping **Watch in Server Mode** as a fallback from Extension Mode), OpenStream launches a dedicated, popunder-shielded web-server player:
- **Vidarium `postMessage` Bridge** (`ready`, `time`, `episode`, `server`, `ended`, `error`, `close` + `quality`/`speed`/`subtitles`/`server`/`state` commands).
- **Cinematic Connecting Overlay** with blurred artwork, elapsed timer, **`Skip server`**, and 22s automatic failover.
- **Servers & Live Health Drawer:** Shows built-in Vidarium servers, live internal server list, custom embed templates, `Success %`, `Avg ms`, per-server Retry, and Retry All.
- **Tone, Quality & Speed Drawer:** `Original`, `SDR Soft`, `HDR Look`, `Warm Cinema`, `Noir B&W`, Brightness/Contrast/Saturation sliders, Quality & Speed overrides, and local **Finish Time** (`Ends 11:30 PM`).
- **Live Watch Progress Sync:** Saves progress to SQLite every 10s so Continue Watching and Watch Stats stay accurate across both modes.

## Apple Liquid Glass UI, Discovery & Stats

- **5-Tab Auto-Hide Liquid Glass Dock** — Frosted translucent navigation (`Home`, `Search`, `Downloads`, `Sources`, `Your stuff`) with scroll-aware auto-hide, **stretchy lava morphing capsule**, dynamic artwork palettes, and progressive status-bar blur.
- **3D Gravity-Tilt Hero & Discovery** — Hero artwork and recap cards subtly tilt with your phone's motion sensor (toggleable in Settings). Includes **Pick a Mood** search cards, **Surprise Me**, and **Short on Time** filters.
- **Mascot Profiles & Watch Stats** — Expressive Face Maker avatars with `"Who's watching?"` switcher, isolated **Kids Mode**, **Most Watched** leaderboard, 7-day watch chart, and habits dashboard.

## Universal Cast & Watch Together

- **Universal Cast:** Google Cast / Chromecast, DLNA / UPnP Smart TVs, **LAN Offline File Range Proxy (`206`)** with WebVTT subtitles, and external cast apps (Web Video Caster, BubbleUPnP, LocalCast, VLC, System Chooser).
- **Watch Together:** Synchronized **P2P (`CS-XXXXXX`)** and **local Wi-Fi LAN** watch parties with live chat and reactions — cross-compatible with [CloudStream Desktop](https://github.com/hehewhy321-afk/cloudstream-desktop).

## More Guides

- **[Downloads & Offline Engine](Downloads-and-Offline-Engine)** — Multi-connection accelerated downloads, Pause/Resume checkpoints, smart retry, and expired-link detection.
- **[Cross-Device Sync & Airing Calendar](Cross-Device-Sync-and-Calendar)** — Zero-account Phone ↔ PC sync and no-login TV/anime episode tracking.
- **[Extensions & Stremio Add-ons](Extensions-and-Stremio-Addons)** — Installing `.cs3` repositories and Stremio add-ons.
