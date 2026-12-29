import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const source = (await readFile(new URL('../src/workbench-home.ts', import.meta.url), 'utf8'))
  .replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, '');
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
const positionSource = await readFile(new URL('../src/workbench-position.ts', import.meta.url), 'utf8');
const positionCode = ts.transpileModule(positionSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ES2020 },
}).outputText;
const { createWorkbenchPositionMemory } = await import(`data:text/javascript,${encodeURIComponent(positionCode)}`);

test('a saved work position retains both cameras and stays scoped to its workspace', () => {
  const records = new Map();
  const storage = { getItem: key => records.get(key), setItem: (key, value) => records.set(key, value) };
  let key = 'local';
  const position = {
    panes: [
      { id: '课程/笔记.json', view: { centerX: -12, centerY: 6, scale: 1.25 }, nodeId: 'focus' },
      { id: 'vault:课程/笔记.md', view: { centerX: 72, centerY: 215, scale: 0.8 } },
    ],
    ratio: 0.37,
    focused: 1,
  };
  const memory = createWorkbenchPositionMemory(storage, () => key);
  assert.equal(memory.save(position), true);
  position.panes[0].view.centerX = 99;
  assert.equal(memory.load().panes[0].view.centerX, -12);
  assert.deepEqual(memory.load().panes[1], position.panes[1]);
  key = 'mounted';
  assert.equal(memory.load(), null);
  assert.equal(memory.save({ ...position, focused: 2 }), false);
  assert.equal(memory.save({ ...position, ratio: 1 }), false);
  records.set(key, JSON.stringify({ ...position, panes: [null, position.panes[1]] }));
  assert.equal(memory.load(), null);
  const full = createWorkbenchPositionMemory({ ...storage, setItem() { throw Error('Storage full'); } }, () => key);
  assert.equal(full.save(position), false);
  key = 'local';
  assert.equal(memory.load().ratio, 0.37);
  assert.equal(memory.load().focused, 1);
});

test('moving a saved graph updates exact addresses and leaves the other pane and workspace alone', () => {
  const records = new Map();
  const storage = { getItem: key => records.get(key), setItem: (key, value) => records.set(key, value) };
  let key = 'first';
  const memory = createWorkbenchPositionMemory(storage, () => key);
  const first = { id: 'A/同名图.json', view: { centerX: 30, centerY: -21, scale: 1.55 }, nodeId: 'left' };
  const second = { id: 'B/同名图.json', view: { centerX: -10, centerY: 58, scale: .62 }, nodeId: 'right' };
  const saved = { panes: [first, second], ratio: .43, focused: 1 };
  const moved = 'B/改名图.json';
  assert.equal(memory.save(saved), true);
  key = 'other-workspace';
  assert.equal(memory.save(saved), true);
  key = 'first';

  const original = records.get(key);
  assert.equal(memory.move('同名图.json', moved), true);
  assert.equal(records.get(key), original);
  assert.equal(memory.move(second.id, moved), true);
  assert.deepEqual(memory.load(), { ...saved, panes: [first, { ...second, id: moved }] });
  key = 'other-workspace';
  assert.deepEqual(memory.load(), saved);

  const otherViewOfFirst = { ...second, id: first.id };
  assert.equal(memory.save({ ...saved, panes: [first, otherViewOfFirst] }), true);
  assert.equal(memory.move(first.id, moved), true);
  assert.deepEqual(memory.load(), { ...saved, panes: [{ ...first, id: moved }, { ...otherViewOfFirst, id: moved }] });
});

