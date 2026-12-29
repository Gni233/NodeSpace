import type { GraphData, GraphSettings } from './data/storage';

const stripRuntimeFields = (value: any): any => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const clean: Record<string, any> = {};
  for (const [key, field] of Object.entries(value)) {
    if (key.startsWith('_')) continue;
    clean[key] = field;
  }
  return clean;
};

const endpointId = (endpoint: any): any => {
  if (endpoint && typeof endpoint === 'object' && 'id' in endpoint) return endpoint.id;
  return endpoint;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const isRecordArray = (value: unknown): value is Record<string, unknown>[] =>
  Array.isArray(value) && value.every(isRecord);

const isEndpoint = (value: unknown): boolean => {
  const id = endpointId(value);
  return typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id));
};

/** Check external graph shape before its records can replace an open document. */
export function isReadableGraphSnapshot(value: unknown): boolean {
  if (!isRecord(value) || !isRecordArray(value.nodes)) return false;
  const { edges, groups, settings } = value;
  return (edges == null || (Array.isArray(edges) && edges.every(edge =>
    isRecord(edge) && isEndpoint(edge.source) && isEndpoint(edge.target))))
    && (groups == null || isRecordArray(groups)) && (settings == null || isRecord(settings));
}

/** Legacy files could store a fixed node solely as a pair of force coordinates. */
export function restoreLegacyFixedPositions(graph: GraphData): void {
  for (const node of graph.nodes ?? []) {
    if (!node?.fixed || (Number.isFinite(node.x) && Number.isFinite(node.y))
      || !Number.isFinite(node.fx) || !Number.isFinite(node.fy)) continue;
    node.x = node.fx;
    node.y = node.fy;
  }
}

export function mergeGraphSettingsWithDefaults(defaults: GraphSettings, saved?: Partial<GraphSettings> | null): GraphSettings {
  const settings = { ...defaults, ...saved };
  // Older files encoded full grid snapping as a layout mode.
  if (saved?.layoutMode === 'gridsnap' && typeof saved.gridSnap !== 'boolean') settings.gridSnap = true;
  return settings;
}

/** Automatic positions are derived from the current document, including after undo. */
export function mergeGraphViewSettings(current: GraphSettings | undefined, view: GraphSettings): GraphSettings {
  const settings = { ...current, ...view };
  if (current?.semanticLayoutMemory === undefined) delete settings.semanticLayoutMemory;
  else settings.semanticLayoutMemory = current.semanticLayoutMemory;
  return settings;
}

export function serializeGraphSnapshot(graph: GraphData, settings?: GraphSettings): string {
  const snapshot: GraphData = {
    nodes: (graph.nodes || []).map(stripRuntimeFields),
    edges: (graph.edges || []).map((edge: any) => ({
      ...stripRuntimeFields(edge),
      source: endpointId(edge.source),
      target: endpointId(edge.target),
    })),
    groups: (graph.groups || []).map(stripRuntimeFields),
  };

  const mergedSettings = settings ? mergeGraphViewSettings(graph.settings, settings) : graph.settings;
  if (mergedSettings) snapshot.settings = mergedSettings;

  return JSON.stringify(snapshot);
}
