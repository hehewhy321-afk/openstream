# Changelog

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
