/**
 * A round button with an icon and no text (docs/DESIGN.md 6.5, 12.3).
 *
 * | Variant | Size | Icon | Look |
 * |---|---|---|---|
 * | `filled` | 56 | 24 | A `bg.field` circle: the buttons beside the Dock's primary |
 * | `bare` | 44 | 24 | No fill, a `bg.pressed` circle while pressed: a sheet's ×, a download row's button |
 * | `compact` | 36 | 20 | No fill, dims while pressed: a notice's ×, the glyph of How it works |
 *
 * - The label is required, because nothing else says what the button does. iOS also shows it in the Large Content
 *   Viewer.
 * - To toggle a button, pass another icon: the two cross-fade.
 */
import { StyleSheet, type ViewStyle } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';

import { useA11y } from '@/theme/a11y';

import { fadeIn, fadeOut } from './animation';
import type { ThemeColor } from './color';
import { EnteringView } from './entering-view';
import { Icon, type IconName } from './icon';
import { iconButtonLook } from './looks';
import { DISABLED_OPACITY, ICON_BUTTON, type IconButtonVariant } from './metrics';
import { hitSlopFor } from './platform';
import { Pressable, type PressableProps } from './pressable';

export type IconButtonProps = Omit<
  PressableProps,
  'children' | 'background' | 'pressedBackground' | 'pressedOpacity' | 'opacity' | 'scale' | 'ripple' | 'rippleRadius'
> & {
  icon: IconName;
  accessibilityLabel: string;
  /** Default `bare`. */
  variant?: IconButtonVariant;
  /** Overrides the variant's icon color. */
  color?: ThemeColor;
};

export function IconButton({
  icon,
  variant = 'bare',
  color,
  disabled = false,
  accessibilityLabel,
  hitSlop,
  style,
  ...rest
}: IconButtonProps) {
  const motionReduced = useA11y((state) => state.motionReduced);
  const { size, icon: iconSize } = ICON_BUTTON[variant];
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
        <EnteringView key={icon} entering={fadeIn(motionReduced)} exiting={fadeOut(motionReduced)} style={styles.layer}>
          <Icon name={icon} size={iconSize} color={color ?? look.icon} />
        </EnteringView>
      </LayoutAnimationConfig>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  // Icons stack in one place, so a swap cross-fades instead of pushing the new icon aside.
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
});
