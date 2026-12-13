/**
 * The 9.4 formatters error copy needs that src/engine/format.ts doesn't have yet, written to the 9.4 rules. 9.4 puts
 * every formatter in src/engine/format.ts: when it gains these, delete this file and import them from there.
 */

/** A rate-limit countdown, rounded up to whole seconds, as m:ss: 24_000 → "0:24", 165_000 → "2:45" (9.4). */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** A wait, rounded up: "{n} s" up to 90 s, "{n} min" over it. 24_000 → "24 s", 165_000 → "3 min" (9.4). */
export function formatWait(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return seconds <= 90 ? `${seconds} s` : `${Math.ceil(seconds / 60)} min`;
}

/** A whole number with comma thousands separators: 1204 → "1,204" (9.4). */
export function formatInteger(value: number): string {
  const whole = Math.round(value);
  const grouped = String(Math.abs(whole)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return whole < 0 ? `-${grouped}` : grouped;
}
