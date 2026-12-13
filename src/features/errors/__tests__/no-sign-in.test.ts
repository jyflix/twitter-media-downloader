/**
 * Step 2 of the copy test (docs/DESIGN.md 8.3.4): errorView() for every code, reason and kind, on both platforms, for
 * every condition of 8.2–8.9, with every output string checked against FORBIDDEN_COPY (hard rule 1). The xReason
 * inputs are the tombstone fixtures and the synthetic list of step 3.
 */
import { describe, expect, it } from 'vitest';

import { forbiddenWords, type Side } from '@/copy';
import {
  EngineError,
  type EngineErrorCode,
  type ErrorPreview,
  type MediaType,
  type NoMediaKind,
  normalizePost,
  type ParsedInput,
  parseInput,
  type UnavailableReason,
  type XOtherKind,
} from '@/engine';
import tombstoneAge from '@/engine/__fixtures__/tombstone-age-restricted.json';
import tombstoneDeleted from '@/engine/__fixtures__/tombstone-deleted.json';
import tombstoneOther from '@/engine/__fixtures__/tombstone-other.json';
import tombstoneProtected from '@/engine/__fixtures__/tombstone-protected.json';
import tombstoneSuspended from '@/engine/__fixtures__/tombstone-suspended.json';
import tombstoneViolated from '@/engine/__fixtures__/tombstone-violated.json';
import tombstoneWithheld from '@/engine/__fixtures__/tombstone-withheld.json';

import {
  type AppProblem,
  type ErrorContext,
  type ErrorInfo,
  type ErrorInput,
  type ErrorView,
  errorView,
  type SpaceInfo,
} from '../error-view';

const CODES: Record<EngineErrorCode, true> = {
  invalid_link: true,
  not_x_link: true,
  unsupported_x_link: true,
  not_found: true,
  unavailable: true,
  no_media: true,
  rate_limited: true,
  offline: true,
  network: true,
  x_changed: true,
  download_failed: true,
  storage_full: true,
  permission_denied: true,
  save_failed: true,
  cancelled: true,
  unknown: true,
};

const REASONS: Record<UnavailableReason, true> = {
  protected: true,
  suspended: true,
  age_restricted: true,
  sensitive: true,
  withheld: true,
  violated_rules: true,
  deleted: true,
  media_removed: true,
  other: true,
};

const KINDS: Record<NoMediaKind, true> = { text_only: true, broadcast: true, space: true, link_card: true, poll: true, stream_only: true };

const X_OTHER: Record<XOtherKind, true> = {
  profile: true,
  space: true,
  broadcast: true,
  list: true,
  community: true,
  search: true,
  hashtag: true,
  article: true,
  messages: true,
  home: true,
  other: true,
};

const keys = <K extends string>(record: Record<K, true>) => Object.keys(record) as K[];

const SIDES: Side[] = ['ios', 'android'];
const MEDIA: MediaType[] = ['video', 'gif', 'photo'];
const MB = 1_000_000;

/** 8.3.4 step 3's synthetic list. */
const SYNTHETIC = [
  "You're unable to view this Post because this account owner limits who can view their Posts. Learn more",
  'This Post is from an account that no longer exists. Learn more',
  "Age-restricted adult content. This content might not be appropriate for people under 18 years old. To view this media, you'll need to log in to X. Learn more",
  'Sign up for X to see this Post.',
  'Only approved followers can see this Post.',
  'Request to follow @nasa to see their Posts.',
  'You need to verify your age to view this content.',
  'This Post from @nasa has been withheld in Germany in response to a legal demand. Learn more',
  'This media has been disabled in response to a report by the copyright owner.',
];

function tombstoneText(raw: unknown): string | undefined {
  try {
    normalizePost(raw, '1');
  } catch (error) {
    if (error instanceof EngineError) return error.xReason;
  }
  throw new Error('expected a tombstone');
}

const X_REASONS = [
  undefined,
  ...SYNTHETIC,
  ...[tombstoneAge, tombstoneDeleted, tombstoneOther, tombstoneProtected, tombstoneSuspended, tombstoneViolated, tombstoneWithheld].map(
    tombstoneText,
  ),
];

const PREVIEW: ErrorPreview = { author: { name: 'NASA', handle: 'NASA', avatarShape: 'square' }, text: 'Liftoff!' };

