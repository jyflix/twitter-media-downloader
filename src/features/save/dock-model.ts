/**
 * What the SaveDock draws (docs/DESIGN.md 6.1): `dockModel(state, side, context)` returns the notice, input, caption,
 * primary and side buttons for a state of the Save machine (./machine.ts), with every string resolved for the side.
 * The 6.1 table is its unit-test oracle, row by row on iOS and Android, plus the iOS fallback (no system Paste control,
 * as on web); 12.1 says which captions are in the focus order.
 *
 * It is pure. What the state doesn't hold comes in the context: the clipboard check, settings, the input's focus, the
 * resolve's hints, the Library, the transfer on screen (`transferSnapshot()`) and the error view (`errorFor()`).
 *
 * Where this differs from the 14.5 sketch:
 * - Text comes resolved, not as keys and params: the error rows get theirs resolved from errorView(), so every row
 *   reads one shape, and the quality sheet's footer can share the Save label (`saveButtonText()`).
 * - `error: ErrorView | null` replaces `hint: InputHint`: the hint, card or notice errorView() gives the state.
 * - The context adds what rows need beyond the sketch: the input's focus (Link Lift or text, rows 6–13), the resolve's
 *   phase and 4 s / 7 s hints (row 6), the Library (row 8, measured sizes) and the transfer on screen (rows 14–22).
 */
import { copyFor, type Side } from '@/copy';
import type { EngineErrorCode } from '@/engine/errors';
import {
  formatBytePair,
  formatBytes,
  formatBytesPrecise,
  formatEta,
  formatInteger,
  formatPercent,
  formatSpeed,
  percentFloor,
  spokenBytePair,
  spokenBytes,
  spokenBytesPrecise,
} from '@/engine/format';
import { parseInput } from '@/engine/links';
import { pickVariant } from '@/engine/quality';
import type { Media, MediaType, ParsedInput, Post, QualityPreference, VideoMedia } from '@/engine/types';
import { type ErrorAction, type ErrorInfo, type ErrorView, errorView, type LinkArrival, type SpaceInfo } from '@/features/errors';
import type { ColorToken, IconName, NoticeVariant } from '@/ui';

import { type ActiveState, chosenVariant, hasVideo, type QualityChoice, type SaveState, type TransferJob, type Via } from './machine';

// --- What the Dock reads -------------------------------------------------------------------------

/** The clipboard check (6.3): iOS knows only that a URL is there; Android has read an X post link not offered before. */
export type ClipboardOffer =
  | { readonly kind: 'none' }
  | { readonly kind: 'paste' }
  /** `text` is what was read (Paste link pastes it without a second read); `link` is what the notice shows. */
  | { readonly kind: 'link'; readonly link: string; readonly text: string };

/** The fields of a LibraryItem (src/core/library.ts) the Dock reads. */
export interface LibraryEntry {
  readonly id: string;
  readonly mediaKey: string;
  /** The video's quality label ("1080p"). */
  readonly quality?: string;
  /** Measured. */
  readonly bytes?: number;
  /** The app's copy; undefined when none is kept, or it was removed. */
  readonly fileUri?: string;
  readonly savedAt: number;
}

/** A load under way (PostQuery `loading`, src/core/posts.ts). */
export interface ResolveProgress {
  /** `resolving`: following a short link ("Opening link…"). */
  readonly phase: 'resolving' | 'fetching';
  /** 4 s: "Still looking…". */
  readonly slow: boolean;
  /** 7 s: "Slow connection. Still trying…". */
  readonly verySlow: boolean;
}

/** The batch on screen, as the Charge, its caption and the done notice tell it (9.5, 6.15, 6.17). */
export interface TransferSnapshot {
  /** Items, the cancelled ones left out. */
  readonly count: number;
  readonly saved: number;
  /** The media type of a one-item transfer. */
  readonly media?: MediaType;
  /** Bytes received across the batch. */
  readonly received: number;
  /** The batch's size: the server's, else the estimate. Undefined while any item has neither. */
  readonly total?: number;
  /** Some of `total` is an estimate: "~" in the pair, percent held at 95%. */
  readonly totalEstimated: boolean;
  /** 0 to 1 against `total`. */
  readonly fraction?: number;
  /** The response headers or the first bytes arrived: "Starting…" until then. */
  readonly started: boolean;
  /** Every item still to go waits for a slot behind other transfers (9.5). */
  readonly queued: boolean;
  /** 2 s without bytes, or a silent retry (9.5). */
  readonly stalled: boolean;
  /** Bytes per second, from 1 s on; undefined below 1 KB/s and while stalled. */
  readonly speed?: number;
  /** Remaining bytes over the speed, before the stability rule (`trackEta()`). */
  readonly rawEta?: number;
  /** The ETA once stable (9.5), from `trackEta()`. */
  readonly eta?: number;
  /** Measured bytes of the saved items. */
  readonly savedBytes: number;
  /** Every saved item went to Photos. */
  readonly savedToPhotos: boolean;
  /** The Library kept a copy of a saved item: the notice's ›, Play and Share. */
  readonly libraryItemId?: string;
}

export interface DockContext {
  /** `Clipboard.isPasteButtonAvailable`: the system Paste control can be drawn (iOS 16+). */
  readonly pasteButtonAvailable: boolean;
  readonly clipboard: ClipboardOffer;
  /** The nudge's × was tapped and nothing was copied since. */
  readonly nudgeDismissed: boolean;
  /** A transfer other than the one on screen is in progress (rows 21–22). */
  readonly otherTransferRunning: boolean;
  readonly saveToPhotos: boolean;
  readonly qualityPreference: QualityPreference;
  readonly offline: boolean;
  readonly fontScale: number;
  /** The SmartInput has focus: the raw text shows instead of the Link Lift (6.2). */
  readonly inputFocused: boolean;
  /** `errorFor()` for the state: an inline hint, the resolve error's card, or a transfer notice. */
  readonly error: ErrorView | null;
  /** The load under way, in `resolving`. */
  readonly resolve?: ResolveProgress;
  readonly library: readonly LibraryEntry[];
  /** The batch on screen, from `active` to `partial`. */
  readonly transfer?: TransferSnapshot;
  /**
   * The batch as it stood at the last once-a-second refresh: the speed and ETA caption and the Charge's accessibility
   * value read it, while the Charge's own numbers follow `transfer` (12.1, 14.5). Default: `transfer`.
   */
  readonly transferEachSecond?: TransferSnapshot;
}

// --- What the Dock draws -------------------------------------------------------------------------

/** What a Dock control does; useSaveFlow() runs it. */
export type DockAction =
  /** Paste link: pastes `text` when the suggestion already read it, else reads the clipboard (6.3). */
  | { readonly type: 'pasteLink'; readonly text?: string }
  | { readonly type: 'findPost' }
  | { readonly type: 'save' }
  /** Choose quality: `/quality` in `save` mode (row 13). */
  | { readonly type: 'chooseQuality' }
  /** The QualityChip, or a long-press on Save: `/quality` in `pick` mode. */
  | { readonly type: 'openQuality' }
  | { readonly type: 'cancel' }
  | { readonly type: 'saveAnother' }
  | { readonly type: 'backToX' }
  | { readonly type: 'play'; readonly itemId: string }
  | { readonly type: 'share'; readonly itemId: string }
  /** Dismiss × on a transfer notice (rows 24–25). */
  | { readonly type: 'dismiss' }
  /** × on the first auto-save's `info` notice. */
  | { readonly type: 'dismissNotice' }
  /** × on the nudge (iOS) or the suggestion (Android, "Not now"). */
  | { readonly type: 'dismissSuggestion' }
  /** The success notice: the Library, highlighting the item. */
  | { readonly type: 'openLibrary'; readonly itemId?: string }
  /** The dedupe notice: the Player for that item. */
  | { readonly type: 'playSaved'; readonly itemId: string }
  /** An action errorView() decided (section 8). */
  | { readonly type: 'error'; readonly action: ErrorAction };

