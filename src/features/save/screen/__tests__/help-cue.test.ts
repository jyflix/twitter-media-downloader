import { describe, expect, it } from 'vitest';

import {
  type CueLaunch,
  type CueScene,
  cueAllowed,
  cuePlayed,
  HELP_CUE,
  NEW_LAUNCH,
  nextCueDelay,
  startVisit,
} from '@/features/save/screen/help-cue';

const CALM: CueScene = { idle: true, keyboardUp: false, saving: false, motionReduced: false, ready: true };

/** Plays every cue the visit allows, and returns their delays. */
function playVisit(launch: CueLaunch, helpSeen: boolean): { delays: number[]; launch: CueLaunch } {
  const delays: number[] = [];
  let current = launch;
  for (let delay = nextCueDelay(current, helpSeen); delay !== null; delay = nextCueDelay(current, helpSeen)) {
    delays.push(delay);
    current = cuePlayed(current);
  }
  return { delays, launch: current };
}

describe('the help cue (6.30)', () => {
  it('plays only on the calm idle screen, once the prefs have loaded', () => {
    expect(cueAllowed(CALM)).toBe(true);
    expect(cueAllowed({ ...CALM, idle: false })).toBe(false);
    expect(cueAllowed({ ...CALM, keyboardUp: true })).toBe(false);
    expect(cueAllowed({ ...CALM, saving: true })).toBe(false);
    expect(cueAllowed({ ...CALM, motionReduced: true })).toBe(false);
    expect(cueAllowed({ ...CALM, ready: false })).toBe(false);
  });

  it('waits for the idle screen to show', () => {
    expect(nextCueDelay(NEW_LAUNCH, false)).toBeNull();
    expect(nextCueDelay(NEW_LAUNCH, true)).toBeNull();
  });

  it('until the how-to is opened: 3 cues a launch, 1500 ms after the idle screen shows, then every 7000 ms', () => {
    expect(HELP_CUE).toMatchObject({ firstDelayMs: 1500, intervalMs: 7000, unseenPerLaunch: 3 });
    const { delays } = playVisit(startVisit(NEW_LAUNCH), false);
    expect(delays).toEqual([1500, 7000, 7000]);
  });

  it('until then, a new visit continues the launch: 1500 ms after it shows, and never past 3 cues', () => {
    const first = cuePlayed(startVisit(NEW_LAUNCH));
    const { delays, launch } = playVisit(startVisit(first), false);
    expect(delays).toEqual([1500, 7000]);
    expect(launch.played).toBe(3);
    expect(playVisit(startVisit(launch), false).delays).toEqual([]);
  });

  it('after the how-to was opened: one cue a launch, when the idle screen first shows', () => {
    expect(playVisit(startVisit(NEW_LAUNCH), true).delays).toEqual([1500]);
  });

  it('after that, a first visit that ended before its cue leaves the launch without one', () => {
    const second = startVisit(startVisit(NEW_LAUNCH));
    expect(nextCueDelay(second, true)).toBeNull();
  });

  it('after that, a launch that already played its cues plays no more, even when the how-to opens meanwhile', () => {
    const played = cuePlayed(cuePlayed(startVisit(NEW_LAUNCH)));
    expect(nextCueDelay(played, true)).toBeNull();
    expect(nextCueDelay(played, false)).toBe(HELP_CUE.intervalMs);
  });

  it('counts cues per visit and per launch', () => {
    const visit = startVisit(cuePlayed(startVisit(NEW_LAUNCH)));
    expect(visit).toEqual({ played: 1, visit: 2, playedThisVisit: 0 });
    expect(cuePlayed(visit)).toEqual({ played: 2, visit: 2, playedThisVisit: 1 });
  });
});
