/** This device, for the route options in ./route-options.ts. */
import { Platform } from 'react-native';

import type { RoutePlatform } from './route-options';

export const routePlatform: RoutePlatform =
  Platform.OS === 'ios'
    ? { os: 'ios', iosMajor: Number.parseInt(String(Platform.Version), 10) }
    : { os: Platform.OS === 'android' ? 'android' : 'web' };
