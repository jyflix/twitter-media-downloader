/**
 * The X client the app uses. Builds with EXPO_PUBLIC_ENGINE=mock run on canned posts (handy for
 * demos and UI work without a network); everything else talks to X's public embed endpoint.
 */
import { createEmbedClient, createMockClient, type FetchLike, type XClient } from '@/engine';

const fetchLike: FetchLike = (input, init) => fetch(input, init);

export const xClient: XClient = process.env.EXPO_PUBLIC_ENGINE === 'mock' ? createMockClient() : createEmbedClient({ fetch: fetchLike });

export const isMockEngine = process.env.EXPO_PUBLIC_ENGINE === 'mock';
