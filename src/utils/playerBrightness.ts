export const DEFAULT_PLAYER_BRIGHTNESS_PCT = 50;
export const PLAYER_BRIGHTNESS_STORAGE_KEY = 'openstream.playerBrightnessPct';

export function clampPlayerBrightness(pct: number): number {
  if (!Number.isFinite(pct)) return DEFAULT_PLAYER_BRIGHTNESS_PCT;
  return Math.round(Math.min(100, Math.max(0, pct)));
}

export function loadSavedPlayerBrightness(): number {
  try {
    if (typeof localStorage === 'undefined') {
      return DEFAULT_PLAYER_BRIGHTNESS_PCT;
    }
    const raw = localStorage.getItem(PLAYER_BRIGHTNESS_STORAGE_KEY);
    if (raw === null || raw.trim() === '') {
      return DEFAULT_PLAYER_BRIGHTNESS_PCT;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed)
      ? clampPlayerBrightness(parsed)
      : DEFAULT_PLAYER_BRIGHTNESS_PCT;
  } catch {
    return DEFAULT_PLAYER_BRIGHTNESS_PCT;
  }
}

export function savePlayerBrightness(pct: number): number {
  const clamped = clampPlayerBrightness(pct);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PLAYER_BRIGHTNESS_STORAGE_KEY, String(clamped));
    }
  } catch {
    // Ignore storage quota/availability errors on restricted WebViews.
  }
  return clamped;
}
