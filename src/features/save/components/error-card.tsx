/**
 * ErrorCard A (docs/DESIGN.md 6.18, 8.2–8.5): a resolve error on the Save canvas, in place of the PostCard. Radius 26,
 * padding 20, `bg.surface`, e1. A 56 pt disc with the error's 28 pt icon (neutral: `bg.field` and `text.secondary`;
 * warning: the warning container and `status.warning`; a rate limit: a 64 pt disc with the 64 pt ring draining
 * around it), 16, the title (`title3`) and body (`body`, `text.secondary`), X's own words under "FROM X" when they add
 * something (8.3.6), and the one in-card tertiary action 12 below. The primary action is always in the Dock.
 *
 * - The no-media mini preview (8.5) sits above the title: a 24 pt avatar, the name and handle, and two lines of text.
 * - Motion (4.3): it fades in at E + 60 (220, `ease.enter`) while rising 12 pt (`spring.smooth`); the disc pops from
 *   0.6 at E + 120 (`spring.pop`). No shake, ever. Reduce Motion: a 150 ms fade. The ring keeps draining (4.5).
 * - **Accessibility** (12.1, 12.2): the title and body are one element, "{title}. {body}", a heading; then the FROM X
 *   block, then the action. The card announces itself once per failure, 200 ms after it appears, while Save is the
 *   focused screen.
 */
