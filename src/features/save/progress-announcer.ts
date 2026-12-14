/**
 * Progress milestone announcements (docs/DESIGN.md 12.5). The Charge moves at 60 fps; a screen reader hears a few
 * calm lines instead: the start line, 25/50/75 percent, "Waiting for X" after a long stall, "Download resumed" when
 * bytes come back (or after the Undo of a cancel), and the saving line when Photos takes a while.
 *
 * `nextAnnouncement(state, sample)` is pure and the clock comes in the sample: the save flow calls it on each progress
 * event, and again at `wakeAt`, the next moment a line could come due with no new progress (a stall, the start line,
 * the 5 s spacing). It returns the line to `announce()`, or null. The done line (D + 180) belongs to the save flow.
 */
import { copyFor, type Side } from '@/copy';
import { formatInteger } from '@/engine/format';

/** What the Charge says it saves: one video, GIF or photo, or several items. */
export type AnnouncedKind = 'video' | 'gif' | 'photo' | 'items';

export interface ProgressSample {
  /** The clock, in ms. */
  readonly now: number;
  /**
   * Where the transfer is. `offline`: paused until the connection returns (9.6). `held`: canceled, in its Undo
   * window. `ended`: done, failed, partial, or canceled for good.
   */
  readonly phase: 'downloading' | 'saving' | 'offline' | 'held' | 'ended';
  /** Progress, 0 to 1, against a known total (the real one, or the estimate capped at 0.95). Undefined without one. */
  readonly fraction?: number;
  /** Bytes received so far across the transfer. */
  readonly bytes: number;
  /** When the current stall began (2 s without bytes, 9.5); undefined while bytes flow. */
  readonly stalledSince?: number;
  /** Items saved so far, of how many (batches say "50 percent, 2 of 4 saved"). */
  readonly saved: number;
  readonly total: number;
  readonly kind: AnnouncedKind;
  /** Save to Photos (Gallery) on, or the Library only. */
  readonly savingTo: 'photos' | 'library';
  readonly side: Side;
  /**
   * The 12.5 gate: a screen reader runs, the app is active, Save is the focused route with nothing above it, and the
   * transfer is the one the Dock shows. While it's closed, lines that come due are dropped, not saved for later.
   */
  readonly gate: boolean;
}

export interface AnnouncerState {
  /** T0: Save pressed (4.3). */
  readonly t0: number;
  /** The start line was spoken, or skipped. */
  readonly started: boolean;
  readonly lastSpokenAt?: number;
  /** The highest milestone passed, and the highest spoken or counted as spoken (rule 1). */
  readonly reached: number;
  readonly spokenUpTo: number;
  /** The stall under way: when it began, and whether its line was spoken or dropped (`done`). */
  readonly stall?: { readonly since: number; readonly done: boolean; readonly spoken: boolean };
  /** Bytes received when an offline pause began. */
  readonly offlineBytes?: number;
  /** Bytes came back after a spoken stall or an offline pause. */
  readonly resumeDue: boolean;
  /** "Download resumed" is due at this time, after the Undo of a cancel (rule 6). */
  readonly resumeAt?: number;
  /** S, the last byte. */
  readonly savingSince?: number;
  readonly savingDone: boolean;
  /** Silent from now on (rule 8). */
  readonly ended: boolean;
}

export interface AnnouncementStep {
  readonly message: string | null;
  readonly state: AnnouncerState;
  /** When to call again without a new sample; null when nothing can come due by itself. */
  readonly wakeAt: number | null;
}

/** The start line plays at T0 + 400 if the download is still running (12.5, rule 5). */
export const START_LINE_DELAY_MS = 400;
/** Lines from this announcer are at least this far apart (rule 1). */
export const LINE_SPACING_MS = 5000;
/** A stall is announced once it has lasted this long. */
export const STALL_LINE_AFTER_MS = 5000;
/** The saving line plays at S + 1500 if the save isn't done. */
export const SAVING_LINE_AFTER_MS = 1500;
/** "Download resumed" plays this long after the Undo of a cancel (rule 6). */
export const UNDO_LINE_DELAY_MS = 400;
/** The milestones, in percent. Estimates stop at 95%, so 75 is the last (rule 4). */
export const MILESTONES = [25, 50, 75] as const;

