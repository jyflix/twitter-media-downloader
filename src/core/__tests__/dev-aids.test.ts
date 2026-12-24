import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockPost } from '@/engine/mock';
import { MOCK_CRASH_MARK } from '@/engine/mock-marks';

// The client decides whether the mock engine is on; these tests switch it per test.
const client = vi.hoisted(() => ({ mock: true }));
vi.mock('@/core/client', () => ({
  get isMockEngine() {
    return client.mock;
  },
}));

const { isMockAppCrash, throwIfMockAppCrash, throwIfMockCrash } = await import('@/core/dev-aids');

beforeEach(() => {
  client.mock = true;
});

describe('the screen crash (mock 9000)', () => {
  it('throws for a post that carries the crash mark', () => {
    expect(() => throwIfMockCrash(mockPost('9000'))).toThrow(MOCK_CRASH_MARK);
    expect(() => throwIfMockCrash({ text: `Anything ${MOCK_CRASH_MARK}` })).toThrow();
  });

  it('lets every other post render', () => {
    expect(() => throwIfMockCrash(mockPost('1001'))).not.toThrow();
    expect(() => throwIfMockCrash({ text: '' })).not.toThrow();
  });

  it('does nothing without the mock engine', () => {
    client.mock = false;
    expect(() => throwIfMockCrash(mockPost('9000'))).not.toThrow();
  });
});

describe('the app crash (?crash=app)', () => {
  it('is asked for by the crash parameter', () => {
    expect(isMockAppCrash('app')).toBe(true);
    expect(isMockAppCrash(['screen', 'app'])).toBe(true);
    expect(() => throwIfMockAppCrash('app')).toThrow('?crash=app');
  });

  it('is not asked for by anything else', () => {
    for (const crash of [undefined, '', 'App', 'screen', []]) {
      expect(isMockAppCrash(crash)).toBe(false);
      expect(() => throwIfMockAppCrash(crash)).not.toThrow();
    }
  });

  it('does nothing without the mock engine', () => {
    client.mock = false;
    expect(isMockAppCrash('app')).toBe(false);
    expect(() => throwIfMockAppCrash('app')).not.toThrow();
  });
});
