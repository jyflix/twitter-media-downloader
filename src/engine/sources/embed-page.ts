/**
 * X's own page for one embedded post, the page inside every embedded post on the web.
 *
 * X answers its embed data only to this page, so the app opens the real page in a web view nobody sees (`OpenPage`).
 * The page asks X for the post by itself, exactly as it does on any website, and a small script passes the answer on to
 * the app. No account, key or cookie of the user's is involved.
 */
import { EngineError, isAbortError, isEngineError } from '../errors';
import { httpError, parseJson, REQUEST_TIMEOUT_MS, untilAborted, withTimeout } from '../http';
import { isObject, type Json, numberOf, objectOf, objectsIn, textOf } from '../json';
import { isOnHosts, MEDIA_HOSTS, type RawMediaDetail } from '../media';
import { normalizePost } from '../normalize';
import { isCardPicture, mediaMissing } from './raw';
import type { Found, PostSource } from './source';

export const EMBED_PAGE = 'https://platform.twitter.com/embed/Tweet.html';
/** Where the page may be: X has the same page at two addresses, and one can forward to the other. */
const EMBED_PAGE_SITES = ['https://platform.twitter.com', 'https://platform.x.com'];

/** The page's address. `dnt` asks X not to use the visit for personalization, as X documents for embedded posts. */
export function embedPageUrl(id: string): string {
  return `${EMBED_PAGE}?dnt=true&id=${encodeURIComponent(id)}`;
}

/**
 * Runs in the page before its own scripts. It takes the answer to the page's request for the post (`…/tweet-result?…`)
 * and passes it on to the app. The page itself never gets it: with nothing to draw, it loads no pictures. The page's
 * usage reports (images, mostly, from `syndication.x.com`) are kept from being sent.
 *
 * Android can run it too late, after that request. Then the answer is lost, so the page starts over, once.
 *
 * Plain ES5: it has to run in the oldest web view the app supports. Running it twice changes nothing.
 */
export const EMBED_PAGE_SCRIPT = `(function () {
  if (window.__downloaderListens) return;
  window.__downloaderListens = true;
  var heard = false;
  var isPost = function (url) { return /\\/tweet-result(\\?|$)/.test(url); };
  var isReport = function (url) { return /^https:\\/\\/syndication\\.(x|twitter)\\.com\\//.test(url); };
  var tell = function (status, body) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ status: status, body: body }));
  };
  var pageFetch = window.fetch;
  if (pageFetch) {
    window.fetch = function (input) {
      var url = String((input && input.url) || input);
      if (isReport(url)) return Promise.resolve(new Response(null, { status: 204 }));
      var answer = pageFetch.apply(this, arguments);
      if (!isPost(url)) return answer;
      heard = true;
      answer.then(function (response) {
        return response.text().then(function (body) { tell(response.status, body); });
      }).catch(function () { tell(0, ''); });
      return new Promise(function () {});
    };
  }
  var open = XMLHttpRequest.prototype.open;
  var send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    var request = this;
    request.__downloaderUrl = String(url);
    if (isPost(request.__downloaderUrl)) {
      heard = true;
      ['readystatechange', 'load', 'loadend'].forEach(function (type) {
        request.addEventListener(type, function (event) {
          event.stopImmediatePropagation();
          if (type === 'loadend') tell(request.status, request.status ? request.responseText : '');
        });
      });
    }
    return open.apply(request, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (!isReport(this.__downloaderUrl)) return send.apply(this, arguments);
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
  try {
    new PerformanceObserver(function (list) {
      var missed = !heard && list.getEntries().some(function (entry) { return isPost(entry.name); });
      if (!missed || window.name === 'again') return;
      window.name = 'again';
      location.reload();
    }).observe({ type: 'resource', buffered: true });
  } catch (error) {}
})();
true;`;

export interface HiddenPage {
  url: string;
  /** The only sites it may be on ("https://platform.twitter.com"). */
  sites: readonly string[];
  /** Runs in the page before its own scripts, and posts one message to the app. */
  script: string;
}

/**
 * Opens a page in a web view nobody sees and resolves with the first message its script posts. Closes the page as soon
 * as it settles, and when `signal` aborts. Rejects when the page can't be opened.
 */
export type OpenPage = (page: HiddenPage, signal: AbortSignal) => Promise<string>;

/**
 * The files of an app or video card. X leaves them out of the post's own list: they're in the card's description, which
 * comes as JSON text. Undefined when that can't be read.
 */
function filesInCard(card: Json): RawMediaDetail[] | undefined {
  const text = textOf(objectOf(objectOf(card.binding_values).unified_card).string_value);
  let description: unknown;
  try {
    description = JSON.parse(text ?? '');
  } catch {
    return undefined;
  }
  const { media_entities: files } = objectOf(description);
  if (!isObject(files)) return undefined;
  return (
    objectsIn(Object.values(files))
      .filter((file) => !isCardPicture(file.media_url_https))
      // Without its own id, so an item has the same id (`mediaIdOf`) whichever source it came from.
      .map(({ id_str: _, ...file }) => file)
  );
}

/**
 * `post` with the files of its card as its own media. Fails when the card has a video the answer doesn't give: older app
 * and video cards ("appplayer", "promo_video_convo") only name a playlist on X's video server.
 */
function withCardFiles(post: Json, id: string): Json {
  const { card, mediaDetails } = post;
  if (!isObject(card) || objectsIn(mediaDetails).length > 0) return post;
  if (card.name === 'unified_card') {
    const files = filesInCard(card);
    if (!files) throw mediaMissing('embed', id);
    return { ...post, mediaDetails: files };
  }
  const { player_stream_url: stream } = objectOf(card.binding_values);
  if (isOnHosts(objectOf(stream).string_value, MEDIA_HOSTS)) throw mediaMissing('embed', id);
  return post;
}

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

  let raw = parseJson(body, status, id);
  if (isObject(raw)) {
    raw = withCardFiles(raw, id);
    // The media shown can be the quoted post's, so its card counts as well.
    const { mediaDetails, quoted_tweet: quote } = objectOf(raw);
    if (isObject(quote) && objectsIn(mediaDetails).length === 0) raw = { ...objectOf(raw), quoted_tweet: withCardFiles(quote, id) };
  }
  const post = normalizePost(raw, id);
  if (!isObject(objectOf(raw).note_tweet)) return { post };
  // X's page shows the first 280 characters of a long post, and doesn't say so in the text.
  post.text += '…';
  post.segments.push({ kind: 'text', text: '…' });
  post.provisional = true;
  // A long post that is only text is worth asking someone else for.
  return post.media.length === 0 ? { post, partial: true } : { post };
}

export function embedPageSource(openPage: OpenPage, timeoutMs: number = REQUEST_TIMEOUT_MS): PostSource {
  return {
    name: 'embed',
    isX: true,
    async load(id, signal) {
      const timed = withTimeout(signal, timeoutMs);
      let message: string;
      try {
        const page = { url: embedPageUrl(id), sites: EMBED_PAGE_SITES, script: EMBED_PAGE_SCRIPT };
        message = await untilAborted(openPage(page, timed.signal), timed.signal);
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
