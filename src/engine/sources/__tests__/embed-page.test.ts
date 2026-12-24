import { describe, expect, it, vi } from 'vitest';
import longPost from '@/engine/__fixtures__/sources/embed-long-post.json';
import noReason from '@/engine/__fixtures__/sources/embed-no-reason.json';
import video from '@/engine/__fixtures__/sources/embed-video.json';
import videosInCard from '@/engine/__fixtures__/sources/embed-videos-in-card.json';
import fxVideosInCard from '@/engine/__fixtures__/sources/fxtwitter-videos-in-card.json';
import textOnly from '@/engine/__fixtures__/text-only.json';
import suspended from '@/engine/__fixtures__/tombstone-suspended.json';
import { failureOf } from '@/engine/__tests__/network';
import { EngineError } from '@/engine/errors';
import { EMBED_PAGE_SCRIPT, embedPageSource, embedPageUrl, type OpenPage, readEmbedPage } from '@/engine/sources/embed-page';
import { readFxTwitter } from '@/engine/sources/fxtwitter';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const { runInNewContext }: { runInNewContext(code: string, context: object): unknown } = (require as NodeRequire)('node:vm');

const ID = '1732824684683784516';
const POST_URL = `https://cdn.syndication.twimg.com/tweet-result?id=${ID}&lang=en&token=a`;
const message = (value: unknown, status = 200) =>
  JSON.stringify({ status, body: typeof value === 'string' ? value : JSON.stringify(value) });
const read = (value: unknown, status?: number) => readEmbedPage(message(value, status), ID);
const failure = (value: unknown, status?: number) => failureOf(Promise.resolve().then(() => read(value, status)));

describe('embedPageUrl', () => {
  it('is X’s own page for one post, asked not to track', () => {
    expect(embedPageUrl(ID)).toBe(`https://platform.twitter.com/embed/Tweet.html?dnt=true&id=${ID}`);
  });
});