export type DockRow = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25;

export interface DockNotice {
  /** NoticeRow announces a `success`, `warning` or `danger` notice once per id (12.2). */
  readonly id: string;
  readonly variant: NoticeVariant;
  readonly title: string;
  readonly body?: string;
  /** `suggestion`: "COPIED FROM X" above the link. */
  readonly eyebrow?: string;
  /** Section 8's icon; undefined: the variant's own. */
  readonly icon?: IconName;
  /** The mini bar of a failed transfer: the share of the file kept, 0 to 1. */
  readonly kept?: number;
  /** The whole row is a button. */
  readonly action?: DockAction;
  /** A trailing › (with `action`). */
  readonly chevron: boolean;
  readonly dismiss?: { readonly action: DockAction; readonly label: string };
  /** What announce() says instead of "{title}. {body}". */
  readonly announcement?: string;
}

export interface DockInput {
  /** `empty`: the placeholder. `text`: the raw text. `lift`: the Link Lift over it (blurred, post detected, 6.2). */
  readonly mode: 'empty' | 'text' | 'lift';
  /** The field's text, and its accessibility value. */
  readonly value: string;
  readonly placeholder: string;
  /** The Link Lift's lines: "Post by @nasa", and the link without its scheme (middle-truncated when drawn). */
  readonly lift?: { readonly title: string; readonly link: string };
  readonly icon: 'link' | 'circle-check' | 'link-2-off';
  readonly iconColor: Extract<ColorToken, 'text.tertiary' | 'text.secondary' | 'status.success'>;
  /** The ×: Clear link, or Cancel while resolving. */
  readonly clear: 'clear' | 'cancel' | null;
  readonly clearLabel?: string;
  /** The 1.5 pt `status.warning` outline: "Paste a link to a post on X" (8.6). */
  readonly warning: boolean;
}

export interface DockCaption {
  readonly text: string;
  /** A hint's 16 pt icon. */
  readonly icon?: IconName;
  /** `success`: the detected check in `status.success`; otherwise `text.secondary`. */
  readonly tone: 'secondary' | 'success';
  /** In the focus order: it carries a hint or an error (12.1). Hidden when the primary, Charge or notice carries it. */
  readonly focusable: boolean;
}

export interface DockButton {
  readonly kind: 'button';
  readonly label: string;
  /** The label without " · {size}", for when the whole label doesn't fit (10.3). */
  readonly shortLabel?: string;
  readonly accessibilityLabel?: string;
  readonly accessibilityHint?: string;
  readonly icon?: IconName;
  readonly disabled: boolean;
  /** Row 6: the spinner, with `busy` and `disabled` for screen readers. */
  readonly loading: boolean;
  readonly action: DockAction;
  /** A long-press on Save opens the quality sheet in `pick` mode (6.4). */
  readonly longPress?: DockAction;
}

export interface DockCharge {
  readonly kind: 'charge';
  readonly phase: 'starting' | 'running' | 'stalled' | 'saving' | 'offline';
  /** 0 to 1; undefined without a total (the seed, with the sheen still passing). */
  readonly fraction?: number;
  /** "62%"; undefined: hidden. */
  readonly left?: string;
  /** "14.9 of 24.0 MB", "2 of 4 saved", "Starting…", "Waiting for X…", "Waiting for connection…". */
  readonly right?: string;
  /** Saving: "Saving to Photos…", centered. */
  readonly center?: string;
  /** "Downloading video", "Saving 4 items". */
  readonly accessibilityLabel: string;
  /** "62 percent, 14.9 of 24 megabytes". */
  readonly accessibilityValue: { readonly min: 0; readonly max: 100; readonly now?: number; readonly text: string };
}

export type DockPrimary = { readonly kind: 'pasteControl' } | DockButton | DockCharge;

export type DockSideButton =
  | {
      readonly kind: 'quality';
      /** "1080p", or "Best", "Saver" or "Mixed" for a batch (6.6). */
      readonly label: string;
      /** The Data saver dot. */
      readonly saver: boolean;
      readonly accessibilityLabel: string;
      readonly accessibilityHint: string;
      readonly action: DockAction;
    }
  | {
      readonly kind: 'cancel' | 'dismiss' | 'play' | 'share';
      readonly icon: IconName;
      readonly accessibilityLabel: string;
      readonly accessibilityHint?: string;
      readonly disabled: boolean;
      readonly action: DockAction;
    };

export interface DockModel {
  /** The 6.1 row. */
  readonly row: DockRow;
  readonly notice: DockNotice | null;
  readonly input: DockInput;
  /** Null: the row stays empty (its 18 pt are always reserved). */
  readonly caption: DockCaption | null;
  readonly primary: DockPrimary;
  readonly side: readonly DockSideButton[];
  /** Font scale 1.3 and up: the side buttons move to a second row (6.1). */
  readonly sideOnSecondRow: boolean;
  /** What Magic Tap runs: the primary's action. Null for the iOS Paste control (the system owns that tap), the Charge
   * and a disabled or loading primary (6.1). */
  readonly magicTap: DockAction | null;
}

// --- dockModel -----------------------------------------------------------------------------------

type Copy = ReturnType<typeof copyFor>;

interface Parts {
  readonly row: DockRow;
  readonly notice?: DockNotice | null;
  readonly input: DockInput;
  readonly caption?: DockCaption | null;
  readonly primary: DockPrimary;
  readonly side?: readonly DockSideButton[];
}

export function dockModel(state: SaveState, side: Side, context: DockContext): DockModel {
  const copy = copyFor(side);
  const parts = partsFor(state, side, copy, context);
  const buttons = parts.side ?? [];
  const { primary } = parts;
  return {
    row: parts.row,
    notice: parts.notice ?? null,
    input: parts.input,
    caption: parts.caption ?? null,
    primary,
    side: buttons,
    sideOnSecondRow: context.fontScale >= 1.3 && buttons.length > 0,
    magicTap: primary.kind === 'button' && !primary.disabled && !primary.loading ? primary.action : null,
  };
}

function partsFor(state: SaveState, side: Side, copy: Copy, c: DockContext): Parts {
  switch (state.tag) {
    case 'firstRun':
    case 'idle':
      return home(side, copy, c);
    case 'typing':
      return typing(state.text, side, copy, c);
    case 'resolving':
      return resolving(state.input, copy, c);
    case 'ready':
      return ready(state, side, copy, c);
    case 'active':
      return active(state, side, copy, c);
    case 'done':
      return done(state, side, copy, c);
    case 'failedResolve':
      return failedResolve(state.input, copy, c);
    case 'failedTransfer':
    case 'partial':
      return transferError(state, copy, c);
  }
}

