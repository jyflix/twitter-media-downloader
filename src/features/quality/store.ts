/**
 * The quality sheet's hand-over (docs/DESIGN.md 6.14). Route params can't carry a post, so the sheet takes the post,
 * the selection and the QualityChoice from the Save flow's module store, and sends its picks back through the Save
 * machine. The sheet imports nothing else from the Save flow.
 *
 * - `useQualityHandoff()`: the Save screen's post, selected positions and QualityChoice; undefined while the Save
 *   screen has no post (a new link replaced it), which closes the sheet.
 * - `pickQuality(choice)`: a row or the batch control. The Dock's label and QualityChip follow at once.
 *
 * The Save screen pushes `/quality` with `{ scope: 'post' | 'batch' }` after `rememberOpener()` (the QualityChip or a
 * long press on Save, src/features/save/use-save-flow.ts); the sheet returns focus to it on close. State stays in one
 * place, the Save machine, so the sheet never shows a choice the Dock doesn't.
 */
import { dispatchSave, useSaveState } from '@/features/save/use-save-flow';

import { handoffOf, type QualityHandoff } from './rows';

export type { QualityHandoff } from './rows';

export function useQualityHandoff(): QualityHandoff | undefined {
  return handoffOf(useSaveState());
}

export function pickQuality(quality: QualityHandoff['quality']): void {
  dispatchSave({ type: 'PICK_QUALITY', quality });
}

