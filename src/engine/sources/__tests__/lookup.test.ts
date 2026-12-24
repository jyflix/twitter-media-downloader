import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { failureOf } from '@/engine/__tests__/network';
import { EngineError, type EngineErrorOptions } from '@/engine/errors';
import { createLookup, HEDGE_MS, mostTelling, REST_MS } from '@/engine/sources/lookup';
import type { Found, PostSource } from '@/engine/sources/source';
import type { Post } from '@/engine/types';

const post = (text: string, ...media: string[]) =>
  ({ id: '1', text, media: (media.length > 0 ? media : ['1:video:1']).map((key) => ({ key })) }) as unknown as Post;
/** What X's page shows of a long post: the start of the text. */
const cut = (...media: string[]): Post => ({
  ...post('the start…'),
  media: media.map((key) => ({ key })) as Post['media'],
  provisional: true,
});
const network = new EngineError('network', "Couldn't reach X");
const unavailable = (unavailableReason: EngineErrorOptions['unavailableReason']) =>
  new EngineError('unavailable', 'X is not showing this post', { unavailableReason });
const noMedia = (noMediaKind: EngineErrorOptions['noMediaKind']) => new EngineError('no_media', 'Nothing here', { noMediaKind });

/** What a source does when asked: answers or fails after a while, or never answers. */
type Behaviour = { after?: number; found?: Found; fails?: unknown } | 'silent';

/** A source that does what it's told, and stops like a real one when it's aborted. X's own page is 'embed'. */
function source(name: PostSource['name'], ...behaviours: Behaviour[]) {
  const signals: AbortSignal[] = [];
  const load = vi.fn<PostSource['load']>(
    (_id, signal) =>
      new Promise((resolve, reject) => {
        signals.push(signal);
        signal.addEventListener('abort', () => reject(new EngineError('cancelled', 'Cancelled')));
        const behaviour = behaviours.length > 1 ? behaviours.shift() : behaviours[0];
        if (!behaviour || behaviour === 'silent') return;
        const { after = 0, found = { post: post(name) }, fails } = behaviour;
        setTimeout(() => (fails === undefined ? resolve(found) : reject(fails)), after);
      }),
  );
  return { name, isX: name === 'embed', load, signals } satisfies PostSource & { signals: AbortSignal[] };
}

const asked = (...sources: ReturnType<typeof source>[]) => sources.map(({ load }) => load.mock.calls.length);

/** Settles `promise` under fake timers. */
async function settled<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => {});
  await vi.runAllTimersAsync();
  return promise;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  // Nothing may keep running after a lookup.
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});

