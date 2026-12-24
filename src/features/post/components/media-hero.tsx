/**
 * The picture of a one-item post (docs/DESIGN.md 6.9): a still, never a player.
 *
 * - **Size.** `heroSize()` picks the height and the fit. An image that fits the height range fills the hero. Any other is
 *   shown whole (`contain`) over a blurred, enlarged copy of itself.
 * - **Images.** The large thumbnail (else the medium one) over the small one, which shows while it loads. Without any,
 *   or when loading fails, a glyph in the middle.
 * - **Covered** by the sensitive cover (passed as `children`), the image is blurred and the placeholder left out, since a
 *   blur doesn't reach that.
 * - **Accessibility.** An image: "Video, 1 minute 27 seconds", "GIF" or "Photo". The cover is its own element after it.
 */
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Media } from '@/engine/types';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';

import { mediaLabel, typeBadge } from '../labels';
import { heroSize } from '../layout';
import { LOCAL_IMAGES } from '../local-images';
import { mediaImages } from '../media';
import { MediaBadge } from './media-badge';
import { COVER_BLUR, MediaImage } from './media-image';
import { reflow } from './reflow';

/** The type badge sits this far in from the hero's edges. */
const INSET = 10;
/** The backdrop behind a `contain` image. */
const BACKDROP_BLUR = 24;
const BACKDROP_SCALE = 1.2;

export type MediaHeroProps = {
  media: Media;
  /** The hero's width: the card's inner width. */
  width: number;
  /** The tallest the hero may be, from `chooseFit()`. */
  heroMax: number;
  /** Under the sensitive cover. */
  covered?: boolean;
  /** Drawn over the media: the sensitive cover. */
  children?: ReactNode;
};

export function MediaHero({ media, width, heroMax, covered = false, children }: MediaHeroProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const { height, fit } = heroSize(width, media.aspectRatio, heroMax);
  const images = mediaImages(media, LOCAL_IMAGES);
  const gradient = theme.fixed.media.gradient;

  return (
    <Animated.View
      layout={reflow}
      // A minimum: at the largest text sizes the sensitive cover's column needs more. Nothing else in the hero takes
      // room, since the media layer is absolute.
      style={[styles.hero, { minHeight: height, backgroundColor: theme.colors.bg.field }]}
      accessibilityIgnoresInvertColors
    >
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={mediaLabel(media)}
        accessibilityIgnoresInvertColors
        style={StyleSheet.absoluteFill}
      >
        {fit === 'contain' && images.source ? (
          <View style={styles.backdrop}>
            <MediaImage
              media={media}
              source={images.source}
              blurRadius={covered ? COVER_BLUR : BACKDROP_BLUR}
              priority="high"
              scale={BACKDROP_SCALE}
              fade={!motionReduced}
              bare
            />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.fixed.media.transfer }]} />
          </View>
        ) : null}
        <MediaImage
          media={media}
          source={images.source}
          placeholder={covered ? undefined : images.placeholder}
          contentFit={fit}
          priority="high"
          blurRadius={covered ? COVER_BLUR : undefined}
          fade={!motionReduced}
          fallbackSize={28}
        />
        {images.source && typeBadge(media) ? (
          // Behind the badge, so its text reads on any picture.
          <LinearGradient colors={gradient.colors} locations={gradient.locations} style={StyleSheet.absoluteFill} pointerEvents="none" />
        ) : null}
        <MediaBadge media={media} style={styles.typeBadge} />
      </View>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 14, overflow: 'hidden' },
  backdrop: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  typeBadge: { position: 'absolute', left: INSET, bottom: INSET },
});
