/**
 * Save (docs/DESIGN.md 2.2), a placeholder until the Save screen is built (15.4 step 8). Shares and deep links land
 * here with `shared`, `at` and `via` (11.9).
 *
 * The root is the screens SafeAreaView with both edges: its trigger turns the automatic insets off, and the bottom
 * edge rests exactly on the tab bar on both platforms, where the Dock will sit.
 */
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-screens/experimental';

import { t } from '@/copy';
import { Text } from '@/ui/text';

export default function SaveScreen() {
  return (
    <SafeAreaView edges={{ top: true, bottom: true }} style={styles.root}>
      <Text role="title1" accessibilityRole="header">
        {t('save.header.title')}
      </Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
