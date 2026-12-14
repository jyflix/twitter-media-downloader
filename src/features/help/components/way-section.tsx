/**
 * One way to save in the How to save from X sheet (docs/DESIGN.md 6.28): its header (`headline`, a level-3
 * heading under the sheet's title), the Fastest tag on the first way, its numbered steps, and its footnote.
 */
import { StyleSheet, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { useTheme } from '@/theme';
import { Text } from '@/ui';

import type { GuideWay } from '../guide';
import { StepRow } from './step-row';

export type WaySectionProps = {
  way: GuideWay;
  clock: SharedValue<number>;
};

export function WaySection({ way, clock }: WaySectionProps) {
  const theme = useTheme();
  return (
    <View>
      <View style={styles.head}>
        <Text role="headline" accessibilityRole="header" aria-level={3}>
          {way.title}
        </Text>
        {way.tag ? (
          <View style={[styles.tag, { backgroundColor: theme.colors.accent.soft, borderRadius: theme.radius.xs }]}>
            <Text role="caption" weight={600} color="accent.text">
              {way.tag}
            </Text>
          </View>
        ) : null}
      </View>
      {way.steps.map((step) => (
        <StepRow key={step.id} step={step} clock={clock} />
      ))}
      {way.tip ? (
        <Text role="footnote" color="text.secondary" style={styles.tip}>
          {way.tip}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4, marginBottom: 4 },
  tag: { minHeight: 20, paddingHorizontal: 6, justifyContent: 'center', borderCurve: 'continuous' },
  tip: { marginTop: 4 },
});
