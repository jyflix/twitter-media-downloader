/**
 * The sensitive cover (docs/DESIGN.md 6.9): for a post X marks as sensitive, the media shows blurred (the image
 * components take `covered`) under ink at 0.55, with a centered column: `eye-off` 24, "Sensitive content"
 * (`headline`), "X marked this post as sensitive" (`footnote`, white at 80%) and an S secondary-on-media **Show**.
 * Show fades the cover out (220; the 150 ms fade with Reduce Motion). Saving works without revealing.
 *
 * - `overlay` covers the hero or the grid it is placed in, and makes them taller when its column needs more room.
 * - `block` stands above a MediaList, whose 56 pt thumbnails blur on their own and whose rows stay usable.
 *
 * For screen readers the cover is one button: "Sensitive content. X marked this post as sensitive. Show" (12.1). On
 * iOS and Android that is the cover itself, with Show hidden inside it. The web can't group a View, so there Show is
 * that button, with the cover's label, and the title and body are hidden.
 */
import { Platform, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { Button, fadeOut, Icon, resolveFill, Text, WEB_HIDDEN } from '@/ui';

/** "Show fades the cover out (220)". */
const REVEAL_MS = 220;
/** The ink over the blurred image: rgba(11,12,15,0.55). */
const COVER_ALPHA = 0.55;
/** The body line: white at 80%. */
const BODY_ALPHA = 0.8;
/** Where Show, not the cover, is the button (see above). */
const SHOW_IS_BUTTON = Platform.OS === 'web';

export type SensitiveCoverProps = {
  onShow: () => void;
  /** Default `overlay`. */
  variant?: 'overlay' | 'block';
  style?: StyleProp<ViewStyle>;
};

export function SensitiveCover({ onShow, variant = 'overlay', style }: SensitiveCoverProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const title = t('post.sensitive.title');
  const body = t('post.sensitive.body');
  const show = t('post.sensitive.show');
  // "{title}. {body}" twice: the copy deck's card form, read as three sentences.
  const label = t('a11y.error.card', { title: t('a11y.error.card', { title, body }), body: show });

  return (
    <Animated.View
      exiting={fadeOut(motionReduced, REVEAL_MS)}
      accessible
      accessibilityRole={SHOW_IS_BUTTON ? undefined : 'button'}
      accessibilityLabel={SHOW_IS_BUTTON ? undefined : label}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'activate') onShow();
      }}
      style={[
        variant === 'overlay' ? styles.overlay : styles.block,
        { backgroundColor: resolveFill(theme, { color: 'fixed.brand.ink', alpha: variant === 'overlay' ? COVER_ALPHA : 1 }) },
        style,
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
  // In the flow of the hero or grid, which it fills. They take their height as a minimum, so at the largest text
  // sizes the column makes them taller rather than being clipped, Show included (3.2).
  overlay: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 16 },
  block: { borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 16, paddingVertical: 20 },
  center: { textAlign: 'center' },
  button: { marginTop: 8 },
});
