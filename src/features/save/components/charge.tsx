/**
 * The Charge (docs/DESIGN.md 6.15, 4.3 "The Charge", 4.5): the Save button becomes its own progress bar. Drawn
 * inside the Dock's primary slot, which keeps the accessibility (a progressbar with the model's paced value), so
 * everything here is hidden from screen readers.
 *
 * ```
 * Capsule (W × h, pill, overflow hidden, progress.track)
 * ├── Base labels (text.primary)
 * └── Fill clip (W × h, translateX −(W − v), v = max(56, p × W))
 *     ├── Fill paint (accent.fill → progress.frozen; 0.7 while stalled)
 *     ├── Inverted labels (progress.labelOnFill, translateX +(W − v))
 *     └── Sheen band (72 pt, skewX −14°, one horizontal LinearGradient, clipped by the fill)
 * ```
 *
 * - `p` tweens to each new fraction over 130 ms, linear, and never goes back within a run. It keeps running with
 *   Reduce Motion (it carries information).
 * - Start (T0): the track fades in over the Save fill (220, `ease.standard`), the 56 pt seed fades in (120) and the
 *   labels follow at T0 + 90 (120). Mounted mid-run (an Undo, a retry), the whole Charge fades in (160) at the kept
 *   value, without the seed. Reduce Motion: a 150 ms fade.
 * - Labels: left `numeric.l`, right `numeric.m`, the saving line centered in `headline`; each swap cross-fades,
 *   digits change in place (tabular).
 * - Stalled: the sheen finishes its pass and stops, the fill dims to 0.7 (220) and comes back (200). Offline, a
 *   cancel or a transfer error freeze the fill in `progress.frozen` and fade the sheen (120).
 * - The sheen: first pass 400 ms after the Charge appears, each `clamp(2400 − 300 × MBps, 900, 2400)` ms
 *   (`ease.inOut`), 400 ms apart, the speed read at each pass's start. Light: `accent.spark` at [0, 0.18, 0.8, 0.18,
 *   0]; dark: white 0 → 40% → 0. Off with Reduce Motion, removed with High Contrast (3.1.3).
 * - `ending` (done, D): the labels and the sheen fade out (80); the Dock collapses the capsule around it.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import Animated, {
  type DerivedValue,
  Easing,
  FadeIn,
  interpolateColor,
  LayoutAnimationConfig,
  ReduceMotion,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { motion, radius, type TypeRole, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { clampProgress, easing, fadeIn, fadeOut, Text, type ThemeColor } from '@/ui';
import { CHARGE, fillOffset, fillWidth, sheenX } from '../dock/geometry';
import { sheenGradient } from '../dock/look';
import {
  advanceSheen,
  CANCEL,
  DONE,
  LABEL_SWAP,
  OFFLINE,
  SAVING,
  SHEEN,
  SHEEN_STOPPED,
  type SheenClock,
  STALL,
  START,
  sheenPassMs,
} from '../dock/timing';
import type { DockCharge } from '../dock-model';

/** How the Charge reads: the model's phase, or frozen by a cancel (`paused`) or a transfer error (`stopped`). */
export type ChargeLook = DockCharge['phase'] | 'paused' | 'stopped';

const SHEEN_EASE = Easing.bezierFn(...motion.ease.inOut);
/** The resumed Charge's fade (an Undo: "reappears at the paused value"). */
const RESUME_FADE = motion.dur.fast;

export type ChargeProps = {
  look: ChargeLook;
  /** 0–1. Undefined holds the fill where it is (no total yet). */
  fraction?: number;
  /** "62%", "Paused · 62%", "Stopped at 62%". */
  left?: string;
  /** "14.9 of 24.0 MB", "2 of 4 saved", "Starting…", "Waiting for X…", "Waiting for connection…". */
  right?: string;
  /** "Saving to Photos…". */
  center?: string;
  /** Bytes per second, for the sheen's pace. */
  speed?: number;
  /** The capsule's width, W: the Dock's slot animates it in the done morph. */
  width: DerivedValue<number>;
  height: number;
  /** Done (D): the labels and the sheen fade out. */
  ending?: boolean;
};

