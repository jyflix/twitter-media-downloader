/**
 * Closing a sheet route (docs/DESIGN.md 2.7, 11.3): back to the screen that opened it. A sheet opened straight from
 * a deep link has nothing under it, so it is replaced with Save instead.
 */
import { router } from 'expo-router';

export function closeSheet(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
