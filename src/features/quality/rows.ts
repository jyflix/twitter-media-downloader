/**
 * The quality sheet's model (docs/DESIGN.md 6.14): its rows, sections, header and picks, from the Save flow's post,
 * selection and QualityChoice. Plain TypeScript, so the sheet draws what these return and the unit tests read the
 * same values.
 *
 * - BEST tags the first variant (variants come best first). DATA SAVER tags the largest variant whose short side is at
 *   most 480, so a video without one has no DATA SAVER tag, and a lone 480p variant carries both.
 * - A row pick changes that video alone. When the pick is what the batch control already gives the video, the
 *   override is dropped, so "N videos set separately" counts only real differences (the QualityChip's Mixed, 6.6).
 * - The batch control applies Best or Data saver to every video and clears the overrides.
 */
import { copyFor, type Side } from '@/copy';
import { formatBitrate, formatBytes, formatDuration, formatInteger, spokenBytes, spokenDuration } from '@/engine/format';
import { DATA_SAVER_MAX_SHORT_SIDE, pickVariant } from '@/engine/quality';
import type { Post, VideoMedia, VideoVariant } from '@/engine/types';
import { chosenVariant, type QualityChoice, type SaveState } from '@/features/save/machine';
import { spoken } from '@/features/toast/spoken';

/** `pick` (the QualityChip, a long press on Save) closes after a pick; `save` ("Ask every time") has a footer Save. */
export type QualityMode = 'pick' | 'save';

/** In `pick` mode the sheet closes this long after a pick, once the check has moved (4.3). */
export const PICK_CLOSE_DELAY_MS = 200;

/** From this font scale the size moves under the label (6.14). */
export const SIZE_BELOW_FONT_SCALE = 1.5;

export type QualityTag = 'best' | 'dataSaver';

export interface QualityRow {
  /** The variant's URL, unique within a video. */
  readonly key: string;
  readonly variant: VideoVariant;
  /** "1080p". */
  readonly label: string;
  /** BEST, then DATA SAVER. */
  readonly tags: readonly QualityTag[];
  /** "~24 MB"; undefined without an estimate. */
  readonly size?: string;
  /** "1920 × 1080 · 2.2 Mbps"; undefined when neither the size nor the bitrate is known. */
  readonly detail?: string;
  readonly selected: boolean;
  /** "1080p, best, about 24 megabytes" (12.1). */
  readonly accessibilityLabel: string;
}

export interface QualitySection {
  readonly media: VideoMedia;
  /** "VIDEO 1 · 1:27". */
  readonly title: string;
  /** "Video 1, 1 minute 27 seconds": the header as spoken (10.1). */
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

/** The Save state's post context, from `ready` on; undefined while there's no post on the Save screen. */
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

/** The `mode` route param; anything but `save` is `pick`. */
export function qualityMode(param: string | string[] | undefined): QualityMode {
  const value = Array.isArray(param) ? param[0] : param;
  return value === 'save' ? 'save' : 'pick';
}

/** The selected videos, in selection order. GIFs and photos have a single file, so they have no rows (6.14). */
export function selectedVideos(post: Post, selected: readonly number[]): VideoMedia[] {
  return selected.flatMap((position) => {
    const media = post.media[position];
    return media?.type === 'video' ? [media] : [];
  });
}

/** The variant DATA SAVER tags: the largest whose short side is at most 480. */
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
    const estimate = variant.estimatedBytes;
    const spokenTags = tags.map((tag) => (tag === 'best' ? t('a11y.quality.tagBest') : t('a11y.quality.tagDataSaver'))).join('');
    const spokenSize = estimate === undefined ? '' : spokenBytes(estimate, { approximate: true });
    return {
      key: variant.url,
      variant,
      label: variant.label,
      tags,
      size: estimate === undefined ? undefined : formatBytes(estimate, { approximate: true }),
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

/** One section per selected video in a batch (6.14). */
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

/** The title row's subtitle: "Video · 1:27" for one video, "3 videos selected" for a batch. */
export function qualitySubtitle(videos: readonly VideoMedia[], side: Side): string {
  const { t, tp } = copyFor(side);
  if (videos.length > 1) return tp('quality.subtitle.selected', videos.length);
  const duration = formatDuration(videos[0]?.durationMs);
  return duration ? t('quality.subtitle.video', { duration }) : t('details.value.video');
}

/** A row picked in a video's section: that video saves at it, unless that's what the batch control gives it anyway. */
export function pickRow(quality: QualityChoice, media: VideoMedia, variant: VideoVariant): QualityChoice {
  const { [media.key]: _replaced, ...overrides } = quality.overrides;
  if (pickVariant(media, quality.all).url === variant.url) return { all: quality.all, overrides };
  return { all: quality.all, overrides: { ...overrides, [media.key]: variant.label } };
}

/** The batch control: Best or Data saver for every video. Each section's check follows (6.14). */
export function applyToAll(all: QualityChoice['all']): QualityChoice {
  return { all, overrides: {} };
}

/** How many selected videos save at something other than the batch control's value: "1 video set separately". */
export function separateCount(videos: readonly VideoMedia[], quality: QualityChoice): number {
  return videos.filter((media) => chosenVariant(media, quality)?.url !== pickVariant(media, quality.all).url).length;
}

/** "1 video set separately", or nothing while every video follows the batch control. */
export function separateLine(videos: readonly VideoMedia[], quality: QualityChoice, side: Side): string | undefined {
  const count = separateCount(videos, quality);
  return count > 0 ? copyFor(side).tp('quality.overrides', count) : undefined;
}

/** The batch control's segments, in order, and the selected one. */
export function segments(quality: QualityChoice, side: Side): { values: [string, string]; index: 0 | 1 } {
  const { t } = copyFor(side);
  return { values: [t('quality.segment.best'), t('quality.segment.dataSaver')], index: quality.all === 'best' ? 0 : 1 };
}

/** The segment at `index` as the QualityChoice value. */
export function segmentValue(index: number): QualityChoice['all'] {
  return index === 1 ? 'data_saver' : 'best';
}

/** Whether "Sizes are estimates." applies: some row shows an estimated size. */
export function hasEstimates(videos: readonly VideoMedia[]): boolean {
  return videos.some((media) => media.variants.some((variant) => variant.estimatedBytes !== undefined));
}

/**
 * Drops the separator an empty placeholder leaves at the end: "VIDEO 1 · " without a duration, "1080p, best, "
 * without a size, "1920 × 1080 · " for a GIF's zero bitrate.
 */
export function trimTail(text: string): string {
  return text.replace(/(?:\s*[·,]\s*)+$/u, '');
}
