import type { FileAdapter } from './file-adapter';
import type { ReadingRoute } from './reading-routes';

const reservedWindowsName = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;

/** Keep imported titles human-readable, but never interpret them as a path. */
export function backupFileStem(value: string): string {
  const stem = [...value.normalize('NFC')
    .replace(/\.json$/i, '')
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, ' ')
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/\s+/gu, ' ')
    .replace(/^[. ]+|[. ]+$/gu, '')].slice(0, 56).join('').replace(/[. ]+$/u, '');
  if (!stem) return '未命名空间';
  return reservedWindowsName.test(stem) ? '空间 ' + stem : stem;
}

/** Check name availability before the exclusive write creates a root-level copy. */
export async function findRestoreCopyPath(
  name: string,
  adapter: Pick<FileAdapter, 'readFile' | 'statFile'>,
  isReserved: (path: string) => boolean = () => false,
): Promise<string> {
  return findAvailableSpacePath(backupFileStem(name) + '（恢复）', adapter, isReserved);
}

export async function findAvailableSpacePath(
  stem: string,
  adapter: Pick<FileAdapter, 'readFile' | 'statFile'>,
  isReserved: (path: string) => boolean = () => false,
): Promise<string> {
  for (let index = 1; index <= 100; index++) {
    const candidate = stem + (index === 1 ? '' : ` ${index}`) + '.json';
    if (isReserved(candidate)) continue;
    const result = await (adapter.statFile ? adapter.statFile(candidate) : adapter.readFile(candidate));
    if (!result.ok) throw new Error('无法检查目标文件是否已存在');
    if (result.value === null) return candidate;
  }
  throw new Error('已有过多同名空间，请换一个名称');
}

export function describeBackupContents(summary: {
  bundledAttachments: number;
  missingAttachments: number;
  externalMedia: number;
  vaultReferences: number;
  spaceReferences: number;
  readingRoutes?: number;
}): string {
  const result = [`${summary.bundledAttachments} 个随包附件`];
  if (summary.missingAttachments) result.push(`${summary.missingAttachments} 个找不到原文件的附件`);
  const references = summary.externalMedia + summary.vaultReferences + summary.spaceReferences;
  if (references) result.push(`${references} 条需重新关联的外部引用（恢复后可右键节点手动关联普通 Vault / 跨空间引用以及普通媒体；摘录、不安全链接保留原信息）`);
  if (summary.readingRoutes) result.push(`${summary.readingRoutes} 条阅读路线`);
  return result.join('，');
}

export function createBackupRouteOptions(routes: readonly ReadingRoute[]) {
  const body = document.createElement('fieldset');
  body.className = 'fg-backup-route-options';
  const legend = document.createElement('legend');
  legend.textContent = '附带阅读路线（可选）';
  body.append(legend);
  const list = document.createElement('div');
  list.className = 'fg-backup-route-list';
  body.append(list);
  const choices = routes.map(route => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    const name = document.createElement('span');
    name.textContent = route.title;
    label.append(input, name);
    list.append(label);
    return { input, route };
  });
  return {
    body,
    selected: () => choices.filter(({ input }) => input.checked).map(({ route }) => route),
  };
}
