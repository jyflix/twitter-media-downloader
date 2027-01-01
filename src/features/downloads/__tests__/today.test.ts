/** When the headings of the History move on to a new day (src/features/downloads/today.ts). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ change: (_state: string) => {}, remove: vi.fn() }));
vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_type: string, listener: (state: string) => void) => {
      app.change = listener;
      return { remove: app.remove };
    },
  },
}));

const { watchDays } = await import('../today');

const MINUTE = 60_000;
const at = (hour: number, minute = 0) => new Date(2026, 11, 31, hour, minute);

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('watchDays', () => {
  it('speaks up just after each midnight while the app is open', () => {
    vi.setSystemTime(at(23, 50));
    const listener = vi.fn();
    watchDays(listener);
    vi.advanceTimersByTime(9 * MINUTE);
    expect(listener).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2 * MINUTE);
    expect(listener).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(24 * 60 * MINUTE);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('still does after the phone has slept, which Android’s timers don’t count', () => {
    vi.setSystemTime(at(21));
    const listener = vi.fn();
    watchDays(listener);
    // Two and a half hours pass, and the timer stands still.
    vi.setSystemTime(at(23, 35));
    app.change('active');
    expect(listener).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(26 * MINUTE);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('ends with its last listener', () => {
    vi.setSystemTime(at(12));
    watchDays(() => undefined)();
    expect(vi.getTimerCount()).toBe(0);
    expect(app.remove).toHaveBeenCalledTimes(1);
  });
});
