/**
 * The Settings stack (docs/DESIGN.md 2.2, 6.27): the main page under a large title, and its sub-pages with standard
 * titles.
 */
import { Stack } from 'expo-router';

import { t } from '@/copy';
import { stackHeaderOptions } from '@/features/shell/route-options';
import { routePlatform } from '@/features/shell/route-platform';
import { useTheme } from '@/theme';

const LARGE_TITLE = { headerLargeTitleEnabled: true };

export default function SettingsLayout() {
  const theme = useTheme();
  return (
    <Stack screenOptions={stackHeaderOptions(routePlatform, theme.colors.bg.canvas)}>
      <Stack.Screen name="index" options={LARGE_TITLE}>
        <Stack.Title large>{t('settings.title')}</Stack.Title>
      </Stack.Screen>
      <Stack.Screen name="storage">
        <Stack.Title>{t('settings.storage.title')}</Stack.Title>
      </Stack.Screen>
      <Stack.Screen name="about">
        <Stack.Title>{t('settings.about.title')}</Stack.Title>
      </Stack.Screen>
      <Stack.Screen name="whats-new">
        <Stack.Title>{t('settings.whatsNew.title')}</Stack.Title>
      </Stack.Screen>
      <Stack.Screen name="privacy">
        <Stack.Title>{t('privacy.title')}</Stack.Title>
      </Stack.Screen>
      <Stack.Screen name="licenses">
        <Stack.Title>{t('settings.licenses.title')}</Stack.Title>
      </Stack.Screen>
    </Stack>
  );
}
