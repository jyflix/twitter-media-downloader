/**
 * The lookup in every situation: what the post is, times how each source is doing and what it knows, times who is asked
 * first. What has to come out follows from the rules (docs/ARCHITECTURE.md, "The engine", `sources/lookup.ts`), not from
 * the code.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EngineError } from '@/engine/errors';
import { createLookup } from '@/engine/sources/lookup';
import type { Found, PostSource } from '@/engine/sources/source';
import type { Post } from '@/engine/types';

const gone = new EngineError('not_found');
const hidden = new EngineError('unavailable', 'X is not showing this post', { unavailableReason: 'other' });
const suspended = new EngineError('unavailable', 'X is not showing this post', { unavailableReason: 'suspended' });

/** A post, and what X's page shows of it to someone who isn't signed in: which of its media, or why it doesn't. */
interface Subject {
  is: string;
  media: string[];
  page: string[] | EngineError;
  sensitive?: boolean;
  /** X's page cuts the text. */
  long?: boolean;
  /** Nobody has it, for this reason. */
  lost?: EngineError;
}

const SHORT: Subject[] = [
  { is: 'a video', media: ['a'], page: ['a'] },
  { is: 'only words', media: [], page: [] },
  { is: 'sensitive', media: ['a'], page: ['a'], sensitive: true },
  { is: 'sensitive, and X shows one of its videos', media: ['a', 'b'], page: ['b'], sensitive: true },
  { is: 'sensitive, and X shows it without its media', media: ['a'], page: [], sensitive: true },
];
const SUBJECTS: Subject[] = [
  ...SHORT,
  ...SHORT.map((subject) => ({ ...subject, is: `${subject.is}, with a long text`, long: true })),
  { is: 'sensitive, and X hides it', media: ['a'], page: hidden, sensitive: true },
  { is: 'sensitive, and X’s page has no such post', media: ['a'], page: gone, sensitive: true },
  { is: 'deleted', media: ['a'], page: gone, lost: gone },
  { is: 'by a suspended author', media: ['a'], page: suspended, lost: suspended },
];

/** How a source is doing, and what it knows. A service can be wrong: miss the media, or say that X doesn't show the post. */
interface State {
  is: string;
  after: number;
  fails?: EngineError;
  knows?: 'the post' | 'no media' | 'unavailable';
}
const DOWN: State[] = [
  { is: 'blocked', after: 100, fails: new EngineError('rate_limited') },
  { is: 'silent', after: 15_000, fails: new EngineError('network') },
];
const PAGE: State[] = [{ is: 'fast', after: 200 }, { is: 'slow', after: 4_500 }, ...DOWN];
const SERVICE: State[] = [
  ...(['the post', 'no media', 'unavailable'] as const).flatMap((knows) => [
    { is: `fast (${knows})`, after: 300, knows },
    { is: `slow (${knows})`, after: 5_000, knows },
  ]),
  ...DOWN,
];

/** Every order the rests can cause: resting sources come last, otherwise in the usual order. */
const ORDERS = [
  ['fxtwitter', 'embed', 'vxtwitter'],
  ['embed', 'vxtwitter', 'fxtwitter'],
  ['fxtwitter', 'vxtwitter', 'embed'],
  ['embed', 'fxtwitter', 'vxtwitter'],
  ['vxtwitter', 'fxtwitter', 'embed'],
] as const;

type Name = PostSource['name'];
const WHOLE = 'the whole text';

/** An answer as the real sources give it. */
function answerOf(name: Name, { media, page, sensitive = false, long = false, lost }: Subject, { fails, knows }: State): Found {
  if (fails) throw fails;
  if (lost) throw lost;
  const isX = name === 'embed';
  if (isX && page instanceof EngineError) throw page;
  if (knows === 'unavailable') throw hidden;
  const seen = isX ? (page as string[]) : knows === 'no media' ? [] : media;
  const isCut = isX && long;
  const post = {
    text: isCut ? 'the start…' : WHOLE,
    // VxTwitter has one quality of each video.
    media: seen.map((key) => ({ key, qualities: name === 'vxtwitter' ? 1 : 4 })),
    provisional: isCut || name === 'vxtwitter' || undefined,
  };
  // Without media, a service doesn't call a post sensitive.
  const waits = isX ? isCut && seen.length === 0 : sensitive && seen.length > 0;
  return { post: post as unknown as Post, partial: waits };
}

