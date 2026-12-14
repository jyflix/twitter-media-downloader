/** The Theme as `useTheme()` returns it (docs/DESIGN.md 15.2), and the platform rules it resolves (3.5, 3.6, 11.11). */
import type { Theme as NavigationTheme } from 'expo-router';
import { describe, expect, it } from 'vitest';

import { palettes } from '../colors';
import {
  buildTheme,
  drawsBoxShadow,
  type FontFace,
  fontFace,
  motion,
  navigationColors,
  navigationTheme,
  paletteFor,
  themeFor,
  type,
} from '../index';
import type { Theme as AppTheme, ColorTokens, ThemePlatform, TypeRole } from '../types';

const IOS: ThemePlatform = { os: 'ios' };
const ANDROID_16: ThemePlatform = { os: 'android', androidApi: 36 };
const ANDROID_8: ThemePlatform = { os: 'android', androidApi: 27 };
const WEB: ThemePlatform = { os: 'web' };

/** Every token as `group.token` → value. */
function flatten(colors: ColorTokens): Record<string, string> {
  return Object.fromEntries(
    Object.entries(colors).flatMap(([group, tokens]) => Object.entries(tokens).map(([token, value]) => [`${group}.${token}`, value])),
  );
}

/** The tokens that differ between two palettes. */
function changed(from: ColorTokens, to: ColorTokens): Record<string, string> {
  const before = flatten(from);
  return Object.fromEntries(Object.entries(flatten(to)).filter(([token, value]) => before[token] !== value));
}

describe('Increase Contrast palettes (3.1.3)', () => {
  it('light HC changes exactly the listed light tokens, with the two 3.1.4 contrast fixes', () => {
    expect(changed(palettes.light, palettes.lightHC)).toEqual({
      'bg.field': '#E3E5E9',
      'line.separator': '#9AA0A9',
      'line.border': '#6B7079',
      // Not in the 3.1.3 table: the table's values miss 3:1 and 7:1 on the darker bg.field (see colors.ts).
      'line.strong': '#7E838C',
      'text.secondary': '#3A3E46',
      'text.tertiary': '#464A54',
      'text.link': '#1A43A8',
      'accent.text': '#3A5C00',
      'status.success': '#16572A',
      'status.warning': '#7A4500',
      'status.danger': '#971C19',
      'status.info': '#1A43A8',
      'verified.business': '#8A6200',
      'overlay.tileVeil': 'rgba(244,245,247,0.72)',
      'focus.ring': '#1A43A8',
    });
  });

  it('dark HC changes exactly the listed dark tokens, plus the Undo label (bg.field and verified.business keep their dark values)', () => {
    expect(changed(palettes.dark, palettes.darkHC)).toEqual({
      'line.separator': '#4A4F57',
      'line.border': '#7D838D',
      'text.secondary': '#C9CDD4',
      // 7:1 on the dark bg.field, which HC keeps (see colors.ts).
      'text.tertiary': '#B3B8C1',
      'text.link': '#A8C3FF',
      'accent.text': '#D4F55A',
      // Not in the 3.1.3 table: the dark value is 6.13:1 on bg.inverse, under the 7:1 of HC text (see colors.ts).
      'accent.onInverse': '#3A5C00',
      'status.success': '#86E39C',
      'status.warning': '#FFC873',
      'status.danger': '#FF9389',
      'status.info': '#A8C3FF',
      'overlay.tileVeil': 'rgba(10,11,13,0.72)',
      'focus.ring': '#D4F55A',
    });
  });

  it('the merge leaves the base palettes untouched', () => {
    expect(palettes.light.text.secondary).toBe('#4D525C');
    expect(palettes.dark.focus.ring).toBe('#C8F031');
  });

  it('is chosen while Increase Contrast or High contrast text is on', () => {
    expect(paletteFor('light', false)).toBe('light');
    expect(paletteFor('dark', false)).toBe('dark');
    expect(paletteFor('light', true)).toBe('lightHC');
    expect(paletteFor('dark', true)).toBe('darkHC');
  });
});

