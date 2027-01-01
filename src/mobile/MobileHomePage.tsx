import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Check,
  CheckCircle2,
  Dices,
  Globe,
  Info,
  ListFilter,
  Loader2,
  MoreVertical,
  Play,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { listen } from '@tauri-apps/api/event';
import * as api from '../api/tauri';
import { ScallopedBadge } from '../components/ExpressivePrimitives';
import {
  countActiveHomeFilters,
  DEFAULT_HOME_FILTER,
  HomeFilterModal,
  type HomeFilterState,
} from '../components/HomeFilterModal';
import { MascotAvatar } from '../components/MascotAvatar';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import type {
  EnrichedMediaMetadata,
  HomePageSection,
  SearchItem,
  WatchProgress,
} from '../types/cloudstream';
import { extractArtworkPalette, getLikedTitles, type ArtworkPalette } from '../utils/artworkColor';
import { useChromeAutoHide } from '../utils/chromeScroll';
import { extractErrorMessage } from '../utils/format';
import { resolveQualityBadge } from '../utils/qualityBadge';
import { extractItemYear, getMobilePosterLayout } from '../utils/streamHelpers';
import { computeMatchPercent } from '../utils/watchStats';

interface HomeSectionFoundEvent {
  requestId: string;
  apiName: string;
  sections: HomePageSection[];
}

const HOME_CACHE_PREFIX = 'cs_home_cache_v2:';
const HOME_CACHE_FRESH_MS = 90_000;

