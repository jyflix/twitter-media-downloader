/**
 * The variant tables of Button (6.4), IconButton (6.5) and NoticeRow (6.3), and the notice priority.
 */
import { describe, expect, it } from 'vitest';

import { buildTheme, type PaletteName } from '@/theme';

import { resolveFill } from '../color';
import { buttonLook, iconButtonLook, NOTICE_LOOK, NOTICE_PRIORITY, type NoticeVariant, topNotice } from '../looks';

describe('buttonLook (6.4)', () => {
  it('primary: accent fill, pressed and label, the accent ripple', () => {
    expect(buttonLook('primary')).toMatchObject({
      background: 'accent.fill',
      pressedBackground: 'accent.pressed',
      label: 'accent.on',
      ripple: 'accent',
    });
  });

  it('secondary: bg.field on surfaces, bg.surface with e1 on the canvas, white at 0.18 on media', () => {
    expect(buttonLook('secondary')).toMatchObject({
      background: 'bg.field',
      pressedBackground: 'bg.pressed',
      label: 'text.primary',
      elevated: false,
    });
    expect(buttonLook('secondary', { on: 'canvas' })).toMatchObject({ background: 'bg.surface', elevated: true });
    expect(buttonLook('secondary', { on: 'media' })).toMatchObject({
      background: { color: 'fixed.player.text', alpha: 0.18 },
      label: 'fixed.player.text',
      ripple: 'media',
    });
  });

  it('secondary with Increase Contrast gets the 1 pt line.border outline; nothing else does', () => {
    expect(buttonLook('secondary', { highContrast: true }).outlined).toBe(true);
    expect(buttonLook('primary', { highContrast: true }).outlined).toBe(false);
    expect(buttonLook('secondary').outlined).toBe(false);
  });

  it('tertiary: no fill, 0.6 opacity while pressed, text.link for inline links', () => {
    const look = buttonLook('tertiary');
    expect(look.background).toBeUndefined();
    expect(look).toMatchObject({ pressedOpacity: 0.6, label: 'text.primary' });
    expect(buttonLook('tertiary', { link: true }).label).toBe('text.link');
  });

  it('destructive: the danger fill and its pressed and label colors', () => {
    expect(buttonLook('destructive')).toMatchObject({
      background: 'status.danger',
      pressedBackground: 'status.dangerPressed',
      label: 'status.onDanger',
      ripple: 'danger',
    });
  });

  it('disabled: bg.disabled and text.disabled, with no press effect', () => {
    for (const variant of ['primary', 'secondary', 'destructive'] as const) {
      const look = buttonLook(variant, { disabled: true });
      expect(look).toMatchObject({ background: 'bg.disabled', label: 'text.disabled', ripple: false });
      expect(look.pressedBackground).toBeUndefined();
    }
    expect(buttonLook('tertiary', { disabled: true })).toMatchObject({ label: 'text.disabled', ripple: false, pressedOpacity: undefined });
  });
});

describe('iconButtonLook (6.5)', () => {
  it('fills the 56 pt Dock buttons with bg.field', () => {
    expect(iconButtonLook('filled')).toMatchObject({ background: 'bg.field', pressedBackground: 'bg.pressed' });
  });

  it('shows a bg.pressed circle on a bare button only while pressed', () => {
    const look = iconButtonLook('bare');
    expect(look.background).toBeUndefined();
    expect(look.pressedBackground).toBe('bg.pressed');
  });

  it('dims the unfilled 36 pt dismiss, and draws player buttons in white on their material', () => {
    expect(iconButtonLook('compact')).toMatchObject({ pressedOpacity: 0.6 });
    expect(iconButtonLook('material')).toMatchObject({ icon: 'fixed.player.text', ripple: 'media' });
  });
});

describe('NOTICE_LOOK (6.3)', () => {
  it('uses the 6.3 containers and icon colors', () => {
    expect(NOTICE_LOOK.nudge).toMatchObject({ container: 'accent.soft', iconColor: 'text.primary', icon: 'clipboard-paste' });
    expect(NOTICE_LOOK.suggestion).toMatchObject({ container: 'bg.field', iconColor: 'text.secondary', icon: 'clipboard-paste' });
    expect(NOTICE_LOOK.dedupe).toMatchObject({ container: 'bg.field', iconColor: 'text.secondary', icon: 'circle-check' });
    expect(NOTICE_LOOK.success).toMatchObject({ container: 'status.successContainer', iconColor: 'status.success', icon: 'circle-check' });
    expect(NOTICE_LOOK.warning).toMatchObject({ container: 'status.warningContainer', iconColor: 'status.warning' });
    expect(NOTICE_LOOK.danger).toMatchObject({ container: 'status.dangerContainer', iconColor: 'status.danger' });
    expect(NOTICE_LOOK.info).toMatchObject({ container: 'status.infoContainer', iconColor: 'status.info', icon: 'info' });
  });

  it('announces success, warning and danger only', () => {
    const announced = (Object.keys(NOTICE_LOOK) as NoticeVariant[]).filter((variant) => NOTICE_LOOK[variant].announced);
    expect(announced.sort()).toEqual(['danger', 'success', 'warning']);
  });

  it('names colors every palette has', () => {
    for (const palette of ['light', 'dark', 'lightHC', 'darkHC'] as PaletteName[]) {
      const theme = buildTheme(palette, 390, { os: 'android', androidApi: 35 });
      for (const look of Object.values(NOTICE_LOOK)) {
        expect(() => resolveFill(theme, look.container)).not.toThrow();
        expect(() => resolveFill(theme, look.iconColor)).not.toThrow();
      }
    }
  });
});

describe('notice priority (6.3)', () => {
  it('is danger > warning > success > dedupe > info > suggestion > nudge', () => {
    expect(NOTICE_PRIORITY).toEqual(['danger', 'warning', 'success', 'dedupe', 'info', 'suggestion', 'nudge']);
  });

  it('shows the first notice that applies', () => {
    expect(topNotice([{ variant: 'nudge' }, { variant: 'danger' }, { variant: 'info' }])).toEqual({ variant: 'danger' });
    expect(
      topNotice([
        { variant: 'suggestion', id: 1 },
        { variant: 'nudge', id: 2 },
      ]),
    ).toEqual({ variant: 'suggestion', id: 1 });
    expect(topNotice([])).toBeNull();
  });
});
