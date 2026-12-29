import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const read = name => readFile(new URL('../src/' + name, import.meta.url), 'utf8');
const compile = source => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const loadModule = async name => import('data:text/javascript;base64,' + Buffer.from(compile(await read(name))).toString('base64'));
const { IdeaCapture } = await loadModule('idea-capture.ts');
const { WorkspaceMutationCoordinator } = await loadModule('workspace-mutation-coordinator.ts');
const main = ts.createSourceFile('main.ts', await read('main.ts'), ts.ScriptTarget.ES2022, true);
const sessionNames = ['createWorkbenchSpace', 'showWorkbenchIdea', 'resumeWorkbenchIdea', 'chooseWorkbenchIdea', 'saveWorkbenchIdea'];
function closures(context) {
  const declarations = [];
  const visit = node => {
    if ((ts.isFunctionDeclaration(node) && sessionNames.includes(node.name?.getText(main))) ||
      (ts.isVariableStatement(node) && node.declarationList.declarations.some(d => sessionNames.includes(d.name.getText(main))))) declarations.push(node.getText(main));
    ts.forEachChild(node, visit);
  };
  visit(main);
  assert.equal(declarations.length, sessionNames.length);
  return new Function('ctx', 'with(ctx){' + compile(declarations.join('\n')) + '\nreturn {' + sessionNames.join(',') + '};}')(context);
}
function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
}
function fixture(file = 'a.json') {
  const calls = [];
  const pane = {};
  const adapter = {};
  const graph = { settings: {}, nodes: [] };
  let text = '初始文本';
  const ctx = {
    adapter, mountedStorageScope: 'old', workbenchIdea: new IdeaCapture(pane, adapter, 'old', file), mountWritesPaused: false,
    workbenchOrder: ['a.json', 'b.json'], writableIdeaPath: id => ['a.json', 'b.json'].includes(id),
    ideaDialog: {
      show(initial) { if (initial !== undefined) text = initial; calls.push(['show', text]); },
      setDestination(target) { calls.push(['target', target.label]); },
    },
    updateWorkbench: () => calls.push('update'), findExistingForFile: () => null,
    readGraphData: async () => graph, showToast: (...args) => calls.push(['toast', ...args]),
    blockForTextDraft: () => false, workbenchHome: { element: { open: true } },
    focusedPaneState: () => pane, prepareGraphForOpen: async () => graph,
    workbenchPickFor: () => ({}), openWorkbenchPane: async () => true,
    paneLoadedTab: () => file, canvasMediaImportAvailable: () => true,
    paneRuntimeGraph: () => graph, panePixi: () => null, createNodeId: () => 'node',
    commitCreatedPaneNodes(_pane, _graph, nodes) { calls.push(['commit', nodes[0].label]); return true; },
    dismissWorkbench: () => { calls.push('dismiss'); ctx.workbenchIdea = undefined; },
    graphTabLabel: id => id, desktopWorkspaceIssue: null,
    findAvailableSpacePath: async () => '随手记.json', backupFileStem: name => name,
    isNewGraphPathReserved: () => false, assignCreatedOrder() {},
    DEFAULT_SETTINGS: {}, presetDefaults: {},
    writeNewGraphInLease: async (lease, dest, path, graph) => {
      assert.equal(lease.adapter, dest);
      if (!lease.isCurrent()) throw Error('storage changed');
      calls.push(['write', dest, path, graph.nodes[0].label]);
    },
    refreshFileTree: async () => {}, openTab: async () => {}, workbenchHistory: { visit() {} },
  };
  ctx.workspaceMutations = new WorkspaceMutationCoordinator(() => ({
    adapter: ctx.adapter, scope: ctx.mountedStorageScope, paused: ctx.mountWritesPaused,
  }));
  return { ctx, graph, calls, ...closures(ctx) };
}
test('choosing then canceling a destination returns to the original text without reinitializing it', () => {
  const f = fixture();
  f.showWorkbenchIdea('保留这段草稿');
  assert.equal(f.ctx.workbenchIdea.beginChoice(), true);
  f.resumeWorkbenchIdea();
  assert.equal(f.ctx.workbenchIdea.picking, false);
  assert.equal(f.ctx.workbenchIdea.file, 'a.json');
  assert.deepEqual(f.calls.filter(call => Array.isArray(call) && call[0] === 'show'), [
    ['show', '保留这段草稿'], ['show', '保留这段草稿'],
  ]);
});
test('late choice cannot replace newer choice, even after the mount becomes stale', async () => {
  const f = fixture();
  assert.equal(f.ctx.workbenchIdea.beginChoice(), true);
  const a = deferred(), b = deferred();
  f.ctx.readGraphData = id => id === 'a.json' ? a.promise : b.promise;
  const first = f.chooseWorkbenchIdea('a.json'), second = f.chooseWorkbenchIdea('b.json');
  b.resolve(f.graph); await second;
  a.resolve(f.graph); await first;
  assert.equal(f.ctx.workbenchIdea.file, 'b.json');
  assert.equal(f.ctx.workbenchIdea.picking, false);
  assert.equal(f.ctx.workbenchIdea.beginChoice(), true);
  const late = deferred();
  f.ctx.readGraphData = () => late.promise;
  const pending = f.chooseWorkbenchIdea('a.json');
  f.ctx.adapter = {};
  late.resolve(f.graph); await pending;
  assert.equal(f.ctx.workbenchIdea.file, 'b.json');
});
test('existing destination commit is rejected if preparation outlives the mount or focused pane', async () => {
  for (const change of ['mount', 'pane', 'scope']) {
    const f = fixture();
    const prep = deferred();
    f.ctx.prepareGraphForOpen = () => prep.promise;
    const saving = f.saveWorkbenchIdea('新想法');
    if (change === 'mount') f.ctx.adapter = {};
    else if (change === 'pane') f.ctx.focusedPaneState = () => ({});
    else f.ctx.mountedStorageScope = 'new';
    prep.resolve(f.graph);
    assert.match(await saving, /暂时无法写入/);
    assert.ok(f.ctx.workbenchIdea);
    assert.equal(f.calls.some(c => c[0] === 'commit'), false);
  }
});
test('new destination remains a successful save after an open failure; no duplicate retry', async () => {
  const f = fixture(null);
  f.ctx.openTab = async () => { throw Error('open failed'); };
  assert.equal(await f.saveWorkbenchIdea('新想法'), undefined);
  assert.equal(f.calls.filter(c => c[0] === 'write').length, 1);
  assert.equal(f.calls.find(c => c[0] === 'write')[3], '新想法');
  assert.ok(f.calls.some(c => c[0] === 'toast' && c[1].includes('可从侧栏打开')));
  assert.equal(f.ctx.workbenchIdea, undefined);
  assert.match(await f.saveWorkbenchIdea('新想法'), /当前草稿仍在/);
  assert.equal(f.calls.filter(c => c[0] === 'write').length, 1);
});

