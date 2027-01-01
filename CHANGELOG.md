# Changelog

## 2.7.0 — Zero-Extension Server Mode, Watchly-Style Telemetry Player & Vidarium API

### Added
- **Zero-Extension Server Mode (alongside Extension Mode)** (`crates/cs-core/src/stremio.rs`, `models.rs`, `src-tauri/src/commands.rs`, `src/utils/serverMode.ts`):
  - Users can now skip installing extensions during onboarding or toggle between **Server Mode (Zero-Extension)** and **Extension Mode (.cs3 & Stremio)** anytime from the Home **Source & Discover** sheet or **Settings → Home & Network**.
  - Added Cinemeta-backed `search_web_catalog` and `resolve_imdb_id` commands so Home, Search, and Movie/TV Details all work immediately with **zero extensions installed** while saving Continue Watching and Watch Stats under `"Server"`.
- **Upgraded `ServerModePlayer` (`Vidarium` API + `Watchly`-Style UX)** (`src/components/ServerModePlayer.tsx`, `src/components/ServerModeSettingsSection.tsx`, `MainActivity.kt`):
  - Built-in documented **Vidarium Embed & `postMessage` API** (`ready`, `time`, `episode`, `server`, `ended`, `error`, `close`, plus `play`/`pause`/`seek`/`quality`/`speed`/`subtitles`/`server`/`state` commands).
  - **Cinematic connecting overlay** with blurred artwork, elapsed timer, **`Skip server`**, and 22s automatic failover across healthy servers.
  - **Live server telemetry & auto-pick ranking** (`Success %`, `Avg latency`, per-server Retry, Retry All, Reset Telemetry) persisted locally.
  - **Watchly-style Display Tone & Quality drawer**: `Original`, `SDR Soft`, `HDR Look`, `Warm Cinema`, `Noir B&W`, live Brightness/Contrast/Saturation sliders, Quality & Speed overrides, Subtitles command, and **local Finish Time** (`Ends 11:30 PM`).
  - **Custom Embed Server Templates** (`{id}`, `{imdb}`, `{season}`, `{episode}`) with reorderable priority, Enable/Disable toggles, quality/audio badges, and optional **FebBox Cookie / TorBox API Key** support.
  - **Android WebView Popunder Shield**: Configured `setSupportMultipleWindows(false)` and `javaScriptCanOpenWindowsAutomatically = false` in `MainActivity.kt` to block third-party embed popunder ads while allowing smooth autoplay.
- **1-Tap Server Mode Fallback**: When an `.cs3` extension returns no links or fails extraction in `StreamExtractorModal`, users get a direct **"Watch in Server Mode"** fallback button.

### Tests
- Added Rust test for `AppSettings` Server Mode defaults and `parse_web_catalog_search_json`.
- Added 5 Vitest tests covering `extractImdbId`, `buildVidariumEmbedUrl` (movie/TV/anime), custom template substitution, telemetry-based `rankServersByTelemetry`, `buildDisplayFilterCss`, and `formatFinishTime`.

## 2.6.0 — High-Speed Multi-Connection Downloads, Pause/Resume & Smart Checkpoint Retry

### Added
- **Multi-Connection Accelerated Download Engine** (`crates/cs-core/src/downloads.rs`):
  - Replaced single-stream direct downloads with **parallel HTTP `Range` chunked downloading** (IDM/1DM-style) using configurable `downloadConcurrentConnections` (2–8 parallel workers, dynamic 256 KiB / 2 MiB / 4 MiB chunks, and pre-allocated `.part` files with atomic `.state.json` checkpoints).
  - Replaced sequential 1-by-1 HLS downloading with a **parallel ordered HLS `.m3u8` segment downloader** (concurrent segment fetching via `buffered(concurrency)` with per-segment retries and atomic `.hls.json` checkpoints). Bypassed `ffmpeg -version` probing so Android always runs the fast, resumable Rust HLS engine.
  - Enforced the `maxConcurrentDownloads` concurrency queue with immediate cancellation/pause support for queued tasks.
- **Pause, Resume & Auto-Recovery** (`crates/cs-core/src/downloads.rs`, `db.rs`, `src-tauri/src/commands.rs`, `src/api/tauri.ts`):
  - Added full `paused` status plus `pause_download`, `resume_download`, `pause_all_downloads`, and `resume_all_downloads` commands.
  - Paused downloads preserve `<file>.part` and checkpoint metadata (`.state.json` / `.hls.json`) so resuming picks up at the exact saved chunk/segment without re-downloading already completed bytes.
  - App startup now automatically recovers any leftover `downloading`/`queued` tasks from a previous force-close/kill into `paused` so they can be resumed with one tap.
- **Live Download Speed, ETA & Advanced Downloads UI** (`src/mobile/MobileDownloadsPage.tsx`, `src/utils/downloadGroups.ts`, `src/utils/format.ts`, `src/mobile/MobileSettingsSubPages.tsx`):
  - Added live EWMA **download speed** (`MB/s` / `KB/s`), **ETA**, and **parallel connections badge** (`4×` / `8×`) hydrated in-memory without thrashing SQLite.
  - Added a **Paused** filter chip, **Pause all** / **Resume all** quick header actions, inline **Pause / Resume / Cancel / Retry** buttons on both main cards and the Series Episodes bottom sheet, and a clear **Link expired** warning badge when an upstream stream returns HTTP 401/403/404/410.
  - Updated Settings → Downloads **Concurrent Connections** options to `2`, `4`, `6`, `8`.

### Fixed
- **Smart Failure Retry Preserving Progress & Headers** (`crates/cs-core/src/models.rs`, `db.rs`, `downloads.rs`):
  - Persisted `headers_json`, `referer`, `resumable`, and `expired` in SQLite (via backward-compatible `ensure_column_exists` migrations) so paused or failed downloads retain authentication headers and referer across retries and app restarts.
  - Stopped deleting `.part` files on network failures; `retry_download` now resumes directly from the saved checkpoint unless the task was explicitly cancelled or the server rejects `Range` / changes file size or `ETag`.
  - Sidecar files (`.part`, `.state.json`, `.hls.json`) are now cleaned up only on explicit Cancel, Delete, or automatic offline pruning.

### Tests
- Added Rust integration tests for multi-connection Range integrity, pause/resume without re-fetching completed chunks, failed retry preserving progress and custom headers/referer, expired-link (`410 Gone`) detection, and parallel HLS resume.
- Added frontend unit tests for `formatSpeed`, `formatEta`, and `groupDownloads` `'paused'` status ranking.

