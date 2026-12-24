/**
 * A downloads-list row (docs/DESIGN.md 7.1): a card on `bg.surface` (e1, radius 26), at least 88 pt tall.
 *
 * ```
 * ┌───────────────────────────────────────────────────────────┐
 * │ ┌──────┐  Kai Moreno @kai                                  │
 * │ │ 64pt │  x.com/kai/status/123…                       [⤴]  │
 * │ └▶0:31─┘  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ 46%      │
 * └───────────────────────────────────────────────────────────┘
 * ```
 *
 * - **Thumbnail.** The item's poster, 64 pt, radius 14 (concentric with the card's 26 at 12 padding), with its type
 *   badge: a video's duration, "GIF".
 * - **Text.** The author's name (`subhead` 600) and @handle, with no profile picture; the post's link, which opens the
 *   post in X; then the state: a thin bar with the percent while it downloads, "Saved to Photos ·
 *   23 MB" once saved, or the transfers row's words. A new state cross-fades in.
 * - **Action.** A 44 pt IconButton: Share once saved, × while it runs, Retry once it failed. For a post with text,
 *   Share asks first: with the text as the caption, or the file only (`ShareMenu`). While the file goes to Photos
 *   there is none, and its room stays empty, so the bar keeps its length.
 * - **Removing.** A finished row leaves the list with a swipe to the left (native), a long press (everywhere), or the
 *   screen reader's Remove action, with the Undo bar. Photos keeps the file.
 * - **Accessibility.** The thumbnail and text read as one element, "Video from Kai Moreno, 46 percent" ("Video 2 of 3
 *   from …" for a post with several items, which only the label says), with the actions Open in X and Remove; the link
 *   and the button are their own elements too.
 */
