/** The web preview's own pictures (public/demo), which its mock engine puts in place of X's. */
import { demoImages } from '@/core/client';
import { mockImageFiles } from '@/engine/mock';

export const LOCAL_IMAGES: readonly string[] = demoImages ? mockImageFiles(demoImages) : [];
