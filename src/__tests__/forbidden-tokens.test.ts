/**
 * The forbidden-token scan of DESIGN.md 14.7, over every file in src/, plugins/ and assets/brand/, and app.config.ts:
 * - X's brand blue, the hex value hard rule 4 names (0.2), in any case, anywhere in a text file (comments too);
 * - lucide's scalloped verification rosette (6.8 draws its own badge), imported or used under any of its names;
 * - Skia, Lottie and Rive (hard rule 5), imported or required;
 * - a typeface set anywhere but the type scale: src/ui/text.tsx and src/theme/type.ts (hard rule 6).
 * It walks the directories, so files added later are covered. Code is read through the TypeScript parser, so a
 * comment that names a forbidden import doesn't count. Every token below is assembled from pieces: this file is
 * under src/ and scans itself.
 */
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const fs: {
  readFileSync(file: string, encoding: 'utf8'): string;
  readdirSync(directory: string, options: { withFileTypes: true }): { name: string; isDirectory(): boolean; isFile(): boolean }[];
} = nodeRequire('node:fs');
const path: { dirname(file: string): string; join(...parts: string[]): string } = nodeRequire('node:path');

const ROOT = path.dirname(nodeRequire.resolve('../../package.json'));
const SELF = 'src/__tests__/forbidden-tokens.test.ts';

const BRAND_BLUE = new RegExp(['1d9', 'bf0'].join(''), 'i');
const BRAND_BLUE_RGB = new RegExp(['rgba?\\(\\s*29', '155', '240'].join('\\s*,\\s*'), 'i');
const ROSETTE_KEBAB = ['badge', 'check'].join('-');
/** lucide-react-native's names for the rosette: its own, and the aliases it exports for it. */
const ROSETTE_NAMES = ['', 'Icon']
  .map((suffix) => `${['Badge', 'Check'].join('')}${suffix}`)
  .concat(`Lucide${['Badge', 'Check'].join('')}`);
const ROSETTE_ALIASES = ['Verified', 'VerifiedIcon', 'LucideVerified'];
/** The rosette's own file, under either name. */
const ROSETTE_FILE = new RegExp(`${ROSETTE_KEBAB}|/icons/verified$`, 'i');
const ANIMATION_PACKAGE = new RegExp(['ski', 'a|lott', 'ie|(?:^|[@/])ri', 've(?:[-/]|$)'].join(''), 'i');
const TYPEFACE = ['font', 'Family'].join('');
const TYPEFACE_CSS = ['font', 'family'].join('-');
const TYPEFACE_FILES = ['src/ui/text.tsx', 'src/theme/type.ts'];

/** Every file under the scanned roots, as paths from the repository root. */
function scannedFiles(): string[] {
  const walk = (directory: string): string[] =>
    fs.readdirSync(path.join(ROOT, directory), { withFileTypes: true }).flatMap((item) => {
      const child = `${directory}/${item.name}`;
      if (item.isDirectory()) return walk(child);
      return item.isFile() ? [child] : [];
    });
  return [...walk('src'), ...walk('plugins'), ...walk('assets/brand'), 'app.config.ts'].sort();
}

const CODE = /\.(?:[cm]?[jt]sx?)$/;
const TEXT = /\.(?:[cm]?[jt]sx?|json|svg|xml|css|html|md|txt)$/;

const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');

interface CodeTokens {
  /** Module specifiers of imports, re-exports, require() and import(), and vi.mock() and its relatives. */
  modules: string[];
  /** Names imported from lucide, with the module each came from. */
  lucideImports: string[];
  /** Property names read off a lucide namespace import (`Lucide.Name`, `icons.Name`). */
  lucideMembers: string[];
  identifiers: string[];
  /** String literals and template pieces. */
  strings: string[];
}

