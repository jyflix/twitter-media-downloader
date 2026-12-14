/**
 * The OfflineBanner (docs/DESIGN.md 6.22, 7.8, 8.1): a pill in the flow at the top of the Save canvas or the Library
 * list, centered, never floating. Height 32, radius 16, `bg.inverse` (never glass), padding 12, at most 560 − 32 wide.
 *
 * - Offline: `wifi-off` 16 and "You're offline" (`footnote` 600) then " · Saves continue when you're back"
 *   (`footnote`, `text.onInverseSecondary`). Large text wraps the second part and the pill grows.
 * - Back online: `wifi` 16 in the other scheme's `status.success` (it sits on the inverse ink) and "Back online",
 *   for 1500 ms.
 * - `hidden`: one offline message per screen. Save hides it while the offline ErrorCard or the offline pause notice
 *   shows; it returns when they leave, if the phone is still offline.
 * - Motion (4.3): enters with translateY −8 → 0 and a fade (160, `ease.enter`), cross-fades to "Back online" (120),
 *   leaves with a fade and −8 (160). Reduce Motion: 150 ms fades. The parent reflows the content below.
 * - It announces each change (`a11y.offline.off`, `a11y.offline.back`) only while it is visible on the focused screen,
 *   so the Save and Library banners never both speak.
 */
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Animated, { type EntryExitAnimationFunction, LayoutAnimationConfig, withTiming } from 'react-native-reanimated';

import { copyFor } from '@/copy';
import { useIsOffline } from '@/core/network';
import { motion, paletteFor, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { palettes } from '@/theme/colors';
import { announce, easing, fadeIn, fadeOut, Icon, platformSide, Text } from '@/ui';

const HEIGHT = 32;

const enter: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 0, transform: [{ translateY: -8 }] },
    animations: {
      opacity: withTiming(1, { duration: motion.dur.fast, easing: easing.enter }),
      transform: [{ translateY: withTiming(0, { duration: motion.dur.fast, easing: easing.enter }) }],
    },
  };
};

const exit: EntryExitAnimationFunction = () => {
  'worklet';
  return {
    initialValues: { opacity: 1, transform: [{ translateY: 0 }] },
    animations: {
      opacity: withTiming(0, { duration: motion.dur.fast, easing: easing.exit }),
      transform: [{ translateY: withTiming(-8, { duration: motion.dur.fast, easing: easing.exit }) }],
    },
  };
};

// Reanimated on web runs only its presets, and takes a view whose preset has initial values out of the flow when it
// ends: the web preview fades in and out without the 8 pt drop.
const ENTER = Platform.OS === 'web' ? fadeIn(false) : enter;
const EXIT = Platform.OS === 'web' ? fadeOut(false, motion.dur.fast) : exit;

export type OfflineBannerProps = {
  /** Another offline message shows on the screen (8.1). */
  hidden?: boolean;
};

export function OfflineBanner({ hidden = false }: OfflineBannerProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const highContrast = useA11y((state) => state.highContrast);
  const focused = useIsFocused();
  const offline = useIsOffline();
  const { t } = copyFor(platformSide());

  // "Back online" starts when the connection returns and holds 1500 ms.
  const [wasOffline, setWasOffline] = useState(offline);
  const [back, setBack] = useState(false);
  if (offline !== wasOffline) {
    setWasOffline(offline);
    setBack(!offline);
  }
  useEffect(() => {
    if (!back) return;
    const timer = setTimeout(() => setBack(false), motion.dur.backOnline);
    return () => clearTimeout(timer);
  }, [back]);

  const phase = offline ? 'offline' : back ? 'back' : undefined;
  const shown = phase !== undefined && !hidden;
  const message = phase === 'offline' ? t('a11y.offline.off') : t('a11y.offline.back');

  useEffect(() => {
    if (shown && focused) announce(message);
  }, [shown, focused, message]);

  if (!shown) return null;

  // The banner sits on the inverse ink, so "Back online" takes the other scheme's success green (6.22).
  const success = palettes[paletteFor(theme.scheme === 'dark' ? 'light' : 'dark', highContrast)].status.success;
  return (
    <Animated.View
      entering={motionReduced ? fadeIn(true) : ENTER}
      exiting={motionReduced ? fadeOut(true) : EXIT}
      style={[styles.pill, { backgroundColor: theme.colors.bg.inverse, maxWidth: theme.layout.maxContent - 32 }]}
    >
      <LayoutAnimationConfig skipEntering skipExiting>
        <Animated.View
          key={phase}
          entering={fadeIn(motionReduced, motion.dur.micro)}
          exiting={fadeOut(motionReduced, motion.dur.micro)}
          style={styles.row}
          accessible
          accessibilityLabel={message}
        >
          {phase === 'offline' ? (
            <>
              <Icon name="wifi-off" size={16} color="text.onInverse" />
              <Text role="footnote" weight={600} color="text.onInverse" style={styles.text}>
                {t('offline.title')}
                <Text role="footnote" color="text.onInverseSecondary">
                  {t('offline.detail')}
                </Text>
              </Text>
            </>
          ) : (
            <>
              <Icon name="wifi" size={16} colorValue={success} />
              <Text role="footnote" weight={600} color="text.onInverse" style={styles.text}>
                {t('offline.back')}
              </Text>
            </>
          )}
        </Animated.View>
      </LayoutAnimationConfig>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'center',
    minHeight: HEIGHT,
    borderRadius: HEIGHT / 2,
    paddingHorizontal: 12,
    paddingVertical: 7,
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  text: { flexShrink: 1 },
});
