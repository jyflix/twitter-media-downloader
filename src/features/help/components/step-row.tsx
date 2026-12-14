/**
 * One numbered step of the How to save from X sheet (docs/DESIGN.md 6.28): a 24 pt number disc and one line of
 * `body` text. While the illustration shows the step, an `accent.soft` band lights the row and the disc turns
 * `accent.fill`, cross-fading with its neighbors on the illustration's clock.
 *
 * One screen-reader element (12.1): "Step 1 of 3. Tap Share on a post." On the web, which drops a View's grouping
 * and label, a WebLabel reads it and the visible parts are hidden from screen readers.
 */
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { useTheme } from '@/theme';
import { Text, WEB_HIDDEN, WebLabel } from '@/ui';

import type { GuideStep } from '../guide';
import { stepEmphasis } from '../loop';

export type StepRowProps = {
  step: GuideStep;
  clock: SharedValue<number>;
};

const DISC = 24;
/** The lit band reaches this far past the text column on each side. */
const BLEED = 8;

export function StepRow({ step, clock }: StepRowProps) {
  const theme = useTheme();
  const { colors } = theme;
  const id = step.id;
  const band = useAnimatedStyle(() => ({ opacity: stepEmphasis(id, clock.get()) }));
  const disc = useAnimatedStyle(() => ({ opacity: stepEmphasis(id, clock.get()) }));

  return (
    <View accessible accessibilityLabel={step.accessibilityLabel} style={styles.row}>
      <WebLabel label={step.accessibilityLabel} />
      <Animated.View aria-hidden style={[styles.band, { backgroundColor: colors.accent.soft, borderRadius: theme.radius.sm }, band]} />
      <View aria-hidden={WEB_HIDDEN} style={[styles.disc, { backgroundColor: colors.bg.field }]}>
        <Text role="numeric.m" color="text.secondary">
          {step.number}
        </Text>
        <Animated.View style={[styles.discLit, { backgroundColor: colors.accent.fill }, disc]}>
          <Text role="numeric.m" color="accent.on">
            {step.number}
          </Text>
        </Animated.View>
      </View>
      <Text aria-hidden={WEB_HIDDEN} style={styles.text}>
        {step.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 3, paddingHorizontal: BLEED, marginHorizontal: -BLEED },
  band: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderCurve: 'continuous' },
  disc: { minWidth: DISC, minHeight: DISC, paddingHorizontal: 4, borderRadius: DISC / 2, alignItems: 'center', justifyContent: 'center' },
  discLit: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: DISC / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, paddingTop: 1 },
});
