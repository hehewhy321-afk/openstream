import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Globe,
  Loader2,
  Palette,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { ProxiedImage } from './ProxiedImage';
import { useApp } from '../context/AppContext';
import type { DnsProvider, SitePlugin, ThemeName } from '../types/cloudstream';
import { extractErrorMessage } from '../utils/format';

export const GUIDE_REPLAY_EVENT = 'cs-open-onboarding-guide';
const ONBOARDING_DONE_KEY = 'cs_onboarding_done';

const TOTAL_STEPS = 3;

const THEME_OPTIONS: Array<{
  id: ThemeName;
  label: string;
  desc: string;
  bg: string;
  card: string;
  bar: string;
}> = [
  {
    id: 'amoled',
    label: 'OLED Black',
    desc: 'Pure black battery saver',
    bg: '#000000',
    card: '#12141A',
    bar: '#1F2430',
  },
  {
    id: 'dark',
    label: 'Dark',
    desc: 'Rich cinema charcoal',
    bg: '#181C22',
    card: '#222730',
    bar: '#2F3643',
  },
  {
    id: 'slate',
    label: 'Slate',
    desc: 'Cool midnight blue',
    bg: '#1D232F',
    card: '#272F3E',
    bar: '#384357',
  },
  {
    id: 'system',
    label: 'System',
    desc: 'Matches phone mode',
    bg: 'linear-gradient(135deg, #181C22 50%, #F1F5F9 50%)',
    card: 'rgba(125,135,150,0.35)',
    bar: 'rgba(125,135,150,0.55)',
  },
  {
    id: 'light',
    label: 'Light',
    desc: 'Crisp bright frosted UI',
    bg: '#F1F5F9',
    card: '#FFFFFF',
    bar: '#CBD5E1',
  },
];

const QUICK_ACCENTS: Array<[string, string]> = [
  ['#0A84FF', 'Blue'],
  ['#F5B82E', 'Gold'],
  ['#FFFFFF', 'White'],
  ['#9CA3AF', 'Grey'],
  ['#FF375F', 'Crimson'],
  ['#30D158', 'Emerald'],
  ['#BF5AF2', 'Violet'],
  ['#FF9F0A', 'Orange'],
];

const DNS_OPTIONS: Array<{
  id: DnsProvider;
  label: string;
  hint: string;
  badge?: string;
  icon: typeof Globe;
}> = [
  {
    id: 'cloudflare',
    label: 'Cloudflare 1.1.1.1',
    hint: 'Fast encrypted DoH — bypasses most ISP domain blocks',
    badge: 'Recommended',
    icon: ShieldCheck,
  },
  {
    id: 'adguard',
    label: 'AdGuard DNS',
    hint: 'Encrypted DoH with built-in ad & tracker blocking',
    icon: Sparkles,
  },
  {
    id: 'system',
    label: 'System Default DNS',
    hint: 'Use your Wi-Fi or mobile carrier resolver',
    icon: Wifi,
  },
];

interface RepoChoice {
  name: string;
  url: string;
  isConfigured: boolean;
}

const CURATED_STARTER_REPOS: Array<{ name: string; url: string }> = [
  {
    name: 'Raghav Repo',
    url: 'https://raw.githubusercontent.com/KSHITIJ8473/raghav/builds/repo.json',
  },
  {
    name: 'Phisher Repo',
    url: 'https://raw.githubusercontent.com/phisher98/cloudstream-extensions-phisher/refs/heads/builds/repo.json',
  },
  {
    name: 'CSX / Megix',
    url: 'https://raw.githubusercontent.com/SaurabhKaperwan/CSX/builds/CS.json',
  },
];

type PluginCategoryId =
  | 'all'
  | 'movies'
  | 'tv'
  | 'anime'
  | 'asian_drama'
  | 'cartoons'
  | 'live_others';

