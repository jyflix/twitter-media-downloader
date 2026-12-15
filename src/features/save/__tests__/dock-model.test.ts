/**
 * dockModel() (src/features/save/dock-model.ts) against the contract of docs/DESIGN.md 6.1: every row on iOS and
 * Android, the iOS fallback (no system Paste control, as on web), and each row's caption focusability (12.1). Labels
 * follow 10.3; "Photos" reads "Gallery" on Android.
 */
import { describe, expect, it } from 'vitest';

import type { Side } from '@/copy';

import {
  type DockContext,
  type DockModel,
  dockModel,
  type ErrorExtras,
  ETA_REFRESH_MS,
  errorFor,
  noticeId,
  type SnapshotJob,
  saveButtonText,
  type TransferSnapshot,
  trackEta,
  transferSnapshot,
} from '../dock-model';
import { reduce, type SaveState } from '../machine';
import {
  activeState,
  doneState,
  engineError,
  gif,
  LINK,
  MB,
  makePost,
  POST_ID,
  photo,
  readyState,
  SHORT_LINK,
  VIDEO_2_LINK,
  video,
} from './fixtures';

const SIDES: Side[] = ['ios', 'android'];
const PHOTOS: Record<Side, string> = { ios: 'Photos', android: 'Gallery' };

const BASE: Omit<DockContext, 'error'> = {
  pasteButtonAvailable: true,
  clipboard: { kind: 'none' },
  nudgeDismissed: false,
  otherTransferRunning: false,
  shareable: false,
  offline: false,
  fontScale: 1,
  inputFocused: false,
};

/** The Dock for `state`, with the error view the save flow would pass. */
function dock(state: SaveState, side: Side, context: Partial<DockContext> = {}, extras: Partial<ErrorExtras> = {}): DockModel {
  const error = 'error' in context ? (context.error ?? null) : errorFor(state, side, { now: 0, ...extras });
  return dockModel(state, side, { ...BASE, ...context, error });
}

const single = makePost([video(1)]);
const IDLE: SaveState = { tag: 'idle' };

const running: TransferSnapshot = {
  count: 1,
  saved: 0,
  media: 'video',
  received: 14_930_000,
  total: 24_010_000,
  totalEstimated: false,
  fraction: 0.6219,
  started: true,
  queued: false,
  stalled: false,
  speed: 2_100_000,
  eta: 4.3,
  savedBytes: 0,
};

const saved: TransferSnapshot = {
  ...running,
  saved: 1,
  received: 24_010_000,
  fraction: 1,
  speed: undefined,
  eta: undefined,
  savedBytes: 24_010_000,
};

describe('6.1 rows 1–2: iOS idle, the system Paste control', () => {
  it('row 1: the nudge while a URL is on the clipboard and the nudge is not dismissed', () => {
    const model = dock(IDLE, 'ios', { clipboard: { kind: 'paste' } });
    expect(model.row).toBe(1);
    expect(model.notice).toMatchObject({
      variant: 'nudge',
      title: 'Copied a link? Tap Paste to check it.',
      dismiss: { action: { type: 'dismissSuggestion' }, label: 'Dismiss suggestion' },
    });
    expect(model.input).toEqual({ mode: 'empty', value: '', placeholder: 'Paste an X or Telegram link', clear: null, warning: false });
    expect(model.caption).toBeNull();
    expect(model.primary).toEqual({ kind: 'pasteControl' });
    expect(model.side).toEqual([]);
    // The system owns that tap: Magic Tap does nothing (6.1).
    expect(model.magicTap).toBeNull();
  });

  it('row 2: otherwise (nothing to paste, or the nudge dismissed)', () => {
    for (const context of [{}, { clipboard: { kind: 'paste' } as const, nudgeDismissed: true }]) {
      const model = dock(IDLE, 'ios', context);
      expect(model.row).toBe(2);
      expect(model.notice).toBeNull();
      expect(model.caption).toBeNull();
      expect(model.primary).toEqual({ kind: 'pasteControl' });
    }
  });

  it('the iOS fallback (no Paste control, as on web): our Paste link, no nudge', () => {
    const model = dock(IDLE, 'ios', { pasteButtonAvailable: false, clipboard: { kind: 'paste' } });
    expect(model.row).toBe(2);
    expect(model.notice).toBeNull();
    expect(model.primary).toMatchObject({
      kind: 'button',
      label: 'Paste link',
      icon: 'clipboard-paste',
      disabled: false,
      action: { type: 'pasteLink' },
    });
    expect(model.caption).toBeNull();
    expect(model.magicTap).toEqual({ type: 'pasteLink' });
    // Typing words that aren't a link adds no caption either.
    expect(dock({ tag: 'typing', text: 'hello', submitted: false }, 'ios', { pasteButtonAvailable: false }).caption).toBeNull();
  });
});

