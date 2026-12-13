import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistStorage, StorageValue } from 'zustand/middleware';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));

const { guardWrites, jsonStorage, loadErrorOf, NewerDataError } = await import('@/core/persist');

type State = { count: number };

/** Text storage in memory, with switchable read and write failures. */
function memoryText() {
  const data = new Map<string, string>();
  const store = {
    data,
    failRead: false,
    failWrite: false,
    getItem: vi.fn(async (key: string) => {
      if (store.failRead) throw new Error('database is locked (code 5 SQLITE_BUSY)');
      return data.get(key) ?? null;
    }),
    setItem: vi.fn(async (key: string, value: string) => {
      if (store.failWrite) throw new Error('No space left on device');
      data.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => void data.delete(key)),
  };
  return store;
}

const saved = (count: number): StorageValue<State> => ({ state: { count }, version: 1 });

describe('guardWrites', () => {
  /** Storage holding `stored` under every key, with a switchable read failure. */
  function fakeStorage(stored: StorageValue<State> | null = saved(1)) {
    let failRead = false;
    let value = stored;
    const inner: PersistStorage<State> & { failRead: (fail: boolean) => void; hold: (next: StorageValue<State> | null) => void } = {
      getItem: vi.fn(async () => {
        if (failRead) throw new Error('Row too big to fit into CursorWindow');
        return value;
      }),
      setItem: vi.fn(),
      removeItem: vi.fn(),
      failRead: (fail) => {
        failRead = fail;
      },
      hold: (next) => {
        value = next;
      },
    };
    return inner;
  }

  it('writes nothing for a key until it has been read', async () => {
    const inner = fakeStorage();
    const storage = guardWrites(inner, 1);
    await storage.setItem('a', saved(0));
    await storage.removeItem('a');
    expect(inner.setItem).not.toHaveBeenCalled();
    expect(inner.removeItem).not.toHaveBeenCalled();

    expect(await storage.getItem('a')).toEqual(saved(1));
    await storage.setItem('a', saved(2));
    await storage.removeItem('a');
    expect(inner.setItem).toHaveBeenCalledWith('a', saved(2));
    expect(inner.removeItem).toHaveBeenCalledWith('a');
  });

  it('keeps blocking writes after a failed read, until a read succeeds', async () => {
    const inner = fakeStorage();
    const storage = guardWrites(inner, 1);
    inner.failRead(true);
    await expect(storage.getItem('a')).rejects.toThrow('CursorWindow');
    await storage.setItem('a', saved(0));
    expect(inner.setItem).not.toHaveBeenCalled();

    inner.failRead(false);
    await storage.getItem('a');
    await storage.setItem('a', saved(3));
    expect(inner.setItem).toHaveBeenCalledWith('a', saved(3));
  });

  it('tracks each key on its own', async () => {
    const inner = fakeStorage();
    const storage = guardWrites(inner, 1);
    await storage.getItem('a');
    await storage.setItem('b', saved(0));
    expect(inner.setItem).not.toHaveBeenCalled();
  });

  it('fails the read of data saved by a newer version of the app, and never writes over it', async () => {
    const newer = { state: { count: 9 }, version: 2 };
    const inner = fakeStorage(newer);
    const storage = guardWrites(inner, 1);
    await expect(storage.getItem('a')).rejects.toThrow(NewerDataError);
    await expect(storage.getItem('a')).rejects.toThrow('a was saved by version 2 of its data; this app reads up to version 1');
    await storage.setItem('a', saved(0));
    await storage.removeItem('a');
    expect(inner.setItem).not.toHaveBeenCalled();
    expect(inner.removeItem).not.toHaveBeenCalled();
  });

  it('blocks writes again when a later read finds data from a newer version', async () => {
    const inner = fakeStorage();
    const storage = guardWrites(inner, 1);
    await storage.getItem('a');
    inner.hold({ state: { count: 9 }, version: 2 });
    await expect(storage.getItem('a')).rejects.toThrow(NewerDataError);
    await storage.setItem('a', saved(0));
    await storage.removeItem('a');
    expect(inner.setItem).not.toHaveBeenCalled();
    expect(inner.removeItem).not.toHaveBeenCalled();
  });

  it('blocks writes again on request, until the next successful read', async () => {
    const inner = fakeStorage();
    const storage = guardWrites(inner, 1);
    await storage.getItem('a');
    storage.block('a');
    await storage.setItem('a', saved(0));
    await storage.removeItem('a');
    expect(inner.setItem).not.toHaveBeenCalled();
    expect(inner.removeItem).not.toHaveBeenCalled();

    await storage.getItem('a');
    await storage.setItem('a', saved(3));
    expect(inner.setItem).toHaveBeenCalledWith('a', saved(3));
  });

  it('reads data saved by this version, an older one or an unversioned one, and nothing', async () => {
    for (const stored of [saved(1), { state: { count: 1 }, version: 0 }, { state: { count: 1 } }, null]) {
      const inner = fakeStorage(stored);
      const storage = guardWrites(inner, 1);
      expect(await storage.getItem('a')).toEqual(stored);
      await storage.setItem('a', saved(2));
      expect(inner.setItem).toHaveBeenCalledWith('a', saved(2));
    }
  });
});

describe('loadErrorOf (DESIGN.md 14.5)', () => {
  it('tells data saved by a newer version of the app from data that could not be read', async () => {
    const inner: PersistStorage<State> = {
      getItem: async () => ({ state: { count: 9 }, version: 2 }),
      setItem: vi.fn(),
      removeItem: vi.fn(),
    };
    const newer = await Promise.resolve(guardWrites(inner, 1).getItem('a')).catch((error: unknown) => error);
    expect(loadErrorOf(newer)).toBe('newer');
    expect(loadErrorOf(new NewerDataError('a', 2, 1))).toBe('newer');
    for (const error of [
      new Error('database is locked (code 5 SQLITE_BUSY)'),
      new SyntaxError('Unexpected end of JSON input'),
      'unknown shape',
      undefined,
    ]) {
      expect(loadErrorOf(error)).toBe('unreadable');
    }
  });
});

describe('jsonStorage', () => {
  let text: ReturnType<typeof memoryText>;

  beforeEach(() => {
    text = memoryText();
  });

  it('round-trips saved state and reads a missing key as empty', async () => {
    const storage = jsonStorage<State>(text);
    expect(await storage.getItem('k')).toBeNull();
    await storage.setItem('k', saved(4));
    expect(text.data.get('k')).toBe(JSON.stringify(saved(4)));
    expect(await storage.getItem('k')).toEqual(saved(4));
  });

  it('reports unreadable text and reads it as empty', async () => {
    const onCorrupt = vi.fn();
    const storage = jsonStorage<State>(text, { onCorrupt });
    for (const corrupt of ['{"state":{"count":', '', '[1,2]', '42', 'null', '{"version":1}']) {
      text.data.set('k', corrupt);
      expect(await storage.getItem('k')).toBeNull();
      expect(onCorrupt).toHaveBeenLastCalledWith('k', corrupt);
    }
    expect(onCorrupt).toHaveBeenCalledTimes(6);
  });

  it('fails the read when the corrupt data could not be set aside', async () => {
    text.data.set('k', 'garbage');
    const storage = jsonStorage<State>(text, {
      onCorrupt: () => {
        throw new Error('backup failed');
      },
    });
    await expect(storage.getItem('k')).rejects.toThrow('backup failed');
  });

  it('passes read failures on', async () => {
    text.failRead = true;
    await expect(jsonStorage<State>(text).getItem('k')).rejects.toThrow('SQLITE_BUSY');
  });

  it("doesn't write state that is already stored", async () => {
    text.data.set('k', JSON.stringify(saved(1)));
    const storage = jsonStorage<State>(text);
    await storage.getItem('k');
    await storage.setItem('k', saved(1));
    expect(text.setItem).not.toHaveBeenCalled();
    await storage.setItem('k', saved(2));
    await storage.setItem('k', saved(2));
    expect(text.setItem).toHaveBeenCalledTimes(1);
  });

  it('reports a failed write without rejecting, and tries again next time', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const storage = jsonStorage<State>(text);
    text.failWrite = true;
    await expect(storage.setItem('k', saved(5))).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    text.failWrite = false;
    await storage.setItem('k', saved(5));
    expect(text.data.get('k')).toBe(JSON.stringify(saved(5)));
    warn.mockRestore();
  });
});
