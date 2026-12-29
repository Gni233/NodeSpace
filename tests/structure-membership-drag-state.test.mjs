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

async function importTypeScript(filePath, replacements = {}) {
  let source = await readFile(filePath, 'utf8');
  for (const [specifier, replacement] of Object.entries(replacements)) {
    source = source.replaceAll(`from '${specifier}'`, `from '${toModuleUrl(replacement)}'`);
  }
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(toModuleUrl(output));
}

function parse(source, fileName) {
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
}

function visit(node, predicate) {
  if (predicate(node)) return node;
  return ts.forEachChild(node, child => visit(child, predicate));
}

function propertyName(node) {
  return node.name && ts.isIdentifier(node.name) ? node.name.text : null;
}

const gesture = await importTypeScript(path.join(root, 'src', 'canvas-gesture-state.ts'));
const { sharedState } = await importTypeScript(path.join(root, 'src', 'shared-state.ts'));
const eventsFile = parse(await readFile(path.join(root, 'src', 'ui-events.ts'), 'utf8'), 'ui-events.ts');
const canvasSetup = visit(eventsFile, node => ts.isFunctionDeclaration(node) && node.name?.text === 'setupCanvasEvents');
const canvasSetupCode = ts.transpileModule(canvasSetup.getText(eventsFile).replace(/^export /, ''), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const renderer = await importTypeScript(path.join(root, 'src', 'pixi-structure-boundaries.ts'), {
  'pixi.js': 'export class Container {}; export class Graphics {}; export class Text {};',
});
const paneState = await importTypeScript(path.join(root, 'src', 'pane-state.ts'), {
  './theme': ts.transpileModule(await readFile(path.join(root, 'src', 'theme.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  './undo-redo': 'export class UndoManager {}',
  './layout-controller': 'export class LayoutSlot {}',
  './graph-runtime': 'export class GraphRuntime { constructor(_tab, graph, undoManager) { this.graph = graph; this.undoManager = undoManager; this.simManager = null; this.saveTimeout = null; } attach() {} }',
  './structure-view': 'export class StructureNavigationState { constructor() {} }',
  './geometry/structure-boundary': 'export const containsPoint = () => false; export const hitTestStructureBoundary = () => false;',
  './pixi-structure-boundaries': 'export const clearStructureBoundaries = () => {}; export const destroyStructureBoundaries = () => {};',
});

test('membership drag lifecycle begins after the gesture threshold and ends once', () => {
  const pointer = new gesture.CanvasGestureState();
  const membership = new gesture.NodeMembershipDragState();

  pointer.begin(7, 10, 10, 'node-a', false, 3);
  const beforeThreshold = pointer.move(7, 12, 10);
  assert.equal(beforeThreshold.startedNodeDrag, false);
  assert.equal(membership.isActive, false);

  const atThreshold = pointer.move(7, 13, 10);
  assert.equal(atThreshold.startedNodeDrag, true);
  assert.deepEqual(membership.start('node-a', 13, 10), { nodeId: 'node-a', x: 13, y: 10 });
  assert.deepEqual(membership.move('node-a', 18, 14), { nodeId: 'node-a', x: 18, y: 14 });
  assert.deepEqual(membership.end(20, 16, false), { nodeId: 'node-a', x: 20, y: 16, cancelled: false });
  assert.equal(membership.cancel(), null);
  assert.equal(membership.end(20, 16, true), null);
});

function pointerFixture(t, sourceMode, readOnly, selectionState = { registerSelectionHandlers: () => () => {} }) {
  const target = () => {
    const handlers = new Map();
    return {
      addEventListener: (type, handler) => handlers.set(type, handler),
      removeEventListener: type => handlers.delete(type),
      fire: (type, event) => handlers.get(type)?.(event),
    };
  };
  const pointer = (clientX, clientY, pointerId = 1, options = {}) => ({
    clientX, clientY, pointerId, pointerType: 'mouse', button: 0, buttons: 1,
    preventDefault() {}, stopImmediatePropagation() {},
    ...options,
  });
  const capturedPointers = new Set();
  const canvas = { ...target(), style: {}, getBoundingClientRect: () => ({ left: 0, top: 0 }),
    setPointerCapture: id => capturedPointers.add(id), hasPointerCapture: id => capturedPointers.has(id),
    releasePointerCapture: id => capturedPointers.delete(id) };
  const window = target();
  const document = { ...target(), body: {} };
  const node = { id: 'folder', x: 30, y: 40 };
  const pausedPlugins = new Set();
  const viewportEvents = new Map();
  const viewport = { pause: false, x: 0, toWorld: (x, y) => ({ x: x - viewport.x, y }),
    toScreen: (x, y) => ({ x: x + viewport.x, y }),
    on: (type, listener) => viewportEvents.set(type, listener), off: type => viewportEvents.delete(type),
    emit: type => viewportEvents.get(type)?.(),
    plugins: {
      get: name => !pausedPlugins.has(name),
      pause: name => pausedPlugins.add(name),
      resume: name => pausedPlugins.delete(name),
    },
  };
  const selectionBox = { style: { display: 'none' } };
  let boxMode = false;
  let nodeHitChecks = 0;
  const env = {
    ...gesture, window, document,
    sharedState: selectionState,
    hitTestNode: (x, y, nodes) => {
      nodeHitChecks++;
      return nodes.find(node => Math.hypot(x - node.x, y - node.y) < 10);
    },
    closeContextMenu() {}, closeContextMenuForCanvasGesture() {},
    createNodeNotePreview: () => ({ hide() {}, hideSoon() {}, destroy() {} }),
    createCanvasMagnifier: () => ({ destroy() {} }),
    DRAG_THRESHOLD: 3, TOUCH_DRAG_THRESHOLD: 10, LONG_PRESS_DURATION: 500,
  };
  let dragged = null;
  const calls = [];
  const ctx = {
    graph: { nodes: [node], edges: [], groups: [], settings: { sourceMode } },
    viewport, isReadOnlyNode: () => readOnly, isFixedNode: () => true,
    getSelNode: () => null, getNodeExpand: () => 0, getTransform: () => ({ k: 1 }),
    getVisibleNodes: () => [node], getSimulation: () => null,
    getDraggingNode: () => dragged, setDraggingNode: value => { dragged = value; },
    setWasDragged() {}, draw() {},
    appShell: canvas, selectionBox, getBoxSelectMode: () => boxMode, setBoxSelectMode: value => { boxMode = value; },
    onTap: (_x, _y, id) => calls.push(['tap', id]),
    onDragStart: () => calls.push('edit'), onDragEnd: () => calls.push('end'), triggerSave: () => calls.push('save'),
    onNodeMembershipDragStart: () => calls.push('membership'),
    onNodeMembershipDragEnd: id => calls.push(['membership end', id]),
  };
  const setup = new Function(...Object.keys(env), `${canvasSetupCode}\nreturn setupCanvasEvents;`)(...Object.values(env));
  const dispose = setup(canvas, ctx);
  t.after(dispose);
  return {
    canvas, window, document, viewport, pointer, node, calls, dispose, selectionBox, pausedPlugins, ctx,
    setBoxMode: ctx.setBoxSelectMode, getBoxMode: ctx.getBoxSelectMode,
    nodeHitChecks: () => nodeHitChecks, reevaluateHover: () => env.sharedState.reevaluateHover?.(),
    move(x, y, pointerId) {
      // The viewport recognizer runs alongside the canvas listener and is free
      // to pan only when the card recognizer did not take the gesture.
      if (!viewport.pause && !pausedPlugins.has('drag')) viewport.x += 13;
      canvas.fire('pointermove', pointer(x, y, pointerId));
    },
  };
}

test('right-button box cancellation releases only its own rectangle, capture and viewport pause', t => {
  for (const end of ['pointercancel', 'lostpointercapture', 'blur', 'orientationchange', 'Escape', 'dispose']) {
    const { canvas, window, document, viewport, pointer, selectionBox, dispose } = pointerFixture(t, undefined, false);
    const initialPause = end === 'lostpointercapture';
    viewport.pause = initialPause;
    const press = (x, y, id = 1) => pointer(x, y, id, { button: 2, buttons: 2 });
    canvas.fire('pointerdown', press(100, 100));
    canvas.fire('pointermove', press(150, 150));
    assert.equal(selectionBox.style.display, 'block', end);
    assert.equal(viewport.pause, true, end);
    canvas.fire('pointercancel', press(150, 150, 2));
    window.fire('pointerup', press(150, 150, 2));
    assert.equal(selectionBox.style.display, 'block', end);

    if (end === 'dispose') dispose();
    else if (end === 'blur' || end === 'orientationchange') window.fire(end, {});
    else if (end === 'Escape') document.fire('keydown', { ...press(150, 150), key: 'Escape' });
    else canvas.fire(end, press(150, 150));
    window.fire('pointerup', press(150, 150));
    assert.equal(selectionBox.style.display, 'none', end);
    assert.equal(viewport.pause, initialPause, end);
    assert.equal(canvas.hasPointerCapture(1), false, end);
  }
});

test('touch cancellation, rotation, and a second touch leave the one-shot box mode', t => {
  for (const end of ['cancel', 'orientationchange', 'second touch']) {
    const { canvas, window, viewport, pointer, selectionBox, setBoxMode, getBoxMode, pausedPlugins } = pointerFixture(t, undefined, false);
    const touch = (x, y, id = 1) => pointer(x, y, id, { pointerType: 'touch' });
    viewport.plugins.pause('wheel');
    setBoxMode(true);
    canvas.fire('pointerdown', touch(100, 100));
    canvas.fire('pointermove', touch(150, 150));
    assert.equal(selectionBox.style.display, 'block', end);
    assert.equal(viewport.pause, false, end);
    assert.deepEqual([...pausedPlugins], ['wheel', 'drag', 'decelerate'], end);
    if (end === 'cancel') canvas.fire('pointercancel', touch(150, 150));
    else if (end === 'orientationchange') window.fire(end, {});
    else canvas.fire('pointerdown', touch(155, 165, 2));
    window.fire('pointerup', touch(150, 150));
    assert.equal(selectionBox.style.display, 'none', end);
    assert.equal(viewport.pause, false, end);
    assert.equal(getBoxMode(), false, end);
    assert.deepEqual([...pausedPlugins], ['wheel'], end);
  }
});

test('node touch leaves contacts available to pinch and the next primary tap can select', t => {
  const { canvas, window, viewport, pointer, calls, pausedPlugins } = pointerFixture(t, undefined, false);
  const touchNode = (id, isPrimary) => pointer(30, 40, id, { pointerType: 'touch', isPrimary });
  canvas.fire('pointerdown', touchNode(1, true));
  assert.equal(viewport.pause, false);
  assert.deepEqual([...pausedPlugins], ['drag', 'wheel', 'decelerate']);
  canvas.fire('pointerdown', touchNode(2, false));
  assert.equal(pausedPlugins.size, 0);
  canvas.fire('pointerdown', touchNode(3, false));
  for (const id of [3, 2, 1]) window.fire('pointerup', touchNode(id, id === 1));
  assert.deepEqual(calls, []);

  canvas.fire('pointerdown', touchNode(4, true));
  window.fire('pointerup', touchNode(4, true));
  assert.deepEqual(calls, [['tap', 'folder']]);
  assert.equal(pausedPlugins.size, 0);
});

test('a completed canvas selection survives navigation and clears on a confirmed blank tap', t => {
  let readIds, setIds;
  const selectionState = {
    registerSelectionHandlers(read, _clear, set) {
      readIds = read;
      setIds = set;
      return () => {};
    },
  };
  const { canvas, window, viewport, pointer, calls } = pointerFixture(t, undefined, false, selectionState);
  const contact = (id, x = 130, y = 160) => pointer(x, y, id, { pointerType: 'touch', isPrimary: id !== 2 });
  setIds(['folder']);

  canvas.fire('pointerdown', contact(1));
  assert.deepEqual(readIds(), ['folder']);
  canvas.fire('pointerdown', contact(2, 200, 160));
  viewport.emit('pinch-start');
  window.fire('pointerup', contact(2));
  window.fire('pointerup', contact(1));
  viewport.emit('pinch-end');
  assert.deepEqual(readIds(), ['folder']);

  canvas.fire('pointerdown', pointer(130, 160, 3));
  viewport.emit('drag-start');
  canvas.fire('pointermove', pointer(160, 190, 3));
  window.fire('pointerup', pointer(160, 190, 3));
  viewport.emit('drag-end');
  assert.deepEqual(readIds(), ['folder']);
  assert.deepEqual(calls, []);

  canvas.fire('pointerdown', contact(4));
  assert.deepEqual(readIds(), ['folder']);
  window.fire('pointerup', contact(4));
  assert.deepEqual(readIds(), []);
  assert.deepEqual(calls, [['tap', undefined]]);
});

test('viewport navigation bypasses hover queries and releases without producing a tap', t => {
  for (const mode of ['drag', 'pinch']) {
    const { canvas, window, viewport, pointer, calls, nodeHitChecks, reevaluateHover, ctx } = pointerFixture(t, undefined, false);
    const linkPositions = [];
    ctx.getLinkMode = () => true;
    ctx.getLinkSrc = () => 'folder';
    ctx.onLinkCursorMove = (x, y) => linkPositions.push([x, y]);
    canvas.fire('pointerdown', pointer(100, 100));
    const checks = nodeHitChecks();
    viewport.emit(`${mode}-start`);
    for (let position = 101; position <= 110; position++) {
      canvas.fire('pointermove', pointer(position, 100));
      reevaluateHover();
    }
    window.fire('pointerup', pointer(110, 100));
    assert.equal(nodeHitChecks(), checks, mode);
    assert.equal(linkPositions.length, 10, mode);
    assert.deepEqual(linkPositions.at(-1), [110, 100], mode);
    assert.deepEqual(calls, [], mode);

    viewport.emit(`${mode}-end`);
    canvas.fire('pointermove', pointer(30, 40));
    assert.equal(nodeHitChecks(), checks + 1, mode);
    canvas.fire('pointerdown', pointer(30, 40));
    window.fire('pointerup', pointer(30, 40));
    assert.deepEqual(calls, [['tap', 'folder']], mode);
  }
});

test('the pointer chooses the hover owner and each pane clears only its own hover state', t => {
  const left = pointerFixture(t, undefined, false, sharedState);
  const right = pointerFixture(t, undefined, false, sharedState);
  left.canvas.fire('pointermove', left.pointer(30, 40));
  assert.equal(sharedState.hoverCanvas, left.canvas);
  assert.equal(sharedState.focusHoverCanvas, left.canvas);
  const rightChecks = right.nodeHitChecks();
  sharedState.reevaluateHover();
  assert.equal(right.nodeHitChecks(), rightChecks);

  right.canvas.fire('pointerleave', {});
  assert.equal(sharedState.hoverCanvas, left.canvas);
  left.canvas.fire('pointerleave', {});
  assert.equal(sharedState.hoverCanvas, null);
  assert.equal(sharedState.focusHoverCanvas, left.canvas);

  right.canvas.fire('pointermove', right.pointer(100, 100));
  assert.equal(sharedState.hoverCanvas, right.canvas);
  assert.equal(sharedState.focusHoverCanvas, left.canvas);
  right.canvas.fire('pointermove', right.pointer(30, 40));
  assert.equal(sharedState.focusHoverCanvas, right.canvas);
  left.dispose();
  assert.equal(sharedState.hoverCanvas, right.canvas);
  assert.equal(sharedState.focusHoverCanvas, right.canvas);
  right.dispose();
  assert.equal(sharedState.hoverCanvas, null);
  assert.equal(sharedState.focusHoverNodeId, null);
  assert.equal(sharedState.focusHoverCanvas, null);
});

test('a Vault projection card owns its drag and releases the viewport on drop, cancel or disposal', t => {
  for (const end of ['drop', 'cancel', 'dispose']) {
    const { canvas, window, viewport, pointer, node, calls, move, dispose } = pointerFixture(t, 'vault-readonly', true);
    canvas.fire('pointerdown', pointer(30, 40));
    assert.equal(viewport.pause, true, end);
    move(55, 60);
    assert.deepEqual(node, { id: 'folder', x: 55, y: 60 }, end);
    assert.equal(viewport.x, 0, end);
    move(90, 90, 9);
    assert.deepEqual(node, { id: 'folder', x: 55, y: 60 }, end);
    if (end === 'drop') window.fire('pointerup', pointer(55, 60));
    if (end === 'cancel') canvas.fire('pointercancel', pointer(55, 60));
    if (end === 'dispose') dispose();
    assert.equal(viewport.pause, false, end);
    assert.deepEqual(node, { id: 'folder', x: 30, y: 40 }, end);
    assert.deepEqual(calls, [], end);
  }
});

test('a projection card can still be tapped and blank space or a read-only proxy can pan', t => {
  const projection = pointerFixture(t, 'vault-readonly', true);
  projection.canvas.fire('pointerdown', projection.pointer(30, 40));
  projection.window.fire('pointerup', projection.pointer(30, 40));
  assert.deepEqual(projection.calls, [['tap', 'folder']]);
  projection.canvas.fire('pointerdown', projection.pointer(100, 100));
  projection.move(130, 100);
  assert.equal(projection.viewport.x, 13);
  projection.window.fire('pointerup', projection.pointer(130, 100));

  const proxy = pointerFixture(t, undefined, true);
  proxy.canvas.fire('pointerdown', proxy.pointer(30, 40));
  proxy.move(55, 60);
  assert.equal(proxy.viewport.x, 13);
  assert.deepEqual(proxy.node, { id: 'folder', x: 30, y: 40 });
  assert.deepEqual(proxy.calls, []);
});

test('pointer event API only wires membership callbacks to real node drag lifecycle', async () => {
  const source = await readFile(path.join(root, 'src', 'ui-events.ts'), 'utf8');
  const file = parse(source, 'ui-events.ts');
  const context = visit(file, node => ts.isInterfaceDeclaration(node) && node.name.text === 'EventsContext');
  assert.ok(context);
  for (const name of ['onNodeMembershipDragStart', 'onNodeMembershipDragMove', 'onNodeMembershipDragEnd']) {
    const member = context.members.find(candidate => propertyName(candidate) === name);
    assert.ok(member, `${name} is optional EventsContext API`);
    assert.equal(member.questionToken?.kind, ts.SyntaxKind.QuestionToken);
  }

  const setup = visit(file, node => ts.isFunctionDeclaration(node) && node.name?.text === 'setupCanvasEvents');
  const body = setup.body.getText(file);
  assert.match(body, /gestureMove\?\.startedNodeDrag[\s\S]*?membershipDrag\.start\(node\.id, mx, my\)/);
  assert.match(body, /membershipDrag\.move\(draggedNode\.id, mx, my\)/);
  assert.match(body, /endMembershipDrag\(false, e\)/);
  assert.match(body, /endMembershipDrag\(true, event\)/);
});

test('disposer completes only an active node drag after cancelling membership drag', async t => {
  const idle = pointerFixture(t, undefined, false);
  idle.dispose();
  assert.deepEqual(idle.calls, []);
  const active = pointerFixture(t, undefined, false);
  active.canvas.fire('pointerdown', active.pointer(30, 40));
  active.move(55, 60);
  active.dispose();
  active.dispose();
  assert.deepEqual(active.calls, ['edit', 'membership', ['membership end', 'folder'], 'end']);

  const mainSource = await readFile(path.join(root, 'src', 'main.ts'), 'utf8');
  assert.match(
    mainSource,
    /onDragEnd: \(\) => \{[\s\S]*?lastDragId\.v = null;[\s\S]*?getSM\(\)\.setDragNode\(null\);[\s\S]*?dragCount = Math\.max\(0, dragCount - 1\);[\s\S]*?classList\.remove\('is-dragging-node'\)/,
  );
});

test('membership preview defaults and clearing are pane-local', () => {
  const first = paneState.createPaneState(0, {});
  const second = paneState.createPaneState(1, {});
  assert.equal(first.membershipDragPreview, null);
  assert.equal(first.membershipDragSession, null);
  assert.equal(second.membershipDragPreview, null);
  assert.equal(second.membershipDragSession, null);

  first.membershipDragPreview = {
    nodeId: 'node-a', sourceStructureId: null, targetStructureId: 'structure-a',
    mode: 'add', message: 'ready',
  };
  first.membershipDragSession = { nodeId: 'node-a' };
  assert.equal(second.membershipDragPreview, null);
  paneState.clearMembershipDragPreview(first);
  assert.equal(first.membershipDragPreview, null);
  assert.equal(first.membershipDragSession, null);
  assert.equal(second.membershipDragPreview, null);
});

test('boundary visual state resolves add, remove, and rejection feedback without graph mutation', () => {
  const add = renderer.resolveBoundaryVisualState({ id: 'target' }, {
    nodeId: 'node-a', sourceStructureId: null, targetStructureId: 'target', mode: 'add', message: 'ready',
  });
  assert.deepEqual(add, {
    mode: 'add-target', accent: renderer.MEMBERSHIP_DRAG_BOUNDARY_COLORS.add, emphasized: true, titleSuffix: '松手加入',
  });

  const remove = renderer.resolveBoundaryVisualState({ id: 'source' }, {
    nodeId: 'node-a', sourceStructureId: 'source', targetStructureId: null, mode: 'remove', message: 'ready',
  });
  assert.deepEqual(remove, {
    mode: 'remove-source', accent: renderer.MEMBERSHIP_DRAG_BOUNDARY_COLORS.remove, emphasized: true, titleSuffix: '松手移出',
  });

  const reject = renderer.resolveBoundaryVisualState({ id: 'target' }, {
    nodeId: 'node-a', sourceStructureId: 'source', targetStructureId: 'target', mode: 'reject', message: 'duplicate',
  });
  assert.deepEqual(reject, {
    mode: 'reject-target', accent: renderer.MEMBERSHIP_DRAG_BOUNDARY_COLORS.reject, emphasized: true, titleSuffix: '不可加入',
  });
  assert.deepEqual(renderer.resolveBoundaryVisualState({ id: 'other' }, null), { mode: 'default', emphasized: false });
});

test('PaneManager forwards optional membership drag callbacks without business logic', async () => {
  const source = await readFile(path.join(root, 'src', 'pane-manager.ts'), 'utf8');
  assert.match(source, /onNodeMembershipDragStart\?: \(pane: PaneState, id: string, x: number, y: number\) => void/);
  assert.match(source, /onNodeMembershipDragMove\?: \(pane: PaneState, id: string, x: number, y: number\) => void/);
  assert.match(source, /onNodeMembershipDragEnd\?: \(pane: PaneState, id: string, x: number, y: number, cancelled: boolean\) => void/);
  assert.match(source, /onNodeMembershipDragStart: \(id: string, x: number, y: number\) => ext\.onNodeMembershipDragStart\?\.\(pi, id, x, y\)/);
  assert.match(source, /onNodeMembershipDragMove: \(id: string, x: number, y: number\) => ext\.onNodeMembershipDragMove\?\.\(pi, id, x, y\)/);
  assert.match(source, /onNodeMembershipDragEnd: \(id: string, x: number, y: number, cancelled: boolean\) => ext\.onNodeMembershipDragEnd\?\.\(pi, id, x, y, cancelled\)/);
});
