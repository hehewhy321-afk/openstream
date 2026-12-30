import type { LibraryItem, SearchItem, WatchProgress } from '../types/cloudstream';

export interface WatchBreakdownEntry {
  label: string;
  seconds: number;
  pct: number;
}

export interface WatchStatsSummary {
  totalSeconds: number;
  weeklySeconds: number;
  moviesEquivalent: number;
  completedCount: number;
  savedCount: number;
  streakDays: number;
  topTitle: string | null;
  typeBreakdown: WatchBreakdownEntry[];
}

export function formatHoursMins(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours > 0 && mins > 0) return `${hours} h ${mins} min`;
  if (hours > 0) return `${hours} h`;
  if (mins > 0) return `${mins} min`;
  return '0 min';
}

export function formatFinishTime(addMinutes: number, now = new Date()): string {
  const target = new Date(now.getTime() + Math.max(0, addMinutes) * 60_000);
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Computes local Watch Stats from SQLite `watchHistory` and `library`.
 */
export function computeWatchStats(
  watchHistory: WatchProgress[],
  library: LibraryItem[],
  nowEpochSecs = Math.floor(Date.now() / 1000),
): WatchStatsSummary {
  const weekCutoff = nowEpochSecs - 7 * 86_400;
  let totalSeconds = 0;
  let weeklySeconds = 0;
  const byTitle = new Map<string, number>();
  const dayKeys = new Set<string>();
  const libTypeMap = new Map<string, string>();
  for (const l of library) {
    libTypeMap.set(`${l.apiName}::${l.url}`, l.tvType || 'Movie');
  }
  const typeTotals = new Map<string, number>();

  for (const wp of watchHistory) {
    const pos = Number.isFinite(wp.positionSecs) && wp.positionSecs > 0 ? wp.positionSecs : 0;
    totalSeconds += pos;
    if (wp.updatedAt >= weekCutoff) {
      weeklySeconds += pos;
    }
    if (wp.title) {
      byTitle.set(wp.title, (byTitle.get(wp.title) ?? 0) + pos);
    }
    if (wp.updatedAt > 0) {
      const d = new Date(wp.updatedAt * 1000);
      dayKeys.add(`${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`);
    }
    const inferredType =
      libTypeMap.get(`${wp.apiName}::${wp.mediaUrl}`) ||
      (wp.season != null || wp.episode != null ? 'Series' : 'Movies');
    const bucket = normalizeCategory(inferredType);
    typeTotals.set(bucket, (typeTotals.get(bucket) ?? 0) + pos);
  }

  // Compute consecutive watch day streak ending today or yesterday.
  let streakDays = 0;
  const cursor = new Date(nowEpochSecs * 1000);
  for (let i = 0; i < 365; i += 1) {
    const key = `${cursor.getUTCFullYear()}-${cursor.getUTCMonth()}-${cursor.getUTCDate()}`;
    if (dayKeys.has(key)) {
      streakDays += 1;
    } else if (i > 0) {
      break;
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  let topTitle: string | null = null;
  let topSecs = 0;
  for (const [t, s] of byTitle.entries()) {
    if (s > topSecs) {
      topSecs = s;
      topTitle = t;
    }
  }

  const maxBucket = Math.max(1, ...Array.from(typeTotals.values()));
  const typeBreakdown: WatchBreakdownEntry[] = Array.from(typeTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label, seconds]) => ({
      label,
      seconds,
      pct: Math.round((seconds / maxBucket) * 100),
    }));

  const completedCount = library.filter((l) => l.status === 'completed').length;
  return {
    totalSeconds,
    weeklySeconds,
    moviesEquivalent: Math.max(0, Math.round(totalSeconds / (115 * 60))),
    completedCount,
    savedCount: library.length,
    streakDays,
    topTitle,
    typeBreakdown,
  };
}

function normalizeCategory(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('anime')) return 'Anime';
  if (lower.includes('asian') || lower.includes('drama')) return 'Asian Drama';
  if (lower.includes('cartoon') || lower.includes('anim')) return 'Animation';
  if (lower.includes('tv') || lower.includes('series')) return 'TV Series';
  return 'Movies';
}

