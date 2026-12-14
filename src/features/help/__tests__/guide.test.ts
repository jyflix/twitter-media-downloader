import { describe, expect, it } from 'vitest';

import { appVersion, guideWays } from '../guide';

describe('guideWays (7.6)', () => {
  it('lists the three ways in order, in the iOS words', () => {
    const ways = guideWays('ios');
    expect(ways.map((way) => way.id)).toEqual(['share', 'copy', 'type']);
    expect(ways.map((way) => way.title)).toEqual(['Share from X', 'Copy the link', 'Type or paste']);
    expect(ways.map((way) => way.steps.map((step) => step.text))).toEqual([
      ['Tap Share on a post', 'Tap X Video in the app row', 'Tap Save, and find it in Photos'],
      ['Tap Share, then Copy link', 'Open X Video and tap Paste', 'Tap Save, and find it in Photos'],
      ['Type or paste a link in X Video', 'Tap Save, and find it in Photos'],
    ]);
    expect(ways.map((way) => way.tip)).toEqual([
      "Can't see X Video? Tap More at the end of the row.",
      undefined,
      'Works with x.com, twitter.com and t.co links.',
    ]);
  });

  it('uses the Android words on Android', () => {
    const ways = guideWays('android');
    expect(ways.map((way) => way.steps.map((step) => step.text))).toEqual([
      ['Tap Share on a post', 'Choose X Video', 'Tap Save, and find it in Gallery'],
      ['Tap Share, then Copy link', 'Open X Video and tap Paste link', 'Tap Save, and find it in Gallery'],
      ['Type or paste a link in X Video', 'Tap Save, and find it in Gallery'],
    ]);
    expect(ways[0].tip).toBe("Can't see X Video? Scroll the list of apps.");
  });

  it('tags only the first way, as the fastest', () => {
    for (const side of ['ios', 'android'] as const) {
      expect(guideWays(side).map((way) => way.tag)).toEqual(['Fastest', undefined, undefined]);
    }
  });

  it('numbers each way from 1 and reads every step as one element: "Step 1 of 3. Tap Share on a post." (12.1)', () => {
    const [share, copy, type] = guideWays('ios');
    expect(share.steps.map((step) => step.number)).toEqual(['1', '2', '3']);
    expect(share.steps.map((step) => step.accessibilityLabel)).toEqual([
      'Step 1 of 3. Tap Share on a post.',
      'Step 2 of 3. Tap X Video in the app row.',
      'Step 3 of 3. Tap Save, and find it in Photos.',
    ]);
    expect(copy.steps[1].accessibilityLabel).toBe('Step 2 of 3. Open X Video and tap Paste.');
    expect(type.steps.map((step) => step.accessibilityLabel)).toEqual([
      'Step 1 of 2. Type or paste a link in X Video.',
      'Step 2 of 2. Tap Save, and find it in Photos.',
    ]);
  });

  it('gives every step a unique id, named after its way and number', () => {
    const steps = guideWays('android').flatMap((way) => way.steps.map((step) => ({ way: way.id, step })));
    expect(new Set(steps.map(({ step }) => step.id)).size).toBe(steps.length);
    for (const { way, step } of steps) expect(step.id).toBe(`${way}.${step.number}`);
  });

  it('keeps every step to one short line', () => {
    for (const side of ['ios', 'android'] as const) {
      for (const step of guideWays(side).flatMap((way) => way.steps)) expect(step.text.length).toBeLessThanOrEqual(36);
    }
  });
});

describe('appVersion', () => {
  it('prefers the whole release version, then x.y.z', () => {
    expect(appVersion('1.1.0-beta.1', '1.1.0')).toBe('1.1.0-beta.1');
    expect(appVersion(undefined, '1.1.0')).toBe('1.1.0');
    expect(appVersion('  ', ' 1.0.0 ')).toBe('1.0.0');
  });

  it('is undefined without a usable version', () => {
    expect(appVersion(undefined, undefined)).toBeUndefined();
    expect(appVersion(3, null)).toBeUndefined();
    expect(appVersion('', '')).toBeUndefined();
  });
});
