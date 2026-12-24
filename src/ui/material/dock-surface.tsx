/**
 * The SaveDock's surface (docs/DESIGN.md 3.6, 6.1): radius 40, drawn in the material `useMaterial()` picks.
 *
 * - Glass: a `GlassView` (`regular`, the app's scheme, not interactive) behind the content.
 * - Blur: a `BlurView` (`systemChromeMaterial`, intensity 100) clipped to the radius, with a 1 pt `line.separator`
 *   border. On web the BlurView paints the light chrome color whatever the scheme, and its dark chrome is 75% black,
 *   so the dark preview draws `bg.elevated` at 72% over the same backdrop blur instead (`WEB_DARK_CHROME_ALPHA`).
 * - Solid (Android, Reduce Transparency, Increase Contrast): light `bg.surface` with e2; dark `bg.elevated` with
 *   the `line.highlight` edge; plus a 1 pt `line.border` outline for Reduce Transparency and Increase Contrast.
 *   A `style` shadow (the SaveDock's lift, 6.1) replaces e2.
 *
 * Every edge is drawn on a layer behind the content, so the content is as wide in one material as in another.
 *
 * The root is an `Animated.View`, so the Dock can give it layout transitions and animated styles. Never animate its
 * opacity, or any ancestor's: glass breaks under a fading ancestor (3.6 rule 2).
 */
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import type { ComponentProps, ReactNode } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { withAlpha } from '../color';
import { solidLayers, WEB_DARK_CHROME_ALPHA } from './material';
import { useMaterial } from './useMaterial';

/** The blur expo-blur's web BlurView draws at intensity 100; React Native's style types don't know the property. */
const WEB_BACKDROP = {
  backdropFilter: 'saturate(180%) blur(20px)',
  WebkitBackdropFilter: 'saturate(180%) blur(20px)',
} as unknown as ViewStyle;

export type DockSurfaceProps = Omit<ComponentProps<typeof Animated.View>, 'children'> & { children?: ReactNode };

export function DockSurface({ style, children, ...rest }: DockSurfaceProps) {
  const theme = useTheme();
  const material = useMaterial();
  const radius = theme.radius.dock;
  const shape: ViewStyle = { borderRadius: radius };

  if (material.kind === 'solid') {
    const fill = { backgroundColor: theme.scheme === 'light' ? theme.colors.bg.surface : theme.colors.bg.elevated };
    const { card, edge } = solidLayers(theme.elevation.e2, material.outline ? theme.colors.line.border : undefined);
    return (
      <Animated.View {...rest} style={[shape, fill, card, style]}>
        {/* With the card's own layout transition, or the edge would jump ahead of the card when its height changes. */}
        {edge ? <Animated.View layout={rest.layout} pointerEvents="none" style={[StyleSheet.absoluteFill, shape, edge]} /> : null}
        {children}
      </Animated.View>
    );
  }

  const edge = { borderColor: theme.colors.line.separator };
  return (
    <Animated.View {...rest} style={[shape, style]}>
      {material.kind === 'glass' ? (
        <GlassView
          glassEffectStyle="regular"
          colorScheme={theme.scheme}
          isInteractive={false}
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, shape]}
        />
      ) : Platform.OS === 'web' && theme.scheme === 'dark' ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            shape,
            styles.clip,
            edge,
            { backgroundColor: withAlpha(theme.colors.bg.elevated, WEB_DARK_CHROME_ALPHA) },
            WEB_BACKDROP,
          ]}
        />
      ) : (
        <BlurView
          tint="systemChromeMaterial"
          intensity={100}
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, shape, styles.clip, edge]}
        />
      )}
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // BlurView ignores the radius without `overflow: 'hidden'` (3.6 rule 5).
  clip: { overflow: 'hidden', borderWidth: 1 },
});