function fixture(actions) {
  const calls = { scopes: [], fileTree: [], focus: [], menus: [], searches: [], searchOptions: [], wordSeaVisibility: [], stoppedScrolling: 0, position: [], animations: [] };
  let size = { width: 1264, height: 843 };
  let nextFrame = 0;
  let resizeObserver;
  let coverRevision = 0;
  const frames = new Map();
  class Element {
    open = false;
    children = [];
    attributes = new Map();
    listeners = new Map();
    style = {};
    dataset = {};
    classList = { add() {}, remove() {}, toggle() {} };
    constructor(tag) { this.tag = tag; }
    setAttribute(name, value) { this.attributes.set(name, value); }
    toggleAttribute(name, force = !this.attributes.has(name)) {
      if (force) this.attributes.set(name, '');
      else this.attributes.delete(name);
      return force;
    }
    append(...children) {
      for (const child of children) {
        if (child.tag === 'fragment') this.append(...child.children);
        else {
          this.children.push(child);
          child.parent = this;
        }
      }
    }
    replaceChildren(...children) {
      for (const child of [...this.children]) child.remove();
      this.append(...children);
    }
    remove() {
      if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
      this.parent = undefined;
    }
    replaceWith(next) {
      const parent = this.parent;
      parent.children.splice(parent.children.indexOf(this), 1, next);
      next.parent = parent;
      this.parent = undefined;
    }
    isEqualNode(other) {
      return this.tag === other.tag && this.size?.width === other.size?.width && this.size?.height === other.size?.height
        && this.coverRevision === other.coverRevision;
    }
    querySelector(tag) { return this.children.find(child => child.tag === tag); }
    contains(element) { return this === element || this.children.some(child => child.contains(element)); }
    addEventListener(event, callback) { this.listeners.set(event, callback); }
    getBoundingClientRect() { return { left: 0, top: 0, ...size }; }
    focus() { calls.focus.push(this); }
    animate() {
      const animation = { cancellations: 0, cancel() { this.cancellations++; } };
      calls.animations.push(animation);
      return animation;
    }
    showModal() { this.open = true; }
    close() { this.open = false; }
  }
  const gallery = new Element('section');
  const fileTree = new Element('details');
  fileTree.append(new Element('summary'), new Element('nav'));
  let openCard, showSpaceMenu, showGalleryMenu, showWordMenu;
  const dependencies = {
    document: { createElement: tag => new Element(tag), activeElement: null },
    HTMLElement: Element,
    Element,
    ResizeObserver: class {
      constructor(callback) { this.callback = callback; resizeObserver = this; }
      observe(target) { this.target = target; }
      disconnect() { this.target = undefined; }
    },
    requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame(id) { frames.delete(id); },
    getComputedStyle: () => ({ backgroundColor: '#f4eee1' }),
    createWorkbenchGallery(open, _visible, contextMenu) {
      openCard = open;
      showSpaceMenu = contextMenu;
      return {
        element: gallery,
        update(cards, current, location) { calls.scopes.push({ cards, current, location }); return true; },
        refreshCovers() { calls.position.push(['refresh']); },
        stopScrolling() { calls.stoppedScrolling++; },
        savePosition(id) { calls.position.push(['save', id]); },
        restorePosition() { calls.position.push(['restore']); },
        focusCard(id) { calls.focus.push(id); calls.position.push(['focus', id]); return false; },
        focusAfterNavigation(id) { calls.focus.push(id); return false; },
        visibleCover(id) { return { id }; },
        desktopFrame() {
          const frame = new Element('fragment');
          frame.append(Object.assign(new Element('artwork'), { size, coverRevision }),
            Object.assign(new Element('artwork'), { size, coverRevision: -1 }));
          return frame;
        },
        setCover() { coverRevision++; },
        setPrintCover() { coverRevision++; },
      };
    },
    createWorkbenchFileTree() {
      return { element: fileTree, revealCurrent() {}, update(...args) { calls.fileTree.push(args); } };
    },
    createWorkbenchWordSea(_gallery, openWordMenu) {
      showWordMenu = openWordMenu;
      let enabled = true;
      return { get enabled() { return enabled; }, toggle() { enabled = !enabled; }, setVisible(value) { calls.wordSeaVisibility.push(value); } };
    },
    createWorkbenchSearch() {
      return { element: new Element('dialog'), open(index, options) {
        calls.searches.push(index);
        calls.searchOptions.push(options);
      }, close() {} };
    },
    showContextWheel(_host, _x, _y, commands) { calls.menus.push(commands.map(({ item }) => item)); },
    showActionWheel(_host, _x, _y, items) { calls.menus.push(items); },
    bindContextMenuTrigger(_target, open) { showGalleryMenu = open; },
    closeContextMenu() {},
  };
  const create = new Function(...Object.keys(dependencies), `${code}\nreturn createWorkbenchHome;`)(...Object.values(dependencies));
  const home = create(actions);
  const cancel = () => home.element.listeners.get('cancel')({ target: home.element, preventDefault() {} });
  const focusOnCard = id => {
    const card = new Element('button');
    card.dataset.spaceId = id;
    gallery.append(card);
    dependencies.document.activeElement = card;
  };
  const resizePreview = (width, height, target = resizeObserver.target) => {
    size = { width, height };
    resizeObserver.callback([{ target, contentRect: size }]);
  };
  const flushFrames = () => {
    const callbacks = [...frames.values()];
    frames.clear();
    for (const callback of callbacks) callback();
    return callbacks.length;
  };
  return { home, calls, gallery, openCard, showSpaceMenu, showGalleryMenu, showWordMenu, cancel, focusOnCard, resizePreview, flushFrames };
}

