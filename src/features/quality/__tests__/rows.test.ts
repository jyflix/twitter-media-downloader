import { describe, expect, it } from 'vitest';

import type { GifMedia, Post, VideoMedia, VideoVariant } from '@/engine/types';
import type { QualityChoice, SaveState } from '@/features/save/machine';

import {
  applyToAll,
  dataSaverVariant,
  handoffOf,
  hasEstimates,
  pickRow,
  qualityMode,
  qualityRows,
  qualitySections,
  qualitySubtitle,
  segments,
  segmentValue,
  selectedVideos,
  separateCount,
  separateLine,
  trimTail,
} from '../rows';

const THUMBNAIL = { small: '', medium: '', large: '' };

function variant(label: string, shortSide: number | undefined, bitrate: number, estimatedBytes?: number): VideoVariant {
  return {
    url: `https://video.twimg.com/${label}.mp4`,
    bitrate,
    width: shortSide === undefined ? undefined : Math.round((shortSide * 16) / 9),
    height: shortSide,
    shortSide,
    label,
    estimatedBytes,
  };
}

const LADDER = [
  variant('1080p', 1080, 2_200_000, 24_000_000),
  variant('720p', 720, 1_100_000, 12_000_000),
  variant('480p', 480, 550_000, 6_000_000),
  variant('360p', 360, 320_000, 3_000_000),
];

/** `durationMs` null: a video whose duration X didn't give. */
function video(index: number, variants: VideoVariant[] = LADDER, durationMs: number | null = 87_000): VideoMedia {
  return {
    type: 'video',
    key: `100:${index}`,
    index,
    mediaId: `video-${index}`,
    aspectRatio: 16 / 9,
    thumbnail: THUMBNAIL,
    available: true,
    durationMs: durationMs ?? undefined,
    variants,
  };
}

const GIF: GifMedia = {
  type: 'gif',
  key: '100:2',
  index: 2,
  mediaId: 'gif-2',
  aspectRatio: 1,
  thumbnail: THUMBNAIL,
  available: true,
  variant: { url: 'https://video.twimg.com/gif.mp4', bitrate: 0, label: 'GIF' },
};

const FIRST = video(1);
const THIRD = video(3);

const POST: Post = {
  id: '100',
  url: 'https://x.com/nasa/status/100',
  author: { name: 'NASA', handle: 'nasa', avatarShape: 'circle', profileUrl: 'https://x.com/nasa' },
  text: '',
  segments: [],
  sensitive: false,
  stats: {},
  media: [FIRST, GIF, THIRD],
};

const BEST: QualityChoice = { all: 'best', overrides: {} };
const SAVER: QualityChoice = { all: 'data_saver', overrides: {} };

describe('qualityMode', () => {
  it('is save only for mode=save', () => {
    expect(qualityMode('save')).toBe('save');
    expect(qualityMode(['save', 'pick'])).toBe('save');
    expect(qualityMode('pick')).toBe('pick');
    expect(qualityMode('anything')).toBe('pick');
    expect(qualityMode(undefined)).toBe('pick');
  });
});

describe('handoffOf', () => {
  it('hands over the post, selection and quality from ready on', () => {
    const ready: SaveState = { tag: 'ready', post: POST, via: 'link', input: POST.url, selected: [0, 2], quality: SAVER, asking: false };
    expect(handoffOf(ready)).toEqual({ post: POST, selected: [0, 2], quality: SAVER });
  });

  it('has nothing without a post on screen', () => {
    expect(handoffOf({ tag: 'idle' })).toBeUndefined();
    expect(handoffOf({ tag: 'typing', text: 'x.com', submitted: false })).toBeUndefined();
  });
});

describe('selectedVideos', () => {
  it('keeps the selected videos in selection order and leaves GIFs and photos out', () => {
    expect(selectedVideos(POST, [2, 1, 0])).toEqual([THIRD, FIRST]);
    expect(selectedVideos(POST, [1])).toEqual([]);
    expect(selectedVideos(POST, [7])).toEqual([]);
  });
});

describe('dataSaverVariant', () => {
  it('is the largest variant whose short side is at most 480', () => {
    expect(dataSaverVariant(FIRST)?.label).toBe('480p');
    expect(dataSaverVariant(video(1, [variant('1080p', 1080, 2_200_000), variant('720p', 720, 1_100_000)]))).toBeUndefined();
    expect(dataSaverVariant(video(1, [variant('High', undefined, 2_200_000)]))).toBeUndefined();
  });
});

