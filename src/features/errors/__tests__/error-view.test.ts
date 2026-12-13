/**
 * errorView() against the tables of docs/DESIGN.md section 8, one test per row: 8.1 (rules), 8.2 (resolve errors),
 * 8.4 (`unavailable`), 8.5 (`no_media` and links that aren't posts), 8.6 with 10.2 (inline hints), 8.7 (transfers),
 * 8.8 (partial batches), 8.9 (Library, Player and app) and 8.10 (cancellation). The mock IDs are 8.12's.
 */
import { describe, expect, it } from 'vitest';

import type { Side } from '@/copy';
import {
  createEmbedClient,
  createMockClient,
  EngineError,
  type EngineErrorCode,
  type EngineErrorOptions,
  type MediaType,
  type ParsedInput,
  parseInput,
  type ResponseLike,
  type XOtherKind,
} from '@/engine';

import {
  type AppProblem,
  type BatchContext,
  type ErrorContext,
  type ErrorInput,
  type ErrorView,
  errorView,
  type InputContext,
  type LibraryContext,
  type ResolveContext,
  repositoryUrl,
  type TransferContext,
} from '../error-view';

const REPOSITORY = 'https://github.com/jyflix/x-insta-video-downloader';
const POST_URL = 'https://x.com/SpaceX/status/1001';
const MB = 1_000_000;
/** SPACE_MARGIN_BYTES in src/core/downloads.ts (8.7). */
const SPACE_MARGIN = 50 * 1024 * 1024;
const SIDES: Side[] = ['ios', 'android'];

const client = createMockClient({ sleep: async () => {} });

function err(code: EngineErrorCode, options: EngineErrorOptions = {}): EngineError {
  return new EngineError(code, 'Never shown', options);
}

/** The error a mock scenario (8.12) or a mock short link fails with. */
async function mockError(id: string): Promise<EngineError> {
  try {
    if (id.startsWith('https://')) await client.resolveShortLink(id);
    else await client.getPost(id);
  } catch (error) {
    if (error instanceof EngineError) return error;
    throw error;
  }
  throw new Error(`mock ${id} didn't fail`);
}

/** What the core throws when a short link leads away from a post (src/core/posts.ts). */
async function shortLinkError(url: string): Promise<EngineError> {
  const parsed = await client.resolveShortLink(url);
  if (parsed.kind === 'other_site') return err('not_x_link', { detail: `${url} → ${parsed.url}` });
  if (parsed.kind === 'x_other') return err('unsupported_x_link', { detail: `${url} → ${parsed.url}` });
  throw new Error(`${url} leads to a post`);
}

/** What the real embed client throws for a short link, given the answers of X's short-link host in order. */
async function embedShortLinkError(url: string, answers: Partial<ResponseLike>[]): Promise<EngineError> {
  let next = 0;
  const fetch = async (): Promise<ResponseLike> => ({
    ok: false,
    status: 404,
    headers: { get: () => null },
    text: async () => '',
    ...answers[Math.min(next++, answers.length - 1)],
  });
  try {
    await createEmbedClient({ fetch }).resolveShortLink(url);
  } catch (error) {
    if (error instanceof EngineError) return error;
    throw error;
  }
  throw new Error(`${url} didn't fail`);
}

const redirect = (location: string): Partial<ResponseLike> => ({
  status: 301,
  headers: { get: (name) => (name === 'location' ? location : null) },
});

function show(error: ErrorInput, context: ErrorContext): ErrorView {
  const view = errorView(error, context);
  if (!view) throw new Error(`no view for ${JSON.stringify(error)} in ${context.phase}`);
  return view;
}

type Without<T, K extends keyof T> = Partial<Omit<T, K>>;

const resolve = (more: Without<ResolveContext, 'phase'> = {}): ResolveContext => ({
  phase: 'resolve',
  platform: 'ios',
  via: 'pasted',
  repository: REPOSITORY,
  postUrl: POST_URL,
  ...more,
});

const typing = (input: ParsedInput, more: Without<InputContext, 'phase' | 'input'> = {}): InputContext => ({
  phase: 'input',
  platform: 'ios',
  input,
  ...more,
});

const transfer = (media: MediaType, more: Without<TransferContext, 'phase' | 'media'> = {}): TransferContext => ({
  phase: 'transfer',
  platform: 'ios',
  media,
  ...more,
});

const batch = (saved: number, failed: number, total: number, more: Without<BatchContext, 'phase'> = {}): BatchContext => ({
  phase: 'batch',
  platform: 'ios',
  saved,
  failed,
  total,
  ...more,
});

const library = (more: Without<LibraryContext, 'phase'> = {}): LibraryContext => ({
  phase: 'library',
  platform: 'ios',
  postUrl: POST_URL,
  ...more,
});

/** A space check like ensureSpace's: expected size × 1.1 + SPACE_MARGIN_BYTES against free space. */
function spaceFor(expected: number, free: number) {
  const need = expected * 1.1 + SPACE_MARGIN;
  return { fits: free >= need, shortfall: Math.max(0, need - free) };
}

/** Every rendered string of a view: what the UI shows or speaks. */
function texts(view: ErrorView): string[] {
  const actions = [view.primary, view.secondary, view.dismiss];
  return [
    view.title,
    view.body,
    view.caption?.text,
    view.announcement,
    view.accessibilityLabel,
    view.fromX?.label,
    view.fromX?.text,
    view.actionsHint,
    ...actions.flatMap((action) => [action?.label, action?.accessibilityLabel, action?.accessibilityHint]),
    ...(view.toast ? texts(view.toast) : []),
  ].filter((text): text is string => text !== undefined);
}

// --- 8.1 ----------------------------------------------------------------------------------------

