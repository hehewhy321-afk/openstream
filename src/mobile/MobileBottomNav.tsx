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
    <nav
      aria-label="Mobile navigation"
      style={{
        paddingTop: '10px',
        paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 8px)',
      }}
      className="flex min-h-[68px] shrink-0 items-center justify-around border-t border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-2"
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
            onClick={() => setActiveTab(id)}
            className={`flex h-10 w-16 items-center justify-center rounded-full transition-colors ${
              active
                ? 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand)]'
                : 'text-[var(--text-secondary)] active:bg-[var(--bg-control)]'
            }`}
          >
            <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.3 : 1.8} />
          </button>
        );
      })}
    </nav>
  );
}
