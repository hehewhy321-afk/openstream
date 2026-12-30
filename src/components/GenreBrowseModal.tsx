import { useEffect, useState } from 'react';
import { ArrowLeft, Loader2 } from 'lucide-react';
import * as api from '../api/tauri';
import { ProxiedImage } from './ProxiedImage';
import { useApp } from '../context/AppContext';
import type { SearchItem } from '../types/cloudstream';

export function GenreBrowseModal() {
  const { genreBrowse, setGenreBrowse, isKidsMode, openUnifiedItem, openMediaDetails } =
    useApp();
  const [mediaType, setMediaType] = useState<'movie' | 'series'>('movie');
  const [items, setItems] = useState<SearchItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!genreBrowse) return;
    const initial = genreBrowse.mediaType ?? (genreBrowse.id === 'Anime' ? 'series' : 'movie');
    setMediaType(initial);
  }, [genreBrowse]);

  useEffect(() => {
    if (!genreBrowse) return;
    let cancelled = false;
    setLoading(true);
    api
      .getGenreCatalog(genreBrowse.id, mediaType, isKidsMode)
      .then((res) => {
        if (!cancelled) setItems(res);
      })
      .catch(() => {
        if (!cancelled) setItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [genreBrowse, isKidsMode, mediaType]);

  if (!genreBrowse) return null;

  return (
    <div
      style={{
        paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)',
        paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 16px)',
      }}
      className="cs-page-push-in fixed inset-0 z-[72] flex flex-col overflow-hidden bg-[var(--bg-stage)] text-[var(--text-primary)]"
    >
      <div
        style={{
          background: `linear-gradient(180deg, ${genreBrowse.color}55 0%, transparent 100%)`,
        }}
        className="shrink-0 px-4 pb-3"
      >
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setGenreBrowse(null)}
            aria-label="Back"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white active:scale-92"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="text-[28px] font-black tracking-tight text-white">
            {genreBrowse.label}
          </h1>
        </div>
        <div className="mt-3 flex gap-2">
          {(['movie', 'series'] as const).map((mt) => {
            const active = mediaType === mt;
            return (
              <button
                key={mt}
                type="button"
                onClick={() => setMediaType(mt)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold ${
                  active
                    ? 'bg-white text-[#14171C]'
                    : 'bg-white/15 text-white/90'
                }`}
              >
                {mt === 'movie' ? 'Movies' : 'Series'}
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-10">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-[var(--text-secondary)]">
            <Loader2 className="mb-2 h-7 w-7 animate-spin text-[var(--accent-brand)]" />
            <span className="text-xs">Loading {genreBrowse.label}...</span>
          </div>
        ) : items.length === 0 ? (
          <p className="py-20 text-center text-xs text-[var(--text-muted)]">
            No titles found for {genreBrowse.label}.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2.5 pt-2">
            {items.map((item) => (
              <button
                key={item.url}
                type="button"
                onClick={() => {
                  setGenreBrowse(null);
                  if (item.apiName === '__unified__') void openUnifiedItem(item);
                  else openMediaDetails(item.apiName, item.url, item);
                }}
                className="flex flex-col text-left active:scale-[0.97]"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-2xl bg-[var(--bg-card)]">
                  <ProxiedImage
                    src={item.posterUrl}
                    alt={item.name}
                    className="h-full w-full object-cover"
                  />
                  {item.rating ? (
                    <span className="keep-dark-overlay absolute right-1.5 bottom-1.5 rounded-md bg-black/80 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-300">
                      ★ {item.rating.toFixed(1)}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11.5px] font-semibold leading-tight text-[var(--text-primary)]">
                  {item.name}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
