/**
 * `platformSide()` and the touch-target rule (docs/DESIGN.md 11.14, 12.7).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { currentSide } from '@/copy/side';

import { hitSlopFor, MIN_TARGET, platformSide, sideFor } from '../platform';

const native = vi.hoisted(() => ({ platform: { OS: 'web' as string } }));

vi.mock('react-native', () => ({ Platform: native.platform }));

const AGENTS = {
  iPhone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  iPad: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  pixel: 'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  desktop: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
};

afterEach(() => {
  vi.unstubAllGlobals();
  native.platform.OS = 'web';
});

describe('sideFor', () => {
  it('follows the OS on iOS and Android, whatever the user agent', () => {
    expect(sideFor('ios', AGENTS.pixel)).toBe('ios');
    expect(sideFor('android', AGENTS.iPhone)).toBe('android');
  });

  it('on web, follows iOS for an iPhone or iPad user agent and Android for anything else', () => {
    expect(sideFor('web', AGENTS.iPhone)).toBe('ios');
    expect(sideFor('web', AGENTS.iPad)).toBe('ios');
    expect(sideFor('web', AGENTS.pixel)).toBe('android');
    expect(sideFor('web', AGENTS.desktop)).toBe('android');
    expect(sideFor('web', undefined)).toBe('android');
  });
});

describe('platformSide', () => {
  it('reads Platform.OS natively', () => {
    native.platform.OS = 'ios';
    expect(platformSide()).toBe('ios');
    native.platform.OS = 'android';
    expect(platformSide()).toBe('android');
  });

  it('reads the user agent on web', () => {
    vi.stubGlobal('navigator', { userAgent: AGENTS.iPhone });
    expect(platformSide()).toBe('ios');
    vi.stubGlobal('navigator', { userAgent: AGENTS.pixel });
    expect(platformSide()).toBe('android');
  });

  it("agrees with the copy layer's side on web, so the words and the design never disagree", () => {
    for (const agent of Object.values(AGENTS)) {
      vi.stubGlobal('navigator', { userAgent: agent });
      expect(platformSide()).toBe(currentSide());
    }
  });
});

describe('hitSlopFor', () => {
  it('grows a visual to 44 pt on iOS and 48 dp on Android', () => {
    expect(MIN_TARGET).toEqual({ ios: 44, android: 48 });
  });

  it('gives a 36 pt IconButton 4 on iOS and 6 on Android (12.7)', () => {
    expect(hitSlopFor(36, 36, 'ios')).toEqual({ top: 4, bottom: 4, left: 4, right: 4 });
    expect(hitSlopFor(36, 36, 'android')).toEqual({ top: 6, bottom: 6, left: 6, right: 6 });
  });

  it('gives the 40 pt TransferPill 2 on iOS and 4 on Android (12.7)', () => {
    expect(hitSlopFor(40, 40, 'ios').top).toBe(2);
    expect(hitSlopFor(40, 40, 'android').top).toBe(4);
  });

  it('grows only the short side of a wide control, and nothing already big enough', () => {
    expect(hitSlopFor(88, 36, 'ios')).toEqual({ top: 4, bottom: 4, left: 0, right: 0 });
    expect(hitSlopFor(56, 56, 'android')).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
  });
});
