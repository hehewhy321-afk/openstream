# ISP Bypass & Troubleshooting

## Websites or Extensions Won't Load (ISP Block)

1. Open **Settings → General → DNS-over-HTTPS (ISP Bypass)**.
2. Switch from **System** to **Cloudflare (`1.1.1.1`)** or **AdGuard DoH**.
3. If a plugin's domain changed, open **Settings → Extensions → Installed → Settings** on that plugin and enter its current mirror domain.

## GitHub Repos or `.cs3` Downloads Fail

Enable **Settings → General → GitHub Proxy (jsDelivr)**. OpenStream automatically rewrites `https://raw.githubusercontent.com/...` URLs through `https://cdn.jsdelivr.net/gh/...` for repository JSON and plugin downloads.

## Slow Downloads, Paused Tasks, or "Link Expired" Errors

- **Slow speed:** Open **Settings → General → Concurrent Connections** and increase it from `4` to **`6`** or **`8`**. OpenStream splits direct files into parallel HTTP `Range` chunks and fetches HLS `.m3u8` segments concurrently.
- **Interrupted downloads:** Paused and failed downloads preserve their `.part` and checkpoint files (`.state.json` / `.hls.json`). Tap **Resume** or **Retry** to continue from the exact saved percentage — never restarting from 0%.
- **Link expired (`HTTP 401 / 403 / 404 / 410`):** Many streaming hosts expire signed URLs after a few hours. If you see a **Link expired** badge, re-open the movie or episode details page to fetch a fresh stream URL and restart the download.
- **Downloads stop in the background:** Open **Settings → General → Disable Battery Optimization** and allow unrestricted background operation.

See **[Downloads & Offline Engine](Downloads-and-Offline-Engine)** for full details.

## Stremio Add-on Shows No Streams or Won't Play

- OpenStream natively plays **HTTP, HLS (`.m3u8`), and Debrid-backed** Stremio streams (e.g., WebStreamr, Nuvio, Comet/Torrentio with a Debrid service).
- **P2P-only torrent `infoHash` streams** (without a Debrid HTTP link) are not supported directly in Media3 ExoPlayer — pair your addon with a Debrid provider or choose an HTTP/HLS addon.
- Make sure the Stremio add-on is toggled **On** under **Settings → Extensions → Stremio**.

## 4K HDR Movies Look Dark / "Blacky"

Fixed in **v2.4.1+** via OpenGL ES 3.0 HDR→SDR tone-mapping (`media3-effect` + `PlaybackVideoGraphWrapper`). If an older GPU hits a shader glitch, OpenStream automatically falls back to MediaCodec `KEY_COLOR_TRANSFER_REQUEST`. Also check your player brightness swipe — v2.4.1+ defaults player brightness to **50%** and remembers your setting.

## Phone ↔ PC LAN Sync Can't Connect

1. Confirm both devices are on the **same Wi-Fi / LAN subnet** (not a guest network with client isolation).
2. On PC (Windows), allow **CloudStream Desktop** through Windows Firewall on private networks.
3. Paste the full `cssync://<ip>:<port>/<6-digit-pin>` pairing string or scan the QR code; ensure the host's sync session hasn't been stopped.
4. For remote/cross-network sync, use **Cloud-Folder Sync** with OneDrive, Google Drive, or Syncthing instead.

## Google Play Protect "Unknown Developer" Warning

Sideloaded APKs signed with a personal release keystore trigger Play Protect's unknown-developer notice (`Play Protect hasn't seen an app from this developer before`). Tap **More details → Install anyway** when downloading from the official [OpenStream Releases](https://github.com/hehewhy321-afk/openstream/releases/latest) page.

## Download Folder Picker Permissions (Android 11+)

- **App External Downloads** (`/Android/data/dev.openstream.mobile/files/Download`): Always writable, visible in your Files app, zero extra permissions required.
- **Public `Download/OpenStream`**: Android 11+ requires **All Files Access** (`MANAGE_EXTERNAL_STORAGE`). OpenStream prompts you directly inside the Download Folder sheet.

## Buffering or Seeking Issues on Large 4K MKVs

- Keep **Streaming Acceleration** on **Auto** or **Turbo (6×)**.
- OpenStream's built-in **chained MKV `SeekHead → Cues` patcher** handles most multi-GB files automatically. If a host rejects HTTP `Range`, tap **Source** in the player and pick another stream.
- On older devices struggling with 4K HEVC/10-bit software playback, turn **Software Decoding** off or lower **Mobile Data Quality** to `720p`.

## Biometrics Disabled After Turning on App Lock

If you later remove fingerprints/PIN from Android settings, OpenStream detects unavailable biometrics and shows a safe **Continue (Biometrics unavailable)** button so you are never locked out of your library.

## Viewing Diagnostic Logs

Open **Settings → Updates & Backup → View Runtime Logs** to inspect live `.cs3` runtime and proxy diagnostics before filing a [GitHub Issue](https://github.com/hehewhy321-afk/openstream/issues).
