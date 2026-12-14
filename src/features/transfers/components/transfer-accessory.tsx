/**
 * The TransferPill's iOS 26 accessory variant (docs/DESIGN.md 2.3, 6.20), inside `NativeTabs.BottomAccessory`. iOS
 * renders two instances at once, one per placement, so it holds no state: it reads the pill store, which counts
 * every transfer (the Save screen's batch too, as Save isn't in front).
 *
 * - `regular`: the lead, the text and the chevron.
 * - `inline`: the ring and the percentage only (the lead alone for states without one).
 *
 * The system draws the accessory's glass and its press feedback; the tap does what the pill's does.
 */
import { NativeTabs } from 'expo-router/native-tabs';
import { useRef } from 'react';
import { type HostInstance, StyleSheet } from 'react-native';

import { Pressable, platformSide } from '@/ui';

import { runPillTap } from '../actions';
import { pillContent } from '../pill';
import { usePill } from '../pill-store';
import { PillFace } from './pill-face';

export function TransferAccessory() {
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const summary = usePill((state) => state.elsewhere.summary);
  const ref = useRef<HostInstance>(null);
  if (!summary) return null;

  const content = pillContent(summary, platformSide());
  const inline = placement === 'inline';
  return (
    <Pressable
      ref={ref}
      onPress={() => runPillTap(content, ref)}
      accessibilityRole="button"
      accessibilityLabel={content.accessibilityLabel}
      accessibilityHint={content.accessibilityHint}
      ripple={false}
      style={[styles.fill, inline ? styles.inline : styles.regular]}
    >
      <PillFace content={content} inline={inline} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'center' },
  regular: { paddingHorizontal: 16 },
  inline: { paddingHorizontal: 12, alignItems: 'center' },
});
