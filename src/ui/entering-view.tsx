/**
 * An `Animated.View` with an `entering` animation, which is sure to end up visible. Every entrance goes through here: the
 * lint doesn't let an `Animated.View` have one.
 *
 * On Android, Reanimated mounts the view with opacity 0 and shows it with the animation's steps. The last one gets lost
 * when React updates the screen in the moment the animation ends (`cleanupCompletedAnimations` in its C++ code, still so
 * in 4.9.0). At 60 frames a second nobody sees that. On a busy phone the last step can be all there is of a fade of
 * 150 ms, and the view would stay invisible for good: once the check on the emulator had a Save button without a post.
 * So when the entrance is over, React puts the view at the entrance's end as well.
 *
 * `style` must not have an opacity or a transform of its own.
 */
import { type ComponentProps, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { withEnd } from './entrance';

export type EnteringViewProps = ComponentProps<typeof Animated.View>;

export function EnteringView({ entering, style, ...rest }: EnteringViewProps) {
  const [entered, setEntered] = useState(false);
  // An entrance plays once, when the view is mounted, so only the first one counts.
  const [entrance] = useState(() => (Platform.OS === 'android' && entering ? withEnd(entering, () => setEntered(true)) : entering));
  return <Animated.View {...rest} entering={entrance} style={entered ? [style, styles.entered] : style} />;
}

const styles = StyleSheet.create({
  entered: { opacity: 1, transform: [] },
});
