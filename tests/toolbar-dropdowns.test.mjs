import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mainPath = path.join(root, 'src', 'main.ts');
const indexPath = path.join(root, 'index.html');
const workspacePath = path.join(root, 'src', 'workspace-ui.css');

async function importToolbarHelper() {
  const source = await readFile(path.join(root, 'src', 'toolbar-dropdowns.ts'), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}

class FakeClassList {
  names = new Set();
  toggle(name, force) {
    if (force) this.names.add(name);
    else this.names.delete(name);
  }
  contains(name) { return this.names.has(name); }
}

class FakeSummary {
  classList = new FakeClassList();
  attributes = new Map();
  focused = false;
  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  focus() { this.focused = true; }
}

class FakeDetails extends EventTarget {
  open = false;
  constructor(summary) {
    super();
    this.summary = summary;
  }
  contains(target) { return target === this || target === this.summary; }
  toggle(open) {
    this.open = open;
    this.dispatchEvent(new Event('toggle'));
  }
}

class FakeEventRoot {
  listeners = new Map();
  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) ?? new Set();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }
  removeEventListener(type, listener) { this.listeners.get(type)?.delete(listener); }
  emit(type, target, key = '') {
    const event = {
      type,
      target,
      key,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
    };
    for (const listener of this.listeners.get(type) ?? []) listener(event);
    return event;
  }
}

function makePanel() {
  const summary = new FakeSummary();
  return { details: new FakeDetails(summary), summary };
}

test('toolbar dropdown manager synchronizes exclusivity, active state, and aria', async () => {
  const { setupToolbarDropdowns } = await importToolbarHelper();
  const eventRoot = new FakeEventRoot();
  const panels = [makePanel(), makePanel(), makePanel()];
  setupToolbarDropdowns(panels, {}, eventRoot);

  for (const panel of panels) {
    assert.equal(panel.summary.getAttribute('aria-expanded'), 'false');
    assert.equal(panel.summary.classList.contains('is-active'), false);
  }

  panels[0].details.toggle(true);
  assert.equal(panels[0].summary.getAttribute('aria-expanded'), 'true');
  assert.equal(panels[0].summary.classList.contains('is-active'), true);

  panels[1].details.toggle(true);
  assert.equal(panels[0].details.open, false);
  assert.equal(panels[0].summary.getAttribute('aria-expanded'), 'false');
  assert.equal(panels[0].summary.classList.contains('is-active'), false);
  assert.equal(panels[1].details.open, true);
  assert.equal(panels[1].summary.classList.contains('is-active'), true);

  panels[1].details.toggle(false);
  assert.equal(panels[1].summary.getAttribute('aria-expanded'), 'false');
  assert.equal(panels[1].summary.classList.contains('is-active'), false);
});

test('outside pointer and touch close panels while Escape restores summary focus', async () => {
  const { setupToolbarDropdowns } = await importToolbarHelper();
  const eventRoot = new FakeEventRoot();
  const panels = [makePanel(), makePanel(), makePanel()];
  const dispose = setupToolbarDropdowns(panels, {}, eventRoot);

  panels[0].details.toggle(true);
  eventRoot.emit('pointerdown', panels[0].summary);
  assert.equal(panels[0].details.open, true, 'inside pointer must not close its panel');
  eventRoot.emit('pointerdown', {});
  assert.equal(panels[0].details.open, false);

  panels[1].details.toggle(true);
  eventRoot.emit('touchstart', {});
  assert.equal(panels[1].details.open, false);

  panels[2].details.toggle(true);
  const escape = eventRoot.emit('keydown', eventRoot, 'Escape');
  assert.equal(escape.defaultPrevented, true);
  assert.equal(panels[2].details.open, false);
  assert.equal(panels[2].summary.getAttribute('aria-expanded'), 'false');
  assert.equal(panels[2].summary.classList.contains('is-active'), false);
  assert.equal(panels[2].summary.focused, true);

  dispose();
  assert.equal([...eventRoot.listeners.values()].every(listeners => listeners.size === 0), true);
});

test('wide toolbar popovers clamp to both viewport edges', async () => {
  const { calculateToolbarPopoverPosition } = await importToolbarHelper();
  const viewport = { left: 8, top: 8, right: 1192, bottom: 792 };
  const place = (trigger, width, align) =>
    calculateToolbarPopoverPosition({ trigger, width, align, viewport, height: 350, dockBottom: 40 });

  assert.deepEqual(place({ left: 20, right: 80 }, 360, 'end'), { left: 8, top: 46, width: 360, room: 746 });
  assert.deepEqual(place({ left: 1100, right: 1180 }, 360, 'start'), { left: 832, top: 46, width: 360, room: 746 });
  assert.deepEqual(place({ left: 200, right: 280 }, 1184, 'end'), { left: 8, top: 46, width: 1184, room: 746 });
});

