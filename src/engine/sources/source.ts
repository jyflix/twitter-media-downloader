/** What the engine asks for a post. Each source has its own answer format; all of them end as a `Post`. */
import type { Post } from '../types';

export interface Found {
  post: Post;
  /**
   * This answer isn't enough by itself, so someone else is asked too. From X's own page: only the start of a long post
   * without media. From any other source: a sensitive post, which X may be hiding from people who aren't signed in.
   */
  partial?: boolean;
}

export interface PostSource {
  readonly name: 'fxtwitter' | 'embed' | 'vxtwitter';
  /** It's X itself that answers, so it knows for sure whether a post can be seen. */
  readonly isX?: boolean;
  /**
   * Looks up one post. Rejects with an `EngineError`: `cancelled` once `signal` aborts, and `x_changed` when the post has
   * media the answer lacks.
   */
  load(id: string, signal: AbortSignal): Promise<Found>;
}
