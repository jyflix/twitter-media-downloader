import { describe, expect, it } from 'vitest';

import { hostView } from '../host';
import type { ToastView } from '../store';
import { TOAST_EXIT_MS, TOAST_REPLACED_EXIT_MS } from '../timing';

const view = (id: number): ToastView => ({
  id,
  message: `Toast ${id}`,
  restored: false,
  countdown: { durationMs: 5000, spentMs: 0, since: 0 },
});

describe('hostView (4.3: a replaced toast exits in 120)', () => {
  it('draws the old toast once more, as replaced, when a newer one takes its place', () => {
    const old = view(1);
    expect(hostView(old, view(2))).toEqual({ view: old, replaced: true });
  });

  it('draws the latest toast at once otherwise: a first toast, an update of the same one, or none', () => {
    const latest = view(1);
    expect(hostView(undefined, latest)).toEqual({ view: latest, replaced: false });
    expect(hostView(view(1), latest)).toEqual({ view: latest, replaced: false });
    expect(hostView(view(1), undefined)).toEqual({ view: undefined, replaced: false });
  });

  it('exits a replaced toast faster than one that leaves on its own', () => {
    expect(TOAST_REPLACED_EXIT_MS).toBe(120);
    expect(TOAST_EXIT_MS).toBe(160);
  });
});
