/**
 * The Link Lift (docs/DESIGN.md 6.2, 4.3 "Link detected"): while the SmartInput is blurred on a detected post, two
 * lines replace its raw text, because a TextInput can't truncate in the middle.
 *
 * - Line 1: "Post by @nasa" ("X post" for an `/i/status/` link or a short link) in `caption` 600, `text.primary`.
 * - Line 2: the link without its scheme in `footnote`, `text.secondary`, middle-truncated on one line.
 * - It fades in and rises 4 pt (`dur.fast`, `ease.enter`); a cross-fade of 150 with Reduce Motion (4.5).
 * - Decorative (12.1): the field under it keeps the link as its value, and taps go through to it.
 */
import { Platform, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import { FadeInUp } from 'react-native-reanimated';

import { motion } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { EnteringView, easing, fadeIn, fadeOut, Text } from '@/ui';

/** The lift's 4 pt rise. */
const RISE = 4;

export type LinkLiftProps = {
  /** "Post by @nasa". */
  title: string;
  /** "x.com/nasa/status/1867000000000004512". */
  link: string;
  style?: StyleProp<ViewStyle>;
};

export function LinkLift({ title, link, style }: LinkLiftProps) {
  const motionReduced = useA11y((state) => state.motionReduced);
  // On web, Reanimated ends an entering animation with initial values by pinning the view where it measured it
  // (position absolute, inline size): the lift would hang below the field. Web takes the plain fade.
  const entering =
    motionReduced || Platform.OS === 'web'
      ? fadeIn(motionReduced)
      : FadeInUp.duration(motion.dur.fast)
          .easing(easing.enter)
          .withInitialValues({ opacity: 0, transform: [{ translateY: RISE }] });
  return (
    <EnteringView
      entering={entering}
      exiting={fadeOut(motionReduced)}
      pointerEvents="none"
      accessible={false}
      aria-hidden
      style={[styles.lift, style]}
    >
      <Text role="caption" weight={600} numberOfLines={1}>
        {title}
      </Text>
      <Text role="footnote" color="text.secondary" numberOfLines={1} ellipsizeMode="middle">
        {link}
      </Text>
    </EnteringView>
  );
}

const styles = StyleSheet.create({
  lift: { justifyContent: 'center' },
});