describe('6.1 rows 3–4: Android idle, Paste link', () => {
  it('row 3: a fresh X post link on the clipboard', () => {
    const model = dock(IDLE, 'android', { clipboard: { kind: 'link', link: `x.com/nasa/status/${POST_ID}`, text: `see ${LINK}` } });
    expect(model.row).toBe(3);
    expect(model.notice).toMatchObject({
      variant: 'suggestion',
      eyebrow: 'COPIED LINK',
      title: `x.com/nasa/status/${POST_ID}`,
      dismiss: { action: { type: 'dismissSuggestion' }, label: 'Not now' },
    });
    expect(model.caption).toEqual({ text: 'Tap Paste link to check this post', tone: 'secondary', focusable: true });
    // It uses the text already read: no second read.
    expect(model.primary).toMatchObject({
      kind: 'button',
      label: 'Paste link',
      icon: 'clipboard-paste',
      action: { type: 'pasteLink', text: `see ${LINK}` },
    });
    expect(model.input).toMatchObject({ mode: 'empty', placeholder: 'Paste an X or Telegram link' });
  });

  it('row 4: otherwise; Paste link reads the clipboard on tap', () => {
    const model = dock(IDLE, 'android');
    expect(model.row).toBe(4);
    expect(model.notice).toBeNull();
    expect(model.caption).toBeNull();
    expect(model.primary).toMatchObject({ kind: 'button', label: 'Paste link', action: { type: 'pasteLink' } });
    expect(model.magicTap).toEqual({ type: 'pasteLink' });
  });

  it('Paste link with nothing usable: its hint in the caption, still focusable (8.6)', () => {
    const empty = reduce(IDLE, { type: 'PASTE', text: 'hello', source: 'clipboard', at: 1 }).state;
    expect(dock(empty, 'android').caption).toEqual({
      text: 'No X or Telegram link on your clipboard',
      icon: 'info',
      tone: 'secondary',
      focusable: true,
    });
    const unreadable = reduce(IDLE, { type: 'PASTE_FAILED' }).state;
    expect(dock(unreadable, 'android').caption).toMatchObject({ text: "Couldn't read the clipboard", focusable: true });
    expect(dock(unreadable, 'android').input).toMatchObject({ mode: 'empty', value: '' });
  });
});

describe('6.1 row 5: typing', () => {
  for (const side of SIDES) {
    it(`${side}: Find post, disabled while empty; a link needs no caption, a hint is focusable`, () => {
      const detected = dock({ tag: 'typing', text: LINK, submitted: false }, side, { inputFocused: true });
      expect(detected.row).toBe(5);
      expect(detected.input).toEqual({
        mode: 'text',
        value: LINK,
        placeholder: 'Paste an X or Telegram link',
        clear: 'clear',
        clearLabel: 'Clear link',
        warning: false,
      });
      expect(detected.caption).toBeNull();
      expect(detected.primary).toMatchObject({
        kind: 'button',
        label: 'Find post',
        icon: 'search',
        disabled: false,
        action: { type: 'findPost' },
      });

      expect(dock({ tag: 'typing', text: SHORT_LINK, submitted: false }, side).caption).toBeNull();

      const nearMiss = dock({ tag: 'typing', text: 'https://x.com/nasa', submitted: false }, side);
      expect(nearMiss.caption).toEqual({ text: "That's a profile, not a post", icon: 'info', tone: 'secondary', focusable: true });
      expect(nearMiss.input).toMatchObject({ mode: 'text', warning: false });

      expect(dock({ tag: 'typing', text: 'hello', submitted: false }, side).caption).toBeNull();
      const invalid = dock({ tag: 'typing', text: 'hello', submitted: true }, side);
      expect(invalid.caption).toMatchObject({ text: 'Paste a link to an X or Telegram post', icon: 'info', focusable: true });
      expect(invalid.input.warning).toBe(true);

      const blank = dock({ tag: 'typing', text: '  ', submitted: false }, side);
      expect(blank.primary).toMatchObject({ disabled: true });
      expect(blank.magicTap).toBeNull();
    });
  }
});

describe('6.1 row 6: resolving', () => {
  const resolving = (input: string): SaveState => ({ tag: 'resolving', input, via: 'input', at: 1, rateLimitRetries: 0 });
  for (const side of SIDES) {
    it(`${side}: the Link Lift or the text, × cancels, the loading primary; the caption is hidden from screen readers`, () => {
      const model = dock(resolving(LINK), side, { resolve: { phase: 'fetching', slow: false, verySlow: false } });
      expect(model.row).toBe(6);
      expect(model.input).toMatchObject({
        mode: 'lift',
        value: LINK,
        lift: { title: 'Post by @nasa', link: `x.com/nasa/status/${POST_ID}` },
        clear: 'cancel',
        clearLabel: 'Cancel',
      });
      expect(dock(resolving(LINK), side, { inputFocused: true }).input.mode).toBe('text');
      expect(model.caption).toEqual({ text: 'Finding post…', tone: 'secondary', focusable: false });
      expect(model.primary).toMatchObject({ kind: 'button', label: 'Finding post…', disabled: true, loading: true });
      expect(model.magicTap).toBeNull();
      expect(dock(resolving(LINK), side, { resolve: { phase: 'fetching', slow: true, verySlow: false } }).caption?.text).toBe(
        'Still looking…',
      );
      expect(dock(resolving(LINK), side, { resolve: { phase: 'fetching', slow: true, verySlow: true } }).caption?.text).toBe(
        'Slow connection. Still trying…',
      );
    });

    it(`${side}: "Opening link…" while a t.co link is followed`, () => {
      expect(dock(resolving(SHORT_LINK), side).primary).toMatchObject({ label: 'Opening link…' });
      expect(dock(resolving(SHORT_LINK), side, { resolve: { phase: 'fetching', slow: false, verySlow: false } }).primary).toMatchObject({
        label: 'Finding post…',
      });
      expect(dock(resolving(SHORT_LINK), side).input.lift).toEqual({ title: 'X post', link: 't.co/abc123' });
    });
  }
});