/** A transfer starts with nothing said. */
export function startAnnouncer(t0: number): AnnouncerState {
  return { t0, started: false, reached: 0, spokenUpTo: 0, resumeDue: false, savingDone: false, ended: false };
}

/** The Undo of a cancel resumed the transfer: "Download resumed" 400 ms later. Spoken milestones stay spoken (rule 6). */
export function noteUndo(state: AnnouncerState, at: number): AnnouncerState {
  return state.ended ? state : { ...state, resumeAt: at + UNDO_LINE_DELAY_MS };
}

type Line = 'start' | 'resumed' | 'stalled' | 'milestone' | 'saving' | 'undoResumed';

interface Candidate {
  readonly line: Line;
  readonly due: number;
}

export function nextAnnouncement(state: AnnouncerState, sample: ProgressSample): AnnouncementStep {
  if (state.ended) return { message: null, state, wakeAt: null };
  if (sample.phase === 'ended') return { message: null, state: { ...state, ended: true }, wakeAt: null };
  // Silent during the Undo window (rule 8). What was passed meanwhile counts as spoken.
  if (sample.phase === 'held') {
    return {
      message: null,
      state: { ...state, spokenUpTo: state.reached, stall: undefined, resumeDue: false, offlineBytes: undefined },
      wakeAt: null,
    };
  }

  const s = observe(state, sample);
  const candidates = due(s, sample);
  const now = sample.now;
  const ready = candidates.filter((candidate) => candidate.due <= now);
  const spacingEnds = s.lastSpokenAt === undefined ? -Infinity : s.lastSpokenAt + LINE_SPACING_MS;

  if (!sample.gate) {
    // Lines that come due behind the gate are dropped, so nothing bursts out when it opens.
    const next = ready.reduce((current, candidate) => consume(current, candidate, false), s);
    return { message: null, state: next, wakeAt: wakeAt(due(next, sample), next, now) };
  }
  const [first] = ready;
  if (!first || now < spacingEnds) return { message: null, state: s, wakeAt: wakeAt(candidates, s, now) };

  const message = say(first.line, s, sample);
  const next = { ...consume(s, first, true), lastSpokenAt: now };
  return { message, state: next, wakeAt: wakeAt(due(next, sample), next, now) };
}

/** Takes in what the sample says: milestones passed, the stall, the offline pause, the last byte. */
function observe(state: AnnouncerState, sample: ProgressSample): AnnouncerState {
  // The start line is for a download still running at T0 + 400: a save that already finished downloading, or that
  // waits offline, skips it (rule 5).
  let s: AnnouncerState = state.started || sample.phase === 'downloading' ? state : { ...state, started: true };
  if (sample.phase === 'saving') {
    if (s.savingSince !== undefined) return s;
    // S: pending milestones are dropped (rule 2), and nothing else about the download matters now.
    return {
      ...s,
      savingSince: sample.now,
      spokenUpTo: s.reached,
      stall: undefined,
      resumeDue: false,
      offlineBytes: undefined,
      resumeAt: undefined,
    };
  }
  if (s.savingSince !== undefined) s = { ...s, savingSince: undefined, savingDone: false };
  // No total, no percentages (rule 3).
  const { fraction } = sample;
  if (fraction !== undefined) {
    let reached = 0;
    for (const milestone of MILESTONES) if (fraction * 100 >= milestone) reached = milestone;
    if (reached > s.reached) s = { ...s, reached };
  }
  if (sample.phase === 'offline') {
    // The offline notice speaks for the pause itself (rule 7).
    return { ...s, offlineBytes: s.offlineBytes ?? sample.bytes, stall: undefined };
  }
  if (s.offlineBytes !== undefined && sample.bytes > s.offlineBytes) s = { ...s, offlineBytes: undefined, resumeDue: true };
  if (sample.stalledSince !== undefined) {
    if (s.stall?.since !== sample.stalledSince) s = { ...s, stall: { since: sample.stalledSince, done: false, spoken: false } };
  } else if (s.stall) {
    s = { ...s, stall: undefined, resumeDue: s.resumeDue || s.stall.spoken };
  }
  return s;
}

