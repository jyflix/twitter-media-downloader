/**
 * The media stage (src/features/save/screen/stage.ts) against docs/DESIGN.md 7.1 and 6.17: from Save on, the canvas
 * shows the items being saved, large and at their own aspect ratio, with the confirmation once the save is done.
 */
import { describe, expect, it } from 'vitest';

import { activeState, doneState, gif, MB, makePost, photo, readyState, video } from '../../__tests__/fixtures';
import type { SaveState } from '../../machine';
import { pageAt, STAGE, stageFrame, stageHeight, stageItems, stageRoom, stageSaved, stageSavedSize } from '../stage';

const multi = makePost([video(1), video(2), photo(3), gif(4)]);

describe('stageItems', () => {
  it('lists the positions being saved, in selection order, each with its transfer', () => {
    const transfers = [{ status: 'saved' as const }, undefined, { status: 'downloading' as const, progress: 0.5 }, undefined];
    const items = stageItems(multi, [2, 0], transfers);
    expect(items.map((item) => [item.position, item.media.key, item.transfer])).toEqual([
      [2, multi.media[2]?.key, { status: 'downloading', progress: 0.5 }],
      [0, multi.media[0]?.key, { status: 'saved' }],
    ]);
  });

  it('skips a position the post doesn’t hold', () => {
    expect(stageItems(multi, [9, 1], []).map((item) => item.position)).toEqual([1]);
  });
});

describe('stageSaved', () => {
  it('confirms once the whole save is done, and on the done media a return kept', () => {
    const kept: SaveState = { tag: 'idle', kept: { post: multi, batchId: 'b1' } };
    expect(stageSaved(doneState(multi))).toBe(true);
    expect(stageSaved(kept)).toBe(true);
  });

  it('never while saving, while choosing, or at rest', () => {
    expect(stageSaved(activeState(multi))).toBe(false);
    expect(stageSaved(readyState(multi))).toBe(false);
    expect(stageSaved({ tag: 'idle' })).toBe(false);
  });
});

describe('stageSavedSize', () => {
  it('names what the saved files measure, never "~": the server’s size, else the bytes written', () => {
    const jobs = [
      { status: 'done', totalBytes: 100 * MB, bytesWritten: 100 * MB },
      { status: 'done', bytesWritten: 48 * MB },
      { status: 'cancelled', totalBytes: 9 * MB, bytesWritten: 2 * MB },
      { status: 'failed', bytesWritten: 3 * MB },
    ] as const;
    expect(stageSavedSize(jobs)).toBe('148 MB');
  });

  it('is undefined while no saved file is measured, so the confirmation stands alone', () => {
    expect(stageSavedSize([])).toBeUndefined();
    expect(stageSavedSize([{ status: 'saving', totalBytes: 24 * MB, bytesWritten: 24 * MB }])).toBeUndefined();
  });
});

describe('the frame', () => {
  it('fills the width at the item’s aspect ratio when there is room', () => {
    expect(stageFrame(16 / 9, 361, 500)).toEqual({ width: 361, height: 203 });
    expect(stageFrame(1, 361, 500)).toEqual({ width: 361, height: 361 });
  });

  it('shrinks a tall item to the room, keeping its ratio', () => {
    expect(stageFrame(9 / 16, 361, 480)).toEqual({ width: 270, height: 480 });
  });

  it('never goes below its smallest height, and takes 16:9 for an unknown ratio', () => {
    expect(stageFrame(9 / 16, 361, 40).height).toBe(STAGE.minHeight);
    expect(stageFrame(0, 320, 500)).toEqual({ width: 320, height: 180 });
    expect(stageFrame(Number.NaN, 320, 500)).toEqual({ width: 320, height: 180 });
  });

  it('gives every page of a set the tallest frame’s height', () => {
    const tall = { ...video(1), aspectRatio: 9 / 16 };
    const wide = { ...video(2), aspectRatio: 16 / 9 };
    expect(stageHeight([{ media: wide }, { media: tall }], 361, 480)).toBe(480);
    expect(stageHeight([{ media: wide }], 361, 480)).toBe(203);
  });
});

describe('the room', () => {
  it('is the canvas less its margins, the footer and a set’s dots', () => {
    expect(stageRoom(600, 361, 1, 24)).toBe(600 - 24 - STAGE.footer);
    expect(stageRoom(600, 361, 3, 24)).toBe(600 - 24 - STAGE.footer - STAGE.dots);
  });

  it('keeps the smallest frame on a short canvas, and guesses from the width before the canvas measures', () => {
    expect(stageRoom(100, 361, 1, 24)).toBe(STAGE.minHeight);
    expect(stageRoom(undefined, 360, 1, 24)).toBe(450);
  });
});

describe('pageAt', () => {
  it('rounds the offset to the nearest page, within the set', () => {
    expect(pageAt(0, 361, 3)).toBe(0);
    expect(pageAt(200, 361, 3)).toBe(1);
    expect(pageAt(5000, 361, 3)).toBe(2);
    expect(pageAt(-40, 361, 3)).toBe(0);
    expect(pageAt(100, 0, 3)).toBe(0);
  });
});