test('a new desktop request replaces the current snapshot and keeps the gallery asleep', () => {
  const f = fixture({});
  f.home.setVisible(true);
  f.home.setDesktopPreview(true);
  const first = f.home.desktopFrame();
  assert.ok(first);
  f.home.setDesktopPreview(true);
  const second = f.home.desktopFrame();
  assert.ok(second);
  assert.notEqual(first, second);
  assert.notEqual(first.children[0], second.children[0]);
  assert.ok(!f.home.element.children.includes(first));
  assert.equal(f.gallery.inert, true);
  assert.equal(f.calls.wordSeaVisibility.at(-1), false);
});

test('cancelling a desktop preview restores the original reading position before focusing its card', () => {
  const f = fixture({});
  f.home.setVisible(true);
  f.calls.position.length = 0;
  f.focusOnCard('Notebook.json');
  f.home.setDesktopPreview(true);
  f.home.setDesktopPreview(true);
  assert.deepEqual(f.calls.position, [['save', 'Notebook.json']]);

  f.cancel();
  assert.deepEqual(f.calls.position, [['save', 'Notebook.json'], ['restore'], ['refresh'], ['focus', 'Notebook.json']]);
  assert.equal(f.home.desktopFrame(), null);
  assert.equal(f.gallery.inert, false);
  assert.equal(f.calls.wordSeaVisibility.at(-1), true);
});

test('resizing a desktop preview coalesces changes and reframes from the original gallery position', () => {
  const f = fixture({});
  f.home.setVisible(true);
  f.calls.position.length = 0;
  f.focusOnCard('Nested/Notebook.json');
  f.home.setDesktopPreview(true);
  const preview = f.home.desktopFrame();
  const originalArtwork = preview.children[0];

  f.resizePreview(1264, 843);
  assert.equal(f.flushFrames(), 0);
  f.resizePreview(950, 840);
  f.resizePreview(780, 930);
  f.resizePreview(750, 980);
  assert.equal(preview.children[0], originalArtwork);
  assert.equal(f.flushFrames(), 1);
  assert.equal(f.home.desktopFrame(), preview);
  assert.deepEqual(preview.children[0].size, { width: 750, height: 980 });
  assert.deepEqual(f.calls.position, [['save', 'Nested/Notebook.json'], ['restore'], ['refresh']]);

  f.home.setCover('Nested/Notebook.json');
  f.home.setPrintCover('Nested/Notebook.json');
  assert.equal(f.flushFrames(), 1);
  assert.equal(preview.children[0].coverRevision, 2);
  assert.deepEqual(preview.children[0].size, { width: 750, height: 980 });
  assert.deepEqual(f.calls.position, [['save', 'Nested/Notebook.json'], ['restore'], ['refresh']]);

  f.resizePreview(1264, 843);
  assert.equal(f.flushFrames(), 1);
  assert.deepEqual(preview.children[0].size, { width: 1264, height: 843 });
  f.resizePreview(800, 810);
  const lastArtwork = preview.children[0];
  f.cancel();
  f.home.setCover('Nested/Notebook.json');
  f.resizePreview(720, 690, preview);
  assert.equal(f.flushFrames(), 0);
  assert.equal(preview.children[0], lastArtwork);
  assert.equal(f.home.desktopFrame(), null);
  assert.deepEqual(f.calls.position.slice(-3), [['restore'], ['refresh'], ['focus', 'Nested/Notebook.json']]);
});