describe('6.1 rows 7–10: ready.single', () => {
  for (const side of SIDES) {
    it(`${side} row 7: a video, with its size, quality and the QualityChip`, () => {
      const model = dock(readyState(single), side);
      expect(model.row).toBe(7);
      expect(model.notice).toBeNull();
      expect(model.input).toMatchObject({ mode: 'lift', lift: { title: 'Post by @nasa' }, clear: 'clear' });
      expect(model.caption).toEqual({ text: `Best quality · Saves to ${PHOTOS[side]}`, tone: 'secondary', focusable: false });
      expect(model.primary).toMatchObject({
        kind: 'button',
        label: 'Save video · 24 MB',
        shortLabel: 'Save video',
        icon: 'arrow-down-to-line',
        // One item drops the "~"; the spoken label still says "about" (10.3, 12.1).
        accessibilityLabel: 'Save video, about 24 megabytes',
        accessibilityHint: `Best quality · Saves to ${PHOTOS[side]}`,
        disabled: false,
        action: { type: 'save' },
        longPress: { type: 'openQuality' },
      });
      expect(model.side).toEqual([
        {
          kind: 'quality',
          label: '1080p',
          saver: false,
          accessibilityLabel: 'Quality: 1080p',
          accessibilityHint: 'Opens quality options',
          action: { type: 'openQuality' },
        },
      ]);
      expect(model.magicTap).toEqual({ type: 'save' });
    });

    it(`${side} row 7: Data saver, another quality, a quoted post's video like any other`, () => {
      const saver = dock(readyState(single, { quality: { all: 'data_saver', overrides: {} } }), side);
      expect(saver.caption?.text).toBe(`Data saver · Saves to ${PHOTOS[side]}`);
      expect(saver.primary).toMatchObject({ label: 'Save video · 6 MB' });
      expect(saver.side[0]).toMatchObject({ label: '480p', saver: true });
      const picked = dock(readyState(single, { quality: { all: 'best', overrides: { [`${POST_ID}:1`]: '720p' } } }), side);
      expect(picked.caption?.text).toBe(`720p · Saves to ${PHOTOS[side]}`);
      expect(picked.side[0]).toMatchObject({ label: '720p', saver: false });
      expect(dock(readyState(makePost([video(1)], { quoted: true })), side).caption?.text).toBe(`Best quality · Saves to ${PHOTOS[side]}`);
    });

    it(`${side} row 9: a GIF, with no size to name (X gives GIFs no bitrate, 9.4)`, () => {
      const post = makePost([gif(1)]);
      const model = dock(readyState(post), side);
      expect(model.row).toBe(9);
      expect(model.caption).toEqual({ text: `Saves to ${PHOTOS[side]} as a looping video`, tone: 'secondary', focusable: false });
      expect(model.primary).toMatchObject({ label: 'Save GIF', shortLabel: 'Save GIF', accessibilityLabel: 'Save GIF' });
      expect(model.side).toEqual([]);
    });

    it(`${side} row 10: a photo, with no size to name`, () => {
      const post = makePost([photo(1)]);
      const model = dock(readyState(post), side);
      expect(model.row).toBe(10);
      expect(model.caption).toEqual({ text: `Full size · Saves to ${PHOTOS[side]}`, tone: 'secondary', focusable: false });
      expect(model.primary).toMatchObject({ label: 'Save photo', accessibilityLabel: 'Save photo', longPress: undefined });
      expect(model.side).toEqual([]);
    });
  }
});

describe('6.1 rows 11–12: ready.multi', () => {
  const four = makePost([video(1, { scale: 1 }), video(2, { scale: 1 }), video(3, { scale: 1 }), video(4, { scale: 1 })]);
  for (const side of SIDES) {
    it(`${side} row 11: the count and the estimated total, the batch chip`, () => {
      const model = dock(readyState(four), side);
      expect(model.row).toBe(11);
      expect(model.caption).toEqual({ text: '4 of 4 selected · ~96 MB', tone: 'secondary', focusable: false });
      expect(model.primary).toMatchObject({
        label: 'Save 4 videos · ~96 MB',
        shortLabel: 'Save 4 videos',
        accessibilityLabel: 'Save 4 videos, about 96 megabytes',
        accessibilityHint: '4 of 4 selected · ~96 MB',
      });
      expect(model.side).toEqual([
        expect.objectContaining({ kind: 'quality', label: 'Best', saver: false, accessibilityLabel: 'Quality: Best' }),
      ]);
      expect(dock(readyState(four, { selected: [0, 2, 3] }), side).caption?.text).toBe('3 of 4 selected · ~72 MB');
    });

    it(`${side} row 11: from a /video/2 link`, () => {
      const model = dock(readyState(four, { input: VIDEO_2_LINK, mediaIndex: 2, selected: [1] }), side);
      expect(model.caption?.text).toBe('1 of 4 selected · from your link');
      // A count of 1 uses the type word, and one item drops the "~".
      expect(model.primary).toMatchObject({ label: 'Save video · 24 MB' });
    });

    it(`${side} row 11: Saver, Mixed, mixed types, and no chip without a video`, () => {
      expect(dock(readyState(four, { quality: { all: 'data_saver', overrides: {} } }), side).side[0]).toMatchObject({
        label: 'Saver',
        saver: true,
      });
      expect(dock(readyState(four, { quality: { all: 'best', overrides: { [`${POST_ID}:2`]: '720p' } } }), side).side[0]).toMatchObject({
        label: 'Mixed',
        saver: false,
      });
      const mixed = makePost([video(1, { scale: 1 }), photo(2), video(3, { scale: 1 }), photo(4)]);
      // Photos have no size, so neither has the batch: the caption is the count alone (`dock.caption.selectedCount`).
      const model = dock(readyState(mixed), side);
      expect(model.primary).toMatchObject({ label: 'Save 4 items', accessibilityLabel: 'Save 4 items' });
      expect(model.caption?.text).toBe('4 of 4 selected');
      const photos = dock(readyState(makePost([photo(1), photo(2)])), side);
      expect(photos.primary).toMatchObject({ label: 'Save 2 photos' });
      expect(photos.caption?.text).toBe('2 of 2 selected');
      expect(dock(readyState(makePost([photo(1), photo(2), photo(3)]), { selected: [0, 2] }), side).caption?.text).toBe('2 of 3 selected');
      expect(photos.side).toEqual([]);
      expect(dock(readyState(mixed, { selected: [1, 3] }), side).side).toEqual([]);
    });

    it(`${side} row 12: nothing selected`, () => {
      const model = dock(readyState(four, { selected: [] }), side);
      expect(model.row).toBe(12);
      expect(model.caption).toEqual({ text: 'Tap items to choose what to save', tone: 'secondary', focusable: true });
      expect(model.primary).toMatchObject({ kind: 'button', label: 'Select items to save', disabled: true });
      expect(model.side).toEqual([expect.objectContaining({ kind: 'quality', label: 'Best' })]);
      expect(model.magicTap).toBeNull();
    });
  }
});

