/**
 * What only a phone shows of the Dock: that it takes its taps where the keyboard lifts it (docs/DESIGN.md 14.1), and that
 * nothing lies over iOS's Paste control (6.1).
 */
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { LIFT_REACH } from '../../dock/geometry';
import type { DockKeyboardViewProps } from '../dock-keyboard-view';

const native = vi.hoisted(() => ({ platform: { OS: '' }, views: [] as Record<string, unknown>[] }));
const value = { get: () => 0, set: () => undefined };
vi.mock('react-native', () => ({ Platform: native.platform }));
vi.mock('react-native-keyboard-controller', () => ({ useReanimatedKeyboardAnimation: () => ({ height: value, progress: value }) }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaFrame: () => ({ height: 852 }) }));
vi.mock('react-native-reanimated', () => ({
  default: {
    View: ({ children, ...props }: Record<string, unknown>) => {
      native.views.push(props);
      return children;
    },
  },
  useSharedValue: () => value,
  useDerivedValue: () => value,
  useAnimatedReaction: () => undefined,
  useAnimatedStyle: () => ({}),
}));

// Through vitest's require, typed as far as used: the app's TypeScript program has no types for them.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const { renderToStaticMarkup }: { renderToStaticMarkup(element: unknown): string } = nodeRequire('react-dom/server');
const { readFileSync }: { readFileSync(file: string, encoding: 'utf8'): string } = nodeRequire('node:fs');

/** What the outer view, which holds the Dock and stays in its place, is given for touches. */
async function holderOn(os: string) {
  native.platform.OS = os;
  native.views.length = 0;
  // How far it reaches is chosen as the file loads.
  vi.resetModules();
  const { DockKeyboardView } = await import('../dock-keyboard-view');
  renderToStaticMarkup(createElement(DockKeyboardView, { style: { marginBottom: 12 } } as DockKeyboardViewProps, 'the Dock'));
  const [{ pointerEvents, hitSlop, style }] = native.views;
  return { pointerEvents, hitSlop, style: Object.assign({}, ...(style as object[])) };
}

describe('the view that holds the Dock', () => {
  it('iOS: reaches up over the keyboard with its hit slop, and leaves what is not for the Dock to the canvas', async () => {
    const reach = { hitSlop: { top: LIFT_REACH }, style: { marginBottom: 12 } };
    expect(await holderOn('ios')).toEqual({ pointerEvents: 'box-none', ...reach });
  });

  it('Android: is that tall itself, since a text box gets its taps only from views that hold it', async () => {
    const reach = { style: { marginBottom: 12, paddingTop: LIFT_REACH, marginTop: -LIFT_REACH } };
    expect(await holderOn('android')).toEqual({ pointerEvents: 'box-none', ...reach });
  });

  it('web: stays as it is', async () => {
    expect(await holderOn('web')).toEqual({ pointerEvents: 'box-none', style: { marginBottom: 12 } });
  });
});

describe('the Paste control', () => {
  it('comes after the border, which would lie over it otherwise: iOS can refuse a tap then', () => {
    const source = readFileSync(nodeRequire.resolve('../save-dock.tsx'), 'utf8');
    const [border, paste] = ['<DockBorder ', '<PasteButton '].map((tag) => source.indexOf(tag));
    expect(border).toBeGreaterThan(0);
    expect(paste).toBeGreaterThan(border);
  });
});