function codeTokens(file: string, text = read(file)): CodeTokens {
  const kind = file.endsWith('.tsx')
    ? ts.ScriptKind.TSX
    : file.endsWith('.jsx')
      ? ts.ScriptKind.JSX
      : /\.[cm]?js$/.test(file)
        ? ts.ScriptKind.JS
        : ts.ScriptKind.TS;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const tokens: CodeTokens = { modules: [], lucideImports: [], lucideMembers: [], identifiers: [], strings: [] };
  const lucideNamespaces = new Set<string>();
  const isLucide = (specifier: string) => /^lucide(?:-react(?:-native)?)?(?:\/|$)/.test(specifier);

  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      const specifier = node.moduleSpecifier.text;
      tokens.modules.push(specifier);
      if (isLucide(specifier)) {
        const bindings = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : undefined;
        if (bindings && ts.isNamespaceImport(bindings)) lucideNamespaces.add(bindings.name.text);
        if (bindings && ts.isNamedImports(bindings)) {
          for (const element of bindings.elements) {
            const imported = (element.propertyName ?? element.name).text;
            tokens.lucideImports.push(imported);
            if (imported === 'icons') lucideNamespaces.add(element.name.text);
          }
        }
        if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause)) {
          for (const element of node.exportClause.elements) tokens.lucideImports.push((element.propertyName ?? element.name).text);
        }
      }
    } else if (ts.isCallExpression(node) && node.arguments.length > 0 && ts.isStringLiteralLike(node.arguments[0])) {
      const callee = node.expression;
      const loads =
        callee.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(callee) && /require$/i.test(callee.text)) ||
        (ts.isPropertyAccessExpression(callee) && /^(?:mock|doMock|importActual|importMock|resolve)$/.test(callee.name.text));
      if (loads) tokens.modules.push(node.arguments[0].text);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) {
      tokens.modules.push(node.argument.literal.text);
    }

    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && lucideNamespaces.has(node.expression.text)) {
      tokens.lucideMembers.push(node.name.text);
    } else if (
      ts.isElementAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      lucideNamespaces.has(node.expression.text) &&
      ts.isStringLiteralLike(node.argumentExpression)
    ) {
      tokens.lucideMembers.push(node.argumentExpression.text);
    }

    if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) tokens.identifiers.push(node.text);
    else if (ts.isStringLiteralLike(node) || ts.isJsxText(node)) tokens.strings.push(node.text);
    else if (ts.isTemplateExpression(node)) tokens.strings.push(node.head.text, ...node.templateSpans.map((span) => span.literal.text));
    ts.forEachChild(node, visit);
  };
  visit(source);
  return tokens;
}

const files = scannedFiles();
const codeFiles = files.filter((file) => CODE.test(file));
const tokensByFile = new Map(codeFiles.map((file) => [file, codeTokens(file)]));
const offending = (test: (tokens: CodeTokens, file: string) => string[]) =>
  [...tokensByFile].flatMap(([file, tokens]) => test(tokens, file).map((token) => `${file}: ${token}`));

describe('forbidden tokens (14.7)', () => {
  it('walks every scanned root, this file included', () => {
    expect(files).toEqual(expect.arrayContaining([SELF, 'app.config.ts', 'assets/brand/drop.svg']));
    for (const root of ['src/app/', 'src/copy/', 'src/engine/', 'plugins/']) {
      expect(codeFiles.some((file) => file.startsWith(root))).toBe(true);
    }
    expect(codeFiles.length).toBeGreaterThan(50);
  });

  it("never uses X's brand blue, in any case or as rgb()", () => {
    const found = files.filter((file) => {
      if (!TEXT.test(file)) return false;
      const text = read(file);
      return BRAND_BLUE.test(text) || BRAND_BLUE_RGB.test(text);
    });
    expect(found).toEqual([]);
  });

  it("never imports or uses lucide's scalloped verification rosette (6.8 draws its own badge)", () => {
    expect(
      offending((tokens) => [
        ...tokens.identifiers.filter((name) => ROSETTE_NAMES.includes(name)),
        ...tokens.lucideImports.filter((name) => ROSETTE_NAMES.includes(name) || ROSETTE_ALIASES.includes(name)),
        ...tokens.lucideMembers.filter((name) => ROSETTE_NAMES.includes(name) || ROSETTE_ALIASES.includes(name) || name === ROSETTE_KEBAB),
        // An icon picked by name, as lucide's dynamic icons do; prose that mentions the name is fine.
        ...tokens.strings.filter((text) => text.trim().toLowerCase() === ROSETTE_KEBAB),
        ...tokens.modules.filter((specifier) => ROSETTE_FILE.test(specifier)),
      ]),
    ).toEqual([]);
  });

  it('never loads Skia, Lottie or Rive', () => {
    expect(offending((tokens) => tokens.modules.filter((specifier) => ANIMATION_PACKAGE.test(specifier)))).toEqual([]);
    const pkg = JSON.parse(read('package.json')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    const declared = [...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})];
    expect(declared.filter((name) => ANIMATION_PACKAGE.test(name))).toEqual([]);
  });

  it('sets a typeface only in the type scale (src/ui/text.tsx, src/theme/type.ts)', () => {
    const typeface = (text: string) => text === TYPEFACE || text.toLowerCase().includes(TYPEFACE_CSS);
    expect(
      offending((tokens, file) =>
        TYPEFACE_FILES.includes(file)
          ? []
          : [...tokens.identifiers.filter((name) => name === TYPEFACE), ...tokens.strings.filter(typeface)],
      ),
    ).toEqual([]);
    // SVG masters draw paths, not text.
    expect(files.filter((file) => file.endsWith('.svg') && read(file).toLowerCase().includes(TYPEFACE_CSS))).toEqual([]);
  });

  it('bundles no font files and loads none (hard rule 6: system fonts only)', () => {
    expect(files.filter((file) => /\.(?:ttf|otf|woff2?)$/i.test(file))).toEqual([]);
    expect(offending((tokens) => tokens.modules.filter((specifier) => /^(?:expo-font|@expo-google-fonts\/)/.test(specifier)))).toEqual([]);
  });
});

