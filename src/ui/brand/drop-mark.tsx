/**
 * The app's mark: a rounded triangle, the Drop, filling with liquid above a tray (docs/DESIGN.md 13.1). Drawn with
 * react-native-svg from the paths of assets/brand/drop.svg (./drop-paths.ts).
 *
 * | Variant | The Drop behind the liquid | Liquid and tray |
 * |---|---|---|
 * | `volt` | Volt, the brand's green, at 0.28 | Volt |
 * | `mono` | `color` at 0.32 | `color` |
 * | `solid` | `color`, opaque, so no liquid shows | `color` |
 *
 * Decorative: the text beside it carries the name.
 */
import { useId } from 'react';
import type { ColorValue } from 'react-native';
import Svg, { ClipPath, Defs, Path, Rect } from 'react-native-svg';

import { useTheme } from '@/theme';

import {
  DROP_HEIGHT,
  DROP_PATH,
  DROP_VIEW_BOX,
  DROP_WIDTH,
  type DropVariant,
  dropClipId,
  LIQUID_PATH,
  TRAY,
  UNDERLAY_OPACITY,
} from './drop-paths';

export type DropMarkProps = {
  /** The height in points. The mark is narrower than it is tall. */
  size: number;
  /** Default `volt`. */
  variant?: DropVariant;
  /** Required for `mono` and `solid`: a color from the theme. */
  color?: ColorValue;
};

export function DropMark({ size, variant = 'volt', color }: DropMarkProps) {
  const theme = useTheme();
  const clipId = dropClipId(useId());
  const ink = variant === 'volt' ? theme.fixed.brand.volt : (color ?? theme.colors.text.primary);
  // Rounded up: in a box a fraction of a point too narrow, the right ends of the Drop and the tray are cut off.
  const width = Math.ceil((size * DROP_WIDTH) / DROP_HEIGHT);

  return (
    <Svg
      width={width}
      height={size}
      viewBox={DROP_VIEW_BOX}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      // The two above for iOS and Android, where an Svg is no View and `aria-hidden` isn't mapped; this for the web.
      aria-hidden
    >
      <Defs>
        <ClipPath id={clipId}>
          <Path d={DROP_PATH} />
        </ClipPath>
      </Defs>
      <Path d={DROP_PATH} fill={ink} fillOpacity={UNDERLAY_OPACITY[variant]} />
      {variant === 'solid' ? null : <Path d={LIQUID_PATH} fill={ink} clipPath={`url(#${clipId})`} />}
      <Rect x={TRAY.x} y={TRAY.y} width={TRAY.width} height={TRAY.height} rx={TRAY.rx} fill={ink} />
    </Svg>
  );
}
