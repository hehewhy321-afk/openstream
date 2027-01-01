import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Globe,
  Plus,
  Puzzle,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { AppSettings, ContentMode, CustomEmbedServer } from '../types/cloudstream';
import {
  getEffectiveEmbedServers,
  getServerSuccessRate,
  readServerTelemetry,
  resetServerTelemetry,
  SERVER_AUDIO_LANGS,
  type ServerTelemetryRecord,
} from '../utils/serverMode';

interface ServerModeSettingsSectionProps {
  settings: AppSettings;
  onPatch: (partial: Partial<AppSettings>) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function ServerModeSettingsSection({
  settings,
  onPatch,
  onNotify,
}: ServerModeSettingsSectionProps) {
  const [telemetry, setTelemetry] = useState<Record<string, ServerTelemetryRecord>>(
    () => readServerTelemetry(),
  );
  const [addOpen, setAddOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [movieTplDraft, setMovieTplDraft] = useState('');
  const [tvTplDraft, setTvTplDraft] = useState('');
  const [qualityDraft, setQualityDraft] = useState('1080p');
  const [audioDraft, setAudioDraft] = useState('');
  const [febboxDraft, setFebboxDraft] = useState(settings.serverModeFebboxCookie || '');
  const [torboxDraft, setTorboxDraft] = useState(settings.serverModeTorboxKey || '');

  const servers = getEffectiveEmbedServers(settings.serverModeCustomServers);
  const isServerMode = settings.contentMode === 'servers';

  const setMode = (mode: ContentMode) => {
    onPatch({ contentMode: mode });
    onNotify(
      mode === 'servers'
        ? 'Switched to Server Mode (zero extensions required)'
        : 'Switched to Extension Mode (.cs3 & Stremio)',
      'success',
    );
  };

  const persistServers = (next: CustomEmbedServer[]) => {
    onPatch({ serverModeCustomServers: next });
  };

  const toggleServer = (id: string) => {
    const next = servers.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s));
    persistServers(next);
  };

