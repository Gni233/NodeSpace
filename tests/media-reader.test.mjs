import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ts = createRequire(import.meta.url)('typescript');

test('opened media uses one stable reader while hover stays a lightweight preview', async () => {
  const [media, main] = await Promise.all([
    readFile(path.join(root, 'src', 'media-nodes.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'main.ts'), 'utf8'),
  ]);
  assert.match(media, /export type MediaPresentation = 'reader' \| 'preview'/);
  assert.match(media, /overlay\.presentation === 'reader'/);
  assert.match(media, /event\.key !== 'Escape'/);
  assert.match(media, /fg-media-reader-header/);
  assert.match(main, /'reader', node\.sourceRef\?\.path/);
  assert.match(main, /undefined, 'hover'\)/);
  assert.match(media, /if \(pos\.scale !== undefined\) ov\.el\.style\.transform/);
});

test('media reader has responsive content layouts and node badges keep an active state', async () => {
  const [css, pixi] = await Promise.all([
    readFile(path.join(root, 'src', 'workspace-ui.css'), 'utf8'),
    readFile(path.join(root, 'src', 'pixi-nodes.ts'), 'utf8'),
  ]);
  assert.match(css, /\.fg-media-reader\s*\{/);
  assert.match(css, /\.fg-media-reader \.fg-media-body-pdf iframe/);
  assert.match(css, /\.fg-media-reader \.fg-media-body-audio/);
  assert.match(css, /@media \(max-width: 720px\)/);
  assert.match(pixi, /const active = !!state\.mediaExpanded/);
  assert.doesNotMatch(pixi, /state\.mediaType && !state\.mediaExpanded/);
});

async function mediaFixture() {
  const fileUrl = (await readFile(path.join(root, 'src', 'media-file-url.ts'), 'utf8')).replace(/^export /gm, '');
  const theme = (await readFile(path.join(root, 'src', 'theme.ts'), 'utf8')).replace(/^export /gm, '');
  const source = (await readFile(path.join(root, 'src', 'media-nodes.ts'), 'utf8'))
    .replace(/^import .*;\r?\n/gm, '')
    .replace(/^export \{ toFileUrl \} from .*;\r?\n/gm, '')
    .replace(/^export /gm, '');
  const code = ts.transpileModule(`${fileUrl}\n${theme}\n${source}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  class Element extends EventTarget {
    attributes = new Map();
    children = [];
    isConnected = true;
    inert = false;
    scrollTop = 0;
    clientTop = 0;
    className = '';
    style = { setProperty: (name, value) => { this.style[name] = value; } };
    classList = {
      toggle: (name, present) => {
        const names = new Set(this.className.split(' ').filter(Boolean));
        if (present) names.add(name);
        else names.delete(name);
        this.className = [...names].join(' ');
      },
    };
    constructor(tag) { super(); this.tag = tag; }
    append(...children) {
      for (const child of children) { child.parent = this; this.children.push(child); }
    }
    appendChild(child) { this.append(child); }
    insertBefore(child, before) {
      const index = this.children.indexOf(before);
      if (index < 0) this.appendChild(child);
      else { child.parent = this; this.children.splice(index, 0, child); }
    }
    get firstChild() { return this.children[0]; }
    get nextSibling() { return this.parent?.children[this.parent.children.indexOf(this) + 1]; }
    replaceChildren(...children) { this.children = []; this.append(...children); }
    remove() {
      if (this.contains(document.activeElement)) document.activeElement = document.body;
      this.parent.children = this.parent.children.filter(child => child !== this);
    }
    focus() { document.activeElement = this; }
    contains(child) { return this === child || this.children.some(element => element.contains(child)); }
    querySelector(selector) {
      for (const child of this.children) {
        const match = child.matches(selector) ? child : child.querySelector(selector);
        if (match) return match;
      }
      return null;
    }
    closest(selector) { return this.tag === selector ? this : this.parent?.closest(selector); }
    matches(selector) { return selector.split(',').some(value => value.trim() === this.tag); }
    setAttribute(key, value) { this.attributes.set(key, value); }
    removeAttribute(key) { this.attributes.delete(key); }
    getBoundingClientRect() { return { top: 0 }; }
  }
  class Image extends Element {}
  class Playable extends Element {
    loads = 0;
    pauses = 0;
    paused = true;
    load() { this.loads++; }
    play() {
      this.paused = false;
      this.dispatchEvent(new Event('play'));
      return Promise.resolve();
    }
    pause() {
      this.pauses++;
      if (this.paused) return;
      this.paused = true;
      this.dispatchEvent(new Event('pause'));
    }
    removeAttribute(key) {
      super.removeAttribute(key);
      if (key === 'src') delete this.src;
    }
  }
  class Video extends Playable {}
  const paneObservers = new Map();
  class PaneObserver {
    constructor(callback) { this.callback = callback; }
    observe(pane) { this.pane = pane; paneObservers.set(pane, this.callback); }
    disconnect() { paneObservers.delete(this.pane); }
  }
  const readingObservers = new Map();
  class ReaderResizeObserver {
    constructor(callback) { this.callback = callback; }
    observe(body) { this.body = body; readingObservers.set(body, this.callback); }
    disconnect() { readingObservers.delete(this.body); }
  }
  const tags = [];
  let selection = null;
  const document = {
    createElement: tag => {
      tags.push(tag);
      return new ({ img: Image, audio: Playable, video: Video }[tag] ?? Element)(tag);
    },
    documentElement: new Element('html'),
    body: new Element('body'),
    getSelection: () => selection,
    activeElement: null,
  };
  const window = Object.assign(new EventTarget(), { innerWidth: 1000, innerHeight: 700 });
  const resolvedAsset = { value: 'blob://attachment', release() {} };
  const createImageReaderView = body => {
    const stage = new Element('stage');
    body.appendChild(stage);
    return {
      tools: new Element('tools'), focus() {}, setStatus() {},
      load(source) { stage.source = source; },
      dispose() { stage.disposed = true; },
    };
  };
  const media = new Function('document', 'window', 'Element', 'HTMLImageElement', 'HTMLVideoElement', 'MutationObserver', 'ResizeObserver',
    'isStoredAttachment', 'resolveBrowserAttachment', 'renderMediaMarkdown', 'bindMediaMarkdownNavigation',
    'bindMediaTextInput', 'hasOpenContextMenu',
    'createImageReaderView', `${code}\nreturn { showMedia, hideMedia, positionMedia, isExpanded, openedMediaIds, clearAllMedia, reconcileVaultMarkdownMedia, setMediaPaneTheme, getTheme, deriveThemeVars };`)(
    document, window, Element, Image, Video, PaneObserver, ReaderResizeObserver,
    url => url.startsWith('nodespace-attachment:'), async () => resolvedAsset,
    markdown => markdown.replace(/^###### (.+)$/, '<h6>$1</h6>'), () => {}, () => {}, () => false, createImageReaderView,
  );
  return { Element, tags, resolvedAsset, document, window, paneObservers, readingObservers, ...media, setSelection: value => { selection = value; } };
}

test('a hover preview sits beside the node and its dismissal leaves an explicitly opened reader in place', async () => {
  const { Element, showMedia, hideMedia } = await mediaFixture();
  const container = new Element('container');
  const anchor = () => ({ x: 380, y: 300, radius: 35 });
  showMedia(container, 'note', '观察', 'md', '内容', '#713e2c', anchor,
    undefined, undefined, true, undefined, 'hover');
  assert.equal(container.children[0].style.left, '427px');
  assert.equal(container.children[0].attributes.get('aria-hidden'), 'true');
  showMedia(container, 'note', '观察', 'md', '内容', '#713e2c', anchor);
  hideMedia('note', false, 'hover');
  assert.equal(container.children.length, 1);
  assert.equal(container.children[0].className, 'fg-media-reader');
});

test('switching readers is distinct from returning to the canvas', async () => {
  const { Element, showMedia, hideMedia } = await mediaFixture();
  const container = new Element('container');
  const anchor = () => ({ x: 0, y: 0 });
  const closed = [];
  for (const id of ['first', 'second']) {
    showMedia(container, id, id, 'md', '内容', '#713e2c', anchor,
      undefined, undefined, false, reason => closed.push([id, reason]));
  }
  assert.deepEqual(closed, [['first', 'replace']]);
  assert.equal(container.children.length, 1);
  hideMedia('second', true);
  assert.deepEqual(closed, [['first', 'replace'], ['second', 'dismiss']]);
});

test('the Markdown reader keeps its own pane theme and picks up that pane’s theme changes', async () => {
  const { Element, showMedia, hideMedia, setMediaPaneTheme, getTheme, deriveThemeVars } = await mediaFixture();
  const container = new Element('container');
  const paperPane = new Element('paper'), nightPane = new Element('night');
  const paperTarget = { id: 'note', owner: {}, pane: paperPane };
  const nightTarget = { id: 'note', owner: {}, pane: nightPane };
  const anchor = () => ({ x: 80, y: 120 });
  const paper = getTheme('paper-light'), night = getTheme('claude-dark');
  const paperInk = deriveThemeVars(paper)['--fg-text'], nightInk = deriveThemeVars(night)['--fg-text'];
  setMediaPaneTheme(paperPane, paper);
  setMediaPaneTheme(nightPane, night);

  const open = target => showMedia(container, target, '正文', 'md', '内容', '#713e2c', anchor);
  const reader = open(paperTarget).el;
  assert.equal(reader.style['--fg-text'], paperInk);
  setMediaPaneTheme(nightPane, paper);
  setMediaPaneTheme(nightPane, night);
  assert.equal(reader.style['--fg-text'], paperInk);
  setMediaPaneTheme(paperPane, night);
  assert.equal(reader.style['--fg-text'], nightInk);
  assert.equal(reader.style['--media-accent'], '#713e2c');

  hideMedia(paperTarget);
  setMediaPaneTheme(paperPane, paper);
  assert.equal(open(nightTarget).el.style['--fg-text'], nightInk);
  assert.equal(open(paperTarget).el.style['--fg-text'], paperInk);
  assert.equal(open({ id: 'note', owner: {} }).el.style['--fg-text'], undefined);
});

test('two pane owners can position and clear media with the same node ID independently', async () => {
  const { Element, showMedia, positionMedia, isExpanded, openedMediaIds, clearAllMedia } = await mediaFixture();
  const container = new Element('container');
  const left = { owner: {}, id: 'shared' }, right = { owner: {}, id: 'shared' };
  const anchor = x => () => ({ x, y: 300 });
  showMedia(container, left, '左边预览', 'md', '左', '#713e2c', anchor(175), undefined, undefined, true, undefined, 'hover');
  showMedia(container, right, '右边预览', 'md', '右', '#713e2c', anchor(690), undefined, undefined, true, undefined, 'preview');
  const [leftPreview, rightPreview] = container.children;
  assert.equal(leftPreview.attributes.get('data-media-id'), rightPreview.attributes.get('data-media-id'));
  const leftPosition = leftPreview.style.left;
  positionMedia('shared', anchor(725), right.owner);
  assert.equal(leftPreview.style.left, leftPosition);
  assert.equal(rightPreview.style.left, '625px');
  assert.deepEqual(openedMediaIds(left.owner), []);
  assert.deepEqual(openedMediaIds(right.owner), ['shared']);
  clearAllMedia(left.owner);
  assert.equal(isExpanded('shared', left.owner), false);
  assert.equal(isExpanded('shared', right.owner), true);
  assert.deepEqual(container.children, [rightPreview]);
});

test('switching to the same node ID in a different pane replaces the one global reader', async () => {
  const { Element, showMedia, openedMediaIds, hideMedia } = await mediaFixture();
  const container = new Element('container');
  const left = { owner: {}, id: 'shared' }, right = { owner: {}, id: 'shared' };
  const closed = [];
  for (const target of [left, right]) {
    showMedia(container, target, '图像', 'image', 'file:///picture.png', '#713e2c', () => ({ x: 0, y: 0 }),
      undefined, undefined, true, reason => closed.push([target.owner, reason]));
  }
  assert.deepEqual(openedMediaIds(left.owner), []);
  assert.deepEqual(openedMediaIds(right.owner), ['shared']);
  assert.deepEqual(closed, [[left.owner, 'replace']]);
  assert.equal(container.children.length, 1);
  hideMedia(right, true);
  assert.deepEqual(closed, [[left.owner, 'replace'], [right.owner, 'dismiss']]);
});

test('the reader docks to its pane, hides during compact switches and releases the pane observer', async () => {
  const { Element, document, window, paneObservers, showMedia, hideMedia } = await mediaFixture();
  const container = new Element('container');
  const pane = new Element('pane');
  let bounds = { width: 400, right: 400, height: 650 };
  pane.getBoundingClientRect = () => bounds;
  const target = { id: 'photo', owner: {}, pane };
  showMedia(container, target, '图像', 'image', 'file:///picture.png', '#713e2c', () => ({ x: 0, y: 0 }));
  const [reader] = container.children;
  assert.match(reader.className, /is-pane-docked/);
  assert.equal(reader.style['--ns-media-pane-right'], '400px');

  bounds = { ...bounds, width: 550, right: 550 };
  window.dispatchEvent(new Event('pane-resize'));
  assert.equal(reader.style['--ns-media-pane-right'], '550px');

  pane.inert = true;
  paneObservers.get(pane)();
  assert.equal(reader.inert, true);
  assert.doesNotMatch(document.documentElement.className, /has-media-reader/);
  const escape = new Event('keydown', { cancelable: true });
  Object.defineProperty(escape, 'key', { value: 'Escape' });
  window.dispatchEvent(escape);
  assert.equal(escape.defaultPrevented, false);
  assert.equal(container.children[0], reader);

  pane.inert = false;
  bounds = { ...bounds, width: 1000, right: 1000 };
  paneObservers.get(pane)();
  assert.equal(reader.inert, false);
  assert.doesNotMatch(reader.className, /is-pane-docked/);
  assert.match(document.documentElement.className, /has-media-reader/);
  hideMedia(target);
  assert.equal(paneObservers.has(pane), false);
});

test('compact pane switches pause native playback while keeping the same reader and source', async () => {
  const { Element, paneObservers, showMedia, hideMedia } = await mediaFixture();
  const owner = {}, pane = new Element('pane'), container = new Element('container');
  pane.getBoundingClientRect = () => ({ left: 0, top: 0, right: 580, width: 580, height: 700 });
  const target = { id: 'audio', owner, pane };
  showMedia(container, target, '音频', 'audio', 'file:///clip.wav', '#713e2c', () => ({ x: 0, y: 0 }));
  const [reader] = container.children;
  const audio = reader.querySelector('audio');
  audio.paused = false;

  pane.inert = true;
  paneObservers.get(pane)();
  assert.equal(reader.inert, true);
  assert.equal(audio.paused, true);
  assert.equal(audio.pauses, 1);
  assert.equal(audio.src, 'file:///clip.wav');

  pane.inert = false;
  paneObservers.get(pane)();
  assert.equal(reader.inert, false);
  assert.equal(reader.querySelector('audio'), audio);
  assert.equal(audio.pauses, 1);
  assert.equal(audio.paused, true);
  hideMedia(target);
  assert.equal(audio.src, undefined);
});

test('Markdown reading position follows the same pane, node and source until the pane changes graph', async () => {
  const { Element, showMedia, hideMedia, clearAllMedia } = await mediaFixture();
  const container = new Element('container');
  const left = { id: 'note', owner: {} }, right = { id: 'note', owner: {} };
  const markdown = '# 记录\n\n正文';
  const open = (target, source = markdown) => {
    showMedia(container, target, '记录', 'md', source, '#713e2c', () => ({ x: 0, y: 0 }));
    return container.children[0].children[1];
  };
  open(left).scrollTop = 280;
  hideMedia(left);
  assert.equal(open(right).scrollTop, 0);
  assert.equal(open(left, markdown + '有修改').scrollTop, 0);
  hideMedia(left);
  open(left).scrollTop = 280;
  hideMedia(left);
  assert.equal(open(left).scrollTop, 280);
  clearAllMedia(left.owner);
  assert.equal(open(left).scrollTop, 0);
});

test('a Markdown reader resize keeps its current paragraph and follows later user scrolls', async () => {
  const { Element, readingObservers, showMedia, hideMedia } = await mediaFixture();
  const container = new Element('container');
  showMedia(container, 'note', '记录', 'md', '两段正文', '#713e2c', () => ({ x: 0, y: 0 }));
  const [, body] = container.children[0].children;
  const [content] = body.children;
  const wide = [[0, 200], [240, 200]], narrow = [[0, 740], [800, 500]];
  let layout = wide;
  for (let i = 0; i < layout.length; i++) {
    const block = new Element('p');
    block.getBoundingClientRect = () => {
      const [start, height] = layout[i];
      const top = start - body.scrollTop;
      return { top, height, bottom: top + height };
    };
    content.append(block);
  }
  const resize = (width, nextLayout) => {
    layout = nextLayout;
    Object.assign(body, { clientWidth: width, clientHeight: 450 });
    readingObservers.get(body)();
  };
  const scroll = position => {
    body.scrollTop = position;
    body.dispatchEvent(new Event('scroll'));
  };
  resize(506, wide);
  scroll(211);
  resize(120, narrow);
  assert.equal(body.scrollTop, 771);
  body.dispatchEvent(new Event('scroll'));
  resize(506, wide);
  assert.equal(body.scrollTop, 211);

  resize(120, narrow);
  scroll(820);
  resize(506, wide);
  assert.equal(body.scrollTop, 248);
  hideMedia('note');
  assert.equal(readingObservers.has(body), false);
});

test('the same Vault reader keeps its paragraph and outside focus through visible and hidden updates', async () => {
  const { Element, paneObservers, showMedia, reconcileVaultMarkdownMedia, document } = await mediaFixture();
  const container = new Element('container');
  const pane = new Element('pane');
  pane.getBoundingClientRect = () => ({ left: 0, right: 490, width: 490, height: 600 });
  const target = { id: 'source', owner: {}, pane, vaultMarkdownPath: '读书/同名.md', vaultMarkdownReferencePreview: true };
  const first = '引子|阅读中的段落|尾段';
  showMedia(container, target, '同名', 'md', first, '#713e2c', () => ({ x: 0, y: 0 }), undefined, undefined, true);
  const [reader] = container.children;
  const [, body] = reader.children;
  const [contents] = body.children;
  function render(markdown) {
    contents.replaceChildren(...markdown.split('|').map((textContent, index) => {
      const paragraph = new Element('p');
      paragraph.tagName = textContent === '阅读中的段落' ? 'H2' : 'P';
      paragraph.textContent = textContent;
      paragraph.getAttribute = () => null;
      paragraph.getBoundingClientRect = () => {
        const top = index * 130 - body.scrollTop;
        return { top, height: 100, bottom: top + 100 };
      };
      return paragraph;
    }));
  }
  contents.querySelectorAll = () => contents.children.filter(node => node.tagName === 'H2');
  Object.defineProperty(contents, 'innerHTML', { set: render });
  render(first);
  body.scrollTop = 170;
  body.dispatchEvent(new Event('scroll'));

  const outsideEditor = new Element('textarea');
  outsideEditor.focus();
  const update = markdown => reconcileVaultMarkdownMedia(target.owner, (id, source, referencePreview) => {
    assert.equal(id, 'source');
    assert.equal(source, '读书/同名.md');
    assert.equal(referencePreview, true);
    return { title: '同名', markdown };
  });
  update(`外部加入一段|${first}`);
  assert.equal(container.children[0], reader);
  assert.equal(body.scrollTop, 300);
  assert.equal(contents.children[2].textContent, '阅读中的段落');
  assert.equal(document.activeElement, outsideEditor);

  pane.inert = true;
  paneObservers.get(pane)();
  body.scrollTop = 0;
  update(`保存时加入一段|外部加入一段|${first}`);
  assert.equal(reader.inert, true);
  assert.equal(body.scrollTop, 0);
  assert.equal(document.activeElement, outsideEditor);
  pane.inert = false;
  paneObservers.get(pane)();
  assert.equal(reader.inert, false);
  assert.equal(body.scrollTop, 430);
  assert.equal(contents.children[3].textContent, '阅读中的段落');

  contents.children[3].focus();
  update(`追加一段|保存时加入一段|外部加入一段|${first}`);
  assert.equal(body.scrollTop, 560);
  assert.equal(document.activeElement, contents.children[4]);
  assert.equal(document.activeElement.tabIndex, -1);

  outsideEditor.focus();
  reconcileVaultMarkdownMedia(target.owner, (_id, source) => source === '对照/同名.md'
    ? { title: '同名', markdown: '另一份笔记' } : undefined);
  assert.equal(container.children.length, 0);
  assert.equal(document.activeElement, outsideEditor);
});

test('the reader leaves Escape to an outside editor and its close button does not blur that editor', async () => {
  const { Element, showMedia, window, document } = await mediaFixture();
  const container = new Element('container');
  const closed = [];
  showMedia(container, 'reader', '图像', 'image', 'file:///picture.png', '#713e2c', () => ({ x: 0, y: 0 }),
    undefined, undefined, true, reason => closed.push(reason));
  const [reader] = container.children;
  const close = reader.children[0].children[1].children[0];
  const input = new Element('input');
  document.activeElement = input;
  const escape = new Event('keydown', { cancelable: true });
  Object.defineProperties(escape, { key: { value: 'Escape' }, target: { value: input } });
  window.dispatchEvent(escape);
  assert.equal(escape.defaultPrevented, false);
  assert.deepEqual(closed, []);
  const pointer = new Event('pointerdown', { cancelable: true });
  close.dispatchEvent(pointer);
  assert.equal(pointer.defaultPrevented, true);
  close.onclick(new Event('click', { cancelable: true }));
  assert.deepEqual(closed, ['dismiss']);
});

test('PDF fallback hands focus to the download and dismissal returns it to the owning canvas', async () => {
  const { Element, document, showMedia } = await mediaFixture();
  const pane = new Element('pane');
  pane.getBoundingClientRect = () => ({ top: 0, width: 430, right: 430, height: 700 });
  const target = { id: 'same-pdf', owner: {}, pane };
  const container = new Element('container');
  const open = () => showMedia(container, target, '同名.pdf', 'pdf', 'file:///left.pdf', '#713e2c', () => ({ x: 0, y: 0 }));
  document.activeElement = document.body;
  open();
  const [reader] = container.children;
  const [header, body] = reader.children;
  const [source, cannotPreview, close] = header.children[1].children;
  cannotPreview.focus();
  cannotPreview.onclick();
  const link = body.children[0].children[3];
  assert.equal(document.activeElement, link);
  assert.equal(link.href, source.href);
  assert.equal(link.download, '同名.pdf');
  close.onclick(new Event('click', { cancelable: true }));
  assert.equal(document.activeElement, pane);

  const input = new Element('textarea');
  input.focus();
  open();
  assert.equal(document.activeElement, input);
  container.children[0].children[0].children[1].children[2].onclick(new Event('click', { cancelable: true }));
  assert.equal(document.activeElement, input);
});

test('a stored image keeps its zoom stage while the attachment resolves', async () => {
  const { Element, showMedia, hideMedia, resolvedAsset } = await mediaFixture();
  const container = new Element('container');
  showMedia(container, 'stored-picture', '照片', 'image', 'nodespace-attachment:picture', '#713e2c', () => ({ x: 0, y: 0 }));
  const [, body, toolbar] = container.children[0].children;
  const [stage] = body.children;
  assert.equal(stage.tag, 'stage');
  assert.equal(toolbar.tag, 'tools');
  assert.equal(body.attributes.get('aria-busy'), 'true');
  await Promise.resolve();
  assert.equal(body.children[0], stage);
  assert.equal(stage.source, resolvedAsset.value);
  assert.equal(body.attributes.has('aria-busy'), false);
  hideMedia('stored-picture');
  assert.equal(stage.disposed, true);
});

test('direct and stored audio share the same reader frame and playable controls', async () => {
  const { Element, resolvedAsset, showMedia } = await mediaFixture();
  const direct = new Element('container');
  showMedia(direct, 'direct', '声音', 'audio', 'https://example.test/sound.mp3', '#713e2c', () => ({ x: 0, y: 0 }));
  const [reader] = direct.children;
  const [, body] = reader.children;
  const [artwork, audio] = body.children;
  assert.equal(reader.attributes.get('aria-label'), '音频 · 声音');
  assert.equal(artwork.className, 'fg-media-audio-art');
  assert.equal(audio.tag, 'audio');
  assert.equal(audio.controls, true);

  const stored = new Element('container');
  showMedia(stored, 'stored', '声音', 'audio', 'nodespace-attachment:sound', '#713e2c', () => ({ x: 0, y: 0 }),
    undefined, undefined, false, undefined, 'preview');
  const [preview] = stored.children;
  const [header, storedBody] = preview.children;
  assert.equal(header.className, 'fg-media-preview-handle');
  assert.equal(storedBody.children[0].className, 'fg-media-status');
  await Promise.resolve();
  const [storedArtwork, storedAudio] = storedBody.children;
  assert.equal(storedArtwork.innerHTML, artwork.innerHTML);
  assert.equal(storedAudio.controls, true);
  assert.equal(storedAudio.src, resolvedAsset.value);
  storedAudio.dispatchEvent(new Event('error'));
  assert.equal(storedBody.children[0].textContent, '无法加载音频。');
});

test('the narrow playback button controls the same native audio or video element', async () => {
  const { Element, showMedia } = await mediaFixture();
  const container = new Element('container');
  for (const [type, label, file] of [['audio', '音频', 'sound.mp3'], ['video', '视频', 'clip.webm']]) {
    showMedia(container, type, label, type, `https://example.test/${file}`, '#713e2c', () => ({ x: 0, y: 0 }));
    const [, body] = container.children[0].children;
    const [media, button] = body.children.slice(-2);
    assert.equal(media.tag, type);
    assert.equal(button.attributes.get('aria-label'), `播放${label}`);
    button.dispatchEvent(new Event('click'));
    assert.equal(media.paused, false);
    assert.equal(button.attributes.get('aria-label'), `暂停${label}`);
    button.dispatchEvent(new Event('click'));
    assert.equal(media.paused, true);
    assert.equal(button.attributes.get('aria-label'), `播放${label}`);
  }
});

test('disposing loaded audio and video cancels their source before releasing the attachment', async () => {
  const { Element, resolvedAsset, showMedia, hideMedia } = await mediaFixture();
  const container = new Element('container');
  const anchor = () => ({ x: 0, y: 0 });
  showMedia(container, 'audio', '音频', 'audio', 'https://example.test/sound.mp3', '#713e2c', anchor);
  const audio = container.children[0].children[1].children[1];
  hideMedia('audio');
  assert.equal(audio.src, undefined);
  assert.equal(audio.pauses, 1);
  assert.equal(audio.loads, 1);

  const released = [];
  let video;
  resolvedAsset.release = () => released.push(video.src);
  showMedia(container, 'video', '视频', 'video', 'nodespace-attachment:video', '#713e2c', anchor);
  await Promise.resolve();
  video = container.children[0].children[1].children[0];
  assert.equal(video.src, resolvedAsset.value);
  hideMedia('video');
  hideMedia('video');
  assert.deepEqual(released, [undefined]);
  assert.equal(video.pauses, 1);
  assert.equal(video.loads, 1);
});

test('source Markdown editing bypasses the local editor while keeping the Obsidian action', async () => {
  const { Element, tags, showMedia, setSelection } = await mediaFixture();
  const container = new Element('container');
  const position = () => ({ x: 0, y: 0 });
  const actions = [];
  const obsidian = { label: '在 Obsidian 中打开', onSelect: () => actions.push('obsidian') };
  const sourceEdit = { label: '修改内容', onSelect: () => actions.push('source') };
  const localEditor = { begin: () => { actions.push('local'); return '# 本地文档'; }, update: () => true, end() {} };

  showMedia(container, 'vault', '外部原文', 'md', '###### 小节', '#713e2c', position,
    undefined, undefined, true, undefined, 'reader', obsidian, localEditor, sourceEdit);
  const [reader] = container.children;
  const [header, body] = reader.children;
  const [identity, headerActions] = header.children;
  assert.equal(identity.children[1].children[0].textContent, '文档');
  assert.deepEqual(headerActions.children.slice(0, 2).map(button => button.textContent), ['修改内容', '在 Obsidian 中打开']);
  assert.equal(tags.includes('textarea'), false);
  assert.match(body.children[0].innerHTML, /<h6>小节<\/h6>/);
  headerActions.children[0].dispatchEvent(new Event('click'));
  headerActions.children[1].dispatchEvent(new Event('click'));
  assert.deepEqual(actions, ['source', 'obsidian']);

  const markdown = body.children[0];
  assert.match(markdown.className, /fg-media-markdown-editable/);
  const click = (target, properties = {}) => {
    const event = new Event('click', { cancelable: true });
    for (const [key, value] of Object.entries({ button: 0, target, ...properties })) {
      Object.defineProperty(event, key, { value });
    }
    return markdown.dispatchEvent(event);
  };
  const link = new Element('a');
  const linkedText = new Element('strong');
  link.append(linkedText);
  assert.equal(click(linkedText), true, 'links retain their default action');
  setSelection({ isCollapsed: false });
  click(markdown);
  setSelection({ isCollapsed: true });
  click(markdown, { button: 2 });
  click(markdown, { ctrlKey: true });
  assert.deepEqual(actions, ['source', 'obsidian']);
  click(markdown);
  assert.deepEqual(actions, ['source', 'obsidian', 'source']);

  showMedia(container, 'read-only', '不可编辑', 'md', '# 原文', '#713e2c', position,
    undefined, undefined, true, undefined, 'reader', obsidian, localEditor);
  const [readOnlyIdentity, readOnlyActions] = container.children[0].children[0].children;
  assert.equal(readOnlyIdentity.children[1].children[0].textContent, '文档 · 只读');
  assert.equal(readOnlyActions.children[0].textContent, '在 Obsidian 中打开');
  assert.equal(container.children[0].children[1].children[0].className, 'fg-media-markdown');
  assert.equal(tags.includes('textarea'), false);

  showMedia(container, 'local', '本地内容', 'md', '# 本地文档', '#713e2c', position,
    undefined, undefined, false, undefined, 'reader', undefined, localEditor);
  const [localHeader, localBody] = container.children[0].children;
  const edit = localHeader.children[1].children[0];
  assert.equal(edit.textContent, '编辑');
  edit.onclick();
  assert.equal(localBody.children[0].tag, 'textarea');
  assert.deepEqual(actions, ['source', 'obsidian', 'source', 'local']);
});

async function imageReaderFixture(imageWidth, imageHeight, stageWidth, stageHeight, navigation) {
  const source = await readFile(path.join(root, 'src', 'image-reader-view.ts'), 'utf8');
  const code = ts.transpileModule(source.replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  let focused;
  class Element extends EventTarget {
    children = [];
    style = {};
    classList = { add() {}, toggle() {} };
    append(...children) { this.children.push(...children); }
    appendChild(child) { this.append(child); }
    add(child) { this.appendChild(child); }
    setAttribute() {}
    focus() { focused = this; }
  }
  class TestOption {
    constructor(text, value) { this.text = text; this.value = value; }
  }
  let observeResize;
  class ResizeObserver {
    constructor(callback) { observeResize = callback; }
    observe() {}
  }
  const createView = new Function('document', 'ResizeObserver', 'Option', `${code}\nreturn createImageReaderView;`)(
    { createElement: () => new Element() }, ResizeObserver, TestOption,
  );
  const body = new Element();
  const component = createView(body, '图像', navigation);
  const { tools } = component;
  const [stage] = body.children;
  const [image] = stage.children;
  const [out, fit, into] = tools.children[0].children;
  const resize = (width, height) => {
    Object.assign(stage, { clientWidth: width, clientHeight: height });
    observeResize();
  };
  resize(stageWidth, stageHeight);
  Object.assign(image, { naturalWidth: imageWidth, naturalHeight: imageHeight });
  image.dispatchEvent(new Event('load'));
  return {
    resize, fit, out, into, tools, component, focused: () => focused,
    press(key) {
      const event = new Event('keydown', { cancelable: true });
      Object.defineProperty(event, 'key', { value: key });
      stage.dispatchEvent(event);
    },
    view() {
      const offset = image.style.transform.match(/translate\(([^,]+)px, ([^)]+)px\) scale\(([^)]+)\)/);
      const scale = parseFloat(image.style.height) * Number(offset[3]) / imageHeight;
      return { scale, x: imageWidth / 2 - Number(offset[1]) / scale, y: imageHeight / 2 - Number(offset[2]) / scale };
    },
  };
}