describe('readEmbedPage', () => {
  it('reads the post the page got', () => {
    expect(read(video)).toMatchObject({ post: { id: ID, author: { handle: 'SpaceX' }, media: [{ type: 'video', durationMs: 114_322 }] } });
    expect(read(video).partial).toBeUndefined();
    expect(read(video).post.provisional).toBeUndefined();
    expect(read(textOnly).partial).toBeUndefined();
  });

  it('finds the videos of a card in the card’s own description, the same ones as FxTwitter', () => {
    const { post, partial } = read(videosInCard);
    expect(partial).toBeUndefined();
    expect(post.media.map(({ type, mediaId }) => [type, mediaId])).toEqual([
      ['video', '1578400766095654915'],
      ['video', '1578391494028890119'],
    ]);
    expect(post.media).toEqual(readFxTwitter(fxVideosInCard, ID).post.media);
  });

  it('finds the videos of a card in the post it quotes', () => {
    const { post } = read({ ...textOnly, quoted_tweet: videosInCard });
    expect(post.mediaSource?.id).toBe('1578401165338976258');
    expect(post.media.map(({ type }) => type)).toEqual(['video', 'video']);
  });

  it.each(['appplayer', 'promo_video_convo', 'poll2choice_video'])(
    'never shows a post with an older video card as text only (%s)',
    async (name) => {
      const stream = { string_value: 'https://video.twimg.com/amplify_video/vmap/1866123456789012551.vmap' };
      const card = { name, binding_values: { player_stream_url: stream } };
      expect(await failure({ ...textOnly, card })).toMatchObject({ code: 'x_changed', detail: `embed: media missing for ${ID}` });
      // A video of another website isn't media of the post.
      const elsewhere = { name: 'player', binding_values: { player_stream_url: { string_value: 'https://video.example.com/a.mp4' } } };
      expect(read({ ...textOnly, card: elsewhere }).post.media).toEqual([]);
    },
  );

  it('shows a post X marks as sensitive for its link alone', () => {
    const urls = [
      { url: 'https://t.co/LiNkOnLy01', expanded_url: 'https://www.twitch.tv/videos/1234567890', display_url: 'twitch.tv/videos/1234567…' },
    ];
    const link = { ...textOnly, text: 'Let’s play https://t.co/LiNkOnLy01', entities: { urls }, possibly_sensitive: true };
    expect(read(link).post).toMatchObject({ media: [], text: 'Let’s play twitch.tv/videos/1234567…' });
  });

  it('says that a video is blocked in this country, not that X removed it', async () => {
    const [detail] = video.mediaDetails;
    const blocked = { ...video, mediaDetails: [{ ...detail, ext_media_availability: { status: 'Unavailable', reason: 'Geoblocked' } }] };
    expect(await failure(blocked)).toMatchObject({ code: 'unavailable', unavailableReason: 'withheld' });
  });

  it('leaves out the picture of a card', () => {
    const card = (files: unknown) => ({
      ...textOnly,
      card: { name: 'unified_card', binding_values: { unified_card: { string_value: JSON.stringify({ media_entities: files }) } } },
    });
    const picture = { type: 'photo', media_url_https: 'https://pbs.twimg.com/card_img/1/a?format=jpg&name=orig' };
    const photo = { type: 'photo', media_url_https: 'https://pbs.twimg.com/media/GZu4Sj0WYAAbcde.jpg' };
    expect(read(card({ a: picture })).post.media).toEqual([]);
    expect(read(card({ a: picture, b: photo })).post.media).toMatchObject([{ type: 'photo', index: 1 }]);
  });

  it.each([undefined, null, '', '{', '[]', '{}', '{"media_entities":[]}', 7])(
    'never shows a card post as text only when its description can’t be read (%j)',
    async (description) => {
      const card = { name: 'unified_card', binding_values: { unified_card: { string_value: description } } };
      const expected = { code: 'x_changed', detail: `embed: media missing for ${ID}` };
      expect(await failure({ ...videosInCard, card })).toMatchObject(expected);
      expect(await failure({ ...videosInCard, text: '', card })).toMatchObject(expected);
    },
  );

  it('marks a long post as cut', () => {
    const { post, partial } = read(longPost);
    expect(post.text).toMatch(/hand-selected by the X…$/);
    expect(post.segments.map(({ text }) => text).join('')).toBe(post.text);
    expect(post.provisional).toBe(true);
    // Its media is all there. A long post that is only text is worth asking someone else for.
    expect([post.media.length, partial]).toEqual([1, undefined]);
    expect(read({ ...textOnly, note_tweet: { id: 'x' } }).partial).toBe(true);
  });

  it('passes on X’s own reason', async () => {
    expect(await failure(suspended)).toMatchObject({ code: 'unavailable', unavailableReason: 'suspended', xReason: expect.any(String) });
    expect(await failure(noReason)).toMatchObject({ code: 'unavailable', unavailableReason: 'other', xReason: undefined });
  });

  it.each([
    [404, '<html>Not found</html>', 'not_found'],
    [403, '{"error":"Forbidden."}', 'x_changed'],
    [429, '', 'rate_limited'],
    [503, '', 'network'],
    [200, '', 'not_found'],
    [200, '<html>', 'x_changed'],
    [200, '[]', 'x_changed'],
    // The page's request never got an answer.
    [0, '', 'network'],
  ])('reads HTTP %s %j', async (status, body, code) => {
    expect((await failure(body, status)).code).toBe(code);
  });

  it.each(['', 'hello', 'null', '[]', '{}', '{"status":"200"}'])('rejects the message %j', async (text) => {
    expect((await failureOf(Promise.resolve().then(() => readEmbedPage(text, ID)))).code).toBe('x_changed');
  });
});

describe('embedPageSource', () => {
  const load = (openPage: OpenPage, signal = new AbortController().signal, timeoutMs?: number) =>
    embedPageSource(openPage, timeoutMs).load(ID, signal);

  it('opens the page with the script that passes on its answer', async () => {
    const openPage = vi.fn<OpenPage>(async () => message(video));
    await expect(load(openPage)).resolves.toMatchObject({ post: { id: ID } });
    // X has the page at both addresses, and one can forward to the other.
    const sites = ['https://platform.twitter.com', 'https://platform.x.com'];
    expect(openPage).toHaveBeenCalledWith({ url: embedPageUrl(ID), sites, script: EMBED_PAGE_SCRIPT }, expect.anything());
  });

  it('is X’s own word', () => {
    expect(embedPageSource(async () => '').isX).toBe(true);
  });

  it('closes a page that never answers', async () => {
    let signal: AbortSignal | undefined;
    const openPage: OpenPage = (_page, given) => {
      signal = given;
      return new Promise(() => {});
    };
    expect(await failureOf(load(openPage, undefined, 20))).toMatchObject({ code: 'network', detail: 'timeout' });
    expect(signal?.aborted).toBe(true);
  });

  it('closes the page when the lookup is cancelled', async () => {
    const controller = new AbortController();
    let signal: AbortSignal | undefined;
    const openPage: OpenPage = (_page, given) => {
      signal = given;
      return new Promise(() => {});
    };
    const pending = load(openPage, controller.signal);
    controller.abort();
    expect((await failureOf(pending)).code).toBe('cancelled');
    expect(signal?.aborted).toBe(true);
  });

  it('is a network failure when the page cannot be opened', async () => {
    const failing = (error: unknown): OpenPage => vi.fn(() => Promise.reject(error));
    expect(await failureOf(load(failing(new Error('net::ERR_NAME_NOT_RESOLVED'))))).toMatchObject({
      code: 'network',
      detail: 'embed: net::ERR_NAME_NOT_RESOLVED',
    });
    const aborted = Object.assign(new Error('Aborted'), { name: 'AbortError' });
    expect(await failureOf(load(failing(aborted)))).toMatchObject({ code: 'network', detail: 'embed: page closed' });
    const own = new EngineError('x_changed', 'HTTP 403');
    expect(await failureOf(load(failing(own)))).toBe(own);
  });
});

