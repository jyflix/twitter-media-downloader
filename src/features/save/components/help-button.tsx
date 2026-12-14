/**
 * The Save header's help button (docs/DESIGN.md 6.30, 6.5, 12.3): a 44 pt bare IconButton with `circle-help` 22,
 * "How to save from X", which opens /share-help. It feels alive, and stays calm.
 *
 * - **Cue** (../screen/help-cue.ts): the ? tilts (−14°, +10°, settling with `spring.pop`) and swells to 1.1 while a
 *   soft volt ring pulses out behind it (scale 0.6 → 1.9, fading, 1100 ms, `ease.standard`). Up to 3 times a launch
 *   until the how-to has been opened once (`helpSeen`, src/core/prefs.ts), then once a launch. Only on the calm idle
 *   screen with Save in front, never under Reduce Motion.
 * - **Press**: the button springs down to 0.84 (`spring.press`) and back (`spring.pop`) while the ? makes a quick
 *   quarter turn and springs home; the `tap` haptic; then the sheet opens. Under Reduce Motion only the pressed fill
 *   shows (4.5).
 * - It dismisses the keyboard first (11.10), remembers itself as the opener so focus returns here when the sheet
 *   closes (12.2), and marks the how-to as seen.
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { type HostInstance, Keyboard, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { t } from '@/copy';
import { haptics } from '@/core/haptics';
import { markHelpSeen, usePrefs } from '@/core/prefs';
import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { easing, IconButton, rememberOpener, withAlpha } from '@/ui';

import { type CueLaunch, cueAllowed, cuePlayed, NEW_LAUNCH, nextCueDelay, startVisit } from '../screen/help-cue';

const SIZE = 44;
const ICON = 22;
/** The ring starts just around the glyph. */
const RING = 30;
const RING_MS = 1100;
/** The glyph sits on the margin: half of the button's spare room around the 22 pt icon. */
const INSET = (SIZE - ICON) / 2;

/** What this launch has played: module state, so a remount never replays the cues. */
let launch: CueLaunch = NEW_LAUNCH;

export type HelpButtonProps = {
  /** The idle canvas is on screen with Save in front. */
  idle: boolean;
  keyboardUp: boolean;
  /** A save runs, on screen or in the background. */
  saving: boolean;
};

export function HelpButton({ idle, keyboardUp, saving }: HelpButtonProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const helpSeen = usePrefs((prefs) => prefs.helpSeen);
  const ready = usePrefs((prefs) => prefs.hydrated);
  const ref = useRef<HostInstance>(null);

  const tilt = useSharedValue(0);
  const scale = useSharedValue(1);
  const ring = useSharedValue(1);

  // Each return of the idle canvas is a new visit (help-cue.ts): React's "previous value" pattern, during render.
  const [cue, setCue] = useState(launch);
  const [wasIdle, setWasIdle] = useState(false);
  if (idle !== wasIdle) {
    setWasIdle(idle);
    if (idle) setCue(startVisit(cue));
  }
  // The launch outlives this button: a remount picks up where it left off.
  useEffect(() => {
    launch = cue;
  }, [cue]);

  // The next cue of this visit, re-armed after each one; the wait stops whenever the screen isn't calm.
  const allowed = cueAllowed({ idle, keyboardUp, saving, motionReduced, ready });
  useEffect(() => {
    if (!allowed) return;
    const delay = nextCueDelay(cue, helpSeen);
    if (delay === null) return;
    const timer = setTimeout(() => {
      tilt.set(
        withSequence(
          withTiming(-14, { duration: 180, easing: easing.standard }),
          withTiming(10, { duration: 200, easing: easing.inOut }),
          withSpring(0, motion.spring.pop),
        ),
      );
      scale.set(withSequence(withTiming(1.1, { duration: 180, easing: easing.enter }), withSpring(1, motion.spring.pop)));
      ring.set(withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: RING_MS, easing: easing.standard })));
      setCue(cuePlayed(cue));
    }, delay);
    return () => clearTimeout(timer);
  }, [allowed, helpSeen, cue, tilt, scale, ring]);

  const open = () => {
    haptics.tap();
    if (!motionReduced) {
      tilt.set(withSequence(withTiming(90, { duration: 140, easing: easing.standard }), withSpring(0, motion.spring.pop)));
    }
    Keyboard.dismiss();
    rememberOpener(ref);
    markHelpSeen();
    router.push('/share-help');
  };

  const buttonStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }, { rotate: `${tilt.get()}deg` }] }));
  const ringStyle = useAnimatedStyle(() => {
    const progress = ring.get();
    return { opacity: progress >= 1 ? 0 : 0.9 * (1 - progress), transform: [{ scale: 0.6 + 1.3 * progress }] };
  });

  // Volt on the light canvas needs a darker edge to read; on the dark one it carries itself.
  const volt = theme.fixed.brand.volt;
  const ringLook =
    theme.scheme === 'dark'
      ? { borderColor: withAlpha(volt, 0.9), backgroundColor: withAlpha(volt, 0.22) }
      : { borderColor: withAlpha(theme.colors.accent.text, 0.5), backgroundColor: withAlpha(volt, 0.55) };
  return (
    <View style={styles.slot}>
      <Animated.View aria-hidden pointerEvents="none" style={[styles.ring, ringLook, ringStyle]} />
      <Animated.View style={buttonStyle}>
        <IconButton
          ref={ref}
          icon="circle-help"
          iconSize={ICON}
          accessibilityLabel={t('a11y.save.help')}
          onPressIn={() => {
            if (!motionReduced) scale.set(withSpring(0.84, motion.spring.press));
          }}
          onPressOut={() => {
            if (!motionReduced) scale.set(withSpring(1, motion.spring.pop));
          }}
          onPress={open}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  slot: { width: SIZE, height: SIZE, marginRight: -INSET, alignItems: 'center', justifyContent: 'center' },
  ring: {
    position: 'absolute',
    width: RING,
    height: RING,
    left: (SIZE - RING) / 2,
    top: (SIZE - RING) / 2,
    borderRadius: RING / 2,
    borderWidth: 1.5,
  },
});
