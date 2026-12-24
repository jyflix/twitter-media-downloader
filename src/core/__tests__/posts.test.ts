import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createMockClient,
  EngineError,
  mockPost,
  type ParsedInput,
  type Post,
  parseInput,
  type RequestOptions,
  withSilentRetry,
  type XClient,
} from '@/engine';

import { errorView } from '@/features/errors';

import type { AutoRetry, PostQuery, PostTarget } from '../posts';

const mock = createMockClient({ latencyMs: 0 });
/** One request to X. The client around it repeats it when the core's silent-retry policy says so, as the engine does. */
const getPost = vi.fn<(id: string, options?: RequestOptions) => Promise<Post>>();
const resolveShortLink = vi.fn<(url: string, options?: RequestOptions) => Promise<ParsedInput>>();
/** The sizes of a post's files. The mock client's posts come with theirs, so it has no such request. */
const withFileSizes = vi.fn<NonNullable<XClient['withFileSizes']>>();
const prefetch = vi.fn<(urls: string[], cachePolicy?: string) => Promise<boolean>>();

/** Like the real one: yes at once when offline, otherwise the answer once the window has passed. */
const offlineWithin = (ms: number) =>
  net.offline ? Promise.resolve(true) : new Promise<boolean>((done) => setTimeout(() => done(net.offline), ms));

const net = {
  offline: false,
  reconnect: new Set<() => void>(),
  offlineWithin: vi.fn(offlineWithin),
};

vi.mock('../client', () => ({
  xClient: {
    getPost: (id: string, options?: RequestOptions) => withSilentRetry(() => getPost(id, options), options?.silentRetry),
    resolveShortLink: (url: string, options?: RequestOptions) =>
      withSilentRetry(() => resolveShortLink(url, options), options?.silentRetry),
    withFileSizes: (...args: Parameters<typeof withFileSizes>) => withFileSizes(...args),
  },
}));
vi.mock('../network', () => ({
  checkOffline: async () => net.offline,
  offlineWithin: (ms: number) => net.offlineWithin(ms),
  onReconnect: (callback: () => void) => {
    net.reconnect.add(callback);
    return () => net.reconnect.delete(callback);
  },
}));
vi.mock('expo-image', () => ({ Image: { prefetch: (urls: string[], cachePolicy?: string) => prefetch(urls, cachePolicy) } }));

/** Just enough of React's hooks to run `usePost` outside a component: state slots, and effects with deps and cleanup. */
const hooks = vi.hoisted(() => {
  const state = {
    slots: [] as unknown[],
    effects: [] as ({ deps?: unknown[]; cleanup?: () => void } | undefined)[],
    pending: [] as (() => void)[],
    slot: 0,
    effect: 0,
    dirty: false,
    /** Called on a state change, so the harness re-renders soon after, as React would. */
    onChange: undefined as (() => void) | undefined,
  };
  return {
    state,
    reset() {
      Object.assign(state, { slots: [], effects: [], pending: [], slot: 0, effect: 0, dirty: false, onChange: undefined });
    },
    useState<T>(initial: T) {
      const index = state.slot++;
      if (!(index in state.slots)) state.slots[index] = initial;
      const set = (next: T | ((previous: T) => T)) => {
        const value = typeof next === 'function' ? (next as (previous: T) => T)(state.slots[index] as T) : next;
        if (!Object.is(value, state.slots[index])) {
          state.slots[index] = value;
          state.dirty = true;
          state.onChange?.();
        }
      };
      return [state.slots[index] as T, set] as const;
    },
    useEffect(effect: () => undefined | (() => void), deps?: unknown[]) {
      const index = state.effect++;
      const previous = state.effects[index];
      if (previous && deps && previous.deps && deps.every((dep, i) => Object.is(dep, previous.deps?.[i]))) return;
      state.pending.push(() => {
        previous?.cleanup?.();
        state.effects[index] = { deps, cleanup: effect() ?? undefined };
      });
    },
  };
});
vi.mock('react', () => ({ useState: hooks.useState, useEffect: hooks.useEffect }));

const {
  fetchPost,
  getCachedPost,
  initialPostQuery,
  loadPost,
  postImageUrls,
  resolveShortLink: resolve,
  usePost,
} = await import('../posts');