## 2.5.0 — CloudStream Movie/TV `TmdbProvider`, Full Stremio Support, Faster Streaming & Direct Cinema HUD (Fixes #1)

### Fixed
- **CloudStream Movie & TV Plugins (`BasePlugin`, `TmdbProvider`, `TmdbLink`, `CrossTmdbProvider`)** (`cs3-runtime`):
  - Moved `registerMainAPI`, `registerExtractorAPI`, `filename`, `__filename`, `openSettings`, and `Manifest` onto `BasePlugin` (matching official CloudStream) — fixing `NoSuchMethodError` across modern `BasePlugin` extensions so secondary providers and custom extractors all register properly.
  - Implemented binary-compatible `com.lagradost.cloudstream3.metaproviders.TmdbProvider`, `TmdbLink`, and `CrossTmdbProvider` (with concurrent season fetching), plus missing `toNewSearchResponseList`, `addActors(List<Pair<Actor, String?>>)`, `addTrailer(List<String>)`, and `addImdbUrl` shims so popular movie/TV extensions (StreamPlay, CineStream, SoraStream, SuperStream, MultiMovies, etc.) load and play cleanly.
  - Added `com.lagradost.cloudstream3.extractors.*` open base classes (`Vidmoly`, `PixelDrain`, `StreamWishExtractor`, `DoodLaExtractor`, `FilemoonV2`, `VidHidePro`, `Filesim`, `LuluStream`, `MixDrop`, `Voe`, `StreamTape`, `Gofile`, `HubCloud`, `GDMirrorbot`, etc.) and common Movie/TV hoster mirror aliases in `BuiltInExtractors.kt` so plugin-local extractor subclasses resolve and load cleanly without `NoClassDefFoundError`.
- **Full Stremio Addon Support** (`crates/cs-core/src/stremio.rs`, `src-tauri/src/commands.rs`, `src-tauri/src/metadata.rs`, `StreamExtractorModal.tsx`):
  - Added **Catalog**, **Search**, and **Meta** support for Stremio addons — enabled Stremio addons now appear directly as a virtual **`Stremio`** source in Home, Source & Discover, and Global Search.
  - Added automatic title→IMDb (`tt...`) ID resolution via Cinemeta when querying Stremio streams from `.cs3` plugins that lack `externalIds.imdb`.
  - Fixed `build_addon_endpoint_url` to preserve `?query` auth/config tokens on manifest URLs.
  - Removed the destructive 2.5s `Range: bytes=0-15` probe that was dropping live HLS, Debrid, WebStreamr, and Nuvio streams.
  - Combined primary + Stremio extraction promises so early auto-play never discards background Stremio streams, and raised early launch delay to 900ms so 1080p/4K servers arrive before playback starts.
  - Added a clear compatibility note in Extensions → Stremio explaining HTTP/HLS/Debrid vs P2P-only torrent addons.
- **Faster Loading, Lower Buffering & Accurate Sources** (`AppContext.tsx`, `MobileHomePage.tsx`, `AndroidNativePlayer.kt`, `crates/cs-proxy/src/server.rs`):
  - Filtered Unified Home provider racing by `supportedTypes` (so movie lookups skip anime-only plugins), tightened title+year scoring (`sourceMatching.ts`), and added direct fallback to native `Stremio` details when Stremio is enabled.
  - Added a 90s freshness window to Home feed caching so switching tabs stays instant.
  - Upgraded ExoPlayer's `OkHttpClient` with a 12-connection pool + retry, tuned `DefaultLoadControl` (`min=15–30s`, `playback=1.5s`, `rebuffer=3s`, `prioritizeTimeOverSizeThresholds`), and bumped `cs-proxy` HLS prefetch lookahead (`Turbo: 5`, `Auto: 3`, `Saver: 2`).

### Changed
- **Restored Direct Cinema Mobile Player Controller** (`VideoPlayer.tsx`):
  - Brought back the crisp, direct mobile player HUD (single Back button, Speed pill, Rotate, Cast, PiP, Mini-player, centered big Rewind 10 / Play / Forward 10, direct scrubber bar with glowing thumb & scrub bubble, and 1-tap bottom action bar: `Lock`, `Size`, `Source (N)`, `Audio`, `Subtitles`, `FX`, `Next`/`Episodes`).
  - Added dynamic **Quality Filter Pills** (`All`, `4K`, `1080p`, `720p`, `SD`) and clean source + quality + language badges inside the **Servers** drawer so every available source and quality is visible at a glance.

## 2.4.1 — 4K HDR→SDR OpenGL Tone-Mapping, Ultrawide Screen Sizes & Persistent Player Brightness

### Fixed
- **4K HDR10 / HLG / Dolby Vision Dark ("Blacky") Playback on Android `TextureView`** (`src-tauri/gen/android/app/build.gradle.kts`, `AndroidNativePlayer.kt`):
  - Added `androidx.media3:media3-effect:1.5.1` and wired `PlaybackVideoGraphWrapper` with `DefaultVideoFrameProcessor` OpenGL ES 3.0 HDR→SDR tone-mapping (`BT.2020 PQ/HLG` → `BT.709 / Gamma 2.2`) so 4K HDR movies look crisp and properly lit while keeping the full WebView glass HUD intact (zero `SurfaceView` hole-punch clipping).
  - Added Dolby Vision base-layer fallback (`MediaCodecUtil.getAlternativeCodecMimeType`) for Profile 4/7/8.1/9 streams and automatic fallback to MediaCodec `KEY_COLOR_TRANSFER_REQUEST` if an exotic GPU raises a `VideoFrameProcessingException` / `GlException`.
  - Logged video track `colorInfo` (`colorSpace`, `colorTransfer`, `isTransferHdr`) in `AndroidNativePlayer` for clean diagnostics.
- **Player Brightness Auto-Decreasing & Not Persisting** (`src/utils/playerBrightness.ts`, `AndroidNativePlayer.kt`, `MainActivity.kt`, `VideoPlayer.tsx`):
  - Defaulted player brightness to **50%** instead of inheriting dim system/adaptive brightness.
  - Persisted the user's chosen brightness across movies, shows, episodes, quality switches, focus changes, and orientation changes (`SharedPreferences` + `localStorage`), keeping it locked until the user adjusts it again (while still restoring system brightness when exiting the player).
  - Eliminated the async poll race between `set_brightness` and the 150ms native snapshot ticker.

