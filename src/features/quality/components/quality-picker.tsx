/**
 * The rows of the quality sheet (docs/DESIGN.md 6.14). One video has just its rows. Several have a control on top that sets
 * Best or Data saver for all of them, "1 video set separately" while one differs, and a section with rows for each video.
 *
 * Picking only selects: the sheet (src/app/quality.tsx) sends the choice to the Save flow and decides whether to close.
 */
import { SegmentedControl } from '@expo/ui/community/segmented-control';
import { Fragment, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';

import { copyFor } from '@/copy';
import type { VideoMedia } from '@/engine/types';
import type { QualityChoice } from '@/features/save/machine';
import { MediaThumb } from '@/features/transfers/components/media-thumb';
import { useTheme } from '@/theme';
import { platformSide, Text } from '@/ui';

import {
  applyToAll,
  pickRow,
  type QualityRow,
  qualityRows,
  qualitySections,
  SIZE_BELOW_FONT_SCALE,
  segments,
  segmentValue,
  separateLine,
} from '../rows';
import { QualityOption } from './quality-option';

export type QualityPickerProps = {
  /** The selected videos, in selection order. */
  videos: readonly VideoMedia[];
  /** X marks the post as sensitive: the videos' pictures are blurred. */
  covered: boolean;
  quality: QualityChoice;
  /** A row, or the control for all videos, changed the choice. */
  onPick: (quality: QualityChoice, source: 'row' | 'all') => void;
};

export function QualityPicker({ videos, covered, quality, onPick }: QualityPickerProps) {
  const theme = useTheme();
  const { fontScale } = useWindowDimensions();
  const side = platformSide();
  const sizeBelow = fontScale >= SIZE_BELOW_FONT_SCALE;
  const batch = videos.length > 1;

  const rowsOf = (media: VideoMedia, rows: readonly QualityRow[]) =>
    rows.map((row, index) => (
      <QualityOption
        key={row.key}
        row={row}
        sizeBelow={sizeBelow}
        separator={index < rows.length - 1}
        onPress={() => onPick(pickRow(quality, media, row.variant), 'row')}
      />
    ));

  let body: ReactNode = null;
  if (!batch && videos[0]) {
    const media = videos[0];
    body = rowsOf(media, qualityRows(media, quality, side));
  } else if (batch) {
    const control = segments(quality, side);
    const separate = separateLine(videos, quality, side);
    body = (
      <>
        {/* Nothing to choose for all of them when each comes in one quality. */}
        {videos.some((media) => media.variants.length > 1) ? (
          <SegmentedControl
            // For VoiceOver, which would read "Best" without saying of what. Android's control takes no name.
            accessibilityLabel={copyFor(side).t('quality.title')}
            values={control.values}
            selectedIndex={control.index}
            appearance={theme.scheme}
            onChange={(event) => onPick(applyToAll(segmentValue(event.nativeEvent.selectedSegmentIndex)), 'all')}
            style={styles.segments}
          />
        ) : null}
        {separate ? (
          <Text role="footnote" color="text.secondary" style={styles.separate}>
            {separate}
          </Text>
        ) : null}
        {qualitySections(videos, quality, side).map((section) => (
          <Fragment key={section.media.key}>
            <View style={styles.section}>
              <MediaThumb media={section.media} covered={covered} />
              <Text
                role="footnote"
                weight={600}
                color="text.secondary"
                accessibilityRole="header"
                // Under the sheet's title, level 2: React Native Web makes a heading with no level an h1.
                aria-level={3}
                accessibilityLabel={section.accessibilityLabel}
                style={styles.sectionTitle}
              >
                {section.title}
              </Text>
            </View>
            {rowsOf(section.media, section.rows)}
          </Fragment>
        ))}
      </>
    );
  }

  return <LayoutAnimationConfig skipEntering>{body}</LayoutAnimationConfig>;
}

const styles = StyleSheet.create({
  segments: { marginTop: 4, marginBottom: 8 },
  separate: { marginBottom: 4 },
  section: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16, marginBottom: 4 },
  sectionTitle: { flex: 1 },
});
