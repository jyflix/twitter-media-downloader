/**
 * Whether the phone is offline, from expo-network. "Unknown" counts as online: the app only says it's offline when the
 * OS does.
 */
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState, useNetworkState } from 'expo-network';
import { useEffect } from 'react';

/** True when the OS reports no usable connection. */
export function isOfflineState(state: Pick<NetworkState, 'isConnected' | 'isInternetReachable'>): boolean {
  return state.isConnected === false || state.isInternetReachable === false;
}

/** What the OS said last. `useNetworkState()` knows nothing in its first frame, also when a screen only comes back. */
let last: NetworkState = {};

export function useIsOffline(): boolean {
  const state = useNetworkState();
  const known = state.isConnected === undefined ? last : state;
  useEffect(() => {
    last = known;
  }, [known]);
  return isOfflineState(known);
}

export async function checkOffline(): Promise<boolean> {
  try {
    return isOfflineState(await getNetworkStateAsync());
  } catch {
    return false;
  }
}

/** Calls `callback` every time the device comes back online. Returns an unsubscribe function. */
export function onReconnect(callback: () => void): () => void {
  let offline = false;
  void checkOffline().then((value) => {
    offline = offline || value;
  });
  const subscription = addNetworkStateListener((state) => {
    const now = isOfflineState(state);
    if (offline && !now) callback();
    offline = now;
  });
  return () => subscription.remove();
}

/**
 * Whether the OS reports no connection now or within `ms`, for telling a lost connection from a failing server
 * (docs/DESIGN.md 8.11). Resolves `false` after `ms`, or as soon as `signal` aborts.
 */
export function offlineWithin(ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (offline: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      subscription.remove();
      signal?.removeEventListener('abort', onAbort);
      resolve(offline);
    };
    const onAbort = () => finish(false);
    const subscription = addNetworkStateListener((state) => {
      if (isOfflineState(state)) finish(true);
    });
    const timer = setTimeout(() => finish(false), ms);
    if (signal?.aborted) {
      finish(false);
      return;
    }
    signal?.addEventListener('abort', onAbort);
    void checkOffline().then((offline) => {
      if (offline) finish(true);
    });
  });
}
