import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Dices,
  Globe,
  Info,
  ListFilter,
  Loader2,
  Pause,
  Play,
  Plus,
  Puzzle,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import * as api from '../api/tauri';
import {
  countActiveHomeFilters,
  DEFAULT_HOME_FILTER,
  HomeFilterModal,
  type HomeFilterState,
} from '../components/HomeFilterModal';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import type {
  EnrichedMediaMetadata,
  HomePageSection,
  SearchItem,
} from '../types/cloudstream';

interface HomeSectionFoundEvent {
  requestId: string;
  apiName: string;
  sections: HomePageSection[];
}
import { extractErrorMessage } from '../utils/format';
import { resolveQualityBadge } from '../utils/qualityBadge';
import { extractItemYear, getMobilePosterLayout } from '../utils/streamHelpers';

const HOME_CACHE_PREFIX = 'cs_home_cache_v2:';

function readCachedFeed(provider: string): HomePageSection[] {
  if (!provider) return [];
  try {
    const raw = localStorage.getItem(`${HOME_CACHE_PREFIX}${provider}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as { sections?: HomePageSection[] };
    return Array.isArray(parsed.sections) ? parsed.sections : [];
  } catch {
    return [];
  }
}

function writeCachedFeed(provider: string, sections: HomePageSection[]) {
  if (!provider || sections.length === 0) return;
  try {
    localStorage.setItem(
      `${HOME_CACHE_PREFIX}${provider}`,
      JSON.stringify({ ts: Date.now(), sections: sections.slice(0, 10) }),
    );
  } catch {
    // ignore storage quota errors
  }
}

function sectionRank(name: string): number {
  const n = name.trim().toLowerCase();
  if (n === 'latest') return 0;
  if (n.includes('latest')) return 1;
  if (n.includes('recent') || n.includes('new release')) return 2;
  if (n.includes('trending') || n.includes('popular')) return 3;
  return 10;
}

function sortSections(sections: HomePageSection[]): HomePageSection[] {
  return [...sections]
    .filter((s) => s.items.length > 0)
    .sort((a, b) => sectionRank(a.name) - sectionRank(b.name));
}

function MobilePosterCard({
  item,
  onSelect,
  showQuality,
  showRatings = true,
  showYear = false,
  titleBelow = true,
  widthClass = 'w-[116px] shrink-0',
  fluid = false,
}: {
  item: SearchItem;
  onSelect: (it: SearchItem) => void;
  showQuality: boolean;
  showRatings?: boolean;
  showYear?: boolean;
  titleBelow?: boolean;
  widthClass?: string;
  fluid?: boolean;
}) {
  const badge = showQuality
    ? resolveQualityBadge(item.quality, item.name, item.url, item.apiName)
    : null;
  const yearLabel = showYear ? extractItemYear(item.year, item.name) : null;
  const ratingLabel =
    showRatings && typeof item.rating === 'number' && item.rating > 0
      ? item.rating.toFixed(1)
      : null;
  const referer =
    item.posterHeaders?.Referer ?? item.posterHeaders?.referer ?? undefined;

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className={`group flex flex-col text-left active:scale-[0.97] transition-transform ${
        fluid ? 'w-full min-w-0' : widthClass
      }`}
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[var(--bg-card)]">
        <ProxiedImage
          src={item.posterUrl}
          referer={referer}
          alt={item.name}
          className="h-full w-full object-cover"
        />
        {badge && (
          <span className="keep-dark-overlay absolute top-1.5 left-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[10px] font-bold tracking-tight text-white backdrop-blur-xs">
            {badge.label}
          </span>
        )}
        {yearLabel && (
          <span className="keep-dark-overlay absolute top-1.5 right-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[9.5px] font-semibold text-white/95 backdrop-blur-xs">
            {yearLabel}
          </span>
        )}
        {ratingLabel && titleBelow && (
          <span className="keep-dark-overlay absolute right-1.5 bottom-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-300 backdrop-blur-xs">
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
}

function RadialProgressPlay({ pct }: { pct: number }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(2, pct));
  const offset = c - (clamped / 100) * c;
  return (
    <div className="relative flex h-11 w-11 items-center justify-center rounded-full bg-black/55 backdrop-blur-xs">
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 44 44">
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="2.5"
        />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="var(--accent-brand, #F5B82E)"
          strokeWidth="2.5"
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <Play className="h-4 w-4 fill-white text-white pl-0.5" />
    </div>
  );
}

export function MobileHomePage({ isActive = true }: { isActive?: boolean }) {
  const {
    providers,
    activeProvider,
    setActiveProvider,
    runtimeBootState,
    settings,
    updateSettings,
    library,
    toggleLibraryBookmark,
    watchHistory,
    openMediaDetails,
    openResumeModal,
    openUnifiedItem,
    setActiveTab,
    setSurpriseMeOpen,
    isKidsMode,
    notify,
  } = useApp();

  const unifiedMode = Boolean(settings.unifiedHomeEnabled);
  const [sections, setSections] = useState<HomePageSection[]>(() =>
    readCachedFeed(unifiedMode ? '__unified__' : activeProvider),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroBusy, setHeroBusy] = useState(false);
  const [heroMeta, setHeroMeta] = useState<EnrichedMediaMetadata | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [expandedSection, setExpandedSection] = useState<string | null>(null);
  const [fabSheetOpen, setFabSheetOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [homeFilter, setHomeFilter] = useState<HomeFilterState>(DEFAULT_HOME_FILTER);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [pullY, setPullY] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const scrolledRef = useRef(false);
  const activeRequestIdRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const heroMetaCacheRef = useRef<Map<string, EnrichedMediaMetadata | null>>(new Map());
  const heroTouchRef = useRef<{ x: number; y: number } | null>(null);
  const heroResumeTimerRef = useRef<number | null>(null);
  const pullTouchRef = useRef<{ startY: number; startX: number; tracking: boolean } | null>(null);

  const activeFilterCount = countActiveHomeFilters(homeFilter);

  // Register Home sub-back handler so Back closes sheets/expanded section before exit prompt.
  useEffect(() => {
    const win = window as unknown as {
      __csMobileSubBackMap?: Record<string, (() => boolean) | undefined>;
    };
    if (!win.__csMobileSubBackMap) win.__csMobileSubBackMap = {};
    win.__csMobileSubBackMap.home = () => {
      if (filterOpen) {
        setFilterOpen(false);
        return true;
      }
      if (fabSheetOpen) {
        setFabSheetOpen(false);
        return true;
      }
      if (expandedSection !== null) {
        setExpandedSection(null);
        return true;
      }
      return false;
    };
    return () => {
      if (win.__csMobileSubBackMap) delete win.__csMobileSubBackMap.home;
    };
  }, [expandedSection, fabSheetOpen, filterOpen]);

  const openItem = useCallback(
    (item: SearchItem) => {
      if (item.apiName === '__unified__') {
        void openUnifiedItem(item);
      } else {
        openMediaDetails(item.apiName, item.url, item);
      }
    },
    [openMediaDetails, openUnifiedItem],
  );

  // Listen to progressive home sections streaming from Android ART runtime
  useEffect(() => {
    if (!api.isTauriEnv()) return;
    let disposed = false;
    let unlisten: (() => void) | null = null;
    listen<HomeSectionFoundEvent>('home-section-found', (ev) => {
      if (disposed || !ev.payload) return;
      if (ev.payload.requestId !== activeRequestIdRef.current) return;
      setSections((prev) => {
        const map = new Map<string, HomePageSection>();
        for (const s of prev) map.set(s.name, s);
        for (const s of ev.payload.sections) {
          if (s.items.length > 0) map.set(s.name, s);
        }
        return sortSections(Array.from(map.values()));
      });
    })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, []);

  const loadFeed = useCallback(async () => {
    if (unifiedMode) {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getUnifiedHomeCatalog(isKidsMode);
        const sorted = sortSections(res.sections);
        setSections(sorted);
        writeCachedFeed('__unified__', sorted);
      } catch (err) {
        setError(extractErrorMessage(err));
      } finally {
        setLoading(false);
      }
      return;
    }
    if (!activeProvider) return;
    const reqId = `mhome-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    activeRequestIdRef.current = reqId;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getHomePage(activeProvider, 1, reqId);
      if (activeRequestIdRef.current !== reqId) return;
      const sorted = sortSections(res.sections);
      setSections(sorted);
      writeCachedFeed(activeProvider, sorted);
    } catch (err) {
      if (activeRequestIdRef.current !== reqId) return;
      setError(extractErrorMessage(err));
    } finally {
      if (activeRequestIdRef.current === reqId) setLoading(false);
    }
  }, [activeProvider, isKidsMode, unifiedMode]);

  useEffect(() => {
    const key = unifiedMode ? '__unified__' : activeProvider;
    const cached = readCachedFeed(key);
    if (cached.length > 0) setSections(cached);
    void loadFeed();
  }, [activeProvider, unifiedMode, loadFeed]);

  const heroItems = useMemo<SearchItem[]>(() => {
    const seen = new Set<string>();
    const picked: SearchItem[] = [];
    for (const sec of sections) {
      for (const item of sec.items) {
        if (!item.posterUrl) continue;
        const key = `${item.apiName}::${item.url}`;
        if (seen.has(key)) continue;
        seen.add(key);
        picked.push(item);
        if (picked.length >= 8) return picked;
      }
    }
    return picked;
  }, [sections]);

  const safeHeroIndex = heroItems.length > 0 ? heroIndex % heroItems.length : 0;
  const heroItem = heroItems[safeHeroIndex] ?? null;

  useEffect(() => {
    if (heroIndex >= heroItems.length && heroItems.length > 0) {
      setHeroIndex(0);
    }
  }, [heroIndex, heroItems.length]);

  useEffect(() => {
    const secs = settings.heroAutoRotateSecs ?? 8;
    if (secs <= 0 || heroItems.length <= 1 || !isActive || heroPaused || heroBusy || expandedSection) {
      return;
    }
    const id = window.setInterval(() => {
      setHeroIndex((prev) => (prev + 1) % heroItems.length);
    }, Math.max(2, secs) * 1000);
    return () => window.clearInterval(id);
  }, [expandedSection, heroBusy, heroItems.length, heroPaused, isActive, settings.heroAutoRotateSecs]);

  useEffect(() => {
    return () => {
      if (heroResumeTimerRef.current !== null) {
        window.clearTimeout(heroResumeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!heroItem) {
      setHeroMeta(null);
      return;
    }
    const cacheKey = `${heroItem.apiName}::${heroItem.url}`;
    setLogoFailed(false);
    // Clear previous slide's metadata immediately so an old logo never lingers over the next slide.
    setHeroMeta(heroMetaCacheRef.current.get(cacheKey) ?? null);
    if (heroMetaCacheRef.current.has(cacheKey)) {
      return;
    }
    let cancelled = false;
    const imdbId = heroItem.url.startsWith('cinemeta:')
      ? heroItem.url.split(':')[2]
      : undefined;
    api
      .enrichMediaMetadata({
        title: heroItem.name,
        year: heroItem.year ?? undefined,
        tvType: heroItem.tvType ?? undefined,
        imdbId,
      })
      .then((m) => {
        heroMetaCacheRef.current.set(cacheKey, m);
        if (!cancelled) setHeroMeta(m);
      })
      .catch(() => {
        heroMetaCacheRef.current.set(cacheKey, null);
        if (!cancelled) setHeroMeta(null);
      });
    return () => {
      cancelled = true;
    };
  }, [heroItem]);

  const pauseHeroBriefly = useCallback(() => {
    setHeroPaused(true);
    if (heroResumeTimerRef.current !== null) {
      window.clearTimeout(heroResumeTimerRef.current);
    }
    heroResumeTimerRef.current = window.setTimeout(() => {
      heroResumeTimerRef.current = null;
      setHeroPaused(false);
    }, 3500);
  }, []);

  const handleHeroTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    heroTouchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    setHeroPaused(true);
  };

  const handleHeroTouchEnd = (e: React.TouchEvent) => {
    const start = heroTouchRef.current;
    heroTouchRef.current = null;
    if (!start || heroItems.length <= 1 || e.changedTouches.length === 0) {
      pauseHeroBriefly();
      return;
    }
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      setHeroIndex((prev) =>
        dx < 0
          ? (prev + 1) % heroItems.length
          : (prev - 1 + heroItems.length) % heroItems.length,
      );
    }
    pauseHeroBriefly();
  };

  const handlePullTouchStart = (e: React.TouchEvent) => {
    if (refreshing || e.touches.length !== 1) return;
    const el = scrollRef.current;
    if (!el || el.scrollTop > 2) return;
    pullTouchRef.current = {
      startY: e.touches[0].clientY,
      startX: e.touches[0].clientX,
      tracking: true,
    };
  };

  const handlePullTouchMove = (e: React.TouchEvent) => {
    const state = pullTouchRef.current;
    if (!state || !state.tracking || refreshing || e.touches.length !== 1) return;
    const el = scrollRef.current;
    if (!el || el.scrollTop > 2) {
      pullTouchRef.current = null;
      setPullY(0);
      return;
    }
    const dy = e.touches[0].clientY - state.startY;
    const dx = e.touches[0].clientX - state.startX;
    if (dy > 8 && dy > Math.abs(dx) * 1.1) {
      setPullY(Math.min(96, dy * 0.45));
    } else if (dy <= 0) {
      setPullY(0);
    }
  };

  const handlePullTouchEnd = () => {
    const state = pullTouchRef.current;
    pullTouchRef.current = null;
    if (!state || refreshing) {
      setPullY(0);
      return;
    }
    if (pullY >= 64) {
      setRefreshing(true);
      setPullY(64);
      void loadFeed().finally(() => {
        setRefreshing(false);
        setPullY(0);
      });
    } else {
      setPullY(0);
    }
  };

  const isHeroSaved = heroItem
    ? library.some((l) => l.apiName === heroItem.apiName && l.url === heroItem.url)
    : false;

  const handleHeroPlay = async () => {
    if (!heroItem) return;
    if (heroItem.apiName === '__unified__') {
      await openUnifiedItem(heroItem);
      return;
    }
    setHeroBusy(true);
    try {
      const details = await api.getMediaDetails(heroItem.apiName, heroItem.url);
      const data = details.movieData || details.episodes[0]?.data;
      if (data) {
        const ep = details.episodes[0];
        openResumeModal({
          apiName: details.apiName,
          mediaUrl: details.url,
          title: details.name,
          posterUrl: details.posterUrl,
          episodeData: data,
          episodeName: ep?.name ?? null,
          season: ep?.season ?? null,
          episode: ep?.episode ?? null,
          episodes: details.movieData ? undefined : details.episodes,
          currentEpisodeIndex: details.movieData ? undefined : 0,
          startSecs: 0,
          tvType: details.tvType,
          externalIds: details.externalIds,
        });
      } else {
        openMediaDetails(heroItem.apiName, heroItem.url, heroItem);
      }
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
      openMediaDetails(heroItem.apiName, heroItem.url, heroItem);
    } finally {
      setHeroBusy(false);
    }
  };

  const applyFilter = useCallback(
    (items: SearchItem[], sectionName: string): SearchItem[] => {
      if (activeFilterCount === 0) return items;
      return items.filter((item) => {
        const badge = resolveQualityBadge(item.quality, item.name, item.url, item.apiName);
        const hay = `${item.name} ${item.url} ${item.tvType} ${item.dubStatus ?? ''} ${sectionName}`.toLowerCase();
        if (homeFilter.hideCam && badge?.tier === 'cam') return false;
        if (homeFilter.contentType !== 'all') {
          const tv = (item.tvType ?? '').toLowerCase();
          if (homeFilter.contentType === 'movie' && !tv.includes('movie')) return false;
          if (homeFilter.contentType === 'series' && !(tv.includes('tv') || tv.includes('series'))) return false;
          if (homeFilter.contentType === 'anime' && !tv.includes('anime')) return false;
        }
        if (homeFilter.audio !== 'all' && !hay.includes(homeFilter.audio)) return false;
        if (homeFilter.minYear !== null && (!item.year || item.year < homeFilter.minYear)) return false;
        if (homeFilter.minRating !== null && (!item.rating || item.rating < homeFilter.minRating)) return false;
        return true;
      });
    },
    [activeFilterCount, homeFilter],
  );

  // Full-screen expanded category grid
  if (expandedSection) {
    const sec = sections.find((s) => s.name === expandedSection);
    const items = sec ? applyFilter(sec.items, sec.name) : [];
    return (
      <div className="flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
        <div
          style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
          className="flex items-center gap-3 px-4 pb-3"
        >
          <button
            type="button"
            onClick={() => setExpandedSection(null)}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-card)] text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)]"
            aria-label="Back"
          >
            <ArrowRight className="h-4 w-4 rotate-180" />
          </button>
          <h1 className="truncate text-lg font-bold">{expandedSection}</h1>
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-6">
          <div className={`grid ${getMobilePosterLayout(settings.posterSize).gridColsClass}`}>
            {items.map((item, idx) => (
              <MobilePosterCard
                key={`${item.url}-${idx}`}
                item={item}
                onSelect={openItem}
                showQuality={settings.showQualityBadges}
                showRatings={settings.showRatings}
                showYear={Boolean(settings.showPosterYear)}
                titleBelow={settings.posterTitleBelow ?? true}
                fluid
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Empty state (no providers installed yet)
  if (providers.length === 0 && sections.length === 0 && !unifiedMode) {
    const isBooting =
      runtimeBootState.phase === 'extracting' ||
      runtimeBootState.phase === 'starting' ||
      runtimeBootState.phase === 'loading_plugins';
    if (isBooting) {
      return (
        <div
          style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 12px)' }}
          className="h-full overflow-hidden bg-[var(--bg-stage)] px-3"
        >
          <div className="skeleton-shimmer h-[54vh] w-full rounded-2xl" />
          <div className="mt-5 grid grid-cols-3 gap-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="skeleton-shimmer aspect-[2/3] rounded-xl" />
            ))}
          </div>
        </div>
      );
    }
    return (
      <div
        style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 12px)' }}
        className="flex h-full flex-col items-center justify-center bg-[var(--bg-stage)] px-8 text-center text-[var(--text-primary)]"
      >
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-brand-soft)] text-[var(--accent-brand)]">
          <Puzzle className="h-7 w-7" />
        </div>
        <h1 className="text-xl font-bold">Welcome to OpenStream</h1>
        <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          Install an extension from the pre-loaded repository to start streaming movies and shows.
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('extensions')}
          className="mt-6 rounded-full bg-[var(--accent-brand)] px-6 py-2.5 text-sm font-bold text-[var(--accent-brand-fg,#14171C)]"
        >
          Install Extensions
        </button>
      </div>
    );
  }

  const tagline = heroMeta?.genres?.slice(0, 2).join(' • ') || (heroItem?.year ? `${heroItem.year}` : '');
  const heroReferer =
    heroItem?.posterHeaders?.Referer ?? heroItem?.posterHeaders?.referer ?? undefined;

  return (
    <div
      ref={scrollRef}
      onScroll={(e) => {
        const next = e.currentTarget.scrollTop > 18;
        if (next !== scrolledRef.current) {
          scrolledRef.current = next;
          setScrolled(next);
        }
      }}
      onTouchStart={handlePullTouchStart}
      onTouchMove={handlePullTouchMove}
      onTouchEnd={handlePullTouchEnd}
      onTouchCancel={handlePullTouchEnd}
      className="relative h-full w-full overflow-y-auto bg-[var(--bg-stage)] pb-28 text-[var(--text-primary)]"
    >
      {/* Subtle always-on top gradient scrim for legible status-bar icons at scrollTop 0 */}
      <div
        style={{ height: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
        className="pointer-events-none fixed inset-x-0 top-0 z-20 bg-gradient-to-b from-black/35 to-transparent"
      />
      {/* Scroll-aware progressive frosted Apple blur safe-area behind phone status bar */}
      <div
        style={{ height: 'calc(var(--cs-inset-top, 38px) + 24px)' }}
        className={`home-status-blur pointer-events-none fixed inset-x-0 top-0 z-30 transition-opacity duration-250 ${
          scrolled ? 'opacity-100' : 'opacity-0'
        }`}
      />
      {/* Pull-down-to-refresh floating indicator */}
      {(pullY > 6 || refreshing) && (
        <div
          style={{
            top: `calc(var(--cs-inset-top, 38px) + ${Math.max(8, pullY * 0.65)}px)`,
            opacity: refreshing ? 1 : Math.min(1, pullY / 56),
          }}
          className="pointer-events-none fixed left-1/2 z-40 flex h-10 w-10 -translate-x-1/2 items-center justify-center rounded-full bg-[var(--bg-card)] shadow-xl ring-1 ring-[var(--border-hairline)] transition-opacity"
        >
          <RefreshCw
            className={`h-4 w-4 text-[var(--accent-brand)] ${refreshing ? 'animate-spin' : ''}`}
            style={
              !refreshing ? { transform: `rotate(${Math.round(pullY * 4)}deg)` } : undefined
            }
          />
        </div>
      )}

      {/* Full-bleed auto-sliding vertical cinematic hero (NO top bar, NO search button!) */}
      <div
        onTouchStart={handleHeroTouchStart}
        onTouchEnd={handleHeroTouchEnd}
        className="keep-dark-overlay relative min-h-[54vh] w-full overflow-hidden bg-black"
      >
        {heroItem ? (
          <ProxiedImage
            key={`${heroItem.apiName}::${heroItem.url}`}
            src={heroItem.posterUrl}
            referer={heroReferer}
            alt={heroItem.name}
            className="absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-500"
          />
        ) : (
          <div className="skeleton-shimmer absolute inset-0" />
        )}

        {/* Smooth cinematic fade into active theme stage */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-transparent" />
        <div
          style={{
            background:
              'linear-gradient(to top, var(--bg-stage) 0%, rgba(0,0,0,0.68) 42%, transparent 100%)',
          }}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-56"
        />

        {/* Hero centered title logo + tagline + Save / Play / Info + carousel dots */}
        {heroItem && (
          <div className="relative z-10 flex min-h-[54vh] flex-col items-center justify-end px-6 pb-5 text-center">
            {heroMeta?.logoUrl && !logoFailed ? (
              <img
                src={heroMeta.logoUrl}
                alt={heroItem.name}
                onError={() => setLogoFailed(true)}
                className="mb-2 max-h-20 max-w-[72%] object-contain drop-shadow-[0_4px_18px_rgba(0,0,0,0.85)]"
              />
            ) : (
              <h1 className="mb-1.5 line-clamp-2 text-3xl font-extrabold tracking-tight text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.9)]">
                {heroItem.name}
              </h1>
            )}
            {tagline && (
              <p className="mb-4 text-xs font-medium text-white/85 drop-shadow">
                {tagline}
              </p>
            )}

            <div className="flex w-full max-w-[300px] items-center justify-between">
              <button
                type="button"
                onClick={() => void toggleLibraryBookmark(heroItem)}
                className="flex w-16 flex-col items-center gap-1 text-[11px] font-medium text-white/90"
              >
                {isHeroSaved ? (
                  <Check className="h-5 w-5 text-[var(--accent-brand)]" />
                ) : (
                  <Plus className="h-5 w-5" />
                )}
                <span>{isHeroSaved ? 'Saved' : 'Save'}</span>
              </button>

              <button
                type="button"
                disabled={heroBusy}
                onClick={() => void handleHeroPlay()}
                className="inline-flex h-11 min-w-[120px] items-center justify-center gap-2 rounded-lg bg-[var(--accent-brand)] px-5 text-sm font-bold text-[var(--accent-brand-fg,#14171C)] shadow-lg active:scale-95 transition-transform disabled:opacity-60"
              >
                {heroBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4 fill-[#14171C]" />
                )}
                <span>Play</span>
              </button>

              <button
                type="button"
                onClick={() => openItem(heroItem)}
                className="flex w-16 flex-col items-center gap-1 text-[11px] font-medium text-white/90"
              >
                <Info className="h-5 w-5" />
                <span>Info</span>
              </button>
            </div>

            {heroItems.length > 1 && (
              <div className="mt-4 flex items-center justify-center gap-1.5">
                {heroItems.map((it, idx) => (
                  <button
                    key={`${it.url}-${idx}`}
                    type="button"
                    aria-label={`Show slide ${idx + 1}`}
                    onClick={() => {
                      setHeroIndex(idx);
                      pauseHeroBriefly();
                    }}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === safeHeroIndex
                        ? 'w-5 bg-[var(--accent-brand)]'
                        : 'w-1.5 bg-white/40'
                    }`}
                  />
                ))}
                <button
                  type="button"
                  aria-label={heroPaused ? 'Resume slideshow' : 'Pause slideshow'}
                  onClick={() => setHeroPaused((p) => !p)}
                  className="ml-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-white/90 ring-1 ring-white/20 backdrop-blur-xs active:scale-90"
                >
                  {heroPaused ? (
                    <Play className="h-2.5 w-2.5 fill-current pl-0.5" />
                  ) : (
                    <Pause className="h-2.5 w-2.5 fill-current" />
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Continue Watching horizontal shelf with radial progress ring */}
      {watchHistory.length > 0 && (
        <section className="mt-2 px-3.5">
          <button
            type="button"
            onClick={() => setActiveTab('library')}
            className="mb-2.5 flex w-full items-center justify-between text-left"
          >
            <h2 className="text-[16px] font-bold tracking-tight text-[var(--text-primary)]">
              Continue Watching
            </h2>
            <ArrowRight className="h-4 w-4 text-[var(--text-secondary)]" />
          </button>
          <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
            {watchHistory.slice(0, 12).map((wp) => {
              const pct =
                wp.durationSecs > 0
                  ? Math.round((wp.positionSecs / wp.durationSecs) * 100)
                  : 0;
              const epTag =
                wp.season != null && wp.episode != null
                  ? `S${wp.season}:E${wp.episode}`
                  : null;
              return (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => openResumeModal(wp)}
                  className="flex w-[114px] shrink-0 flex-col text-left active:scale-[0.97] transition-transform"
                >
                  <div className="relative aspect-[2/3] w-full overflow-hidden rounded-xl bg-[var(--bg-card)]">
                    <ProxiedImage
                      src={wp.posterUrl}
                      alt={wp.title}
                      className="h-full w-full object-cover"
                    />
                    <div className="keep-dark-overlay absolute inset-0 flex items-center justify-center bg-black/25">
                      <RadialProgressPlay pct={pct} />
                    </div>
                    {epTag && (
                      <span className="keep-dark-overlay absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-white">
                        {epTag}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-[1.3] font-medium text-[var(--text-primary)]">
                    {wp.title}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Error banner */}
      {error && sections.length === 0 && (
        <div className="mx-3.5 mt-4 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-center">
          <p className="text-xs text-red-400">{error}</p>
          <button
            type="button"
            onClick={() => void loadFeed()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-brand)] px-4 py-1.5 text-xs font-bold text-[var(--accent-brand-fg,#14171C)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Loading skeleton when no cached sections exist */}
      {loading && sections.length === 0 && !error && (
        <div className="mt-4 space-y-5 px-3.5">
          {[0, 1].map((row) => (
            <div key={row}>
              <div className="skeleton-shimmer mb-2.5 h-5 w-28 rounded" />
              <div className="flex gap-2.5 overflow-hidden">
                {[0, 1, 2].map((c) => (
                  <div
                    key={c}
                    className="skeleton-shimmer aspect-[2/3] w-[114px] shrink-0 rounded-xl"
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Horizontal poster shelves */}
      <div className="mt-5 space-y-5 px-3.5">
        {sections.map((sec) => {
          const items = applyFilter(sec.items, sec.name);
          if (items.length === 0) return null;
          return (
            <section key={sec.name}>
              <button
                type="button"
                onClick={() => setExpandedSection(sec.name)}
                className="mb-2.5 flex w-full items-center justify-between text-left"
              >
                <h2 className="text-[16px] font-bold tracking-tight text-[var(--text-primary)]">
                  {sec.name}
                </h2>
                <ArrowRight className="h-4 w-4 text-[var(--text-secondary)]" />
              </button>
              <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
                {items.slice(0, 20).map((item, idx) => (
                  <MobilePosterCard
                    key={`${item.url}-${idx}`}
                    item={item}
                    onSelect={openItem}
                    showQuality={settings.showQualityBadges}
                    showRatings={settings.showRatings}
                    showYear={Boolean(settings.showPosterYear)}
                    titleBelow={settings.posterTitleBelow ?? true}
                    widthClass={getMobilePosterLayout(settings.posterSize).cardWidthClass}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* Floating bottom-right Provider / Filter FAB */}
      <button
        type="button"
        aria-label="Switch provider or filter"
        onClick={() => setFabSheetOpen(true)}
        className="liquid-glass-pill fixed right-4 bottom-[calc(92px+var(--cs-inset-bottom,18px))] z-30 flex h-13 w-13 items-center justify-center rounded-full text-[var(--text-primary)]"
      >
        <ListFilter className="h-5 w-5" />
        {activeFilterCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent-brand)] px-1 text-[10px] font-bold text-[var(--accent-brand-fg,#14171C)]">
            {activeFilterCount}
          </span>
        )}
      </button>

      {/* Provider / Discovery bottom sheet */}
      {fabSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70 backdrop-blur-xs"
          onClick={() => setFabSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet max-h-[75vh] w-full overflow-y-auto rounded-t-3xl px-4 pt-4 pb-8 text-[var(--text-primary)]"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold">Source &amp; Discovery</h3>
              <button
                type="button"
                onClick={() => setFabSheetOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quick actions */}
            <div className={`mb-4 grid gap-2 ${(settings.showRandomButton ?? true) ? 'grid-cols-3' : 'grid-cols-2'}`}>
              <button
                type="button"
                onClick={() => {
                  setFabSheetOpen(false);
                  setFilterOpen(true);
                }}
                className="flex flex-col items-center gap-1.5 rounded-2xl bg-[var(--bg-control)] py-3 text-[11px] font-semibold"
              >
                <SlidersHorizontal className="h-4 w-4 text-[var(--accent-brand)]" />
                <span>Filter</span>
              </button>
              {(settings.showRandomButton ?? true) && (
                <button
                  type="button"
                  onClick={() => {
                    setFabSheetOpen(false);
                    setSurpriseMeOpen(true);
                  }}
                  className="flex flex-col items-center gap-1.5 rounded-2xl bg-[var(--bg-control)] py-3 text-[11px] font-semibold"
                >
                  <Dices className="h-4 w-4 text-[var(--accent-brand)]" />
                  <span>Surprise</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setFabSheetOpen(false);
                  void updateSettings({
                    ...settings,
                    unifiedHomeEnabled: !unifiedMode,
                  });
                }}
                className={`flex flex-col items-center gap-1.5 rounded-2xl py-3 text-[11px] font-semibold ${
                  unifiedMode
                    ? 'bg-[var(--accent-brand)] text-[#14171C]'
                    : 'bg-[var(--bg-control)]'
                }`}
              >
                <Globe className="h-4 w-4" />
                <span>{unifiedMode ? 'Unified On' : 'Unified'}</span>
              </button>
            </div>

            {/* Installed providers list */}
            <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Providers
            </p>
            <div className="space-y-1">
              {providers.map((p) => {
                const selected = !unifiedMode && p.name === activeProvider;
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => {
                      setFabSheetOpen(false);
                      if (unifiedMode) {
                        void updateSettings({ ...settings, unifiedHomeEnabled: false });
                      }
                      setActiveProvider(p.name);
                    }}
                    className={`flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left text-sm ${
                      selected
                        ? 'bg-[var(--accent-brand-soft)] font-semibold text-[var(--accent-brand)]'
                        : 'bg-[var(--bg-card)] text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="truncate">{p.name}</span>
                    {selected && <Check className="h-4 w-4 shrink-0" />}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setFabSheetOpen(false);
                void loadFeed();
              }}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--bg-control)] py-3 text-xs font-semibold text-[var(--text-primary)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Home Feed
            </button>
          </div>
        </div>
      )}

      <HomeFilterModal
        open={filterOpen}
        value={homeFilter}
        onChange={setHomeFilter}
        onClose={() => setFilterOpen(false)}
      />
    </div>
  );
}
