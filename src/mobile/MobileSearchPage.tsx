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
import { useChromeAutoHide } from '../utils/chromeScroll';
import { resolveQualityBadge } from '../utils/qualityBadge';
import {
  extractItemYear,
  getMobilePosterLayout,
  shouldHideSearchItemByQuality,
} from '../utils/streamHelpers';

const HISTORY_KEY = 'cs_mobile_search_history_v1';
const OPENED_HISTORY_KEY = 'cs_mobile_search_opened_v1';
const MOOD_ART_CACHE_KEY = 'cs_mood_art_v2';

interface OpenedSearchItem {
  apiName: string;
  url: string;
  name: string;
  posterUrl?: string | null;
  tvType?: string | null;
  year?: number | null;
}

function readOpenedHistory(): OpenedSearchItem[] {
  try {
    const raw = localStorage.getItem(OPENED_HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr)
      ? arr.filter((x) => x && typeof x.name === 'string' && typeof x.url === 'string')
      : [];
  } catch {
    return [];
  }
}

function saveOpenedHistory(list: OpenedSearchItem[]) {
  try {
    localStorage.setItem(OPENED_HISTORY_KEY, JSON.stringify(list.slice(0, 12)));
  } catch {
    // ignore
  }
}

const TYPE_CHIPS = [
  { id: 'All', label: 'All' },
  { id: 'Movie', label: 'Movies' },
  { id: 'TvSeries', label: 'Series' },
  { id: 'Anime', label: 'Anime' },
] as const;

