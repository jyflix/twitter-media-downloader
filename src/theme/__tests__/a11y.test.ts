/** `useA11y` (docs/DESIGN.md 12.4): what it reads on each platform, and how events and app activation keep it current. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (value: boolean) => void;

/** What each AccessibilityInfo query answers next, by method name; a function answers with its own promise. */
const answers = new Map<string, boolean | (() => Promise<boolean>)>();
const asked: string[] = [];
const subscribed = new Map<string, Handler>();
const appStateListeners: ((status: string) => void)[] = [];
let platform = 'ios';

function query(name: string) {
  return (): Promise<boolean> => {
    asked.push(name);
    const answer = answers.get(name);
    return typeof answer === 'function' ? answer() : Promise.resolve(answer ?? false);
  };
}

vi.mock('react-native', () => ({
  AccessibilityInfo: {
    isScreenReaderEnabled: query('isScreenReaderEnabled'),
    isReduceMotionEnabled: query('isReduceMotionEnabled'),
    prefersCrossFadeTransitions: query('prefersCrossFadeTransitions'),
    isBoldTextEnabled: query('isBoldTextEnabled'),
    isReduceTransparencyEnabled: query('isReduceTransparencyEnabled'),
    isDarkerSystemColorsEnabled: query('isDarkerSystemColorsEnabled'),
    isHighTextContrastEnabled: query('isHighTextContrastEnabled'),
    isInvertColorsEnabled: query('isInvertColorsEnabled'),
    isGrayscaleEnabled: query('isGrayscaleEnabled'),
    addEventListener: (event: string, handler: Handler) => {
      subscribed.set(event, handler);
      return { remove: () => subscribed.delete(event) };
    },
  },
  AppState: {
    addEventListener: (type: string, listener: (status: string) => void) => {
      if (type === 'change') appStateListeners.push(listener);
      return { remove: () => undefined };
    },
  },
  Platform: {
    get OS() {
      return platform;
    },
  },
}));

/** A fresh store, started, with its first reads settled. */
async function start() {
  vi.resetModules();
  const module = await import('../a11y');
  module.initA11y();
  await settle();
  return module;
}

