/**
 * A post's image with the fallbacks of docs/DESIGN.md 9.8 and 14.4, filling its parent. Without a source, or once the
 * source fails, the parent's `bg.field` shows the centered `film` (videos, GIFs) or `image` (photos) glyph in
 * `text.tertiary`, never a broken-image glyph, and nothing is requested. A source and placeholder come from
 * `../media`, which only lets X's media servers (and the web preview's own images) through, so expo-image is never
 * handed an empty source.
 */
import { Image, type ImageContentFit } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Media } from '@/engine/types';
import { Icon } from '@/ui';

/** 150 ms; a cached image shows at once (14.4). */
const FADE = { duration: 150, skipOnCacheHit: 'all' } as const;

export type MediaImageProps = {
  /** The item: its type picks the fallback glyph; its key recycles the image. */
  media: Pick<Media, 'type' | 'key'>;
  source?: string;
  /** Shown while `source` loads, at the same fit, so nothing jumps when the image replaces it (6.9). */
  placeholder?: string;
  contentFit?: ImageContentFit;
  priority?: 'low' | 'normal' | 'high';
  /** Blurs the image (the sensitive cover, the hero's backdrop). Never applies to the placeholder. */
  blurRadius?: number;
  /** The 150 ms cross-fade. Default true. */
  fade?: boolean;
  /** The fallback glyph: 20 in thumbnails, 28 in the hero. */
  fallbackSize?: 20 | 28;
  /** Leaves the fallback out (the hero's backdrop draws nothing when its image fails). */
  bare?: boolean;
  /** A scale for the image, as the hero's backdrop is drawn (1.2). */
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
      transition={fade ? FADE : null}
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
