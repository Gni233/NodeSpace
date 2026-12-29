export interface ReadingRouteView {
  offsetX: number;
  offsetY: number;
  scale: number;
}

export interface ReadingRouteStop {
  nodeId: string;
  label: string;
  view?: ReadingRouteView;
}

export interface ReadingRoute {
  id: string;
  title: string;
  stops: ReadingRouteStop[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const nonEmptyText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Only route fields have meaning across file and workspace boundaries. */
export function readReadingRoute(value: unknown): ReadingRoute | null {
  if (!isRecord(value) || !nonEmptyText(value.id) || !nonEmptyText(value.title)
    || !Array.isArray(value.stops) || !value.stops.length) return null;
  const stops: ReadingRouteStop[] = [];
  for (const stop of value.stops) {
    if (!isRecord(stop) || !nonEmptyText(stop.nodeId) || typeof stop.label !== 'string') return null;
    const view = stop.view;
    if (view === undefined) stops.push({ nodeId: stop.nodeId, label: stop.label });
    else if (isRecord(view) && finite(view.offsetX) && finite(view.offsetY) && finite(view.scale) && view.scale > 0) {
      stops.push({ nodeId: stop.nodeId, label: stop.label, view: { offsetX: view.offsetX, offsetY: view.offsetY, scale: view.scale } });
    } else return null;
  }
  return { id: value.id, title: value.title, stops };
}

export function routeStopIndex(
  route: ReadingRoute, from: number, direction: -1 | 1, exists: (nodeId: string) => boolean,
): number {
  for (let index = from + direction; index >= 0 && index < route.stops.length; index += direction) {
    if (exists(route.stops[index].nodeId)) return index;
  }
  return -1;
}

export function routeCamera(node: { x: number; y: number }, view: ReadingRouteView | undefined, zoom: number) {
  const valid = view && Number.isFinite(view.offsetX) && Number.isFinite(view.offsetY)
    && Number.isFinite(view.scale) && view.scale > 0
    && Number.isFinite(node.x + view.offsetX) && Number.isFinite(node.y + view.offsetY);
  return {
    x: node.x + (valid ? view.offsetX : 0),
    y: node.y + (valid ? view.offsetY : 0),
    scale: valid ? Math.max(.1, Math.min(4, view.scale)) : Math.max(.72, Math.min(1.8, zoom)),
  };
}

export function createReadingRouteMemory(storage: Pick<Storage, 'getItem' | 'setItem'>, key: () => string) {
  const read = (scope: string): Map<string, ReadingRoute[]> => {
    try {
      const value = JSON.parse(storage.getItem(scope) || '{}');
      return new Map(Object.entries(value ?? {}).filter((entry): entry is [string, unknown[]] => Array.isArray(entry[1]))
        .map(([file, routes]) => [file, routes.map(readReadingRoute).filter((route): route is ReadingRoute => Boolean(route))]));
    } catch {
      return new Map();
    }
  };
  const write = (scope: string, value: Map<string, ReadingRoute[]>) => {
    try {
      storage.setItem(scope, JSON.stringify(Object.fromEntries(value)));
      return true;
    } catch {
      return false;
    }
  };
  const saveMany = (file: string, routes: readonly ReadingRoute[]): boolean => {
    if (!routes.length) return true;
    const scope = key(), value = read(scope);
    const merged = new Map((value.get(file) ?? []).map(route => [route.id, route]));
    for (const candidate of routes) {
      const route = readReadingRoute(candidate);
      if (!route) return false;
      merged.set(route.id, route);
    }
    value.set(file, [...merged.values()]);
    return write(scope, value);
  };
  return {
    list(file: string): ReadingRoute[] { return read(key()).get(file) ?? []; },
    save: (file: string, route: ReadingRoute) => saveMany(file, [route]),
    saveMany,
    remove(file: string, routeId?: string): boolean {
      const scope = key(), value = read(scope);
      const routes = value.get(file);
      if (!routes) return true;
      const remaining = routeId ? routes.filter(route => route.id !== routeId) : [];
      if (remaining.length) value.set(file, remaining);
      else value.delete(file);
      return write(scope, value);
    },
    move(from: string, to: string): boolean {
      const scope = key(), value = read(scope);
      const current = value.get(from);
      if (!current || from === to) return true;
      const destination = new Map((value.get(to) ?? []).map(route => [route.id, route]));
      for (const route of current) destination.set(route.id, route);
      value.set(to, [...destination.values()]);
      value.delete(from);
      return write(scope, value);
    },
  };
}
