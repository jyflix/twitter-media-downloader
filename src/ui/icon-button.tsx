/**
 * IconButton (docs/DESIGN.md 6.5, 3.6, 12.3, 12.7).
 *
 * | Variant | Size | Icon | Look |
 * |---|---|---|---|
 * | `filled` | 56 | 24 | `bg.field` circle: the Dock side buttons |
 * | `bare` | 44 | 24 | No fill; a `bg.pressed` circle while pressed: headers, `•••`, toolbars |
 * | `compact` | 36 | 20 | No fill, dims while pressed, 44 (48) hit area: the notice × |
 * | `material` | 44 | 22 | Glass, blur or a solid `player.button` disc (3.6): player chrome |
 *
 * - The label is required (no tooltips). On iOS the button also shows in the Large Content Viewer (12.3).
 * - Disabled is 0.38 opacity. A toggled button passes the other icon; the swap cross-fades.
 * - Android: a borderless ripple of radius size / 2.
 * - `material` never fades the glass or its ancestors (3.6 rule 2). `hidden` turns the glass off with
 *   `glassEffectStyle: 'none'` and fades the icon, its child, on its own.
 */
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import { useEffect } from 'react';
import { StyleSheet, type ViewStyle } from 'react-native';
import Animated, { LayoutAnimationConfig, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';

import { fadeIn, fadeOut } from './animation';
import type { ThemeColor } from './color';
import { Icon, type IconName, type IconSize } from './icon';
import { iconButtonLook } from './looks';
import { useMaterial } from './material/useMaterial';
import { DISABLED_OPACITY, ICON_BUTTON, type IconButtonVariant } from './metrics';
import { hitSlopFor } from './platform';
import { Pressable, type PressableProps } from './pressable';

/** How long the material button takes to show or hide: the glass style change runs 0.2 s natively (3.6). */
const MATERIAL_FADE_MS = 200;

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
  /** Fills the glyph: the Dock's Play (6.1). */
  filled?: boolean;
  /** `material` only: hides the button with the player chrome, keeping it mounted. */
  hidden?: boolean;
};

export function IconButton({
  icon,
  variant = 'bare',
  iconSize,
  color,
  filled = false,
  hidden = false,
  disabled = false,
  accessibilityLabel,
  hitSlop,
  style,
  ...rest
}: IconButtonProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const material = useMaterial();
  const { size, icon: defaultIconSize } = ICON_BUTTON[variant];
  const look = iconButtonLook(variant);
  const isMaterial = variant === 'material';
  const dimmed = Boolean(disabled);
  const shape: ViewStyle = { width: size, height: size, borderRadius: size / 2 };

  // The icon of a material button fades on its own: its glass ancestors never change opacity (3.6 rule 2).
  const shown = useSharedValue(hidden ? 0 : 1);
  useEffect(() => {
    shown.set(withTiming(hidden ? 0 : 1, { duration: MATERIAL_FADE_MS }));
  }, [hidden, shown]);
  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }));

  // Only a swap cross-fades: the first icon appears at once, and an unmounting button takes its icon with it.
  const glyph = (
    <LayoutAnimationConfig skipEntering skipExiting>
      <Animated.View key={icon} entering={fadeIn(motionReduced)} exiting={fadeOut(motionReduced)} style={styles.layer}>
        <Icon
          name={icon}
          size={iconSize ?? defaultIconSize}
          color={color ?? look.icon}
          filled={filled}
          style={isMaterial && dimmed ? styles.dimmed : undefined}
        />
      </Animated.View>
    </LayoutAnimationConfig>
  );

  let body = glyph;
  if (isMaterial) {
    if (material.kind === 'glass') {
      body = (
        <GlassView
          glassEffectStyle={{ style: hidden ? 'none' : 'regular', animate: true, animationDuration: MATERIAL_FADE_MS / 1000 }}
          colorScheme="dark"
          isInteractive={false}
          style={shape}
        >
          <Animated.View style={[StyleSheet.absoluteFill, fade]}>{glyph}</Animated.View>
        </GlassView>
      );
    } else {
      body = (
        <Animated.View style={[shape, styles.clip, material.kind === 'solid' && { backgroundColor: theme.fixed.player.button }, fade]}>
          {material.kind === 'blur' ? <BlurView tint="systemUltraThinMaterialDark" intensity={80} style={StyleSheet.absoluteFill} /> : null}
          {glyph}
        </Animated.View>
      );
    }
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={accessibilityLabel}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      pointerEvents={hidden ? 'none' : 'auto'}
      focusable={!hidden}
      disabled={disabled}
      background={look.background}
      pressedBackground={dimmed ? undefined : look.pressedBackground}
      pressedOpacity={dimmed ? undefined : look.pressedOpacity}
      opacity={dimmed && !isMaterial ? DISABLED_OPACITY : 1}
      scale={isMaterial ? !hidden : undefined}
      ripple={look.ripple}
      rippleRadius={size / 2}
      hitSlop={hitSlop ?? hitSlopFor(size)}
      style={[shape, styles.center, style]}
      {...rest}
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  // Icons stack in one place, so a swap cross-fades instead of pushing the new icon aside.
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  clip: { overflow: 'hidden' },
  dimmed: { opacity: DISABLED_OPACITY },
});
