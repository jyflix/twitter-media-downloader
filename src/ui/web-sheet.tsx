/**
 * The web stand-in for a native sheet (docs/DESIGN.md 11.14): expo-router has no web modal, so each sheet route
 * presents as a `transparentModal` on web and wraps its content in `WebSheet`. On web it draws the `overlay.scrim`
 * backdrop (a tap, or Escape, closes the sheet) and a bottom-anchored `bg.elevated` panel: top radius 28, at most 560
 * wide, padding 16 at the top and the sides. The content brings its own bottom padding, as in a native sheet (6.19).
 * The route puts the 6.19 title row (`SheetHeader`) at the top of its content, and its title names the dialog
 * (`aria-labelledby`, 12.1 rule 10). On iOS and Android it returns its children unchanged.
 */
import { createContext, type ReactNode, use, useEffect, useId } from 'react';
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

const TitleIdContext = createContext<string | undefined>(undefined);

/**
 * The id `SheetHeader` puts on its title so the web dialog is named by it. Undefined outside a web sheet, so on iOS
 * and Android the title gets no id.
 */
export function useWebSheetTitleId(): string | undefined {
  return use(TitleIdContext);
}

function Panel({ children, onDismiss }: { children: ReactNode; onDismiss: () => void }) {
  const theme = useTheme();
  const titleId = useId();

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
        // React Native Web's Pressable ignores `focusable`: the tab index keeps the scrim out of the tab order.
        tabIndex={-1}
        style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.overlay.scrim }]}
      />
      <View
        role="dialog"
        aria-modal
        aria-labelledby={titleId}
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
        <TitleIdContext value={titleId}>{children}</TitleIdContext>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  panel: { width: '100%', paddingTop: 16, paddingHorizontal: 16 },
});