describe('createLookup: which source answers', () => {
  it('asks only the first source while it works', async () => {
    const [first, second] = [source('fxtwitter', { after: 1000 }), source('embed', {})];
    await expect(settled(createLookup([first, second])('1'))).resolves.toMatchObject({ text: 'fxtwitter' });
    expect(first.load).toHaveBeenCalledWith('1', expect.anything());
    expect(asked(first, second)).toEqual([1, 0]);
  });

  it.each([
    network,
    new EngineError('rate_limited'),
    new EngineError('x_changed'),
    new EngineError('not_found'),
    unavailable('other'),
    noMedia('text_only'),
    noMedia('link_card'),
    new TypeError('a bug'),
  ])('asks the next one at once after %s', async (fails) => {
    const [first, second, third] = [source('fxtwitter', { fails }), source('embed', { after: 500 }), source('vxtwitter', {})];
    const started = Date.now();
    await expect(settled(createLookup([first, second, third])('1'))).resolves.toMatchObject({ text: 'embed' });
    expect(Date.now() - started).toBeLessThan(HEDGE_MS);
    expect(asked(first, second, third)).toEqual([1, 1, 0]);
  });

  it.each([
    unavailable('suspended'),
    unavailable('protected'),
    unavailable('age_restricted'),
    unavailable('sensitive'),
    unavailable('withheld'),
    unavailable('violated_rules'),
    unavailable('deleted'),
    unavailable('media_removed'),
    noMedia('broadcast'),
    noMedia('space'),
    noMedia('stream_only'),
  ])('never looks for a way around %o', async (fails) => {
    const [first, second] = [source('fxtwitter', { fails }), source('embed', {})];
    expect(await failureOf(settled(createLookup([first, second])('1')))).toBe(fails);
    expect(asked(first, second)).toEqual([1, 0]);
  });

  it('takes X’s own word that a post can’t be seen, with or without a reason', async () => {
    const hidden = unavailable('other');
    const sources = [source('fxtwitter', { fails: hidden }), source('embed', { fails: hidden }), source('vxtwitter', {})];
    const failure = await failureOf(settled(createLookup(sources)('1')));
    expect(failure).toBe(hidden);
    expect(asked(...sources)).toEqual([1, 1, 0]);
  });

  it('asks the next one as well when a source is slow, and takes whichever answers first', async () => {
    const [slow, quick] = [source('fxtwitter', { after: HEDGE_MS + 1000 }), source('embed', { after: 400 })];
    const lookup = createLookup([slow, quick])('1');
    await vi.advanceTimersByTimeAsync(HEDGE_MS - 1);
    expect(asked(slow, quick)).toEqual([1, 0]);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked(slow, quick)).toEqual([1, 1]);
    await vi.advanceTimersByTimeAsync(400);
    await expect(lookup).resolves.toMatchObject({ text: 'embed' });
    // The one that lost is told to stop.
    expect(slow.signals[0]?.aborted).toBe(true);
    await vi.runAllTimersAsync();

    const [late, later] = [source('fxtwitter', { after: HEDGE_MS + 100 }), source('embed', { after: 400 })];
    await expect(settled(createLookup([late, later])('1'))).resolves.toMatchObject({ text: 'fxtwitter' });
    expect(later.signals[0]?.aborted).toBe(true);
  });

  it('gets there with one working source, whatever the others do', async () => {
    for (const broken of ['silent', { fails: network }, { after: 2000, fails: network }] as Behaviour[]) {
      const [first, second, third] = [source('fxtwitter', broken), source('embed', broken), source('vxtwitter', { after: 300 })];
      const started = Date.now();
      await expect(settled(createLookup([first, second, third])('1'))).resolves.toMatchObject({ text: 'vxtwitter' });
      expect(Date.now() - started).toBeLessThanOrEqual(2 * HEDGE_MS + 300);
    }
  });
});

describe('createLookup: answers with something missing', () => {
  const partial = (text: string): Found => ({ post: post(text), partial: true });

  it('looks for a full answer, and settles for what X’s page has shown', async () => {
    const [first, second] = [source('fxtwitter', { found: partial('some of it') }), source('embed', { after: 100 })];
    await expect(settled(createLookup([first, second])('1'))).resolves.toMatchObject({ text: 'embed' });

    const nobody = [
      source('fxtwitter', { fails: network }),
      source('embed', { found: partial('some of it') }),
      source('vxtwitter', { fails: network }),
    ];
    await expect(settled(createLookup(nobody)('1'))).resolves.toMatchObject({ text: 'some of it' });
    const both = [source('embed', { found: partial('X’s') }), source('vxtwitter', { found: partial('sensitive') })];
    await expect(settled(createLookup(both)('1'))).resolves.toMatchObject({ text: 'X’s' });
    await expect(settled(createLookup(both.reverse())('1'))).resolves.toMatchObject({ text: 'X’s' });
  });

  it('asks on when X’s page has only the start of a long text, and still shows that when nobody has the rest', async () => {
    const page = () => source('embed', { found: { post: cut(), partial: true } });
    const sources = [source('fxtwitter', { fails: network }), page(), source('vxtwitter', { after: 300 })];
    await expect(settled(createLookup(sources)('1'))).resolves.toMatchObject({ text: 'vxtwitter' });
    // Another service may have trouble with a post that X shows.
    const nobody = [source('fxtwitter', { fails: unavailable('other') }), page(), source('vxtwitter', { fails: network })];
    await expect(settled(createLookup(nobody)('1'))).resolves.toMatchObject({ text: 'the start…' });
  });

  it('still takes a reason only the post can have', async () => {
    const removed = unavailable('media_removed');
    const sources = [source('fxtwitter', { found: partial('some of it') }), source('embed', { fails: removed }), source('vxtwitter', {})];
    expect(await failureOf(settled(createLookup(sources)('1')))).toBe(removed);
    expect(asked(...sources)).toEqual([1, 1, 0]);
  });
});

