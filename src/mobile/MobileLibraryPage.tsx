import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bookmark,
  Calendar,
  Download,
  FolderPlus,
  History,
  Plus,
  Settings,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { ScallopedBadge, WavyProgressBar } from '../components/ExpressivePrimitives';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import type { CustomCollection, DownloadTask, LibraryStatus } from '../types/cloudstream';
import { useChromeAutoHide } from '../utils/chromeScroll';
import { extractErrorMessage } from '../utils/format';
import { computeWatchStats, formatHoursMins } from '../utils/watchStats';

type SubView = 'hub' | 'saved' | 'history';

const STATUS_PILLS: Array<{ id: LibraryStatus; label: string }> = [
  { id: 'favorite', label: 'Favorites' },
  { id: 'watching', label: 'Watching' },
  { id: 'plan_to_watch', label: 'Plan' },
  { id: 'completed', label: 'Completed' },
  { id: 'on_hold', label: 'On-Hold' },
  { id: 'dropped', label: 'Dropped' },
];

export function MobileLibraryPage() {
  const {
    library,
    watchHistory,
    collections,
    refreshCollections,
    removeItemFromCollection,
    activeProfile,
    openMediaDetails,
    openResumeModal,
    setActiveTab,
    setStatsOpen,
    setUpcomingOpen,
    newEpisodesCount,
    notify,
  } = useApp();
  const { onScroll: onChromeScroll } = useChromeAutoHide();

  const [subView, setSubView] = useState<SubView>('hub');
  const [statusFilter, setStatusFilter] = useState<LibraryStatus>('favorite');
  const [historyQuery, setHistoryQuery] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'movies' | 'series' | 'progress' | 'done'>('all');
  const [downloads, setDownloads] = useState<DownloadTask[]>([]);
  const [newColOpen, setNewColOpen] = useState(false);
  const [colName, setColName] = useState('');
  const [openCollectionId, setOpenCollectionId] = useState<string | null>(null);

  useEffect(() => {
    api
      .listDownloads()
      .then((d) => setDownloads(d))
      .catch(() => {});
  }, [subView]);

  useEffect(() => {
    const win = window as unknown as {
      __csMobileSubBackMap?: Record<string, (() => boolean) | undefined>;
    };
    if (!win.__csMobileSubBackMap) win.__csMobileSubBackMap = {};
    win.__csMobileSubBackMap.library = () => {
      if (newColOpen) {
        setNewColOpen(false);
        return true;
      }
      if (openCollectionId) {
        setOpenCollectionId(null);
        return true;
      }
      if (subView !== 'hub') {
        setSubView('hub');
        return true;
      }
      return false;
    };
    return () => {
      if (win.__csMobileSubBackMap) delete win.__csMobileSubBackMap.library;
    };
  }, [newColOpen, openCollectionId, subView]);

  const stats = useMemo(
    () => computeWatchStats(watchHistory, library),
    [library, watchHistory],
  );

  const savedItems = useMemo(
    () =>
      library
        .filter((item) => item.status === statusFilter)
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [library, statusFilter],
  );

  const activeCollection = useMemo(
    () => (openCollectionId ? collections.find((c) => c.id === openCollectionId) ?? null : null),
    [collections, openCollectionId],
  );

  const handleCreateCol = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = colName.trim();
    if (!name) return;
    const now = Math.floor(Date.now() / 1000);
    const col: CustomCollection = {
      id: `col-${Date.now()}`,
      profileId: activeProfile?.id || 'default',
      name,
      description: null,
      emoji: '🎬',
      items: [],
      createdAt: now,
      updatedAt: now,
    };
    try {
      await api.saveCollection(col);
      await refreshCollections();
      setColName('');
      setNewColOpen(false);
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  const handleDeleteCol = async (id: string) => {
    try {
      await api.deleteCollection(id);
      await refreshCollections();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  // Sub-view: Saved Library grid
  if (subView === 'saved') {
    return (
      <div className="flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
        <div
          style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
          className="flex items-center gap-3 px-4 pb-3"
        >
          <button
            type="button"
            onClick={() => setSubView('hub')}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-control)]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-[24px] font-black tracking-tight">Saved</h1>
        </div>
        <div className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto px-4 pb-3">
          {STATUS_PILLS.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setStatusFilter(pill.id)}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold ${
                statusFilter === pill.id
                  ? 'bg-[var(--accent-brand)] text-[#14171C]'
                  : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-32">
          {savedItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center">
              <ScallopedBadge bg="#30416e" color="#dce6ff" size={132}>
                <Bookmark className="h-10 w-10" />
              </ScallopedBadge>
              <p className="font-display mt-6 text-[22px] font-black text-[var(--text-primary)]">
                nothing saved yet
              </p>
              <p className="mt-2 max-w-[260px] text-[13px] leading-relaxed text-[var(--text-secondary)]">
                see something you like? tap Save on its page and it&apos;ll wait for you here
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              {savedItems.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => openMediaDetails(entry.apiName, entry.url)}
                  className="flex flex-col text-left active:scale-[0.97]"
                >
                  <div className="aspect-[2/3] w-full overflow-hidden rounded-[18px] bg-[var(--bg-card)]">
                    <ProxiedImage src={entry.posterUrl} alt={entry.name} className="h-full w-full object-cover" />
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[11.5px] font-semibold leading-tight">
                    {entry.name}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Sub-view: Open Custom Collection
  if (activeCollection) {
    return (
      <div className="flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
        <div
          style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
          className="flex items-center gap-3 px-4 pb-3"
        >
          <button
            type="button"
            onClick={() => setOpenCollectionId(null)}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-control)]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="truncate text-[22px] font-black">
            {activeCollection.emoji || '🎬'} {activeCollection.name}
          </h1>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-32">
          {activeCollection.items.length === 0 ? (
            <p className="py-20 text-center text-xs text-[var(--text-muted)]">
              Open any title and tap Save → Add to List.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              {activeCollection.items.map((entry) => (
                <div key={`${entry.apiName}::${entry.url}`} className="relative">
                  <button
                    type="button"
                    onClick={() => openMediaDetails(entry.apiName, entry.url)}
                    className="flex w-full flex-col text-left active:scale-[0.97]"
                  >
                    <div className="aspect-[2/3] w-full overflow-hidden rounded-[18px] bg-[var(--bg-card)]">
                      <ProxiedImage src={entry.posterUrl} alt={entry.name} className="h-full w-full object-cover" />
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[11.5px] font-semibold leading-tight">
                      {entry.name}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void removeItemFromCollection(activeCollection.id, entry.apiName, entry.url)
                    }
                    className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Sub-view: Date-Grouped History with Search, Filter Pills & Wavy Overlay (matches history.jpg)
  if (subView === 'history') {
    const q = historyQuery.trim().toLowerCase();
    const filteredHistory = watchHistory.filter((wp) => {
      if (q && !wp.title.toLowerCase().includes(q)) return false;
      const isSeries = wp.season != null || wp.episode != null;
      const pct = wp.durationSecs > 0 ? wp.positionSecs / wp.durationSecs : 0;
      if (historyFilter === 'movies' && isSeries) return false;
      if (historyFilter === 'series' && !isSeries) return false;
      if (historyFilter === 'progress' && pct >= 0.92) return false;
      if (historyFilter === 'done' && pct < 0.92) return false;
      return true;
    });
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() / 1000;
    const startYesterday = startToday - 86_400;
    const groups = [
      { label: 'Today', items: filteredHistory.filter((w) => w.updatedAt >= startToday) },
      { label: 'Yesterday', items: filteredHistory.filter((w) => w.updatedAt >= startYesterday && w.updatedAt < startToday) },
      { label: 'Earlier', items: filteredHistory.filter((w) => w.updatedAt < startYesterday) },
    ].filter((g) => g.items.length > 0);

    return (
      <div className="flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
        <div
          style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
          className="px-4 pb-2"
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setSubView('hub')}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-control)]"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setStatsOpen(true)}
              aria-label="Stats"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-control)]"
            >
              <BarChart3 className="h-4.5 w-4.5" />
            </button>
          </div>
          <h1 className="font-display mt-3 text-[34px] font-black leading-none tracking-tight">
            History
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            {formatHoursMins(stats.weeklySeconds)} this week
          </p>
          <div className="relative mt-3">
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Search your history"
              className="h-12 w-full rounded-full bg-[var(--bg-control)] pr-10 pl-4 text-[13.5px] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[#a8c7fa]/60"
            />
            {historyQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setHistoryQuery('')}
                className="absolute top-1/2 right-2.5 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto pb-1">
            {(
              [
                ['all', 'All'],
                ['movies', 'Movies'],
                ['series', 'Series'],
                ['progress', 'In progress'],
                ['done', 'Finished'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setHistoryFilter(id)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold ${
                  historyFilter === id
                    ? 'bg-[#a8c7fa] text-[#0c234d]'
                    : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-32">
          {groups.length === 0 ? (
            <p className="py-20 text-center text-xs text-[var(--text-muted)]">
              No matching watch history yet.
            </p>
          ) : (
            <div className="space-y-5 pt-2">
              {groups.map((group) => (
                <section key={group.label} className="space-y-2.5">
                  <h2 className="font-display px-1 text-[18px] font-black">{group.label}</h2>
                  {group.items.map((wp) => {
                    const pct =
                      wp.durationSecs > 0
                        ? Math.min(100, Math.round((wp.positionSecs / wp.durationSecs) * 100))
                        : 0;
                    const remMins =
                      wp.durationSecs > wp.positionSecs
                        ? Math.max(1, Math.ceil((wp.durationSecs - wp.positionSecs) / 60))
                        : null;
                    const clock = new Date(wp.updatedAt * 1000).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    return (
                      <button
                        key={wp.id}
                        type="button"
                        onClick={() => openResumeModal(wp)}
                        className="flex w-full items-center gap-3 rounded-[24px] bg-[var(--bg-card)] p-2.5 text-left ring-1 ring-[var(--border-hairline)] active:scale-[0.98]"
                      >
                        <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-2xl bg-black/45">
                          <ProxiedImage src={wp.posterUrl} alt={wp.title} className="h-full w-full object-cover" />
                          <div className="absolute inset-x-1.5 bottom-1">
                            <WavyProgressBar percent={pct} color="#a8c7fa" height={9} />
                          </div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14.5px] font-extrabold">{wp.title}</p>
                          <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-[var(--text-secondary)]">
                            {wp.season != null && wp.episode != null
                              ? `Season ${wp.season}, episode ${wp.episode}`
                              : 'Movie'}
                            {remMins != null ? ` · ${remMins} min left` : ' · Finished'}
                            {` · ${clock}`}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </section>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Primary "Your stuff" Hub
  return (
    <div
      onScroll={onChromeScroll}
      className="h-full overflow-y-auto bg-[var(--bg-stage)] px-4 pb-32 text-[var(--text-primary)]"
    >
      {/* Header + Quick Action Circles */}
      <div
        style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 12px)' }}
        className="flex items-start justify-between gap-2"
      >
        <div>
          <h1 className="text-[34px] font-black leading-none tracking-tight">
            Your stuff
          </h1>
          <p className="mt-1.5 text-[13px] font-medium text-[var(--text-secondary)]">
            You watched {formatHoursMins(stats.weeklySeconds)} this week
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => setStatsOpen(true)}
            aria-label="Stats"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)]"
          >
            <BarChart3 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setUpcomingOpen(true)}
            aria-label="Airing Calendar"
            className="relative flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)]"
          >
            <Calendar className="h-4 w-4" />
            {newEpisodesCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[9px] font-black text-white shadow">
                {newEpisodesCount > 9 ? '9+' : newEpisodesCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('watch_together')}
            aria-label="Watch Together"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)]"
          >
            <Users className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            aria-label="Settings"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)]"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 3 Colored Bento Tiles */}
      <div className="mt-5 grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => setSubView('saved')}
          className="flex h-[132px] flex-col justify-between rounded-[26px] bg-[#2a4375] p-3.5 text-left text-white shadow-lg active:scale-[0.97]"
        >
          <Bookmark className="h-5 w-5 text-sky-200" />
          <div>
            <p className="text-[28px] font-black leading-none">{library.length}</p>
            <p className="mt-1 text-[12px] font-bold">Saved</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('downloads')}
          className="flex h-[132px] flex-col justify-between rounded-[26px] bg-[#364152] p-3.5 text-left text-white shadow-lg active:scale-[0.97]"
        >
          <Download className="h-5 w-5 text-slate-200" />
          <div>
            <p className="text-[28px] font-black leading-none">{downloads.length}</p>
            <p className="mt-1 text-[12px] font-bold">Downloads</p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSubView('history')}
          className="flex h-[132px] flex-col justify-between rounded-[26px] bg-[#523052] p-3.5 text-left text-white shadow-lg active:scale-[0.97]"
        >
          <History className="h-5 w-5 text-pink-200" />
          <div>
            <p className="text-[28px] font-black leading-none">{watchHistory.length}</p>
            <p className="mt-1 text-[12px] font-bold">History</p>
          </div>
        </button>
      </div>

      {/* Your lists */}
      <section className="mt-7">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[20px] font-black tracking-tight">Your lists</h2>
          <button
            type="button"
            onClick={() => setNewColOpen(true)}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        {collections.length === 0 ? (
          <button
            type="button"
            onClick={() => setNewColOpen(true)}
            className="flex w-full items-center gap-3.5 rounded-[26px] bg-[var(--bg-card)] p-4 text-left ring-1 ring-[var(--border-hairline)] active:scale-[0.98]"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--bg-control)]">
              <FolderPlus className="h-5 w-5 text-[var(--text-primary)]" />
            </span>
            <div>
              <p className="text-[14.5px] font-bold">Make your first list</p>
              <p className="mt-0.5 text-[11.5px] text-[var(--text-secondary)]">
                Movie nights, comfort shows, anything you like
              </p>
            </div>
          </button>
        ) : (
          <div className="space-y-2">
            {collections.map((col) => (
              <div
                key={col.id}
                className="flex items-center justify-between rounded-[24px] bg-[var(--bg-card)] px-4 py-3.5 ring-1 ring-[var(--border-hairline)]"
              >
                <button
                  type="button"
                  onClick={() => setOpenCollectionId(col.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-[14.5px] font-bold">
                    {col.emoji || '🎬'} {col.name}
                  </p>
                  <p className="text-[11.5px] text-[var(--text-secondary)]">
                    {col.items.length} item{col.items.length === 1 ? '' : 's'}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteCol(col.id)}
                  className="rounded-full p-2 text-[var(--text-muted)]"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Watched lately with wavy progress bars */}
      {watchHistory.length > 0 && (
        <section className="mt-7">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[20px] font-black tracking-tight">Watched lately</h2>
            <button
              type="button"
              onClick={() => setSubView('history')}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
            >
              <ArrowLeft className="h-4 w-4 rotate-180" />
            </button>
          </div>
          <div className="space-y-2.5">
            {watchHistory.slice(0, 6).map((wp) => {
              const pct =
                wp.durationSecs > 0
                  ? Math.min(100, Math.round((wp.positionSecs / wp.durationSecs) * 100))
                  : 0;
              const remMins =
                wp.durationSecs > wp.positionSecs
                  ? Math.max(1, Math.ceil((wp.durationSecs - wp.positionSecs) / 60))
                  : null;
              return (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => openResumeModal(wp)}
                  className="flex w-full items-center gap-3 rounded-[24px] bg-[var(--bg-card)] p-2.5 text-left ring-1 ring-[var(--border-hairline)] active:scale-[0.98]"
                >
                  <div className="h-14 w-24 shrink-0 overflow-hidden rounded-2xl bg-black/40">
                    <ProxiedImage src={wp.posterUrl} alt={wp.title} className="h-full w-full object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-bold">{wp.title}</p>
                    <p className="mt-0.5 truncate text-[11.5px] text-[var(--text-secondary)]">
                      {wp.season != null && wp.episode != null
                        ? `Season ${wp.season}, episode ${wp.episode} · `
                        : ''}
                      {remMins != null ? `${remMins} min left` : 'Finished'}
                    </p>
                    <div className="mt-1.5">
                      <WavyProgressBar percent={pct} color="#a8c7fa" height={9} />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Your stats banner card directly below Watched lately (matches library.jpg) */}
      <section className="mt-7">
        <button
          type="button"
          onClick={() => setStatsOpen(true)}
          className="flex w-full items-center gap-4 rounded-[34px] bg-[#a8c7fa] p-4.5 text-left text-[#0c234d] shadow-xl transition-transform active:scale-[0.98]"
        >
          <ScallopedBadge bg="#dce8ff" color="#0c234d" size={62}>
            <BarChart3 className="h-7 w-7" />
          </ScallopedBadge>
          <div className="min-w-0 flex-1">
            <p className="font-display text-[21px] font-black leading-tight">
              Your stats
            </p>
            <p className="mt-0.5 truncate text-[12.5px] font-semibold opacity-85">
              {stats.totalSeconds > 0
                ? `${formatHoursMins(stats.totalSeconds)} watched${
                    stats.topTitle ? ` · Top: ${stats.topTitle}` : ''
                  }`
                : 'Most watched, streaks & watch habits'}
            </p>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 opacity-85" />
        </button>
      </section>

      {/* New List Modal */}
      {newColOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70"
          onClick={() => setNewColOpen(false)}
        >
          <form
            onSubmit={handleCreateCol}
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full rounded-t-[32px] p-5 text-[var(--text-primary)]"
          >
            <h3 className="mb-3 text-base font-extrabold">New List</h3>
            <input
              type="text"
              value={colName}
              onChange={(e) => setColName(e.target.value)}
              placeholder="e.g. Weekend Comfort Shows"
              autoFocus
              className="h-12 w-full rounded-2xl bg-[var(--bg-control)] px-4 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent-brand)]"
            />
            <button
              type="submit"
              className="mt-4 w-full rounded-full bg-[var(--accent-brand)] py-3.5 text-sm font-extrabold text-[#14171C]"
            >
              Create List
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
