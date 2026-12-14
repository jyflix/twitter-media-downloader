/**
 * The sheet title row (docs/DESIGN.md 6.19): 56 pt, `title3` on the left with an optional `footnote` subtitle in
 * `text.secondary` below.
 *
 * - iOS: no close button; the grabber and a swipe close the sheet. A sheet expanded to full height (`expanded`)
 *   gets a 44 pt × on the right.
 * - Android: always the 44 pt ×, because formSheets have no native header.
 * - The × is labeled "Close" (`a11y.sheet.close`) and closes the sheet route unless `onClose` says otherwise.
 * - Web: the title carries the id the `WebSheet` dialog is labelled by (12.1 rule 10).
 */
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { t } from '@/copy';

import { IconButton } from './icon-button';
import { platformSide } from './platform';
import { closeSheet } from './sheet';
import { Text } from './text';
import { useWebSheetTitleId } from './web-sheet';

export type SheetHeaderProps = {
  title: string;
  subtitle?: string;
  /** iOS: the sheet is at its full-height detent, so it shows the ×. */
  expanded?: boolean;
  /** Default: back to the screen under the sheet. */
  onClose?: () => void;
  style?: StyleProp<ViewStyle>;
};

export function SheetHeader({ title, subtitle, expanded = false, onClose = closeSheet, style }: SheetHeaderProps) {
  const closable = platformSide() === 'android' || expanded;
  const titleId = useWebSheetTitleId();
  return (
    <View style={[styles.row, style]}>
      <View style={styles.titles}>
        <Text role="title3" accessibilityRole="header" aria-level={2} id={titleId}>
          {title}
        </Text>
        {subtitle ? (
          <Text role="footnote" color="text.secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {closable ? <IconButton variant="bare" icon="x" accessibilityLabel={t('a11y.sheet.close')} onPress={onClose} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 8 },
  titles: { flex: 1, minWidth: 0 },
});
