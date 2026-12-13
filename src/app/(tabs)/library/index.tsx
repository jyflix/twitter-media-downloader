/**
 * Library (docs/DESIGN.md 2.2, 6.25), a placeholder until the Library is built (15.4 step 10). Param `highlight`:
 * the item to flash after the user taps the "Saved" notice.
 *
 * A scroll view with automatic insets, so the large title collapses and the content ends above the tab bar.
 */
import { ScrollView, StyleSheet } from 'react-native';

import { t } from '@/copy';
import { Text } from '@/ui/text';

export default function LibraryScreen() {
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <Text>{t('library.title')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16 },
});
