import { drawGraphPrint, type GraphPrintComposition, type GraphPrintMark } from './graph-print';
import type { EdgePoint, SemanticEdgeRoute } from './semantic-edge-grammar';

export type GraphPrintFileType = 'png' | 'html';

const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const decimal = (value: number) => String(Math.round(value * 1000) / 1000);
const point = ({ x, y }: EdgePoint) => `${decimal(x)} ${decimal(y)}`;
const ink = (value: string, fallback = '#392e25') => /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
const isFormulaImage = (value: string) => /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(value);

export function graphPrintFormulaUrls(page: GraphPrintComposition) {
  return page.marks.flatMap(mark => mark.kind === 'formula' && isFormulaImage(mark.dataUrl) ? [mark.dataUrl] : []);
}

export async function loadGraphPrintFormulaImages(urls: Iterable<string>) {
  const loaded = await Promise.all([...new Set(urls)].map(async url => {
    const image = new Image();
    image.src = url;
    await image.decode();
    return [url, image] as const;
  }));
  return new Map(loaded);
}

function routePath(route: SemanticEdgeRoute) {
  const prefix = `M ${point(route.start)} `;
  if (route.kind === 'cubic') return `${prefix}C ${point(route.control1)} ${point(route.control2)} ${point(route.end)}`;
  if (route.kind === 'quadratic') return `${prefix}Q ${point(route.control)} ${point(route.end)}`;
  return `${prefix}L ${point(route.end)}`;
}

function svgMark(mark: GraphPrintMark): string {
  if (mark.kind === 'formula') {
    if (!isFormulaImage(mark.dataUrl)) return '';
    return `<image class="ns-print-formula" x="${decimal(mark.x)}" y="${decimal(mark.y)}" width="${decimal(mark.width)}" height="${decimal(mark.height)}" href="${mark.dataUrl}"><title>${xml(mark.label)}</title></image>`;
  }
  if (mark.kind === 'text') {
    const x = decimal(mark.x);
    const lines = mark.lines.map(({ text, width }, index) => {
      if (!text) return '';
      const y = decimal(mark.y + mark.lineHeight * index);
      const measure = width > 0 ? ` textLength="${decimal(width)}" lengthAdjust="spacingAndGlyphs"` : '';
      return `<tspan x="${x}" y="${y}"${measure}>${xml(text)}</tspan>`;
    }).join('');
    return `<text fill="${ink(mark.color)}" opacity="${mark.opacity ?? 1}" font-size="${decimal(mark.size)}" text-anchor="${mark.align === 'center' ? 'middle' : 'start'}" dominant-baseline="text-before-edge" xml:space="preserve">${lines}</text>`;
  }
  if (mark.kind === 'arrow') return `<polygon points="${mark.points.map(point).join(' ')}" fill="${ink(mark.color)}" opacity=".76"/>`;
  const stroke = mark.stroke
    ? ` stroke="${ink(mark.stroke.color)}" stroke-width="${decimal(mark.stroke.width)}" stroke-opacity="${mark.stroke.opacity ?? 1}"`
      + (mark.stroke.dash?.length ? ` stroke-dasharray="${mark.stroke.dash.map(decimal).join(' ')}"`
        + (mark.stroke.dashOffset ? ` stroke-dashoffset="${decimal(mark.stroke.dashOffset)}"` : '') : '')
    : '';
  if (mark.kind === 'path') {
    const geometry = mark.vertices?.length ? `M ${mark.vertices.map(point).join(' L ')}` : routePath(mark.route);
    return `<path d="${geometry}" fill="none"${stroke}/>`;
  }
  const fill = `fill="${mark.fill ? ink(mark.fill) : 'none'}" fill-opacity="${mark.fillOpacity ?? 1}"`;
  if (mark.kind === 'circle') return `<circle cx="${decimal(mark.x)}" cy="${decimal(mark.y)}" r="${decimal(mark.radius)}" ${fill}${stroke}/>`;
  return `<rect x="${decimal(mark.x)}" y="${decimal(mark.y)}" width="${decimal(mark.width)}" height="${decimal(mark.height)}" rx="${decimal(mark.radius ?? 0)}" ${fill}${stroke}/>`;
}

