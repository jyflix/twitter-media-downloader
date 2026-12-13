/**
 * `announce()` routing (docs/DESIGN.md 12.2): VoiceOver's queue on iOS, the top-most LiveAnnouncer on Android and
 * web; nothing natively without a screen reader; always on web. `announceOnce()` speaks a key once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useA11y } from '@/theme/a11y';

import { announce, announceOnce, registerLiveRegion } from '../announce';
import { ANNOUNCE_CLEAR_MS } from '../live-queue';

const native = vi.hoisted(() => ({
  platform: { OS: 'ios' as string },
  announceForAccessibilityWithOptions: vi.fn(),
  announceForAccessibility: vi.fn(),
}));

vi.mock('react-native', () => ({
  Platform: native.platform,
  AccessibilityInfo: {
    announceForAccessibilityWithOptions: native.announceForAccessibilityWithOptions,
    announceForAccessibility: native.announceForAccessibility,
  },
  AppState: { addEventListener: vi.fn() },
}));

let texts: string[] = [];
let unregister: () => void = () => undefined;
// The module's queue outlives each test, so every test starts its fake clock a minute after the last one began.
let clock = Date.UTC(2026, 0, 1);

beforeEach(() => {
  vi.useFakeTimers();
  clock += 60_000;
  vi.setSystemTime(clock);
  texts = [];
  unregister = registerLiveRegion((text) => texts.push(text));
});

afterEach(() => {
  unregister();
  // Let the module's queue drain and its spacing run out, so tests don't wait on each other.
  vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS * 2);
  vi.useRealTimers();
  native.announceForAccessibilityWithOptions.mockClear();
  native.announceForAccessibility.mockClear();
  useA11y.setState({ screenReader: false });
});

function on(os: 'ios' | 'android' | 'web', screenReader: boolean) {
  native.platform.OS = os;
  useA11y.setState({ screenReader });
}

describe('announce', () => {
  it('iOS: queues the message behind what VoiceOver is reading, and leaves the live region alone', () => {
    on('ios', true);
    announce('Post ready.');
    expect(native.announceForAccessibilityWithOptions).toHaveBeenCalledWith('Post ready.', { queue: true });
    expect(texts).toEqual([]);
  });

  it('iOS: says nothing without VoiceOver', () => {
    on('ios', false);
    announce('Post ready.');
    expect(native.announceForAccessibilityWithOptions).not.toHaveBeenCalled();
  });

  it('Android: writes to the live region, never through the deprecated announce API', () => {
    on('android', true);
    announce('Saved to Gallery');
    expect(texts).toEqual(['Saved to Gallery']);
    expect(native.announceForAccessibility).not.toHaveBeenCalled();
    expect(native.announceForAccessibilityWithOptions).not.toHaveBeenCalled();
  });

  it('Android: says nothing without TalkBack', () => {
    on('android', false);
    announce('Saved to Gallery');
    expect(texts).toEqual([]);
  });

  it('web: always writes to the live region, so end-to-end tests can read it', () => {
    on('web', false);
    announce('Looks like an X post');
    expect(texts).toEqual(['Looks like an X post']);
    expect(native.announceForAccessibilityWithOptions).not.toHaveBeenCalled();
  });

  it('ignores an empty message', () => {
    on('web', false);
    announce('');
    expect(texts).toEqual([]);
  });

  it('goes to the most recently mounted LiveAnnouncer', () => {
    on('web', false);
    const sheet: string[] = [];
    const unmountSheet = registerLiveRegion((text) => sheet.push(text));
    announce('From the sheet');
    unmountSheet();
    expect(sheet).toEqual(['From the sheet']);
    expect(texts).toEqual([]);
  });
});

describe('announceOnce', () => {
  it('announces a key once, however often it is asked', () => {
    on('web', false);
    announceOnce('notice-1', 'Download stopped at 62%. The connection to X dropped.');
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS);
    announceOnce('notice-1', 'Download stopped at 62%. The connection to X dropped.');
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS);
    expect(texts.filter((text) => text !== '')).toEqual(['Download stopped at 62%. The connection to X dropped.']);
  });

  it('announces different keys, even with the same text', () => {
    on('web', false);
    announceOnce('notice-2', 'Saved to Photos');
    vi.advanceTimersByTime(ANNOUNCE_CLEAR_MS);
    announceOnce('notice-3', 'Saved to Photos');
    expect(texts.filter((text) => text !== '')).toEqual(['Saved to Photos', 'Saved to Photos']);
  });
});
