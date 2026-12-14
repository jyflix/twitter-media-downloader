/**
 * The web preview's own placeholder images (public/demo), which its mock engine puts in place of X's. They are the only
 * images the post components load from anywhere but X's media servers; on native the list is empty.
 */
import { demoImages } from '@/core/client';

export const LOCAL_IMAGES: readonly string[] = [...(demoImages?.thumbnails ?? []), ...(demoImages?.avatars ?? [])];