### Added
- **13 Screen Size, Zoom & Aspect Ratio Presets** (`src/utils/videoResize.ts`, `VideoPlayer.tsx`, `MobileSettingsSubPages.tsx`, `AndroidNativePlayer.kt`):
  - Added ultrawide zoom presets (`115%`, `125%`, `135%`, `150% Zoom`), fit/fill modes (`Fit`, `Crop`, `Fit Width`, `Fit Height`, `Stretch`), and aspect ratios (`18:9 Full`, `21:9 Cinema`, `16:9 Widescreen`, `4:3 Classic`) with a dedicated player **Screen Size** picker sheet, **Cycle Next** button, on-screen toast feedback, and matching Settings defaults.

## 2.4.0 — Zero-Account Cross-Device Sync, Airing Calendar & Real-Time Plugin Health

### Added
- **Zero-Account Cross-Device Sync (Desktop v0.3.0 Wire-Compatible)** (`crates/cs-core`, `crates/cs-proxy/src/lan_sync.rs`, `src/components/SyncSettingsSection.tsx`):
  - **Shared `BackupBundle` v2 Schema** & non-destructive **latest-`updated_at`-wins** `merge_sync_bundle` engine across profiles, repositories, library, watch history, and custom collections.
  - **Two-Way LAN Device Sync (`cssync://<ip>:<port>/<pin>`)**: PIN-protected `GET /sync/bundle` and `POST /sync/push` endpoints on `cs-proxy`, live QR code hosting (`qrcode`), camera QR scanner (`BarcodeDetector`), **Apply Peer Updates**, and **Sync With Peer**.
  - **Cloud-Folder Sync**: Atomic `cloudstream-sync.json` sync via SAF folder picker, **Use App Folder** preset (Android 11+ Scoped Storage friendly), **Sync Now**, and **Auto-Sync on Launch & Exit**.
- **Airing Calendar & New Episode Tracker** (`src-tauri/src/metadata.rs`, `src/components/AiringCalendarModal.tsx`):
  - Aggregates up to 24 ongoing TV series & anime from the active profile's Library & Watch History via TVMaze (`nextepisode` + `<48h` `previousepisode` flagged `NEW`) with AniList GraphQL fallback for anime.
  - Filter pills (**All Upcoming**, **New / Today**, **This Week**, **Reminders**), **Remove / Hide** show with restore counter, **Reminder Options** sheet (**On air date**, **1 day before**, **Custom date**, **Remove**), and green `newEpisodesCount` badge on Calendar & **Your stuff** dock icon.
- **Plugin Health Status Chips** (`list_plugin_statuses`, `MobileExtensionsPage.tsx`, `MobileHomePage.tsx`):
  - Compact `Working`, `Extractor`, `Loading`, `Error` (+ inline reason & **Retry**), and `Disabled` chips on every installed plugin card and in Home's **Source & Discover → Installed sources** grid.

### Fixed
- **Plugin Initialization (`InvocationTargetException`) & Real-Time State**: Unwrapped `InvocationTargetException` in `AndroidCs3Loader.kt` & `RpcDispatcher.kt`, preserved partially registered providers, added DEX fallback `MainAPI` discovery, emitted `plugins-loaded` incrementally during startup, and updated Extensions optimistically in the background without full-screen reload spinners.
- **Add Repository Keyboard Overlap**: Repositioned the **Add Repository** dialog (`pt-[14vh]`) so the input stays cleanly above the Android soft keyboard.
- **Sync Deserialization Compatibility**: Added `deserialize_null_default` on `BackupBundle.settings` and detailed peer error reporting.

## 2.3.0 — Faster Streaming & Details, Grouped Downloads, Apple Glass Nav, Player & History Polish

### Added
- **Grouped Downloads Engine & Poster Persistence (`src/utils/downloadGroups.ts`, `crates/cs-core`)**: Added `poster_url` column migration to SQLite `downloads` table, persisted poster URLs from `StreamExtractorModal` & smart auto-downloads, and grouped downloaded titles cleanly with natural episode sorting (`S1E2`, `Episode 5`, `1x02`) and automatic poster lookup/caching.
- **Single-Row Watch Progress Removal (`delete_watch_progress`)**: Added backend SQLite delete helper and Tauri command to remove individual entries from Continue Watching / watch history.
- **Continue Watching `⋮` Action Sheet (`src/mobile/MobileHomePage.tsx`)**: Tapping the 3-dot button on any **Pick up where you left off** card now opens an expressive action sheet with **Resume watching**, **View details & episodes**, **Mark as watched**, **Save / Remove from Library**, and **Remove from Continue Watching**.

### Changed
- **Minimal Grouped Downloads Screen (`src/mobile/MobileDownloadsPage.tsx`)**: Redesigned with a compact single-line storage bar, slim filter chips (`All`, `Active`, `Ready`, `Failed`), compact active progress rows, **one minimal poster card per movie/series** (no raw filesystem paths), and a **Series Episodes Bottom Sheet** with **Play next**, per-episode Play/Cast/Retry/Delete, and **Delete all**.
- **Apple Liquid Glass Bottom Navigation (`src/mobile/MobileBottomNav.tsx`, `src/index.css`)**: Upgraded the floating dock to `.cs-apple-glass-dock` with frosted translucent layering, specular top highlight, `blur(30px) saturate(210%)`, crisp light-mode styling, and frosted active capsule pills (`.cs-apple-glass-pill-active`) with accent-tinted icons.
- **Video Player Top Bar (`src/components/VideoPlayer.tsx`)**: Removed the duplicate top-left `ChevronDown` minimize button so only a single back arrow (`ArrowLeft`) is shown; minimizing remains available via Android Back and the `Playback` settings sheet.

### Performance
- **Faster Streaming Startup (`AndroidNativePlayer.kt`, `StreamExtractorModal.tsx`)**: Scoped heavy `MatroskaSeekExtractorsFactory` and 2 MB MPEG-TS timestamp search strictly to local downloaded files (`/` and `file://`), using fast `DefaultExtractorsFactory` for HTTP proxy streams; lowered `DefaultLoadControl` playback thresholds (`bufferForPlaybackMs = 250`, `bufferForPlaybackAfterRebufferMs = 900`) and reduced auto-play fallback delay from `750ms` to `300ms`.
- **Smooth Details Opening & Reduced IPC Load (`MainActivity.kt`, `AppContext.tsx`, `MobileDetailsPage.tsx`)**: Switched the tilt sensor to `SENSOR_DELAY_UI`, paused sensor IPC completely while video playback is active, raced up to 6 providers in `openUnifiedItem` with a 10-minute match cache and `3200ms` deadline, added 5-minute LRU caches + frame-1 hero preview rendering on Details, and deferred smart recommendation fetches by `500ms`.

