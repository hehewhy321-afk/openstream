import { describe, expect, it, vi } from 'vitest';
import {
  applySourcePriority,
  computeScrubTime,
  createLockPromptController,
  extractItemYear,
  getContrastTextColor,
  getMobilePosterLayout,
  getTabDirection,
  isLocalMediaPath,
  LOCK_PROMPT_MS,
  normalizeHexAccent,
  shouldAutoPlayStream,
  shouldHideSearchItemByQuality,
  truncateTitle,
} from '../utils/streamHelpers';
import { pickBestStreamIndexForSpeed } from '../utils/stream';
import { buildPaletteFromRgb, getLikedTitles, setTitleLike } from '../utils/artworkColor';
import { encodeProfileFace, parseProfileFace } from '../components/MascotAvatar';
import { computeNextChromeHidden } from '../utils/chromeScroll';
import { groupDownloads } from '../utils/downloadGroups';
import { formatEta, formatSpeed } from '../utils/format';
import {
  buildDisplayFilterCss,
  buildEmbedUrlForServer,
  buildVidariumEmbedUrl,
  BUILTIN_EMBED_SERVERS,
  extractImdbId,
  formatFinishTime,
  getServerSuccessRate,
  rankServersByTelemetry,
} from '../utils/serverMode';
import {
  formatMergeSummary,
  groupAiringCalendarItems,
  parseLanSyncPairingUri,
} from '../utils/syncAndCalendar';
import {
  RESIZE_MODES,
  getHtmlVideoResizePresentation,
  getResizeModeLabel,
} from '../utils/videoResize';
import {
  DEFAULT_PLAYER_BRIGHTNESS_PCT,
  clampPlayerBrightness,
  loadSavedPlayerBrightness,
  savePlayerBrightness,
} from '../utils/playerBrightness';
import {
  filterLinksByQualityBucket,
  getLinkQualityBucket,
  providerMatchesMediaType,
  scoreProviderMatch,
} from '../utils/sourceMatching';
import {
  computeMatchPercent,
  computeWatchStats,
  filterShortOnTimeItems,
  normalizeStremioUrl,
  pickNextFailoverIndex,
} from '../utils/watchStats';
import type { StreamLink } from '../types/cloudstream';

describe('isLocalMediaPath', () => {
  it('recognizes Android, file://, content://, and Windows local paths', () => {
    expect(isLocalMediaPath('/data/user/0/dev.cloudstream.mobile/files/downloads/a.mp4')).toBe(true);
    expect(isLocalMediaPath('file:///storage/emulated/0/Movies/test.mkv')).toBe(true);
    expect(isLocalMediaPath('content://media/external/video/media/42')).toBe(true);
    expect(isLocalMediaPath('C:\\Videos\\movie.mp4')).toBe(true);
  });

  it('rejects remote URLs and blank strings', () => {
    expect(isLocalMediaPath('https://cdn.example.com/master.m3u8')).toBe(false);
    expect(isLocalMediaPath('http://127.0.0.1:8080/stream/1/direct')).toBe(false);
    expect(isLocalMediaPath('')).toBe(false);
    expect(isLocalMediaPath('   ')).toBe(false);
  });
});

describe('shouldAutoPlayStream', () => {
  it('never auto-plays in download or sources mode', () => {
    expect(shouldAutoPlayStream('download', true, 'builtin')).toBe(false);
    expect(shouldAutoPlayStream('download', false, 'builtin')).toBe(false);
    expect(shouldAutoPlayStream('sources', true, 'builtin')).toBe(false);
  });

  it('auto-plays only in play mode with builtin player enabled', () => {
    expect(shouldAutoPlayStream('play', true, 'builtin')).toBe(true);
    expect(shouldAutoPlayStream(undefined, undefined, 'builtin')).toBe(true);
    expect(shouldAutoPlayStream('play', false, 'builtin')).toBe(false);
    expect(shouldAutoPlayStream('play', true, 'vlc')).toBe(false);
  });
});

