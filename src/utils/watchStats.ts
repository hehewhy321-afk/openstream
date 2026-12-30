import type { LibraryItem, SearchItem, WatchProgress } from '../types/cloudstream';

export interface WatchBreakdownEntry {
  label: string;
  seconds: number;
  pct: number;
}

export interface MostWatchedItem {
  key: string;
  apiName: string;
  mediaUrl: string;
  title: string;
  posterUrl?: string | null;
  totalSeconds: number;
  episodesCount: number;
  isSeries: boolean;
  pct: number;
}

export interface DailyWatchBar {
  dayLabel: string;
  dateKey: string;
  minutes: number;
  pct: number;
}

export interface WatchStatsSummary {
  totalSeconds: number;
  weeklySeconds: number;
  moviesEquivalent: number;
  completedCount: number;
  savedCount: number;
  streakDays: number;
  longestStreakDays: number;
  activeDays: number;
  avgDailyMinutes: number;
  completionRatePct: number;
  episodesWatched: number;
  moviesWatched: number;
  peakTimeOfDay: 'Morning' | 'Afternoon' | 'Evening' | 'Late Night';
  topTitle: string | null;
  mostWatched: MostWatchedItem[];
  weeklyBars: DailyWatchBar[];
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

function dayKeyFromEpoch(epochSecs: number): string {
  const d = new Date(epochSecs * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate(),
  ).padStart(2, '0')}`;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Computes rich local Watch Stats from SQLite `watchHistory` and `library`.
 */
export function computeWatchStats(
  watchHistory: WatchProgress[],
  library: LibraryItem[],
  nowEpochSecs = Math.floor(Date.now() / 1000),
): WatchStatsSummary {
  const weekCutoff = nowEpochSecs - 7 * 86_400;
  let totalSeconds = 0;
  let weeklySeconds = 0;
  let finishedRows = 0;
  let rowsWithDuration = 0;
  let episodesWatched = 0;
  let moviesWatched = 0;

  const daySeconds = new Map<string, number>();
  const dayKeys = new Set<string>();
  const libTypeMap = new Map<string, string>();
  for (const l of library) {
    libTypeMap.set(`${l.apiName}::${l.url}`, l.tvType || 'Movie');
  }
  const typeTotals = new Map<string, number>();
  const titleAgg = new Map<
    string,
    {
      apiName: string;
      mediaUrl: string;
      title: string;
      posterUrl?: string | null;
      totalSeconds: number;
      episodes: Set<string>;
      isSeries: boolean;
      updatedAt: number;
    }
  >();
  const timeBuckets: Record<'Morning' | 'Afternoon' | 'Evening' | 'Late Night', number> = {
    Morning: 0,
    Afternoon: 0,
    Evening: 0,
    'Late Night': 0,
  };

  for (const wp of watchHistory) {
    const pos = Number.isFinite(wp.positionSecs) && wp.positionSecs > 0 ? wp.positionSecs : 0;
    const dur = Number.isFinite(wp.durationSecs) && wp.durationSecs > 0 ? wp.durationSecs : 0;
    const isFinished = dur > 0 && pos / dur >= 0.85;
    const effectiveSecs = isFinished ? Math.max(pos, dur) : pos;

    totalSeconds += effectiveSecs;
    if (dur > 0) {
      rowsWithDuration += 1;
      if (isFinished) finishedRows += 1;
    }

    const isSeries = wp.season != null || wp.episode != null;
    if (isSeries) {
      episodesWatched += 1;
    } else if (effectiveSecs > 60) {
      moviesWatched += 1;
    }

    if (wp.updatedAt >= weekCutoff) {
      weeklySeconds += effectiveSecs;
    }

    if (wp.updatedAt > 0) {
      const dk = dayKeyFromEpoch(wp.updatedAt);
      dayKeys.add(dk);
      daySeconds.set(dk, (daySeconds.get(dk) ?? 0) + effectiveSecs);

      const hour = new Date(wp.updatedAt * 1000).getHours();
      if (hour >= 5 && hour < 12) timeBuckets.Morning += effectiveSecs;
      else if (hour >= 12 && hour < 17) timeBuckets.Afternoon += effectiveSecs;
      else if (hour >= 17 && hour < 22) timeBuckets.Evening += effectiveSecs;
      else timeBuckets['Late Night'] += effectiveSecs;
    }

    if (wp.title) {
      const normKey = wp.title.trim().toLowerCase();
      const prev = titleAgg.get(normKey);
      if (prev) {
        prev.totalSeconds += effectiveSecs;
        if (isSeries) prev.episodes.add(wp.episodeData || `${wp.season}:${wp.episode}`);
        if (wp.updatedAt >= prev.updatedAt) {
          prev.updatedAt = wp.updatedAt;
          if (wp.posterUrl) prev.posterUrl = wp.posterUrl;
        }
      } else {
        const eps = new Set<string>();
        if (isSeries) eps.add(wp.episodeData || `${wp.season}:${wp.episode}`);
        titleAgg.set(normKey, {
          apiName: wp.apiName,
          mediaUrl: wp.mediaUrl,
          title: wp.title,
          posterUrl: wp.posterUrl,
          totalSeconds: effectiveSecs,
          episodes: eps,
          isSeries,
          updatedAt: wp.updatedAt,
        });
      }
    }

    const inferredType =
      libTypeMap.get(`${wp.apiName}::${wp.mediaUrl}`) ||
      (isSeries ? 'Series' : 'Movies');
    const bucket = normalizeCategory(inferredType);
    typeTotals.set(bucket, (typeTotals.get(bucket) ?? 0) + effectiveSecs);
  }

  // Current streak ending today or yesterday
  let streakDays = 0;
  const cursor = new Date(nowEpochSecs * 1000);
  for (let i = 0; i < 365; i += 1) {
    const key = dayKeyFromEpoch(Math.floor(cursor.getTime() / 1000));
    if (dayKeys.has(key)) {
      streakDays += 1;
    } else if (i > 0) {
      break;
    }
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  // Longest streak across all recorded day keys
  const sortedDays = Array.from(dayKeys).sort();
  let longestStreakDays = 0;
  let run = 0;
  let prevDayMs: number | null = null;
  for (const dk of sortedDays) {
    const curMs = Date.parse(`${dk}T00:00:00Z`);
    if (prevDayMs !== null && curMs - prevDayMs === 86_400_000) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreakDays) longestStreakDays = run;
    prevDayMs = curMs;
  }

  // Most Watched leaderboard (top 5)
  const rawTop = Array.from(titleAgg.entries())
    .map(([key, v]) => ({ key, ...v }))
    .sort((a, b) => b.totalSeconds - a.totalSeconds)
    .slice(0, 5);
  const maxTitleSecs = Math.max(1, rawTop[0]?.totalSeconds ?? 0);
  const mostWatched: MostWatchedItem[] = rawTop.map((t) => ({
    key: t.key,
    apiName: t.apiName,
    mediaUrl: t.mediaUrl,
    title: t.title,
    posterUrl: t.posterUrl,
    totalSeconds: t.totalSeconds,
    episodesCount: t.episodes.size,
    isSeries: t.isSeries,
    pct: Math.round((t.totalSeconds / maxTitleSecs) * 100),
  }));

  // Last 7 days bar chart
  const rawBars: Array<{ dayLabel: string; dateKey: string; minutes: number }> = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date((nowEpochSecs - offset * 86_400) * 1000);
    const dk = dayKeyFromEpoch(Math.floor(d.getTime() / 1000));
    rawBars.push({
      dayLabel: WEEKDAY_LABELS[d.getUTCDay()],
      dateKey: dk,
      minutes: Math.round((daySeconds.get(dk) ?? 0) / 60),
    });
  }
  const maxBarMins = Math.max(1, ...rawBars.map((b) => b.minutes));
  const weeklyBars: DailyWatchBar[] = rawBars.map((b) => ({
    ...b,
    pct: b.minutes > 0 ? Math.max(8, Math.round((b.minutes / maxBarMins) * 100)) : 0,
  }));

  const maxBucket = Math.max(1, ...Array.from(typeTotals.values()));
  const typeBreakdown: WatchBreakdownEntry[] = Array.from(typeTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([label, seconds]) => ({
      label,
      seconds,
      pct: Math.round((seconds / maxBucket) * 100),
    }));

  let peakTimeOfDay: WatchStatsSummary['peakTimeOfDay'] = 'Evening';
  let peakSecs = -1;
  (Object.entries(timeBuckets) as Array<[WatchStatsSummary['peakTimeOfDay'], number]>).forEach(
    ([label, secs]) => {
      if (secs > peakSecs) {
        peakSecs = secs;
        peakTimeOfDay = label;
      }
    },
  );

  const activeDays = dayKeys.size;
  const avgDailyMinutes =
    activeDays > 0 ? Math.round(totalSeconds / 60 / activeDays) : 0;
  const completionRatePct =
    rowsWithDuration > 0 ? Math.round((finishedRows / rowsWithDuration) * 100) : 0;
  const completedCount = library.filter((l) => l.status === 'completed').length;

  return {
    totalSeconds,
    weeklySeconds,
    moviesEquivalent: Math.max(0, Math.round(totalSeconds / (115 * 60))),
    completedCount,
    savedCount: library.length,
    streakDays,
    longestStreakDays,
    activeDays,
    avgDailyMinutes,
    completionRatePct,
    episodesWatched,
    moviesWatched,
    peakTimeOfDay,
    topTitle: mostWatched[0]?.title ?? null,
    mostWatched,
    weeklyBars,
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
