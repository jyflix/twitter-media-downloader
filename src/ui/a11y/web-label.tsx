/**
 * Elements that read as one (12.1) on the web. On iOS and Android a View that is `accessible` with an
 * `accessibilityLabel` is one element, read as its label. React Native Web drops both, so a browser's screen reader
 * reads the View's children one by one, and never the label. Inside such a View, `WebLabel` is the label as visually
 * hidden text, which a screen reader reads in its place, and `aria-hidden={WEB_HIDDEN}` on the visible children hides
 * them from it. On iOS and Android `WebLabel` renders nothing and `WEB_HIDDEN` sets nothing, so the View reads as
 * before.
 */
import { Platform, StyleSheet } from 'react-native';

import { Text } from '../text';

/** `aria-hidden` for content a `WebLabel` reads: true on the web, unset on iOS and Android. */
export const WEB_HIDDEN: true | undefined = Platform.OS === 'web' ? true : undefined;

export type WebLabelProps = {
  /** What a screen reader reads; nothing renders without it. */
  label: string | undefined;
};

export function WebLabel({ label }: WebLabelProps) {
  if (Platform.OS !== 'web' || !label) return null;
  return <Text style={styles.hidden}>{label}</Text>;
}

const styles = StyleSheet.create({
  // Visually hidden yet read: a 1 pt box that clips its text, out of the layout. Never `display: none` or opacity 0,
  // which screen readers skip.
  hidden: { position: 'absolute', width: 1, height: 1, margin: -1, overflow: 'hidden', color: 'transparent' },
});
