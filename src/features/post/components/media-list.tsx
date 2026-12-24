/**
 * What the PostCard shows in place of the MediaGrid at font scale 1.5 and up, or with a screen reader on (docs/DESIGN.md
 * 6.13): one row per item, with a thumbnail and its badge, the title "Video 1 · 1:27", the line "1080p · 24 MB" and a
 * check. The whole row toggles. Screen readers hear it as they hear a MediaTile.
 */
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { t } from '@/copy';
import type { Media, VideoVariant } from '@/engine/types';
import { useTheme } from '@/theme';
import { Pressable, Text } from '@/ui';

import { listDetail, listLabel, tileLabel } from '../labels';
import { LOCAL_IMAGES } from '../local-images';
import { isSelectable, thumbImage } from '../media';
import { MediaBadge } from './media-badge';
import { COVER_BLUR, MediaImage } from './media-image';
import { TileCheck } from './tile-check';

const THUMB = 56;
const ROW_MIN = 64;

export type MediaListProps = {
  media: readonly Media[];
  /** Whether rows toggle: the card is ready, before a save. */
  selecting: boolean;
  /** The selected 0-based positions; undefined to show no selection. */
  selected?: readonly number[];
  /** The variant each video will be saved in, for the detail line; the best one where missing. */
  variants?: readonly (VideoVariant | undefined)[];
  /** Under the sensitive cover: the thumbnails blur. */
  covered?: boolean;
  onToggle?: (position: number) => void;
  /** Drawn above the rows: the sensitive cover's `block`. */
  children?: ReactNode;
};

export function MediaList({ media, selecting, selected, variants, covered = false, onToggle, children }: MediaListProps) {
  return (
    <View style={styles.list}>
      {children}
      {media.map((item, position) => (
        <MediaRow
          key={item.key}
          media={item}
          position={position}
          total={media.length}
          selecting={selecting}
          checked={selected === undefined ? undefined : selected.includes(position)}
          variant={variants?.[position]}
          covered={covered}
          onToggle={onToggle}
        />
      ))}
    </View>
  );
}

type MediaRowProps = {
  media: Media;
  position: number;
  total: number;
  selecting: boolean;
  checked?: boolean;
  variant?: VideoVariant;
  covered: boolean;
  onToggle?: (position: number) => void;
};

function MediaRow({ media, position, total, selecting, checked, variant, covered, onToggle }: MediaRowProps) {
  const theme = useTheme();
  const available = isSelectable(media);
  const onPress = selecting && available && onToggle ? () => onToggle(position) : undefined;
  const detail = available ? listDetail(media, variant) : t('post.tile.unavailable');

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={tileLabel(media, position, total)}
      // Not `accessibilityState`, which React Native Web drops. React Native maps `aria-checked` to the same state.
      aria-checked={checked ?? false}
      disabled={!available}
      onPress={onPress}
      pressedBackground={onPress === undefined ? undefined : 'bg.pressed'}
      scale={false}
      ripple={onPress === undefined ? false : 'field'}
      focusable={onPress !== undefined}
      style={styles.row}
    >
      <View style={[styles.thumb, { backgroundColor: theme.colors.bg.field }]} accessibilityIgnoresInvertColors>
        <MediaImage media={media} source={thumbImage(media, LOCAL_IMAGES)} blurRadius={covered ? COVER_BLUR : undefined} />
        {available ? null : <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.overlay.tileVeil }]} />}
        <MediaBadge media={media} style={styles.badge} />
      </View>
      <View style={styles.text}>
        <Text role="callout" weight={600} color={available ? 'text.primary' : 'text.secondary'}>
          {listLabel(media, position)}
        </Text>
        {detail ? (
          <Text role="numeric.m" color="text.secondary">
            {detail}
          </Text>
        ) : null}
      </View>
      {selecting && available && checked !== undefined ? <TileCheck checked={checked} on="surface" /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  list: { gap: 4 },
  row: { minHeight: ROW_MIN, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4, borderRadius: 14 },
  thumb: { width: THUMB, height: THUMB, borderRadius: 10, overflow: 'hidden' },
  badge: { position: 'absolute', left: 4, bottom: 4 },
  text: { flex: 1, gap: 2 },
});
