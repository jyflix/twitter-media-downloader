/**
 * The logic of the crash screens (docs/DESIGN.md 7.7), apart from ./app-error.tsx so it can be unit-tested.
 *
 * These screens show when something in the app has failed, so nothing here comes from the theme, stores, copy or icons
 * (Biome enforces it): colors, type and sizes are copied in. A test keeps the colors and the type equal to the theme; the
 * button's sizes have to be changed here by hand when src/ui/metrics.ts changes. The one import is a plain pattern
 * without imports of its own.
 */
import { FORBIDDEN_COPY } from '@/copy/forbidden';

export type CrashScheme = 'light' | 'dark';

export type CrashPalette = {
  canvas: string;
  icon: string;
  title: string;
  body: string;
  /** The "Try again" button. */
  primary: string;
  primaryPressed: string;
  primaryLabel: string;
  primaryRipple: string;
  /** The two text buttons below it. */
  tertiary: string;
  tertiaryRipple: string;
  focusRing: string;
};

export const CRASH_PALETTES: Readonly<Record<CrashScheme, CrashPalette>> = {
  light: {
    canvas: '#F4F5F7',
    icon: '#4D525C',
    title: '#0B0C0F',
    body: '#4D525C',
    primary: '#0B0C0F',
    primaryPressed: '#2A2D34',
    primaryLabel: '#FFFFFF',
    primaryRipple: 'rgba(255,255,255,0.16)',
    tertiary: '#0B0C0F',
    tertiaryRipple: 'rgba(11,12,15,0.10)',
    focusRing: '#2255D6',
  },
  dark: {
    canvas: '#0A0B0D',
    icon: '#A8ADB6',
    title: '#F3F4F6',
    body: '#A8ADB6',
    primary: '#C8F031',
    primaryPressed: '#B2DB1E',
    primaryLabel: '#0B0C0F',
    primaryRipple: 'rgba(11,12,15,0.12)',
    tertiary: '#F3F4F6',
    tertiaryRipple: 'rgba(255,255,255,0.10)',
    focusRing: '#C8F031',
  },
};

export function crashScheme(colorScheme: string | null | undefined): CrashScheme {
  return colorScheme === 'dark' ? 'dark' : 'light';
}

export type CrashTypeRole = {
  fontSize: number;
  lineHeight: number;
  weight: 400 | 600 | 700;
  letterSpacing: number;
  ramp: 'title1' | 'body' | 'callout';
};

/** The roles `title1`, `body` and `callout` of src/theme/type.ts. */
export const CRASH_TYPE = {
  title: { fontSize: 28, lineHeight: 34, weight: 700, letterSpacing: -0.4, ramp: 'title1' },
  body: { fontSize: 16, lineHeight: 22, weight: 400, letterSpacing: 0, ramp: 'body' },
  label: { fontSize: 15, lineHeight: 20, weight: 600, letterSpacing: 0, ramp: 'callout' },
} as const satisfies Record<string, CrashTypeRole>;

/** Text grows with the system's text size up to this factor. */
export const CRASH_MAX_FONT_SCALE = 2;

/** Sizes in points. The buttons are the M buttons of src/ui/button.tsx. */
export const CRASH_METRICS = {
  icon: 40,
  iconStroke: 1.5,
  arrow: 16,
  arrowStroke: 2,
  arrowGap: 8,
  buttonHeight: 48,
  primaryMinWidth: 160,
  tertiaryMinWidth: 120,
  buttonPaddingX: 18,
  buttonPaddingY: 14,
  pill: 999,
  focusRing: 2,
  focusRingOffset: 2,
  pressedTextOpacity: 0.6,
  maxWidth: 320,
  padding: 24,
  iconGap: 20,
  titleGap: 8,
  bodyGap: 24,
  actionGap: 8,
} as const;

/** What a button says in place of its label after a press, because these screens have no toasts. */
export type CrashFeedback = 'copied' | 'linkFailed';

/** How long it says so. */
export const FEEDBACK_MS = 2000;

export type CrashFontWeight = '400' | '500' | '600' | '700' | '800';

/**
 * The weight to draw text at, by the rules of `fontFace()` in src/theme/type.ts. Only that file may name a font family,
 * so before Android 9 the button labels are regular here.
 */
export function crashWeight(weight: CrashTypeRole['weight'], os: string, boldText: boolean): CrashFontWeight {
  if (os === 'android') return weight === 600 ? '500' : `${weight}`;
  if (os === 'ios' && boldText) return weight === 400 ? '500' : weight === 600 ? '700' : '800';
  return `${weight}`;
}

/** Whether the app has to speak a confirmation. Android 13 (API 33) and later confirm every copy themselves. */
export function speaksFeedback(feedback: CrashFeedback, os: string, version: string | number | undefined): boolean {
  if (feedback === 'linkFailed' || os !== 'android') return true;
  return typeof version === 'number' && version < 33;
}