describe('qualityRows (6.14)', () => {
  it('lists the variants best first, tagged, with size, detail and the check', () => {
    const rows = qualityRows(FIRST, BEST, 'ios');
    expect(rows.map((row) => row.label)).toEqual(['1080p', '720p', '480p', '360p']);
    expect(rows.map((row) => row.tags)).toEqual([['best'], [], ['dataSaver'], []]);
    expect(rows.map((row) => row.selected)).toEqual([true, false, false, false]);
    expect(rows[0]?.key).toBe(LADDER[0]?.url);
    expect(rows[0]?.size).toBe('~24 MB');
    expect(rows[0]?.detail).toBe('1920 × 1080 · 2.2 Mbps');
    expect(rows[2]?.detail).toBe('853 × 480 · 550 kbps');
  });

  it('speaks the label, tags and size', () => {
    const rows = qualityRows(FIRST, BEST, 'android');
    expect(rows[0]?.accessibilityLabel).toBe('1080p, best, about 24 megabytes');
    expect(rows[1]?.accessibilityLabel).toBe('720p, about 12 megabytes');
    expect(rows[2]?.accessibilityLabel).toBe('480p, data saver, about 6 megabytes');
  });

  it('checks the data saver variant, or the video’s own pick', () => {
    expect(qualityRows(FIRST, SAVER, 'ios').find((row) => row.selected)?.label).toBe('480p');
    const override: QualityChoice = { all: 'best', overrides: { [FIRST.key]: '720p' } };
    expect(qualityRows(FIRST, override, 'ios').find((row) => row.selected)?.label).toBe('720p');
    expect(qualityRows(THIRD, override, 'ios').find((row) => row.selected)?.label).toBe('1080p');
  });

  it('tags a lone 480p variant both BEST and DATA SAVER', () => {
    const [row] = qualityRows(video(1, [variant('480p', 480, 550_000, 6_000_000)]), BEST, 'ios');
    expect(row?.tags).toEqual(['best', 'dataSaver']);
    expect(row?.accessibilityLabel).toBe('480p, best, data saver, about 6 megabytes');
  });

  it('drops what it doesn’t know: no estimate, no dimensions, no bitrate', () => {
    const [unknown] = qualityRows(video(1, [variant('High', undefined, 2_200_000)]), BEST, 'ios');
    expect(unknown?.size).toBeUndefined();
    expect(unknown?.detail).toBe('2.2 Mbps');
    expect(unknown?.accessibilityLabel).toBe('High, best');
    const [bare] = qualityRows(video(1, [variant('High', undefined, 0)]), BEST, 'ios');
    expect(bare?.detail).toBeUndefined();
  });
});

describe('qualitySections', () => {
  it('heads each video "VIDEO 1 · 1:27", spoken in words', () => {
    const [first, third] = qualitySections([FIRST, THIRD], BEST, 'ios');
    expect(first?.title).toBe('VIDEO 1 · 1:27');
    expect(first?.accessibilityLabel).toBe('Video 1, 1 minute 27 seconds');
    expect(third?.title).toBe('VIDEO 3 · 1:27');
    expect(first?.rows).toHaveLength(4);
  });

  it('leaves out a duration it doesn’t know', () => {
    const [section] = qualitySections([video(2, LADDER, null)], BEST, 'ios');
    expect(section?.title).toBe('VIDEO 2');
    expect(section?.accessibilityLabel).toBe('Video 2');
  });
});

describe('qualitySubtitle', () => {
  it('reads "Video · 1:27" for one video and counts a batch', () => {
    expect(qualitySubtitle([FIRST], 'ios')).toBe('Video · 1:27');
    expect(qualitySubtitle([FIRST, THIRD], 'ios')).toBe('2 videos selected');
    expect(qualitySubtitle([video(1, LADDER, null)], 'ios')).toBe('Video');
  });
});

describe('pickRow', () => {
  it('sets the picked video on its own', () => {
    const [, hd] = LADDER;
    expect(pickRow(BEST, FIRST, hd as VideoVariant)).toEqual({ all: 'best', overrides: { [FIRST.key]: '720p' } });
  });

  it('drops the override when the batch control gives that video the same', () => {
    const set: QualityChoice = { all: 'best', overrides: { [FIRST.key]: '720p', [THIRD.key]: '360p' } };
    expect(pickRow(set, FIRST, LADDER[0] as VideoVariant)).toEqual({ all: 'best', overrides: { [THIRD.key]: '360p' } });
    expect(pickRow(SAVER, FIRST, LADDER[2] as VideoVariant)).toEqual({ all: 'data_saver', overrides: {} });
  });
});

describe('the batch control', () => {
  it('applies to every video and clears the overrides', () => {
    expect(applyToAll('data_saver')).toEqual({ all: 'data_saver', overrides: {} });
    expect(applyToAll('best')).toEqual(BEST);
  });

  it('has Best, then Data saver', () => {
    expect(segments(BEST, 'ios')).toEqual({ values: ['Best', 'Data saver'], index: 0 });
    expect(segments(SAVER, 'android').index).toBe(1);
    expect(segmentValue(0)).toBe('best');
    expect(segmentValue(1)).toBe('data_saver');
    expect(segmentValue(-1)).toBe('best');
  });
});

describe('separateCount and separateLine', () => {
  it('counts only videos that differ from the batch control', () => {
    expect(separateCount([FIRST, THIRD], BEST)).toBe(0);
    expect(separateLine([FIRST, THIRD], BEST, 'ios')).toBeUndefined();

    const one: QualityChoice = { all: 'best', overrides: { [FIRST.key]: '720p' } };
    expect(separateCount([FIRST, THIRD], one)).toBe(1);
    expect(separateLine([FIRST, THIRD], one, 'ios')).toBe('1 video set separately');

    const two: QualityChoice = { all: 'best', overrides: { [FIRST.key]: '720p', [THIRD.key]: '360p' } };
    expect(separateLine([FIRST, THIRD], two, 'android')).toBe('2 videos set separately');

    const same: QualityChoice = { all: 'best', overrides: { [FIRST.key]: '1080p' } };
    expect(separateCount([FIRST, THIRD], same)).toBe(0);
  });
});

describe('hasEstimates', () => {
  it('is true while any row shows an estimated size', () => {
    expect(hasEstimates([FIRST])).toBe(true);
    expect(hasEstimates([video(1, [variant('1080p', 1080, 2_200_000)])])).toBe(false);
    expect(hasEstimates([])).toBe(false);
  });
});

describe('trimTail', () => {
  it('drops the separators an empty placeholder leaves at the end', () => {
    expect(trimTail('VIDEO 1 · ')).toBe('VIDEO 1');
    expect(trimTail('1080p, best, ')).toBe('1080p, best');
    expect(trimTail('1920 × 1080 · ')).toBe('1920 × 1080');
    expect(trimTail('VIDEO 1 · 1:27')).toBe('VIDEO 1 · 1:27');
  });
});
