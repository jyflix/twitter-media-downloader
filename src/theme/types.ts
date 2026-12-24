/** The theme's types. `Theme`, at the end, is what `useTheme()` returns. */
import type { ViewStyle } from 'react-native';

import type { motion } from './motion';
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
/** Only the tokens Increase Contrast changes. */
export type ContrastOverrides = DeepPartial<ColorTokens>;

export type NavigationColors = {
  tint: string; // React Navigation's primary
  ripple: string; // Android's ripple on bg.field
  badge: string; // React Navigation's notification
};

/** Colors that are the same in every palette. */
export type FixedTokens = {
  brand: { ink: '#0B0C0F'; volt: '#C8F031'; graphite: '#1B1E24'; tileStroke: 'rgba(255,255,255,0.12)' };
  media: {
    badge: string; // rgba(11,12,15,0.62)
    gradient: { colors: readonly [string, string]; locations: readonly [0.6, 1] }; // transparent → rgba(0,0,0,0.45)
    transfer: string;
    selectedRing: { color: '#FFFFFF'; width: 2; outerColor: 'rgba(0,0,0,0.35)'; outerWidth: 1 };
  };
  player: { text: '#FFFFFF' };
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
  weight: 400 | 500 | 600 | 700 | 800; // fontFace() maps these to what a platform can draw
  tracking: number; // letterSpacing in pt
  ramp: DynamicTypeRamp; // iOS dynamicTypeRamp
  maxScale: number | null; // maxFontSizeMultiplier; null = uncapped (passed as 0)
  uppercase?: true;
  tabular?: true; // fontVariant: ['tabular-nums']
  family?: 'mono'; // Menlo (iOS) / monospace (Android)
};

export type Spring = { stiffness: number; damping: number; mass: number };
export type Bezier = readonly [number, number, number, number];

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
  elevation: Record<'e0' | 'e1' | 'e2' | 'e3', ViewStyle>; // resolved for this platform and scheme
  motion: typeof motion;
};

/**
 * The device, for tokens that depend on it: elevation, font weights and the navigation tint. Passed in rather than read
 * from React Native, so those modules run in unit tests.
 */
export type ThemePlatform = { os: 'ios' | 'android' | 'web'; androidApi?: number };
