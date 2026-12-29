import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
async function moduleUrl(name, imports = {}) {
  let source = await readFile(new URL(`../src/${name}.ts`, import.meta.url), 'utf8');
  for (const [specifier, url] of Object.entries(imports)) source = source.replace(`'${specifier}'`, `'${url}'`);
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`;
}
const grammar = await moduleUrl('semantic-edge-grammar', { './semantic-zoom': await moduleUrl('semantic-zoom') });
const caption = await moduleUrl('edge-caption');
const clearance = await moduleUrl('edge-clearance', { './semantic-edge-grammar': grammar, './edge-caption': caption });
const targetUrl = await moduleUrl('graph-print-targets');
const graphPrintUrl = await moduleUrl('graph-print', {
  './semantic-edge-grammar': grammar, './edge-caption': caption, './edge-clearance': clearance, './graph-print-targets': targetUrl,
});
const { cropGraphPrintScene, planGraphPrintRetake, wrapGraphPrintText, graphPrintSize, composeGraphPrint } = await import(graphPrintUrl);
const graphPrintExportUrl = await moduleUrl('graph-print-export', { './graph-print': graphPrintUrl });
const { graphPrintHtml, graphPrintFile, graphPrintFormulaUrls } = await import(graphPrintExportUrl);
const { graphPrintTargets, hitGraphPrintTarget, stepGraphPrintTarget } = await import(targetUrl);
const { buildWorkbenchPrintCover } = await import(await moduleUrl('graph-print-workbench', {
  './graph-print-export': graphPrintExportUrl, './graph-print-targets': targetUrl,
}));

test('the open print follows successive pixel ratios and releases its watcher on close', async () => {
  const source = await readFile(new URL('../src/graph-print-preview.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source.replace(/^import .*;\r?\n/gm, '').replace(/^export /gm, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  });
  const elements = [];
  let focused;
  class Element extends EventTarget {
    children = [];
    isConnected = true;
    classList = { toggle() {}, remove() {} };
    style = { setProperty() {} };
    append(...children) { this.children.push(...children); }
    replaceChildren() { this.children = []; }
    setAttribute() {}
    getContext() { return null; }
    focus() { focused = this; }
    showModal() { this.open = true; }
    close() { this.open = false; this.dispatchEvent(new Event('close')); }
  }
  const document = {
    createElement(tag) {
      const element = new Element();
      elements.push([tag, element]);
      return element;
    },
  };
  const queries = [];
  const window = Object.assign(new EventTarget(), {
    innerWidth: 1220, devicePixelRatio: 1,
    matchMedia(media) {
      const query = Object.assign(new EventTarget(), { media });
      queries.push(query);
      return query;
    },
  });
  const frames = new Map();
  let sequence = 0;
  const requestFrame = draw => {
    const id = ++sequence;
    frames.set(id, draw);
    return id;
  };
  const createView = new Function('document', 'window', 'requestAnimationFrame', 'cancelAnimationFrame',
    'graphPrintFormulaUrls', 'graphPrintTargets', `${outputText}\nreturn createGraphPrintPreview;`)(
    document, window, requestFrame, id => frames.delete(id), graphPrintFormulaUrls, graphPrintTargets,
  );
  const host = new Element(), origin = new Element();
  const view = createView(host);
  const composition = {
    width: 960, height: 600, fontFamily: 'serif', caption: '留存',
    palette: { paper: '#f6f0e1', ink: '#201d17', accent: '#96442b' },
    marks: [{ kind: 'circle', x: 80, y: 90, radius: 5, fill: '#96442b' }],
    anchors: [{ nodeId: 'only', x: 80, y: 90, label: '原节点' }],
  };
  view.openSaved({ id: 'one', title: '留存', edgeCount: 0, composition }, origin, { coverSelected: false });
  const canvas = elements.find(([tag]) => tag === 'canvas')[1];
  const target = elements.find(([, element]) => element.className === 'ns-print-node-target')[1];
  const imageSize = () => [canvas.width, canvas.height];
  assert.deepEqual(imageSize(), [960, 600]);
  target.focus();
  for (const ratio of [2, 1]) {
    window.devicePixelRatio = ratio;
    queries.at(-1).dispatchEvent(new Event('change'));
    window.dispatchEvent(new Event('resize'));
    assert.equal(frames.size, 1);
    for (const [id, draw] of frames) { frames.delete(id); draw(); }
    assert.deepEqual(imageSize(), [960 * ratio, 600 * ratio]);
    assert.equal(focused, target);
    assert.equal(queries.at(-1).media, `(resolution: ${ratio}dppx)`);
  }
  window.devicePixelRatio = 2;
  queries.at(-1).dispatchEvent(new Event('change'));
  view.element.close();
  queries.at(-1).dispatchEvent(new Event('change'));
  window.dispatchEvent(new Event('resize'));
  assert.equal(frames.size, 0);
  assert.deepEqual(imageSize(), [1, 1]);
  assert.equal(focused, origin);
});

test('only the chosen visible nodes and their complete relationships enter a print scene', () => {
  const route = { kind: 'cubic', start: { x: -5, y: 0 }, end: { x: 32, y: 12 },
    control1: { x: 4, y: 1 }, control2: { x: 23, y: 12 } };
  const node = (id, x, y) => ({ id, label: id, x, y, color: '#815443', radius: 7 });
  const edge = (source, target) => ({ source, target, route, color: '#a30205', label: '复核' });
  const scene = {
    nodes: [node('a', -10, 0), node('b', 40, 12), node('c', 50, 30), node('unplaced', Infinity, 0)],
    edges: [edge('a', 'b'), edge('b', 'c'), edge('a', 'unplaced')],
    palette: { paper: '#f6f0e1', ink: '#201d17', accent: '#96442b' }, fontFamily: 'serif',
  };
  for (const view of [{ ids: new Set(['a', 'b', 'unplaced']) }, { viewport: { x: -10, y: 0, width: 50, height: 18 } }]) {
    const crop = cropGraphPrintScene(scene, view);
    assert.deepEqual(crop.nodes, scene.nodes.slice(0, 2));
    assert.deepEqual(crop.edges, [scene.edges[0]]);
    assert.equal(crop.edges[0].route, route);
    assert.deepEqual(crop.palette, scene.palette);
  }
  assert.equal(scene.edges.length, 3);
});

test('a retake retains visible IDs, offers only direct neighbors, and uses current edges', () => {
  const node = (id, x) => ({ id, label: id, x, y: 5, color: '#812343', radius: 7 });
  const edge = (source, target) => ({ source, target, label: '', arrow: true, color: '#812343',
    route: { kind: 'line', start: { x: 20, y: 0 }, end: { x: 10, y: 0 } } });
  const scene = {
    nodes: [node('a', 10), node('b', 20), node('adjacent', 30), node('second-hop', 40), node('unplaced', Infinity)],
    edges: [edge('b', 'a'), edge('adjacent', 'a'), edge('adjacent', 'second-hop'), edge('unplaced', 'b'), edge('a', 'folded')],
    palette: { paper: '#f6f0e1', ink: '#201d17', accent: '#96442b' }, fontFamily: 'serif',
  };
  const oldIds = new Set(['a', 'b', 'deleted', 'folded']);
  const planned = planGraphPrintRetake(scene, oldIds);
  assert.deepEqual([...planned.retained], ['a', 'b']);
  assert.deepEqual(planned.scene.nodes.map(node => node.id), ['a', 'b', 'adjacent']);
  const revision = cropGraphPrintScene(planned.scene, { ids: planned.retained });
  assert.deepEqual(revision.edges, [scene.edges[0]]);
  assert.equal(revision.edges[0].target, 'a');
});

test('retakes keep the shared print positions after a deletion and include a far node when requested', () => {
  const node = (id, x, y) => ({ id, x, y, label: id, radius: 11, color: '#812343' });
  const scene = {
    nodes: [node('kept', 0, 15), node('removed', -175, -20), node('paired', 170, 50)], edges: [],
    palette: { paper: '#f6f0e1', ink: '#201d17', accent: '#96442b' }, fontFamily: 'serif',
  };
  const measure = text => text.length * 9;
  const original = composeGraphPrint(scene, '复核', 'landscape', measure);
  const legacy = { ...original, framing: undefined };
  const current = cropGraphPrintScene(scene, { ids: new Set(['kept', 'paired']) });
  for (const previous of [original, legacy]) {
    const result = composeGraphPrint(current, '复核', 'landscape', measure, undefined, previous);
    for (const { nodeId, x, y } of result.anchors) {
      const old = original.anchors.find(anchor => anchor.nodeId === nodeId);
      assert.ok(Math.hypot(x - old.x, y - old.y) < .000001);
    }
  }
  const expanded = composeGraphPrint({ ...current, nodes: [...current.nodes, node('far', 4200, 90)] },
    '复核', 'landscape', measure, undefined, original);
  assert.ok(expanded.framing.scale < original.framing.scale);
  assert.ok(expanded.anchors.every(anchor => anchor.x > 0 && anchor.x < expanded.width));
  assert.doesNotMatch(graphPrintHtml(expanded), /offsetX|offsetY|nodeId/);
});

test('the full long title survives wrapping and both page formats have stable aspect', () => {
  const title = '下一轮开始前记录完整测量条件 AVeryLongObservation 🧪';
  const measure = text => Array.from(text).length * 9;
  const lines = wrapGraphPrintText(title, 72, measure);
  assert.ok(lines.length > 2 && lines.every(line => measure(line) <= 72));
  assert.equal(lines.join('').replaceAll(' ', ''), title.replaceAll(' ', ''));
  const balanced = wrapGraphPrintText('一二三四五六七八九十一二三四五六七八九十末', 90, measure);
  assert.equal(balanced.length, 3);
  assert.ok(balanced.at(-1).length >= 5, JSON.stringify(balanced));
  const landscape = graphPrintSize('landscape'), square = graphPrintSize('square');
  assert.ok(landscape.width > landscape.height);
  assert.equal(square.width, square.height);
});

test('the offline page contains only rendered marks with escaped labels and preserved vector geometry', async () => {
  const caption = '<script>alert("纸白")</script> & 复核';
  const nodes = [
    { id: 'private-file-path.md', x: 0, y: 0, radius: 9, label: '正文可见标题', color: '#bf6c51', note: 'private-note-secret' },
    { id: 'visible', x: 180, y: 80, radius: 5, label: '</text><image onload=alert(1)>', color: '#772311' },
  ];
  const route = { kind: 'cubic', start: { x: 11, y: 6 }, control1: { x: 48, y: 12 },
    control2: { x: 132, y: 57 }, end: { x: 173, y: 72 } };
  const page = composeGraphPrint({ nodes, edges: [{ source: nodes[0].id, target: nodes[1].id,
    route, lineStyle: 'dash-4', arrow: true, color: '#772311', label: '图面关系' }],
  palette: { paper: '#f6f0e1', ink: '#1f1b19', accent: '#aa5334' }, fontFamily: '"NodeSpace 宋体", serif' },
  caption, 'landscape', text => Array.from(text).length * 7);
  assert.equal(page.marks.find(mark => mark.kind === 'path').route.kind, route.kind);
  const html = graphPrintHtml(page);
  assert.match(html, /viewBox="0 0 960 600"/);
  assert.match(html, /id="large"[^>]*type="radio"/);
  assert.match(html, /C [\d.]+ [\d.]+ [\d.]+ [\d.]+ [\d.]+ [\d.]+"/);
  assert.match(html, /stroke-dasharray="4 6"/);
  assert.match(html, /<polygon /);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;\/text&gt;&lt;image/);
  assert.match(html, /Content-Security-Policy[^>]+default-src 'none'/);
  assert.doesNotMatch(html, /<script\b|<image\b|private-note-secret|private-file-path.md/);
  const file = await graphPrintFile(page, 'html');
  assert.equal(file.type, 'text/html;charset=utf-8');
  assert.equal(await file.text(), html);
});

test('print marks preserve two distinct lanes, the measured bend and the dash phase across fading segments', () => {
  const nodes = [{ id: 'a', x: 0, y: 0, radius: 10, label: '甲', color: '#916453' }, { id: 'b', x: 260, y: 0, radius: 10, label: '乙', color: '#916453' }];
  const start = { x: 11, y: 0 }, end = { x: 243, y: 0 };
  const route = { kind: 'line', start, end };
  const bend = [{ ...start, progress: 0, opacity: 1 }, { x: 84, y: 0, progress: .3, opacity: 1 },
    { x: 127, y: 29, progress: .5, opacity: .3 }, { x: 170, y: 0, progress: .7, opacity: 1 }, { ...end, progress: 1, opacity: 1 }];
  const separate = { kind: 'quadratic', start: { x: end.x, y: -3 }, end: { x: start.x, y: -3 }, control: { x: 130, y: -43 } };
  const page = composeGraphPrint({ nodes, edges: [
    { source: 'a', target: 'b', label: '测量', route, clearance: { mode: 'bend', points: bend }, lineStyle: 'dash-4', arrow: true, color: '#916453' },
    { source: 'b', target: 'a', label: '复核', route: separate, arrow: true, color: '#916453' },
  ], palette: { paper: '#f6f0e1', ink: '#27211d', accent: '#916453' }, fontFamily: 'serif' }, '', 'landscape', text => text.length * 12);
  const paths = page.marks.filter(mark => mark.kind === 'path' && mark.stroke.width === 1.45);
  const bendRuns = paths.filter(mark => mark.vertices);
  assert.equal(bendRuns.length, 3);
  const scale = (page.anchors[1].x - page.anchors[0].x) / 260;
  assert.equal(bendRuns[1].vertices[1].y, page.anchors[0].y + 29 * scale);
  assert.equal(bendRuns[1].stroke.dashOffset, -73 * scale);
  assert.ok(bendRuns[1].stroke.opacity < bendRuns[0].stroke.opacity);
  assert.deepEqual(bendRuns[0].vertices.at(-1), bendRuns[1].vertices[0]);
  assert.equal(paths.at(-1).route.kind, 'quadratic');
  const leaders = page.marks.filter(mark => mark.kind === 'path' && mark.stroke.width === .75);
  assert.equal(leaders.length, 2);
  assert.ok(leaders[0].route.start.y > page.anchors[0].y && leaders[1].route.start.y < page.anchors[0].y);
  const html = graphPrintHtml(page);
  assert.match(html, /stroke-dashoffset="-[\d.]+"/);
  assert.match(html, /<path d="M [\d. ]+L [\d. ]+L [\d. ]+"/);
  assert.match(html, />测量<\/tspan>/);
  assert.match(html, />复核<\/tspan>/);
});

test('a tall formula is placed as one title with a local image and an escaped description', () => {
  const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2X8AAAAASUVORK5CYII=';
  const label = '折射 </title> $x^2$';
  const scene = {
    nodes: [{ id: 'a', x: 0, y: 0, radius: 8, color: '#a85f36', label, card: { width: 180, height: 100 } }],
    edges: [], palette: { paper: '#f6f0e1', ink: '#201d17', accent: '#96442b' }, fontFamily: 'serif',
  };
  const formulas = new Map([['a', { dataUrl, width: 95, height: 72 }]]);
  const page = composeGraphPrint(scene, '', 'landscape', text => text.length * 7, formulas);
  const card = page.marks.find(mark => mark.kind === 'rect');
  const image = page.marks.find(mark => mark.kind === 'formula');
  assert.equal(image.width, 95);
  assert.equal(image.height, 72);
  assert.ok(image.x > card.x && image.x + image.width < card.x + card.width);
  assert.ok(image.y > card.y && image.y + image.height < card.y + card.height);
  assert.ok(!page.marks.some(mark => mark.kind === 'text'));
  const html = graphPrintHtml(page);
  assert.ok(html.includes(`href="${dataUrl}"`));
  assert.match(html, /折射 &lt;\/title&gt;/);
  assert.match(html, /img-src data:/);
  image.dataUrl = 'https://example.test/remote-art.png';
  assert.doesNotMatch(graphPrintHtml(page), /<image|example\.test/);
});

test('Android graph-print export preserves staged bytes and cleans up on success, cancellation or failure', async () => {
  const source = ts.createSourceFile('saf-bridge.ts', await readFile(new URL('../src/saf-bridge.ts', import.meta.url), 'utf8'),
    ts.ScriptTarget.ES2022, true);
  const declaration = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'safSaveGraphPrint');
  const { outputText } = ts.transpileModule(declaration.getText(source).replace('export ', ''),
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } });
  const makeSave = new Function('Filesystem', 'plugin', 'Directory', 'crypto', 'FileReader', `${outputText}\nreturn safSaveGraphPrint;`);
  class MockReader {
    async readAsDataURL(blob) {
      this.result = `data:${blob.type};base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
      this.onload();
    }
  }
  for (const [extension, blob, completed] of [
    ['html', new Blob(['简报 🌿'], { type: 'text/html' }), true],
    ['png', new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)], { type: 'image/png' }), false],
    ['png', new Blob([Uint8Array.of(137, 80, 78, 71)], { type: 'image/png' }), 'fail'],
  ]) {
    const cacheName = `nodespace-print-fixture.${extension}`;
    const fileName = `试验图.${extension}`;
    const expected = Buffer.from(await blob.arrayBuffer());
    let saved;
    let cleanup = false;
    const filesystem = {
      async writeFile({ path, data, directory, encoding }) {
        assert.equal(path, cacheName);
        assert.equal(directory, 'CACHE');
        assert.equal(encoding, undefined);
        saved = Buffer.from(data, 'base64');
      },
      async deleteFile({ path }) { assert.equal(path, cacheName); cleanup = true; },
    };
    const save = makeSave(filesystem, () => ({ async saveGraphPrint(target) {
      assert.deepEqual(target, { fileName, cacheName });
      assert.deepEqual(saved, expected);
      if (completed === 'fail') throw Error('provider copy failed');
      return { saved: completed };
    } }), { Cache: 'CACHE' }, { randomUUID: () => 'fixture' }, MockReader);
    if (completed === 'fail') await assert.rejects(save(fileName, blob, extension), /provider copy failed/);
    else assert.equal(await save(fileName, blob, extension), completed);
    assert.equal(cleanup, true);
  }
});

