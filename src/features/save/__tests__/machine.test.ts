/**
 * The Save machine (src/features/save/machine.ts) against docs/DESIGN.md 2.5 and the 14.7 rules: one test per arrow of
 * the 2.5 diagram, then SHARE in every state, errors never trapping, and `done` ending only by its exits.
 */
import { describe, expect, it } from 'vitest';

import { EngineError } from '@/engine/errors';

import {
  allowHaptic,
  changeIsPaste,
  DONE_SETTLE_MS,
  inputText,
  loadTarget,
  QUIET_REPEAT_MS,
  reduce,
  type SaveCommand,
  type SaveEvent,
  type SaveState,
  SHARE_FOCUS_DELAY_MS,
  selectionsFor,
  shareEvent,
  shareKey,
  type TransferJob,
  transferEvent,
  transferReport,
  undoDurationMs,
  withPendingShare,
} from '../machine';
import {
  activeState,
  doneState,
  engineError,
  gif,
  LINK,
  makePost,
  POST_ID,
  photo,
  readyState,
  SHORT_LINK,
  VIDEO_2_LINK,
  video,
} from './fixtures';

const IDLE: SaveState = { tag: 'idle' };
const OTHER_LINK = 'https://x.com/esa/status/42';
const single = makePost([video(1)]);
const multi = makePost([video(1), video(2), photo(3), video(4)]);

const resolvingAt = (at: number, extra: Partial<Extract<SaveState, { tag: 'resolving' }>> = {}): SaveState => ({
  tag: 'resolving',
  input: LINK,
  via: 'input',
  at,
  rateLimitRetries: 0,
  ...extra,
});

const failedResolve = (
  code: Parameters<typeof engineError>[0],
  extra: Partial<Extract<SaveState, { tag: 'failedResolve' }>> = {},
): SaveState => ({
  tag: 'failedResolve',
  input: LINK,
  via: 'input',
  at: 10,
  rateLimitRetries: 0,
  error: engineError(code),
  failedAt: 20,
  quiet: false,
  ...extra,
});

const { tag: _tag, phase: _phase, since: _since, ...transferContext } = activeState(single);
const failedTransfer: SaveState = { tag: 'failedTransfer', ...transferContext, error: engineError('download_failed'), at: 30 };
const partialState: SaveState = (() => {
  const { tag: _t, phase: _p, since: _s, ...context } = activeState(multi);
  return { tag: 'partial', ...context, saved: 3, failed: 1, total: 4, failedWhile: 'download', at: 30 };
})();

const types = (commands: readonly SaveCommand[]) => commands.map((command) => command.type);
const haptics = (commands: readonly SaveCommand[]) => commands.flatMap((command) => (command.type === 'haptic' ? [command.word] : []));

