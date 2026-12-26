import { useCallback, useEffect, useState } from 'react';
import { open, save } from '@tauri-apps/plugin-dialog';
import {
  ArrowUpCircle,
  BookOpen,
  Check,
  ChevronRight,
  Download,
  HardDrive,
  Loader2,
  RefreshCw,
  Shield,
  Terminal,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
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
    <section className="space-y-2">
      <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-brand)]">
        {title}
      </p>
      <div className="divide-y divide-[var(--border-hairline)] overflow-hidden rounded-2xl bg-[var(--bg-card)] ring-1 ring-[var(--border-hairline)]">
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
      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left active:bg-[var(--bg-control)]"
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
        className="w-full accent-[#F5B82E]"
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
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Icon className="h-4 w-4" />
        )}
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
  const [proxyDraft, setProxyDraft] = useState(settings.httpProxyUrl || '');
  const [uaDraft, setUaDraft] = useState(settings.customUserAgent || '');

  useEffect(() => {
    setProxyDraft(settings.httpProxyUrl || '');
    setUaDraft(settings.customUserAgent || '');
  }, [settings.httpProxyUrl, settings.customUserAgent]);

  return (
    <div className="h-full space-y-5 overflow-y-auto bg-[var(--bg-stage)] px-4 py-4 pb-10 text-[var(--text-primary)]">
      <SectionCard title="Preferences">
        <ChoicePillsRow
          title="Preferred Language"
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

      <SectionCard title="ISP Bypass & Network">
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

      <SectionCard title="Downloads">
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
          subtitle="Maximum simultaneous offline downloads"
          value={settings.maxConcurrentDownloads || 2}
          options={[
            { id: 1, label: '1' },
            { id: 2, label: '2' },
            { id: 3, label: '3' },
          ]}
          onChange={(maxConcurrentDownloads) => patch({ maxConcurrentDownloads })}
        />
        <ChoicePillsRow<number>
          title="Auto-Download Next Episodes"
          subtitle="Pre-cache upcoming unwatched episodes"
          value={settings.autoDownloadNextEpisodes}
          options={[
            { id: 0, label: 'Off' },
            { id: 1, label: '1 Ep' },
            { id: 2, label: '2 Eps' },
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
      </SectionCard>
    </div>
  );
}

export function MobilePlayerSettings() {
  const { settings, patch } = usePatchSettings();

  return (
    <div className="h-full space-y-5 overflow-y-auto bg-[var(--bg-stage)] px-4 py-4 pb-10 text-[var(--text-primary)]">
      <SectionCard title="Playback Engine">
        <ChoicePillsRow<PlayerMode>
          title="Default Player"
          value={settings.playerMode}
          options={[
            { id: 'builtin', label: 'Built-in Media3' },
            { id: 'vlc', label: 'VLC' },
            { id: 'mpv', label: 'mpv' },
          ]}
          onChange={(playerMode) => patch({ playerMode })}
        />
        <ChoicePillsRow<number>
          title="Preferred Quality"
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
          title="Mobile Data Quality"
          subtitle="Target quality when streaming on cellular"
          value={settings.mobileDataQuality || 720}
          options={[
            { id: 1080, label: '1080p' },
            { id: 720, label: '720p' },
            { id: 480, label: '480p' },
            { id: 360, label: '360p' },
          ]}
          onChange={(mobileDataQuality) => patch({ mobileDataQuality })}
        />
        <ChoicePillsRow<number>
          title="Video Buffer Size"
          subtitle="Higher buffers reduce rebuffering on slow links"
          value={settings.videoBufferLengthSecs || 45}
          options={[
            { id: 20, label: '20s' },
            { id: 45, label: '45s' },
            { id: 90, label: '90s' },
          ]}
          onChange={(videoBufferLengthSecs) => patch({ videoBufferLengthSecs })}
        />
        <SwitchRow
          title="Software Decoding"
          subtitle="Fallback decoder if a codec stutters on hardware"
          checked={Boolean(settings.softwareDecoding)}
          onChange={(softwareDecoding) => patch({ softwareDecoding })}
        />
        <SwitchRow
          title="Show Player Technical Info"
          subtitle="Display source, quality, and codec in player HUD"
          checked={settings.showPlayerInfo ?? true}
          onChange={(showPlayerInfo) => patch({ showPlayerInfo })}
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
            { id: 'cover', label: 'Zoom' },
            { id: 'fill', label: 'Stretch' },
          ]}
          onChange={(resizeMode) => patch({ resizeMode })}
        />
      </SectionCard>

      <SectionCard title="Controls & Behavior">
        <ChoicePillsRow<number>
          title="Default Speed"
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
        <ChoicePillsRow<number>
          title="Seek Step"
          value={settings.seekStepSecs}
          options={[
            { id: 5, label: '5s' },
            { id: 10, label: '10s' },
            { id: 15, label: '15s' },
            { id: 30, label: '30s' },
          ]}
          onChange={(seekStepSecs) => patch({ seekStepSecs })}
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
          title="Remember Track Preferences"
          subtitle="Keep selected audio & subtitle languages"
          checked={settings.rememberTrackPrefs}
          onChange={(rememberTrackPrefs) => patch({ rememberTrackPrefs })}
        />
      </SectionCard>

      <SectionCard title="Touch Gestures">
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
          subtitle="Double-tap left or right edge to jump back/forward"
          checked={settings.doubleTapToSeek ?? true}
          onChange={(doubleTapToSeek) => patch({ doubleTapToSeek })}
        />
      </SectionCard>

      <SectionCard title="Subtitles">
        <SwitchRow
          title="Auto-Load Subtitles"
          checked={settings.autoLoadSubtitles}
          onChange={(autoLoadSubtitles) => patch({ autoLoadSubtitles })}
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
        <SwitchRow
          title="Night Mode (Dialogue Boost)"
          subtitle="Lift quiet speech and soften loud explosions"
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
    </div>
  );
}

