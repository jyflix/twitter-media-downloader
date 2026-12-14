/**
 * Buttons (docs/DESIGN.md 6.4): pills in three sizes and four variants.
 *
 * | Size | Height | Padding | Label | Icon | Gap | Min width |
 * |---|---|---|---|---|---|---|
 * | L | 56 | 20 | `headline` | 20 | 8 | — |
 * | M | 48 | 18 | `callout` 600 | 20 | 8 | 120 |
 * | S | 36, 44 hit area | 14 | `subhead` 600 | 16 | 6 | 88 |
 *
 * - Heights grow with the text: max(height, line height × scale + 2 × vertical padding) (3.2).
 * - Variants and their colors are in ./looks.ts. A secondary directly on the canvas passes `on="canvas"`; on media,
 *   `on="media"`.
 * - The accessibility label defaults to the visible text. Pass the full one where the button shows more than its
 *   text says ("Save video, about 24 megabytes").
 * - `loading` shows the 20 pt spinner in place of the icon (static with Reduce Motion), optionally a `loadingLabel`,
 *   marks the button busy and ignores presses. The button keeps the width it had at rest (6, Loading).
 * - Busy and disabled go through `aria-busy` and `aria-disabled`, which React Native maps to the native state and
 *   React Native Web keeps; it drops `accessibilityState` (12.1).
 */
import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';

import { Icon, type IconName } from './icon';
import { type ButtonSurface, type ButtonVariant, buttonLook } from './looks';
import { BUTTON, type ButtonSize } from './metrics';
import { hitSlopFor } from './platform';
import { Pressable, type PressableProps } from './pressable';
import { Spinner } from './spinner';
import { Text } from './text';

export type { ButtonSurface, ButtonVariant } from './looks';

export type ButtonProps = Omit<
  PressableProps,
  'children' | 'background' | 'pressedBackground' | 'pressedOpacity' | 'opacity' | 'scale' | 'ripple' | 'rippleRadius' | 'busy'
> & {
  label: string;
  /** Default `primary`. */
  variant?: ButtonVariant;
  /** Default `M`. */
  size?: ButtonSize;
  /** What the button sits on. Default `surface`. */
  on?: ButtonSurface;
  /** A leading icon. */
  icon?: IconName;
  /** Tertiary only: the trailing 16 pt chevron or arrow (6.4). */
  trailingIcon?: 'chevron-right' | 'arrow-up-right';
  /** Tertiary only: an inline link, in `text.link`. */
  link?: boolean;
  loading?: boolean;
  /** The text while loading ("Finding post…"). Default: the label. */
  loadingLabel?: string;
};

export function Button({
  label,
  variant = 'primary',
  size = 'M',
  on = 'surface',
  icon,
  trailingIcon,
  link = false,
  loading = false,
  loadingLabel,
  disabled = false,
  accessibilityLabel,
  accessibilityState,
  hitSlop,
  style,
  onLayout,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const highContrast = useA11y((state) => state.highContrast);
  const metrics = BUTTON[size];
  const look = buttonLook(variant, { on, disabled: Boolean(disabled), highContrast, link });
  const text = loading && loadingLabel ? loadingLabel : label;
  // The width at rest, held while loading so the spinner and the loading label never resize the button.
  const [restWidth, setRestWidth] = useState<number>();

  const handleLayout = (event: LayoutChangeEvent) => {
    if (!loading) setRestWidth(event.nativeEvent.layout.width);
    onLayout?.(event);
  };

  const frame: ViewStyle = {
    minHeight: metrics.height,
    minWidth: metrics.minWidth,
    paddingHorizontal: metrics.paddingX,
    paddingVertical: metrics.paddingY,
    gap: metrics.gap,
    borderRadius: theme.radius.pill,
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? text}
      accessibilityState={accessibilityState}
      aria-disabled={Boolean(disabled)}
      aria-busy={loading}
      disabled={disabled}
      busy={loading}
      background={look.background}
      pressedBackground={look.pressedBackground}
      pressedOpacity={look.pressedOpacity}
      ripple={look.ripple}
      hitSlop={hitSlop ?? hitSlopFor(Math.max(metrics.minWidth, metrics.height), metrics.height)}
      onLayout={handleLayout}
      style={[
        styles.pill,
        frame,
        look.elevated ? theme.elevation.e1 : null,
        look.outlined ? { borderWidth: 1, borderColor: theme.colors.line.border } : null,
        style,
        loading && restWidth !== undefined ? { width: restWidth } : null,
      ]}
      {...rest}
    >
      {loading ? <Spinner size={20} color={look.label} /> : icon ? <Icon name={icon} size={metrics.icon} color={look.label} /> : null}
      <Text role={metrics.label.role} weight={metrics.label.weight} color={look.label} style={styles.label}>
        {text}
      </Text>
      {variant === 'tertiary' && trailingIcon && !loading ? <Icon name={trailingIcon} size={16} color={look.label} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Clips the Android ripple to the pill; the focus ring and the e1 shadow draw outside the clip.
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  label: { textAlign: 'center', flexShrink: 1 },
});
