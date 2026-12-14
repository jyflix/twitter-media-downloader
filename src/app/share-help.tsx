/**
 * The How to save from X sheet (docs/DESIGN.md 6.28, 7.6, 7.9), the app's only guide, opened by the Save header's
 * help button. As tall as its content (the `fit` sheet of 11.3): the 6.19 title row, the live illustration, the
 * three ways with their numbered steps, then the privacy promise and the version.
 *
 * - The illustration and the step it shows run on one clock (src/features/help), only while this sheet is open and
 *   the app is in front; with Reduce Motion they hold a still frame.
 * - With large text the content scrolls under the title row instead of growing past the screen.
 * - The sheet's own live region is its last child, and focus returns to the help button 300 ms after it closes
 *   (12.2). On web `WebSheet` draws the sheet and its padding (11.14).
 */
import { useEffect } from 'react';
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/copy';
import { GuideFooter } from '@/features/help/components/guide-footer';
import { HowToDemo } from '@/features/help/components/how-to-demo';
import { WaySection } from '@/features/help/components/way-section';
import { guideWays } from '@/features/help/guide';
import { useDemoClock } from '@/features/help/use-demo-clock';
import { closeSheet, LiveAnnouncer, platformSide, returnFocusToOpener, SheetHeader, WebSheet } from '@/ui';

const WEB = Platform.OS === 'web';
/** On web the panel grows with its content up to this share of the window, then the content scrolls. */
const WEB_MAX_SHARE = 0.9;
/** Natively the sheet stops this far below the top safe area at its tallest, then the content scrolls. */
const NATIVE_TOP_ROOM = 24;

export default function ShareHelpSheet() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const clock = useDemoClock();
  const ways = guideWays(platformSide());

  useEffect(
    () => () => {
      returnFocusToOpener();
    },
    [],
  );

  const inset = WEB ? null : { paddingLeft: 16 + insets.left, paddingRight: 16 + insets.right };

  return (
    <WebSheet>
      <View
        style={[
          styles.root,
          WEB ? { maxHeight: height * WEB_MAX_SHARE } : { maxHeight: height - insets.top - NATIVE_TOP_ROOM, paddingTop: 8 },
        ]}
        onAccessibilityEscape={closeSheet}
      >
        <View style={inset}>
          <SheetHeader title={t('shareHelp.title')} />
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={[inset, { paddingBottom: WEB ? 0 : insets.bottom + 16 }]}>
          <HowToDemo clock={clock} />
          <View style={styles.ways}>
            {ways.map((way) => (
              <WaySection key={way.id} way={way} clock={clock} />
            ))}
          </View>
          <GuideFooter />
        </ScrollView>
      </View>
      <LiveAnnouncer />
    </WebSheet>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%' },
  // The content shrinks to fit the sheet's maximum height and scrolls; short content keeps its own height.
  scroll: { flexGrow: 0, flexShrink: 1 },
  ways: { gap: 16, marginVertical: 16 },
});