describe('createLockPromptController', () => {
  it('reveals and auto-hides strictly after 2 seconds (LOCK_PROMPT_MS)', () => {
    vi.useFakeTimers();
    const events: boolean[] = [];
    const ctrl = createLockPromptController((v) => events.push(v));

    ctrl.reveal();
    expect(ctrl.isVisible()).toBe(true);
    expect(events).toEqual([true]);

    vi.advanceTimersByTime(LOCK_PROMPT_MS - 1);
    expect(ctrl.isVisible()).toBe(true);

    vi.advanceTimersByTime(1);
    expect(ctrl.isVisible()).toBe(false);
    expect(events).toEqual([true, false]);

    vi.useRealTimers();
  });

  it('toggles cleanly on screen tap and resets the 2s timer', () => {
    vi.useFakeTimers();
    let visible = false;
    const ctrl = createLockPromptController((v) => {
      visible = v;
    });

    ctrl.toggle();
    expect(visible).toBe(true);

    // Tap again while visible hides immediately
    ctrl.toggle();
    expect(visible).toBe(false);

    // Tap while hidden reveals and auto-hides after 2s
    ctrl.toggle();
    expect(visible).toBe(true);
    vi.advanceTimersByTime(1200);
    // Tap hides early without stale timer firing later
    ctrl.toggle();
    expect(visible).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(visible).toBe(false);

    vi.useRealTimers();
  });
});

describe('normalizeHexAccent', () => {
  it('keeps valid 6-digit hex colors and falls back otherwise', () => {
    expect(normalizeHexAccent('#0A84FF')).toBe('#0A84FF');
    expect(normalizeHexAccent('  #30d158  ')).toBe('#30d158');
    expect(normalizeHexAccent('invalid')).toBe('#F5B82E');
    expect(normalizeHexAccent('#fff')).toBe('#F5B82E');
    expect(normalizeHexAccent(null)).toBe('#F5B82E');
  });
});

describe('pickBestStreamIndexForSpeed', () => {
  const mkLink = (quality: number, linkType = 'M3u8'): StreamLink => ({
    source: 'Test',
    name: `${quality}p`,
    url: `https://cdn.test/${quality}.m3u8`,
    quality,
    linkType,
    headers: {},
    isDrm: false,
  });

  it('picks matching preferred quality when available and skips non-playable', () => {
    const links: StreamLink[] = [
      mkLink(2160, 'Torrent'),
      mkLink(1080),
      mkLink(720),
    ];
    expect(pickBestStreamIndexForSpeed(links, 1080, 'auto')).toBe(1);
    expect(pickBestStreamIndexForSpeed(links, 720, 'saver')).toBe(2);
  });

  it('honors sourcePriority hls_first and mp4_first', () => {
    const links: StreamLink[] = [
      { ...mkLink(1080, 'Video'), url: 'https://cdn.test/1080.mp4' },
      { ...mkLink(720, 'M3u8'), url: 'https://cdn.test/720.m3u8' },
    ];
    expect(pickBestStreamIndexForSpeed(links, 1080, 'auto', 'hls_first')).toBe(1);
    expect(pickBestStreamIndexForSpeed(links, 1080, 'auto', 'mp4_first')).toBe(0);
  });
});

describe('applySourcePriority', () => {
  const sample = [
    { quality: 1080, linkType: 'Video', url: 'https://cdn.test/movie.mp4' },
    { quality: 720, linkType: 'M3u8', url: 'https://cdn.test/master.m3u8' },
    { quality: 2160, linkType: 'Video', url: 'https://cdn.test/4k.mp4' },
  ];

  it('sorts by highest quality by default', () => {
    expect(applySourcePriority(sample, 'quality').map((x) => x.quality)).toEqual([
      2160, 1080, 720,
    ]);
  });

  it('prioritizes HLS streams when hls_first is selected', () => {
    expect(applySourcePriority(sample, 'hls_first')[0].linkType).toBe('M3u8');
  });

  it('prioritizes MP4 streams when mp4_first is selected', () => {
    expect(applySourcePriority(sample, 'mp4_first').map((x) => x.quality)).toEqual([
      2160, 1080, 720,
    ]);
  });

  it('favors 1080p HLS in speed mode', () => {
    const with1080Hls = [
      { quality: 2160, linkType: 'Video', url: 'https://cdn.test/4k.mp4' },
      { quality: 1080, linkType: 'M3u8', url: 'https://cdn.test/1080.m3u8' },
      { quality: 720, linkType: 'Video', url: 'https://cdn.test/720.mp4' },
    ];
    expect(applySourcePriority(with1080Hls, 'speed')[0].quality).toBe(1080);
  });
});

describe('truncateTitle', () => {
  it('returns full title when limit is 0 or title fits', () => {
    expect(truncateTitle('Interstellar', 0)).toBe('Interstellar');
    expect(truncateTitle('Dune', 10)).toBe('Dune');
  });

  it('truncates long titles with ellipsis', () => {
    expect(truncateTitle('The Fellowship of the Ring', 10)).toBe('The Fello…');
  });
});

