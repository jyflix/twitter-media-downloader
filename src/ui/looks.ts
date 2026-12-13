/**
 * Which tokens each variant of Button (6.4), IconButton (6.5) and NoticeRow (6.3) paints with. Plain TypeScript, so
 * the tables are unit-tested; the components only lay them out.
 */
import type { Fill, RippleSurface, ThemeColor } from './color';
import type { IconName } from './icon';
import { type IconButtonVariant, PRESSED_TEXT_OPACITY } from './metrics';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'destructive';

/**
 * What a button sits on. A secondary is `bg.field` on surfaces, `bg.surface` with e1 directly on the canvas
 * (3.1.5) and white at 0.18 with a white label on media (6.4).
 */
export type ButtonSurface = 'surface' | 'canvas' | 'media';

export type ButtonLook = {
  background?: Fill;
  pressedBackground?: Fill;
  pressedOpacity?: number;
  label: ThemeColor;
  ripple: RippleSurface | false;
  /** `elevation.e1` under the fill (a secondary on the canvas). */
  elevated: boolean;
  /** A 1 pt `line.border` outline (a secondary with Increase Contrast). */
  outlined: boolean;
};

const MEDIA_FILL = { color: 'fixed.player.text', alpha: 0.18 } as const;
/** 6.4 names no pressed fill on media; this is the same white, one step up. */
const MEDIA_PRESSED = { color: 'fixed.player.text', alpha: 0.28 } as const;

export function buttonLook(
  variant: ButtonVariant,
  {
    on = 'surface',
    disabled = false,
    highContrast = false,
    link = false,
  }: { on?: ButtonSurface; disabled?: boolean; highContrast?: boolean; link?: boolean } = {},
): ButtonLook {
  const outlined = variant === 'secondary' && highContrast;
  if (variant === 'tertiary') {
    const label: ThemeColor = disabled ? 'text.disabled' : link ? 'text.link' : on === 'media' ? 'fixed.player.text' : 'text.primary';
    return {
      pressedOpacity: disabled ? undefined : PRESSED_TEXT_OPACITY,
      label,
      ripple: disabled ? false : on === 'media' ? 'media' : 'field',
      elevated: false,
      outlined: false,
    };
  }
  // Disabled: the `bg.disabled` fill, no press effect (12.7).
  if (disabled) return { background: 'bg.disabled', label: 'text.disabled', ripple: false, elevated: false, outlined };
  switch (variant) {
    case 'primary':
      return {
        background: 'accent.fill',
        pressedBackground: 'accent.pressed',
        label: 'accent.on',
        ripple: 'accent',
        elevated: false,
        outlined,
      };
    case 'destructive':
      return {
        background: 'status.danger',
        pressedBackground: 'status.dangerPressed',
        label: 'status.onDanger',
        ripple: 'danger',
        elevated: false,
        outlined,
      };
    case 'secondary':
      if (on === 'media')
        return {
          background: MEDIA_FILL,
          pressedBackground: MEDIA_PRESSED,
          label: 'fixed.player.text',
          ripple: 'media',
          elevated: false,
          outlined,
        };
      return {
        background: on === 'canvas' ? 'bg.surface' : 'bg.field',
        pressedBackground: 'bg.pressed',
        label: 'text.primary',
        ripple: 'field',
        elevated: on === 'canvas',
        outlined,
      };
  }
}

export type IconButtonLook = {
  background?: Fill;
  pressedBackground?: Fill;
  pressedOpacity?: number;
  icon: ThemeColor;
  ripple: RippleSurface;
};

/**
 * 6.5: the 56 Dock buttons are `bg.field` circles; the 44 bare buttons show a `bg.pressed` circle only while
 * pressed; the 36 notice dismiss has no fill, so it dims like a text button; the player's 44 buttons sit on their
 * material (`dock-surface`, `useMaterial`), drawn by IconButton itself.
 */
export function iconButtonLook(variant: IconButtonVariant): IconButtonLook {
  switch (variant) {
    case 'filled':
      return { background: 'bg.field', pressedBackground: 'bg.pressed', icon: 'text.primary', ripple: 'field' };
    case 'bare':
      return { pressedBackground: 'bg.pressed', icon: 'text.primary', ripple: 'field' };
    case 'compact':
      return { pressedOpacity: PRESSED_TEXT_OPACITY, icon: 'text.secondary', ripple: 'field' };
    case 'material':
      return { icon: 'fixed.player.text', ripple: 'media' };
  }
}

export type NoticeVariant = 'nudge' | 'suggestion' | 'dedupe' | 'success' | 'warning' | 'danger' | 'info';

export type NoticeLook = {
  container: ThemeColor;
  iconColor: ThemeColor;
  /** The icon unless the notice names its own; `warning` and `danger` take theirs from section 8. */
  icon: IconName;
  /** Spoken once through `announce()` when it appears (6.3). */
  announced: boolean;
};

/** 6.3: the tone shows only in the container and the icon; title and body keep their colors in every variant. */
export const NOTICE_LOOK: Readonly<Record<NoticeVariant, NoticeLook>> = {
  nudge: { container: 'accent.soft', iconColor: 'text.primary', icon: 'clipboard-paste', announced: false },
  suggestion: { container: 'bg.field', iconColor: 'text.secondary', icon: 'clipboard-paste', announced: false },
  dedupe: { container: 'bg.field', iconColor: 'text.secondary', icon: 'circle-check', announced: false },
  success: { container: 'status.successContainer', iconColor: 'status.success', icon: 'circle-check', announced: true },
  warning: { container: 'status.warningContainer', iconColor: 'status.warning', icon: 'triangle-alert', announced: true },
  danger: { container: 'status.dangerContainer', iconColor: 'status.danger', icon: 'circle-alert', announced: true },
  info: { container: 'status.infoContainer', iconColor: 'status.info', icon: 'info', announced: false },
};

/** Only one notice shows at a time, the first of these that applies (6.3). */
export const NOTICE_PRIORITY: readonly NoticeVariant[] = ['danger', 'warning', 'success', 'dedupe', 'info', 'suggestion', 'nudge'];

/** The notice to show among those that apply, or null. */
export function topNotice<T extends { variant: NoticeVariant }>(notices: readonly T[]): T | null {
  let best: T | null = null;
  for (const notice of notices) {
    if (best === null || NOTICE_PRIORITY.indexOf(notice.variant) < NOTICE_PRIORITY.indexOf(best.variant)) best = notice;
  }
  return best;
}
