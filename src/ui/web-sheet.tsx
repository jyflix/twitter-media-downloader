/**
 * The web stand-in for a native sheet (docs/DESIGN.md 11.14): expo-router has no web modal, so each sheet route
 * presents as a `transparentModal` on web and wraps its content in `WebSheet`. On web it draws the `overlay.scrim`
 * backdrop (a tap, or Escape, closes the sheet) and a bottom-anchored `bg.elevated` panel: top radius 28, at most 560
 * wide, padding 16. The route puts the 6.19 title row (`SheetHeader`) at the top of its content. On iOS and Android
 * it returns its children unchanged.
 */
import { type ReactNode, useEffect } from 'react';
import { Pressable as NativePressable, Platform, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

import { closeSheet } from './sheet';

export type WebSheetProps = {
  children: ReactNode;
  /** Default: back to the screen under the sheet. */
  onDismiss?: () => void;
};

export function WebSheet({ children, onDismiss = closeSheet }: WebSheetProps) {
  if (Platform.OS !== 'web') return children;
  return <Panel onDismiss={onDismiss}>{children}</Panel>;
}

function Panel({ children, onDismiss }: { children: ReactNode; onDismiss: () => void }) {
  const theme = useTheme();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDismiss]);

  return (
    <View style={styles.screen}>
      {/* The scrim is a pointer target only: keyboard and screen-reader users close with Escape or the title row. */}
      <NativePressable
        onPress={onDismiss}
        accessible={false}
        focusable={false}
        style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.overlay.scrim }]}
      />
      <View
        role="dialog"
        aria-modal
        style={[
          styles.panel,
          {
            backgroundColor: theme.colors.bg.elevated,
            borderTopLeftRadius: theme.radius.sheet,
            borderTopRightRadius: theme.radius.sheet,
            maxWidth: theme.layout.maxContent,
          },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  panel: { width: '100%', padding: 16 },
});
