/**
 * The sheets' route options (docs/DESIGN.md 2.2, 6.19, 11.3, 11.8, 11.14).
 */
import { describe, expect, it } from 'vitest';

import { type RoutePlatform, sheetBackground, sheetBottomSpace, sheetOptions } from '../route-options';

const IOS_18: RoutePlatform = { os: 'ios', iosMajor: 18 };
const IOS_26: RoutePlatform = { os: 'ios', iosMajor: 26 };
const IOS_27: RoutePlatform = { os: 'ios', iosMajor: 27 };
const ANDROID: RoutePlatform = { os: 'android' };
const WEB: RoutePlatform = { os: 'web' };

const ELEVATED = '#1F2228';

describe('sheetOptions', () => {
  it('fits quality to its content, with a grabber and radius 28 before iOS 26', () => {
    for (const platform of [IOS_18, ANDROID]) {
      expect(sheetOptions(platform, ELEVATED)).toEqual({
        presentation: 'formSheet',
        sheetAllowedDetents: 'fitToContents',
        sheetGrabberVisible: true,
        sheetCornerRadius: 28,
        contentStyle: { backgroundColor: ELEVATED },
      });
    }
  });

  it('leaves the corner radius to the system on iOS 26 and later', () => {
    for (const platform of [IOS_26, IOS_27]) {
      const options = sheetOptions(platform, 'transparent');
      expect(options).toMatchObject({ presentation: 'formSheet', sheetGrabberVisible: true });
      expect(options).not.toHaveProperty('sheetCornerRadius');
    }
  });

  it('treats an unknown iOS version as one before iOS 26', () => {
    expect(sheetOptions({ os: 'ios' }, ELEVATED)).toMatchObject({ sheetCornerRadius: 28 });
  });

  it('keeps the defaults 11.3 relies on: elevation 24, no top-inset overflow, dimmed', () => {
    for (const platform of [IOS_18, IOS_26, ANDROID]) {
      const options = sheetOptions(platform, ELEVATED);
      expect(options).not.toHaveProperty('sheetElevation');
      expect(options).not.toHaveProperty('sheetShouldOverflowTopInset');
      expect(options).not.toHaveProperty('sheetLargestUndimmedDetentIndex');
    }
  });

  it('presents a transparent modal with no animation on web, where WebSheet draws the sheet', () => {
    expect(sheetOptions(WEB, ELEVATED)).toEqual({
      presentation: 'transparentModal',
      animation: 'none',
      contentStyle: { backgroundColor: 'transparent' },
    });
  });
});

describe('sheetBottomSpace', () => {
  it('Android and web: 16 above the navigation bar or the home indicator', () => {
    expect(sheetBottomSpace('android', 48)).toBe(64);
    expect(sheetBottomSpace('web', 34)).toBe(50);
  });

  it('iOS: 16 alone, because the system adds the inset to the height it is given', () => {
    expect(sheetBottomSpace('ios', 34)).toBe(16);
    expect(sheetBottomSpace('ios', 0)).toBe(16);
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
    expect(Object.keys(sheetOptions(ANDROID, ELEVATED)).filter((key) => key.startsWith('statusBar'))).toEqual([]);
  });
});