describe('buildTheme', () => {
  it('resolves the scheme from the palette', () => {
    expect(buildTheme('darkHC', 390, IOS)).toMatchObject({ scheme: 'dark', palette: 'darkHC', colors: palettes.darkHC });
    expect(buildTheme('lightHC', 390, IOS)).toMatchObject({ scheme: 'light', palette: 'lightHC', colors: palettes.lightHC });
  });

  it('uses 16 pt margins under 400 pt wide and 20 from 400 (3.3)', () => {
    expect(buildTheme('light', 399, IOS).layout).toEqual({ margin: 16, dockInset: 12, cardGap: 12, sectionGap: 24, maxContent: 560 });
    expect(buildTheme('light', 400, IOS).layout.margin).toBe(20);
  });

  it('carries the static scales', () => {
    const theme = buildTheme('light', 390, IOS);
    expect(theme.space[12]).toBe(12);
    expect(theme.radius.dock - theme.space[16]).toBe(theme.radius.xl); // the input is concentric inside the Dock (3.4)
    expect(theme.radius.card - theme.space[12]).toBe(theme.radius.md); // media inside a card
    expect(theme.motion).toBe(motion);
    expect(theme.type).toBe(type);
    expect(theme.fixed.player.text).toBe('#FFFFFF');
  });

  it('is built once per palette, margin and platform', () => {
    const theme = themeFor('dark', 390, IOS);
    expect(themeFor('dark', 395, IOS)).toBe(theme); // same margin
    expect(themeFor('dark', 430, IOS)).not.toBe(theme);
    expect(themeFor('darkHC', 390, IOS)).not.toBe(theme);
    expect(themeFor('dark', 390, ANDROID_16)).not.toBe(theme);
  });
});

