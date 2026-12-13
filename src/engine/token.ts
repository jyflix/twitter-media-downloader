/**
 * Token for X's embed endpoint.
 *
 * X's embed script (and Vercel's react-tweet) compute it as
 *   ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '')
 *
 * `Number.prototype.toString(radix)` for non-integers is implementation-defined, and React Native's
 * Hermes engine does not produce the same digits as V8 (which browsers and X use). So we port V8's
 * `DoubleToRadixCString` exactly and never rely on the engine's own `toString(36)`.
 */

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';

const scratch = new DataView(new ArrayBuffer(8));

/** The next representable double above a finite, non-negative `value`. */
function nextUp(value: number): number {
  scratch.setFloat64(0, value);
  const hi = scratch.getUint32(0);
  const lo = scratch.getUint32(4);
  if (lo === 0xffffffff) {
    scratch.setUint32(0, hi + 1);
    scratch.setUint32(4, 0);
  } else {
    scratch.setUint32(4, lo + 1);
  }
  return scratch.getFloat64(0);
}

/** V8's `Double::Exponent()`: unbiased exponent of the 53-bit integer significand. */
function exponentOf(value: number): number {
  scratch.setFloat64(0, value);
  const biased = (scratch.getUint32(0) >>> 20) & 0x7ff;
  return biased - 1075;
}

/** Port of V8's DoubleToRadixCString (src/numbers/conversions.cc). */
export function doubleToRadixString(input: number, radix: number): string {
  if (!Number.isInteger(radix) || radix < 2 || radix > 36) throw new RangeError('radix must be between 2 and 36');
  if (Number.isNaN(input)) return 'NaN';
  if (input === Number.POSITIVE_INFINITY) return 'Infinity';
  if (input === Number.NEGATIVE_INFINITY) return '-Infinity';
  if (input === 0) return '0';
  // Radix 10 is fully specified by ECMAScript (shortest round-trip), so every engine agrees.
  if (radix === 10) return String(input);

  const negative = input < 0;
  const value = negative ? -input : input;

  let integer = Math.floor(value);
  let fraction = value - integer;
  // Only produce fractional digits up to the precision of the input.
  let delta = 0.5 * (nextUp(value) - value);
  delta = Math.max(nextUp(0), delta);

  const fractionDigits: number[] = [];
  if (fraction >= delta) {
    do {
      fraction *= radix;
      delta *= radix;
      const digit = Math.floor(fraction);
      fractionDigits.push(digit);
      fraction -= digit;
      // Round half to even.
      if (fraction > 0.5 || (fraction === 0.5 && (digit & 1) === 1)) {
        if (fraction + delta > 1) {
          // Propagate the carry backwards through the digits already written.
          while (true) {
            const last = fractionDigits.length - 1;
            if (last < 0) {
              integer += 1;
              break;
            }
            const previous = fractionDigits[last] as number;
            if (previous + 1 < radix) {
              fractionDigits[last] = previous + 1;
              break;
            }
            fractionDigits.pop();
          }
          break;
        }
      }
    } while (fraction >= delta);
  }

  // Integer digits. Digits beyond double precision are written as zeros, like V8.
  let integerDigits = '';
  while (exponentOf(integer / radix) > 0) {
    integer /= radix;
    integerDigits = `0${integerDigits}`;
  }
  do {
    // After the scaling loop above `integer` may carry a fraction; V8 truncates the digit
    // (static_cast<int>) but subtracts the exact remainder.
    const remainder = integer % radix;
    integerDigits = DIGITS[Math.trunc(remainder)] + integerDigits;
    integer = (integer - remainder) / radix;
  } while (integer > 0);

  let result = integerDigits;
  if (fractionDigits.length > 0) {
    result += `.${fractionDigits.map((digit) => DIGITS[digit]).join('')}`;
  }
  return negative ? `-${result}` : result;
}

/** Token expected by cdn.syndication.twimg.com/tweet-result for a post id. */
export function embedToken(postId: string): string {
  const value = (Number(postId) / 1e15) * Math.PI;
  return doubleToRadixString(value, 36).replace(/(0+|\.)/g, '');
}
