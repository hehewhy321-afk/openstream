import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  ListVideo,
  Loader2,
  RefreshCw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Subtitles,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { useApp, type ServerPlaybackSession } from '../context/AppContext';
import type { CustomEmbedServer } from '../types/cloudstream';
import {
  buildDisplayFilterCss,
  buildEmbedUrlForServer,
  DISPLAY_TONE_PRESETS,
  extractImdbId,
  formatFinishTime,
  getEffectiveEmbedServers,
  getServerSuccessRate,
  mapPreferredQualityToVidarium,
  rankServersByTelemetry,
  readServerTelemetry,
  recordServerFailure,
  recordServerSuccess,
  SERVER_AUDIO_LANGS,
  VIDARIUM_ORIGIN,
  type DisplayTonePresetId,
  type ServerTelemetryRecord,
} from '../utils/serverMode';
import { formatDuration } from '../utils/format';

interface ServerModePlayerProps {
  session: ServerPlaybackSession;
  onClose: () => void;
  onSessionChange: (next: ServerPlaybackSession) => void;
}

type DrawerKind = null | 'sources' | 'tone' | 'episodes';

interface VidariumMessagePayload {
  type?: string;
  event?: string;
  cmd?: string;
  ok?: boolean;
  server?: string;
  servers?: string[];
  time?: number;
  duration?: number;
  season?: number;
  episode?: number;
  reason?: string;
  part?: string;
  value?: {
    time?: number;
    duration?: number;
    server?: string;
    servers?: string[];
    paused?: boolean;
    speed?: number;
    season?: number;
    episode?: number;
  };
}

