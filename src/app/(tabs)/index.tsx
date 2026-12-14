/**
 * Save (docs/DESIGN.md 7.1, 2.5): paste or share an X link, see the post, save it. Shares and deep links land here
 * with `shared`, `at` and `via` (11.9), which useSaveFlow() takes.
 *
 * ```
 * SafeAreaView, both edges (the bottom one rests on the tab bar)
 * └── column
 *     ├── SaveHeader (6.30)
 *     ├── OfflineBanner and TransferPill when present (6.22, 6.20)
 *     ├── the canvas: a ScrollView with the state's content (7.1)
 *     ├── SaveDock (6.1): 12 above the tab bar, riding the keyboard 8 above it (14.1, 16.4)
 *     └── ToastHost: 12 above the Dock, with it over the keyboard, last in the focus order (6.21)
 * ```
 *
 * - **Canvas** (7.1): the first-run page, the recents or the teaching block; the skeleton while a post resolves; the
 *   PostCard from ready on, with the one-time line after a save; ErrorCard A for a failed resolve. Content starts 8
 *   below the header (or the banners) with 16 under it; the first-run page and the teaching block end 24 above the
 *   Dock. It scrolls only when the content is taller than it, and a new content starts at the top.
 * - **Fit** (6.7): the PostCard's level and hero cap come from the canvas height V and the room kept for what follows
 *   the save: chosen at R, following V while ready, held from Save on, so the notice and the line never move it.
 * - **Motion** (4.3): home content fades out (120), the skeleton in after 60 (160); the card replaces the skeleton
 *   (120 out, 220 in); ErrorCard A plays its own entrance; the "Saved" badge and the one-time line come in at
 *   D + 200. The first frame plays no entrance, so a cold share opens on the skeleton (7.2). Reduce Motion: 150 fades.
 * - **Launch** (4.3): the first layout marks Save laid out, and the root layout hides the splash.
 * - **Accessibility** (12.1): the header, Help, the canvas in visual order, the Dock, the toast. Magic Tap runs the
 *   Dock's primary action (never the iOS Paste control, which the system owns).
 */
import * as Clipboard from 'expo-clipboard';
import ExpoClipboard from 'expo-clipboard/build/ExpoClipboard';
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
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import Animated, { LayoutAnimationConfig, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaFrame } from 'react-native-safe-area-context';
import { SafeAreaView } from 'react-native-screens/experimental';
import { useShallow } from 'zustand/react/shallow';

import { t } from '@/copy';
import { linkFromText, rememberLink } from '@/core/clipboard';
import { type DownloadJob, jobProgress, jobsOf, useDownloads } from '@/core/downloads';
import { haptics } from '@/core/haptics';
import { useLibrary } from '@/core/library';
import { useSettings } from '@/core/settings';
import { shareLink } from '@/core/share';
import type { ErrorAction } from '@/features/errors';
import { PostCard, type PostMenuAction, PostSkeleton } from '@/features/post';
import { reflow } from '@/features/post/components/reflow';
import { ErrorCard } from '@/features/save/components/error-card';
import { OnboardingPage } from '@/features/save/components/onboarding-page';
import { RecentsCard } from '@/features/save/components/recents-card';
import { SaveDock } from '@/features/save/components/save-dock';
import { SaveHeader } from '@/features/save/components/save-header';
import { SuccessState } from '@/features/save/components/success-state';
import { TeachBlock } from '@/features/save/components/teach-block';
import { DOCK } from '@/features/save/dock/geometry';
import { postOf } from '@/features/save/machine';
import {
  type CanvasKind,
  canvasKey,
  canvasKind,
  isBottomAligned,
  itemTransfers,
  itemVariants,
  shownSelection,
  showsTransfers,
  wearsSavedBadge,
} from '@/features/save/screen/canvas';
import { cardAnnouncementKey } from '@/features/save/screen/error-card';
import {
  expectedLine,
  type FitBasis,
  lineShownThisSession,
  nextFitBasis,
  noteLineShown,
  postFit,
  reserveFor,
} from '@/features/save/screen/fit';
import { menuEffect, showsCopyToast } from '@/features/save/screen/post-menu';
import { markSaveLaidOut } from '@/features/save/screen/splash';
import { useSaveFlow } from '@/features/save/use-save-flow';
import { OfflineBanner } from '@/features/shell/components/offline-banner';
import { ToastHost } from '@/features/toast/components/toast-host';
import { showToast } from '@/features/toast/store';
import { useUndoOfferToast } from '@/features/toast/use-undo-offer';
import { TransferPill } from '@/features/transfers/components/transfer-pill';
import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { type FocusTarget, fadeIn, fadeOut } from '@/ui';