describe('8.1 Rules for every error', () => {
  describe('where an error shows: the phase decides the variant', () => {
    it('resolving a post (paste, share, deep link, Find post): A, the canvas card', () => {
      for (const via of ['typed', 'pasted', 'shared'] as const) {
        expect(show(err('not_found'), resolve({ via })).variant).toBe('card');
      }
    });

    it("typing or pasting text that isn't a post link: C, the inline hint", () => {
      expect(show(err('invalid_link'), typing(parseInput('hello'), { submitted: true })).variant).toBe('hint');
      expect(show(err('invalid_link'), resolve({ via: 'pasted', input: parseInput('hello') })).variant).toBe('hint');
      expect(show(err('not_x_link'), resolve({ via: 'typed', input: parseInput('youtube.com/watch?v=1') })).variant).toBe('hint');
    });

    it('downloading or saving the post on the Save screen: B, the Dock notice', () => {
      expect(show(err('download_failed'), transfer('video', { received: 1 })).variant).toBe('notice');
      expect(show(err('save_failed'), batch(0, 4, 4)).variant).toBe('notice');
    });

    it("downloading or saving a post that isn't on screen: no notice, the Transfers row shows the failure", () => {
      const view = show(err('download_failed'), transfer('video', { received: 1, onScreen: false }));
      expect(view.variant).toBe('transferRow');
      expect(view.title).toBe('Failed');
    });

    it('Library and Player actions: D, a toast, a row state or a Player state', () => {
      expect(show(err('save_failed'), library()).variant).toBe('toast');
      expect(show(err('network'), library({ action: 'redownload' })).variant).toBe('libraryRow');
      expect(show({ problem: 'unplayable' }, { phase: 'player', platform: 'ios' }).variant).toBe('player');
    });

    it('a render crash is the full-screen fallback of 7.7, outside errorView: engine errors elsewhere show nothing', () => {
      for (const phase of ['settings', 'player', 'app'] as const) {
        expect(errorView(err('unknown'), { phase, platform: 'ios' })).toBeNull();
      }
    });
  });

  it('copy: error notice titles stay within 34 characters and bodies within 44, on both platforms', () => {
    const notices: ErrorView[] = [];
    for (const platform of SIDES) {
      for (const media of ['video', 'gif', 'photo'] as const) {
        const space = { fits: false, shortfall: 145.4 * MB };
        notices.push(
          show(err('download_failed'), transfer(media, { platform, received: 1, progress: 0.62 })),
          show(err('download_failed'), transfer(media, { platform, received: 0 })),
          show(err('download_failed', { status: 403 }), transfer(media, { platform })),
          show(err('storage_full'), transfer(media, { platform, space })),
          show(err('permission_denied', { detail: 'blocked' }), transfer(media, { platform })),
          show(err('permission_denied', { detail: 'denied' }), transfer(media, { platform })),
          show(err('save_failed'), transfer(media, { platform })),
          show(err('unknown'), transfer(media, { platform })),
        );
      }
      notices.push(
        show(err('storage_full'), batch(0, 4, 4, { platform, space: { fits: false, shortfall: 192 * MB } })),
        show(err('storage_full'), batch(12, 28, 40, { platform, space: { fits: false, shortfall: 145 * MB } })),
        show(err('save_failed'), batch(0, 4, 4, { platform })),
        show(err('download_failed'), batch(3, 1, 4, { platform })),
        show(err('save_failed'), batch(3, 1, 4, { platform, failedWhile: 'save' })),
      );
    }
    for (const view of notices) {
      expect(view.variant).toBe('notice');
      expect(view.title?.length ?? 0).toBeLessThanOrEqual(34);
      expect(view.body?.length ?? 0).toBeLessThanOrEqual(44);
    }
  });

  it('tone: red never appears on a resolve error', async () => {
    const errors = [
      ...(await Promise.all(['4040', '4290', '4291', '5000', '5001', '5004', '5010', '5013', '5014', '4100', '4200'].map(mockError))),
      ...(['invalid_link', 'not_x_link', 'unsupported_x_link', 'download_failed', 'storage_full', 'save_failed'] as const).map((code) =>
        err(code),
      ),
    ];
    for (const error of errors) {
      for (const platform of SIDES) {
        expect(show(error, resolve({ platform, via: 'shared' })).tone).not.toBe('danger');
      }
    }
  });

  describe('the input during failedResolve', () => {
    it('keeps `link` in text.tertiary when the post is the problem', async () => {
      for (const id of ['4040', '4290', '5004', '5000', '5001', '5010', '4100', '4200']) {
        expect(show(await mockError(id), resolve()).input).toEqual({ icon: 'link', color: 'text.tertiary' });
      }
    });

    it("shows `link-2-off` in text.secondary when the link is: a broken short link, another site, an X link that isn't a post", async () => {
      const off = { icon: 'link-2-off', color: 'text.secondary' };
      expect(show(await mockError('https://t.co/broken'), resolve({ shortLink: true })).input).toEqual(off);
      expect(show(await shortLinkError('https://t.co/ext'), resolve({ input: parseInput('https://t.co/ext') })).input).toEqual(off);
      expect(show(await shortLinkError('https://t.co/profile'), resolve({ input: parseInput('https://t.co/profile') })).input).toEqual(off);
    });
  });

  describe('actions', () => {
    it('the primary is always set on a card, with at most one in-card secondary', async () => {
      for (const id of ['4040', '4290', '5004', '5000', '5001', '5010', '4100', '4106', '4200']) {
        const view = show(await mockError(id), resolve());
        expect(view.primary).toBeDefined();
        expect(view.dismiss).toBeUndefined();
      }
    });

    it('Try another link plays no haptic', () => {
      expect(show(err('not_found'), resolve()).primary).toEqual({ id: 'tryAnotherLink', label: 'Try another link' });
    });

    it('Retry on a resolve error runs the Recovery choreography, with haptic tap', () => {
      expect(show(err('network'), resolve()).primary).toEqual({ id: 'retry', label: 'Retry', icon: 'rotate-ccw', haptic: 'tap' });
    });

    it('Retry on a transfer resumes or starts again, with haptic start', () => {
      expect(show(err('download_failed'), transfer('video', { received: 1 })).primary).toEqual({
        id: 'retry',
        label: 'Retry',
        icon: 'rotate-ccw',
        haptic: 'start',
      });
    });

    it("Open in X opens the post's URL, from the context or the parsed link", () => {
      expect(show(err('unavailable', { unavailableReason: 'protected' }), resolve()).secondary).toEqual({
        id: 'openInX',
        label: 'Open in X',
        icon: 'arrow-up-right',
        url: POST_URL,
      });
      const input = parseInput('https://x.com/nasa/status/20');
      const view = show(err('no_media', { noMediaKind: 'text_only' }), resolve({ postUrl: undefined, input }));
      expect(view.secondary?.url).toBe(input.kind === 'post' ? input.url : 'not a post');
    });
  });

  describe('haptics', () => {
    it('the section 5 word for the code fires when the error first appears', () => {
      expect(show(err('rate_limited'), resolve()).haptic).toBe('warning');
      expect(show(err('download_failed'), transfer('video')).haptic).toBe('error');
    });

    it('a repeat within 2 minutes, a new 429 or an error that arrives in the background fires nothing', () => {
      expect(show(err('rate_limited'), resolve({ quiet: true })).haptic).toBeUndefined();
      expect(show(err('network'), resolve({ quiet: true })).haptic).toBeUndefined();
      expect(show(err('save_failed'), transfer('video', { quiet: true })).haptic).toBeUndefined();
      expect(show(err('save_failed'), library({ quiet: true })).haptic).toBeUndefined();
      expect(show(err('download_failed'), batch(3, 1, 4, { quiet: true })).haptic).toBeUndefined();
    });
  });

  describe('screen readers', () => {
    it('cards say "{title}. {body}"', () => {
      const view = show(err('offline'), resolve());
      expect(view.announcement).toBe("You're offline. X Video will find this post as soon as you're back online.");
      expect(view.accessibilityLabel).toBe(view.announcement);
    });

    it('Dock notices say "{title}. {body}"', () => {
      expect(show(err('save_failed'), transfer('gif')).announcement).toBe("Couldn't save to Photos. The GIF is safe in your Library.");
    });

    it('inline hints say the caption', () => {
      const view = show(err('unsupported_x_link'), typing(parseInput('x.com/nasa')));
      expect(view.announcement).toBe("That's a profile, not a post");
      expect(view.announcement).toBe(view.caption?.text);
    });

    it("countdown values are never announced: the primary's accessibility hint carries the time", () => {
      const view = show(err('rate_limited', { retryAfterMs: 30_000 }), resolve({ remainingMs: 24_000 }));
      expect(view.announcement).toBe('X needs a short break. X is limiting how often posts can load. X Video will try again by itself.');
      expect(view.announcement).not.toMatch(/\d/);
      expect(view.primary?.accessibilityHint).toBe('Tries again by itself in 24 seconds');
    });
  });
});

// --- 8.2 ----------------------------------------------------------------------------------------

describe('8.2 Resolve errors: copy', () => {
  const rows = [
    {
      row: 'not_found (HTTP 404, or an empty response), mock 4040',
      error: () => mockError('4040'),
      tone: 'neutral',
      icon: 'search-x',
      title: "This post doesn't exist anymore",
      body: 'It may have been deleted, or the link may be incomplete.',
    },
    {
      row: 'not_found from a short link, https://t.co/broken',
      error: () => mockError('https://t.co/broken'),
      context: { shortLink: true, input: parseInput('https://t.co/broken') },
      tone: 'neutral',
      icon: 'link-2-off',
      title: "This link doesn't work",
      body: "The short link doesn't open anything on X. Try copying the post's link again.",
    },
    {
      row: 'rate_limited, wait of 90 s or less, mock 4290',
      error: () => mockError('4290'),
      tone: 'warning',
      icon: 'hourglass',
      title: 'X needs a short break',
      body: 'X is limiting how often posts can load. X Video will try again by itself.',
    },
    {
      row: 'rate_limited, wait over 90 s, mock 4291',
      error: () => mockError('4291'),
      tone: 'warning',
      icon: 'hourglass',
      title: 'X needs a short break',
      body: 'X is limiting how often posts can load. Try again in a few minutes.',
    },
    {
      row: 'rate_limited, after 3 automatic retries in a row hit the limit',
      error: () => mockError('4290'),
      context: { autoRetries: 3 },
      tone: 'warning',
      icon: 'hourglass',
      title: 'X needs a short break',
      body: 'X is limiting how often posts can load. Try again in a few minutes.',
    },
    {
      row: 'offline, mock 5004',
      error: () => mockError('5004'),
      tone: 'warning',
      icon: 'wifi-off',
      title: "You're offline",
      body: "X Video will find this post as soon as you're back online.",
    },
    {
      row: 'network, connection error, mock 5000',
      error: () => mockError('5000'),
      tone: 'warning',
      icon: 'cloud-off',
      title: "Couldn't reach X",
      body: "X didn't answer. Check your connection, then try again.",
    },
    {
      row: "network, timeout (detail: 'timeout'), mock 5013",
      error: () => mockError('5013'),
      tone: 'warning',
      icon: 'cloud-off',
      title: "Couldn't reach X",
      body: 'X took too long to answer. Try again in a moment.',
    },
    {
      row: 'network, HTTP 5xx, mock 5014',
      error: () => mockError('5014'),
      tone: 'warning',
      icon: 'cloud-off',
      title: "Couldn't reach X",
      body: 'X is having trouble right now. Try again in a moment.',
    },
    {
      row: 'x_changed, mock 5001',
      error: () => mockError('5001'),
      tone: 'warning',
      icon: 'wrench',
      title: 'X changed something on their side',
      body: "X Video can't read this post right now. An update usually fixes this.",
    },
    {
      row: 'unknown, mock 5010',
      error: () => mockError('5010'),
      tone: 'warning',
      icon: 'circle-help',
      title: 'Something went wrong',
      body: "X Video couldn't load this post. Try again in a moment.",
    },
  ];

  it.each(rows)('$row', async ({ error, context, tone, icon, title, body }) => {
    for (const platform of SIDES) {
      const view = show(await error(), resolve({ platform, ...context }));
      expect(view).toMatchObject({ variant: 'card', tone, icon, title, body });
    }
  });

  it("the embed client's broken short links read as broken links, also without the context saying so", async () => {
    const broken = await embedShortLinkError('https://t.co/abc', [{ status: 404 }]);
    const loop = await embedShortLinkError('https://t.co/abc', [redirect('https://t.co/def')]);
    expect(loop.detail).toMatch(/redirects/);
    for (const error of [broken, loop]) {
      expect(error.code).toBe('not_found');
      expect(show(error, resolve({ input: parseInput('https://t.co/abc') }))).toMatchObject({
        icon: 'link-2-off',
        title: "This link doesn't work",
        input: { icon: 'link-2-off' },
      });
    }
    // A post that doesn't exist, from a short link that worked, is the plain not_found.
    expect(
      show(err('not_found', { status: 404, detail: 'HTTP 404 for 20' }), resolve({ input: parseInput('https://t.co/abc') })).title,
    ).toBe("This post doesn't exist anymore");
    expect(show(broken, resolve({ shortLink: false })).title).toBe("This post doesn't exist anymore");
  });

  it("the mock client's broken short link (SV-75) reads as a broken link without the context saying so", async () => {
    const view = show(await mockError('https://t.co/broken'), resolve({ via: 'pasted', input: parseInput('https://t.co/broken') }));
    expect(view).toMatchObject({ icon: 'link-2-off', title: "This link doesn't work", input: { icon: 'link-2-off' } });
  });

  it('the network body follows a 5xx status even without a detail', () => {
    expect(show(err('network', { status: 502 }), resolve()).body).toBe('X is having trouble right now. Try again in a moment.');
    expect(show(err('network', { status: 418 }), resolve()).body).toBe("X didn't answer. Check your connection, then try again.");
  });

  it('impossible codes on a resolve read like `unknown`', () => {
    for (const code of ['download_failed', 'storage_full', 'permission_denied', 'save_failed'] as const) {
      expect(show(err(code), resolve())).toMatchObject({ title: 'Something went wrong', icon: 'circle-help', tone: 'warning' });
    }
  });
});

