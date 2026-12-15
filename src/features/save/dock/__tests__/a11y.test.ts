/** What the Dock says to screen readers (docs/DESIGN.md 12.1, 12.2, 6.2). */
import { describe, expect, it } from 'vitest';

import type { DockButton, DockCaption, DockCharge } from '../../dock-model';
import { hintAnnouncement, primaryAccessibility } from '../a11y';

const save: DockButton = {
  kind: 'button',
  label: 'Save video · 24 MB',
  shortLabel: 'Save video',
  accessibilityLabel: 'Save video, about 24 megabytes',
  accessibilityHint: 'Best quality · Saves to Photos',
  icon: 'arrow-down-to-line',
  disabled: false,
  loading: false,
  action: { type: 'save' },
};

const charge: DockCharge = {
  kind: 'charge',
  phase: 'running',
  fraction: 0.62,
  left: '62%',
  right: '14.9 of 24.0 MB',
  accessibilityLabel: 'Downloading video',
  accessibilityValue: { min: 0, max: 100, now: 62, text: '62 percent, 14.9 of 24 megabytes' },
};

describe('primaryAccessibility', () => {
  it('reads a button by its full spoken label and the caption as its hint', () => {
    expect(primaryAccessibility(save)).toEqual({
      role: 'button',
      label: 'Save video, about 24 megabytes',
      hint: 'Best quality · Saves to Photos',
      state: { disabled: false, busy: false },
    });
  });

  it('falls back to the visible label', () => {
    expect(primaryAccessibility({ ...save, accessibilityLabel: undefined, accessibilityHint: undefined }).label).toBe('Save video · 24 MB');
  });

  it('makes the loading primary busy and disabled (row 6)', () => {
    const finding: DockButton = { ...save, label: 'Finding post…', disabled: true, loading: true, accessibilityLabel: undefined };
    expect(primaryAccessibility(finding).state).toEqual({ disabled: true, busy: true });
  });

  it('makes the Charge a progressbar with the paced value', () => {
    expect(primaryAccessibility(charge)).toEqual({
      role: 'progressbar',
      label: 'Downloading video',
      state: { disabled: false, busy: false },
      value: { min: 0, max: 100, now: 62, text: '62 percent, 14.9 of 24 megabytes' },
    });
  });
});

describe('hintAnnouncement', () => {
  const hint: DockCaption = { text: 'Paste a link to an X or Telegram post', icon: 'info', tone: 'secondary', focusable: true };

  it('announces inline hints on rows 1–5', () => {
    expect(hintAnnouncement(5, hint)).toBe('Paste a link to an X or Telegram post');
    expect(hintAnnouncement(4, { ...hint, text: 'No X or Telegram link on your clipboard' })).toBe(
      'No X or Telegram link on your clipboard',
    );
  });

  it('never announces a caption without an icon, or later rows', () => {
    expect(hintAnnouncement(2, { text: 'Tap Paste link to check this post', tone: 'secondary', focusable: true })).toBeUndefined();
    expect(hintAnnouncement(6, hint)).toBeUndefined();
    expect(hintAnnouncement(23, hint)).toBeUndefined();
    expect(hintAnnouncement(5, null)).toBeUndefined();
  });
});