const CATEGORY_DEFS: Array<{ id: PluginCategoryId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'movies', label: 'Movies' },
  { id: 'tv', label: 'TV Series' },
  { id: 'anime', label: 'Anime' },
  { id: 'asian_drama', label: 'Asian Drama' },
  { id: 'cartoons', label: 'Cartoons' },
  { id: 'live_others', label: 'Live' },
];

const INITIALS_PALETTE = [
  '#0A84FF',
  '#30D158',
  '#BF5AF2',
  '#FF9F0A',
  '#FF375F',
  '#00C7BE',
  '#5E5CE6',
  '#64D2FF',
];

function avatarColorFor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return INITIALS_PALETTE[Math.abs(hash) % INITIALS_PALETTE.length];
}

function classifyPluginCategories(plugin: SitePlugin): Set<PluginCategoryId> {
  const cats = new Set<PluginCategoryId>();
  const types = (plugin.tvTypes ?? []).map((t) =>
    t.toLowerCase().replace(/[^a-z0-9]/g, ''),
  );
  for (const t of types) {
    if (t.includes('movie') && !t.includes('anime')) cats.add('movies');
    else if (t === 'torrent') cats.add('movies');
    if (
      t.includes('tvseries') ||
      t === 'tv' ||
      t.includes('series') ||
      t.includes('show') ||
      t.includes('documentary')
    ) {
      cats.add('tv');
    }
    if (t.includes('anime') || t === 'ova' || t.includes('manga')) {
      cats.add('anime');
    }
    if (
      t.includes('asiandrama') ||
      t.includes('kdrama') ||
      t.includes('cdrama') ||
      t === 'drama'
    ) {
      cats.add('asian_drama');
    }
    if (t.includes('cartoon') || t.includes('animation')) {
      cats.add('cartoons');
    }
    if (
      t.includes('live') ||
      t.includes('iptv') ||
      t.includes('podcast') ||
      t.includes('audio') ||
      t.includes('nsfw') ||
      t.includes('other')
    ) {
      cats.add('live_others');
    }
  }
  if (cats.size === 0) cats.add('live_others');
  return cats;
}

function normalizedUrlKey(raw: string): string {
  return api.normalizeRepoUrl(raw).trim().toLowerCase();
}

function PluginAvatar({ plugin, size = 'md' }: { plugin: SitePlugin; size?: 'md' | 'lg' }) {
  const dims = size === 'lg' ? 'h-12 w-12 rounded-2xl text-base' : 'h-11 w-11 rounded-xl text-sm';
  const initials = (plugin.name || 'P').trim().slice(0, 2).toUpperCase();
  const bg = avatarColorFor(plugin.name || plugin.internalName);

  return (
    <ProxiedImage
      src={plugin.iconUrl}
      alt={plugin.name}
      className={`${dims} shrink-0 object-cover ring-1 ring-white/10`}
      fallback={
        <div
          style={{ backgroundColor: bg }}
          className={`${dims} flex shrink-0 items-center justify-center font-bold text-white shadow-inner`}
        >
          {initials}
        </div>
      }
    />
  );
}

