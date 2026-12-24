/** Android builds always use the Android wording. Metro picks this file over side.ts on Android. */
import type { Side } from './t';

export function currentSide(): Side {
  return 'android';
}
