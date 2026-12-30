import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Dices,
  Globe,
  Info,
  ListFilter,
  Loader2,
  MoreVertical,
  Pause,
  Play,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Timer,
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
} from '../types/cloudstream';
import { extractArtworkPalette, getLikedTitles, type ArtworkPalette } from '../utils/artworkColor';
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
    activeProvider,
    setActiveProvider,
    settings,
    updateSettings,
    watchHistory,
    library,
    openMediaDetails,
    openResumeModal,
    openUnifiedItem,
    setActiveTab,
    setSurpriseMeOpen,
    setShortOnTimeOpen,
    setProfileModalOpen,
    activeProfile,
    isKidsMode,
    notify,
  } = useApp();

  // Auto-use Unified Cinemeta catalog whenever user explicitly enables it OR has zero .cs3 providers yet
  const effectiveUnified = Boolean(settings.unifiedHomeEnabled) || providers.length === 0;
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
  const [homeFilter, setHomeFilter] = useState<HomeFilterState>(DEFAULT_HOME_FILTER);
  const [heroIndex, setHeroIndex] = useState(0);
  const [continueIdx, setContinueIdx] = useState(0);
  const continueTouchRef = useRef<number | null>(null);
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
    const cached = readCachedFeed(key);
    if (cached.length > 0) setSections(cached);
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
  const topResume = watchHistory[0] ?? null;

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
        const next = e.currentTarget.scrollTop > 22;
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
      {/* Floating Top Header: Brand + Source pill + Settings + Mascot Profile (matches home.jpg) */}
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
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-display text-[24px] font-black tracking-tight text-white drop-shadow">
            OpenStream
          </span>
          {providers.length > 0 && (
            <button
              type="button"
              onClick={() => setFabSheetOpen(true)}
              className="inline-flex max-w-[116px] items-center gap-1 rounded-full bg-black/35 px-2.5 py-1 text-[10.5px] font-bold text-white/95 backdrop-blur-md active:scale-95"
            >
              <span className="truncate">
                {effectiveUnified ? 'Discover' : activeProvider || 'Source'}
              </span>
              <ChevronDown className="h-3 w-3 shrink-0" />
            </button>
          )}
        </div>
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
        className="keep-dark-overlay relative min-h-[60vh] w-full overflow-hidden"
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
          <div className="relative z-10 flex min-h-[60vh] flex-col items-center justify-end px-5 pb-5 text-center">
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
                    className={`h-1.5 rounded-full transition-all ${
                      idx === safeHeroIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/35'
                    }`}
                  />
                ))}
                <button
                  type="button"
                  aria-label={heroPaused ? 'Resume slideshow' : 'Pause slideshow'}
                  onClick={() => setHeroPaused((p) => !p)}
                  className="ml-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/40 text-white/85"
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

      {/* Pick up where you left off (True Stacked Peek Deck matching home-continue.jpg) */}
      {watchHistory.length > 0 && (() => {
        const deck = watchHistory.slice(0, 6);
        const safeIdx = continueIdx % deck.length;
        const activeWp = deck[safeIdx];
        const peek1 = deck.length > 1 ? deck[(safeIdx + 1) % deck.length] : null;
        const peek2 = deck.length > 2 ? deck[(safeIdx + 2) % deck.length] : null;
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
          <section className="mt-2 px-4">
            <h2 className="font-display mb-3 text-[23px] font-black tracking-tight text-white">
              Pick up where you left off
            </h2>
            <div
              onTouchStart={(e) => {
                continueTouchRef.current = e.touches[0].clientX;
              }}
              onTouchEnd={(e) => {
                if (continueTouchRef.current == null || deck.length <= 1) return;
                const dx = e.changedTouches[0].clientX - continueTouchRef.current;
                continueTouchRef.current = null;
                if (Math.abs(dx) > 48) {
                  setContinueIdx((prev) =>
                    dx < 0 ? (prev + 1) % deck.length : (prev - 1 + deck.length) % deck.length,
                  );
                }
              }}
              className="relative pr-6"
            >
              {/* Back Peek Card 2 */}
              {peek2 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute top-4 right-0 bottom-4 left-10 overflow-hidden rounded-[28px] bg-[#2a382c] opacity-65 shadow-lg"
                >
                  <ProxiedImage src={peek2.posterUrl} alt="" className="h-full w-full object-cover opacity-50" />
                </div>
              )}
              {/* Back Peek Card 1 */}
              {peek1 && (
                <div
                  aria-hidden="true"
                  onClick={() => setContinueIdx((prev) => (prev + 1) % deck.length)}
                  className="absolute top-2 right-2.5 bottom-2 left-5 overflow-hidden rounded-[28px] bg-[#364438] opacity-88 shadow-xl"
                >
                  <ProxiedImage src={peek1.posterUrl} alt="" className="h-full w-full object-cover opacity-65" />
                </div>
              )}
              {/* Active Front Card */}
              <div
                style={{ backgroundColor: cardBg }}
                className="relative z-10 overflow-hidden rounded-[30px] shadow-2xl transition-colors duration-300"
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
                    <ScallopedBadge bg={badgeColor} color={badgeFg} size={64}>
                      <Play className="h-7 w-7 fill-current pl-0.5" />
                    </ScallopedBadge>
                  </div>
                </button>
                <div className="flex items-end justify-between gap-2 px-4 pt-1 pb-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-display truncate text-[20px] font-black leading-tight text-white">
                      {activeWp.title}
                    </p>
                    <p className="mt-0.5 truncate text-[12.5px] font-medium text-white/80">
                      {epLine || activeWp.episodeName || 'Resume watching'}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="More options"
                    onClick={() => openMediaDetails(activeWp.apiName, activeWp.mediaUrl)}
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
          </section>
        );
      })()}

      {/* Expressive Discovery Cards: "can't decide?" & "short on time?" */}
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

      {/* "You might love these" with Match % pills (likes-aware) */}
      {loveItems.length > 0 && (() => {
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
      {top10Items.length > 0 && (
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

      {/* Floating Filter / Source Switcher Button */}
      <button
        type="button"
        aria-label="Filter and switch source"
        onClick={() => setFabSheetOpen(true)}
        className="liquid-glass-pill fixed right-4 bottom-[calc(92px+var(--cs-inset-bottom,18px))] z-30 flex h-12 w-12 items-center justify-center rounded-full text-white"
      >
        <ListFilter className="h-5 w-5" />
        {activeFilterCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--accent-brand)] px-1 text-[10px] font-bold text-[#14171C]">
            {activeFilterCount}
          </span>
        )}
      </button>

      {/* Source & Discovery Sheet */}
      {fabSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70 backdrop-blur-xs"
          onClick={() => setFabSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet max-h-[75vh] w-full overflow-y-auto rounded-t-[32px] px-4 pt-4 pb-8 text-[var(--text-primary)]"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-extrabold">Source &amp; Discovery</h3>
              <button
                type="button"
                onClick={() => setFabSheetOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mb-4 grid grid-cols-3 gap-2">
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
              <button
                type="button"
                onClick={() => {
                  setFabSheetOpen(false);
                  setSurpriseMeOpen(true);
                }}
                className="flex flex-col items-center gap-1.5 rounded-2xl bg-[var(--bg-control)] py-3 text-[11px] font-semibold"
              >
                <Dices className="h-4 w-4 text-[var(--accent-brand)]" />
                <span>Pick one</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFabSheetOpen(false);
                  void updateSettings({
                    ...settings,
                    unifiedHomeEnabled: !settings.unifiedHomeEnabled,
                  });
                }}
                className={`flex flex-col items-center gap-1.5 rounded-2xl py-3 text-[11px] font-semibold ${
                  settings.unifiedHomeEnabled
                    ? 'bg-[var(--accent-brand)] text-[#14171C]'
                    : 'bg-[var(--bg-control)]'
                }`}
              >
                <Globe className="h-4 w-4" />
                <span>{settings.unifiedHomeEnabled ? 'Discover On' : 'Discover'}</span>
              </button>
            </div>

            {providers.length > 0 && (
              <>
                <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Installed Providers
                </p>
                <div className="space-y-1">
                  {providers.map((p) => {
                    const selected = !settings.unifiedHomeEnabled && p.name === activeProvider;
                    return (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => {
                          setFabSheetOpen(false);
                          if (settings.unifiedHomeEnabled) {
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
              </>
            )}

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