describe('2.5 diagram', () => {
  it('idle → resolving: a paste through the iOS Paste control', () => {
    const { state, commands } = reduce(IDLE, { type: 'PASTE', text: LINK, source: 'control', at: 5 });
    expect(state).toEqual({ tag: 'resolving', input: LINK, via: 'input', at: 5, rateLimitRetries: 0 });
    expect(commands).toEqual([
      { type: 'dismissSuggestion' },
      // The control is replaced: focus goes to the primary slot in the next frame (12.2).
      { type: 'focusPrimary', delay: 'frame' },
      { type: 'haptic', word: 'detected' },
      { type: 'remember', link: expect.objectContaining({ kind: 'post', id: POST_ID }) },
      { type: 'load', input: LINK, at: 5, rateLimitRetries: 0 },
    ]);
  });

  it('idle → resolving: a share, with focus at E + 600', () => {
    const { state, commands } = reduce(IDLE, { type: 'SHARE', text: `Look ${LINK}`, via: 'share', at: 7 });
    expect(state).toEqual({ tag: 'resolving', input: LINK, via: 'share', at: 7, rateLimitRetries: 0 });
    expect(commands).toContainEqual({ type: 'focusPrimary', delay: SHARE_FOCUS_DELAY_MS });
    expect(commands).toContainEqual({ type: 'load', input: LINK, at: 7, rateLimitRetries: 0 });
    expect(haptics(commands)).toEqual(['detected']);
  });

  it('idle → resolving: Paste link (Android) uses what it read and hides the suggestion', () => {
    const { state, commands } = reduce(IDLE, { type: 'PASTE', text: LINK, source: 'clipboard', at: 5 });
    expect(state.tag).toBe('resolving');
    expect(types(commands)).toEqual(['dismissSuggestion', 'haptic', 'remember', 'load']);
  });

  it('idle → resolving: a deep link (via link) waits for Save like a paste', () => {
    const { state } = reduce(IDLE, { type: 'SHARE', text: LINK, via: 'link', at: 5 });
    expect(state).toMatchObject({ tag: 'resolving', via: 'link' });
  });

  it('idle → typing: typing', () => {
    const { state, commands } = reduce(IDLE, { type: 'TYPE', text: 'x.com/na' });
    expect(state).toEqual({ tag: 'typing', text: 'x.com/na', submitted: false });
    expect(commands).toEqual([]);
  });

  it('typing → resolving: Find post or Go', () => {
    const { state, commands } = reduce({ tag: 'typing', text: LINK, submitted: false }, { type: 'SUBMIT', at: 9 });
    expect(state).toEqual({ tag: 'resolving', input: LINK, via: 'input', at: 9, rateLimitRetries: 0 });
    expect(types(commands)).toEqual(['haptic', 'remember', 'load']);
  });

  it('typing → idle: clear, or emptying the field', () => {
    expect(reduce({ tag: 'typing', text: 'x.com', submitted: false }, { type: 'CLEAR' })).toEqual({ state: IDLE, commands: [] });
    expect(reduce({ tag: 'typing', text: 'x.com', submitted: false }, { type: 'TYPE', text: '' }).state).toEqual(IDLE);
  });

  it('resolving → failedResolve', () => {
    const error = engineError('not_found');
    const { state, commands } = reduce(resolvingAt(10), { type: 'RESOLVE_FAILED', load: 10, error, at: 20, background: false });
    expect(state).toEqual({
      tag: 'failedResolve',
      input: LINK,
      via: 'input',
      at: 10,
      rateLimitRetries: 0,
      error,
      failedAt: 20,
      quiet: false,
    });
    expect(commands).toEqual([{ type: 'errorShown' }]);
  });

  it('failedResolve → resolving: retry', () => {
    const { state, commands } = reduce(failedResolve('network'), { type: 'RETRY', at: 40 });
    expect(state).toEqual({
      tag: 'resolving',
      input: LINK,
      via: 'input',
      at: 40,
      rateLimitRetries: 0,
      auto: undefined,
      previous: { code: 'network', at: 20 },
    });
    expect(commands).toEqual([
      { type: 'haptic', word: 'tap' },
      { type: 'load', input: LINK, at: 40, rateLimitRetries: 0 },
    ]);
  });

  it('resolving → ready.single: the one item selected, `select` and "Post ready"', () => {
    const { state, commands } = reduce(resolvingAt(10), { type: 'RESOLVED', load: 10, post: single });
    expect(state).toEqual({ ...readyState(single), selected: [0], mediaIndex: undefined });
    expect(commands).toEqual([{ type: 'haptic', word: 'select' }, { type: 'postReady' }]);
  });

  it('resolving → ready.multi: every available item selected at Best, or only item n of a /video/n link', () => {
    const withGap = makePost([video(1), video(2, { available: false }), photo(3), video(4)]);
    const all = reduce(resolvingAt(10), { type: 'RESOLVED', load: 10, post: withGap }).state;
    expect(all).toMatchObject({ tag: 'ready', selected: [0, 2, 3], quality: { all: 'best', overrides: {} } });
    const fromLink = reduce(resolvingAt(10, { input: VIDEO_2_LINK }), { type: 'RESOLVED', load: 10, post: multi, mediaIndex: 2 });
    expect(fromLink.state).toMatchObject({ tag: 'ready', selected: [1], mediaIndex: 2 });
  });

  it('ready: the same post again brings the sizes of its files, and changes nothing else', () => {
    const picked = readyState(multi, { selected: [1], quality: { all: 'data_saver', overrides: {} } });
    const sized = { ...multi, media: [...multi.media] };
    const { state, commands } = reduce(picked, { type: 'RESOLVED', load: 10, post: sized });
    expect(state).toEqual(picked);
    expect(state.tag === 'ready' && state.post).toBe(sized);
    expect(commands).toEqual([]);
    // Another post's sizes come too late.
    expect(reduce(picked, { type: 'RESOLVED', load: 10, post: { ...single, id: '99' } }).state).toBe(picked);
  });

  it('from Save on: sizes that come late reach the batch, and stay with the post for a cancel or a retry', () => {
    const sized = { ...single };
    const again: SaveEvent = { type: 'RESOLVED', load: 10, post: sized };
    for (const from of [activeState(single), failedTransfer, readyState(single, { batch: { id: 'b1', held: true } })]) {
      const { state, commands } = reduce(from, again);
      expect(state).toEqual(from);
      expect('post' in state && state.post).toBe(sized);
      expect(commands).toEqual([{ type: 'sizes', batchId: 'b1', post: sized }]);
    }
    // What is saved has its sizes from the files.
    const done = doneState(single);
    expect(reduce(done, again)).toEqual({ state: done, commands: [] });
  });

  it('resolving → ready: a share waits for Save like a paste; nothing saves by itself', () => {
    const { state, commands } = reduce(resolvingAt(10, { via: 'share' }), { type: 'RESOLVED', load: 10, post: single });
    expect(state).toEqual({ ...readyState(single, { via: 'share' }), mediaIndex: undefined });
    expect(commands).toEqual([{ type: 'haptic', word: 'select' }, { type: 'postReady' }]);
  });

  it('ready → active.downloading: Save starts the transfer, and its batch makes it active', () => {
    const pressed = reduce(readyState(single), { type: 'SAVE_PRESSED' });
    expect(pressed.state).toEqual(readyState(single));
    expect(pressed.commands).toEqual([
      { type: 'start', post: single, selected: [0], quality: { all: 'best', overrides: {} }, via: 'input' },
    ]);
    const { state, commands } = reduce(pressed.state, { type: 'SAVE', batchId: 'b1', at: 50 });
    expect(state).toEqual(activeState(single, { since: 50 }));
    expect(commands).toEqual([
      { type: 'haptic', word: 'start' },
      { type: 'screenBatch', batchId: 'b1' },
    ]);
  });

  it('ready: Save with nothing selected does nothing', () => {
    const none = readyState(multi, { selected: [] });
    expect(reduce(none, { type: 'SAVE_PRESSED' })).toEqual({ state: none, commands: [] });
  });

  it('active.downloading → active.saving', () => {
    expect(reduce(activeState(single), { type: 'SAVING', batchId: 'b1', at: 60 })).toEqual({
      state: activeState(single, { phase: 'saving', since: 60 }),
      commands: [],
    });
  });

  it('active.saving → done', () => {
    const { state, commands } = reduce(activeState(single, { phase: 'saving' }), { type: 'DONE', batchId: 'b1', at: 70 });
    expect(state).toEqual(doneState(single, { at: 70 }));
    expect(commands).toEqual([{ type: 'saved' }]);
  });

  it('active.downloading → ready: Cancel holds the batch for the Undo bar', () => {
    const { state, commands } = reduce(activeState(single), { type: 'CANCEL', at: 80 });
    expect(state).toEqual(readyState(single, { batch: { id: 'b1', held: true } }));
    expect(commands).toEqual([
      { type: 'hold', batchId: 'b1' },
      { type: 'haptic', word: 'tap' },
    ]);
  });

  it('ready → active.downloading: Undo', () => {
    const held = readyState(single, { batch: { id: 'b1', held: true } });
    const { state, commands } = reduce(held, { type: 'UNDO_CANCEL', at: 90 });
    expect(state).toEqual(activeState(single, { since: 90 }));
    expect(commands).toEqual([
      { type: 'resume', batchId: 'b1' },
      { type: 'haptic', word: 'start' },
    ]);
  });

  it('done → resolving: Paste link pastes the copied link, exactly as in idle', () => {
    const fromDone = reduce(doneState(single), { type: 'PASTE', text: OTHER_LINK, source: 'clipboard', at: 100 });
    const fromIdle = reduce(IDLE, { type: 'PASTE', text: OTHER_LINK, source: 'clipboard', at: 100 });
    expect(fromDone.state).toEqual(fromIdle.state);
    expect(fromDone.state).toMatchObject({ tag: 'resolving', input: OTHER_LINK, via: 'input' });
    // Only the done batch is let go first: its rows stay on the downloads list.
    expect(fromDone.commands).toEqual([{ type: 'screenBatch', batchId: undefined }, ...fromIdle.commands]);
  });

  it('done → idle: Paste link with nothing usable, or an unreadable clipboard, ends as in idle, with the hint', () => {
    const nothing = reduce(doneState(single), { type: 'PASTE', text: 'hello', source: 'clipboard', at: 100 });
    expect(nothing).toEqual({
      state: { tag: 'idle', hint: { kind: 'clipboard', input: { kind: 'invalid' } } },
      commands: [{ type: 'screenBatch', batchId: undefined }],
    });
    expect(nothing.state).toEqual(reduce(IDLE, { type: 'PASTE', text: 'hello', source: 'clipboard', at: 100 }).state);
    expect(reduce(doneState(single), { type: 'PASTE_FAILED' })).toEqual({
      state: { tag: 'idle', hint: { kind: 'unreadable' } },
      commands: [{ type: 'screenBatch', batchId: undefined }],
    });
  });

  it('done → resolving · typing: the iOS Paste control, as in idle', () => {
    const link = reduce(doneState(single), { type: 'PASTE', text: OTHER_LINK, source: 'control', at: 100 });
    expect(link.state).toMatchObject({ tag: 'resolving', input: OTHER_LINK });
    expect(link.commands).toContainEqual({ type: 'focusPrimary', delay: 'frame' });
    expect(reduce(doneState(single), { type: 'PASTE', text: 'hello there', source: 'control', at: 100 }).state).toEqual({
      tag: 'typing',
      text: 'hello there',
      submitted: true,
    });
  });

  it('done → resolving: a new link', () => {
    const { state, commands } = reduce(doneState(single), { type: 'PASTE', text: OTHER_LINK, source: 'field', at: 100 });
    expect(state).toMatchObject({ tag: 'resolving', input: OTHER_LINK });
    expect(commands[0]).toEqual({ type: 'screenBatch', batchId: undefined });
  });

  it('failedTransfer · partial → active: retry', () => {
    for (const from of [failedTransfer, partialState]) {
      const { state, commands } = reduce(from, { type: 'RETRY', at: 110 });
      expect(state).toMatchObject({ tag: 'active', phase: 'downloading', batchId: 'b1', since: 110 });
      expect(commands).toEqual([
        { type: 'retry', batchId: 'b1' },
        { type: 'haptic', word: 'start' },
      ]);
    }
  });

  it('failedTransfer · partial → active: RETRY_ITEM retries that item alone (8.8)', () => {
    for (const from of [failedTransfer, partialState]) {
      const { state, commands } = reduce(from, { type: 'RETRY_ITEM', index: 0, at: 120 });
      expect(state).toMatchObject({ tag: 'active', phase: 'downloading', batchId: 'b1', since: 120 });
      expect(commands).toEqual([
        { type: 'retryItem', batchId: 'b1', mediaKey: from.tag === 'partial' ? multi.media[0]?.key : single.media[0]?.key },
        { type: 'haptic', word: 'start' },
      ]);
    }
  });

  it('active: a failed item is retried while the rest of the batch runs', () => {
    const running = activeState(multi);
    const { state, commands } = reduce(running, { type: 'RETRY_ITEM', index: 2, at: 120 });
    expect(state).toBe(running);
    expect(commands).toEqual([
      { type: 'retryItem', batchId: running.batchId, mediaKey: multi.media[2]?.key },
      { type: 'haptic', word: 'start' },
    ]);
  });

  it("an item's retry anywhere else, or past the media, does nothing", () => {
    expect(reduce(readyState(multi), { type: 'RETRY_ITEM', index: 0, at: 1 }).commands).toEqual([]);
    expect(reduce(doneState(multi), { type: 'RETRY_ITEM', index: 0, at: 1 }).commands).toEqual([]);
    expect(reduce(partialState, { type: 'RETRY_ITEM', index: 9, at: 1 })).toEqual({ state: partialState, commands: [] });
  });

  it('failedTransfer · partial → typing: new text', () => {
    for (const from of [failedTransfer, partialState]) {
      const { state, commands } = reduce(from, { type: 'TYPE', text: 'x.com/e' });
      expect(state).toEqual({ tag: 'typing', text: 'x.com/e', submitted: false });
      expect(commands).toEqual([{ type: 'screenBatch', batchId: undefined }]);
    }
  });
});

