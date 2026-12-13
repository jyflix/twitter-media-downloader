/**
 * The Save dot (docs/DESIGN.md 2.3, 11.2), the app's only tab badge: it marks the Save tab while a transfer runs and
 * another tab is selected.
 */
import type { DownloadJob, JobStatus } from '@/core/downloads';

/** A job that is waiting its turn, downloading or saving is part of a running transfer. */
const RUNNING: readonly JobStatus[] = ['queued', 'downloading', 'saving'];

/**
 * Same rule as `isLive()` in @/core/downloads, kept here as a type-only import so this stays a pure module: a job
 * paused because the phone went offline continues by itself, so it still counts. A job held for Undo doesn't.
 */
function isRunning(job: Pick<DownloadJob, 'status' | 'pauseReason'>): boolean {
  return RUNNING.includes(job.status) || (job.status === 'paused' && job.pauseReason === 'offline');
}

export function isTransferRunning(jobs: Readonly<Record<string, Pick<DownloadJob, 'status' | 'pauseReason'>>>): boolean {
  return Object.values(jobs).some(isRunning);
}

/** `selectedTab` is the selected tab's route name; `index` is Save. */
export function showSaveDot(transferRunning: boolean, selectedTab: string): boolean {
  return transferRunning && selectedTab !== 'index';
}
