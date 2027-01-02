/** The small square picture of a media item: in the quality sheet, the downloads list and the History. Hidden from screen readers. */
import { StyleSheet, View } from 'react-native';

import type { Media } from '@/engine/types';
import { thumbImage } from '@/features/post';
import { COVER_BLUR, MediaImage } from '@/features/post/components/media-image';
import { LOCAL_IMAGES } from '@/features/post/local-images';
import { useTheme } from '@/theme';

const SIZE = 40;
const RADIUS = 8;

export type MediaThumbProps = {
  media: Pick<Media, 'type' | 'key' | 'thumbnail'>;
  /** Default 40. */
  size?: number;
  /** Default 8. */
  radius?: number;
  /** Blurs the picture, of a post that X marks as sensitive. */
  covered?: boolean;
};

export function MediaThumb({ media, size = SIZE, radius = RADIUS, covered = false }: MediaThumbProps) {
  const theme = useTheme();
  return (
    <View
      accessible={false}
      // `aria-hidden` hides it on the web too, which drops React Native's own hiding props.
      aria-hidden
      accessibilityIgnoresInvertColors
      style={[styles.thumb, { width: size, height: size, borderRadius: radius, backgroundColor: theme.colors.bg.field }]}
    >
      <MediaImage media={media} source={thumbImage(media, LOCAL_IMAGES)} blurRadius={covered ? COVER_BLUR : undefined} />
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { overflow: 'hidden' },
});
