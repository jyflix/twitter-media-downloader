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

/** The variant with this label ("720p"), if the video has one. */
export function findVariant(media: VideoMedia, label: string): VideoVariant | undefined {
  return media.variants.find((variant) => variant.label === label);
}
