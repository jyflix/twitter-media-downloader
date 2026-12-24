import { router } from 'expo-router';

/** Closes a sheet route: back to the screen under it, or to Save when there is none. */
export function closeSheet(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}
