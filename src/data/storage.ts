import { FileAdapter, FileEntry, joinPath, ok, err, replacePathName, withGraphWriteLocks } from '../file-adapter';
import { GRAPH_STORAGE_PREFIX } from '../storage-keys';
import type { SemanticLayoutMemory } from '../layouts/semantic';
import type { SpaceFragmentDefinition } from '../space-composition';
import type { OverviewViewpoint } from '../canvas-overview';
import type { GraphSubsetOrigin } from '../graph-subset-origin';
export interface GraphSettings {
  linkDist: number;
  labelSize: number;
  charge: number;
  linkStr: number;
  collideR: number;
  centerS: number;
  groupBound: number;
  heatingTime: number;
  alphaTarget: number;
  editPanelOpacity: number;
  useRAFL: boolean;
  nodeExpand: number;
  lineExpand: number;
  showGLabels: boolean;
  glMin: number;
  glMax: number;
  gridVis: boolean;
  gridMode: 'line' | 'dot';
  axisVis: boolean;
  axisTicks: boolean;
  gridSp: number;
  ar: number;
  graphTheme: string;
  focusMode: boolean;
  centerMode?: boolean;
  selectedTooltip?: boolean;
  starRotateMode?: boolean;
  glowAppearance: boolean;
  gridWidth: number;
  categoryLayout: boolean;
  layoutMode?: string;
  /** Restores placed coordinates before an explicit restart of the force layout. */
  forceLayoutPaused?: boolean;
  gridSnap?: boolean;
  partialGridSnap?: boolean;
  nodeColorStyle?: string;
  fontFamily?: string;
  edgeColorGradient?: boolean;
  edgeWidthByLevel?: boolean;
  fixedHollow?: boolean;
  cardBorderStyle?: 'straight' | 'rounded';
  cardOrders?: Record<string, number>;
  groupCardOrders?: Record<string, number>;
  cardViews?: Record<string, { scale: number; offsetX: number; offsetY: number }>;
  groupCardViews?: Record<string, { scale: number; offsetX: number; offsetY: number }>;
  expandedMedia?: string[];
  /** Derived automatic-layout state. User-dragged coordinates are never copied into it. */
  semanticLayoutMemory?: SemanticLayoutMemory;
  /** Named camera positions carried with the graph. */
  overviewViewpoints?: OverviewViewpoint[];
  /** Automatic layout defaults to nodes; reading and adaptive cards are optional. */
  semanticCardDensity?: 'full' | 'mixed' | 'nodes';
  /** Per-node overrides layered over semanticCardDensity. */
  semanticCardForms?: Record<string, 'card' | 'node'>;
  /** The graph is a projection over source files and must not overwrite them. */
  sourceMode?: 'vault-readonly';
  /** Named, live views over subsets of this graph. */
  spaceFragments?: Record<string, SpaceFragmentDefinition>;
  /** Source file and node identities recorded by Save subset. */
  subsetOrigin?: GraphSubsetOrigin;
  /** Read-only counts derived from explicit Obsidian links in a Vault projection. */
  obsidianLinkSummary?: { outgoing: number; backlinks: number; unresolved: number };
}

/** 图数据：节点+边+集合+设置
 *  Node fields: id, label, x, y, headingLevel(1-6), tags[], note, mediaUrl, mediaType, resourceRef, color, colorMode, radius, radiusMode, fixed, fx, fy, collapsed, hyperlink
 *  Edge fields: source, target, label, color, colorMode, arrow, lineStyle, kind/relationType
 *  colorMode='custom' marks explicit colors, including legacy black/grey placeholder values.
 *  Group fields: id, label, displayMode, color, borderColor, opacity, nodeColorMode, nodeColor, fluidRadius, fluidOpacity
 */
export interface GraphData {
  nodes: any[];
  edges: any[];
  groups: any[];
  settings?: GraphSettings;
}

const STORAGE_PREFIX = GRAPH_STORAGE_PREFIX;