export function graphPrintSvg(page: GraphPrintComposition, motion: readonly (EdgePoint & { radius: number; color: string })[] = []): string {
  const { width, height } = page;
  const family = /^[\p{L}\p{N} ,.'"_-]+$/u.test(page.fontFamily) ? page.fontFamily : 'system-ui, sans-serif';
  const title = page.caption ? `图页 · ${xml(page.caption)}` : 'NodeSpace 图页';
  const tracks = motion.length ? `<g class="ns-print-motion-anchors" opacity="0" aria-hidden="true">${motion.map(dot =>
    `<circle cx="${decimal(dot.x)}" cy="${decimal(dot.y)}" r="${decimal(dot.radius)}" fill="${ink(dot.color)}"/>`).join('')}</g>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="group" aria-label="${title}" stroke-linejoin="round" stroke-linecap="round" font-family="${xml(family)}">
<title>${title}</title><rect width="${width}" height="${height}" fill="${ink(page.palette.paper, '#f6f0e1')}"/>
<g class="ns-print-artwork">${page.marks.map(svgMark).join('\n')}</g>${tracks}</svg>`;
}

export function graphPrintHtml(page: GraphPrintComposition): string {
  const { width, palette } = page;
  const paper = ink(palette.paper, '#f6f0e1'), text = ink(palette.ink), accent = ink(palette.accent);
  const title = page.caption ? `图页 · ${xml(page.caption)}` : 'NodeSpace 图页';
  const artwork = graphPrintSvg(page);
  return `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title}</title>
<style>
:root{--paper:${paper};--ink:${text};--accent:${accent};--page-width:${width}px;--large-width:${width * 2}px}
*{box-sizing:border-box}
body{margin:0;padding:clamp(8px,2vw,26px);background:color-mix(in srgb,var(--paper) 92%,var(--ink));color:var(--ink);font:14px/1.4 system-ui,sans-serif}
.reader{text-align:center}
.zoom-input{position:absolute;width:1px;height:1px;clip-path:inset(50%)}
.zoom-option{display:inline-flex;min-height:44px;align-items:center;padding:4px 13px;margin:0 2px 8px;border-radius:8px;white-space:nowrap;cursor:pointer}
.zoom-input:checked + .zoom-option{background:var(--paper);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ink) 20%,transparent);font-weight:650}
.zoom-input:focus-visible + .zoom-option,.viewport:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.viewport{max-height:calc(100dvh - 76px);padding:clamp(5px,1.4vw,16px);overflow:auto;overscroll-behavior:contain;border:1px solid color-mix(in srgb,var(--ink) 18%,transparent);border-radius:10px;text-align:start}
.sheet{width:min(100%,var(--page-width));margin-inline:auto;box-shadow:0 0 0 1px color-mix(in srgb,var(--ink) 16%,transparent)}
.sheet svg{display:block;width:100%;height:auto}
#actual:checked ~ .viewport .sheet{width:var(--page-width)}
#large:checked ~ .viewport .sheet{width:var(--large-width)}
@media print{body{padding:0;background:white}.zoom-option,.zoom-input{display:none}.viewport{padding:0;border:0;max-height:none;overflow:visible}.reader .viewport .sheet{width:100%!important;box-shadow:none}}
</style>
<body>
<main class="reader" aria-label="图页阅读">
<input class="zoom-input" id="fit" name="zoom" type="radio" checked><label class="zoom-option" for="fit">适合屏幕</label>
<input class="zoom-input" id="actual" name="zoom" type="radio"><label class="zoom-option" for="actual">原尺寸</label>
<input class="zoom-input" id="large" name="zoom" type="radio"><label class="zoom-option" for="large">放大</label>
<div class="viewport" tabindex="0" role="region" aria-label="图页预览"><div class="sheet">${artwork}</div></div>
</main>
</body>
</html>`;
}

export async function graphPrintFile(page: GraphPrintComposition, type: GraphPrintFileType): Promise<Blob> {
  if (type === 'html') return new Blob([graphPrintHtml(page)], { type: 'text/html;charset=utf-8' });
  const canvas = document.createElement('canvas');
  canvas.width = page.width * 2;
  canvas.height = page.height * 2;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('无法创建 PNG 图像');
  ctx.scale(2, 2);
  drawGraphPrint(ctx, page, await loadGraphPrintFormulaImages(graphPrintFormulaUrls(page)));
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('无法生成 PNG 图像'));
  }, 'image/png'));
}
