export interface DesktopWallpaperCapture {
  id: string;
  width: number;
  height: number;
}

function loadArtwork(svg: SVGSVGElement, width: number, height: number): Promise<HTMLImageElement> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('width', String(width));
  copy.setAttribute('height', String(height));
  const sourceShapes = svg.querySelectorAll('path, circle');
  copy.querySelectorAll<SVGElement>('path, circle').forEach((shape, index) => {
    const style = getComputedStyle(sourceShapes[index]);
    shape.style.fill = style.fill;
    shape.style.stroke = style.stroke;
    shape.style.strokeWidth = style.strokeWidth;
    shape.style.opacity = style.opacity;
  });
  copy.style.opacity = getComputedStyle(svg).opacity;
  const markup = new XMLSerializer().serializeToString(copy);
  const image = new Image();
  return new Promise((resolve, reject) => {
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('无法生成封面图像。'));
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup);
  });
}

export async function createDesktopWallpaperImage(frame: HTMLElement, { width, height }: DesktopWallpaperCapture): Promise<ArrayBuffer> {
  const bounds = frame.getBoundingClientRect();
  if (!bounds.width || !bounds.height) throw new Error('请先打开主界面的墙面预览。');
  const tiles = [...frame.querySelectorAll<HTMLElement>('.ns-home-desktop-tile')];
  if (!tiles.length) throw new Error('当前展位没有可用于桌面的图封面。');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('无法创建桌面图像。');
  ctx.fillStyle = getComputedStyle(frame).backgroundColor;
  ctx.fillRect(0, 0, width, height);
  const scale = Math.min(width / bounds.width, height / bounds.height);
  ctx.translate((width - bounds.width * scale) / 2, (height - bounds.height * scale) / 2);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.rect(0, 0, bounds.width, bounds.height);
  ctx.clip();

  const artwork = await Promise.all(tiles.map(async tile => {
    const box = tile.getBoundingClientRect();
    const background = getComputedStyle(tile).backgroundColor;
    const svg = tile.querySelector('svg')!;
    const rect = svg.getBoundingClientRect();
    const image = await loadArtwork(svg, rect.width, rect.height);
    return { box, background, rect, image };
  }));
  for (const { box, background, rect, image } of artwork) {
    ctx.fillStyle = background;
    ctx.fillRect(box.left - bounds.left, box.top - bounds.top, box.width, box.height);
    ctx.drawImage(image, rect.left - bounds.left, rect.top - bounds.top, rect.width, rect.height);
  }
  const png = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('无法导出桌面图像。')), 'image/png');
  });
  return png.arrayBuffer();
}
