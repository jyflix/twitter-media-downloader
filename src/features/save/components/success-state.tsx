/**
 * The one-time line of the `done` canvas (docs/DESIGN.md 6.17, `OneTimeLine`), 12 pt under the PostCard at its width:
 * `bg.surface` with e1, radius 20, padding 12 × 14, at least 44 tall. A 16 pt icon, 10, then `footnote` in
 * `text.secondary` (2 lines at most), and for the tip a trailing S tertiary **Show me** that opens `/share-help`.
 *
 * | Line | After | Icon | Text |
 * |---|---|---|---|
 * | Privacy | The first save from a share | `shield-check`, `status.success` | "Saved privately. No account, no tracking." |
 * | Tip | The first save from a paste, a typed or a deep link | `share` (iOS) / `share-2` (Android) | "Next time, share straight from X. It's one tap." |
 *
 * The screen mounts it at D + 200, in the room the fit ladder kept at R (6.7); it fades in over 160 and out over 120
 * when the done state ends with the post still on screen (150 each with Reduce Motion).
 *
 * **Accessibility** (12.1): the text is one element, then **Show me**.
 */
import { router } from 'expo-router';
import { useRef } from 'react';
import { type HostInstance, Keyboard, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { BUTTON, Button, fadeIn, fadeOut, Icon, platformSide, rememberOpener, Text } from '@/ui';

import type { OneTimeLine } from '../machine';

export type SuccessStateProps = {
  line: OneTimeLine;
  style?: StyleProp<ViewStyle>;
};

export function SuccessState({ line, style }: SuccessStateProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const showMe = useRef<HostInstance>(null);
  const tip = line === 'tip';

  const openHelp = () => {
    Keyboard.dismiss();
    rememberOpener(showMe);
    router.push('/share-help');
  };

  return (
    <Animated.View
      entering={fadeIn(motionReduced, theme.motion.dur.fast)}
      exiting={fadeOut(motionReduced, theme.motion.dur.micro)}
      style={[styles.line, { backgroundColor: theme.colors.bg.surface }, theme.elevation.e1, style]}
    >
      <Icon
        name={tip ? (platformSide() === 'ios' ? 'share' : 'share-2') : 'shield-check'}
        size={16}
        color={tip ? 'text.secondary' : 'status.success'}
      />
      <View style={styles.text}>
        <Text role="footnote" color="text.secondary" numberOfLines={2}>
          {tip ? t('save.tip.text') : t('privacy.savedPrivately')}
        </Text>
      </View>
      {tip ? (
        <Button ref={showMe} variant="tertiary" size="S" label={t('save.tip.action')} onPress={openHelp} style={styles.action} />
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  line: {
    minHeight: 44,
    borderRadius: 20,
    borderCurve: 'continuous',
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  text: { flex: 1 },
  // Show me's label ends on the line's padding, as the text starts on it (its own padding hangs into the line's).
  action: { marginVertical: -12, marginRight: -BUTTON.S.paddingX },
});
