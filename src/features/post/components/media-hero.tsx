/**
 * MediaHero (docs/DESIGN.md 6.9): a one-item post's media, card width − 24 wide.
 *
 * - **Height** clamp(width / aspectRatio, 190, heroMax). Within that range the image fills it with `cover` at its
 *   own ratio, as does one that misses it by a sliver (`HERO_CROP`); outside it, `contain` over a backdrop of the same
 *   image blurred 24 and scaled 1.2, under `media.transfer`. A height change follows `spring.smooth` (instant with
 *   Reduce Motion, 4.5).
 * - **Images.** `thumbnail.large` (or medium) over `thumbnail.small`, at the same fit; empty or foreign URLs are
 *   never requested. With none, or when loading fails, `bg.field` and the centered `film` or `image` 28.
 * - **Overlays**, over `media.gradient`: the type badge bottom-left (inset 10) and, after a save, the "Saved" badge
 *   top-left, which fades in (160) while it scales 0.8 → 1 (`spring.pop`).
 * - **Covered** (the sensitive cover): blurred 40, without the placeholder, which a blur doesn't reach. The cover's
 *   column makes the hero taller when it needs more room, at the largest text sizes.
 * - **Accessibility.** An image: "Video, 1 minute 27 seconds", "GIF" or "Photo", with ", saved" after a save. The
 *   cover, passed as `children`, is its own element after it.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { type ReactNode, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { t } from '@/copy';
import type { Media } from '@/engine/types';
import { useTheme } from '@/theme';
import { useA11y } from '@/theme/a11y';
import { easing, Icon, REDUCED_FADE_MS, Text } from '@/ui';

import { mediaLabel, typeBadge } from '../labels';
import { heroSize } from '../layout';
import { LOCAL_IMAGES } from '../local-images';
import { heroImages } from '../media';
import { MediaBadge } from './media-badge';
import { MediaImage } from './media-image';
import { reflow } from './reflow';

/** Overlays sit 10 in from the hero's edges (6.9). */
const INSET = 10;
/** The backdrop behind a `contain` image (6.9). */
const BACKDROP_BLUR = 24;
const BACKDROP_SCALE = 1.2;
/** The sensitive cover's blur (6.9). */
const COVER_BLUR = 40;

export type MediaHeroProps = {
  media: Media;
  /** The hero's width: the card's inner width. */
  width: number;
  /** clamp(B − chrome, 190, 420), from the fit ladder (6.7). */
  heroMax: number;
  /** After a save: the "Saved" badge, and ", saved" in the label. */
  saved?: boolean;
  /** Under the sensitive cover. */
  covered?: boolean;
  /** Drawn over the media: the sensitive cover. */
  children?: ReactNode;
};

export function MediaHero({ media, width, heroMax, saved = false, covered = false, children }: MediaHeroProps) {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const { height, fit } = heroSize(width, media.aspectRatio, heroMax);
  const images = heroImages(media, LOCAL_IMAGES);
  const hasOverlay = typeBadge(media) !== undefined || saved;
  const gradient = theme.fixed.media.gradient;

  return (
    <Animated.View
      layout={reflow}
      // A minimum, which the sensitive cover's column exceeds at the largest text sizes (3.2). Nothing else in the
      // hero takes room: the media layer is absolute.
      style={[styles.hero, { minHeight: height, backgroundColor: theme.colors.bg.field }]}
      accessibilityIgnoresInvertColors
    >
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={mediaLabel(media, { saved })}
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
        {hasOverlay && images.source ? (
          <LinearGradient colors={gradient.colors} locations={gradient.locations} style={StyleSheet.absoluteFill} pointerEvents="none" />
        ) : null}
        <MediaBadge media={media} style={styles.typeBadge} />
        {saved ? <SavedBadge /> : null}
      </View>
      {children}
    </Animated.View>
  );
}

/** "Saved", top-left (6.9): `circle-check` 14 and `caption` 600, white on `media.badge`. */
function SavedBadge() {
  const theme = useTheme();
  const motionReduced = useA11y((state) => state.motionReduced);
  const opacity = useSharedValue(0);
  const scale = useSharedValue(motionReduced ? 1 : 0.8);

  useEffect(() => {
    if (motionReduced) {
      // The plain fade of 4.5, which still runs while Reduce Motion stops the rest.
      opacity.set(withTiming(1, { duration: REDUCED_FADE_MS, reduceMotion: ReduceMotion.Never }));
      scale.set(1);
      return;
    }
    opacity.set(withTiming(1, { duration: theme.motion.dur.fast, easing: easing.enter }));
    scale.set(withSpring(1, theme.motion.spring.pop));
  }, [motionReduced, opacity, scale, theme]);

  const appear = useAnimatedStyle(() => ({ opacity: opacity.get(), transform: [{ scale: scale.get() }] }));

  return (
    <Animated.View style={[styles.savedBadge, { backgroundColor: theme.fixed.media.badge }, appear]}>
      <Icon name="circle-check" size={14} color="fixed.player.text" />
      <Text role="caption" weight={600} color="fixed.player.text">
        {t('post.badge.saved')}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 14, overflow: 'hidden' },
  backdrop: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  typeBadge: { position: 'absolute', left: INSET, bottom: INSET },
  savedBadge: {
    position: 'absolute',
    top: INSET,
    left: INSET,
    minHeight: 26,
    borderRadius: 13,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
});
