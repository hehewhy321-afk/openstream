import type { DownloadTask } from '../types/cloudstream';

export interface DownloadGroup {
  key: string;
  title: string;
  posterUrl: string | null;
  tasks: DownloadTask[];
  completedTasks: DownloadTask[];
  activeTasks: DownloadTask[];
  pausedTasks: DownloadTask[];
  failedTasks: DownloadTask[];
  completedCount: number;
  activeCount: number;
  pausedCount: number;
  failedCount: number;
  totalBytes: number;
  isSeries: boolean;
  latestCreatedAt: number;
  primaryStatus: 'downloading' | 'queued' | 'paused' | 'completed' | 'failed';
}

export function normalizeDownloadGroupKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseEpisodeSortKey(episodeName?: string | null): [number, number, string] {
  const raw = (episodeName ?? '').trim();
  if (!raw) return [0, 0, ''];

  // Match S01E05 / s1 e5 / 1x05
  const seMatch = raw.match(/(?:s(?:eason)?\s*(\d+)\s*[.\-:\s]*e(?:p(?:isode)?)?\s*(\d+))|(\d+)\s*x\s*(\d+)/i);
  if (seMatch) {
    const season = Number(seMatch[1] ?? seMatch[3] ?? 1);
    const ep = Number(seMatch[2] ?? seMatch[4] ?? 0);
    return [season, ep, raw.toLowerCase()];
  }

  // Match "Episode 5", "Ep. 5", "E5"
  const epMatch = raw.match(/\b(?:episode|ep\.?|e)\s*(\d+)\b/i);
  if (epMatch) {
    return [1, Number(epMatch[1]), raw.toLowerCase()];
  }

  // Fallback to first integer in string
  const numMatch = raw.match(/(\d+)/);
  if (numMatch) {
    return [1, Number(numMatch[1]), raw.toLowerCase()];
  }

  return [999, 999, raw.toLowerCase()];
}

export function compareEpisodeTasks(a: DownloadTask, b: DownloadTask): number {
  const ka = parseEpisodeSortKey(a.episodeName);
  const kb = parseEpisodeSortKey(b.episodeName);
  if (ka[0] !== kb[0]) return ka[0] - kb[0];
  if (ka[1] !== kb[1]) return ka[1] - kb[1];
  if (ka[2] !== kb[2]) return ka[2].localeCompare(kb[2]);
  return a.createdAt - b.createdAt;
}

export function groupDownloads(tasks: DownloadTask[]): DownloadGroup[] {
  const map = new Map<string, DownloadTask[]>();
  for (const task of tasks) {
    const key = normalizeDownloadGroupKey(task.title) || task.id;
    const list = map.get(key);
    if (list) list.push(task);
    else map.set(key, [task]);
  }

  const groups: DownloadGroup[] = [];
  for (const [key, rawTasks] of map.entries()) {
    const sorted = [...rawTasks].sort(compareEpisodeTasks);
    const activeTasks = sorted.filter((t) => t.status === 'queued' || t.status === 'downloading');
    const pausedTasks = sorted.filter((t) => t.status === 'paused');
    const completedTasks = sorted.filter((t) => t.status === 'completed');
    const failedTasks = sorted.filter((t) => t.status === 'failed' || t.status === 'cancelled');

    const latestCreatedAt = sorted.reduce((acc, t) => Math.max(acc, t.createdAt), 0);
    const totalBytes = sorted.reduce((acc, t) => {
      if (t.status === 'completed') {
        return acc + (t.totalBytes && t.totalBytes > t.bytesDownloaded ? t.totalBytes : t.bytesDownloaded);
      }
      return acc + t.bytesDownloaded;
    }, 0);

    const hasEpisodeLabel = sorted.some((t) => Boolean(t.episodeName && t.episodeName.trim().length > 0));
    const isSeries = sorted.length > 1 || hasEpisodeLabel;
    const posterUrl = sorted.find((t) => Boolean(t.posterUrl))?.posterUrl ?? null;

    const primaryStatus: DownloadGroup['primaryStatus'] = activeTasks.some((t) => t.status === 'downloading')
      ? 'downloading'
      : activeTasks.length > 0
        ? 'queued'
        : pausedTasks.length > 0
          ? 'paused'
          : completedTasks.length > 0
            ? 'completed'
            : 'failed';

    const displayTitle = sorted.find((t) => t.title.trim().length > 0)?.title.trim() || 'Untitled';

    groups.push({
      key,
      title: displayTitle,
      posterUrl,
      tasks: sorted,
      completedTasks,
      activeTasks,
      pausedTasks,
      failedTasks,
      completedCount: completedTasks.length,
      activeCount: activeTasks.length,
      pausedCount: pausedTasks.length,
      failedCount: failedTasks.length,
      totalBytes,
      isSeries,
      latestCreatedAt,
      primaryStatus,
    });
  }

  const statusRank = (s: DownloadGroup['primaryStatus']) =>
    s === 'downloading' ? 0 : s === 'queued' ? 1 : s === 'paused' ? 2 : s === 'completed' ? 3 : 4;

  return groups.sort((a, b) => {
    const r = statusRank(a.primaryStatus) - statusRank(b.primaryStatus);
    if (r !== 0) return r;
    return b.latestCreatedAt - a.latestCreatedAt;
  });
}
