import type { AppSettings, CustomEmbedServer } from '../types/cloudstream';

export const VIDARIUM_ORIGIN = 'https://vidarium.st';
export const SERVER_TELEMETRY_KEY = 'cs_server_telemetry_v1';

export type DisplayTonePresetId =
  | 'original'
  | 'sdr_soft'
  | 'hdr_vivid'
  | 'cinema_warm'
  | 'bw';

export interface DisplayTonePreset {
  id: DisplayTonePresetId;
  label: string;
  hint: string;
  brightness: number;
  contrast: number;
  saturation: number;
  sepia?: number;
  grayscale?: number;
}

export const DISPLAY_TONE_PRESETS: DisplayTonePreset[] = [
  {
    id: 'original',
    label: 'Original',
    hint: 'Source colors unchanged',
    brightness: 100,
    contrast: 100,
    saturation: 100,
  },
  {
    id: 'sdr_soft',
    label: 'SDR Soft',
    hint: 'Softer highlights for night viewing',
    brightness: 96,
    contrast: 94,
    saturation: 96,
  },
  {
    id: 'hdr_vivid',
    label: 'HDR Look',
    hint: 'Deeper contrast & richer color',
    brightness: 104,
    contrast: 116,
    saturation: 118,
  },
  {
    id: 'cinema_warm',
    label: 'Warm Cinema',
    hint: 'Gentle warm theater tone',
    brightness: 100,
    contrast: 106,
    saturation: 104,
    sepia: 14,
  },
  {
    id: 'bw',
    label: 'Noir B&W',
    hint: 'Classic high-contrast monochrome',
    brightness: 102,
    contrast: 118,
    saturation: 0,
    grayscale: 100,
  },
];

export const SERVER_AUDIO_LANGS: Array<{ id: string; label: string }> = [
  { id: 'original', label: 'Original' },
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'Hindi' },
  { id: 'ja', label: 'Japanese' },
  { id: 'ko', label: 'Korean' },
  { id: 'es', label: 'Spanish' },
  { id: 'fr', label: 'French' },
  { id: 'de', label: 'German' },
  { id: 'it', label: 'Italian' },
  { id: 'pt', label: 'Portuguese' },
  { id: 'ta', label: 'Tamil' },
  { id: 'te', label: 'Telugu' },
];

export const BUILTIN_EMBED_SERVERS: CustomEmbedServer[] = [
  {
    id: 'vidarium-auto',
    name: 'Vidarium · Auto Best',
    movieUrlTemplate: `${VIDARIUM_ORIGIN}/embed/movie/{id}`,
    tvUrlTemplate: `${VIDARIUM_ORIGIN}/embed/tv/{id}/{season}/{episode}`,
    animeUrlTemplate: `${VIDARIUM_ORIGIN}/embed/anime/{id}/{episode}`,
    enabled: true,
    qualityTag: '4K',
    audioTag: 'Multi-Audio',
    protocol: 'vidarium',
  },
  {
    id: 'vidarium-hemera',
    name: 'Vidarium · Hemera',
    movieUrlTemplate: `${VIDARIUM_ORIGIN}/embed/movie/{id}?server=hemera`,
    tvUrlTemplate: `${VIDARIUM_ORIGIN}/embed/tv/{id}/{season}/{episode}?server=hemera`,
    animeUrlTemplate: `${VIDARIUM_ORIGIN}/embed/anime/{id}/{episode}?server=hemera`,
    enabled: true,
    qualityTag: '4K',
    audioTag: 'Direct',
    protocol: 'vidarium',
  },
];

export interface ServerTelemetryRecord {
  attempts: number;
  successes: number;
  failures: number;
  avgLatencyMs: number;
  lastError?: string | null;
  lastSuccessAt?: number | null;
}

export interface ServerMediaDescriptor {
  imdbId?: string | null;
  tmdbId?: string | null;
  anilistId?: string | null;
  tvType?: string | null;
  season?: number | null;
  episode?: number | null;
  startSecs?: number | null;
}

export interface VidariumUrlParams extends ServerMediaDescriptor {
  color?: string | null;
  subColor?: string | null;
  subSize?: number | null;
  autoplay?: boolean;
  muted?: boolean;
  autoNext?: boolean;
  episodes?: boolean;
  lang?: string | null;
  resume?: boolean;
  quality?: 'auto' | '4k' | '1080' | '720' | '480';
  autoSkip?: boolean;
  seek?: number | null;
  replays?: boolean;
  fill?: boolean;
  server?: string | null;
  back?: string | null;
  party?: string | null;
  febbox?: string | null;
  torbox?: string | null;
}

