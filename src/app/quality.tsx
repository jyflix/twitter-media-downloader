/**
 * The quality sheet (docs/DESIGN.md 6.14, 6.19, 7.9), opened by the QualityChip or a long press on Save. Param: `scope`
 * (`post` or `batch`, which the selection decides here as well). The post, selection and choice come from the Save
 * flow through src/features/quality/store.ts.
 *
 * - A row pick moves the check, plays `select` and, for one video, closes the sheet 200 ms later. A batch stays open,
 *   so several videos can be set separately.
 * - Closing by any way returns focus to the opener 300 ms later (12.2).
 * - The sheet mounts its own LiveAnnouncer as its last child (12.2). On web, WebSheet draws the sheet and its padding.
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

  // A new link replaced the post, or nothing selected has a quality to pick: nothing left to choose for.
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
      <View style={[styles.content, Platform.OS === 'web' ? null : styles.native]} onAccessibilityEscape={closeSheet}>
        <SheetHeader title={t('quality.title')} subtitle={empty ? undefined : qualitySubtitle(videos, side)} />
        <View style={[styles.hairline, { backgroundColor: theme.colors.line.separator }]} />
        {handoff && !empty ? (
          <ScrollView
            style={{ maxHeight: height * ROWS_MAX_SHARE }}
            // The bottom padding (6.19) scrolls with the rows: around the list it would cut them short of the sheet's edge.
            contentContainerStyle={[styles.rows, { paddingBottom: insets.bottom + 16 }]}
            bounces={false}
          >
            <QualityPicker videos={videos} quality={handoff.quality} onPick={onPick} />
          </ScrollView>
        ) : null}
      </View>
      <LiveAnnouncer />
    </WebSheet>
  );
}

const styles = StyleSheet.create({
  content: { width: '100%' },
  // On web WebSheet pads the panel; natively the sheet's own content padding is 16 (6.19).
  native: { paddingHorizontal: 16, paddingTop: 8 },
  // Full width under the title row (the mockup's header rule).
  hairline: { height: StyleSheet.hairlineWidth, marginHorizontal: -16 },
  rows: { paddingTop: 4 },
});
