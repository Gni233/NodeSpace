import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { ChangeSet, Compartment, EditorState, Facet, StateEffect, StateField, type EditorSelection, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType, drawSelection, keymap, placeholder, type DecorationSet } from '@codemirror/view';
import MarkdownIt from 'markdown-it';
import { findMarkdownMath, renderMarkdownMath } from './markdown-math';
import type { MarkdownLiveInput } from './markdown-source-editor';
import type { MarkdownSelection } from './markdown-excerpt';
import { parseVaultWikiImage, type VaultMarkdownImageResolver } from './vault-markdown-images';

interface StyledRange {
  from: number;
  to: number;
  decoration: Range<Decoration>;
}

class MathWidget extends WidgetType {
  constructor(readonly formula: string, readonly displayMode: boolean, readonly block: boolean) { super(); }

  eq(other: MathWidget): boolean {
    return this.formula === other.formula && this.displayMode === other.displayMode && this.block === other.block;
  }

  toDOM(): HTMLElement {
    const element = document.createElement(this.block ? 'div' : 'span');
    element.className = this.block ? 'ns-md-live-math-block' : 'ns-md-live-math-inline';
    element.innerHTML = renderMarkdownMath(this.formula, this.displayMode);
    return element;
  }

  ignoreEvent(): boolean { return false; }
}

class ImageWidget extends WidgetType {
  constructor(readonly label: string, readonly url?: string) { super(); }

  eq(other: ImageWidget): boolean { return this.label === other.label && this.url === other.url; }

  toDOM(): HTMLElement {
    const element = document.createElement('span');
    element.className = 'ns-md-live-image';
    const fallback = () => { element.textContent = this.label; };
    if (!this.url) { fallback(); return element; }
    const image = document.createElement('img');
    image.alt = this.label;
    image.decoding = 'async';
    image.draggable = false;
    image.addEventListener('error', fallback, { once: true });
    image.src = this.url;
    element.appendChild(image);
    return element;
  }

  ignoreEvent(): boolean { return false; }
}

const unescapeMarkdown = new MarkdownIt().utils.unescapeAll;
const imageResolverFacet = Facet.define<VaultMarkdownImageResolver, VaultMarkdownImageResolver | undefined>({
  combine: resolvers => resolvers[0],
});

const concealed = Decoration.replace({});
const emphasis = new Map([
  ['Emphasis', 'ns-md-live-emphasis'], ['StrongEmphasis', 'ns-md-live-strong'],
  ['Strikethrough', 'ns-md-live-strike'], ['InlineCode', 'ns-md-live-code'],
]);

function documentStyles(state: EditorState): StyledRange[] {
  const source = state.doc.toString();
  const math = findMarkdownMath(source);
  const resolveImage = state.facet(imageResolverFacet);
  const styles: StyledRange[] = [];
  const add = (from: number, to: number, decoration: Range<Decoration>) => styles.push({ from, to, decoration });
  for (const expression of math) {
    const { from, to, formula, displayMode } = expression;
    const firstLine = state.doc.lineAt(from);
    const lastLine = state.doc.lineAt(to - 1);
    const block = displayMode && !source.slice(firstLine.from, from).trim() && !source.slice(to, lastLine.to).trim();
    const range = block ? [firstLine.from, lastLine.to] : [from, to];
    add(from, to, Decoration.replace({ widget: new MathWidget(formula, displayMode, block), block }).range(range[0], range[1]));
  }

  markdownLanguage.parser.parse(source).iterate({ enter(node) {
    const { name, from, to } = node;
    const containingMath = math.find(expression => expression.from <= from && expression.to >= to);
    if (containingMath) return false;
    const heading = /^(?:ATX|Setext)Heading([1-6])$/.exec(name);
    const format = emphasis.get(name);
    if (heading) {
      const line = state.doc.lineAt(from);
      const end = state.doc.lineAt(to - 1);
      add(from, to, Decoration.line({ class: `ns-md-live-heading ns-md-live-h${heading[1]}` }).range(line.from));
      if (name.startsWith('Setext') && end.number > line.number) {
        add(from, to, Decoration.line({ class: 'ns-md-live-setext-mark' }).range(end.from));
      }
      for (const marker of node.node.getChildren('HeaderMark')) {
        if (marker.from >= line.to) continue;
        const before = marker.from > from;
        const start = before ? marker.from - (source.slice(from, marker.from).match(/[ \t]+$/)?.[0].length ?? 0) : marker.from;
        const end = before ? marker.to : marker.to + (source.slice(marker.to, line.to).match(/^[ \t]+/)?.[0].length ?? 0);
        add(from, to, concealed.range(start, end));
      }
    } else if (name === 'Image' && resolveImage && state.doc.lineAt(from).number === state.doc.lineAt(to - 1).number &&
      !math.some(expression => expression.from < to && expression.to > from)) {
      const url = node.node.getChild('URL');
      const closeLabel = node.node.getChildren('LinkMark')[1];
      const reference = url && closeLabel ? {
        syntax: 'markdown' as const,
        target: unescapeMarkdown(source.slice(url.from, url.to).replace(/^<(.*)>$/, '$1')),
        label: unescapeMarkdown(source.slice(from + 2, closeLabel.from)),
      } : parseVaultWikiImage(source.slice(from, to));
      if (!reference) return;
      const image = resolveImage(reference);
      const widget = new ImageWidget(reference.label || image?.name || '图片', image?.url);
      add(from, to, Decoration.replace({ widget }).range(from, to));
      return false;
    } else if (name === 'Link') {
      const [open, close] = node.node.getChildren('LinkMark');
      const hasLabel = open && close && source[open.from] === '[';
      const overlapsSyntax = math.some(expression => expression.from < to && expression.to > from &&
        (!hasLabel || expression.from < open.to || expression.to > close.from));
      if (overlapsSyntax) return;
      add(from, to, Decoration.mark({ class: 'ns-md-live-link' }).range(from, to));
      if (hasLabel) {
        add(from, to, concealed.range(open.from, open.to));
        add(from, to, concealed.range(close.from, to));
      }
    } else if (format && !math.some(expression => expression.from < to && expression.to > from)) {
      add(from, to, Decoration.mark({ class: format }).range(from, to));
      for (const marker of node.node.getChildren(name === 'InlineCode' ? 'CodeMark' : 'EmphasisMark')) {
        add(from, to, concealed.range(marker.from, marker.to));
      }
    } else if (name === 'QuoteMark' || name === 'ListMark' || name === 'TaskMarker') {
      add(from, to, Decoration.mark({ class: 'ns-md-live-marker' }).range(from, to));
    } else if (name === 'FencedCode') {
      for (const marker of node.node.getChildren('CodeMark')) {
        add(from, to, Decoration.line({ class: 'ns-md-live-fence' }).range(state.doc.lineAt(marker.from).from));
      }
      return false;
    }
  } });
  return styles;
}

