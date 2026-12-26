# ISP Bypass & Troubleshooting

## Websites or Extensions Won't Load (ISP Block)

1. Open **Settings → General → DNS-over-HTTPS (ISP Bypass)**.
2. Switch from **System** to **Cloudflare (`1.1.1.1`)** or **AdGuard DoH**.
3. If a plugin's domain changed, open **Settings → Extensions → Installed → Settings** on that plugin and enter its current mirror domain.

## GitHub Repos or `.cs3` Downloads Fail

Enable **Settings → General → GitHub Proxy (jsDelivr)**. OpenStream automatically rewrites `https://raw.githubusercontent.com/...` URLs to `https://cdn.jsdelivr.net/gh/...` for repository JSON and plugin downloads.

## Downloads Stop in the Background

1. Go to **Settings → General → Battery Optimization** and tap **Allow Background Downloads** (`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`).
2. Avoid choosing restricted root folders without granting **All Files Access** — use **App External Downloads (Recommended)** for reliable writes visible in your Files app with zero extra permissions.

## Download Folder Picker Permissions (Android 11+)

- **App External Downloads** (`/Android/data/dev.openstream.mobile/files/Download`): Always writable, no extra permissions needed.
- **Public `Download/OpenStream`**: Android 11+ requires **All Files Access** (`MANAGE_EXTERNAL_STORAGE`). OpenStream prompts you directly inside the Download Folder sheet with a one-tap **Grant Access** button.

## Buffering or Seeking Issues on Large 4K MKVs

- Keep **Streaming Acceleration** on **Auto** or **Turbo (6×)**.
- OpenStream's built-in **chained MKV `SeekHead → Cues` patcher** handles most multi-GB files automatically. If a host still rejects HTTP `Range`, tap **Source** in the player and pick another stream.
- On older devices struggling with 4K HEVC/10-bit software playback, turn **Software Decoding** off or lower **Mobile Data Quality** to `720p`.

## Biometrics Disabled After Turning on App Lock

If you later remove fingerprints/PIN from Android settings, OpenStream detects unavailable biometrics and shows a safe **Continue (Biometrics unavailable)** button so you are never locked out of your library.

## Viewing Diagnostic Logs

Open **Settings → Updates & Backup → View Runtime Logs** to inspect live `.cs3` runtime and proxy diagnostics before filing a [GitHub Issue](https://github.com/hehewhy321-afk/openstream/issues).
