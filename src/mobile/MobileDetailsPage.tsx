import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Bookmark,
  Cast,
  Download,
  FolderPlus,
  Globe,
  Heart,
  Loader2,
  Play,
  Search,
  Share2,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { CastSheetModal, type CastMediaPayload } from '../components/CastSheetModal';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import type {
  ActorBioResult,
  EnrichedMediaMetadata,
  LibraryStatus,
  MediaDetails,
  RecommendationShelf,
} from '../types/cloudstream';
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
    setActiveTab,
    isKidsMode,
    settings,
    notify,
  } = useApp();

  const [details, setDetails] = useState<MediaDetails | null>(null);
  const [meta, setMeta] = useState<EnrichedMediaMetadata | null>(null);
  const [shelves, setShelves] = useState<RecommendationShelf[]>([]);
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

  // Restore saved scroll position when returning to this Details screen.
  useEffect(() => {
    if (!details) return;
    const saved = detailsScrollCache.get(scrollKey);
    if (saved && scrollRef.current) {
      requestAnimationFrame(() => {
        if (scrollRef.current) scrollRef.current.scrollTop = saved;
      });
    }
  }, [details, scrollKey]);

  // Register Details sub-back handler so Back closes actor modal / status sheet first.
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

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setDetails(null);
    setMeta(null);
    setShelves([]);

    api
      .getMediaDetails(apiName, url)
      .then((res) => {
        if (cancelled) return;
        setDetails(res);
        const firstSeason = res.episodes.find((e) => e.season != null)?.season ?? 1;
        setSelectedSeason(firstSeason);

        const imdbId =
          res.externalIds?.imdb ?? res.externalIds?.imdbid ?? undefined;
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
        const pct = Math.min(100, Math.max(0, Math.round((wp.positionSecs / wp.durationSecs) * 100)));
        map.set(wp.episodeData, pct);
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
          className="flex items-center px-3 pb-2"
        >
          <button
            type="button"
            onClick={goBack}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)]"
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
  const ratingText = details.rating ? `${details.rating.toFixed(1)}/10.0` : null;

  return (
    <div
      ref={scrollRef}
      onScroll={(e) => {
        detailsScrollCache.set(scrollKey, e.currentTarget.scrollTop);
      }}
      className="relative h-full w-full overflow-y-auto bg-[var(--bg-stage)] pb-24 text-[var(--text-primary)]"
    >
      {/* Top Action Bar */}
      <div
        style={{
          paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)',
          backgroundColor: 'color-mix(in srgb, var(--bg-stage) 85%, transparent)',
        }}
        className="sticky top-0 z-30 flex items-center justify-between px-2.5 pb-2 backdrop-blur-md"
      >
        <button
          type="button"
          onClick={goBack}
          aria-label="Back"
          className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] active:bg-[var(--bg-control)]"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={castBusy}
            onClick={() => void handleOpenCast()}
            aria-label="Cast"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] active:bg-[var(--bg-control)] disabled:opacity-50"
          >
            {castBusy ? (
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-brand)]" />
            ) : (
              <Cast className="h-5 w-5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void setLibraryStatus(savedEntry?.status === 'favorite' ? null : 'favorite')}
            aria-label="Favorite"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] active:bg-[var(--bg-control)]"
          >
            <Heart
              className={`h-5 w-5 ${
                savedEntry?.status === 'favorite' ? 'fill-rose-500 text-rose-500' : ''
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label="Share"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] active:bg-[var(--bg-control)]"
          >
            <Share2 className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              try {
                window.open(details.url, '_blank', 'noopener,noreferrer');
              } catch {
                // ignore
              }
            }}
            aria-label="Open source URL"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] active:bg-[var(--bg-control)]"
          >
            <Globe className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('search')}
            aria-label="Search"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] active:bg-[var(--bg-control)]"
          >
            <Search className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Edge-to-edge 16:9 backdrop */}
      <div className="keep-dark-overlay relative aspect-[16/10] w-full overflow-hidden bg-[var(--bg-card)]">
        <ProxiedImage
          src={backdropSrc}
          alt={details.name}
          className="h-full w-full object-cover"
        />
        <div
          style={{
            background: 'linear-gradient(to top, var(--bg-stage) 0%, transparent 100%)',
          }}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20"
        />
      </div>

      {/* Title, Meta & Plot */}
      <div className="px-4 pt-2">
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          {details.name}
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
          <span className="rounded-md bg-[var(--bg-control)] px-2 py-0.5 font-semibold text-[var(--text-primary)]">
            {details.apiName}
          </span>
          <span>{isMovie ? 'Movie' : 'Series'}</span>
          {details.year && <span>{details.year}</span>}
          {settings.showRatings && ratingText && (
            <span className="text-[var(--accent-brand)] font-semibold">{ratingText}</span>
          )}
        </div>

        {(details.plot || meta?.description) && (
          <p
            onClick={() => setPlotExpanded((v) => !v)}
            className={`mt-3 text-[13px] leading-relaxed text-[var(--text-secondary)] ${
              plotExpanded ? '' : 'line-clamp-4'
            }`}
          >
            {details.plot || meta?.description}
          </p>
        )}

        {/* Circular Cast Row */}
        {(settings.showCastInDetails ?? true) && castList.length > 0 && (
          <div className="no-scrollbar mt-5 flex gap-3.5 overflow-x-auto pb-1">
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
                className="flex w-[78px] shrink-0 flex-col items-center text-center"
              >
                <div className="h-[68px] w-[68px] overflow-hidden rounded-full bg-[var(--bg-control)]">
                  {actor.imageUrl ? (
                    <ProxiedImage
                      src={actor.imageUrl}
                      alt={actor.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-sm font-bold text-[var(--text-muted)]">
                      {actor.name.slice(0, 1)}
                    </div>
                  )}
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] font-semibold leading-tight text-[var(--text-primary)]">
                  {actor.name}
                </p>
                {actor.role && (
                  <p className="line-clamp-1 text-[10px] text-[var(--text-muted)]">
                    {actor.role}
                  </p>
                )}
              </button>
            ))}
          </div>
        )}

        {/* Genre Pills */}
        {genres.length > 0 && (
          <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto">
            {genres.map((g) => (
              <span
                key={g}
                className="shrink-0 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-card)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
              >
                {g}
              </span>
            ))}
          </div>
        )}

        {/* Primary Play & Download Buttons */}
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => handlePlay(isMovie ? undefined : 0)}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-brand)] px-3 text-sm font-bold text-[var(--accent-brand-fg,#14171C)] transition-transform active:scale-[0.98]"
          >
            <Play className="h-4 w-4 shrink-0 fill-[var(--accent-brand-fg,#14171C)]" />
            <span className="truncate">
              {isMovie ? 'Play Movie' : `Play Ep ${details.episodes[0]?.episode ?? 1}`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleDownload(isMovie ? undefined : 0)}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--bg-card)] px-3 text-sm font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)] transition-transform active:scale-[0.98]"
          >
            <Download className="h-4 w-4 shrink-0 text-[var(--accent-brand)]" />
            <span>Download</span>
          </button>
        </div>

        {(settings.showTrailers ?? true) && details.trailerUrl && (
          <button
            type="button"
            onClick={() => {
              try {
                window.open(details.trailerUrl!, '_blank', 'noopener,noreferrer');
              } catch {
                notify('Could not open trailer URL', 'error');
              }
            }}
            className="mt-2.5 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--bg-control)] text-xs font-semibold text-[var(--text-primary)] active:scale-[0.98]"
          >
            <Play className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
            Watch Trailer
          </button>
        )}

        {/* Episodes List for TV Series */}
        {!isMovie && details.episodes.length > 0 && (
          <div className="mt-6">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-base font-bold">
                Episodes ({seasonEpisodes.length})
              </h2>
              <div className="flex items-center gap-1.5">
                {details.episodes.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setEpisodeSortDesc((v) => !v)}
                    aria-label="Reverse episode order"
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-control)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-primary)]"
                  >
                    <ArrowUpDown className="h-3 w-3 text-[var(--accent-brand)]" />
                    {episodeSortDesc ? 'Newest' : 'Oldest'}
                  </button>
                )}
                {seasons.length > 1 && (
                  <select
                    value={selectedSeason}
                    onChange={(e) => setSelectedSeason(Number(e.target.value))}
                    className="rounded-lg bg-[var(--bg-control)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] focus:outline-none"
                  >
                    {seasons.map((s) => (
                      <option key={s} value={s}>
                        Season {s}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            {details.episodes.length > 5 && (
              <div className="relative mb-2.5">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                <input
                  type="search"
                  value={episodeFilter}
                  onChange={(e) => setEpisodeFilter(e.target.value)}
                  placeholder="Filter episodes by number or title..."
                  className="h-9 w-full rounded-full bg-[var(--bg-control)] pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
                />
              </div>
            )}
            <div className="space-y-2">
              {seasonEpisodes.map(({ ep, idx }) => {
                const epPct = progressByEpData.get(ep.data) ?? 0;
                return (
                <div
                  key={`${ep.data}-${idx}`}
                  className="flex w-full items-center gap-2.5 rounded-2xl bg-[var(--bg-card)] p-2.5 ring-1 ring-[var(--border-hairline)]"
                >
                  <button
                    type="button"
                    onClick={() => handlePlay(idx)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-80"
                  >
                    <div className="keep-dark-overlay relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-[var(--bg-control)]">
                      <ProxiedImage
                        src={ep.posterUrl || details.posterUrl}
                        alt={ep.name || `Ep ${ep.episode ?? idx + 1}`}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                        <Play className="h-4 w-4 fill-white text-white" />
                      </span>
                      {epPct > 0 && (
                        <div className="absolute inset-x-0 bottom-0 h-1 bg-black/50">
                          <div
                            className="h-full bg-[var(--accent-brand)]"
                            style={{ width: `${epPct}%` }}
                          />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[var(--text-primary)]">
                        {ep.episode != null ? `${ep.episode}. ` : ''}
                        {ep.name || `Episode ${idx + 1}`}
                      </p>
                      {ep.description && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                          {ep.description}
                        </p>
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
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-95 active:bg-[var(--accent-brand-soft)]"
                  >
                    <Download className="h-4 w-4 text-[var(--accent-brand)]" />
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
            <section key={shelf.title} className="mt-6">
              <h2 className="mb-2.5 text-base font-bold">{shelf.title}</h2>
              <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
                {shelf.items.slice(0, 12).map((item, idx) => (
                  <button
                    key={`${item.url}-${idx}`}
                    type="button"
                    onClick={() => openMediaDetails(item.apiName, item.url, item)}
                    className="flex w-[108px] shrink-0 flex-col text-left"
                  >
                    <div className="aspect-[2/3] w-full overflow-hidden rounded-xl bg-[var(--bg-card)]">
                      <ProxiedImage
                        src={item.posterUrl}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-primary)]">
                      {item.name}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          ) : null,
        )}
      </div>

      {/* Floating bottom-right Status/Bookmark pill */}
      <button
        type="button"
        onClick={() => setStatusSheetOpen(true)}
        className="liquid-glass-pill fixed right-4 bottom-5 z-30 inline-flex items-center gap-2 rounded-full px-4 py-3 text-xs font-semibold text-[var(--text-primary)]"
      >
        <Bookmark
          className={`h-4 w-4 ${savedEntry ? 'fill-[var(--accent-brand)] text-[var(--accent-brand)]' : ''}`}
        />
        <span>
          {savedEntry ? LIBRARY_STATUS_LABELS[savedEntry.status] : 'Save'}
        </span>
      </button>

      {/* Status selector sheet */}
      {statusSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70"
          onClick={() => setStatusSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full rounded-t-3xl px-4 pt-4 pb-8 text-[var(--text-primary)]"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">Watch Status</h3>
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
              {collections.length > 0 && details && (
                <div className="mt-3 border-t border-[var(--border-hairline)] pt-3">
                  <p className="mb-2 px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    Add to Collection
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

      {/* Actor Bio modal */}
      {actorModal && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/75"
          onClick={() => setActorModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[75vh] w-full overflow-y-auto rounded-t-3xl bg-[var(--bg-elevated)] p-5 text-[var(--text-primary)]"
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
