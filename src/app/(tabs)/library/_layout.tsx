/**
 * The Library stack (docs/DESIGN.md 2.2, 6.25): one screen under a large title. The search bar and the header
 * actions come with the Library itself (15.4 step 10).
 */
import { Stack } from 'expo-router';

import { t } from '@/copy';
import { stackHeaderOptions } from '@/features/shell/route-options';
import { routePlatform } from '@/features/shell/route-platform';
import { useTheme } from '@/theme';

const LARGE_TITLE = { headerLargeTitleEnabled: true };

export default function LibraryLayout() {
  const theme = useTheme();
  return (
    <Stack screenOptions={stackHeaderOptions(routePlatform, theme.colors.bg.canvas)}>
      <Stack.Screen name="index" options={LARGE_TITLE}>
        <Stack.Title large>{t('library.title')}</Stack.Title>
      </Stack.Screen>
    </Stack>
  );
}
