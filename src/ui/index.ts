/**
 * The UI building blocks (docs/DESIGN.md 6), as features import them. They read colors and sizes through `useTheme()`
 * and know nothing about posts, downloads or the engine.
 */
export { announce, announceOnce } from './a11y/announce';
export { type FocusTarget, focusOn, RETURN_FOCUS_DELAY_MS, rememberOpener, returnFocusToOpener } from './a11y/focus';
export { LiveAnnouncer } from './a11y/live-announcer';
export { MagicTapView } from './a11y/magic-tap-view';
export { WEB_HIDDEN, WebLabel } from './a11y/web-label';
export { easing, fadeIn, fadeOut, REDUCED_FADE_MS } from './animation';
export { BrandTile } from './brand/brand-tile';
export { DropMark } from './brand/drop-mark';
export { Button } from './button';
export { type ColorToken, resolveColor, resolveFill, type ThemeColor, UNSEEN_TEXT, UNSEEN_TEXT_ON_DARK, withAlpha } from './color';
export { EnteringView } from './entering-view';
export { Icon, type IconName, type IconProps, type IconSize } from './icon';
export { IconButton } from './icon-button';
export type { NoticeVariant } from './looks';
export { DockSurface } from './material/dock-surface';
export type { MaterialKind } from './material/material';
export { useMaterial } from './material/useMaterial';
export { BUTTON, DISABLED_OPACITY, ICON_BUTTON, PRESSED_TEXT_OPACITY } from './metrics';
export { NoticeRow } from './notice-row';
export { hitSlopFor, platformSide } from './platform';
export { Pressable } from './pressable';
export { clampProgress } from './progress';
export { ProgressBar } from './progress-bar';
export { ProgressRing } from './progress-ring';
export { ScreenHeader } from './screen-header';
export { closeSheet } from './sheet';
export { SheetHeader } from './sheet-header';
export { Skeleton } from './skeleton';
export { SkeletonGroup } from './skeleton-group';
export { Spinner } from './spinner';
export { Text } from './text';
export { WebSheet } from './web-sheet';
