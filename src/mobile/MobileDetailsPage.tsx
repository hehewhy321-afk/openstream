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
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { CastSheetModal, type CastMediaPayload } from '../components/CastSheetModal';
import { WavyProgressBar } from '../components/ExpressivePrimitives';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import type {
  ActorBioResult,
  EnrichedMediaMetadata,
  LibraryStatus,
  MediaDetails,
  RecommendationShelf,
} from '../types/cloudstream';
import { extractArtworkPalette, type ArtworkPalette } from '../utils/artworkColor';
import { extractErrorMessage, LIBRARY_STATUS_LABELS } from '../utils/format';

interface MobileDetailsPageProps {
  apiName: string;
  url: string;
}

const STATUS_OPTIONS: LibraryStatus[] = [
  'watching',
  'completed',
  'on_hold',
  'dropped',
  'plan_to_watch',
  'favorite',
];

const detailsScrollCache = new Map<string, number>();

export function MobileDetailsPage({ apiName, url }: MobileDetailsPageProps) {
  const {
    goBack,
    library,
    watchHistory,
    collections,
    addItemToCollection,
    refreshLibrary,
    openResumeModal,
    openMediaDetails,
    isKidsMode,
    settings,
    notify,
  } = useApp();

  const [details, setDetails] = useState<MediaDetails | null>(null);
  const [meta, setMeta] = useState<EnrichedMediaMetadata | null>(null);
  const [shelves, setShelves] = useState<RecommendationShelf[]>([]);
  const [palette, setPalette] = useState<ArtworkPalette | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [plotExpanded, setPlotExpanded] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [episodeFilter, setEpisodeFilter] = useState('');
  const [episodeSortDesc, setEpisodeSortDesc] = useState(false);
  const [statusSheetOpen, setStatusSheetOpen] = useState(false);
  const [actorModal, setActorModal] = useState<ActorBioResult | null>(null);
  const [castMedia, setCastMedia] = useState<CastMediaPayload | null>(null);
  const [castBusy, setCastBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollKey = `${apiName}::${url}`;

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
    setLoading(true);
    setDetails(null);
    setMeta(null);
    setShelves([]);
    setLogoFailed(false);

    api
      .getMediaDetails(apiName, url)
      .then((res) => {
        if (cancelled) return;
        setDetails(res);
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
            if (!cancelled) setMeta(m);
          })
          .catch(() => {});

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
            if (!cancelled && Array.isArray(s)) setShelves(s);
          })
          .catch(() => {});
      })
      .catch((err) => {
        if (!cancelled) notify(extractErrorMessage(err), 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [apiName, isKidsMode, notify, url]);

  // Dynamic artwork palette
  useEffect(() => {
    const src = meta?.backdropUrl || details?.backgroundPosterUrl || details?.posterUrl;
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
  }, [details?.backgroundPosterUrl, details?.posterUrl, meta?.backdropUrl, settings.dynamicArtworkColor]);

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

  const handlePlay = (episodeIndex?: number) => {
    if (!details) return;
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
    const map = new Map<string, number>();
    for (const wp of watchHistory) {
      if (wp.apiName === apiName && wp.mediaUrl === url && wp.durationSecs > 0) {
        map.set(wp.episodeData, Math.min(100, Math.max(0, Math.round((wp.positionSecs / wp.durationSecs) * 100))));
      }
    }
    return map;
  }, [apiName, url, watchHistory]);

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
  const bg = palette?.bg ?? 'var(--bg-stage)';
  const surface = palette?.surface ?? 'rgba(255,255,255,0.1)';
  const accent = palette?.accent ?? 'var(--accent-brand)';
  const accentFg = palette?.accentFg ?? 'var(--accent-brand-fg,#14171C)';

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
    !isMovie ? `${seasons.length} season${seasons.length === 1 ? '' : 's'}` : details.durationMinutes ? `${details.durationMinutes} min` : null,
    details.apiName,
  ].filter(Boolean);

  return (
    <div
      ref={scrollRef}
      style={{ backgroundColor: palette ? bg : undefined }}
      onScroll={(e) => detailsScrollCache.set(scrollKey, e.currentTarget.scrollTop)}
      className="cs-artwork-bg relative h-full w-full overflow-y-auto bg-[var(--bg-stage)] pb-28 text-white"
    >
      {/* Floating Back & Share buttons */}
      <div
        style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
        className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between px-4"
      >
        <button
          type="button"
          onClick={goBack}
          aria-label="Back"
          className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md active:scale-92"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => void handleShare()}
          aria-label="Share"
          className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-md active:scale-92"
        >
          <Share2 className="h-5 w-5" />
        </button>
      </div>

      {/* Full-bleed vertical hero artwork dissolving into palette */}
      <div className="keep-dark-overlay relative min-h-[52vh] w-full overflow-hidden">
        <ProxiedImage
          src={backdropSrc}
          alt={details.name}
          className="absolute inset-0 h-full w-full object-cover object-top"
        />
        <div
          style={{
            background: palette
              ? `linear-gradient(to top, ${palette.bg} 2%, rgba(${palette.bgRgb}, 0.72) 45%, transparent 100%)`
              : 'linear-gradient(to top, var(--bg-stage) 2%, rgba(0,0,0,0.65) 45%, transparent 100%)',
          }}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-56"
        />
        <div className="relative z-10 flex min-h-[52vh] flex-col items-center justify-end px-6 pb-3 text-center">
          {meta?.logoUrl && !logoFailed ? (
            <img
              src={meta.logoUrl}
              alt={details.name}
              onError={() => setLogoFailed(true)}
              className="mb-2 max-h-24 max-w-[82%] object-contain drop-shadow-[0_6px_22px_rgba(0,0,0,0.85)]"
            />
          ) : (
            <h1 className="mb-2 text-[32px] font-black leading-tight tracking-tight text-white drop-shadow-lg">
              {details.name}
            </h1>
          )}
          <p className="text-[12.5px] font-semibold text-white/85">
            {metaParts.join(' · ')}
          </p>
        </div>
      </div>

      <div className="px-4 pt-3">
        {/* Giant Full-width Expressive Resume / Watch CTA */}
        <button
          type="button"
          onClick={() => handlePlay(undefined)}
          style={{ backgroundColor: accent, color: accentFg }}
          className="flex w-full items-center gap-4 rounded-[30px] px-5 py-4 text-left shadow-xl transition-transform active:scale-[0.98]"
        >
          <Play className="h-6 w-6 shrink-0 fill-current" />
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-black leading-tight">
              {latestProgress ? 'Keep watching' : isMovie ? 'Watch movie' : `Play Episode ${details.episodes[0]?.episode ?? 1}`}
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
              style={{ backgroundColor: savedEntry ? accent : surface, color: savedEntry ? accentFg : '#fff' }}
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
            <span style={{ backgroundColor: surface }} className="flex h-13 w-13 items-center justify-center rounded-full text-white">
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
              <span style={{ backgroundColor: surface }} className="flex h-13 w-13 items-center justify-center rounded-full text-white">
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
            <span style={{ backgroundColor: surface }} className="flex h-13 w-13 items-center justify-center rounded-full text-white">
              {castBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Cast className="h-5 w-5" />}
            </span>
            <span className="text-[11px] font-semibold text-white/85">Cast</span>
          </button>
        </div>

        {/* Plot */}
        {(details.plot || meta?.description) && (
          <p
            onClick={() => setPlotExpanded((v) => !v)}
            className={`mt-5 text-[14px] leading-relaxed text-white/85 ${
              plotExpanded ? '' : 'line-clamp-4'
            }`}
          >
            {details.plot || meta?.description}
          </p>
        )}

        {/* Genre Chips */}
        {genres.length > 0 && (
          <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto">
            {genres.map((g) => (
              <span
                key={g}
                style={{ backgroundColor: surface }}
                className="shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white/90"
              >
                {g}
              </span>
            ))}
          </div>
        )}

        {/* Cast Row */}
        {(settings.showCastInDetails ?? true) && castList.length > 0 && (
          <div className="no-scrollbar mt-6 flex gap-3.5 overflow-x-auto pb-1">
            {castList.map((actor) => (
              <button
                key={actor.name}
                type="button"
                onClick={() =>
                  void api
                    .getActorBio(actor.name)
                    .then((bio) => setActorModal(bio))
                    .catch(() => {})
                }
                className="flex w-[76px] shrink-0 flex-col items-center text-center"
              >
                <div style={{ backgroundColor: surface }} className="h-[66px] w-[66px] overflow-hidden rounded-full">
                  {actor.imageUrl ? (
                    <ProxiedImage src={actor.imageUrl} alt={actor.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-sm font-bold text-white/70">
                      {actor.name.slice(0, 1)}
                    </div>
                  )}
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] font-semibold leading-tight text-white">
                  {actor.name}
                </p>
              </button>
            ))}
          </div>
        )}

        {/* Episodes with Wavy Progress Bars */}
        {!isMovie && details.episodes.length > 0 && (
          <div className="mt-7">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-[20px] font-black">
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
                const epPct = progressByEpData.get(ep.data) ?? 0;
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
                        {epPct > 0 && (
                          <div className="mt-1.5">
                            <WavyProgressBar percent={epPct} color={accent} height={8} />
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
                      aria-label={`Download ${ep.name || `Episode ${idx + 1}`}`}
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

        {/* Smart Recommendations */}
        {shelves.map((shelf) =>
          shelf.items.length > 0 ? (
            <section key={shelf.title} className="mt-7">
              <h2 className="mb-3 text-[19px] font-black">{shelf.title}</h2>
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