// --- Rows 1–4: idle ------------------------------------------------------------------------------

function home(side: Side, { t }: Copy, c: DockContext): Parts {
  const input = emptyInput(t('input.placeholder'));
  // Paste link with nothing usable: its hint replaces the idle caption (8.6).
  const hint = c.error?.caption ? hintCaption(c.error.caption) : null;
  const idleCaption: DockCaption = { text: idleHint(side, c), tone: 'secondary', focusable: true };
  const pasteLink: DockButton = button(t('dock.primary.pasteLink'), { type: 'pasteLink' }, { icon: 'clipboard-paste' });

  if (side === 'ios') {
    // Without the system Paste control (iOS 15 and older, web), our Paste link reads the clipboard on tap (6.1).
    if (!c.pasteButtonAvailable) return { row: 2, input, caption: hint ?? idleCaption, primary: pasteLink };
    const nudge = c.clipboard.kind === 'paste' && !c.nudgeDismissed;
    return {
      row: nudge ? 1 : 2,
      notice: nudge
        ? {
            id: 'nudge',
            variant: 'nudge',
            title: t('dock.notice.nudge'),
            chevron: false,
            dismiss: { action: { type: 'dismissSuggestion' }, label: t('a11y.notice.dismissNudge') },
          }
        : null,
      input,
      caption: hint ?? idleCaption,
      primary: { kind: 'pasteControl' },
    };
  }

  const offer = c.clipboard.kind === 'link' ? c.clipboard : undefined;
  if (!offer) return { row: 4, input, caption: hint ?? idleCaption, primary: pasteLink };
  return {
    row: 3,
    notice: {
      id: `suggestion:${offer.link}`,
      variant: 'suggestion',
      eyebrow: t('dock.notice.suggestionEyebrow'),
      title: offer.link,
      chevron: false,
      dismiss: { action: { type: 'dismissSuggestion' }, label: t('a11y.notice.notNow') },
    },
    input,
    caption: hint ?? { text: t('dock.caption.suggestion'), tone: 'secondary', focusable: true },
    // The text was read already: no second read (6.3).
    primary: button(t('dock.primary.pasteLink'), { type: 'pasteLink', text: offer.text }, { icon: 'clipboard-paste' }),
  };
}

/**
 * The idle caption. The iOS fallback shows Paste link in the Paste control's place, so it takes the Android wording,
 * which names that button (11.4).
 */
function idleHint(side: Side, c: DockContext): string {
  return copyFor(side === 'ios' && !c.pasteButtonAvailable ? 'android' : side).t('dock.caption.idle');
}

// --- Row 5: typing -------------------------------------------------------------------------------

function typing(text: string, side: Side, { t }: Copy, c: DockContext): Parts {
  const parsed = parseInput(text);
  const detected = parsed.kind === 'post' || parsed.kind === 'short_link';
  const look = c.error?.input;
  const input: DockInput = {
    mode: text === '' ? 'empty' : 'text',
    value: text,
    placeholder: t('input.placeholder'),
    icon: detected ? 'circle-check' : (look?.icon ?? 'link'),
    iconColor: detected ? 'status.success' : (look?.color ?? 'text.tertiary'),
    clear: text === '' ? null : 'clear',
    clearLabel: text === '' ? undefined : t('a11y.input.clear'),
    warning: look?.outline === true,
  };
  let caption: DockCaption;
  if (detected) {
    caption = {
      text: t(parsed.kind === 'post' ? 'input.hint.detected' : 'input.hint.shortLink'),
      icon: 'circle-check',
      tone: 'success',
      focusable: true,
    };
  } else {
    caption = (c.error?.caption && hintCaption(c.error.caption)) ?? { text: t('dock.caption.idle'), tone: 'secondary', focusable: true };
    // errorView() words the idle hint for the side; the iOS fallback names its own button (11.4).
    if (caption.text === t('dock.caption.idle')) caption = { ...caption, text: idleHint(side, c) };
  }
  const primary = button(t('dock.primary.findPost'), { type: 'findPost' }, { icon: 'search', disabled: parsed.kind === 'empty' });
  return { row: 5, input, caption, primary };
}

// --- Row 6: resolving ----------------------------------------------------------------------------

function resolving(text: string, { t }: Copy, c: DockContext): Parts {
  const parsed = parseInput(text);
  // Before the load's first report, a short link is followed first (initialPostQuery).
  const following = c.resolve ? c.resolve.phase === 'resolving' : parsed.kind === 'short_link';
  let caption = t('dock.caption.finding');
  if (c.resolve?.verySlow) caption = t('dock.caption.slow');
  else if (c.resolve?.slow) caption = t('dock.caption.stillLooking');
  return {
    row: 6,
    input: { ...linkInput(text, liftFor(parsed, undefined, t), t, c), clear: 'cancel', clearLabel: t('a11y.input.cancel') },
    // The busy primary says it; only the 7 s line is announced, by the save flow (9.1, 12.1).
    caption: { text: caption, tone: 'secondary', focusable: false },
    primary: button(
      t(following ? 'dock.primary.openingLink' : 'dock.primary.findingPost'),
      { type: 'findPost' },
      { disabled: true, loading: true },
    ),
  };
}

// --- Rows 7–13: ready ----------------------------------------------------------------------------

function ready(state: Extract<SaveState, { tag: 'ready' }>, side: Side, copy: Copy, c: DockContext): Parts {
  const { t } = copy;
  const { post, selected, quality } = state;
  const input = linkInput(state.input, liftFor(parseInput(state.input), post, t), t, c);
  const ask = c.qualityPreference === 'ask';
  const chipAllowed = !ask;

  if (selected.length === 0) {
    const anyVideo = post.media.some((media) => media.type === 'video' && media.available);
    return {
      row: 12,
      input,
      caption: { text: t('dock.caption.selectHint'), tone: 'secondary', focusable: true },
      primary: button(t('dock.primary.selectItems'), { type: 'save' }, { disabled: true }),
      side:
        chipAllowed && anyVideo
          ? [chip(quality.all === 'data_saver' ? t('quality.chip.saver') : t('quality.chip.best'), quality.all === 'data_saver', t)]
          : [],
    };
  }
  if (ask && hasVideo(post, selected)) {
    // "Ask every time": the sheet picks the quality, and its footer saves (6.14).
    return {
      row: 13,
      input,
      caption: { text: t('dock.caption.askQuality'), tone: 'secondary', focusable: true },
      primary: button(t('dock.primary.chooseQuality'), { type: 'chooseQuality' }),
    };
  }

  const items = selected.flatMap((position) => post.media[position] ?? []);
  const withVideo = items.some((media) => media.type === 'video');
  const longPress: DockAction | undefined = withVideo ? { type: 'openQuality' } : undefined;

  if (post.media.length === 1 && items.length === 1) {
    const media = items[0] as Media;
    const saved = media.type === 'video' ? savedCopyOf(media, c.library) : undefined;
    const text = saveButtonText(post, selected, quality, side, c.library, { again: saved !== undefined });
    const captionText = singleCaption(media, post, quality, c.saveToPhotos, copy);
    const primary: DockButton = {
      ...button(text.label, { type: 'save' }, { icon: 'arrow-down-to-line' }),
      shortLabel: text.shortLabel,
      accessibilityLabel: text.accessibilityLabel,
      // The caption is the primary's hint, so it isn't a stop of its own (12.1).
      accessibilityHint: captionText,
      longPress,
    };
    const caption: DockCaption = { text: captionText, tone: 'secondary', focusable: false };
    if (media.type === 'video') {
      const variant = chosenVariant(media, quality);
      const chipSide = chipAllowed && variant ? [chip(variant.label, isSaverPick(media, variant.url), t)] : [];
      if (saved) {
        return {
          row: 8,
          notice: {
            id: `dedupe:${saved.id}`,
            variant: 'dedupe',
            title: t('dock.notice.dedupe'),
            action: { type: 'playSaved', itemId: saved.id },
            chevron: true,
          },
          input,
          caption,
          primary,
          side: chipSide,
        };
      }
      return { row: 7, input, caption, primary, side: chipSide };
    }
    return { row: media.type === 'gif' ? 9 : 10, input, caption, primary };
  }

  // ready.multi
  const text = saveButtonText(post, selected, quality, side, c.library);
  const captionText = multiCaption(state, items, c, copy);
  return {
    row: 11,
    input,
    caption: { text: captionText, tone: 'secondary', focusable: false },
    primary: {
      ...button(text.label, { type: 'save' }, { icon: 'arrow-down-to-line' }),
      shortLabel: text.shortLabel,
      accessibilityLabel: text.accessibilityLabel,
      accessibilityHint: captionText,
      longPress,
    },
    side: chipAllowed && withVideo ? [batchChip(items, quality, t)] : [],
  };
}

