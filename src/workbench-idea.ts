interface IdeaDestination {
  label: string;
  canChoose: boolean;
}

export function createWorkbenchIdeaDialog(actions: {
  choose(): void;
  cancel(): void;
  save(text: string): Promise<string | void>;
}) {
  const element = document.createElement('dialog');
  element.className = 'fg-modal ns-workbench-idea';
  element.setAttribute('aria-labelledby', 'ns-workbench-idea-title');
  element.innerHTML = `
    <form>
      <h2 class="fg-modal-title" id="ns-workbench-idea-title">记录一个想法</h2>
      <input type="text" class="fg-modal-input" aria-label="想法" placeholder="写下刚想到的事" enterkeyhint="done" autocomplete="off">
      <div class="ns-workbench-idea-target">
        <div><span>写入空间</span><strong></strong></div>
        <button type="button" class="fg-modal-button fg-modal-button-secondary" data-choice>改选</button>
      </div>
      <p class="ns-workbench-idea-status" role="status" hidden></p>
      <div class="fg-modal-actions">
        <button type="button" class="fg-modal-button fg-modal-button-secondary" data-cancel>取消</button>
        <button type="submit" class="fg-modal-button fg-modal-button-primary">记录</button>
      </div>
    </form>`;
  const form = element.querySelector('form')!;
  const input = element.querySelector('input')!;
  const target = element.querySelector('strong')!;
  const status = element.querySelector<HTMLElement>('[role=status]')!;
  const choose = element.querySelector<HTMLButtonElement>('[data-choice]')!;
  const cancel = element.querySelector<HTMLButtonElement>('[data-cancel]')!;
  const save = element.querySelector<HTMLButtonElement>('[type=submit]')!;
  let busy = false, composing = false;

  function showError(message = '') {
    status.textContent = message;
    status.hidden = !message;
  }

  function updateButtons() {
    input.readOnly = choose.disabled = cancel.disabled = busy;
    save.disabled = busy || !input.value.trim();
    save.textContent = busy ? '正在记录…' : '记录';
  }

  input.addEventListener('input', updateButtons);
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; updateButtons(); });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.isComposing || event.keyCode === 229)) event.preventDefault();
  });
  choose.onclick = actions.choose;
  cancel.onclick = actions.cancel;
  element.addEventListener('cancel', event => {
    event.preventDefault();
    if (!busy) actions.cancel();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || busy || composing) return;
    busy = true;
    showError();
    updateButtons();
    try {
      const message = await actions.save(text);
      if (element.open) showError(message || '');
    } catch (error) {
      if (element.open) showError(error instanceof Error ? error.message : '暂时无法记录，请再试一次');
    } finally {
      busy = false;
      updateButtons();
    }
  });

  return {
    element,
    setDestination(destination: IdeaDestination) {
      target.textContent = destination.label;
      choose.hidden = !destination.canChoose;
    },
    show(initial?: string) {
      if (initial !== undefined) input.value = initial;
      composing = false;
      showError();
      updateButtons();
      if (!element.open) element.showModal();
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
    },
    hide() { if (element.open) element.close(); },
  };
}
