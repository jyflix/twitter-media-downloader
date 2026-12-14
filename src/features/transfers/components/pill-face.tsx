/**
 * What the TransferPill and the iOS 26 accessory show (docs/DESIGN.md 6.20): the lead (a 20 pt ring, or a 16 pt icon),
 * the text (`footnote` 600, tabular, one line) and `chevron-right` 16 in `text.tertiary`. `inline` is the accessory's
 * inline placement: the lead and the percentage only. A new lead cross-fades (120).
 *
 * The ring tweens over a second, the pace of the pill's text (9.5), so it moves smoothly between updates.
 */
import { StyleSheet, View } from 'react-native';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';

import { motion } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { fadeIn, fadeOut, Icon, ProgressRing, Text } from '@/ui';

import { PILL_TEXT_INTERVAL_MS, type PillContent } from '../pill';

export type PillFaceProps = {
  content: PillContent;
  /** The accessory's inline placement: the lead and the percentage. */
  inline?: boolean;
};

export function PillFace({ content, inline = false }: PillFaceProps) {
  const motionReduced = useA11y((state) => state.motionReduced);
  const { lead } = content;
  const label = inline ? content.percent : content.text;
  return (
    <View style={styles.row}>
      <LayoutAnimationConfig skipEntering skipExiting>
        <Animated.View
          key={lead.kind === 'ring' ? 'ring' : `${lead.icon}:${lead.color}`}
          entering={fadeIn(motionReduced, motion.dur.micro)}
          exiting={fadeOut(motionReduced, motion.dur.micro)}
          style={styles.lead}
        >
          {lead.kind === 'ring' ? (
            <ProgressRing size={20} progress={lead.progress} duration={PILL_TEXT_INTERVAL_MS} />
          ) : (
            <Icon name={lead.icon} size={16} color={lead.color} />
          )}
        </Animated.View>
      </LayoutAnimationConfig>
      {label ? (
        <Text role="footnote" weight={600} tabular numberOfLines={1} style={inline ? undefined : styles.text}>
          {label}
        </Text>
      ) : null}
      {inline ? null : <Icon name="chevron-right" size={16} color="text.tertiary" />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lead: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  text: { flexShrink: 1 },
});
