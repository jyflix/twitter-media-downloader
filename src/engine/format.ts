/**
 * The number and date formats of docs/DESIGN.md 9.4, and their spoken forms (`spoken*`, for accessibility labels and
 * values). Pure and deterministic, without Intl: the app is English-only in v1, Intl output differs between Hermes
 * builds and OS versions, and these strings sit next to numbers in tight UI (chips, progress rows) where they must not
 * jump around. Dates are read in the device's time zone. Bad input (undefined, NaN, a negative size, an invalid
 * date) gives '' rather than a wrong number.
 */

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/** 24_117_248 → "24 MB"; 1_500_000 → "1.5 MB"; 900 → "900 B". Decimal (1000-based), like iOS/Android. */
export function formatBytes(bytes: number | undefined, options: { approximate?: boolean } = {}): string {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return '';
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1000;
    unit++;
  }
  let text: string;
  if (unit === 0) text = String(Math.round(value));
  else if (value >= 100) text = String(Math.round(value));
  else if (value >= 10) text = String(Math.round(value));
  else text = (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, '');
  // Rounding can carry over (999.6 KB → "1000 KB"); promote to the next unit.
  if (unit < UNITS.length - 1 && Number(text) >= 1000) {
    text = '1';
    unit++;
  }
  return `${options.approximate ? '~' : ''}${text} ${UNITS[unit]}`;
}

