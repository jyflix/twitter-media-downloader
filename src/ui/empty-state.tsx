/**
 * EmptyState (docs/DESIGN.md 6.24): a centered column at most 320 wide, padding 24: the title (`title2`, a header),
 * then 8 below it the body (`body`, `text.secondary`). The Transfers sheet shows it with nothing to list.
 */
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { Text } from './text';

export type EmptyStateProps = {
  title: string;
  body?: string;
  style?: StyleProp<ViewStyle>;
};

export function EmptyState({ title, body, style }: EmptyStateProps) {
  return (
    <View style={[styles.column, style]}>
      <Text role="title2" accessibilityRole="header" aria-level={2} style={styles.center}>
        {title}
      </Text>
      {body !== undefined ? (
        <Text color="text.secondary" style={[styles.center, styles.body]}>
          {body}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  column: { alignSelf: 'center', alignItems: 'center', width: '100%', maxWidth: 320, padding: 24 },
  center: { textAlign: 'center' },
  body: { marginTop: 8 },
});
