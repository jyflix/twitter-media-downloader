/**
 * Clipboard suggestions: when the app comes to the foreground and the clipboard holds an X post link
 * we haven't offered before, offer it once.
 *
 * iOS: reading the clipboard shows a paste alert, so we only ask whether it holds a link (no alert)
 * and let the user paste with the system paste control. Android: reading is allowed while the app
 * is in focus (Android 12+ shows a brief system toast), so we read and match it right away.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { type ParsedInput, parseInput } from '@/engine';

import { STORAGE_KEYS } from './persist';
import { useSettings } from './settings';

export type LinkInput = Extract<ParsedInput, { kind: 'post' } | { kind: 'short_link' }>;

export type ClipboardSuggestion =
  /** Android: we know exactly which post is on the clipboard. */
  | { kind: 'link'; text: string; input: LinkInput }
  /** iOS: there's a link on the clipboard; the user reveals it with the system paste control. */
  | { kind: 'paste'; changeKey: string };

const MAX_REMEMBERED = 50;
let remembered: string[] | undefined;
const dismissListeners = new Set<() => void>();

async function offeredKeys(): Promise<string[]> {
  if (remembered) return remembered;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.clipboard);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    remembered = Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    remembered = [];
  }
  return remembered;
}

async function markOffered(key: string): Promise<void> {
  const keys = (await offeredKeys()).filter((existing) => existing !== key);
  remembered = [key, ...keys].slice(0, MAX_REMEMBERED);
  try {
    await AsyncStorage.setItem(STORAGE_KEYS.clipboard, JSON.stringify(remembered));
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

/** One clipboard check (exported for tests). */
export async function checkClipboard(): Promise<ClipboardSuggestion | undefined> {
  if (Platform.OS === 'ios') {
    if (!Clipboard.isPasteButtonAvailable) return undefined;
    if (!(await Clipboard.hasUrlAsync())) return undefined;
    return { kind: 'paste', changeKey: String(Date.now()) };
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

/**
 * The current clipboard suggestion, refreshed whenever the app returns to the foreground.
 * `dismiss()` hides it until something new is copied.
 */
export function useClipboardSuggestion(): { suggestion?: ClipboardSuggestion; dismiss: () => void } {
  const enabled = useSettings((state) => state.clipboardSuggestions && state.hydrated);
  const [suggestion, setSuggestion] = useState<ClipboardSuggestion | undefined>();

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let dismissedOnIos = false;
    const refresh = () => {
      checkClipboard()
        .then((next) => {
          if (cancelled) return;
          // iOS can't tell links apart, so after a dismissal stay quiet until the clipboard changes.
          if (next?.kind === 'paste' && dismissedOnIos) return;
          setSuggestion((current) => next ?? (current?.kind === 'link' ? current : undefined));
        })
        .catch(() => undefined);
    };
    refresh();
    const appState = AppState.addEventListener('change', (status) => {
      if (status === 'active') refresh();
    });
    const clipboard = Clipboard.addClipboardListener(() => {
      dismissedOnIos = false;
      if (AppState.currentState === 'active') refresh();
    });
    const onDismiss = () => {
      dismissedOnIos = true;
    };
    dismissListeners.add(onDismiss);
    return () => {
      cancelled = true;
      appState.remove();
      Clipboard.removeClipboardListener(clipboard);
      dismissListeners.delete(onDismiss);
      // Turning suggestions off hides the current one.
      setSuggestion(undefined);
    };
  }, [enabled]);

  return {
    suggestion,
    dismiss: () => {
      for (const listener of dismissListeners) listener();
      setSuggestion(undefined);
    },
  };
}