### Highlights Included Since v1.1.0
This is the first tagged GitHub release since `v1.1.0` and also ships everything from `v2.0.0`–`v2.2.0`:
- **`v2.2.0` — 5-Tab Auto-Hide Navigation, 3D Tilt & Offline Seek Fix**: Promoted **Downloads** to its own primary tab with scroll-aware auto-hide chrome, added native 3D gravity-tilt parallax on Home & Stats, fixed offline MKV/TS download seeking (`MatroskaSeekRecovery.kt`), added search poster history, expanded Watch Stats (Most watched, 7-day chart, habits), and aligned 19+ Settings options.
- **`v2.1.0` — Material 3 Expressive Overhaul (All 22 Screens)**: Bundled 15 OFL/Apache expressive fonts (`public/fonts/`), introduced Mascot Character Avatars & Face Maker, redesigned the 4-step Welcome flow & full-screen `"Who's watching?"` picker, added persistent artwork palettes, likes-aware recommendations, mood cards with blended poster art, and Bento Settings.
- **`v2.0.0` — Expressive Redesign, APK Shrink & Stremio Add-ons**: Shrunk release APK from `37.69 MB` → `~16 MB`, added dynamic artwork color tinting, floating mini-player strip, Watch Stats & Surprise Me / Short on Time tools, Smart Auto-Downloads, and Stremio add-ons support.

## 2.2.0 — 5-Tab Auto-Hide Navigation, 3D Tilt Hero, Offline Seek Fix, Rich Stats & Expanded Settings

### Added
- **Offline Download Seeking Fix (`MatroskaSeekRecovery.kt` & `AndroidNativePlayer.kt`)**: Added EBML `SeekHead`/`Cues` recovery for downloaded MKV files plus `LocalTsSeekMap` (188-byte MPEG-TS sync alignment), `LocalMkvClusterSeekMap`, and `ConstantBitrateSeekMap` fallbacks for local `file://` downloads, plus `SeekParameters.CLOSEST_SYNC` and HLS `.ts` extension correction in `crates/cs-core/src/downloads.rs`.
- **Native 3D Gravity-Tilt Parallax (`MainActivity.kt` & `src/index.css`)**: Added a lifecycle-aware gravity/accelerometer listener driving `--cs-tilt-x` and `--cs-tilt-y` CSS vars for smooth 3D hero depth and glossy Stats recap cards (zero React re-renders, respects reduced motion & toggle).
- **Scroll-Aware Auto-Hide Chrome (`src/utils/chromeScroll.ts`)**: Automatically tucks away the floating bottom navigation bar and screen-level FABs (`Source & Discover`, `Network stream`) when scrolling down and reveals them smoothly when scrolling up.
- **Search Poster History (`src/mobile/MobileSearchPage.tsx`)**: Remembers clicked search results with poster thumbnails (up to 12, deduped, individually removable) above recent query chips.
- **Expanded Rich Watch Stats (`src/utils/watchStats.ts` & `src/components/WatchStatsModal.tsx`)**: Added **Most watched** ranked leaderboard (clickable top 5 with posters), **Last 7 days** bar chart, **Watch habits** 2×2 bento cards (streak / best streak, avg/active day, completion rate, peak time of day), and a 4th glossy recap card.
- **Aligned `Ivorisnoob/OpenStream` Settings (`src/mobile/MobileSettingsSubPages.tsx` & `crates/cs-core/src/models.rs`)**: Added Volume Boost (up to 300% via `LoudnessEnhancer`), Keep Playing in Background, Auto-Hide Controls delay, Hold-to-Speed rate, Navigation Bar style (`Floating pill` / `Pinned bar`), Auto-hide nav on scroll, 3D Hero Tilt toggle, Haptic feedback, Ignore safe areas, Home sections visibility (`hiddenHomeRows`), Source search order (`All at once` / `In order`), Wi-Fi-only & Charging-only downloads, Auto-delete watched mode, Warn before mobile data stream, Cache size limit, Preload artwork, Clear local cache, Pause watch history, New episode notifications, and Clear watch history.

### Changed
- **5-Tab Stacked Navigation Bar (`src/mobile/MobileBottomNav.tsx`)**: Promoted **Downloads** into its own primary tab (`Home`, `Search`, `Downloads`, `Sources`, `Your stuff`) with text labels placed neatly under every icon, balanced padding/gaps, optional pinned style, and haptic taps.
- **Home Screen (`src/mobile/MobileHomePage.tsx` & `src/components/HomeFilterModal.tsx`)**: Removed redundant top-bar Source & Discovery pill, added minimal 3D-tilt full-bleed hero, redesigned **Pick up where you left off** into a centered 3-card left+right peek deck with live swipe drag and per-card artwork tint, and rebuilt **Source & Discover** and **Filters** popups as clean, minimal M3 Expressive bottom sheets preserving all options.
- **Global Scrollbar Removal & Single Search Clear (`src/index.css`)**: Hidden scrollbars across every screen and removed the duplicate native `type="search"` clear `X` button across Search, History, and Settings.
- **Your stuff (`src/mobile/MobileLibraryPage.tsx`)**: Placed a prominent **Your stats** banner card directly below **Watched lately**.
- **Settings Sub-Screens (`src/mobile/MobileSettingsPage.tsx` & `src/mobile/MobileSettingsSubPages.tsx`)**: Removed duplicate horizontal padding and nested scroll containers, added centered responsive `max-w-[680px]` layout with generous row breathing room and category badge headers.

## 2.1.0 — Pixel-Faithful Material 3 Expressive Overhaul (All 22 Screens)

