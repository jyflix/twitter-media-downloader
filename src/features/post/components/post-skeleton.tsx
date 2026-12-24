/**
 * The PostCard skeleton (docs/DESIGN.md 6.23), shown while a post resolves: the card's frame (radius 26, padding 12,
 * `bg.surface`, e1, the padding inside dark mode's edge as on the card) with its blocks. One shimmer drives them all
 * (`SkeletonGroup`); it is static with Reduce Motion.
 *
 * | Block | Size | Radius | Position |
 * |---|---|---|---|
 * | Avatar | 40 × 40 | circle | top-left |
 * | Name bar | 132 × 14 | 7 | x 52, y 4 |
 * | Handle bar | 84 × 12 | 6 | x 52, y 24 |
 * | Text bars | 100%, 92%, 64% × 12 | 6 | first at y 50, then every 21 |
 * | Hero | full width × max(190, W × 9 / 16) | 14 | 10 below the text |
 * | Stats bars | 2 × (44 × 12) | 6 | 10 below the hero, 12 apart |
 *
 * With `slow` (the screen sets it at 7 s, 9.1), "This is taking longer than usual. Your connection might be slow."
 * fades in under the hero bar, after a `wifi` 14. Screen readers hear one element, "Loading post", busy.
 */
import { useState } from 'react';
import { type LayoutChangeEvent, type StyleProp, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { EnteringView, fadeIn, Icon, Skeleton, SkeletonGroup, Text } from '@/ui';

import { CARD_PADDING, cardInset, HERO_MIN } from '../layout';
import { reflow } from './reflow';

/** A text line of the card: `postText` is 21 tall (3.2). */
const LINE = 21;
const TEXT_BARS = ['100%', '92%', '64%'] as const;

export type PostSkeletonProps = {
  /** Shows the slow-connection footnote under the hero (at 7 s). */
  slow?: boolean;
  /** The card's width when the screen knows it, for the first frame; the skeleton measures itself after that. */
  width?: number;
  style?: StyleProp<ViewStyle>;
};

export function PostSkeleton({ slow = false, width, style }: PostSkeletonProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const dimensions = useWindowDimensions();
  const [measured, setMeasured] = useState<number>();
  const cardWidth = width ?? Math.min(dimensions.width - 2 * theme.layout.margin, theme.layout.maxContent);
  const inner = measured ?? Math.max(0, cardWidth - 2 * CARD_PADDING);
  const heroHeight = Math.max(HERO_MIN, (inner * 9) / 16);
  const onHeroLayout = (event: LayoutChangeEvent) => setMeasured(event.nativeEvent.layout.width);

  return (
    <SkeletonGroup
      style={[
        styles.card,
        { backgroundColor: theme.colors.bg.surface },
        theme.elevation.e1,
        { padding: cardInset(theme.elevation.e1.borderWidth) },
        style,
      ]}
    >
      <View style={styles.header}>
        <Skeleton height={40} circle />
        <View style={styles.identity}>
          <Skeleton width={132} height={14} radius={7} />
          <Skeleton width={84} height={12} radius={6} />
        </View>
      </View>
      {TEXT_BARS.map((barWidth) => (
        <View key={barWidth} style={styles.line}>
          <Skeleton width={barWidth} height={12} radius={6} />
        </View>
      ))}
      <View onLayout={onHeroLayout} style={styles.hero}>
        <Skeleton height={heroHeight} radius={14} />
      </View>
      {slow ? (
        <EnteringView entering={fadeIn(motionReduced)} style={styles.slow}>
          <Icon name="wifi" size={14} color="text.secondary" style={styles.slowIcon} />
          <Text role="footnote" color="text.secondary" style={styles.slowText}>
            {t('post.skeleton.slow')}
          </Text>
        </EnteringView>
      ) : null}
      <Animated.View layout={reflow} style={styles.stats}>
        <Skeleton width={44} height={12} radius={6} />
        <Skeleton width={44} height={12} radius={6} />
      </Animated.View>
    </SkeletonGroup>
  );
}

const styles = StyleSheet.create({
  // The padding comes with the theme: 12 from the outer edge, inside dark mode's 1 pt edge too (`cardInset`, 6.7).
  card: { borderRadius: 26 },
  // The 40 pt header and the 10 under it: the text's first line starts at y 50.
  header: { height: 40, flexDirection: 'row', gap: 12, marginBottom: 10 },
  // Name bar at y 4, handle bar at y 24.
  identity: { paddingTop: 4, gap: 6 },
  line: { height: LINE },
  // The three lines end at y 113; the hero is 10 below.
  hero: { marginTop: 10 },
  slow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 10 },
  // Centers the 14 pt glyph on the footnote's 18 pt first line.
  slowIcon: { marginTop: 2 },
  slowText: { flexShrink: 1 },
  stats: { flexDirection: 'row', gap: 12, marginTop: 10 },
});
