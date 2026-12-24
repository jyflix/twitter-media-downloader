/**
 * src/components/crash.ts, the crash screens' logic (docs/DESIGN.md 7.7): the inlined colors, type and sizes against
 * 7.7's table and the theme tokens they copy, the confirmations, the copied details and the Known problems link.
 */
import { describe, expect, it } from 'vitest';

import { FORBIDDEN_COPY } from '@/copy/forbidden';
import { strings } from '@/copy/strings';
import { buildTheme, fontFace, radius, type ThemePlatform, type } from '@/theme';
import { rippleColor } from '@/ui/color';

import appConfig from '../../../app.config';
import {
  CRASH_MAX_FONT_SCALE,
  CRASH_METRICS,
  CRASH_PALETTES,
  CRASH_TYPE,
  type CrashEnvironment,
  type CrashScheme,
  crashDetails,
  crashScheme,
  crashWeight,
  FEEDBACK_MS,
  keyboardFocus,
  knownProblemsUrl,
  scrubDetail,
  speaksFeedback,
  tryRead,
} from '../crash';

const SCHEMES: CrashScheme[] = ['light', 'dark'];
const ANDROID: ThemePlatform = { os: 'android', androidApi: 35 };

describe('colors (7.7)', () => {
  it("are 7.7's table", () => {
    const table = (scheme: CrashScheme) => {
      const { canvas, icon, title, body, primary, primaryLabel, tertiary } = CRASH_PALETTES[scheme];
      return { canvas, icon, title, body, primary, primaryLabel, tertiary };
    };
    expect(table('light')).toEqual({
      canvas: '#F4F5F7',
      icon: '#4D525C',
      title: '#0B0C0F',
      body: '#4D525C',
      primary: '#0B0C0F',
      primaryLabel: '#FFFFFF',
      tertiary: '#0B0C0F',
    });
    expect(table('dark')).toEqual({
      canvas: '#0A0B0D',
      icon: '#A8ADB6',
      title: '#F3F4F6',
      body: '#A8ADB6',
      primary: '#C8F031',
      primaryLabel: '#0B0C0F',
      tertiary: '#F3F4F6',
    });
  });

  it.each(SCHEMES)('equal the %s theme tokens they copy (3.1, 6.4, 12.7)', (scheme) => {
    const theme = buildTheme(scheme, 393, ANDROID);
    const { bg, text, accent, focus } = theme.colors;
    expect(CRASH_PALETTES[scheme]).toEqual({
      canvas: bg.canvas,
      icon: text.secondary,
      title: text.primary,
      body: text.secondary,
      primary: accent.fill,
      primaryPressed: accent.pressed,
      primaryLabel: accent.on,
      primaryRipple: rippleColor(theme, 'accent'),
      tertiary: text.primary,
      tertiaryRipple: rippleColor(theme, 'field'),
      focusRing: focus.ring,
    });
  });

  it('follow the system scheme, light unless it says dark', () => {
    expect(crashScheme('dark')).toBe('dark');
    expect(['light', null, undefined, 'unspecified'].map(crashScheme)).toEqual(['light', 'light', 'light', 'light']);
  });
});

describe('type and sizes (7.7, 6.4, 12.3, 12.7)', () => {
  const role = ({ size, lineHeight, weight, tracking, ramp }: (typeof type)[keyof typeof type]) => ({
    fontSize: size,
    lineHeight,
    weight,
    letterSpacing: tracking,
    ramp,
  });

  it('draw the title in title1 (28/34 700), the body in body (16/22) and the labels in callout 600', () => {
    expect(CRASH_TYPE.title).toEqual(role(type.title1));
    expect(CRASH_TYPE.body).toEqual(role(type.body));
    expect(CRASH_TYPE.label).toEqual({ ...role(type.callout), weight: 600 });
    expect([CRASH_TYPE.title.fontSize, CRASH_TYPE.title.lineHeight, CRASH_TYPE.title.weight]).toEqual([28, 34, 700]);
  });

  it('cap every text at twice the base size (12.3)', () => {
    expect(CRASH_MAX_FONT_SCALE).toBe(2);
  });

  it.each([
    { os: 'ios', boldText: false },
    { os: 'ios', boldText: true },
    { os: 'android', boldText: false },
    { os: 'android', boldText: true },
    { os: 'web', boldText: false },
  ] as const)('weigh text as src/ui/text.tsx does: $os, Bold Text $boldText (11.11)', ({ os, boldText }) => {
    const platform: ThemePlatform = os === 'android' ? ANDROID : { os };
    for (const weight of [400, 600, 700] as const) {
      expect(crashWeight(weight, os, boldText), `${weight}`).toBe(fontFace({ weight }, platform, boldText).fontWeight);
    }
  });

  it('size the icon, the buttons and the column as 7.7 and 6.4 do', () => {
    expect(CRASH_METRICS).toMatchObject({
      icon: 40,
      iconStroke: 1.5,
      arrow: 16,
      buttonHeight: 48,
      buttonPaddingX: 18,
      primaryMinWidth: 160,
      tertiaryMinWidth: 120,
      pressedTextOpacity: 0.6,
      pill: radius.pill,
      focusRing: 2,
      focusRingOffset: 2,
    });
    // The label line and its padding make the 48 pt M height, which is also the Android touch target (12.7).
    expect(CRASH_TYPE.label.lineHeight + 2 * CRASH_METRICS.buttonPaddingY).toBe(CRASH_METRICS.buttonHeight);
  });
});

