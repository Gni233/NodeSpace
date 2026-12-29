export type ObsidianLinkSyntax = 'wikilink' | 'markdown';
export type ObsidianLinkDisposition = 'link' | 'embed';

export interface ObsidianLinkOccurrence {
  raw: string;
  syntax: ObsidianLinkSyntax;
  disposition: ObsidianLinkDisposition;
  target: string;
  heading?: string;
  block?: string;
  alias?: string;
  line: number;
  column?: number;
  sourceHeading?: string;
  /** Obsidian's [[## heading]] / [[^^ block]] search syntax is not a concrete relation. */
  search?: boolean;
}

export interface ObsidianLinkResource {
  path: string;
  name: string;
  kind: string;
  size: number;
  mtime: number;
  title?: string;
  documentTitle?: string;
  aliases?: string[];
  links?: ObsidianLinkOccurrence[];
}

export interface ObsidianLinkIndex {
  notes: ObsidianLinkResource[];
  attachments: ObsidianLinkResource[];
  graphs: ObsidianLinkResource[];
}

export type ObsidianLinkResolutionStatus = 'resolved' | 'missing' | 'ambiguous' | 'external' | 'search';

export interface ResolvedObsidianLink {
  status: ObsidianLinkResolutionStatus;
  occurrence: ObsidianLinkOccurrence;
  resource?: ObsidianLinkResource;
  candidates: ObsidianLinkResource[];
  displayLabel: string;
}

export interface ObsidianBacklink {
  source: ObsidianLinkResource;
  occurrence: ObsidianLinkOccurrence;
  resolution: ResolvedObsidianLink;
}

export interface ObsidianBlockDefinition {
  id: string;
  line: number;
  startLine: number;
  text: string;
  sourceHeading?: string;
}

const EXTERNAL_TARGET = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;
const BLOCK_ID = /^[A-Za-z\d-]+$/;

function decodeLinkPart(value: string): string {
  const clean = String(value || '').trim().replace(/^<|>$/g, '');
  try { return decodeURIComponent(clean); } catch { return clean; }
}

export function normalizeObsidianPath(value: string): string {
  const segments: string[] = [];
  for (const segment of decodeLinkPart(value).replace(/\\/g, '/').replace(/^\/+/, '').split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') { segments.pop(); continue; }
    segments.push(segment);
  }
  return segments.join('/');
}

function maskIgnoredMarkdown(markdown: string): string[] {
  const source = String(markdown || '').replace(/^\uFEFF/, '');
  const lines = source.split(/\r\n|\r|\n/);
  const masked: string[] = [];
  let fenceMarker = '';
  let inComment = false;
  let inFrontmatter = lines[0]?.trim() === '---';
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (inFrontmatter) {
      masked.push(' '.repeat(line.length));
      if (index > 0 && line.trim() === '---') inFrontmatter = false;
      continue;
    }
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fenceMarker) {
      if (fence && fence[1][0] === fenceMarker[0] && fence[1].length >= fenceMarker.length && !fence[2].trim()) fenceMarker = '';
      masked.push(' '.repeat(line.length));
      continue;
    }
    if (fence && (fence[1][0] === '~' || !fence[2].includes('`'))) {
      fenceMarker = fence[1];
      masked.push(' '.repeat(line.length));
      continue;
    }
    let result = '';
    let cursor = 0;
    while (cursor < line.length) {
      if (inComment) {
        const end = line.indexOf('-->', cursor);
        if (end < 0) { result += ' '.repeat(line.length - cursor); cursor = line.length; continue; }
        result += ' '.repeat(end + 3 - cursor);
        cursor = end + 3;
        inComment = false;
        continue;
      }
      const comment = line.indexOf('<!--', cursor);
      const tick = line.indexOf('`', cursor);
      const next = [comment, tick].filter(position => position >= 0).sort((a, b) => a - b)[0];
      if (next === undefined) { result += line.slice(cursor); break; }
      result += line.slice(cursor, next);
      if (next === comment) {
        result += '    ';
        cursor = next + 4;
        inComment = true;
        continue;
      }
      const run = line.slice(next).match(/^`+/)?.[0] || '`';
      const end = line.indexOf(run, next + run.length);
      if (end < 0) { result += ' '.repeat(line.length - next); break; }
      result += ' '.repeat(end + run.length - next);
      cursor = end + run.length;
    }
    masked.push(result.padEnd(line.length, ' '));
  }
  return masked;
}

