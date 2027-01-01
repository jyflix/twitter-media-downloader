/**
 * A row of the History (docs/DESIGN.md 7.1), in the card of its day:
 *
 * ```
 * │ ┌────┐  Kai Moreno @kai                                    │
 * │ │    │  Video · 0:31 · 23 MB                         [⤴]  │
 * │ └────┘                                                     │
 * ```
 *
 * - A tap opens the post again, with this item selected.
 * - The button is Share, where there's a file to send: on Android the one in the Gallery, on an iPhone the one the app
 *   still has until it's closed. Without a file a chevron stands there, since the row can still open its post.
 * - It leaves with a swipe to the left, a long press, or the screen reader's Remove action.
 */
import { useEffect, useRef } from 'react';
import { type HostInstance, StyleSheet, View } from 'react-native';

import { copyFor, type Side } from '@/copy';
import { MediaThumb } from '@/features/transfers/components/media-thumb';
import { useTheme } from '@/theme';
import { focusOn, ICON_BUTTON, Icon, IconButton, Pressable, RETURN_FOCUS_DELAY_MS, Text } from '@/ui';

import { openPost, removeItems, shareItem } from '../actions';
import type { HistoryRow } from '../history';
import { SHARE_LABEL } from '../list';
import { Byline } from './byline';
import { ShareMenu } from './share-menu';
import { SwipeToRemove } from './swipe-to-remove';

const THUMB = 48;
/** How far the pressed fill stays inside the card, and the room around the row's content within it. */
const INSET = 4;
const PADDING = 8;
const GAP = 12;
/** Where the text starts, and the line between two rows. */
const TEXT_LEFT = INSET + PADDING + THUMB + GAP;
/** How long to press to take the row off the list, as on the downloads list. */
const LONG_PRESS_MS = 450;

export type HistoryRowViewProps = {
  row: HistoryRow;
  side: Side;
  /** Whether the row has a file to share. */
  shareable: boolean;
  /** Draws a hairline over the row. */
  separator: boolean;
  /** Takes a screen reader's focus, once the row has faded in. */
  takesFocus: boolean;
  onOpen: () => void;
};

export function HistoryRowView({ row, side, shareable, separator, takesFocus, onOpen }: HistoryRowViewProps) {
  const theme = useTheme();
  const { t } = copyFor(side);
  const { item } = row;
  const remove = () => removeItems([item], side, false);
  const icon = side === 'ios' ? 'share' : 'share-2';
  const shareLabel = t(SHARE_LABEL[item.type]);
  const body = useRef<HostInstance>(null);
  useEffect(() => {
    if (takesFocus) return focusOn(body, { delay: RETURN_FOCUS_DELAY_MS });
  }, [takesFocus]);

  return (
    <SwipeToRemove onRemove={remove}>
      <View style={[styles.row, { backgroundColor: theme.colors.bg.surface }]}>
        <Pressable
          ref={body}
          accessibilityRole="button"
          accessibilityLabel={row.accessibilityLabel}
          accessibilityHint={t('a11y.history.open')}
          accessibilityActions={[
            { name: 'openInX', label: t('post.menu.openInX') },
            { name: 'remove', label: t('transfers.action.remove') },
          ]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'openInX') openPost(item);
            else if (event.nativeEvent.actionName === 'remove') remove();
          }}
          onPress={onOpen}
          onLongPress={remove}
          delayLongPress={LONG_PRESS_MS}
          pressedBackground="bg.pressed"
          scale={false}
          style={[styles.body, { borderRadius: theme.radius.card - INSET }]}
        >
          <MediaThumb media={row.media} size={THUMB} radius={theme.radius.md} covered={item.sensitive} />
          <View style={styles.text}>
            <Byline name={row.name} handle={row.handle} />
            {/* On one line, but for large text. */}
            <Text role="footnote" color="text.secondary" numberOfLines={2}>
              {row.detail}
            </Text>
          </View>
          {shareable ? null : <Icon name="chevron-right" size={16} color="text.tertiary" />}
        </Pressable>
        {!shareable ? null : item.text ? (
          <ShareMenu
            type={item.type}
            icon={icon}
            accessibilityLabel={shareLabel}
            side={side}
            onShare={(choice) => void shareItem(item, side, choice === 'withText')}
          />
        ) : (
          <IconButton icon={icon} accessibilityLabel={shareLabel} color="text.primary" onPress={() => void shareItem(item, side)} />
        )}
        {separator ? <View style={[styles.hairline, { backgroundColor: theme.colors.line.separator }]} /> : null}
      </View>
    </SwipeToRemove>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', padding: INSET, minHeight: THUMB + 2 * (PADDING + INSET) },
  // Clips Android's ripple.
  body: {
    flex: 1,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: GAP,
    padding: PADDING,
    minHeight: ICON_BUTTON.bare.size,
    overflow: 'hidden',
  },
  text: { flex: 1, gap: 2 },
  hairline: { position: 'absolute', left: TEXT_LEFT, right: 0, top: 0, height: StyleSheet.hairlineWidth },
});
