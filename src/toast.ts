import {Z_TOAST, Z_MODAL_BACKDROP, TOAST_MAX_COUNT, V } from "./layout-constants";
import { EASING, DURATION } from './utils/easing';
import { activeDialogContainer, wrapDialogTab } from './dialog';

const COLORS: Record<string, string> = {
  info: V('--fg-accent', '#5B8FF9'),
  success: V('--fg-success', '#4CAF50'),
  error: V('--fg-danger', '#e03030'),
  warning: V('--fg-warning', '#FF9800'),
};

let toastsContainer: HTMLElement | null = null;

function ensureContainer() {
  if (!toastsContainer) {
    toastsContainer = document.createElement('div');
    toastsContainer.className = 'fg-toast-stack';
    toastsContainer.style.cssText =
      `position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:${Z_TOAST};` +
      'display:flex;flex-direction:column-reverse;gap:8px;pointer-events:none;';
  }
  const host = activeDialogContainer();
  if (toastsContainer.parentElement !== host) host.appendChild(toastsContainer);
  return toastsContainer;
}

/** Animate a single toast: slide up from below into its stack position */
function animateIn(el: HTMLElement, offsetIndex: number): void {
  // 每条 toast 从下方 slide-in，依次堆叠
  el.style.opacity = '0';
  el.style.transform = `translateY(${24 + offsetIndex * 10}px) scale(0.92)`;
  el.style.transition = `opacity ${DURATION.normal}ms ${easingCSS('easeOut')}, transform ${DURATION.entrance}ms ${easingCSS('elasticOut')}`;

  requestAnimationFrame(() => {
    el.style.opacity = '1';
    el.style.transform = 'translateY(0) scale(1)';
  });
}

/** CSS easing shorthand */
function easingCSS(name: string): string {
  const map: Record<string, string> = {
    easeOut: 'cubic-bezier(0.33, 1, 0.68, 1)',
    elasticOut: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
    backOut: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  };
  return map[name] || 'ease';
}

interface ToastAction {
  label: string;
  activate(): void;
}

export function showToast(msg: string, type: 'info' | 'success' | 'error' | 'warning' = 'info', duration = 2500, action?: ToastAction): void {
  const container = ensureContainer();
  const toast = document.createElement('div');
  toast.className = 'fg-toast';
  toast.dataset.type = type;
  const color = COLORS[type] || COLORS.info;
  let dismissTimer: ReturnType<typeof setTimeout>;
  const dismiss = () => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-10px) scale(0.95)';
    toast.style.transition = `opacity ${DURATION.fast}ms ease, transform ${DURATION.fast}ms ease`;
    setTimeout(() => toast.remove(), DURATION.fast);
  };
  if (action) {
    const message = document.createElement('span');
    message.textContent = msg;
    message.setAttribute('role', type === 'error' ? 'alert' : 'status');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action.label;
    button.onclick = () => {
      clearTimeout(dismissTimer);
      toast.remove();
      action.activate();
    };
    button.addEventListener('focus', () => clearTimeout(dismissTimer));
    button.addEventListener('blur', () => { if (toast.isConnected) dismissTimer = setTimeout(dismiss, duration); });
    toast.classList.add('has-action');
    toast.append(message, button);
  } else {
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
    toast.textContent = msg;
  }
  toast.style.cssText =
    `padding:7px 16px;border-radius:${V('--fg-radius-md', '10px')};` +
    `font-size:${V('--fg-font-md', '0.85em')};color:${V('--fg-text', '#fff')};` +
    `background:${V('--fg-surface-elevated', 'rgba(40,42,48,0.92)')};` +
    `border-left:3px solid ${color};` +
    `border:1px solid ${V('--fg-glass-border', 'rgba(255,255,255,0.1)')};` +
    `box-shadow:${V('--fg-shadow-md', '0 4px 16px rgba(0,0,0,0.4)')};` +
    'backdrop-filter:blur(var(--fg-glass-blur-md,10px));-webkit-backdrop-filter:blur(var(--fg-glass-blur-md,10px));' +
    'opacity:0;transform:translateY(10px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:80vw;' +
    'will-change:opacity,transform;';

  container.appendChild(toast);

  // Limit max toasts
  while (container.children.length > TOAST_MAX_COUNT) {
    container.firstElementChild?.remove();
  }

  // Animate in with queue position
  const offsetIndex = container.children.length - 1;
  animateIn(toast, offsetIndex);

  // Auto dismiss
  dismissTimer = setTimeout(dismiss, duration);
}

