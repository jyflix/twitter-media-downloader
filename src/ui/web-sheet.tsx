/**
 * The web preview's stand-in for a native sheet (docs/DESIGN.md 11.14): expo-router has no web modal, so on web the
 * sheet's route is transparent and `WebSheet` draws the dimmed backdrop and the panel. A tap on the backdrop, or Escape,
 * closes it. On iOS and Android it returns its children unchanged.
 *
 * The content starts with a `SheetHeader`, whose title names the dialog for screen readers, and brings its own bottom
 * padding, as in a native sheet.
 */
import { createContext, type ReactNode, use, useEffect, useId } from 'react';
import { Pressable as NativePressable, Platform, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

import { closeSheet } from './sheet';

export type WebSheetProps = {
  children: ReactNode;
};

export function WebSheet({ children }: WebSheetProps) {
  if (Platform.OS !== 'web') return children;
  return <Panel>{children}</Panel>;
}

const TitleIdContext = createContext<string | undefined>(undefined);

/** The id `SheetHeader` puts on its title, which names the web dialog. Undefined on iOS and Android. */
export function useWebSheetTitleId(): string | undefined {
  return use(TitleIdContext);
}

function Panel({ children }: WebSheetProps) {
  const theme = useTheme();
  const titleId = useId();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeSheet();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <View style={styles.screen}>
      {/* The scrim is a pointer target only: keyboard and screen-reader users close with Escape or the title row. */}
      <NativePressable
        onPress={closeSheet}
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
