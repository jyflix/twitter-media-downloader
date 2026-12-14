/**
 * The Save header (docs/DESIGN.md 6.30): 44 pt tall under the safe area, at the screen margins. On the left the 28 pt
 * brand tile and "X Video" (`headline`), which hides at font scale 2.0 and up; on the right a 44 pt bare IconButton
 * with `circle-help` 22, "How to save from X", which opens `/share-help`.
 *
 * **Accessibility** (12.1): the title is one header element read "X Video" (the tile is hidden, so it stays a header
 * when the wordmark hides); then Help. Help shows the Large Content Viewer (12.3) through IconButton. It dismisses the
 * keyboard first (11.10), and the sheet returns focus to it when it closes (12.2).
 */
import { router } from 'expo-router';
import { useRef } from 'react';
import { type HostInstance, Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { BrandTile, IconButton, rememberOpener, Text } from '@/ui';

/** The wordmark hides from this font scale (6.30). */
const WORDMARK_MAX_SCALE = 2;
/** The help glyph sits on the margin: half of the 44 pt button's spare room around the 22 pt icon. */
const HELP_INSET = (44 - 22) / 2;

export function SaveHeader() {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const help = useRef<HostInstance>(null);
  const title = t('save.header.title');

  const openHelp = () => {
    Keyboard.dismiss();
    rememberOpener(help);
    router.push('/share-help');
  };

  return (
    <View style={[styles.header, { paddingHorizontal: theme.layout.margin }]}>
      <View accessible accessibilityRole="header" accessibilityLabel={title} style={styles.title}>
        <BrandTile size={28} />
        {fontScale < WORDMARK_MAX_SCALE ? (
          <Text role="headline" numberOfLines={1} style={styles.wordmark}>
            {title}
          </Text>
        ) : null}
      </View>
      <IconButton
        ref={help}
        icon="circle-help"
        iconSize={22}
        accessibilityLabel={t('a11y.save.help')}
        onPress={openHelp}
        style={styles.help}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  wordmark: { flexShrink: 1 },
  help: { marginRight: -HELP_INSET },
});
