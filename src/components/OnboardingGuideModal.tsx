import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  Globe,
  Loader2,
  Puzzle,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react';
import * as api from '../api/tauri';
import {
  encodeProfileFace,
  FaceMakerPicker,
  getMascotTheme,
  MascotAvatar,
  parseProfileFace,
  type MascotColorId,
  type MascotShape,
} from './MascotAvatar';
import { useApp } from '../context/AppContext';
import type { DnsProvider, SitePlugin, ThemeName } from '../types/cloudstream';
import { extractErrorMessage } from '../utils/format';

export const GUIDE_REPLAY_EVENT = 'cs-open-onboarding-guide';
const ONBOARDING_DONE_KEY = 'cs_onboarding_done';

type WelcomeStep = 'hello' | 'you' | 'look' | 'hey';
const STEPS: WelcomeStep[] = ['hello', 'you', 'look', 'hey'];

const THEME_CARDS: Array<{
  id: ThemeName;
  label: string;
  bg: string;
  card: string;
}> = [
  { id: 'dark', label: 'Dark', bg: '#181c22', card: '#282f3b' },
  { id: 'amoled', label: 'AMOLED', bg: '#000000', card: '#14171f' },
  { id: 'slate', label: 'Slate', bg: '#1d232f', card: '#2c3547' },
  { id: 'light', label: 'Light', bg: '#f1f5f9', card: '#ffffff' },
  { id: 'system', label: 'Phone', bg: 'linear-gradient(135deg,#181c22 50%,#f1f5f9 50%)', card: 'rgba(130,140,155,0.45)' },
];

const DNS_CHOICES: Array<{
  id: DnsProvider;
  label: string;
  hint: string;
  badge?: string;
  icon: typeof Globe;
}> = [
  {
    id: 'cloudflare',
    label: 'Cloudflare 1.1.1.1',
    hint: 'Fast encrypted DNS — bypasses ISP blocks',
    badge: 'Best',
    icon: ShieldCheck,
  },
  { id: 'adguard', label: 'AdGuard', hint: 'Encrypted DNS + ad blocking', icon: Sparkles },
  { id: 'system', label: 'System', hint: 'Use your phone default DNS', icon: Wifi },
];

