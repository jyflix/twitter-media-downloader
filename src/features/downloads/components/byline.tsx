/**
 * The author's name and @handle, on one line of a row (docs/DESIGN.md 7.1). The name comes first: a handle that doesn't fit
 * beside it is left out, since a few cut-off letters of it help nobody.
 *
 * The handle's box is as high as the name's line and starts with a strut. A handle that is too wide for the rest of the
 * line therefore wraps to a second one, where the box cuts it off. The handle has no limit of lines: with one, iOS may say
 * that it's only as wide as what is left of it.
 */
import { StyleSheet, View } from 'react-native';

import { Text } from '@/ui';

export function Byline({ name, handle }: { name: string; handle: string }) {
  return (
    <View style={styles.byline}>
      <Text role="subhead" weight={600} numberOfLines={1} style={styles.name}>
        {name}
      </Text>
      <View style={styles.rest}>
        <View style={styles.box}>
          <View style={styles.strut} />
          <Text role="footnote" color="text.tertiary">
            {handle}
          </Text>
        </View>
      </View>
    </View>
  );
}

/** Between the name and the handle. */
const GAP = 6;

const styles = StyleSheet.create({
  byline: { flexDirection: 'row' },
  name: { flexShrink: 1 },
  rest: { flex: 1 },
  // Lined up at the bottom, the two roles share a baseline.
  box: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    overflow: 'hidden',
  },
  strut: { width: GAP, height: '100%' },
});