describe('8.2 Resolve errors: behavior', () => {
  it('not_found: Try another link, no secondary, no caption, no automatic retry, no haptic', () => {
    const view = show(err('not_found', { status: 404 }), resolve());
    expect(view.primary).toEqual({ id: 'tryAnotherLink', label: 'Try another link' });
    expect(view.secondary).toBeUndefined();
    expect(view.caption).toBeUndefined();
    expect(view.retry).toEqual({ when: 'never' });
    expect(view.haptic).toBeUndefined();
  });

  it('rate_limited, ≤ 90 s: Retry now · 0:24, "Retrying in 24 s", retries when the countdown ends, warning', async () => {
    const view = show(await mockError('4290'), resolve({ remainingMs: 24_000 }));
    expect(view.primary).toEqual({
      id: 'retry',
      label: 'Retry now · 0:24',
      accessibilityLabel: 'Retry now',
      accessibilityHint: 'Tries again by itself in 24 seconds',
      icon: 'rotate-ccw',
      haptic: 'tap',
    });
    expect(view.secondary).toBeUndefined();
    expect(view.caption).toEqual({ text: 'Retrying in 24 s' });
    expect(view.retry).toEqual({ when: 'countdown', afterMs: 24_000 });
    expect(view.countdown).toEqual({ totalMs: 30_000, remainingMs: 24_000, auto: true });
    expect(view.haptic).toBe('warning');
  });

  it('rate_limited, > 90 s: Retry now · 2:45, then Retry once the wait is over; "Try again in 3 min", hidden at 0; warning', async () => {
    const error = await mockError('4291');
    const waiting = show(error, resolve({ remainingMs: 165_000 }));
    expect(waiting.primary).toEqual({
      id: 'retry',
      label: 'Retry now · 2:45',
      accessibilityLabel: 'Retry now',
      icon: 'rotate-ccw',
      haptic: 'tap',
    });
    expect(waiting.caption).toEqual({ text: 'Try again in 3 min' });
    expect(waiting.retry).toEqual({ when: 'never' });
    expect(waiting.countdown).toEqual({ totalMs: 180_000, remainingMs: 165_000, auto: false });
    expect(waiting.haptic).toBe('warning');

    const over = show(error, resolve({ remainingMs: 0 }));
    expect(over.primary).toEqual({ id: 'retry', label: 'Retry', icon: 'rotate-ccw', haptic: 'tap' });
    expect(over.caption).toBeUndefined();
  });

  it('rate_limited, > 90 s: the caption counts whole minutes to the end, so it changes once a minute', async () => {
    const error = await mockError('4291');
    const caption = (remainingMs: number) => show(error, resolve({ remainingMs })).caption?.text;
    expect(caption(120_001)).toBe('Try again in 3 min');
    expect(caption(120_000)).toBe('Try again in 2 min');
    expect(caption(87_000)).toBe('Try again in 2 min');
    expect(caption(60_000)).toBe('Try again in 1 min');
    expect(caption(1)).toBe('Try again in 1 min');
    // The button counts every second.
    expect(show(error, resolve({ remainingMs: 87_000 })).primary?.label).toBe('Retry now · 1:27');
  });

  it('offline: Retry, "Waiting for connection…", retries 500 ms after the connection returns, warning', () => {
    const view = show(err('offline'), resolve());
    expect(view.primary).toMatchObject({ id: 'retry', label: 'Retry', haptic: 'tap' });
    expect(view.secondary).toBeUndefined();
    expect(view.caption).toEqual({ text: 'Waiting for connection…' });
    expect(view.retry).toEqual({ when: 'reconnect', afterMs: 500 });
    expect(view.haptic).toBe('warning');
  });

  it("network: Retry, no caption, retries on reconnect (the silent retry before the card is the core's), error", () => {
    const view = show(err('network'), resolve());
    expect(view.primary).toMatchObject({ id: 'retry', label: 'Retry' });
    expect(view.caption).toBeUndefined();
    expect(view.retry).toEqual({ when: 'reconnect', afterMs: 500 });
    expect(view.haptic).toBe('error');
  });

  it('x_changed: Check for updates, with Known problems in the card, error', () => {
    const view = show(err('x_changed'), resolve());
    expect(view.primary).toEqual({ id: 'checkUpdates', label: 'Check for updates', url: `${REPOSITORY}/releases/latest` });
    expect(view.secondary).toEqual({ id: 'knownProblems', label: 'Known problems', url: `${REPOSITORY}/issues` });
    expect(view.caption).toBeUndefined();
    expect(view.retry).toEqual({ when: 'never' });
    expect(view.haptic).toBe('error');
  });

  it('unknown: Try again, with Known problems in the card, error', () => {
    const view = show(err('unknown'), resolve());
    expect(view.primary).toEqual({ id: 'retry', label: 'Try again', icon: 'rotate-ccw', haptic: 'tap' });
    expect(view.secondary).toEqual({ id: 'knownProblems', label: 'Known problems', url: `${REPOSITORY}/issues` });
    expect(view.retry).toEqual({ when: 'never' });
    expect(view.haptic).toBe('error');
  });
});

describe('8.2 Rate limits', () => {
  it('the wait is retryAfterMs; without one it is 30 s; the minimum is 1 s', () => {
    expect(show(err('rate_limited', { retryAfterMs: 45_000 }), resolve()).countdown).toEqual({
      totalMs: 45_000,
      remainingMs: 45_000,
      auto: true,
    });
    expect(show(err('rate_limited'), resolve()).countdown).toEqual({ totalMs: 30_000, remainingMs: 30_000, auto: true });
    expect(show(err('rate_limited', { retryAfterMs: 200 }), resolve()).countdown).toEqual({ totalMs: 1000, remainingMs: 1000, auto: true });
    expect(show(err('rate_limited', { retryAfterMs: 90_000 }), resolve()).countdown?.auto).toBe(true);
    expect(show(err('rate_limited', { retryAfterMs: 90_001 }), resolve()).countdown?.auto).toBe(false);
  });

  it('the countdown is m:ss, rounded up to whole seconds, and the time left never leaves 0 to the wait', () => {
    expect(show(err('rate_limited', { retryAfterMs: 30_000 }), resolve({ remainingMs: 23_001 })).primary?.label).toBe('Retry now · 0:24');
    expect(show(err('rate_limited', { retryAfterMs: 600_000 }), resolve()).primary?.label).toBe('Retry now · 10:00');
    expect(show(err('rate_limited', { retryAfterMs: 30_000 }), resolve({ remainingMs: 99_000 })).countdown?.remainingMs).toBe(30_000);
    expect(show(err('rate_limited', { retryAfterMs: 30_000 }), resolve({ remainingMs: -5 })).countdown?.remainingMs).toBe(0);
  });

  it('Retry now sends at once with tap; a new 429 restarts the countdown with no haptic', () => {
    expect(show(err('rate_limited'), resolve()).primary?.haptic).toBe('tap');
    expect(show(err('rate_limited', { retryAfterMs: 60_000 }), resolve({ quiet: true, autoRetries: 1 })).haptic).toBeUndefined();
  });

  it('retries by itself up to 3 times in a row, then only manually', () => {
    expect(show(err('rate_limited'), resolve({ autoRetries: 2 })).retry).toEqual({ when: 'countdown', afterMs: 30_000 });
    const manual = show(err('rate_limited'), resolve({ autoRetries: 3, remainingMs: 24_000 }));
    expect(manual.retry).toEqual({ when: 'never' });
    expect(manual.caption).toEqual({ text: 'Try again in 24 s' });
    expect(manual.primary?.accessibilityHint).toBeUndefined();
  });

  it('the accessibility hint is only there while it retries by itself (≤ 90 s)', () => {
    expect(show(err('rate_limited', { retryAfterMs: 180_000 }), resolve()).primary?.accessibilityHint).toBeUndefined();
    expect(show(err('rate_limited', { retryAfterMs: 5000 }), resolve({ remainingMs: 4200 })).primary?.accessibilityHint).toBe(
      'Tries again by itself in 5 seconds',
    );
  });
});

describe('8.2 Known problems and Check for updates', () => {
  it('build their links from extra.repository', () => {
    expect(repositoryUrl(REPOSITORY, 'checkUpdates')).toBe(`${REPOSITORY}/releases/latest`);
    expect(repositoryUrl(REPOSITORY, 'knownProblems')).toBe(`${REPOSITORY}/issues`);
    expect(repositoryUrl(`${REPOSITORY}/`, 'knownProblems')).toBe(`${REPOSITORY}/issues`);
  });

  it('never link to a page that needs an account, such as {repository}/issues/new', () => {
    for (const code of ['x_changed', 'unknown'] as const) {
      const view = show(err(code), resolve());
      for (const action of [view.primary, view.secondary]) {
        expect(action?.url ?? '').not.toMatch(/\/issues\/new|login|signin|sign_in/i);
      }
    }
  });

  it('carry no link when the repository is unknown, so the UI can leave them out', () => {
    expect(show(err('x_changed'), resolve({ repository: undefined })).primary?.url).toBeUndefined();
  });
});

