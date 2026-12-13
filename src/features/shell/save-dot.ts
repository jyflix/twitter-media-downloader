/**
 * The Save dot (docs/DESIGN.md 2.3, 11.2), the app's only tab badge: it marks the Save tab while a transfer runs and
 * another tab is selected.
 */
import type { DownloadJob, JobStatus } from '@/core/downloads';

/** A job that is waiting its turn, downloading or saving is part of a running transfer. */
const RUNNING: readonly JobStatus[] = ['queued', 'downloading', 'saving'];

export function isTransferRunning(jobs: Readonly<Record<string, Pick<DownloadJob, 'status'>>>): boolean {
  return Object.values(jobs).some((job) => RUNNING.includes(job.status));
}

/** `selectedTab` is the selected tab's route name; `index` is Save. */
export function showSaveDot(transferRunning: boolean, selectedTab: string): boolean {
  return transferRunning && selectedTab !== 'index';
}
