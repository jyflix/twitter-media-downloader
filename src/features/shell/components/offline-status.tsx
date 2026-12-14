/**
 * OfflineStatus (docs/DESIGN.md 6.22, 7.8): the Save header's connection status, left of the help button. It lives in
 * the header's fixed 44 pt row, so its coming and going never moves the canvas.
 *
 * - **Offline**: a 28 pt pill on `status.warningContainer` with `wifi-off` 14 and "Offline" (`footnote` 600) in
 *   `status.warning`, while the OS reports no connection.
 * - **Back online**: `wifi` and "Back online" in `status.success` on `status.successContainer` for 1500 ms once the
 *   connection returns, then the pill leaves. The phases cross-fade (120) and the width follows with `spring.snappy`.
 * - **Motion** (4.3): it comes in with scale 0.8 → 1 and a fade (160, `ease.enter`) and leaves with scale 0.8 and a
 *   fade (120, `ease.exit`). The web preview and Reduce Motion use plain fades (4.5).
 * - **Large text**: from font scale 1.3 the glyph alone; the label stays for screen readers, and on iOS the Large
 *   Content Viewer shows it (12.3).
 * - **Accessibility**: one element read "Offline" or "Back online". Each change is announced once
 *   (`a11y.offline.off`, `a11y.offline.back`), only while Save is in front (12.2).
 */
import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { type EntryExitAnimationFunction, LayoutAnimationConfig, LinearTransition, withTiming } from 'react-native-reanimated';

import { t } from '@/copy';
import { useIsOffline } from '@/core/network';
import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { announce, easing, fadeIn, fadeOut, Icon, Text, WebLabel } from '@/ui';

import { initialOfflinePhase, nextOfflinePhase, type OfflinePhase, offlineCopy, showsOfflineLabel } from '../offline-status';

const HEIGHT = 28;
const ICON = 14;
/** The scale the pill grows from and shrinks to. */
const SMALL = 0.8;

const enter: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ scale: SMALL }] },
    animations: {
      opacity: withTiming(1, { duration: motion.dur.fast, easing: easing.enter }),
      transform: [{ scale: withTiming(1, { duration: motion.dur.fast, easing: easing.enter }) }],
    },
  };
};

const exit: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 1, transform: [{ scale: 1 }] },
    animations: {
      opacity: withTiming(0, { duration: motion.dur.micro, easing: easing.exit }),
      transform: [{ scale: withTiming(SMALL, { duration: motion.dur.micro, easing: easing.exit }) }],
    },
  };
};

// Custom entering and exiting worklets don't run on web, and a layout transition there can pin the pill in place:
// the web preview fades.
const WEB = Platform.OS === 'web';
const RESIZE = WEB
  ? undefined
  : LinearTransition.springify()
      .stiffness(motion.spring.snappy.stiffness)
      .damping(motion.spring.snappy.damping)
      .mass(motion.spring.snappy.mass);

export function OfflineStatus() {
  const motionReduced = useA11y((state) => state.motionReduced);
  const { fontScale } = useWindowDimensions();
  const focused = useIsFocused();
  const offline = useIsOffline();

  // The phase follows the OS's reports ("previous value" pattern), and "Back online" expires after its hold.
  const [phase, setPhase] = useState(() => initialOfflinePhase(offline));
  const [reported, setReported] = useState(offline);
  if (offline !== reported) {
    setReported(offline);
    setPhase(nextOfflinePhase(phase, { type: 'network', offline }));
  }
  useEffect(() => {
    if (phase !== 'back') return;
    const timer = setTimeout(() => setPhase((current) => nextOfflinePhase(current, { type: 'expire' })), motion.dur.backOnline);
    return () => clearTimeout(timer);
  }, [phase]);

  // Each change is spoken once, and only while Save is in front: a change behind a sheet stays quiet.
  const spoken = useRef<OfflinePhase | null>(phase);
  useEffect(() => {
    if (spoken.current === phase) return;
    spoken.current = phase;
    if (focused && phase) announce(t(offlineCopy(phase).announcement));
  }, [phase, focused]);

  const plain = WEB || motionReduced;
  return (
    <LayoutAnimationConfig skipEntering>
      {phase ? (
        <Animated.View
          key="status"
          entering={plain ? fadeIn(motionReduced) : enter}
          exiting={plain ? fadeOut(motionReduced) : exit}
          layout={motionReduced ? undefined : RESIZE}
        >
          <Phase phase={phase} withLabel={showsOfflineLabel(fontScale)} motionReduced={motionReduced} />
        </Animated.View>
      ) : null}
    </LayoutAnimationConfig>
  );
}

type PhaseProps = {
  phase: OfflinePhase;
  withLabel: boolean;
  motionReduced: boolean;
};

/** The pill for one phase; a change of phase cross-fades (120). */
function Phase({ phase, withLabel, motionReduced }: PhaseProps) {
  const theme = useTheme();
  const label = t(offlineCopy(phase).label);
  const offline = phase === 'offline';
  const ink = offline ? 'status.warning' : 'status.success';
  const fill = offline ? theme.colors.status.warningContainer : theme.colors.status.successContainer;
  return (
    <LayoutAnimationConfig skipEntering skipExiting>
      <Animated.View
        key={phase}
        entering={fadeIn(motionReduced, motion.dur.micro)}
        exiting={fadeOut(motionReduced, motion.dur.micro)}
        accessible
        accessibilityRole="text"
        accessibilityLabel={label}
        accessibilityShowsLargeContentViewer={!withLabel}
        accessibilityLargeContentTitle={label}
        style={[styles.pill, withLabel ? styles.withLabel : styles.glyphOnly, { backgroundColor: fill }]}
      >
        <WebLabel label={label} />
        <Icon name={offline ? 'wifi-off' : 'wifi'} size={ICON} color={ink} />
        {withLabel ? (
          <Text role="footnote" weight={600} color={ink} numberOfLines={1} aria-hidden style={styles.label}>
            {label}
          </Text>
        ) : null}
      </Animated.View>
    </LayoutAnimationConfig>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: HEIGHT,
    borderRadius: HEIGHT / 2,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  withLabel: { paddingLeft: 9, paddingRight: 11 },
  glyphOnly: { width: HEIGHT, justifyContent: 'center' },
  label: { flexShrink: 1 },
});
