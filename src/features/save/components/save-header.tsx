/**
 * The Save header (docs/DESIGN.md 6.30): 44 pt tall under the safe area, at the screen margins. On the left the 28 pt
 * brand tile and "X Video" (`headline`), which hides at font scale 2.0 and up; on the right the offline status when
 * there is one (OfflineStatus, 6.22), then the animated help button (HelpButton), which opens `/share-help`.
 *
 * The row's height never changes, so nothing in it moves the canvas.
 *
 * **Accessibility** (12.1): the title is one header element read "X Video" (the tile is hidden, so it stays a header
 * when the wordmark hides); then the status, then Help.
 */
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { t } from '@/copy';
import { OfflineStatus } from '@/features/shell/components/offline-status';
import { useTheme } from '@/theme';
import { BrandTile, Text } from '@/ui';

import { HelpButton, type HelpButtonProps } from './help-button';

/** The wordmark hides from this font scale (6.30). */
const WORDMARK_MAX_SCALE = 2;

export type SaveHeaderProps = HelpButtonProps;

export function SaveHeader(props: SaveHeaderProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const title = t('save.header.title');

  return (
    <View style={[styles.header, { paddingHorizontal: theme.layout.margin }]}>
      <View accessible accessibilityRole="header" accessibilityLabel={title} style={styles.title}>
        <BrandTile size={28} />
        {fontScale < WORDMARK_MAX_SCALE ? (
          <Text role="headline" numberOfLines={1} style={styles.wordmark}>
            {title}
          </Text>
        ) : null}
      </View>
      <View style={styles.end}>
        <OfflineStatus />
        <HelpButton {...props} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  wordmark: { flexShrink: 1 },
  end: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
