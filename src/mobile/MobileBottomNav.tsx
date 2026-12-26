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

  return (
    <div
      style={{
        bottom: 'calc(var(--cs-inset-bottom, 18px) + 10px)',
      }}
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4"
    >
      <nav
        aria-label="Mobile navigation"
        className="liquid-glass-dock pointer-events-auto flex w-full max-w-[420px] items-center justify-between gap-1 rounded-full p-1.5"
      >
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
              className={`relative flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full py-2 transition-all duration-200 active:scale-90 ${
                active
                  ? 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand)] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="h-[20px] w-[20px]" strokeWidth={active ? 2.3 : 1.8} />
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
