/**
 * Rewrites URLs the system opens the app with, before the router sees them. Shares from the X app
 * (and anywhere else) arrive as `xvideo://expo-sharing`; they land on the Save screen.
 *
 * This runs outside React and must never throw: on any failure the app simply opens home.
 */
import { routeForSystemPath } from '@/core/share';

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    return routeForSystemPath(path);
  } catch {
    return '/';
  }
}
