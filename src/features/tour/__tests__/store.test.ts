/** When the tour shows (docs/DESIGN.md 7.10): at the first start, never with a post, and never again once seen. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** The storage: what it holds, and what it does with the next calls. */
const storage = vi.hoisted(() => ({
  value: null as string | null,
  read: undefined as (() => Promise<string | null>) | undefined,
  write: undefined as (() => Promise<void>) | undefined,
  /** The last write that was asked for. */
  written: Promise.resolve(),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => (key === 'xvideo.tour' ? (storage.read ? storage.read() : storage.value) : null),
    // One write after the other, in the order they were asked for, as on iOS and Android.
    setItem: (key: string, value: string) => {
      const write = storage.write;
      const written = storage.written.then(async () => {
        await write?.();
        if (key === 'xvideo.tour') storage.value = value;
      });
      storage.written = written.catch(() => undefined);
      return written;
    },
  },
}));

type Store = typeof import('../store');
let store: Store;
const phase = () => store.useTour.getState().phase;
/** Lets what the store has asked the storage come back. */
const settled = () => new Promise((resolve) => setTimeout(resolve));

/** A start of the app. What the storage holds stays. */
async function launch(): Promise<void> {
  vi.resetModules();
  store = await import('../store');
}

/** A start from the home screen, up to where it's known whether the tour shows. */
async function start(): Promise<string> {
  await launch();
  await store.startTour();
  return phase();
}

beforeEach(() => {
  storage.value = null;
  storage.read = undefined;
  storage.write = undefined;
});

describe('at launch', () => {
  it('shows at the first start, once the storage has said that it is the first', async () => {
    await launch();
    const started = store.startTour();
    expect(phase()).toBe('pending');
    await started;
    expect(phase()).toBe('open');
  });

  it('never shows again once it was finished or skipped', async () => {
    expect(await start()).toBe('open');
    store.closeTour();
    await settled();
    expect(await start()).toBe('closed');
    expect(await start()).toBe('closed');
  });

  it('comes back once when the app was closed in the middle of it, then never again', async () => {
    expect(await start()).toBe('open');
    expect(await start()).toBe('open');
    expect(await start()).toBe('closed');
  });

  it("doesn't show when the storage can't be read", async () => {
    storage.read = () => Promise.reject(new Error('database is locked'));
    expect(await start()).toBe('closed');
  });

  it("doesn't show when the storage can't keep that it did, or it would come at every start", async () => {
    storage.write = () => Promise.reject(new Error('disk full'));
    expect(await start()).toBe('closed');
  });

  it("doesn't show when the storage takes longer than the splash may stay, and comes at the next start instead", async () => {
    let answer = (_value: string | null) => {};
    storage.read = () =>
      new Promise((resolve) => {
        answer = resolve;
      });
    await launch();
    const started = store.startTour();
    store.giveUpTour();
    expect(phase()).toBe('closed');
    answer(null);
    await started;
    expect(phase()).toBe('closed');

    storage.read = undefined;
    expect(await start()).toBe('open');
  });
});

describe('a post', () => {
  it('that opens the app counts as seen, for good', async () => {
    await launch();
    const started = store.startTour();
    store.endTour();
    expect(phase()).toBe('closed');
    await started;
    expect(phase()).toBe('closed');
    await settled();
    expect(await start()).toBe('closed');
  });

  it('that comes in while the storage notes the start keeps the tour away, too', async () => {
    let written = () => {};
    storage.write = () =>
      new Promise((resolve) => {
        written = resolve;
      });
    await launch();
    const started = store.startTour();
    await settled();
    storage.write = undefined;
    store.endTour();
    written();
    await started;
    expect(phase()).toBe('closed');
    await settled();
    expect(await start()).toBe('closed');
  });

  it('that comes in while the tour is open ends it at once', async () => {
    await start();
    store.endTour();
    expect(phase()).toBe('closed');
    await settled();
    expect(await start()).toBe('closed');
  });
});

describe('homeShows', () => {
  it('answers at launch as soon as it is known, before the clipboard is looked at', async () => {
    storage.value = 'seen';
    await launch();
    let answer: boolean | undefined;
    void store.homeShows().then((shows) => {
      answer = shows;
    });
    await settled();
    expect(answer).toBeUndefined();
    await store.startTour();
    await settled();
    expect(answer).toBe(true);
  });

  it('says no while the tour shows, from the first frame it fades in', async () => {
    await launch();
    const asked = store.homeShows();
    await store.startTour();
    expect(await asked).toBe(false);
    store.closeTour();
    expect(await store.homeShows()).toBe(true);
    store.settleTour();
    store.openTour();
    expect(await store.homeShows()).toBe(false);
  });
});

describe('from the home screen', () => {
  it('opens and closes with a fade each, as often as wanted', async () => {
    storage.value = 'seen';
    await start();
    for (let times = 0; times < 2; times++) {
      store.openTour();
      expect(phase()).toBe('entering');
      store.settleTour();
      expect(phase()).toBe('open');
      store.closeTour();
      expect(phase()).toBe('leaving');
      store.settleTour();
      expect(phase()).toBe('closed');
    }
  });

  it('can be closed while it still comes in', async () => {
    storage.value = 'seen';
    await start();
    store.openTour();
    store.closeTour();
    expect(phase()).toBe('leaving');
  });

  it("doesn't open before launch is over, and a late end of a fade changes nothing", async () => {
    await launch();
    store.openTour();
    store.settleTour();
    store.closeTour();
    expect(phase()).toBe('pending');
  });
});