test('Escape exits desktop preview without closing the wall dialog', () => {
  let prevented = false;
  const f = fixture({ onDismiss() { assert.fail('The wall should stay open'); } });
  f.home.setVisible(true);
  f.home.setDesktopPreview(true);

  f.home.element.listeners.get('keydown')({ key: 'Escape', preventDefault() { prevented = true; } });

  assert.equal(prevented, true);
  assert.equal(f.home.desktopFrame(), null);
  assert.equal(f.home.element.open, true);
});

test('a held Escape does not cascade through the gallery after returning', () => {
  const f = fixture({ onDismiss() { assert.fail('The first key release is still pending'); } });
  f.home.setVisible(true);
  f.home.setDesktopPreview(true);
  const preview = f.home.desktopFrame();
  let prevented = false;

  f.home.element.listeners.get('keydown')({ key: 'Escape', repeat: true, preventDefault() { prevented = true; } });

  assert.equal(prevented, true);
  assert.equal(f.home.desktopFrame(), preview);
  assert.equal(f.home.element.open, true);
});

test('interrupting an entry clears the wall departure and leaves the canvas exposed', () => {
  const f = fixture({});
  f.home.setVisible(true);
  f.home.setVisible(false, true, true);
  const departure = f.calls.animations[0];
  assert.equal(f.home.element.inert, true);

  f.home.finishDeparture();
  departure.onfinish();

  assert.equal(departure.cancellations, 1);
  assert.equal(f.home.element.open, false);
  assert.equal(f.home.element.inert, false);
});

test('refreshing the current wall preserves the preview and replaces only changed artwork', () => {
  const f = fixture({});
  const folder = { id: 'notes', title: '笔记', parentTitle: '资料库' };
  const spaces = [{ id: 'One.json', title: '一' }, { id: 'Two.json', title: '二' }];
  f.home.update({ location: folder, spaces });
  f.home.setVisible(true);
  f.focusOnCard('One.json');
  f.home.setDesktopPreview(true);
  const preview = f.home.desktopFrame();
  const [first, second] = preview.children;

  f.home.refreshCovers();
  f.home.update({ location: folder, spaces });
  assert.equal(f.flushFrames(), 1);
  assert.equal(f.home.desktopFrame(), preview);
  assert.equal(preview.children[0], first);
  assert.equal(preview.children[1], second);

  f.home.setCover('One.json');
  assert.equal(f.flushFrames(), 1);
  assert.equal(f.home.desktopFrame(), preview);
  assert.notEqual(preview.children[0], first);
  assert.equal(preview.children[1], second);
  assert.equal(f.gallery.inert, true);
  assert.equal(f.calls.wordSeaVisibility.at(-1), false);
  f.cancel();
  assert.deepEqual(f.calls.position.slice(-3), [['restore'], ['refresh'], ['focus', 'One.json']]);
});

test('leaving the location, losing the workspace or picking a pane discards the desktop snapshot', () => {
  const folder = { id: 'notes', title: '笔记', parentTitle: '资料库' };
  const f = fixture({});
  f.home.update({ location: folder });
  f.home.setVisible(true);
  f.home.setDesktopPreview(true);
  f.home.setCover('One.json');
  f.home.update({});
  assert.equal(f.home.desktopFrame(), null);
  assert.equal(f.flushFrames(), 0);
  assert.equal(f.gallery.inert, false);

  f.home.setDesktopPreview(true);
  f.home.update({ workspaceUnavailable: '资料库暂不可用' });
  assert.equal(f.home.desktopFrame(), null);

  f.home.update({});
  f.home.setDesktopPreview(true);
  f.home.update({ paneTarget: '右窗格' });
  assert.equal(f.home.desktopFrame(), null);
  assert.equal(f.home.element.open, true);
});

test('the wall word sea can be toggled from the background wheel and pauses with the wall', () => {
  const f = fixture({});
  const command = () => f.calls.menus.at(-1).find(item => item.id === 'workbench-word-sea');
  f.home.setVisible(true);
  f.showGalleryMenu(0, 0);
  assert.equal(command().label, '关闭词海');
  command().action();
  f.showGalleryMenu(0, 0);
  assert.equal(command().label, '开启词海');
  f.home.update({ location: { id: 'notes', title: '笔记', parentTitle: '资料库' } });
  f.showGalleryMenu(0, 0);
  assert.equal(command().label, '开启词海');
  f.home.setVisible(false);
  assert.deepEqual(f.calls.wordSeaVisibility, [true, false]);
});

