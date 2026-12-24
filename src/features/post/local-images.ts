/**
 * The web preview's own pictures (public/demo), which its mock engine puts in place of X's. They are the only images the
 * app loads from anywhere but X's media servers. On iOS and Android the list is empty.
 */
import { demoImages } from '@/core/client';
import { mockImageFiles } from '@/engine/mock';

export const LOCAL_IMAGES: readonly string[] = demoImages ? mockImageFiles(demoImages) : [];
