/**
 * `<LiveAnnouncer />` (docs/DESIGN.md 12.2): the live region `announce()` writes to on Android and web.
 *
 * The root layout mounts one as its last child, after the Stack. Each sheet root mounts its own as its last child,
 * because a live region behind a modal window isn't read; `announce()` writes to the most recently mounted one.
 *
 * It is a 1 × 1 pt polite live region with text nobody sees. Never opacity 0 or `display: 'none'`: TalkBack skips
 * those.
 */
import { useLayoutEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { UNSEEN_TEXT } from '../color';
import { Text } from '../text';
import { registerLiveRegion } from './announce';

export function LiveAnnouncer() {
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
