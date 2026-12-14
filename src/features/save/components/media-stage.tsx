/**
 * MediaStage (docs/DESIGN.md 7.1, 6.17): the canvas from the moment Save is tapped. The media being saved takes the
 * PostCard's place, without its avatar, name, text or stats (rules in ../screen/stage.ts).
 *
 * - **Frame.** Each item large, at its own aspect ratio, radius 24, on `bg.field`: its poster (`thumbnail.large` over
 *   `thumbnail.small`) while it saves, under `media.transfer` with the save's progress: `clock` while queued, a 64 pt
 *   ring with the percentage while it downloads, the ring with `pause` while paused, a retry disc once it failed.
 * - **Saved.** The overlay fades out and the saved file takes over: a video plays inline with the native controls, a
 *   GIF loops muted, a photo shows the file itself (./saved-player.tsx). The web preview keeps the poster.
 * - **Several items** page sideways, 12 apart, with a dot per item under them; the footer follows the page on screen.
 * - **Footer.** "Saved to Photos · 148 MB" (Gallery on Android; the size once measured) with `circle-check` in
 *   `status.success` once the whole save is done, and Share, which sends the item on screen, while its file is kept.
 *   Both fade in (160); the row's 48 pt are always kept, so nothing moves when they arrive. The Dock repeats neither.
 * - **Sensitive** media stays covered until Show, as on the PostCard (6.9); the player waits for it.
 * - **Accessibility.** Each poster is an image read "Video, 1 minute 27 seconds", with its progress as the value
 *   ("62 percent"), and ", saved" once saved; a playing file is the player's own element. Retry and Share are buttons
 *   ("Share video"). The confirmation is plain text, not a live region: the save flow announces the save, once, at
 *   D + 180 (12.2).
 */