### Added
- **Bundled OFL/Apache Expressive Typography (`public/fonts/`, 338 KB)**: Bundled `app_sans.ttf` (variable Google Sans Flex), `numerals.ttf` (Shrikhand display numerals), and 13 authentic genre display fonts (`GenreAnime`, `GenreAction`, `GenreComedy`, `GenreDrama`, `GenreScifi`, `GenreRomance`, `GenreHorror`, `GenreMystery`, `GenreCrime`, etc.) with license files.
- **Mascot Character Avatars & Face Maker (`src/components/MascotAvatar.tsx`)**: 6 expressive geometric mascots (`Heart`, `Bear`, `Cat`, `Star`, `Clover`, `Cloud`) × 6 pastel color themes (`Rose`, `Mint`, `Sky`, `Gold`, `Lavender`, `Peach`) encoded cleanly in `avatarEmoji` (`face:<shape>:<colorId>`).
- **4-Step Expressive Welcome Flow (`OnboardingGuideModal.tsx`)**: Dynamic mascot-colored `HELLO → YOU → LOOK → HEY` onboarding with cast of 4 mascots, live Face Maker & Name picker, Theme Look previews, Dynamic Artwork toggle, DoH quick picker, optional 1-tap starter `.cs3` plugins, and celebratory `Hey, <Name>!` screen.
- **Full-Screen `"Who's watching?"` Profiles (`ProfileSwitcherModal.tsx`)**: Tinted gradient header, huge centered mascot portraits, PIN prompt, Kids Mode, and **`Manage profiles`** editor.
- **Interactive Feedback & Persistent Artwork Palette (`src/utils/artworkColor.ts`)**: Persisted dominant RGB colors in `localStorage` (`cs_art_color_v1`) so titles open in their own palette on frame 1, plus `Did you like it?` thumbs up/down persistence powering Home match recommendations.

### Changed
- **Home**: Replaced top-right icons with Settings + `MascotAvatar` profile button, upgraded **Pick up where you left off** to a true 3D stacked swipeable peek deck with `🏁 one more and you're caught up` badge and `⋮` menu, upgraded **Top 10 this week** to Shrikhand pastel numerals, and wired likes-aware **You might love these**.
- **Details**: Sticky artwork-tinted top bar on scroll, featured current episode hero card with **`See all N episodes`** toggle, **`Did you like it?`** feedback card, alternating organic cast shapes, outlined genre/`By Director` chips, and **Trailers** card.
- **Player**: Expressive artwork-tinted pastel **`Play/Pause`** pill flanked by rounded-square `↺10` / `↻10`, tall vertical pill scrubber thumb, live `Ends at HH:MM` clock, and a 2-column Bento **`Playback`** settings sheet (`Subtitles | Audio | Quality | Speed | Source | Episodes | Audio FX | Mini player`).
- **Search & Genre**: Blended **real poster artwork** inside every **`Pick a mood`** card with authentic OFL genre fonts, connected segmented type bar, **`Best match`** landscape hero card above the 3-column results grid, and editorial full-bleed **`GenreBrowseModal`** pages.
- **Bento Settings, Saved, History & Downloads**: Rebuilt `MobileSettingsPage.tsx` as a 2-column expressive bento grid with vibrant mascot profile hero card and keyword search; added giant scalloped indigo empty states for **Saved** & **Downloads**; upgraded **History** with search, filter pills, date groups (`Today`, `Yesterday`, `Earlier`), and wavy progress bars overlaid directly on thumbnails.

## 2.0.0 — Expressive Redesign, APK Shrink, Mini-Player, Watch Stats, Smart Downloads & Stremio Sources

### Added
- **Dynamic Artwork Color Engine (`src/utils/artworkColor.ts`)**: Extracts dominant poster hues (via local image proxy + 24×24 canvas clustering with LRU cache) to dynamically tint **Home**, **Details**, **Can't Decide?**, and the **Floating Mini-Player**, toggleable under **Settings → Layout & Look → Dynamic Artwork Tinting**.
- **Expressive UI Redesign & 4-Tab Capsule Dock**:
  - Streamlined floating capsule navigation dock with 4 primary tabs (**Home**, **Search**, **Sources**, **Your stuff**) featuring an expanding active pill.
  - **Home Screen**: Full-bleed hero with artwork tint, top brand header with **Stats**, **Upcoming**, and **Settings** circular pills, stacked **Pick up where you left off** cards with 12-petal scalloped play badges, **`can't decide?`** & **`short on time?`** discovery cards, **You might love these** (`XX% match` badges), **Top 10 this week** ranked shelf, and automatic Discover catalog fallback when no `.cs3` plugins are installed yet.
  - **Details Screen**: Full-bleed vertical artwork dissolving into the dynamic artwork palette, giant pastel Resume/Watch pill with embedded progress bar, circular action row (**Save**, **Download**, **Seen it**, **Trailer**, **Cast**), and animated wavy episode progress bars (`WavyProgressBar`).
  - **Search Screen ("Pick a mood")**: Expressive search header + illustrated full-width **Anime** and 2-column genre mood cards (**ACTION**, **COMEDY**, **Drama**, **Sci-fi & fantasy**, **Romance**, **HORROR**, **Mystery**, **Crime**) opening dedicated `GenreBrowseModal` pages.
  - **Library → "Your stuff" Hub**: Weekly watch-time summary, 3 colored bento shortcut tiles (**Saved**, **Downloads**, **History**), custom **Your lists**, and **Watched lately** rows with animated wavy progress bars.
- **In-App Floating Mini-Player**: Minimize active video playback (`ChevronDown` button or Android Back) seamlessly into the floating bottom capsule dock (with artwork tint, thumbnail, progress bar, Play/Pause, Close `×`, and one-tap restore) while native Media3 ExoPlayer audio keeps playing underneath (`AndroidNativePlayer.kt` `"set_minimized"` command).
- **Discovery, Stats & Calendar Modals**:
  - **`can't decide?` (`SurpriseMeModal.tsx`)**: Full-screen artwork-tinted swipeable poster card deck with `Anything | A movie | A series` segmented filter.
  - **`short on time?` (`ShortOnTimeModal.tsx`)**: Scalloped minute dial with live `Done by HH:MM` clock and draggable waveform tick ruler (`15m`–`3h`) filtering resume items and movies.
  - **Watch Stats (`WatchStatsModal.tsx`)**: Swipeable Wrapped-style stat cards with PNG **Share this card** export and category watch-time breakdown computed locally from SQLite.
  - **Upcoming Calendar & Reminders (`UpcomingCalendarModal.tsx`)**: Next-episode air dates from TVMaze for Library series with local SQLite reminder toggles.