/** A request that settles after `ms`: with `outcome()`'s post, or with what it throws. */
function answer<T>(ms: number, outcome: () => T): Promise<T> {
  return new Promise<T>((resolve, reject) =>
    setTimeout(() => {
      try {
        resolve(outcome());
      } catch (error) {
        reject(error);
      }
    }, ms),
  );
}

/** A request that fails after `ms` with `error()`. */
const failAfter = <T = never>(ms: number, error: () => EngineError) =>
  answer<T>(ms, () => {
    throw error();
  });

const connectionError = () => new EngineError('network', "Couldn't reach X", { detail: 'Network request failed' });
const SPACEX = mockPost('1001');

function summary(query: PostQuery): string {
  if (query.status === 'loading')
    return ['loading', query.phase, query.slow && 'slow', query.verySlow && 'verySlow'].filter(Boolean).join(':');
  if (query.status === 'success') return `success:${query.post.id}${query.mediaIndex ? `/${query.mediaIndex}` : ''}`;
  return ['error', query.error.code, query.autoRetry].filter(Boolean).join(':');
}

function recorder() {
  const states: PostQuery[] = [];
  return {
    states,
    report: (query: PostQuery) => states.push(query),
    retry: vi.fn<(reason: AutoRetry) => void>(),
    list: () => states.map(summary),
  };
}

let ids = 0;
/** A post id no other test has loaded, so the cache never answers for it. */
const freshId = () => `77${String(++ids).padStart(4, '0')}`;

