import { describe, expect, it } from 'vitest';

import { t } from '@/copy';
import {
  BACK_ONLINE_MS,
  GLYPH_ONLY_SCALE,
  initialOfflinePhase,
  nextOfflinePhase,
  type OfflinePhase,
  offlineCopy,
  showsOfflineLabel,
} from '@/features/shell/offline-status';

const network = (offline: boolean) => ({ type: 'network', offline }) as const;
const EXPIRE = { type: 'expire' } as const;

/** The phases a run of events walks through, from a launch online or offline. */
function walk(start: boolean, events: readonly (boolean | 'expire')[]): (OfflinePhase | null)[] {
  let phase = initialOfflinePhase(start);
  const seen = [phase];
  for (const event of events) {
    phase = nextOfflinePhase(phase, event === 'expire' ? EXPIRE : network(event));
    seen.push(phase);
  }
  return seen;
}

describe('the offline status (6.22)', () => {
  it('shows nothing at an online launch, and "Offline" at an offline one', () => {
    expect(initialOfflinePhase(false)).toBeNull();
    expect(initialOfflinePhase(true)).toBe('offline');
  });

  it('turns into "Back online" when the connection returns, then leaves when its hold expires', () => {
    expect(walk(false, [true, false, 'expire'])).toEqual([null, 'offline', 'back', null]);
  });

  it('never says "Back online" without "Offline" before it', () => {
    expect(walk(false, [false, 'expire', false])).toEqual([null, null, null, null]);
  });

  it('goes back to "Offline" when the connection drops again during the hold, and that hold no longer ends it', () => {
    expect(walk(true, [false, true, 'expire'])).toEqual(['offline', 'back', 'offline', 'offline']);
  });

  it('holds "Back online" for 1500 ms (dur.backOnline)', () => {
    expect(BACK_ONLINE_MS).toBe(1500);
  });

  it('reads and announces each phase with its own copy', () => {
    expect(offlineCopy('offline')).toEqual({ label: 'offline.status', announcement: 'a11y.offline.off' });
    expect(offlineCopy('back')).toEqual({ label: 'offline.back', announcement: 'a11y.offline.back' });
    expect(t(offlineCopy('offline').label)).toBe('Offline');
    expect(t(offlineCopy('back').label)).toBe('Back online');
    expect(t(offlineCopy('offline').announcement)).toBe("You're offline. Saves continue when you're back.");
    expect(t(offlineCopy('back').announcement)).toBe('Back online.');
  });

  it('keeps its words below font scale 1.3 and shows the glyph alone from there', () => {
    expect(GLYPH_ONLY_SCALE).toBe(1.3);
    expect(showsOfflineLabel(600, 1)).toBe(true);
    expect(showsOfflineLabel(600, 1.29)).toBe(true);
    expect(showsOfflineLabel(600, 1.3)).toBe(false);
    expect(showsOfflineLabel(600, 3.1)).toBe(false);
  });

  it("shows the glyph alone where its words would cut off the app's name", () => {
    expect(showsOfflineLabel(360, 1)).toBe(true);
    expect(showsOfflineLabel(360, 1.2)).toBe(false);
    expect(showsOfflineLabel(320, 1)).toBe(false);
    // A text size below the default doesn't make the rest of the header smaller.
    expect(showsOfflineLabel(320, 0.85)).toBe(false);
  });
});