- **Smart Downloads Execution**: Auto-deletes watched downloads at `≥ 90%` when enabled, auto-queues upcoming unwatched episodes at `≥ 85%` on non-cellular connections, plus **Offline Storage Limit** (`2 / 5 / 10 / 25 GB`) and **Clean Up Watched Downloads Now** in Settings.
- **Stremio HTTP Add-on Engine & Auto-Reconciled Starter Catalog**:
  - Native Rust Stremio add-on support (`crates/cs-core/src/stremio.rs`) for `stremio://` / `manifest.json` direct HTTP/HLS streams and subtitles with 16-byte Range liveness probing (torrent-only entries skipped).
  - Bundled + remote `starter-sources.json` reconciled automatically by `versionCode` (`crates/cs-core/src/starter_catalog.rs`).
  - Parallel cross-provider matching in `openUnifiedItem`, parallel Stremio resolution in `StreamExtractorModal`, and new **Stremio** tab + **Sync Starter Catalog** in **Sources**.

### Changed
- **APK Size Reduction**: Added Rust `[profile.release]` optimizations (`opt-level = "z"`, `lto = "thin"`, `codegen-units = 1`, `strip = "symbols"`, `panic = "abort"`) in `Cargo.toml`, enabled `packaging.jniLibs.useLegacyPackaging = true`, and added `androidResources.localeFilters` in `build.gradle.kts` (while preserving `isMinifyEnabled = false` for `.cs3` plugin compatibility).
- **Android Back Handling**: Closing any full-screen modal (`GenreBrowse`, `Stats`, `Upcoming`, `ShortOnTime`, `Can't decide`) and minimizing an active fullscreen video player now precede tab navigation and exit confirmation.

## 1.1.0 — Quick Setup Redesign, Butter-Smooth Navigation, Scrubber Fix & Full Layout Settings

### Added
- **High-Craft Quick Setup & Plugin Installer Redesign**:
  - Full-bleed safe-area mobile layout with OpenStream emblem, animated 3-segment capsule progress bar, and crisp typography.
  - **Step 1 (Appearance):** 5 visual theme preview cards (`OLED Black`, `Dark`, `Slate`, `System`, `Light`) + quick Accent Color swatches.
  - **Step 2 (Network & Privacy):** Icon-badged DoH cards with `Recommended` Cloudflare 1.1.1.1 badge.
  - **Step 3 (Add Extensions):** New **Recommended Starter Spotlight Card**, clean repo selector pills, integrated search bar + category chips, high-contrast plugin cards with colored initials fallback, and live installed badge.
- **Expanded Accent Color Palette & Custom Color Picker**:
  - Added 12 curated swatches including **Pure White**, **Slate Silver**, **Cool Grey**, **Gold**, **Apple Blue**, **Cyan**, **Mint**, **Emerald**, **Crimson**, **Rose**, **Violet**, and **Orange**.
  - Added a **Custom Color Selector** with native color wheel picker (`<input type="color">`) and live `#HEX` input + **Apply**, backed by automatic WCAG foreground text contrast (`--accent-brand-fg`).
- **Hero Auto-Rotate Control**: Added `Off / 4s / 8s / 15s` pills under **Settings → Layout & Look**.

### Fixed
- **Video Player Progress Bar Dragging**: Replaced the hidden range input with a direct touch/pointer scrubber (`touch-none`, enlarged thumb, live floating timestamp preview) and stopped touch event propagation on the bottom bar so swipe gestures never hijack timeline sliding.
- **Duplicate Top-Right FX Button Removed**: Removed the redundant top-right Audio FX button in the mobile player header (kept the single bottom-bar `FX` button).
- **Butter-Smooth 120fps Navigation Dock & Tab Transitions**: Replaced the remounting lava animation and whole-page scaling with a persistent GPU-composited sliding dock indicator, lighter glass blur (`16px`), CSS `contain: layout style paint`, and a featherweight opacity-only tab crossfade.
- **All Layout & Look Settings Now Working Live**:
  - Wired **Poster Size** (`Compact` / `Standard` / `Large`), **Show Ratings** (`★` badges + Details rating guard), **Show Release Year** (with fallback title year parsing), **Poster Title Below Card** (fixed missing `relative` positioning on Library cards), **Show Quality Badges** (including Collections), **Hero Auto-Rotate**, and upgraded live **Search Suggestions** (recent searches + watch history + library + cached home feed titles).
- **Play Protect & Manifest Hardening (aligned with OpenChord)**:
  - Removed high-risk `MANAGE_EXTERNAL_STORAGE` permission, capped `WRITE_EXTERNAL_STORAGE` at API 28, added `android:appCategory="video"` and `network_security_config.xml`, and switched quick download presets to zero-permission **App External Downloads** & **App External Movies** (plus CI Base64 + `keytool -list` signing verification).

## 1.0.0 — OpenStream Launch (Stretchy Lava Dock, Native Folder Picker & Full Rebrand)

### Added
- **Rebranded to OpenStream (`dev.openstream.mobile`)**:
  - New standalone app identity (`OpenStream`, package ID `dev.openstream.mobile`, version `1.0.0`), `openstream_lib` native library, `openstreamrepo://` deep-link support alongside `cloudstreamrepo://` & `cs3repo://`, and updated GitHub Releases updater targeting `hehewhy321-afk/openstream`.
  - Adopted the signature blue/white play-waves launcher logo from `cloudstream-desktop` across all Android `mipmap-*` densities and adaptive icons (`#0B0E14` dark background).
  - Updated all in-app About, GitHub Repository, Wiki, Legal Disclaimer, backup filename (`openstream-backup.json`), and Biometric Lock strings to OpenStream.
- **Native Android Download Path Folder Picker (`AndroidStorageHelper.kt`)**:
  - Clicking **Settings → General → Download Path** now opens an interactive Apple Liquid Glass **Download Folder** sheet.
  - Supports the native Android system folder browser (`ACTION_OPEN_DOCUMENT_TREE` with SAF path resolution via `SafPathResolver`), Android 11+ **All Files Access** permission prompt (`MANAGE_EXTERNAL_STORAGE`), 3 quick presets (**App External Downloads**, **Public `Download/OpenStream`**, **App Internal Downloads**), and inline custom path input.
  - Added JUnit tests for `SafPathResolver.treeUriToPath`.
