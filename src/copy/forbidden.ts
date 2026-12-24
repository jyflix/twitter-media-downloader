/**
 * The no-sign-in rule (DESIGN.md 0.2 hard rule 1, 8.3) as one case-insensitive pattern, exactly as 8.3.2 writes
 * it. The copy tests, the "From X" cleaner (8.3.6) and the end-to-end forbidden-term check (16.7) all import it
 * from here, so they can't drift apart. No imports: Playwright loads this file on its own.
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
