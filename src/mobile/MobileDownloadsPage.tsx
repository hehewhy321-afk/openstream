import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cast,
  ChevronRight,
  Download,
  Film,
  Link2,
  Loader2,
  Pause,
  Play,
  RotateCw,
  Trash2,
  Tv,
  X,
  XCircle,
} from 'lucide-react';
import * as api from '../api/tauri';
import { CastSheetModal, type CastMediaPayload } from '../components/CastSheetModal';
import { ScallopedBadge } from '../components/ExpressivePrimitives';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import type { DownloadTask, StorageStats } from '../types/cloudstream';
import { useChromeAutoHide } from '../utils/chromeScroll';
import {
  groupDownloads,
  normalizeDownloadGroupKey,
  type DownloadGroup,
} from '../utils/downloadGroups';
import { extractErrorMessage, formatBytes, formatEta, formatSpeed } from '../utils/format';

type DownloadFilter = 'all' | 'active' | 'paused' | 'ready' | 'failed';

function isTaskExpired(task: DownloadTask): boolean {
  if (task.expired) return true;
  const err = (task.error || '').toLowerCase();
  return err.includes('expired') || err.includes('http 403') || err.includes('http 410') || err.includes('http 404') || err.includes('http 401');
}

function taskPercent(task: DownloadTask): number {
  if (task.totalBytes && task.totalBytes > 0) {
    return Math.min(100, (task.bytesDownloaded / task.totalBytes) * 100);
  }
  return Math.min(100, Math.max(0, task.percent || 0));
}

const POSTER_CACHE_KEY = 'cs_dl_poster_cache_v1';