// --- 8.4 ----------------------------------------------------------------------------------------

describe('8.4 unavailable by reason', () => {
  const rows = [
    {
      reason: 'protected',
      mock: '4100',
      icon: 'lock-keyhole',
      title: 'These posts are protected',
      body: "The author limits who can see their posts, so X Video can't get this one.",
      fromX: undefined,
    },
    {
      reason: 'suspended',
      mock: '4101',
      icon: 'ban',
      title: 'The author is suspended',
      body: "X has suspended the author, so this post and its media aren't available.",
      fromX: undefined,
    },
    {
      reason: 'age_restricted',
      mock: '4102',
      icon: 'eye-off',
      title: 'X restricts this media',
      body: "X doesn't share restricted media with other apps, so X Video can't save it.",
      fromX: undefined,
    },
    {
      reason: 'sensitive',
      mock: '4104',
      icon: 'eye-off',
      title: 'X is hiding this media',
      body: "X marked this media as sensitive and doesn't make it available, so X Video can't save it.",
      fromX: undefined,
    },
    {
      reason: 'withheld',
      mock: '4105',
      icon: 'globe-lock',
      title: 'Not available in your country',
      body: "X withheld this post where you are, so X Video can't get it.",
      fromX: '“This Post from @nasa has been withheld in Germany in response to a legal demand.”',
    },
    {
      reason: 'violated_rules',
      mock: '4103',
      icon: 'gavel',
      title: 'X removed this post',
      body: "X says it broke the X Rules, so its media isn't available anymore.",
      fromX: undefined,
    },
    {
      reason: 'deleted',
      mock: '4106',
      icon: 'search-x',
      title: 'This post was deleted',
      body: "It isn't on X anymore, so there's nothing to save.",
      fromX: undefined,
    },
    {
      reason: 'media_removed',
      mock: '1009',
      icon: 'image-off',
      title: 'X removed this media',
      body: 'X disabled the media in this post, usually after a copyright report. The post itself is still up.',
      fromX: undefined,
    },
    {
      reason: 'other',
      mock: '4107',
      icon: 'circle-slash',
      title: "This post isn't available",
      body: "X isn't showing this post right now, so X Video can't get it.",
      fromX: '“This media has been disabled in response to a report by the copyright owner.”',
    },
  ] as const;

  it.each(rows)('$reason (mock $mock)', async ({ reason, mock, icon, title, body, fromX }) => {
    const error = await mockError(mock);
    expect(error).toMatchObject({ code: 'unavailable', unavailableReason: reason });
    for (const platform of SIDES) {
      const view = show(error, resolve({ platform }));
      expect(view).toMatchObject({ variant: 'card', icon, title, body });
      expect(view.fromX).toEqual(fromX === undefined ? undefined : { label: 'FROM X', text: fromX });
    }
  });

  it('every row: neutral, no haptic, no caption, no automatic retry, `link`, Try another link', () => {
    for (const { reason } of rows) {
      const view = show(err('unavailable', { unavailableReason: reason }), resolve());
      expect(view.tone).toBe('neutral');
      expect(view.haptic).toBeUndefined();
      expect(view.caption).toBeUndefined();
      expect(view.retry).toEqual({ when: 'never' });
      expect(view.input).toEqual({ icon: 'link', color: 'text.tertiary' });
      expect(view.primary).toEqual({ id: 'tryAnotherLink', label: 'Try another link' });
    }
  });

  it("Open in X in the card, except for deleted, where there's nothing left to open", () => {
    for (const { reason } of rows) {
      const view = show(err('unavailable', { unavailableReason: reason }), resolve());
      if (reason === 'deleted') expect(view.secondary).toBeUndefined();
      else expect(view.secondary).toMatchObject({ id: 'openInX', label: 'Open in X', url: POST_URL });
    }
  });

  it('a reason the engine left out reads as `other`', () => {
    expect(show(err('unavailable'), resolve()).title).toBe("This post isn't available");
  });
});

// --- 8.5 ----------------------------------------------------------------------------------------

describe('8.5 no_media by kind', () => {
  const rows = [
    { kind: 'text_only', mock: '4200', icon: 'text', title: 'No video in this post', body: "It's text only, so there's nothing to save." },
    {
      kind: 'link_card',
      mock: '4202',
      icon: 'newspaper',
      title: 'No video in this post',
      body: "It shares a link preview, which X Video can't save.",
    },
    { kind: 'poll', mock: '4203', icon: 'vote', title: 'No video in this post', body: "It's a poll, so there's nothing to save." },
    {
      kind: 'broadcast',
      mock: '4201',
      icon: 'radio',
      title: "Live broadcasts can't be saved",
      body: "This post links to a live broadcast, which X doesn't offer as a file.",
    },
    {
      kind: 'space',
      mock: '4204',
      icon: 'audio-lines',
      title: "Spaces can't be saved",
      body: 'This post links to a Space. X Video saves videos, GIFs and photos.',
    },
    {
      kind: 'stream_only',
      mock: '4205',
      icon: 'cast',
      title: "This video can't be saved",
      body: "X only streams it, so there's no file to download.",
    },
  ] as const;

  it.each(rows)('$kind (mock $mock)', async ({ kind, mock, icon, title, body }) => {
    const error = await mockError(mock);
    expect(error).toMatchObject({ code: 'no_media', noMediaKind: kind });
    for (const platform of SIDES) {
      const view = show(error, resolve({ platform }));
      expect(view).toMatchObject({ variant: 'card', tone: 'neutral', icon, title, body });
      // The no-media mini preview sits above the title, with the author and text normalizePost() attached.
      expect(view.preview).toBe(error.preview);
      expect(view.preview?.author.handle).toBeTruthy();
    }
  });

  it('every row: neutral, no haptic, no caption, no automatic retry, Try another link, Open in X', () => {
    for (const { kind } of rows) {
      const view = show(err('no_media', { noMediaKind: kind }), resolve());
      expect(view.haptic).toBeUndefined();
      expect(view.caption).toBeUndefined();
      expect(view.retry).toEqual({ when: 'never' });
      expect(view.primary).toEqual({ id: 'tryAnotherLink', label: 'Try another link' });
      expect(view.secondary).toMatchObject({ id: 'openInX', url: POST_URL });
    }
  });

  it('without a preview the mini preview is left out', () => {
    expect(show(err('no_media', { noMediaKind: 'poll' }), resolve()).preview).toBeUndefined();
  });
});

describe("8.5 Links that aren't posts", () => {
  it('shared text with no usable link: "No X link found", an empty input, Paste, How to save from X', () => {
    const shared = (platform: Side) => show(err('invalid_link'), resolve({ platform, via: 'shared', input: parseInput('hello world') }));
    for (const platform of SIDES) {
      expect(shared(platform)).toMatchObject({
        variant: 'card',
        tone: 'neutral',
        icon: 'link-2-off',
        title: 'No X link found',
        body: "The shared text doesn't include a link to a post on X.",
        secondary: { id: 'howToSave', label: 'How to save from X' },
        input: { icon: 'link', color: 'text.tertiary', empty: true },
        retry: { when: 'never' },
      });
      expect(shared(platform).haptic).toBeUndefined();
    }
    // iOS: the system Paste control (row 2). Android: Paste link (row 4).
    expect(shared('ios').primary).toEqual({ id: 'pasteControl', label: 'Paste link' });
    expect(shared('android').primary).toEqual({ id: 'pasteLink', label: 'Paste link', icon: 'clipboard-paste' });
  });

  it('another site\'s link, shared: "X Video works with X posts only", with the known site\'s name', () => {
    const view = show(err('not_x_link'), resolve({ via: 'shared', input: parseInput('https://youtu.be/abc') }));
    expect(view).toMatchObject({
      variant: 'card',
      tone: 'neutral',
      icon: 'link-2-off',
      title: 'X Video works with X posts only',
      body: 'This link opens YouTube. Try a link to a post on X instead.',
      primary: { id: 'tryAnotherLink', label: 'Try another link' },
      input: { icon: 'link-2-off', color: 'text.secondary' },
    });
    expect(view.secondary).toBeUndefined();
    expect(view.haptic).toBeUndefined();
  });

  it('another site\'s link, unknown site: "This link opens another website."', () => {
    const view = show(err('not_x_link'), resolve({ via: 'shared', input: parseInput('https://example.org/watch') }));
    expect(view.body).toBe('This link opens another website. Try a link to a post on X instead.');
  });

  it("another site's link reached through a short link (https://t.co/ext), even when typed", async () => {
    const view = show(await shortLinkError('https://t.co/ext'), resolve({ via: 'typed', input: parseInput('https://t.co/ext') }));
    expect(view).toMatchObject({
      variant: 'card',
      title: 'X Video works with X posts only',
      body: 'This link opens YouTube. Try a link to a post on X instead.',
    });
  });

  it('an X link that isn\'t a post, through a short link (https://t.co/profile): "It opens a profile."', async () => {
    const view = show(await shortLinkError('https://t.co/profile'), resolve({ via: 'pasted', input: parseInput('https://t.co/profile') }));
    expect(view).toMatchObject({
      variant: 'card',
      tone: 'neutral',
      icon: 'link-2-off',
      title: "This link isn't a post",
      body: 'It opens a profile. Try a link to a post instead.',
      primary: { id: 'tryAnotherLink', label: 'Try another link' },
      input: { icon: 'link-2-off', color: 'text.secondary' },
      retry: { when: 'never' },
    });
    expect(view.secondary).toBeUndefined();
    expect(view.haptic).toBeUndefined();
  });

  it("the embed client's short link that lands where it can't tell reads as an X page that isn't a post", async () => {
    // Redirects to another site or to an X page aren't engine errors: the core throws for them (as shortLinkError does).
    const landed = await embedShortLinkError('https://t.co/abc', [{ ok: true, status: 200 }]);
    expect(landed.code).toBe('unsupported_x_link');
    expect(landed.detail).toBe('short link https://t.co/abc → unknown (HTTP 200)');
    expect(show(landed, resolve({ input: parseInput('https://t.co/abc') }))).toMatchObject({
      title: "This link isn't a post",
      body: 'It opens an X page. Try a link to a post instead.',
    });
  });

  it("the destination can come from the context instead of the error's detail", () => {
    const target: ParsedInput = { kind: 'x_other', what: 'list', url: 'https://x.com/i/lists/1' };
    expect(show(err('unsupported_x_link'), resolve({ via: 'shared', target })).body).toBe('It opens a list. Try a link to a post instead.');
  });

  it.each([
    { what: 'space', icon: 'audio-lines', title: "Spaces can't be saved" },
    { what: 'broadcast', icon: 'radio', title: "Live broadcasts can't be saved" },
    { what: 'article', icon: 'newspaper', title: "Articles can't be saved" },
  ] as const)('the same, for a $what', ({ what, icon, title }) => {
    const input: ParsedInput = { kind: 'x_other', what, url: `https://x.com/i/${what}/1` };
    const view = show(err('unsupported_x_link'), resolve({ via: 'shared', input }));
    expect(view).toMatchObject({
      variant: 'card',
      tone: 'neutral',
      icon,
      title,
      body: 'X Video saves videos, GIFs and photos from posts.',
      primary: { id: 'tryAnotherLink' },
      input: { icon: 'link-2-off' },
    });
  });

  it('typed or pasted text gets an inline hint instead of a card', () => {
    for (const via of ['typed', 'pasted'] as const) {
      expect(show(err('unsupported_x_link'), resolve({ via, input: parseInput('x.com/nasa') }))).toMatchObject({
        variant: 'hint',
        caption: { text: "That's a profile, not a post", icon: 'info' },
      });
      expect(show(err('invalid_link'), resolve({ via, input: parseInput('hello') }))).toMatchObject({
        variant: 'hint',
        caption: { text: 'Paste a link to a post on X', icon: 'info' },
        input: { outline: true },
      });
    }
  });
});

