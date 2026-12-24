/**
 * Where a screen shows the app's toast (docs/DESIGN.md 6.21): centered above the bottom edge of the view it is in. The Save
 * screen is its only host.
 *
 * - Render it as the screen's last child, so the toast comes last in the focus order.
 * - It draws nothing while another screen is in front. The store keeps the toast's countdown meanwhile.
 */
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

import { hostView } from '../host';
import { useToast } from '../store';
import { UndoBar } from './undo-bar';

export type ToastHostProps = {
  /** Distance from the bottom edge of the view it is in, in pt. */
  bottom: number;
};

export function ToastHost({ bottom }: ToastHostProps) {
  const focused = useIsFocused();
  const latest = useToast((state) => state.toast);
  const [shown, setShown] = useState(latest);
  const { view, replaced } = hostView(shown, latest);
  // Follows the store at once, but a toast that is replaced draws once more first (`hostView()`).
  if (!replaced && shown !== latest) setShown(latest);
  useEffect(() => {
    if (!replaced) return;
    // That render is on screen: now it can leave.
    const frame = requestAnimationFrame(() => setShown(latest));
    return () => cancelAnimationFrame(frame);
  }, [replaced, latest]);
  const theme = useTheme();
  return (
    <View style={[styles.host, { bottom }]}>
      {focused && view ? <UndoBar key={view.id} toast={view} replaced={replaced} style={{ maxWidth: theme.layout.maxContent }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Touches outside the bar reach the screen.
  host: { position: 'absolute', left: 16, right: 16, alignItems: 'center', pointerEvents: 'box-none' },
});
