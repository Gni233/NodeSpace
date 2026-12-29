import { findMarkdownMath } from './markdown-math';

export interface WordSeaEntry { text: string; url?: string }

export const WORD_SEA_WORDS: readonly WordSeaEntry[] = [
  '边界 缝隙 余量 轮廓 背景 远处 盲区 纹理 密度 幅面 折痕 阴影 残响 层次 温差 风向 晴隙 近景 空位',
  '转向 拆开 绕路 重来 对照 串联 镜像 分叉 回收 叠加 还原 暂停 演化 融合 借用 换位 筛选 延展 留存',
  '动机 线索 因果 证据 例外 代价 假设 尺度 顺序 记忆 可能 经验 回访 需求 时间差 先后 间隔 更替',
  '潮汐 倒影 土壤 纸面 火星 河岸 青苔 云层 小径 湖面 木纹 天窗 落叶 微光 播种 回声 星图 抽屉',
  '误差 原型 门槛 反馈 尝试 选择 协同 补偿 闭环 近似 迭代 交点 重量 相似 起点 重复 残余 阈值',
  '对方 现场 手感 习惯 余韵 慢下来 偶然 小事 等待 早晨 对话 背面 片段 重逢 邻居 旅程 一角',
  '反向 流向 横切 抽样 交替 推演 另一侧 依赖 组合 翻译 反例 无名 同步 约定 联想 比例 替换',
].flatMap(line => line.split(' ').map(text => ({ text })));

const clean = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';
const placeholderTitles = new Set(['新记录', '新节点', '子节点', '未命名节点']);
const hasLetters = (text: string) => /\p{L}/u.test(text);

function readableSearchTitle(value: unknown) {
  if (typeof value !== 'string' || !value.includes('$')) return clean(value);
  let text = '';
  let offset = 0;
  for (const range of findMarkdownMath(value)) {
    text += value.slice(offset, range.from) + ' ';
    offset = range.to;
  }
  return clean(text + value.slice(offset));
}

export function graphWordSeaEntries(nodes: readonly { label?: unknown; tags?: unknown; _dying?: boolean }[]): WordSeaEntry[] {
  const found = new Set<string>();
  for (const node of nodes) {
    if (!node || node._dying) continue;
    for (const input of [node.label, ...(Array.isArray(node.tags) ? node.tags : [])]) {
      const text = clean(input);
      if (text && Array.from(text).length <= 8 && /[\p{L}]/u.test(text)
        && !placeholderTitles.has(text)) found.add(text);
      if (found.size >= 120) return Array.from(found, text => ({ text }));
    }
  }
  return Array.from(found, text => ({ text }));
}

export function wordSeaNodeTopic(node: { label?: unknown; _dying?: boolean } | undefined): string {
  const topic = readableSearchTitle(node?.label);
  return !node?._dying && hasLetters(topic) && !placeholderTitles.has(topic)
    && Array.from(topic).length <= 80 ? topic : '';
}

export interface WordSeaSearchPlan {
  topic: string;
  query: string;
  nodeIds: string[];
}

export function planWordSeaSearch(
  graph: { nodes: readonly { id?: unknown; label?: unknown; tags?: unknown; headingLevel?: number; _dying?: boolean }[];
    edges: readonly { source?: unknown; target?: unknown; _dyingAt?: unknown }[] },
  selectedId: string | null, hidden: ReadonlySet<string>,
): WordSeaSearchPlan {
  const term = (value: unknown, limit: number) => {
    const text = clean(value);
    return text && Array.from(text).length <= limit && /[\p{L}]/u.test(text)
      && !placeholderTitles.has(text) && !/[\\/]|https?:/iu.test(text) ? text : '';
  };
  const nodes = new Map<string, { id: string; title: string; tags: string[]; level: number; neighbors: Set<string> }>();
  for (const node of graph.nodes) {
    if (!node || typeof node.id !== 'string' || node._dying || hidden.has(node.id)) continue;
    const tags = Array.isArray(node.tags) ? [...new Set(node.tags.map(value => term(value, 16)).filter(Boolean))] : [];
    const readable = readableSearchTitle(node.label);
    const title = term(readable, 38) || tags[0];
    if (title) nodes.set(node.id, { id: node.id, title, tags, level: node.headingLevel || 6, neighbors: new Set() });
    else if (node.id === selectedId && !hasLetters(readable) && readable !== clean(node.label)) {
      return { topic: '', query: '', nodeIds: [node.id] };
    }
  }
  const endpoint = (value: unknown) => typeof value === 'string' ? value
    : value && typeof value === 'object' && 'id' in value && typeof value.id === 'string' ? value.id : '';
  for (const edge of graph.edges) {
    if (!edge || edge._dyingAt) continue;
    const a = nodes.get(endpoint(edge.source)), b = nodes.get(endpoint(edge.target));
    if (a && b && a !== b) { a.neighbors.add(b.id); b.neighbors.add(a.id); }
  }
  const strength = (node: NonNullable<ReturnType<typeof nodes.get>>) => node.neighbors.size * 2 + (7 - node.level) + node.tags.length * .15;
  let root = selectedId ? nodes.get(selectedId) : undefined;
  if (!root) for (const node of nodes.values()) if (!root || strength(node) > strength(root)) root = node;
  if (!root) return { topic: '联想', query: '联想 心理学', nodeIds: [] };

  const useful = (text: string) => !root.title.includes(text) && !text.includes(root.title);
  const localTag = root.tags.find(text => useful(text) && [...root.neighbors].some(id => nodes.get(id)!.tags.includes(text)));
  const neighbor = [...root.neighbors].map(id => nodes.get(id)!).filter(node => useful(node.title))
    .sort((a, b) => strength(b) + b.tags.filter(tag => root.tags.includes(tag)).length * 3
      - strength(a) - a.tags.filter(tag => root.tags.includes(tag)).length * 3)[0];
  const context = localTag || neighbor?.title || root.tags.find(useful);
  return { topic: root.title, query: context ? `${root.title} ${context}` : root.title,
    nodeIds: localTag || !neighbor ? [root.id] : [root.id, neighbor.id] };
}

