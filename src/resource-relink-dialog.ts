import { resourceRelinkTargets, type ResourceRelinkTarget } from './resource-references';
import type { VaultIndex, VaultSourceRef } from './vault';

/** Explicit picker; no default target is selected, even for an exact path in a restored backup. */
export function chooseVaultRelinkTarget(index: VaultIndex, reference: VaultSourceRef): Promise<string | null> {
  const anchor = reference.block ? '#' + '^' + reference.block : reference.headingPath || reference.heading || '';
  return chooseRelinkTarget(
    reference.path + (anchor ? ' · ' + anchor : ''),
    resourceRelinkTargets(index, reference),
    anchor || reference.line ? '重新关联将引用选中的整个资源，不猜测旧小节或引用块。取消则保留旧引用。' : '核对目标路径与预览；取消则保留旧引用。',
  );
}

export function chooseRelinkTarget(original: string, targets: ResourceRelinkTarget[], instruction: string): Promise<string | null> {
  return new Promise(resolve => {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', '重新关联引用');
    Object.assign(dialog.style, { width: 'min(460px, 88vw)', maxHeight: '85vh', padding: '16px', color: 'inherit', background: 'Canvas', border: '1px solid GrayText', borderRadius: '8px' });
    const title = document.createElement('h3');
    title.textContent = '重新关联引用';
    const old = document.createElement('p');
    old.textContent = '原位置：' + (original || '根目录');
    old.style.overflowWrap = 'anywhere';
    const hint = document.createElement('p');
    hint.textContent = instruction;
    const search = document.createElement('input');
    search.placeholder = '输入文件名或路径筛选';
    search.setAttribute('aria-label', '筛选目标');
    search.style.width = '100%';
    const select = document.createElement('select');
    select.setAttribute('aria-label', '选择新目标');
    select.size = 6;
    select.style.width = '100%';
    const preview = document.createElement('p');
    preview.style.overflowWrap = 'anywhere';
    const confirm = document.createElement('button');
    confirm.textContent = '确认关联到所选资源';
    confirm.disabled = true;
    const cancel = document.createElement('button');
    cancel.textContent = '保留待关联';
    let selected: string | null = null;
    const updatePreview = () => {
      const option = select.selectedOptions[0];
      selected = option ? targets[Number(option.value)]?.path ?? null : null;
      const target = option && targets[Number(option.value)];
      preview.textContent = target ? '新位置：' + (target.label && target.label !== target.path ? target.label + ' · ' + target.path : target.path || '根目录') + (target.excerpt ? '\n' + target.excerpt : '\n暂无正文预览') : '未选择目标';
      confirm.disabled = selected === null;
    };
    const filter = () => {
      select.replaceChildren();
      const query = search.value.toLocaleLowerCase();
      targets.forEach((target, i) => {
        if (!(target.path + ' ' + target.label).toLocaleLowerCase().includes(query)) return;
        const option = document.createElement('option');
        option.value = String(i);
        option.textContent = target.label && target.label !== target.path ? target.label + ' · ' + target.path : target.path || target.label || '根目录';
        select.append(option);
      });
      select.selectedIndex = -1;
      updatePreview();
    };
    search.addEventListener('input', filter);
    select.addEventListener('change', updatePreview);
    confirm.addEventListener('click', () => { if (selected !== null) dialog.close('confirm'); });
    cancel.addEventListener('click', () => dialog.close('cancel'));
    dialog.addEventListener('close', () => { dialog.remove(); resolve(dialog.returnValue === 'confirm' ? selected : null); }, { once: true });
    dialog.append(title, old, hint, search, select, preview, confirm, cancel);
    document.body.append(dialog);
    filter();
    dialog.showModal();
  });
}