function readCachedFeedEntry(provider: string): { ts: number; sections: HomePageSection[] } | null {
  if (!provider) return null;
  try {
    const raw = localStorage.getItem(`${HOME_CACHE_PREFIX}${provider}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { ts?: number; sections?: HomePageSection[] };
    const sections = Array.isArray(parsed.sections) ? parsed.sections : [];
    if (sections.length === 0) return null;
    return { ts: typeof parsed.ts === 'number' ? parsed.ts : 0, sections };
  } catch {
    return null;
  }
}

function readCachedFeed(provider: string): HomePageSection[] {
  return readCachedFeedEntry(provider)?.sections ?? [];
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
  if (n.includes('trending') || n.includes('popular')) return 0;
  if (n === 'latest' || n.includes('latest')) return 1;
  if (n.includes('recent') || n.includes('new release')) return 2;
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
  widthClass = 'w-[122px] shrink-0',
  fluid = false,
  matchBadge,
  reasonSub,
}: {
  item: SearchItem;
  onSelect: (it: SearchItem) => void;
  showQuality: boolean;
  showRatings?: boolean;
  showYear?: boolean;
  titleBelow?: boolean;
  widthClass?: string;
  fluid?: boolean;
  matchBadge?: number | null;
  reasonSub?: string | null;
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
      className={`group flex flex-col text-left transition-transform active:scale-[0.97] ${
        fluid ? 'w-full min-w-0' : widthClass
      }`}
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden rounded-[20px] bg-black/40 shadow-md ring-1 ring-white/10">
        <ProxiedImage
          src={item.posterUrl}
          referer={referer}
          alt={item.name}
          className="h-full w-full object-cover"
        />
        {matchBadge != null ? (
          <span className="keep-dark-overlay absolute top-2 left-2 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-extrabold text-[#1a1820] shadow">
            {matchBadge}% match
          </span>
        ) : badge ? (
          <span className="keep-dark-overlay absolute top-2 left-2 rounded-lg bg-black/80 px-1.5 py-0.5 text-[10px] font-bold tracking-tight text-white backdrop-blur-xs">
            {badge.label}
          </span>
        ) : null}
        {yearLabel && (
          <span className="keep-dark-overlay absolute top-2 right-2 rounded-lg bg-black/75 px-1.5 py-0.5 text-[9.5px] font-semibold text-white/95 backdrop-blur-xs">
            {yearLabel}
          </span>
        )}
        {ratingLabel && titleBelow && matchBadge == null && (
          <span className="keep-dark-overlay absolute right-2 bottom-2 rounded-lg bg-black/80 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-300 backdrop-blur-xs">
            ★ {ratingLabel}
          </span>
        )}
        {!titleBelow && (
          <div className="keep-dark-overlay absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2.5 pt-6 pb-2">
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
        <>
          <p className="mt-1.5 line-clamp-2 text-[12px] leading-[1.28] font-bold text-white/95">
            {item.name}
          </p>
          {reasonSub && (
            <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-tight text-white/60">
              {reasonSub}
            </p>
          )}
        </>
      )}
    </button>
  );
}

export function MobileHomePage({ isActive = true }: { isActive?: boolean }) {
  const {
    providers,
    pluginStatuses,
    activeProvider,
    setActiveProvider,
    settings,
    updateSettings,
    watchHistory,
    refreshWatchHistory,
    library,
    refreshLibrary,
    openMediaDetails,
    openResumeModal,
    openUnifiedItem,
    setActiveTab,
    setSurpriseMeOpen,
    setShortOnTimeOpen,
    setProfileModalOpen,
    activeProfile,
    isKidsMode,
    mobileChromeHidden,
    setMobileChromeHidden,
    notify,
  } = useApp();
  const { handleScrollTop: handleChromeScrollTop } = useChromeAutoHide();

  // Auto-use Unified Cinemeta catalog whenever Server Mode is on, Unified is enabled, or zero .cs3 providers exist
  const isServerMode = settings.contentMode === 'servers';
  const effectiveUnified = isServerMode || Boolean(settings.unifiedHomeEnabled) || providers.length === 0;
  const [sections, setSections] = useState<HomePageSection[]>(() =>
    readCachedFeed(effectiveUnified ? '__unified__' : activeProvider),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [heroBusy, setHeroBusy] = useState(false);
  const [heroMeta, setHeroMeta] = useState<EnrichedMediaMetadata | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [heroPalette, setHeroPalette] = useState<ArtworkPalette | null>(null);
  const [continuePalette, setContinuePalette] = useState<ArtworkPalette | null>(null);
  const [expandedSection, setExpandedSection] = useState<string | null>(null);
  const [fabSheetOpen, setFabSheetOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [continueMenuTarget, setContinueMenuTarget] = useState<WatchProgress | null>(null);
  const [continueMenuBusy, setContinueMenuBusy] = useState(false);
  const [homeFilter, setHomeFilter] = useState<HomeFilterState>(DEFAULT_HOME_FILTER);
  const [heroIndex, setHeroIndex] = useState(0);
  const [continueIdx, setContinueIdx] = useState(0);
  const [continueDragX, setContinueDragX] = useState(0);
  const continueTouchRef = useRef<{ x: number; y: number } | null>(null);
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

  useEffect(() => {
    if (fabSheetOpen || filterOpen || continueMenuTarget) {
      setMobileChromeHidden(true);
      return () => setMobileChromeHidden(false);
    }
  }, [continueMenuTarget, fabSheetOpen, filterOpen, setMobileChromeHidden]);

  useEffect(() => {
    const win = window as unknown as {
      __csMobileSubBackMap?: Record<string, (() => boolean) | undefined>;
    };
    if (!win.__csMobileSubBackMap) win.__csMobileSubBackMap = {};
    win.__csMobileSubBackMap.home = () => {
      if (continueMenuTarget) {
        setContinueMenuTarget(null);
        return true;
      }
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
  }, [continueMenuTarget, expandedSection, fabSheetOpen, filterOpen]);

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
    if (effectiveUnified) {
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
  }, [activeProvider, effectiveUnified, isKidsMode]);

  useEffect(() => {
    const key = effectiveUnified ? '__unified__' : activeProvider;
    const entry = readCachedFeedEntry(key);
    if (entry && entry.sections.length > 0) {
      setSections(entry.sections);
      if (Date.now() - entry.ts < HOME_CACHE_FRESH_MS) {
        return;
      }
    }
    void loadFeed();
  }, [activeProvider, effectiveUnified, loadFeed]);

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
  const continueDeck = watchHistory.slice(0, 6);
  const safeContinueIdx = continueDeck.length > 0 ? continueIdx % continueDeck.length : 0;
  const topResume = continueDeck[safeContinueIdx] ?? null;
  const hiddenRows = useMemo(
    () => new Set(settings.hiddenHomeRows ?? []),
    [settings.hiddenHomeRows],
  );

  // Dynamic artwork palette for Hero
  useEffect(() => {
    if (!heroItem?.posterUrl || !(settings.dynamicArtworkColor ?? true)) {
      setHeroPalette(null);
      return;
    }
    let cancelled = false;
    extractArtworkPalette(heroItem.posterUrl)
      .then((p) => {
        if (!cancelled) setHeroPalette(p);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [heroItem?.posterUrl, settings.dynamicArtworkColor]);

  // Dynamic artwork palette for top Continue Watching card
  useEffect(() => {
    if (!topResume?.posterUrl || !(settings.dynamicArtworkColor ?? true)) {
      setContinuePalette(null);
      return;
    }
    let cancelled = false;
    extractArtworkPalette(topResume.posterUrl)
      .then((p) => {
        if (!cancelled) setContinuePalette(p);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [topResume?.posterUrl, settings.dynamicArtworkColor]);

  useEffect(() => {
    if (heroIndex >= heroItems.length && heroItems.length > 0) setHeroIndex(0);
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
      if (heroResumeTimerRef.current !== null) window.clearTimeout(heroResumeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!heroItem) {
      setHeroMeta(null);
      return;
    }
    const cacheKey = `${heroItem.apiName}::${heroItem.url}`;
    setLogoFailed(false);
    setHeroMeta(heroMetaCacheRef.current.get(cacheKey) ?? null);
    if (heroMetaCacheRef.current.has(cacheKey)) return;
    let cancelled = false;
    const imdbId = heroItem.url.startsWith('cinemeta:') ? heroItem.url.split(':')[2] : undefined;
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
    if (heroResumeTimerRef.current !== null) window.clearTimeout(heroResumeTimerRef.current);
    heroResumeTimerRef.current = window.setTimeout(() => {
      heroResumeTimerRef.current = null;
      setHeroPaused(false);
    }, 3500);
  }, []);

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

  // Curated "You might love these" & "Top 10 this week" derived from current sections
  const { loveItems, top10Items } = useMemo(() => {
    const all: SearchItem[] = [];
    const seen = new Set<string>();
    for (const sec of sections) {
      for (const it of sec.items) {
        if (!it.posterUrl || seen.has(it.url)) continue;
        seen.add(it.url);
        all.push(it);
      }
    }
    return {
      loveItems: all.slice(4, 16),
      top10Items: all.slice(0, 10),
    };
  }, [sections]);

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
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-card)] text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)]"
            aria-label="Back"
          >
            <ArrowRight className="h-4 w-4 rotate-180" />
          </button>
          <h1 className="truncate text-lg font-extrabold">{expandedSection}</h1>
        </div>
        <div className="flex-1 overflow-y-auto px-3.5 pb-28">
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

  const stageBg = heroPalette?.bg ?? 'var(--bg-stage)';
  const heroAccent = heroPalette?.accent ?? 'var(--accent-brand)';
  const heroAccentFg = heroPalette?.accentFg ?? 'var(--accent-brand-fg,#14171C)';
  const heroMetaParts = [
    heroItem?.tvType === 'TvSeries' ? 'Series' : heroItem?.tvType || 'Movie',
    ...(heroMeta?.genres?.slice(0, 2) ?? []),
    heroItem?.year ? String(heroItem.year) : null,
  ].filter(Boolean);
  const heroReferer =
    heroItem?.posterHeaders?.Referer ?? heroItem?.posterHeaders?.referer ?? undefined;

  const isResumingHero = Boolean(
    heroItem &&
      watchHistory.some(
        (wp) => wp.title.toLowerCase() === heroItem.name.toLowerCase(),
      ),
  );

  return (
    <div
      ref={scrollRef}
      style={{ backgroundColor: heroPalette ? stageBg : undefined }}
      onScroll={(e) => {
        const st = e.currentTarget.scrollTop;
        handleChromeScrollTop(st);
        const next = st > 22;
        if (next !== scrolledRef.current) {
          scrolledRef.current = next;
          setScrolled(next);
        }
      }}
      onTouchStart={(e) => {
        if (refreshing || e.touches.length !== 1) return;
        const el = scrollRef.current;
        if (!el || el.scrollTop > 2) return;
        pullTouchRef.current = {
          startY: e.touches[0].clientY,
          startX: e.touches[0].clientX,
          tracking: true,
        };
      }}
      onTouchMove={(e) => {
        const st = pullTouchRef.current;
        if (!st || !st.tracking || refreshing || e.touches.length !== 1) return;
        const el = scrollRef.current;
        if (!el || el.scrollTop > 2) {
          pullTouchRef.current = null;
          setPullY(0);
          return;
        }
        const dy = e.touches[0].clientY - st.startY;
        const dx = e.touches[0].clientX - st.startX;
        if (dy > 8 && dy > Math.abs(dx) * 1.1) setPullY(Math.min(96, dy * 0.45));
        else if (dy <= 0) setPullY(0);
      }}
      onTouchEnd={() => {
        const st = pullTouchRef.current;
        pullTouchRef.current = null;
        if (!st || refreshing) {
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
      }}
      className="cs-artwork-bg relative h-full w-full overflow-y-auto bg-[var(--bg-stage)] pb-32 text-white"
    >
      {/* Floating Top Header: Clean Brand + Settings + Mascot Profile (no Source pill) */}
      <header
        style={{
          paddingTop: 'calc(var(--cs-inset-top, 38px) + 8px)',
          backgroundColor: scrolled
            ? heroPalette
              ? `rgba(${heroPalette.bgRgb}, 0.86)`
              : 'rgba(18, 22, 30, 0.86)'
            : 'transparent',
        }}
        className={`fixed inset-x-0 top-0 z-30 flex items-center justify-between px-4 pb-2.5 transition-all duration-200 ${
          scrolled ? 'backdrop-blur-xl shadow-sm' : ''
        }`}
      >
        <span className="font-display text-[25px] font-black tracking-tight text-white drop-shadow">
          OpenStream
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            aria-label="Settings"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md active:scale-92"
          >
            <Settings className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            aria-label="Switch profile"
            className="flex h-10 w-10 items-center justify-center rounded-full active:scale-92"
          >
            <MascotAvatar
              avatarEmoji={activeProfile?.avatarEmoji}
              seed={activeProfile?.id}
              size={38}
              className="drop-shadow-md"
            />
          </button>
        </div>
      </header>

      {/* Pull-to-refresh badge */}
      {(pullY > 6 || refreshing) && (
        <div
          style={{
            top: `calc(var(--cs-inset-top, 38px) + ${Math.max(44, pullY * 0.7 + 34)}px)`,
            opacity: refreshing ? 1 : Math.min(1, pullY / 56),
          }}
          className="pointer-events-none fixed left-1/2 z-40 flex h-10 w-10 -translate-x-1/2 items-center justify-center rounded-full bg-black/75 shadow-xl backdrop-blur-md"
        >
          <RefreshCw
            className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
            style={{ color: heroAccent }}
          />
        </div>
      )}

      {/* Full-bleed Expressive Hero */}
      <div
        onTouchStart={(e) => {
          if (e.touches.length !== 1) return;
          heroTouchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
          setHeroPaused(true);
        }}
        onTouchEnd={(e) => {
          const start = heroTouchRef.current;
          heroTouchRef.current = null;
          if (start && heroItems.length > 1 && e.changedTouches.length > 0) {
            const dx = e.changedTouches[0].clientX - start.x;
            const dy = e.changedTouches[0].clientY - start.y;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
              setHeroIndex((prev) =>
                dx < 0 ? (prev + 1) % heroItems.length : (prev - 1 + heroItems.length) % heroItems.length,
              );
            }
          }
          pauseHeroBriefly();
        }}
        className="keep-dark-overlay relative min-h-[66vh] max-h-[640px] w-full overflow-hidden"
      >
        {heroItem ? (
          <div className="cs-tilt-bg absolute inset-0">
            <ProxiedImage
              key={`${heroItem.apiName}::${heroItem.url}`}
              src={heroItem.posterUrl}
              referer={heroReferer}
              alt={heroItem.name}
              className="h-full w-full object-cover object-top transition-opacity duration-500"
            />
          </div>
        ) : (
          <div className="skeleton-shimmer absolute inset-0" />
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/60 to-transparent" />
        <div
          style={{
            background: heroPalette
              ? `linear-gradient(to top, ${heroPalette.bg} 2%, rgba(${heroPalette.bgRgb}, 0.72) 40%, transparent 100%)`
              : 'linear-gradient(to top, var(--bg-stage) 2%, rgba(0,0,0,0.68) 40%, transparent 100%)',
          }}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-72"
        />

        {heroItem && (
          <div className="cs-tilt-fg relative z-10 flex min-h-[66vh] max-h-[640px] flex-col items-center justify-end px-5 pb-5 text-center">
            {heroMeta?.logoUrl && !logoFailed ? (
              <img
                src={heroMeta.logoUrl}
                alt={heroItem.name}
                onError={() => setLogoFailed(true)}
                className="mb-2.5 max-h-24 max-w-[78%] object-contain drop-shadow-[0_6px_22px_rgba(0,0,0,0.85)]"
              />
            ) : (
              <h1 className="mb-2 line-clamp-2 text-[34px] font-black leading-[1.06] tracking-tight text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.9)]">
                {heroItem.name}
              </h1>
            )}
            {heroMetaParts.length > 0 && (
              <p className="mb-4 text-[12.5px] font-semibold text-white/85 drop-shadow">
                {heroMetaParts.join(' · ')}
              </p>
            )}

            {/* Expressive Pastel Primary Pill + Tonal About Pill */}
            <div className="flex w-full max-w-[330px] items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={heroBusy}
                onClick={() => void handleHeroPlay()}
                style={{ backgroundColor: heroAccent, color: heroAccentFg }}
                className="inline-flex flex-[1.45] items-center justify-center gap-2 rounded-full py-3.5 text-[14px] font-extrabold shadow-xl transition-transform active:scale-96 disabled:opacity-60"
              >
                {heroBusy ? (
                  <Loader2 className="h-4.5 w-4.5 animate-spin" />
                ) : (
                  <Play className="h-4.5 w-4.5 fill-current" />
                )}
                <span>{isResumingHero ? 'Keep watching' : 'Watch now'}</span>
              </button>
              <button
                type="button"
                onClick={() => openItem(heroItem)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white/15 py-3.5 text-[14px] font-bold text-white backdrop-blur-md transition-transform active:scale-96"
              >
                <Info className="h-4.5 w-4.5" />
                <span>About</span>
              </button>
            </div>

            {heroItems.length > 1 && (
              <div className="mt-4 flex items-center justify-center gap-1.5">
                {heroItems.map((it, idx) => (
                  <button
                    key={`${it.url}-${idx}`}
                    type="button"
                    aria-label={`Slide ${idx + 1}`}
                    onClick={() => {
                      setHeroIndex(idx);
                      pauseHeroBriefly();
                    }}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      idx === safeHeroIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/35'
                    }`}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Zero-plugins gentle tip pill */}
      {providers.length === 0 && (
        <div className="mx-4 mt-1 mb-3 flex items-center justify-between gap-3 rounded-2xl bg-white/10 px-4 py-2.5 backdrop-blur-md">
          <p className="text-[11.5px] font-medium text-white/90">
            Browsing Discover catalog. Add a source to play any title.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('extensions')}
            style={{ backgroundColor: heroAccent, color: heroAccentFg }}
            className="shrink-0 rounded-full px-3 py-1 text-[11px] font-extrabold"
          >
            Sources
          </button>
        </div>
      )}

      {/* Pick up where you left off (Centered 3-Card Left + Right Peek Deck) */}
      {!hiddenRows.has('continue') && continueDeck.length > 0 && (() => {
        const deck = continueDeck;
        const safeIdx = safeContinueIdx;
        const activeWp = deck[safeIdx];
        const showLeftPeek = deck.length >= 3 || (deck.length === 2 && safeIdx > 0);
        const showRightPeek = deck.length >= 3 || (deck.length === 2 && safeIdx < deck.length - 1);
        const prevWp = showLeftPeek ? deck[(safeIdx - 1 + deck.length) % deck.length] : null;
        const nextWp = showRightPeek ? deck[(safeIdx + 1) % deck.length] : null;
        const pct =
          activeWp.durationSecs > 0
            ? Math.min(100, Math.round((activeWp.positionSecs / activeWp.durationSecs) * 100))
            : 0;
        const remMins =
          activeWp.durationSecs > activeWp.positionSecs
            ? Math.max(1, Math.ceil((activeWp.durationSecs - activeWp.positionSecs) / 60))
            : null;
        const epLine = [
          activeWp.season != null ? `Season ${activeWp.season}` : null,
          activeWp.episode != null ? `episode ${activeWp.episode}` : null,
          remMins != null ? `${remMins} min left` : null,
        ]
          .filter(Boolean)
          .join(' · ');
        const cardBg = continuePalette?.surface ?? '#54351c';
        const badgeColor = continuePalette?.accent ?? '#ffc999';
        const badgeFg = continuePalette?.accentFg ?? '#3b1e08';
        return (
          <section className="mt-2 overflow-hidden">
            <h2 className="font-display mb-3 px-4 text-[23px] font-black tracking-tight text-white">
              Pick up where you left off
            </h2>
            <div
              onTouchStart={(e) => {
                if (e.touches.length !== 1) return;
                continueTouchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                setContinueDragX(0);
              }}
              onTouchMove={(e) => {
                const start = continueTouchRef.current;
                if (!start || deck.length <= 1 || e.touches.length !== 1) return;
                const dx = e.touches[0].clientX - start.x;
                const dy = e.touches[0].clientY - start.y;
                if (Math.abs(dx) > Math.abs(dy)) {
                  setContinueDragX(Math.max(-96, Math.min(96, dx * 0.55)));
                }
              }}
              onTouchEnd={(e) => {
                const start = continueTouchRef.current;
                continueTouchRef.current = null;
                setContinueDragX(0);
                if (!start || deck.length <= 1 || e.changedTouches.length === 0) return;
                const dx = e.changedTouches[0].clientX - start.x;
                const dy = e.changedTouches[0].clientY - start.y;
                if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
                  setContinueIdx((prev) =>
                    dx < 0 ? (prev + 1) % deck.length : (prev - 1 + deck.length) % deck.length,
                  );
                }
              }}
              className="relative flex items-center justify-center py-1"
            >
              {/* Left Peek Card */}
              {prevWp && (
                <button
                  type="button"
                  aria-label={`Previous: ${prevWp.title}`}
                  onClick={() => setContinueIdx((prev) => (prev - 1 + deck.length) % deck.length)}
                  style={{
                    transform: `translate3d(calc(-94% + ${continueDragX * 0.45}px), 0, 0) scale(0.9)`,
                  }}
                  className="absolute inset-y-3 left-1/2 z-0 w-[82%] -translate-x-1/2 overflow-hidden rounded-[28px] bg-[#2a313c] opacity-72 shadow-xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                >
                  <ProxiedImage src={prevWp.posterUrl} alt="" className="h-full w-full object-cover opacity-80" />
                  <div className="pointer-events-none absolute inset-0 bg-black/25" />
                </button>
              )}

              {/* Right Peek Card */}
              {nextWp && (
                <button
                  type="button"
                  aria-label={`Next: ${nextWp.title}`}
                  onClick={() => setContinueIdx((prev) => (prev + 1) % deck.length)}
                  style={{
                    transform: `translate3d(calc(94% + ${continueDragX * 0.45}px), 0, 0) scale(0.9)`,
                  }}
                  className="absolute inset-y-3 left-1/2 z-0 w-[82%] -translate-x-1/2 overflow-hidden rounded-[28px] bg-[#313b34] opacity-72 shadow-xl transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                >
                  <ProxiedImage src={nextWp.posterUrl} alt="" className="h-full w-full object-cover opacity-80" />
                  <div className="pointer-events-none absolute inset-0 bg-black/25" />
                </button>
              )}

              {/* Active Center Card */}
              <div
                style={{
                  backgroundColor: cardBg,
                  transform: `translate3d(${continueDragX}px, 0, 0)`,
                }}
                className="relative z-10 w-[82%] overflow-hidden rounded-[30px] shadow-2xl transition-[background-color,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              >
                <button
                  type="button"
                  onClick={() => openResumeModal(activeWp)}
                  className="relative block aspect-[16/10] w-full overflow-hidden text-left"
                >
                  <ProxiedImage
                    src={activeWp.posterUrl}
                    alt={activeWp.title}
                    className="h-full w-full object-cover"
                  />
                  <div
                    style={{
                      background: `linear-gradient(to top, ${cardBg} 0%, transparent 65%)`,
                    }}
                    className="absolute inset-0"
                  />
                  {pct >= 70 && (
                    <span className="keep-dark-overlay absolute top-3 left-3 rounded-full bg-[#4a4208]/90 px-3 py-1 text-[11px] font-bold text-[#ffed85] backdrop-blur-sm">
                      🏁 one more and you&apos;re caught up
                    </span>
                  )}
                  <div className="absolute inset-0 flex items-center justify-center">
                    <ScallopedBadge bg={badgeColor} color={badgeFg} size={62}>
                      <Play className="h-6.5 w-6.5 fill-current pl-0.5" />
                    </ScallopedBadge>
                  </div>
                </button>
                <div className="flex items-end justify-between gap-2 px-4 pt-1 pb-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="font-display truncate text-[19px] font-black leading-tight text-white">
                      {activeWp.title}
                    </p>
                    <p className="mt-0.5 truncate text-[12px] font-medium text-white/80">
                      {epLine || activeWp.episodeName || 'Resume watching'}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="More options"
                    onClick={() => setContinueMenuTarget(activeWp)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/85 active:bg-white/15"
                  >
                    <MoreVertical className="h-5 w-5" />
                  </button>
                </div>
                <div className="flex items-center gap-1.5 px-4 pb-4">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/18">
                    <div
                      style={{ width: `${Math.max(4, pct)}%`, backgroundColor: badgeColor }}
                      className="h-full rounded-full"
                    />
                  </div>
                  <span style={{ backgroundColor: badgeColor }} className="h-1 w-1 rounded-full" />
                </div>
              </div>
            </div>
            {deck.length > 1 && (
              <div className="mt-2.5 flex items-center justify-center gap-1.5">
                {deck.map((it, idx) => (
                  <button
                    key={`${it.id}-${idx}`}
                    type="button"
                    aria-label={`Continue watching item ${idx + 1}`}
                    onClick={() => setContinueIdx(idx)}
                    className={`h-1.5 rounded-full transition-all duration-200 ${
                      idx === safeIdx ? 'w-5 bg-white/90' : 'w-1.5 bg-white/25'
                    }`}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })()}

      {/* Expressive Discovery Cards: "can't decide?" & "short on time?" */}
      {!hiddenRows.has('discovery') && (
        <section className="mt-5 space-y-2.5 px-4">
        {(settings.showRandomButton ?? true) && (
          <button
            type="button"
            onClick={() => setSurpriseMeOpen(true)}
            className="flex w-full items-center gap-4 rounded-[28px] bg-[#5a3d5a] px-4 py-4 text-left shadow-lg transition-transform active:scale-[0.98]"
          >
            <ScallopedBadge bg="#f3d1f4" color="#3c1f3c" size={56}>
              <Dices className="h-6 w-6" />
            </ScallopedBadge>
            <div className="min-w-0 flex-1">
              <p className="text-[20px] font-black leading-tight text-white">
                can&apos;t decide?
              </p>
              <p className="mt-0.5 text-[12.5px] font-medium text-white/80">
                we&apos;ll pick, you get the snacks
              </p>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => setShortOnTimeOpen(true)}
          className="flex w-full items-center gap-4 rounded-[28px] bg-[#434c5e] px-4 py-4 text-left shadow-lg transition-transform active:scale-[0.98]"
        >
          <ScallopedBadge bg="#d8e2f8" color="#1e283b" size={56}>
            <Timer className="h-6 w-6" />
          </ScallopedBadge>
          <div className="min-w-0 flex-1">
            <p className="text-[20px] font-black leading-tight text-white">
              short on time?
            </p>
            <p className="mt-0.5 text-[12.5px] font-medium text-white/80">
              tell us how long you&apos;ve got, we&apos;ll find something that fits
            </p>
          </div>
        </button>
        </section>
      )}

      {/* "You might love these" with Match % pills (likes-aware) */}
      {!hiddenRows.has('love') && loveItems.length > 0 && (() => {
        const likedList = Object.values(getLikedTitles()).filter((l) => l.value === 'up');
        const likedReason = likedList[0]?.name ? `Because you liked ${likedList[0].name}` : null;
        return (
          <section className="mt-7 px-4">
            <h2 className="font-display mb-3 text-[22px] font-black tracking-tight text-white">
              You might love these
            </h2>
            <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
              {loveItems.map((item) => {
                const { pct, reason } = computeMatchPercent(item, watchHistory, library);
                return (
                  <MobilePosterCard
                    key={`love-${item.url}`}
                    item={item}
                    onSelect={openItem}
                    showQuality={false}
                    showRatings={false}
                    matchBadge={pct}
                    reasonSub={likedReason || reason}
                    widthClass="w-[132px] shrink-0"
                  />
                );
              })}
            </div>
          </section>
        );
      })()}

      {/* "Top 10 this week" with authentic Shrikhand numerals */}
      {!hiddenRows.has('top10') && top10Items.length > 0 && (
        <section className="mt-7 px-4">
          <h2 className="font-display mb-3 text-[22px] font-black tracking-tight text-white">
            Top 10 this week
          </h2>
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-2">
            {top10Items.map((item, idx) => (
              <button
                key={`top10-${item.url}`}
                type="button"
                onClick={() => openItem(item)}
                className="relative flex w-[148px] shrink-0 items-end text-left active:scale-[0.97]"
              >
                <span
                  aria-hidden="true"
                  style={{ color: heroAccent }}
                  className="cs-top10-num relative z-10 -mr-5 mb-0.5 text-[78px]"
                >
                  {idx + 1}
                </span>
                <div className="relative aspect-[2/3] w-[112px] overflow-hidden rounded-[20px] bg-black/40 shadow-xl ring-1 ring-white/10">
                  <ProxiedImage
                    src={item.posterUrl}
                    alt={item.name}
                    className="h-full w-full object-cover"
                  />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Error banner */}
      {error && sections.length === 0 && (
        <div className="mx-4 mt-5 rounded-3xl border border-red-400/30 bg-red-500/10 p-4 text-center">
          <p className="text-xs text-red-300">{error}</p>
          <button
            type="button"
            onClick={() => void loadFeed()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-black"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Loading skeletons */}
      {loading && sections.length === 0 && !error && (
        <div className="mt-5 space-y-5 px-4">
          {[0, 1].map((row) => (
            <div key={row}>
              <div className="skeleton-shimmer mb-3 h-5 w-32 rounded" />
              <div className="flex gap-3 overflow-hidden">
                {[0, 1, 2].map((c) => (
                  <div
                    key={c}
                    className="skeleton-shimmer aspect-[2/3] w-[122px] shrink-0 rounded-[20px]"
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Standard Provider / Unified Catalog Shelves */}
      <div className="mt-7 space-y-6 px-4">
        {sections.map((sec) => {
          const items = applyFilter(sec.items, sec.name);
          if (items.length === 0) return null;
          return (
            <section key={sec.name}>
              <button
                type="button"
                onClick={() => setExpandedSection(sec.name)}
                className="mb-3 flex w-full items-center justify-between text-left"
              >
                <h2 className="text-[20px] font-black tracking-tight text-white">
                  {sec.name}
                </h2>
                <ArrowRight className="h-4.5 w-4.5 text-white/60" />
              </button>
              <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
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

      {/* Floating Source & Discovery Button (auto-hides on scroll with dock) */}
      <button
        type="button"
        aria-label="Filter and switch source"
        onClick={() => setFabSheetOpen(true)}
        className={`liquid-glass-pill fixed right-4 bottom-[calc(92px+var(--cs-inset-bottom,18px))] z-30 flex h-12 w-12 items-center justify-center rounded-full text-white transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          mobileChromeHidden ? 'pointer-events-none translate-y-24 opacity-0' : 'translate-y-0 opacity-100'
        }`}
      >
        <ListFilter className="h-5 w-5" />
        {activeFilterCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent-brand)] px-1 text-[10px] font-bold text-[#14171C]">
            {activeFilterCount}
          </span>
        )}
      </button>

      {/* Minimal Source & Discover Sheet */}
      {fabSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-xs"
          onClick={() => setFabSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 18px)' }}
            className="cs-sheet-up max-h-[78vh] w-full overflow-y-auto rounded-t-[32px] border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-5 pt-2.5 text-[var(--text-primary)] shadow-2xl"
          >
            {/* Drag handle */}
            <div className="mb-2.5 flex justify-center">
              <span className="h-1 w-10 rounded-full bg-[var(--text-muted)]/40" />
            </div>

            <div className="mb-4 flex items-center justify-between gap-2">
              <h3 className="font-display text-[20px] font-black tracking-tight">
                Source &amp; Discover
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Refresh home feed"
                  onClick={() => {
                    setFabSheetOpen(false);
                    void loadFeed();
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-92"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setFabSheetOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-92"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>
            </div>

            {/* Clean 2-option Segmented Toggle: Server Mode (Zero-Extension) vs Extension Mode */}
            <div className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-[var(--bg-control)] p-1">
              <button
                type="button"
                onClick={() => {
                  if (settings.contentMode !== 'servers') {
                    void updateSettings({
                      ...settings,
                      contentMode: 'servers',
                      unifiedHomeEnabled: true,
                    });
                    notify('Server Mode enabled — zero extensions required', 'info');
                  }
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 text-[12.5px] font-bold transition-colors ${
                  isServerMode
                    ? 'bg-[var(--accent-brand)] text-[var(--accent-brand-fg,#14171C)] shadow-xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Server Mode</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (settings.contentMode === 'servers') {
                    void updateSettings({
                      ...settings,
                      contentMode: 'extensions',
                    });
                    notify('Extension Mode enabled', 'info');
                  }
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-full py-2.5 text-[12.5px] font-bold transition-colors ${
                  !isServerMode
                    ? 'bg-[var(--accent-brand)] text-[var(--accent-brand-fg,#14171C)] shadow-xs'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                <span>Extension Mode</span>
              </button>
            </div>

            {/* Compact Quick Action Chips */}
            <div className="mb-4 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setFabSheetOpen(false);
                  setFilterOpen(true);
                }}
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--bg-control)] py-3 text-[12px] font-bold text-[var(--text-primary)] active:scale-95"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
                <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFabSheetOpen(false);
                  setSurpriseMeOpen(true);
                }}
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--bg-control)] py-3 text-[12px] font-bold text-[var(--text-primary)] active:scale-95"
              >
                <Dices className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
                <span>Pick one</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFabSheetOpen(false);
                  setShortOnTimeOpen(true);
                }}
                className="flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--bg-control)] py-3 text-[12px] font-bold text-[var(--text-primary)] active:scale-95"
              >
                <Timer className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
                <span>Quick</span>
              </button>
            </div>

            {/* Compact 2-Column Provider Pill Grid — shows ALL loaded providers + errored plugins */}
            {(providers.length > 0 || pluginStatuses.some((s) => s.status === 'error')) && (
              <>
                <div className="mb-2 flex items-center justify-between px-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Installed sources ({providers.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setFabSheetOpen(false);
                      setActiveTab('extensions');
                    }}
                    className="text-[11px] font-bold text-[var(--accent-brand)]"
                  >
                    Manage
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {providers.map((p) => {
                    const selected = !settings.unifiedHomeEnabled && p.name === activeProvider;
                    return (
                      <button
                        key={`${p.sourcePlugin}::${p.name}`}
                        type="button"
                        onClick={() => {
                          setFabSheetOpen(false);
                          if (settings.unifiedHomeEnabled) {
                            void updateSettings({ ...settings, unifiedHomeEnabled: false });
                          }
                          setActiveProvider(p.name);
                        }}
                        className={`flex flex-col gap-1 rounded-2xl px-3.5 py-2.5 text-left text-[13px] transition-colors active:scale-[0.98] ${
                          selected
                            ? 'bg-[var(--accent-brand-soft)] font-extrabold text-[var(--accent-brand)] ring-1 ring-[var(--accent-brand)]/40'
                            : 'bg-[var(--bg-card)] font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-1.5">
                          <span className="truncate">{p.name}</span>
                          {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                        </div>
                        <span
                          className={`inline-flex w-fit items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                            p.hasMainPage
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-sky-500/15 text-sky-400'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              p.hasMainPage ? 'bg-emerald-400' : 'bg-sky-400'
                            }`}
                          />
                          {p.hasMainPage ? 'Working' : 'Search only'}
                        </span>
                      </button>
                    );
                  })}
                  {pluginStatuses
                    .filter((s) => s.status === 'error')
                    .map((s) => (
                      <button
                        key={`err::${s.internalName}`}
                        type="button"
                        onClick={() => {
                          setFabSheetOpen(false);
                          setActiveTab('extensions');
                        }}
                        className="flex flex-col gap-1 rounded-2xl bg-[var(--bg-card)] px-3.5 py-2.5 text-left text-[13px] font-semibold text-[var(--text-primary)] ring-1 ring-rose-500/35 active:scale-[0.98]"
                      >
                        <span className="w-full truncate">{s.internalName}</span>
                        <span className="inline-flex w-fit items-center gap-1 rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-bold text-rose-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                          Error · Tap to fix
                        </span>
                      </button>
                    ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Continue Watching Action Menu Sheet */}
      {continueMenuTarget && (() => {
        const target = continueMenuTarget;
        const savedEntry = library.find(
          (l) => l.apiName === target.apiName && l.url === target.mediaUrl,
        );
        const pct =
          target.durationSecs > 0
            ? Math.min(100, Math.round((target.positionSecs / target.durationSecs) * 100))
            : 0;
        const epSub = [
          target.season != null ? `S${target.season}` : null,
          target.episode != null ? `E${target.episode}` : null,
          target.episodeName || null,
          pct > 0 ? `${pct}% watched` : null,
        ]
          .filter(Boolean)
          .join(' · ');

        const handleRemoveFromHistory = async () => {
          setContinueMenuBusy(true);
          try {
            await api.deleteWatchProgress(target.id);
            await refreshWatchHistory();
            setContinueIdx((prev) => Math.max(0, Math.min(prev, Math.max(0, continueDeck.length - 2))));
            setContinueMenuTarget(null);
            notify(`Removed "${target.title}" from Continue Watching`, 'info');
          } catch (err) {
            notify(extractErrorMessage(err), 'error');
          } finally {
            setContinueMenuBusy(false);
          }
        };

        const handleMarkWatched = async () => {
          setContinueMenuBusy(true);
          try {
            const dur = Math.max(target.durationSecs || 0, 1);
            await api.saveWatchProgress({
              ...target,
              positionSecs: dur,
              durationSecs: dur,
              updatedAt: Math.floor(Date.now() / 1000),
            });
            await refreshWatchHistory();
            setContinueMenuTarget(null);
            notify(`Marked "${target.title}" as watched`, 'success');
          } catch (err) {
            notify(extractErrorMessage(err), 'error');
          } finally {
            setContinueMenuBusy(false);
          }
        };

        const handleToggleLibrary = async () => {
          setContinueMenuBusy(true);
          try {
            if (savedEntry) {
              await api.removeLibraryItem(savedEntry.id);
              notify(`Removed "${target.title}" from Library`, 'info');
            } else {
              await api.upsertLibraryItem({
                id: `${target.apiName}::${target.mediaUrl}`,
                apiName: target.apiName,
                url: target.mediaUrl,
                name: target.title,
                posterUrl: target.posterUrl ?? null,
                tvType: target.season != null || target.episode != null ? 'TvSeries' : 'Movie',
                status: 'watching',
                updatedAt: Math.floor(Date.now() / 1000),
              });
              notify(`Saved "${target.title}" to Library`, 'success');
            }
            await refreshLibrary();
            setContinueMenuTarget(null);
          } catch (err) {
            notify(extractErrorMessage(err), 'error');
          } finally {
            setContinueMenuBusy(false);
          }
        };

        return (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-[2px]"
            onClick={() => setContinueMenuTarget(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 16px)' }}
              className="cs-sheet-up w-full max-w-[480px] rounded-t-[30px] bg-[var(--bg-sidebar)] px-4 pt-3 text-[var(--text-primary)] shadow-2xl ring-1 ring-white/10"
            >
              <div className="mx-auto mb-3.5 h-1 w-10 rounded-full bg-white/20" />
              <div className="mb-3.5 flex items-center gap-3 px-1">
                <div className="h-[64px] w-[44px] shrink-0 overflow-hidden rounded-xl bg-[var(--bg-control)]">
                  <ProxiedImage
                    src={target.posterUrl}
                    alt={target.title}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-[16px] font-extrabold leading-tight">
                    {target.title}
                  </h3>
                  <p className="mt-0.5 truncate text-[12px] text-[var(--text-secondary)]">
                    {epSub || 'Continue watching'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setContinueMenuTarget(null)}
                  aria-label="Close"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-secondary)] active:scale-92"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={continueMenuBusy}
                  onClick={() => {
                    setContinueMenuTarget(null);
                    openResumeModal(target);
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl bg-[var(--bg-card)] px-4 py-3 text-left text-[14px] font-semibold text-[var(--text-primary)] active:scale-[0.985]"
                >
                  <Play className="h-4.5 w-4.5 fill-current text-[var(--accent-brand)]" />
                  <span>Resume watching</span>
                </button>
                <button
                  type="button"
                  disabled={continueMenuBusy}
                  onClick={() => {
                    setContinueMenuTarget(null);
                    openMediaDetails(target.apiName, target.mediaUrl);
                  }}
                  className="flex w-full items-center gap-3 rounded-2xl bg-[var(--bg-card)] px-4 py-3 text-left text-[14px] font-semibold text-[var(--text-primary)] active:scale-[0.985]"
                >
                  <Info className="h-4.5 w-4.5 text-[var(--text-secondary)]" />
                  <span>View details &amp; episodes</span>
                </button>
                <button
                  type="button"
                  disabled={continueMenuBusy}
                  onClick={() => void handleMarkWatched()}
                  className="flex w-full items-center gap-3 rounded-2xl bg-[var(--bg-card)] px-4 py-3 text-left text-[14px] font-semibold text-[var(--text-primary)] active:scale-[0.985] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4.5 w-4.5 text-emerald-400" />
                  <span>Mark as watched</span>
                </button>
                <button
                  type="button"
                  disabled={continueMenuBusy}
                  onClick={() => void handleToggleLibrary()}
                  className="flex w-full items-center gap-3 rounded-2xl bg-[var(--bg-card)] px-4 py-3 text-left text-[14px] font-semibold text-[var(--text-primary)] active:scale-[0.985] disabled:opacity-50"
                >
                  <Bookmark
                    className={`h-4.5 w-4.5 ${savedEntry ? 'fill-current text-[var(--accent-brand)]' : 'text-[var(--text-secondary)]'}`}
                  />
                  <span>{savedEntry ? 'Remove from Library' : 'Save to Library'}</span>
                </button>
                <button
                  type="button"
                  disabled={continueMenuBusy}
                  onClick={() => void handleRemoveFromHistory()}
                  className="flex w-full items-center gap-3 rounded-2xl bg-rose-500/12 px-4 py-3 text-left text-[14px] font-bold text-rose-400 active:scale-[0.985] disabled:opacity-50"
                >
                  <Trash2 className="h-4.5 w-4.5" />
                  <span>Remove from Continue Watching</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <HomeFilterModal
        open={filterOpen}
        value={homeFilter}
        onChange={setHomeFilter}
        onClose={() => setFilterOpen(false)}
      />
    </div>
  );
}
