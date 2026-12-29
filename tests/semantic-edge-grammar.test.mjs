import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { inlineNodeRadiusModule } from './helpers/node-radius-module.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function transpiledModule(relativePath) {
  let source = inlineNodeRadiusModule(await readFile(path.join(root, relativePath), 'utf8'));
  if (source.includes("'../group-membership'")) {
    const groupSource = await readFile(path.join(root, 'src', 'group-membership.ts'), 'utf8');
    const groupOutput = ts.transpileModule(groupSource, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const groupUrl = `data:text/javascript;base64,${Buffer.from(groupOutput).toString('base64')}`;
    source = source.replaceAll("'../group-membership'", `'${groupUrl}'`);
  }
  if (source.includes("'../hierarchy-motion'")) {
    const motionSource = await readFile(path.join(root, 'src', 'hierarchy-motion.ts'), 'utf8');
    const motionOutput = ts.transpileModule(motionSource, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const motionUrl = `data:text/javascript;base64,${Buffer.from(motionOutput).toString('base64')}`;
    source = source.replaceAll("'../hierarchy-motion'", `'${motionUrl}'`);
  }
  if (source.includes("'./semantic-zoom'")) {
    const zoomSource = await readFile(path.join(root, 'src', 'semantic-zoom.ts'), 'utf8');
    const zoomOutput = ts.transpileModule(zoomSource, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const zoomUrl = `data:text/javascript;base64,${Buffer.from(zoomOutput).toString('base64')}`;
    source = source.replaceAll("'./semantic-zoom'", `'${zoomUrl}'`);
  }
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}

test('semantic edge grammar distinguishes facts, structure, and declared or textual direction', async () => {
  const { inferSemanticEdgeGrammar } = await transpiledModule('src/semantic-edge-grammar.ts');
  assert.deepEqual(inferSemanticEdgeGrammar({ label: '共同主题' }), {
    role: 'explicit', tentative: false, cue: '共同主题',
  });
  assert.equal(inferSemanticEdgeGrammar({ kind: 'hierarchy' }).role, 'structure');
  assert.equal(inferSemanticEdgeGrammar({ label: '属于这个主题' }).tentative, true);
  assert.deepEqual(inferSemanticEdgeGrammar({ arrow: true }), {
    role: 'directional', tentative: false, cue: 'arrow',
  });
  assert.equal(inferSemanticEdgeGrammar({ label: '这个观察导致下一步' }).role, 'directional');
  assert.deepEqual(inferSemanticEdgeGrammar({ relationType: 'cross-space-context', arrow: true }), {
    role: 'reference', tentative: false, cue: 'cross-space-context',
  });
});

test('route families are stable and geometrically distinct', async () => {
  const { buildSemanticEdgeRoute, inferSemanticEdgeGrammar, semanticEdgePoint } = await transpiledModule('src/semantic-edge-grammar.ts');
  const start = { x: 0, y: 0 }, end = { x: 120, y: 0 };
  const explicit = buildSemanticEdgeRoute(start, end, inferSemanticEdgeGrammar({}), 'a');
  const directional = buildSemanticEdgeRoute(start, end, inferSemanticEdgeGrammar({ arrow: true }), 'a');
  const directionalAgain = buildSemanticEdgeRoute(start, end, inferSemanticEdgeGrammar({ arrow: true }), 'a');
  const structure = buildSemanticEdgeRoute(start, { x: 80, y: 120 }, inferSemanticEdgeGrammar({ kind: 'hierarchy' }), 'a');
  assert.equal(explicit.kind, 'cubic');
  assert.equal(directional.kind, 'quadratic');
  assert.notEqual(semanticEdgePoint(explicit, 0.5).y, 0);
  assert.notEqual(semanticEdgePoint(directional, 0.5).y, 0);
  assert.ok(Math.abs(semanticEdgePoint(directional, 0.5).y) > Math.abs(semanticEdgePoint(explicit, 0.5).y));
  assert.deepEqual(directionalAgain, directional);
  assert.equal(structure.kind, 'cubic');
});

test('only tiny semantic gaps fall back to straight segments', async () => {
  const { buildSemanticEdgeRoute, inferSemanticEdgeGrammar } = await transpiledModule('src/semantic-edge-grammar.ts');
  const grammar = inferSemanticEdgeGrammar({ label: '共同主题' });
  assert.equal(buildSemanticEdgeRoute({ x: 0, y: 0 }, { x: 18, y: 0 }, grammar, 'short').kind, 'line');
  assert.equal(buildSemanticEdgeRoute({ x: 0, y: 0 }, { x: 32, y: 0 }, grammar, 'long-enough').kind, 'cubic');
});

test('opposing arrows have stable sides and fold projections leave the direct lanes in order', async () => {
  const { planParallelEdgeLanes } = await transpiledModule('src/parallel-edge-routes.ts');
  const edge = (index, sourceId, targetId, arrow, folded = false) => ({ index, sourceId, targetId, arrow, folded });
  const edges = [edge(0, 'a', 'b', true), edge(1, 'b', 'a', true), edge(2, 'b', 'a', false),
    edge(3, 'a', 'b', true), edge(4, 'a', 'c', true), edge(5, 'a', 'a', false)];
  const offsets = list => Object.fromEntries([...planParallelEdgeLanes(list)].map(([index, lane]) => [index, lane.offset]));
  const direct = offsets(edges);
  assert.deepEqual(Object.keys(direct), ['0', '1', '2', '3']);
  assert.equal(direct[2], 0);
  assert.ok(direct[1] < 0 && direct[0] > 0 && direct[3] > direct[0]);
  const folded = offsets([...edges, edge(6, 'a', 'b', true, true), edge(7, 'b', 'a', false, true)]);
  assert.deepEqual(Object.fromEntries(Object.entries(folded).slice(0, 4)), direct);
  assert.ok(folded[6] > direct[3] && folded[7] < direct[1]);
  assert.equal(offsets(edges.filter(edge => edge.index !== 0))[3], direct[0]);
  assert.equal(offsets(edges.filter(edge => edge.index !== 2))[1], direct[1]);
});

test('offset curves use separate ports and hit routes without losing the original arrow direction', async () => {
  const { buildParallelEdgeRoute, planParallelEdgeLanes } = await transpiledModule('src/parallel-edge-routes.ts');
  const { semanticEdgePoint, semanticEdgeTangent, sampleSemanticEdgeRoute } = await transpiledModule('src/semantic-edge-grammar.ts');
  const { hitTestEdge } = await transpiledModule('src/geometry/hit.ts');
  const a = { id: 'a', x: 0, y: 0 }, b = { id: 'b', x: 260, y: 0 };
  const edges = [{ source: 'a', target: 'b', arrow: true }, { source: 'b', target: 'a', arrow: true },
    { source: 'b', target: 'a', arrow: false }, { source: 'a', target: 'b', arrow: true }];
  const lanes = planParallelEdgeLanes(edges.map(({ source, target, arrow }, index) => ({ index, sourceId: source, targetId: target, arrow })));
  const cardBoundary = (ux, uy) => Math.min(32 / Math.abs(ux), 25 / Math.abs(uy)) + 1;
  const routes = edges.map(({ source, arrow }, index) => {
    const forward = source === 'a';
    return buildParallelEdgeRoute(forward ? a : b, forward ? b : a, forward, lanes.get(index), cardBoundary,
      (ux, uy) => cardBoundary(ux, uy) + (arrow ? 6 : 0));
  });
  for (const progress of [.1, .25, .5, .75, .9]) {
    const y = routes.map((route, index) => semanticEdgePoint(route, edges[index].source === 'a' ? progress : 1 - progress).y);
    assert.ok(y[1] < y[2] && y[2] < y[0] && y[0] < y[3]);
  }
  assert.ok(routes[3].end.y > routes[0].end.y);
  assert.ok(routes.every(route => [route.start, route.end].every(point => Math.min(point.x, b.x - point.x) > 32)));
  assert.deepEqual(routes.map(route => Math.sign(semanticEdgeTangent(route, 1).x)), [1, -1, -1, 1]);
  routes.forEach((route, index) => {
    const p = semanticEdgePoint(route, .5);
    assert.equal(hitTestEdge(p.x, p.y, edges, [a, b], 4, { renderedRoute: edge => sampleSemanticEdgeRoute(routes[edges.indexOf(edge)]) }), index);
  });
  assert.equal(buildParallelEdgeRoute(a, { x: 70, y: 0 }, true, lanes.get(0), cardBoundary, cardBoundary), undefined);
});

test('semantic solid routes receive a subtle under-stroke', async () => {
  const source = await readFile(path.join(root, 'src', 'pixi-edges.ts'), 'utf8');
  assert.match(source, /semanticMode && dashLen === 0/);
  assert.match(source, /drawTo\(glowG, contentWidth \+ 2\.8, baseColor, edgeAlpha \* 0\.12\)/);
});

test('painted semantic selection uses valid Pixi stroke opacity after motion fades', async t => {
  const { buildSync } = require('esbuild');
  const { outputFiles: [output] } = buildSync({
    entryPoints: [path.join(root, 'src', 'pixi-edges.ts')],
    external: ['pixi.js'],
    bundle: true, platform: 'node', format: 'esm', write: false,
  });
  const pixi = import.meta.resolve('pixi.js');
  const code = output.text.replaceAll('"pixi.js"', JSON.stringify(pixi));
  const { updateEdges } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  const { Container } = await import(pixi);
  const layer = new Container();
  t.after(() => layer.destroy({ children: true }));
  const nodes = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 160, y: 45 }];
  const graph = { nodes, edges: [{ source: 'a', target: 'b', kind: 'hierarchy' }], groups: [] };
  const opacity = (selection = {}, line = '_lineGfx') => {
    updateEdges(layer, graph, nodes, { hiddenNodes: new Set(), semanticMode: true, ...selection });
    const strokes = layer[line].context.instructions.filter(entry => entry.action === 'stroke');
    return [...new Set(strokes.map(entry => entry.data.style.alpha))];
  };
  const box = { boxSelectedEdgeIndices: new Set([0]) };
  assert.deepEqual(opacity(), [.6]);
  assert.deepEqual(opacity(box), [1]);
  assert.deepEqual(opacity({ selectedEdgeIndex: 0 }, '_selectedLineGfx'), [1]);
  const faded = .88 * 1.15 * .4;
  assert.deepEqual(opacity({ ...box, collapseEdgeFade: new Map([[0, .4]]) }), [faded]);
  assert.deepEqual(opacity({ alpha: -.15 }), [0]);
  assert.deepEqual(opacity(), [.6]);
});

