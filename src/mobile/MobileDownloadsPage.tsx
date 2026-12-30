import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Cast,
  Download,
  Link2,
  Loader2,
  Play,
  RotateCw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import * as api from '../api/tauri';
import { ScallopedBadge } from '../components/ExpressivePrimitives';
import { CastSheetModal, type CastMediaPayload } from '../components/CastSheetModal';
import { useApp } from '../context/AppContext';
import type { DownloadTask, StorageStats } from '../types/cloudstream';
import { useChromeAutoHide } from '../utils/chromeScroll';
import { extractErrorMessage, formatBytes } from '../utils/format';

type DownloadFilter = 'all' | 'active' | 'completed' | 'failed';

export function MobileDownloadsPage() {
  const { startPlayback, notify, mobileChromeHidden } = useApp();
  const { onScroll: onChromeScroll } = useChromeAutoHide();
  const [tasks, setTasks] = useState<DownloadTask[]>([]);
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<DownloadFilter>('all');
  const [networkOpen, setNetworkOpen] = useState(false);
  const [streamUrl, setStreamUrl] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [castMedia, setCastMedia] = useState<CastMediaPayload | null>(null);

  // Register Downloads sub-back handler so Back closes cast/network modal first.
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
      if (networkOpen) {
        setNetworkOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      if (win.__csMobileSubBackMap) delete win.__csMobileSubBackMap.downloads;
    };
  }, [castMedia, networkOpen]);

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

  useEffect(() => {
    void loadData();
    const id = window.setInterval(loadData, 1500);
    return () => window.clearInterval(id);
  }, [loadData]);

  const counts = useMemo(() => {
    const active = tasks.filter((t) => t.status === 'queued' || t.status === 'downloading').length;
    const completed = tasks.filter((t) => t.status === 'completed').length;
    const failed = tasks.filter((t) => t.status === 'failed' || t.status === 'cancelled').length;
    return { all: tasks.length, active, completed, failed };
  }, [tasks]);

  const visibleTasks = useMemo(() => {
    const sorted = [...tasks].sort((a, b) => {
      const rank = (s: DownloadTask['status']) =>
        s === 'downloading' ? 0 : s === 'queued' ? 1 : s === 'completed' ? 2 : 3;
      const diff = rank(a.status) - rank(b.status);
      return diff !== 0 ? diff : b.createdAt - a.createdAt;
    });
    if (filter === 'active') {
      return sorted.filter((t) => t.status === 'queued' || t.status === 'downloading');
    }
    if (filter === 'completed') {
      return sorted.filter((t) => t.status === 'completed');
    }
    if (filter === 'failed') {
      return sorted.filter((t) => t.status === 'failed' || t.status === 'cancelled');
    }
    return sorted;
  }, [filter, tasks]);

  const appBytes = stats
    ? stats.dbBytes + stats.pluginsBytes + stats.dexCacheBytes + stats.downloadsBytes
    : 0;
  const appPct = Math.min(
    100,
    Math.max(appBytes > 0 ? 4 : 0, Math.round((appBytes / (10 * 1024 * 1024 * 1024)) * 100)),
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

  const handleRetry = async (id: string) => {
    setBusyId(id);
    try {
      await api.retryDownload(id);
      notify('Retrying download...', 'info');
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

  const handleClearFailed = async () => {
    const targets = tasks.filter((t) => t.status === 'failed' || t.status === 'cancelled');
    if (targets.length === 0) return;
    for (const t of targets) {
      await api.deleteDownload(t.id).catch(() => {});
    }
    notify(`Cleared ${targets.length} item${targets.length === 1 ? '' : 's'}`, 'info');
    await loadData();
  };

  const playOfflineTask = (task: DownloadTask) => {
    startPlayback({
      apiName: 'Offline',
      mediaUrl: task.outputPath,
      title: task.title,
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

  return (
    <div className="relative flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
      {/* Top Internal Storage bar */}
      <div
        style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
        className="px-4 pb-3"
      >
        <div className="mb-2 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
              Downloads
            </h1>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Internal Storage • {formatBytes(appBytes)}
            </p>
          </div>
          {counts.failed > 0 && (
            <button
              type="button"
              onClick={() => void handleClearFailed()}
              className="rounded-full bg-[var(--bg-control)] px-3 py-1.5 text-[11px] font-semibold text-rose-400 active:scale-95"
            >
              Clear Failed
            </button>
          )}
        </div>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-control)]">
          <div
            className="h-full rounded-full bg-[var(--accent-brand)] transition-[width]"
            style={{ width: `${appPct}%` }}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--accent-brand)]" />
            App • {formatBytes(appBytes)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--text-primary)]" />
            Downloads • {formatBytes(stats?.downloadsBytes ?? 0)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--text-muted)]" />
            Plugins • {formatBytes(stats?.pluginsBytes ?? 0)}
          </span>
        </div>

        {/* Filter pills */}
        <div className="no-scrollbar mt-3 flex items-center gap-2 overflow-x-auto">
          {(
            [
              ['all', `All (${counts.all})`],
              ['active', `Active (${counts.active})`],
              ['completed', `Completed (${counts.completed})`],
              ['failed', `Failed (${counts.failed})`],
            ] as Array<[DownloadFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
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

      {/* Main Downloads List */}
      <div onScroll={onChromeScroll} className="flex-1 overflow-y-auto px-4 pb-28">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-[var(--text-secondary)]">
            <Loader2 className="mb-2 h-6 w-6 animate-spin text-[var(--accent-brand)]" />
            <span className="text-xs">Loading downloads...</span>
          </div>
        ) : visibleTasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <ScallopedBadge bg="#30416e" color="#dce6ff" size={132}>
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#dce6ff] text-[#1e2d52]">
                <Download className="h-6 w-6" />
              </span>
            </ScallopedBadge>
            <p className="font-display mt-6 text-[22px] font-black text-[var(--text-primary)]">
              {filter === 'all' ? 'nothing downloaded yet' : `nothing ${filter} yet`}
            </p>
            <p className="mt-2 max-w-[270px] text-[13px] leading-relaxed text-[var(--text-secondary)]">
              going somewhere with no internet? tap Download on a movie or episode first, future you will be happy
            </p>
          </div>
        ) : (
          <div className="space-y-3 pt-1">
            {visibleTasks.map((task) => {
              const isActive = task.status === 'queued' || task.status === 'downloading';
              const isDone = task.status === 'completed';
              const isFailed = task.status === 'failed' || task.status === 'cancelled';
              const pct =
                task.totalBytes && task.totalBytes > 0
                  ? Math.min(100, (task.bytesDownloaded / task.totalBytes) * 100)
                  : Math.min(100, Math.max(0, task.percent || 0));
              const busy = busyId === task.id;

              return (
                <div
                  key={task.id}
                  className="rounded-2xl bg-[var(--bg-card)] p-3.5 ring-1 ring-[var(--border-hairline)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {task.title}
                        </h3>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                            isDone
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : task.status === 'failed'
                              ? 'bg-rose-500/15 text-rose-400'
                              : task.status === 'cancelled'
                              ? 'bg-slate-500/20 text-slate-400'
                              : 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand)]'
                          }`}
                        >
                          {task.status}
                        </span>
                      </div>
                      {task.episodeName && (
                        <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                          {task.episodeName}
                        </p>
                      )}
                      <p className="mt-1 truncate font-mono text-[10.5px] text-[var(--text-muted)]">
                        {task.outputPath}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(task.id)}
                      aria-label="Delete download"
                      className="rounded-full p-2 text-[var(--text-muted)] active:bg-rose-500/15 active:text-rose-400 disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Progress bar */}
                  <div className="mt-3">
                    <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                      <span>
                        {formatBytes(task.bytesDownloaded)}
                        {task.totalBytes ? ` / ${formatBytes(task.totalBytes)}` : ''}
                      </span>
                      <span className="font-mono font-bold text-[var(--text-primary)]">
                        {pct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-control)]">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isDone
                            ? 'bg-emerald-500'
                            : task.status === 'failed'
                            ? 'bg-rose-500'
                            : task.status === 'cancelled'
                            ? 'bg-slate-500'
                            : 'bg-[var(--accent-brand)]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  {task.error && (
                    <p className="mt-2 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
                      {task.error}
                    </p>
                  )}

                  {/* Row Actions */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {isDone && (
                      <>
                        <button
                          type="button"
                          onClick={() => playOfflineTask(task)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-brand)] px-4 py-1.5 text-xs font-bold text-[#14171C] active:scale-95"
                        >
                          <Play className="h-3.5 w-3.5 fill-[#14171C]" />
                          Play Offline
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCastMedia({
                              title: task.title,
                              subtitle: task.episodeName || 'Offline file',
                              url: task.outputPath,
                              linkType: 'Video',
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-control)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] active:scale-95"
                        >
                          <Cast className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
                          Cast
                        </button>
                      </>
                    )}
                    {isActive && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCancel(task.id)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3.5 py-1.5 text-xs font-semibold text-amber-300 active:scale-95 disabled:opacity-40"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    )}
                    {isFailed && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRetry(task.id)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-brand-soft)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-brand)] active:scale-95 disabled:opacity-40"
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCw className="h-3.5 w-3.5" />
                        )}
                        Retry
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Network Stream pill */}
      <div
        className={`fixed right-4 bottom-[calc(92px+var(--cs-inset-bottom,18px))] z-20 flex flex-col items-end gap-2.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          mobileChromeHidden ? 'pointer-events-none translate-y-24 opacity-0' : 'translate-y-0 opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={() => setNetworkOpen(true)}
          className="liquid-glass-pill inline-flex items-center gap-2 rounded-full px-4 py-3 text-xs font-semibold text-[var(--text-primary)]"
        >
          <Link2 className="h-4 w-4 text-[var(--accent-brand)]" />
          Network stream
        </button>
      </div>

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