// expo-clipboard 58.0.4's web module has no event emitter, so addClipboardListener() throws there (its docs list web),
// and useClipboardSuggestion() (src/core/clipboard.ts) calls it once settings load: a listener that never fires on web,
// until that hook skips web itself.
if (Platform.OS === 'web' && typeof ExpoClipboard.addListener !== 'function') {
  Object.assign(ExpoClipboard, { addListener: () => ({ remove: () => undefined }) });
}

const NO_JOBS: DownloadJob[] = [];
/** The toast sits this far above the Dock (6.21). */
const TOAST_GAP = 12;
/** The Dock settles this far above the keyboard (14.1); the toast rides along. */
const KEYBOARD_GAP = 8;
/** The "Saved" badge and the one-time line come in at D + 200 (4.3). */
const REVEAL_MS = 200;
/** New canvas content comes in this long after the old content starts fading out (4.3: the skeleton at 60). */
const ENTER_DELAY_MS = 60;
/** Top-aligned canvas content: 8 under the header or the banners, 16 at the bottom (7.1). */
const CONTENT_TOP = 8;
const CONTENT_BOTTOM = 16;
/** The one-time line sits 12 under the PostCard (6.17). */
const LINE_GAP = 12;

export default function SaveScreen() {
  const flow = useSaveFlow();
  useUndoOfferToast(flow.undo);
  const theme = useTheme();
  const motionReduced = useA11y((a11y) => a11y.motionReduced);
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const items = useLibrary((library) => library.items);
  const libraryLoaded = useLibrary((library) => library.hydrated);
  const onboarded = useSettings((settings) => settings.onboarded);
  const shownSharePrivacyLine = useSettings((settings) => settings.shownSharePrivacyLine);
  const shownPasteTip = useSettings((settings) => settings.shownPasteTip);
  const { state, dock, error } = flow;

  // What the canvas shows (7.1).
  const firstRun = libraryLoaded && items.length === 0 && !onboarded;
  const kind = canvasKind(state, { firstRun, items: items.length, libraryLoaded }, error?.variant === 'card');
  const post = kind === 'post' ? postOf(state) : undefined;
  const key = canvasKey(kind, post);
  const bottomAligned = isBottomAligned(kind);

  // The batch on the card: the flow's, from Save on; the kept post's (4.3) is read here, since its state has no batch.
  const kept = state.tag === 'idle' || state.tag === 'firstRun' ? state.kept : undefined;
  const keptJobs = useDownloads(useShallow((downloads) => (kept ? jobsOf(downloads, kept.batchId) : NO_JOBS)));
  const jobs = kept ? keptJobs : (flow.transfer?.jobs ?? NO_JOBS);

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
  const reserve = reserveFor(expectedLine(state, { shownSharePrivacyLine, shownPasteTip }, lineShownThisSession()));
  const [basis, setBasis] = useState<FitBasis>();
  const nextBasis = nextFitBasis(basis, post ? key : undefined, state.tag === 'ready', viewport, reserve);
  if (nextBasis !== basis) setBasis(nextBasis);
  const fit = post && nextBasis?.key === key ? postFit(post, nextBasis.viewport, fontScale, nextBasis.reserve) : undefined;

  // D + 200 (4.3): the badge and the line; at once with Reduce Motion, after its one 200 ms cross-fade (4.5).
  const revealed = useElapsed(state.tag === 'done' ? `${state.batchId}:${state.at}` : undefined, motionReduced ? 0 : REVEAL_MS);
  const doneLine = state.tag === 'done' ? state.line : null;
  const line = revealed ? doneLine : null;
  useEffect(() => {
    if (doneLine !== null) noteLineShown();
  }, [doneLine]);

  // A new content starts at the top, once it has laid out.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const toppedFor = useRef<string>(undefined);
  const onSlotLayout = () => {
    if (toppedFor.current === key) return;
    toppedFor.current = key;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  // The toast layer: 12 above the Dock, moved with it over the keyboard as DockKeyboardView moves the Dock (14.1).
  const columnRef = useRef<HostInstance>(null);
  const [columnHeight, setColumnHeight] = useState<number>();
  const frame = useSafeAreaFrame();
  const { height: keyboardHeight, progress: keyboardProgress } = useReanimatedKeyboardAnimation();
  const lift = useSharedValue(0);
  const onColumnLayout = (event: LayoutChangeEvent) => {
    markSaveLaidOut();
    setColumnHeight(event.nativeEvent.layout.height);
    columnRef.current?.measureInWindow((_x, y, _width, height) => {
      // The Dock rests 12 above the column's bottom edge and settles 8 above the keyboard.
      lift.set(Math.max(0, frame.height - (y + height) + DOCK.bottomGap - KEYBOARD_GAP));
    });
  };
  const toastLift = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.min(0, keyboardHeight.get() + keyboardProgress.get() * lift.get()) }],
  }));
  const toastBottom =
    columnHeight !== undefined && canvas !== undefined ? columnHeight - (canvas.top + canvas.height) + TOAST_GAP : undefined;

  const cardWidth = Math.min(windowWidth - 2 * theme.layout.margin, theme.layout.maxContent);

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

  const errorAction = (action: ErrorAction, opener: FocusTarget) => {
    if (action.id === 'howToSave') Keyboard.dismiss();
    flow.run({ type: 'error', action }, opener);
  };

  let content: ReactNode = null;
  switch (kind) {
    case 'onboarding':
      content = <OnboardingPage viewport={viewport} />;
      break;
    case 'recents':
      content = <RecentsCard items={items} />;
      break;
    case 'teach':
      content = <TeachBlock />;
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
        <>
          <PostCard
            post={post}
            level={fit?.level}
            heroMax={fit?.heroMax}
            width={cardWidth}
            selecting={state.tag === 'ready'}
            selected={shownSelection(state, post, jobs)}
            transfers={showsTransfers(state) ? itemTransfers(post, jobs, jobProgress) : undefined}
            saved={wearsSavedBadge(state, post) && (state.tag !== 'done' || revealed)}
            variants={itemVariants(state, post, jobs)}
            onToggle={flow.toggleItem}
            onRetry={() => flow.retry()}
            onMenuAction={menuAction}
          />
          {line !== null ? <SuccessState line={line} style={styles.line} /> : null}
        </>
      ) : null;
      break;
    case 'none':
      break;
  }

  return (
    <SafeAreaView
      edges={{ top: true, bottom: true }}
      onMagicTap={() => {
        if (dock.magicTap) flow.run(dock.magicTap);
      }}
      style={styles.root}
    >
      <View ref={columnRef} collapsable={false} onLayout={onColumnLayout} style={styles.column}>
        <SaveHeader />
        {/* One offline message per screen (6.22): the offline ErrorCard or the paused notice (row 17) says it. The
            pill's sheet never opens over the keyboard (11.10): a touch here puts it away first. */}
        <View onTouchStart={() => Keyboard.dismiss()} style={[styles.banners, { paddingHorizontal: theme.layout.margin }]}>
          <OfflineBanner hidden={(state.tag === 'failedResolve' && state.error.code === 'offline') || dock.row === 17} />
          <TransferPill where="save" />
        </View>
        {/* The banners' coming and going reflows the canvas (4.3). */}
        <Animated.View layout={reflow} onLayout={onCanvasLayout} style={styles.canvas}>
          <View ref={canvasRef} collapsable={false} style={styles.canvas}>
            <ScrollView
              ref={scrollRef}
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[{ paddingHorizontal: theme.layout.margin }, bottomAligned ? styles.grow : styles.topAligned]}
            >
              <LayoutAnimationConfig skipEntering>
                <Animated.View
                  key={key}
                  entering={enteringFor(kind, motionReduced)}
                  exiting={fadeOut(motionReduced, motion.dur.micro)}
                  onLayout={onSlotLayout}
                  style={[styles.slot, { maxWidth: theme.layout.maxContent }, bottomAligned && styles.grow]}
                >
                  {content}
                </Animated.View>
              </LayoutAnimationConfig>
            </ScrollView>
          </View>
        </Animated.View>
        <SaveDock flow={flow} />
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
  if (kind === 'post') return fadeIn(motionReduced, motion.dur.base);
  return fadeIn(motionReduced, motion.dur.fast, ENTER_DELAY_MS);
}

/**
 * Copy link and Copy text (11.4): remembered first, so a link copied here never comes back as a suggestion; the
 * `tap` haptic; the toast where the system shows no confirmation of its own.
 */
function copy(text: string, what: 'link' | 'text'): void {
  haptics.tap();
  const link = linkFromText(text);
  if (link) rememberLink(link);
  Clipboard.setStringAsync(text)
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
  // expo-router's headless tabs (the web layout) size a screen to its content, so there a tall canvas would push the
  // tab bar off the page instead of scrolling: on web the screen fills its slot out of that measure.
  root: Platform.OS === 'web' ? { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } : { flex: 1 },
  column: { flex: 1 },
  banners: { gap: 8 },
  canvas: { flex: 1 },
  grow: { flexGrow: 1 },
  topAligned: { paddingTop: CONTENT_TOP, paddingBottom: CONTENT_BOTTOM },
  slot: { width: '100%', alignSelf: 'center' },
  line: { marginTop: LINE_GAP },
});
