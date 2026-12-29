const fs = require('fs');
const path = require('path');
const { resolveGraphDirectory } = require('./graph-folder.cjs');

const MEDIA_EXTENSIONS = new Map([
  ['.png', 'image'], ['.jpg', 'image'], ['.jpeg', 'image'], ['.gif', 'image'],
  ['.webp', 'image'], ['.svg', 'image'], ['.bmp', 'image'],
  ['.mp3', 'audio'], ['.wav', 'audio'], ['.ogg', 'audio'], ['.flac', 'audio'],
  ['.aac', 'audio'], ['.m4a', 'audio'],
  ['.mp4', 'video'], ['.webm', 'video'], ['.mov', 'video'], ['.avi', 'video'],
  ['.mkv', 'video'], ['.pdf', 'pdf'],
]);

const SKIPPED_DIRECTORIES = new Set(['.obsidian', '.git', '.trash', '.nodespace', 'node_modules']);

function normalizeRelativePath(value) {
  return String(value || '').split(path.sep).join('/').replace(/^\/+/, '');
}

function countMarkdownHeadings(markdown) {
  let fenced = false;
  let count = 0;
  for (const line of String(markdown || '').split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (!fenced && /^\s{0,3}#{1,6}\s+\S/.test(line)) count++;
  }
  return count;
}

function markdownDocumentTitle(markdown) {
  const frontmatter = String(markdown || '').match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  const frontmatterTitle = frontmatter?.[1]?.match(/^(?:title|name):\s*["']?([^\r\n"']+)/im);
  if (frontmatterTitle?.[1]?.trim()) return frontmatterTitle[1].trim();
  const heading = String(markdown || '').match(/^\s{0,3}#\s+(.+)$/m);
  if (heading?.[1]?.trim()) return heading[1].trim();
  return undefined;
}

function decodeLinkPart(value) {
  const clean = String(value || '').trim().replace(/^<|>$/g, '');
  try { return decodeURIComponent(clean); } catch { return clean; }
}

function splitLinkTarget(value, syntax) {
  // In a Markdown URL, an encoded delimiter belongs to its filename or fragment.
  const destination = syntax === 'markdown' ? value.trim() : decodeLinkPart(value);
  if (destination.startsWith('^^')) return { target: '', block: destination.slice(2).trim(), search: true };
  const hash = destination.indexOf('#');
  const target = decodeLinkPart((hash >= 0 ? destination.slice(0, hash) : destination).replace(/\?.*$/, ''));
  if (hash < 0) return { target };
  const fragment = decodeLinkPart(destination.slice(hash + 1)).trim();
  if (!target && (fragment.startsWith('#') || fragment.startsWith('^') && !/^[A-Za-z\d-]+$/.test(fragment.slice(1)))) {
    return { target, heading: fragment, search: true };
  }
  if (fragment.startsWith('^') && /^[A-Za-z\d-]+$/.test(fragment.slice(1))) return { target, block: fragment.slice(1) };
  return fragment ? { target, heading: fragment } : { target };
}

const MARKDOWN_LINK_END = /^(?:[ \t]+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\)))?[ \t]*\)/;
const MAX_MARKDOWN_LINK_NESTING = 32;

function markdownDestinationAt(line, start) {
  const rest = line.slice(start);
  if (/^[ \t]*</.test(rest)) {
    const destination = rest.match(/^[ \t]*<((?:\\.|[^<>\\])*)>/);
    if (!destination) return;
    const close = rest.slice(destination[0].length).match(MARKDOWN_LINK_END);
    if (close) return { value: destination[1], end: start + destination[0].length + close[0].length };
    return;
  }

  let depth = 0;
  for (let cursor = 0; cursor < rest.length; cursor++) {
    const character = rest[cursor];
    if (character === '\\' && /[\\()<>]/.test(rest[cursor + 1] || '')) {
      cursor++;
      continue;
    }
    if (depth === 0 && /[ \t)]/.test(character)) {
      const close = rest.slice(cursor).match(MARKDOWN_LINK_END);
      if (close) return { value: rest.slice(0, cursor).trim(), end: start + cursor + close[0].length };
      while (/[ \t]/.test(rest[cursor + 1] || '')) cursor++;
    }
    if (character === '(' && ++depth > MAX_MARKDOWN_LINK_NESTING) return;
    if (character === ')') depth--;
  }
}

/** Lightweight scan metadata. The renderer owns authoritative resolution; the
 * desktop scanner only records occurrences while the file is already in RAM. */
