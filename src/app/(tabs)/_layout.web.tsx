/**
 * The tab bar on web (docs/DESIGN.md 2.3, 11.2, 11.14). NativeTabs draws a floating pill near the top of the page
 * there, over the screen titles, so the web preview uses expo-router's headless tabs with Android's Material 3 bar at
 * the bottom (src/features/shell/web-tab-bar.tsx). iOS and Android keep NativeTabs in _layout.tsx; this layout has
 * the same three tabs, labels, Save dot and re-tap behavior.
 *
 * - Re-tapping a tab goes to the re-tap bus (src/features/shell/tab-retap.ts) through the same listeners as the
 *   native layout: the trigger emits `tabPress` before it switches tabs. Save only dismisses the keyboard. On
 *   Library and Settings, expo-router's Stack also pops to its root on that `tabPress`.
 * - The Save dot shows while a transfer runs and another tab is selected.
 */
import { TabList, TabSlot, Tabs, TabTrigger, type UseTabsOptions } from 'expo-router/ui';
import { useState } from 'react';
import { Keyboard } from 'react-native';

import { useDownloads } from '@/core/downloads';
import { isTransferRunning, showSaveDot } from '@/features/shell/save-dot';
import { retapListeners } from '@/features/shell/tab-retap';
import { WebTabBar } from '@/features/shell/web-tab-bar';
import { WebTabButton } from '@/features/shell/web-tab-button';
import { WEB_TABS } from '@/features/shell/web-tabs';
import { useTheme } from '@/theme';

/** The re-tap listeners of each tab, by route name. */
const RETAP: Readonly<Record<string, ReturnType<typeof retapListeners>>> = {
  index: retapListeners('save', () => Keyboard.dismiss()),
  library: retapListeners('library'),
  settings: retapListeners('settings'),
};

export default function TabsLayout() {
  const theme = useTheme();
  const transferRunning = useDownloads((state) => isTransferRunning(state.jobs));
  const [selectedTab, setSelectedTab] = useState('index');
  const dot = showSaveDot(transferRunning, selectedTab);
  const options: UseTabsOptions = {
    // A modal over the tabs doesn't change the selected tab: only a tab's own focus does.
    screenListeners: ({ route, navigation }) => ({
      ...RETAP[route.name]?.({ navigation }),
      focus: () => setSelectedTab(route.name),
    }),
  };

  return (
    <Tabs options={options}>
      <TabSlot style={{ backgroundColor: theme.colors.bg.canvas }} />
      <TabList asChild>
        <WebTabBar>
          {WEB_TABS.map((tab) => (
            <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
              <WebTabButton tab={tab} dot={tab.name === 'index' && dot} />
            </TabTrigger>
          ))}
        </WebTabBar>
      </TabList>
    </Tabs>
  );
}
