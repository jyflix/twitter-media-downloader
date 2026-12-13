import { beforeEach, describe, expect, it, vi } from 'vitest';

type Preference = 'system' | 'light' | 'dark';
interface State {
  hydrated: boolean;
  appearance: Preference;
  haptics: boolean;
}
type Listener = (state: State, previous: State) => void;

/** A stand-in for the zustand settings store: just the parts appearance.ts uses. */
const store = {
  state: { hydrated: false, appearance: 'system', haptics: true } as State,
  listeners: new Set<Listener>(),
  getState: () => store.state,
  subscribe: (listener: Listener) => {
    store.listeners.add(listener);
    return () => store.listeners.delete(listener);
  },
  setState: (patch: Partial<State>) => {
    const previous = store.state;
    store.state = { ...previous, ...patch };
    for (const listener of store.listeners) listener(store.state, previous);
  },
};
vi.mock('../settings', () => ({ useSettings: store }));

const setColorScheme = vi.fn();
const appStateListeners: Array<(status: string) => void> = [];
const addEventListener = vi.fn((type: string, listener: (status: string) => void) => {
  if (type === 'change') appStateListeners.push(listener);
  return { remove: () => undefined };
});
let platform = 'android';
vi.mock('react-native', () => ({
  Appearance: { setColorScheme: (scheme: string) => setColorScheme(scheme) },
  AppState: { addEventListener: (type: string, listener: (status: string) => void) => addEventListener(type, listener) },
  Platform: {
    get OS() {
      return platform;
    },
  },
}));

/** A fresh copy of the module, since `initAppearance` only starts once per JS runtime. */
async function load() {
  vi.resetModules();
  return import('../appearance');
}

function becomeActive(status = 'active') {
  for (const listener of appStateListeners) listener(status);
}

beforeEach(() => {
  store.state = { hydrated: false, appearance: 'system', haptics: true };
  store.listeners.clear();
  appStateListeners.length = 0;
  setColorScheme.mockReset();
  addEventListener.mockClear();
  platform = 'android';
});

describe('initAppearance', () => {
  it('applies the saved choice once settings have loaded, not before', async () => {
    const { initAppearance } = await load();
    initAppearance();
    expect(setColorScheme).not.toHaveBeenCalled();
    store.setState({ hydrated: true, appearance: 'dark' });
    expect(setColorScheme).toHaveBeenCalledExactlyOnceWith('dark');
  });

  it('applies right away when settings are already loaded', async () => {
    store.state = { hydrated: true, appearance: 'light', haptics: true };
    const { initAppearance } = await load();
    initAppearance();
    expect(setColorScheme).toHaveBeenCalledExactlyOnceWith('light');
  });

  it('follows changes to the setting, and only to that setting', async () => {
    store.state = { hydrated: true, appearance: 'dark', haptics: true };
    const { initAppearance } = await load();
    initAppearance();
    setColorScheme.mockClear();
    store.setState({ haptics: false });
    expect(setColorScheme).not.toHaveBeenCalled();
    store.setState({ appearance: 'light' });
    store.setState({ appearance: 'system' });
    expect(setColorScheme.mock.calls).toEqual([['light'], ['auto']]);
  });

  it('applies the choice again whenever the app becomes active (Android resets it on activity creation)', async () => {
    store.state = { hydrated: true, appearance: 'dark', haptics: true };
    const { initAppearance } = await load();
    initAppearance();
    setColorScheme.mockClear();
    becomeActive('background');
    becomeActive('inactive');
    expect(setColorScheme).not.toHaveBeenCalled();
    becomeActive('active');
    expect(setColorScheme).toHaveBeenCalledExactlyOnceWith('dark');
    store.setState({ appearance: 'light' });
    becomeActive('active');
    expect(setColorScheme).toHaveBeenLastCalledWith('light');
  });

  it("doesn't apply the defaults when the app becomes active before settings have loaded", async () => {
    const { initAppearance } = await load();
    initAppearance();
    becomeActive('active');
    expect(setColorScheme).not.toHaveBeenCalled();
  });

  it('starts only once', async () => {
    const { initAppearance } = await load();
    initAppearance();
    initAppearance();
    expect(addEventListener).toHaveBeenCalledTimes(1);
    expect(store.listeners.size).toBe(1);
    store.setState({ hydrated: true, appearance: 'dark' });
    becomeActive('active');
    expect(setColorScheme.mock.calls).toEqual([['dark'], ['dark']]);
  });

  it('does nothing on the web, where the theme handles it', async () => {
    platform = 'web';
    store.state = { hydrated: true, appearance: 'dark', haptics: true };
    const { initAppearance, reapplyAppearance } = await load();
    initAppearance();
    reapplyAppearance();
    expect(setColorScheme).not.toHaveBeenCalled();
    expect(addEventListener).not.toHaveBeenCalled();
    expect(store.listeners.size).toBe(0);
  });

  it('survives native failures', async () => {
    setColorScheme.mockImplementation(() => {
      throw new Error('unsupported');
    });
    addEventListener.mockImplementationOnce(() => {
      throw new Error('Cannot use AppState when `isAvailable` is false.');
    });
    store.state = { hydrated: true, appearance: 'dark', haptics: true };
    const { initAppearance } = await load();
    expect(() => initAppearance()).not.toThrow();
    expect(() => store.setState({ appearance: 'light' })).not.toThrow();
    expect(setColorScheme).toHaveBeenCalledTimes(2);
  });
});

describe('reapplyAppearance', () => {
  it('applies the current choice (the root layout calls it on mount)', async () => {
    store.state = { hydrated: true, appearance: 'light', haptics: true };
    const { reapplyAppearance } = await load();
    reapplyAppearance();
    expect(setColorScheme).toHaveBeenCalledExactlyOnceWith('light');
    store.state = { ...store.state, appearance: 'system' };
    reapplyAppearance();
    expect(setColorScheme).toHaveBeenLastCalledWith('auto');
  });

  it('waits for saved settings', async () => {
    const { reapplyAppearance } = await load();
    reapplyAppearance();
    expect(setColorScheme).not.toHaveBeenCalled();
  });
});
