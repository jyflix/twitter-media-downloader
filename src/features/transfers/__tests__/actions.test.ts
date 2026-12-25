/** Share in the Dock for a batch that Photos refused (src/features/transfers/actions.ts): which file it sends, or none. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DownloadJob } from '@/core/downloads';

import { job, video } from './fixtures';

const mocks = vi.hoisted(() => ({
  jobs: [] as DownloadJob[],
  gone: [] as string[],
  retryBatch: vi.fn(),
  start: vi.fn(),
  shareFile: vi.fn(async () => undefined),
}));

vi.mock('@/core/downloads', () => ({
  batchJobs: () => mocks.jobs,
  shareJob: (jobs: DownloadJob[]) => jobs.find((target) => !!target.fileUri),
  jobProgress: () => undefined,
  keptShare: () => undefined,
  useDownloads: { getState: () => ({ retryBatch: mocks.retryBatch }) },
}));
vi.mock('@/core/files', () => ({ fileExists: (uri: string | undefined) => !!uri && !mocks.gone.includes(uri) }));
vi.mock('@/core/haptics', () => ({ haptics: { start: mocks.start } }));
vi.mock('@/core/saver', () => ({ openAppSettings: vi.fn() }));
vi.mock('@/core/share', () => ({ shareFile: mocks.shareFile }));
vi.mock('@/features/toast/store', () => ({ showToast: vi.fn() }));

const { shareBatch } = await import('../actions');

const refused = (id: string) => job(video(1), { id, status: 'failed', stage: 'save', fileUri: `file:///caches/downloads/${id}.mp4` });

describe('shareBatch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.jobs = [refused('a'), refused('b')];
    mocks.gone = [];
  });

  it('shares the first file', () => {
    shareBatch('batch-1');
    expect(mocks.shareFile.mock.calls).toEqual([['file:///caches/downloads/a.mp4', 'video']]);
  });

  it('passes over a file that is gone', () => {
    mocks.gone = ['file:///caches/downloads/a.mp4'];
    shareBatch('batch-1');
    expect(mocks.shareFile.mock.calls).toEqual([['file:///caches/downloads/b.mp4', 'video']]);
    expect(mocks.retryBatch).not.toHaveBeenCalled();
  });

  it("downloads them again when the phone has cleared the app's cache", () => {
    mocks.gone = mocks.jobs.map(({ fileUri }) => fileUri ?? '');
    shareBatch('batch-1');
    expect(mocks.shareFile).not.toHaveBeenCalled();
    expect(mocks.start).toHaveBeenCalledTimes(1);
    expect(mocks.retryBatch).toHaveBeenCalledWith('batch-1');
  });
});