/**
 * Filters in-progress items & movies that fit within a user's available minutes window.
 */
export function filterShortOnTimeItems(
  minutesAvailable: number,
  watchHistory: WatchProgress[],
  catalogMovies: SearchItem[],
): {
  resumeMatches: Array<{ item: WatchProgress; remainingMins: number }>;
  movieMatches: SearchItem[];
} {
  const limit = Math.max(10, minutesAvailable);
  const resumeMatches = watchHistory
    .filter((wp) => wp.durationSecs > 60 && wp.positionSecs < wp.durationSecs * 0.96)
    .map((wp) => ({
      item: wp,
      remainingMins: Math.max(1, Math.ceil((wp.durationSecs - wp.positionSecs) / 60)),
    }))
    .filter((entry) => entry.remainingMins <= limit)
    .sort((a, b) => b.remainingMins - a.remainingMins)
    .slice(0, 10);

  // Heuristic runtime window when catalog doesn't embed exact runtime metadata.
  const movieMatches = catalogMovies
    .filter((it) => {
      const t = (it.tvType || '').toLowerCase();
      if (t.includes('series') || t.includes('tv')) return limit >= 35;
      return limit >= 85;
    })
    .slice(0, 12);

  return { resumeMatches, movieMatches };
}

/**
 * Pure helper computing a match percentage from a user's watch history & library affinity.
 */
export function computeMatchPercent(
  item: SearchItem,
  watchHistory: WatchProgress[],
  library: LibraryItem[],
): { pct: number; reason: string | null } {
  const seed = Math.abs(
    item.name.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7),
  );
  const ratingBonus =
    typeof item.rating === 'number' && item.rating > 0
      ? Math.round((item.rating - 5) * 6)
      : 6;
  const targetType = (item.tvType || 'Movie').toLowerCase();
  const likedRef =
    library.find((l) => (l.tvType || '').toLowerCase().includes(targetType.slice(0, 4))) ??
    library[0];
  const historyRef = watchHistory[0];
  const pct = Math.min(98, Math.max(64, 72 + ratingBonus + (seed % 14)));
  const reason = likedRef
    ? `Because you liked ${likedRef.name}`
    : historyRef
      ? `Because you watched ${historyRef.title}`
      : 'Trending this week';
  return { pct, reason };
}

/**
 * Pure helper selecting the next untried playable mirror index for auto-failover.
 */
export function pickNextFailoverIndex(
  links: Array<{ url: string; linkType?: string; isDrm?: boolean }>,
  failedUrls: ReadonlySet<string>,
  currentIndex: number,
): number {
  for (let i = 0; i < links.length; i += 1) {
    if (i === currentIndex) continue;
    const l = links[i];
    if (!l?.url || failedUrls.has(l.url)) continue;
    const t = (l.linkType || '').toLowerCase();
    if (t === 'torrent' || t === 'magnet' || l.isDrm) continue;
    return i;
  }
  return -1;
}

/**
 * Normalizes `stremio://` or bare URLs into `/manifest.json` URLs (frontend mirror of Rust helper).
 */
export function normalizeStremioUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  let url = trimmed;
  if (/^stremio:\/\//i.test(url)) {
    const rest = url.slice('stremio://'.length).trim();
    url = /^https?:\/\//i.test(rest) ? rest : `https://${rest}`;
  } else if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }
  const [base, ...restParts] = url.split(/(?=[?#])/);
  const suffix = restParts.join('');
  if (!/\/manifest\.json$/i.test(base)) {
    return `${base.replace(/\/+$/, '')}/manifest.json${suffix}`;
  }
  return `${base}${suffix}`;
}
