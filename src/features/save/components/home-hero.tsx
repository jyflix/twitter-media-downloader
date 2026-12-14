/**
 * HomeHero (docs/DESIGN.md 7.1, 13.5): the idle canvas, centered. The brand tile (the volt Drop mark on ink) in a soft
 * volt glow, and one line that says what to do, or offline what still works (`heroFor()`, ../screen/hero.ts).
 *
 * - **Glow.** A radial volt gradient behind the tile breathes: scale 0.92 ↔ 1.06 and opacity 0.6 ↔ 1 over 3200 ms
 *   each way (`ease.inOut`). It rests while offline or while the Dock offers a copied link, and is still (no breath)
 *   under Reduce Motion.
 * - **Sizes.** `full` and `compact` scale one 64 pt tile (`spring.smooth`); `none` fades the hero out (160). The line
 *   cross-fades when it changes (120 out, 160 in). Reduce Motion: 150 ms fades, no scaling.
 * - **Accessibility.** The tile and glow are hidden; the line is plain text, read in the canvas's place in the order
 *   (12.1). Nothing here is interactive.
 */
import { useEffect, useId } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  LayoutAnimationConfig,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { t } from '@/copy';
import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { DropMark, easing, fadeIn, fadeOut, Text } from '@/ui';

import { HERO, type Hero } from '../screen/hero';

/** One breath, each way. */
const BREATH_MS = 3200;
/** The glow's strongest stop, by scheme: volt reads stronger on the dark canvas. */
const GLOW_ALPHA = { light: 0.5, dark: 0.42 } as const;

export type HomeHeroProps = {
  hero: Hero;
};

export function HomeHero({ hero }: HomeHeroProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const gradientId = `hero-glow-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const shown = hero.size !== 'none';

  const visible = useSharedValue(shown ? 1 : 0);
  const size = useSharedValue(hero.size === 'compact' ? HERO.compactScale : 1);
  const glow = useSharedValue(hero.glow ? 1 : 0);
  const breath = useSharedValue(0.5);

  useEffect(() => {
    visible.set(withTiming(shown ? 1 : 0, { duration: motionReduced ? 150 : motion.dur.fast, easing: easing.standard }));
  }, [shown, motionReduced, visible]);

  useEffect(() => {
    const scale = hero.size === 'compact' ? HERO.compactScale : 1;
    size.set(motionReduced ? scale : withSpring(scale, motion.spring.smooth));
  }, [hero.size, motionReduced, size]);

  useEffect(() => {
    glow.set(withTiming(hero.glow ? 1 : 0, { duration: motion.dur.slow, easing: easing.standard }));
  }, [hero.glow, glow]);

  // The breath runs only while the glow shows, and never under Reduce Motion.
  const breathing = hero.glow && shown && !motionReduced;
  useEffect(() => {
    if (!breathing) {
      cancelAnimation(breath);
      breath.set(withTiming(0.5, { duration: motion.dur.slow }));
      return;
    }
    breath.set(0);
    breath.set(withRepeat(withTiming(1, { duration: BREATH_MS, easing: easing.inOut }), -1, true));
    return () => cancelAnimation(breath);
  }, [breathing, breath]);

  const heroStyle = useAnimatedStyle(() => ({ opacity: visible.get() }));
  const tileStyle = useAnimatedStyle(() => ({ transform: [{ scale: size.get() }] }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: glow.get() * (0.6 + 0.4 * breath.get()),
    transform: [{ scale: 0.92 + 0.14 * breath.get() }],
  }));

  const volt = theme.fixed.brand.volt;
  const alpha = GLOW_ALPHA[theme.scheme];
  const center = HERO.glow / 2;
  const line = hero.line;

  return (
    <Animated.View pointerEvents="none" aria-hidden={!shown} style={[styles.hero, heroStyle]}>
      <Animated.View style={[styles.mark, tileStyle]}>
        <Animated.View aria-hidden style={[styles.glow, glowStyle]}>
          <Svg
            width={HERO.glow}
            height={HERO.glow}
            accessible={false}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden
          >
            <Defs>
              <RadialGradient id={gradientId} cx={center} cy={center} r={center} gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={volt} stopOpacity={alpha} />
                <Stop offset="0.42" stopColor={volt} stopOpacity={alpha * 0.45} />
                <Stop offset="1" stopColor={volt} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={center} cy={center} r={center} fill={`url(#${gradientId})`} />
          </Svg>
        </Animated.View>
        <View
          aria-hidden
          style={[
            styles.tile,
            { backgroundColor: theme.fixed.brand.ink },
            theme.scheme === 'dark' ? { borderWidth: 1, borderColor: theme.fixed.brand.tileStroke } : theme.elevation.e2,
          ]}
        >
          <DropMark size={HERO.mark} variant="volt" />
        </View>
      </Animated.View>
      <LayoutAnimationConfig skipEntering skipExiting>
        {line ? (
          <Animated.View
            key={line}
            entering={fadeIn(motionReduced, motion.dur.fast)}
            exiting={fadeOut(motionReduced, motion.dur.micro)}
            style={[styles.lineBox, { marginTop: hero.size === 'compact' ? HERO.compactGap - lift : HERO.gap }]}
          >
            <Text
              role="body"
              color="text.secondary"
              maxFontSizeMultiplier={HERO.maxScale}
              lineBreakStrategyIOS="push-out"
              textBreakStrategy="balanced"
              style={styles.line}
            >
              {t(line === 'offline' ? 'save.home.offline' : 'save.home.line')}
            </Text>
          </Animated.View>
        ) : null}
      </LayoutAnimationConfig>
    </Animated.View>
  );
}

/** A compact tile keeps its 64 pt box; the line moves up by what the scale took off its bottom half. */
const lift = (HERO.tile * (1 - HERO.compactScale)) / 2;

const styles = StyleSheet.create({
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: HERO.compactPad },
  mark: { width: HERO.tile, height: HERO.tile, alignItems: 'center', justifyContent: 'center' },
  glow: {
    position: 'absolute',
    width: HERO.glow,
    height: HERO.glow,
    left: (HERO.tile - HERO.glow) / 2,
    top: (HERO.tile - HERO.glow) / 2,
  },
  tile: {
    width: HERO.tile,
    height: HERO.tile,
    borderRadius: HERO.tileRadius,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lineBox: { maxWidth: HERO.lineWidth, alignItems: 'center' },
  // Balanced lines, never one word alone on the last: `push-out` on iOS, `balanced` on Android, CSS on the web.
  line: { textAlign: 'center', ...(Platform.OS === 'web' ? ({ textWrap: 'balance' } as object) : null) },
});
