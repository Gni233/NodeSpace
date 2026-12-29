import MarkdownIt from 'markdown-it';
import { renderMathInMarkdown } from './markdown-math';
import { parseObsidianWikiLink } from './obsidian-links';
import { footnoteLinkAttribute, installMediaFootnotes } from './media-markdown-footnotes';
import { parseVaultWikiImage, type VaultMarkdownImageReference, type VaultMarkdownImageResolver } from './vault-markdown-images';
import { isVaultMarkdownLink } from './vault-markdown-links';

const markdown = new MarkdownIt({ html: false, breaks: true });
markdown.use(installMediaFootnotes);

const imageRules = new MarkdownIt().inline.ruler;
imageRules.enableOnly('image');
const [parseMarkdownImage] = imageRules.getRules('');
const imageSyntax: typeof markdown = Object.create(markdown);
imageSyntax.validateLink = () => true;

markdown.inline.ruler.at('image', (state, silent) => {
  if (!state.env.mediaImageResolver || !state.src.startsWith('![', state.pos)) return false;
  // Tokenize the image destination without applying the ordinary hyperlink policy.
  const previous = state.md;
  state.md = imageSyntax;
  try { return parseMarkdownImage(state, silent); }
  finally { state.md = previous; }
});

markdown.inline.ruler.before('image', 'vault_wiki_image', (state, silent) => {
  if (!state.env.mediaImageResolver || !state.src.startsWith('![[', state.pos)) return false;
  const raw = /^!\[\[[^\[\]\n]+\]\]/.exec(state.src.slice(state.pos, state.posMax))?.[0];
  const reference = raw && parseVaultWikiImage(raw);
  if (!raw || !reference) return false;
  if (!silent) {
    const token = state.push('vault_wiki_image', 'img', 0);
    token.attrSet('src', reference.target);
    token.content = reference.label;
  }
  state.pos += raw.length;
  return true;
});

markdown.inline.ruler.after('link', 'obsidian_heading_link', (state, silent) => {
  const { src, pos, posMax, env } = state;
  if (silent || !env.mediaReader || state.linkLevel || !src.startsWith('[[', pos) || src[pos - 1] === '!') return false;
  const match = /^\[\[([^\[\]\n]+)\]\]/.exec(src.slice(pos, posMax));
  if (!match) return false;
  const { target, heading, search, alias } = parseObsidianWikiLink(match[1]);
  if (target || !heading || search) return false;
  state.push('link_open', 'a', 1).attrSet('href', markdown.normalizeLink(`#${heading}`));
  state.push('text', '', 0).content = alias || heading;
  state.push('link_close', 'a', -1);
  state.pos += match[0].length;
  return true;
});

markdown.validateLink = url => /^(?:https?:\/\/|mailto:|\/|\.\.?\/|#)/i.test(url);
const vaultReaderMarkdown: typeof markdown = Object.create(markdown);
vaultReaderMarkdown.validateLink = url => markdown.validateLink(url) || isVaultMarkdownLink(url);
const vaultLinkAttribute = 'data-vault-markdown-link';
markdown.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  const href = token.attrGet('href');
  if (env?.mediaVaultLinks && typeof href === 'string' && isVaultMarkdownLink(href)) {
    token.attrs = token.attrs?.filter(([name]) => name !== 'href') ?? [];
    token.attrSet(vaultLinkAttribute, href);
    token.attrSet('role', 'link');
    token.attrSet('tabindex', '0');
  } else {
    token.attrSet('target', '_blank');
    token.attrSet('rel', 'noopener noreferrer');
  }
  return renderer.renderToken(tokens, index, options);
};
markdown.renderer.rules.table_open = (tokens, index, options, _env, renderer) =>
  '<div class="fg-media-markdown-table">' + renderer.renderToken(tokens, index, options);
markdown.renderer.rules.table_close = (tokens, index, options, _env, renderer) =>
  renderer.renderToken(tokens, index, options) + '</div>';