describe('6.1 rows 14–17: active', () => {
  for (const side of SIDES) {
    it(`${side} row 14: downloading, with speed and ETA, Cancel ×`, () => {
      const model = dock(activeState(single), side, { transfer: running });
      expect(model.row).toBe(14);
      expect(model.notice).toBeNull();
      expect(model.input).toMatchObject({ mode: 'empty', placeholder: 'Paste the next link', clear: null });
      expect(model.caption).toEqual({ text: '2.1 MB/s · 5 s left', tone: 'secondary', focusable: false });
      expect(model.primary).toEqual({
        kind: 'charge',
        phase: 'running',
        fraction: 0.6219,
        left: '62%',
        right: '14.9 of 24.0 MB',
        accessibilityLabel: 'Downloading video',
        accessibilityValue: { min: 0, max: 100, now: 62, text: '62 percent, 14.9 of 24 megabytes' },
      });
      expect(model.side).toEqual([
        {
          kind: 'cancel',
          icon: 'x',
          accessibilityLabel: 'Cancel download',
          accessibilityHint: undefined,
          disabled: false,
          action: { type: 'cancel' },
        },
      ]);
      expect(model.magicTap).toBeNull();
    });

    it(`${side} row 14: the phases of 9.5 (starting, waiting for a slot, speed only, a batch)`, () => {
      const starting = dock(activeState(single), side, {
        transfer: { ...running, received: 0, total: undefined, fraction: undefined, started: false, speed: undefined, eta: undefined },
      });
      expect(starting.primary).toMatchObject({ phase: 'starting', left: '0%', right: 'Starting…' });
      expect(starting.caption).toBeNull();
      const queued = dock(activeState(single), side, {
        transfer: { ...running, received: 0, started: false, queued: true, speed: undefined, eta: undefined },
      });
      expect(queued.caption).toEqual({ text: 'Another save is still running', tone: 'secondary', focusable: false });
      expect(dock(activeState(single), side, { transfer: { ...running, eta: undefined } }).caption?.text).toBe('2.1 MB/s');
      const estimated = dock(activeState(single), side, {
        transfer: { ...running, total: 23_925_000, totalEstimated: true, eta: undefined },
      });
      expect(estimated.primary).toMatchObject({ right: '14.9 of ~23.9 MB' });
      const noTotal = dock(activeState(single), side, { transfer: { ...running, total: undefined, fraction: undefined, eta: undefined } });
      expect(noTotal.primary).toMatchObject({ left: undefined, right: '14.9 MB', accessibilityValue: { text: '14.9 megabytes' } });

      const four = makePost([video(1), video(2), video(3), video(4)]);
      const batch: TransferSnapshot = {
        ...running,
        count: 4,
        saved: 2,
        media: undefined,
        received: 54_200_000,
        total: 118_000_000,
        fraction: 0.4593,
        speed: 3_100_000,
        eta: 20.5,
      };
      const model = dock(activeState(four), side, { transfer: batch });
      expect(model.caption?.text).toBe('54.2 of 118 MB · 3.1 MB/s · 21 s left');
      // Before the ETA settles, the pair still leads (`progress.caption.batchSpeed`).
      expect(dock(activeState(four), side, { transfer: { ...batch, eta: undefined } }).caption?.text).toBe('54.2 of 118 MB · 3.1 MB/s');
      expect(model.primary).toMatchObject({ right: '2 of 4 saved', accessibilityLabel: 'Saving 4 items' });
      expect(model.side[0]).toMatchObject({ accessibilityLabel: 'Cancel downloads' });
    });

    it(`${side} row 14: the caption and the spoken value change once a second, the Charge's numbers with every event`, () => {
      const lastSecond: TransferSnapshot = { ...running, received: 12_000_000, fraction: 0.4998, speed: 1_900_000, eta: 6.3 };
      const model = dock(activeState(single), side, { transfer: running, transferEachSecond: lastSecond });
      expect(model.caption?.text).toBe('1.9 MB/s · 7 s left');
      expect(model.primary).toMatchObject({
        left: '62%',
        right: '14.9 of 24.0 MB',
        accessibilityValue: { now: 49, text: '49 percent, 12 of 24 megabytes' },
      });
    });

    it(`${side} row 15: stalled`, () => {
      const model = dock(activeState(single), side, { transfer: { ...running, stalled: true, speed: undefined, eta: undefined } });
      expect(model.row).toBe(15);
      expect(model.caption).toEqual({ text: '14.9 of 24.0 MB · waiting', tone: 'secondary', focusable: false });
      expect(model.primary).toMatchObject({ kind: 'charge', phase: 'stalled', left: '62%', right: 'Waiting for the file…' });
      expect(model.side[0]).toMatchObject({ kind: 'cancel', disabled: false });
      // 9.5: a stall while offline, before the download pauses, waits for the connection.
      const offline = dock(activeState(single), side, { offline: true, transfer: { ...running, stalled: true, speed: undefined } });
      expect(offline.primary).toMatchObject({ phase: 'stalled', right: 'Waiting for connection…' });
    });

    it(`${side} row 16: saving, Cancel disabled with its reason`, () => {
      const model = dock(activeState(single, { phase: 'saving' }), side, { transfer: { ...running, received: 24_010_000, fraction: 1 } });
      expect(model.row).toBe(16);
      expect(model.caption).toEqual({ text: '24.0 MB downloaded', tone: 'secondary', focusable: false });
      expect(model.primary).toMatchObject({ kind: 'charge', phase: 'saving', fraction: 1, center: `Saving to ${PHOTOS[side]}…` });
      expect(model.side).toEqual([
        {
          kind: 'cancel',
          icon: 'x',
          accessibilityLabel: 'Cancel download',
          accessibilityHint: `Saving to ${PHOTOS[side]} can't be canceled`,
          disabled: true,
          action: { type: 'cancel' },
        },
      ]);
    });

    it(`${side} row 17: paused offline, the warning notice`, () => {
      const state = activeState(single, { phase: 'paused', since: 77 });
      const model = dock(state, side, { transfer: { ...running, speed: undefined, eta: undefined }, offline: true });
      expect(model.row).toBe(17);
      expect(model.notice).toEqual({
        id: 'offline:b1:77',
        variant: 'warning',
        icon: 'wifi-off',
        title: "You're offline",
        body: "Your download continues when you're back",
      });
      expect(model.caption).toEqual({ text: 'Paused at 62% · 14.9 of 24.0 MB', tone: 'secondary', focusable: false });
      expect(model.primary).toMatchObject({ kind: 'charge', phase: 'offline', left: '62%', right: 'Waiting for connection…' });
      expect(model.side[0]).toMatchObject({ kind: 'cancel', disabled: false });
    });

    it(`${side}: a transfer from a share runs like any other, with no notice`, () => {
      for (const phase of ['downloading', 'saving'] as const) {
        expect(dock(activeState(single, { via: 'share', phase }), side, { transfer: running }).notice).toBeNull();
      }
    });
  }
});

