import { useCallback, useEffect, useState } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import {
  ArrowUpCircle,
  BatteryCharging,
  BookOpen,
  Check,
  ChevronRight,
  Download,
  ExternalLink,
  Fingerprint,
  FolderOpen,
  HardDrive,
  Info,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Shield,
  Terminal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { ServerModeSettingsSection } from '../components/ServerModeSettingsSection';
import { SyncSettingsSection } from '../components/SyncSettingsSection';
import { CHECK_UPDATE_EVENT } from '../components/UpdateModal';
import { useApp } from '../context/AppContext';
import type {
  AppSettings,
  DnsProvider,
  DownloadFormat,
  PlayerMode,
  PosterSize,
  ResizeMode,
  StartupTab,
  StorageStats,
  StreamPerformanceMode,
  SubtitleEdgeStyle,
  SubtitleFontFamily,
  ThemeName,
} from '../types/cloudstream';
import { extractErrorMessage, formatBytes } from '../utils/format';

function SectionCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2.5">
      <p className="px-1.5 text-[11.5px] font-bold uppercase tracking-wider text-[var(--accent-brand)]">
        {title}
      </p>
      <div className="liquid-glass-card divide-y divide-[var(--border-hairline)] overflow-hidden rounded-[26px]">
        {children}
      </div>
    </section>
  );
}

function SwitchRow({
  title,
  subtitle,
  checked,
  onChange,
}: {
  title: string;
  subtitle?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left active:bg-[var(--bg-control)]"
    >
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-semibold text-[var(--text-primary)]">{title}</p>
        {subtitle && (
          <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--text-secondary)]">
            {subtitle}
          </p>
        )}
      </div>
      <span
        className={`inline-flex h-6 w-11 shrink-0 items-center overflow-hidden rounded-full p-0.5 transition-colors ${
          checked ? 'bg-[var(--accent-brand)]' : 'bg-[var(--bg-control-hover)]'
        }`}
      >
        <span
          className={`h-5 w-5 rounded-full shadow transition-transform ${
            checked ? 'translate-x-5 bg-[#14171C]' : 'translate-x-0 bg-white'
          }`}
        />
      </span>
    </button>
  );
}

