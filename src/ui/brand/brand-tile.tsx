/**
 * The app's mark on a near-black rounded tile, the same in light and dark mode (docs/DESIGN.md 13.5). In dark mode a thin
 * border keeps it apart from the background. Decorative: the name "X Downloader" stands beside it.
 *
 * The large tile on the empty Save screen isn't this one: it scales, so `HomeHero` draws its own.
 */
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

import { BRAND_TILE } from '../metrics';
import { DropMark } from './drop-mark';

export type BrandTileProps = { size: keyof typeof BRAND_TILE };

export function BrandTile({ size }: BrandTileProps) {
  const theme = useTheme();
  const { radius, mark } = BRAND_TILE[size];
  return (
    <View
      aria-hidden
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