describe('createLookup: a sensitive post, which X may hide from people who aren’t signed in', () => {
  const sensitive: Found = { post: { ...post('vxtwitter'), sensitive: true }, partial: true };
  const hidden = unavailable(undefined);

  it('waits for X’s own word, however slow its page is', async () => {
    const says = (page: Behaviour) => [
      source('fxtwitter', { fails: hidden }),
      source('embed', { after: 9_000, ...(page as object) }),
      source('vxtwitter', { found: sensitive }),
    ];
    expect(await failureOf(settled(createLookup(says({ fails: hidden }))('1')))).toBe(hidden);
    await expect(settled(createLookup(says({}))('1'))).resolves.toMatchObject({ text: 'embed' });
  });

  it('isn’t shown when X’s page can’t be asked and another source says X doesn’t show it', async () => {
    for (const page of [[], [source('embed', { fails: network })]]) {
      const sources = [source('fxtwitter', { fails: hidden }), ...page, source('vxtwitter', { found: sensitive })];
      expect(await failureOf(settled(createLookup(sources)('1')))).toMatchObject({ code: 'unavailable', unsure: true });
    }
  });

  it('waits for X’s word also right after its page was slow', async () => {
    const lookup = createLookup([
      source('fxtwitter', { fails: network }),
      source('embed', { after: 4_000, fails: network }, { after: 500, fails: hidden }),
      source('vxtwitter', { after: 1_500 }, { found: sensitive }),
    ]);
    await expect(settled(lookup('1'))).resolves.toMatchObject({ text: 'vxtwitter' });
    expect(await failureOf(settled(lookup('2')))).toBe(hidden);
  });

  it('has the media X’s page shows, and only those, with the whole text of the answer that waited', async () => {
    const waiting: Found = { post: { ...post('all of it', 'own', 'quoted'), sensitive: true }, partial: true };
    for (const shown of [['quoted'], []]) {
      const [fx, page] = [
        source('fxtwitter', { found: waiting }),
        source('embed', { after: 100, found: { post: cut(...shown), partial: shown.length === 0 } }),
      ];
      const whole = { text: 'all of it', media: shown.map((key) => ({ key })), provisional: undefined };
      await expect(settled(createLookup([fx, page])('1'))).resolves.toMatchObject(whole);
      // X's page has the start of the text and no media: whoever has the rest is asked, whether or not X was first.
      if (shown.length === 0) await expect(settled(createLookup([page, fx])('1'))).resolves.toMatchObject(whole);
    }
  });

  it('isn’t shown when X’s page has no such post, or nothing in it', async () => {
    for (const fails of [new EngineError('not_found'), noMedia('text_only')]) {
      const sources = [source('fxtwitter', { found: sensitive }), source('embed', { fails }), source('vxtwitter', { fails: network })];
      expect(await failureOf(settled(createLookup(sources)('1')))).toBe(fails);
    }
  });

  it('doesn’t give way to an answer without the media', async () => {
    const words: Found = { post: { ...post('only words'), media: [] } };
    for (const page of [{ after: 5_000 }, { fails: network }] as Behaviour[]) {
      const sources = [source('fxtwitter', { found: sensitive }), source('embed', page), source('vxtwitter', { found: words })];
      const { media } = await settled(createLookup(sources)('1'));
      expect(media).toHaveLength(1);
    }
  });

  it('is shown when nobody says X hides it', async () => {
    const sources = [
      source('fxtwitter', { fails: network }),
      source('embed', { fails: network }),
      source('vxtwitter', { found: sensitive }),
    ];
    await expect(settled(createLookup(sources)('1'))).resolves.toMatchObject({ text: 'vxtwitter' });
  });
});

