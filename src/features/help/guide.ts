/**
 * The "How to save from X" guide (docs/DESIGN.md 6.28, 7.6): its three ways in order, each with short numbered
 * steps in the platform's words ("tap Paste" or "tap Paste link", Photos or Gallery), and the footer's version line.
 * Plain TypeScript: the sheet renders it, and the illustration's loop (./loop.ts) names the same step ids.
 */
import { copyFor, type Side } from '@/copy';
import { formatInteger } from '@/engine/format';

export type WayId = 'share' | 'copy' | 'type';

export type StepId = 'share.1' | 'share.2' | 'share.3' | 'copy.1' | 'copy.2' | 'copy.3' | 'type.1' | 'type.2';

export interface GuideStep {
  readonly id: StepId;
  /** The number in the step's disc. */
  readonly number: string;
  /** One line: "Tap Share on a post". */
  readonly text: string;
  /** The row as one screen-reader element: "Step 1 of 3. Tap Share on a post." (12.1). */
  readonly accessibilityLabel: string;
}

export interface GuideWay {
  readonly id: WayId;
  /** The way's header. */
  readonly title: string;
  /** The tag after the header: "Fastest" on the first way. */
  readonly tag?: string;
  readonly steps: readonly GuideStep[];
  /** The footnote under the steps. */
  readonly tip?: string;
}

/** The three ways of 7.6, in order: share from X, copy the link, type or paste. Every way ends with the Save step. */
export function guideWays(side: Side): GuideWay[] {
  const { t } = copyFor(side);
  const save = t('shareHelp.save');
  const steps = (entries: readonly (readonly [StepId, string])[]): GuideStep[] => {
    const total = formatInteger(entries.length);
    return entries.map(([id, text], position) => {
      const number = formatInteger(position + 1);
      return { id, number, text, accessibilityLabel: t('shareHelp.stepLabel', { index: number, total, text }) };
    });
  };
  return [
    {
      id: 'share',
      title: t('shareHelp.share.title'),
      tag: t('shareHelp.share.tag'),
      steps: steps([
        ['share.1', t('shareHelp.share.step1')],
        ['share.2', t('shareHelp.share.step2')],
        ['share.3', save],
      ]),
      tip: t('shareHelp.share.tip'),
    },
    {
      id: 'copy',
      title: t('shareHelp.copy.title'),
      steps: steps([
        ['copy.1', t('shareHelp.copy.step1')],
        ['copy.2', t('shareHelp.copy.step2')],
        ['copy.3', save],
      ]),
    },
    {
      id: 'type',
      title: t('shareHelp.type.title'),
      steps: steps([
        ['type.1', t('shareHelp.type.step1')],
        ['type.2', save],
      ]),
      tip: t('shareHelp.type.tip'),
    },
  ];
}

/**
 * The version the footer shows: `extra.releaseVersion` (the whole version, "1.1.0-beta.1"), else `version` (x.y.z),
 * else nothing, so a build without either shows no version line rather than an empty one.
 */
export function appVersion(releaseVersion: unknown, version: unknown): string | undefined {
  return textOf(releaseVersion) ?? textOf(version);
}

function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}
