export type ExtractorMode = 'play' | 'download' | 'sources';

export function isLocalMediaPath(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('/') ||
    trimmed.startsWith('file://') ||
    trimmed.startsWith('content://') ||
    /^[A-Za-z]:[\\/]/.test(trimmed)
  );
}

export function shouldAutoPlayStream(
  mode: ExtractorMode | undefined,
  autoPlayIfBuiltin: boolean | undefined,
  playerMode: string,
): boolean {
  const effectiveMode = mode ?? 'play';
  const effectiveAuto = autoPlayIfBuiltin ?? true;
  return effectiveMode === 'play' && effectiveAuto && playerMode === 'builtin';
}

export const LOCK_PROMPT_MS = 2000;

export function createLockPromptController(
  onVisibilityChange: (visible: boolean) => void,
  delayMs: number = LOCK_PROMPT_MS,
) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let visible = false;

  const clear = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const hide = () => {
    clear();
    visible = false;
    onVisibilityChange(false);
  };

  const reveal = () => {
    clear();
    visible = true;
    onVisibilityChange(true);
    timer = setTimeout(() => {
      timer = null;
      visible = false;
      onVisibilityChange(false);
    }, delayMs);
  };

  const toggle = () => {
    if (visible) hide();
    else reveal();
  };

  return {
    reveal,
    hide,
    toggle,
    clear,
    isVisible: () => visible,
  };
}

export function normalizeHexAccent(hex: string | undefined | null): string {
  const fallback = '#F5B82E';
  if (!hex) return fallback;
  const trimmed = hex.trim();
  return /^#[0-9A-Fa-f]{6}$/.test(trimmed) ? trimmed : fallback;
}

export type SourcePriority = 'quality' | 'speed' | 'hls_first' | 'mp4_first';

export function applySourcePriority<
  T extends { quality?: number; linkType?: string; url?: string },
>(links: T[], priority: SourcePriority | string | undefined): T[] {
  const mode = priority || 'quality';
  const copy = [...links];
  const isHls = (l: T) =>
    l.linkType === 'M3u8' || (l.url || '').toLowerCase().includes('.m3u8');
  const isMp4 = (l: T) =>
    (l.linkType === 'Video' || (l.url || '').toLowerCase().includes('.mp4')) &&
    !isHls(l);

  copy.sort((a, b) => {
    if (mode === 'hls_first') {
      const ha = isHls(a) ? 1 : 0;
      const hb = isHls(b) ? 1 : 0;
      if (hb !== ha) return hb - ha;
    } else if (mode === 'mp4_first') {
      const ma = isMp4(a) ? 1 : 0;
      const mb = isMp4(b) ? 1 : 0;
      if (mb !== ma) return mb - ma;
    } else if (mode === 'speed') {
      // Balance quality (cap preference at 1080p) and prefer adaptive HLS
      const qa = (a.quality || 0) === 1080 ? 1500 : Math.min(1200, a.quality || 0);
      const qb = (b.quality || 0) === 1080 ? 1500 : Math.min(1200, b.quality || 0);
      const sa = qa + (isHls(a) ? 300 : 0);
      const sb = qb + (isHls(b) ? 300 : 0);
      if (sb !== sa) return sb - sa;
    }
    return (b.quality || 0) - (a.quality || 0);
  });
  return copy;
}

export function truncateTitle(title: string, maxChars: number | undefined): string {
  const limit = maxChars ?? 0;
  if (!limit || limit <= 0 || title.length <= limit) return title;
  return `${title.slice(0, Math.max(1, limit - 1)).trimEnd()}…`;
}

export function shouldHideSearchItemByQuality(
  qualityLabelText: string | null | undefined,
  hiddenQualities: string[] | undefined,
): boolean {
  if (!hiddenQualities || hiddenQualities.length === 0 || !qualityLabelText) {
    return false;
  }
  const q = qualityLabelText.trim().toLowerCase();
  return hiddenQualities.some((h) => {
    const token = h.trim().toLowerCase();
    return Boolean(token) && q.includes(token);
  });
}

export const MOBILE_TAB_ORDER = [
  'home',
  'search',
  'library',
  'downloads',
  'settings',
] as const;

export function getTabDirection(fromTab: string, toTab: string): 1 | -1 | 0 {
  if (fromTab === toTab) return 0;
  const fromIdx = MOBILE_TAB_ORDER.indexOf(
    fromTab as (typeof MOBILE_TAB_ORDER)[number],
  );
  const toIdx = MOBILE_TAB_ORDER.indexOf(
    toTab as (typeof MOBILE_TAB_ORDER)[number],
  );
  if (fromIdx === -1 || toIdx === -1) return 1;
  return toIdx > fromIdx ? 1 : -1;
}

export function computeScrubTime(
  clientX: number,
  rectLeft: number,
  rectWidth: number,
  duration: number,
): number {
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(rectWidth) || rectWidth <= 0) {
    return 0;
  }
  const ratio = Math.min(1, Math.max(0, (clientX - rectLeft) / rectWidth));
  return ratio * duration;
}

export function getContrastTextColor(hex: string): '#111827' | '#FFFFFF' {
  const clean = normalizeHexAccent(hex).replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const lum = 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
  return lum > 0.42 ? '#111827' : '#FFFFFF';
}

export function getMobilePosterLayout(posterSize?: string): {
  cardWidthClass: string;
  gridColsClass: string;
} {
  switch (posterSize) {
    case 'compact':
      return { cardWidthClass: 'w-[96px] shrink-0', gridColsClass: 'grid-cols-4 gap-2' };
    case 'large':
      return { cardWidthClass: 'w-[144px] shrink-0', gridColsClass: 'grid-cols-2 gap-3' };
    default:
      return { cardWidthClass: 'w-[116px] shrink-0', gridColsClass: 'grid-cols-3 gap-2.5' };
  }
}

export function extractItemYear(
  year?: number | null,
  title?: string | null,
): number | null {
  if (typeof year === 'number' && Number.isFinite(year) && year >= 1900 && year <= 2100) {
    return Math.round(year);
  }
  if (!title) return null;
  const match = title.match(/(?:\(|\[|\b)(19\d{2}|20\d{2})(?:\)|\]|\b)/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return parsed >= 1900 && parsed <= 2100 ? parsed : null;
}
