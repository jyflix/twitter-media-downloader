/**
 * The tab bar (docs/DESIGN.md 2.3, 11.2, colors 3.1.6): Save, Library and Settings as native tabs.
 *
 * - Re-tapping a tab goes to the re-tap bus (src/features/shell/tab-retap.ts). Save turns the native effects off,
 *   so a re-tap only dismisses the keyboard and work in progress never moves.
 * - The Save dot shows while a transfer runs and another tab is selected.
 * - `backBehavior` and `tabBarRespectsIMEInsets` keep their defaults: Back goes to the first tab, Save, and the
 *   keyboard covers the bar instead of lifting it. No `anchor` here (2.2).
 * - iOS 16.4–18 keeps the bar opaque at every scroll position (11.2): without `disableTransparentOnScrollEdge`,
 *   expo-router clears its blur and background whenever content rests at the bottom edge, which on Save (no
 *   scroll view) is always. iOS 26 and later draw the bar themselves and ignore it.
 */
import { NativeTabs } from 'expo-router/native-tabs';
import { useState } from 'react';
import { Keyboard, Platform } from 'react-native';

import { t } from '@/copy';
import { useDownloads } from '@/core/downloads';
import { tabBarBlurEffect } from '@/features/shell/route-options';
import { routePlatform } from '@/features/shell/route-platform';
import { isTransferRunning, showSaveDot } from '@/features/shell/save-dot';
import { retapListeners } from '@/features/shell/tab-retap';
import { TransferAccessory } from '@/features/transfers/components/transfer-accessory';
import { useTransferAccessory } from '@/features/transfers/use-transfer-accessory';
import { useTheme } from '@/theme';
import { tabTint } from '@/theme/tab-tint';

/** Android draws the bar in the app's colors, and so does the web preview; iOS keeps the system's. */
const APP_COLORED_BAR = Platform.OS !== 'ios';

/**
 * Material draws an empty badge value as its small dot. The Badge element sends a blank (' '), which Android would
 * draw as a text badge, so Android overrides the value while the dot shows.
 */
const ANDROID_DOT = Platform.OS === 'android' ? { badgeValue: '' } : undefined;

const saveRetap = retapListeners('save', () => Keyboard.dismiss());
const libraryRetap = retapListeners('library');
const settingsRetap = retapListeners('settings');

export default function TabsLayout() {
  const theme = useTheme();
  const transferRunning = useDownloads((state) => isTransferRunning(state.jobs));
  const [selectedTab, setSelectedTab] = useState('index');
  const dot = showSaveDot(transferRunning, selectedTab);
  // iOS 26: the TransferPill as the bottom accessory on Library and Settings (2.3).
  const accessory = useTransferAccessory(selectedTab);
  const content = { backgroundColor: theme.colors.bg.canvas };

  return (
    <NativeTabs
      minimizeBehavior="never"
      labelVisibilityMode="labeled"
      tintColor={tabTint(theme.nav.tint)}
      badgeBackgroundColor={theme.nav.badge}
      blurEffect={tabBarBlurEffect(routePlatform)}
      disableTransparentOnScrollEdge
      backgroundColor={APP_COLORED_BAR ? theme.nav.background : undefined}
      iconColor={APP_COLORED_BAR ? theme.nav.icon : undefined}
      labelStyle={APP_COLORED_BAR ? { color: theme.nav.icon } : undefined}
      indicatorColor={APP_COLORED_BAR ? theme.nav.indicator : undefined}
      rippleColor={APP_COLORED_BAR ? theme.nav.ripple : undefined}
      // A modal over the tabs doesn't change the selected tab: only a tab's own focus does.
      screenListeners={({ route }) => ({ focus: () => setSelectedTab(route.name) })}
    >
      {accessory ? (
        <NativeTabs.BottomAccessory>
          <TransferAccessory />
        </NativeTabs.BottomAccessory>
      ) : null}
      <NativeTabs.Trigger
        name="index"
        disableScrollToTop
        disablePopToTop
        disableAutomaticContentInsets
        contentStyle={content}
        listeners={saveRetap}
        accessibilityLabel={dot ? t('a11y.tab.saveBusy') : undefined}
        unstable_nativeProps={dot ? ANDROID_DOT : undefined}
      >
        <NativeTabs.Trigger.Label>{t('save.tab')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'arrow.down.circle', selected: 'arrow.down.circle.fill' }} md="download" />
        <NativeTabs.Trigger.Badge hidden={!dot} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="library" contentStyle={content} listeners={libraryRetap}>
        <NativeTabs.Trigger.Label>{t('library.tab')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'square.stack', selected: 'square.stack.fill' }} md="video_library" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings" contentStyle={content} listeners={settingsRetap}>
        <NativeTabs.Trigger.Label>{t('settings.tab')}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
