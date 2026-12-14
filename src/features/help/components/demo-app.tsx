/**
 * X Video in the illustration (docs/DESIGN.md 6.28.1): the post that arrived on top, and the Dock below with its
 * link field and primary button. In the share pass the shared link has filled the field and the post is there; in
 * the copy pass both arrive after Paste: the field's idle link glyph turns into the detected `circle-check` (3.7) and
 * the post card rises in.
 */
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { useTheme } from '@/theme';
import { Icon } from '@/ui';

import { trackAt } from '../loop';
import { CARD, CARD_PARTS, DOCK, INPUT } from '../scene';
import { DemoPrimary } from './demo-primary';

export type DemoAppProps = { clock: SharedValue<number> };

export function DemoApp({ clock }: DemoAppProps) {
  const theme = useTheme();
  const { colors } = theme;

  const card = useAnimatedStyle(() => {
    const value = trackAt('card', clock.get());
    return { opacity: value, transform: [{ translateY: (1 - value) * 8 }] };
  });
  const empty = useAnimatedStyle(() => ({ opacity: 1 - trackAt('input', clock.get()) }));
  const filled = useAnimatedStyle(() => ({ opacity: trackAt('input', clock.get()) }));

  return (
    <>
      <Animated.View style={[styles.card, { backgroundColor: colors.bg.surface, borderRadius: theme.radius.md }, theme.elevation.e1, card]}>
        <View style={[styles.avatar, { backgroundColor: colors.bg.pressed }]} />
        <View style={[styles.name, { backgroundColor: colors.line.border }]} />
        <View style={[styles.handle, { backgroundColor: colors.bg.pressed }]} />
        <View style={[styles.thumb, { backgroundColor: colors.bg.pressed, borderRadius: theme.radius.xs }]}>
          <View style={[styles.badge, { backgroundColor: theme.fixed.media.badge }]}>
            <Icon name="play" size={14} color="fixed.player.text" filled />
          </View>
        </View>
      </Animated.View>
      <View style={[styles.dock, { backgroundColor: colors.bg.surface, borderRadius: theme.radius.xl }, theme.elevation.e2]}>
        <View style={[styles.input, { backgroundColor: colors.bg.field }]}>
          <Animated.View style={[styles.inputLayer, empty]}>
            <Icon name="link" size={16} color="text.tertiary" />
            <View style={[styles.placeholder, { backgroundColor: colors.line.border }]} />
          </Animated.View>
          <Animated.View style={[styles.inputLayer, filled]}>
            <Icon name="circle-check" size={16} color="status.success" />
            <View style={[styles.link, { backgroundColor: colors.line.strong }]} />
          </Animated.View>
        </View>
        <DemoPrimary clock={clock} />
      </View>
    </>
  );
}

const { avatar, name, handle, thumb } = CARD_PARTS;

const styles = StyleSheet.create({
  card: { position: 'absolute', left: CARD.x, top: CARD.y, width: CARD.width, height: CARD.height, borderCurve: 'continuous' },
  avatar: { position: 'absolute', left: avatar.x, top: avatar.y, width: avatar.size, height: avatar.size, borderRadius: avatar.size / 2 },
  name: { position: 'absolute', left: name.x, top: name.y, width: name.width, height: name.height, borderRadius: 3 },
  handle: { position: 'absolute', left: handle.x, top: handle.y, width: handle.width, height: handle.height, borderRadius: 2.5 },
  thumb: {
    position: 'absolute',
    left: thumb.x,
    top: thumb.y,
    width: thumb.width,
    height: thumb.height,
    alignItems: 'center',
    justifyContent: 'center',
    borderCurve: 'continuous',
  },
  badge: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  dock: { position: 'absolute', left: DOCK.x, top: DOCK.y, width: DOCK.width, height: DOCK.height, borderCurve: 'continuous' },
  input: { position: 'absolute', left: INPUT.x, top: INPUT.y, width: INPUT.width, height: INPUT.height, borderRadius: INPUT.height / 2 },
  inputLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
  },
  placeholder: { width: 110, height: 6, borderRadius: 3 },
  link: { width: 150, height: 6, borderRadius: 3 },
});
