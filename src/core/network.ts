/**
 * Connectivity helpers on top of expo-network. "Unknown" counts as online: we only switch to the
 * offline experience when the OS says so, never on a guess.
 */
import { addNetworkStateListener, getNetworkStateAsync, type NetworkState, useNetworkState } from 'expo-network';

/** True when the OS reports no usable connection. */
export function isOfflineState(state: Pick<NetworkState, 'isConnected' | 'isInternetReachable'>): boolean {
  return state.isConnected === false || state.isInternetReachable === false;
}

export function useIsOffline(): boolean {
  return isOfflineState(useNetworkState());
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
