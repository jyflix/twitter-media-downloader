/**
 * The quiet footer of the How to save from X sheet (docs/DESIGN.md 6.28): the privacy promise (`privacy.promise`
 * and `privacy.promiseDetail`, two of the 8.3.3 allow-listed strings) beside a `shield-check`, read as one element,
 * then the app's version.
 */
import Constants from 'expo-constants';
import { StyleSheet, View } from 'react-native';

import { t } from '@/copy';
import { Icon, Text } from '@/ui';

import { appVersion } from '../guide';

/** The whole release version, read once: it can't change while the app runs. */
const VERSION = appVersion(Constants.expoConfig?.extra?.releaseVersion, Constants.expoConfig?.version);

export function GuideFooter() {
  return (
    <View style={styles.footer}>
      <View accessible style={styles.promise}>
        <Icon name="shield-check" size={16} color="status.success" style={styles.shield} />
        <View style={styles.lines}>
          <Text role="footnote" color="text.secondary">
            {t('privacy.promise')}
          </Text>
          <Text role="footnote" color="text.secondary">
            {t('privacy.promiseDetail')}
          </Text>
        </View>
      </View>
      {VERSION ? (
        <Text role="caption" color="text.tertiary" style={styles.version}>
          {t('shareHelp.version', { version: VERSION })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { gap: 4 },
  promise: { flexDirection: 'row', gap: 8 },
  // Centered on the first line's 18 pt.
  shield: { marginTop: 1 },
  lines: { flex: 1 },
  // In line with the promise's text.
  version: { marginLeft: 24 },
});
