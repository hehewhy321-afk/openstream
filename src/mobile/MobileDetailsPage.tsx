import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Bookmark,
  Cast,
  Check,
  Download,
  Film,
  FolderPlus,
  Loader2,
  Play,
  Search,
  Share2,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { CastSheetModal, type CastMediaPayload } from '../components/CastSheetModal';
import { ScallopedBadge, WavyProgressBar } from '../components/ExpressivePrimitives';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import { extractImdbId } from '../utils/serverMode';
import type {
  ActorBioResult,
  EnrichedMediaMetadata,
  LibraryStatus,
  MediaDetails,
  RecommendationShelf,
  SearchItem,
} from '../types/cloudstream';
import {
  extractArtworkPalette,
  getLikedTitles,
  setTitleLike,
  type ArtworkPalette,
  type TitleLikeValue,
} from '../utils/artworkColor';
import { extractErrorMessage, LIBRARY_STATUS_LABELS } from '../utils/format';

interface MobileDetailsPageProps {
  apiName: string;
  url: string;
  preview?: SearchItem;
}

const STATUS_OPTIONS: LibraryStatus[] = [
  'watching',
  'completed',
  'on_hold',
  'dropped',
  'plan_to_watch',
  'favorite',
];

const DETAILS_CACHE_TTL_MS = 300_000;
const DETAILS_CACHE_MAX = 40;
const DETAILS_CACHE = new Map<string, { ts: number; data: MediaDetails }>();
const META_CACHE = new Map<string, { ts: number; data: EnrichedMediaMetadata }>();
const SHELVES_CACHE = new Map<string, { ts: number; data: RecommendationShelf[] }>();

function readLru<T>(cache: Map<string, { ts: number; data: T }>, key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.ts > DETAILS_CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  cache.delete(key);
  cache.set(key, hit);
  return hit.data;
}

function writeLru<T>(cache: Map<string, { ts: number; data: T }>, key: string, data: T): void {
  cache.delete(key);
  cache.set(key, { ts: Date.now(), data });
  while (cache.size > DETAILS_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
    else break;
  }
}

const detailsScrollCache = new Map<string, number>();

