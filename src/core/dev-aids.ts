/**
 * Crashes on demand, to look at the two crash screens (docs/DESIGN.md 16.2). They need the mock engine
 * (`EXPO_PUBLIC_ENGINE=mock` builds and the web preview), so a release build never acts on them.
 */
import type { Post } from '@/engine';
import { MOCK_CRASH_MARK } from '@/engine/mock-marks';

import { isMockEngine } from './client';

/**
 * Called by PostCard while it renders: throws for a post whose text carries `#xvideo-mock-crash` (mock 9000), which
 * shows the screen-level crash screen.
 */
export function throwIfMockCrash(post: Pick<Post, 'text'>): void {
  if (isMockEngine && post.text.includes(MOCK_CRASH_MARK)) throw new Error(`Mock crash: the post carries ${MOCK_CRASH_MARK}`);
}

/**
 * Whether the link the app was opened with asks for the app-level crash screen: its `crash` parameter is `app`
 * (`xvideo:///?crash=app`, or `/?crash=app` on the web).
 */
export function isMockAppCrash(crash: string | string[] | undefined): boolean {
  if (!isMockEngine) return false;
  return Array.isArray(crash) ? crash.includes('app') : crash === 'app';
}

/** Called by a child of the root layout while it renders: throws when `crash` asks for the app-level crash screen. */
export function throwIfMockAppCrash(crash: string | string[] | undefined): void {
  if (isMockAppCrash(crash)) throw new Error('Mock crash: ?crash=app');
}