/** `{repository}/issues`, the public list. Never `/issues/new`, which asks for an account. */
export function knownProblemsUrl(repository: unknown): string | undefined {
  if (typeof repository !== 'string') return undefined;
  const base = repository.trim().replace(/\/+$/, '');
  return /^https:\/\/[^\s/]+\/\S+$/.test(base) ? `${base}/issues` : undefined;
}

/**
 * Whether focus came from a keyboard or switch control, so the focus ring shows. On the web a tap focuses too, and only
 * `:focus-visible` tells them apart.
 */
export function keyboardFocus(target: unknown): boolean {
  if (typeof target === 'object' && target !== null && 'matches' in target && typeof target.matches === 'function') {
    try {
      return Boolean(target.matches(':focus-visible'));
    } catch {
      return false;
    }
  }
  return true;
}

/** `read()`, or undefined when it throws: a crash screen must not fail itself. */
export function tryRead<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}

/** The build and the phone, for the copied details. */
export type CrashEnvironment = {
  /** `Platform.OS`. */
  os: string;
  /** `Platform.Version`: the iOS version, or the Android API level. */
  osVersion?: string | number;
  /** Android's `Platform.constants.Release` ("15"). */
  osRelease?: string;
  /** The whole version ("1.1.0-beta.1"), and `version` ("1.1.0") as a fallback. */
  releaseVersion?: unknown;
  version?: unknown;
  androidVersionCode?: unknown;
  iosBuildNumber?: unknown;
};

const UNKNOWN = '?';
const MAX_NAME = 80;
const MAX_MESSAGE = 400;

const URL_WITH_SCHEME = /\b[a-z][a-z\d+.-]*:\/\/[^\s"'<>)\]]+/gi;
const URL_WITHOUT_SCHEME = /\b(?:[a-z\d-]+\.)+[a-z]{2,}\/[^\s"'<>)\]]*/gi;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** An @handle, but not a scoped package ("@expo/vector-icons") or a path alias ("@/core"). */
const HANDLE = /(^|[^\w@])@\w{1,15}(?![\w/])/g;
/** Post ids and other long numbers. */
const LONG_NUMBER = /\b\d{6,}\b/g;
const HOME_FOLDER = /(\/(?:Users|home)\/)[^/\s]+/g;

/**
 * An error's name or message, made safe to paste in public: one line of at most `max` characters, without links, post
 * ids, email addresses, @handles, home folder names or forbidden words.
 */
export function scrubDetail(text: string, max: number): string {
  const clean = text
    .replace(/\s+/g, ' ')
    .replace(URL_WITH_SCHEME, '<link>')
    .replace(URL_WITHOUT_SCHEME, '<link>')
    .replace(EMAIL, '<email>')
    .replace(HANDLE, '$1@<name>')
    .replace(LONG_NUMBER, '<id>')
    .replace(HOME_FOLDER, '$1<name>')
    .replace(new RegExp(FORBIDDEN_COPY.source, 'gi'), '…')
    .trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function textOf(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

function osName(os: string): string {
  if (os === 'ios') return 'iOS';
  if (os === 'android') return 'Android';
  if (os === 'web') return 'Web';
  return os;
}

/**
 * "26.1" on iOS; "15 (API 35)" on Android, where `Platform.Version` is the API level; nothing on the web, where
 * React Native Web always reports "0.0.0".
 */
function osVersionOf({ os, osVersion, osRelease }: CrashEnvironment): string {
  if (os === 'web') return '';
  if (os === 'android') {
    const api = textOf(osVersion);
    const release = textOf(osRelease);
    if (api && release) return `${release} (API ${api})`;
    return api ? `API ${api}` : (release ?? '');
  }
  return textOf(osVersion) ?? '';
}

/** The thrown value's name and message. Anything can be thrown, so neither is assumed to exist. */
function errorParts(error: unknown): { name: string; message: string } {
  const record = typeof error === 'object' && error !== null ? (error as { name?: unknown; message?: unknown }) : undefined;
  const name = textOf(record?.name) ?? 'Error';
  let message = textOf(record?.message);
  if (message === undefined) {
    try {
      message = record ? '' : String(error);
    } catch {
      message = '';
    }
  }
  return { name, message };
}

/**
 * What "Copy error details" copies: `template` with its {placeholders} filled. A part that isn't known is left out with
 * its punctuation: the web has no build number and no OS version.
 */
export function crashDetails(template: string, environment: CrashEnvironment, error: unknown): string {
  const { name, message } = errorParts(error);
  const build = environment.os === 'android' ? environment.androidVersionCode : environment.iosBuildNumber;
  const values: Record<string, string> = {
    version: textOf(environment.releaseVersion) ?? textOf(environment.version) ?? UNKNOWN,
    build: textOf(build) ?? '',
    os: osName(environment.os),
    osVersion: osVersionOf(environment),
    errorName: scrubDetail(name, MAX_NAME) || 'Error',
    errorMessage: scrubDetail(message, MAX_MESSAGE),
  };
  return template
    .replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match)
    .replace(/ \(\)/g, '')
    .replace(/ {2,}/g, ' ')
    .replace(/: $/, '')
    .trim();
}
