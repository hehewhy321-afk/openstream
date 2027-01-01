import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Captions,
  ChevronRight,
  Download,
  Gauge,
  Home,
  Palette,
  Play,
  Puzzle,
  RefreshCw,
  Search,
  Shield,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { getMascotTheme, MascotAvatar, parseProfileFace } from '../components/MascotAvatar';
import { useApp } from '../context/AppContext';
import { MobileDownloadsPage } from './MobileDownloadsPage';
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
  | 'downloads'
  | 'watch_together'
  | 'guide';

interface BentoTile {
  id: Exclude<SettingsSubView, null>;
  title: string;
  subtitle: string;
  keywords: string;
  icon: typeof Wrench;
  badgeBg: string;
  badgeFg: string;
  badgeShape: 'scallop' | 'clover' | 'rounded' | 'circle';
  group: 'app' | 'watching' | 'more';
}

export function MobileSettingsPage() {
  const { activeProfile, setProfileModalOpen, settings, goBack, canGoBack, setActiveTab } =
    useApp();
  const [query, setQuery] = useState('');
  const [subView, setSubView] = useState<SettingsSubView>(null);
  const [appVersion, setAppVersion] = useState('2.2.0');

  useEffect(() => {
    api
      .getAppVersion()
      .then((v) => {
        if (v) setAppVersion(v);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const win = window as unknown as {
      __csMobileSubBackMap?: Record<string, (() => boolean) | undefined>;
    };
    if (!win.__csMobileSubBackMap) win.__csMobileSubBackMap = {};
    win.__csMobileSubBackMap.settings = () => {
      if (subView === 'extensions' && win.__csMobileSubBackMap?.extensions?.()) return true;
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

  const parsedFace = parseProfileFace(activeProfile?.avatarEmoji, activeProfile?.id);
  const faceTheme = getMascotTheme(parsedFace.colorId);

  const tiles: BentoTile[] = useMemo(
    () => [
      {
        id: 'layout',
        title: 'Look and feel',
        subtitle: settings.dynamicArtworkColor
          ? 'Dynamic colours · 3D tilt & nav bar'
          : `${settings.theme} theme & custom accent`,
        keywords:
          'theme accent color dark amoled light glass dynamic poster size haptics vibration navbar floating pinned auto hide scroll tilt parallax 3d safe areas cutout',
        icon: Palette,
        badgeBg: '#2b4478',
        badgeFg: '#a8c7fa',
        badgeShape: 'scallop',
        group: 'app',
      },
      {
        id: 'general',
        title: 'Home & Network',
        subtitle: `${settings.contentMode === 'servers' ? 'Server Mode (Zero-Ext)' : 'Extension Mode'} · DNS: ${settings.dnsProvider}`,
        keywords:
          'general mode server zero extension vidarium watchly embed dns doh cloudflare language proxy download path battery startup home rows sections hide wifi only charging cache preload artwork source search order metered data',
        icon: Home,
        badgeBg: '#2b4478',
        badgeFg: '#a8c7fa',
        badgeShape: 'rounded',
        group: 'app',
      },
      {
        id: 'player',
        title: 'Playback',
        subtitle: `${settings.autoPlayNext ? 'Auto-play next' : `${settings.defaultPlaybackSpeed}× speed`}${
          settings.volumeBoostPercent > 100 ? ` · ${settings.volumeBoostPercent}% boost` : ''
        }`,
        keywords:
          'player autoplay pip speed gestures seek buffer decoder volume boost background playback controls hide timer hold rate skip',
        icon: Play,
        badgeBg: '#5c335e',
        badgeFg: '#f2bdf5',
        badgeShape: 'scallop',
        group: 'watching',
      },
      {
        id: 'player',
        title: 'Subtitles & audio',
        subtitle: settings.autoLoadSubtitles
          ? `Auto-load ${settings.preferredSubtitleLanguage.toUpperCase()}`
          : 'No subtitles',
        keywords: 'subtitles captions font color delay audio eq night mode boost',
        icon: Captions,
        badgeBg: '#5c335e',
        badgeFg: '#f2bdf5',
        badgeShape: 'clover',
        group: 'watching',
      },
      {
        id: 'extensions',
        title: 'Sources',
        subtitle: '.cs3 plugins & Stremio add-ons',
        keywords: 'extensions plugins repo stremio sources install order',
        icon: Puzzle,
        badgeBg: '#4c3857',
        badgeFg: '#e2c4f5',
        badgeShape: 'rounded',
        group: 'watching',
      },
      {
        id: 'downloads',
        title: 'Quality & offline',
        subtitle: `Up to ${settings.preferredQuality || 1080}p${
          settings.wifiOnlyDownloads ? ' · Wi-Fi only' : ''
        }`,
        keywords: 'quality 4k 1080p 720p mobile data downloads offline cleanup wifi charging',
        icon: Gauge,
        badgeBg: '#4c3857',
        badgeFg: '#e2c4f5',
        badgeShape: 'circle',
        group: 'watching',
      },
      {
        id: 'updates',
        title: 'Updates & backup',
        subtitle: `v${appVersion} · ${settings.autoBackupFrequency} backup`,
        keywords: 'updates prerelease backup export import restore logs diagnostics',
        icon: RefreshCw,
        badgeBg: '#27473c',
        badgeFg: '#9ef0ce',
        badgeShape: 'rounded',
        group: 'more',
      },
      {
        id: 'accounts',
        title: 'Profiles & Sync',
        subtitle: settings.biometricLockEnabled
          ? 'Biometric lock · LAN & folder sync'
          : settings.autoSyncFolder
            ? 'Auto folder sync on · App lock'
            : 'Profiles, LAN/folder sync & lock',
        keywords:
          'sync lan qr folder onedrive gdrive syncthing pc desktop pin biometric lock fingerprint security opensubtitles subdl pause history clear history notifications episodes kids profile',
        icon: Shield,
        badgeBg: '#473d24',
        badgeFg: '#ffe299',
        badgeShape: 'scallop',
        group: 'more',
      },
      {
        id: 'watch_together',
        title: 'Watch Together',
        subtitle: 'Sync playback with friends',
        keywords: 'watch party together lan p2p room sync',
        icon: Users,
        badgeBg: '#2b4478',
        badgeFg: '#a8c7fa',
        badgeShape: 'clover',
        group: 'more',
      },
      {
        id: 'guide',
        title: 'Guide & Help',
        subtitle: 'Setup, ISP tips & FAQ',
        keywords: 'guide help faq wiki onboarding',
        icon: BookOpen,
        badgeBg: '#363f52',
        badgeFg: '#cdd7f0',
        badgeShape: 'circle',
        group: 'more',
      },
    ],
    [appVersion, settings],
  );

  const filteredTiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tiles;
    return tiles.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.subtitle.toLowerCase().includes(q) ||
        t.keywords.includes(q),
    );
  }, [query, tiles]);

  if (subView === 'extensions') {
    return <MobileExtensionsPage onBack={() => setSubView(null)} />;
  }
  if (subView === 'downloads') {
    return (
      <div className="flex h-full flex-col bg-[var(--bg-stage)]">
        <div
          style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 8px)' }}
          className="flex shrink-0 items-center gap-2 px-4 pb-1"
        >
          <button
            type="button"
            onClick={() => setSubView(null)}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)]"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          <MobileDownloadsPage />
        </div>
      </div>
    );
  }

  if (subView) {
    const metaMap: Record<
      Exclude<SettingsSubView, null | 'extensions' | 'downloads'>,
      { title: string; icon: typeof Wrench; badgeBg: string; badgeFg: string }
    > = {
      general: { title: 'Home & Network', icon: Home, badgeBg: '#2b4478', badgeFg: '#a8c7fa' },
      player: { title: 'Playback & Audio', icon: Play, badgeBg: '#5c335e', badgeFg: '#f2bdf5' },
      layout: { title: 'Look and feel', icon: Palette, badgeBg: '#2b4478', badgeFg: '#a8c7fa' },
      updates: { title: 'Updates & Backup', icon: RefreshCw, badgeBg: '#27473c', badgeFg: '#9ef0ce' },
      accounts: { title: 'Security & Library', icon: Shield, badgeBg: '#473d24', badgeFg: '#ffe299' },
      watch_together: { title: 'Watch Together', icon: Users, badgeBg: '#2b4478', badgeFg: '#a8c7fa' },
      guide: { title: 'Guide & Help', icon: BookOpen, badgeBg: '#363f52', badgeFg: '#cdd7f0' },
    };
    const meta = metaMap[subView];
    const HeaderIcon = meta.icon;
    return (
      <div className="cs-page-push-in flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
        <div
          style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
          className="mx-auto flex w-full max-w-[680px] shrink-0 items-center justify-between gap-3 px-4 pb-3"
        >
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSubView(null)}
              aria-label="Back"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-92"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <h1 className="font-display truncate text-[23px] font-black tracking-tight">
              {meta.title}
            </h1>
          </div>
          <span
            style={{ backgroundColor: meta.badgeBg, color: meta.badgeFg }}
            className="cs-bento-icon-scallop flex h-10 w-10 shrink-0 items-center justify-center"
          >
            <HeaderIcon className="h-4.5 w-4.5" />
          </span>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden">
          {subView === 'general' && <MobileGeneralSettings />}
          {subView === 'player' && <MobilePlayerSettings />}
          {subView === 'layout' && <MobileLayoutSettings />}
          {subView === 'updates' && <MobileUpdatesBackupSettings />}
          {subView === 'accounts' && <MobileAccountsSettings />}
          {subView === 'watch_together' && <MobileWatchTogetherPage />}
          {subView === 'guide' && <MobileGuidePage />}
        </div>
      </div>
    );
  }

  const renderGroup = (label: string, groupId: BentoTile['group']) => {
    const list = filteredTiles.filter((t) => t.group === groupId);
    if (list.length === 0) return null;
    return (
      <section className="space-y-3">
        <h2 className="px-1 text-[14px] font-extrabold tracking-tight text-[#a8c7fa]">
          {label}
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          {list.map((tile) => {
            const Icon = tile.icon;
            const shapeClass =
              tile.badgeShape === 'scallop'
                ? 'cs-bento-icon-scallop'
                : tile.badgeShape === 'clover'
                  ? 'cs-bento-icon-clover'
                  : tile.badgeShape === 'circle'
                    ? 'rounded-full'
                    : 'rounded-2xl';
            return (
              <button
                key={`${tile.id}-${tile.title}`}
                type="button"
                onClick={() => setSubView(tile.id)}
                className="flex min-h-[146px] flex-col items-start justify-between rounded-[28px] bg-[var(--bg-card)] p-4 text-left ring-1 ring-[var(--border-hairline)] transition-transform active:scale-[0.97]"
              >
                <span
                  style={{ backgroundColor: tile.badgeBg, color: tile.badgeFg }}
                  className={`flex h-12 w-12 items-center justify-center ${shapeClass}`}
                >
                  <Icon className="h-5.5 w-5.5" />
                </span>
                <div className="mt-4 w-full">
                  <p className="font-display text-[15.5px] font-black leading-tight text-[var(--text-primary)]">
                    {tile.title}
                  </p>
                  <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-[var(--text-secondary)]">
                    {tile.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-stage)] px-4 pb-32 text-[var(--text-primary)]">
      <div className="mx-auto w-full max-w-[680px]">
        {/* Header */}
        <div style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}>
          <button
            type="button"
            onClick={() => (canGoBack ? goBack() : setActiveTab('home'))}
            aria-label="Back"
            className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-control)] active:scale-92"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-[36px] font-black leading-none tracking-tight">
            Settings
          </h1>
          <p className="mt-1.5 text-[13px] font-semibold text-[var(--text-secondary)]">
            OpenStream {appVersion}
          </p>
        </div>

        {/* Search Settings Pill (single clear button) */}
        <div className="relative mt-4">
          <Search className="pointer-events-none absolute top-1/2 left-4 h-4.5 w-4.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search settings"
            className="h-13 w-full rounded-full bg-[var(--bg-control)] pr-11 pl-11 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[#a8c7fa]/60"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="absolute top-1/2 right-3 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[var(--text-muted)] active:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Vibrant Profile Hero Banner */}
        <button
          type="button"
          onClick={() => setProfileModalOpen(true)}
          style={{ backgroundColor: faceTheme.surfaceContainer }}
          className="mt-4 flex w-full items-center gap-4 rounded-[30px] p-4 text-left text-white shadow-xl transition-transform active:scale-[0.98]"
        >
          <MascotAvatar
            avatarEmoji={activeProfile?.avatarEmoji}
            seed={activeProfile?.id}
            size={64}
          />
          <div className="min-w-0 flex-1">
            <p className="font-display truncate text-[21px] font-black leading-tight text-white">
              {activeProfile?.name || 'Main'}
            </p>
            <p className="mt-0.5 text-[12px] font-medium text-white/85">
              Your face, your name and who else watches
            </p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-white/80" />
        </button>

        {/* 2-Column Expressive Bento Sections */}
        <div className="mt-6 space-y-6">
          {renderGroup('The app', 'app')}
          {renderGroup('Watching', 'watching')}
          {renderGroup('More', 'more')}
          {filteredTiles.length === 0 && (
            <p className="py-12 text-center text-xs text-[var(--text-muted)]">
              No settings match &quot;{query}&quot;.
            </p>
          )}
        </div>

        {/* Downloads quick note */}
        <button
          type="button"
          onClick={() => setSubView('downloads')}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--bg-control)] py-3 text-xs font-bold text-[var(--text-secondary)]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Open Downloads Manager</span>
        </button>
      </div>
    </div>
  );
}