test('a toolbar popover stays with the focused pane and makes room for the node inspector', async () => {
  const { calculateToolbarPopoverPosition } = await importToolbarHelper();
  const viewport = { left: 8, top: 8, right: 1192, bottom: 792 };
  const place = (pane, obstacles) => calculateToolbarPopoverPosition({
    trigger: { left: 950, right: 992 }, dockBottom: 44, width: 360, height: 400, align: 'end', viewport, pane, obstacles,
  });
  const left = place({ left: 0, right: 600 });
  assert.equal(left.left + left.width, 592);
  const right = place({ left: 600, right: 1200 }, [{ left: 1010, right: 1190, top: 46, bottom: 560 }]);
  assert.ok(right.left >= 608 && right.left + right.width <= 1002);
  assert.equal(right.top, 50);
  const narrow = place({ left: 0, right: 240 });
  assert.equal(narrow.width, 360);
  const besideInspector = calculateToolbarPopoverPosition({
    trigger: { left: 950, right: 992 }, dockBottom: 44, width: 620, height: 320, align: 'end', viewport,
    pane: { left: 600, right: 1200 }, obstacles: [{ left: 880, right: 1190, top: 112, bottom: 695 }],
  });
  assert.deepEqual(besideInspector, { left: 608, top: 50, width: 264, room: 742 });
});

test('an editing toolbar popover uses only the visible viewport and can move above the dock edge', async () => {
  const { calculateToolbarPopoverPosition } = await importToolbarHelper();
  const viewport = { left: 16, top: 104, right: 316, bottom: 328 };
  const position = calculateToolbarPopoverPosition({
    trigger: { left: 250, right: 306 }, dockBottom: 156, width: 360, height: 400, viewport, editing: true,
  });
  assert.deepEqual(position, { left: 16, top: 104, width: 300, room: 224 });
});

