/**
 * The rows of the History (docs/DESIGN.md 7.1): what was saved before this visit, in one card per day. Plain functions of
 * the items the app remembers (src/core/history.ts).
 *
 * Screen readers hear a row as one: "Video from Kai Moreno, 31 seconds, 23 megabytes", under its day's heading.
 */
import { copyFor, type Side } from '@/copy';
import type { SavedItem } from '@/core/history';
import { formatBytes, formatDay, formatDuration, spokenBytes, spokenDay, spokenDuration } from '@/engine/format';

import { kindLabel, type ListMedia } from './list';

/** Rows shown at first, and more with each tap on Show more: a long history costs nothing until someone looks for it. */
export const PAGE = 20;

export interface HistoryRow {
  readonly id: string;
  readonly item: SavedItem;
  readonly media: ListMedia;
  readonly name: string;
  /** "@kai". */
  readonly handle: string;
  /** "Video · 0:31 · 23 MB". With large text it takes two lines, and breaks between two of these, never within one. */
  readonly detail: string;
  readonly accessibilityLabel: string;
}

export interface HistoryDay {
  /** The day itself, whatever its title says today. */
  readonly key: string;
  /** "Today", "Yesterday", "Monday", "Dec 28". */
  readonly title: string;
  readonly spokenTitle: string;
  readonly rows: readonly HistoryRow[];
}

/** `items`, newest first, by the day they were saved. `now` is any moment of today. */
export function historyDays(items: readonly SavedItem[], now: number, side: Side): HistoryDay[] {
  const days: (HistoryDay & { rows: HistoryRow[] })[] = [];
  for (const item of items) {
    const key = new Date(item.savedAt).toDateString();
    let day = days.at(-1);
    if (day?.key !== key) {
      day = { key, title: formatDay(item.savedAt, now), spokenTitle: spokenDay(item.savedAt, now), rows: [] };
      days.push(day);
    }
    day.rows.push(historyRow(item, side));
  }
  return days;
}

/** The post's link, which opens it with this item selected when it has several. */
export function itemLink({ url, type, index, total }: Pick<SavedItem, 'url' | 'type' | 'index' | 'total'>): string {
  return total > 1 ? `${url}/${type === 'photo' ? 'photo' : 'video'}/${index}` : url;
}

const TYPE = { video: 'transfers.type.video', gif: 'transfers.type.gif', photo: 'transfers.type.photo' } as const;

function historyRow(item: SavedItem, side: Side): HistoryRow {
  const { t } = copyFor(side);
  const { id, type, index, durationMs, bytes, thumbnail = '' } = item;
  const detail = [t(TYPE[type]), durationMs === undefined ? '' : formatDuration(durationMs), bytes === undefined ? '' : formatBytes(bytes)];
  const kind = kindLabel(item, item.total, side);
  return {
    id,
    item,
    media: { key: id, type, index, durationMs, thumbnail: { small: thumbnail, medium: '', large: '' } },
    name: item.name,
    handle: `@${item.handle}`,
    detail: detail
      .filter(Boolean)
      .map((fact) => fact.replaceAll(' ', '\u00a0'))
      .join(' · '),
    accessibilityLabel: t('a11y.list.row', {
      kind,
      name: item.name,
      status: [spokenDuration(durationMs), bytes === undefined ? t('a11y.tile.saved') : spokenBytes(bytes)].filter(Boolean).join(', '),
    }),
  };
}
