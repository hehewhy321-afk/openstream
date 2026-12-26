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
