/**
 * The web preview's own placeholder images (public/demo), which its mock engine puts in place of X's: each square
 * scene, its cuts to the shapes of the fixtures' media, and the avatars (`mockImageFiles`). They are the only images
 * the post components load from anywhere but X's media servers; on native the list is empty.
 */
import { demoImages } from '@/core/client';
import { mockImageFiles } from '@/engine/mock';

export const LOCAL_IMAGES: readonly string[] = demoImages ? mockImageFiles(demoImages) : [];
