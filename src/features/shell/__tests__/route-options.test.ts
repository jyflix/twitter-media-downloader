/**
 * The sheets' route options (docs/DESIGN.md 2.2, 6.19, 11.3, 11.8, 11.14).
 */
import { describe, expect, it } from 'vitest';

import { type RoutePlatform, sheetBackground, sheetOptions } from '../route-options';

const IOS_18: RoutePlatform = { os: 'ios', iosMajor: 18 };
const IOS_26: RoutePlatform = { os: 'ios', iosMajor: 26 };
const IOS_27: RoutePlatform = { os: 'ios', iosMajor: 27 };
const ANDROID: RoutePlatform = { os: 'android' };
const WEB: RoutePlatform = { os: 'web' };

const ELEVATED = '#1F2228';

describe('sheetOptions', () => {
  it('fits quality and share-help to their content, with a grabber and radius 28 before iOS 26', () => {
    for (const platform of [IOS_18, ANDROID]) {
      expect(sheetOptions('fit', platform, ELEVATED)).toEqual({
        presentation: 'formSheet',
        sheetAllowedDetents: 'fitToContents',
        sheetGrabberVisible: true,
        sheetCornerRadius: 28,
        contentStyle: { backgroundColor: ELEVATED },
      });
    }
  });

  it('opens transfers at half height, lets it grow to full, and grows it when the list scrolls past its top', () => {
    expect(sheetOptions('transfers', ANDROID, ELEVATED)).toMatchObject({
      presentation: 'formSheet',
      sheetAllowedDetents: [0.5, 1],
      sheetInitialDetentIndex: 0,
      sheetExpandsWhenScrolledToEdge: true,
      sheetCornerRadius: 28,
    });
  });

  it('leaves the corner radius to the system on iOS 26 and later', () => {
    for (const platform of [IOS_26, IOS_27]) {
      for (const kind of ['fit', 'transfers'] as const) {
        const options = sheetOptions(kind, platform, 'transparent');
        expect(options).toMatchObject({ presentation: 'formSheet', sheetGrabberVisible: true });
        expect(options).not.toHaveProperty('sheetCornerRadius');
      }
    }
  });

  it('treats an unknown iOS version as one before iOS 26', () => {
    expect(sheetOptions('fit', { os: 'ios' }, ELEVATED)).toMatchObject({ sheetCornerRadius: 28 });
  });

  it('keeps the defaults 11.3 relies on: elevation 24, no top-inset overflow, every detent dimmed', () => {
    for (const platform of [IOS_18, IOS_26, ANDROID]) {
      const options = sheetOptions('transfers', platform, ELEVATED);
      expect(options).not.toHaveProperty('sheetElevation');
      expect(options).not.toHaveProperty('sheetShouldOverflowTopInset');
      expect(options).not.toHaveProperty('sheetLargestUndimmedDetentIndex');
    }
  });

  it('presents a transparent modal with no animation on web, where WebSheet draws the sheet', () => {
    for (const kind of ['fit', 'transfers'] as const) {
      expect(sheetOptions(kind, WEB, ELEVATED)).toEqual({
        presentation: 'transparentModal',
        animation: 'none',
        contentStyle: { backgroundColor: 'transparent' },
      });
    }
  });
});

describe('sheetBackground', () => {
  it("is transparent where the glass gate is on, so the system's glass sheet shows", () => {
    expect(sheetBackground('glass', ELEVATED)).toBe('transparent');
  });

  it('is bg.elevated everywhere else', () => {
    expect(sheetBackground('blur', ELEVATED)).toBe(ELEVATED);
    expect(sheetBackground('solid', ELEVATED)).toBe(ELEVATED);
  });
});

describe('Android status bar (11.8)', () => {
  it('never gets a native-stack status bar option from any route', () => {
    const all = [sheetOptions('fit', ANDROID, ELEVATED), sheetOptions('transfers', ANDROID, ELEVATED)];
    expect(all.flatMap((options) => Object.keys(options)).filter((key) => key.startsWith('statusBar'))).toEqual([]);
  });
});
