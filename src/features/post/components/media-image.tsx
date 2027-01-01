/**
 * An image of a post's media, filling its parent (docs/DESIGN.md 9.8, 14.4). Without a source, or once the source fails,
 * it draws a centered `film` (videos, GIFs) or `image` (photos) glyph instead, and requests nothing.
 *
 * Take `source` and `placeholder` from `../media`, which lets only X's media servers (and the web preview's own images)
 * through.
 */
import { Image, type ImageContentFit } from 'expo-image';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import type { Media } from '@/engine/types';
import { Icon } from '@/ui';

/** The fade-in of an image that isn't in the cache yet. */
export const IMAGE_FADE = { duration: 150, skipOnCacheHit: 'all' } as const;
/**
 * `blurRadius` of an image under the sensitive cover (6.9). iOS blurs the file, which is up to 1200 px wide, before it makes
 * it small: with 40, everyone could still see what is in it.
 */
export const COVER_BLUR = Platform.OS === 'ios' ? 240 : 40;

export type MediaImageProps = {
  /** The item: its type picks the fallback glyph; its key recycles the image. */
  media: Pick<Media, 'type' | 'key'>;
  source?: string;
  /** Shown while `source` loads, at the same fit, so nothing jumps when the image replaces it. */
  placeholder?: string;
  contentFit?: ImageContentFit;
  priority?: 'low' | 'normal' | 'high';
  /** Blurs the image, but not the placeholder: leave that out where the picture has to stay hidden. */
  blurRadius?: number;
  /** Whether the image fades in (`IMAGE_FADE`). Default true. */
  fade?: boolean;
  /** The size of the fallback glyph. Default 20. */
  fallbackSize?: 20 | 28;
  /** Draws nothing in place of the fallback glyph. */
  bare?: boolean;
  /** Enlarges the image, for the hero's backdrop. */
  scale?: number;
};

export function MediaImage({
  media,
  source,
  placeholder,
  contentFit = 'cover',
  priority = 'normal',
  blurRadius,
  fade = true,
  fallbackSize = 20,
  bare = false,
  scale,
}: MediaImageProps) {
  const [failed, setFailed] = useState<string>();
  const shown = source !== undefined && source !== failed ? source : undefined;

  if (!shown) {
    if (bare) return null;
    return (
      <View style={styles.fallback}>
        <Icon name={media.type === 'photo' ? 'image' : 'film'} size={fallbackSize} color="text.tertiary" />
      </View>
    );
  }

  return (
    <Image
      source={{ uri: shown }}
      placeholder={placeholder ? { uri: placeholder } : undefined}
      placeholderContentFit={contentFit}
      contentFit={contentFit}
      transition={fade ? IMAGE_FADE : null}
      cachePolicy="memory-disk"
      priority={priority}
      recyclingKey={media.key}
      blurRadius={blurRadius}
      onError={() => setFailed(shown)}
      style={[StyleSheet.absoluteFill, scale ? { transform: [{ scale }] } : null]}
    />
  );
}

const styles = StyleSheet.create({
  fallback: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