describe('6.1 rows 18, 21 and 22: done', () => {
  for (const side of SIDES) {
    it(`${side} row 18: idle's Dock for the next link, with no notice and no side button: the canvas shows the save`, () => {
      const model = dock(doneState(single), side, { transfer: saved, shareable: true });
      expect(model.row).toBe(18);
      // "Saved to Photos" and Share are the stage's (7.1); the save flow speaks the save (12.2).
      expect(model.notice).toBeNull();
      expect(model.input).toMatchObject({ mode: 'empty', placeholder: 'Paste the next link' });
      // The Dock is idle's, for the next link: no caption.
      expect(model.caption).toBeNull();
      expect(model.caption).toEqual(dock(IDLE, side).caption);
      expect(model.side).toEqual([]);
    });

    it(`${side} row 18: no side button with or without a kept file, and none on a second row at large text`, () => {
      expect(dock(doneState(single), side, { transfer: saved, shareable: false }).side).toEqual([]);
      const large = dock(doneState(single), side, { transfer: saved, shareable: true, fontScale: 1.5 });
      expect(large.side).toEqual([]);
      expect(large.sideOnSecondRow).toBe(false);
    });
  }

  it("the primary is idle's, exactly: the iOS Paste control, with Magic Tap left to the system", () => {
    const model = dock(doneState(single), 'ios', { transfer: saved, shareable: true });
    expect(model.primary).toEqual(dock(IDLE, 'ios').primary);
    expect(model.primary).toEqual({ kind: 'pasteControl' });
    expect(model.magicTap).toBeNull();
  });

  it("the primary is idle's, exactly: Paste link where iOS has no Paste control, and on Android", () => {
    for (const [side, context] of [
      ['ios', { pasteButtonAvailable: false }],
      ['android', {}],
    ] as const) {
      const model = dock(doneState(single), side, { transfer: saved, ...context });
      expect(model.primary).toEqual(dock(IDLE, side, context).primary);
      expect(model.primary).toMatchObject({ kind: 'button', label: 'Paste link', icon: 'clipboard-paste', action: { type: 'pasteLink' } });
      expect(model.magicTap).toEqual({ type: 'pasteLink' });
    }
  });

  it("android: Paste link pastes the suggestion's text as idle's does, without a second read", () => {
    const clipboard = { kind: 'link', link: `x.com/nasa/status/${POST_ID}`, text: `see ${LINK}` } as const;
    const model = dock(doneState(single), 'android', { transfer: saved, clipboard });
    expect(model.primary).toEqual(dock(IDLE, 'android', { clipboard }).primary);
    expect(model.primary).toMatchObject({ action: { type: 'pasteLink', text: `see ${LINK}` } });
    // No notice of its own: the canvas confirms the save.
    expect(model.notice).toBeNull();
  });

  it('android row 21: after a share, no other transfer running: Back to X', () => {
    const model = dock(doneState(single, { via: 'share' }), 'android', { transfer: saved, shareable: true });
    expect(model.row).toBe(21);
    expect(model.notice).toBeNull();
    // Idle's caption names Paste link, which Back to X replaces here.
    expect(model.caption).toBeNull();
    expect(model.primary).toMatchObject({ kind: 'button', label: 'Back to X', action: { type: 'backToX' } });
    expect(model.magicTap).toEqual({ type: 'backToX' });
    expect(model.side).toEqual([]);
  });

  it('android row 22: after a share, another transfer running: Paste link', () => {
    const model = dock(doneState(single, { via: 'share' }), 'android', { transfer: saved, shareable: true, otherTransferRunning: true });
    expect(model.row).toBe(22);
    expect(model.notice).toBeNull();
    expect(model.caption).toEqual({ text: 'Another save is still running', tone: 'secondary', focusable: true });
    expect(model.primary).toEqual(dock(IDLE, 'android').primary);
    expect(model.side).toEqual([]);
  });

  it('ios after a share: the system breadcrumb returns to X, so row 18', () => {
    expect(dock(doneState(single, { via: 'share' }), 'ios', { transfer: saved }).row).toBe(18);
  });
});