function splitTarget(value: string, syntax: ObsidianLinkSyntax): { target: string; heading?: string; block?: string; search?: boolean } {
  // In a Markdown URL, an encoded delimiter belongs to its filename or fragment.
  const destination = syntax === 'markdown' ? value.trim() : decodeLinkPart(value);
  if (destination.startsWith('^^')) return { target: '', block: destination.slice(2).trim(), search: true };
  const hash = destination.indexOf('#');
  const target = decodeLinkPart((hash >= 0 ? destination.slice(0, hash) : destination).replace(/\?.*$/, ''));
  if (hash < 0) return { target };
  const fragment = decodeLinkPart(destination.slice(hash + 1)).trim();
  if (!target && (fragment.startsWith('#') || fragment.startsWith('^') && !BLOCK_ID.test(fragment.slice(1)))) {
    return { target, heading: fragment, search: true };
  }
  if (fragment.startsWith('^') && BLOCK_ID.test(fragment.slice(1))) return { target, block: fragment.slice(1) };
  return fragment ? { target, heading: fragment } : { target };
}

export function parseObsidianWikiLink(body: string): Pick<ObsidianLinkOccurrence, 'target' | 'heading' | 'block' | 'search' | 'alias'> {
  const pipe = body.indexOf('|');
  if (pipe < 0) return splitTarget(body, 'wikilink');
  const alias = body.slice(pipe + 1).trim();
  return { ...splitTarget(body.slice(0, pipe), 'wikilink'), ...(alias ? { alias } : {}) };
}

const MARKDOWN_LINK_END = /^(?:[ \t]+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\)))?[ \t]*\)/;
const MAX_MARKDOWN_LINK_NESTING = 32;

function markdownDestinationAt(line: string, start: number): { value: string; end: number } | undefined {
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

/** Extract links without interpreting them. Fenced code, inline code, comments,
 * and frontmatter are masked so examples do not become graph relations. */
export function extractObsidianLinks(markdown: string): ObsidianLinkOccurrence[] {
  const sourceLines = String(markdown || '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const maskedLines = maskIgnoredMarkdown(markdown);
  const occurrences: ObsidianLinkOccurrence[] = [];
  let sourceHeading: string | undefined;
  for (let index = 0; index < maskedLines.length; index++) {
    const masked = maskedLines[index];
    const original = sourceLines[index] || '';
    const heading = masked.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
    if (heading) sourceHeading = original.match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/)?.[1]?.trim() || heading[1].trim();

    for (const match of masked.matchAll(/(!?)\[\[([^\]\n]+)\]\]/g)) {
      const start = match.index || 0;
      const raw = original.slice(start, start + match[0].length);
      occurrences.push({
        raw,
        syntax: 'wikilink',
        disposition: match[1] ? 'embed' : 'link',
        ...parseObsidianWikiLink(match[2]),
        line: index + 1,
        column: start + 1,
        ...(sourceHeading ? { sourceHeading } : {}),
      });
    }

    const markdownLink = /(!?)\[([^\]\n]*)\]\(/g;
    let match: RegExpExecArray | null;
    while ((match = markdownLink.exec(masked))) {
      const parsed = markdownDestinationAt(masked, markdownLink.lastIndex);
      if (!parsed) continue;
      markdownLink.lastIndex = parsed.end;
      const destination = parsed.value.replace(/\\([\\()<>])/g, '$1').trim();
      if (!destination || EXTERNAL_TARGET.test(destination)) continue;
      const parts = splitTarget(destination, 'markdown');
      const start = match.index;
      occurrences.push({
        raw: original.slice(start, parsed.end),
        syntax: 'markdown',
        disposition: match[1] ? 'embed' : 'link',
        target: parts.target,
        ...(parts.heading ? { heading: parts.heading } : {}),
        ...(parts.block ? { block: parts.block } : {}),
        ...(match[2].trim() ? { alias: match[2].trim() } : {}),
        line: index + 1,
        column: start + 1,
        ...(sourceHeading ? { sourceHeading } : {}),
        ...(parts.search ? { search: true } : {}),
      });
    }
  }
  return occurrences.sort((left, right) => left.line - right.line || (left.column || 0) - (right.column || 0));
}

