import { useCallback, useEffect, useState } from 'react';
import {
  Cast,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Square,
  Tv,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { useApp } from '../context/AppContext';
import type {
  CastDevice,
  CastExternalApp,
  CastState,
  SubtitleTrack,
} from '../types/cloudstream';
import { extractErrorMessage, formatDuration } from '../utils/format';
import { isLocalMediaPath } from '../utils/streamHelpers';

export interface CastMediaPayload {
  title: string;
  subtitle?: string;
  posterUrl?: string | null;
  url: string;
  referer?: string | null;
  headers?: Record<string, string> | null;
  linkType?: string | null;
  positionSecs?: number;
  subtitles?: SubtitleTrack[];
}

interface CastSheetModalProps {
  media: CastMediaPayload;
  onClose: () => void;
}

export function CastSheetModal({ media, onClose }: CastSheetModalProps) {
  const { notify } = useApp();
  const [devices, setDevices] = useState<CastDevice[]>([]);
  const [externalApps, setExternalApps] = useState<CastExternalApp[]>([]);
  const [castState, setCastState] = useState<CastState | null>(null);
  const [scanning, setScanning] = useState(true);
  const [castingId, setCastingId] = useState<string | null>(null);
  const [lanUrl, setLanUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const ensureLanStream = useCallback(async (): Promise<{
    streamUrl: string;
    castSubs: Array<{ lang: string; url: string }>;
  }> => {
    const isLocal = isLocalMediaPath(media.url);
    const streamUrl = isLocal
      ? await api.getCastLocalFileUrl(media.url)
      : await api.getCastStreamUrl(
          media.url,
          media.referer,
          media.headers,
          media.linkType,
        );
    setLanUrl(streamUrl);

    const castSubs: Array<{ lang: string; url: string }> = [];
    if (media.subtitles && media.subtitles.length > 0) {
      await Promise.all(
        media.subtitles.slice(0, 6).map(async (sub) => {
          try {
            const subUrl = await api.getCastSubtitleUrl(sub.url, sub.headers);
            castSubs.push({ lang: sub.lang, url: subUrl });
          } catch {
            // skip individual subtitle failure
          }
        }),
      );
    }
    return { streamUrl, castSubs };
  }, [media]);

  const scan = useCallback(async () => {
    setScanning(true);
    try {
      const [res, state] = await Promise.all([
        api.castDiscoverDevices(),
        api.castGetState().catch(() => null),
      ]);
      setDevices(res.devices ?? []);
      setExternalApps(res.externalApps ?? []);
      if (state) setCastState(state);
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setScanning(false);
    }
  }, [notify]);

  useEffect(() => {
    void scan();
    void ensureLanStream().catch(() => {});
  }, [ensureLanStream, scan]);

  useEffect(() => {
    if (!castState?.connected) return;
    const id = window.setInterval(() => {
      void api
        .castGetState()
        .then((s) => setCastState(s))
        .catch(() => {});
    }, 1500);
    return () => window.clearInterval(id);
  }, [castState?.connected]);

  const handleCastToDevice = async (dev: CastDevice) => {
    setCastingId(dev.id);
    try {
      const { streamUrl, castSubs } = await ensureLanStream();
      await api.castLoadMedia({
        deviceId: dev.id,
        protocol: dev.protocol,
        url: streamUrl,
        title: media.title,
        subtitle: media.subtitle,
        posterUrl: media.posterUrl,
        positionSecs: media.positionSecs ?? 0,
        subtitles: castSubs,
      });
      notify(`Casting to ${dev.name}`, 'success');
      const s = await api.castGetState().catch(() => null);
      if (s) setCastState(s);
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setCastingId(null);
    }
  };

  const handleCastExternal = async (app: CastExternalApp) => {
    setCastingId(`ext-${app.id}`);
    try {
      const { streamUrl } = await ensureLanStream();
      await api.castLoadMedia({
        deviceId: app.id,
        protocol: 'external',
        url: streamUrl,
        title: media.title,
        subtitle: media.subtitle,
      });
      notify(`Opened in ${app.name}`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setCastingId(null);
    }
  };

  const handleCopyUrl = async () => {
    try {
      const target = lanUrl || (await ensureLanStream()).streamUrl;
      await navigator.clipboard.writeText(target);
      setCopied(true);
      notify('LAN stream URL copied', 'success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  const sendRemote = async (
    action: 'play' | 'pause' | 'seek' | 'stop' | 'disconnect',
    value?: unknown,
  ) => {
    try {
      await api.castCommand(action, value);
      const s = await api.castGetState().catch(() => null);
      if (s) setCastState(s);
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  const curPos = castState?.positionSecs ?? 0;
  const curDur = castState?.durationSecs ?? 0;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end bg-black/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="liquid-glass-sheet max-h-[82vh] w-full overflow-y-auto rounded-t-3xl bg-[var(--bg-elevated)] px-5 pt-4 pb-8 text-[var(--text-primary)] shadow-2xl"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
        <div className="mb-4 flex items-center justify-between">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-brand-soft)] text-[var(--accent-brand)]">
              <Cast className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-base font-bold">Cast to Device</h3>
              <p className="truncate text-[11px] text-[var(--text-secondary)]">
                {media.title}
                {media.subtitle ? ` • ${media.subtitle}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={scanning}
              onClick={() => void scan()}
              aria-label="Rescan devices"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close cast menu"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-95"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Active Cast Remote Controller */}
        {castState?.connected && (
          <div className="mb-4 rounded-2xl bg-[var(--accent-brand-soft)] p-4 ring-1 ring-[var(--accent-brand)]/35">
            <div className="mb-2 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--accent-brand)]">
                  Casting via {castState.protocol?.toUpperCase()}
                </p>
                <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                  {castState.deviceName || 'TV'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void sendRemote('disconnect')}
                className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-3 py-1 text-[11px] font-semibold text-rose-400 active:scale-95"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </button>
            </div>

            {curDur > 0 && (
              <div className="mb-2 flex items-center gap-2 text-[11px]">
                <span className="font-mono text-[var(--text-secondary)]">
                  {formatDuration(curPos)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={curDur}
                  step={1}
                  value={Math.min(curPos, curDur)}
                  onChange={(e) => void sendRemote('seek', Number(e.target.value))}
                  className="flex-1 accent-[var(--accent-brand)]"
                />
                <span className="font-mono text-[var(--text-secondary)]">
                  {formatDuration(curDur)}
                </span>
              </div>
            )}

            <div className="flex items-center justify-center gap-5 pt-1">
              <button
                type="button"
                onClick={() => void sendRemote('seek', Math.max(0, curPos - 10))}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-black/25 text-[var(--text-primary)] active:scale-90"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void sendRemote(castState.paused ? 'play' : 'pause')}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-brand)] text-[#14171C] shadow-lg active:scale-90"
              >
                {castState.paused ? (
                  <Play className="h-5 w-5 fill-[#14171C] pl-0.5" />
                ) : (
                  <Pause className="h-5 w-5 fill-[#14171C]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void sendRemote('seek', curPos + 10)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-black/25 text-[var(--text-primary)] active:scale-90"
              >
                <RotateCw className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Discovered Chromecast / DLNA Devices */}
        <div className="mb-4">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Nearby Devices (Chromecast &amp; DLNA TV)
          </p>
          {scanning && devices.length === 0 ? (
            <div className="flex items-center justify-center gap-2 rounded-2xl bg-[var(--bg-card)] py-6 text-xs text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-brand)]" />
              Scanning Wi-Fi for TVs &amp; Chromecasts...
            </div>
          ) : devices.length === 0 ? (
            <div className="rounded-2xl bg-[var(--bg-card)] px-4 py-5 text-center text-xs text-[var(--text-secondary)] ring-1 ring-[var(--border-hairline)]">
              No Chromecast or DLNA TVs found on this Wi-Fi network. You can still use an external cast app or copy the LAN stream URL below.
            </div>
          ) : (
            <div className="space-y-2">
              {devices.map((dev) => {
                const busy = castingId === dev.id;
                const active = castState?.connected && castState.deviceId === dev.id;
                return (
                  <button
                    key={dev.id}
                    type="button"
                    disabled={castingId !== null}
                    onClick={() => void handleCastToDevice(dev)}
                    className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left ring-1 transition-transform active:scale-[0.98] ${
                      active
                        ? 'bg-[var(--accent-brand-soft)] ring-[var(--accent-brand)]/40'
                        : 'bg-[var(--bg-card)] ring-[var(--border-hairline)]'
                    }`}
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-control)] text-[var(--accent-brand)]">
                      {busy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Tv className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{dev.name}</p>
                      <p className="truncate text-[11px] text-[var(--text-secondary)]">
                        {dev.protocol === 'chromecast' ? 'Chromecast' : 'DLNA Smart TV'}
                        {dev.description ? ` • ${dev.description}` : ''}
                      </p>
                    </div>
                    {active && (
                      <span className="rounded-full bg-[var(--accent-brand)] px-2.5 py-0.5 text-[10px] font-bold text-[#14171C]">
                        Active
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* External Cast Apps */}
        {externalApps.length > 0 && (
          <div className="mb-4">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Cast via External App
            </p>
            <div className="flex flex-wrap gap-2">
              {externalApps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  disabled={castingId !== null}
                  onClick={() => void handleCastExternal(app)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-control)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] active:scale-95"
                >
                  {castingId === `ext-${app.id}` ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent-brand)]" />
                  ) : (
                    <ExternalLink className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
                  )}
                  {app.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Copy LAN Stream URL for Smart TV Browsers */}
        <div>
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Smart TV Browser / LAN Proxy URL
          </p>
          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            className="flex w-full items-center justify-between gap-2 rounded-2xl bg-[var(--bg-card)] px-3.5 py-3 text-left ring-1 ring-[var(--border-hairline)] active:scale-[0.98]"
          >
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--text-secondary)]">
              {lanUrl || 'Generating LAN proxy URL...'}
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent-brand-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-brand)]">
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
