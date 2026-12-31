# Cross-Device Sync & Airing Calendar

OpenStream includes **Zero-Account Cross-Device Sync** (100% wire-compatible with **CloudStream Desktop v0.3.0+**) and a no-login **Airing Calendar & New Episode Tracker**.

---

## 1. Zero-Account Cross-Device Sync

No cloud account or login is required. All sync operations use **`BackupBundle v2`** JSON with a non-destructive, conflict-free **latest-`updated_at`-wins** merge engine:

- **Profiles & Repositories:** Inserts missing profiles and repos without deleting local ones.
- **Library, Watch History & Collections:** Inserts missing entries by `id`; overwrites an existing item **only** when `incoming.updated_at > local.updated_at`.
- **Safety Guarantees:** Never deletes existing local entries and never overwrites device-specific settings (theme, download folder, player mode, etc.).

### Option A: Two-Way LAN Device Sync (Phone ↔ PC)

Sync directly over your local Wi-Fi with a 6-digit PIN:

1. Open **Settings → Profiles & Sync → LAN Device Sync (Phone ↔ PC)**.
2. On the **host** device, tap **Host Sync** to start the PIN-protected local server and generate a pairing URI:
   ```text
   cssync://<lan_ip>:<port>/<6-digit-pin>
   ```
   *(Displayed with a Copy button and QR code.)*
3. On the **peer** device, paste the `cssync://...` code (or URL + PIN) into **Sync With Peer** (or scan the QR code) and tap sync.
   - The peer fetches the host's bundle (`GET /sync/bundle?pin=...`), merges locally, and pushes its merged bundle right back (`POST /sync/push?pin=...`, capped at 8 MiB valid JSON) for instant two-way sync.
4. On the **host** device, tap **Apply Peer Updates** to drain and merge the peer's pushed updates into SQLite.

### Option B: Shared Cloud-Folder Sync (OneDrive / Google Drive / Syncthing)

1. Open **Settings → Profiles & Sync → Cloud-Folder Sync**.
2. Pick a shared folder synced by OneDrive, Google Drive, or Syncthing.
3. Tap **Sync Now** — OpenStream merges `<folder>/cloudstream-sync.json` if present, then atomically writes the updated full `BackupBundle v2` (`.tmp` → rename).
4. Optionally enable **Auto-Sync on Launch & Exit** to run folder sync silently in the background.

---

## 2. Airing Calendar & New Episode Tracker

Track upcoming TV shows and anime with **no account or login**:

- **Automatic Sources:** Collects up to 24 deduplicated ongoing TV series & anime from the active profile's **Library** and **Watch History**.
- **Schedule Providers:** Queries **TVMaze** (`nextepisode` + `previousepisode` within the last 48h) with an automatic **AniList GraphQL** fallback for anime. Results are cached in memory for 30 minutes.
- **Filter Pills & Sections:**
  - Filters: **All Upcoming**, **New / Today**, **This Week**, **Reminders**.
  - Groups: **New & Airing Today** (green `NEW` badge), **Tomorrow**, **This Week**, **Coming Soon**, **Date TBA**.
- **Notifications & Controls:**
  - A subtle green dot/badge appears on the Calendar button when new episodes aired recently.
  - Toggle the **Reminder Bell**, pick custom reminder dates, remove/hide shows from the calendar, or tap any row to open its details page directly.
