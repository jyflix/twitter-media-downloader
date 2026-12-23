import { describe, expect, it } from 'vitest';

import { mockPost } from '@/engine/mock';
import { palettes } from '@/theme/colors';
import { resolveElevation } from '@/theme/elevation';

import {
  allPortrait,
  CARD_PADDING,
  type CardFacts,
  cardChrome,
  cardFacts,
  cardInset,
  chooseFit,
  fitBudget,
  GRID_GAP,
  gridLayout,
  HERO_CAP,
  HERO_CROP,
  HERO_MIN,
  hasStats,
  heroMaxFor,
  heroSize,
  mediaLayout,
  showsSecondaryRows,
  statsShowDate,
  textLines,
} from '../layout';

/** A post with text and stats at font scale 1, the case 6.7's numbers describe. */
const PLAIN: CardFacts = { hasText: true, replying: false, stats: true, fontScale: 1 };

describe('fit ladder (6.7)', () => {
  it('has the chrome 6.7 gives for a post with text and stats', () => {
    expect(cardChrome(1, PLAIN)).toBe(175);
    expect(cardChrome(2, PLAIN)).toBe(154);
    expect(cardChrome(3, PLAIN)).toBe(105);
    expect(cardChrome(4, PLAIN)).toBe(105);
  });

  it('adds "Replying to" with 8 after it, and drops it and the stats row from level 3', () => {
    const full: CardFacts = { ...PLAIN, replying: true };
    expect(cardChrome(1, full)).toBe(175 + 18 + 8);
    expect(cardChrome(3, full)).toBe(105);
    expect(showsSecondaryRows(2)).toBe(true);
    expect(showsSecondaryRows(3)).toBe(false);
  });

  it('drops the text block and its gap when there is no text, and the stats row when it is empty', () => {
    expect(cardChrome(1, { ...PLAIN, hasText: false })).toBe(175 - 63 - 10);
    expect(cardChrome(1, { ...PLAIN, stats: false })).toBe(175 - 28);
  });

  it('gives the text 3, 2, 1 and 1 lines, and 6 at level 1 from font scale 1.5', () => {
    expect([1, 2, 3, 4].map((level) => textLines(level as 1 | 2 | 3 | 4, 1))).toEqual([3, 2, 1, 1]);
    expect(textLines(1, 1.5)).toBe(6);
    expect(textLines(2, 2)).toBe(2);
  });

  it('grows with the font scale: capped header lines, uncapped post text, a wrapping stats row', () => {
    // At 2.0: header (21 + 18) × 2 = 78, text 6 × 42, stats 2 lines of 36.
    expect(cardChrome(1, { ...PLAIN, fontScale: 2 })).toBe(12 + 78 + 10 + 6 * 42 + 10 + 10 + 72 + 12);
    // At 3.0 the header and stats stop at 2× while the text keeps growing.
    expect(cardChrome(2, { ...PLAIN, fontScale: 3 })).toBe(12 + 78 + 10 + 2 * 63 + 10 + 10 + 72 + 12);
  });

  it('keeps the content 12 from the card’s outer edge in every theme, as the chrome counts (6.7, 3.5)', () => {
    const web = { os: 'web' } as const;
    // Dark e1 is a 1 pt edge, which takes room: the padding gives it back.
    for (const palette of ['dark', 'darkHC'] as const) {
      const e1 = resolveElevation('dark', palettes[palette], web).e1;
      expect(cardInset(e1.borderWidth) + Number(e1.borderWidth)).toBe(CARD_PADDING);
      expect(cardInset(e1.borderWidth)).toBe(11);
    }
    // Light e1 is a shadow, outside the layout.
    for (const palette of ['light', 'lightHC'] as const) {
      expect(cardInset(resolveElevation('light', palettes[palette], web).e1.borderWidth)).toBe(CARD_PADDING);
      expect(cardInset(resolveElevation('light', palettes[palette], { os: 'android', androidApi: 26 }).e1.borderWidth)).toBe(12);
    }
    expect(cardChrome(1, PLAIN) - cardChrome(1, { ...PLAIN, hasText: false, stats: false })).toBe(63 + 10 + 28);
    expect(cardChrome(3, { ...PLAIN, hasText: false, stats: false })).toBe(CARD_PADDING + 40 + 10 + CARD_PADDING);
  });

  it('works through the reference phone of 6.7 (V = 492)', () => {
    expect(fitBudget(492)).toBe(404);
    expect(chooseFit(404, PLAIN)).toEqual({ level: 1, heroMax: 229 });
    // A smaller viewport steps down the ladder.
    expect(chooseFit(360, PLAIN)).toEqual({ level: 2, heroMax: 206 });
    expect(chooseFit(344, PLAIN)).toEqual({ level: 2, heroMax: 190 });
  });

  it('falls to level 3, then to level 4 with the minimum hero', () => {
    expect(chooseFit(105 + 190, PLAIN)).toEqual({ level: 3, heroMax: 190 });
    expect(chooseFit(105 + 189, PLAIN)).toEqual({ level: 4, heroMax: HERO_MIN });
    expect(chooseFit(0, PLAIN)).toEqual({ level: 4, heroMax: HERO_MIN });
  });

  it('caps heroMax at 420', () => {
    expect(heroMaxFor(2000, 175)).toBe(HERO_CAP);
    expect(chooseFit(2000, PLAIN)).toEqual({ level: 1, heroMax: HERO_CAP });
    expect(heroMaxFor(100, 175)).toBe(HERO_MIN);
  });

  it('reads the facts off a post', () => {
    const post = mockPost('1006');
    expect(cardFacts(post, 1.2)).toEqual({ hasText: true, replying: false, stats: true, fontScale: 1.2 });
    expect(cardFacts({ ...post, text: '  ', replyingTo: 'esa' }, 1)).toMatchObject({
      hasText: false,
      replying: true,
    });
  });

  it('shows a stats row for likes, replies or a date alone, and none without any', () => {
    const post = mockPost('1001');
    const now = Date.parse(post.createdAt ?? '') + 2 * 60 * 60 * 1000;
    expect(hasStats({ ...post, stats: {}, createdAt: undefined }, now)).toBe(false);
    expect(hasStats({ ...post, stats: {}, createdAt: 'not a date' }, now)).toBe(false);
    expect(hasStats({ ...post, stats: {} }, now)).toBe(true);
    expect(hasStats({ ...post, stats: { replies: 0 }, createdAt: undefined }, now)).toBe(true);
    // Reposts and views never show (6.7).
    expect(hasStats({ ...post, stats: { reposts: 3, views: 9000 }, createdAt: undefined }, now)).toBe(false);
  });

  it('counts the date only while the header’s time is relative (6.7)', () => {
    const post = mockPost('1001');
    const posted = Date.parse(post.createdAt ?? '');
    const DAY = 24 * 60 * 60 * 1000;
    expect(statsShowDate(post.createdAt, posted + DAY - 1)).toBe(true);
    expect(statsShowDate(post.createdAt, posted + DAY)).toBe(false);
    expect(statsShowDate(undefined, posted)).toBe(false);
    // A day old, a post without likes or replies has no stats row, and the fit ladder gives the room to the media.
    expect(hasStats({ ...post, stats: {} }, posted + DAY)).toBe(false);
    expect(cardFacts({ ...post, stats: {} }, 1, posted + DAY).stats).toBe(false);
    expect(cardFacts({ ...post, stats: {} }, 1, posted + 60_000).stats).toBe(true);
  });
});

