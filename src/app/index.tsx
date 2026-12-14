/**
 * Save (docs/DESIGN.md 7.1, 2.5), the app's one screen: paste or share an X link, see the post, save it. Shares and
 * deep links land here with `shared`, `at` and `via` (11.9), which useSaveFlow() takes; the sheets open over it.
 *
 * ```
 * SafeAreaView, top edge
 * └── column, padded to the Dock's resting place above the bottom edge (dockBottomSpace(), 11.8)
 *     ├── SaveHeader (6.30): the title and the offline status (6.22)
 *     ├── TransferPill when a batch runs in the background (6.20)
 *     ├── the canvas: a ScrollView with the state's content (7.1)
 *     ├── SaveDock (6.1): riding the keyboard 8 above it (14.1, 16.4)
 *     └── ToastHost: 12 above the Dock, with it over the keyboard, last in the focus order (6.21)
 * ```
 *
 * - **Canvas** (7.1): the HomeHero while no post is on it (the brand mark alone, centered, `heroFor()`); the skeleton
 *   while a post resolves; the PostCard while choosing what to save; from Save on, the MediaStage: the media itself,
 *   its progress, then the saved file with "Saved to Photos" and Share (./stage.ts); ErrorCard A for a failed
 *   resolve. At font scale ≥ 1.5 or with a screen reader on, a batch's DownloadCard follows the stage (3.2, 6.16).
 *   Post content starts 8 below the header (or the pill) with 16 under it. It scrolls only when the content is taller
 *   than it, and a new content starts at the top. The stage is centered in the canvas when it fits, so a short item
 *   and its confirmation leave no gap above the Dock; when it doesn't fit, it stays at the top.
 * - **Fit** (6.7): the PostCard's level and hero cap come from the canvas height V: chosen at R, following V while
 *   ready. The stage fits its frames to V on its own (`stageRoom()`).
 * - **Motion** (4.3): home content fades out (120), the skeleton in after 60 (160); the card replaces the skeleton
 *   (120 out, 220 in), and the stage replaces the card the same way; ErrorCard A plays its own entrance; the stage's
 *   confirmation comes in at D + 200. The first frame plays no entrance, so a cold share opens on the skeleton (7.2).
 *   Reduce Motion: 150 fades.
 * - **Launch** (4.3): the first layout marks Save laid out, and the root layout hides the splash.
 * - **Accessibility** (12.1): the header, the canvas in visual order, the Dock, the toast. Magic Tap runs the Dock's
 *   primary action (never the iOS Paste control, which the system owns).
 */
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  type HostInstance,
  Keyboard,
  type LayoutChangeEvent,
  Linking,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import Animated, { LayoutAnimationConfig, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SafeAreaView } from 'react-native-screens/experimental';
import { useShallow } from 'zustand/react/shallow';

import { t } from '@/copy';
import { writeClipboard } from '@/core/clipboard';
import { type DownloadJob, jobProgress, jobsOf, useDownloads } from '@/core/downloads';
import { haptics } from '@/core/haptics';
import { useIsOffline } from '@/core/network';
import { shareFile, shareLink } from '@/core/share';
import type { ErrorAction } from '@/features/errors';
import { PostCard, type PostMenuAction, PostSkeleton } from '@/features/post';
import { reflow } from '@/features/post/components/reflow';
import { ErrorCard } from '@/features/save/components/error-card';
import { HomeHero } from '@/features/save/components/home-hero';
import { MediaStage } from '@/features/save/components/media-stage';
import { SaveDock } from '@/features/save/components/save-dock';
import { SaveHeader } from '@/features/save/components/save-header';
import { DOCK } from '@/features/save/dock/geometry';
import { postOf } from '@/features/save/machine';
import {
  type CanvasKind,
  canvasKey,
  canvasKind,
  itemTransfers,
  itemVariants,
  positionOf,
  shownSelection,
  showsBatchCard,
} from '@/features/save/screen/canvas';
import { dockBottomSpace } from '@/features/save/screen/edges';
import { cardAnnouncementKey } from '@/features/save/screen/error-card';
import { type FitBasis, nextFitBasis, postFit } from '@/features/save/screen/fit';
import { heroFor } from '@/features/save/screen/hero';
import { menuEffect, showsCopyToast } from '@/features/save/screen/post-menu';
import { markSaveLaidOut } from '@/features/save/screen/splash';
import { stageItems, stageRoom, stageSaved } from '@/features/save/screen/stage';
import { useSaveFlow } from '@/features/save/use-save-flow';
import { ToastHost } from '@/features/toast/components/toast-host';
import { showToast } from '@/features/toast/store';
import { DownloadCard } from '@/features/transfers/components/download-card';
import { TransferPill } from '@/features/transfers/components/transfer-pill';
import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { type FocusTarget, fadeIn, fadeOut } from '@/ui';

