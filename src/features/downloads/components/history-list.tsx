/**
 * The History (docs/DESIGN.md 7.1), below the downloads on the Save screen: what was saved before this visit, one card per
 * day (../history.ts), with Clear in its header. After the last card a line says that all this stays on the device, and a
 * button leads to the tour, which an empty screen has under the brand mark.
 */
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { copyFor } from '@/copy';
import { haptics } from '@/core/haptics';
import { reflow } from '@/features/post/components/reflow';
import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { Button, EnteringView, fadeIn, fadeOut, Icon, platformSide, Text } from '@/ui';

import { removeItems } from '../actions';
import { historyDays, itemLink, PAGE } from '../history';
import { keepPlace, listPlace } from '../place';
import { useToday } from '../today';
import { useEarlierItems, useKeptKeys } from '../use-list';
import { HistoryRowView } from './history-row';
import { ListHeader } from './list-header';

const WEB = Platform.OS === 'web';

export type HistoryListProps = {
  /** Opens a post again, by its link. */
  onOpen: (link: string) => void;
  /** Opens the tour. */
  onTour: () => void;
};

export function HistoryList({ onOpen, onTour }: HistoryListProps) {
  const theme = useTheme();
  const side = platformSide();
  const { t } = copyFor(side);
  const motionReduced = useA11y((state) => state.motionReduced);
  const items = useEarlierItems();
  const kept = useKeptKeys();
  const today = useToday();
  const [shown, setShown] = useState(() => listPlace.shown);
  // The first row that Show more has brought. A screen reader goes on there, or the new rows would lie behind it.
  const [firstNew, setFirstNew] = useState<string>();
  if (items.length === 0) return null;

  const days = historyDays(items.slice(0, shown), today, side);
  const entering = fadeIn(motionReduced, motion.dur.base);
  const exiting = fadeOut(motionReduced, motion.dur.micro);
  const layout = WEB || motionReduced ? undefined : reflow;

  return (
    <Animated.View layout={layout}>
      <ListHeader title={t('history.title')} clearLabel={t('a11y.history.clear')} onClear={() => removeItems(items, side, true)} />
      {days.map((day) => (
        <EnteringView key={day.key} entering={entering} exiting={exiting} layout={layout} style={styles.day}>
          <Text
            role="footnote"
            weight={600}
            color="text.secondary"
            accessibilityRole="header"
            aria-level={3}
            accessibilityLabel={day.spokenTitle}
            style={styles.title}
          >
            {day.title}
          </Text>
          <Animated.View
            layout={layout}
            style={[theme.elevation.e1, { backgroundColor: theme.colors.bg.surface, borderRadius: theme.radius.card }]}
          >
            {/* What a swipe moves aside ends at the card's edge. The clip is a view of its own, or the card would lose its
                shadow, and it shrinks with the card, or it would cut off the rows that are still moving up. */}
            <Animated.View layout={layout} style={[styles.clip, { borderRadius: theme.radius.card }]}>
              {day.rows.map((row, index) => (
                <EnteringView key={row.id} entering={entering} exiting={exiting} layout={layout}>
                  <HistoryRowView
                    row={row}
                    side={side}
                    shareable={row.item.assetId !== undefined || kept.includes(row.id)}
                    separator={index > 0}
                    takesFocus={row.id === firstNew}
                    onOpen={() => onOpen(itemLink(row.item))}
                  />
                </EnteringView>
              ))}
            </Animated.View>
          </Animated.View>
        </EnteringView>
      ))}
      <Animated.View layout={layout} style={styles.foot}>
        {items.length > shown ? (
          <Button
            variant="secondary"
            size="S"
            on="canvas"
            label={t('history.showMore')}
            onPress={() => {
              haptics.tap();
              setFirstNew(items[shown]?.id);
              setShown(shown + PAGE);
              keepPlace({ shown: shown + PAGE });
            }}
          />
        ) : null}
        <View style={styles.private}>
          <Icon name="lock" size={14} color="text.tertiary" />
          <Text role="footnote" color="text.tertiary" balanced style={styles.shrink}>
            {t('history.private')}
          </Text>
        </View>
        <Button variant="tertiary" size="S" on="canvas" quiet icon="circle-help" label={t('tour.title')} onPress={onTour} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  day: { marginBottom: 12 },
  title: { marginBottom: 6, marginLeft: 12 },
  clip: { overflow: 'hidden' },
  foot: { alignItems: 'center', gap: 8, paddingTop: 8 },
  // With large text the lock stands above the words.
  private: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 6 },
  shrink: { flexShrink: 1 },
});
