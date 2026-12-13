/**
 * Quality selection for the picker and for one-tap downloads.
 */
import type { Media, QualityPreference, VideoMedia, VideoVariant } from './types';

/** Short side at or below which a variant counts as "data saver" (480p and lower). */
export const DATA_SAVER_MAX_SHORT_SIDE = 480;

/**
 * Picks the variant to download for a preference. `ask` behaves like `best` here; the UI is
 * responsible for showing the picker first.
 */
export function pickVariant(media: VideoMedia, preference: QualityPreference): VideoVariant {
  const variants = media.variants;
  const best = variants[0] as VideoVariant;
  if (preference !== 'data_saver' || variants.length === 1) return best;
  const withSize = variants.filter((variant) => variant.shortSide !== undefined);
  if (withSize.length > 0) {
    const saver = withSize.find((variant) => (variant.shortSide as number) <= DATA_SAVER_MAX_SHORT_SIDE);
    return saver ?? (withSize[withSize.length - 1] as VideoVariant);
  }
  // Unknown sizes: the middle of the list is the sensible compromise.
  return variants[Math.floor((variants.length - 1) / 2)] ?? best;
}

/** The variant (or GIF/photo) that one-tap download would fetch for this media. */
export function defaultSelection(media: Media, preference: QualityPreference): VideoVariant | undefined {
  if (media.type === 'video') return pickVariant(media, preference);
  if (media.type === 'gif') return media.variant;
  return undefined;
}

/** Finds a variant by URL, or by label as a fallback (labels are unique per video). */
export function findVariant(media: VideoMedia, key: { url?: string; label?: string }): VideoVariant | undefined {
  return media.variants.find((variant) => variant.url === key.url) ?? media.variants.find((variant) => variant.label === key.label);
}

/** Highest-quality label for a media item, e.g. "1080p", "GIF" or "Photo". */
export function bestLabel(media: Media): string {
  if (media.type === 'video') return (media.variants[0] as VideoVariant).label;
  if (media.type === 'gif') return 'GIF';
  return 'Photo';
}

/** True when a variant is HD (720p or better). */
export function isHd(variant: VideoVariant): boolean {
  return (variant.shortSide ?? 0) >= 720;
}
