/**
 * What the Dock's controls say to screen readers (docs/DESIGN.md 12.1): the primary slot's role, label, hint, state and
 * value, and the inline hint the SmartInput announces.
 */
import type { DockButton, DockCaption, DockCharge, DockRow } from '../dock-model';

export interface PrimaryAccessibility {
  readonly role: 'button' | 'progressbar';
  readonly label: string;
  readonly hint?: string;
  readonly state: { readonly disabled: boolean; readonly busy: boolean };
  readonly value?: { readonly min: number; readonly max: number; readonly now?: number; readonly text: string };
}

/**
 * The primary slot is one persistent view, so focus stays on it from ready through the Charge to done. A button reads
 * its full label even when it shows the shorter one (10.3); while a post resolves it is busy and disabled; the Charge
 * is a progressbar whose value the model refreshes once a second.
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
 * The inline hint the SmartInput announces when it appears or changes (8.6, 12.2): a caption with an icon on rows 1–5,
 * `idle` and `typing` ("Paste a link to a post on X", "No X link on your clipboard"). Captions without an icon and the
 * transfer captions are never announced; the busy primary and the save flow speak for the resolve.
 */
export function hintAnnouncement(row: DockRow, caption: DockCaption | null): string | undefined {
  if (row > 5 || !caption || caption.icon === undefined) return undefined;
  return caption.text;
}
