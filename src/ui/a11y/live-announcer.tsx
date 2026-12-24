/**
 * The live region `announce()` writes to on Android and web (docs/DESIGN.md 12.2): a tiny view whose text screen readers
 * speak whenever it changes. The text is there but can't be seen. Never use opacity 0 or `display: 'none'` for that:
 * TalkBack skips those.
 *
 * The root layout mounts one as its last child, and so does each sheet, because a live region behind a modal window isn't
 * read. `announce()` writes to the one mounted last.
 *
 * iOS has none: `announce()` speaks through VoiceOver itself there, which would only stop at the empty text.
 */
import { useLayoutEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { UNSEEN_TEXT } from '../color';
import { Text } from '../text';
import { registerLiveRegion } from './announce';

export function LiveAnnouncer() {
  return Platform.OS === 'ios' ? null : <Region />;
}

function Region() {
  const [text, setText] = useState('');

  // A layout effect: the region is in place before the screens' own effects run. Anything sent earlier waits in the
  // queue until a region mounts.
  useLayoutEffect(() => registerLiveRegion(setText), []);

  return (
    <View accessibilityLiveRegion="polite" pointerEvents="none" style={styles.region}>
      <Text role="footnote" style={styles.text}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  region: { position: 'absolute', left: 0, bottom: 0, width: 1, height: 1, overflow: 'hidden' },
  text: { color: UNSEEN_TEXT },
});
