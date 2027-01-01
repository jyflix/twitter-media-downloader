import { describe, expect, it } from 'vitest';

import type { SavedItem } from '@/core/history';

import { historyDays, itemLink } from '../history';

const NOW = new Date(2026, 11, 31, 18).getTime();
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime();

const item = (fields: Partial<SavedItem> = {}): SavedItem => ({
  id: '100:1',
  savedAt: at(31),
  url: 'https://x.com/kai/status/100',
  name: 'Kai Moreno',
  handle: 'kai',
  type: 'video',
  index: 1,
  total: 1,
  durationMs: 31_000,
  bytes: 23_000_000,
  thumbnail: 'https://pbs.twimg.com/a.jpg',
  ...fields,
});

describe('historyDays', () => {
  it('puts the items of one day into one card, under its name', () => {
    const items = [
      item({ id: 'a' }),
      item({ id: 'b', savedAt: at(31, 1) }),
      item({ id: 'c', savedAt: at(30, 23) }),
      item({ id: 'd', savedAt: at(28) }),
      item({ id: 'e', savedAt: at(2) }),
      item({ id: 'f', savedAt: new Date(2025, 5, 7).getTime() }),
    ];
    const days = historyDays(items, NOW, 'android');
    expect(days.map(({ title, rows }) => [title, rows.map(({ id }) => id).join('')])).toEqual([
      ['Today', 'ab'],
      ['Yesterday', 'c'],
      ['Monday', 'd'],
      ['Dec 2', 'e'],
      ['Jun 7, 2025', 'f'],
    ]);
    expect(days.map(({ spokenTitle }) => spokenTitle).slice(3)).toEqual(['December 2', 'June 7, 2025']);
    expect(new Set(days.map(({ key }) => key)).size).toBe(5);
  });

  it('keeps a day’s key while its title moves on, so its card stays the same', () => {
    const [today] = historyDays([item()], NOW, 'ios');
    const [yesterday] = historyDays([item()], at(31) + 86_400_000, 'ios');
    expect([today?.title, yesterday?.title]).toEqual(['Today', 'Yesterday']);
    expect(yesterday?.key).toBe(today?.key);
  });

  it('has nothing to show without items', () => {
    expect(historyDays([], NOW, 'ios')).toEqual([]);
  });

  it('says what an item is, and as much as is known about it', () => {
    const [day] = historyDays(
      [
        item(),
        item({ id: 'b', type: 'gif', durationMs: undefined, bytes: 1_200_000 }),
        item({ id: 'c', type: 'photo', index: 2, total: 4, durationMs: undefined, bytes: undefined, thumbnail: undefined }),
      ],
      NOW,
      'android',
    );
    expect(day?.rows.map(({ detail, accessibilityLabel }) => [detail, accessibilityLabel])).toEqual([
      // No line break between a number and its unit.
      ['Video · 0:31 · 23\u00a0MB', 'Video from Kai Moreno, 31 seconds, 23 megabytes'],
      ['GIF · 1.2\u00a0MB', 'GIF from Kai Moreno, 1.2 megabytes'],
      ['Photo', 'Photo 2 of 4 from Kai Moreno, Saved'],
    ]);
    expect(day?.rows[0]).toMatchObject({
      name: 'Kai Moreno',
      handle: '@kai',
      media: { key: '100:1', type: 'video', thumbnail: { small: 'https://pbs.twimg.com/a.jpg' } },
    });
    expect(day?.rows[2]?.media.thumbnail).toEqual({ small: '', medium: '', large: '' });
  });
});

describe('itemLink', () => {
  it('opens the post, with the item selected when it has several', () => {
    const post = { url: 'https://x.com/kai/status/100', index: 2, total: 4 } as const;
    expect(itemLink({ ...post, type: 'photo' })).toBe('https://x.com/kai/status/100/photo/2');
    expect(itemLink({ ...post, type: 'video' })).toBe('https://x.com/kai/status/100/video/2');
    expect(itemLink({ ...post, type: 'gif' })).toBe('https://x.com/kai/status/100/video/2');
    expect(itemLink({ ...post, type: 'video', index: 1, total: 1 })).toBe('https://x.com/kai/status/100');
  });
});
