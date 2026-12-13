/**
 * The Player (docs/DESIGN.md 2.2, 6.26), a placeholder until the Player is built (15.4 step 11). Params: `id`, and
 * `siblings=1` to page through the other items saved from the same post.
 *
 * The route turns the system swipe off for the Player's own swipe down, so the placeholder has a close button: an iOS
 * full-screen modal has no other way out. Nothing in the copy titles the Player, so it shows the item's id. Its own
 * live region is its last child, since the root one behind the modal isn't read (12.2).
 */
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { t } from '@/copy';
import { closeSheet, IconButton, LiveAnnouncer } from '@/ui';
import { Text } from '@/ui/text';

export default function PlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <SafeAreaView style={styles.root}>
      <IconButton variant="material" icon="x" accessibilityLabel={t('a11y.player.close')} onPress={closeSheet} />
      <View style={styles.center}>
        <Text color="fixed.player.text">{id}</Text>
      </View>
      <LiveAnnouncer />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 16 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
