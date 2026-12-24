import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isRunning, remainingMs } from '../timing';

// --- Native module stand-ins -------------------------------------------------------------------

const env = vi.hoisted(() => ({
  platform: 'ios' as 'ios' | 'android',
  screenReader: false,
  /** What Android's "Time to take action" answers; undefined answers the duration asked. */
  recommended: undefined as number | undefined,
  appState: new Set<(state: string) => void>(),
}));
const mocks = vi.hoisted(() => ({
  announce: vi.fn(),
  haptics: {
    tap: vi.fn(),
    select: vi.fn(),
    toggle: vi.fn(),
    detected: vi.fn(),
    start: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return env.platform;
    },
  },
  AppState: {
    addEventListener: (_type: string, listener: (state: string) => void) => {
      env.appState.add(listener);
      return { remove: () => env.appState.delete(listener) };
    },
  },
  AccessibilityInfo: {
    getRecommendedTimeoutMillis: async (ms: number) => env.recommended ?? ms,
  },
}));
vi.mock('@/core/haptics', () => ({ haptics: mocks.haptics }));
vi.mock('@/theme/a11y', () => ({ useA11y: { getState: () => ({ screenReader: env.screenReader }) } }));
vi.mock('@/ui/a11y/announce', () => ({ announce: mocks.announce }));

// -----------------------------------------------------------------------------------------------

const START = 1_000_000;

let store: typeof import('../store');

