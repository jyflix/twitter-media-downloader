/**
 * The teaching block (docs/DESIGN.md 7.1): the idle canvas once onboarding is done and the history is empty.
 * `title2` "Save from X in two taps", the three steps of the first-run page (6.28: rows at least 44 pt, 8 apart, a
 * 32 pt disc on `bg.surface` with e1, `numeric.m` 600, 12, then `body`), and "How sharing works ›", which opens
 * `/share-help`. Bottom-aligned, ending 24 pt above the Dock; it scrolls from the top when it can't fit.
 *
 * **Accessibility** (12.1): the title (a section header), each step as one element ("Step 1 of 3. …"), then the link.
 * The web drops a View's grouping and label, so there a step's label is a `WebLabel` and its disc and text are hidden.
 */
import { router } from 'expo-router';
import { useRef } from 'react';
import { type HostInstance, Keyboard, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { t } from '@/copy';
import { useTheme } from '@/theme';
import { hitSlopFor, Icon, Pressable, platformSide, rememberOpener, Text, WEB_HIDDEN, WebLabel } from '@/ui';

import { onboardingSteps, PAGE_BOTTOM } from '../screen/onboarding';

/** The link's text line, with a 44 pt hit area (6.28). */
const LINK_HEIGHT = 20;

export type TeachBlockProps = {
  style?: StyleProp<ViewStyle>;
};

export function TeachBlock({ style }: TeachBlockProps) {
  const theme = useTheme();
  const howTo = useRef<HostInstance>(null);
  const steps = onboardingSteps(platformSide());

  const openHelp = () => {
    Keyboard.dismiss();
    rememberOpener(howTo);
    router.push('/share-help');
  };

  return (
    <View style={[styles.block, style]}>
      {/* Level 2 under the screen title: React Native Web makes a heading with no level an h1. Native ignores it. */}
      <Text role="title2" accessibilityRole="header" aria-level={2}>
        {t('save.teach.title')}
      </Text>
      <View style={styles.steps}>
        {steps.map((step) => (
          <View key={step.number} accessible accessibilityLabel={step.accessibilityLabel} style={styles.step}>
            <WebLabel label={step.accessibilityLabel} />
            <View style={[styles.disc, { backgroundColor: theme.colors.bg.surface }, theme.elevation.e1]} aria-hidden={WEB_HIDDEN}>
              <Text role="numeric.m" weight={600}>
                {step.number}
              </Text>
            </View>
            <Text role="body" style={styles.stepText} aria-hidden={WEB_HIDDEN}>
              {step.text}
            </Text>
          </View>
        ))}
      </View>
      <Pressable
        ref={howTo}
        accessibilityRole="button"
        accessibilityLabel={t('save.teach.link')}
        pressedOpacity={0.6}
        ripple={false}
        hitSlop={hitSlopFor(LINK_HEIGHT, LINK_HEIGHT)}
        onPress={openHelp}
        style={styles.link}
      >
        <Text role="callout" weight={600}>
          {t('save.teach.link')}
        </Text>
        <Icon name="chevron-right" size={16} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // Bottom-aligned in the canvas (7.1); 8 on top for when it is taller than the canvas and scrolls.
  block: { flexGrow: 1, justifyContent: 'flex-end', paddingTop: 8, paddingBottom: PAGE_BOTTOM },
  steps: { marginTop: 20, gap: 8 },
  step: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  disc: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  stepText: { flex: 1 },
  link: { marginTop: 20, height: LINK_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
});
