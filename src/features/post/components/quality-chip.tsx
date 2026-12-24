/**
 * The round button that shows the quality a save will have and opens the quality sheet (docs/DESIGN.md 6.6): "1080p", or
 * "Best", "Saver" or "Mixed" for several videos. When it shows and what it says comes from the Dock's model
 * (src/features/save/dock-model.ts).
 *
 * Its text shrinks to fit the circle, so on iOS a long press shows it in the Large Content Viewer (12.3).
 */
import type { Ref } from 'react';
import { type HostInstance, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';
import { Pressable, Text } from '@/ui';

const SIZE = 56;
const DOT = 6;

export type QualityChipProps = {
  /** "1080p", "Best", "Saver", "Mixed". */
  label: string;
  /** A Data saver choice: the dot above the text. */
  saver?: boolean;
  onPress: () => void;
  /** "Quality: 1080p". */
  accessibilityLabel: string;
  accessibilityHint: string;
  style?: StyleProp<ViewStyle>;
  /** Where screen-reader focus returns when the quality sheet closes. */
  ref?: Ref<HostInstance>;
};

export function QualityChip({ label, saver = false, onPress, accessibilityLabel, accessibilityHint, style, ref }: QualityChipProps) {
  const theme = useTheme();

  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={label}
      onPress={onPress}
      background="bg.field"
      pressedBackground="bg.pressed"
      ripple="field"
      rippleRadius={SIZE / 2}
      style={[styles.chip, style]}
    >
      {saver ? <View style={[styles.dot, { backgroundColor: theme.colors.accent.text }]} /> : null}
      <Text role="numeric.m" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.label}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, marginBottom: 2 },
  label: { textAlign: 'center' },
});
