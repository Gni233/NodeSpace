/** Preserve literal file names while constructing a URL for the media reader. */
export function toFileUrl(p: string): string {
  const encodePath = (value: string) => value.split('/').map(encodeURIComponent).join('/');
  if (/^[a-z]:[\\/]/i.test(p)) return `file:///${p[0].toLowerCase()}:${encodePath(p.slice(2).replace(/\\/g, '/'))}`;
  if (p.startsWith('\\\\')) {
    const [host, ...segments] = p.slice(2).replace(/\\/g, '/').split('/');
    try { return new URL(`file://${host}/${segments.map(encodeURIComponent).join('/')}`).href; }
    catch { return p; }
  }
  if (p.startsWith('/') && !p.startsWith('//')) return 'file://' + encodePath(p);
  return p;
}
