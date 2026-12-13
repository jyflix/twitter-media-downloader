/** Web preview: sharing falls back to the Web Share API or the clipboard. */
import type { MediaType } from '@/engine';

export async function shareFile(_uri: string, _type: MediaType): Promise<void> {
  // Demo files don't exist on the web.
}

export async function shareLink(url: string): Promise<void> {
  if (typeof navigator === 'undefined') return;
  if (typeof navigator.share === 'function') {
    await navigator.share({ url });
    return;
  }
  await navigator.clipboard?.writeText(url);
}

export function isIncomingShareUrl(_url: string): boolean {
  return false;
}

export function sharedTextFrom(_url: string): string {
  return '';
}

export function takeSharedText(_url: string): string {
  return '';
}

/** The web has no system share target: every path goes straight to the router. */
export function routeForSystemPath(path: string, _now?: number): string {
  return path;
}
