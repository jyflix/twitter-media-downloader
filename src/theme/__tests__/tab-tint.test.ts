/**
 * The selected-tab tint (docs/DESIGN.md 3.1.6): the resolved color off iOS, one dynamic color on iOS.
 */
import { describe, expect, it, vi } from 'vitest';

// React Native's DynamicColorIOS returns the tuple under `dynamic`; the fake keeps that shape.
vi.mock('react-native', () => ({ DynamicColorIOS: (tuple: object) => ({ dynamic: tuple }) }));

describe('tabTint', () => {
  it('passes the resolved tint through off iOS, where the tabs layout re-renders with the scheme', async () => {
    const { tabTint } = await import('../tab-tint');
    expect(tabTint('#0B0C0F')).toBe('#0B0C0F');
    expect(tabTint('#F3F4F6')).toBe('#F3F4F6');
  });

  it('gives iOS one dynamic color, ink in light and volt in dark, whichever scheme resolved', async () => {
    const { tabTint } = await import('../tab-tint.ios');
    const dynamic = { dynamic: { light: '#0B0C0F', dark: '#C8F031' } };
    expect(tabTint('#0B0C0F')).toEqual(dynamic);
    expect(tabTint('#C8F031')).toEqual(dynamic);
  });
});
