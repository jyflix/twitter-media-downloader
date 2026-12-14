/**
 * The Dock's primary button in the illustration (docs/DESIGN.md 6.28.1), a small Charge (4.3): Paste (copy pass) or
 * Save video on `accent.fill`; a touch presses it; for Save the face closes to a seed and fills along
 * `progress.track`, then the pill closes to a disc and the done check pops in with a widening `accent.spark` ring.
 */
import { StyleSheet } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { t, tp } from '@/copy';
import { useTheme } from '@/theme';
import { Icon, Text } from '@/ui';

import { trackAt } from '../loop';
import { PRIMARY } from '../scene';

export type DemoPrimaryProps = { clock: SharedValue<number> };

const WIDTH = PRIMARY.width;
const HEIGHT = PRIMARY.height;
/** The fill's seed and the done disc: a circle as tall as the button. */
const SEED = HEIGHT;

export function DemoPrimary({ clock }: DemoPrimaryProps) {
  const theme = useTheme();
  const { colors } = theme;
  // As on the real done disc (4.3): a Volt check on the ink disc in light, an ink check on the Volt disc in dark.
  const checkColor = theme.scheme === 'light' ? theme.fixed.brand.volt : theme.fixed.brand.ink;

  const press = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.04 * trackAt('press', clock.get()) }] }));
  const shape = useAnimatedStyle(() => {
    const width = WIDTH - (WIDTH - SEED) * trackAt('disc', clock.get());
    return { width, left: (WIDTH - width) / 2 };
  });
  const fill = useAnimatedStyle(() => {
    const time = clock.get();
    const width = WIDTH - (WIDTH - SEED) * trackAt('disc', time);
    return { width: SEED + (width - SEED) * trackAt('fill', time) };
  });
  const paste = useAnimatedStyle(() => ({ opacity: trackAt('pasteLabel', clock.get()) }));
  const save = useAnimatedStyle(() => ({ opacity: trackAt('saveLabel', clock.get()) }));
  const check = useAnimatedStyle(() => {
    const value = trackAt('check', clock.get());
    return { opacity: Math.min(1, value * 4), transform: [{ scale: value }] };
  });
  const ring = useAnimatedStyle(() => {
    const value = trackAt('ring', clock.get());
    return { opacity: value > 0 && value < 1 ? 0.8 * (1 - value) : 0, transform: [{ scale: 1 + 0.8 * value }] };
  });

  return (
    <Animated.View style={[styles.button, press]}>
      <Animated.View style={[styles.shape, { backgroundColor: colors.progress.track }, shape]}>
        <Animated.View style={[styles.fill, { backgroundColor: colors.accent.fill }, fill]} />
      </Animated.View>
      <Animated.View style={[styles.label, paste]}>
        <Icon name="clipboard-paste" size={16} color="accent.on" />
        <Text role="footnote" weight={600} color="accent.on" numberOfLines={1} maxFontSizeMultiplier={1}>
          {t('shareHelp.demo.paste')}
        </Text>
      </Animated.View>
      <Animated.View style={[styles.label, save]}>
        <Icon name="arrow-down-to-line" size={16} color="accent.on" />
        <Text role="footnote" weight={600} color="accent.on" numberOfLines={1} maxFontSizeMultiplier={1}>
          {tp('dock.primary.saveVideo', 1)}
        </Text>
      </Animated.View>
      <Animated.View style={[styles.ring, { borderColor: colors.accent.spark }, ring]} />
      <Animated.View style={[styles.check, check]}>
        <Icon name="check" size={20} colorValue={checkColor} />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: { position: 'absolute', left: PRIMARY.x, top: PRIMARY.y, width: WIDTH, height: HEIGHT },
  shape: { position: 'absolute', top: 0, height: HEIGHT, borderRadius: HEIGHT / 2, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, height: HEIGHT, borderRadius: HEIGHT / 2 },
  label: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: WIDTH,
    height: HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  ring: {
    position: 'absolute',
    left: (WIDTH - SEED) / 2,
    top: 0,
    width: SEED,
    height: SEED,
    borderRadius: SEED / 2,
    borderWidth: 2,
  },
  check: {
    position: 'absolute',
    left: (WIDTH - SEED) / 2,
    top: 0,
    width: SEED,
    height: SEED,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
