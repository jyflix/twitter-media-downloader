import { beforeEach, describe, expect, it, vi } from 'vitest';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const { readFileSync }: { readFileSync(file: string, encoding: 'utf8'): string } = nodeRequire('node:fs');
const { dirname, join }: { dirname(file: string): string; join(...parts: string[]): string } = nodeRequire('node:path');

/** `Build.VERSION_CODES` names that expo-haptics' table may use, as API levels. */
const VERSION_CODES: Record<string, number> = {
  BASE: 1,
  N: 24,
  N_MR1: 25,
  O: 26,
  O_MR1: 27,
  P: 28,
  Q: 29,
  R: 30,
  S: 31,
  S_V2: 32,
  TIRAMISU: 33,
  UPSIDE_DOWN_CAKE: 34,
  VANILLA_ICE_CREAM: 35,
  BAKLAVA: 36,
};

/**
 * The API level each Android effect needs, read from expo-haptics' own table (`addedInSdk` in
 * HapticsTypes.kt): the native module rejects an effect the running version doesn't have.
 */
function readRequiredApiLevels(): Record<string, number> {
  const packageDir = dirname(nodeRequire.resolve('expo-haptics/package.json'));
  const kotlin = readFileSync(join(packageDir, 'android/src/main/java/expo/modules/haptics/arguments/HapticsTypes.kt'), 'utf8');
  const hapticType = kotlin.slice(kotlin.indexOf('enum class HapticType'));
  const values = new Map([...hapticType.matchAll(/^\s*([A-Z_]+)\("([a-z-]+)"\)/gm)].map(([, name, value]) => [name, value]));
  const levels: Record<string, number> = {};
  const table = hapticType.slice(hapticType.indexOf('private val addedInSdk'));
  for (const [, names, code] of table.matchAll(/((?:[A-Z_]+,\s*)*[A-Z_]+)\s*->\s*Build\.VERSION_CODES\.(\w+)/g)) {
    if (!VERSION_CODES[code]) throw new Error(`Unknown Build.VERSION_CODES.${code} in HapticsTypes.kt`);
    for (const name of names.split(',')) {
      const value = values.get(name.trim());
      if (value) levels[value] = VERSION_CODES[code];
    }
  }
  return levels;
}

const REQUIRED_API = readRequiredApiLevels();

let os = 'android';
let api = 34;
let hapticsOn = true;
/** What reached expo-haptics, in order (`android:confirm`, `notification:success`, …). */
const calls: string[] = [];
/** Effects expo-haptics would have rejected on the current API level. */
const unsupported: string[] = [];

const performAndroidHapticsAsync = vi.fn(async (type: string) => {
  calls.push(`android:${type}`);
  const required = REQUIRED_API[type];
  if (required === undefined || api < required) {
    unsupported.push(`${type} on API ${api}`);
    throw new Error(`This device doesn't support the selected haptic type: ${type}`);
  }
});

vi.mock('expo-haptics', () => ({
  // The real enum values (expo-haptics/build/Haptics.types.js).
  AndroidHaptics: {
    Confirm: 'confirm',
    Reject: 'reject',
    Toggle_On: 'toggle-on',
    Clock_Tick: 'clock-tick',
    Context_Click: 'context-click',
    Long_Press: 'long-press',
    Virtual_Key: 'virtual-key',
    Segment_Tick: 'segment-tick',
  },
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Soft: 'soft' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
  performAndroidHapticsAsync: (type: string) => performAndroidHapticsAsync(type),
  notificationAsync: async (type: string) => {
    calls.push(`notification:${type}`);
  },
  impactAsync: async (style: string) => {
    calls.push(`impact:${style}`);
  },
  selectionAsync: async () => {
    calls.push('selection');
  },
}));
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return os;
    },
    get Version() {
      return api;
    },
  },
}));
vi.mock('../settings', () => ({ getSettings: () => ({ haptics: hapticsOn }) }));

const { haptics } = await import('../haptics');

type Effect = keyof typeof haptics;
const EFFECTS = Object.keys(haptics) as Effect[];

/** What each haptic plays on the current platform and API level. */
function mapping(): Record<Effect, string> {
  const result = {} as Record<Effect, string>;
  for (const effect of EFFECTS) {
    calls.length = 0;
    haptics[effect]();
    result[effect] = calls.join(', ');
  }
  return result;
}

/** Android 14 and newer: the platform's own effect for everything. */
const ANDROID_14 = {
  tap: 'android:virtual-key',
  select: 'android:segment-tick',
  toggle: 'android:toggle-on',
  detected: 'android:clock-tick',
  start: 'android:context-click',
  success: 'android:confirm',
  warning: 'android:long-press',
  error: 'android:reject',
};

beforeEach(() => {
  os = 'android';
  api = 34;
  hapticsOn = true;
  calls.length = 0;
  unsupported.length = 0;
  performAndroidHapticsAsync.mockClear();
});

describe('Android', () => {
  it('reads the API levels from expo-haptics', () => {
    expect(REQUIRED_API).toMatchObject({ 'virtual-key': 1, 'clock-tick': 1, confirm: 30, reject: 30, 'segment-tick': 34, 'toggle-on': 34 });
  });

  it('only plays effects the running version has, from Android 7 (API 24) up', () => {
    for (let level = 24; level <= 36; level++) {
      api = level;
      mapping();
    }
    expect(performAndroidHapticsAsync).toHaveBeenCalled();
    expect(unsupported).toEqual([]);
  });

  it("uses the platform's own effects on Android 14 and newer", () => {
    api = 34;
    expect(mapping()).toEqual(ANDROID_14);
    api = 36;
    expect(mapping()).toEqual(ANDROID_14);
  });

  it('falls back to older effects before Android 14 (API 34)', () => {
    api = 33;
    expect(mapping()).toEqual({ ...ANDROID_14, select: 'android:clock-tick', toggle: 'android:virtual-key' });
    api = 30;
    expect(mapping()).toEqual({ ...ANDROID_14, select: 'android:clock-tick', toggle: 'android:virtual-key' });
  });

  it('plays the success and error vibrations before Android 11 (API 30)', () => {
    const expected = {
      ...ANDROID_14,
      select: 'android:clock-tick',
      toggle: 'android:virtual-key',
      success: 'notification:success',
      error: 'notification:error',
    };
    api = 29;
    expect(mapping()).toEqual(expected);
    api = 24;
    expect(mapping()).toEqual(expected);
  });

  it('ignores a haptic the device rejects', async () => {
    performAndroidHapticsAsync.mockRejectedValueOnce(new Error('No vibrator'));
    expect(() => haptics.success()).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(performAndroidHapticsAsync).toHaveBeenCalledWith('confirm');
  });
});

describe('iOS', () => {
  it('keeps the Taptic Engine generators', () => {
    os = 'ios';
    expect(mapping()).toEqual({
      tap: 'impact:light',
      select: 'selection',
      toggle: 'selection',
      detected: 'impact:soft',
      start: 'impact:medium',
      success: 'notification:success',
      warning: 'notification:warning',
      error: 'notification:error',
    });
    expect(performAndroidHapticsAsync).not.toHaveBeenCalled();
  });
});

describe('the Haptics setting', () => {
  it('silences every haptic when turned off', () => {
    hapticsOn = false;
    for (const platform of ['android', 'ios']) {
      os = platform;
      expect(Object.values(mapping()).filter(Boolean)).toEqual([]);
    }
  });

  it('does nothing on the web', () => {
    os = 'web';
    expect(Object.values(mapping()).filter(Boolean)).toEqual([]);
  });
});