const toast = () => store.useToast.getState().toast;
const undo = (run = vi.fn(), haptic?: 'start' | null) => ({ accessibilityLabel: 'Undo delete', run, haptic });
const emit = (state: string) => {
  for (const listener of env.appState) listener(state);
};

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
  env.platform = 'ios';
  env.screenReader = false;
  env.recommended = undefined;
  env.appState.clear();
  // The store keeps the live toast in module state: each test starts from a fresh one.
  vi.resetModules();
  store = await import('../store');
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('showToast', () => {
  it('shows the message with Undo, counts down 5 s and announces it as spoken', () => {
    const id = store.showToast({ message: 'Canceled 2 items · 2 saved', undo: { accessibilityLabel: 'Undo cancel', run: vi.fn() } });
    expect(toast()).toEqual({
      id,
      message: 'Canceled 2 items · 2 saved',
      action: { label: 'Undo', accessibilityLabel: 'Undo cancel', undo: true },
      restored: false,
      countdown: { durationMs: 5000, spentMs: 0, since: START },
    });
    expect(mocks.announce).toHaveBeenCalledWith('Canceled 2 items, 2 saved. Undo available.');
  });

  it('commits once when the countdown runs out', () => {
    const commit = vi.fn();
    store.showToast({ message: 'Canceled 3 items', icon: 'x', undo: undo(), commit });
    expect(toast()?.icon).toBe('x');
    vi.advanceTimersByTime(4999);
    expect(commit).not.toHaveBeenCalled();
    expect(toast()).toBeDefined();
    vi.advanceTimersByTime(1);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(toast()).toBeUndefined();
    vi.advanceTimersByTime(60_000);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('gives a bulk action 8 s, a plain toast 2.5 s, and any toast 10 s with a screen reader', () => {
    store.showToast({ message: 'Canceled 3 items', undo: undo(), weight: 'bulk' });
    expect(toast()?.countdown.durationMs).toBe(8000);
    store.showToast({ message: 'Link copied' });
    expect(toast()?.countdown.durationMs).toBe(2500);
    expect(toast()?.action).toBeUndefined();
    vi.advanceTimersByTime(2500);
    expect(toast()).toBeUndefined();
    env.screenReader = true;
    store.showToast({ message: 'Link copied' });
    expect(toast()?.countdown.durationMs).toBe(10_000);
  });

  it('keeps the caller’s clock: a window opened earlier ends on time', () => {
    store.showToast({ message: 'Download canceled', undo: undo(), durationMs: 5000, startedAt: START - 2000 });
    vi.advanceTimersByTime(2999);
    expect(toast()).toBeDefined();
    vi.advanceTimersByTime(1);
    expect(toast()).toBeUndefined();
  });

  it('plays the toast’s own haptic and says its own announcement', () => {
    store.showToast({ message: 'Not enough space to save', haptic: 'warning', announcement: 'Not enough space to save. Manage storage.' });
    expect(mocks.haptics.warning).toHaveBeenCalledTimes(1);
    expect(mocks.announce).toHaveBeenCalledWith('Not enough space to save. Manage storage.');
  });

  it('announces a plain toast’s message', () => {
    store.showToast({ message: 'Link copied' });
    expect(mocks.announce).toHaveBeenCalledWith('Link copied');
  });
});

describe('replacing a toast', () => {
  it('commits the toast it replaces, once, and gives the new one its full time', () => {
    const first = vi.fn();
    const second = vi.fn();
    store.showToast({ message: 'Download canceled', undo: undo(), commit: first });
    vi.advanceTimersByTime(1000);
    const id = store.showToast({ message: 'Canceled 3 items', undo: undo(), commit: second });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    expect(toast()).toMatchObject({ id, message: 'Canceled 3 items' });
    vi.advanceTimersByTime(4999);
    expect(toast()?.id).toBe(id);
    vi.advanceTimersByTime(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('ignores calls for a toast that was replaced', () => {
    const run = vi.fn();
    const old = store.showToast({ message: 'Download canceled', undo: undo(run) });
    store.showToast({ message: 'Link copied' });
    store.undoToast(old);
    store.holdToast(old, 'press', true);
    store.dismissToast(old);
    store.hideToast(old);
    expect(run).not.toHaveBeenCalled();
    expect(toast()?.message).toBe('Link copied');
    expect(isRunning(toast()?.countdown ?? { durationMs: 0, spentMs: 0 })).toBe(true);
  });
});

describe('Undo', () => {
  it('restores, shows "Restored" with no action for 1.2 s, and never commits', () => {
    const run = vi.fn();
    const commit = vi.fn();
    const id = store.showToast({ message: 'Canceled 3 items', icon: 'x', undo: undo(run), commit });
    vi.advanceTimersByTime(2000);
    store.undoToast(id);
    expect(run).toHaveBeenCalledTimes(1);
    expect(mocks.haptics.tap).toHaveBeenCalledTimes(1);
    expect(toast()).toMatchObject({ id, message: 'Restored', icon: undefined, action: undefined, restored: true });
    expect(mocks.announce).toHaveBeenLastCalledWith('Restored');

    store.undoToast(id);
    expect(run).toHaveBeenCalledTimes(1);
    // The 5 s countdown no longer applies.
    vi.advanceTimersByTime(1199);
    expect(toast()?.restored).toBe(true);
    vi.advanceTimersByTime(1);
    expect(toast()).toBeUndefined();
    vi.advanceTimersByTime(60_000);
    expect(commit).not.toHaveBeenCalled();
  });

  it('plays the haptic the Undo asks for: `start` for a cancel, none when its run plays one', () => {
    store.undoToast(store.showToast({ message: 'Download canceled', undo: undo(vi.fn(), 'start') }));
    expect(mocks.haptics.start).toHaveBeenCalledTimes(1);
    store.undoToast(store.showToast({ message: 'Download canceled', undo: undo(vi.fn(), null) }));
    expect(mocks.haptics.tap).not.toHaveBeenCalled();
    expect(mocks.haptics.start).toHaveBeenCalledTimes(1);
  });

  it('commits nothing for "Restored" when another toast replaces it', () => {
    const commit = vi.fn();
    store.undoToast(store.showToast({ message: 'Download canceled', undo: undo(), commit }));
    store.showToast({ message: 'Link copied' });
    expect(commit).not.toHaveBeenCalled();
    expect(toast()?.message).toBe('Link copied');
  });

  it('shows "Restored" before its run, so a run that closes its own window leaves it to finish (the Save flow)', () => {
    const ids: number[] = [];
    const run = vi.fn(() => {
      expect(toast()?.restored).toBe(true);
      store.hideToast(ids[0] ?? -1);
    });
    ids.push(store.showToast({ message: 'Download canceled', undo: undo(run, null) }));
    store.undoToast(ids[0] ?? -1);
    expect(run).toHaveBeenCalledTimes(1);
    expect(toast()).toMatchObject({ message: 'Restored', restored: true });
    vi.advanceTimersByTime(1200);
    expect(toast()).toBeUndefined();
  });

  it('lets "Restored" finish when its caller hides the toast', () => {
    const id = store.showToast({ message: 'Download canceled', undo: undo() });
    store.undoToast(id);
    store.hideToast(id);
    expect(toast()?.restored).toBe(true);
    vi.advanceTimersByTime(1200);
    expect(toast()).toBeUndefined();
  });
});

describe('leaving', () => {
  it('a swipe dismisses and commits', () => {
    const commit = vi.fn();
    store.dismissToast(store.showToast({ message: 'Download canceled', undo: undo(), commit }));
    expect(toast()).toBeUndefined();
    expect(commit).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10_000);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('hideToast ends the window without committing', () => {
    const commit = vi.fn();
    store.hideToast(store.showToast({ message: 'Download canceled', undo: undo(), commit }));
    expect(toast()).toBeUndefined();
    vi.advanceTimersByTime(10_000);
    expect(commit).not.toHaveBeenCalled();
  });

  it('the action runs with a tap, and the toast leaves committing what it deferred', () => {
    const run = vi.fn();
    const commit = vi.fn();
    const id = store.showToast({ message: 'Allow Photos access, then save again', action: { label: 'Allow access', run }, commit });
    expect(toast()?.action).toEqual({ label: 'Allow access', accessibilityLabel: 'Allow access', undo: false });
    store.runToastAction(id);
    expect(run).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(mocks.haptics.tap).toHaveBeenCalledTimes(1);
    expect(toast()).toBeUndefined();
  });

  it('going to the background commits and hides the toast', () => {
    const commit = vi.fn();
    store.showToast({ message: 'Download canceled', undo: undo(), commit });
    emit('inactive');
    expect(commit).not.toHaveBeenCalled();
    emit('background');
    expect(commit).toHaveBeenCalledTimes(1);
    expect(toast()).toBeUndefined();
    emit('background');
    expect(commit).toHaveBeenCalledTimes(1);
  });
});

describe('holdToast', () => {
  it('pauses the countdown while held and resumes from where it stopped', () => {
    const commit = vi.fn();
    const id = store.showToast({ message: 'Download canceled', undo: undo(), commit });
    vi.advanceTimersByTime(2000);
    store.holdToast(id, 'press', true);
    const held = toast()?.countdown ?? { durationMs: 0, spentMs: 0 };
    expect(isRunning(held)).toBe(false);
    expect(remainingMs(held, Date.now())).toBe(3000);
    vi.advanceTimersByTime(30_000);
    expect(toast()).toBeDefined();
    store.holdToast(id, 'press', false);
    vi.advanceTimersByTime(2999);
    expect(toast()).toBeDefined();
    vi.advanceTimersByTime(1);
    expect(toast()).toBeUndefined();
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('stays paused while anything still holds it', () => {
    const id = store.showToast({ message: 'Download canceled', undo: undo() });
    store.holdToast(id, 'press', true);
    store.holdToast(id, 'focus', true);
    store.holdToast(id, 'press', false);
    vi.advanceTimersByTime(30_000);
    expect(toast()).toBeDefined();
    store.holdToast(id, 'focus', false);
    vi.advanceTimersByTime(5000);
    expect(toast()).toBeUndefined();
  });
});

describe('Android "Time to take action" (6.21)', () => {
  it('stretches the countdown to the system’s longer timeout', async () => {
    env.platform = 'android';
    env.recommended = 7000;
    store.showToast({ message: 'Download canceled', undo: undo() });
    await vi.advanceTimersByTimeAsync(0);
    expect(toast()?.countdown.durationMs).toBe(7000);
    await vi.advanceTimersByTimeAsync(6999);
    expect(toast()).toBeDefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(toast()).toBeUndefined();
  });

  it('never shortens it', async () => {
    env.platform = 'android';
    env.recommended = 3000;
    store.showToast({ message: 'Download canceled', undo: undo() });
    await vi.advanceTimersByTimeAsync(0);
    expect(toast()?.countdown.durationMs).toBe(5000);
  });

  it('keeps a held toast paused', async () => {
    env.platform = 'android';
    env.recommended = 7000;
    const id = store.showToast({ message: 'Download canceled', undo: undo() });
    store.holdToast(id, 'press', true);
    await vi.advanceTimersByTimeAsync(0);
    expect(toast()?.countdown.durationMs).toBe(7000);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(toast()).toBeDefined();
  });
});
