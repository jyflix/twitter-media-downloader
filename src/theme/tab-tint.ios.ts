/**
 * iOS: the selected-tab tint as a dynamic color, ink in light and volt in dark, so the tab bar follows the scheme
 * with no re-render (3.1.6). It lives in an .ios file because Biome's useReactNativePlatformComponents rule
 * rejects DynamicColorIOS anywhere else.
 */
import { type ColorValue, DynamicColorIOS } from 'react-native';

import { iosTabTint } from './navigation';

const tint = DynamicColorIOS(iosTabTint);

export function tabTint(_resolved: string): ColorValue {
  return tint;
}