// --- 8.6 and 10.2 -------------------------------------------------------------------------------

describe('8.6 Inline hints, with the rows of 10.2', () => {
  const nearMisses: { what: XOtherKind; caption: string }[] = [
    { what: 'profile', caption: "That's a profile, not a post" },
    { what: 'list', caption: "That's a list, not a post" },
    { what: 'community', caption: "That's a community, not a post" },
    { what: 'search', caption: "That's a search, not a post" },
    { what: 'hashtag', caption: "That's a hashtag page, not a post" },
    { what: 'messages', caption: "That's Messages, not a post" },
    { what: 'home', caption: "That's X's home page, not a post" },
    { what: 'other', caption: "That's an X page, not a post" },
    { what: 'space', caption: "Spaces can't be saved" },
    { what: 'broadcast', caption: "Live broadcasts can't be saved" },
    { what: 'article', caption: "Articles can't be saved" },
  ];

  it.each(nearMisses)('x_other: $what', ({ what, caption }) => {
    const input: ParsedInput = { kind: 'x_other', what, url: `https://x.com/${what}` };
    for (const platform of SIDES) {
      expect(show(err('unsupported_x_link'), typing(input, { platform }))).toEqual({
        variant: 'hint',
        tone: 'neutral',
        caption: { text: caption, icon: 'info' },
        input: { icon: 'link-2-off', color: 'text.secondary' },
        retry: { when: 'never' },
        announcement: caption,
      });
    }
  });

  it('other_site, a known site: "X Video can\'t open YouTube links"', () => {
    expect(show(err('not_x_link'), typing(parseInput('youtube.com/watch?v=1')))).toMatchObject({
      caption: { text: "X Video can't open YouTube links", icon: 'info' },
      input: { icon: 'link-2-off', color: 'text.secondary' },
    });
  });

  it('other_site, any other host: "X Video works with X posts only"', () => {
    expect(show(err('not_x_link'), typing(parseInput('https://example.org/a')))).toMatchObject({
      caption: { text: 'X Video works with X posts only', icon: 'info' },
      input: { icon: 'link-2-off' },
    });
  });

  it('invalid, while typing: the idle caption, and no hint until it is submitted', () => {
    for (const platform of SIDES) {
      const view = show(err('invalid_link'), typing(parseInput('hello'), { platform }));
      expect(view.caption).toEqual({
        text: platform === 'ios' ? "Copy a post's link in X, then tap Paste" : "Copy a post's link in X, then tap Paste link",
        icon: undefined,
      });
      expect(view.input).toEqual({ icon: 'link', color: 'text.tertiary' });
    }
  });

  it('invalid, after Find post, Go or a paste: "Paste a link to a post on X", with the warning outline', () => {
    expect(show(err('invalid_link'), typing(parseInput('hello'), { submitted: true }))).toEqual({
      variant: 'hint',
      tone: 'neutral',
      caption: { text: 'Paste a link to a post on X', icon: 'info' },
      input: { icon: 'link', color: 'text.tertiary', outline: true },
      retry: { when: 'never' },
      announcement: 'Paste a link to a post on X',
    });
  });

  it('the iOS Paste control with text that holds no link counts as submitting', () => {
    const view = show(err('invalid_link'), resolve({ platform: 'ios', via: 'pasted', input: parseInput('just words') }));
    expect(view.caption?.text).toBe('Paste a link to a post on X');
    expect(view.input?.outline).toBe(true);
  });

  describe('Android Paste link with nothing usable stays in idle', () => {
    const android = (input: ParsedInput, clipboard: 'read' | 'unreadable') => typing(input, { platform: 'android', clipboard });

    it('no text, or text with no link: "No X link on your clipboard"', () => {
      for (const text of ['', 'hello']) {
        expect(show(err('invalid_link'), android(parseInput(text), 'read'))).toMatchObject({
          caption: { text: 'No X link on your clipboard', icon: 'info' },
          input: { icon: 'link', color: 'text.tertiary', empty: true },
        });
      }
    });

    it("another site's link: the other-site hint", () => {
      expect(show(err('not_x_link'), android(parseInput('https://youtu.be/abc'), 'read')).caption).toEqual({
        text: "X Video can't open YouTube links",
        icon: 'info',
      });
    });

    it("an X link that isn't a post: the near-miss hint", () => {
      expect(show(err('unsupported_x_link'), android(parseInput('https://x.com/nasa'), 'read')).caption).toEqual({
        text: "That's a profile, not a post",
        icon: 'info',
      });
    });

    it('the clipboard can\'t be read: "Couldn\'t read the clipboard"', () => {
      expect(show(err('unknown'), android({ kind: 'empty' }, 'unreadable'))).toMatchObject({
        caption: { text: "Couldn't read the clipboard", icon: 'info' },
        input: { icon: 'link', empty: true },
      });
    });
  });

  it('no haptic and no tone color; the caption is announced', () => {
    const view = show(err('not_x_link'), typing(parseInput('youtube.com/watch?v=1')));
    expect(view.haptic).toBeUndefined();
    expect(view.tone).toBe('neutral');
    expect(view.announcement).toBe("X Video can't open YouTube links");
  });

  it('QA: x.com/nasa, youtube.com/watch?v=1 and hello, tapping Go after each', () => {
    const go = (text: string) => show(err('invalid_link'), typing(parseInput(text), { submitted: true })).caption?.text;
    expect(go('x.com/nasa')).toBe("That's a profile, not a post");
    expect(go('youtube.com/watch?v=1')).toBe("X Video can't open YouTube links");
    expect(go('hello')).toBe('Paste a link to a post on X');
  });
});

// --- 8.7 ----------------------------------------------------------------------------------------

