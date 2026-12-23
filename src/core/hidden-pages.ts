/**
 * Web pages opened out of sight, for the engine (`OpenPage`): X hands out an embedded post only to its own page, so
 * the page has to be really open. `openPage` asks for one, and `HiddenPages` (src/features/shell/components/hidden-pages.tsx) draws
 * it in a web view until it has answered.
 */
import { Platform } from 'react-native';
import { create } from 'zustand';

import type { HiddenPage, OpenPage } from '@/engine';

import { webViewCheckModule } from '../../modules/web-view-check';

export interface OpenedPage extends HiddenPage {
  readonly key: number;
  /** The page's script posted its message. */
  readonly answer: (message: string) => void;
  /** The page couldn't be opened, or it's gone. */
  readonly fail: (reason: string) => void;
}

interface HiddenPagesState {
  /** The pages open right now. */
  pages: readonly OpenedPage[];
}

export const useHiddenPages = create<HiddenPagesState>(() => ({ pages: [] }));

let lastKey = 0;
let drawing = false;

/** Says that something draws the pages from now on. Returns the function that says it no longer does. */
export function startDrawingPages(): () => void {
  drawing = true;
  return () => {
    drawing = false;
    for (const page of useHiddenPages.getState().pages) page.fail('nothing draws the page anymore');
  };
}

/** Whether the phone can make a web view now. On Android it can be turned off, and making one then closes the app. */
async function hasWebView(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  return (
    (await webViewCheckModule()
      ?.canMakeWebView()
      .catch(() => false)) ?? false
  );
}

/** Opens the page now. Rejects at once when nothing can draw it: it would only time out. */
export const openPage: OpenPage = async (page, signal) => {
  if (!(await hasWebView())) throw new Error('no web view on this phone');
  if (!drawing) throw new Error('nothing draws the page');
  return new Promise<string>((resolve, reject) => {
    const key = ++lastKey;
    /** Closes the page, whatever it was: its answer, a failure or a cancel. Only the first one counts. */
    const close = (settle: () => void) => {
      signal.removeEventListener('abort', cancel);
      useHiddenPages.setState(({ pages }) => ({ pages: pages.filter((open) => open.key !== key) }));
      settle();
    };
    const cancel = () => close(() => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
    if (signal.aborted) {
      cancel();
      return;
    }
    signal.addEventListener('abort', cancel);
    const opened: OpenedPage = {
      ...page,
      key,
      answer: (message) => close(() => resolve(message)),
      fail: (reason) => close(() => reject(new Error(reason))),
    };
    useHiddenPages.setState(({ pages }) => ({ pages: [...pages, opened] }));
  });
};