function withoutMarkdownExtension(value: string): string {
  return value.replace(/\.md$/i, '');
}

interface ResourceLookup {
  resources: ObsidianLinkResource[];
  paths: Map<string, number[]>;
  names: Map<string, number[]>;
  terms: Map<string, number[]>;
}

// Vault scans publish a new snapshot, so a changed library has a fresh lookup.
const resourceLookups = new WeakMap<ObsidianLinkIndex, ResourceLookup>();
type BacklinkLookup = Map<string, ObsidianBacklink[]>;
interface BacklinkBuild {
  lookup: BacklinkLookup;
  remaining: Generator<void>;
  background?: Promise<void>;
}
const backlinkLookups = new WeakMap<ObsidianLinkIndex, BacklinkLookup>();
const backlinkBuilds = new WeakMap<ObsidianLinkIndex, BacklinkBuild>();
const linkPathKey = (value: string) => normalizeObsidianPath(value).toLowerCase();
const compareLinkPaths = new Intl.Collator('zh-CN').compare;

function resourceLookup(index: ObsidianLinkIndex): ResourceLookup {
  const cached = resourceLookups.get(index);
  if (cached) return cached;
  const resources = [...(index.notes || []), ...(index.attachments || []), ...(index.graphs || [])];
  const paths = new Map<string, number[]>();
  const names = new Map<string, number[]>();
  const terms = new Map<string, number[]>();
  const add = (lookup: Map<string, number[]>, key: string, position: number) => {
    const positions = lookup.get(key);
    if (positions) positions.push(position);
    else lookup.set(key, [position]);
  };
  resources.forEach((resource, position) => {
    add(paths, linkPathKey(resource.path), position);
    const name = String(resource.name || resource.path.split('/').pop() || '').toLowerCase();
    add(names, name, position);
    const matches = new Set([withoutMarkdownExtension(name), resource.title, resource.documentTitle, ...(resource.aliases || [])]
      .map(term => String(term || '').toLowerCase()));
    for (const term of matches) add(terms, term, position);
  });
  const lookup = { resources, paths, names, terms };
  resourceLookups.set(index, lookup);
  return lookup;
}

function parentDirectory(normalizedPath: string): string {
  const separator = normalizedPath.lastIndexOf('/');
  return separator < 0 ? '' : normalizedPath.slice(0, separator);
}

function resolvedLabel(resource: ObsidianLinkResource | undefined, occurrence: ObsidianLinkOccurrence): string {
  if (occurrence.alias?.trim()) return occurrence.alias.trim();
  if (resource?.kind === 'markdown') return withoutMarkdownExtension(normalizeObsidianPath(resource.path).split('/').pop() || resource.name);
  if (resource?.title?.trim()) return resource.title.trim();
  const raw = resource?.name || occurrence.target.split('/').pop() || occurrence.heading || occurrence.block || '当前笔记';
  return raw.replace(/\.[^.]+$/, '');
}

/** Resolve explicitly relative or rooted links in their named directory.
 * Filename and title matching is available for links without a directory. */
