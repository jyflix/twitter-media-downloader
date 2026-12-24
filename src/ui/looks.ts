/**
 * Which color tokens each variant of Button (docs/DESIGN.md 6.4), IconButton (6.5) and NoticeRow (6.3) paints with.
 * Plain TypeScript, so unit tests can read the tables; the components only lay them out.
 */
import type { Fill, RippleSurface, ThemeColor } from './color';
import type { IconName } from './icon';
import { type IconButtonVariant, PRESSED_TEXT_OPACITY } from './metrics';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary';

/** What a button sits on: a card or sheet, the screen's background, or a photo or video. */
export type ButtonSurface = 'surface' | 'canvas' | 'media';

export type ButtonLook = {
  background?: Fill;
  pressedBackground?: Fill;
  pressedOpacity?: number;
  label: ThemeColor;
  ripple: RippleSurface | false;
  /** The `elevation.e1` shadow (a secondary on the canvas). */
  elevated: boolean;
  /** A 1 pt `line.border` outline (a secondary with Increase Contrast). */
  outlined: boolean;
};

/** The secondary's fill on media: translucent white. */
const MEDIA_FILL = { color: 'fixed.player.text', alpha: 0.18 } as const;
const MEDIA_PRESSED = { color: 'fixed.player.text', alpha: 0.28 } as const;

export function buttonLook(
  variant: ButtonVariant,
  { on = 'surface', disabled = false, highContrast = false }: { on?: ButtonSurface; disabled?: boolean; highContrast?: boolean } = {},
): ButtonLook {
  const outlined = variant === 'secondary' && highContrast;
  if (variant === 'tertiary') {
    const label: ThemeColor = disabled ? 'text.disabled' : on === 'media' ? 'fixed.player.text' : 'text.primary';
    return {
      pressedOpacity: disabled ? undefined : PRESSED_TEXT_OPACITY,
      label,
      ripple: disabled ? false : on === 'media' ? 'media' : 'field',
      elevated: false,
      outlined: false,
    };
  }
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

/** `compact` has no fill, not even while pressed, so it dims like a text button. */
export function iconButtonLook(variant: IconButtonVariant): IconButtonLook {
  switch (variant) {
    case 'filled':
      return { background: 'bg.field', pressedBackground: 'bg.pressed', icon: 'text.primary', ripple: 'field' };
    case 'bare':
      return { pressedBackground: 'bg.pressed', icon: 'text.primary', ripple: 'field' };
    case 'compact':
      return { pressedOpacity: PRESSED_TEXT_OPACITY, icon: 'text.secondary', ripple: 'field' };
  }
}

export type NoticeVariant = 'nudge' | 'suggestion' | 'success' | 'warning' | 'danger';

export type NoticeLook = {
  container: ThemeColor;
  iconColor: ThemeColor;
  /** The icon unless the notice names its own, as most errors do. */
  icon: IconName;
  /** Spoken once through `announce()` when it appears (6.3). */
  announced: boolean;
};

/** The variant shows only in the container and the icon; title and body keep their colors. */
export const NOTICE_LOOK: Readonly<Record<NoticeVariant, NoticeLook>> = {
  nudge: { container: 'accent.soft', iconColor: 'text.primary', icon: 'clipboard-paste', announced: false },
  suggestion: { container: 'bg.field', iconColor: 'text.secondary', icon: 'clipboard-paste', announced: false },
  success: { container: 'status.successContainer', iconColor: 'status.success', icon: 'circle-check', announced: true },
  warning: { container: 'status.warningContainer', iconColor: 'status.warning', icon: 'triangle-alert', announced: true },
  danger: { container: 'status.dangerContainer', iconColor: 'status.danger', icon: 'circle-alert', announced: true },
};
