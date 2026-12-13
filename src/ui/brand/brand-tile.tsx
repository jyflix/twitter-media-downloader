/**
 * BrandTile (docs/DESIGN.md 13.5): the volt Drop mark on an ink tile, in both themes.
 *
 * | Size | Radius | Mark |
 * |---|---|---|
 * | 28 | 8 | 14 tall: the Save header (6.30) |
 * | 64 | 14 | 32 tall: About (7.5) |
 *
 * Continuous corners. In dark mode a 1 pt inside border in `brand.tileStroke` separates it from the dark canvas.
 * Decorative: the "X Video" text beside it carries the name.
 */
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

import { BRAND_TILE } from '../metrics';
import { DropMark } from './drop-mark';

export type BrandTileProps = { size: 28 | 64 };

export function BrandTile({ size }: BrandTileProps) {
  const theme = useTheme();
  const { radius, mark } = BRAND_TILE[size];
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.tile,
        { width: size, height: size, borderRadius: radius, backgroundColor: theme.fixed.brand.ink },
        theme.scheme === 'dark' ? { borderWidth: 1, borderColor: theme.fixed.brand.tileStroke } : null,
      ]}
    >
      <DropMark size={mark} variant="volt" />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', borderCurve: 'continuous' },
});
