/**
 * The PostCard's `•••` menu on Save (src/features/save/screen/post-menu.ts) against docs/DESIGN.md 6.7 and 11.4: what
 * each item does, and that Android 13+ confirms copies itself.
 */
import { describe, expect, it } from 'vitest';

import { menuEffect, showsCopyToast } from '../post-menu';

const post = { url: 'https://x.com/nasa/status/1867000000000004512', text: 'Liftoff!' };

describe('menuEffect', () => {
  it('opens, copies or shares the post', () => {
    expect(menuEffect('openInX', post)).toEqual({ kind: 'open', url: post.url });
    expect(menuEffect('copyLink', post)).toEqual({ kind: 'copy', text: post.url, what: 'link' });
    expect(menuEffect('copyText', post)).toEqual({ kind: 'copy', text: 'Liftoff!', what: 'text' });
    expect(menuEffect('shareLink', post)).toEqual({ kind: 'share', url: post.url });
    expect(menuEffect('shareText', post)).toEqual({ kind: 'shareText', text: 'Liftoff!' });
  });

  it('copies and shares nothing for a post without text', () => {
    expect(menuEffect('copyText', { ...post, text: '  \n' })).toBeUndefined();
    expect(menuEffect('shareText', { ...post, text: '  \n' })).toBeUndefined();
  });
});

describe('showsCopyToast (11.4)', () => {
  it('shows the toast on iOS, on web and on Android 7–12', () => {
    expect(showsCopyToast('ios', '26.1')).toBe(true);
    expect(showsCopyToast('web', '')).toBe(true);
    expect(showsCopyToast('android', 24)).toBe(true);
    expect(showsCopyToast('android', 32)).toBe(true);
  });

  it('leaves it to Android 13 and later, which confirm every copy', () => {
    expect(showsCopyToast('android', 33)).toBe(false);
    expect(showsCopyToast('android', 36)).toBe(false);
    expect(showsCopyToast('android', '34')).toBe(false);
  });
});
