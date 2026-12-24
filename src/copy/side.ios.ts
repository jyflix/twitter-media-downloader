/** iOS builds always use the iOS wording. Metro picks this file over side.ts on iOS. */
import type { Side } from './t';

export function currentSide(): Side {
  return 'ios';
}