function readPosterCache(): Record<string, string> {
  try {
    const raw = localStorage.getItem(POSTER_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writePosterCache(cache: Record<string, string>) {
  try {
    localStorage.setItem(POSTER_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore storage quota errors
  }
}

export function MobileDownloadsPage() {
  const {
    startPlayback,
    notify,
    library,
    watchHistory,
    mobileChromeHidden,
    setMobileChromeHidden,
  } = useApp();
  const { onScroll: onChromeScroll } = useChromeAutoHide();
  const [tasks, setTasks] = useState<DownloadTask[]>([]);
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<DownloadFilter>('all');
  const [networkOpen, setNetworkOpen] = useState(false);
  const [streamUrl, setStreamUrl] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [castMedia, setCastMedia] = useState<CastMediaPayload | null>(null);
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [posterCache, setPosterCache] = useState<Record<string, string>>(() =>
    readPosterCache(),
  );
  const fetchingPostersRef = useRef<Set<string>>(new Set());

  // Hide dock/FAB while any bottom sheet or modal is open.
  useEffect(() => {
    if (selectedGroupKey || castMedia || networkOpen) {
      setMobileChromeHidden(true);
      return () => setMobileChromeHidden(false);
    }
  }, [castMedia, networkOpen, selectedGroupKey, setMobileChromeHidden]);

  // Register Downloads sub-back handler so Android Back closes sheets first.
  useEffect(() => {
    const win = window as unknown as {
      __csMobileSubBackMap?: Record<string, (() => boolean) | undefined>;
    };
    if (!win.__csMobileSubBackMap) win.__csMobileSubBackMap = {};
    win.__csMobileSubBackMap.downloads = () => {
      if (castMedia) {
        setCastMedia(null);
        return true;
      }
      if (selectedGroupKey) {
        setSelectedGroupKey(null);
        return true;
      }
      if (networkOpen) {
        setNetworkOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      if (win.__csMobileSubBackMap) delete win.__csMobileSubBackMap.downloads;
    };
  }, [castMedia, networkOpen, selectedGroupKey]);

  const loadData = useCallback(async () => {
    try {
      const [list, st] = await Promise.all([
        api.listDownloads(),
        api.getStorageStats().catch(() => null),
      ]);
      setTasks(list);
      if (st) setStats(st);
    } catch {
      // ignore in preview
    } finally {
      setLoading(false);
    }
  }, []);

  const hasActive = useMemo(
    () => tasks.some((t) => t.status === 'queued' || t.status === 'downloading'),
    [tasks],
  );

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const intervalMs = hasActive ? 1000 : 3000;
    const id = window.setInterval(loadData, intervalMs);
    return () => window.clearInterval(id);
  }, [hasActive, loadData]);

  const groups = useMemo(() => groupDownloads(tasks), [tasks]);

  // Close series sheet automatically if all episodes inside it were deleted.
  useEffect(() => {
    if (selectedGroupKey && !groups.some((g) => g.key === selectedGroupKey)) {
      setSelectedGroupKey(null);
    }
  }, [groups, selectedGroupKey]);

  const selectedGroup = useMemo(
    () => (selectedGroupKey ? groups.find((g) => g.key === selectedGroupKey) ?? null : null),
    [groups, selectedGroupKey],
  );

  // Build quick poster lookup from library and watchHistory.
  const localPosterLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of library) {
      if (item.posterUrl) {
        map.set(normalizeDownloadGroupKey(item.name), item.posterUrl);
      }
    }
    for (const wp of watchHistory) {
      if (wp.posterUrl) {
        const key = normalizeDownloadGroupKey(wp.title);
        if (!map.has(key)) map.set(key, wp.posterUrl);
      }
    }
    return map;
  }, [library, watchHistory]);

  const resolvePoster = useCallback(
    (group: DownloadGroup): string | null => {
      return (
        group.posterUrl ||
        localPosterLookup.get(group.key) ||
        posterCache[group.key] ||
        null
      );
    },
    [localPosterLookup, posterCache],
  );

  // Lazily fetch missing posters via metadata enrichment and persist in localStorage.
  useEffect(() => {
    if (!api.isTauriEnv() || groups.length === 0) return;
    let cancelled = false;

    for (const group of groups) {
      if (resolvePoster(group)) continue;
      if (fetchingPostersRef.current.has(group.key)) continue;
      fetchingPostersRef.current.add(group.key);
      api
        .enrichMediaMetadata({
          title: group.title,
          tvType: group.isSeries ? 'TvSeries' : 'Movie',
        })
        .then((meta) => {
          const found = meta?.posterUrl || meta?.backdropUrl || null;
          if (!found || cancelled) return;
          setPosterCache((prev) => {
            if (prev[group.key] === found) return prev;
            const next = { ...prev, [group.key]: found };
            writePosterCache(next);
            return next;
          });
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [groups, resolvePoster]);

  const activeTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.status === 'queued' || t.status === 'downloading')
        .sort((a, b) => (a.status === 'downloading' ? -1 : b.status === 'downloading' ? 1 : b.createdAt - a.createdAt)),
    [tasks],
  );

  const pausedTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.status === 'paused')
        .sort((a, b) => b.createdAt - a.createdAt),
    [tasks],
  );

  const counts = useMemo(() => {
    const active = activeTasks.length;
    const paused = pausedTasks.length;
    const ready = groups.filter((g) => g.completedCount > 0).length;
    const failed = tasks.filter((t) => t.status === 'failed' || t.status === 'cancelled').length;
    return { all: groups.length, active, paused, ready, failed };
  }, [activeTasks.length, pausedTasks.length, groups, tasks]);

  const visibleGroups = useMemo(() => {
    if (filter === 'active') return groups.filter((g) => g.activeCount > 0);
    if (filter === 'paused') return groups.filter((g) => g.pausedCount > 0);
    if (filter === 'ready') return groups.filter((g) => g.completedCount > 0);
    if (filter === 'failed') return groups.filter((g) => g.failedCount > 0);
    return groups;
  }, [filter, groups]);

  const totalTaskBytes = useMemo(
    () => groups.reduce((acc, g) => acc + g.totalBytes, 0),
    [groups],
  );
  const dlBytes = Math.max(stats?.downloadsBytes ?? 0, totalTaskBytes);
  const appBytes = stats
    ? stats.dbBytes + stats.pluginsBytes + stats.dexCacheBytes + dlBytes
    : dlBytes;
  const dlPct = Math.min(
    100,
    Math.max(dlBytes > 0 ? 4 : 0, Math.round((dlBytes / (10 * 1024 * 1024 * 1024)) * 100)),
  );

  const handlePlayNetwork = (e: React.FormEvent) => {
    e.preventDefault();
    const url = streamUrl.trim();
    if (!url) return;
    setNetworkOpen(false);
    setStreamUrl('');
    startPlayback({
      apiName: 'Network Stream',
      mediaUrl: url,
      title: url.split('/').pop()?.split('?')[0] || 'Network Stream',
      episodeData: url,
      links: [
        {
          name: 'Direct Network Stream',
          source: 'Network',
          url,
          linkType: url.toLowerCase().includes('.m3u8') ? 'M3u8' : 'Video',
          quality: 0,
          headers: {},
          isDrm: false,
        },
      ],
      subtitles: [],
      selectedLinkIndex: 0,
    });
  };

  const handlePause = async (id: string) => {
    setBusyId(id);
    try {
      await api.pauseDownload(id);
      await loadData();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleResume = async (id: string) => {
    setBusyId(id);
    try {
      await api.resumeDownload(id);
      notify('Resuming download…', 'info');
      await loadData();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handlePauseAll = async () => {
    try {
      const n = await api.pauseAllDownloads();
      if (n > 0) notify(`Paused ${n} download${n === 1 ? '' : 's'}`, 'info');
      await loadData();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  const handleResumeAll = async () => {
    try {
      const n = await api.resumeAllDownloads();
      if (n > 0) notify(`Resumed ${n} download${n === 1 ? '' : 's'}`, 'info');
      await loadData();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  const handleCancel = async (id: string) => {
    setBusyId(id);
    try {
      await api.cancelDownload(id);
      await loadData();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRetry = async (task: DownloadTask) => {
    setBusyId(task.id);
    try {
      await api.retryDownload(task.id);
      const pct = Math.round(taskPercent(task));
      notify(
        task.status !== 'cancelled' && pct > 0
          ? `Resuming from ${pct}%…`
          : 'Retrying download…',
        'info',
      );
      await loadData();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await api.deleteDownload(id);
      await loadData();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteGroup = async (group: DownloadGroup) => {
    setBusyId(`group:${group.key}`);
    try {
      for (const t of group.tasks) {
        await api.deleteDownload(t.id).catch(() => {});
      }
      setSelectedGroupKey(null);
      notify(`Deleted ${group.title}`, 'info');
      await loadData();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleClearFailed = async () => {
    const targets = tasks.filter((t) => t.status === 'failed' || t.status === 'cancelled');
    if (targets.length === 0) return;
    for (const t of targets) {
      await api.deleteDownload(t.id).catch(() => {});
    }
    notify(`Cleared ${targets.length} item${targets.length === 1 ? '' : 's'}`, 'info');
    await loadData();
  };

  const playOfflineTask = (task: DownloadTask, posterUrl?: string | null) => {
    startPlayback({
      apiName: 'Offline',
      mediaUrl: task.outputPath,
      title: task.title,
      posterUrl: posterUrl ?? task.posterUrl ?? null,
      episodeName: task.episodeName,
      episodeData: task.outputPath,
      links: [
        {
          name: 'Downloaded File',
          source: 'Offline',
          url: task.outputPath,
          linkType: 'Video',
          quality: 0,
          headers: {},
          isDrm: false,
        },
      ],
      subtitles: [],
      selectedLinkIndex: 0,
    });
  };

  const handleGroupPrimaryTap = (group: DownloadGroup) => {
    if (group.isSeries) {
      setSelectedGroupKey(group.key);
      return;
    }
    const task = group.tasks[0];
    if (!task) return;
    if (task.status === 'completed') {
      playOfflineTask(task, resolvePoster(group));
    } else if (task.status === 'paused') {
      void handleResume(task.id);
    } else if (task.status === 'downloading' || task.status === 'queued') {
      void handlePause(task.id);
    } else if (task.status === 'failed' || task.status === 'cancelled') {
      void handleRetry(task);
    }
  };

  const getNextEpisodeToPlay = (group: DownloadGroup): DownloadTask | null => {
    if (group.completedTasks.length === 0) return null;
    // Try matching most recent watchHistory item for this title
    const normTitle = group.key;
    const latestHist = watchHistory
      .filter((wp) => normalizeDownloadGroupKey(wp.title) === normTitle)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (latestHist?.episodeName) {
      const match = group.completedTasks.find(
        (t) =>
          (t.episodeName || '').toLowerCase() === latestHist.episodeName?.toLowerCase() ||
          t.outputPath === latestHist.mediaUrl,
      );
      if (match) return match;
    }
    return group.completedTasks[0];
  };

  return (
    <div className="relative flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
      {/* Minimal Header + Single-Line Storage Bar */}
      <div
        style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
        className="px-4 pb-3"
      >
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="font-display text-[24px] font-black tracking-tight text-[var(--text-primary)]">
            Downloads
          </h1>
          <div className="flex items-center gap-2">
            {counts.active > 0 && (
              <button
                type="button"
                onClick={() => void handlePauseAll()}
                className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 active:scale-95"
              >
                <Pause className="h-3 w-3" />
                Pause all
              </button>
            )}
            {counts.paused > 0 && (
              <button
                type="button"
                onClick={() => void handleResumeAll()}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-brand-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-brand)] active:scale-95"
              >
                <Play className="h-3 w-3 fill-current" />
                Resume all
              </button>
            )}
            {counts.failed > 0 && (
              <button
                type="button"
                onClick={() => void handleClearFailed()}
                className="rounded-full bg-rose-500/12 px-2.5 py-1 text-[11px] font-semibold text-rose-400 active:scale-95"
              >
                Clear failed
              </button>
            )}
            <span className="text-[12px] font-semibold text-[var(--text-secondary)]">
              {formatBytes(dlBytes)} saved
            </span>
          </div>
        </div>

        {/* Single-line compact storage indicator */}
        <div className="mt-2.5 flex items-center gap-2.5">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-control)]">
            <div
              className="h-full rounded-full bg-[var(--accent-brand)] transition-[width] duration-300"
              style={{ width: `${dlPct}%` }}
            />
          </div>
          <span className="shrink-0 text-[10.5px] font-medium text-[var(--text-muted)]">
            {formatBytes(appBytes)} app total
          </span>
        </div>

        {/* Slim Filter Chips */}
        <div className="no-scrollbar mt-3 flex items-center gap-2 overflow-x-auto">
          {(
            [
              ['all', `All${counts.all > 0 ? ` · ${counts.all}` : ''}`],
              ['active', `Active${counts.active > 0 ? ` · ${counts.active}` : ''}`],
              ['paused', `Paused${counts.paused > 0 ? ` · ${counts.paused}` : ''}`],
              ['ready', `Ready${counts.ready > 0 ? ` · ${counts.ready}` : ''}`],
              ['failed', `Failed${counts.failed > 0 ? ` · ${counts.failed}` : ''}`],
            ] as Array<[DownloadFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
                filter === id
                  ? 'bg-[var(--accent-brand)] font-bold text-[#14171C]'
                  : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content */}
      <div onScroll={onChromeScroll} className="flex-1 overflow-y-auto px-4 pb-32">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-24 text-[var(--text-secondary)]">
            <Loader2 className="mb-2 h-6 w-6 animate-spin text-[var(--accent-brand)]" />
            <span className="text-xs">Loading downloads…</span>
          </div>
        ) : visibleGroups.length === 0 && (filter !== 'active' || activeTasks.length === 0) ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <ScallopedBadge bg="#30416e" color="#dce6ff" size={120}>
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#dce6ff] text-[#1e2d52]">
                <Download className="h-5.5 w-5.5" />
              </span>
            </ScallopedBadge>
            <p className="font-display mt-5 text-[21px] font-black text-[var(--text-primary)]">
              {filter === 'all' ? 'nothing downloaded yet' : `nothing ${filter} right now`}
            </p>
            <p className="mt-1.5 max-w-[260px] text-[13px] leading-relaxed text-[var(--text-secondary)]">
              Tap Download on any movie or episode to watch offline without buffering.
            </p>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            {/* Compact Active Progress Rows */}
            {(filter === 'all' || filter === 'active') && activeTasks.length > 0 && (
              <div className="space-y-2 pb-1">
                <p className="px-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Downloading now
                </p>
                {activeTasks.map((task) => {
                  const pct = taskPercent(task);
                  const busy = busyId === task.id;
                  const eta = task.etaSecs != null && task.etaSecs > 0 ? formatEta(task.etaSecs) : '';
                  const conns = task.activeConnections ?? 0;
                  return (
                    <div
                      key={`active-${task.id}`}
                      className="rounded-2xl bg-[var(--bg-card)] px-3.5 py-3 ring-1 ring-[var(--border-hairline)]"
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-[13px] font-bold text-[var(--text-primary)]">
                              {task.title}
                              {task.episodeName ? (
                                <span className="font-medium text-[var(--text-secondary)]">
                                  {' '}· {task.episodeName}
                                </span>
                              ) : null}
                            </p>
                            {conns > 1 && (
                              <span className="shrink-0 rounded-md bg-[var(--accent-brand-soft)] px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--accent-brand)]">
                                {conns}×
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                            {formatBytes(task.bytesDownloaded)}
                            {task.totalBytes ? ` / ${formatBytes(task.totalBytes)}` : ''} ·{' '}
                            <span className="font-semibold text-[var(--accent-brand)]">
                              {task.status === 'queued' ? 'Queued' : `${pct.toFixed(0)}%`}
                            </span>
                            {task.status === 'downloading' && (task.speedBps ?? 0) > 0 && (
                              <> · {formatSpeed(task.speedBps)}</>
                            )}
                            {task.status === 'downloading' && eta && (
                              <> · {eta} left</>
                            )}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handlePause(task.id)}
                            aria-label="Pause download"
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-92 disabled:opacity-40"
                          >
                            <Pause className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleCancel(task.id)}
                            aria-label="Cancel download"
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/12 text-rose-400 active:scale-92 disabled:opacity-40"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-control)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent-brand)] transition-[width] duration-300"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Paused Quick Rows */}
            {(filter === 'all' || filter === 'paused') && pausedTasks.length > 0 && (
              <div className="space-y-2 pb-1">
                <p className="px-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Paused
                </p>
                {pausedTasks.map((task) => {
                  const pct = taskPercent(task);
                  const busy = busyId === task.id;
                  return (
                    <div
                      key={`paused-${task.id}`}
                      className="rounded-2xl bg-[var(--bg-card)] px-3.5 py-3 ring-1 ring-amber-400/20"
                    >
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-bold text-[var(--text-primary)]">
                            {task.title}
                            {task.episodeName ? (
                              <span className="font-medium text-[var(--text-secondary)]">
                                {' '}· {task.episodeName}
                              </span>
                            ) : null}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                            {formatBytes(task.bytesDownloaded)}
                            {task.totalBytes ? ` / ${formatBytes(task.totalBytes)}` : ''} ·{' '}
                            <span className="font-semibold text-amber-300">
                              Paused at {pct.toFixed(0)}%
                            </span>
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResume(task.id)}
                            aria-label="Resume download"
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-brand)] text-[#14171C] active:scale-92 disabled:opacity-40"
                          >
                            <Play className="h-3.5 w-3.5 fill-current pl-0.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDelete(task.id)}
                            aria-label="Delete download"
                            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-rose-500/15 active:text-rose-400 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-control)]">
                        <div
                          className="h-full rounded-full bg-amber-400/80 transition-[width] duration-300"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Grouped Title Cards (one minimal card per movie or series) */}
            {visibleGroups.length > 0 && (
              <div className="space-y-2.5">
                {(filter === 'all' || filter === 'active') && activeTasks.length > 0 && (
                  <p className="px-0.5 pt-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Your library
                  </p>
                )}
                {visibleGroups.map((group) => {
                  const poster = resolvePoster(group);
                  const singleTask = !group.isSeries ? group.tasks[0] : null;
                  const metaParts = [
                    group.isSeries
                      ? `${group.completedCount} ${group.completedCount === 1 ? 'ep' : 'eps'} ready`
                      : singleTask?.status === 'completed'
                        ? 'Ready offline'
                        : singleTask?.status === 'downloading'
                          ? `${taskPercent(singleTask).toFixed(0)}%${(singleTask.speedBps ?? 0) > 0 ? ` · ${formatSpeed(singleTask.speedBps)}` : ''}`
                          : singleTask?.status === 'paused'
                            ? `Paused · ${taskPercent(singleTask).toFixed(0)}%`
                            : singleTask?.status === 'queued'
                              ? 'Queued'
                              : singleTask && isTaskExpired(singleTask)
                                ? 'Link expired'
                                : singleTask && taskPercent(singleTask) > 0
                                  ? `Failed at ${taskPercent(singleTask).toFixed(0)}%`
                                  : 'Failed',
                    group.totalBytes > 0 ? formatBytes(group.totalBytes) : null,
                    group.pausedCount > 0 && group.isSeries ? `${group.pausedCount} paused` : null,
                    group.failedCount > 0 && group.isSeries ? `${group.failedCount} failed` : null,
                  ].filter(Boolean);

                  const isSeriesActive = group.activeCount > 0;
                  const isSeriesPaused = group.pausedCount > 0;
                  const busySingle = singleTask ? busyId === singleTask.id : false;
                  const singleExpired = singleTask ? isTaskExpired(singleTask) : false;

                  return (
                    <div
                      key={group.key}
                      className="flex items-center gap-3.5 rounded-[22px] bg-[var(--bg-card)] p-2.5 ring-1 ring-[var(--border-hairline)] transition-transform active:scale-[0.988]"
                    >
                      <button
                        type="button"
                        onClick={() => handleGroupPrimaryTap(group)}
                        className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                      >
                        <div className="relative w-[64px] shrink-0 overflow-hidden rounded-[14px] bg-[var(--bg-control)] aspect-[2/3]">
                          {poster ? (
                            <ProxiedImage
                              src={poster}
                              alt={group.title}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
                              {group.isSeries ? (
                                <Tv className="h-5 w-5" />
                              ) : (
                                <Film className="h-5 w-5" />
                              )}
                            </div>
                          )}
                          {group.isSeries && (
                            <span className="keep-dark-overlay absolute bottom-1.5 right-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[9.5px] font-bold text-white backdrop-blur-xs">
                              {group.tasks.length}
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1 py-0.5">
                          <h3 className="truncate text-[15px] font-extrabold leading-tight text-[var(--text-primary)]">
                            {group.title}
                          </h3>
                          <p className="mt-1 truncate text-[12px] font-medium text-[var(--text-secondary)]">
                            {metaParts.join(' · ')}
                          </p>
                          <div className="mt-2 flex items-center gap-1.5">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isSeriesActive
                                  ? 'bg-[var(--accent-brand)] animate-pulse'
                                  : isSeriesPaused
                                    ? 'bg-amber-400'
                                    : group.completedCount > 0
                                      ? 'bg-emerald-400'
                                      : 'bg-rose-400'
                              }`}
                            />
                            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                              {group.isSeries
                                ? 'Series · Tap for episodes'
                                : singleTask?.status === 'completed'
                                  ? 'Movie · Tap to play'
                                  : singleTask?.status === 'paused'
                                    ? 'Tap to resume'
                                    : singleTask?.status === 'failed' || singleTask?.status === 'cancelled'
                                      ? singleExpired
                                        ? 'Link expired · Re-fetch source'
                                        : taskPercent(singleTask) > 0
                                          ? 'Tap to resume from saved point'
                                          : 'Tap to retry'
                                      : 'In progress'}
                            </span>
                          </div>
                        </div>
                      </button>

                      {/* Minimal right-hand control */}
                      {group.isSeries ? (
                        <button
                          type="button"
                          onClick={() => setSelectedGroupKey(group.key)}
                          aria-label={`Open ${group.title} episodes`}
                          className="mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-secondary)] active:scale-92"
                        >
                          <ChevronRight className="h-4.5 w-4.5" />
                        </button>
                      ) : singleTask?.status === 'completed' ? (
                        <div className="mr-1 flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => playOfflineTask(singleTask, poster)}
                            aria-label={`Play ${group.title}`}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent-brand)] text-[#14171C] shadow-sm active:scale-92"
                          >
                            <Play className="h-4 w-4 fill-current pl-0.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busySingle}
                            onClick={() => void handleDelete(singleTask.id)}
                            aria-label={`Delete ${group.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-rose-500/15 active:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ) : singleTask?.status === 'paused' ? (
                        <div className="mr-1 flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={busySingle}
                            onClick={() => void handleResume(singleTask.id)}
                            aria-label={`Resume ${group.title}`}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent-brand)] text-[#14171C] shadow-sm active:scale-92"
                          >
                            {busySingle ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Play className="h-4 w-4 fill-current pl-0.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busySingle}
                            onClick={() => void handleDelete(singleTask.id)}
                            aria-label={`Delete ${group.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-rose-500/15 active:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ) : singleTask && (singleTask.status === 'failed' || singleTask.status === 'cancelled') ? (
                        <div className="mr-1 flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={busySingle}
                            onClick={() => void handleRetry(singleTask)}
                            aria-label={`Retry ${group.title}`}
                            className={`flex h-9 w-9 items-center justify-center rounded-full active:scale-92 ${
                              singleExpired
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand)]'
                            }`}
                          >
                            {busySingle ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : singleExpired ? (
                              <AlertTriangle className="h-4 w-4" />
                            ) : (
                              <RotateCw className="h-4 w-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busySingle}
                            onClick={() => void handleDelete(singleTask.id)}
                            aria-label={`Delete ${group.title}`}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-rose-500/15 active:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ) : singleTask && (singleTask.status === 'downloading' || singleTask.status === 'queued') ? (
                        <div className="mr-1 flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={busySingle}
                            onClick={() => void handlePause(singleTask.id)}
                            aria-label={`Pause ${group.title}`}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-92"
                          >
                            <Pause className="h-4 w-4" />
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Floating Network Stream pill */}
      <div
        className={`fixed right-4 bottom-[calc(92px+var(--cs-inset-bottom,18px))] z-20 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          mobileChromeHidden ? 'pointer-events-none translate-y-24 opacity-0' : 'translate-y-0 opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={() => setNetworkOpen(true)}
          className="liquid-glass-pill inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-[12px] font-semibold text-[var(--text-primary)] active:scale-95"
        >
          <Link2 className="h-4 w-4 text-[var(--accent-brand)]" />
          Network stream
        </button>
      </div>

      {/* Series Episodes Bottom Sheet */}
      {selectedGroup && (() => {
        const poster = resolvePoster(selectedGroup);
        const nextEp = getNextEpisodeToPlay(selectedGroup);
        const deletingAll = busyId === `group:${selectedGroup.key}`;
        return (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-[2px]"
            onClick={() => setSelectedGroupKey(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 16px)' }}
              className="cs-sheet-up flex max-h-[82vh] w-full max-w-[520px] flex-col rounded-t-[30px] bg-[var(--bg-sidebar)] text-[var(--text-primary)] shadow-2xl ring-1 ring-white/10"
            >
              <div className="mx-auto mt-2.5 mb-2 h-1 w-10 rounded-full bg-white/20" />

              {/* Sheet Header */}
              <div className="flex items-start gap-3.5 px-5 pt-2 pb-4">
                <div className="w-[64px] shrink-0 overflow-hidden rounded-[14px] bg-[var(--bg-control)] aspect-[2/3]">
                  {poster ? (
                    <ProxiedImage
                      src={poster}
                      alt={selectedGroup.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
                      <Tv className="h-5 w-5" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1 pt-0.5">
                  <h2 className="font-display line-clamp-2 text-[20px] font-black leading-tight">
                    {selectedGroup.title}
                  </h2>
                  <p className="mt-1 text-[12px] font-medium text-[var(--text-secondary)]">
                    {selectedGroup.tasks.length} episode{selectedGroup.tasks.length === 1 ? '' : 's'} ·{' '}
                    {formatBytes(selectedGroup.totalBytes)}
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    {nextEp && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedGroupKey(null);
                          playOfflineTask(nextEp, poster);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-brand)] px-4 py-1.5 text-[12px] font-bold text-[#14171C] active:scale-95"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        Play next
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={deletingAll}
                      onClick={() => void handleDeleteGroup(selectedGroup)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/12 px-3.5 py-1.5 text-[12px] font-semibold text-rose-400 active:scale-95 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete all
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedGroupKey(null)}
                  aria-label="Close"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-secondary)] active:scale-92"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mx-5 h-px bg-[var(--border-hairline)]" />

              {/* Episode Rows */}
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pt-3 pb-2">
                {selectedGroup.tasks.map((task) => {
                  const isDone = task.status === 'completed';
                  const isActive = task.status === 'queued' || task.status === 'downloading';
                  const isPaused = task.status === 'paused';
                  const isFailed = task.status === 'failed' || task.status === 'cancelled';
                  const expired = isTaskExpired(task);
                  const pct = taskPercent(task);
                  const busy = busyId === task.id;
                  const eta = task.etaSecs != null && task.etaSecs > 0 ? formatEta(task.etaSecs) : '';
                  const conns = task.activeConnections ?? 0;
                  const epSize =
                    isDone && task.totalBytes && task.totalBytes > task.bytesDownloaded
                      ? task.totalBytes
                      : task.bytesDownloaded;

                  return (
                    <div
                      key={task.id}
                      className="flex items-center gap-3 rounded-2xl bg-[var(--bg-card)] px-3.5 py-3 ring-1 ring-[var(--border-hairline)]"
                    >
                      <button
                        type="button"
                        disabled={!isDone}
                        onClick={() => {
                          if (!isDone) return;
                          setSelectedGroupKey(null);
                          playOfflineTask(task, poster);
                        }}
                        className="min-w-0 flex-1 text-left disabled:opacity-90"
                      >
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-[13.5px] font-bold text-[var(--text-primary)]">
                            {task.episodeName || task.title}
                          </p>
                          {isActive && conns > 1 && (
                            <span className="shrink-0 rounded bg-[var(--accent-brand-soft)] px-1 py-0.5 text-[9px] font-bold text-[var(--accent-brand)]">
                              {conns}×
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11.5px] text-[var(--text-secondary)]">
                          {isDone
                            ? `${formatBytes(epSize)} · Ready offline`
                            : isActive
                              ? `${pct.toFixed(0)}% · ${formatBytes(task.bytesDownloaded)}${(task.speedBps ?? 0) > 0 ? ` · ${formatSpeed(task.speedBps)}` : ''}${eta ? ` · ${eta}` : ''}`
                              : isPaused
                                ? `Paused at ${pct.toFixed(0)}% · ${formatBytes(task.bytesDownloaded)}`
                                : task.status === 'cancelled'
                                  ? 'Cancelled'
                                  : expired
                                    ? 'Link expired · Re-fetch source'
                                    : pct > 0
                                      ? `Failed at ${pct.toFixed(0)}% · Tap retry to resume`
                                      : 'Failed'}
                        </p>
                        {(isActive || isPaused) && (
                          <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-control)]">
                            <div
                              className={`h-full rounded-full transition-[width] ${
                                isPaused ? 'bg-amber-400/80' : 'bg-[var(--accent-brand)]'
                              }`}
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                        )}
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        {isDone && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedGroupKey(null);
                                playOfflineTask(task, poster);
                              }}
                              aria-label="Play episode"
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-brand)] text-[#14171C] active:scale-92"
                            >
                              <Play className="h-3.5 w-3.5 fill-current pl-0.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedGroupKey(null);
                                setCastMedia({
                                  title: task.title,
                                  subtitle: task.episodeName || 'Offline file',
                                  url: task.outputPath,
                                  linkType: 'Video',
                                });
                              }}
                              aria-label="Cast episode"
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-92"
                            >
                              <Cast className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
                            </button>
                          </>
                        )}
                        {isActive && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePause(task.id)}
                              aria-label="Pause download"
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-92"
                            >
                              <Pause className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleCancel(task.id)}
                              aria-label="Cancel download"
                              className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 active:scale-92"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        {isPaused && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResume(task.id)}
                            aria-label="Resume download"
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-brand)] text-[#14171C] active:scale-92"
                          >
                            <Play className="h-3.5 w-3.5 fill-current pl-0.5" />
                          </button>
                        )}
                        {isFailed && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRetry(task)}
                            aria-label="Retry download"
                            className={`flex h-8 w-8 items-center justify-center rounded-full active:scale-92 ${
                              expired
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand)]'
                            }`}
                          >
                            {busy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : expired ? (
                              <AlertTriangle className="h-3.5 w-3.5" />
                            ) : (
                              <RotateCw className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(task.id)}
                          aria-label="Delete episode"
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-rose-500/15 active:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Network stream modal */}
      {networkOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-5"
          onClick={() => setNetworkOpen(false)}
        >
          <form
            onSubmit={handlePlayNetwork}
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full max-w-sm rounded-3xl p-5 text-[var(--text-primary)]"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">Play Network Stream</h3>
              <button
                type="button"
                onClick={() => setNetworkOpen(false)}
                className="rounded-full p-1 text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="url"
              value={streamUrl}
              onChange={(e) => setStreamUrl(e.target.value)}
              placeholder="https://... (.m3u8, .mp4, .mkv)"
              autoFocus
              className="mb-4 h-11 w-full rounded-xl bg-[var(--bg-control)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
            />
            <button
              type="submit"
              className="w-full rounded-full bg-[var(--accent-brand)] py-2.5 text-sm font-bold text-[#14171C]"
            >
              Play Stream
            </button>
          </form>
        </div>
      )}

      {castMedia && (
        <CastSheetModal media={castMedia} onClose={() => setCastMedia(null)} />
      )}
    </div>
  );
}
