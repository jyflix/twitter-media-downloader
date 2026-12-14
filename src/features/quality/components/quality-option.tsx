/**
 * One quality row (docs/DESIGN.md 6.14): the label (`headline`, tabular) with its BEST and DATA SAVER tags, the
 * dimensions and bitrate under it (`caption`, `text.tertiary`), the size (`numeric.m`, `text.secondary`) and a
 * reserved check column. At least 60 tall, directly on the sheet, with a hairline inset 16 below all but the last.
 *
 * - The check cross-fades (120) when the pick moves; rows are ready on the first frame, so nothing animates in.
 * - From font scale 1.5 the size moves under the label.
 * - A radio button in `pick` mode, a button in `save` mode, labeled "1080p, best, about 24 megabytes" (12.1).
 */
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { fadeIn, fadeOut, Icon, Pressable, Text } from '@/ui';

import type { QualityMode, QualityRow } from '../rows';

/** The check's cross-fade (4.3). */
const CHECK_FADE_MS = 120;
const CHECK = 20;

export type QualityOptionProps = {
  row: QualityRow;
  mode: QualityMode;
  /** The size sits under the label (font scale 1.5 and up). */
  sizeBelow: boolean;
  /** The hairline under the row. */
  separator: boolean;
  onPress: () => void;
};

export function QualityOption({ row, mode, sizeBelow, separator, onPress }: QualityOptionProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const tags = row.tags.map((tag) => (
    <View key={tag} style={[styles.tag, { backgroundColor: theme.colors.accent.soft }]}>
      <Text role="micro" color="accent.text">
        {tag === 'best' ? t('quality.tag.best') : t('quality.tag.dataSaver')}
      </Text>
    </View>
  ));
  const size = row.size ? (
    <Text role="numeric.m" color="text.secondary">
      {row.size}
    </Text>
  ) : null;

  return (
    <Pressable
      accessibilityRole={mode === 'pick' ? 'radio' : 'button'}
      // `aria-checked` reaches React Native and React Native Web alike (web drops `accessibilityState`). A save-mode
      // row is a plain button (12.1), whose selected state only the native screen readers announce.
      aria-checked={mode === 'pick' ? row.selected : undefined}
      accessibilityState={mode === 'pick' ? undefined : { selected: row.selected }}
      accessibilityLabel={row.accessibilityLabel}
      pressedBackground="bg.pressed"
      scale={false}
      onPress={onPress}
      style={styles.row}
    >
      <View style={styles.text}>
        <View style={styles.title}>
          <Text role="headline" tabular>
            {row.label}
          </Text>
          {tags}
        </View>
        {row.detail ? (
          <Text role="caption" color="text.tertiary">
            {row.detail}
          </Text>
        ) : null}
        {sizeBelow ? size : null}
      </View>
      {sizeBelow ? null : size}
      <View style={styles.check}>
        {row.selected ? (
          <Animated.View entering={fadeIn(motionReduced, CHECK_FADE_MS)} exiting={fadeOut(motionReduced, CHECK_FADE_MS)}>
            <Icon name="check" size={CHECK} color="accent.text" />
          </Animated.View>
        ) : null}
      </View>
      {separator ? <View style={[styles.hairline, { backgroundColor: theme.colors.line.separator }]} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Edge to edge on the sheet, so the pressed fill spans it; the content keeps the sheet's 16 pt padding.
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 60,
    marginHorizontal: -16,
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 12,
  },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  // 20 tall (6.14), as a minimum: containers never have fixed heights (3.2).
  tag: { minHeight: 20, borderRadius: 6, paddingHorizontal: 6, justifyContent: 'center' },
  check: { width: CHECK, height: CHECK, alignItems: 'center', justifyContent: 'center' },
  hairline: { position: 'absolute', left: 16, right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
});