describe('elevation (3.5)', () => {
  it('casts box shadows in light on iOS, the web and Android 9+', () => {
    for (const platform of [IOS, WEB, ANDROID_16]) {
      expect(buildTheme('light', 390, platform).elevation).toEqual({
        e0: {},
        e1: { boxShadow: '0px 1px 2px rgba(16,18,24,0.06), 0px 1px 1px rgba(16,18,24,0.04)' },
        e2: { boxShadow: '0px 4px 12px rgba(16,18,24,0.10)' },
        e3: { boxShadow: '0px 10px 30px rgba(16,18,24,0.14), 0px 2px 6px rgba(16,18,24,0.06)' },
      });
    }
  });

  it('knows where boxShadow draws', () => {
    for (const platform of [IOS, WEB, ANDROID_16, { os: 'android', androidApi: 28 } as const, { os: 'android' } as const]) {
      expect(drawsBoxShadow(platform)).toBe(true);
    }
    expect(drawsBoxShadow(ANDROID_8)).toBe(false);
  });

  it('uses the platform elevation on Android 7–8', () => {
    expect(buildTheme('light', 390, ANDROID_8).elevation).toEqual({
      e0: {},
      e1: { elevation: 1 },
      e2: { elevation: 3 },
      e3: { elevation: 6 },
    });
  });

  it('never shadows in dark: the surface step plus a 1 pt highlight edge', () => {
    for (const platform of [IOS, ANDROID_16, ANDROID_8]) {
      const edge = { borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' };
      expect(buildTheme('dark', 390, platform).elevation).toEqual({
        e0: {},
        e1: { backgroundColor: '#141619', ...edge },
        e2: { backgroundColor: '#1C1F23', ...edge },
        e3: { backgroundColor: '#1C1F23', ...edge },
      });
    }
  });
});

describe('font weights (11.11)', () => {
  // A face as [weight] or [weight, family]. (The forbidden-token scan of 14.7 allows the family style key only in
  // type.ts and text.tsx, so these tests never spell it.)
  const parts = (face: FontFace) => Object.values(face);
  const weights = (platform: ThemePlatform, boldText = false) =>
    [400, 500, 600, 700, 800].map((weight) => parts(fontFace({ weight: weight as 400 | 500 | 600 | 700 | 800 }, platform, boldText)));

  it('iOS keeps the token weight, and Bold Text raises each one step', () => {
    expect(weights(IOS)).toEqual([['400'], ['500'], ['600'], ['700'], ['800']]);
    expect(weights(IOS, true)).toEqual([['500'], ['600'], ['700'], ['800'], ['900']]);
  });

  it('Android 9+ maps 600 to 500 and 800 to 700, and leaves Bold Text to the system', () => {
    expect(weights(ANDROID_16)).toEqual([['400'], ['500'], ['500'], ['700'], ['700']]);
    expect(weights(ANDROID_16, true)).toEqual(weights(ANDROID_16));
  });

  it('Android 7–8 get regular, the system medium family, or bold', () => {
    const medium = ['normal', 'sans-serif-medium'];
    expect(weights(ANDROID_8)).toEqual([['normal'], medium, medium, ['bold'], ['bold']]);
  });

  it('the web keeps the token weight', () => {
    expect(weights(WEB)).toEqual([['400'], ['500'], ['600'], ['700'], ['800']]);
  });

  it('mono is Menlo on iOS and monospace elsewhere; nothing else names a family on iOS and Android 9+', () => {
    expect(parts(fontFace(type.mono, IOS))).toEqual(['400', 'Menlo']);
    expect(parts(fontFace(type.mono, ANDROID_16))).toEqual(['400', 'monospace']);
    expect(parts(fontFace(type.mono, ANDROID_8))).toEqual(['normal', 'monospace']);
    expect(parts(fontFace(type.mono, WEB))).toEqual(['400', 'monospace']);
    for (const role of Object.keys(type) as TypeRole[]) {
      if (role === 'mono') continue;
      expect(parts(fontFace(type[role], IOS))).toHaveLength(1);
      expect(parts(fontFace(type[role], ANDROID_16))).toHaveLength(1);
    }
  });
});

describe('type scale (3.2)', () => {
  it('caps every role at 2.0 except body copy (uncapped) and the media badges (1.4)', () => {
    const caps = Object.fromEntries(Object.entries(type).map(([role, token]) => [role, token.maxScale]));
    expect(caps).toEqual({
      display: 2,
      title1: 2,
      title2: 2,
      title3: 2,
      headline: 2,
      body: null,
      name: 2,
      postText: null,
      callout: 2,
      subhead: 2,
      footnote: 2,
      caption: 2,
      micro: 1.4,
      'numeric.l': 2,
      'numeric.m': 2,
      'numeric.s': 1.4,
      mono: 2,
    });
  });

  it('sets tabular figures on every numeric role', () => {
    expect(Object.keys(type).filter((role) => 'tabular' in type[role as TypeRole])).toEqual(['numeric.l', 'numeric.m', 'numeric.s']);
  });
});

describe('springs (4.2)', () => {
  const ratio = ({ stiffness, damping, mass }: { stiffness: number; damping: number; mass: number }) =>
    damping / (2 * Math.sqrt(stiffness * mass));

  it('have the damping ratios of the table', () => {
    const ratios = Object.fromEntries(Object.entries(motion.spring).map(([name, spring]) => [name, ratio(spring).toFixed(2)]));
    expect(ratios).toEqual({ press: '0.72', snappy: '0.90', smooth: '0.97', pop: '0.68', gentle: '0.97' });
  });

  it('are damped at 0.68 or more, so nothing wobbles (1.3)', () => {
    for (const spring of Object.values(motion.spring)) expect(ratio(spring)).toBeGreaterThanOrEqual(0.68);
  });

  it('reflow with spring.smooth (stiffness 380, damping 38, mass 1)', () => {
    expect(motion.spring.smooth).toEqual({ stiffness: 380, damping: 38, mass: 1 });
  });
});

describe('navigation colors (3.1.6)', () => {
  it('iOS tints ink in light and volt in dark', () => {
    expect(navigationColors('light', IOS).tint).toBe('#0B0C0F');
    expect(navigationColors('dark', IOS).tint).toBe('#C8F031');
  });

  it('Android has the 3.1.6 values in both schemes', () => {
    expect(navigationColors('light', ANDROID_16)).toEqual({ tint: '#0B0C0F', ripple: 'rgba(11,12,15,0.10)', badge: '#4A7300' });
    expect(navigationColors('dark', ANDROID_16)).toEqual({ tint: '#F3F4F6', ripple: 'rgba(255,255,255,0.10)', badge: '#C8F031' });
  });

  it("aren't changed by Increase Contrast", () => {
    expect(buildTheme('lightHC', 390, ANDROID_16).nav).toEqual(buildTheme('light', 390, ANDROID_16).nav);
    expect(buildTheme('darkHC', 390, IOS).nav).toEqual(buildTheme('dark', 390, IOS).nav);
  });
});

describe('navigationTheme (2.2)', () => {
  // expo-router's DefaultTheme or DarkTheme; only its fonts carry over.
  const fonts = {} as NavigationTheme['fonts'];
  const base: NavigationTheme = {
    dark: false,
    colors: { primary: 'blue', background: 'white', card: 'white', text: 'black', border: 'gray', notification: 'red' },
    fonts,
  };
  const check = (theme: AppTheme, dark: boolean) => {
    const result = navigationTheme(theme, base);
    expect(result).toEqual({
      dark,
      colors: {
        primary: theme.nav.tint,
        background: theme.colors.bg.canvas,
        card: theme.colors.bg.surface,
        text: theme.colors.text.primary,
        border: theme.colors.line.separator,
        notification: theme.nav.badge,
      },
      fonts,
    });
    expect(result.fonts).toBe(fonts);
  };

  it('puts the canvas behind screens and the surface on cards, keeping the base fonts', () => {
    check(buildTheme('light', 390, IOS), false);
    check(buildTheme('darkHC', 390, ANDROID_16), true);
  });
});