test('workbench search is available from the wall menu and shortcut without taking over pane selection', () => {
  const index = {};
  const f = fixture({ onSearch: () => index, onOpenSearchResult: async () => {} });
  f.home.setVisible(true);
  f.showGalleryMenu(0, 0);
  f.calls.menus.at(-1).find(item => item.label === '查找').action();
  const key = f.home.element.listeners.get('keydown');
  key({ key: 'K', ctrlKey: true, preventDefault() {} });
  assert.deepEqual(f.calls.searches, [index, index]);
  f.home.update({ paneTarget: '右侧' });
  f.showGalleryMenu(0, 0);
  assert.equal(f.calls.menus.at(-1).some(item => item.label === '查找'), false);
  key({ key: 'K', ctrlKey: true, preventDefault() {} });
  assert.deepEqual(f.calls.searches, [index, index]);
});

test('a wall word seeds the existing search and releases after navigation can begin', () => {
  const index = {};
  let source = index, released = 0;
  const f = fixture({ onSearch: () => source, onOpenSearchResult: async () => {} });
  const wheel = () => f.showWordMenu('回声', { x: 120, y: 40 }, () => { released++; });
  const find = () => f.calls.menus.at(-1).find(item => item.id === 'wall-word-search');
  f.home.setVisible(true);
  wheel();
  assert.equal(find().label, '在空间里找');
  assert.equal(f.calls.searches.length, 0);
  find().action();
  assert.deepEqual(f.calls.searches, [index]);
  assert.deepEqual(f.calls.searchOptions, [{ query: '回声' }]);
  assert.equal(f.calls.stoppedScrolling, 1);
  assert.equal(released, 1);

  source = undefined;
  wheel();
  find().action();
  assert.equal(released, 1);
  f.home.update({ paneTarget: '右侧' });
  wheel();
  assert.equal(find(), undefined);
});

test('the idea destination picker routes the current cover as an explicit choice', () => {
  const chart = { id: '01 课程/光学.json', title: '光学' };
  const actions = [];
  const f = fixture({
    onContinue: () => actions.push('continue'),
    onOpen: space => actions.push(space.id),
    onDismiss: () => actions.push('cancel'),
  });
  f.home.setVisible(true);
  f.home.update({ current: chart, spaces: [chart], choosingIdeaDestination: true });
  assert.equal(f.home.element.attributes.get('aria-label'), '选择写入空间');
  assert.notEqual(f.calls.scopes.at(-1).location, undefined);
  f.openCard(chart);
  f.showSpaceMenu(0, 0, f.gallery, chart, () => {});
  assert.deepEqual(f.calls.menus.at(-1).map(item => item.label), ['选用此空间']);
  f.cancel();
  f.home.update({ current: chart, spaces: [chart] });
  assert.equal(f.calls.scopes.at(-1).location, undefined);
  f.openCard(chart);
  assert.deepEqual(actions, [chart.id, 'cancel', 'continue']);
});

test('the wall offers saved positions on related covers and withholds them during pane picking', () => {
  let resumed = 0;
  const related = { id: '01.json', title: '一' };
  const unrelated = { id: '02.json', title: '二' };
  const model = { spaces: [related, unrelated], resumeSpaceIds: [related.id, 'vault:笔记.md'] };
  const f = fixture({ onResumePosition: () => { resumed++; } });
  const resumeAction = () => f.calls.menus.at(-1).find(item => item.label === '继续上次并排');
  f.home.update(model);
  f.showSpaceMenu(0, 0, f.gallery, related, () => {});
  resumeAction().action();
  f.showSpaceMenu(0, 0, f.gallery, unrelated, () => {});
  assert.equal(resumeAction(), undefined);
  f.showGalleryMenu(0, 0);
  resumeAction().action();
  f.home.update({ ...model, paneTarget: '右侧' });
  f.showGalleryMenu(0, 0);
  assert.equal(resumeAction(), undefined);
  f.showSpaceMenu(0, 0, f.gallery, related, () => {});
  assert.equal(resumeAction(), undefined);
  assert.equal(resumed, 2);
});