export function OnboardingGuideModal() {
  const {
    settings,
    settingsLoaded,
    updateSettings,
    setThemeMode,
    setActiveTab,
    refreshRuntimeAndProviders,
    notify,
  } = useApp();

  const [open, setOpen] = useState(false);
  const [isReplay, setIsReplay] = useState(false);
  const [step, setStep] = useState(0);
  const [busyDns, setBusyDns] = useState(false);

  // Plugin browser state
  const [repoChoices, setRepoChoices] = useState<RepoChoice[]>(() =>
    CURATED_STARTER_REPOS.map((r) => ({ ...r, isConfigured: false })),
  );
  const [configuredRepoKeys, setConfiguredRepoKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectedRepoUrl, setSelectedRepoUrl] = useState<string>(
    CURATED_STARTER_REPOS[0].url,
  );
  const [plugins, setPlugins] = useState<SitePlugin[]>([]);
  const [loadingPlugins, setLoadingPlugins] = useState(false);
  const [repoError, setRepoError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] =
    useState<PluginCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [installedNames, setInstalledNames] = useState<Set<string>>(
    () => new Set(),
  );
  const [installingKey, setInstallingKey] = useState<string | null>(null);

  const checkedOnceRef = useRef(false);
  const repoPluginsCacheRef = useRef<Map<string, SitePlugin[]>>(new Map());
  const loadSeqRef = useRef(0);

  const installedCount = installedNames.size;
  const requiresInstall = !isReplay && installedCount === 0;

  // Auto-open ONLY on true first launch with 0 installed plugins
  useEffect(() => {
    if (!settingsLoaded || checkedOnceRef.current) return;
    checkedOnceRef.current = true;

    let doneLocal = false;
    try {
      doneLocal = localStorage.getItem(ONBOARDING_DONE_KEY) === '1';
    } catch {
      doneLocal = false;
    }

    if (settings.hasCompletedOnboarding || doneLocal) {
      try {
        localStorage.setItem(ONBOARDING_DONE_KEY, '1');
      } catch {
        // ignore storage errors
      }
      return;
    }

    let cancelled = false;
    api
      .listInstalledPlugins()
      .then((list) => {
        if (cancelled) return;
        if (list.length > 0) {
          setInstalledNames(
            new Set(list.map((p) => p.internalName.toLowerCase())),
          );
          try {
            localStorage.setItem(ONBOARDING_DONE_KEY, '1');
          } catch {
            // ignore storage errors
          }
          void updateSettings({ ...settings, hasCompletedOnboarding: true }).catch(
            () => {},
          );
          return;
        }
        setIsReplay(false);
        setStep(0);
        setOpen(true);
      })
      .catch(() => {
        if (cancelled) return;
        setIsReplay(false);
        setStep(0);
        setOpen(true);
      });

    return () => {
      cancelled = true;
    };
  }, [settingsLoaded, settings, updateSettings]);

  // Manual replay via Settings -> Updates & Backup -> "Redo Setup Guide"
  useEffect(() => {
    const onReplay = () => {
      setIsReplay(true);
      setStep(0);
      setOpen(true);
    };
    window.addEventListener(GUIDE_REPLAY_EVENT, onReplay);
    return () => window.removeEventListener(GUIDE_REPLAY_EVENT, onReplay);
  }, []);

  const fetchPluginsForRepo = useCallback(
    async (repoUrl: string, force = false) => {
      const normalized = api.normalizeRepoUrl(repoUrl);
      if (!normalized) return;

      const cacheKey = normalized.toLowerCase();
      if (!force) {
        const cached = repoPluginsCacheRef.current.get(cacheKey);
        if (cached) {
          setPlugins(cached);
          setRepoError(null);
          setLoadingPlugins(false);
          return;
        }
      }

      const seq = ++loadSeqRef.current;
      setLoadingPlugins(true);
      setRepoError(null);
      try {
        const raw = await api.fetchRepoPlugins(normalized);
        if (loadSeqRef.current !== seq) return;
        const visible = raw
          .filter((p) => p.status !== 0)
          .sort((a, b) => {
            const rankA = a.status === 1 ? 0 : 1;
            const rankB = b.status === 1 ? 0 : 1;
            if (rankA !== rankB) return rankA - rankB;
            return a.name.localeCompare(b.name);
          });
        repoPluginsCacheRef.current.set(cacheKey, visible);
        setPlugins(visible);
      } catch (err) {
        if (loadSeqRef.current !== seq) return;
        setPlugins([]);
        setRepoError(extractErrorMessage(err));
      } finally {
        if (loadSeqRef.current === seq) {
          setLoadingPlugins(false);
        }
      }
    },
    [],
  );

  // Pre-fetch configured repos, installed plugins, and initial repo plugins on open
  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    (async () => {
      const [reposRes, installedRes] = await Promise.allSettled([
        api.listRepos(),
        api.listInstalledPlugins(),
      ]);
      if (cancelled) return;

      if (installedRes.status === 'fulfilled') {
        setInstalledNames(
          new Set(installedRes.value.map((p) => p.internalName.toLowerCase())),
        );
      }

      const merged: RepoChoice[] = [];
      const seen = new Set<string>();
      const configuredKeys = new Set<string>();

      if (reposRes.status === 'fulfilled') {
        for (const r of reposRes.value) {
          const norm = api.normalizeRepoUrl(r.url);
          const key = norm.toLowerCase();
          if (!key || seen.has(key)) continue;
          seen.add(key);
          configuredKeys.add(key);
          merged.push({
            name: r.name || 'Repository',
            url: norm,
            isConfigured: true,
          });
        }
      }

      for (const starter of CURATED_STARTER_REPOS) {
        const norm = api.normalizeRepoUrl(starter.url);
        const key = norm.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push({
          name: starter.name,
          url: norm,
          isConfigured: false,
        });
      }

      setConfiguredRepoKeys(configuredKeys);
      setRepoChoices(merged);

      const initialUrl = merged[0]?.url ?? CURATED_STARTER_REPOS[0].url;
      setSelectedRepoUrl((prev) =>
        prev && merged.some((c) => c.url === prev) ? prev : initialUrl,
      );
      void fetchPluginsForRepo(initialUrl, false);
    })();

    return () => {
      cancelled = true;
    };
  }, [open, fetchPluginsForRepo]);

  const handleSelectRepo = (url: string) => {
    if (url === selectedRepoUrl && plugins.length > 0 && !repoError) return;
    setSelectedRepoUrl(url);
    setSelectedCategory('all');
    setSearchQuery('');
    void fetchPluginsForRepo(url, false);
  };

  const handleInstallPlugin = async (plugin: SitePlugin) => {
    const pluginKey = plugin.internalName.toLowerCase();
    if (installingKey || installedNames.has(pluginKey)) return;

    setInstallingKey(pluginKey);
    try {
      const repoNorm = api.normalizeRepoUrl(plugin.repoUrl || selectedRepoUrl);
      const repoKey = normalizedUrlKey(repoNorm);
      if (repoNorm && !configuredRepoKeys.has(repoKey)) {
        try {
          await api.addRepo(repoNorm);
          setConfiguredRepoKeys((prev) => {
            const next = new Set(prev);
            next.add(repoKey);
            return next;
          });
          setRepoChoices((prev) =>
            prev.map((c) =>
              normalizedUrlKey(c.url) === repoKey
                ? { ...c, isConfigured: true }
                : c,
            ),
          );
        } catch {
          // Non-fatal
        }
      }

      await api.installPlugin(plugin);
      setInstalledNames((prev) => {
        const next = new Set(prev);
        next.add(pluginKey);
        return next;
      });
      notify(`Installed ${plugin.name}`, 'success');
      void refreshRuntimeAndProviders();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setInstallingKey(null);
    }
  };

  const finishSetup = useCallback(
    async (goHome: boolean) => {
      try {
        localStorage.setItem(ONBOARDING_DONE_KEY, '1');
      } catch {
        // ignore storage errors
      }
      setOpen(false);
      try {
        await updateSettings({ ...settings, hasCompletedOnboarding: true });
      } catch {
        // non-fatal
      }
      if (goHome) {
        void refreshRuntimeAndProviders();
        setActiveTab('home');
      }
    },
    [settings, updateSettings, refreshRuntimeAndProviders, setActiveTab],
  );

  const canDismissWithoutInstall = !requiresInstall || Boolean(repoError);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && canDismissWithoutInstall) {
        e.preventDefault();
        void finishSetup(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, canDismissWithoutInstall, finishSetup]);

  const categoryCounts = useMemo(() => {
    const counts: Record<PluginCategoryId, number> = {
      all: plugins.length,
      movies: 0,
      tv: 0,
      anime: 0,
      asian_drama: 0,
      cartoons: 0,
      live_others: 0,
    };
    for (const p of plugins) {
      const cats = classifyPluginCategories(p);
      cats.forEach((c) => {
        counts[c] += 1;
      });
    }
    return counts;
  }, [plugins]);

  const featuredPlugin = useMemo(() => {
    if (plugins.length === 0) return null;
    return (
      plugins.find((p) => p.name.toLowerCase().includes('hdhub')) ??
      plugins.find((p) => {
        const cats = classifyPluginCategories(p);
        return cats.has('movies') && cats.has('tv') && p.status === 1;
      }) ??
      plugins.find((p) => p.status === 1) ??
      plugins[0]
    );
  }, [plugins]);

  const filteredPlugins = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return plugins.filter((p) => {
      if (selectedCategory !== 'all') {
        const cats = classifyPluginCategories(p);
        if (!cats.has(selectedCategory)) return false;
      }
      if (!q) return true;
      const hay = [
        p.name,
        p.internalName,
        p.description ?? '',
        p.language ?? '',
        ...(p.tvTypes ?? []),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [plugins, selectedCategory, searchQuery]);

  if (!open) return null;

  const handleSelectDns = async (dns: DnsProvider) => {
    if (busyDns || settings.dnsProvider === dns) return;
    setBusyDns(true);
    try {
      await updateSettings({ ...settings, dnsProvider: dns });
      notify('DNS updated', 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyDns(false);
    }
  };

  const stepMeta = [
    { title: 'Make it Yours', subtitle: 'Pick a theme and accent color' },
    { title: 'Network & Privacy', subtitle: 'Optional encrypted DNS to bypass ISP blocks' },
    { title: 'Add Extensions', subtitle: 'Install at least one plugin to start streaming' },
  ][step];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="OpenStream Setup"
      className="fixed inset-0 z-50 flex flex-col bg-[var(--bg-stage)] text-[var(--text-primary)] sm:items-center sm:justify-center sm:bg-black/75 sm:p-5 sm:backdrop-blur-md"
    >
      <div
        style={{
          paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)',
        }}
        className="flex h-full w-full flex-col sm:h-auto sm:max-h-[88vh] sm:max-w-lg sm:overflow-hidden sm:rounded-3xl sm:border sm:border-[var(--glass-border)] sm:bg-[var(--bg-stage)] sm:pt-5 sm:shadow-2xl"
      >
        {/* Top Brand + 3-Segment Progress Header */}
        <header className="shrink-0 px-5 pb-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <img
                src="/favicon.png"
                alt="OpenStream"
                className="h-8 w-8 rounded-xl shadow-md ring-1 ring-white/10"
              />
              <div>
                <p className="text-[13px] font-bold leading-tight tracking-tight text-[var(--text-primary)]">
                  OpenStream Setup
                </p>
                <p className="text-[10.5px] font-medium text-[var(--text-muted)]">
                  Step {step + 1} of {TOTAL_STEPS}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {step === 2 && installedCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-400">
                  <Check className="h-3 w-3" />
                  {installedCount} ready
                </span>
              )}
              {canDismissWithoutInstall && (
                <button
                  type="button"
                  onClick={() => void finishSetup(false)}
                  aria-label="Close setup"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-secondary)] active:scale-90"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* 3-Segment Capsule Progress Bar */}
          <div className="mt-3.5 grid grid-cols-3 gap-1.5">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-1 overflow-hidden rounded-full bg-[var(--bg-control)]"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    i <= step ? 'w-full bg-[var(--accent-brand)]' : 'w-0'
                  }`}
                />
              </div>
            ))}
          </div>

          <div className="mt-4">
            <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
              {stepMeta.title}
            </h1>
            <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
              {stepMeta.subtitle}
            </p>
          </div>
        </header>

        {/* Scrollable Content */}
        <div
          className={`min-h-0 flex-1 px-5 pb-4 ${
            step === 2 ? 'flex flex-col gap-3 overflow-hidden' : 'space-y-5 overflow-y-auto'
          }`}
        >
          {/* STEP 1 — Theme & Accent */}
          {step === 0 && (
            <>
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                {THEME_OPTIONS.map((opt) => {
                  const active = settings.theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setThemeMode(opt.id)}
                      className={`group flex flex-col overflow-hidden rounded-2xl border p-2.5 text-left transition-all active:scale-[0.97] ${
                        active
                          ? 'border-[var(--accent-brand)] bg-[var(--accent-brand-soft)] ring-1 ring-[var(--accent-brand)]/40'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-card)]'
                      }`}
                    >
                      {/* Mini Theme Preview Thumbnail */}
                      <div
                        style={{ background: opt.bg }}
                        className="relative mb-2.5 flex h-16 w-full flex-col justify-between overflow-hidden rounded-xl border border-black/15 p-2"
                      >
                        <div className="flex items-center justify-between">
                          <span
                            style={{ backgroundColor: opt.bar }}
                            className="h-1.5 w-10 rounded-full"
                          />
                          {active && (
                            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--accent-brand)] text-[var(--accent-brand-fg,#14171C)]">
                              <Check className="h-2.5 w-2.5" strokeWidth={3} />
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-1">
                          {[0, 1, 2].map((n) => (
                            <span
                              key={n}
                              style={{ backgroundColor: opt.card }}
                              className="h-6 rounded-md border border-white/10"
                            />
                          ))}
                        </div>
                      </div>
                      <p className="text-[13px] font-bold text-[var(--text-primary)]">
                        {opt.label}
                      </p>
                      <p className="text-[10.5px] text-[var(--text-secondary)]">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="liquid-glass-card rounded-2xl p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Palette className="h-4 w-4 text-[var(--accent-brand)]" />
                  <span className="text-[13px] font-bold">Accent Color</span>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {QUICK_ACCENTS.map(([hex, label]) => {
                    const selected =
                      (settings.accentColor || '#F5B82E').toLowerCase() ===
                      hex.toLowerCase();
                    return (
                      <button
                        key={hex}
                        type="button"
                        aria-label={label}
                        onClick={() =>
                          void updateSettings({ ...settings, accentColor: hex })
                        }
                        style={{ backgroundColor: hex }}
                        className={`h-8 w-8 rounded-full ring-1 ring-black/25 transition-transform active:scale-90 ${
                          selected
                            ? 'scale-110 ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-card)]'
                            : ''
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* STEP 2 — DNS / ISP Bypass */}
          {step === 1 && (
            <div className="space-y-3 pt-1">
              {DNS_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = settings.dnsProvider === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={busyDns}
                    onClick={() => void handleSelectDns(opt.id)}
                    className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition-all active:scale-[0.98] disabled:opacity-60 ${
                      active
                        ? 'border-[var(--accent-brand)] bg-[var(--accent-brand-soft)] ring-1 ring-[var(--accent-brand)]/35'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-card)]'
                    }`}
                  >
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                        active
                          ? 'bg-[var(--accent-brand)] text-[var(--accent-brand-fg,#14171C)]'
                          : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[14px] font-bold text-[var(--text-primary)]">
                          {opt.label}
                        </p>
                        {opt.badge && (
                          <span className="rounded-full bg-[var(--accent-brand)]/20 px-2 py-0.5 text-[9.5px] font-bold text-[var(--accent-brand)]">
                            {opt.badge}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--text-secondary)]">
                        {opt.hint}
                      </p>
                    </div>
                    <div
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                        active
                          ? 'border-[var(--accent-brand)] bg-[var(--accent-brand)] text-[var(--accent-brand-fg,#14171C)]'
                          : 'border-[var(--border-hairline)]'
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                    </div>
                  </button>
                );
              })}
              <p className="px-1 pt-1 text-[11px] leading-relaxed text-[var(--text-muted)]">
                Tip: If a repository fails to load on the next step, switching to Cloudflare 1.1.1.1 or enabling GitHub Proxy (jsDelivr) in Settings usually fixes it immediately.
              </p>
            </div>
          )}

          {/* STEP 3 — Install Your First Plugin (Hero Redesign) */}
          {step === 2 && (
            <>
              {/* Repository Selector Pills */}
              <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto pb-0.5">
                {repoChoices.map((repo) => {
                  const active =
                    normalizedUrlKey(repo.url) ===
                    normalizedUrlKey(selectedRepoUrl);
                  return (
                    <button
                      key={repo.url}
                      type="button"
                      onClick={() => handleSelectRepo(repo.url)}
                      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors active:scale-95 ${
                        active
                          ? 'bg-[var(--accent-brand)] text-[var(--accent-brand-fg,#14171C)] shadow-sm'
                          : 'border border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {repo.name}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => void fetchPluginsForRepo(selectedRepoUrl, true)}
                  disabled={loadingPlugins}
                  aria-label="Refresh plugin list"
                  className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-card)] text-[var(--text-secondary)] active:scale-90 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingPlugins ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>

              {/* Search Input + Category Filter Chips */}
              <div className="shrink-0 space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search plugins, languages..."
                    className="h-10 w-full rounded-full border border-[var(--border-hairline)] bg-[var(--bg-card)] pr-9 pl-10 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-brand)] focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                  {CATEGORY_DEFS.filter(
                    (c) => c.id === 'all' || categoryCounts[c.id] > 0,
                  ).map((cat) => {
                    const active = selectedCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                            : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {cat.label}
                        <span className="ml-1 opacity-65">
                          {categoryCounts[cat.id]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Scrollable Plugin Browser */}
              <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pb-2 pr-0.5">
                {loadingPlugins ? (
                  <div className="space-y-2.5 pt-1">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div
                        key={`sk-${i}`}
                        className="flex items-center gap-3 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-card)] p-3"
                      >
                        <div className="skeleton-shimmer h-11 w-11 shrink-0 rounded-xl" />
                        <div className="flex-1 space-y-2">
                          <div className="skeleton-shimmer h-3.5 w-1/3 rounded" />
                          <div className="skeleton-shimmer h-2.5 w-2/3 rounded" />
                        </div>
                        <div className="skeleton-shimmer h-8 w-20 shrink-0 rounded-full" />
                      </div>
                    ))}
                  </div>
                ) : repoError ? (
                  <div className="liquid-glass-card flex flex-col items-center justify-center gap-3 rounded-3xl p-6 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/15 text-amber-400">
                      <AlertCircle className="h-6 w-6" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[var(--text-primary)]">
                        Could not load repository
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {repoError}
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => void fetchPluginsForRepo(selectedRepoUrl, true)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-brand)] px-4 py-2 text-xs font-bold text-[var(--accent-brand-fg,#14171C)]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry
                      </button>
                      {requiresInstall && (
                        <button
                          type="button"
                          onClick={() => void finishSetup(true)}
                          className="rounded-full bg-[var(--bg-control)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          Continue Offline
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Featured Starter Spotlight Card */}
                    {featuredPlugin &&
                      selectedCategory === 'all' &&
                      !searchQuery.trim() && (() => {
                        const fKey = featuredPlugin.internalName.toLowerCase();
                        const fInstalled = installedNames.has(fKey);
                        const fInstalling = installingKey === fKey;
                        return (
                          <div className="relative overflow-hidden rounded-3xl border border-[var(--accent-brand)]/35 bg-[var(--accent-brand-soft)] p-3.5">
                            <div className="mb-2 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[var(--accent-brand)]">
                              <Sparkles className="h-3 w-3" />
                              Recommended Starter
                            </div>
                            <div className="flex items-center gap-3">
                              <PluginAvatar plugin={featuredPlugin} size="lg" />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-[15px] font-extrabold text-[var(--text-primary)]">
                                  {featuredPlugin.name}
                                </p>
                                <p className="mt-0.5 line-clamp-1 text-[11px] text-[var(--text-secondary)]">
                                  {featuredPlugin.description ||
                                    'Fast starter plugin for movies & series'}
                                </p>
                              </div>
                              {fInstalled ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 px-3 py-1.5 text-[11.5px] font-bold text-emerald-400">
                                  <Check className="h-3.5 w-3.5" />
                                  Added
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={Boolean(installingKey)}
                                  onClick={() =>
                                    void handleInstallPlugin(featuredPlugin)
                                  }
                                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent-brand)] px-4 py-2 text-xs font-extrabold text-[var(--accent-brand-fg,#14171C)] shadow-md active:scale-95 disabled:opacity-60"
                                >
                                  {fInstalling ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Download className="h-3.5 w-3.5" />
                                  )}
                                  {fInstalling ? 'Adding' : 'Install'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                    {filteredPlugins.length === 0 ? (
                      <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                        No plugins match your filter. Try another category or repository.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredPlugins.map((plugin) => {
                          const pKey = plugin.internalName.toLowerCase();
                          const isInstalled = installedNames.has(pKey);
                          const isInstalling = installingKey === pKey;
                          const primaryType = (plugin.tvTypes ?? [])[0];
                          return (
                            <div
                              key={`${plugin.repoUrl}-${plugin.internalName}`}
                              className="liquid-glass-card flex items-center gap-3 rounded-2xl p-3"
                            >
                              <PluginAvatar plugin={plugin} />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <p className="truncate text-[13.5px] font-bold text-[var(--text-primary)]">
                                    {plugin.name}
                                  </p>
                                  {plugin.language && (
                                    <span className="shrink-0 rounded-md bg-[var(--bg-control)] px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-[var(--text-secondary)]">
                                      {plugin.language}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5">
                                  {primaryType && (
                                    <span className="shrink-0 text-[10px] font-semibold text-[var(--accent-brand)]">
                                      {primaryType}
                                    </span>
                                  )}
                                  {plugin.description && (
                                    <p className="truncate text-[11px] text-[var(--text-secondary)]">
                                      {primaryType ? '• ' : ''}
                                      {plugin.description}
                                    </p>
                                  )}
                                </div>
                              </div>

                              {isInstalled ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-400">
                                  <Check className="h-3.5 w-3.5" />
                                  Added
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={Boolean(installingKey)}
                                  onClick={() => void handleInstallPlugin(plugin)}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--bg-control-hover)] px-3.5 py-1.5 text-[11.5px] font-bold text-[var(--text-primary)] transition-transform active:scale-95 disabled:opacity-50"
                                >
                                  {isInstalling ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Download className="h-3.5 w-3.5" />
                                  )}
                                  {isInstalling ? '...' : 'Get'}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>

        {/* Sticky Bottom Action Bar */}
        <footer
          style={{
            paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 12px)',
          }}
          className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-sidebar)]/95 px-5 pt-3 sm:pb-4"
        >
          {step === 0 ? (
            <div />
          ) : (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(0, s - 1))}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-control)] px-4 py-2.5 text-xs font-bold text-[var(--text-primary)] active:scale-95"
            >
              <ChevronLeft className="h-4 w-4" />
              Back
            </button>
          )}

          {step < TOTAL_STEPS - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-brand)] px-6 py-2.5 text-xs font-extrabold text-[var(--accent-brand-fg,#14171C)] shadow-md transition-transform active:scale-95"
            >
              Continue
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={requiresInstall && !repoError}
              onClick={() => void finishSetup(true)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--accent-brand)] px-5 py-2.5 text-xs font-extrabold text-[var(--accent-brand-fg,#14171C)] shadow-md transition-all active:scale-95 disabled:opacity-40"
            >
              {requiresInstall && !repoError
                ? 'Install 1 plugin to continue'
                : 'Start Watching'}
              {!(requiresInstall && !repoError) && (
                <ChevronRight className="h-4 w-4" />
              )}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
