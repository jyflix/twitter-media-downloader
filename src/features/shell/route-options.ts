/**
 * Route options for the root stack's sheets (docs/DESIGN.md 2.2, 6.19, 11.3, 11.8, 11.14). Plain functions of the
 * platform, so they're unit-tested; the root layout passes in `routePlatform` and the theme's colors.
 */
import type { NativeStackNavigationOptions } from 'expo-router';

import { radius } from '@/theme';
import type { MaterialKind } from '@/ui';

/** The device the options are for. `iosMajor` is the iOS major version (`Platform.Version` is "26.1" there). */
export type RoutePlatform = { os: 'ios' | 'android' | 'web'; iosMajor?: number };

/** iOS 26 and later draw sheets themselves: Liquid Glass, with the system's corner radius. */
const IOS_SYSTEM_CHROME = 26;

function systemChrome(platform: RoutePlatform): boolean {
  return platform.os === 'ios' && (platform.iosMajor ?? 0) >= IOS_SYSTEM_CHROME;
}

/** `fit`: as tall as its content, for the quality sheet. `transfers`: half height, then full; no route uses it. */
export type SheetKind = 'fit' | 'transfers';

type SheetDetents = Pick<
  NativeStackNavigationOptions,
  'sheetAllowedDetents' | 'sheetInitialDetentIndex' | 'sheetExpandsWhenScrolledToEdge'
>;

const DETENTS: Record<SheetKind, SheetDetents> = {
  fit: { sheetAllowedDetents: 'fitToContents' },
  // Scrolling the list past its top grows the sheet (iOS); Android expands it from the title row (11.3).
  transfers: { sheetAllowedDetents: [0.5, 1], sheetInitialDetentIndex: 0, sheetExpandsWhenScrolledToEdge: true },
};

/**
 * A sheet route. Natively a formSheet with a grabber (iOS), radius 28 until iOS 26 draws its own, and `background`
 * behind the content. expo-router has no web modal, so on web the route is a transparent modal with no animation
 * and its content draws the sheet in `WebSheet` (11.14).
 */
export function sheetOptions(kind: SheetKind, platform: RoutePlatform, background: string): NativeStackNavigationOptions {
  if (platform.os === 'web') {
    return { presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } };
  }
  return {
    presentation: 'formSheet',
    sheetGrabberVisible: true,
    ...(systemChrome(platform) ? null : { sheetCornerRadius: radius.sheet }),
    ...DETENTS[kind],
    contentStyle: { backgroundColor: background },
  };
}

/** The sheet's color (6.19): `bg.elevated`, or nothing where the glass gate is on, so the system's glass sheet shows. */
export function sheetBackground(material: MaterialKind, elevated: string): string {
  return material === 'glass' ? 'transparent' : elevated;
}
