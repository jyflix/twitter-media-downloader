/** What the engine asks for a post. Each source has its own answer format; all of them end as a `Post`. */
import type { Post } from '../types';

export interface Found {
  post: Post;
  /**
   * This answer only counts when nobody has a better one: the source is known to have left some of the post out, or can't
   * tell whether X hides it.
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
