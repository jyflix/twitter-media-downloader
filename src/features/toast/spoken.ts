/**
 * Shown text as a screen reader should hear it (docs/DESIGN.md 10.1, rule 12): labels never contain symbols, and
 * " · " between facts is a pause. "Canceled 2 items · 2 saved" → "Canceled 2 items, 2 saved"; "Waiting for the file…"
 * → "Waiting for the file". Units and percentages are spelled out by the callers, from the spoken formatters (9.4).
 */
export function spoken(text: string): string {
  return text.replace(/ · /gu, ', ').replace(/…/gu, '');
}
