import './graph-path-panel.css';
import type { GraphPath } from './graph-path';

interface PathPanelState {
  from: string;
  to: string;
  picking: 'from' | 'to' | null;
  status: string;
  path: GraphPath | null;
  active: string | null;
  route: 0 | 1;
  alternative: boolean;
  comparing: boolean;
  junctions: string;
  shared: boolean;
  name: (node: GraphPath['nodes'][number]) => string;
}

export function createGraphPathPanel(host: HTMLElement, actions: {
  pick: (which: 'from' | 'to') => void;
  swap: () => void;
  route: (index: 0 | 1) => void;
  compare: () => void;
  step: (id: string) => void;
  fit: () => void;
  close: () => void;
}) {
  const element = document.createElement('section');
  element.className = 'ns-path-panel';
  element.setAttribute('aria-labelledby', 'ns-path-title');
  element.hidden = true;
  element.innerHTML = `
    <header>
      <h2 id="ns-path-title">查找路径</h2>
      <button type="button" class="ns-path-close" aria-label="退出路径并回到原视野">×</button>
    </header>
    <div class="ns-path-endpoints" role="group" aria-label="起点和终点">
      <button type="button" data-path-endpoint="from"></button>
      <button type="button" class="ns-path-swap" aria-label="交换起点和终点" title="交换起点和终点">⇄</button>
      <button type="button" data-path-endpoint="to"></button>
    </div>
    <p class="ns-path-status" role="status"></p>
    <div class="ns-path-choices" role="group" aria-label="不同路径" hidden>
      <button type="button" data-path-route="0">路径 1</button>
      <button type="button" data-path-route="1">路径 2</button>
      <button type="button" class="ns-path-compare">同屏对照</button>
    </div>
    <p class="ns-path-junctions" hidden></p>
    <ol class="ns-path-steps" aria-label="经过的节点" id="ns-path-steps"></ol>
    <footer>
      <button type="button" class="ns-path-fit">看整条路</button>
      <button type="button" class="ns-path-details" aria-controls="ns-path-steps">收起步骤</button>
    </footer>`;
  host.append(element);
  const from = element.querySelector<HTMLButtonElement>('[data-path-endpoint=from]')!;
  const to = element.querySelector<HTMLButtonElement>('[data-path-endpoint=to]')!;
  const swap = element.querySelector<HTMLButtonElement>('.ns-path-swap')!;
  const close = element.querySelector<HTMLButtonElement>('.ns-path-close')!;
  const fit = element.querySelector<HTMLButtonElement>('.ns-path-fit')!;
  const details = element.querySelector<HTMLButtonElement>('.ns-path-details')!;
  const status = element.querySelector<HTMLElement>('.ns-path-status')!;
  const choices = element.querySelector<HTMLElement>('.ns-path-choices')!;
  const first = choices.querySelector<HTMLButtonElement>('[data-path-route="0"]')!;
  const second = choices.querySelector<HTMLButtonElement>('[data-path-route="1"]')!;
  const compare = choices.querySelector<HTMLButtonElement>('.ns-path-compare')!;
  const junctions = element.querySelector<HTMLElement>('.ns-path-junctions')!;
  const list = element.querySelector<HTMLOListElement>('.ns-path-steps')!;
  const footer = element.querySelector<HTMLElement>('footer')!;
  let displayed: GraphPath | null = null;
  let steps: HTMLButtonElement[] = [];
  let expanded = true;

  from.onclick = () => actions.pick('from');
  to.onclick = () => actions.pick('to');
  swap.onclick = actions.swap;
  first.onclick = () => actions.route(0);
  second.onclick = () => actions.route(1);
  compare.onclick = actions.compare;
  close.onclick = actions.close;
  fit.onclick = actions.fit;
  details.onclick = () => { expanded = !expanded; syncDetails(); };
  element.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    actions.close();
  });

  function syncDetails() {
    list.hidden = !displayed || !expanded;
    footer.hidden = !displayed;
    details.textContent = expanded ? '收起步骤' : '展开步骤';
    details.setAttribute('aria-expanded', String(expanded));
  }

  function sync(state: PathPanelState) {
    from.textContent = state.from || '选择起点';
    to.textContent = state.to || '选择终点';
    from.title = from.textContent;
    to.title = to.textContent;
    from.setAttribute('aria-label', state.from ? `更换起点，当前为${state.from}` : '选择起点');
    to.setAttribute('aria-label', state.to ? `更换终点，当前为${state.to}` : '选择终点');
    from.setAttribute('aria-pressed', String(state.picking === 'from'));
    to.setAttribute('aria-pressed', String(state.picking === 'to'));
    swap.disabled = !state.from || !state.to || Boolean(state.picking);
    if (status.textContent !== state.status) status.textContent = state.status;
    choices.hidden = !state.alternative;
    element.toggleAttribute('data-comparing', state.comparing);
    first.setAttribute('aria-pressed', String(state.route === 0));
    second.setAttribute('aria-pressed', String(state.route === 1));
    compare.setAttribute('aria-pressed', String(state.comparing));
    fit.textContent = state.comparing ? '看两条路' : '看整条路';
    junctions.hidden = !state.comparing;
    junctions.toggleAttribute('data-shared', state.shared);
    junctions.textContent = state.junctions;
    if (displayed !== state.path) {
      displayed = state.path;
      const focusWasInList = list.contains(document.activeElement);
      const content = document.createDocumentFragment();
      steps = (state.path?.nodes ?? []).map((node, index) => {
        const li = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.pathStop = node.id;
        const name = document.createElement('span');
        name.className = 'ns-path-stop-name';
        name.textContent = state.name(node);
        name.title = name.textContent;
        const edge = state.path?.edges[index - 1];
        if (edge) {
          const relation = document.createElement('span');
          relation.className = 'ns-path-relation';
          const text = String(edge.label ?? '').trim().replace(/\s+/g, ' ');
          relation.textContent = (edge.arrow === true ? '→' : '↔') + (text ? `　${text}` : '');
          relation.title = text;
          button.append(relation);
        }
        button.append(name);
        button.onclick = () => actions.step(node.id);
        li.append(button);
        content.append(li);
        return button;
      });
      list.replaceChildren(content);
      if (focusWasInList) to.focus({ preventScroll: true });
    }
    for (const button of steps) {
      if (button.dataset.pathStop === state.active) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    }
    syncDetails();
  }

  return {
    element, sync,
    collapseSteps() {
      expanded = false;
      syncDetails();
    },
    show(picking: boolean) {
      expanded = true;
      element.hidden = false;
      syncDetails();
      (picking ? to : swap.disabled ? close : swap).focus({ preventScroll: true });
    },
    hide() {
      element.hidden = true;
      displayed = null;
      steps = [];
      list.replaceChildren();
    },
  };
}
