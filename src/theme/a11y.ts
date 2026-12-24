/**
 * `useA11y` (docs/DESIGN.md 12.4): the system's accessibility settings, kept current while the app runs. `initA11y()`
 * fills it at startup.
 *
 * Decide whether to animate by `motionReduced`, never by Reanimated's `useReducedMotion()`, which is read once and
 * doesn't update.
 */
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import { create } from 'zustand';

export type A11yState = {
  /** VoiceOver or TalkBack. */
  screenReader: boolean;
  /** iOS Reduce Motion; Android Remove animations. */
  reduceMotion: boolean;
  /** iOS Prefer Cross-Fade Transitions. Always false on Android. */
  crossFade: boolean;
  /** iOS Bold Text. False on Android, which applies its own Bold text to all text. */
  boldText: boolean;
  /** iOS Reduce Transparency. False on Android. */
  reduceTransparency: boolean;
  /** iOS Increase Contrast; Android High contrast text. Switches the theme to its high-contrast palette. */
  highContrast: boolean;
  /** `reduceMotion || crossFade`: animate less. */
  motionReduced: boolean;
};

type Setting = Exclude<keyof A11yState, 'motionReduced'>;

type ChangeEvent =
  | 'screenReaderChanged'
  | 'reduceMotionChanged'
  | 'boldTextChanged'
  | 'reduceTransparencyChanged'
  | 'darkerSystemColorsChanged'
  | 'highTextContrastChanged';

/** How a setting is read on this platform, and the event that reports its changes, where one exists. */
type Source = { read: () => Promise<boolean>; event?: ChangeEvent };

export const useA11y = create<A11yState>()(() => ({
  screenReader: false,
  reduceMotion: false,
  crossFade: false,
  boldText: false,
  reduceTransparency: false,
  highContrast: false,
  motionReduced: false,
}));

/** Where each setting comes from on this platform. A setting without a source stays false. */
function sourcesFor(os: string): Partial<Record<Setting, Source>> {
  const info = AccessibilityInfo;
  const reduceMotion: Source = { read: () => info.isReduceMotionEnabled(), event: 'reduceMotionChanged' };
  if (os !== 'ios' && os !== 'android') {
    // react-native-web implements Reduce Motion (prefers-reduced-motion) and nothing else. Its screen reader query
    // answers true without detecting anything, so the web preview runs as if no screen reader were on.
    return { reduceMotion };
  }
  const shared: Partial<Record<Setting, Source>> = {
    screenReader: { read: () => info.isScreenReaderEnabled(), event: 'screenReaderChanged' },
    reduceMotion,
  };
  if (os === 'android') {
    return { ...shared, highContrast: { read: () => info.isHighTextContrastEnabled(), event: 'highTextContrastChanged' } };
  }
  return {
    ...shared,
    highContrast: { read: () => info.isDarkerSystemColorsEnabled(), event: 'darkerSystemColorsChanged' },
    // No change event exists for this one: it is read again whenever the app becomes active.
    crossFade: { read: () => info.prefersCrossFadeTransitions() },
    boldText: { read: () => info.isBoldTextEnabled(), event: 'boldTextChanged' },
    reduceTransparency: { read: () => info.isReduceTransparencyEnabled(), event: 'reduceTransparencyChanged' },
  };
}

function apply(setting: Setting, value: boolean): void {
  useA11y.setState((state) => {
    if (state[setting] === value) return state;
    const next = { ...state, [setting]: value };
    return { ...next, motionReduced: next.reduceMotion || next.crossFade };
  });
}

let started = false;

/**
 * Reads every setting, then keeps the store current: on each change event, and by reading everything again whenever the
 * app becomes active, because Prefer Cross-Fade Transitions has no event and others can be missed in the background.
 * ./theme-root.tsx calls it as it loads, before the first render. Later calls do nothing.
 */
export function initA11y(): void {
  if (started) return;
  started = true;
  const sources = Object.entries(sourcesFor(Platform.OS)) as [Setting, Source][];
  // Counts each setting's change events, so a read that was already under way when an event arrived can't
  // overwrite the newer value the event reported.
  const events = new Map<Setting, number>();

  const read = (setting: Setting, source: Source) => {
    const seen = events.get(setting) ?? 0;
    let reading: Promise<boolean>;
    try {
      reading = source.read();
    } catch {
      return; // Not implemented on this platform: the setting stays false.
    }
    reading.then(
      (value) => {
        if ((events.get(setting) ?? 0) === seen) apply(setting, value === true);
      },
      () => undefined, // The native module couldn't answer: keep the last known value.
    );
  };
  const readAll = () => {
    for (const [setting, source] of sources) read(setting, source);
  };

  readAll();
  for (const [setting, source] of sources) {
    if (source.event === undefined) continue;
    try {
      AccessibilityInfo.addEventListener(source.event, (value: boolean) => {
        events.set(setting, (events.get(setting) ?? 0) + 1);
        apply(setting, value === true);
      });
    } catch {
      // No events for this setting here: the read when the app becomes active still updates it.
    }
  }
  try {
    AppState.addEventListener('change', (status) => {
      if (status === 'active') readAll();
    });
  } catch {
    // AppState unavailable: events still keep the store current.
  }
}