describe('shouldHideSearchItemByQuality', () => {
  it('matches case-insensitively against hidden qualities', () => {
    expect(shouldHideSearchItemByQuality('CAM', ['cam', 'ts'])).toBe(true);
    expect(shouldHideSearchItemByQuality('HDTS Rip', ['ts'])).toBe(true);
    expect(shouldHideSearchItemByQuality('1080p WEB-DL', ['cam', 'ts'])).toBe(false);
    expect(shouldHideSearchItemByQuality('CAM', [])).toBe(false);
    expect(shouldHideSearchItemByQuality(null, ['cam'])).toBe(false);
  });
});

describe('getTabDirection', () => {
  it('returns directional slide sign based on MOBILE_TAB_ORDER', () => {
    expect(getTabDirection('home', 'search')).toBe(1);
    expect(getTabDirection('home', 'settings')).toBe(1);
    expect(getTabDirection('settings', 'library')).toBe(-1);
    expect(getTabDirection('downloads', 'home')).toBe(-1);
    expect(getTabDirection('library', 'library')).toBe(0);
    expect(getTabDirection('extensions', 'home')).toBe(1);
  });
});

describe('computeScrubTime', () => {
  it('maps pointer/touch X accurately and clamps to [0, duration]', () => {
    expect(computeScrubTime(150, 100, 200, 120)).toBeCloseTo(30);
    expect(computeScrubTime(50, 100, 200, 120)).toBe(0);
    expect(computeScrubTime(500, 100, 200, 120)).toBe(120);
    expect(computeScrubTime(150, 100, 0, 120)).toBe(0);
    expect(computeScrubTime(150, 100, 200, 0)).toBe(0);
  });
});

describe('getContrastTextColor', () => {
  it('returns dark text for light accents and white text for dark accents', () => {
    expect(getContrastTextColor('#FFFFFF')).toBe('#111827');
    expect(getContrastTextColor('#F5B82E')).toBe('#111827');
    expect(getContrastTextColor('#CBD5E1')).toBe('#111827');
    expect(getContrastTextColor('#0A84FF')).toBe('#FFFFFF');
    expect(getContrastTextColor('#FF375F')).toBe('#FFFFFF');
    expect(getContrastTextColor('#181C22')).toBe('#FFFFFF');
  });
});

describe('getMobilePosterLayout', () => {
  it('maps compact, normal, and large poster sizes', () => {
    expect(getMobilePosterLayout('compact').gridColsClass).toContain('grid-cols-4');
    expect(getMobilePosterLayout('normal').gridColsClass).toContain('grid-cols-3');
    expect(getMobilePosterLayout('large').gridColsClass).toContain('grid-cols-2');
    expect(getMobilePosterLayout(undefined).gridColsClass).toContain('grid-cols-3');
  });
});

describe('extractItemYear', () => {
  it('uses explicit valid year or extracts year from title', () => {
    expect(extractItemYear(2024, 'Dune')).toBe(2024);
    expect(extractItemYear(null, 'Inception (2010) 4K')).toBe(2010);
    expect(extractItemYear(undefined, 'Show [2025] S01')).toBe(2025);
    expect(extractItemYear(null, 'No Year Here')).toBeNull();
    expect(extractItemYear(1800, 'Invalid')).toBeNull();
  });
});

