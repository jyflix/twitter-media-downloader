/** The Save dot (docs/DESIGN.md 2.3, 11.2). */
import { describe, expect, it } from 'vitest';

import type { JobStatus } from '@/core/downloads';

import { isTransferRunning, showSaveDot } from '../save-dot';

const jobs = (...statuses: JobStatus[]) => Object.fromEntries(statuses.map((status, index) => [`job-${index}`, { status }]));

describe('isTransferRunning', () => {
  it('is false with no jobs', () => {
    expect(isTransferRunning({})).toBe(false);
  });

  it('is true while any job waits, downloads or saves', () => {
    expect(isTransferRunning(jobs('done', 'queued'))).toBe(true);
    expect(isTransferRunning(jobs('downloading'))).toBe(true);
    expect(isTransferRunning(jobs('failed', 'saving', 'cancelled'))).toBe(true);
  });

  it('is false once every job has finished, failed or been cancelled', () => {
    expect(isTransferRunning(jobs('done', 'failed', 'cancelled'))).toBe(false);
  });

  it('counts a job waiting for the connection, which continues by itself', () => {
    expect(isTransferRunning({ a: { status: 'paused', pauseReason: 'offline' } })).toBe(true);
  });

  it('ignores a job held for Undo and one paused by a relaunch', () => {
    expect(isTransferRunning({ a: { status: 'paused', pauseReason: 'cancel' } })).toBe(false);
    expect(isTransferRunning({ a: { status: 'paused', pauseReason: 'relaunch' } })).toBe(false);
  });
});

describe('showSaveDot', () => {
  it('shows while a transfer runs and Library or Settings is selected', () => {
    expect(showSaveDot(true, 'library')).toBe(true);
    expect(showSaveDot(true, 'settings')).toBe(true);
  });

  it('hides on the Save tab, where the transfer is on screen', () => {
    expect(showSaveDot(true, 'index')).toBe(false);
  });

  it('hides when nothing runs', () => {
    expect(showSaveDot(false, 'library')).toBe(false);
  });
});
