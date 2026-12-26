import { describe, expect, it, vi } from 'vitest';
import {
  createLockPromptController,
  isLocalMediaPath,
  LOCK_PROMPT_MS,
  normalizeHexAccent,
  shouldAutoPlayStream,
} from '../utils/streamHelpers';
import { pickBestStreamIndexForSpeed } from '../utils/stream';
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
});