describe('hero (6.9)', () => {
  it('uses cover at the exact ratio when the natural height fits between 190 and heroMax', () => {
    expect(heroSize(345, 16 / 9, 229)).toEqual({ height: 345 / (16 / 9), fit: 'cover' });
    expect(heroSize(458, 2, 229)).toEqual({ height: 229, fit: 'cover' });
    expect(heroSize(380, 2, 229)).toEqual({ height: 190, fit: 'cover' });
  });

  it('clamps tall media to heroMax and wide media to 190, with contain over a backdrop', () => {
    expect(heroSize(345, 9 / 16, 229)).toEqual({ height: 229, fit: 'contain' });
    expect(heroSize(345, 3, 229)).toEqual({ height: 190, fit: 'contain' });
  });

  it('crops media that misses the range by a sliver, instead of leaving thin strips of backdrop beside it', () => {
    // On the 393 pt phone the hero is 337 wide: a 16:9 video is 189.6 tall there, and mock 1003's GIF 182.
    expect(heroSize(337, 16 / 9, 229)).toEqual({ height: 190, fit: 'cover' });
    expect(heroSize(337, 1.85, 229)).toEqual({ height: 190, fit: 'cover' });
    // A little too tall: the same, off the top and the bottom.
    expect(heroSize(337, 1.4, 229)).toEqual({ height: 229, fit: 'cover' });
    // Either way it cuts at most 8%; past that the strips are wide enough to read as a frame.
    expect(HERO_CROP).toBe(0.08);
    expect(heroSize(190 / 0.93, 1, 190).fit).toBe('cover');
    expect(heroSize(190 / 0.91, 1, 190).fit).toBe('contain');
    expect(heroSize(190 * 0.93, 1, 190).fit).toBe('cover');
    expect(heroSize(190 * 0.91, 1, 190).fit).toBe('contain');
  });

  it('treats a heroMax under 190 as 190, and an unusable ratio as 16:9', () => {
    expect(heroSize(345, 9 / 16, 120)).toEqual({ height: 190, fit: 'contain' });
    expect(heroSize(400, 0, 300)).toEqual({ height: 225, fit: 'cover' });
    expect(heroSize(400, Number.NaN, 300)).toEqual({ height: 225, fit: 'cover' });
  });
});