const SPACES: (SpaceInfo | undefined)[] = [
  undefined,
  { fits: true, shortfall: 0 },
  { fits: false, shortfall: 200_000 },
  { fits: false, shortfall: 16.7 * MB },
  { fits: false, shortfall: 145.4 * MB, smaller: { label: '360p', shortSide: 360 } },
  { fits: false, shortfall: 2.4 * MB, smaller: { label: '' } },
];

const err = (code: EngineErrorCode, options: ConstructorParameters<typeof EngineError>[2] = {}) =>
  new EngineError(code, 'Never shown', options);

/** Every code, and each condition 8.2–8.9 tells apart. */
function everyError(): ErrorInput[] {
  const errors: ErrorInput[] = keys(CODES).map((code) => err(code));
  errors.push(
    err('not_found', { status: 404 }),
    err('network', { detail: 'timeout' }),
    err('network', { status: 503, detail: 'HTTP 503' }),
    err('download_failed', { status: 403 }),
    err('permission_denied', { detail: 'blocked' }),
    err('permission_denied', { detail: 'denied' }),
    err('not_x_link', { detail: 'https://t.co/ext → https://www.youtube.com/watch?v=1' }),
    err('not_x_link', { detail: 'https://t.co/ext → https://example.org/a' }),
    err('unsupported_x_link', { detail: 'https://t.co/profile → https://x.com/SpaceX' }),
  );
  for (const retryAfterMs of [undefined, 200, 24_000, 90_000, 165_000, 600_000])
    errors.push(err('rate_limited', { status: 429, retryAfterMs }));
  for (const unavailableReason of keys(REASONS)) {
    for (const xReason of X_REASONS) errors.push(err('unavailable', { unavailableReason, xReason }));
  }
  for (const noMediaKind of keys(KINDS)) {
    errors.push(
      err('no_media', { noMediaKind }),
      err('no_media', { noMediaKind, preview: PREVIEW }),
      err('unsupported_x_link', { noMediaKind }),
    );
  }
  for (const space of SPACES) {
    const job: ErrorInfo = { code: 'storage_full', space };
    errors.push(job);
  }
  const problems: AppProblem[] = [
    { problem: 'loadFailed', loadError: 'unreadable' },
    { problem: 'loadFailed', loadError: 'newer' },
    { problem: 'libraryReset' },
    { problem: 'unplayable' },
    { problem: 'fileRemoved' },
    { problem: 'itemMissing' },
    { problem: 'linkFailed' },
    { problem: 'shareUnavailable' },
  ];
  return [...errors, ...problems];
}

const INPUTS: (ParsedInput | undefined)[] = [
  undefined,
  { kind: 'empty' },
  { kind: 'invalid' },
  parseInput('hello world'),
  parseInput('https://x.com/nasa/status/20'),
  parseInput('https://t.co/ext'),
  parseInput('https://youtu.be/abc'),
  parseInput('https://example.org/a'),
  ...keys(X_OTHER).map((what): ParsedInput => ({ kind: 'x_other', what, url: `https://x.com/${what}` })),
];

