/**
 * The tour (docs/DESIGN.md 7.10): "How it works" in three steps, each a small moving picture with a title and a line of
 * text.
 *
 * ```
 * the header, with Skip, or on the last step the privacy policy
 * the steps side by side: Next, Android's Back or a swipe turns to another (../use-steps.ts)
 *     their pictures
 *     their texts
 * the dots
 * the button, in the very place of the Dock's: when the tour goes, it's still under the thumb
 * ```
 */
import { useIsFocused } from 'expo-router';
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  BackHandler,
  type HostInstance,
  type LayoutChangeEvent,
  Platform,
  ScrollView,
  type StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  LayoutAnimationConfig,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/copy';
import { haptics } from '@/core/haptics';
import { openPage, PAGES } from '@/core/pages';
import { ACTION, DOCK, dockInnerWidth, labelLineHeight, primaryHeight } from '@/features/save/dock/geometry';
import { dockBottomSpace } from '@/features/save/screen/edges';
import { markLaidOut } from '@/features/save/screen/splash';
import { motion, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import {
  BUTTON,
  Button,
  EnteringView,
  easing,
  fadeIn,
  fadeOut,
  focusOn,
  Pressable,
  platformSide,
  REDUCED_FADE_MS,
  ScreenHeader,
  Text,
  WEB_HIDDEN,
  WebLabel,
} from '@/ui';
import { buttonLook } from '@/ui/looks';

import { pictureScale, STAGE } from '../scene';
import { balancedOnIos, DOUBLE_TAP_MS, type TourStep, tourSteps } from '../steps';
import { closeTour, settleTour, useTour } from '../store';
import { useSteps } from '../use-steps';
import { Dots } from './dots';
import { Picture } from './picture';

/** Between the picture and the text, and above and below the two. */
const GAP = 28;
const MARGIN = 12;
/** The texts' widest measure, as on the home screen. */
const TEXT_WIDTH = 320;
/** The font scale from which Privacy policy leaves too little room for the title beside it. */
const PRIVACY_TITLE_SCALE = 1.3;
/** After this long the tour is in place: its own fade is over, or the splash's. */
const IN_PLACE_MS = 300;
/** At the first start its picture waits this long, so that people have seen what's there when the first tap comes. */
const FIRST_LOOK_MS = 700;

export function Tour() {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const inFront = useIsFocused();
  const steps = tourSteps(platformSide());
  const { index, position, scrollRef, swipe, turnTo, justTurned } = useSteps(steps);
  const last = index === steps.length - 1;

  const phase = useTour((tour) => tour.phase);
  const leaving = phase === 'leaving';
  // At the app's first start the tour is there from the first frame. From the home screen it fades in.
  const [atStart] = useState(phase === 'open');
  const alpha = useSharedValue(atStart ? 1 : 0);
  useEffect(() => {
    if (phase !== 'entering' && phase !== 'leaving') return;
    const duration = motionReduced ? REDUCED_FADE_MS : motion.dur.base;
    alpha.set(withTiming(phase === 'entering' ? 1 : 0, { duration, easing: easing.standard, reduceMotion: ReduceMotion.Never }));
    // Faded out, it takes the touches a little longer: the second tap of a double tap on Get started would press the
    // Dock's button, which lies in the same place, and paste.
    const timer = setTimeout(settleTour, phase === 'leaving' ? Math.max(duration, DOUBLE_TAP_MS) : duration);
    return () => clearTimeout(timer);
  }, [phase, motionReduced, alpha]);
  const fade = useAnimatedStyle(() => ({ opacity: alpha.get() }));

  // In place, a screen reader goes to the title. Then the first picture plays.
  const title = useRef<HostInstance>(null);
  const [inPlace, setInPlace] = useState(false);
  const [plays, setPlays] = useState(false);
  useEffect(() => {
    const placed = setTimeout(() => {
      setInPlace(true);
      focusOn(title);
    }, IN_PLACE_MS);
    const seen = setTimeout(() => setPlays(true), atStart ? FIRST_LOOK_MS : IN_PLACE_MS);
    return () => {
      clearTimeout(placed);
      clearTimeout(seen);
    };
  }, [atStart]);

  const next = () => {
    if (leaving || justTurned()) return;
    haptics.tap();
    if (last) closeTour();
    else turnTo(index + 1);
  };
  const [openedAt] = useState(Date.now);
  const skip = () => {
    // Skip lies where How it works was: the second tap of a double tap there doesn't close what the first one has opened.
    if (leaving || (!atStart && Date.now() - openedAt < DOUBLE_TAP_MS)) return;
    haptics.tap();
    closeTour();
  };
  const back = useEffectEvent(() => {
    if (index === 0) closeTour();
    else turnTo(index - 1);
    return true;
  });
  useEffect(() => {
    if (Platform.OS !== 'android' || !inFront || leaving) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => back());
    return () => subscription.remove();
  }, [inFront, leaving]);

  // The picture gets the room that the texts leave, and is at most as wide as the button.
  const buttonWidth = dockInnerWidth(width);
  const [height, setHeight] = useState<number>();
  const [textHeight, setTextHeight] = useState<number>();
  const scale =
    height === undefined || textHeight === undefined ? undefined : pictureScale(height - textHeight - GAP - 2 * MARGIN, buttonWidth);
  useEffect(() => {
    if (scale !== undefined) markLaidOut('tour');
  }, [scale]);

  const page = { position, width, fades: motionReduced };
  const look = buttonLook('primary');
  const label = last ? t('tour.done') : t('tour.next');
  // Nothing fades out by itself while the tour leaves. `skipExiting` sees to that on phones, but does nothing on the web.
  const exiting = leaving ? undefined : fadeOut(motionReduced);

  return (
    <View
      // A view of its own on iOS, or the escape gesture would find nothing to ask. What fades is in it, because iOS gives no
      // touch to a view that has faded out.
      collapsable={false}
      aria-hidden={leaving || undefined}
      onAccessibilityEscape={closeTour}
      style={StyleSheet.absoluteFill}
    >
      <Animated.View style={[styles.fill, { backgroundColor: theme.colors.bg.canvas, paddingTop: insets.top }, fade]}>
        <ScreenHeader title={t('tour.title')} titleMaxScale={last ? PRIVACY_TITLE_SCALE : undefined} titleRef={title}>
          <LayoutAnimationConfig skipEntering skipExiting>
            {last ? (
              // Its button would do the same as Skip.
              <EnteringView key="privacy" entering={fadeIn(motionReduced)} exiting={exiting}>
                <Button
                  variant="tertiary"
                  size="S"
                  on="canvas"
                  quiet
                  label={t('tour.privacy')}
                  accessibilityRole="link"
                  onPress={() => {
                    haptics.tap();
                    openPage(PAGES.privacy);
                  }}
                  style={styles.trailing}
                />
              </EnteringView>
            ) : (
              <EnteringView key="skip" entering={fadeIn(motionReduced)} exiting={exiting}>
                <Button variant="tertiary" size="S" on="canvas" label={t('tour.skip')} onPress={skip} style={styles.trailing} />
              </EnteringView>
            )}
          </LayoutAnimationConfig>
        </ScreenHeader>
        <GestureDetector gesture={swipe} touchAction="pan-y">
          <View style={styles.steps}>
            <ScrollView
              ref={scrollRef}
              onLayout={(event: LayoutChangeEvent) => setHeight(event.nativeEvent.layout.height)}
              alwaysBounceVertical={false}
              contentContainerStyle={styles.content}
            >
              {scale ? (
                <View aria-hidden style={{ height: STAGE.height * scale, marginBottom: GAP }}>
                  {/* The tour comes up with its first picture. The others wait, so that it's there sooner. */}
                  {(inPlace ? steps : steps.slice(0, 1)).map(({ scene }, at) => (
                    <Page key={scene} {...page} index={at} style={styles.picture}>
                      <Picture scene={scene} scale={scale} playing={plays && at === index} index={at} position={position} />
                    </Page>
                  ))}
                </View>
              ) : null}
              <View onLayout={(event: LayoutChangeEvent) => setTextHeight(event.nativeEvent.layout.height)} style={styles.texts}>
                {steps.map((step, at) => (
                  <Page
                    key={step.scene}
                    {...page}
                    index={at}
                    style={[styles.text, { width, marginRight: -width, paddingHorizontal: theme.layout.margin }]}
                  >
                    <StepText step={step} shown={at === index} />
                  </Page>
                ))}
              </View>
            </ScrollView>
          </View>
        </GestureDetector>
        <View style={styles.dots}>
          <Dots steps={steps} position={position} jumps={motionReduced} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={next}
          background={look.background}
          pressedBackground={look.pressedBackground}
          ripple={look.ripple}
          style={[
            styles.button,
            {
              width: buttonWidth,
              minHeight: primaryHeight(labelLineHeight(fontScale)),
              marginBottom: dockBottomSpace(Platform.OS, insets.bottom) + DOCK.padding,
              borderRadius: theme.radius.pill,
            },
          ]}
        >
          <LayoutAnimationConfig skipEntering skipExiting>
            <EnteringView key={label} entering={fadeIn(motionReduced)} exiting={exiting}>
              <Text role={ACTION.label.role} weight={ACTION.label.weight} color={look.label} balanced>
                {label}
              </Text>
            </EnteringView>
          </LayoutAnimationConfig>
        </Pressable>
      </Animated.View>
    </View>
  );
}

