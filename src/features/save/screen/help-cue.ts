/**
 * When the Save header's help button plays its attention cue (docs/DESIGN.md 6.30): the ? tilts and settles while a
 * soft volt ring pulses out behind it. Plain TypeScript; src/features/save/components/help-button.tsx plays it.
 *
 * - Until the person has opened the how-to once (`helpSeen`, src/core/prefs.ts): up to 3 cues per launch, the first
 *   1500 ms after the idle screen shows, then every 7000 ms.
 * - After that: one cue per launch, 1500 ms after the idle screen first shows. If that first visit ends before it
 *   plays, the launch has none.
 * - Only while the idle screen is calm: no cue while the keyboard is up, a post or an error is on the canvas, or a
 *   save runs, and never under Reduce Motion. While one of these holds the wait stops; it starts over when the screen
 *   is calm again. A visit begins each time the idle canvas comes back.
 */

export const HELP_CUE = {
  /** After the idle screen shows. */
  firstDelayMs: 1500,
  /** Between cues on one visit. */
  intervalMs: 7000,
  /** Cues per launch until the how-to has been opened once. */
  unseenPerLaunch: 3,
  /** Cues per launch after that. */
  seenPerLaunch: 1,
} as const;

/** What the cue reads from the screen. */
export interface CueScene {
  /** The idle canvas is on screen: no post, no error, no load. */
  readonly idle: boolean;
  readonly keyboardUp: boolean;
  /** A save runs, on screen or in the background. */
  readonly saving: boolean;
  readonly motionReduced: boolean;
  /** The prefs have loaded, so `helpSeen` is known. */
  readonly ready: boolean;
}

/** What this launch has played so far. */
export interface CueLaunch {
  /** Cues played this launch. */
  readonly played: number;
  /** Idle visits started this launch; the first is 1. */
  readonly visit: number;
  /** Cues played on the current visit. */
  readonly playedThisVisit: number;
}

export const NEW_LAUNCH: CueLaunch = { played: 0, visit: 0, playedThisVisit: 0 };

/** The scene lets a cue play now. */
export function cueAllowed(scene: CueScene): boolean {
  return scene.ready && scene.idle && !scene.keyboardUp && !scene.saving && !scene.motionReduced;
}

/** A new idle visit begins (the idle canvas came back, or the launch's first one showed). */
export function startVisit(launch: CueLaunch): CueLaunch {
  return { ...launch, visit: launch.visit + 1, playedThisVisit: 0 };
}

/** A cue played. */
export function cuePlayed(launch: CueLaunch): CueLaunch {
  return { ...launch, played: launch.played + 1, playedThisVisit: launch.playedThisVisit + 1 };
}

/** How long to wait for the next cue of this visit, or null when the launch has no more. */
export function nextCueDelay(launch: CueLaunch, helpSeen: boolean): number | null {
  if (launch.visit === 0) return null;
  if (helpSeen) {
    if (launch.played >= HELP_CUE.seenPerLaunch || launch.visit > 1) return null;
    return HELP_CUE.firstDelayMs;
  }
  if (launch.played >= HELP_CUE.unseenPerLaunch) return null;
  return launch.playedThisVisit === 0 ? HELP_CUE.firstDelayMs : HELP_CUE.intervalMs;
}
