/**
 * Shown text as a screen reader should hear it, without its symbols: "Canceled 2 items · 2 saved" becomes "Canceled 2
 * items, 2 saved", and "Waiting for the file…" loses its dots. It doesn't spell out units and percentages: use the spoken
 * formatters in src/engine/format.ts for those.
 */
export function spoken(text: string): string {
  return text.replace(/ · /gu, ', ').replace(/…/gu, '');
}
