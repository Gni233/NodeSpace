type ToolbarMeasure = { width: number; priority: number };

function toolbarItemsWidth(items: readonly ToolbarMeasure[], chrome: number, gap: number) {
  return items.reduce((sum, item) => sum + item.width, chrome + Math.max(0, items.length - 1) * gap);
}

export function minimumToolbarRoom(items: readonly ToolbarMeasure[], chrome: number, gap: number, moreWidth: number) {
  const primary = items.reduce<ToolbarMeasure | undefined>((first, item) =>
    !first || item.priority < first.priority ? item : first, undefined);
  if (!primary) return 0;
  return Math.min(toolbarItemsWidth(items, chrome, gap), chrome + primary.width + gap + moreWidth);
}

export function fitToolbarItems(items: readonly ToolbarMeasure[], available: number, chrome: number, gap: number, moreWidth: number) {
  if (toolbarItemsWidth(items, chrome, gap) <= available) return new Set(items);

  const direct = new Set<ToolbarMeasure>();
  let remaining = available - chrome - moreWidth;
  for (const item of [...items].sort((a, b) => a.priority - b.priority)) {
    if (item.width + gap > remaining) continue;
    direct.add(item);
    remaining -= item.width + gap;
  }
  return direct;
}

export function createToolbarOverflow(
  shell: HTMLElement, navigation: HTMLElement, row: HTMLElement,
  controls: readonly { element: HTMLElement; priority: number }[],
) {
  const details = document.createElement('details');
  details.className = 'fg-toolbar-panel fg-toolbar-overflow is-toolbar-overflowed';
  const summary = document.createElement('summary');
  summary.className = 'fg-toolbar-summary fg-action fg-shell-control';
  summary.textContent = '更多';
  summary.setAttribute('aria-label', '更多画布工具');
  const popover = document.createElement('div');
  popover.className = 'fg-toolbar-popover fg-toolbar-overflow-menu';
  details.append(summary, popover);
  row.append(details);

  const entries = controls.map(({ element, priority }) => {
    const panel = element instanceof HTMLDetailsElement ? element : undefined;
    const trigger = panel?.querySelector('summary') ?? element;
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.textContent = trigger.textContent;
    choice.hidden = true;
    choice.onclick = () => {
      details.open = false;
      if (panel) {
        panel.open = true;
        const content = panel.querySelector<HTMLElement>('.fg-toolbar-popover');
        if (content) {
          content.tabIndex = -1;
          content.focus({ preventScroll: true });
        }
      } else {
        summary.focus({ preventScroll: true });
        trigger.click();
      }
    };
    popover.append(choice);
    return { element, priority, panel, trigger, choice };
  });

  function syncChoices() {
    for (const { trigger, choice } of entries) {
      choice.disabled = trigger instanceof HTMLButtonElement && trigger.disabled;
      const pressed = trigger.getAttribute('aria-pressed');
      if (pressed === null) choice.removeAttribute('aria-pressed');
      else choice.setAttribute('aria-pressed', pressed);
    }
    const active = entries.some(({ choice, panel }) => !choice.hidden
      && (panel?.open || choice.getAttribute('aria-pressed') === 'true'));
    summary.classList.toggle('is-overflow-active', active);
  }

  const px = (value: string) => parseFloat(value) || 0;
  let frame = 0;
  function layout() {
    frame = 0;
    const shellWidth = shell.getBoundingClientRect().width;
    if (!shellWidth) return;
    const rowStyle = getComputedStyle(row);
    const chrome = px(rowStyle.paddingLeft) + px(rowStyle.paddingRight) + px(rowStyle.borderLeftWidth) + px(rowStyle.borderRightWidth);
    const gap = px(rowStyle.columnGap);
    const shellGap = px(getComputedStyle(shell).columnGap);
    const moreWidth = details.getBoundingClientRect().width;
    const measured = entries.map(entry => ({ ...entry, width: entry.element.getBoundingClientRect().width }))
      .filter(entry => entry.width > 0);
    const minimumRoom = minimumToolbarRoom(measured, chrome, gap, moreWidth);
    const room = () => shellWidth - navigation.getBoundingClientRect().width - shellGap;
    const previousNav = shell.classList.contains('is-toolbar-nav-compact');
    const previousRow = shell.classList.contains('is-toolbar-stacked');
    shell.classList.remove('is-toolbar-nav-compact');
    if (room() < minimumRoom) shell.classList.add('is-toolbar-nav-compact');
    const stacked = room() < minimumRoom;
    shell.classList.toggle('is-toolbar-stacked', stacked);
    const direct = fitToolbarItems(measured, stacked ? shellWidth : room(), chrome, gap, moreWidth);
    const overflow = new Set(measured.filter(entry => !direct.has(entry)).map(entry => entry.element));
    let changed = previousNav !== shell.classList.contains('is-toolbar-nav-compact') || previousRow !== stacked;
    const focus = document.activeElement;
    let restoreFocus: HTMLElement | undefined;
    for (const { element, trigger, choice } of entries) {
      const moved = overflow.has(element);
      if (choice.hidden !== !moved) {
        changed = true;
        if (moved && focus === trigger) restoreFocus = summary;
        if (!moved && focus === choice) {
          details.open = false;
          restoreFocus = trigger;
        }
      }
      choice.hidden = !moved;
      element.classList.toggle('is-toolbar-overflowed', moved);
    }
    details.classList.toggle('is-toolbar-overflowed', !overflow.size);
    if (!overflow.size) {
      details.open = false;
      if (focus === summary) restoreFocus = measured[measured.length - 1]?.trigger;
    }
    restoreFocus?.focus({ preventScroll: true });
    syncChoices();
    if (changed) window.dispatchEvent(new Event('toolbar-layout'));
  }

  const schedule = () => { if (!frame) frame = requestAnimationFrame(layout); };
  const layoutOnResize = () => {
    if (frame) cancelAnimationFrame(frame);
    layout();
  };
  const sizes = new ResizeObserver(schedule);
  for (const element of [shell, navigation, row, details, ...controls.map(control => control.element)]) sizes.observe(element);
  const states = new MutationObserver(syncChoices);
  for (const entry of entries) {
    states.observe(entry.trigger, { attributes: true, attributeFilter: ['aria-pressed', 'disabled'] });
    if (entry.panel) states.observe(entry.panel, { attributes: true, attributeFilter: ['open'] });
  }
  window.addEventListener('resize', layoutOnResize);
  layoutOnResize();

  return {
    details, summary, popover,
    anchor: (trigger: HTMLElement) => trigger.closest('.is-toolbar-overflowed') ? summary : trigger,
    destroy() {
      window.removeEventListener('resize', layoutOnResize);
      sizes.disconnect();
      states.disconnect();
      if (frame) cancelAnimationFrame(frame);
    },
  };
}
