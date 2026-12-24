/**
 * Rewrites URLs the system opens the app with, before the router sees them. Shares from the X app
 * (and anywhere else) arrive as `xvideo://expo-sharing`; they land on the Save screen.
 *
 * This runs outside React and must never throw: on any failure the app simply opens home.
 */
import { router } from 'expo-router';

import { routeForSystemPath } from '@/core/share';

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string {
  try {
    const route = routeForSystemPath(path);
    // An open quality sheet makes way for the new link. The router would put a second Save screen on top of it.
    if (!initial && router.canDismiss()) router.dismissAll();
    return route;
  } catch {
    return '/';
  }
}