describe('v2.0.0 expressive helpers', () => {
  it('buildPaletteFromRgb creates dark backdrop, pastel accent, and WCAG contrast fg', () => {
    const p = buildPaletteFromRgb(34, 139, 84);
    expect(p.bg).toMatch(/^#[0-9a-f]{6}$/i);
    expect(p.accent).toMatch(/^#[0-9a-f]{6}$/i);
    expect(['#111827', '#FFFFFF']).toContain(p.accentFg);
    expect(p.isDark).toBe(true);
  });

  it('computeWatchStats totals hours, weekly secs, streak, and top title', () => {
    const now = 1_760_000_000;
    const stats = computeWatchStats(
      [
        {
          id: '1',
          apiName: 'P1',
          mediaUrl: '/a',
          episodeData: 'e1',
          title: 'Dune',
          positionSecs: 3600,
          durationSecs: 7200,
          updatedAt: now - 3600,
        },
        {
          id: '2',
          apiName: 'P1',
          mediaUrl: '/b',
          episodeData: 'e2',
          title: 'Apothecary Diaries',
          season: 1,
          episode: 2,
          positionSecs: 1800,
          durationSecs: 1800,
          updatedAt: now - 86_400,
        },
      ],
      [
        {
          id: 'lib1',
          apiName: 'P1',
          url: '/b',
          name: 'Apothecary Diaries',
          tvType: 'Anime',
          status: 'completed',
          updatedAt: now,
        },
      ],
      now,
    );
    expect(stats.totalSeconds).toBe(5400);
    expect(stats.weeklySeconds).toBe(5400);
    expect(stats.completedCount).toBe(1);
    expect(stats.streakDays).toBeGreaterThanOrEqual(2);
    expect(stats.topTitle).toBe('Dune');
    expect(stats.typeBreakdown.length).toBeGreaterThan(0);
  });

  it('filterShortOnTimeItems filters resume remaining time and full movies', () => {
    const res = filterShortOnTimeItems(
      40,
      [
        {
          id: '1',
          apiName: 'P1',
          mediaUrl: '/a',
          episodeData: 'e1',
          title: 'Quick Ep',
          positionSecs: 600,
          durationSecs: 1800,
          updatedAt: 1,
        },
        {
          id: '2',
          apiName: 'P1',
          mediaUrl: '/b',
          episodeData: 'e2',
          title: 'Long Movie',
          positionSecs: 0,
          durationSecs: 7200,
          updatedAt: 2,
        },
      ],
      [
        { name: 'Ep Show', url: '/s', apiName: 'P1', tvType: 'TvSeries' },
        { name: 'Feature Film', url: '/m', apiName: 'P1', tvType: 'Movie' },
      ],
    );
    expect(res.resumeMatches.map((r) => r.item.title)).toEqual(['Quick Ep']);
    expect(res.movieMatches.map((m) => m.name)).toEqual(['Ep Show']);
  });

  it('computeMatchPercent returns bounded percentage and reason', () => {
    const { pct, reason } = computeMatchPercent(
      { name: 'Interstellar', url: '/i', apiName: 'P1', tvType: 'Movie', rating: 8.7 },
      [],
      [],
    );
    expect(pct).toBeGreaterThanOrEqual(64);
    expect(pct).toBeLessThanOrEqual(98);
    expect(reason).toBeTruthy();
  });

  it('pickNextFailoverIndex skips failed, current, torrent, and DRM links', () => {
    const links = [
      { url: 'https://dead.example/1.mp4', linkType: 'Video' },
      { url: 'magnet:?xt=urn:btih:abc', linkType: 'Magnet' },
      { url: 'https://drm.example/2.mpd', linkType: 'Dash', isDrm: true },
      { url: 'https://live.example/3.m3u8', linkType: 'M3u8' },
    ];
    expect(pickNextFailoverIndex(links, new Set(['https://dead.example/1.mp4']), 0)).toBe(3);
    expect(pickNextFailoverIndex(links, new Set(['https://live.example/3.m3u8']), 0)).toBe(-1);
  });

  it('normalizeStremioUrl converts stremio:// and bare origins to manifest.json', () => {
    expect(normalizeStremioUrl('stremio://opensubtitles-v3.strem.io/manifest.json')).toBe(
      'https://opensubtitles-v3.strem.io/manifest.json',
    );
    expect(normalizeStremioUrl('https://example.org/addon/')).toBe(
      'https://example.org/addon/manifest.json',
    );
  });

  it('encodes and parses mascot profile faces with graceful fallback', () => {
    expect(encodeProfileFace('cat', 'lavender')).toBe('face:cat:lavender');
    expect(parseProfileFace('face:star:gold', 'p1')).toEqual({
      shape: 'star',
      colorId: 'gold',
    });
    expect(parseProfileFace('🎬', 'default')).toEqual({
      shape: 'heart',
      colorId: 'rose',
    });
  });

  it('handles title like/dislike helpers safely when localStorage is unavailable', () => {
    expect(getLikedTitles()).toEqual({});
    expect(setTitleLike('P1::/x', 'Sample', 'up')['P1::/x']?.value).toBe('up');
    expect(setTitleLike('P1::/x', 'Sample', null)['P1::/x']).toBeUndefined();
  });
});

describe('v2.2.0 chrome auto-hide & rich watch stats', () => {
  it('computeNextChromeHidden hides on scroll down and reveals on scroll up or top', () => {
    expect(computeNextChromeHidden(false, 10, 0)).toBe(false);
    expect(computeNextChromeHidden(true, 20, 120)).toBe(false);
    expect(computeNextChromeHidden(false, 110, 70)).toBe(true);
    expect(computeNextChromeHidden(false, 50, 10)).toBe(false);
    expect(computeNextChromeHidden(true, 100, 120)).toBe(false);
    expect(computeNextChromeHidden(true, 115, 110)).toBe(true);
  });

  it('computeWatchStats populates mostWatched, weeklyBars, counts, and completion rate', () => {
    const now = 1_700_000_000;
    const stats = computeWatchStats(
      [
        {
          id: '1',
          apiName: 'P1',
          mediaUrl: '/signal',
          episodeData: 'ep1',
          title: 'Signal',
          season: 1,
          episode: 1,
          positionSecs: 3000,
          durationSecs: 3200,
          updatedAt: now - 3600,
        },
        {
          id: '2',
          apiName: 'P1',
          mediaUrl: '/signal',
          episodeData: 'ep2',
          title: 'Signal',
          season: 1,
          episode: 2,
          positionSecs: 1800,
          durationSecs: 3600,
          updatedAt: now - 86_400,
        },
        {
          id: '3',
          apiName: 'P1',
          mediaUrl: '/dune',
          episodeData: 'movie',
          title: 'Dune',
          season: null,
          episode: null,
          positionSecs: 4000,
          durationSecs: 9000,
          updatedAt: now - 2 * 86_400,
        },
      ],
      [],
      now,
    );
    expect(stats.episodesWatched).toBe(2);
    expect(stats.moviesWatched).toBe(1);
    expect(stats.mostWatched[0]?.title).toBe('Signal');
    expect(stats.mostWatched[0]?.episodesCount).toBe(2);
    expect(stats.mostWatched[0]?.totalSeconds).toBe(5000);
    expect(stats.weeklyBars).toHaveLength(7);
    expect(stats.completionRatePct).toBe(33);
    expect(stats.activeDays).toBe(3);
  });
});

describe('groupDownloads', () => {
  it('groups series episodes with natural sorting and separates movies', () => {
    const groups = groupDownloads([
      {
        id: 's5',
        title: 'Signal',
        episodeName: 'Episode 10',
        posterUrl: 'https://cdn/signal.jpg',
        url: 'u10',
        outputPath: '/dl/s10.mp4',
        status: 'completed',
        bytesDownloaded: 200,
        totalBytes: 200,
        percent: 100,
        createdAt: 300,
      },
      {
        id: 's2',
        title: '  signal ',
        episodeName: 'Episode 2',
        url: 'u2',
        outputPath: '/dl/s2.mp4',
        status: 'completed',
        bytesDownloaded: 150,
        totalBytes: 150,
        percent: 100,
        createdAt: 200,
      },
      {
        id: 's1',
        title: 'Signal',
        episodeName: 'Episode 1',
        url: 'u1',
        outputPath: '/dl/s1.mp4',
        status: 'failed',
        bytesDownloaded: 10,
        totalBytes: 150,
        percent: 7,
        createdAt: 100,
      },
      {
        id: 'm1',
        title: 'Dune',
        episodeName: null,
        posterUrl: 'https://cdn/dune.jpg',
        url: 'u-dune',
        outputPath: '/dl/dune.mp4',
        status: 'completed',
        bytesDownloaded: 500,
        totalBytes: 500,
        percent: 100,
        createdAt: 400,
      },
    ]);

    expect(groups).toHaveLength(2);
    expect(groups[0]?.title).toBe('Dune');
    expect(groups[0]?.isSeries).toBe(false);
    expect(groups[0]?.totalBytes).toBe(500);

    const signal = groups[1]!;
    expect(signal.title).toBe('Signal');
    expect(signal.isSeries).toBe(true);
    expect(signal.posterUrl).toBe('https://cdn/signal.jpg');
    expect(signal.completedCount).toBe(2);
    expect(signal.failedCount).toBe(1);
    expect(signal.totalBytes).toBe(360);
    expect(signal.tasks.map((t) => t.episodeName)).toEqual([
      'Episode 1',
      'Episode 2',
      'Episode 10',
    ]);
  });

  it('orders downloading groups ahead of completed groups', () => {
    const groups = groupDownloads([
      {
        id: 'done',
        title: 'Older Done',
        url: 'u1',
        outputPath: '/dl/a.mp4',
        status: 'completed',
        bytesDownloaded: 100,
        percent: 100,
        createdAt: 500,
      },
      {
        id: 'act',
        title: 'Active Show',
        episodeName: 'Episode 1',
        url: 'u2',
        outputPath: '/dl/b.mp4',
        status: 'downloading',
        bytesDownloaded: 20,
        totalBytes: 100,
        percent: 20,
        createdAt: 100,
      },
    ]);
    expect(groups[0]?.title).toBe('Active Show');
    expect(groups[0]?.activeCount).toBe(1);
    expect(groups[0]?.primaryStatus).toBe('downloading');
  });
});

describe('syncAndCalendar helpers', () => {
  it('parses cssync:// pairing URIs and http URL + PIN pairs', () => {
    expect(parseLanSyncPairingUri('cssync://192.168.1.10:54321/482910')).toEqual({
      url: 'http://192.168.1.10:54321',
      pin: '482910',
    });
    expect(parseLanSyncPairingUri('http://192.168.1.5:8080/', '123456')).toEqual({
      url: 'http://192.168.1.5:8080',
      pin: '123456',
    });
    expect(parseLanSyncPairingUri('192.168.1.5:8080', '123456')).toEqual({
      url: 'http://192.168.1.5:8080',
      pin: '123456',
    });
    expect(parseLanSyncPairingUri('cssync://192.168.1.10:54321/')).toBeNull();
    expect(parseLanSyncPairingUri('', '123456')).toBeNull();
  });

  it('formats merge summaries cleanly', () => {
    expect(
      formatMergeSummary({
        profilesMerged: 0,
        reposMerged: 0,
        libraryMerged: 0,
        historyMerged: 0,
        collectionsMerged: 0,
        syncedAt: 1,
      }),
    ).toBe('Already up to date');
    expect(
      formatMergeSummary({
        profilesMerged: 1,
        reposMerged: 0,
        libraryMerged: 3,
        historyMerged: 2,
        collectionsMerged: 0,
        syncedAt: 1,
      }),
    ).toBe('Merged 3 library, 2 history, 1 profiles');
  });

  it('groups airing calendar items into Today, Tomorrow, This Week, Soon, and TBA', () => {
    const groups = groupAiringCalendarItems([
      { apiName: 'P', mediaUrl: '/1', title: 'New Ep', daysUntil: 0, isNewRecent: true },
      { apiName: 'P', mediaUrl: '/2', title: 'Tomorrow Ep', daysUntil: 1, isNewRecent: false },
      { apiName: 'P', mediaUrl: '/3', title: 'Week Ep', daysUntil: 5, isNewRecent: false },
      { apiName: 'P', mediaUrl: '/4', title: 'Later Ep', daysUntil: 14, isNewRecent: false },
      { apiName: 'P', mediaUrl: '/5', title: 'TBA Show', daysUntil: null, isNewRecent: false },
    ]);
    expect(groups.map((g) => g.id)).toEqual(['today', 'tomorrow', 'week', 'soon', 'tba']);
    expect(groups[0]?.items[0]?.title).toBe('New Ep');
  });
});

describe('video resize modes', () => {
  it('exposes ultrawide zoom, fit/fill, and aspect ratio presets', () => {
    expect(RESIZE_MODES).toContain('contain');
    expect(RESIZE_MODES).toContain('zoom_115');
    expect(RESIZE_MODES).toContain('zoom_125');
    expect(RESIZE_MODES).toContain('zoom_135');
    expect(RESIZE_MODES).toContain('zoom_150');
    expect(RESIZE_MODES).toContain('18:9');
    expect(RESIZE_MODES).toContain('21:9');
    expect(getResizeModeLabel('zoom_125')).toBe('125% Zoom');
    expect(getResizeModeLabel('21:9')).toBe('21:9 Cinema');
  });

  it('maps HTML5 video resize presentations accurately', () => {
    expect(getHtmlVideoResizePresentation('contain').className).toBe('object-contain');
    expect(getHtmlVideoResizePresentation('cover').className).toBe('object-cover');
    expect(getHtmlVideoResizePresentation('zoom_135').style).toEqual({
      transform: 'scale(1.35)',
    });
    expect(getHtmlVideoResizePresentation('18:9').style?.aspectRatio).toBe('18 / 9');
  });
});

describe('player brightness persistence', () => {
  it('defaults to 50% and clamps values to [0, 100]', () => {
    expect(DEFAULT_PLAYER_BRIGHTNESS_PCT).toBe(50);
    expect(clampPlayerBrightness(-20)).toBe(0);
    expect(clampPlayerBrightness(142.6)).toBe(100);
    expect(clampPlayerBrightness(Number.NaN)).toBe(50);
    expect(clampPlayerBrightness(72.4)).toBe(72);
    expect(loadSavedPlayerBrightness()).toBe(50);
  });

  it('persists and reloads brightness when localStorage is available', () => {
    const store = new Map<string, string>();
    const prev = (globalThis as { localStorage?: Storage }).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    });
    try {
      expect(loadSavedPlayerBrightness()).toBe(50);
      expect(savePlayerBrightness(83.2)).toBe(83);
      expect(loadSavedPlayerBrightness()).toBe(83);
      expect(savePlayerBrightness(150)).toBe(100);
      expect(loadSavedPlayerBrightness()).toBe(100);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prev,
      });
    }
  });
});

