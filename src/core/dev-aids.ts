/**
 * Dev aids for screenshots and QA (DESIGN.md 16.2): crashes on demand, `throwIfMockCrash` (mock 9000) and
 * `isMockAppCrash` (`?crash=app`). Each one does nothing unless the mock engine is on (`EXPO_PUBLIC_ENGINE=mock`
 * builds, and the web preview), so a release build never acts on them.
 *
 * Loads no native module, so it stays testable in Node.
 */
import { MOCK_CRASH_MARK, type Post } from '@/engine';

import { isMockEngine } from './client';

export { isMockEngine };

// Crashes

/**
 * Called by PostCard while it renders: throws for a post whose text carries `#xvideo-mock-crash` (mock 9000), which
 * shows the screen-level crash screen.
 */
export function throwIfMockCrash(post: Pick<Post, 'text'>): void {
  if (isMockEngine && post.text.includes(MOCK_CRASH_MARK)) throw new Error(`Mock crash: the post carries ${MOCK_CRASH_MARK}`);
}

/**
 * Whether the root layout should render a child that throws, for the app-level crash screen: the route's `crash`
 * search parameter is `app` (`xvideo:///?crash=app`, web `/?crash=app`).
 */
export function isMockAppCrash(crash: string | string[] | undefined): boolean {
  if (!isMockEngine) return false;
  return Array.isArray(crash) ? crash.includes('app') : crash === 'app';
}

/** For that child: throws when `crash` asks for the app-level crash screen. */
export function throwIfMockAppCrash(crash: string | string[] | undefined): void {
  if (isMockAppCrash(crash)) throw new Error('Mock crash: ?crash=app');
}
