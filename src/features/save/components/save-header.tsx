/**
 * The Save header (docs/DESIGN.md 6.30): "X Downloader", and on the right "How it works", the way to the tour (7.10). The
 * offline status comes before it when there is one. The button then keeps only its glyph, as it does wherever its words
 * don't fit beside the title (../screen/header.ts).
 */
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { LayoutAnimationConfig } from 'react-native-reanimated';

import { t } from '@/copy';
import { OfflineStatus, useOfflinePhase } from '@/features/shell/components/offline-status';
import { useA11y } from '@/theme/a11y';
import { BUTTON, Button, EnteringView, fadeIn, fadeOut, ICON_BUTTON, IconButton, ScreenHeader } from '@/ui';

import { tourLabelFits } from '../screen/header';

export type SaveHeaderProps = {
  /** Opens the tour. */
  onTour: () => void;
};

export function SaveHeader({ onTour }: SaveHeaderProps) {
  const motionReduced = useA11y((state) => state.motionReduced);
  const { width, fontScale } = useWindowDimensions();
  const phase = useOfflinePhase();
  const words = phase === null && tourLabelFits(width, fontScale);
  return (
    <ScreenHeader title={t('save.header.title')}>
      <View style={styles.end}>
        <OfflineStatus phase={phase} />
        <LayoutAnimationConfig skipEntering skipExiting>
          <EnteringView key={words ? 'words' : 'glyph'} entering={fadeIn(motionReduced)} exiting={fadeOut(motionReduced)}>
            {words ? (
              <Button
                variant="tertiary"
                size="S"
                on="canvas"
                quiet
                icon="circle-help"
                label={t('tour.title')}
                onPress={onTour}
                style={styles.words}
              />
            ) : (
              <IconButton
                variant="compact"
                icon="circle-help"
                color="text.secondary"
                accessibilityLabel={t('tour.title')}
                onPress={onTour}
                style={styles.glyph}
              />
            )}
          </EnteringView>
        </LayoutAnimationConfig>
      </View>
    </ScreenHeader>
  );
}

const styles = StyleSheet.create({
  end: { flexDirection: 'row', alignItems: 'center' },
  // Both end at the screen's margin, and their own padding hangs into it.
  words: { minWidth: 0, marginRight: -BUTTON.S.paddingX },
  glyph: { marginRight: -(ICON_BUTTON.compact.size - ICON_BUTTON.compact.icon) / 2 },
});
