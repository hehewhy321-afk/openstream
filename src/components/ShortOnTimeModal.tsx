import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, X } from 'lucide-react';
import * as api from '../api/tauri';
import { ScallopedBadge } from './ExpressivePrimitives';
import { ProxiedImage } from './ProxiedImage';
import { useApp } from '../context/AppContext';
import type { SearchItem } from '../types/cloudstream';
import { filterShortOnTimeItems, formatFinishTime } from '../utils/watchStats';

const MIN_MINS = 15;
const MAX_MINS = 180;
const STEP_MINS = 5;
const TICK_COUNT = Math.floor((MAX_MINS - MIN_MINS) / STEP_MINS) + 1;

export function ShortOnTimeModal() {
  const {
    shortOnTimeOpen,
    setShortOnTimeOpen,
    watchHistory,
    isKidsMode,
    openResumeModal,
    openUnifiedItem,
    openMediaDetails,
  } = useApp();

  const [minutes, setMinutes] = useState(40);
  const [catalog, setCatalog] = useState<SearchItem[]>([]);
  const rulerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!shortOnTimeOpen) return;
    let cancelled = false;
    api
      .getUnifiedHomeCatalog(isKidsMode)
      .then((res) => {
        if (cancelled) return;
        const gathered: SearchItem[] = [];
        const seen = new Set<string>();
        for (const s of res.sections) {
          for (const it of s.items) {
            if (!seen.has(it.url)) {
              seen.add(it.url);
              gathered.push(it);
            }
          }
        }
        setCatalog(gathered);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isKidsMode, shortOnTimeOpen]);

  const { resumeMatches, movieMatches } = useMemo(
    () => filterShortOnTimeItems(minutes, watchHistory, catalog),
    [catalog, minutes, watchHistory],
  );

  const finishClock = useMemo(() => formatFinishTime(minutes), [minutes]);

  const setFromClientX = (clientX: number) => {
    const el = rulerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    const raw = MIN_MINS + ratio * (MAX_MINS - MIN_MINS);
    const snapped = Math.round(raw / STEP_MINS) * STEP_MINS;
    setMinutes(Math.min(MAX_MINS, Math.max(MIN_MINS, snapped)));
  };

  if (!shortOnTimeOpen) return null;

  return (
    <div
      style={{
        paddingTop: 'calc(var(--cs-inset-top, 38px) + 12px)',
        paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 20px)',
      }}
      className="cs-sheet-up fixed inset-0 z-[75] flex flex-col overflow-hidden bg-[#2b1a0c] text-[#fff1e4]"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5">
        <h2 className="text-[26px] font-extrabold tracking-tight text-white">
          How long do you have?
        </h2>
        <button
          type="button"
          onClick={() => setShortOnTimeOpen(false)}
          aria-label="Close"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white active:scale-92"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        {/* Giant Scalloped Minute Dial */}
        <div className="mt-6 flex flex-col items-center">
          <ScallopedBadge bg="#7f3b07" color="#ffe5d0" size={168}>
            <div className="flex flex-col items-center text-center">
              <span className="text-[52px] font-black leading-none tracking-tight text-[#fff2e6]">
                {minutes}
              </span>
              <span className="mt-0.5 text-[13px] font-bold text-[#ffd6b5]">minutes</span>
              <span className="mt-0.5 text-[11px] font-medium text-[#ffbe8c]">
                Done by {finishClock}
              </span>
            </div>
          </ScallopedBadge>

          {/* Draggable Waveform Tick Ruler */}
          <div
            ref={rulerRef}
            role="slider"
            tabIndex={0}
            aria-label="Available minutes"
            aria-valuemin={MIN_MINS}
            aria-valuemax={MAX_MINS}
            aria-valuenow={minutes}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (e.buttons !== 1 && e.pointerType === 'mouse') return;
              setFromClientX(e.clientX);
            }}
            className="mt-7 flex h-16 w-full touch-none select-none items-center justify-between gap-[3px] px-1"
          >
            {Array.from({ length: TICK_COUNT }).map((_, i) => {
              const val = MIN_MINS + i * STEP_MINS;
              const dist = Math.abs(val - minutes);
              const hPct =
                dist === 0 ? 100 : dist <= 5 ? 76 : dist <= 10 ? 58 : dist <= 20 ? 40 : 24;
              const isSelected = val === minutes;
              const isPassed = val <= minutes;
              return (
                <div
                  key={val}
                  style={{
                    height: `${hPct}%`,
                    backgroundColor: isSelected
                      ? '#ffd7b8'
                      : isPassed
                        ? 'rgba(255, 198, 152, 0.85)'
                        : 'rgba(255, 255, 255, 0.16)',
                  }}
                  className="flex-1 rounded-full transition-all duration-100"
                />
              );
            })}
          </div>
          <div className="mt-1 flex w-full justify-between px-1 text-[11px] font-semibold text-[#d7b59a]">
            <span>15 min</span>
            <span>45 min</span>
            <span>1 h 30</span>
            <span>3 h</span>
          </div>
        </div>

        {/* Pick up where you left off */}
        <div className="mt-8">
          <h3 className="text-[19px] font-extrabold text-white">
            Pick up where you left off
          </h3>
          {resumeMatches.length === 0 ? (
            <p className="mt-2 rounded-2xl bg-white/5 px-4 py-3 text-xs text-white/70">
              No in-progress titles finish within {minutes} min — slide right to expand your window.
            </p>
          ) : (
            <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto pb-1">
              {resumeMatches.map(({ item, remainingMins }) => {
                const pct =
                  item.durationSecs > 0
                    ? Math.min(100, Math.round((item.positionSecs / item.durationSecs) * 100))
                    : 15;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setShortOnTimeOpen(false);
                      openResumeModal(item);
                    }}
                    className="relative w-[260px] shrink-0 overflow-hidden rounded-3xl bg-[#1b120b] text-left shadow-xl active:scale-[0.98]"
                  >
                    <div className="relative aspect-[16/9] w-full">
                      <ProxiedImage
                        src={item.posterUrl}
                        alt={item.title}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                      <div className="absolute right-3 bottom-3">
                        <ScallopedBadge bg="#ffcfad" color="#2b1a0c" size={44}>
                          <Play className="h-4 w-4 fill-current pl-0.5" />
                        </ScallopedBadge>
                      </div>
                      <div className="absolute bottom-3 left-3.5 right-16">
                        <p className="truncate text-[15px] font-extrabold text-white">
                          {item.title}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] font-medium text-white/80">
                          {item.episodeName || 'Resume'} · {remainingMins} min left
                        </p>
                      </div>
                    </div>
                    <div className="h-1 w-full bg-white/15">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full bg-[#ffbe8c]"
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Full picks that fit */}
        <div className="mt-7">
          <h3 className="text-[19px] font-extrabold text-white">
            {minutes >= 85 ? 'A whole movie' : 'Quick episodes'}
          </h3>
          {movieMatches.length === 0 ? (
            <p className="mt-2 rounded-2xl bg-white/5 px-4 py-3 text-xs text-white/70">
              Slide to 35+ min for episodes or 85+ min for a full movie.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-3 gap-2.5">
              {movieMatches.map((item) => (
                <button
                  key={item.url}
                  type="button"
                  onClick={() => {
                    setShortOnTimeOpen(false);
                    if (item.apiName === '__unified__') void openUnifiedItem(item);
                    else openMediaDetails(item.apiName, item.url, item);
                  }}
                  className="flex flex-col text-left active:scale-[0.97]"
                >
                  <div className="aspect-[2/3] w-full overflow-hidden rounded-2xl bg-black/40">
                    <ProxiedImage
                      src={item.posterUrl}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <p className="mt-1.5 line-clamp-1 text-[11.5px] font-semibold text-white">
                    {item.name}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
