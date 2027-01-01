/**
 * The downloads list's Remove, Clear, Share and Retry (src/features/downloads/actions.ts): rows leave the list for this
 * run with an Undo, the files kept for them go only once the Undo window ends, Share finds the file while it's kept, and
 * Retry always does something.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DownloadJob } from '@/core/downloads';
import type { SavedItem } from '@/core/history';
import type { Post } from '@/engine/types';
import type { ToastOptions } from '@/features/toast/store';
import { job, post, video } from '@/features/transfers/__tests__/fixtures';

const mocks = vi.hoisted(() => ({
  jobs: {} as Record<string, DownloadJob>,
  batches: {} as Record<string, { post: Post }>,
  listeners: [] as ((state: { jobs: Record<string, DownloadJob> }) => void)[],
  releaseFiles: vi.fn(),
  retry: vi.fn(),
  tap: vi.fn(),
  start: vi.fn(),
  openAppSettings: vi.fn(async () => undefined),
  showToast: vi.fn(),
  fileExists: vi.fn<(uri: string | undefined) => boolean>(),
  shareFile: vi.fn<(uri: string, type: string) => Promise<void>>(),
  shareFileWithText: vi.fn<(uri: string, type: string, text: string) => Promise<'together' | 'textCopied'>>(),
  savedFileUri: vi.fn<(assetId: string, fileName: string) => Promise<string | undefined>>(),
  clearDiskCache: vi.fn(async () => true),
}));

vi.mock('expo-image', () => ({ Image: { clearDiskCache: mocks.clearDiskCache } }));
vi.mock('react-native', () => ({
  AppState: { addEventListener: vi.fn() },
  Keyboard: { dismiss: vi.fn() },
  Linking: { openURL: vi.fn() },
  Platform: { OS: 'android' },
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => undefined), removeItem: vi.fn(async () => undefined) },
}));
vi.mock('@/core/downloads', () => ({
  useDownloads: {
    getState: () => ({ jobs: mocks.jobs, batches: mocks.batches, releaseFiles: mocks.releaseFiles, retry: mocks.retry }),
    subscribe: (listener: (state: { jobs: Record<string, DownloadJob> }) => void) => mocks.listeners.push(listener),
  },
  isHeld: (target: DownloadJob) => target.status === 'paused' && target.pauseReason === 'cancel',
  isLive: (target: DownloadJob) => target.status === 'queued' || target.status === 'downloading' || target.status === 'saving',
  shareJob: (jobs: DownloadJob[]) => jobs.find((target) => !!target.fileUri && (target.status === 'done' || target.stage === 'save')),
  jobProgress: () => undefined,
  keptShare: () => undefined,
  rowState: () => 'saved',
}));
vi.mock('@/core/files', () => ({ fileExists: mocks.fileExists }));
vi.mock('@/core/haptics', () => ({ haptics: { tap: mocks.tap, start: mocks.start } }));
vi.mock('@/core/saver', () => ({ savedFileUri: mocks.savedFileUri, openAppSettings: mocks.openAppSettings }));
vi.mock('@/core/share', () => ({ shareFile: mocks.shareFile, shareFileWithText: mocks.shareFileWithText }));
vi.mock('@/features/toast/store', () => ({ showToast: mocks.showToast }));

const { useHistory } = await import('@/core/history');
const { removeItems, removeRows, runListAction, shareItem, shareRow } = await import('../actions');
const { listRows } = await import('../list');
const { useHiddenRows } = await import('../use-list');

const single = post([video(1)]);
const saved = (id: string, fields: Partial<DownloadJob> = {}) =>
  job(video(1), { id, status: 'done', savedToPhotos: true, fileUri: `file:///caches/downloads/${id}-1/clip.mp4`, ...fields });

/** The rows the list draws for these jobs. */
function rowsOf(...jobs: DownloadJob[]) {
  mocks.jobs = Object.fromEntries(jobs.map((target) => [target.id, target]));
  const state = (target: DownloadJob) => (target.status === 'done' ? 'saved' : target.status === 'failed' ? 'failed' : 'downloading');
  return listRows(
    jobs.map((target) => ({ job: target, state: state(target), progress: 0.5, post: single })),
    'ios',
  );
}

const lastToast = (): ToastOptions => mocks.showToast.mock.lastCall?.[0] as ToastOptions;

/** The one row the list draws for this job. */
function rowOf(target: DownloadJob) {
  const [row] = rowsOf(target);
  if (!row) throw new Error('no row');
  return row;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.showToast.mockReset();
  mocks.fileExists.mockReturnValue(true);
  useHiddenRows.setState({ ids: [] });
  useHistory.setState({ items: [] });
});