/** Rows 7, 9 and 10: the quality and where it saves, or whose quoted post it came from. */
function singleCaption(media: Media, post: Post, quality: QualityChoice, saveToPhotos: boolean, { t }: Copy): string {
  if (post.mediaSource) {
    const handle = post.mediaSource.author.handle;
    if (media.type === 'video') return t('post.quoted.video', { handle });
    if (media.type === 'gif') return t('post.quoted.gif', { handle });
    return t('post.quoted.photo', { handle });
  }
  if (media.type === 'gif') return saveToPhotos ? t('dock.caption.gif') : t('dock.caption.gifLibrary');
  if (media.type === 'photo') return saveToPhotos ? t('dock.caption.photo') : t('dock.caption.photoLibrary');
  const qualityText = videoQualityText(media, quality, t);
  return saveToPhotos ? t('dock.caption.video', { quality: qualityText }) : t('dock.caption.videoLibrary', { quality: qualityText });
}

/** "Best quality", "Data saver", or the picked variant's label ("720p"). */
function videoQualityText(media: VideoMedia, quality: QualityChoice, t: Copy['t']): string {
  const variant = chosenVariant(media, quality);
  if (!variant || variant.url === media.variants[0]?.url) return t('dock.caption.qualityBest');
  if (isSaverPick(media, variant.url)) return t('dock.caption.qualitySaver');
  return variant.label;
}

/** The variant is Data saver's pick, and not also the best. */
function isSaverPick(media: VideoMedia, url: string): boolean {
  return url === pickVariant(media, 'data_saver').url && url !== media.variants[0]?.url;
}

/** Row 11: "4 of 4 selected · ~118 MB", or "1 of 4 selected · from your link". */
function multiCaption(state: Extract<SaveState, { tag: 'ready' }>, items: readonly Media[], c: DockContext, copy: Copy): string {
  const { t } = copy;
  const { post, selected, quality, mediaIndex } = state;
  const counts = { selected: formatInteger(selected.length), total: formatInteger(post.media.length) };
  if (mediaIndex !== undefined && items.length === 1 && items[0]?.index === mediaIndex) return t('dock.caption.fromLink', counts);
  const size = selectionSize(post, selected, quality, c.library);
  if (size) return t('dock.caption.selected', { ...counts, size: formatBytes(size.bytes, { approximate: size.estimate }) });
  // No size to name (photos rarely have one): where they save instead, as one item's caption says it. 10.4 has no
  // count-only caption.
  const types = new Set(items.map((media) => media.type));
  if (types.has('video')) {
    const label = chipLabel(items, quality);
    const qualityText =
      label === 'best' ? t('dock.caption.qualityBest') : label === 'saver' ? t('dock.caption.qualitySaver') : t('quality.chip.mixed');
    return c.saveToPhotos ? t('dock.caption.video', { quality: qualityText }) : t('dock.caption.videoLibrary', { quality: qualityText });
  }
  if (types.has('photo')) return c.saveToPhotos ? t('dock.caption.photo') : t('dock.caption.photoLibrary');
  return c.saveToPhotos ? t('dock.caption.gif') : t('dock.caption.gifLibrary');
}

function chip(label: string, saver: boolean, t: Copy['t']): DockSideButton {
  return {
    kind: 'quality',
    label,
    saver,
    accessibilityLabel: t('a11y.quality.chip', { label }),
    accessibilityHint: t('a11y.quality.chipHint'),
    action: { type: 'openQuality' },
  };
}

/** Best when every selected video saves its best variant, Saver when every one saves Data saver's, else Mixed (6.6). */
function chipLabel(items: readonly Media[], quality: QualityChoice): 'best' | 'saver' | 'mixed' {
  const videos = items.filter((media): media is VideoMedia => media.type === 'video');
  const fits = (pick: 'best' | 'data_saver') =>
    videos.every((media) => chosenVariant(media, quality)?.url === pickVariant(media, pick).url);
  // A video with one variant fits both, so the batch control's value decides first.
  const first = quality.all;
  const second = first === 'best' ? 'data_saver' : 'best';
  if (fits(first)) return first === 'best' ? 'best' : 'saver';
  if (fits(second)) return second === 'best' ? 'best' : 'saver';
  return 'mixed';
}

function batchChip(items: readonly Media[], quality: QualityChoice, t: Copy['t']): DockSideButton {
  const label = chipLabel(items, quality);
  const text = label === 'best' ? t('quality.chip.best') : label === 'saver' ? t('quality.chip.saver') : t('quality.chip.mixed');
  return chip(text, label === 'saver', t);
}

/** A Library item of this video, the newest first: row 8's dedupe. */
function savedCopyOf(media: Media, library: readonly LibraryEntry[]): LibraryEntry | undefined {
  let newest: LibraryEntry | undefined;
  for (const item of library) {
    if (item.mediaKey === media.key && (newest === undefined || item.savedAt > newest.savedAt)) newest = item;
  }
  return newest;
}

// --- Sizes and the Save label (10.3) ---------------------------------------------------------------

export interface ItemSize {
  readonly bytes: number;
  /** From bitrate × duration: "~" in lists and totals, "about" when spoken. */
  readonly estimate: boolean;
}

/** A Library copy's measured size (the same video quality), else the variant's estimate; undefined when neither. */
export function itemSize(media: Media, quality: QualityChoice, library: readonly LibraryEntry[]): ItemSize | undefined {
  const variant = chosenVariant(media, quality);
  const label = media.type === 'video' ? variant?.label : undefined;
  const saved = library.find(
    (item) => item.mediaKey === media.key && item.bytes !== undefined && (label === undefined || item.quality === label),
  );
  if (saved?.bytes !== undefined) return { bytes: saved.bytes, estimate: false };
  if (variant?.estimatedBytes !== undefined) return { bytes: variant.estimatedBytes, estimate: true };
  return undefined;
}