describe('2.5 states and rules beyond the arrows', () => {
  it('active.paused: offline plays `warning` once; resuming plays nothing', () => {
    const paused = reduce(activeState(single), { type: 'PAUSED', batchId: 'b1', at: 120 });
    expect(paused).toEqual({
      state: activeState(single, { phase: 'paused', since: 120 }),
      commands: [{ type: 'haptic', word: 'warning' }],
    });
    expect(reduce(paused.state, { type: 'PAUSED', batchId: 'b1', at: 121 }).commands).toEqual([]);
    expect(reduce(paused.state, { type: 'RESUMED', batchId: 'b1', at: 130 })).toEqual({
      state: activeState(single, { since: 130 }),
      commands: [],
    });
  });

  it('active → failedTransfer and partial, each shown once', () => {
    const error = engineError('download_failed');
    const failed = reduce(activeState(single), { type: 'FAILED', batchId: 'b1', error, at: 140 });
    expect(failed).toEqual({ state: { ...failedTransfer, error, at: 140 }, commands: [{ type: 'errorShown' }] });
    expect(reduce(failed.state, { type: 'FAILED', batchId: 'b1', error: engineError('download_failed'), at: 141 }).commands).toEqual([]);
    const someSaved = reduce(activeState(multi), {
      type: 'PARTIAL',
      batchId: 'b1',
      saved: 3,
      failed: 1,
      total: 4,
      failedWhile: 'download',
      at: 30,
    });
    expect(someSaved).toEqual({ state: partialState, commands: [{ type: 'errorShown' }] });
  });

  it('reports about another batch, or an old load, change nothing', () => {
    expect(reduce(activeState(single), { type: 'DONE', batchId: 'other', at: 1 }).state).toEqual(activeState(single));
    expect(reduce(resolvingAt(10), { type: 'RESOLVED', load: 9, post: single }).state).toEqual(resolvingAt(10));
    expect(
      reduce(resolvingAt(10), { type: 'RESOLVE_FAILED', load: 9, error: engineError('network'), at: 1, background: false }).state,
    ).toEqual(resolvingAt(10));
  });

  it('Dismiss: failedTransfer → ready with the bytes kept; partial → done with its saves', () => {
    expect(reduce(failedTransfer, { type: 'DISMISS', at: 150 })).toEqual({
      state: readyState(single, { batch: { id: 'b1', held: false } }),
      commands: [
        { type: 'dismiss', batchId: 'b1' },
        { type: 'haptic', word: 'tap' },
      ],
    });
    const { state } = reduce(partialState, { type: 'DISMISS', at: 150 });
    expect(state).toEqual(doneState(multi, { at: 150 }));
  });

  it('Save in a smaller quality after storage_full starts a new batch for the post', () => {
    const full: SaveState = { ...failedTransfer, error: engineError('storage_full') } as SaveState;
    expect(reduce(full, { type: 'SAVE_SMALLER' }).commands).toEqual([{ type: 'saveSmaller', batchId: 'b1' }]);
    expect(reduce(full, { type: 'SAVE', batchId: 'b2', at: 160 }).state).toMatchObject({
      tag: 'active',
      batchId: 'b2',
    });
  });

  it('Cancel is refused while saving to Photos', () => {
    expect(reduce(activeState(single, { phase: 'saving' }), { type: 'CANCEL', at: 1 }).commands).toEqual([]);
  });

  it("the Undo window's end commits the cancel; a cancel from the downloads list lands in ready too", () => {
    const held = readyState(single, { batch: { id: 'b1', held: true } });
    expect(reduce(held, { type: 'UNDO_EXPIRED' })).toEqual({
      state: readyState(single),
      commands: [
        { type: 'commitCancel', batchId: 'b1' },
        { type: 'screenBatch', batchId: undefined },
      ],
    });
    expect(reduce(activeState(single), { type: 'TRANSFER_CANCELED', batchId: 'b1', held: true }).state).toEqual(held);
    expect(reduce(activeState(single), { type: 'TRANSFER_CANCELED', batchId: 'b1', held: false })).toEqual({
      state: readyState(single),
      commands: [{ type: 'screenBatch', batchId: undefined }],
    });
    // Undo of a cancel from the downloads list: the held batch runs again.
    expect(reduce(held, { type: 'RESUMED', batchId: 'b1', at: 5 }).state).toEqual(activeState(single, { since: 5 }));
    // A cancel that held nothing (the items were already saving) goes on saving.
    expect(reduce(held, { type: 'SAVING', batchId: 'b1', at: 6 }).state).toEqual(activeState(single, { phase: 'saving', since: 6 }));
  });

  it('a new link while a cancel waits for Undo commits it', () => {
    const held = readyState(single, { batch: { id: 'b1', held: true } });
    expect(reduce(held, { type: 'PASTE', text: OTHER_LINK, source: 'field', at: 5 }).commands.slice(0, 2)).toEqual([
      { type: 'commitCancel', batchId: 'b1' },
      { type: 'screenBatch', batchId: undefined },
    ]);
  });

  it('selecting items: toggles and select-only in a grid, never an unavailable item or a single post', () => {
    const ready = readyState(multi);
    expect(reduce(ready, { type: 'TOGGLE_ITEM', index: 1 })).toEqual({
      state: { ...ready, selected: [0, 2, 3] },
      commands: [{ type: 'haptic', word: 'select' }],
    });
    expect(reduce({ ...ready, selected: [0] }, { type: 'TOGGLE_ITEM', index: 3 }).state).toMatchObject({ selected: [0, 3] });
    expect(reduce(ready, { type: 'SELECT_ONLY', index: 2 }).state).toMatchObject({ selected: [2] });
    const gap = readyState(makePost([video(1), video(2, { available: false })]));
    expect(reduce(gap, { type: 'TOGGLE_ITEM', index: 1 }).state).toEqual(gap);
    expect(reduce(readyState(single), { type: 'TOGGLE_ITEM', index: 0 }).state).toEqual(readyState(single));
  });

  it('a picked quality stays with the post', () => {
    const quality = { all: 'data_saver' as const, overrides: { [`${POST_ID}:1`]: '720p' } };
    expect(reduce(readyState(single), { type: 'PICK_QUALITY', quality }).state).toMatchObject({ quality });
    expect(reduce(readyState(single), { type: 'OPEN_QUALITY' }).commands).toEqual([{ type: 'openQuality' }]);
    // Only a post before its save has a quality to pick.
    expect(reduce(activeState(single), { type: 'OPEN_QUALITY' }).commands).toEqual([]);
  });

  it("typing: a paste into the field resolves at once; text that isn't a link waits, then hints", () => {
    expect(reduce({ tag: 'typing', text: 'x', submitted: false }, { type: 'PASTE', text: LINK, source: 'field', at: 3 }).state.tag).toBe(
      'resolving',
    );
    const text = reduce(IDLE, { type: 'PASTE', text: 'hello there', source: 'field', at: 3 });
    expect(text.state).toEqual({ tag: 'typing', text: 'hello there', submitted: true });
    const submitted = reduce({ tag: 'typing', text: 'hello', submitted: false }, { type: 'SUBMIT', at: 3 });
    expect(submitted).toEqual({ state: { tag: 'typing', text: 'hello', submitted: true }, commands: [] });
    expect(reduce({ tag: 'typing', text: '  ', submitted: false }, { type: 'SUBMIT', at: 3 }).commands).toEqual([]);
  });

  it('Paste link with nothing usable stays in idle with its hint; a failed read says so', () => {
    const parsed = { kind: 'invalid' as const };
    expect(reduce(IDLE, { type: 'PASTE', text: 'hello', source: 'clipboard', at: 1 }).state).toEqual({
      tag: 'idle',
      hint: { kind: 'clipboard', input: parsed },
    });
    expect(reduce(IDLE, { type: 'PASTE_FAILED' }).state).toEqual({ tag: 'idle', hint: { kind: 'unreadable' } });
    // The hint goes with the ×.
    expect(reduce({ tag: 'idle', hint: { kind: 'unreadable' } }, { type: 'CLEAR' }).state).toEqual(IDLE);
  });

  it('shared text without a post link is a card right away (8.5)', () => {
    const noLink = reduce(IDLE, { type: 'SHARE', text: 'just words', via: 'share', at: 5 });
    expect(noLink.state).toMatchObject({ tag: 'failedResolve', input: '', via: 'share', error: { code: 'invalid_link' } });
    expect(noLink.commands).toEqual([{ type: 'focusPrimary', delay: SHARE_FOCUS_DELAY_MS }, { type: 'errorShown' }]);
    expect(reduce(IDLE, { type: 'SHARE', text: 'https://youtube.com/watch?v=1', via: 'share', at: 5 }).state).toMatchObject({
      input: 'https://youtube.com/watch?v=1',
      error: { code: 'not_x_link' },
    });
    expect(reduce(IDLE, { type: 'SHARE', text: 'https://x.com/nasa', via: 'link', at: 5 }).state).toMatchObject({
      error: { code: 'unsupported_x_link' },
    });
  });

  it('resolving: × cancels the request with a tap', () => {
    expect(reduce(resolvingAt(10), { type: 'CLEAR' })).toEqual({
      state: IDLE,
      commands: [{ type: 'stopLoad' }, { type: 'haptic', word: 'tap' }],
    });
  });

  it('8.1, 8.2: which resolve errors play no haptic', () => {
    const fail = (from: SaveState, code: Parameters<typeof engineError>[0], at: number, background = false) =>
      reduce(from, { type: 'RESOLVE_FAILED', load: (from as { at: number }).at, error: engineError(code), at, background }).state;
    expect(fail(resolvingAt(10), 'network', 20, true)).toMatchObject({ quiet: true });
    expect(fail(resolvingAt(10), 'network', 20)).toMatchObject({ quiet: false });
    // An automatic retry failing the same way within 2 minutes.
    const auto = resolvingAt(10, { auto: 'reconnect', previous: { code: 'network', at: 5 } });
    expect(fail(auto, 'network', 5 + QUIET_REPEAT_MS - 1)).toMatchObject({ quiet: true });
    expect(fail(auto, 'network', 5 + QUIET_REPEAT_MS)).toMatchObject({ quiet: false });
    expect(fail(auto, 'offline', 20)).toMatchObject({ quiet: false });
    // A new 429 after a 429 restarts the countdown quietly, even after Retry now.
    expect(fail(resolvingAt(10, { previous: { code: 'rate_limited', at: 5 } }), 'rate_limited', 20)).toMatchObject({ quiet: true });
  });

  it('8.2, 8.11: rate-limit retries count in a row; Retry on an offline card while still offline sends nothing', () => {
    const limited = failedResolve('rate_limited', { rateLimitRetries: 1 });
    expect(reduce(limited, { type: 'RETRY', at: 50, auto: 'countdown' })).toEqual({
      state: expect.objectContaining({ tag: 'resolving', rateLimitRetries: 2, auto: 'countdown' }),
      commands: [{ type: 'load', input: LINK, at: 50, rateLimitRetries: 2 }],
    });
    expect(reduce(limited, { type: 'RETRY', at: 50 }).state).toMatchObject({ rateLimitRetries: 0 });
    const offline = failedResolve('offline');
    expect(reduce(offline, { type: 'RETRY', at: 50, offline: true })).toEqual({
      state: offline,
      commands: [{ type: 'haptic', word: 'tap' }],
    });
    expect(reduce(offline, { type: 'RETRY', at: 50, auto: 'reconnect' }).commands).toEqual([
      { type: 'load', input: LINK, at: 50, rateLimitRetries: 0 },
    ]);
  });

  it('Android Back: to idle from any post state; after a share, done returns to X unless another transfer runs', () => {
    expect(reduce(activeState(single), { type: 'BACK', otherTransferRunning: false })).toEqual({
      state: IDLE,
      commands: [{ type: 'screenBatch', batchId: undefined }],
    });
    expect(reduce(IDLE, { type: 'BACK', otherTransferRunning: false })).toEqual({ state: IDLE, commands: [] });
    const shared = doneState(single, { via: 'share' });
    expect(reduce(shared, { type: 'BACK', otherTransferRunning: false })).toEqual({ state: shared, commands: [{ type: 'exitApp' }] });
    expect(reduce(shared, { type: 'BACK', otherTransferRunning: true }).state).toEqual(IDLE);
  });
});

