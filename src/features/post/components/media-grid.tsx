/**
 * The media of a post with two to four items, in the post's order (docs/DESIGN.md 6.10): two side by side, one large
 * beside two stacked, or 2 × 2, with frames from `gridLayout()`. At large text sizes and with a screen reader on, the
 * PostCard shows a MediaList instead.
 */
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Media } from '@/engine/types';

import { allPortrait, gridLayout } from '../layout';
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
  /** Under the sensitive cover. */
  covered?: boolean;
  onToggle?: (position: number) => void;
  /** Drawn over the tiles: the sensitive cover. */
  children?: ReactNode;
};

export function MediaGrid({ media, width, heroMax, selecting, selected, covered = false, onToggle, children }: MediaGridProps) {
  const layout = gridLayout(media.length, width, heroMax, allPortrait(media));

  return (
    // A minimum: the tiles are absolute, and at the largest text sizes the sensitive cover's column needs more room.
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
          covered={covered}
          onToggle={onToggle}
        />
      ))}
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  grid: { borderRadius: 14, overflow: 'hidden' },
});
