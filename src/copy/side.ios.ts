/** iOS builds always use the iOS wording (DESIGN.md 11.14). Metro picks this file over side.ts on iOS. */
import type { Side } from './t';

export function currentSide(): Side {
  return 'ios';
}
