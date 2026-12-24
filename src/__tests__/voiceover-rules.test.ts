/**
 * What VoiceOver needs from a component on top of what TalkBack does (docs/DESIGN.md 12.1), over every component in
 * src/. React Native says nothing when one of these is missing: the gesture just does nothing on the iPhone.
 */
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// Node built-ins through vitest's require, typed as far as used: the app's TypeScript program has no Node types.
const nodeRequire = require as NodeRequire & { resolve(id: string): string };
const fs: {
  readFileSync(file: string, encoding: 'utf8'): string;
  readdirSync(directory: string, options: { recursive: true }): string[];
} = nodeRequire('node:fs');
const SRC = nodeRequire.resolve('../../package.json').replace(/package\.json$/, 'src/');

/** `from` and `to` are where it stands in the file, with everything inside it. */
type Element = { file: string; tag: string; props: Map<string, string>; from: number; to: number };

/** Every JSX element with its props, each as it is written. */
function elementsOf(file: string, text: string): Element[] {
  const found: Element[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const props = new Map<string, string>();
      for (const prop of node.attributes.properties)
        if (ts.isJsxAttribute(prop)) props.set(prop.name.getText(), prop.initializer?.getText() ?? '');
      const { pos, end } = ts.isJsxOpeningElement(node) ? node.parent : node;
      found.push({ file, tag: node.tagName.getText(), props, from: pos, to: end });
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return found;
}

const files = fs.readdirSync(SRC, { recursive: true }).filter((file) => file.endsWith('.tsx'));
const sources = new Map(files.map((file) => [file, fs.readFileSync(`${SRC}${file}`, 'utf8')]));
const elements = [...sources].flatMap(([file, text]) => elementsOf(file, text));
const withProp = (name: string) => elements.filter(({ props }) => props.has(name));
const inside = (outer: Element) => elements.filter(({ file, from, to }) => file === outer.file && from > outer.from && to < outer.to);
const places = (list: readonly Element[]) => list.map(({ file, tag }) => `${file} <${tag}>`);

describe('VoiceOver', () => {
  it('has the double tap wherever TalkBack has it as the `activate` action, which iOS would only list by that name', () => {
    const actions = ({ props }: Element) => props.get('accessibilityActions') ?? '';
    const activated = elements.filter((element) => actions(element).includes("'activate'"));
    expect(activated.length).toBeGreaterThanOrEqual(3);
    const listed = activated.filter((element) => !actions(element).includes("Platform.OS === 'android' ?"));
    expect(places(listed)).toEqual([]);
    // In a MenuView the tap is the native menu's own.
    const inMenu = ({ file }: Element) => sources.get(file)?.includes("from '@expo/ui/community/menu'");
    const deaf = activated.filter((element) => !element.props.has('onAccessibilityTap') && !inMenu(element));
    expect(places(deaf)).toEqual([]);
  });

  it('has a double tap for each element with a button or a link in it: iOS reaches neither, and taps its middle', () => {
    const grouped = elements.filter(
      ({ tag, props }) => (tag === 'Pressable' || props.has('accessible')) && props.get('accessible') !== '{false}',
    );
    const holders = grouped.filter((element) => inside(element).some(({ props }) => props.has('onPress')));
    expect(holders.length).toBeGreaterThanOrEqual(2);
    expect(places(holders.filter(({ props }) => !props.has('onAccessibilityTap')))).toEqual([]);
  });

  it('finds the views that take a gesture: iOS makes none for a View that only lays things out', () => {
    const escapes = withProp('onAccessibilityEscape');
    expect(escapes.length).toBeGreaterThanOrEqual(1);
    expect(places(escapes.filter(({ props }) => props.get('collapsable') !== '{false}'))).toEqual([]);
    // A View never hears of the Magic Tap (src/ui/a11y/magic-tap-view.tsx).
    expect(places(withProp('onMagicTap'))).toEqual(['app/index.tsx <MagicTapView>']);
  });

  it('hears what a segmented control is for, which it has no other text for', () => {
    const controls = elements.filter(({ tag }) => tag === 'SegmentedControl');
    expect(controls.length).toBeGreaterThanOrEqual(1);
    expect(places(controls.filter(({ props }) => !props.has('accessibilityLabel')))).toEqual([]);
  });
});