describe('createLookup: when nobody has the post', () => {
  it('reports the failure that says most, after asking everyone once', async () => {
    const gone = new EngineError('not_found', 'Post not found');
    const sources = [
      source('fxtwitter', { fails: network }),
      source('embed', { fails: gone }),
      source('vxtwitter', { fails: new EngineError('x_changed') }),
    ];
    expect(await failureOf(settled(createLookup(sources)('1')))).toBe(gone);
    expect(asked(...sources)).toEqual([1, 1, 1]);
  });

  it.each([
    [[unavailable('other'), noMedia('text_only')], noMedia('text_only')],
    [[unavailable('other'), new EngineError('not_found')], new EngineError('not_found')],
    [[new EngineError('x_changed'), unavailable('other'), network], unavailable('other')],
    [[network, new EngineError('rate_limited')], new EngineError('rate_limited')],
    // A source can be out of order while the connection is what stops the others.
    [[new EngineError('x_changed'), network], network],
    [[new EngineError('unknown')], new EngineError('unknown')],
  ])('%#', (failures, expected) => {
    expect(mostTelling(failures.map((error) => ({ error, fromX: false })))).toMatchObject({
      code: expected.code,
      unavailableReason: expected.unavailableReason,
      noMediaKind: expected.noMediaKind,
    });
  });

  it('is unsure that a post is gone until X itself has said so', async () => {
    const gone = new EngineError('not_found', 'Post not found', { status: 404, detail: 'HTTP 404' });
    const failure = async (first: EngineError, page: EngineError) => {
      const sources = [source('fxtwitter', { fails: first }), source('embed', { fails: page }), source('vxtwitter', { fails: network })];
      return failureOf(settled(createLookup(sources)('1')));
    };
    expect(await failure(gone, network)).toMatchObject({ code: 'not_found', status: 404, detail: 'HTTP 404', unsure: true });
    expect(await failure(unavailable('other'), network)).toMatchObject({ code: 'unavailable', unsure: true });
    expect((await failure(gone, gone)).unsure).toBeUndefined();
    expect((await failure(network, gone)).unsure).toBeUndefined();
    expect((await failure(network, network)).unsure).toBeUndefined();
  });

  it('has an answer even without sources', async () => {
    expect((await failureOf(settled(createLookup([])('1')))).code).toBe('unknown');
  });
});

describe('createLookup: cancelling', () => {
  it('stops every source at once, and asks no more', async () => {
    const [first, second, third] = [source('fxtwitter', 'silent'), source('embed', 'silent'), source('vxtwitter', {})];
    const controller = new AbortController();
    const lookup = createLookup([first, second, third])('1', controller.signal);
    await vi.advanceTimersByTimeAsync(HEDGE_MS);
    controller.abort();
    expect((await failureOf(lookup)).code).toBe('cancelled');
    expect([first.signals[0]?.aborted, second.signals[0]?.aborted]).toEqual([true, true]);
    await vi.runAllTimersAsync();
    expect(asked(first, second, third)).toEqual([1, 1, 0]);
  });

  it('asks nobody when it was cancelled before it began', async () => {
    const first = source('fxtwitter', {});
    const controller = new AbortController();
    controller.abort();
    expect((await failureOf(createLookup([first])('1', controller.signal))).code).toBe('cancelled');
    expect(first.load).not.toHaveBeenCalled();
  });

  it('does not count against a source', async () => {
    const [first, second] = [source('fxtwitter', 'silent', {}), source('embed', {})];
    const lookup = createLookup([first, second]);
    const controller = new AbortController();
    const cancelled = lookup('1', controller.signal);
    controller.abort();
    await failureOf(cancelled);
    await expect(settled(lookup('1'))).resolves.toMatchObject({ text: 'fxtwitter' });
  });
});

