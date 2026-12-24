/**
 * The post while the user chooses what to save (docs/DESIGN.md 6.7), drawn from plain props: no store, no engine. From
 * Save on, the screen shows the downloads list instead.
 *
 * From the top: the header (avatar, name and badge, "@nasa · 2h") with the `•••` menu, "Replying to", the text, the media
 * (hero, grid or list) and the stats row. The fit level cuts the text shorter and hides "Replying to" and the stats row,
 * so that the card fits the screen. `../layout` works out the level from these same heights, gaps and paddings, so change
 * them there as well.
 *
 * - Tapping a text that is cut short shows all of it.
 * - A post X marks as sensitive keeps its media covered until Show. It can be saved without revealing it.
 * - Both belong to the post shown: a new post starts collapsed and covered.
 * - For screen readers the header and the text are one element, read in the post's language: "NASA, verified, at nasa, 2
 *   hours ago. {text}". Then come the menu, the media and the stats. The web ignores the label of a View, so there a
 *   `WebLabel` carries it and the visible parts are hidden.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { I18nManager, type LayoutChangeEvent, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { t } from '@/copy';
import { throwIfMockCrash } from '@/core/dev-aids';
import type { Post, VideoVariant } from '@/engine/types';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { Icon, Pressable, Text, WEB_HIDDEN, WebLabel, withAlpha } from '@/ui';

import { handleLine, headerLabel, isRightToLeft, replyingLine, speechLanguage, statsLabel, statsRow } from '../labels';
import { CARD_PADDING, cardInset, type FitLevel, HERO_CAP, mediaLayout, showsSecondaryRows, textLines } from '../layout';
import { MediaGrid } from './media-grid';
import { MediaHero } from './media-hero';
import { MediaList } from './media-list';
import { PostAvatar } from './post-avatar';
import { PostMenu, type PostMenuAction } from './post-menu';
import { reflow } from './reflow';
import { SensitiveCover } from './sensitive-cover';
import { VerificationBadge } from './verification-badge';

/** The fade from the text into "more", and the clear space before the word, about as wide as a space. */
const MORE_FADE = 24;
const MORE_GAP = 4;

export type PostCardProps = {
  post: Post;
  /** From `chooseFit()`. Default 1, the roomiest. */
  level?: FitLevel;
  /** The tallest the hero and the grid may be, from `chooseFit()`. */
  heroMax?: number;
  /** The card's width when the screen knows it, for the first frame; the card measures itself after that. */
  width?: number;
  /** Whether tiles and list rows toggle: the card is ready, before a save. */
  selecting?: boolean;
  /** The selected 0-based positions in `post.media`; undefined to show no selection. */
  selected?: readonly number[];
  /** The variant each video will be saved in, for the list's detail line. */
  variants?: readonly (VideoVariant | undefined)[];
  /** A tile or row was tapped while selecting. The screen plays the `select` haptic. */
  onToggle?: (position: number) => void;
  /** An item of the `•••` menu. Without it there is no menu. */
  onMenuAction?: (action: PostMenuAction) => void;
};

