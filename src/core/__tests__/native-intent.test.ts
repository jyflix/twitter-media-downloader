import { beforeEach, describe, expect, it, vi } from 'vitest';

const routeForSystemPath = vi.fn((path: string) => path);
const router = { canDismiss: vi.fn(() => false), dismissAll: vi.fn() };

vi.mock('@/core/share', () => ({
  routeForSystemPath: (path: string) => routeForSystemPath(path),
}));
vi.mock('expo-router', () => ({ router }));

const { redirectSystemPath } = await import('@/app/+native-intent');

beforeEach(() => {
  router.canDismiss.mockReset().mockReturnValue(false);
  router.dismissAll.mockReset();
});

describe('redirectSystemPath', () => {
  it('routes through the share handling', () => {
    routeForSystemPath.mockReturnValueOnce('/?shared=abc&at=1');
    expect(redirectSystemPath({ path: 'xvideo://expo-sharing', initial: true })).toBe('/?shared=abc&at=1');
    expect(redirectSystemPath({ path: '/transfers', initial: false })).toBe('/transfers');
    expect(router.dismissAll).not.toHaveBeenCalled();
  });

  it('closes an open sheet for a link that arrives while the app runs, so there is only one Save screen', () => {
    router.canDismiss.mockReturnValue(true);
    routeForSystemPath.mockReturnValueOnce('/?shared=abc&at=1');
    expect(redirectSystemPath({ path: 'xvideo://expo-sharing', initial: false })).toBe('/?shared=abc&at=1');
    expect(router.dismissAll).toHaveBeenCalledTimes(1);
    // At launch nothing is mounted yet.
    redirectSystemPath({ path: 'xvideo://expo-sharing', initial: true });
    expect(router.dismissAll).toHaveBeenCalledTimes(1);
  });

  it('never throws: anything unexpected opens home', () => {
    routeForSystemPath.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    expect(redirectSystemPath({ path: 'xvideo://expo-sharing', initial: true })).toBe('/');
    router.canDismiss.mockImplementationOnce(() => {
      throw new Error('not mounted');
    });
    expect(redirectSystemPath({ path: 'xvideo://expo-sharing', initial: false })).toBe('/');
  });
});