/** Just enough of a web page for the script: its two ways of asking for data, and the app's end of the web view. */
function openedPage({ withFetch = true, withObserver = true, late = false } = {}) {
  const posted: string[] = [];
  const sent: string[] = [];
  /** What the page itself heard about its requests. */
  const heard: string[] = [];
  const beacons = vi.fn((_url: string) => false);
  type Listener = (event: { stopImmediatePropagation(): void }) => void;
  class FakeRequest {
    status = 0;
    responseText = '';
    private url = '';
    private readonly listeners: [string, Listener][] = [];
    open(_method: string, url: string) {
      this.url = url;
      this.dispatch('readystatechange');
    }
    addEventListener(type: string, listener: Listener) {
      this.listeners.push([type, listener]);
    }
    send() {
      sent.push(this.url);
    }
    finish(status: number, body: string) {
      this.status = status;
      this.responseText = body;
      for (const type of status === 0 ? ['readystatechange', 'error', 'loadend'] : ['readystatechange', 'load', 'loadend'])
        this.dispatch(type);
    }
    private dispatch(type: string) {
      let stopped = false;
      const event = {
        stopImmediatePropagation: () => {
          stopped = true;
        },
      };
      for (const [wanted, listener] of this.listeners) if (wanted === type && !stopped) listener(event);
    }
  }
  class FakeImage {
    private url = '';
    get src() {
      return this.url;
    }
    set src(url: string) {
      this.url = url;
      sent.push(url);
    }
  }
  const answer = (url: unknown) => {
    sent.push(String((url as { url?: string }).url ?? url));
    return Promise.resolve(new Response('{"id_str":"1"}', { status: 200 }));
  };
  /** Tells the script about every request that has an answer, those from before it included. */
  let observe: ((list: { getEntries(): { name: string }[] }) => void) | undefined;
  class FakeObserver {
    constructor(callback: typeof observe) {
      observe = callback;
    }
    observe(options: object) {
      expect(options).toEqual({ type: 'resource', buffered: true });
    }
  }
  const answered = (...names: string[]) => observe?.({ getEntries: () => names.map((name) => ({ name })) });
  const reload = vi.fn();
  const window: Record<string, unknown> = { name: '', ReactNativeWebView: { postMessage: (text: string) => posted.push(text) } };
  if (withFetch) window.fetch = answer;
  const context = {
    window,
    XMLHttpRequest: FakeRequest,
    HTMLImageElement: FakeImage,
    ...(withObserver ? { PerformanceObserver: FakeObserver } : {}),
    Response,
    Promise,
    navigator: { sendBeacon: beacons },
    location: { reload },
  };
  const inject = () => runInNewContext(EMBED_PAGE_SCRIPT, context);
  if (!late) inject();
  /** Asks the way X's page does: it listens once the request is open. */
  const ask = (url: string) => {
    const request = new FakeRequest();
    request.open('GET', url);
    for (const type of ['readystatechange', 'load', 'error', 'loadend']) request.addEventListener(type, () => heard.push(type));
    request.send();
    return request;
  };
  const show = (url: string) => {
    const image = new FakeImage();
    image.src = url;
    return image;
  };
  const pageFetch = (input: unknown) => (window.fetch as typeof answer)(input);
  return { posted, sent, heard, beacons, window, context, inject, ask, show, answered, reload, fetch: pageFetch };
}

