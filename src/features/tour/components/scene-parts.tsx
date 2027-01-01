/**
 * What the pictures of the tour are made of (docs/DESIGN.md 7.10): the app's own shapes and colors, on a stage where
 * everything is larger (`ENLARGED`). What moves follows the scene's clock (../scene.ts), on the UI thread.
 */
import type { ReactNode } from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { Easing, type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { dockLift } from '@/features/save/dock/look';
import { drawsBoxShadow, motion, type TypeRole, type TypeToken, useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { themePlatform } from '@/theme/theme-root';
import { Icon, platformSide, Text, type ThemeColor, withAlpha } from '@/ui';
import { mixColor } from '@/ui/color';

import { during, ENLARGED, POST, SHARE_BUTTON, TAP_MS } from '../scene';

export type SceneProps = {
  /** Where the scene is, from 0 to its end. Read it in each animated style itself: Reanimated misses it in a helper. */
  clock: SharedValue<number>;
};

/** The curves of the motion tokens (4.2), as functions for the UI thread. */
export const curve = {
  enter: Easing.bezierFn(...motion.ease.enter),
  standard: Easing.bezierFn(...motion.ease.standard),
  inOut: Easing.bezierFn(...motion.ease.inOut),
} as const;

// --- Cards ---------------------------------------------------------------------------------------

/** How far a card stands out: the post lies on the canvas, the chip, a sheet and the Dock over it. */
type Level = 'e1' | 'e2' | 'e3' | 'dock';

/**
 * The fill, the shadow and the edge of a card. The edge has a layer of its own, or it would narrow what's in the card.
 *
 * Android 7 and 8 have no `boxShadow`, and `elevation`, which stands in for it elsewhere in the app, would draw a card
 * over everything that comes after it in the picture. So there a line shows where a white card ends.
 */
export function useCard(level: Level) {
  const theme = useTheme();
  const highContrast = useA11y((state) => state.highContrast);
  const { line, bg } = theme.colors;
  const { boxShadow, borderColor, backgroundColor } = theme.elevation[level === 'dock' ? 'e3' : level];
  const lineColor = highContrast ? line.border : theme.scheme === 'light' && !boxShadow ? line.separator : borderColor;
  const shadow = { boxShadow };
  return {
    fill: backgroundColor ?? bg.surface,
    lift: level === 'dock' ? dockLift(theme.scheme, shadow, theme.fixed.brand.volt, drawsBoxShadow(themePlatform)) : shadow,
    edge: lineColor ? { borderWidth: ENLARGED, borderColor: lineColor } : undefined,
  };
}

export type CardProps = { level: Level; radius: number; style?: StyleProp<ViewStyle>; children?: ReactNode };

export function Card({ level, radius, style, children }: CardProps) {
  const { fill, lift, edge } = useCard(level);
  const shape = { borderRadius: radius };
  return (
    <View style={[shape, { backgroundColor: fill }, lift, style]}>
      {edge ? <View style={[StyleSheet.absoluteFill, shape, edge]} /> : null}
      {children}
    </View>
  );
}

// --- What's in them ------------------------------------------------------------------------------

/** A line of text, as a bar. */
export function Bar({ width, height, style }: { width: number; height: number; style?: ViewStyle }) {
  const theme = useTheme();
  return <View style={[{ width, height, borderRadius: height / 2, backgroundColor: theme.colors.bg.pressed }, style]} />;
}

/** The words in a picture. They're part of it, so they don't grow with the system's text size. */
export function Words({
  role = 'subhead',
  weight = 600,
  color,
  children,
}: {
  role?: TypeRole;
  weight?: TypeToken['weight'];
  color?: ThemeColor;
  children: string;
}) {
  const { size, lineHeight, tracking } = useTheme().type[role];
  return (
    <Text
      role={role}
      weight={weight}
      color={color}
      allowFontScaling={false}
      numberOfLines={1}
      style={[styles.words, { fontSize: size * ENLARGED, lineHeight: lineHeight * ENLARGED, letterSpacing: tracking * ENLARGED }]}
    >
      {children}
    </Text>
  );
}

/** lucide's `play`, which src/ui/icon.tsx leaves out because it's only ever drawn filled. */
const PLAY = 'M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z';

/** The post's video: hills under a sun, with a play sign. The saved row has the same one, small and cut to a square. */
export function Video({ width, height, thumbnail = false }: { width: number; height: number; thumbnail?: boolean }) {
  const theme = useTheme();
  const { bg, text } = theme.colors;
  const shade = (alpha: number) => withAlpha(text.tertiary, alpha);
  return (
    <View style={[styles.video, { width, height, borderRadius: theme.radius.md * ENLARGED, backgroundColor: bg.pressed }]}>
      <Svg width={width} height={height} viewBox="0 0 232 100" preserveAspectRatio="xMidYMid slice">
        {/* In the square it moves in, or its edge would cut it in half. */}
        <Circle {...(thumbnail ? { cx: 145, cy: 21, r: 9 } : { cx: 166, cy: 32, r: 13 })} fill={shade(0.26)} />
        <Path d="M0 74C30 52 52 48 78 62S124 88 150 70s50-24 82-8V100H0Z" fill={shade(0.16)} />
        <Path d="M0 92C40 76 74 84 108 90s76-20 124-10V100H0Z" fill={shade(0.24)} />
        <Circle cx={116} cy={50} r={20} fill={bg.surface} />
        {/* A triangle looks centered a little to the right of the middle. */}
        <Path
          d={PLAY}
          transform="translate(107 40) scale(0.83)"
          fill={text.primary}
          stroke={text.primary}
          strokeWidth={2}
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

/**
 * The post every picture starts from, in outline. With `share`, the scene starts at its Share button, which gets a tap at
 * that moment.
 */
export function Post({ share }: { share?: SceneProps & { at: number } }) {
  const theme = useTheme();
  return (
    <>
      <Card level="e1" radius={36} style={styles.post}>
        <View style={styles.author}>
          <View style={[styles.avatar, { backgroundColor: theme.colors.bg.pressed }]} />
          <View style={styles.names}>
            <Bar width={130} height={14} />
            <Bar width={82} height={10} />
          </View>
        </View>
        <Video width={POST.width - 36} height={150} />
        <View style={styles.numbers}>
          <Icon name="heart" size={24} strokeWidth={2} color="text.tertiary" />
          <Bar width={34} height={10} style={styles.number} />
          <Icon name="message-circle" size={24} strokeWidth={2} color="text.tertiary" />
          <Bar width={24} height={10} />
        </View>
      </Card>
      {share ? <ShareButton {...share} /> : null}
    </>
  );
}

/** Share, as this platform draws it. After the tap it stays marked, so that the last picture still says where to tap. */
function ShareButton({ clock, at }: SceneProps & { at: number }) {
  const theme = useTheme();
  const mark = useAnimatedStyle(() => ({ opacity: during(clock.get(), [at, at + 160]) }));
  return (
    <>
      <Animated.View style={[styles.mark, { backgroundColor: theme.colors.accent.soft }, mark]} />
      <Tap clock={clock} at={at} {...SHARE_BUTTON} />
      <Icon name={platformSide() === 'ios' ? 'share' : 'share-2'} size={28} strokeWidth={2} style={styles.share} />
    </>
  );
}

// --- Taps ----------------------------------------------------------------------------------------

export type TapProps = SceneProps & {
  at: number;
  x: number;
  y: number;
  size?: number;
  /** On the fill of the main button, which is Volt in the dark theme. */
  onAccent?: boolean;
};

/**
 * A tap: a soft ring that grows and fades. Volt, with a darker edge in the light theme, where Volt can't be seen on white,
 * and ink on Volt. It goes under the words or the icon it hits.
 */
export function Tap({ clock, at, x, y, size = 90, onAccent = false }: TapProps) {
  const theme = useTheme();
  const { volt, ink } = theme.fixed.brand;
  const light = theme.scheme === 'light';
  const tint = onAccent && !light ? ink : volt;
  const ring = light && !onAccent ? mixColor(volt, theme.colors.accent.text, 0.5) : tint;
  const grow = useAnimatedStyle(() => {
    const t = during(clock.get(), [at, at + TAP_MS]);
    return { opacity: t < 0.12 ? t / 0.12 : (1 - t) / 0.88, transform: [{ scale: 0.3 + 0.7 * curve.enter(t) }] };
  });
  const place = { left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size / 2 };
  return <Animated.View style={[styles.tap, place, { borderColor: ring, backgroundColor: withAlpha(tint, 0.3) }, grow]} />;
}

/** The scale at `now` of what gets a tap: it gives way a little. */
export function pressed(now: number, at: number): number {
  'worklet';
  return 1 - 0.05 * Math.sin(Math.PI * during(now, [at, at + 260]));
}

const MARK = 54;

const styles = StyleSheet.create({
  words: { flexShrink: 1 },
  video: { overflow: 'hidden' },
  post: { position: 'absolute', ...POST, padding: 18, gap: 15 },
  author: { flexDirection: 'row', alignItems: 'center', gap: 15 },
  avatar: { width: 45, height: 45, borderRadius: 22.5 },
  names: { gap: 8 },
  numbers: { flexDirection: 'row', alignItems: 'center', gap: 9, height: 30, paddingLeft: 3 },
  number: { marginRight: 15 },
  mark: {
    position: 'absolute',
    left: SHARE_BUTTON.x - MARK / 2,
    top: SHARE_BUTTON.y - MARK / 2,
    width: MARK,
    height: MARK,
    borderRadius: MARK / 2,
  },
  share: { position: 'absolute', left: SHARE_BUTTON.x - 14, top: SHARE_BUTTON.y - 14 },
  tap: { position: 'absolute', borderWidth: 3 },
});
