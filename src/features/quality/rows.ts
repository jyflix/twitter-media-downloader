/**
 * What the quality sheet shows and what a pick does (docs/DESIGN.md 6.14), from the Save flow's post, selection and
 * quality choice. Pure functions.
 *
 * - BEST tags the first variant, since they come best first. DATA SAVER tags the largest one of at most 480p, so a video
 *   can have none, and a lone 480p variant has both tags.
 * - With several videos, a control on top sets Best or Data saver for all of them and drops the picks made one by one.
 * - A row changes its own video alone. Picking what the control gives that video anyway drops its override, so "2 videos
 *   set separately" counts only real differences.
 */
import { copyFor, type Side } from '@/copy';
import { formatBitrate, formatBytes, formatDuration, formatInteger, spokenBytes, spokenDuration } from '@/engine/format';
import { DATA_SAVER_MAX_SHORT_SIDE, pickVariant } from '@/engine/quality';
import type { Post, VideoMedia, VideoVariant } from '@/engine/types';
import { chosenVariant, type QualityChoice, type SaveState } from '@/features/save/machine';
import { spoken } from '@/features/toast/spoken';

/** For one video, the sheet closes this long after a pick, so that one sees the check move. */
export const PICK_CLOSE_DELAY_MS = 200;

/** From this font scale the size stands under the label, not beside it. */
export const SIZE_BELOW_FONT_SCALE = 1.5;

export type QualityTag = 'best' | 'dataSaver';

export interface QualityRow {
  readonly key: string;
  readonly variant: VideoVariant;
  /** "1080p". */
  readonly label: string;
  readonly tags: readonly QualityTag[];
  /** "24 MB"; undefined while it isn't known. */
  readonly size?: string;
  /** "1920 × 1080 · 2.2 Mbps"; undefined when neither the size nor the bitrate is known. */
  readonly detail?: string;
  readonly selected: boolean;
  /** "1080p, best, 24 megabytes". */
  readonly accessibilityLabel: string;
}

export interface QualitySection {
  readonly media: VideoMedia;
  /** "VIDEO 1 · 1:27". */
  readonly title: string;
  /** "Video 1, 1 minute 27 seconds". */
  readonly accessibilityLabel: string;
  readonly rows: readonly QualityRow[];
}

/** What the Save flow hands the sheet: its post, the selected positions and the quality they save at. */
export interface QualityHandoff {
  readonly post: Post;
  /** Positions in `post.media`, in selection order. */
  readonly selected: readonly number[];
  readonly quality: QualityChoice;
}

/** The hand-over from the Save state; undefined while there's no post on the Save screen. */
export function handoffOf(state: SaveState): QualityHandoff | undefined {
  switch (state.tag) {
    case 'ready':
    case 'active':
    case 'done':
    case 'failedTransfer':
    case 'partial':
      return { post: state.post, selected: state.selected, quality: state.quality };
    default:
      return undefined;
  }
}

/** The selected videos, in selection order. GIFs and photos have a single file, so nothing to choose. */
export function selectedVideos(post: Post, selected: readonly number[]): VideoMedia[] {
  return selected.flatMap((position) => {
    const media = post.media[position];
    return media?.type === 'video' ? [media] : [];
  });
}

/** The variant DATA SAVER tags. */
export function dataSaverVariant(media: VideoMedia): VideoVariant | undefined {
  return media.variants.find((variant) => variant.shortSide !== undefined && variant.shortSide <= DATA_SAVER_MAX_SHORT_SIDE);
}

/** The rows of one video, best first, with the check on the variant it saves at. */
export function qualityRows(media: VideoMedia, quality: QualityChoice, side: Side): QualityRow[] {
  const { t } = copyFor(side);
  const chosen = chosenVariant(media, quality)?.url;
  const best = media.variants[0]?.url;
  const saver = dataSaverVariant(media)?.url;
  return media.variants.map((variant) => {
    const tags: QualityTag[] = [];
    if (variant.url === best) tags.push('best');
    if (variant.url === saver) tags.push('dataSaver');
    const { bytes } = variant;
    const spokenTags = tags.map((tag) => (tag === 'best' ? t('a11y.quality.tagBest') : t('a11y.quality.tagDataSaver'))).join('');
    const spokenSize = bytes === undefined ? '' : spokenBytes(bytes);
    return {
      key: variant.url,
      variant,
      label: variant.label,
      tags,
      size: bytes === undefined ? undefined : formatBytes(bytes),
      detail: detailLine(variant, side),
      selected: variant.url === chosen,
      accessibilityLabel: trimTail(t('a11y.quality.row', { label: variant.label, tags: spokenTags, size: spokenSize })),
    };
  });
}