describe('removeRows', () => {
  it('takes a finished row off the list at once, and Undo puts it back with its file', () => {
    const rows = rowsOf(saved('a'), job(video(1), { id: 'b', status: 'downloading' }));
    removeRows(rows, 'ios', false);
    expect(useHiddenRows.getState().ids).toEqual(['a']);
    expect(mocks.tap).toHaveBeenCalledTimes(1);
    expect(lastToast()).toMatchObject({ message: 'Removed from the list', weight: 'single' });

    lastToast().undo?.run();
    expect(useHiddenRows.getState().ids).toEqual([]);
    expect(mocks.releaseFiles).not.toHaveBeenCalled();
  });

  it('lets the files go once the Undo window ends', () => {
    const rows = rowsOf(saved('a'), job(video(1), { id: 'c', status: 'failed' }), job(video(1), { id: 'b', status: 'downloading' }));
    removeRows(rows, 'ios', true);
    expect(useHiddenRows.getState().ids).toEqual(['a', 'c']);
    expect(lastToast()).toMatchObject({ message: 'List cleared', weight: 'bulk' });
    expect(mocks.releaseFiles).not.toHaveBeenCalled();

    lastToast().commit?.();
    expect(mocks.releaseFiles).toHaveBeenCalledWith(['a', 'c']);
    expect(useHiddenRows.getState().ids).toEqual(['a', 'c']);
  });

  it('brings a row back once its job runs again: a new save of the same post continues a failed one', () => {
    removeRows(rowsOf(saved('a'), job(video(1), { id: 'c', status: 'failed' })), 'ios', true);
    expect(useHiddenRows.getState().ids).toEqual(['a', 'c']);
    mocks.jobs = { ...mocks.jobs, c: job(video(1), { id: 'c', status: 'downloading' }) };
    for (const listener of mocks.listeners) listener({ jobs: mocks.jobs });
    expect(useHiddenRows.getState().ids).toEqual(['a']);
  });

  it('does nothing when no row is finished', () => {
    removeRows(rowsOf(job(video(1), { id: 'b', status: 'downloading' })), 'ios', true);
    expect(mocks.showToast).not.toHaveBeenCalled();
    expect(mocks.tap).not.toHaveBeenCalled();
    expect(useHiddenRows.getState().ids).toEqual([]);
  });
});

describe('shareRow', () => {
  it('shares the file the app kept for the row', async () => {
    mocks.shareFile.mockResolvedValue(undefined);
    await shareRow(rowOf(saved('a', { assetId: 'ph://1' })), 'ios');
    expect(mocks.shareFile).toHaveBeenCalledWith('file:///caches/downloads/a-1/clip.mp4', 'video');
    expect(mocks.savedFileUri).not.toHaveBeenCalled();
  });

  it("sends the post's text with the file when asked to, and says so when the text was copied instead", async () => {
    const row = rowOf(saved('a'));
    mocks.shareFileWithText.mockResolvedValueOnce('together');
    await shareRow(row, 'ios', true);
    expect(mocks.shareFileWithText).toHaveBeenCalledWith('file:///caches/downloads/a-1/clip.mp4', 'video', 'Liftoff');
    expect(mocks.shareFile).not.toHaveBeenCalled();
    expect(mocks.showToast).not.toHaveBeenCalled();

    mocks.shareFileWithText.mockResolvedValueOnce('textCopied');
    await shareRow(row, 'android', true);
    expect(lastToast()).toMatchObject({ message: 'Text copied' });
  });

  it("takes the saved asset's file when the phone has cleared the app's cache", async () => {
    mocks.shareFile.mockResolvedValue(undefined);
    mocks.savedFileUri.mockResolvedValueOnce('file:///Pictures/X%20Downloader/clip.mp4');
    mocks.fileExists.mockReturnValueOnce(false);
    await shareRow(rowOf(saved('a', { assetId: 'content://media/1' })), 'android');
    expect(mocks.fileExists).toHaveBeenCalledWith('file:///caches/downloads/a-1/clip.mp4');
    expect(mocks.shareFile.mock.calls).toEqual([['file:///Pictures/X%20Downloader/clip.mp4', 'video']]);
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it('downloads again what the gallery refused, once its file is gone: it was never saved anywhere', async () => {
    mocks.fileExists.mockReturnValue(false);
    const refused = job(video(1), { id: 'r', status: 'failed', stage: 'save', fileUri: 'file:///caches/downloads/r-1/clip.mp4' });
    await shareRow(rowOf(refused), 'android');
    expect(mocks.shareFile).not.toHaveBeenCalled();
    expect(mocks.showToast).not.toHaveBeenCalled();
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.retry).toHaveBeenCalledWith('r');
  });

  it("falls back to the saved asset's file, else says it can't find it", async () => {
    mocks.shareFile.mockResolvedValue(undefined);
    mocks.savedFileUri.mockResolvedValueOnce('ph-file://1');
    const row = rowOf(saved('a', { fileUri: undefined, assetId: 'ph://1' }));
    await shareRow(row, 'ios');
    expect(mocks.savedFileUri).toHaveBeenCalledWith('ph://1', 'file-1');
    expect(mocks.shareFile).toHaveBeenCalledWith('ph-file://1', 'video');

    mocks.shareFile.mockClear();
    mocks.savedFileUri.mockResolvedValueOnce(undefined);
    await shareRow(row, 'ios');
    expect(mocks.shareFile).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({ message: 'Share it from Photos instead' });
  });
});

describe("a failed row's Retry", () => {
  const failed = (error: DownloadJob['error'], fields: Partial<DownloadJob> = {}) => job(video(1), { status: 'failed', error, ...fields });

  /** Taps the button of the row this job draws. */
  function tapButton(target: DownloadJob) {
    const row = rowOf(target);
    if (!row.action) throw new Error('no button');
    runListAction(row, row.action.kind, 'ios');
  }

  it('downloads again, with `start`', () => {
    tapButton(failed({ code: 'download_failed', message: 'x' }));
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.retry).toHaveBeenCalledWith('job-1');
  });

  it('downloads again when the file Photos refused is gone, as after Dismiss and a trip to the background', () => {
    tapButton(failed({ code: 'save_failed', message: 'x' }, { fileUri: undefined, stage: 'download' }));
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.retry).toHaveBeenCalledWith('job-1');
  });

  it('asks for Photos access in the settings when the system no longer asks', () => {
    tapButton(failed({ code: 'permission_denied', message: 'x', detail: 'blocked' }));
    expect(mocks.retry).not.toHaveBeenCalled();
    expect(lastToast()).toMatchObject({ message: 'Allow Photos access, then save again', icon: 'lock', haptic: 'warning' });

    lastToast().action?.run();
    expect(mocks.openAppSettings).toHaveBeenCalledTimes(1);
    expect(mocks.retry).not.toHaveBeenCalled();
  });
});

