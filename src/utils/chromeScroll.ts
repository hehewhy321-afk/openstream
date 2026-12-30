import { useCallback, useRef, type UIEvent } from 'react';
import { useApp } from '../context/AppContext';

/**
 * Pure state machine deciding whether the floating bottom dock / FABs should hide on scroll.
 */
export function computeNextChromeHidden(
  prevHidden: boolean,
  scrollTop: number,
  prevScrollTop: number,
): boolean {
  if (!Number.isFinite(scrollTop) || scrollTop <= 28) return false;
  const delta = scrollTop - prevScrollTop;
  if (delta > 16 && scrollTop > 68) return true;
  if (delta < -10) return false;
  return prevHidden;
}

/**
 * Hook that attaches to a scrollable page container and smoothly hides/shows
 * the floating navigation bar and screen-level FABs based on scroll direction.
 */
export function useChromeAutoHide() {
  const { mobileChromeHidden, setMobileChromeHidden, settings } = useApp();
  const lastScrollTopRef = useRef(0);
  const hiddenRef = useRef(mobileChromeHidden);
  hiddenRef.current = mobileChromeHidden;

  const handleScrollTop = useCallback(
    (scrollTop: number) => {
      if (!(settings.autoHideNavOnScroll ?? true)) {
        if (hiddenRef.current) {
          hiddenRef.current = false;
          setMobileChromeHidden(false);
        }
        lastScrollTopRef.current = scrollTop;
        return;
      }
      const next = computeNextChromeHidden(
        hiddenRef.current,
        scrollTop,
        lastScrollTopRef.current,
      );
      lastScrollTopRef.current = scrollTop;
      if (next !== hiddenRef.current) {
        hiddenRef.current = next;
        setMobileChromeHidden(next);
      }
    },
    [setMobileChromeHidden, settings.autoHideNavOnScroll],
  );

  const onScroll = useCallback(
    (e: UIEvent<HTMLElement>) => {
      handleScrollTop(e.currentTarget.scrollTop);
    },
    [handleScrollTop],
  );

  return { onScroll, handleScrollTop };
}

export function triggerHaptic(enabled: boolean, ms = 8) {
  if (!enabled) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // ignore unsupported vibration API
  }
}