const NO_JOBS: DownloadJob[] = [];
/** The toast sits this far above the Dock (6.21). */
const TOAST_GAP = 12;
/** The stage's "Saved to Photos" comes in at D + 200 (4.3). */
const REVEAL_MS = 200;
/** New canvas content comes in this long after the old content starts fading out (4.3: the skeleton at 60). */
const ENTER_DELAY_MS = 60;
/** Post content: 8 under the header or the banners, 16 at the bottom (7.1). */
const CONTENT_TOP = 8;
const CONTENT_BOTTOM = 16;
/** A batch's DownloadCard sits 12 under the PostCard (6.16). */
const BATCH_GAP = 12;

export default function SaveScreen() {
  const flow = useSaveFlow();
  const theme = useTheme();
  const motionReduced = useA11y((a11y) => a11y.motionReduced);
  const screenReader = useA11y((a11y) => a11y.screenReader);
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
  const keyboardUp = useKeyboardState((keyboard) => keyboard.isVisible);
  const { state, dock, error } = flow;

  // What the canvas shows (7.1). The home canvas fills it, so the Dock stays at the bottom.
  const kind = canvasKind(state, error?.variant === 'card');
  const post = kind === 'post' || kind === 'media' ? postOf(state) : undefined;
  const key = canvasKey(kind, post);
  const home = kind === 'home';

  // The batch on the card: the flow's, from Save on; the kept post's (4.3) is read here, since its state has no batch.
  const kept = state.tag === 'idle' ? state.kept : undefined;
  const keptJobs = useDownloads(useShallow((downloads) => (kept ? jobsOf(downloads, kept.batchId) : NO_JOBS)));
  const jobs = kept ? keptJobs : (flow.transfer?.jobs ?? NO_JOBS);
  const batchId = kept ? kept.batchId : flow.transfer?.batchId;
  // Large text and screen readers: the batch's progress in words, under the card (3.2, 6.16).
  const batchCard = post !== undefined && batchId !== undefined && showsBatchCard(state, post, jobs, { fontScale, screenReader });

  // The canvas viewport V: measured before the first paint (synchronous under the New Architecture), then on layout.
  const canvasRef = useRef<HostInstance>(null);
  const [canvas, setCanvas] = useState<{ top: number; height: number }>();
  useLayoutEffect(() => {
    canvasRef.current?.measure((_x, _y, _width, height) => setCanvas((held) => held ?? { top: 0, height }));
  }, []);
  const onCanvasLayout = (event: LayoutChangeEvent) => {
    const { y, height } = event.nativeEvent.layout;
    setCanvas({ top: y, height });
  };
  const viewport = canvas?.height;

  // The PostCard's fit (6.7), from the basis this post's fit was chosen on.
  const [basis, setBasis] = useState<FitBasis>();
  const nextBasis = nextFitBasis(basis, kind === 'post' ? key : undefined, state.tag === 'ready', viewport);
  if (nextBasis !== basis) setBasis(nextBasis);
  const fit = post && nextBasis?.key === key ? postFit(post, nextBasis.viewport, fontScale) : undefined;

  // D + 200 (4.3): the confirmation; at once with Reduce Motion, after its one 200 ms cross-fade (4.5).
  const revealed = useElapsed(state.tag === 'done' ? `${state.batchId}:${state.at}` : undefined, motionReduced ? 0 : REVEAL_MS);

  // A new content starts at the top, once it has laid out.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const toppedFor = useRef<string>(undefined);
  const onSlotLayout = () => {
    if (toppedFor.current === key) return;
    toppedFor.current = key;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  // The toast layer: 12 above the Dock, moved over the keyboard by the Dock's own lift (DockKeyboardView, 14.1).
  const [columnHeight, setColumnHeight] = useState<number>();
  const dockShift = useSharedValue(0);
  const onColumnLayout = (event: LayoutChangeEvent) => {
    markSaveLaidOut();
    setColumnHeight(event.nativeEvent.layout.height);
  };
  const toastLift = useAnimatedStyle(() => ({ transform: [{ translateY: dockShift.get() }] }));
  const toastBottom =
    columnHeight !== undefined && canvas !== undefined ? columnHeight - (canvas.top + canvas.height) + TOAST_GAP : undefined;

  const cardWidth = Math.min(windowWidth - 2 * theme.layout.margin, theme.layout.maxContent);

  // The idle canvas's hero (7.1): it steps back while the Dock offers a copied link (rows 1 and 3).
  const hero = heroFor(
    { height: viewport, width: cardWidth, fontScale, offline, keyboardUp, dockOffer: dock.row === 1 || dock.row === 3 },
    { offline: t('save.home.offline') },
  );

  const menuAction = (action: PostMenuAction) => {
    const effect = post ? menuEffect(action, post) : undefined;
    if (!effect) return;
    switch (effect.kind) {
      case 'open':
        Linking.openURL(effect.url).catch(() => undefined);
        break;
      case 'copy':
        copy(effect.text, effect.what);
        break;
      case 'share':
        // The share sheet never opens over the keyboard (11.10).
        Keyboard.dismiss();
        shareLink(effect.url).catch(() => undefined);
        break;
    }
  };

  const errorAction = (action: ErrorAction, opener: FocusTarget) => flow.run({ type: 'error', action }, opener);

  let content: ReactNode = null;
  switch (kind) {
    case 'home':
      content = <HomeHero hero={hero} />;
      break;
    case 'skeleton':
      content = <PostSkeleton slow={flow.query?.status === 'loading' && flow.query.verySlow} width={cardWidth} />;
      break;
    case 'error':
      content =
        error && state.tag === 'failedResolve' ? (
          <ErrorCard
            view={error}
            retryAt={state.retryAt}
            announcementKey={cardAnnouncementKey(state.at, state.failedAt)}
            onAction={errorAction}
          />
        ) : null;
      break;
    case 'post':
      content = post ? (
        <PostCard
          post={post}
          level={fit?.level}
          heroMax={fit?.heroMax}
          width={cardWidth}
          selecting
          selected={shownSelection(state, post, jobs)}
          variants={itemVariants(state, post, jobs)}
          onToggle={flow.toggleItem}
          onMenuAction={menuAction}
        />
      ) : null;
      break;
    case 'media': {
      const items = post ? stageItems(post, shownSelection(state, post, jobs), itemTransfers(post, jobs, jobProgress)) : [];
      content = post ? (
        <>
          <MediaStage
            post={post}
            items={items}
            jobs={jobs}
            width={cardWidth}
            room={stageRoom(viewport, cardWidth, items.length, CONTENT_TOP + CONTENT_BOTTOM)}
            saved={stageSaved(state) && (state.tag !== 'done' || revealed)}
            onRetry={flow.retryItem}
            onShare={(job) => {
              if (job.fileUri) shareFile(job.fileUri, job.media.type).catch(() => undefined);
            }}
          />
          {batchCard && batchId !== undefined ? (
            <DownloadCard
              batchId={batchId}
              now={flow.now}
              onRetry={(job) => flow.retryItem(positionOf(post, job))}
              covered={post.sensitive}
              style={[styles.batch, { width: cardWidth }]}
            />
          ) : null}
        </>
      ) : null;
      break;
    }
  }

  return (
    <SafeAreaView
      edges={{ top: true }}
      onMagicTap={() => {
        if (dock.magicTap) flow.run(dock.magicTap);
      }}
      style={styles.root}
    >
      <View
        onLayout={onColumnLayout}
        style={[styles.column, { paddingBottom: dockBottomSpace(Platform.OS, insets.bottom) - DOCK.bottomGap }]}
      >
        <SaveHeader />
        {/* The pill's sheet never opens over the keyboard (11.10): a touch here puts it away first. */}
        <View onTouchStart={() => Keyboard.dismiss()} style={{ paddingHorizontal: theme.layout.margin }}>
          <TransferPill />
        </View>
        {/* The pill's coming and going reflows the canvas (4.3). */}
        <Animated.View layout={reflow} onLayout={onCanvasLayout} style={styles.canvas}>
          <View ref={canvasRef} collapsable={false} style={styles.canvas}>
            <ScrollView
              ref={scrollRef}
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[
                { paddingHorizontal: theme.layout.margin },
                home ? styles.grow : styles.topAligned,
                kind === 'media' && styles.centered,
              ]}
            >
              <LayoutAnimationConfig skipEntering>
                <Animated.View
                  key={key}
                  entering={enteringFor(kind, motionReduced)}
                  exiting={fadeOut(motionReduced, motion.dur.micro)}
                  onLayout={onSlotLayout}
                  style={[styles.slot, { maxWidth: theme.layout.maxContent }, home && styles.grow]}
                >
                  {content}
                </Animated.View>
              </LayoutAnimationConfig>
            </ScrollView>
          </View>
        </Animated.View>
        <SaveDock flow={flow} keyboardShift={dockShift} />
        {/* Touches outside the toast reach the screen. The prop, not the style: Reanimated hands web an inline style,
            where `box-none` is no CSS value and the layer would swallow every tap. */}
        <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, toastLift]}>
          {toastBottom !== undefined ? <ToastHost bottom={toastBottom} /> : null}
        </Animated.View>
      </View>
    </SafeAreaView>
  );
}

