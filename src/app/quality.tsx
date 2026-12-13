/**
 * The quality picker (docs/DESIGN.md 2.2, 6.14, 11.3), a placeholder until the sheet is built (15.4 step 9).
 * Params: `scope` (`post` or `batch`) and `mode` (`pick` or `save`).
 *
 * It already has the sheet's frame: the 6.19 title row (with the × Android needs, as its formSheets have no header)
 * and, as its last child, the sheet's own live region (12.2). On web the route is a transparent modal and `WebSheet`
 * draws the sheet, padding included (11.14).
 */
import { Platform, StyleSheet, View } from 'react-native';

import { t } from '@/copy';
import { closeSheet, LiveAnnouncer, SheetHeader, WebSheet } from '@/ui';

export default function QualitySheet() {
  return (
    <WebSheet>
      <View style={styles.content} onAccessibilityEscape={closeSheet}>
        <SheetHeader title={t('quality.title')} />
      </View>
      <LiveAnnouncer />
    </WebSheet>
  );
}

const styles = StyleSheet.create({
  content: Platform.OS === 'web' ? {} : { padding: 16 },
});