export function ServerModePlayer({
  session,
  onClose,
  onSessionChange,
}: ServerModePlayerProps) {
  const { settings, notify, refreshWatchHistory } = useApp();
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const startAttemptRef = useRef<number>(Date.now());
  const lastSavedRef = useRef<number>(0);
  const progressRef = useRef<{ time: number; duration: number }>({
    time: session.startSecs ?? 0,
    duration: 0,
  });

  const [resolvedImdbId, setResolvedImdbId] = useState<string | null>(
    () => session.imdbId || extractImdbId(session.mediaUrl, session.externalIds),
  );
  const [resolvingId, setResolvingId] = useState<boolean>(
    () => !(session.imdbId || extractImdbId(session.mediaUrl, session.externalIds)),
  );
  const [telemetry, setTelemetry] = useState<Record<string, ServerTelemetryRecord>>(
    () => readServerTelemetry(),
  );
  const [serverIndex, setServerIndex] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [vidariumServers, setVidariumServers] = useState<string[]>([]);
  const [activeVidariumServer, setActiveVidariumServer] = useState<string | null>(null);
  const [failedServerIds, setFailedServerIds] = useState<Set<string>>(() => new Set());
  const [isReady, setIsReady] = useState(false);
  const [elapsedWaitSecs, setElapsedWaitSecs] = useState(0);
  const [allFailed, setAllFailed] = useState(false);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  const [drawer, setDrawer] = useState<DrawerKind>(null);
  const [hudVisible, setHudVisible] = useState(true);
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [landscape, setLandscape] = useState(true);

  const [currentTime, setCurrentTime] = useState(session.startSecs ?? 0);
  const [duration, setDuration] = useState(0);
  const [qualityOverride, setQualityOverride] = useState<
    'auto' | '4k' | '1080' | '720' | '480'
  >(() => mapPreferredQualityToVidarium(settings.preferredQuality));
  const [speedOverride, setSpeedOverride] = useState<number>(
    settings.defaultPlaybackSpeed || 1,
  );
  const [subLang, setSubLang] = useState<string>('auto');
  const [toneId, setToneId] = useState<DisplayTonePresetId>('original');
  const [brightnessPct, setBrightnessPct] = useState(100);
  const [contrastPct, setContrastPct] = useState(100);
  const [saturationPct, setSaturationPct] = useState(100);

  const rankedServers = useMemo<CustomEmbedServer[]>(() => {
    const all = getEffectiveEmbedServers(settings.serverModeCustomServers);
    return rankServersByTelemetry(
      all,
      settings.serverModeAutoPick ?? true,
      settings.serverModePreferredServer ?? null,
      telemetry,
    );
    // Keep server list stable while watching; only re-rank when settings change or user retries all
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settings.serverModeCustomServers,
    settings.serverModeAutoPick,
    settings.serverModePreferredServer,
    reloadNonce,
  ]);

  const currentServer = rankedServers[serverIndex] ?? null;

  // Lock landscape on mount & restore on unmount
  useEffect(() => {
    void api.setScreenOrientation('landscape').catch(() => {});
    return () => {
      void api.setScreenOrientation('auto').catch(() => {});
    };
  }, []);

  // Resolve IMDb ID if missing
  useEffect(() => {
    const existing = session.imdbId || extractImdbId(session.mediaUrl, session.externalIds);
    if (existing) {
      setResolvedImdbId(existing);
      setResolvingId(false);
      return;
    }
    let cancelled = false;
    setResolvingId(true);
    api
      .resolveImdbId({
        title: session.title,
        year: session.year ?? null,
        tvType: session.tvType ?? null,
      })
      .then((found) => {
        if (cancelled) return;
        setResolvedImdbId(found);
        if (!found) {
          setAllFailed(true);
          setErrorDetail(
            'Could not find an IMDb ID for this title to query web servers.',
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAllFailed(true);
          setErrorDetail('Failed to resolve title ID for web servers.');
        }
      })
      .finally(() => {
        if (!cancelled) setResolvingId(false);
      });
    return () => {
      cancelled = true;
    };
  }, [session.externalIds, session.imdbId, session.mediaUrl, session.title, session.tvType, session.year]);

  const embedUrl = useMemo(() => {
    if (!currentServer || !resolvedImdbId) return null;
    return buildEmbedUrlForServer(
      currentServer,
      {
        imdbId: resolvedImdbId,
        tvType: session.tvType,
        season: session.season,
        episode: session.episode,
        startSecs: progressRef.current.time > 5 ? progressRef.current.time : session.startSecs,
      },
      settings,
      {
        quality: qualityOverride,
        internalServer:
          currentServer.protocol === 'vidarium' ? activeVidariumServer : null,
      },
    );
  }, [
    activeVidariumServer,
    currentServer,
    qualityOverride,
    resolvedImdbId,
    session.episode,
    session.season,
    session.startSecs,
    session.tvType,
    settings,
  ]);

  const saveProgress = useCallback(
    (pos: number, dur: number, force = false) => {
      if (settings.pauseWatchHistory || !settings.updateWatchProgress) return;
      if (!Number.isFinite(pos) || pos < 5) return;
      const nowMs = Date.now();
      if (!force && nowMs - lastSavedRef.current < 10_000) return;
      lastSavedRef.current = nowMs;
      const epKey =
        session.season != null && session.episode != null
          ? `s${session.season}e${session.episode}`
          : 'movie';
      void api
        .saveWatchProgress({
          id: `${session.apiName || 'Server'}::${session.mediaUrl}::${epKey}`,
          apiName: session.apiName || 'Server',
          mediaUrl: session.mediaUrl,
          episodeData: `cinemeta:${session.tvType || 'movie'}:${resolvedImdbId || ''}`,
          title: session.title,
          episodeName: session.episodeName ?? null,
          season: session.season ?? null,
          episode: session.episode ?? null,
          posterUrl: session.posterUrl ?? null,
          positionSecs: Math.floor(pos),
          durationSecs: Math.max(0, Math.floor(dur)),
          updatedAt: Math.floor(nowMs / 1000),
        })
        .catch(() => {});
    },
    [
      resolvedImdbId,
      session.apiName,
      session.episode,
      session.episodeName,
      session.mediaUrl,
      session.posterUrl,
      session.season,
      session.title,
      session.tvType,
      settings.pauseWatchHistory,
      settings.updateWatchProgress,
    ],
  );

  const sendVidariumCmd = useCallback((cmd: string, value?: unknown) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage({ type: 'vidarium', cmd, value }, VIDARIUM_ORIGIN);
  }, []);

  const handleClose = useCallback(() => {
    if (progressRef.current.time >= 5) {
      saveProgress(progressRef.current.time, progressRef.current.duration, true);
    }
    void refreshWatchHistory();
    onClose();
  }, [onClose, refreshWatchHistory, saveProgress]);

  const advanceToNextServer = useCallback(
    (reason: string) => {
      if (currentServer) {
        const nextMap = recordServerFailure(currentServer.id, reason);
        setTelemetry(nextMap);
        setFailedServerIds((prev) => new Set([...prev, currentServer.id]));
      }
      setActiveVidariumServer(null);
      setIsReady(false);
      setElapsedWaitSecs(0);
      startAttemptRef.current = Date.now();

      if (serverIndex + 1 < rankedServers.length) {
        setServerIndex((idx) => idx + 1);
      } else {
        setAllFailed(true);
        setErrorDetail(reason || 'All configured servers failed to respond.');
      }
    },
    [currentServer, rankedServers.length, serverIndex],
  );

  // Android Back closes open drawer first, then player
  useEffect(() => {
    const win = window as unknown as {
      __csServerPlayerBack?: () => boolean;
    };
    win.__csServerPlayerBack = () => {
      if (drawer) {
        setDrawer(null);
        return true;
      }
      handleClose();
      return true;
    };
    return () => {
      delete win.__csServerPlayerBack;
    };
  }, [drawer, handleClose]);

  // Reset attempt timer when server changes
  useEffect(() => {
    setIsReady(false);
    setElapsedWaitSecs(0);
    setAllFailed(false);
    setErrorDetail(null);
    startAttemptRef.current = Date.now();
  }, [serverIndex, reloadNonce, session.season, session.episode]);

  // Elapsed wait counter & automatic failover after 20s if Vidarium doesn't emit `ready`
  useEffect(() => {
    if (isReady || allFailed || resolvingId || !currentServer) return;
    const isGeneric = currentServer.protocol !== 'vidarium';
    const interval = window.setInterval(() => {
      const secs = Math.floor((Date.now() - startAttemptRef.current) / 1000);
      setElapsedWaitSecs(secs);
      // Generic embed templates don't emit postMessage `ready`; dismiss loader after 3.5s
      if (isGeneric && secs >= 4) {
        setIsReady(true);
        setTelemetry(recordServerSuccess(currentServer.id, secs * 1000));
        return;
      }
      if (!isGeneric && secs >= 22) {
        advanceToNextServer('Timed out connecting to server');
      }
    }, 1000);
    return () => window.clearInterval(interval);
  }, [advanceToNextServer, allFailed, currentServer, isReady, resolvingId]);

  // Auto-fade top bar after 5s once playing
  useEffect(() => {
    if (!isReady || drawer || hudCollapsed) return;
    const timer = window.setTimeout(() => setHudVisible(false), 5000);
    return () => window.clearTimeout(timer);
  }, [drawer, hudCollapsed, isReady, hudVisible]);

  // Listen for Vidarium `postMessage` events
  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== VIDARIUM_ORIGIN) return;
      const data = ev.data as VidariumMessagePayload | null;
      if (!data || data.type !== 'vidarium') return;

      if (data.event === 'ready') {
        const latency = Math.max(100, Date.now() - startAttemptRef.current);
        setIsReady(true);
        setAllFailed(false);
        setErrorDetail(null);
        if (currentServer) {
          setTelemetry(recordServerSuccess(currentServer.id, latency));
        }
        if (data.server) setActiveVidariumServer(data.server);
        window.setTimeout(() => sendVidariumCmd('state'), 250);
        return;
      }

      if (data.event === 'ack' && data.cmd === 'state' && data.ok && data.value) {
        if (Array.isArray(data.value.servers) && data.value.servers.length > 0) {
          setVidariumServers(data.value.servers);
        }
        if (data.value.server) setActiveVidariumServer(data.value.server);
        if (typeof data.value.duration === 'number' && data.value.duration > 0) {
          setDuration(data.value.duration);
          progressRef.current.duration = data.value.duration;
        }
        return;
      }

      if (data.event === 'time') {
        const t = typeof data.time === 'number' ? data.time : 0;
        const d = typeof data.duration === 'number' ? data.duration : progressRef.current.duration;
        setCurrentTime(t);
        if (d > 0) setDuration(d);
        progressRef.current = { time: t, duration: d };
        saveProgress(t, d, false);
        return;
      }

      if (data.event === 'server' && data.server) {
        setActiveVidariumServer(data.server);
        return;
      }

      if (data.event === 'episode' && data.season != null && data.episode != null) {
        const matchIdx = session.episodes?.findIndex(
          (ep) => ep.season === data.season && ep.episode === data.episode,
        );
        const match = matchIdx != null && matchIdx >= 0 ? session.episodes?.[matchIdx] : undefined;
        onSessionChange({
          ...session,
          season: data.season,
          episode: data.episode,
          episodeName: match?.name ?? `S${data.season} E${data.episode}`,
          currentEpisodeIndex: matchIdx != null && matchIdx >= 0 ? matchIdx : session.currentEpisodeIndex,
          startSecs: 0,
        });
        return;
      }

      if (data.event === 'ended') {
        saveProgress(progressRef.current.duration || progressRef.current.time, progressRef.current.duration, true);
        if (
          settings.serverModeAutoNext &&
          session.episodes &&
          session.currentEpisodeIndex != null &&
          session.currentEpisodeIndex + 1 < session.episodes.length
        ) {
          const nextIdx = session.currentEpisodeIndex + 1;
          const nextEp = session.episodes[nextIdx];
          onSessionChange({
            ...session,
            season: nextEp.season ?? session.season,
            episode: nextEp.episode ?? nextIdx + 1,
            episodeName: nextEp.name,
            currentEpisodeIndex: nextIdx,
            startSecs: 0,
          });
          notify(`Up next: ${nextEp.name}`, 'info');
        }
        return;
      }

      if (data.event === 'error') {
        const reason = data.reason || 'No stream available';
        advanceToNextServer(reason);
        return;
      }

      if (data.event === 'close') {
        handleClose();
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [
    advanceToNextServer,
    currentServer,
    handleClose,
    notify,
    onSessionChange,
    saveProgress,
    sendVidariumCmd,
    session,
    settings.serverModeAutoNext,
  ]);

  const handleSelectEmbedServer = (idx: number) => {
    setActiveVidariumServer(null);
    setAllFailed(false);
    setErrorDetail(null);
    setServerIndex(idx);
    setDrawer(null);
  };

  const handleSelectVidariumInternal = (name: string) => {
    setActiveVidariumServer(name);
    if (currentServer?.protocol === 'vidarium') {
      sendVidariumCmd('server', name);
    }
    setDrawer(null);
    notify(`Switched to ${name}`, 'info');
  };

  const handleRetryAll = () => {
    setFailedServerIds(new Set());
    setActiveVidariumServer(null);
    setAllFailed(false);
    setErrorDetail(null);
    setServerIndex(0);
    setReloadNonce((n) => n + 1);
  };

  const handleToggleOrientation = () => {
    const next = !landscape;
    setLandscape(next);
    void api.setScreenOrientation(next ? 'landscape' : 'portrait').catch(() => {});
  };

  const filterCss = buildDisplayFilterCss(
    toneId,
    brightnessPct,
    contrastPct,
    saturationPct,
  );
  const finishText = formatFinishTime(duration > currentTime ? duration - currentTime : 0);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-black text-white">
      {/* Main Embed Frame (never sandboxed — Vidarium blocks sandboxed iframes) */}
      <div className="relative flex-1 overflow-hidden bg-black">
        {embedUrl && !allFailed && (
          <iframe
            key={`${currentServer?.id}-${activeVidariumServer ?? 'auto'}-${reloadNonce}-${session.season ?? 0}-${session.episode ?? 0}`}
            ref={iframeRef}
            src={embedUrl}
            title={session.title}
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write"
            allowFullScreen
            style={{ filter: filterCss }}
            className="h-full w-full border-0 bg-black transition-[filter] duration-200"
          />
        )}

        {/* Cinematic Connecting Overlay with Instant Skip */}
        {(!isReady || resolvingId) && !allFailed && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/95 px-6 text-center">
            {(session.backdropUrl || session.posterUrl) && (
              <img
                src={session.backdropUrl || session.posterUrl || ''}
                alt=""
                className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25 blur-xl"
              />
            )}
            <div className="relative z-10 flex max-w-sm flex-col items-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20 backdrop-blur-md">
                <Loader2 className="h-7 w-7 animate-spin text-[var(--accent-brand)]" />
              </div>
              <h2 className="font-display text-xl font-black tracking-tight text-white">
                {session.title}
                {session.season != null && session.episode != null
                  ? ` · S${session.season} E${session.episode}`
                  : ''}
              </h2>
              <p className="mt-2 rounded-full bg-black/60 px-4 py-1.5 text-xs font-semibold text-white/90 ring-1 ring-white/15 backdrop-blur-md">
                {resolvingId
                  ? 'Resolving title ID...'
                  : `Connecting to ${activeVidariumServer || currentServer?.name || 'server'}${
                      elapsedWaitSecs > 0 ? ` · ${elapsedWaitSecs}s` : ''
                    }`}
              </p>
              <div className="mt-5 flex items-center gap-2.5">
                {!resolvingId && rankedServers.length > 1 && (
                  <button
                    type="button"
                    onClick={() => advanceToNextServer('Skipped by user')}
                    className="rounded-full bg-[var(--accent-brand)] px-4 py-2 text-xs font-bold text-[#14171C] active:scale-95"
                  >
                    Skip server
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawer('sources')}
                  className="rounded-full bg-white/12 px-4 py-2 text-xs font-semibold text-white ring-1 ring-white/15 active:scale-95"
                >
                  Sources
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="rounded-full bg-white/10 px-4 py-2 text-xs font-semibold text-white/85 active:scale-95"
                >
                  Back
                </button>
              </div>
            </div>
          </div>
        )}

        {/* All Servers Failed State */}
        {allFailed && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/95 px-6 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-rose-500/15 text-rose-400">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <h2 className="text-lg font-bold text-white">No web server responded</h2>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-white/70">
              {errorDetail || 'Every enabled embed server failed for this title.'}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={handleRetryAll}
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-brand)] px-5 py-2 text-xs font-bold text-[#14171C] active:scale-95"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry all servers
              </button>
              <button
                type="button"
                onClick={() => setDrawer('sources')}
                className="rounded-full bg-white/12 px-4 py-2 text-xs font-semibold text-white active:scale-95"
              >
                Choose server
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-full bg-white/10 px-4 py-2 text-xs font-semibold text-white/80 active:scale-95"
              >
                Back
              </button>
            </div>
          </div>
        )}

        {/* Compact Top Glass Bar (auto-fades & collapsible so iframe controls stay clear) */}
        <div
          className={`pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-2 px-3 pt-2.5 transition-opacity duration-300 ${
            hudVisible || drawer || hudCollapsed ? 'opacity-100' : 'opacity-25'
          }`}
        >
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleClose}
              aria-label="Back"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white ring-1 ring-white/15 backdrop-blur-md active:scale-92"
            >
              <ArrowLeft className="h-4.5 w-4.5" />
            </button>
            {!hudCollapsed && (
              <div className="max-w-[200px] truncate rounded-full bg-black/60 px-3 py-1.5 text-[11.5px] font-bold text-white ring-1 ring-white/12 backdrop-blur-md sm:max-w-[320px]">
                {session.title}
                {session.episodeName ? ` · ${session.episodeName}` : ''}
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5">
            {!hudCollapsed && (
              <>
                {finishText && (
                  <span className="hidden items-center gap-1 rounded-full bg-black/60 px-2.5 py-1.5 text-[10.5px] font-semibold text-white/90 ring-1 ring-white/12 backdrop-blur-md sm:inline-flex">
                    <Clock className="h-3 w-3 text-[var(--accent-brand)]" />
                    {finishText}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setHudVisible(true);
                    setDrawer(drawer === 'sources' ? null : 'sources');
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-black/65 px-3 text-[11px] font-bold text-white ring-1 ring-white/15 backdrop-blur-md active:scale-95"
                >
                  <Layers className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
                  {activeVidariumServer || currentServer?.name.split('·').pop()?.trim() || 'Servers'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHudVisible(true);
                    setDrawer(drawer === 'tone' ? null : 'tone');
                  }}
                  aria-label="Quality and Display Tone"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white ring-1 ring-white/15 backdrop-blur-md active:scale-92"
                >
                  <SlidersHorizontal className="h-4 w-4" />
                </button>
                {session.episodes && session.episodes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setHudVisible(true);
                      setDrawer(drawer === 'episodes' ? null : 'episodes');
                    }}
                    aria-label="Episodes"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white ring-1 ring-white/15 backdrop-blur-md active:scale-92"
                  >
                    <ListVideo className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleToggleOrientation}
                  aria-label="Rotate screen"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white ring-1 ring-white/15 backdrop-blur-md active:scale-92"
                >
                  <RotateCw className="h-4 w-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setHudCollapsed((v) => !v);
                setHudVisible(true);
              }}
              aria-label={hudCollapsed ? 'Show controls' : 'Hide controls'}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/65 text-white/90 ring-1 ring-white/15 backdrop-blur-md active:scale-92"
            >
              {hudCollapsed ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronUp className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Side Drawer: Sources & Telemetry */}
        {drawer === 'sources' && (
          <div
            className="absolute inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-[2px]"
            onClick={() => setDrawer(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-[340px] flex-col bg-[#12151c]/95 p-4 text-white shadow-2xl ring-1 ring-white/10 backdrop-blur-xl"
            >
              <div className="flex items-center justify-between pb-3">
                <div>
                  <h3 className="text-sm font-black">Servers &amp; Live Health</h3>
                  <p className="text-[10.5px] text-white/60">
                    {duration > 0 ? `${formatDuration(currentTime)} / ${formatDuration(duration)}` : 'Auto-failover active'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleRetryAll}
                    className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[10.5px] font-semibold text-white active:scale-95"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Retry all
                  </button>
                  <button
                    type="button"
                    onClick={() => setDrawer(null)}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                    Embed Providers
                  </p>
                  {rankedServers.map((srv, idx) => {
                    const active = idx === serverIndex && !allFailed;
                    const failed = failedServerIds.has(srv.id);
                    const rec = telemetry[srv.id];
                    const rate = getServerSuccessRate(rec);
                    return (
                      <button
                        key={srv.id}
                        type="button"
                        onClick={() => handleSelectEmbedServer(idx)}
                        className={`flex w-full flex-col gap-1 rounded-2xl p-3 text-left ring-1 transition-colors ${
                          active
                            ? 'bg-[var(--accent-brand)]/18 ring-[var(--accent-brand)]'
                            : 'bg-white/6 ring-white/10 active:bg-white/12'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-bold text-white">
                            {srv.name}
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[9.5px] font-bold ${
                              failed
                                ? 'bg-rose-500/20 text-rose-300'
                                : active
                                  ? 'bg-[var(--accent-brand)] text-[#14171C]'
                                  : 'bg-white/10 text-white/75'
                            }`}
                          >
                            {failed ? 'Failed' : active ? 'Active' : srv.protocol === 'vidarium' ? 'API' : 'Embed'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-white/65">
                          {srv.qualityTag && (
                            <span className="rounded bg-white/10 px-1.5 py-0.5 font-semibold text-white/85">
                              {srv.qualityTag}
                            </span>
                          )}
                          {srv.audioTag && (
                            <span className="rounded bg-white/10 px-1.5 py-0.5 font-semibold text-white/85">
                              {srv.audioTag}
                            </span>
                          )}
                          {rate != null && (
                            <span className={rate >= 70 ? 'text-emerald-300' : 'text-amber-300'}>
                              {rate}% ok
                            </span>
                          )}
                          {rec && rec.avgLatencyMs > 0 && (
                            <span>{(rec.avgLatencyMs / 1000).toFixed(1)}s</span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {vidariumServers.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                      Vidarium Internal Servers
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {vidariumServers.map((name) => {
                        const isCur =
                          activeVidariumServer?.toLowerCase() === name.toLowerCase();
                        return (
                          <button
                            key={name}
                            type="button"
                            onClick={() => handleSelectVidariumInternal(name)}
                            className={`rounded-xl px-2.5 py-2 text-left text-[11px] font-semibold ring-1 ${
                              isCur
                                ? 'bg-[var(--accent-brand)] text-[#14171C] ring-[var(--accent-brand)]'
                                : 'bg-white/6 text-white/85 ring-white/10 active:bg-white/12'
                            }`}
                          >
                            {name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Side Drawer: Tone, Quality, Speed & Subtitles */}
        {drawer === 'tone' && (
          <div
            className="absolute inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-[2px]"
            onClick={() => setDrawer(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-[340px] flex-col bg-[#12151c]/95 p-4 text-white shadow-2xl ring-1 ring-white/10 backdrop-blur-xl"
            >
              <div className="flex items-center justify-between pb-3">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-[var(--accent-brand)]" />
                  <h3 className="text-sm font-black">Tone, Quality &amp; Speed</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawer(null)}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-0.5 text-xs">
                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/50">
                    Quality
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(['auto', '4k', '1080', '720', '480'] as const).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          setQualityOverride(q);
                          if (currentServer?.protocol === 'vidarium') {
                            sendVidariumCmd('quality', q === '4k' ? '2160' : q);
                          }
                        }}
                        className={`rounded-full px-3 py-1.5 text-[11px] font-bold ${
                          qualityOverride === q
                            ? 'bg-[var(--accent-brand)] text-[#14171C]'
                            : 'bg-white/10 text-white/85'
                        }`}
                      >
                        {q === 'auto' ? 'Auto' : q === '4k' ? '4K' : `${q}p`}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/50">
                    Playback Speed
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {[0.75, 1, 1.25, 1.5, 1.75, 2].map((sp) => (
                      <button
                        key={sp}
                        type="button"
                        onClick={() => {
                          setSpeedOverride(sp);
                          sendVidariumCmd('speed', sp);
                        }}
                        className={`rounded-full px-3 py-1.5 text-[11px] font-bold ${
                          speedOverride === sp
                            ? 'bg-[var(--accent-brand)] text-[#14171C]'
                            : 'bg-white/10 text-white/85'
                        }`}
                      >
                        {sp}×
                      </button>
                    ))}
                  </div>
                </div>

                {currentServer?.protocol === 'vidarium' && (
                  <div>
                    <p className="mb-1.5 flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-white/50">
                      <Subtitles className="h-3 w-3" />
                      Subtitles Command
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: 'off', label: 'Off' },
                        ...SERVER_AUDIO_LANGS.filter((l) => l.id !== 'original').slice(0, 7),
                      ].map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => {
                            setSubLang(l.id);
                            sendVidariumCmd('subtitles', l.id);
                          }}
                          className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${
                            subLang === l.id
                              ? 'bg-[var(--accent-brand)] text-[#14171C]'
                              : 'bg-white/10 text-white/85'
                          }`}
                        >
                          {l.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-white/50">
                    Display Tone (Watchly-Style)
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {DISPLAY_TONE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setToneId(preset.id)}
                        className={`rounded-xl px-2.5 py-2 text-left ring-1 ${
                          toneId === preset.id
                            ? 'bg-[var(--accent-brand)]/20 text-white ring-[var(--accent-brand)]'
                            : 'bg-white/6 text-white/80 ring-white/10'
                        }`}
                      >
                        <div className="text-[11px] font-bold">{preset.label}</div>
                        <div className="text-[9.5px] text-white/55">{preset.hint}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5 rounded-2xl bg-white/5 p-3">
                  <label className="block">
                    <div className="mb-1 flex justify-between text-[10.5px] text-white/75">
                      <span>Brightness</span>
                      <span>{brightnessPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={150}
                      value={brightnessPct}
                      onChange={(e) => setBrightnessPct(Number(e.target.value))}
                      className="w-full accent-[var(--accent-brand)]"
                    />
                  </label>
                  <label className="block">
                    <div className="mb-1 flex justify-between text-[10.5px] text-white/75">
                      <span>Contrast</span>
                      <span>{contrastPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={70}
                      max={150}
                      value={contrastPct}
                      onChange={(e) => setContrastPct(Number(e.target.value))}
                      className="w-full accent-[var(--accent-brand)]"
                    />
                  </label>
                  <label className="block">
                    <div className="mb-1 flex justify-between text-[10.5px] text-white/75">
                      <span>Saturation</span>
                      <span>{saturationPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={170}
                      value={saturationPct}
                      onChange={(e) => setSaturationPct(Number(e.target.value))}
                      className="w-full accent-[var(--accent-brand)]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setToneId('original');
                      setBrightnessPct(100);
                      setContrastPct(100);
                      setSaturationPct(100);
                    }}
                    className="w-full rounded-full bg-white/10 py-1.5 text-[10.5px] font-semibold text-white/85"
                  >
                    Reset colors
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Side Drawer: TV Episodes */}
        {drawer === 'episodes' && session.episodes && (
          <div
            className="absolute inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-[2px]"
            onClick={() => setDrawer(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex h-full w-full max-w-[320px] flex-col bg-[#12151c]/95 p-4 text-white shadow-2xl ring-1 ring-white/10 backdrop-blur-xl"
            >
              <div className="flex items-center justify-between pb-3">
                <h3 className="text-sm font-black">Episodes</h3>
                <button
                  type="button"
                  onClick={() => setDrawer(null)}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
                {session.episodes.map((ep, idx) => {
                  const isCurrent =
                    ep.season === session.season && ep.episode === session.episode;
                  return (
                    <button
                      key={`${ep.season ?? 1}-${ep.episode ?? idx}-${ep.data}`}
                      type="button"
                      onClick={() => {
                        setDrawer(null);
                        onSessionChange({
                          ...session,
                          season: ep.season ?? 1,
                          episode: ep.episode ?? idx + 1,
                          episodeName: ep.name,
                          currentEpisodeIndex: idx,
                          startSecs: 0,
                        });
                      }}
                      className={`w-full rounded-xl px-3 py-2 text-left text-xs ring-1 ${
                        isCurrent
                          ? 'bg-[var(--accent-brand)]/20 font-bold text-white ring-[var(--accent-brand)]'
                          : 'bg-white/6 text-white/80 ring-white/10 active:bg-white/12'
                      }`}
                    >
                      <span className="mr-1.5 text-[10px] font-bold text-[var(--accent-brand)]">
                        S{ep.season ?? 1}·E{ep.episode ?? idx + 1}
                      </span>
                      {ep.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
