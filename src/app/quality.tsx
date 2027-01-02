/**
 * The quality sheet (docs/DESIGN.md 6.14), opened by the quality button or a long press on Save. The post, the selection
 * and the choice come from the Save screen through src/features/quality/store.ts. The route's `scope` parameter is only
 * informative: the selection decides.
 *
 * With one video, a pick closes the sheet a moment later. With several it stays open, so each can be set separately.
 */
import { useEffect, useRef } from 'react';
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/copy';
import { haptics } from '@/core/haptics';
import { QualityPicker } from '@/features/quality/components/quality-picker';
import { PICK_CLOSE_DELAY_MS, qualitySubtitle, selectedVideos } from '@/features/quality/rows';
import { pickQuality, useQualityHandoff } from '@/features/quality/store';
import type { QualityChoice } from '@/features/save/machine';
import { sheetBottomSpace } from '@/features/shell/route-options';
import { useTheme } from '@/theme';
import { closeSheet, LiveAnnouncer, platformSide, returnFocusToOpener, SheetHeader, WebSheet } from '@/ui';

/** The rows scroll past this share of the window, so a four-video batch keeps its title in view. */
const ROWS_MAX_SHARE = 0.6;

export default function QualitySheet() {
  const theme = useTheme();
  const handoff = useQualityHandoff();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const side = platformSide();
  const videos = handoff ? selectedVideos(handoff.post, handoff.selected) : [];
  const empty = videos.length === 0;

  // A new link replaced the post, or the selection has no video: there is nothing to choose.
  useEffect(() => {
    if (empty) closeSheet();
  }, [empty]);

  useEffect(
    () => () => {
      clearTimeout(closeTimer.current);
      returnFocusToOpener();
    },
    [],
  );

  const onPick = (quality: QualityChoice, source: 'row' | 'all') => {
    haptics.select();
    pickQuality(quality);
    if (source === 'row' && videos.length === 1) {
      clearTimeout(closeTimer.current);
      closeTimer.current = setTimeout(closeSheet, PICK_CLOSE_DELAY_MS);
    }
  };

  return (
    <WebSheet>
      <View
        // iOS otherwise makes no view of it, because it only lays things out. VoiceOver's escape gesture then finds
        // nothing to ask, and react-native-screens stretches the rows' ScrollView over the whole sheet, title and all.
        collapsable={false}
        onAccessibilityEscape={closeSheet}
        style={[styles.content, Platform.OS === 'web' ? null : styles.native]}
      >
        <SheetHeader title={t('quality.title')} subtitle={empty ? undefined : qualitySubtitle(videos, side)} />
        <View style={[styles.hairline, { backgroundColor: theme.colors.line.separator }]} />
        {handoff && !empty ? (
          <ScrollView
            style={{ maxHeight: height * ROWS_MAX_SHARE }}
            // The bottom padding scrolls with the rows, so they reach the sheet's edge. On an iPhone the room for the home
            // indicator lies under that.
            contentContainerStyle={[styles.rows, { paddingBottom: sheetBottomSpace(Platform.OS, insets.bottom) }]}
            bounces={false}
          >
            <QualityPicker videos={videos} covered={handoff.post.sensitive} quality={handoff.quality} onPick={onPick} />
          </ScrollView>
        ) : null}
      </View>
      <LiveAnnouncer />
    </WebSheet>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%' },
  // On web, WebSheet pads the panel.
  native: { paddingHorizontal: 16, paddingTop: 8 },
  // As wide as the sheet, past its padding.
  hairline: { height: StyleSheet.hairlineWidth, marginHorizontal: -16 },
  rows: { paddingTop: 4 },
});
