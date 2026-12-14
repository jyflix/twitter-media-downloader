/**
 * Corner radii (docs/DESIGN.md 3.4). A nested shape is concentric: inner radius = outer radius − padding (the
 * input's 24 inside the Dock's 40 with 16 padding; media's 14 inside a card's 26 with 12 padding).
 */
export const radius = { xs: 6, sm: 10, md: 14, lg: 20, xl: 24, card: 26, sheet: 28, dock: 40, pill: 999 } as const;
