import { parseMarkdownSections } from './vault';

export interface MarkdownSelection {
  from: number;
  to: number;
}

export interface MarkdownExcerpt {
  text: string;
  from: number;
  line: number;
  heading?: string;
  headingPath?: string;
  before: string;
  after: string;
}

export interface MarkdownExcerptMatch extends MarkdownSelection {
  line: number;
  headingPath?: string;
  context: string;
}

export type MarkdownExcerptLocation =
  | { kind: 'found'; match: MarkdownExcerptMatch }
  | { kind: 'ambiguous'; matches: MarkdownExcerptMatch[] }
  | { kind: 'missing' };

const CONTEXT_CHARS = 48;

// Keep only the selected text. Adjacent text contributes a matching fingerprint.
function contextFingerprint(text: string): string {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

export function markdownExcerptVaultKey(root: string): string {
  const path = root.replace(/\\/g, '/').replace(/\/$/, '');
  return contextFingerprint(/^[a-z]:\//i.test(path) ? path.toLowerCase() : path);
}

function excerptContext(source: string, from: number, to: number) {
  return {
    before: contextFingerprint(source.slice(Math.max(0, from - CONTEXT_CHARS), from)),
    after: contextFingerprint(source.slice(to, to + CONTEXT_CHARS)),
  };
}

export function createMarkdownExcerpt(markdown: string, selection: MarkdownSelection): MarkdownExcerpt | null {
  const source = markdown.replace(/\r\n?/g, '\n');
  const { from, to } = selection;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to > source.length || from >= to) return null;
  const text = source.slice(from, to);
  if (!text.trim()) return null;
  const section = parseMarkdownSections(source).find(heading => heading.start <= from && from < heading.end);
  return {
    text,
    from,
    line: source.slice(0, from).split('\n').length,
    heading: section?.title,
    headingPath: section?.headingPath,
    ...excerptContext(source, from, to),
  };
}

/** Follow corroborating text and context. A stale line or offset never breaks a tie. */
export function locateMarkdownExcerpt(markdown: string, excerpt: MarkdownExcerpt): MarkdownExcerptLocation {
  return createMarkdownExcerptLocator(markdown)(excerpt);
}

export function createMarkdownExcerptLocator(markdown: string) {
  const source = markdown.replace(/\r\n?/g, '\n');
  let sections: ReturnType<typeof parseMarkdownSections> | undefined;
  return (excerpt: MarkdownExcerpt) => locateInSource(source, excerpt, () => sections ??= parseMarkdownSections(source));
}

function locateInSource(source: string, excerpt: MarkdownExcerpt, readSections: () => ReturnType<typeof parseMarkdownSections>): MarkdownExcerptLocation {
  if (typeof excerpt.text !== 'string' || !excerpt.text.trim()) return { kind: 'missing' };
  const text = excerpt.text.replace(/\r\n?/g, '\n');
  const first = source.indexOf(text);
  if (first < 0) return { kind: 'missing' };
  const sections = readSections();
  const matches: MarkdownExcerptMatch[] = [];
  const both: MarkdownExcerptMatch[] = [];
  const sectionAndContext: MarkdownExcerptMatch[] = [];
  const sample = text.length <= 80 ? text : `${text.slice(0, 56)}…${text.slice(-20)}`;
  let sectionIndex = -1;
  let line = 1, nextLine = source.indexOf('\n');
  for (let from = first; from >= 0; from = source.indexOf(text, from + 1)) {
    const to = from + text.length;
    while (nextLine >= 0 && nextLine < from) {
      line++;
      nextLine = source.indexOf('\n', nextLine + 1);
    }
    while (sectionIndex + 1 < sections.length && sections[sectionIndex + 1].start <= from) sectionIndex++;
    const headingPath = sections[sectionIndex]?.headingPath;
    const prefix = source.slice(Math.max(0, from - CONTEXT_CHARS), from).trimEnd();
    const suffix = source.slice(to, to + CONTEXT_CHARS).trimStart();
    const context = [prefix.slice(prefix.lastIndexOf('\n') + 1), sample, suffix.split('\n', 1)[0]]
      .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    const match = { from, to, line, headingPath, context };
    const fingerprints = excerptContext(source, from, to);
    const before = fingerprints.before === excerpt.before;
    const after = fingerprints.after === excerpt.after;
    if (before && after) both.push(match);
    else if ((before || after) && headingPath === excerpt.headingPath) sectionAndContext.push(match);
    matches.push(match);
  }
  if (matches.length === 1) return { kind: 'found', match: matches[0] };
  if (both.length === 1) return { kind: 'found', match: both[0] };
  if (!both.length && sectionAndContext.length === 1) return { kind: 'found', match: sectionAndContext[0] };
  return { kind: 'ambiguous', matches };
}
