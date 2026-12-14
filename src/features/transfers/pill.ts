/**
 * The TransferPill's content and pace (docs/DESIGN.md 6.20, 9.5, 12.2). `pillSummary()` in src/core/downloads.ts
 * decides which state shows (the most pressing first); these turn it into the pill's lead, text, accessibility and
 * tap, and keep its text to one change per second. Plain TypeScript.
 *
 * | Kind | Lead | Text | Tap |
 * |---|---|---|---|
 * | active | 20 pt ring | "Saving video · 62%", "Saving 3 items · 46%" | opens /transfers |
 * | active, offline | `wifi-off` | "Waiting for connection · 46%" | opens /transfers |
 * | paused (relaunch, Android) | `pause` | "Paused · Resume" | resumes |
 * | ready | `image-down` | "1 download ready · Save" | saves |
 * | interrupted | `circle-alert`, `text.secondary` (nothing failed) | "1 save interrupted · Review" | opens /transfers |
 * | done | `circle-check`, `status.success` | "Saved 2 items" (2.5 s, 10 s with a screen reader) | opens /transfers |
 * | failed | `circle-alert`, `status.danger` | "1 save failed · Review" (until tapped or retried) | opens /transfers |
 */
import { copyFor, type Side } from '@/copy';
import type { DownloadJob, PillSummary } from '@/core/downloads';
import { formatInteger } from '@/engine/format';
import type { MediaType } from '@/engine/types';
import { spoken } from '@/features/toast/spoken';
import type { ColorToken, IconName } from '@/ui';
import { displayPercent } from '@/ui/progress';

import { typeWord } from './rows';

/** How long "Saved 2 items" stays (6.20), and with a screen reader on (12.4). */
export const PILL_DONE_MS = 2500;
export const PILL_DONE_SCREEN_READER_MS = 10_000;

/** The pill's text changes at most once a second (9.5). */
export const PILL_TEXT_INTERVAL_MS = 1000;

export type PillTap = 'open' | 'resume' | 'saveAll';

export type PillLead =
  { readonly kind: 'ring'; readonly progress: number } | { readonly kind: 'icon'; readonly icon: IconName; readonly color: ColorToken };

export interface PillContent {
  readonly kind: PillSummary['kind'];
  readonly lead: PillLead;
  readonly text: string;
  /** "46%": all the inline accessory shows next to the lead; undefined when the state has no percentage. */
  readonly percent?: string;
  readonly accessibilityLabel: string;
  readonly accessibilityHint?: string;
  readonly tap: PillTap;
  /** The tap marks the failures and interruptions so far as seen (`markReviewed()`), so the pill lets them go. */
  readonly review: boolean;
}

const SAVING = { video: 'transfers.pill.savingVideo', gif: 'transfers.pill.savingGif', photo: 'transfers.pill.savingPhoto' } as const;
const SAVED = { video: 'transfers.pill.savedVideo', gif: 'transfers.pill.savedGif', photo: 'transfers.pill.savedPhoto' } as const;

export function pillDoneMs(screenReader: boolean): number {
  return screenReader ? PILL_DONE_SCREEN_READER_MS : PILL_DONE_MS;
}

export function pillContent(summary: PillSummary, side: Side): PillContent {
  const { t, tp } = copyFor(side);
  const icon = (name: IconName, color: ColorToken = 'text.secondary'): PillLead => ({ kind: 'icon', icon: name, color });
  switch (summary.kind) {
    case 'active': {
      const number = displayPercent(summary.progress);
      const percent = `${number}%`;
      const media: MediaType = summary.media ?? 'video';
      if (summary.offline) {
        const text = t('transfers.pill.offline', { percent });
        // "Waiting for connection, 46 percent": the percentage spelled out (10.1).
        const heard = t('transfers.pill.offline', { percent: t('a11y.progress.milestone', { percent: String(number) }) });
        return { kind: 'active', lead: icon('wifi-off'), text, percent, ...opens(heard, t), tap: 'open', review: false };
      }
      const text =
        summary.count === 1
          ? t(SAVING[media], { percent })
          : t('transfers.pill.savingItems', { count: formatInteger(summary.count), percent });
      return {
        kind: 'active',
        lead: { kind: 'ring', progress: summary.progress },
        text,
        percent,
        // One label carries the destination: "Transfers: saving 3 items, 46 percent. Opens transfers." (6.20).
        accessibilityLabel: tp('a11y.pill.saving', summary.count, { type: typeWord(media, side), percent: String(number) }),
        tap: 'open',
        review: false,
      };
    }
    case 'paused': {
      const text = t('transfers.pill.paused');
      return {
        kind: 'paused',
        lead: icon('pause'),
        text,
        accessibilityLabel: spoken(text),
        accessibilityHint: t('a11y.pill.hintResume'),
        tap: 'resume',
        review: false,
      };
    }
    case 'ready': {
      const text = tp('transfers.pill.ready', summary.count);
      return {
        kind: 'ready',
        lead: icon('image-down'),
        text,
        accessibilityLabel: spoken(text),
        accessibilityHint: t('a11y.pill.hintSave'),
        tap: 'saveAll',
        review: false,
      };
    }
    case 'interrupted': {
      const text = tp('transfers.pill.interrupted', summary.count);
      return { kind: 'interrupted', lead: icon('circle-alert'), text, ...opens(text, t), tap: 'open', review: true };
    }
    case 'failed': {
      const text = tp('transfers.pill.failed', summary.count);
      return { kind: 'failed', lead: icon('circle-alert', 'status.danger'), text, ...opens(text, t), tap: 'open', review: true };
    }
    case 'done': {
      const text =
        summary.count === 1 ? t(SAVED[summary.media ?? 'video']) : t('transfers.pill.savedItems', { count: formatInteger(summary.count) });
      return { kind: 'done', lead: icon('circle-check', 'status.success'), text, ...opens(text, t), tap: 'open', review: false };
    }
  }
}

