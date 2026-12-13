# Engine fixtures

Responses shaped like X's public embed endpoint (`cdn.syndication.twimg.com/tweet-result`), used by the
engine's unit tests and the in-app demo/mock client.

- `video-*` and `video-in-quoted-post`: built from real public posts (ids, text, counts, durations, dimensions,
  bitrates and CDN URLs are real; avatar URLs and the outer quote post are illustrative).
- Everything else (`gif`, `photos-2`, `mixed-video-gif-photo`, `text-only`, `sensitive-no-media`,
  `media-unavailable`, `broadcast-card`, `link-card`, `poll`, `space-card`, `stream-only`, `tombstone-*`): synthetic,
  modeled on the documented response shape. The tombstone texts use the wording DESIGN.md 8.12 gives for X's notices.

Regenerate the real-data fixtures with `scripts/` tooling if the response shape changes.
