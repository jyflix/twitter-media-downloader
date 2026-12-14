/**
 * The transfers sheet (docs/DESIGN.md 2.2, 6.19, 7.9, 11.3): half height, then full (detents 0.5 and 1).
 *
 * - The 6.19 title row. On iOS the × shows only at the full-height detent (the `sheetDetentChange` event); Android's
 *   formSheets have no header, so it always shows there.
 * - The list scrolls; on iOS scrolling past its top grows the sheet.
 * - Cancel all's Undo bar shows inside the sheet, 16 pt above its bottom edge (7.9). The sheet's own live region is
 *   its last child (12.2), and focus returns to the opener 300 ms after it closes.
 * - On web the route is a transparent modal and `WebSheet` draws the sheet, padding included (11.14).
 */
import { useNavigation } from 'expo-router';
import type { NativeStackNavigationProp } from 'expo-router/native-stack';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/copy';
import { ToastHost } from '@/features/toast/components/toast-host';
import { useToast } from '@/features/toast/store';
import { TransfersSheet } from '@/features/transfers/components/transfers-sheet';
import { closeSheet, LiveAnnouncer, returnFocusToOpener, SheetHeader, WebSheet } from '@/ui';

/** The full-height detent's index in `sheetAllowedDetents` ([0.5, 1], src/features/shell/route-options.ts). */
const FULL_DETENT = 1;
/** On web the panel grows with its content up to this share of the window, then the list scrolls. */
const WEB_MAX_SHARE = 0.85;
/** Room under the list while the Undo bar shows, so it never covers the last row for good. */
const TOAST_ROOM = 72;

const WEB = Platform.OS === 'web';

/** iOS: the sheet is at its full-height detent. */
function useExpanded(): boolean {
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object | undefined>>>();
  const [expanded, setExpanded] = useState(false);
  useEffect(() => navigation.addListener('sheetDetentChange', (event) => setExpanded(event.data.index === FULL_DETENT)), [navigation]);
  return expanded;
}

export default function TransfersRoute() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const expanded = useExpanded();
  const toasting = useToast((state) => state.toast !== undefined);
  const bottom = (WEB ? 0 : insets.bottom + 16) + (toasting ? TOAST_ROOM : 0);

  useEffect(
    () => () => {
      returnFocusToOpener();
    },
    [],
  );

  return (
    <WebSheet>
      <View style={[styles.root, WEB ? { maxHeight: height * WEB_MAX_SHARE } : styles.native]} onAccessibilityEscape={closeSheet}>
        <View style={WEB ? null : styles.inset}>
          <SheetHeader title={t('transfers.title')} expanded={expanded} />
        </View>
        <ScrollView
          style={WEB ? styles.webScroll : styles.nativeScroll}
          contentContainerStyle={[WEB ? null : styles.inset, { paddingTop: 8, paddingBottom: bottom }]}
        >
          <TransfersSheet />
        </ScrollView>
        <ToastHost bottom={WEB ? 0 : insets.bottom + 16} />
      </View>
      <LiveAnnouncer />
    </WebSheet>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%' },
  native: { flex: 1, paddingTop: 8 },
  // Natively the sheet's content padding is 16 (6.19); on web WebSheet pads the panel.
  inset: { paddingHorizontal: 16 },
  // On web the list shrinks to fit the panel's maximum height; natively it fills the sheet.
  webScroll: { flexShrink: 1 },
  nativeScroll: { flex: 1 },
});
