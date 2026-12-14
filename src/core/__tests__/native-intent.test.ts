import { describe, expect, it, vi } from 'vitest';

const routeForSystemPath = vi.fn((path: string) => path);

vi.mock('@/core/share', () => ({
  routeForSystemPath: (path: string) => routeForSystemPath(path),
}));

const { redirectSystemPath } = await import('@/app/+native-intent');

describe('redirectSystemPath', () => {
  it('routes through the share handling', () => {
    routeForSystemPath.mockReturnValueOnce('/?shared=abc&at=1');
    expect(redirectSystemPath({ path: 'xvideo://expo-sharing', initial: true })).toBe('/?shared=abc&at=1');
    expect(redirectSystemPath({ path: '/transfers', initial: false })).toBe('/transfers');
  });

  it('never throws: anything unexpected opens home', () => {
    routeForSystemPath.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    expect(redirectSystemPath({ path: 'xvideo://expo-sharing', initial: true })).toBe('/');
  });
});