test('batch stepping rechecks live targets, keeps the requested focus and preserves connected images', async () => {
  const previous = { id: 'before', label: '第一张' };
  const next = { id: 'after', label: '第三张' };
  let state = { index: 1, count: 3, previous, next };
  const activated = [];
  const reader = await imageReaderFixture(400, 300, 300, 240, {
    neighbors: [{ id: 'linked', label: '图里的连线' }],
    open: id => activated.push(['connected', id]),
    batch: { read: () => state, open: (id, direction) => activated.push([direction, id]), focus: 'next' },
  });
  const controls = reader.component.batchControls;
  const [back, progress, forward] = controls.children;
  assert.equal(controls.hidden, false);
  assert.equal(progress.textContent, '2 / 3');
  reader.component.focus();
  assert.equal(reader.focused(), forward);
  for (const key of ['Delete', 'Backspace', 'Enter', ' ', 'Tab']) {
    const event = new Event('keydown', { cancelable: true });
    Object.defineProperty(event, 'key', { value: key });
    controls.dispatchEvent(event);
    assert.equal(event.cancelBubble, true);
    assert.equal(event.defaultPrevented, false);
  }

  state = { index: 0, count: 2, next: { id: 'replacement', label: '仍可阅读' } };
  forward.dispatchEvent(new Event('click'));
  assert.deepEqual(activated, [['next', 'replacement']]);
  reader.component.refreshNavigation();
  assert.equal(back.disabled, true);
  assert.equal(progress.textContent, '1 / 2');

  state = undefined;
  forward.dispatchEvent(new Event('click'));
  assert.equal(controls.hidden, true);
  const connected = reader.tools.children[1];
  connected.value = 'linked';
  connected.dispatchEvent(new Event('change'));
  assert.deepEqual(activated, [['next', 'replacement'], ['connected', 'linked']]);
});

