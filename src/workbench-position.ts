import type { VaultViewportState } from './vault-navigation';

export interface WorkbenchPanePosition {
  id: string;
  view: Omit<VaultViewportState, 'touchedAt'>;
  nodeId?: string;
}

export interface WorkbenchPosition {
  panes: [WorkbenchPanePosition, WorkbenchPanePosition];
  ratio: number;
  focused: 0 | 1;
}

function isPanePosition(pane: WorkbenchPanePosition | null | undefined): pane is WorkbenchPanePosition {
  return Boolean(pane && typeof pane.id === 'string' && pane.id && pane.view
    && Number.isFinite(pane.view.centerX) && Number.isFinite(pane.view.centerY)
    && Number.isFinite(pane.view.scale) && pane.view.scale > 0
    && (pane.nodeId === undefined || typeof pane.nodeId === 'string'));
}

function isWorkbenchPosition(value: WorkbenchPosition | null): value is WorkbenchPosition {
  return Boolean(value && Array.isArray(value.panes) && value.panes.length === 2 && value.panes.every(isPanePosition)
    && (value.focused === 0 || value.focused === 1)
    && Number.isFinite(value.ratio) && value.ratio > 0 && value.ratio < 1);
}

export function createWorkbenchPositionMemory(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  key: () => string,
) {
  const load = (): WorkbenchPosition | null => {
    try {
      const value = JSON.parse(storage.getItem(key()) || 'null') as WorkbenchPosition | null;
      return isWorkbenchPosition(value) ? value : null;
    } catch {
      return null;
    }
  };
  const save = (value: WorkbenchPosition): boolean => {
    if (!isWorkbenchPosition(value)) return false;
    try {
      storage.setItem(key(), JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  };
  return {
    load, save,
    move(oldId: string, newId: string): boolean {
      if (!oldId || !newId || oldId === newId) return true;
      const saved = load();
      if (!saved || !saved.panes.some(pane => pane.id === oldId)) return true;
      const [left, right] = saved.panes;
      return save({
        ...saved,
        panes: [left.id === oldId ? { ...left, id: newId } : left, right.id === oldId ? { ...right, id: newId } : right],
      });
    },
  };
}