export function OnboardingGuideModal() {
  const {
    settings,
    settingsLoaded,
    updateSettings,
    activeProfile,
    refreshProfiles,
    refreshRuntimeAndProviders,
    triggerRefreshHome,
    notify,
  } = useApp();

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<WelcomeStep>('hello');
  const [name, setName] = useState('');
  const [faceShape, setFaceShape] = useState<MascotShape>('heart');
  const [faceColor, setFaceColor] = useState<MascotColorId>('rose');
  const [starterPlugins, setStarterPlugins] = useState<SitePlugin[]>([]);
  const [loadingPlugins, setLoadingPlugins] = useState(false);
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [installedSet, setInstalledSet] = useState<Set<string>>(() => new Set());

  // Open on first launch or via replay event
  useEffect(() => {
    if (!settingsLoaded) return;
    let seen = false;
    try {
      seen = localStorage.getItem(ONBOARDING_DONE_KEY) === '1';
    } catch {
      seen = false;
    }
    if (!settings.hasCompletedOnboarding && !seen) {
      setOpen(true);
    }
  }, [settings.hasCompletedOnboarding, settingsLoaded]);

  useEffect(() => {
    const onReplay = () => {
      setStep('hello');
      setOpen(true);
    };
    window.addEventListener(GUIDE_REPLAY_EVENT, onReplay);
    return () => window.removeEventListener(GUIDE_REPLAY_EVENT, onReplay);
  }, []);

  // Sync draft name/face from activeProfile
  useEffect(() => {
    if (!open || !activeProfile) return;
    const parsed = parseProfileFace(activeProfile.avatarEmoji, activeProfile.id);
    setFaceShape(parsed.shape);
    setFaceColor(parsed.colorId);
    setName(activeProfile.name === 'Main' ? '' : activeProfile.name);
  }, [activeProfile, open]);

  // Preload starter plugins when user reaches LOOK step
  useEffect(() => {
    if (!open || step !== 'look' || starterPlugins.length > 0) return;
    let cancelled = false;
    setLoadingPlugins(true);
    Promise.all([api.listRepos(), api.listInstalledPlugins()])
      .then(async ([repos, installed]) => {
        if (cancelled) return;
        setInstalledSet(new Set(installed.map((p) => p.internalName)));
        const target = repos[0];
        if (!target) return;
        const plugins = await api.fetchRepoPlugins(target.url);
        if (!cancelled) setStarterPlugins(plugins.slice(0, 6));
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingPlugins(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, starterPlugins.length, step]);

  const finishOnboarding = useCallback(async () => {
    try {
      localStorage.setItem(ONBOARDING_DONE_KEY, '1');
    } catch {
      // ignore
    }
    if (activeProfile) {
      const nextName = name.trim() || activeProfile.name || 'Main';
      try {
        await api.saveProfile({
          ...activeProfile,
          name: nextName,
          avatarEmoji: encodeProfileFace(faceShape, faceColor),
          avatarColor: getMascotTheme(faceColor).body,
        });
        await refreshProfiles();
      } catch {
        // non-fatal
      }
    }
    await updateSettings({
      ...settings,
      hasCompletedOnboarding: true,
    }).catch(() => {});
    setOpen(false);
  }, [activeProfile, faceColor, faceShape, name, refreshProfiles, settings, updateSettings]);

  const handleSkipOnboarding = useCallback(async () => {
    try {
      localStorage.setItem(ONBOARDING_DONE_KEY, '1');
    } catch {
      // ignore
    }
    const nextMode = installedSet.size === 0 ? 'servers' : settings.contentMode;
    await updateSettings({
      ...settings,
      contentMode: nextMode,
      hasCompletedOnboarding: true,
    }).catch(() => {});
    setOpen(false);
  }, [installedSet.size, settings, updateSettings]);

  // Auto-dismiss celebration HEY screen after 1.1s
  useEffect(() => {
    if (!open || step !== 'hey') return;
    const id = window.setTimeout(() => {
      void finishOnboarding();
    }, 1150);
    return () => window.clearTimeout(id);
  }, [finishOnboarding, open, step]);

  const handleInstallPlugin = async (plugin: SitePlugin) => {
    setInstallingId(plugin.internalName);
    try {
      await api.installPlugin(plugin);
      setInstalledSet((prev) => new Set([...prev, plugin.internalName]));
      await refreshRuntimeAndProviders();
      triggerRefreshHome();
      notify(`Installed ${plugin.name}`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setInstallingId(null);
    }
  };

  const mascotTheme = useMemo(() => getMascotTheme(faceColor), [faceColor]);
  const stepIndex = STEPS.indexOf(step);
  const isFilled = step === 'hello' || step === 'hey';

  if (!open) return null;

  const pageBg = isFilled ? mascotTheme.surfaceContainer : mascotTheme.surfaceDark;
  const pageFg = isFilled ? mascotTheme.pastel : '#f8f9fc';

  const handleBack = () => {
    if (stepIndex > 0) setStep(STEPS[stepIndex - 1]);
  };

  const handleNext = () => {
    if (step === 'hello') setStep('you');
    else if (step === 'you') setStep('look');
    else if (step === 'look') setStep('hey');
  };

  return (
    <div
      style={{
        backgroundColor: pageBg,
        color: pageFg,
        paddingTop: 'calc(var(--cs-inset-top, 38px) + 12px)',
        paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 18px)',
      }}
      className="cs-artwork-bg fixed inset-0 z-[95] flex flex-col overflow-hidden px-6"
    >
      {/* Top Progress Dots & Skip */}
      {step !== 'hey' && (
        <div className="flex shrink-0 items-center justify-between py-2">
          <div className="flex items-center gap-1.5">
            {STEPS.slice(0, 3).map((s, i) => (
              <span
                key={s}
                style={{
                  width: i === stepIndex ? 32 : 10,
                  backgroundColor:
                    i <= stepIndex ? pageFg : 'rgba(255,255,255,0.28)',
                }}
                className="h-2.5 rounded-full transition-all duration-300"
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => void handleSkipOnboarding()}
            className="rounded-full px-3.5 py-2 text-sm font-bold opacity-90 active:bg-white/15"
          >
            Skip
          </button>
        </div>
      )}

      {/* Main Step Content */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto py-3">
        {step === 'hello' && (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            {/* Playful Cast of 4 Mascots */}
            <div className="relative mb-8 flex h-[220px] w-full max-w-[320px] items-center justify-center">
              <div className="absolute left-2 top-8 -rotate-12 opacity-90">
                <MascotAvatar shape="bear" colorId="gold" size={88} />
              </div>
              <div className="absolute right-2 top-6 rotate-12 opacity-90">
                <MascotAvatar shape="cloud" colorId="sky" size={88} />
              </div>
              <div className="absolute bottom-2 left-10 rotate-6 opacity-90">
                <MascotAvatar shape="clover" colorId="mint" size={76} />
              </div>
              <div className="relative z-10 drop-shadow-2xl">
                <MascotAvatar shape={faceShape} colorId={faceColor} size={142} />
              </div>
            </div>
            <h1 className="font-display text-[44px] font-black leading-[1.02] tracking-tight text-white">
              OpenStream
            </h1>
            <p className="mt-3 max-w-[290px] text-[15px] font-medium leading-relaxed text-white/85">
              Movies, series and anime with your own face, your colours, and zero friction.
            </p>
          </div>
        )}

        {step === 'you' && (
          <div className="flex flex-1 flex-col">
            <h2 className="font-display text-[32px] font-black leading-tight tracking-tight text-white">
              Who are you?
            </h2>
            <div className="my-5 flex justify-center">
              <div className="drop-shadow-2xl">
                <MascotAvatar shape={faceShape} colorId={faceColor} size={132} />
              </div>
            </div>
            <input
              type="text"
              maxLength={24}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="What should we call you?"
              className="mb-5 h-14 w-full rounded-[24px] border-2 border-white/25 bg-white/8 px-5 text-[18px] font-bold text-white placeholder:text-white/45 focus:border-white focus:outline-none"
            />
            <FaceMakerPicker
              shape={faceShape}
              colorId={faceColor}
              onChange={(next) => {
                setFaceShape(next.shape);
                setFaceColor(next.colorId);
              }}
            />
          </div>
        )}

        {step === 'look' && (
          <div className="flex flex-1 flex-col space-y-5">
            <h2 className="font-display text-[30px] font-black leading-tight tracking-tight text-white">
              Make it yours
            </h2>

            {/* Theme Looks */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-white/60">
                Look
              </p>
              <div className="grid grid-cols-5 gap-2">
                {THEME_CARDS.map((t) => {
                  const active = settings.theme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void updateSettings({ ...settings, theme: t.id })}
                      className={`flex flex-col items-center gap-1.5 rounded-2xl p-1.5 ${
                        active ? 'ring-2 ring-white bg-white/12' : 'bg-white/5'
                      }`}
                    >
                      <span
                        style={{ background: t.bg }}
                        className="relative flex h-11 w-full items-end justify-center overflow-hidden rounded-xl p-1"
                      >
                        <span
                          style={{ backgroundColor: t.card }}
                          className="h-4 w-full rounded-md"
                        />
                      </span>
                      <span className="text-[10px] font-bold text-white/90">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Dynamic Artwork Toggle */}
            <button
              type="button"
              onClick={() =>
                void updateSettings({
                  ...settings,
                  dynamicArtworkColor: !(settings.dynamicArtworkColor ?? true),
                })
              }
              className="flex w-full items-center justify-between rounded-[24px] bg-white/10 px-4 py-3.5 text-left"
            >
              <div>
                <p className="text-sm font-bold text-white">Dynamic artwork colours</p>
                <p className="text-[11.5px] text-white/70">
                  Every show tints the screen to its poster
                </p>
              </div>
              <span
                style={{
                  backgroundColor:
                    (settings.dynamicArtworkColor ?? true)
                      ? mascotTheme.pastel
                      : 'rgba(255,255,255,0.2)',
                }}
                className="inline-flex h-7 w-12 items-center rounded-full p-1 transition-colors"
              >
                <span
                  className={`h-5 w-5 rounded-full transition-transform ${
                    (settings.dynamicArtworkColor ?? true)
                      ? 'translate-x-5 bg-[#14171c]'
                      : 'translate-x-0 bg-white'
                  }`}
                />
              </span>
            </button>

            {/* Encrypted DNS Quick Picker */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-white/60">
                Privacy DNS
              </p>
              <div className="grid grid-cols-3 gap-2">
                {DNS_CHOICES.map(({ id, label, icon: Icon, badge }) => {
                  const active = settings.dnsProvider === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => void updateSettings({ ...settings, dnsProvider: id })}
                      style={
                        active
                          ? { backgroundColor: mascotTheme.pastel, color: mascotTheme.onPastel }
                          : undefined
                      }
                      className={`relative flex flex-col items-center gap-1 rounded-2xl px-2 py-3 text-center ${
                        active ? 'font-extrabold' : 'bg-white/8 text-white'
                      }`}
                    >
                      {badge && (
                        <span className="absolute -top-2 right-1.5 rounded-full bg-emerald-400 px-1.5 py-0.5 text-[8.5px] font-black text-black">
                          {badge}
                        </span>
                      )}
                      <Icon className="h-4.5 w-4.5" />
                      <span className="text-[11px] font-bold leading-tight">{label.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Choose Content Mode: Zero-Extension Server Mode vs Extension Mode */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-white/60">
                How do you want to watch?
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void updateSettings({ ...settings, contentMode: 'servers' })
                  }
                  style={
                    settings.contentMode === 'servers'
                      ? { backgroundColor: mascotTheme.pastel, color: mascotTheme.onPastel }
                      : undefined
                  }
                  className={`flex flex-col items-start gap-1 rounded-2xl p-3 text-left transition-all ${
                    settings.contentMode === 'servers'
                      ? 'font-bold shadow-lg'
                      : 'bg-white/10 text-white'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <Globe className="h-4.5 w-4.5" />
                    <span className="rounded-full bg-emerald-400 px-1.5 py-0.5 text-[8.5px] font-black text-black">
                      Instant
                    </span>
                  </div>
                  <span className="text-[13px] font-black leading-tight">Server Mode</span>
                  <span
                    className={`text-[10.5px] leading-snug ${
                      settings.contentMode === 'servers' ? 'opacity-80' : 'text-white/70'
                    }`}
                  >
                    Watch right away — zero extensions needed
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void updateSettings({ ...settings, contentMode: 'extensions' })
                  }
                  style={
                    settings.contentMode !== 'servers'
                      ? { backgroundColor: mascotTheme.pastel, color: mascotTheme.onPastel }
                      : undefined
                  }
                  className={`flex flex-col items-start gap-1 rounded-2xl p-3 text-left transition-all ${
                    settings.contentMode !== 'servers'
                      ? 'font-bold shadow-lg'
                      : 'bg-white/10 text-white'
                  }`}
                >
                  <Puzzle className="h-4.5 w-4.5" />
                  <span className="text-[13px] font-black leading-tight">Extension Mode</span>
                  <span
                    className={`text-[10.5px] leading-snug ${
                      settings.contentMode !== 'servers' ? 'opacity-80' : 'text-white/70'
                    }`}
                  >
                    .cs3 plugins, Stremio &amp; fast downloads
                  </span>
                </button>
              </div>
            </div>

            {settings.contentMode === 'servers' ? (
              <div className="rounded-2xl bg-white/10 px-4 py-3 text-xs text-white/90">
                <p className="font-bold">Zero-Extension mode selected!</p>
                <p className="mt-0.5 text-[11px] text-white/75">
                  Browse movies &amp; TV shows immediately with multi-server playback and live health failover. You can switch to Extension Mode anytime in Settings.
                </p>
              </div>
            ) : (
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-white/60">
                    Starter sources (optional)
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      void updateSettings({ ...settings, contentMode: 'servers' })
                    }
                    className="text-[11px] font-bold text-white/85 underline underline-offset-2"
                  >
                    Skip &amp; use Server Mode
                  </button>
                </div>
                {loadingPlugins ? (
                  <div className="flex items-center gap-2 rounded-2xl bg-white/8 px-4 py-3 text-xs text-white/75">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading starter plugins...
                  </div>
                ) : starterPlugins.length === 0 ? (
                  <p className="rounded-2xl bg-white/8 px-4 py-3 text-xs text-white/70">
                    You can add `.cs3` repos &amp; Stremio add-ons anytime under Sources.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {starterPlugins.map((plugin) => {
                      const isInstalled = installedSet.has(plugin.internalName);
                      const isBusy = installingId === plugin.internalName;
                      return (
                        <button
                          key={plugin.internalName}
                          type="button"
                          disabled={isInstalled || isBusy}
                          onClick={() => void handleInstallPlugin(plugin)}
                          className="flex items-center justify-between gap-2 rounded-2xl bg-white/10 px-3 py-2.5 text-left active:scale-96 disabled:opacity-75"
                        >
                          <span className="truncate text-xs font-bold text-white">
                            {plugin.name}
                          </span>
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-white" />
                          ) : isInstalled ? (
                            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                          ) : (
                            <Download className="h-3.5 w-3.5 shrink-0 text-white/80" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {step === 'hey' && (
          <div
            onClick={() => void finishOnboarding()}
            className="flex flex-1 flex-col items-center justify-center text-center"
          >
            <div className="drop-shadow-2xl">
              <MascotAvatar shape={faceShape} colorId={faceColor} size={184} />
            </div>
            <h1 className="font-display mt-6 text-[42px] font-black leading-tight tracking-tight text-white">
              {name.trim() ? `Hey, ${name.trim()}!` : 'You’re all set!'}
            </h1>
            <p className="mt-2 text-[15px] font-semibold text-white/80">
              Let&apos;s find something great to watch.
            </p>
          </div>
        )}
      </div>

      {/* Bottom Primary Pill Row */}
      {step !== 'hey' && (
        <div className="flex shrink-0 items-center gap-2.5 pt-2">
          {step !== 'hello' && (
            <button
              type="button"
              onClick={handleBack}
              aria-label="Back"
              className="flex h-15 w-15 shrink-0 items-center justify-center rounded-full bg-white/14 text-white active:scale-92"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <button
            type="button"
            onClick={handleNext}
            style={{ backgroundColor: mascotTheme.pastel, color: mascotTheme.onPastel }}
            className="font-display flex h-15 flex-1 items-center justify-center rounded-full text-[18px] font-black shadow-xl transition-transform active:scale-[0.98]"
          >
            {step === 'hello'
              ? "Let's get started"
              : step === 'you'
                ? "That's me"
                : 'Start watching'}
          </button>
        </div>
      )}
    </div>
  );
}
