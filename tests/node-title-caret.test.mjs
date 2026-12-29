import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const source = (await readFile(new URL('../src/node-title-caret.ts', import.meta.url), 'utf8')).replace(/^export /gm, '');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
const Node = { ELEMENT_NODE: 1, TEXT_NODE: 3 };
const caretAt = new Function('Node', `${outputText}\nreturn renderedNodeTitleCaret;`)(Node);

const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });
const point = (clientX, clientY) => ({ clientX, clientY });
const glyph = (from, to, x, y) => ({ from, to, rect: rect(x, y, 16, 16) });
const text = (data, boxes) => ({ nodeType: Node.TEXT_NODE, data, boxes });
const equation = box => ({ nodeType: Node.ELEMENT_NODE, classList: { contains: name => name === 'katex' },
  getBoundingClientRect: () => box });

function title(childNodes, getNativeCaret = () => ({ offsetNode: {}, offset: 0 })) {
  const children = childNodes.filter(node => node.nodeType === Node.ELEMENT_NODE);
  const ownerDocument = {
    caretPositionFromPoint: getNativeCaret,
    createRange() {
      let selected, from, to;
      return {
        selectNodeContents(node) { selected = node; from = 0; to = node.data.length; },
        setStart(node, index) { selected = node; from = index; },
        setEnd(node, index) { selected = node; to = index; },
        getClientRects() { return selected.boxes.filter(box => box.to > from && box.from < to).map(box => box.rect); },
        collapse() { to = from; },
        getBoundingClientRect() {
          const box = selected.boxes.find(box => box.from === from)?.rect;
          return box && rect(box.left, box.top, 0, box.height);
        },
      };
    },
  };
  for (const node of childNodes) node.ownerDocument = ownerDocument;
  return { ownerDocument, childNodes, children, childElementCount: children.length, getBoundingClientRect: () => rect(0, 0, 180, 80) };
}

test('canvas overlay hits use wrapped glyphs and preserve formula source boundaries', () => {
  const prefix = text('甲乙', [glyph(0, 1, 5, 5), glyph(1, 2, 21, 5)]);
  const math = equation(rect(39, 4, 25, 21));
  const suffix = text('会👩‍💻再', [glyph(0, 1, 5, 30), glyph(1, 6, 20, 30), glyph(6, 7, 38, 30)]);
  const element = title([prefix, math, suffix]);
  const source = '甲乙$\\frac{a}{b}$会👩‍💻再';
  const formulas = [{ from: 2, to: source.indexOf('会') }];
  assert.equal(caretAt(element, source, point(19, 12), formulas), 1);
  assert.equal(caretAt(element, source, point(42, 14), formulas), formulas[0].from);
  assert.equal(caretAt(element, source, point(58, 14), formulas), formulas[0].to);
  assert.equal(caretAt(element, source, point(13, 38), formulas), formulas[0].to + 1);
  assert.equal(caretAt(element, source, point(33, 38), formulas), formulas[0].to + 6);
  assert.equal(caretAt(element, source, point(81, 45), formulas), undefined);
});

test('user-selectable title uses its own DOM caret even after HTML normalizes a line break', () => {
  const prefix = text('甲\n乙', []);
  const source = '甲\r\n乙$a$';
  const element = title([prefix, equation(rect(46, 10, 14, 15))], () => ({ offsetNode: prefix, offset: 2 }));
  assert.equal(caretAt(element, source, point(12, 15), [{ from: 4, to: 7 }]), 3);
  assert.equal(caretAt(element, '问\r\n乙$a$', point(12, 15), [{ from: 4, to: 7 }]), undefined);
});