import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { type HostInstance, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';

import type { ErrorPreview } from '@/engine/errors';
import type { ErrorAction, ErrorView } from '@/features/errors';
import { avatarImage, handleLine, monogram } from '@/features/post';
import { LOCAL_IMAGES } from '@/features/post/local-images';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { announceOnce, BUTTON, Button, easing, type FocusTarget, Icon, ProgressRing, REDUCED_FADE_MS, resolveColor, Text } from '@/ui';

import { discLook, ringFraction } from '../screen/error-card';

/** The card's entrance (4.3): the card at E + 60, the disc at E + 120. */
const CARD_DELAY_MS = 60;
const DISC_DELAY_MS = 120;
/** "{title}. {body}" is spoken at E + 200 (4.3); the card mounts at E. */
const ANNOUNCE_DELAY_MS = 200;
const AVATAR = 24;

export type ErrorCardProps = {
  view: ErrorView;
  /** When a rate limit's wait ends (epoch ms): the ring drains to empty then. */
  retryAt?: number;
  /** Keeps the announcement to once per failure (12.2). */
  announcementKey: string;
  /** The in-card action ran; `opener` is its button, where focus returns from a sheet. */
  onAction: (action: ErrorAction, opener: FocusTarget) => void;
  style?: StyleProp<ViewStyle>;
};

export function ErrorCard({ view, retryAt, announcementKey, onAction, style }: ErrorCardProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const focused = useIsFocused();
  const actionRef = useRef<HostInstance>(null);
  const look = discLook(view.tone);
  const countdown = view.countdown;

  const opacity = useSharedValue(0);
  const rise = useSharedValue(motionReduced ? 0 : 12);
  const pop = useSharedValue(motionReduced ? 1 : 0.6);
  useEffect(() => {
    if (motionReduced) {
      rise.set(0);
      pop.set(1);
      opacity.set(withDelay(CARD_DELAY_MS, withTiming(1, { duration: REDUCED_FADE_MS, reduceMotion: ReduceMotion.Never })));
      return;
    }
    opacity.set(withDelay(CARD_DELAY_MS, withTiming(1, { duration: theme.motion.dur.base, easing: easing.enter })));
    rise.set(withDelay(CARD_DELAY_MS, withSpring(0, theme.motion.spring.smooth)));
    pop.set(withDelay(DISC_DELAY_MS, withSpring(1, theme.motion.spring.pop)));
  }, [motionReduced, opacity, rise, pop, theme]);
  const entrance = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ translateY: rise.get() }] }));
  const discPop = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));

  const announcement = view.announcement;
  const speak = useEffectEvent((key: string) => {
    if (announcement) announceOnce(key, announcement);
  });
  useEffect(() => {
    if (!focused) return;
    const timer = setTimeout(() => speak(announcementKey), ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [focused, announcementKey]);

  const secondary = view.secondary;
  const external = secondary?.url !== undefined || secondary?.icon === 'arrow-up-right';

  return (
    <Animated.View style={[styles.card, { backgroundColor: theme.colors.bg.surface }, theme.elevation.e1, entrance, style]}>
      <Animated.View style={discPop}>
        {countdown ? (
          <RateLimitDisc icon={view.icon} totalMs={countdown.totalMs} remainingMs={countdown.remainingMs} retryAt={retryAt} />
        ) : (
          <View
            style={[styles.disc, { backgroundColor: resolveColor(theme, look.disc) }]}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {view.icon ? <Icon name={view.icon} size={28} color={look.icon} /> : null}
          </View>
        )}
      </Animated.View>
      {view.preview ? <MiniPreview preview={view.preview} /> : null}
      <View accessible accessibilityRole="header" accessibilityLabel={view.accessibilityLabel} style={styles.words}>
        {view.title ? <Text role="title3">{view.title}</Text> : null}
        {view.body ? (
          <Text role="body" color="text.secondary">
            {view.body}
          </Text>
        ) : null}
      </View>
      {view.fromX ? (
        <View accessible style={[styles.fromX, { backgroundColor: theme.colors.bg.field }]}>
          <Text role="micro" color="text.tertiary">
            {view.fromX.label}
          </Text>
          {/* 8.3.6: X's words are shown in curly quotes. */}
          <Text role="postText">{`“${view.fromX.text}”`}</Text>
        </View>
      ) : null}
      {secondary ? (
        <Button
          ref={actionRef}
          variant="tertiary"
          label={secondary.label}
          accessibilityLabel={secondary.accessibilityLabel}
          accessibilityHint={secondary.accessibilityHint}
          icon={external || secondary.icon === 'chevron-right' ? undefined : secondary.icon}
          trailingIcon={external ? 'arrow-up-right' : secondary.id === 'howToSave' ? 'chevron-right' : undefined}
          onPress={() => onAction(secondary, actionRef)}
          style={styles.action}
        />
      ) : null}
    </Animated.View>
  );
}

/**
 * The rate limit's disc (8.2): 64 pt in the warning container, its ring draining linearly to empty when X's wait ends.
 * The drain carries information, so it keeps running with Reduce Motion (4.5).
 */
function RateLimitDisc({
  icon,
  totalMs,
  remainingMs,
  retryAt,
}: {
  icon: ErrorView['icon'];
  totalMs: number;
  remainingMs: number;
  retryAt?: number;
}) {
  const theme = useTheme();
  const drain = useSharedValue(ringFraction(remainingMs, totalMs));
  useEffect(() => {
    if (retryAt === undefined) return;
    const left = Math.max(0, retryAt - Date.now());
    drain.set(ringFraction(left, totalMs));
    drain.set(withTiming(0, { duration: left, easing: easing.linear, reduceMotion: ReduceMotion.Never }));
  }, [retryAt, totalMs, drain]);

  return (
    <View
      style={[styles.rateDisc, { backgroundColor: theme.colors.status.warningContainer }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <ProgressRing size={64} tone="warning" progress={drain}>
        {icon ? <Icon name={icon} size={28} color="status.warning" /> : null}
      </ProgressRing>
    </View>
  );
}

/** The no-media mini preview (8.5): which post it was, read as one element. */
function MiniPreview({ preview }: { preview: ErrorPreview }) {
  const theme = useTheme();
  const author = preview.author;
  const uri = avatarImage(author, LOCAL_IMAGES);
  const [failed, setFailed] = useState<string>();
  const letter = monogram(author.name, author.handle);
  const text = preview.text.trim();

  return (
    <View accessible style={styles.preview}>
      <View style={styles.previewAuthor}>
        <View
          style={[
            styles.avatar,
            { borderRadius: author.avatarShape === 'square' ? 6 : AVATAR / 2, backgroundColor: theme.colors.bg.field },
          ]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          accessibilityIgnoresInvertColors
        >
          {uri && uri !== failed ? (
            <Image
              source={{ uri }}
              contentFit="cover"
              cachePolicy="memory-disk"
              onError={() => setFailed(uri)}
              style={StyleSheet.absoluteFill}
            />
          ) : letter ? (
            <Text role="caption" color="text.secondary" allowFontScaling={false}>
              {letter}
            </Text>
          ) : (
            <Icon name="user" size={14} color="text.tertiary" />
          )}
        </View>
        <Text role="name" numberOfLines={1} style={styles.previewName}>
          {author.name}
        </Text>
        <Text role="footnote" color="text.secondary" numberOfLines={1} style={styles.previewHandle}>
          {handleLine(author.handle, undefined, 0)}
        </Text>
      </View>
      {text ? (
        <Text role="postText" color="text.secondary" numberOfLines={2}>
          {text}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 26, borderCurve: 'continuous', padding: 20 },
  disc: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  rateDisc: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  words: { marginTop: 16, gap: 4 },
  preview: { marginTop: 16, gap: 6 },
  previewAuthor: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: AVATAR, height: AVATAR, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  previewName: { flexShrink: 1 },
  previewHandle: { flexShrink: 2 },
  fromX: { marginTop: 12, borderRadius: 14, borderCurve: 'continuous', padding: 12, gap: 4 },
  // The tertiary button's label lines up with the card's text (its own padding hangs into the card's).
  action: { marginTop: 12, alignSelf: 'flex-start', marginLeft: -BUTTON.M.paddingX },
});
