/** When a visit begins (src/features/downloads/visit.ts): what decides between Downloads and History. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const app = vi.hoisted(() => ({ change: (_state: string) => {} }));
vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_type: string, listener: (state: string) => void) => {
      app.change = listener;
    },
  },
}));

const START = new Date(2026, 11, 31, 12).getTime();
const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
  vi.resetModules();
});

describe('useVisit', () => {
  it('starts with the app, and goes on through short trips to X', async () => {
    const { useVisit } = await import('../visit');
    expect(useVisit.getState().startedAt).toBe(START);
    for (let trip = 0; trip < 10; trip += 1) {
      app.change('background');
      vi.advanceTimersByTime(20 * MINUTE);
      app.change('active');
    }
    expect(useVisit.getState().startedAt).toBe(START);
  });

  it('starts anew after half an hour away, at the return', async () => {
    const { useVisit, VISIT_GAP_MS } = await import('../visit');
    app.change('inactive');
    app.change('background');
    vi.advanceTimersByTime(VISIT_GAP_MS);
    expect(useVisit.getState().startedAt).toBe(START);
    app.change('active');
    expect(useVisit.getState().startedAt).toBe(START + VISIT_GAP_MS);
  });

  it('counts from the moment the app was left, however often its state is reported', async () => {
    const { useVisit } = await import('../visit');
    app.change('background');
    vi.advanceTimersByTime(20 * MINUTE);
    app.change('background');
    vi.advanceTimersByTime(20 * MINUTE);
    app.change('active');
    expect(useVisit.getState().startedAt).toBe(START + 40 * MINUTE);
  });
});