test('resizing a zoomed scan preserves its on-screen scale and source center', async () => {
  const reader = await imageReaderFixture(450, 12000, 516, 585);
  for (let i = 0; i < 6; i++) reader.into.dispatchEvent(new Event('click'));
  for (let i = 0; i < 4; i++) reader.press('ArrowDown');
  const before = reader.view();
  assert.ok(Math.abs(before.y - 6000) > 300);
  for (const [width, height] of [[693, 229], [0, 0], [360, 620], [682, 260]]) {
    reader.resize(width, height);
    const after = reader.view();
    assert.ok(Math.abs(before.scale - after.scale) < 1e-8);
    assert.ok(Math.abs(before.y - after.y) < 1e-5);
  }
});

test('fit mode follows the viewport and a larger viewport can fit a formerly zoomed image', async () => {
  const reader = await imageReaderFixture(240, 180, 120, 90);
  assert.deepEqual(reader.view(), { scale: .5, x: 120, y: 90 });
  reader.resize(96, 72);
  assert.deepEqual(reader.view(), { scale: .4, x: 120, y: 90 });
  assert.equal(reader.fit.disabled, true);
  reader.into.dispatchEvent(new Event('click'));
  reader.resize(480, 360);
  assert.deepEqual(reader.view(), { scale: 1, x: 120, y: 90 });
  assert.equal(reader.out.disabled, true);
  assert.equal(reader.fit.textContent, '适合');
});

test('the original section of a long image returns after a larger viewport and a hidden pane', async () => {
  const reader = await imageReaderFixture(450, 12000, 580, 136);
  reader.into.dispatchEvent(new Event('click'));
  reader.into.dispatchEvent(new Event('click'));
  reader.press('ArrowDown');
  const landscape = reader.view();
  assert.ok(landscape.y > 8000);

  reader.resize(354, 556);
  assert.deepEqual(reader.view(), { scale: 556 / 12000, x: 225, y: 6000 });
  assert.equal(reader.fit.disabled, false);
  reader.resize(0, 0);
  reader.resize(580, 136);
  assert.deepEqual(reader.view(), landscape);

  reader.resize(354, 556);
  reader.fit.dispatchEvent(new Event('click'));
  reader.resize(580, 136);
  assert.equal(reader.fit.disabled, true);
  assert.deepEqual(reader.view(), { scale: 136 / 12000, x: 225, y: 6000 });
});
