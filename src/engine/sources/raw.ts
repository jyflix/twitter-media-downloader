/** Turning other services' answers into the shape of X's embed (`RawTweet` in ../normalize). */
import { numberOf } from '../json';

/** `text` HTML-escaped, the way X's embed sends text, so `normalizePost` reads back exactly what was typed. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Seconds since 1970 as an ISO date. */
export function timestampOf(seconds: unknown): string | undefined {
  const value = numberOf(seconds);
  const date = value === undefined ? undefined : new Date(value * 1000);
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}
