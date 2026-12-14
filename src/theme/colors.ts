/**
 * Color tokens (docs/DESIGN.md 3.1): the light and dark palettes, their Increase Contrast sets, and the fixed tokens
 * for content on top of media. Components never import these objects; they read `useTheme().colors` and
 * `useTheme().fixed`, so the scheme and contrast switch live.
 */
import type { ColorTokens, ContrastOverrides, FixedTokens, PaletteName, Scheme } from './types';

const light: ColorTokens = {
  bg: {
    canvas: '#F4F5F7',
    surface: '#FFFFFF',
    elevated: '#FFFFFF',
    field: '#F1F2F4',
    pressed: '#E9EBEE',
    inverse: '#1C1F24',
    disabled: '#EDEEF1',
  },
  line: { separator: '#E2E4E9', border: '#D5D8DE', strong: '#848A93', highlight: 'rgba(255,255,255,0)' },
  text: {
    primary: '#0B0C0F',
    secondary: '#4D525C',
    tertiary: '#646973',
    disabled: '#767B84',
    link: '#2255D6',
    onInverse: '#FFFFFF',
    onInverseSecondary: '#B7BCC5',
  },
  accent: {
    fill: '#0B0C0F',
    pressed: '#2A2D34',
    on: '#FFFFFF',
    soft: '#EEF9C8',
    text: '#4A7300',
    spark: '#C8F031',
    onInverse: '#C8F031',
  },
  progress: { track: '#E7E8EB', labelOnFill: '#FFFFFF', frozen: '#6B7079' },
  status: {
    success: '#237A3B',
    successContainer: '#E6F6E9',
    warning: '#A15C00',
    warningContainer: '#FFF3E0',
    danger: '#C9302C',
    dangerPressed: '#A82420',
    onDanger: '#FFFFFF',
    dangerContainer: '#FDECEA',
    info: '#2255D6',
    infoContainer: '#E8EFFF',
  },
  verified: { blue: '#2255D6', business: '#A87700', government: '#6B7079', check: '#FFFFFF' },
  overlay: { scrim: 'rgba(11,12,15,0.40)', tileVeil: 'rgba(244,245,247,0.60)' },
  skeleton: { base: '#E8EAEE', highlight: '#F6F7F9' },
  focus: { ring: '#2255D6' },
};

/**
 * Dark `bg.field` stands a clear step above every surface a field-colored control sits on (3.1.2): at least 5 L*
 * above `bg.elevated` (the solid Dock, sheets) and `bg.surface` (cards), as the light field stands 4.5 L* below
 * white. `bg.disabled` and `bg.pressed` keep their light-theme order above it, and `line.strong` keeps 3:1 on it.
 */
const dark: ColorTokens = {
  bg: {
    canvas: '#0A0B0D',
    surface: '#141619',
    elevated: '#1C1F23',
    field: '#282C31',
    pressed: '#33373D',
    inverse: '#F3F4F6',
    disabled: '#2C3035',
  },
  line: { separator: '#262A2F', border: '#33373E', strong: '#747A84', highlight: 'rgba(255,255,255,0.06)' },
  text: {
    primary: '#F3F4F6',
    secondary: '#A8ADB6',
    tertiary: '#8F959F',
    disabled: '#7D828B',
    link: '#8AB0FF',
    onInverse: '#0B0C0F',
    onInverseSecondary: '#4D525C',
  },
  accent: {
    fill: '#C8F031',
    pressed: '#B2DB1E',
    on: '#0B0C0F',
    soft: '#2E3517',
    text: '#C8F031',
    spark: '#F2FFC2',
    onInverse: '#3F6600',
  },
  progress: { track: '#31391D', labelOnFill: '#0B0C0F', frozen: '#8FA33A' },
  status: {
    success: '#5FD37A',
    successContainer: '#13301C',
    warning: '#FFB547',
    warningContainer: '#3A2A10',
    danger: '#FF6A5F',
    dangerPressed: '#E5554B',
    onDanger: '#0B0C0F',
    dangerContainer: '#3A1715',
    info: '#7FA6FF',
    infoContainer: '#172440',
  },
  verified: { blue: '#7FA6FF', business: '#E8B53A', government: '#A8ADB6', check: '#0B0C0F' },
  overlay: { scrim: 'rgba(0,0,0,0.60)', tileVeil: 'rgba(10,11,13,0.60)' },
  skeleton: { base: '#1A1D21', highlight: '#252A30' },
  focus: { ring: '#C8F031' },
};

