/**
 * The X client the app uses. Builds with EXPO_PUBLIC_ENGINE=mock run on demo posts, for work on the UI without a
 * network; all others look real posts up.
 */
import { createMockClient, createXClient, type FetchLike, type MockImages, type XClient } from '@/engine';

import { openPage } from './hidden-pages';

const fetchLike: FetchLike = (input, init) => fetch(input, init);

export const xClient: XClient =
  process.env.EXPO_PUBLIC_ENGINE === 'mock' ? createMockClient() : createXClient({ fetch: fetchLike, openPage });

export const isMockEngine = process.env.EXPO_PUBLIC_ENGINE === 'mock';

/** Local stand-ins for X's images, used by the web preview only: native mock builds show the fixtures' own. */
export const demoImages: MockImages | undefined = undefined;