/** What the History holds of the video `index` of the post. */
const item = (index: number, fields: Partial<SavedItem> = {}): SavedItem => ({
  id: `100:${index}`,
  savedAt: 50 - index,
  url: 'https://x.com/nasa/status/100',
  name: 'NASA',
  handle: 'nasa',
  text: 'Liftoff',
  type: 'video',
  index,
  total: 2,
  ...fields,
});
const remembered = () => useHistory.getState().items.map(({ id }) => id);

describe('the History', () => {
  it('forgets what is removed from the downloads list, at once, and Undo brings it back', () => {
    useHistory.setState({ items: [item(1), item(2)] });
    removeRows(rowsOf(saved('a')), 'android', false);
    expect(remembered()).toEqual(['100:2']);

    lastToast().undo?.run();
    expect(remembered()).toEqual(['100:1', '100:2']);
    expect(useHiddenRows.getState().ids).toEqual([]);
  });

  it('keeps an older save of an item whose new one failed, when that row is removed', () => {
    useHistory.setState({ items: [item(1), item(2)] });
    removeRows(rowsOf(job(video(1), { id: 'again', status: 'failed' }), saved('b', { media: video(2) })), 'android', true);
    expect(useHiddenRows.getState().ids).toEqual(['again', 'b']);
    expect(remembered()).toEqual(['100:1']);
  });

  it('keeps an item that was saved twice while one of its two rows is left, and then the save of that row', () => {
    const batches = { first: { post: single }, second: { post: single } };
    const first = saved('first', { batchId: 'first', createdAt: 50, totalBytes: 120 });
    const second = saved('second', { batchId: 'second', createdAt: 60, totalBytes: 8 });
    const newest = item(1, { savedAt: 60, bytes: 8 });
    for (const [removed, left] of [
      [second, first],
      [first, second],
    ] as const) {
      useHistory.setState({ items: [newest, item(2)] });
      useHiddenRows.setState({ ids: [] });
      const rows = rowsOf(first, second).filter((row) => row.id === removed.id);
      mocks.batches = batches;
      removeRows(rows, 'android', false);
      expect(useHistory.getState().items.map(({ id, savedAt, bytes }) => [id, savedAt, bytes])).toEqual([
        ['100:1', left.createdAt, left.totalBytes],
        ['100:2', 48, undefined],
      ]);
      lastToast().undo?.run();
      expect(useHistory.getState().items[0]).toMatchObject({ id: '100:1', savedAt: 60, bytes: 8 });
      expect(remembered()).toEqual(['100:1', '100:2']);
    }
    useHiddenRows.setState({ ids: ['first'] });
    removeRows(
      rowsOf(first, second).filter((row) => row.id === 'second'),
      'android',
      false,
    );
    expect(remembered()).toEqual(['100:2']);
  });

  it('shares the newer file of an item that was saved twice', async () => {
    rowsOf(saved('best', { createdAt: 48 }), saved('small', { createdAt: 49 }));
    await shareItem(item(1), 'android');
    expect(mocks.shareFile).toHaveBeenLastCalledWith('file:///caches/downloads/small-1/clip.mp4', 'video');
  });

  it('keeps the pictures while Undo is offered for the last items, also when another bar ends with that', () => {
    // As the toasts do it: a new bar ends the one before it.
    let bar: ToastOptions | undefined;
    mocks.showToast.mockImplementation((next: ToastOptions) => {
      bar?.commit?.();
      bar = next;
    });
    const items = [item(1), item(2)];
    useHistory.setState({ items });
    removeItems([items[0]], 'android', false);
    removeItems([items[1]], 'android', false);
    expect(mocks.clearDiskCache).not.toHaveBeenCalled();
    bar?.undo?.run();
    expect(remembered()).toEqual(['100:2']);
  });

  it('takes the loaded pictures along with its last item, once Undo is gone', () => {
    const items = [item(1), item(2)];
    useHistory.setState({ items });
    removeItems([items[0]], 'android', false);
    lastToast().commit?.();
    expect(mocks.clearDiskCache).not.toHaveBeenCalled();
    removeItems([items[1]], 'android', false);
    expect(mocks.clearDiskCache).not.toHaveBeenCalled();
    lastToast().commit?.();
    expect(mocks.clearDiskCache).toHaveBeenCalledTimes(1);

    useHistory.setState({ items });
    removeRows(rowsOf(saved('a')), 'android', true);
    lastToast().commit?.();
    expect(mocks.clearDiskCache).toHaveBeenCalledTimes(1);
  });

  it('loses an item, or with Clear all of them, with an Undo', () => {
    const items = [item(1), item(2)];
    useHistory.setState({ items });
    removeItems([items[0]], 'android', false);
    expect(remembered()).toEqual(['100:2']);
    expect(lastToast()).toMatchObject({ message: 'Removed from the list', weight: 'single' });
    lastToast().undo?.run();
    expect(remembered()).toEqual(['100:1', '100:2']);

    removeItems(items, 'android', true);
    expect(remembered()).toEqual([]);
    expect(lastToast()).toMatchObject({ message: 'History cleared', weight: 'bulk' });
    lastToast().undo?.run();
    expect(remembered()).toEqual(['100:1', '100:2']);
    expect(mocks.releaseFiles).not.toHaveBeenCalled();
  });

  it('lets the files of this run go once the Undo window ends, but not those of a later save', () => {
    rowsOf(saved('old', { createdAt: 49 }), saved('new', { createdAt: 90 }), saved('other', { createdAt: 48, media: video(2) }));
    removeItems([item(1)], 'android', false);
    lastToast().commit?.();
    expect(mocks.releaseFiles).toHaveBeenCalledWith(['old']);
  });

  it('does nothing without items', () => {
    removeItems([], 'android', true);
    expect(mocks.showToast).not.toHaveBeenCalled();
  });

  it('shares the file the app still has, else the one in the Gallery, and says when there is none', async () => {
    rowsOf(saved('a', { createdAt: 49 }));
    await shareItem(item(1), 'ios');
    expect(mocks.shareFile).toHaveBeenLastCalledWith('file:///caches/downloads/a-1/clip.mp4', 'video');

    mocks.jobs = {};
    mocks.savedFileUri.mockResolvedValue('file:///storage/emulated/0/Pictures/X Downloader/clip.mp4');
    await shareItem(item(1, { assetId: 'content://media/7', fileName: 'nasa_100_1.mp4' }), 'android');
    expect(mocks.savedFileUri).toHaveBeenLastCalledWith('content://media/7', 'nasa_100_1.mp4');
    expect(mocks.shareFile).toHaveBeenLastCalledWith('file:///storage/emulated/0/Pictures/X Downloader/clip.mp4', 'video');
    expect(mocks.showToast).not.toHaveBeenCalled();

    mocks.savedFileUri.mockResolvedValue(undefined);
    await shareItem(item(1, { assetId: 'content://media/7', fileName: 'nasa_100_1.mp4' }), 'android');
    expect(lastToast()).toMatchObject({ message: "Can't find it in Gallery" });
  });

  it('sends the post’s text along when asked to', async () => {
    rowsOf(saved('a', { createdAt: 49 }));
    mocks.shareFileWithText.mockResolvedValue('together');
    await shareItem(item(1), 'android', true);
    expect(mocks.shareFileWithText).toHaveBeenCalledWith('file:///caches/downloads/a-1/clip.mp4', 'video', 'Liftoff');
  });
});
