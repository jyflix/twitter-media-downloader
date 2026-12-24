/**
 * The iOS system Paste control in the Dock's primary slot (docs/DESIGN.md 11.4): `UIPasteControl` through expo-clipboard's
 * `ClipboardPasteButton`. It pastes without the paste alert, because the user tapped it.
 *
 * - iOS owns its look: give it colors and a corner style through its props only, never a background, radius or color in
 *   `style`.
 * - It exists only where `Clipboard.isPasteButtonAvailable` (iOS 16+). Elsewhere the Dock model gives Paste link instead.
 * - The wrapper takes the primary slot's ref, so the save flow's focus moves land on the control.
 */
import * as Clipboard from 'expo-clipboard';
import type { Ref } from 'react';
import { type HostInstance, View } from 'react-native';

import { useTheme } from '@/theme';

import { ACTION } from '../dock/geometry';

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
  const size = { width, height: ACTION.height };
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
