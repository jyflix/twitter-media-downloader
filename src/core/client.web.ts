/**
 * The web build is a design preview: it always runs on canned posts, with local placeholder images
 * so screenshots never show (or load) third-party media.
 */
import { createMockClient, type MockImages, type XClient } from '@/engine';

const demo = (name: string) => `/demo/${name}`;

/** The placeholder images (public/demo), also used by the seeded Library (src/core/dev-aids.ts). */
export const demoImages: MockImages = {
  thumbnails: [1, 2, 3, 4, 5, 6].map((n) => demo(`media-${n}.jpg`)),
  avatars: [1, 2, 3, 4].map((n) => demo(`avatar-${n}.png`)),
};

export const xClient: XClient = createMockClient({ images: demoImages });

export const isMockEngine = true;
