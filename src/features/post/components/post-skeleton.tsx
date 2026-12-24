/**
 * The PostCard's outline while a post resolves (docs/DESIGN.md 6.23), with its blocks where the card has its avatar, name,
 * text, hero and stats. They shimmer together (`SkeletonGroup`), and stand still with Reduce Motion.
 *
 * After a while (`slow`) a line under the hero says that the connection might be slow. Screen readers hear one element,
 * "Loading post", busy.
 */
import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { EnteringView, fadeIn, Icon, Skeleton, SkeletonGroup, Text } from '@/ui';

import { CARD_PADDING, cardInset, HERO_MIN } from '../layout';
import { reflow } from './reflow';

/** The line height of the card's text (`postText`). */
const LINE = 21;
const TEXT_BARS = ['100%', '92%', '64%'] as const;

export type PostSkeletonProps = {
  /** Shows the slow-connection line. The screen decides when. */
  slow?: boolean;
  /** The card's width when the screen knows it, for the first frame; the skeleton measures itself after that. */
  width?: number;
};

export function PostSkeleton({ slow = false, width }: PostSkeletonProps) {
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
  card: { borderRadius: 26 },
  header: { height: 40, flexDirection: 'row', gap: 12, marginBottom: 10 },
  identity: { paddingTop: 4, gap: 6 },
  line: { height: LINE },
  hero: { marginTop: 10 },
  slow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 10 },
  // Centers the 14 pt glyph on the footnote's 18 pt first line.
  slowIcon: { marginTop: 2 },
  slowText: { flexShrink: 1 },
  stats: { flexDirection: 'row', gap: 12, marginTop: 10 },
});
