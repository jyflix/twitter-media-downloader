/**
 * MediaList (docs/DESIGN.md 6.13): the MediaGrid's stand-in at font scale 1.5 or with a screen reader on, one row
 * per item, at least 64 pt tall: a 56 pt thumbnail (radius 10) with its badge, the title "Video 1 · 1:27" (`callout`
 * 600), the line "1080p · ~24 MB" (`numeric.m`, `text.secondary`) and, at the trailing edge, a 26 pt check, or a
 * 20 pt ring during a transfer. The whole row toggles, or retries a failed item. Accessibility matches MediaTile.
 */
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { t } from '@/copy';
import type { Media, VideoVariant } from '@/engine/types';
import { useTheme } from '@/theme';
import { Icon, Pressable, ProgressRing, Text } from '@/ui';

import { listDetail, listLabel, tileLabel, tileLabelWithValue, tileValue } from '../labels';
import { LOCAL_IMAGES } from '../local-images';
import { type ItemTransfer, isSelectable, thumbImage } from '../media';
import { MediaBadge } from './media-badge';
import { MediaImage } from './media-image';
import { TileCheck } from './tile-check';

const THUMB = 56;
const ROW_MIN = 64;
/** The cover's blur (6.9). */
const COVER_BLUR = 40;

export type MediaListProps = {
  media: readonly Media[];
  /** Whether rows toggle: the card is ready, before a save. */
  selecting: boolean;
  /** The selected 0-based positions; undefined to show no selection. */
  selected?: readonly number[];
  transfers?: readonly (ItemTransfer | undefined)[];
  /** The variant each video will be saved in, for the detail line; the best one where missing. */
  variants?: readonly (VideoVariant | undefined)[];
  /** Under the sensitive cover: the thumbnails blur. */
  covered?: boolean;
  onToggle?: (position: number) => void;
  onRetry?: (position: number) => void;
  /** Drawn above the rows: the sensitive cover's `block`. */
  children?: ReactNode;
};

export function MediaList({
  media,
  selecting,
  selected,
  transfers,
  variants,
  covered = false,
  onToggle,
  onRetry,
  children,
}: MediaListProps) {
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
          transfer={transfers?.[position]}
          variant={variants?.[position]}
          covered={covered}
          onToggle={onToggle}
          onRetry={onRetry}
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
  transfer?: ItemTransfer;
  variant?: VideoVariant;
  covered: boolean;
  onToggle?: (position: number) => void;
  onRetry?: (position: number) => void;
};

function MediaRow({ media, position, total, selecting, checked, transfer, variant, covered, onToggle, onRetry }: MediaRowProps) {
  const theme = useTheme();
  const available = isSelectable(media);
  const status = transfer?.status;
  const toggles = selecting && available && transfer === undefined && onToggle !== undefined;
  const retries = status === 'failed' && onRetry !== undefined;
  const onPress = toggles ? () => onToggle(position) : retries ? () => onRetry(position) : undefined;
  const detail = available ? listDetail(media, variant) : t('post.tile.unavailable');
  const trailing = available ? trailingFor(selecting, checked, transfer) : null;
  const label = tileLabel(media, position, total);
  const value = tileValue(transfer);

  return (
    <Pressable
      accessibilityRole={status === 'failed' ? 'button' : 'checkbox'}
      // The web drops the value: there the label carries it.
      accessibilityLabel={Platform.OS === 'web' ? tileLabelWithValue(label, value) : label}
      accessibilityValue={transfer ? { text: value } : undefined}
      // `aria-checked` reaches React Native and React Native Web alike (web drops `accessibilityState`).
      aria-checked={status === 'failed' ? undefined : (checked ?? false)}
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
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </Pressable>
  );
}

/** The trailing mark: the 26 pt check while selecting, the 20 pt ring during a transfer (6.13). */
function trailingFor(selecting: boolean, checked: boolean | undefined, transfer: ItemTransfer | undefined): ReactNode {
  switch (transfer?.status) {
    case undefined:
      return selecting && checked !== undefined ? <TileCheck checked={checked} on="surface" /> : null;
    case 'queued':
      return <Icon name="clock" size={16} color="text.tertiary" />;
    case 'downloading':
    case 'paused':
      return <ProgressRing size={20} progress={transfer.progress} />;
    case 'saved':
      return <ProgressRing size={20} progress={1} done />;
    case 'failed':
      return <Icon name="rotate-ccw" size={20} color="status.danger" />;
  }
}

const styles = StyleSheet.create({
  list: { gap: 4 },
  row: { minHeight: ROW_MIN, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4, borderRadius: 14 },
  thumb: { width: THUMB, height: THUMB, borderRadius: 10, overflow: 'hidden' },
  badge: { position: 'absolute', left: 4, bottom: 4 },
  text: { flex: 1, gap: 2 },
  // As wide as the check, so rings and icons line up with it.
  trailing: { width: 26, alignItems: 'center' },
});