test('a print cover tracks the saved circle and card centers without changing the displayed composition', () => {
  const composition = composeGraphPrint({
    nodes: [{ id: 'one', label: '试验', x: 10, y: -15, radius: 8, color: '#a67849', hollow: true },
      { id: 'two', label: '观察', x: 140, y: 70, radius: 16, color: '#b9877a', card: { width: 112, height: 80 } }],
    edges: [], palette: { paper: '#201d17', ink: '#fff2ea', accent: '#c5856d' }, fontFamily: 'serif',
  }, '论文里的线索', 'square', text => text.length * 7);
  const artwork = buildWorkbenchPrintCover({ id: 'figure', composition, edgeCount: 0 });
  const centers = composition.anchors.map(({ nodeId, x, y }) => ({ nodeId, x, y }));
  assert.deepEqual(artwork.motion.points.map(({ id, x, y }) => ({ nodeId: id, x, y })), centers);
  const focused = buildWorkbenchPrintCover({ id: 'figure', composition, edgeCount: 0 }, 'two');
  assert.deepEqual(focused.motion.points, [artwork.motion.points[1]]);
  const group = /<g class="ns-print-motion-anchors" opacity="0" aria-hidden="true">(.*?)<\/g>/.exec(artwork.svg);
  assert.ok(group);
  const radii = [...group[1].matchAll(/\br="([\d.]+)"/g)].map(match => Number(match[1]));
  assert.ok(radii[0] > 8 && radii[1] > radii[0]);
  assert.match(artwork.svg, /论文里的线索/);
  assert.match(artwork.svg, /viewBox="0 0 760 760"/);
  assert.doesNotMatch(graphPrintHtml(composition), /ns-print-motion-anchors|nodeId/);
});

