/**
 * t(), tp() and copyFor(): platform sides, placeholders, plural forms, and the compile-time checks on keys and
 * params (the @ts-expect-error lines are verified by `tsc --noEmit`). Expected texts come from the examples in
 * DESIGN.md 10.2, 10.3, 10.4 and 12.5.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { currentSide as androidSide } from '../side.android';
import { currentSide as iosSide } from '../side.ios';
import { copyFor, t, tp } from '../t';

const ios = copyFor('ios');
const android = copyFor('android');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('copyFor(side).t', () => {
  it('picks the side of a platform pair', () => {
    expect(ios.t('dock.caption.idle')).toBe("Copy a post's link in X, then tap Paste");
    expect(android.t('dock.caption.idle')).toBe("Copy a post's link in X, then tap Paste link");
    expect(ios.t('toast.savedToPhotos')).toBe('Saved to Photos');
    expect(android.t('toast.savedToPhotos')).toBe('Saved to Gallery');
    expect(ios.t('library.menu.openPost')).toBe('Open Post in X');
    expect(android.t('library.menu.openPost')).toBe('Open post in X');
  });

  it('gives plain strings to both sides', () => {
    expect(ios.t('save.tab')).toBe('Save');
    expect(android.t('save.tab')).toBe('Save');
    expect(android.t('library.filter.photos')).toBe('Photos');
  });

  it('fills placeholders', () => {
    expect(ios.t('post.handleTime', { handle: 'nasa', time: '2h' })).toBe('@nasa · 2h');
    expect(ios.t('dock.caption.selected', { selected: '4', total: '4', size: '~118 MB' })).toBe('4 of 4 selected · ~118 MB');
    expect(ios.t('dock.caption.video', { quality: ios.t('dock.caption.qualityBest') })).toBe('Best quality · Saves to Photos');
    expect(android.t('dock.caption.video', { quality: '720p' })).toBe('720p · Saves to Gallery');
    expect(ios.t('progress.caption.batch', { pair: '54.2 of 118 MB', speed: '3.1 MB/s', eta: '21 s left' })).toBe(
      '54.2 of 118 MB · 3.1 MB/s · 21 s left',
    );
    expect(ios.t('progress.caption.paused', { percent: '62%', pair: '14.9 of 24.0 MB' })).toBe('Paused at 62% · 14.9 of 24.0 MB');
    expect(ios.t('error.storage.body.batchSome', { saved: '2', total: '4', size: '64 MB' })).toBe(
      'Saved 2 of 4. Free up about 64 MB more.',
    );
    expect(ios.t('error.rateLimited.retryNow', { countdown: '0:24' })).toBe('Retry now · 0:24');
    expect(ios.t('quality.row.detail', { width: '1920', height: '1080', bitrate: '2.2 Mbps' })).toBe('1920 × 1080 · 2.2 Mbps');
    expect(ios.t('settings.version.value', { version: '1.0.0', build: '1000000' })).toBe('1.0.0 (1000000)');
    expect(ios.t('library.noResults.title', { query: 'launch' })).toBe('No matches for “launch”');
    expect(ios.t('details.value.author', { name: 'NASA', handle: 'nasa' })).toBe('NASA (@nasa)');
    expect(ios.t('a11y.onboarding.step', { index: '1', text: ios.t('onboarding.step1') })).toBe('Step 1 of 3. In X, tap Share on a post.');
  });

  it('composes the labels 10.3 and 10.4 describe', () => {
    const suffix = (size: string) => ios.t('dock.primary.sizeSuffix', { size });
    expect(ios.tp('dock.primary.saveVideo', 1) + suffix('24 MB')).toBe('Save video · 24 MB');
    expect(ios.tp('dock.primary.saveVideo', 4) + suffix('~118 MB')).toBe('Save 4 videos · ~118 MB');
    expect(ios.t('dock.primary.saveItems', { count: '3' }) + suffix('~41 MB')).toBe('Save 3 items · ~41 MB');
    expect(ios.t('dock.primary.saveAgain') + suffix('24 MB')).toBe('Save again · 24 MB');
    expect(ios.t('a11y.dock.saveSize', { action: ios.tp('dock.primary.saveVideo', 1), size: 'about 24 megabytes' })).toBe(
      'Save video, about 24 megabytes',
    );
    expect(ios.t('a11y.dock.postReady', { name: 'NASA', action: 'Save video, about 24 megabytes' })).toBe(
      'Post ready. NASA. Save video, about 24 megabytes.',
    );
    expect(
      ios.t('a11y.post.header', {
        name: 'NASA',
        badge: ios.t('a11y.post.badgeVerified'),
        handle: 'nasa',
        time: '2 hours ago',
        text: 'Liftoff!',
      }),
    ).toBe('NASA, verified, at nasa, 2 hours ago. Liftoff!');
    expect(
      ios.t('a11y.post.stats', { likes: ios.tp('a11y.post.likes', 33_700), replies: ios.tp('a11y.post.replies', 1_200), date: 'March 3' }),
    ).toBe('33,700 likes, 1,200 replies, posted March 3');
    expect(
      ios.t('library.row.meta.video', { quality: '1080p', size: '24 MB' }) + ios.t('library.row.meta.position', { index: '2', total: '4' }),
    ).toBe('Video · 1080p · 24 MB · 2 of 4');
    expect(ios.t('library.row.fileRemoved') + ios.t('library.row.downloadAgain')).toBe('File removed · Tap to download again');
    expect(android.t('success.notice.photos', { size: '24 MB' })).toBe('Saved to Gallery · 24 MB');
    expect(
      ios.t('a11y.library.row', {
        media: 'Video, 1 minute 27 seconds',
        name: 'NASA',
        time: '2 hours ago',
        snippet: 'Liftoff! Watch the full launch…',
        size: '24 megabytes',
        inPhotos: ios.t('a11y.library.inPhotos'),
      }),
    ).toBe('Video, 1 minute 27 seconds, by NASA, 2 hours ago. Liftoff! Watch the full launch… 24 megabytes, saved to Photos.');
  });

  it('builds the 10.2 input hints', () => {
    const notPost = (thing: string) => ios.t('input.hint.notPost', { thing });
    expect(notPost(ios.t('input.thing.profile'))).toBe("That's a profile, not a post");
    expect(notPost(ios.t('input.thing.hashtag'))).toBe("That's a hashtag page, not a post");
    expect(notPost(ios.t('input.thing.messages'))).toBe("That's Messages, not a post");
    expect(notPost(ios.t('input.thing.home'))).toBe("That's X's home page, not a post");
    expect(notPost(ios.t('input.thing.other'))).toBe("That's an X page, not a post");
    expect(ios.t('input.hint.otherSite', { site: 'YouTube' })).toBe("X Video can't open YouTube links");
    expect(ios.t('error.notPost.body', { thing: ios.t('input.thing.profile') })).toBe('It opens a profile. Try a link to a post instead.');
  });

  it('speaks the 12.5 progress lines', () => {
    expect(ios.t('a11y.progress.video')).toBe('Downloading video');
    expect(ios.t('a11y.progress.items', { count: '4' })).toBe('Saving 4 items');
    expect(ios.t('a11y.progress.milestone', { percent: '50' })).toBe('50 percent');
    expect(ios.t('a11y.progress.milestoneBatch', { percent: '50', saved: '2', total: '4' })).toBe('50 percent, 2 of 4 saved');
    expect(ios.t('a11y.progress.stalled')).toBe('Waiting for X');
    expect(ios.t('a11y.progress.resumed')).toBe('Download resumed');
    expect(ios.t('a11y.progress.saving')).toBe('Saving to Photos');
    expect(android.t('a11y.progress.saving')).toBe('Saving to Gallery');
    expect(ios.t('a11y.progress.savingLibrary')).toBe('Saving to Library');
    expect(ios.t('a11y.success.photos')).toBe('Saved to Photos');
    expect(android.t('a11y.success.photos')).toBe('Saved to Gallery');
  });

  it('inserts values as typed: no second pass, no replacement patterns', () => {
    expect(ios.t('library.noResults.title', { query: '{size}' })).toBe('No matches for “{size}”');
    expect(ios.t('post.handleTime', { handle: "$&$'", time: '$1' })).toBe("@$&$' · $1");
  });

  it("reads the What's new entries by their numeric keys", () => {
    expect(ios.t('settings.whatsNew.v1_0_0.1')).toBe('Save videos, GIFs and photos from public posts on X.');
    expect(ios.t('settings.whatsNew.v1_0_0.5')).toBe("Downloads pause when you're offline and continue when you're back.");
  });
});

describe('copyFor(side).tp', () => {
  it('uses the one form only for exactly 1', () => {
    expect(ios.tp('library.summary', 1, { size: '24 MB' })).toBe('1 item · 24 MB on this phone');
    expect(ios.tp('library.summary', 2, { size: '48 MB' })).toBe('2 items · 48 MB on this phone');
    expect(ios.tp('library.summaryNoFiles', 0)).toBe('0 items · no files on this phone');
    expect(ios.tp('error.action.retryItems', 1)).toBe('Retry 1 item');
    expect(ios.tp('error.action.retryItems', 2)).toBe('Retry 2 items');
    expect(ios.tp('a11y.dock.cancel', 1)).toBe('Cancel download');
    expect(ios.tp('a11y.dock.cancel', 3)).toBe('Cancel downloads');
    expect(ios.tp('transfers.pill.failed', 1)).toBe('1 save failed · Review');
    expect(ios.tp('quality.subtitle.selected', 3)).toBe('3 videos selected');
  });

  it('writes {count} with thousands separators (formatInteger, 9.4)', () => {
    expect(ios.tp('library.summary', 128, { size: '3.4 GB' })).toBe('128 items · 3.4 GB on this phone');
    expect(ios.tp('library.summary', 1204, { size: '3.4 GB' })).toBe('1,204 items · 3.4 GB on this phone');
    expect(ios.tp('a11y.post.likes', 1_234_567)).toBe('1,234,567 likes');
    expect(ios.tp('a11y.post.likes', 999)).toBe('999 likes');
    expect(ios.tp('a11y.post.likes', 1000)).toBe('1,000 likes');
  });

  it('fills the other placeholders of either form', () => {
    expect(ios.tp('transfers.card.header', 1, { handle: 'nasa' })).toBe('@nasa · 1 item');
    expect(ios.tp('transfers.card.header', 4, { handle: 'nasa' })).toBe('@nasa · 4 items');
    expect(ios.tp('transfers.doneRow', 4, { savedAgo: 'Saved 2 min ago' })).toBe('4 items · Saved 2 min ago');
    expect(ios.tp('a11y.pill.saving', 1, { type: 'video', percent: '62' })).toBe('Transfers: saving video, 62 percent. Opens transfers.');
    expect(ios.tp('a11y.pill.saving', 3, { type: 'video', percent: '46' })).toBe('Transfers: saving 3 items, 46 percent. Opens transfers.');
    expect(ios.tp('a11y.card.header', 1, { handle: 'nasa', percent: '46' })).toBe('Saving 1 item from at nasa, 46 percent');
    expect(ios.tp('a11y.card.header', 4, { handle: 'nasa', percent: '46' })).toBe('Saving 4 items from at nasa, 46 percent');
    expect(ios.tp('toast.canceledItemsSaved', 1, { saved: '3' })).toBe('Canceled 1 item · 3 saved');
    expect(ios.tp('toast.canceledItemsSaved', 2, { saved: '2' })).toBe('Canceled 2 items · 2 saved');
  });

  it('counts seconds and canceled items in the singular at 1 (8.2, 8.10)', () => {
    for (const side of [ios, android]) {
      expect(side.tp('a11y.dock.retryIn', 1)).toBe('Tries again by itself in 1 second');
      expect(side.tp('a11y.dock.retryIn', 2)).toBe('Tries again by itself in 2 seconds');
      expect(side.tp('a11y.dock.retryIn', 24)).toBe('Tries again by itself in 24 seconds');
      expect(side.tp('a11y.dock.retryIn', 90)).toBe('Tries again by itself in 90 seconds');
      expect(side.tp('toast.canceledItems', 1)).toBe('Canceled 1 item');
      expect(side.tp('toast.canceledItems', 3)).toBe('Canceled 3 items');
    }
  });
});

describe('t() and tp() follow the running platform', () => {
  const IPHONE =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const IPAD =
    'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const PIXEL = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

  it('use the iOS side on web when the user agent names an iPhone or iPad (11.14)', () => {
    vi.stubGlobal('navigator', { userAgent: IPHONE });
    expect(t('toast.saveFailed')).toBe("Couldn't save to Photos");
    expect(tp('transfers.pill.ready', 2)).toBe('2 downloads ready · Save');
    vi.stubGlobal('navigator', { userAgent: IPAD });
    expect(t('details.label.inPhotos')).toBe('In Photos');
  });

  it('use the Android side on web for any other user agent, and without one', () => {
    vi.stubGlobal('navigator', { userAgent: PIXEL });
    expect(t('toast.saveFailed')).toBe("Couldn't save to Gallery");
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)' });
    expect(t('details.label.inPhotos')).toBe('In Gallery');
    vi.stubGlobal('navigator', undefined);
    expect(t('onboarding.step3')).toBe('It lands in Gallery');
  });

  it('use the build platform on iOS and Android (side.ios.ts, side.android.ts)', () => {
    expect(iosSide()).toBe('ios');
    expect(androidSide()).toBe('android');
  });
});

describe('keys and params the compiler rejects', () => {
  it('also fail at runtime when a cast forces them through', () => {
    // @ts-expect-error not a key
    expect(() => ios.t('save.nope')).toThrow('Unknown copy key "save.nope"');
    // @ts-expect-error a group, not a string
    expect(() => ios.t('save.header')).toThrow('Unknown copy key "save.header"');
    // @ts-expect-error plural pairs go through tp()
    expect(() => ios.t('library.summary', { size: '1 MB' })).toThrow('use tp()');
    // @ts-expect-error a string, not a plural pair
    expect(() => ios.tp('save.tab', 2)).toThrow('use t()');
    // @ts-expect-error the seconds are a count now: tp('a11y.dock.retryIn', seconds)
    expect(() => ios.t('a11y.dock.retryIn', { seconds: '24' })).toThrow('use tp()');
    expect(() => (t as (key: string) => string)('nope')).toThrow('Unknown copy key "nope"');
    expect(() => (tp as (key: string, count: number) => string)('nope', 1)).toThrow('Unknown copy key "nope"');
  });

  it('reject missing, unknown and unformatted params', () => {
    // @ts-expect-error {time} is missing
    expect(ios.t('post.handleTime', { handle: 'nasa' })).toBe('@nasa · {time}');
    // @ts-expect-error the params are missing
    expect(ios.t('post.handleTime')).toBe('@{handle} · {time}');
    // @ts-expect-error {size} isn't a placeholder of this key
    expect(ios.t('save.tab', { size: '1 MB' })).toBe('Save');
    // @ts-expect-error placeholders take formatted text, not numbers
    expect(ios.t('player.counter', { index: 2, total: '4' })).toBe('{index} of 4');
    // @ts-expect-error tp() writes {count} itself
    expect(ios.tp('library.summary', 2, { size: '1 MB', count: '9' })).toBe('2 items · 1 MB on this phone');
    // @ts-expect-error {handle} is missing
    expect(ios.tp('transfers.card.header', 2)).toBe('@{handle} · 2 items');
  });
});
