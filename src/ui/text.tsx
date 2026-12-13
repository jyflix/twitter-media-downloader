/**
 * The app's only Text (docs/DESIGN.md 3.2, 11.11, 12.3). Biome bans React Native's Text everywhere else, except the
 * crash screens (14.7).
 *
 * - `role` is the type role: size, line height, weight, tracking and the font-scale cap come from `type[role]`.
 *   Accessibility roles go through `accessibilityRole`.
 * - The weight goes through the platform weight map (`fontFace`, 11.11); iOS Bold Text raises it one step.
 * - `maxFontSizeMultiplier` is the role's cap (0 = uncapped); iOS also gets the role's `dynamicTypeRamp`.
 * - Android drops the font padding, so the role's line height is the real one on both platforms.
 * - System fonts only: a family is set for the mono role and Android's old medium weight, never otherwise.
 */
import { Text as NativeText, type TextProps as NativeTextProps, Platform, type TextStyle } from 'react-native';

import { fontFace, type TypeRole, type TypeToken, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { themePlatform } from '@/theme/theme-root';

import { resolveColor, type ThemeColor } from './color';

export type TextProps = Omit<NativeTextProps, 'role'> & {
  /** The type role (3.2). Default `body`. */
  role?: TypeRole;
  /** A color token. Default `text.primary`. */
  color?: ThemeColor;
  /** A weight other than the role's, where 3.2 names one ("callout 600"). */
  weight?: TypeToken['weight'];
  /** Tabular digits for numbers in a non-numeric role; the `numeric.*` roles always have them. */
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
