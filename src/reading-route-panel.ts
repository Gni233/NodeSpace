import './reading-route-panel.css';
import { routeStopIndex, type ReadingRoute, type ReadingRouteStop, type ReadingRouteView } from './reading-routes';

export interface RouteNode {
  label: string;
  visible: boolean;
}

export interface ReadingRouteContext {
  key: string;
  node: (id: string) => RouteNode | null;
  focusStop: (stop: ReadingRouteStop, immediate?: boolean) => boolean;
  captureView: (id: string) => ReadingRouteView | undefined;
  save: (route: ReadingRoute) => boolean;
  remove: (route: ReadingRoute) => Promise<boolean>;
  focusCanvas: () => void;
  changed: () => void;
}

type Reading = { mode: 'reading'; route: ReadingRoute; index: number; list: boolean };
type Editing = {
  mode: 'editing';
  route: ReadingRoute;
  picking: boolean;
  replace: number | null;
  hidden: boolean;
  editingExisting: boolean;
};
type Session = Reading | Editing;

export function createReadingRoutePanel(host: HTMLElement, notify: (message: string) => void) {
  const element = document.createElement('section');
  element.className = 'ns-route';
  element.setAttribute('aria-label', '阅读路线');
  element.hidden = true;
  host.append(element);
  const sessions = new Map<string, Session>();
  const parkedDrafts = new Map<string, Editing>();
  let context: ReadingRouteContext | null = null;
  let signature = '';
  const session = () => context ? sessions.get(context.key) : undefined;
  const edit = () => {
    const active = session();
    return active?.mode === 'editing' ? active : null;
  };
  const next = (route: ReadingRoute, from: number, direction: -1 | 1) =>
    routeStopIndex(route, from, direction, id => Boolean(context?.node(id)));

  function button(label: string, visible: string, action: () => void, key: string, disabled = false) {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = 'ns-route-button';
    control.dataset.routeControl = key;
    control.title = label;
    control.setAttribute('aria-label', label);
    control.textContent = visible;
    control.disabled = disabled;
    control.onclick = action;
    return control;
  }

  function render(force = false) {
    const active = session();
    if (!active || active.mode === 'editing' && active.hidden) {
      element.hidden = true;
      signature = '';
      return;
    }
    const resolved = active.route.stops.map(stop => context?.node(stop.nodeId) ?? null);
    const stamp = JSON.stringify([context?.key, active, resolved]);
    if (!force && stamp === signature) return;
    signature = stamp;
    const scroll = element.querySelector('.ns-route-stops')?.scrollTop ?? 0;
    const currentFocus = element.contains(document.activeElement) && document.activeElement instanceof HTMLElement
      ? document.activeElement.dataset.routeControl : undefined;
    const header = document.createElement('header');
    header.className = 'ns-route-header';
    const detail = document.createElement('div');
    detail.className = 'ns-route-detail';
    element.dataset.mode = active.mode;

    if (active.mode === 'reading') {
      const selected = active.route.stops[active.index];
      const summary = button('查看停靠点', active.route.title, () => {
        active.list = !active.list;
        render();
      }, 'list');
      summary.classList.add('ns-route-summary');
      summary.setAttribute('aria-expanded', String(active.list));
      const mark = document.createElement('span');
      mark.className = 'ns-route-position';
      mark.setAttribute('role', 'status');
      mark.textContent = selected
        ? `${active.index + 1} / ${active.route.stops.length} · ${resolved[active.index]?.label || `${selected.label} · 节点已删除`}`
        : '暂时没有可到达的停靠点';
      summary.append(mark);
      const previous = next(active.route, active.index, -1);
      const following = next(active.route, active.index, 1);
      header.append(
        summary,
        button('上一处', '‹', () => jump(previous), 'previous', previous < 0),
        button('下一处', '›', () => jump(following), 'next', following < 0),
        button('退出路线', '×', close, 'close'),
      );
      detail.hidden = !active.list;
    } else {
      const title = document.createElement('input');
      title.type = 'text';
      title.className = 'ns-route-title';
      title.dataset.routeControl = 'name';
      title.value = active.route.title;
      title.placeholder = '路线名称';
      title.setAttribute('aria-label', '路线名称');
      title.oninput = () => { active.route.title = title.value; };
      title.onkeydown = event => {
        if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); save(); }
      };
      header.append(title, button('收起路线编辑', '×', close, 'close'));
    }

    if (!detail.hidden) {
      const list = document.createElement('ol');
      list.className = 'ns-route-stops';
      active.route.stops.forEach((stop, index) => {
        const state = resolved[index];
        const row = document.createElement('li');
        row.className = 'ns-route-stop';
        const label = state ? state.visible ? state.label : `${state.label} · 已收起` : `${stop.label} · 节点已删除`;
        const title = button(label, label, () => {
          if (active.mode === 'reading') jump(index);
          else if (state && !context?.focusStop(stop)) notify('这处停靠点当前不可见');
        }, `stop-${index}`, !state);
        title.classList.add('ns-route-stop-label');
        if (active.mode === 'reading' && index === active.index) title.setAttribute('aria-current', 'step');
        row.append(title);
        if (active.mode === 'editing') {
          if (state?.visible) row.append(button('记住此处取景', stop.view ? '◉' : '◎', () => {
            const view = context?.captureView(stop.nodeId);
            if (!view) {
              notify('请把停靠点留在画布中，再记住取景');
              return;
            }
            stop.view = view;
            render(true);
          }, `view-${index}`));
          if (!state) {
            const restore = button('点选替代节点', '替换', () => {
              active.picking = false;
              active.replace = active.replace === index ? null : index;
              render();
            }, `replace-${index}`);
            restore.setAttribute('aria-pressed', String(active.replace === index));
            row.append(restore);
          }
          row.append(
            button('上移停靠点', '↑', () => reorder(index, -1), `up-${index}`, index === 0),
            button('下移停靠点', '↓', () => reorder(index, 1), `down-${index}`, index === active.route.stops.length - 1),
            button('移除停靠点', '−', () => {
              active.route.stops.splice(index, 1);
              active.replace = null;
              render();
            }, `remove-${index}`),
          );
        }
        list.append(row);
      });
      detail.append(list);
      const actions = document.createElement('footer');
      actions.className = 'ns-route-actions';
      if (active.mode === 'reading') {
        const savedDraft = context && parkedDrafts.has(context.key);
        actions.append(
          button('删除路线', '删除路线', () => { void remove(active); }, 'delete'),
          button(savedDraft ? '继续编辑草稿' : '编辑路线', savedDraft ? '继续编辑草稿' : '编辑路线', () => {
            if (savedDraft) { resumeDraft(); return; }
            setSession({ mode: 'editing', route: structuredClone(active.route), picking: false, replace: null, hidden: false, editingExisting: true });
            element.querySelector<HTMLInputElement>('input')?.focus();
          }, 'edit'),
        );
      } else {
        const pick = button('连续点选', active.picking ? '结束点选' : '连续点选', () => {
          active.picking = !active.picking;
          active.replace = null;
          render();
        }, 'pick');
        pick.setAttribute('aria-pressed', String(active.picking));
        const saveControl = button('保存路线', '保存路线', save, 'save', !active.route.stops.length);
        saveControl.classList.add('is-primary');
        const discard = button(active.editingExisting ? '放弃修改' : '放弃草稿', '放弃', () => {
          if (!context) return;
          sessions.delete(context.key);
          context.changed();
          render();
          context.focusCanvas();
        }, 'discard');
        actions.append(pick, discard, saveControl);
        if (active.replace !== null || active.picking) {
          const hint = document.createElement('span');
          hint.className = 'ns-route-hint';
          hint.setAttribute('role', 'status');
          hint.textContent = active.replace !== null ? '在图中点选替代节点' : '点击图中的节点加入路线';
          detail.append(hint);
        }
      }
      detail.append(actions);
    }
    element.replaceChildren(header, detail);
    element.hidden = false;
    const list = detail.querySelector('.ns-route-stops');
    if (list && scroll) list.scrollTop = scroll;
    if (currentFocus) {
      const controls = Array.from(element.querySelectorAll<HTMLElement>('[data-route-control]'));
      (controls.find(control => control.dataset.routeControl === currentFocus && !control.matches(':disabled'))
        ?? controls.find(control => !control.matches(':disabled')))?.focus({ preventScroll: true });
    }
  }

  function setSession(state: Session) {
    if (!context) return;
    sessions.set(context.key, state);
    render();
    context.changed();
  }

  function close() {
    if (!context) return;
    const draft = edit();
    if (draft) {
      draft.hidden = true;
      draft.picking = false;
      draft.replace = null;
    } else sessions.delete(context.key);
    render();
    context.changed();
    context.focusCanvas();
  }

  function reorder(index: number, direction: -1 | 1) {
    const state = edit();
    if (!state) return;
    const stops = state.route.stops, other = index + direction;
    if (other < 0 || other >= stops.length) return;
    [stops[index], stops[other]] = [stops[other], stops[index]];
    state.replace = null;
    render();
  }

  function jump(index: number, immediate = false) {
    const active = session();
    if (!context || active?.mode !== 'reading' || index < 0 || !active.route.stops[index]) return;
    active.index = index;
    if (!context.focusStop(active.route.stops[index], immediate)) notify('这处停靠点当前不可见');
    render();
    context.changed();
  }

  function save() {
    const state = edit();
    if (!context || !state || state.route.stops.length === 0) return;
    const first = state.route.stops[0];
    const route = { ...state.route, title: state.route.title.trim() || context.node(first.nodeId)?.label || first.label };
    if (!context.save(route)) {
      notify('无法保存路线，编辑内容仍在');
      return;
    }
    setSession({ mode: 'reading', route, index: next(route, -1, 1), list: false });
    notify('已保存阅读路线');
  }

  async function remove(active: Reading) {
    const owner = context;
    if (!owner || !await owner.remove(active.route)) return;
    const current = sessions.get(owner.key);
    if (current?.mode === 'reading' && current.route.id === active.route.id) sessions.delete(owner.key);
    if (context?.key === owner.key) {
      render();
      owner.changed();
      owner.focusCanvas();
    }
  }

  element.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing) return;
    const active = session();
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (!stopPicking()) close();
    } else if (active?.mode === 'reading' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      event.stopPropagation();
      jump(next(active.route, active.index, event.key === 'ArrowLeft' ? -1 : 1));
    }
  });

  function stopPicking() {
    const active = edit();
    if (!active || !(active.picking || active.replace !== null)) return false;
    active.picking = false;
    active.replace = null;
    render();
    return true;
  }

  function resumeDraft() {
    if (!context) return;
    const active = edit() ?? parkedDrafts.get(context.key);
    if (!active) return;
    active.hidden = false;
    parkedDrafts.delete(context.key);
    setSession(active);
  }

  function focusNavigation() {
    element.querySelector<HTMLElement>('.ns-route-summary')?.focus({ preventScroll: true });
  }

  return {
    element,
    bind(nextContext: ReadingRouteContext | null) {
      const draft = edit();
      if (draft && context?.key !== nextContext?.key) {
        draft.picking = false;
        draft.replace = null;
      }
      context = nextContext;
      render();
    },
    refresh: render,
    moveSession(from: string, to: string | null) {
      if (from === to) return;
      const move = <T>(states: Map<string, T>) => {
        const prior = states.get(from);
        if (prior && to !== null) states.set(to, prior);
        states.delete(from);
      };
      move(sessions);
      move(parkedDrafts);
    },
    hasDraft: () => Boolean(edit() || context && parkedDrafts.has(context.key)),
    stopPicking,
    isPicking: () => {
      const draft = edit();
      return Boolean(draft && !draft.hidden && (draft.picking || draft.replace !== null));
    },
    stopId: (key: string) => {
      const active = session();
      return context?.key === key && active?.mode === 'reading' ? active.route.stops[active.index]?.nodeId : undefined;
    },
    begin(nodeId: string) {
      const node = context?.node(nodeId);
      if (!node || edit()) return;
      setSession({
        mode: 'editing', hidden: false, editingExisting: false, picking: false, replace: null,
        route: { id: crypto.randomUUID(), title: '', stops: [{ nodeId, label: node.label }] },
      });
      element.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
    },
    resumeDraft,
    add(nodeId: string) {
      if (!edit() && context && parkedDrafts.has(context.key)) resumeDraft();
      const active = edit(), node = context?.node(nodeId);
      if (!active || !node) return false;
      const stop = { nodeId, label: node.label };
      active.hidden = false;
      if (active.route.stops.some(saved => saved.nodeId === nodeId)) {
        render();
        notify('这个节点已在路线中');
        return true;
      }
      if (active.replace === null) active.route.stops.push(stop);
      else active.route.stops[active.replace] = stop;
      active.replace = null;
      render();
      return true;
    },
    open(route: ReadingRoute, { fromCover = false } = {}) {
      if (!context) return false;
      const draft = edit();
      if (draft) {
        if (!fromCover) return false;
        draft.picking = false;
        draft.replace = null;
        parkedDrafts.set(context.key, draft);
      }
      const index = fromCover
        ? routeStopIndex(route, -1, 1, id => Boolean(context?.node(id)?.visible))
        : next(route, -1, 1);
      setSession({ mode: 'reading', route, index, list: index < 0 });
      jump(index, fromCover);
      if (!fromCover) focusNavigation();
      return true;
    },
    focusNavigation,
  };
}