function visibleStyles(state: EditorState, styles: readonly StyledRange[]): DecorationSet {
  const active = state.selection.ranges.map(range => ({
    from: state.doc.lineAt(range.from).from,
    to: state.doc.lineAt(range.to).to,
  }));
  return Decoration.set(styles
    .filter(style => !active.some(selection => style.from <= selection.to && style.to >= selection.from))
    .map(style => style.decoration), true);
}

const revealSource = StateEffect.define<MarkdownSelection | null>();
const livePreview = StateField.define<{ styles: StyledRange[]; decorations: DecorationSet }>({
  create(state) {
    const styles = documentStyles(state);
    return { styles, decorations: visibleStyles(state, styles) };
  },
  update(previous, transaction) {
    const reveal = transaction.effects.find(effect => effect.is(revealSource));
    const imagesChanged = transaction.startState.facet(imageResolverFacet) !== transaction.state.facet(imageResolverFacet);
    if (!transaction.docChanged && !transaction.selection && !reveal && !imagesChanged) return previous;
    const styles = transaction.docChanged || imagesChanged ? documentStyles(transaction.state) : previous.styles;
    return {
      styles,
      decorations: reveal?.value
        ? Decoration.set(styles.map(range => range.decoration), true)
        : visibleStyles(transaction.state, styles),
    };
  },
  provide: field => EditorView.decorations.from(field, value => value.decorations),
});

const sourceHighlight = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(previous, transaction) {
    const reveal = transaction.effects.find(effect => effect.is(revealSource));
    if (reveal?.is(revealSource)) {
      if (!reveal.value || reveal.value.from === reveal.value.to) return Decoration.none;
      return Decoration.set([Decoration.mark({ class: 'ns-md-source-match' }).range(reveal.value.from, reveal.value.to)]);
    }
    return transaction.docChanged || transaction.selection ? Decoration.none : previous;
  },
  provide: field => EditorView.decorations.from(field),
});

export function applyMarkdownInputChanges(source: string, changes: ChangeSet): string {
  const endings = [...source.matchAll(/\r\n|\r|\n/g)];
  const crlf = endings.filter(ending => ending[0] === '\r\n');
  const sourceOffset = (position: number) => {
    let offset = position;
    for (const ending of crlf) {
      if (ending.index >= offset) break;
      offset++;
    }
    return offset;
  };
  let result = '';
  let end = 0;
  changes.iterChanges((from, to, _newFrom, _newTo, text) => {
    const start = sourceOffset(from);
    const stop = sourceOffset(to);
    const replacedEndings = source.slice(start, stop).match(/\r\n|\r|\n/g) ?? [];
    const newline = endings.find(ending => ending.index >= start)?.[0] ?? endings[endings.length - 1]?.[0] ?? '\n';
    let endingIndex = 0;
    result += source.slice(end, start) + text.toString().replace(/\n/g, () => replacedEndings[endingIndex++] ?? newline);
    end = stop;
  });
  return result + source.slice(end);
}

