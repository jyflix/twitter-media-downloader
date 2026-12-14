/**
 * The PostCard family (docs/DESIGN.md 6.6 to 6.13, 6.23): components that draw a post from plain props, and the
 * pure rules behind them (fit ladder, hero and grid geometry, labels, monogram, image sources).
 */
export { MediaGrid, type MediaGridProps } from './components/media-grid';
export { MediaHero, type MediaHeroProps } from './components/media-hero';
export { MediaList, type MediaListProps } from './components/media-list';
export { MediaTile, type MediaTileProps } from './components/media-tile';
export { PostCard, type PostCardProps } from './components/post-card';
export { POST_MENU_ACTIONS, type PostMenuAction } from './components/post-menu';
export { PostSkeleton, type PostSkeletonProps } from './components/post-skeleton';
export { QualityChip, type QualityChipProps } from './components/quality-chip';
export { SensitiveCover, type SensitiveCoverProps } from './components/sensitive-cover';
export { VerificationBadge, type VerificationBadgeProps } from './components/verification-badge';
export * from './labels';
export * from './layout';
export * from './media';
export { monogram } from './monogram';
