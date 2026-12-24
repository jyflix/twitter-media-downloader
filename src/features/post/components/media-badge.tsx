/**
 * What kind of media a picture stands for: a play glyph and the duration ("1:27") for a video, "GIF" for a GIF, nothing for
 * a photo. White on dark in both themes, since it sits on the picture.
 *
 * Its text stops growing at 1.4 times its size, so on iOS a long press shows it in the Large Content Viewer
 * (docs/DESIGN.md 12.3). Screen readers get the same facts from the element around it.
 */
import PlayIcon from 'lucide-react-native/icons/play';
import { type StyleProp, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';

import type { Media } from '@/engine/types';
import { useTheme } from '@/theme';
import { Text } from '@/ui';

import { playFits, typeBadge } from '../labels';

/** A size the shared Icon doesn't offer. */
const PLAY_SIZE = 12;
/** Between a small thumbnail's left edge and its badge. At the right the badge may reach the edge, as with "44:20". */
const INSET = 4;

export type MediaBadgeProps = {
  media: { readonly type: Media['type']; readonly durationMs?: number };
  /** On a thumbnail this wide. A duration of hours, or a large one, stands there alone, and shrinks if it has to. */
  thumb?: number;
  style?: StyleProp<ViewStyle>;
};

export function MediaBadge({ media, thumb, style }: MediaBadgeProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const badge = typeBadge(media);
  if (!badge) return null;
  const white = theme.fixed.player.text;
  const text = badge.kind === 'video' ? badge.duration : badge.text;
  const small = thumb !== undefined;
  const play = badge.kind === 'video' && !(small && text && !playFits(text, fontScale));

  return (
    <View
      style={[styles.badge, { backgroundColor: theme.fixed.media.badge }, small && { maxWidth: thumb - INSET }, style]}
      accessibilityShowsLargeContentViewer={Boolean(text)}
      accessibilityLargeContentTitle={text}
    >
      {play ? (
        <PlayIcon
          size={PLAY_SIZE}
          color={white}
          fill={white}
          strokeWidth={2}
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          // For the web. An Svg isn't a View, so on iOS and Android only the two above work.
          aria-hidden
        />
      ) : null}
      {text ? (
        <Text
          role={badge.kind === 'video' ? 'numeric.s' : 'micro'}
          color="fixed.player.text"
          numberOfLines={1}
          adjustsFontSizeToFit={small}
          style={styles.text}
        >
          {text}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minHeight: 22,
    borderRadius: 6,
    paddingHorizontal: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    alignSelf: 'flex-start',
  },
  text: { flexShrink: 1 },
});