/** "1920 × 1080 · 2.2 Mbps"; the bitrate alone when the dimensions are unknown. */
function detailLine(variant: VideoVariant, side: Side): string | undefined {
  const bitrate = formatBitrate(variant.bitrate);
  if (variant.width === undefined || variant.height === undefined) return bitrate || undefined;
  // Dimensions are measurements, not counts: no thousands separator ("1920", never "1,920").
  const text = copyFor(side).t('quality.row.detail', { width: String(variant.width), height: String(variant.height), bitrate });
  return trimTail(text);
}

/** One section per selected video. */
export function qualitySections(videos: readonly VideoMedia[], quality: QualityChoice, side: Side): QualitySection[] {
  const { t } = copyFor(side);
  return videos.map((media) => {
    const index = formatInteger(media.index);
    return {
      media,
      title: trimTail(t('quality.section', { index, duration: formatDuration(media.durationMs) })),
      accessibilityLabel: trimTail(spoken(t('post.list.video', { index, duration: spokenDuration(media.durationMs) }))),
      rows: qualityRows(media, quality, side),
    };
  });
}

/** The sheet's subtitle: "Video · 1:27" for one video, "3 videos selected" for a batch. */
export function qualitySubtitle(videos: readonly VideoMedia[], side: Side): string {
  const { t, tp } = copyFor(side);
  if (videos.length > 1) return tp('quality.subtitle.selected', videos.length);
  const duration = formatDuration(videos[0]?.durationMs);
  return duration ? t('quality.subtitle.video', { duration }) : t('transfers.type.video');
}

/** A row picked in a video's section: that video saves at it, unless that's what the control on top gives it anyway. */
export function pickRow(quality: QualityChoice, media: VideoMedia, variant: VideoVariant): QualityChoice {
  const { [media.key]: _replaced, ...overrides } = quality.overrides;
  if (pickVariant(media, quality.all).url === variant.url) return { all: quality.all, overrides };
  return { all: quality.all, overrides: { ...overrides, [media.key]: variant.label } };
}

/** Best or Data saver for every video. */
export function applyToAll(all: QualityChoice['all']): QualityChoice {
  return { all, overrides: {} };
}

/** How many selected videos save at something other than what the control on top gives them. */
export function separateCount(videos: readonly VideoMedia[], quality: QualityChoice): number {
  return videos.filter((media) => chosenVariant(media, quality)?.url !== pickVariant(media, quality.all).url).length;
}

/** "1 video set separately", or nothing while every video follows the control on top. */
export function separateLine(videos: readonly VideoMedia[], quality: QualityChoice, side: Side): string | undefined {
  const count = separateCount(videos, quality);
  return count > 0 ? copyFor(side).tp('quality.overrides', count) : undefined;
}

/** The control's segments, and the selected one. */
export function segments(quality: QualityChoice, side: Side): { values: [string, string]; index: 0 | 1 } {
  const { t } = copyFor(side);
  return { values: [t('quality.segment.best'), t('quality.segment.dataSaver')], index: quality.all === 'best' ? 0 : 1 };
}

/** What the segment at `index` stands for. */
export function segmentValue(index: number): QualityChoice['all'] {
  return index === 1 ? 'data_saver' : 'best';
}

/**
 * Drops the separator an empty placeholder leaves at the end: "VIDEO 1 · " without a duration, "1080p, best, "
 * without a size, "1920 × 1080 · " for a GIF's zero bitrate.
 */
export function trimTail(text: string): string {
  return text.replace(/(?:\s*[·,]\s*)+$/u, '');
}