describe('source matching & quality buckets', () => {
  it('filters providers by media type so movies skip anime-only plugins', () => {
    const animeOnly = {
      name: 'AnimePahe',
      mainUrl: 'https://animepahe.example',
      lang: 'en',
      hasMainPage: true,
      hasQuickSearch: false,
      supportedTypes: ['Anime', 'OVA'],
      sourcePlugin: 'animepahe',
    };
    const moviesProv = {
      name: 'StreamPlay',
      mainUrl: 'https://streamplay.example',
      lang: 'en',
      hasMainPage: true,
      hasQuickSearch: false,
      supportedTypes: ['Movie', 'TvSeries'],
      sourcePlugin: 'streamplay',
    };
    expect(providerMatchesMediaType(animeOnly, 'Movie')).toBe(false);
    expect(providerMatchesMediaType(moviesProv, 'Movie')).toBe(true);
    expect(providerMatchesMediaType(animeOnly, 'Anime')).toBe(true);
  });

  it('scores exact title + year strictly higher than loose substrings', () => {
    const exact = { name: 'Dune', url: '/dune', apiName: 'P1', tvType: 'Movie', year: 2021 };
    const wrongYear = { name: 'Dune', url: '/dune-1984', apiName: 'P1', tvType: 'Movie', year: 1984 };
    const unrelated = { name: 'Planet of the Apes', url: '/apes', apiName: 'P1', tvType: 'Movie', year: 2021 };
    expect(scoreProviderMatch('Dune', 2021, exact, 'P1')).toBeGreaterThan(
      scoreProviderMatch('Dune', 2021, wrongYear, 'P1'),
    );
    expect(scoreProviderMatch('Dune', 2021, unrelated, 'P1')).toBe(-1);
  });

  it('buckets and filters stream links across all qualities', () => {
    const links = [
      { source: 'S1', name: 'Server A 4K', url: 'https://a/4k.m3u8', quality: 2160, linkType: 'M3u8', headers: {}, isDrm: false },
      { source: 'S2', name: 'Server B 1080p', url: 'https://b/1080.mp4', quality: 1080, linkType: 'Video', headers: {}, isDrm: false },
      { source: 'S3', name: 'Server C 720p', url: 'https://c/720.mp4', quality: 720, linkType: 'Video', headers: {}, isDrm: false },
      { source: 'S4', name: 'Server D 480p', url: 'https://d/480.mp4', quality: 480, linkType: 'Video', headers: {}, isDrm: false },
    ];
    expect(getLinkQualityBucket(links[0])).toBe('4k');
    expect(filterLinksByQualityBucket(links, '1080')).toHaveLength(1);
    expect(filterLinksByQualityBucket(links, 'sd')).toHaveLength(1);
    expect(filterLinksByQualityBucket(links, 'all')).toHaveLength(4);
  });
});