export function confirmAction(
  msg: string,
  labels: { confirm?: string; cancel?: string; body?: HTMLElement; validate?: () => boolean } = {},
): Promise<boolean> {
  return new Promise((resolve) => {
    const host = activeDialogContainer();
    const opener = document.activeElement;
    const overlay = document.createElement('div');
    overlay.className = 'fg-modal-backdrop';
    overlay.style.cssText =
      `position:fixed;inset:0;z-index:${Z_MODAL_BACKDROP};background:rgba(0,0,0,0.5);` +
      'display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity 0.2s ease;';
    const dialog = document.createElement('div');
    dialog.className = 'fg-modal fg-confirm-dialog';
    dialog.setAttribute('role', labels.body ? 'dialog' : 'alertdialog');
    dialog.setAttribute('aria-label', msg);
    dialog.setAttribute('aria-modal', 'true');
    dialog.style.cssText =
      `background:${V('--fg-surface-elevated', 'rgba(40,42,48,0.92)')};` +
      `backdrop-filter:blur(var(--fg-glass-blur-lg,16px));-webkit-backdrop-filter:blur(var(--fg-glass-blur-lg,16px));` +
      `border:1px solid ${V('--fg-glass-border', 'rgba(255,255,255,0.1)')};` +
      `border-radius:${V('--fg-radius-lg', '14px')};padding:16px 20px;` +
      `min-width:260px;max-width:380px;color:${V('--fg-text', '#d0d0d0')};` +
      `box-shadow:${V('--fg-shadow-lg', '0 8px 32px rgba(0,0,0,0.5)')};`;
    const label = document.createElement('div');
    label.className = 'fg-modal-title fg-confirm-message';
    label.textContent = msg;
    label.style.cssText = `margin-bottom:14px;font-size:${V('--fg-font-lg', '0.92em')};line-height:1.4;`;
    const btnRow = document.createElement('div');
    btnRow.className = 'fg-modal-actions';
    btnRow.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;';
    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'fg-modal-button fg-modal-button-secondary';
    cancelBtn.textContent = labels.cancel || '取消';
    cancelBtn.style.cssText =
      'padding:5px 14px;' +
      `border:1px solid ${V('--fg-border-light', 'rgba(255,255,255,0.15)')};` +
      `border-radius:${V('--fg-radius-md', '10px')};` +
      `background:transparent;color:${V('--fg-text', '#ccc')};cursor:pointer;font-size:${V('--fg-font-md', '0.85em')};`;
    const okBtn = document.createElement('button');
    okBtn.className = 'fg-modal-button fg-modal-button-primary';
    okBtn.textContent = labels.confirm || '确定';
    okBtn.style.cssText =
      'padding:5px 14px;border:none;' +
      `border-radius:${V('--fg-radius-md', '10px')};` +
      `background:${V('--fg-accent', '#5B8FF9')};color:${V('--fg-accent-text', '#fff')};cursor:pointer;font-size:${V('--fg-font-md', '0.85em')};`;
    btnRow.appendChild(cancelBtn);
    btnRow.appendChild(okBtn);
    dialog.appendChild(label);
    if (labels.body) dialog.appendChild(labels.body);
    dialog.appendChild(btnRow);
    dialog.style.opacity = '0';
    dialog.style.transform = 'scale(0.95)';
    dialog.style.transition = 'opacity 0.2s ease,transform 0.2s ease';
    overlay.appendChild(dialog);
    host.appendChild(overlay);
    requestAnimationFrame(() => { overlay.style.opacity = '1'; dialog.style.opacity = '1'; dialog.style.transform = 'scale(1)'; });
    let closing = false;
    const cleanup = (val: boolean) => {
      if (closing) return;
      closing = true;
      document.removeEventListener('keydown', onKeyDown);
      okBtn.onclick = null;
      cancelBtn.onclick = null;
      overlay.style.pointerEvents = 'none';
      overlay.style.opacity = '0';
      dialog.style.opacity = '0';
      dialog.style.transform = 'scale(0.95)';
      setTimeout(() => {
        const restore = overlay.contains(document.activeElement);
        overlay.remove();
        if (restore && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
        resolve(val);
      }, 200);
    };
    const confirm = () => { if (!labels.validate || labels.validate()) cleanup(true); };
    const onKeyDown = (e: KeyboardEvent) => {
      wrapDialogTab(e, overlay, labels.body?.querySelector('input:not(:disabled)') ?? cancelBtn, okBtn);
      if (!e.defaultPrevented && e.key === 'Enter' && !e.isComposing && labels.validate
        && e.target instanceof HTMLInputElement && e.target.type === 'text' && labels.body?.contains(e.target)) {
        e.preventDefault();
        confirm();
        return;
      }
      if (e.defaultPrevented || e.key !== 'Escape') return;
      e.preventDefault();
      cleanup(false);
    };
    document.addEventListener('keydown', onKeyDown);
    okBtn.onclick = confirm;
    cancelBtn.onclick = () => cleanup(false);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) cleanup(false); });
    (labels.body?.querySelector<HTMLInputElement>('input:not(:disabled)') ?? (host === document.body ? okBtn : cancelBtn))
      .focus({ preventScroll: true });
  });
}
