# Extensions & Stremio Add-ons

OpenStream supports **both** standard CloudStream **`.cs3` extensions** and **Stremio add-ons** side by side.

---

## 1. CloudStream `.cs3` Repositories & Plugins

OpenStream runs CloudStream `.cs3` plugins natively inside an **in-process Android ART runtime** — no Termux or external JVM needed.

### Installing Repositories
Go to **Settings → Extensions**:
- Use the pre-configured **Raghav Repo** or browse curated repos.
- Paste any `https://`, `cloudstreamrepo://`, `openstreamrepo://`, or `cs3repo://` link (deep links clicked in your browser open straight in OpenStream).
- Import a local `.cs3` plugin file directly from device storage.
- If `raw.githubusercontent.com` is blocked by your ISP, turn on **Settings → General → GitHub Proxy (jsDelivr)**.

### Real-Time Management & Health Chips
- Adding, updating, toggling, or uninstalling plugins runs smoothly in the background without jarring full-screen reloads.
- Each installed plugin displays a compact **health status chip** (`Working` / error state) so you can immediately tell which providers are active and healthy.
- Installed plugins also appear in the floating **Source & Discover** sheet on Home.

### Compatibility Highlights (v2.5+)
- **`BasePlugin` Registration APIs:** Full support for `registerMainAPI`, `registerExtractorAPI`, `filename`, `__filename`, `openSettings`, and `Manifest` directly on `BasePlugin`.
- **Meta-Providers:** Binary-compatible `TmdbProvider`, `TmdbLink`, and `CrossTmdbProvider` (with concurrent season fetching) for popular movie/TV extensions.
- **Built-in Extractors:** Open base classes under `com.lagradost.cloudstream3.extractors.*` (`Vidmoly`, `PixelDrain`, `StreamWishExtractor`, `DoodLaExtractor`, `FilemoonV2`, `VidHidePro`, `Filesim`, `LuluStream`, `MixDrop`, `Voe`, `StreamTape`, `Gofile`, `HubCloud`, `GDMirrorbot`, and common mirror aliases).

---

## 2. Stremio Add-on Support

Full Stremio **Catalog**, **Search**, **Meta**, **Auto-IMDb**, and **Streams** integration was added in **v2.5.0**:

1. Open **Settings → Extensions → Stremio**.
2. Paste any add-on URL (`https://.../manifest.json`, origin URL, or `stremio://` link). Query tokens (`?config=...`) are preserved automatically.
3. Toggle the add-on **On** — enabled add-ons immediately appear as the virtual **`Stremio`** source in:
   - **Home**
   - **Source & Discover**
   - **Global Search**
4. **Auto-IMDb Matching:** When playing titles from `.cs3` plugins that don't expose an IMDb ID, OpenStream automatically resolves the `tt...` IMDb ID via Cinemeta so Stremio stream add-ons can still contribute links.
5. **Non-Destructive Stream Merging:** OpenStream combines primary `.cs3` links and background Stremio streams without discarding slow-responding 1080p/4K servers.

### Supported vs Unsupported Stremio Streams

| Stream Type | Supported? | Notes |
|---|---|---|
| **HTTP / MP4 / MKV Direct Links** | Yes | Played natively via Media3 ExoPlayer & `cs-proxy` |
| **HLS (`.m3u8`) Streams** | Yes | Prefetched & resumable for playback and downloads |
| **Debrid-Backed Add-ons** (e.g., RD/AD/PM links) | Yes | Returned as direct HTTPS streams |
| **P2P-Only Torrent `infoHash` Streams** | No | No built-in BitTorrent P2P engine; pair with a Debrid service or HTTP addon |
