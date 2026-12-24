/**
 * The type badge of the hero, tiles and list thumbnails (docs/DESIGN.md 6.9, 6.12, 6.13): height 22, radius 6,
 * `media.badge`, padding 6. A video shows a filled `play` 12 and its duration ("1:27", `numeric.s`); a GIF shows
 * "GIF" (`micro`); a photo has none. White on its dark fill in every scheme.
 *
 * The text is capped at 1.4×, so iOS shows it in the Large Content Viewer on a long press (12.3). The element around
 * it carries the spoken label.
 */
import PlayIcon from 'lucide-react-native/icons/play';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import type { Media } from '@/engine/types';
import { useTheme } from '@/theme';
import { Text } from '@/ui';

import { typeBadge } from '../labels';

/** The play glyph is 12 pt here (6.9), a size the shared Icon doesn't offer. */
const PLAY_SIZE = 12;

export type MediaBadgeProps = {
  media: { readonly type: Media['type']; readonly durationMs?: number };
  style?: StyleProp<ViewStyle>;
};

export function MediaBadge({ media, style }: MediaBadgeProps) {
  const theme = useTheme();
  const badge = typeBadge(media);
  if (!badge) return null;
  const white = theme.fixed.player.text;
  const text = badge.kind === 'video' ? badge.duration : badge.text;

  return (
    <View
      style={[styles.badge, { backgroundColor: theme.fixed.media.badge }, style]}
      accessibilityShowsLargeContentViewer={Boolean(text)}
      accessibilityLargeContentTitle={text}
    >
      {badge.kind === 'video' ? (
        <PlayIcon
          size={PLAY_SIZE}
          color={white}
          fill={white}
          strokeWidth={2}
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          // The two above for iOS and Android, where an Svg is no View and `aria-hidden` isn't mapped; this for the web.
          aria-hidden
        />
      ) : null}
      {text ? (
        <Text role={badge.kind === 'video' ? 'numeric.s' : 'micro'} color="fixed.player.text">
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
});