export async function searchWordSeaPlan(plan: WordSeaSearchPlan, signal: AbortSignal, search = findWordSeaEntries) {
  const entries = await search(plan.query, signal);
  const distinct = new Map(entries.filter(entry => entry.text !== plan.topic).map(entry => [entry.text, entry]));
  if (distinct.size < 4 && plan.query !== plan.topic && !signal.aborted) {
    try {
      for (const entry of await search(plan.topic, signal)) if (entry.text !== plan.topic && !distinct.has(entry.text)) {
        distinct.set(entry.text, entry);
      }
    } catch (error) {
      if (!distinct.size) throw error;
    }
  }
  return [...distinct.values()].slice(0, 12);
}

export async function findWordSeaEntries(topic: string, signal: AbortSignal, request: typeof fetch = fetch): Promise<WordSeaEntry[]> {
  const query = Array.from(clean(topic)).slice(0, 80).join('');
  if (!query) return [];
  const origin = /\p{Script=Han}/u.test(query) ? 'https://zh.wikipedia.org' : 'https://en.wikipedia.org';
  const url = new URL('/w/api.php', origin);
  url.search = new URLSearchParams({
    action: 'query', list: 'search', srsearch: query, srlimit: '12', srnamespace: '0', srprop: '', format: 'json', origin: '*',
  }).toString();
  const response = await request(url.href, { signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('Wikipedia search failed');
  const payload = await response.json();
  if (payload?.error || !Array.isArray(payload?.query?.search)) throw new Error('Unexpected Wikipedia search response');
  const results = new Map<string, WordSeaEntry>();
  for (const item of payload.query.search.slice(0, 12)) {
    const text = clean(item?.title), pageId = item?.pageid;
    if (!text || !Number.isSafeInteger(pageId) || pageId <= 0) continue;
    results.set(text, { text, url: `${origin}/?curid=${pageId}` });
  }
  return [...results.values()];
}

const emptyEntries: readonly WordSeaEntry[] = [];

export function createWordSeaFollow(readTopic: () => string, onResults: () => void, search = findWordSeaEntries) {
  const cache = new Map<string, readonly WordSeaEntry[]>();
  let topic = '';
  let entries = emptyEntries;
  let cancel: (() => void) | undefined;

  function sync(next = readTopic()) {
    if (next === topic) return;
    cancel?.();
    cancel = undefined;
    topic = next;
    const cached = cache.get(next);
    entries = cached ?? emptyEntries;
    if (!next || cached) return;

    const controller = new AbortController();
    const delay = setTimeout(async () => {
      if (readTopic() !== next) { sync(''); return; }
      const timeout = setTimeout(() => controller.abort(), 8000);
      let results: WordSeaEntry[];
      try {
        results = await search(next, controller.signal);
      } catch {
        // The locally sourced words keep floating when the service is unavailable.
        return;
      } finally {
        clearTimeout(timeout);
      }
      if (controller.signal.aborted) return;
      if (readTopic() !== next) { sync(''); return; }
      entries = results.filter(entry => entry.text !== next);
      cache.set(next, entries);
      if (cache.size > 24) cache.delete(cache.keys().next().value!);
      onResults();
    }, 800);
    cancel = () => {
      clearTimeout(delay);
      controller.abort();
    };
  }

  return { sync, stop: () => sync(''), get entries() { return entries; } };
}