export const MOOD_CARDS: Array<{
  id: string;
  label: string;
  color: string;
  gradient: string;
  fontFamily: string;
  textStyle: string;
  fullWidth?: boolean;
  mediaType?: 'movie' | 'series';
}> = [
  {
    id: 'Anime',
    label: 'Anime',
    color: '#7c4dff',
    gradient: 'linear-gradient(110deg, #6b38b5 0%, rgba(124,77,255,0.62) 55%, rgba(107,56,181,0.22) 100%)',
    fontFamily: '"GenreAnime", "OpenStreamSans", sans-serif',
    textStyle: 'text-[48px] leading-none text-purple-100',
    fullWidth: true,
    mediaType: 'series',
  },
  {
    id: 'Action',
    label: 'ACTION',
    color: '#b84b14',
    gradient: 'linear-gradient(110deg, #7d2900 0%, rgba(184,75,20,0.65) 58%, rgba(125,41,0,0.2) 100%)',
    fontFamily: '"GenreAction", "OpenStreamSans", sans-serif',
    textStyle: 'text-[30px] leading-none uppercase text-amber-100',
  },
  {
    id: 'Comedy',
    label: 'COMEDY',
    color: '#9c8318',
    gradient: 'linear-gradient(110deg, #635107 0%, rgba(156,131,24,0.65) 58%, rgba(99,81,7,0.2) 100%)',
    fontFamily: '"GenreComedy", "OpenStreamSans", sans-serif',
    textStyle: 'text-[27px] leading-none uppercase text-yellow-100',
  },
  {
    id: 'Drama',
    label: 'Drama',
    color: '#1e4ea8',
    gradient: 'linear-gradient(110deg, #0d2b6b 0%, rgba(30,78,168,0.65) 58%, rgba(13,43,107,0.2) 100%)',
    fontFamily: '"GenreDrama", "OpenStreamSans", serif',
    textStyle: 'text-[32px] leading-none text-sky-100',
  },
  {
    id: 'Sci-Fi',
    label: 'Sci-fi &\nfantasy',
    color: '#166a78',
    gradient: 'linear-gradient(110deg, #0a3c47 0%, rgba(22,106,120,0.65) 58%, rgba(10,60,71,0.2) 100%)',
    fontFamily: '"GenreScifi", "OpenStreamSans", sans-serif',
    textStyle: 'text-[22px] leading-[1.06] text-cyan-100 whitespace-pre-line',
  },
  {
    id: 'Romance',
    label: 'Romance',
    color: '#b03060',
    gradient: 'linear-gradient(110deg, #78193e 0%, rgba(176,48,96,0.62) 58%, rgba(120,25,62,0.2) 100%)',
    fontFamily: '"GenreRomance", "OpenStreamSans", serif',
    textStyle: 'text-[28px] leading-none text-pink-100',
  },
  {
    id: 'Horror',
    label: 'HORROR',
    color: '#1f6626',
    gradient: 'linear-gradient(110deg, #0e3313 0%, rgba(31,102,38,0.65) 58%, rgba(14,51,19,0.2) 100%)',
    fontFamily: '"GenreHorror", "OpenStreamSans", sans-serif',
    textStyle: 'text-[28px] leading-none uppercase text-lime-200',
  },
  {
    id: 'Mystery',
    label: 'Mystery',
    color: '#4c3599',
    gradient: 'linear-gradient(110deg, #2d1b69 0%, rgba(76,53,153,0.65) 58%, rgba(45,27,105,0.2) 100%)',
    fontFamily: '"GenreMystery", "OpenStreamSans", serif',
    textStyle: 'text-[28px] leading-none text-indigo-100',
  },
  {
    id: 'Crime',
    label: 'Crime',
    color: '#8f6b18',
    gradient: 'linear-gradient(110deg, #4f3a0b 0%, rgba(143,107,24,0.65) 58%, rgba(79,58,11,0.2) 100%)',
    fontFamily: '"GenreCrime", "OpenStreamSans", sans-serif',
    textStyle: 'text-[30px] leading-none text-amber-100',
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

function readMoodArt(): Record<string, string> {
  try {
    const raw = localStorage.getItem(MOOD_ART_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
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
    isKidsMode,
    notify,
  } = useApp();
  const { onScroll: onChromeScroll } = useChromeAutoHide();

  const [query, setQuery] = useState('');
  const [selectedType, setSelectedType] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'match' | 'newest' | 'rating'>('match');
  const [scope, setScope] = useState<'active' | 'all'>('all');
  const [results, setResults] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [history, setHistory] = useState<string[]>(() => readHistory());
  const [openedHistory, setOpenedHistory] = useState<OpenedSearchItem[]>(() => readOpenedHistory());
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [moodArt, setMoodArt] = useState<Record<string, string>>(readMoodArt);

  const handleOpenResult = useCallback(
    (item: SearchItem) => {
      const entry: OpenedSearchItem = {
        apiName: item.apiName,
        url: item.url,
        name: item.name,
        posterUrl: item.posterUrl,
        tvType: item.tvType,
        year: item.year,
      };
      const next = [
        entry,
        ...readOpenedHistory().filter((o) => `${o.apiName}::${o.url}` !== `${entry.apiName}::${entry.url}`),
      ].slice(0, 12);
      setOpenedHistory(next);
      saveOpenedHistory(next);
      openMediaDetails(item.apiName, item.url, item);
    },
    [openMediaDetails],
  );

  const removeOpenedEntry = useCallback((key: string) => {
    const next = readOpenedHistory().filter((o) => `${o.apiName}::${o.url}` !== key);
    setOpenedHistory(next);
    saveOpenedHistory(next);
  }, []);

  const removeQueryEntry = useCallback((term: string) => {
    const next = readHistory().filter((h) => h.toLowerCase() !== term.toLowerCase());
    setHistory(next);
    saveHistory(next);
  }, []);

  // Fetch & cache real poster artwork for every mood card so they match search.jpg!
  useEffect(() => {
    let cancelled = false;
    const missing = MOOD_CARDS.filter((m) => !moodArt[m.id]);
    if (missing.length === 0) return;
    Promise.allSettled(
      missing.map((m) =>
        api
          .getGenreCatalog(m.id, m.mediaType ?? 'movie', isKidsMode)
          .then((items) => ({ id: m.id, items })),
      ),
    ).then((settled) => {
      if (cancelled) return;
      const next = { ...readMoodArt() };
      const usedUrls = new Set<string>(Object.values(next).filter(Boolean));
      let changed = false;
      for (const s of settled) {
        if (s.status !== 'fulfilled') continue;
        const { id, items } = s.value;
        const chosen =
          items.find((it) => it.posterUrl && !usedUrls.has(it.posterUrl))?.posterUrl ??
          items.find((it) => it.posterUrl)?.posterUrl ??
          '';
        if (chosen) {
          next[id] = chosen;
          usedUrls.add(chosen);
          changed = true;
        }
      }
      if (changed) {
        setMoodArt(next);
        try {
          localStorage.setItem(MOOD_ART_CACHE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isKidsMode, moodArt]);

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

  const runSearch = useCallback(
    async (rawQuery: string, searchScope: 'active' | 'all' = scope) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) {
        setResults([]);
        setHasSearched(false);
        return;
      }
      const useWebCatalog = settings.contentMode === 'servers' || providers.length === 0;
      if (!useWebCatalog && searchScope === 'active' && !activeProvider) {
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
        const items = useWebCatalog
          ? await api.searchWebCatalog(trimmed)
          : searchScope === 'all'
            ? await api.searchAllProviders(trimmed)
            : await api.searchProvider(activeProvider, trimmed, 1);
        setResults(items);
      } catch (err) {
        notify(extractErrorMessage(err), 'error');
      } finally {
        setLoading(false);
      }
    },
    [activeProvider, notify, providers.length, scope, settings.contentMode],
  );

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setHasSearched(false);
    }
  }, [query]);

  const filteredResults = useMemo(() => {
    const hidden = settings.hiddenSearchQualities ?? [];
    const list = results.filter((item) => {
      if (hidden.length > 0) {
        const badge = resolveQualityBadge(item.quality, item.name, item.url, item.apiName);
        if (shouldHideSearchItemByQuality(badge?.label || item.quality || item.name, hidden)) {
          return false;
        }
      }
      if (selectedType === 'All') return true;
      const n = (item.tvType ?? '').toLowerCase();
      if (selectedType === 'Movie') return n.includes('movie');
      if (selectedType === 'TvSeries') return n.includes('tv') || n.includes('series');
      if (selectedType === 'Anime') return n.includes('anime');
      return true;
    });
    if (sortBy === 'newest') return [...list].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    if (sortBy === 'rating') return [...list].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    return list;
  }, [results, selectedType, settings.hiddenSearchQualities, sortBy]);

  const bestMatch = filteredResults[0] ?? null;
  const restResults = bestMatch ? filteredResults.slice(1) : [];

  const matchingSuggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!(settings.searchSuggestionsEnabled ?? true) || !q || hasSearched) return [];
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
  }, [hasSearched, history, library, query, settings.searchSuggestionsEnabled, watchHistory]);

  return (
    <div className="flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
      {/* Bold Expressive Heading + Pill Search Bar */}
      <div
        style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 12px)' }}
        className="shrink-0 px-4 pb-2"
      >
        <h1 className="font-display mb-3 text-[36px] font-black leading-none tracking-tight text-[var(--text-primary)]">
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
            type="text"
            inputMode="search"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              settings.contentMode === 'servers' || providers.length === 0
                ? 'Search movies & TV shows (Server Mode)...'
                : 'What do you feel like watching?'
            }
            className="h-13 w-full rounded-full bg-[var(--bg-control)] pr-12 pl-11 text-[14px] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-brand)]/60"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear"
              className="absolute right-3 flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-white/10"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          )}
        </form>
      </div>

      {/* Connected Segmented Pills + Sort/Filter Row (matches search-results.jpg) */}
      {hasSearched && (
        <div className="shrink-0 space-y-2.5 px-4 pt-1 pb-2.5">
          <div className="grid grid-cols-4 gap-1 rounded-full bg-[var(--bg-control)] p-1">
            {TYPE_CHIPS.map((chip) => {
              const active = selectedType === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setSelectedType(chip.id)}
                  className={`rounded-full py-2 text-xs font-bold transition-colors ${
                    active
                      ? 'bg-[#a8c7fa] text-[#0c234d] shadow-sm'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setSortBy((s) => (s === 'match' ? 'newest' : s === 'newest' ? 'rating' : 'match'))
              }
              className="rounded-full bg-[var(--bg-control)] px-4 py-2 text-xs font-bold text-[var(--text-primary)] active:scale-95"
            >
              {sortBy === 'match' ? 'Best match ▾' : sortBy === 'newest' ? 'Newest ▾' : 'Top rated ▾'}
            </button>
            <button
              type="button"
              onClick={() => setFilterSheetOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-control)] px-4 py-2 text-xs font-bold text-[var(--text-primary)] active:scale-95"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Filters</span>
            </button>
          </div>
        </div>
      )}

      <div onScroll={onChromeScroll} className="min-h-0 flex-1 overflow-y-auto px-4 pb-32">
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
            {(openedHistory.length > 0 || history.length > 0) && (() => {
              const openedNames = new Set(openedHistory.map((o) => o.name.trim().toLowerCase()));
              const wordChips = history.filter((h) => !openedNames.has(h.trim().toLowerCase())).slice(0, 10);
              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      Recent
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setHistory([]);
                        saveHistory([]);
                        setOpenedHistory([]);
                        saveOpenedHistory([]);
                      }}
                      className="text-[11px] font-semibold text-rose-400"
                    >
                      Clear
                    </button>
                  </div>

                  {/* Poster cards for clicked search results (matches Ivorisnoob/OpenStream) */}
                  {openedHistory.length > 0 && (
                    <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
                      {openedHistory.map((entry) => {
                        const key = `${entry.apiName}::${entry.url}`;
                        return (
                          <div key={key} className="relative w-[98px] shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenResult({
                                  apiName: entry.apiName,
                                  url: entry.url,
                                  name: entry.name,
                                  posterUrl: entry.posterUrl ?? null,
                                  tvType: entry.tvType ?? 'Movie',
                                  year: entry.year ?? null,
                                })
                              }
                              className="flex w-full flex-col text-left active:scale-[0.96]"
                            >
                              <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[18px] bg-[var(--bg-card)] shadow-md ring-1 ring-[var(--border-hairline)]">
                                <ProxiedImage
                                  src={entry.posterUrl}
                                  alt={entry.name}
                                  className="h-full w-full object-cover"
                                />
                              </div>
                              <p className="mt-1.5 line-clamp-1 text-[11.5px] font-bold text-[var(--text-primary)]">
                                {entry.name}
                              </p>
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${entry.name}`}
                              onClick={() => removeOpenedEntry(key)}
                              className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-xs active:scale-90"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {wordChips.length > 0 && (
                    <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                      {wordChips.map((entry) => (
                        <div
                          key={entry}
                          className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--bg-card)] pl-3.5 pr-1.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setQuery(entry);
                              void runSearch(entry);
                            }}
                            className="active:opacity-75"
                          >
                            {entry}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${entry}`}
                            onClick={() => removeQueryEntry(entry)}
                            className="flex h-5 w-5 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-white/10"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Illustrated "Pick a mood" Cards with REAL blended poster artwork + authentic OFL fonts! */}
            <div>
              <h2 className="font-display mb-3 text-[21px] font-black tracking-tight text-[var(--text-primary)]">
                Pick a mood
              </h2>
              <div className="grid grid-cols-2 gap-2.5">
                {MOOD_CARDS.map((mood) => {
                  const artUrl = moodArt[mood.id];
                  return (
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
                      style={{ backgroundColor: mood.color }}
                      className={`relative flex items-end overflow-hidden rounded-[26px] p-4 text-left shadow-lg transition-transform active:scale-[0.97] ${
                        mood.fullWidth ? 'col-span-2 h-[138px]' : 'h-[110px]'
                      }`}
                    >
                      {artUrl && (
                        <div
                          aria-hidden="true"
                          style={{
                            maskImage: 'linear-gradient(to left, #000 52%, transparent 100%)',
                            WebkitMaskImage: 'linear-gradient(to left, #000 52%, transparent 100%)',
                          }}
                          className="pointer-events-none absolute top-0 right-0 h-full w-[78%]"
                        >
                          <ProxiedImage
                            src={artUrl}
                            alt=""
                            className="h-full w-full object-cover object-top opacity-90"
                          />
                        </div>
                      )}
                      <div
                        aria-hidden="true"
                        style={{ background: mood.gradient }}
                        className="pointer-events-none absolute inset-0"
                      />
                      <span
                        style={{ fontFamily: mood.fontFamily }}
                        className={`relative z-10 drop-shadow-[0_3px_10px_rgba(0,0,0,0.45)] ${mood.textStyle}`}
                      >
                        {mood.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : !bestMatch ? (
          <div className="py-20 text-center text-xs text-[var(--text-muted)]">
            No results found for &quot;{query}&quot;.
          </div>
        ) : (
          <div className="space-y-4 pt-1">
            {/* Full-Width "Best match" Landscape Hero Card (matches search-results.jpg) */}
            <button
              type="button"
              onClick={() => handleOpenResult(bestMatch)}
              className="relative block aspect-[16/10] w-full overflow-hidden rounded-[28px] bg-[var(--bg-card)] text-left shadow-xl active:scale-[0.98]"
            >
              <ProxiedImage
                src={bestMatch.posterUrl}
                alt={bestMatch.name}
                className="h-full w-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
              <div className="absolute right-4 bottom-4 left-4">
                <span className="inline-block rounded-full bg-[#a8c7fa] px-2.5 py-0.5 text-[10.5px] font-black text-[#0c234d]">
                  Best match
                </span>
                <h3 className="font-display mt-1.5 line-clamp-2 text-[24px] font-black leading-tight text-white">
                  {bestMatch.name}
                </h3>
                <p className="mt-0.5 text-xs font-semibold text-white/80">
                  {[
                    bestMatch.tvType || 'Movie',
                    bestMatch.year ? String(bestMatch.year) : null,
                    bestMatch.rating ? `★ ${bestMatch.rating.toFixed(1)}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            </button>

            <div className={`grid ${getMobilePosterLayout(settings.posterSize).gridColsClass}`}>
              {restResults.map((item, idx) => {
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
                    onClick={() => handleOpenResult(item)}
                    className="flex flex-col text-left active:scale-[0.97]"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[20px] bg-[var(--bg-card)]">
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
                    </div>
                    <p className="mt-1.5 line-clamp-1 text-[12px] font-bold text-[var(--text-primary)]">
                      {item.name}
                    </p>
                    <p className="text-[10.5px] text-[var(--text-secondary)]">
                      {item.tvType || 'Movie'}
                      {item.year ? ` · ${item.year}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Search Scope Sheet */}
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
              <h3 className="font-display text-lg font-black">Search Scope</h3>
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
                      ? 'bg-[#a8c7fa] text-[#0c234d]'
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
