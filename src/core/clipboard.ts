/**
 * Clipboard suggestions (docs/DESIGN.md 11.4): when the Save screen comes to the front and the clipboard holds a link to
 * an X post, the app offers it, once.
 *
 * Android lets the app read the clipboard while its window has the focus (Android 12 and later show a short system
 * message), so the app reads it and offers the post. On iOS reading brings up an alert, so the app never reads: it only
 * asks whether there is a link, which is silent, and the user pastes it with the system's paste control. On the web
 * there's no automatic check.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { type LinkInput, parseInput } from '@/engine/links';

import { STORAGE_KEYS } from './persist';

export type ClipboardSuggestion =
  /** Android: we know exactly which post is on the clipboard. */
  | { kind: 'link'; text: string; input: LinkInput }
  /**
   * iOS: there's some link on the clipboard, which the user can paste. `changeKey` changes only when the clipboard is
   * known to have changed (`nextPasteboard()`).
   */
  | { kind: 'paste'; changeKey: string };

const MAX_REMEMBERED = 50;
/** The links offered or opened so far, newest first. A promise, so that a link that comes while the storage is read is kept. */
let remembered: Promise<string[]> | undefined;

async function readKeys(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.clipboard);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

function offeredKeys(): Promise<string[]> {
  remembered ??= readKeys();
  return remembered;
}

async function markOffered(key: string): Promise<void> {
  remembered = offeredKeys().then((keys) => [key, ...keys.filter((existing) => existing !== key)].slice(0, MAX_REMEMBERED));
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.clipboard, JSON.stringify(await remembered));
  } catch {
    // Not critical: worst case we offer the same link once more.
  }
}

/** Records a link as handled so it's never suggested again (call when the user submits it). */
export function rememberLink(input: LinkInput): void {
  void markOffered(linkKey(input));
}

function linkKey(input: LinkInput): string {
  return input.kind === 'post' ? `post:${input.id}` : `short:${input.url}`;
}

/** Returns the first X post link (or short link) in some text, if any. */
export function linkFromText(text: string): LinkInput | undefined {
  const parsed = parseInput(text);
  return parsed.kind === 'post' || parsed.kind === 'short_link' ? parsed : undefined;
}

// --- What iOS knows about the clipboard ----------------------------------------------------------

/**
 * iOS, without reading: `hasUrlAsync()` says whether a link is there, `addClipboardListener` reports changes while
 * the app is active. expo-clipboard 58 doesn't expose `UIPasteboard.changeCount`, so a link copied in another app
 * over an earlier link looks the same as that link.
 */
export type Pasteboard = {
  /** Changes only when the clipboard is known to hold something new. */
  readonly key: number;
  /** The last check found a link, and nothing changed since. */
  readonly hadUrl: boolean;
};

export type PasteboardEvent =
  /** `addClipboardListener` fired: what the last check found is stale. */
  | { readonly type: 'changed' }
  /** A check ran. */
  | { readonly type: 'checked'; readonly hasUrl: boolean }
  /** The app wrote the clipboard itself: its content isn't new to the user. */
  | { readonly type: 'ownWrite' };

/** A link counts as newly copied when a check finds one where the last check (or a change since) found none. */
export function nextPasteboard(board: Pasteboard, event: PasteboardEvent): Pasteboard {
  switch (event.type) {
    case 'changed':
      return { key: board.key, hadUrl: false };
    case 'checked':
      return { key: event.hasUrl && !board.hadUrl ? board.key + 1 : board.key, hadUrl: event.hasUrl };
    case 'ownWrite':
      return { key: board.key, hadUrl: true };
  }
}

/** The change event our own write causes arrives within this time and is ignored. */
const OWN_WRITE_MS = 1000;
let pasteboard: Pasteboard = { key: 0, hadUrl: false };
/** One offer object per key, so the same link stays the same offer, even across a remount of the hook. */
let pasteOffer: Extract<ClipboardSuggestion, { kind: 'paste' }> | undefined;
/** The key for which the user closed the paste suggestion: it stays away until the key changes. */
let dismissedKey: number | undefined;
let ownWriteUntil = 0;