export function Charge({ look, fraction, left, right, center, speed, width, height, ending = false }: ChargeProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const highContrast = useA11y((state) => state.highContrast);
  // How it came in, fixed at mount: a fresh run seeds, one mounted mid-run fades in at its value.
  const [entrance] = useState<'seed' | 'resume' | 'reduced'>(() => (motionReduced ? 'reduced' : (fraction ?? 0) > 0 ? 'resume' : 'seed'));

  const frozen = look === 'offline' || look === 'paused' || look === 'stopped';
  const stalled = look === 'stalled';
  const sheenOn = !motionReduced && !highContrast;
  const going = !frozen && !stalled && !ending;

  // p: monotonic within a run, tweened on every new fraction.
  const p = useSharedValue(clampProgress(fraction ?? 0));
  const goal = useRef(clampProgress(fraction ?? 0));
  useEffect(() => {
    if (fraction === undefined) return;
    const target = clampProgress(fraction);
    if (target <= goal.current) return;
    goal.current = target;
    p.set(withTiming(target, { duration: motion.dur.tween, easing: easing.linear, reduceMotion: ReduceMotion.Never }));
  }, [fraction, p]);

  const freeze = useSharedValue(frozen ? 1 : 0);
  useEffect(() => {
    const duration = !frozen ? OFFLINE.back : look === 'paused' ? CANCEL.freeze : OFFLINE.freeze;
    freeze.set(withTiming(frozen ? 1 : 0, { duration, easing: easing.standard }));
  }, [frozen, look, freeze]);

  const dim = useSharedValue(stalled ? STALL.opacity : 1);
  useEffect(() => {
    dim.set(withTiming(stalled ? STALL.opacity : 1, { duration: stalled ? STALL.dim : STALL.back }));
  }, [stalled, dim]);

  const labelsAlpha = useSharedValue(1);
  useEffect(() => {
    if (ending) labelsAlpha.set(withTiming(0, { duration: DONE.fadeOut }));
  }, [ending, labelsAlpha]);

  // The sheen's clock runs once a frame on the UI thread, only while the sheen is drawn.
  const clock = useSharedValue<SheenClock>(SHEEN_STOPPED);
  const passMs = useSharedValue(sheenPassMs(speed));
  const go = useSharedValue(going);
  const sheenAlpha = useSharedValue(frozen ? 0 : 1);
  useEffect(() => {
    passMs.set(sheenPassMs(speed));
  }, [speed, passMs]);
  useEffect(() => {
    go.set(going);
  }, [going, go]);
  useEffect(() => {
    const hidden = frozen || ending;
    sheenAlpha.set(withTiming(hidden ? 0 : 1, { duration: ending ? DONE.fadeOut : SHEEN.fadeOut }));
  }, [frozen, ending, sheenAlpha]);
  const ticker = useFrameCallback((frame) => {
    'worklet';
    clock.set(advanceSheen(clock.get(), frame.timestamp, go.get(), passMs.get()));
  }, false);
  useEffect(() => {
    ticker.setActive(sheenOn);
    return () => ticker.setActive(false);
  }, [sheenOn, ticker]);

  const fillColor = theme.colors.accent.fill;
  const frozenColor = theme.colors.progress.frozen;
  const clipStyle = useAnimatedStyle(() => ({ transform: [{ translateX: fillOffset(p.get(), width.get()) }] }));
  const invertStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -fillOffset(p.get(), width.get()) }] }));
  const paintStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(freeze.get(), [0, 1], [fillColor, frozenColor]),
    opacity: dim.get(),
  }));
  const labelsStyle = useAnimatedStyle(() => ({ opacity: labelsAlpha.get() }));
  const sheenStyle = useAnimatedStyle(() => {
    const { t } = clock.get();
    const w = width.get();
    const x = sheenX(t < 0 ? 0 : SHEEN_EASE(t), fillWidth(p.get(), w), height);
    return {
      opacity: t < 0 ? 0 : sheenAlpha.get(),
      transform: [{ translateX: x - fillOffset(p.get(), w) }, { skewX: `-${CHARGE.sheenSkew}deg` }],
    };
  });

  const seeding = entrance === 'seed';
  const rootEntering =
    entrance === 'reduced'
      ? fadeIn(true)
      : entrance === 'resume'
        ? FadeIn.duration(RESUME_FADE).easing(easing.enter).reduceMotion(ReduceMotion.Never)
        : undefined;
  const trackEntering = seeding ? FadeIn.duration(START.track).easing(easing.standard) : undefined;
  const seedEntering = seeding ? FadeIn.duration(START.seed) : undefined;
  const labelsEntering = seeding ? FadeIn.duration(START.labelsIn).delay(START.labelsAt) : undefined;
  const gradient = sheenGradient(theme.scheme, theme.colors.accent.spark, theme.fixed.player.text);
  const labels = { look, left, right, center, motionReduced };

  return (
    <Animated.View
      entering={rootEntering}
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.capsule}
    >
      <Animated.View entering={trackEntering} style={[styles.fill, { backgroundColor: theme.colors.progress.track }]} />
      <Animated.View entering={labelsEntering} style={styles.fill}>
        <Animated.View style={[styles.fill, labelsStyle]}>
          <Labels {...labels} color="text.primary" />
        </Animated.View>
      </Animated.View>
      <Animated.View style={[styles.clip, clipStyle]}>
        <Animated.View entering={seedEntering} style={styles.fill}>
          <Animated.View style={[styles.fill, paintStyle]} />
        </Animated.View>
        <Animated.View style={[styles.fill, invertStyle]}>
          <Animated.View entering={labelsEntering} style={styles.fill}>
            <Animated.View style={[styles.fill, labelsStyle]}>
              <Labels {...labels} color="progress.labelOnFill" />
            </Animated.View>
          </Animated.View>
        </Animated.View>
        {sheenOn ? (
          <Animated.View style={[styles.band, { height }, sheenStyle]}>
            <LinearGradient
              colors={gradient.colors}
              locations={gradient.locations}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

type LabelsProps = {
  look: ChargeLook;
  left?: string;
  right?: string;
  center?: string;
  color: ThemeColor;
  motionReduced: boolean;
};

/**
 * One label layer; the base and the inverted layer draw the same one, pixel-aligned. A label cross-fades when what
 * it says changes kind ("Starting…" → "0.4 of 24.0 MB", "62%" → "Paused · 62%"); within a kind the digits change in
 * place, so the percent never flickers.
 */
function Labels({ look, left, right, center, color, motionReduced }: LabelsProps) {
  const leftKind = look === 'paused' || look === 'stopped' ? look : 'percent';
  const rightKind = look === 'running' || look === 'saving' ? 'bytes' : look;
  return (
    <LayoutAnimationConfig skipEntering skipExiting>
      {left ? (
        <Label key={`left:${leftKind}`} role="numeric.l" color={color} motionReduced={motionReduced} style={styles.left}>
          {left}
        </Label>
      ) : null}
      {right ? (
        <Label key={`right:${rightKind}`} role="numeric.m" color={color} motionReduced={motionReduced} style={styles.right}>
          {right}
        </Label>
      ) : null}
      {center ? (
        <Label key="center" role="headline" color={color} motionReduced={motionReduced} delay={SAVING.centerAt} style={styles.center}>
          {center}
        </Label>
      ) : null}
    </LayoutAnimationConfig>
  );
}

type LabelProps = {
  role: TypeRole;
  color: ThemeColor;
  motionReduced: boolean;
  delay?: number;
  style: StyleProp<ViewStyle>;
  children: string;
};

function Label({ role, color, motionReduced, delay = 0, style, children }: LabelProps) {
  const entering = motionReduced ? fadeIn(true) : FadeIn.duration(LABEL_SWAP).delay(delay).easing(easing.enter);
  return (
    <Animated.View entering={entering} exiting={fadeOut(motionReduced, SAVING.labelsOut)} style={style}>
      <Text role={role} color={color} numberOfLines={1}>
        {children}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  capsule: { ...StyleSheet.absoluteFill, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { ...StyleSheet.absoluteFill },
  clip: { ...StyleSheet.absoluteFill, borderRadius: radius.pill, overflow: 'hidden' },
  band: { position: 'absolute', top: 0, left: 0, width: CHARGE.sheenBand },
  left: { position: 'absolute', top: 0, bottom: 0, left: CHARGE.labelInset, justifyContent: 'center' },
  right: { position: 'absolute', top: 0, bottom: 0, right: CHARGE.labelInset, justifyContent: 'center' },
  center: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: CHARGE.labelInset,
    right: CHARGE.labelInset,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
