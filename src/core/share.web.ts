/** Sharing in the web preview: through the browser's own share sheet where it has one, else by copying. */
import type { MediaType } from '@/engine';

import type { ShareWithTextResult } from './share';

export type { ShareWithTextResult } from './share';

export async function shareFile(_uri: string, _type: MediaType): Promise<void> {
  // Demo files don't exist on the web.
}

/** Without a file to send it with, the text is copied to paste, as on a phone that can't share both together. */
export async function shareFileWithText(uri: string, type: MediaType, text: string): Promise<ShareWithTextResult> {
  await navigator.clipboard?.writeText(text);
  await shareFile(uri, type);
  return 'textCopied';
}

export async function shareText(text: string): Promise<void> {
  await shareOrCopy({ text }, text);
}

export async function shareLink(url: string): Promise<void> {
  await shareOrCopy({ url }, url);
}

async function shareOrCopy(data: ShareData, copied: string): Promise<void> {
  if (typeof navigator === 'undefined') return;
  if (typeof navigator.share === 'function') {
    await navigator.share(data);
    return;
  }
  await navigator.clipboard?.writeText(copied);
}

export function isIncomingShareUrl(_url: string): boolean {
  return false;
}

export function sharedTextFrom(_url: string): string {
  return '';
}

export function forgetShared(): void {
  // Nothing is ever shared into the web preview.
}

/** The web has no system share target: every path goes straight to the router. */
export function routeForSystemPath(path: string, _now?: number): string {
  return path;
}
