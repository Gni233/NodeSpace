import type { Env, MarkdownIt } from 'markdown-it';

interface Footnote {
  source: string;
  text: string;
  number: number;
  references: number;
}

interface Footnotes {
  definitions: Map<string, Footnote | null>;
  nextNumber: number;
}

const footnotesIn = (env: Env) => env.mediaFootnotes as Footnotes | undefined;
const noteId = (number: number) => `ns-reader-fn-${number}`;
const referenceId = (number: number, occurrence: number) => `ns-reader-fnref-${number}-${occurrence}`;
export const footnoteLinkAttribute = 'data-ns-footnote';

export function installMediaFootnotes(markdown: MarkdownIt): void {
  markdown.block.ruler.before('reference', 'media_footnote_definition', (state, line, endLine, silent) => {
    if (!state.env.mediaReader || state.parentType !== 'root') return false;
    const source = state.src.slice(state.bMarks[line] + state.tShift[line], state.eMarks[line]);
    const definition = /^\[\^([^\s[\]]+)\]:[ \t]*(\S.*)$/.exec(source);
    if (!definition) return false;
    const nextLine = state.skipEmptyLines(line + 1);
    // An indented continuation belongs to a richer footnote and should keep its source formatting.
    if (nextLine < endLine && state.sCount[nextLine] >= 2) return false;
    if (silent) return true;

    const footnotes = footnotesIn(state.env) ?? { definitions: new Map(), nextNumber: 1 };
    state.env.mediaFootnotes = footnotes;
    const [, label, text] = definition;
    const note: Footnote = { source, text, number: 0, references: 0 };
    footnotes.definitions.set(label, footnotes.definitions.has(label) ? null : note);
    const token = state.push('media_footnote_definition', 'p', 0);
    token.meta = { note };
    token.map = [line, line + 1];
    state.line = line + 1;
    return true;
  });

  markdown.inline.ruler.after('link', 'media_footnote_reference', (state, silent) => {
    const { pos, posMax, src } = state;
    if (silent || state.linkLevel || !src.startsWith('[^', pos)) return false;
    const footnotes = footnotesIn(state.env);
    const match = /^\[\^([^\s[\]]+)\]/.exec(src.slice(pos, posMax));
    const note = match && footnotes?.definitions.get(match[1]);
    if (!footnotes || !match || !note) return false;
    if (!note.number) note.number = footnotes.nextNumber++;
    const occurrence = ++note.references;
    state.push('media_footnote_reference', 'sup', 0).meta = { number: note.number, occurrence };
    state.pos += match[0].length;
    return true;
  });

  markdown.renderer.rules.media_footnote_reference = (tokens, index) => {
    const { number, occurrence } = tokens[index].meta as { number: number; occurrence: number };
    return `<sup class="fg-media-footnote-ref"><a ${footnoteLinkAttribute} href="#${noteId(number)}" id="${referenceId(number, occurrence)}" aria-label="阅读脚注 ${number}">[${number}]</a></sup>`;
  };
  markdown.renderer.rules.media_footnote_definition = (tokens, index, _options, env) => {
    const note = tokens[index].meta!.note as Footnote;
    const context = { mediaReader: env?.mediaReader, references: env?.references };
    if (!note.number) return `<p>${markdown.renderInline(note.source, context)}</p>\n`;

    const back = Array.from({ length: note.references }, (_, index) => {
      const occurrence = index + 1;
      const label = note.references === 1 ? '↩︎' : `↩︎${occurrence}`;
      return `<a ${footnoteLinkAttribute} href="#${referenceId(note.number, occurrence)}" aria-label="返回脚注 ${note.number} 的第 ${occurrence} 处引用">${label}</a>`;
    }).join(' ');
    return `<p class="fg-media-footnote" id="${noteId(note.number)}"><sup>${note.number}.</sup> ${markdown.renderInline(note.text, context)} ${back}</p>\n`;
  };
}