describe('advanced downloads helpers', () => {
  it('formats live download speed and ETA cleanly', () => {
    expect(formatSpeed(0)).toBe('0 B/s');
    expect(formatSpeed(1024 * 512)).toBe('512 KB/s');
    expect(formatSpeed(4.5 * 1024 * 1024)).toBe('4.5 MB/s');
    expect(formatEta(null)).toBe('');
    expect(formatEta(42)).toBe('42s');
    expect(formatEta(125)).toBe('2m 05s');
    expect(formatEta(3720)).toBe('1h 02m');
  });

  it('tracks paused tasks and ranks primaryStatus correctly in groupDownloads', () => {
    const groups = groupDownloads([
      {
        id: 'p1',
        title: 'Show Paused',
        episodeName: 'Ep 1',
        url: 'https://cdn/1.mp4',
        outputPath: '/tmp/1.mp4',
        status: 'paused',
        bytesDownloaded: 500,
        totalBytes: 1000,
        percent: 50,
        createdAt: 100,
      },
      {
        id: 'c1',
        title: 'Movie Done',
        url: 'https://cdn/m.mp4',
        outputPath: '/tmp/m.mp4',
        status: 'completed',
        bytesDownloaded: 1000,
        totalBytes: 1000,
        percent: 100,
        createdAt: 200,
      },
    ]);
    expect(groups[0].title).toBe('Show Paused');
    expect(groups[0].primaryStatus).toBe('paused');
    expect(groups[0].pausedCount).toBe(1);
    expect(groups[1].primaryStatus).toBe('completed');
  });
});