/** The selection's size, when every item's is known or estimated (10.3). */
export function selectionSize(
  post: Post,
  selected: readonly number[],
  quality: QualityChoice,
  library: readonly LibraryEntry[],
): ItemSize | undefined {
  let bytes = 0;
  let estimate = false;
  for (const position of selected) {
    const media = post.media[position];
    if (!media) continue;
    const size = itemSize(media, quality, library);
    if (!size) return undefined;
    bytes += size.bytes;
    estimate = estimate || size.estimate;
  }
  return { bytes, estimate };
}

export interface SaveButtonText {
  /** "Save video · 24 MB", "Save 4 videos · ~118 MB". */
  readonly label: string;
  /** Without the size: "Save video". */
  readonly shortLabel: string;
  /** "Save video, about 24 megabytes". */
  readonly accessibilityLabel: string;
}

const SAVE_KEYS = {
  video: 'dock.primary.saveVideo',
  gif: 'dock.primary.saveGif',
  photo: 'dock.primary.savePhoto',
} as const;

/**
 * The Save label of rows 7–11 (10.3), which the quality sheet's footer reads too (6.14). One item drops the "~" to
 * stay short; its spoken label still says "about" for an estimate.
 */
export function saveButtonText(
  post: Post,
  selected: readonly number[],
  quality: QualityChoice,
  side: Side,
  library: readonly LibraryEntry[],
  options: { readonly again?: boolean } = {},
): SaveButtonText {
  const { t, tp } = copyFor(side);
  const types = new Set(selected.flatMap((position) => post.media[position]?.type ?? []));
  const count = selected.length;
  let action: string;
  if (options.again) action = t('dock.primary.saveAgain');
  else if (types.size > 1) action = t('dock.primary.saveItems', { count: formatInteger(count) });
  else action = tp(SAVE_KEYS[[...types][0] ?? 'video'], count);
  const size = selectionSize(post, selected, quality, library);
  if (!size) return { label: action, shortLabel: action, accessibilityLabel: action };
  const shown = formatBytes(size.bytes, { approximate: size.estimate && count > 1 });
  return {
    label: action + t('dock.primary.sizeSuffix', { size: shown }),
    shortLabel: action,
    accessibilityLabel: t('a11y.dock.saveSize', { action, size: spokenBytes(size.bytes, { approximate: size.estimate }) }),
  };
}

// --- Rows 14–17: active --------------------------------------------------------------------------

function active(state: ActiveState, side: Side, copy: Copy, c: DockContext): Parts {
  const { t, tp } = copy;
  const snapshot = c.transfer;
  const paced = c.transferEachSecond ?? snapshot;
  const count = snapshot?.count ?? state.selected.length;
  const input = emptyInput(t('input.placeholderNext'));
  const cancel = (disabled: boolean): DockSideButton => ({
    kind: 'cancel',
    icon: 'x',
    accessibilityLabel: tp('a11y.dock.cancel', count),
    accessibilityHint: disabled ? t('a11y.dock.cancelDisabled') : undefined,
    disabled,
    action: { type: 'cancel' },
  });
  // The first auto-save says so once (7.2); the offline notice outranks it (6.3).
  const autoSave: DockNotice | null = state.autoSaveNotice
    ? {
        id: `autoSave:${state.batchId}`,
        variant: 'info',
        title: t('dock.notice.autoSave'),
        chevron: false,
        dismiss: { action: { type: 'dismissNotice' }, label: t('a11y.notice.dismiss') },
      }
    : null;
  const charge = (phase: DockCharge['phase']) => chargeFor(phase, state, snapshot, paced, side, c);

  if (state.phase === 'saving') {
    const bytes = snapshot ? Math.max(snapshot.received, snapshot.total ?? 0) : undefined;
    return {
      row: 16,
      notice: autoSave,
      input,
      caption:
        bytes === undefined
          ? null
          : { text: t('progress.downloaded', { size: formatBytesPrecise(bytes) }), tone: 'secondary', focusable: false },
      primary: charge('saving'),
      // A save to Photos that has started can't be stopped (9.6).
      side: [cancel(true)],
    };
  }
  if (state.phase === 'paused') {
    return {
      row: 17,
      notice: {
        id: noticeId(state) ?? `offline:${state.batchId}`,
        variant: 'warning',
        icon: 'wifi-off',
        title: t('dock.notice.offlineTitle'),
        body: t('dock.notice.offlineBody'),
        chevron: false,
      },
      input,
      caption: snapshot ? pausedCaption(snapshot, t) : null,
      primary: charge('offline'),
      side: [cancel(false)],
    };
  }
  if (snapshot?.stalled) {
    return { row: 15, notice: autoSave, input, caption: waitingCaption(snapshot, t), primary: charge('stalled'), side: [cancel(false)] };
  }
  return {
    row: 14,
    notice: autoSave,
    input,
    caption: snapshot ? runningCaption(snapshot, paced ?? snapshot, t) : null,
    primary: charge(snapshot && !snapshot.queued && snapshot.started ? 'running' : 'starting'),
    side: [cancel(false)],
  };
}

/** The pair for captions and the Charge: "14.9 of 24.0 MB", "14.9 of ~23.9 MB", or "14.9 MB" with no total. */
function pairOf(snapshot: TransferSnapshot): string {
  if (snapshot.total === undefined) return formatBytesPrecise(snapshot.received);
  return formatBytePair(snapshot.received, snapshot.total, { approximate: snapshot.totalEstimated });
}

/**
 * Row 14: "2.1 MB/s · 5 s left"; batches "54.2 of 118 MB · 3.1 MB/s · 21 s left"; waiting for a slot (9.5). The
 * figures come from `paced`, refreshed once a second.
 */
function runningCaption(snapshot: TransferSnapshot, paced: TransferSnapshot, t: Copy['t']): DockCaption | null {
  if (snapshot.queued) return { text: t('dock.caption.anotherRunning'), tone: 'secondary', focusable: false };
  if (paced.speed === undefined) return null;
  const speed = formatSpeed(paced.speed);
  let text = speed;
  if (paced.eta !== undefined) {
    const eta = formatEta(paced.eta);
    text =
      paced.count > 1 ? t('progress.caption.batch', { pair: pairOf(paced), speed, eta }) : t('progress.caption.speedEta', { speed, eta });
  }
  return { text, tone: 'secondary', focusable: false };
}

/** Row 15: "14.9 of 24.0 MB · waiting". */
function waitingCaption(snapshot: TransferSnapshot, t: Copy['t']): DockCaption {
  return { text: t('progress.caption.waiting', { pair: pairOf(snapshot) }), tone: 'secondary', focusable: false };
}

/** Row 17: "Paused at 62% · 14.9 of 24.0 MB". With no total there's no percent: "14.9 MB · waiting". */
function pausedCaption(snapshot: TransferSnapshot, t: Copy['t']): DockCaption {
  if (snapshot.fraction === undefined || snapshot.total === undefined) return waitingCaption(snapshot, t);
  return {
    text: t('progress.caption.paused', { percent: formatPercent(snapshot.fraction), pair: pairOf(snapshot) }),
    tone: 'secondary',
    focusable: false,
  };
}

const CHARGE_LABELS = {
  video: 'a11y.progress.video',
  gif: 'a11y.progress.gif',
  photo: 'a11y.progress.photo',
} as const;

