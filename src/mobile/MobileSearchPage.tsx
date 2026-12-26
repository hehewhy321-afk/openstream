import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Loader2,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import type { SearchItem } from '../types/cloudstream';
import { extractErrorMessage } from '../utils/format';
import { resolveQualityBadge } from '../utils/qualityBadge';
import {
  extractItemYear,
  getMobilePosterLayout,
  shouldHideSearchItemByQuality,
} from '../utils/streamHelpers';

const HISTORY_KEY = 'cs_mobile_search_history_v1';

const TYPE_CHIPS = [
  { id: 'Movie', label: 'Movies' },
  { id: 'TvSeries', label: 'TV Series' },
  { id: 'Anime', label: 'Anime' },
  { id: 'AsianDrama', label: 'Asian Dramas' },
  { id: 'Cartoon', label: 'Cartoons' },
  { id: 'All', label: 'All' },
] as const;

function readHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveHistory(list: string[]) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, 20)));
  } catch {
    // ignore
  }
}

export function MobileSearchPage() {
  const {
    providers,
    activeProvider,
    setActiveProvider,
    settings,
    library,
    watchHistory,
    openMediaDetails,
    notify,
  } = useApp();

  const [query, setQuery] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [scope, setScope] = useState<'active' | 'all'>('active');
  const [results, setResults] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [history, setHistory] = useState<string[]>(() => readHistory());
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  // Register Search sub-back handler so Back closes the filter sheet first.
  useEffect(() => {
    const win = window as unknown as {
      __csMobileSubBackMap?: Record<string, (() => boolean) | undefined>;
    };
    if (!win.__csMobileSubBackMap) win.__csMobileSubBackMap = {};
    win.__csMobileSubBackMap.search = () => {
      if (filterSheetOpen) {
        setFilterSheetOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      if (win.__csMobileSubBackMap) delete win.__csMobileSubBackMap.search;
    };
  }, [filterSheetOpen]);

  const toggleType = (id: string) => {
    if (id === 'All') {
      setSelectedTypes([]);
      return;
    }
    setSelectedTypes((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const runSearch = useCallback(
    async (rawQuery: string, searchScope: 'active' | 'all' = scope) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) {
        setResults([]);
        setHasSearched(false);
        return;
      }
      if (searchScope === 'active' && !activeProvider) {
        notify('Select or install a provider first', 'error');
        return;
      }
      setLoading(true);
      setHasSearched(true);
      const nextHistory = [
        trimmed,
        ...readHistory().filter((h) => h.toLowerCase() !== trimmed.toLowerCase()),
      ].slice(0, 20);
      setHistory(nextHistory);
      saveHistory(nextHistory);

      try {
        const items =
          searchScope === 'all'
            ? await api.searchAllProviders(trimmed)
            : await api.searchProvider(activeProvider, trimmed, 1);
        setResults(items);
      } catch (err) {
        notify(extractErrorMessage(err), 'error');
      } finally {
        setLoading(false);
      }
    },
    [activeProvider, notify, scope],
  );

  // Clear results cleanly when query is emptied
  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setHasSearched(false);
    }
  }, [query]);

  const filteredResults = useMemo(() => {
    const hidden = settings.hiddenSearchQualities ?? [];
    return results.filter((item) => {
      if (hidden.length > 0) {
        const badge = resolveQualityBadge(item.quality, item.name, item.url, item.apiName);
        if (
          shouldHideSearchItemByQuality(badge?.label || item.quality || item.name, hidden)
        ) {
          return false;
        }
      }
      if (selectedTypes.length === 0) return true;
      const n = (item.tvType ?? '').toLowerCase();
      return selectedTypes.some((t) => {
        if (t === 'Movie') return n.includes('movie');
        if (t === 'TvSeries') return n.includes('tv') || n.includes('series');
        if (t === 'Anime') return n.includes('anime');
        if (t === 'AsianDrama') return n.includes('asian') || n.includes('drama');
        if (t === 'Cartoon') return n.includes('cartoon') || n.includes('anim');
        return true;
      });
    });
  }, [results, selectedTypes, settings.hiddenSearchQualities]);

  const groupedResults = useMemo(() => {
    if (!settings.advancedSearchGrouped) return [];
    const map = new Map<string, SearchItem[]>();
    for (const item of filteredResults) {
      const list = map.get(item.apiName) ?? [];
      list.push(item);
      map.set(item.apiName, list);
    }
    return Array.from(map.entries());
  }, [filteredResults, settings.advancedSearchGrouped]);

  const matchingSuggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!(settings.searchSuggestionsEnabled ?? true) || !q) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    const push = (raw: string | undefined | null) => {
      const s = (raw || '').trim();
      if (!s) return;
      const key = s.toLowerCase();
      if (key === q || !key.includes(q) || seen.has(key)) return;
      seen.add(key);
      out.push(s);
    };
    for (const h of history) push(h);
    for (const w of watchHistory) push(w.title);
    for (const l of library) push(l.name);
    try {
      for (let i = 0; i < localStorage.length && out.length < 12; i += 1) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith('cs_home_cache_v2:')) continue;
        const parsed = JSON.parse(localStorage.getItem(k) || '{}') as {
          sections?: Array<{ items?: Array<{ name?: string }> }>;
        };
        for (const sec of parsed.sections ?? []) {
          for (const it of sec.items ?? []) {
            push(it.name);
            if (out.length >= 12) break;
          }
          if (out.length >= 12) break;
        }
      }
    } catch {
      // ignore storage errors
    }
    return out.slice(0, 6);
  }, [history, library, query, settings.searchSuggestionsEnabled, watchHistory]);

  const removeHistoryItem = (entry: string) => {
    const next = history.filter((h) => h !== entry);
    setHistory(next);
    saveHistory(next);
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
      {/* Pill search bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query);
        }}
        style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
        className="flex items-center gap-2 px-3.5 pb-2.5"
      >
        <div className="relative flex flex-1 items-center">
          <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--text-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search..."
            className="h-11 w-full rounded-full bg-[var(--bg-control)] pr-16 pl-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear"
              className="absolute right-10 rounded-full p-1 text-[var(--text-muted)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label="Search options"
            className="absolute right-2 flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] active:bg-[var(--bg-control-hover)]"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>
      </form>

      {/* Media type filter pills */}
      <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto px-3.5 pb-3">
        {TYPE_CHIPS.map((chip) => {
          const active =
            chip.id === 'All'
              ? selectedTypes.length === 0
              : selectedTypes.includes(chip.id);
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => toggleType(chip.id)}
              className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[var(--accent-brand)] font-bold text-[var(--accent-brand-fg,#14171C)]'
                  : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {/* Body: Recent History OR Loading OR 3-col Results Grid */}
      <div className="flex-1 overflow-y-auto px-3.5 pb-28">
        {matchingSuggestions.length > 0 && (
          <div className="mb-3 overflow-hidden rounded-2xl bg-[var(--bg-card)] ring-1 ring-[var(--border-hairline)]">
            {matchingSuggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setQuery(s);
                  void runSearch(s);
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs font-medium text-[var(--text-primary)] active:bg-[var(--bg-control)]"
              >
                <Search className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
                <span className="truncate">{s}</span>
              </button>
            ))}
          </div>
        )}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-[var(--text-secondary)]">
            <Loader2 className="mb-2 h-7 w-7 animate-spin text-[var(--accent-brand)]" />
            <span className="text-xs">
              Searching {scope === 'all' ? 'all providers' : activeProvider}...
            </span>
          </div>
        ) : !hasSearched ? (
          history.length === 0 ? (
            <div className="py-24 text-center text-xs text-[var(--text-muted)]">
              Search movies, series, anime, or dramas
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              <div className="flex items-center justify-between pb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Recent Searches
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setHistory([]);
                    saveHistory([]);
                  }}
                  className="text-[11px] font-semibold text-rose-400 active:opacity-70"
                >
                  Clear All
                </button>
              </div>
              {history.map((entry) => (
                <div
                  key={entry}
                  className="flex items-center justify-between gap-2 py-3.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setQuery(entry);
                      void runSearch(entry);
                    }}
                    className="min-w-0 flex-1 truncate text-left text-[15px] font-medium text-[var(--text-primary)]"
                  >
                    {entry}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeHistoryItem(entry)}
                    aria-label={`Remove ${entry}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-[var(--bg-control)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )
        ) : filteredResults.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-sm text-[var(--text-secondary)]">No results found.</p>
            {scope === 'active' && providers.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setScope('all');
                  void runSearch(query, 'all');
                }}
                className="mt-4 rounded-full bg-[var(--accent-brand)] px-5 py-2 text-xs font-bold text-[#14171C]"
              >
                Search All Providers
              </button>
            )}
          </div>
        ) : settings.advancedSearchGrouped && groupedResults.length > 0 ? (
          <div className="space-y-5">
            {groupedResults.map(([providerName, items]) => (
              <section key={providerName}>
                <div className="mb-2 flex items-center justify-between px-0.5">
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">{providerName}</h3>
                  <span className="text-[11px] font-medium text-[var(--text-muted)]">
                    {items.length} result{items.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
                  {items.map((item, idx) => {
                    const badge = settings.showQualityBadges
                      ? resolveQualityBadge(item.quality, item.name, item.url, item.apiName)
                      : null;
                    const yearLabel = settings.showPosterYear
                      ? extractItemYear(item.year, item.name)
                      : null;
                    const ratingLabel =
                      settings.showRatings && typeof item.rating === 'number' && item.rating > 0
                        ? item.rating.toFixed(1)
                        : null;
                    const titleBelow = settings.posterTitleBelow ?? true;
                    const referer =
                      item.posterHeaders?.Referer ?? item.posterHeaders?.referer ?? undefined;
                    return (
                      <button
                        key={`${item.apiName}-${item.url}-${idx}`}
                        type="button"
                        onClick={() => openMediaDetails(item.apiName, item.url, item)}
                        className={`flex ${getMobilePosterLayout(settings.posterSize).cardWidthClass} flex-col text-left transition-transform active:scale-[0.97]`}
                      >
                        <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[var(--bg-card)]">
                          <ProxiedImage
                            src={item.posterUrl}
                            referer={referer}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                          {badge && (
                            <span className="keep-dark-overlay absolute top-1.5 left-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              {badge.label}
                            </span>
                          )}
                          {yearLabel && (
                            <span className="keep-dark-overlay absolute top-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
                              {yearLabel}
                            </span>
                          )}
                          {ratingLabel && titleBelow && (
                            <span className="keep-dark-overlay absolute right-1.5 bottom-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-300">
                              ★ {ratingLabel}
                            </span>
                          )}
                          {!titleBelow && (
                            <div className="keep-dark-overlay absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2 pt-5 pb-1.5">
                              <p className="line-clamp-2 text-[11px] leading-tight font-semibold text-white">
                                {item.name}
                              </p>
                              {ratingLabel && (
                                <p className="mt-0.5 text-[9.5px] font-bold text-amber-300">
                                  ★ {ratingLabel}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                        {titleBelow && (
                          <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-[1.3] font-medium text-[var(--text-primary)]">
                            {item.name}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className={`grid ${getMobilePosterLayout(settings.posterSize).gridColsClass}`}>
            {filteredResults.map((item, idx) => {
              const badge = settings.showQualityBadges
                ? resolveQualityBadge(item.quality, item.name, item.url, item.apiName)
                : null;
              const yearLabel = settings.showPosterYear
                ? extractItemYear(item.year, item.name)
                : null;
              const ratingLabel =
                settings.showRatings && typeof item.rating === 'number' && item.rating > 0
                  ? item.rating.toFixed(1)
                  : null;
              const titleBelow = settings.posterTitleBelow ?? true;
              const referer =
                item.posterHeaders?.Referer ?? item.posterHeaders?.referer ?? undefined;
              return (
                <button
                  key={`${item.apiName}-${item.url}-${idx}`}
                  type="button"
                  onClick={() => openMediaDetails(item.apiName, item.url, item)}
                  className="flex flex-col text-left active:scale-[0.97] transition-transform"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[var(--bg-card)]">
                    <ProxiedImage
                      src={item.posterUrl}
                      referer={referer}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                    {badge && (
                      <span className="keep-dark-overlay absolute top-1.5 left-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {badge.label}
                      </span>
                    )}
                    {yearLabel && (
                      <span className="keep-dark-overlay absolute top-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
                        {yearLabel}
                      </span>
                    )}
                    {ratingLabel && titleBelow && (
                      <span className="keep-dark-overlay absolute right-1.5 bottom-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-300">
                        ★ {ratingLabel}
                      </span>
                    )}
                    {!titleBelow && (
                      <div className="keep-dark-overlay absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2 pt-5 pb-1.5">
                        <p className="line-clamp-2 text-[11px] leading-tight font-semibold text-white">
                          {item.name}
                        </p>
                        {ratingLabel && (
                          <p className="mt-0.5 text-[9.5px] font-bold text-amber-300">
                            ★ {ratingLabel}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  {titleBelow && (
                    <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-[1.3] font-medium text-[var(--text-primary)]">
                      {item.name}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Scope / Provider sheet */}
      {filterSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70 backdrop-blur-xs"
          onClick={() => setFilterSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full rounded-t-3xl px-4 pt-4 pb-8 text-[var(--text-primary)]"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">Search Scope</h3>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setScope('active');
                  setFilterSheetOpen(false);
                  if (query.trim()) void runSearch(query, 'active');
                }}
                className={`rounded-2xl py-3 text-xs font-semibold ${
                  scope === 'active'
                    ? 'bg-[var(--accent-brand)] font-bold text-[#14171C]'
                    : 'bg-[var(--bg-control)]'
                }`}
              >
                Active Provider
              </button>
              <button
                type="button"
                onClick={() => {
                  setScope('all');
                  setFilterSheetOpen(false);
                  if (query.trim()) void runSearch(query, 'all');
                }}
                className={`rounded-2xl py-3 text-xs font-semibold ${
                  scope === 'all'
                    ? 'bg-[var(--accent-brand)] font-bold text-[#14171C]'
                    : 'bg-[var(--bg-control)]'
                }`}
              >
                All Providers
              </button>
            </div>
            <div className="max-h-56 space-y-1 overflow-y-auto">
              {providers.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => {
                    setActiveProvider(p.name);
                    setScope('active');
                    setFilterSheetOpen(false);
                    if (query.trim()) void runSearch(query, 'active');
                  }}
                  className={`flex w-full items-center justify-between rounded-2xl px-4 py-2.5 text-sm ${
                    p.name === activeProvider
                      ? 'bg-[var(--accent-brand-soft)] font-semibold text-[var(--accent-brand)]'
                      : 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                  }`}
                >
                  <span className="truncate">{p.name}</span>
                  {p.name === activeProvider && <Check className="h-4 w-4" />}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
