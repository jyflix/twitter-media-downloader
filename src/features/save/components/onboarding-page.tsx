/**
 * The first-run page (docs/DESIGN.md 6.28), the `firstRun` canvas: bottom-aligned, ending 24 pt above the Dock.
 *
 * ```
 *   Save X videos in two taps          display, 80        header
 *                                      20
 *   [ ▢ ] [ ▢ ] [(◆)] [ ▢ ]            72                 share-row illustration (hidden from screen readers)
 *                X Video
 *                                      8
 *   Can't see X Video? Tap More.       18                 footnote, text.tertiary
 *                                      20
 *   (1) (2) (3) steps                  148                rows ≥ 44, 8 apart
 *                                      20
 *   {shield-check} No accounts. …      36                 one element
 *                                      8
 *   How sharing works ›                20 (44 hit area)   → /share-help
 * ```
 *
 * - **Fit.** Measured, never guessed: the headline, the illustration block and the rest are measured before the first
 *   paint (`measure()` in a layout effect is synchronous under the New Architecture) and on every layout after. Full
 *   when page + 24 ≤ V; Compact hides the illustration block (332 + 24 at font scale 1.0); Scroll when even that
 *   doesn't fit: top-aligned, 24 below. The page stays hidden until it is measured, so no frame shows the wrong level.
 * - **Only toward compact.** While mounted, the illustration block only collapses: height to 0 with `spring.smooth`
 *   and its content fading out over 120 ms (Reduce Motion: at once, with a 150 ms fade). It stays collapsed until the
 *   page mounts again, so notices that come and go never make it flicker.
 * - **Accessibility** (12.1): the headline (header), the platform tip, each step as one element ("Step 1 of 3. In X,
 *   tap Share on a post."), the privacy promise and its detail as one element, then How sharing works. The web drops
 *   a View's grouping and label, so there a step's label is a `WebLabel` and its disc and text are hidden.
 */
import { router } from 'expo-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type HostInstance, Keyboard, type LayoutChangeEvent, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import {
  DropMark,
  easing,
  hitSlopFor,
  Icon,
  type IconName,
  Pressable,
  platformSide,
  REDUCED_FADE_MS,
  rememberOpener,
  Text,
  WEB_HIDDEN,
  WebLabel,
} from '@/ui';

import { HEAD_GAP, onboardingSteps, PAGE_BOTTOM, type PageParts, pageFit } from '../screen/onboarding';

/** The share-row tiles (6.28): 52 pt, 12 apart, with neutral glyphs that imitate no real app; ours is the third. */
const TILE = 52;
const SHARE_ROW: readonly (IconName | 'ours')[] = ['message-circle', 'copy', 'ours', 'ellipsis'];
/** The link's text line (6.28: 20 pt, a 44 pt hit area). */
const LINK_HEIGHT = 20;
/** The page's measured parts (see PageParts). */
type Part = keyof PageParts;
/** Canvas content starts this far below the header when it scrolls (7.1). */
const TOP_PADDING = 8;

export type OnboardingPageProps = {
  /** The canvas viewport V (the ScrollView's height); undefined until the screen has measured it. */
  viewport: number | undefined;
  style?: StyleProp<ViewStyle>;
};