/**
 * The Charge's labels (6.15, 9.5). Its fill comes from the downloads store, frame by frame; its spoken value from
 * `paced`, once a second (12.1).
 */
function chargeFor(
  phase: DockCharge['phase'],
  state: ActiveState,
  snapshot: TransferSnapshot | undefined,
  paced: TransferSnapshot | undefined,
  side: Side,
  { saveToPhotos, offline }: DockContext,
): DockCharge {
  const { t } = copyFor(side);
  const count = snapshot?.count ?? state.selected.length;
  const type = snapshot?.media ?? state.post.media[state.selected[0] ?? 0]?.type ?? 'video';
  const accessibilityLabel = count > 1 ? t('a11y.progress.items', { count: formatInteger(count) }) : t(CHARGE_LABELS[type]);
  const fractionOf = (from: TransferSnapshot | undefined) => (phase === 'saving' ? 1 : phase === 'starting' ? 0 : from?.fraction);
  const fraction = fractionOf(snapshot);
  const percent = percentOf(fraction);
  const spoken = percentOf(fractionOf(paced));
  const accessibilityValue = { min: 0, max: 100, now: spoken, text: chargeValue(phase, spoken, paced, t) } as const;

  if (phase === 'saving') {
    const center = saveToPhotos ? t('progress.savingPhotos') : t('progress.savingLibrary');
    return { kind: 'charge', phase, fraction: 1, center, accessibilityLabel, accessibilityValue };
  }
  const left = percent === undefined ? undefined : formatPercent(fraction);
  if (phase === 'starting')
    return { kind: 'charge', phase, fraction: 0, left, right: t('progress.starting'), accessibilityLabel, accessibilityValue };
  if (phase === 'offline')
    return { kind: 'charge', phase, fraction, left, right: t('progress.waitingConnection'), accessibilityLabel, accessibilityValue };
  // A stall while the phone is offline, before the store pauses the download, waits for the connection (9.5).
  if (phase === 'stalled') {
    const right = t(offline ? 'progress.waitingConnection' : 'progress.waitingX');
    return { kind: 'charge', phase, fraction, left, right, accessibilityLabel, accessibilityValue };
  }
  const right =
    snapshot === undefined
      ? undefined
      : count > 1
        ? t('progress.batchSaved', { saved: formatInteger(snapshot.saved), total: formatInteger(count) })
        : pairOf(snapshot);
  return { kind: 'charge', phase, fraction, left, right, accessibilityLabel, accessibilityValue };
}

/** The percent the left label shows, as a number. */
function percentOf(fraction: number | undefined): number | undefined {
  return fraction === undefined ? undefined : percentFloor(fraction);
}

/** The Charge's spoken value: "62 percent, 14.9 of 24 megabytes", "14.9 megabytes" with no total (12.1). */
function chargeValue(
  phase: DockCharge['phase'],
  percent: number | undefined,
  snapshot: TransferSnapshot | undefined,
  t: Copy['t'],
): string {
  const spokenPercent = percent === undefined ? '' : formatInteger(percent);
  if (phase === 'starting' || snapshot === undefined)
    return percent === undefined ? '' : t('a11y.progress.milestone', { percent: spokenPercent });
  const pair =
    snapshot.total === undefined
      ? spokenBytesPrecise(snapshot.received)
      : spokenBytePair(snapshot.received, snapshot.total, { approximate: snapshot.totalEstimated });
  return percent === undefined ? pair : t('a11y.progress.value', { percent: spokenPercent, pair });
}

// --- Rows 18–22: done ----------------------------------------------------------------------------

function done(state: Extract<SaveState, { tag: 'done' }>, side: Side, { t }: Copy, c: DockContext): Parts {
  const snapshot = c.transfer;
  const toPhotos = snapshot ? snapshot.savedToPhotos : c.saveToPhotos;
  const bytes = snapshot?.savedBytes ?? selectionSize(state.post, state.selected, state.quality, c.library)?.bytes ?? 0;
  const itemId = snapshot?.libraryItemId;
  // Measured: never "~" (10.3).
  const size = formatBytes(bytes);
  const notice: DockNotice = {
    id: noticeId(state) ?? `done:${state.batchId}`,
    variant: 'success',
    title: toPhotos ? t('success.notice.photos', { size }) : t('success.notice.library', { size }),
    // The whole row opens the Library when a copy is kept there (6.3).
    action: itemId ? { type: 'openLibrary', itemId } : undefined,
    chevron: itemId !== undefined,
    announcement: toPhotos ? t('a11y.success.photos') : t('a11y.success.library'),
  };
  const sideButtons: DockSideButton[] = itemId
    ? [
        { kind: 'play', icon: 'play', accessibilityLabel: t('a11y.dock.play'), disabled: false, action: { type: 'play', itemId } },
        {
          kind: 'share',
          icon: side === 'ios' ? 'share' : 'share-2',
          accessibilityLabel: t('a11y.dock.share'),
          disabled: false,
          action: { type: 'share', itemId },
        },
      ]
    : [];
  const input = emptyInput(t('input.placeholderNext'));
  const caption: DockCaption = {
    text: toPhotos ? t('success.caption.photos') : t('success.caption.library'),
    tone: 'secondary',
    focusable: false,
  };
  const saveAnother = button(t('dock.primary.saveAnother'), { type: 'saveAnother' });

  // Android after a share: Back to X, unless another transfer would be left running (2.7, 11.9).
  if (side === 'android' && state.via === 'share') {
    if (c.otherTransferRunning) {
      return {
        row: 22,
        notice,
        input,
        caption: { text: t('dock.caption.anotherRunning'), tone: 'secondary', focusable: true },
        primary: saveAnother,
        side: sideButtons,
      };
    }
    return { row: 21, notice, input, caption, primary: button(t('dock.primary.backToX'), { type: 'backToX' }), side: sideButtons };
  }
  let row: DockRow = 18;
  if (!toPhotos) row = 20;
  else if (!itemId) row = 19;
  return { row, notice, input, caption, primary: saveAnother, side: sideButtons };
}

// --- Rows 23–25: errors --------------------------------------------------------------------------

function failedResolve(text: string, { t }: Copy, c: DockContext): Parts {
  const view = c.error;
  const look = view?.input;
  const empty = look?.empty === true || text === '';
  const input: DockInput = {
    mode: empty ? 'empty' : 'text',
    value: empty ? '' : text,
    placeholder: t('input.placeholder'),
    icon: look?.icon ?? 'link',
    iconColor: look?.color ?? 'text.tertiary',
    clear: empty ? null : 'clear',
    clearLabel: empty ? undefined : t('a11y.input.clear'),
    warning: look?.outline === true,
  };
  return {
    row: 23,
    input,
    caption: view?.caption ? { ...hintCaption(view.caption), focusable: true } : null,
    // errorView() shows nothing only for `cancelled`, which never fails a resolve; Try another link stays as a way out.
    primary: errorPrimary(view?.primary ?? { id: 'tryAnotherLink', label: t('error.action.tryAnotherLink') }, t, c),
  };
}

