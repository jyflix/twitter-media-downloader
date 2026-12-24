/**
 * The title row of a sheet (docs/DESIGN.md 6.19). Android always gets a × here, because its sheets have no header of
 * their own; iOS never does: the grabber and a swipe close the sheet.
 */
import { StyleSheet, View } from 'react-native';

import { t } from '@/copy';

import { IconButton } from './icon-button';
import { platformSide } from './platform';
import { closeSheet } from './sheet';
import { Text } from './text';
import { useWebSheetTitleId } from './web-sheet';

export type SheetHeaderProps = {
  title: string;
  subtitle?: string;
};

export function SheetHeader({ title, subtitle }: SheetHeaderProps) {
  const titleId = useWebSheetTitleId();
  return (
    <View style={styles.row}>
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
      {platformSide() === 'android' ? (
        <IconButton variant="bare" icon="x" accessibilityLabel={t('a11y.sheet.close')} onPress={closeSheet} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 8 },
  titles: { flex: 1, minWidth: 0 },
});