describe('EMBED_PAGE_SCRIPT', () => {
  it('passes on the answer to the page’s request for the post, and nothing else', () => {
    const page = openedPage();
    page.ask('https://platform.twitter.com/embed/embed.Tweet.js').finish(200, 'code');
    page.ask(POST_URL).finish(200, '{"id_str":"1"}');
    expect(page.posted).toEqual(['{"status":200,"body":"{\\"id_str\\":\\"1\\"}"}']);
    expect(page.sent).toHaveLength(2);
  });

  it('keeps that answer from the page, which would load pictures to draw the post', async () => {
    const page = openedPage();
    page.ask(POST_URL).finish(200, '{"id_str":"1"}');
    expect(page.heard).toEqual([]);
    page.ask('https://platform.twitter.com/embed/embed.Tweet.js').finish(200, 'code');
    expect(page.heard).toEqual(['readystatechange', 'load', 'loadend']);

    const drawn = vi.fn();
    void page.fetch(POST_URL).then(drawn);
    await vi.waitFor(() => expect(page.posted).toHaveLength(2));
    expect(drawn).not.toHaveBeenCalled();
  });

  it('says when that request failed', () => {
    const page = openedPage();
    page.ask(POST_URL).finish(0, '');
    page.ask(POST_URL).finish(403, 'Forbidden');
    expect(page.posted).toEqual(['{"status":0,"body":""}', '{"status":403,"body":"Forbidden"}']);
  });

  it('listens to fetch as well', async () => {
    const page = openedPage();
    void page.fetch(POST_URL);
    void page.fetch({ url: POST_URL });
    const other = await page.fetch('https://platform.twitter.com/_next/data.json');
    await vi.waitFor(() => expect(page.posted).toHaveLength(2));
    expect(page.posted[0]).toBe('{"status":200,"body":"{\\"id_str\\":\\"1\\"}"}');
    // The page gets every other answer.
    await expect(other.text()).resolves.toBe('{"id_str":"1"}');
  });

  it('starts the page over, once, when the answer came before the script', () => {
    const page = openedPage({ late: true });
    page.ask(POST_URL).finish(200, '{}');
    page.inject();
    page.answered('https://platform.twitter.com/embed/embed.Tweet.js');
    expect(page.reload).not.toHaveBeenCalled();
    page.answered(POST_URL);
    expect(page.reload).toHaveBeenCalledTimes(1);
    // The page keeps its name when it starts over. If the script is late again, a third time won't help.
    page.window.__downloaderListens = undefined;
    page.inject();
    page.answered(POST_URL);
    expect(page.reload).toHaveBeenCalledTimes(1);
  });

  it('never starts over a page whose answer it has, or that it is waiting for', async () => {
    for (const ask of ['ask', 'fetch'] as const) {
      const page = openedPage();
      void page[ask](POST_URL);
      page.answered(POST_URL);
      expect(page.reload).not.toHaveBeenCalled();
    }
  });

  it('keeps the page’s usage reports from being sent', async () => {
    const page = openedPage();
    page.ask('https://syndication.twitter.com/settings?session_id=1');
    page.ask('https://syndication.x.com/i/jot');
    await page.fetch('https://syndication.x.com/i/jot/embeds');
    page.show('https://syndication.x.com/i/jot/embeds?l=%7B%22_category_%22%3A%22tfw_client_event%22%7D');
    expect(page.sent).toEqual([]);
    expect(page.context.navigator.sendBeacon('https://syndication.x.com/i/jot')).toBe(true);
    expect(page.beacons).not.toHaveBeenCalled();
    expect(page.posted).toEqual([]);
  });

  it('leaves the page’s other images alone', () => {
    const page = openedPage();
    const image = page.show('https://pbs.twimg.com/media/a.jpg');
    expect(image.src).toBe('https://pbs.twimg.com/media/a.jpg');
    expect(page.sent).toEqual(['https://pbs.twimg.com/media/a.jpg']);
  });

  it('can run twice, and in an old web view without fetch or observers', () => {
    const page = openedPage({ withFetch: false, withObserver: false });
    page.inject();
    page.ask(POST_URL).finish(200, '{}');
    expect(page.posted).toEqual(['{"status":200,"body":"{}"}']);
  });

  it('is plain ES5, for the oldest web view the app supports', () => {
    expect(EMBED_PAGE_SCRIPT).not.toMatch(/=>|`|\b(?:const|let|class|async|await)\b|\?\.|\?\?/);
  });
});