describe('14.7: SHARE is accepted in every state', () => {
  const states: [string, SaveState, SaveCommand[]][] = [
    ['idle', IDLE, []],
    ['typing', { tag: 'typing', text: 'x.com', submitted: false }, []],
    ['resolving', resolvingAt(10), [{ type: 'stopLoad' }]],
    ['failedResolve', failedResolve('network'), [{ type: 'stopLoad' }]],
    ['ready', readyState(single), []],
    [
      'ready, a cancel in its Undo window',
      readyState(single, { batch: { id: 'b1', held: true } }),
      [
        { type: 'commitCancel', batchId: 'b1' },
        { type: 'screenBatch', batchId: undefined },
      ],
    ],
    ['active (the transfer goes on in the downloads list)', activeState(single), [{ type: 'screenBatch', batchId: undefined }]],
    ['active.saving', activeState(single, { phase: 'saving' }), [{ type: 'screenBatch', batchId: undefined }]],
    ['done', doneState(single), [{ type: 'screenBatch', batchId: undefined }]],
    ['failedTransfer', failedTransfer, [{ type: 'screenBatch', batchId: undefined }]],
    ['partial', partialState, [{ type: 'screenBatch', batchId: undefined }]],
  ];
  for (const [name, from, left] of states) {
    it(name, () => {
      const { state, commands } = reduce(from, { type: 'SHARE', text: OTHER_LINK, via: 'share', at: 999 });
      expect(state).toEqual({ tag: 'resolving', input: OTHER_LINK, via: 'share', at: 999, rateLimitRetries: 0 });
      expect(commands.slice(0, left.length)).toEqual(left);
      expect(commands).toContainEqual({ type: 'load', input: OTHER_LINK, at: 999, rateLimitRetries: 0 });
    });
  }

  it('the same link shared twice runs again (`at` differs)', () => {
    const first = reduce(IDLE, { type: 'SHARE', text: LINK, via: 'share', at: 1 }).state;
    const again = reduce(first, { type: 'SHARE', text: LINK, via: 'share', at: 2 });
    expect(again.state).toMatchObject({ tag: 'resolving', at: 2 });
    expect(types(again.commands)).toEqual(['stopLoad', 'focusPrimary', 'haptic', 'remember', 'load']);
  });
});

