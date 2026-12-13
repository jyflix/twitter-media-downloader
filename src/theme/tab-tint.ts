/**
 * The selected-tab tint (docs/DESIGN.md 3.1.6): `tintColor={tabTint(theme.nav.tint)}`. Off iOS it is the scheme's
 * resolved color, and the tabs layout re-renders with the scheme through `useTheme()`. On iOS, tab-tint.ios.ts
 * returns a dynamic color instead.
 */
import type { ColorValue } from 'react-native';

export function tabTint(resolved: string): ColorValue {
  return resolved;
}
