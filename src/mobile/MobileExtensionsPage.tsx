import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { ProxiedImage } from '../components/ProxiedImage';
import { useApp } from '../context/AppContext';
import type {
  InstalledPlugin,
  PluginSettingEntry,
  PluginSettings,
  RepoPreview,
  RepositoryConfig,
  SitePlugin,
  StremioAddon,
  SuggestedRepo,
} from '../types/cloudstream';
import { extractErrorMessage } from '../utils/format';
import { useChromeAutoHide } from '../utils/chromeScroll';

type ExtTab = 'installed' | 'browse' | 'repos' | 'stremio';

interface MobileExtensionsPageProps {
  onBack?: () => void;
}

export function MobileExtensionsPage({ onBack }: MobileExtensionsPageProps) {
  const {
    runtimeStatus,
    settings,
    updateSettings,
    activeProvider,
    setActiveProvider,
    pluginStatuses,
    refreshRuntimeAndProviders,
    triggerRefreshHome,
    pendingRepoPreviewUrl,
    setPendingRepoPreviewUrl,
    notify,
  } = useApp();
  const { onScroll: onChromeScroll } = useChromeAutoHide();

  const [tab, setTab] = useState<ExtTab>('installed');
  const [repos, setRepos] = useState<RepositoryConfig[]>([]);
  const [installed, setInstalled] = useState<InstalledPlugin[]>([]);
  const [repoPlugins, setRepoPlugins] = useState<SitePlugin[]>([]);
  const [suggestedRepos, setSuggestedRepos] = useState<SuggestedRepo[]>([]);
  const [stremioAddons, setStremioAddons] = useState<StremioAddon[]>([]);
  const [stremioInput, setStremioInput] = useState('');
  const [stremioBusy, setStremioBusy] = useState(false);
  const [syncingStarter, setSyncingStarter] = useState(false);
  const [updates, setUpdates] = useState<SitePlugin[]>([]);
  const [logs, setLogs] = useState<string[]>([]);

  const [loading, setLoading] = useState(true);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [langFilter, setLangFilter] = useState('All');
  const [repoInput, setRepoInput] = useState('');
  const [addingRepo, setAddingRepo] = useState(false);
  const [diagOpen, setDiagOpen] = useState(false);
  const [restarting, setRestarting] = useState(false);

  // Add Repo sheet
  const [addRepoOpen, setAddRepoOpen] = useState(false);

  // Plugin Settings sheet
  const [settingsPlugin, setSettingsPlugin] = useState<InstalledPlugin | null>(null);
  const [pluginSettings, setPluginSettings] = useState<PluginSettings | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [domainDraft, setDomainDraft] = useState<Record<string, string>>({});
  const [entriesDraft, setEntriesDraft] = useState<PluginSettingEntry[]>([]);

  // Deep-link repo preview sheet
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<RepoPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewAdding, setPreviewAdding] = useState(false);

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [repoList, instList] = await Promise.all([
        api.listRepos(),
        api.listInstalledPlugins(),
      ]);
      setRepos(repoList);
      setInstalled(instList);
      const settled = await Promise.allSettled(
        repoList.filter((r) => r.enabled).map((r) => api.fetchRepoPlugins(r.url)),
      );
      const combined: SitePlugin[] = [];
      for (const s of settled) {
        if (s.status === 'fulfilled') combined.push(...s.value);
      }
      setRepoPlugins(combined);
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [notify]);

  const loadExtras = useCallback(async () => {
    const [sug, logLines, addons] = await Promise.all([
      api.fetchSuggestedRepos().catch(() => [] as SuggestedRepo[]),
      api.getRuntimeLogs().catch(() => [] as string[]),
      api.listStremioAddons().catch(() => [] as StremioAddon[]),
    ]);
    setSuggestedRepos(sug);
    setLogs(logLines);
    setStremioAddons(addons);
  }, []);

  const handleAddStremio = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = stremioInput.trim();
    if (!raw) return;
    setStremioBusy(true);
    try {
      const added = await api.addStremioAddon(raw);
      setStremioInput('');
      notify(`Added Stremio add-on: ${added.name}`, 'success');
      await loadExtras();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setStremioBusy(false);
    }
  };

  const handleSyncStarter = async () => {
    setSyncingStarter(true);
    try {
      const summary = await api.syncStarterCatalog();
      const total =
        summary.reposAdded +
        summary.reposUpdated +
        summary.addonsAdded +
        summary.addonsUpdated;
      notify(
        total > 0
          ? `Synced ${total} starter source update${total === 1 ? '' : 's'} (${summary.source})`
          : `Starter catalog is up to date (${summary.source})`,
        'success',
      );
      await Promise.all([loadAll(), loadExtras()]);
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setSyncingStarter(false);
    }
  };

  useEffect(() => {
    void loadAll();
    void loadExtras();
  }, [loadAll, loadExtras]);

  const syncAfterChange = useCallback(async () => {
    await Promise.all([loadAll(true), refreshRuntimeAndProviders(), loadExtras()]);
    try {
      const updated = await api.listProviders();
      if (!activeProvider && updated[0]) {
        setActiveProvider(updated[0].name);
      }
    } catch {
      // ignore
    }
    triggerRefreshHome();
  }, [
    activeProvider,
    loadAll,
    loadExtras,
    refreshRuntimeAndProviders,
    setActiveProvider,
    triggerRefreshHome,
  ]);

  const openPreview = useCallback(async (url: string) => {
    const trimmed = url.trim();
    if (!trimmed) return;
    setPreviewUrl(trimmed);
    setPreviewData(null);
    setPreviewError(null);
    setPreviewLoading(true);
    try {
      const data = await api.previewRepo(trimmed);
      setPreviewData(data);
    } catch (err) {
      setPreviewError(extractErrorMessage(err));
    } finally {
      setPreviewLoading(false);
    }
  }, []);

  useEffect(() => {
    if (pendingRepoPreviewUrl) {
      const target = pendingRepoPreviewUrl;
      setPendingRepoPreviewUrl(null);
      void openPreview(target);
    }
  }, [openPreview, pendingRepoPreviewUrl, setPendingRepoPreviewUrl]);

  // Register Extensions sub-back handler so Back closes sheets before exiting Extensions.
  useEffect(() => {
    const win = window as unknown as {
      __csMobileSubBackMap?: Record<string, (() => boolean) | undefined>;
    };
    if (!win.__csMobileSubBackMap) win.__csMobileSubBackMap = {};
    win.__csMobileSubBackMap.extensions = () => {
      if (settingsPlugin) {
        setSettingsPlugin(null);
        return true;
      }
      if (previewUrl) {
        setPreviewUrl(null);
        return true;
      }
      if (addRepoOpen) {
        setAddRepoOpen(false);
        return true;
      }
      return false;
    };
    return () => {
      if (win.__csMobileSubBackMap) delete win.__csMobileSubBackMap.extensions;
    };
  }, [addRepoOpen, previewUrl, settingsPlugin]);

  const installedNames = useMemo(
    () => new Set(installed.map((p) => p.internalName)),
    [installed],
  );

  const languages = useMemo(() => {
    const set = new Set<string>(['All']);
    repoPlugins.forEach((p) => {
      if (p.language) set.add(p.language.toUpperCase());
    });
    return Array.from(set).sort();
  }, [repoPlugins]);

  const filteredInstalled = useMemo(() => {
    const q = search.trim().toLowerCase();
    return installed.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.internalName.toLowerCase().includes(q)
      );
    });
  }, [installed, search]);

  const filteredBrowse = useMemo(() => {
    const q = search.trim().toLowerCase();
    return repoPlugins.filter((p) => {
      if (
        langFilter !== 'All' &&
        (p.language || '').toUpperCase() !== langFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.internalName.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    });
  }, [langFilter, repoPlugins, search]);

  const statusByPlugin = useMemo(() => {
    const map = new Map<string, (typeof pluginStatuses)[number]>();
    for (const s of pluginStatuses) {
      map.set(s.internalName, s);
    }
    return map;
  }, [pluginStatuses]);

  const handleInstall = async (plugin: SitePlugin) => {
    setBusyId(plugin.internalName);
    try {
      const res = await api.installPlugin(plugin);
      setInstalled((prev) => {
        const filtered = prev.filter((p) => p.internalName !== res.internalName);
        return [res, ...filtered];
      });
      notify(`Installed ${plugin.name}`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      void syncAfterChange();
      setBusyId(null);
    }
  };

  const handleToggle = async (plugin: InstalledPlugin) => {
    setBusyId(plugin.internalName);
    setInstalled((prev) =>
      prev.map((p) =>
        p.internalName === plugin.internalName ? { ...p, enabled: !p.enabled } : p,
      ),
    );
    try {
      await api.togglePlugin(plugin.internalName, !plugin.enabled);
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      void syncAfterChange();
      setBusyId(null);
    }
  };

  const handleRetryPlugin = async (plugin: InstalledPlugin) => {
    setBusyId(plugin.internalName);
    try {
      await api.togglePlugin(plugin.internalName, true);
      notify(`${plugin.name} is now working`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      void syncAfterChange();
      setBusyId(null);
    }
  };

  const handleUninstall = async (plugin: InstalledPlugin) => {
    setBusyId(plugin.internalName);
    setInstalled((prev) => prev.filter((p) => p.internalName !== plugin.internalName));
    try {
      await api.uninstallPlugin(plugin.internalName);
      notify(`Uninstalled ${plugin.name}`, 'success');
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      void syncAfterChange();
      setBusyId(null);
    }
  };

  const handleAddRepo = async (rawUrl: string) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    setAddingRepo(true);
    try {
      const added = await api.addRepo(trimmed);
      notify(`Added ${added.name}`, 'success');
      setRepoInput('');
      setAddRepoOpen(false);
      setTab('browse');
      await loadAll();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setAddingRepo(false);
    }
  };

  const handleRemoveRepo = async (repo: RepositoryConfig) => {
    setBusyId(repo.id);
    try {
      await api.removeRepo(repo.id);
      notify(`Removed ${repo.name}`, 'success');
      await loadAll();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdates(true);
    try {
      const list = await api.checkPluginUpdates();
      setUpdates(list);
      notify(
        list.length > 0
          ? `${list.length} plugin update(s) available`
          : 'All plugins are up to date',
        list.length > 0 ? 'info' : 'success',
      );
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setCheckingUpdates(false);
    }
  };

  const openSettingsSheet = async (plugin: InstalledPlugin) => {
    setSettingsPlugin(plugin);
    setPluginSettings(null);
    setSettingsLoading(true);
    try {
      const data = await api.getPluginSettings(plugin.internalName);
      setPluginSettings(data);
      const domains: Record<string, string> = {};
      data.providers.forEach((p) => {
        domains[p.name] = p.mainUrl;
      });
      setDomainDraft(domains);
      setEntriesDraft(data.entries);
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
      setSettingsPlugin(null);
    } finally {
      setSettingsLoading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsPlugin) return;
    setSettingsSaving(true);
    try {
      const entriesRecord: Record<string, string> = {};
      entriesDraft.forEach((en) => {
        const k = en.key.trim();
        if (k) entriesRecord[k] = en.value;
      });
      await api.savePluginSettings(
        settingsPlugin.internalName,
        domainDraft,
        entriesRecord,
      );
      notify(`Saved settings for ${settingsPlugin.name}`, 'success');
      setSettingsPlugin(null);
      await syncAfterChange();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleRestartRuntime = async () => {
    setRestarting(true);
    try {
      await api.restartRuntime();
      notify('Runtime restarted', 'success');
      await syncAfterChange();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setRestarting(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-stage)] text-[var(--text-primary)]">
      {/* Native Top Bar */}
      <div
        style={{ paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)' }}
        className="flex shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-4 pb-3"
      >
        <div className="flex min-w-0 items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-primary)] active:bg-[var(--bg-control)]"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold tracking-tight text-[var(--text-primary)]">
              Extensions
            </h1>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={checkingUpdates}
            onClick={() => void handleCheckUpdates()}
            aria-label="Check updates"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:bg-[var(--bg-control-hover)] disabled:opacity-50"
          >
            {checkingUpdates ? (
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-brand)]" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setAddRepoOpen(true)}
            aria-label="Add repository"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--accent-brand)] text-[#14171C] active:scale-95"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Server Mode Active Banner */}
      {settings.contentMode === 'servers' && (
        <div className="mx-3.5 mt-3 flex items-center justify-between gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/10 px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="text-xs font-bold text-emerald-300">
              Server Mode Active — Zero Extensions Needed
            </p>
            <p className="text-[10.5px] text-[var(--text-secondary)]">
              Movies &amp; TV stream directly via web servers. Switch anytime to use .cs3 plugins.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              void updateSettings({ ...settings, contentMode: 'extensions' })
            }
            className="shrink-0 rounded-full bg-[var(--accent-brand)] px-3 py-1.5 text-[11px] font-bold text-[#14171C] active:scale-95"
          >
            Use Extensions
          </button>
        </div>
      )}

      {/* Segmented Control */}
      <div className="shrink-0 px-3.5 pt-3 pb-2">
        <div className="grid grid-cols-4 gap-1 rounded-2xl bg-[var(--bg-card)] p-1 ring-1 ring-[var(--border-hairline)]">
          {(
            [
              ['installed', `Installed`],
              ['browse', `Browse`],
              ['repos', `Repos`],
              ['stremio', `Stremio`],
            ] as Array<[ExtTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-xl py-2 text-[11px] font-bold transition-colors ${
                tab === id
                  ? 'bg-[var(--accent-brand)] text-[#14171C] shadow'
                  : 'text-[var(--text-secondary)] active:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Search bar for Installed & Browse */}
      {(tab === 'installed' || tab === 'browse') && (
        <div className="shrink-0 space-y-2 px-3.5 pb-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                tab === 'installed' ? 'Filter installed plugins...' : 'Search extensions...'
              }
              className="h-10 w-full rounded-full bg-[var(--bg-control)] pr-9 pl-10 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-[var(--text-muted)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {tab === 'browse' && languages.length > 2 && (
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
              {languages.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setLangFilter(lang)}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold ${
                    langFilter === lang
                      ? 'bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                      : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
                  }`}
                >
                  {lang}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Content */}
      <div onScroll={onChromeScroll} className="flex-1 overflow-y-auto px-3.5 pb-32">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-[var(--text-secondary)]">
            <Loader2 className="mb-2 h-7 w-7 animate-spin text-[var(--accent-brand)]" />
            <span className="text-xs">Loading extensions...</span>
          </div>
        ) : tab === 'installed' ? (
          <div className="space-y-2.5 pt-1">
            {updates.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  void (async () => {
                    for (const u of updates) await handleInstall(u);
                    setUpdates([]);
                  })();
                }}
                className="flex w-full items-center justify-between rounded-2xl bg-[var(--accent-brand-soft)] px-4 py-3 text-left ring-1 ring-[var(--accent-brand)]/40"
              >
                <div className="flex items-center gap-2.5">
                  <ArrowUpCircle className="h-5 w-5 text-[var(--accent-brand)]" />
                  <div>
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      {updates.length} update{updates.length === 1 ? '' : 's'} ready
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">Tap to update all</p>
                  </div>
                </div>
                <span className="rounded-full bg-[var(--accent-brand)] px-3 py-1 text-[11px] font-bold text-[#14171C]">
                  Update
                </span>
              </button>
            )}

            {filteredInstalled.length === 0 ? (
              <div className="rounded-2xl bg-[var(--bg-card)] px-6 py-12 text-center ring-1 ring-[var(--border-hairline)]">
                <p className="text-sm font-semibold text-[var(--text-primary)]">No plugins installed</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Browse community extensions to start streaming.
                </p>
                <button
                  type="button"
                  onClick={() => setTab('browse')}
                  className="mt-4 rounded-full bg-[var(--accent-brand)] px-5 py-2 text-xs font-bold text-[#14171C]"
                >
                  Browse Extensions
                </button>
              </div>
            ) : (
              filteredInstalled.map((p) => {
                const busy = busyId === p.internalName;
                return (
                  <div
                    key={p.internalName}
                    className="overflow-hidden rounded-2xl bg-[var(--bg-card)] ring-1 ring-[var(--border-hairline)]"
                  >
                    {/* Row 1: Icon + Name/Meta + Bounded Toggle Switch */}
                    <div className="flex items-center gap-3 p-3.5">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--bg-control)] text-sm font-bold text-[var(--accent-brand)]">
                        {p.iconUrl ? (
                          <ProxiedImage
                            src={p.iconUrl}
                            alt={p.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          p.name.charAt(0).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {p.name}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[var(--text-secondary)]">
                          {(() => {
                            const h = statusByPlugin.get(p.internalName);
                            const st = !p.enabled
                              ? 'disabled'
                              : h?.status || 'not_loaded';
                            if (st === 'working') {
                              return (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9.5px] font-bold text-emerald-400">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                  Working{h && h.providerCount > 1 ? ` · ${h.providerCount}` : ''}
                                </span>
                              );
                            }
                            if (st === 'extractor') {
                              return (
                                <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 text-[9.5px] font-bold text-sky-400">
                                  <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                                  Extractor
                                </span>
                              );
                            }
                            if (st === 'error') {
                              return (
                                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[9.5px] font-bold text-rose-400">
                                  <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                                  Error
                                </span>
                              );
                            }
                            if (st === 'disabled') {
                              return (
                                <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/20 px-2 py-0.5 text-[9.5px] font-bold text-slate-400">
                                  Disabled
                                </span>
                              );
                            }
                            return (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[9.5px] font-bold text-amber-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                                Loading
                              </span>
                            );
                          })()}
                          <span>v{p.version}</span>
                          {p.language && (
                            <span className="rounded bg-[var(--bg-control)] px-1.5 py-0.5 text-[10px] uppercase">
                              {p.language}
                            </span>
                          )}
                        </div>
                        {p.enabled && statusByPlugin.get(p.internalName)?.status === 'error' && (
                          <p className="mt-1 line-clamp-2 text-[10.5px] text-rose-300/90">
                            {extractErrorMessage(statusByPlugin.get(p.internalName)?.error)}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggle(p)}
                        aria-label={`Toggle ${p.name}`}
                        aria-pressed={p.enabled}
                        className={`inline-flex h-6 w-11 shrink-0 items-center overflow-hidden rounded-full p-0.5 transition-colors disabled:opacity-50 ${
                          p.enabled
                            ? 'bg-[var(--accent-brand)]'
                            : 'bg-[var(--bg-control-hover)]'
                        }`}
                      >
                        <span
                          className={`h-5 w-5 rounded-full shadow transition-transform ${
                            p.enabled
                              ? 'translate-x-5 bg-[#14171C]'
                              : 'translate-x-0 bg-white'
                          }`}
                        />
                      </button>
                    </div>
                    {/* Row 2: Clean action pills */}
                    <div className="flex items-center gap-2 border-t border-[var(--border-hairline)] px-3.5 py-2">
                      {p.enabled && statusByPlugin.get(p.internalName)?.status === 'error' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRetryPlugin(p)}
                          className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500/15 text-[11.5px] font-semibold text-amber-300 active:bg-amber-500/25 disabled:opacity-50"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          Retry
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void openSettingsSheet(p)}
                        className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--bg-control)] text-[11.5px] font-semibold text-[var(--text-primary)] active:bg-[var(--bg-control-hover)]"
                      >
                        <Settings2 className="h-3.5 w-3.5 text-[var(--accent-brand)]" />
                        Settings
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleUninstall(p)}
                        className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-500/12 text-[11.5px] font-semibold text-rose-400 active:bg-rose-500/20 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Uninstall
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : tab === 'browse' ? (
          <div className="space-y-2.5 pt-1">
            {filteredBrowse.length === 0 ? (
              <div className="rounded-2xl bg-[var(--bg-card)] px-6 py-12 text-center ring-1 ring-[var(--border-hairline)]">
                <p className="text-sm font-semibold text-[var(--text-primary)]">No extensions found</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Try another search or add a repository in Repos.
                </p>
              </div>
            ) : (
              filteredBrowse.slice(0, 120).map((p) => {
                const isInstalled = installedNames.has(p.internalName);
                const busy = busyId === p.internalName;
                return (
                  <div
                    key={`${p.url}-${p.internalName}`}
                    className="flex items-center gap-3 rounded-2xl bg-[var(--bg-card)] p-3 ring-1 ring-[var(--border-hairline)]"
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[var(--bg-control)] text-sm font-bold text-[var(--accent-brand)]">
                      {p.iconUrl ? (
                        <ProxiedImage
                          src={p.iconUrl}
                          alt={p.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        p.name.charAt(0).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {p.name}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-[var(--text-secondary)]">
                        {p.description || `v${p.version} • ${p.language || 'multi'}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy || isInstalled}
                      onClick={() => void handleInstall(p)}
                      className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3.5 text-xs font-semibold ${
                        isInstalled
                          ? 'bg-emerald-500/15 text-emerald-400'
                          : 'bg-[var(--accent-brand)] font-bold text-[#14171C] active:scale-95'
                      }`}
                    >
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isInstalled ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Added
                        </>
                      ) : (
                        <>
                          <Download className="h-3.5 w-3.5" />
                          Install
                        </>
                      )}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="space-y-4 pt-1">
            {/* Added Repos */}
            <section className="space-y-2">
              <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-brand)]">
                Active Repositories
              </p>
              {repos.length === 0 ? (
                <div className="rounded-2xl bg-[var(--bg-card)] p-5 text-center text-xs text-[var(--text-secondary)] ring-1 ring-[var(--border-hairline)]">
                  No repositories added yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {repos.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-card)] p-3.5 ring-1 ring-[var(--border-hairline)]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {r.name}
                        </p>
                        <p className="truncate text-[11px] text-[var(--text-muted)]">{r.url}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => void handleRemoveRepo(r)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-rose-500/12 text-rose-400 active:bg-rose-500/25"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Suggested Community Repos */}
            {suggestedRepos.length > 0 && (
              <section className="space-y-2">
                <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-[var(--accent-brand)]">
                  Suggested Repositories
                </p>
                <div className="space-y-2">
                  {suggestedRepos.slice(0, 12).map((s) => {
                    const already = repos.some(
                      (r) => r.url.toLowerCase() === s.url.toLowerCase(),
                    );
                    return (
                      <div
                        key={s.url}
                        className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-card)] p-3.5 ring-1 ring-[var(--border-hairline)]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                            {s.name}
                          </p>
                          <p className="line-clamp-1 text-[11px] text-[var(--text-secondary)]">
                            {s.description || s.url}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={already || addingRepo}
                          onClick={() => void handleAddRepo(s.url)}
                          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                            already
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : 'bg-[var(--accent-brand)] font-bold text-[#14171C]'
                          }`}
                        >
                          {already ? 'Added' : 'Add'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Collapsible ART Runtime Diagnostics */}
            <section className="overflow-hidden rounded-2xl bg-[var(--bg-card)] ring-1 ring-[var(--border-hairline)]">
              <button
                type="button"
                onClick={() => setDiagOpen((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left"
              >
                <div className="flex items-center gap-2.5">
                  <Cpu className="h-4 w-4 text-[var(--accent-brand)]" />
                  <div>
                    <p className="text-xs font-bold text-[var(--text-primary)]">Extension Runtime</p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {runtimeStatus?.running ? 'Online' : 'Offline'} •{' '}
                      {runtimeStatus?.loadedPlugins ?? 0} loaded •{' '}
                      {runtimeStatus?.providerCount ?? 0} providers
                    </p>
                  </div>
                </div>
                {diagOpen ? (
                  <ChevronUp className="h-4 w-4 text-[var(--text-muted)]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
                )}
              </button>
              {diagOpen && (
                <div className="space-y-3 border-t border-[var(--border-hairline)] px-4 py-3">
                  <button
                    type="button"
                    disabled={restarting}
                    onClick={() => void handleRestartRuntime()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--bg-control)] py-2 text-xs font-semibold text-[var(--text-primary)] active:bg-[var(--bg-control-hover)]"
                  >
                    {restarting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Restart Runtime
                  </button>
                  {logs.length > 0 && (
                    <pre className="max-h-36 overflow-auto rounded-xl bg-[var(--bg-stage)] p-2.5 font-mono text-[10px] leading-relaxed text-[var(--text-secondary)]">
                      {logs.slice(-20).join('\n')}
                    </pre>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {/* Stremio HTTP Add-ons Tab */}
        {tab === 'stremio' && (
          <div className="space-y-4 pb-32">
            <form
              onSubmit={(e) => void handleAddStremio(e)}
              className="rounded-2xl bg-[var(--bg-card)] p-3.5 ring-1 ring-[var(--border-hairline)]"
            >
              <p className="text-xs font-bold text-[var(--text-primary)]">
                Add Stremio HTTP Add-on
              </p>
              <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Paste a `stremio://` or `https://.../manifest.json` URL. Catalogs, search, metadata, subtitles, and HTTP/HLS/Debrid streams (e.g. Cinemeta, WebStreamr, Nuvio, MediaFusion HTTP, Debrid-configured Torrentio) work natively. Raw P2P torrent-only addons require a Debrid URL.
              </p>
              <div className="mt-2.5 flex gap-2">
                <input
                  type="text"
                  value={stremioInput}
                  onChange={(e) => setStremioInput(e.target.value)}
                  placeholder="https://.../manifest.json"
                  className="h-10 min-w-0 flex-1 rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
                />
                <button
                  type="submit"
                  disabled={stremioBusy || !stremioInput.trim()}
                  className="shrink-0 rounded-xl bg-[var(--accent-brand)] px-4 text-xs font-bold text-[#14171C] disabled:opacity-50"
                >
                  {stremioBusy ? 'Adding...' : 'Add'}
                </button>
              </div>
            </form>

            <button
              type="button"
              disabled={syncingStarter}
              onClick={() => void handleSyncStarter()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--bg-card)] py-3 text-xs font-bold text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)] active:bg-[var(--bg-control)] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[var(--accent-brand)] ${syncingStarter ? 'animate-spin' : ''}`} />
              Sync Starter Catalog
            </button>

            <div className="space-y-2">
              {stremioAddons.length === 0 ? (
                <p className="py-12 text-center text-xs text-[var(--text-muted)]">
                  No Stremio add-ons installed yet. Tap Sync Starter Catalog or paste a manifest URL above.
                </p>
              ) : (
                stremioAddons.map((addon) => (
                  <div
                    key={addon.id}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--bg-card)] p-3.5 ring-1 ring-[var(--border-hairline)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {addon.name}
                        </p>
                        {addon.isOfficial && (
                          <span className="rounded-full bg-[var(--accent-brand-soft)] px-2 py-0.5 text-[9.5px] font-bold text-[var(--accent-brand)]">
                            Starter
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-[11px] text-[var(--text-secondary)]">
                        {addon.description || addon.manifestUrl}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void api
                            .toggleStremioAddon(addon.id, !addon.enabled)
                            .then(() => loadExtras())
                        }
                        className={`rounded-full px-3 py-1.5 text-[11px] font-bold ${
                          addon.enabled
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-[var(--bg-control)] text-[var(--text-muted)]'
                        }`}
                      >
                        {addon.enabled ? 'On' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void api
                            .removeStremioAddon(addon.id)
                            .then(() => loadExtras())
                        }
                        aria-label={`Remove ${addon.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/12 text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Add Repo Dialog (positioned above soft keyboard) */}
      {addRepoOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-[14vh]"
          onClick={() => setAddRepoOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAddRepo(repoInput);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[var(--bg-elevated)] px-4 pt-4 pb-5 text-[var(--text-primary)] shadow-2xl ring-1 ring-white/10"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">Add Repository</h3>
              <button
                type="button"
                onClick={() => setAddRepoOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              value={repoInput}
              onChange={(e) => setRepoInput(e.target.value)}
              placeholder="https://... or cloudstreamrepo://..."
              autoFocus
              className="mb-4 h-12 w-full rounded-2xl bg-[var(--bg-control)] px-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
            />
            <button
              type="submit"
              disabled={addingRepo || !repoInput.trim()}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-brand)] text-sm font-bold text-[#14171C] disabled:opacity-50"
            >
              {addingRepo && <Loader2 className="h-4 w-4 animate-spin" />}
              Add Repository
            </button>
          </form>
        </div>
      )}

      {/* Plugin Settings Sheet */}
      {settingsPlugin && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/70"
          onClick={() => setSettingsPlugin(null)}
        >
          <form
            onSubmit={handleSaveSettings}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] w-full overflow-y-auto rounded-t-3xl bg-[var(--bg-elevated)] px-4 pt-4 pb-8 text-[var(--text-primary)]"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="truncate text-base font-bold">
                {settingsPlugin.name} Settings
              </h3>
              <button
                type="button"
                onClick={() => setSettingsPlugin(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {settingsLoading ? (
              <div className="flex justify-center py-10">
                <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-brand)]" />
              </div>
            ) : (
              <div className="space-y-4">
                {pluginSettings?.providers.map((prov) => (
                  <div key={prov.name} className="space-y-1">
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      {prov.name} Domain URL
                    </label>
                    <input
                      type="text"
                      value={domainDraft[prov.name] ?? prov.mainUrl}
                      onChange={(e) =>
                        setDomainDraft((d) => ({ ...d, [prov.name]: e.target.value }))
                      }
                      className="h-10 w-full rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
                    />
                  </div>
                ))}
                {entriesDraft.map((en, idx) => (
                  <div key={`${en.key}-${idx}`} className="space-y-1">
                    <label className="text-xs font-semibold text-[var(--text-secondary)]">
                      {en.key}
                    </label>
                    <input
                      type="text"
                      value={en.value}
                      onChange={(e) =>
                        setEntriesDraft((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, value: e.target.value } : item,
                          ),
                        )
                      }
                      className="h-10 w-full rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
                    />
                  </div>
                ))}
                <button
                  type="submit"
                  disabled={settingsSaving}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-brand)] text-sm font-bold text-[#14171C]"
                >
                  {settingsSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Save Settings
                </button>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Deep-Link Repo Preview Sheet */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/75"
          onClick={() => setPreviewUrl(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] w-full overflow-y-auto rounded-t-3xl bg-[var(--bg-elevated)] px-4 pt-4 pb-8 text-[var(--text-primary)]"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">Repository Preview</h3>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {previewLoading ? (
              <div className="flex justify-center py-10">
                <Loader2 className="h-6 w-6 animate-spin text-[var(--accent-brand)]" />
              </div>
            ) : previewError ? (
              <p className="py-6 text-center text-xs text-rose-400">{previewError}</p>
            ) : previewData ? (
              <div className="space-y-4">
                <div>
                  <p className="text-lg font-bold text-[var(--text-primary)]">{previewData.repo.name}</p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {previewData.repo.description || previewData.repo.url}
                  </p>
                  <p className="mt-2 text-xs font-semibold text-[var(--accent-brand)]">
                    {previewData.plugins.length} extensions available
                  </p>
                </div>
                <button
                  type="button"
                  disabled={previewAdding || previewData.alreadyInstalled}
                  onClick={async () => {
                    setPreviewAdding(true);
                    try {
                      await api.addRepo(previewData.repo.url);
                      notify(`Added ${previewData.repo.name}`, 'success');
                      setPreviewUrl(null);
                      setTab('browse');
                      await loadAll();
                    } catch (err) {
                      notify(extractErrorMessage(err), 'error');
                    } finally {
                      setPreviewAdding(false);
                    }
                  }}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--accent-brand)] text-sm font-bold text-[#14171C] disabled:opacity-60"
                >
                  {previewAdding && <Loader2 className="h-4 w-4 animate-spin" />}
                  {previewData.alreadyInstalled ? 'Already Added' : 'Add Repository'}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
