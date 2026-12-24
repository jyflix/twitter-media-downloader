/**
 * Corner radii (docs/DESIGN.md 3.4). A shape inside another gets the outer radius minus the padding, so the curves run
 * parallel: 24 for the input inside the Dock, which has 40 and a padding of 16.
 */
export const radius = { xs: 6, sm: 10, md: 14, lg: 20, xl: 24, card: 26, sheet: 28, dock: 40, pill: 999 } as const;