function ChoicePillsRow<T extends string | number>({
  title,
  subtitle,
  options,
  value,
  onChange,
}: {
  title: string;
  subtitle?: string;
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="px-4 py-3.5">
      <p className="text-[14px] font-semibold text-[var(--text-primary)]">{title}</p>
      {subtitle && (
        <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--text-secondary)]">
          {subtitle}
        </p>
      )}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = opt.id === value;
          return (
            <button
              key={String(opt.id)}
              type="button"
              onClick={() => onChange(opt.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[var(--accent-brand)] font-bold text-[#14171C]'
                  : 'bg-[var(--bg-control)] text-[var(--text-secondary)] active:bg-[var(--bg-control-hover)]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MultiChoiceChipsRow({
  title,
  subtitle,
  options,
  values,
  onChange,
}: {
  title: string;
  subtitle?: string;
  options: Array<{ id: string; label: string }>;
  values: string[];
  onChange: (next: string[]) => void;
}) {
  const toggle = (id: string) => {
    const exists = values.includes(id);
    onChange(exists ? values.filter((v) => v !== id) : [...values, id]);
  };
  return (
    <div className="px-4 py-3.5">
      <p className="text-[14px] font-semibold text-[var(--text-primary)]">{title}</p>
      {subtitle && (
        <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--text-secondary)]">
          {subtitle}
        </p>
      )}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = values.includes(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => toggle(opt.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-rose-500/20 font-bold text-rose-400 ring-1 ring-rose-500/40'
                  : 'bg-[var(--bg-control)] text-[var(--text-secondary)] active:bg-[var(--bg-control-hover)]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SliderRow({
  title,
  valueLabel,
  min,
  max,
  step,
  value,
  onChange,
}: {
  title: string;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="px-4 py-3.5">
      <div className="mb-2 flex items-center justify-between text-[13.5px]">
        <span className="font-semibold text-[var(--text-primary)]">{title}</span>
        <span className="font-mono text-xs font-bold text-[var(--accent-brand)]">
          {valueLabel}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[var(--accent-brand)]"
      />
    </div>
  );
}

function ActionRow({
  title,
  subtitle,
  icon: Icon,
  danger = false,
  busy = false,
  onClick,
}: {
  title: string;
  subtitle?: string;
  icon: typeof RefreshCw;
  danger?: boolean;
  busy?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left active:bg-[var(--bg-control)] disabled:opacity-50"
    >
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
          danger
            ? 'bg-rose-500/15 text-rose-400'
            : 'bg-[var(--accent-brand-soft)] text-[var(--accent-brand)]'
        }`}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
      </div>
      <div className="min-w-0 flex-1">
        <p
          className={`text-[14px] font-semibold ${
            danger ? 'text-rose-400' : 'text-[var(--text-primary)]'
          }`}
        >
          {title}
        </p>
        {subtitle && (
          <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--text-secondary)]">
            {subtitle}
          </p>
        )}
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
    </button>
  );
}

function usePatchSettings() {
  const { settings, updateSettings, notify } = useApp();
  const patch = useCallback(
    (partial: Partial<AppSettings>) => {
      void updateSettings({ ...settings, ...partial }).catch((err) => {
        notify(extractErrorMessage(err), 'error');
      });
    },
    [notify, settings, updateSettings],
  );
  return { settings, patch };
}

export function MobileGeneralSettings() {
  const { settings, patch } = usePatchSettings();
  const { notify } = useApp();
  const [proxyDraft, setProxyDraft] = useState(settings.httpProxyUrl || '');
  const [uaDraft, setUaDraft] = useState(settings.customUserAgent || '');
  const [batteryIgnoring, setBatteryIgnoring] = useState<boolean | null>(null);
  const [disclaimerOpen, setDisclaimerOpen] = useState(false);
  const [dirSheetOpen, setDirSheetOpen] = useState(false);
  const [storageDirs, setStorageDirs] = useState<api.StorageDirectories | null>(null);
  const [pickingDir, setPickingDir] = useState(false);
  const [scopedTipDir, setScopedTipDir] = useState<string | null>(null);
  const [manualDirDraft, setManualDirDraft] = useState(settings.downloadDir || '');

  useEffect(() => {
    setProxyDraft(settings.httpProxyUrl || '');
    setUaDraft(settings.customUserAgent || '');
  }, [settings.httpProxyUrl, settings.customUserAgent]);

  useEffect(() => {
    void api
      .getBatteryOptimizationStatus()
      .then((res) => setBatteryIgnoring(res.ignoring))
      .catch(() => {});
  }, []);

  const refreshStorageDirs = useCallback(() => {
    void api
      .getStorageDirectories()
      .then((dirs) => setStorageDirs(dirs))
      .catch(() => {});
  }, []);

  const handleOpenDownloadDirSheet = () => {
    setManualDirDraft(settings.downloadDir || '');
    setScopedTipDir(null);
    setDirSheetOpen(true);
    refreshStorageDirs();
  };

  const handleBrowseSystemFolders = async () => {
    if (pickingDir) return;
    setPickingDir(true);
    try {
      const res = await api.pickDownloadDirectory();
      if (res.cancelled) return;
      if (res.error && !res.path) {
        notify(res.error, 'error');
        return;
      }
      if (res.path) {
        if (res.writable) {
          patch({ downloadDir: res.path });
          setDirSheetOpen(false);
          notify('Download folder updated', 'success');
        } else {
          setScopedTipDir(res.path);
          setManualDirDraft(res.path);
        }
      }
    } catch {
      // Fallback to desktop dialog when running outside Android bridge
      try {
        const selected = await open({ directory: true, multiple: false });
        if (selected && !Array.isArray(selected)) {
          patch({ downloadDir: selected });
          setDirSheetOpen(false);
          notify('Download folder updated', 'success');
        }
      } catch (err) {
        notify(extractErrorMessage(err), 'error');
      }
    } finally {
      setPickingDir(false);
    }
  };

  const handleSelectPresetDir = (dir: string) => {
    patch({ downloadDir: dir });
    setScopedTipDir(null);
    setDirSheetOpen(false);
    notify('Download folder updated', 'success');
  };

  const handleBatteryOptimize = async () => {
    try {
      await api.requestBatteryOptimizationExemption();
      window.setTimeout(() => {
        void api
          .getBatteryOptimizationStatus()
          .then((res) => setBatteryIgnoring(res.ignoring))
          .catch(() => {});
      }, 1500);
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-stage)] px-4 sm:px-6 pt-2 pb-36 text-[var(--text-primary)]">
      <div className="mx-auto w-full max-w-[680px] space-y-6">
      <ServerModeSettingsSection
        settings={settings}
        onPatch={patch}
        onNotify={notify}
      />
      <SectionCard title="Preferences">
        <ChoicePillsRow
          title="App Interface Language"
          subtitle="Language preference for menus and labels"
          value={settings.appLocale || 'system'}
          options={[
            { id: 'system', label: 'System' },
            { id: 'en', label: 'English' },
            { id: 'hi', label: 'Hindi' },
            { id: 'es', label: 'Spanish' },
            { id: 'fr', label: 'French' },
            { id: 'ar', label: 'Arabic' },
          ]}
          onChange={(appLocale) => patch({ appLocale })}
        />
        <ChoicePillsRow
          title="Preferred Stream Language"
          value={settings.preferredLanguage || 'en'}
          options={[
            { id: 'en', label: 'English' },
            { id: 'hi', label: 'Hindi' },
            { id: 'ja', label: 'Japanese' },
            { id: 'ko', label: 'Korean' },
            { id: 'ta', label: 'Tamil' },
            { id: 'te', label: 'Telugu' },
          ]}
          onChange={(preferredLanguage) => patch({ preferredLanguage })}
        />
        <SwitchRow
          title="Prefer Dubbed Audio"
          subtitle="Automatically pick dubbed streams when available"
          checked={settings.preferDub}
          onChange={(preferDub) => patch({ preferDub })}
        />
        <ChoicePillsRow<StartupTab>
          title="Startup Screen"
          value={settings.startupTab}
          options={[
            { id: 'home', label: 'Home' },
            { id: 'search', label: 'Search' },
            { id: 'library', label: 'Library' },
          ]}
          onChange={(startupTab) => patch({ startupTab })}
        />
        <SwitchRow
          title="Hide Down Plugins"
          subtitle="Skip providers marked offline in lists"
          checked={settings.hideDownPlugins}
          onChange={(hideDownPlugins) => patch({ hideDownPlugins })}
        />
        <SwitchRow
          title="Confirm Before Exit"
          subtitle="Require double-back on Home before closing"
          checked={settings.confirmOnExit}
          onChange={(confirmOnExit) => patch({ confirmOnExit })}
        />
      </SectionCard>

      <SectionCard title="Downloads & System">
        <ActionRow
          title="Download Path"
          subtitle={settings.downloadDir || 'App internal downloads folder'}
          icon={FolderOpen}
          onClick={handleOpenDownloadDirSheet}
        />
        <ChoicePillsRow<DownloadFormat>
          title="Download Format"
          value={settings.downloadFormat}
          options={[
            { id: 'mp4', label: 'MP4' },
            { id: 'ts', label: 'TS' },
          ]}
          onChange={(downloadFormat) => patch({ downloadFormat })}
        />
        <ChoicePillsRow<number>
          title="Parallel Downloads"
          subtitle="How many videos can download simultaneously"
          value={settings.maxConcurrentDownloads || 2}
          options={[
            { id: 1, label: '1' },
            { id: 2, label: '2' },
            { id: 3, label: '3' },
            { id: 4, label: '4' },
          ]}
          onChange={(maxConcurrentDownloads) => patch({ maxConcurrentDownloads })}
        />
        <ChoicePillsRow<number>
          title="Concurrent Connections"
          subtitle="Parallel connections per download for maximum speed"
          value={settings.downloadConcurrentConnections || 4}
          options={[
            { id: 2, label: '2' },
            { id: 4, label: '4' },
            { id: 6, label: '6' },
            { id: 8, label: '8' },
          ]}
          onChange={(downloadConcurrentConnections) =>
            patch({ downloadConcurrentConnections })
          }
        />
        <ChoicePillsRow<number>
          title="Auto-Download Next Episodes"
          subtitle="Pre-cache upcoming unwatched episodes on Wi-Fi"
          value={settings.autoDownloadNextEpisodes}
          options={[
            { id: 0, label: 'Off' },
            { id: 1, label: '1 Ep' },
            { id: 2, label: '2 Eps' },
            { id: 3, label: '3 Eps' },
          ]}
          onChange={(autoDownloadNextEpisodes) => patch({ autoDownloadNextEpisodes })}
        />
        <SwitchRow
          title="Auto-Delete Watched"
          subtitle="Remove offline files after reaching 90%"
          checked={settings.autoDeleteWatchedDownloads}
          onChange={(autoDeleteWatchedDownloads) =>
            patch({ autoDeleteWatchedDownloads })
          }
        />
        <ChoicePillsRow<number>
          title="Offline Storage Limit"
          subtitle="Target cap for downloaded videos"
          value={settings.offlineStorageLimitGb ?? 10}
          options={[
            { id: 2, label: '2 GB' },
            { id: 5, label: '5 GB' },
            { id: 10, label: '10 GB' },
            { id: 25, label: '25 GB' },
          ]}
          onChange={(offlineStorageLimitGb) => patch({ offlineStorageLimitGb })}
        />
        <ActionRow
          title="Clean Up Watched Downloads Now"
          subtitle="Remove finished offline videos immediately"
          icon={Trash2}
          onClick={() =>
            void api
              .cleanupOfflineDownloads()
              .then((count) =>
                notify(
                  count > 0 ? `Cleaned ${count} watched download${count === 1 ? '' : 's'}` : 'No watched downloads to remove',
                  'success',
                ),
              )
              .catch(() => notify('Cleanup failed', 'error'))
          }
        />
        <ActionRow
          title="Disable Battery Optimization"
          subtitle={
            batteryIgnoring === true
              ? 'Unrestricted background downloads enabled'
              : 'Keep downloads & LAN cast alive in background'
          }
          icon={BatteryCharging}
          onClick={() => void handleBatteryOptimize()}
        />
        <SwitchRow
          title="Wi-Fi Only Downloads"
          subtitle="Pause new offline downloads when on mobile data"
          checked={Boolean(settings.wifiOnlyDownloads)}
          onChange={(wifiOnlyDownloads) => patch({ wifiOnlyDownloads })}
        />
        <SwitchRow
          title="Charging Only Downloads"
          subtitle="Wait until your device is plugged in before downloading"
          checked={Boolean(settings.chargingOnlyDownloads)}
          onChange={(chargingOnlyDownloads) => patch({ chargingOnlyDownloads })}
        />
        <ChoicePillsRow<'off' | 'after_watching' | 'after_day' | 'after_week'>
          title="Auto-Delete Watched Downloads"
          subtitle="Automatically free storage after you finish a file"
          value={settings.autoDeleteWatchedMode ?? 'off'}
          options={[
            { id: 'off', label: 'Off' },
            { id: 'after_watching', label: 'After watching' },
            { id: 'after_day', label: 'After 1 day' },
            { id: 'after_week', label: 'After 1 week' },
          ]}
          onChange={(autoDeleteWatchedMode) => patch({ autoDeleteWatchedMode })}
        />
        <SwitchRow
          title="Warn Before Mobile Data Stream"
          subtitle="Confirm before playing video on a metered connection"
          checked={Boolean(settings.warnBeforeMeteredStream)}
          onChange={(warnBeforeMeteredStream) => patch({ warnBeforeMeteredStream })}
        />
      </SectionCard>

      <SectionCard title="Home Rows & Sources">
        <MultiChoiceChipsRow
          title="Hide Home Sections"
          subtitle="Toggle off any shelf you want to hide from Home"
          options={[
            { id: 'continue', label: 'Continue Watching' },
            { id: 'discovery', label: "Can't decide / Short" },
            { id: 'love', label: 'You might love' },
            { id: 'top10', label: 'Top 10 this week' },
          ]}
          values={settings.hiddenHomeRows ?? []}
          onChange={(hiddenHomeRows) => patch({ hiddenHomeRows })}
        />
        <ChoicePillsRow<'all_at_once' | 'in_order'>
          title="Source Search Order"
          subtitle="Ask every installed source in parallel or stop at the first match"
          value={settings.sourceSearchMode ?? 'all_at_once'}
          options={[
            { id: 'all_at_once', label: 'All at once' },
            { id: 'in_order', label: 'In order' },
          ]}
          onChange={(sourceSearchMode) => patch({ sourceSearchMode })}
        />
        <ChoicePillsRow<number>
          title="Cache Size Limit"
          subtitle="Space reserved for posters, metadata & stream buffers"
          value={settings.cacheSizeLimitMb || 256}
          options={[
            { id: 128, label: '128 MB' },
            { id: 256, label: '256 MB' },
            { id: 512, label: '512 MB' },
            { id: 1024, label: '1 GB' },
          ]}
          onChange={(cacheSizeLimitMb) => patch({ cacheSizeLimitMb })}
        />
        <SwitchRow
          title="Preload Artwork on Wi-Fi"
          subtitle="Warm poster cache ahead of time for smoother scrolling"
          checked={settings.preloadArtwork ?? true}
          onChange={(preloadArtwork) => patch({ preloadArtwork })}
        />
        <ActionRow
          title="Clear Local Cache"
          subtitle="Free cached posters & metadata without touching downloads"
          icon={Trash2}
          onClick={() =>
            void api
              .clearAppCaches()
              .then((bytes) =>
                notify(`Cleared ${formatBytes(bytes)} of cache`, 'success'),
              )
              .catch(() => notify('Could not clear cache', 'error'))
          }
        />
      </SectionCard>

      <SectionCard title="ISP Bypasses & Network">
        <ChoicePillsRow<DnsProvider>
          title="DNS-over-HTTPS (ISP Bypass)"
          subtitle="Bypass ISP domain blocks for providers & streams"
          value={settings.dnsProvider}
          options={[
            { id: 'system', label: 'System' },
            { id: 'cloudflare', label: 'Cloudflare' },
            { id: 'google', label: 'Google' },
            { id: 'adguard', label: 'AdGuard' },
            { id: 'quad9', label: 'Quad9' },
          ]}
          onChange={(dnsProvider) => patch({ dnsProvider })}
        />
        <SwitchRow
          title="GitHub Proxy (jsDelivr)"
          subtitle="Bypass blocked raw.githubusercontent.com repo URLs"
          checked={Boolean(settings.useGithubProxy)}
          onChange={(useGithubProxy) => patch({ useGithubProxy })}
        />
        <SwitchRow
          title="Allow Insecure SSL"
          subtitle="Fix providers with expired or self-signed certificates"
          checked={settings.allowInsecureSsl}
          onChange={(allowInsecureSsl) => patch({ allowInsecureSsl })}
        />
        <SliderRow
          title="Provider Timeout"
          valueLabel={`${settings.providerTimeoutSecs}s`}
          min={10}
          max={60}
          step={5}
          value={settings.providerTimeoutSecs}
          onChange={(providerTimeoutSecs) => patch({ providerTimeoutSecs })}
        />
        <div className="space-y-2 px-4 py-3.5">
          <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">HTTP Proxy URL</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={proxyDraft}
              onChange={(e) => setProxyDraft(e.target.value)}
              placeholder="http://127.0.0.1:8080"
              className="h-10 min-w-0 flex-1 rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
            />
            <button
              type="button"
              onClick={() => patch({ httpProxyUrl: proxyDraft.trim() || null })}
              className="rounded-xl bg-[var(--accent-brand)] px-4 text-xs font-bold text-[#14171C]"
            >
              Save
            </button>
          </div>
        </div>
        <div className="space-y-2 px-4 py-3.5">
          <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">Custom User-Agent</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={uaDraft}
              onChange={(e) => setUaDraft(e.target.value)}
              placeholder="Default Android browser UA"
              className="h-10 min-w-0 flex-1 rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
            />
            <button
              type="button"
              onClick={() => patch({ customUserAgent: uaDraft.trim() || null })}
              className="rounded-xl bg-[var(--accent-brand)] px-4 text-xs font-bold text-[#14171C]"
            >
              Save
            </button>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Links & Legal">
        <ActionRow
          title="Legal Disclaimer"
          subtitle="Read open-source extension notice"
          icon={Info}
          onClick={() => setDisclaimerOpen(true)}
        />
        <ActionRow
          title="GitHub Repository"
          subtitle="hehewhy321-afk / openstream"
          icon={ExternalLink}
          onClick={() => window.open('https://github.com/hehewhy321-afk/openstream', '_blank', 'noopener,noreferrer')}
        />
        <ActionRow
          title="OpenStream Wiki"
          subtitle="Setup guides, ISP bypass & repositories"
          icon={BookOpen}
          onClick={() => window.open('https://github.com/hehewhy321-afk/openstream/wiki', '_blank', 'noopener,noreferrer')}
        />
      </SectionCard>

      {dirSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs"
          onClick={() => setDirSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 20px)' }}
            className="liquid-glass-sheet w-full max-w-md space-y-4 rounded-t-3xl p-5 text-[var(--text-primary)]"
          >
            <div className="mx-auto h-1 w-10 rounded-full bg-white/20" />
            <div>
              <h3 className="text-base font-bold">Download Folder</h3>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Choose where offline movies and episodes are saved
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleBrowseSystemFolders()}
              disabled={pickingDir}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-brand)] py-3 text-sm font-bold text-[#14171C] transition-transform active:scale-[0.98] disabled:opacity-60"
            >
              <FolderOpen className="h-4 w-4" />
              {pickingDir ? 'Opening Folder Picker...' : 'Browse Device Folders'}
            </button>

            {scopedTipDir && (
              <div className="space-y-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3">
                <p className="text-xs font-semibold text-amber-300">
                  Restricted by Android Scoped Storage
                </p>
                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  Android blocks direct writes to{' '}
                  <span className="font-mono text-[var(--text-primary)]">{scopedTipDir}</span>{' '}
                  without restricted storage permissions. Use a zero-permission preset below (visible in your Files app):
                </p>
                {storageDirs && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectPresetDir(storageDirs.externalDownloads)}
                      className="flex-1 rounded-full bg-amber-400 py-2 text-xs font-bold text-black"
                    >
                      Use External Downloads
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPresetDir(storageDirs.externalMovies)}
                      className="flex-1 rounded-full bg-white/10 py-2 text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Use External Movies
                    </button>
                  </div>
                )}
              </div>
            )}

            {storageDirs && (
              <div className="space-y-2">
                <p className="px-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Quick Presets (No Extra Permissions)
                </p>
                <div className="liquid-glass-card divide-y divide-[var(--border-hairline)] overflow-hidden rounded-2xl">
                  <button
                    type="button"
                    onClick={() => handleSelectPresetDir(storageDirs.externalDownloads)}
                    className="flex w-full flex-col px-3.5 py-2.5 text-left active:bg-[var(--bg-control)]"
                  >
                    <span className="text-xs font-semibold">App External Downloads (Recommended)</span>
                    <span className="truncate font-mono text-[10.5px] text-[var(--text-muted)]">
                      {storageDirs.externalDownloads}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectPresetDir(storageDirs.externalMovies)}
                    className="flex w-full flex-col px-3.5 py-2.5 text-left active:bg-[var(--bg-control)]"
                  >
                    <span className="text-xs font-semibold">App External Movies (Visible in Files)</span>
                    <span className="truncate font-mono text-[10.5px] text-[var(--text-muted)]">
                      {storageDirs.externalMovies}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectPresetDir(storageDirs.internalDownloads)}
                    className="flex w-full flex-col px-3.5 py-2.5 text-left active:bg-[var(--bg-control)]"
                  >
                    <span className="text-xs font-semibold">App Internal Downloads (Private)</span>
                    <span className="truncate font-mono text-[10.5px] text-[var(--text-muted)]">
                      {storageDirs.internalDownloads}
                    </span>
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="px-1 text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Custom Path
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualDirDraft}
                  onChange={(e) => setManualDirDraft(e.target.value)}
                  placeholder="/storage/emulated/0/Download/OpenStream"
                  className="h-10 min-w-0 flex-1 rounded-xl bg-[var(--bg-control)] px-3 font-mono text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const trimmed = manualDirDraft.trim();
                    if (!trimmed) return;
                    patch({ downloadDir: trimmed });
                    setDirSheetOpen(false);
                    notify('Download folder updated', 'success');
                  }}
                  className="rounded-xl bg-white/10 px-4 text-xs font-bold text-[var(--text-primary)] active:bg-white/20"
                >
                  Save
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setDirSheetOpen(false)}
              className="w-full rounded-full py-2 text-xs font-semibold text-[var(--text-secondary)] active:bg-white/10"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {disclaimerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-5 backdrop-blur-xs"
          onClick={() => setDisclaimerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet w-full max-w-sm rounded-3xl p-5 text-[var(--text-primary)]"
          >
            <h3 className="mb-2 text-base font-bold">Legal Disclaimer</h3>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              OpenStream does not host, store, or distribute any media content. It is a client player that loads third-party user-added extensions. Users are responsible for complying with local laws and verifying the sources they install.
            </p>
            <button
              type="button"
              onClick={() => setDisclaimerOpen(false)}
              className="mt-4 w-full rounded-full bg-[var(--accent-brand)] py-2.5 text-xs font-bold text-[#14171C]"
            >
              Close
            </button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

export function MobilePlayerSettings() {
  const { settings, patch } = usePatchSettings();
  const { notify } = useApp();
  const [clearingCache, setClearingCache] = useState(false);

  const handleClearCaches = async () => {
    setClearingCache(true);
    try {
      const freed = await api.clearAppCaches();
      notify(`Cleared ${formatBytes(freed)} video & extension cache`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setClearingCache(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-stage)] px-4 sm:px-6 pt-2 pb-36 text-[var(--text-primary)]">
      <div className="mx-auto w-full max-w-[680px] space-y-6">
      <SectionCard title="Defaults & Engine">
        <SwitchRow
          title="Update Watch Progress"
          subtitle="Automatically save and sync resume positions"
          checked={settings.updateWatchProgress ?? true}
          onChange={(updateWatchProgress) => patch({ updateWatchProgress })}
        />
        <ChoicePillsRow<PlayerMode>
          title="Preferred Video Player"
          value={settings.playerMode}
          options={[
            { id: 'builtin', label: 'Built-in Media3' },
            { id: 'vlc', label: 'VLC' },
            { id: 'mpv', label: 'mpv' },
          ]}
          onChange={(playerMode) => patch({ playerMode })}
        />
        <ChoicePillsRow<number>
          title="Preferred Quality (Wi-Fi)"
          value={settings.preferredQuality || 1080}
          options={[
            { id: 2160, label: '4K' },
            { id: 1080, label: '1080p' },
            { id: 720, label: '720p' },
            { id: 480, label: '480p' },
          ]}
          onChange={(preferredQuality) => patch({ preferredQuality })}
        />
        <ChoicePillsRow<number>
          title="Preferred Quality (Mobile Data)"
          value={settings.mobileDataQuality || 720}
          options={[
            { id: 1080, label: '1080p' },
            { id: 720, label: '720p' },
            { id: 480, label: '480p' },
            { id: 360, label: '360p' },
          ]}
          onChange={(mobileDataQuality) => patch({ mobileDataQuality })}
        />
        <ChoicePillsRow<'quality' | 'speed' | 'hls_first' | 'mp4_first'>
          title="Source Priority"
          subtitle="How video sources are sorted and auto-picked"
          value={settings.sourcePriority || 'quality'}
          options={[
            { id: 'quality', label: 'Highest Quality' },
            { id: 'speed', label: 'Fastest Start' },
            { id: 'hls_first', label: 'HLS First' },
            { id: 'mp4_first', label: 'MP4 First' },
          ]}
          onChange={(sourcePriority) => patch({ sourcePriority })}
        />
        <ChoicePillsRow<StreamPerformanceMode>
          title="Streaming Acceleration"
          subtitle="Parallel HTTP Range prefetcher mode"
          value={settings.streamPerformanceMode}
          options={[
            { id: 'auto', label: 'Auto' },
            { id: 'turbo', label: 'Turbo (6x)' },
            { id: 'saver', label: 'Data Saver' },
          ]}
          onChange={(streamPerformanceMode) => patch({ streamPerformanceMode })}
        />
        <ChoicePillsRow<ResizeMode>
          title="Default Resize Mode"
          value={settings.resizeMode}
          options={[
            { id: 'contain', label: 'Fit' },
            { id: 'zoom_115', label: '115%' },
            { id: 'zoom_125', label: '125%' },
            { id: 'zoom_135', label: '135%' },
            { id: 'cover', label: 'Crop' },
            { id: '18:9', label: '18:9' },
            { id: '21:9', label: '21:9' },
            { id: 'fill', label: 'Stretch' },
          ]}
          onChange={(resizeMode) => patch({ resizeMode })}
        />
        <ChoicePillsRow<number>
          title="Default Playback Speed"
          value={settings.defaultPlaybackSpeed}
          options={[
            { id: 0.75, label: '0.75x' },
            { id: 1, label: '1x' },
            { id: 1.25, label: '1.25x' },
            { id: 1.5, label: '1.5x' },
            { id: 2, label: '2x' },
          ]}
          onChange={(defaultPlaybackSpeed) => patch({ defaultPlaybackSpeed })}
        />
      </SectionCard>

      <SectionCard title="Player Layout & HUD">
        <ChoicePillsRow<number>
          title="Video Title Max Chars"
          subtitle="Limit long movie/episode titles inside the HUD"
          value={settings.playerTitleMaxChars || 0}
          options={[
            { id: 0, label: 'Unlimited' },
            { id: 25, label: '25' },
            { id: 45, label: '45' },
            { id: 60, label: '60' },
          ]}
          onChange={(playerTitleMaxChars) => patch({ playerTitleMaxChars })}
        />
        <SwitchRow
          title="Show Player Information"
          subtitle="Display source, resolution, and codec in player HUD"
          checked={settings.showPlayerInfo ?? true}
          onChange={(showPlayerInfo) => patch({ showPlayerInfo })}
        />
        <SwitchRow
          title="Hide Control Names"
          subtitle="Show compact icon-only action buttons in HUD"
          checked={Boolean(settings.hidePlayerControlNames)}
          onChange={(hidePlayerControlNames) => patch({ hidePlayerControlNames })}
        />
        <SwitchRow
          title="Show Resize Button"
          checked={settings.showResizeButton ?? true}
          onChange={(showResizeButton) => patch({ showResizeButton })}
        />
        <SwitchRow
          title="Show Speed Button"
          checked={settings.showSpeedButton ?? true}
          onChange={(showSpeedButton) => patch({ showSpeedButton })}
        />
        <SwitchRow
          title="Show Rotate Button"
          checked={settings.showRotateButton ?? true}
          onChange={(showRotateButton) => patch({ showRotateButton })}
        />
        <SwitchRow
          title="Auto-Rotate Video"
          subtitle="Automatically match portrait or landscape video ratio"
          checked={Boolean(settings.autoRotateVideo)}
          onChange={(autoRotateVideo) => patch({ autoRotateVideo })}
        />
        <SwitchRow
          title="Show Real-Time Clock"
          subtitle="Display current time in the player HUD"
          checked={Boolean(settings.showRealTimeClock)}
          onChange={(showRealTimeClock) => patch({ showRealTimeClock })}
        />
        <ChoicePillsRow<number>
          title="Auto-Hide Controls After"
          subtitle="Time before playback controls fade out while watching"
          value={settings.controlsHideSecs || 5}
          options={[
            { id: 3, label: '3s' },
            { id: 5, label: '5s' },
            { id: 8, label: '8s' },
            { id: 10, label: '10s' },
          ]}
          onChange={(controlsHideSecs) => patch({ controlsHideSecs })}
        />
      </SectionCard>

      <SectionCard title="Player Features & Gestures">
        <SwitchRow
          title="Keep Playing in Background"
          subtitle="Continue audio when switching away from the app"
          checked={Boolean(settings.keepPlayingInBackground)}
          onChange={(keepPlayingInBackground) => {
            patch({ keepPlayingInBackground });
            void api.nativePlayerCommand('set_background_playback', keepPlayingInBackground).catch(() => {});
          }}
        />
        <ChoicePillsRow<number>
          title="Hold-to-Speed Rate"
          subtitle="Speed used while pressing and holding on the video"
          value={settings.holdSpeedRate || 2}
          options={[
            { id: 1.5, label: '1.5×' },
            { id: 2, label: '2×' },
            { id: 2.5, label: '2.5×' },
            { id: 3, label: '3×' },
          ]}
          onChange={(holdSpeedRate) => patch({ holdSpeedRate })}
        />
        <SwitchRow
          title="Auto Picture-in-Picture"
          subtitle="Enter floating PiP automatically when minimizing app"
          checked={settings.autoPipOnMinimize ?? true}
          onChange={(autoPipOnMinimize) => patch({ autoPipOnMinimize })}
        />
        <SwitchRow
          title="Auto-Play Next Episode"
          subtitle="Start the next episode automatically at credits"
          checked={settings.autoPlayNext}
          onChange={(autoPlayNext) => patch({ autoPlayNext })}
        />
        <SwitchRow
          title="Skip Opening / Ending (Skip OP)"
          subtitle="Show skip popups using chapter & AniSkip markers"
          checked={settings.enableSkipOp ?? true}
          onChange={(enableSkipOp) => patch({ enableSkipOp })}
        />
        <ChoicePillsRow<number>
          title="Skip Intro Duration"
          value={settings.skipIntroSecs || 85}
          options={[
            { id: 60, label: '60s' },
            { id: 85, label: '85s' },
            { id: 90, label: '90s' },
          ]}
          onChange={(skipIntroSecs) => patch({ skipIntroSecs })}
        />
        <SwitchRow
          title="Remember Track Preferences"
          subtitle="Keep selected audio & subtitle languages"
          checked={settings.rememberTrackPrefs}
          onChange={(rememberTrackPrefs) => patch({ rememberTrackPrefs })}
        />
        <SwitchRow
          title="Extra Brightness"
          subtitle="Boost display brightness cleanly during dark scenes"
          checked={Boolean(settings.extraBrightness)}
          onChange={(extraBrightness) => patch({ extraBrightness })}
        />
        <SwitchRow
          title="Hold for 2x Speed"
          subtitle="Press and hold the video to fast-forward at 2x"
          checked={settings.holdForSpeedup ?? true}
          onChange={(holdForSpeedup) => patch({ holdForSpeedup })}
        />
        <SwitchRow
          title="Swipe to Seek"
          subtitle="Swipe horizontally across video to scrub timeline"
          checked={settings.swipeToSeek ?? true}
          onChange={(swipeToSeek) => patch({ swipeToSeek })}
        />
        <SwitchRow
          title="Swipe Brightness & Volume"
          subtitle="Left side adjusts brightness, right adjusts volume"
          checked={settings.swipeBrightnessVolume ?? true}
          onChange={(swipeBrightnessVolume) => patch({ swipeBrightnessVolume })}
        />
        <SwitchRow
          title="Double-Tap to Seek"
          subtitle="Double-tap left or right side to jump back/forward"
          checked={settings.doubleTapToSeek ?? true}
          onChange={(doubleTapToSeek) => patch({ doubleTapToSeek })}
        />
        <SwitchRow
          title="Double-Tap Center to Pause"
          subtitle="Double-tap the center of the video to play/pause"
          checked={Boolean(settings.doubleTapToPause)}
          onChange={(doubleTapToPause) => patch({ doubleTapToPause })}
        />
        <ChoicePillsRow<number>
          title="Seek Step Amount"
          value={settings.seekStepSecs}
          options={[
            { id: 5, label: '5s' },
            { id: 10, label: '10s' },
            { id: 15, label: '15s' },
            { id: 30, label: '30s' },
          ]}
          onChange={(seekStepSecs) => patch({ seekStepSecs })}
        />
      </SectionCard>

      <SectionCard title="Subtitles">
        <SwitchRow
          title="Auto-Load Subtitles"
          checked={settings.autoLoadSubtitles}
          onChange={(autoLoadSubtitles) => patch({ autoLoadSubtitles })}
        />
        <SwitchRow
          title="Improved ASS/SSA Rendering"
          subtitle="Preserve anime styled fonts, positions & effects"
          checked={settings.assSubtitlesRichStyle ?? true}
          onChange={(assSubtitlesRichStyle) => patch({ assSubtitlesRichStyle })}
        />
        <SliderRow
          title="Font Size"
          valueLabel={`${settings.subtitleFontSize}px`}
          min={14}
          max={36}
          step={1}
          value={settings.subtitleFontSize}
          onChange={(subtitleFontSize) => patch({ subtitleFontSize })}
        />
        <SliderRow
          title="Background Opacity"
          valueLabel={`${Math.round(settings.subtitleBgOpacity * 100)}%`}
          min={0}
          max={1}
          step={0.05}
          value={settings.subtitleBgOpacity}
          onChange={(subtitleBgOpacity) => patch({ subtitleBgOpacity })}
        />
        <SliderRow
          title="Subtitle Delay"
          valueLabel={`${settings.subtitleDelayMs}ms`}
          min={-5000}
          max={5000}
          step={250}
          value={settings.subtitleDelayMs}
          onChange={(subtitleDelayMs) => patch({ subtitleDelayMs })}
        />
        <ChoicePillsRow<SubtitleFontFamily>
          title="Font Family"
          value={settings.subtitleFontFamily || 'sans'}
          options={[
            { id: 'sans', label: 'Sans' },
            { id: 'serif', label: 'Serif' },
            { id: 'mono', label: 'Mono' },
          ]}
          onChange={(subtitleFontFamily) => patch({ subtitleFontFamily })}
        />
        <ChoicePillsRow<SubtitleEdgeStyle>
          title="Edge Style"
          value={settings.subtitleEdgeStyle || 'shadow'}
          options={[
            { id: 'shadow', label: 'Shadow' },
            { id: 'outline', label: 'Outline' },
            { id: 'none', label: 'None' },
          ]}
          onChange={(subtitleEdgeStyle) => patch({ subtitleEdgeStyle })}
        />
        <SliderRow
          title="Bottom Offset"
          valueLabel={`${settings.subtitleBottomOffset ?? 48}px`}
          min={12}
          max={140}
          step={4}
          value={settings.subtitleBottomOffset ?? 48}
          onChange={(subtitleBottomOffset) => patch({ subtitleBottomOffset })}
        />
        <div className="px-4 py-3.5">
          <p className="mb-2.5 text-[14px] font-semibold text-[var(--text-primary)]">Text Color</p>
          <div className="flex gap-3">
            {['#FFFFFF', '#FDE047', '#60A5FA', '#4ADE80', '#F472B6'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => patch({ subtitleColor: c })}
                style={{ backgroundColor: c }}
                className={`h-8 w-8 rounded-full ring-1 ring-black/15 ${
                  settings.subtitleColor === c
                    ? 'ring-2 ring-[var(--accent-brand)] ring-offset-2 ring-offset-[var(--bg-card)]'
                    : ''
                }`}
              />
            ))}
          </div>
        </div>
        <div className="px-4 py-3.5">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Live Preview
          </p>
          <div className="flex h-16 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 via-slate-900 to-black px-3">
            <span
              style={{
                color: settings.subtitleColor || '#FFFFFF',
                fontSize: `${Math.min(26, Math.max(13, settings.subtitleFontSize || 20))}px`,
                backgroundColor: `rgba(0,0,0,${settings.subtitleBgOpacity ?? 0.65})`,
                fontFamily:
                  settings.subtitleFontFamily === 'serif'
                    ? 'Georgia, serif'
                    : settings.subtitleFontFamily === 'mono'
                    ? 'ui-monospace, monospace'
                    : 'inherit',
                textShadow:
                  settings.subtitleEdgeStyle === 'outline'
                    ? '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000'
                    : settings.subtitleEdgeStyle === 'shadow'
                    ? '0 2px 4px rgba(0,0,0,0.9)'
                    : 'none',
              }}
              className="rounded px-2 py-0.5 font-medium"
            >
              Sample subtitle line
            </span>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Audio">
        <ChoicePillsRow<number>
          title="Volume Boost"
          subtitle="Amplify quiet movies up to 300% using Android LoudnessEnhancer"
          value={settings.volumeBoostPercent || 100}
          options={[
            { id: 100, label: 'Normal' },
            { id: 125, label: '125%' },
            { id: 150, label: '150%' },
            { id: 200, label: '200%' },
            { id: 250, label: '250%' },
            { id: 300, label: '300%' },
          ]}
          onChange={(volumeBoostPercent) => {
            patch({ volumeBoostPercent });
            void api.nativePlayerCommand('set_volume_boost', volumeBoostPercent).catch(() => {});
          }}
        />
        <SwitchRow
          title="Dynamic Range Compressor (Night Mode)"
          subtitle="Boost quiet dialogue and balance loud sound effects"
          checked={settings.audioNightMode}
          onChange={(audioNightMode) => patch({ audioNightMode })}
        />
        <SliderRow
          title="Audio Sync Offset"
          valueLabel={`${settings.audioDelayMs}ms`}
          min={-2000}
          max={2000}
          step={50}
          value={settings.audioDelayMs}
          onChange={(audioDelayMs) => patch({ audioDelayMs })}
        />
      </SectionCard>

      <SectionCard title="Decoder & Cache">
        <SwitchRow
          title="Software Decoding"
          subtitle="Fallback decoder for unsupported hardware video codecs"
          checked={Boolean(settings.softwareDecoding)}
          onChange={(softwareDecoding) => patch({ softwareDecoding })}
        />
        <ChoicePillsRow<number>
          title="Video Buffer Length"
          value={settings.videoBufferLengthSecs || 45}
          options={[
            { id: 20, label: '20s' },
            { id: 45, label: '45s' },
            { id: 90, label: '90s' },
          ]}
          onChange={(videoBufferLengthSecs) => patch({ videoBufferLengthSecs })}
        />
        <ChoicePillsRow<number>
          title="Video Buffer Size (RAM)"
          value={settings.videoBufferRamMb || 64}
          options={[
            { id: 32, label: '32 MB' },
            { id: 64, label: '64 MB' },
            { id: 128, label: '128 MB' },
          ]}
          onChange={(videoBufferRamMb) => patch({ videoBufferRamMb })}
        />
        <ChoicePillsRow<number>
          title="Video Cache on Disk"
          value={settings.videoBufferDiskMb || 0}
          options={[
            { id: 0, label: 'Off' },
            { id: 128, label: '128 MB' },
            { id: 256, label: '256 MB' },
            { id: 512, label: '512 MB' },
          ]}
          onChange={(videoBufferDiskMb) => patch({ videoBufferDiskMb })}
        />
        <ActionRow
          title="Clear Video & Image Cache"
          subtitle="Frees temporary proxy sessions and DEX caches"
          icon={Trash2}
          busy={clearingCache}
          onClick={() => void handleClearCaches()}
        />
      </SectionCard>
      </div>
    </div>
  );
}

export function MobileLayoutSettings() {
  const { settings, patch } = usePatchSettings();
  const [customHexDraft, setCustomHexDraft] = useState(
    (settings.accentColor || '#F5B82E').toUpperCase(),
  );

  useEffect(() => {
    setCustomHexDraft((settings.accentColor || '#F5B82E').toUpperCase());
  }, [settings.accentColor]);

  const ACCENT_PRESETS: Array<[string, string]> = [
    ['#FFFFFF', 'Pure White'],
    ['#CBD5E1', 'Slate Silver'],
    ['#9CA3AF', 'Cool Grey'],
    ['#F5B82E', 'Gold'],
    ['#0A84FF', 'Apple Blue'],
    ['#32ADE6', 'Cyan'],
    ['#00C7BE', 'Mint'],
    ['#30D158', 'Emerald'],
    ['#FF375F', 'Crimson'],
    ['#FF6482', 'Rose'],
    ['#BF5AF2', 'Violet'],
    ['#FF9F0A', 'Orange'],
  ];

  const applyCustomHex = (raw: string) => {
    const cleaned = raw.trim().startsWith('#') ? raw.trim() : `#${raw.trim()}`;
    if (/^#[0-9A-Fa-f]{6}$/.test(cleaned)) {
      patch({ accentColor: cleaned.toUpperCase() });
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-stage)] px-4 sm:px-6 pt-2 pb-36 text-[var(--text-primary)]">
      <div className="mx-auto w-full max-w-[680px] space-y-6">
      <SectionCard title="Looks & Theme">
        <ChoicePillsRow<ThemeName>
          title="App Theme"
          value={settings.theme}
          options={[
            { id: 'amoled', label: 'OLED Black' },
            { id: 'dark', label: 'Dark' },
            { id: 'slate', label: 'Slate' },
            { id: 'system', label: 'System' },
            { id: 'light', label: 'Light' },
          ]}
          onChange={(theme) => patch({ theme })}
        />
        <ChoicePillsRow<'liquid' | 'classic'>
          title="Interface Style"
          subtitle="Apple Liquid Glass frosted translucent design or classic solid"
          value={settings.glassStyle === 'classic' ? 'classic' : 'liquid'}
          options={[
            { id: 'liquid', label: 'Apple Liquid Glass' },
            { id: 'classic', label: 'Classic Solid' },
          ]}
          onChange={(glassStyle) => patch({ glassStyle })}
        />
        <div className="space-y-3 px-4 py-3.5">
          <div className="flex items-center justify-between">
            <p className="text-[14px] font-semibold text-[var(--text-primary)]">Primary Color</p>
            <span className="font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
              {(settings.accentColor || '#F5B82E').toUpperCase()}
            </span>
          </div>
          <div className="flex flex-wrap gap-3">
            {ACCENT_PRESETS.map(([hex, label]) => (
              <button
                key={hex}
                type="button"
                aria-label={label}
                title={label}
                onClick={() => patch({ accentColor: hex })}
                style={{ backgroundColor: hex }}
                className={`h-8 w-8 rounded-full ring-1 ring-white/25 transition-transform active:scale-90 ${
                  (settings.accentColor || '#F5B82E').toLowerCase() === hex.toLowerCase()
                    ? 'scale-110 ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-card)]'
                    : ''
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2 pt-1">
            <label
              title="Pick custom color"
              className="relative flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-white/20"
              style={{ backgroundColor: settings.accentColor || '#F5B82E' }}
            >
              <input
                type="color"
                aria-label="Custom accent color wheel"
                value={
                  /^#[0-9A-Fa-f]{6}$/.test(settings.accentColor || '')
                    ? settings.accentColor
                    : '#F5B82E'
                }
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setCustomHexDraft(val);
                  patch({ accentColor: val });
                }}
                className="h-14 w-14 cursor-pointer opacity-0"
              />
            </label>
            <input
              type="text"
              value={customHexDraft}
              onChange={(e) => setCustomHexDraft(e.target.value)}
              placeholder="#0A84FF"
              maxLength={7}
              className="h-10 min-w-0 flex-1 rounded-xl bg-[var(--bg-control)] px-3 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
            />
            <button
              type="button"
              onClick={() => applyCustomHex(customHexDraft)}
              className="h-10 shrink-0 rounded-xl bg-[var(--accent-brand)] px-4 text-xs font-bold text-[var(--accent-brand-fg,#14171C)] active:scale-95"
            >
              Apply
            </button>
          </div>
        </div>
        <ChoicePillsRow<number>
          title="Hero Auto-Rotate"
          subtitle="Spotlight banner slide interval on Home"
          value={settings.heroAutoRotateSecs ?? 8}
          options={[
            { id: 0, label: 'Off' },
            { id: 4, label: '4s' },
            { id: 8, label: '8s' },
            { id: 15, label: '15s' },
          ]}
          onChange={(heroAutoRotateSecs) => patch({ heroAutoRotateSecs })}
        />
        <ChoicePillsRow<PosterSize>
          title="Poster Size"
          value={settings.posterSize}
          options={[
            { id: 'compact', label: 'Compact' },
            { id: 'normal', label: 'Standard' },
            { id: 'large', label: 'Large' },
          ]}
          onChange={(posterSize) => patch({ posterSize })}
        />
        <SwitchRow
          title="Poster Title Below Card"
          subtitle="Put titles cleanly underneath posters instead of overlaying"
          checked={settings.posterTitleBelow ?? true}
          onChange={(posterTitleBelow) => patch({ posterTitleBelow })}
        />
        <SwitchRow
          title="Dynamic Artwork Tinting"
          subtitle="Tint Home, Details, and Mini-Player with poster colors"
          checked={settings.dynamicArtworkColor ?? true}
          onChange={(dynamicArtworkColor) => patch({ dynamicArtworkColor })}
        />
        <SwitchRow
          title="Show Quality Badges"
          subtitle="Display 4K / HD / CamHD pills on posters"
          checked={settings.showQualityBadges}
          onChange={(showQualityBadges) => patch({ showQualityBadges })}
        />
        <SwitchRow
          title="Show Ratings"
          checked={settings.showRatings}
          onChange={(showRatings) => patch({ showRatings })}
        />
        <SwitchRow
          title="Show Release Year on Posters"
          checked={Boolean(settings.showPosterYear)}
          onChange={(showPosterYear) => patch({ showPosterYear })}
        />
      </SectionCard>

      <SectionCard title="UI Features">
        <SwitchRow
          title="Unified Home Feed"
          subtitle="Show trending picks from Cinemeta across all plugins"
          checked={settings.unifiedHomeEnabled}
          onChange={(unifiedHomeEnabled) => patch({ unifiedHomeEnabled })}
        />
        <SwitchRow
          title="Advanced Search (Grouped)"
          subtitle="Group search results by provider name"
          checked={Boolean(settings.advancedSearchGrouped)}
          onChange={(advancedSearchGrouped) => patch({ advancedSearchGrouped })}
        />
        <SwitchRow
          title="Search Suggestions"
          subtitle="Show matching history suggestions while typing"
          checked={settings.searchSuggestionsEnabled ?? true}
          onChange={(searchSuggestionsEnabled) => patch({ searchSuggestionsEnabled })}
        />
        <SwitchRow
          title="Show Trailers"
          subtitle="Display Watch Trailer button on details screens"
          checked={settings.showTrailers ?? true}
          onChange={(showTrailers) => patch({ showTrailers })}
        />
        <SwitchRow
          title="Show Cast Panel"
          subtitle="Show actor photos and bios on details screens"
          checked={settings.showCastInDetails ?? true}
          onChange={(showCastInDetails) => patch({ showCastInDetails })}
        />
        <SwitchRow
          title="Show Random Button"
          subtitle="Show Surprise Me random pick action on Home"
          checked={settings.showRandomButton ?? true}
          onChange={(showRandomButton) => patch({ showRandomButton })}
        />
        <MultiChoiceChipsRow
          title="Hide Qualities in Search"
          subtitle="Automatically filter out unwanted low-quality rips"
          options={[
            { id: 'cam', label: 'CAM' },
            { id: 'ts', label: 'TS / HDTS' },
            { id: '360', label: '360p' },
            { id: '480', label: '480p' },
          ]}
          values={settings.hiddenSearchQualities ?? []}
          onChange={(hiddenSearchQualities) => patch({ hiddenSearchQualities })}
        />
        <SwitchRow
          title="Show NSFW Extensions"
          subtitle="Allow adult providers and results"
          checked={settings.enableNsfw}
          onChange={(enableNsfw) => patch({ enableNsfw })}
        />
      </SectionCard>

      <SectionCard title="Motion & Navigation">
        <ChoicePillsRow<'floating' | 'pinned'>
          title="Navigation Bar Style"
          subtitle="Floating capsule dock or edge-to-edge pinned bottom bar"
          value={settings.navBarStyle ?? 'floating'}
          options={[
            { id: 'floating', label: 'Floating pill' },
            { id: 'pinned', label: 'Pinned bar' },
          ]}
          onChange={(navBarStyle) => patch({ navBarStyle })}
        />
        <SwitchRow
          title="Auto-Hide Navigation on Scroll"
          subtitle="Smoothly tuck away the nav bar & floating pills while scrolling down"
          checked={settings.autoHideNavOnScroll ?? true}
          onChange={(autoHideNavOnScroll) => patch({ autoHideNavOnScroll })}
        />
        <SwitchRow
          title="3D Hero Tilt Parallax"
          subtitle="Move hero artwork and recap cards subtly as you tilt your phone"
          checked={settings.heroTiltEnabled ?? true}
          onChange={(heroTiltEnabled) => patch({ heroTiltEnabled })}
        />
        <SwitchRow
          title="Haptic Feedback"
          subtitle="Subtle vibration when switching tabs and controls"
          checked={settings.hapticsEnabled ?? true}
          onChange={(hapticsEnabled) => patch({ hapticsEnabled })}
        />
        <SwitchRow
          title="Ignore Safe Areas"
          subtitle="Expand banners closer to the top camera cutout"
          checked={Boolean(settings.ignoreSafeAreas)}
          onChange={(ignoreSafeAreas) => patch({ ignoreSafeAreas })}
        />
      </SectionCard>
    </div>
    </div>
  );
}

export function MobileUpdatesBackupSettings() {
  const { settings, patch } = usePatchSettings();
  const { refreshWatchHistory, refreshLibrary, notify } = useApp();
  const [version, setVersion] = useState('1.1.0');
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);

  const handleOpenLogs = async () => {
    setLogsOpen(true);
    try {
      const list = await api.getRuntimeLogs();
      setLogs(list);
    } catch {
      setLogs(['Failed to read runtime logs.']);
    }
  };

  const loadStats = useCallback(async () => {
    try {
      const s = await api.getStorageStats();
      setStats(s);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void api.getAppVersion().then((v) => v && setVersion(v)).catch(() => {});
    void loadStats();
  }, [loadStats]);

  const handleClearDex = async () => {
    setBusyKey('dex');
    try {
      const freed = await api.clearDexCache();
      notify(`Cleared ${formatBytes(freed)} cache`, 'success');
      await loadStats();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleClearHistory = async () => {
    setBusyKey('history');
    try {
      await api.clearWatchHistory();
      await refreshWatchHistory();
      notify('Watch history cleared', 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleUpdateAllPlugins = async () => {
    setBusyKey('plugins');
    try {
      const updates = await api.checkPluginUpdates();
      if (updates.length === 0) {
        notify('All plugins are already up to date', 'success');
      } else {
        for (const p of updates) {
          await api.installPlugin(p);
        }
        notify(`Updated ${updates.length} plugin(s)`, 'success');
      }
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleExportBackup = async () => {
    setBusyKey('export');
    try {
      const path = await save({
        defaultPath: 'openstream-backup.json',
        filters: [{ name: 'JSON Backup', extensions: ['json'] }],
      });
      if (!path) return;
      await api.exportBackup(path);
      notify('Backup exported', 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const handleImportBackup = async () => {
    setBusyKey('import');
    try {
      const path = await open({
        multiple: false,
        filters: [{ name: 'JSON Backup', extensions: ['json'] }],
      });
      if (!path || Array.isArray(path)) return;
      await api.importBackup(path);
      await Promise.all([refreshLibrary(), refreshWatchHistory()]);
      notify('Backup restored', 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-stage)] px-4 sm:px-6 pt-2 pb-36 text-[var(--text-primary)]">
      <div className="mx-auto w-full max-w-[680px] space-y-6">
      <SectionCard title="App Updates">
        <ActionRow
          title="Check for App Updates"
          subtitle={`Current version: ${version}`}
          icon={ArrowUpCircle}
          onClick={() => window.dispatchEvent(new Event(CHECK_UPDATE_EVENT))}
        />
        <SwitchRow
          title="Auto-Check Updates"
          checked={settings.autoCheckUpdates}
          onChange={(autoCheckUpdates) => patch({ autoCheckUpdates })}
        />
        <SwitchRow
          title="Include Pre-Release Versions"
          subtitle="Show beta and nightly releases during update checks"
          checked={Boolean(settings.includePrereleaseUpdates)}
          onChange={(includePrereleaseUpdates) => patch({ includePrereleaseUpdates })}
        />
      </SectionCard>

      <SectionCard title="Backup & Restore">
        <ChoicePillsRow<'off' | 'daily' | 'weekly' | 'monthly'>
          title="Automatic Backup Frequency"
          subtitle="Saves a local JSON snapshot automatically on launch"
          value={settings.autoBackupFrequency || 'off'}
          options={[
            { id: 'off', label: 'Off' },
            { id: 'daily', label: 'Daily' },
            { id: 'weekly', label: 'Weekly' },
            { id: 'monthly', label: 'Monthly' },
          ]}
          onChange={(autoBackupFrequency) => patch({ autoBackupFrequency })}
        />
        <ActionRow
          title="Export Backup"
          subtitle="Save library, repos & settings to JSON"
          icon={Download}
          busy={busyKey === 'export'}
          onClick={() => void handleExportBackup()}
        />
        <ActionRow
          title="Import Backup"
          subtitle="Restore from an OpenStream backup file"
          icon={Upload}
          busy={busyKey === 'import'}
          onClick={() => void handleImportBackup()}
        />
      </SectionCard>

      <SectionCard title="Extensions">
        <SwitchRow
          title="Auto-Update Plugins"
          subtitle="Keep installed .cs3 extensions up to date"
          checked={settings.autoUpdatePlugins}
          onChange={(autoUpdatePlugins) => patch({ autoUpdatePlugins })}
        />
        <SwitchRow
          title="Auto-Download Repo Plugins"
          subtitle="Automatically install plugins from added repositories"
          checked={Boolean(settings.autoDownloadPlugins)}
          onChange={(autoDownloadPlugins) => patch({ autoDownloadPlugins })}
        />
        <ActionRow
          title="Update All Plugins Now"
          subtitle="Check every active repository and install updates"
          icon={RefreshCw}
          busy={busyKey === 'plugins'}
          onClick={() => void handleUpdateAllPlugins()}
        />
      </SectionCard>

      <SectionCard title="Storage & Diagnostics">
        <div className="grid grid-cols-2 gap-2.5 p-3.5">
          {[
            ['Database', stats?.dbBytes ?? 0],
            ['Plugins', stats?.pluginsBytes ?? 0],
            ['DEX Cache', stats?.dexCacheBytes ?? 0],
            ['Downloads', stats?.downloadsBytes ?? 0],
          ].map(([label, bytes]) => (
            <div key={String(label)} className="rounded-xl bg-[var(--bg-control)] p-3">
              <p className="text-[10.5px] font-medium text-[var(--text-secondary)]">{label}</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-[var(--text-primary)]">
                {formatBytes(Number(bytes))}
              </p>
            </div>
          ))}
        </div>
        <ActionRow
          title="Clear Plugin DEX Cache"
          subtitle="Frees compiled extension cache safely"
          icon={HardDrive}
          busy={busyKey === 'dex'}
          onClick={() => void handleClearDex()}
        />
        <ActionRow
          title="Clear Watch History"
          subtitle="Removes Continue Watching progress"
          icon={Trash2}
          danger
          busy={busyKey === 'history'}
          onClick={() => void handleClearHistory()}
        />
        <ActionRow
          title="View Runtime Logs"
          subtitle="Inspect extension runtime & diagnostic log lines"
          icon={Terminal}
          onClick={() => void handleOpenLogs()}
        />
        <ActionRow
          title="Redo Setup Guide"
          subtitle="Show the interactive onboarding walkthrough again"
          icon={BookOpen}
          onClick={() => patch({ hasCompletedOnboarding: false })}
        />
      </SectionCard>

      {logsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/75 backdrop-blur-xs"
          onClick={() => setLogsOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="liquid-glass-sheet flex max-h-[80vh] w-full flex-col rounded-t-3xl p-5 text-[var(--text-primary)]"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">Runtime Logs ({logs.length})</h3>
              <button
                type="button"
                onClick={() => setLogsOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto rounded-2xl bg-black/40 p-3 font-mono text-[10.5px] leading-relaxed text-slate-200">
              {logs.length === 0 ? (
                <p className="text-slate-400">No runtime log entries yet.</p>
              ) : (
                logs.map((line, i) => (
                  <p key={i} className="break-all">
                    {line}
                  </p>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}

export function MobileAccountsSettings() {
  const {
    profiles,
    activeProfile,
    switchProfile,
    setProfileModalOpen,
    refreshWatchHistory,
    notify,
  } = useApp();
  const { settings, patch } = usePatchSettings();
  const [bioStatus, setBioStatus] = useState<{ available: boolean; reason: string } | null>(null);
  const [pinDraft, setPinDraft] = useState('');
  const [openSubDraft, setOpenSubDraft] = useState(settings.opensubtitlesApiKey || '');
  const [subDlDraft, setSubDlDraft] = useState(settings.subdlApiKey || '');

  useEffect(() => {
    void api
      .getBiometricStatus()
      .then((res) => setBioStatus(res))
      .catch(() => {});
  }, []);

  const handleToggleBiometric = async (next: boolean) => {
    if (!next) {
      patch({ biometricLockEnabled: false });
      notify('Biometric app lock disabled', 'info');
      return;
    }
    try {
      const auth = await api.authenticateBiometric(
        'Enable Biometric Lock',
        'Verify your identity to lock OpenStream',
      );
      if (auth.authenticated) {
        patch({ biometricLockEnabled: true });
        notify('Biometric app lock enabled', 'success');
      } else {
        notify(auth.error || 'Authentication cancelled', 'error');
      }
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[var(--bg-stage)] px-4 sm:px-6 pt-2 pb-36 text-[var(--text-primary)]">
      <div className="mx-auto w-full max-w-[680px] space-y-6">
      <div className="liquid-glass-card flex items-center gap-4 rounded-3xl p-4">
        <div
          style={{ backgroundColor: activeProfile?.avatarColor || '#F5B82E' }}
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-2xl shadow-lg"
        >
          {activeProfile?.avatarEmoji || '🎬'}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-lg font-bold text-[var(--text-primary)]">
              {activeProfile?.name || 'Default'}
            </h2>
            {activeProfile?.isKids && (
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                Kids Mode
              </span>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">Active watching profile</p>
        </div>
      </div>

      <SectionCard title="Switch Profile">
        {profiles.map((p) => {
          const isActive = p.id === activeProfile?.id;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => void switchProfile(p.id)}
              className="flex w-full items-center gap-3.5 px-4 py-3 text-left active:bg-[var(--bg-control)]"
            >
              <div
                style={{ backgroundColor: p.avatarColor || '#F5B82E' }}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg"
              >
                {p.avatarEmoji || '🎬'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{p.name}</p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {p.isKids ? 'Kids-safe filter enabled' : 'Full catalog'}
                </p>
              </div>
              {isActive && <Check className="h-4 w-4 shrink-0 text-[var(--accent-brand)]" />}
            </button>
          );
        })}
        <ActionRow
          title="Manage & Add Profiles"
          subtitle="Create, edit, or delete watching profiles"
          icon={Users}
          onClick={() => setProfileModalOpen(true)}
        />
        <SwitchRow
          title="Skip Profile Picker at Startup"
          subtitle="Jump straight into your last active profile"
          checked={settings.skipStartupProfileSelect ?? true}
          onChange={(skipStartupProfileSelect) => patch({ skipStartupProfileSelect })}
        />
      </SectionCard>

      <SyncSettingsSection settings={settings} patch={patch} />

      <SectionCard title="Security & App Lock">
        <SwitchRow
          title="Lock with Biometrics"
          subtitle={
            bioStatus?.available === false
              ? bioStatus.reason
              : 'Unlock with Fingerprint, Face ID, or device PIN'
          }
          checked={Boolean(settings.biometricLockEnabled)}
          onChange={(next) => void handleToggleBiometric(next)}
        />
        <div className="space-y-2 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[var(--accent-brand)]" />
            <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              4-Digit App Lock PIN {settings.appLockPin ? '(Active)' : '(Optional)'}
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pinDraft}
              onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="Enter 4 digits"
              className="h-10 min-w-0 flex-1 rounded-xl bg-[var(--bg-control)] px-3 font-mono text-xs tracking-widest text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
            />
            <button
              type="button"
              onClick={() => {
                if (pinDraft.length === 4) {
                  patch({ appLockPin: pinDraft });
                  setPinDraft('');
                  notify('4-digit PIN saved', 'success');
                } else {
                  notify('Enter exactly 4 digits', 'error');
                }
              }}
              className="rounded-xl bg-[var(--accent-brand)] px-4 text-xs font-bold text-[#14171C]"
            >
              Set
            </button>
            {settings.appLockPin && (
              <button
                type="button"
                onClick={() => {
                  patch({ appLockPin: null });
                  notify('PIN removed', 'info');
                }}
                className="rounded-xl bg-rose-500/15 px-3 text-xs font-semibold text-rose-400"
              >
                Clear
              </button>
            )}
          </div>
        </div>
        <div className="flex items-start gap-3 px-4 py-3.5">
          <Fingerprint className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-brand)]" />
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Security locks run entirely on-device using Android BiometricPrompt. No passwords or personal data leave your phone.
          </p>
        </div>
      </SectionCard>

      <SectionCard title="History & Notifications">
        <SwitchRow
          title="Pause Watch History"
          subtitle="Stop recording new episodes and progress on this profile"
          checked={Boolean(settings.pauseWatchHistory)}
          onChange={(pauseWatchHistory) => patch({ pauseWatchHistory })}
        />
        <SwitchRow
          title="New Episode Notifications"
          subtitle="Alert when followed shows release a new episode"
          checked={settings.episodeNotifications ?? true}
          onChange={(episodeNotifications) => patch({ episodeNotifications })}
        />
        <ActionRow
          title="Clear Watch History"
          subtitle="Remove all saved progress and reset stats for this profile"
          icon={Trash2}
          danger
          onClick={() => {
            if (!window.confirm('Clear all watch history for this profile?')) return;
            void api
              .clearWatchHistory()
              .then(async () => {
                await refreshWatchHistory();
                notify('Watch history cleared', 'success');
              })
              .catch(() => notify('Could not clear history', 'error'));
          }}
        />
      </SectionCard>

      <SectionCard title="External Services & API Keys">
        <SwitchRow
          title="AnimeSkip / IntroDB Skip Markers"
          subtitle="Fetch automatic opening, recap & credits timestamps"
          checked={settings.enableSkipOp ?? true}
          onChange={(enableSkipOp) => patch({ enableSkipOp })}
        />
        <div className="space-y-2 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--accent-brand)]" />
            <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              OpenSubtitles API Key
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              value={openSubDraft}
              onChange={(e) => setOpenSubDraft(e.target.value)}
              placeholder="Optional API key"
              className="h-10 min-w-0 flex-1 rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
            />
            <button
              type="button"
              onClick={() => {
                patch({ opensubtitlesApiKey: openSubDraft.trim() || null });
                notify('OpenSubtitles key saved', 'success');
              }}
              className="rounded-xl bg-[var(--accent-brand)] px-4 text-xs font-bold text-[#14171C]"
            >
              Save
            </button>
          </div>
        </div>
        <div className="space-y-2 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--accent-brand)]" />
            <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              SubDL API Key
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              value={subDlDraft}
              onChange={(e) => setSubDlDraft(e.target.value)}
              placeholder="Optional API key"
              className="h-10 min-w-0 flex-1 rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
            />
            <button
              type="button"
              onClick={() => {
                patch({ subdlApiKey: subDlDraft.trim() || null });
                notify('SubDL key saved', 'success');
              }}
              className="rounded-xl bg-[var(--accent-brand)] px-4 text-xs font-bold text-[#14171C]"
            >
              Save
            </button>
          </div>
        </div>
        <div className="flex items-start gap-3 px-4 py-3.5">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-brand)]" />
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            All profiles, watch history, API keys, and extension data stay stored locally on your device.
          </p>
        </div>
      </SectionCard>
      </div>
    </div>
  );
}
