import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const source = (await readFile(new URL('../src/workbench-gallery.ts', import.meta.url), 'utf8'))
  .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;

function fixture() {
  let buttons = 0;
  let artwork = 0;
  let columnReads = 0;
  let resizeCallback;
  let frameId = 0;
  const frames = new Map();
  const visible = [];
  let viewport;
  let activeElement;
  let width = 1024;
  let height = 768;
  let columnWidth = 220;
  class Element {
    children = Object.assign([], { item(index) { return this[index] ?? null; } });
    style = {
      properties: new Map(),
      setProperty(key, value) { this.properties.set(key, value); },
      getPropertyValue(key) { return this.properties.get(key); },
    };
    dataset = {};
    attributes = new Map();
    hidden = false;
    scrollLeft = 0;
    listeners = new Map();
    classList = { add() {}, remove() {} };
    constructor(tag, className) { this.tag = tag; this.className = className; }
    get lastElementChild() { return this.children.at(-1); }
    get childElementCount() { return this.children.length; }
    get parentElement() { return this.parent ?? null; }
    get previousElementSibling() {
      return this.parent ? this.parent.children[this.parent.children.indexOf(this) - 1] ?? null : null;
    }
    get nextElementSibling() {
      return this.parent ? this.parent.children[this.parent.children.indexOf(this) + 1] ?? null : null;
    }
    get clientWidth() { return this.hidden ? 0 : width; }
    get clientHeight() { return this.hidden ? 0 : height; }
    get scrollWidth() {
      const columns = this === viewport ? this.children[0]?.children[0]?.children.length ?? 0 : 0;
      return Math.max(this.clientWidth, columns * columnWidth);
    }
    get isConnected() { return this.tag === 'section' || Boolean(this.parent?.isConnected); }
    contains(node) { return node === this || this.children.some(child => child.contains(node)); }
    focus() { activeElement = this; }
    setPointerCapture(id) { this.capturedPointer = id; }
    scrollIntoView() {
      const { left, right } = this.getBoundingClientRect();
      if (left < 0) viewport.scrollLeft += left;
      else if (right > viewport.clientWidth) viewport.scrollLeft += right - viewport.clientWidth;
    }
    insertBefore(node, target) {
      node.remove();
      const index = this.children.indexOf(target);
      this.children.splice(index < 0 ? this.children.length : index, 0, node);
      node.parent = this;
    }
    append(...nodes) { for (const node of nodes) this.insertBefore(node, null); }
    remove() {
      if (!this.parent) return;
      if (this.contains(activeElement)) activeElement = undefined;
      this.parent.children.splice(this.parent.children.indexOf(this), 1);
      this.parent = null;
    }
    replaceChildren(...nodes) {
      for (const child of [...this.children]) child.remove();
      this.append(...nodes);
    }
    set innerHTML(value) {
      if (this.tag === 'section') {
        viewport = new Element('div', 'ns-gallery-viewport');
        viewport.append(new Element('div', 'ns-gallery-track'));
        this.append(viewport, new Element('p', 'ns-gallery-empty'));
      } else if (this.tag === 'button') {
        this.append(...['ns-home-space-title', 'ns-home-cover-badge', 'ns-home-cover-visual', 'ns-home-space-detail']
          .map(className => new Element('span', className)));
      } else if (value.startsWith('<svg')) {
        artwork++;
        const svg = new Element('svg', value.match(/<svg\b[^>]*\bclass="([^"]+)"/)?.[1]);
        svg.markup = value;
        this.replaceChildren(svg);
      }
    }
    querySelector(selector) {
      const matches = node => selector === node.tag || selector === `.${node.className}`;
      return this.children.find(matches) ?? this.children.map(child => child.querySelector(selector)).find(Boolean);
    }
    cloneNode() {
      const clone = new Element(this.tag, this.className);
      clone.markup = this.markup;
      return clone;
    }
    getBoundingClientRect() {
      if (this.className === 'ns-home-cover-visual') {
        return { ...this.parent.parent.parent.getBoundingClientRect(), height: 190 };
      }
      if (this.tag === 'button') {
        const column = this.parent.parent;
        const top = 60 + column.children.indexOf(this.parent) * 190;
        return { ...column.getBoundingClientRect(), top, bottom: top + 190, height: 190 };
      }
      if (this.className === 'ns-home-exhibit') return this.parent.getBoundingClientRect();
      if (this.className !== 'ns-gallery-column') return { left: 0, right: this.clientWidth, width: this.clientWidth, top: 0, height: this.clientHeight };
      columnReads++;
      const left = this.parent.children.indexOf(this) * columnWidth - viewport.scrollLeft;
      return { left, right: left + columnWidth, width: columnWidth };
    }
    setAttribute(name, value) { this.attributes.set(name, value); }
    removeAttribute(name) { this.attributes.delete(name); }
    addEventListener(event, handler) { this.listeners.set(event, handler); }
  }
  const globals = {
    HTMLElement: Element,
    document: {
      createElement: tag => { if (tag === 'button') buttons++; return new Element(tag); },
      createDocumentFragment: () => new Element('fragment'),
      get activeElement() { return activeElement; },
    },
    ResizeObserver: class {
      constructor(callback) { resizeCallback = callback; }
      observe() {}
    },
    requestAnimationFrame: callback => { frames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame: id => { frames.delete(id); },
    WheelEvent: { DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2 },
    matchMedia: () => ({ matches: true }), bindContextMenuTrigger() {},
  };
  const create = new Function(...Object.keys(globals), `${code}\nreturn createWorkbenchGallery;`)(...Object.values(globals));
  const gallery = create(() => {}, spaces => { visible.push(spaces.map(space => space.id)); }, () => {});
  const flushFrame = () => {
    const waiting = [...frames.values()];
    frames.clear();
    for (const draw of waiting) draw();
  };
  const resize = (nextWidth, nextHeight, nextColumnWidth) => {
    width = nextWidth;
    height = nextHeight;
    columnWidth = nextColumnWidth;
  };
  const cover = id => viewport.querySelector('.ns-gallery-track').children[0].children
    .flatMap(column => column.children.map(item => item.children[0])).find(button => button.dataset.spaceId === id);
  const scroll = left => {
    viewport.scrollLeft = left;
    viewport.listeners.get('scroll')();
    flushFrame();
  };
  const notifyResize = () => {
    resizeCallback();
    flushFrame();
  };
  const wheel = properties => {
    let prevented = false;
    viewport.listeners.get('wheel')({
      deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, ...properties,
      preventDefault() { prevented = true; },
    });
    return prevented;
  };
  const pressKey = key => {
    let prevented = false;
    gallery.element.listeners.get('keydown')({ key, target: activeElement, preventDefault() { prevented = true; } });
    return prevented;
  };
  const sendPointer = (type, clientX, properties) => {
    viewport.listeners.get(type)({ type, clientX, pointerType: 'mouse', button: 0, pointerId: 1, ...properties });
  };
  const preventsClick = (detail = 1) => {
    let prevented = false;
    viewport.listeners.get('click')({ detail, preventDefault() { prevented = true; }, stopPropagation() {} });
    return prevented;
  };
  return { gallery, viewport, resize, cover, counts: () => ({ buttons, artwork }), focused: () => activeElement,
    scroll, notifyResize, columnReads: () => columnReads, visible, wheel, pressKey, sendPointer, preventsClick };
}

test('a horizontal mouse drag in a short gallery swallows its release click without moving the gallery', () => {
  const f = fixture();
  f.gallery.update([{ id: 'one.json', title: '一张图' }]);
  f.gallery.refreshCovers();
  assert.equal(f.viewport.scrollWidth, f.viewport.clientWidth);
  const card = f.cover('one.json');
  card.focus();

  f.sendPointer('pointerdown', 200);
  f.sendPointer('pointermove', 264);
  assert.equal(f.viewport.capturedPointer, 1);
  f.sendPointer('pointerup', 264);
  assert.equal(f.viewport.scrollLeft, 0);
  assert.equal(f.focused(), card);
  assert.equal(f.preventsClick(0), false);
  assert.equal(f.preventsClick(), true);

  f.sendPointer('pointerdown', 264);
  f.sendPointer('pointermove', 266);
  f.sendPointer('pointerup', 266);
  assert.equal(f.preventsClick(), false);

  f.sendPointer('pointerdown', 200);
  f.sendPointer('pointermove', 264);
  f.sendPointer('pointerup', 264);
  f.sendPointer('pointerdown', 264, { pointerType: 'touch', pointerId: 2 });
  assert.equal(f.preventsClick(), false);
});

test('re-entering a large directory reattaches its cards and painted covers at the old scroll position', () => {
  const { gallery, viewport, counts } = fixture();
  const home = [{ id: 'vault-space:', title: '库', kind: 'library' }];
  const files = [{ id: 'back', title: '返回', back: true }, ...Array.from({ length: 500 }, (_, index) => ({
    id: `vault:file${index}.md`, title: `笔记 ${index}`, kind: 'resource',
  }))];
  gallery.update(home);
  gallery.refreshCovers();
  gallery.update(files, undefined, 'vault-space:');
  gallery.refreshCovers();
  viewport.scrollLeft = 1160;
  gallery.update(home);
  gallery.refreshCovers();
  gallery.update(files, undefined, 'vault-space:');
  gallery.refreshCovers();
  assert.equal(viewport.scrollLeft, 1160);
  const cover = { points: [{ x: .5, y: .5, level: 1 }], links: [], nodeCount: 1 };
  const palette = { levels: [] };
  gallery.setCover(files[25].id, cover, palette);
  const built = counts();
  for (let index = 0; index < 10; index++) {
    gallery.update(home);
    gallery.refreshCovers();
    gallery.update(files, undefined, 'vault-space:');
    gallery.refreshCovers();
    gallery.setCover(files[25].id, cover, palette);
  }
  assert.deepEqual(counts(), built);
  assert.equal(viewport.scrollLeft, 1160);
});

test('a scroll within the same preview columns skips layout reads and still refreshes on force or resize', () => {
  const f = fixture();
  f.gallery.update(Array.from({ length: 240 }, (_, index) => ({ id: `file-${index}`, title: `File ${index}` })));
  f.gallery.refreshCovers();
  const reads = f.columnReads();
  const initial = f.visible.at(-1);
  assert.ok(initial.includes('file-23'));
  for (const left of [10, 30, 85]) f.scroll(left);
  assert.equal(f.columnReads(), reads);
  assert.deepEqual(f.visible, [initial]);

  f.gallery.refreshCovers();
  assert.equal(f.visible.length, 2);
  f.scroll(162);
  assert.ok(f.visible.at(-1).includes('file-27'));
  f.resize(1024, 769, 300);
  f.notifyResize();
  assert.ok(!f.visible.at(-1).includes('file-27'));
});

test('scrolling can switch the nearest previews when the same columns exceed the preview limit', () => {
  const f = fixture();
  f.resize(1024, 768, 170);
  f.gallery.update(Array.from({ length: 240 }, (_, index) => ({ id: `file-${index}`, title: `File ${index}` })));
  f.gallery.refreshCovers();
  f.scroll(165);
  assert.ok(f.visible.at(-1).includes('file-0'));
  assert.ok(!f.visible.at(-1).includes('file-31'));
  f.scroll(174);
  assert.ok(!f.visible.at(-1).includes('file-0'));
  assert.ok(f.visible.at(-1).includes('file-31'));
});

test('the gallery converts vertical mouse wheels and leaves mixed horizontal wheel input native', () => {
  const f = fixture();
  f.gallery.update(Array.from({ length: 300 }, (_, index) => ({ id: `file-${index}`, title: `File ${index}` })));
  f.gallery.refreshCovers();
  f.scroll(300);

  assert.equal(f.wheel({ deltaX: 30, deltaY: -52 }), false);
  assert.equal(f.wheel({ deltaX: -8, deltaY: 18 }), false);
  assert.equal(f.wheel({ ctrlKey: true, deltaY: 100 }), false);
  assert.equal(f.viewport.scrollLeft, 300);

  assert.equal(f.wheel({ deltaY: 75 }), true);
  assert.equal(f.wheel({ deltaY: 2, deltaMode: 1 }), true);
  assert.equal(f.wheel({ deltaY: 1, deltaMode: 2 }), true);
  assert.equal(f.viewport.scrollLeft, 300 + 75 + 34 + f.viewport.clientWidth);
});

test('a partial single-column wall uses occupied rows and recovers full-height columns when more cards arrive', () => {
  const f = fixture();
  const entries = Array.from({ length: 10 }, (_, index) => ({ id: String(index), title: String(index) }));
  const track = f.viewport.querySelector('.ns-gallery-track');
  f.gallery.update(entries.slice(0, 2));
  f.gallery.refreshCovers();
  const list = track.children[0];
  assert.match(list.style.getPropertyValue('--ns-gallery-column-height'), /^calc\(/);
  assert.equal(list.children[0].style.getPropertyValue('--ns-gallery-row-tracks'), 'minmax(0, 1.45fr) minmax(0, 1fr)');

  f.gallery.update(entries);
  f.gallery.refreshCovers();
  assert.equal(list.style.getPropertyValue('--ns-gallery-column-height'), '100%');
  assert.deepEqual(list.children.map(column => column.children.length), [4, 4, 2]);
  assert.equal(list.children[0].style.getPropertyValue('--ns-gallery-row-tracks').split('minmax').length, 5);
});

test('only a folder with one or two cards uses compact back navigation', () => {
  const f = fixture();
  const track = f.viewport.querySelector('.ns-gallery-track');
  const back = { id: 'back', title: '返回', back: true };
  const works = Array.from({ length: 3 }, (_, index) => ({ id: `work-${index}`, title: `图 ${index}` }));
  for (const [spaces, compact] of [
    [[back], false],
    [[back, works[0]], true],
    [[back, ...works.slice(0, 2)], true],
    [[back, ...works], false],
    [works.slice(0, 2), false],
  ]) {
    f.gallery.update(spaces, undefined, spaces[0] === back ? 'folder' : undefined);
    f.gallery.refreshCovers();
    assert.equal(track.children[0].dataset.compactBack, String(compact));
  }
});

test('arrows keep focus on nearby cards when the final column has fewer rows', () => {
  const f = fixture();
  f.gallery.update(Array.from({ length: 10 }, (_, index) => ({ id: String(index), title: String(index) })));
  f.gallery.refreshCovers();
  assert.equal(f.gallery.focusCard('2'), true);
  assert.equal(f.pressKey('ArrowDown'), true);
  assert.equal(f.focused(), f.cover('3'));
  f.pressKey('ArrowRight');
  assert.equal(f.focused(), f.cover('7'));
  f.pressKey('ArrowRight');
  assert.equal(f.focused(), f.cover('9'));
  f.pressKey('ArrowRight');
  assert.equal(f.focused(), f.cover('9'));
  f.pressKey('ArrowLeft');
  assert.equal(f.focused(), f.cover('5'));
  assert.equal(f.pressKey('Tab'), false);
});

test('leaving several folders releases the oldest detached card layers', () => {
  const { gallery, counts } = fixture();
  const enter = id => {
    gallery.update([{ id, title: id }], undefined, id);
    gallery.refreshCovers();
  };
  for (const id of ['a', 'b', 'c', 'd', 'e']) enter(id);
  assert.equal(counts().buttons, 5);
  enter('d');
  assert.equal(counts().buttons, 5);
  enter('a');
  assert.equal(counts().buttons, 6);
});

test('a long wall keeps offscreen buttons accessible and mounts content around the scroll position', () => {
  const { gallery, viewport, counts } = fixture();
  const entries = Array.from({ length: 500 }, (_, id) => ({ id: String(id), title: `笔记 ${id}` }));
  gallery.update(entries);
  gallery.refreshCovers();
  assert.equal(counts().buttons, 500);
  const track = viewport.querySelector('.ns-gallery-track');
  const list = track.children[0];
  const first = list.children[0].children[0].children[0];
  const last = list.lastElementChild.lastElementChild.children[0];
  const visual = '.ns-home-cover-visual';
  assert.ok(first.querySelector(visual));
  assert.equal(last.querySelector(visual), undefined);
  assert.equal(last.attributes.get('aria-label'), '笔记 499');

  const renamed = [...entries.slice(0, -1), { ...entries.at(-1), title: '最后一篇' }];
  gallery.update(renamed, '499');
  assert.equal(last.attributes.get('aria-label'), '最后一篇');
  assert.equal(last.attributes.get('aria-current'), 'true');
  assert.equal(last.querySelector(visual), undefined);
  // Revealing the last column uses its original button at the same wall position.
  viewport.scrollLeft = (list.children.length - 4) * 220;
  gallery.update([{ id: 'child', title: '子目录' }], undefined, 'folder');
  gallery.update(renamed, '499');
  gallery.refreshCovers();
  assert.equal(track.children[0], list);
  assert.ok(last.querySelector(visual));
  assert.equal(first.querySelector(visual), undefined);
  assert.equal(counts().buttons, 501);
});

test('a return anchor uses the visible cover and leaves the remembered scroll position alone', () => {
  const { gallery, viewport } = fixture();
  gallery.update(Array.from({ length: 40 }, (_, id) => ({ id: String(id), title: String(id) })));
  gallery.refreshCovers();
  // Opening a folder and going back restores the wall's offset before resolving an anchor.
  viewport.scrollLeft = 240;
  gallery.update([{ id: 'child', title: '笔记' }], undefined, 'folder');
  gallery.refreshCovers();
  gallery.update(Array.from({ length: 40 }, (_, id) => ({ id: String(id), title: String(id) })));
  gallery.refreshCovers();
  const cover = { points: [{ x: .5, y: .5, level: 1 }], links: [], nodeCount: 1 };
  gallery.setCover('0', cover, { levels: [] });
  gallery.setCover('8', cover, { levels: [] });
  assert.equal(gallery.visibleCover('0'), undefined);
  assert.equal(gallery.visibleCover('8')?.cover, cover);
  assert.equal(viewport.scrollLeft, 240);
});

test('the desktop frame includes projected graph artwork and stays fixed when covers change', () => {
  const { gallery } = fixture();
  gallery.update([
    { id: 'back', title: '返回', back: true },
    { id: 'vault', title: '库', kind: 'library' },
    { id: 'folder', title: '目录', kind: 'folder' },
    { id: 'note', title: '原文', kind: 'resource' },
    { id: 'pdf', title: '附件', kind: 'resource' },
    { id: 'graph', title: '空间标题' },
  ]);
  gallery.refreshCovers();
  const palette = { background: '#f6f0e1', ink: '#413727', accent: '#b65f3a', edge: '#4a4438', levels: ['#983e36'] };
  const cover = x => ({ points: [{ x, y: .5, level: 1 }], links: [], nodeCount: 1 });
  gallery.setCover('graph', cover(.5), palette);
  gallery.setCover('note', cover(.31), palette);
  const frame = gallery.desktopFrame();
  assert.equal(frame.children.length, 2);
  const artwork = frame.children.map(tile => {
    assert.equal(tile.attributes.get('aria-hidden'), 'true');
    assert.ok(parseFloat(tile.style.width) > 0);
    assert.equal(tile.style.getPropertyValue('--ns-cover-surface'), palette.background);
    const svg = tile.querySelector('svg');
    assert.doesNotMatch(svg.markup, /空间标题|原文|资料库|附件|<text\b/);
    return svg;
  });
  const originalGraph = artwork.find(svg => /cx="50"/.test(svg.markup));
  assert.ok(originalGraph);
  assert.ok(artwork.some(svg => /cx="31"/.test(svg.markup)));
  gallery.setCover('graph', cover(.7), palette);
  assert.match(originalGraph.markup, /cx="50"/);
  assert.ok(gallery.desktopFrame().children.some(tile => /cx="70"/.test(tile.querySelector('svg').markup)));
});

test('file changes before a scrolled column keep its surviving covers and keyboard focus in place', () => {
  const { gallery, viewport, focused } = fixture();
  const charts = Array.from({ length: 32 }, (_, index) => ({ id: String(index), title: `空间 ${index}` }));
  gallery.update(charts);
  gallery.refreshCovers();
  viewport.scrollLeft = 550;
  assert.equal(gallery.focusCard('11'), true);
  const focusedCover = focused();
  const offset = focusedCover.getBoundingClientRect().left;

  const added = { id: 'new', title: '新增空间' };
  gallery.update([added, ...charts]);
  gallery.refreshCovers();
  assert.equal(focusedCover.getBoundingClientRect().left, offset);
  assert.equal(focused(), focusedCover);
  assert.equal(viewport.scrollLeft, 770);

  gallery.update(charts.filter(chart => chart.id !== '0'));
  gallery.refreshCovers();
  assert.equal(focusedCover.getBoundingClientRect().left, offset);
  assert.equal(focused(), focusedCover);
  assert.equal(viewport.scrollLeft, 550);
});

test('returning from a graph preserves its cover offset when other cards changed while the wall was hidden', () => {
  const f = fixture();
  const entries = Array.from({ length: 72 }, (_, index) => ({ id: `file-${index}`, title: `File ${index}` }));
  f.gallery.update(entries);
  f.gallery.refreshCovers();
  f.scroll(2231);
  assert.equal(f.gallery.focusCard('file-40'), true);
  const card = f.cover('file-40');
  const offset = card.getBoundingClientRect().left;

  f.gallery.savePosition();
  f.resize(0, 0, 220);
  f.viewport.scrollLeft = 0;
  f.gallery.update([...entries.slice(4), ...entries.slice(0, 4).map(entry => ({ ...entry, id: `${entry.id}-renamed` }))]);

  f.gallery.restorePosition();
  f.resize(1024, 768, 220);
  f.gallery.refreshCovers();
  assert.equal(card.getBoundingClientRect().left, offset);
  assert.equal(f.gallery.focusCard('file-40'), true);
  assert.equal(f.viewport.scrollLeft, 2011);
});

test('a pointer reader keeps the first surviving visible cover when the current column changes', () => {
  const { gallery, viewport, focused } = fixture();
  const charts = Array.from({ length: 32 }, (_, index) => ({ id: String(index), title: `空间 ${index}` }));
  gallery.update(charts);
  gallery.refreshCovers();
  viewport.scrollLeft = 510;
  const list = viewport.querySelector('.ns-gallery-track').children[0];
  const surviving = list.children[2].children[1].children[0];
  const offset = surviving.getBoundingClientRect().left;
  const additions = Array.from({ length: 5 }, (_, index) => ({ id: `new-${index}`, title: `新增 ${index}` }));
  gallery.update([...additions, ...charts.filter(chart => chart.id !== '8')]);
  gallery.refreshCovers();
  assert.equal(surviving.dataset.spaceId, '9');
  assert.equal(surviving.getBoundingClientRect().left, offset);
  assert.equal(viewport.scrollLeft, 730);
  assert.equal(focused(), undefined);
});

test('returning to a resized parent finds the original folder cover after changing row count', () => {
  const { gallery, viewport, resize, cover, focused } = fixture();
  const folder = { id: 'project/folder', title: '子目录', kind: 'folder' };
  const cards = Array.from({ length: 72 }, (_, id) => ({ id: String(id), title: String(id) }));
  cards[43] = folder;
  gallery.update(cards, undefined, 'project');
  gallery.refreshCovers();
  viewport.scrollLeft = 2231;
  const original = cover(folder.id);
  const offset = original.getBoundingClientRect().left;
  assert.equal(gallery.focusCard(folder.id), true);

  gallery.update([{ id: 'note', title: '笔记' }], undefined, folder.id);
  gallery.refreshCovers();
  resize(646, 430, 188);
  gallery.refreshCovers();
  gallery.update(cards, undefined, 'project');
  gallery.refreshCovers();
  assert.equal(cover(folder.id), original);
  assert.equal(original.getBoundingClientRect().left, offset);
  assert.equal(gallery.focusCard(folder.id), true);
  assert.equal(gallery.focusCard('0'), false);
  assert.equal(focused(), original);
});

test('reentering a scrolled folder puts keyboard focus in its remembered column', () => {
  const f = fixture();
  const parent = 'vault:Many';
  const folder = { id: 'vault:Many/Nested', title: 'Nested', kind: 'folder' };
  const notes = [{ id: 'back', title: '返回', back: true },
    ...Array.from({ length: 50 }, (_, index) => ({ id: `note-${index}`, title: `Note ${index}` }))];
  const open = (location, cards) => {
    f.gallery.update(cards, undefined, location);
    f.gallery.refreshCovers();
  };
  f.resize(392, 830, 172);
  open(parent, [folder]);
  open(folder.id, notes);
  assert.equal(f.gallery.focusAfterNavigation(parent), false);
  f.scroll(568);

  open(parent, [folder]);
  assert.equal(f.gallery.focusAfterNavigation(folder.id), true);
  assert.equal(f.focused(), f.cover(folder.id));

  open(folder.id, notes);
  assert.equal(f.gallery.focusAfterNavigation(parent), true);
  assert.equal(f.focused(), f.cover('note-8'));
  assert.equal(f.viewport.scrollLeft, 568);
});

test('a folder near the edge remains tappable after returning to a narrower wall', () => {
  const f = fixture();
  const folder = { id: 'project/folder', title: '子目录', kind: 'folder' };
  const cards = Array.from({ length: 72 }, (_, id) => ({ id: String(id), title: String(id) }));
  cards[43] = folder;
  const enter = () => {
    f.gallery.update([{ id: 'note', title: '笔记' }], undefined, folder.id);
    f.gallery.refreshCovers();
  };
  const parent = () => {
    f.gallery.update(cards, undefined, 'project');
    f.gallery.refreshCovers();
  };
  parent();
  f.scroll(2360);
  const card = f.cover(folder.id);
  assert.equal(card.getBoundingClientRect().right, 60);
  enter();
  f.resize(392, 768, 164.625);
  parent();
  assert.equal(f.cover(folder.id), card);
  assert.equal(card.getBoundingClientRect().right, 44);
  assert.equal(f.gallery.focusCard(folder.id), true);

  f.scroll(f.viewport.scrollLeft + 31);
  const originalOffset = card.getBoundingClientRect().left;
  enter();
  parent();
  assert.equal(card.getBoundingClientRect().left, originalOffset);
});

test('a reopened parent restores by cover ID after its detached page has been evicted', () => {
  const { gallery, viewport, resize, cover, focused } = fixture();
  const folder = { id: 'project/folder', title: '子目录', kind: 'folder' };
  const cards = Array.from({ length: 30 }, (_, id) => ({ id: String(id), title: String(id) }));
  cards[13] = folder;
  gallery.update(cards, undefined, 'project');
  gallery.refreshCovers();
  const original = cover(folder.id);
  assert.equal(original.getBoundingClientRect().left, 660);
  assert.equal(viewport.scrollLeft, 0);

  for (const location of [folder.id, 'level-2', 'level-3', 'level-4']) {
    gallery.update([{ id: 'note', title: '笔记' }], undefined, location);
    gallery.refreshCovers();
  }
  resize(430, 440, 172);
  gallery.refreshCovers();
  gallery.update(cards, undefined, 'project');
  gallery.refreshCovers();
  const reopened = cover(folder.id);
  assert.notEqual(reopened, original);
  assert.equal(reopened.getBoundingClientRect().left, 386);
  assert.equal(gallery.focusCard(folder.id), true);
  assert.equal(focused(), reopened);
});
