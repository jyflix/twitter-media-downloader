import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({ platform: 'ios' as 'ios' | 'android' }));
const library = vi.hoisted(() => ({
  getPermissionsAsync: vi.fn(),
  requestPermissionsAsync: vi.fn(),
  createAsset: vi.fn(),
  getAlbum: vi.fn(),
  getUri: vi.fn(),
}));

vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return env.platform;
    },
  },
  Linking: { openSettings: vi.fn() },
}));
vi.mock('@/core/client', () => ({ isMockEngine: false }));
vi.mock('expo-media-library', () => ({
  getPermissionsAsync: library.getPermissionsAsync,
  requestPermissionsAsync: library.requestPermissionsAsync,
  Asset: class {
    static create = library.createAsset;
    getUri = library.getUri;
  },
  Album: { get: library.getAlbum },
}));

const { savedFileUri, saveToPhotos } = await import('@/core/saver');

const FILE = 'file:///caches/downloads/job-1/nasa.mp4';

beforeEach(() => {
  vi.resetAllMocks();
  env.platform = 'ios';
  library.getPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted', canAskAgain: true });
  library.getAlbum.mockResolvedValue({ id: 'X Downloader' });
});

describe('saveToPhotos', () => {
  it('asks to add only, and gives the new asset’s id', async () => {
    library.getPermissionsAsync.mockResolvedValue({ granted: false, status: 'undetermined', canAskAgain: true });
    library.requestPermissionsAsync.mockResolvedValue({ granted: true, status: 'granted', canAskAgain: true });
    library.createAsset.mockResolvedValue({ id: 'ph://1' });
    await expect(saveToPhotos(FILE)).resolves.toBe('ph://1');
    expect(library.requestPermissionsAsync).toHaveBeenCalledWith(true);
    expect(library.createAsset).toHaveBeenCalledWith(FILE);
    expect(library.getAlbum).not.toHaveBeenCalled();
  });

  it.each([
    ['The operation couldn’t be completed. (PHPhotosErrorDomain error 3305.)', 'storage_full'],
    ['The operation couldn’t be completed. (PHPhotosErrorDomain error 3310.)', 'permission_denied'],
    ['The operation couldn’t be completed. (PHPhotosErrorDomain error 3311.)', 'permission_denied'],
    ['The operation couldn’t be completed. (PHPhotosErrorDomain error 3302.)', 'save_failed'],
    ["Call to function 'Asset.create' has been rejected.\n→ Caused by: Unable to grant permissions", 'permission_denied'],
    ['write failed: ENOSPC (No space left on device)', 'storage_full'],
    ["File 'nasa.mp4' has an unknown media type", 'save_failed'],
  ])('tells why Photos took no file: %s', async (message, code) => {
    library.createAsset.mockRejectedValue(new Error(message));
    await expect(saveToPhotos(FILE)).rejects.toMatchObject({ code, detail: message });
  });
});

describe('savedFileUri', () => {
  it('finds the file of a saved item in the Gallery', async () => {
    env.platform = 'android';
    library.getUri.mockResolvedValue('file:///storage/emulated/0/Pictures/X%20Downloader/nasa.mp4');
    await expect(savedFileUri('content://media/1', 'nasa.mp4')).resolves.toBe(
      'file:///storage/emulated/0/Pictures/X%20Downloader/nasa.mp4',
    );
    library.getUri.mockRejectedValue(new Error('gone'));
    await expect(savedFileUri('content://media/1', 'nasa.mp4')).resolves.toBeUndefined();
  });

  it.each([
    ['renamed in the album', 'file:///storage/emulated/0/Pictures/X Downloader/Rocket 100%.mp4', true],
    ['moved to another album', 'file:///storage/emulated/0/DCIM/Space/nasa_100.mp4', true],
    ['numbered by Android, and moved', 'file:///storage/emulated/0/DCIM/Space/nasa_100 (1).mp4', true],
    ['another one that has its id now', 'file:///storage/emulated/0/DCIM/Camera/PXL_20261231.mp4', false],
    ['of another app with a similar album', 'file:///storage/emulated/0/Pictures/My X Downloader/other.mp4', false],
    ['in a folder inside the album', 'file:///storage/emulated/0/Pictures/X Downloader/Private/other.mp4', false],
    ['deleted, and in the trash', 'file:///storage/emulated/0/Pictures/X Downloader/.trashed-1801440000-nasa_100.mp4', false],
  ])("knows a file that isn't the saved one: %s", async (_what, uri, ours) => {
    env.platform = 'android';
    library.getUri.mockResolvedValue(uri);
    await expect(savedFileUri('content://media/1', 'nasa_100.mp4')).resolves.toBe(ours ? uri : undefined);
  });

  it('never looks into Photos, where the app may only add', async () => {
    library.getUri.mockResolvedValue('file:///var/mobile/Media/DCIM/nasa.mp4');
    await expect(savedFileUri('ph://1', 'nasa.mp4')).resolves.toBeUndefined();
    expect(library.getUri).not.toHaveBeenCalled();
  });
});