describe('7.2: a share is the first frame', () => {
  it('draws the state a pending share leads to', () => {
    const share = shareEvent(LINK, 'share', 0);
    expect(share).toEqual({ type: 'SHARE', text: LINK, via: 'share', at: 0 });
    expect(withPendingShare(IDLE, share)).toMatchObject({ tag: 'resolving', input: LINK, via: 'share' });
    expect(withPendingShare(IDLE, shareEvent(LINK, undefined, 0))).toMatchObject({ tag: 'resolving', via: 'link' });
  });

  it('draws the stored state once the share is taken', () => {
    expect(withPendingShare(IDLE, undefined)).toBe(IDLE);
  });

  it('keys a share by its params, so the same params are taken once', () => {
    expect(shareKey(LINK, '1', 'share')).toBe(shareKey(LINK, '1', 'share'));
    expect(shareKey(LINK, '1', 'share')).not.toBe(shareKey(LINK, '2', 'share'));
    expect(shareKey(LINK, undefined, undefined)).not.toBe(shareKey(OTHER_LINK, undefined, undefined));
  });
});

describe('14.7: errors never trap', () => {
  const errors: [string, SaveState][] = [
    ['failedResolve', failedResolve('not_found')],
    ['failedResolve, shared text with no link', reduce(IDLE, { type: 'SHARE', text: 'words', via: 'share', at: 1 }).state],
    ['failedTransfer', failedTransfer],
    ['partial', partialState],
  ];
  for (const [name, from] of errors) {
    it(`${name}: a new link, typing, the × and Back all leave it`, () => {
      expect(reduce(from, { type: 'PASTE', text: OTHER_LINK, source: 'field', at: 5 }).state.tag).toBe('resolving');
      expect(reduce(from, { type: 'SHARE', text: OTHER_LINK, via: 'share', at: 5 }).state.tag).toBe('resolving');
      expect(reduce(from, { type: 'TYPE', text: 'x.com/e' }).state.tag).toBe('typing');
      expect(reduce(from, { type: 'CLEAR' }).state.tag).toBe('idle');
      expect(reduce(from, { type: 'BACK', otherTransferRunning: false }).state.tag).toBe('idle');
    });
  }

  it('each offers a primary that moves on: Retry, Dismiss, or a paste for shared text without a link', () => {
    expect(reduce(failedResolve('network'), { type: 'RETRY', at: 5 }).state.tag).toBe('resolving');
    expect(reduce(failedTransfer, { type: 'RETRY', at: 5 }).state.tag).toBe('active');
    expect(reduce(partialState, { type: 'RETRY', at: 5 }).state.tag).toBe('active');
    const noLink = reduce(IDLE, { type: 'SHARE', text: 'words', via: 'share', at: 1 }).state;
    expect(reduce(noLink, { type: 'PASTE', text: LINK, source: 'control', at: 5 }).state.tag).toBe('resolving');
    expect(reduce(noLink, { type: 'PASTE', text: 'nothing', source: 'clipboard', at: 5 }).state).toMatchObject({
      tag: 'idle',
      hint: { kind: 'clipboard' },
    });
  });
});

