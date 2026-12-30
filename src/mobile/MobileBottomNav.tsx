import { useEffect, useState } from 'react';
import { Download, Home, Layers, Pause, Play, Puzzle, Search, X } from 'lucide-react';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import type { NavTab } from '../types/cloudstream';
import { extractArtworkPalette, type ArtworkPalette } from '../utils/artworkColor';
import { triggerHaptic } from '../utils/chromeScroll';

interface MobileTabDef {
  id: NavTab;
  icon: typeof Home;
  label: string;
}

const TABS: MobileTabDef[] = [
  { id: 'home', icon: Home, label: 'Home' },
  { id: 'search', icon: Search, label: 'Search' },
  { id: 'downloads', icon: Download, label: 'Downloads' },
  { id: 'extensions', icon: Puzzle, label: 'Sources' },
  { id: 'library', icon: Layers, label: 'Your stuff' },
];

export function MiniPlayerStrip({
  embedded = false,
  palette,
}: {
  embedded?: boolean;
  palette: ArtworkPalette | null;
}) {
  const {
    activePlayback,
    playbackMinimized,
    restorePlayback,
    closePlayback,
    miniPlayerSnapshot,
    toggleMiniPlayerPause,
  } = useApp();

  if (!activePlayback || !playbackMinimized) return null;

  const pct =
    miniPlayerSnapshot.duration > 0
      ? Math.min(100, Math.max(0, (miniPlayerSnapshot.timePos / miniPlayerSnapshot.duration) * 100))
      : 0;
  const subLabel = [
    activePlayback.season != null ? `S${activePlayback.season}` : null,
    activePlayback.episode != null ? `E${activePlayback.episode}` : null,
    activePlayback.episodeName || null,
  ]
    .filter(Boolean)
    .join(' · ');

  const accent = palette?.accent ?? 'var(--accent-brand)';
  const accentFg = palette?.accentFg ?? '#14171C';

  return (
    <div
      style={
        embedded
          ? undefined
          : {
              backgroundColor: palette?.surfaceElevated ?? 'var(--glass-bg-elevated)',
              borderColor: 'rgba(255,255,255,0.14)',
            }
      }
      className={
        embedded
          ? 'px-3 pt-2.5 pb-1.5'
          : 'cs-expressive-dock pointer-events-auto flex w-full max-w-[440px] flex-col rounded-[26px] px-3 pt-2.5 pb-2 shadow-2xl'
      }
    >
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={restorePlayback}
          aria-label="Restore video player"
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left active:opacity-85"
        >
          <div className="relative h-11 w-[72px] shrink-0 overflow-hidden rounded-xl bg-black/50">
            <ProxiedImage
              src={activePlayback.posterUrl}
              alt={activePlayback.title}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold leading-tight text-white">
              {activePlayback.title}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-white/75">
              {subLabel || 'Tap to expand'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={toggleMiniPlayerPause}
          aria-label={miniPlayerSnapshot.paused ? 'Play' : 'Pause'}
          style={{ backgroundColor: accent, color: accentFg }}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl shadow-sm transition-transform active:scale-92"
        >
          {miniPlayerSnapshot.paused ? (
            <Play className="h-4.5 w-4.5 fill-current pl-0.5" />
          ) : (
            <Pause className="h-4.5 w-4.5 fill-current" />
          )}
        </button>

        <button
          type="button"
          onClick={closePlayback}
          aria-label="Close player"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/80 active:bg-white/15"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      <div className="mt-2 flex items-center gap-1.5 px-0.5">
        <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/18">
          <div
            style={{ width: `${pct}%`, backgroundColor: accent }}
            className="h-full rounded-full transition-[width] duration-200"
          />
        </div>
        <span
          style={{ backgroundColor: accent }}
          className="h-1 w-1 rounded-full opacity-80"
        />
      </div>
    </div>
  );
}

export function MobileBottomNav() {
  const {
    activeTab,
    setActiveTab,
    selectedMedia,
    activePlayback,
    playbackMinimized,
    settings,
    mobileChromeHidden,
    newEpisodesCount,
  } = useApp();

  const [miniPalette, setMiniPalette] = useState<ArtworkPalette | null>(null);
  const showMini = Boolean(activePlayback && playbackMinimized);

  useEffect(() => {
    if (!showMini || !activePlayback?.posterUrl || !(settings.dynamicArtworkColor ?? true)) {
      setMiniPalette(null);
      return;
    }
    let cancelled = false;
    extractArtworkPalette(activePlayback.posterUrl)
      .then((p) => {
        if (!cancelled) setMiniPalette(p);
      })
      .catch(() => {
        if (!cancelled) setMiniPalette(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activePlayback?.posterUrl, settings.dynamicArtworkColor, showMini]);

  if (activePlayback && !playbackMinimized) return null;

  const isLibrarySubTab =
    activeTab === 'library' ||
    activeTab === 'settings' ||
    activeTab === 'watch_together' ||
    activeTab === 'guide';

  const resolvedTab: NavTab = isLibrarySubTab ? 'library' : activeTab;

  const isPinned = settings.navBarStyle === 'pinned';
  const shouldHide = mobileChromeHidden && !showMini && !selectedMedia;

  const dockStyle =
    showMini && miniPalette
      ? {
          backgroundColor: `rgba(${miniPalette.bgRgb}, 0.62)`,
          borderColor: 'rgba(255,255,255,0.2)',
        }
      : undefined;

  const activeAccent = showMini && miniPalette ? miniPalette.accent : 'var(--accent-brand)';

  return (
    <div
      style={
        isPinned
          ? { bottom: 0 }
          : { bottom: 'calc(var(--cs-inset-bottom, 18px) + 10px)' }
      }
      className={`pointer-events-none fixed inset-x-0 z-40 flex justify-center transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        isPinned ? 'px-0' : 'px-3.5'
      } ${
        shouldHide ? 'translate-y-[145%] opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <div
        style={
          isPinned
            ? {
                ...dockStyle,
                paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 6px)',
              }
            : dockStyle
        }
        className={`cs-apple-glass-dock flex w-full flex-col overflow-hidden ${
          shouldHide ? 'pointer-events-none' : 'pointer-events-auto'
        } ${
          isPinned
            ? 'rounded-t-[28px] border-x-0 border-b-0 pt-1'
            : 'max-w-[432px] rounded-[30px]'
        }`}
      >
        {showMini && <MiniPlayerStrip embedded palette={miniPalette} />}

        <nav
          aria-label="Mobile navigation"
          className={`flex items-center justify-between gap-0.5 ${
            showMini ? 'px-2 pt-1 pb-1.5' : 'px-2 py-1.5'
          }`}
        >
          {TABS.map(({ id, icon: Icon, label }) => {
            const active =
              !selectedMedia &&
              (id === 'library' ? isLibrarySubTab : resolvedTab === id);
            return (
              <button
                key={id}
                type="button"
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  triggerHaptic(settings.hapticsEnabled ?? true, 8);
                  setActiveTab(id);
                }}
                className="group flex flex-1 flex-col items-center justify-center gap-0.5 rounded-[22px] py-0.5 transition-transform active:scale-92"
              >
                <span
                  style={active ? { color: activeAccent } : undefined}
                  className={`relative flex h-8 w-12 items-center justify-center rounded-full transition-all duration-200 ${
                    active
                      ? 'cs-apple-glass-pill-active'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon
                    className="h-[18px] w-[18px] shrink-0"
                    strokeWidth={active ? 2.35 : 1.85}
                  />
                  {id === 'library' && newEpisodesCount > 0 && (
                    <span className="absolute top-1 right-2.5 h-2 w-2 rounded-full bg-emerald-400 ring-1 ring-black/40" />
                  )}
                </span>
                <span
                  className={`whitespace-nowrap text-[10px] leading-none tracking-tight transition-colors ${
                    active
                      ? 'font-bold text-[var(--text-primary)]'
                      : 'font-medium text-[var(--text-secondary)]'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
