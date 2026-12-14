/**
 * Icons in content (docs/DESIGN.md 3.7, 11.12): lucide-react-native through react-native-svg, picked by the names
 * of the 3.7 table. Native surfaces (iOS menus) use platform symbols instead and never come here.
 *
 * - Sizes: 14 inline meta, 16 captions, chips and chevrons, 20 rows, notices and buttons, 22 the Save header's help,
 *   24 icon buttons, 28 error discs.
 * - Stroke 2, or 1.75 from 24 pt up (`iconStroke`).
 * - Icons are decorative: the control around them carries the label.
 * Only the glyphs listed here are bundled. lucide's rosette badge is never one of them (hard rule 4).
 */
import {
  ArrowDownToLineIcon,
  ArrowUpRightIcon,
  AudioLinesIcon,
  BanIcon,
  CastIcon,
  CheckIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  CircleSlashIcon,
  ClipboardPasteIcon,
  ClockIcon,
  CloudOffIcon,
  EllipsisIcon,
  EyeOffIcon,
  FilmIcon,
  GavelIcon,
  GlobeLockIcon,
  HardDriveIcon,
  HeartIcon,
  HourglassIcon,
  ImageDownIcon,
  ImageIcon,
  ImageOffIcon,
  InfoIcon,
  Link2OffIcon,
  LinkIcon,
  LoaderCircleIcon,
  LockIcon,
  LockKeyholeIcon,
  type LucideIcon,
  MailIcon,
  MessageCircleIcon,
  NewspaperIcon,
  PauseIcon,
  PlayIcon,
  QuoteIcon,
  RadioIcon,
  Repeat2Icon,
  RotateCcwIcon,
  SearchIcon,
  SearchXIcon,
  SendIcon,
  Share2Icon,
  ShareIcon,
  ShieldCheckIcon,
  TextIcon,
  TriangleAlertIcon,
  UserIcon,
  VoteIcon,
  WifiIcon,
  WifiOffIcon,
  WrenchIcon,
  XIcon,
} from 'lucide-react-native';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { resolveColor, type ThemeColor } from './color';
import { iconStroke } from './metrics';

/** Every glyph the 3.7 table names, by its lucide name. */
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
  // The share menu's other apps in the How to save from X illustration (6.28.1).
  mail: MailIcon,
  'message-circle': MessageCircleIcon,
  newspaper: NewspaperIcon,
  pause: PauseIcon,
  play: PlayIcon,
  quote: QuoteIcon,
  radio: RadioIcon,
  // X's repost, on the illustration's post (6.28.1).
  'repeat-2': Repeat2Icon,
  'rotate-ccw': RotateCcwIcon,
  search: SearchIcon,
  'search-x': SearchXIcon,
  // Another app in the illustration's Android share menu (6.28.1).
  send: SendIcon,
  share: ShareIcon,
  'share-2': Share2Icon,
  'shield-check': ShieldCheckIcon,
  text: TextIcon,
  'triangle-alert': TriangleAlertIcon,
  user: UserIcon,
  vote: VoteIcon,
  wifi: WifiIcon,
  'wifi-off': WifiOffIcon,
  wrench: WrenchIcon,
  x: XIcon,
} as const satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof GLYPHS;

/** The icon sizes in use (3.7, 6.24, 6.30). */
export type IconSize = 14 | 16 | 20 | 22 | 24 | 28 | 40;

export type IconProps = {
  name: IconName;
  /** Default 20. */
  size?: IconSize;
  /** A color token. Default `text.primary`. */
  color?: ThemeColor;
  /** A color already resolved from the theme (an animated or derived one). Wins over `color`. */
  colorValue?: ColorValue;
  /** Overrides the 3.7 stroke, where a component names its own (the 14 pt tile check at 3). */
  strokeWidth?: number;
  /** Fills the glyph in its color (a video's `play`). */
  filled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Icon({ name, size = 20, color = 'text.primary', colorValue, strokeWidth, filled = false, style }: IconProps) {
  const theme = useTheme();
  const Glyph = GLYPHS[name];
  const tint = colorValue ?? resolveColor(theme, color);
  return (
    <Glyph
      size={size}
      color={tint}
      strokeWidth={strokeWidth ?? iconStroke(size)}
      fill={filled ? tint : 'none'}
      style={style}
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      // The two above for iOS and Android, where an Svg is no View and `aria-hidden` isn't mapped; this for the web.
      aria-hidden
    />
  );
}
