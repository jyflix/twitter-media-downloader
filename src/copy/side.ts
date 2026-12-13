/**
 * The platform side t() uses on web, the preview and test target (DESIGN.md 11.14): 'ios' when the user agent
 * names an iPhone or iPad, 'android' otherwise. iOS and Android builds load side.ios.ts and side.android.ts
 * instead. Kept free of react-native so the copy layer runs in plain Node (unit tests, the error mapping).
 */
import type { Side } from './t';

export function currentSide(): Side {
  const agent = typeof navigator === 'undefined' ? '' : (navigator.userAgent ?? '');
  return /iPhone|iPad/.test(agent) ? 'ios' : 'android';
}