describe('8.7 Transfer errors: copy', () => {
  it('download_failed after some bytes (5002): "Download stopped at 62%"', () => {
    const view = show(err('download_failed', { detail: 'connection lost' }), transfer('video', { received: 14.9 * MB, progress: 0.6219 }));
    expect(view).toMatchObject({
      variant: 'notice',
      tone: 'danger',
      icon: 'circle-alert',
      title: 'Download stopped at 62%',
      body: 'The connection to X dropped.',
    });
  });

  it('download_failed before the first byte, with an HTTP status (5015): "X didn\'t send the file."', () => {
    expect(show(err('download_failed', { status: 403 }), transfer('video', { received: 0 }))).toMatchObject({
      tone: 'danger',
      icon: 'circle-alert',
      title: "Couldn't start the download",
      body: "X didn't send the file.",
    });
  });

  it('download_failed before the first byte, connection error: "The connection to X dropped."', () => {
    expect(show(err('download_failed'), transfer('video', { received: 0 }))).toMatchObject({
      tone: 'danger',
      icon: 'circle-alert',
      title: "Couldn't start the download",
      body: 'The connection to X dropped.',
    });
  });

  it('storage_full, one item (5005, 5006): "Free up about 17 MB to save this video." ("this GIF", "this photo")', () => {
    // The reference video at 1080p, 23.9 MB estimated, with 62 MB free: 23.9 × 1.1 + 52.4 − 62 ≈ 16.7 MB.
    const space = spaceFor(23.9 * MB, 62 * MB);
    const body = (media: MediaType) => show(err('storage_full'), transfer(media, { space })).body;
    expect(body('video')).toBe('Free up about 17 MB to save this video.');
    expect(body('gif')).toBe('Free up about 17 MB to save this GIF.');
    expect(body('photo')).toBe('Free up about 17 MB to save this photo.');
    expect(show(err('storage_full'), transfer('video', { space }))).toMatchObject({
      tone: 'warning',
      icon: 'hard-drive',
      title: 'Not enough space',
    });
  });

  it('storage_full, 5005: 70 MB free and 1080p needs 215.4 MB, so "about 145 MB"', () => {
    const space = { fits: false, shortfall: 215.4 * MB - 70 * MB };
    expect(show(err('storage_full'), transfer('video', { space })).body).toBe('Free up about 145 MB to save this video.');
  });

  it('storage_full, a batch before anything saved: "Free up about 92 MB to save these items."', () => {
    expect(show(err('storage_full'), batch(0, 4, 4, { space: { fits: false, shortfall: 92 * MB } }))).toMatchObject({
      tone: 'warning',
      icon: 'hard-drive',
      title: 'Not enough space',
      body: 'Free up about 92 MB to save these items.',
    });
  });

  it('storage_full, a batch after some items saved: "Saved 2 of 4. Free up about 64 MB more."', () => {
    expect(show(err('storage_full'), batch(2, 2, 4, { space: { fits: false, shortfall: 64 * MB } })).body).toBe(
      'Saved 2 of 4. Free up about 64 MB more.',
    );
  });

  it('the size is never less than "1 MB", and the body waits for a space check to name one', () => {
    expect(show(err('storage_full'), transfer('photo', { space: { fits: false, shortfall: 200_000 } })).body).toBe(
      'Free up about 1 MB to save this photo.',
    );
    // A transfer's JobError carries its own space check.
    expect(show({ code: 'storage_full', space: { fits: false, shortfall: 3 * MB } }, transfer('gif')).body).toBe(
      'Free up about 3 MB to save this GIF.',
    );
    expect(show(err('storage_full'), transfer('video')).body).toBeUndefined();
  });

  it('permission_denied, blocked (5007): "Turn on Photos access in Settings." (Android: Storage, Gallery)', () => {
    const blocked = err('permission_denied', { detail: 'blocked' });
    expect(show(blocked, transfer('video', { platform: 'ios' }))).toMatchObject({
      tone: 'warning',
      icon: 'lock',
      title: "X Video can't add to Photos",
      body: 'Turn on Photos access in Settings.',
    });
    expect(show(blocked, transfer('video', { platform: 'android' }))).toMatchObject({
      title: "X Video can't add to Gallery",
      body: 'Turn on Storage access in Settings.',
    });
  });

  it('permission_denied, can ask again (Android 10 and older only): "X Video needs storage access to save."', () => {
    expect(show(err('permission_denied', { detail: 'denied' }), transfer('video', { platform: 'android' }))).toMatchObject({
      tone: 'warning',
      icon: 'lock',
      title: "X Video can't add to Gallery",
      body: 'X Video needs storage access to save.',
    });
    expect(show(err('permission_denied'), transfer('video', { platform: 'android', canAskAgain: true })).body).toBe(
      'X Video needs storage access to save.',
    );
    // iOS asks once: a denial there is always blocked.
    expect(show(err('permission_denied', { detail: 'denied' }), transfer('video', { platform: 'ios' })).body).toBe(
      'Turn on Photos access in Settings.',
    );
  });

  it('save_failed (5008): "Couldn\'t save to Photos" (Android: Gallery), "The video is safe in your Library."', () => {
    const failed = err('save_failed');
    expect(show(failed, transfer('video'))).toMatchObject({
      tone: 'danger',
      icon: 'triangle-alert',
      title: "Couldn't save to Photos",
      body: 'The video is safe in your Library.',
    });
    expect(show(failed, transfer('video', { platform: 'android' })).title).toBe("Couldn't save to Gallery");
    expect(show(failed, transfer('gif')).body).toBe('The GIF is safe in your Library.');
    expect(show(failed, transfer('photo')).body).toBe('The photo is safe in your Library.');
    expect(show(failed, batch(0, 4, 4, { failedWhile: 'save' })).body).toBe('The items are safe in your Library.');
  });

  it('unknown during a transfer (5016): "Couldn\'t finish this save"', () => {
    expect(show(err('unknown'), transfer('video', { kept: 1 }))).toMatchObject({
      tone: 'danger',
      icon: 'circle-help',
      title: "Couldn't finish this save",
      body: 'X Video hit an unexpected problem.',
    });
  });

  it('a batch that stops with no item saved uses its overall percentage: 21.4 of 118 MB reads "Download stopped at 18%"', () => {
    expect(show(err('download_failed'), batch(0, 4, 4, { received: 21.4 * MB, progress: 21.4 / 118 })).title).toBe(
      'Download stopped at 18%',
    );
  });

  it("codes a transfer can't produce read like `unknown`", () => {
    for (const code of ['not_found', 'rate_limited', 'x_changed', 'network', 'offline'] as const) {
      expect(show(err(code), transfer('video')).title).toBe("Couldn't finish this save");
    }
  });
});

describe('8.7 Transfer errors: behavior', () => {
  const retry = { id: 'retry', label: 'Retry', icon: 'rotate-ccw', haptic: 'start' };

  it('download_failed after some bytes: Retry; Android shows the kept share, iOS hides it; error', () => {
    const context = { received: 14.9 * MB, progress: 0.62, kept: 0.62 };
    const android = show(err('download_failed'), transfer('video', { ...context, platform: 'android' }));
    const ios = show(err('download_failed'), transfer('video', { ...context, platform: 'ios' }));
    expect(android.primary).toEqual(retry);
    expect(android.kept).toBe(0.62);
    expect(ios.primary).toEqual(retry);
    expect(ios.kept).toBeUndefined();
    expect(android.haptic).toBe('error');
    // Its silent resume is the downloader's: nothing retries from the notice.
    expect(android.retry).toEqual({ when: 'never' });
  });

  it('download_failed before the first byte: Retry, no mini bar, error', () => {
    const view = show(err('download_failed', { status: 410 }), transfer('video', { platform: 'android', kept: 0 }));
    expect(view.primary).toEqual(retry);
    expect(view.kept).toBeUndefined();
    expect(view.haptic).toBe('error');
  });

  it('storage_full, a smaller variant of a single video fits: Save in 480p, which starts at once; space is checked on return', () => {
    const view = show(
      err('storage_full'),
      transfer('video', { space: { ...spaceFor(23.9 * MB, 62 * MB), smaller: { label: '480p', shortSide: 480 } }, kept: 0.3 }),
    );
    expect(view.primary).toEqual({ id: 'saveSmaller', label: 'Save in 480p', haptic: 'start' });
    expect(view.kept).toBe(0.3);
    expect(view.retry).toEqual({ when: 'foreground', check: 'space' });
    expect(view.haptic).toBe('warning');
  });

  it('5005: the primary is Save in 360p, the real label of the variant it picks', () => {
    const space = { fits: false, shortfall: 145.4 * MB, smaller: { label: '360p', shortSide: 360 } };
    expect(show(err('storage_full'), transfer('video', { space })).primary?.label).toBe('Save in 360p');
  });

  it('a variant without a resolution reads "Save smaller version"', () => {
    const space = { fits: false, shortfall: 9 * MB, smaller: { label: '' } };
    expect(show(err('storage_full'), transfer('video', { space })).primary).toEqual({
      id: 'saveSmaller',
      label: 'Save smaller version',
      haptic: 'start',
    });
  });

  it('storage_full, nothing smaller fits, or a GIF, photo or batch: Manage storage from 50 MB of Library files, otherwise Retry', () => {
    const space = { fits: false, shortfall: 17 * MB, smaller: { label: '480p', shortSide: 480 } };
    const manage = { id: 'manageStorage', label: 'Manage storage' };
    expect(
      show(err('storage_full'), transfer('video', { space: { fits: false, shortfall: 17 * MB }, libraryBytes: 50 * MB })).primary,
    ).toEqual(manage);
    expect(
      show(err('storage_full'), transfer('video', { space: { fits: false, shortfall: 17 * MB }, libraryBytes: 49 * MB })).primary,
    ).toEqual(retry);
    for (const media of ['gif', 'photo'] as const) {
      expect(show(err('storage_full'), transfer(media, { space, libraryBytes: 300 * MB })).primary).toEqual(manage);
      expect(show(err('storage_full'), transfer(media, { space })).primary).toEqual(retry);
    }
    expect(show(err('storage_full'), batch(0, 4, 4, { space, libraryBytes: 300 * MB })).primary).toEqual(manage);
    const view = show(err('storage_full'), batch(0, 4, 4, { space }));
    expect(view.primary).toEqual(retry);
    expect(view.retry).toEqual({ when: 'foreground', check: 'space' });
    expect(view.haptic).toBe('warning');
  });

  it('storage_full, measured again in the foreground and now enough: the primary becomes Retry', () => {
    const space = { fits: true, shortfall: 0, smaller: { label: '480p', shortSide: 480 } };
    expect(show(err('storage_full'), transfer('video', { space, libraryBytes: 300 * MB })).primary).toEqual(retry);
  });

  it('permission_denied, blocked: Open Settings, 100%, the save runs by itself on return with access, warning', () => {
    const view = show(err('permission_denied', { detail: 'blocked' }), transfer('photo'));
    expect(view.primary).toEqual({ id: 'openSettings', label: 'Open Settings' });
    expect(view.kept).toBe(1);
    expect(view.retry).toEqual({ when: 'foreground', check: 'photosAccess' });
    expect(view.haptic).toBe('warning');
  });

  it('permission_denied, can ask again: Allow access, 100%, no automatic retry, warning', () => {
    const view = show(err('permission_denied', { detail: 'denied' }), transfer('video', { platform: 'android' }));
    expect(view.primary).toEqual({ id: 'allowAccess', label: 'Allow access' });
    expect(view.kept).toBe(1);
    expect(view.retry).toEqual({ when: 'never' });
    expect(view.haptic).toBe('warning');
  });

  it("save_failed: Share instead, 100%, error (the silent retry before it is the saver's)", () => {
    const view = show(err('save_failed'), transfer('video'));
    expect(view.primary).toEqual({ id: 'shareInstead', label: 'Share instead' });
    expect(view.kept).toBe(1);
    expect(view.retry).toEqual({ when: 'never' });
    expect(view.haptic).toBe('error');
  });

  it('unknown: Retry, 100% when the file is complete, otherwise hidden, error', () => {
    expect(show(err('unknown'), transfer('video', { kept: 1 }))).toMatchObject({ primary: retry, kept: 1, haptic: 'error' });
    expect(show(err('unknown'), transfer('video', { kept: 0.4 })).kept).toBeUndefined();
    expect(show(err('unknown'), transfer('video')).kept).toBeUndefined();
  });

  it('every notice has Dismiss × in the side slot, with tap', () => {
    for (const code of ['download_failed', 'storage_full', 'permission_denied', 'save_failed', 'unknown'] as const) {
      expect(show(err(code), transfer('video')).dismiss).toEqual({ id: 'dismiss', label: 'Dismiss', icon: 'x', haptic: 'tap' });
    }
  });

  describe('off screen: no notice; the Transfers row shows "Failed" with Retry, which runs the same recovery', () => {
    const offScreen = (error: EngineError, context: Partial<TransferContext> = {}) =>
      show(error, transfer('video', { ...context, onScreen: false }));

    it("Retry runs the Dock primary's recovery, with no haptic and no announcement", () => {
      const view = offScreen(err('download_failed'), { received: 1, progress: 0.4 });
      expect(view).toEqual({
        variant: 'transferRow',
        tone: 'danger',
        icon: 'circle-alert',
        title: 'Failed',
        primary: { ...retry, label: 'Retry' },
        retry: { when: 'never' },
        toast: undefined,
      });
      expect(offScreen(err('save_failed')).primary).toEqual({ id: 'shareInstead', label: 'Retry' });
      expect(offScreen(err('permission_denied', { detail: 'denied' }), { platform: 'android' }).primary).toEqual({
        id: 'allowAccess',
        label: 'Retry',
      });
    });

    it('a recovery that needs Settings shows the Photos-access toast of 8.9', () => {
      const view = offScreen(err('permission_denied', { detail: 'blocked' }));
      expect(view.primary).toEqual({ id: 'showToast', label: 'Retry' });
      expect(view.retry).toEqual({ when: 'foreground', check: 'photosAccess' });
      expect(view.toast).toMatchObject({
        variant: 'toast',
        icon: 'lock',
        title: 'Allow Photos access to save',
        primary: { id: 'openSettings', label: 'Open Settings', haptic: 'tap' },
        duration: 5000,
        haptic: 'warning',
      });
    });

    it('a recovery that needs storage shows the space toast of 8.9', () => {
      const space = { fits: false, shortfall: 17 * MB, smaller: { label: '480p', shortSide: 480 } };
      const view = offScreen(err('storage_full'), { space });
      expect(view.primary).toEqual({ id: 'showToast', label: 'Retry' });
      expect(view.toast).toMatchObject({
        icon: 'hard-drive',
        title: 'Not enough space to save',
        primary: { id: 'manageStorage', label: 'Manage storage' },
        duration: 5000,
        haptic: 'warning',
      });
      expect(offScreen(err('storage_full'), { space: { fits: true, shortfall: 0 } }).primary).toEqual({ ...retry, label: 'Retry' });
    });

    it('a partial batch off screen: Retry retries the failed items', () => {
      const view = show(err('download_failed'), batch(3, 1, 4, { onScreen: false }));
      expect(view.variant).toBe('transferRow');
      expect(view.primary).toMatchObject({ id: 'retryItems', label: 'Retry' });
      expect(view.haptic).toBeUndefined();
      expect(view.announcement).toBeUndefined();
    });
  });
});

