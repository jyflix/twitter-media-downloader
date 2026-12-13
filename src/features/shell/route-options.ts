/**
 * Route options for the root stack's modals (docs/DESIGN.md 2.2, 6.19, 11.3, 11.8, 11.14), and the tab bar material
 * and the Library and Settings header (3.1.6). Plain functions of the platform, so they're unit-tested; the layouts
 * pass in `routePlatform` and the theme's colors.
 */
import type { NativeStackNavigationOptions } from 'expo-router';

import { radius } from '@/theme';
import type { MaterialKind } from '@/ui';

/** The device the options are for. `iosMajor` is the iOS major version (`Platform.Version` is "26.1" there). */
export type RoutePlatform = { os: 'ios' | 'android' | 'web'; iosMajor?: number };

/** iOS 26 and later draw sheets and bars themselves: Liquid Glass, with the system's corner radius. */
const IOS_SYSTEM_CHROME = 26;

function systemChrome(platform: RoutePlatform): boolean {
  return platform.os === 'ios' && (platform.iosMajor ?? 0) >= IOS_SYSTEM_CHROME;
}

/** `fit`: quality, details and share-help, as tall as their content. `transfers`: half height, then full. */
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

/** iOS asks the full-screen modal itself about the status bar, so the root `<StatusBar>` can't reach it (11.8). */
const IOS_PLAYER_BARS: NativeStackNavigationOptions = { statusBarStyle: 'light', autoHideHomeIndicator: true };

/**
 * The Player route: a full-screen modal that fades in, on `background` (black). No swipe gesture: the Player has its
 * own swipe down. Android gets no native-stack status bar option, on this screen or any other: one would take the
 * status bar over from the root `<StatusBar>` everywhere (11.8).
 */
export function playerOptions(platform: RoutePlatform, background: string): NativeStackNavigationOptions {
  return {
    presentation: 'fullScreenModal',
    animation: 'fade',
    gestureEnabled: false,
    contentStyle: { backgroundColor: background },
    ...(platform.os === 'ios' ? IOS_PLAYER_BARS : null),
  };
}

/** The iOS tab bar material (3.1.6): the chrome blur before iOS 26, which draws Liquid Glass itself. */
export function tabBarBlurEffect(platform: RoutePlatform): 'systemChromeMaterial' | undefined {
  return platform.os === 'ios' && !systemChrome(platform) ? 'systemChromeMaterial' : undefined;
}

/**
 * The Library and Settings stack header (3.1.6): no shadow, on the canvas. iOS 26 and later get no header color:
 * there the system draws the bar, the canvas shows through it, and a color would hide a large title (as expo-router's
 * native stack notes). The title keeps its default look: `text.primary` from the navigation theme (the system's label
 * color on iOS 26), and on Android Roboto Medium, which is title3's weight there.
 */
export function stackHeaderOptions(platform: RoutePlatform, canvas: string): NativeStackNavigationOptions {
  return {
    headerShadowVisible: false,
    headerLargeTitleShadowVisible: false,
    ...(systemChrome(platform) ? null : { headerStyle: { backgroundColor: canvas } }),
  };
}
