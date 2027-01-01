/**
 * The header of a full screen (docs/DESIGN.md 6.30): the brand tile and a title on the left, and room for something on
 * the right. Its height never changes, so nothing in it moves the content below.
 *
 * The title is one header element with its own label: screen readers still have it when the words hide at large text.
 */
import type { ReactNode, Ref } from 'react';
import { type HostInstance, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useTheme } from '@/theme';

import { BrandTile } from './brand/brand-tile';
import { Text } from './text';

/** The words hide from this font scale, unless the screen sets another. */
const TITLE_MAX_SCALE = 2;

export type ScreenHeaderProps = {
  title: string;
  /** What stands at the right edge. */
  children?: ReactNode;
  /** The font scale from which the words hide, where that leaves them less room than usual. */
  titleMaxScale?: number;
  /** The header element, to move a screen reader there. */
  titleRef?: Ref<HostInstance>;
};

export function ScreenHeader({ title, children, titleMaxScale = TITLE_MAX_SCALE, titleRef }: ScreenHeaderProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();

  return (
    // Not collapsable, so it's a view of its own on phones too. TalkBack reads by position, and on the Save screen what
    // holds the Dock reaches up behind the header (`liftReach()`): without this, the Dock would come before the title.
    <View collapsable={false} style={[styles.header, { paddingHorizontal: theme.layout.margin }]}>
      <View ref={titleRef} accessible accessibilityRole="header" accessibilityLabel={title} style={styles.title}>
        <BrandTile size={28} />
        {fontScale < titleMaxScale ? (
          <Text role="headline" numberOfLines={1} style={styles.words}>
            {title}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  words: { flexShrink: 1 },
});