describe('6.1 rows 23–25: errors', () => {
  const failedResolve = (
    code: Parameters<typeof engineError>[0],
    extra: Partial<Extract<SaveState, { tag: 'failedResolve' }>> = {},
  ): SaveState => ({
    tag: 'failedResolve',
    input: LINK,
    via: 'input',
    at: 1,
    rateLimitRetries: 0,
    error: engineError(code),
    failedAt: 2,
    quiet: false,
    ...extra,
  });

  for (const side of SIDES) {
    it(`${side} row 23: the link as it was, the error's caption (focusable) and primary`, () => {
      const notFound = dock(failedResolve('not_found'), side);
      expect(notFound.row).toBe(23);
      expect(notFound.notice).toBeNull();
      expect(notFound.input).toMatchObject({ mode: 'text', value: LINK, clear: 'clear', warning: false });
      expect(notFound.caption).toBeNull();
      expect(notFound.primary).toMatchObject({
        kind: 'button',
        label: 'Try another link',
        disabled: false,
        action: { type: 'error', action: { id: 'tryAnotherLink' } },
      });
      expect(notFound.side).toEqual([]);

      const offline = dock(failedResolve('offline'), side);
      expect(offline.caption).toEqual({ text: 'Waiting for connection…', tone: 'secondary', focusable: true });
      expect(offline.primary).toMatchObject({ label: 'Retry', icon: 'rotate-ccw', action: { type: 'error', action: { id: 'retry' } } });

      const otherSite = dock(failedResolve('not_x_link', { input: 'https://youtube.com/watch?v=1', via: 'share' }), side);
      expect(otherSite.input).toMatchObject({ mode: 'text', value: 'https://youtube.com/watch?v=1', clear: 'clear' });
    });

    it(`${side} row 23: shared text with no link: an empty input and a paste`, () => {
      const noLink = reduce(IDLE, { type: 'SHARE', text: 'just words', via: 'share', at: 1 }).state;
      const model = dock(noLink, side);
      expect(model.input).toMatchObject({ mode: 'empty', placeholder: 'Paste an X or Telegram link', clear: null });
      if (side === 'ios') {
        expect(model.primary).toEqual({ kind: 'pasteControl' });
        expect(dock(noLink, side, { pasteButtonAvailable: false }).primary).toMatchObject({
          label: 'Paste link',
          action: { type: 'pasteLink' },
        });
      } else {
        expect(model.primary).toMatchObject({
          kind: 'button',
          label: 'Paste link',
          icon: 'clipboard-paste',
          action: { type: 'pasteLink' },
        });
      }
    });

    it(`${side} row 24: failedTransfer, the notice with its mini bar, Dismiss ×`, () => {
      const { tag: _t, phase: _p, since: _s, ...context } = activeState(single);
      const state: SaveState = { tag: 'failedTransfer', ...context, error: engineError('download_failed'), at: 9 };
      const model = dock(
        state,
        side,
        {},
        { transfer: { count: 1, saved: 0, failed: 1, total: 1, media: 'video', received: 14_930_000, progress: 0.62, kept: 0.62 } },
      );
      expect(model.row).toBe(24);
      expect(model.notice).toMatchObject({
        id: 'failed:b1:9',
        variant: 'danger',
        icon: 'circle-alert',
        title: 'Download stopped at 62%',
        body: 'The connection dropped.',
        // iOS keeps nothing from a download that ends in an error (8.7).
        kept: side === 'android' ? 0.62 : undefined,
      });
      expect(model.input).toMatchObject({ mode: 'lift', value: LINK });
      expect(model.caption).toBeNull();
      expect(model.primary).toMatchObject({
        kind: 'button',
        label: 'Retry',
        disabled: false,
        action: { type: 'error', action: { id: 'retry' } },
      });
      expect(model.side).toEqual([
        { kind: 'dismiss', icon: 'x', accessibilityLabel: 'Dismiss', disabled: false, action: { type: 'dismiss' } },
      ]);
    });

    it(`${side} row 24: Photos access is off: Allow access, and Share before the × while the file is kept (8.7)`, () => {
      const { tag: _t, phase: _p, since: _s, ...context } = activeState(single);
      const state: SaveState = {
        tag: 'failedTransfer',
        ...context,
        error: engineError('permission_denied', { detail: 'blocked' }),
        at: 9,
      };
      const facts = { transfer: { count: 1, saved: 0, failed: 1, total: 1, media: 'video' as const, kept: 1 } };
      const model = dock(state, side, { shareable: true }, facts);
      expect(model.row).toBe(24);
      expect(model.notice).toMatchObject({
        variant: 'warning',
        icon: 'lock',
        title: side === 'ios' ? "Downloader can't add to Photos" : "Downloader can't add to Gallery",
        body: side === 'ios' ? 'Saving continues once Photos access is on.' : 'Saving continues once Storage access is on.',
        kept: 1,
      });
      expect(model.primary).toMatchObject({
        kind: 'button',
        label: 'Allow access',
        action: { type: 'error', action: { id: 'openSettings' } },
      });
      expect(model.side.map((button) => button.kind)).toEqual(['share', 'dismiss']);
      expect(model.side[0]).toEqual({
        kind: 'share',
        icon: side === 'ios' ? 'share' : 'share-2',
        accessibilityLabel: 'Share',
        disabled: false,
        action: { type: 'share' },
      });
      // Without a kept file there's nothing to share.
      expect(dock(state, side, { shareable: false }, facts).side.map((button) => button.kind)).toEqual(['dismiss']);
    });

    it(`${side} row 25: partial, Retry 1 item, Dismiss ×`, () => {
      const four = makePost([video(1), video(2), video(3), video(4)]);
      const { tag: _t, phase: _p, since: _s, ...context } = activeState(four);
      const state: SaveState = { tag: 'partial', ...context, saved: 3, failed: 1, total: 4, failedWhile: 'download', at: 9 };
      const model = dock(state, side);
      expect(model.row).toBe(25);
      expect(model.notice).toMatchObject({
        id: 'partial:b1:9',
        variant: 'warning',
        title: "Saved 3 of 4 · 1 couldn't download",
        announcement: "Saved 3 of 4. 1 couldn't download.",
      });
      expect(model.caption).toBeNull();
      expect(model.primary).toMatchObject({
        kind: 'button',
        label: 'Retry 1 item',
        action: { type: 'error', action: { id: 'retryItems' } },
      });
      expect(model.side).toEqual([expect.objectContaining({ kind: 'dismiss', accessibilityLabel: 'Dismiss' })]);
    });
  }

  it('every error row offers an enabled primary (errors never trap, 2.5)', () => {
    const { tag: _t, phase: _p, since: _s, ...context } = activeState(single);
    const states: SaveState[] = [
      failedResolve('not_found'),
      failedResolve('network'),
      failedResolve('x_changed'),
      failedResolve('unavailable'),
      { tag: 'failedTransfer', ...context, error: engineError('storage_full'), at: 1 },
      { tag: 'failedTransfer', ...context, error: engineError('permission_denied'), at: 1 },
      { tag: 'failedTransfer', ...context, error: engineError('save_failed'), at: 1 },
    ];
    for (const side of SIDES) {
      for (const state of states) {
        const { primary } = dock(state, side);
        expect(primary.kind === 'pasteControl' || (primary.kind === 'button' && !primary.disabled)).toBe(true);
      }
    }
  });
});