describe('14.7: done ends only by its exits', () => {
  const done = doneState(single, { at: 20_000 });
  const stays: SaveEvent[] = [
    { type: 'PASTE', text: '   ', source: 'field', at: 30_000 },
    { type: 'TYPE', text: '' },
    { type: 'SUBMIT', at: 30_000 },
    { type: 'CLEAR' },
    { type: 'RESOLVED', load: 20_000, post: single },
    { type: 'RESOLVE_FAILED', load: 20_000, error: engineError('network'), at: 30_000, background: false },
    { type: 'RETRY', at: 30_000 },
    { type: 'TOGGLE_ITEM', index: 0 },
    { type: 'SELECT_ONLY', index: 0 },
    { type: 'PICK_QUALITY', quality: { all: 'data_saver', overrides: {} } },
    { type: 'OPEN_QUALITY' },
    { type: 'SAVE_PRESSED' },
    { type: 'SAVE', batchId: 'b2', at: 30_000 },
    { type: 'SAVE_SMALLER' },
    { type: 'SAVING', batchId: 'b1', at: 30_000 },
    { type: 'PAUSED', batchId: 'b1', at: 30_000 },
    { type: 'RESUMED', batchId: 'b1', at: 30_000 },
    { type: 'DONE', batchId: 'b1', at: 30_000 },
    { type: 'FAILED', batchId: 'b1', error: engineError('save_failed'), at: 30_000 },
    { type: 'PARTIAL', batchId: 'b1', saved: 1, failed: 1, total: 2, failedWhile: 'save', at: 30_000 },
    { type: 'TRANSFER_CANCELED', batchId: 'b1', held: false },
    { type: 'CANCEL', at: 30_000 },
    { type: 'UNDO_CANCEL', at: 30_000 },
    { type: 'UNDO_EXPIRED' },
    { type: 'DISMISS', at: 30_000 },
    { type: 'APP_ACTIVE', at: 30_000, newClipboardLink: false },
    { type: 'APP_ACTIVE', at: 20_000 + DONE_SETTLE_MS - 1, newClipboardLink: true },
  ];
  for (const event of stays) {
    it(`stays on ${event.type}`, () => {
      expect(reduce(done, event)).toEqual({ state: done, commands: [] });
    });
  }

  it('exit 1: Paste link, as in idle: a new link, or the hint when the clipboard has none', () => {
    expect(reduce(done, { type: 'PASTE', text: OTHER_LINK, source: 'clipboard', at: 1 }).state.tag).toBe('resolving');
    expect(reduce(done, { type: 'PASTE', text: 'not a link', source: 'clipboard', at: 1 }).state).toMatchObject({ tag: 'idle', hint: {} });
    expect(reduce(done, { type: 'PASTE_FAILED' }).state).toEqual({ tag: 'idle', hint: { kind: 'unreadable' } });
  });

  it('exit 2: a new link, or new text', () => {
    expect(reduce(done, { type: 'PASTE', text: OTHER_LINK, source: 'control', at: 1 }).state.tag).toBe('resolving');
    expect(reduce(done, { type: 'SHARE', text: OTHER_LINK, via: 'share', at: 1 }).state.tag).toBe('resolving');
    expect(reduce(done, { type: 'TYPE', text: 'x' }).state.tag).toBe('typing');
  });

  it('exit 3: back in the app with a newly copied link, once done is 2 s old; the canvas keeps the post', () => {
    expect(reduce(done, { type: 'APP_ACTIVE', at: 20_000 + DONE_SETTLE_MS, newClipboardLink: true })).toEqual({
      state: { tag: 'idle', kept: { post: single, batchId: 'b1' } },
      commands: [{ type: 'screenBatch', batchId: undefined }],
    });
  });
});