/** How new canvas content comes in (4.3). The ErrorCard plays its own entrance at E + 60. */
function enteringFor(kind: CanvasKind, motionReduced: boolean) {
  if (kind === 'error') return undefined;
  if (kind === 'post' || kind === 'media') return fadeIn(motionReduced, motion.dur.base);
  return fadeIn(motionReduced, motion.dur.fast, ENTER_DELAY_MS);
}

/**
 * Copy link and Copy text (11.4): remembered first, so a link copied here never comes back as a suggestion; the
 * `tap` haptic; the toast where the system shows no confirmation of its own.
 */
function copy(text: string, what: 'link' | 'text'): void {
  haptics.tap();
  writeClipboard(text)
    .then(() => {
      if (showsCopyToast(Platform.OS, Platform.Version))
        showToast({ message: what === 'link' ? t('toast.linkCopied') : t('toast.textCopied') });
    })
    .catch(() => undefined);
}

/** True once `ms` have passed since `key` first rendered (at once for 0); false without a key. */
function useElapsed(key: string | undefined, ms: number): boolean {
  const [reached, setReached] = useState<string>();
  useEffect(() => {
    if (key === undefined || ms <= 0) return;
    const timer = setTimeout(() => setReached(key), ms);
    return () => clearTimeout(timer);
  }, [key, ms]);
  return key !== undefined && (ms <= 0 || reached === key);
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  column: { flex: 1 },
  canvas: { flex: 1 },
  grow: { flexGrow: 1 },
  topAligned: { paddingTop: CONTENT_TOP, paddingBottom: CONTENT_BOTTOM },
  // At least the canvas's height, with the stage in its middle; taller content grows past it from the top.
  centered: { flexGrow: 1, justifyContent: 'center' },
  slot: { width: '100%', alignSelf: 'center' },
  batch: { marginTop: BATCH_GAP },
});
