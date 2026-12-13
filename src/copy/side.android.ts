/** Android builds always use the Android wording (DESIGN.md 11.14). Metro picks this file over side.ts on Android. */
import type { Side } from './t';

export function currentSide(): Side {
  return 'android';
}
