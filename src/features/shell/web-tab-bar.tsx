/**
 * The web preview's tab bar (docs/DESIGN.md 3.1.6, 11.2, 11.14): Android's Material 3 navigation bar, 80 high plus
 * the bottom safe area, on the 3.1.6 bar background. It is the child of a headless `TabList asChild`, which hands it
 * the triggers, each drawn by `WebTabButton`.
 */
import { StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

const SAFE_AREA_CSS: Record<'paddingBottom' | 'paddingLeft' | 'paddingRight', string> = {
  paddingBottom: 'env(safe-area-inset-bottom, 0px)',
  paddingLeft: 'env(safe-area-inset-left, 0px)',
  paddingRight: 'env(safe-area-inset-right, 0px)',
};

/**
 * Expo Router 58 reports zero insets to `useSafeAreaInsets()` on web and leaves the safe area to CSS `env()` (Expo's
 * safe-area guide, "Usage with web"). React Native's style types only know numbers and percentages, hence the cast;
 * react-native-web passes the strings through to the page.
 */
const SAFE_AREA = SAFE_AREA_CSS as ViewStyle;

export function WebTabBar({ style, children, ...rest }: ViewProps) {
  const theme = useTheme();
  return (
    <View {...rest} accessibilityRole="tablist" style={[style, styles.bar, SAFE_AREA, { backgroundColor: theme.nav.background }]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'center' },
});
