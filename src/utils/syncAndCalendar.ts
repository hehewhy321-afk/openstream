import type { AiringCalendarItem, SyncMergeReport } from '../types/cloudstream';

export interface ParsedLanPairing {
  url: string;
  pin: string;
}

export function parseLanSyncPairingUri(
  rawUrl: string,
  explicitPin?: string | null,
): ParsedLanPairing | null {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return null;

  if (trimmed.toLowerCase().startsWith('cssync://')) {
    const rest = trimmed.slice('cssync://'.length);
    const slashIdx = rest.indexOf('/');
    const hostPort = (slashIdx >= 0 ? rest.slice(0, slashIdx) : rest).trim();
    const pathPin = (slashIdx >= 0 ? rest.slice(slashIdx + 1) : '')
      .split('?')[0]
      .trim();
    const pin = (explicitPin?.trim() || pathPin).trim();
    if (!hostPort || pin.length < 4) return null;
    return { url: `http://${hostPort}`, pin };
  }

  const normalizedUrl =
    /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const pin = explicitPin?.trim() || '';
  if (!pin || pin.length < 4) return null;
  return { url: normalizedUrl, pin };
}

export function formatMergeSummary(report: SyncMergeReport): string {
  const parts: string[] = [];
  if (report.libraryMerged > 0) parts.push(`${report.libraryMerged} library`);
  if (report.historyMerged > 0) parts.push(`${report.historyMerged} history`);
  if (report.collectionsMerged > 0) parts.push(`${report.collectionsMerged} lists`);
  if (report.reposMerged > 0) parts.push(`${report.reposMerged} repos`);
  if (report.profilesMerged > 0) parts.push(`${report.profilesMerged} profiles`);
  return parts.length > 0 ? `Merged ${parts.join(', ')}` : 'Already up to date';
}

export function formatRelativeAirDate(item: AiringCalendarItem): string {
  if (item.isNewRecent && (item.daysUntil == null || item.daysUntil <= 0)) {
    return item.daysUntil === 0 && item.airStamp
      ? new Date(item.airStamp).getTime() > Date.now()
        ? 'Airs today'
        : 'Just aired'
      : 'Just aired';
  }
  if (item.daysUntil == null) return 'TBA';
  if (item.daysUntil <= 0) return 'Airs today';
  if (item.daysUntil === 1) return 'Tomorrow';
  return `in ${item.daysUntil}d`;
}

export interface AiringCalendarGroup {
  id: 'today' | 'tomorrow' | 'week' | 'soon' | 'tba';
  title: string;
  items: AiringCalendarItem[];
}

export function groupAiringCalendarItems(
  items: AiringCalendarItem[],
): AiringCalendarGroup[] {
  const today: AiringCalendarItem[] = [];
  const tomorrow: AiringCalendarItem[] = [];
  const week: AiringCalendarItem[] = [];
  const soon: AiringCalendarItem[] = [];
  const tba: AiringCalendarItem[] = [];

  for (const item of items) {
    if (item.isNewRecent || (item.daysUntil != null && item.daysUntil <= 0)) {
      today.push(item);
    } else if (item.daysUntil === 1) {
      tomorrow.push(item);
    } else if (item.daysUntil != null && item.daysUntil <= 7) {
      week.push(item);
    } else if (item.daysUntil != null) {
      soon.push(item);
    } else {
      tba.push(item);
    }
  }

  const groups: AiringCalendarGroup[] = [
    { id: 'today', title: 'New & Airing Today', items: today },
    { id: 'tomorrow', title: 'Tomorrow', items: tomorrow },
    { id: 'week', title: 'This Week', items: week },
    { id: 'soon', title: 'Coming Soon', items: soon },
    { id: 'tba', title: 'Date TBA', items: tba },
  ];
  return groups.filter((g) => g.items.length > 0);
}
