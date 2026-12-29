import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadModule() {
  const source = await readFile(path.join(root, 'src', 'space-navigation.ts'), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(output).toString('base64')}`);
}

test('space portal detail reveals monotonically while zooming in', async () => {
  const { spacePortalZoomProfile } = await loadModule();
  const samples = [0.25, 0.4, 0.55, 0.7, 0.9, 1.15].map(spacePortalZoomProfile);
  for (let index = 1; index < samples.length; index++) {
    for (const key of ['expansion', 'mapAlpha', 'labelAlpha', 'hintAlpha', 'borderAlpha']) {
      assert.ok(samples[index][key] >= samples[index - 1][key], `${key} must reveal monotonically`);
    }
    assert.ok(samples[index].bodyAlpha <= samples[index - 1].bodyAlpha, 'summary must yield to the interior map');
  }
  assert.equal(spacePortalZoomProfile(0.4).labelAlpha, 0);
  assert.ok(spacePortalZoomProfile(1.15).hintAlpha > 0.9);
  assert.equal(spacePortalZoomProfile(1.15).bodyAlpha, 0);
});

test('portal anchors survive canvas resize and clamp inside the destination', async () => {
  const { normalizeSpacePortalAnchor, resolveSpacePortalAnchor } = await loadModule();
  const sourceCanvas = { left: 200, top: 40, width: 1000, height: 700 };
  const portal = { left: 640, top: 310, width: 220, height: 140 };
  const anchor = normalizeSpacePortalAnchor(sourceCanvas, portal);
  assert.deepEqual(anchor, { centerX: 0.55, centerY: 0.4857142857142857, width: 220, height: 140 });
  const restored = resolveSpacePortalAnchor({ left: 40, top: 10, width: 600, height: 400 }, anchor);
  assert.equal(restored.width, 220);
  assert.equal(restored.height, 140);
  assert.ok(restored.left >= 40 && restored.left + restored.width <= 640);
  assert.ok(restored.top >= 10 && restored.top + restored.height <= 410);
});

test('expanded portal respects usable canvas insets', async () => {
  const { expandedSpacePortalRect } = await loadModule();
  assert.deepEqual(
    expandedSpacePortalRect({ left: 10, top: 20, width: 1000, height: 700 }, { left: 230, top: 64, right: 18, bottom: 24 }),
    { left: 240, top: 84, width: 752, height: 612 },
  );
});

test('desktop integration keeps portal disclosure and anchored transitions lightweight', async () => {
  const [main, pixi, css] = await Promise.all([
    readFile(path.join(root, 'src', 'main.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'pixi-nodes.ts'), 'utf8'),
    readFile(path.join(root, 'src', 'workspace-ui.css'), 'utf8'),
  ]);
  assert.match(pixi, /spacePortalZoomProfile/);
  assert.match(pixi, /_spacePortalViewport/);
  assert.match(main, /playSpacePortalEntryTransition/);
  assert.match(main, /playSpacePortalReturnTransition/);
  assert.match(main, /normalizeSpacePortalAnchor/);
  assert.match(main, /referenceNavigationInFlight\.add\(sourcePane\.index\)[\s\S]*?playSpacePortalEntryTransition[\s\S]*?finally \{[\s\S]*?referenceNavigationInFlight\.delete\(sourcePane\.index\)/);
  assert.match(main, /openTab\(journey\.originTab, pane\)[\s\S]*?referenceNavigationInFlight\.add\(pane\.index\)[\s\S]*?playSpacePortalReturnTransition[\s\S]*?finally \{[\s\S]*?referenceNavigationInFlight\.delete\(pane\.index\)/);
  assert.match(main, /const entryViewport = panePixi\(sourcePane\)[\s\S]*?captureSpacePortalAnchorForNode\(sourcePane, node\)[\s\S]*?await resolveSpaceReferenceTarget/);
  assert.match(css, /\.fg-space-transition-surface/);
  assert.doesNotMatch(main, /new PIXI\.Application[\s\S]*spaceTransition/);
});

test('a reference return restores the original selection and camera in the pane that started it', async () => {
  const main = await readFile(path.join(root, 'src', 'main.ts'), 'utf8');
  const handler = /returnFromResourceReference = (async \(\) => \{[\s\S]*?^  \});/m.exec(main)?.[1];
  assert.ok(handler);
  const origin = { index: 1, file: 'Current.json', selNode: 'current' };
  const other = { index: 0, file: 'Source.json', selNode: 'other' };
  const journey = {
    originTab: 'Source.json',
    selection: { node: { id: 'original' }, vaultPath: null, inspectorCompact: false },
    viewport: { centerX: 42, centerY: -31, scale: 1.4 },
  };
  const referenceJourneys = new Map([[origin.index, [journey]]]);
  const referenceNavigationInFlight = new Set();
  let focused = origin;
  let canOpen = false;
  const camera = [];
  const viewport = { setZoom: (...args) => camera.push(args), moveCenter: (...args) => camera.push(args) };
  const deps = {
    referenceJourneys, referenceNavigationInFlight, focusedPaneState: () => focused,
    async openTab(file, owner) {
      assert.equal(owner, origin);
      if (!canOpen) return false;
      focused = other;
      owner.file = file;
      owner.selNode = null;
      return true;
    },
    paneLoadedTab: pane => pane.file,
    paneRuntimeGraph: pane => ({ nodes: pane === origin ? [{ id: 'original' }] : [{ id: 'other' }] }),
    vaultPathFromTabId: () => null,
    fillNode: () => assert.fail('The focused other pane must keep its own inspector'),
    panePixi: pane => pane === origin ? { viewport } : undefined,
    draw() {}, syncVaultSpaceBreadcrumb() {},
  };
  const goBack = new Function(...Object.keys(deps), `return ${handler}`)(...Object.values(deps));
  await goBack();
  assert.deepEqual(referenceJourneys.get(origin.index), [journey]);
  assert.equal(referenceNavigationInFlight.size, 0);
  assert.deepEqual(camera, []);

  canOpen = true;
  await goBack();
  assert.equal(referenceJourneys.has(origin.index), false);
  assert.equal(referenceNavigationInFlight.size, 0);
  assert.equal(origin.selNode, 'original');
  assert.equal(other.selNode, 'other');
  assert.deepEqual(camera, [[1.4, false], [42, -31]]);
});
