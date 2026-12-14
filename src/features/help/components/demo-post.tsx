/**
 * X's post in the illustration (docs/DESIGN.md 6.28.1): a stylized card with bars for the author, a video with a
 * play badge and the action row, ending in the platform's Share glyph (`share` on iOS, `share-2` on Android, 3.7).
 * The touch on Share lights a soft press circle behind it. No X logo, no bird and no X blue: neutral tokens only.
 */
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { useTheme } from '@/theme';
import { Icon, platformSide } from '@/ui';

import { trackAt } from '../loop';
import { POST, POST_PARTS } from '../scene';

export type DemoPostProps = { clock: SharedValue<number> };

const OTHER_ACTIONS = ['message-circle', 'repeat-2', 'heart'] as const;

export function DemoPost({ clock }: DemoPostProps) {
  const theme = useTheme();
  const { colors } = theme;
  const share = platformSide() === 'ios' ? 'share' : 'share-2';
  const hot = useAnimatedStyle(() => ({ opacity: trackAt('shareHot', clock.get()) }));

  return (
    <View style={[styles.card, { backgroundColor: colors.bg.surface, borderRadius: theme.radius.md }, theme.elevation.e1]}>
      <View style={[styles.avatar, { backgroundColor: colors.bg.pressed }]} />
      <View style={[styles.name, { backgroundColor: colors.line.border }]} />
      <View style={[styles.handle, { backgroundColor: colors.bg.pressed }]} />
      <View style={[styles.media, { backgroundColor: colors.bg.pressed, borderRadius: theme.radius.sm }]}>
        <View style={[styles.badge, { backgroundColor: theme.fixed.media.badge }]}>
          <Icon name="play" size={14} color="fixed.player.text" filled />
        </View>
      </View>
      {OTHER_ACTIONS.map((name, index) => (
        <Icon key={name} name={name} size={16} color="text.tertiary" style={[styles.action, { left: POST_PARTS.actionsX[index] }]} />
      ))}
      <Icon name={share} size={16} color="text.tertiary" style={[styles.action, { left: POST_PARTS.shareX }]} />
      <Animated.View style={[styles.hot, { backgroundColor: colors.accent.soft }, hot]}>
        <Icon name={share} size={16} color="accent.text" />
      </Animated.View>
    </View>
  );
}

const { avatar, glyph, hot: HOT } = POST_PARTS;

const styles = StyleSheet.create({
  card: { position: 'absolute', left: POST.x, top: POST.y, width: POST.width, height: POST.height, borderCurve: 'continuous' },
  avatar: {
    position: 'absolute',
    left: POST_PARTS.padding,
    top: POST_PARTS.padding,
    width: avatar,
    height: avatar,
    borderRadius: avatar / 2,
  },
  name: {
    position: 'absolute',
    left: POST_PARTS.name.x,
    top: POST_PARTS.name.y,
    width: POST_PARTS.name.width,
    height: POST_PARTS.name.height,
    borderRadius: 4,
  },
  handle: {
    position: 'absolute',
    left: POST_PARTS.handle.x,
    top: POST_PARTS.handle.y,
    width: POST_PARTS.handle.width,
    height: POST_PARTS.handle.height,
    borderRadius: 3,
  },
  media: {
    position: 'absolute',
    left: POST_PARTS.media.x,
    top: POST_PARTS.media.y,
    width: POST_PARTS.media.width,
    height: POST_PARTS.media.height,
    alignItems: 'center',
    justifyContent: 'center',
    borderCurve: 'continuous',
  },
  badge: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  action: { position: 'absolute', top: POST_PARTS.actionsY },
  hot: {
    position: 'absolute',
    left: POST_PARTS.shareX + glyph / 2 - HOT / 2,
    top: POST_PARTS.actionsY + glyph / 2 - HOT / 2,
    width: HOT,
    height: HOT,
    borderRadius: HOT / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
