/**
 * The 40 pt thumbnail of a DownloadCard row and a quality section (docs/DESIGN.md 6.14, 6.16): radius 8 on `bg.field`,
 * with the fallbacks of 9.8 (`film` or `image` in `text.tertiary` when there's no image or it fails). Decorative: the
 * row's label names the item. `children` draw on top, centered: the row's 20 pt ring while it downloads.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Media } from '@/engine/types';
import { thumbImage } from '@/features/post';
import { MediaImage } from '@/features/post/components/media-image';
import { LOCAL_IMAGES } from '@/features/post/local-images';
import { useTheme } from '@/theme';

const SIZE = 40;
const RADIUS = 8;

export type MediaThumbProps = {
  media: Media;
  /** Dims the image under an overlay, so a ring reads on any thumbnail. */
  veiled?: boolean;
  children?: ReactNode;
};

export function MediaThumb({ media, veiled = false, children }: MediaThumbProps) {
  const theme = useTheme();
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.thumb, { backgroundColor: theme.colors.bg.field }]}
    >
      <MediaImage media={media} source={thumbImage(media, LOCAL_IMAGES)} />
      {veiled ? <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.overlay.tileVeil }]} /> : null}
      {children ? <View style={styles.center}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  thumb: { width: SIZE, height: SIZE, borderRadius: RADIUS, overflow: 'hidden' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
