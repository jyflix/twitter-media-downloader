/**
 * The copy test of DESIGN.md 8.3.4: no string X Video can show or speak mentions signing in, accounts, following,
 * access requests, age checks, birthdays, joining X, cookies or credentials (hard rule 1). Each failure prints the
 * key or file and the words that matched.
 *
 * Steps 2 and 3 (every errorView() output and fromXText() over X's tombstones) belong with those functions in
 * src/features/errors; this file covers steps 1, 4, 5 and 6, and keeps the crash screen's inline copy equal to
 * strings.crash (10.4, crash).
 */
import type { ConfigContext, ExpoConfig } from 'expo/config';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

import * as format from '@/engine/format';
import { MOCK_SCENARIOS } from '@/engine/mock';

import appConfig from '../../../app.config';
import { FORBIDDEN_COPY, forbiddenWords, isNoAccountKey, NO_ACCOUNT_KEYS, withoutNoAccount } from '../forbidden';
import { strings } from '../strings';
import { entries, filesUnder, label, read } from './entries';

/** `[where, matched words]` for each text that breaks the rule. */
function violations(texts: readonly { where: string; text: string; key?: string }[]) {
  return texts.flatMap(({ where, text, key }) => {
    const words = forbiddenWords(text, key);
    return words.length > 0 ? [[where, words.join(', ')]] : [];
  });
}

describe('FORBIDDEN_COPY', () => {
  it.each([
    'Sign in to see this post',
    'sign-in',
    'Signing in…',
    'signs up',
    'Log in to X',
    'logged in',
    'log-out',
    'Login',
    'logouts',
    'signup',
    'Your account',
    'accounts',
    'Follow @nasa',
    'Only approved followers can see this Post.',
    'Request access',
    'requested access',
    'ask for access',
    'access requests',
    'Verify your age',
    'confirm their age',
    'prove age',
    'age verification',
    'date of birth',
    'birthdate',
    'Birthday',
    'Join X',
    'join twitter',
    'Cookies',
    'password',
    'credentials',
    'Authentication required',
    'without an account',
    'account-free',
  ])('matches "%s"', (text) => {
    expect(text).toMatch(FORBIDDEN_COPY);
  });

  it.each([
    'Saved to Photos',
    'Allow access',
    'Downloader needs storage access to save.',
    'Turn on Storage access in Settings.',
    'Age-restricted',
    'X restricts this media',
    'Design sign-off',
    'assigning in',
    'blog in',
    'Messages',
    'Paste another link',
  ])('leaves "%s" alone', (text) => {
    expect(text).not.toMatch(FORBIDDEN_COPY);
  });

  // 8.3.4 step 3: X's own tombstone sentences. fromXText() drops the ones that break the rule.
  it.each([
    "You're unable to view this Post because this account owner limits who can view their Posts. Learn more",
    'This Post is from an account that no longer exists. Learn more',
    "Age-restricted adult content. This content might not be appropriate for people under 18 years old. To view this media, you'll need to log in to X. Learn more",
    'Sign up for X to see this Post.',
    'Only approved followers can see this Post.',
    'Request to follow @nasa to see their Posts.',
    'You need to verify your age to view this content.',
  ])('catches X’s "%s"', (text) => {
    expect(text).toMatch(FORBIDDEN_COPY);
  });

  it.each([
    'This Post from @nasa has been withheld in Germany in response to a legal demand. Learn more',
    'This media has been disabled in response to a report by the copyright owner.',
  ])('lets X’s "%s" through', (text) => {
    expect(text).not.toMatch(FORBIDDEN_COPY);
  });

  it('lists every match, and deletes only the "No account(s)" promise inside the five keys (8.3.3)', () => {
    expect(forbiddenWords('Sign in or log in. Cookies.')).toEqual(['Sign in', 'log in', 'Cookies']);
    expect(forbiddenWords('No accounts. No tracking.')).toEqual(['accounts']);
    expect(forbiddenWords('No accounts. No tracking.', 'privacy.promise')).toEqual([]);
    expect(forbiddenWords('Works without an account.', 'privacy.promise')).toEqual(['account']);
    expect(forbiddenWords('Account-free. No account.', 'privacy.body')).toEqual(['Account']);
    expect(forbiddenWords('No account needed.', 'privacy.title')).toEqual(['account']);
    expect(withoutNoAccount('No accounts, no account, NO ACCOUNT.')).toBe(', , .');
  });
});

