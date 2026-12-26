import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  FolderPlus,
  ListFilter,
  Puzzle,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import type { CustomCollection, LibraryStatus } from '../types/cloudstream';
import { resolveQualityBadge } from '../utils/qualityBadge';
import { extractItemYear, getMobilePosterLayout } from '../utils/streamHelpers';
import { extractErrorMessage } from '../utils/format';

type MobileLibTab = LibraryStatus | 'collections';
type SortMode = 'recent' | 'title';

const STATUS_PILLS: Array<{ id: MobileLibTab; label: string }> = [
  { id: 'watching', label: 'Watching' },
  { id: 'completed', label: 'Completed' },
  { id: 'on_hold', label: 'On-Hold' },
  { id: 'dropped', label: 'Dropped' },
  { id: 'plan_to_watch', label: 'Plan to Watch' },
  { id: 'favorite', label: 'Favorites' },
  { id: 'collections', label: 'Collections' },
];

export function MobileLibraryPage() {
  const {
    library,
    collections,
    refreshCollections,
    removeItemFromCollection,
    activeProfile,
    openMediaDetails,
    setActiveTab,
    settings,
    notify,
  } = useApp();

  const [tab, setTab] = useState<MobileLibTab>('favorite');
  const [filterText, setFilterText] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [sortOpen, setSortOpen] = useState(false);
  const [newColOpen, setNewColOpen] = useState(false);
  const [colName, setColName] = useState('');
  const [openCollectionId, setOpenCollectionId] = useState<string | null>(null);

  // Register Library sub-back handler so Back closes sort/collection sheets first.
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
      if (sortOpen) {
        setSortOpen(false);
        return true;
      }
      if (openCollectionId) {
        setOpenCollectionId(null);
        return true;
      }
      return false;
    };
    return () => {
      if (win.__csMobileSubBackMap) delete win.__csMobileSubBackMap.library;
    };
  }, [newColOpen, openCollectionId, sortOpen]);

  const statusCounts = useMemo(() => {
    const map: Record<string, number> = { collections: collections.length };
    for (const entry of library) {
      map[entry.status] = (map[entry.status] ?? 0) + 1;
    }
    return map;
  }, [collections.length, library]);

  const activeCollection = useMemo(
    () => (openCollectionId ? collections.find((c) => c.id === openCollectionId) ?? null : null),
    [collections, openCollectionId],
  );

  const items = useMemo(() => {
    if (tab === 'collections') return [];
    const needle = filterText.trim().toLowerCase();
    const list = library.filter((entry) => {
      if (entry.status !== tab) return false;
      if (needle && !entry.name.toLowerCase().includes(needle)) return false;
      return true;
    });
    if (sortMode === 'title') return [...list].sort((a, b) => a.name.localeCompare(b.name));
    return [...list].sort((a, b) => b.updatedAt - a.updatedAt);
  }, [filterText, library, sortMode, tab]);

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

  return (
    <div className="relative flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
      {/* Top Row: Extensions puzzle icon + Pill search + Filter icon */}
      <div
        style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
        className="flex items-center gap-2.5 px-3.5 pb-2.5"
      >
        <button
          type="button"
          onClick={() => setActiveTab('extensions')}
          aria-label="Extensions"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--text-primary)] active:bg-[var(--bg-control)]"
        >
          <Puzzle className="h-5 w-5" />
        </button>
        <div className="relative flex flex-1 items-center">
          <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Search..."
            className="h-10 w-full rounded-full bg-[var(--bg-control)] pr-10 pl-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
          />
          <button
            type="button"
            onClick={() => setSortOpen(true)}
            aria-label="Sort options"
            className="absolute right-2 flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)]"
          >
            <ListFilter className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main 3-column poster grid or Collections */}
      <div className="flex-1 overflow-y-auto px-3 pb-20">
        {tab === 'collections' ? (
          activeCollection ? (
            <div className="space-y-3 pt-1">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setOpenCollectionId(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)]"
                >
                  <ArrowLeft className="h-4 w-4" />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                    {activeCollection.emoji || '🎬'} {activeCollection.name}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {activeCollection.items.length} item{activeCollection.items.length === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
              {activeCollection.items.length === 0 ? (
                <p className="py-12 text-center text-xs text-[var(--text-muted)]">
                  This collection is empty. Open any title and tap Save → Add to Collection.
                </p>
              ) : (
                <div className={`grid ${getMobilePosterLayout(settings.posterSize).gridColsClass}`}>
                  {activeCollection.items.map((entry) => {
                    const badge = settings.showQualityBadges
                      ? resolveQualityBadge(entry.quality, entry.name, entry.url, entry.apiName)
                      : null;
                    const yearLabel = settings.showPosterYear
                      ? extractItemYear(entry.year, entry.name)
                      : null;
                    return (
                    <div key={`${entry.apiName}::${entry.url}`} className="relative flex flex-col">
                      <button
                        type="button"
                        onClick={() =>
                          openMediaDetails(entry.apiName, entry.url, {
                            apiName: entry.apiName,
                            name: entry.name,
                            url: entry.url,
                            posterUrl: entry.posterUrl,
                            tvType: entry.tvType || 'Movie',
                          })
                        }
                        className="flex flex-col text-left active:scale-[0.97] transition-transform"
                      >
                        <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[var(--bg-card)]">
                          <ProxiedImage
                            src={entry.posterUrl}
                            alt={entry.name}
                            className="h-full w-full object-cover"
                          />
                          {badge && (
                            <span className="keep-dark-overlay absolute top-1.5 left-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              {badge.label}
                            </span>
                          )}
                          {yearLabel && (
                            <span className="keep-dark-overlay absolute bottom-1.5 left-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
                              {yearLabel}
                            </span>
                          )}
                          {!(settings.posterTitleBelow ?? true) && (
                            <div className="keep-dark-overlay absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2 pt-5 pb-1.5">
                              <p className="line-clamp-2 text-[11px] leading-tight font-semibold text-white">
                                {entry.name}
                              </p>
                            </div>
                          )}
                        </div>
                        {(settings.posterTitleBelow ?? true) && (
                          <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-[1.3] font-medium text-[var(--text-primary)]">
                            {entry.name}
                          </p>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void removeItemFromCollection(
                            activeCollection.id,
                            entry.apiName,
                            entry.url,
                          )
                        }
                        aria-label={`Remove ${entry.name}`}
                        className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={() => setNewColOpen(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--bg-card)] py-3 text-xs font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)]"
            >
              <FolderPlus className="h-4 w-4 text-[var(--accent-brand)]" />
              New Collection
            </button>
            {collections.length === 0 ? (
              <p className="py-14 text-center text-xs text-[var(--text-muted)]">
                No collections yet. Create a custom playlist!
              </p>
            ) : (
              collections.map((col) => (
                <div
                  key={col.id}
                  className="flex items-center justify-between rounded-2xl bg-[var(--bg-card)] px-4 py-3.5 ring-1 ring-[var(--border-hairline)]"
                >
                  <button
                    type="button"
                    onClick={() => setOpenCollectionId(col.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {col.emoji || '🎬'} {col.name}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {col.items.length} item{col.items.length === 1 ? '' : 's'} • Tap to open
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCol(col.id)}
                    className="rounded-full p-2 text-[var(--text-muted)] active:bg-[var(--bg-control)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
          )
        ) : items.length === 0 ? (
          <div className="py-24 text-center text-xs text-[var(--text-muted)]">
            Nothing saved in {STATUS_PILLS.find((p) => p.id === tab)?.label}.
          </div>
        ) : (
          <div className={`grid ${getMobilePosterLayout(settings.posterSize).gridColsClass} pt-1`}>
            {items.map((entry) => {
              const yearLabel = settings.showPosterYear
                ? extractItemYear(undefined, entry.name)
                : null;
              return (
              <button
                key={entry.id}
                type="button"
                onClick={() =>
                  openMediaDetails(entry.apiName, entry.url, {
                    apiName: entry.apiName,
                    name: entry.name,
                    url: entry.url,
                    posterUrl: entry.posterUrl,
                    tvType: entry.tvType,
                  })
                }
                className="flex flex-col text-left active:scale-[0.97] transition-transform"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[var(--bg-card)]">
                  <ProxiedImage
                    src={entry.posterUrl}
                    alt={entry.name}
                    className="h-full w-full object-cover"
                  />
                  {yearLabel && (
                    <span className="keep-dark-overlay absolute top-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
                      {yearLabel}
                    </span>
                  )}
                  {!(settings.posterTitleBelow ?? true) && (
                    <div className="keep-dark-overlay absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2 pt-5 pb-1.5">
                      <p className="line-clamp-2 text-[11px] leading-tight font-semibold text-white">
                        {entry.name}
                      </p>
                    </div>
                  )}
                </div>
                {(settings.posterTitleBelow ?? true) && (
                  <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-[1.3] font-medium text-[var(--text-primary)]">
                    {entry.name}
                  </p>
                )}
              </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Sort pill above status bar */}
      {tab !== 'collections' && (
        <button
          type="button"
          onClick={() => setSortOpen(true)}
          className="liquid-glass-pill fixed right-4 bottom-[calc(146px+var(--cs-inset-bottom,18px))] z-20 inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
        >
          <ArrowUpDown className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
          Sort
        </button>
      )}

      {/* Horizontal status pills docked cleanly above floating glass dock */}
      <div
        style={{ paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 86px)' }}
        className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto bg-[var(--bg-stage)] px-3 pt-2"
      >
        {STATUS_PILLS.map((pill) => {
          const active = tab === pill.id;
          const cnt = statusCounts[pill.id] ?? 0;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => {
                setTab(pill.id);
                setOpenCollectionId(null);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                  : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
              }`}
            >
              <span>{pill.label}</span>
              {cnt > 0 && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${
                    active ? 'bg-black/20' : 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                  }`}
                >
                  {cnt}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Sort sheet */}
      {sortOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70"
          onClick={() => setSortOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full rounded-t-3xl px-4 pt-4 pb-8 text-[var(--text-primary)]"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">Sort Library</h3>
              <button
                type="button"
                onClick={() => setSortOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {(
              [
                ['recent', 'Recently Updated'],
                ['title', 'Title (A–Z)'],
              ] as Array<[SortMode, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSortMode(id);
                  setSortOpen(false);
                }}
                className={`mb-1.5 flex w-full items-center justify-between rounded-2xl px-4 py-3 text-sm ${
                  sortMode === id
                    ? 'bg-[var(--accent-brand-soft)] font-semibold text-[var(--accent-brand)]'
                    : 'bg-[var(--bg-control)] text-[var(--text-primary)]'
                }`}
              >
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* New collection modal */}
      {newColOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-5"
          onClick={() => setNewColOpen(false)}
        >
          <form
            onSubmit={handleCreateCol}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-[var(--bg-elevated)] p-5 text-[var(--text-primary)]"
          >
            <h3 className="mb-3 text-base font-bold">Create Collection</h3>
            <input
              type="text"
              value={colName}
              onChange={(e) => setColName(e.target.value)}
              placeholder="e.g. Weekend Sci-Fi"
              autoFocus
              className="mb-4 h-11 w-full rounded-xl bg-[var(--bg-control)] px-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewColOpen(false)}
                className="rounded-full bg-[var(--bg-control)] px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[var(--accent-brand)] px-5 py-2 text-xs font-bold text-[#14171C]"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
