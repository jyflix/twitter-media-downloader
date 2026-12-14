/**
 * The UI primitives (docs/DESIGN.md 15.1, 15.4 step 3). Features build from these and read tokens through
 * `useTheme()`; nothing here knows about posts, downloads or the engine.
 */
export { announce, announceOnce } from './a11y/announce';
export { type FocusOptions, type FocusTarget, focusOn, RETURN_FOCUS_DELAY_MS, rememberOpener, returnFocusToOpener } from './a11y/focus';
export { LiveAnnouncer } from './a11y/live-announcer';
export { WEB_HIDDEN, WebLabel, type WebLabelProps } from './a11y/web-label';
export { easing, fadeIn, fadeOut, REDUCED_FADE_MS } from './animation';
export { BrandTile, type BrandTileProps } from './brand/brand-tile';
export { DropMark, type DropMarkProps } from './brand/drop-mark';
export { Button, type ButtonProps, type ButtonSurface, type ButtonVariant } from './button';
export { Checkbox, type CheckboxProps } from './checkbox';
export {
  type ColorToken,
  type Fill,
  type FixedColorToken,
  type RippleSurface,
  resolveColor,
  resolveFill,
  rippleColor,
  type ThemeColor,
  withAlpha,
} from './color';
export { EmptyState, type EmptyStateAction, type EmptyStateProps } from './empty-state';
export { Icon, type IconName, type IconProps, type IconSize } from './icon';
export { IconButton, type IconButtonProps } from './icon-button';
export { NOTICE_PRIORITY, type NoticeVariant, topNotice } from './looks';
export { DockSurface, type DockSurfaceProps } from './material/dock-surface';
export type { Material, MaterialKind } from './material/material';
export { isGlassAvailable, useMaterial } from './material/useMaterial';
export {
  BUTTON,
  type ButtonSize,
  DISABLED_OPACITY,
  ICON_BUTTON,
  type IconButtonVariant,
  iconStroke,
  PRESSED_TEXT_OPACITY,
  SPIN_MS,
} from './metrics';
export { NoticeRow, type NoticeRowProps } from './notice-row';
export { hitSlopFor, MIN_TARGET, type PlatformSide, platformSide } from './platform';
export { Pressable, type PressableProps } from './pressable';
export { clampProgress, displayPercent, type RingSize } from './progress';
export { ProgressBar, type ProgressBarProps } from './progress-bar';
export { ProgressRing, type ProgressRingProps, type RingTone } from './progress-ring';
export { closeSheet } from './sheet';
export { SheetHeader, type SheetHeaderProps } from './sheet-header';
export { Skeleton, type SkeletonProps } from './skeleton';
export { SkeletonGroup, type SkeletonGroupProps } from './skeleton-group';
export { Spinner, type SpinnerProps } from './spinner';
export { Text, type TextProps } from './text';
export { WebSheet, type WebSheetProps } from './web-sheet';
