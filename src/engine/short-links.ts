/**
 * Short links (t.co, pic.x.com, pic.twitter.com), followed one redirect at a time.
 *
 * Only X's short-link hosts are ever asked. Where a link leads is read from their answer and classified on the phone,
 * so the device never contacts the post, or any site a short link leads to.
 */
import { EngineError } from './errors';
import { type Exchange, type HttpOptions, httpError, type RequestOptions, request, withSilentRetry } from './http';
import { parseInput } from './links';
import { decodeHtmlEntities } from './text';
import type { ParsedInput } from './types';

/** Short links can point at other short links; give up after this many hops. */
const MAX_SHORT_LINK_HOPS = 3;

/** Classifies where a short link leads, including the post behind X's login-wall redirect form. */
function classifyDestination(url: string): ParsedInput {
  const direct = parseInput(url);
  if (direct.kind !== 'x_other') return direct;
  const behindLogin = /[?&]redirect_after_login=([^&#]+)/.exec(url)?.[1];
  if (!behindLogin) return direct;
  try {
    const target = decodeURIComponent(behindLogin);
    const parsed = parseInput(target.startsWith('/') ? `https://x.com${target}` : target);
    return parsed.kind === 'post' ? parsed : direct;
  } catch {
    return direct; // malformed percent-encoding
  }
}

/** Reads the post a t.co / pic.x.com redirect ends at, including X's login-wall redirect form. */
export function postFromRedirect(finalUrl: string | undefined): ParsedInput | undefined {
  if (!finalUrl) return undefined;
  const target = classifyDestination(finalUrl);
  // Still a short link (redirect not followed) or nothing recognizable: not resolved.
  return target.kind === 'empty' || target.kind === 'invalid' || target.kind === 'short_link' ? undefined : target;
}

/** Resolves a redirect's Location against the URL that sent it (without `new URL()`, like `splitUrl`). */
export function resolveLocation(location: string, base: string): string | undefined {
  const value = location.trim();
  if (!value) return undefined;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  const origin = /^(https?:)\/\/[^/?#]+/i.exec(base);
  if (!origin) return undefined;
  if (value.startsWith('//')) return `${origin[1]}${value}`;
  if (value.startsWith('/')) return `${origin[0]}${value}`;
  // A query alone keeps the base path; a fragment alone keeps its query too.
  if (value.startsWith('?')) return `${base.replace(/[?#].*$/, '')}${value}`;
  if (value.startsWith('#')) return `${base.replace(/#.*$/, '')}${value}`;
  // A relative path replaces the last segment of the base path.
  const directory = base
    .slice(origin[0].length)
    .replace(/[?#].*$/, '')
    .replace(/[^/]*$/, '');
  return `${origin[0]}${directory || '/'}${value}`;
}

/** Where a page forwards its visitor (`<meta http-equiv="refresh" content="0;URL=…">`), as t.co does for browsers. */
export function forwardedTo(html: string): string | undefined {
  // The tag is at the top of t.co's page; a longer page isn't one that only forwards.
  for (const [tag] of html.slice(0, 20_000).matchAll(/<meta\b[^>]*>/gi)) {
    if (!/http-equiv\s*=\s*["']?refresh/i.test(tag)) continue;
    const target = /content\s*=\s*(["'])\s*\d*\s*;\s*url\s*=\s*(.+?)\s*\1/i.exec(tag)?.[2];
    if (target) return decodeHtmlEntities(target);
  }
  return undefined;
}

/** The input behind the next URL of a short link. Throws `not_x_link` when it can't be anything on X. */
function destination(next: string, url: string, status: number): ParsedInput {
  const target = classifyDestination(next);
  if (target.kind === 'empty' || target.kind === 'invalid') {
    throw new EngineError('not_x_link', 'This link leads outside X', { status, detail: `short link ${url} → ${next}` });
  }
  return target;
}

/** What an answer says about where `url` leads; undefined when it doesn't say. */
function readHop({ response, body }: Exchange, url: string): ParsedInput | undefined {
  const { status } = response;
  if (status >= 300 && status < 400) {
    const location = response.headers.get('location');
    const next = location ? resolveLocation(location, url) : undefined;
    return next ? destination(next, url, status) : undefined;
  }
  // Some fetch implementations follow redirects anyway (React Native's own ignores `redirect`).
  const landed = postFromRedirect(response.url);
  if (landed) return landed;
  const forwarded = response.ok ? forwardedTo(body) : undefined;
  const next = forwarded ? resolveLocation(forwarded, url) : undefined;
  return next ? destination(next, url, status) : undefined;
}

/** Statuses that say the host doesn't answer HEAD this way; the same link may still answer GET. */
const HEAD_REFUSED: ReadonlySet<number> = new Set([400, 401, 403, 405, 501]);

/**
 * One step along a short link, not following its redirect: returns where the redirect points (classified locally) so
 * nothing beyond X's short-link hosts is ever contacted. A HEAD request is enough while the host answers with a
 * redirect; when it answers with a page, or refuses HEAD, a GET reads where that page forwards to.
 */
async function shortLinkHop(options: HttpOptions, url: string, signal: AbortSignal | undefined): Promise<ParsedInput> {
  let exchange = await request(options, url, { method: 'HEAD', redirect: 'manual' }, signal);
  let target = readHop(exchange, url);
  if (!target && (exchange.response.ok || HEAD_REFUSED.has(exchange.response.status))) {
    exchange = await request(options, url, { method: 'GET', redirect: 'manual' }, signal);
    target = readHop(exchange, url);
  }
  if (target) return target;

  const { response } = exchange;
  const { status } = response;
  if (status >= 300 && status < 400) {
    throw new EngineError('x_changed', 'Unexpected response from X', { status, detail: `HTTP ${status} without Location from ${url}` });
  }
  if (response.ok) {
    throw new EngineError('unsupported_x_link', "This link doesn't lead to a post", {
      status,
      detail: `short link ${url} → ${response.url || 'unknown'} (HTTP ${status})`,
    });
  }
  throw httpError(response, 'This short link is broken', `short link ${url} (HTTP ${status})`);
}

/**
 * Follows a t.co / pic.x.com / pic.twitter.com link through at most `MAX_SHORT_LINK_HOPS` short-link
 * redirects. A post is returned without requesting x.com; anywhere else is classified, never visited.
 */
export async function followShortLink(options: HttpOptions, url: string, requestOptions: RequestOptions = {}): Promise<ParsedInput> {
  const { signal, silentRetry } = requestOptions;
  let target = parseInput(url);
  for (let hops = 0; target.kind === 'short_link'; hops++) {
    if (hops === MAX_SHORT_LINK_HOPS) {
      throw new EngineError('not_found', 'This short link is broken', { detail: `more than ${MAX_SHORT_LINK_HOPS} redirects from ${url}` });
    }
    const hop = target.url;
    target = await withSilentRetry(() => shortLinkHop(options, hop, signal), silentRetry);
  }
  if (target.kind === 'empty' || target.kind === 'invalid') throw new EngineError('invalid_link', 'Not a short link', { detail: url });
  return target;
}