function changesForReload(previous: string, next: string): ChangeSet {
  let from = 0;
  let previousEnd = previous.length;
  let nextEnd = next.length;
  while (from < previousEnd && from < nextEnd && previous[from] === next[from]) from++;
  while (previousEnd > from && nextEnd > from && previous[previousEnd - 1] === next[nextEnd - 1]) {
    previousEnd--;
    nextEnd--;
  }
  return ChangeSet.of({ from, to: previousEnd, insert: next.slice(from, nextEnd) }, previous.length);
}

export function createMarkdownLiveInput(parent: HTMLElement, onInput: (content: string) => void, onSelection: () => void): MarkdownLiveInput {
  const access = new Compartment();
  const attributes = new Compartment();
  const images = new Compartment();
  let source = '';
  let readOnly = false;
  let label = 'Markdown 原文';
  let resolveImage: VaultMarkdownImageResolver | undefined;
  const accessExtensions = (value: boolean) => [
    EditorState.readOnly.of(value), EditorView.editable.of(!value),
    ...(value ? [EditorView.contentAttributes.of({ tabindex: '0', 'aria-readonly': 'true' })] : []),
  ];
  const inputAttributes = (value: string) => EditorView.contentAttributes.of({ 'aria-label': value, spellcheck: 'false' });
  const imageContext = () => resolveImage ? imageResolverFacet.of(resolveImage) : [];
  const state = (selection?: EditorSelection) => EditorState.create({ doc: source, selection, extensions: [
    markdown(), livePreview, sourceHighlight, history(), drawSelection(), EditorView.lineWrapping, placeholder('在这里输入正文'),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    access.of(accessExtensions(readOnly)), attributes.of(inputAttributes(label)), images.of(imageContext()),
    EditorView.updateListener.of(update => {
      if (update.docChanged) {
        source = applyMarkdownInputChanges(source, update.changes);
        onInput(source);
      }
      if (update.selectionSet || update.docChanged) onSelection();
    }),
  ] });
  const view = new EditorView({ parent, state: state() });
  const setImageResolver = (next: VaultMarkdownImageResolver | undefined) => {
    if (next === resolveImage) return;
    resolveImage = next;
    view.dispatch({ effects: images.reconfigure(imageContext()) });
  };
  return {
    setValue(value, preservePosition = false, nextImageResolver) {
      source = value;
      if (!preservePosition) {
        resolveImage = nextImageResolver;
        view.setState(state());
        return;
      }
      const previous = view.state.doc.toString();
      const next = value.replace(/\r\n?/g, '\n');
      if (previous === next) { setImageResolver(nextImageResolver); return; }
      const changes = changesForReload(previous, next);
      const selection = view.state.selection.map(changes);
      const scroll = view.scrollSnapshot().map(changes);
      resolveImage = nextImageResolver;
      view.setState(state(selection));
      if (scroll) view.dispatch({ effects: scroll });
    },
    setImageResolver,
    setReadOnly(value) {
      if (readOnly === value) return;
      readOnly = value;
      view.dispatch({ effects: access.reconfigure(accessExtensions(value)) });
    },
    setLabel(value) {
      if (label === value) return;
      label = value;
      view.dispatch({ effects: attributes.reconfigure(inputAttributes(value)) });
    },
    focusAt(offset) {
      const position = source.slice(0, offset).replace(/\r\n?/g, '\n').length;
      view.dispatch({ selection: { anchor: position }, effects: EditorView.scrollIntoView(position, { y: 'center' }) });
      view.focus();
    },
    revealRange(selection) {
      const effect = revealSource.of(selection);
      view.dispatch({
        effects: selection ? [effect, EditorView.scrollIntoView(selection.from, { y: 'center' })] : effect,
      });
    },
    getSelection() {
      const { from, to, empty } = view.state.selection.main;
      return !empty && view.state.sliceDoc(from, to).trim() ? { from, to } : null;
    },
    rememberPosition() {
      const { selection, doc } = view.state;
      const scroll = view.scrollSnapshot();
      const { clientWidth, scrollTop, scrollLeft } = view.scrollDOM;
      return () => {
        if (view.state.doc !== doc) return;
        if (view.scrollDOM.clientWidth !== clientWidth) {
          view.dispatch({ selection, effects: scroll });
        } else {
          view.dispatch({ selection });
          view.scrollDOM.scrollTop = scrollTop;
          view.scrollDOM.scrollLeft = scrollLeft;
          view.requestMeasure();
        }
      };
    },
    focus() { view.focus(); },
  };
}
