/**
 * Where a screen shows the toast (docs/DESIGN.md 6.21, 7.9): pinned `bottom` pt above the bottom edge of the view it
 * sits in, margins 16, at most 560 wide. Callers pass the 6.21 position: 12 above the Dock, the Library's action bar
 * or the tab bar; 16 above a sheet's bottom edge.
 *
 * - Render it as the screen's last child, so the toast is last in the focus order (6.21).
 * - It draws the app's one toast while its screen is focused. A toast shown in a sheet follows the user back to the
 *   screen under it when the sheet closes; the store keeps its countdown meanwhile.
 */
import { useIsFocused } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

import { useToast } from '../store';
import { UndoBar } from './undo-bar';

export type ToastHostProps = {
  /** Distance from the bottom edge of the view it is in, in pt. */
  bottom: number;
};

export function ToastHost({ bottom }: ToastHostProps) {
  const focused = useIsFocused();
  const toast = useToast((state) => state.toast);
  const theme = useTheme();
  return (
    <View style={[styles.host, { bottom }]}>
      {focused && toast ? <UndoBar key={toast.id} toast={toast} style={{ maxWidth: theme.layout.maxContent }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Touches outside the bar reach the screen.
  host: { position: 'absolute', left: 16, right: 16, alignItems: 'center', pointerEvents: 'box-none' },
});