  const moveServer = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= servers.length) return;
    const copy = [...servers];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    persistServers(copy);
  };

  const removeCustomServer = (id: string) => {
    persistServers(servers.filter((s) => s.id !== id));
    onNotify('Removed custom server', 'info');
  };

  const handleAddServer = (e: React.FormEvent) => {
    e.preventDefault();
    const nm = nameDraft.trim();
    const mTpl = movieTplDraft.trim();
    const tTpl = tvTplDraft.trim();
    if (!nm || !mTpl) {
      onNotify('Server name and movie URL template are required', 'error');
      return;
    }
    const created: CustomEmbedServer = {
      id: `custom-${Date.now()}`,
      name: nm,
      movieUrlTemplate: mTpl,
      tvUrlTemplate: tTpl || mTpl,
      enabled: true,
      qualityTag: qualityDraft.trim() || null,
      audioTag: audioDraft.trim() || null,
      protocol: 'generic',
    };
    persistServers([...servers, created]);
    setNameDraft('');
    setMovieTplDraft('');
    setTvTplDraft('');
    setAudioDraft('');
    setAddOpen(false);
    onNotify(`Added server "${nm}"`, 'success');
  };

  const handleResetTelemetry = () => {
    resetServerTelemetry();
    setTelemetry({});
    onNotify('Cleared server speed & health stats', 'info');
  };

  return (
    <section className="space-y-2.5">
      <p className="px-1.5 text-[11.5px] font-bold uppercase tracking-wider text-[var(--accent-brand)]">
        Content Mode &amp; Playback Servers
      </p>
      <div className="liquid-glass-card divide-y divide-[var(--border-hairline)] overflow-hidden rounded-[26px]">
        {/* Dual App Mode Switcher */}
        <div className="space-y-2.5 px-4 py-3.5">
          <div>
            <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              App Content Mode
            </p>
            <p className="text-[11.5px] text-[var(--text-secondary)]">
              Watch instantly via web servers or use CloudStream .cs3 &amp; Stremio add-ons
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('servers')}
              className={`flex flex-col items-start gap-1 rounded-2xl p-3 text-left ring-1 transition-all ${
                isServerMode
                  ? 'bg-[var(--accent-brand)] text-[#14171C] ring-[var(--accent-brand)]'
                  : 'bg-[var(--bg-control)] text-[var(--text-primary)] ring-[var(--border-hairline)]'
              }`}
            >
              <Globe className="h-4 w-4" />
              <span className="text-[12.5px] font-black leading-tight">Server Mode</span>
              <span
                className={`text-[10px] leading-tight ${
                  isServerMode ? 'text-[#14171C]/75' : 'text-[var(--text-muted)]'
                }`}
              >
                Zero extensions needed
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMode('extensions')}
              className={`flex flex-col items-start gap-1 rounded-2xl p-3 text-left ring-1 transition-all ${
                !isServerMode
                  ? 'bg-[var(--accent-brand)] text-[#14171C] ring-[var(--accent-brand)]'
                  : 'bg-[var(--bg-control)] text-[var(--text-primary)] ring-[var(--border-hairline)]'
              }`}
            >
              <Puzzle className="h-4 w-4" />
              <span className="text-[12.5px] font-black leading-tight">Extension Mode</span>
              <span
                className={`text-[10px] leading-tight ${
                  !isServerMode ? 'text-[#14171C]/75' : 'text-[var(--text-muted)]'
                }`}
              >
                .cs3 plugins &amp; Stremio
              </span>
            </button>
          </div>
        </div>

        {/* Auto-Pick Fastest Server */}
        <button
          type="button"
          onClick={() =>
            onPatch({ serverModeAutoPick: !(settings.serverModeAutoPick ?? true) })
          }
          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left active:bg-[var(--bg-control)]"
        >
          <div>
            <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
              Auto-Pick Fastest Server
            </p>
            <p className="text-[11.5px] text-[var(--text-secondary)]">
              Automatically rank reliable, low-latency servers first
            </p>
          </div>
          <span
            className={`inline-flex h-6.5 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
              (settings.serverModeAutoPick ?? true)
                ? 'bg-[var(--accent-brand)]'
                : 'bg-[var(--bg-control)]'
            }`}
          >
            <span
              className={`h-5.5 w-5.5 rounded-full bg-white shadow transition-transform ${
                (settings.serverModeAutoPick ?? true) ? 'translate-x-4.5' : 'translate-x-0'
              }`}
            />
          </span>
        </button>

        {/* Playback Servers & Live Telemetry */}
        <div className="space-y-2.5 px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                Playback Servers
              </p>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Priority order &amp; live health stats for Server Mode
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleResetTelemetry}
                aria-label="Reset telemetry"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-secondary)] active:scale-92"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-brand-soft)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--accent-brand)] active:scale-95"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            {servers.map((srv, idx) => {
              const rec = telemetry[srv.id];
              const rate = getServerSuccessRate(rec);
              const isCustom = !srv.id.startsWith('vidarium-');
              return (
                <div
                  key={srv.id}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg-control)]/60 px-3 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => toggleServer(srv.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          !srv.enabled
                            ? 'bg-[var(--text-muted)]/40'
                            : rate != null && rate < 50
                              ? 'bg-amber-400'
                              : 'bg-emerald-400'
                        }`}
                      />
                      <span
                        className={`truncate text-[12.5px] font-bold ${
                          srv.enabled
                            ? 'text-[var(--text-primary)]'
                            : 'text-[var(--text-muted)] line-through'
                        }`}
                      >
                        {srv.name}
                      </span>
                    </div>
                    <p className="mt-0.5 pl-3.5 text-[10.5px] text-[var(--text-secondary)]">
                      {srv.protocol === 'vidarium' ? 'Vidarium API' : 'Custom template'}
                      {srv.qualityTag ? ` · ${srv.qualityTag}` : ''}
                      {rate != null ? ` · ${rate}% ok` : ''}
                      {rec && rec.avgLatencyMs > 0
                        ? ` · ${(rec.avgLatencyMs / 1000).toFixed(1)}s`
                        : ''}
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveServer(idx, -1)}
                      aria-label="Move up"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--bg-card)] text-[var(--text-secondary)] disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === servers.length - 1}
                      onClick={() => moveServer(idx, 1)}
                      aria-label="Move down"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--bg-card)] text-[var(--text-secondary)] disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() => removeCustomServer(srv.id)}
                        aria-label="Delete server"
                        className="flex h-7 w-7 items-center justify-center rounded-full text-rose-400 active:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Preferred Server Audio Language */}
        <div className="space-y-2 px-4 py-3.5">
          <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
            Server Audio Language
          </p>
          <div className="flex flex-wrap gap-1.5">
            {SERVER_AUDIO_LANGS.slice(0, 8).map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => onPatch({ serverModePreferredLang: l.id })}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                  (settings.serverModePreferredLang || 'original') === l.id
                    ? 'bg-[var(--accent-brand)] font-bold text-[#14171C]'
                    : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        {/* Quick Server Mode Player Toggles */}
        <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)]">
          {(
            [
              ['serverModeAutoNext', 'Auto-Next Episode', 'Advance automatically when an episode ends'],
              ['serverModeAutoSkipIntro', 'Auto-Skip Intros & Recaps', 'Skip opening segments on supported servers'],
              ['serverModeShowReplays', 'Most Replayed Heatmap', 'Show seek-bar replay graph where available'],
            ] as const
          ).map(([key, title, sub]) => {
            const on =
              key === 'serverModeAutoNext'
                ? settings.serverModeAutoNext ?? true
                : Boolean(settings[key]);
            return (
              <button
                key={key}
                type="button"
                onClick={() => onPatch({ [key]: !on })}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left active:bg-[var(--bg-control)]"
              >
                <div>
                  <p className="text-[13px] font-semibold text-[var(--text-primary)]">{title}</p>
                  <p className="text-[11px] text-[var(--text-secondary)]">{sub}</p>
                </div>
                <span
                  className={`inline-flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                    on ? 'bg-[var(--accent-brand)]' : 'bg-[var(--bg-control)]'
                  }`}
                >
                  <span
                    className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      on ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            );
          })}
        </div>

        {/* Optional Debrid / FebBox Keys */}
        <div className="px-4 py-3">
          <button
            type="button"
            onClick={() => setAdvancedOpen((v) => !v)}
            className="flex w-full items-center justify-between text-left text-[12.5px] font-semibold text-[var(--text-secondary)]"
          >
            <span>Optional FebBox / TorBox Keys (Vidarium)</span>
            <span className="text-[11px] text-[var(--accent-brand)]">
              {advancedOpen ? 'Hide' : 'Configure'}
            </span>
          </button>
          {advancedOpen && (
            <div className="mt-3 space-y-2.5">
              <div className="space-y-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  FebBox UI Cookie
                </label>
                <input
                  type="password"
                  value={febboxDraft}
                  onChange={(e) => setFebboxDraft(e.target.value)}
                  placeholder="Optional personal FebBox ui cookie"
                  className="h-9.5 w-full rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  TorBox API Key
                </label>
                <input
                  type="password"
                  value={torboxDraft}
                  onChange={(e) => setTorboxDraft(e.target.value)}
                  placeholder="Optional personal TorBox API key"
                  className="h-9.5 w-full rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  onPatch({
                    serverModeFebboxCookie: febboxDraft.trim() || null,
                    serverModeTorboxKey: torboxDraft.trim() || null,
                  });
                  onNotify('Saved optional server keys', 'success');
                }}
                className="rounded-full bg-[var(--accent-brand)] px-4 py-1.5 text-xs font-bold text-[#14171C]"
              >
                Save keys
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Add Custom Embed Server Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setAddOpen(false)}
        >
          <form
            onSubmit={handleAddServer}
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 16px)' }}
            className="liquid-glass-sheet w-full max-w-md space-y-3 rounded-t-3xl p-5 text-[var(--text-primary)] sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Add Custom Embed Server</h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-full p-1 text-[var(--text-secondary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Placeholders: <code>{'{id}'}</code>, <code>{'{imdb}'}</code>,{' '}
              <code>{'{season}'}</code>, <code>{'{episode}'}</code>
            </p>
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Server Name (e.g. Backup Embed)"
              className="h-10 w-full rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <input
              type="url"
              value={movieTplDraft}
              onChange={(e) => setMovieTplDraft(e.target.value)}
              placeholder="Movie URL: https://example.com/embed/movie/{id}"
              className="h-10 w-full rounded-xl bg-[var(--bg-control)] px-3 font-mono text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <input
              type="url"
              value={tvTplDraft}
              onChange={(e) => setTvTplDraft(e.target.value)}
              placeholder="TV URL: https://example.com/embed/tv/{id}/{season}/{episode}"
              className="h-10 w-full rounded-xl bg-[var(--bg-control)] px-3 font-mono text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={qualityDraft}
                onChange={(e) => setQualityDraft(e.target.value)}
                placeholder="Quality chip (e.g. 4K)"
                className="h-10 w-full rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={audioDraft}
                onChange={(e) => setAudioDraft(e.target.value)}
                placeholder="Audio chip (e.g. Multi)"
                className="h-10 w-full rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-full bg-[var(--accent-brand)] py-2.5 text-sm font-bold text-[#14171C]"
            >
              Save Server
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