function transferError(state: Extract<SaveState, { tag: 'failedTransfer' | 'partial' }>, { t }: Copy, c: DockContext): Parts {
  const view = c.error;
  const notice: DockNotice | null = view
    ? {
        id: noticeId(state) ?? `${state.tag}:${state.batchId}`,
        variant: view.tone === 'danger' ? 'danger' : 'warning',
        icon: view.icon,
        title: view.title ?? '',
        body: view.body,
        kept: view.kept,
        chevron: false,
        announcement: view.announcement,
      }
    : null;
  const retry: ErrorAction = { id: 'retry', label: t('error.action.retry'), icon: 'rotate-ccw', haptic: 'start' };
  return {
    row: state.tag === 'partial' ? 25 : 24,
    notice,
    input: linkInput(state.input, liftFor(parseInput(state.input), state.post, t), t, c),
    primary: errorPrimary(view?.primary ?? retry, t, c),
    side: [
      {
        kind: 'dismiss',
        icon: 'x',
        accessibilityLabel: view?.dismiss?.label ?? t('a11y.dock.dismiss'),
        disabled: false,
        action: { type: 'dismiss' },
      },
    ],
  };
}

/** The error's primary in the Dock. The iOS Paste control stands in for `pasteControl` when it can (6.1). */
function errorPrimary(action: ErrorAction, t: Copy['t'], c: DockContext): DockPrimary {
  if (action.id === 'pasteControl' && c.pasteButtonAvailable) return { kind: 'pasteControl' };
  if (action.id === 'pasteControl' || action.id === 'pasteLink') {
    return button(action.label || t('dock.primary.pasteLink'), { type: 'pasteLink' }, { icon: 'clipboard-paste' });
  }
  return {
    ...button(action.label, { type: 'error', action }, { icon: action.icon }),
    accessibilityLabel: action.accessibilityLabel,
    accessibilityHint: action.accessibilityHint,
  };
}

// --- Shared pieces -------------------------------------------------------------------------------

function button(
  label: string,
  action: DockAction,
  options: { readonly icon?: IconName; readonly disabled?: boolean; readonly loading?: boolean } = {},
): DockButton {
  return { kind: 'button', label, icon: options.icon, disabled: options.disabled ?? false, loading: options.loading ?? false, action };
}

function hintCaption(caption: { readonly text: string; readonly icon?: IconName }): DockCaption {
  return { text: caption.text, icon: caption.icon, tone: 'secondary', focusable: true };
}

function emptyInput(placeholder: string): DockInput {
  return { mode: 'empty', value: '', placeholder, icon: 'link', iconColor: 'text.tertiary', clear: null, warning: false };
}

/** A detected link: the Link Lift while blurred, the raw text while focused (6.2). */
function linkInput(text: string, lift: DockInput['lift'], t: Copy['t'], c: DockContext): DockInput {
  return {
    mode: c.inputFocused || !lift ? 'text' : 'lift',
    value: text,
    placeholder: t('input.placeholder'),
    lift,
    icon: 'circle-check',
    iconColor: 'status.success',
    clear: 'clear',
    clearLabel: t('a11y.input.clear'),
    warning: false,
  };
}

/** Line 1 "Post by @nasa" ("X post" for an `/i/status/` link or a short link), line 2 the link without its scheme. */
function liftFor(parsed: ParsedInput, post: Post | undefined, t: Copy['t']): DockInput['lift'] {
  if (parsed.kind !== 'post' && parsed.kind !== 'short_link') return undefined;
  const handle = post?.author.handle ?? (parsed.kind === 'post' ? parsed.handle : undefined);
  const title = handle ? t('input.lift.byHandle', { handle }) : t('input.lift.noHandle');
  return { title, link: shownLink(parsed.url) };
}

/** A link as the Link Lift and the clipboard suggestion show it: no scheme, no "www." (6.2, 6.3). */
export function shownLink(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/^www\./, '');
}

/**
 * The id of the state's announced notice. NoticeRow and the save flow both announce through announceOnce() with it,
 * so the done line (D + 180) and a partial batch's line are each spoken once (12.2).
 */
export function noticeId(state: SaveState): string | undefined {
  switch (state.tag) {
    case 'done':
      return `done:${state.batchId}:${state.at}`;
    case 'failedTransfer':
      return `failed:${state.batchId}:${state.at}`;
    case 'partial':
      return `partial:${state.batchId}:${state.at}`;
    case 'active':
      return state.phase === 'paused' ? `offline:${state.batchId}:${state.since}` : undefined;
    default:
      return undefined;
  }
}

// --- errorFor ------------------------------------------------------------------------------------

/** The batch facts a transfer notice reads (src/core/downloads.ts selectors). */
export interface TransferFacts {
  readonly count: number;
  readonly saved: number;
  readonly failed: number;
  /** Every item but the cancelled ones. */
  readonly total: number;
  readonly failedWhile?: 'download' | 'save';
  /** A one-item transfer's media type. */
  readonly media?: MediaType;
  readonly received?: number;
  readonly progress?: number;
  readonly kept?: number;
  readonly space?: SpaceInfo;
  readonly libraryBytes?: number;
  readonly canAskAgain?: boolean;
}

export interface ErrorExtras {
  readonly now: number;
  /** `extra.repository` from the app config (8.2). */
  readonly repository?: string;
  readonly transfer?: TransferFacts;
}

const ARRIVAL: Readonly<Record<Via, LinkArrival>> = { share: 'shared', link: 'shared', input: 'typed' };

/**
 * What errorView() shows for the state: the inline hint of `typing` and of Paste link (8.6), the resolve error's card
 * (8.2–8.5) with its short-link facts, or the notice of a transfer that failed or ended partial (8.7, 8.8). Null when
 * there is none, including a typed link that is detected (that caption is the Dock's own).
 */
export function errorFor(state: SaveState, side: Side, extras: ErrorExtras): ErrorView | null {
  switch (state.tag) {
    case 'idle':
    case 'firstRun': {
      const { hint } = state;
      if (!hint) return null;
      const input: ParsedInput = hint.kind === 'clipboard' ? hint.input : { kind: 'invalid' };
      return errorView(
        { code: hintCode(input) },
        { phase: 'input', platform: side, input, clipboard: hint.kind === 'clipboard' ? 'read' : 'unreadable' },
      );
    }
    case 'typing': {
      const input = parseInput(state.text);
      if (input.kind === 'empty' || input.kind === 'post' || input.kind === 'short_link') return null;
      return errorView({ code: hintCode(input) }, { phase: 'input', platform: side, input, submitted: state.submitted });
    }
    case 'failedResolve': {
      const input = parseInput(state.input);
      return errorView(state.error, {
        phase: 'resolve',
        platform: side,
        via: ARRIVAL[state.via],
        input,
        shortLink: state.shortLink,
        target: destinationOf(state.error.detail),
        autoRetries: state.rateLimitRetries,
        remainingMs: state.retryAt === undefined ? undefined : Math.max(0, state.retryAt - extras.now),
        quiet: state.quiet,
        repository: extras.repository,
        postUrl: input.kind === 'post' ? input.url : undefined,
      });
    }
    case 'failedTransfer':
    case 'partial': {
      const facts = extras.transfer;
      const error: ErrorInfo =
        state.tag === 'failedTransfer' ? state.error : { code: state.failedWhile === 'save' ? 'save_failed' : 'download_failed' };
      const base = {
        platform: side,
        received: facts?.received,
        progress: facts?.progress,
        kept: facts?.kept,
        space: facts?.space,
        libraryBytes: facts?.libraryBytes,
        canAskAgain: facts?.canAskAgain,
        postUrl: state.post.url,
        repository: extras.repository,
        onScreen: true,
      };
      if (state.tag === 'partial') {
        return errorView(error, {
          ...base,
          phase: 'batch',
          saved: state.saved,
          failed: state.failed,
          total: state.total,
          failedWhile: state.failedWhile,
        });
      }
      const count = facts?.count ?? state.selected.length;
      if (count > 1) {
        return errorView(error, {
          ...base,
          phase: 'batch',
          saved: facts?.saved ?? 0,
          failed: facts?.failed ?? count,
          total: facts?.total ?? count,
          failedWhile: facts?.failedWhile,
        });
      }
      const media = facts?.media ?? state.post.media[state.selected[0] ?? 0]?.type ?? 'video';
      return errorView(error, { ...base, phase: 'transfer', media });
    }
    default:
      return null;
  }
}

