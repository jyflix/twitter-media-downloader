/**
 * The iOS system Paste control in the Dock's primary slot (docs/DESIGN.md 6.1 rows 1–2, 11.4): `UIPasteControl`
 * through expo-clipboard's `ClipboardPasteButton`. It pastes without the paste alert, because the user tapped it.
 *
 * - Exactly 6.1's props: URLs and plain text, icon and label, a capsule in `accent.fill` with `accent.on`, the
 *   Dock's inner width by the primary's 60. iOS owns its look: the style never sets a background, radius or color, and Increase
 *   Contrast changes nothing here.
 * - Drawn only where `Clipboard.isPasteButtonAvailable` (iOS 16+). Elsewhere the Dock model gives Paste link instead,
 *   so this renders nothing.
 * - The app adds nothing to its accessibility (12.1). The wrapper takes the primary slot's ref, so the save flow's
 *   focus moves land on the control (12.2).
 */
import * as Clipboard from 'expo-clipboard';
import type { Ref } from 'react';
import { type HostInstance, View } from 'react-native';

import { useTheme } from '@/theme';

import { ACTION } from '../dock/geometry';

/** The Dock's primary height (6.1). */
const HEIGHT = ACTION.height;
const ACCEPTED: Clipboard.AcceptedContentType[] = ['url', 'plain-text'];

export type PasteButtonProps = {
  /** The Dock's inner width. */
  width: number;
  /** The control's paste: the save flow reads the text out of it. */
  onPaste: (event: Clipboard.PasteEventPayload) => void;
  ref?: Ref<HostInstance>;
};

export function PasteButton({ width, onPaste, ref }: PasteButtonProps) {
  const theme = useTheme();
  if (!Clipboard.isPasteButtonAvailable) return null;
  const size = { width, height: HEIGHT };
  return (
    <View ref={ref} collapsable={false} style={size}>
      <Clipboard.ClipboardPasteButton
        acceptedContentTypes={ACCEPTED}
        displayMode="iconAndLabel"
        cornerStyle="capsule"
        backgroundColor={theme.colors.accent.fill}
        foregroundColor={theme.colors.accent.on}
        style={size}
        onPress={onPaste}
      />
    </View>
  );
}