/**
 * Copies text (Copy link, Copy text) without the app then offering its own copy: a link in it is remembered first, and
 * on iOS the change the write causes is ignored.
 */
export async function writeClipboard(text: string): Promise<boolean> {
  const link = linkFromText(text);
  if (link) rememberLink(link);
  if (Platform.OS === 'ios') {
    ownWriteUntil = Date.now() + OWN_WRITE_MS;
    pasteboard = nextPasteboard(pasteboard, { type: 'ownWrite' });
    dismissedKey = pasteboard.key;
  }
  return Clipboard.setStringAsync(text);
}

/** One clipboard check (exported for tests). */
export async function checkClipboard(): Promise<ClipboardSuggestion | undefined> {
  if (Platform.OS === 'web') return undefined;
  if (Platform.OS === 'ios') {
    if (!Clipboard.isPasteButtonAvailable) return undefined;
    const hasUrl = await Clipboard.hasUrlAsync();
    pasteboard = nextPasteboard(pasteboard, { type: 'checked', hasUrl });
    if (!hasUrl || pasteboard.key === dismissedKey) return undefined;
    const changeKey = String(pasteboard.key);
    if (pasteOffer?.changeKey !== changeKey) pasteOffer = { kind: 'paste', changeKey };
    return pasteOffer;
  }
  if (!(await Clipboard.hasStringAsync())) return undefined;
  const text = (await Clipboard.getStringAsync()).slice(0, 4000);
  const input = linkFromText(text);
  if (!input) return undefined;
  const key = linkKey(input);
  if ((await offeredKeys()).includes(key)) return undefined;
  await markOffered(key);
  return { kind: 'link', text, input };
}

// --- When the check runs -------------------------------------------------------------------------

export type CheckTrigger =
  /** Save's first layout. */
  | 'layout'
  /** AppState `active` (iOS). */
  | 'active'
  /** AppState `focus`: the window gained focus (Android only). */
  | 'windowFocus'
  /** Save came back to the front: a sheet above it closed. */
  | 'saveFocus'
  /** `addClipboardListener` fired (iOS). */
  | 'changed';

export type CheckGate = {
  /** Save is in front, with no sheet above it. */
  readonly saveInFront: boolean;
  /** Android: the window has focus, so a read returns the clip. */
  readonly windowFocused: boolean;
  /** AppState is `active`. */
  readonly active: boolean;
};

/** How long a check waits after a trigger. */
export const CHECK_DELAY_MS = 300;

/**
 * After how long a trigger leads to a check; undefined when it doesn't. Android reads only with window focus and only
 * while Save is in front, so its triggers are `focus` and Save coming back to the front, never `active`. iOS only asks
 * `hasUrlAsync()`, which needs neither. Web never checks.
 */
export function checkDelay(platform: string, trigger: CheckTrigger, gate: CheckGate): number | undefined {
  if (platform === 'ios') {
    if (trigger === 'layout' || trigger === 'active') return CHECK_DELAY_MS;
    if (trigger === 'changed' && gate.active) return 0;
    return undefined;
  }
  if (platform !== 'android' || !gate.saveInFront) return undefined;
  if (trigger === 'layout' || trigger === 'windowFocus') return CHECK_DELAY_MS;
  if (trigger === 'saveFocus' && gate.windowFocused) return CHECK_DELAY_MS;
  return undefined;
}

export type CheckScheduler = {
  /** Runs the check after `delay`; a newer request replaces a pending one. */
  request(delay: number): void;
  cancel(): void;
};

/**
 * One check at a time. A newer trigger replaces a pending one. While a check is in flight, Android's read
 * absorbs new triggers (`absorb`); iOS runs one more check after it, because a change during `hasUrlAsync()` may
 * not be in its answer.
 */
