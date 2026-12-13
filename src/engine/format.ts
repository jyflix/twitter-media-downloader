/**
 * Deterministic formatting for sizes, durations, speeds and counts. Kept locale-light on purpose:
 * these strings sit next to numbers in tight UI (chips, progress rows) and must not jump around.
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

/** Progress fraction (0–1) → "42%". */
export function formatPercent(fraction: number | undefined): string {
  if (fraction === undefined || !Number.isFinite(fraction)) return '';
  const clamped = Math.min(1, Math.max(0, fraction));
  return `${Math.floor(clamped * 100)}%`;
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
