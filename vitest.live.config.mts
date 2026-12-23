/** `npm run check:x`: the engine against the real services. The other tests only ever see recorded answers. */
import { defineConfig } from 'vitest/config';

import base from './vitest.config.mts';

export default defineConfig({
  ...base,
  test: {
    include: ['src/**/*.live.ts'],
    environment: 'node',
    reporters: ['verbose'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    maxConcurrency: 4,
    // A service that hiccups once is no news.
    retry: 1,
  },
});
