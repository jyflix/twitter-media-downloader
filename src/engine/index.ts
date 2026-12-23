/**
 * The X engine: link parsing, the public embed client, normalization, errors and formatting.
 * Pure TypeScript with no React Native imports, so it runs (and is tested) in Node as-is.
 */
export * from './errors';
export * from './filenames';
export * from './format';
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
export {
  createEmbedClient,
  type EmbedClientOptions,
  embedUrl,
  type FetchInit,
  type FetchLike,
  fetchEmbed,
  REQUEST_TIMEOUT_MS,
  type RequestOptions,
  type ResponseLike,
  type SilentRetry,
  withSilentRetry,
  type XClient,
} from './syndication';
export { buildSegments, decodeHtmlEntities } from './text';
export { embedToken } from './token';
export type * from './types';
