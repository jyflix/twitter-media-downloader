/**
 * The material rule and the glass gate (docs/DESIGN.md 3.6): glass only where Liquid Glass and its API exist and
 * neither Reduce Transparency nor Increase Contrast is on; blur on older iOS and the web preview of iOS; solid on
 * Android; solid with an outline for Reduce Transparency and Increase Contrast.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { materialFor } from '../material';

const glass = vi.hoisted(() => ({ liquid: vi.fn(() => true), api: vi.fn(() => true) }));

vi.mock('expo-glass-effect', () => ({ isLiquidGlassAvailable: glass.liquid, isGlassEffectAPIAvailable: glass.api }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, AccessibilityInfo: {}, AppState: { addEventListener: vi.fn() } }));

const ios = { side: 'ios', glassAvailable: true, reduceTransparency: false, highContrast: false } as const;

describe('materialFor', () => {
  it('uses Liquid Glass on iOS when the gate passes', () => {
    expect(materialFor(ios)).toEqual({ kind: 'glass', outline: false });
  });

  it('falls back to blur where glass is unavailable', () => {
    expect(materialFor({ ...ios, glassAvailable: false })).toEqual({ kind: 'blur', outline: false });
  });

  it('is solid with an outline under Reduce Transparency or Increase Contrast, glass or not', () => {
    expect(materialFor({ ...ios, reduceTransparency: true })).toEqual({ kind: 'solid', outline: true });
    expect(materialFor({ ...ios, highContrast: true })).toEqual({ kind: 'solid', outline: true });
    expect(materialFor({ ...ios, glassAvailable: false, reduceTransparency: true })).toEqual({ kind: 'solid', outline: true });
  });

  it('never blurs on Android', () => {
    expect(materialFor({ ...ios, side: 'android' })).toEqual({ kind: 'solid', outline: false });
    expect(materialFor({ ...ios, side: 'android', glassAvailable: false })).toEqual({ kind: 'solid', outline: false });
    expect(materialFor({ ...ios, side: 'android', highContrast: true })).toEqual({ kind: 'solid', outline: true });
  });
});

describe('isGlassAvailable', () => {
  beforeEach(() => {
    vi.resetModules();
    glass.liquid.mockReset().mockReturnValue(true);
    glass.api.mockReset().mockReturnValue(true);
  });

  it('needs both Liquid Glass and its API, and asks once', async () => {
    const { isGlassAvailable } = await import('../useMaterial');
    expect(isGlassAvailable()).toBe(true);
    expect(isGlassAvailable()).toBe(true);
    expect(glass.liquid).toHaveBeenCalledTimes(1);
  });

  it('is false without the API (some iOS 26 betas)', async () => {
    glass.api.mockReturnValue(false);
    const { isGlassAvailable } = await import('../useMaterial');
    expect(isGlassAvailable()).toBe(false);
  });

  it('is false when the native module throws', async () => {
    glass.liquid.mockImplementation(() => {
      throw new Error('ExpoGlassEffect is not available');
    });
    const { isGlassAvailable } = await import('../useMaterial');
    expect(isGlassAvailable()).toBe(false);
  });
});
