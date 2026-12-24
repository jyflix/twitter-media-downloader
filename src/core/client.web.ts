/**
 * The web build is a preview of the app: it always runs on demo posts, with images of its own (public/demo), so it never
 * loads or shows anything from X.
 */
import type { XClient } from '@/engine';
import { createMockClient, type MockImages } from '@/engine/mock';

const demo = (name: string) => `/demo/${name}`;

export const demoImages: MockImages = {
  thumbnails: [1, 2, 3, 4, 5, 6].map((n) => demo(`media-${n}.jpg`)),
  avatars: [2, 3, 4].map((n) => demo(`avatar-${n}.png`)),
};

export const xClient: XClient = createMockClient({ images: demoImages });

export const isMockEngine = true;
