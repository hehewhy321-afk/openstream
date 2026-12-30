import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Dices, Info, Loader2, Play, X } from 'lucide-react';
import * as api from '../api/tauri';
import { ProxiedImage } from './ProxiedImage';
import { useApp } from '../context/AppContext';
import type { SearchItem } from '../types/cloudstream';
import { extractArtworkPalette, type ArtworkPalette } from '../utils/artworkColor';

type DecideFilter = 'all' | 'movie' | 'series';

export function SurpriseMeModal() {
  const {
    surpriseMeOpen,
    setSurpriseMeOpen,
    activeProvider,
    library,
    settings,
    isKidsMode,
    openMediaDetails,
    openUnifiedItem,
  } = useApp();

  const [filter, setFilter] = useState<DecideFilter>('all');
  const [pool, setPool] = useState<SearchItem[]>([]);
  const [deckIndex, setDeckIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [palette, setPalette] = useState<ArtworkPalette | null>(null);
  const [dragX, setDragX] = useState(0);
  const touchStartRef = useRef<number | null>(null);

  useEffect(() => {
    if (!surpriseMeOpen) return;
    let cancelled = false;
    setLoading(true);
    setDeckIndex(0);

    const loadPool = async () => {
      const gathered: SearchItem[] = library.map((l) => ({
        name: l.name,
        url: l.url,
        apiName: l.apiName,
        tvType: l.tvType ?? 'Movie',
        posterUrl: l.posterUrl,
      }));
      try {
        const unified = await api.getUnifiedHomeCatalog(isKidsMode);
        for (const s of unified.sections) gathered.push(...s.items);
      } catch {
        // ignore
      }
      if (gathered.length < 8 && activeProvider) {
        try {
          const home = await api.getHomePage(activeProvider, 1);
          for (const s of home.sections) gathered.push(...s.items);
        } catch {
          // ignore
        }
      }
      if (cancelled) return;
      const dedup = new Map<string, SearchItem>();
      for (const it of gathered) {
        if (!dedup.has(it.url) && it.posterUrl) dedup.set(it.url, it);
      }
      const list = Array.from(dedup.values()).sort(() => Math.random() - 0.5);
      setPool(list);
      setLoading(false);
    };
    void loadPool();
    return () => {
      cancelled = true;
    };
  }, [activeProvider, isKidsMode, library, surpriseMeOpen]);

  const filteredPool = useMemo(() => {
    if (filter === 'all') return pool;
    return pool.filter((it) => {
      const t = (it.tvType || '').toLowerCase();
      if (filter === 'series') {
        return t.includes('series') || t.includes('tv') || t.includes('anime') || t.includes('drama');
      }
      return t.includes('movie') || (!t.includes('series') && !t.includes('tv'));
    });
  }, [filter, pool]);

  const activePick = filteredPool.length > 0 ? filteredPool[deckIndex % filteredPool.length] : null;
  const nextPick =
    filteredPool.length > 1 ? filteredPool[(deckIndex + 1) % filteredPool.length] : null;
  const thirdPick =
    filteredPool.length > 2 ? filteredPool[(deckIndex + 2) % filteredPool.length] : null;

  useEffect(() => {
    if (!surpriseMeOpen || !activePick?.posterUrl || !(settings.dynamicArtworkColor ?? true)) {
      setPalette(null);
      return;
    }
    let cancelled = false;
    extractArtworkPalette(activePick.posterUrl)
      .then((p) => {
        if (!cancelled) setPalette(p);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activePick?.posterUrl, settings.dynamicArtworkColor, surpriseMeOpen]);

  const nextCard = useCallback(() => {
    setDragX(0);
    setDeckIndex((prev) => prev + 1);
  }, []);

  const handleOpen = () => {
    if (!activePick) return;
    setSurpriseMeOpen(false);
    if (activePick.apiName === '__unified__') {
      void openUnifiedItem(activePick);
    } else {
      openMediaDetails(activePick.apiName, activePick.url, activePick);
    }
  };

  if (!surpriseMeOpen) return null;

  const bg = palette?.bg ?? '#151910';
  const surface = palette?.surface ?? '#25291e';
  const accent = palette?.accent ?? '#dce69c';
  const accentFg = palette?.accentFg ?? '#181c0c';

  return (
    <div
      style={{
        backgroundColor: bg,
        paddingTop: 'calc(var(--cs-inset-top, 38px) + 12px)',
        paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 20px)',
      }}
      className="cs-artwork-bg cs-sheet-up fixed inset-0 z-[75] flex flex-col px-5 text-white"
    >
      {/* Top Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-[28px] font-extrabold tracking-tight text-white">
          can&apos;t decide?
        </h2>
        <button
          type="button"
          onClick={() => setSurpriseMeOpen(false)}
          aria-label="Close"
          style={{ backgroundColor: surface }}
          className="flex h-10 w-10 items-center justify-center rounded-full text-white/90 active:scale-92"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Segmented Filter */}
      <div className="mt-4 flex items-center gap-1.5 rounded-full p-1" style={{ backgroundColor: surface }}>
        {(
          [
            { id: 'all', label: 'Anything' },
            { id: 'movie', label: 'A movie' },
            { id: 'series', label: 'A series' },
          ] as const
        ).map((opt) => {
          const active = filter === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setFilter(opt.id);
                setDeckIndex(0);
              }}
              style={active ? { backgroundColor: accent, color: accentFg } : undefined}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-xs font-bold transition-colors ${
                active ? 'shadow-sm' : 'text-white/80'
              }`}
            >
              {active && <Check className="h-3.5 w-3.5 stroke-[2.8]" />}
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Stacked Card Deck */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center py-5">
        {loading ? (
          <div className="flex flex-col items-center gap-3 text-white/75">
            <Loader2 className="h-8 w-8 animate-spin" style={{ color: accent }} />
            <span className="text-sm font-medium">Shuffling picks for you...</span>
          </div>
        ) : !activePick ? (
          <p className="max-w-[260px] text-center text-sm text-white/70">
            No matching titles found yet. Install an extension or switch the filter above.
          </p>
        ) : (
          <>
            <div
              onTouchStart={(e) => {
                touchStartRef.current = e.touches[0].clientX;
              }}
              onTouchMove={(e) => {
                if (touchStartRef.current == null) return;
                setDragX(e.touches[0].clientX - touchStartRef.current);
              }}
              onTouchEnd={() => {
                if (Math.abs(dragX) > 75) nextCard();
                else setDragX(0);
                touchStartRef.current = null;
              }}
              className="relative flex w-full max-w-[290px] items-center justify-center"
              style={{ aspectRatio: '2 / 3', maxHeight: '46vh' }}
            >
              {thirdPick && (
                <div className="absolute inset-0 scale-[0.88] -rotate-6 overflow-hidden rounded-[28px] bg-black/40 opacity-55 shadow-xl">
                  <ProxiedImage
                    src={thirdPick.posterUrl}
                    alt={thirdPick.name}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              {nextPick && (
                <div className="absolute inset-0 scale-[0.94] rotate-4 overflow-hidden rounded-[28px] bg-black/40 opacity-80 shadow-xl">
                  <ProxiedImage
                    src={nextPick.posterUrl}
                    alt={nextPick.name}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}
              <div
                style={{
                  transform: `translate3d(${dragX}px, 0, 0) rotate(${dragX * 0.04}deg)`,
                  transition: touchStartRef.current == null ? 'transform 220ms ease-out' : 'none',
                }}
                className="relative z-10 h-full w-full overflow-hidden rounded-[30px] bg-black/50 shadow-2xl ring-1 ring-white/15"
              >
                <ProxiedImage
                  src={activePick.posterUrl}
                  alt={activePick.name}
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            <div className="mt-6 text-center">
              <h3 className="line-clamp-2 text-[24px] font-extrabold leading-tight tracking-tight text-white">
                {activePick.name}
              </h3>
              <p className="mt-1.5 text-xs font-medium text-white/70">
                {activePick.tvType || 'Movie'}
                {activePick.year ? ` · ${activePick.year}` : ''}
                {activePick.rating ? ` · ★ ${activePick.rating.toFixed(1)}` : ''}
              </p>
            </div>

            <div className="mt-6 flex w-full max-w-[340px] flex-col gap-2.5">
              <button
                type="button"
                onClick={handleOpen}
                style={{ backgroundColor: accent, color: accentFg }}
                className="flex w-full items-center justify-center gap-2 rounded-full py-4 text-[15px] font-extrabold shadow-lg transition-transform active:scale-[0.98]"
              >
                <Play className="h-5 w-5 fill-current" />
                Play this
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={nextCard}
                  style={{ backgroundColor: surface }}
                  className="flex flex-[1.5] items-center justify-center gap-2 rounded-full py-3.5 text-xs font-bold text-white/95 active:scale-[0.98]"
                >
                  <Dices className="h-4 w-4" />
                  nah, something else
                </button>
                <button
                  type="button"
                  onClick={handleOpen}
                  style={{ backgroundColor: surface }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-full py-3.5 text-xs font-bold text-white/95 active:scale-[0.98]"
                >
                  <Info className="h-4 w-4" />
                  About
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
