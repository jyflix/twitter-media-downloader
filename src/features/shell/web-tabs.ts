/**
 * The tabs of the web preview's tab bar (docs/DESIGN.md 2.3, 11.2, 11.14). NativeTabs draws no bottom bar on web, so
 * src/app/(tabs)/_layout.web.tsx draws Android's Material 3 bar itself, with the native layout's three triggers in
 * the same order, under the same route names and labels. Plain TypeScript, so the rules run in unit tests.
 */
import type { TextKey } from '@/copy';

/**
 * The lucide glyph that stands in for each tab's Android `md` symbol (2.3): `download`, `video_library` and
 * `settings`. Both states use the same outlined glyph, as on Android.
 */
export type WebTabGlyph = 'arrow-down-to-line' | 'gallery-vertical-end' | 'settings';

export type WebTab = {
  /** The route name, as the native layout's triggers name it. `index` is Save. */
  readonly name: 'index' | 'library' | 'settings';
  readonly href: '/' | '/library' | '/settings';
  readonly label: TextKey;
  readonly glyph: WebTabGlyph;
};

export const WEB_TABS: readonly WebTab[] = [
  { name: 'index', href: '/', label: 'save.tab', glyph: 'arrow-down-to-line' },
  { name: 'library', href: '/library', label: 'library.tab', glyph: 'gallery-vertical-end' },
  { name: 'settings', href: '/settings', label: 'settings.tab', glyph: 'settings' },
];

/**
 * A trigger's accessibility label (12.1): its visible label, or `a11y.tab.saveBusy` ("Save, transfer in progress")
 * on Save while the Save dot shows, so the dot is heard as well as seen. `dot` is `showSaveDot()`.
 */
export function webTabLabel(tab: WebTab, dot: boolean): TextKey {
  return tab.name === 'index' && dot ? 'a11y.tab.saveBusy' : tab.label;
}
