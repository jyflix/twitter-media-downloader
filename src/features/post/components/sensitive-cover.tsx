/**
 * Hides the media of a post X marks as sensitive (docs/DESIGN.md 6.9): dark ink with "Sensitive content", why, and a
 * Show button. The blur under it is the media components' own (`covered`).
 *
 * - `overlay` covers the hero or the grid it is placed in.
 * - `block` stands above a MediaList, whose thumbnails blur and whose rows stay usable.
 *
 * For screen readers the cover is one button: "Sensitive content. X marked this post as sensitive. Show". On iOS and
 * Android that is the cover itself, with Show hidden inside it. A TalkBack double tap arrives as the `activate` action,
 * VoiceOver's as `onAccessibilityTap`: without that, VoiceOver taps the middle of the cover, where Show isn't. The web
 * can't group a View, so there Show is that button, with the cover's label, and the title and body are hidden.
 */
import { Platform, StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { Button, fadeOut, Icon, resolveFill, Text, WEB_HIDDEN } from '@/ui';

/** The fade-out after Show. */
const REVEAL_MS = 220;
/** How much ink covers the blurred image. */
const COVER_ALPHA = 0.55;
/** The body line's white. */
const BODY_ALPHA = 0.8;
/** Where Show, not the cover, is the button (see above). */
const SHOW_IS_BUTTON = Platform.OS === 'web';

export type SensitiveCoverProps = {
  onShow: () => void;
  /** Default `overlay`. */
  variant?: 'overlay' | 'block';
};

export function SensitiveCover({ onShow, variant = 'overlay' }: SensitiveCoverProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const title = t('post.sensitive.title');
  const body = t('post.sensitive.body');
  const show = t('post.sensitive.show');
  // "{title}. {body}" applied twice makes the three sentences.
  const label = t('a11y.error.card', { title: t('a11y.error.card', { title, body }), body: show });

  return (
    <Animated.View
      exiting={fadeOut(motionReduced, REVEAL_MS)}
      accessible
      accessibilityRole={SHOW_IS_BUTTON ? undefined : 'button'}
      accessibilityLabel={SHOW_IS_BUTTON ? undefined : label}
      accessibilityActions={Platform.OS === 'android' ? [{ name: 'activate' }] : undefined}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'activate') onShow();
      }}
      onAccessibilityTap={onShow}
      style={[
        variant === 'overlay' ? styles.overlay : styles.block,
        { backgroundColor: resolveFill(theme, { color: 'fixed.brand.ink', alpha: variant === 'overlay' ? COVER_ALPHA : 1 }) },
      ]}
    >
      <Icon name="eye-off" size={24} color="fixed.player.text" />
      <Text role="headline" color="fixed.player.text" style={styles.center} aria-hidden={WEB_HIDDEN}>
        {title}
      </Text>
      <Text
        role="footnote"
        style={[styles.center, { color: resolveFill(theme, { color: 'fixed.player.text', alpha: BODY_ALPHA }) }]}
        aria-hidden={WEB_HIDDEN}
      >
        {body}
      </Text>
      <Button
        label={show}
        variant="secondary"
        size="S"
        on="media"
        onPress={onShow}
        style={styles.button}
        accessibilityLabel={label}
        accessible={SHOW_IS_BUTTON}
        aria-hidden={SHOW_IS_BUTTON ? undefined : true}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // In the flow of the hero or grid, whose height is a minimum: at the largest text sizes the column makes them taller
  // instead of being clipped.
  overlay: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 16 },
  block: { borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 16, paddingVertical: 20 },
  center: { textAlign: 'center' },
  button: { marginTop: 8 },
});
