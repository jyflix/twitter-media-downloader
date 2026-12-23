/** What the engine asks for a post. Each source has its own answer format; all of them end as a `Post`. */
import type { Post } from '../types';

export interface Found {
  post: Post;
  /** The source is known to have left some of the post out, so another source's answer is better. */
  partial?: boolean;
}

export interface PostSource {
  readonly name: 'fxtwitter' | 'embed' | 'vxtwitter';
  /** Looks up one post. Rejects with an `EngineError`, `cancelled` once `signal` aborts. */
  load(id: string, signal: AbortSignal): Promise<Found>;
}