describe('layout rules', () => {
  it('font scale 1.3 and up moves the side buttons to a second row', () => {
    expect(dock(readyState(single), 'ios', { fontScale: 1.3 }).sideOnSecondRow).toBe(true);
    expect(dock(readyState(single), 'ios', { fontScale: 1.29 }).sideOnSecondRow).toBe(false);
    expect(dock(readyState(makePost([photo(1)])), 'ios', { fontScale: 2 }).sideOnSecondRow).toBe(false);
  });

  it('notice ids name the appearance, so each is announced once (12.2)', () => {
    expect(noticeId(doneState(single, { at: 5 }))).toBe('done:b1:5');
    expect(noticeId(activeState(single))).toBeUndefined();
    expect(noticeId(IDLE)).toBeUndefined();
  });

  it('the Save label names the size of the quality picked for the post (6.14)', () => {
    expect(saveButtonText(single, [0], { all: 'best', overrides: { [`${POST_ID}:1`]: '720p' } }, 'ios')).toEqual({
      label: 'Save video · 12 MB',
      shortLabel: 'Save video',
      accessibilityLabel: 'Save video, about 12 megabytes',
    });
  });
});

describe('transfers (9.5)', () => {
  const job = (extra: Partial<SnapshotJob>): SnapshotJob => ({
    status: 'downloading',
    stage: 'download',
    media: { type: 'video' },
    bytesWritten: 0,
    startedAt: 0,
    ...extra,
  });
  const options = { now: 10_000, stallMs: 2000, speedAfterMs: 1000 };

  it('sums the batch: the pair, the estimate flag and the 95% cap', () => {
    const snapshot = transferSnapshot(
      [
        job({ bytesWritten: 10 * MB, totalBytes: 20 * MB, speed: 2 * MB, lastProgressAt: 9900 }),
        job({ bytesWritten: 0, expectedBytes: 10 * MB, status: 'queued' }),
      ],
      options,
    );
    expect(snapshot).toMatchObject({
      count: 2,
      received: 10 * MB,
      total: 30 * MB,
      totalEstimated: true,
      started: true,
      queued: false,
      stalled: false,
      speed: 2 * MB,
    });
    expect(snapshot.fraction).toBeCloseTo(1 / 3);
    expect(snapshot.rawEta).toBeCloseTo(10);
    const nearlyEstimated = transferSnapshot([job({ bytesWritten: 9.9 * MB, expectedBytes: 10 * MB, lastProgressAt: 9900 })], options);
    expect(nearlyEstimated.fraction).toBe(0.95);
  });

  it('a download with no Content-Length shows its speed, but no ETA (9.5, "Estimated total only")', () => {
    const unsized = transferSnapshot([job({ bytesWritten: 4 * MB, expectedBytes: 10 * MB, speed: 2 * MB, lastProgressAt: 9900 })], options);
    expect(unsized).toMatchObject({ total: 10 * MB, totalEstimated: true, speed: 2 * MB, rawEta: undefined });
    // Before its first bytes the estimate is all there is for any item, so a queued one still counts by it.
    const sized = transferSnapshot([job({ bytesWritten: 4 * MB, totalBytes: 10 * MB, speed: 2 * MB, lastProgressAt: 9900 })], options);
    expect(sized.rawEta).toBeCloseTo(3);
  });

  it('stalls after 2 s without bytes, hiding the speed; speed waits 1 s and hides below 1 KB/s', () => {
    expect(transferSnapshot([job({ bytesWritten: MB, totalBytes: 2 * MB, speed: MB, lastProgressAt: 7000 })], options)).toMatchObject({
      stalled: true,
      speed: undefined,
    });
    expect(transferSnapshot([job({ bytesWritten: MB, totalBytes: 2 * MB, retrying: true })], options).stalled).toBe(true);
    expect(transferSnapshot([job({ bytesWritten: MB, speed: MB, startedAt: 9500, lastProgressAt: 9900 })], options).speed).toBeUndefined();
    expect(transferSnapshot([job({ bytesWritten: MB, speed: 900, lastProgressAt: 9900 })], options).speed).toBeUndefined();
  });

  it('waits for a slot, and reports what was saved', () => {
    expect(transferSnapshot([job({ status: 'queued' })], options)).toMatchObject({ queued: true, started: false });
    const done = transferSnapshot(
      [job({ status: 'done', stage: 'save', bytesWritten: 24 * MB, totalBytes: 24 * MB }), job({ status: 'cancelled' })],
      options,
    );
    expect(done).toMatchObject({ count: 1, saved: 1, media: 'video', savedBytes: 24 * MB, fraction: 1 });
  });

  it('the ETA shows once three samples 500 ms apart agree within 25%, then refreshes once a second', () => {
    let track = trackEta(undefined, 10, 0);
    track = trackEta(track, 9.6, 500);
    expect(track.shown).toBeUndefined();
    track = trackEta(track, 9.2, 1000);
    expect(track.shown).toEqual({ at: 1000, eta: 9.2 });
    track = trackEta(track, 8.7, 1500);
    expect(track.shown).toEqual({ at: 1000, eta: 9.2 });
    track = trackEta(track, 8.2, 1000 + ETA_REFRESH_MS);
    expect(track.shown).toEqual({ at: 2000, eta: 8.2 });
    // A stall hides it, and it starts over.
    expect(trackEta(track, undefined, 2500)).toEqual({ samples: [] });
    // Samples that disagree don't show.
    let shaky = trackEta(undefined, 10, 0);
    shaky = trackEta(shaky, 20, 500);
    shaky = trackEta(shaky, 10, 1000);
    expect(shaky.shown).toBeUndefined();
  });
});

