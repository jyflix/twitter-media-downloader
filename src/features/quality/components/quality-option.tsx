/**
 * One quality in the sheet (docs/DESIGN.md 6.14): the label with its BEST and DATA SAVER tags, the dimensions and bitrate
 * under it, the size, and a check whose room is always there. A radio button: "1080p, best, 24 megabytes".
 */
import { StyleSheet, View } from 'react-native';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { EnteringView, fadeIn, fadeOut, Icon, Pressable, Text } from '@/ui';

import type { QualityRow } from '../rows';

/** The check's cross-fade as the pick moves. */
const CHECK_FADE_MS = 120;
const CHECK = 20;

export type QualityOptionProps = {
  row: QualityRow;
  /** The size stands under the label, not beside it. */
  sizeBelow: boolean;
  /** The hairline under the row. */
  separator: boolean;
  onPress: () => void;
};

export function QualityOption({ row, sizeBelow, separator, onPress }: QualityOptionProps) {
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
      accessibilityRole="radio"
      // Not `accessibilityState`, which React Native Web drops. React Native maps `aria-checked` to the same state.
      aria-checked={row.selected}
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
          <EnteringView entering={fadeIn(motionReduced, CHECK_FADE_MS)} exiting={fadeOut(motionReduced, CHECK_FADE_MS)}>
            <Icon name="check" size={CHECK} color="accent.text" />
          </EnteringView>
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
  // A minimum height, so that large text fits.
  tag: { minHeight: 20, borderRadius: 6, paddingHorizontal: 6, justifyContent: 'center' },
  check: { width: CHECK, height: CHECK, alignItems: 'center', justifyContent: 'center' },
  hairline: { position: 'absolute', left: 16, right: 0, bottom: 0, height: StyleSheet.hairlineWidth },
});
