/**
 * The quality sheet's line to the Save flow. The sheet is a route of its own, and route params can't carry a post, so it
 * reads the post, the selection and the quality from the Save flow's state and sends its picks back there. The choice is
 * kept in that one place, so the sheet never shows one that the Dock doesn't.
 */
import { dispatchSave, useSaveState } from '@/features/save/use-save-flow';

import { handoffOf, type QualityHandoff } from './rows';

/** What the sheet is about; undefined once the Save screen has no post (a new link took its place), which closes the sheet. */
export function useQualityHandoff(): QualityHandoff | undefined {
  return handoffOf(useSaveState());
}

export function pickQuality(quality: QualityHandoff['quality']): void {
  dispatchSave({ type: 'PICK_QUALITY', quality });
}