type PageProps = {
  index: number;
  position: SharedValue<number>;
  width: number;
  /** Nothing may slide (Reduce Motion): the pages lie on each other, and `position` fades them. */
  fades: boolean;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** What a step shows in one of the two rows, the pictures or the texts. */
function Page({ index, position, width, fades, style, children }: PageProps) {
  const place = useAnimatedStyle(() => {
    const away = index - position.get();
    return fades
      ? { opacity: Math.max(0, 1 - Math.abs(away)), transform: [{ translateX: 0 }] }
      : { opacity: 1, transform: [{ translateX: away * width }] };
  });
  return <Animated.View style={[style, place]}>{children}</Animated.View>;
}

/** The texts of a step: one element for screen readers, which reach only the step that is shown. */
function StepText({ step, shown }: { step: TourStep; shown: boolean }) {
  const { fontScale } = useWindowDimensions();
  return (
    <View accessible={shown} accessibilityLabel={step.label} aria-hidden={!shown} style={styles.words}>
      <WebLabel label={step.label} />
      <Text role="title2" balanced aria-hidden={WEB_HIDDEN}>
        {step.title}
      </Text>
      <Text role="body" color="text.secondary" balanced aria-hidden={WEB_HIDDEN}>
        {Platform.OS === 'ios' ? balancedOnIos(step.text, fontScale) : step.text}
      </Text>
      {step.hint ? (
        <Text role="footnote" color="text.tertiary" balanced aria-hidden={WEB_HIDDEN} style={styles.hint}>
          {step.hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  // The label ends at the screen's margin: the pill hugs it, and its own padding hangs over.
  trailing: { minWidth: 0, marginRight: -BUTTON.S.paddingX },
  // The pictures move things to the left and right by themselves, so they stay as they are on a phone whose language is
  // written from right to left, where Android mirrors the layout.
  steps: { flex: 1, overflow: 'hidden', direction: 'ltr' },
  content: { flexGrow: 1, justifyContent: 'center', paddingVertical: MARGIN },
  picture: { ...StyleSheet.absoluteFill, alignItems: 'center' },
  // A row whose texts all lie in one place: it's as tall as the tallest, so nothing moves up or down between the steps.
  texts: { flexDirection: 'row' },
  text: { alignItems: 'center' },
  words: { maxWidth: TEXT_WIDTH, gap: 6 },
  hint: { marginTop: 6 },
  dots: { alignItems: 'center', paddingVertical: 20 },
  button: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: ACTION.paddingX,
    paddingVertical: ACTION.paddingY,
    // Clips the ripple.
    overflow: 'hidden',
  },
});