export function OnboardingPage({ viewport, style }: OnboardingPageProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  // The parts' heights: measured before the first paint (synchronous under the New Architecture), then on layout.
  const headRef = useRef<HostInstance>(null);
  const extrasRef = useRef<HostInstance>(null);
  const restRef = useRef<HostInstance>(null);
  const [heights, setHeights] = useState<Partial<Record<Part, number>>>({});
  useLayoutEffect(() => {
    const note = (part: Part) => (_x: number, _y: number, _width: number, height: number) =>
      setHeights((held) => (held[part] === height ? held : { ...held, [part]: height }));
    headRef.current?.measure(note('head'));
    extrasRef.current?.measure(note('extras'));
    restRef.current?.measure(note('rest'));
  }, []);
  const onPartLayout = (part: Part) => (event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    setHeights((held) => (held[part] === height ? held : { ...held, [part]: height }));
  };
  const howTo = useRef<HostInstance>(null);
  const steps = onboardingSteps(platformSide());

  const parts: PageParts | undefined =
    heights.head !== undefined && heights.extras !== undefined && heights.rest !== undefined
      ? { head: heights.head, extras: heights.extras, rest: heights.rest }
      : undefined;

  // The latch: once collapsed, collapsed while mounted. `instant` when it collapsed before the page was ever seen.
  const [latch, setLatch] = useState({ collapsed: false, instant: true });
  const [seen, setSeen] = useState(false);
  const fit = parts && viewport !== undefined ? pageFit(viewport, parts, latch.collapsed) : undefined;
  if (fit?.collapsed && !latch.collapsed) setLatch({ collapsed: true, instant: !seen });

  const measured = fit !== undefined;
  useEffect(() => {
    if (!measured) return;
    const frame = requestAnimationFrame(() => setSeen(true));
    return () => cancelAnimationFrame(frame);
  }, [measured]);

  const shown = useSharedValue(1);
  const fade = useSharedValue(1);
  useEffect(() => {
    if (!latch.collapsed || latch.instant) return;
    if (motionReduced) {
      shown.set(0);
      fade.set(withTiming(0, { duration: REDUCED_FADE_MS, reduceMotion: ReduceMotion.Never }));
      return;
    }
    shown.set(withSpring(0, theme.motion.spring.smooth));
    fade.set(withTiming(0, { duration: theme.motion.dur.micro, easing: easing.exit }));
  }, [latch, motionReduced, shown, fade, theme]);
  const extrasHeight = parts?.extras ?? 0;
  const collapsing = useAnimatedStyle(() => ({ height: shown.get() * extrasHeight, opacity: fade.get() }));

  const openHelp = () => {
    Keyboard.dismiss();
    rememberOpener(howTo);
    router.push('/share-help');
  };

  const scroll = fit?.scroll ?? false;
  const accent = theme.colors.accent.fill;

  return (
    <View
      style={[
        styles.page,
        { justifyContent: scroll ? 'flex-start' : 'flex-end', paddingTop: scroll ? TOP_PADDING : 0, opacity: measured ? 1 : 0 },
        style,
      ]}
    >
      <View ref={headRef} onLayout={onPartLayout('head')}>
        {/* Level 2 under the screen title: React Native Web makes a heading with no level an h1. Native ignores it. */}
        <Text role="display" accessibilityRole="header" aria-level={2}>
          {t('onboarding.headline')}
        </Text>
      </View>
      <View style={styles.headGap} />
      {latch.collapsed && latch.instant ? null : (
        <Animated.View style={[styles.extrasClip, latch.collapsed ? collapsing : null]} aria-hidden={latch.collapsed}>
          <View ref={extrasRef} onLayout={onPartLayout('extras')} style={styles.extras}>
            <View style={styles.shareRow} aria-hidden>
              {SHARE_ROW.map((glyph) =>
                glyph === 'ours' ? (
                  <View key={glyph} style={styles.ourColumn}>
                    <View
                      style={[
                        styles.tile,
                        { backgroundColor: theme.colors.bg.surface, borderColor: accent },
                        theme.elevation.e1,
                        styles.ourTile,
                      ]}
                    >
                      <DropMark size={24} variant="solid" color={accent} />
                    </View>
                    <Text role="caption" numberOfLines={1}>
                      {t('onboarding.tileLabel')}
                    </Text>
                  </View>
                ) : (
                  <View key={glyph} style={[styles.tile, { backgroundColor: theme.colors.bg.surface }, theme.elevation.e1]}>
                    <Icon name={glyph} size={20} color="text.tertiary" />
                  </View>
                ),
              )}
            </View>
            <Text role="footnote" color="text.tertiary" style={styles.tip}>
              {t('onboarding.tip')}
            </Text>
          </View>
        </Animated.View>
      )}
      <View ref={restRef} onLayout={onPartLayout('rest')}>
        <View style={styles.steps}>
          {steps.map((step) => (
            <View key={step.number} accessible accessibilityLabel={step.accessibilityLabel} style={styles.step}>
              <WebLabel label={step.accessibilityLabel} />
              <View style={[styles.disc, { backgroundColor: theme.colors.bg.surface }, theme.elevation.e1]} aria-hidden={WEB_HIDDEN}>
                <Text role="numeric.m" weight={600}>
                  {step.number}
                </Text>
              </View>
              <Text role="body" style={styles.stepText} aria-hidden={WEB_HIDDEN}>
                {step.text}
              </Text>
            </View>
          ))}
        </View>
        <View accessible style={styles.promise}>
          <Icon name="shield-check" size={16} color="status.success" style={styles.promiseIcon} />
          <View style={styles.promiseText}>
            <Text role="footnote" color="text.secondary">
              {t('privacy.promise')}
            </Text>
            <Text role="footnote" color="text.secondary">
              {t('privacy.promiseDetail')}
            </Text>
          </View>
        </View>
        <Pressable
          ref={howTo}
          accessibilityRole="button"
          accessibilityLabel={t('onboarding.howSharingWorks')}
          pressedOpacity={0.6}
          ripple={false}
          hitSlop={hitSlopFor(LINK_HEIGHT, LINK_HEIGHT)}
          onPress={openHelp}
          style={styles.link}
        >
          <Text role="callout" weight={600}>
            {t('onboarding.howSharingWorks')}
          </Text>
          <Icon name="chevron-right" size={16} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, paddingBottom: PAGE_BOTTOM },
  headGap: { height: HEAD_GAP },
  extrasClip: { overflow: 'hidden' },
  // The illustration (72), 8, the tip (18), and the 20 under it, which compact hides with them.
  extras: { flexShrink: 0, paddingBottom: 20 },
  shareRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  tile: { width: TILE, height: TILE, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  ourColumn: { width: TILE, alignItems: 'center', gap: 4, overflow: 'visible' },
  ourTile: { borderWidth: 2 },
  tip: { marginTop: 8 },
  steps: { gap: 8 },
  step: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  disc: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  stepText: { flex: 1 },
  promise: { marginTop: 20, flexDirection: 'row', gap: 8 },
  promiseIcon: { marginTop: 1 },
  promiseText: { flex: 1 },
  link: { marginTop: 8, height: LINK_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
});