test('a route on a graph cover keeps the graph identity and painted anchor', () => {
  const calls = [];
  const graph = { id: '实验.json', title: '实验' };
  const note = { id: 'vault:实验.md', title: '实验', kind: 'resource' };
  const f = fixture({
    listReadingRoutes: id => id === graph.id ? [{ id: 'check', title: '沿依据复核' }] : [],
    onOpenReadingRoute: (space, route, anchor) => calls.push({ space, route, anchor }),
  });
  const routes = () => f.calls.menus.at(-1).find(item => item.label === '阅读路线');
  f.home.update({ spaces: [graph, note] });
  f.showSpaceMenu(0, 0, f.gallery, graph, () => {});
  routes().children[0].action();
  assert.deepEqual(calls, [{ space: graph, route: 'check', anchor: { id: graph.id } }]);
  f.showSpaceMenu(0, 0, f.gallery, note, () => {});
  assert.equal(routes(), undefined);
  f.home.update({ spaces: [graph], paneTarget: '右侧' });
  f.showSpaceMenu(0, 0, f.gallery, graph, () => {});
  assert.equal(routes(), undefined);
});

test('graph pages stay with the original card and are available by their saved titles', () => {
  const calls = [];
  const graph = { id: '课程/实验.json', title: '实验' };
  const other = { id: '手记/实验.json', title: '实验' };
  let customCover = true;
  const f = fixture({
    listGraphPrints: id => id === graph.id ? [{ id: 'setup', title: '仪器条件' }, { id: 'checks', title: '复核步骤' }] : [],
    onOpenGraphPrint: (space, page, trigger) => calls.push({ space, page, trigger }),
    hasPrintCover: id => id === graph.id && customCover,
    onRestoreAutomaticCover: space => { assert.equal(space, graph); customCover = false; },
  });
  const prints = () => f.calls.menus.at(-1).find(item => item.label === '图页');
  const restore = () => f.calls.menus.at(-1).find(item => item.label === '恢复自动封面');
  f.home.update({ spaces: [graph, other] });
  assert.deepEqual(f.calls.scopes.at(-1).cards, [graph, other]);
  f.showSpaceMenu(0, 0, f.gallery, graph, () => {});
  assert.deepEqual(prints().children.map(item => item.label), ['仪器条件', '复核步骤']);
  prints().children[1].action();
  assert.deepEqual(calls, [{ space: graph, page: 'checks', trigger: f.gallery }]);
  restore().action();
  f.showSpaceMenu(0, 0, f.gallery, graph, () => {});
  assert.equal(restore(), undefined);
  assert.equal(prints().children.length, 2);
  f.showSpaceMenu(0, 0, f.gallery, other, () => {});
  assert.equal(prints(), undefined);
  f.home.update({ spaces: [graph], paneTarget: '右侧' });
  f.showSpaceMenu(0, 0, f.gallery, graph, () => {});
  assert.equal(prints(), undefined);
});

test('a connected library opens inside the wall and each back action exits one level', () => {
  const library = { id: 'vault-space:', title: '资料库名称', kind: 'library' };
  const folder = { id: 'vault-space:课程', title: '课程', kind: 'folder' };
  const note = { id: 'vault:课程/笔记.md', title: '笔记', kind: 'resource' };
  const root = { spaces: [library], current: library };
  const libraryLevel = { spaces: [folder], location: { id: library.id, title: library.title, parentTitle: '主界面' } };
  const folderLevel = { spaces: [note], location: { id: folder.id, title: folder.title, parentTitle: library.title } };
  const stack = [root];
  const opened = [];
  const f = fixture({
    onContinue: () => assert.fail('a library is a navigation entry even with the same active id'),
    onOpen(space) {
      const level = space === library ? libraryLevel : space === folder ? folderLevel : null;
      if (level) { stack.push(level); f.home.update(level); }
      else opened.push(space.id);
    },
    onBack() { stack.pop(); f.home.update(stack[stack.length - 1]); },
    onDismiss: () => opened.push('canvas'),
  });
  f.home.update(root);
  f.home.setVisible(true);
  f.openCard(library);
  assert.equal(f.home.element.open, true);
  assert.equal(f.calls.scopes.at(-1).location, library.id);
  assert.equal(f.gallery.attributes.get('aria-label'), '浏览资料库名称');
  f.openCard(folder);
  const [back, visibleNote] = f.calls.scopes.at(-1).cards;
  assert.equal(back.title, '返回资料库名称');
  assert.equal(visibleNote, note);
  assert.equal(f.calls.fileTree.length, 0);
  f.showGalleryMenu(10, 20);
  f.calls.menus.at(-1).find(item => item.label === '文件树').action();
  assert.deepEqual(f.calls.fileTree.at(-1), [[note], undefined, true]);
  f.openCard(note);
  f.openCard(back);
  assert.equal(f.calls.scopes.at(-1).location, library.id);
  assert.equal(f.calls.fileTree.length, 1);
  assert.ok(f.calls.focus.includes(folder.id));
  f.cancel();
  assert.equal(f.calls.scopes.at(-1).location, undefined);
  assert.deepEqual(f.calls.scopes.at(-1).cards, [library]);
  f.cancel();
  assert.deepEqual(opened, [note.id, 'canvas']);
});