function renderVaultImage(resolveImage: unknown, reference: VaultMarkdownImageReference, label: string) {
  const image = typeof resolveImage === 'function' ? (resolveImage as VaultMarkdownImageResolver)(reference) : null;
  const alt = markdown.utils.escapeHtml(label.trim() || image?.name || '图片');
  if (!image) return `<span class="fg-media-image-fallback">${alt}</span>`;
  const url = markdown.utils.escapeHtml(image.url);
  return `<img class="fg-media-embedded-image" src="${url}" alt="${alt}" loading="lazy" decoding="async">`;
}

markdown.renderer.rules.image = (tokens, index, options, env, renderer) => {
  const token = tokens[index];
  const label = renderer.renderInlineAsText(token.children ?? [], options, env);
  return renderVaultImage(env?.mediaImageResolver, { syntax: 'markdown', target: String(token.attrGet('src') ?? '') }, label);
};
markdown.renderer.rules.vault_wiki_image = (tokens, index, _options, env) => {
  const token = tokens[index];
  return renderVaultImage(env?.mediaImageResolver, { syntax: 'wikilink', target: String(token.attrGet('src') ?? '') }, token.content);
};

export function renderMediaMarkdown(source: string, reader = false, resolveImage?: VaultMarkdownImageResolver, vaultLinks = false): string {
  const mediaVaultLinks = reader && vaultLinks;
  return renderMathInMarkdown(source, text => (mediaVaultLinks ? vaultReaderMarkdown : markdown).render(text, {
    mediaReader: reader,
    mediaImageResolver: reader ? resolveImage : undefined,
    mediaVaultLinks,
  }));
}

export function bindMediaMarkdownImages(content: HTMLElement) {
  content.addEventListener('error', event => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.classList.contains('fg-media-embedded-image')) return;
    const fallback = content.ownerDocument.createElement('span');
    fallback.className = 'fg-media-image-fallback';
    fallback.textContent = image.alt;
    image.replaceWith(fallback);
  }, { capture: true });
}

const headingKey = (text: string) => text.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('zh-CN');
const headingFragment = (text: string) => text.replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s+/g, '-');

export function markdownReaderAnchorIndex(fragment: string, headings: readonly string[]): number {
  let wanted: string;
  try { wanted = headingKey(decodeURIComponent(fragment)); }
  catch { return -1; }
  if (!wanted) return -1;
  const keys = headings.map(headingKey);
  const exact = keys.indexOf(wanted);
  if (exact >= 0) return keys.lastIndexOf(wanted) === exact ? exact : -1;
  const fragments = keys.map(headingFragment);
  const fallback = fragments.indexOf(wanted);
  return fragments.lastIndexOf(wanted) === fallback ? fallback : -1;
}

interface LinkedMarkdownDocument {
  content: HTMLElement;
  fragment?: string;
  enter(): () => void;
}

interface VaultMarkdownNavigation {
  isCurrent(): boolean;
  open(href: string): Promise<LinkedMarkdownDocument | null>;
  onUnavailable(): void;
}

type MarkdownReadingOrigin = { index: number; offset: number }
  | { nodes: ChildNode[]; anchor: HTMLAnchorElement; offset: number; scrollTop: number; leave: () => void };