interface Outcome {
  /** What came out: the media and the text, or nothing. */
  shown?: { media: { key: string; qualities: number }[]; text: string };
  /** The answers that had come in by then. */
  posts: Partial<Record<Name, Outcome['shown']>>;
  /** X's page had said by then that it doesn't show the post. */
  refused: boolean;
  took: number;
}

/** The rule an outcome breaks, if any. */
function broken(subject: Subject, states: Record<Name, State>, { shown, posts, refused, took }: Outcome): string | undefined {
  const { media, page, sensitive, long, lost } = subject;
  const services = [states.fxtwitter, states.vxtwitter];
  const pageWorks = !states.embed.fails;
  if (took > 21_000) return 'takes longer than three silent sources, asked 3 seconds apart';
  if (lost) return shown && 'shows a post that is gone';
  if (shown && refused) return 'shows a post after X’s page said no';

  // Which media may be shown, if the post may. X's page decides about a sensitive one. When it can't be asked, a single
  // service that says X doesn't show the post is enough.
  let rightful: string[] | undefined = media;
  if (sensitive && pageWorks) rightful = page instanceof EngineError ? undefined : page;
  else if (sensitive && services.some(({ knows }) => knows === 'unavailable')) rightful = undefined;

  const hasText = services.some(({ knows }) => knows === 'the post' || knows === 'no media');
  if (!shown) return rightful && (hasText || pageWorks) ? 'fails, although a source has the post' : undefined;

  // The words alone are fine from a service that sees no media, as long as nobody else has seen any.
  const nobodySawMedia = Object.values(posts).every((post) => post?.media.length === 0);
  if (shown.media.map(({ key }) => key).join() !== rightful?.join() && !(shown.media.length === 0 && nobodySawMedia)) {
    return rightful ? 'shows other media than it should' : 'shows a post that X hides';
  }
  if (shown.media.some(({ qualities }) => qualities === 1) && (posts.fxtwitter?.media.length || posts.embed?.media.length)) {
    return 'has one quality, although all of them had come in';
  }
  // The start of the text is enough with media. For words alone it's worth waiting for whoever has the rest.
  const couldBeWhole = posts.fxtwitter || posts.vxtwitter || (hasText && shown.media.length === 0);
  return long && couldBeWhole && shown.text !== WHOLE ? 'cuts the text' : undefined;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

it.each(SUBJECTS)('is right about a post that is $is', async (subject) => {
  const problems: string[] = [];
  for (const order of ORDERS)
    for (const fxtwitter of SERVICE)
      for (const embed of PAGE)
        for (const vxtwitter of SERVICE) {
          const states: Record<Name, State> = { fxtwitter, embed, vxtwitter };
          const posts: Outcome['posts'] = {};
          let refused = false;
          const source = (name: Name): PostSource => ({
            name,
            isX: name === 'embed',
            load: (_id, signal) =>
              new Promise((resolve, reject) => {
                const answer = () => {
                  try {
                    const found = answerOf(name, subject, states[name]);
                    posts[name] = found.post as unknown as Outcome['shown'];
                    resolve(found);
                  } catch (error) {
                    refused ||= name === 'embed' && error === hidden;
                    reject(error);
                  }
                };
                const timer = setTimeout(answer, states[name].after);
                signal.addEventListener('abort', () => clearTimeout(timer));
              }),
          });
          const began = Date.now();
          let outcome: Outcome | undefined;
          const end = (shown?: Outcome['shown']) => {
            outcome = { shown, posts: { ...posts }, refused, took: Date.now() - began };
          };
          createLookup(order.map(source))('1').then(
            (post) => end(post as unknown as Outcome['shown']),
            () => end(),
          );
          await vi.runAllTimersAsync();
          const problem = outcome ? broken(subject, states, outcome) : 'never ends';
          if (problem) problems.push(`${problem}: ${order.map((name) => `${name} ${states[name].is}`).join(', ')}`);
        }
  expect(problems).toEqual([]);
});
