/**
 * Reading JSON nobody vouches for: every source can add, drop or retype a field at any time, so a value counts only
 * when it has the expected type, and is `undefined` otherwise.
 */

export type Json = Record<string, unknown>;

export function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `value` when it's an object, else an empty one, so nested reads need no checks. */
export function objectOf(value: unknown): Json {
  return isObject(value) ? value : {};
}

/** The objects in a list; anything else in it is left out, and a value that isn't a list is an empty one. */
export function objectsIn(value: unknown): Json[] {
  return Array.isArray(value) ? value.filter(isObject) : [];
}

/** A string with something in it. */
export function textOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function numberOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
