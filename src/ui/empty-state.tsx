/**
 * EmptyState (docs/DESIGN.md 6.24): a centered column at most 320 wide, padding 24. Illustration (120 × 120) → 20 →
 * title (`title2`, a header) → 8 → body (`body`, `text.secondary`) and its numbered steps (`footnote`) → 24 →
 * an M secondary button and an optional tertiary link.
 *
 * - `illustration="library"`: three stacked 88 × 64 cards (radius 12, `skeleton.base`, 1 pt `line.border`), each
 *   8 pt down and right of the one behind; the front one carries the mono Drop mark at 28 pt in `text.primary`.
 * - `illustration="error"`: `circle-alert` 40 in `text.secondary` (8.9).
 * - `on`: what it sits on, for the secondary button's fill: the canvas (the Library) or a surface (a sheet).
 */
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { DropMark } from './brand/drop-mark';
import { Button } from './button';
import { Icon } from './icon';
import { Text } from './text';

export type EmptyStateAction = { label: string; onPress: () => void };

export type EmptyStateProps = {
  title: string;
  body?: string;
  /** Numbered steps under the body. */
  steps?: readonly string[];
  /** Default: none. */
  illustration?: 'library' | 'error';
  /** The M secondary button. */
  action?: EmptyStateAction;
  /** The tertiary link under it. */
  link?: EmptyStateAction;
  /** Default `canvas`. */
  on?: 'canvas' | 'surface';
  style?: StyleProp<ViewStyle>;
};

const CARD = { width: 88, height: 64, radius: 12, step: 8 } as const;
const ILLUSTRATION = 120;

export function EmptyState({ title, body, steps = [], illustration, action, link, on = 'canvas', style }: EmptyStateProps) {
  const hasText = body !== undefined || steps.length > 0;
  return (
    <View style={[styles.column, style]}>
      {illustration ? (
        <View style={styles.illustration} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {illustration === 'library' ? <LibraryCards /> : <Icon name="circle-alert" size={40} color="text.secondary" />}
        </View>
      ) : null}
      <Text role="title2" accessibilityRole="header" style={styles.center}>
        {title}
      </Text>
      {hasText ? (
        // Body and steps read as one element.
        <View accessible style={styles.body}>
          {body !== undefined ? (
            <Text color="text.secondary" style={styles.center}>
              {body}
            </Text>
          ) : null}
          {steps.map((step, index) => (
            <Text key={step} role="footnote" color="text.secondary" style={styles.center}>
              {`${index + 1}. ${step}`}
            </Text>
          ))}
        </View>
      ) : null}
      {action || link ? (
        <View style={styles.actions}>
          {action ? <Button variant="secondary" size="M" on={on} label={action.label} onPress={action.onPress} /> : null}
          {link ? <Button variant="tertiary" size="M" on={on} label={link.label} onPress={link.onPress} /> : null}
        </View>
      ) : null}
    </View>
  );
}

/** The Library illustration: three cards stacked back to front, offset 8 pt down and right each. */
function LibraryCards() {
  const theme = useTheme();
  const card: ViewStyle = {
    position: 'absolute',
    width: CARD.width,
    height: CARD.height,
    borderRadius: CARD.radius,
    borderWidth: 1,
    borderColor: theme.colors.line.border,
    backgroundColor: theme.colors.skeleton.base,
    alignItems: 'center',
    justifyContent: 'center',
  };
  const left = (ILLUSTRATION - CARD.width - 2 * CARD.step) / 2;
  const top = (ILLUSTRATION - CARD.height - 2 * CARD.step) / 2;
  return (
    <>
      {[0, 1, 2].map((depth) => (
        <View key={depth} style={[card, { left: left + depth * CARD.step, top: top + depth * CARD.step }]}>
          {depth === 2 ? <DropMark size={28} variant="mono" color={theme.colors.text.primary} /> : null}
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  column: { alignSelf: 'center', alignItems: 'center', width: '100%', maxWidth: 320, padding: 24 },
  illustration: { width: ILLUSTRATION, height: ILLUSTRATION, marginBottom: 20, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  body: { marginTop: 8, gap: 8, alignItems: 'center' },
  actions: { marginTop: 24, gap: 8, alignItems: 'center' },
});
