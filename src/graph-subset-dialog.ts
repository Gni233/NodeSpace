import { confirmAction } from './toast';
import { backupFileStem } from './space-backup-ui';

export async function nameGraphSubset(initial: string, folders: readonly string[], parent: string,
  count: { nodes: number; edges: number }): Promise<{ name: string; folder: string } | null> {
  const fields = document.createElement('div');
  fields.className = 'ns-save-subset';
  fields.innerHTML = `
    <p class="ns-save-subset-count"></p>
    <label>图名<input type="text" autocomplete="off" spellcheck="false" enterkeyhint="done"></label>
    <label>保存位置<select></select></label>
    <p class="ns-save-subset-error" role="alert" hidden></p>`;
  fields.querySelector('.ns-save-subset-count')!.textContent = `${count.nodes} 个节点 · ${count.edges} 条连线`;
  const input = fields.querySelector('input')!;
  const folder = fields.querySelector('select')!;
  const error = fields.querySelector<HTMLElement>('.ns-save-subset-error')!;
  input.value = backupFileStem(initial);
  for (const path of folders) folder.add(new Option(path || '工作区根目录', path));
  folder.value = folders.includes(parent) ? parent : '';
  input.addEventListener('input', () => {
    error.hidden = true;
    input.removeAttribute('aria-invalid');
  });
  const accepted = await confirmAction('另存局部', {
    confirm: '另存并打开', body: fields,
    validate: () => {
      const name = input.value.trim().replace(/\.json$/i, '').trim();
      if (name && !/^[.]|[.]$|[<>:"/\\|?*\u0000-\u001f\u007f]/u.test(name)) return true;
      error.textContent = '请输入有效的图名。文件夹可以在下方选择。';
      error.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.focus({ preventScroll: true });
      return false;
    },
  });
  return accepted ? { name: backupFileStem(input.value.trim()), folder: folder.value } : null;
}
