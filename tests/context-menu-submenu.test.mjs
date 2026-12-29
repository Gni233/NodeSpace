import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const toModuleUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;

async function loadMenuTree() {
  const source = await readFile(path.join(root, 'src', 'ui-contextmenu.ts'), 'utf8');
  const orderSource = await readFile(path.join(root, 'src', 'context-wheel-order.ts'), 'utf8');
  const compilerOptions = { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 };
  const orderUrl = toModuleUrl(ts.transpileModule(orderSource, { compilerOptions }).outputText);
  const sharedStateStub = 'export const sharedState = {};';
  const layoutConstantsStub = 'export const Z_CONTEXT_MENU = 1; export const V = (_name, fallback) => fallback;';
  const moduleSource = source
    .replace("import './node-context-wheel.css';", '')
    .replace("from './context-wheel-order'", `from "${orderUrl}"`)
    .replace('from "./shared-state"', `from "${toModuleUrl(sharedStateStub)}"`)
    .replace('from "./layout-constants"', `from "${toModuleUrl(layoutConstantsStub)}"`);
  const output = ts.transpileModule(
    `${moduleSource}\nexport { sharedState };`,
    { compilerOptions },
  ).outputText;
  return import(toModuleUrl(output));
}

const contextMenu = await loadMenuTree();

function fakeMenu(inside) {
  return {
    removed: 0,
    contains(target) { return target === inside; },
    remove() { this.removed += 1; },
  };
}

test('context-menu tree owns root and submenu lifecycle as one unit', () => {
  const rootTarget = {};
  const submenuTarget = {};
  const rootMenu = fakeMenu(rootTarget);
  const submenu = fakeMenu(submenuTarget);
  const menus = new contextMenu.ContextMenuTree();

  menus.register(rootMenu);
  menus.register(submenu);
  assert.equal(menus.size, 2);
  assert.equal(menus.contains(rootTarget), true);
  assert.equal(menus.contains(submenuTarget), true);
  assert.equal(menus.contains({}), false);

  // Reopening a submenu removes the prior submenu while retaining the root.
  menus.closeAllExcept(rootMenu);
  assert.equal(submenu.removed, 1);
  assert.equal(rootMenu.removed, 0);
  assert.equal(menus.size, 1);

  const reopenedSubmenu = fakeMenu({});
  menus.register(reopenedSubmenu);
  menus.closeAll();
  assert.equal(rootMenu.removed, 1);
  assert.equal(reopenedSubmenu.removed, 1);
  assert.equal(menus.size, 0);
});

