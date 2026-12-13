/**
 * Theme types (docs/DESIGN.md 15.2). Components read every token through `useTheme()`, so the scheme and
 * Increase Contrast switch live, and they never hold raw color values of their own (section 3).
 */
import type { ViewStyle } from 'react-native';

import type { radius } from './radius';
import type { space } from './space';

export type Scheme = 'light' | 'dark';
export type PaletteName = 'light' | 'dark' | 'lightHC' | 'darkHC';

export type ColorTokens = {
  bg: { canvas: string; surface: string; elevated: string; field: string; pressed: string; inverse: string; disabled: string };
  line: { separator: string; border: string; strong: string; highlight: string };
  text: {
    primary: string;
    secondary: string;
    tertiary: string;
    disabled: string;
    link: string;
    onInverse: string;
    onInverseSecondary: string;
  };
  accent: { fill: string; pressed: string; on: string; soft: string; text: string; spark: string; onInverse: string };
  progress: { track: string; labelOnFill: string; frozen: string };
  status: {
    success: string;
    successContainer: string;
    warning: string;
    warningContainer: string;
    danger: string;
    dangerPressed: string;
    onDanger: string;
    dangerContainer: string;
    info: string;
    infoContainer: string;
  };
  verified: { blue: string; business: string; government: string; check: string };
  overlay: { scrim: string; tileVeil: string };
  skeleton: { base: string; highlight: string };
  focus: { ring: string };
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };
/** 3.1.3: only the tokens Increase Contrast changes. */
export type ContrastOverrides = DeepPartial<ColorTokens>;

/** 3.1.6, resolved for one scheme. iOS reads tint through DynamicColorIOS and ignores the Android-only fields. */
export type NavigationColors = {
  tint: string; // selected tab
  icon: string; // Android unselected icon and label
  background: string; // Android tab bar; iOS draws its own material
  indicator: string; // Android: #EEFAC1 / #38421E
  ripple: string; // Android
  badge: string; // the Save dot
};

/** Values that don't change with the scheme (3.1.1, 3.1.2 fixed tokens). */
export type FixedTokens = {
  brand: { ink: '#0B0C0F'; volt: '#C8F031'; graphite: '#1B1E24'; tileStroke: 'rgba(255,255,255,0.12)' };
  media: {
    badge: string; // rgba(11,12,15,0.62)
    gradient: { colors: readonly [string, string]; locations: readonly [0.6, 1] }; // transparent → rgba(0,0,0,0.45)
    transfer: string;
    selectedRing: { color: '#FFFFFF'; width: 2; outerColor: 'rgba(0,0,0,0.35)'; outerWidth: 1 };
  };
  player: {
    bg: '#000000';
    scrim: string;
    button: string;
    track: string;
    buffered: string;
    played: '#C8F031';
    text: string;
    textSecondary: string;
  };
};

export type TypeRole =
  | 'display'
  | 'title1'
  | 'title2'
  | 'title3'
  | 'headline'
  | 'body'
  | 'name'
  | 'postText'
  | 'callout'
  | 'subhead'
  | 'footnote'
  | 'caption'
  | 'micro'
  | 'numeric.l'
  | 'numeric.m'
  | 'numeric.s'
  | 'mono';

export type DynamicTypeRamp =
  'largeTitle' | 'title1' | 'title2' | 'title3' | 'headline' | 'body' | 'callout' | 'subheadline' | 'footnote' | 'caption1' | 'caption2';

export type TypeToken = {
  size: number;
  lineHeight: number;
  weight: 400 | 500 | 600 | 700 | 800; // text.tsx maps these per platform (11.11)
  tracking: number; // letterSpacing in pt
  ramp: DynamicTypeRamp; // iOS dynamicTypeRamp
  maxScale: number | null; // maxFontSizeMultiplier; null = uncapped (passed as 0)
  uppercase?: true;
  tabular?: true; // fontVariant: ['tabular-nums']
  family?: 'mono'; // Menlo (iOS) / monospace (Android)
};

export type Spring = { stiffness: number; damping: number; mass: number };
export type Bezier = readonly [number, number, number, number];

export type MotionTokens = {
  dur: {
    press: 90;
    micro: 120;
    fast: 160;
    base: 220;
    slow: 320;
    tween: 130;
    shimmer: 1200;
    sheenMin: 900;
    sheenMax: 2400;
    sheenPause: 400;
    doneBudget: 900;
    backOnline: 1500;
    stall: 2000;
    toast: { single: 5000; bulk: 8000; screenReader: 10000; plain: 2500 };
  };
  ease: { standard: Bezier; enter: Bezier; exit: Bezier; inOut: Bezier }; // linear = Easing.linear
  spring: { press: Spring; snappy: Spring; smooth: Spring; pop: Spring; gentle: Spring };
};

export type Theme = {
  scheme: Scheme;
  palette: PaletteName;
  colors: ColorTokens;
  nav: NavigationColors;
  fixed: FixedTokens;
  type: Record<TypeRole, TypeToken>;
  space: typeof space;
  layout: { margin: 16 | 20; dockInset: 12; cardGap: 12; sectionGap: 24; maxContent: 560 };
  radius: typeof radius;
  elevation: Record<'e0' | 'e1' | 'e2' | 'e3', ViewStyle>; // resolved for this platform and scheme (3.5)
  motion: MotionTokens;
};

/**
 * What the platform-dependent tokens resolve against (elevation 3.5, Android font weights 11.11, the tab tint
 * 3.1.6). The web preview resolves like iOS, except for the tab tint. Not in 15.2: it keeps those modules free of
 * React Native imports, so they run in unit tests.
 */
export type ThemePlatform = { os: 'ios' | 'android' | 'web'; androidApi?: number };
