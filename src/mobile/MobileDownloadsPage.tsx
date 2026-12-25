import { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Link2,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { useApp } from '../context/AppContext';
import type { DownloadTask, StorageStats } from '../types/cloudstream';
import { extractErrorMessage, formatBytes } from '../utils/format';

export function MobileDownloadsPage() {
  const { startPlayback, notify } = useApp();
  const [tasks, setTasks] = useState<DownloadTask[]>([]);
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [networkOpen, setNetworkOpen] = useState(false);
  const [streamUrl, setStreamUrl] = useState('');

  // Register Downloads sub-back handler so Back closes network modal / queue drawer first.
  useEffect(() => {
    const win = window as unknown as {
      __csMobileSubBackMap?: Record<string, (() => boolean) | undefined>;
    };
    if (!win.__csMobileSubBackMap) win.__csMobileSubBackMap = {};
    win.__csMobileSubBackMap.downloads = () => {
      if (networkOpen) {
        setNetworkOpen(false);
        return true;
      }
      if (queueOpen) {
        setQueueOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      if (win.__csMobileSubBackMap) delete win.__csMobileSubBackMap.downloads;
    };
  }, [networkOpen, queueOpen]);

  const loadData = useCallback(async () => {
    try {
      const [list, st] = await Promise.all([
        api.listDownloads(),
        api.getStorageStats().catch(() => null),
      ]);
      setTasks(list);
      if (st) setStats(st);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadData();
    const id = window.setInterval(loadData, 2000);
    return () => window.clearInterval(id);
  }, [loadData]);

  const completed = tasks.filter((t) => t.status === 'completed');
  const active = tasks.filter((t) => t.status !== 'completed');
  const appBytes = stats
    ? stats.dbBytes + stats.pluginsBytes + stats.dexCacheBytes + stats.downloadsBytes
    : 0;
  const appPct = Math.min(100, Math.max(appBytes > 0 ? 4 : 0, Math.round((appBytes / (10 * 1024 * 1024 * 1024)) * 100)));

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

  const handleDelete = async (id: string) => {
    try {
      await api.deleteDownload(id);
      await loadData();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="relative flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
      {/* Top Internal Storage bar */}
      <div
        style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
        className="px-4 pb-3"
      >
        <p className="mb-2 text-sm font-semibold text-[var(--text-primary)]">Internal Storage</p>
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-control)]">
          <div
            className="h-full rounded-full bg-[var(--accent-brand)] transition-[width]"
            style={{ width: `${appPct}%` }}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent-brand)]" />
            App • {formatBytes(appBytes)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--text-primary)]" />
            Downloads • {formatBytes(stats?.downloadsBytes ?? 0)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[var(--text-muted)]" />
            Plugins • {formatBytes(stats?.pluginsBytes ?? 0)}
          </span>
        </div>
      </div>

      {/* Main Downloads List or Empty State */}
      <div className="flex-1 overflow-y-auto px-4 pb-28">
        {completed.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <p className="text-sm text-[var(--text-secondary)]">There are currently no downloads.</p>
          </div>
        ) : (
          <div className="space-y-2.5 pt-2">
            {completed.map((task) => (
              <div
                key={task.id}
                className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-card)] px-4 py-3 ring-1 ring-[var(--border-hairline)]"
              >
                <button
                  type="button"
                  onClick={() =>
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
                    })
                  }
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {task.title}
                  </p>
                  <p className="truncate text-[11px] text-[var(--text-secondary)]">
                    {task.episodeName ? `${task.episodeName} • ` : ''}
                    {formatBytes(task.totalBytes || task.bytesDownloaded)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(task.id)}
                  className="rounded-full p-2 text-[var(--text-muted)] active:bg-[var(--bg-control)]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Floating Play & Network Stream pills (hidden when queue drawer is expanded to avoid overlap) */}
      {!queueOpen && (
        <div className="fixed right-4 bottom-[calc(122px+var(--cs-inset-bottom,18px))] z-20 flex flex-col items-end gap-2.5">
          <button
            type="button"
            onClick={() => setNetworkOpen(true)}
            aria-label="Quick stream URL"
            className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-brand)] text-[#14171C] shadow-xl active:scale-95"
          >
            <Play className="h-4 w-4 fill-[#14171C]" />
          </button>
          <button
            type="button"
            onClick={() => setNetworkOpen(true)}
            className="inline-flex items-center gap-2 rounded-2xl bg-[var(--bg-elevated)] px-4 py-3 text-xs font-semibold text-[var(--text-primary)] shadow-xl ring-1 ring-[var(--border-hairline)] active:scale-95"
          >
            <Link2 className="h-4 w-4 text-[var(--accent-brand)]" />
            Network stream
          </button>
        </div>
      )}

      {/* Expandable Download queue bar docked above bottom nav */}
      <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-sidebar)]">
        <button
          type="button"
          onClick={() => setQueueOpen((v) => !v)}
          className="flex w-full flex-col items-center py-2 text-[var(--text-primary)]"
        >
          {queueOpen ? (
            <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" />
          ) : (
            <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" />
          )}
          <span className="text-xs font-semibold">
            Download queue{active.length > 0 ? ` (${active.length})` : ''}
          </span>
        </button>
        {queueOpen && (
          <div className="max-h-48 space-y-2 overflow-y-auto px-4 pb-3">
            {active.length === 0 ? (
              <p className="py-3 text-center text-xs text-[var(--text-muted)]">
                No active downloads in queue.
              </p>
            ) : (
              active.map((task) => {
                const pct =
                  task.totalBytes && task.totalBytes > 0
                    ? Math.round((task.bytesDownloaded / task.totalBytes) * 100)
                    : Math.round(task.percent || 0);
                return (
                  <div key={task.id} className="rounded-xl bg-[var(--bg-card)] p-3 ring-1 ring-[var(--border-hairline)]">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-medium">{task.title}</span>
                      <span className="ml-2 font-mono font-bold text-[var(--accent-brand)]">{pct}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-control)]">
                      <div
                        className="h-full bg-[var(--accent-brand)]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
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
            className="w-full max-w-sm rounded-3xl bg-[var(--bg-elevated)] p-5 text-[var(--text-primary)]"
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
    </div>
  );
}
