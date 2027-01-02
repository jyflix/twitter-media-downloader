/** What fits into the Save header (docs/DESIGN.md 6.30). */

/** The narrowest window, at the default text size, in which the title and the words of "How it works" stand side by side. */
const SIDE_BY_SIDE = 312;

/** Whether "How it works" shows its words beside the title, or only its glyph. Both texts grow with the system's text size. */
export function tourLabelFits(width: number, fontScale: number): boolean {
  return width / Math.max(1, fontScale) >= SIDE_BY_SIDE;
}
