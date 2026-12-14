/**
 * IconButton (docs/DESIGN.md 6.5, 12.3, 12.7).
 *
 * | Variant | Size | Icon | Look |
 * |---|---|---|---|
 * | `filled` | 56 | 24 | `bg.field` circle: the Dock side buttons |
 * | `bare` | 44 | 24 | No fill; a `bg.pressed` circle while pressed: headers, `•••`, toolbars |
 * | `compact` | 36 | 20 | No fill, dims while pressed, 44 (48) hit area: the notice × |
 *
 * - The label is required (no tooltips). On iOS the button also shows in the Large Content Viewer (12.3).
 * - Disabled is 0.38 opacity. A toggled button passes the other icon; the swap cross-fades.
 * - Android: a borderless ripple of radius size / 2.
 */
import { StyleSheet, type ViewStyle } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { useA11y } from '@/theme/a11y';

import { fadeIn, fadeOut } from './animation';
import type { ThemeColor } from './color';
import { Icon, type IconName, type IconSize } from './icon';
import { iconButtonLook } from './looks';
import { DISABLED_OPACITY, ICON_BUTTON, type IconButtonVariant } from './metrics';
import { hitSlopFor } from './platform';
import { Pressable, type PressableProps } from './pressable';

export type IconButtonProps = Omit<
  PressableProps,
  'children' | 'background' | 'pressedBackground' | 'pressedOpacity' | 'opacity' | 'scale' | 'ripple' | 'rippleRadius'
> & {
  icon: IconName;
  /** Required: icon buttons have no visible text (6.5). */
  accessibilityLabel: string;
  /** Default `bare`. */
  variant?: IconButtonVariant;
  /** Overrides the variant's icon size, where a component names its own (the Save header's 22 pt help). */
  iconSize?: IconSize;
  /** Overrides the variant's icon color. */
  color?: ThemeColor;
};

export function IconButton({
  icon,
  variant = 'bare',
  iconSize,
  color,
  disabled = false,
  accessibilityLabel,
  hitSlop,
  style,
  ...rest
}: IconButtonProps) {
  const motionReduced = useA11y((state) => state.motionReduced);
  const { size, icon: defaultIconSize } = ICON_BUTTON[variant];
  const look = iconButtonLook(variant);
  const dimmed = Boolean(disabled);
  const shape: ViewStyle = { width: size, height: size, borderRadius: size / 2 };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={accessibilityLabel}
      disabled={disabled}
      background={look.background}
      pressedBackground={dimmed ? undefined : look.pressedBackground}
      pressedOpacity={dimmed ? undefined : look.pressedOpacity}
      opacity={dimmed ? DISABLED_OPACITY : 1}
      ripple={look.ripple}
      rippleRadius={size / 2}
      hitSlop={hitSlop ?? hitSlopFor(size)}
      style={[shape, styles.center, style]}
      {...rest}
    >
      {/* Only a swap cross-fades: the first icon appears at once, and an unmounting button takes its icon with it. */}
      <LayoutAnimationConfig skipEntering skipExiting>
        <Animated.View key={icon} entering={fadeIn(motionReduced)} exiting={fadeOut(motionReduced)} style={styles.layer}>
          <Icon name={icon} size={iconSize ?? defaultIconSize} color={color ?? look.icon} />
        </Animated.View>
      </LayoutAnimationConfig>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  // Icons stack in one place, so a swap cross-fades instead of pushing the new icon aside.
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
});
