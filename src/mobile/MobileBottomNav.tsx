import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { Download, Folder, Home, Search, Settings } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { NavTab } from '../types/cloudstream';

interface MobileTabDef {
  id: NavTab;
  icon: typeof Home;
  label: string;
}

const TABS: MobileTabDef[] = [
  { id: 'home', icon: Home, label: 'Home' },
  { id: 'search', icon: Search, label: 'Search' },
  { id: 'library', icon: Folder, label: 'Library' },
  { id: 'downloads', icon: Download, label: 'Downloads' },
  { id: 'settings', icon: Settings, label: 'Settings' },
];

export function MobileBottomNav() {
  const { activeTab, setActiveTab, selectedMedia, activePlayback } = useApp();

  const isSettingsSubTab =
    activeTab === 'settings' ||
    activeTab === 'extensions' ||
    activeTab === 'watch_together' ||
    activeTab === 'guide';

  const resolvedTab: NavTab = isSettingsSubTab ? 'settings' : activeTab;
  const activeIndex = selectedMedia
    ? -1
    : TABS.findIndex((t) => t.id === resolvedTab);

  const prevIndexRef = useRef<number>(activeIndex >= 0 ? activeIndex : 0);
  const [animState, setAnimState] = useState<{
    from: number;
    to: number;
    nonce: number;
  }>(() => ({
    from: activeIndex >= 0 ? activeIndex : 0,
    to: activeIndex >= 0 ? activeIndex : 0,
    nonce: 0,
  }));

  useEffect(() => {
    if (activeIndex < 0) return;
    if (prevIndexRef.current !== activeIndex) {
      const from = prevIndexRef.current;
      prevIndexRef.current = activeIndex;
      setAnimState((prev) => ({
        from,
        to: activeIndex,
        nonce: prev.nonce + 1,
      }));
    }
  }, [activeIndex]);

  if (activePlayback) return null;

  const isMoving = animState.from !== animState.to && activeIndex >= 0;
  const mid = (animState.from + animState.to) / 2;
  const stretchX = Math.min(2.85, 1 + Math.abs(animState.to - animState.from) * 0.52);

  const lavaStyle: CSSProperties = isMoving
    ? ({
        width: `calc((100% - 12px) / ${TABS.length})`,
        transform: `translate3d(${activeIndex * 100}%, 0, 0)`,
        '--lava-from': `${animState.from * 100}%`,
        '--lava-mid': `${mid * 100}%`,
        '--lava-to': `${animState.to * 100}%`,
        '--lava-sx': stretchX.toFixed(3),
      } as CSSProperties)
    : {
        width: `calc((100% - 12px) / ${TABS.length})`,
        transform: `translate3d(${Math.max(0, activeIndex) * 100}%, 0, 0)`,
      };

  return (
    <div
      style={{
        bottom: 'calc(var(--cs-inset-bottom, 18px) + 10px)',
      }}
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4"
    >
      <nav
        aria-label="Mobile navigation"
        className="liquid-glass-dock pointer-events-auto relative flex w-full max-w-[420px] items-center rounded-full p-1.5"
      >
        {/* Stretchy lava / liquid glass active capsule */}
        {activeIndex >= 0 && (
          <div
            key={animState.nonce}
            aria-hidden="true"
            style={lavaStyle}
            className={`liquid-glass-lava pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 rounded-full ${
              isMoving ? 'liquid-glass-lava--moving' : ''
            }`}
          />
        )}

        {TABS.map(({ id, icon: Icon, label }) => {
          const active =
            !selectedMedia &&
            (id === 'settings' ? isSettingsSubTab : activeTab === id);
          return (
            <button
              key={id}
              type="button"
              aria-label={label}
              aria-current={active ? 'page' : undefined}
              onClick={() => setActiveTab(id)}
              className={`relative z-10 flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-2 transition-colors duration-250 active:scale-90 ${
                active
                  ? 'text-[var(--accent-brand)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Icon
                className={`h-[20px] w-[20px] transition-transform duration-300 ${
                  active ? 'scale-105' : 'scale-100'
                }`}
                style={{ transitionTimingFunction: 'var(--spring-glass)' }}
                strokeWidth={active ? 2.3 : 1.8}
              />
              <span
                className={`text-[9.5px] leading-none tracking-tight ${
                  active ? 'font-bold' : 'font-medium opacity-80'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
