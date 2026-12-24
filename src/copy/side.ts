/**
 * Whose wording to use on web, which previews either phone (docs/DESIGN.md 11.14): iOS when the browser says it's an
 * iPhone or iPad, else Android. iOS and Android builds load side.ios.ts and side.android.ts instead. Doesn't import
 * react-native, so the copy layer runs in plain Node.
 */
import type { Side } from './t';

export function currentSide(): Side {
  const agent = typeof navigator === 'undefined' ? '' : (navigator.userAgent ?? '');
  return /iPhone|iPad/.test(agent) ? 'ios' : 'android';
}
