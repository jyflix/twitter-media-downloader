/**
 * X's share menu in the illustration (docs/DESIGN.md 6.28.1). It slides up over the post: a grabber, a row of four
 * app tiles with X Video's BrandTile second and named, and the Copy link row. The share pass rings and presses X
 * Video's tile, which grows as X Video opens; the copy pass rings and presses Copy link, whose link glyph turns into
 * a check. The other apps are neutral glyphs on `bg.field`, so only X Video's tile carries color.
 */
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { BrandTile, Icon, type IconName, platformSide, Text } from '@/ui';

import { trackAt } from '../loop';
import { SHEET, SHEET_PARTS, SHEET_TRAVEL } from '../scene';

export type DemoShareSheetProps = { clock: SharedValue<number> };

/** The apps around X Video: iOS ends its row with More (the share tip's "Tap More"). */
const OTHER_APPS: Readonly<Record<'ios' | 'android', readonly [IconName, IconName, IconName]>> = {
  ios: ['message-circle', 'mail', 'ellipsis'],
  android: ['message-circle', 'mail', 'send'],
};

/** BrandTile's 64 pt size, drawn at the row's 40 pt. */
const BRAND_SCALE = SHEET_PARTS.tile / 64;

export function DemoShareSheet({ clock }: DemoShareSheetProps) {
  const theme = useTheme();
  const { colors } = theme;
  const [first, third, fourth] = OTHER_APPS[platformSide()];

  const rise = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - trackAt('sheet', clock.get())) * SHEET_TRAVEL }] }));
  const tileRing = useAnimatedStyle(() => {
    const value = trackAt('tileRing', clock.get());
    return { opacity: value, transform: [{ scale: 1.12 - 0.12 * value }] };
  });
  const tile = useAnimatedStyle(() => {
    const time = clock.get();
    return { transform: [{ scale: (1 - 0.08 * trackAt('tilePress', time)) * (1 + 0.3 * trackAt('launch', time)) }] };
  });
  const rowRing = useAnimatedStyle(() => {
    const value = trackAt('rowRing', clock.get());
    return { opacity: value, transform: [{ scale: 1.04 - 0.04 * value }] };
  });
  const row = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.03 * trackAt('rowPress', clock.get()) }] }));
  const linkGlyph = useAnimatedStyle(() => ({ opacity: 1 - trackAt('copied', clock.get()) }));
  const checkGlyph = useAnimatedStyle(() => ({ opacity: trackAt('copied', clock.get()) }));

  const appTile = (name: IconName, index: number) => (
    <View key={name} style={[styles.tile, { left: tileLeft(index), backgroundColor: colors.bg.field, borderRadius: theme.radius.sm }]}>
      <Icon name={name} size={20} color="text.secondary" />
    </View>
  );
  const nameBar = (index: number) => (
    <View
      key={index}
      style={[styles.nameBar, { left: tileLeft(index) + (SHEET_PARTS.tile - NAME_BAR) / 2, backgroundColor: colors.line.border }]}
    />
  );

  return (
    <Animated.View
      style={[
        styles.sheet,
        { backgroundColor: colors.bg.elevated, borderTopLeftRadius: theme.radius.lg, borderTopRightRadius: theme.radius.lg },
        theme.elevation.e3,
        rise,
      ]}
    >
      <View style={[styles.grabber, { backgroundColor: colors.line.border }]} />
      {appTile(first, 0)}
      {appTile(third, 2)}
      {appTile(fourth, 3)}
      <Animated.View style={[styles.tileRing, { borderColor: colors.accent.text, borderRadius: theme.radius.sm + RING_GAP }, tileRing]} />
      <Animated.View style={[styles.tile, { left: tileLeft(SHEET_PARTS.appIndex) }, tile]}>
        <View style={styles.brand}>
          <BrandTile size={64} />
        </View>
      </Animated.View>
      {nameBar(0)}
      <Text role="caption" color="text.secondary" numberOfLines={1} maxFontSizeMultiplier={1} style={styles.appName}>
        {t('shareHelp.demo.app')}
      </Text>
      {nameBar(2)}
      {nameBar(3)}
      <Animated.View style={[styles.rowRing, { borderColor: colors.accent.text, borderRadius: theme.radius.sm + RING_GAP }, rowRing]} />
      <Animated.View style={[styles.copyRow, { backgroundColor: colors.bg.field, borderRadius: theme.radius.sm }, row]}>
        <View style={styles.rowGlyph}>
          <Animated.View style={[styles.glyphLayer, linkGlyph]}>
            <Icon name="link" size={16} color="text.secondary" />
          </Animated.View>
          <Animated.View style={[styles.glyphLayer, checkGlyph]}>
            <Icon name="check" size={16} color="accent.text" />
          </Animated.View>
        </View>
        <Text role="footnote" weight={500} numberOfLines={1} maxFontSizeMultiplier={1}>
          {t('shareHelp.demo.copyLink')}
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const tileLeft = (index: number) => SHEET_PARTS.tileX + index * SHEET_PARTS.tileStep;

const NAME_BAR = 28;
const RING_GAP = SHEET_PARTS.ringGap;
const { tile: TILE, copyRow: ROW } = SHEET_PARTS;

const styles = StyleSheet.create({
  sheet: { position: 'absolute', left: SHEET.x, top: SHEET.y, width: SHEET.width, height: SHEET.height, borderCurve: 'continuous' },
  grabber: {
    position: 'absolute',
    left: SHEET_PARTS.grabber.x,
    top: SHEET_PARTS.grabber.y,
    width: SHEET_PARTS.grabber.width,
    height: SHEET_PARTS.grabber.height,
    borderRadius: 2,
  },
  tile: {
    position: 'absolute',
    top: SHEET_PARTS.tileY,
    width: TILE,
    height: TILE,
    alignItems: 'center',
    justifyContent: 'center',
    borderCurve: 'continuous',
  },
  // BrandTile's 64 pt tile, centered on the 40 pt slot and scaled down to it.
  brand: { position: 'absolute', left: (TILE - 64) / 2, top: (TILE - 64) / 2, transform: [{ scale: BRAND_SCALE }] },
  tileRing: {
    position: 'absolute',
    left: tileLeft(SHEET_PARTS.appIndex) - RING_GAP,
    top: SHEET_PARTS.tileY - RING_GAP,
    width: TILE + 2 * RING_GAP,
    height: TILE + 2 * RING_GAP,
    borderWidth: 2,
    borderCurve: 'continuous',
  },
  nameBar: { position: 'absolute', top: SHEET_PARTS.labelY + 4, width: NAME_BAR, height: 5, borderRadius: 2.5 },
  appName: {
    position: 'absolute',
    left: tileLeft(SHEET_PARTS.appIndex) - (SHEET_PARTS.tileStep - TILE) / 2,
    top: SHEET_PARTS.labelY - 1,
    width: SHEET_PARTS.tileStep,
    textAlign: 'center',
  },
  rowRing: {
    position: 'absolute',
    left: ROW.x - RING_GAP,
    top: ROW.y - RING_GAP,
    width: ROW.width + 2 * RING_GAP,
    height: ROW.height + 2 * RING_GAP,
    borderWidth: 2,
    borderCurve: 'continuous',
  },
  copyRow: {
    position: 'absolute',
    left: ROW.x,
    top: ROW.y,
    width: ROW.width,
    height: ROW.height,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    borderCurve: 'continuous',
  },
  rowGlyph: { width: 16, height: 16 },
  glyphLayer: { position: 'absolute', top: 0, left: 0 },
});
