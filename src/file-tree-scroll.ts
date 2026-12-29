export function revealFileTreeRow(viewport: HTMLElement, row: HTMLElement, topInset = 0): void {
  if (!viewport.clientHeight) return;
  const top = viewport.getBoundingClientRect().top + viewport.clientTop;
  const bottom = top + viewport.clientHeight;
  const bounds = row.getBoundingClientRect();
  if (bounds.top < top + topInset) viewport.scrollTop += bounds.top - top - topInset;
  else if (bounds.bottom > bottom) viewport.scrollTop += bounds.bottom - bottom;
}