export function resolveObsidianLink(
  index: ObsidianLinkIndex,
  sourcePath: string,
  occurrence: ObsidianLinkOccurrence,
): ResolvedObsidianLink {
  if (occurrence.search) {
    return { status: 'search', occurrence, candidates: [], displayLabel: occurrence.alias || occurrence.heading || occurrence.raw };
  }
  if (EXTERNAL_TARGET.test(occurrence.target)) {
    return { status: 'external', occurrence, candidates: [], displayLabel: resolvedLabel(undefined, occurrence) };
  }
  const { resources, paths, names, terms } = resourceLookup(index);
  if (!occurrence.target.trim()) {
    const position = paths.get(linkPathKey(sourcePath))?.[0];
    const current = position === undefined ? undefined : resources[position];
    return current
      ? { status: 'resolved', occurrence, resource: current, candidates: [current], displayLabel: resolvedLabel(current, occurrence) }
      : { status: 'missing', occurrence, candidates: [], displayLabel: resolvedLabel(undefined, occurrence) };
  }

  const rawTarget = decodeLinkPart(occurrence.target).replace(/\\/g, '/');
  const sourceDirectory = parentDirectory(normalizeObsidianPath(sourcePath));
  const rootTarget = normalizeObsidianPath(rawTarget);
  const relativeTarget = normalizeObsidianPath(`${sourceDirectory}/${rawTarget}`);
  const explicitlyRelative = rawTarget.startsWith('./') || rawTarget.startsWith('../');
  const explicitPath = explicitlyRelative || rawTarget.startsWith('/');
  const hasDirectory = rawTarget.includes('/');
  const primaryTarget = explicitlyRelative ? relativeTarget : rootTarget;
  const allowRelativeFallback = !explicitPath && relativeTarget !== rootTarget;
  // An unqualified attachment belongs to the note's folder when present there.
  const sibling = allowRelativeFallback && !hasDirectory ? paths.get(relativeTarget.toLowerCase()) : undefined;
  const siblingKind = sibling?.length === 1 ? resources[sibling[0]].kind : undefined;
  const hasSiblingAttachment = siblingKind && siblingKind !== 'markdown' && siblingKind !== 'graph';
  const wantedPaths = rawTarget.endsWith('/') ? [] : [...new Set([
    ...(hasSiblingAttachment ? [relativeTarget] : []),
    primaryTarget,
    ...(occurrence.syntax === 'markdown' && allowRelativeFallback ? [relativeTarget] : []),
    ...(!/\.[^/]+$/.test(primaryTarget) ? [
      `${primaryTarget}.md`,
      ...(allowRelativeFallback ? [`${relativeTarget}.md`] : []),
    ] : []),
  ].map(value => value.toLowerCase()))];
  for (const wanted of wantedPaths) {
    const exact = paths.get(wanted);
    if (exact?.length === 1) {
      const resource = resources[exact[0]];
      return { status: 'resolved', occurrence, resource, candidates: [resource], displayLabel: resolvedLabel(resource, occurrence) };
    }
  }
  if (hasDirectory) {
    return { status: 'missing', occurrence, candidates: [], displayLabel: resolvedLabel(undefined, occurrence) };
  }

  const targetLeaf = (rootTarget.split('/').pop() || rootTarget).toLowerCase();
  const targetStem = withoutMarkdownExtension(targetLeaf);
  const matches = new Set([...(names.get(targetLeaf) ?? []), ...(terms.get(targetStem) ?? [])]);
  const loose = [...matches].sort((left, right) => left - right).map(position => resources[position]);
  const sourceDirectoryKey = sourceDirectory.toLowerCase();
  const nearby = loose.filter(resource => parentDirectory(normalizeObsidianPath(resource.path)).toLowerCase() === sourceDirectoryKey);
  const candidates = nearby.length === 1 ? nearby : loose;
  if (candidates.length === 1) {
    return { status: 'resolved', occurrence, resource: candidates[0], candidates, displayLabel: resolvedLabel(candidates[0], occurrence) };
  }
  return {
    status: candidates.length > 1 ? 'ambiguous' : 'missing',
    occurrence,
    candidates,
    displayLabel: resolvedLabel(undefined, occurrence),
  };
}

function* collectBacklinks(index: ObsidianLinkIndex, lookup: BacklinkLookup): Generator<void> {
  for (const note of index.notes || []) {
    const source = linkPathKey(note.path);
    for (const occurrence of note.links || []) {
      const resolution = resolveObsidianLink(index, note.path, occurrence);
      if (resolution.status === 'resolved' && resolution.resource) {
        const target = linkPathKey(resolution.resource.path);
        if (source !== target) {
          const backlink = { source: note, occurrence, resolution };
          const entries = lookup.get(target);
          if (entries) entries.push(backlink);
          else lookup.set(target, [backlink]);
        }
      }
      yield;
    }
    yield;
  }
  for (const entries of lookup.values()) {
    entries.sort((left, right) => compareLinkPaths(normalizeObsidianPath(left.source.path), normalizeObsidianPath(right.source.path))
      || left.occurrence.line - right.occurrence.line);
    yield;
  }
}

