import { useEffect, useState } from 'react';
import { Home, Layers, Pause, Play, Puzzle, Search, X } from 'lucide-react';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import type { NavTab } from '../types/cloudstream';
import { extractArtworkPalette, type ArtworkPalette } from '../utils/artworkColor';

interface MobileTabDef {
  id: NavTab;
  icon: typeof Home;
  label: string;
}

const TABS: MobileTabDef[] = [
  { id: 'home', icon: Home, label: 'Home' },
  { id: 'search', icon: Search, label: 'Search' },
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
          : 'cs-expressive-dock pointer-events-auto flex w-full max-w-[420px] flex-col rounded-[26px] px-3 pt-2.5 pb-2 shadow-2xl'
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
    activeTab === 'downloads' ||
    activeTab === 'settings' ||
    activeTab === 'watch_together' ||
    activeTab === 'guide';

  const resolvedTab: NavTab = isLibrarySubTab ? 'library' : activeTab;

  const dockStyle =
    showMini && miniPalette
      ? {
          backgroundColor: miniPalette.surfaceElevated,
          borderColor: 'rgba(255,255,255,0.12)',
        }
      : undefined;

  const pillBg = showMini && miniPalette ? miniPalette.accent : 'var(--accent-brand)';
  const pillFg = showMini && miniPalette ? miniPalette.accentFg : 'var(--accent-brand-fg,#14171C)';

  return (
    <div
      style={{ bottom: 'calc(var(--cs-inset-bottom, 18px) + 10px)' }}
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-3.5"
    >
      <div
        style={dockStyle}
        className={`cs-expressive-dock pointer-events-auto flex w-full max-w-[420px] flex-col overflow-hidden ${
          showMini ? 'rounded-[28px]' : 'rounded-full'
        }`}
      >
        {showMini && <MiniPlayerStrip embedded palette={miniPalette} />}

        <nav
          aria-label="Mobile navigation"
          className={`flex items-center justify-between gap-1 ${
            showMini ? 'px-2 pt-1 pb-2' : 'p-1.5'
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
                onClick={() => setActiveTab(id)}
                style={active ? { backgroundColor: pillBg, color: pillFg } : undefined}
                className={`relative flex items-center justify-center gap-1.5 rounded-full transition-all duration-200 active:scale-95 ${
                  active
                    ? 'flex-[1.55] px-3.5 py-2.5 shadow-sm'
                    : 'flex-1 px-2 py-2.5 text-[var(--text-secondary)]'
                }`}
              >
                <Icon
                  className="h-[19px] w-[19px] shrink-0"
                  strokeWidth={active ? 2.4 : 1.9}
                />
                {active && (
                  <span className="truncate text-[12px] font-bold leading-none tracking-tight">
                    {label}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