describe('confirmations (7.7, 8.9, 11.4)', () => {
  it('replace their label for 2 s', () => {
    expect(FEEDBACK_MS).toBe(2000);
  });

  it('speak "Copied" except on Android 13 and later, which confirm copies themselves', () => {
    expect(speaksFeedback('copied', 'ios', '26.1')).toBe(true);
    expect(speaksFeedback('copied', 'web', '0.0.0')).toBe(true);
    expect(speaksFeedback('copied', 'android', 24)).toBe(true);
    expect(speaksFeedback('copied', 'android', 32)).toBe(true);
    expect(speaksFeedback('copied', 'android', 33)).toBe(false);
    expect(speaksFeedback('copied', 'android', 36)).toBe(false);
  });

  it('always speak "Couldn\'t open the link": nothing else reports it', () => {
    for (const [os, version] of [
      ['ios', '26.1'],
      ['android', 24],
      ['android', 36],
      ['web', '0.0.0'],
    ] as const) {
      expect(speaksFeedback('linkFailed', os, version), os).toBe(true);
    }
  });
});

describe('Copy error details (7.7, crash.details)', () => {
  const TEMPLATE = strings.crash.details;
  const IOS: CrashEnvironment = {
    os: 'ios',
    osVersion: '26.1',
    releaseVersion: '1.1.0-beta.1',
    version: '1.1.0',
    iosBuildNumber: '1001000',
    androidVersionCode: 1001000,
  };
  const ANDROID_PHONE: CrashEnvironment = {
    os: 'android',
    osVersion: 35,
    osRelease: '15',
    releaseVersion: '1.0.0',
    version: '1.0.0',
    iosBuildNumber: '999',
    androidVersionCode: 1000000,
  };

  it('name the version, the build, the system and the error', () => {
    expect(crashDetails(TEMPLATE, IOS, new TypeError("Cannot read properties of undefined (reading 'media')"))).toBe(
      "Downloader 1.1.0-beta.1 (1001000) · iOS 26.1 · TypeError: Cannot read properties of undefined (reading 'media')",
    );
    expect(crashDetails(TEMPLATE, ANDROID_PHONE, new Error('boom'))).toBe('Downloader 1.0.0 (1000000) · Android 15 (API 35) · Error: boom');
  });

  it('fall back to what is known', () => {
    expect(crashDetails(TEMPLATE, { ...ANDROID_PHONE, osRelease: undefined }, new Error('boom'))).toBe(
      'Downloader 1.0.0 (1000000) · Android API 35 · Error: boom',
    );
    expect(crashDetails(TEMPLATE, { ...IOS, releaseVersion: undefined }, new Error('boom'))).toBe(
      'Downloader 1.1.0 (1001000) · iOS 26.1 · Error: boom',
    );
    expect(crashDetails(TEMPLATE, { os: 'ios', osVersion: '26.1', version: 7 }, new Error('boom'))).toBe(
      'Downloader 7 · iOS 26.1 · Error: boom',
    );
    expect(crashDetails(TEMPLATE, { os: 'ios' }, new Error('boom'))).toBe('Downloader ? · iOS · Error: boom');
  });

  it('leave out the build and the OS version on the web, which has neither', () => {
    expect(crashDetails(TEMPLATE, { os: 'web', osVersion: '0.0.0', version: '1.0.0' }, new Error('Mock crash: ?crash=app'))).toBe(
      'Downloader 1.0.0 · Web · Error: Mock crash: ?crash=app',
    );
  });

  it('take whatever was thrown', () => {
    expect(crashDetails(TEMPLATE, IOS, 'boom')).toBe('Downloader 1.1.0-beta.1 (1001000) · iOS 26.1 · Error: boom');
    expect(crashDetails(TEMPLATE, IOS, { name: 'AbortError' })).toBe('Downloader 1.1.0-beta.1 (1001000) · iOS 26.1 · AbortError');
    expect(crashDetails(TEMPLATE, IOS, { name: 42, message: ['x'] })).toBe('Downloader 1.1.0-beta.1 (1001000) · iOS 26.1 · 42');
    expect(crashDetails(TEMPLATE, IOS, undefined)).toBe('Downloader 1.1.0-beta.1 (1001000) · iOS 26.1 · Error: undefined');
  });

  it('hold no links, post ids, email addresses, @handles or home folder names', () => {
    const error = new Error(
      'Failed to load https://x.com/jack/status/1790000000000000000 for @jack (jack@example.com)\n at /Users/jack/app and pbs.twimg.com/media/abc.jpg',
    );
    expect(crashDetails(TEMPLATE, IOS, error)).toBe(
      'Downloader 1.1.0-beta.1 (1001000) · iOS 26.1 · Error: Failed to load <link> for @<name> (<email>) at /Users/<name>/app and <link>',
    );
    expect(scrubDetail('post 1790000000000000000 failed with status 404', 400)).toBe('post <id> failed with status 404');
    expect(scrubDetail('/home/runner/work/app.js', 400)).toBe('/home/<name>/work/app.js');
  });

  it('keep scoped packages and path aliases, which are not handles', () => {
    expect(scrubDetail('Unable to resolve @expo/vector-icons from @/core/posts', 400)).toBe(
      'Unable to resolve @expo/vector-icons from @/core/posts',
    );
  });

  it('hold no sign-in language (hard rule 1)', () => {
    const details = crashDetails(TEMPLATE, IOS, new Error('Login required: sign in to your account, accept cookies'));
    expect(details).toBe('Downloader 1.1.0-beta.1 (1001000) · iOS 26.1 · Error: … required: … to your …, accept …');
    expect(FORBIDDEN_COPY.test(details)).toBe(false);
  });

  it('stay on one line, with the name capped at 80 characters and the message at 400', () => {
    const details = crashDetails(TEMPLATE, IOS, { name: 'N'.repeat(200), message: `first\nsecond\t${'m'.repeat(1000)}` });
    expect(details).not.toMatch(/[\n\t]/);
    const [name, message] = details.split(' · ')[2].split(': ');
    expect(name).toHaveLength(80);
    expect(name.endsWith('…')).toBe(true);
    expect(message).toHaveLength(400);
    expect(message.startsWith('first second m')).toBe(true);
  });
});

