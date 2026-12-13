/**
 * The tab re-tap bus (docs/DESIGN.md 2.3, 11.2): listeners per tab, and the trigger listeners that forward only
 * re-taps.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createTabRetapBus, emitTabRetap, onTabRetap, retapListeners, type Tab } from '../tab-retap';

describe('createTabRetapBus', () => {
  it("runs only the re-tapped tab's listeners, oldest first", () => {
    const bus = createTabRetapBus();
    const calls: string[] = [];
    bus.subscribe('library', () => calls.push('library 1'));
    bus.subscribe('settings', () => calls.push('settings'));
    bus.subscribe('library', () => calls.push('library 2'));

    bus.emit('library');
    expect(calls).toEqual(['library 1', 'library 2']);

    bus.emit('save');
    expect(calls).toEqual(['library 1', 'library 2']);
  });

  it('stops calling a listener once it unsubscribes, and a second unsubscribe does nothing', () => {
    const bus = createTabRetapBus();
    const listener = vi.fn();
    const unsubscribe = bus.subscribe('settings', listener);

    bus.emit('settings');
    unsubscribe();
    unsubscribe();
    bus.emit('settings');

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps each subscription of the same function apart', () => {
    const bus = createTabRetapBus();
    const listener = vi.fn();
    const first = bus.subscribe('library', listener);
    bus.subscribe('library', listener);

    bus.emit('library');
    expect(listener).toHaveBeenCalledTimes(2);

    first();
    bus.emit('library');
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('lets a listener subscribe or unsubscribe during a re-tap without changing that re-tap', () => {
    const bus = createTabRetapBus();
    const calls: string[] = [];
    let unsubscribeSecond = () => {};
    bus.subscribe('library', () => {
      calls.push('first');
      unsubscribeSecond();
      bus.subscribe('library', () => calls.push('added'));
    });
    unsubscribeSecond = bus.subscribe('library', () => calls.push('second'));

    bus.emit('library');
    expect(calls).toEqual(['first', 'second']);

    calls.length = 0;
    bus.emit('library');
    expect(calls).toEqual(['first', 'added']);
  });
});

describe('retapListeners', () => {
  const stops: (() => void)[] = [];
  const listen = (tab: Tab, listener: () => void) => stops.push(onTabRetap(tab, listener));

  afterEach(() => {
    for (const stop of stops.splice(0)) stop();
  });

  const tabPress = (tab: Tab, focused: boolean, first?: () => void) =>
    retapListeners(tab, first)({ navigation: { isFocused: () => focused } }).tabPress();

  it('emits a tap on the selected tab: a re-tap', () => {
    const listener = vi.fn();
    listen('library', listener);

    tabPress('library', true);

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('never emits a tap that switches tabs', () => {
    const listener = vi.fn();
    const first = vi.fn();
    listen('save', listener);

    tabPress('save', false, first);

    expect(listener).not.toHaveBeenCalled();
    expect(first).not.toHaveBeenCalled();
  });

  it("runs the layout's own step before the screens' listeners", () => {
    const calls: string[] = [];
    listen('save', () => calls.push('screen'));

    tabPress('save', true, () => calls.push('dismiss keyboard'));

    expect(calls).toEqual(['dismiss keyboard', 'screen']);
  });

  it('reaches only the listeners of its own tab', () => {
    const library = vi.fn();
    const settings = vi.fn();
    listen('library', library);
    listen('settings', settings);

    tabPress('settings', true);
    emitTabRetap('library');

    expect(settings).toHaveBeenCalledTimes(1);
    expect(library).toHaveBeenCalledTimes(1);
  });
});