// --- 8.8 ----------------------------------------------------------------------------------------

describe('8.8 Partial batches', () => {
  it('notice: warning, circle-alert, title only, "Saved 3 of 4 · 1 couldn\'t download" when every failure was a download', () => {
    const view = show(err('download_failed'), batch(3, 1, 4, { failedWhile: 'download' }));
    expect(view).toMatchObject({ variant: 'notice', tone: 'warning', icon: 'circle-alert', title: "Saved 3 of 4 · 1 couldn't download" });
    expect(view.body).toBeUndefined();
    expect(view.kept).toBeUndefined();
  });

  it('"Saved 3 of 4 · 1 couldn\'t be saved" when any failure happened while saving', () => {
    expect(show(err('save_failed'), batch(3, 1, 4, { failedWhile: 'save' })).title).toBe("Saved 3 of 4 · 1 couldn't be saved");
  });

  it('primary: Retry 1 item or Retry 2 items, retrying only the failed items, with start', () => {
    expect(show(err('download_failed'), batch(3, 1, 4)).primary).toEqual({
      id: 'retryItems',
      label: 'Retry 1 item',
      icon: 'rotate-ccw',
      haptic: 'start',
    });
    expect(show(err('download_failed'), batch(2, 2, 4)).primary?.label).toBe('Retry 2 items');
  });

  it('side slot: Dismiss ×, which goes to done and keeps the saves', () => {
    expect(show(err('download_failed'), batch(3, 1, 4)).dismiss).toEqual({ id: 'dismiss', label: 'Dismiss', icon: 'x', haptic: 'tap' });
  });

  it('haptic: warning', () => {
    expect(show(err('download_failed'), batch(3, 1, 4)).haptic).toBe('warning');
  });

  it('screen reader: "Saved 3 of 4. 1 couldn\'t download."', () => {
    const view = show(err('download_failed'), batch(3, 1, 4));
    expect(view.announcement).toBe("Saved 3 of 4. 1 couldn't download.");
    expect(view.accessibilityLabel).toBe(view.announcement);
    expect(show(err('save_failed'), batch(3, 1, 4, { failedWhile: 'save' })).announcement).toBe("Saved 3 of 4. 1 couldn't be saved.");
  });

  it('counts of 1000 or more use thousands separators', () => {
    expect(show(err('download_failed'), batch(1204, 2, 1206)).title).toBe("Saved 1,204 of 1,206 · 2 couldn't download");
  });

  it('a batch where nothing saved is not partial: the 8.7 notice for its first failure, with Retry', () => {
    const view = show(err('download_failed'), batch(0, 4, 4, { received: 0 }));
    expect(view).toMatchObject({ title: "Couldn't start the download", primary: { id: 'retry', label: 'Retry' } });
    // Not Share instead: the share sheet takes one file, and the batch's Retry saves every item again from its kept file.
    expect(show(err('save_failed'), batch(0, 4, 4))).toMatchObject({
      title: "Couldn't save to Photos",
      body: 'The items are safe in your Library.',
      primary: { id: 'retry', label: 'Retry', icon: 'rotate-ccw', haptic: 'start' },
      kept: 1,
    });
    expect(show(err('save_failed'), batch(0, 4, 4, { onScreen: false })).primary).toEqual({
      id: 'retry',
      label: 'Retry',
      icon: 'rotate-ccw',
      haptic: 'start',
    });
  });

  it('storage_full and permission_denied stop the whole batch and are never partial', () => {
    expect(show(err('storage_full'), batch(2, 2, 4, { space: { fits: false, shortfall: 64 * MB } }))).toMatchObject({
      tone: 'warning',
      title: 'Not enough space',
      body: 'Saved 2 of 4. Free up about 64 MB more.',
    });
    expect(show(err('permission_denied', { detail: 'blocked' }), batch(2, 2, 4))).toMatchObject({
      title: "X Video can't add to Photos",
      primary: { id: 'openSettings' },
    });
  });
});

// --- 8.9 ----------------------------------------------------------------------------------------

