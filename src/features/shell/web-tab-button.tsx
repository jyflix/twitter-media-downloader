/**
 * One tab of the web preview's Material 3 bar (docs/DESIGN.md 2.3, 3.1.6, 11.2, 11.14). It is the child of a headless
 * `TabTrigger asChild`, which hands it `isFocused`, the tab's `href` and the press handlers.
 *
 * - Material 3 metrics: an 80 high item; the 24 icon centered in a 64 × 32 indicator pill 12 from the top; the label
 *   4 below the pill, in `caption` (12/16, weight 500: Material's Label Medium).
 * - 3.1.6 colors (`theme.nav`): the tint for the selected tab's icon and label, the icon color for the others, the
 *   indicator behind the selected icon, the ripple color over the pill while pressed, the badge color for the dot.
 * - The Save dot is Material's 6 dp small badge on the icon's top-end corner.
 */
import type { TabTriggerSlotProps } from 'expo-router/ui';
import { GalleryVerticalEndIcon, SettingsIcon } from 'lucide-react-native';
import { useState } from 'react';
import { type GestureResponderEvent, StyleSheet, View } from 'react-native';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { Icon, iconStroke, Pressable, Text } from '@/ui';

import { type WebTab, type WebTabGlyph, webTabLabel } from './web-tabs';

const ICON = 24;
const PILL = { width: 64, height: 32 };
const DOT = 6;

/** @/ui's Icon has no stack or gear glyph yet, so those two come from lucide directly, drawn the way Icon draws. */
const LUCIDE_ONLY = { 'gallery-vertical-end': GalleryVerticalEndIcon, settings: SettingsIcon } as const;

function TabGlyph({ glyph, color }: { glyph: WebTabGlyph; color: string }) {
  if (glyph === 'arrow-down-to-line') return <Icon name={glyph} size={ICON} colorValue={color} />;
  const Glyph = LUCIDE_ONLY[glyph];
  return (
    <Glyph
      size={ICON}
      color={color}
      strokeWidth={iconStroke(ICON)}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

export type WebTabButtonProps = TabTriggerSlotProps & {
  tab: WebTab;
  /** The Save dot (2.3): `showSaveDot()`, for the Save tab only. */
  dot?: boolean;
};

export function WebTabButton({
  tab,
  dot = false,
  isFocused = false,
  href,
  onPress,
  onLongPress,
  onPressIn,
  onPressOut,
}: WebTabButtonProps) {
  const theme = useTheme();
  const [pressed, setPressed] = useState(false);
  const color = isFocused ? theme.nav.tint : theme.nav.icon;
  // react-native-web draws a Pressable with an `href` as a link, so a modifier click opens the tab in a new browser
  // tab. React Native's types don't know the prop.
  const link: object = { href };

  const handlePressIn = (event: GestureResponderEvent) => {
    setPressed(true);
    onPressIn?.(event);
  };
  const handlePressOut = (event: GestureResponderEvent) => {
    setPressed(false);
    onPressOut?.(event);
  };

  return (
    <Pressable
      {...link}
      accessibilityRole="tab"
      accessibilityLabel={t(webTabLabel(tab, dot))}
      // react-native-web maps `aria-selected`, not `accessibilityState`, to the page.
      aria-selected={isFocused}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      ripple={false}
      scale={false}
      style={styles.item}
    >
      <View style={[styles.pill, isFocused ? { backgroundColor: theme.nav.indicator } : null]}>
        {pressed ? <View style={[styles.stateLayer, { backgroundColor: theme.nav.ripple }]} /> : null}
        <TabGlyph glyph={tab.glyph} color={color} />
        {dot ? <View style={[styles.dot, { backgroundColor: theme.nav.badge }]} /> : null}
      </View>
      <Text role="caption" numberOfLines={1} style={[styles.label, { color }]}>
        {t(tab.label)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: { flex: 1, height: 80, alignItems: 'center', paddingTop: 12 },
  pill: { ...PILL, borderRadius: PILL.height / 2, alignItems: 'center', justifyContent: 'center' },
  stateLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: PILL.height / 2 },
  // The badge's top-end corner meets the icon's (Material's small badge offset).
  dot: {
    position: 'absolute',
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    top: (PILL.height - ICON) / 2,
    left: (PILL.width + ICON) / 2 - DOT,
  },
  label: { marginTop: 4 },
});