export function isSeriesMediaType(tvType?: string | null): boolean {
  if (!tvType) return false;
  return /tv|series|show|anime|ova|cartoon|asian\s*drama|drama/i.test(tvType);
}

export function isAnimeMediaType(tvType?: string | null): boolean {
  if (!tvType) return false;
  return /anime|ova/i.test(tvType);
}

/** Extracts an IMDb ID (`tt\d+`) from a URI (`cinemeta:movie:tt...`, `stremio:...`) or `externalIds`. */
export function extractImdbId(
  url?: string | null,
  externalIds?: Record<string, string> | null,
): string | null {
  const fromExt =
    externalIds?.imdb ||
    externalIds?.imdbid ||
    externalIds?.imdbId ||
    externalIds?.IMDB;
  if (fromExt && /^tt\d+$/i.test(fromExt.trim())) {
    return fromExt.trim().toLowerCase();
  }
  if (url) {
    const m = url.match(/\b(tt\d{5,12})\b/i);
    if (m) return m[1].toLowerCase();
  }
  return null;
}

/** Merges built-in Vidarium servers with any user-saved ordering/overrides and custom embed servers. */
export function getEffectiveEmbedServers(
  customServers?: CustomEmbedServer[] | null,
): CustomEmbedServer[] {
  const saved = Array.isArray(customServers) ? customServers : [];
  if (saved.length === 0) return [...BUILTIN_EMBED_SERVERS];

  const byId = new Map<string, CustomEmbedServer>();
  for (const s of BUILTIN_EMBED_SERVERS) {
    byId.set(s.id, s);
  }
  const result: CustomEmbedServer[] = [];
  const seen = new Set<string>();

  for (const item of saved) {
    if (!item || !item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    const builtin = byId.get(item.id);
    if (builtin) {
      result.push({
        ...builtin,
        ...item,
        protocol: item.protocol || builtin.protocol,
      });
    } else {
      result.push(item);
    }
  }
  for (const b of BUILTIN_EMBED_SERVERS) {
    if (!seen.has(b.id)) {
      result.push(b);
    }
  }
  return result;
}

function stripHash(hex?: string | null): string | null {
  if (!hex) return null;
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  return null;
}

export function mapPreferredQualityToVidarium(
  preferredQuality?: number | null,
): 'auto' | '4k' | '1080' | '720' | '480' {
  if (!preferredQuality || preferredQuality <= 0) return 'auto';
  if (preferredQuality >= 2160) return '4k';
  if (preferredQuality >= 1080) return '1080';
  if (preferredQuality >= 720) return '720';
  return '480';
}

/** Builds a documented Vidarium embed URL following `https://vidarium.st/docs`. */
export function buildVidariumEmbedUrl(params: VidariumUrlParams): string | null {
  const isAnime = Boolean(params.anilistId) && isAnimeMediaType(params.tvType);
  const isTv = isSeriesMediaType(params.tvType) || (params.season != null && params.episode != null);
  const id = isAnime
    ? params.anilistId?.trim()
    : (params.imdbId?.trim() || params.tmdbId?.trim());

  if (!id) return null;

  let path: string;
  if (isAnime) {
    const ep = Math.max(1, Math.floor(params.episode ?? 1));
    path = `/embed/anime/${encodeURIComponent(id)}/${ep}`;
  } else if (isTv) {
    const s = Math.max(1, Math.floor(params.season ?? 1));
    const e = Math.max(1, Math.floor(params.episode ?? 1));
    path = `/embed/tv/${encodeURIComponent(id)}/${s}/${e}`;
  } else {
    path = `/embed/movie/${encodeURIComponent(id)}`;
  }

  const query = new URLSearchParams();
  const accent = stripHash(params.color);
  if (accent) query.set('color', accent);
  const subCol = stripHash(params.subColor);
  if (subCol) query.set('subcolor', subCol);
  if (params.subSize != null && Number.isFinite(params.subSize)) {
    const clamped = Math.min(250, Math.max(50, Math.round(params.subSize)));
    query.set('subsize', String(clamped));
  }

  query.set('autoplay', params.autoplay === false ? '0' : '1');
  if (params.muted) query.set('muted', '1');
  if (params.startSecs != null && params.startSecs >= 5) {
    query.set('t', String(Math.floor(params.startSecs)));
  }
  query.set('resume', params.resume ? '1' : '0');

  if (isTv || isAnime) {
    query.set('autonext', params.autoNext === false ? '0' : '1');
    query.set('episodes', params.episodes ? '1' : '0');
    if (params.autoSkip) query.set('autoskip', '1');
  }

  if (params.lang && params.lang !== 'original') {
    query.set('lang', params.lang);
  }
  if (params.quality && params.quality !== 'auto') {
    query.set('quality', params.quality);
  }
  if (params.seek != null && params.seek >= 1 && params.seek <= 99) {
    query.set('seek', String(Math.round(params.seek)));
  }
  if (params.replays) query.set('replays', '1');
  if (params.fill) query.set('fill', '1');
  if (params.server && params.server.trim()) {
    query.set('server', params.server.trim());
  }
  if (params.back && params.back.trim()) {
    query.set('back', params.back.trim());
  }
  if (params.party && params.party.trim()) {
    query.set('party', params.party.trim().slice(0, 120));
  }
  if (params.febbox && params.febbox.trim()) {
    query.set('febbox', params.febbox.trim());
  }
  if (params.torbox && params.torbox.trim()) {
    query.set('torbox', params.torbox.trim());
  }

  const qs = query.toString();
  return `${VIDARIUM_ORIGIN}${path}${qs ? `?${qs}` : ''}`;
}

/** Builds an embed URL for either a built-in Vidarium server or a user custom template server. */
export function buildEmbedUrlForServer(
  server: CustomEmbedServer,
  media: ServerMediaDescriptor,
  settings: Partial<AppSettings>,
  override?: {
    quality?: 'auto' | '4k' | '1080' | '720' | '480';
    lang?: string | null;
    internalServer?: string | null;
    fill?: boolean;
  },
): string | null {
  if (server.protocol === 'vidarium') {
    let defaultServerName: string | null = override?.internalServer ?? null;
    if (!defaultServerName) {
      const m = server.movieUrlTemplate.match(/[?&]server=([^&]+)/i);
      if (m) defaultServerName = decodeURIComponent(m[1]);
    }
    const subSizePct = settings.subtitleFontSize
      ? Math.round((settings.subtitleFontSize / 20) * 100)
      : 100;
    return buildVidariumEmbedUrl({
      ...media,
      color: settings.accentColor ?? 'F5B82E',
      subColor: settings.subtitleColor ?? 'FFFFFF',
      subSize: subSizePct,
      autoplay: true,
      autoNext: settings.serverModeAutoNext ?? true,
      episodes: false,
      autoSkip: settings.serverModeAutoSkipIntro ?? false,
      lang: override?.lang ?? settings.serverModePreferredLang ?? 'original',
      resume: false,
      quality:
        override?.quality ??
        mapPreferredQualityToVidarium(settings.preferredQuality),
      seek: settings.seekStepSecs ?? 10,
      replays: settings.serverModeShowReplays ?? false,
      fill: override?.fill ?? settings.resizeMode === 'cover',
      server: defaultServerName,
      back: 'close',
      febbox: settings.serverModeFebboxCookie ?? null,
      torbox: settings.serverModeTorboxKey ?? null,
    });
  }

  const isAnime = Boolean(media.anilistId) && isAnimeMediaType(media.tvType) && Boolean(server.animeUrlTemplate);
  const isTv = isSeriesMediaType(media.tvType) || (media.season != null && media.episode != null);
  const tpl = isAnime
    ? server.animeUrlTemplate!
    : isTv
      ? server.tvUrlTemplate
      : server.movieUrlTemplate;

  const primaryId = media.imdbId?.trim() || media.tmdbId?.trim() || media.anilistId?.trim() || '';
  if (!primaryId || !tpl.trim()) return null;

  const s = Math.max(1, Math.floor(media.season ?? 1));
  const e = Math.max(1, Math.floor(media.episode ?? 1));

  return tpl
    .replaceAll('{id}', encodeURIComponent(primaryId))
    .replaceAll('{imdb}', encodeURIComponent(media.imdbId?.trim() || primaryId))
    .replaceAll('{tmdb}', encodeURIComponent(media.tmdbId?.trim() || primaryId))
    .replaceAll('{anilist}', encodeURIComponent(media.anilistId?.trim() || primaryId))
    .replaceAll('{season}', String(s))
    .replaceAll('{episode}', String(e));
}

// --- Live Server Telemetry ---

export function readServerTelemetry(): Record<string, ServerTelemetryRecord> {
  try {
    const raw = localStorage.getItem(SERVER_TELEMETRY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, ServerTelemetryRecord>)
      : {};
  } catch {
    return {};
  }
}

function writeServerTelemetry(map: Record<string, ServerTelemetryRecord>): void {
  try {
    localStorage.setItem(SERVER_TELEMETRY_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function recordServerSuccess(
  serverId: string,
  latencyMs: number,
): Record<string, ServerTelemetryRecord> {
  const map = readServerTelemetry();
  const prev = map[serverId] ?? { attempts: 0, successes: 0, failures: 0, avgLatencyMs: 0 };
  const clampedMs = Math.max(1, Math.round(latencyMs));
  const nextSuccesses = prev.successes + 1;
  const nextAvg =
    prev.avgLatencyMs > 0
      ? Math.round(prev.avgLatencyMs * 0.65 + clampedMs * 0.35)
      : clampedMs;
  map[serverId] = {
    attempts: prev.attempts + 1,
    successes: nextSuccesses,
    failures: prev.failures,
    avgLatencyMs: nextAvg,
    lastError: null,
    lastSuccessAt: Math.floor(Date.now() / 1000),
  };
  writeServerTelemetry(map);
  return map;
}

export function recordServerFailure(
  serverId: string,
  reason: string,
): Record<string, ServerTelemetryRecord> {
  const map = readServerTelemetry();
  const prev = map[serverId] ?? { attempts: 0, successes: 0, failures: 0, avgLatencyMs: 0 };
  map[serverId] = {
    attempts: prev.attempts + 1,
    successes: prev.successes,
    failures: prev.failures + 1,
    avgLatencyMs: prev.avgLatencyMs,
    lastError: reason,
    lastSuccessAt: prev.lastSuccessAt ?? null,
  };
  writeServerTelemetry(map);
  return map;
}

export function resetServerTelemetry(): void {
  try {
    localStorage.removeItem(SERVER_TELEMETRY_KEY);
  } catch {
    // ignore
  }
}

export function getServerSuccessRate(rec?: ServerTelemetryRecord | null): number | null {
  if (!rec || rec.attempts <= 0) return null;
  return Math.round((rec.successes / rec.attempts) * 100);
}

/** Orders enabled servers according to preference and (when `autoPick`) live telemetry health. */
export function rankServersByTelemetry(
  servers: CustomEmbedServer[],
  autoPick: boolean,
  preferredServerId?: string | null,
  telemetryOverride?: Record<string, ServerTelemetryRecord>,
): CustomEmbedServer[] {
  const enabled = servers.filter((s) => s.enabled);
  const telemetry = telemetryOverride ?? readServerTelemetry();

  const score = (s: CustomEmbedServer, index: number): number => {
    const rec = telemetry[s.id];
    const rate = getServerSuccessRate(rec);
    const hasPref = preferredServerId && s.id === preferredServerId ? 1000 : 0;
    if (!autoPick) return hasPref - index;
    // Healthy servers with proven high success rate & low latency rank first; failing servers sink
    if (rec && rec.attempts >= 1) {
      const rateScore = (rate ?? 50) * 10;
      const latencyPenalty = rec.avgLatencyMs > 0 ? Math.min(200, rec.avgLatencyMs / 60) : 0;
      return hasPref + rateScore - latencyPenalty - index * 0.5;
    }
    return hasPref + 650 - index * 0.5;
  };

  return enabled
    .map((s, idx) => ({ s, idx, sc: score(s, idx) }))
    .sort((a, b) => b.sc - a.sc)
    .map((x) => x.s);
}

// --- Display Tone CSS & Finish Time ---

export function buildDisplayFilterCss(
  toneId: DisplayTonePresetId,
  brightnessPct = 100,
  contrastPct = 100,
  saturationPct = 100,
): string {
  const preset =
    DISPLAY_TONE_PRESETS.find((p) => p.id === toneId) ?? DISPLAY_TONE_PRESETS[0];
  const b = Math.max(50, Math.min(180, Math.round((preset.brightness * brightnessPct) / 100)));
  const c = Math.max(50, Math.min(180, Math.round((preset.contrast * contrastPct) / 100)));
  const s = preset.grayscale
    ? 0
    : Math.max(0, Math.min(200, Math.round((preset.saturation * saturationPct) / 100)));
  const parts = [`brightness(${b}%)`, `contrast(${c}%)`, `saturate(${s}%)`];
  if (preset.sepia) parts.push(`sepia(${preset.sepia}%)`);
  if (preset.grayscale) parts.push(`grayscale(${preset.grayscale}%)`);
  return parts.join(' ');
}

export function formatFinishTime(remainingSecs?: number | null, nowDate?: Date): string {
  if (remainingSecs == null || !Number.isFinite(remainingSecs) || remainingSecs <= 0) {
    return '';
  }
  const base = nowDate ? nowDate.getTime() : Date.now();
  const finish = new Date(base + Math.round(remainingSecs) * 1000);
  const hh = finish.getHours();
  const mm = String(finish.getMinutes()).padStart(2, '0');
  const period = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `Ends ${h12}:${mm} ${period}`;
}