export function createCheckScheduler(check: () => Promise<void>, absorb: boolean): CheckScheduler {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;
  let again = false;
  let cancelled = false;
  const run = () => {
    timer = undefined;
    inFlight = true;
    check()
      .catch(() => undefined)
      .finally(() => {
        inFlight = false;
        if (again && !cancelled) {
          again = false;
          run();
        }
      });
  };
  return {
    request(delay) {
      if (cancelled) return;
      if (inFlight) {
        if (!absorb) again = true;
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(run, delay);
    },
    cancel() {
      cancelled = true;
      clearTimeout(timer);
      timer = undefined;
    },
  };
}

/**
 * The offer that stands. It's kept here, not only in the hook: the Save screen goes while the tour is open, and Android
 * offers a link only once.
 */
let standing: ClipboardSuggestion | undefined;

/** Android offers each link once, so a later check finds nothing new while the offer still stands. */
function merge(current: ClipboardSuggestion | undefined, next: ClipboardSuggestion | undefined): ClipboardSuggestion | undefined {
  return next ?? (current?.kind === 'link' ? current : undefined);
}

/**
 * The current clipboard suggestion for the Save screen. `inFront`: Save is in front, with no sheet above it. `mayCheck` is
 * asked right before each check, which waits for the answer. `dismiss()` hides the suggestion until something new is
 * copied. Each offer is one object for the session, so Save can tell a newly copied link (a new object) from the one
 * already there.
 */
export function useClipboardSuggestion(
  inFront: boolean,
  mayCheck: () => Promise<boolean>,
): { suggestion?: ClipboardSuggestion; dismiss: () => void } {
  const [suggestion, setSuggestion] = useState(() => standing);
  const trigger = useRef<((cause: CheckTrigger) => void) | null>(null);
  const windowFocused = useRef(true);
  const gate = useEffectEvent(
    (): CheckGate => ({ saveInFront: inFront, windowFocused: windowFocused.current, active: AppState.currentState === 'active' }),
  );

  useEffect(() => {
    // expo-clipboard's web module has no events.
    if (Platform.OS === 'web') return;
    let cancelled = false;
    const scheduler = createCheckScheduler(async () => {
      if (!(await mayCheck())) return;
      const next = await checkClipboard();
      standing = merge(standing, next);
      if (!cancelled) setSuggestion(standing);
    }, Platform.OS === 'android');
    const fire = (cause: CheckTrigger) => {
      const delay = checkDelay(Platform.OS, cause, gate());
      if (delay !== undefined) scheduler.request(delay);
    };
    trigger.current = fire;
    const subscriptions = [
      AppState.addEventListener('change', (status) => {
        if (status === 'active') fire('active');
      }),
    ];
    if (Platform.OS === 'android') {
      subscriptions.push(
        AppState.addEventListener('focus', () => {
          windowFocused.current = true;
          fire('windowFocus');
        }),
        AppState.addEventListener('blur', () => {
          windowFocused.current = false;
        }),
      );
    }
    // iOS only: Android's triggers are window focus and Save coming to the front.
    const listener =
      Platform.OS === 'ios'
        ? Clipboard.addClipboardListener(() => {
            if (Date.now() < ownWriteUntil) return;
            pasteboard = nextPasteboard(pasteboard, { type: 'changed' });
            fire('changed');
          })
        : undefined;
    fire('layout');
    return () => {
      cancelled = true;
      trigger.current = null;
      scheduler.cancel();
      for (const subscription of subscriptions) subscription.remove();
      if (listener) Clipboard.removeClipboardListener(listener);
    };
  }, [mayCheck]);

  useEffect(() => {
    if (inFront) trigger.current?.('saveFocus');
  }, [inFront]);

  return {
    suggestion,
    dismiss: () => {
      if (Platform.OS === 'ios') dismissedKey = pasteboard.key;
      standing = undefined;
      setSuggestion(undefined);
    },
  };
}