/** Every context errorView() reads, on both platforms. */
function everyContext(): ErrorContext[] {
  const contexts: ErrorContext[] = [];
  for (const platform of SIDES) {
    const base = { platform, repository: 'https://github.com/jyflix/x-insta-video-downloader', postUrl: 'https://x.com/nasa/status/20' };
    for (const via of ['typed', 'pasted', 'shared'] as const) {
      for (const input of INPUTS) {
        contexts.push({ ...base, phase: 'resolve', via, input });
      }
      contexts.push(
        { ...base, phase: 'resolve', via, shortLink: true, input: parseInput('https://t.co/broken') },
        { ...base, phase: 'resolve', via, quiet: true, autoRetries: 3, remainingMs: 0 },
        { ...base, phase: 'resolve', via, autoRetries: 1, remainingMs: 12_345 },
        { ...base, phase: 'resolve', via, target: { kind: 'x_other', what: 'article', url: 'https://x.com/i/article/1' } },
        {
          ...base,
          phase: 'resolve',
          via,
          target: { kind: 'other_site', site: 'Instagram', host: 'instagram.com', url: 'https://instagram.com/p/1' },
        },
      );
    }
    for (const input of INPUTS) {
      if (!input) continue;
      contexts.push(
        { ...base, phase: 'input', input },
        { ...base, phase: 'input', input, submitted: true },
        { ...base, phase: 'input', input, clipboard: 'read' },
        { ...base, phase: 'input', input, clipboard: 'unreadable' },
      );
    }
    for (const onScreen of [true, false]) {
      for (const media of MEDIA) {
        for (const space of SPACES) {
          contexts.push({ ...base, phase: 'transfer', media, onScreen, space, libraryBytes: 300 * MB });
        }
        contexts.push(
          { ...base, phase: 'transfer', media, onScreen, received: 0 },
          { ...base, phase: 'transfer', media, onScreen, received: 14.9 * MB, progress: 0.62, kept: 0.62 },
          { ...base, phase: 'transfer', media, onScreen, kept: 1, canAskAgain: true },
          { ...base, phase: 'transfer', media, onScreen, kept: 1, canAskAgain: false, quiet: true },
        );
      }
      for (const [saved, failed, total] of [
        [0, 4, 4],
        [3, 1, 4],
        [2, 2, 4],
        [1204, 2, 1206],
      ]) {
        for (const failedWhile of ['download', 'save'] as const) {
          contexts.push(
            { ...base, phase: 'batch', saved, failed, total, failedWhile, onScreen, received: 21.4 * MB, progress: 21.4 / 118 },
            {
              ...base,
              phase: 'batch',
              saved,
              failed,
              total,
              failedWhile,
              onScreen,
              space: { fits: false, shortfall: 64 * MB },
              libraryBytes: 10 * MB,
            },
          );
        }
      }
    }
    for (const action of [undefined, 'saveAgain', 'bulkSave', 'redownload'] as const) {
      contexts.push({ ...base, phase: 'library', action }, { ...base, phase: 'library', action, saved: 3, total: 4 });
    }
    contexts.push({ ...base, phase: 'settings' }, { ...base, phase: 'player' }, { ...base, phase: 'app' });
  }
  return contexts;
}

/** Every string a view shows or speaks: title, body, caption, actions with their accessibility text, announcement, From X. */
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
    view.preview?.text,
    ...actions.flatMap((action) => [action?.label, action?.accessibilityLabel, action?.accessibilityHint]),
    ...(view.toast ? texts(view.toast) : []),
  ].filter((text): text is string => text !== undefined);
}

function urls(view: ErrorView): string[] {
  const actions = [view.primary, view.secondary, view.dismiss, view.toast?.primary];
  return actions.flatMap((action) => (action?.url === undefined ? [] : [action.url]));
}

describe('8.3.4 step 2: every rendered error obeys the no-sign-in rule', () => {
  const errors = everyError();
  const contexts = everyContext();

  it('covers every code, reason, kind and X page', () => {
    const covered = errors.filter((error): error is ErrorInfo => 'code' in error);
    expect(new Set(covered.map((error) => error.code))).toEqual(new Set(keys(CODES)));
    expect(new Set(covered.map((error) => error.unavailableReason).filter(Boolean))).toEqual(new Set(keys(REASONS)));
    expect(new Set(covered.map((error) => error.noMediaKind).filter(Boolean))).toEqual(new Set(keys(KINDS)));
    expect(contexts.length).toBeGreaterThan(300);
  });

  it('no output string matches FORBIDDEN_COPY', () => {
    const seen = new Map<string, string>();
    let views = 0;
    for (const context of contexts) {
      for (const error of errors) {
        const view = errorView(error, context);
        if (!view) continue;
        views += 1;
        for (const text of texts(view)) {
          if (!seen.has(text)) seen.set(text, `${JSON.stringify(error)} in ${JSON.stringify(context)}`);
        }
      }
    }
    expect(views).toBeGreaterThan(10_000);
    // Errors only quote the preview of a no_media post, which is the post's own text and not copy.
    const failures = [...seen]
      .filter(([text]) => text !== PREVIEW.text)
      .flatMap(([text, source]) => {
        const words = forbiddenWords(text);
        return words.length > 0 ? [`"${text}" (${words.join(', ')}) from ${source}`] : [];
      });
    expect(failures).toEqual([]);
    // Every string is real copy: no leftover {placeholder}, no undefined, no empty line.
    for (const text of seen.keys()) {
      expect(text).not.toMatch(/\{\w+\}|undefined|NaN/);
      expect(text.trim()).not.toBe('');
    }
  });

  it('no action opens a page that asks for an account', () => {
    for (const context of contexts) {
      for (const error of errors) {
        const view = errorView(error, context);
        if (!view) continue;
        for (const url of urls(view)) expect(url).not.toMatch(/\/issues\/new|log-?in|sign-?in|sign-?up|account|session/i);
      }
    }
  });
});
