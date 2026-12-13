/** timings.ts against the "Thresholds" table of DESIGN.md 9.1, read at test time, and against the values it names. */
import { describe, expect, it } from 'vitest';
import { REQUEST_TIMEOUT_MS } from '@/engine';
import { motion } from '@/theme/motion';
import { resolvePolicy, timings } from '../timings';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const { readFileSync }: { readFileSync(file: string, encoding: 'utf8'): string } = nodeRequire('node:fs');
const { dirname, join }: { dirname(file: string): string; join(...parts: string[]): string } = nodeRequire('node:path');

const DESIGN = readFileSync(join(dirname(nodeRequire.resolve('../../../package.json')), 'docs/DESIGN.md'), 'utf8');

/** `name → ms` from the 9.1 thresholds table. */
function thresholds(): Record<string, number> {
  const start = DESIGN.indexOf('**Thresholds**', DESIGN.indexOf('### 9.1 Rules'));
  const end = DESIGN.indexOf('\n### ', start);
  expect(start).toBeGreaterThan(-1);
  return Object.fromEntries(
    DESIGN.slice(start, end)
      .split('\n')
      .map((line) => /^\| `(\w+)` \| (\d+) \|/.exec(line))
      .filter((match) => match !== null)
      .map((match) => [match[1], Number(match[2])]),
  );
}

describe('timings (DESIGN.md 9.1)', () => {
  it('holds every threshold of the table, named and valued as the table has it', () => {
    const table = thresholds();
    expect(Object.keys(table).length).toBeGreaterThanOrEqual(15);
    expect(timings).toEqual(table);
  });

  it('uses the engine’s request timeout and the motion token for stalls', () => {
    expect(timings.requestTimeout).toBe(REQUEST_TIMEOUT_MS);
    expect(timings.stall).toBe(motion.dur.stall);
  });

  it('keeps the resolve policy of 8.11 and 9.1 rule 1', () => {
    expect(resolvePolicy).toEqual({
      silentRetryWithin: 10_000,
      offlineWithin: 1000,
      rateLimitWait: 30_000,
      rateLimitMinWait: 1000,
      rateLimitAutoWait: 90_000,
      rateLimitAutoRetries: 3,
      cacheFor: 10 * 60_000,
      cacheSize: 40,
    });
  });
});
