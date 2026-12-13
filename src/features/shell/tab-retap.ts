/**
 * The tab re-tap bus (docs/DESIGN.md 2.3, 11.2). Tapping the tab that is already selected:
 * - Save dismisses the keyboard and nothing else, so work in progress never moves;
 * - Library and Settings run the native effects (scroll to top, pop to root), plus what their screens add here.
 *
 * Screens inside the Library and Settings stacks can't reach the tab navigator's events, so the tabs layout forwards
 * every re-tap (`retapListeners`) and a screen reacts with `useTabRetap(tab, run)`.
 */
import { useEffect, useEffectEvent } from 'react';

export type Tab = 'save' | 'library' | 'settings';

export type TabRetapBus = {
  /** Runs every listener of `tab`, oldest first. */
  emit(tab: Tab): void;
  /** Adds a listener; returns the function that removes it. */
  subscribe(tab: Tab, listener: () => void): () => void;
};

export function createTabRetapBus(): TabRetapBus {
  const listeners: Record<Tab, Set<() => void>> = { save: new Set(), library: new Set(), settings: new Set() };
  return {
    emit(tab) {
      // A copy: a listener that subscribes or unsubscribes while this runs doesn't change this re-tap.
      for (const listener of [...listeners[tab]]) listener();
    },
    subscribe(tab, listener) {
      // Each subscription gets its own entry, so the same function subscribed twice is removed one at a time.
      const entry = () => listener();
      listeners[tab].add(entry);
      return () => {
        listeners[tab].delete(entry);
      };
    },
  };
}

const bus = createTabRetapBus();

/** Tells the screens of `tab` that it was re-tapped. */
export function emitTabRetap(tab: Tab): void {
  bus.emit(tab);
}

/** Listens to re-taps of `tab` outside React; returns the function that stops listening. Components use `useTabRetap`. */
export function onTabRetap(tab: Tab, listener: () => void): () => void {
  return bus.subscribe(tab, listener);
}

/** Runs `run` on each re-tap of `tab` while the calling component is mounted. `run` may change between renders. */
export function useTabRetap(tab: Tab, run: () => void): void {
  const onRetap = useEffectEvent(run);
  useEffect(() => bus.subscribe(tab, () => onRetap()), [tab]);
}

/** The navigation object a trigger's `listeners` receive, as far as a re-tap needs it. */
type TabNavigation = { isFocused(): boolean };

/**
 * The `listeners` of a tab trigger in the tabs layout. `tabPress` fires on every tap, before the tab switches, so
 * `navigation.isFocused()` is true only for a re-tap and a switch to another tab never emits. `first` runs before
 * the screens' listeners: the Save tab's `Keyboard.dismiss()`.
 */
export function retapListeners(tab: Tab, first?: () => void) {
  return ({ navigation }: { navigation: TabNavigation }) => ({
    tabPress: () => {
      if (!navigation.isFocused()) return;
      first?.();
      emitTabRetap(tab);
    },
  });
}
