/**
 * Icons in content (docs/DESIGN.md 3.7, 11.12): lucide-react-native through react-native-svg, picked by the names
 * of the 3.7 table. Native surfaces (tabs, iOS menus) use platform symbols instead and never come here; the web
 * preview's tab bar, which has no native symbols, draws its three glyphs here.
 *
 * - Sizes: 14 inline meta, 16 captions, chips and chevrons, 20 rows, notices and buttons, 22 player chrome and the
 *   Save header's help, 24 icon buttons and the player, 28 error discs and center play, 40 the EmptyState's
 *   error icon.
 * - Stroke 2, or 1.75 from 24 pt up (`iconStroke`).
 * - Icons are decorative: the control around them carries the label.
 * Only the glyphs listed here are bundled. lucide's rosette badge is never one of them (hard rule 4).
 */
import {
  ArchiveIcon,
  ArrowDownToLineIcon,
  ArrowUpRightIcon,
  AudioLinesIcon,
  BanIcon,
  CastIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  CircleSlashIcon,
  ClipboardPasteIcon,
  ClockIcon,
  CloudDownloadIcon,
  CloudOffIcon,
  CodeXmlIcon,
  CopyIcon,
  EllipsisIcon,
  EyeOffIcon,
  FileX2Icon,
  FilmIcon,
  GalleryVerticalEndIcon,
  GaugeIcon,
  GavelIcon,
  GlobeLockIcon,
  HardDriveIcon,
  HeartIcon,
  HistoryIcon,
  HourglassIcon,
  ImageDownIcon,
  ImageIcon,
  ImageOffIcon,
  InfoIcon,
  LayoutGridIcon,
  Link2OffIcon,
  LinkIcon,
  ListChecksIcon,
  ListIcon,
  LoaderCircleIcon,
  LockIcon,
  LockKeyholeIcon,
  type LucideIcon,
  MailIcon,
  Maximize2Icon,
  MessageCircleIcon,
  MessageSquareWarningIcon,
  NewspaperIcon,
  PauseIcon,
  PictureInPicture2Icon,
  PlayIcon,
  QuoteIcon,
  RadioIcon,
  Repeat2Icon,
  RotateCcwIcon,
  ScrollTextIcon,
  SearchIcon,
  SearchXIcon,
  SendIcon,
  SettingsIcon,
  Share2Icon,
  ShareIcon,
  ShieldCheckIcon,
  SparklesIcon,
  SunMoonIcon,
  TextIcon,
  Trash2Icon,
  TriangleAlertIcon,
  Undo2Icon,
  UserIcon,
  VibrateIcon,
  Volume2Icon,
  VolumeXIcon,
  VoteIcon,
  WifiIcon,
  WifiOffIcon,
  WrenchIcon,
  XIcon,
  ZapIcon,
} from 'lucide-react-native';
import type { ColorValue, StyleProp, ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

import { resolveColor, type ThemeColor } from './color';
import { iconStroke } from './metrics';

/** Every glyph the 3.7 table names, by its lucide name. */
const GLYPHS = {
  archive: ArchiveIcon,
  'arrow-down-to-line': ArrowDownToLineIcon,
  'arrow-up-right': ArrowUpRightIcon,
  'audio-lines': AudioLinesIcon,
  ban: BanIcon,
  cast: CastIcon,
  check: CheckIcon,
  'chevron-down': ChevronDownIcon,
  'chevron-right': ChevronRightIcon,
  'circle-alert': CircleAlertIcon,
  'circle-check': CircleCheckIcon,
  'circle-help': CircleHelpIcon,
  'circle-slash': CircleSlashIcon,
  'clipboard-paste': ClipboardPasteIcon,
  clock: ClockIcon,
  'cloud-download': CloudDownloadIcon,
  'cloud-off': CloudOffIcon,
  'code-xml': CodeXmlIcon,
  copy: CopyIcon,
  ellipsis: EllipsisIcon,
  'eye-off': EyeOffIcon,
  'file-x-2': FileX2Icon,
  film: FilmIcon,
  'gallery-vertical-end': GalleryVerticalEndIcon,
  gauge: GaugeIcon,
  gavel: GavelIcon,
  'globe-lock': GlobeLockIcon,
  'hard-drive': HardDriveIcon,
  heart: HeartIcon,
  history: HistoryIcon,
  hourglass: HourglassIcon,
  image: ImageIcon,
  'image-down': ImageDownIcon,
  'image-off': ImageOffIcon,
  info: InfoIcon,
  'layout-grid': LayoutGridIcon,
  link: LinkIcon,
  'link-2-off': Link2OffIcon,
  list: ListIcon,
  'list-checks': ListChecksIcon,
  'loader-circle': LoaderCircleIcon,
  lock: LockIcon,
  'lock-keyhole': LockKeyholeIcon,
  // The share menu's other apps in the How to save from X illustration (6.28.1).
  mail: MailIcon,
  'maximize-2': Maximize2Icon,
  'message-circle': MessageCircleIcon,
  'message-square-warning': MessageSquareWarningIcon,
  newspaper: NewspaperIcon,
  pause: PauseIcon,
  'picture-in-picture-2': PictureInPicture2Icon,
  play: PlayIcon,
  quote: QuoteIcon,
  radio: RadioIcon,
  // X's repost, on the illustration's post (6.28.1).
  'repeat-2': Repeat2Icon,
  'rotate-ccw': RotateCcwIcon,
  'scroll-text': ScrollTextIcon,
  search: SearchIcon,
  'search-x': SearchXIcon,
  // Another app in the illustration's Android share menu (6.28.1).
  send: SendIcon,
  settings: SettingsIcon,
  share: ShareIcon,
  'share-2': Share2Icon,
  'shield-check': ShieldCheckIcon,
  sparkles: SparklesIcon,
  'sun-moon': SunMoonIcon,
  text: TextIcon,
  'trash-2': Trash2Icon,
  'triangle-alert': TriangleAlertIcon,
  'undo-2': Undo2Icon,
  user: UserIcon,
  vibrate: VibrateIcon,
  'volume-2': Volume2Icon,
  'volume-x': VolumeXIcon,
  vote: VoteIcon,
  wifi: WifiIcon,
  'wifi-off': WifiOffIcon,
  wrench: WrenchIcon,
  x: XIcon,
  zap: ZapIcon,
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
  /** Overrides the 3.7 stroke, where a component names its own (the 14 pt checkbox check at 3). */
  strokeWidth?: number;
  /** Fills the glyph in its color: the Dock's Play is a filled `play` (6.1). */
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