import { type ReactNode, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { t } from '@/copy';
import { type DownloadJob, shareJob } from '@/core/downloads';
import { formatPercent } from '@/engine/format';
import type { Media, Post } from '@/engine/types';
import { MediaImage } from '@/features/post/components/media-image';
import { SensitiveCover } from '@/features/post/components/sensitive-cover';
import { mediaLabel, tileValue } from '@/features/post/labels';
import { LOCAL_IMAGES } from '@/features/post/local-images';
import { heroImages, type ItemTransfer } from '@/features/post/media';
import { typeWord } from '@/features/transfers/rows';
import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { Button, fadeIn, fadeOut, Icon, Pressable, ProgressRing, platformSide, Text, withAlpha } from '@/ui';

import { pageAt, STAGE, type StageItem, stageFrame, stageHeight, stageSavedSize } from '../screen/stage';
import { PLAYS_SAVED_FILES, SavedPlayer } from './saved-player';

/** Pages sit this far apart while they slide. */
const PAGE_GAP = 12;
/** The sensitive cover's blur (6.9). */
const COVER_BLUR = 40;
/** `clock` in white at 70% while queued (6.12). */
const CLOCK_ALPHA = 0.7;
/** "Share video", "Share GIF", "Share photo": the button's spoken label and Android's share-sheet title. */
const SHARE_LABEL = {
  video: 'success.shareTitle.video',
  gif: 'success.shareTitle.gif',
  photo: 'success.shareTitle.photo',
} as const;

export type MediaStageProps = {
  post: Post;
  items: readonly StageItem[];
  jobs: readonly DownloadJob[];
  /** The stage's width: the canvas's content width. */
  width: number;
  /** The tallest a frame may be (`stageRoom()`). */
  room: number;
  /** The whole save is done, and its moment has come (D + 200, 4.3): the confirmation shows. */
  saved: boolean;
  /** A failed item's retry disc (8.8), by its position in the post. */
  onRetry: (position: number) => void;
  /** Share: the item's kept file. */
  onShare: (job: DownloadJob) => void;
};

export function MediaStage({ post, items, jobs, width, room, saved, onRetry, onShare }: MediaStageProps) {
  const motionReduced = useA11y((state) => state.motionReduced);
  const [page, setPage] = useState(0);
  const [revealedPost, setRevealedPost] = useState<string>();
  const covered = post.sensitive && revealedPost !== post.id;
  const several = items.length > 1;
  const current = items[Math.min(page, items.length - 1)];
  const height = stageHeight(items, width, room);
  const shareable = current ? shareJob(jobs.filter((job) => job.media.key === current.media.key)) : undefined;
  const size = saved ? stageSavedSize(jobs) : undefined;

  const frameOf = (item: StageItem) => (
    <StageFrame
      item={item}
      job={jobs.find((job) => job.media.key === item.media.key)}
      width={width}
      room={room}
      covered={covered && item.media.available}
      motionReduced={motionReduced}
      onReveal={() => setRevealedPost(post.id)}
      onRetry={onRetry}
    />
  );

  return (
    <View style={{ width }}>
      {several ? (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={(event) => {
            const next = pageAt(event.nativeEvent.contentOffset.x, width + PAGE_GAP, items.length);
            if (next !== page) setPage(next);
          }}
          style={{ width: width + PAGE_GAP, marginRight: -PAGE_GAP }}
        >
          {items.map((item) => (
            <View key={item.media.key} style={[styles.page, { width: width + PAGE_GAP, height, paddingRight: PAGE_GAP }]}>
              {frameOf(item)}
            </View>
          ))}
        </ScrollView>
      ) : current ? (
        <View style={[styles.page, { height }]}>{frameOf(current)}</View>
      ) : null}
      {several ? <Dots count={items.length} active={Math.min(page, items.length - 1)} /> : null}
      <View style={styles.footer}>
        {saved ? (
          <Animated.View entering={fadeIn(motionReduced, motion.dur.fast)} style={styles.confirmation}>
            <Icon name="circle-check" size={20} color="status.success" />
            <Text role="callout" weight={600} numberOfLines={2} style={styles.confirmationText}>
              {size === undefined ? t('success.saved') : t('success.savedSize', { size })}
            </Text>
          </Animated.View>
        ) : (
          <View style={styles.confirmation} />
        )}
        {shareable ? (
          <Animated.View entering={fadeIn(motionReduced, motion.dur.fast)} exiting={fadeOut(motionReduced)}>
            <Button
              label={t('success.share')}
              accessibilityLabel={t(SHARE_LABEL[shareable.media.type])}
              variant="secondary"
              on="canvas"
              icon={platformSide() === 'ios' ? 'share' : 'share-2'}
              onPress={() => {
                // The share sheet never opens over the keyboard (11.10).
                Keyboard.dismiss();
                onShare(shareable);
              }}
            />
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

type StageFrameProps = {
  item: StageItem;
  job: DownloadJob | undefined;
  width: number;
  room: number;
  covered: boolean;
  motionReduced: boolean;
  onReveal: () => void;
  onRetry: (position: number) => void;
};

/** One item: its poster or saved file, at its aspect ratio, with the save's progress over it. */
function StageFrame({ item, job, width, room, covered, motionReduced, onReveal, onRetry }: StageFrameProps) {
  const theme = useTheme();
  const { media, transfer } = item;
  const frame = stageFrame(media.aspectRatio, width, room);
  const images = heroImages(media, LOCAL_IMAGES);
  const saved = transfer?.status === 'saved';
  // The saved file itself, once it is in Photos: never under the cover, and never on the web, where it is a stand-in.
  const file = saved && !covered && PLAYS_SAVED_FILES ? job?.fileUri : undefined;
  const label = mediaLabel(media, { saved });
  const value = tileValue(transfer);

  return (
    <View
      style={[styles.frame, { width: frame.width, height: frame.height, backgroundColor: theme.colors.bg.field }]}
      accessibilityIgnoresInvertColors
    >
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={label}
        accessibilityValue={value ? { text: value } : undefined}
        style={StyleSheet.absoluteFill}
      >
        <MediaImage
          media={media}
          source={file && media.type === 'photo' ? file : images.source}
          placeholder={covered ? undefined : images.placeholder}
          contentFit="cover"
          priority="high"
          blurRadius={covered ? COVER_BLUR : undefined}
          fade={!motionReduced}
          fallbackSize={28}
        />
      </View>
      {file && media.type !== 'photo' ? (
        <Animated.View entering={fadeIn(motionReduced, motion.dur.base)} style={StyleSheet.absoluteFill}>
          <SavedPlayer uri={file} kind={media.type} accessibilityLabel={label} />
        </Animated.View>
      ) : null}
      {transfer && !saved && !covered ? (
        <Progress transfer={transfer} media={media} motionReduced={motionReduced} onRetry={() => onRetry(item.position)} />
      ) : null}
      {covered ? <SensitiveCover onShow={onReveal} style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

type ProgressProps = {
  transfer: Exclude<ItemTransfer, { status: 'saved' }>;
  media: Media;
  motionReduced: boolean;
  onRetry: () => void;
};

/** The save's progress over the poster, on `media.transfer`; it fades out as the saved file takes over. */
function Progress({ transfer, media, motionReduced, onRetry }: ProgressProps) {
  const theme = useTheme();
  const white = theme.fixed.player.text;
  let center: ReactNode;
  switch (transfer.status) {
    case 'queued':
      center = <Icon name="clock" size={20} colorValue={withAlpha(white, CLOCK_ALPHA)} />;
      break;
    case 'downloading':
      center = (
        <ProgressRing size={64} tone="media" progress={transfer.progress}>
          <Text role="numeric.m" color="fixed.player.text" aria-hidden>
            {formatPercent(transfer.progress)}
          </Text>
        </ProgressRing>
      );
      break;
    case 'paused':
      center = (
        <ProgressRing size={64} tone="media" progress={transfer.progress}>
          <Icon name="pause" size={20} color="fixed.player.text" />
        </ProgressRing>
      );
      break;
    case 'failed':
      center = (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('a11y.card.retry', { type: typeWord(media.type, platformSide()), index: String(media.index) })}
          onPress={onRetry}
          background="status.danger"
          rippleRadius={RETRY / 2}
          style={styles.retry}
        >
          <Icon name="rotate-ccw" size={20} color="status.onDanger" />
        </Pressable>
      );
      break;
  }
  return (
    <Animated.View
      entering={fadeIn(motionReduced)}
      exiting={fadeOut(motionReduced, motion.dur.slow)}
      pointerEvents={transfer.status === 'failed' ? 'box-none' : 'none'}
      style={[styles.center, { backgroundColor: theme.fixed.media.transfer }]}
    >
      {center}
    </Animated.View>
  );
}

/** The retry disc. */
const RETRY = 48;

/** A dot per item; the one on screen is a 16 pt pill. Hidden from screen readers: each page is its own element. */
function Dots({ count, active }: { count: number; active: number }) {
  const theme = useTheme();
  return (
    <View aria-hidden style={styles.dots}>
      {Array.from({ length: count }, (_, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: the dots are positions, nothing else.
          key={index}
          style={[
            styles.dot,
            index === active
              ? { width: 16, backgroundColor: theme.colors.text.primary }
              : { backgroundColor: withAlpha(theme.colors.text.primary, 0.24) },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { alignItems: 'center', justifyContent: 'center' },
  frame: { borderRadius: STAGE.radius, borderCurve: 'continuous', overflow: 'hidden' },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  retry: { width: RETRY, height: RETRY, borderRadius: RETRY / 2, alignItems: 'center', justifyContent: 'center' },
  dots: { height: STAGE.dots, paddingTop: STAGE.dots - 6, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  footer: {
    height: STAGE.footer,
    paddingTop: STAGE.footer - 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  confirmation: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  confirmationText: { flexShrink: 1 },
});
