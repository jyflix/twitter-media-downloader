/**
 * VerificationBadge (docs/DESIGN.md 6.8): the app's own mark, a filled 16 pt circle with a check, drawn with
 * react-native-svg. It is not X's rosette. Blue and legacy verification share `verified.blue`; organizations and
 * governments have their own colors. Decorative: the header's label says "verified" (`badgeLabel`).
 */
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import type { VerificationKind } from '@/engine/types';
import { useTheme } from '@/theme';

export type VerificationBadgeProps = {
  kind: VerificationKind;
  style?: StyleProp<ViewStyle>;
};

export function VerificationBadge({ kind, style }: VerificationBadgeProps) {
  const { colors } = useTheme();
  const fill = kind === 'business' ? colors.verified.business : kind === 'government' ? colors.verified.government : colors.verified.blue;

  return (
    <Svg
      width={16}
      height={16}
      viewBox="0 0 16 16"
      style={style}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      // The two above for iOS and Android, where an Svg is no View and `aria-hidden` isn't mapped; this for the web.
      aria-hidden
    >
      <Circle cx="8" cy="8" r="8" fill={fill} />
      <Path
        d="M4.6 8.3 L6.9 10.5 L11.4 5.9"
        stroke={colors.verified.check}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
