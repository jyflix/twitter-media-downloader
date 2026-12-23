/**
 * X's own page for one embedded post, the page inside every embedded post on the web.
 *
 * X answers its embed data only to this page, so the app opens the real page in a web view nobody sees (`OpenPage`).
 * The page asks X for the post by itself, exactly as it does on any website, and a small script passes on the answer
 * it got. No account, key or cookie of the user's is involved.
 */
import { EngineError, isAbortError, isEngineError } from '../errors';
import { httpError, parseJson, REQUEST_TIMEOUT_MS, untilAborted, withTimeout } from '../http';
import { isObject, numberOf, objectOf, objectsIn, textOf } from '../json';
import { normalizePost } from '../normalize';
import type { Found, PostSource } from './source';

export const EMBED_PAGE = 'https://platform.twitter.com/embed/Tweet.html';

/** The page's address. `dnt` asks X not to use the visit for personalization, as X documents for embedded posts. */
export function embedPageUrl(id: string): string {
  return `${EMBED_PAGE}?dnt=true&id=${encodeURIComponent(id)}`;
}

/**
 * Runs in the page before its own scripts. It passes on the answer to the page's request for the post
 * (`…/tweet-result?…`), and keeps the page's usage reports (images, mostly, from `syndication.x.com`) from being sent.
 *
 * Plain ES5: it has to run in the oldest web view the app supports. Running it twice changes nothing.
 */
export const EMBED_PAGE_SCRIPT = `(function () {
  if (window.__downloaderListens) return;
  window.__downloaderListens = true;
  var isPost = function (url) { return /\\/tweet-result(\\?|$)/.test(url); };
  var isReport = function (url) { return /^https:\\/\\/syndication\\.(x|twitter)\\.com\\//.test(url); };
  var send = function (status, body) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ status: status, body: body }));
  };
  var pageFetch = window.fetch;
  if (pageFetch) {
    window.fetch = function (input) {
      var url = String((input && input.url) || input);
      if (isReport(url)) return Promise.resolve(new Response(null, { status: 204 }));
      var answer = pageFetch.apply(this, arguments);
      if (isPost(url)) {
        answer.then(function (response) {
          return response.clone().text().then(function (body) { send(response.status, body); });
        }).catch(function () { send(0, ''); });
      }
      return answer;
    };
  }
  var open = XMLHttpRequest.prototype.open;
  var sendRequest = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__downloaderUrl = String(url);
    return open.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    var request = this;
    if (isReport(request.__downloaderUrl)) return;
    if (isPost(request.__downloaderUrl)) {
      request.addEventListener('loadend', function () { send(request.status, request.status ? request.responseText : ''); });
    }
    return sendRequest.apply(request, arguments);
  };
  var image = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  if (image && image.set) {
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      configurable: true,
      enumerable: true,
      get: image.get,
      set: function (url) { if (!isReport(String(url))) image.set.call(this, url); }
    });
  }
  try { navigator.sendBeacon = function () { return true; }; } catch (error) {}
})();
true;`;

export interface HiddenPage {
  url: string;
  /** Runs in the page before its own scripts, and posts one message to the app. */
  script: string;
}

/**
 * Opens a page in a web view nobody sees and resolves with the first message its script posts. Closes the page as soon
 * as it settles, and when `signal` aborts. Rejects when the page can't be opened.
 */
export type OpenPage = (page: HiddenPage, signal: AbortSignal) => Promise<string>;

/** Reads the message `EMBED_PAGE_SCRIPT` posts. */
export function readEmbedPage(message: string, id: string): Found {
  let answer: unknown;
  try {
    answer = JSON.parse(message);
  } catch {
    answer = undefined;
  }
  const status = numberOf(objectOf(answer).status);
  const body = textOf(objectOf(answer).body) ?? '';
  if (status === undefined) throw new EngineError('x_changed', 'Unexpected response from X', { detail: `embed: no status for ${id}` });
  if (status === 0) throw new EngineError('network', "Couldn't reach X", { detail: 'embed: request failed' });
  if (status !== 200) {
    throw httpError(
      { status, headers: { get: () => null } },
      'Post not found',
      `embed: HTTP ${status} for ${id}: ${body.trim().slice(0, 160)}`,
    );
  }

  const raw = parseJson(body, status, id);
  const { card, mediaDetails, note_tweet: note } = objectOf(raw);
  const post = normalizePost(raw, id);
  // X's page shows the first 280 characters of a long post, and doesn't say so in the text.
  const cut = isObject(note);
  if (cut) {
    post.text += '…';
    post.segments.push({ kind: 'text', text: '…' });
  }
  // The media of an app or video card never comes with the embed: the post looks like text only.
  const missing = objectOf(card).name === 'unified_card' && objectsIn(mediaDetails).length === 0;
  return missing || (cut && post.media.length === 0) ? { post, partial: true } : { post };
}

export function embedPageSource(openPage: OpenPage, timeoutMs: number = REQUEST_TIMEOUT_MS): PostSource {
  return {
    name: 'embed',
    async load(id, signal) {
      const timed = withTimeout(signal, timeoutMs);
      let message: string;
      try {
        message = await untilAborted(openPage({ url: embedPageUrl(id), script: EMBED_PAGE_SCRIPT }, timed.signal), timed.signal);
      } catch (error) {
        if (signal.aborted) throw new EngineError('cancelled', 'Cancelled', { cause: error });
        if (timed.timedOut()) throw new EngineError('network', 'X took too long to respond', { detail: 'timeout', cause: error });
        if (isEngineError(error)) throw error;
        const detail = isAbortError(error) ? 'embed: page closed' : `embed: ${error instanceof Error ? error.message : String(error)}`;
        throw new EngineError('network', "Couldn't reach X", { detail, cause: error });
      } finally {
        timed.dispose();
      }
      return readEmbedPage(message, id);
    },
  };
}
