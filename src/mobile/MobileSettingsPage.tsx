import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Download,
  Paintbrush,
  Play,
  Puzzle,
  Search,
  Shield,
  Users,
  Wrench,
} from 'lucide-react';
import * as api from '../api/tauri';
import { useApp } from '../context/AppContext';
import { MobileExtensionsPage } from './MobileExtensionsPage';
import { MobileGuidePage } from './MobileGuidePage';
import {
  MobileAccountsSettings,
  MobileGeneralSettings,
  MobileLayoutSettings,
  MobilePlayerSettings,
  MobileUpdatesBackupSettings,
} from './MobileSettingsSubPages';
import { MobileWatchTogetherPage } from './MobileWatchTogetherPage';

type SettingsSubView =
  | null
  | 'general'
  | 'player'
  | 'layout'
  | 'updates'
  | 'accounts'
  | 'extensions'
  | 'watch_together'
  | 'guide';

interface SettingsRow {
  id: Exclude<SettingsSubView, null>;
  title: string;
  subtitle: string;
  icon: typeof Wrench;
  group: 'core' | 'social';
}

const ROWS: SettingsRow[] = [
  {
    id: 'general',
    title: 'General',
    subtitle: 'Language, Downloads, Battery, GitHub Proxy, DoH',
    icon: Wrench,
    group: 'core',
  },
  {
    id: 'player',
    title: 'Player',
    subtitle: 'Quality, Source Priority, HUD, Gestures, Cache',
    icon: Play,
    group: 'core',
  },
  {
    id: 'layout',
    title: 'Layout & Look',
    subtitle: 'Liquid Glass, Theme, Colors, Posters, Search Filters',
    icon: Paintbrush,
    group: 'core',
  },
  {
    id: 'updates',
    title: 'Updates & Backup',
    subtitle: 'Pre-releases, Auto-Backup, Plugins, Logs',
    icon: Download,
    group: 'core',
  },
  {
    id: 'accounts',
    title: 'Accounts & Security',
    subtitle: 'Profiles, Biometric Lock, PIN, API Keys',
    icon: Shield,
    group: 'core',
  },
  {
    id: 'extensions',
    title: 'Extensions',
    subtitle: 'Manage repositories, browse & install .cs3 plugins',
    icon: Puzzle,
    group: 'social',
  },
  {
    id: 'watch_together',
    title: 'Watch Together',
    subtitle: 'Sync playback rooms with friends over LAN or P2P',
    icon: Users,
    group: 'social',
  },
  {
    id: 'guide',
    title: 'Guide & Help',
    subtitle: 'Setup steps, ISP bypass tips, FAQ',
    icon: BookOpen,
    group: 'social',
  },
];