describe('createLookup: a source that keeps people waiting', () => {
  /** Looks up posts one after another and says who answered. */
  async function answers(lookup: ReturnType<typeof createLookup>, times: number): Promise<string[]> {
    const names: string[] = [];
    for (let i = 0; i < times; i++) names.push((await settled(lookup('1'))).text);
    return names;
  }
  /** Fails after the next source was asked as well. */
  const slowly: Behaviour = { after: HEDGE_MS + 100, fails: network };

  it('is asked last for a while, then gets another chance', async () => {
    for (const behaviour of ['silent', slowly] as Behaviour[]) {
      const [first, second] = [source('fxtwitter', behaviour, {}), source('embed', { after: 200 })];
      const lookup = createLookup([first, second]);
      await expect(answers(lookup, 1)).resolves.toEqual(['embed']);
      // It slows down only one lookup.
      const started = Date.now();
      await expect(answers(lookup, 1)).resolves.toEqual(['embed']);
      expect(Date.now() - started).toBe(200);
      expect(asked(first, second)).toEqual([1, 2]);
      await vi.advanceTimersByTimeAsync(REST_MS);
      await expect(answers(lookup, 1)).resolves.toEqual(['fxtwitter']);
    }
  });

  it('stays first when it fails quickly, which costs nothing and may be about that one post', async () => {
    for (const fails of [network, new EngineError('x_changed'), new EngineError('not_found'), unavailable('other')]) {
      const [first, second] = [source('fxtwitter', { after: 300, fails }, {}), source('embed', {})];
      await expect(answers(createLookup([first, second]), 2)).resolves.toEqual(['embed', 'fxtwitter']);
    }
  });

  it('stays first when it was slow but nobody was faster: then the connection is', async () => {
    const [first, second] = [source('fxtwitter', { after: HEDGE_MS + 1000 }, {}), source('embed', { after: 5000 })];
    await expect(answers(createLookup([first, second]), 2)).resolves.toEqual(['fxtwitter', 'fxtwitter']);
    expect(asked(first, second)).toEqual([2, 1]);
  });

  it('is still asked when the others fail, and is first again once it works', async () => {
    const [first, second] = [source('fxtwitter', slowly, {}), source('embed', { after: 200 }, { fails: network })];
    const lookup = createLookup([first, second]);
    await expect(answers(lookup, 3)).resolves.toEqual(['embed', 'fxtwitter', 'fxtwitter']);
    expect(asked(first, second)).toEqual([3, 2]);
  });

  it('rests as long as its rate limit says, however quickly it said so', async () => {
    const limited = new EngineError('rate_limited', 'Slow down', { retryAfterMs: 2 * REST_MS });
    const [first, second] = [source('fxtwitter', { fails: limited }, {}), source('embed', {})];
    const lookup = createLookup([first, second]);
    await answers(lookup, 1);
    await vi.advanceTimersByTimeAsync(REST_MS + 1000);
    await expect(answers(lookup, 1)).resolves.toEqual(['embed']);
    await vi.advanceTimersByTimeAsync(REST_MS);
    await expect(answers(lookup, 1)).resolves.toEqual(['fxtwitter']);
  });

  it('keeps the usual order when all of them are slow', async () => {
    const [first, second] = [source('fxtwitter', slowly, {}), source('embed', slowly, {})];
    const lookup = createLookup([first, second]);
    await failureOf(settled(lookup('1')));
    await expect(answers(lookup, 1)).resolves.toEqual(['fxtwitter']);
  });
});
