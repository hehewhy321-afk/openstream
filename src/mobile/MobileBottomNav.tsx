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
  if (activePlayback) return null;

  const isSettingsSubTab =
    activeTab === 'settings' ||
    activeTab === 'extensions' ||
    activeTab === 'watch_together' ||
    activeTab === 'guide';

  const resolvedTab: NavTab = isSettingsSubTab ? 'settings' : activeTab;
  const activeIndex = selectedMedia
    ? -1
    : TABS.findIndex((t) => t.id === resolvedTab);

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
        {/* Sliding Apple Liquid Glass active lens */}
        {activeIndex >= 0 && (
          <div
            aria-hidden="true"
            style={{
              width: `calc((100% - 12px) / ${TABS.length})`,
              transform: `translate3d(calc(${activeIndex} * 100%), 0, 0)`,
            }}
            className="liquid-glass-lens pointer-events-none absolute top-1.5 bottom-1.5 left-1.5 rounded-full"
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
              className={`relative z-10 flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-2 transition-colors duration-200 active:scale-90 ${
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