/**
 * 3.1.3, light column. Tokens not listed keep their normal values.
 *
 * Two values differ from the 3.1.3 table, which misses its own bars (3.1.4: HC text at least 7:1, `line.strong` at
 * least 3:1) once `bg.field` darkens to #E3E5E9: `text.tertiary` #4D525C gives 6.22:1 on it, so it is #464A54
 * (7.03:1); `line.strong` keeps #848A93 at 2.76:1, so it is #7E838C (3.02:1). Both are the smallest passing change.
 */
const lightHCOverrides: ContrastOverrides = {
  bg: { field: '#E3E5E9' },
  line: { separator: '#9AA0A9', border: '#6B7079', strong: '#7E838C' },
  text: { secondary: '#3A3E46', tertiary: '#464A54', link: '#1A43A8' },
  accent: { text: '#3A5C00' },
  status: { success: '#16572A', warning: '#7A4500', danger: '#971C19', info: '#1A43A8' },
  verified: { business: '#8A6200' },
  overlay: { tileVeil: 'rgba(244,245,247,0.72)' },
  focus: { ring: '#1A43A8' },
};

/**
 * 3.1.3, dark column. `bg.field` keeps its dark value, so `text.tertiary` is #B3B8C1, the smallest lift of #A8ADB6
 * that reaches 7:1 on it (7.05:1). `accent.onInverse` (the Undo label on the light `bg.inverse`) would keep #3F6600 at
 * 6.13:1, under the 7:1 of 3.1.4, so it takes light HC's `accent.text` green #3A5C00 (7.04:1).
 */
const darkHCOverrides: ContrastOverrides = {
  line: { separator: '#4A4F57', border: '#7D838D' },
  text: { secondary: '#C9CDD4', tertiary: '#B3B8C1', link: '#A8C3FF' },
  accent: { text: '#D4F55A', onInverse: '#3A5C00' },
  status: { success: '#86E39C', warning: '#FFC873', danger: '#FF9389', info: '#A8C3FF' },
  verified: { business: '#E8B53A' },
  overlay: { tileVeil: 'rgba(10,11,13,0.72)' },
  focus: { ring: '#D4F55A' },
};

/** Deep merge of the two-level token tree: a group's tokens that aren't overridden keep the base value. */
function merge(base: ColorTokens, overrides: ContrastOverrides): ColorTokens {
  const groups = overrides as Partial<Record<string, Partial<Record<string, string>>>>;
  const merged: Record<string, Record<string, string>> = {};
  for (const [group, tokens] of Object.entries(base)) merged[group] = { ...tokens, ...groups[group] };
  return merged as ColorTokens;
}

export const palettes: Record<PaletteName, ColorTokens> = {
  light,
  dark,
  lightHC: merge(light, lightHCOverrides),
  darkHC: merge(dark, darkHCOverrides),
};

/** The palette for a scheme: its Increase Contrast set while iOS Increase Contrast or Android High contrast text is on (3.1.3). */
export function paletteFor(scheme: Scheme, highContrast: boolean): PaletteName {
  if (!highContrast) return scheme;
  return scheme === 'dark' ? 'darkHC' : 'lightHC';
}

/** 3.1.1 and the fixed tokens of 3.1.2: the same in both schemes and both contrasts. */
export const FIXED: FixedTokens = {
  brand: { ink: '#0B0C0F', volt: '#C8F031', graphite: '#1B1E24', tileStroke: 'rgba(255,255,255,0.12)' },
  media: {
    badge: 'rgba(11,12,15,0.62)',
    // Over the bottom 40% of a media item.
    gradient: { colors: ['transparent', 'rgba(0,0,0,0.45)'], locations: [0.6, 1] },
    transfer: 'rgba(0,0,0,0.35)',
    selectedRing: { color: '#FFFFFF', width: 2, outerColor: 'rgba(0,0,0,0.35)', outerWidth: 1 },
  },
  player: {
    bg: '#000000',
    // Flat behind each chrome bar, then fading to 0 over 72 pt away from the edge.
    scrim: 'rgba(0,0,0,0.70)',
    // The disc behind player buttons where glass is unavailable.
    button: 'rgba(28,31,36,0.56)',
    track: 'rgba(255,255,255,0.24)',
    buffered: 'rgba(255,255,255,0.40)',
    played: '#C8F031',
    text: '#FFFFFF',
    textSecondary: 'rgba(255,255,255,0.72)',
  },
};