export function createStorage(graphName: string) {
  const key = STORAGE_PREFIX + graphName;

  const ensureDir = async () => {
    // localStorage 无需创建目录
  };
  const readData = async (): Promise<GraphData | null> => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };
  const writeData = async (data: GraphData): Promise<boolean> => {
    try {
      localStorage.setItem(key, JSON.stringify(data, null, 2));
      return true;
    } catch (e) {
      console.warn('Failed to write to localStorage, quota may be full:', e);
      return false;
    }
  };
  const deleteData = async (): Promise<boolean> => {
    try {
      localStorage.removeItem(key);
      return true;
    } catch (e) {
      console.warn('Failed to delete from localStorage:', e);
      return false;
    }
  };
  return { ensureDir, readData, writeData, deleteData };
}


export function createStorageAdapter(): FileAdapter {
  async function transferFile(source: string, target: string) {
    const sourceKey = STORAGE_PREFIX + source;
    const targetKey = STORAGE_PREFIX + target;
    try {
      return await withGraphWriteLocks([source, target], async () => {
        const raw = localStorage.getItem(sourceKey);
        if (raw === null) return err('Source not found');
        if (source === target) return ok(true);
        if (localStorage.getItem(targetKey) !== null) return err('Destination already exists');
        localStorage.setItem(targetKey, raw);
        try {
          localStorage.removeItem(sourceKey);
        } catch (error) {
          const detail = error instanceof Error ? error.message : '无法移除源文件';
          try {
            if (localStorage.getItem(sourceKey) !== raw || localStorage.getItem(targetKey) !== raw) {
              throw new Error('文件已变化，保留目标文件');
            }
            localStorage.removeItem(targetKey);
          } catch (cleanupError) {
            return err(`${detail}（无法撤销目标文件：${cleanupError instanceof Error ? cleanupError.message : '存储错误'}）`);
          }
          return err(detail);
        }
        return ok(true);
      });
    } catch (error) {
      return err(error instanceof Error ? error.message : '无法移动文件');
    }
  }

  return {
    async listFiles() {
      try {
        const files: FileEntry[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith(STORAGE_PREFIX)) {
            const name = key.slice(STORAGE_PREFIX.length);
            if (name === 'demo') continue;
            files.push({ name, kind: 'file', children: [] });
          }
        }
        return ok(files);
      } catch (e: any) { return err(e.message); }
    },
    async readFile(fileName) {
      try {
        const raw = localStorage.getItem(STORAGE_PREFIX + fileName);
        return ok(raw);
      } catch (e: any) { return err(e.message); }
    },
    async writeFile(fileName, data) {
      try {
        localStorage.setItem(STORAGE_PREFIX + fileName, data);
        return ok(true);
      } catch (e: any) { return err(e.message || 'localStorage write failed'); }
    },
    async deleteFile(fileName) {
      try {
        localStorage.removeItem(STORAGE_PREFIX + fileName);
        return ok(true);
      } catch (e: any) { return err(e.message); }
    },
    async renameFile(oldPath, newName) {
      return transferFile(oldPath, replacePathName(oldPath, newName));
    },
    async copyFile(path) {
      try {
        const raw = localStorage.getItem(STORAGE_PREFIX + path);
        if (!raw) return err('Source not found');
        const baseName = path;
        let n = 2;
        let newPath: string;
        do {
          newPath = baseName.replace(/\.json$/, '') + ' ' + n + '.json';
          n++;
        } while (localStorage.getItem(STORAGE_PREFIX + newPath) !== null);
        localStorage.setItem(STORAGE_PREFIX + newPath, raw);
        return ok(true);
      } catch (e: any) { return err(e.message); }
    },
    async moveFile(srcPath, dstDir) {
      return transferFile(srcPath, joinPath(dstDir, srcPath.split('/').pop()!));
    },
    async createDirectory(_dirPath) { return ok(true); },
    async suggestCopyName(baseName) {
      let n = 2;
      let newPath: string;
      do {
        newPath = baseName.replace(/\.json$/, '') + ' ' + n + '.json';
        n++;
      } while (localStorage.getItem(STORAGE_PREFIX + newPath) !== null);
      return ok(newPath);
    },
  };
}
