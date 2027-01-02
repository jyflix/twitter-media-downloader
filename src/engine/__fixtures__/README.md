# Engine fixtures

Answers for the engine's unit tests, which never touch the network. The posts in this folder are also the demo posts of
the web preview and of `EXPO_PUBLIC_ENGINE=mock` builds (`src/engine/mock.ts`).

## This folder: posts in the shape of X's embed

What X sends for an embedded post (`cdn.syndication.twimg.com/tweet-result`). Every source's answer is turned into this
shape before `normalize.ts` reads it.

- `video-landscape-spacex` and `video-multi2-square-primevideo`: real public posts of SpaceX and Prime Video. The avatar
  URLs are made up.
- `video-multi2-vertical`, `video-multi4` and `video-in-quoted-post`: made up.
  Their files are videos of SpaceX and of X's developer account, so that builds with the mock engine have something to
  download; the addresses of their pictures are made up. New fixtures must not hold posts of private people.
- Everything else (`gif`, `photos-2`, `mixed-video-gif-photo`, `text-only`, `sensitive-no-media`,
  `media-unavailable`, `broadcast-card`, `link-card`, `poll`, `space-card`, `stream-only`, `tombstone-*`): synthetic,
  modeled on the documented response shape. The tombstone texts are X's own notices, as DESIGN.md quotes them (8.3.4 and
  8.12).

## `sources/`: what each source sends

Answers recorded from the three sources, for the tests in `src/engine/sources/__tests__/`:

- `fxtwitter-*`: FxTwitter's API (`api.fxtwitter.com/2/status/{id}`).
- `embed-*`: what X sends its own page for embedded posts.
- `vxtwitter-*`: VxTwitter's API (`api.vxtwitter.com/i/status/{id}`). When it can't read a post it sends a web page
  instead, whose HTML is the `body` of `vxtwitter-failed`.

Four of them are changed, because the posts involve people, not organizations: `fxtwitter-suspended`,
`fxtwitter-unavailable` and the two `*-reply` files have made-up numbers, and the replies also a made-up account, date and
GIF. Change them the same way when you record them again.

## When an answer changes

`npm run check:x` tells whether the real services still answer in a way the engine can read
([CONTRIBUTING.md](../../../CONTRIBUTING.md#how-x-data-works)). When one doesn't, save its new answer here, write a test
that fails, then fix the source. Use posts of organizations only.
