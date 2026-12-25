/**
 * The downloads list's Remove, Clear, Share and Retry (src/features/downloads/actions.ts): rows leave the list for this
 * run with an Undo, the files kept for them go only once the Undo window ends, Share finds the file while it's kept, and
 * Retry always does something.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DownloadJob } from '@/core/downloads';
import type { ToastOptions } from '@/features/toast/store';
import { job, post, video } from '@/features/transfers/__tests__/fixtures';

const mocks = vi.hoisted(() => ({
  jobs: {} as Record<string, DownloadJob>,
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
  savedFileUri: vi.fn<(assetId: string) => Promise<string | undefined>>(),
}));

vi.mock('react-native', () => ({ Keyboard: { dismiss: vi.fn() }, Linking: { openURL: vi.fn() } }));
vi.mock('@/core/downloads', () => ({
  useDownloads: {
    getState: () => ({ jobs: mocks.jobs, releaseFiles: mocks.releaseFiles, retry: mocks.retry }),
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

const { removeRows, runListAction, shareRow } = await import('../actions');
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
    new Set(),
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
  mocks.fileExists.mockReturnValue(true);
  useHiddenRows.setState({ ids: [] });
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
    expect(mocks.savedFileUri).toHaveBeenCalledWith('ph://1');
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