function extractObsidianLinks(markdown) {
  const lines = String(markdown || '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const links = [];
  let fenceMarker = '';
  let inComment = false;
  let frontmatter = lines[0]?.trim() === '---';
  let sourceHeading;
  for (let index = 0; index < lines.length; index++) {
    const original = lines[index];
    if (frontmatter) {
      if (index > 0 && original.trim() === '---') frontmatter = false;
      continue;
    }
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(original);
    if (fenceMarker) {
      if (fence && fence[1][0] === fenceMarker[0] && fence[1].length >= fenceMarker.length && !fence[2].trim()) fenceMarker = '';
      continue;
    }
    if (fence && (fence[1][0] === '~' || !fence[2].includes('`'))) {
      fenceMarker = fence[1];
      continue;
    }
    let line = original;
    if (inComment) {
      const end = line.indexOf('-->');
      if (end < 0) continue;
      line = line.slice(end + 3);
      inComment = false;
    }
    line = line.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<!--.*$/, () => { inComment = true; return ' '; });
    line = line.replace(/`+[^`]*`+/g, match => ' '.repeat(match.length));
    const heading = line.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
    if (heading) sourceHeading = heading[1].trim();

    for (const match of line.matchAll(/(!?)\[\[([^\]\n]+)\]\]/g)) {
      const pipe = match[2].indexOf('|');
      const destination = pipe >= 0 ? match[2].slice(0, pipe) : match[2];
      const alias = pipe >= 0 ? match[2].slice(pipe + 1).trim() : '';
      const parts = splitLinkTarget(destination, 'wikilink');
      links.push({
        raw: match[0], syntax: 'wikilink', disposition: match[1] ? 'embed' : 'link', target: parts.target,
        ...(parts.heading ? { heading: parts.heading } : {}), ...(parts.block ? { block: parts.block } : {}),
        ...(alias ? { alias } : {}), ...(parts.search ? { search: true } : {}), line: index + 1, column: (match.index || 0) + 1, ...(sourceHeading ? { sourceHeading } : {}),
      });
    }
    const markdownLink = /(!?)\[([^\]\n]*)\]\(/g;
    let match;
    while ((match = markdownLink.exec(line))) {
      const parsed = markdownDestinationAt(line, markdownLink.lastIndex);
      if (!parsed) continue;
      markdownLink.lastIndex = parsed.end;
      const destination = parsed.value.replace(/\\([\\()<>])/g, '$1').trim();
      if (!destination || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(destination)) continue;
      const parts = splitLinkTarget(destination, 'markdown');
      links.push({
        raw: line.slice(match.index, parsed.end), syntax: 'markdown', disposition: match[1] ? 'embed' : 'link', target: parts.target,
        ...(parts.heading ? { heading: parts.heading } : {}), ...(parts.block ? { block: parts.block } : {}),
        ...(match[2].trim() ? { alias: match[2].trim() } : {}), line: index + 1,
        column: (match.index || 0) + 1,
        ...(sourceHeading ? { sourceHeading } : {}), ...(parts.search ? { search: true } : {}),
      });
    }
  }
  return links.sort((left, right) => left.line - right.line || (left.column || 0) - (right.column || 0));
}

function markdownAliases(markdown) {
  const frontmatter = String(markdown || '').match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1] || '';
  const aliases = [];
  const inline = frontmatter.match(/^(?:aliases?|alias):\s*(.+)$/im)?.[1]?.trim();
  if (inline) {
    const value = inline.replace(/^\[|\]$/g, '');
    for (const alias of value.split(',').map(item => item.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)) aliases.push(alias);
  }
  const block = frontmatter.match(/^(?:aliases?|alias):\s*\r?\n((?:\s*-\s*[^\r\n]+\r?\n?)*)/im)?.[1] || '';
  for (const match of block.matchAll(/^\s*-\s*['"]?(.+?)['"]?\s*$/gm)) if (match[1].trim()) aliases.push(match[1].trim());
  return [...new Set(aliases)].slice(0, 24);
}

function markdownExcerpt(markdown, limit = 280) {
  const text = String(markdown || '')
    .replace(/^---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/, '')
    .replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, ' ')
    .replace(/<!--([\s\S]*?)-->/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/!\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g, '$2 $1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g, '$2 $1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*(?:>|[-*+]|\d+[.)])\s*/gm, '')
    .replace(/[*_~`|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > limit ? `${text.slice(0, Math.max(1, limit - 1)).trimEnd()}…` : text;
}

function describeNote(common, markdown) {
  const documentTitle = markdownDocumentTitle(markdown);
  return {
    ...common,
    kind: 'markdown',
    title: path.basename(common.name, path.extname(common.name)),
    ...(documentTitle ? { documentTitle } : {}),
    aliases: markdownAliases(markdown),
    excerpt: markdownExcerpt(markdown),
    links: extractObsidianLinks(markdown),
    headingCount: countMarkdownHeadings(markdown),
    charCount: markdown.length,
    hasFrontmatter: /^---\s*\r?\n/.test(markdown),
  };
}

function readMarkdownNote(absolutePath, common) {
  return describeNote(common, fs.readFileSync(absolutePath, 'utf8'));
}

function scanVault(rootPath, graphFolderRelative, readNote = readMarkdownNote) {
  const root = path.resolve(rootPath);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error('Vault directory not found');
  }

  const notes = [];
  const attachments = [];
  const graphs = [];
  const directories = [];
  const graphLocation = resolveGraphDirectory(root, graphFolderRelative);
  const graphDirectory = graphLocation.graphRootPath;

  const walk = directory => {
    let entries = [];
    try { entries = fs.readdirSync(directory, { withFileTypes: true }); }
    catch { return; }
    if (directory !== root) directories.push(normalizeRelativePath(path.relative(root, directory)));
    entries.sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const absolutePath = path.join(directory, entry.name);
      const relativePath = normalizeRelativePath(path.relative(root, absolutePath));
      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.') && !SKIPPED_DIRECTORIES.has(entry.name)) walk(absolutePath);
        continue;
      }
      if (!entry.isFile()) continue;
      const extension = path.extname(entry.name).toLowerCase();
      const isGraph = extension === '.json' && (absolutePath === graphDirectory || absolutePath.startsWith(graphDirectory + path.sep));
      const mediaKind = MEDIA_EXTENSIONS.get(extension);
      if (extension !== '.md' && !isGraph && !mediaKind) continue;
      let stat;
      try { stat = fs.statSync(absolutePath, { bigint: true }); } catch { continue; }
      const fileId = stat.ino > 0n ? `${stat.dev}:${stat.ino}` : undefined;
      const mtime = Number(stat.mtimeMs) + Number(stat.mtimeNs % 1_000_000n) / 1e6;
      const common = { path: relativePath, name: entry.name, size: Number(stat.size), mtime,
        ...(fileId ? { fileId } : {}) };
      if (extension === '.md') {
        try { notes.push(readNote(absolutePath, common, stat)); }
        catch { notes.push(describeNote(common, '')); }
      } else if (isGraph) {
        graphs.push({ ...common, kind: 'graph' });
      } else {
        attachments.push({ ...common, kind: mediaKind });
      }
    }
  };

  walk(root);
  return {
    rootPath: root,
    name: path.basename(root),
    isObsidianVault: graphLocation.isObsidianVault,
    graphRootPath: graphDirectory,
    graphRootRelative: graphLocation.graphRootRelative,
    graphRootSource: graphLocation.source,
    notes,
    attachments,
    graphs,
    directories,
    stats: {
      notes: notes.length,
      attachments: attachments.length,
      graphs: graphs.length,
      headings: notes.reduce((sum, note) => sum + note.headingCount, 0),
    },
  };
}

