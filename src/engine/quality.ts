/** Which quality of a video gets downloaded. */
import type { QualityPreference, VideoMedia, VideoVariant } from './types';

/** Short side at or below which a variant counts as "data saver" (480p and lower). */
export const DATA_SAVER_MAX_SHORT_SIDE = 480;

/** Picks the variant to download for a preference. */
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
  return variants[Math.floor((variants.length - 1) / 2)] as VideoVariant;
}

/** Finds a variant by URL, or by label when no variant has that URL. */
export function findVariant(media: VideoMedia, key: { url?: string; label?: string }): VideoVariant | undefined {
  return media.variants.find((variant) => variant.url === key.url) ?? media.variants.find((variant) => variant.label === key.label);
}
