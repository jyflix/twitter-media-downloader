/**
 * The words the app never shows (docs/DESIGN.md 8.3): it works without signing in, so no text may ask for or hint at an
 * account. The copy tests, the filter for messages from X (src/features/errors/from-x.ts), the crash screens and the
 * end-to-end tests all use this one pattern. No imports here: Playwright loads this file on its own.
 */
export const FORBIDDEN_COPY = new RegExp(
  [
    String.raw`\bsign(?:s|ed|ing)?[\s-]*(?:in|into|on|up|out)\b`,
    String.raw`\blog(?:s|ged|ging)?[\s-]*(?:in|into|on|out)\b`,
    String.raw`\b(?:login|logon|logout|signin|signup)s?\b`,
    String.raw`\baccounts?\b`,
    String.raw`\bfollow(?:s|ed|er|ers|ing)?\b`,
    String.raw`\b(?:request(?:s|ed|ing)?|ask(?:s|ed|ing)?\s+for)\s+access\b`,
    String.raw`\baccess\s+requests?\b`,
    String.raw`\b(?:verify|verifies|verified|verifying|confirm\w*|prove)\s+(?:your\s+|their\s+)?age\b`,
    String.raw`\bage\s+verification\b`,
    String.raw`\b(?:date\s+of\s+birth|birth\s*date|birthday)\b`,
    String.raw`\bjoin\s+(?:x|twitter)\b`,
    String.raw`\bcookies?\b`,
    String.raw`\b(?:passwords?|credentials?|authenticat\w*)\b`,
  ].join('|'),
  'i',
);

/** The words FORBIDDEN_COPY finds in `text`, in order; empty when the text is clean. */
export function forbiddenWords(text: string): string[] {
  return Array.from(text.matchAll(new RegExp(FORBIDDEN_COPY.source, 'gi')), (match) => match[0]);
}