function startBacklinkBuild(index: ObsidianLinkIndex): BacklinkBuild {
  const existing = backlinkBuilds.get(index);
  if (existing) return existing;
  const lookup: BacklinkLookup = new Map();
  const build = { lookup, remaining: collectBacklinks(index, lookup) };
  backlinkBuilds.set(index, build);
  return build;
}

function publishBacklinks(index: ObsidianLinkIndex, build: BacklinkBuild): void {
  backlinkLookups.set(index, build.lookup);
  backlinkBuilds.delete(index);
}

/** Galleries can yield between batches while all readers share the same snapshot. */
export function prepareObsidianBacklinks(index: ObsidianLinkIndex): Promise<void> {
  if (backlinkLookups.has(index)) return Promise.resolve();
  const build = startBacklinkBuild(index);
  if (!build.background) build.background = (async () => {
    try {
      while (backlinkBuilds.get(index) === build) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        if (backlinkBuilds.get(index) !== build) return;
        const deadline = performance.now() + 6;
        do {
          if (build.remaining.next().done) {
            publishBacklinks(index, build);
            return;
          }
        } while (performance.now() < deadline);
      }
    } catch (error) {
      backlinkBuilds.delete(index);
      throw error;
    }
  })();
  return build.background;
}

export function obsidianBacklinksForPath(
  index: ObsidianLinkIndex,
  targetPath: string,
): ObsidianBacklink[] {
  let lookup = backlinkLookups.get(index);
  if (!lookup) {
    const build = startBacklinkBuild(index);
    try {
      // A graph can finish work already started by the gallery.
      while (!build.remaining.next().done) {}
    } catch (error) {
      backlinkBuilds.delete(index);
      throw error;
    }
    publishBacklinks(index, build);
    lookup = build.lookup;
  }
  return lookup.get(linkPathKey(targetPath))?.slice() ?? [];
}

function compactBlockText(value: string): string {
  return value
    .replace(/\s+\^[A-Za-z\d-]+\s*$/m, '')
    .replace(/^\s*(?:[-*+]\s+|>\s?|\d+[.)]\s+)/gm, '')
    .replace(/[*_~`]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Extract addressable blocks only; callers decide which referenced blocks are
 * worth projecting as nodes, so ordinary documents do not explode in size. */
export function extractObsidianBlocks(markdown: string): ObsidianBlockDefinition[] {
  const sourceLines = String(markdown || '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
  const maskedLines = maskIgnoredMarkdown(markdown);
  const blocks: ObsidianBlockDefinition[] = [];
  let sourceHeading: string | undefined;
  for (let index = 0; index < maskedLines.length; index++) {
    const heading = maskedLines[index].match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/);
    if (heading) sourceHeading = sourceLines[index].match(/^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/)?.[1]?.trim() || heading[1].trim();
    const match = maskedLines[index].match(/(?:^|\s)\^([A-Za-z\d-]+)\s*$/);
    if (!match) continue;
    let start = index;
    const standalone = maskedLines[index].trim() === `^${match[1]}`;
    if (standalone) {
      let previous = index - 1;
      while (previous >= 0 && !sourceLines[previous].trim()) previous--;
      if (previous >= 0 && maskedLines[previous].trim()) start = previous;
    }
    while (start > 0 && maskedLines[start - 1].trim() && !/^\s{0,3}#{1,6}\s+/.test(maskedLines[start - 1])) start--;
    const text = compactBlockText(sourceLines.slice(start, index + 1).join('\n'));
    blocks.push({ id: match[1], line: index + 1, startLine: start + 1, text, ...(sourceHeading ? { sourceHeading } : {}) });
  }
  return blocks;
}

export function findObsidianBlock(markdown: string, id: string, line?: number): ObsidianBlockDefinition | undefined {
  const matches = extractObsidianBlocks(markdown).filter(block => block.id === id);
  return matches.find(block => block.line === line) ?? matches[0];
}
