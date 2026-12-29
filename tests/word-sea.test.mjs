import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const moduleUrl = source => {
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
  return `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`;
};
const mathSource = (await readFile(new URL('../src/markdown-math.ts', import.meta.url), 'utf8'))
  .replace(/^import 'katex\/dist\/katex.min.css';\r?\n/m, '')
  .replace("'katex'", JSON.stringify(pathToFileURL(require.resolve('katex')).href));
const source = (await readFile(new URL('../src/word-sea-vocabulary.ts', import.meta.url), 'utf8'))
  .replace("'./markdown-math'", JSON.stringify(moduleUrl(mathSource)));
const { createWordSeaFollow, findWordSeaEntries, graphWordSeaEntries, planWordSeaSearch, searchWordSeaPlan, wordSeaNodeTopic } = await import(moduleUrl(source));
const motionSource = await readFile(new URL('../src/word-sea-motion.ts', import.meta.url), 'utf8');
const { outputText: motionOutput } = ts.transpileModule(motionSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
const { wordSeaBands, wordSeaTile, wordSeaTileBounds } = await import(`data:text/javascript;base64,${Buffer.from(motionOutput).toString('base64')}`);
const currentSource = await readFile(new URL('../src/word-sea-current.ts', import.meta.url), 'utf8');
const currentOutput = ts.transpileModule(currentSource, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { createWordSeaCurrent, openWaterVelocity, traceWordSeaCurrent } = await import(`data:text/javascript;base64,${Buffer.from(currentOutput).toString('base64')}`);
const edgeHintSource = await readFile(new URL('../src/word-sea-edge-hints.ts', import.meta.url), 'utf8');
const { outputText: edgeHintOutput } = ts.transpileModule(edgeHintSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
const { layoutWordSeaEdgeHints, wordSeaLanding } = await import(`data:text/javascript;base64,${Buffer.from(edgeHintOutput).toString('base64')}`);

test('local seed words use short titles and tags, without including note contents', () => {
  assert.deepEqual(graphWordSeaEntries([
    { label: '潮汐', tags: [' 月相 ', '潮汐'], note: '只有正文里才有的内容' },
    { label: '这是一段特别长的内容标题', tags: ['光学'] },
    { label: '新记录', tags: ['22'] }, { label: '已删除', _dying: true },
  ]).map(item => item.text), ['潮汐', '月相', '光学']);
});

test('an explicit topic becomes an anonymous Wikipedia query and validated source links', async () => {
  const controller = new AbortController();
  const results = await findWordSeaEntries(' 月相 & 潮汐 ', controller.signal, async (value, options) => {
    const url = new URL(value);
    assert.equal(url.origin, 'https://zh.wikipedia.org');
    assert.equal(url.searchParams.get('srsearch'), '月相 & 潮汐');
    assert.equal(url.searchParams.get('origin'), '*');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.signal, controller.signal);
    return Response.json({ query: { search: [
      { title: '月相', pageid: 53 }, { title: '无效来源', pageid: 'javascript:0' }, { title: '', pageid: 68 },
    ] } });
  });
  assert.deepEqual(results, [{ text: '月相', url: 'https://zh.wikipedia.org/?curid=53' }]);
});

test('automatic queries use eligible node titles alone', () => {
  assert.equal(wordSeaNodeTopic({ label: '  月相\n与潮汐 ', note: '私密正文', tags: ['私密标签'] }), '月相 与潮汐');
  for (const node of [undefined, { note: '只有正文' }, { label: '新节点' }, { label: '2026' },
    { label: '长'.repeat(81) }, { label: '移除的节点', _dying: true }]) assert.equal(wordSeaNodeTopic(node), '');
});

test('online topics retain the text around rendered math and preserve ordinary dollar amounts', () => {
  const longFormula = `周期 $x+${'x+'.repeat(67)}x$ 次数`;
  for (const [label, expected] of [
    [String.raw`干涉条纹 $\lambda$ 宽度`, '干涉条纹 宽度'],
    [String.raw`phase $\phi$ shift`, 'phase shift'],
    [longFormula, '周期 次数'],
    ['预算 $20 与余量', '预算 $20 与余量'],
    ['混排材料 $20，令$x^2$ 作为速度。', '混排材料 $20，令 作为速度。'],
    ['https://example.invalid/memo', 'https://example.invalid/memo'],
    [String.raw`($x^2$)`, ''],
  ]) assert.equal(wordSeaNodeTopic({ label }), expected);
  assert.equal(wordSeaNodeTopic({ label: '$x^2$', tags: ['标题之外的标签'] }), '');
});

test('contextual math topics keep visible context and use stored tags for a formula-only title', () => {
  const graph = { nodes: [
    { id: 'fringes', label: String.raw`干涉条纹 $\lambda$ 宽度`, tags: ['波动光学'] },
    { id: 'visible', label: '衍射角' },
    { id: 'hidden', label: '折叠节点', tags: ['波动光学'] },
    { id: 'tagged', label: '$x^2$', tags: ['平方法则'] },
    { id: 'untagged', label: String.raw`$\lambda$` },
  ], edges: [{ source: 'fringes', target: 'visible' }, { source: 'fringes', target: 'hidden' }] };
  const hidden = new Set(['hidden']);
  assert.deepEqual(planWordSeaSearch(graph, 'fringes', hidden), {
    topic: '干涉条纹 宽度', query: '干涉条纹 宽度 衍射角', nodeIds: ['fringes', 'visible'],
  });
  assert.deepEqual(planWordSeaSearch(graph, 'tagged', hidden), {
    topic: '平方法则', query: '平方法则', nodeIds: ['tagged'],
  });
  assert.deepEqual(planWordSeaSearch(graph, 'untagged', hidden), {
    topic: '', query: '', nodeIds: ['untagged'],
  });
  assert.deepEqual(graphWordSeaEntries([{ label: '$x^2$' }]), [{ text: '$x^2$' }]);
});

test('contextual lookup chooses a graph topic with no selection and follows meaningful adjacent context', () => {
  const graph = { nodes: [
    { id: 'a', label: '焦距', tags: ['成像'], headingLevel: 3, note: '内部正文' },
    { id: 'b', label: '透镜', tags: ['成像'], headingLevel: 1 },
    { id: 'c', label: '棱镜', tags: ['色散'], headingLevel: 3 },
    { id: 'hidden', label: '隐藏节点', tags: ['不要出现在查询中'] },
  ], edges: [{ source: { id: 'b' }, target: 'a' }, { source: 'b', target: 'c' }, { source: 'b', target: 'hidden' }] };
  const hidden = new Set(['hidden']);
  assert.deepEqual(planWordSeaSearch(graph, null, hidden), { topic: '透镜', query: '透镜 成像', nodeIds: ['b'] });
  assert.deepEqual(planWordSeaSearch(graph, 'c', hidden), { topic: '棱镜', query: '棱镜 透镜', nodeIds: ['c', 'b'] });
  assert.deepEqual(planWordSeaSearch(graph, 'hidden', hidden), planWordSeaSearch(graph, null, hidden));
  assert.equal(planWordSeaSearch({ nodes: [], edges: [] }, null, new Set()).query, '联想 心理学');
});

test('a narrow contextual query can broaden once while preserving sources and omitting repeats', async () => {
  const calls = [];
  const signal = new AbortController().signal;
  const result = await searchWordSeaPlan({ topic: '透镜', query: '透镜 焦距', nodeIds: ['b', 'a'] }, signal, async (query, options) => {
    calls.push(query);
    assert.equal(options, signal);
    return query === '透镜 焦距' ? [{ text: '焦点', url: 'https://zh.wikipedia.org/?curid=1' }]
      : [{ text: '透镜' }, { text: '焦点' }, { text: '景深', url: 'https://zh.wikipedia.org/?curid=2' }];
  });
  assert.deepEqual(calls, ['透镜 焦距', '透镜']);
  assert.deepEqual(result.map(entry => entry.url), ['https://zh.wikipedia.org/?curid=1', 'https://zh.wikipedia.org/?curid=2']);
});

test('automatic lookup waits for a stable selection, cancels stale results and reuses a completed query', async ({ mock }) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  let selection = '光学', renders = 0;
  const requests = [];
  const follow = createWordSeaFollow(() => selection, () => { renders++; }, (topic, signal) => new Promise(resolve => {
    requests.push({ topic, signal, resolve });
  }));
  follow.sync();
  mock.timers.tick(740);
  selection = '月相';
  follow.sync();
  mock.timers.tick(799);
  assert.equal(requests.length, 0);
  mock.timers.tick(1);
  assert.equal(requests[0].topic, '月相');
  follow.sync();
  mock.timers.tick(100);
  assert.equal(requests.length, 1);

  selection = '折射';
  follow.sync();
  assert.equal(requests[0].signal.aborted, true);
  requests[0].resolve([{ text: '朔日' }]);
  await Promise.resolve();
  assert.equal(renders, 0);
  assert.deepEqual(follow.entries, []);

  const related = { text: '全反射', url: 'https://zh.wikipedia.org/?curid=123' };
  mock.timers.tick(800);
  requests[1].resolve([{ text: '折射' }, related]);
  await Promise.resolve();
  assert.deepEqual(follow.entries, [related]);
  assert.equal(renders, 1);
  follow.stop();
  assert.deepEqual(follow.entries, []);
  follow.sync();
  assert.deepEqual(follow.entries, [related]);
  mock.timers.tick(1000);
  assert.equal(requests.length, 2);

  selection = '散射';
  follow.sync();
  selection = ''; // The canvas can become inactive before the next render.
  mock.timers.tick(800);
  assert.equal(requests.length, 2);
});

test('word sea stays attached to world tiles and covers distant, very wide or narrow views', () => {
  const camera = { x: -400, y: -260, zoom: 1, width: 800, height: 520 };
  const pan = { ...camera, x: -360, y: -235 };
  assert.deepEqual(wordSeaBands(camera), wordSeaBands(pan));
  const first = wordSeaTileBounds(camera, 1);
  const second = wordSeaTileBounds(pan, 1);
  assert.ok(first.left <= second.left && second.right >= first.right);
  const tile = wordSeaTile(0, -2, -1, 1);
  const screen = view => [(tile.x - view.x) * view.zoom, (tile.y - view.y) * view.zoom];
  assert.ok(Math.abs(screen(camera)[0] - screen(pan)[0] - 40) < 1e-8);
  assert.ok(Math.abs(screen(camera)[1] - screen(pan)[1] - 25) < 1e-8);

  for (const zoom of [.05, .18, 1, Math.SQRT2, 3, 20]) {
    for (const [width, height] of [[393, 667], [1220, 800], [3840, 2160]]) {
      const view = { x: 142390, y: -162792, zoom, width, height };
      const bands = wordSeaBands(view);
      assert.equal(bands.reduce((sum, band) => sum + band.alpha, 0), 1);
      for (const { unit, glyphUnit } of bands) {
        assert.ok(11 * zoom * glyphUnit >= 6 && 11 * zoom * glyphUnit <= 18);
        const { left, top, right, bottom } = wordSeaTileBounds(view, unit);
        assert.ok(left * 118 * unit < view.x && (right + 1) * 118 * unit > view.x + width / zoom);
        assert.ok(top * 92 * unit < view.y && (bottom + 1) * 92 * unit > view.y + height / zoom);
        assert.ok((right - left + 1) * (bottom - top + 1) < 340);
      }
    }
  }
});

test('world fields blend across zoom levels without recentering the tiles', () => {
  const view = { x: -200, y: -125, zoom: Math.SQRT2, width: 800, height: 520 };
  const bands = wordSeaBands(view);
  assert.deepEqual(bands.map(band => [band.level, band.unit]), [[0, 1], [1, .5]]);
  assert.ok(bands.every(band => Math.abs(band.alpha - .5) < 1e-10));
  assert.deepEqual(wordSeaBands({ ...view, zoom: 2 }), [{ level: 1, alpha: 1, unit: .5, glyphUnit: .5 }]);
});

test('a reef turns approaching drift along its shore and keeps the path out of its body', () => {
  const reef = { x: 0, y: 0, radius: 30 };
  const water = createWordSeaCurrent([reef], 1);
  const approach = { x: -38, y: 0 };
  const time = 1000;
  const open = openWaterVelocity(approach, time, 1);
  const deflected = water.sample(approach, time);
  assert.ok(open.x > 7);
  assert.ok(Math.abs(deflected.x) < 1e-8);
  assert.ok(Math.abs(deflected.y) > Math.abs(open.y));
  assert.ok(water.sample({ x: 0, y: 0 }, time).clarity === 0);
  const seed = { x: -60, y: 20 };
  const points = traceWordSeaCurrent(seed, water, time, 25, 4);
  assert.ok(points.length >= 36);
  assert.ok(points.every(p => Math.hypot(p.x, p.y) >= 38));
  assert.ok(points.some(p => Math.hypot(p.x, p.y) < 55));
  assert.ok(traceWordSeaCurrent(seed, createWordSeaCurrent([], 1), time, 25, 4).some(p => Math.hypot(p.x, p.y) < 30));
  assert.deepEqual(traceWordSeaCurrent(reef, water, time, 25, 4), []);
});

test('open water changes direction over time and distant reefs leave its flow unchanged', () => {
  const p = { x: 100, y: -80 };
  const original = openWaterVelocity(p, 0, 1), later = openWaterVelocity(p, 61000, 1);
  assert.ok(Math.hypot(original.x - later.x, original.y - later.y) > 7);
  const water = createWordSeaCurrent([{ x: -2500, y: 3250, radius: 32 }], 1);
  assert.deepEqual(water.sample(p, 61000), { ...later, clarity: 1 });
});

test('offscreen word hints point outward and pack separately in a narrow pane', () => {
  const frame = { left: 10, top: 52, right: 145, bottom: 204 };
  const hints = layoutWordSeaEdgeHints([
    { x: -840, y: 126 }, { x: -810, y: 128 }, { x: -890, y: 130 },
  ], frame, 44);
  assert.deepEqual(hints.map(hint => hint.edge), ['left', 'left', 'left']);
  assert.ok(hints[0].y - 22 >= frame.top);
  assert.ok(hints[2].y + 22 <= frame.bottom);
  assert.ok(hints.every((hint, index) => !index || hint.y - hints[index - 1].y >= 44));

  const corners = layoutWordSeaEdgeHints([
    { x: -270, y: 110 }, { x: 84, y: -260 }, { x: 88, y: 480 },
  ], frame, 44);
  assert.deepEqual(corners.map(hint => hint.edge), ['top', 'bottom', 'left']);
  assert.ok(corners[2].y - 22 > corners[0].y + 22);
  assert.ok(corners[2].y + 22 < corners[1].y - 22);

  const opposite = layoutWordSeaEdgeHints([{ x: -200, y: 128 }, { x: 330, y: 128 }], frame);
  assert.equal(opposite[1].edge, 'right');
  assert.ok(opposite[0].x + opposite[0].width / 2 < opposite[1].x - opposite[1].width / 2);
  assert.deepEqual(layoutWordSeaEdgeHints([{ x: -800, y: 0 }], { ...frame, right: 8 }), []);
});

test('recovering an offscreen word shifts only the necessary axes into space for its actions', () => {
  const frame = { left: 10, top: 50, right: 610, bottom: 480 };
  assert.deepEqual(wordSeaLanding({ x: -800, y: 210 }, frame), { x: 92, y: 210 });
  assert.deepEqual(wordSeaLanding({ x: 350, y: 900 }, frame), { x: 350, y: 415 });
  assert.deepEqual(wordSeaLanding({ x: 600, y: -10 }, { left: 10, top: 50, right: 140, bottom: 120 }), { x: 75, y: 85 });
});

test('the wall restores released reduced-motion words once and keeps scrolling in step with the gallery', async () => {
  const source = await readFile(new URL('../src/workbench-word-sea.ts', import.meta.url), 'utf8');
  const script = source.replace(/^import .*\r?\n/gm, '').replace(/^export /gm, '');
  const { outputText } = ts.transpileModule(script, { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
  const frames = new Map(), timers = new Map(), listeners = new Map();
  let clock = 100, id = 0, painted = [];
  let reduced = true, translation = 0;
  const idle = () => {};
  class Element {
    contains(target) { return target === viewport; }
    closest() { return null; }
  }
  const viewport = Object.assign(new Element(), { scrollLeft: 0, addEventListener: idle });
  const gallery = Object.assign(new Element(), {
    querySelector: () => viewport, prepend: idle, focus: idle,
    addEventListener: (type, listener) => listeners.set(type, listener),
    hasPointerCapture: () => true, setPointerCapture: idle, releasePointerCapture: idle,
  });
  const context = {
    setTransform: idle, save: idle, restore: idle, beginPath: idle, arc: idle, fill: idle,
    translate(x) { translation = x; },
    clearRect() { painted = []; },
    fillText(_word, x) { painted.push({ x, alpha: this.globalAlpha }); },
    measureText: () => ({ width: 22 }),
  };
  const canvas = {
    clientWidth: 240, clientHeight: 100, setAttribute: idle, getContext: () => context,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
  const environment = {
    Element, closeContextMenu: idle, createWordSeaCurrent,
    document: { hidden: false, createElement: () => canvas, addEventListener: idle },
    window: { addEventListener: idle },
    localStorage: { getItem: () => null, setItem: idle },
    matchMedia: () => ({ get matches() { return reduced; }, addEventListener: idle }),
    ResizeObserver: class { observe() {} },
    performance: { now: () => clock }, devicePixelRatio: 1,
    requestAnimationFrame: callback => { frames.set(++id, callback); return id; },
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: (callback, delay) => { timers.set(++id, { callback, delay }); return id; },
    clearTimeout: id => timers.delete(id),
    getComputedStyle: () => ({ color: '#251e11', getPropertyValue: () => '', fontFamily: 'system-ui' }),
    wordSeaTileBounds: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
    wordSeaTile: () => ({ x: 36, y: 29, index: 0 }), WORD_SEA_WORDS: [{ text: '颜色' }],
  };
  const create = new Function(...Object.keys(environment), `${outputText}\nreturn createWorkbenchWordSea;`)(...Object.values(environment));
  const sea = create(gallery, () => assert.fail('releasing a drag should not open the wheel'));
  const paint = () => {
    assert.equal(frames.size, 1);
    const [[id, callback]] = frames;
    frames.delete(id);
    callback(clock);
  };
  const pointer = (type, x, buttons) => listeners.get(type)({ target: viewport, button: 0, buttons, pointerId: 1,
    pointerType: 'mouse', clientX: x, clientY: 29, preventDefault: idle, stopImmediatePropagation: idle });
  const release = () => {
    pointer('pointerdown', 36, 1);
    pointer('pointermove', 88, 1);
    pointer('pointerup', 88, 0);
    paint();
    assert.deepEqual(painted, [{ x: 88, alpha: .30 }]);
    assert.equal(frames.size, 0);
    assert.equal(timers.size, 1);
  };

  sea.setVisible(true);
  paint();
  const original = painted.slice();
  release();
  const [[timerId, timer]] = timers;
  assert.equal(timer.delay, 3800);
  clock += timer.delay;
  timers.delete(timerId);
  timer.callback();
  paint();
  assert.deepEqual(painted, original);
  assert.equal(frames.size, 0);
  assert.equal(timers.size, 0);

  release();
  sea.setVisible(false);
  assert.equal(timers.size, 0);
  assert.equal(frames.size, 0);

  reduced = false;
  sea.setVisible(true);
  paint();
  assert.equal(Math.abs(translation), 0);

  clock += 16;
  viewport.scrollLeft = 63;
  paint();
  assert.equal(translation, -63);
  const duringScroll = painted;

  clock += 16;
  paint();
  assert.equal(painted, duringScroll);

  clock += 23;
  paint();
  assert.notEqual(painted, duringScroll);
  sea.setVisible(false);
  assert.equal(frames.size, 0);
});

test('a reduced-motion graph wakes only for words that remain released in its active scene', async () => {
  const source = await readFile(new URL('../src/word-sea.ts', import.meta.url), 'utf8');
  const start = source.indexOf('  function cancelReleaseWake()');
  const end = source.indexOf('  function tick(', start);
  assert.ok(start >= 0 && end > start);
  let now = 500, id = 0, active = true;
  const released = new Set(), pending = new Map(), rendered = [];
  const reducedMotion = { matches: true };
  const environment = {
    performance: { now: () => now }, document: { hidden: false }, reducedMotion, released,
    scene: { active: () => active },
    setTimeout(callback, delay) { pending.set(++id, { callback, at: now + delay }); return id; },
    clearTimeout: id => pending.delete(id),
    paint(time) {
      rendered.push(time);
      for (const slot of released) if (slot.born + slot.duration <= time) released.delete(slot);
    },
  };
  const create = new Function(...Object.keys(environment), `let releaseWake, frame = 0;
    ${source.slice(start, end)}
    return scheduleReleaseWake;`);
  const schedule = create(...Object.values(environment));
  const first = { born: 0, duration: 4200 }, second = { born: 500, duration: 4200 };
  released.add(first).add(second);
  schedule();
  assert.deepEqual([...pending.values()].map(timer => timer.at), [4200]);
  released.delete(first);
  schedule();
  assert.deepEqual([...pending.values()].map(timer => timer.at), [4700]);
  const [[key, timer]] = pending;
  pending.delete(key);
  now = timer.at;
  timer.callback();
  assert.deepEqual(rendered, [4700]);
  assert.equal(released.size, 0);
  schedule();
  assert.equal(pending.size, 0);

  released.add({ born: now, duration: 4200 });
  schedule();
  const [[leavingKey, leavingTimer]] = pending;
  pending.delete(leavingKey);
  active = false;
  now = leavingTimer.at;
  leavingTimer.callback();
  assert.deepEqual(rendered, [4700]);
  active = true;
  reducedMotion.matches = false;
  schedule();
  assert.equal(pending.size, 0);
});
