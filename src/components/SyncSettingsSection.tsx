import { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Camera,
  Check,
  Cloud,
  Copy,
  FolderOpen,
  Laptop,
  Loader2,
  QrCode,
  RefreshCw,
  Wifi,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { useApp } from '../context/AppContext';
import type { AppSettings, LanSyncHostInfo, SyncMergeReport } from '../types/cloudstream';
import { extractErrorMessage } from '../utils/format';
import { formatMergeSummary, parseLanSyncPairingUri } from '../utils/syncAndCalendar';

interface SyncSettingsSectionProps {
  settings: AppSettings;
  patch: (partial: Partial<AppSettings>) => void;
}

export function SyncSettingsSection({ settings, patch }: SyncSettingsSectionProps) {
  const {
    refreshLibrary,
    refreshWatchHistory,
    refreshProfiles,
    refreshCollections,
    notify,
  } = useApp();

  // Cloud-folder sync state
  const [folderDraft, setFolderDraft] = useState(settings.syncFolderPath || '');
  const [folderBusy, setFolderBusy] = useState(false);
  const [lastFolderReport, setLastFolderReport] = useState<string | null>(null);

  // LAN sync host state
  const [hostInfo, setHostInfo] = useState<LanSyncHostInfo | null>(null);
  const [hostQrDataUrl, setHostQrDataUrl] = useState<string | null>(null);
  const [hostBusy, setHostBusy] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // LAN sync peer client state
  const [peerInput, setPeerInput] = useState('');
  const [peerPin, setPeerPin] = useState('');
  const [peerBusy, setPeerBusy] = useState(false);
  const [lastLanReport, setLastLanReport] = useState<string | null>(null);

  // Optional camera QR scanner state
  const [scanOpen, setScanOpen] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    setFolderDraft(settings.syncFolderPath || '');
  }, [settings.syncFolderPath]);

  useEffect(() => {
    if (!hostInfo?.qrPayload) {
      setHostQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(hostInfo.qrPayload, {
      margin: 1,
      width: 240,
      color: { dark: '#0B0E14', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setHostQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setHostQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [hostInfo?.qrPayload]);

  const refreshSyncedState = useCallback(async () => {
    await Promise.all([
      refreshLibrary(),
      refreshWatchHistory(),
      refreshProfiles(),
      refreshCollections(),
    ]);
  }, [refreshCollections, refreshLibrary, refreshProfiles, refreshWatchHistory]);

  const handlePickSyncFolder = async () => {
    try {
      const picked = await api.pickDownloadDirectory();
      if (picked.cancelled) return;
      if (picked.path) {
        setFolderDraft(picked.path);
        patch({ syncFolderPath: picked.path });
        notify('Sync folder selected', 'success');
      } else if (picked.error) {
        notify(picked.error, 'error');
      }
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  const handleUseAppSyncFolder = async () => {
    try {
      const dirs = await api.getStorageDirectories();
      const base = dirs.externalDownloads || dirs.internalDownloads;
      if (!base) {
        notify('Could not resolve app storage directory', 'error');
        return;
      }
      const syncDir = `${base.replace(/\/+$/, '')}/OpenStreamSync`;
      setFolderDraft(syncDir);
      patch({ syncFolderPath: syncDir });
      notify('App sync folder selected', 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  const handleFolderSyncNow = async () => {
    const target = folderDraft.trim();
    if (!target) {
      notify('Choose or enter a sync folder first', 'info');
      return;
    }
    setFolderBusy(true);
    try {
      if (target !== (settings.syncFolderPath || '')) {
        patch({ syncFolderPath: target });
      }
      const report: SyncMergeReport = await api.syncWithFolder(target);
      const summary = formatMergeSummary(report);
      setLastFolderReport(summary);
      await refreshSyncedState();
      notify(`Folder sync complete: ${summary}`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setFolderBusy(false);
    }
  };

  const handleStartHost = async () => {
    setHostBusy(true);
    try {
      const info = await api.startLanSyncHost();
      setHostInfo(info);
      notify(`Hosting LAN sync on ${info.lanIp}:${info.port}`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setHostBusy(false);
    }
  };

  const handleStopHost = async () => {
    setHostBusy(true);
    try {
      await api.stopLanSyncHost();
      setHostInfo(null);
      notify('LAN sync host stopped', 'info');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setHostBusy(false);
    }
  };

  const handleApplyIncoming = async () => {
    setHostBusy(true);
    try {
      const report = await api.applyLanSyncIncoming();
      const summary = formatMergeSummary(report);
      setLastLanReport(summary);
      await refreshSyncedState();
      notify(`Peer updates applied: ${summary}`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setHostBusy(false);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      notify('Copied to clipboard', 'success');
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      notify('Copy failed — select text manually', 'error');
    }
  };

  const handleSyncWithPeer = async (overrideUrl?: string, overridePin?: string) => {
    const raw = (overrideUrl ?? peerInput).trim();
    const parsed = parseLanSyncPairingUri(raw, overridePin ?? peerPin);
    if (!parsed) {
      notify('Paste a cssync://ip:port/pin code or enter URL + 6-digit PIN', 'error');
      return;
    }
    setPeerBusy(true);
    try {
      const report = await api.syncWithLanPeer(raw, overridePin ?? (peerPin.trim() || null));
      const summary = formatMergeSummary(report);
      setLastLanReport(summary);
      await refreshSyncedState();
      notify(`Two-way sync complete: ${summary}`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setPeerBusy(false);
    }
  };

  // Optional camera QR scanner using native BarcodeDetector when available
  const stopScanner = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanOpen(false);
  }, []);

  useEffect(() => {
    if (!scanOpen) return;
    let cancelled = false;
    let timerId: number | null = null;

    const start = async () => {
      setScanError(null);
      const BD = (window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
        };
      }).BarcodeDetector;
      if (!BD || !navigator.mediaDevices?.getUserMedia) {
        setScanError('Camera QR scanning is not available in this WebView. Paste the cssync:// code instead.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const detector = new BD({ formats: ['qr_code'] });
        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            const hit = codes.find((c) => c.rawValue?.startsWith('cssync://'));
            if (hit?.rawValue) {
              setPeerInput(hit.rawValue);
              stopScanner();
              void handleSyncWithPeer(hit.rawValue, '');
              return;
            }
          } catch {
            // keep scanning
          }
          timerId = window.setTimeout(tick, 350);
        };
        void tick();
      } catch {
        setScanError('Could not access camera. Allow camera permission or paste the cssync:// code.');
      }
    };

    void start();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [scanOpen, stopScanner]);

  return (
    <>
      {/* Cloud-Folder Sync Card */}
      <section className="space-y-2.5">
        <p className="px-1.5 text-[11.5px] font-bold uppercase tracking-wider text-[var(--accent-brand)]">
          Cloud-Folder Sync (No Account)
        </p>
        <div className="liquid-glass-card divide-y divide-[var(--border-hairline)] overflow-hidden rounded-[26px]">
          <div className="space-y-2.5 px-4 py-3.5">
            <div className="flex items-start gap-2.5">
              <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-brand)]" />
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                  Shared Sync Folder
                </p>
                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  Works with OneDrive, Google Drive, Syncthing, or any shared folder via{' '}
                  <code className="font-mono text-[10.5px]">cloudstream-sync.json</code>.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={folderDraft}
                onChange={(e) => setFolderDraft(e.target.value)}
                placeholder="/storage/emulated/0/Documents/OpenStreamSync"
                className="h-10 min-w-0 flex-1 rounded-xl bg-[var(--bg-control)] px-3 font-mono text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
              />
              <button
                type="button"
                onClick={() => void handlePickSyncFolder()}
                aria-label="Pick sync folder"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-95"
              >
                <FolderOpen className="h-4 w-4 text-[var(--accent-brand)]" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={folderBusy}
                onClick={() => void handleFolderSyncNow()}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--accent-brand)] px-4 text-xs font-bold text-[#14171C] active:scale-95 disabled:opacity-50"
              >
                {folderBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Sync Now
              </button>
              <button
                type="button"
                onClick={() => void handleUseAppSyncFolder()}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--bg-control)] px-3.5 text-xs font-semibold text-[var(--text-primary)] active:scale-95"
              >
                Use App Folder
              </button>
              {lastFolderReport && (
                <span className="text-[11px] font-medium text-emerald-400">
                  {lastFolderReport}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                Auto-Sync on Launch &amp; Exit
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Fail-soft latest-timestamp merge (never deletes local data)
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(settings.autoSyncFolder)}
              onClick={() => patch({ autoSyncFolder: !settings.autoSyncFolder })}
              className={`relative h-6 w-11 shrink-0 rounded-full p-0.5 transition-colors ${
                settings.autoSyncFolder ? 'bg-[var(--accent-brand)]' : 'bg-[var(--bg-control-hover)]'
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  settings.autoSyncFolder ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      {/* LAN Device Sync Card */}
      <section className="space-y-2.5">
        <p className="px-1.5 text-[11.5px] font-bold uppercase tracking-wider text-[var(--accent-brand)]">
          LAN Device Sync (Phone ↔ PC)
        </p>
        <div className="liquid-glass-card divide-y divide-[var(--border-hairline)] overflow-hidden rounded-[26px]">
          {/* Host Mode */}
          <div className="space-y-3 px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <Wifi className="h-4 w-4 shrink-0 text-[var(--accent-brand)]" />
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                    Host Sync on Wi-Fi
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    100% compatible with CloudStream Desktop v0.3.0
                  </p>
                </div>
              </div>
              {hostInfo ? (
                <button
                  type="button"
                  disabled={hostBusy}
                  onClick={() => void handleStopHost()}
                  className="shrink-0 rounded-full bg-rose-500/15 px-3.5 py-1.5 text-xs font-bold text-rose-400 active:scale-95"
                >
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  disabled={hostBusy}
                  onClick={() => void handleStartHost()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent-brand)] px-3.5 py-1.5 text-xs font-bold text-[#14171C] active:scale-95 disabled:opacity-50"
                >
                  {hostBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <QrCode className="h-3.5 w-3.5" />}
                  Host Sync
                </button>
              )}
            </div>

            {hostInfo && (
              <div className="space-y-3 rounded-2xl bg-[var(--bg-control)] p-3.5">
                {hostQrDataUrl && (
                  <div className="mx-auto w-fit rounded-2xl bg-white p-2.5 shadow-md">
                    <img
                      src={hostQrDataUrl}
                      alt="LAN sync QR code"
                      className="h-40 w-40"
                    />
                  </div>
                )}
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-[var(--text-primary)]">
                      {hostInfo.qrPayload}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy('uri', hostInfo.qrPayload)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-card)] text-[var(--text-primary)]"
                    >
                      {copiedKey === 'uri' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--text-secondary)]">
                    <span className="font-mono">{hostInfo.url}</span>
                    <span className="rounded-md bg-[var(--accent-brand-soft)] px-2 py-0.5 font-mono font-bold text-[var(--accent-brand)]">
                      PIN: {hostInfo.pin}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={hostBusy}
                  onClick={() => void handleApplyIncoming()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[var(--bg-card)] py-2.5 text-xs font-bold text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)] active:scale-[0.98]"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
                  Apply Peer Updates
                </button>
              </div>
            )}
          </div>

          {/* Sync With Peer */}
          <div className="space-y-2.5 px-4 py-3.5">
            <div className="flex items-center gap-2">
              <Laptop className="h-4 w-4 text-[var(--accent-brand)]" />
              <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                Sync With Peer
              </p>
            </div>
            <input
              type="text"
              value={peerInput}
              onChange={(e) => setPeerInput(e.target.value)}
              placeholder="cssync://192.168.1.10:54321/482910 or http://..."
              className="h-10 w-full rounded-xl bg-[var(--bg-control)] px-3 font-mono text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
            />
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={peerPin}
                onChange={(e) => setPeerPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="PIN (optional if in URI)"
                className="h-10 min-w-0 flex-1 rounded-xl bg-[var(--bg-control)] px-3 font-mono text-xs tracking-widest text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
              />
              <button
                type="button"
                onClick={() => setScanOpen(true)}
                aria-label="Scan QR code"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-95"
              >
                <Camera className="h-4 w-4 text-[var(--accent-brand)]" />
              </button>
              <button
                type="button"
                disabled={peerBusy}
                onClick={() => void handleSyncWithPeer()}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent-brand)] px-4 text-xs font-bold text-[#14171C] active:scale-95 disabled:opacity-50"
              >
                {peerBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Sync
              </button>
            </div>
            {lastLanReport && (
              <p className="text-[11px] font-medium text-emerald-400">
                Last sync: {lastLanReport}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Camera QR Scanner Modal */}
      {scanOpen && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-5"
          onClick={stopScanner}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--bg-sidebar)] p-4 text-[var(--text-primary)] ring-1 ring-white/10"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold">Scan Sync QR Code</h3>
              <button
                type="button"
                onClick={stopScanner}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {scanError ? (
              <p className="rounded-xl bg-rose-500/12 px-3 py-4 text-center text-xs text-rose-300">
                {scanError}
              </p>
            ) : (
              <div className="overflow-hidden rounded-2xl bg-black aspect-square">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
