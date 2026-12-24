/**
 * The X client the app uses. Builds with EXPO_PUBLIC_ENGINE=mock run on demo posts, for work on the UI without a
 * network; all others look real posts up.
 */
import { createXClient, type FetchLike, type XClient } from '@/engine';
import type { MockImages } from '@/engine/mock';

import { openPage } from './hidden-pages';

const fetchLike: FetchLike = (input, init) => fetch(input, init);

// A build without the mock engine drops the `require`, and with it the demo posts. An import couldn't be left out.
export const xClient: XClient =
  process.env.EXPO_PUBLIC_ENGINE === 'mock'
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('@/engine/mock') as typeof import('@/engine/mock')).createMockClient()
    : createXClient({ fetch: fetchLike, openPage });

export const isMockEngine = process.env.EXPO_PUBLIC_ENGINE === 'mock';

/** Local stand-ins for X's images, used by the web preview only: native mock builds show the fixtures' own. */
export const demoImages: MockImages | undefined = undefined;
