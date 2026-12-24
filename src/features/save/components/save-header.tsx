/**
 * The Save header (docs/DESIGN.md 6.30): the brand tile and "Downloader" on the left, the offline status on the right when
 * there is one. Its height never changes, so nothing in it moves the canvas.
 *
 * The title is one header element with its own label, so screen readers still have it when the wordmark hides at large
 * text.
 */
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { t } from '@/copy';
import { OfflineStatus } from '@/features/shell/components/offline-status';
import { useTheme } from '@/theme';
import { BrandTile, Text } from '@/ui';

/** The wordmark hides from this font scale. */
const WORDMARK_MAX_SCALE = 2;

export function SaveHeader() {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const title = t('save.header.title');

  return (
    // Not collapsable, so it's a view of its own on phones too. TalkBack reads by position, and what holds the Dock
    // reaches up behind the header (`liftReach()`): without this, the Dock would come before the title.
    <View collapsable={false} style={[styles.header, { paddingHorizontal: theme.layout.margin }]}>
      <View accessible accessibilityRole="header" accessibilityLabel={title} style={styles.title}>
        <BrandTile size={28} />
        {fontScale < WORDMARK_MAX_SCALE ? (
          <Text role="headline" numberOfLines={1} style={styles.wordmark}>
            {title}
          </Text>
        ) : null}
      </View>
      <OfflineStatus />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  wordmark: { flexShrink: 1 },
});