/** Keep note and heading navigation within the attached reader. */
export function bindMediaMarkdownNavigation(content: HTMLElement, scrollArea: HTMLElement,
  setBackAvailable: (available: boolean) => void, vault?: VaultMarkdownNavigation) {
  const origins: MarkdownReadingOrigin[] = [];
  let pending = 0;
  const links = () => Array.from(content.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'));
  const top = (element: HTMLElement) => element.getBoundingClientRect().top - scrollArea.getBoundingClientRect().top;
  const showingPreview = () => content.parentElement === scrollArea;
  const refresh = () => setBackAvailable(showingPreview() && origins.length > 0);
  const push = (origin: MarkdownReadingOrigin) => {
    origins.push(origin);
    if (origins.length > 32) origins.shift();
    refresh();
  };

  function restoreLink(link: HTMLAnchorElement, offset: number) {
    const lastLine = Math.max(0, scrollArea.clientHeight - link.getBoundingClientRect().height);
    scrollArea.scrollTop += top(link) - Math.min(offset, lastLine);
    link.focus({ preventScroll: true });
  }

  function back(target?: EventTarget | null): boolean {
    if (!showingPreview() || (target !== undefined &&
      (!(target instanceof Element) || (target !== scrollArea && !content.contains(target))))) return false;
    const origin = origins.pop();
    if (!origin) return false;
    pending++;
    if ('nodes' in origin) {
      content.replaceChildren(...origin.nodes);
      scrollArea.scrollTop = origin.scrollTop;
      restoreLink(origin.anchor, origin.offset);
      origin.leave();
      refresh();
      return true;
    }
    const link = links()[origin.index];
    refresh();
    if (!link) return false;
    restoreLink(link, origin.offset);
    return true;
  }

  async function follow(anchor: HTMLAnchorElement, href: string) {
    if (!vault?.isCurrent() || !showingPreview()) return;
    const request = ++pending;
    const offset = top(anchor), scrollTop = scrollArea.scrollTop;
    const next = await vault.open(href).catch(() => null);
    if (request !== pending || !vault.isCurrent() || !showingPreview() || !content.contains(anchor)) return;
    const destination = next?.fragment ? readerHeading(next.content, next.fragment) : undefined;
    if (!next || (next.fragment && !destination)) { vault.onUnavailable(); return; }

    const nodes = Array.from(content.childNodes);
    const leave = next.enter();
    content.replaceChildren(...Array.from(next.content.childNodes));
    scrollArea.scrollTop = 0;
    push({ nodes, anchor, offset, scrollTop, leave });
    const focus = destination ?? content;
    if (destination) scrollArea.scrollTop += top(destination);
    focus.tabIndex = -1;
    focus.focus({ preventScroll: true });
  }

  const findAnchor = (target: EventTarget | null) => target instanceof Element
    ? target.closest<HTMLAnchorElement>(`a[href], a[${vaultLinkAttribute}]`) : null;
  const hasModifier = (event: MouseEvent | KeyboardEvent) => event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
  if (vault) content.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.key !== 'Enter' || hasModifier(event)) return;
    const anchor = findAnchor(event.target);
    const href = anchor?.getAttribute(vaultLinkAttribute);
    if (!anchor || !href) return;
    event.preventDefault();
    event.stopPropagation();
    void follow(anchor, href);
  });
  content.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || hasModifier(event)) return;
    const anchor = findAnchor(event.target);
    const vaultHref = vault && anchor?.getAttribute(vaultLinkAttribute);
    if (anchor && vaultHref) {
      event.preventDefault();
      void follow(anchor, vaultHref);
      return;
    }
    pending++;
    const href = anchor?.getAttribute('href');
    if (!anchor || !href?.startsWith('#')) return;
    event.preventDefault();
    const isFootnote = anchor.hasAttribute(footnoteLinkAttribute);
    const target = isFootnote
      ? content.ownerDocument.getElementById(href.slice(1))
      : readerHeading(content, href.slice(1));
    if (!target || !content.contains(target)) return;
    const localLinks = links();
    const latest = origins[origins.length - 1];
    if (isFootnote && latest && 'index' in latest && target === localLinks[latest.index]) {
      back();
      return;
    }
    push({ index: localLinks.indexOf(anchor), offset: top(anchor) });
    scrollArea.scrollTop += top(target);
    if (target.tagName !== 'A') target.tabIndex = -1;
    target.focus({ preventScroll: true });
  });

  return {
    refresh,
    cancelPending() { pending++; },
    reset() { pending++; origins.length = 0; refresh(); },
    back,
  };
}

function readerHeading(content: HTMLElement, fragment: string): HTMLElement | undefined {
  const headings = Array.from(content.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6'));
  const index = markdownReaderAnchorIndex(fragment, headings.map(heading => heading.textContent ?? ''));
  return headings[index];
}
