/**
 * Save, the app's one screen (docs/DESIGN.md 7.1): paste or share an X link, see the post, save it. `useSaveFlow()` holds
 * the state and takes the links that shares and deep links bring. The quality sheet opens over this screen.
 *
 * ```
 * SafeAreaView, top edge
 * └── column
 *     ├── SaveHeader: the title and the offline status
 *     ├── the canvas: a ScrollView with whatever the state shows (`canvasKind()`)
 *     ├── SaveDock: the link field and the buttons, riding up with the keyboard
 *     └── ToastHost: just above the Dock, and last in the focus order
 * ```
 *
 * The canvas shows the brand mark while there is nothing else, a skeleton while a post loads, then the post's card, and
 * from Save on the downloads list. A post that can't be loaded shows an error card. When the content changes, the old
 * one fades out and the new one fades in, except in the first frame.
 */
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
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

import { t } from '@/copy';
import { writeClipboard } from '@/core/clipboard';
import type { DownloadJob } from '@/core/downloads';
import { haptics } from '@/core/haptics';
import { useIsOffline } from '@/core/network';
import { shareLink, shareText } from '@/core/share';
import type { Post } from '@/engine/types';
import { DownloadList } from '@/features/downloads/components/download-list';
import { useListed } from '@/features/downloads/use-list';
import type { ErrorAction } from '@/features/errors';
import { PostCard, type PostMenuAction, PostSkeleton } from '@/features/post';
import { ErrorCard } from '@/features/save/components/error-card';
import { HomeHero } from '@/features/save/components/home-hero';
import { SaveDock } from '@/features/save/components/save-dock';
import { SaveHeader } from '@/features/save/components/save-header';
import { DOCK } from '@/features/save/dock/geometry';
import { postOf } from '@/features/save/machine';
import { type CanvasKind, canvasKey, canvasKind, itemVariants, shownSelection } from '@/features/save/screen/canvas';
import { dockBottomSpace } from '@/features/save/screen/edges';
import { cardAnnouncementKey } from '@/features/save/screen/error-card';
import { type FitBasis, nextFitBasis, postFit } from '@/features/save/screen/fit';
import { heroFor } from '@/features/save/screen/hero';
import { menuEffect, showsCopyToast } from '@/features/save/screen/post-menu';
import { markSaveLaidOut } from '@/features/save/screen/splash';
import { useSaveFlow } from '@/features/save/use-save-flow';
import { ToastHost } from '@/features/toast/components/toast-host';
import { showToast } from '@/features/toast/store';
import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { EnteringView, type FocusTarget, fadeIn, fadeOut } from '@/ui';

const NO_JOBS: DownloadJob[] = [];
/** The toast sits this far above the Dock. */
const TOAST_GAP = 12;
/** The brand mark and the skeleton come in this long after the old content starts fading out. */
const ENTER_DELAY_MS = 60;
/** Space around the canvas content: under the header, and at the bottom. */
const CONTENT_TOP = 8;
const CONTENT_BOTTOM = 16;

export default function SaveScreen() {
  const flow = useSaveFlow();
  const theme = useTheme();
  const motionReduced = useA11y((a11y) => a11y.motionReduced);
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
  const keyboardUp = useKeyboardState((keyboard) => keyboard.isVisible);
  const { state, dock, error } = flow;
  const listed = useListed();

  const kind = canvasKind(state, error?.variant === 'card', listed);
  const post = kind === 'post' ? postOf(state) : undefined;
  const key = canvasKey(kind, post);
  const home = kind === 'home';
  // The downloads of a save that was canceled, which put its post back on the card.
  const jobs = flow.transfer?.jobs ?? NO_JOBS;

  // The canvas's place and height: measured before the first paint, then on every layout.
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

  // How compact the card has to be to fit the canvas (6.7). It's chosen anew only while the post is still being chosen
  // from, so the card doesn't change its size later.
  const [basis, setBasis] = useState<FitBasis>();
  const nextBasis = nextFitBasis(basis, kind === 'post' ? key : undefined, state.tag === 'ready', viewport);
  if (nextBasis !== basis) setBasis(nextBasis);
  const fit = post && nextBasis?.key === key ? postFit(post, nextBasis.viewport, fontScale) : undefined;

  // A new content starts at the top, once it has laid out.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const toppedFor = useRef<string>(undefined);
  const onSlotLayout = () => {
    if (toppedFor.current === key) return;
    toppedFor.current = key;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  // The toast sits just above the Dock and moves over the keyboard with it: the Dock reports its shift.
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

  // The brand mark. It steps back while the Dock offers a copied link: row 1 of its table (6.1) is the hint to paste on
  // iOS, row 3 the suggestion on Android.
  const hero = heroFor(
    { height: viewport, width: cardWidth, fontScale, offline, keyboardUp, dockOffer: dock.row === 1 || dock.row === 3 },
    { offline: t('save.home.offline') },
  );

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
          onMenuAction={(action) => runMenuAction(action, post)}
        />
      ) : null;
      break;
    case 'list':
      content = <DownloadList />;
      break;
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
        <View onLayout={onCanvasLayout} style={styles.canvas}>
          <View ref={canvasRef} collapsable={false} style={styles.canvas}>
            <ScrollView
              ref={scrollRef}
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={[{ paddingHorizontal: theme.layout.margin }, home ? styles.grow : styles.topAligned]}
            >
              <LayoutAnimationConfig skipEntering>
                <EnteringView
                  key={key}
                  entering={enteringFor(kind, motionReduced)}
                  exiting={fadeOut(motionReduced, motion.dur.micro)}
                  onLayout={onSlotLayout}
                  style={[styles.slot, { maxWidth: theme.layout.maxContent }, home && styles.grow]}
                >
                  {content}
                </EnteringView>
              </LayoutAnimationConfig>
            </ScrollView>
          </View>
        </View>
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

/** How new canvas content comes in. The error card plays an entrance of its own. */
function enteringFor(kind: CanvasKind, motionReduced: boolean) {
  if (kind === 'error') return undefined;
  if (kind === 'post' || kind === 'list') return fadeIn(motionReduced, motion.dur.base);
  return fadeIn(motionReduced, motion.dur.fast, ENTER_DELAY_MS);
}

/** Runs a choice from the menu on the post's card. The share sheet never opens over the keyboard. */
function runMenuAction(action: PostMenuAction, post: Post): void {
  const effect = menuEffect(action, post);
  if (!effect) return;
  switch (effect.kind) {
    case 'open':
      Linking.openURL(effect.url).catch(() => undefined);
      break;
    case 'copy':
      copy(effect.text, effect.what);
      break;
    case 'share':
      Keyboard.dismiss();
      shareLink(effect.url).catch(() => undefined);
      break;
    case 'shareText':
      Keyboard.dismiss();
      shareText(effect.text).catch(() => undefined);
      break;
  }
}

/**
 * Copies a link or a text. `writeClipboard()` remembers it, so a link copied here never comes back as a suggestion. The
 * toast shows only where the system doesn't confirm a copy itself.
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

const styles = StyleSheet.create({
  root: { flex: 1 },
  column: { flex: 1 },
  canvas: { flex: 1 },
  grow: { flexGrow: 1 },
  topAligned: { paddingTop: CONTENT_TOP, paddingBottom: CONTENT_BOTTOM },
  slot: { width: '100%', alignSelf: 'center' },
});
