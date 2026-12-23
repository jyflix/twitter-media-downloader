/** Canned answers for the engine's `fetch`, shared by its tests. */
import { expect, vi } from 'vitest';
import { EngineError } from '@/engine/errors';
import type { FetchLike, ResponseLike } from '@/engine/http';

export function response(status: number, body: string, headers: Record<string, string> = {}, url?: string): ResponseLike {
  const lower = Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    headers: { get: (name: string) => lower[name.toLowerCase()] ?? null },
    text: async () => body,
  };
}

export const json = (value: unknown, status = 200) => response(status, JSON.stringify(value), { 'content-type': 'application/json' });
export const redirect = (location: string, status = 301) => response(status, '', { Location: location });

/** A `fetch` that never answers, and rejects like the platform's when it's aborted. */
export const silence: FetchLike = (_url, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  });

/** A `fetch` that answers from a table and fails any other request. The key may also be "HEAD https://…". */
export function network(table: Record<string, ResponseLike | FetchLike>) {
  return vi.fn<FetchLike>(async (url, init) => {
    const answer = table[`${init?.method ?? 'GET'} ${url}`] ?? table[url];
    if (!answer) throw new TypeError(`unexpected request to ${url}`);
    return typeof answer === 'function' ? answer(url, init) : answer;
  });
}

/** The `EngineError` a promise rejects with. */
export async function failureOf(promise: Promise<unknown>): Promise<EngineError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(EngineError);
    return error as EngineError;
  }
  throw new Error('expected a rejection');
}