export function MobileDetailsPage({ apiName, url, preview }: MobileDetailsPageProps) {
  const {
    goBack,
    library,
    watchHistory,
    collections,
    addItemToCollection,
    refreshLibrary,
    openResumeModal,
    startServerPlayback,
    openMediaDetails,
    isKidsMode,
    settings,
    notify,
  } = useApp();

  const scrollKey = `${apiName}::${url}`;
  const [details, setDetails] = useState<MediaDetails | null>(() =>
    readLru(DETAILS_CACHE, scrollKey),
  );
  const [meta, setMeta] = useState<EnrichedMediaMetadata | null>(() =>
    readLru(META_CACHE, scrollKey),
  );
  const [shelves, setShelves] = useState<RecommendationShelf[]>(
    () => readLru(SHELVES_CACHE, scrollKey) ?? [],
  );
  const [palette, setPalette] = useState<ArtworkPalette | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [loading, setLoading] = useState(() => !readLru(DETAILS_CACHE, scrollKey));
  const [scrolledHeader, setScrolledHeader] = useState(false);
  const [plotExpanded, setPlotExpanded] = useState(false);
  const [showAllEpisodes, setShowAllEpisodes] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [episodeFilter, setEpisodeFilter] = useState('');
  const [episodeSortDesc, setEpisodeSortDesc] = useState(false);
  const [statusSheetOpen, setStatusSheetOpen] = useState(false);
  const [actorModal, setActorModal] = useState<ActorBioResult | null>(null);
  const [castMedia, setCastMedia] = useState<CastMediaPayload | null>(null);
  const [castBusy, setCastBusy] = useState(false);
  const [likeVal, setLikeVal] = useState<TitleLikeValue | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const existing = getLikedTitles()[scrollKey];
    setLikeVal(existing?.value ?? null);
  }, [scrollKey]);

  useEffect(() => {
    if (!details) return;
    const saved = detailsScrollCache.get(scrollKey);
    if (saved && scrollRef.current) {
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = saved;
      });
    }
  }, [details, scrollKey]);

  useEffect(() => {
    const win = window as unknown as {
      __csMobileSubBackMap?: Record<string, (() => boolean) | undefined>;
    };
    if (!win.__csMobileSubBackMap) win.__csMobileSubBackMap = {};
    win.__csMobileSubBackMap.details = () => {
      if (castMedia) {
        setCastMedia(null);
        return true;
      }
      if (actorModal) {
        setActorModal(null);
        return true;
      }
      if (statusSheetOpen) {
        setStatusSheetOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      if (win.__csMobileSubBackMap) delete win.__csMobileSubBackMap.details;
    };
  }, [actorModal, castMedia, statusSheetOpen]);

  const savedEntry = useMemo(
    () => library.find((l) => l.apiName === apiName && l.url === url) ?? null,
    [apiName, library, url],
  );

  const latestProgress = useMemo(() => {
    return (
      watchHistory
        .filter((wp) => wp.apiName === apiName && wp.mediaUrl === url)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null
    );
  }, [apiName, url, watchHistory]);

  useEffect(() => {
    let cancelled = false;
    let recTimer: number | null = null;
    const cachedDetails = readLru(DETAILS_CACHE, scrollKey);
    const cachedMeta = readLru(META_CACHE, scrollKey);
    const cachedShelves = readLru(SHELVES_CACHE, scrollKey);

    setLogoFailed(false);
    setShowAllEpisodes(false);

    if (cachedDetails) {
      setDetails(cachedDetails);
      setMeta(cachedMeta);
      setShelves(cachedShelves ?? []);
      setLoading(false);
      const firstSeason = cachedDetails.episodes.find((e) => e.season != null)?.season ?? 1;
      setSelectedSeason(firstSeason);
      return () => {
        cancelled = true;
      };
    }

    setLoading(true);
    setDetails(null);
    setMeta(null);
    setShelves([]);

    api
      .getMediaDetails(apiName, url)
      .then((res) => {
        if (cancelled) return;
        writeLru(DETAILS_CACHE, scrollKey, res);
        setDetails(res);
        setLoading(false);
        const firstSeason = res.episodes.find((e) => e.season != null)?.season ?? 1;
        setSelectedSeason(firstSeason);

        const imdbId = res.externalIds?.imdb ?? res.externalIds?.imdbid ?? undefined;
        api
          .enrichMediaMetadata({
            title: res.name,
            year: res.year ?? undefined,
            tvType: res.tvType,
            existingActors: res.actors,
            imdbId,
          })
          .then((m) => {
            if (cancelled) return;
            writeLru(META_CACHE, scrollKey, m);
            setMeta(m);
          })
          .catch(() => {});

        recTimer = window.setTimeout(() => {
          if (cancelled) return;
          api
            .getSmartRecommendations({
              title: res.name,
              tvType: res.tvType,
              genres: res.tags,
              actors: res.actors,
              year: res.year ?? undefined,
              kidsMode: isKidsMode,
            })
            .then((s) => {
              if (!cancelled && Array.isArray(s)) {
                writeLru(SHELVES_CACHE, scrollKey, s);
                setShelves(s);
              }
            })
            .catch(() => {});
        }, 500);
      })
      .catch((err) => {
        if (!cancelled) notify(extractErrorMessage(err), 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (recTimer !== null) window.clearTimeout(recTimer);
    };
  }, [apiName, isKidsMode, notify, scrollKey, url]);

  useEffect(() => {
    const src =
      meta?.backdropUrl ||
      details?.backgroundPosterUrl ||
      details?.posterUrl ||
      preview?.posterUrl;
    if (!src || !(settings.dynamicArtworkColor ?? true)) {
      setPalette(null);
      return;
    }
    let cancelled = false;
    extractArtworkPalette(src)
      .then((p) => {
        if (!cancelled) setPalette(p);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [
    details?.backgroundPosterUrl,
    details?.posterUrl,
    meta?.backdropUrl,
    preview?.posterUrl,
    settings.dynamicArtworkColor,
  ]);

  const setLibraryStatus = useCallback(
    async (status: LibraryStatus | null) => {
      if (!details) return;
      try {
        if (status === null && savedEntry) {
          await api.removeLibraryItem(savedEntry.id);
        } else if (status !== null) {
          await api.upsertLibraryItem({
            id: savedEntry?.id || `${details.apiName}::${details.url}`,
            apiName: details.apiName,
            url: details.url,
            name: details.name,
            posterUrl: details.posterUrl,
            tvType: details.tvType,
            status,
            updatedAt: Math.floor(Date.now() / 1000),
          });
        }
        await refreshLibrary();
        setStatusSheetOpen(false);
        notify(
          status ? `Saved as ${LIBRARY_STATUS_LABELS[status]}` : 'Removed from library',
          'success',
        );
      } catch (err) {
        notify(extractErrorMessage(err), 'error');
      }
    },
    [details, notify, refreshLibrary, savedEntry],
  );

  const handleToggleLike = (val: TitleLikeValue) => {
    if (!details) return;
    const next = likeVal === val ? null : val;
    setLikeVal(next);
    setTitleLike(scrollKey, details.name, next);
  };

  const handlePlay = (episodeIndex?: number) => {
    if (!details) return;
    const useServerMode =
      settings.contentMode === 'servers' || apiName.toLowerCase() === 'server';
    if (useServerMode) {
      const imdbId = extractImdbId(details.url, details.externalIds);
      const isMovie = Boolean(details.movieData) && details.episodes.length === 0;
      if (isMovie) {
        startServerPlayback({
          title: details.name,
          posterUrl: details.posterUrl,
          backdropUrl: meta?.backdropUrl || details.backgroundPosterUrl,
          mediaUrl: details.url,
          apiName: details.apiName || 'Server',
          tvType: details.tvType || 'Movie',
          imdbId,
          year: details.year,
          startSecs: latestProgress?.positionSecs ?? 0,
          externalIds: details.externalIds,
        });
        return;
      }
      const idx =
        episodeIndex ??
        (latestProgress
          ? Math.max(
              0,
              details.episodes.findIndex(
                (e) =>
                  e.season === latestProgress.season &&
                  e.episode === latestProgress.episode,
              ),
            )
          : 0);
      const ep = details.episodes[idx];
      startServerPlayback({
        title: details.name,
        posterUrl: details.posterUrl,
        backdropUrl: meta?.backdropUrl || details.backgroundPosterUrl,
        mediaUrl: details.url,
        apiName: details.apiName || 'Server',
        tvType: details.tvType || 'TvSeries',
        imdbId,
        year: details.year,
        season: ep?.season ?? 1,
        episode: ep?.episode ?? idx + 1,
        episodeName: ep?.name ?? `S1 E${idx + 1}`,
        episodes: details.episodes,
        currentEpisodeIndex: idx,
        startSecs:
          episodeIndex == null &&
          latestProgress &&
          latestProgress.season === ep?.season &&
          latestProgress.episode === ep?.episode
            ? latestProgress.positionSecs
            : 0,
        externalIds: details.externalIds,
      });
      return;
    }
    if (episodeIndex == null && latestProgress) {
      openResumeModal(latestProgress);
      return;
    }
    if (details.movieData && episodeIndex == null) {
      openResumeModal({
        apiName: details.apiName,
        mediaUrl: details.url,
        title: details.name,
        posterUrl: details.posterUrl,
        episodeData: details.movieData,
        startSecs: 0,
        tvType: details.tvType,
        externalIds: details.externalIds,
      });
      return;
    }
    const idx = episodeIndex ?? 0;
    const ep = details.episodes[idx];
    if (!ep) return;
    openResumeModal({
      apiName: details.apiName,
      mediaUrl: details.url,
      title: details.name,
      posterUrl: details.posterUrl,
      episodeData: ep.data,
      episodeName: ep.name,
      season: ep.season,
      episode: ep.episode,
      episodes: details.episodes,
      currentEpisodeIndex: idx,
      startSecs: 0,
      tvType: details.tvType,
      externalIds: details.externalIds,
      mode: 'play',
      autoPlayIfBuiltin: true,
    });
  };

  const handleDownload = (episodeIndex?: number) => {
    if (!details) return;
    if (details.movieData && episodeIndex == null) {
      openResumeModal({
        apiName: details.apiName,
        mediaUrl: details.url,
        title: details.name,
        posterUrl: details.posterUrl,
        episodeData: details.movieData,
        startSecs: 0,
        tvType: details.tvType,
        externalIds: details.externalIds,
        mode: 'download',
        autoPlayIfBuiltin: false,
      });
      return;
    }
    const idx = episodeIndex ?? 0;
    const ep = details.episodes[idx];
    if (!ep) return;
    openResumeModal({
      apiName: details.apiName,
      mediaUrl: details.url,
      title: details.name,
      posterUrl: details.posterUrl,
      episodeData: ep.data,
      episodeName: ep.name,
      season: ep.season,
      episode: ep.episode,
      episodes: details.episodes,
      currentEpisodeIndex: idx,
      startSecs: 0,
      tvType: details.tvType,
      externalIds: details.externalIds,
      mode: 'download',
      autoPlayIfBuiltin: false,
    });
  };

  const handleOpenCast = async () => {
    if (!details || castBusy) return;
    const ep = details.movieData ? null : details.episodes[0];
    const data = details.movieData || ep?.data;
    if (!data) {
      notify('No playable source available to cast', 'error');
      return;
    }
    setCastBusy(true);
    try {
      const res = await api.getStreamLinks(details.apiName, data);
      const best = res.links.find((l) => l.linkType !== 'Torrent' && l.linkType !== 'Magnet');
      if (!best) {
        notify('No castable stream links returned', 'error');
        return;
      }
      setCastMedia({
        title: details.name,
        subtitle: ep?.name || best.source,
        posterUrl: details.posterUrl,
        url: best.url,
        referer: best.referer,
        headers: best.headers,
        linkType: best.linkType,
        subtitles: res.subtitles,
      });
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setCastBusy(false);
    }
  };

  const handleShare = async () => {
    if (!details) return;
    const text = `${details.name}${details.year ? ` (${details.year})` : ''}\n${details.url}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: details.name, text, url: details.url });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        notify('Copied link to clipboard', 'success');
      }
    } catch {
      // ignore cancel
    }
  };

  const seasons = useMemo(() => {
    if (!details) return [];
    const set = new Set<number>();
    details.episodes.forEach((e) => set.add(e.season ?? 1));
    return Array.from(set).sort((a, b) => a - b);
  }, [details]);

  const seasonEpisodes = useMemo(() => {
    if (!details) return [];
    const q = episodeFilter.trim().toLowerCase();
    const list = details.episodes
      .map((ep, idx) => ({ ep, idx }))
      .filter(({ ep }) => (ep.season ?? 1) === selectedSeason)
      .filter(({ ep }) => {
        if (!q) return true;
        return (
          (ep.name || '').toLowerCase().includes(q) ||
          String(ep.episode ?? '').includes(q)
        );
      });
    return episodeSortDesc ? [...list].reverse() : list;
  }, [details, episodeFilter, episodeSortDesc, selectedSeason]);

  const progressByEpData = useMemo(() => {
    const map = new Map<string, { pct: number; remMins: number | null }>();
    for (const wp of watchHistory) {
      if (wp.apiName === apiName && wp.mediaUrl === url && wp.durationSecs > 0) {
        map.set(wp.episodeData, {
          pct: Math.min(100, Math.max(0, Math.round((wp.positionSecs / wp.durationSecs) * 100))),
          remMins:
            wp.durationSecs > wp.positionSecs
              ? Math.max(1, Math.ceil((wp.durationSecs - wp.positionSecs) / 60))
              : null,
        });
      }
    }
    return map;
  }, [apiName, url, watchHistory]);

  const featuredEp = useMemo(() => {
    if (!details || details.episodes.length === 0) return null;
    if (latestProgress) {
      const idx = details.episodes.findIndex((e) => e.data === latestProgress.episodeData);
      if (idx >= 0) return { ep: details.episodes[idx], idx };
    }
    return { ep: details.episodes[0], idx: 0 };
  }, [details, latestProgress]);

  const castList = useMemo(() => {
    if (meta?.actors && meta.actors.length > 0) return meta.actors.slice(0, 12);
    return (details?.actors ?? []).slice(0, 12).map((name) => ({
      name,
      role: null,
      imageUrl: null,
    }));
  }, [details?.actors, meta?.actors]);

  const genres = useMemo(() => {
    const merged = [...(details?.tags ?? []), ...(meta?.genres ?? [])];
    return Array.from(new Set(merged.filter(Boolean))).slice(0, 6);
  }, [details?.tags, meta?.genres]);

  if (loading || !details) {
    const previewBg = palette?.bg ?? '#151921';
    const previewParts = [
      settings.showRatings && preview?.rating ? `★ ${preview.rating.toFixed(1)}` : null,
      preview?.year ? String(preview.year) : null,
      apiName,
    ].filter(Boolean);

    if (preview) {
      return (
        <div
          style={{ backgroundColor: previewBg }}
          className="cs-artwork-bg relative h-full w-full overflow-y-auto pb-28 text-white"
        >
          <div
            style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 8px)' }}
            className="fixed inset-x-0 top-0 z-30 flex items-center gap-3 px-4 pb-2.5"
          >
            <button
              type="button"
              onClick={goBack}
              aria-label="Back"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md active:scale-92"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          </div>
          <div className="keep-dark-overlay relative min-h-[54vh] w-full overflow-hidden">
            {preview.posterUrl && (
              <ProxiedImage
                src={preview.posterUrl}
                alt={preview.name}
                className="absolute inset-0 h-full w-full object-cover object-top"
              />
            )}
            <div
              style={{
                background: palette
                  ? `linear-gradient(to top, ${palette.bg} 2%, rgba(${palette.bgRgb}, 0.72) 45%, transparent 100%)`
                  : `linear-gradient(to top, ${previewBg} 2%, rgba(0,0,0,0.65) 45%, transparent 100%)`,
              }}
              className="pointer-events-none absolute inset-x-0 bottom-0 h-56"
            />
            <div className="relative z-10 flex min-h-[54vh] flex-col items-center justify-end px-6 pb-3 text-center">
              <h1 className="font-display mb-2 text-[32px] font-black leading-tight tracking-tight text-white drop-shadow-lg">
                {preview.name}
              </h1>
              <p className="text-[12.5px] font-semibold text-white/85">
                {previewParts.join(' · ')}
              </p>
            </div>
          </div>
          <div className="space-y-4 px-4 pt-3">
            <div className="flex items-center justify-center gap-2.5 rounded-[32px] bg-white/12 px-5 py-4 text-sm font-semibold text-white/90">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading episodes &amp; details…
            </div>
            <div className="flex gap-2.5">
              <div className="h-12 flex-1 animate-pulse rounded-full bg-white/10" />
              <div className="h-12 w-12 animate-pulse rounded-full bg-white/10" />
              <div className="h-12 w-12 animate-pulse rounded-full bg-white/10" />
            </div>
            <div className="space-y-2 pt-2">
              <div className="h-3.5 w-full animate-pulse rounded-full bg-white/10" />
              <div className="h-3.5 w-5/6 animate-pulse rounded-full bg-white/10" />
              <div className="h-3.5 w-2/3 animate-pulse rounded-full bg-white/10" />
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
        <div
          style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
          className="flex items-center px-4 pb-2"
        >
          <button
            type="button"
            onClick={goBack}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[var(--accent-brand)]" />
        </div>
      </div>
    );
  }

  const backdropSrc = meta?.backdropUrl || details.backgroundPosterUrl || details.posterUrl;
  const isMovie = Boolean(details.movieData) || details.episodes.length === 0;
  const bg = palette?.bg ?? '#151921';
  const surface = palette?.surface ?? '#212734';
  const accent = palette?.accent ?? '#a8c7fa';
  const accentFg = palette?.accentFg ?? '#0e1726';

  const resumePct =
    latestProgress && latestProgress.durationSecs > 0
      ? Math.min(100, Math.round((latestProgress.positionSecs / latestProgress.durationSecs) * 100))
      : 0;
  const resumeRemMins =
    latestProgress && latestProgress.durationSecs > latestProgress.positionSecs
      ? Math.max(1, Math.ceil((latestProgress.durationSecs - latestProgress.positionSecs) / 60))
      : null;

  const metaParts = [
    settings.showRatings && details.rating ? `★ ${details.rating.toFixed(1)}` : null,
    details.year ? String(details.year) : null,
    !isMovie
      ? `${seasons.length} season${seasons.length === 1 ? '' : 's'}`
      : details.durationMinutes
        ? `${details.durationMinutes} min`
        : null,
    details.apiName,
  ].filter(Boolean);

  const prevEp =
    featuredEp && featuredEp.idx > 0
      ? { ep: details.episodes[featuredEp.idx - 1], idx: featuredEp.idx - 1 }
      : null;
  const featuredProg = featuredEp ? progressByEpData.get(featuredEp.ep.data) : undefined;

  return (
    <div
      ref={scrollRef}
      style={{ backgroundColor: bg }}
      onScroll={(e) => {
        const y = e.currentTarget.scrollTop;
        detailsScrollCache.set(scrollKey, y);
        const showSticky = y > 240;
        if (showSticky !== scrolledHeader) setScrolledHeader(showSticky);
      }}
      className="cs-artwork-bg relative h-full w-full overflow-y-auto pb-28 text-white"
    >
      {/* Sticky Artwork-Tinted Top Bar (fades in title on scroll, matches episodes.jpg) */}
      <div
        style={{
          paddingTop: 'calc(var(--cs-inset-top, 38px) + 8px)',
          backgroundColor: scrolledHeader
            ? palette
              ? `rgba(${palette.bgRgb}, 0.92)`
              : 'rgba(21, 25, 33, 0.92)'
            : 'transparent',
        }}
        className={`fixed inset-x-0 top-0 z-30 flex items-center gap-3 px-4 pb-2.5 transition-colors duration-200 ${
          scrolledHeader ? 'backdrop-blur-lg shadow-sm' : ''
        }`}
      >
        <button
          type="button"
          onClick={goBack}
          aria-label="Back"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md active:scale-92"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <span
          className={`font-display min-w-0 flex-1 truncate text-[19px] font-black text-white transition-opacity duration-200 ${
            scrolledHeader ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {details.name}
        </span>
        <button
          type="button"
          onClick={() => void handleShare()}
          aria-label="Share"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md active:scale-92"
        >
          <Share2 className="h-5 w-5" />
        </button>
      </div>

      {/* Full-bleed vertical hero artwork dissolving into palette */}
      <div className="keep-dark-overlay relative min-h-[54vh] w-full overflow-hidden">
        <ProxiedImage
          src={backdropSrc}
          alt={details.name}
          className="absolute inset-0 h-full w-full object-cover object-top"
        />
        <div
          style={{
            background: palette
              ? `linear-gradient(to top, ${palette.bg} 2%, rgba(${palette.bgRgb}, 0.72) 45%, transparent 100%)`
              : `linear-gradient(to top, ${bg} 2%, rgba(0,0,0,0.65) 45%, transparent 100%)`,
          }}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-56"
        />
        <div className="relative z-10 flex min-h-[54vh] flex-col items-center justify-end px-6 pb-3 text-center">
          {meta?.logoUrl && !logoFailed ? (
            <img
              src={meta.logoUrl}
              alt={details.name}
              onError={() => setLogoFailed(true)}
              className="mb-2 max-h-24 max-w-[82%] object-contain drop-shadow-[0_6px_22px_rgba(0,0,0,0.85)]"
            />
          ) : (
            <h1 className="font-display mb-2 text-[32px] font-black leading-tight tracking-tight text-white drop-shadow-lg">
              {details.name}
            </h1>
          )}
          <p className="text-[12.5px] font-semibold text-white/85">
            {metaParts.join(' · ')}
          </p>
        </div>
      </div>

      <div className="px-4 pt-3">
        {/* Giant Expressive Resume / Watch Pill */}
        <button
          type="button"
          onClick={() => handlePlay(undefined)}
          style={{ backgroundColor: accent, color: accentFg }}
          className="flex w-full items-center gap-4 rounded-[32px] px-5 py-4.5 text-left shadow-xl transition-transform active:scale-[0.98]"
        >
          <Play className="h-6 w-6 shrink-0 fill-current" />
          <div className="min-w-0 flex-1">
            <p className="font-display text-[18px] font-black leading-tight">
              {latestProgress
                ? 'Keep watching'
                : isMovie
                  ? 'Watch movie'
                  : `Play Episode ${details.episodes[0]?.episode ?? 1}`}
            </p>
            {latestProgress ? (
              <>
                <p className="mt-0.5 truncate text-[12px] font-semibold opacity-80">
                  {[
                    latestProgress.season != null ? `Season ${latestProgress.season}` : null,
                    latestProgress.episode != null ? `episode ${latestProgress.episode}` : null,
                    resumeRemMins != null ? `${resumeRemMins} min left` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/20">
                  <div
                    style={{ width: `${Math.max(4, resumePct)}%`, backgroundColor: accentFg }}
                    className="h-full rounded-full"
                  />
                </div>
              </>
            ) : (
              <p className="mt-0.5 text-[12px] font-medium opacity-75">
                Tap to resolve best available stream
              </p>
            )}
          </div>
        </button>

        {/* Circular Action Row */}
        <div className="mt-5 flex items-start justify-around gap-1 text-center">
          <button
            type="button"
            onClick={() => setStatusSheetOpen(true)}
            className="flex w-16 flex-col items-center gap-1.5 active:scale-95"
          >
            <span
              style={{
                backgroundColor: savedEntry ? accent : surface,
                color: savedEntry ? accentFg : '#fff',
              }}
              className="flex h-13 w-13 items-center justify-center rounded-full"
            >
              <Bookmark className={`h-5 w-5 ${savedEntry ? 'fill-current' : ''}`} />
            </span>
            <span className="text-[11px] font-semibold text-white/85">
              {savedEntry ? LIBRARY_STATUS_LABELS[savedEntry.status] : 'Save'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleDownload(isMovie ? undefined : 0)}
            className="flex w-16 flex-col items-center gap-1.5 active:scale-95"
          >
            <span
              style={{ backgroundColor: surface }}
              className="flex h-13 w-13 items-center justify-center rounded-full text-white"
            >
              <Download className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-semibold text-white/85">Download</span>
          </button>

          <button
            type="button"
            onClick={() =>
              void setLibraryStatus(savedEntry?.status === 'completed' ? null : 'completed')
            }
            className="flex w-16 flex-col items-center gap-1.5 active:scale-95"
          >
            <span
              style={{
                backgroundColor: savedEntry?.status === 'completed' ? accent : surface,
                color: savedEntry?.status === 'completed' ? accentFg : '#fff',
              }}
              className="flex h-13 w-13 items-center justify-center rounded-full"
            >
              <Check className="h-5 w-5" />
            </span>
            <span className="text-[11px] font-semibold text-white/85">Seen it</span>
          </button>

          {(settings.showTrailers ?? true) && details.trailerUrl ? (
            <button
              type="button"
              onClick={() => {
                try {
                  window.open(details.trailerUrl!, '_blank', 'noopener,noreferrer');
                } catch {
                  notify('Could not open trailer', 'error');
                }
              }}
              className="flex w-16 flex-col items-center gap-1.5 active:scale-95"
            >
              <span
                style={{ backgroundColor: surface }}
                className="flex h-13 w-13 items-center justify-center rounded-full text-white"
              >
                <Film className="h-5 w-5" />
              </span>
              <span className="text-[11px] font-semibold text-white/85">Trailer</span>
            </button>
          ) : null}

          <button
            type="button"
            disabled={castBusy}
            onClick={() => void handleOpenCast()}
            className="flex w-16 flex-col items-center gap-1.5 active:scale-95 disabled:opacity-50"
          >
            <span
              style={{ backgroundColor: surface }}
              className="flex h-13 w-13 items-center justify-center rounded-full text-white"
            >
              {castBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Cast className="h-5 w-5" />}
            </span>
            <span className="text-[11px] font-semibold text-white/85">Cast</span>
          </button>
        </div>

        {/* Plot */}
        {(details.plot || meta?.description) && (
          <p
            onClick={() => setPlotExpanded((v) => !v)}
            className={`mt-5 text-[14.5px] leading-relaxed text-white/88 ${
              plotExpanded ? '' : 'line-clamp-4'
            }`}
          >
            {details.plot || meta?.description}
          </p>
        )}

        {/* Outlined Genre & Director Pills (matches details-more.jpg) */}
        {(genres.length > 0 || meta?.director) && (
          <div className="mt-4 flex flex-wrap gap-2">
            {genres.map((g) => (
              <span
                key={g}
                className="rounded-full border border-white/25 px-3.5 py-1.5 text-xs font-semibold text-white/92"
              >
                {g}
              </span>
            ))}
            {meta?.director && (
              <span className="rounded-full border border-white/25 px-3.5 py-1.5 text-xs font-semibold text-white/92">
                By {meta.director}
              </span>
            )}
          </div>
        )}

        {/* Featured Current Episode Hero + Collapsible Full List (matches episodes.jpg) */}
        {!isMovie && details.episodes.length > 0 && !showAllEpisodes && (
          <div className="mt-6 space-y-3">
            {prevEp && (
              <button
                type="button"
                onClick={() => handlePlay(prevEp.idx)}
                style={{ backgroundColor: surface }}
                className="flex w-full items-center gap-3 rounded-[26px] p-3 text-left active:scale-[0.98]"
              >
                <div className="h-16 w-26 shrink-0 overflow-hidden rounded-2xl bg-black/40">
                  <ProxiedImage
                    src={prevEp.ep.posterUrl || details.posterUrl}
                    alt={prevEp.ep.name}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-extrabold text-white">
                    {prevEp.ep.episode != null ? `${prevEp.ep.episode}. ` : ''}
                    {prevEp.ep.name || `Episode ${prevEp.idx + 1}`}
                  </p>
                  <p className="mt-0.5 truncate text-[11.5px] text-white/65">
                    {prevEp.ep.runtimeMinutes ? `${prevEp.ep.runtimeMinutes}m` : 'Previous'}
                    {prevEp.ep.airDate ? ` · ${prevEp.ep.airDate}` : ''}
                  </p>
                </div>
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDownload(prevEp.idx);
                  }}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/80 active:bg-white/10"
                >
                  <Download className="h-4.5 w-4.5" />
                </span>
              </button>
            )}

            {featuredEp && (
              <div
                style={{ backgroundColor: surface }}
                className="overflow-hidden rounded-[28px] p-3 shadow-xl"
              >
                <button
                  type="button"
                  onClick={() => handlePlay(featuredEp.idx)}
                  className="relative block aspect-[16/9] w-full overflow-hidden rounded-[22px] bg-black/40"
                >
                  <ProxiedImage
                    src={featuredEp.ep.posterUrl || details.backgroundPosterUrl || details.posterUrl}
                    alt={featuredEp.ep.name}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                    <ScallopedBadge bg={accent} color={accentFg} size={62}>
                      <Play className="h-6.5 w-6.5 fill-current pl-0.5" />
                    </ScallopedBadge>
                  </div>
                </button>
                <div className="flex items-start justify-between gap-2 px-1.5 pt-3 pb-1">
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-[19px] font-black leading-tight text-white">
                      {featuredEp.ep.episode != null ? `${featuredEp.ep.episode}. ` : ''}
                      {featuredEp.ep.name || `Episode ${featuredEp.idx + 1}`}
                    </p>
                    {featuredProg?.remMins != null && (
                      <p style={{ color: accent }} className="mt-1 text-xs font-bold">
                        {featuredProg.remMins} min left
                      </p>
                    )}
                    {featuredEp.ep.description && (
                      <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-snug text-white/75">
                        {featuredEp.ep.description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownload(featuredEp.idx)}
                    className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white active:scale-92"
                  >
                    <Download className="h-4.5 w-4.5" />
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowAllEpisodes(true)}
              style={{ backgroundColor: surface }}
              className="w-full rounded-full py-4 text-center text-[14px] font-extrabold text-white active:scale-[0.98]"
            >
              See all {details.episodes.length} episodes
            </button>
          </div>
        )}

        {/* Full Expandable Episode List */}
        {!isMovie && details.episodes.length > 0 && showAllEpisodes && (
          <div className="mt-7">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="font-display text-[20px] font-black">
                Episodes ({seasonEpisodes.length})
              </h2>
              <div className="flex items-center gap-1.5">
                {details.episodes.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setEpisodeSortDesc((v) => !v)}
                    style={{ backgroundColor: surface }}
                    className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold text-white"
                  >
                    <ArrowUpDown className="h-3 w-3" />
                    {episodeSortDesc ? 'Newest' : 'Oldest'}
                  </button>
                )}
                {seasons.length > 1 && (
                  <select
                    value={selectedSeason}
                    onChange={(e) => setSelectedSeason(Number(e.target.value))}
                    style={{ backgroundColor: surface }}
                    className="rounded-full px-3 py-1.5 text-xs font-bold text-white focus:outline-none"
                  >
                    {seasons.map((s) => (
                      <option key={s} value={s} className="bg-[#181c22]">
                        Season {s}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {details.episodes.length > 5 && (
              <div className="relative mb-3">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-white/50" />
                <input
                  type="search"
                  value={episodeFilter}
                  onChange={(e) => setEpisodeFilter(e.target.value)}
                  placeholder="Filter episodes..."
                  style={{ backgroundColor: surface }}
                  className="h-10 w-full rounded-full pr-4 pl-9 text-xs text-white placeholder:text-white/50 focus:outline-none"
                />
              </div>
            )}

            <div className="space-y-2.5">
              {seasonEpisodes.map(({ ep, idx }) => {
                const epProg = progressByEpData.get(ep.data)?.pct ?? 0;
                return (
                  <div
                    key={`${ep.data}-${idx}`}
                    style={{ backgroundColor: surface }}
                    className="flex items-center gap-2.5 rounded-[24px] p-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => handlePlay(idx)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-85"
                    >
                      <div className="keep-dark-overlay relative h-15 w-25 shrink-0 overflow-hidden rounded-2xl bg-black/40">
                        <ProxiedImage
                          src={ep.posterUrl || details.posterUrl}
                          alt={ep.name || `Ep ${ep.episode ?? idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                          <Play className="h-4.5 w-4.5 fill-white text-white" />
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-bold text-white">
                          {ep.episode != null ? `${ep.episode}. ` : ''}
                          {ep.name || `Episode ${idx + 1}`}
                        </p>
                        {ep.description && (
                          <p className="mt-0.5 line-clamp-1 text-[11.5px] text-white/70">
                            {ep.description}
                          </p>
                        )}
                        {epProg > 0 && (
                          <div className="mt-1.5">
                            <WavyProgressBar percent={epProg} color={accent} height={8} />
                          </div>
                        )}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownload(idx);
                      }}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 text-white active:scale-92"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* "Did you like it?" Feedback Card (matches details-more.jpg & episodes.jpg) */}
        <div
          style={{ backgroundColor: surface }}
          className="mt-6 flex items-center justify-between gap-3 rounded-[28px] px-4 py-4"
        >
          <div>
            <p className="font-display text-[15px] font-black text-white">
              Did you like it?
            </p>
            <p className="text-[12px] text-white/70">
              {likeVal === 'up'
                ? "nice, we'll find more like it"
                : likeVal === 'down'
                  ? "got it, we'll show fewer like this"
                  : "We'll use it to find more for you"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-label="Dislike"
              onClick={() => handleToggleLike('down')}
              style={
                likeVal === 'down' ? { backgroundColor: '#fda4af', color: '#3b0714' } : undefined
              }
              className={`flex h-11 w-11 items-center justify-center rounded-2xl transition-transform active:scale-92 ${
                likeVal === 'down' ? '' : 'bg-white/10 text-white/90'
              }`}
            >
              <ThumbsDown className="h-4.5 w-4.5" />
            </button>
            <button
              type="button"
              aria-label="Like"
              onClick={() => handleToggleLike('up')}
              style={
                likeVal === 'up' ? { backgroundColor: accent, color: accentFg } : undefined
              }
              className={`flex h-11 w-11 items-center justify-center rounded-2xl transition-transform active:scale-92 ${
                likeVal === 'up' ? '' : 'bg-white/10 text-white/90'
              }`}
            >
              <ThumbsUp className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Expressive Shaped Cast Row (matches details-more.jpg) */}
        {(settings.showCastInDetails ?? true) && castList.length > 0 && (
          <section className="mt-7">
            <h2 className="font-display mb-3 text-[21px] font-black text-white">Cast</h2>
            <div className="no-scrollbar flex gap-4 overflow-x-auto pb-1">
              {castList.map((actor, idx) => {
                const shapeClass =
                  idx % 3 === 0
                    ? 'cs-cast-clover'
                    : idx % 3 === 1
                      ? 'rounded-full'
                      : 'cs-cast-squircle';
                return (
                  <button
                    key={actor.name}
                    type="button"
                    onClick={() =>
                      void api
                        .getActorBio(actor.name)
                        .then((bio) => setActorModal(bio))
                        .catch(() => {})
                    }
                    className="flex w-[86px] shrink-0 flex-col items-center text-center active:scale-95"
                  >
                    <div
                      style={{ backgroundColor: surface }}
                      className={`h-[80px] w-[80px] overflow-hidden ${shapeClass}`}
                    >
                      {actor.imageUrl ? (
                        <ProxiedImage src={actor.imageUrl} alt={actor.name} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-lg font-black text-white/70">
                          {actor.name.slice(0, 1)}
                        </div>
                      )}
                    </div>
                    <p className="mt-2 line-clamp-2 text-[12px] font-extrabold leading-tight text-white">
                      {actor.name}
                    </p>
                    {actor.role && (
                      <p className="mt-0.5 line-clamp-1 text-[10.5px] text-white/60">
                        {actor.role}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Trailers Preview Card (matches details-more.jpg) */}
        {(settings.showTrailers ?? true) && details.trailerUrl && (
          <section className="mt-7">
            <h2 className="font-display mb-3 text-[21px] font-black text-white">Trailers</h2>
            <button
              type="button"
              onClick={() => {
                try {
                  window.open(details.trailerUrl!, '_blank', 'noopener,noreferrer');
                } catch {
                  notify('Could not open trailer', 'error');
                }
              }}
              className="relative block aspect-[16/9] w-[78%] overflow-hidden rounded-[26px] bg-black/50 shadow-lg active:scale-[0.98]"
            >
              <ProxiedImage src={backdropSrc} alt={`${details.name} trailer`} className="h-full w-full object-cover" />
              <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                <ScallopedBadge bg={accent} color={accentFg} size={56}>
                  <Play className="h-6 w-6 fill-current pl-0.5" />
                </ScallopedBadge>
              </div>
            </button>
          </section>
        )}

        {/* Smart Recommendations */}
        {shelves.map((shelf) =>
          shelf.items.length > 0 ? (
            <section key={shelf.title} className="mt-7">
              <h2 className="font-display mb-3 text-[19px] font-black">{shelf.title}</h2>
              <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
                {shelf.items.slice(0, 12).map((item, idx) => (
                  <button
                    key={`${item.url}-${idx}`}
                    type="button"
                    onClick={() => openMediaDetails(item.apiName, item.url, item)}
                    className="flex w-[112px] shrink-0 flex-col text-left active:scale-[0.97]"
                  >
                    <div className="aspect-[2/3] w-full overflow-hidden rounded-[18px] bg-black/40">
                      <ProxiedImage src={item.posterUrl} alt={item.name} className="h-full w-full object-cover" />
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[11.5px] font-semibold text-white/90">
                      {item.name}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          ) : null,
        )}
      </div>

      {/* Status Selector Sheet */}
      {statusSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70"
          onClick={() => setStatusSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full rounded-t-[32px] px-4 pt-4 pb-8 text-[var(--text-primary)]"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-extrabold">Save to Library</h3>
              <button
                type="button"
                onClick={() => setStatusSheetOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {STATUS_OPTIONS.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => void setLibraryStatus(st)}
                  className={`w-full rounded-2xl px-4 py-3 text-left text-sm ${
                    savedEntry?.status === st
                      ? 'bg-[var(--accent-brand-soft)] font-semibold text-[var(--accent-brand)]'
                      : 'bg-[var(--bg-control)] text-[var(--text-primary)]'
                  }`}
                >
                  {LIBRARY_STATUS_LABELS[st]}
                </button>
              ))}
              {savedEntry && (
                <button
                  type="button"
                  onClick={() => void setLibraryStatus(null)}
                  className="w-full rounded-2xl bg-red-500/15 px-4 py-3 text-left text-sm font-semibold text-red-400"
                >
                  Remove from Library
                </button>
              )}
              {collections.length > 0 && (
                <div className="mt-3 border-t border-[var(--border-hairline)] pt-3">
                  <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Add to List
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {collections.map((col) => (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => {
                          void addItemToCollection(col.id, {
                            apiName: details.apiName,
                            url: details.url,
                            name: details.name,
                            posterUrl: details.posterUrl,
                            tvType: details.tvType,
                            year: details.year,
                          });
                          setStatusSheetOpen(false);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-control)] px-3.5 py-2 text-xs font-semibold text-[var(--text-primary)] active:scale-95"
                      >
                        <FolderPlus className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
                        <span>
                          {col.emoji || '🎬'} {col.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {actorModal && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/75"
          onClick={() => setActorModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[75vh] w-full overflow-y-auto rounded-t-[32px] bg-[var(--bg-elevated)] p-5 text-[var(--text-primary)]"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-bold">{actorModal.name}</h3>
              <button
                type="button"
                onClick={() => setActorModal(null)}
                className="rounded-full bg-[var(--bg-control)] p-1.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {actorModal.summary || 'No biography available.'}
            </p>
          </div>
        </div>
      )}

      {castMedia && (
        <CastSheetModal media={castMedia} onClose={() => setCastMedia(null)} />
      )}
    </div>
  );
}
