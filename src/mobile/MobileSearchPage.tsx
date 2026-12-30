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
  { id: 'All', label: 'All' },
  { id: 'Movie', label: 'Movies' },
  { id: 'TvSeries', label: 'Series' },
  { id: 'Anime', label: 'Anime' },
  { id: 'AsianDrama', label: 'Dramas' },
  { id: 'Cartoon', label: 'Cartoons' },
] as const;

const MOOD_CARDS: Array<{
  id: string;
  label: string;
  color: string;
  gradient: string;
  fontClass: string;
  fullWidth?: boolean;
  mediaType?: 'movie' | 'series';
}> = [
  {
    id: 'Anime',
    label: 'Anime',
    color: '#7c4dff',
    gradient: 'linear-gradient(135deg, #6b38b5 0%, #9b59ff 100%)',
    fontClass: 'text-[42px] font-black italic tracking-tight text-purple-100',
    fullWidth: true,
    mediaType: 'series',
  },
  {
    id: 'Action',
    label: 'ACTION',
    color: '#b84b14',
    gradient: 'linear-gradient(135deg, #7d2900 0%, #d96b1f 100%)',
    fontClass: 'text-[28px] font-black italic tracking-tighter uppercase text-amber-100',
  },
  {
    id: 'Comedy',
    label: 'COMEDY',
    color: '#9c8318',
    gradient: 'linear-gradient(135deg, #635107 0%, #c4a31d 100%)',
    fontClass: 'text-[25px] font-black tracking-tight uppercase text-yellow-100',
  },
  {
    id: 'Drama',
    label: 'Drama',
    color: '#1e4ea8',
    gradient: 'linear-gradient(135deg, #0d2b6b 0%, #3b7be0 100%)',
    fontClass: 'text-[30px] font-serif font-bold tracking-tight text-sky-100',
  },
  {
    id: 'Sci-Fi',
    label: 'Sci-fi &\nfantasy',
    color: '#166a78',
    gradient: 'linear-gradient(135deg, #0a3c47 0%, #2496a8 100%)',
    fontClass: 'text-[21px] font-extrabold leading-[1.05] tracking-tight text-cyan-100 whitespace-pre-line',
  },
  {
    id: 'Romance',
    label: 'Romance',
    color: '#b03060',
    gradient: 'linear-gradient(135deg, #78193e 0%, #db4c82 100%)',
    fontClass: 'text-[26px] font-serif italic font-semibold text-pink-100',
  },
  {
    id: 'Horror',
    label: 'HORROR',
    color: '#1f6626',
    gradient: 'linear-gradient(135deg, #0e3313 0%, #2b8a36 100%)',
    fontClass: 'text-[26px] font-black tracking-widest uppercase text-lime-200',
  },
  {
    id: 'Mystery',
    label: 'Mystery',
    color: '#4c3599',
    gradient: 'linear-gradient(135deg, #2d1b69 0%, #6f52d4 100%)',
    fontClass: 'text-[26px] font-serif font-bold text-indigo-100',
  },
  {
    id: 'Crime',
    label: 'Crime',
    color: '#8f6b18',
    gradient: 'linear-gradient(135deg, #4f3a0b 0%, #bd8c1f 100%)',
    fontClass: 'text-[28px] font-black tracking-tight text-amber-100',
  },
];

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
    setGenreBrowse,
    notify,
  } = useApp();

  const [query, setQuery] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [scope, setScope] = useState<'active' | 'all'>('all');
  const [results, setResults] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [history, setHistory] = useState<string[]>(() => readHistory());
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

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
        if (shouldHideSearchItemByQuality(badge?.label || item.quality || item.name, hidden)) {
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
    return out.slice(0, 6);
  }, [history, library, query, settings.searchSuggestionsEnabled, watchHistory]);

  return (
    <div className="flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
      {/* Bold Expressive Heading + Pill Bar */}
      <div
        style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 12px)' }}
        className="shrink-0 px-4 pb-2"
      >
        <h1 className="mb-3 text-[34px] font-black leading-none tracking-tight text-[var(--text-primary)]">
          Search
        </h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch(query);
          }}
          className="relative flex items-center"
        >
          <Search className="pointer-events-none absolute left-4 h-4.5 w-4.5 text-[var(--text-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="What do you feel like watching?"
            className="h-13 w-full rounded-full bg-[var(--bg-control)] pr-20 pl-11 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-brand)]/60"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear"
              className="absolute right-11 rounded-full p-1 text-[var(--text-muted)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label="Search options"
            className="absolute right-2 flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] active:bg-[var(--bg-control-hover)]"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </form>
      </div>

      {/* Results Filter Pills (only shown while searching) */}
      {hasSearched && (
        <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto px-4 pt-1 pb-2.5">
          {TYPE_CHIPS.map((chip) => {
            const active =
              chip.id === 'All' ? selectedTypes.length === 0 : selectedTypes.includes(chip.id);
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => toggleType(chip.id)}
                className={`shrink-0 rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[var(--accent-brand)] text-[var(--accent-brand-fg,#14171C)]'
                    : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-32">
        {matchingSuggestions.length > 0 && (
          <div className="mb-3 overflow-hidden rounded-3xl bg-[var(--bg-card)] ring-1 ring-[var(--border-hairline)]">
            {matchingSuggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setQuery(s);
                  void runSearch(s);
                }}
                className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-xs font-medium text-[var(--text-primary)] active:bg-[var(--bg-control)]"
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
              Searching {scope === 'all' ? 'all sources' : activeProvider}...
            </span>
          </div>
        ) : !hasSearched ? (
          <div className="space-y-5 pt-2">
            {/* Compact Recent Search Chips */}
            {history.length > 0 && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Recent
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setHistory([]);
                      saveHistory([]);
                    }}
                    className="text-[11px] font-semibold text-rose-400"
                  >
                    Clear
                  </button>
                </div>
                <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                  {history.slice(0, 8).map((entry) => (
                    <button
                      key={entry}
                      type="button"
                      onClick={() => {
                        setQuery(entry);
                        void runSearch(entry);
                      }}
                      className="shrink-0 rounded-full bg-[var(--bg-card)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)] active:scale-95"
                    >
                      {entry}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Illustrated "Pick a mood" Genre Grid */}
            <div>
              <h2 className="mb-3 text-[20px] font-black tracking-tight text-[var(--text-primary)]">
                Pick a mood
              </h2>
              <div className="grid grid-cols-2 gap-2.5">
                {MOOD_CARDS.map((mood) => (
                  <button
                    key={mood.id}
                    type="button"
                    onClick={() =>
                      setGenreBrowse({
                        id: mood.id,
                        label: mood.label.replace('\n', ' '),
                        color: mood.color,
                        mediaType: mood.mediaType,
                      })
                    }
                    style={{ background: mood.gradient }}
                    className={`relative flex items-end overflow-hidden rounded-[26px] p-4 text-left shadow-lg transition-transform active:scale-[0.97] ${
                      mood.fullWidth ? 'col-span-2 h-[126px]' : 'h-[106px]'
                    }`}
                  >
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-6 -right-6 h-24 w-24 rounded-full bg-white/10 blur-xl"
                    />
                    <span className={`relative z-10 drop-shadow ${mood.fontClass}`}>
                      {mood.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : filteredResults.length === 0 ? (
          <div className="py-20 text-center text-xs text-[var(--text-muted)]">
            No results found for &quot;{query}&quot;.
          </div>
        ) : settings.advancedSearchGrouped ? (
          <div className="space-y-5 pt-2">
            {groupedResults.map(([provName, items]) => (
              <section key={provName}>
                <h3 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-[var(--accent-brand)]">
                  {provName} ({items.length})
                </h3>
                <div className={`grid ${getMobilePosterLayout(settings.posterSize).gridColsClass}`}>
                  {items.map((item, idx) => (
                    <button
                      key={`${item.url}-${idx}`}
                      type="button"
                      onClick={() => openMediaDetails(item.apiName, item.url, item)}
                      className="flex flex-col text-left active:scale-[0.97]"
                    >
                      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[18px] bg-[var(--bg-card)]">
                        <ProxiedImage src={item.posterUrl} alt={item.name} className="h-full w-full object-cover" />
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[11.5px] font-semibold leading-tight text-[var(--text-primary)]">
                        {item.name}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className={`grid ${getMobilePosterLayout(settings.posterSize).gridColsClass} pt-2`}>
            {filteredResults.map((item, idx) => {
              const badge = settings.showQualityBadges
                ? resolveQualityBadge(item.quality, item.name, item.url, item.apiName)
                : null;
              const yearLabel = settings.showPosterYear
                ? extractItemYear(item.year, item.name)
                : null;
              return (
                <button
                  key={`${item.apiName}-${item.url}-${idx}`}
                  type="button"
                  onClick={() => openMediaDetails(item.apiName, item.url, item)}
                  className="flex flex-col text-left active:scale-[0.97]"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[18px] bg-[var(--bg-card)]">
                    <ProxiedImage src={item.posterUrl} alt={item.name} className="h-full w-full object-cover" />
                    {badge && (
                      <span className="keep-dark-overlay absolute top-1.5 left-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                        {badge.label}
                      </span>
                    )}
                    {yearLabel && (
                      <span className="keep-dark-overlay absolute top-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[9.5px] font-semibold text-white">
                        {yearLabel}
                      </span>
                    )}
                    {!(settings.posterTitleBelow ?? true) && (
                      <div className="keep-dark-overlay absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2 pt-5 pb-1.5">
                        <p className="line-clamp-2 text-[11px] font-semibold leading-tight text-white">
                          {item.name}
                        </p>
                      </div>
                    )}
                  </div>
                  {(settings.posterTitleBelow ?? true) && (
                    <p className="mt-1.5 line-clamp-2 text-[11.5px] font-semibold leading-tight text-[var(--text-primary)]">
                      {item.name}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Search Scope & Provider Sheet */}
      {filterSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70"
          onClick={() => setFilterSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet max-h-[75vh] w-full overflow-y-auto rounded-t-[32px] px-4 pt-4 pb-8 text-[var(--text-primary)]"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-extrabold">Search Scope</h3>
              <button
                type="button"
                onClick={() => setFilterSheetOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mb-4 grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'all', label: 'All Sources' },
                  { id: 'active', label: 'Active Provider' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={`rounded-2xl py-3 text-xs font-bold ${
                    scope === opt.id
                      ? 'bg-[var(--accent-brand)] text-[#14171C]'
                      : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {scope === 'active' && providers.length > 0 && (
              <div className="space-y-1">
                {providers.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => {
                      setActiveProvider(p.name);
                      setFilterSheetOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left text-sm ${
                      p.name === activeProvider
                        ? 'bg-[var(--accent-brand-soft)] font-semibold text-[var(--accent-brand)]'
                        : 'bg-[var(--bg-card)]'
                    }`}
                  >
                    <span className="truncate">{p.name}</span>
                    {p.name === activeProvider && <Check className="h-4 w-4" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
