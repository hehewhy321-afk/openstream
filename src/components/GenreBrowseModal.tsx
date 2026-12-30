import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import * as api from '../api/tauri';
import { ProxiedImage } from './ProxiedImage';
import { MOOD_CARDS } from '../mobile/MobileSearchPage';
import { useApp } from '../context/AppContext';
import type { SearchItem } from '../types/cloudstream';

export function GenreBrowseModal() {
  const { genreBrowse, setGenreBrowse, isKidsMode, openUnifiedItem, openMediaDetails } =
    useApp();
  const [movieItems, setMovieItems] = useState<SearchItem[]>([]);
  const [seriesItems, setSeriesItems] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!genreBrowse) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api.getGenreCatalog(genreBrowse.id, 'movie', isKidsMode).catch(() => []),
      api.getGenreCatalog(genreBrowse.id, 'series', isKidsMode).catch(() => []),
    ])
      .then(([movies, series]) => {
        if (cancelled) return;
        setMovieItems(movies);
        setSeriesItems(series);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [genreBrowse, isKidsMode]);

  if (!genreBrowse) return null;

  const moodDef = MOOD_CARDS.find((m) => m.id === genreBrowse.id);
  const allPrimary = genreBrowse.mediaType === 'series' ? seriesItems : movieItems;
  const allSecondary = genreBrowse.mediaType === 'series' ? movieItems : seriesItems;
  const heroItem = allPrimary[0] ?? allSecondary[0] ?? null;

  const openItem = (item: SearchItem) => {
    setGenreBrowse(null);
    if (item.apiName === '__unified__') void openUnifiedItem(item);
    else openMediaDetails(item.apiName, item.url, item);
  };

  const shelves = [
    { title: 'Popular right now', items: allPrimary.slice(0, 12) },
    { title: 'Big stories, big hearts', items: allSecondary.slice(0, 12) },
    { title: 'More to explore', items: [...allPrimary.slice(12), ...allSecondary.slice(12)].slice(0, 16) },
  ].filter((s) => s.items.length > 0);

  return (
    <div
      style={{ paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 16px)' }}
      className="cs-page-push-in fixed inset-0 z-[72] flex flex-col overflow-y-auto bg-[var(--bg-stage)] text-white"
    >
      {/* Editorial Full-Bleed Genre Hero Header (matches genre.jpg) */}
      <div className="relative min-h-[42vh] w-full shrink-0 overflow-hidden bg-black">
        {heroItem?.posterUrl && (
          <ProxiedImage
            src={heroItem.posterUrl}
            alt={heroItem.name}
            className="absolute inset-0 h-full w-full object-cover object-top"
          />
        )}
        <div
          style={{
            background: `linear-gradient(to top, var(--bg-stage) 2%, ${genreBrowse.color}99 45%, rgba(0,0,0,0.35) 100%)`,
          }}
          className="absolute inset-0"
        />
        <button
          type="button"
          onClick={() => setGenreBrowse(null)}
          aria-label="Back"
          style={{ top: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
          className="fixed left-4 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md active:scale-92"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <div className="relative z-10 flex min-h-[42vh] flex-col items-start justify-end px-5 pb-4">
          <h1
            style={{
              fontFamily: moodDef?.fontFamily ?? '"OpenStreamSans", sans-serif',
              color: '#f3e8ff',
            }}
            className="text-[52px] font-black leading-[0.95] drop-shadow-[0_6px_18px_rgba(0,0,0,0.7)]"
          >
            {genreBrowse.label}
          </h1>
          {heroItem && (
            <button
              type="button"
              onClick={() => openItem(heroItem)}
              className="mt-3 inline-flex items-center gap-2 rounded-full bg-black/45 px-4 py-2 text-xs font-bold text-white backdrop-blur-md active:scale-95"
            >
              <span className="max-w-[200px] truncate">{heroItem.name}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Curated Horizontal Editorial Shelves */}
      <div className="space-y-6 px-4 pt-3 pb-12">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-white/75">
            <Loader2 className="mb-2 h-7 w-7 animate-spin text-[#a8c7fa]" />
            <span className="text-xs">Curating {genreBrowse.label}...</span>
          </div>
        ) : shelves.length === 0 ? (
          <p className="py-20 text-center text-xs text-white/60">
            No titles found for {genreBrowse.label}.
          </p>
        ) : (
          shelves.map((shelf) => (
            <section key={shelf.title}>
              <h2 className="font-display mb-3 text-[21px] font-black text-white">
                {shelf.title}
              </h2>
              <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
                {shelf.items.map((item) => (
                  <button
                    key={item.url}
                    type="button"
                    onClick={() => openItem(item)}
                    className="flex w-[124px] shrink-0 flex-col text-left active:scale-[0.97]"
                  >
                    <div className="aspect-[2/3] w-full overflow-hidden rounded-[20px] bg-black/40 shadow-lg">
                      <ProxiedImage
                        src={item.posterUrl}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[12px] font-bold leading-tight text-white/95">
                      {item.name}
                    </p>
                  </button>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