beforeEach(() => {
  net.offline = false;
  net.reconnect.clear();
  net.offlineWithin.mockReset().mockImplementation(offlineWithin);
  getPost.mockReset().mockImplementation((id, options) => mock.getPost(id, { signal: options?.signal }));
  resolveShortLink.mockReset();
  withFileSizes.mockReset().mockImplementation(async (post) => post);
  prefetch.mockReset().mockResolvedValue(true);
  hooks.reset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('fetchPost', () => {
  it('caches successful loads', async () => {
    const first = await fetchPost('1002');
    const second = await fetchPost('1002');
    expect(second).toBe(first);
    expect(getPost).toHaveBeenCalledTimes(1);
    expect(getCachedPost('1002')).toBe(first);
  });

  it("doesn't cache an answer that another source may better the next time", async () => {
    const id = freshId();
    const post = await mock.getPost('1002');
    getPost.mockResolvedValueOnce({ ...post, id, provisional: true }).mockResolvedValueOnce({ ...post, id });
    await expect(fetchPost(id)).resolves.toMatchObject({ id, provisional: true });
    expect(getCachedPost(id)).toBeUndefined();
    const better = await fetchPost(id);
    expect(getPost).toHaveBeenCalledTimes(2);
    expect(getCachedPost(id)).toBe(better);
  });

  it("doesn't cache failures", async () => {
    await expect(fetchPost('4040')).rejects.toMatchObject({ code: 'not_found' });
    await expect(fetchPost('4040')).rejects.toMatchObject({ code: 'not_found' });
    expect(getPost).toHaveBeenCalledTimes(2);
    expect(getCachedPost('4040')).toBeUndefined();
  });

  it('fails fast while offline', async () => {
    net.offline = true;
    await expect(fetchPost('1003')).rejects.toMatchObject({ code: 'offline' });
    expect(getPost).not.toHaveBeenCalled();
  });

  it('turns network errors into offline when the connection dropped meanwhile', async () => {
    getPost.mockImplementationOnce(async () => {
      net.offline = true;
      throw new EngineError('network', "Couldn't reach X");
    });
    await expect(fetchPost('1005')).rejects.toMatchObject({ code: 'offline' });
  });

  it('keeps other errors as they are', async () => {
    await expect(fetchPost('4290')).rejects.toMatchObject({ code: 'rate_limited' });
    await expect(fetchPost('5001')).rejects.toMatchObject({ code: 'x_changed' });
  });
});

describe('fetchPost: the silent retry and the offline window (DESIGN.md 8.11)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  /** When each request started, in ms from the test's start. */
  function requestTimes() {
    const start = Date.now();
    const times: number[] = [];
    return {
      times,
      track: () => times.push(Date.now() - start),
    };
  }

  it('repeats a connection error once, 1500 ms later, without the caller seeing it', async () => {
    const { times, track } = requestTimes();
    getPost.mockImplementation((id) => {
      track();
      return times.length === 1 ? failAfter(800, connectionError) : answer(800, () => mockPost(id));
    });
    const result = fetchPost(freshId());
    await vi.advanceTimersByTimeAsync(800 + 1500 + 800);
    await expect(result).resolves.toMatchObject({ id: SPACEX.id });
    expect(times).toEqual([0, 2300]);
    expect(net.offlineWithin).toHaveBeenCalledWith(1000);
  });

  it('repeats an HTTP 5xx once too, without asking about the connection', async () => {
    const { times, track } = requestTimes();
    getPost.mockImplementation(() => {
      track();
      return answer(500, () => {
        throw new EngineError('network', 'X is having trouble', { status: 503, detail: 'HTTP 503' });
      });
    });
    const result = expect(fetchPost(freshId())).rejects.toMatchObject({ code: 'network', status: 503 });
    await vi.advanceTimersByTimeAsync(500 + 1500 + 500);
    await result;
    expect(times).toEqual([0, 2000]);
    expect(net.offlineWithin).not.toHaveBeenCalled();
  });

  it('shows the second failure: one silent retry only', async () => {
    getPost.mockImplementation(() => failAfter(100, connectionError));
    const result = expect(fetchPost(freshId())).rejects.toMatchObject({ code: 'network', detail: 'Network request failed' });
    await vi.advanceTimersByTimeAsync(100 + 1500 + 100 + 1000);
    await result;
    expect(getPost).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a timeout', () => new EngineError('network', 'X took too long to respond', { detail: 'timeout' }), 15_000],
    ['a failure more than 10 s after the request', connectionError, 10_001],
    ['a rate limit', () => new EngineError('rate_limited', 'X is limiting requests', { status: 429 }), 100],
    ['X rejecting the request', () => new EngineError('x_changed', 'X rejected the request', { status: 403 }), 100],
    ['a missing post', () => new EngineError('not_found', 'Post not found', { status: 404 }), 100],
  ])('never repeats %s', async (_name, error, ms) => {
    getPost.mockImplementation(() => failAfter(ms, error));
    const result = fetchPost(freshId()).catch((caught: unknown) => caught);
    await vi.advanceTimersByTimeAsync(ms + 1000);
    expect(await result).toBeInstanceOf(EngineError);
    expect(getPost).toHaveBeenCalledTimes(1);
  });

  it('turns a connection error into offline when the connection goes within 1000 ms, instead of retrying', async () => {
    getPost.mockImplementation(() =>
      answer(300, () => {
        setTimeout(() => {
          net.offline = true;
        }, 400);
        throw connectionError();
      }),
    );
    net.offlineWithin.mockImplementation((ms) => answer(ms, () => net.offline));
    const result = expect(fetchPost(freshId())).rejects.toMatchObject({ code: 'offline', detail: 'Network request failed' });
    await vi.advanceTimersByTimeAsync(300 + 1000 + 1000);
    await result;
    expect(getPost).toHaveBeenCalledTimes(1);
  });

  it('turns a timeout into offline only when the device is offline at that moment', async () => {
    const timeout = () => new EngineError('network', 'X took too long to respond', { detail: 'timeout' });
    getPost.mockImplementation(() =>
      answer(15_000, () => {
        net.offline = true;
        throw timeout();
      }),
    );
    const offline = expect(fetchPost(freshId())).rejects.toMatchObject({ code: 'offline', detail: 'timeout' });
    await vi.advanceTimersByTimeAsync(15_000);
    await offline;
    expect(net.offlineWithin).not.toHaveBeenCalled();
  });

  it('stops waiting when the caller cancels', async () => {
    getPost.mockImplementation(() => failAfter(100, connectionError));
    const controller = new AbortController();
    const result = expect(fetchPost(freshId(), controller.signal)).rejects.toMatchObject({ code: 'cancelled' });
    await vi.advanceTimersByTimeAsync(1200);
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    await result;
    expect(getPost).toHaveBeenCalledTimes(1);
  });
});

describe('resolveShortLink', () => {
  it('returns the post a short link leads to', async () => {
    resolveShortLink.mockResolvedValue(parseInput('https://x.com/SpaceX/status/1866123456789012352/video/2'));
    await expect(resolve('https://t.co/abc')).resolves.toEqual({ id: '1866123456789012352', mediaIndex: 2 });
  });

  it('explains where other links lead', async () => {
    resolveShortLink.mockResolvedValue(parseInput('https://www.youtube.com/watch?v=abc'));
    await expect(resolve('https://t.co/yt')).rejects.toMatchObject({ code: 'not_x_link' });
    resolveShortLink.mockResolvedValue(parseInput('https://x.com/SpaceX'));
    await expect(resolve('https://t.co/profile')).rejects.toMatchObject({ code: 'unsupported_x_link' });
    resolveShortLink.mockResolvedValue({ kind: 'invalid' });
    const broken = await resolve('https://t.co/weird').catch((error: unknown) => error);
    expect(broken).toMatchObject({ code: 'not_found' });
    // Its detail is what tells errorView the link is broken, not that a post is gone (8.2).
    expect(errorView(broken as EngineError, { phase: 'resolve', platform: 'ios', via: 'pasted' })?.title).toBe("This link doesn't work");
  });

  it('fails fast while offline', async () => {
    net.offline = true;
    await expect(resolve('https://t.co/abc')).rejects.toMatchObject({ code: 'offline' });
    expect(resolveShortLink).not.toHaveBeenCalled();
  });

  it('retries a hop silently and reports a lost connection as offline', async () => {
    vi.useFakeTimers();
    let calls = 0;
    resolveShortLink.mockImplementation(() =>
      ++calls === 1 ? failAfter(200, connectionError) : answer(200, () => parseInput('https://x.com/SpaceX/status/1001')),
    );
    const resolved = resolve('https://t.co/abc');
    await vi.advanceTimersByTimeAsync(200 + 1500 + 200);
    await expect(resolved).resolves.toEqual({ id: '1001', mediaIndex: undefined });

    resolveShortLink.mockImplementation(() =>
      answer(200, () => {
        net.offline = true;
        throw connectionError();
      }),
    );
    const offline = expect(resolve('https://t.co/def')).rejects.toMatchObject({ code: 'offline' });
    await vi.advanceTimersByTimeAsync(200);
    await offline;
  });
});

describe('postImageUrls (DESIGN.md 9.3)', () => {
  it('lists the avatar and, for a single item, its large image and placeholder', () => {
    const { author, media } = SPACEX;
    const [item] = media;
    expect(postImageUrls(SPACEX)).toEqual([author.avatarUrl, item?.thumbnail.large, item?.thumbnail.small]);
  });

  it('lists the tile image and placeholder of every item of a multi-media post', () => {
    const post = mockPost('1007');
    expect(post.media).toHaveLength(4);
    expect(postImageUrls(post)).toEqual([
      post.author.avatarUrl,
      ...post.media.flatMap(({ thumbnail }) => [thumbnail.medium, thumbnail.small]),
    ]);
  });

  it('skips empty URLs, missing avatars and anything off X’s image servers', () => {
    const [item] = SPACEX.media;
    if (!item) throw new Error('expected media');
    const post: Post = {
      ...SPACEX,
      author: { ...SPACEX.author, avatarUrl: undefined },
      media: [
        { ...item, thumbnail: { small: '', medium: 'https://pbs.twimg.com/a.jpg', large: '' } },
        { ...item, thumbnail: { small: '/demo/media-1.jpg', medium: 'https://evil.example/b.jpg', large: '' } },
        { ...item, thumbnail: { small: 'https://pbs.twimg.com/a.jpg', medium: 'http://pbs.twimg.com/c.jpg', large: '' } },
      ],
    };
    expect(postImageUrls(post)).toEqual(['https://pbs.twimg.com/a.jpg']);
    expect(postImageUrls({ ...post, media: [] })).toEqual([]);
  });

  it('falls back to the medium image for a single item without a large one', () => {
    const [item] = SPACEX.media;
    if (!item) throw new Error('expected media');
    const post: Post = { ...SPACEX, media: [{ ...item, thumbnail: { ...item.thumbnail, large: '' } }] };
    expect(postImageUrls(post)).toEqual([SPACEX.author.avatarUrl, item.thumbnail.medium, item.thumbnail.small]);
  });
});

describe('loadPost (DESIGN.md 9.3, 8.2, 8.11)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('reports loading right after the call, never during it, then the post, prefetching its images', async () => {
    getPost.mockImplementation((id) => answer(500, () => mockPost(id)));
    const r = recorder();
    const stop = loadPost({ id: freshId() }, r);
    expect(r.states).toEqual([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.list()).toEqual(['loading:fetching']);
    expect(prefetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(r.list()).toEqual(['loading:fetching', `success:${SPACEX.id}`]);
    expect(prefetch).toHaveBeenCalledWith(postImageUrls(SPACEX), 'memory-disk');
    expect(vi.getTimerCount()).toBe(0);
    stop();
  });

  it('answers from the cache at once, without a request', async () => {
    const id = freshId();
    await vi.advanceTimersByTimeAsync(0);
    const loaded = fetchPost(id);
    await vi.advanceTimersByTimeAsync(0);
    await loaded;
    getPost.mockClear();
    expect(initialPostQuery({ id, mediaIndex: 1 })).toMatchObject({ status: 'success', mediaIndex: 1 });
    const r = recorder();
    loadPost({ id, mediaIndex: 1 }, r);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.list()).toEqual([`success:${SPACEX.id}/1`]);
    expect(getPost).not.toHaveBeenCalled();
  });

  describe('the sizes of the files (10.3)', () => {
    /** A file server whose answers take that long: each one adds a "+" to the post's text. */
    const server =
      (...answers: number[]): NonNullable<XClient['withFileSizes']> =>
      (post, signal, learned) =>
        new Promise((done) => {
          let sized = post;
          const timers = answers.map((ms, place) =>
            setTimeout(() => {
              sized = { ...sized, text: `${sized.text}+` };
              learned?.(sized);
              if (place === answers.length - 1) done(sized);
            }, ms),
          );
          signal?.addEventListener('abort', () => {
            timers.forEach(clearTimeout);
            done(sized);
          });
        });
    /** How many sizes each reported post had. */
    const shown = ({ states }: ReturnType<typeof recorder>) =>
      states.flatMap((query) => (query.status === 'success' ? [(query.post.text.match(/\+*$/)?.[0] ?? '').length] : []));

    it('come with the post when they are there within 400 ms', async () => {
      withFileSizes.mockImplementation(server(100, 399));
      const r = recorder();
      loadPost({ id: freshId(), mediaIndex: 1 }, r);
      await vi.advanceTimersByTimeAsync(398);
      expect(shown(r)).toEqual([]);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(shown(r)).toEqual([2]);
      expect(r.list().at(-1)).toBe(`success:${SPACEX.id}/1`);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('are filled in one by one when they take longer, and the post doesn’t wait for them', async () => {
      const id = freshId();
      // Longer than "still looking" too: the hints are over once the post is found.
      withFileSizes.mockImplementation(server(80, 1000, 8000));
      const r = recorder();
      loadPost({ id }, r);
      await vi.advanceTimersByTimeAsync(400);
      expect(shown(r)).toEqual([1]);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(r.list()).toEqual(['loading:fetching', ...Array(3).fill(`success:${SPACEX.id}`)]);
      expect(shown(r)).toEqual([1, 2, 3]);
      // The next time they are there from the start, and what is known isn't reported twice.
      withFileSizes.mockImplementation(async (post) => post);
      const again = recorder();
      loadPost({ id }, again);
      await vi.advanceTimersByTimeAsync(0);
      expect(shown(again)).toEqual([3]);
    });

    it('are asked for again when the load before was stopped too early', async () => {
      const id = freshId();
      withFileSizes.mockImplementationOnce(server(50, 8000));
      const r = recorder();
      const stop = loadPost({ id }, r);
      await vi.advanceTimersByTimeAsync(100);
      stop();
      await vi.advanceTimersByTimeAsync(1000);
      expect(r.list()).toEqual(['loading:fetching']);
      expect(vi.getTimerCount()).toBe(0);
      withFileSizes.mockImplementation(server(1000));
      const again = recorder();
      loadPost({ id }, again);
      await vi.advanceTimersByTimeAsync(0);
      // The first size is kept, the other one comes later.
      expect(shown(again)).toEqual([1]);
      await vi.advanceTimersByTimeAsync(1000);
      expect(shown(again)).toEqual([1, 2]);
    });

    it('are never a reason to fail', async () => {
      withFileSizes.mockRejectedValue(new Error('boom'));
      const r = recorder();
      loadPost({ id: freshId() }, r);
      await vi.advanceTimersByTimeAsync(1000);
      expect(r.list()).toEqual(['loading:fetching', `success:${SPACEX.id}`]);
    });
  });

  it('shows "still looking" at 4 s and "slow connection" at 7 s, from the start, across short-link hops', async () => {
    resolveShortLink.mockImplementation(() => answer(3000, () => parseInput(`https://x.com/SpaceX/status/${freshId()}/video/1`)));
    getPost.mockImplementation((id) => answer(6000, () => mockPost(id)));
    const r = recorder();
    loadPost({ shortLink: 'https://t.co/hints' }, r);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.list()).toEqual(['loading:resolving']);
    await vi.advanceTimersByTimeAsync(3000);
    expect(r.list().at(-1)).toBe('loading:fetching');
    await vi.advanceTimersByTimeAsync(999);
    expect(r.list().at(-1)).toBe('loading:fetching');
    await vi.advanceTimersByTimeAsync(1);
    expect(r.list().at(-1)).toBe('loading:fetching:slow');
    await vi.advanceTimersByTimeAsync(3000);
    expect(r.list().at(-1)).toBe('loading:fetching:slow:verySlow');
    await vi.advanceTimersByTimeAsync(2000);
    expect(r.list()).toEqual([
      'loading:resolving',
      'loading:fetching',
      'loading:fetching:slow',
      'loading:fetching:slow:verySlow',
      `success:${SPACEX.id}/1`,
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the skeleton and the timeline running through a silent retry', async () => {
    let calls = 0;
    getPost.mockImplementation((id) => (++calls === 1 ? failAfter(3000, connectionError) : answer(3500, () => mockPost(id))));
    const r = recorder();
    loadPost({ id: freshId() }, r);
    await vi.advanceTimersByTimeAsync(3000 + 1500 + 3500);
    expect(r.list()).toEqual(['loading:fetching', 'loading:fetching:slow', 'loading:fetching:slow:verySlow', `success:${SPACEX.id}`]);
    expect(getPost).toHaveBeenCalledTimes(2);
  });

  it('shows a timeout at 15 s, with no silent retry', async () => {
    getPost.mockImplementation(() => failAfter(15_000, () => new EngineError('network', 'X took too long', { detail: 'timeout' })));
    const r = recorder();
    loadPost({ id: freshId() }, r);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(r.list().at(-1)).toBe('error:network:reconnect');
    expect(getPost).toHaveBeenCalledTimes(1);
  });

  it.each([
    [24_000, 0, 24_000, true],
    [90_000, 2, 90_000, true],
    [90_001, 0, 90_001, false],
    [180_000, 0, 180_000, false],
    [undefined, 0, 30_000, true],
    [0, 0, 1000, true],
    [24_000, 3, 24_000, false],
  ] as const)(
    'waits out a rate limit of %s ms (after %d automatic retries): %d ms, automatic: %s',
    async (retryAfterMs, done, wait, auto) => {
      getPost.mockImplementation(() =>
        Promise.reject(new EngineError('rate_limited', 'X is limiting requests', { status: 429, retryAfterMs })),
      );
      const r = recorder();
      const start = Date.now();
      loadPost({ id: freshId() }, { ...r, rateLimitRetries: done });
      await vi.advanceTimersByTimeAsync(0);
      const shown = r.states.at(-1);
      expect(shown).toMatchObject({ status: 'error', error: { code: 'rate_limited' }, retryAt: start + wait });
      expect(shown?.status === 'error' && shown.autoRetry).toBe(auto ? 'countdown' : undefined);
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(r.retry).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(r.retry.mock.calls).toEqual(auto ? [['countdown']] : []);
    },
  );

  it.each([
    ['offline', () => new EngineError('offline', "You're offline")],
    ['network', () => new EngineError('network', 'X is having trouble', { status: 503 })],
  ])('retries %s errors 500 ms after the connection comes back, once', async (_code, error) => {
    getPost.mockImplementation(() => Promise.reject(error()));
    const r = recorder();
    loadPost({ id: freshId() }, r);
    await vi.advanceTimersByTimeAsync(5000);
    expect(r.states.at(-1)).toMatchObject({ status: 'error', autoRetry: 'reconnect' });
    expect(net.reconnect.size).toBe(1);
    for (const callback of net.reconnect) callback();
    await vi.advanceTimersByTimeAsync(499);
    expect(r.retry).not.toHaveBeenCalled();
    for (const callback of net.reconnect) callback();
    await vi.advanceTimersByTimeAsync(1000);
    expect(r.retry.mock.calls).toEqual([['reconnect']]);
  });

  it.each([
    ['not_found', 'Post not found'],
    ['x_changed', 'Unexpected response from X'],
    ['unknown', 'Something went wrong'],
    ['no_media', 'This post has no video, GIF or photo'],
  ] as const)('leaves %s errors to the user', async (code, message) => {
    getPost.mockImplementation(() => Promise.reject(new EngineError(code, message)));
    const r = recorder();
    loadPost({ id: freshId() }, r);
    await vi.advanceTimersByTimeAsync(200_000);
    expect(r.states.at(-1)).toEqual({ status: 'error', error: expect.objectContaining({ code }) });
    expect(r.retry).not.toHaveBeenCalled();
    expect(net.reconnect.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops cleanly: the request is cancelled, nothing more is reported and nothing is left behind', async () => {
    let signal: AbortSignal | undefined;
    getPost.mockImplementation((_id, options) => {
      signal = options?.signal;
      return new Promise(() => {});
    });
    const r = recorder();
    const stop = loadPost({ id: freshId() }, r);
    await vi.advanceTimersByTimeAsync(5000);
    expect(r.list()).toEqual(['loading:fetching', 'loading:fetching:slow']);
    stop();
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(r.list()).toEqual(['loading:fetching', 'loading:fetching:slow']);

    getPost.mockImplementation(() => Promise.reject(new EngineError('offline', "You're offline")));
    const waiting = recorder();
    const stopWaiting = loadPost({ id: freshId() }, waiting);
    await vi.advanceTimersByTimeAsync(0);
    expect(net.reconnect.size).toBe(1);
    stopWaiting();
    expect(net.reconnect.size).toBe(0);

    const silent = recorder();
    loadPost({ id: freshId() }, silent)();
    await vi.advanceTimersByTimeAsync(0);
    expect(silent.states).toEqual([]);
  });
});

describe('usePost', () => {
  // Called by the harness below, which plays React's part (the hooks rules don't apply to it).
  const hook = usePost;

  /** Runs `usePost` like a component would: a render, its effects, and a re-render after each state change. */
  function mount(initial: PostTarget, enabled = true) {
    let props = { target: initial, enabled };
    let result = hook(props.target, props.enabled);
    const commit = () => {
      for (const effect of hooks.state.pending.splice(0)) effect();
    };
    const render = () => {
      hooks.state.slot = 0;
      hooks.state.effect = 0;
      result = hook(props.target, props.enabled);
      commit();
    };
    commit();
    const flush = () => {
      for (let i = 0; hooks.state.dirty && i < 20; i++) {
        hooks.state.dirty = false;
        render();
      }
    };
    hooks.state.onChange = () => queueMicrotask(flush);
    return {
      get current() {
        flush();
        return result;
      },
      rerender(target: PostTarget, nextEnabled = enabled) {
        props = { target, enabled: nextEnabled };
        render();
        flush();
      },
      unmount() {
        for (const effect of hooks.state.effects) effect?.cleanup?.();
      },
    };
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('starts loading, with both hints off, then shows the post', async () => {
    getPost.mockImplementation((id) => answer(900, () => mockPost(id)));
    const view = mount({ id: freshId() });
    expect(summary(view.current)).toBe('loading:fetching');
    expect(view.current).toMatchObject({ slow: false, verySlow: false });
    await vi.advanceTimersByTimeAsync(900);
    expect(summary(view.current)).toBe(`success:${SPACEX.id}`);
    view.unmount();
  });

  it('shows a cached post in the first render (9.1 rule 1)', async () => {
    const id = freshId();
    const loaded = fetchPost(id);
    await vi.advanceTimersByTimeAsync(0);
    await loaded;
    const view = mount({ id, mediaIndex: 2 });
    expect(summary(view.current)).toBe(`success:${SPACEX.id}/2`);
    view.unmount();
  });

  it('exposes verySlow at 7 s', async () => {
    getPost.mockImplementation(() => new Promise(() => {}));
    const view = mount({ shortLink: 'https://t.co/slow' });
    resolveShortLink.mockImplementation(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(6999);
    expect(view.current).toMatchObject({ status: 'loading', phase: 'resolving', slow: true, verySlow: false });
    await vi.advanceTimersByTimeAsync(1);
    expect(view.current).toMatchObject({ status: 'loading', slow: true, verySlow: true });
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts over on retry(), from a fresh timeline with the skeleton', async () => {
    getPost.mockImplementation(() => failAfter(100, () => new EngineError('x_changed', 'Unexpected response from X')));
    const view = mount({ id: freshId() });
    await vi.advanceTimersByTimeAsync(100);
    expect(summary(view.current)).toBe('error:x_changed');
    getPost.mockImplementation((id) => answer(100, () => mockPost(id)));
    view.current.retry();
    expect(summary(view.current)).toBe('loading:fetching');
    await vi.advanceTimersByTimeAsync(100);
    expect(summary(view.current)).toBe(`success:${SPACEX.id}`);
    expect(getPost).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it('retries a short rate limit by itself 3 times in a row, then leaves it to the user', async () => {
    getPost.mockImplementation(() =>
      Promise.reject(new EngineError('rate_limited', 'X is limiting requests', { status: 429, retryAfterMs: 5000 })),
    );
    const view = mount({ id: freshId() });
    await vi.advanceTimersByTimeAsync(0);
    for (let i = 0; i < 3; i++) {
      expect(view.current).toMatchObject({ status: 'error', autoRetry: 'countdown' });
      await vi.advanceTimersByTimeAsync(5000);
    }
    expect(getPost).toHaveBeenCalledTimes(4);
    expect(view.current).toMatchObject({ status: 'error', error: { code: 'rate_limited' } });
    expect(view.current.status === 'error' && view.current.autoRetry).toBeUndefined();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(getPost).toHaveBeenCalledTimes(4);

    // Retry now starts a new run of automatic retries.
    view.current.retry();
    await vi.advanceTimersByTimeAsync(0);
    expect(view.current).toMatchObject({ status: 'error', autoRetry: 'countdown' });
    view.unmount();
  });

  it('switches to a new target at once and cancels the old load', async () => {
    const signals: (AbortSignal | undefined)[] = [];
    getPost.mockImplementation((id, options) => {
      signals.push(options?.signal);
      return answer(1000, () => mockPost(id));
    });
    const view = mount({ id: freshId() });
    await vi.advanceTimersByTimeAsync(500);
    view.rerender({ shortLink: 'https://t.co/next' });
    resolveShortLink.mockImplementation(() => new Promise(() => {}));
    expect(summary(view.current)).toBe('loading:resolving');
    expect(signals[0]?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(view.current).toMatchObject({ status: 'loading', phase: 'resolving', slow: true });
    view.unmount();
  });

  it('holds off while not enabled', async () => {
    const id = freshId();
    const view = mount({ id }, false);
    await vi.advanceTimersByTimeAsync(5000);
    expect(getPost).not.toHaveBeenCalled();
    expect(view.current).toMatchObject({ status: 'loading', slow: false });
    view.rerender({ id }, true);
    await vi.advanceTimersByTimeAsync(0);
    expect(getPost).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});
