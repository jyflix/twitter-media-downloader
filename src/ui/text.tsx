/**
 * The app's only Text (docs/DESIGN.md 3.2, 12.3). Biome bans React Native's Text everywhere else, except on the crash
 * screens.
 *
 * - `role` is a type role, not an accessibility role: it sets the size, line height, weight and tracking, and how far the
 *   text grows with the system's text size. Accessibility roles go through `accessibilityRole`.
 * - `fontFace()` finds the weight the platform can draw, and follows iOS Bold Text.
 * - Android's extra font padding is off, so a role's line height is the same on both platforms.
 */
import { Text as NativeText, type TextProps as NativeTextProps, Platform, type TextStyle } from 'react-native';

import { fontFace, type TypeRole, type TypeToken, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { themePlatform } from '@/theme/theme-root';

import { resolveColor, type ThemeColor } from './color';

export type TextProps = Omit<NativeTextProps, 'role'> & {
  /** Default `body`. */
  role?: TypeRole;
  /** Default `text.primary`. */
  color?: ThemeColor;
  /** A weight other than the role's. */
  weight?: TypeToken['weight'];
  /** Digits of equal width, so changing numbers don't jitter. The `numeric.*` roles have them by default. */
  tabular?: boolean;
};

export function Text({ role = 'body', color = 'text.primary', weight, tabular, style, ...rest }: TextProps) {
  const theme = useTheme();
  const boldText = useA11y((state) => state.boldText);
  const token = theme.type[role];
  const face = fontFace({ weight: weight ?? token.weight, family: token.family }, themePlatform, boldText);
  const base: TextStyle = {
    fontSize: token.size,
    lineHeight: token.lineHeight,
    letterSpacing: token.tracking,
    color: resolveColor(theme, color),
    ...face,
    ...(token.uppercase ? styles.uppercase : null),
    ...((tabular ?? token.tabular) ? styles.tabular : null),
    ...(Platform.OS === 'android' ? styles.android : null),
  };

  return (
    <NativeText
      maxFontSizeMultiplier={token.maxScale ?? 0}
      dynamicTypeRamp={Platform.OS === 'ios' ? token.ramp : undefined}
      {...rest}
      style={[base, style]}
    />
  );
}

const styles = {
  uppercase: { textTransform: 'uppercase' },
  tabular: { fontVariant: ['tabular-nums'] },
  android: { includeFontPadding: false },
} as const satisfies Record<string, TextStyle>;