/** The code errorView() reads for a hint about text that isn't a post link. */
function hintCode(input: ParsedInput): EngineErrorCode {
  if (input.kind === 'other_site') return 'not_x_link';
  if (input.kind === 'x_other') return 'unsupported_x_link';
  return 'invalid_link';
}

/** Where a short link led, from the "{link} → {url}" detail src/core/posts.ts writes. */
function destinationOf(detail: string | undefined): ParsedInput | undefined {
  const arrow = detail?.lastIndexOf(' → ') ?? -1;
  if (detail === undefined || arrow === -1) return undefined;
  const [url = ''] = detail
    .slice(arrow + 3)
    .trim()
    .split(/\s/);
  return parseInput(url);
}

// --- Transfers -----------------------------------------------------------------------------------

/** The fields of a DownloadJob (src/core/downloads.ts) a snapshot reads. */
export interface SnapshotJob extends TransferJob {
  readonly media: { readonly type: MediaType };
  readonly bytesWritten: number;
  readonly totalBytes?: number;
  readonly expectedBytes?: number;
  readonly speed?: number;
  readonly lastProgressAt?: number;
  readonly retrying?: boolean;
  readonly startedAt?: number;
  readonly savedToPhotos: boolean;
  readonly fileUri?: string;
  readonly libraryItemId?: string;
}

/** Below this the speed hides (9.5). */
export const MIN_SHOWN_SPEED = 1000;

/**
 * The batch on screen, measured: what the Charge, its caption and the done notice say (9.5). `stallMs` and
 * `speedAfterMs` are `timings.stall` and `timings.speedAfter`; `eta` is `trackEta()`'s.
 */
export function transferSnapshot(
  jobs: readonly SnapshotJob[],
  options: { readonly now: number; readonly stallMs: number; readonly speedAfterMs: number; readonly eta?: number },
): TransferSnapshot {
  const { now } = options;
  const items = jobs.filter((job) => job.status !== 'cancelled');
  const finished = (job: SnapshotJob) => job.status === 'saving' || job.status === 'ready' || job.status === 'done';
  let received = 0;
  let total: number | undefined = 0;
  let totalEstimated = false;
  for (const job of items) {
    const size = job.totalBytes ?? job.expectedBytes;
    received += finished(job) ? (job.totalBytes ?? job.bytesWritten) : job.bytesWritten;
    if (size === undefined || total === undefined) total = undefined;
    else total += size;
    if (job.totalBytes === undefined && !finished(job)) totalEstimated = true;
  }
  if (total === 0 && items.length > 0) total = undefined;
  const allIn = items.length > 0 && items.every(finished);
  let fraction: number | undefined;
  if (allIn) fraction = 1;
  else if (total !== undefined) fraction = Math.min(totalEstimated ? 0.95 : 1, received / total);

  const downloading = items.filter((job) => job.status === 'downloading');
  const stalledJob = (job: SnapshotJob) =>
    job.stage === 'download' &&
    (job.retrying === true || (job.lastProgressAt !== undefined && now - job.lastProgressAt >= options.stallMs));
  const stalled = downloading.length > 0 && downloading.every(stalledJob);
  let speed: number | undefined;
  if (!stalled) {
    const sum = downloading
      .filter((job) => job.startedAt !== undefined && now - job.startedAt >= options.speedAfterMs)
      .reduce((all, job) => all + (job.speed ?? 0), 0);
    speed = sum >= MIN_SHOWN_SPEED ? sum : undefined;
  }
  const remaining = total === undefined ? undefined : Math.max(0, total - received);
  // A download whose response gave no size (no Content-Length) leaves the total an estimate: speed only, no ETA (9.5).
  // Items still queued have no size yet either, but theirs comes; the batch's ETA counts them by their estimates.
  const unsized = items.some((job) => job.status === 'downloading' && job.totalBytes === undefined && job.bytesWritten > 0);
  const rawEta = !stalled && !unsized && speed !== undefined && remaining !== undefined && remaining > 0 ? remaining / speed : undefined;
  const unfinished = items.filter((job) => !finished(job) && job.status !== 'failed' && job.status !== 'interrupted');
  const savedJobs = items.filter((job) => job.status === 'done');
  const kept = savedJobs.find((job) => job.fileUri !== undefined && job.libraryItemId !== undefined);
  return {
    count: items.length,
    saved: savedJobs.length,
    media: items.length === 1 ? items[0]?.media.type : undefined,
    received,
    total,
    totalEstimated: total !== undefined && totalEstimated,
    fraction,
    started: received > 0 || items.some((job) => job.totalBytes !== undefined) || allIn,
    queued: unfinished.length > 0 && unfinished.every((job) => job.status === 'queued'),
    stalled,
    speed,
    rawEta,
    eta: stalled ? undefined : options.eta,
    savedBytes: savedJobs.reduce((all, job) => all + (job.totalBytes ?? job.bytesWritten), 0),
    savedToPhotos: savedJobs.length > 0 && savedJobs.every((job) => job.savedToPhotos),
    libraryItemId: kept?.libraryItemId,
  };
}

/** ETA samples (9.5): shown once three samples 500 ms apart agree within ±25%, then refreshed once a second. */
export interface EtaTrack {
  readonly samples: readonly { readonly at: number; readonly eta: number }[];
  readonly shown?: { readonly at: number; readonly eta: number };
}

export const ETA_SAMPLE_SPACING_MS = 500;
export const ETA_AGREEMENT = 0.25;
export const ETA_REFRESH_MS = 1000;

/** Feeds the raw ETA; undefined (stalled, no total, no speed) starts over, so it hides while stalled. */
export function trackEta(track: EtaTrack | undefined, eta: number | undefined, now: number): EtaTrack {
  if (eta === undefined) return { samples: [] };
  const samples = track?.samples ?? [];
  const last = samples[samples.length - 1];
  const next = last === undefined || now - last.at >= ETA_SAMPLE_SPACING_MS ? [...samples, { at: now, eta }].slice(-3) : samples;
  const shown = track?.shown;
  if (shown) return { samples: next, shown: now - shown.at >= ETA_REFRESH_MS ? { at: now, eta } : shown };
  const agree = next.length === 3 && next.every((sample) => Math.abs(sample.eta - eta) <= ETA_AGREEMENT * eta);
  return agree ? { samples: next, shown: { at: now, eta } } : { samples: next };
}
