/** The Save header (docs/DESIGN.md 6.30): "X Downloader", and on the right the offline status when there is one. */
import { t } from '@/copy';
import { OfflineStatus } from '@/features/shell/components/offline-status';
import { ScreenHeader } from '@/ui';

export function SaveHeader() {
  return (
    <ScreenHeader title={t('save.header.title')}>
      <OfflineStatus />
    </ScreenHeader>
  );
}