/** 114322 → "1:54"; 3723000 → "1:02:03"; 5000 → "0:05". */
export function formatDuration(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return '';
  const total = Math.round(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const ss = String(seconds).padStart(2, '0');
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${ss}`;
  return `${minutes}:${ss}`;
}

/** Bytes per second → "2.4 MB/s". */
export function formatSpeed(bytesPerSecond: number | undefined): string {
  if (bytesPerSecond === undefined || !Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '';
  return `${formatBytes(bytesPerSecond)}/s`;
}

/** Seconds remaining → "8 s left", "2 min left", "1 h 5 min left". */
export function formatEta(seconds: number | undefined): string {
  if (seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '';
  const s = Math.ceil(seconds);
  if (s < 60) return `${Math.max(1, s)} s left`;
  const minutes = Math.ceil(s / 60);
  if (minutes < 60) return `${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min left` : `${hours} h left`;
}

/** 33703 → "33.7K"; 1_250_000 → "1.3M"; 999 → "999". */
export function formatCount(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value < 0) return '';
  if (value < 1000) return String(Math.floor(value));
  const scales: readonly (readonly [string, number])[] = [
    ['K', 1e3],
    ['M', 1e6],
    ['B', 1e9],
  ];
  for (let i = 0; i < scales.length; i++) {
    const [suffix, scale] = scales[i] as readonly [string, number];
    const n = value / scale;
    const rounded = n >= 100 ? Math.round(n) : Math.round(n * 10) / 10;
    // 999_960 would round to "1000K"; let it fall through to "1M".
    if (rounded < 1000 || i === scales.length - 1) return `${String(rounded).replace(/\.0$/, '')}${suffix}`;
  }
  return String(value);
}

/**
 * A progress fraction (0–1) as a whole percent, rounded down and clamped to 0–100 (9.4). The product gets a billionth
 * first, because floating point puts 0.29 * 100 at 28.999999999999996, which must still read 29.
 */
export function percentFloor(fraction: number): number {
  return Math.floor(Math.min(1, Math.max(0, fraction)) * 100 + 1e-9);
}

/** Progress fraction (0–1) → "42%". */
export function formatPercent(fraction: number | undefined): string {
  if (fraction === undefined || !Number.isFinite(fraction)) return '';
  return `${percentFloor(fraction)}%`;
}

/** A countdown, rounded up to whole seconds, as m:ss: 24_000 → "0:24"; 165_000 → "2:45"; 600_000 → "10:00" (9.4). */
export function formatCountdown(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) return '';
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * A wait, rounded up: "{n} s" up to 90 s, "{n} min" over it. 24_000 → "24 s"; 165_000 → "3 min" (9.4). `minutes` keeps
 * whole minutes to the end ("2 min", then "1 min"), for a caption that changes once a minute (8.2, waits over 90 s).
 */
export function formatWait(ms: number | undefined, options: { minutes?: boolean } = {}): string {
  if (ms === undefined || !Number.isFinite(ms)) return '';
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return seconds <= 90 && !options.minutes ? `${seconds} s` : `${Math.ceil(seconds / 60)} min`;
}

/** A whole number with comma thousands separators: 33_700 → "33,700"; 1204 → "1,204" (9.4). */
export function formatInteger(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '';
  const whole = Math.round(value);
  const grouped = String(Math.abs(whole)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return whole < 0 ? `-${grouped}` : grouped;
}

/** The form of a `{ one, other }` pair for `count`: `one` for exactly 1, else `other`. English only, no Intl.PluralRules (9.4). */
export function plural<T>(count: number, forms: { readonly one: T; readonly other: T }): T {
  return count === 1 ? forms.one : forms.other;
}

// --- Sizes at a fixed precision: the progress pair and one exact size (9.4) ---------------------

/** The size units in words, singular. */
const SIZE_WORDS = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'];

const isAmount = (value: number | undefined): value is number => value !== undefined && Number.isFinite(value) && value >= 0;

/** "1 megabyte", "24 megabytes", "0 bytes": the noun agrees with the number as written. */
function amount(number: string, singular: string): string {
  return `${number} ${number === '1' ? singular : `${singular}s`}`;
}

/** Spoken forms drop a trailing ".0": "24.0" → "24" (9.4). */
const dropZero = (number: string) => number.replace(/\.0$/, '');

const unitScale = (unit: number) => 1000 ** unit;

/**
 * `bytes` in `unit` as the pair writes it, in tenths: to the nearest tenth under 100, to the nearest whole number from
 * 100, and always whole in bytes. 24_010_000 in MB is 240 ("24.0"); 118_000_000 is 1180 ("118").
 */
function nearestTenths(bytes: number, unit: number): number {
  const tenths = Math.round((bytes * 10) / unitScale(unit));
  return unit === 0 || tenths >= 1000 ? Math.round(bytes / unitScale(unit)) * 10 : tenths;
}

/** The same, rounded down: the done side of a pair. */
function flooredTenths(bytes: number, unit: number): number {
  const tenths = Math.floor((bytes * 10) / unitScale(unit));
  return unit === 0 || tenths >= 1000 ? Math.floor(bytes / unitScale(unit)) * 10 : tenths;
}

/** Tenths as text: one decimal under 100 with a trailing ".0" kept, whole from 100 and in bytes. */
function writeTenths(tenths: number, unit: number): string {
  return unit === 0 || tenths >= 1000 ? String(tenths / 10) : (tenths / 10).toFixed(1);
}

/** The first unit in which `bytes` stays under 1000 once rounded, so rounding carries: 999_960 → "1.0 MB". */
function unitFor(bytes: number): number {
  let unit = 0;
  while (unit < UNITS.length - 1 && nearestTenths(bytes, unit) >= 10_000) unit++;
  return unit;
}

type BytePair = { done: string; total: string; unit: number };

function bytePair(done: number | undefined, total: number | undefined, approximate: boolean): BytePair | undefined {
  if (!isAmount(done) || !isAmount(total)) return undefined;
  const unit = unitFor(total);
  const totalTenths = nearestTenths(total, unit);
  let doneTenths = flooredTenths(done, unit);
  // A known total reads complete at the last byte and never before it, even where the total itself rounds down
  // (24_010_000 is "24.0", so 24_005_000 done reads "23.9"). An estimate gives no last byte to wait for.
  if (!approximate) {
    if (done >= total) doneTenths = totalTenths;
    else if (doneTenths >= totalTenths) doneTenths = Math.max(0, totalTenths - (unit === 0 || totalTenths > 1000 ? 10 : 1));
  }
  return { done: writeTenths(doneTenths, unit), total: writeTenths(totalTenths, unit), unit };
}

/**
 * A transfer's progress (9.4): (14_930_000, 24_010_000) → "14.9 of 24.0 MB"; (54_200_000, 118_000_000) → "54.2 of
 * 118 MB"; (412_000, 900_000) → "412 of 900 KB". The unit comes from `total`; each number has one decimal under 100
 * (a trailing ".0" kept) and none from 100. `done` rounds down and `total` to nearest. `approximate` marks an
 * estimated total: "14.9 of ~23.9 MB".
 */
export function formatBytePair(done: number | undefined, total: number | undefined, options: { approximate?: boolean } = {}): string {
  const pair = bytePair(done, total, options.approximate === true);
  if (!pair) return '';
  return `${pair.done} of ${options.approximate ? '~' : ''}${pair.total} ${UNITS[pair.unit]}`;
}

/** "14.9 of 24.0 MB" spoken: "14.9 of 24 megabytes"; an estimate: "14.9 of about 23.9 megabytes" (9.4). */
export function spokenBytePair(done: number | undefined, total: number | undefined, options: { approximate?: boolean } = {}): string {
  const pair = bytePair(done, total, options.approximate === true);
  if (!pair) return '';
  return `${dropZero(pair.done)} of ${options.approximate ? 'about ' : ''}${amount(dropZero(pair.total), SIZE_WORDS[pair.unit])}`;
}

function preciseSize(bytes: number | undefined): { number: string; unit: number } | undefined {
  if (!isAmount(bytes)) return undefined;
  const unit = unitFor(bytes);
  return { number: writeTenths(nearestTenths(bytes, unit), unit), unit };
}

/**
 * One size with the pair's rule, rounded to nearest (9.4): "24.0 MB", "4.3 MB", "118 MB", "3.4 GB". For "24.0 MB
 * downloaded", the Charge's right label while there is no total, and Details "Size".
 */
export function formatBytesPrecise(bytes: number | undefined): string {
  const size = preciseSize(bytes);
  return size ? `${size.number} ${UNITS[size.unit]}` : '';
}

/** "24.0 MB" spoken: "24 megabytes"; "1.0 MB": "1 megabyte". */
export function spokenBytesPrecise(bytes: number | undefined): string {
  const size = preciseSize(bytes);
  return size ? amount(dropZero(size.number), SIZE_WORDS[size.unit]) : '';
}

// --- Spoken forms of the sizes, speeds and times above (9.4) ------------------------------------
// They read the shown text, so what is heard is always what is on screen.

/** "~24 MB" → "about 24 megabytes". */
function speakSize(shown: string): string {
  const match = /^(~?)(\S+) (\S+)$/.exec(shown);
  if (!match) return '';
  const [, estimate, number, unit] = match;
  return `${estimate ? 'about ' : ''}${amount(number, SIZE_WORDS[UNITS.indexOf(unit)])}`;
}

/** formatBytes spoken: "24 megabytes", "about 118 megabytes", "900 bytes", "3.4 gigabytes"; exactly 1: "1 megabyte". */
export function spokenBytes(bytes: number | undefined, options: { approximate?: boolean } = {}): string {
  return speakSize(formatBytes(bytes, options));
}

/** formatSpeed spoken: "2.1 MB/s" → "2.1 megabytes per second". Empty at 0, like the shown form. */
export function spokenSpeed(bytesPerSecond: number | undefined): string {
  const shown = formatSpeed(bytesPerSecond);
  return shown ? `${speakSize(shown.replace(/\/s$/, ''))} per second` : '';
}

const TIME_WORDS: Readonly<Record<string, string>> = { h: 'hour', min: 'minute', s: 'second' };

/** "1 h 5 min left" → "1 hour 5 minutes left"; "24 s" → "24 seconds". */
function speakTimes(shown: string): string {
  return shown.replace(/(\d+) (h|min|s)\b/g, (_match, count: string, unit: string) => amount(count, TIME_WORDS[unit]));
}

/** formatEta spoken: "5 s left" → "5 seconds left"; "1 h 5 min left" → "1 hour 5 minutes left". */
export function spokenEta(seconds: number | undefined): string {
  return speakTimes(formatEta(seconds));
}

/** formatWait spoken: "24 s" → "24 seconds"; "3 min" → "3 minutes". */
export function spokenWait(ms: number | undefined, options: { minutes?: boolean } = {}): string {
  return speakTimes(formatWait(ms, options));
}

/** "1:02:03" → "1 hour 2 minutes 3 seconds"; "0:24" → "24 seconds". Zero parts are left out, unless all are zero. */
function speakClock(shown: string): string {
  if (!shown) return '';
  const parts = shown.split(':').map(Number);
  const [hours, minutes, seconds] = parts.length === 3 ? parts : [0, ...parts];
  const words = [
    hours > 0 ? amount(String(hours), 'hour') : '',
    minutes > 0 ? amount(String(minutes), 'minute') : '',
    seconds > 0 ? amount(String(seconds), 'second') : '',
  ].filter(Boolean);
  return words.length > 0 ? words.join(' ') : amount('0', 'second');
}

/** formatDuration spoken: "1:27" → "1 minute 27 seconds"; "1:02:03" → "1 hour 2 minutes 3 seconds". */
export function spokenDuration(ms: number | undefined): string {
  return speakClock(formatDuration(ms));
}

/** formatCountdown spoken: "0:24" → "24 seconds"; "2:45" → "2 minutes 45 seconds". */
export function spokenCountdown(ms: number | undefined): string {
  return speakClock(formatCountdown(ms));
}

/** formatPercent spoken: "62%" → "62 percent". */
export function spokenPercent(fraction: number | undefined): string {
  const shown = formatPercent(fraction);
  return shown ? `${shown.replace(/%$/, '')} percent` : '';
}

/** formatCount spoken, from the exact count: "33.7K" is read "33,700" (or "33,703"). */
export function spokenCount(value: number | undefined): string {
  return isAmount(value) ? formatInteger(Math.floor(value)) : '';
}

/** "@nasa" spoken: "at nasa". Takes the handle with or without its "@". */
export function spokenHandle(handle: string | undefined): string {
  const name = handle?.trim().replace(/^@/, '') ?? '';
  return name ? `at ${name}` : '';
}

// --- Bitrates (9.4) -----------------------------------------------------------------------------

function bitrate(bitsPerSecond: number | undefined): { number: string; mega: boolean } | undefined {
  if (!isAmount(bitsPerSecond) || bitsPerSecond === 0) return undefined;
  // Mbps keeps one decimal, which String() writes without a trailing ".0". kbps rounds down, so never "1000 kbps".
  if (bitsPerSecond >= 1_000_000) return { number: String(Math.round(bitsPerSecond / 100_000) / 10), mega: true };
  return { number: String(Math.floor(bitsPerSecond / 1000)), mega: false };
}

/**
 * A video variant's bitrate (9.4): 2_200_000 → "2.2 Mbps"; 550_000 → "550 kbps". Empty at 0, which GIF variants
 * carry.
 */
export function formatBitrate(bitsPerSecond: number | undefined): string {
  const rate = bitrate(bitsPerSecond);
  return rate ? `${rate.number} ${rate.mega ? 'Mbps' : 'kbps'}` : '';
}

/** "2.2 Mbps" spoken: "2.2 megabits per second"; "550 kbps": "550 kilobits per second". */
export function spokenBitrate(bitsPerSecond: number | undefined): string {
  const rate = bitrate(bitsPerSecond);
  return rate ? `${amount(rate.number, rate.mega ? 'megabit' : 'kilobit')} per second` : '';
}

// --- Dates (9.4) --------------------------------------------------------------------------------

/** A moment: a Date, epoch milliseconds (the stores' `savedAt`) or an ISO 8601 string (a post's `createdAt`). */
export type DateInput = Date | number | string;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/**
 * The Library's section words. They are also `library.section.*` in src/copy/strings.ts (10.4), and a test keeps the
 * two equal: the engine imports nothing from the app.
 */
const SECTION = { today: 'Today', yesterday: 'Yesterday', thisWeek: 'Earlier this week' } as const;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** Up to this far in the future still reads "now": the phone's clock and X's can disagree a little. */
const CLOCK_SKEW_MS = 5 * MINUTE_MS;

function toDate(value: DateInput | undefined): Date | undefined {
  let time = Number.NaN;
  if (value instanceof Date) time = value.getTime();
  else if (typeof value === 'number') time = value;
  else if (typeof value === 'string') time = Date.parse(value);
  const date = new Date(time);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** "Mar 3", or "Mar 3, 2024" outside `now`'s year (local time); `months` picks short or full month names. */
function dayOfYear(date: Date, now: Date, months: readonly string[]): string {
  const day = `${months[date.getMonth()]} ${date.getDate()}`;
  return date.getFullYear() === now.getFullYear() ? day : `${day}, ${date.getFullYear()}`;
}

/** "Dec 13, 2026", always with the year. */
function fullDay(date: Date, months: readonly string[]): string {
  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/** "14:02" on a 24-hour clock, "2:02 PM" on a 12-hour one. */
function clock(date: Date, uses24h: boolean | null | undefined): string {
  const minutes = String(date.getMinutes()).padStart(2, '0');
  if (uses24h !== false) return `${String(date.getHours()).padStart(2, '0')}:${minutes}`;
  return `${date.getHours() % 12 || 12}:${minutes} ${date.getHours() < 12 ? 'AM' : 'PM'}`;
}

/** How long before `now` `date` was, in 9.4's steps, both rounded down. More than a day, or too far ahead: a date. */
type Ago = { kind: 'now' } | { kind: 'minutes' | 'hours'; count: number } | { kind: 'date' };

function ago(date: Date, now: Date): Ago {
  const ms = now.getTime() - date.getTime();
  if (ms < -CLOCK_SKEW_MS || ms >= DAY_MS) return { kind: 'date' };
  if (ms < MINUTE_MS) return { kind: 'now' };
  if (ms < HOUR_MS) return { kind: 'minutes', count: Math.floor(ms / MINUTE_MS) };
  return { kind: 'hours', count: Math.floor(ms / HOUR_MS) };
}

/**
 * How long ago (9.4): "now" under 1 min (and up to 5 min ahead, for clock skew), "5m" under an hour, "2h" under a
 * day, then "Mar 3" in `now`'s year and "Mar 3, 2024" before it. For the PostCard header, Library rows and the Player.
 */
export function formatRelativeTime(date: DateInput | undefined, now: DateInput | undefined): string {
  const then = toDate(date);
  const current = toDate(now);
  if (!then || !current) return '';
  const since = ago(then, current);
  if (since.kind === 'now') return 'now';
  if (since.kind === 'minutes') return `${since.count}m`;
  if (since.kind === 'hours') return `${since.count}h`;
  return dayOfYear(then, current, MONTHS);
}

/** formatRelativeTime spoken: "just now", "5 minutes ago", "2 hours ago", "March 3", "March 3, 2024". */
export function spokenRelativeTime(date: DateInput | undefined, now: DateInput | undefined): string {
  const then = toDate(date);
  const current = toDate(now);
  if (!then || !current) return '';
  const since = ago(then, current);
  if (since.kind === 'now') return 'just now';
  if (since.kind === 'minutes') return `${amount(String(since.count), 'minute')} ago`;
  if (since.kind === 'hours') return `${amount(String(since.count), 'hour')} ago`;
  return dayOfYear(then, current, MONTH_NAMES);
}

/** "Mar 3" in `now`'s year, "Mar 3, 2024" otherwise (9.4): the stats row's date. */
export function formatShortDate(date: DateInput | undefined, now: DateInput | undefined): string {
  const then = toDate(date);
  const current = toDate(now);
  return then && current ? dayOfYear(then, current, MONTHS) : '';
}

/** formatShortDate spoken: "March 3", "March 3, 2024". */
export function spokenShortDate(date: DateInput | undefined, now: DateInput | undefined): string {
  const then = toDate(date);
  const current = toDate(now);
  return then && current ? dayOfYear(then, current, MONTH_NAMES) : '';
}

/** A date, always with the year: "Dec 13, 2026" (9.4, What's new). */
export function formatDate(date: DateInput | undefined): string {
  const then = toDate(date);
  return then ? fullDay(then, MONTHS) : '';
}

/** formatDate spoken: "December 13, 2026". */
export function spokenDate(date: DateInput | undefined): string {
  const then = toDate(date);
  return then ? fullDay(then, MONTH_NAMES) : '';
}

/**
 * Details' "Posted" and "Saved" (9.4): "Dec 11, 2026, 14:02" on a 24-hour clock, "Dec 11, 2026, 2:02 PM" on a 12-hour
 * one. Pass `useCalendars()[0].uses24hourClock` (expo-localization); `null` means 24-hour.
 */
export function formatDateTime(date: DateInput | undefined, uses24h: boolean | null | undefined): string {
  const then = toDate(date);
  return then ? `${fullDay(then, MONTHS)}, ${clock(then, uses24h)}` : '';
}

/** formatDateTime spoken: "December 11, 2026, 14:02", "December 11, 2026, 2:02 PM". */
export function spokenDateTime(date: DateInput | undefined, uses24h: boolean | null | undefined): string {
  const then = toDate(date);
  return then ? `${fullDay(then, MONTH_NAMES)}, ${clock(then, uses24h)}` : '';
}

/** The local calendar day as a day count: differences are whole days, whatever daylight saving does to the hours. */
const dayNumber = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;

/** expo-localization's `Weekday`: 1 = Sunday … 7 = Saturday. */
const MONDAY = 2;
const isWeekday = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 7;

/**
 * The Library's section header for an item saved at `date` (9.4): "Today", "Yesterday", then "Earlier this week" back
 * to the first day of the current week, then the month and year ("December 2026"). Pass
 * `useCalendars()[0].firstWeekday` (1 = Sunday); `null` means Monday. Calendar days in local time. A day after today
 * (the clock was set back) gets its month and year.
 */
export function formatSectionTitle(date: DateInput | undefined, now: DateInput | undefined, firstWeekday?: number | null): string {
  const then = toDate(date);
  const current = toDate(now);
  if (!then || !current) return '';
  const days = dayNumber(current) - dayNumber(then);
  if (days === 0) return SECTION.today;
  if (days === 1) return SECTION.yesterday;
  // getDay() counts from 0 = Sunday; firstWeekday from 1 = Sunday.
  const weekStart = (isWeekday(firstWeekday) ? firstWeekday : MONDAY) - 1;
  const daysIntoWeek = (current.getDay() - weekStart + 7) % 7;
  if (days >= 2 && days <= daysIntoWeek) return SECTION.thisWeek;
  return `${MONTH_NAMES[then.getMonth()]} ${then.getFullYear()}`;
}

/**
 * When a transfer finished (9.4): "Saved just now" under 1 min, "Saved 2 min ago" under an hour, "Saved 3 h ago"
 * under a day, then "Saved Dec 11" ("Saved Dec 11, 2025" outside `now`'s year). For Transfers' "Done" rows.
 */
export function formatSavedAgo(date: DateInput | undefined, now: DateInput | undefined): string {
  const then = toDate(date);
  const current = toDate(now);
  if (!then || !current) return '';
  const since = ago(then, current);
  if (since.kind === 'now') return 'Saved just now';
  if (since.kind === 'minutes') return `Saved ${since.count} min ago`;
  if (since.kind === 'hours') return `Saved ${since.count} h ago`;
  return `Saved ${dayOfYear(then, current, MONTHS)}`;
}

/** formatSavedAgo spoken: "Saved just now", "Saved 2 minutes ago", "Saved 3 hours ago", "Saved December 11". */
export function spokenSavedAgo(date: DateInput | undefined, now: DateInput | undefined): string {
  const then = toDate(date);
  const current = toDate(now);
  if (!then || !current) return '';
  const since = ago(then, current);
  if (since.kind === 'now') return 'Saved just now';
  if (since.kind === 'minutes') return `Saved ${amount(String(since.count), 'minute')} ago`;
  if (since.kind === 'hours') return `Saved ${amount(String(since.count), 'hour')} ago`;
  return `Saved ${dayOfYear(then, current, MONTH_NAMES)}`;
}