- **OpenStream Wiki, SEO README & Auto-Release Pipeline**:
  - Added full documentation suite in `docs/wiki/` (`Home`, `Quick-Start-Guide`, `Features-and-Player-Controls`, `Settings-and-Security`, `ISP-Bypass-and-Troubleshooting`, `Why-OpenStream`).
  - Rewrote `README.md` with SEO-focused overview and a **Why OpenStream instead of CloudStream?** feature comparison table.
  - Updated `.github/workflows/release.yml` to run full CI checks, support optional release signing secrets, publish versioned `OpenStream-v*-arm64.apk` + `.sha256` checksums, and automatically attach release notes extracted from `CHANGELOG.md`.

### Improved
- **Stretchy Lava Morphing Dock & Liquid Tab Crossfade**:
  - Replaced the shakey horizontal tab slide with a smooth, GPU-composited **stretchy lava / liquid glass morphing capsule** (`.liquid-glass-lava--moving`) inside the floating bottom dock (`MobileBottomNav`) paired with a gentle scale/opacity crossfade (`.cs-tab-liquid-in`) that respects `prefers-reduced-motion` and never traps `z-50` modals behind the dock.

## 0.2.12 — Official CloudStream Settings Parity, App Lock & Apple Navigation Polish

### Added
- **Official CloudStream Settings Parity (30+ Backward-Compatible Settings)**:
  - **General**: App language (`appLocale`), concurrent download connections (`downloadConcurrentConnections`), download path picker, **GitHub jsDelivr Proxy** toggle (`useGithubProxy`) rewriting `raw.githubusercontent.com` URLs for faster/unblocked repo & plugin downloads, and Android **Battery Optimization Exemption** status & one-tap request.
  - **Player**: `updateWatchProgress`, **Source Priority** (`quality` / `speed` / `hls_first` / `mp4_first`) wired into `StreamExtractorModal` sorting and auto-selection, `playerTitleMaxChars`, `hidePlayerControlNames`, `assSubtitlesRichStyle`, individual HUD visibility toggles (`showResizeButton`, `showSpeedButton`, `showRotateButton`, `showRealTimeClock`), native **Auto-Rotate to Video Orientation** (`autoRotateVideo`), **Skip OP/Intro** guard (`enableSkipOp`), `doubleTapToPause`, and configurable RAM/disk video buffers (`videoBufferRamMb`, `videoBufferDiskMb`) plus one-tap **Clear Video & Image Cache**.
  - **Layout & Look**: `posterTitleBelow`, `showPosterYear`, **Advanced Grouped Search** (`advancedSearchGrouped` horizontal provider rows), **Search Suggestions** (`searchSuggestionsEnabled` live history dropdown), `showTrailers`, `showCastInDetails`, `showRandomButton`, and **Hidden Search Quality** filter chips (`hiddenSearchQualities`).
  - **Updates & Backup**: `includePrereleaseUpdates`, scheduled **Auto-Backup** (`autoBackupFrequency` via `maybe_run_auto_backup`), `autoDownloadPlugins`, and one-tap **Update All Plugins**.
  - **Accounts & Security**: Native Android **`BiometricPrompt` App Lock** (`AndroidSecurityHelper.kt`, `biometricLockEnabled`), **4-digit PIN App Lock** overlay with numeric keypad (`appLockPin`), **Startup Profile Picker** (`Who's Watching?`, controlled by `skipStartupProfileSelect`), **OpenSubtitles** & **SubDL** API key fields, Legal Disclaimer modal, and GitHub/Wiki links.
- **Apple Navigation & Scroll-State Polish**:
  - GPU-composited sliding **Apple Liquid Glass lens** capsule (`.liquid-glass-lens`) behind the 5 bottom-nav tabs with spring easing (`--spring-glass`) and subtle active icon scale pop.
  - Directional compositor-only **tab transitions** (`.cs-tab-enter-right` / `.cs-tab-enter-left`) and **page push-in transitions** (`.cs-page-push-in`) for Details and Settings sub-pages, respecting `prefers-reduced-motion`.
  - Progressive scroll-aware **top status-bar blur** (`.home-status-blur`) using `backdrop-filter: blur(22px) saturate(185%)`, theme-matched `color-mix(in oklab, ...)` tint, and soft bottom mask fade on Home and Settings (with `Classic Solid` fallback).

### Fixed
- **Transition Stacking Context**: Changed tab/page transition animations to `animation-fill-mode: backwards` ending at `transform: none` so active tabs do not trap `z-50` modals/sheets behind the `z-40` bottom navigation dock.
- **Settings Status-Bar Overlap**: Added the scroll-aware `.home-status-blur` overlay to `MobileSettingsPage` so scrolled rows fade cleanly beneath the phone status bar instead of colliding with system icons.

### Testing
- Expanded **Vitest** (`src/__tests__/mobile.test.ts`, 17/17 passing) to cover `applySourcePriority`, `truncateTitle`, `shouldHideSearchItemByQuality`, `getTabDirection`, and `sourcePriority` auto-selection.
- Expanded **Rust tests** (`crates/cs-core/tests/core_tests.rs`, 45/45 passing across workspace) to assert defaults for all new official `AppSettings` fields and verify `apply_github_proxy` URL rewriting.

## 0.2.11 — Auto-PiP, Downloads Fix, Universal Cast, Official Parity & Apple Liquid Glass UI

### Fixed
- **Auto Picture-in-Picture (PiP) on Direct Minimize**: Automatically enters floating PiP when leaving the app during playback via Android 12+ `setAutoEnterEnabled(true)` and `onUserLeaveHint()` fallback for older Android versions, with clamped video aspect ratio and native `RemoteAction` controls (`Rewind 10s`, `Play/Pause`, `Forward 10s`).
- **Downloads Flow & Offline Playback**:
  - Fixed the Details **Download** button opening video playback instead of a download source picker (`mode: 'download'` with `Download Best Quality` quick button and explicit `Download` actions on every movie and episode row).
  - Rebuilt the mobile Downloads screen with full Desktop parity+: `All / Active / Completed / Failed` filter pills, live progress bars, `Cancel`, `Retry`, `Delete`, `Clear Failed`, `Play Offline`, and `Cast` buttons directly in the main list.
  - Updated `DownloadManager` to dynamically reuse updated DoH/proxy/SSL HTTP clients, fall back to HLS segment download when a server serves `mpegurl` content-type without `.m3u8`, and support retrying failed/cancelled downloads.
  - Bypassed the loopback proxy for local file paths in `VideoPlayer` and enabled `DefaultDataSource` / `Uri.fromFile` playback in Media3 ExoPlayer.