test('semantic disclosure preserves the backbone and reveals labels with focus and zoom', async () => {
  const { semanticEdgeDisclosure } = await transpiledModule('src/semantic-edge-grammar.ts');
  const structure = { role: 'structure', tentative: false, cue: 'hierarchy' };
  const explicit = { role: 'explicit', tentative: false, cue: 'explicit' };
  const farStructure = semanticEdgeDisclosure(structure, 0.3, false, false);
  const farExplicit = semanticEdgeDisclosure(explicit, 0.3, false, false);
  assert.ok(farStructure.alphaMultiplier > farExplicit.alphaMultiplier);
  assert.ok(farExplicit.widthMultiplier > semanticEdgeDisclosure(explicit, 1, false, false).widthMultiplier);
  assert.equal(farExplicit.showLabel, false);
  assert.ok(semanticEdgeDisclosure(explicit, 0.44, true, true).labelAlpha > 0);
  assert.equal(semanticEdgeDisclosure(explicit, 0.8, true, true).showLabel, true);
  assert.equal(semanticEdgeDisclosure(explicit, 0.8, true, true).labelAlpha, 1);
  assert.ok(semanticEdgeDisclosure(explicit, 0.8, false, true).alphaMultiplier < 0.2);
});

test('curved semantic routes remain selectable through route-aware hit testing', async () => {
  const grammar = await transpiledModule('src/semantic-edge-grammar.ts');
  const { hitTestEdge } = await transpiledModule('src/geometry/hit.ts');
  const nodes = [{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 120, y: 0 }];
  const edges = [{ source: 'a', target: 'b', arrow: true }];
  const route = grammar.semanticEdgePolyline(edges[0], nodes[0], nodes[1]);
  const midpoint = route[Math.floor(route.length / 2)];
  assert.equal(hitTestEdge(midpoint.x, midpoint.y, edges, nodes, 0), null);
  assert.equal(hitTestEdge(midpoint.x, midpoint.y, edges, nodes, 0, { routePoints: grammar.semanticEdgePolyline }), 0);

  const explicitEdges = [{ source: 'a', target: 'b', label: '共同主题' }];
  const explicitRoute = grammar.semanticEdgePolyline(explicitEdges[0], nodes[0], nodes[1]);
  const explicitMidpoint = explicitRoute[Math.floor(explicitRoute.length / 2)];
  assert.notEqual(explicitMidpoint.y, 0);
  assert.equal(hitTestEdge(explicitMidpoint.x, explicitMidpoint.y, explicitEdges, nodes, 0, { routePoints: grammar.semanticEdgePolyline }), 0);
  const duplicateProjection = [...nodes, { id: 'a', x: 500, y: 500 }];
  assert.equal(hitTestEdge(60, 0, [{ source: nodes[0], target: nodes[1] }], duplicateProjection), 0);
});