describe('8.9 Library, Player and app-level errors', () => {
  it('Save to Photos Again, access is off: lock toast "Allow Photos access to save", Open Settings, 5000, warning', () => {
    const view = show(err('permission_denied', { detail: 'blocked' }), library({ action: 'saveAgain' }));
    expect(view).toEqual({
      variant: 'toast',
      tone: 'neutral',
      icon: 'lock',
      title: 'Allow Photos access to save',
      primary: { id: 'openSettings', label: 'Open Settings', haptic: 'tap' },
      retry: { when: 'never' },
      haptic: 'warning',
      announcement: 'Allow Photos access to save',
      duration: 5000,
    });
    expect(show(err('permission_denied'), library({ platform: 'android' })).title).toBe('Allow storage access to save');
  });

  it('Save to Photos Again, Photos refused the file: "Couldn\'t save to Photos", Share instead, 5000, error', () => {
    expect(show(err('save_failed'), library())).toMatchObject({
      variant: 'toast',
      icon: 'triangle-alert',
      title: "Couldn't save to Photos",
      primary: { id: 'shareInstead', label: 'Share instead' },
      duration: 5000,
      haptic: 'error',
    });
    expect(show(err('save_failed'), library({ platform: 'android' })).title).toBe("Couldn't save to Gallery");
  });

  it('Save to Photos Again, or a re-download, not enough space: "Not enough space to save", Manage storage, 5000, warning', () => {
    for (const action of ['saveAgain', 'redownload', 'bulkSave'] as const) {
      expect(show(err('storage_full'), library({ action }))).toMatchObject({
        variant: 'toast',
        icon: 'hard-drive',
        title: 'Not enough space to save',
        primary: { id: 'manageStorage', label: 'Manage storage' },
        duration: 5000,
        haptic: 'warning',
      });
    }
  });

  it("a re-download that fails for a reason that won't change: row line 3, then a toast with the error's title and Open in X", async () => {
    const protectedPost = await mockError('4100');
    const view = show(protectedPost, library({ action: 'redownload' }));
    expect(view).toMatchObject({
      variant: 'libraryRow',
      icon: 'circle-alert',
      title: "Couldn't download · Tap to retry",
      primary: { id: 'showToast' },
      retry: { when: 'never' },
    });
    expect(view.haptic).toBeUndefined();
    expect(view.toast).toMatchObject({
      variant: 'toast',
      title: 'These posts are protected',
      primary: { id: 'openInX', label: 'Open in X', url: POST_URL, haptic: 'tap' },
      duration: 5000,
    });
    expect(view.toast?.haptic).toBeUndefined();
    expect(show(err('not_found'), library({ action: 'redownload' })).toast?.title).toBe("This post doesn't exist anymore");
    expect(show(err('no_media', { noMediaKind: 'space' }), library({ action: 'redownload' })).toast?.title).toBe("Spaces can't be saved");
  });

  it('a re-download that fails for any other reason: row line 3, a tap retries, error', () => {
    const view = show(err('network'), library({ action: 'redownload' }));
    expect(view).toMatchObject({
      variant: 'libraryRow',
      icon: 'circle-alert',
      title: "Couldn't download · Tap to retry",
      primary: { id: 'retry' },
      haptic: 'error',
    });
    expect(view.toast).toBeUndefined();
  });

  it('a re-download while offline: "Waiting for connection", starting by itself on reconnect, no haptic', () => {
    expect(show(err('offline'), library({ action: 'redownload' }))).toEqual({
      variant: 'libraryRow',
      tone: 'neutral',
      title: 'Waiting for connection',
      retry: { when: 'reconnect', afterMs: 500 },
    });
  });

  it('the file won\'t play: the Player state "Can\'t play this file", Download again', () => {
    expect(show({ problem: 'unplayable' }, { phase: 'player', platform: 'ios' })).toEqual({
      variant: 'player',
      tone: 'neutral',
      icon: 'circle-alert',
      title: "Can't play this file",
      body: 'It may be damaged. Download it again to replace it.',
      primary: { id: 'downloadAgain', label: 'Download again', icon: 'cloud-download' },
      retry: { when: 'never' },
    });
  });

  it('the file is gone: the Player state "This file was removed", Download again', () => {
    expect(show({ problem: 'fileRemoved' }, { phase: 'player', platform: 'android' })).toMatchObject({
      variant: 'player',
      icon: 'cloud-download',
      title: 'This file was removed',
      body: "It's still in your history. Download it again to watch.",
      primary: { id: 'downloadAgain', label: 'Download again' },
    });
  });

  it.each([
    { problem: 'itemMissing', text: "That item isn't in your Library anymore" },
    { problem: 'linkFailed', text: "Couldn't open the link" },
    { problem: 'shareUnavailable', text: "Sharing isn't available here" },
  ] as const)('$problem: a 2500 ms toast without icon, action or haptic', ({ problem, text }) => {
    expect(show({ problem }, { phase: 'app', platform: 'ios' })).toEqual({
      variant: 'toast',
      tone: 'neutral',
      icon: undefined,
      title: text,
      primary: undefined,
      retry: { when: 'never' },
      haptic: undefined,
      announcement: text,
      duration: 2500,
    });
  });

  it('bulk Save to Photos, some items refused: "Saved 3 of 4 to Photos", 2500, warning', () => {
    const view = show(err('save_failed'), library({ action: 'bulkSave', saved: 3, total: 4 }));
    expect(view).toMatchObject({
      variant: 'toast',
      icon: 'triangle-alert',
      title: 'Saved 3 of 4 to Photos',
      duration: 2500,
      haptic: 'warning',
    });
    expect(view.primary).toBeUndefined();
    expect(show(err('save_failed'), library({ action: 'bulkSave', saved: 3, total: 4, platform: 'android' })).title).toBe(
      'Saved 3 of 4 to Gallery',
    );
  });

  it('bulk Save to Photos, none of several saved: "Couldn\'t save to Photos" without Share instead, which takes one file', () => {
    const view = show(err('save_failed'), library({ action: 'bulkSave', saved: 0, total: 4 }));
    expect(view).toMatchObject({
      variant: 'toast',
      icon: 'triangle-alert',
      title: "Couldn't save to Photos",
      duration: 2500,
      haptic: 'error',
    });
    expect(view.primary).toBeUndefined();
    // One selected item can still go to the share sheet.
    expect(show(err('save_failed'), library({ action: 'bulkSave', saved: 0, total: 1 })).primary).toMatchObject({ id: 'shareInstead' });
  });

  it('the Library can\'t be read: "Couldn\'t open your Library", Try again, and every delete waits', () => {
    const problem: AppProblem = { problem: 'loadFailed', loadError: 'unreadable' };
    expect(show(problem, library())).toEqual({
      variant: 'loadCard',
      tone: 'neutral',
      icon: 'circle-alert',
      title: "Couldn't open your Library",
      body: 'Your saved files are still on this phone. Try again, or restart X Video.',
      primary: { id: 'retryLoad', label: 'Try again' },
      retry: { when: 'never' },
      accessibilityLabel: "Couldn't open your Library. Your saved files are still on this phone. Try again, or restart X Video.",
      actionsHint: 'Available once your Library opens',
    });
  });

  it('the Library was saved by a newer X Video: Check for updates, no Try again', () => {
    const view = show({ problem: 'loadFailed', loadError: 'newer' }, library({ repository: REPOSITORY }));
    expect(view).toMatchObject({
      variant: 'loadCard',
      icon: 'circle-alert',
      title: 'Your Library needs a newer X Video',
      body: "A newer version of X Video saved it, and it's safe on this phone. Until you update, new saves stay in the Library only until X Video closes.",
      primary: { id: 'checkUpdates', label: 'Check for updates', url: `${REPOSITORY}/releases/latest` },
      actionsHint: 'Available once your Library opens',
    });
    expect(view.haptic).toBeUndefined();
  });

  it('the Library started over: an `info` card with no title, × Dismiss, read as its body', () => {
    for (const platform of SIDES) {
      const view = show({ problem: 'libraryReset' }, { phase: 'library', platform });
      const gallery = platform === 'ios' ? 'Photos' : 'Gallery';
      expect(view).toEqual({
        variant: 'resetCard',
        tone: 'neutral',
        icon: 'info',
        body: `Your Library couldn't be read, so X Video started a new one. Files in ${gallery} aren't affected.`,
        dismiss: { id: 'dismiss', label: 'Dismiss' },
        retry: { when: 'never' },
        accessibilityLabel: view.body,
      });
    }
  });

  it("Settings can't be read: an `info` load card, Try again", () => {
    expect(show({ problem: 'loadFailed', loadError: 'unreadable' }, { phase: 'settings', platform: 'ios' })).toMatchObject({
      variant: 'loadCard',
      icon: 'info',
      title: "Couldn't load your settings",
      body: "X Video is using the defaults. Changes won't be kept until they load.",
      primary: { id: 'retryLoad', label: 'Try again' },
    });
  });

  it('Settings were saved by a newer X Video: Check for updates', () => {
    const view = show({ problem: 'loadFailed', loadError: 'newer' }, { phase: 'settings', platform: 'ios', repository: REPOSITORY });
    expect(view).toMatchObject({
      variant: 'loadCard',
      icon: 'info',
      title: 'Your settings need a newer X Video',
      body: "A newer version of X Video saved them. Until you update, X Video uses the defaults and doesn't save changes.",
      primary: { id: 'checkUpdates', label: 'Check for updates', url: `${REPOSITORY}/releases/latest` },
    });
    expect(view.actionsHint).toBeUndefined();
  });

  it('load cards, Player states and rows play no haptic', () => {
    const problems: AppProblem[] = [
      { problem: 'loadFailed', loadError: 'unreadable' },
      { problem: 'loadFailed', loadError: 'newer' },
      { problem: 'libraryReset' },
      { problem: 'unplayable' },
      { problem: 'fileRemoved' },
    ];
    for (const problem of problems) expect(show(problem, library()).haptic).toBeUndefined();
  });
});

// --- 8.10 ---------------------------------------------------------------------------------------

describe('8.10 Cancellation', () => {
  it('`cancelled` is never shown, in any phase', () => {
    const contexts: ErrorContext[] = [
      resolve(),
      typing(parseInput('hello')),
      transfer('video'),
      batch(2, 2, 4),
      library({ action: 'redownload' }),
      { phase: 'settings', platform: 'ios' },
      { phase: 'player', platform: 'android' },
      { phase: 'app', platform: 'ios' },
    ];
    for (const context of contexts) expect(errorView(err('cancelled'), context)).toBeNull();
  });
});

// --- Every output ---------------------------------------------------------------------------------

describe('every view', () => {
  it('shows no engine message or detail', () => {
    const codes: EngineErrorCode[] = ['not_found', 'rate_limited', 'offline', 'network', 'x_changed', 'unknown', 'unavailable', 'no_media'];
    const contexts: ErrorContext[] = [resolve(), transfer('video', { received: 1 }), batch(1, 1, 2), library({ action: 'redownload' })];
    for (const code of codes) {
      const error = new EngineError(code, 'ENGINE MESSAGE', {
        detail: 'ENGINE DETAIL',
        xReason: 'This Post is unavailable in Germany for legal reasons.',
      });
      for (const context of contexts) {
        for (const text of texts(show(error, context))) expect(text).not.toMatch(/ENGINE/);
      }
    }
  });
});
