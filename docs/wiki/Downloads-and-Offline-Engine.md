# Downloads & Offline Engine

Introduced in **v2.6.0**, OpenStream ships a high-speed, multi-connection, resumable download engine engineered for fast internet connections and unreliable mobile networks.

## 1. Multi-Connection Accelerated Downloads

OpenStream maximizes throughput instead of relying on a single throttled TCP stream:

- **Direct Files (`MP4`, `MKV`, `WebM`, `TS`):**
  - Sends a single-roundtrip `Range: bytes=0-0` probe to check `Content-Range`, `ETag`, and `Last-Modified`.
  - When supported, splits the file into dynamic chunks (**256 KiB** under 8 MiB, **2 MiB** for 8–128 MiB, **4 MiB** for 128 MiB+) and runs **`downloadConcurrentConnections`** parallel workers (configurable **`2`**, **`4`**, **`6`**, or **`8`** in **Settings → General → Concurrent Connections**).
  - Writes into a pre-allocated `<file>.part` file with atomic `<file>.state.json` checkpoints recording completed chunk indices.
  - Gracefully falls back to single-stream `200 OK` downloading for servers that ignore `Range` headers.
- **HLS Streams (`.m3u8`):**
  - Always runs OpenStream's native parallel Rust HLS segment engine on Android (no slow `ffmpeg` subprocess check).
  - Fetches up to `concurrency` segments in parallel while writing them strictly in order to `<file>.part` with per-segment retries (up to 3 attempts) and atomic `<file>.hls.json` checkpoints (`nextWriteIndex`).
- **Concurrency Queue:**
  - Enforces **Settings → General → Parallel Downloads** (`1–4` simultaneous tasks). Queued tasks can be paused or cancelled immediately.

## 2. Pause, Resume & Auto-Recovery

- **Pause / Resume per task** or via **Pause all / Resume all** pills in the Downloads header.
- **Zero wasted bytes:** Pausing flushes completed chunks/segments, writes `.state.json` / `.hls.json`, and keeps `<file>.part` intact. Resuming skips every already-completed chunk/segment.
- **App Restart Recovery:** If Android closes or kills OpenStream during an active download, any leftover `downloading` or `queued` task is automatically recovered as **`paused`** on next launch so you can tap **Resume** immediately.

## 3. Smart Failure Retry & Expired-Link Detection

- **Progress & Headers Preserved:** Request `headers` (`Authorization`, `Cookie`, custom tokens) and `Referer` are persisted in SQLite (`headers_json`, `referer`) so retries work across network drops and app restarts.
- **No Unnecessary Restarts:** `retry_download` resumes from the existing `.part` checkpoint unless:
  - The download was explicitly **Cancelled**, or
  - The upstream server changed the file size / `ETag` / `Last-Modified`.
- **Expired-Link Detection (`HTTP 401 / 403 / 404 / 410`):** When a host expires a signed download URL, OpenStream marks `expired = true`, displays a clear **Link expired** warning badge, and preserves the partial file until you delete it or re-fetch a fresh link from the title's details screen.
- **Clean Sidecar Management:** `.part`, `.state.json`, and `.hls.json` files are removed **only** on explicit **Cancel**, **Delete**, or automatic watched/storage-limit cleanup.

## 4. Downloads UI & Offline Management

- **Live Metrics:** Active downloads display real-time EWMA **download speed** (`MB/s` / `KB/s`), **ETA**, and **parallel connections badge** (`4×` / `8×`) hydrated in-memory without thrashing SQLite.
- **Filter Chips:** `All`, `Active`, `Paused`, `Ready`, and `Failed`.
- **Grouped Library Cards:** Movies and TV series each appear as a single clean poster card. Tapping a series opens the **Series Episodes Bottom Sheet** with full per-episode **Play**, **Cast**, **Pause**, **Resume**, **Retry**, and **Delete** controls.
- **Offline Casting:** Cast downloaded files directly to Chromecast or DLNA TVs over your local Wi-Fi with HTTP `206` Range seeking.
- **Folder Picker:** Choose between **App External Downloads** (recommended), **App External Movies**, **Private Internal**, Android SAF folder browsing, or a custom path under **Settings → General → Download Path**.
