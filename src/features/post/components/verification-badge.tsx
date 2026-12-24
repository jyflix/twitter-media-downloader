/**
 * The check beside a verified author's name (docs/DESIGN.md 6.8): the app's own mark, never X's rosette. Organizations and
 * governments have their own colors. Hidden from screen readers, since the header's label says "verified".
 */
import Svg, { Circle, Path } from 'react-native-svg';

import type { VerificationKind } from '@/engine/types';
import { useTheme } from '@/theme';

export type VerificationBadgeProps = {
  kind: VerificationKind;
};

export function VerificationBadge({ kind }: VerificationBadgeProps) {
  const { colors } = useTheme();
  const fill = kind === 'business' ? colors.verified.business : kind === 'government' ? colors.verified.government : colors.verified.blue;

  return (
    <Svg
      width={16}
      height={16}
      viewBox="0 0 16 16"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      // For the web. An Svg isn't a View, so on iOS and Android only the two above work.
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