test('a saved print matches exact artwork before enlarged nearby targets and can navigate old prints', () => {
  const page = {
    anchors: [
      { nodeId: 'legacy-large', x: 60, y: 60 },
      { nodeId: 'nearby-dot', x: 105, y: 60, label: '原来的标题', titleBounds: { x: 104, y: 72, width: 100, height: 14 } },
      { nodeId: 'below', x: 80, y: 105 },
    ],
    marks: [
      { kind: 'rect', x: 25, y: 45, width: 70, height: 30, radius: 7 },
      { kind: 'circle', x: 105, y: 60, radius: 2 },
      { kind: 'circle', x: 80, y: 105, radius: 8 },
      { kind: 'circle', x: 80, y: 105, radius: 3 },
    ],
  };
  const targets = graphPrintTargets(page);
  assert.equal(targets[0].body.kind, 'rect');
  assert.equal(targets[2].body.radius, 8);
  assert.equal(hitGraphPrintTarget(targets, 93, 60, 16).nodeId, 'legacy-large');
  assert.equal(hitGraphPrintTarget(targets, 105, 60, 16).nodeId, 'nearby-dot');
  assert.equal(hitGraphPrintTarget(targets, 190, 80, 0).nodeId, 'nearby-dot');
  assert.equal(hitGraphPrintTarget(targets, 140, 22, 16), undefined);
  assert.equal(stepGraphPrintTarget(targets, targets[0], 1, 0).nodeId, 'nearby-dot');
  assert.equal(stepGraphPrintTarget(targets, targets[0], 0, 1).nodeId, 'below');
  assert.equal(stepGraphPrintTarget(targets, targets[0], -1, 0), undefined);
});
