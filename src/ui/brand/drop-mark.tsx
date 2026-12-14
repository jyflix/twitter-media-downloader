/**
 * The Drop mark (docs/DESIGN.md 13.1), drawn with react-native-svg from the paths of assets/brand/drop.svg
 * (./drop-paths.ts). Layers, bottom to top: the Drop underlay, the liquid clipped to the Drop, the tray.
 *
 * | Variant | Underlay | Liquid and tray |
 * |---|---|---|
 * | `volt` | Volt at 0.28 | Volt |
 * | `mono` | `color` at 0.32 | `color` |
 * | `solid` | `color`, opaque: no liquid line | `color` |
 *
 * The clip id comes from `useId()`, cleaned for `url(#…)`, so two marks on one screen never share a clip. The mark
 * is decorative; the text beside it carries the name.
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
  /** Height in pt. The width is size × 340 / 428. */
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
  const width = (size * DROP_WIDTH) / DROP_HEIGHT;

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