describe('every string in strings.ts (8.3.4 step 1)', () => {
  const all = entries();

  it('is free of sign-in language, with the 8.3.3 allow-list applied by exact key', () => {
    expect(all.length).toBeGreaterThanOrEqual(365);
    expect(violations(all.map((entry) => ({ where: label(entry), text: entry.text, key: entry.key })))).toEqual([]);
  });

  it('allow-lists exactly the five privacy keys of 8.3.3', () => {
    expect([...NO_ACCOUNT_KEYS].sort()).toEqual([
      'privacy.body',
      'privacy.footer',
      'privacy.promise',
      'privacy.savedPrivately',
      'privacy.tagline',
    ]);
    expect(isNoAccountKey('privacy.body')).toBe(true);
    expect(isNoAccountKey('privacy.body.ios')).toBe(false);
    expect(isNoAccountKey('privacy')).toBe(false);
    expect(isNoAccountKey('privacy.promiseDetail')).toBe(false);
  });

  it('keeps "No account" or "No accounts" in each allow-listed key, on every side, so the list covers nothing else', () => {
    for (const key of NO_ACCOUNT_KEYS) {
      const values = all.filter((entry) => entry.key === key);
      expect(values.length, key).toBeGreaterThan(0);
      for (const entry of values) expect(entry.text, label(entry)).toMatch(/\bNo accounts?\b/);
    }
  });

  it('says "account" nowhere outside the allow-list', () => {
    const outside = all.filter((entry) => !isNoAccountKey(entry.key) && /account/i.test(entry.text));
    expect(outside.map(label)).toEqual([]);
  });
});

describe('formatter output (8.3.4 step 4)', () => {
  // A sweep over every formatter src/engine/format.ts exports, so ones added later are sampled too. Arguments that
  // don't fit a formatter make it throw or return '', which is fine here: only the text it returns is copy.
  const NUMBERS = [
    0, 0.4, 0.6219, 0.999, 1, 5, 24, 59, 60, 61, 87, 90, 91, 165, 999, 1000, 1500, 3600, 33_700, 999_600, 2_400_000, 24_117_248,
    118_000_000, 3_400_000_000,
  ];
  const NOW = new Date(2026, 11, 13, 14, 2);
  const DATES = [NOW, new Date(2026, 11, 13, 9, 0), new Date(2026, 11, 12, 18, 30), new Date(2026, 2, 3), new Date(2024, 2, 3)];
  const ARGUMENTS: unknown[][] = [
    ...NUMBERS.flatMap((n) => [[n], [n, { approximate: true }], [n, n * 2], [n, n * 2, { approximate: true }], [n * 1000], [n / 1000]]),
    ...DATES.flatMap((date) => [[date], [date, NOW], [date, NOW, 1], [date, NOW, 2], [date, true], [date, false], [date, null]]),
    [1, { one: 'item', other: 'items' }],
    [2, { one: 'item', other: 'items' }],
  ];

  it('is free of sign-in language', () => {
    const outputs: { where: string; text: string }[] = [];
    for (const [name, formatter] of Object.entries(format)) {
      if (typeof formatter !== 'function') continue;
      for (const args of ARGUMENTS) {
        let result: unknown;
        try {
          result = (formatter as (...values: unknown[]) => unknown)(...args);
        } catch {
          continue;
        }
        if (typeof result === 'string')
          outputs.push({ where: `${name}(${args.map((arg) => JSON.stringify(arg)).join(', ')})`, text: result });
      }
    }
    // The sweep reached the formatters that exist today.
    expect(outputs.map((output) => output.text)).toEqual(
      expect.arrayContaining(['24 MB', '~118 MB', '1:27', '62%', '33.7K', '5 s left', '2.4 MB/s', '0:24', '24 s', '33,700', 'items']),
    );
    expect(violations(outputs)).toEqual([]);
  });
});

