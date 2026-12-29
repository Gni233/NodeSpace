import katexStyles from 'katex/dist/katex.min.css?raw';
import titleStyles from './node-title-math.css?raw';
import { huawenCanvasFontAsset } from './local-canvas-font';
import type { GraphPrintFormulaArtwork, GraphPrintScene } from './graph-print';

const katexFonts = import.meta.glob<string>('/node_modules/katex/dist/fonts/*.woff2', {
  eager: true, query: '?url', import: 'default',
});
const fontRule = /src:url\(fonts\/([^)]*\.woff2)\)[^}]+/g;
let embeddedKatex: Promise<string> | undefined;
let embeddedHuawen: Promise<string> | undefined;

async function embeddedFont(url: string, mime: string) {
  const response = await fetch(new URL(url, document.baseURI));
  if (!response.ok) throw new Error('无法读取图页字体');
  const blob = new Blob([await response.arrayBuffer()], { type: mime });
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function katexExportStyles() {
  embeddedKatex ??= Promise.all([...katexStyles.matchAll(fontRule)].map(async ([, font]) => {
    const url = katexFonts[`/node_modules/katex/dist/fonts/${font}`];
    if (!url) throw new Error(`无法找到公式字体 ${font}`);
    return [font, await embeddedFont(url, 'font/woff2')] as const;
  })).then(entries => {
    const fonts = new Map(entries);
    return katexStyles.replace(fontRule, (_rule, font: string) => `src:url(${fonts.get(font)}) format("woff2")`);
  }).catch(error => { embeddedKatex = undefined; throw error; });
  return embeddedKatex;
}

async function exportStyles(family: string) {
  const asset = huawenCanvasFontAsset();
  if (asset && family.includes(asset.family)) {
    embeddedHuawen ??= embeddedFont(asset.url, 'font/ttf')
      .then(url => `@font-face{font-family:"${asset.family}";src:url(${url}) format("truetype")}`)
      .catch(error => { embeddedHuawen = undefined; throw error; });
  }
  const [katex, custom] = await Promise.all([katexExportStyles(), asset && family.includes(asset.family) ? embeddedHuawen : '']);
  return '*{box-sizing:border-box}' + katex + (custom ?? '') + titleStyles;
}

type FormulaTile = Omit<GraphPrintFormulaArtwork, 'dataUrl'> & { id: string; markup: string };
type PlacedTile = FormulaTile & { x: number; y: number };
const atlasLimit = 768;
const density = 4;

async function drawFormulaAtlas(tiles: PlacedTile[], styles: string, width: number, height: number) {
  const artwork = tiles.map(tile =>
    `<div style="position:absolute;left:${tile.x}px;top:${tile.y}px;width:${tile.width}px;height:${tile.height}px;overflow:hidden">${tile.markup}</div>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width * density}" height="${height * density}" viewBox="0 0 ${width} ${height}"><foreignObject width="${width}" height="${height}"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${width}px;height:${height}px"><style><![CDATA[${styles}]]></style>${artwork}</div></foreignObject></svg>`;
  const image = new Image();
  // The data URL keeps a foreignObject image origin-clean for canvas export.
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  return image;
}

export async function prepareGraphPrintFormulas(scene: GraphPrintScene) {
  const host = document.createElement('div');
  host.className = 'ns-formula-measure-host';
  host.setAttribute('aria-hidden', 'true');
  document.body.append(host);
  const tiles: FormulaTile[] = [];
  let styles: string;
  try {
    for (const node of scene.nodes) if (node.formula) host.append(node.formula.element);
    // A crop may include labels that the zoomed canvas had faded away.
    host.getBoundingClientRect();
    [styles] = await Promise.all([exportStyles(scene.fontFamily), document.fonts.ready]);
    const serializer = new XMLSerializer();
    for (const node of scene.nodes) {
      const formula = node.formula;
      if (!formula) continue;
      const { element } = formula;
      const width = element.offsetWidth, height = element.offsetHeight;
      if (!width || !height) continue;
      const scale = Math.min(1, formula.maxWidth / width, formula.maxHeight / height, 300 / width, 360 / height);
      element.style.transform = `translate(2px, 2px) scale(${scale})`;
      tiles.push({ id: node.id, width: Math.ceil(width * scale) + 4, height: Math.ceil(height * scale) + 4,
        markup: serializer.serializeToString(element) });
    }
  } finally {
    host.remove();
  }
  const results = new Map<string, GraphPrintFormulaArtwork>();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建公式图形');

  let rowX = 0, rowY = 0, rowHeight = 0, usedWidth = 0;
  let placed: PlacedTile[] = [];
  const capture = async () => {
    if (placed.length === 0) return;
    const atlas = await drawFormulaAtlas(placed, styles, usedWidth, rowY + rowHeight);
    for (const tile of placed) {
      canvas.width = tile.width * density;
      canvas.height = tile.height * density;
      ctx.drawImage(atlas, tile.x * density, tile.y * density, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
      results.set(tile.id, { width: tile.width, height: tile.height, dataUrl: canvas.toDataURL('image/png') });
    }
    rowX = rowY = rowHeight = usedWidth = 0;
    placed = [];
  };
  for (const tile of tiles) {
    if (rowX + tile.width > atlasLimit) {
      rowX = 0;
      rowY += rowHeight;
      rowHeight = 0;
    }
    if (rowY + tile.height > atlasLimit) await capture();
    placed.push({ ...tile, x: rowX, y: rowY });
    rowX += tile.width;
    usedWidth = Math.max(usedWidth, rowX);
    rowHeight = Math.max(rowHeight, tile.height);
  }
  await capture();
  return results;
}
