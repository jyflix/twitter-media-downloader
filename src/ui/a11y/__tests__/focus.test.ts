/**
 * `focusOn()` (docs/DESIGN.md 12.2): sends the accessibility `focus` event, only while a screen reader runs (when
 * called and when a delayed move comes due), now, after a delay or in the next frame; focus returns to a sheet's
 * opener 300 ms after it closes.
 */

import type { HostInstance } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useA11y } from '@/theme/a11y';

import { focusOn, RETURN_FOCUS_DELAY_MS, rememberOpener, returnFocusToOpener } from '../focus';

const native = vi.hoisted(() => ({ sendAccessibilityEvent: vi.fn() }));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AccessibilityInfo: { sendAccessibilityEvent: native.sendAccessibilityEvent },
  AppState: { addEventListener: vi.fn() },
}));

const view = { id: 'primary' } as unknown as HostInstance;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => setTimeout(run, 16));
  vi.stubGlobal('cancelAnimationFrame', (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle));
  useA11y.setState({ screenReader: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  native.sendAccessibilityEvent.mockClear();
  useA11y.setState({ screenReader: false });
});

describe('focusOn', () => {
  it('moves focus at once to a view or a ref', () => {
    focusOn(view);
    focusOn({ current: view });
    expect(native.sendAccessibilityEvent).toHaveBeenCalledTimes(2);
    expect(native.sendAccessibilityEvent).toHaveBeenCalledWith(view, 'focus');
  });

  it('does nothing without a screen reader', () => {
    useA11y.setState({ screenReader: false });
    focusOn(view);
    focusOn(view, { delay: 600 });
    vi.advanceTimersByTime(1000);
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
  });

  it('does nothing for an empty ref', () => {
    focusOn({ current: null });
    focusOn(null);
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
  });

  it('waits for the delay: the Dock primary 600 ms after a share arrives', () => {
    focusOn(view, { delay: 600 });
    vi.advanceTimersByTime(599);
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(native.sendAccessibilityEvent).toHaveBeenCalledWith(view, 'focus');
  });

  it('waits for the next frame', () => {
    focusOn(view, { delay: 'frame' });
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
    vi.advanceTimersByTime(16);
    expect(native.sendAccessibilityEvent).toHaveBeenCalledTimes(1);
  });

  it('can be cancelled before it comes due', () => {
    const cancel = focusOn(view, { delay: 600 });
    const cancelFrame = focusOn(view, { delay: 'frame' });
    cancel();
    cancelFrame();
    vi.advanceTimersByTime(1000);
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
  });

  it('skips a delayed move when the screen reader stopped in the meantime', () => {
    focusOn(view, { delay: 600 });
    useA11y.setState({ screenReader: false });
    vi.advanceTimersByTime(600);
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
  });
});

describe('returning focus to an opener', () => {
  it('focuses the opener 300 ms after the sheet closes, once', () => {
    expect(RETURN_FOCUS_DELAY_MS).toBe(300);
    rememberOpener({ current: view });
    returnFocusToOpener();
    vi.advanceTimersByTime(299);
    expect(native.sendAccessibilityEvent).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(native.sendAccessibilityEvent).toHaveBeenCalledWith(view, 'focus');
    returnFocusToOpener();
    vi.advanceTimersByTime(RETURN_FOCUS_DELAY_MS);
    expect(native.sendAccessibilityEvent).toHaveBeenCalledTimes(1);
  });
});
