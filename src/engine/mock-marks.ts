/**
 * How the mock engine (./mock.ts) scripts a download: marks, fragments such as `#xvideo-mock-stall` at the end of a media
 * URL, which the downloader, the saver and the download manager in src/core act out. They look at them only in builds with
 * the mock engine. The numbers in parentheses are the scenarios that use a mark.
 */
import { EngineError } from './errors';

/** The download is slow (1013, 5003). Like every mark, it's a fragment, so it never reaches a server. */
export const MOCK_SLOW_MARK = '#xvideo-mock-slow';
/** Host of the files whose download fails part-way (5002, 5009). The .invalid domain never resolves. */
export const MOCK_FAIL_HOST = 'download-fails.invalid';
/** In a post's text, not a URL: `throwIfMockCrash` (src/core/dev-aids.ts) throws on it (9000). */
export const MOCK_CRASH_MARK = '#xvideo-mock-crash';

/** The space check reports 70 MB free (5005). */
export const MOCK_NOSPACE_MARK = '#xvideo-mock-nospace';
/** The space check reports 5 MB free (5006). */
export const MOCK_NOSPACE_ALL_MARK = '#xvideo-mock-nospace-all';
/** Saving to Photos fails with `permission_denied`, `detail: 'blocked'` (5007). */
export const MOCK_DENIED_MARK = '#xvideo-mock-denied';
/** Saving to Photos fails with `save_failed`, every time (5008). */
export const MOCK_SAVEFAIL_MARK = '#xvideo-mock-savefail';
/** No bytes arrive for 6 s once the download reaches 30% (5011). */
export const MOCK_STALL_MARK = '#xvideo-mock-stall';
/** The server answers HTTP 403 before the first byte, every time (5015). */
export const MOCK_REFUSED_MARK = '#xvideo-mock-refused';
/** After the last byte, the download manager hits an unexpected error, once (5016). */
export const MOCK_UNKNOWN_MARK = '#xvideo-mock-unknown';
/**
 * Followed by a byte count, the size of the file at a media URL (`#xvideo-mock-bytes-148161312`). In the web preview,
 * every media URL of a mock post carries one, and the simulated download comes to that size. So the size after a save
 * agrees with the one the Save button showed.
 */
export const MOCK_BYTES_MARK = '#xvideo-mock-bytes-';

/** Free space the mock space check reports, in bytes (decimal megabytes, like `formatBytes`). */
const MOCK_FREE_SPACE: Readonly<Record<string, number>> = {
  [MOCK_NOSPACE_MARK]: 70_000_000,
  [MOCK_NOSPACE_ALL_MARK]: 5_000_000,
};

/**
 * Whether `url` carries `mark`. Marks are whole fragments, so `#xvideo-mock-nospace` never matches a URL marked
 * `#xvideo-mock-nospace-all`.
 */
export function hasMockMark(url: string, mark: string): boolean {
  return url.split('#').slice(1).includes(mark.replace(/^#/, ''));
}

/** `url` without its marks: real requests never carry them. */
export function withoutMockMarks(url: string): string {
  const hash = url.indexOf('#xvideo-mock-');
  return hash === -1 ? url : url.slice(0, hash);
}

/**
 * `url` with the marks of `marked` it doesn't have yet. When a refused URL is replaced, the post is looked up by the
 * fixture's own id, which carries no marks, so the scenario would otherwise end there. A size mark belongs to its own
 * file and is never carried over: the fresh URL has its own.
 */
export function withMockMarksOf(marked: string, url: string): string {
  const bytes = MOCK_BYTES_MARK.slice(1);
  const marks = marked
    .split('#')
    .filter((fragment, index) => index > 0 && fragment.startsWith('xvideo-mock-') && !fragment.startsWith(bytes));
  return marks.reduce((result, mark) => (hasMockMark(result, mark) ? result : `${result}#${mark}`), url);
}

/** The size of the file at `url`, from its first `MOCK_BYTES_MARK`; undefined when it has none. */
export function mockFileBytes(url: string): number | undefined {
  const fragment = url
    .split('#')
    .slice(1)
    .find((candidate) => candidate.startsWith(MOCK_BYTES_MARK.slice(1)));
  const bytes = Number(fragment?.slice(MOCK_BYTES_MARK.length - 1));
  return fragment && Number.isSafeInteger(bytes) && bytes > 0 ? bytes : undefined;
}

/** The free space the mock space check reports for a download of `url`; undefined when the device is measured. */
export function mockFreeSpace(url: string): number | undefined {
  const mark = Object.keys(MOCK_FREE_SPACE).find((candidate) => hasMockMark(url, candidate));
  return mark === undefined ? undefined : MOCK_FREE_SPACE[mark];
}

/** The failure the transfer marks script for a save to Photos of media from `url` (5007, 5008). */
export function mockSaveFailure(url: string | undefined): EngineError | undefined {
  if (!url) return undefined;
  if (hasMockMark(url, MOCK_DENIED_MARK)) return new EngineError('permission_denied', 'Photos access is off', { detail: 'blocked' });
  if (hasMockMark(url, MOCK_SAVEFAIL_MARK)) return new EngineError('save_failed', "Couldn't save to Photos", { detail: 'mock' });
  return undefined;
}

/** Whether `url` is on MOCK_FAIL_HOST (5002, 5009). */
export function isOnMockFailHost(url: string): boolean {
  return /^https?:\/\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase() === MOCK_FAIL_HOST;
}

/** `url` with MOCK_FAIL_HOST swapped for X's video server: a phone downloads the real file and stops at 42%. */
export function offMockFailHost(url: string): string {
  return isOnMockFailHost(url) ? url.replace(/^(https?:\/\/)[^/?#]+/i, '$1video.twimg.com') : url;
}
