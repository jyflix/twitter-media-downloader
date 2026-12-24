/**
 * An `Animated.View` with an `entering` animation, which is sure to end up visible. Every entrance goes through here: the
 * lint doesn't let an `Animated.View` have one.
 *
 * On Android, Reanimated (4.7.1) mounts the view with opacity 0 and shows it with the animation's steps, which reach the
 * screen another way than React's views do. Steps that get there before the view are dropped. On a busy phone a fade of
 * 150 ms can be over by then, and the view would stay invisible for good: once the check on the emulator had a Save
 * button without a post. So when the entrance is over, React sets the opacity as well, which can't overtake the view.
 *
 * `style` must not have an opacity of its own.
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
  entered: { opacity: 1 },
});