describe('helpers', () => {
  it('inputText: the link from resolving on, empty while a transfer runs and after', () => {
    expect(inputText({ tag: 'typing', text: 'abc', submitted: false })).toBe('abc');
    expect(inputText(resolvingAt(1))).toBe(LINK);
    expect(inputText(readyState(single))).toBe(LINK);
    expect(inputText(activeState(single))).toBe('');
    expect(inputText(doneState(single))).toBe('');
  });

  it("6.2's paste heuristic: 8 or more characters, or a newline, in one change", () => {
    expect(changeIsPaste('', 'x.com/na')).toBe(true);
    expect(changeIsPaste('x.com/n', 'x.com/na')).toBe(false);
    expect(changeIsPaste('abc', 'abc\n')).toBe(true);
    expect(changeIsPaste('', 'abcdefg')).toBe(false);
  });

  it('section 5: one haptic per 150 ms, except success and error', () => {
    expect(allowHaptic('tap', 1000, 1100)).toBe(false);
    expect(allowHaptic('tap', 1000, 1150)).toBe(true);
    expect(allowHaptic('success', 1000, 1001)).toBe(true);
    expect(allowHaptic('error', 1000, 1001)).toBe(true);
    expect(allowHaptic('select', undefined, 0)).toBe(true);
  });

  it('9.6: the Undo window lasts 5 s, 8 s for a batch, 10 s with a screen reader', () => {
    expect(undoDurationMs(1, false)).toBe(5000);
    expect(undoDurationMs(3, false)).toBe(8000);
    expect(undoDurationMs(1, true)).toBe(10_000);
  });

  it('loadTarget: a post id with its item, or a short link', () => {
    expect(loadTarget(VIDEO_2_LINK)).toEqual({ id: POST_ID, mediaIndex: 2 });
    expect(loadTarget(LINK)).toEqual({ id: POST_ID });
    expect(loadTarget(SHORT_LINK)).toEqual({ shortLink: SHORT_LINK });
    expect(loadTarget('words')).toBeUndefined();
  });

  it('selectionsFor: each item with the variant its quality picks', () => {
    const post = makePost([video(1), gif(2), photo(3)]);
    const picked = selectionsFor(post, [0, 1, 2], { all: 'data_saver', overrides: {} });
    expect(picked.map((item) => item.variant?.label)).toEqual(['480p', 'GIF', undefined]);
    const override = selectionsFor(post, [0], { all: 'data_saver', overrides: { [`${POST_ID}:1`]: '720p' } });
    expect(override[0]?.variant?.label).toBe('720p');
  });

  describe('transferReport', () => {
    const job = (status: TransferJob['status'], extra: Partial<TransferJob> = {}): TransferJob => ({ status, stage: 'download', ...extra });
    it('reads the Charge phases and the endings', () => {
      expect(transferReport([job('done'), job('downloading')])).toEqual({ status: 'downloading' });
      expect(transferReport([job('queued')])).toEqual({ status: 'downloading' });
      expect(transferReport([job('paused', { pauseReason: 'offline' })])).toEqual({ status: 'offline' });
      expect(transferReport([job('paused', { pauseReason: 'cancel' }), job('saving')])).toEqual({ status: 'held' });
      expect(transferReport([job('saving', { stage: 'save' }), job('done')])).toEqual({ status: 'saving' });
      expect(transferReport([job('done'), job('cancelled')])).toEqual({ status: 'done' });
      expect(transferReport([job('cancelled')])).toEqual({ status: 'cancelled' });
    });

    it('partial unless the failure stops the whole batch (8.8)', () => {
      const failed = job('failed', { error: { code: 'download_failed' } });
      expect(transferReport([job('done'), failed, job('cancelled')])).toEqual({
        status: 'partial',
        saved: 1,
        failed: 1,
        total: 2,
        failedWhile: 'download',
      });
      const report = transferReport([job('done'), job('failed', { stage: 'save', error: { code: 'storage_full' } })]);
      expect(report.status).toBe('failed');
      expect(report.status === 'failed' && report.error).toBeInstanceOf(EngineError);
      expect(report.status === 'failed' && report.error.code).toBe('storage_full');
    });

    it('makes the matching events', () => {
      expect(transferEvent('b1', { status: 'downloading' }, 5)).toEqual({ type: 'RESUMED', batchId: 'b1', at: 5 });
      expect(transferEvent('b1', { status: 'saving' }, 5)).toEqual({ type: 'SAVING', batchId: 'b1', at: 5 });
      expect(transferEvent('b1', { status: 'offline' }, 5)).toEqual({ type: 'PAUSED', batchId: 'b1', at: 5 });
      expect(transferEvent('b1', { status: 'held' }, 5)).toEqual({ type: 'TRANSFER_CANCELED', batchId: 'b1', held: true });
      expect(transferEvent('b1', { status: 'done' }, 5)).toEqual({ type: 'DONE', batchId: 'b1', at: 5 });
    });
  });
});
