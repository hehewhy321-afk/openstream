import * as api from '../api/tauri';
import { getContrastTextColor } from './streamHelpers';

export interface ArtworkPalette {
  bg: string;
  bgRgb: string;
  surface: string;
  surfaceElevated: string;
  accent: string;
  accentFg: string;
  muted: string;
  isDark: boolean;
}

const PALETTE_CACHE = new Map<string, ArtworkPalette>();
const MAX_CACHE = 150;
const DISK_CACHE_KEY = 'cs_art_color_v1';
const LIKES_KEY = 'cs_likes_v1';

function readDiskColor(url: string): [number, number, number] | null {
  try {
    const raw = localStorage.getItem(DISK_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, [number, number, number]>;
    return map[url] ?? null;
  } catch {
    return null;
  }
}

function writeDiskColor(url: string, rgb: [number, number, number]) {
  try {
    const raw = localStorage.getItem(DISK_CACHE_KEY);
    const map: Record<string, [number, number, number]> = raw ? JSON.parse(raw) : {};
    const keys = Object.keys(map);
    if (keys.length >= 450) {
      delete map[keys[0]];
    }
    map[url] = [Math.round(rgb[0]), Math.round(rgb[1]), Math.round(rgb[2])];
    localStorage.setItem(DISK_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export type TitleLikeValue = 'up' | 'down';
export interface LikedTitleRecord {
  key: string;
  name: string;
  value: TitleLikeValue;
  updatedAt: number;
}

export function getLikedTitles(): Record<string, LikedTitleRecord> {
  try {
    const raw = localStorage.getItem(LIKES_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, LikedTitleRecord>;
  } catch {
    return {};
  }
}

export function setTitleLike(
  key: string,
  name: string,
  value: TitleLikeValue | null,
): Record<string, LikedTitleRecord> {
  const map = getLikedTitles();
  if (value === null) {
    delete map[key];
  } else {
    map[key] = { key, name, value, updatedAt: Date.now() };
  }
  try {
    localStorage.setItem(LIKES_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
  return map;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((c) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Pure helper converting a sampled dominant RGB color into a cohesive dark expressive palette
 * (deep cinematic backdrop, tonal surface, pastel primary pill, and WCAG-safe foreground).
 */
export function buildPaletteFromRgb(r: number, g: number, b: number): ArtworkPalette {
  const [h, s] = rgbToHsl(clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255));
  const satBg = clamp(s * 0.65, 0.24, 0.52);
  const satSurface = clamp(s * 0.6, 0.22, 0.48);
  const satAccent = clamp(s * 0.94, 0.46, 0.82);

  const [bgR, bgG, bgB] = hslToRgb(h, satBg, 0.13);
  const [sfR, sfG, sfB] = hslToRgb(h, satSurface, 0.21);
  const [seR, seG, seB] = hslToRgb(h, satSurface, 0.27);
  const [acR, acG, acB] = hslToRgb(h, satAccent, 0.78);
  const [muR, muG, muB] = hslToRgb(h, satSurface * 0.7, 0.64);

  const accentHex = rgbToHex(acR, acG, acB);
  return {
    bg: rgbToHex(bgR, bgG, bgB),
    bgRgb: `${bgR}, ${bgG}, ${bgB}`,
    surface: rgbToHex(sfR, sfG, sfB),
    surfaceElevated: rgbToHex(seR, seG, seB),
    accent: accentHex,
    accentFg: getContrastTextColor(accentHex),
    muted: rgbToHex(muR, muG, muB),
    isDark: true,
  };
}

/**
 * Deterministic fallback palette from a string seed (used when CORS blocks canvas read).
 */
export function fallbackPaletteFromSeed(seed: string): ArtworkPalette {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const h = (Math.abs(hash) % 360) / 360;
  const [r, g, b] = hslToRgb(h, 0.55, 0.45);
  return buildPaletteFromRgb(r, g, b);
}

function setCached(key: string, palette: ArtworkPalette) {
  PALETTE_CACHE.delete(key);
  PALETTE_CACHE.set(key, palette);
  while (PALETTE_CACHE.size > MAX_CACHE) {
    const oldest = PALETTE_CACHE.keys().next().value;
    if (oldest) PALETTE_CACHE.delete(oldest);
    else break;
  }
}

/**
 * Extracts a dynamic Material 3 Expressive artwork palette using an offscreen 24x24 canvas.
 * Proxies through Tauri's local image proxy so cross-origin posters never taint the canvas.
 */
export async function extractArtworkPalette(
  imageUrl?: string | null,
): Promise<ArtworkPalette | null> {
  const url = imageUrl?.trim();
  if (!url) return null;
  const cached = PALETTE_CACHE.get(url);
  if (cached) return cached;
  const persistedRgb = readDiskColor(url);
  if (persistedRgb) {
    const p = buildPaletteFromRgb(persistedRgb[0], persistedRgb[1], persistedRgb[2]);
    setCached(url, p);
    return p;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return fallbackPaletteFromSeed(url);
  }

  let resolved = url;
  if (api.isTauriEnv() && /^https?:\/\//i.test(url)) {
    try {
      resolved = await api.createImageProxyUrl(url);
    } catch {
      resolved = url;
    }
  }

  return new Promise<ArtworkPalette | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const finish = (p: ArtworkPalette | null) => {
      if (settled) return;
      settled = true;
      if (p) setCached(url, p);
      resolve(p);
    };

    const timer = window.setTimeout(() => finish(fallbackPaletteFromSeed(url)), 3500);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          finish(fallbackPaletteFromSeed(url));
          return;
        }
        ctx.drawImage(img, 0, 0, 24, 24);
        const { data } = ctx.getImageData(0, 0, 24, 24);

        // Cluster saturated pixels into 12 hue buckets to pick the dominant vibrant color.
        const buckets = new Array(12).fill(0).map(() => ({ weight: 0, r: 0, g: 0, b: 0 }));
        let totalR = 0;
        let totalG = 0;
        let totalB = 0;
        let totalN = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          totalR += r;
          totalG += g;
          totalB += b;
          totalN += 1;

          const [h, s, l] = rgbToHsl(r, g, b);
          if (l < 0.1 || l > 0.92 || s < 0.18) continue;
          const idx = Math.min(11, Math.floor(h * 12));
          const weight = s * (1 - Math.abs(l - 0.48) * 1.4);
          buckets[idx].weight += weight;
          buckets[idx].r += r * weight;
          buckets[idx].g += g * weight;
          buckets[idx].b += b * weight;
        }

        let best = buckets[0];
        for (const bucket of buckets) {
          if (bucket.weight > best.weight) best = bucket;
        }

        if (best.weight > 0.5) {
          const rgb: [number, number, number] = [
            best.r / best.weight,
            best.g / best.weight,
            best.b / best.weight,
          ];
          writeDiskColor(url, rgb);
          finish(buildPaletteFromRgb(rgb[0], rgb[1], rgb[2]));
        } else if (totalN > 0) {
          const rgb: [number, number, number] = [
            totalR / totalN,
            totalG / totalN,
            totalB / totalN,
          ];
          writeDiskColor(url, rgb);
          finish(buildPaletteFromRgb(rgb[0], rgb[1], rgb[2]));
        } else {
          finish(fallbackPaletteFromSeed(url));
        }
      } catch {
        finish(fallbackPaletteFromSeed(url));
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      finish(fallbackPaletteFromSeed(url));
    };
    img.src = resolved;
  });
}