test('actual idea dialog suppresses duplicate submits and preserves text across target selection', async () => {
  const code = compile(await read('workbench-idea.ts'));
  const { createWorkbenchIdeaDialog } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  const original = globalThis.document;
  class Element {
    listeners = {};
    value = '';
    open = false;
    setAttribute() {}
    addEventListener(name, fn) { this.listeners[name] = fn; }
    focus() {}
    setSelectionRange() {}
    showModal() { this.open = true; }
    close() { this.open = false; }
  }
  const selectors = Object.fromEntries(['form', 'input', 'strong', '[role=status]', '[data-choice]', '[data-cancel]', '[type=submit]'].map(k => [k, new Element()]));
  globalThis.document = { createElement: () => Object.assign(new Element(), { querySelector: k => selectors[k] }) };
  try {
    const pending = deferred(), saved = [];
    const dialog = createWorkbenchIdeaDialog({ choose() {}, cancel() {}, async save(value) { saved.push(value); await pending.promise; } });
    dialog.show('保留这段文本');
    dialog.hide();
    dialog.setDestination({ label: '目标 B', canChoose: true });
    dialog.show();
    assert.equal(selectors.input.value, '保留这段文本');
    const event = { preventDefault() {} };
    const first = selectors.form.listeners.submit(event);
    await selectors.form.listeners.submit(event);
    assert.equal(selectors['[data-choice]'].disabled, true);
    assert.deepEqual(saved, ['保留这段文本']);
    pending.resolve(); await first;
    assert.equal(selectors['[data-choice]'].disabled, false);
  } finally { globalThis.document = original; }
});

test('session enforces choice/save exclusivity and invalidates stale tokens', () => {
  const s = new IdeaCapture({}, {}, 'scope', 'a.json');
  assert.equal(s.beginChoice(), true);
  assert.equal(s.beginSave(), false);
  const old = s.issueChoice(), newest = s.issueChoice();
  assert.equal(s.acceptChoice(old, 'old.json'), false);
  assert.equal(s.acceptChoice(newest, 'new.json'), true);
  assert.equal(s.file, 'new.json');
  assert.equal(s.beginSave(), true);
  assert.equal(s.beginSave(), false);
  assert.equal(s.beginChoice(), false);
  assert.equal(s.issueChoice(), undefined);
  s.finishSave();
  assert.equal(s.beginChoice(), true);
  const canceled = s.issueChoice();
  assert.equal(s.cancelChoice(), true);
  assert.equal(s.acceptChoice(canceled, 'wrong.json'), false);
});

test('direct repeated save while first is awaiting preparation commits exactly once', async () => {
  const f = fixture();
  const prep = deferred();
  f.ctx.prepareGraphForOpen = () => prep.promise;
  const first = f.saveWorkbenchIdea('first');
  assert.match(await f.saveWorkbenchIdea('second'), /完成当前记录/);
  assert.equal(f.ctx.workbenchIdea.beginChoice(), false);
  prep.resolve(f.graph);
  assert.equal(await first, undefined);
  assert.deepEqual(f.calls.filter(c => c[0] === 'commit'), [['commit', 'first']]);
});

test('new-space reservation and write share a lease, but navigation runs after release', async () => {
  const f = fixture(null);
  const name = deferred();
  f.ctx.findAvailableSpacePath = () => {
    assert.equal(f.ctx.workspaceMutations.pending, 1);
    return name.promise;
  };
  f.ctx.openTab = async () => assert.equal(f.ctx.workspaceMutations.pending, 0);
  const save = f.saveWorkbenchIdea('新想法');
  assert.equal(f.ctx.workspaceMutations.tryBeginSwitch(), null);
  name.resolve('随手记.json');
  await save;
  assert.equal(f.calls.filter(c => c[0] === 'write').length, 1);
  assert.equal(f.ctx.workspaceMutations.pending, 0);
});

test('new-space name lookup outliving workspace scope does not write into new workspace', async () => {
  const f = fixture(null);
  const name = deferred();
  f.ctx.findAvailableSpacePath = () => name.promise;
  const save = f.saveWorkbenchIdea('新想法');
  f.ctx.mountedStorageScope = 'new';
  name.resolve('随手记.json');
  await assert.rejects(save, /storage changed/);
  assert.equal(f.calls.filter(c => c[0] === 'write').length, 0);
  assert.equal(f.ctx.workspaceMutations.pending, 0);
  assert.ok(f.ctx.workbenchIdea);
});
