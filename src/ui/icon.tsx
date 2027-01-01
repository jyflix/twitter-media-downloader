/**
 * Icons in content (docs/DESIGN.md 3.7, 11.12): lucide-react-native through react-native-svg, picked by the names
 * of the 3.7 table. Native surfaces (iOS menus) use platform symbols instead and never come here.
 *
 * - Sizes: 14 inline meta, 16 captions, chips and chevrons, 20 rows, notices and buttons, 22 the Dock's primary and
 *   Share on a downloads row, 24 icon buttons, 28 error discs.
 * - Stroke 2, or 1.75 from 24 pt up (`iconStroke`).
 * - Icons are decorative: the control around them carries the label.
 *
 * Each icon is imported from its own file: `lucide-react-native` itself would put all 2,000 of them into the app. lucide's
 * rosette badge is never one of them (hard rule 4).
 */
import ArrowDownToLineIcon from 'lucide-react-native/icons/arrow-down-to-line';
import ArrowUpRightIcon from 'lucide-react-native/icons/arrow-up-right';
import AudioLinesIcon from 'lucide-react-native/icons/audio-lines';
import BanIcon from 'lucide-react-native/icons/ban';
import CastIcon from 'lucide-react-native/icons/cast';
import CheckIcon from 'lucide-react-native/icons/check';
import ChevronRightIcon from 'lucide-react-native/icons/chevron-right';
import CircleAlertIcon from 'lucide-react-native/icons/circle-alert';
import CircleCheckIcon from 'lucide-react-native/icons/circle-check';
import CircleHelpIcon from 'lucide-react-native/icons/circle-help';
import CircleSlashIcon from 'lucide-react-native/icons/circle-slash';
import ClipboardPasteIcon from 'lucide-react-native/icons/clipboard-paste';
import ClockIcon from 'lucide-react-native/icons/clock';
import CloudOffIcon from 'lucide-react-native/icons/cloud-off';
import CopyIcon from 'lucide-react-native/icons/copy';
import EllipsisIcon from 'lucide-react-native/icons/ellipsis';
import EyeOffIcon from 'lucide-react-native/icons/eye-off';
import FilmIcon from 'lucide-react-native/icons/film';
import GavelIcon from 'lucide-react-native/icons/gavel';
import GlobeLockIcon from 'lucide-react-native/icons/globe-lock';
import HardDriveIcon from 'lucide-react-native/icons/hard-drive';
import HeartIcon from 'lucide-react-native/icons/heart';
import HourglassIcon from 'lucide-react-native/icons/hourglass';
import ImageIcon from 'lucide-react-native/icons/image';
import ImageDownIcon from 'lucide-react-native/icons/image-down';
import ImageOffIcon from 'lucide-react-native/icons/image-off';
import InfoIcon from 'lucide-react-native/icons/info';
import LinkIcon from 'lucide-react-native/icons/link';
import Link2OffIcon from 'lucide-react-native/icons/link-2-off';
import LoaderCircleIcon from 'lucide-react-native/icons/loader-circle';
import LockIcon from 'lucide-react-native/icons/lock';
import LockKeyholeIcon from 'lucide-react-native/icons/lock-keyhole';
import MessageCircleIcon from 'lucide-react-native/icons/message-circle';
import NewspaperIcon from 'lucide-react-native/icons/newspaper';
import RadioIcon from 'lucide-react-native/icons/radio';
import RotateCcwIcon from 'lucide-react-native/icons/rotate-ccw';
import SearchIcon from 'lucide-react-native/icons/search';
import SearchXIcon from 'lucide-react-native/icons/search-x';
import ShareIcon from 'lucide-react-native/icons/share';
import Share2Icon from 'lucide-react-native/icons/share-2';
import TextIcon from 'lucide-react-native/icons/text';
import TriangleAlertIcon from 'lucide-react-native/icons/triangle-alert';
import UserIcon from 'lucide-react-native/icons/user';
import VoteIcon from 'lucide-react-native/icons/vote';
import WifiIcon from 'lucide-react-native/icons/wifi';
import WifiOffIcon from 'lucide-react-native/icons/wifi-off';
import WrenchIcon from 'lucide-react-native/icons/wrench';
import XIcon from 'lucide-react-native/icons/x';
import type { StyleProp, ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { resolveColor, type ThemeColor } from './color';
import { iconStroke } from './metrics';

/** The glyphs of the 3.7 table, by their lucide names. Only `play` isn't here: the video badge draws its own, filled. */
const GLYPHS = {
  'arrow-down-to-line': ArrowDownToLineIcon,
  'arrow-up-right': ArrowUpRightIcon,
  'audio-lines': AudioLinesIcon,
  ban: BanIcon,
  cast: CastIcon,
  check: CheckIcon,
  'chevron-right': ChevronRightIcon,
  'circle-alert': CircleAlertIcon,
  'circle-check': CircleCheckIcon,
  'circle-help': CircleHelpIcon,
  'circle-slash': CircleSlashIcon,
  'clipboard-paste': ClipboardPasteIcon,
  clock: ClockIcon,
  'cloud-off': CloudOffIcon,
  copy: CopyIcon,
  ellipsis: EllipsisIcon,
  'eye-off': EyeOffIcon,
  film: FilmIcon,
  gavel: GavelIcon,
  'globe-lock': GlobeLockIcon,
  'hard-drive': HardDriveIcon,
  heart: HeartIcon,
  hourglass: HourglassIcon,
  image: ImageIcon,
  'image-down': ImageDownIcon,
  'image-off': ImageOffIcon,
  info: InfoIcon,
  link: LinkIcon,
  'link-2-off': Link2OffIcon,
  'loader-circle': LoaderCircleIcon,
  lock: LockIcon,
  'lock-keyhole': LockKeyholeIcon,
  'message-circle': MessageCircleIcon,
  newspaper: NewspaperIcon,
  radio: RadioIcon,
  'rotate-ccw': RotateCcwIcon,
  search: SearchIcon,
  'search-x': SearchXIcon,
  share: ShareIcon,
  'share-2': Share2Icon,
  text: TextIcon,
  'triangle-alert': TriangleAlertIcon,
  user: UserIcon,
  vote: VoteIcon,
  wifi: WifiIcon,
  'wifi-off': WifiOffIcon,
  wrench: WrenchIcon,
  x: XIcon,
} as const satisfies Record<string, typeof XIcon>;

export type IconName = keyof typeof GLYPHS;

/** The icon sizes in use (3.7, 6.30). */
export type IconSize = 14 | 16 | 20 | 22 | 24 | 28;

export type IconProps = {
  name: IconName;
  /** Default 20. */
  size?: IconSize;
  /** A color token. Default `text.primary`. */
  color?: ThemeColor;
  /** Overrides the 3.7 stroke, where a component names its own (the 14 pt tile check at 3). */
  strokeWidth?: number;
  style?: StyleProp<ViewStyle>;
};

export function Icon({ name, size = 20, color = 'text.primary', strokeWidth, style }: IconProps) {
  const theme = useTheme();
  const Glyph = GLYPHS[name];
  return (
    <Glyph
      size={size}
      color={resolveColor(theme, color)}
      strokeWidth={strokeWidth ?? iconStroke(size)}
      style={style}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      // The two above for iOS and Android, where an Svg is no View and `aria-hidden` isn't mapped; this for the web.
      aria-hidden
    />
  );
}
