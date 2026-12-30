import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellRing,
  Calendar,
  EyeOff,
  Loader2,
  RefreshCw,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import * as api from '../api/tauri';
import { ProxiedImage } from './ProxiedImage';
import { useApp } from '../context/AppContext';
import type { AiringCalendarItem } from '../types/cloudstream';
import { extractErrorMessage } from '../utils/format';
import {
  formatRelativeAirDate,
  groupAiringCalendarItems,
} from '../utils/syncAndCalendar';

type CalendarFilter = 'all' | 'today' | 'week' | 'reminders';
type ReminderMode = 'air_date' | 'day_before' | 'custom';

interface StoredReminderConfig {
  mode: ReminderMode;
  customDate?: string | null;
}

const REMINDERS_STORAGE_KEY = 'cs_airing_reminders_v2';
const HIDDEN_STORAGE_KEY = 'cs_airing_hidden_v1';

function readStoredReminders(): Record<string, StoredReminderConfig> {
  try {
    const raw = localStorage.getItem(REMINDERS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, StoredReminderConfig>;
      }
    }
  } catch {
    // ignore
  }
  return {};
}

function writeStoredReminders(map: Record<string, StoredReminderConfig>) {
  try {
    localStorage.setItem(REMINDERS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function readHiddenShows(): Set<string> {
  try {
    const raw = localStorage.getItem(HIDDEN_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    return Array.isArray(arr)
      ? new Set(arr.filter((v): v is string => typeof v === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

function writeHiddenShows(set: Set<string>) {
  try {
    localStorage.setItem(HIDDEN_STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore
  }
}

function itemKey(item: AiringCalendarItem): string {
  return `${item.apiName}::${item.mediaUrl}`;
}

export function AiringCalendarModal() {
  const {
    upcomingOpen,
    setUpcomingOpen,
    openMediaDetails,
    refreshAiringBadge,
    notify,
  } = useApp();
  const [items, setItems] = useState<AiringCalendarItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<CalendarFilter>('all');
  const [reminders, setReminders] = useState<Record<string, StoredReminderConfig>>(() =>
    readStoredReminders(),
  );
  const [hiddenShows, setHiddenShows] = useState<Set<string>>(() => readHiddenShows());
  const [reminderTarget, setReminderTarget] = useState<AiringCalendarItem | null>(null);
  const [customDateDraft, setCustomDateDraft] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getAiringCalendar();
      setItems(data);
      void refreshAiringBadge();
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [notify, refreshAiringBadge]);

  useEffect(() => {
    if (upcomingOpen) {
      setReminders(readStoredReminders());
      setHiddenShows(readHiddenShows());
      void load();
    }
  }, [load, upcomingOpen]);

  const saveReminderConfig = (item: AiringCalendarItem, config: StoredReminderConfig | null) => {
    const key = itemKey(item);
    setReminders((prev) => {
      const next = { ...prev };
      if (config) {
        next[key] = config;
        notify(
          config.mode === 'custom' && config.customDate
            ? `Reminder set for ${config.customDate}`
            : config.mode === 'day_before'
              ? `Reminder set 1 day before air date`
              : `Reminder set for ${item.title}`,
          'success',
        );
      } else {
        delete next[key];
        notify('Reminder removed', 'info');
      }
      writeStoredReminders(next);
      return next;
    });
    setReminderTarget(null);
  };

  const hideShowFromCalendar = (item: AiringCalendarItem) => {
    const key = itemKey(item);
    setHiddenShows((prev) => {
      const next = new Set(prev);
      next.add(key);
      writeHiddenShows(next);
      return next;
    });
    notify(`Removed "${item.title}" from Airing Calendar`, 'info');
  };

  const restoreHiddenShows = () => {
    const empty = new Set<string>();
    setHiddenShows(empty);
    writeHiddenShows(empty);
    notify('Restored hidden shows', 'success');
  };

  const visibleItems = useMemo(
    () => items.filter((it) => !hiddenShows.has(itemKey(it))),
    [hiddenShows, items],
  );

  const filteredItems = useMemo(() => {
    if (filter === 'today') {
      return visibleItems.filter(
        (it) => it.isNewRecent || (it.daysUntil != null && it.daysUntil <= 0),
      );
    }
    if (filter === 'week') {
      return visibleItems.filter(
        (it) => it.isNewRecent || (it.daysUntil != null && it.daysUntil <= 7),
      );
    }
    if (filter === 'reminders') {
      return visibleItems.filter((it) => Boolean(reminders[itemKey(it)]));
    }
    return visibleItems;
  }, [filter, reminders, visibleItems]);

  const groups = useMemo(
    () => groupAiringCalendarItems(filteredItems),
    [filteredItems],
  );

  const newTodayCount = useMemo(
    () =>
      visibleItems.filter(
        (it) => it.isNewRecent || (it.daysUntil != null && it.daysUntil <= 0),
      ).length,
    [visibleItems],
  );

  const reminderCount = Object.keys(reminders).length;

  if (!upcomingOpen) return null;

  return (
    <div
      style={{
        paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)',
        paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 20px)',
      }}
      className="cs-page-push-in fixed inset-0 z-[75] flex flex-col overflow-hidden bg-[var(--bg-stage)] text-[var(--text-primary)]"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 pb-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setUpcomingOpen(false)}
            aria-label="Back"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-92"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="font-display truncate text-[22px] font-black tracking-tight">
              Airing Calendar
            </h1>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">
              Upcoming &amp; new episodes · No account required
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {hiddenShows.size > 0 && (
            <button
              type="button"
              onClick={restoreHiddenShows}
              className="inline-flex h-9 items-center gap-1 rounded-full bg-[var(--bg-control)] px-3 text-[11px] font-semibold text-[var(--text-secondary)] active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {hiddenShows.size}
            </button>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void load()}
            aria-label="Refresh schedule"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-92 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="no-scrollbar flex shrink-0 items-center gap-2 overflow-x-auto px-4 pb-3">
        {(
          [
            ['all', `All Upcoming${visibleItems.length > 0 ? ` (${visibleItems.length})` : ''}`],
            ['today', `New / Today${newTodayCount > 0 ? ` (${newTodayCount})` : ''}`],
            ['week', 'This Week'],
            ['reminders', `Reminders${reminderCount > 0 ? ` (${reminderCount})` : ''}`],
          ] as Array<[CalendarFilter, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
              filter === id
                ? 'bg-[var(--accent-brand)] font-bold text-[#14171C]'
                : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-[var(--text-secondary)]">
            <Loader2 className="mb-2 h-7 w-7 animate-spin text-[var(--accent-brand)]" />
            <span className="text-xs">Checking TVMaze &amp; AniList schedules…</span>
          </div>
        ) : groups.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <Calendar className="mb-3 h-10 w-10 text-[var(--text-muted)]" />
            <p className="text-sm font-bold text-[var(--text-primary)]">
              {filter === 'reminders'
                ? 'No reminders yet'
                : filter === 'all'
                  ? 'No ongoing shows tracked yet'
                  : 'Nothing airing in this filter'}
            </p>
            <p className="mt-1 max-w-[260px] text-xs text-[var(--text-secondary)]">
              {filter === 'reminders'
                ? 'Tap the bell icon next to any show to pick a reminder date.'
                : 'Save or watch any TV series or anime to see upcoming episode air dates automatically.'}
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {groups.map((group) => (
              <section key={group.id}>
                <div className="mb-2 flex items-center gap-2 px-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-brand)]">
                    {group.title}
                  </p>
                  {group.id === 'today' && (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[9.5px] font-extrabold tracking-wide text-emerald-400">
                      NEW
                    </span>
                  )}
                </div>
                <div className="space-y-2">
                  {group.items.map((item) => {
                    const rem = reminders[itemKey(item)];
                    const epLine = [
                      item.season != null ? `S${item.season}` : null,
                      item.episode != null ? `E${item.episode}` : null,
                      item.nextEpisodeName || null,
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    const relLabel = formatRelativeAirDate(item);
                    return (
                      <div
                        key={itemKey(item)}
                        className="flex items-center gap-2.5 rounded-2xl bg-[var(--bg-card)] p-2.5 ring-1 ring-[var(--border-hairline)]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setUpcomingOpen(false);
                            openMediaDetails(item.apiName, item.mediaUrl);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <div className="relative h-16 w-12 shrink-0 overflow-hidden rounded-xl bg-[var(--bg-control)]">
                            <ProxiedImage
                              src={item.posterUrl}
                              alt={item.title}
                              className="h-full w-full object-cover"
                            />
                            {item.isNewRecent && (
                              <span className="absolute top-1 left-1 rounded bg-emerald-500 px-1 py-0.2 text-[8px] font-black text-white shadow">
                                NEW
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13.5px] font-bold text-[var(--text-primary)]">
                              {item.title}
                            </p>
                            <p className="mt-0.5 truncate text-[11.5px] text-[var(--text-secondary)]">
                              {epLine || item.status || 'Episode date TBA'}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                              <span
                                className={`font-bold ${
                                  item.isNewRecent
                                    ? 'text-emerald-400'
                                    : 'text-[var(--accent-brand)]'
                                }`}
                              >
                                {relLabel}
                              </span>
                              {rem?.customDate && (
                                <span className="rounded bg-[var(--accent-brand-soft)] px-1.5 py-0.5 text-[9.5px] font-bold text-[var(--accent-brand)]">
                                  🔔 {rem.customDate}
                                </span>
                              )}
                              {item.network && (
                                <span className="rounded bg-[var(--bg-control)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                                  {item.network}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setCustomDateDraft(rem?.customDate || item.airDate || '');
                              setReminderTarget(item);
                            }}
                            aria-label="Reminder options"
                            className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors active:scale-92 ${
                              rem
                                ? 'bg-[var(--accent-brand)] text-[#14171C]'
                                : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {rem ? (
                              <BellRing className="h-3.5 w-3.5" />
                            ) : (
                              <Bell className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => hideShowFromCalendar(item)}
                            aria-label={`Remove ${item.title} from calendar`}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-muted)] active:bg-rose-500/15 active:text-rose-400"
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {/* Reminder Options Sheet */}
      {reminderTarget && (
        <div
          className="fixed inset-0 z-[85] flex items-end justify-center bg-black/70 backdrop-blur-[2px]"
          onClick={() => setReminderTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 16px)' }}
            className="cs-sheet-up w-full max-w-[460px] rounded-t-[28px] bg-[var(--bg-sidebar)] px-4 pt-3 text-[var(--text-primary)] shadow-2xl ring-1 ring-white/10"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="mb-3 flex items-center justify-between">
              <div className="min-w-0">
                <h3 className="truncate text-[15px] font-extrabold">{reminderTarget.title}</h3>
                <p className="text-[11px] text-[var(--text-secondary)]">Choose reminder timing</p>
              </div>
              <button
                type="button"
                onClick={() => setReminderTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-control)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() =>
                  saveReminderConfig(reminderTarget, { mode: 'air_date', customDate: null })
                }
                className="flex w-full items-center justify-between rounded-2xl bg-[var(--bg-card)] px-4 py-3 text-left text-xs font-semibold active:scale-[0.985]"
              >
                <span>On air date</span>
                <span className="text-[var(--text-muted)]">{reminderTarget.airDate || 'When announced'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  saveReminderConfig(reminderTarget, { mode: 'day_before', customDate: null })
                }
                className="flex w-full items-center justify-between rounded-2xl bg-[var(--bg-card)] px-4 py-3 text-left text-xs font-semibold active:scale-[0.985]"
              >
                <span>1 day before air date</span>
                <span className="text-[var(--text-muted)]">Early heads-up</span>
              </button>
              <div className="space-y-2 rounded-2xl bg-[var(--bg-card)] p-3">
                <p className="text-xs font-semibold">Custom reminder date</p>
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={customDateDraft}
                    onChange={(e) => setCustomDateDraft(e.target.value)}
                    className="h-10 min-w-0 flex-1 rounded-xl bg-[var(--bg-control)] px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-brand)]"
                  />
                  <button
                    type="button"
                    disabled={!customDateDraft}
                    onClick={() =>
                      saveReminderConfig(reminderTarget, {
                        mode: 'custom',
                        customDate: customDateDraft,
                      })
                    }
                    className="rounded-xl bg-[var(--accent-brand)] px-4 text-xs font-bold text-[#14171C] disabled:opacity-50"
                  >
                    Set
                  </button>
                </div>
              </div>
              {reminders[itemKey(reminderTarget)] && (
                <button
                  type="button"
                  onClick={() => saveReminderConfig(reminderTarget, null)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-2xl bg-rose-500/12 py-3 text-xs font-bold text-rose-400 active:scale-[0.985]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove Reminder
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