function sameFileVersion(previous, current) {
  return previous.dev === current.dev && previous.ino === current.ino
    && previous.size === current.size && previous.mtimeMs === current.mtimeMs
    && previous.ctimeMs === current.ctimeMs && previous.mode === current.mode
    && previous.mtimeNs === current.mtimeNs && previous.ctimeNs === current.ctimeNs;
}

/** Retain metadata only for readable notes still present in the latest scan of this Vault. */
function createVaultScanner() {
  let lastRoot;
  let cachedNotes = new Map();
  return (rootPath, graphFolderRelative) => {
    const root = path.resolve(rootPath);
    const previous = root === lastRoot ? cachedNotes : new Map();
    const next = new Map();
    const index = scanVault(root, graphFolderRelative, (absolutePath, common, stat) => {
      const cached = previous.get(common.path);
      let note;
      if (cached && sameFileVersion(cached.stat, stat)) {
        fs.accessSync(absolutePath, fs.constants.R_OK);
        note = cached.note;
      } else {
        note = readMarkdownNote(absolutePath, common);
      }
      next.set(common.path, { stat, note });
      return note;
    });
    cachedNotes = next;
    lastRoot = root;
    return index;
  };
}

module.exports = {
  MEDIA_EXTENSIONS,
  countMarkdownHeadings,
  createVaultScanner,
  extractObsidianLinks,
  markdownExcerpt,
  normalizeRelativePath,
  sameFileVersion,
  scanVault,
};
