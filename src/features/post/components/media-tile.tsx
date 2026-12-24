/**
 * One item of a MediaGrid, at the frame the grid gives it (docs/DESIGN.md 6.12).
 *
 * | State | Look | Tap |
 * |---|---|---|
 * | Selected | Filled check, top right | Toggles |
 * | Deselected | A veil over the image, under the type badge; empty check | Toggles |
 * | Unavailable (X withholds it) | Veil, `image-off` and "Unavailable", no check | Disabled |
 *
 * Tiles show no progress: from Save on, the downloads list takes the card's place.
 *
 * For screen readers a tile is a `checkbox`: "Video 2 of 4, 31 seconds", "GIF 3 of 4", "Photo 4 of 4, unavailable".
 */
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

import { t } from '@/copy';
import type { Media } from '@/engine/types';
import { useTheme } from '@/theme';
import { Icon, Pressable, Text } from '@/ui';

import { tileLabel } from '../labels';
import type { TileFrame } from '../layout';
import { LOCAL_IMAGES } from '../local-images';
import { isSelectable, mediaImages } from '../media';
import { MediaBadge } from './media-badge';
import { COVER_BLUR, MediaImage } from './media-image';
import { TileCheck } from './tile-check';

/** The badge and the check sit this far in from the tile's edges. */
const INSET = 8;

export type MediaTileProps = {
  media: Media;
  /** 0-based position in the post. */
  position: number;
  total: number;
  frame: TileFrame;
  /** Whether tiles toggle: the card is ready, before a save. */
  selecting: boolean;
  /** Whether the item is in the selection; undefined when the card shows none. */
  checked?: boolean;
  /** Under the sensitive cover. */
  covered?: boolean;
  onToggle?: (position: number) => void;
};

export function MediaTile({ media, position, total, frame, selecting, checked, covered = false, onToggle }: MediaTileProps) {
  const theme = useTheme();
  const images = mediaImages(media, LOCAL_IMAGES);
  const available = isSelectable(media);
  const veiled = !available || checked === false;
  const onPress = selecting && available && onToggle ? () => onToggle(position) : undefined;
  const gradient = theme.fixed.media.gradient;

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={tileLabel(media, position, total)}
      // Not `accessibilityState`, which React Native Web drops. React Native maps `aria-checked` to the same state.
      aria-checked={checked ?? false}
      accessibilityIgnoresInvertColors
      disabled={!available}
      onPress={onPress}
      scale={onPress !== undefined}
      ripple={onPress === undefined ? false : 'media'}
      focusable={onPress !== undefined}
      // The press animation owns backgroundColor, so the tile's fill goes through `background`, not `style`.
      background="bg.field"
      style={[styles.tile, { left: frame.left, top: frame.top, width: frame.width, height: frame.height }]}
    >
      <MediaImage
        media={media}
        source={images.source}
        placeholder={covered ? undefined : images.placeholder}
        blurRadius={covered ? COVER_BLUR : undefined}
      />
      {images.source && media.type !== 'photo' ? (
        <LinearGradient colors={gradient.colors} locations={gradient.locations} style={StyleSheet.absoluteFill} pointerEvents="none" />
      ) : null}
      {veiled ? <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.overlay.tileVeil }]} /> : null}
      {/* Over the veil, which would wash its white text out in the light theme. */}
      <MediaBadge media={media} style={styles.typeBadge} />
      {!available ? (
        // `text.primary` is the one text color that keeps a 4.5:1 contrast on the veil over any picture (3.1.4).
        <View style={styles.center}>
          <Icon name="image-off" size={24} color="text.primary" />
          <Text role="micro" color="text.primary">
            {t('post.tile.unavailable')}
          </Text>
        </View>
      ) : null}
      {selecting && available && checked !== undefined ? (
        <View style={styles.check}>
          <TileCheck checked={checked} on="media" />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: { position: 'absolute', borderRadius: 10, overflow: 'hidden' },
  typeBadge: { position: 'absolute', left: INSET, bottom: INSET },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 4 },
  check: { position: 'absolute', top: INSET, right: INSET },
});
