/**
 * The SaveDock's surface (docs/DESIGN.md 3.6, 6.1): radius 36, drawn in the material `useMaterial()` picks.
 *
 * - Glass: a `GlassView` (`regular`, the app's scheme, not interactive) behind the content.
 * - Blur: a `BlurView` (`systemChromeMaterial`, intensity 100) clipped to the radius, with a 1 pt `line.separator`
 *   border. The web BlurView paints the light chrome color whatever the scheme, so web asks for the dark tint by name
 *   in dark mode.
 * - Solid (Android, Reduce Transparency, Increase Contrast): light `bg.surface` with e2; dark `bg.elevated` with
 *   the `line.highlight` edge; plus a 1 pt `line.border` outline for Reduce Transparency and Increase Contrast.
 *
 * The root is an `Animated.View`, so the Dock can give it layout transitions and animated styles. Never animate its
 * opacity, or any ancestor's: glass breaks under a fading ancestor (3.6 rule 2).
 */
import { BlurView } from 'expo-blur';
import { GlassView } from 'expo-glass-effect';
import type { ComponentProps, ReactNode } from 'react';
import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { useMaterial } from './useMaterial';

export type DockSurfaceProps = Omit<ComponentProps<typeof Animated.View>, 'children'> & { children?: ReactNode };

export function DockSurface({ style, children, ...rest }: DockSurfaceProps) {
  const theme = useTheme();
  const material = useMaterial();
  const radius = theme.radius.dock;
  const shape: ViewStyle = { borderRadius: radius };

  if (material.kind === 'solid') {
    const solid: ViewStyle[] = [
      { backgroundColor: theme.scheme === 'light' ? theme.colors.bg.surface : theme.colors.bg.elevated },
      theme.elevation.e2,
    ];
    if (material.outline) solid.push({ borderWidth: 1, borderColor: theme.colors.line.border });
    return (
      <Animated.View {...rest} style={[shape, ...solid, style]}>
        {children}
      </Animated.View>
    );
  }

  const tint = Platform.OS === 'web' && theme.scheme === 'dark' ? 'systemChromeMaterialDark' : 'systemChromeMaterial';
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
      ) : (
        <BlurView
          tint={tint}
          intensity={100}
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, shape, styles.clip, { borderColor: theme.colors.line.separator }]}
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
