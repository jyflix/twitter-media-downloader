/**
 * The crash screens' logic (docs/DESIGN.md 7.7), kept apart from src/components/app-error.tsx so it can be
 * unit-tested: the inlined colors and type, the copied error details, the Known problems link and the touch target.
 *
 * The crash screens render when something in the app has failed, so this module imports nothing from the app's
 * theme, stores, copy or icons. Its one import is the no-sign-in pattern, a plain RegExp with no imports of its own,
 * which keeps the copied details within hard rule 1 (8.3, 10.3).
 */
import { FORBIDDEN_COPY } from '@/copy/forbidden';

export type CrashScheme = 'light' | 'dark';

export type CrashPalette = {
  canvas: string;
  icon: string;
  title: string;
  body: string;
  /** Try again: `accent.fill`, `accent.pressed`, `accent.on`, and the Android ripple on that fill. */
  primary: string;
  primaryPressed: string;
  primaryLabel: string;
  primaryRipple: string;
  /** Copy error details and Known problems: `text.primary`, and the Android ripple on the canvas. */
  tertiary: string;
  tertiaryRipple: string;
  focusRing: string;
};

/** 7.7's table, with the pressed fills, ripples and focus ring of 3.1, 6.4 and 12.7. A test keeps them equal to src/theme. */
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

/** The scheme for React Native's `useColorScheme()`: dark only when it says so. */
export function crashScheme(colorScheme: string | null | undefined): CrashScheme {
  return colorScheme === 'dark' ? 'dark' : 'light';
}

export type CrashTypeRole = { fontSize: number; lineHeight: number; weight: 400 | 600 | 700; letterSpacing: number; ramp: 'title1' | 'body' | 'callout' };

/** The 3.2 roles 7.7 names: the title in `title1`, the body in `body`, button labels in `callout` 600 (6.4, M). */
export const CRASH_TYPE = {
  title: { fontSize: 28, lineHeight: 34, weight: 700, letterSpacing: -0.4, ramp: 'title1' },
  body: { fontSize: 16, lineHeight: 22, weight: 400, letterSpacing: 0, ramp: 'body' },
  label: { fontSize: 15, lineHeight: 20, weight: 600, letterSpacing: 0, ramp: 'callout' },
} as const satisfies Record<string, CrashTypeRole>;

/** Every crash screen text is capped at twice the base size (12.3). */
export const CRASH_MAX_FONT_SCALE = 2;

/** Sizes from 7.7 and 6.4: the 40 pt icon at stroke 1.5, the M primary at least 160 wide, the 16 pt trailing arrow. */
export const CRASH_METRICS = {
  icon: 40,
  iconStroke: 1.5,
  arrow: 16,
  arrowStroke: 2,
  primaryHeight: 48,
  primaryMinWidth: 160,
  buttonPaddingX: 18,
  /** Half of what a label adds to its line height in an M button: max(48, line height × scale + 28) (3.2). */
  buttonPaddingY: 14,
  /** 2 pt, 2 pt off the shape (12.7). */
  focusRing: 2,
  pressedTextOpacity: 0.6,
  /** Text never runs wider than this, so the body breaks into short lines on tablets too. */
  maxWidth: 345,
} as const;

/** How long Copy error details reads "Copied" (7.7). */
export const COPIED_MS = 2000;

export type CrashSide = 'ios' | 'android';

/** The design side: the platform, or on the web the phone the browser says it is (11.14). */
export function crashSide(os: string, userAgent: string | undefined): CrashSide {
  if (os === 'ios' || os === 'android') return os;
  return /iPhone|iPad/.test(userAgent ?? '') ? 'ios' : 'android';
}

/** The smallest touch target (3.8): 44 pt on iOS, 48 dp on Android. The tertiary buttons are at least this tall. */
export function minTarget(side: CrashSide): number {
  return side === 'ios' ? 44 : 48;
}

export type CrashFontWeight = '400' | '500' | '600' | '700' | '800';

/**
 * The weight to draw a role at (11.11): iOS raises each weight a step with Bold Text on; Roboto has no 600, so
 * Android uses 500. No font family is named: below API 28 a 600 label therefore draws regular, which the type scale
 * avoids with `sans-serif-medium`, a family only src/ui/text.tsx may set (14.7).
 */
export function crashWeight(weight: CrashTypeRole['weight'], os: string, boldText: boolean): CrashFontWeight {
  if (os === 'android') return weight === 600 ? '500' : `${weight}`;
  if (os === 'ios' && boldText) return weight === 400 ? '500' : weight === 600 ? '700' : '800';
  return `${weight}`;
}

/**
 * Whether "Copied" is also spoken. Android 13 (API 33) and later confirm every copy themselves (11.4), so there the
 * label changes silently; elsewhere the screen reader hears it.
 */
export function speaksCopied(os: string, version: string | number | undefined): boolean {
  if (os !== 'android') return true;
  return typeof version === 'number' && version < 33;
}

/** `{repository}/issues`, the public list anyone can read without signing up for anything (8.2); never `/issues/new`. */
export function knownProblemsUrl(repository: unknown): string | undefined {
  if (typeof repository !== 'string') return undefined;
  const base = repository.trim().replace(/\/+$/, '');
  return /^https:\/\/[^\s/]+\/\S+$/.test(base) ? `${base}/issues` : undefined;
}

/** What the copied details say about the build and the phone, read by app-error.tsx from expo-constants and Platform. */
export type CrashEnvironment = {
  /** `Platform.OS`. */
  os: string;
  /** `Platform.Version`: the iOS version, or the Android API level. */
  osVersion?: string | number;
  /** Android's `Platform.constants.Release` ("15"). */
  osRelease?: string;
  /** `extra.releaseVersion`, the whole version ("1.1.0-beta.1"), and `version` (x.y.z) as a fallback (2.6). */
  releaseVersion?: unknown;
  version?: unknown;
  /** `android.versionCode` on Android, `ios.buildNumber` elsewhere (2.6). */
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
 * An error's name or message made safe to copy (7.7): one line, without links, post ids, email addresses, @handles,
 * home folder names or sign-in language, and at most `max` characters.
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

/** "26.1" on iOS; "15 (API 35)" on Android, where `Platform.Version` is the API level; nothing on the web. */
function osVersionOf({ os, osVersion, osRelease }: CrashEnvironment): string {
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
 * The text Copy error details copies (7.7, `crash.details`): "X Video {version} ({build}) · {os} {osVersion} ·
 * {errorName}: {errorMessage}", with the error scrubbed by scrubDetail(). `template` is the screen's inline copy.
 */
export function crashDetails(template: string, environment: CrashEnvironment, error: unknown): string {
  const { name, message } = errorParts(error);
  const build = environment.os === 'android' ? environment.androidVersionCode : environment.iosBuildNumber;
  const values: Record<string, string> = {
    version: textOf(environment.releaseVersion) ?? textOf(environment.version) ?? UNKNOWN,
    build: textOf(build) ?? UNKNOWN,
    os: osName(environment.os),
    osVersion: osVersionOf(environment),
    errorName: scrubDetail(name, MAX_NAME) || 'Error',
    errorMessage: scrubDetail(message, MAX_MESSAGE),
  };
  return template
    .replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match)
    .replace(/ {2,}/g, ' ')
    .replace(/: $/, '')
    .trim();
}
