/**
 * Save, the app's one screen (docs/DESIGN.md 7.1): paste or share an X link, see the post, save it. `useSaveFlow()` holds
 * the state and takes the links that shares and deep links bring. The quality sheet opens over this screen.
 *
 * ```
 * column
 * ├── SaveHeader: the title, the offline status and How it works
 * ├── the canvas: a ScrollView with whatever the state shows (`canvasKind()`)
 * ├── SaveDock: the link field and the buttons, riding up with the keyboard
 * └── ToastHost: just above the Dock
 * ```
 *
 * The canvas shows the brand mark while there is nothing else, a skeleton while a post loads, then the post's card, and
 * from Save on the downloads list, with the History below. A post that can't be loaded shows an error card. When the
 * content changes, the old one fades out and the new one fades in, except in the first frame.
 */
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  type HostInstance,
  Keyboard,
  type LayoutChangeEvent,
  Linking,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  type TextInputInstance,
  useWindowDimensions,
  View,
} from 'react-native';
import { useKeyboardState } from 'react-native-keyboard-controller';
import Animated, { LayoutAnimationConfig, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/copy';
import { writeClipboard } from '@/core/clipboard';
import { haptics } from '@/core/haptics';
import { useHistory } from '@/core/history';
import { useIsOffline } from '@/core/network';
import { shareLink, shareText } from '@/core/share';
import { timings } from '@/core/timings';
import type { Post } from '@/engine/types';
import { DownloadList } from '@/features/downloads/components/download-list';
import { keepPlace, listPlace } from '@/features/downloads/place';
import { useListed } from '@/features/downloads/use-list';
import type { ErrorAction } from '@/features/errors';
import { PostCard, type PostMenuAction, PostSkeleton } from '@/features/post';
import { ErrorCard } from '@/features/save/components/error-card';
import { HomeHero } from '@/features/save/components/home-hero';
import { SaveDock } from '@/features/save/components/save-dock';
import { SaveHeader } from '@/features/save/components/save-header';
import { DOCK } from '@/features/save/dock/geometry';
import { type CanvasKind, canvasKey, canvasKind, itemVariants } from '@/features/save/screen/canvas';
import { dockBottomSpace } from '@/features/save/screen/edges';
import { cardAnnouncementKey } from '@/features/save/screen/error-card';
import { postFit } from '@/features/save/screen/fit';
import { heroFor } from '@/features/save/screen/hero';
import { menuEffect, showsCopyToast } from '@/features/save/screen/post-menu';
import { markLaidOut } from '@/features/save/screen/splash';
import { usePostComing, useSaveFlow } from '@/features/save/use-save-flow';
import { ToastHost } from '@/features/toast/components/toast-host';
import { showToast } from '@/features/toast/store';
import { TourHost } from '@/features/tour/components/tour-host';
import { openTour, useTour } from '@/features/tour/store';
import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { EnteringView, fadeIn, fadeOut, focusOn, MagicTapView, RETURN_FOCUS_DELAY_MS } from '@/ui';

/** The toast sits this far above the Dock. */
const TOAST_GAP = 12;
/** The brand mark and the skeleton come in this long after the old content starts fading out. */
const ENTER_DELAY_MS = timings.skeletonDelay;
/** Space around the canvas content: under the header, and at the bottom. */
const CONTENT_TOP = 8;
const CONTENT_BOTTOM = 16;

/**
 * The app's first route: the Save screen, or the tour in its place (docs/DESIGN.md 7.10). Both are there only while the
 * tour fades in or out.
 */
export default function SaveRoute() {
  // Before the storage has answered, too, the Save screen is there. It's the same to this route as no tour, or a normal
  // start would draw everything twice.
  const phase = useTour((tour) => (tour.phase === 'pending' ? 'closed' : tour.phase));
  // A post ends the tour in the frame it comes in: the Save screen takes the post, and the tour's store follows.
  const tour = usePostComing() ? 'closed' : phase;
  return (
    <>
      {/* This view always stays: on the web, what still fades out of a Save screen that has gone is drawn in it, under
          the tour. */}
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        {tour === 'open' ? null : <SaveScreen />}
      </View>
      {tour === 'closed' ? null : <TourHost />}
    </>
  );
}

function SaveScreen() {
  const flow = useSaveFlow();
  const theme = useTheme();
  const motionReduced = useA11y((a11y) => a11y.motionReduced);
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
  const keyboardUp = useKeyboardState((keyboard) => keyboard.isVisible);
  const { state, dock, error } = flow;
  const listed = useListed();
  const historyRead = useHistory((history) => history.loaded);

  // After the tour, a screen reader goes on at the Dock.
  const inputRef = useRef<TextInputInstance>(null);
  useEffect(() => {
    if (useTour.getState().phase === 'leaving') return focusOn(inputRef, { delay: RETURN_FOCUS_DELAY_MS });
  }, []);

  const kind = canvasKind(state, error?.variant === 'card', listed);
  // The post's card shows while the user chooses what to save, and only then (`canvasKind()`).
  const ready = state.tag === 'ready' ? state : undefined;
  const key = canvasKey(kind, ready?.post);
  const home = kind === 'home';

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

  // How compact the card has to be to fit the canvas (6.7).
  const fit = ready && viewport !== undefined ? postFit(ready.post, viewport, fontScale) : undefined;

  // A new content starts at the top, once it has laid out. Only the list goes on where it was, when a post or the tour
  // that took its place has gone (src/features/downloads/place.ts).
  const scrollRef = useRef<ScrollViewInstance>(null);
  const placedFor = useRef<string>(undefined);
  const onSlotLayout = ({ nativeEvent }: LayoutChangeEvent) => {
    if (placedFor.current === key) return;
    // This screen is a new one after the tour. And from a post, every way but Save leads to one of these two states.
    const goesOn = placedFor.current === undefined || state.tag === 'idle' || state.tag === 'typing';
    placedFor.current = key;
    // An iPhone can pull a list past its ends, and scrolls to any place it's told.
    const end = Math.max(0, CONTENT_TOP + nativeEvent.layout.height + CONTENT_BOTTOM - (viewport ?? 0));
    const y = kind === 'list' && goesOn ? Math.min(Math.max(0, listPlace.offset), end) : 0;
    if (kind === 'list') keepPlace({ offset: y });
    const scroll = () => scrollRef.current?.scrollTo({ y, animated: false });
    scroll();
    // Android runs a command before it draws what came with it, and can't scroll to what isn't there yet.
    if (y > 0) requestAnimationFrame(scroll);
  };
  const onScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (kind === 'list') keepPlace({ offset: nativeEvent.contentOffset.y });
  };

  // The toast sits just above the Dock and moves over the keyboard with it: the Dock reports its shift.
  const [columnHeight, setColumnHeight] = useState<number>();
  const dockShift = useSharedValue(0);
  const onColumnLayout = (event: LayoutChangeEvent) => {
    markLaidOut('save');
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

  const errorAction = (action: ErrorAction) => flow.run({ type: 'error', action });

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
      content = ready ? (
        <PostCard
          post={ready.post}
          level={fit?.level}
          heroMax={fit?.heroMax}
          width={cardWidth}
          selected={ready.selected}
          variants={itemVariants(ready)}
          onToggle={flow.toggleItem}
          onMenuAction={(action) => runMenuAction(action, ready.post)}
        />
      ) : null;
      break;
    case 'list':
      content = <DownloadList onOpen={flow.open} />;
      break;
  }

  return (
    // Not a SafeAreaView: on Android, one that appears later gets no insets, and this screen comes back after the tour.
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <MagicTapView
        onMagicTap={() => {
          if (dock.magicTap) flow.run(dock.magicTap);
        }}
        onLayout={onColumnLayout}
        style={[styles.column, { paddingBottom: dockBottomSpace(Platform.OS, insets.bottom) - DOCK.bottomGap }]}
      >
        <SaveHeader onTour={showTour} />
        <View onLayout={onCanvasLayout} style={styles.canvas}>
          <View ref={canvasRef} collapsable={false} style={styles.canvas}>
            <ScrollView
              ref={scrollRef}
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
              keyboardShouldPersistTaps="handled"
              onScroll={onScroll}
              // Every event: the last one of a movement says where the list stands.
              scrollEventThrottle={16}
              contentContainerStyle={[{ paddingHorizontal: theme.layout.margin }, home ? styles.grow : styles.topAligned]}
            >
              {/* Under the splash, until it's known whether there is a History, the canvas is empty: the brand mark would
                  have to fade out for the list. What is drawn first comes without an entrance. */}
              {home && !historyRead ? null : (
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
              )}
            </ScrollView>
          </View>
        </View>
        <SaveDock flow={flow} keyboardShift={dockShift} inputRef={inputRef} />
        {/* It ends above the Dock, so nothing lies over iOS's Paste control. It starts just below the canvas's top edge,
            because screen readers go by position: the toast comes after what the canvas shows. Touches outside the toast
            reach the screen. The prop, not the style: Reanimated hands web an inline style, where `box-none` is no CSS
            value and the layer would swallow every tap. */}
        {canvas !== undefined && toastBottom !== undefined ? (
          <Animated.View pointerEvents="box-none" style={[styles.toast, { top: canvas.top + 1, bottom: toastBottom }, toastLift]}>
            <ToastHost />
          </Animated.View>
        ) : null}
      </MagicTapView>
    </View>
  );
}

function showTour(): void {
  Keyboard.dismiss();
  haptics.tap();
  openTour();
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
  toast: { position: 'absolute', left: 0, right: 0 },
});
