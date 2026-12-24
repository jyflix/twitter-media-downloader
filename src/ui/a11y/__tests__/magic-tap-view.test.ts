/**
 * `MagicTapView` (docs/DESIGN.md 6.1): what the native view gets on iOS, and whether React Native still needs that.
 */
import { describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ platform: { OS: '' }, views: new Map<string, () => unknown>() }));
vi.mock('react-native', () => ({
  Platform: native.platform,
  View: 'View',
  NativeComponentRegistry: {
    get: (name: string, config: () => unknown) => {
      native.views.set(name, config);
      return name;
    },
  },
}));

const onMagicTap = () => undefined;
async function viewOn(os: string) {
  native.platform.OS = os;
  native.views.clear();
  // Which view it is, is chosen as the file loads.
  vi.resetModules();
  const { MagicTapView } = await import('../magic-tap-view');
  return MagicTapView({ onMagicTap });
}

describe('MagicTapView', () => {
  it("iOS: is React Native's own view, with the prop that a View would drop on its list", async () => {
    const { type, props } = await viewOn('ios');
    // Collapsable, iOS would make no view of it that VoiceOver could ask.
    expect(props).toEqual({ onMagicTap, onAccessibilityMagicTap: true, collapsable: false });
    expect(native.views.get(String(type))?.()).toEqual({ uiViewClassName: 'RCTView', validAttributes: { onAccessibilityMagicTap: true } });
  });

  it.each(['android', 'web'])('is a plain View on %s', async (os) => {
    expect(await viewOn(os)).toMatchObject({ type: 'View', props: { onMagicTap } });
    expect(native.views.size).toBe(0);
  });
});

describe('React Native', () => {
  const nodeRequire = require as NodeRequire & { resolve(id: string): string };
  const { readFileSync }: { readFileSync(file: string, encoding: 'utf8'): string } = nodeRequire('node:fs');
  const source = (file: string) => readFileSync(nodeRequire.resolve('react-native/package.json').replace('package.json', file), 'utf8');

  // When this fails after an update, see whether a plain View's `onMagicTap` runs by now: then MagicTapView can go.
  it("still calls Magic Tap one name in JavaScript and another in the native view, so that a View's never runs", () => {
    const script = source('Libraries/NativeComponent/BaseViewConfig.ios.js');
    const view = source('ReactCommon/react/renderer/components/view/AccessibilityProps.cpp');
    expect(script).toContain('onMagicTap: true');
    expect(script).not.toContain('onAccessibilityMagicTap');
    expect(view).toContain('"onAccessibilityMagicTap"');
    expect(view).not.toContain('"onMagicTap"');
  });
});