describe('the scan itself', () => {
  // The scan must see what it looks for: each check finds its token in a sample, built from the same pieces.
  it('finds each token in code that uses it', () => {
    const sample = codeTokens(
      'sample.ts',
      `
      import { ${ROSETTE_ALIASES[0]} } from 'lucide-react-native';
      import * as Lucide from 'lucide-react-native';
      import Mark from 'lucide-react-native/icons/verified';
      import Anim from '${['lottie', 'react-native'].join('-')}';
      const Icon = Lucide.${ROSETTE_NAMES[0]};
      const style = { ${TYPEFACE}: 'Menlo' };
      require('@shopify/react-native-${['sk', 'ia'].join('')}');
      export const name = '${ROSETTE_KEBAB}';
    `,
    );
    expect(sample.lucideImports).toContain(ROSETTE_ALIASES[0]);
    expect(sample.lucideMembers).toContain(ROSETTE_NAMES[0]);
    expect(sample.modules.filter((specifier) => ROSETTE_FILE.test(specifier))).toHaveLength(1);
    expect(sample.identifiers).toEqual(expect.arrayContaining([ROSETTE_NAMES[0], TYPEFACE]));
    expect(sample.modules.filter((specifier) => ANIMATION_PACKAGE.test(specifier))).toHaveLength(2);
    expect(sample.strings).toContain(ROSETTE_KEBAB);
    expect(`color: #${['1D9', 'BF0'].join('')}`).toMatch(BRAND_BLUE);
    expect(['rgb(29', '155', '240)'].join(', ')).toMatch(BRAND_BLUE_RGB);
  });

  it('leaves look-alikes alone', () => {
    const sample = codeTokens(
      'sample.ts',
      `
      import { BadgeAlert, ShieldCheck } from 'lucide-react-native';
      import Animated from 'react-native-reanimated';
      import { sync } from '@/core/drive-sync';
      const fontWeight = '600';
      const title = 'Our badge, not lucide ${ROSETTE_KEBAB}';
      // A comment may name lottie or ${TYPEFACE}.
    `,
    );
    expect(sample.modules.filter((specifier) => ANIMATION_PACKAGE.test(specifier))).toEqual([]);
    expect(sample.identifiers).not.toContain(TYPEFACE);
    expect(sample.lucideImports.filter((name) => ROSETTE_NAMES.includes(name) || ROSETTE_ALIASES.includes(name))).toEqual([]);
    expect(sample.strings).not.toContain(ROSETTE_KEBAB);
    expect('#1D9BF1 and rgb(29, 155, 241)').not.toMatch(BRAND_BLUE);
    expect('#1D9BF1 and rgb(29, 155, 241)').not.toMatch(BRAND_BLUE_RGB);
  });
});
