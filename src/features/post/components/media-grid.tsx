/**
 * MediaGrid (docs/DESIGN.md 6.10): two to four items in the post's order, index 1 at top-left. Two sit side by
 * side (taller when both are portrait), three put a 60% tile beside a column of two, four make a 2 × 2 grid; the
 * height stops at heroMax. Tiles have radius 10 and the grid clips to 14, so the outer corners are 14. At font scale
 * 1.5 or with a screen reader, the PostCard shows a MediaList instead.
 */
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Media } from '@/engine/types';

import { allPortrait, gridLayout } from '../layout';
import type { ItemTransfer } from '../media';
import { MediaTile } from './media-tile';
import { reflow } from './reflow';

export type MediaGridProps = {
  media: readonly Media[];
  /** The card's inner width. */
  width: number;
  heroMax: number;
  /** Whether tiles toggle: the card is ready, before a save. */
  selecting: boolean;
  /** The selected 0-based positions; undefined to show no selection. */
  selected?: readonly number[];
  /** Each position's part in a save. */
  transfers?: readonly (ItemTransfer | undefined)[];
  /** Under the sensitive cover. */
  covered?: boolean;
  onToggle?: (position: number) => void;
  onRetry?: (position: number) => void;
  /** Drawn over the tiles: the sensitive cover. */
  children?: ReactNode;
};

export function MediaGrid({
  media,
  width,
  heroMax,
  selecting,
  selected,
  transfers,
  covered = false,
  onToggle,
  onRetry,
  children,
}: MediaGridProps) {
  const layout = gridLayout(media.length, width, heroMax, allPortrait(media));

  return (
    // A minimum, as the hero's: the tiles are absolute, and only the sensitive cover's column can exceed it (3.2).
    <Animated.View layout={reflow} style={[styles.grid, { minHeight: layout.height }]}>
      {media.slice(0, layout.tiles.length).map((item, position) => (
        <MediaTile
          key={item.key}
          media={item}
          position={position}
          total={media.length}
          frame={layout.tiles[position]}
          selecting={selecting}
          checked={selected === undefined ? undefined : selected.includes(position)}
          transfer={transfers?.[position]}
          covered={covered}
          onToggle={onToggle}
          onRetry={onRetry}
        />
      ))}
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  grid: { borderRadius: 14, overflow: 'hidden' },
});