export function MobileSettingsPage() {
  const { activeProfile, setProfileModalOpen } = useApp();
  const [query, setQuery] = useState('');
  const [subView, setSubView] = useState<SettingsSubView>(null);
  const [appVersion, setAppVersion] = useState('0.2.10');
  const [scrolled, setScrolled] = useState(false);
  const scrolledRef = useRef(false);

  useEffect(() => {
    api
      .getAppVersion()
      .then((v) => {
        if (v) setAppVersion(v);
      })
      .catch(() => {});
  }, []);

  // Register Settings sub-back handler inside per-tab map so inactive tabs never clobber it.
  useEffect(() => {
    const win = window as unknown as {
      __csMobileSubBackMap?: Record<string, (() => boolean) | undefined>;
    };
    if (!win.__csMobileSubBackMap) win.__csMobileSubBackMap = {};
    win.__csMobileSubBackMap.settings = () => {
      if (subView === 'extensions' && win.__csMobileSubBackMap?.extensions?.()) {
        return true;
      }
      if (subView !== null) {
        setSubView(null);
        return true;
      }
      return false;
    };
    return () => {
      if (win.__csMobileSubBackMap) delete win.__csMobileSubBackMap.settings;
    };
  }, [subView]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ROWS;
    return ROWS.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.subtitle.toLowerCase().includes(q),
    );
  }, [query]);

  if (subView === 'extensions') {
    return <MobileExtensionsPage onBack={() => setSubView(null)} />;
  }

  if (subView) {
    const row = ROWS.find((r) => r.id === subView);
    return (
      <div className="cs-page-push-in flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
        <div
          style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
          className="flex shrink-0 items-center gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-3 pb-3"
        >
          <button
            type="button"
            onClick={() => setSubView(null)}
            aria-label="Back to settings"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] active:bg-[var(--bg-control)]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="truncate text-base font-bold">
            {row?.title || 'Settings'}
          </h1>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          {subView === 'general' ? (
            <MobileGeneralSettings />
          ) : subView === 'player' ? (
            <MobilePlayerSettings />
          ) : subView === 'layout' ? (
            <MobileLayoutSettings />
          ) : subView === 'updates' ? (
            <MobileUpdatesBackupSettings />
          ) : subView === 'accounts' ? (
            <MobileAccountsSettings />
          ) : subView === 'watch_together' ? (
            <MobileWatchTogetherPage />
          ) : (
            <MobileGuidePage />
          )}
        </div>
      </div>
    );
  }

  const coreRows = filteredRows.filter((r) => r.group === 'core');
  const socialRows = filteredRows.filter((r) => r.group === 'social');

  const renderRowGroup = (list: SettingsRow[]) => (
    <div className="liquid-glass-card divide-y divide-[var(--border-hairline)] overflow-hidden rounded-3xl">
      {list.map(({ id, title, subtitle, icon: Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => setSubView(id)}
          className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors active:bg-[var(--bg-control)]"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-brand-soft)] text-[var(--accent-brand)]">
            <Icon className="h-5 w-5" strokeWidth={1.9} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] font-semibold text-[var(--text-primary)]">{title}</p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--text-secondary)]">
              {subtitle}
            </p>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
        </button>
      ))}
    </div>
  );

  return (
    <div
      onScroll={(e) => {
        const next = e.currentTarget.scrollTop > 12;
        if (next !== scrolledRef.current) {
          scrolledRef.current = next;
          setScrolled(next);
        }
      }}
      style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 12px)', paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 96px)' }}
      className="flex h-full flex-col overflow-y-auto bg-[var(--bg-stage)] px-4 text-[var(--text-primary)]"
    >
      {/* Scroll-aware status-bar blur guarding phone safe area */}
      <div
        style={{ height: 'calc(var(--cs-inset-top, 38px) + 20px)' }}
        className={`home-status-blur pointer-events-none fixed inset-x-0 top-0 z-30 transition-opacity duration-250 ${
          scrolled ? 'opacity-100' : 'opacity-0'
        }`}
      />
      {/* Watching Profile Card at top of Settings */}
      <button
        type="button"
        onClick={() => setProfileModalOpen(true)}
        className="mb-4 flex items-center gap-4 rounded-2xl bg-[var(--bg-card)] p-4 text-left ring-1 ring-[var(--border-hairline)] active:bg-[var(--bg-control)]"
      >
        <div
          style={{ backgroundColor: activeProfile?.avatarColor || '#F5B82E' }}
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-2xl shadow-lg ring-2 ring-[var(--border-hairline)]"
        >
          {activeProfile?.avatarEmoji || '🎬'}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-lg font-bold text-[var(--text-primary)]">
              {activeProfile?.name || 'Default'}
            </h1>
            {activeProfile?.isKids && (
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                Kids
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Tap to switch watching profile
          </p>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
      </button>

      {/* Search pill */}
      <div className="relative mb-5">
        <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search settings..."
          className="h-11 w-full rounded-full bg-[var(--bg-control)] pr-4 pl-11 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
        />
      </div>

      <div className="space-y-5">
        {coreRows.length > 0 && (
          <div className="space-y-2">
            <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              App Settings
            </p>
            {renderRowGroup(coreRows)}
          </div>
        )}
        {socialRows.length > 0 && (
          <div className="space-y-2">
            <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Ecosystem &amp; Help
            </p>
            {renderRowGroup(socialRows)}
          </div>
        )}
      </div>

      <p className="mt-auto pt-8 text-center text-[11px] font-medium text-[var(--text-muted)]">
        {appVersion || '0.2.10'} • CloudStream Android
      </p>
    </div>
  );
}