- **Player Lock 2-Second Auto-Hide**: The locked screen's **Unlock** button and lock hint now automatically hide after 2 seconds and cleanly toggle back into view on screen tap.
- **Cast Proxy Routing**: Deduplicated the `/subtitle/{sub_id}` Axum route (stripping optional `.vtt` suffixes cleanly) and fixed `gestureRef.current?.mode` TypeScript check in `VideoPlayer`.
- **Floating Glass Pills Layering**: Placed `.liquid-glass*` rules inside `@layer components` so Tailwind v4 `fixed` positioning utilities apply properly to floating FABs, Sort pills, and Bookmark pills.

### Added
- **Universal Cast Engine (`AndroidCastManager`, `CastOptionsProvider`, `CastSheetModal`)**:
  - Native **Google Cast / Chromecast** discovery and playback via `play-services-cast-framework` + `MediaRouter` with LAN WebVTT subtitles.
  - **DLNA / UPnP Smart TV** discovery via SSDP `M-SEARCH` and SOAP `AVTransport` playback/seek/pause/stop controls.
  - **LAN Offline File Casting** (`/local/{file_id}/video` with HTTP `Range` / `206 Partial Content` and CORS) and **LAN Subtitle Casting** (`/subtitle/{sub_id}.vtt`).
  - External cast app launcher (Web Video Caster, BubbleUPnP, LocalCast, VLC, System Chooser) plus one-tap **Copy LAN Stream URL** for Smart TV browsers.
  - Wired Cast buttons into Details, Downloads (offline files), and the mobile VideoPlayer top bar.
- **Official CloudStream Feature Parity & Advanced Upgrades**:
  - **Player Gestures & Controls**: Hold-for-2x Speed (long-press), horizontal Swipe-to-Seek with live time preview, configurable Double-Tap Seek, Sleep Timer (`15m–60m`) with live countdown badge, Orientation toggle button, mobile Audio FX / 5-band EQ drawer access, Software Decoding toggle, and configurable ExoPlayer buffer length.
  - **Details Page**: Watch Trailer button, episode search filter & sort order toggle (oldest/newest), per-episode watched progress bars, and `Add to Collection` directly from the Save sheet.
  - **Library & Search**: Item count badges on Library status pills, interactive Custom Collection viewer (open, play, remove items), and `Clear All` recent search history button.
  - **Home Carousel Accessibility**: Added Pause/Play toggle control alongside hero pagination dots.
  - **Settings Expansion**: Added 12 backward-compatible settings (`autoPipOnMinimize`, `swipeBrightnessVolume`, `swipeToSeek`, `doubleTapToSeek`, `holdForSpeedup`, `softwareDecoding`, `extraBrightness`, `mobileDataQuality`, `videoBufferLengthSecs`, `showPlayerInfo`, `accentColor`, `glassStyle`), dynamic **Accent Color Picker** (Gold, Apple Blue, Crimson, Emerald, Violet, Orange), **Live Subtitle Preview**, **View Runtime Logs**, and **Redo Setup Guide**.
- **Apple Liquid Glass UI Redesign**:
  - Theme-aware frosted translucent Liquid Glass design system (`dark`, `amoled`, `slate`, `light`) with directional specular rim highlights, subtle inner glow, progressive `in oklab` gradients, spring easing (`linear(...)` with cubic-bezier fallback), and reduced-motion support.
  - Detached floating capsule navigation dock (`MobileBottomNav`) with active glass highlight and icon + micro-label layout.
  - Lightweight `.liquid-glass-card` (no heavy per-card blur) to maintain smooth 60–120fps scrolling on Android WebView, plus a `Classic Solid` toggle under **Settings → Layout & Look**.

### Testing & CI/CD
- Added **Vitest** unit test suite (`src/__tests__/mobile.test.ts`) covering local path detection, download vs play auto-play gating, 2-second lock prompt auto-hide timing, accent hex validation, and stream quality selection.
- Extended **Rust tests** (`cs-core` & `cs-proxy`) covering new mobile settings backward compatibility, `DownloadManager::retry_download`, LAN local-file HTTP `206` Range casting, and LAN `.vtt` subtitle conversion.
- Added **Android JUnit tests** (`MobileUnitTests.kt`) covering `PipRatioHelper.clamp` and `DlnaDiscoveryParser` XML/SSDP parsing & time formatting.
- Updated `.github/workflows/build.yml` to run `npm test` and `./gradlew testDebugUnitTest` in CI.

## Unreleased (0.2.10) — Standalone CloudStream Mobile Split
- Split Android app into standalone `cloudstream-mobile` repository (`dev.cloudstream.mobile`).
- Removed all desktop-only UI pages/components (`src/pages/*`, `CommandPalette`, `Sidebar`, `TopBar`, `MediaCard`, `HoverPreviewPopover`, `PlayerXRayOverlay`, `SyncSettingsSection`), desktop Rust modules (`native_player.rs`, `player.rs`, `presence.rs`, `runtime_extract.rs`), desktop Tauri dependencies (`tauri-plugin-shell`, `tauri-plugin-single-instance`, `libloading`, `raw-window-handle`, `tray-icon`), desktop Gradle files, website, and desktop release workflows.
- Preserved full in-process ART `.cs3` runtime, native Media3 ExoPlayer, chained MKV `SeekHead -> Cues` seek patcher, parallel HTTP Range proxy, DoH ISP bypass, and `1080p` default preferred quality.
- Mobile UI polish:
  - Kept visited tabs mounted and added `detailsScrollCache` + per-scope `__csMobileSubBackMap` for exact scroll restoration, step-by-step Back navigation, and double-back exit on Home.
  - Home auto-sliding hero carousel (2s interval, swipe + yellow pagination dots, immediate metadata reset on slide transition), pull-down-to-refresh, status-bar scrim, and removed top Search button.
  - Enabled all 5 themes (`OLED Black`, `Dark`, `Slate`, `System`, `Light`) with warm yellow (`#F5B82E`) accent across all mobile screens and player HUD.
  - Fixed Extensions Installed toggle switch overflow with a clean 2-row card layout.
  - Redesigned mobile Watch Together and Guide & Help screens (with Android player gestures and inline DoH DNS quick-switcher).
  - Hid floating `Network stream` pill when Download queue is expanded.
