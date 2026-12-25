/** The steps of the tour (docs/DESIGN.md 7.10): their words on both platforms, and which step a swipe ends on. */
import { describe, expect, it } from 'vitest';

import { balancedOnIos, dragTo, stepAfterSwipe, tourSteps } from '../steps';

/** The texts with plain spaces. A no-break space only decides where a line may end. */
const wordsOf = (side: 'ios' | 'android') =>
  tourSteps(side).map(({ title, text, hint }) => [title, text, hint].map((words) => words?.replaceAll('\u00a0', ' ')));

describe('tourSteps', () => {
  it('tells on Android to share, or to tap Paste link, and that files go to the gallery', () => {
    expect(wordsOf('android')).toEqual([
      ['Share a video from X', 'Tap Share under the post, then choose X Downloader.', 'Not there? Tap Share via or More to see every app.'],
      ['Or copy its link', 'Tap Share, then Copy link. In X Downloader, tap Paste link.', undefined],
      ['Then tap Save', 'Videos, GIFs and photos go to your gallery, in the best quality X has.', undefined],
    ]);
  });

  it("names on the iPhone what's different there: Share via, More, the system's Paste, and Photos", () => {
    expect(wordsOf('ios')).toEqual([
      ['Share a video from X', 'Tap Share, then Share via, and choose X Downloader.', 'Not there? Tap More at the end of the row.'],
      ['Or copy its link', 'Tap Share, then Copy link. In X Downloader, tap Paste.', undefined],
      ['Then tap Save', 'Videos, photos and GIFs go to Photos, in the best quality X has.', undefined],
    ]);
  });

  it('keeps the name of a button on one line', () => {
    for (const side of ['ios', 'android'] as const) {
      const words = tourSteps(side).flatMap(({ text, hint = '' }) => [text, hint]);
      expect(words.filter((text) => /Share via|Copy link|Paste link/.test(text))).toEqual([]);
    }
  });

  it('breaks each text on the iPhone into two lines of about the same length, but not large text', () => {
    const lines = (fontScale: number) => tourSteps('ios').map(({ text }) => balancedOnIos(text, fontScale).replaceAll('\u00a0', ' '));
    expect(lines(1)).toEqual([
      'Tap Share, then Share via,\nand choose X Downloader.',
      'Tap Share, then Copy link.\nIn X Downloader, tap Paste.',
      'Videos, photos and GIFs go to\nPhotos, in the best quality X has.',
    ]);
    expect(lines(1.35).filter((text) => text.includes('\n'))).toEqual([]);
  });

  it('lets a line end before the name in the largest text of an iPhone, which has no room for "In" beside it', () => {
    const paste = (fontScale: number) => balancedOnIos(tourSteps('ios')[1].text, fontScale);
    expect(paste(2.643)).toContain('In\u00a0X\u00a0Downloader');
    expect(paste(3.143)).toContain('In X\u00a0Downloader');
  });

  it('has a picture for each step, and reads it as one, small line included', () => {
    const [share, paste, save] = tourSteps('android');
    expect([share.scene, paste.scene, save.scene]).toEqual(['share', 'paste', 'save']);
    expect(share.label).toBe(`Step 1 of 3. ${share.title}. ${share.text} ${share.hint}`);
    expect(paste.label).toBe(`Step 2 of 3. ${paste.title}. ${paste.text}`);
    expect(save.label).toBe(`Step 3 of 3. ${save.title}. ${save.text}`);
  });
});

describe('a drag', () => {
  it('moves the steps with the finger, and hardly past the first and the last', () => {
    expect(dragTo(0.4, 2)).toBe(0.4);
    expect(dragTo(-0.4, 2)).toBeCloseTo(-0.1);
    expect(dragTo(2.4, 2)).toBeCloseTo(2.1);
  });
});

describe('a swipe', () => {
  it('turns the step from halfway, or before when it is fast', () => {
    expect(stepAfterSwipe(0, 0.45, 0, 2)).toBe(0);
    expect(stepAfterSwipe(0, 0.55, 0, 2)).toBe(1);
    expect(stepAfterSwipe(0, 0.2, 2, 2)).toBe(1);
    expect(stepAfterSwipe(1, 0.8, -2, 2)).toBe(0);
  });

  it('stays when the finger turns back before it lets go', () => {
    expect(stepAfterSwipe(0, 0.6, -2, 2)).toBe(0);
  });

  it('never skips a step, nor leaves the tour', () => {
    expect(stepAfterSwipe(0, 0.9, 20, 2)).toBe(1);
    expect(stepAfterSwipe(2, 1.1, -20, 2)).toBe(1);
    expect(stepAfterSwipe(0, -0.1, -20, 2)).toBe(0);
    expect(stepAfterSwipe(2, 2.1, 20, 2)).toBe(2);
  });
});
