/**
 * The quality sheet (docs/DESIGN.md 6.14, 6.19, 7.9). Params: `scope` (`post` or `batch`, which the selection decides
 * here as well) and `mode` (`pick` or `save`). The post, selection and choice come from the Save flow through
 * src/features/quality/store.ts.
 *
 * - `pick` (the QualityChip, a long press on Save): a row pick moves the check, plays `select` and, for one video,
 *   closes the sheet 200 ms later. A batch stays open, so several videos can be set separately.
 * - `save` ("Ask every time"): picks stay in the sheet; the footer's L primary reads like the Dock's ("Save video ·
 *   12 MB") and starts the transfer as it closes the sheet.
 * - Closing by any way tells the Save flow, and focus returns to the opener 300 ms later (12.2).
 * - The sheet mounts its own LiveAnnouncer as its last child (12.2). On web, WebSheet draws the sheet and its padding.
 */
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '@/copy';
import { haptics } from '@/core/haptics';
import { useLibrary } from '@/core/library';
import { QualityPicker } from '@/features/quality/components/quality-picker';
import { PICK_CLOSE_DELAY_MS, qualityMode, qualitySubtitle, selectedVideos } from '@/features/quality/rows';
import { pickQuality, qualitySheetClosed, saveFromSheet, useQualityHandoff } from '@/features/quality/store';
import { saveButtonText } from '@/features/save/dock-model';
import type { QualityChoice } from '@/features/save/machine';
import { useTheme } from '@/theme';
import { Button, closeSheet, LiveAnnouncer, platformSide, returnFocusToOpener, SheetHeader, WebSheet } from '@/ui';

/** The rows scroll past this share of the window, so a four-video batch keeps its title and Save in view. */
const ROWS_MAX_SHARE = 0.6;

export default function QualitySheet() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ scope?: string; mode?: string }>();
  const mode = qualityMode(params.mode);
  const handoff = useQualityHandoff();
  const library = useLibrary((state) => state.items);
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
      qualitySheetClosed();
      returnFocusToOpener();
    },
    [],
  );

  const onPick = (quality: QualityChoice, source: 'row' | 'all') => {
    haptics.select();
    pickQuality(quality);
    if (mode === 'pick' && source === 'row' && videos.length === 1) {
      clearTimeout(closeTimer.current);
      closeTimer.current = setTimeout(closeSheet, PICK_CLOSE_DELAY_MS);
    }
  };

  const save = handoff && mode === 'save' ? saveButtonText(handoff.post, handoff.selected, handoff.quality, side, library) : undefined;

  return (
    <WebSheet>
      <View
        style={[styles.content, Platform.OS === 'web' ? null : styles.native, { paddingBottom: insets.bottom + 16 }]}
        onAccessibilityEscape={closeSheet}
      >
        <SheetHeader title={t('quality.title')} subtitle={empty ? undefined : qualitySubtitle(videos, side)} />
        <View style={[styles.hairline, { backgroundColor: theme.colors.line.separator }]} />
        {handoff && !empty ? (
          <ScrollView style={{ maxHeight: height * ROWS_MAX_SHARE }} contentContainerStyle={styles.rows} bounces={false}>
            <QualityPicker videos={videos} quality={handoff.quality} mode={mode} onPick={onPick} />
          </ScrollView>
        ) : null}
        {save ? (
          <Button
            label={save.label}
            accessibilityLabel={save.accessibilityLabel}
            size="L"
            style={styles.footer}
            onPress={() => {
              saveFromSheet();
              closeSheet();
            }}
          />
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
  footer: { marginTop: 16, alignSelf: 'stretch' },
});