/** The lines that are due, or will be, most important first. */
function due(s: AnnouncerState, sample: ProgressSample): Candidate[] {
  const candidates: Candidate[] = [];
  const downloading = sample.phase === 'downloading';
  if (s.resumeAt !== undefined && downloading) candidates.push({ line: 'undoResumed', due: s.resumeAt });
  if (!s.started) candidates.push({ line: 'start', due: s.t0 + START_LINE_DELAY_MS });
  if (s.stall && !s.stall.done && downloading) candidates.push({ line: 'stalled', due: s.stall.since + STALL_LINE_AFTER_MS });
  if (s.resumeDue && downloading) candidates.push({ line: 'resumed', due: sample.now });
  if (s.reached > s.spokenUpTo && sample.phase !== 'saving') candidates.push({ line: 'milestone', due: sample.now });
  if (s.savingSince !== undefined && !s.savingDone) candidates.push({ line: 'saving', due: s.savingSince + SAVING_LINE_AFTER_MS });
  return candidates;
}

/** The state once `candidate` was spoken, or dropped behind the gate. */
function consume(s: AnnouncerState, candidate: Candidate, spoken: boolean): AnnouncerState {
  switch (candidate.line) {
    case 'start':
      return { ...s, started: true };
    case 'undoResumed':
      // The Undo's line covers bytes coming back too.
      return { ...s, resumeAt: undefined, resumeDue: false };
    case 'resumed':
      return { ...s, resumeDue: false };
    case 'stalled':
      // Only a stall that was heard is followed by "Download resumed".
      return s.stall ? { ...s, stall: { ...s.stall, done: true, spoken } } : s;
    case 'milestone':
      return { ...s, spokenUpTo: s.reached };
    case 'saving':
      return { ...s, savingDone: true };
  }
}

function wakeAt(candidates: readonly Candidate[], s: AnnouncerState, now: number): number | null {
  const spacingEnds = s.lastSpokenAt === undefined ? -Infinity : s.lastSpokenAt + LINE_SPACING_MS;
  let earliest: number | null = null;
  for (const candidate of candidates) {
    const at = Math.max(candidate.due, spacingEnds);
    if (at > now && (earliest === null || at < earliest)) earliest = at;
  }
  return earliest;
}

function say(line: Line, s: AnnouncerState, sample: ProgressSample): string {
  const { t } = copyFor(sample.side);
  switch (line) {
    case 'start':
      // The Charge's label: "Downloading video", "Saving 4 items".
      if (sample.kind === 'items') return t('a11y.progress.items', { count: formatInteger(sample.total) });
      return t(START_KEYS[sample.kind]);
    case 'undoResumed':
    case 'resumed':
      return t('a11y.progress.resumed');
    case 'stalled':
      return t('a11y.progress.stalled');
    case 'milestone': {
      // A bare number, as in every spoken key (rule 10).
      const percent = formatInteger(s.reached);
      if (sample.total > 1) {
        return t('a11y.progress.milestoneBatch', { percent, saved: formatInteger(sample.saved), total: formatInteger(sample.total) });
      }
      return t('a11y.progress.milestone', { percent });
    }
    case 'saving':
      return sample.savingTo === 'photos' ? t('a11y.progress.saving') : t('a11y.progress.savingLibrary');
  }
}

const START_KEYS = {
  video: 'a11y.progress.video',
  gif: 'a11y.progress.gif',
  photo: 'a11y.progress.photo',
} as const;
