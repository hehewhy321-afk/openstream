import { RotateCcw, SlidersHorizontal, Sparkles, X } from 'lucide-react';

export interface HomeFilterState {
  contentType: string;
  genres: string[];
  qualities: string[];
  hideCam: boolean;
  audio: string;
  minYear: number | null;
  maxYear: number | null;
  minRating: number | null;
  sortBy: 'default' | 'rating_desc' | 'year_desc' | 'year_asc' | 'quality_desc' | 'title_asc';
}

export const DEFAULT_HOME_FILTER: HomeFilterState = {
  contentType: 'all',
  genres: [],
  qualities: [],
  hideCam: false,
  audio: 'all',
  minYear: null,
  maxYear: null,
  minRating: null,
  sortBy: 'default',
};

export function countActiveHomeFilters(f: HomeFilterState): number {
  let n = 0;
  if (f.contentType !== 'all') n += 1;
  n += f.genres.length;
  n += f.qualities.length;
  if (f.hideCam) n += 1;
  if (f.audio !== 'all') n += 1;
  if (f.minYear !== null) n += 1;
  if (f.maxYear !== null) n += 1;
  if (f.minRating !== null) n += 1;
  if (f.sortBy !== 'default') n += 1;
  return n;
}

const CONTENT_TYPES = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'series', label: 'Series' },
  { id: 'anime', label: 'Anime' },
  { id: 'cartoon', label: 'Cartoons' },
  { id: 'asian', label: 'Asian Drama' },
];

const SORT_OPTIONS: Array<{ id: HomeFilterState['sortBy']; label: string }> = [
  { id: 'default', label: 'Default' },
  { id: 'rating_desc', label: 'Top Rated' },
  { id: 'year_desc', label: 'Newest' },
  { id: 'year_asc', label: 'Oldest' },
  { id: 'quality_desc', label: 'Best Quality' },
  { id: 'title_asc', label: 'A–Z' },
];

const GENRES = [
  'Action',
  'Sci-Fi',
  'Thriller',
  'Horror',
  'Comedy',
  'Drama',
  'Romance',
  'Mystery',
  'Crime',
  'Fantasy',
  'Adventure',
  'Animation',
  'Documentary',
  'Family',
  'War',
  'History',
];

const QUALITY_TIERS = [
  { id: '4k', label: '4K / UHD' },
  { id: 'bluray', label: 'BluRay' },
  { id: '1080p', label: '1080p' },
  { id: 'web', label: 'WEB-DL' },
  { id: 'hd', label: '720p' },
  { id: 'sd', label: 'SD' },
];

const AUDIO_OPTIONS = [
  { id: 'all', label: 'Any' },
  { id: 'dual', label: 'Dual' },
  { id: 'hindi', label: 'Hindi' },
  { id: 'english', label: 'English' },
  { id: 'dub', label: 'Dubbed' },
  { id: 'sub', label: 'Subbed' },
  { id: 'japanese', label: 'Japanese' },
  { id: 'korean', label: 'Korean' },
  { id: 'spanish', label: 'Spanish' },
];

const RATING_OPTIONS = [
  { val: null, label: 'Any' },
  { val: 6.0, label: '6+' },
  { val: 7.0, label: '7+' },
  { val: 7.5, label: '7.5+' },
  { val: 8.0, label: '8+' },
  { val: 8.5, label: '8.5+' },
];

const DECADE_PRESETS: Array<{ label: string; min: number | null; max: number | null }> = [
  { label: 'Any', min: null, max: null },
  { label: '2020s', min: 2020, max: null },
  { label: '2010s', min: 2010, max: 2019 },
  { label: '2000s', min: 2000, max: 2009 },
  { label: '90s & older', min: null, max: 1999 },
];

interface HomeFilterModalProps {
  open: boolean;
  value: HomeFilterState;
  onChange: (next: HomeFilterState) => void;
  onClose: () => void;
}

function PillChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3.5 py-2 text-[12px] font-bold transition-colors active:scale-95 ${
        active
          ? 'bg-[var(--accent-brand)] text-[var(--accent-brand-fg,#14171C)] shadow-xs'
          : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
      }`}
    >
      {label}
    </button>
  );
}

export function HomeFilterModal({
  open,
  value,
  onChange,
  onClose,
}: HomeFilterModalProps) {
  if (!open) return null;

  const toggleItem = (list: string[], item: string) =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

  const activeCount = countActiveHomeFilters(value);
  const applyPreset = (patch: Partial<HomeFilterState>) => {
    onChange({ ...DEFAULT_HOME_FILTER, ...patch });
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 14px)' }}
        className="cs-sheet-up flex max-h-[86vh] w-full flex-col overflow-hidden rounded-t-[32px] border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-2xl"
      >
        {/* Minimal Drag Handle */}
        <div className="flex justify-center pt-2.5 pb-1">
          <span className="h-1 w-10 rounded-full bg-[var(--text-muted)]/40" />
        </div>

        {/* Clean Header */}
        <div className="flex items-center justify-between px-5 pt-2 pb-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4.5 w-4.5 text-[var(--accent-brand)]" />
            <h2 className="font-display text-[20px] font-black tracking-tight">Filters</h2>
            {activeCount > 0 && (
              <span className="rounded-full bg-[var(--accent-brand-soft)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--accent-brand)]">
                {activeCount}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filters"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-92"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pb-4">
          {/* Quick Presets */}
          <section className="space-y-2">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              <Sparkles className="h-3 w-3 text-[var(--accent-brand)]" />
              Quick presets
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  applyPreset({ qualities: ['4k'], minRating: 7.5, hideCam: true, sortBy: 'rating_desc' })
                }
                className="rounded-full bg-[var(--bg-control)] px-3.5 py-2 text-[12px] font-bold text-amber-300 ring-1 ring-amber-400/25 active:scale-95"
              >
                4K Gems (7.5+)
              </button>
              <button
                type="button"
                onClick={() =>
                  applyPreset({ qualities: ['1080p', 'bluray', 'web', '4k'], hideCam: true })
                }
                className="rounded-full bg-[var(--bg-control)] px-3.5 py-2 text-[12px] font-bold text-emerald-300 ring-1 ring-emerald-400/25 active:scale-95"
              >
                HD Only
              </button>
              <button
                type="button"
                onClick={() =>
                  applyPreset({ minYear: 2023, minRating: 6.5, sortBy: 'year_desc' })
                }
                className="rounded-full bg-[var(--bg-control)] px-3.5 py-2 text-[12px] font-bold text-sky-300 ring-1 ring-sky-400/25 active:scale-95"
              >
                Recent Hits
              </button>
              <button
                type="button"
                onClick={() =>
                  applyPreset({ maxYear: 2015, minRating: 7.5, sortBy: 'rating_desc' })
                }
                className="rounded-full bg-[var(--bg-control)] px-3.5 py-2 text-[12px] font-bold text-purple-300 ring-1 ring-purple-400/25 active:scale-95"
              >
                Classics (≤2015)
              </button>
            </div>
          </section>

          {/* Content Type */}
          <section className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Type
            </p>
            <div className="flex flex-wrap gap-2">
              {CONTENT_TYPES.map((t) => (
                <PillChip
                  key={t.id}
                  label={t.label}
                  active={value.contentType === t.id}
                  onClick={() => onChange({ ...value, contentType: t.id })}
                />
              ))}
            </div>
          </section>

          {/* Sort By */}
          <section className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Sort by
            </p>
            <div className="flex flex-wrap gap-2">
              {SORT_OPTIONS.map((s) => (
                <PillChip
                  key={s.id}
                  label={s.label}
                  active={value.sortBy === s.id}
                  onClick={() => onChange({ ...value, sortBy: s.id })}
                />
              ))}
            </div>
          </section>

          {/* Minimum Rating */}
          <section className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Minimum rating
            </p>
            <div className="flex flex-wrap gap-2">
              {RATING_OPTIONS.map((r) => (
                <PillChip
                  key={r.label}
                  label={r.label}
                  active={value.minRating === r.val}
                  onClick={() => onChange({ ...value, minRating: r.val })}
                />
              ))}
            </div>
          </section>

          {/* Quality + Hide CAM switch */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Quality
              </p>
              <button
                type="button"
                onClick={() => onChange({ ...value, hideCam: !value.hideCam })}
                className="inline-flex items-center gap-2 text-[12px] font-semibold text-[var(--text-secondary)]"
              >
                <span>Hide CAM / TS</span>
                <span
                  className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                    value.hideCam ? 'bg-[var(--accent-brand)]' : 'bg-[var(--bg-control-hover)]'
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      value.hideCam ? 'translate-x-4 bg-[#14171C]' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {QUALITY_TIERS.map((q) => (
                <PillChip
                  key={q.id}
                  label={q.label}
                  active={value.qualities.includes(q.id)}
                  onClick={() =>
                    onChange({ ...value, qualities: toggleItem(value.qualities, q.id) })
                  }
                />
              ))}
            </div>
          </section>

          {/* Release Year */}
          <section className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Release year
            </p>
            <div className="flex flex-wrap gap-2">
              {DECADE_PRESETS.map((d) => (
                <PillChip
                  key={d.label}
                  label={d.label}
                  active={value.minYear === d.min && value.maxYear === d.max}
                  onClick={() => onChange({ ...value, minYear: d.min, maxYear: d.max })}
                />
              ))}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <input
                type="number"
                inputMode="numeric"
                placeholder="From (2015)"
                value={value.minYear ?? ''}
                onChange={(e) =>
                  onChange({
                    ...value,
                    minYear: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="h-11 w-full rounded-2xl bg-[var(--bg-control)] px-3.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-brand)]/60"
              />
              <span className="text-[var(--text-muted)]">–</span>
              <input
                type="number"
                inputMode="numeric"
                placeholder="To (2026)"
                value={value.maxYear ?? ''}
                onChange={(e) =>
                  onChange({
                    ...value,
                    maxYear: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="h-11 w-full rounded-2xl bg-[var(--bg-control)] px-3.5 text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-brand)]/60"
              />
            </div>
          </section>

          {/* Audio / Language */}
          <section className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Audio / language
            </p>
            <div className="flex flex-wrap gap-2">
              {AUDIO_OPTIONS.map((a) => (
                <PillChip
                  key={a.id}
                  label={a.label}
                  active={value.audio === a.id}
                  onClick={() => onChange({ ...value, audio: a.id })}
                />
              ))}
            </div>
          </section>

          {/* Genres */}
          <section className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Genres
            </p>
            <div className="flex flex-wrap gap-2">
              {GENRES.map((g) => (
                <PillChip
                  key={g}
                  label={g}
                  active={value.genres.includes(g)}
                  onClick={() =>
                    onChange({ ...value, genres: toggleItem(value.genres, g) })
                  }
                />
              ))}
            </div>
          </section>
        </div>

        {/* Sticky Footer */}
        <div className="flex items-center gap-2.5 border-t border-[var(--border-hairline)] px-5 pt-3">
          <button
            type="button"
            disabled={activeCount === 0}
            onClick={() => onChange(DEFAULT_HOME_FILTER)}
            className="inline-flex h-12 items-center justify-center gap-1.5 rounded-full bg-[var(--bg-control)] px-5 text-[13px] font-bold text-[var(--text-primary)] disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            className="h-12 flex-1 rounded-full bg-[var(--accent-brand)] text-[14px] font-extrabold text-[var(--accent-brand-fg,#14171C)] shadow-md active:scale-[0.98]"
          >
            Apply{activeCount > 0 ? ` (${activeCount})` : ''}
          </button>
        </div>
      </div>
    </div>
  );
}