export function MobileLayoutSettings() {
  const { settings, patch } = usePatchSettings();

  return (
    <div className="h-full space-y-5 overflow-y-auto bg-[var(--bg-stage)] px-4 py-4 pb-10 text-[var(--text-primary)]">
      <SectionCard title="Appearance">
        <ChoicePillsRow<ThemeName>
          title="Theme"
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
        <div className="px-4 py-3.5">
          <p className="mb-2.5 text-[14px] font-semibold text-[var(--text-primary)]">Accent Color</p>
          <div className="flex flex-wrap gap-3">
            {[
              ['#F5B82E', 'Gold'],
              ['#0A84FF', 'Apple Blue'],
              ['#FF375F', 'Crimson'],
              ['#30D158', 'Emerald'],
              ['#BF5AF2', 'Violet'],
              ['#FF9F0A', 'Orange'],
            ].map(([hex, label]) => (
              <button
                key={hex}
                type="button"
                aria-label={label}
                title={label}
                onClick={() => patch({ accentColor: hex })}
                style={{ backgroundColor: hex }}
                className={`h-8 w-8 rounded-full ring-1 ring-black/20 transition-transform active:scale-90 ${
                  (settings.accentColor || '#F5B82E').toLowerCase() === hex.toLowerCase()
                    ? 'ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-card)]'
                    : ''
                }`}
              />
            ))}
          </div>
        </div>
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
      </SectionCard>

      <SectionCard title="Home & Posters">
        <SwitchRow
          title="Unified Home Feed"
          subtitle="Show trending picks from Cinemeta across all plugins"
          checked={settings.unifiedHomeEnabled}
          onChange={(unifiedHomeEnabled) => patch({ unifiedHomeEnabled })}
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
          title="Show NSFW Extensions"
          subtitle="Allow adult providers and results"
          checked={settings.enableNsfw}
          onChange={(enableNsfw) => patch({ enableNsfw })}
        />
      </SectionCard>
    </div>
  );
}

export function MobileUpdatesBackupSettings() {
  const { settings, patch } = usePatchSettings();
  const { refreshWatchHistory, refreshLibrary, notify } = useApp();
  const [version, setVersion] = useState('0.2.10');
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

  const handleExportBackup = async () => {
    setBusyKey('export');
    try {
      const path = await save({
        defaultPath: 'cloudstream-backup.json',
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
    <div className="h-full space-y-5 overflow-y-auto bg-[var(--bg-stage)] px-4 py-4 pb-10 text-[var(--text-primary)]">
      <SectionCard title="Updates">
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
          title="Auto-Update Plugins"
          subtitle="Keep installed .cs3 extensions up to date"
          checked={settings.autoUpdatePlugins}
          onChange={(autoUpdatePlugins) => patch({ autoUpdatePlugins })}
        />
      </SectionCard>

      <SectionCard title="Storage & Cache">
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
      </SectionCard>

      <SectionCard title="Backup & Restore">
        <ActionRow
          title="Export Backup"
          subtitle="Save library, repos & settings to JSON"
          icon={Download}
          busy={busyKey === 'export'}
          onClick={() => void handleExportBackup()}
        />
        <ActionRow
          title="Import Backup"
          subtitle="Restore from a CloudStream backup file"
          icon={Upload}
          busy={busyKey === 'import'}
          onClick={() => void handleImportBackup()}
        />
      </SectionCard>

      <SectionCard title="Diagnostics & Onboarding">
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
            className="liquid-glass-sheet flex max-h-[80vh] w-full flex-col rounded-t-3xl bg-[var(--bg-elevated)] p-5 text-[var(--text-primary)]"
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
  );
}

export function MobileAccountsSettings() {
  const { profiles, activeProfile, switchProfile, setProfileModalOpen } = useApp();

  return (
    <div className="h-full space-y-5 overflow-y-auto bg-[var(--bg-stage)] px-4 py-4 pb-10 text-[var(--text-primary)]">
      <div className="flex items-center gap-4 rounded-2xl bg-[var(--bg-card)] p-4 ring-1 ring-[var(--border-hairline)]">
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
      </SectionCard>

      <SectionCard title="Privacy & Safety">
        <div className="flex items-start gap-3 px-4 py-3.5">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-brand)]" />
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            All profiles, watch history, and extension data stay stored locally on your device. Kids Mode automatically filters mature catalog results.
          </p>
        </div>
      </SectionCard>
    </div>
  );
}
