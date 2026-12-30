import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bell, BellRing, Calendar, Loader2 } from 'lucide-react';
import * as api from '../api/tauri';
import { ProxiedImage } from './ProxiedImage';
import { useApp } from '../context/AppContext';
import type { UpcomingRelease } from '../types/cloudstream';
import { extractErrorMessage } from '../utils/format';

function daysUntil(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - startToday.getTime()) / 86_400_000);
}

export function UpcomingCalendarModal() {
  const { upcomingOpen, setUpcomingOpen, openMediaDetails, notify } = useApp();
  const [releases, setReleases] = useState<UpcomingRelease[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getUpcomingReleases();
      setReleases(data);
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    if (upcomingOpen) void load();
  }, [load, upcomingOpen]);

  const groups = useMemo(() => {
    const today: UpcomingRelease[] = [];
    const thisWeek: UpcomingRelease[] = [];
    const later: UpcomingRelease[] = [];
    const tba: UpcomingRelease[] = [];
    for (const rel of releases) {
      const d = daysUntil(rel.airDate);
      if (d == null) tba.push(rel);
      else if (d <= 0) today.push(rel);
      else if (d <= 7) thisWeek.push(rel);
      else later.push(rel);
    }
    return [
      { title: 'Today', items: today },
      { title: 'This Week', items: thisWeek },
      { title: 'Coming Later', items: later },
      { title: 'TBA / On Break', items: tba },
    ].filter((g) => g.items.length > 0);
  }, [releases]);

  const handleToggleReminder = async (rel: UpcomingRelease) => {
    try {
      const reminded = await api.toggleReminder({
        id: `${rel.apiName}::${rel.mediaUrl}`,
        apiName: rel.apiName,
        mediaUrl: rel.mediaUrl,
        title: rel.title,
        posterUrl: rel.posterUrl,
        nextAirDate: rel.airDate,
        createdAt: Math.floor(Date.now() / 1000),
      });
      setReleases((prev) =>
        prev.map((item) =>
          item.apiName === rel.apiName && item.mediaUrl === rel.mediaUrl
            ? { ...item, reminded }
            : item,
        ),
      );
      notify(
        reminded ? `Reminder set for ${rel.title}` : `Reminder removed`,
        'success',
      );
    } catch (err) {
      notify(extractErrorMessage(err), 'error');
    }
  };

  if (!upcomingOpen) return null;

  return (
    <div
      style={{
        paddingTop: 'calc(var(--cs-inset-top, 38px) + 10px)',
        paddingBottom: 'calc(var(--cs-inset-bottom, 18px) + 20px)',
      }}
      className="cs-page-push-in fixed inset-0 z-[75] flex flex-col overflow-hidden bg-[var(--bg-stage)] text-[var(--text-primary)]"
    >
      <div className="flex items-center gap-3 px-4 pb-3">
        <button
          type="button"
          onClick={() => setUpcomingOpen(false)}
          aria-label="Back"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-control)] text-[var(--text-primary)] active:scale-92"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-[22px] font-black tracking-tight">Upcoming</h1>
          <p className="text-[11px] text-[var(--text-secondary)]">
            Next episodes for series in your Library
          </p>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-[var(--text-secondary)]">
            <Loader2 className="mb-2 h-7 w-7 animate-spin text-[var(--accent-brand)]" />
            <span className="text-xs">Checking TVMaze air dates...</span>
          </div>
        ) : groups.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <Calendar className="mb-3 h-10 w-10 text-[var(--text-muted)]" />
            <p className="text-sm font-bold text-[var(--text-primary)]">
              No upcoming series tracked yet
            </p>
            <p className="mt-1 max-w-[260px] text-xs text-[var(--text-secondary)]">
              Save TV series or anime to your Library to see next episode dates and set reminders.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {groups.map((group) => (
              <section key={group.title} className="space-y-2.5">
                <h2 className="px-1 text-xs font-extrabold uppercase tracking-wider text-[var(--accent-brand)]">
                  {group.title}
                </h2>
                <div className="space-y-2">
                  {group.items.map((rel) => {
                    const diff = daysUntil(rel.airDate);
                    const epLabel =
                      rel.season != null && rel.episode != null
                        ? `S${rel.season} · E${rel.episode}`
                        : null;
                    return (
                      <div
                        key={`${rel.apiName}::${rel.mediaUrl}`}
                        className="flex items-center gap-3 rounded-3xl bg-[var(--bg-card)] p-2.5 ring-1 ring-[var(--border-hairline)]"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setUpcomingOpen(false);
                            openMediaDetails(rel.apiName, rel.mediaUrl);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <div className="h-16 w-12 shrink-0 overflow-hidden rounded-xl bg-black/40">
                            <ProxiedImage
                              src={rel.posterUrl}
                              alt={rel.title}
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[14px] font-bold text-[var(--text-primary)]">
                              {rel.title}
                            </p>
                            <p className="mt-0.5 truncate text-[11.5px] text-[var(--text-secondary)]">
                              {epLabel ? `${epLabel}` : 'Next episode'}
                              {rel.nextEpisodeName ? ` · ${rel.nextEpisodeName}` : ''}
                            </p>
                            <p className="mt-0.5 text-[11px] font-semibold text-[var(--accent-brand)]">
                              {rel.airDate
                                ? diff === 0
                                  ? 'Airs today'
                                  : diff === 1
                                    ? 'Tomorrow'
                                    : diff != null && diff > 1
                                      ? `${rel.airDate} · in ${diff}d`
                                      : rel.airDate
                                : 'Air date TBA'}
                              {rel.network ? ` · ${rel.network}` : ''}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleReminder(rel)}
                          aria-label={rel.reminded ? 'Remove reminder' : 'Set reminder'}
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                            rel.reminded
                              ? 'bg-[var(--accent-brand)] text-[#14171C]'
                              : 'bg-[var(--bg-control)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {rel.reminded ? (
                            <BellRing className="h-4.5 w-4.5" />
                          ) : (
                            <Bell className="h-4.5 w-4.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