describe('Telegram posts', () => {
  const telegram = (media: ReturnType<typeof video>[], text = 'Birthdays. You can add your date of birth.') => ({
    ...makePost(media),
    id: 'tg:telegram/300',
    url: 'https://t.me/telegram/300',
    platform: 'telegram' as const,
    text,
    segments: [{ kind: 'text' as const, text }],
  });
  const readyWith = (post: ReturnType<typeof telegram>): Extract<SaveState, { tag: 'ready' }> => ({
    tag: 'ready',
    post,
    via: 'input',
    input: 'https://t.me/telegram/300',
    selected: post.media.map((_, position) => position),
    quality: { all: 'best', overrides: {} },
  });

  it.each(SIDES)('%s row 26: a post of text only offers Copy text', (side) => {
    const model = dock(readyWith(telegram([])), side);
    expect(model.row).toBe(26);
    expect(model.primary).toMatchObject({
      kind: 'button',
      label: 'Copy text',
      icon: 'copy',
      disabled: false,
      action: { type: 'copyText' },
    });
    expect(model.caption?.text).toBe('Text only · Copies to your clipboard');
    expect(model.side).toEqual([
      {
        kind: 'share',
        icon: side === 'ios' ? 'share' : 'share-2',
        accessibilityLabel: 'Share text',
        disabled: false,
        action: { type: 'shareText' },
      },
    ]);
    expect(model.magicTap).toEqual({ type: 'copyText' });
    expect(model.input.lift).toEqual({ title: 'Post by @nasa', link: 't.me/telegram/300' });
  });

  it.each(SIDES)('%s: a video post with text has Copy text beside Save, and no quality to choose', (side) => {
    const model = dock(readyWith(telegram([video(1)])), side);
    expect(model.row).toBe(7);
    expect(model.primary).toMatchObject({ kind: 'button', action: { type: 'save' }, longPress: undefined });
    expect(model.side).toHaveLength(1);
    expect(model.side.at(-1)).toEqual({
      kind: 'copy',
      icon: 'copy',
      accessibilityLabel: 'Copy text',
      disabled: false,
      action: { type: 'copyText' },
    });
  });

  it('says when a Telegram post’s media stayed in Telegram', () => {
    expect(dock(readyWith({ ...telegram([]), mediaInApp: 1 }), 'ios').caption?.text).toBe('Its media stays in Telegram · Copies the text');
  });

  it.each(SIDES)('%s row 26 for an X post of text only too: Copy text and Share text', (side) => {
    const xText = { ...readyWith(telegram([])), post: { ...makePost([]), text: 'Thoughts on the new release?' } };
    const model = dock(xText, side);
    expect(model.row).toBe(26);
    expect(model.primary).toMatchObject({ label: 'Copy text', action: { type: 'copyText' } });
    expect(model.side.map((button) => button.action)).toEqual([{ type: 'shareText' }]);
  });

  it('a video post without text has no Copy text, and X posts never do', () => {
    expect(dock(readyWith(telegram([video(1)], '')), 'ios').side.some((button) => button.kind === 'copy')).toBe(false);
    expect(dock({ ...readyWith(telegram([video(1)])), post: single }, 'ios').side.some((button) => button.kind === 'copy')).toBe(false);
  });

  it('Back to Telegram after a share from Telegram on Android', () => {
    const { batch: _batch, ...context } = readyWith(telegram([video(1)]));
    const doneState: SaveState = { ...context, tag: 'done', via: 'share', batchId: 'b1', at: 0 };
    expect(dock(doneState, 'android').primary).toMatchObject({ label: 'Back to Telegram', action: { type: 'backToX' } });
  });
});