describe('grid (6.10)', () => {
  it('puts two items side by side, square, or 1.25 tall when both are portrait', () => {
    const square = gridLayout(2, 345, 300, false);
    expect(square.height).toBe(170.5);
    expect(square.tiles).toEqual([
      { left: 0, top: 0, width: 170.5, height: 170.5 },
      { left: 174.5, top: 0, width: 170.5, height: 170.5 },
    ]);
    expect(gridLayout(2, 345, 300, true).height).toBeCloseTo(213.125);
    expect(gridLayout(2, 345, 200, true).height).toBe(200);
  });

  it('gives three items a 60% left tile at full height and a column of two', () => {
    const layout = gridLayout(3, 345, 300, false);
    // H = min(300, 345 × 0.75 = 258.75); left = round(341 × 0.6) = 205.
    expect(layout.height).toBe(258.75);
    expect(layout.tiles[0]).toEqual({ left: 0, top: 0, width: 205, height: 258.75 });
    expect(layout.tiles[1]).toEqual({ left: 209, top: 0, width: 136, height: 127.375 });
    expect(layout.tiles[2]).toEqual({ left: 209, top: 131.375, width: 136, height: 127.375 });
    expect(gridLayout(3, 345, 229, false).height).toBe(229);
  });

  it('lays four items out 2 × 2, as tall as wide up to heroMax', () => {
    const layout = gridLayout(4, 345, 229, false);
    expect(layout.height).toBe(229);
    expect(layout.tiles.map((tile) => [tile.left, tile.top])).toEqual([
      [0, 0],
      [174.5, 0],
      [0, 116.5],
      [174.5, 116.5],
    ]);
    expect(layout.tiles.every((tile) => tile.width === 170.5 && tile.height === 112.5)).toBe(true);
    expect(gridLayout(4, 300, 420, false).height).toBe(300);
  });

  it('leaves the gap between tiles and fills the width', () => {
    for (const count of [2, 3, 4]) {
      const { tiles } = gridLayout(count, 345, 420, false);
      const right = Math.max(...tiles.map((tile) => tile.left + tile.width));
      expect(right).toBeCloseTo(345);
      expect(tiles[1].left - (tiles[0].left + tiles[0].width)).toBeCloseTo(GRID_GAP);
    }
  });

  it('knows when every item is portrait', () => {
    expect(allPortrait([{ aspectRatio: 0.5625 }, { aspectRatio: 0.8 }])).toBe(true);
    expect(allPortrait([{ aspectRatio: 0.5625 }, { aspectRatio: 1 }])).toBe(false);
    expect(allPortrait([])).toBe(false);
  });
});

describe('media layout (6.9, 6.10, 6.13)', () => {
  it('shows a hero for one item and a grid for two to four', () => {
    expect(mediaLayout(0, 1, false)).toBe('none');
    expect(mediaLayout(1, 1, false)).toBe('hero');
    expect(mediaLayout(2, 1, false)).toBe('grid');
    expect(mediaLayout(4, 1.49, false)).toBe('grid');
  });

  it('switches the grid to a list at font scale 1.5 and with a screen reader, never the hero', () => {
    expect(mediaLayout(2, 1.5, false)).toBe('list');
    expect(mediaLayout(3, 1, true)).toBe('list');
    expect(mediaLayout(1, 3, true)).toBe('hero');
    expect(mediaLayout(5, 1, false)).toBe('list');
  });
});