/** Lets pending reads resolve. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function emit(event: string, value: boolean) {
  const handler = subscribed.get(event);
  if (!handler) throw new Error(`Nothing listens to ${event}`);
  handler(value);
}

beforeEach(() => {
  answers.clear();
  asked.length = 0;
  subscribed.clear();
  appStateListeners.length = 0;
  platform = 'ios';
});

describe('useA11y on iOS', () => {
  it('reads every setting of the iOS column', async () => {
    answers.set('isScreenReaderEnabled', true);
    answers.set('isDarkerSystemColorsEnabled', true);
    answers.set('isBoldTextEnabled', true);
    answers.set('isReduceTransparencyEnabled', true);
    answers.set('isInvertColorsEnabled', true);
    answers.set('isGrayscaleEnabled', true);
    const { useA11y } = await start();
    expect(useA11y.getState()).toEqual({
      screenReader: true,
      reduceMotion: false,
      crossFade: false,
      boldText: true,
      reduceTransparency: true,
      highContrast: true,
      invertColors: true,
      grayscale: true,
      motionReduced: false,
    });
    expect(asked).not.toContain('isHighTextContrastEnabled');
  });

  it('counts Prefer Cross-Fade Transitions as reduced motion', async () => {
    answers.set('prefersCrossFadeTransitions', true);
    const { useA11y } = await start();
    expect(useA11y.getState()).toMatchObject({ reduceMotion: false, crossFade: true, motionReduced: true });
  });

  it('listens to every iOS change event', async () => {
    await start();
    expect([...subscribed.keys()].sort()).toEqual([
      'boldTextChanged',
      'darkerSystemColorsChanged',
      'grayscaleChanged',
      'invertColorsChanged',
      'reduceMotionChanged',
      'reduceTransparencyChanged',
      'screenReaderChanged',
    ]);
  });

  it('follows change events live', async () => {
    const { useA11y } = await start();
    emit('reduceMotionChanged', true);
    expect(useA11y.getState()).toMatchObject({ reduceMotion: true, motionReduced: true });
    emit('darkerSystemColorsChanged', true);
    expect(useA11y.getState().highContrast).toBe(true);
    emit('reduceMotionChanged', false);
    expect(useA11y.getState()).toMatchObject({ reduceMotion: false, motionReduced: false });
  });

  it('reads Prefer Cross-Fade Transitions again each time the app becomes active, since it has no event', async () => {
    const { useA11y } = await start();
    answers.set('prefersCrossFadeTransitions', true);
    for (const listener of appStateListeners) listener('background');
    await settle();
    expect(useA11y.getState().crossFade).toBe(false);
    for (const listener of appStateListeners) listener('active');
    await settle();
    expect(useA11y.getState()).toMatchObject({ crossFade: true, motionReduced: true });
  });

  it("doesn't let a read that started before an event overwrite it", async () => {
    let answer: (value: boolean) => void = () => undefined;
    answers.set(
      'isReduceMotionEnabled',
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    const { useA11y } = await start();
    emit('reduceMotionChanged', true);
    answer(false); // the stale answer to the startup read
    await settle();
    expect(useA11y.getState().reduceMotion).toBe(true);
  });

  it('keeps going when a query is missing or fails', async () => {
    answers.set('isBoldTextEnabled', () => {
      throw new TypeError('not a function');
    });
    answers.set('isGrayscaleEnabled', () => Promise.reject(new Error('native module unavailable')));
    answers.set('isScreenReaderEnabled', true);
    const { useA11y } = await start();
    expect(useA11y.getState()).toMatchObject({ boldText: false, grayscale: false, screenReader: true });
  });

  it('starts once', async () => {
    const { initA11y } = await start();
    const reads = asked.length;
    initA11y();
    await settle();
    expect(asked).toHaveLength(reads);
    expect(appStateListeners).toHaveLength(1);
  });
});

describe('useA11y on Android', () => {
  beforeEach(() => {
    platform = 'android';
  });

  it('reads High contrast text, and none of the iOS-only settings', async () => {
    answers.set('isHighTextContrastEnabled', true);
    answers.set('isReduceMotionEnabled', true);
    // Answers Android never gets asked for:
    answers.set('isBoldTextEnabled', true);
    answers.set('prefersCrossFadeTransitions', true);
    answers.set('isReduceTransparencyEnabled', true);
    answers.set('isDarkerSystemColorsEnabled', true);
    const { useA11y } = await start();
    expect(useA11y.getState()).toMatchObject({
      highContrast: true,
      reduceMotion: true,
      motionReduced: true,
      boldText: false,
      crossFade: false,
      reduceTransparency: false,
    });
    expect(asked.sort()).toEqual([
      'isGrayscaleEnabled',
      'isHighTextContrastEnabled',
      'isInvertColorsEnabled',
      'isReduceMotionEnabled',
      'isScreenReaderEnabled',
    ]);
  });

  it('follows highTextContrastChanged', async () => {
    const { useA11y } = await start();
    expect([...subscribed.keys()].sort()).toEqual([
      'grayscaleChanged',
      'highTextContrastChanged',
      'invertColorsChanged',
      'reduceMotionChanged',
      'screenReaderChanged',
    ]);
    emit('highTextContrastChanged', true);
    expect(useA11y.getState().highContrast).toBe(true);
  });
});

describe('useA11y on the web preview', () => {
  it('reads only Reduce Motion: react-native-web answers true to the screen reader query without detecting one', async () => {
    platform = 'web';
    answers.set('isScreenReaderEnabled', true);
    answers.set('isReduceMotionEnabled', true);
    const { useA11y } = await start();
    expect(asked).toEqual(['isReduceMotionEnabled']);
    expect(useA11y.getState()).toMatchObject({ screenReader: false, reduceMotion: true, motionReduced: true });
    expect([...subscribed.keys()]).toEqual(['reduceMotionChanged']);
  });
});