test('toolbar fitting reserves space for More and keeps the highest priority controls within the measured row', async () => {
  const source = await readFile(path.join(root, 'src', 'toolbar-overflow.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  const { fitToolbarItems, minimumToolbarRoom } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  const entries = [
    { id: 'record', width: 58, priority: 0 }, { id: 'relations', width: 44, priority: 3 },
    { id: 'tools', width: 44, priority: 1 }, { id: 'view', width: 44, priority: 2 },
    { id: 'appearance', width: 44, priority: 4 }, { id: 'split', width: 44, priority: 5 },
  ];
  const visible = (available, items = entries) => [...fitToolbarItems(items, available, 10, 2, 44)].map(entry => entry.id);
  assert.deepEqual(visible(298), entries.map(entry => entry.id));
  assert.deepEqual(visible(252), ['record', 'tools', 'view', 'relations']);
  assert.deepEqual(visible(146), ['record']);
  assert.deepEqual(visible(54), []);
  assert.deepEqual(visible(196, entries.slice(2)), ['tools', 'view', 'appearance', 'split']);

  const minimum = items => minimumToolbarRoom(items, 10, 2, 44);
  assert.equal(minimum(entries), 114);
  assert.ok(!visible(113).includes('record'));
  assert.deepEqual(visible(minimum(entries)), ['record']);
  assert.deepEqual(visible(minimum(entries.slice(2)), entries.slice(2)), ['tools']);
  assert.equal(minimum(entries.slice(0, 1)), 68);
  assert.equal(minimum([]), 0);
});

test('toolbar reserves the native window buttons before observing the narrowed row', async () => {
  const source = (await readFile(path.join(root, 'src', 'toolbar-overflow.ts'), 'utf8')).replace(/^export /gm, '');
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  class Element {
    classList = new FakeClassList();
    children = [];
    hidden = false;
    constructor(width) {
      this.width = width;
      this.classList.remove = name => this.classList.toggle(name, false);
      this.classList.add = name => this.classList.toggle(name, true);
    }
    append(...children) { this.children.push(...children); }
    setAttribute() {}
    removeAttribute() {}
    getAttribute() { return null; }
    getBoundingClientRect() { return { width: this.width }; }
  }
  const window = new EventTarget();
  const getComputedStyle = element => ({ columnGap: element === shell ? '4px' : '2px',
    paddingLeft: '4px', paddingRight: '4px', borderLeftWidth: '1px', borderRightWidth: '1px' });
  const document = { createElement: () => new Element(44), activeElement: null };
  const shell = new Element(218), nav = new Element(100), row = new Element(0);
  const entries = [58, 44, 44, 44, 44, 44].map((width, priority) => ({ element: new Element(width), priority }));
  let measureLater, canceled = 0;
  class Observer {
    constructor(callback) { measureLater ??= callback; }
    observe() {}
    disconnect() {}
  }
  const create = new Function('env', `const { document, window, HTMLDetailsElement, HTMLButtonElement, getComputedStyle,
    ResizeObserver, MutationObserver, requestAnimationFrame, cancelAnimationFrame } = env;
    ${js}\nreturn createToolbarOverflow;`)({ document, window, HTMLDetailsElement: class {}, HTMLButtonElement: Element, getComputedStyle,
    ResizeObserver: Observer, MutationObserver: Observer, requestAnimationFrame: () => 1, cancelAnimationFrame: () => { canceled++; } });
  const overflow = create(shell, nav, row, entries);
  const direct = () => entries.filter(({ element }) => !element.classList.contains('is-toolbar-overflowed')).map(({ priority }) => priority);
  assert.deepEqual(direct(), [0]);
  shell.width = 426;
  window.dispatchEvent(new Event('resize'));
  assert.deepEqual(direct(), [0, 1, 2, 3, 4, 5]);

  shell.width = 218;
  measureLater();
  window.dispatchEvent(new Event('resize'));
  assert.equal(canceled, 1);
  assert.deepEqual(direct(), [0]);
  overflow.destroy();
  shell.width = 426;
  window.dispatchEvent(new Event('resize'));
  assert.deepEqual(direct(), [0]);
});

test('a dropdown replaces its old position before the next frame in a narrow toolbar', async t => {
  const { setupToolbarDropdowns } = await importToolbarHelper();
  const eventRoot = new FakeEventRoot();
  const frames = [];
  const viewport = Object.assign(new FakeEventRoot(), {
    innerWidth: 360, innerHeight: 720,
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
  });
  const originalWindow = globalThis.window;
  const originalFrame = globalThis.requestAnimationFrame;
  const OriginalMutationObserver = globalThis.MutationObserver;
  let observeOpen;
  let observed;
  let disconnected = false;
  globalThis.window = viewport;
  globalThis.requestAnimationFrame = callback => frames.push(callback);
  globalThis.MutationObserver = class {
    constructor(callback) { observeOpen = callback; }
    observe(target, options) { observed = { target, options }; }
    disconnect() { disconnected = true; }
  };
  t.after(() => {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    if (originalFrame === undefined) delete globalThis.requestAnimationFrame;
    else globalThis.requestAnimationFrame = originalFrame;
    if (OriginalMutationObserver === undefined) delete globalThis.MutationObserver;
    else globalThis.MutationObserver = OriginalMutationObserver;
  });
  const panel = makePanel();
  const properties = new Map();
  panel.summary.getBoundingClientRect = () => ({ left: 278, right: 350, bottom: 58 });
  const overflow = new FakeSummary();
  overflow.getBoundingClientRect = () => ({ left: 139, right: 185, bottom: 60 });
  panel.anchor = () => overflow;
  panel.details.parentElement = { getBoundingClientRect: () => ({ bottom: 98 }) };
  panel.popover = Object.assign(new FakeEventRoot(), {
    offsetWidth: 330, offsetHeight: 420, clientHeight: 418, scrollHeight: 420,
    contains: () => false,
    getBoundingClientRect: () => ({ width: 320 }),
    style: { left: '700px', setProperty: (name, value) => properties.set(name, value), removeProperty: name => properties.delete(name) },
  });
  const dispose = setupToolbarDropdowns([panel], {}, eventRoot);
  assert.deepEqual(observed, { target: panel.details, options: { attributes: true, attributeFilter: ['open'] } });
  panel.details.open = true;
  observeOpen([{ target: panel.details }]);
  assert.equal(frames.length, 0);
  assert.equal(panel.popover.style.left, '22px');
  assert.equal(properties.get('--fg-toolbar-popover-top'), '104px');
  eventRoot.emit('keydown', overflow, 'Escape');
  assert.equal(overflow.focused, true);
  assert.equal(panel.summary.focused, false);
  dispose();
  assert.equal(disconnected, true);
});

test('all four canvas dropdowns use the same text-only chrome in the primary toolbar', async () => {
  const source = await readFile(mainPath, 'utf8');

  assert.match(source, /const toolbarSummaryClass = 'fg-toolbar-summary fg-action fg-shell-control';/);
  for (const [summary, label] of [['controlsSum', '工具'], ['layoutSum', '视图'], ['settingsSum', '外观'], ['splitSummary', '分屏']]) {
    assert.ok(source.includes(`${summary}.className = toolbarSummaryClass;`));
    assert.ok(source.includes(`${summary}.textContent = '${label}';`));
  }
  assert.doesNotMatch(source, /splitSummary\.classList\.toggle\('is-active', splitActive\)/);

  assert.match(source, /primaryRow\.appendChild\(controlsDetails\);\s*primaryRow\.appendChild\(layoutDetails\);\s*primaryRow\.appendChild\(settingsDet\);/);
  assert.match(source, /popover: controlsDiv, align: 'start'/);
  assert.match(source, /popover: layoutPopover, align: 'end'/);
  assert.match(source, /popover: setDiv, align: 'end'/);
  assert.match(source, /layoutPopover\.appendChild\(modeRow\);/);
  assert.doesNotMatch(source, /viewIntroStatus|viewIntroHint/);
  assert.match(source, /viewAlternativesSummary\.textContent = '其他观察方式';/);
  assert.match(source, /alternateModeRow\.append\(\s*layoutButton\('自由（力导向）', 'force'/);
  assert.match(source, /const fitAction = viewButton\('全览'/);
  assert.match(source, /viewToolsRow\.appendChild\(fitAction\);/);
  assert.match(source, /semanticLegendDetails\.appendChild\(semanticLegend\);/);
  assert.match(source, /addBtn\.textContent = '\+ 记录';/);
  assert.match(source, /linkBtn\.textContent = '关系';/);
  assert.match(source, /buildSettings\(setDiv,/);
  assert.match(source, /getNodeColorStyle:/);
  assert.match(source, /getFontFamily:/);
  assert.doesNotMatch(source, /setDiv\.appendChild\((?:colorStyleRow|fontStyleRow)\)/);
  assert.doesNotMatch(source, /rightRail|appearanceBtn|modeCollapsed|updateModeToggle/);
  assert.doesNotMatch(source, /floatingTop\.appendChild\(controlsDetails\)/);
});

test('link mode uses the shared aria-pressed active style', async () => {
  const source = await readFile(mainPath, 'utf8');

  assert.match(source, /linkBtn\.className = 'fg-action fg-action-toggle';/);
  assert.match(source, /linkBtn\.setAttribute\('aria-pressed', String\(linkActive\)\);/);
  assert.doesNotMatch(source, /linkBtn\.style\.(?:background|color)\s*=/);
});

test('toolbar CSS provides downward popovers without arrows or hidden mobile layout', async () => {
  const styles = await readFile(indexPath, 'utf8');
  const workspace = await readFile(workspacePath, 'utf8');
  const shell = await readFile(path.join(root, 'src', 'workbench-home.css'), 'utf8');
  const mobile = styles.slice(styles.indexOf('@media (max-width: 720px)'));

  assert.match(styles, /\.fg-toolbar-panel\s*\{/);
  assert.match(styles, /\.fg-toolbar-summary\s*\{[\s\S]*?-webkit-app-region:no-drag/);
  assert.match(styles, /\.fg-toolbar-summary\.is-active\s*\{/);
  assert.match(styles, /\.fg-toolbar-popover\s*\{[\s\S]*?position:fixed;[\s\S]*?max-width:calc\(100vw - 16px\)/);
  assert.match(styles, /\.fg-tools-content\s*\{[\s\S]*?width:min\(480px,/);
  assert.match(styles, /\.fg-layout-popover\s*\{[\s\S]*?width:min\(760px, calc\(100vw - 16px\)\)/);
  assert.match(styles, /\.fg-appearance-content\s*\{[\s\S]*?width:min\(360px, calc\(100vw - 16px\)\);[\s\S]*?max-height:min\(70vh,[\s\S]*?overflow:auto/);
  assert.doesNotMatch(styles, /\.fg-toolbar-summary::(?:before|after)/);
  assert.doesNotMatch(styles, /\.fg-(?:tools|layout|appearance)[^\{]*::after/);
  assert.doesNotMatch(styles, /fg-right-rail|content:\s*['"][⌄⌃×]/);

  const shellRule = shell.match(/\.fg-shell-toolbar\s*\{([^}]*)\}/)[1];
  assert.doesNotMatch(shellRule, /backdrop-filter:|overflow:\s*(?:hidden|auto)/);
  assert.match(shell, /\.fg-shell-toolbar::before\s*\{[^}]*background: var\(--ns-panel,[^}]*backdrop-filter: var\(--ns-frosted-filter\);[^}]*pointer-events: none;/);
  assert.match(workspace, /\.fg-editor-tools \.fg-toolbar-popover\s*\{[^}]*top: var\(--fg-toolbar-popover-top, 56px\)/);
  assert.doesNotMatch(mobile, /\.fg-toolbar-popover\s*\{/);
  assert.doesNotMatch(mobile, /fg-(?:layout-panel|mode-switcher)[^\{]*\{[^}]*display\s*:\s*none/);
});
