/** The lookup in every situation: what the post is, times how each of the three sources is doing, times who is asked first. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EngineError } from '@/engine/errors';
import { createLookup } from '@/engine/sources/lookup';
import type { Found, PostSource } from '@/engine/sources/source';
import type { Post } from '@/engine/types';

/** What someone who isn't signed in would find on X. `media hidden`: X shows the post, but not that it has media. */
interface Truth {
  is: 'visible' | 'media hidden' | 'hidden' | 'gone' | 'suspended';
  long: boolean;
  media: boolean;
  sensitive: boolean;
}
/** How a source is doing: how long it takes to answer, or to fail. */
interface Condition {
  is: string;
  after: number;
  fails?: EngineError;
}
type Name = PostSource['name'];
type Answer = { from: Name; post?: Post; error?: EngineError };

const gone = new EngineError('not_found');
const hidden = new EngineError('unavailable', 'X is not showing this post', { unavailableReason: 'other' });
const suspended = new EngineError('unavailable', 'X is not showing this post', { unavailableReason: 'suspended' });

const CONDITIONS: Condition[] = [
  { is: 'fast', after: 200 },
  { is: 'slow', after: 4_500 },
  { is: 'slower', after: 9_000 },
  { is: 'blocked', after: 100, fails: new EngineError('rate_limited') },
  { is: 'changed', after: 300, fails: new EngineError('x_changed') },
  { is: 'offline', after: 2_000, fails: new EngineError('network') },
  { is: 'silent', after: 15_000, fails: new EngineError('network') },
];

const both = [true, false];
const TRUTHS: Truth[] = [
  ...both.flatMap((long) => [
    { is: 'visible' as const, long, media: true, sensitive: true },
    { is: 'visible' as const, long, media: true, sensitive: false },
    { is: 'visible' as const, long, media: false, sensitive: false },
    { is: 'media hidden' as const, long, media: true, sensitive: true },
  ]),
  { is: 'hidden', long: false, media: true, sensitive: true },
  { is: 'gone', long: false, media: true, sensitive: false },
  { is: 'suspended', long: false, media: true, sensitive: false },
];

/** What a source that works says about the post. `knowsHidden`: it has posts X hides, through accounts of its own. */
function says(name: Name, truth: Truth, knowsHidden: boolean): Found {
  if (truth.is === 'gone') throw gone;
  // VxTwitter doesn't know the reason.
  if (truth.is === 'suspended') throw name === 'vxtwitter' ? hidden : suspended;
  const isX = name === 'embed';
  if (truth.is === 'hidden' && (isX || !knowsHidden)) throw hidden;
  const seesMedia = truth.media && !(isX && truth.is === 'media hidden');
  const post = {
    text: isX && truth.long ? 'the start…' : 'the whole text',
    media: seesMedia ? [{}] : [],
    sensitive: truth.sensitive,
    provisional: name === 'vxtwitter' || (isX && truth.long) || undefined,
  } as unknown as Post;
  return { post, partial: isX ? truth.long && !seesMedia : truth.sensitive && seesMedia };
}

/** What's wrong with the way a lookup ended, given the answers that had come in by then. */
function wrong(truth: Truth, answers: Answer[], working: number, took: number, post?: Post): string | undefined {
  const fromX = answers.find(({ from }) => from === 'embed');
  if (took > 21_000) return 'it took longer than three silent sources, asked 3 seconds apart';
  if (truth.is === 'gone' || truth.is === 'suspended') return post && 'it shows a post that is gone';
  if (truth.is === 'hidden') {
    return post && answers.some(({ error }) => error === hidden) ? 'it shows a post although a source says X hides it' : undefined;
  }
  if (!post) return working > 0 ? 'it fails although a source works' : undefined;
  if (truth.is === 'media hidden') {
    return fromX?.post && post.media.length > 0 ? 'it shows media that X’s page doesn’t show' : undefined;
  }
  if (truth.media && post.media.length === 0) return 'it shows a post without its media';
  return post.provisional && answers.some((answer) => answer.post && !answer.post.provisional)
    ? 'it shows a cut text or a single quality, although it had the whole post'
    : undefined;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it.each(TRUTHS)('is right about a post that is $is (long: $long, media: $media, sensitive: $sensitive)', async (truth) => {
  const problems: string[] = [];
  let situations = 0;
  for (const fx of CONDITIONS)
    for (const x of CONDITIONS)
      for (const vx of CONDITIONS)
        for (const fxKnows of truth.is === 'hidden' ? both : [true])
          for (const vxKnows of truth.is === 'hidden' ? both : [true])
            for (const fxRests of both) {
              const answers: Answer[] = [];
              const source = (name: Name, condition: Condition, knowsHidden = false): PostSource => ({
                name,
                isX: name === 'embed',
                load: (_id, signal) =>
                  new Promise((resolve, reject) => {
                    const timer = setTimeout(() => {
                      try {
                        if (condition.fails) throw condition.fails;
                        const found = says(name, truth, knowsHidden);
                        answers.push({ from: name, post: found.post });
                        resolve(found);
                      } catch (error) {
                        answers.push({ from: name, error: error as EngineError });
                        reject(error);
                      }
                    }, condition.after);
                    signal.addEventListener('abort', () => clearTimeout(timer));
                  }),
              });
              const [first, ...others] = [source('fxtwitter', fx, fxKnows), source('embed', x), source('vxtwitter', vx, vxKnows)];
              const began = Date.now();
              const lookup = createLookup(fxRests ? [...others, first] : [first, ...others])('1');
              const result = lookup.then(
                (post) => post,
                () => undefined,
              );
              await vi.runAllTimersAsync();
              const working = [fx, x, vx].filter(({ fails }) => !fails).length;
              const problem = wrong(truth, answers, working, Date.now() - began, await result);
              situations++;
              if (problem) {
                const order = fxRests ? 'FxTwitter asked last' : 'usual order';
                problems.push(`${problem}: FxTwitter ${fx.is}, X’s page ${x.is}, VxTwitter ${vx.is}, ${order}`);
              }
            }
  expect(problems).toEqual([]);
  expect(situations).toBeGreaterThanOrEqual(2 * CONDITIONS.length ** 3);
});
