/** What the Dock says to screen readers (docs/DESIGN.md 12.1, 12.2, 6.2). */
import { describe, expect, it } from 'vitest';

import type { DockButton, DockCaption, DockCharge } from '../../dock-model';
import { announcesDetected, detectedHint, hintAnnouncement, primaryAccessibility } from '../a11y';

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
  const hint: DockCaption = { text: 'Paste a link to a post on X', icon: 'info', tone: 'secondary', focusable: true };

  it('announces inline hints on rows 1–5', () => {
    expect(hintAnnouncement(5, hint)).toBe('Paste a link to a post on X');
    expect(hintAnnouncement(4, { ...hint, text: 'No X link on your clipboard' })).toBe('No X link on your clipboard');
  });

  it('never announces the idle caption, the detected check or later rows', () => {
    expect(hintAnnouncement(2, { text: "Copy a post's link in X, then tap Paste", tone: 'secondary', focusable: true })).toBeUndefined();
    expect(hintAnnouncement(5, { text: 'Looks like an X post', icon: 'circle-check', tone: 'success', focusable: true })).toBeUndefined();
    expect(hintAnnouncement(6, hint)).toBeUndefined();
    expect(hintAnnouncement(23, hint)).toBeUndefined();
    expect(hintAnnouncement(5, null)).toBeUndefined();
  });
});

describe('the detected announcement', () => {
  it('speaks when the icon turns into the check in the focused field as a link is typed or pasted', () => {
    expect(announcesDetected('link', 'circle-check', true, true)).toBe(true);
    expect(announcesDetected('link-2-off', 'circle-check', true, true)).toBe(true);
  });

  it('stays quiet for the Paste control, Paste link and shares, and for a check already shown', () => {
    expect(announcesDetected('link', 'circle-check', false, true)).toBe(false);
    expect(announcesDetected('circle-check', 'circle-check', true, true)).toBe(false);
    expect(announcesDetected('circle-check', 'link', true, true)).toBe(false);
  });

  it('stays quiet when a retry brings the check back on the same link (12.2: typed or pasted)', () => {
    // Row 23's input icon, then row 6's check once Retry, the countdown or the reconnect tries again.
    expect(announcesDetected('link-2-off', 'circle-check', true, false)).toBe(false);
    expect(announcesDetected('link', 'circle-check', true, false)).toBe(false);
  });

  it('names a post or a short link as the caption does', () => {
    expect(detectedHint('https://x.com/nasa/status/1867000000000004512', 'ios')).toBe('Looks like an X post');
    expect(detectedHint('https://t.co/abc123', 'android')).toBe('Looks like an X link');
  });
});
