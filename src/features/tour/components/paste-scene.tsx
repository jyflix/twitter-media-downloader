/**
 * The tour's second picture: Share leads to Copy link, whose chip turns into the link and waits. A tap on the Dock's button
 * then brings it into the field, as Paste does.
 */
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { Icon } from '@/ui';

import { between, CHIP, DOCK_BOX, DOCK_BUTTON, DOCK_FIELD, during, PASTE, SHARE_BUTTON } from '../scene';
import { Card, curve, Post, pressed, type SceneProps, Tap, Words } from './scene-parts';

/** Between the chip in the field and the field's edge. */
const INSET = (DOCK_FIELD.height - CHIP.height) / 2;
/** The chip in the field, where it ends. */
const LANDED = { left: DOCK_BOX.left + DOCK_FIELD.left + INSET, top: DOCK_BOX.top + DOCK_FIELD.top + INSET };
/** The chip over the post, where it waits. */
const WAITING = { left: 120, top: 171 };
/** The middle of its right part, which is all there is of it while it says Copy link. */
const COPY_LINK = { x: CHIP.width - CHIP.copyWidth / 2, y: CHIP.height / 2 };

export function PasteScene({ clock }: SceneProps) {
  const theme = useTheme();
  const { bg, accent } = theme.colors;
  const chip = useAnimatedStyle(() => {
    const now = clock.get();
    const rise = curve.enter(during(now, PASTE.rise));
    const fly = curve.inOut(during(now, PASTE.fly));
    // It comes out of the Share button, waits over the post, and flies to the field.
    const x = between(between(SHARE_BUTTON.x - COPY_LINK.x, WAITING.left, rise), LANDED.left, fly);
    const y = between(between(SHARE_BUTTON.y - COPY_LINK.y, WAITING.top, rise), LANDED.top, fly);
    return {
      opacity: Math.min(1, 3 * rise),
      transform: [{ translateX: x }, { translateY: y }, { scale: between(0.3, 1, rise) * pressed(now, PASTE.tapCopy) }],
    };
  });
  // In the field, only its words are left of the chip.
  const paper = useAnimatedStyle(() => ({
    left: between(CHIP.width - CHIP.copyWidth, 0, curve.standard(during(clock.get(), PASTE.copied))),
    opacity: 1 - during(clock.get(), PASTE.land),
  }));
  const copyLink = useAnimatedStyle(() => ({ opacity: 1 - during(clock.get(), [PASTE.copied[0], PASTE.copied[0] + 80]) }));
  const link = useAnimatedStyle(() => ({ opacity: during(clock.get(), [PASTE.copied[0] + 80, PASTE.copied[1]]) }));
  const placeholder = useAnimatedStyle(() => ({ opacity: 1 - during(clock.get(), [PASTE.land[0] - 160, PASTE.land[0]]) }));
  const press = useAnimatedStyle(() => ({ transform: [{ scale: pressed(clock.get(), PASTE.tapPaste) }] }));

  return (
    <>
      <Post share={{ clock, at: PASTE.tapShare }} />
      <Card level="dock" radius={51} style={styles.dock}>
        <View style={[styles.field, { backgroundColor: bg.field }]}>
          <Animated.View style={placeholder}>
            <Words role="callout" weight={400} color="text.tertiary">
              {t('input.placeholder')}
            </Words>
          </Animated.View>
        </View>
        <Animated.View style={[styles.button, { backgroundColor: accent.fill }, press]}>
          {/* Beside the words, and clipped to the button like Android's ripple. */}
          <Tap clock={clock} at={PASTE.tapPaste} onAccent x={0.82 * DOCK_BUTTON.width} y={DOCK_BUTTON.height / 2} />
          <Icon name="clipboard-paste" size={28} strokeWidth={2} color="accent.on" />
          <Words role="headline" weight={700} color="accent.on">
            {t('tour.picture.paste')}
          </Words>
        </Animated.View>
      </Card>
      <Animated.View style={[styles.chip, chip]}>
        <Animated.View style={[styles.paper, paper]}>
          {/* Lighter than the Dock and its field in the dark theme too, since it lies over them. */}
          <Card
            level="e2"
            radius={CHIP.height / 2}
            style={[StyleSheet.absoluteFill, theme.scheme === 'dark' ? { backgroundColor: bg.pressed } : null]}
          />
        </Animated.View>
        <Tap clock={clock} at={PASTE.tapCopy} {...COPY_LINK} />
        <Animated.View style={[styles.words, styles.copyLink, copyLink]}>
          <Icon name="link" size={24} strokeWidth={2} />
          <Words>{t('tour.picture.copyLink')}</Words>
        </Animated.View>
        <Animated.View style={[styles.words, styles.link, link]}>
          <Icon name="link" size={24} strokeWidth={2} color="text.secondary" />
          <Words>{t('tour.picture.link')}</Words>
        </Animated.View>
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', ...DOCK_BOX },
  field: { position: 'absolute', ...DOCK_FIELD, borderRadius: DOCK_FIELD.height / 2, paddingLeft: 27, justifyContent: 'center' },
  button: {
    position: 'absolute',
    ...DOCK_BUTTON,
    borderRadius: DOCK_BUTTON.height / 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    overflow: 'hidden',
  },
  chip: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: CHIP.width,
    height: CHIP.height,
    transformOrigin: [COPY_LINK.x, COPY_LINK.y, 0],
  },
  paper: { position: 'absolute', top: 0, right: 0, bottom: 0 },
  words: { position: 'absolute', top: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 9 },
  copyLink: { width: CHIP.copyWidth, justifyContent: 'center' },
  link: { left: 0, paddingHorizontal: 20 },
});
