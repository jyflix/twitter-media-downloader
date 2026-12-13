/** Open-source licenses, a placeholder until Settings is built (docs/DESIGN.md 2.2, 6.27, 15.4 step 12). */
import { ScrollView, StyleSheet } from 'react-native';

import { t } from '@/copy';
import { Text } from '@/ui/text';

export default function LicensesScreen() {
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
      <Text>{t('settings.licenses.title')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16 },
});
