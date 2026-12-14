/**
 * One item of a DownloadCard (docs/DESIGN.md 6.16): 52 pt tall, the 40 pt thumbnail (carrying the 20 pt ring while it
 * downloads), the label (`callout` 500) and the trailing status (`numeric.m`) with its icon, or the row's S tertiary
 * action: Retry, Save, Download again, Resume.
 *
 * The thumbnail, label and status read as one element, "Video 2, 720p, 2.6 of 4.3 megabytes" (12.1); the action is
 * its own button ("Retry photo 4").
 */
import { StyleSheet, View } from 'react-native';

import type { DownloadJob } from '@/core/downloads';
import { Button, Icon, ProgressRing, Text } from '@/ui';

import type { RowActionKind, TransferRowView } from '../rows';
import { MediaThumb } from './media-thumb';

export type DownloadRowProps = {
  job: DownloadJob;
  view: TransferRowView;
  onAction: (kind: RowActionKind) => void;
  /** The thumbnail shows its type glyph instead of the image (a sensitive post on the Save canvas, 6.9). */
  covered?: boolean;
};

export function DownloadRow({ job, view, onAction, covered = false }: DownloadRowProps) {
  const { status, action, ring } = view;
  return (
    <View style={styles.row}>
      <View accessible accessibilityLabel={view.accessibilityLabel} style={styles.item}>
        <MediaThumb media={job.media} veiled={ring !== undefined} covered={covered}>
          {ring ? <ProgressRing size={20} progress={ring.progress} /> : null}
        </MediaThumb>
        <Text role="callout" weight={500} numberOfLines={2} style={styles.label}>
          {view.label}
        </Text>
        {status.icon || status.text ? (
          <View style={styles.status}>
            {status.icon ? <Icon name={status.icon.name} size={status.icon.size} color={status.icon.color} /> : null}
            {status.text ? (
              <Text role="numeric.m" color={status.color} numberOfLines={1}>
                {status.text}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>
      {action ? (
        <Button
          variant="tertiary"
          size="S"
          label={action.label}
          accessibilityLabel={action.accessibilityLabel}
          onPress={() => onAction(action.kind)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 4 },
  item: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  label: { flex: 1 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
});
