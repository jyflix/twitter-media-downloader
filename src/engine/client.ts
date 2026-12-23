/** The X client: posts from several independent sources (./sources), and short links followed on X's own hosts. */
import { EngineError } from './errors';
import { type HttpOptions, type RequestOptions, withSilentRetry } from './http';
import { followShortLink } from './short-links';
import { embedPageSource, type OpenPage } from './sources/embed-page';
import { fxTwitterSource } from './sources/fxtwitter';
import { createLookup } from './sources/lookup';
import { vxTwitterSource } from './sources/vxtwitter';
import type { ParsedInput, Post } from './types';

export interface XClient {
  /** Loads a post and its downloadable media. Throws `EngineError`. */
  getPost(id: string, options?: RequestOptions): Promise<Post>;
  /** Follows a t.co / pic.x.com short link and parses where it leads, without contacting it. Throws `EngineError`. */
  resolveShortLink(url: string, options?: RequestOptions): Promise<ParsedInput>;
}

export interface XClientOptions extends HttpOptions {
  /** Opens X's embed page out of sight. Without it, posts come from the other sources only. */
  openPage?: OpenPage;
  /** How long a source may take before the next one is asked as well. Default `HEDGE_MS`. */
  hedgeMs?: number;
}

export function createXClient(options: XClientOptions): XClient {
  const { openPage, timeoutMs, hedgeMs } = options;
  // The one that knows most first; X's own page next, because it shares nothing with the others and gives X's reasons.
  const sources = [fxTwitterSource(options), ...(openPage ? [embedPageSource(openPage, timeoutMs)] : []), vxTwitterSource(options)];
  const lookup = createLookup(sources, hedgeMs);
  return {
    async getPost(id, requestOptions) {
      if (!/^\d{1,20}$/.test(id)) throw new EngineError('invalid_link', 'Not a valid post id', { detail: `id=${id}` });
      return withSilentRetry(() => lookup(id, requestOptions?.signal), requestOptions?.silentRetry);
    },
    async resolveShortLink(url, requestOptions) {
      return followShortLink(options, url, requestOptions);
    },
  };
}