/** The label of a pill whose tap opens /transfers: its text as spoken ("1 save failed, Review"), and where it goes. */
function opens(text: string, t: ReturnType<typeof copyFor>['t']): { accessibilityLabel: string; accessibilityHint: string } {
  return { accessibilityLabel: spoken(text), accessibilityHint: t('a11y.pill.hintOpen') };
}

/**
 * The parts of a summary that change what the pill says, not just its number: a change here shows at once, while a
 * new percentage waits out the one-second pace.
 */
function shape(summary: PillSummary | undefined): string {
  if (!summary) return 'none';
  switch (summary.kind) {
    case 'active':
      return `active:${summary.count}:${summary.media ?? ''}:${summary.offline}`;
    case 'done':
      return `done:${summary.batchId}:${summary.count}`;
    default:
      return `${summary.kind}:${summary.count}`;
  }
}

/** When `next` may replace the summary shown since `shownAt`: now for a new state, else a second after the last change. */
export function pillShowAt(shown: PillSummary | undefined, shownAt: number, next: PillSummary | undefined, now: number): number {
  if (shape(shown) !== shape(next)) return now;
  return Math.max(now, shownAt + PILL_TEXT_INTERVAL_MS);
}

/**
 * 6.20: within the same batches the pill never goes backward. The count already covers every item of a running batch
 * (`pillSummary()`); the percentage can still dip when a size arrives late or a failed item restarts, so it holds the
 * shown value until the batch passes it. New batches start their own count.
 */
export function steadyPill(shown: PillSummary | undefined, next: PillSummary | undefined): PillSummary | undefined {
  if (shown?.kind !== 'active' || next?.kind !== 'active' || next.progress >= shown.progress) return next;
  const same = shown.batchIds.length === next.batchIds.length && shown.batchIds.every((batchId) => next.batchIds.includes(batchId));
  return same ? { ...next, progress: shown.progress } : next;
}

/** Whether two summaries draw the same pill, so nothing needs to re-render. */
export function samePill(a: PillSummary | undefined, b: PillSummary | undefined): boolean {
  if (shape(a) !== shape(b)) return false;
  if (a?.kind === 'active' && b?.kind === 'active') return displayPercent(a.progress) === displayPercent(b.progress);
  return true;
}

/** Every item of the batch has stopped: saved, failed or cancelled. Nothing runs, waits, or is ready to save. */
export function hasEnded(jobs: readonly DownloadJob[]): boolean {
  return jobs.length > 0 && jobs.every((job) => job.status === 'done' || job.status === 'failed' || job.status === 'cancelled');
}

/**
 * What the transfer announcer says when a batch ends off screen (12.2): the pill's words as spoken, "Saved 2 items" or
 * "1 save failed, Review". Nothing for a batch the user canceled: the Undo bar spoke for it.
 */
export function endedAnnouncement(jobs: readonly DownloadJob[], side: Side): string | undefined {
  const { t, tp } = copyFor(side);
  if (jobs.some((job) => job.status === 'cancelled')) return undefined;
  const failed = jobs.filter((job) => job.status === 'failed').length;
  if (failed > 0) return spoken(tp('transfers.pill.failed', failed));
  const saved = jobs.filter((job) => job.status === 'done');
  const [first] = saved;
  if (!first) return undefined;
  return saved.length === 1 ? t(SAVED[first.media.type]) : t('transfers.pill.savedItems', { count: formatInteger(saved.length) });
}
