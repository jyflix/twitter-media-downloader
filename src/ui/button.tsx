/**
 * Buttons (docs/DESIGN.md 6.4): pills in two sizes and three variants. The sizes are in ./metrics.ts, the colors of the
 * variants in ./looks.ts.
 *
 * - The height is a minimum, so the button grows with the system's text size.
 * - Say what the button sits on: `on="canvas"` directly on the screen's background, `on="media"` over a photo or video.
 * - The accessibility label defaults to the visible text. Pass one where the button does more than its text says.
 * - Disabled goes through `aria-disabled`, which React Native maps to the native state. React Native Web drops
 *   `accessibilityState`.
 */
import { StyleSheet, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';

import { Icon, type IconName } from './icon';
import { type ButtonSurface, type ButtonVariant, buttonLook } from './looks';
import { BUTTON, type ButtonSize } from './metrics';
import { hitSlopFor } from './platform';
import { Pressable, type PressableProps } from './pressable';
import { Text } from './text';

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
  /** Tertiary only: a 16 pt arrow after the label, for a link that leaves the app. */
  trailingIcon?: 'arrow-up-right';
  /** Tertiary only: in `text.secondary`, for a button that's there for those who look for it. */
  quiet?: boolean;
};

export function Button({
  label,
  variant = 'primary',
  size = 'M',
  on = 'surface',
  icon,
  trailingIcon,
  quiet,
  disabled = false,
  accessibilityLabel,
  hitSlop,
  style,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const highContrast = useA11y((state) => state.highContrast);
  const metrics = BUTTON[size];
  const look = buttonLook(variant, { on, disabled: Boolean(disabled), highContrast, quiet });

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
      accessibilityLabel={accessibilityLabel ?? label}
      aria-disabled={Boolean(disabled)}
      disabled={disabled}
      background={look.background}
      pressedBackground={look.pressedBackground}
      pressedOpacity={look.pressedOpacity}
      ripple={look.ripple}
      hitSlop={hitSlop ?? hitSlopFor(Math.max(metrics.minWidth, metrics.height), metrics.height)}
      style={[
        styles.pill,
        frame,
        look.elevated ? theme.elevation.e1 : null,
        look.outlined ? { borderWidth: 1, borderColor: theme.colors.line.border } : null,
        style,
      ]}
      {...rest}
    >
      {icon ? <Icon name={icon} size={metrics.icon} color={look.label} /> : null}
      <Text role={metrics.label.role} weight={metrics.label.weight} color={look.label} style={styles.label}>
        {label}
      </Text>
      {variant === 'tertiary' && trailingIcon ? <Icon name={trailingIcon} size={16} color={look.label} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Clips the Android ripple to the pill; the focus ring and the e1 shadow draw outside the clip.
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  label: { textAlign: 'center', flexShrink: 1 },
});