describe('zero-extension server mode engine', () => {
  it('extracts IMDb IDs from URIs and externalIds', () => {
    expect(extractImdbId('cinemeta:movie:tt1375666')).toBe('tt1375666');
    expect(extractImdbId('stremio:series:tt0944947')).toBe('tt0944947');
    expect(extractImdbId('/local', { imdb: 'TT0133093' })).toBe('tt0133093');
    expect(extractImdbId('https://example.com/movie/123')).toBeNull();
  });

  it('builds documented Vidarium embed URLs for movies, TV, and anime', () => {
    const movieUrl = buildVidariumEmbedUrl({
      imdbId: 'tt1375666',
      tvType: 'Movie',
      color: '#F5B82E',
      quality: '4k',
      lang: 'hi',
      startSecs: 120,
      replays: true,
      server: 'hemera',
      back: 'close',
    });
    expect(movieUrl).toContain('https://vidarium.st/embed/movie/tt1375666?');
    expect(movieUrl).toContain('color=F5B82E');
    expect(movieUrl).toContain('quality=4k');
    expect(movieUrl).toContain('lang=hi');
    expect(movieUrl).toContain('t=120');
    expect(movieUrl).toContain('replays=1');
    expect(movieUrl).toContain('server=hemera');
    expect(movieUrl).toContain('back=close');

    const tvUrl = buildVidariumEmbedUrl({
      imdbId: 'tt0944947',
      tvType: 'TvSeries',
      season: 2,
      episode: 5,
      autoSkip: true,
      autoNext: true,
    });
    expect(tvUrl).toContain('https://vidarium.st/embed/tv/tt0944947/2/5?');
    expect(tvUrl).toContain('autoskip=1');
    expect(tvUrl).toContain('autonext=1');

    const animeUrl = buildVidariumEmbedUrl({
      anilistId: '16498',
      tvType: 'Anime',
      episode: 12,
    });
    expect(animeUrl).toContain('https://vidarium.st/embed/anime/16498/12?');
  });

  it('replaces placeholders cleanly in custom generic embed templates', () => {
    const url = buildEmbedUrlForServer(
      {
        id: 'custom-1',
        name: 'Custom Backup',
        movieUrlTemplate: 'https://embed.example/m/{imdb}',
        tvUrlTemplate: 'https://embed.example/tv/{imdb}/{season}/{episode}',
        enabled: true,
        protocol: 'generic',
      },
      { imdbId: 'tt0944947', tvType: 'TvSeries', season: 3, episode: 9 },
      {},
    );
    expect(url).toBe('https://embed.example/tv/tt0944947/3/9');
  });

  it('ranks healthy low-latency servers first when autoPick is enabled', () => {
    const ranked = rankServersByTelemetry(
      [
        ...BUILTIN_EMBED_SERVERS,
        {
          id: 'fast-custom',
          name: 'Fast Custom',
          movieUrlTemplate: 'https://fast/{id}',
          tvUrlTemplate: 'https://fast/{id}/{season}/{episode}',
          enabled: true,
          protocol: 'generic',
        },
      ],
      true,
      null,
      {
        'vidarium-auto': { attempts: 4, successes: 1, failures: 3, avgLatencyMs: 9000 },
        'vidarium-hemera': { attempts: 4, successes: 4, failures: 0, avgLatencyMs: 800 },
        'fast-custom': { attempts: 2, successes: 2, failures: 0, avgLatencyMs: 1400 },
      },
    );
    expect(ranked[0].id).toBe('vidarium-hemera');
    expect(ranked[2].id).toBe('vidarium-auto');
    expect(getServerSuccessRate({ attempts: 4, successes: 3, failures: 1, avgLatencyMs: 500 })).toBe(75);
  });

  it('builds display tone CSS filters and formats finish times', () => {
    expect(buildDisplayFilterCss('hdr_vivid', 100, 100, 100)).toContain('contrast(116%)');
    expect(buildDisplayFilterCss('bw', 100, 100, 100)).toContain('grayscale(100%)');
    const fixedNow = new Date(2027, 0, 1, 22, 0, 0);
    expect(formatFinishTime(5400, fixedNow)).toBe('Ends 11:30 PM');
    expect(formatFinishTime(0, fixedNow)).toBe('');
  });
});
