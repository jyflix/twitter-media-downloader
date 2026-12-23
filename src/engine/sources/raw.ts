/** Turning other services' answers into the shape of X's embed (`RawTweet` in ../normalize). */
import { EngineError } from '../errors';
import { numberOf, textOf } from '../json';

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

/** Whether an image is the picture of a link preview, which isn't media of the post. */
export function isCardPicture(url: unknown): boolean {
  return /\/card_img\//.test(textOf(url) ?? '');
}

/** The post has media the answer lacks. Shown as it is, a video post would look like text only. */
export function mediaMissing(source: string, id: string): EngineError {
  return new EngineError('x_changed', 'Unexpected response from X', { detail: `${source}: media missing for ${id}` });
}
