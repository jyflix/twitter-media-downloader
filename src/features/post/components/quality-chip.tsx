/**
 * QualityChip (docs/DESIGN.md 6.6): a 56 pt `bg.field` circle showing the quality that will be saved, "1080p", or
 * "Best", "Saver" or "Mixed" for a batch, with a 6 pt `accent.text` dot above the text for a Data saver choice.
 * Tapping opens the quality sheet. The screen decides when it shows (never for GIFs, photos, "Ask every time" or
 * during a transfer) and what it says; the Dock model already computes both.
 *
 * The text is capped, so on iOS a long press with large text shows it in the Large Content Viewer (12.3).
 */
import type { Ref } from 'react';
import { type HostInstance, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { DISABLED_OPACITY, Pressable, Text } from '@/ui';

/** The chip's diameter (6.6). */
const SIZE = 56;
/** The Data saver dot. */
const DOT = 6;

export type QualityChipProps = {
  /** "1080p", "Best", "Saver", "Mixed". */
  label: string;
  /** A Data saver choice: the dot above the text. */
  saver?: boolean;
  onPress: () => void;
  /** Default "Quality: {label}" (`a11y.quality.chip`). */
  accessibilityLabel?: string;
  /** Default "Opens quality options" (`a11y.quality.chipHint`). */
  accessibilityHint?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /** The chip's host view: the Dock's opener, where focus returns when the quality sheet closes (12.2). */
  ref?: Ref<HostInstance>;
};

export function QualityChip({
  label,
  saver = false,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  disabled = false,
  style,
  ref,
}: QualityChipProps) {
  const theme = useTheme();
  const spoken = accessibilityLabel ?? t('a11y.quality.chip', { label });

  return (
    <Pressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={spoken}
      accessibilityHint={accessibilityHint ?? t('a11y.quality.chipHint')}
      accessibilityState={{ disabled }}
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={label}
      onPress={onPress}
      disabled={disabled}
      opacity={disabled ? DISABLED_OPACITY : 1}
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
