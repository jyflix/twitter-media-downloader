/**
 * Where a screen shows the toast (docs/DESIGN.md 6.21, 7.9): pinned `bottom` pt above the bottom edge of the view it
 * sits in, margins 16, at most 560 wide. Callers pass the 6.21 position: 12 above the Dock, the Library's action bar
 * or the tab bar; 16 above a sheet's bottom edge.
 *
 * - Render it as the screen's last child, so the toast is last in the focus order (6.21).
 * - It draws the app's one toast while its screen is focused. A toast shown in a sheet follows the user back to the
 *   screen under it when the sheet closes; the store keeps its countdown meanwhile.
 * - A toast replaced by another exits in 120 ms, not 160 (4.3): for one frame the old bar draws again with that exit,
 *   then the new one enters (`hostView()`).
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
  // Follows the store at once, except across a replacement (the effect below).
  if (!replaced && shown !== latest) setShown(latest);
  useEffect(() => {
    if (!replaced) return;
    // The old bar's `replaced` render is on screen: now it can leave.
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