import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { LayoutAnimationConfig, type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { copyFor, type Side } from '@/copy';
import { MediaBadge } from '@/features/post/components/media-badge';
import { MediaThumb } from '@/features/transfers/components/media-thumb';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { EnteringView, fadeIn, ICON_BUTTON, Icon, IconButton, Pressable, ProgressBar, Text } from '@/ui';

import { openPost, removeRows, runListAction, shareRow } from '../actions';
import type { ListRow, ListStatus } from '../list';
import { ShareMenu } from './share-menu';

/** The thumbnail's side. */
const THUMB = 64;
/** The card's padding, and its trailing padding beside the 44 pt button. */
const PADDING = 12;
const PADDING_END = 4;
/** The link line is 18 tall: 13 above and below make it a 44 pt target. */
const LINK_SLOP = { top: 13, bottom: 13, left: 4, right: 4 };
/** The width of the swipe's Remove panel. */
const SWIPE_PANEL = 96;
/** A long press this long takes the row off the list. */
const LONG_PRESS_MS = 450;

export type ListRowViewProps = {
  row: ListRow;
  side: Side;
};

export function ListRowView({ row, side }: ListRowViewProps) {
  const theme = useTheme();
  const { t } = copyFor(side);
  const edge = theme.elevation.e1.borderWidth ?? 0;
  const remove = () => removeRows([row], side, false);
  const actions = [
    { name: 'open', label: t('post.menu.openInX') },
    ...(row.removable ? [{ name: 'remove', label: t('transfers.action.remove') }] : []),
  ];

  const card = (
    <View
      style={[
        styles.card,
        theme.elevation.e1,
        {
          backgroundColor: theme.colors.bg.surface,
          borderRadius: theme.radius.card,
          padding: PADDING - edge,
          paddingRight: PADDING_END - edge,
        },
      ]}
    >
      <Pressable
        accessibilityLabel={row.accessibilityLabel}
        accessibilityActions={actions}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'open') openPost(row);
          else if (event.nativeEvent.actionName === 'remove') remove();
        }}
        onLongPress={row.removable ? remove : undefined}
        delayLongPress={LONG_PRESS_MS}
        ripple={false}
        scale={false}
        style={styles.body}
      >
        <View style={styles.thumb}>
          <MediaThumb media={row.media} size={THUMB} radius={theme.radius.md} />
          <MediaBadge media={row.media} style={styles.badge} />
        </View>
        <View style={styles.text}>
          <View style={styles.byline}>
            <Text role="subhead" weight={600} numberOfLines={1} style={styles.name}>
              {row.name}
            </Text>
            <Text role="footnote" color="text.tertiary" numberOfLines={1} style={styles.handle}>
              {row.handle}
            </Text>
          </View>
          <View style={styles.meta}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${t('post.menu.openInX')}, ${row.link}`}
              onPress={() => openPost(row)}
              hitSlop={LINK_SLOP}
              pressedOpacity={0.6}
              ripple={false}
              style={styles.link}
            >
              <Text role="footnote" color="text.link" numberOfLines={1}>
                {row.link}
              </Text>
            </Pressable>
          </View>
          <LayoutAnimationConfig skipEntering skipExiting>
            <StatusLine key={row.status.kind} status={row.status} />
          </LayoutAnimationConfig>
        </View>
      </Pressable>
      {row.action?.kind === 'share' && row.text ? (
        // A post with text: Share asks whether to send the text with the file.
        <ShareMenu
          type={row.media.type}
          icon={row.action.icon}
          accessibilityLabel={row.action.accessibilityLabel}
          side={side}
          onShare={(choice) => void shareRow(row, side, choice === 'withText')}
        />
      ) : row.action ? (
        <IconButton
          icon={row.action.icon}
          accessibilityLabel={row.action.accessibilityLabel}
          color={row.action.kind === 'cancel' ? 'text.secondary' : 'text.primary'}
          onPress={() => {
            if (row.action) runListAction(row, row.action.kind, side);
          }}
        />
      ) : (
        <View style={styles.noAction} />
      )}
    </View>
  );

  // The web preview has no swipe: the long press removes there.
  if (Platform.OS === 'web' || !row.removable) return card;
  return (
    <ReanimatedSwipeable
      friction={1.5}
      rightThreshold={SWIPE_PANEL / 2}
      overshootRight={false}
      onSwipeableWillOpen={remove}
      renderRightActions={(progress) => <RemovePanel progress={progress} label={t('transfers.action.remove')} radius={theme.radius.card} />}
      containerStyle={styles.swipeable}
    >
      {card}
    </ReanimatedSwipeable>
  );
}

/** The state under the link: the bar and percent, "Saved to Photos · 23 MB", or the row's words. */
function StatusLine({ status }: { status: ListStatus }) {
  const motionReduced = useA11y((state) => state.motionReduced);
  let content: ReactNode;
  switch (status.kind) {
    case 'progress':
      content = (
        <>
          <ProgressBar progress={status.progress} style={styles.bar} />
          <Text role="numeric.m" color="text.secondary" numberOfLines={1} style={styles.figure}>
            {status.text}
          </Text>
        </>
      );
      break;
    case 'saved':
      content = (
        <>
          <Icon name="circle-check" size={14} color="status.success" />
          <Text role="footnote" color="text.secondary" numberOfLines={1} style={styles.shrink}>
            {status.text}
          </Text>
        </>
      );
      break;
    case 'note':
      content = (
        <>
          {status.icon ? <Icon name={status.icon.name} size={14} color={status.icon.color} /> : null}
          <Text role="footnote" color={status.color} numberOfLines={1} style={styles.shrink}>
            {status.text}
          </Text>
        </>
      );
      break;
  }
  return (
    <EnteringView entering={fadeIn(motionReduced)} style={styles.status}>
      {content}
    </EnteringView>
  );
}

/** The swipe's panel: "Remove" in `status.onDanger` on `status.danger`, behind the card's trailing edge. */
function RemovePanel({ progress, label, radius }: { progress: SharedValue<number>; label: string; radius: number }) {
  const theme = useTheme();
  // Behind a closed row it would show as a red hairline around the card's rounded corners.
  const whileSwiped = useAnimatedStyle(() => ({ opacity: progress.get() > 0 ? 1 : 0 }));
  return (
    <Animated.View aria-hidden style={[styles.panel, { backgroundColor: theme.colors.status.danger, borderRadius: radius }, whileSwiped]}>
      <Text role="subhead" weight={600} color="status.onDanger">
        {label}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', minHeight: THUMB + 2 * PADDING },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: THUMB, height: THUMB },
  badge: { position: 'absolute', left: 4, bottom: 4 },
  text: { flex: 1, gap: 2, justifyContent: 'center' },
  byline: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  name: { flexShrink: 1 },
  handle: { flexShrink: 3 },
  meta: { flexDirection: 'row', alignItems: 'center', minHeight: 18 },
  link: { flexShrink: 1 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 18 },
  bar: { flex: 1, marginRight: 4 },
  figure: { flexShrink: 0, minWidth: 32, textAlign: 'right' },
  shrink: { flexShrink: 1 },
  noAction: { width: ICON_BUTTON.bare.size },
  // Clipped, as it is by default, the row would lose the card's shadow.
  swipeable: { overflow: 'visible' },
  panel: { width: SWIPE_PANEL, marginLeft: 8, alignItems: 'center', justifyContent: 'center' },
});