/** Every string literal, template piece and JSX text in a TypeScript or TSX file, with its line. */
function literalsIn(file: string): { text: string; line: number }[] {
  const source = ts.createSourceFile(
    file,
    read(file),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: { text: string; line: number }[] = [];
  const add = (node: ts.Node, text: string) => {
    if (text.trim()) found.push({ text, line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1 });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node)) add(node, node.text);
    else if (ts.isTemplateExpression(node)) {
      add(node.head, node.head.text);
      for (const span of node.templateSpans) add(span.literal, span.literal.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe('strays in UI code (8.3.4 step 5)', () => {
  // UI code holds no copy of its own; it reads strings through t(). Tests are left out: they quote X's tombstones on purpose.
  const UI_DIRECTORIES = ['src/app', 'src/features', 'src/ui', 'src/components'];
  const files = UI_DIRECTORIES.flatMap((directory) => filesUnder(directory, /\.tsx?$/)).filter(
    (file) => !/(^|\/)__tests__\//.test(file) && !/\.test\.tsx?$/.test(file),
  );

  it('finds the UI files', () => {
    expect(files).toEqual(expect.arrayContaining(['src/app/_layout.tsx', 'src/components/app-error.tsx']));
  });

  it('has no sign-in language in any string literal, template piece or JSX text', () => {
    const texts = files.flatMap((file) => literalsIn(file).map(({ text, line }) => ({ where: `${file}:${line}`, text })));
    expect(violations(texts)).toEqual([]);
  });
});

describe('native and developer-visible strings (8.3.4 step 6, 10.5)', () => {
  const config = appConfig({ config: {} } as ConfigContext);

  /** Every string in a config value, with its path ("plugins.4.1.savePhotosPermission"). */
  function stringsIn(value: unknown, where: string): { where: string; text: string }[] {
    if (typeof value === 'string') return [{ where, text: value }];
    if (Array.isArray(value)) return value.flatMap((item, index) => stringsIn(item, `${where}.${index}`));
    if (typeof value === 'object' && value !== null) {
      return Object.entries(value).flatMap(([name, item]) => [
        { where: `${where} (key)`, text: name },
        ...stringsIn(item, `${where}.${name}`),
      ]);
    }
    return [];
  }

  function pluginOptions(expoConfig: ExpoConfig, name: string): Record<string, unknown> | undefined {
    const entry = expoConfig.plugins?.find((plugin) => Array.isArray(plugin) && plugin[0] === name);
    return Array.isArray(entry) ? (entry[1] as Record<string, unknown>) : undefined;
  }

  it('names the app, its share extension and share target "X Video"', () => {
    // plugins/with-x-video.js gives the share extension the app config's name.
    expect(config.name).toBe('Downloader');
  });

  it('ships the 10.5 description and Photos purpose string', () => {
    const pkg = JSON.parse(read('package.json')) as { description: string };
    expect(pkg.description).toBe('Save videos, GIFs and photos from public X and Telegram posts to your phone.');
    expect(config.description).toBe(pkg.description);
    expect(pluginOptions(config, 'expo-media-library')?.savePhotosPermission).toBe(
      'Downloader saves the videos, GIFs and photos you choose to your library.',
    );
  });

  it('has no sign-in language anywhere in app.config.ts or the package.json description', () => {
    const pkg = JSON.parse(read('package.json')) as { description: string };
    expect(violations([...stringsIn(config, 'config'), { where: 'package.json description', text: pkg.description }])).toEqual([]);
  });

  it('labels the mock scenarios without sign-in language', () => {
    expect(MOCK_SCENARIOS.length).toBeGreaterThan(0);
    expect(violations(MOCK_SCENARIOS.map((scenario) => ({ where: `MOCK_SCENARIOS ${scenario.id}`, text: scenario.label })))).toEqual([]);
    // The two labels 8.3.4 renamed.
    expect(MOCK_SCENARIOS.find((scenario) => scenario.id === '4100')?.label).toBe('Protected posts');
    expect(MOCK_SCENARIOS.find((scenario) => scenario.id === '4101')?.label).toBe('Suspended author');
  });
});

describe('the crash screens (10.4, crash)', () => {
  // src/components/app-error.tsx keeps its copy inline, in `const COPY = { … }`, because it must not import anything
  // that could be what crashed (7.7). Every entry there must be the strings.crash text of the same name.
  function inlineCopy(): Record<string, string | null> {
    const file = 'src/components/app-error.tsx';
    const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let copy: Record<string, string | null> | undefined;
    const visit = (node: ts.Node): void => {
      if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === 'COPY' && node.initializer) {
        let initializer: ts.Expression = node.initializer;
        while (ts.isAsExpression(initializer) || ts.isSatisfiesExpression(initializer) || ts.isParenthesizedExpression(initializer)) {
          initializer = initializer.expression;
        }
        if (ts.isObjectLiteralExpression(initializer)) {
          copy = {};
          for (const property of initializer.properties) {
            if (!ts.isPropertyAssignment(property) || !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) continue;
            const value = property.initializer;
            // Only literal text can be compared; a template filled at runtime (crash.details) is listed as null.
            copy[property.name.text] = ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value) ? value.text : null;
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    if (!copy) throw new Error(`${file} has no \`const COPY = { … }\` object`);
    return copy;
  }

  it('match strings.crash', () => {
    const copy = inlineCopy();
    expect(Object.keys(copy)).toEqual(expect.arrayContaining(['title', 'appBody', 'screenBody', 'retry']));
    const crash: Record<string, string> = strings.crash;
    for (const [name, text] of Object.entries(copy)) {
      expect(Object.keys(crash), `COPY.${name} has no strings.crash.${name}`).toContain(name);
      if (text !== null) expect(text, `COPY.${name}`).toBe(crash[name]);
    }
  });
});
