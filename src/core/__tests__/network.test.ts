import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isOfflineState, offlineWithin, onReconnect } from '../network';

type State = { isConnected?: boolean; isInternetReachable?: boolean };

const network = vi.hoisted(() => ({
  state: { isConnected: true, isInternetReachable: true } as State,
  listeners: new Set<(state: State) => void>(),
}));

vi.mock('expo-network', () => ({
  getNetworkStateAsync: vi.fn(async () => network.state),
  addNetworkStateListener: vi.fn((listener: (state: State) => void) => {
    network.listeners.add(listener);
    return { remove: () => network.listeners.delete(listener) };
  }),
  useNetworkState: vi.fn(() => network.state),
}));

/** The OS reports a new state. */
function report(state: State) {
  network.state = state;
  for (const listener of [...network.listeners]) listener(state);
}

const ONLINE: State = { isConnected: true, isInternetReachable: true };
const OFFLINE: State = { isConnected: false, isInternetReachable: false };

beforeEach(() => {
  vi.useFakeTimers();
  network.state = ONLINE;
  network.listeners.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('isOfflineState', () => {
  it('only counts a definite "no" as offline', () => {
    expect(isOfflineState({ isConnected: false })).toBe(true);
    expect(isOfflineState({ isConnected: true, isInternetReachable: false })).toBe(true);
    expect(isOfflineState({})).toBe(false);
    expect(isOfflineState(ONLINE)).toBe(false);
  });
});

describe('offlineWithin (DESIGN.md 8.11)', () => {
  it('says yes right away when the device is already offline', async () => {
    network.state = OFFLINE;
    const result = offlineWithin(1000);
    await vi.advanceTimersByTimeAsync(0);
    await expect(result).resolves.toBe(true);
    expect(network.listeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('says yes when the OS reports the connection gone within the window', async () => {
    const result = offlineWithin(1000);
    await vi.advanceTimersByTimeAsync(600);
    report({ isConnected: true, isInternetReachable: true });
    report(OFFLINE);
    await expect(result).resolves.toBe(true);
    expect(network.listeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('says no once the window passes online, and cleans up', async () => {
    let answer: boolean | undefined;
    void offlineWithin(1000).then((value) => {
      answer = value;
    });
    await vi.advanceTimersByTimeAsync(999);
    expect(answer).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(answer).toBe(false);
    expect(network.listeners.size).toBe(0);
    report(OFFLINE);
    expect(answer).toBe(false);
  });

  it('says no as soon as it is cancelled', async () => {
    const controller = new AbortController();
    const result = offlineWithin(1000, controller.signal);
    controller.abort();
    await expect(result).resolves.toBe(false);
    expect(network.listeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    await expect(offlineWithin(1000, controller.signal)).resolves.toBe(false);
  });
});

describe('onReconnect', () => {
  it('fires when the device comes back online, not on every online report', async () => {
    const callback = vi.fn();
    const stop = onReconnect(callback);
    await vi.advanceTimersByTimeAsync(0);
    report(ONLINE);
    expect(callback).not.toHaveBeenCalled();
    report(OFFLINE);
    report(ONLINE);
    expect(callback).toHaveBeenCalledTimes(1);
    stop();
    report(OFFLINE);
    report(ONLINE);
    expect(callback).toHaveBeenCalledTimes(1);
  });
});