test('library and back cards expose navigation without file mutation actions', () => {
  const f = fixture({});
  for (const card of [
    { id: 'vault-space:', kind: 'library', title: '资料库' },
    { id: 'vault-space:项目', kind: 'folder', title: '项目' },
    { id: 'vault:项目/a.md', kind: 'resource', title: '笔记' },
    { id: 'back', back: true, title: '返回主界面' },
  ]) {
    f.showSpaceMenu(10, 20, f.gallery, card, () => {});
    assert.deepEqual(f.calls.menus.at(-1).map(item => item.label), [card.back ? card.title : '打开']);
  }
  f.showSpaceMenu(10, 20, f.gallery, { id: 'graph.json', title: '图' }, () => {});
  assert.deepEqual(f.calls.menus.at(-1).map(item => item.label), ['打开', '重命名', '创建副本', '删除']);
});

test('a pane picker opens the chosen card even when marked current, and Escape cancels inside a folder', () => {
  const graph = { id: 'graph.json', title: '图' };
  const calls = [];
  const f = fixture({
    onContinue: () => assert.fail('choose the pane even when the graph is already active'),
    onOpen: space => calls.push(space.id),
    onOpenBeside: space => calls.push(`beside:${space.id}`),
    onBack: () => assert.fail('Escape cancels the pane selection'),
    onDismiss: () => calls.push('cancel'),
  });
  f.home.update({ spaces: [graph], current: graph });
  f.showSpaceMenu(10, 20, f.gallery, graph, () => {});
  f.calls.menus.at(-1).find(item => item.label === '并排打开').action();
  f.home.update({
    spaces: [graph], current: graph, paneTarget: '右侧',
    location: { id: 'folder', title: '文件夹', parentTitle: '主界面' },
  });
  assert.equal(f.home.element.attributes.get('aria-label'), '为右侧选图');
  f.openCard(graph);
  f.showSpaceMenu(10, 20, f.gallery, graph, () => {});
  assert.deepEqual(f.calls.menus.at(-1).map(item => item.label), ['打开']);
  f.cancel();
  assert.deepEqual(calls, ['beside:graph.json', 'graph.json', 'cancel']);
});

test('direct capture opens the existing idea dialog from empty or populated home only', () => {
  const recorded = [];
  const f = fixture({ onRecord: initial => recorded.push(initial) });
  const button = f.home.element.children.find(child => child.className === 'ns-home-record');
  assert.equal(button.type, 'button');
  assert.equal(button.attributes.get('aria-label'), '记录一个想法');
  for (const spaces of [[], [{ id: 'example.json', title: '示例', example: true }]]) {
    f.home.update({ spaces });
    assert.equal(button.hidden, false);
    button.listeners.get('click')();
  }
  for (const model of [
    { location: { id: 'folder', title: '资料库', parentTitle: '主界面' } },
    { choosingIdeaDestination: true },
    { paneTarget: '右侧' },
    { workspaceUnavailable: '资料库不可用' },
  ]) {
    f.home.update(model);
    assert.equal(button.hidden, true);
    button.listeners.get('click')();
  }
  f.home.update({});
  f.home.setVisible(true);
  f.home.setDesktopPreview(true);
  assert.equal(button.hidden, true);
  button.listeners.get('click')();
  f.home.setDesktopPreview(false);
  assert.equal(button.hidden, false);
  button.listeners.get('click')();
  assert.deepEqual(recorded, [undefined, undefined, undefined]);
});