export function PostCard({
  post,
  level = 1,
  heroMax = HERO_CAP,
  width,
  selecting = false,
  selected,
  variants,
  onToggle,
  onMenuAction,
}: PostCardProps) {
  // Mock builds have a post that crashes here on purpose, to show the crash screen.
  throwIfMockCrash(post);
  const theme = useTheme();
  const dimensions = useWindowDimensions();
  const screenReader = useA11y((state) => state.screenReader);
  // Relative times ("2h") count from when the card appeared.
  const [now] = useState(Date.now);
  const [measured, setMeasured] = useState<number>();
  const [expandedPost, setExpandedPost] = useState<string>();
  const [revealedPost, setRevealedPost] = useState<string>();

  const fontScale = dimensions.fontScale;
  const secondary = showsSecondaryRows(level);
  const author = post.author;
  const text = post.text.trim();
  const replying = secondary && Boolean(post.replyingTo);
  const stats = secondary ? statsRow(post, now) : undefined;
  const cardWidth = width ?? Math.min(dimensions.width - 2 * theme.layout.margin, theme.layout.maxContent);
  const inner = measured ?? Math.max(0, cardWidth - 2 * CARD_PADDING);
  const padding = cardInset(theme.elevation.e1.borderWidth);
  // The menu's offsets count from inside the border (dark mode has one), so take its width off, as the padding does.
  const edge = CARD_PADDING - padding;
  const header = headerLabel(post, now, { replying });
  const spokenStats = stats ? statsLabel(post, now) : undefined;
  const kind = mediaLayout(post.media.length, fontScale, screenReader);
  const covered = post.sensitive && post.media.some((media) => media.available) && revealedPost !== post.id;
  const cover = covered ? <SensitiveCover variant={kind === 'list' ? 'block' : 'overlay'} onShow={() => setRevealedPost(post.id)} /> : null;
  const onMediaLayout = (event: LayoutChangeEvent) => setMeasured(event.nativeEvent.layout.width);

  return (
    <Animated.View layout={reflow} style={[styles.card, { backgroundColor: theme.colors.bg.surface }, theme.elevation.e1, { padding }]}>
      <View accessible accessibilityLabel={header} accessibilityLanguage={speechLanguage(post.lang)}>
        <WebLabel label={header} />
        <View style={styles.header} aria-hidden={WEB_HIDDEN}>
          <PostAvatar author={author} />
          <View style={[styles.identity, onMenuAction ? styles.besideMenu : null]}>
            <View style={styles.nameRow}>
              <Text role="name" numberOfLines={1} style={styles.name}>
                {author.name}
              </Text>
              {author.verified ? <VerificationBadge kind={author.verified} /> : null}
            </View>
            <Text role="footnote" color="text.secondary" numberOfLines={1}>
              {handleLine(author.handle, post.createdAt, now)}
            </Text>
          </View>
        </View>
        {replying && post.replyingTo ? (
          <Text role="footnote" color="text.secondary" numberOfLines={1} style={styles.reply} aria-hidden={WEB_HIDDEN}>
            {replyingLine(post.replyingTo)}
          </Text>
        ) : null}
        {text ? (
          <PostText
            text={text}
            lines={textLines(level, fontScale)}
            // A post of text only shows all of it: the text is what it holds, and Copy text copies it whole.
            expanded={kind === 'none' || expandedPost === post.id}
            onExpand={() => setExpandedPost(post.id)}
          />
        ) : null}
      </View>
      {onMenuAction ? <PostMenu onAction={onMenuAction} style={[styles.menu, { top: CARD_PADDING - 2 - edge, right: 2 - edge }]} /> : null}
      {kind === 'none' ? null : (
        <Animated.View layout={reflow} onLayout={onMediaLayout}>
          {kind === 'hero' ? (
            <MediaHero media={post.media[0]} width={inner} heroMax={heroMax} covered={covered}>
              {cover}
            </MediaHero>
          ) : kind === 'grid' ? (
            <MediaGrid
              media={post.media}
              width={inner}
              heroMax={heroMax}
              selecting={selecting}
              selected={selected}
              covered={covered}
              onToggle={onToggle}
            >
              {cover}
            </MediaGrid>
          ) : (
            <MediaList
              media={post.media}
              selecting={selecting}
              selected={selected}
              variants={variants}
              covered={covered}
              onToggle={onToggle}
            >
              {cover}
            </MediaList>
          )}
        </Animated.View>
      )}
      {stats ? (
        // Without media, the margin under the text is gap enough.
        <Animated.View
          layout={reflow}
          accessible
          accessibilityLabel={spokenStats}
          style={[styles.stats, kind !== 'none' && styles.afterMedia]}
        >
          <WebLabel label={spokenStats} />
          {stats.likes ? <Stat icon="heart" value={stats.likes} /> : null}
          {stats.replies ? <Stat icon="message-circle" value={stats.replies} /> : null}
          {stats.date ? (
            <View style={styles.stat} aria-hidden={WEB_HIDDEN}>
              {stats.likes || stats.replies ? <View style={[styles.dot, { backgroundColor: theme.colors.text.tertiary }]} /> : null}
              <Text role="numeric.m" color="text.tertiary">
                {stats.date}
              </Text>
            </View>
          ) : null}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

function Stat({ icon, value }: { icon: 'heart' | 'message-circle'; value: string }) {
  return (
    <View style={styles.stat} aria-hidden={WEB_HIDDEN}>
      <Icon name={icon} size={14} color="text.tertiary" />
      <Text role="numeric.m" color="text.tertiary">
        {value}
      </Text>
    </View>
  );
}

type PostTextProps = {
  text: string;
  /** `numberOfLines` while collapsed. */
  lines: number;
  expanded: boolean;
  onExpand: () => void;
};

/**
 * The post text, cut to `lines` with "more" at the end of the last line when it doesn't fit. Whether it fits comes
 * from a hidden, uncut copy laid out at the same width: the web has no `onTextLayout` to ask.
 * Screen readers get the whole text through the header's label, so "more" is hidden from them.
 */
function PostText({ text, lines, expanded, onExpand }: PostTextProps) {
  const theme = useTheme();
  const [shownHeight, setShownHeight] = useState(0);
  const [fullHeight, setFullHeight] = useState(0);
  const cut = !expanded && fullHeight > shownHeight + 1;
  const surface = theme.colors.bg.surface;
  // "more" covers the end of the last line: its left end in Arabic or Hebrew. On a phone set to such a language, React
  // Native swaps left and right in styles by itself, but not in the gradient.
  const endsLeft = isRightToLeft(text);
  const flipped = endsLeft !== I18nManager.isRTL;

  return (
    <Animated.View layout={reflow} style={styles.text}>
      <Pressable
        onPress={cut ? onExpand : undefined}
        disabled={!cut}
        accessible={false}
        aria-hidden
        focusable={false}
        ripple={false}
        focusRing={false}
      >
        <Text
          role="postText"
          numberOfLines={expanded ? undefined : lines}
          onLayout={(event) => setShownHeight(event.nativeEvent.layout.height)}
        >
          {text}
        </Text>
        {cut ? (
          <View style={[styles.more, flipped ? styles.moreLeft : styles.moreRight]} pointerEvents="none">
            <LinearGradient
              colors={[withAlpha(surface, 0), surface]}
              start={{ x: endsLeft ? 1 : 0, y: 0 }}
              end={{ x: endsLeft ? 0 : 1, y: 0 }}
              style={styles.moreFade}
            />
            <View style={[flipped ? styles.moreWordLeft : styles.moreWordRight, { backgroundColor: surface }]}>
              <Text role="postText" weight={600}>
                {t('post.more')}
              </Text>
            </View>
          </View>
        ) : null}
      </Pressable>
      {expanded ? null : (
        // `aria-hidden` rather than the native hiding props, so web screen readers skip the copy too.
        <View style={styles.measure} pointerEvents="none" aria-hidden>
          <Text role="postText" onLayout={(event) => setFullHeight(event.nativeEvent.layout.height)} style={styles.uncut}>
            {text}
          </Text>
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 26 },
  header: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  identity: { flex: 1, justifyContent: 'center' },
  // Leaves the top-right corner to the 44 pt `•••`.
  besideMenu: { paddingRight: 34 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  name: { flexShrink: 1 },
  reply: { marginBottom: 8 },
  text: { marginBottom: 10 },
  more: { position: 'absolute', bottom: 0 },
  moreRight: { right: 0, flexDirection: 'row' },
  moreLeft: { left: 0, flexDirection: 'row-reverse' },
  moreFade: { width: MORE_FADE },
  moreWordRight: { paddingLeft: MORE_GAP },
  moreWordLeft: { paddingRight: MORE_GAP },
  // The uncut copy: laid out at the text's width, clipped to nothing so it never takes space or scrolls.
  measure: { position: 'absolute', left: 0, right: 0, top: 0, height: 0, overflow: 'hidden', opacity: 0 },
  // Out of its box's flow: in it, iOS and Android would never measure the text taller than the box, which is 0.
  uncut: { position: 'absolute', left: 0, right: 0, top: 0 },
  // Centers the 44 pt target on the 40 pt header; the top and right offsets come with the card's edge.
  menu: { position: 'absolute' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, rowGap: 4 },
  afterMedia: { marginTop: 10 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 3, height: 3, borderRadius: 1.5 },
});