test('context menu routes all outside handling through the menu tree', async () => {
  const source = await readFile(path.join(root, 'src', 'ui-contextmenu.ts'), 'utf8');

  assert.match(source, /const openMenus = new ContextMenuTree<HTMLElement>\(\);/);
  assert.match(source, /function removeContextMenu\(\) \{[\s\S]*?openMenus\.closeAll\(\);/);
  assert.match(source, /function dismissOutsideMenu\([^)]*\) \{[\s\S]*?openMenus\.contains\(target as Node \| null\)/);
  assert.match(source, /function onDocPointerDown\([^)]*\) \{\s*dismissOutsideMenu\(e\.target\);/);
  assert.match(source, /function onDocTouchStart\([^)]*\) \{\s*dismissOutsideMenu\(e\.target\);/);
  assert.match(source, /openMenus\.closeAllExcept\(menu\);\s*container\.appendChild\(sub\);\s*openMenus\.register\(sub\);/);
  assert.match(source, /item\.action\?\.\(\);\s*removeContextMenu\(\);/);
  assert.doesNotMatch(source, /onSubClose/);
  assert.match(source, /if \(currentMenu !== menu\) return;/);
});

test('node wheel keeps its concentric fans, supports drag ordering, and restores scoped preferences', t => {
  const document = { listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; }, removeEventListener(type) { delete this.listeners[type]; } };
  const window = { ...document, listeners: {}, innerWidth: 800, innerHeight: 600,
    getComputedStyle: () => ({ getPropertyValue: name => window.innerWidth === 390 && name === '--fg-wheel-safe-right' ? '26px' : '' }),
  };
  let hitTarget = null;
  document.elementFromPoint = () => hitTarget;
  class Element {
    children = [];
    className = '';
    dataset = {};
    attributes = {};
    listeners = {};
    style = { setProperty(name, value) { this[name] = value; } };
    classList = { add: value => { this.className += ` ${value}`; }, toggle: (value, enabled) => { if (enabled) this.classList.add(value); } };
    offsetWidth = 160;
    offsetHeight = 100;
    appendChild(child) { this.children.push(child); child.parent = this; }
    contains(target) { return this === target || this.children.some(child => child.contains(target)); }
    remove() {
      this.parent.children = this.parent.children.filter(child => child !== this);
      this.parent = null;
      if (this.contains(document.activeElement)) document.activeElement = document.body;
    }
    get isConnected() { return this === document.body || !!this.parent?.isConnected; }
    closest(selector) { return this.className.split(' ').includes(selector.slice(1)) ? this : this.parent?.closest(selector) ?? null; }
    setAttribute(name, value) { this.attributes[name] = value; }
    getAttribute(name) { return this.attributes[name]; }
    addEventListener(type, listener) { this.listeners[type] = listener; }
    focus() { document.activeElement = this; }
    click(detail = 0, pointerType) { this.onclick?.({ detail, pointerType }); }
  }
  document.body = new Element();
  document.createElement = () => new Element();
  const timers = new Map();
  let nextTimer = 0;
  const setTimeout = (callback, delay) => {
    const id = ++nextTimer;
    if (delay === 0) callback();
    else timers.set(id, callback);
    return id;
  };
  const clearTimeout = id => timers.delete(id);
  const frames = new Map();
  const requestAnimationFrame = callback => { const id = ++nextTimer; frames.set(id, callback); return id; };
  const cancelAnimationFrame = id => frames.delete(id);
  const runFrames = () => { for (const [id, callback] of [...frames]) { frames.delete(id); callback(); } };
  const runHover = () => {
    for (const [id, callback] of [...timers]) {
      timers.delete(id);
      callback();
    }
  };
  const menuStorage = new Map();
  const localStorage = { getItem: key => menuStorage.get(key), setItem: (key, value) => menuStorage.set(key, value) };
  const globals = { document, window, HTMLElement: Element, setTimeout, clearTimeout, requestAnimationFrame, cancelAnimationFrame, localStorage };
  const previous = Object.fromEntries(Object.keys(globals).map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  t.after(() => {
    contextMenu.closeContextMenu();
    delete contextMenu.sharedState.clearSelection;
    for (const [name, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });

  const container = new Element();
  document.body.appendChild(container);
  container.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600 });
  const opener = new Element();
  opener.focus();
  const calls = [];
  let focusWhenInvoked;
  const action = label => ({ label, action: () => { focusWhenInvoked = document.activeElement; calls.push(label); } });
  const commands = ['edit', 'child', 'link', 'pin'].map(icon => ({
    icon,
    item: icon === 'link' ? { label: icon, children: [action('链接动作')] } : action(icon),
  }));
  const remaining = [
    action('duplicate'),
    { label: '共享到', children: [{ label: '笔记', children: [action('图 A')] }] },
    ...['折叠', '展开', '移动', '重命名', '标记', '删除'].map(action),
  ];
  const fallbackItems = [...commands.map(command => command.item), ...remaining];
  const open = options => contextMenu.showContextWheel(container, 795, 590, commands, remaining, fallbackItems, options);
  const press = (menu, key) => menu.listeners.keydown({ key, stopPropagation() {}, preventDefault() {} });
  const pointer = { pointerType: 'mouse', clientX: 600, clientY: 420 };
  const label = button => button.children[0]?.children.at(-1)?.textContent;
  const wedge = (ring, text) => {
    const button = ring.children.find(button => label(button) === text);
    assert.ok(button, `Expected a wedge for ${text}`);
    return button;
  };
  const assertGlassMatchesSectors = ring => {
    const sectors = ring.children.map(button => button.style['--fg-wheel-sector'].slice(6, -2));
    assert.equal(ring.style['--fg-wheel-glass'], `path("${sectors.join(' ')}")`);
  };

  open();
  const [wheel] = container.children;
  const [initial] = wheel.children;
  assert.equal(wheel.className, 'fg-node-wheel');
  assert.equal(wheel.style.left, '645px');
  assert.equal(wheel.style.top, '445px');
  assert.equal(initial.children.length, 5);
  assert.equal(document.activeElement, initial.children[0]);
  assert.ok(initial.children.every(button => /^path\("M .* A 146 146 .* L .* A 52 52 .* Z"\)$/.test(button.style['--fg-wheel-sector'])));
  assertGlassMatchesSectors(initial);
  press(wheel, 'ArrowRight');
  assert.notEqual(document.activeElement, initial.children[0]);
  press(wheel, 'End');
  assert.equal(label(document.activeElement), '更多');
  assert.notEqual(document.activeElement.style['--fg-wheel-y'], '0px');
  press(wheel, 'Home');
  assert.equal(document.activeElement, initial.children[0]);
  initial.children[0].listeners.pointerenter(pointer);
  runHover();
  assert.deepEqual(calls, []);
  initial.children[0].click();
  assert.deepEqual(calls, ['edit']);
  assert.equal(container.children.length, 0);

  open();
  const [expanded] = container.children;
  const [primary] = expanded.children;
  const more = wedge(primary, '更多');
  more.listeners.pointerenter(pointer);
  more.listeners.pointerleave();
  runHover();
  assert.equal(expanded.children.length, 1);
  more.listeners.pointerenter(pointer);
  runHover();
  more.listeners.pointerleave();
  const [retainedPrimary, second] = expanded.children;
  assert.equal(retainedPrimary, primary);
  assert.equal(more.getAttribute('aria-expanded'), 'true');
  assert.equal(second.children.length, remaining.length);
  assert.deepEqual(second.children.map(label), remaining.map(item => item.label));
  assert.equal(label(document.activeElement), 'edit');
  assert.ok(second.children.every(button => / A 153 153 /.test(button.style['--fg-wheel-sector'])));
  assertGlassMatchesSectors(second);
  assert.notEqual(expanded.style.top, '445px');
  wedge(second, '共享到').listeners.pointerenter(pointer);
  runHover();
  assert.equal(expanded.children.length, 2);
  wedge(second, '共享到').click();
  assert.equal(label(document.activeElement), '笔记');
  document.activeElement.click();
  assert.equal(expanded.children.length, 4);
  assert.equal(label(document.activeElement), '图 A');
  press(expanded, 'Escape');
  assert.equal(label(document.activeElement), '笔记');
  press(expanded, 'Backspace');
  assert.equal(label(document.activeElement), '共享到');
  press(expanded, 'Escape');
  assert.equal(label(document.activeElement), '更多');
  press(expanded, 'Escape');
  assert.equal(container.children.length, 0);
  assert.equal(document.activeElement, opener);

  let mixedDismissals = 0;
  open({ onDismiss: () => { mixedDismissals++; } });
  const [mixedWheel] = container.children;
  const [mixedRoot] = mixedWheel.children;
  wedge(mixedRoot, '更多').click();
  wedge(mixedWheel.children[1], '共享到').click();
  document.activeElement.click();
  assert.equal(label(document.activeElement), '图 A');
  const otherBranch = wedge(mixedRoot, 'link');
  otherBranch.listeners.pointerenter(pointer);
  runHover();
  assert.equal(mixedWheel.children.length, 2);
  assert.equal(otherBranch.getAttribute('aria-expanded'), 'true');
  assert.ok(document.activeElement === otherBranch, 'Hovering a new branch keeps focus in the wheel');
  press(mixedWheel, 'Escape');
  assert.equal(mixedWheel.children.length, 1);
  assert.equal(document.activeElement, otherBranch);
  assert.equal(mixedDismissals, 0);
  press(mixedWheel, 'Home');
  assert.equal(label(document.activeElement), 'edit');
  press(mixedWheel, 'Escape');
  assert.equal(document.activeElement, opener);
  assert.equal(mixedDismissals, 1);
  contextMenu.closeContextMenu();
  assert.equal(mixedDismissals, 1);

  window.innerWidth = 390;
  let selectionClears = 0;
  contextMenu.sharedState.clearSelection = () => { selectionClears++; };
  open({ label: '空间操作', returnFocus: () => opener, clearSelection: false });
  const [compactWheel] = container.children;
  assert.equal(compactWheel.className, 'fg-node-wheel');
  assert.equal(compactWheel.getAttribute('aria-label'), '空间操作');
  const diameter = parseFloat(compactWheel.children[0].style['--fg-wheel-diameter']);
  assert.ok(parseFloat(compactWheel.style.left) + diameter / 2 <= 390 - 26 - 8);
  const compactMore = wedge(compactWheel.children[0], '更多');
  const finger = { button: 0, buttons: 1, pointerType: 'touch', isPrimary: true, pointerId: 4, clientX: 160, clientY: 320 };
  const pressFinger = button => {
    window.listeners.pointerdown?.(finger);
    button.listeners.pointerdown(finger);
  };
  const liftFinger = (button, event = finger) => {
    window.listeners.pointerup?.(event);
    button.listeners.pointerup(event);
  };
  const tap = button => {
    hitTarget = button;
    pressFinger(button);
    liftFinger(button);
    button.click(1, 'touch');
  };
  compactMore.click(1, 'touch');
  assert.equal(compactWheel.children.length, 1);
  tap(compactMore);
  assert.equal(compactWheel.children.length, 2);
  assert.equal(compactMore.getAttribute('aria-expanded'), 'true');
  pressFinger(compactMore);
  window.listeners.pointercancel(finger);
  compactMore.listeners.pointercancel();
  liftFinger(compactMore);
  assert.equal(compactWheel.children.length, 2);
  pressFinger(compactMore);
  liftFinger(compactMore, { ...finger, clientX: finger.clientX + 15 });
  compactMore.click(1);
  assert.equal(compactWheel.children.length, 2);
  tap(compactMore);
  assert.equal(compactWheel.children.length, 1);
  assert.equal(compactMore.getAttribute('aria-expanded'), 'false');
  const beforeEdit = calls.length;
  tap(wedge(compactWheel.children[0], 'edit'));
  assert.equal(calls.length, beforeEdit + 1);
  assert.equal(container.children.length, 0);
  let swallowed = false;
  window.listeners.click({ ...finger, detail: 1, preventDefault() { swallowed = true; }, stopImmediatePropagation() {} });
  assert.equal(swallowed, true);
  assert.equal(window.listeners.click, undefined);

  open({ clearSelection: false });
  tap(wedge(container.children[0].children[0], 'edit'));
  assert.equal(typeof window.listeners.click, 'function');
  window.listeners.pointerdown(finger);
  assert.equal(window.listeners.click, undefined);

  window.innerWidth = 200;
  open({ label: '空间操作', returnFocus: () => opener, clearSelection: false });
  const [fallback] = container.children;
  assert.match(fallback.className, /fg-context-menu/);
  assert.equal(fallback.getAttribute('aria-label'), '空间操作');
  assert.equal(fallback.children.length, fallbackItems.length);
  document.listeners.pointerdown({ target: document.body });
  assert.equal(container.children.length, 0);
  assert.equal(document.activeElement, opener);
  assert.equal(selectionClears, 0);

  window.innerWidth = 800;
  open({ label: '空间操作', returnFocus: opener, clearSelection: false, onDismiss: () => { mixedDismissals++; } });
  container.children[0].children[0].children[0].click();
  assert.equal(focusWhenInvoked, opener);
  assert.equal(selectionClears, 0);
  assert.equal(mixedDismissals, 1);

  open({ onDismiss: () => { mixedDismissals++; } });
  document.listeners.pointerdown({ target: document.body });
  assert.equal(mixedDismissals, 2);
  open({ onDismiss: () => { mixedDismissals++; } });
  contextMenu.closeContextMenu();
  assert.equal(mixedDismissals, 3);

  const selectionCanvas = new Element();
  selectionCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: window.innerWidth - 5, bottom: window.innerHeight });
  open({ label: '选区操作', selectionCanvas, returnFocus: opener });
  const [selectionWheel] = container.children;
  const selectionFocus = document.activeElement;
  const clearCount = selectionClears;
  contextMenu.closeContextMenuForCanvasGesture(selectionCanvas);
  document.listeners.pointerdown({ target: selectionCanvas });
  document.listeners.touchstart({ target: selectionCanvas });
  assert.equal(container.children[0], selectionWheel);
  assert.equal(selectionClears, clearCount);
  window.innerWidth = 390;
  window.innerHeight = 840;
  window.listeners.resize();
  window.listeners.resize();
  assert.equal(frames.size, 1);
  runFrames();
  assert.equal(container.children[0], selectionWheel);
  assert.ok(parseFloat(selectionWheel.style.left) + 146 < 390 - 26);
  assert.equal(document.activeElement, selectionFocus);
  document.listeners.pointerdown({ target: document.body });
  assert.equal(container.children.length, 0);
  assert.equal(selectionClears, clearCount);
  assert.equal(window.listeners.resize, undefined);
  open({ label: '选区操作', selectionCanvas, returnFocus: opener });
  press(container.children[0], 'Escape');
  assert.equal(selectionClears, clearCount + 1);
  window.innerWidth = 800;
  window.innerHeight = 600;

  const actions = Array.from({ length: 9 }, (_, index) => action(`动作 ${index + 1}`));
  const swatchAction = { ...actions[8], icon: 'color', swatch: '#4477aa' };
  actions[8] = swatchAction;
  contextMenu.showActionWheel(container, 300, 300, actions);
  const [actionWheel] = container.children;
  const [actionRing] = actionWheel.children;
  assert.deepEqual(actionRing.children.map(label), [...actions.slice(0, 6).map(item => item.label), '更多']);
  wedge(actionRing, '更多').click();
  const [swatch] = wedge(actionWheel.children[1], '动作 9').children[0].children;
  assert.equal(swatch.style['--fg-menu-swatch-color'], '#4477aa');

  window.innerWidth = 200;
  contextMenu.showActionWheel(container, 300, 300, [swatchAction]);
  const [fallbackSwatch] = container.children[0].children[0].children;
  assert.equal(fallbackSwatch.style['--fg-menu-swatch-color'], '#4477aa');

  window.innerWidth = 800;
  contextMenu.showActionWheel(container, 300, 300, [{ label: '只读来源', disabled: true }]);
  assert.match(container.children[0].className, /fg-context-menu/);

  const reorderItems = [action('编辑 (6)'), action('固定'), { label: '分类', children: [] }];
  const openReorder = label => contextMenu.showActionWheel(container, 300, 300, reorderItems, { label });
  const currentWheel = () => container.children[0];
  const primaryRing = () => currentWheel().children[0];
  const labels = () => primaryRing().children.map(label);
  const center = wheel => [parseFloat(wheel.style.left), parseFloat(wheel.style.top)];
  const at = (wheel, button, scale = 1) => button
    ? center(wheel).map((value, index) => value + parseFloat(button.style[index ? '--fg-wheel-y' : '--fg-wheel-x']) * scale)
    : center(wheel);
  const dragEvent = ([clientX, clientY], buttons = 1, pointerType = 'mouse') => ({
    clientX, clientY, buttons, button: 0, isPrimary: true, pointerId: 1, pointerType, preventDefault() {}, stopPropagation() {},
  });
  const startDrag = (source, target, scale, pointerType) => {
    const wheel = currentWheel();
    const begin = dragEvent(at(wheel, source), 1, pointerType);
    window.listeners.pointerdown?.(begin);
    source.listeners.pointerdown(begin);
    hitTarget = target;
    const end = at(wheel, target, scale);
    window.listeners.pointermove(dragEvent(end, 1, pointerType));
    return end;
  };
  const drop = (source, target, scale, pointerType) => {
    const end = startDrag(source, target, scale, pointerType);
    window.listeners.pointerup(dragEvent(end, 0, pointerType));
  };
  const actionsBeforeDrag = [...calls];
  openReorder('测试轮盘 · 图 A');
  assert.equal(contextMenu.hasOpenContextMenu(), true);
  assert.deepEqual(labels(), ['编辑 (6)', '固定', '分类']);
  drop(wedge(primaryRing(), '固定'), wedge(primaryRing(), '编辑 (6)'));
  assert.deepEqual(labels(), ['固定', '编辑 (6)', '分类']);
  let preventedClick = false;
  currentWheel().listeners.click({ detail: 1, stopPropagation() {}, preventDefault() { preventedClick = true; } });
  assert.equal(preventedClick, true);
  assert.deepEqual(calls, actionsBeforeDrag);

  contextMenu.closeContextMenu();
  assert.equal(contextMenu.hasOpenContextMenu(), false);
  reorderItems[0].label = '编辑 (7)';
  openReorder('测试轮盘 · 图 B');
  assert.deepEqual(labels(), ['固定', '编辑 (7)', '分类']);
  assert.equal(wedge(primaryRing(), '分类').disabled, true);
  drop(wedge(primaryRing(), '编辑 (7)'), wedge(primaryRing(), '分类'), 1.35);
  assert.deepEqual(labels(), ['固定', '分类']);
  assert.equal(wedge(primaryRing(), '分类').disabled, false);
  assert.equal(currentWheel().children[1].children.map(label).join(), '编辑 (7)');

  drop(wedge(currentWheel().children[1], '编辑 (7)'), null);
  assert.deepEqual(labels(), ['固定', '分类', '编辑 (7)']);
  assert.equal(wedge(primaryRing(), '分类').disabled, true);
  assert.equal(currentWheel().children.length, 1);

  startDrag(wedge(primaryRing(), '编辑 (7)'), wedge(primaryRing(), '固定'));
  assert.equal(currentWheel().children.length, 2);
  window.listeners.blur();
  assert.equal(window.listeners.pointerup, undefined);
  assert.equal(currentWheel().children.length, 1);
  assert.deepEqual(labels(), ['固定', '分类', '编辑 (7)']);
  const end = startDrag(wedge(primaryRing(), '编辑 (7)'), wedge(primaryRing(), '固定'));
  window.listeners.pointermove(dragEvent(end, 0));
  assert.equal(window.listeners.pointerup, undefined);

  openReorder('独立轮盘');
  assert.deepEqual(labels(), ['编辑 (7)', '固定', '分类']);
  openReorder('测试轮盘 · 图 C');
  assert.deepEqual(labels(), ['固定', '分类', '编辑 (7)']);
  assert.deepEqual(calls, actionsBeforeDrag);

  openReorder('触控轮盘');
  const entry = wedge(primaryRing(), '编辑 (7)');
  const branch = wedge(primaryRing(), '分类');
  startDrag(entry, branch, 1.35, 'touch');
  window.listeners.pointerdown({ pointerId: 2, pointerType: 'touch' });
  assert.equal(window.listeners.pointerup, undefined);
  assert.deepEqual(labels(), ['编辑 (7)', '固定', '分类']);
  assert.deepEqual(calls, actionsBeforeDrag);
  drop(entry, branch, 1.35, 'touch');
  assert.equal(label(currentWheel().children[1].children[0]), '编辑 (7)');
  drop(wedge(currentWheel().children[1], '编辑 (7)'), null, 1, 'touch');
  assert.deepEqual(labels(), ['固定', '分类', '编辑 (7)']);
  assert.deepEqual(calls, actionsBeforeDrag);
});
