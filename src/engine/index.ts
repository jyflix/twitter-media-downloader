/**
 * The X engine: link parsing, the client that looks posts up, normalization, errors and formatting.
 * Pure TypeScript with no React Native imports, so it runs (and is tested) in Node as-is.
 */
export { createXClient, type XClient, type XClientOptions } from './client';
export * from './errors';
export * from './filenames';
export * from './format';
export {
  type FetchInit,
  type FetchLike,
  REQUEST_TIMEOUT_MS,
  type RequestOptions,
  type ResponseLike,
  type SilentRetry,
  withSilentRetry,
} from './http';
export { isPostLink, parseInput, postUrl, splitUrl } from './links';
export { AVATAR_HOSTS, avatarUrl, buildVariants, estimateBytes, isOnHosts, MEDIA_HOSTS, sizedImageUrl, variantDimensions } from './media';
export {
  abortableSleep,
  createMockClient,
  MOCK_CRASH_MARK,
  MOCK_FAIL_HOST,
  MOCK_SCENARIOS,
  MOCK_SLOW_MARK,
  type MockClientOptions,
  type MockImages,
  mockPost,
} from './mock';
export { normalizePost } from './normalize';
export * from './quality';
export type { HiddenPage, OpenPage } from './sources/embed-page';
export { buildSegments, decodeHtmlEntities } from './text';
export type * from './types';
