/**
 * What the Dock's controls say to screen readers (docs/DESIGN.md 12.1, 12.2, 6.2): the primary slot's role, label,
 * hint, state and value, and what the SmartInput announces. Plain TypeScript.
 */
import { copyFor, type Side } from '@/copy';
import { parseInput } from '@/engine/links';

import type { DockButton, DockCaption, DockCharge, DockInput, DockRow } from '../dock-model';

export interface PrimaryAccessibility {
  readonly role: 'button' | 'progressbar';
  readonly label: string;
  readonly hint?: string;
  readonly state: { readonly disabled: boolean; readonly busy: boolean };
  readonly value?: { readonly min: number; readonly max: number; readonly now?: number; readonly text: string };
}

/**
 * The primary slot is one persistent view (12.1), so focus stays on it from ready through the Charge to done. A
 * button reads its full label even when it shows the shorter one (10.3); row 6 is busy and disabled; the Charge is
 * a progressbar whose value the model refreshes once a second.
 */
export function primaryAccessibility(primary: DockButton | DockCharge): PrimaryAccessibility {
  if (primary.kind === 'charge') {
    return {
      role: 'progressbar',
      label: primary.accessibilityLabel,
      state: { disabled: false, busy: false },
      value: primary.accessibilityValue,
    };
  }
  return {
    role: 'button',
    label: primary.accessibilityLabel ?? primary.label,
    hint: primary.accessibilityHint,
    state: { disabled: primary.disabled || primary.loading, busy: primary.loading },
  };
}

/**
 * The inline hint the SmartInput announces when it appears or changes (8.6, 12.2): a caption with an icon on rows
 * 1–5 that isn't the detected check ("Paste a link to a post on X", "No X link on your clipboard"). The idle caption
 * and the transfer captions are never announced; the busy primary and the save flow speak for the resolve.
 */
export function hintAnnouncement(row: DockRow, caption: DockCaption | null): string | undefined {
  if (row > 5 || !caption || caption.icon === undefined || caption.tone !== 'secondary') return undefined;
  return caption.text;
}

/**
 * The SmartInput announces a detected link (6.2, 12.2) when its icon turns into the check while it has focus, with
 * the text just `edited`: a typed link, or one pasted into the field. The Paste control, Paste link and a share don't
 * focus the field, and nothing else is spoken during their resolve (12.6, script A). A retry of the same link, by
 * hand or by itself, turns the check back on without anything typed, and stays quiet.
 */
export function announcesDetected(before: DockInput['icon'], after: DockInput['icon'], focused: boolean, edited: boolean): boolean {
  return focused && edited && before !== 'circle-check' && after === 'circle-check';
}

/** "Looks like an X post", or "Looks like an X link" for a short link: the words the caption shows (10.2). */
export function detectedHint(text: string, side: Side): string {
  const { t } = copyFor(side);
  return t(parseInput(text).kind === 'short_link' ? 'input.hint.shortLink' : 'input.hint.detected');
}
