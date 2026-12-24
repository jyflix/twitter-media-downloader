/**
 * The app's only Text (docs/DESIGN.md 3.2, 12.3). Biome bans React Native's Text everywhere else, except on the crash
 * screens.
 *
 * - `role` is a type role, not an accessibility role: it sets the size, line height, weight and tracking, and how far the
 *   text grows with the system's text size. Accessibility roles go through `accessibilityRole`.
 * - `fontFace()` finds the weight the platform can draw.
 * - Android's extra font padding is off, so a role's line height is the same on both platforms.
 */
import { Text as NativeText, type TextProps as NativeTextProps, Platform, type TextStyle } from 'react-native';

import { fontFace, type TypeRole, type TypeToken, useTheme } from '@/theme';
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
  /** Centered, in lines of about the same length, so that no word stands alone on the last one. */
  balanced?: boolean;
};

export function Text({ role = 'body', color = 'text.primary', weight, tabular, balanced = false, style, ...rest }: TextProps) {
  const theme = useTheme();
  const token = theme.type[role];
  const face = fontFace({ weight: weight ?? token.weight, family: token.family }, themePlatform);
  const base: TextStyle = {
    fontSize: token.size,
    lineHeight: token.lineHeight,
    letterSpacing: token.tracking,
    color: resolveColor(theme, color),
    ...face,
    ...(token.uppercase ? styles.uppercase : null),
    ...((tabular ?? token.tabular) ? styles.tabular : null),
    ...(balanced ? styles.balanced : null),
    ...(Platform.OS === 'android' ? styles.android : null),
  };

  return (
    <NativeText
      maxFontSizeMultiplier={token.maxScale ?? 0}
      dynamicTypeRamp={Platform.OS === 'ios' ? token.ramp : undefined}
      lineBreakStrategyIOS={balanced ? 'push-out' : undefined}
      textBreakStrategy={balanced ? 'balanced' : undefined}
      {...rest}
      style={[base, style]}
    />
  );
}

const styles = {
  uppercase: { textTransform: 'uppercase' },
  tabular: { fontVariant: ['tabular-nums'] },
  // The break strategies above are for iOS and Android, `textWrap` for the web.
  balanced: { textAlign: 'center', ...(Platform.OS === 'web' ? ({ textWrap: 'balance' } as object) : null) },
  android: { includeFontPadding: false },
} as const satisfies Record<string, TextStyle>;