describe('Known problems (7.7, 8.2)', () => {
  it("opens the repository's public issue list, never the new-issue page that asks a visitor to sign in", () => {
    const repository = appConfig({ config: {} } as Parameters<typeof appConfig>[0]).extra?.repository;
    expect(knownProblemsUrl(repository)).toBe('https://github.com/jyflix/twitter-media-downloader/issues');
    expect(knownProblemsUrl('https://github.com/jyflix/twitter-media-downloader/')).toBe(
      'https://github.com/jyflix/twitter-media-downloader/issues',
    );
  });

  it('is left out when the config has no usable repository', () => {
    for (const repository of [
      undefined,
      null,
      42,
      '',
      'github.com/jyflix/x',
      'http://github.com/jyflix/x',
      'https://github.com',
      'https://github.com/',
    ]) {
      expect(knownProblemsUrl(repository), String(repository)).toBeUndefined();
    }
  });
});

describe('the focus ring (12.7)', () => {
  it('shows for native focus, which only keyboards and switches move', () => {
    expect(keyboardFocus(undefined)).toBe(true);
    expect(keyboardFocus(42)).toBe(true);
  });

  it("shows on the web only for :focus-visible, so a tap doesn't draw it", () => {
    expect(keyboardFocus({ matches: (selector: string) => selector === ':focus-visible' })).toBe(true);
    expect(keyboardFocus({ matches: () => false })).toBe(false);
    expect(
      keyboardFocus({
        matches: () => {
          throw new Error('unsupported selector');
        },
      }),
    ).toBe(false);
  });
});

describe('tryRead', () => {
  it('reads a value, or nothing when reading throws', () => {
    expect(tryRead(() => 'value')).toBe('value');
    expect(
      tryRead(() => {
        throw new Error('no config');
      }),
    ).toBeUndefined();
  });
});
