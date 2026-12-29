/// <reference types="vite/client" />
import './workspace-ui.css';
import * as d3 from 'd3';
(window as any).d3 = d3;

import { sharedState } from './shared-state';
import { GraphData, GraphSettings } from './data/storage';
import { createRecoveryStorage } from './recovery-storage';
import { createSimManager } from './graph-sim';
import { collectFoldedLinks, createFoldedRelationPlanner, getCollapsedHierarchyHiddenNodeIds, getHierarchyFoldActions, getHierarchyFoldProjection,
  type FoldedLink, type FoldedRelationPath, type HierarchyFoldAction } from './graph-visibility';
import { hideFoldedRelationView, renderFoldedRelationView } from './folded-relation-view';
import { setupCanvasEvents, type CanvasBoxSelection } from './ui-events';
import { hasOpenContextMenu, showActionWheel, showContextWheel, type ContextMenuItem } from './ui-contextmenu';
import { bindContextMenuTrigger } from './context-menu-trigger';
import { nodeContextActions } from './node-context-actions';
import { collectNodeRelations, type NodeRelation, type NodeRelations } from './node-relations';
import { createNodeRelationsPanel } from './node-relations-panel';
import { compareGraphPaths, createGraphPathFinder, pathNodeAvailable, type GraphPath, type GraphPathBand } from './graph-path';
import { createGraphPathPanel } from './graph-path-panel';
import { createCanvasOverviewPanel, type OverviewComparison, type OverviewTravel } from './canvas-overview-panel';
import { overviewViewpointName, readOverviewViewpoints, resolveOverviewViewpoint, type OverviewBounds, type OverviewLandmark,
  type OverviewNode, type OverviewViewpoint } from './canvas-overview';
import { captureEvidenceLine, edgeEvidenceEntries, edgeEvidenceLocation, findEvidenceReference, nextEdgeEvidence,
  resolveEvidenceLine, type EdgeEvidence } from './edge-evidence';
import { createEdgeEvidenceDialog } from './edge-evidence-dialog';
import { createEvidenceSelectionMatcher, resolveIndexedEvidenceLine, type EvidenceSearchLine } from './edge-evidence-search';
import { createEditPanel, createNodeTextEditor, type NodeTextField } from './ui-edit';
import { createInlineNodeTitleEditor, type InlineNodeTitleAnchor } from './inline-node-title';
import { createExpandedNodeTitle } from './expanded-node-title';
import { buildSettings } from './ui-settings';
import { getTheme, applyThemeVars, getAccentColorsForTheme, isThemeDark, ThemeConfig, DEFAULT_GRAPH_THEME, DEFAULT_CANVAS_FONT } from './theme';
import { createSidebar } from './ui-sidebar';
import { restoreFolder, getDirHandle } from './file-system';
import { saveFolderHandle, loadFolderSelection, findSavedFolderId } from './folder-store';
import { isCapacitor, importFilesMobile, pickDirectoryAndImport, downloadApk, downloadReleaseApk, installApk } from './fs-mobile';
import { createSAFAdapter, safPickDirectory, safReadFile, safRestoreDirectory, safIsAvailable, safSaveBackup, safStatFile } from './saf-bridge';
import { detectSAFVault, scanSAFVault, type SAFVaultMount } from './saf-vault';
import { isHarmonyOS } from './utils/platform';
import { FileAdapter, FileEntry, Result, createFileWithFallback, joinPath, replacePathName, writeFileAgainstVersion } from './file-adapter';
import { WorkspaceMutationCoordinator, type WorkspaceMutationLease } from './workspace-mutation-coordinator';
import { createFSAAdapter } from './file-system';
import { createCapacitorAdapter } from './fs-mobile';
import { createHarmonyAdapter } from './fs-harmony';
import { createElectronAdapter, createUnavailableDesktopGraphAdapter, desktopWorkspacePathMatches, desktopWorkspaceStorageScope,
  isCurrentDesktopWatchScope, type DesktopWatchScope } from './fs-electron';
import { createStorageAdapter } from './data/storage';
import { importFilesHarmony } from './fs-harmony';
import { promptWithOption, safePrompt, safeTextareaPrompt } from './dialog';
import { checkUpdate, UpdateInfo } from './update-checker';
import { showUpdateDialog } from './update-dialog';
import { BUILTIN_GRAPHS, BUILTIN_NAMES, BUILTIN_NAMES_SET, isBuiltin } from './demo-data';
import { computeRadialLayout } from './layouts/radial';
import { computeTreeLayout } from './layouts/tree';
import { computeSemanticLayout, findPositionInView, resizeRegions, SemanticLayoutController, stabilizeSemanticLayout, type NodeInsertionView } from './layouts/semantic';
import { arrangeTidyBranches, tidySelection, type TidyNode } from './layouts/tidy-selection';
import { createTidyPreviewPanel, paintTidyPreview, type TidyPreviewMode, type TidyPreviewView } from './tidy-preview';
import { computeSemanticLens, resolveSemanticLensBand, DEFAULT_SEMANTIC_CARD_DENSITY } from './semantic-lens';
import { createCanvasEmptyState } from './canvas-empty-state';
import { computeRevealTranslation, type RevealRect } from './canvas-reveal';
import { semanticOverviewTitles, semanticZoomProfile } from './semantic-zoom';
import { CardGridController, getCardLabelSize } from './cardgrid';
import { clearCards } from './cardgrid/render';
import { Container, Graphics, Text } from 'pixi.js';
import { showMedia, positionMedia, hideMedia, isExpanded, hasMedia, openedMediaIds, clearAllMedia, toFileUrl,
  reconcileVaultMarkdownMedia, refreshMediaReaderNavigation, setMediaPaneTheme, type VaultMarkdownReaderLinks } from './media-nodes';
import { createCanvasImagePreviews, type CanvasImageTarget, type PreviewStroke } from './canvas-image-previews';
import { createImagePreviewLoader, imagePreviewSource } from './image-preview-cache';
import { createMarkdownSourceEditor, type MarkdownProjectionField, type MarkdownSourceEditor, type MarkdownSourceLocation, type MarkdownSourceTarget } from './markdown-source-editor';
import { markdownExcerptVaultKey, type MarkdownExcerpt, type MarkdownSelection } from './markdown-excerpt';
import type { MarkdownReferenceResults } from './markdown-reference-panel';
import type { MarkdownProjectionTarget } from './markdown-projection-edit';
import { createSettingsPanel } from './settings-panel';
import { createMobileToolbar } from './ui-mobile-toolbar';
import { createMobileViewportCoordinator } from './mobile-viewport';
import { isNodeInGroup, isStructureCollection } from './group-membership';
import { searchGraph, searchResultViewport, type SearchField, type SearchMatchMode } from './search';
import { UndoManager } from './undo-redo';
import { getConfiguredNodeRadius, nodeTitleFontSize } from './node-radius';
import { createNodeNotePreview, type NodeNoteEdit } from './node-note-preview';
import { computeNodeNoteReadingRange } from './node-note-preview-geometry';
import { renderedNodeTitleHitBounds } from './node-title-hit';
import { clearFormulaTitleMeasurements, measureSemanticFormulaTitle, nodeTitleMathCaretAt, snapshotNodeTitleMath, syncNodeTitleMath } from './node-title-math';
import type { NodeTitlePointer } from './node-title-caret';
import { pendingMediaReference, relinkPendingMedia } from './media-relink';
import { createMediaImportSession, createImportedImageBatch, readBrowserMediaSources, mediaTypeForFile, MEDIA_FILE_ACCEPT, type MediaImportPlacement } from './media-import';
import { bindCanvasMediaDrop } from './media-drop';
import { createWordSea, type ParkedWordSeaEntry, type WordSeaTarget } from './word-sea';
import { createWordSeaFollow, findWordSeaEntries, graphWordSeaEntries, planWordSeaSearch, searchWordSeaPlan, wordSeaNodeTopic,
  type WordSeaEntry, type WordSeaSearchPlan } from './word-sea-vocabulary';
import { createMediaTextEditor } from './media-text-editor';
import { prepareGraphCopy } from './graph-copy';
import { prepareGraphSubset } from './graph-subset';
import { nameGraphSubset } from './graph-subset-dialog';
import { GraphSubsetOriginMoves, locateGraphSubsetOrigin, readGraphSubsetOrigin, type GraphSubsetOrigin } from './graph-subset-origin';
import { setupGroupSearch } from './group-search';
import { createSpaceBackup, inspectSpaceBackup, readArchivedVaultExcerpt, restoreSpaceBackup, SPACE_BACKUP_EXTENSION, SPACE_BACKUP_MAX_FILE_BYTES } from './space-backup';
import { backupFileStem, findAvailableSpacePath, findRestoreCopyPath, describeBackupContents, createBackupRouteOptions } from './space-backup-ui';
import { createWorkbenchHome, type WorkbenchSpace } from './workbench-home';
import { createWorkbenchIdeaDialog } from './workbench-idea';
import { IdeaCapture } from './idea-capture';
import { WorkspaceSearchIndex, type WorkspaceSearchResult } from './workspace-search';
import type { OpenSearchComparison } from './workbench-search';
import { buildWorkspaceRelationPreview } from './workspace-search-preview';
import { frameSearchComparison, type ComparisonNodeBounds } from './search-comparison-view';
import { collectSearchNeighborComparison, retainSearchNeighborRelations, selectSearchNeighborRelations,
  type SearchNeighborChoice, type SearchNeighborComparison, type SearchNeighborSelection } from './search-neighbor-comparison';
import { createSearchNeighborPanel } from './search-neighbor-panel';
import { createWorkbenchPositionMemory, type WorkbenchPanePosition } from './workbench-position';
import { createReadingRouteMemory, routeCamera, type ReadingRouteStop } from './reading-routes';
import { createReadingRoutePanel } from './reading-route-panel';
import { createGraphDraftStore } from './graph-draft-store';
import { captureDraftScene, compareDraftScenes, describeDraftEdge, draftEdgeKey, draftReviewEntries, draftReviewNodeIds,
  type DraftReviewEntry, type DraftScene, type DraftSide, type GraphDraft } from './graph-drafts';
import { createGraphDraftPanel, DRAFT_COMPACT_WIDTH, paintDraftReviewLabels, paintGraphDraftComparison } from './graph-draft-view';
import { cropGraphPrintScene, planGraphPrintRetake, type GraphPrintEdge, type GraphPrintNode, type GraphPrintScene } from './graph-print';
import { createGraphPrintPreview, type GraphPrintRetake } from './graph-print-preview';
import { createGraphPrintStore, type SavedGraphPrint } from './graph-print-store';
import { buildWorkbenchPrintCover, workbenchPrintAnchor, type GraphPrintOpening, type GraphPrintOpeningResult } from './graph-print-workbench';
import { createDesktopWallpaperImage, type DesktopWallpaperCapture } from './desktop-wallpaper';
import { getVaultWallFolder } from './vault-wall';
import { Capacitor } from '@capacitor/core';
import { resolveVaultMarkdownImage, type VaultMarkdownImageResolver } from './vault-markdown-images';
import { resolveVaultMarkdownLink } from './vault-markdown-links';
import { createWindowControls } from './window-controls';
import { createToolbarOverflow } from './toolbar-overflow';
import type { WorkbenchCoverAnchor, WorkbenchCoverPalette, WorkbenchPrintCover } from './workbench-gallery';
import { animateWorkbenchCoverNodes, watchWorkbenchEntryInterruption, WORKBENCH_MORPH_DURATION, type ScreenNode } from './workbench-morph';
import { buildWorkbenchCover, type WorkbenchCover } from './workbench-cover';
import { coverFileVersion, coverFingerprint, createWorkbenchCoverCache, vaultCoverInventoryVersion, vaultMarkdownCoverVersion } from './workbench-cover-cache';
import { prepareObsidianBacklinks } from './obsidian-links';
import { createWorkbenchHistory } from './workbench-history';
import { darken, getExplicitGraphColor } from './utils/color';
import { showToast, confirmAction } from './toast';
import { startNodeAnimation } from './utils/animate-nodes';
import { currentForceReloadEntrance, prepareForceReloadEntrance } from './force-reload-entrance';
import { EASING, DURATION } from './utils/easing';
import { clearMembershipDragPreview, clearPaneStructureBoundaries, createPaneState, hitPaneStructureBoundary, isOutsideMembershipSourceSnapshot, paneAtGlobalIndex, paneGraphFacade, paneIndexForExtra, paneStructureBoundaryEndpoints, pickMembershipBoundaryTarget, PANE_LEFT, PANE_RIGHT, PaneState, reindexExtraPanes, type MembershipDragSourceSnapshot } from './pane-state';
import { LayoutSlot } from './layout-controller';
import { GraphRuntime, GraphRuntimeRegistry } from './graph-runtime';
import { captureGraphLease, captureViewLease, type PaneGraphIdentity, type PaneViewIdentity } from './pane-lease';
import { InternalGraphWriteGuard } from './external-change-guard';
import { graphDestinationFolders, userFacingGraphPaths } from './file-tree-visibility';
import { GRAPH_STORAGE_PREFIX } from './storage-keys';
import { isReadableGraphSnapshot, mergeGraphSettingsWithDefaults, mergeGraphViewSettings, restoreLegacyFixedPositions, serializeGraphSnapshot } from './graph-snapshot';
import { PaneManager, PaneExternals } from './pane-manager';
import { createMultiPaneLayout, MultiPaneDOM } from './dual-pane-layout';
import { SIDEBAR_COLLAPSED_WIDTH, getResponsiveSidebarWidth, Z_CANVAS, Z_LOADING, Z_FLOATING_UI, Z_MOBILE_TOOLBAR, Z_MEDIA_OVERLAY, Z_MEDIA_READER, Z_EDIT_PANEL, Z_SELECTION_BOX, Z_SETTINGS_PANEL, Z_TOOLBAR_POPOVER, Z_STATS, Z_TOAST, LAYOUT_ANIM_DURATION, SEARCH_MOVE_DURATION, FIT_ALL_DURATION } from './layout-constants';
const ANIM_DURATION = 260;
import { clearBlobLayer, createNodeGlowTexture, createPixiApp, PixiLayers } from './pixi-app';
import { setupToolbarDropdowns, type ToolbarDropdownPanel } from './toolbar-dropdowns';
import { canDissolveStructure, createStructureNode, detachNodeFromStructure, dissolveStructureNode, getDirectStructureEdges, getExpandedStructureBoundaryModels, getStructureProjection, isStructureNode, normalizeStructureNodeSizing, normalizeStructureRelations, previewStructureMembershipTransaction, setStructureCollapsed, syncStructureCollections, transactStructureMembership, type StructureMembershipRequest, type StructureMembershipTransactionResult } from './structure-nodes';
import { createPaneStructureView, createStructureBreadcrumb, getPaneOriginalEdgeIndex, isPaneStructureProxyEdge, isPaneStructureProxyNode, PaneStructureView, StructureNavigationState } from './structure-view';
import { assignCreatedOrder, assignCreatedOrders, repairCreatedOrders, createNodeId, createGroupId } from './node-order';
import { createTextViewEditor, TextViewEditor } from './text-view/editor';
import { createNodeSprite, updateNodePosition, applyNodeVisual, getHeadingColor, getSpectrumColor, getNarrowSpectrumColor, NodeSprite, NodeVisualState, setNodeFontFamily, updateSemanticBodiesForViewport, updateNodeViewportCulling } from './pixi-nodes';
import { getNodeVisualRadius, updateEdges, type RenderedEdgeGeometry } from './pixi-edges';
import { hierarchyNodeAppearance, HIERARCHY_VISIBLE_ALPHA } from './hierarchy-motion';
import { hitNearbyTouchNode, hitTestEdge, hitTestNode, nodeContainsPoint } from './geometry/hit';
import { hitRenderedRelation, sameRelationPair, type RenderedRelation } from './rendered-relation-hit';
import { sampleSemanticEdgeRoute, type EdgePoint, type SemanticEdgeRoute } from './semantic-edge-grammar';
import { closestEdgeCaptionProgress, segmentRectangleSpan, type EdgeCaptionArea, type EdgeCaptionPoint } from './edge-caption';
import { samplePaintedEdge, type EdgeObstacle } from './edge-clearance';
import { createInlineEdgeCaptionEditor } from './inline-edge-caption';
import { computeStructureBoundary } from './geometry/structure-boundary';
import { resolveMembershipDragBoundaryModel, updateStructureBoundaries } from './pixi-structure-boundaries';
import { updateGroups } from './pixi-groups';
import { clearSemanticScene, renderSemanticScene } from './pixi-semantic-scene';
import { updateGrid, clearGridCache } from './pixi-grid';
import { attachmentToGraph, findRelocatedVaultNode, isVaultLocationTabId, isVaultSpaceTabId, joinVaultPath, markdownToGraph, normalizeVaultPath, vaultDisplayName, vaultFolderToGraph, vaultGraphFileName, vaultPathFromTabId, vaultSpacePathFromTabId, vaultSpaceTabId, vaultTabId, type VaultIndex, type VaultProjectionNode, type VaultResource, type VaultResourceKind, type VaultSourceRef } from './vault';
import { createVaultSpaceBreadcrumb, VaultViewportMemory, ViewportMemory, type VaultViewportState } from './vault-navigation';
import { resolveNodeDisplayLabel } from './node-display';
import { chooseRelinkTarget, chooseVaultRelinkTarget } from './resource-relink-dialog';
import { pendingSpaceReference, prepareSpaceReferenceEdit, spaceReferenceRelinkOptions } from './space-reference-relink';
import { pendingVaultReference, prepareVaultReferenceEdit } from './resource-references';
import { createReferenceEditSession } from './reference-edit-session';
import { createResourceReferenceNode, createVaultExcerptReference, createVaultResourceReference, isResourceReferenceLoadingPreview, isResourceReferenceNode, markdownForVaultReferencePreview, markdownResourceReferenceExcerpt, reconcileGraphResourceReferences, resolveVaultExcerptNote, resourceReferenceCardFallback, resourceReferenceForPath, resourceReferencePreviewMarkdown, rewriteGraphResourceReferencePaths, type ResourceReference } from './resource-references';
import { resolveReferenceTarget } from './reference-target';
import { createFragmentSpaceReference, createNodeSpaceReference, createSpaceFragment, createSpaceReferenceNode, createWholeSpaceReference, hydrateSpaceReferenceNode, isSpaceReferenceNode, navigationWouldCycle, normalizeSpaceGraphId, resolveSpaceReference, rewriteSpaceReferenceGraphIds, spaceReferenceKey, type ResolvedSpaceReference, type SpaceReference } from './space-composition';
import { expandedSpacePortalRect, normalizeSpacePortalAnchor, resolveSpacePortalAnchor, type NormalizedSpacePortalAnchor, type RectLike } from './space-navigation';
import { backLocalContext, buildLocalContext, extendLocalContext, localContextInternalEdgeIndexes, localContextMemberIds, startLocalContext, type LocalContextState } from './local-context';
import { createLocalContextNavigator } from './local-context-navigation';
import { composeCrossSpaceProjection, createCrossSpaceBranch, isCrossSpaceProxyEdge, isCrossSpaceProxyNode, retainCrossSpaceBranches, type CrossSpaceBranch, type CrossSpaceTarget } from './cross-space-context';
import { applyVaultProjectionDefaults } from './vault-defaults';

const DEFAULT_SETTINGS: GraphSettings = {
  linkDist: 120, labelSize: 18, charge: -100, linkStr: 0.3,
  collideR: 10, centerS: 0.02, groupBound: 0.8,
  heatingTime: 2, alphaTarget: 0.3, editPanelOpacity: 0.9,
  useRAFL: true, nodeExpand: 8, lineExpand: 6,
  showGLabels: true, glMin: 10, glMax: 28,
  gridVis: true, gridMode: 'dot' as 'line' | 'dot', axisVis: false, axisTicks: false, gridSp: 30, layoutMode: 'auto', gridSnap: false, partialGridSnap: false, fixedHollow: true, nodeColorStyle: 'hierarchical', fontFamily: DEFAULT_CANVAS_FONT,
  cardBorderStyle: 'straight' as 'straight' | 'rounded',
  ar: 0.75, graphTheme: DEFAULT_GRAPH_THEME, focusMode: false, centerMode: false, glowAppearance: true, selectedTooltip: false, gridWidth: 0.5, categoryLayout: false,
  edgeColorGradient: false, edgeWidthByLevel: false,
  semanticCardDensity: DEFAULT_SEMANTIC_CARD_DENSITY,
};

const PRESET_DEFAULT_KEY = 'fg-preset-default';
let presetDefaults: Partial<GraphSettings> = {};
try { presetDefaults = JSON.parse(localStorage.getItem(PRESET_DEFAULT_KEY) || '{}'); } catch {}

/** `default` was the pre-semantic force mode. Existing files migrate to auto. */
export function normalizeLayoutMode(mode?: string | null): string {
  if (!mode || mode === 'default' || mode === 'gridsnap') return 'auto';
  return mode;
}

export function mediaAccentForNode(node: any, theme: ThemeConfig): string {
  return getExplicitGraphColor(node, 'node') || theme.accentColor || theme.nodeDefaultColor;
}

async function main() {
  const appEl = document.getElementById('app');
  if (!appEl) return;

  // CSS variable helper for inline styles (fallback for pre-theme state)
  const V = (name: string, fallback: string) => `var(${name},${fallback})`;

  // ===== 布局：全屏画布 + 玻璃悬浮 UI =====
  const appShell = document.createElement('div');
  appShell.className = 'fg-app-shell';
  appShell.style.cssText = 'position:relative;width:100vw;height:100vh;height:100dvh;overflow:hidden;padding-bottom:env(safe-area-inset-bottom,0px);';
  appEl.appendChild(appShell);
  const mobileViewport = createMobileViewportCoordinator(appShell);
  window.addEventListener('beforeunload', () => mobileViewport.destroy(), { once: true });

  const selectedNotePreview = createNodeNotePreview(appShell);
  let manualNotePreview: {
    pane: PaneState; node: GraphData['nodes'][number]; opener?: HTMLButtonElement; archivedText?: string;
  } | null = null;
  const closeManualNotePreview = (restoreFocus = false) => {
    if (!manualNotePreview) return;
    const { opener, pane } = manualNotePreview;
    manualNotePreview = null;
    opener?.setAttribute('aria-expanded', 'false');
    selectedNotePreview.hide();
    if (restoreFocus && opener?.isConnected && !opener.hidden) opener.focus({ preventScroll: true });
    if (restoreFocus && !opener) focusPaneCanvas(pane);
  };
  window.addEventListener('mobile-viewport-change', () => { if (manualNotePreview) draw(); });
  const inlineNodeTitle = createInlineNodeTitleEditor(appShell);
  const expandedNodeTitle = createExpandedNodeTitle(appShell);
  const inlineEdgeCaption = createInlineEdgeCaptionEditor(appShell);

  // 玻璃效果现在通过 CSS 类 .fg-glass 实现，定义在 index.html 中
  // 所有 UI 组件使用 CSS 变量 var(--fg-xxx)，由 applyThemeVars() 统一设置

  const desktopApi = (window as any).electronAPI;
  const imagePreviews = createCanvasImagePreviews(appShell, createImagePreviewLoader(path => desktopApi?.stat?.(path)));
  window.addEventListener('focus', () => imagePreviews.refresh());
  const isElectron = Boolean(desktopApi);
  const windowControls = desktopApi ? createWindowControls(desktopApi) : undefined;
  if (windowControls) {
    appShell.classList.add('fg-desktop-window');
    appShell.append(windowControls);
  }

  // --- 画布导航与工具 ---
  const editorShell = document.createElement('header');
  editorShell.className = 'fg-editor-shell';
  const editorNavigation = document.createElement('nav');
  editorNavigation.className = 'fg-shell-toolbar fg-shell-navigation';
  editorNavigation.setAttribute('aria-label', '空间导航');
  editorShell.appendChild(editorNavigation);
  appShell.appendChild(editorShell);
  const floatingTop = document.createElement('div');
  floatingTop.className = 'fg-glass fg-command-center';
  floatingTop.style.cssText = `position:absolute;left:var(--fg-shell-inset-inline, 12px);right:6px;z-index:${Z_FLOATING_UI};display:flex;flex-direction:column;gap:4px;`;
  appShell.appendChild(floatingTop);
  interface SpacePortalTransitionSnapshot {
    anchor: NormalizedSpacePortalAnchor;
    label: string;
    kind: 'node' | 'space' | 'fragment' | VaultResourceKind;
    miniMap: ResolvedSpaceReference['miniMap'];
  }
  interface ReferenceJourneyState {
    originTab: string;
    originLabel: string;
    targetTab: string;
    targetLabel: string;
    targetKind: 'vault' | 'graph';
    viewport: { centerX: number; centerY: number; scale: number } | null;
    selection?: { node: VaultProjectionNode; vaultPath: string | null; inspectorCompact: boolean | null };
    spaceTransition?: SpacePortalTransitionSnapshot;
  }
  const referenceJourneys = new Map<number, ReferenceJourneyState[]>();
  let returnFromResourceReference: () => Promise<void> = async () => {};

  let blockForTextDraft = (_action: string) => false;
  type WorkbenchPanePick = {
    pane: PaneState; runtime: GraphRuntime; adapter: FileAdapter; create: boolean;
    placeExcerpt?: (pane: PaneState) => void;
  };
  let workbenchPanePick: WorkbenchPanePick | null = null;
  let showWorkbench: (fromCanvas?: boolean, targetPane?: PaneState, placeExcerpt?: WorkbenchPanePick['placeExcerpt']) => Promise<void> = async () => {};
  let updateOpenWorkbench = (_invalidateCovers = false) => {};
  let refreshWorkbenchGraphCover = (_file: string) => {};
  let workbenchHistory = createWorkbenchHistory(localStorage);
  let hasActiveTextDraft = () => false;
  let blockExternalForTextDraft = (_graphName: string) => false;
  let markdownSourceEditor: MarkdownSourceEditor | null = null;
  type VaultFileIdentity = { root: string; scope: string | null; fileId: string };
  const markdownSourceFiles = new WeakMap<MarkdownSourceLocation, VaultFileIdentity>();
  const vaultProjectionFiles = new WeakMap<GraphData['nodes'][number], VaultFileIdentity>();
  let markdownReferenceVisit: MarkdownReferenceVisit | undefined;
  let openMarkdownSourceEditor: (_pane: PaneState, _node: any, _field?: MarkdownProjectionField) => Promise<boolean> = async () => {
    showToast('Markdown 编辑器尚未就绪', 'warning', 2200);
    return false;
  };
  let syncSplitControls = () => {};
  let syncGraphSubsetOriginLinks = () => {};
  let syncEvidenceComparison = () => {};
  let closeEvidenceComparison = (_returnTo?: 'line' | 'evidence') => {};
  let focusEvidenceComparison = (_index: number) => false;
  let refreshComparedEvidence = async (_path: string) => {};
  let syncReadingRoutePanel = (_refresh = false) => {};
  let syncGraphDraftContext = () => {};
  let drawGraphDraft = (_layers: PixiLayers, _graph: GraphData, _nodes: GraphData['nodes'], _ink: number, _accent: number,
    _edges: GraphData['edges'], _routes: ReadonlyMap<number, { route: SemanticEdgeRoute }>) => {};
  let moveReadingRouteSessions = (_from: string, _to: string | null) => {};
  let readingStopForPane = (_pane: PaneState, _graph: GraphData): string | undefined => undefined;
  let syncNodeRelationsPanel = () => {};
  let syncSearchNeighborPanel = (_opening = false) => {};
  let syncWordSea = (_repaint = false) => {};
  let resetWordSea = (_pane: PaneState) => {};
  let syncGraphPathPanel = () => {};
  let closeGraphPath = (_restore = false, _redraw = false) => {};
  const vaultSpaceBreadcrumb = createVaultSpaceBreadcrumb(floatingTop, {
    navigate: tabId => { void openTab(tabId); },
    returnToOrigin: () => { void returnFromResourceReference(); },
  });

  // --- 工具面板内的搜索 ---
  const searchHeader = document.createElement('div');
  searchHeader.className = 'fg-tool-search-header';
  const searchModes = document.createElement('div');
  searchModes.className = 'fg-tool-search-modes';
  searchModes.setAttribute('role', 'group');
  searchModes.setAttribute('aria-label', '搜索类型');
  const nodeSearchButton = document.createElement('button');
  nodeSearchButton.type = 'button';
  nodeSearchButton.textContent = '节点';
  nodeSearchButton.setAttribute('aria-pressed', 'true');
  nodeSearchButton.setAttribute('aria-controls', 'ns-node-search');
  const groupSearchButton = document.createElement('button');
  groupSearchButton.type = 'button';
  groupSearchButton.textContent = '集合';
  groupSearchButton.setAttribute('aria-pressed', 'false');
  groupSearchButton.setAttribute('aria-controls', 'ns-group-search');
  searchModes.append(nodeSearchButton, groupSearchButton);
  const searchFiltersButton = document.createElement('button');
  searchFiltersButton.type = 'button';
  searchFiltersButton.className = 'fg-search-filter-toggle';
  searchFiltersButton.textContent = '筛选';
  searchFiltersButton.setAttribute('aria-expanded', 'false');
  searchFiltersButton.setAttribute('aria-controls', 'ns-node-search-filters');
  const searchRow = document.createElement('div');
  searchRow.className = 'fg-search-row';
  searchRow.id = 'ns-node-search';
  const searchFilterControls = document.createElement('div');
  searchFilterControls.className = 'fg-search-filter-controls';
  searchFilterControls.id = 'ns-node-search-filters';
  searchFilterControls.hidden = true;
  searchFiltersButton.onclick = () => {
    const open = searchFilterControls.hidden;
    searchFilterControls.hidden = !open;
    searchFiltersButton.setAttribute('aria-expanded', String(open));
  };
  const fieldSelect = document.createElement('select');
  fieldSelect.setAttribute('aria-label', '搜索范围');
  ['全部', '名称', '标签', '内容'].forEach((t, i) => { const o = document.createElement('option'); o.value = ['all', 'name', 'tags', 'note'][i]; o.textContent = t; fieldSelect.appendChild(o); });
  const matchModeSelect = document.createElement('select');
  matchModeSelect.setAttribute('aria-label', '搜索匹配方式');
  ['包含', '开头', '结尾', '模糊'].forEach((t, i) => { const o = document.createElement('option'); o.value = ['contains', 'startsWith', 'endsWith', 'fuzzy'][i]; o.textContent = t; matchModeSelect.appendChild(o); });
  const modeSelect = document.createElement('select');
  modeSelect.setAttribute('aria-label', '搜索显示方式');
  ['高亮', '仅显示'].forEach((t, i) => { const o = document.createElement('option'); o.value = ['highlight', 'show'][i]; o.textContent = t; modeSelect.appendChild(o); });
  for (const [label, select] of [['范围', fieldSelect], ['匹配', matchModeSelect], ['画布', modeSelect]] as const) {
    const field = document.createElement('label');
    field.append(label, select);
    searchFilterControls.appendChild(field);
  }
  const searchQueryRow = document.createElement('div');
  searchQueryRow.className = 'fg-search-query';
  searchRow.appendChild(searchQueryRow);
  const searchInput = document.createElement('input');
  searchInput.type = 'text'; searchInput.placeholder = '搜索节点';
  searchInput.autocomplete = 'off';
  searchInput.enterKeyHint = 'search';
  searchInput.setAttribute('aria-label', '搜索当前空间');
  searchInput.setAttribute('role', 'combobox');
  searchInput.setAttribute('aria-autocomplete', 'list');
  searchInput.setAttribute('aria-controls', 'ns-search-results');
  searchInput.setAttribute('aria-expanded', 'false');
  searchQueryRow.appendChild(searchInput);
  const searchPrevBtn = document.createElement('button');
  searchPrevBtn.type = 'button'; searchPrevBtn.className = 'fg-search-nav'; searchPrevBtn.textContent = '↑'; searchPrevBtn.title = '上一个结果（Shift+Enter）';
  searchPrevBtn.setAttribute('aria-label', '上一个搜索结果');
  const searchNextBtn = document.createElement('button');
  searchNextBtn.type = 'button'; searchNextBtn.className = 'fg-search-nav'; searchNextBtn.textContent = '↓'; searchNextBtn.title = '下一个结果（Enter）';
  searchNextBtn.setAttribute('aria-label', '下一个搜索结果');
  const searchClearBtn = document.createElement('button');
  searchClearBtn.type = 'button'; searchClearBtn.className = 'fg-search-nav'; searchClearBtn.textContent = '×'; searchClearBtn.title = '清除搜索（Esc）';
  searchClearBtn.setAttribute('aria-label', '清除搜索');
  searchPrevBtn.hidden = searchNextBtn.hidden = searchClearBtn.hidden = true;
  searchQueryRow.append(searchPrevBtn, searchNextBtn, searchClearBtn);
  const searchStatus = document.createElement('span');
  searchStatus.className = 'fg-search-status';
  searchStatus.setAttribute('role', 'status');
  searchStatus.hidden = true;
  searchHeader.append(searchModes, searchFiltersButton, searchStatus);
  searchRow.appendChild(searchFilterControls);
  const searchResults = document.createElement('div');
  searchResults.className = 'fg-search-results';
  searchResults.id = 'ns-search-results';
  searchResults.setAttribute('role', 'listbox');
  searchResults.setAttribute('aria-label', '当前空间搜索结果');
  searchResults.hidden = true;
  const searchResultRowHeight = 56;
  const searchResultTrack = document.createElement('div');
  searchResultTrack.className = 'fg-search-result-track';
  searchResultTrack.setAttribute('role', 'presentation');
  searchResultTrack.style.setProperty('--ns-search-result-row-height', `${searchResultRowHeight}px`);
  searchResults.appendChild(searchResultTrack);
  searchRow.appendChild(searchResults);
  const groupSearchPanel = document.createElement('div');
  groupSearchPanel.className = 'fg-search-row';
  groupSearchPanel.id = 'ns-group-search';
  groupSearchPanel.hidden = true;
  const groupInput = document.createElement('input');
  groupInput.type = 'text';
  groupInput.placeholder = '搜索集合';
  groupInput.enterKeyHint = 'search';
  const groupDropdown = document.createElement('div');
  groupDropdown.className = 'fg-search-results fg-group-dropdown';
  groupSearchPanel.append(groupInput, groupDropdown);

  // --- 主要操作按钮行（始终可见）---
  const primaryRow = document.createElement('div');
  primaryRow.className = 'fg-shell-toolbar fg-editor-tools';
  editorShell.appendChild(primaryRow);

  // --- 操作栏下拉：低频工具 ---
  const toolbarSummaryClass = 'fg-toolbar-summary fg-action fg-shell-control';
  const controlsDetails = document.createElement('details');
  controlsDetails.className = 'fg-toolbar-panel fg-tools-panel';
  const controlsSum = document.createElement('summary');
  controlsSum.className = toolbarSummaryClass;
  controlsSum.textContent = '工具';
  controlsDetails.appendChild(controlsSum);
  const controlsDiv = document.createElement('div');
  controlsDiv.className = 'fg-toolbar-popover fg-tools-content';
  controlsDiv.append(searchHeader, searchRow, groupSearchPanel);
  controlsDetails.appendChild(controlsDiv);

  // --- 分屏布局 ---
  const dualPane: MultiPaneDOM = createMultiPaneLayout(appShell);
  const pixiContainer = dualPane.paneContainers[PANE_LEFT]; // pane 0 保持原名兼容
  const pane1Container = dualPane.paneContainers[PANE_RIGHT];

  // 统计栏
  const statsEl = document.createElement('div');
  statsEl.className = 'fg-status-line';
  statsEl.style.cssText = `position:fixed;right:10px;bottom:calc(4px + env(safe-area-inset-bottom,0px));z-index:${Z_STATS};font-size:${V('--fg-font-xs', '0.72em')};color:${V('--fg-text-muted','#aaa')};pointer-events:none;`;
  const statsSummary = document.createTextNode('');
  const statsZoom = document.createTextNode('');
  const statsPane = document.createTextNode('');
  statsEl.append(statsSummary, statsZoom, statsPane);
  appShell.appendChild(statsEl);

  // 加载遮罩
  const loadingOverlay = document.createElement('div');
  loadingOverlay.className = 'fg-loading-overlay';
  loadingOverlay.style.cssText = `position:absolute;inset:0;z-index:${Z_LOADING};background:rgba(0,0,0,0.3);display:none;align-items:center;justify-content:center;font-size:1.2em;color:${V('--fg-text-muted','#999')};`;
  loadingOverlay.textContent = '加载中...';
  appShell.appendChild(loadingOverlay);

  // 多媒体覆盖层容器
  const mediaOverlayContainer = document.createElement('div');
  mediaOverlayContainer.className = 'fg-media-overlay-root';
  mediaOverlayContainer.style.cssText = `position:fixed;top:0;left:0;z-index:${Z_MEDIA_OVERLAY};pointer-events:none;`;
  mediaOverlayContainer.style.setProperty('--fg-z-media-reader', String(Z_MEDIA_READER));
  appShell.appendChild(mediaOverlayContainer);
  let hoveredMedia: { id: string; owner: PixiLayers } | undefined;
  const closeHoveredMedia = () => {
    if (!hoveredMedia) return;
    hideMedia(hoveredMedia, false, 'hover');
    hoveredMedia = undefined;
  };

  // PixiJS 初始化（异步）
  let pixi: PixiLayers | null = null;
  let pixi1: PixiLayers | null = null;
  const pixiReady = createPixiApp(pixiContainer).then(p => {
    pixi = p;
    p.onContextRestored = () => { simManager.initSim(); draw(); };
    return p;
  });

  // 框选矩形（圆角虚线 + 半透明填充）
  const selectionBox = document.createElement('div');
  selectionBox.style.cssText = `position:absolute;border:2px dashed ${V('--fg-warning','#F59E0B')};background:${V('--fg-warning-glass','rgba(245,158,11,0.08)')};display:none;pointer-events:none;z-index:${Z_SELECTION_BOX};border-radius:${V('--fg-radius-sm','6px')};`;
  appShell.appendChild(selectionBox);

  // --- 操作栏下拉：外观设置 ---
  const MINIMAP_BTN_SIZE = 30;
  const settingsDet = document.createElement('details');
  settingsDet.className = 'fg-toolbar-panel fg-appearance-panel';
  const settingsSum = document.createElement('summary');
  settingsSum.className = toolbarSummaryClass;
  settingsSum.textContent = '外观';
  settingsDet.appendChild(settingsSum);
  const setDiv = document.createElement('div');
  setDiv.className = 'fg-toolbar-popover fg-appearance-content';
  settingsDet.appendChild(setDiv);
  const CONSOLE_BTN_SIZE = 30;

  // --- 全局视图按钮（右下角，与图区自定义同行） ---
  const minimapBtn = document.createElement('button');
  minimapBtn.type = 'button';
  minimapBtn.title = '全局视图';
  minimapBtn.setAttribute('aria-label', '全局视图');
  minimapBtn.className = 'fg-glass fg-corner-tool ns-overview-trigger';
  minimapBtn.style.cssText = `position:absolute;right:6px;bottom:calc(6px + env(safe-area-inset-bottom,0px));z-index:${Z_FLOATING_UI};width:${MINIMAP_BTN_SIZE}px;height:28px;padding:0;font-size:14px;line-height:1;display:flex;align-items:center;justify-content:center;`;
  appShell.appendChild(minimapBtn);

  // --- 控制台按钮（右下角，minimap 左边） ---
  const consoleBtn = document.createElement('button');
  consoleBtn.textContent = '>';
  consoleBtn.title = '控制台 (Ctrl+Shift+P)';
  consoleBtn.className = 'fg-glass fg-corner-tool';
  consoleBtn.style.cssText = `position:absolute;right:${CONSOLE_BTN_SIZE + 12}px;bottom:calc(6px + env(safe-area-inset-bottom,0px));z-index:${Z_FLOATING_UI};width:${CONSOLE_BTN_SIZE}px;height:28px;padding:0;font-size:14px;line-height:1;display:flex;align-items:center;justify-content:center;font-weight:bold;`;
  appShell.appendChild(consoleBtn);

  // --- 控制台面板 ---
  const consolePanel = document.createElement('div');
  consolePanel.className = 'fg-glass fg-console-panel';
  consolePanel.style.cssText = `position:absolute;left:var(--fg-shell-inset-inline, 12px);right:74px;bottom:42px;z-index:${Z_FLOATING_UI};display:none;padding:6px 8px;gap:4px;flex-direction:column;`;
  appShell.appendChild(consolePanel);

  const consoleInput = document.createElement('textarea');
  consoleInput.placeholder = 'create_node label=test x=500 y=500';
  consoleInput.rows = 1;
  consoleInput.style.cssText = `background:var(--fg-input-bg,#3f3f3f);color:var(--fg-text,#fff);border:1px solid var(--fg-border,#7e7e7e);border-radius:4px;padding:4px 8px;font-size:13px;font-family:monospace;width:100%;resize:none;overflow:hidden;line-height:1.4;`;
  consolePanel.appendChild(consoleInput);

  const consoleResult = document.createElement('div');
  consoleResult.style.cssText = `font-size:11px;opacity:0.7;min-height:14px;font-family:monospace;color:var(--fg-text-muted);`;
  consolePanel.appendChild(consoleResult);

  // --- 控制台逻辑 ---
  let consoleVisible = false;
  const CMDS_KEY = 'fg-console-history';
  let cmdHistory: string[] = (() => { try { return JSON.parse(localStorage.getItem(CMDS_KEY) || '[]'); } catch { return []; } })();
  let cmdHistIdx = cmdHistory.length;

  const toggleConsole = () => {
    consoleVisible = !consoleVisible;
    consoleBtn.style.background = consoleVisible ? 'var(--fg-accent)' : '';
    consoleBtn.style.color = consoleVisible ? 'var(--fg-accent-text)' : '';
    consolePanel.style.display = consoleVisible ? 'flex' : 'none';
    if (consoleVisible) setTimeout(() => consoleInput.focus(), 50);
  };
  consoleBtn.addEventListener('click', toggleConsole);

  // 参数解析：create_node label=foo x=100 tags=a,b,c
  const parseArgs = (raw: string) => {
    const args: Record<string, string> = {};
    const regex = /(\w+)=("[^"]*"|'[^']*'|[^\s]+)/g;
    let m;
    while ((m = regex.exec(raw)) !== null) {
      let val = m[2];
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      args[m[1]] = val;
    }
    return args;
  };

  const execConsole = async () => {
    const input = consoleInput.value.trim();
    if (!input) return;
    // 保存历史
    cmdHistory.push(input); if (cmdHistory.length > 50) cmdHistory.shift();
    cmdHistIdx = cmdHistory.length;
    localStorage.setItem(CMDS_KEY, JSON.stringify(cmdHistory));

    // 按换行拆分，逐行执行
    const lines = input.split('\n').map(l => l.trim()).filter(l => l);
    const results: string[] = [];
    for (const line of lines) {
      const space = line.indexOf(' ');
      const cmd = (space >= 0 ? line.slice(0, space) : line).toLowerCase();
      const rawArgs = space >= 0 ? line.slice(space + 1) : '';
      const args = parseArgs(rawArgs);

    try {
      switch (cmd) {
        case 'create_node': {
          const label = args.label || 'unnamed';
          const x = parseFloat(args.x) || (pixi?.viewport?.center.x ?? 400);
          const y = parseFloat(args.y) || (pixi?.viewport?.center.y ?? 300);
          const color = args.color || '';
          const hl = parseInt(args.headinglevel || args.hl) || 1;
          const tags = args.tags ? args.tags.split(',').map((t: string) => t.trim()) : [];
          const id = label.replace(/\s+/g, '-').replace(/[^\w\u4e00-\u9fff\-]/g, '').slice(0, 30) + '-' + Math.random().toString(36).slice(2, 8);
          const node: any = { id, label, x, y, headingLevel: Math.max(1, Math.min(6, hl)), tags, note: '', color, radius: [0,20,17,14,12,10,8][Math.min(6,hl)], hyperlink: '', fixed: false, fx: null, fy: null, collapsed: hl >= 3, _isNew: false, mediaType: null, mediaUrl: null, radiusMode: 'level' };
          if (args.color) node.colorMode = 'custom';
          assignCreatedOrder(node, graph.nodes);
          saveUndo();
          graph.nodes.push(node); scheduleSave();
          const sim = simManager.getSim();
          if (sim) {
            const sn: any = { id: node.id, label: node.label, headingLevel: node.headingLevel, tags: node.tags, x: node.x, y: node.y, _isNew: true };
            const curr = sim.nodes(); curr.push(sn); sim.nodes(curr);
            sim.alpha(0.05).alphaTarget(0.005).restart();
            sn.fx = sn.x; sn.fy = sn.y;
          }
          draw();
          results.push(`created: ${id}`); break;
        }
        case 'delete_node': {
          const id = args.id; const label = args.label;
          let found: any;
          if (id) found = graph.nodes.find((n: any) => n.id === id);
          else if (label) found = graph.nodes.find((n: any) => n.label === label);
          if (!found) { results.push('node not found'); break; }
          const deleted = deleteNodesForPane(pane0 as unknown as PaneState, [found.id]);
          results.push(deleted ? `deleted: ${found.id}` : 'deletion blocked'); break;
        }
        case 'create_edge': {
          const src = graph.nodes.find((n: any) => n.id === args.source || n.label === args.source);
          const tgt = graph.nodes.find((n: any) => n.id === args.target || n.label === args.target);
          if (!src || !tgt) { results.push('source or target not found'); break; }
          saveUndo();
          const edge: any = { source: src.id, target: tgt.id, label: args.label || '', color: args.color || '#BFBFBF', lineStyle: args.linestyle || 'solid', arrow: args.arrow === 'forward', index: graph.edges.length };
          if (args.color) edge.colorMode = 'custom';
          graph.edges.push(edge); scheduleSave();
          const s = simManager.getSim();
          if (s) {
            const validEdges = graph.edges.filter((e: any) => (e.lineStyle || 'solid') === 'solid' && !(e as any)._conflict);
            s.force("link", d3.forceLink(validEdges).id((d: any) => d.id).distance(linkDist).strength(linkStr));
          }
          draw();
          results.push(`edge: ${src.id} → ${tgt.id}`); break;
        }
        case 'delete_edge': {
          const idx = parseInt(args.index);
          if (isNaN(idx) || idx < 0 || idx >= graph.edges.length) { results.push(`invalid index (0-${graph.edges.length - 1})`); break; }
          const pane = pane0 as unknown as PaneState;
          const projectedIndex = projectedEdgeIndexForPane(pane, idx);
          const deleted = projectedIndex !== null && deleteEdgesForPane(pane, [projectedIndex]);
          results.push(deleted ? 'edge deleted' : 'deletion blocked'); break;
        }
        case 'create_graph': {
          const name = args.name || args.label;
          if (!name) { results.push('need "name" arg'); break; }
          const fn = name + '.json';
          if (openTabs.includes(fn)) { results.push(`"${name}" already open`); break; }
          await writeGraphData(fn, { nodes: [], edges: [], groups: [], settings: { ...DEFAULT_SETTINGS } });
          openTabs.push(fn); activeTab = fn;
          persistTabs(); syncSpaceNavigation(); refreshFileTree();
          await loadGraphData(fn);
          results.push(`created & opened: ${name}`); break;
        }
        case 'delete_graph': {
          const name = args.name || args.label;
          if (!name) { results.push('need "name" arg'); break; }
          graphRecovery(name).delete(); await adapter.deleteFile(name);
          openTabs = openTabs.filter(t => t !== name);
          if (activeTab === name) activeTab = openTabs[0] || '';
          persistTabs(); syncSpaceNavigation();
          if (activeTab) await loadGraphData(activeTab);
          results.push(`deleted: ${name}`); break;
        }
        case 'switch':
        case 'open': {
          const raw = args.name || args.label;
          if (!raw) { results.push('need "name" arg'); break; }
          const name = raw.endsWith('.json') ? raw : raw + '.json';
          if (!openTabs.includes(name)) openTabs.push(name);
          activeTab = name; persistTabs(); syncSpaceNavigation();
          await loadGraphData(name);
          results.push(`switched to: ${name}`); break;
        }
        case 'refresh': {
          await refreshFileTree(); syncSpaceNavigation();
          results.push('file tree refreshed'); break;
        }
        case 'list': {
          const names = graph.nodes.slice(-20).map((n: any) => n.label).join(', ');
          results.push(`${graph.nodes.length} nodes, ${graph.edges.length} edges. Recent: ${names || '(none)'}`); break;
        }
        case 'help': {
          results.push('create_graph|delete_graph|create_node|delete_node|create_edge|delete_edge|switch|refresh|list|help'); break;
        }
        default:
          results.push(`unknown: ${cmd} (try "help")`); break;
        }
      } catch (e: any) {
        results.push(`error: ${e.message}`);
      }
    }
    consoleResult.textContent = results.join(' | ') || 'ok';
    consoleInput.value = '';
  };

  consoleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); execConsole(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (cmdHistIdx > 0) { cmdHistIdx--; consoleInput.value = cmdHistory[cmdHistIdx]; } }
    else if (e.key === 'ArrowDown') { e.preventDefault(); if (cmdHistIdx < cmdHistory.length - 1) { cmdHistIdx++; consoleInput.value = cmdHistory[cmdHistIdx]; } else { cmdHistIdx = cmdHistory.length; consoleInput.value = ''; } }
    else if (e.key === 'Escape') { toggleConsole(); }
  });

  // Ctrl+Shift+P 快捷键
  document.addEventListener('keydown', (e) => {
    if ((e.target as Element)?.closest?.('.ns-home')) return;
    if (e.ctrlKey && e.shiftKey && e.key === 'P') { e.preventDefault(); toggleConsole(); }
  });

  type OverviewOwner = { pane: PaneState; layers: PixiLayers; graph: GraphData; file: string; mode: string; load?: symbol };
  type OverviewView = Omit<VaultViewportState, 'touchedAt'>;
  type GraphPathSession = {
    pane: PaneState; graph: GraphData; layers: PixiLayers; file: string; mode: string;
    load: symbol | undefined; scope: string | null; revision: number; origin: OverviewView;
    selection: Pick<PaneState, 'selNode' | 'selEdge' | 'selGroup'>;
    from: string; to: string | null; picking: 'from' | 'to' | null;
    paths: readonly GraphPath[]; route: 0 | 1; comparing: boolean; comparison: ReturnType<typeof compareGraphPaths> | null;
    status: string; active: string | null; nodes: ReadonlySet<string>; edges: ReadonlySet<GraphEdge>;
    animation?: unknown; layout: string;
  };
  let graphPathSession: GraphPathSession | null = null;
  type OverviewCheckpoint = { owner: OverviewOwner; view: OverviewView; focus: HTMLElement | null };
  type OverviewReturn = OverviewCheckpoint & { selection: ReturnType<typeof overviewSelection>; revision: number };
  let overviewOwner: OverviewOwner | undefined;
  let overviewPeek: OverviewCheckpoint | undefined;
  let overviewReturn: OverviewReturn | undefined;
  const overviewDock = new ResizeObserver(() => { if (overviewOwner) positionOverview(overviewOwner.layers); });
  const overview = createCanvasOverviewPanel<OverviewOwner>(appShell, minimapBtn, {
    move: moveOverviewCamera, finishPeek: finishOverviewPeek, returnToOrigin: returnOverviewCamera,
    goToViewpoint: goToOverviewViewpoint,
    openViewpointBeside: openOverviewViewpointBeside,
    nameViewpoint: nameOverviewViewpoint,
    removeViewpoint: removeOverviewViewpoint,
    didClose: () => {
      overviewReturn = undefined;
      overviewOwner = undefined;
      overviewDock.disconnect();
    },
  });
  let overviewReady = false;

  function overviewCamera(layers: PixiLayers): OverviewBounds {
    const { viewport } = layers;
    const start = viewport.toWorld(0, 0);
    const end = viewport.toWorld(viewport.screenWidth, viewport.screenHeight);
    return { left: start.x, top: start.y, right: end.x, bottom: end.y };
  }

  function positionOverview(layers: PixiLayers) {
    const shell = appShell.getBoundingClientRect();
    const bounds = layers.app.canvas.getBoundingClientRect();
    const map = overview.element.getBoundingClientRect();
    const inspector = editCtx.editPanel.getBoundingClientRect();
    let right = Math.max(12, Math.min(shell.width - map.width - 12, shell.right - bounds.right + 12));
    const mapRight = shell.right - right;
    if (inspector.width > 0 && inspector.top < map.bottom && inspector.bottom > map.top
      && inspector.left < mapRight && inspector.right > mapRight - map.width) {
      const beside = inspector.left - 10;
      if (beside - map.width >= bounds.left + 12) right = shell.right - beside;
    }
    const value = `${Math.round(right)}px`;
    if (overview.element.style.getPropertyValue('--ns-overview-right') !== value) {
      overview.element.style.setProperty('--ns-overview-right', value);
    }
  }

  function overviewOwnerIsLoaded(owner: OverviewOwner): boolean {
    const { pane, layers: { app } } = owner;
    return overviewReady && !mountWritesPaused && !pane.textViewActive && panePixi(pane) === owner.layers
      && scopedPaneGraph(pane) === owner.graph && paneLoadedTab(pane) === owner.file && pane.activeMode === owner.mode
      && paneGraphLoads.get(pane) === owner.load
      && app.canvas.isConnected && app.canvas.clientWidth > 0 && app.canvas.clientHeight > 0;
  }

  function overviewOwnerIsCurrent(owner: OverviewOwner): boolean {
    return overview.open && overviewOwnerIsLoaded(owner) && owner.pane === focusedPaneState() && !workbenchHome.element.open;
  }

  function getOverviewComparison(owner: OverviewOwner): OverviewComparison | undefined {
    if (!splitActive || !overviewViewpointDocument(owner) || paneViewportTabs.get(owner.pane) !== owner.file) return;
    const runtime = paneRuntime(owner.pane);
    const peers: { label: string; bounds: OverviewBounds }[] = [];
    for (const pane of allPaneOwners()) {
      if (pane === owner.pane || pane.textViewActive || pane.canvasContainer.style.display === 'none'
        || paneRuntime(pane) !== runtime || scopedPaneGraph(pane) !== owner.graph
        || paneViewportTabs.get(pane) !== owner.file || paneLoadedTab(pane) !== owner.file) continue;
      const layers = panePixi(pane);
      if (!layers?.app.canvas.isConnected || !layers.viewport.screenWidth || !layers.viewport.screenHeight) continue;
      const bounds = overviewCamera(layers);
      if (Object.values(bounds).every(Number.isFinite)) peers.push({ label: panePickName(pane.index), bounds });
    }
    if (peers.length) return { active: panePickName(owner.pane.index), peers };
  }

  function readOverviewView(layers: PixiLayers): OverviewView {
    const { center, scale } = layers.viewport;
    return { centerX: center.x, centerY: center.y, scale: scale.x };
  }

  function applyOverviewView(owner: OverviewOwner, view: OverviewView, transient = false) {
    const { pane, layers } = owner;
    const { viewport } = layers;
    viewport.plugins.remove('animate');
    viewport.plugins.get('decelerate')?.reset();
    const changedZoom = viewport.scale.x !== view.scale;
    if (changedZoom) viewport.scale.set(view.scale);
    viewport.moveCenter(view.centerX, view.centerY);
    if (!transient) scheduleSpaceViewportSave(pane);
    drawViewport(pane);
    if (overviewOwnerIsCurrent(owner)) overview.updateCamera(overviewCamera(layers), viewport.scale.x);
    if (changedZoom) rafDraw();
  }

  function overviewSelection(pane: PaneState) {
    const box = paneBoxSelection.get(pane)?.();
    return [pane.selNode, pane.selEdge, pane.selGroup, box?.nodeIds.length ? box.nodeIds : null, box?.edges ?? null] as const;
  }

  function overviewReturnIsCurrent(checkpoint: OverviewReturn): boolean {
    if (!overviewOwnerIsCurrent(checkpoint.owner) || paneRuntime(checkpoint.owner.pane).changeRevision !== checkpoint.revision) return false;
    const selected = overviewSelection(checkpoint.owner.pane);
    return checkpoint.selection.every((value, index) => value === selected[index]);
  }

  function syncOverviewOrigin() {
    if (overviewReturn && !overviewReturnIsCurrent(overviewReturn)) overviewReturn = undefined;
    const bookmark = overviewPeek ?? overviewReturn;
    if (!bookmark) { overview.setOrigin(undefined, false); return; }
    const { viewport } = bookmark.owner.layers;
    const { centerX, centerY, scale } = bookmark.view;
    const halfWidth = viewport.screenWidth / (2 * scale), halfHeight = viewport.screenHeight / (2 * scale);
    overview.setOrigin({ left: centerX - halfWidth, top: centerY - halfHeight,
      right: centerX + halfWidth, bottom: centerY + halfHeight }, Boolean(overviewPeek));
  }

  function overviewViewpointDocument(owner: OverviewOwner): GraphData | undefined {
    const { pane, graph, file } = owner;
    if (file && !isVaultLocationTabId(file) && !pane.structureView && !pane.localContextProjection
      && paneRuntimeGraph(pane) === graph) return graph;
  }

  function canEditOverviewViewpoints(owner: OverviewOwner): boolean {
    const runtime = paneRuntime(owner.pane);
    return overviewOwnerIsCurrent(owner) && Boolean(overviewViewpointDocument(owner)) && canMutateCanvasPane(owner.pane)
      && !runtime.externalConflict && !runtime.fileOperationActive && !tidyPreview && !graphPathSession && !foldedRelationPreview;
  }

  function setOverviewViewpoints(owner: OverviewOwner, points: OverviewViewpoint[]) {
    owner.graph.settings = { ...(owner.graph.settings ?? DEFAULT_SETTINGS), overviewViewpoints: points };
    scheduleSaveForRuntime(paneRuntime(owner.pane));
    draw();
  }

  function overviewAnchorPosition(owner: OverviewOwner, id: string, node: GraphData['nodes'][number],
    positions?: ReadonlyMap<string, GraphData['nodes'][number]>): EdgePoint | undefined {
    if (!node || node._dying) return;
    const canvas = canvasImageScenes.get(owner.layers);
    const live = positions ? positions.get(id)
      : (canvas?.graph === owner.graph ? canvas.nodes.find(candidate => candidate.id === id) : undefined)
        ?? scopedPaneSimulationManager(owner.pane)?.getSim()?.nodes().find((candidate: any) => candidate.id === id);
    const position = owner.pane.structureBoundaryShapes.get(id)?.center ?? (live && !live._dying ? live : node);
    return Number.isFinite(position.x) && Number.isFinite(position.y) ? position : undefined;
  }

  function rememberOverviewPositions(settings: GraphSettings, positionFor: (id: string) => EdgePoint | undefined) {
    const points = readOverviewViewpoints(settings.overviewViewpoints);
    let changed = false;
    const updated = points.map(point => {
      if (!point.anchor) return point;
      const resolved = resolveOverviewViewpoint(point, positionFor(point.anchor.nodeId));
      changed ||= resolved !== point;
      return resolved;
    });
    return changed ? { ...settings, overviewViewpoints: updated } : settings;
  }

  async function nameOverviewViewpoint(owner: OverviewOwner, id?: string) {
    if (overviewPeek || !canEditOverviewViewpoints(owner)) return;
    const existing = readOverviewViewpoints(owner.graph.settings?.overviewViewpoints);
    const prior = existing.find(point => point.id === id);
    if (id !== undefined && !prior) return;
    if (!prior && existing.length >= 24) { showToast('一张图最多保存 24 个观察点', 'info'); return; }
    const view = readOverviewView(owner.layers);
    const selectedId = !prior ? owner.pane.selNode : null;
    const selected = selectedId && !canvasHitVisibility.get(owner.layers)?.hiddenNodes.has(selectedId)
      ? owner.graph.nodes.find(node => node.id === selectedId) : undefined;
    const position = selectedId && overviewAnchorPosition(owner, selectedId, selected);
    const anchor = position && selectedId ? {
      nodeId: selectedId, offsetX: view.centerX - position.x, offsetY: view.centerY - position.y,
    } : undefined;
    const result = anchor ? await promptWithOption('观察点名称', `随「${overviewViewpointName(selected.label) || '未命名节点'}」移动`)
      : { value: await safePrompt('观察点名称', prior?.name), checked: false };
    const name = overviewViewpointName(result?.value);
    if (!name || !canEditOverviewViewpoints(owner)) return;
    const latest = readOverviewViewpoints(owner.graph.settings?.overviewViewpoints);
    if (latest.some(point => point.name === name && point.id !== id)) {
      showToast('已经有这个名字的观察点', 'info');
      return;
    }
    if (id !== undefined) {
      if (!latest.some(point => point.id === id && point.name === prior?.name && point.name !== name)) return;
      setOverviewViewpoints(owner, latest.map(point => point.id === id ? { ...point, name } : point));
    } else if (latest.length < 24) {
      const point: OverviewViewpoint = { id: crypto.randomUUID(), name, ...view, ...(anchor && result?.checked ? { anchor } : {}) };
      const anchorId = point.anchor?.nodeId;
      const node = anchorId && owner.graph.nodes.find(node => node.id === anchorId);
      const latestPosition = anchorId ? overviewAnchorPosition(owner, anchorId, node) : undefined;
      setOverviewViewpoints(owner, [...latest, resolveOverviewViewpoint(point, latestPosition)]);
    }
  }

  async function removeOverviewViewpoint(owner: OverviewOwner, id: string) {
    if (!canEditOverviewViewpoints(owner)) return;
    const point = readOverviewViewpoints(owner.graph.settings?.overviewViewpoints).find(candidate => candidate.id === id);
    if (!point || !await confirmAction(`删除观察点「${point.name}」？`, { confirm: '删除' }) || !canEditOverviewViewpoints(owner)) return;
    const latest = readOverviewViewpoints(owner.graph.settings?.overviewViewpoints);
    if (latest.some(candidate => candidate.id === id && candidate.name === point.name)) {
      setOverviewViewpoints(owner, latest.filter(candidate => candidate.id !== id));
    }
  }

  function recordOverviewOrigin(owner: OverviewOwner, view: OverviewView, focus: HTMLElement | null) {
    if (!overviewReturn || !overviewReturnIsCurrent(overviewReturn)) {
      overviewReturn = { owner, view, focus, selection: overviewSelection(owner.pane), revision: paneRuntime(owner.pane).changeRevision };
    }
  }

  function overviewViewpoint(owner: OverviewOwner, id: string): OverviewViewpoint | undefined {
    const drawn = readOverviewViewpoints(owner.graph.settings?.overviewViewpoints).find(candidate => candidate.id === id);
    if (!drawn) return;
    const anchorId = drawn.anchor?.nodeId;
    const node = anchorId && owner.graph.nodes.find(candidate => candidate.id === anchorId);
    return resolveOverviewViewpoint(drawn, anchorId ? overviewAnchorPosition(owner, anchorId, node) : undefined);
  }

  function goToOverviewViewpoint(owner: OverviewOwner, id: string, focus: HTMLElement | null): boolean {
    if (overviewPeek || !overviewOwnerIsCurrent(owner) || !overviewViewpointDocument(owner)) return false;
    const point = overviewViewpoint(owner, id);
    if (!point) return false;
    const view = readOverviewView(owner.layers);
    if (view.scale === point.scale && Math.hypot(view.centerX - point.centerX, view.centerY - point.centerY) * view.scale < 1) return false;
    if (owner.pane.centerMode && owner.pane.selNode) { void saveCurrent(); clearEd(); }
    recordOverviewOrigin(owner, view, focus);
    applyOverviewView(owner, point);
    syncOverviewOrigin();
    return true;
  }

  function overviewSplitTarget(owner: OverviewOwner): PaneState | undefined {
    if (!overviewViewpointDocument(owner) || coordinateLayoutModes.has(owner.mode)) return;
    if (!splitActive) return pane1;
    const others = allPaneOwners().filter(pane => pane !== owner.pane && pane.canvasContainer.style.display !== 'none');
    others.sort((a, b) => Math.abs(a.index - owner.pane.index) - Math.abs(b.index - owner.pane.index) || b.index - a.index);
    const runtime = paneRuntime(owner.pane);
    return others.find(pane => paneRuntime(pane) === runtime) ?? others[0];
  }

  async function openOverviewViewpointBeside(owner: OverviewOwner, id: string) {
    if (splitPending || overviewPeek || !overviewOwnerIsCurrent(owner)
      || markdownSourceEditor?.isOpen() || blockForTextDraft('并排打开观察点')) return;
    const target = overviewSplitTarget(owner);
    const point = overviewViewpoint(owner, id);
    if (!target || !point || target.textViewActive || target.draggingNode) return;
    const destination = adapter, sourceRuntime = paneRuntime(owner.pane);
    const wasSplit = splitActive;
    const targetRuntime = paneRuntime(target), targetFile = paneLoadedTab(target);
    const targetLoad = paneGraphLoads.get(target);
    const sourceCurrent = () => overviewOwnerIsCurrent(owner) && adapter === destination && paneRuntime(owner.pane) === sourceRuntime;
    let created = false;
    splitPending = true;
    syncSplitControls();
    draw();
    try {
      if (wasSplit && targetFile && targetRuntime !== sourceRuntime) {
        const label = panePickName(target.index);
        const body = document.createElement('p');
        body.className = 'ns-overview-split-message';
        const currentName = isVaultLocationTabId(targetFile) ? graphTabLabel(targetFile) : targetFile.replace(/\.json$/i, '');
        body.textContent = `${label}当前是「${currentName}」。切换会记住那张图的阅读位置。`;
        const confirmed = await confirmAction(`在${label}打开「${point.name}」？`, {
          body,
          confirm: `在${label}打开`,
        });
        if (!confirmed) return;
      }
      if (!sourceCurrent() || overviewSplitTarget(owner) !== target || paneRuntime(target) !== targetRuntime
        || paneLoadedTab(target) !== targetFile || paneGraphLoads.get(target) !== targetLoad || splitActive !== wasSplit
        || !overviewViewpoint(owner, id)) return;
      if (!wasSplit) {
        created = await openFirstSplitPane(owner.file, undefined, false);
        if (!created) return;
        persistTabs();
      } else if (targetRuntime !== sourceRuntime && !await openTab(owner.file, target)) return;
      if (!sourceCurrent() || !splitActive || !allPaneOwners().includes(target) || paneRuntime(target) !== sourceRuntime
        || paneLoadedTab(target) !== owner.file || paneViewportTabs.get(target) !== owner.file) return;

      const layers = panePixi(target);
      if (!layers) return;
      if (target.structureView) exitStructureForPane(target);
      if (target.localContext) closeLocalContextForPane(target);
      if (target.centerMode && target.selNode) target.selNode = null;
      const besideOwner = { pane: target, layers, graph: owner.graph, file: owner.file, mode: target.activeMode, load: paneGraphLoads.get(target) };
      const current = overviewViewpoint(besideOwner, id);
      if (!current || !overviewOwnerIsLoaded(besideOwner)) return;
      applyOverviewView(besideOwner, current);
      if (dualPane.isCompact) {
        overview.hide(false);
        switchFocusedPane(target.index);
        focusPaneCanvas(target);
      }
    } catch (error) {
      reportWorkbenchActionError(error);
    } finally {
      if (!wasSplit && !created && splitActive && extraPanes.length === 1 && destination === adapter) removeSplitPane(0);
      splitPending = false;
      syncSpaceNavigation();
      draw();
    }
  }

  function moveOverviewCamera(owner: OverviewOwner, point: EdgePoint, travel: OverviewTravel, focus: HTMLElement | null): boolean {
    if (!overviewOwnerIsCurrent(owner) || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
    if (travel === 'scrub' && (!overviewPeek || !overviewOwnerIsCurrent(overviewPeek.owner))) return false;
    const view = readOverviewView(owner.layers);
    if (travel === 'jump') {
      if (overviewPeek || Math.hypot(view.centerX - point.x, view.centerY - point.y) * view.scale < 1) return false;
      recordOverviewOrigin(owner, view, focus);
    } else if (travel === 'peek') overviewPeek = { owner, view, focus };
    applyOverviewView(owner, { centerX: point.x, centerY: point.y, scale: view.scale }, travel !== 'jump');
    syncOverviewOrigin();
    return true;
  }

  function restoreOverviewFocus(bookmark: OverviewCheckpoint) {
    const { focus, owner } = bookmark;
    if (focus?.isConnected && focus !== document.body && focus.getClientRects().length && !focus.closest('[inert]')) {
      focus.focus({ preventScroll: true });
    } else focusPaneCanvas(owner.pane);
  }

  function finishOverviewPeek(restoreFocus: boolean) {
    const bookmark = overviewPeek;
    overviewPeek = undefined;
    if (bookmark && overviewOwnerIsLoaded(bookmark.owner)) {
      applyOverviewView(bookmark.owner, bookmark.view);
      if (restoreFocus && overviewOwnerIsCurrent(bookmark.owner)) restoreOverviewFocus(bookmark);
    }
    if (overview.open) syncOverviewOrigin();
  }

  function returnOverviewCamera() {
    const bookmark = overviewReturn;
    overviewReturn = undefined;
    syncOverviewOrigin();
    if (!bookmark || !overviewReturnIsCurrent(bookmark)) return;
    applyOverviewView(bookmark.owner, bookmark.view);
    restoreOverviewFocus(bookmark);
  }

  function clearOverviewTravel() {
    if (!overview.open) return;
    overviewReturn = undefined;
    overview.cancelHold();
    syncOverviewOrigin();
  }

  function toggleOverview(origin: HTMLElement) {
    if (overview.open) { overview.hide(true); return; }
    if (!overviewReady) return;
    const pane = focusedPaneState(), layers = panePixi(pane);
    if (!layers?.app.canvas.clientWidth || pane.textViewActive || workbenchHome.element.open
      || markdownSourceEditor?.isOpen() || blockForTextDraft('打开全局视图')) return;
    overview.show(origin);
    draw();
  }

  minimapBtn.onclick = () => toggleOverview(minimapBtn);

  type TidyPlan = ReturnType<typeof tidySelection>;
  type TidyPreviewRequest = {
    pane: PaneState;
    graph: GraphData;
    layers: PixiLayers;
    bodies: ReadonlyMap<string, TidyNode>;
    edges: readonly { source: string; target: string; route: SemanticEdgeRoute }[];
    nearby: TidyPlan;
    branches?: () => TidyPlan;
    center?: string;
    current: () => boolean;
    apply: (plan: TidyPlan, transition: boolean) => boolean;
    freeze: () => (resume: boolean) => void;
  };
  type TidyPreviewSession = TidyPreviewRequest & {
    mode: TidyPreviewMode; view: TidyPreviewView; plan: TidyPlan; branchPlan?: TidyPlan;
    layer: Graphics; release: (resume: boolean) => void; shield: HTMLElement; events: AbortController; resize: ResizeObserver;
  };
  let tidyPreview: TidyPreviewSession | null = null;
  const tidyPanel = createTidyPreviewPanel(appShell, {
    mode: mode => {
      if (!tidyPreview || (mode === 'branches' && !tidyPreview.branches)) return;
      const session = tidyPreview;
      session.mode = mode;
      session.plan = mode === 'branches' ? session.branchPlan ??= session.branches!() : session.nearby;
      updateTidyPreview();
    },
    view: view => { if (tidyPreview) { tidyPreview.view = view; updateTidyPreview(); } },
    cancel: () => closeTidyPreview(true),
    apply: () => {
      const session = tidyPreview;
      if (!session?.plan.positions.size) return;
      if (!session.current()) { closeTidyPreview(true); return; }
      closeTidyPreview(true, true);
      if (!session.apply(session.plan, session.view !== 'after')) {
        session.release(true);
        draw();
      }
    },
  });

  function positionTidyPreview(pane: PaneState) {
    const bounds = pane.canvasContainer.getBoundingClientRect(), shell = appShell.getBoundingClientRect();
    const panel = tidyPanel.element;
    panel.style.setProperty('--ns-tidy-left', `${bounds.left - shell.left + bounds.width / 2}px`);
    panel.style.setProperty('--ns-tidy-width', `${Math.max(0, bounds.width - 24)}px`);
    document.body.style.setProperty('--ns-tidy-toast-clearance', `${panel.offsetHeight + 10}px`);
  }

  function updateTidyPreview() {
    const session = tidyPreview;
    if (!session) return;
    if (!session.current()) { closeTidyPreview(); return; }
    const { layer, view, plan, pane, bodies, edges, layers } = session;
    layer.visible = view === 'overlay';
    if (layer.visible) {
      const { accent } = getAccentColorsForTheme(pane.graphTheme);
      paintTidyPreview(layer, bodies, edges, plan.positions, accent, layers.viewport.scale.x);
    }
    tidyPanel.sync(session.mode, view, plan.positions.size, plan.remaining, session.center);
    draw();
  }

  function openTidyPreview(request: TidyPreviewRequest) {
    closeGraphPath(true);
    closeTidyPreview();
    overview.hide();
    closeDraftComparison();
    closeHoveredMedia();
    selectedNotePreview.hide();
    const { pane, layers } = request;
    const layer = new Graphics({ label: 'tidy-preview' });
    layer.eventMode = 'none';
    layers.viewport.addChild(layer);
    const shield = document.createElement('div');
    shield.className = 'ns-tidy-shield';
    shield.setAttribute('aria-hidden', 'true');
    shield.onpointerdown = () => closeTidyPreview(true);
    shield.oncontextmenu = event => event.preventDefault();
    pane.canvasContainer.append(shield);
    const events = new AbortController();
    const resize = new ResizeObserver(() => positionTidyPreview(pane));
    resize.observe(pane.canvasContainer);
    resize.observe(tidyPanel.element);
    tidyPreview = { ...request, mode: 'nearby', view: 'overlay', plan: request.nearby,
      layer, shield, events, resize, release: request.freeze() };
    document.addEventListener('pointerdown', event => {
      if (event.target instanceof Node && !tidyPanel.element.contains(event.target) && !shield.contains(event.target)) closeTidyPreview();
    }, { capture: true, signal: events.signal });
    tidyPanel.show();
    positionTidyPreview(pane);
    updateTidyPreview();
  }

  function closeTidyPreview(restoreFocus = false, committing = false) {
    const session = tidyPreview;
    if (!session) return;
    tidyPreview = null;
    session.events.abort();
    session.resize.disconnect();
    session.shield.remove();
    session.layer.destroy();
    session.release(!committing);
    tidyPanel.hide();
    document.body.style.removeProperty('--ns-tidy-toast-clearance');
    if (restoreFocus && focusedPaneState() === session.pane) focusPaneCanvas(session.pane);
    if (!committing) draw();
  }


  // --- 主题应用函数 ---
  // 通过 CSS 变量统一控制所有 UI 组件的颜色，无需逐元素 querySelectorAll
  // 当前主题的强调色（用于节点选中高亮）
  let themeAccentColor = 0x5B8FF9;
  let themeAccentAltColor = 0xF59E0B;

  // pane 0 自己的强调色缓存（不随 UI 聚焦切换而改变）
  let _pane0AccentColor = 0x5B8FF9;
  let _pane0AccentAltColor = 0xF59E0B;

  /** 仅设置 UI 主题（CSS 变量 + body 背景），不干涉两窗格各自的画布背景 */
  const applyUIToFocusedPane = (graphThemeName: string) => {
    const t = getTheme(graphThemeName);
    applyThemeVars(document.documentElement, t);
    document.body.style.background = t.canvasBackground;
    const accentHex = getComputedStyle(document.documentElement).getPropertyValue('--fg-accent').trim();
    const warningHex = getComputedStyle(document.documentElement).getPropertyValue('--fg-warning').trim();
    const acc = parseInt(accentHex.replace('#', ''), 16) || 0x5B8FF9;
    const alt = parseInt(warningHex.replace('#', ''), 16) || 0xF59E0B;
    themeAccentColor = acc; themeAccentAltColor = alt;
    // 保存到对应窗格（各自保留，供 renderPane 读取）
    const focusedExtra = focusedPaneIndex > PANE_LEFT ? extraPanes[focusedPaneIndex - 1] : null;
    if (focusedExtra) {
      focusedExtra.themeAccentColor = acc; focusedExtra.themeAccentAltColor = alt;
    } else {
      _pane0AccentColor = acc; _pane0AccentAltColor = alt;
    }
    const ea = (window as any).electronAPI;
    if (ea?.setTitlebarColor) ea.setTitlebarColor(t.canvasBackground);
  };

  /** 设置单个窗格的画布背景（从自己的主题提取，两侧互不干涉） */
  const applyPaneCanvasBg = (container: HTMLElement, graphThemeName: string) => {
    const theme = getTheme(graphThemeName);
    container.style.background = theme.canvasBackground;
    setMediaPaneTheme(container, theme);
  };

  // --- 全局 checkbox 主题适配 ---
  const checkboxStyle = document.createElement('style');
  checkboxStyle.id = 'fg-checkbox-style';
  checkboxStyle.textContent = `input[type="checkbox"]{accent-color:var(--fg-accent,#5B8FF9)}`;
  document.head.appendChild(checkboxStyle);

  // --- 检测 backdrop-filter 支持（鸿蒙/HarmonyOS WebView 不支持）---
  const supportsBackdrop = CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
  if (!supportsBackdrop) {
    // 将所有玻璃面板降级为实色背景
    document.documentElement.style.setProperty('--fg-surface-glass', 'var(--fg-surface)');
    document.documentElement.style.setProperty('--fg-surface-elevated', 'var(--fg-surface)');
  }

  // ===== 侧边栏 =====
  let openTabs: string[] = [];
  let activeTab = '开始';
  let fileSystemMountPath: string | null = null;
  let graphStorageMountPath: string | null = null;
  let configuredGraphFolderRelative: string | null = null;
  let desktopWorkspaceIssue: string | null = null;
  let mountedSAFVault: SAFVaultMount | null = null;
  let safVaultDetectionFailed = false;
  let mountedStorageScope: string | null = null;
  let mountWritesPaused = false;
  const workspaceStateKey = (key: string) => mountedStorageScope === null
    ? key : `${key}:mount:${encodeURIComponent(mountedStorageScope)}`;
  const graphRecovery = (fileName: string) => createRecoveryStorage(fileName, localStorage, mountedStorageScope);
  const readRecoveryGraph = (fileName: string): GraphData | null => {
    try {
      const raw = graphRecovery(fileName).readSnapshot();
      return raw ? JSON.parse(raw) as GraphData : null;
    } catch { return null; }
  };
  let vaultIndex: VaultIndex | null = null;
  let refreshOpenResourceReferences: () => void = () => {};
  let hydrateGraphResourceReferencePreviews: (data: GraphData) => Promise<boolean> = async () => false;
  let ensureGraphResourceReferencePreviews: (data: GraphData) => void = () => {};
  let hydrateGraphSpaceReferences: (data: GraphData, ownerGraph: string) => Promise<boolean> = async () => false;
  let ensureGraphSpaceReferences: (data: GraphData, ownerGraph: string) => void = () => {};
  let refreshOpenSpaceReferences: (sourceGraph?: string) => Promise<void> = async () => {};
  let referenceVaultPathIntoFocusedGraph: (path: string, kind: VaultResourceKind) => Promise<void> = async () => {
    showToast('引用功能尚未就绪', 'warning', 2200);
  };
  const vaultViewportMemory = new VaultViewportMemory(localStorage);
  const spaceViewportMemory = new ViewportMemory(localStorage, () => workspaceStateKey('fg-space-viewports-v1'));
  const subsetOriginMoves = new GraphSubsetOriginMoves(localStorage, () => workspaceStateKey('fg-subset-origin-moves'));
  const workbenchPositionMemory = createWorkbenchPositionMemory(localStorage, () => workspaceStateKey('fg-workbench-position-v1'));
  const readingRouteMemory = createReadingRouteMemory(localStorage, () => workspaceStateKey('fg-reading-routes-v1'));
  const graphDraftStore = createGraphDraftStore();
  const graphPrintStore = createGraphPrintStore();
  const capApp = isCapacitor();
  const isHarmony = !capApp && isHarmonyOS();

  // ---- 文件适配器（统一五平台 I/O） ----
  let adapter: FileAdapter = createStorageAdapter();
  const workspaceMutations = new WorkspaceMutationCoordinator(() => ({
    adapter, scope: mountedStorageScope, paused: mountWritesPaused,
  }));
  let adapterScope: string | FileSystemDirectoryHandle = 'storage';
  let workbenchSearch: { adapter: FileAdapter; index: WorkspaceSearchIndex } | undefined;
  const selectAdapter = () => {
    const ea = (window as any).electronAPI;
    const mountedPath = fileSystemMountPath && fileSystemMountPath !== 'graphs' ? fileSystemMountPath : null;
    const electronRoot = ea && mountedPath ? graphStorageMountPath || mountedPath : null;
    const handle = !ea && mountedPath ? getDirHandle() : null;
    const safMounted = mountedStorageScope?.startsWith('saf:') && safIsAvailable();
    const scope = safMounted ? 'saf' : electronRoot ? `${desktopWorkspaceIssue ? 'offline' : 'electron'}:${electronRoot}`
      : handle ?? (capApp ? 'capacitor' : isHarmony ? 'harmony' : 'storage');
    if (scope === adapterScope) return;
    adapterScope = scope;
    if (scope === 'saf') {
      adapter = createSAFAdapter(safVaultDetectionFailed ? null : mountedSAFVault?.graphDirectory, mountedSAFVault?.legacyRootGraphs);
    }
    else if (electronRoot) adapter = desktopWorkspaceIssue
      ? createUnavailableDesktopGraphAdapter(desktopWorkspaceIssue) : createElectronAdapter(electronRoot);
    else if (handle) adapter = createFSAAdapter(() => handle);
    else if (capApp) adapter = createCapacitorAdapter();
    else if (isHarmony) adapter = createHarmonyAdapter();
    else adapter = createStorageAdapter();
  };
  const reinitAdapter = () => { selectAdapter(); };

  const clearTransientCategoryVisuals = (data: GraphData) => {
    for (const node of data.nodes || []) delete (node as any)._pieColors;
    delete (data as any)._categoryBoxes;
  };

  const repairGraphCreatedOrders = (data: GraphData): GraphData => {
    restoreLegacyFixedPositions(data);
    repairCreatedOrders(data.nodes || []);
    normalizeStructureNodeSizing(data);
    if (vaultIndex && data.settings?.sourceMode !== 'vault-readonly') {
      reconcileGraphResourceReferences(data, vaultIndex, fileSystemMountPath || vaultIndex.rootPath);
    }
    return data;
  };

  const vaultResourceForPath = (relativePath: string): VaultResource | null => {
    const normalized = normalizeVaultPath(relativePath);
    return [...(vaultIndex?.notes || []), ...(vaultIndex?.attachments || []), ...(vaultIndex?.graphs || [])]
      .find(resource => normalizeVaultPath(resource.path) === normalized) || null;
  };

  const vaultMarkdownImageResolverForNote = (path: string, absolutePath?: string): VaultMarkdownImageResolver | undefined => {
    const index = vaultIndex, scope = mountedStorageScope;
    if (!index?.isObsidianVault || !path || absolutePath &&
      normalizeVaultPath(absolutePath) !== normalizeVaultPath(joinVaultPath(index.rootPath, path))) return;
    const safMount = mountedSAFVault;
    const saf = safMount && safMount.directory.path === index.rootPath ? {
      treeUrl: Capacitor.convertFileSrc(safMount.directory.path),
      origin: window.location.origin,
    } : undefined;
    return image => {
      const current = vaultIndex;
      return current && current.rootPath === index.rootPath && mountedStorageScope === scope && mountedSAFVault === safMount
        ? resolveVaultMarkdownImage(current, path, image, saf) : null;
    };
  };

  function markdownSourceIdentity(location: MarkdownSourceLocation) {
    const index = vaultIndex;
    if (!index?.isObsidianVault) return;
    const path = normalizeVaultPath(location.path);
    const note = index.notes.find(candidate => normalizeVaultPath(candidate.path) === path);
    if (!note?.fileId || normalizeVaultPath(location.absolutePath) !== normalizeVaultPath(joinVaultPath(index.rootPath, note.path))) return;
    return { root: index.rootPath, scope: mountedStorageScope, fileId: note.fileId };
  }

  async function openTrackedMarkdownSource(editor: MarkdownSourceEditor, target: MarkdownSourceTarget, content?: string) {
    const identity = markdownSourceIdentity(target);
    const opened = await editor.open(target, content);
    const location = editor.activeTarget();
    if (opened && location && identity && editor.hasTarget(target)
      && mountedStorageScope === identity.scope && vaultIndex?.rootPath === identity.root) markdownSourceFiles.set(location, identity);
    return opened;
  }

  const readVaultGraphData = async (fileName: string, markdown?: string): Promise<GraphData | null> => {
    const finishProjection = (data: GraphData) => repairGraphCreatedOrders(
      applyVaultProjectionDefaults(data, DEFAULT_SETTINGS, presetDefaults),
    );
    if (isVaultSpaceTabId(fileName)) {
      const spacePath = vaultSpacePathFromTabId(fileName);
      if (spacePath === null || !vaultIndex) return null;
      return finishProjection(vaultFolderToGraph(vaultIndex, spacePath, fileSystemMountPath || vaultIndex.rootPath));
    }
    const relativePath = vaultPathFromTabId(fileName);
    if (!relativePath || !vaultIndex) return null;
    const index = vaultIndex, scope = mountedStorageScope;
    const resource = vaultResourceForPath(relativePath);
    const kind = resource?.kind || (/\.md$/i.test(relativePath) ? 'markdown' : null);
    if (kind === 'markdown') {
      const raw = markdown ?? await readVaultTextForPreview(relativePath);
      if (raw === null || mountedStorageScope !== scope || vaultIndex?.rootPath !== index.rootPath) return null;
      const projection = finishProjection(markdownToGraph(
        relativePath,
        raw,
        resource || undefined,
        index,
        fileSystemMountPath || index.rootPath,
      ));
      if (resource?.fileId && projection.nodes[0]) {
        vaultProjectionFiles.set(projection.nodes[0], { root: index.rootPath, scope, fileId: resource.fileId });
      }
      return projection;
    }
    if (kind === 'image' || kind === 'audio' || kind === 'video' || kind === 'pdf') {
      const mediaUrl = resource?.mediaUrl || joinVaultPath(vaultIndex.rootPath, relativePath);
      return finishProjection(attachmentToGraph(relativePath, mediaUrl, kind));
    }
    return null;
  };

  const recoveredGraphReads = new WeakMap<GraphData, string | null>();
  const desktopDiskReads = new WeakMap<GraphData, { adapter: FileAdapter; scope: string; contents: string }>();
  const rememberDesktopDiskRead = (runtime: GraphRuntime, saved: GraphData | null) => {
    const version = saved && desktopDiskReads.get(saved);
    if (version?.adapter === adapter && version.scope === mountedStorageScope) {
      runtime.rememberDesktopDiskVersion(version.scope, version.contents);
    }
  };
  const markRecoveredRuntimeDirty = (runtime: GraphRuntime, saved: GraphData | null, pending: Set<string>): boolean => {
    if (!saved) return false;
    rememberDesktopDiskRead(runtime, saved);
    if (!recoveredGraphReads.has(saved)) return false;
    runtime.recoveryExpectedDisk = recoveredGraphReads.get(saved);
    runtime.markDirty();
    pending.add(runtime.fileName);
    return true;
  };

  const readGraphData = async (fileName: string, diskOnly = false): Promise<GraphData | null> => {
    if (isVaultLocationTabId(fileName)) return readVaultGraphData(fileName);
    if (desktopWorkspaceIssue) return null;
    const recovery = graphRecovery(fileName);
    const origin = adapter;
    const scope = mountedStorageScope;
    const r = await origin.readFile(fileName);
    if (r.ok && r.value) {
      const contents = r.value;
      const recordRead = (saved: GraphData) => {
        if (scope?.startsWith('electron:') && origin.writeFileIfUnchanged) desktopDiskReads.set(saved, { adapter: origin, scope, contents });
        return saved;
      };
      if (!diskOnly && recovery.hasUnsynced()) {
        const useRecovery = await confirmAction(
          `“${fileName.replace(/\.json$/, '')}”有尚未同步到文件的恢复副本。`,
          { confirm: '使用恢复副本', cancel: '使用磁盘版本' },
        );
        if (useRecovery) {
          const snapshot = recovery.readSnapshot();
          if (snapshot) {
            const parsed = repairGraphCreatedOrders(JSON.parse(snapshot) as GraphData);
            clearTransientCategoryVisuals(parsed);
            recoveredGraphReads.set(parsed, contents);
            return recordRead(parsed);
          }
        } else {
          recovery.clearUnsynced();
        }
      }
      const parsed = repairGraphCreatedOrders(JSON.parse(r.value) as GraphData);
      const cached = diskOnly ? null : readRecoveryGraph(fileName);
      if (cached?.settings) parsed.settings = { ...cached.settings, ...(parsed.settings || {}) };
      clearTransientCategoryVisuals(parsed);
      return recordRead(parsed);
    }
    if (diskOnly) return null;
    const stored = readRecoveryGraph(fileName);
    if (!stored) return null;
    if (recovery.hasUnsynced()) {
      const useRecovery = await confirmAction(
        `无法读取“${fileName.replace(/\.json$/, '')}”的磁盘版本，是否打开本地恢复副本？`,
        { confirm: '打开恢复副本', cancel: '取消' },
      );
      if (!useRecovery) return null;
      recoveredGraphReads.set(stored, null);
      showToast('正在使用未同步的本地恢复副本', 'warning', 5000);
    }
    repairGraphCreatedOrders(stored);
    clearTransientCategoryVisuals(stored);
    return stored;
  };

  let lastSaveErrorAt = 0;
  const internalGraphWriteGuard = new InternalGraphWriteGuard();
  const reportSaveFailure = (fileName: string, detail: string) => {
    const now = Date.now();
    if (now - lastSaveErrorAt < 3000) return;
    lastSaveErrorAt = now;
    showToast(`“${fileName.replace(/\.json$/, '')}”保存失败：${detail}`, 'error', 6000);
  };

  const writeGraphSnapshot = async (
    fileName: string, snapshot: string, targetAdapter = adapter, recoveryRuntime?: GraphRuntime, snapshotRevision?: number,
  ): Promise<boolean> => {
    if (isVaultLocationTabId(fileName)) return true;
    if (mountWritesPaused) return false;
    const recovery = graphRecovery(fileName);
    const recoveryExpected = recoveryRuntime?.recoveryExpectedDisk;
    const recoveryGeneration = recoveryRuntime?.saveGeneration;
    const desktopScope = mountedStorageScope?.startsWith('electron:') && targetAdapter.writeFileIfUnchanged ? mountedStorageScope : null;
    // This runs as the queued write starts, after an earlier local save has recorded its disk version.
    const expectedDisk = recoveryRuntime?.expectedWriteDiskVersion(desktopScope);
    const currentDesktopWrite = () => adapter === targetAdapter && mountedStorageScope === desktopScope
      && recoveryRuntime?.fileName === fileName;
    const canWriteRecovery = () => adapter === targetAdapter && !mountWritesPaused
      && recoveryRuntime?.saveGeneration === recoveryGeneration && (!desktopScope || currentDesktopWrite());
    const write = expectedDisk === undefined
      ? targetAdapter.writeFile(fileName, snapshot)
      : writeFileAgainstVersion(targetAdapter, fileName, snapshot, expectedDisk, canWriteRecovery);
    const result = await write.catch(error => ({
      ok: false as const,
      error: error instanceof Error ? error.message : String(error),
    }));
    if (expectedDisk !== undefined && !canWriteRecovery()) return false;
    if (!result.ok || result.value !== true) {
      let detail = result.ok ? '存储设备拒绝了写入' : result.error;
      if (result.ok && typeof result.value === 'object' && recoveryRuntime) {
        recoveryRuntime.recoveryExpectedDisk = result.value.conflict;
        recoveryRuntime.markExternalConflict();
        detail = '磁盘内容与恢复草稿不同，请确认后保存';
      } else if (recoveryExpected === undefined && desktopScope && recoveryRuntime && currentDesktopWrite()) {
        recoveryRuntime.recoveryExpectedDisk = recoveryRuntime.expectedDesktopDiskVersion(desktopScope);
      }
      const latestDraft = desktopScope && recoveryRuntime && currentDesktopWrite() && snapshotRevision !== recoveryRuntime.changeRevision
        ? serializeGraphSnapshot(recoveryRuntime.graph, collectRuntimeSettings(recoveryRuntime)) : snapshot;
      const recovered = recovery.writeSnapshot(latestDraft) && recovery.markUnsynced();
      const recoveryStatus = recovered ? '，已保留恢复副本' : '，且无法写入恢复缓存';
      reportSaveFailure(fileName, `${detail}${recoveryStatus}`);
      return false;
    }
    if (recoveryExpected !== undefined && recoveryRuntime) recoveryRuntime.recoveryExpectedDisk = snapshot;
    if (desktopScope && recoveryRuntime && currentDesktopWrite()) recoveryRuntime.rememberDesktopDiskVersion(desktopScope, snapshot);
    internalGraphWriteGuard.mark(fileName);
    if (workbenchSearch?.adapter === targetAdapter) workbenchSearch.index.invalidate(fileName);
    recovery.writeSnapshot(snapshot);
    recovery.clearUnsynced();
    return true;
  };

  const writeGraphData = async (fileName: string, data: GraphData): Promise<boolean> =>
    writeGraphSnapshot(fileName, serializeGraphSnapshot(data, data.settings));

  const isNewGraphPathReserved = (path: string) => Boolean(runtimeRegistry.get(path) || graphRecovery(path).hasUnsynced());
  const writeNewGraphInLease = async (lease: WorkspaceMutationLease<FileAdapter>, destination: FileAdapter, path: string, data: GraphData) => {
    const canWrite = () => destination === lease.adapter && lease.isCurrent() && !isNewGraphPathReserved(path);
    const result = await createFileWithFallback(destination, path, serializeGraphSnapshot(data, data.settings), canWrite);
    if (!result.ok) {
      throw new Error(canWrite() ? '存储未能新建空间' : '存储位置或目标文件已变更，请重试');
    }
    if (result.value === 'exists') throw new Error('已有同名空间，请重试');
  };
  const writeNewGraph = async (destination: FileAdapter, path: string, data: GraphData) =>
    workspaceMutations.run(lease => writeNewGraphInLease(lease, destination, path, data));

  // --- 标签页持久化 ---
  const TABS_KEY = 'fg-open-tabs';
  const ACTIVE_KEY = 'fg-active-tab';
  function persistTabs() {
    if (desktopWorkspaceIssue) return;
    localStorage.setItem(workspaceStateKey(TABS_KEY), JSON.stringify(openTabs));
    localStorage.setItem(workspaceStateKey(ACTIVE_KEY), activeTab);
    // 持久化所有分屏窗格标签
    for (let i = 0; i < extraPanes.length; i++) {
      const ep = extraPanes[i];
      if (ep === markdownReferenceVisit?.temporary) continue;
      localStorage.setItem(workspaceStateKey(TABS_KEY + '-ep' + i), JSON.stringify(ep.openTabs));
      localStorage.setItem(workspaceStateKey(ACTIVE_KEY + '-ep' + i), ep.activeTab);
    }
  }
  function restoreTabs(): { tabs: string[]; active: string } | null {
    try {
      const raw = localStorage.getItem(workspaceStateKey(TABS_KEY));
      const active = localStorage.getItem(workspaceStateKey(ACTIVE_KEY));
      if (raw) {
        const tabs = JSON.parse(raw);
        if (Array.isArray(tabs) && tabs.length > 0) return { tabs, active: active || tabs[0] };
      }
    } catch {}
    return null;
  }

  const replaceTabPath = (tabs: string[], oldPath: string, newPath: string): string[] =>
    [...new Set(tabs.map(tab => tab === oldPath ? newPath : tab))];

  const renameOpenFile = (oldPath: string, newPath: string) => {
    openTabs = replaceTabPath(openTabs, oldPath, newPath);
    if (activeTab === oldPath) activeTab = newPath;
    if (dirtyTabs.delete(oldPath)) dirtyTabs.add(newPath);
    for (const pane of extraPanes) {
      pane.openTabs = replaceTabPath(pane.openTabs, oldPath, newPath);
      if (pane.activeTab === oldPath) pane.activeTab = newPath;
      if (pane.dirtyTabs.delete(oldPath)) pane.dirtyTabs.add(newPath);
    }
  };

  const removeOpenFile = async (path: string) => {
    const fallback = _flatTreePaths.find(name => name !== path)
      ?? (path === '未命名.json' ? '未命名 2.json' : '未命名.json');
    openTabs = openTabs.filter(tab => tab !== path);
    dirtyTabs.delete(path);
    if (activeTab === path) {
      if (openTabs.length === 0) openTabs.push(fallback);
      activeTab = openTabs[openTabs.length - 1];
      await loadGraphData(activeTab);
    }
    for (const pane of extraPanes) {
      pane.openTabs = pane.openTabs.filter(tab => tab !== path);
      pane.dirtyTabs.delete(path);
      if (pane.activeTab !== path) continue;
      if (pane.openTabs.length === 0) pane.openTabs.push(fallback);
      await loadGraphForPane(pane, pane.openTabs[pane.openTabs.length - 1]);
    }
  };

  const migrateOpenFile = async (oldPath: string, newPath: string, operation: () => Promise<Result<boolean>>) => {
    if (oldPath === newPath) return true;
    if (workspaceMutations.switching || mountWritesPaused) {
      showToast('资料库正在切换，请稍后重试', 'warning');
      return false;
    }
    return workspaceMutations.run(lease => migrateOpenFileCore(lease, oldPath, newPath, operation));
  };
  const migrateOpenFileCore = async (lease: WorkspaceMutationLease<FileAdapter>, oldPath: string, newPath: string, operation: () => Promise<Result<boolean>>) => {
    const metadataScope = lease.scope;
    const destinationRuntime = runtimeRegistry.get(newPath);
    if (destinationRuntime && destinationRuntime !== runtimeRegistry.get(oldPath)) {
      showToast(`目标文件已打开：${newPath}`, 'error');
      return false;
    }
    const runtime = runtimeRegistry.get(oldPath);
    const oldRecovery = graphRecovery(oldPath);
    const hadUnsyncedRecovery = oldRecovery.hasUnsynced();
    const data = runtime?.graph ?? await readGraphData(oldPath);
    const finishRuntimeOperation = () => {
      if (!runtime) return;
      runtime.fileOperationActive = false;
      if (!runtime.dirty || runtime.externalConflict) return;
      runtime.cancelPendingSave();
      runtime.saveTimeout = setTimeout(async () => {
        runtime.saveTimeout = null;
        await saveRuntimeNow(runtime);
      }, 300);
    };
    if (runtime?.fileOperationActive) return false;
    if (runtime) runtime.fileOperationActive = true;
    try {
      if (runtime) {
        runtime.cancelPendingSave();
        await runtime.waitForSaves();
        if ((runtime.dirty || runtime.externalConflict) && !await saveRuntimeNow(runtime, undefined, true)) return false;
        await runtime.invalidateSaves();
      }
      if (!lease.isCurrent()) return false;
      const result = await operation();
      if (!lease.isCurrent()) return false;
      if (!result.ok || result.value !== true) {
        showToast(`文件操作失败：${result.ok ? '存储设备拒绝了操作' : result.error}`, 'error', 6000);
        return false;
      }
      if (runtimeRegistry.get(oldPath)) runtimeRegistry.rename(oldPath, newPath);
      renameOpenFile(oldPath, newPath);
      if (mountedStorageScope === metadataScope) moveSavedSpaceViews(oldPath, newPath);
      subsetOriginMoves.record(oldPath, newPath);
      if (vaultIndex?.graphRootRelative) {
        const graphPrefix = normalizeVaultPath(vaultIndex.graphRootRelative).replace(/\/$/, '');
        const oldVaultPath = `${graphPrefix}/${normalizeVaultPath(oldPath)}`;
        const newVaultPath = `${graphPrefix}/${normalizeVaultPath(newPath)}`;
        for (const openRuntime of runtimeRegistry.values()) {
          if (rewriteGraphResourceReferencePaths(openRuntime.graph, oldVaultPath, newVaultPath) > 0) {
            scheduleSaveForRuntime(openRuntime);
          }
        }
      }
      for (const openRuntime of runtimeRegistry.values()) {
        if (rewriteSpaceReferenceGraphIds(openRuntime.graph, oldPath, newPath) > 0) {
          scheduleSaveForRuntime(openRuntime);
        }
      }
      if (data) {
        const targetRecovery = graphRecovery(newPath);
        targetRecovery.writeSnapshot(serializeGraphSnapshot(data, data.settings));
        if (hadUnsyncedRecovery) targetRecovery.markUnsynced();
      }
      oldRecovery.delete();
      await Promise.all([
        graphDraftStore.move(metadataScope, oldPath, newPath).catch(() => {
          showToast('图文件已移动，底稿仍保存在旧路径下', 'warning');
        }),
        graphPrintStore.move(metadataScope, oldPath, newPath).catch(() => {
          showToast('图文件已移动，图页仍保存在旧路径下', 'warning');
        }),
      ]);
      if (readingRouteMemory.move(oldPath, newPath)) moveReadingRouteSessions(oldPath, newPath);
      else showToast('图已改名，原阅读路线仍保存在旧文件名下', 'warning', 4500);
      syncSpaceNavigation();
      persistTabs();
      sidebar.syncActiveFile(activeTab);
      return true;
    } finally {
      finishRuntimeOperation();
    }
  };

  const openVaultResourceInObsidian = async (path: string, heading?: string) => {
    const ea = (window as any).electronAPI;
    if (!ea?.openInObsidian || !fileSystemMountPath) return;
    const result = await ea.openInObsidian(fileSystemMountPath, path, heading);
    if (result?.error) showToast(`无法打开原文：${result.error}`, 'error', 5000);
  };

  const deleteSpaceFile = async (path: string, expectedContents?: string) => {
    if (blockForTextDraft('删除文件')) return false;
    if (workspaceMutations.switching || mountWritesPaused) {
      showToast('资料库正在切换，请稍后重试', 'warning');
      return false;
    }
    return workspaceMutations.run(async lease => {
      const destination = lease.adapter;
      const metadataScope = lease.scope;
      const runtime = runtimeRegistry.get(path);
      if (runtime?.fileOperationActive) return false;
      if (runtime) {
        runtime.fileOperationActive = true;
        await runtime.invalidateSaves();
      }
      const remove = async (): Promise<Result<boolean>> => {
        if (expectedContents !== undefined) {
          const current = await destination.readFile(path);
          if (!current.ok) return current;
          if (current.value !== expectedContents) return { ok: false, error: '文件已变化，请重新确认' };
        }
        if (!lease.isCurrent()) return { ok: false, error: '存储位置已切换' };
        return destination.deleteFile(path, expectedContents === undefined ? undefined : { recursive: false });
      };
      const result = await remove().catch(error => ({ ok: false as const, error: error instanceof Error ? error.message : String(error) }));
      if (!lease.isCurrent() || !result.ok || result.value !== true) {
        if (runtime) {
          runtime.fileOperationActive = false;
          if (runtime.dirty && lease.isCurrent()) scheduleSaveForRuntime(runtime);
        }
        showToast(`删除失败：${!lease.isCurrent() ? '存储位置已切换' : result.ok ? '存储设备拒绝了操作' : result.error}`, 'error', 6000);
        return false;
      }
      await removeOpenFile(path);
      if (!lease.isCurrent()) return false;
      runtimeRegistry.delete(path);
      graphRecovery(path).delete();
      readingRouteMemory.remove(path);
      moveReadingRouteSessions(path, null);
      await Promise.all([
        graphDraftStore.remove(metadataScope, path).catch(() => {
          showToast('图已删除，无法清除这张图的本机底稿', 'warning');
        }),
        graphPrintStore.remove(metadataScope, path).catch(() => {
          showToast('图已删除，无法清除这张图的本地图页', 'warning');
        }),
      ]);
      syncSpaceNavigation();
      persistTabs();
      await refreshFileTree();
      return true;
    });
  };

  const renameSpaceFile = async (oldPath: string, name: string) => {
    if (blockForTextDraft('重命名文件')) return false;
    const stem = name.trim().replace(/\.json$/i, '').trim();
    if (!stem || /^\.|[<>:"/\\|?*\u0000-\u001f\u007f]|\.$/u.test(stem)) {
      showToast('请输入有效的文件名', 'warning');
      return false;
    }
    const normalizedName = stem + '.json';
    const newPath = replacePathName(oldPath, normalizedName);
    if (oldPath === newPath) return false;
    const destination = adapter;
    const renamed = await migrateOpenFile(oldPath, newPath, async () => {
      if (isNewGraphPathReserved(newPath)) return { ok: false, error: '目标名称已存在' };
      const existing = await destination.readFile(newPath);
      if (!existing.ok) return existing;
      if (existing.value !== null) return { ok: false, error: '目标名称已存在' };
      if (destination !== adapter || mountWritesPaused) return { ok: false, error: '存储位置已切换' };
      return destination.renameFile(oldPath, normalizedName);
    });
    if (renamed) await refreshFileTree();
    return renamed;
  };

  const copySpaceFile = async (path: string) =>
    workspaceMutations.run(async lease => {
      const destination = lease.adapter;
      const content = runtimeRegistry.get(path)?.graph ?? await readGraphData(path);
      if (!content) throw new Error('无法读取源空间');
      if (!lease.isCurrent()) throw new Error('存储位置已切换');
      const result = await destination.suggestCopyName(path);
      if (!result.ok) throw new Error(result.error);
      await writeNewGraphInLease(lease, destination, result.value, content);
      if (lease.isCurrent()) await refreshFileTree();
      return result.value;
    });

  const moveSpaceFile = async (src: string, dstDir: string) => {
    if (blockForTextDraft('移动文件')) return;
    const dstPath = joinPath(dstDir, src.split('/').pop()!);
    if (src === dstPath) return;
    const destination = adapter;
    const moved = await migrateOpenFile(src, dstPath, async () => {
      if (destination !== adapter || mountWritesPaused) return { ok: false, error: '存储位置已切换' };
      if (isNewGraphPathReserved(dstPath)) return { ok: false, error: '目标名称已存在或有恢复副本' };
      const existing = await destination.readFile(dstPath);
      if (!existing.ok) return existing;
      if (existing.value !== null || isNewGraphPathReserved(dstPath)) return { ok: false, error: '目标名称已存在' };
      if (destination !== adapter || mountWritesPaused) return { ok: false, error: '存储位置已切换' };
      return destination.moveFile(src, dstDir);
    });
    if (moved) await refreshFileTree();
  };

  const sidebar = createSidebar(appShell, {
    onSelectFile: async (path) => {
      if (blockForTextDraft('切换文件')) return;
      await openTab(path);
    },
    onNewFile: async (path) => {
      if (blockForTextDraft('新建并切换文件')) return;
      const presetSettings = Object.keys(presetDefaults).length > 0 ? { ...DEFAULT_SETTINGS, ...presetDefaults } : { ...DEFAULT_SETTINGS };
      const empty: GraphData = { nodes: [], edges: [], groups: [], settings: presetSettings };
      try {
        await workspaceMutations.run(async lease => {
          await writeNewGraphInLease(lease, lease.adapter, path, empty);
          if (!lease.isCurrent()) return;
          await refreshFileTree();
          if (lease.isCurrent()) await openTab(path);
        });
      } catch (error) {
        reportWorkbenchActionError(error);
      }
    },
    onDeleteFile: path => { void deleteSpaceFile(path).catch(reportWorkbenchActionError); },
    onRenameFile: (path, name) => { void renameSpaceFile(path, name).catch(reportWorkbenchActionError); },
    onCopyFile: path => { void copySpaceFile(path).catch(reportWorkbenchActionError); },
    onNewFolder: async (_path) => {
      await adapter.createDirectory(_path);
      await refreshFileTree();
    },
    onMoveFile: moveSpaceFile,
    onSelectVaultFolder: async (path) => {
      if (blockForTextDraft('切换空间')) return;
      await openTab(vaultSpaceTabId(path));
    },
    onSelectVaultResource: async (path) => {
      if (blockForTextDraft('切换文件')) return;
      await openTab(vaultTabId(path));
    },
    onEditVaultMarkdown: desktopApi?.writeFile ? path => {
      if (blockForTextDraft('编辑原文')) return;
      const resource = vaultResourceForPath(path);
      if (resource?.kind !== 'markdown') return;
      void openMarkdownSourceEditor(focusedPaneState(), { label: resource.title || resource.name, sourceRef: { path: resource.path, kind: 'markdown' } })
        .catch(error => showToast(`打开原文失败：${error instanceof Error ? error.message : String(error)}`, 'error'));
    } : undefined,
    onReferenceVaultFolder: path => { void referenceVaultPathIntoFocusedGraph(path, 'folder'); },
    onReferenceVaultResource: path => {
      const kind = vaultResourceForPath(path)?.kind;
      if (kind) void referenceVaultPathIntoFocusedGraph(path, kind);
      else showToast('找不到这个 Vault 资源', 'warning', 3000);
    },
    onOpenVaultResourceInObsidian: (window as any).electronAPI?.openInObsidian
      ? path => { void openVaultResourceInObsidian(path); } : undefined,
    onApplyPreset: () => { settingsPanel.show(); },
    onResetPresets: () => { settingsPanel.show(); },
    onOpenFolder: () => {},
  }, editorNavigation);

  // 侧边栏玻璃效果
  // createSidebar() 已经设置好折叠状态和对应宽度；这里只补充外壳，避免覆盖
  // is-collapsed 后造成“看起来展开、按钮却提示展开”的状态错位。
  sidebar.sidebar.classList.add('fg-glass');
  Object.assign(sidebar.sidebar.style, {
    position: 'absolute',
    left: 'var(--fg-shell-inset-inline, 12px)',
    top: 'calc(var(--fg-editor-shell-bottom, 50px) + 7px)',
    height: 'auto',
    zIndex: String(Z_FLOATING_UI + 1),
    overflow: 'hidden',
  });

  // 文件树扁平路径缓存（Shift+上下导航用）
  let _flatTreePaths: string[] = [];
  let fileTreeRevision = 0;
  let fileTreeAdapter: FileAdapter | null = null;

  const buildFileTree = (paths: readonly string[]): FileEntry[] => {
    const entries: FileEntry[] = [];
    const directories = new Map<string, FileEntry[]>([['', entries]]);
    for (const path of paths) {
      const parts = path.split('/');
      const fileName = parts.pop()!;
      let prefix = '';
      let parent = entries;
      for (const part of parts) {
        prefix = joinPath(prefix, part);
        let children = directories.get(prefix);
        if (!children) {
          children = [];
          directories.set(prefix, children);
          parent.push({ name: part, kind: 'directory', children });
        }
        parent = children;
      }
      parent.push({ name: fileName, kind: 'file', children: [] });
    }
    for (const group of directories.values()) group.sort((a, b) =>
      a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'directory' ? -1 : 1);
    return entries;
  };

  const refreshVaultIndex = async (): Promise<VaultIndex | null> => {
    const ea = (window as any).electronAPI;
    if (mountedSAFVault) {
      const mounted = mountedSAFVault;
      try {
        const scanned = await scanSAFVault(mounted);
        if (mountedSAFVault !== mounted) return vaultIndex;
        vaultIndex = scanned;
      } catch (error) {
        showToast(`无法扫描 Obsidian 资料库：${error instanceof Error ? error.message : error}`, 'error', 6000);
        return vaultIndex;
      }
      sidebar.updateVaultIndex(vaultIndex);
      refreshOpenResourceReferences();
      syncVaultSpaceBreadcrumb();
      updateOpenWorkbench(true);
      return vaultIndex;
    }
    if (!ea?.scanVault || !fileSystemMountPath || fileSystemMountPath === 'graphs') {
      vaultIndex = null;
      graphStorageMountPath = null;
      sidebar.updateVaultIndex(null);
      syncVaultSpaceBreadcrumb();
      return null;
    }
    const mounted = fileSystemMountPath, scope = mountedStorageScope;
    const folder = configuredGraphFolderRelative;
    const scanned = await ea.scanVault(mounted, folder || undefined);
    if (fileSystemMountPath !== mounted || mountedStorageScope !== scope || configuredGraphFolderRelative !== folder) return vaultIndex;
    if (!scanned || scanned.error || (folder && !scanned.isObsidianVault)) {
      desktopWorkspaceIssue = '资料库暂不可用';
      vaultIndex = null;
      graphStorageMountPath = folder ? joinVaultPath(mounted, folder) : mounted;
      sidebar.updateVaultIndex(null);
      syncVaultSpaceBreadcrumb();
      return null;
    }
    vaultIndex = scanned as VaultIndex;
    configuredGraphFolderRelative = vaultIndex.graphRootRelative || null;
    graphStorageMountPath = vaultIndex.graphRootPath || fileSystemMountPath;
    desktopWorkspaceIssue = null;
    const graphMount = graphStorageMountPath;
    if (vaultIndex.isObsidianVault && graphMount && !(await ea.exists(graphMount))) {
      if (fileSystemMountPath !== mounted || mountedStorageScope !== scope || graphStorageMountPath !== graphMount) return vaultIndex;
      if (folder) desktopWorkspaceIssue = '图文件夹暂不可用';
      else {
        const created = await ea.mkdir(graphMount);
        if (created?.error) desktopWorkspaceIssue = '图文件夹暂不可用';
      }
    }
    if (fileSystemMountPath !== mounted || mountedStorageScope !== scope) return vaultIndex;
    sidebar.updateVaultIndex(vaultIndex);
    refreshOpenResourceReferences();
    syncVaultSpaceBreadcrumb();
    updateOpenWorkbench(true);
    return vaultIndex;
  };

  const refreshFileTree = async (invalidateCovers = false) => {
    reinitAdapter();
    const destination = adapter;
    const revision = ++fileTreeRevision;
    const result = await destination.listFiles();
    if (destination !== adapter || revision !== fileTreeRevision) return;
    if (!result.ok && destination === fileTreeAdapter) return;
    fileTreeAdapter = destination;
    _flatTreePaths = result.ok ? userFacingGraphPaths(result.value) : [];
    if (workbenchSearch && workbenchSearch.adapter !== destination) {
      workbenchSearch.index.setFiles([]);
      workbenchSearch = undefined;
    }
    workbenchSearch?.index.setFiles(_flatTreePaths.filter(isWorkbenchSpace));
    sidebar.updateFileTree(buildFileTree(_flatTreePaths), activeTab);
    updateOpenWorkbench(invalidateCovers);
  };
  window.addEventListener('storage', event => {
    if ((adapterScope !== 'storage' && adapterScope !== 'harmony') || event.storageArea !== localStorage
      || (event.key !== null && !event.key.startsWith(GRAPH_STORAGE_PREFIX))) return;
    if (event.key === null) workbenchSearch?.index.invalidateAll();
    else workbenchSearch?.index.invalidate(event.key.slice(GRAPH_STORAGE_PREFIX.length));
    void refreshFileTree();
  });

  // 共享的文件导入逻辑（FAB 按钮 + 设置面板"打开目录"共用）
  const triggerFileImport = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.multiple = true;
    input.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;';
    input.addEventListener('change', async () => {
      const files = input.files;
      input.remove();
      if (!files || files.length === 0) return;
      if (Array.from(files).some(file => file.name.toLowerCase().endsWith(SPACE_BACKUP_EXTENSION))) {
        showToast('请选择「工具 → 从备份恢复」打开空间备份', 'info', 5000);
        return;
      }
      try {
        try { await importFilesMobile(files); } catch { await importFilesHarmony(files); }
        fileSystemMountPath = 'graphs';
        await refreshFileTree();
        showToast(`已导入 ${files.length} 个文件`, 'success');
      } catch (e) {
        console.error('import error:', e);
        showToast('导入失败', 'error');
      }
    });
    document.body.appendChild(input);
    input.click();
  };

  // 恢复持久化的展开媒体
  function restoreExpandedMedia(paneGraph: any, px: any, sm: any) {
    const expanded = paneGraph.settings?.expandedMedia as string[] | undefined;
    const pane = focusedPaneState();
    if (!expanded?.length || !px || !sm || panePixi(pane) !== px) return;
    const editor = document.activeElement as HTMLElement | null;
    if (editor?.matches('input, textarea, select') || editor?.isContentEditable) return;
    for (const nodeId of expanded) {
      if (isExpanded(nodeId, px)) continue;
      const n = paneGraph.nodes.find((n2: any) => n2.id === nodeId);
      if (!n) continue;
      const type = n.mediaType || (n.note?.trim() ? 'md' : null);
      if (!type) continue;
      const sn = sm.getSim()?.nodes()?.find((sn2: any) => sn2.id === nodeId);
      if (!sn) continue;
      let displayUrl = n.mediaType ? (n.mediaUrl || '') : (n.note || '');
      if (displayUrl && /^[A-Z]:[\\/]/.test(displayUrl)) {
        displayUrl = toFileUrl(displayUrl);
      }
      showMedia(mediaOverlayContainer, { id: nodeId, owner: px, pane: pane.canvasContainer },
        n.label || nodeId, type, displayUrl, mediaAccentForNode(n, getTheme(paneGraph.settings?.graphTheme || DEFAULT_GRAPH_THEME)), () => {
        const sp = px.viewport.toScreen(sn.x, sn.y);
        const rect = px.app.canvas.getBoundingClientRect();
        return { x: rect.left + sp.x, y: rect.top + sp.y };
      }, () => { px.viewport.pause = true; }, () => { px.viewport.pause = false; }, false, () => draw(), 'reader', undefined, mediaTextEditorForPane(pane, n, n.mediaType ? 'mediaUrl' : 'note'));
    }
  }

  // ===== 外部修改动画热更新（MCP Server / 其他工具修改图文件时触发） =====
  /**
   * handleExternalGraphChange — 响应外部修改
   * 计算新旧差异，以动画方式应用变更（新节点从中心扩散、删除节点渐变消失、移动节点平滑过渡）
   */
  const _extChangeLast = new Map<string, number>(); // graph → timestamp，防重复触发
  const EXT_CHANGE_DEBOUNCE = 500; // ms，与 fs.watch 防抖一致
  const VAULT_CHANGE_WINDOW_MS = 120;
  type VaultMarkdownCommit = Pick<MarkdownSourceTarget, 'path' | 'projection'> & { content: string };
  let reloadVaultResourceViews: (tabId: string, commit?: VaultMarkdownCommit) => Promise<void> = async () => {};

  async function reloadOpenVaultProjections(paths: ReadonlySet<string>, unavailableTabs?: ReadonlySet<string>, commit?: VaultMarkdownCommit) {
    const scope = mountedStorageScope, mount = fileSystemMountPath;
    for (const runtime of runtimeRegistry.values()) {
      if (mountedStorageScope !== scope || fileSystemMountPath !== mount) return;
      const tabId = runtime.fileName;
      if (!isVaultLocationTabId(tabId) || unavailableTabs?.has(tabId)) continue;
      // Markdown links depend on other notes and attachments. An attachment's own view only depends on its file.
      const path = vaultPathFromTabId(tabId);
      if (path && !/\.md$/i.test(path) && !paths.has(path)) continue;
      await reloadVaultResourceViews(tabId, commit);
    }
  }

  function followMovedVaultProjections(index: VaultIndex | null) {
    const unavailableTabs = new Set<string>();
    if (!index?.isObsidianVault) return unavailableTabs;
    let relocated = false;
    for (const runtime of runtimeRegistry.values()) {
      const oldTab = runtime.fileName;
      const oldPath = vaultPathFromTabId(oldTab);
      const identity = vaultProjectionFiles.get(runtime.graph.nodes[0]);
      if (!oldPath || !identity || identity.root !== index.rootPath || identity.scope !== mountedStorageScope) continue;
      const matches = index.notes.filter(note => note.fileId === identity.fileId);
      if (!matches.length || matches.some(note => normalizeVaultPath(note.path) === oldPath)) continue;
      const newPath = matches.length === 1 ? normalizeVaultPath(matches[0].path) : null;
      const newTab = newPath && vaultTabId(newPath);
      if (!newPath || !newTab || runtimeRegistry.get(newTab)) {
        unavailableTabs.add(oldTab);
        continue;
      }
      runtimeRegistry.rename(oldTab, newTab);
      renameOpenFile(oldTab, newTab);
      moveSavedSpaceViews(oldTab, newTab);
      relocated = true;
      for (const journey of Array.from(referenceJourneys.values()).flat()) {
        if (journey.originTab === oldTab) journey.originTab = newTab;
        if (journey.targetTab === oldTab) journey.targetTab = newTab;
      }
      if (overviewReady && !workbenchHome.element.open && paneRuntime(focusedPaneState()) === runtime
        && workbenchVaultPath === oldPath.slice(0, Math.max(0, oldPath.lastIndexOf('/')))) {
        navigateWorkbenchVault(newPath.slice(0, Math.max(0, newPath.lastIndexOf('/'))));
      }
    }
    if (relocated) {
      persistTabs();
      sidebar.syncActiveFile(paneLoadedTab(focusedPaneState()));
      syncSpaceNavigation();
    }
    return unavailableTabs;
  }

  type VaultChangeBatch = { mount: string; scope: string | null; paths: Set<string> };
  let externalVaultBatch: VaultChangeBatch | null = null;

  function queueExternalVaultChange(relativePath: string) {
    const path = normalizeVaultPath(relativePath);
    const mount = fileSystemMountPath, scope = mountedStorageScope;
    if (!path || !mount || !vaultIndex?.isObsidianVault || path.split('/').some(part => part.startsWith('.'))) return;
    if (externalVaultBatch?.mount === mount && externalVaultBatch.scope === scope) {
      externalVaultBatch.paths.add(path);
      return;
    }
    const batch = { mount, scope, paths: new Set([path]) };
    externalVaultBatch = batch;
    void flushExternalVaultChanges(batch);
  }

  async function flushExternalVaultChanges(batch: VaultChangeBatch) {
    const ownsMount = () => externalVaultBatch === batch && fileSystemMountPath === batch.mount
      && mountedStorageScope === batch.scope;
    try {
      while (ownsMount() && batch.paths.size) {
        await new Promise<void>(resolve => setTimeout(resolve, VAULT_CHANGE_WINDOW_MS));
        if (!ownsMount()) return;
        const paths = new Set(batch.paths);
        batch.paths.clear();
        try {
          await handleExternalVaultChange(paths);
        } catch (error) {
          console.warn('无法同步资料库更新', error);
        }
      }
    } finally {
      if (externalVaultBatch === batch) externalVaultBatch = null;
    }
  }

  async function handleExternalVaultChange(paths: ReadonlySet<string>) {
    const editor = markdownSourceEditor;
    const location = editor?.activeTarget();
    const identity = location && markdownSourceFiles.get(location);
    const scope = mountedStorageScope, mount = fileSystemMountPath;
    const sameMount = () => mountedStorageScope === scope && fileSystemMountPath === mount;
    const index = await refreshVaultIndex();
    if (!sameMount()) return;
    let movedEditorPath: string | undefined;
    if (editor && location && identity && editor === markdownSourceEditor
      && identity.scope === scope && index?.rootPath === identity.root) {
      const sameFile = index.notes.filter(note => note.fileId === identity.fileId);
      const moved = sameFile.length === 1 ? sameFile[0] : undefined;
      if (moved && normalizeVaultPath(moved.path) !== normalizeVaultPath(location.path)
        && editor.relocateTarget(location, { path: moved.path, absolutePath: joinVaultPath(index.rootPath, moved.path) })) {
        movedEditorPath = normalizeVaultPath(moved.path);
        const relocated = editor.activeTarget();
        if (relocated) markdownSourceFiles.set(relocated, identity);
      }
    }
    const editorPath = movedEditorPath ?? editor?.activeTarget()?.path;
    if (editor && editor === markdownSourceEditor && editorPath && (movedEditorPath || paths.has(editorPath))) {
      await editor.handleExternalChange(editorPath);
      const currentLocation = editor.activeTarget();
      if (sameMount() && currentLocation?.path === editorPath && !editor.hasDraft() && editor === markdownSourceEditor) {
        const currentIdentity = markdownSourceIdentity(currentLocation);
        if (currentIdentity) markdownSourceFiles.set(currentLocation, currentIdentity);
      }
    }
    if (!sameMount()) return;
    await Promise.all([...paths].map(refreshComparedEvidence));
    if (!sameMount()) return;
    await reloadOpenVaultProjections(paths, followMovedVaultProjections(vaultIndex));
  }

  async function handleExternalGraphChange(graphName: string, fromVite = false) {
    graphName = normalizeVaultPath(graphName);
    const graphPrefix = normalizeVaultPath(vaultIndex?.graphRootRelative || '');
    if (graphPrefix && graphName.startsWith(`${graphPrefix}/`)) graphName = graphName.slice(graphPrefix.length + 1);
    const changeAdapter = adapter, changeScope = mountedStorageScope;
    const desktopChange = Boolean(changeScope?.startsWith('electron:') && changeAdapter.writeFileIfUnchanged);
    const recentWrite = internalGraphWriteGuard.shouldIgnore(graphName);
    const clean = (value: string) => value.replace(/\.json$/, '');
    const targetRuntime = runtimeRegistry.values().find(runtime => clean(runtime.fileName) === clean(graphName)) ?? null;
    if (recentWrite && (!desktopChange || targetRuntime?.expectedWriteDiskVersion(changeScope) === undefined)) return;
    if (workbenchSearch?.adapter === adapter) {
      workbenchSearch.index.invalidate(graphName);
      workbenchSearch.index.invalidate(`${graphName}.json`);
    }
    if (blockExternalForTextDraft(graphName)) return;
    // 防抖：500ms 内同一图不重复处理（与 electron main.cjs 的 fs.watch 防抖一致）
    const now = Date.now();
    const last = _extChangeLast.get(graphName) || 0;
    if (now - last < 500) return;
    _extChangeLast.set(graphName, now);
    setTimeout(() => {
      if (_extChangeLast.get(graphName) === now) _extChangeLast.delete(graphName);
    }, EXT_CHANGE_DEBOUNCE);

    void refreshFileTree(true);

    if (!targetRuntime) {
      await refreshOpenSpaceReferences(graphName);
      return;
    }

    if (targetRuntime.fileOperationActive) return;
    const file = targetRuntime.fileName;
    const isCurrentDesktopGraph = () => adapter === changeAdapter && mountedStorageScope === changeScope
      && targetRuntime.fileName === file && runtimeRegistry.get(file) === targetRuntime && !targetRuntime.fileOperationActive;
    let expectedDisk = desktopChange ? targetRuntime.expectedWriteDiskVersion(changeScope) : undefined;
    const pendingDesktopSave = expectedDisk !== undefined && targetRuntime.savePending;
    if (pendingDesktopSave) {
      await targetRuntime.waitForSaves();
      if (!isCurrentDesktopGraph()) return;
      expectedDisk = targetRuntime.expectedWriteDiskVersion(changeScope);
    }
    const hadLocalChanges = targetRuntime.dirty || targetRuntime.savePending || targetRuntime.externalConflict
      || graphRecovery(file).hasUnsynced();
    let desktopConflictContents: string | undefined;
    if (expectedDisk !== undefined && (recentWrite || hadLocalChanges || pendingDesktopSave)) {
      const generation = targetRuntime.saveGeneration, revision = targetRuntime.changeRevision;
      const observed = await changeAdapter.readFile(file);
      if (!isCurrentDesktopGraph() || targetRuntime.saveGeneration !== generation || targetRuntime.changeRevision !== revision
        || targetRuntime.expectedWriteDiskVersion(changeScope) !== expectedDisk) return;
      if (!observed.ok || observed.value === null || observed.value === expectedDisk) return;
      desktopConflictContents = observed.value;
    }
    targetRuntime.markExternalConflict();
    const oldSaves = targetRuntime.invalidateSaves();
    const reloadGeneration = targetRuntime.saveGeneration;
    const precedingEntrance = primaryRuntime === targetRuntime && activeMode === 'force'
      ? currentForceReloadEntrance(simManager.getSim()) : undefined;
    const revision = targetRuntime.changeRevision;
    await oldSaves;
    const canApplyExternalVersion = () => targetRuntime.saveGeneration === reloadGeneration
      && targetRuntime.changeRevision === revision
      && !targetRuntime.textEditActive && !targetRuntime.fileOperationActive
      && (!desktopChange || isCurrentDesktopGraph());
    if (!canApplyExternalVersion()) return;
    if (hadLocalChanges) {
      const useDisk = await confirmAction(
        `“${targetRuntime.fileName.replace(/\.json$/, '')}”在本地和磁盘上都已修改。`,
        { confirm: '使用磁盘版本', cancel: '保留本地版本' },
      );
      if (!useDisk) {
        if (desktopConflictContents !== undefined && canApplyExternalVersion()) targetRuntime.recoveryExpectedDisk = desktopConflictContents;
        showToast('已保留本地版本；自动保存已暂停，请手动保存后选择是否覆盖磁盘', 'warning', 6000);
        syncSpaceNavigation();
        return;
      }
    }
    if (!canApplyExternalVersion()) return;
    let newData: GraphData | null = null;
    try {
      if (fromVite && !desktopChange) {
        const response = await fetch(`/api/graph/${encodeURIComponent(graphName)}`);
        if (response.ok) newData = repairGraphCreatedOrders(await response.json());
      } else {
        newData = await readGraphData(targetRuntime.fileName, true);
      }
      if (newData && isReadableGraphSnapshot(newData)) await hydrateGraphSpaceReferences(newData, graphName);
      else newData = null;
    } catch { newData = null; }
    if (!canApplyExternalVersion()) return;
    if (!newData) {
      showToast('无法读取外部版本，已保留本地内容', 'error', 5000);
      return;
    }
    targetRuntime.undoManager?.pushSnapshot?.(targetRuntime.graph);
    const paneModesBeforeReload = new Map(extraPanes.filter(owner => owner.runtime === targetRuntime)
      .map(owner => [owner, owner.activeMode]));
    // A new document version owns its positions and group layout state.
    if (primaryRuntime === targetRuntime) {
      savedFixedNodes = [];
      savedGroupModes = [];
    }
    for (const owner of paneModesBeforeReload.keys()) {
      owner.savedFixedNodes = [];
      owner.savedGroupModes = [];
    }
    const finishExternalUpdate = () => {
      rememberDesktopDiskRead(targetRuntime, newData);
      targetRuntime.markSaved();
      targetRuntime.clearExternalConflict();
      graphRecovery(targetRuntime.fileName).clearUnsynced();
      clearRuntimeDirty(targetRuntime);
      runtimeRegistry.prune(targetRuntime);
      syncSpaceNavigation();
      refreshWorkbenchGraphCover(targetRuntime.fileName);
    };

    // ---- 主窗格：动画热更新 ----
    if (primaryRuntime === targetRuntime) {
      const primaryModeBeforeReload = activeMode;
      targetRuntime.cancelPendingSave();
      saveTimeout = null;

      // 1) 保存旧状态快照
      const oldNodes = new Map<string, { x: number; y: number }>(
        graph.nodes.map(n => [n.id, { x: n.x, y: n.y }])
      );

      // 3) 计算差异
      const newIds = new Set((newData.nodes || []).map(n => n.id));
      const oldIds = new Set(graph.nodes.map(n => n.id));
      const addedNodeIds = new Set((newData.nodes || []).filter(n => !oldIds.has(n.id)).map(n => n.id));
      const removedNodeIds = graph.nodes.filter(n => !newIds.has(n.id)).map(n => n.id);
      const changedNodes = (newData.nodes || []).filter(n => {
        const old = oldNodes.get(n.id);
        return old && (old.x !== n.x || old.y !== n.y);
      });
      // 4) 计算差异（仅用于动画决策，不对节点做 dying 标记）（仅用于动画决策，不对节点做 dying 标记）

      // 5) undo 快照已按目标 runtime 推送，避免依赖当前焦点窗格。

      // 6) 更新 graph 数据（in-place 替换，保证多窗格共享同一 graph 引用时同步更新）
      const newNodesClean = (newData.nodes || []).map((n: any) => {
        const { _pieColors, ...rest } = n;
        return rest;
      });
      const newEdgesClean = (newData.edges || []).map((e: any) => {
        const { _createdAt, _dyingAt, _conflict, ...c } = e;
        return { ...c, source: typeof c.source === 'object' ? c.source.id : c.source, target: typeof c.target === 'object' ? c.target.id : c.target };
      });
      const newGroupsClean = newData.groups || [];
      graph.nodes.length = 0; Array.prototype.push.apply(graph.nodes, newNodesClean);
      graph.edges.length = 0; Array.prototype.push.apply(graph.edges, newEdgesClean);
      graph.groups.length = 0; Array.prototype.push.apply(graph.groups, newGroupsClean);
      normalizeStructureRelations(graph);
      const addedNodes = graph.nodes.filter(node => addedNodeIds.has(node.id));
      refreshStructureViews(primaryRuntime);

      // 7) 应用 settings
      if (newData.settings) {
        const s = newData.settings;
        primaryRuntime.graph.settings = s;
        linkDist = s.linkDist ?? linkDist; labelSize = s.labelSize ?? labelSize;
        charge = s.charge ?? charge; linkStr = s.linkStr ?? linkStr;
        collideR = s.collideR ?? collideR; centerS = s.centerS ?? centerS;
        groupBound = s.groupBound ?? groupBound;
        heatingTime = s.heatingTime ?? heatingTime; alphaTarget = s.alphaTarget ?? alphaTarget;
        editPanelOpacity = s.editPanelOpacity ?? editPanelOpacity;
        useRAFL = s.useRAFL ?? useRAFL;
        nodeExpand = s.nodeExpand ?? nodeExpand; lineExpand = s.lineExpand ?? lineExpand;
        showGLabels = s.showGLabels ?? showGLabels; glMin = s.glMin ?? glMin; glMax = s.glMax ?? glMax;
        gridVis = s.gridVis ?? gridVis; axisVis = s.axisVis ?? axisVis; axisTicks = s.axisTicks ?? axisTicks;
        gridSp = s.gridSp ?? gridSp; gridWidth = s.gridWidth ?? gridWidth;
        gridMode = (s.gridMode as 'line' | 'dot') || gridMode;
        ar = s.ar ?? ar; graphTheme = s.graphTheme || graphTheme;
        // A content refresh must not steal the live pane's layout choice. The
        // disk setting is used when opening a graph, not while that graph is in use.
        layoutMode = primaryModeBeforeReload ?? ((s as any).layoutMode || layoutMode);
        gridSnapEnabled = s.gridSnap ?? gridSnapEnabled;
        partialGridSnap = s.partialGridSnap ?? partialGridSnap;
        nodeColorStyle = (s as any).nodeColorStyle || nodeColorStyle;
        fontFamily = (s as any).fontFamily || fontFamily;
        focusMode = s.focusMode ?? focusMode;
        centerMode = s.centerMode ?? centerMode;
        glowAppearance = s.glowAppearance ?? glowAppearance;
        categoryLayout = s.categoryLayout ?? categoryLayout;
        edgeColorGradient = s.edgeColorGradient ?? edgeColorGradient;
        edgeWidthByLevel = s.edgeWidthByLevel ?? edgeWidthByLevel;
        fixedHollow = (s as any).fixedHollow ?? fixedHollow;
        document.documentElement.style.setProperty('--fg-font-family', fontFamily);
        setNodeFontFamily(fontFamily);
        for (const owner of extraPanes) {
          if (owner.runtime !== primaryRuntime) continue;
          const retainedMode = paneModesBeforeReload.get(owner) ?? owner.activeMode;
          applyPaneSettings(owner, s);
          owner.activeMode = retainedMode;
        }
      }

      if (primaryModeBeforeReload) {
        activeMode = primaryModeBeforeReload;
        layoutMode = primaryModeBeforeReload;
        primaryRuntime.graph.settings = {
          ...DEFAULT_SETTINGS,
          ...(primaryRuntime.graph.settings || {}),
          layoutMode: primaryModeBeforeReload,
        };
      }

      // Automatic layout owns a static simulation whose node array may be the
      // graph array itself. Incrementally pushing into it would append every
      // externally-added node twice. Rebuild the cheap static source instead.
      if (activeMode === 'auto') {
        simManager.setStaticMode(true);
        simManager.initStatic();
        activateSemanticLayoutForPane(pane0 as unknown as PaneState, false);
        finishExternalUpdate();
        draw();
        await refreshOpenSpaceReferences(graphName);
        return;
      }

      // Presentation layouts are derived views, just like semantic auto. A
      // content refresh should recompute that view without turning it into a
      // force simulation or changing the selected mode.
      if (activeMode !== 'force') {
        if (activeMode === 'tree') {
          applyTreeLayoutV3();
        } else if (activeMode === 'radial') {
          const projection = getStructureProjection(graph);
          computeRadialLayout(projection.nodes, projection.edges);
          simManager.setStaticMode(true);
          simManager.initStatic();
          startStarLoop();
        } else if (coordinateLayoutModes.has(activeMode)) {
          pane0.layout.onGraphChanged();
        } else {
          simManager.setStaticMode(true);
          simManager.initStatic();
        }
        finishExternalUpdate();
        draw();
        await refreshOpenSpaceReferences(graphName);
        return;
      }

      // 8) 过渡位置留在模拟中，图数据保留外部版本的目标位置。
      const sim = simManager.getSim();
      const vp = pixi?.viewport;
      const vcx = vp?.center.x ?? gw / 2, vcy = vp?.center.y ?? gh / 2;
      const entrance = sim ? prepareForceReloadEntrance(sim, addedNodes, {
        nodes: graph.nodes,
        origin: { x: vcx, y: vcy },
        draggedId: simManager.getDragNode(),
        previous: precedingEntrance,
      }) : undefined;
      if (entrance?.simulationNodes.length) {
        sim.nodes([...sim.nodes(), ...entrance.simulationNodes]);
      }
      // 有新边时更新 link force
      const hasNewEdges = (newEdgesClean || []).length !== graph.edges.length;
      if (sim && hasNewEdges) {
        const validEdges = graph.edges.filter((e: any) => (e.lineStyle || 'solid') === 'solid' && !(e as any)._conflict);
        sim.force("link", d3.forceLink(validEdges).id((d: any) => d.id).distance(linkDist).strength(linkStr));
      }
      if (sim && addedNodes.length > 0) sim.alpha(0.05).restart();

      // 8b) 删除节点：标记 dying 渐变消失，250ms 后从 sim 移除
      if (removedNodeIds.length > 0 && sim) {
        const removedSet = new Set(removedNodeIds);
        for (const sn of sim.nodes()) {
          if (removedSet.has(sn.id)) (sn as any)._dying = performance.now();
        }
        setTimeout(() => {
          if (primaryRuntime !== targetRuntime) return;
          const sim2 = simManager.getSim();
          if (sim2) {
            const alive = sim2.nodes().filter((sn: any) => !(sn as any)._dying);
            sim2.nodes(alive);
            const validEdges = graph.edges.filter((e: any) => (e.lineStyle || 'solid') === 'solid' && !(e as any)._conflict);
            sim2.force("link", d3.forceLink(validEdges).id((d: any) => d.id).distance(linkDist).strength(linkStr));
          }
          draw();
        }, 250);
      }

      // 10) 新节点从视口中心移向外部版本的目标位置。
      if (entrance?.movingNodes.length) {
        const ownsSimulation = () => primaryRuntime === targetRuntime && simManager.getSim() === sim;
        startNodeAnimation({
          nodes: entrance.movingNodes,
          simNodes: [],
          getTarget: n => ownsSimulation() ? entrance.targetFor(n, simManager.getDragNode()) : null,
          duration: 800,
          easing: EASING.easeOut,
          onFrame: () => { if (entrance.isCurrent() && ownsSimulation()) draw(); },
          onComplete: () => {
            if (entrance.finish() && ownsSimulation()) draw();
          },
        });
      }

      // 外部版本已成为当前权威数据，不再保留本地 dirty 标记。
      finishExternalUpdate();

      // 11) 最终渲染
      draw();
      await refreshOpenSpaceReferences(graphName);
      return;
    }

    // ---- 非主窗格：原地更新共享 runtime，再刷新所有 owner 的 simulation ----
    {
      const saved = newData;
      targetRuntime.graph.nodes.length = 0;
      targetRuntime.graph.nodes.push(...(saved.nodes || []));
      targetRuntime.graph.edges.length = 0;
      targetRuntime.graph.edges.push(...(saved.edges || []).map((edge: any) => ({
        ...edge,
        source: typeof edge.source === 'object' ? edge.source.id : edge.source,
        target: typeof edge.target === 'object' ? edge.target.id : edge.target,
      })));
      targetRuntime.graph.groups.length = 0;
      targetRuntime.graph.groups.push(...(saved.groups || []));
      targetRuntime.graph.settings = saved.settings;
      normalizeStructureRelations(targetRuntime.graph);
      refreshStructureViews(targetRuntime);
      const initializedSims = new Set<any>();
      if (primaryRuntime === targetRuntime) {
        if (activeMode === 'auto') {
          simManager.setStaticMode(true);
          simManager.initStatic();
          activateSemanticLayoutForPane(pane0, false);
        } else if (activeMode === 'force') {
          simManager.setStaticMode(false);
          simManager.initSim();
        } else {
          simManager.setStaticMode(true);
          simManager.initStatic();
          pane0.layout.onGraphChanged();
        }
        initializedSims.add(simManager);
      }
      for (const owner of extraPanes) {
        if (owner.runtime !== targetRuntime) continue;
        const retainedMode = paneModesBeforeReload.get(owner) ?? owner.activeMode;
        if (saved.settings) applyPaneSettings(owner, saved.settings);
        owner.activeMode = retainedMode;
        const ownerSim = owner.simManager;
        if (retainedMode === 'auto') {
          if (!initializedSims.has(ownerSim)) {
            ownerSim?.setStaticMode(true);
            ownerSim?.initStatic();
            initializedSims.add(ownerSim);
          }
          activateSemanticLayoutForPane(owner, false);
        } else if (retainedMode === 'force') {
          if (!initializedSims.has(ownerSim)) {
            ownerSim?.setStaticMode(false);
            ownerSim?.initSim();
            initializedSims.add(ownerSim);
          }
        } else {
          if (!initializedSims.has(ownerSim)) {
            ownerSim?.setStaticMode(true);
            ownerSim?.initStatic();
            initializedSims.add(ownerSim);
          }
          owner.layout.onGraphChanged();
        }
      }
      finishExternalUpdate();
      draw();
      await refreshOpenSpaceReferences(graphName);
    }
  }

  function clearPaneLayout(pane: Pick<PaneState, 'layout' | 'pixi' | 'activeMode' | 'structureBoundaryShapes' | 'hoverStructureId' | 'membershipDragPreview' | 'membershipDragSession'>) {
    clearMembershipDragPreview(pane);
    pane.layout.clear();
    pane.activeMode = 'auto';
    clearPaneStructureBoundaries(pane);
    if (pane.pixi) {
      clearCards(pane.pixi.cardLayer);
      clearBlobLayer(pane.pixi);
    }
  }

  const coordinateLayoutModes = new Set(['cardgrid', 'category', 'fullcat']);
  const prepareRuntimeForSharing = (runtime: GraphRuntime) => {
    if (primaryRuntime === runtime && coordinateLayoutModes.has(activeMode)) clearPaneLayout(pane0);
    for (const owner of extraPanes) {
      if (owner.runtime === runtime && coordinateLayoutModes.has(owner.activeMode)) clearPaneLayout(owner);
    }
  };

  let exitStructureForPane: (pane: PaneState, fit?: boolean) => boolean = () => false;
  let refreshStructureViews: (runtime: GraphRuntime) => void = () => {};
  interface SemanticLayoutOptions {
    preserveZoomSelection?: boolean;
    fitAfter?: boolean;
    animationDuration?: number;
    drawOnSettle?: boolean;
    insertion?: NodeInsertionView;
  }
  let activateSemanticLayoutForPane: (pane: PaneState | any, animate?: boolean, options?: SemanticLayoutOptions) => void = () => {};
  let refreshSemanticLensForPane: (pane: PaneState | any) => void = () => {};
  let openLocalContextForPane: (pane: PaneState, nodeId: string) => void = () => {};
  let backLocalContextForPane: (pane: PaneState) => void = () => {};
  let closeLocalContextForPane: (pane: PaneState) => void = () => {};
  let jumpLocalContextForPane: (pane: PaneState, pathIndex: number) => void = () => {};
  let syncLocalContextNavigator: (pane: PaneState) => void = () => {};
  let expandCrossSpaceLocalContextForPane: (pane: PaneState, nodeId: string) => Promise<void> = async () => {};

  // ===== 图加载函数 =====
  let startupCanvasLayout: (() => void) | undefined;
  let startupGraphUnavailable: string | undefined;
  const finishStartupCanvasLayout = () => {
    const layout = startupCanvasLayout;
    startupCanvasLayout = undefined;
    layout?.();
    return Boolean(layout);
  };

  async function loadGraphData(fileName: string, drawAfterLoad = true, prepared?: GraphData, deferLayout = false) {
    exitStructureForPane(pane0 as unknown as PaneState);
    clearPaneStructureBoundaries(pane0 as unknown as PaneState);
    sharedState.hoverNodeId = null;
    sharedState.focusHoverNodeId = null;
    clearPaneLayout(pane0);
    startupCanvasLayout = undefined;
    pane0.spaceFocusNodeIds = null;
    pane0.localContext = null;
    pane0.localContextNavigator?.update(null, () => '');
    pane0.localContextProjection?.simManager?.getSim?.()?.stop?.();
    pane0.localContextProjection = null;
    const ownsLoad = beginPaneGraphLoad(pane0 as unknown as PaneState, fileName);
    loadingOverlay.style.display = 'flex';
    activeTab = fileName;
    const isCurrent = () => {
      if (!ownsLoad()) return false;
      if (activeTab === fileName) return true;
      loadingOverlay.style.display = 'none';
      return false;
    };
    updateGwGh();
    // 先停掉旧模拟（仅当不与其他窗格共享时，否则会影响另一窗格）
    if (simManager !== simManager1 && !extraSims.slice(1).some(es => es === simManager)) {
      simManager.getSim()?.stop();
    }
    // 清除旧节点精灵
    if (pixi) { clearBlobLayer(pixi); for (const c of pixi.nodeLayer.children.slice()) c.destroy({ children: true }); pixi.nodeLayer.removeChildren(); for (const c of pixi.edgeLayer.children.slice()) c.destroy({ children: true }); pixi.edgeLayer.removeChildren(); }
    nodeSprites.clear(); clearGridCache();

    // 检查是否已有其他窗格持有同文件 → 共享完整文档运行时
    const previousRuntime = primaryRuntime;
    const existing = findExistingForFile(fileName, previousRuntime);
    const sharing = !!existing;
    runtimeRegistry.release(previousRuntime, pane0);
    primaryRuntime = runtimeRegistry.acquire(fileName, pane0, () => existing ?? new GraphRuntime(fileName, { nodes: [], edges: [], groups: [] }, new UndoManager()));
    graph = primaryRuntime.graph;
    undoManager = primaryRuntime.undoManager;
    if (existing) {
      prepareRuntimeForSharing(existing);
      simManager = primaryRuntime.simManager;
    } else {
      simManager = createSimManager(graph, () => gw, () => gh,
        () => linkDist, () => linkStr, () => charge, () => centerS,
        () => collideR, () => groupBound,
        () => alphaTarget, () => heatingTime,
        () => getCollapsedHierarchyHiddenNodeIds(graph),
        () => draw()
      );
      primaryRuntime.simManager = simManager;
      const saved = prepared ?? await readGraphData(fileName);
      if (!isCurrent()) return;
      const recovered = markRecoveredRuntimeDirty(primaryRuntime, saved, dirtyTabs);
      if (isBuiltin(fileName)) {
        // 首次从硬编码加载；后续从 localStorage 读取用户的修改
        if (saved?.nodes && (recovered || saved.nodes.length > 0)) {
          graph.nodes = saved.nodes;
          graph.edges = (saved.edges || []).map((e: any) => { const { _createdAt, _dyingAt, ...c } = e; return { ...c, source: typeof c.source === 'object' ? c.source.id : c.source, target: typeof c.target === 'object' ? c.target.id : c.target }; });
          graph.groups = saved.groups || [];
          graph.settings = saved.settings;
        } else {
          const builtin = repairGraphCreatedOrders(JSON.parse(JSON.stringify(BUILTIN_GRAPHS[fileName])));
          graph.nodes = builtin.nodes;
          graph.edges = builtin.edges;
          graph.groups = builtin.groups;
          graph.settings = { ...DEFAULT_SETTINGS, ...builtin.settings };
          await writeGraphData(fileName, graph);
        }
      } else if (saved && saved.nodes && saved.nodes.length > 0) {
        graph.nodes = saved.nodes;
        graph.edges = (saved.edges || []).map((e: any) => {
          const { _createdAt, _dyingAt, ...clean } = e;
          return { ...clean, source: typeof clean.source === 'object' ? clean.source.id : clean.source, target: typeof clean.target === 'object' ? clean.target.id : clean.target };
        });
        graph.groups = saved.groups || [];
        graph.settings = saved.settings;
      } else {
        graph.nodes = [];
        graph.edges = [];
        graph.groups = [];
        graph.settings = saved?.settings || { ...DEFAULT_SETTINGS };
      }
    }
    if (!isCurrent()) return;
    graph.settings = mergeGraphSettingsWithDefaults(DEFAULT_SETTINGS, graph.settings);
    await hydrateGraphResourceReferencePreviews(graph);
    if (!isCurrent()) return;
    await hydrateGraphSpaceReferences(graph, fileName);
    if (!isCurrent()) return;
    const hasViewport = restorePaneOpeningViewport(pane0 as unknown as PaneState, fileName);
    applyPrimaryPaneSettings(graph.settings);
    sharedState.setFocusModeFn(() => $.focusMode);
    applyPaneCanvasBg(pixiContainer, graphTheme);
    { const ac = getAccentColorsForTheme(graphTheme);
      _pane0AccentColor = ac.accent; _pane0AccentAltColor = ac.accentAlt; }
    if (focusedPaneIndex === PANE_LEFT) applyUIToFocusedPane(graphTheme);
    // 切图时：根据文件布局模式重置按钮状态（默认就归零，非默认由 applyLayoutMode 恢复）
    const savedMode = normalizeLayoutMode(layoutMode);
    if (savedMode === 'force') {
      treeMode = false; categoryMode = false; fullCatMode = false;
      activeMode = 'force'; layoutMode = 'force';
    } else {
      // 非默认布局：清空保存的固定状态，防止 restoreFixedState() 把初始布局的固定节点重新锁定
      savedFixedNodes = [];
    }
    // 无条件清除运行时标记：不管什么布局模式，initSim 前必须清理
    for (const n of graph.nodes) { delete (n as any)._pieColors; }
    for (const e of graph.edges) { delete (e as any)._conflict; delete (e as any)._dyingAt; }
    if (savedMode === 'force' && !sharing) {
      // 保留手动固定的节点，仅清除非固定节点的 fx/fy（可能残留自上轮动画的临时固定）
      for (const n of graph.nodes) {
        if (!n.fixed) { n.fx = null; n.fy = null; }
      }
      (graph as any)._categoryBoxes = null;
    }
    const finishLayout = () => {
      if (!isCurrent()) return;
      if (focusedPaneIndex === PANE_LEFT) clearEd();
      simManager.setStaticMode(savedMode === 'auto');
      if (savedMode === 'auto') {
        activateSemanticLayoutForPane(pane0, false, { drawOnSettle: false });
      } else {
        simManager.initSim();
        if (savedMode !== 'force') applyLayoutMode(savedMode, false, PANE_LEFT);
      }
      // 格点吸附恢复（新格式 gridSnap 或旧格式 layoutMode='gridsnap'）
      if (gridSnapEnabled) applyGridSnapLayout(pane0 as unknown as PaneState);
      if (!hasViewport && (savedMode === 'auto' || savedMode === 'force' && graph.settings?.forceLayoutPaused)) {
        syncVaultSpaceBreadcrumb();
        fitPaneNodes(pane0, getSim()?.nodes() ?? [], 0);
      }
      updateInfoRef.current();
      setTimeout(() => { if (isCurrent()) restoreExpandedMedia(graph, pixi, simManager); }, 100);
    };
    if (deferLayout) startupCanvasLayout = finishLayout;
    else finishLayout();
    startupGraphUnavailable = undefined;
    if (drawAfterLoad) draw();
    loadingOverlay.style.display = 'none';
  }

  // Pane 1 加载文件
  async function loadGraphDataPane1(fileName: string, drawAfterLoad = true, prepared?: GraphData) {
    const isCurrent = beginPaneGraphLoad(pane1, fileName);
    exitStructureForPane(pane1);
    clearPaneStructureBoundaries(pane1);
    sharedState.hoverNodeId = null;
    sharedState.focusHoverNodeId = null;
    clearPaneLayout(pane1);
    pane1.spaceFocusNodeIds = null;
    pane1.localContext = null;
    pane1.localContextNavigator?.update(null, () => '');
    pane1.localContextProjection?.simManager?.getSim?.()?.stop?.();
    pane1.localContextProjection = null;
    pane1.activeTab = fileName;
    if (!pane1.openTabs.includes(fileName)) pane1.openTabs.push(fileName);

    // 清除旧 sprites
    if (pixi1) { clearBlobLayer(pixi1); for (const c of pixi1.nodeLayer.children.slice()) c.destroy({ children: true }); pixi1.nodeLayer.removeChildren(); for (const c of pixi1.edgeLayer.children.slice()) c.destroy({ children: true }); pixi1.edgeLayer.removeChildren(); }
    pane1.nodeSprites.clear();

    // 重新打开右窗格时复用仍在使用的运行时，保留未保存的内容和定时保存。
    const existing = pane1.runtime.fileName === fileName ? pane1.runtime : findExistingForFile(fileName, pane1.runtime);
    if (existing) {
      prepareRuntimeForSharing(existing);
      if (existing !== pane1.runtime) {
        runtimeRegistry.release(pane1.runtime, pane1);
        pane1.runtime = runtimeRegistry.acquire(fileName, pane1, () => existing);
      }
      simManager1 = pane1.simManager; extraSims[0] = pane1.simManager;
      pane1.graph.settings = mergeGraphSettingsWithDefaults(DEFAULT_SETTINGS, pane1.graph.settings);
      applyPaneSettings(pane1, pane1.graph.settings);
    } else {
      runtimeRegistry.release(pane1.runtime, pane1);
      pane1.runtime = runtimeRegistry.acquire(fileName, pane1, () => new GraphRuntime(fileName, { nodes: [], edges: [], groups: [] }, new UndoManager()));
      simManager1 = createSimManager(pane1.graph, () => pane1.gw, () => pane1.gh,
        () => pane1.linkDist, () => pane1.linkStr, () => pane1.charge, () => pane1.centerS,
        () => pane1.collideR, () => pane1.groupBound,
        () => pane1.alphaTarget, () => pane1.heatingTime,
        () => getCollapsedHierarchyHiddenNodeIds(pane1.graph),
        () => pixiDrawPane1()
      );
      pane1.simManager = simManager1;
      extraSims[0] = simManager1;
      const saved = prepared ?? await readGraphData(fileName);
      if (!isCurrent() || pane1.activeTab !== fileName) return;
      const recovered = markRecoveredRuntimeDirty(pane1.runtime, saved, pane1.dirtyTabs);
      if (isBuiltin(fileName)) {
        if (saved?.nodes && (recovered || saved.nodes.length > 0)) {
          pane1.graph.nodes = saved.nodes;
          pane1.graph.edges = (saved.edges || []).map((e: any) => { const { _createdAt, _dyingAt, ...c } = e; return c; });
          pane1.graph.groups = saved.groups || [];
          pane1.graph.settings = saved.settings;
        } else {
          const builtin = repairGraphCreatedOrders(JSON.parse(JSON.stringify(BUILTIN_GRAPHS[fileName])));
          pane1.graph.nodes = builtin.nodes;
          pane1.graph.edges = builtin.edges;
          pane1.graph.groups = builtin.groups;
          pane1.graph.settings = { ...DEFAULT_SETTINGS, ...builtin.settings };
          await writeGraphData(fileName, pane1.graph);
        }
      } else if (saved && saved.nodes && saved.nodes.length > 0) {
        pane1.graph.nodes = saved.nodes;
        pane1.graph.edges = (saved.edges || []).map((e: any) => {
          const { _createdAt, _dyingAt, ...clean } = e;
          return clean;
        });
        pane1.graph.groups = saved.groups || [];
        pane1.graph.settings = saved.settings;
      } else {
        pane1.graph.nodes = [];
        pane1.graph.edges = [];
        pane1.graph.groups = [];
        pane1.graph.settings = saved?.settings;
      }
      if (!isCurrent() || pane1.activeTab !== fileName) return;
      if (pane1.graph.settings) applyPaneSettings(pane1, pane1.graph.settings);
    }
    pane1.graph.settings = mergeGraphSettingsWithDefaults(DEFAULT_SETTINGS, pane1.graph.settings);
    await hydrateGraphResourceReferencePreviews(pane1.graph);
    if (!isCurrent() || pane1.activeTab !== fileName) return;
    await hydrateGraphSpaceReferences(pane1.graph, fileName);
    if (!isCurrent() || pane1.activeTab !== fileName) return;
    const hasViewport = restorePaneOpeningViewport(pane1, fileName);
    applyPaneSettings(pane1, pane1.graph.settings);
    simManager1.setStaticMode(pane1.activeMode === 'auto');
    if (pane1.activeMode === 'auto') activateSemanticLayoutForPane(pane1, false, { drawOnSettle: false });
    else simManager1.initSim();
    loadingOverlay.style.display = 'none';
    // 右窗格画布背景独立设置（不受左窗格/UI 主题影响）
    applyPaneCanvasBg(pane1Container, pane1.graphTheme);
    { const ac = getAccentColorsForTheme(pane1.graphTheme);
      pane1.themeAccentColor = ac.accent; pane1.themeAccentAltColor = ac.accentAlt; }
    // 若右窗格为当前焦点，同步其主题到 UI CSS 变量
    if (focusedPaneIndex === PANE_RIGHT) {
      applyUIToFocusedPane(pane1.graphTheme);
    }
    if (!hasViewport && (pane1.activeMode === 'auto' || pane1.activeMode === 'force' && pane1.graph.settings?.forceLayoutPaused)) {
      syncVaultSpaceBreadcrumb();
      fitPaneNodes(pane1, simManager1.getSim()?.nodes() ?? [], 0);
    }
    if (drawAfterLoad) pixiDrawPane1();
    setTimeout(() => { if (isCurrent()) restoreExpandedMedia(pane1.graph, pixi1, simManager1); }, 100);
  }

  // 聚焦窗格状态访问辅助（兼容多分屏）
  const focusedExtraPane = () => focusedPaneIndex > PANE_LEFT ? extraPanes[focusedPaneIndex - 1] : null;
  const focusedTabs = () => {
    const ep = focusedExtraPane();
    return ep ? ep : { openTabs, get activeTab() { return activeTab; }, set activeTab(v: string) { activeTab = v; }, graph, dirtyTabs, saveTimeout };
  };

  /** 通用：加载图到指定窗格 */
  async function loadGraphForPane(pane: PaneState, fileName: string, drawAfterLoad = true, prepared?: GraphData) {
    exitStructureForPane(pane);
    clearPaneStructureBoundaries(pane);
    sharedState.hoverNodeId = null;
    sharedState.focusHoverNodeId = null;
    clearPaneLayout(pane);
    pane.spaceFocusNodeIds = null;
    pane.localContext = null;
    pane.localContextNavigator?.update(null, () => '');
    pane.localContextProjection?.simManager?.getSim?.()?.stop?.();
    pane.localContextProjection = null;
    const isCurrent = beginPaneGraphLoad(pane, fileName);
    const extraIndex = extraPanes.indexOf(pane);
    pane.activeTab = fileName;
    if (!pane.openTabs.includes(fileName)) pane.openTabs.push(fileName);
    // 清除旧 sprites
    if (pane.pixi) { clearBlobLayer(pane.pixi); for (const c of pane.pixi.nodeLayer.children.slice()) c.destroy({ children: true }); pane.pixi.nodeLayer.removeChildren(); for (const c of pane.pixi.edgeLayer.children.slice()) c.destroy({ children: true }); pane.pixi.edgeLayer.removeChildren(); }
    pane.nodeSprites.clear();

    // 检查是否已有其他窗格持有同文件 → 共享 graph 引用 + simManager
    const existing = findExistingForFile(fileName, pane.runtime);
    if (existing) {
      prepareRuntimeForSharing(existing);
      runtimeRegistry.release(pane.runtime, pane);
      pane.runtime = runtimeRegistry.acquire(fileName, pane, () => existing);
      if (extraIndex >= 0) extraSims[extraIndex] = pane.simManager;
      const ss = pane.graph.settings;
      if (ss) applyPaneSettings(pane, ss);
    } else {
      runtimeRegistry.release(pane.runtime, pane);
      pane.runtime = runtimeRegistry.acquire(fileName, pane, () => new GraphRuntime(fileName, { nodes: [], edges: [], groups: [] }, new UndoManager()));
      const newSM = createSimManager(pane.graph, () => pane.gw, () => pane.gh,
        () => pane.linkDist, () => pane.linkStr, () => pane.charge, () => pane.centerS,
        () => pane.collideR, () => pane.groupBound,
        () => pane.alphaTarget, () => pane.heatingTime,
        () => getCollapsedHierarchyHiddenNodeIds(pane.graph),
        () => draw()
      );
      pane.simManager = newSM;
      if (extraIndex >= 0) extraSims[extraIndex] = newSM;
      const saved = prepared ?? await readGraphData(fileName);
      if (!isCurrent() || pane.activeTab !== fileName) return;
      const recovered = markRecoveredRuntimeDirty(pane.runtime, saved, pane.dirtyTabs);
      if (isBuiltin(fileName)) {
        if (saved?.nodes && (recovered || saved.nodes.length > 0)) {
          pane.graph.nodes = saved.nodes;
          pane.graph.edges = (saved.edges || []).map((e: any) => { const { _createdAt, _dyingAt, ...c } = e; return c; });
          pane.graph.groups = saved.groups || [];
          pane.graph.settings = saved.settings;
        } else {
          const builtin = repairGraphCreatedOrders(JSON.parse(JSON.stringify(BUILTIN_GRAPHS[fileName])));
          pane.graph.nodes = builtin.nodes; pane.graph.edges = builtin.edges; pane.graph.groups = builtin.groups;
          pane.graph.settings = { ...DEFAULT_SETTINGS, ...builtin.settings };
          await writeGraphData(fileName, pane.graph);
        }
      } else if (saved && saved.nodes && saved.nodes.length > 0) {
        pane.graph.nodes = saved.nodes;
        pane.graph.edges = (saved.edges || []).map((e: any) => { const { _createdAt, _dyingAt, ...clean } = e; return clean; });
        pane.graph.groups = saved.groups || [];
        pane.graph.settings = saved.settings;
      } else {
        pane.graph.nodes = []; pane.graph.edges = []; pane.graph.groups = [];
        pane.graph.settings = saved?.settings;
      }
      if (!isCurrent() || pane.activeTab !== fileName) return;
      pane.graph.settings = mergeGraphSettingsWithDefaults(DEFAULT_SETTINGS, pane.graph.settings);
      applyPaneSettings(pane, pane.graph.settings);
    }
    pane.graph.settings = mergeGraphSettingsWithDefaults(DEFAULT_SETTINGS, pane.graph.settings);
    await hydrateGraphResourceReferencePreviews(pane.graph);
    if (!isCurrent() || pane.activeTab !== fileName) return;
    await hydrateGraphSpaceReferences(pane.graph, fileName);
    if (!isCurrent() || pane.activeTab !== fileName) return;
    const hasViewport = restorePaneOpeningViewport(pane, fileName);
    applyPaneSettings(pane, pane.graph.settings);
    pane.simManager?.setStaticMode(pane.activeMode === 'auto');
    if (pane.activeMode === 'auto') {
      activateSemanticLayoutForPane(pane, false, { drawOnSettle: false });
    } else {
      pane.simManager?.initSim();
      if (!existing && pane.activeMode !== 'force') applyLayoutMode(pane.activeMode, false, pane.index);
    }
    // 画布背景 + 强调色（各自独立）
    applyPaneCanvasBg(pane.canvasContainer, pane.graphTheme);
    const ac = getAccentColorsForTheme(pane.graphTheme);
    pane.themeAccentColor = ac.accent; pane.themeAccentAltColor = ac.accentAlt;
    if (!hasViewport && (pane.activeMode === 'auto' || pane.activeMode === 'force' && pane.graph.settings?.forceLayoutPaused)) {
      syncVaultSpaceBreadcrumb();
      fitPaneNodes(pane, pane.simManager?.getSim()?.nodes() ?? [], 0);
    }
    if (drawAfterLoad) draw();
    setTimeout(() => { if (isCurrent()) restoreExpandedMedia(pane.graph, pane.pixi, pane.simManager); }, 100);
  }

  /** 从 settings 对象恢复窗格配置 */
  function applyPaneSettings(pane: PaneState, s: any) {
    s ||= {};
    pane.linkDist = s.linkDist ?? pane.linkDist; pane.labelSize = s.labelSize ?? pane.labelSize;
    pane.charge = s.charge ?? pane.charge; pane.linkStr = s.linkStr ?? pane.linkStr;
    pane.collideR = s.collideR ?? pane.collideR; pane.centerS = s.centerS ?? pane.centerS;
    pane.groupBound = s.groupBound ?? pane.groupBound; pane.heatingTime = s.heatingTime ?? pane.heatingTime;
    pane.alphaTarget = s.alphaTarget ?? pane.alphaTarget; pane.editPanelOpacity = s.editPanelOpacity ?? pane.editPanelOpacity;
    pane.useRAFL = s.useRAFL ?? pane.useRAFL; pane.nodeExpand = s.nodeExpand ?? pane.nodeExpand;
    pane.lineExpand = s.lineExpand ?? pane.lineExpand; pane.showGLabels = s.showGLabels ?? pane.showGLabels;
    pane.glMin = s.glMin ?? pane.glMin; pane.glMax = s.glMax ?? pane.glMax;
    pane.gridVis = s.gridVis ?? pane.gridVis; pane.axisVis = s.axisVis ?? pane.axisVis;
    pane.axisTicks = s.axisTicks ?? pane.axisTicks; pane.gridSp = s.gridSp ?? pane.gridSp;
    pane.gridWidth = s.gridWidth ?? pane.gridWidth;
    pane.gridMode = (s.gridMode as 'line' | 'dot') || pane.gridMode;
    pane.ar = s.ar ?? pane.ar; pane.graphTheme = s.graphTheme || pane.graphTheme;
    pane.categoryLayout = s.categoryLayout ?? pane.categoryLayout;
    pane.activeMode = normalizeLayoutMode(s.layoutMode ?? pane.activeMode);
    pane.gridSnapEnabled = (s as any).gridSnap ?? pane.gridSnapEnabled;
    pane.partialGridSnap = (s as any).partialGridSnap ?? pane.partialGridSnap;
    pane.nodeColorStyle = (s as any).nodeColorStyle || pane.nodeColorStyle;
    pane.fontFamily = (s as any).fontFamily || pane.fontFamily;
    pane.focusMode = s.focusMode ?? pane.focusMode;
    pane.selectedTooltip = (s as any).selectedTooltip ?? pane.selectedTooltip;
    pane.centerMode = (s as any).centerMode ?? pane.centerMode;
    pane.glowAppearance = s.glowAppearance ?? pane.glowAppearance;
    pane.edgeColorGradient = s.edgeColorGradient ?? pane.edgeColorGradient;
    pane.edgeWidthByLevel = s.edgeWidthByLevel ?? pane.edgeWidthByLevel;
    pane.fixedHollow = (s as any).fixedHollow ?? pane.fixedHollow;
    pane.cardBorderStyle = (s as any).cardBorderStyle || pane.cardBorderStyle;
  }

  function applyPrimaryPaneSettings(settings?: Partial<GraphSettings> | null) {
    const s = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    applyPaneSettings(pane0 as unknown as PaneState, s);
    layoutMode = normalizeLayoutMode(s.layoutMode);
    starRotateMode = s.starRotateMode ?? starRotateMode;
    if (focusedPaneIndex === PANE_LEFT) {
      document.documentElement.style.setProperty('--fg-font-family', fontFamily);
      setNodeFontFamily(fontFamily);
    }
  }

  /** 查找已持有 fileName 的文档运行时，不含调用方当前 runtime */
  function findExistingForFile(fileName: string, exclude?: GraphRuntime): GraphRuntime | null {
    if (primaryRuntime !== exclude && primaryRuntime?.fileName === fileName) return primaryRuntime;
    for (const pane of extraPanes) {
      if (pane.runtime !== exclude && pane.runtime.fileName === fileName) return pane.runtime;
    }
    const registered = runtimeRegistry.get(fileName);
    return registered !== exclude ? registered : null;
  }

  const prepareGraphForOpen = (fileName: string) =>
    startupGraphUnavailable === fileName || !isBuiltin(fileName) && !findExistingForFile(fileName)
      ? readGraphData(fileName) : undefined;
  const graphOpenReadError = (fileName: string) => `暂时无法打开「${graphTabLabel(fileName)}」，请检查文件后重试`;

  const openTabRequests = new WeakMap<PaneState, symbol>();
  async function openTab(fileName: string, pane = focusedPaneState(), prepared?: GraphData) {
    if (markdownReferenceVisit && paneLoadedTab(pane) !== fileName) {
      const wasFocused = pane === focusedPaneState();
      if (!await returnFromMarkdownReference()) return false;
      if (wasFocused) pane = focusedPaneState();
      if (markdownSourceEditor?.isOpen() && !await markdownSourceEditor.requestClose()) return false;
      closeEvidenceComparison();
    }
    if (focusedPaneState() === pane) commitAppearanceInput();
    const request = Symbol();
    openTabRequests.set(pane, request);
    const destination = adapter;
    const primary = pane.index === PANE_LEFT;
    const runtime = paneRuntime(pane);
    const isCurrent = () => openTabRequests.get(pane) === request && destination === adapter
      && (primary || splitActive && extraPanes.includes(pane));
    const syncSelection = () => sidebar.syncActiveFile(paneLoadedTab(focusedPaneState()));
    if (runtime.fileName === fileName && startupGraphUnavailable !== fileName) {
      if (primary && finishStartupCanvasLayout()) draw();
      syncSelection();
      return true;
    }
    const saved = await saveRuntimeNow(runtime, primary ? collectSettings() : collectPaneSettings(pane));
    if (!isCurrent()) return false;
    if (!saved || runtime !== paneRuntime(pane)) {
      syncSelection();
      return false;
    }
    if (prepared === undefined && (isVaultLocationTabId(fileName)
      || fileTreeAdapter === destination && _flatTreePaths.includes(fileName))) {
      const candidate = await Promise.resolve(prepareGraphForOpen(fileName)).catch(() => null);
      if (!isCurrent() || runtime !== paneRuntime(pane)) return false;
      if (candidate === null) {
        showToast(graphOpenReadError(fileName), 'warning', 4500);
        syncSelection();
        return false;
      }
      prepared = candidate;
    }
    if (primary) {
      if (!openTabs.includes(fileName)) openTabs.push(fileName);
      await loadGraphData(fileName, false, prepared);
    } else {
      await loadGraphForPane(pane, fileName, false, prepared);
    }
    if (!isCurrent()) return false;
    if (focusedPaneState() === pane) {
      syncFocusedGraphAppearance();
      syncSearchControlsFromFocusedPane();
    }
    renderModeBar();
    syncSpaceNavigation();
    persistTabs();
    syncSelection();
    draw();
    return paneLoadedTab(pane) === fileName;
  }

  // ===== PaneManager + 单例兼容层 =====
  // pm.$ Proxy 将所有属性访问代理到当前焦点窗格
  // 同时保留所有单例变量，初始时指向 pane 0 的状态，焦点切换时换入/换出
  const pm = new PaneManager();
  // Proxy routes every property through the actual globally focused pane.
  const resolveFocusedPaneState = () => paneAtGlobalIndex<PaneState>(pane0 as unknown as PaneState, extraPanes, focusedPaneIndex) ?? pane0 as unknown as PaneState;
  const $ = new Proxy({} as any, {
    get(_: any, prop: string) {
      return (resolveFocusedPaneState() as any)[prop];
    },
    set(_: any, prop: string, val: any) {
      (resolveFocusedPaneState() as any)[prop] = val;
      return true;
    }
  });

  // 状态变量（单例，始终反映焦点窗格的状态）
  // 注意：这些变量通过 withFocusedPane / _syncSingletons 与 PaneManager 同步
  let graph: GraphData = { nodes: [], edges: [], groups: [] };
  let linkDist = DEFAULT_SETTINGS.linkDist, labelSize = DEFAULT_SETTINGS.labelSize,
      charge = DEFAULT_SETTINGS.charge, linkStr = DEFAULT_SETTINGS.linkStr,
      collideR = DEFAULT_SETTINGS.collideR, centerS = DEFAULT_SETTINGS.centerS,
      groupBound = DEFAULT_SETTINGS.groupBound, heatingTime = DEFAULT_SETTINGS.heatingTime,
      alphaTarget = DEFAULT_SETTINGS.alphaTarget, editPanelOpacity = DEFAULT_SETTINGS.editPanelOpacity,
      useRAFL = DEFAULT_SETTINGS.useRAFL, nodeExpand = DEFAULT_SETTINGS.nodeExpand,
      lineExpand = DEFAULT_SETTINGS.lineExpand, showGLabels = DEFAULT_SETTINGS.showGLabels,
      glMin = DEFAULT_SETTINGS.glMin, glMax = DEFAULT_SETTINGS.glMax,
      gridVis = DEFAULT_SETTINGS.gridVis, axisVis = DEFAULT_SETTINGS.axisVis,
      axisTicks = DEFAULT_SETTINGS.axisTicks, gridSp = DEFAULT_SETTINGS.gridSp,
      gridWidth = DEFAULT_SETTINGS.gridWidth, gridMode = DEFAULT_SETTINGS.gridMode as 'line' | 'dot',
      ar = DEFAULT_SETTINGS.ar, graphTheme = DEFAULT_SETTINGS.graphTheme,
      focusMode = DEFAULT_SETTINGS.focusMode, centerMode = DEFAULT_SETTINGS.centerMode, starRotateMode = DEFAULT_SETTINGS.starRotateMode || false, glowAppearance = DEFAULT_SETTINGS.glowAppearance, selectedTooltip = DEFAULT_SETTINGS.selectedTooltip || false, categoryLayout = DEFAULT_SETTINGS.categoryLayout,
    layoutMode = DEFAULT_SETTINGS.layoutMode || 'auto', gridSnapEnabled = DEFAULT_SETTINGS.gridSnap || false, partialGridSnap = DEFAULT_SETTINGS.partialGridSnap || false, nodeColorStyle = (DEFAULT_SETTINGS.nodeColorStyle as 'uniform' | 'hierarchical' | 'spectrum' | 'spectrum-narrow') || 'spectrum-narrow', fixedHollow = true,
    edgeColorGradient = DEFAULT_SETTINGS.edgeColorGradient || false, edgeWidthByLevel = DEFAULT_SETTINGS.edgeWidthByLevel || false,
    fontFamily = (DEFAULT_SETTINGS as any).fontFamily || DEFAULT_CANVAS_FONT,
    cardBorderStyle = (DEFAULT_SETTINGS as any).cardBorderStyle || 'straight';
  let gw = 800, gh = 600;
  const updateGwGh = () => {
    if (pixi) { gw = pixi.viewport.worldWidth; gh = pixi.viewport.worldHeight; }
  };
  let search = '', sField: SearchField = "all",
      sDisplayMode: "highlight"|"show" = "highlight",
      sMatchMode: "contains"|"startsWith"|"endsWith"|"fuzzy" = "contains";
  let selNode: string | null = null, selEdge: number | null = null, selGroup: string | null = null;
  let draggingNode: any = null, wasDragged = false;
  let linkMode = false, linkSrc: string | null = null;
  let boxSelectMode = false;
  let activeMode = 'auto'; // auto | force | tree | radial | category | fullcat | layout:xxx
  let dragCount = 0; // 节点拖拽计数器，用于 pointer-events 穿透
  let _lastDragNodeId: string | null = null;
  let defArrow = false;
  let linkCursorX = 0, linkCursorY = 0;

  // 节点剪贴板（跨图复制粘贴）— 通过 sharedState.sharedState.nodeClipboard 共享

  let undoManager = new UndoManager();
  let primaryRuntime: GraphRuntime;
  const runtimeRegistry = new GraphRuntimeRegistry();
  const saveUndo = () => {
    const g = focusedPaneIndex === PANE_LEFT ? graph : (extraPanes[focusedPaneIndex - 1]?.graph ?? graph);
    const um = focusedPaneIndex === PANE_LEFT ? undoManager : (extraPanes[focusedPaneIndex - 1]?.undoManager ?? undoManager);
    um.pushSnapshot(g);
    syncFocusedCommands();
  };
  let saveTimeout: any;
  let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  const dirtyTabs = new Set<string>();
  let currentAnimationCancel: (() => void) | null = null;

  // ═══ 纯 RAF 星型物理循环 ═══
  // WASD 视口移动 + Alt+方向键连续缩放（共用 RAF 循环）
  const _wasd = { pressed: { w: false, a: false, s: false, d: false } as Record<string,boolean>, vx: 0, vy: 0,
    zoom: { up: false, down: false, left: false, right: false } as Record<string,boolean> };
  let _wasdRaf: number | null = null;
  const ACCEL = 3, MAX_SPEED = 20, FRICTION = 0.85;
  const ZOOM_COARSE = 1.02, ZOOM_FINE = 1.005; // 每帧倍率：粗≈0.5秒翻倍，细≈2秒翻倍
  function _wasdLoop() {
    if (!pixi) { _wasdRaf = requestAnimationFrame(_wasdLoop); return; }
    let needsDraw = false;

    // ── Alt+方向键：连续缩放 ──
    const zooming = _wasd.zoom.up || _wasd.zoom.down || _wasd.zoom.left || _wasd.zoom.right;
    if (zooming) {
      const vp = pixi!.viewport;
      let s = vp.scale.x;
      if (_wasd.zoom.up) s *= ZOOM_COARSE;
      if (_wasd.zoom.down) s /= ZOOM_COARSE;
      if (_wasd.zoom.right) s *= ZOOM_FINE;
      if (_wasd.zoom.left) s /= ZOOM_FINE;
      s = Math.max(0.05, Math.min(20, s));
      vp.scale.set(s); (vp as any).dirty = true;
      needsDraw = true;
    }

    // ── WASD：视口平移 ──
    const active = _wasd.pressed.w || _wasd.pressed.s || _wasd.pressed.a || _wasd.pressed.d;
    if (centerMode && selNode) {
      if (Math.abs(_wasd.vx) > 0.01 || Math.abs(_wasd.vy) > 0.01) {
        _wasd.vx *= FRICTION; _wasd.vy *= FRICTION;
        if (Math.abs(_wasd.vx) < 0.05) _wasd.vx = 0;
        if (Math.abs(_wasd.vy) < 0.05) _wasd.vy = 0;
        sharedState.viewportDragging = true;
        pixi!.viewport.moveCenter(pixi!.viewport.center.x + _wasd.vx, pixi!.viewport.center.y + _wasd.vy);
        sharedState.viewportDragging = false;
        needsDraw = true;
      }
    } else if (active) {
      if (_wasd.pressed.w) _wasd.vy -= ACCEL;
      if (_wasd.pressed.s) _wasd.vy += ACCEL;
      if (_wasd.pressed.a) _wasd.vx -= ACCEL;
      if (_wasd.pressed.d) _wasd.vx += ACCEL;
      const len = Math.sqrt(_wasd.vx ** 2 + _wasd.vy ** 2);
      if (len > MAX_SPEED) { _wasd.vx *= MAX_SPEED / len; _wasd.vy *= MAX_SPEED / len; }
      sharedState.viewportDragging = true;
      pixi!.viewport.moveCenter(pixi!.viewport.center.x + _wasd.vx, pixi!.viewport.center.y + _wasd.vy);
      sharedState.viewportDragging = false;
      needsDraw = true;
    } else if (Math.abs(_wasd.vx) > 0.01 || Math.abs(_wasd.vy) > 0.01) {
      _wasd.vx *= FRICTION; _wasd.vy *= FRICTION;
      if (Math.abs(_wasd.vx) < 0.05) _wasd.vx = 0;
      if (Math.abs(_wasd.vy) < 0.05) _wasd.vy = 0;
      sharedState.viewportDragging = true;
      pixi!.viewport.moveCenter(pixi!.viewport.center.x + _wasd.vx, pixi!.viewport.center.y + _wasd.vy);
      sharedState.viewportDragging = false;
      needsDraw = true;
    }
    if (needsDraw && sharedState.directDraw) sharedState.directDraw();
    _wasdRaf = requestAnimationFrame(_wasdLoop);
  }
  function _startWasdLoop() { if (_wasdRaf === null) { _wasdRaf = requestAnimationFrame(_wasdLoop); } }
  _startWasdLoop();

  window.addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement)?.closest?.('input, textarea, .ns-canvas-overview, .ns-tidy-preview')) return;
    if (e.key === 'w' || e.key === 'a' || e.key === 's' || e.key === 'd') {
      _wasd.pressed[e.key] = true; e.preventDefault();
    }
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
      if (dir) { _wasd.zoom[dir] = true; e.preventDefault(); }
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'w' || e.key === 'a' || e.key === 's' || e.key === 'd') { _wasd.pressed[e.key] = false; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const dir = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string,string>)[e.key];
      if (dir) {
        _wasd.zoom[dir] = false;
        requestAnimationFrame(() => refreshSemanticLensForPane(pane0));
      }
    }
    if (e.key === 'Alt') { _wasd.zoom.up = _wasd.zoom.down = _wasd.zoom.left = _wasd.zoom.right = false; }
  });

  let _starRaf: number | null = null;
  let _starLastNodeCount = 0;
  let _starLastEdgeCount = 0;
  let _starFrameIndex = 0;
  let _starLastFrameTime = 0;
  /** 最外层线速度 px/s，保持人眼可跟随 */
  const ROTATE_LINEAR_SPEED = 200;

  function startStarLoop() {
    if (_starRaf !== null) return;
    const sim = simManager.getSim();
    if (sim) sim.stop();
    const projection = getStructureProjection(graph);
    _starLastNodeCount = projection.nodes.length;
    _starLastEdgeCount = projection.edges.length;
    _starFrameIndex = 0;
    _starLastFrameTime = performance.now();
    _starRaf = requestAnimationFrame(starFrame);
  }

  function stopStarLoop() {
    if (_starRaf !== null) { cancelAnimationFrame(_starRaf); _starRaf = null; }
    starRotateMode = false;
    const sim = simManager.getSim();
    if (sim) { for (const n of sim.nodes()) { n.fx = null; n.fy = null; } sim.alpha(0.3).restart(); }
    renderModeBar();
  }

  function starFrame() {
    if (activeMode !== 'radial') { stopStarLoop(); return; }
    const sim = simManager.getSim();
    if (!sim) { stopStarLoop(); return; }
    if ((sim as any)._animating) { _starRaf = requestAnimationFrame(starFrame); return; }
    sim.stop();
    const all = sim.nodes() as any[];
    const projection = getStructureProjection(graph);
    const gn = projection.nodes;

    // 保存根当前位置
    const rootPos = new Map<string, {x:number,y:number,angle:number}>();
    const now = performance.now();
    const dt = _starLastFrameTime > 0 ? (now - _starLastFrameTime) / 1000 : 0;
    _starLastFrameTime = now;
    for (const n of all) {
      if ((n as any)._starRoot) {
        let angle = (n as any)._starAngle || 0;
        if (starRotateMode && dt > 0 && dt < 0.5) {
          const maxR = (n as any)._starRadius || 400;
          const angularSpeed = ROTATE_LINEAR_SPEED / Math.max(maxR, 50);
          angle += angularSpeed * dt;
        }
        rootPos.set(n.id, { x: n.fx ?? n.x, y: n.fy ?? n.y, angle });
      }
    }
    // 星型几何只在拓扑改变时重算；平移、旋转和拖拽直接复用局部坐标。
    // 旧实现静止时仍逐帧 BFS，移动端会把本应便宜的展示布局变成持续高负载。
    const topologyChanged = gn.length !== _starLastNodeCount || projection.edges.length !== _starLastEdgeCount;
    if (topologyChanged) {
      computeRadialLayout(gn, projection.edges);
      _starLastNodeCount = gn.length;
      _starLastEdgeCount = projection.edges.length;
    }
    // 恢复根位置（computeRadialLayout 会覆写为网格初始位置）
    for (const n of gn) {
      if (!(n as any)._starRoot) continue;
      const p = rootPos.get(n.id);
      if (p) { n.x = p.x; n.y = p.y; (n as any)._starAngle = p.angle; }
    }
    const gm = new Map(gn.map(n => [n.id, n]));
    const gidSet = new Set(gn.map(n => n.id));
    const simIds = new Set(all.map(n => n.id));
    for (const g of gn) {
      if (!simIds.has(g.id)) all.push({ ...g, vx:0, vy:0, fx:null, fy:null, _slfx:null, _slfy:null });
    }
    for (const sn of all) {
      if (!gidSet.has(sn.id)) { (sn as any)._deleted = true; continue; }
      const g = gm.get(sn.id)!;
      (sn as any)._deleted = false;
      for (const k of ['_starId','_starRoot','_radialX','_radialY','_starAngle','_starRadius'])
        if (k in g) (sn as any)[k] = (g as any)[k];
    }

    // 构建星数据
    const roots: any[] = [];
    const starData = new Map<string, { root: any; children: any[]; cosA: number; sinA: number; maxR: number }>();
    for (const n of all) {
      if ((n as any)._deleted) continue;
      if ((n as any)._starRoot) { roots.push(n); starData.set(n.id, { root: n, children: [], cosA: 0, sinA: 0, maxR: 0 }); }
    }
    for (const n of all) {
      if ((n as any)._deleted) continue;
      const sid = (n as any)._starId; if (!sid || (n as any)._starRoot) continue;
      const sd = starData.get(sid); if (!sd) continue;
      sd.children.push(n);
      const r = Math.sqrt(((n as any)._radialX||0)**2 + ((n as any)._radialY||0)**2);
      if (r > sd.maxR) sd.maxR = r;
    }
    if (roots.length === 0) { draw(); _starRaf = requestAnimationFrame(starFrame); return; }

    // 拖拽检测：只有 fx/fy 与上帧定位值不同的节点才是真拖拽
    for (const n of all) {
      if ((n as any)._deleted) continue;
      const lastFx = (n as any)._slfx, lastFy = (n as any)._slfy;
      if ((n as any)._starRoot || n.fx == null || !(n as any)._starId) continue;
      if (lastFx === n.fx && lastFy === n.fy) continue; // 不是用户拖拽，跳过
      const sd = starData.get((n as any)._starId); if (!sd) continue;
      const lx = (n as any)._radialX||0, ly = (n as any)._radialY||0;
      const dx = n.fx - (n as any)._slfx;
      const dy = n.fy - (n as any)._slfy;
      if (Math.sqrt(lx*lx+ly*ly) >= sd.maxR * 0.65) {
        (sd.root as any)._starAngle = Math.atan2(n.fy - sd.root.y, n.fx - sd.root.x) - Math.atan2(ly, lx);
      } else {
        sd.root.x += dx;
        sd.root.y += dy;
        sd.root.fx = sd.root.x; sd.root.fy = sd.root.y;
      }
    }
    for (const [, sd] of starData) {
      const a = (sd.root as any)._starAngle || 0;
      sd.cosA = Math.cos(a); sd.sinA = Math.sin(a);
    }

    // 星星间凸包碰撞（低频求解；渲染仍保持 60fps）
    const convexHull = (pts: {x:number,y:number}[]): {x:number,y:number}[] => {
      if (pts.length <= 2) return pts;
      const sorted = pts.slice().sort((a,b) => a.x-b.x || a.y-b.y);
      const cross = (o:any,a:any,b:any) => (a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
      const lo: typeof pts = [], hi: typeof pts = [];
      for (const p of sorted) { while (lo.length>=2&&cross(lo[lo.length-2],lo[lo.length-1],p)<=0) lo.pop(); lo.push(p); }
      for (const p of sorted.reverse()) { while (hi.length>=2&&cross(hi[hi.length-2],hi[hi.length-1],p)<=0) hi.pop(); hi.push(p); }
      lo.pop(); hi.pop(); return lo.concat(hi);
    };
    // 同步非拖拽根 fx→x，保证凸包计算基于一致位置
    for (const r of roots) {
      if ((r as any)._deleted) continue;
      if ((r as any)._slfx !== r.fx) continue; // 拖拽中，不碰
      if (r.fx != null) { r.x = r.fx; r.y = r.fy; }
    }
    const resolveHullCollisions = topologyChanged || (_starFrameIndex++ % (starRotateMode ? 3 : 6) === 0);
    if (resolveHullCollisions) {
      const allHulls = new Map<string, {x:number,y:number}[]>();
      for (const r of roots) {
        const sd = starData.get(r.id)!;
        allHulls.set(r.id, convexHull([r, ...sd.children].filter(n => !(n as any)._deleted).map(n => ({x:n.x,y:n.y}))));
      }
      for (let i = 0; i < roots.length; i++) {
        for (let j = i + 1; j < roots.length; j++) {
          const ra = roots[i], rb = roots[j];
          if ((ra as any)._slfx !== ra.fx || (rb as any)._slfx !== rb.fx) continue; // 至少一方在拖拽
          const ha = allHulls.get(ra.id)!, hb = allHulls.get(rb.id)!;
          const sdA = starData.get(ra.id)!, sdB = starData.get(rb.id)!;
          const refDist = (sdA.maxR + sdB.maxR) * 0.15 + 12;
          let minD2 = Infinity, ax = 0, ay = 0, bx = 0, by = 0;
          for (const pa of ha) for (const pb of hb) {
            const d2 = (pb.x-pa.x)**2 + (pb.y-pa.y)**2;
            if (d2 < minD2) { minD2 = d2; ax = pa.x; ay = pa.y; bx = pb.x; by = pb.y; }
          }
          if (minD2 < refDist * refDist && minD2 > 0.001) {
            let d = Math.sqrt(minD2); if (d < 0.5) d = 0.5;
            const step = Math.min(refDist - d, 6);
            const s = step / d * 0.5;
            const px = (bx - ax) * s, py = (by - ay) * s;
            if (ra.fx == null) { ra.x -= px; ra.y -= py; }
            else { ra.fx -= px; ra.fy -= py; }
            if (rb.fx == null) { rb.x += px; rb.y += py; }
            else { rb.fx += px; rb.fy += py; }
          }
        }
      }
    }
    // 碰撞修改了 fx，同步到 x 保证凸包一致
    for (const r of roots) { if (r.fx != null) { r.x = r.fx; r.y = r.fy; } }

    // 微弱向心趋势：星星缓缓向中心靠拢（公转模式下由轨道半径约束，跳过）
    if (!starRotateMode) {
      for (const r of roots) {
        if ((r as any)._deleted) continue;
        const lastFx = (r as any)._slfx, lastFy = (r as any)._slfy;
        if (lastFx != null && lastFy != null && (r.fx !== lastFx || r.fy !== lastFy)) continue;
        const dist = Math.sqrt(r.x * r.x + r.y * r.y);
        if (dist > 5) {
          const pull = Math.min(dist * 0.0003, 0.3);
          r.x -= (r.x / dist) * pull;
          r.y -= (r.y / dist) * pull;
          if (r.fx != null) { r.fx = r.x; r.fy = r.y; }
        }
      }
    }

    // 公转模式：所有星星绕原点公转（极其缓慢的角速度，~100秒一圈）
    if (starRotateMode) {
      const ORBIT_SPEED = 0.06; // rad/s，约 105 秒完成一圈
      for (const r of roots) {
        if ((r as any)._deleted) continue;
        // 拖拽中的星星：实时更新轨道为当前位置
        const lastFx = (r as any)._slfx, lastFy = (r as any)._slfy;
        const isDragging = lastFx != null && lastFy != null && (r.fx !== lastFx || r.fy !== lastFy);
        if (isDragging) {
          const nr = Math.sqrt(r.fx * r.fx + r.fy * r.fy);
          (r as any)._orbitRadius = nr > 10 ? nr : (r as any)._orbitRadius || 200;
          (r as any)._orbitAngle = Math.atan2(r.fy, r.fx);
        } else {
          // 首次初始化轨道参数
          let orbitR = (r as any)._orbitRadius;
          let orbitA = (r as any)._orbitAngle;
          if (orbitR == null || orbitR < 10) {
            orbitR = Math.sqrt(r.x * r.x + r.y * r.y) || 200;
            orbitA = Math.atan2(r.y, r.x);
            (r as any)._orbitRadius = orbitR;
            (r as any)._orbitAngle = orbitA;
          }
          // 公转
          if (dt > 0 && dt < 0.5) {
            orbitA += ORBIT_SPEED * dt;
            (r as any)._orbitAngle = orbitA;
          }
          r.x = (r as any)._orbitRadius * Math.cos(orbitA);
          r.y = (r as any)._orbitRadius * Math.sin(orbitA);
          r.fx = r.x; r.fy = r.y;
        }
      }
    }

    // 定位所有节点（每帧重算，拖拽时根已调整故位置一致）
    for (const [, sd] of starData) {
      const rx = sd.root.fx != null ? sd.root.fx : sd.root.x;
      const ry = sd.root.fy != null ? sd.root.fy : sd.root.y;
      for (const n of sd.children) {
        n.x = rx + ((n as any)._radialX||0) * sd.cosA - ((n as any)._radialY||0) * sd.sinA;
        n.y = ry + ((n as any)._radialX||0) * sd.sinA + ((n as any)._radialY||0) * sd.cosA;
        n.fx = n.x; n.fy = n.y; n.vx = 0; n.vy = 0;
        (n as any)._slfx = n.fx; (n as any)._slfy = n.fy;
      }
      if (sd.root.fx == null) { sd.root.fx = rx; sd.root.fy = ry; }
      (sd.root as any)._slfx = sd.root.fx; (sd.root as any)._slfy = sd.root.fy;
      sd.root.vx = 0; sd.root.vy = 0;
    }

    draw();
    _starRaf = requestAnimationFrame(starFrame);
  }

  const pane0Layout = new LayoutSlot();
  const pane0 = {
  index: PANE_LEFT,
  layout: pane0Layout,
  get graph() { return graph; }, set graph(v) { graph = v; },
  get linkDist() { return linkDist; }, set linkDist(v) { linkDist = v; },
  get labelSize() { return labelSize; }, set labelSize(v) { labelSize = v; },
  get charge() { return charge; }, set charge(v) { charge = v; },
  get linkStr() { return linkStr; }, set linkStr(v) { linkStr = v; },
  get collideR() { return collideR; }, set collideR(v) { collideR = v; },
  get centerS() { return centerS; }, set centerS(v) { centerS = v; },
  get groupBound() { return groupBound; }, set groupBound(v) { groupBound = v; },
  get heatingTime() { return heatingTime; }, set heatingTime(v) { heatingTime = v; },
  get alphaTarget() { return alphaTarget; }, set alphaTarget(v) { alphaTarget = v; },
  get editPanelOpacity() { return editPanelOpacity; }, set editPanelOpacity(v) { editPanelOpacity = v; },
  get useRAFL() { return useRAFL; }, set useRAFL(v) { useRAFL = v; },
  get nodeExpand() { return nodeExpand; }, set nodeExpand(v) { nodeExpand = v; },
  get lineExpand() { return lineExpand; }, set lineExpand(v) { lineExpand = v; },
  get showGLabels() { return showGLabels; }, set showGLabels(v) { showGLabels = v; },
  get glMin() { return glMin; }, set glMin(v) { glMin = v; },
  get glMax() { return glMax; }, set glMax(v) { glMax = v; },
  get gridVis() { return gridVis; }, set gridVis(v) { gridVis = v; },
  get gridMode() { return gridMode; }, set gridMode(v) { gridMode = v; },
  get axisVis() { return axisVis; }, set axisVis(v) { axisVis = v; },
  get axisTicks() { return axisTicks; }, set axisTicks(v) { axisTicks = v; },
  get gridSp() { return gridSp; }, set gridSp(v) { gridSp = v; },
  get gridWidth() { return gridWidth; }, set gridWidth(v) { gridWidth = v; },
  get ar() { return ar; }, set ar(v) { ar = v; },
  get graphTheme() { return graphTheme; }, set graphTheme(v) { graphTheme = v; },
  get focusMode() { return focusMode; }, set focusMode(v) { focusMode = v; },
  get centerMode() { return centerMode; }, set centerMode(v) { centerMode = v; },
  get selectedTooltip() { return selectedTooltip; }, set selectedTooltip(v) { selectedTooltip = v; },
  get starRotateMode() { return starRotateMode; }, set starRotateMode(v) { starRotateMode = v; },
  get glowAppearance() { return glowAppearance; }, set glowAppearance(v) { glowAppearance = v; },
  get categoryLayout() { return categoryLayout; }, set categoryLayout(v) { categoryLayout = v; },
  get layoutMode() { return layoutMode; }, set layoutMode(v) { layoutMode = v; },
  get gridSnapEnabled() { return gridSnapEnabled; }, set gridSnapEnabled(v) { gridSnapEnabled = v; },
  get partialGridSnap() { return partialGridSnap; }, set partialGridSnap(v) { partialGridSnap = v; },
  get nodeColorStyle() { return nodeColorStyle; }, set nodeColorStyle(v) { nodeColorStyle = v; },
  get fixedHollow() { return fixedHollow; }, set fixedHollow(v) { fixedHollow = v; },
  get edgeColorGradient() { return edgeColorGradient; }, set edgeColorGradient(v) { edgeColorGradient = v; },
  get edgeWidthByLevel() { return edgeWidthByLevel; }, set edgeWidthByLevel(v) { edgeWidthByLevel = v; },
  get fontFamily() { return fontFamily; }, set fontFamily(v) { fontFamily = v; },
  get gw() { return gw; }, set gw(v) { gw = v; },
  get gh() { return gh; }, set gh(v) { gh = v; },
  get search() { return search; }, set search(v) { search = v; },
  get sField() { return sField; }, set sField(v) { sField = v; },
  get sDisplayMode() { return sDisplayMode; }, set sDisplayMode(v) { sDisplayMode = v; },
  get sMatchMode() { return sMatchMode; }, set sMatchMode(v) { sMatchMode = v; },
  get selNode() { return selNode; }, set selNode(v) { selNode = v; },
  get selEdge() { return selEdge; }, set selEdge(v) { selEdge = v; },
  get selGroup() { return selGroup; }, set selGroup(v) { selGroup = v; },
  get draggingNode() { return draggingNode; }, set draggingNode(v) { draggingNode = v; },
  get wasDragged() { return wasDragged; }, set wasDragged(v) { wasDragged = v; },
  get linkMode() { return linkMode; }, set linkMode(v) { linkMode = v; },
  get linkSrc() { return linkSrc; }, set linkSrc(v) { linkSrc = v; },
  get _lastDragNodeId() { return _lastDragNodeId; }, set _lastDragNodeId(v) { _lastDragNodeId = v; },
  get defArrow() { return defArrow; }, set defArrow(v) { defArrow = v; },
  get linkCursorX() { return linkCursorX; }, set linkCursorX(v) { linkCursorX = v; },
  get linkCursorY() { return linkCursorY; }, set linkCursorY(v) { linkCursorY = v; },
  get undoManager() { return undoManager; }, set undoManager(v) { undoManager = v; },
  get saveTimeout() { return saveTimeout; }, set saveTimeout(v) { saveTimeout = v; },
  get dirtyTabs() { return dirtyTabs; },
  get currentAnimationCancel() { return currentAnimationCancel; }, set currentAnimationCancel(v) { currentAnimationCancel = v; },
  semanticLensState: null as PaneState['semanticLensState'],
  localContext: null as LocalContextState | null,
  localContextNavigator: null as PaneState['localContextNavigator'],
  localContextProjection: null as PaneState['localContextProjection'],
  spaceFocusNodeIds: null as string[] | null,
  get searchDebounceTimer() { return searchDebounceTimer; }, set searchDebounceTimer(v) { searchDebounceTimer = v; },
  get searchMatchIndex() { return searchMatchIndex; }, set searchMatchIndex(v) { searchMatchIndex = v; },
  get lastSearchTerm() { return lastSearchTerm; }, set lastSearchTerm(v) { lastSearchTerm = v; },
  get treeMode() { return treeMode; }, set treeMode(v) { treeMode = v; },
  get categoryMode() { return categoryMode; }, set categoryMode(v) { categoryMode = v; },
  get fullCatMode() { return fullCatMode; }, set fullCatMode(v) { fullCatMode = v; },
  get activeMode() { return activeMode; }, set activeMode(v) { activeMode = v; },
  get simManager() { return simManager; }, set simManager(v) { simManager = v; },
  get pixi() { return pixi; }, set pixi(v) { pixi = v; },
  get nodeSprites() { return nodeSprites; }, set nodeSprites(v) { nodeSprites = v; },
  canvasContainer: pixiContainer,
  readyToDraw: false,
  textViewActive: false,
  disposeCanvasEvents: null as (() => void) | null,
  activeTab: '',
  openTabs: [] as string[],
  structurePath: [] as string[],
  structureView: null as PaneStructureView | null,
  structureController: new StructureNavigationState({ maxDepth: 1 }),
  disposeStructureBreadcrumb: null as (() => void) | null,
  structureBreadcrumb: null as ReturnType<typeof createStructureBreadcrumb> | null,
  structureBoundaryShapes: new Map(),
  hoverStructureId: null as string | null,
  membershipDragPreview: null,
  membershipDragSession: null,
};

  // --- 存储辅助函数 ---
  const collectSettings = (): GraphSettings => ({
    ...(graph.settings ?? DEFAULT_SETTINGS),
    linkDist, labelSize, charge, linkStr, collideR, centerS, groupBound,
    heatingTime, alphaTarget, editPanelOpacity, useRAFL,
    nodeExpand, lineExpand, showGLabels, glMin, glMax,
    gridVis, gridMode, axisVis, axisTicks, gridSp, gridWidth, ar, graphTheme, focusMode, centerMode, starRotateMode, glowAppearance, selectedTooltip, categoryLayout,
    layoutMode: activeMode, gridSnap: gridSnapEnabled, partialGridSnap, nodeColorStyle, fontFamily, fixedHollow, cardBorderStyle,
    edgeColorGradient, edgeWidthByLevel, expandedMedia: pixi ? openedMediaIds(pixi) : [],
  });

  const collectPaneSettings = (pane: PaneState): GraphSettings => ({
    ...(pane.graph.settings ?? DEFAULT_SETTINGS),
    linkDist: pane.linkDist, labelSize: pane.labelSize, charge: pane.charge, linkStr: pane.linkStr,
    collideR: pane.collideR, centerS: pane.centerS, groupBound: pane.groupBound,
    heatingTime: pane.heatingTime, alphaTarget: pane.alphaTarget, editPanelOpacity: pane.editPanelOpacity,
    useRAFL: pane.useRAFL, nodeExpand: pane.nodeExpand, lineExpand: pane.lineExpand,
    showGLabels: pane.showGLabels, glMin: pane.glMin, glMax: pane.glMax,
    gridVis: pane.gridVis, gridMode: pane.gridMode, axisVis: pane.axisVis, axisTicks: pane.axisTicks,
    gridSp: pane.gridSp, gridWidth: pane.gridWidth, ar: pane.ar, graphTheme: pane.graphTheme,
    focusMode: pane.focusMode, centerMode: pane.centerMode, selectedTooltip: pane.selectedTooltip,
    glowAppearance: pane.glowAppearance, categoryLayout: pane.categoryLayout,
    edgeColorGradient: pane.edgeColorGradient, edgeWidthByLevel: pane.edgeWidthByLevel,
    layoutMode: pane.activeMode, gridSnap: pane.gridSnapEnabled, partialGridSnap: pane.partialGridSnap,
    nodeColorStyle: pane.nodeColorStyle, fontFamily: pane.fontFamily, fixedHollow: pane.fixedHollow,
    cardBorderStyle: pane.cardBorderStyle,
    expandedMedia: pane.pixi ? openedMediaIds(pane.pixi) : [],
  });

  const collectRuntimeSettings = (runtime: GraphRuntime): GraphSettings => {
    if (primaryRuntime === runtime) return collectSettings();
    const owner = extraPanes.find(pane => pane.runtime === runtime);
    return owner ? collectPaneSettings(owner) : (runtime.graph.settings ?? DEFAULT_SETTINGS);
  };

  const clearRuntimeDirty = (runtime: GraphRuntime) => {
    dirtyTabs.delete(runtime.fileName);
    for (const pane of extraPanes) {
      pane.dirtyTabs.delete(runtime.fileName);
    }
  };

  const persistRuntimeSnapshot = async (runtime: GraphRuntime, settings: GraphSettings, allowConflictOverwrite = false): Promise<boolean> => {
    const fileName = runtime.fileName;
    const targetAdapter = adapter;
    if (Array.isArray(settings.overviewViewpoints) && settings.overviewViewpoints.some(point => point?.anchor)) {
      settings = rememberOverviewPositions(settings, id => runtime.graph.nodes.find(node => node.id === id && !node._dying));
    }
    const snapshot = serializeGraphSnapshot(runtime.graph, settings);
    const generation = runtime.saveGeneration, revision = runtime.changeRevision;
    const result = await runtime.enqueueSave(snapshot, savedSnapshot => writeGraphSnapshot(fileName, savedSnapshot, targetAdapter, runtime, revision), allowConflictOverwrite);
    const saved = result.saved && result.current && generation === runtime.saveGeneration && runtime.markSaved(result.revision);
    if (saved) {
      runtime.graph.settings = mergeGraphViewSettings(runtime.graph.settings, settings);
      runtime.clearExternalConflict();
      clearRuntimeDirty(runtime);
      void refreshOpenSpaceReferences(fileName);
    }
    runtimeRegistry.prune(runtime);
    syncSpaceNavigation();
    return saved;
  };

  const scheduleSaveForRuntime = (runtime: GraphRuntime, settings?: GraphSettings) => {
    if (isVaultLocationTabId(runtime.fileName)) return;
    syncFocusedCommands();
    syncReadingRoutePanel(true);
    if (runtime === primaryRuntime) {
      pane0.layout.onGraphChanged();
      dirtyTabs.add(runtime.fileName);
    }
    for (const owner of extraPanes) {
      if (owner.runtime !== runtime) continue;
      owner.layout.onGraphChanged();
      owner.dirtyTabs.add(runtime.fileName);
    }
    runtime.cancelPendingSave();
    runtime.markDirty();
    const snapshotSettings = settings ?? collectRuntimeSettings(runtime);
    runtime.graph.settings = mergeGraphViewSettings(runtime.graph.settings, snapshotSettings);
    if (runtime.externalConflict || runtime.fileOperationActive) return;
    runtime.saveTimeout = setTimeout(async () => {
      runtime.saveTimeout = null;
      await persistRuntimeSnapshot(runtime, snapshotSettings);
    }, 300);
    if (runtime === primaryRuntime) saveTimeout = runtime.saveTimeout;
  };

  const scheduleSaveForPane = (pane: PaneState) => pane.index === PANE_LEFT
    ? scheduleSaveForRuntime(primaryRuntime)
    : scheduleSaveForRuntime(pane.runtime, collectPaneSettings(pane));

  const reinitializeRuntimeViews = (runtime: GraphRuntime) => {
    const initialized = new Set<any>();
    if (primaryRuntime === runtime && simManager) {
      simManager.initSim();
      initialized.add(simManager);
    }
    for (const owner of extraPanes) {
      if (owner.runtime !== runtime || !owner.simManager || initialized.has(owner.simManager)) continue;
      owner.simManager.initSim();
      initialized.add(owner.simManager);
    }
    refreshStructureViews(runtime);
  };

  const clearRuntimeMembershipDragState = (runtime: GraphRuntime) => {
    if (runtime === primaryRuntime) clearMembershipDragPreview(pane0 as unknown as PaneState);
    for (const owner of extraPanes) {
      if (owner.runtime === runtime) clearMembershipDragPreview(owner);
    }
  };

  const applyStructureMembershipTransaction = async (
    runtime: GraphRuntime,
    request: StructureMembershipRequest,
  ): Promise<StructureMembershipTransactionResult> => {
    const graph = runtime.graph;
    const structureLabel = graph.nodes.find(node => node.id === request.structureId)?.label || request.structureId;
    let executionRequest = request;
    let preview = previewStructureMembershipTransaction(graph, executionRequest);

    if (preview.status === 'needs-confirmation') {
      if (preview.directEdgeCount > 0) {
        showToast(`请先删除或改接 ${preview.directEdgeCount} 条结构整体关系`, 'warning', 4500);
        clearRuntimeMembershipDragState(runtime);
        draw();
        return preview;
      }
      const confirmed = await confirmAction(
        '移出后结构不足两个成员，将解散结构',
        { confirm: '移出并解散', cancel: '取消' },
      );
      if (!confirmed) {
        clearRuntimeMembershipDragState(runtime);
        draw();
        return preview;
      }
      // Confirmation is asynchronous: revalidate the captured runtime, never the focused pane.
      executionRequest = {
        action: 'remove',
        structureId: request.structureId,
        nodeId: request.nodeId,
        confirmDissolve: true,
      };
      preview = previewStructureMembershipTransaction(graph, executionRequest);
    }

    if (preview.status !== 'changed') {
      clearRuntimeMembershipDragState(runtime);
      if (preview.status === 'rejected' && preview.reason === 'direct-edges') {
        showToast(`请先删除或改接 ${preview.directEdgeCount ?? 0} 条结构整体关系`, 'warning', 4500);
      } else if (preview.status === 'rejected') {
        showToast('结构成员关系已变化，本次操作未执行', 'warning', 3000);
      }
      draw();
      return preview;
    }

    let snapshotPushed = false;
    const result = transactStructureMembership(graph, executionRequest, () => {
      // The transaction invokes this only after its final synchronous validation and before mutation.
      runtime.undoManager.pushSnapshot(graph);
      snapshotPushed = true;
    });
    clearRuntimeMembershipDragState(runtime);
    if (result.status !== 'changed') {
      // No callback means no empty undo entry was created if facts diverged from the preview.
      if (!snapshotPushed) showToast('结构成员关系已变化，本次操作未执行', 'warning', 3000);
      draw();
      return result;
    }

    if (result.action === 'dissolve') {
      for (const owner of [pane0 as unknown as PaneState, ...extraPanes]) {
        const ownerRuntime = owner.index === PANE_LEFT ? primaryRuntime : owner.runtime;
        if (ownerRuntime !== runtime || owner.selNode !== request.structureId) continue;
        owner.selNode = null;
        owner.selEdge = null;
        owner.selGroup = null;
      }
      if (runtime === primaryRuntime && selNode === request.structureId) clearEd();
    }
    reinitializeRuntimeViews(runtime);
    scheduleSaveForRuntime(runtime);
    draw();
    showToast(
      result.action === 'add'
        ? `已加入「${structureLabel}」`
        : result.action === 'remove'
          ? `已移出「${structureLabel}」`
          : `已移出并解散「${structureLabel}」`,
      'success',
      2500,
    );
    return result;
  };

  const applyCompiledTextGraph = (runtime: GraphRuntime, compiled: GraphData) => {
    const repaired = repairGraphCreatedOrders(compiled);
    normalizeStructureRelations(repaired);
    const cleanEdges = (repaired.edges || []).map((edge: any) => {
      const { _createdAt, _dyingAt, _conflict, ...cleanEdge } = edge;
      return {
        ...cleanEdge,
        source: typeof cleanEdge.source === 'object' ? cleanEdge.source.id : cleanEdge.source,
        target: typeof cleanEdge.target === 'object' ? cleanEdge.target.id : cleanEdge.target,
      };
    });
    runtime.undoManager.pushSnapshot(runtime.graph);
    runtime.graph.nodes.length = 0;
    runtime.graph.nodes.push(...(repaired.nodes || []));
    runtime.graph.edges.length = 0;
    runtime.graph.edges.push(...cleanEdges);
    runtime.graph.groups.length = 0;
    runtime.graph.groups.push(...(repaired.groups || []));
    runtime.graph.settings = repaired.settings ? { ...repaired.settings } : undefined;
    if (runtime.graph.settings) {
      if (runtime === primaryRuntime) applyPrimaryPaneSettings(runtime.graph.settings);
      for (const owner of extraPanes) {
        if (owner.runtime === runtime) applyPaneSettings(owner, runtime.graph.settings);
      }
    }
    refreshStructureViews(runtime);
    syncFocusedCommands();
  };

  const createStructureForPane = async (
    pane: Pick<PaneState, 'activeMode' | 'graph' | 'undoManager' | 'selNode' | 'selEdge' | 'selGroup' | 'index'>,
    runtime: GraphRuntime,
    ids: string[],
  ) => {
    if (runtime.graph.settings?.sourceMode === 'vault-readonly') {
      showToast('这是由 Vault 原文生成的只读视图；结构不会写回笔记', 'info', 3500);
      return;
    }
    if (coordinateLayoutModes.has(pane.activeMode)) {
      showToast('请先退出卡片或分类布局，再创建结构', 'info', 3000);
      return;
    }
    const members = ids
      .map(id => pane.graph.nodes.find(node => node.id === id))
      .filter(Boolean);
    if (members.length < 2 || members.some(node => isStructureNode(node) || node.structureParentId)) {
      showToast('请选择至少两个尚未属于结构的普通节点', 'info', 3000);
      return;
    }
    const suggested = `结构 (${members.length})`;
    const label = await safePrompt('结构名称：', suggested);
    if (label === null) return;
    pane.undoManager.pushSnapshot(pane.graph);
    const structureNode = createStructureNode(pane.graph, ids, label);
    pane.selNode = structureNode.id;
    pane.selEdge = null;
    pane.selGroup = null;
    sharedState.clearSelection?.();
    reinitializeRuntimeViews(runtime);
    if (runtime === primaryRuntime) scheduleSave();
    else {
      const owner = extraPanes.find(candidate => candidate.runtime === runtime);
      if (owner) scheduleSaveForPane(owner);
    }
    if (pane.index === PANE_LEFT) fillNode(structureNode.id);
    draw();
  };

  const scheduleSave = () => {
    const focusedOwner = focusedPaneIndex > PANE_LEFT ? extraPanes[focusedPaneIndex - 1] : null;
    scheduleSaveForRuntime(focusedOwner?.runtime ?? primaryRuntime);
  };

  const saveRuntimeNow = async (
    runtime: GraphRuntime,
    settings?: GraphSettings,
    forFileOperation = false,
    manual = false,
  ): Promise<boolean> => {
    if (runtime.fileOperationActive && !forFileOperation) return false;
    if (!runtime.dirty && !runtime.externalConflict && !runtime.savePending && !forFileOperation && !manual) return true;
    const operationGeneration = runtime.saveGeneration;
    const fileName = runtime.fileName;
    const snapshotSettings = settings ?? collectRuntimeSettings(runtime);
    runtime.cancelPendingSave();
    const needsOverwrite = runtime.externalConflict;
    if (needsOverwrite) {
      const revision = runtime.changeRevision;
      const name = fileName.replace(/\.json$/, '');
      const overwrite = await confirmAction(
        runtime.recoveryExpectedDisk !== undefined
          ? `将“${name}”的恢复草稿保存到磁盘？磁盘已有内容时会替换。`
          : `“${name}”已被外部修改，是否用本地内容覆盖磁盘版本？`,
        { confirm: '覆盖磁盘', cancel: '暂不保存' },
      );
      if (!overwrite) return false;
      if (runtime.saveGeneration !== operationGeneration || runtime.changeRevision !== revision
        || runtime.fileName !== fileName || (runtime.fileOperationActive && !forFileOperation)) {
        showToast('确认保存期间文件发生变化，请重新保存', 'warning', 4000);
        return false;
      }
      const oldSaves = runtime.invalidateSaves();
      const overwriteGeneration = runtime.saveGeneration;
      await oldSaves;
      if (runtime.saveGeneration !== overwriteGeneration || runtime.changeRevision !== revision
        || runtime.fileName !== fileName || (runtime.fileOperationActive && !forFileOperation)) {
        showToast('确认保存期间文件发生变化，请重新保存', 'warning', 4000);
        return false;
      }
    }
    return persistRuntimeSnapshot(runtime, snapshotSettings, needsOverwrite);
  };

  const saveNow = async (): Promise<void> => {
    const ep = focusedPaneIndex > PANE_LEFT ? extraPanes[focusedPaneIndex - 1] : null;
    if (ep) scheduleSaveForPane(ep);
    else scheduleSaveForRuntime(primaryRuntime, collectSettings());
  };

  const saveFocusedGraphWithFeedback = async (): Promise<void> => {
    const ep = focusedPaneIndex > PANE_LEFT ? extraPanes[focusedPaneIndex - 1] : null;
    const runtime = ep?.runtime ?? primaryRuntime;
    const fileName = runtime.fileName;
    if (isVaultLocationTabId(fileName)) {
      showToast('此视图为只读，无需保存', 'info');
      return;
    }
    if (runtime.fileOperationActive) {
      showToast('文件正在移动、重命名或删除，请稍后保存', 'warning');
      return;
    }
    if (await saveRuntimeNow(runtime, ep ? collectPaneSettings(ep) : collectSettings(), false, true)) {
      showToast(`已保存“${fileName.replace(/\.json$/, '')}”`, 'success');
    }
  };

  let splitActive = false;
  // 初始单窗格：隐藏右窗格
  dualPane.paneContainers[PANE_RIGHT].style.display = 'none';
  dualPane.paneContainers[PANE_LEFT].style.width = '100%';
  dualPane.paneContainers[PANE_LEFT].style.left = '0';
  for (const d of dualPane.dividers) d.style.display = 'none';

  const syncSpaceNavigation = () => {
    syncSplitControls();
    syncReadingRoutePanel(true);
    syncGraphDraftContext();
    markdownSourceEditor?.refreshPaneContext();
    syncVaultSpaceBreadcrumb();
    syncGraphSubsetOriginLinks();
    const owner = focusedPaneIndex === PANE_LEFT ? null : extraPanes[focusedPaneIndex - 1];
    const fileName = owner?.activeTab ?? activeTab;
    if (fileName && fileName === (owner?.runtime ?? primaryRuntime).fileName && !isBuiltin(fileName) && !isVaultLocationTabId(fileName)) {
      workbenchHistory.visit(fileName);
    }
  };

  // --- 模拟管理器 ---
  let simManager = createSimManager(
    graph, () => gw, () => gh,
    () => linkDist, () => linkStr, () => charge, () => centerS,
    () => collideR, () => groupBound,
    () => alphaTarget, () => heatingTime,
    () => getCollapsedHierarchyHiddenNodeIds(graph),
    () => draw()
  );
  primaryRuntime = new GraphRuntime('demo', graph, undoManager);
  primaryRuntime.simManager = simManager;
  runtimeRegistry.acquire('demo', pane0, () => primaryRuntime);
  const getSim = () => simManager.getSim();

  // --- Pane 1 (右窗格) ---
  let pane1 = createPaneState(PANE_RIGHT, pane1Container);
  pane1.pixi = null; // will be synced from pixi1 after init
  // This must exist before buildSettings reads through the focused-pane proxy.
  // The remaining parallel arrays depend on Pixi/simulation values initialized later.
  const extraPanes: PaneState[] = [pane1];
  let disposePane0CanvasEvents: (() => void) | null = null;
  const bindCanvasEvents = (pane: PaneState, canvas: HTMLCanvasElement, ctx: ReturnType<typeof bindPaneEvents>) => {
    pane.disposeCanvasEvents?.();
    pane.disposeCanvasEvents = setupCanvasEvents(canvas, ctx);
  };
  const bindPane0CanvasEvents = (canvas: HTMLCanvasElement, ctx: ReturnType<typeof bindPaneEvents>) => {
    disposePane0CanvasEvents?.();
    disposePane0CanvasEvents = setupCanvasEvents(canvas, ctx);
  };
  let focusedPaneIndex = PANE_LEFT;
  let syncFocusedCommands = () => {};
  const referenceNavigationInFlight = new Set<number>();
  const syncVaultSpaceBreadcrumb = () => {
    const tabId = focusedPaneIndex === PANE_LEFT
      ? activeTab
      : (extraPanes[focusedPaneIndex - 1]?.activeTab || '');
    const stack = referenceJourneys.get(focusedPaneIndex) || [];
    const candidate = stack[stack.length - 1];
    const journey = candidate && (
      (candidate.targetKind === 'vault' && isVaultLocationTabId(tabId))
      || (candidate.targetKind === 'graph' && candidate.targetTab === tabId)
    ) ? candidate : null;
    if (
      candidate
      && !journey
      && !isVaultLocationTabId(tabId)
      && !referenceNavigationInFlight.has(focusedPaneIndex)
    ) referenceJourneys.delete(focusedPaneIndex);
    vaultSpaceBreadcrumb.update(vaultIndex, tabId, journey ? {
      originLabel: journey.originLabel,
      targetLabel: journey.targetLabel,
    } : null);
  };
  const paneViewportSaveTimers = new WeakMap<PaneState, ReturnType<typeof setTimeout>>();
  const paneViewportTabs = new WeakMap<PaneState, string>();
  const paneGraphLoads = new WeakMap<PaneState, symbol>();
  type ImportedImageBatch = NonNullable<ReturnType<typeof createImportedImageBatch>>;
  const recentImageBatches = new WeakMap<PaneState, ImportedImageBatch>();
  const panePixi = (pane: PaneState) => pane.index === PANE_LEFT ? pixi : pane.pixi;
  const paneBoxSelection = new WeakMap<PaneState, () => CanvasBoxSelection>();
  type GraphEdge = GraphData['edges'][number];
  type RenderedFoldedLink = FoldedLink & { geometry: RenderedEdgeGeometry };
  const searchNeighborMarks = new Map<PaneState, { graph: GraphData; row: NodeRelation }>();
  let selectedFoldedRelation: { pane: PaneState; graph: GraphData; key: string } | undefined;
  let foldedRelationPreview: {
    pane: PaneState; graph: GraphData; layers: PixiLayers; file: string; load: symbol | undefined;
    scope: string | null; mode: string; revision: number; origin: OverviewView; foldKey: string; path: FoldedRelationPath;
  } | undefined;
  const inlineCaptionEdges = new WeakMap<PaneState, GraphEdge>();
  const canvasHitVisibility = new WeakMap<PixiLayers, {
    graph: GraphData;
    hiddenNodes: ReadonlySet<string>;
    hiddenEdges: ReadonlySet<object>;
    edgeGeometry: ReadonlyMap<GraphEdge, RenderedEdgeGeometry>;
    foldedLinks: ReadonlyMap<string, RenderedFoldedLink>;
  }>();
  const canvasImageScenes = new WeakMap<PixiLayers, {
    graph: GraphData; nodes: GraphData['nodes']; sprites: Map<string, NodeSprite>;
    images: { live: GraphData['nodes'][number]; node: GraphData['nodes'][number]; title: string }[];
  }>();
  const edgeEndpoint = (endpoint: GraphEdge['source']) => typeof endpoint === 'object' ? endpoint?.id : endpoint;
  const paneLoadedTab = (pane: PaneState) => pane.index === PANE_LEFT
    ? (primaryRuntime?.fileName || activeTab)
    : (pane.runtime?.fileName || pane.activeTab);
  const spaceViewportKey = (pane: PaneState, tabId: string) => JSON.stringify([pane.index, tabId]);
  const saveSpaceViewportForPane = (pane: PaneState) => {
    const tabId = paneViewportTabs.get(pane);
    const layers = panePixi(pane);
    if (!tabId || !layers?.viewport.screenWidth || !layers.viewport.screenHeight) return;
    const pendingPeek = overviewPeek?.owner.pane === pane && overviewPeek.owner.file === tabId && overviewPeek.owner.layers === layers
      ? overviewPeek.view : undefined;
    const pathOrigin = graphPathSession?.pane === pane && graphPathSession.file === tabId
      && graphPathSession.layers === layers ? graphPathSession.origin : undefined;
    const foldOrigin = foldedRelationPreview?.pane === pane && foldedRelationPreview.file === tabId
      && foldedRelationPreview.layers === layers ? foldedRelationPreview.origin : undefined;
    spaceViewportMemory.save(spaceViewportKey(pane, tabId), foldOrigin ?? pathOrigin ?? pendingPeek ?? readOverviewView(layers));
  };

  const moveSavedSpaceViews = (oldPath: string, newPath: string) => {
    for (const pane of allPaneOwners()) {
      if (paneViewportTabs.get(pane) !== oldPath) continue;
      const pendingViewportSave = paneViewportSaveTimers.get(pane);
      if (pendingViewportSave) clearTimeout(pendingViewportSave);
      paneViewportSaveTimers.delete(pane);
      saveSpaceViewportForPane(pane);
      paneViewportTabs.set(pane, newPath);
    }
    spaceViewportMemory.moveSpace(oldPath, newPath);
    workbenchPositionMemory.move(oldPath, newPath);
  };
  const scheduleSpaceViewportSave = (pane: PaneState) => {
    const tabId = paneViewportTabs.get(pane);
    if (!tabId) return;
    const loading = paneGraphLoads.get(pane);
    const prior = paneViewportSaveTimers.get(pane);
    if (prior) clearTimeout(prior);
    const timer = setTimeout(() => {
      paneViewportSaveTimers.delete(pane);
      if (paneGraphLoads.get(pane) === loading && paneViewportTabs.get(pane) === tabId) saveSpaceViewportForPane(pane);
    }, 160);
    paneViewportSaveTimers.set(pane, timer);
  };

  function clearPaneMedia(pane: PaneState) {
    recentImageBatches.delete(pane);
    const owner = panePixi(pane);
    if (!owner) return;
    if (hoveredMedia?.owner === owner) closeHoveredMedia();
    clearAllMedia(owner);
  }

  function retainRuntimeMedia(runtime: GraphRuntime, keep: (id: string) => boolean) {
    for (const pane of allPaneOwners()) {
      if (paneRuntime(pane) !== runtime) continue;
      const owner = panePixi(pane);
      if (!owner || !hasMedia(owner)) continue;
      if (hoveredMedia?.owner === owner && !keep(hoveredMedia.id)) closeHoveredMedia();
      for (const id of openedMediaIds(owner)) {
        if (!keep(id)) hideMedia({ id, owner });
      }
      refreshMediaReaderNavigation(owner);
    }
  }

  function beginPaneGraphLoad(pane: PaneState, nextFile: string) {
    if (manualNotePreview?.pane === pane) closeManualNotePreview();
    clearPaneMedia(pane);
    resetWordSea(pane);
    if (pane.index === focusedPaneIndex) imagePreviews.sync();
    if (graphPathSession?.pane === pane) closeGraphPath(true);
    if (overviewOwner?.pane === pane) clearOverviewTravel();
    if (tidyPreview?.pane === pane) closeTidyPreview();
    const token = Symbol();
    paneGraphLoads.set(pane, token);
    const pendingSave = paneViewportSaveTimers.get(pane);
    if (pendingSave) clearTimeout(pendingSave);
    paneViewportSaveTimers.delete(pane);
    saveSpaceViewportForPane(pane);
    paneViewportTabs.delete(pane);

    if (paneLoadedTab(pane) !== nextFile) {
      if (pane.searchDebounceTimer) clearTimeout(pane.searchDebounceTimer);
      pane.searchDebounceTimer = null;
      pane.search = '';
      pane.searchMatchIndex = -1;
      pane.lastSearchTerm = '';
    }
    pane.currentAnimationCancel?.();
    pane.currentAnimationCancel = null;
    pane.selNode = null;
    pane.selEdge = null;
    pane.selGroup = null;
    pane.semanticLensState = null;
    const viewport = panePixi(pane)?.viewport;
    viewport?.plugins.remove('animate');
    viewport?.plugins.reset();
    if (pane.index === PANE_LEFT) {
      savedFixedNodes = [];
      savedGroupModes = [];
      if (_starRaf !== null) cancelAnimationFrame(_starRaf);
      _starRaf = null;
      _wasd.vx = _wasd.vy = 0;
      _skipDraw = false;
    } else {
      pane.savedFixedNodes = [];
      pane.savedGroupModes = [];
    }
    return () => paneGraphLoads.get(pane) === token;
  }

  function restorePaneOpeningViewport(pane: PaneState, tabId: string): boolean {
    const viewport = panePixi(pane)?.viewport;
    if (!viewport) return false;
    paneViewportTabs.set(pane, tabId);
    const state = spaceViewportMemory.load(spaceViewportKey(pane, tabId))
      ?? (pane.index === PANE_LEFT ? vaultViewportMemory.load(tabId) : null);
    viewport.setZoom(state?.scale ?? 1, false);
    viewport.moveCenter(state?.centerX ?? 0, state?.centerY ?? 0);
    return Boolean(state);
  }

  // 配置同步：singletons ↔ PaneState
  function saveConfigTo(to: PaneState) {
    const all: any = { linkDist, labelSize, charge, linkStr, collideR, centerS, groupBound, heatingTime, alphaTarget, editPanelOpacity, useRAFL, nodeExpand, lineExpand, showGLabels, glMin, glMax, gridVis, gridMode, axisVis, axisTicks, gridSp, gridWidth, ar, graphTheme, focusMode, centerMode, selectedTooltip, glowAppearance, layoutMode: activeMode, gridSnapEnabled, partialGridSnap, nodeColorStyle, fixedHollow, fontFamily, cardBorderStyle, gw, gh };
    for (const k of Object.keys(all)) (to as any)[k] = all[k];
    to.activeMode = activeMode; to.treeMode = treeMode;
    to.categoryMode = categoryMode; to.fullCatMode = fullCatMode;
  }

  function loadConfigFrom(from: PaneState) {
    linkDist = from.linkDist; labelSize = from.labelSize; charge = from.charge; linkStr = from.linkStr;
    collideR = from.collideR; centerS = from.centerS; groupBound = from.groupBound;
    heatingTime = from.heatingTime; alphaTarget = from.alphaTarget;
    editPanelOpacity = from.editPanelOpacity; useRAFL = from.useRAFL;
    nodeExpand = from.nodeExpand; lineExpand = from.lineExpand;
    showGLabels = from.showGLabels; glMin = from.glMin; glMax = from.glMax;
    gridVis = from.gridVis; gridMode = from.gridMode; axisVis = from.axisVis;
    axisTicks = from.axisTicks; gridSp = from.gridSp; gridWidth = from.gridWidth;
    ar = from.ar; graphTheme = from.graphTheme; focusMode = from.focusMode;
    centerMode = from.centerMode; selectedTooltip = (from as any).selectedTooltip ?? false;
    glowAppearance = from.glowAppearance; layoutMode = normalizeLayoutMode(from.layoutMode);
    gridSnapEnabled = from.gridSnapEnabled; partialGridSnap = from.partialGridSnap;
    nodeColorStyle = from.nodeColorStyle; fixedHollow = from.fixedHollow;
    fontFamily = from.fontFamily; cardBorderStyle = from.cardBorderStyle || 'straight'; gw = from.gw; gh = from.gh;
    activeMode = from.activeMode; treeMode = from.treeMode;
    categoryMode = from.categoryMode; fullCatMode = from.fullCatMode;
  }

  // pane0 配置备份（切到 pane1 时暂存 singletons）
  const pane0Config: Record<string, any> = {};

  let syncSearchControlsFromFocusedPane: () => void = () => {};
  let refreshOpenViewMenu = () => {};
  function commitAppearanceInput() {
    const control = document.activeElement;
    if (control instanceof HTMLInputElement && control.type === 'number' && setDiv.contains(control)) control.blur();
  }

  function syncFocusedGraphAppearance() {
    const pane = focusedPaneState();
    applyUIToFocusedPane(pane.graphTheme);
    document.documentElement.style.setProperty('--fg-font-family', pane.fontFamily);
    setNodeFontFamily(pane.fontFamily);
    updateOpacity(pane.editPanelOpacity);
    settingsUI.updateInfo();
  }

  function switchFocusedPane(toIndex: number) {
    if (focusedPaneIndex === toIndex || toIndex >= extraPanes.length + 1) return;
    closeManualNotePreview();
    closeTidyPreview();
    closeGraphPath(true);
    clearOverviewTravel();
    commitAppearanceInput();
    editCtx.dismissCompactSelection();
    focusedPaneIndex = toIndex;
    dualPane.setFocusedPane(toIndex);
    const targetMode = toIndex === PANE_LEFT ? activeMode : extraPanes[toIndex - 1]?.activeMode;
    if (targetMode && ['cardgrid', 'category', 'fullcat'].includes(targetMode)) boxSelectMode = false;
    syncFocusedGraphAppearance();
    // 文件树同步到聚焦窗格的活动文件
    const targetFile = toIndex === PANE_LEFT ? activeTab
      : toIndex === PANE_RIGHT ? pane1.activeTab
      : (extraPanes[toIndex - 1]?.activeTab ?? BUILTIN_NAMES[0]);
    sidebar.syncActiveFile(targetFile);
    syncVaultSpaceBreadcrumb();
    syncSpaceNavigation();
    syncFocusedCommands();
    syncSearchControlsFromFocusedPane();
    refreshOpenViewMenu();
    window.dispatchEvent(new Event('toolbar-pane-focus'));
    refreshMediaReaderNavigation();
    draw();
  }
  // pane 点击自动聚焦
  dualPane.onPaneFocus((index: number) => switchFocusedPane(index));

  let simManager1 = createSimManager(
    pane1.graph,
    () => pane1.gw, () => pane1.gh,
    () => pane1.linkDist, () => pane1.linkStr, () => pane1.charge, () => pane1.centerS,
    () => pane1.collideR, () => pane1.groupBound,
    () => pane1.alphaTarget, () => pane1.heatingTime,
    () => getCollapsedHierarchyHiddenNodeIds(pane1.graph),
    () => pixiDrawPane1()
  );
  const getSim1 = () => simManager1.getSim();
  // --- PixiJS 渲染 ---
  let nodeSprites = new Map<string, NodeSprite>();

  const themeLabelColor = () => {
    const t = getTheme($.graphTheme);
    return parseInt(t.labelColor.replace('#', ''), 16);
  };
  const themeNodeColor = () => {
    const t = getTheme($.graphTheme);
    return parseInt(t.nodeDefaultColor.replace('#', ''), 16);
  };

  const canvasEmptyStates = new WeakMap<HTMLElement, ReturnType<typeof createCanvasEmptyState>>();
  const lastSemanticViewportZoom = new WeakMap<PixiLayers, number>();
  const lastSceneZoom = new WeakMap<PixiLayers, number>();
  type GraphPrintRequest = {
    layers: PixiLayers; graph: GraphData; ids: ReadonlySet<string> | undefined; scene?: GraphPrintScene;
    retake?: boolean; retained?: ReadonlySet<string>;
  };
  let graphPrintRequest: GraphPrintRequest | null = null;
function renderPane(px: PixiLayers, g: GraphData, sm: any, sp: Map<string, NodeSprite>, st: PaneState) {
    if (st.textViewActive) {
      canvasEmptyStates.get(st.canvasContainer)?.update(false, false);
      clearPaneStructureBoundaries(st);
      return;
    }
    ensureGraphResourceReferencePreviews(g);
    ensureGraphSpaceReferences(g, paneLoadedTab(st));
    const graph = st.structureView?.graph ?? g;
    const captureOverview = overview.open && st.index === focusedPaneIndex;
    const overviewNodes: OverviewNode[] | undefined = captureOverview ? [] : undefined;
    const landmarks: OverviewLandmark[] = [];
    const printRequest = graphPrintRequest?.layers === px && graphPrintRequest.graph === graph ? graphPrintRequest : null;
    const printNodes: GraphPrintNode[] | undefined = printRequest ? [] : undefined;
    const routeStopId = readingStopForPane(st, graph);
    const pixi = px;
    const simManager = st.structureView?.simManager ?? sm;
    const nodeSprites = sp;
    const undoManager = st.undoManager;
    const getSim = () => simManager.getSim();

    if (!pixi) return;
    const sim = getSim();
    if (!sim) return;
    const isCardMode = st.activeMode === 'cardgrid' || st.activeMode === 'category' || st.activeMode === 'fullcat';
    const cardController = isCardMode && st.layout.current instanceof CardGridController
      ? st.layout.current
      : null;
    // 卡片坐标必须先于节点和共享光晕层绘制同步，避免重画上一帧/上一张图的位置。
    if (isCardMode && st.layout.current) st.layout.update();
    const structureProjection = st.structureView
      ? { nodes: graph.nodes || [], edges: graph.edges || [], hiddenNodeIds: new Set<string>() }
      : getStructureProjection(graph);
    const owner = st.index === PANE_LEFT ? pane0 as unknown as PaneState : st;
    const pathTrace = graphPathSession?.pane === owner && graphPathSession.graph === graph ? graphPathSession : null;
    const previewPositions = tidyPreview?.pane === owner && tidyPreview.graph === graph && tidyPreview.view === 'after'
      && tidyPreview.current() ? tidyPreview.plan.positions : undefined;
    const liveNodes = sim.nodes() || [];
    const nodes = isCardMode ? structureProjection.nodes : previewPositions ? liveNodes.map((node: any) => {
      const position = previewPositions.get(String(node.id));
      return position ? Object.assign(Object.create(node), position) : node;
    }) : liveNodes;
    const foldedPeek = foldedRelationPreview?.pane === owner && foldedRelationPreview.graph === graph
      && foldedRelationPreview.layers === pixi && foldedRelationPreview.mode === st.activeMode
      && foldedRelationPreview.load === paneGraphLoads.get(owner) && st.index === focusedPaneIndex ? foldedRelationPreview : undefined;
    const editingEdge = inlineCaptionEdges.get(owner);
    const selectedEdge = st.selEdge === null ? undefined : graph.edges[st.selEdge];
    const modelEdgeForRender = (edge: GraphEdge): GraphEdge =>
      !st.structureView && edge._originalIndex !== undefined ? graph.edges[edge._originalIndex] : edge;
    const mark = searchNeighborMarks.get(owner);
    const comparisonRow = mark?.graph === graph && !printRequest && !isCardMode && !previewPositions ? mark.row : undefined;
    const comparedRenderEdge = comparisonRow && structureProjection.edges.find(edge => modelEdgeForRender(edge) === comparisonRow.edge
      && edgeEndpoint(edge.source) === comparisonRow.sourceId && edgeEndpoint(edge.target) === comparisonRow.targetId);
    const selectedRenderedEdge = selectedEdge && structureProjection.edges.find(edge => modelEdgeForRender(edge) === selectedEdge);
    const selectedSource = selectedRenderedEdge && edgeEndpoint(selectedRenderedEdge.source);
    const mobileLinkSource = st.linkMode && document.documentElement.classList.contains('has-mobile-toolbar') ? st.linkSrc : null;
    const selectedTarget = selectedRenderedEdge && edgeEndpoint(selectedRenderedEdge.target);
    // The simulation is authoritative only for coordinates. In auto-layout
    // transitions it may deliberately contain id-only views, so every visible
    // title must come from the graph data whenever that node still exists.
    const graphNodeById = new Map<string, any>(graph.nodes.map((node: any) => [node.id, node]));
    const images: NonNullable<ReturnType<typeof canvasImageScenes.get>>['images'] = [];
    const theme = getTheme(st.graphTheme);
    const lblColor = parseInt(theme.labelColor.replace('#', ''), 16);
    const surfaceColor = parseInt(theme.uiPanelBackground.replace('#', ''), 16);
    const defColor = parseInt(theme.nodeDefaultColor.replace('#', ''), 16);
    const isDarkTheme = ((c: string) => {
      const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(c);
      if (!m) return true;
      return (parseInt(m[1], 16) * 299 + parseInt(m[2], 16) * 587 + parseInt(m[3], 16) * 114) / 1000 < 128;
    })(theme.canvasBackground);
    const expandedBoundaryIds = new Set<string>();
    let overviewPositions: ReadonlyMap<string, GraphData['nodes'][number]> | undefined;
    if (st.structureView || isCardMode) {
      if (st.structureBoundaryShapes.size > 0 || st.hoverStructureId) clearPaneStructureBoundaries(st);
    } else {
      const simNodesById = new Map<string, any>(nodes.map((node: any) => [node.id, node]));
      overviewPositions = simNodesById;
      const boundaryModels = getExpandedStructureBoundaryModels(graph).flatMap(model => {
        const memberPositions = model.memberIds.flatMap(memberId => {
          const member = simNodesById.get(memberId);
          return member && Number.isFinite(member.x) && Number.isFinite(member.y)
            ? [{ id: memberId, x: member.x, y: member.y, visualRadius: getNodeVisualRadius(member) }]
            : [];
        });
        const shape = computeStructureBoundary(memberPositions);
        if (!shape) return [];
        st.structureBoundaryShapes.set(model.structureId, shape);
        expandedBoundaryIds.add(model.structureId);
        return [resolveMembershipDragBoundaryModel({
          id: model.structureId,
          label: model.label,
          summary: model.summary,
          color: model.color,
          shape,
          memberCount: model.memberCount,
          externalLinkCount: model.externalEdgeCount,
          selected: st.selNode === model.structureId,
          hovered: st.hoverStructureId === model.structureId,
          memberPositions,
        }, st.membershipDragPreview)];
      });
      for (const structureId of [...st.structureBoundaryShapes.keys()]) {
        if (!expandedBoundaryIds.has(structureId)) st.structureBoundaryShapes.delete(structureId);
      }
      if (st.hoverStructureId && !expandedBoundaryIds.has(st.hoverStructureId)) st.hoverStructureId = null;
      const selectedStructure = st.selNode
        ? graph.nodes.find((node: any) => node.id === st.selNode && isStructureNode(node))
        : null;
      if (selectedStructure && !selectedStructure.structure.collapsed && !expandedBoundaryIds.has(selectedStructure.id)) st.selNode = null;
      updateStructureBoundaries(pixi.structureLayer, boundaryModels, {
        theme: {
          accent: st.themeAccentColor,
          labelColor: lblColor,
          isDark: isDarkTheme,
          zoom: pixi.viewport.scale.x,
        },
        membershipDragPreview: st.membershipDragPreview,
        drawMembershipLines: true,
      });
    }

    // 居中模式：视口跟随选中节点
    // 居中模式：视口平滑跟随选中节点（per-viewport 状态存在 viewport 对象上）
    if (st.centerMode && st.selNode && !printRequest) {
      const sel = nodes.find((n: any) => n.id === st.selNode);
      if (sel && !sharedState.viewportDragging) {
        const vp = pixi.viewport as any;
        const target = vp._ct = vp._ct || { x: sel.x, y: sel.y, _nid: '' };
        if (target._nid !== st.selNode) { target.x = sel.x; target.y = sel.y; target._nid = st.selNode; }
        else { target.x = sel.x; target.y = sel.y; }
        target.x = sel.x; target.y = sel.y;
        const t = 0.12;
        pixi.viewport.moveCenter(
          vp.center.x + (target.x - vp.center.x) * t,
          vp.center.y + (target.y - vp.center.y) * t
        );
      }
    }
    try {

    let emptyState = canvasEmptyStates.get(st.canvasContainer);
    if (!emptyState && nodes.length === 0) {
      emptyState = createCanvasEmptyState(st.canvasContainer, () => {
        switchFocusedPane(st.index);
        createNodeInFocusedPane();
      }, () => {
        switchFocusedPane(st.index);
        void showWorkbench(true);
      });
      canvasEmptyStates.set(st.canvasContainer, emptyState);
    }
    emptyState?.update(nodes.length === 0,
      graph.settings?.sourceMode === 'vault-readonly' || !!st.structureView || !!st.localContextProjection);
    const accentHex = '#' + st.themeAccentColor.toString(16).padStart(6, '0');
    const defaultNodeColor = (lv?: number) => {
      const level = Math.max(1, Math.min(6, Number.isFinite(lv) && lv !== 0 ? Math.round(lv!) : 6));
      return theme.headingColors?.[level - 1]
        ?? '#' + getHeadingColor(lv || 6, accentHex, isDarkTheme).toString(16).padStart(6, '0');
    };
    const resolveNodeColor = (n: any) => {
      const visualNode = graphNodeById.get(n.id) ?? n;
      const explicitColor = getExplicitGraphColor(visualNode, 'node');
      if (explicitColor) return explicitColor;
      switch (st.nodeColorStyle) {
        case 'uniform': return theme.nodeDefaultColor;
        case 'spectrum': return '#' + getSpectrumColor(visualNode.headingLevel || 6, isDarkTheme, accentHex).toString(16).padStart(6, '0');
        case 'spectrum-narrow': return '#' + getNarrowSpectrumColor(visualNode.headingLevel || 6, isDarkTheme, accentHex).toString(16).padStart(6, '0');
        default: return defaultNodeColor(visualNode.headingLevel || 6);
      }
    };

    // 搜索、结果跳转和高亮共用一套规则；结构成员关系作为计算标签参与搜索。
    const graphSearchResults = st.search
      ? searchGraph(graph, st.search, st.sField as SearchField, st.sMatchMode as SearchMatchMode)
      : [];
    const searchMatchIds = new Set(graphSearchResults.map(result => result.nodeId));
    // A hit inside a collapsed structure should illuminate its visible shell as
    // well; otherwise “only show” can correctly find a note yet display nothing.
    for (const result of graphSearchResults) {
      const sourceNode = graphNodeById.get(result.nodeId);
      if (sourceNode?.structureParentId && structureProjection.hiddenNodeIds.has(result.nodeId)) {
        searchMatchIds.add(sourceNode.structureParentId);
      }
    }
    const showOnlyMode = st.sDisplayMode === 'show' && st.search;
    const subsetMark = subsetOriginMarks.get(owner);
    if (showOnlyMode && subsetMark && subsetMark === owner.spaceFocusNodeIds) {
      for (const id of subsetMark) searchMatchIds.add(id);
    }

    // 框选集
    const boxSelIds = new Set(paneBoxSelection.get(owner)?.().nodeIds);

    // --- 计算隐藏节点（搜索 + 层级折叠 + 结构收束）---
    const hiddenNodes = new Set<string>(structureProjection.hiddenNodeIds);
    if (showOnlyMode) {
      for (const n of nodes) { if (!searchMatchIds.has(n.id)) hiddenNodes.add(n.id); }
    }
    const hierarchyFold = getHierarchyFoldProjection(graph);
    for (const id of hierarchyFold.hidden) hiddenNodes.add(id);
    sharedState.hiddenNodeIds = () => hiddenNodes;
    if (sharedState.hoverCanvas === pixi.app.canvas) sharedState.reevaluateHover?.();
    const paneHoverId = sharedState.focusHoverCanvas === pixi.app.canvas ? sharedState.focusHoverNodeId : null;

    const semanticScene = (graph as any)._semanticScene;
    const semanticRegions = semanticScene?.regions;
    const semanticLens = semanticScene?.lens ?? st.semanticLensState;
    const showTextHints = !!st.localContext
      || (graph.settings?.semanticCardDensity ?? DEFAULT_SEMANTIC_CARD_DENSITY) !== 'nodes';
    if (st.activeMode === 'auto' && showTextHints && Array.isArray(semanticRegions)) {
      renderSemanticScene(pixi.semanticLayer, semanticRegions, {
        nodes,
        echoes: Array.isArray(semanticScene?.echoes) ? semanticScene.echoes : [],
        focusNodeId: st.localContext?.currentId || st.selNode || paneHoverId,
        localContext: st.localContext,
        accentColor: st.themeAccentColor,
        accentAltColor: st.themeAccentAltColor,
        zoom: pixi.viewport.scale.x,
        regionLabelBudget: semanticLens?.regionLabelBudget,
        echoBudget: semanticLens?.echoBudget,
      });
    } else {
      clearSemanticScene(pixi.semanticLayer);
    }

    // 有子节点的集合（用于折叠省略号判断）
    const hasChildrenSet = new Set<string>();
    for (const edge of structureProjection.edges) {
      if (edge._dyingAt || edge._structureMembership) continue;
      const source = typeof edge.source === 'object' ? edge.source?.id : edge.source;
      const target = typeof edge.target === 'object' ? edge.target?.id : edge.target;
      const from = graphNodeById.get(source), to = graphNodeById.get(target);
      if (source !== target && from && to && (to.headingLevel || 6) >= (from.headingLevel || 6)) hasChildrenSet.add(source);
    }

    // 聚焦邻居集（hover + 选中 并行，取并集）
    const focusNeighborIds = new Set<string>();
    const focusEdgeIndices = new Set<number>();
    let focusActive = false;

    function addFocusNode(nodeId: string) {
      focusNeighborIds.add(nodeId);
      structureProjection.edges.forEach((e, idx) => {
        const src = typeof e.source === 'object' ? e.source.id : e.source;
        const tgt = typeof e.target === 'object' ? e.target.id : e.target;
        if (src === nodeId) { focusNeighborIds.add(tgt); focusEdgeIndices.add(idx); }
        if (tgt === nodeId) { focusNeighborIds.add(src); focusEdgeIndices.add(idx); }
      });
    }
    if (st.focusMode && !st.localContext) {
      // 悬浮聚焦锁存到下一节点或点击节点外区域
      if (paneHoverId) {
        focusActive = true;
        addFocusNode(paneHoverId);
      }
      // 单击选中聚焦（与悬浮并行，不互斥）
      if (st.selNode) {
        focusActive = true;
        addFocusNode(st.selNode);
      }
      // 框选聚焦（与悬浮并行，不互斥）
      if (boxSelIds.size > 0) {
        focusActive = true;
        for (const sid of boxSelIds) addFocusNode(sid);
      }
    }
    if (owner.spaceFocusNodeIds?.length) {
      const fragmentIds = new Set(owner.spaceFocusNodeIds);
      focusActive = true;
      for (const id of fragmentIds) focusNeighborIds.add(id);
      structureProjection.edges.forEach((edge, index) => {
        const source = String(typeof edge.source === 'object' ? edge.source.id : edge.source);
        const target = String(typeof edge.target === 'object' ? edge.target.id : edge.target);
        if (fragmentIds.has(source) && fragmentIds.has(target)) focusEdgeIndices.add(index);
      });
    }
    if (st.localContext) {
      const memberIds = localContextMemberIds(st.localContext);
      focusActive = true;
      for (const id of memberIds) focusNeighborIds.add(id);
      const internalEdges = localContextInternalEdgeIndexes(graph, st.localContext);
      for (const index of internalEdges) focusEdgeIndices.add(index);
    }
    syncLocalContextNavigator(st);

    // 动画中的节点暂不视为隐藏（光晕、节点、连线保持一致）
    const animatingIds = new Set<string>();
    for (const n of nodes) {
      if ((n as any)._collapseAnim || (n as any)._expandAnim) animatingIds.add(n.id);
    }
    const hitHiddenNodes = animatingIds.size ? new Set(hiddenNodes) : hiddenNodes;
    const comparisonEnds = comparedRenderEdge && comparisonRow
      && !hitHiddenNodes.has(comparisonRow.sourceId) && !hitHiddenNodes.has(comparisonRow.targetId)
      && !comparedRenderEdge._dyingAt ? comparisonRow : undefined;
    const titlePriorities = st.activeMode === 'auto' && graph.settings?.semanticCardDensity !== 'full'
      ? semanticOverviewTitles(structureProjection.nodes, structureProjection.edges, {
        hidden: hitHiddenNodes, selected: st.selNode,
        width: pixi.viewport.screenWidth, height: pixi.viewport.screenHeight,
      }) : undefined;
    for (const aid of animatingIds) {
      if (!structureProjection.hiddenNodeIds.has(aid) && (!showOnlyMode || searchMatchIds.has(aid))) hiddenNodes.delete(aid);
    }
    const foldedLinks = isCardMode || st.localContextProjection ? []
      : collectFoldedLinks(structureProjection.edges, hierarchyFold.foldedOwners, hitHiddenNodes, modelEdgeForRender)
        .filter(link => link.originals.every(edge => !animatingIds.has(edgeEndpoint(edge.source)) && !animatingIds.has(edgeEndpoint(edge.target))));
    const foldedSelection = selectedFoldedRelation?.pane === owner && selectedFoldedRelation.graph === graph
      ? selectedFoldedRelation.key : undefined;
    const focusedFoldedLinks = new Set<string>();
    if (focusActive) for (const { edge, key } of foldedLinks) {
      const incident = edge.source === st.selNode || edge.target === st.selNode
        || edge.source === paneHoverId || edge.target === paneHoverId || key === foldedSelection;
      if (!incident) continue;
      focusedFoldedLinks.add(key);
      focusNeighborIds.add(edge.source);
      focusNeighborIds.add(edge.target);
    }

    // Dragged nodes snap on release. Fixed anchors follow their snapped coordinates.
    if (st.gridSnapEnabled || st.partialGridSnap) {
      for (const n of nodes) {
        if (n.id === st.draggingNode?.id || !st.gridSnapEnabled && !n.fixed) continue;
        const [sx, sy] = snapPosToGrid(n.x, n.y, st.gridSp);
        n.x = sx; n.y = sy;
        if (n.fx != null) n.fx = sx;
        if (n.fy != null) n.fy = sy;
      }
    }

    const now = performance.now();
    // --- 光晕层 ---
    if (st.glowAppearance) {
      const darkCanvas = isThemeDark(theme);
      const glowZoom = Math.max(0.45, pixi.viewport.scale.x);
      const minimumGlowSpread = (darkCanvas ? 11 : 13) / glowZoom;
      const falloff = (darkCanvas ? 42 : 30) / glowZoom;
      pixi.blobLayer.visible = true;
      let bg = pixi.blobLayerGfx;
      if (!bg || bg.destroyed) {
        bg = new Graphics();
        pixi.blobLayerGfx = bg;
        pixi.blobLayer.addChild(bg);
      }
      bg.clear();
      for (const n of nodes) {
        if (hiddenNodes.has(n.id) || expandedBoundaryIds.has(n.id)) continue;
        if (st.activeMode === 'auto' && (n as any)._semanticCard?.form !== 'node') continue;
        const nr = getNodeVisualRadius(n);
        const colorStr = resolveNodeColor(n);
        const color = parseInt((darkCanvas ? colorStr : darken(colorStr, 0.18)).replace('#', ''), 16);
        // 光晕跟随节点视觉动画同步过渡，使用与 pixi-nodes.ts applyNodeVisual 相同的公式
        const ca = (n as any)._collapseAnim;
        const ea = (n as any)._expandAnim;
        const baseGlowAlpha = (n.headingLevel || 6) <= 2 ? 0.18 : 0.13;
        let glowScale: number;
        let glowAlpha: number;
        if (ca) {
          const t = Math.min(1, Math.max(0, (now - ca.startTime) / ANIM_DURATION));
          const scaleT = Math.min(1, t / 0.65);
          if (scaleT < 0.15) {
            glowScale = 1 + (scaleT / 0.15) * 0.12;
          } else {
            const ts = (scaleT - 0.15) / 0.85;
            glowScale = 1.12 * (1 - ts * ts * ts);
            glowScale = Math.max(0.01, glowScale);
          }
          glowAlpha = baseGlowAlpha * Math.max(0, 1 - scaleT * scaleT);
        } else if (ea) {
          const t = Math.min(1, Math.max(0, (now - ea.startTime) / ANIM_DURATION));
          glowScale = Math.max(0.01, 1 - Math.pow(1 - t, 3));
          glowAlpha = baseGlowAlpha * t;
        } else {
          glowScale = 1;
          glowAlpha = baseGlowAlpha;
        }
        const r = (nr + Math.max(nr * 0.8, minimumGlowSpread) + falloff) * glowScale;
        const alpha = darkCanvas ? glowAlpha : Math.min(0.58, glowAlpha * 1.7);
        if (alpha > 0.01) {
          bg.rect(n.x - r, n.y - r, r * 2, r * 2)
            .fill({ texture: nodeGlowTexture, textureSpace: 'local', color, alpha });
        }
      }
    } else {
      const bg = pixi.blobLayerGfx;
      bg?.clear?.();
      pixi.blobLayer.visible = false;
    }

    // 同步折叠状态：graph node → sim node（确保 applyNodeVisual 读到正确值）
    for (const n of nodes) {
      const gn = graphNodeById.get(n.id);
      if (gn) n.collapsed = gn.collapsed || false;
    }

    // 先清理隐藏/不存在节点的 sprite（避免旧光晕残留）
    const aliveIds = new Set(nodes.map((n: any) => n.id));
    for (const [id, sprite] of nodeSprites) {
      if (!aliveIds.has(id) || expandedBoundaryIds.has(id) || (hiddenNodes.has(id) && !animatingIds.has(id))) {
        pixi.nodeLayer.removeChild(sprite.container);
        sprite.container.destroy({ children: true });
        nodeSprites.delete(id);
      }
    }

    // --- 节点 ---
    // 构建所有节点的显色映射（含隐藏节点，供连线渐变色用）
    const nodeColorMap = new Map<string, number>();
    for (const n of nodes) {
      const colorStr = resolveNodeColor(n);
      nodeColorMap.set(n.id, parseInt(colorStr.replace('#', ''), 16));
    }
    const zoom = pixi.viewport.scale.x;
    const zoomAlpha = st.activeMode === 'auto'
      ? semanticZoomProfile(zoom, semanticLens?.band).titleAlpha
      : Math.max(0, Math.min(1, (zoom - 0.3) / 0.15));
    for (const n of nodes) {
      if (hiddenNodes.has(n.id) || expandedBoundaryIds.has(n.id)) continue;
      const id = n.id;
      const displayLabel = resolveNodeDisplayLabel(n, graphNodeById);
      const graphNodeForVisual = graphNodeById.get(id) as any;
      if (st.index === focusedPaneIndex && !n._dying && graphNodeForVisual?.mediaType === 'image') {
        images.push({ live: n, node: graphNodeForVisual, title: displayLabel });
      }
      const collapseAnim = (n as any)._collapseAnim;
      const expandAnim = (n as any)._expandAnim;
      let collapseProgress = -1;
      let expandProgress = -1;

      // 折叠动画：原地消失（仅 scale + alpha）
      if (collapseAnim) {
        const elapsed = now - collapseAnim.startTime;
        collapseProgress = Math.min(1, Math.max(0, elapsed / ANIM_DURATION));
      }

      // 展开动画：原地生长（仅 scale + alpha）
      if (expandAnim) {
        const elapsed = now - expandAnim.startTime;
        expandProgress = Math.min(1, Math.max(0, elapsed / ANIM_DURATION));
      }

      const nodeRadius = getConfiguredNodeRadius(n);
      const baseNodeLabelSize = nodeTitleFontSize(nodeRadius);
      const cardViewScale = cardController?.getNodeViewScale(id) ?? 1;
      const nodeLabelSize = isCardMode
        ? getCardLabelSize(baseNodeLabelSize, cardViewScale)
        : baseNodeLabelSize;
      let sprite = nodeSprites.get(id);
      if (!sprite) {
        const colorStr = resolveNodeColor(n);
        const color = parseInt(colorStr.replace('#', ''), 16);
        sprite = createNodeSprite(id, displayLabel, n.x, n.y, nodeRadius, color, lblColor, nodeLabelSize);
        pixi.nodeLayer.addChild(sprite.container);
        nodeSprites.set(id, sprite);
      } else {
        updateNodePosition(sprite, n.x, n.y);
        sprite.label.text = displayLabel;
      }

      // 标签在缩放 0.3-0.45 区间淡入淡出，并与折叠/展开动画同步过渡
      sprite.radius = nodeRadius;
      // 折叠/展开动画中标签与节点同步淡入淡出
      let animLabelMult = 1;
      if (collapseProgress >= 0) animLabelMult = Math.max(0, 1 - collapseProgress * collapseProgress);
      else if (expandProgress >= 0) animLabelMult = Math.min(1, expandProgress);
      const labelAlpha = zoomAlpha * animLabelMult;
      sprite.label.visible = labelAlpha > 0;
      sprite.label.alpha = labelAlpha;

      // 组颜色
      const matchingGroups = (graph.groups || []).filter((g: any) => g.displayMode !== 'none' && g.nodeColorMode && g.nodeColorMode !== 'off' && isNodeInGroup(n, g));
      let gColor: number | undefined;
      let gEdgeOnly = false;
      if (matchingGroups.length === 1) {
        const gc = matchingGroups[0].nodeColor || matchingGroups[0].color;
        gColor = parseInt((gc || '#5B8FF9').replace('#', ''), 16);
        gEdgeOnly = matchingGroups[0].nodeColorMode === 'edge';
      }

      const colorStr = resolveNodeColor(n);
      const baseColor = parseInt(colorStr.replace('#', ''), 16);

      // 冲突节点饼状颜色
      const pieStrColors: string[] | undefined = (n as any)._pieColors;
      const pieColors: number[] | undefined = pieStrColors?.map(c => parseInt(c.replace('#', ''), 16));
      const nodeLabelSize2 = nodeLabelSize;

      if (printNodes && graphNodeForVisual && !n._dying && collapseProgress < 0) {
        const semantic = st.activeMode === 'auto' ? n._semanticCard : undefined;
        const groupColor = gColor === undefined ? undefined : '#' + gColor.toString(16).padStart(6, '0');
        printNodes.push({
          id: String(id), label: displayLabel, x: n.x, y: n.y,
          radius: semantic?.form === 'node' ? semantic.nodeRadius || nodeRadius : nodeRadius,
          color: gEdgeOnly ? colorStr : groupColor ?? colorStr,
          ring: gEdgeOnly ? groupColor : undefined,
          hollow: Boolean(st.fixedHollow && n.fixed),
          card: semantic?.form === 'card' ? { width: semantic.width, height: semantic.height } : undefined,
        });
      }

      if (overviewNodes && !n._dying && !graphNodeForVisual?._dying && Number.isFinite(n.x) && Number.isFinite(n.y)) {
        const color = gColor !== undefined && !gEdgeOnly ? `#${gColor.toString(16).padStart(6, '0')}` : colorStr;
        overviewNodes.push({ x: n.x, y: n.y, radius: nodeRadius, color });
        if (isStructureNode(graphNodeForVisual) && String(graphNodeForVisual.label ?? '').trim()) {
          landmarks.push({ id, x: n.x, y: n.y, name: displayLabel, priority: graphNodeForVisual.structure.memberIds.length });
        }
      }

      applyNodeVisual(sprite, baseColor, lblColor, nodeLabelSize2, {
        fontFamily: st.fontFamily,
        selected: n.id === (mobileLinkSource ?? st.selNode),
        edgeEndpoint: n.id === selectedSource || n.id === selectedTarget || pathTrace?.nodes.has(String(n.id))
          || n.id === comparisonEnds?.sourceId || n.id === comparisonEnds?.targetId
          || n.id === edgeEndpoint(foldedPeek?.path.relation.source) || n.id === edgeEndpoint(foldedPeek?.path.relation.target),
        routeStop: routeStopId === String(n.id) || pathTrace?.active === String(n.id),
        boxSelected: boxSelIds.has(id),
        searchMatch: searchMatchIds.has(id),
        fixed: n.fixed || false,
        fixedHollow: st.fixedHollow,
        collapsed: !!graphNodeForVisual?.collapsed,
        hasChildren: hasChildrenSet.has(id),
        inFocus: (!focusActive || focusNeighborIds.has(id) || routeStopId === String(n.id)
          || n.id === comparisonEnds?.sourceId || n.id === comparisonEnds?.targetId) && (!showOnlyMode || searchMatchIds.has(id)),
        isNew: (n as any)._isNew === true,
        dying: (n as any)._dying != null,
        collapsing: collapseProgress >= 0 ? collapseProgress : null,
        expanding: expandProgress >= 0 ? expandProgress : null,
        accentColor: st.themeAccentColor,
        accentAltColor: st.themeAccentAltColor,
        groupColor: gColor,
        groupEdgeOnly: gEdgeOnly,
        pieColors,
        mediaType: graphNodeForVisual?.mediaType || n.mediaType || undefined,
        surfaceColor,
        vaultResourceKind: graphNodeForVisual?.sourceRef?.kind || n.sourceRef?.kind || (n as any).vaultRole || undefined,
        resourceReferenceKind: graphNodeForVisual?.resourceRef?.kind || n.resourceRef?.kind || undefined,
        resourceReferenceStatus: graphNodeForVisual?._resourceReferenceStatus || n._resourceReferenceStatus || undefined,
        resourceReferencePreview: graphNodeForVisual?._resourceReferencePreview || n._resourceReferencePreview
          || graphNodeForVisual?.resourceRef?.excerpt?.text || n.resourceRef?.excerpt?.text || undefined,
        spaceReferenceKind: graphNodeForVisual?.spaceRef?.kind || n.spaceRef?.kind || undefined,
        spaceReferenceStatus: graphNodeForVisual?._spaceReferenceStatus || n._spaceReferenceStatus || undefined,
        spaceReferencePreview: graphNodeForVisual?._spaceReferencePreview || n._spaceReferencePreview || undefined,
        spaceReferenceMiniMap: graphNodeForVisual?._spaceReferenceMiniMap || n._spaceReferenceMiniMap || undefined,
        localContextProxy: isCrossSpaceProxyNode(graphNodeForVisual || n),
        mediaExpanded: isExpanded(n.id, pixi),
        mediaUrl: n.mediaUrl || undefined,
        hyperlink: n.hyperlink || undefined,
        structureMemberCount: isStructureNode(n) ? n.structure.memberIds.length : undefined,
        semanticCard: st.activeMode === 'auto' ? (n as any)._semanticCard : undefined,
        semanticZoom: st.activeMode === 'auto' ? pixi.viewport.scale.x : undefined,
        semanticTitlePriority: titlePriorities?.get(id),
        semanticTransitionAlpha: st.activeMode === 'auto' ? animLabelMult : undefined,
      });
      if (displayLabel.includes('$') || sprite.formulaTitleBounds) {
        syncNodeTitleMath(pixi, sprite, displayLabel, theme.labelColor,
          st.activeMode === 'auto' ? n._semanticCard?.formulaTitle : undefined);
      }
      if ((n as any)._isNew) (n as any)._isNew = false;

    }

    // 以实际绘制的连线索引计算折叠、分组隐藏与动画透明度。
    const cardHiddenEdgeIndices = isCardMode ? new Set(st.layout.hiddenEdgeIndices(structureProjection.edges)) : null;
    const renderEdgesWithIndexes = structureProjection.edges.flatMap((edge: any, projectionIndex: number) =>
      edge._structureMembership && !isCardMode ? [] : [{ edge, projectionIndex }],
    );
    const renderEdges = renderEdgesWithIndexes.map(item => item.edge);
    const foldedForRender = new Map<number, FoldedLink>();
    let selectedFoldedIndex: number | undefined;
    for (const link of foldedLinks) {
      if (link.key === foldedPeek?.foldKey) continue;
      if (link.key === foldedSelection) {
        selectedFoldedIndex = renderEdges.length;
        if (link.originals.length > 1) link.edge.label = `${link.originals.length} 条关系`;
      }
      foldedForRender.set(renderEdges.length, link);
      renderEdges.push(link.edge);
    }
    const edgeGraph = { ...graph, edges: renderEdges };
    const collapsedEdgeIndices = new Set<number>();
    const hitHiddenEdges = new Set<object>();
    const collapseEdgeFade = new Map<number, number>();
    const nodeAnimationById = new Map<string, any>(
      nodes.filter((node: any) => animatingIds.has(node.id)).map((node: any) => [node.id, node]),
    );
    const edgeEndpointAlpha = (node: any) => {
      const animation = node?._collapseAnim ?? node?._expandAnim;
      if (!animation) return 1;
      return hierarchyNodeAppearance(node._collapseAnim ? 'collapse' : 'expand', (now - animation.startTime) / ANIM_DURATION).alpha;
    };
    renderEdgesWithIndexes.forEach(({ edge, projectionIndex }, renderIndex) => {
      const source = typeof edge.source === 'object' ? edge.source?.id : edge.source;
      const target = typeof edge.target === 'object' ? edge.target?.id : edge.target;
      if (hierarchyFold.hidden.has(source) || hierarchyFold.hidden.has(target)) {
        const original = modelEdgeForRender(edge);
        if (original) hitHiddenEdges.add(original);
      }
      const sourceNode = graphNodeById.get(source);
      const targetNode = graphNodeById.get(target);
      const sourceAnim = nodeAnimationById.get(source), targetAnim = nodeAnimationById.get(target);
      const foldedBranch = !edge._structureMembership && source !== target && sourceNode?.collapsed
        && (targetNode?.headingLevel || 6) >= (sourceNode.headingLevel || 6);
      const hiddenInCardLayout = cardHiddenEdgeIndices?.has(projectionIndex);
      if (hiddenInCardLayout || foldedBranch) {
        const original = !st.structureView && edge._originalIndex !== undefined ? graph.edges[edge._originalIndex] : edge;
        if (original) hitHiddenEdges.add(original);
      }
      if (hiddenInCardLayout || (foldedBranch && !sourceAnim?._collapseAnim && !targetAnim?._collapseAnim)) {
        collapsedEdgeIndices.add(renderIndex);
        return;
      }
      const alpha = Math.min(edgeEndpointAlpha(sourceAnim), edgeEndpointAlpha(targetAnim));
      if (alpha < 1) collapseEdgeFade.set(renderIndex, alpha);
    });
    const boxEdges = paneBoxSelection.get(st.index === PANE_LEFT ? pane0 as unknown as PaneState : st)?.().edges;
    const boxSelectedEdgeIndices = boxEdges && new Set(renderEdges.flatMap((edge, index) => {
      const original = edge._originalIndex === undefined ? edge : graph.edges[edge._originalIndex];
      return boxEdges.has(original) ? [index] : [];
    }));
    const renderFocusEdgeIndices = focusActive
      ? new Set(renderEdgesWithIndexes.flatMap((item, renderIndex) => focusEdgeIndices.has(item.projectionIndex) ? [renderIndex] : []))
      : undefined;
    if (renderFocusEdgeIndices) for (const [index, link] of foldedForRender) {
      if (focusedFoldedLinks.has(link.key)) renderFocusEdgeIndices.add(index);
    }
    const edgeRenderNodes = expandedBoundaryIds.size === 0
      ? nodes
      : nodes
        .filter((node: any) => !expandedBoundaryIds.has(node.id))
        .concat(paneStructureBoundaryEndpoints(st));
    function* edgeObstacles(): Iterable<EdgeObstacle> {
      for (const node of nodes) {
        if (hiddenNodes.has(node.id) || expandedBoundaryIds.has(node.id) || node._dying
          || !Number.isFinite(node.x) || !Number.isFinite(node.y)) continue;
        const card = st.activeMode === 'auto' ? (node as any)._semanticCard : undefined;
        const radius = getNodeVisualRadius(node);
        const w = card?.form === 'card' ? card.width / 2 : radius;
        const h = card?.form === 'card' ? card.height / 2 : radius;
        const nodeId = String(node.id);
        yield { nodeId, kind: 'body', left: node.x - w, right: node.x + w, top: node.y - h, bottom: node.y + h };
        const title = renderedNodeTitleHitBounds(nodeSprites.get(node.id), pixi.viewport);
        if (title) yield { ...title, nodeId, kind: 'title' };
      }
      for (const [id, { headerRect }] of st.structureBoundaryShapes) {
        if (hiddenNodes.has(id)) continue;
        yield { nodeId: id, kind: 'title', left: headerRect.minX, right: headerRect.maxX,
          top: headerRect.minY, bottom: headerRect.maxY };
      }
    }
    const comparisonIndex = comparedRenderEdge && comparisonEnds ? renderEdges.indexOf(comparedRenderEdge) : -1;
    const edgeRoutes = updateEdges(pixi.edgeLayer, edgeGraph, edgeRenderNodes, {
      hiddenNodes,
      neighborComparison: comparisonIndex >= 0 ? { index: comparisonIndex, color: theme.accentColor ?? theme.labelColor } : undefined,
      focusNeighborIds: focusActive ? focusNeighborIds : undefined,
      focusEdgeIndices: renderFocusEdgeIndices,
      pathFocusEdgeIndices: pathTrace?.paths.length && !pathTrace.picking
        ? new Set(renderEdges.flatMap((edge, index) => pathTrace.edges.has(modelEdgeForRender(edge)) ? [index] : []))
        : undefined,
      pathComparison: pathTrace?.comparing && pathTrace.comparison ? {
        colors: graphPathColors(st.graphTheme),
        active: pathTrace.route === 0 ? 'first' : 'second',
        bands: new Map(renderEdges.flatMap((edge, index) => {
          const band = pathTrace.comparison?.bands.get(modelEdgeForRender(edge));
          return band ? [[index, band] as const] : [];
        })),
      } : undefined,
      collapsedEdgeIndices: collapsedEdgeIndices.size > 0 ? collapsedEdgeIndices : undefined,
      collapseEdgeFade: collapseEdgeFade.size > 0 ? collapseEdgeFade : undefined,
      selectedEdgeIndex: selectedFoldedIndex ?? (selectedRenderedEdge ? renderEdges.indexOf(selectedRenderedEdge) : null),
      foldedLinks: foldedForRender,
      editingEdgeIndex: editingEdge ? renderEdges.findIndex(edge => modelEdgeForRender(edge) === editingEdge) : undefined,
      boxSelectedEdgeIndices: boxSelectedEdgeIndices ?? undefined,
      nodeColorMap: (st.edgeColorGradient || st.edgeWidthByLevel) ? nodeColorMap : undefined,
      edgeColorGradient: st.edgeColorGradient,
      edgeWidthByLevel: st.edgeWidthByLevel,
      semanticMode: st.activeMode === 'auto',
      darkTheme: isDarkTheme,
      semanticColors: theme.edgeColors,
      labelColor: theme.labelColor,
      fontFamily: st.fontFamily,
      edgeObstacles,
      treeMode: st.activeMode === 'tree',
      semanticZoom: pixi.viewport.scale.x,
      semanticFocusNodeId: st.localContext?.currentId || st.selNode || null,
      routeFocusNodeId: routeStopId,
      semanticLabelBudget: semanticLens?.edgeLabelBudget,
    });
    const edgeGeometry = new Map<GraphEdge, RenderedEdgeGeometry>();
    const foldedGeometry = new Map<string, RenderedFoldedLink>();
    for (const [index, geometry] of edgeRoutes) {
      const folded = foldedForRender.get(index);
      if (folded) { foldedGeometry.set(folded.key, { ...folded, geometry }); continue; }
      const edge = modelEdgeForRender(renderEdges[index]);
      if (edge && !edge._dyingAt && !edge._structureMembership && !hitHiddenEdges.has(edge)) edgeGeometry.set(edge, geometry);
    }
    if (!previewPositions) canvasHitVisibility.set(pixi, { graph, hiddenNodes: hitHiddenNodes, hiddenEdges: hitHiddenEdges, edgeGeometry, foldedLinks: foldedGeometry });
    if (st.index === focusedPaneIndex) canvasImageScenes.set(pixi, { graph, nodes, sprites: nodeSprites, images });
    if (overviewNodes) {
      for (const [id, shape] of st.structureBoundaryShapes) {
        const structure = graphNodeById.get(id);
        if (isStructureNode(structure) && !hiddenNodes.has(id) && String(structure.label ?? '').trim()) {
          landmarks.push({ id, ...shape.center, name: resolveNodeDisplayLabel(structure, graphNodeById), priority: structure.structure.memberIds.length });
        }
      }
      if (overviewOwner?.layers !== pixi) {
        overviewDock.disconnect();
        overviewDock.observe(pixi.app.canvas);
        overviewDock.observe(editCtx.editPanel);
        positionOverview(pixi);
      }
      if (overviewOwner && !overviewOwnerIsCurrent(overviewOwner)) clearOverviewTravel();
      const mapOwner = overviewOwner = { pane: owner, layers: pixi, graph, file: paneLoadedTab(st), mode: st.activeMode, load: paneGraphLoads.get(owner) };
      const viewpointDocument = overviewViewpointDocument(mapOwner);
      const splitTarget = overviewSplitTarget(mapOwner);
      const viewpoints = readOverviewViewpoints(viewpointDocument?.settings?.overviewViewpoints).map(point => {
        const anchorId = point.anchor?.nodeId;
        if (!anchorId) return point;
        overviewPositions ??= new Map(nodes.map((node: any) => [node.id, node]));
        const node = graphNodeById.get(anchorId);
        const position = overviewAnchorPosition(mapOwner, anchorId, node, overviewPositions);
        return position ? { ...resolveOverviewViewpoint(point, position),
          anchorName: overviewViewpointName(resolveNodeDisplayLabel(node, graphNodeById)) || '未命名节点' } : point;
      });
      overview.present({ owner: mapOwner, nodes: overviewNodes, landmarks,
        routes: [...edgeGeometry.values(), ...[...foldedGeometry.values()].map(link => link.geometry)].map(item => item.route), paper: theme.canvasBackground,
        edgeColor: theme.edgeColors?.explicit ?? theme.gridColor ?? theme.labelColor, fontFamily: st.fontFamily, viewpointDocument,
        viewpoints,
        viewpointSplit: splitTarget ? { label: panePickName(splitTarget.index), busy: splitPending || Boolean(overviewPeek) } : undefined,
        canEditViewpoints: canEditOverviewViewpoints(mapOwner) }, overviewCamera(pixi), pixi.viewport.scale.x, getOverviewComparison(mapOwner));
      if (overviewPeek || overviewReturn) syncOverviewOrigin();
    }
    // 连线模式 / 右键拖拽连线：从源节点到光标的实时贝塞尔预览线
    const dragLink = sharedState.rightDragLink;
    const previewSrc = (st.linkMode && st.linkSrc) ? st.linkSrc : dragLink?.sourceId;
    const previewX = (st.linkMode && st.linkSrc) ? st.linkCursorX : dragLink?.x ?? 0;
    const previewY = (st.linkMode && st.linkSrc) ? st.linkCursorY : dragLink?.y ?? 0;
    if (previewSrc) {
      const srcNode = nodes.find((n: any) => n.id === previewSrc);
      if (srcNode && (previewX !== 0 || previewY !== 0)) {
        let lg = (pixi.edgeLayer as any)._linkGfx;
        if (!lg || lg.destroyed) {
          lg = new Graphics();
          (pixi.edgeLayer as any)._linkGfx = lg;
        }
        pixi.edgeLayer.addChild(lg);
        lg.clear();
        // 贝塞尔曲线预览
        const midX = (srcNode.x + previewX) / 2;
        const midY = (srcNode.y + previewY) / 2;
        const cpX = midX + (previewY - srcNode.y) * 0.15;
        const cpY = midY - (previewX - srcNode.x) * 0.15;
        lg.moveTo(srcNode.x, srcNode.y)
          .quadraticCurveTo(cpX, cpY, previewX, previewY)
          .stroke({ color: st.themeAccentColor, width: 2, alpha: 0.5 });
        // 端点头
        lg.circle(previewX, previewY, 3).fill({ color: st.themeAccentColor, alpha: 0.6 });
        // 虚线引导
        const dashLen = 4, gapLen = 4;
        const dx = previewX - srcNode.x, dy = previewY - srcNode.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len > 1) {
          const ux = dx / len, uy = dy / len;
          let drawn = 0; let on = false;
          while (drawn < len) {
            const seg = on ? Math.min(dashLen, len - drawn) : Math.min(gapLen, len - drawn);
            const sx = srcNode.x + ux * drawn;
            const sy = srcNode.y + uy * drawn;
            drawn += seg;
            const ex = srcNode.x + ux * drawn;
            const ey = srcNode.y + uy * drawn;
            if (on) lg.moveTo(sx, sy).lineTo(ex, ey);
            on = !on;
          }
          lg.stroke({ color: 0xffffff, width: 1, alpha: 0.12 });
        }
      }
    } else if ((pixi.edgeLayer as any)._linkGfx) {
      const linkGfx = (pixi.edgeLayer as any)._linkGfx;
      if (!linkGfx.destroyed) linkGfx.clear();
      else (pixi.edgeLayer as any)._linkGfx = null;
    }
    // 分类布局矩形框
    if ((st.activeMode === 'category' || st.activeMode === 'fullcat') && (graph as any)._categoryBoxes) {
      const boxes = (graph as any)._categoryBoxes;
      let cg = (pixi.groupLayer as any)._catGfx;
      if (!cg || cg.destroyed) {
        cg = new Graphics();
        (pixi.groupLayer as any)._catGfx = cg;
        pixi.groupLayer.addChild(cg);
      }
      cg.clear();
      // 清除旧标签
      const oldLabels = (pixi.groupLayer as any)._catLabels as any[];
      if (oldLabels) { for (const t of oldLabels) { t.visible = false; pixi.groupLayer.removeChild(t); } }
      const catLabels: any[] = [];
      for (const b of boxes) {
        const sp = st.gridSp || 30;
        const sx = st.gridSnapEnabled ? Math.round(b.x / sp) * sp : b.x;
        const sy = st.gridSnapEnabled ? Math.round(b.y / sp) * sp : b.y;
        const sw = st.gridSnapEnabled ? Math.max(sp, Math.round((b.x + b.w) / sp) * sp - sx) : b.w;
        const sh = st.gridSnapEnabled ? Math.max(sp, Math.round((b.y + b.h) / sp) * sp - sy) : b.h;
        cg.rect(sx, sy, sw, sh)
          .fill({ color: parseInt(b.color.replace('#', ''), 16), alpha: 0.08 })
          .stroke({ color: parseInt(b.color.replace('#', ''), 16), width: 2, alpha: 0.4 });
        // 分类标签
        if (b.label) {
          const lbl = new Text({ text: b.label, resolution: 2, style: { fontSize: 13, fill: b.color, fontFamily: 'system-ui, -apple-system, sans-serif', fontWeight: '600' } as any });
          lbl.anchor.set(0.5, 0); lbl.position.set(sx + sw / 2, sy - 18); lbl.alpha = 0.55;
          catLabels.push(lbl); pixi.groupLayer.addChild(lbl);
        }
        if (!cg.parent) pixi.groupLayer.addChild(cg);
      }
      (pixi.groupLayer as any)._catLabels = catLabels;
    } else {
      const cg = (pixi.groupLayer as any)._catGfx;
      if (cg) { if (!cg.destroyed) { cg.clear(); pixi.groupLayer.removeChild(cg); } (pixi.groupLayer as any)._catGfx = null; }
      const oldLabels2 = (pixi.groupLayer as any)._catLabels as any[];
      if (oldLabels2) { for (const t of oldLabels2) { t.visible = false; pixi.groupLayer.removeChild(t); } (pixi.groupLayer as any)._catLabels = null; }
      // 卡片模式/分类模式下跳过集合渲染（卡片层已处理）
      if (st.activeMode !== 'cardgrid' && st.activeMode !== 'category' && st.activeMode !== 'fullcat') {
        updateGroups(pixi.groupLayer, graph, nodes.filter((n: any) => !hiddenNodes.has(n.id)), st.showGLabels, st.glMin, st.glMax, { enabled: st.gridSnapEnabled, spacing: st.gridSp });
      }
    }
    // 卡片网格渲染（卡片布局 / 分类 / 全分类）
    if (isCardMode && st.layout.current) {
      st.layout.render(st.themeAccentColor);
    } else if (!isCardMode) {
      clearCards(pixi.cardLayer);
    }
    // 多媒体覆盖层：跟随节点 + 缩放（跳过隐藏节点）
    for (const n of nodes) {
      if (hiddenNodes.has(n.id)) continue;
      if (n.mediaType && isExpanded(n.id, pixi)) {
        const vp = pixi.viewport;
        const scale = vp.scale.x;
        const sp = vp.toScreen(n.x, n.y);
        const rect = pixi.app.canvas.getBoundingClientRect();
        positionMedia(n.id, () => ({
          x: rect.left + sp.x, y: rect.top + sp.y, radius: getNodeVisualRadius(n) * scale, scale,
        }), pixi);
      }
    }
    lastSemanticViewportZoom.set(pixi, pixi.viewport.scale.x);
    lastSceneZoom.set(pixi, pixi.viewport.scale.x);
    updateGwGh();
    // 网格用 canvas 实际 CSS 尺寸
    const cw = pixi.app.canvas.clientWidth;
    const ch = pixi.app.canvas.clientHeight;
    const transform = { x: pixi.viewport.x, y: pixi.viewport.y, k: pixi.viewport.scale.x };
    updateNodeViewportCulling(nodeSprites.values(), cw, ch, transform);
    updateGrid(pixi.gridLayer, cw, ch, {
      gridVis: st.gridVis, gridMode: st.gridMode, axisVis: st.axisVis, axisTicks: st.axisTicks, gridSp: st.gridSp, gridWidth: st.gridWidth,
      color: parseInt((theme.gridColor ?? '#888888').slice(1), 16),
      nodes,
      transform,
      dragX: st.draggingNode?.x ?? null,
      dragY: st.draggingNode?.y ?? null,
    });
    drawGraphDraft(pixi, graph, nodes, lblColor, st.themeAccentColor, renderEdges, edgeRoutes);
    if (foldedPeek) {
      const { path } = foldedPeek;
      const positions = new Map(edgeRenderNodes.map((node: GraphData['nodes'][number]) => [node.id, node]));
      renderFoldedRelationView(pixi, graph, path, [...path.nodeIds].map(id => positions.get(id) ?? graphNodeById.get(id)).filter(Boolean), {
        semantic: st.activeMode === 'auto', dark: isDarkTheme, labelColor: theme.labelColor,
        fontFamily: st.fontFamily, labelSize: st.labelSize, accent: st.themeAccentColor, secondaryAccent: st.themeAccentAltColor,
        paper: surfaceColor, edgeColors: theme.edgeColors, fixedHollow: st.fixedHollow,
        color: resolveNodeColor, label: node => resolveNodeDisplayLabel(node, graphNodeById),
      });
    } else hideFoldedRelationView(pixi);
    if (printRequest && printNodes) {
      const printEdges: GraphPrintEdge[] = [];
      for (const [index, { route, clearance, color }] of edgeRoutes) {
        const edge = renderEdges[index];
        // A collapsed structure can reroute a hidden member's connection to its boundary.
        if (edge._structureMembership || edge._originalIndex !== undefined || edge._dyingAt
          || (printRequest.retake && foldedForRender.has(index))) continue;
        const source = String(typeof edge.source === 'object' ? edge.source?.id : edge.source);
        const target = String(typeof edge.target === 'object' ? edge.target?.id : edge.target);
        printEdges.push({ source, target, label: String(edge.label ?? ''), color, route, clearance,
          lineStyle: edge._conflict ? 'dot' : edge.lineStyle, arrow: Boolean(edge.arrow) });
      }
      const scene = { nodes: printNodes, edges: printEdges,
        palette: { paper: theme.canvasBackground, ink: theme.labelColor, accent: accentHex }, fontFamily: st.fontFamily,
      };
      if (printRequest.retake && printRequest.ids) {
        const current = planGraphPrintRetake(scene, printRequest.ids);
        printRequest.scene = current.scene;
        printRequest.retained = current.retained;
      } else {
        printRequest.scene = cropGraphPrintScene(scene,
          printRequest.ids ? { ids: printRequest.ids } : { viewport: pixi.viewport.getVisibleBounds() });
      }
      for (const node of printRequest.scene.nodes) {
        const sprite = nodeSprites.get(node.id);
        if (sprite?.formulaTitleBounds) node.formula = snapshotNodeTitleMath(pixi, sprite);
      }
    }
    // 选中节点的内容预览让位于悬停预览。
    if (st.index === focusedPaneIndex) {
      const selCount = boxSelIds.size;
      const parts = [`${graph.nodes.length} 节点 | ${graph.edges.length} 连线`];
      if (st.search) parts.push(`匹配: ${searchMatchIds.size}`);
      if (selCount > 0) parts.push(`选中: ${selCount}`);
      if (sharedState.focusMode) parts.push('聚焦');
      if (st.linkMode) parts.push('连线中');
      statsSummary.data = parts.join(' | ') + ' | ';
      statsZoom.data = `${pixi.viewport.scale.x.toFixed(1)}x`;
      statsPane.data = st.index === PANE_LEFT ? ' | [左]' : ' | [右]';
      const manual = manualNotePreview?.pane === owner ? manualNotePreview : null;
      const selected = st.selNode ? graphNodeById.get(st.selNode) : undefined;
      if (manual && (manual.node !== selected || st.linkMode || inlineNodeTitle.isActive())) closeManualNotePreview();
      const reading = manualNotePreview?.pane === owner && manualNotePreview.node === selected;
      const pointerOnNode = sharedState.hoverCanvas === pixi.app.canvas && sharedState.hoverNodeId;
      if (reading || (st.selectedTooltip && st.selNode && !pointerOnNode && !inlineNodeTitle.isActive())) {
        const sn = nodes.find((n: any) => n.id === st.selNode);
        const gn = selected;
        const archivedText = reading ? manual?.archivedText : undefined;
        const note = archivedText ?? gn?.note;
        if (gn && sn && note && (archivedText || note.trim())) {
          const point = pixi.viewport.toScreen(sn.x, sn.y);
          const canvas = pixi.app.canvas.getBoundingClientRect();
          const radius = sn._semanticCard?.form === 'card' ? sn._semanticCard.width / 2 : getNodeVisualRadius(sn);
          const scale = pixi.viewport.scale.x;
          const readingArea = reading && manual
            ? manualNodeNoteArea(canvas, canvas.top + point.y, manual.opener?.parentElement ?? null)
            : canvas;
          const halfHeight = (sn._semanticCard?.form === 'card' ? sn._semanticCard.height / 2 : radius) * scale;
          const title = archivedText ? '原文摘录 · 来源未连接' : gn.label ?? '';
          const shown = selectedNotePreview.show(title, note, canvas.left + point.x, canvas.top + point.y, radius * scale, readingArea,
            reading && !archivedText ? () => noteEditSessionForPane(owner, gn.id) : undefined,
            reading ? { halfHeight, dismiss: closeManualNotePreview } : undefined);
          if (!shown && reading) closeManualNotePreview();
        } else {
          if (reading) closeManualNotePreview();
          selectedNotePreview.hide();
        }
      } else selectedNotePreview.hide();
    }
    // 节点固定动画自保持：即使模拟停止也继续渲染直到过渡完成
    let hasFixedAnim = false;
    for (const [, sprite] of nodeSprites) {
      if ((sprite as any)._fixedAnimRaf) { hasFixedAnim = true; break; }
    }
    if (hasFixedAnim && ((renderPane as any)._lastAnimFrame !== frameCount)) {
      (renderPane as any)._lastAnimFrame = frameCount;
      requestAnimationFrame(() => sharedState.directDraw?.());
    }
    } catch (e) { console.error('pixiDraw error:', e); }
  
}
  // 帧计数器用于降频和非聚焦优化
  let frameCount = 0;
  // 左窗格预分配 state（复用对象，避免每帧 GC）
  const pane0St = {
    index: 0, activeTab: '', openTabs: [] as string[], dirtyTabs: new Set<string>(),
    layout: pane0Layout,
    pixi: null as any, canvasContainer: null as any,
    nodeSprites: null as any, readyToDraw: false, textViewActive: false, get simManager() { return simManager; },
    _lastDragNodeId: null, searchMatchIndex: -1, lastSearchTerm: "",
    searchDebounceTimer: null, currentAnimationCancel: null,
    savedFixedNodes: [] as any[], savedGroupModes: [] as any[], layouts: [] as any[],
    updateInfoRef: { current: () => {} }, updateSelectsRef: { current: () => {} },
    saveTimeout: null,
  } as PaneState;
  const pane0Draw = () => {
    if (pane0St.textViewActive) return;
    // 刷新动态属性（引用型直接赋，不改对象结构）
    const s = pane0St;
    s.canvasContainer = pixiContainer;
    s.graph = graph; s.selNode = selNode; s.selEdge = selEdge; s.selGroup = selGroup;
    s.linkDist = linkDist; s.labelSize = labelSize; s.charge = charge; s.linkStr = linkStr;
    s.collideR = collideR; s.centerS = centerS; s.groupBound = groupBound;
    s.heatingTime = heatingTime; s.alphaTarget = alphaTarget;
    s.editPanelOpacity = editPanelOpacity; s.useRAFL = useRAFL;
    s.nodeExpand = nodeExpand; s.lineExpand = lineExpand;
    s.showGLabels = showGLabels; s.glMin = glMin; s.glMax = glMax;
    s.gridVis = gridVis; s.gridMode = gridMode; s.axisVis = axisVis;
    s.axisTicks = axisTicks; s.gridSp = gridSp; s.gridWidth = gridWidth;
    s.ar = ar; s.graphTheme = graphTheme; s.focusMode = focusMode;
    (s as any).selectedTooltip = selectedTooltip;
    s.centerMode = centerMode ?? false;
    s.glowAppearance = glowAppearance; s.categoryLayout = categoryLayout;
    s.layoutMode = layoutMode; s.gridSnapEnabled = gridSnapEnabled;
    s.partialGridSnap = partialGridSnap; s.nodeColorStyle = nodeColorStyle;
    s.fixedHollow = fixedHollow; s.fontFamily = fontFamily;
    s.edgeColorGradient = edgeColorGradient; s.edgeWidthByLevel = edgeWidthByLevel;
    s.cardBorderStyle = cardBorderStyle;
    s.draggingNode = draggingNode; s.wasDragged = wasDragged;
    s.search = search; s.sField = sField; s.sDisplayMode = sDisplayMode; s.sMatchMode = sMatchMode;
    s.linkMode = linkMode; s.linkSrc = linkSrc;
    s.linkCursorX = linkCursorX; s.linkCursorY = linkCursorY;
    s.defArrow = defArrow;
    s.themeAccentColor = _pane0AccentColor; s.themeAccentAltColor = _pane0AccentAltColor;
    s.treeMode = treeMode; s.categoryMode = categoryMode;
    s.fullCatMode = fullCatMode; s.activeMode = activeMode;
    s.gw = gw; s.gh = gh; s.undoManager = undoManager;
    s.structureView = pane0.structureView;
    s.structureController = pane0.structureController;
    s.structurePath = [...pane0.structurePath];
    s.structureBoundaryShapes = pane0.structureBoundaryShapes;
    s.hoverStructureId = pane0.hoverStructureId;
    s.localContext = pane0.localContext;
    s.localContextNavigator = pane0.localContextNavigator;
    s.localContextProjection = pane0.localContextProjection;
    s.semanticLensState = pane0.semanticLensState;
    renderPane(pixi!, scopedPaneGraph(s), scopedPaneSimulationManager(s), nodeSprites, s);
    pane0.hoverStructureId = s.hoverStructureId;
  };

  function pixiDrawPane1() {
    // 现在通过 draw() 里的状态快照换入机制统一绘制，两个窗格能力平等
    draw();
  }

  const changedReferencePanes = new WeakSet<PaneState>();
  const drawExtraPanes = () => {
    for (let i = 0; i < extraPanes.length; i++) {
      const px = extraPixis[i]; const pi = extraPanes[i]; const sm = extraSims[i];
      if (!px || !sm || pi.textViewActive) continue;
      // 与聚焦窗格共享 sim → 每帧渲染，不降频不跳过；结构内部 sim 始终 pane 私有。
      const effectiveSM = scopedPaneSimulationManager(pi);
      const focusedEffectiveSM = focusedPaneIndex === PANE_LEFT
        ? scopedPaneSimulationManager(pane0 as unknown as PaneState)
        : scopedPaneSimulationManager(extraPanes[focusedPaneIndex - 1]);
      const isShared = (focusedPaneIndex !== i + 1) && (effectiveSM === focusedEffectiveSM);
      // Card layouts animate through their pane-owned controller, while the
      // compatibility graph simulation deliberately stays static. Do not use
      // that facade's alpha to suppress the frames requested by the controller.
      const hasPaneOwnedMotion = coordinateLayoutModes.has(pi.activeMode);
      const needsUpdate = changedReferencePanes.has(pi) || hasPaneOwnedMotion || isShared || focusedPaneIndex === i + 1;
      if (!needsUpdate && frameCount % 4 !== 0) continue;
      const s = effectiveSM.getSim();
      if (!needsUpdate && s && s.alpha() < 0.01) continue;
      renderPane(px!, scopedPaneGraph(pi), scopedPaneSimulationManager(pi), extraSprites[i], pi);
      changedReferencePanes.delete(pi);
    }
  };
  const renderPixiFrames = () => {
    syncExpandedNodeTitle();
    pixi?.app.render();
    for (const px of extraPixis) px?.app.render();
  };
  sharedState.directDraw = () => { frameCount++; pane0Draw(); drawExtraPanes(); renderPixiFrames(); syncCanvasImages(focusedPaneState()); };
  let drawPending = false;
  let scheduleNameRender: () => void = () => {};
  let beforeRafDraw: (() => void) | null = null;
  const rafDraw = (beforeDraw?: () => void) => {
    if (beforeDraw) beforeRafDraw = beforeDraw;
    if (drawPending) return;
    drawPending = true;
    requestAnimationFrame(() => {
      drawPending = false;
      const pendingWork = beforeRafDraw;
      beforeRafDraw = null;
      pendingWork?.();
      frameCount++;
      pane0Draw();
      drawExtraPanes();
      renderPixiFrames();
    });
  };
  scheduleNameRender = () => rafDraw(() => _syncGraphToOtherPanes_impl?.(false));
  // The viewport transforms the existing scene. Grid and zoom details only
  // need work in the panes whose cameras moved.
  let viewportFrame: number | null = null;
  const dirtyViewports = new Set<PaneState>();
  const drawViewport = (pane: PaneState) => {
    dirtyViewports.add(pane);
    if (viewportFrame !== null) return;
    viewportFrame = requestAnimationFrame(() => {
      viewportFrame = null;
      const moved = [...dirtyViewports];
      dirtyViewports.clear();
      for (const owner of moved) {
        const layers = panePixi(owner);
        if (!layers || owner.textViewActive || (owner.index !== PANE_LEFT && !extraPanes.includes(owner))) continue;
        const { clientWidth: width, clientHeight: height } = layers.app.canvas;
        if (!width || !height) continue;
        const { x, y, scale } = layers.viewport;
        const zoom = scale.x;
        const sprites = owner.index === PANE_LEFT ? nodeSprites : extraSprites[owner.index - 1];
        const transform = { k: zoom, x, y };
        if (lastSemanticViewportZoom.get(layers) !== zoom) {
          updateSemanticBodiesForViewport(sprites?.values() ?? [], zoom);
          lastSemanticViewportZoom.set(layers, zoom);
          if (owner.index === focusedPaneIndex) statsZoom.data = `${zoom.toFixed(1)}x`;
        }
        const nodes = owner.gridVis && owner.gridMode === 'dot'
          ? scopedPaneSimulationManager(owner)?.getSim()?.nodes() ?? [] : [];
        updateNodeViewportCulling(sprites?.values() ?? [], width, height, transform);
        updateGrid(layers.gridLayer, width, height, {
          gridVis: owner.gridVis, gridMode: owner.gridMode, axisVis: owner.axisVis, axisTicks: owner.axisTicks,
          gridSp: owner.gridSp, gridWidth: owner.gridWidth,
          color: parseInt((getTheme(owner.graphTheme).gridColor ?? '#888888').slice(1), 16),
          nodes, transform,
          dragX: owner.draggingNode?.x ?? null, dragY: owner.draggingNode?.y ?? null,
        });
        if (owner === focusedPaneState()) syncExpandedNodeTitle();
        layers.app.render();
        if (owner === focusedPaneState()) { syncCanvasImages(owner); syncWordSea(true); }
        if (overviewOwner?.pane === owner && overviewOwnerIsCurrent(overviewOwner)) {
          overview.updateCamera(overviewCamera(layers), zoom);
          if (overviewPeek || overviewReturn) syncOverviewOrigin();
        }
      }
      if (overviewOwner && overviewOwnerIsCurrent(overviewOwner)) overview.updateComparison(getOverviewComparison(overviewOwner));
    });
  };
  let _skipDraw = false; // 布局过渡期间抑制模拟驱动的绘制，防止闪烁
  const draw = () => { if (_skipDraw || startupCanvasLayout) return;
    if (tidyPreview && !tidyPreview.current()) { closeTidyPreview(); return; }
    syncReadingRoutePanel();
    syncGraphDraftContext();
    frameCount++;
    pane0Draw();
    drawExtraPanes();
    syncNodeRelationsPanel();
    syncSearchNeighborPanel();
    syncGraphPathPanel();
    renderPixiFrames();
    syncCanvasImages(focusedPaneState());
    syncWordSea();
    // 非聚焦窗格 sim 休眠（跳过与聚焦窗格共享 sim 的窗格，防止误休眠）
    const focusedSM = focusedPaneIndex === PANE_LEFT ? simManager
      : (extraSims[focusedPaneIndex - 1] ?? simManager);
    for (let i = 0; i < extraSims.length; i++) {
      if (focusedPaneIndex === i + 1) continue;
      const sm = extraSims[i];
      if (!sm || sm === focusedSM) continue;
      const s = sm.getSim(); if (s && s.alpha() < 0.02) s.alphaTarget(0);
    }
    if (focusedPaneIndex !== PANE_LEFT) {
      const s0 = getSim();
      if (s0 && s0.alpha() < 0.02 && simManager !== focusedSM) s0.alphaTarget(0);
    }
  };

  function canReuseOverviewScene(pane: PaneState, layers: PixiLayers): boolean {
    if (pane.activeMode !== 'auto' || pane.structureView || pane.localContext || pane.structureBoundaryShapes.size
      || pane.selectedTooltip || hasMedia(layers)
      || pane.selEdge !== null || selectedFoldedRelation?.pane === pane || manualNotePreview?.pane === pane
      || pane.centerMode || pane.linkMode || sharedState.rightDragLink) return false;
    const graph = scopedPaneGraph(pane);
    if ((graph.settings?.semanticCardDensity ?? DEFAULT_SEMANTIC_CARD_DENSITY) !== 'nodes') return false;
    const previous = lastSceneZoom.get(layers);
    if (previous === undefined) return false;
    // At the far end of this band, edge disclosure and minimum halo size
    // are constant. The viewport path already updates node text and the grid.
    if (semanticZoomProfile(previous).edgeDetailAlpha !== 0
      || semanticZoomProfile(layers.viewport.scale.x).edgeDetailAlpha !== 0) return false;
    return scopedPaneSimulationManager(pane)?.getSim()?.nodes()?.every((node: any) => node._semanticCard) ?? false;
  }

  function bindViewportDrawing(pane: PaneState, layers: PixiLayers): void {
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    let zoomToRefresh = layers.viewport.scale.x;
    layers.viewport.on('moved', () => {
      if (settleTimer !== undefined && layers.viewport.scale.x !== zoomToRefresh) {
        clearTimeout(settleTimer);
        settleTimer = undefined;
      }
      scheduleSpaceViewportSave(pane);
      if (readyToDraw) drawViewport(pane);
    });
    // Viewport animations can finish without a final moved event, or in one tick.
    layers.viewport.on('animate-end', () => {
      scheduleSpaceViewportSave(pane);
      if (readyToDraw) drawViewport(pane);
    });
    layers.viewport.on('zoomed-end', () => {
      scheduleSpaceViewportSave(pane);
      if (!readyToDraw) return;
      if (settleTimer !== undefined) clearTimeout(settleTimer);
      zoomToRefresh = layers.viewport.scale.x;
      const identity = readPaneViewIdentity(pane);
      if (!identity || identity.layers !== layers) return;
      const lease = captureViewLease(identity);
      // Wheel ticks can be farther apart than a Pixi frame. Let the viewport
      // draw every tick, then rebuild zoom-dependent scene geometry together.
      settleTimer = setTimeout(() => {
        settleTimer = undefined;
        if (!lease.isCurrent(readPaneViewIdentity(pane))
          || !layers.app.canvas?.isConnected || !layers.app.canvas.clientWidth) return;
        if (canReuseOverviewScene(pane, layers)) drawViewport(pane);
        else draw();
        refreshSemanticLensForPane(pane);
      }, 80);
    });
  }

  // --- 编辑面板 ---
  const updateInfoRef = { current: () => {} };
  const updateSelectsRef = { current: () => {} };
  const _fg = () => $.graph;

  // 延迟赋值的同步回调：将当前图节点显示属性同步到其他持有同文件的窗格
  let _syncGraphToOtherPanes_impl: ((render?: boolean) => void) | undefined;
  let deleteNodesForPane: (pane: PaneState, ids: string[]) => boolean = () => false;
  let deleteEdgesForPane: (pane: PaneState, projectedIndexes: number[]) => boolean = () => false;
  let deleteGroupForPane: (pane: PaneState, id: string) => boolean = () => false;
  const focusedPaneState = () => resolveFocusedPaneState();
  const originalEdgeIndexForPane = (pane: PaneState, projectedIndex: number | null): number | null =>
    getPaneOriginalEdgeIndex(pane.structureView, projectedIndex);
  const projectedEdgeIndexForPane = (pane: PaneState, originalIndex: number | null): number | null => {
    if (originalIndex === null || !pane.structureView) return originalIndex;
    for (let projectedIndex = 0; projectedIndex < pane.structureView.graph.edges.length; projectedIndex++) {
      if (pane.structureView.getOriginalEdgeIndex(projectedIndex) === originalIndex) return projectedIndex;
    }
    return null;
  };
  const editCtx = createEditPanel(appShell, {
    get graph() { return paneRuntimeGraph(focusedPaneState()); },
    getCanvasWidth: () => panePixi(focusedPaneState())?.app.canvas?.clientWidth,
    openNodeNote: (id, opener) => {
      const pane = focusedPaneState();
      const node = paneRuntimeGraph(pane).nodes.find(candidate => candidate.id === id);
      if (pane.selNode !== id || !node?.note?.trim() || !panePixi(pane)) return;
      if (manualNotePreview?.pane === pane && manualNotePreview.node === node) {
        closeManualNotePreview(true);
        return;
      }
      closeManualNotePreview();
      manualNotePreview = { pane, node, opener };
      opener.setAttribute('aria-expanded', 'true');
      draw();
    },
    getSelNode: () => $.selNode, setSelNode: v => { $.selNode = v; syncFocusedCommands(); },
    getSelEdge: () => originalEdgeIndexForPane(focusedPaneState(), $.selEdge),
    setSelEdge: v => { $.selEdge = projectedEdgeIndexForPane(focusedPaneState(), v); },
    getSelGroup: () => $.selGroup, setSelGroup: v => { $.selGroup = v; },
    getLinkMode: () => $.linkMode, setLinkMode: v => { $.linkMode = v; },
    setLinkSrc: v => { $.linkSrc = v; },
    clearLinkMode: () => finishLinkMode(),
    saveUndo,
    getBoxSelectMode: () => boxSelectMode, setBoxSelectMode: v => { boxSelectMode = v; syncFocusedCommands(); },
    getInitSim: () => {
      const pane = focusedPaneState();
      const manager = pane.structureView ? (pane.index === PANE_LEFT ? simManager : pane.simManager) : scopedPaneSimulationManager(pane);
      return manager.initSim.bind(manager);
    },
    deleteNode: (id: string) => deleteNodesForPane(focusedPaneState(), [id]),
    deleteEdge: (originalIndex: number) => {
      const pane = focusedPaneState();
      const projectedIndex = projectedEdgeIndexForPane(pane, originalIndex);
      return projectedIndex !== null && deleteEdgesForPane(pane, [projectedIndex]);
    },
    deleteGroup: (id: string) => deleteGroupForPane(focusedPaneState(), id),
    draw,
    triggerSave: () => scheduleSave(),
    getSimulation: () => focusedPaneState().structureView ? null : scopedPaneSimulationManager(focusedPaneState())?.getSim() ?? null,
    updateLinkForce: () => {
      const focusedPane = focusedPaneState();
      const simulation = scopedPaneSimulationManager(focusedPane)?.getSim();
      if (!simulation) return;
      const runtimeGraph = paneRuntimeGraph(focusedPane);
      const simNodeIds = new Set((simulation.nodes() as any[]).map((node: any) => node.id));
      const validEdges = runtimeGraph.edges.filter(edge => {
        if ((edge.lineStyle || 'solid') !== 'solid' || (edge as any)._conflict || (edge as any)._dyingAt) return false;
        const source = typeof edge.source === 'object' ? edge.source.id : edge.source;
        const target = typeof edge.target === 'object' ? edge.target.id : edge.target;
        return simNodeIds.has(source) && simNodeIds.has(target);
      });
      simulation.force("link", d3.forceLink(validEdges).id((node: any) => node.id).distance(focusedPane.linkDist).strength(focusedPane.linkStr));
      simulation.alpha(0.1).restart();
    },
    syncGraphToOtherPanes: () => _syncGraphToOtherPanes_impl?.(),
    scheduleNameRender: () => scheduleNameRender(),
    canMutate: () => paneRuntimeGraph(focusedPaneState()).settings?.sourceMode !== 'vault-readonly',
    reportImportError: message => showToast(message, 'info', 3500),
    openNodeAttachment: node => openVaultNodeContent(focusedPaneState(), node, true),
    revealSelection: occluder => revealEditedSelection(occluder),
  }, () => editPanelOpacity);
  const { fillNode, fillEdge, fillGroup, clearEd, updateOpacity, saveCurrent } = editCtx;

  const setFocusedEdgeAppearance = (key: 'edgeColorGradient' | 'edgeWidthByLevel', value: boolean) => {
    const runtime = paneRuntime(focusedPaneState());
    for (const owner of allPaneOwners()) {
      if (paneRuntime(owner) === runtime) owner[key] = value;
    }
  };

  // --- 设置面板 ---
  const settingsUI = buildSettings(setDiv, {
    getLinkDist: () => $.linkDist, setLinkDist: v => { $.linkDist = v; },
    getLabelSize: () => $.labelSize, setLabelSize: v => { $.labelSize = v; },
    getCharge: () => $.charge, setCharge: v => { $.charge = v; },
    getLinkStr: () => $.linkStr, setLinkStr: v => { $.linkStr = v; },
    getCollideR: () => $.collideR, setCollideR: v => { $.collideR = v; },
    getCenterS: () => $.centerS, setCenterS: v => { $.centerS = v; },
    getGroupBound: () => $.groupBound, setGroupBound: v => { $.groupBound = v; },
    getHeatingTime: () => $.heatingTime, setHeatingTime: v => { $.heatingTime = v; },
    getAlphaTarget: () => $.alphaTarget, setAlphaTarget: v => { $.alphaTarget = v; },
    getEditPanelOpacity: () => $.editPanelOpacity, setEditPanelOpacity: v => { $.editPanelOpacity = v; updateOpacity(v); },
    getNodeExpand: () => $.nodeExpand, setNodeExpand: v => { $.nodeExpand = v; },
    getLineExpand: () => $.lineExpand, setLineExpand: v => { $.lineExpand = v; },
    getShowGLabels: () => $.showGLabels, setShowGLabels: v => { $.showGLabels = v; },
    getGlMin: () => $.glMin, setGlMin: v => { $.glMin = v; },
    getGlMax: () => $.glMax, setGlMax: v => { $.glMax = v; },
    getGridVis: () => $.gridVis, setGridVis: v => { $.gridVis = v; },
    getGridMode: () => $.gridMode, setGridMode: v => { $.gridMode = v; },
    getAxisVis: () => $.axisVis, setAxisVis: v => { $.axisVis = v; },
    getAxisTicks: () => $.axisTicks, setAxisTicks: v => { $.axisTicks = v; },
    getGridSp: () => $.gridSp, setGridSp: v => { $.gridSp = v; },
    draw, getInitSim: () => $.simManager?.initSim?.bind($.simManager),
    getSaveData: () => saveNow,
    getGraphTheme: () => $.graphTheme,
    setGraphTheme: v => {
      $.graphTheme = v;
      applyPaneCanvasBg(focusedPaneState().canvasContainer, v);
      applyUIToFocusedPane(v);
      _syncGraphToOtherPanes_impl?.(false);
    },
    getDefaultValues: () => {
      const preset = presetDefaults as Record<string, number | boolean | string>;
      return {
        defaultLinkDistance: (preset.linkDist as number) ?? DEFAULT_SETTINGS.linkDist,
        defaultFontSize: (preset.labelSize as number) ?? DEFAULT_SETTINGS.labelSize,
        defaultCharge: (preset.charge as number) ?? DEFAULT_SETTINGS.charge,
        defaultLinkStrength: (preset.linkStr as number) ?? DEFAULT_SETTINGS.linkStr,
        defaultCollideRadius: (preset.collideR as number) ?? DEFAULT_SETTINGS.collideR,
        defaultCenterStrength: (preset.centerS as number) ?? DEFAULT_SETTINGS.centerS,
        defaultGroupBound: (preset.groupBound as number) ?? DEFAULT_SETTINGS.groupBound,
        defaultHeatingTime: (preset.heatingTime as number) ?? DEFAULT_SETTINGS.heatingTime,
        defaultAlphaTarget: (preset.alphaTarget as number) ?? DEFAULT_SETTINGS.alphaTarget,
        defaultEditPanelOpacity: (preset.editPanelOpacity as number) ?? DEFAULT_SETTINGS.editPanelOpacity,
        defaultFocusMode: (preset.focusMode as boolean) ?? DEFAULT_SETTINGS.focusMode,
        defaultCenterMode: (preset.centerMode as boolean) ?? DEFAULT_SETTINGS.centerMode ?? false,
        defaultSelectedTooltip: (preset.selectedTooltip as boolean) ?? false,
        defaultGlowAppearance: (preset.glowAppearance as boolean) ?? DEFAULT_SETTINGS.glowAppearance,
        defaultEdgeColorGradient: (preset.edgeColorGradient as boolean) ?? DEFAULT_SETTINGS.edgeColorGradient ?? false,
        defaultEdgeWidthByLevel: (preset.edgeWidthByLevel as boolean) ?? DEFAULT_SETTINGS.edgeWidthByLevel ?? false,
        defaultGridWidth: (preset.gridWidth as number) ?? DEFAULT_SETTINGS.gridWidth,
        defaultNodeExpand: (preset.nodeExpand as number) ?? DEFAULT_SETTINGS.nodeExpand,
        defaultLineExpand: (preset.lineExpand as number) ?? DEFAULT_SETTINGS.lineExpand,
        defaultShowGLabels: (preset.showGLabels as boolean) ?? DEFAULT_SETTINGS.showGLabels,
        defaultGlMin: (preset.glMin as number) ?? DEFAULT_SETTINGS.glMin,
        defaultGlMax: (preset.glMax as number) ?? DEFAULT_SETTINGS.glMax,
        defaultGridVis: (preset.gridVis as boolean) ?? DEFAULT_SETTINGS.gridVis,
        defaultGridMode: (preset.gridMode as 'line' | 'dot') || DEFAULT_SETTINGS.gridMode,
        defaultAxisVis: (preset.axisVis as boolean) ?? DEFAULT_SETTINGS.axisVis,
        defaultAxisTicks: (preset.axisTicks as boolean) ?? DEFAULT_SETTINGS.axisTicks,
        defaultGridSpacing: (preset.gridSp as number) ?? DEFAULT_SETTINGS.gridSp,
        defaultGraphTheme: (preset.graphTheme as string) ?? DEFAULT_SETTINGS.graphTheme,
        defaultCardBorderStyle: (preset.cardBorderStyle as string) ?? DEFAULT_SETTINGS.cardBorderStyle,
        defaultNodeColorStyle: (preset.nodeColorStyle as string) ?? DEFAULT_SETTINGS.nodeColorStyle,
        defaultFontFamily: (preset.fontFamily as string) ?? DEFAULT_SETTINGS.fontFamily,
      };
    },
    getFocusMode: () => $.focusMode, setFocusMode: v => { $.focusMode = v; },
    getCenterMode: () => $.centerMode, setCenterMode: v => { $.centerMode = v; },
    getSelectedTooltip: () => $.selectedTooltip, setSelectedTooltip: v => { $.selectedTooltip = v; },
    getGlowAppearance: () => $.glowAppearance, setGlowAppearance: v => { $.glowAppearance = v; },
    getEdgeColorGradient: () => $.edgeColorGradient, setEdgeColorGradient: v => setFocusedEdgeAppearance('edgeColorGradient', v),
    getEdgeWidthByLevel: () => $.edgeWidthByLevel, setEdgeWidthByLevel: v => setFocusedEdgeAppearance('edgeWidthByLevel', v),
    getGridWidth: () => $.gridWidth, setGridWidth: v => { $.gridWidth = v; },
    getNodeColorStyle: () => $.nodeColorStyle, setNodeColorStyle: v => { $.nodeColorStyle = v; },
    getFontFamily: () => $.fontFamily, setFontFamily: v => {
      $.fontFamily = v;
      document.documentElement.style.setProperty('--fg-font-family', v);
      setNodeFontFamily(v);
      refreshSemanticFormulaTypography(focusedPaneState());
    },
    getCardBorderStyle: () => $.cardBorderStyle, setCardBorderStyle: v => { $.cardBorderStyle = v as 'straight' | 'rounded'; },
    scope: 'current',
  });
  // 图区自定义保留在底部（滑块/复选框直接修改当前图）

  // 设置面板 + 预设
  const SETTING_PRESETS_KEY = `fg-setting-presets`;
  let settingPresets: { name: string; values: Partial<GraphSettings> }[] = [];
  try { settingPresets = JSON.parse(localStorage.getItem(SETTING_PRESETS_KEY) || '[]'); } catch {}
  const saveSettingPresets = () => localStorage.setItem(SETTING_PRESETS_KEY, JSON.stringify(settingPresets));

  const getFocusedSettingValues = (): Partial<GraphSettings> => {
    const src = focusedPaneState();
    return {
      linkDist: src.linkDist, labelSize: src.labelSize, charge: src.charge, linkStr: src.linkStr,
      collideR: src.collideR, centerS: src.centerS, groupBound: src.groupBound,
      heatingTime: src.heatingTime, alphaTarget: src.alphaTarget, editPanelOpacity: src.editPanelOpacity,
      useRAFL: src.useRAFL, nodeExpand: src.nodeExpand, lineExpand: src.lineExpand,
      showGLabels: src.showGLabels, glMin: src.glMin, glMax: src.glMax,
      gridVis: src.gridVis, gridMode: src.gridMode, axisVis: src.axisVis,
      axisTicks: src.axisTicks, gridSp: src.gridSp, gridWidth: src.gridWidth,
      ar: src.ar, graphTheme: src.graphTheme, focusMode: src.focusMode,
      centerMode: src.centerMode, selectedTooltip: src.selectedTooltip, glowAppearance: src.glowAppearance,
      edgeColorGradient: src.edgeColorGradient, edgeWidthByLevel: src.edgeWidthByLevel,
      layoutMode: src.activeMode, gridSnap: src.gridSnapEnabled, partialGridSnap: src.partialGridSnap,
      nodeColorStyle: src.nodeColorStyle, fontFamily: src.fontFamily,
      cardBorderStyle: (src as any).cardBorderStyle,
    };
  };

  const applySettingValues = (vals: Partial<GraphSettings>) => {
    const pane = focusedPaneState();
    const directKeys = new Set([
      'linkDist', 'labelSize', 'charge', 'linkStr', 'collideR', 'centerS',
      'groupBound', 'heatingTime', 'alphaTarget', 'editPanelOpacity', 'useRAFL',
      'nodeExpand', 'lineExpand', 'showGLabels', 'glMin', 'glMax', 'gridVis',
      'gridMode', 'axisVis', 'axisTicks', 'gridSp', 'gridWidth', 'ar', 'focusMode',
      'centerMode', 'selectedTooltip', 'glowAppearance', 'nodeColorStyle',
      'partialGridSnap', 'categoryLayout', 'cardBorderStyle',
    ]);
    for (const [k, v] of Object.entries(vals)) {
      if (directKeys.has(k)) {
        (pane as any)[k] = v;
        if (k === 'editPanelOpacity') updateOpacity(v as number);
      }
      else if (k === 'graphTheme') {
        pane.graphTheme = v as string;
        applyPaneCanvasBg(pane.canvasContainer, pane.graphTheme);
        applyUIToFocusedPane(pane.graphTheme);
      }
      else if (k === 'edgeColorGradient' || k === 'edgeWidthByLevel') setFocusedEdgeAppearance(k, v as boolean);
      else if (k === 'gridSnap') pane.gridSnapEnabled = v as boolean;
      else if (k === 'fontFamily') {
        pane.fontFamily = v as string;
        document.documentElement.style.setProperty('--fg-font-family', pane.fontFamily);
        setNodeFontFamily(pane.fontFamily);
        refreshSemanticFormulaTypography(pane);
      }
      else if (k === 'layoutMode') {
        pane.activeMode = normalizeLayoutMode(v as string);
        renderModeBar();
      }
    }
  };

  // 预设编辑面板（独立于图区自定义，读写 presetDefaults）
  const presetSetDiv = document.createElement('div');
  presetSetDiv.style.cssText = 'padding:4px 0;';
  const presetSettingsUI = buildSettings(presetSetDiv, {
    getLinkDist: () => (presetDefaults.linkDist as number) ?? DEFAULT_SETTINGS.linkDist,
    setLinkDist: v => { presetDefaults.linkDist = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getLabelSize: () => (presetDefaults.labelSize as number) ?? DEFAULT_SETTINGS.labelSize,
    setLabelSize: v => { presetDefaults.labelSize = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getCharge: () => (presetDefaults.charge as number) ?? DEFAULT_SETTINGS.charge,
    setCharge: v => { presetDefaults.charge = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getLinkStr: () => (presetDefaults.linkStr as number) ?? DEFAULT_SETTINGS.linkStr,
    setLinkStr: v => { presetDefaults.linkStr = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getCollideR: () => (presetDefaults.collideR as number) ?? DEFAULT_SETTINGS.collideR,
    setCollideR: v => { presetDefaults.collideR = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getCenterS: () => (presetDefaults.centerS as number) ?? DEFAULT_SETTINGS.centerS,
    setCenterS: v => { presetDefaults.centerS = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getGroupBound: () => (presetDefaults.groupBound as number) ?? DEFAULT_SETTINGS.groupBound,
    setGroupBound: v => { presetDefaults.groupBound = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getHeatingTime: () => (presetDefaults.heatingTime as number) ?? DEFAULT_SETTINGS.heatingTime,
    setHeatingTime: v => { presetDefaults.heatingTime = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getAlphaTarget: () => (presetDefaults.alphaTarget as number) ?? DEFAULT_SETTINGS.alphaTarget,
    setAlphaTarget: v => { presetDefaults.alphaTarget = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getEditPanelOpacity: () => (presetDefaults.editPanelOpacity as number) ?? DEFAULT_SETTINGS.editPanelOpacity,
    setEditPanelOpacity: v => { presetDefaults.editPanelOpacity = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getNodeExpand: () => (presetDefaults.nodeExpand as number) ?? DEFAULT_SETTINGS.nodeExpand,
    setNodeExpand: v => { presetDefaults.nodeExpand = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getLineExpand: () => (presetDefaults.lineExpand as number) ?? DEFAULT_SETTINGS.lineExpand,
    setLineExpand: v => { presetDefaults.lineExpand = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getShowGLabels: () => (presetDefaults.showGLabels as boolean) ?? DEFAULT_SETTINGS.showGLabels,
    setShowGLabels: v => { presetDefaults.showGLabels = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getGlMin: () => (presetDefaults.glMin as number) ?? DEFAULT_SETTINGS.glMin,
    setGlMin: v => { presetDefaults.glMin = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getGlMax: () => (presetDefaults.glMax as number) ?? DEFAULT_SETTINGS.glMax,
    setGlMax: v => { presetDefaults.glMax = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getGridVis: () => (presetDefaults.gridVis as boolean) ?? DEFAULT_SETTINGS.gridVis,
    setGridVis: v => { presetDefaults.gridVis = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getGridMode: () => (presetDefaults.gridMode as 'line' | 'dot') || DEFAULT_SETTINGS.gridMode,
    setGridMode: v => { presetDefaults.gridMode = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getAxisVis: () => (presetDefaults.axisVis as boolean) ?? DEFAULT_SETTINGS.axisVis,
    setAxisVis: v => { presetDefaults.axisVis = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getAxisTicks: () => (presetDefaults.axisTicks as boolean) ?? DEFAULT_SETTINGS.axisTicks,
    setAxisTicks: v => { presetDefaults.axisTicks = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getGridSp: () => (presetDefaults.gridSp as number) ?? DEFAULT_SETTINGS.gridSp,
    setGridSp: v => { presetDefaults.gridSp = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    draw: () => {}, getInitSim: () => () => {}, getSaveData: () => async () => {},
    setGraphTheme: v => { presetDefaults.graphTheme = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getGraphTheme: () => (presetDefaults.graphTheme as string) ?? DEFAULT_SETTINGS.graphTheme,
    getDefaultValues: () => ({
      defaultLinkDistance: DEFAULT_SETTINGS.linkDist,
      defaultFontSize: DEFAULT_SETTINGS.labelSize,
      defaultCharge: DEFAULT_SETTINGS.charge,
      defaultLinkStrength: DEFAULT_SETTINGS.linkStr,
      defaultCollideRadius: DEFAULT_SETTINGS.collideR,
      defaultCenterStrength: DEFAULT_SETTINGS.centerS,
      defaultGroupBound: DEFAULT_SETTINGS.groupBound,
      defaultHeatingTime: DEFAULT_SETTINGS.heatingTime,
      defaultAlphaTarget: DEFAULT_SETTINGS.alphaTarget,
      defaultEditPanelOpacity: DEFAULT_SETTINGS.editPanelOpacity,
      defaultFocusMode: DEFAULT_SETTINGS.focusMode,
      defaultCenterMode: DEFAULT_SETTINGS.centerMode ?? false,
      defaultSelectedTooltip: (DEFAULT_SETTINGS as any).selectedTooltip ?? false,
      defaultGlowAppearance: DEFAULT_SETTINGS.glowAppearance,
      defaultEdgeColorGradient: DEFAULT_SETTINGS.edgeColorGradient ?? false,
      defaultEdgeWidthByLevel: DEFAULT_SETTINGS.edgeWidthByLevel ?? false,
      defaultGridWidth: DEFAULT_SETTINGS.gridWidth,
      defaultNodeExpand: DEFAULT_SETTINGS.nodeExpand,
      defaultLineExpand: DEFAULT_SETTINGS.lineExpand,
      defaultShowGLabels: DEFAULT_SETTINGS.showGLabels,
      defaultGlMin: DEFAULT_SETTINGS.glMin,
      defaultGlMax: DEFAULT_SETTINGS.glMax,
      defaultGridVis: DEFAULT_SETTINGS.gridVis,
      defaultGridMode: DEFAULT_SETTINGS.gridMode,
      defaultAxisVis: DEFAULT_SETTINGS.axisVis,
      defaultAxisTicks: DEFAULT_SETTINGS.axisTicks,
      defaultGridSpacing: DEFAULT_SETTINGS.gridSp,
      defaultGraphTheme: DEFAULT_SETTINGS.graphTheme,
      defaultCardBorderStyle: DEFAULT_SETTINGS.cardBorderStyle ?? 'straight',
      defaultNodeColorStyle: DEFAULT_SETTINGS.nodeColorStyle ?? 'hierarchical',
      defaultFontFamily: DEFAULT_SETTINGS.fontFamily ?? DEFAULT_CANVAS_FONT,
    }),
    getFocusMode: () => (presetDefaults.focusMode as boolean) ?? DEFAULT_SETTINGS.focusMode,
    setFocusMode: v => { presetDefaults.focusMode = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getSelectedTooltip: () => (presetDefaults.selectedTooltip as boolean) ?? false,
    setSelectedTooltip: v => { presetDefaults.selectedTooltip = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getCenterMode: () => (presetDefaults.centerMode as boolean) ?? DEFAULT_SETTINGS.centerMode,
    setCenterMode: v => { presetDefaults.centerMode = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getGlowAppearance: () => (presetDefaults.glowAppearance as boolean) ?? DEFAULT_SETTINGS.glowAppearance,
    setGlowAppearance: v => { presetDefaults.glowAppearance = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getEdgeColorGradient: () => (presetDefaults.edgeColorGradient as boolean) ?? false, setEdgeColorGradient: v => { presetDefaults.edgeColorGradient = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getEdgeWidthByLevel: () => (presetDefaults.edgeWidthByLevel as boolean) ?? false, setEdgeWidthByLevel: v => { presetDefaults.edgeWidthByLevel = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getGridWidth: () => (presetDefaults.gridWidth as number) ?? DEFAULT_SETTINGS.gridWidth,
    setGridWidth: v => { presetDefaults.gridWidth = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getNodeColorStyle: () => (presetDefaults.nodeColorStyle as string) ?? DEFAULT_SETTINGS.nodeColorStyle,
    setNodeColorStyle: v => { presetDefaults.nodeColorStyle = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getFontFamily: () => (presetDefaults.fontFamily as string) ?? DEFAULT_SETTINGS.fontFamily,
    setFontFamily: v => { presetDefaults.fontFamily = v; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    getCardBorderStyle: () => (presetDefaults.cardBorderStyle as string) ?? DEFAULT_SETTINGS.cardBorderStyle,
    setCardBorderStyle: v => { presetDefaults.cardBorderStyle = v === 'rounded' ? 'rounded' : 'straight'; localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults)); },
    scope: 'defaults',
  });

  const saveBeforeWorkspaceSwitch = async () => {
    if (workspaceMutations.pending) {
      showToast('文件正在新建、移动或重命名，请稍后切换资料库', 'warning', 4500);
      return false;
    }
    if (markdownSourceEditor?.hasDraft() || hasActiveTextDraft()) {
      showToast('请先保存正在编辑的内容，再打开其他资料库', 'warning', 4500);
      return false;
    }
    const saved = await flushAllGraphs();
    if (workspaceMutations.pending) {
      showToast('文件操作尚未完成，已保留当前资料库', 'warning', 4500);
      return false;
    }
    if (!saved) showToast('仍有图未保存，已保留当前资料库', 'warning', 5000);
    return saved;
  };

  const reloadMountedWorkspace = () => {
    // Keep this renderer's recovery scope on the old mount through beforeunload.
    mountWritesPaused = true;
    window.location.reload();
  };

  const openWorkspaceFolder = async () => {
    const releaseSwitch = workspaceMutations.tryBeginSwitch();
    if (!releaseSwitch) {
      if (workspaceMutations.pending) showToast('文件操作尚未完成，请稍后切换资料库', 'warning', 4500);
      return;
    }
    try {
      if (safIsAvailable()) {
        // Android commits the selected URI before JS receives the result.
        if (!await saveBeforeWorkspaceSwitch()) return;
        mountWritesPaused = true;
        let selected = false;
        try {
          const dir = await safPickDirectory();
          if (!dir) return;
          selected = true;
          reloadMountedWorkspace();
        } finally {
          if (!selected) mountWritesPaused = false;
        }
        return;
      }
      const ea = (window as any).electronAPI;
      if (ea?.openFolder) {
        const folderPath = await ea.openFolder();
        if (!folderPath) return;
        const sameFolder = desktopWorkspacePathMatches(folderPath, fileSystemMountPath);
        if ((sameFolder && !desktopWorkspaceIssue) || !await saveBeforeWorkspaceSwitch()) return;
        if (sameFolder) { reloadMountedWorkspace(); return; }
        const written = await ea.configWrite({ folderPath, graphFolderRelative: null });
        if (!written?.ok) throw new Error(written?.error || '无法保存新资料库的位置');
        reloadMountedWorkspace();
        return;
      }
      if (typeof (window as any).showDirectoryPicker === 'function') {
        let handle: FileSystemDirectoryHandle;
        try {
          // Select during user activation without changing the active FSA handle.
          handle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return;
          throw error;
        }
        const id = await findSavedFolderId(handle) ?? crypto.randomUUID();
        if (mountedStorageScope === `fsa:${id}` || !await saveBeforeWorkspaceSwitch()) return;
        if (!await saveFolderHandle(handle, id)) throw new Error('浏览器无法保存资料库位置');
        reloadMountedWorkspace();
        return;
      }
      triggerFileImport();
    } finally {
      releaseSwitch();
    }
  };

  function reportWorkbenchActionError(error: unknown) {
    showToast(error instanceof Error ? error.message : '操作失败，请重试', 'error', 5000);
  }

  const settingsPanel = createSettingsPanel(document.body, presetSetDiv, {
    onSavePreset: async (name) => {
      const vals = getFocusedSettingValues();
      if (name === '默认') {
        // 保存为"默认"预设 → 同时更新 presetDefaults
        presetDefaults = vals;
        localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(vals));
      }
      const exists = settingPresets.findIndex(p => p.name === name);
      if (exists >= 0) { if (!await confirmAction(`覆盖 "${name}"？`)) return; settingPresets.splice(exists, 1); }
      settingPresets.push({ name, values: vals });
      saveSettingPresets();
    },
    onLoadPreset: (name) => {
      if (name === '默认') {
        applySettingValues(presetDefaults);
      } else {
        const p = settingPresets.find(p => p.name === name);
        if (p) { applySettingValues(p.values); }
      }
      settingsUI.updateInfo(); presetSettingsUI.updateInfo();
      scheduleSave(); focusedPaneState().simManager.initSim(); draw();
    },
    onDeletePreset: (name) => {
      settingPresets = settingPresets.filter(p => p.name !== name);
      saveSettingPresets();
    },
    onResetDefaults: () => {
      // 重置预设默认并应用到当前图
      presetDefaults = {
        linkDist: DEFAULT_SETTINGS.linkDist, labelSize: DEFAULT_SETTINGS.labelSize,
        charge: DEFAULT_SETTINGS.charge, linkStr: DEFAULT_SETTINGS.linkStr,
        collideR: DEFAULT_SETTINGS.collideR, centerS: DEFAULT_SETTINGS.centerS,
        groupBound: DEFAULT_SETTINGS.groupBound, heatingTime: DEFAULT_SETTINGS.heatingTime,
        alphaTarget: DEFAULT_SETTINGS.alphaTarget, editPanelOpacity: DEFAULT_SETTINGS.editPanelOpacity,
        useRAFL: DEFAULT_SETTINGS.useRAFL, nodeExpand: DEFAULT_SETTINGS.nodeExpand,
        lineExpand: DEFAULT_SETTINGS.lineExpand, showGLabels: DEFAULT_SETTINGS.showGLabels,
        glMin: DEFAULT_SETTINGS.glMin, glMax: DEFAULT_SETTINGS.glMax,
        gridVis: DEFAULT_SETTINGS.gridVis, gridMode: DEFAULT_SETTINGS.gridMode, axisVis: DEFAULT_SETTINGS.axisVis,
        axisTicks: DEFAULT_SETTINGS.axisTicks, gridSp: DEFAULT_SETTINGS.gridSp,
        gridWidth: DEFAULT_SETTINGS.gridWidth, ar: DEFAULT_SETTINGS.ar,
        graphTheme: DEFAULT_SETTINGS.graphTheme, focusMode: DEFAULT_SETTINGS.focusMode,
        glowAppearance: DEFAULT_SETTINGS.glowAppearance,
        nodeColorStyle: DEFAULT_SETTINGS.nodeColorStyle,
        fontFamily: DEFAULT_SETTINGS.fontFamily || DEFAULT_CANVAS_FONT,
        edgeColorGradient: DEFAULT_SETTINGS.edgeColorGradient,
        edgeWidthByLevel: DEFAULT_SETTINGS.edgeWidthByLevel,
      };
      localStorage.setItem(PRESET_DEFAULT_KEY, JSON.stringify(presetDefaults));
      applySettingValues(presetDefaults);
      settingsUI.updateInfo(); presetSettingsUI.updateInfo();
      scheduleSave(); focusedPaneState().simManager.initSim(); draw();
    },
    getPresets: () => settingPresets,
    onOpenFolder: () => { void openWorkspaceFolder().catch(reportWorkbenchActionError); },
    getFolderPath: () => fileSystemMountPath || '（未选择）',
    getGraphFolderPath: () => vaultIndex?.isObsidianVault
      ? `./${vaultIndex.graphRootRelative || 'NodeSpace'}`
      : '（普通目录直接保存）',
    canSetGraphFolder: () => !!(window as any).electronAPI && !!vaultIndex?.isObsidianVault,
    onSetGraphFolder: async (relativePath: string) => {
      const ea = (window as any).electronAPI;
      if (!ea?.scanVault || !fileSystemMountPath || !vaultIndex?.isObsidianVault) {
        showToast('图文件夹设置只用于桌面端 Obsidian 资料库', 'warning', 3600);
        return;
      }
      if (markdownSourceEditor?.hasDraft() || hasActiveTextDraft()) {
        showToast('请先保存正在编辑的内容，再切换图文件夹', 'warning', 4200);
        return;
      }
      const scanned = await ea.scanVault(fileSystemMountPath, relativePath);
      if (!scanned || scanned.error) {
        showToast(scanned?.error || '图文件夹无效', 'error', 5000);
        return;
      }
      const releaseSwitch = workspaceMutations.tryBeginSwitch();
      if (!releaseSwitch) {
        if (workspaceMutations.pending) showToast('文件操作尚未完成，请稍后切换资料库', 'warning', 4500);
        return;
      }
      try {
        if (!await saveBeforeWorkspaceSwitch()) return;
        if (!(await ea.exists(scanned.graphRootPath))) {
          const created = await ea.mkdir(scanned.graphRootPath);
          if (created?.error) {
            showToast(`无法创建图文件夹：${created.error}`, 'error', 6000);
            return;
          }
        }
        const written = await ea.configWrite({ folderPath: fileSystemMountPath, graphFolderRelative: scanned.graphRootRelative });
        if (!written?.ok) {
          showToast(written?.error || '无法保存图文件夹的位置', 'error', 5000);
          return;
        }
        reloadMountedWorkspace();
      } finally {
        releaseSwitch();
      }
    },
    getFileImporter: undefined, // 所有平台统一用 onOpenFolder → 同步 input.click()
    getAutoUpdate: () => localStorage.getItem('fg-auto-update') === 'true',
    onToggleAutoUpdate: (val) => { localStorage.setItem('fg-auto-update', val ? 'true' : 'false'); },
    onCheckUpdate: async () => {
      const info = await checkUpdate();
      if (!info) { showToast('当前已是最新版本', 'success'); return; }
      showUpdateDialog(info, () => {
        const asset = info.assets.find(a => a.name.endsWith('.apk'));
        const dlUrl = asset?.downloadUrl || info.htmlUrl;
        installApk(dlUrl);
      });
    },
    onDownloadInstall: () => {
      downloadReleaseApk();
    },
    getDemoEnabled: () => localStorage.getItem('fg-demo-enabled') !== 'false',
    onToggleDemo: (enabled: boolean) => {
      demoEnabled = enabled;
      localStorage.setItem(DEMO_ENABLED_KEY, String(enabled));
      if (!enabled) {
        // 移除演示标签
        openTabs = openTabs.filter(t => !BUILTIN_NAMES_SET.has(t));
        if (BUILTIN_NAMES_SET.has(activeTab)) {
          activeTab = openTabs[0] || '';
        }
        pane1.openTabs = pane1.openTabs.filter(t => !BUILTIN_NAMES_SET.has(t));
        pane1.activeTab = pane1.openTabs[0] || '';
        for (const ep of extraPanes) {
          ep.openTabs = ep.openTabs.filter((t: string) => !BUILTIN_NAMES_SET.has(t));
          ep.activeTab = ep.openTabs[0] || '';
        }
        // 清除演示图数据（localStorage + 文件系统）
        for (const name of BUILTIN_NAMES) {
          localStorage.removeItem('fg-data-' + name);
          adapter.deleteFile(name).catch(() => {});
        }
      } else {
        // 恢复演示标签
        for (const name of BUILTIN_NAMES) {
          if (!openTabs.includes(name)) openTabs.unshift(name);
          if (!pane1.openTabs.includes(name)) pane1.openTabs.unshift(name);
        }
        activeTab = BUILTIN_NAMES[0];
      }
      if (activeTab) {
        loadGraphData(activeTab);
      } else {
        // 没有标签页 → 清空画布
        graph.nodes = []; graph.edges = []; graph.groups = [];
        clearEd(); simManager?.initSim(); draw();
      }
      syncSpaceNavigation();
      settingsPanel.hide();
    },
    onResetDemo: async () => {
      if (!await confirmAction('重置三个内置演示图到初始状态？你的修改将被清除。')) return;
      for (const name of BUILTIN_NAMES) {
        localStorage.removeItem('fg-data-' + name);
        adapter.deleteFile(name).catch(() => {});
      }
      const currentFile = focusedPaneIndex === PANE_LEFT ? activeTab
        : (extraPanes[focusedPaneIndex - 1]?.activeTab ?? activeTab);
      await loadGraphData(currentFile);
      settingsPanel.hide();
      showToast('已重置为初始演示', 'success');
    },
  });

  // 快捷键说明（预设设置区下方）
  const shortcutsDetails = document.createElement('details');
  shortcutsDetails.className = 'fg-settings-section fg-shortcuts-details';
  shortcutsDetails.style.cssText = 'margin-top:8px;';
  const shortcutsSum = document.createElement('summary');
  shortcutsSum.className = 'fg-settings-section-title fg-shortcuts-summary';
  shortcutsSum.textContent = '快捷键';
  shortcutsSum.style.cssText = `font-size:${V('--fg-font-sm', '0.84em')};cursor:pointer;opacity:0.6;padding:2px 0;`;
  shortcutsDetails.appendChild(shortcutsSum);
  const shortcutsDiv = document.createElement('div');
  shortcutsDiv.className = 'fg-shortcuts-list';
  shortcutsDiv.style.cssText = `font-size:${V('--fg-font-xs', '0.72em')};color:${V('--fg-text-muted','#999')};padding:4px 0;line-height:1.6;display:flex;flex-direction:column;gap:2px;`;
  const addShortcut = (key: string, desc: string) => {
    const row = document.createElement('div');
    row.className = 'fg-shortcut-row';
    row.style.cssText = 'display:flex;gap:10px;';
    const kbd = document.createElement('code');
    kbd.className = 'fg-shortcut-key';
    kbd.textContent = key;
    kbd.style.cssText = `background:${V('--fg-button-bg','#444')};padding:0 5px;border-radius:3px;min-width:50px;text-align:center;font-weight:600;`;
    const d = document.createElement('span');
    d.className = 'fg-shortcut-description';
    d.textContent = desc;
    row.appendChild(kbd); row.appendChild(d);
    shortcutsDiv.appendChild(row);
  };
  addShortcut('F', '有选中节点→切换固定；无选中→回正视口');
  addShortcut('Ctrl+Z', '撤销');
  addShortcut('Ctrl+Shift+Z', '重做');
  addShortcut('Ctrl+S', '保存');
  addShortcut('N', '新建节点');
  addShortcut('Tab', '选中节点→新建子节点');
  addShortcut('Shift+Tab', '选中节点→新建同级节点');
  addShortcut('1-6', '设置选中节点等级');
  addShortcut('Delete', '删除选中');
  addShortcut('Esc', '取消选中 / 取消连线');
  addShortcut('右键拖拽', '节点间快速连线');
  addShortcut('Shift+右键拖拽', '节点间快速连虚线');
  shortcutsDetails.appendChild(shortcutsDiv);
  settingsPanel.panel.appendChild(shortcutsDetails);

  updateInfoRef.current = settingsUI.updateInfo;
  updateSelectsRef.current = () => {};

  // --- 搜索事件 ---
  let lastSearchTerm = '';
  let searchMatchIndex = -1;
  let searchPreviewing = false;
  let searchComposing = false;
  const searchAnimations = new WeakSet<object>();
  const focusedSearchState = () => {
    const pane = focusedPaneState();
    return pane.index === PANE_LEFT
      ? { pane, query: search, field: sField, mode: sMatchMode, display: sDisplayMode, index: searchMatchIndex, last: lastSearchTerm }
      : { pane, query: pane.search, field: pane.sField, mode: pane.sMatchMode, display: pane.sDisplayMode, index: pane.searchMatchIndex, last: pane.lastSearchTerm };
  };
  const mutateFocusedSearch = (values: Partial<{ query: string; field: SearchField; mode: SearchMatchMode; display: 'highlight' | 'show'; index: number; last: string }>) => {
    const pane = focusedPaneState();
    if (pane.index === PANE_LEFT) {
      if (values.query !== undefined) search = values.query;
      if (values.field !== undefined) sField = values.field;
      if (values.mode !== undefined) sMatchMode = values.mode;
      if (values.display !== undefined) sDisplayMode = values.display;
      if (values.index !== undefined) searchMatchIndex = values.index;
      if (values.last !== undefined) lastSearchTerm = values.last;
    } else {
      if (values.query !== undefined) pane.search = values.query;
      if (values.field !== undefined) pane.sField = values.field;
      if (values.mode !== undefined) pane.sMatchMode = values.mode;
      if (values.display !== undefined) pane.sDisplayMode = values.display;
      if (values.index !== undefined) pane.searchMatchIndex = values.index;
      if (values.last !== undefined) pane.lastSearchTerm = values.last;
    }
  };
  const currentSearchResults = () => {
    const state = focusedSearchState();
    return searchGraph(scopedPaneGraph(state.pane), state.query, state.field, state.mode);
  };
  type SearchState = ReturnType<typeof focusedSearchState>;
  const matchesSearch = (a: SearchState, b: SearchState) => a.pane === b.pane && a.query === b.query
    && a.field === b.field && a.mode === b.mode;
  let previousSearchRender: { state: SearchState; graph: GraphData } | null = null;
  let renderSearchViewport = () => {};
  searchResults.addEventListener('scroll', () => renderSearchViewport(), { passive: true });
  if (typeof ResizeObserver !== 'undefined') {
    const searchResize = new ResizeObserver(() => renderSearchViewport());
    searchResize.observe(searchResults);
  }
  const renderSearchResults = () => {
    const state = focusedSearchState();
    const searchGraphAtRender = scopedPaneGraph(state.pane);
    const results = currentSearchResults();
    const hasQuery = !!state.query.trim();
    searchStatus.hidden = !hasQuery || searchRow.hidden;
    searchStatus.style.color = results.length > 0 ? V('--fg-text-muted', '#999') : V('--fg-danger', '#e03030');
    searchStatus.textContent = hasQuery ? (results.length > 0
      ? state.index >= 0 ? `${Math.min(state.index + 1, results.length)}/${results.length}` : `${results.length} 条结果`
      : '无结果') : '';
    searchPrevBtn.disabled = searchNextBtn.disabled = results.length === 0;
    searchClearBtn.disabled = !hasQuery;
    searchPrevBtn.hidden = searchNextBtn.hidden = results.length < 2;
    searchClearBtn.hidden = !hasQuery;
    searchResults.hidden = !hasQuery || results.length === 0 || searchRow.hidden || !controlsDetails.open;
    searchInput.setAttribute('aria-expanded', String(!searchResults.hidden));
    if (searchResults.hidden) {
      renderSearchViewport = () => {};
      if (!hasQuery || results.length === 0) previousSearchRender = null;
      searchResultTrack.replaceChildren();
      searchInput.removeAttribute('aria-activedescendant');
      return;
    }
    searchResultTrack.style.height = `${results.length * searchResultRowHeight}px`;
    if (!previousSearchRender || !matchesSearch(previousSearchRender.state, state) || previousSearchRender.graph !== searchGraphAtRender) {
      searchResults.scrollTop = 0;
    }
    previousSearchRender = { state, graph: searchGraphAtRender };
    const active = state.index >= 0 && state.index < results.length;
    if (active) {
      const top = state.index * searchResultRowHeight;
      const bottom = top + searchResultRowHeight - searchResults.clientHeight;
      searchResults.scrollTop = Math.min(Math.max(searchResults.scrollTop, bottom), top);
    }
    let renderedStart = -1, renderedEnd = -1;
    renderSearchViewport = () => {
      const { start, end } = searchResultViewport(results.length, searchResults.scrollTop, searchResults.clientHeight, searchResultRowHeight);
      if (renderedStart === start && renderedEnd === end) return;
      renderedStart = start;
      renderedEnd = end;
      const rows: HTMLButtonElement[] = [];
      for (let index = start; index < end; index++) {
        const result = results[index];
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'fg-search-result' + (index === state.index ? ' is-current' : '');
        item.style.top = `${index * searchResultRowHeight}px`;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(index === state.index));
        item.id = `ns-search-result-${index}`;
        item.setAttribute('tabindex', '-1');
        item.setAttribute('aria-posinset', String(index + 1));
        item.setAttribute('aria-setsize', String(results.length));
        const title = document.createElement('strong');
        title.textContent = result.label;
        item.appendChild(title);
        if (result.context && result.context !== result.label) {
          const detail = document.createElement('span');
          detail.textContent = result.context;
          item.appendChild(detail);
        }
        item.onpointerdown = event => event.preventDefault();
        item.onclick = () => {
          if (matchesSearch(state, focusedSearchState()) && scopedPaneGraph(state.pane) === searchGraphAtRender) {
            focusSearchResult(index, false, result.nodeId);
          }
        };
        rows.push(item);
      }
      searchResultTrack.replaceChildren(...rows);
      if (active && state.index >= start && state.index < end) {
        searchInput.setAttribute('aria-activedescendant', `ns-search-result-${state.index}`);
      } else searchInput.removeAttribute('aria-activedescendant');
    };
    renderSearchViewport();
  };
  const focusSearchResult = (requestedIndex: number, wrap = true, expectedNodeId?: string) => {
    const state = focusedSearchState();
    const results = currentSearchResults();
    if (results.length === 0) { renderSearchResults(); draw(); return; }
    const index = wrap
      ? (requestedIndex % results.length + results.length) % results.length
      : Math.max(0, Math.min(results.length - 1, requestedIndex));
    const result = results[index];
    if (expectedNodeId !== undefined && result.nodeId !== expectedNodeId) return;
    mutateFocusedSearch({ index, last: state.query });
    const sourceGraph = scopedPaneGraph(state.pane);
    const sourceNode = sourceGraph.nodes.find((node: any) => node.id === result.nodeId);
    const sim = scopedPaneSimulationManager(state.pane)?.getSim();
    const nodes = sim?.nodes() || [];
    const visibleId = nodes.some((node: any) => node.id === result.nodeId)
      ? result.nodeId
      : typeof sourceNode?.structureParentId === 'string' ? sourceNode.structureParentId : result.nodeId;
    const node = nodes.find((candidate: any) => candidate.id === visibleId);
    const px = state.pane.index === PANE_LEFT ? pixi : state.pane.pixi;
    if (node && px && Number.isFinite(node.x) && Number.isFinite(node.y)) {
      const graphAtFocus = paneRuntimeGraph(state.pane);
      searchPreviewing = false;
      controlsDetails.open = false;
      searchInput.blur();
      withFocusedPane(() => fillNode(visibleId));
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) px.viewport.moveCenter(node.x, node.y);
      else {
        px.viewport.animate({ position: { x: node.x, y: node.y }, time: SEARCH_MOVE_DURATION, ease: EASING.easeInOut, removeOnInterrupt: true,
          callbackOnComplete: () => {
            if (focusedPaneState() === state.pane && paneRuntimeGraph(state.pane) === graphAtFocus && state.pane.selNode === visibleId)
              editCtx.revealSelection();
          } });
        const animation = px.viewport.plugins.get('animate');
        if (animation) searchAnimations.add(animation);
      }
    }
    renderSearchResults();
    draw();
  };
  const nextSearchIndex = (direction: number) => {
    const count = currentSearchResults().length, index = focusedSearchState().index;
    return count === 0 ? -1 : index < 0 ? direction < 0 ? count - 1 : 0 : (index + direction + count) % count;
  };
  const selectToolSearch = (kind: 'node' | 'group') => {
    const isNode = kind === 'node';
    searchRow.hidden = !isNode;
    groupSearchPanel.hidden = isNode;
    searchFiltersButton.hidden = !isNode;
    nodeSearchButton.setAttribute('aria-pressed', String(isNode));
    groupSearchButton.setAttribute('aria-pressed', String(!isNode));
    renderSearchResults();
  };
  nodeSearchButton.onclick = () => { selectToolSearch('node'); searchInput.focus(); };
  groupSearchButton.onclick = () => { selectToolSearch('group'); groupInput.focus(); };
  controlsDetails.addEventListener('toggle', () => renderSearchResults());
  syncSearchControlsFromFocusedPane = () => {
    searchPreviewing = false; searchComposing = false;
    const state = focusedSearchState();
    searchInput.value = state.query;
    fieldSelect.value = state.field;
    matchModeSelect.value = state.mode;
    modeSelect.value = state.display;
    renderSearchResults();
  };
  fieldSelect.addEventListener('change', () => { searchPreviewing = false; mutateFocusedSearch({ field: fieldSelect.value as SearchField, index: -1 }); renderSearchResults(); draw(); });
  matchModeSelect.addEventListener('change', () => { searchPreviewing = false; mutateFocusedSearch({ mode: matchModeSelect.value as SearchMatchMode, index: -1 }); renderSearchResults(); draw(); });
  modeSelect.addEventListener('change', () => { mutateFocusedSearch({ display: modeSelect.value as 'highlight' | 'show' }); draw(); });
  const updateSearchInput = () => {
    if (searchComposing) return;
    searchPreviewing = false;
    mutateFocusedSearch({ query: searchInput.value, index: -1, last: searchInput.value });
    const pane = focusedPaneState();
    if (pane.searchDebounceTimer) clearTimeout(pane.searchDebounceTimer);
    pane.searchDebounceTimer = setTimeout(() => { pane.searchDebounceTimer = null; renderSearchResults(); draw(); }, 80);
  };
  searchInput.addEventListener('input', updateSearchInput);
  searchInput.addEventListener('compositionstart', () => { searchComposing = true; });
  searchInput.addEventListener('compositionend', () => { searchComposing = false; updateSearchInput(); });
  searchInput.addEventListener('focus', () => { clearEd(); renderSearchResults(); });
  const onSearchKeyDown = (e: KeyboardEvent) => {
    if (searchComposing || e.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      mutateFocusedSearch({ index: nextSearchIndex(e.key === 'ArrowDown' ? 1 : -1) });
      searchPreviewing = true; renderSearchResults();
    } else if (e.key === 'Enter') {
      e.preventDefault(); focusSearchResult(e.shiftKey ? nextSearchIndex(-1) : searchPreviewing ? focusedSearchState().index : nextSearchIndex(1));
    }
    else if (e.key === 'Escape' && searchInput.value) {
      e.preventDefault();
      mutateFocusedSearch({ query: '', index: -1, last: '' });
      searchInput.value = '';
      renderSearchResults(); draw();
    }
  };
  searchInput.addEventListener('keydown', onSearchKeyDown);
  searchPrevBtn.onclick = () => focusSearchResult(nextSearchIndex(-1));
  searchNextBtn.onclick = () => focusSearchResult(nextSearchIndex(1));
  searchClearBtn.onclick = () => {
    mutateFocusedSearch({ query: '', index: -1, last: '' });
    searchInput.value = '';
    renderSearchResults(); draw(); searchInput.focus();
  };
  window.addEventListener('keydown', event => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'f') return;
    if ((event.target as HTMLElement)?.closest('.ns-md-editor, .ns-edge-evidence')) return;
    event.preventDefault();
    controlsDetails.open = true;
    selectToolSearch('node');
    requestAnimationFrame(() => { syncSearchControlsFromFocusedPane(); searchInput.focus(); searchInput.select(); });
  });
  // --- 聚焦窗格状态切换（用于布局/操作等需要访问 singleton 的函数）---
  const withFocusedPane = <T>(fn: () => T, paneIndex = focusedPaneIndex): T => {
    if (paneIndex === PANE_LEFT) return fn();
    const targetPane = extraPanes[paneIndex - 1];
    const targetSim = extraSims[paneIndex - 1] ?? targetPane?.simManager;
    if (!targetPane || !targetSim) return fn();
    // 只交换数据层（graph/sim/config），不交换渲染层（pixi/nodeSprites 保持原样给 pane0Draw）
    saveConfigTo(pane0Config as any);
    const savedGraph = graph, savedSim = simManager, savedUndo = undoManager;
    const savedPrimaryPins = savedFixedNodes, savedPrimaryGroups = savedGroupModes;
    const savedPrimaryAnimation = currentAnimationCancel;
    const savedTree = treeMode, savedCat = categoryMode, savedFull = fullCatMode, savedActive = activeMode;
    const savedSelNode = selNode, savedSelEdge = selEdge, savedSelGroup = selGroup;
    graph = targetPane.graph; simManager = targetSim; undoManager = targetPane.undoManager;
    savedFixedNodes = targetPane.savedFixedNodes; savedGroupModes = targetPane.savedGroupModes;
    currentAnimationCancel = targetPane.currentAnimationCancel;
    loadConfigFrom(targetPane);
    treeMode = targetPane.treeMode; categoryMode = targetPane.categoryMode; fullCatMode = targetPane.fullCatMode; activeMode = targetPane.activeMode;
    selNode = targetPane.selNode; selEdge = targetPane.selEdge; selGroup = targetPane.selGroup;
    try {
      return fn();
    } finally {
      saveConfigTo(targetPane);
      targetPane.treeMode = treeMode; targetPane.categoryMode = categoryMode; targetPane.fullCatMode = fullCatMode; targetPane.activeMode = activeMode;
      targetPane.selNode = selNode; targetPane.selEdge = selEdge; targetPane.selGroup = selGroup;
      targetPane.savedFixedNodes = savedFixedNodes; targetPane.savedGroupModes = savedGroupModes;
      targetPane.currentAnimationCancel = currentAnimationCancel;
      graph = savedGraph; simManager = savedSim; undoManager = savedUndo;
      savedFixedNodes = savedPrimaryPins; savedGroupModes = savedPrimaryGroups;
      currentAnimationCancel = savedPrimaryAnimation;
      loadConfigFrom(pane0Config as any);
      treeMode = savedTree; categoryMode = savedCat; fullCatMode = savedFull; activeMode = savedActive;
      selNode = savedSelNode; selEdge = savedSelEdge; selGroup = savedSelGroup;
    }
  };

  // --- 操作按钮 ---
  const addBtn = document.createElement('button');
  addBtn.className = 'fg-action fg-action-primary';
  addBtn.textContent = '新建节点'; addBtn.style.cssText = `font-size:${V('--fg-font-md', '0.85em')};padding:2px 8px;cursor:pointer;`;
  const temporaryNodeAnchors = new WeakSet<object>();
  // 增量添加节点到模拟（避免重启导致画面跳变）
  const addNodeToSim = (node: any) => {
    // Static views share the document's nodes. The caller already inserted the
    // node; appending a simulation copy would duplicate persisted graph data.
    if (simManager.isStaticMode()) {
      simManager.initStatic();
      return;
    }
    const manager = simManager;
    const sim = manager.getSim();
    if (sim) {
      const sn: any = { id: node.id, label: node.label, headingLevel: node.headingLevel ?? 6, tags: node.tags ?? [], x: node.x, y: node.y, _isNew: true };
      const currentNodes = sim.nodes();
      currentNodes.push(sn);
      sim.nodes(currentNodes);
      sim.alpha(0.05).alphaTarget(0.005).restart();
      sn.fx = sn.x; sn.fy = sn.y;
      temporaryNodeAnchors.add(sn);
      // 1.5s 硬固定 → 弹簧过渡释放（避免被固定节点的电荷力瞬间弹飞）
      setTimeout(() => {
        const anchorX = sn.x, anchorY = sn.y;
        let spring = 0.25;
        const relax = () => {
          if (manager.getSim() !== sim || !sim.nodes().includes(sn)) return;
          if (!temporaryNodeAnchors.has(sn) || sn.fixed || node.fixed || manager.getDragNode() === sn.id) {
            temporaryNodeAnchors.delete(sn);
            sim.alphaTarget(0);
            return;
          }
          spring *= 0.88;
          if (spring < 0.015) {
            temporaryNodeAnchors.delete(sn);
            sn.fx = null; sn.fy = null; sim.alphaTarget(0);
            return;
          }
          sn.fx = sn.x + (anchorX - sn.x) * spring;
          sn.fy = sn.y + (anchorY - sn.y) * spring;
          requestAnimationFrame(relax);
        };
        relax();
      }, 1500);
    }
  };

  const hierarchyAnimations = new WeakMap<ReturnType<typeof createSimManager>, () => void>();

  const hierarchyViewsForRuntime = (runtime: GraphRuntime) => {
    const views = new Map<ReturnType<typeof createSimManager>, GraphData>();
    for (const pane of allPaneOwners()) {
      if ((pane.index === PANE_LEFT ? primaryRuntime : pane.runtime) !== runtime) continue;
      const base = pane.index === PANE_LEFT ? simManager : pane.simManager;
      if (base) views.set(base, runtime.graph);
      const scopedSim = scopedPaneSimulationManager(pane);
      if (scopedSim && scopedSim !== base) views.set(scopedSim, scopedPaneGraph(pane));
    }
    return views;
  };

  const animateHierarchyChange = (
    runtime: GraphRuntime,
    manager: ReturnType<typeof createSimManager>,
    view: GraphData,
    previousHidden: ReadonlySet<string>,
  ) => {
    const simulation = manager.getSim();
    if (!simulation) return;
    hierarchyAnimations.get(manager)?.();
    const hidden = getCollapsedHierarchyHiddenNodeIds(view);
    const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const disappearing = simulation.nodes().filter((node: any) => !previousHidden.has(node.id) && hidden.has(node.id));
    if (!manager.isStaticMode() && view === runtime.graph && disappearing.length) {
      const positions = new Map<string, { x: number; y: number }>(disappearing.map((node: any) => [node.id, node]));
      for (const node of view.nodes) {
        const position = positions.get(node.id);
        if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
          node.x = position.x;
          node.y = position.y;
        }
      }
    }
    const retained = new Set<string>(animate ? disappearing.map((node: any) => node.id) : []);
    manager.refreshHierarchyNodes(hidden, retained);

    const startTime = performance.now();
    const animated: Array<{
      node: any;
      key: '_collapseAnim' | '_expandAnim';
      marker: { startTime: number; duration: number };
    }> = [];
    if (animate) {
      for (const node of simulation.nodes()) {
        const key = retained.has(node.id) ? '_collapseAnim' : previousHidden.has(node.id) && !hidden.has(node.id) ? '_expandAnim' : null;
        if (!key) continue;
        // Static simulations may reference persisted nodes; keep animation fields out of undo snapshots.
        const marker = { startTime, duration: ANIM_DURATION };
        Object.defineProperty(node, key, { value: marker, configurable: true });
        animated.push({ node, key, marker });
      }
    }
    if (!animated.length) return;

    const clear = () => {
      hierarchyAnimations.delete(manager);
      for (const { node, key, marker } of animated) {
        if (node[key] === marker) delete node[key];
      }
    };
    hierarchyAnimations.set(manager, clear);
    const frame = (now: number) => {
      if (hierarchyAnimations.get(manager) !== clear) return;
      const active = hierarchyViewsForRuntime(runtime).get(manager) === view;
      if (!active || manager.getSim() !== simulation || now - startTime >= ANIM_DURATION) {
        clear();
        if (active && manager.getSim() === simulation) manager.refreshHierarchyNodes(getCollapsedHierarchyHiddenNodeIds(view));
      } else requestAnimationFrame(frame);
      if (active) draw();
    };
    requestAnimationFrame(frame);
  };

  const applyHierarchyFoldForPane = (
    pane: PaneState,
    runtime: GraphRuntime,
    view: GraphData,
    nodeId: string,
    action: HierarchyFoldAction,
  ) => {
    if (!canMutateCanvasPane(pane) || paneRuntimeGraph(pane) !== runtime.graph
      || scopedPaneGraph(pane) !== view || pane.localContextProjection) return;
    const ids = new Set(getHierarchyFoldActions(view, nodeId).get(action));
    const nodes = runtime.graph.nodes.filter(node => ids.has(node.id) && !isStructureNode(node));
    if (!nodes.length) return;

    const views = [...hierarchyViewsForRuntime(runtime)].map(([manager, model]) => ({
      manager, model, previousHidden: getCollapsedHierarchyHiddenNodeIds(model),
    }));
    runtime.undoManager.pushSnapshot(runtime.graph);
    const collapsed = action === 'collapse' || action === 'collapseAll';
    for (const node of nodes) node.collapsed = collapsed;
    for (const { manager, model, previousHidden } of views) {
      animateHierarchyChange(runtime, manager, model, previousHidden);
    }
    scheduleSaveForRuntime(runtime);
    draw();
  };

  const focusedInteractionBlocked = (action: string) => {
    if (blockForTextDraft(action)) return true;
    const targetPane = focusedExtraPane();
    const runtime = targetPane?.runtime ?? primaryRuntime;
    const owner = targetPane ?? pane0;
    if (runtime.canInteract(owner)) return false;
    showToast('此图正在另一窗格的文字视图中编辑', 'warning', 3500);
    return true;
  };

  const selectAndEditFocusedNode = (nodeId: string, targetPane: PaneState | null) => {
    if (targetPane) {
      targetPane.selNode = nodeId;
      targetPane.selEdge = null;
      targetPane.selGroup = null;
    } else {
      selNode = nodeId;
      selEdge = null;
      selGroup = null;
    }
    sharedState.clearSelection?.();
    fillNode(nodeId);
  };

  const createChildNodeForPane = (parentId: string, targetPane = focusedExtraPane(), placement?: { x: number; y: number; dashed?: boolean }): string | null => {
    if (focusedInteractionBlocked('新建子节点')) return null;
    const targetGraph = targetPane?.graph ?? graph;
    if (targetGraph.settings?.sourceMode === 'vault-readonly') {
      showToast('请在 Obsidian 中编辑原文；NodeSpace 会自动重新投影', 'info', 3500);
      return null;
    }
    const parent = targetGraph.nodes.find(node => node.id === parentId);
    if (!parent || isStructureNode(parent)) return null;
    const targetSimManager = targetPane?.simManager ?? simManager;
    const simParent = targetSimManager?.getSim()?.nodes().find((node: any) => node.id === parentId);
    const px = simParent?.x ?? parent.x ?? 200;
    const py = simParent?.y ?? parent.y ?? 200;
    const childId = createNodeId(targetGraph.nodes);
    const childLevel = Math.min(6, (parent.headingLevel || 6) + 1);
    const child = {
      id: childId,
      label: '子节点',
      headingLevel: childLevel,
      tags: [],
      x: placement?.x ?? px + 60,
      y: placement?.y ?? py + 40,
      _isNew: true,
    };
    assignCreatedOrder(child, targetGraph.nodes);
    (targetPane?.undoManager ?? undoManager).pushSnapshot(targetGraph);
    targetGraph.nodes.push(child);
    targetGraph.edges.push({
      source: parentId,
      target: childId,
      label: '',
      color: '#BFBFBF',
      arrow: targetPane?.defArrow ?? defArrow,
      lineStyle: placement?.dashed ? 'dash-2' : 'solid',
      _createdAt: performance.now(),
    });
    selectAndEditFocusedNode(childId, targetPane);
    reinitializeRuntimeViews(targetPane?.runtime ?? primaryRuntime);
    if (targetPane) scheduleSaveForPane(targetPane); else scheduleSave();
    syncFocusedCommands();
    draw();
    beginNodeTitleEditForPane(targetPane ?? pane0 as unknown as PaneState, childId, true);
    return childId;
  };

  const createChildNodeInFocusedPane = () => {
    const targetPane = focusedExtraPane();
    const parentId = targetPane?.selNode ?? selNode;
    if (parentId) createChildNodeForPane(parentId, targetPane);
  };

  const changeFocusedHeading = (delta: -1 | 1, requestedNodeId?: string) => {
    if (focusedInteractionBlocked(delta < 0 ? '提升层级' : '降低层级')) return;
    const targetPane = focusedExtraPane();
    const targetGraph = targetPane?.graph ?? graph;
    if (targetGraph.settings?.sourceMode === 'vault-readonly') {
      showToast('标题层级来自 Markdown 原文，请在 Obsidian 中修改', 'info', 3500);
      return;
    }
    const nodeId = requestedNodeId ?? targetPane?.selNode ?? selNode;
    const node = nodeId ? targetGraph.nodes.find(candidate => candidate.id === nodeId) : null;
    if (!node || isStructureNode(node)) return;
    const currentLevel = Math.max(1, Math.min(6, node.headingLevel || 6));
    const nextLevel = Math.max(1, Math.min(6, currentLevel + delta));
    if (nextLevel === currentLevel) return;
    (targetPane?.undoManager ?? undoManager).pushSnapshot(targetGraph);
    node.headingLevel = nextLevel;
    node.radius = undefined;
    node.radiusMode = undefined;
    const levelRadius = [22, 19, 16, 13, 10, 7][nextLevel - 1] || 9;
    const targetSimulation = (targetPane?.simManager ?? simManager)?.getSim();
    const simNode = targetSimulation?.nodes().find((candidate: any) => candidate.id === node.id);
    if (simNode) {
      simNode.headingLevel = nextLevel;
      simNode.radius = levelRadius;
      simNode.radiusMode = undefined;
      targetSimulation.nodes(targetSimulation.nodes());
      targetSimulation.alpha(Math.max(targetSimulation.alpha(), 0.05)).restart();
    }
    if (targetPane) scheduleSaveForPane(targetPane); else scheduleSave();
    fillNode(node.id);
    syncFocusedCommands();
    draw();
  };

  const focusedMobileSelectionState = () => {
    const targetPane = focusedExtraPane();
    const targetGraph = targetPane?.graph ?? graph;
    const nodeId = targetPane ? targetPane.selNode : selNode;
    const node = nodeId ? targetGraph.nodes.find(candidate => candidate.id === nodeId) : null;
    const boxSelection = sharedState.selectedNodeIds;
    const hasSingleSelection = !!node && (boxSelection.length === 0 || (boxSelection.length === 1 && boxSelection[0] === node.id));
    const isSingleOrdinaryNode = !!node && hasSingleSelection && !isStructureNode(node);
    const level = node?.headingLevel || 6;
    return {
      hasSelection: !!node && hasSingleSelection,
      isSingleOrdinaryNode,
      canRaiseHeading: isSingleOrdinaryNode && level > 1,
      canLowerHeading: isSingleOrdinaryNode && level < 6,
    };
  };

  const createNodeInFocusedPane = (initialLabel?: string) => {
    if (focusedInteractionBlocked('新建节点')) return;
    const targetPane = focusedExtraPane();
    const targetGraph = targetPane?.graph ?? graph;
    if (targetGraph.settings?.sourceMode === 'vault-readonly') {
      showToast('这是只读文档空间；新想法请写入图空间或原文', 'info', 3500);
      return;
    }
    if (targetPane) {
      const center = targetPane.pixi?.viewport?.center ?? { x: targetPane.gw / 2, y: targetPane.gh / 2 };
      const newNode = { id: createNodeId(targetGraph.nodes), label: initialLabel?.trim() || '新记录', headingLevel: 6, tags: [], x: center.x, y: center.y, _isNew: true };
      assignCreatedOrder(newNode, targetPane.graph.nodes);
      targetPane.undoManager.pushSnapshot(targetPane.graph);
      targetPane.graph.nodes.push(newNode);
      selectAndEditFocusedNode(newNode.id, targetPane);
      targetPane.simManager.initSim();
      scheduleSaveForPane(targetPane);
      syncFocusedCommands();
      draw();
      if (!initialLabel) beginNodeTitleEditForPane(targetPane, newNode.id, true);
      return;
    }

    const center = pixi?.viewport?.center ?? { x: gw / 2, y: gh / 2 };
    const newNode = { id: createNodeId(graph.nodes), label: initialLabel?.trim() || '新记录', headingLevel: 6, tags: [], x: center.x, y: center.y, _isNew: true };
    assignCreatedOrder(newNode, graph.nodes);
    saveUndo();
    graph.nodes.push(newNode);
    selectAndEditFocusedNode(newNode.id, null);
    scheduleSave();
    addNodeToSim(newNode);
    draw();
    if (!initialLabel) beginNodeTitleEditForPane(pane0 as unknown as PaneState, newNode.id, true);
  };
  addBtn.onclick = () => createNodeInFocusedPane();
  addBtn.textContent = '+ 记录';
  addBtn.title = '记下一段内容';
  addBtn.dataset.mobileDuplicate = 'true';
  primaryRow.appendChild(addBtn);
  // 多分屏扩展数组（初始包含 pane1）
  const extraContainers: HTMLDivElement[] = [pane1Container];
  const extraPixis: (PixiLayers | null)[] = [pixi1];
  const extraSims: any[] = [simManager1];
  const extraSprites: Map<string, NodeSprite>[] = [pane1.nodeSprites];

  const allPaneOwners = (): PaneState[] => [pane0 as unknown as PaneState, ...extraPanes];
  const paneRuntimeGraph = (pane: PaneState): GraphData => pane.index === PANE_LEFT ? graph : pane.runtime.graph;
  const readPaneGraphIdentity = (pane: PaneState): PaneGraphIdentity | null => {
    if (pane.index !== PANE_LEFT && !extraPanes.includes(pane)) return null;
    return {
      pane, adapter, runtime: paneRuntime(pane), graph: paneRuntimeGraph(pane),
      load: paneGraphLoads.get(pane), focused: pane === focusedPaneState(),
    };
  };
  const readPaneViewIdentity = (pane: PaneState): PaneViewIdentity | null => {
    const identity = readPaneGraphIdentity(pane);
    if (!identity) return null;
    const layers = panePixi(pane);
    return layers
      ? { ...identity, layers, scopedGraph: scopedPaneGraph(pane), mode: pane.activeMode }
      : null;
  };
  const mediaTextEditorForPane = (pane: PaneState | undefined, node: any, field: 'note' | 'mediaUrl') => {
    if (!pane || !canMutateCanvasPane(pane) || !paneRuntimeGraph(pane).nodes.includes(node)) return null;
    const runtime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
    return createMediaTextEditor({
      getGraph: () => paneRuntimeGraph(pane), node, field,
      canMutate: () => canMutateCanvasPane(pane),
      saveUndo: destination => runtime.undoManager.pushSnapshot(destination),
      onChange: () => {
        for (const owner of allPaneOwners()) {
          if ((owner.index === PANE_LEFT ? primaryRuntime : owner.runtime) !== runtime) continue;
          const simulated = scopedPaneSimulationManager(owner)?.getSim()?.nodes()?.find((candidate: any) => candidate.id === node.id);
          if (simulated && simulated !== node) simulated[field] = node[field];
        }
        scheduleSaveForRuntime(runtime);
        if (focusedPaneState() === pane && pane.selNode === node.id) fillNode(node.id);
        syncFocusedCommands(); rafDraw();
      },
    });
  };
  const canMutateCanvasPane = (pane: PaneState): boolean => {
    const runtime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
    if (!allPaneOwners().includes(pane) || !appShell.isConnected || !panePixi(pane)
      || pane.index !== PANE_LEFT && (!splitActive || pane.canvasContainer.style.display === 'none')) return false;
    return paneRuntimeGraph(pane).settings?.sourceMode !== 'vault-readonly'
      && !pane.textViewActive && !runtime.textEditActive && runtime.canInteract(pane);
  };
  const createPaneNodeTextChange = (pane: PaneState, id: string, field: NodeTextField) => {
    const destination = paneRuntimeGraph(pane);
    const node = destination.nodes.find(candidate => candidate.id === id);
    if (!node || !canMutateCanvasPane(pane) || isPaneStructureProxyNode(pane.structureView, id)
      || isCrossSpaceProxyNode(scopedPaneGraph(pane).nodes.find(candidate => candidate.id === id))) return null;

    const runtime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
    const initialValue = node[field] ?? '';
    const isCurrent = () => canMutateCanvasPane(pane) && paneRuntimeGraph(pane) === destination
      && destination.nodes.includes(node) && (node[field] ?? '') === initialValue;
    const commit = (value: string) => {
      const editor = createNodeTextEditor({
        getGraph: () => paneRuntimeGraph(pane),
        getSelectedNode: () => node,
        canMutate: isCurrent,
        saveUndo: () => runtime.undoManager.pushSnapshot(destination),
        onChange: () => {
          if (field === 'label' && isStructureNode(node)) syncStructureCollections(destination);
          const managers = new Set([runtime.simManager]);
          for (const owner of allPaneOwners()) {
            if ((owner.index === PANE_LEFT ? primaryRuntime : owner.runtime) === runtime) managers.add(scopedPaneSimulationManager(owner));
          }
          for (const manager of managers) {
            const simulated = manager?.getSim()?.nodes().find((candidate: any) => candidate.id === id);
            if (simulated) simulated[field] = node[field];
          }
          scheduleSaveForRuntime(runtime);
          if (focusedPaneState() === pane && pane.selNode === id) fillNode(id);
          scheduleNameRender();
        },
      });
      editor.begin(field);
      editor.update(field, value);
      editor.end();
    };
    return { node, initialValue, isCurrent, commit };
  };

  const noteEditSessionForPane = (pane: PaneState, id: string): NodeNoteEdit | null => {
    const change = createPaneNodeTextChange(pane, id, 'note');
    return change ? { note: change.initialValue, commit: change.commit } : null;
  };

  const beginNodeNoteEditForPane = (pane: PaneState, id: string): boolean => {
    const change = createPaneNodeTextChange(pane, id, 'note');
    const px = panePixi(pane);
    if (!change || !px) return false;
    const live = scopedPaneSimulationManager(pane)?.getSim()?.nodes().find((candidate: any) => candidate.id === id) ?? change.node;
    const canvas = px.app.canvas.getBoundingClientRect();
    const point = px.viewport.toScreen(live.x, live.y);
    const radius = live._semanticCard?.form === 'card' ? live._semanticCard.width / 2 : getNodeVisualRadius(live);
    return selectedNotePreview.show(change.node.label ?? '', change.initialValue, canvas.left + point.x, canvas.top + point.y,
      radius * px.viewport.scale.x, canvas, () => ({ note: change.initialValue, commit: change.commit })) && selectedNotePreview.edit();
  };

  const beginNodeTitleEditForPane = (pane: PaneState, id: string, selectContents = false, caretOffset?: number): boolean => {
    const change = createPaneNodeTextChange(pane, id, 'label');
    if (!change) return false;
    const { node } = change;

    if (focusedPaneState() !== pane) switchFocusedPane(pane.index);
    if (pane.selNode !== id) fillNode(id);
    selectedNotePreview.hide();

    let hiddenTitle: NodeSprite | undefined;
    let cancelKeyboardReveal: (() => void) | undefined;
    const restoreTitle = () => {
      cancelKeyboardReveal?.();
      if (!hiddenTitle) return;
      hiddenTitle.titleEditing = false;
      expandedNodeTitle.setEditing(hiddenTitle, false);
      if (!hiddenTitle.label.destroyed) hiddenTitle.label.renderable = !hiddenTitle.formulaTitleBounds && !hiddenTitle.titleExpanded;
      hiddenTitle = undefined;
      syncExpandedNodeTitle();
      panePixi(pane)?.app.render();
    };

    return inlineNodeTitle.begin({
      label: change.initialValue,
      selectContents,
      caretOffset,
      fontFamily: (pane.index === PANE_LEFT ? fontFamily : pane.fontFamily) || DEFAULT_CANVAS_FONT,
      restoreTitle,
      revealOnKeyboard: (input, anchor) => {
        if (focusedPaneState() !== pane || pane.selNode !== id) return;
        cancelKeyboardReveal?.();
        cancelKeyboardReveal = revealEditedSelection(input, anchor) || undefined;
      },
      anchor: () => {
        const px = panePixi(pane);
        if (!px || !change.isCurrent() || focusedPaneState() !== pane || pane.selNode !== id) return null;
        const sprite = (pane.index === PANE_LEFT ? nodeSprites : extraSprites[pane.index - 1])?.get(id);
        const { viewport } = px;
        const canvas = px.app.canvas.getBoundingClientRect();
        const scaleX = canvas.width / (viewport.screenWidth || canvas.width || 1);
        const scaleY = canvas.height / (viewport.screenHeight || canvas.height || 1);
        const title = sprite?.label;
        const bounds = renderedNodeTitleHitBounds(sprite, viewport, undefined, undefined, sprite === hiddenTitle);
        const expanded = sprite && expandedNodeTitle.anchorFor(sprite);
        if (bounds && sprite && title) {
          const start = viewport.toScreen(bounds.left, bounds.top);
          const end = viewport.toScreen(bounds.right, bounds.bottom);
          const height = (end.y - start.y) * scaleY;
          const formula = sprite.formulaTitleBounds;
          const fontSize = title.style.fontSize * height / Math.max(1, formula?.height ?? title.bounds.height) * (formula?.scale ?? 1);
          const fill = title.style.fill;
          const color = typeof fill === 'number' ? `#${fill.toString(16).padStart(6, '0')}` : typeof fill === 'string' ? fill : undefined;
          if (hiddenTitle !== sprite) {
            restoreTitle();
            hiddenTitle = sprite;
            sprite.titleEditing = true;
            expandedNodeTitle.setEditing(sprite, true);
            title.renderable = false;
            px.app.render();
          }
          if (expanded) return { ...expanded, canvas };
          return { x: canvas.left + start.x * scaleX, y: canvas.top + start.y * scaleY,
            width: (end.x - start.x) * scaleX, height, fontSize, fontWeight: title.style.fontWeight, color,
            startAligned: title.anchor.x === 0, canvas };
        }
        const simulated = scopedPaneSimulationManager(pane)?.getSim()?.nodes().find((candidate: any) => candidate.id === id) ?? node;
        const point = viewport.toScreen(simulated.x, simulated.y + getNodeVisualRadius(simulated) + 3);
        return { x: canvas.left + point.x * scaleX, y: canvas.top + point.y * scaleY,
          width: 0, height: 18, fontSize: 15 * viewport.scale.y * scaleY, startAligned: false, canvas };
      },
      commit: change.commit,
    });
  };

  function activateRenderedNodeTitle(pane: PaneState, id: string, caretOffset?: number): boolean {
    if (pickReadingRouteNode(pane, id)) return true;
    if (paneRuntimeGraph(pane).settings?.sourceMode !== 'vault-readonly') return beginNodeTitleEditForPane(pane, id, false, caretOffset);
    const node = scopedPaneGraph(pane).nodes.find(candidate => candidate.id === id);
    if (markdownProjectionTarget(pane, node)?.kind !== 'section') return false;
    void openMarkdownSourceEditor(pane, node, 'title');
    return true;
  }

  function syncExpandedNodeTitle() {
    const pane = focusedPaneState();
    const layers = panePixi(pane);
    const sprites = pane.index === PANE_LEFT ? nodeSprites : extraSprites[pane.index - 1];
    const id = pane.selNode;
    const sprite = id ? sprites?.get(id) : undefined;
    const source = sprite?.compactTitleSource;
    if (!layers || !id || !sprite || !source || pane.activeMode !== 'auto' || pane.textViewActive || pane.linkMode || pane.draggingNode
      || sprite.container.culled || !sprite.container.visible || layers.viewport.scale.x < .26
      || appShell.querySelector('.ns-home[open], .fg-workbench-handoff, [aria-modal="true"]')) {
      expandedNodeTitle.clear();
      return;
    }
    const { label, formulaTitleBounds: formula } = sprite;
    const clipped = formula ? formula.scale < .92 || formula.height > label.style.fontSize * 2.75
      : label.text.endsWith('…') && label.text.replace(/\s/g, '') !== source.replace(/\s/g, '');
    const { viewport } = layers;
    const bounds = clipped && renderedNodeTitleHitBounds(sprite, viewport, undefined, undefined, true);
    if (!bounds) { expandedNodeTitle.clear(); return; }
    const canvas = layers.app.canvas.getBoundingClientRect();
    const visual = window.visualViewport;
    const viewportLeft = visual?.offsetLeft ?? 0, viewportTop = visual?.offsetTop ?? 0;
    const frame = { left: Math.max(canvas.left, viewportLeft) + 9, top: Math.max(canvas.top, viewportTop) + 9,
      right: Math.min(canvas.right, viewportLeft + (visual?.width ?? innerWidth)) - 9,
      bottom: Math.min(canvas.bottom, viewportTop + (visual?.height ?? innerHeight)) - 9 };
    const sx = canvas.width / (viewport.screenWidth || 1), sy = canvas.height / (viewport.screenHeight || 1);
    const screen = (box: RevealRect): RevealRect => {
      const a = viewport.toScreen(box.left, box.top), b = viewport.toScreen(box.right, box.bottom);
      return { left: canvas.left + a.x * sx, top: canvas.top + a.y * sy, right: canvas.left + b.x * sx, bottom: canvas.top + b.y * sy };
    };
    const footprint = (candidate: NodeSprite): RevealRect => {
      const { container, circle } = candidate;
      const local = circle.getLocalBounds().rectangle;
      return screen({ left: container.x + local.x * container.scale.x, top: container.y + local.y * container.scale.y,
        right: container.x + (local.x + local.width) * container.scale.x, bottom: container.y + (local.y + local.height) * container.scale.y });
    };
    const original = screen(bounds);
    const node = footprint(sprite);
    if (node.right < frame.left || node.left > frame.right || node.bottom < frame.top || node.top > frame.bottom) {
      expandedNodeTitle.clear();
      return;
    }
    const obstacles: RevealRect[] = [editorShell, floatingTop, windowControls, sidebar.sidebar, editCtx.editPanel,
      document.querySelector<HTMLElement>('.fg-mobile-toolbar')]
      .filter((element): element is HTMLElement => Boolean(element && getComputedStyle(element).visibility !== 'hidden'))
      .map(element => element.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
    for (const candidate of sprites!.values()) {
      if (candidate === sprite || candidate.container.culled || !candidate.container.visible || candidate.container.alpha < .15) continue;
      const point = viewport.toScreen(candidate.container.x, candidate.container.y);
      const x = canvas.left + point.x * sx, y = canvas.top + point.y * sy;
      if (Math.abs(x - original.left) > 520 || Math.abs(y - original.top) > 235) continue;
      obstacles.push(footprint(candidate));
      const title = renderedNodeTitleHitBounds(candidate, viewport);
      if (title) obstacles.push(screen(title));
    }
    const theme = getTheme(pane.graphTheme);
    const fontSize = label.style.fontSize * label.scale.y * sprite.container.scale.y * viewport.scale.y * sy;
    expandedNodeTitle.update({
      sprite, source, node, frame, obstacles, ink: theme.labelColor, paper: theme.canvasBackground,
      fontFamily: pane.fontFamily || DEFAULT_CANVAS_FONT,
      rename: caretOffset => {
        const current = scopedPaneGraph(pane).nodes.find(candidate => candidate.id === id);
        activateRenderedNodeTitle(pane, id, current?.label === source ? caretOffset : undefined);
      },
      anchor: { x: original.left, y: original.top, width: original.right - original.left,
        height: original.bottom - original.top, fontSize, fontWeight: label.style.fontWeight,
        color: theme.labelColor, startAligned: true, canvas },
    });
  }

  const renderedEdgeForPane = (pane: PaneState, edge: GraphEdge) => {
    const layers = panePixi(pane);
    const visibility = layers && canvasHitVisibility.get(layers);
    return visibility?.graph === scopedPaneGraph(pane) ? visibility.edgeGeometry.get(edge) : undefined;
  };
  const renderedRoutePoints = ({ route, clearance }: RenderedEdgeGeometry) =>
    clearance?.points ?? (route.kind === 'line' ? [route.start, route.end] : sampleSemanticEdgeRoute(route));
  const renderedEdgeHitRoute = (pane: PaneState, edge: GraphEdge) => {
    const geometry = renderedEdgeForPane(pane, edge);
    return geometry && renderedRoutePoints(geometry);
  };

  const visibleEdgeCaptionBounds = (layers: PixiLayers, rendered: RenderedEdgeGeometry | undefined) => {
    const label = rendered?.caption;
    const bounds = rendered?.captionPlacement?.bounds;
    if (!bounds || !label?.parent || !label.renderable || !label.visible || label.alpha < .1) return;
    if ((bounds.right - bounds.left) * layers.viewport.scale.x >= 4
      && (bounds.bottom - bounds.top) * layers.viewport.scale.y >= 4) return bounds;
  };
  const renderedEdgeCaptionBounds = (pane: PaneState, edge: GraphEdge) => {
    const layers = panePixi(pane);
    if (layers) return visibleEdgeCaptionBounds(layers, renderedEdgeForPane(pane, edge));
  };

  const edgeCaptionTarget = (pane: PaneState, index: number) => {
    const view = scopedPaneGraph(pane);
    const modelEdge = view.edges[index];
    const originalIndex = originalEdgeIndexForPane(pane, index);
    const destination = paneRuntimeGraph(pane);
    if (originalIndex === null || !modelEdge || modelEdge._dyingAt || modelEdge._structureMembership
      || isCrossSpaceProxyEdge(modelEdge)) return null;
    const edge = destination.edges[originalIndex];
    return edge === modelEdge ? { view, modelEdge, originalIndex, destination, edge } : null;
  };

  const beginEdgeCaptionEditForPane = (pane: PaneState, index: number, pointer?: EdgeCaptionPoint, expected?: GraphEdge): boolean => {
    if (!canMutateCanvasPane(pane) || pane.linkMode) return false;
    inlineEdgeCaption.finish(true);
    if (focusedPaneState() !== pane) switchFocusedPane(pane.index);
    saveCurrent();
    const binding = edgeCaptionTarget(pane, index);
    if (!binding || (expected && binding.edge !== expected) || !renderedEdgeForPane(pane, binding.edge)) return false;
    const { view, modelEdge, originalIndex, destination, edge } = binding;
    const runtime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
    const initial = String(edge.label ?? '');
    const source = edgeEndpoint(edge.source), target = edgeEndpoint(edge.target);
    const isCurrent = () => canMutateCanvasPane(pane) && focusedPaneState() === pane && pane.selEdge === index
      && paneRuntimeGraph(pane) === destination && scopedPaneGraph(pane) === view
      && destination.edges[originalIndex] === edge && view.edges[index] === modelEdge && !edge._dyingAt
      && edgeEndpoint(edge.source) === source && edgeEndpoint(edge.target) === target && String(edge.label ?? '') === initial;
    const anchor = () => {
      const layers = panePixi(pane);
      const geometry = renderedEdgeForPane(pane, modelEdge);
      if (!isCurrent() || !layers || !geometry) return null;
      const { viewport } = layers;
      const canvas = layers.app.canvas.getBoundingClientRect();
      const sx = canvas.width / (viewport.screenWidth || canvas.width || 1);
      const sy = canvas.height / (viewport.screenHeight || canvas.height || 1);
      const progressValues = Array.from({ length: 33 }, (_, step) => step / 32);
      const placement = geometry.captionPlacement;
      if (placement && !progressValues.includes(placement.progress)) progressValues.push(placement.progress);
      const samples = progressValues.map(progress => {
        const { point: world } = samplePaintedEdge(geometry.route, geometry.clearance, progress);
        const screen = viewport.toScreen(world.x, world.y);
        return { progress, x: canvas.left + screen.x * sx, y: canvas.top + screen.y * sy };
      });
      const label = geometry.caption;
      const captionPoint = placement && viewport.toScreen((placement.bounds.left + placement.bounds.right) / 2, placement.bounds.bottom);
      const caption = captionPoint && {
        x: canvas.left + captionPoint.x * sx, bottom: canvas.top + captionPoint.y * sy, progress: placement.progress,
        width: (placement.bounds.right - placement.bounds.left) * viewport.scale.x * sx,
        height: (placement.bounds.bottom - placement.bounds.top) * viewport.scale.y * sy,
      };
      const topInset = document.documentElement.classList.contains('has-mobile-toolbar') ? graphTopClearance(canvas) : 0;
      return { canvas, topInset, samples, caption, font: pane.fontFamily || DEFAULT_CANVAS_FONT,
        fontSize: (label?.style.fontSize || 11) * viewport.scale.y * sy,
        ink: getTheme(pane.graphTheme).labelColor, color: geometry.captionTone ?? geometry.color };
    };
    selectedNotePreview.hide();
    clearEd();
    pane.selNode = pane.selGroup = null;
    pane.selEdge = index;
    syncFocusedCommands();
    draw();
    const first = anchor();
    if (!first) return false;
    const caption = first.caption;
    const nearCaption = caption && (!pointer || (Math.abs(pointer.x - caption.x) <= caption.width / 2 + 3
      && pointer.y >= caption.bottom - caption.height - 3 && pointer.y <= caption.bottom + 3));
    const progress = nearCaption ? caption.progress : closestEdgeCaptionProgress(first.samples, pointer);
    inlineCaptionEdges.set(pane, modelEdge);
    syncFocusedCommands();
    draw();
    const opened = inlineEdgeCaption.begin({
      value: initial, progress, anchor,
      focusCanvas: () => { if (focusedPaneState() === pane) focusPaneCanvas(pane); },
      end: value => {
        inlineCaptionEdges.delete(pane);
        if (value !== undefined && value !== initial.trim() && isCurrent()) {
          runtime.undoManager.pushSnapshot(destination);
          edge.label = value;
          scheduleSaveForRuntime(runtime);
        }
        syncFocusedCommands();
        draw();
      },
    });
    if (!opened) {
      inlineCaptionEdges.delete(pane);
      syncFocusedCommands();
      draw();
    }
    return opened;
  };

  const commitCreatedPaneNodes = (pane: PaneState, destination: GraphData, nodes: any[], structureId: string | null,
    edges: any[] = [], showProperties = true): boolean => {
    if (!canMutateCanvasPane(pane) || paneRuntimeGraph(pane) !== destination
      || (pane.structureView?.structureId ?? null) !== structureId || nodes.length === 0) return false;
    const runtime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
    const ids = new Set(destination.nodes.map(node => String(node.id)));
    for (const node of nodes) {
      if (ids.has(String(node.id))) return false;
      ids.add(String(node.id));
    }
    if (edges.some(edge => !ids.has(String(typeof edge.source === 'object' ? edge.source.id : edge.source))
      || !ids.has(String(typeof edge.target === 'object' ? edge.target.id : edge.target)))) return false;
    if (structureId) {
      const preview = { ...destination, nodes: [...destination.nodes, ...nodes] };
      if (nodes.some(node => previewStructureMembershipTransaction(preview,
        { action: 'add', structureId, nodeId: node.id }).status !== 'changed')) return false;
    }
    // Check order capacity without repairing the live document before its snapshot.
    assignCreatedOrders(nodes, destination.nodes.map(node => ({ ...node })));
    if (!showProperties && focusedPaneState() === pane && editCtx.editPanel.style.display !== 'none') {
      void saveCurrent();
      clearEd();
    }
    runtime.undoManager.pushSnapshot(destination);
    assignCreatedOrders(nodes, destination.nodes);
    destination.nodes.push(...nodes);
    destination.edges.push(...edges);
    if (structureId) for (const node of nodes) {
      transactStructureMembership(destination, { action: 'add', structureId, nodeId: node.id });
    }
    scheduleSaveForRuntime(runtime);
    reinitializeRuntimeViews(runtime);
    pane.selNode = nodes[0].id; pane.selEdge = null; pane.selGroup = null;
    if (showProperties && focusedPaneState() === pane) fillNode(nodes[0].id);
    syncFocusedCommands(); draw();
    return true;
  };
  const duplicateNodeForPane = (pane: PaneState, nodeId: string, expectedGraph = paneRuntimeGraph(pane)): string | null => {
    if (!canMutateCanvasPane(pane) || paneRuntimeGraph(pane) !== expectedGraph) return null;
    const node = expectedGraph.nodes.find(candidate => candidate.id === nodeId);
    if (!node || node._structureInteriorProxy || node._localContextProxy) return null;
    const copy = prepareGraphCopy(expectedGraph, { nodes: [node], edges: [] },
      { x: (node.x || 0) + 60, y: (node.y || 0) + 40 });
    return commitCreatedPaneNodes(pane, expectedGraph, copy.nodes, pane.structureView?.structureId ?? null)
      ? copy.nodes[0].id : null;
  };
  const canvasMediaImportAvailable = (pane: PaneState) => {
    const runtime = paneRuntime(pane);
    return !mountWritesPaused && !runtime.externalConflict && !runtime.fileOperationActive && canMutateCanvasPane(pane);
  };
  const wordSea = createWordSea(appShell);
  const wordSeaSettings = new WeakMap<PaneState, {
    graph: GraphData; enabled: boolean; revision: number; local: WordSeaEntry[]; online: WordSeaEntry[];
    parked: ParkedWordSeaEntry[];
    topic?: string; request?: AbortController; follow?: ReturnType<typeof createWordSeaFollow>; followMode?: 'node' | 'context';
  }>();
  let activeWordSeaFollow: ReturnType<typeof createWordSeaFollow> | undefined;
  resetWordSea = pane => {
    const state = wordSeaSettings.get(pane);
    state?.request?.abort();
    state?.follow?.stop();
    wordSeaSettings.delete(pane);
    if (activeWordSeaFollow === state?.follow) activeWordSeaFollow = undefined;
    if (pane === focusedPaneState()) wordSea.sync();
  };
  const canUseWordSea = (pane: PaneState) => !!panePixi(pane) && !pane.textViewActive
    && !pane.structureView && !pane.localContextProjection && !isVaultLocationTabId(paneLoadedTab(pane))
    && ['auto', 'force'].includes(pane.activeMode);
  const wordSeaCanvasActive = (pane: PaneState, graph: GraphData) => pane === focusedPaneState()
    && paneRuntimeGraph(pane) === graph && canUseWordSea(pane) && !!panePixi(pane)?.app.canvas.isConnected
    && !document.querySelector('.ns-home[open], .ns-home.is-departing, .fg-workbench-handoff');

  syncWordSea = (repaint = false) => {
    const pane = focusedPaneState(), layers = panePixi(pane), state = wordSeaSettings.get(pane);
    const usable = state?.enabled && layers && state.graph === paneRuntimeGraph(pane) && canUseWordSea(pane);
    const follow = usable ? state.follow : undefined;
    if (activeWordSeaFollow !== follow) activeWordSeaFollow?.stop();
    activeWordSeaFollow = follow;
    if (!usable) { wordSea.sync(); return; }
    follow?.sync();
    const { graph } = state, runtime = paneRuntime(pane), theme = getTheme(pane.graphTheme);
    if (state.revision !== runtime.changeRevision) {
      state.revision = runtime.changeRevision;
      state.local = graphWordSeaEntries(graph.nodes);
    }
    const active = () => state.enabled && panePixi(pane) === layers && wordSeaCanvasActive(pane, graph);
    const interactive = () => active() && !pane.linkMode && !pane.draggingNode && !tidyPreview && !graphPathSession && !foldedRelationPreview && !overview.open
      && !hasOpenContextMenu() && !document.documentElement.classList.contains('has-media-reader')
      && !appShell.classList.contains('is-markdown-editor-open') && !appShell.classList.contains('is-reading-evidence-comparison')
      && !document.querySelector('[aria-modal="true"]')
      && canvasMediaImportAvailable(pane);
    const readCanvas = () => {
      const visible = canvasHitVisibility.get(layers), canvas = canvasImageScenes.get(layers);
      if (visible?.graph === graph && canvas?.graph === graph) return { visible, canvas };
    };
    const nodeAt = (surface: NonNullable<ReturnType<typeof readCanvas>>, point: { x: number; y: number }, padding: number) => {
      const { canvas, visible } = surface;
      const nodes = canvas.nodes.filter(node => !visible.hiddenNodes.has(node.id) && !node._dying);
      return hitTestNode(point.x, point.y, nodes, padding, {
        titleBounds: node => renderedNodeTitleHitBounds(canvas.sprites.get(node.id), layers.viewport, point.x, point.y),
      });
    };
    const asTarget = (node: GraphData['nodes'][number]): WordSeaTarget | undefined => {
      if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) return;
      const stored = graph.nodes.find(candidate => candidate.id === node.id);
      if (!stored || stored._dying || isCrossSpaceProxyNode(stored)) return;
      const card = pane.activeMode === 'auto' && node._semanticCard?.form === 'card' ? node._semanticCard : undefined;
      const radius = getNodeVisualRadius(node);
      return { id: node.id, label: String(stored.label ?? '').trim() || '未命名节点', x: node.x, y: node.y,
        halfWidth: card?.width / 2 || radius, halfHeight: card?.height / 2 || radius };
    };
    const targetById = (id: string) => {
      const surface = readCanvas();
      if (!surface || surface.visible.hiddenNodes.has(id)) return;
      return asTarget(surface.canvas.nodes.find(node => node.id === id && !node._dying));
    };
    const snapWord = ({ x, y }: { x: number; y: number }) => {
      if (!pane.gridSnapEnabled && !pane.partialGridSnap) return { x, y };
      const [sx, sy] = snapPosToGrid(x, y, pane.gridSp);
      return { x: sx, y: sy };
    };
    const linkPlacement = (point: { x: number; y: number }) => {
      const surface = readCanvas(), position = snapWord(point);
      if (surface && !nodeAt(surface, position, 8)) return position;
    };
    const markerFrame = (canvas: DOMRect) => {
      const visual = window.visualViewport;
      const left = Math.max(canvas.left, visual?.offsetLeft ?? 0) + 10;
      const right = Math.min(canvas.right, (visual?.offsetLeft ?? 0) + (visual?.width ?? innerWidth)) - 10;
      const top = Math.max(canvas.top, visual?.offsetTop ?? 0) + 10;
      const bottom = Math.min(canvas.bottom, (visual?.offsetTop ?? 0) + (visual?.height ?? innerHeight)) - 10;
      let safeLeft = left, safeRight = right;
      let safeTop = Math.max(top, canvas.top + graphTopClearance(canvas) + 9), safeBottom = bottom;
      const overlapsPane = (rect: DOMRect) => rect.width > 0 && rect.height > 0
        && rect.right > left && rect.left < right && rect.bottom > top && rect.top < bottom;
      const tree = sidebar.sidebar.getBoundingClientRect(), inspector = editCtx.editPanel.getBoundingClientRect();
      if (overlapsPane(tree) && tree.left < left + 20) safeLeft = Math.max(safeLeft, tree.right + 9);
      if (overlapsPane(inspector) && inspector.right > right - 24) safeRight = Math.min(safeRight, inspector.left - 9);
      for (const element of [statsEl, document.querySelector('.fg-mobile-toolbar')]) {
        if (!element || getComputedStyle(element).visibility === 'hidden') continue;
        const box = element.getBoundingClientRect();
        if (overlapsPane(box) && box.bottom >= bottom - 25) safeBottom = Math.min(safeBottom, box.top - 8);
      }
      if (safeRight - safeLeft < 120) { safeLeft = left; safeRight = right; }
      if (safeBottom - safeTop < 148) { safeTop = top; safeBottom = bottom; }
      if (safeRight - safeLeft < 100) { safeLeft = canvas.left + 8; safeRight = canvas.right - 8; }
      if (safeBottom - safeTop < 148) { safeTop = canvas.top + 8; safeBottom = canvas.bottom - 8; }
      return { left: safeLeft - canvas.left, top: safeTop - canvas.top,
        right: safeRight - canvas.left, bottom: safeBottom - canvas.top };
    };
    wordSea.sync({ layers, graph, ink: theme.labelColor, accent: theme.accentColor ?? theme.labelColor,
      fontFamily: pane.fontFamily, local: state.local, online: follow?.entries ?? state.online,
      parked: state.parked, markerFrame,
      reefs: () => {
        const surface = readCanvas();
        if (!surface) return [];
        const { viewport } = layers;
        const corner = viewport.toWorld(0, 0);
        const end = viewport.toWorld(viewport.screenWidth, viewport.screenHeight);
        const margin = 280 / viewport.scale.x;
        return surface.canvas.nodes.flatMap(node => {
          const { x, y } = node;
          if (node._dying || surface.visible.hiddenNodes.has(node.id) || !Number.isFinite(x) || !Number.isFinite(y)) return [];
          const card = node._semanticCard?.form === 'card' ? node._semanticCard : undefined;
          const radius = card ? Math.max(getNodeVisualRadius(node), Math.min(card.width, card.height) * .48) : getNodeVisualRadius(node);
          const padding = radius * 2 + margin;
          if (x < corner.x - padding || x > end.x + padding || y < corner.y - padding || y > end.y + padding) return [];
          return [{ x, y, radius }];
        });
      },
      recover: (world, landing, arrived) => {
        if (!interactive()) return;
        const { viewport } = layers;
        const anchor = viewport.toWorld(landing.x, landing.y);
        const position = { x: viewport.center.x + world.x - anchor.x, y: viewport.center.y + world.y - anchor.y };
        viewport.plugins.remove('animate');
        viewport.plugins.get('decelerate')?.reset();
        if (viewport.pause || matchMedia('(prefers-reduced-motion: reduce)').matches) {
          viewport.moveCenter(position.x, position.y);
          scheduleSpaceViewportSave(pane);
          drawViewport(pane);
          requestAnimationFrame(arrived);
          return;
        }
        viewport.animate({ position, time: 255, ease: EASING.easeInOut, removeOnInterrupt: true,
          callbackOnComplete: () => requestAnimationFrame(arrived) });
        const animation = viewport.plugins.get('animate');
        return () => { if (animation && viewport.plugins.get('animate') === animation) viewport.plugins.remove('animate'); };
      },
      active, interactive,
      occupied: (point, alreadyHeld) => {
        const surface = readCanvas();
        if (!surface || nodeAt(surface, point, alreadyHeld ? 0 : pane.nodeExpand)
          || hitPaneStructureBoundary(pane, point.x, point.y, 4)) return true;
        if (alreadyHeld) return false;
        const { visible } = surface;
        const edges = new Map(visible.edgeGeometry);
        for (const folded of visible.foldedLinks.values()) edges.set(folded.edge, folded.geometry);
        return hitTestEdge(point.x, point.y, [...edges.keys()], [], pane.lineExpand, {
          renderedRoute: edge => renderedRoutePoints(edges.get(edge)!),
          captionBounds: edge => edges.get(edge)?.captionPlacement?.bounds,
          captionPadding: 2 / layers.viewport.scale.x,
        }) !== null;
      },
      targetAt: point => {
        const surface = readCanvas();
        if (!surface) return;
        const exact = nodeAt(surface, point, 0);
        return asTarget(exact ?? nodeAt(surface, point, 9 / layers.viewport.scale.x));
      },
      targetById, linkPlacement,
      keep: (entry, position, targetId) => {
        if (!interactive() || (targetId && !targetById(targetId))) return false;
        const placed = targetId ? linkPlacement(position) : snapWord(position);
        if (!placed) return false;
        const { x, y } = placed;
        const node = { id: createNodeId(graph.nodes), label: entry.text, x, y, fixed: true, fx: x, fy: y,
          headingLevel: 6, tags: [], _isNew: true, ...(entry.url ? { hyperlink: entry.url } : {}) };
        const edges = targetId ? [{ source: node.id, target: targetId, label: '', color: '#BFBFBF', arrow: pane.defArrow,
          _createdAt: performance.now() }] : [];
        return commitCreatedPaneNodes(pane, graph, [node], null, edges, false);
      },
      focusCanvas: () => focusPaneCanvas(pane),
    });
    if (repaint) wordSea.repaint();
  };
  document.addEventListener('visibilitychange', () => syncWordSea(true));

  const toggleWordSea = (pane: PaneState) => {
    if (!canUseWordSea(pane)) return;
    const graph = paneRuntimeGraph(pane);
    let state = wordSeaSettings.get(pane);
    if (state?.graph !== graph) {
      state?.request?.abort();
      state?.follow?.stop();
      state = { graph, enabled: false, revision: -1, local: [], online: [], parked: [] };
      wordSeaSettings.set(pane, state);
    }
    state.enabled = !state.enabled;
    if (!state.enabled) {
      state.request?.abort();
      state.request = undefined;
      state.follow?.stop();
      state.follow = undefined;
      state.followMode = undefined;
    }
    syncWordSea(true);
  };

  const toggleWordSeaFollow = async (pane: PaneState, mode: 'node' | 'context' = 'node') => {
    const state = wordSeaSettings.get(pane);
    if (!state?.enabled || !wordSeaCanvasActive(pane, state.graph)) return;
    if (state.follow && state.followMode === mode) {
      state.follow.stop();
      state.follow = undefined;
      state.followMode = undefined;
    } else {
      const question = mode === 'node' ? '开启随节点联网？词海只把当前窗格所选节点的标题发给维基百科，用相关词条补充背景。'
        : '开启自动联想？词海会根据当前图可见节点的短标题、标签和相邻关系挑选关键词，发给维基百科搜索。';
      if (!await confirmAction(question, { confirm: '开启' })
        || wordSeaSettings.get(pane) !== state || !state.enabled || !wordSeaCanvasActive(pane, state.graph)) return;
      state.request?.abort();
      state.follow?.stop();
      state.request = undefined;
      state.online = [];
      state.followMode = mode;
      let plan: WordSeaSearchPlan | undefined;
      let planRevision = -1, planSelection: string | null, hiddenCount = -1;
      state.follow = createWordSeaFollow(() => {
        if (!state.enabled || document.hidden || !wordSeaCanvasActive(pane, state.graph)) return '';
        const layers = panePixi(pane);
        const visible = layers && canvasHitVisibility.get(layers);
        if (visible?.graph !== state.graph) return '';
        const selected = pane.selNode && !visible.hiddenNodes.has(pane.selNode) ? pane.selNode : null;
        if (mode === 'node') return selected ? wordSeaNodeTopic(state.graph.nodes.find(node => node.id === selected)) : '';
        const revision = paneRuntime(pane).changeRevision;
        if (!plan || planRevision !== revision || planSelection !== selected || hiddenCount !== visible.hiddenNodes.size
          || plan.nodeIds.some(id => visible.hiddenNodes.has(id))) {
          plan = planWordSeaSearch(state.graph, selected, visible.hiddenNodes);
          planRevision = revision;
          planSelection = selected;
          hiddenCount = visible.hiddenNodes.size;
        }
        return plan.query;
      }, () => syncWordSea(true), (query, signal) => plan?.query === query
        ? searchWordSeaPlan(plan, signal) : findWordSeaEntries(query, signal));
    }
    syncWordSea(true);
    refreshOpenViewMenu();
  };

  const searchWordSea = async (pane: PaneState) => {
    const state = wordSeaSettings.get(pane);
    if (!state?.enabled || state.graph !== paneRuntimeGraph(pane)) return;
    const topic = (await safePrompt('搜索维基百科词条', state.topic))?.trim();
    if (!topic || wordSeaSettings.get(pane) !== state || !state.enabled || !wordSeaCanvasActive(pane, state.graph)) return;
    if (state.follow) {
      state.follow.stop();
      state.follow = undefined;
      state.followMode = undefined;
      syncWordSea(true);
    }
    state.request?.abort();
    const controller = new AbortController();
    state.request = controller;
    const timeout = setTimeout(() => controller.abort(), 8000);
    const current = () => state.request === controller && state.enabled && state.graph === paneRuntimeGraph(pane);
    showToast('正在搜索维基百科', 'info', 1800);
    try {
      const entries = await findWordSeaEntries(topic, controller.signal);
      if (!current()) return;
      state.topic = topic;
      state.online = entries;
      syncWordSea(true);
      if (pane === focusedPaneState()) showToast(entries.length ? '联网词条会陆续浮现' : '没有找到词条', 'info');
    } catch {
      if (current() && pane === focusedPaneState()) showToast('暂时无法获取维基百科词条', 'info');
    } finally {
      clearTimeout(timeout);
      if (state.request === controller) state.request = undefined;
      refreshOpenViewMenu();
    }
  };
  const captureMediaImport = (pane: PaneState, placement?: MediaImportPlacement) => {
    if (!canvasMediaImportAvailable(pane)) {
      showToast(paneRuntimeGraph(pane).settings?.sourceMode === 'vault-readonly'
        ? '请在图空间添加附件' : '请完成当前操作后再导入附件', 'info', 3500);
      return null;
    }
    const identity = readPaneGraphIdentity(pane);
    if (!identity) return null;
    const lease = captureGraphLease(identity);
    const sourceGraph = paneRuntimeGraph(pane), structure = pane.structureView?.structureId ?? null;
    const hasCurrentDestination = () => lease.isCurrent(readPaneGraphIdentity(pane));
    const session = createMediaImportSession(pane, {
      getGraph: paneRuntimeGraph,
      canMutate: owner => hasCurrentDestination() && canvasMediaImportAvailable(owner),
      getContextKey: owner => owner.structureView?.structureId ?? null,
      getOrigin: owner => panePixi(owner)?.viewport.center ?? { x: 0, y: 0 },
      commit: (owner, destination, nodes, key) => {
        if (!commitCreatedPaneNodes(owner, destination, nodes, key, [], !placement)) return false;
        const batch = createImportedImageBatch(destination, nodes);
        if (batch) recentImageBatches.set(owner, batch);
        else recentImageBatches.delete(owner);
        const layers = panePixi(owner);
        if (layers) refreshMediaReaderNavigation(layers);
        return true;
      },
    }, placement);
    return {
      ...session,
      revealBatch(created: readonly GraphData['nodes'][number][]) {
        if (!hasCurrentDestination() || (pane.structureView?.structureId ?? null) !== structure
          || pane.canvasContainer.inert || workbenchHome.element.open || !canMutateCanvasPane(pane)) return;
        const ids = new Set(created.filter(node => sourceGraph.nodes.includes(node)).map(node => node.id));
        if (!ids.size) return;
        const layout = pane.layout.current;
        if (layout instanceof SemanticLayoutController) layout.flush();
        const view = scopedPaneGraph(pane);
        const positions = coordinateLayoutModes.has(pane.activeMode) ? view.nodes
          : scopedPaneSimulationManager(pane)?.getSim()?.nodes() ?? view.nodes;
        const layers = panePixi(pane);
        const visibility = layers && canvasHitVisibility.get(layers);
        const hidden = visibility?.graph === view ? visibility?.hiddenNodes : undefined;
        const nodes = positions.filter((node: GraphData['nodes'][number]) => ids.has(node.id) && !hidden?.has(node.id));
        if (!nodes.length) return;
        switchFocusedPane(pane.index);
        focusPaneCanvas(pane);
        fitPaneNodes(pane, nodes, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FIT_ALL_DURATION);
        draw();
      },
    };
  };
  const importBrowserFiles = async (session: NonNullable<ReturnType<typeof captureMediaImport>>, files: File[]) => {
    try {
      const { sources, unsupported } = await readBrowserMediaSources(files);
      const created = session.add(sources);
      if (created.length) {
        const message = `已导入 ${created.length} 个附件${unsupported.length ? `，另 ${unsupported.length} 个文件类型暂不支持` : ''}`;
        if (created.length > 1) showToast(message, 'success', 6500, { label: '查看这批', activate: () => session.revealBatch(created) });
        else showToast(message, 'success');
      }
      else if (sources.length) showToast('目标空间已变化，未导入附件', 'info', 3000);
      else if (unsupported.length) showToast('这些文件类型暂不支持，请选择图片、音视频、PDF 或文本', 'info', 3500);
    } catch (error) {
      showToast('无法读取附件，请重新选择文件', 'error', 3500);
      console.warn('[nodespace] Attachment import:', error);
    }
  };
  const scopedPaneGraph = (pane: PaneState): GraphData => pane.structureView?.graph
    ?? pane.localContextProjection?.graph
    ?? paneRuntimeGraph(pane);
  const scopedPaneSimulationManager = (pane: PaneState): any => pane.structureView?.simManager
    ?? pane.localContextProjection?.simManager
    ?? (pane.index === PANE_LEFT ? simManager : pane.simManager);

  function setPaneNodesFixed(pane: PaneState, ids: readonly string[], desired?: boolean, expectedView = scopedPaneGraph(pane)): boolean {
    const view = scopedPaneGraph(pane);
    if (view !== expectedView || !canMutateCanvasPane(pane)) return false;
    const runtime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
    if (runtime.fileOperationActive) return false;
    const nodesById = new Map(runtime.graph.nodes.map(node => [String(node.id), node]));
    const visibleById = view === runtime.graph ? nodesById : new Map(view.nodes.map(node => [String(node.id), node]));
    const requested = [...new Set(ids.map(String))];
    if (!requested.length || requested.some(id => !nodesById.has(id) || !visibleById.has(id)
      || isPaneStructureProxyNode(pane.structureView, id) || isCrossSpaceProxyNode(visibleById.get(id)))) return false;

    const fixed = desired ?? !requested.every(id => nodesById.get(id).fixed);
    const manager = scopedPaneSimulationManager(pane);
    const rendered = coordinateLayoutModes.has(pane.activeMode) ? view.nodes : manager?.getSim()?.nodes() ?? [];
    const renderedById = new Map<string, { x: number; y: number }>(rendered.map((node: any) => [String(node.id), node]));
    const changes = new Map<string, { fixed: boolean; fx: number | null; fy: number | null }>();
    for (const id of requested) {
      const node = nodesById.get(id);
      if (Boolean(node.fixed) === fixed) continue;
      const position = renderedById.get(id) ?? node;
      if (fixed && (!Number.isFinite(position.x) || !Number.isFinite(position.y))) return false;
      changes.set(id, { fixed, fx: fixed ? position.x : null, fy: fixed ? position.y : null });
    }
    if (changes.size === 0) return false;

    runtime.undoManager.pushSnapshot(runtime.graph);
    const managers = new Set([runtime.simManager]);
    for (const owner of allPaneOwners()) {
      if ((owner.index === PANE_LEFT ? primaryRuntime : owner.runtime) !== runtime) continue;
      const savedPins = owner.index === PANE_LEFT ? savedFixedNodes : owner.savedFixedNodes;
      for (const pin of savedPins) {
        const change = changes.get(pin.id);
        if (!change) continue;
        Object.assign(pin, change);
        if (change.fx !== null && change.fy !== null) { pin.x = change.fx; pin.y = change.fy; }
      }
      // An in-flight semantic animation still owns its displayed coordinates.
      // The pin becomes authoritative before the next automatic layout pass.
      if (owner.layout.current instanceof SemanticLayoutController) {
        owner.currentAnimationCancel?.();
        owner.currentAnimationCancel = null;
      }
      managers.add(scopedPaneSimulationManager(owner));
    }
    for (const [id, change] of changes) {
      const node = nodesById.get(id);
      Object.assign(node, change);
      if (change.fixed) { node.x = change.fx; node.y = change.fy; }
    }
    for (const simulationManager of managers) {
      const simulation = simulationManager?.getSim();
      if (!simulation) continue;
      const entrance = currentForceReloadEntrance(simulation);
      const members = simulation.nodes();
      let changed = false;
      for (const node of members) {
        const change = changes.get(String(node.id));
        if (!change) continue;
        entrance?.cancelNode(String(node.id));
        temporaryNodeAnchors.delete(node);
        Object.assign(node, change);
        if (change.fixed) { node.x = change.fx; node.y = change.fy; }
        changed = true;
      }
      if (changed && !simulationManager.isStaticMode()) {
        simulation.nodes(members);
        simulation.alpha(Math.max(simulation.alpha(), 0.01)).restart();
      }
    }
    scheduleSaveForRuntime(runtime);
    draw();
    return true;
  }

  function reframeTidyRegions(graph: GraphData) {
    const scene = (graph as any)._semanticScene;
    if (!scene?.regions?.length) return;
    const positions = new Map(graph.nodes.filter(node => node._semanticCard)
      .map(node => [String(node.id), { x: node.x, y: node.y, card: node._semanticCard }]));
    scene.regions = resizeRegions(scene.regions, positions);
  }

  let savingGraphSubset = false;
  function saveGraphSubsetAction(pane: PaneState, ids: readonly string[]): ContextMenuItem | undefined {
    const runtime = paneRuntime(pane), source = runtime.graph, file = paneLoadedTab(pane);
    const load = paneGraphLoads.get(pane), destination = adapter;
    const available = () => destination === adapter && !mountWritesPaused && !markdownReferenceVisit
      && (pane.index === PANE_LEFT || splitActive && extraPanes.includes(pane))
      && paneRuntime(pane) === runtime && paneGraphLoads.get(pane) === load && paneLoadedTab(pane) === file;
    if (savingGraphSubset || !ids.length || !file || isBuiltin(file) || isVaultLocationTabId(file)
      || source.settings?.sourceMode === 'vault-readonly' || !available()) return;
    const selected = new Set(ids);
    if (source.nodes.filter(node => !node._dying && selected.has(node.id)).length !== selected.size) return;
    return { id: 'save-graph-subset', label: '另存局部', icon: 'open', preserveSelection: true, action: () => {
      if (savingGraphSubset || !available() || pane !== focusedPaneState() || blockForTextDraft('另存局部')) return;
      savingGraphSubset = true;
      void (async () => {
        const layers = panePixi(pane), scene = layers && canvasImageScenes.get(layers);
        const liveNodes = scene && scene.graph === scopedPaneGraph(pane) ? scene.nodes : routePositionedNodes(pane);
        const positions = new Map<string, { x: number; y: number }>();
        for (const node of [...liveNodes, ...paneStructureBoundaryEndpoints(pane)]) {
          if (Number.isFinite(node.x) && Number.isFinite(node.y)) positions.set(node.id, { x: node.x, y: node.y });
        }
        const settings = pane.index === PANE_LEFT ? collectSettings() : collectPaneSettings(pane);
        const snapshot = prepareGraphSubset(source, ids, positions, settings);
        if (!snapshot) { showToast('选区已经变化，请重新框选', 'info'); return; }
        snapshot.settings.subsetOrigin = { version: 1, file, nodeIds: snapshot.nodes.map(node => node.id), createdAt: Date.now() };
        const entries = await destination.listFiles();
        if (!available()) return;
        if (!entries.ok) throw new Error('暂时无法读取工作区里的文件夹');
        const parent = file.split('/').slice(0, -1).join('/');
        const choice = await nameGraphSubset(`${graphTabLabel(file)} · 局部`, graphDestinationFolders(entries.value), parent,
          { nodes: snapshot.nodes.length, edges: snapshot.edges.length });
        if (!choice || destination !== adapter || mountWritesPaused) return;
        const path = await findAvailableSpacePath(joinPath(choice.folder, choice.name), destination, isNewGraphPathReserved);
        await writeNewGraph(destination, path, snapshot);
        try {
          if (destination !== adapter) return;
          await refreshFileTree();
          const opened = available() && pane === focusedPaneState() && !blockForTextDraft('打开另存的图') && await openTab(path, pane, snapshot);
          showToast(opened ? `已另存 · ${path}` : `已另存 · ${path} · 可从文件树打开`, 'success');
        } catch {
          showToast(`已另存 · ${path} · 可从文件树打开`, 'info');
        }
      })().catch(reportWorkbenchActionError).finally(() => { savingGraphSubset = false; });
    } };
  }

  type GraphSubsetVisit = {
    adapter: FileAdapter;
    source: { pane: PaneState; file: string; load: symbol | undefined };
    subset: { file: string; view?: OverviewView };
    openedAt: number;
  };
  let graphSubsetVisit: GraphSubsetVisit | undefined;
  let openingGraphSubsetOrigin = false;
  const subsetOriginMarks = new WeakMap<PaneState, string[]>();

  function clearGraphSubsetMark(pane: PaneState) {
    const mark = subsetOriginMarks.get(pane);
    subsetOriginMarks.delete(pane);
    if (!mark || pane.spaceFocusNodeIds !== mark) return false;
    pane.spaceFocusNodeIds = null;
    changedReferencePanes.add(pane);
    return true;
  }

  const paneWithGraphFile = (file: string) => allPaneOwners().find(pane => (pane.index === PANE_LEFT || splitActive)
    && paneLoadedTab(pane) === file && panePixi(pane) && !pane.textViewActive);

  function fitGraphSubsetOrigin(pane: PaneState, origin: GraphSubsetOrigin) {
    const layers = panePixi(pane);
    if (!layers) return;
    if (pane.structureView) exitStructureForPane(pane);
    if (pane.localContext) closeLocalContextForPane(pane);
    if (pane.layout.current instanceof SemanticLayoutController) pane.layout.current.flush();
    const graph = paneRuntimeGraph(pane);
    const location = locateGraphSubsetOrigin(graph, origin);
    if (!location.visible.length) return location;
    pane.spaceFocusNodeIds = location.visible;
    subsetOriginMarks.set(pane, location.visible);
    pane.selNode = pane.selEdge = pane.selGroup = null;
    resizeGraphCanvas(layers, pane.canvasContainer);
    draw();
    const wanted = new Set(location.visible);
    const hidden = canvasHitVisibility.get(layers)?.hiddenNodes;
    const points = new Map<string, GraphData['nodes'][number]>();
    for (const node of [...routePositionedNodes(pane), ...paneStructureBoundaryEndpoints(pane)]) {
      if (wanted.has(node.id) && !hidden?.has(node.id)) points.set(node.id, node);
    }
    layers.viewport.plugins.remove('animate');
    layers.viewport.plugins.get('decelerate')?.reset();
    fitPaneNodes(pane, [...points.values()], 0);
    saveSpaceViewportForPane(pane);
    return location;
  }

  async function openGraphSubsetOrigin(pane: PaneState, origin: GraphSubsetOrigin) {
    if (openingGraphSubsetOrigin || mountWritesPaused || markdownReferenceVisit || evidenceComparison || splitPending || blockForTextDraft('查看来源')) return;
    const destination = adapter, runtime = paneRuntime(pane);
    const subsetFile = paneLoadedTab(pane), load = paneGraphLoads.get(pane);
    const file = subsetOriginMoves.resolve(origin);
    const current = () => destination === adapter && !mountWritesPaused && pane === focusedPaneState()
      && paneRuntime(pane) === runtime && paneLoadedTab(pane) === subsetFile && paneGraphLoads.get(pane) === load;
    if (!current() || sameGraphId(file, subsetFile)) return;
    const layers = panePixi(pane), view = layers ? readOverviewView(layers) : undefined;
    const openedAt = Date.now();
    const companion = paneWithGraphFile(file);
    const target = companion ?? pane;
    openingGraphSubsetOrigin = true;
    syncGraphSubsetOriginLinks();
    try {
      if (markdownSourceEditor?.isOpen() && !await markdownSourceEditor.requestClose()) return;
      if (!current()) return;
      const source = companion ? paneRuntimeGraph(companion) : await readGraphData(file, true);
      if (!current()) return;
      if (!source) { showToast(`暂时找不到来源图 · ${file}`, 'warning'); return; }
      if (!locateGraphSubsetOrigin(source, origin).visible.length) {
        showToast('来源图里已没有当时选中的节点', 'info');
        return;
      }
      if (!companion && !await openTab(file, target, source)) return;
      if (adapter !== destination || mountWritesPaused || !allPaneOwners().includes(target) || paneLoadedTab(target) !== file) return;
      if (graphSubsetVisit) clearGraphSubsetMark(graphSubsetVisit.source.pane);
      graphSubsetVisit = { adapter: destination, source: { pane: target, file, load: paneGraphLoads.get(target) },
        subset: { file: subsetFile, view }, openedAt };
      sidebar.close();
      switchFocusedPane(target.index);
      const location = fitGraphSubsetOrigin(target, origin);
      if (location?.missing) showToast(`已定位到仍在原图中的节点 · ${location.missing} 个已移除`, 'info');
      syncFocusedCommands();
      draw();
      focusPaneCanvas(target);
    } finally {
      openingGraphSubsetOrigin = false;
      syncGraphSubsetOriginLinks();
    }
  }

  function subsetVisitAtPane(pane: PaneState) {
    const visit = graphSubsetVisit;
    return visit?.adapter === adapter && visit.source.pane === pane && visit.source.load === paneGraphLoads.get(pane)
      && subsetOriginMoves.resolve({ file: visit.source.file, createdAt: visit.openedAt }) === paneLoadedTab(pane) ? visit : undefined;
  }

  async function returnToGraphSubset(visit: GraphSubsetVisit) {
    const pane = focusedPaneState();
    if (openingGraphSubsetOrigin || mountWritesPaused || markdownReferenceVisit || evidenceComparison || splitPending
      || subsetVisitAtPane(pane) !== visit || blockForTextDraft('返回局部图')) return;
    const current = () => pane === focusedPaneState() && subsetVisitAtPane(pane) === visit && !mountWritesPaused;
    const file = subsetOriginMoves.resolve({ file: visit.subset.file, createdAt: visit.openedAt });
    const existing = paneWithGraphFile(file);
    const target = existing ?? pane;
    openingGraphSubsetOrigin = true;
    syncGraphSubsetOriginLinks();
    try {
      if (markdownSourceEditor?.isOpen() && !await markdownSourceEditor.requestClose()) return;
      if (!current()) return;
      if (!existing) {
        const data = await readGraphData(file, true);
        if (!current()) return;
        if (!data) { showToast(`暂时找不到局部图 · ${file}`, 'warning'); return; }
        if (!await openTab(file, target, data)) return;
      }
      if (visit.adapter !== adapter || mountWritesPaused || !allPaneOwners().includes(target) || paneLoadedTab(target) !== file) return;
      clearGraphSubsetMark(visit.source.pane);
      graphSubsetVisit = undefined;
      sidebar.close();
      switchFocusedPane(target.index);
      const layers = panePixi(target), view = visit.subset.view;
      if (!existing && layers && view) {
        resizeGraphCanvas(layers, target.canvasContainer);
        layers.viewport.plugins.remove('animate');
        layers.viewport.plugins.get('decelerate')?.reset();
        layers.viewport.scale.set(view.scale);
        layers.viewport.moveCenter(view.centerX, view.centerY);
        saveSpaceViewportForPane(target);
      }
      draw();
      focusPaneCanvas(target);
    } finally {
      openingGraphSubsetOrigin = false;
      syncGraphSubsetOriginLinks();
    }
  }

  function tidySelectionAction(pane: PaneState, ids: readonly string[]): ContextMenuItem | undefined {
    const runtime = paneRuntime(pane), destination = runtime.graph;
    const mode = pane.activeMode, load = paneGraphLoads.get(pane);
    const selected = new Set(ids);
    const graphNodes = new Map<string, GraphData['nodes'][number]>(destination.nodes.map(node => [String(node.id), node]));
    const isMovable = (node: GraphData['nodes'][number]) => node && !node.fixed && !node._dying && !isStructureNode(node);
    const allowed = () => canMutateCanvasPane(pane) && (mode === 'auto' || mode === 'force') && pane.activeMode === mode
      && scopedPaneGraph(pane) === destination && !pane.structureView && !pane.localContext && !pane.linkMode
      && !mountWritesPaused && paneRuntime(pane) === runtime && !runtime.externalConflict && !runtime.fileOperationActive
      && paneGraphLoads.get(pane) === load;
    if (selected.size < 2 || !allowed() || !ids.some(id => isMovable(graphNodes.get(id)))) return;

    return { label: '整理所选', icon: 'context', action: () => {
      if (!allowed() || pane !== focusedPaneState()) return;
      const layers = panePixi(pane), manager = scopedPaneSimulationManager(pane);
      const simulation = manager?.getSim();
      const visibility = layers && canvasHitVisibility.get(layers);
      if (!layers || !simulation || visibility?.graph !== destination) return;
      const models = new Map<string, GraphData['nodes'][number]>(destination.nodes.map(node => [String(node.id), node]));
      const sprites = pane.index === PANE_LEFT ? nodeSprites : extraSprites[pane.index - 1];
      const bodies = new Map<string, TidyNode>();
      const livePositions = new Map<string, { x: number; y: number }>();
      let settled = true;
      for (const node of simulation.nodes()) {
        const id = String(node.id), model = models.get(id);
        if (!model || model._dying || node._dying || !Number.isFinite(node.x) || !Number.isFinite(node.y)) continue;
        const { x, y } = node;
        livePositions.set(id, { x, y });
        if (mode === 'auto' && Math.hypot(x - model.x, y - model.y) > .75) settled = false;
        if (visibility.hiddenNodes.has(id) || pane.structureBoundaryShapes.has(id)) continue;
        const card = mode === 'auto' ? node._semanticCard : undefined;
        const radius = card?.form === 'node' ? getNodeVisualRadius(node) : getConfiguredNodeRadius(node);
        const halfWidth = card?.form === 'card' ? card.width / 2 : radius;
        const halfHeight = card?.form === 'card' ? card.height / 2 : radius;
        const footprints = [{ left: -halfWidth, top: -halfHeight, right: halfWidth, bottom: halfHeight }];
        const title = renderedNodeTitleHitBounds(sprites?.get(id), layers.viewport);
        if (title) footprints.push({ left: title.left - x, top: title.top - y, right: title.right - x, bottom: title.bottom - y });
        bodies.set(id, { id, x, y, footprints, movable: selected.has(id) && isMovable(model) });
      }
      for (const [id, shape] of pane.structureBoundaryShapes) {
        if (visibility.hiddenNodes.has(id)) continue;
        const { x, y } = shape.center, header = shape.headerRect;
        bodies.set(id, { id, x, y, movable: false, footprints: [
          { left: header.minX - x, top: header.minY - y, right: header.maxX - x, bottom: header.maxY - y },
        ] });
      }
      if (!settled) { showToast('请等当前布局移动结束，再整理选区', 'info'); return; }
      if ([...selected].some(id => !bodies.has(id))) return;

      const anchors = new Map<string, Map<string, TidyNode>>();
      const edges: TidyPreviewRequest['edges'][number][] = [];
      for (const [edge, geometry] of visibility.edgeGeometry) {
        const source = bodies.get(edgeEndpoint(edge.source)), target = bodies.get(edgeEndpoint(edge.target));
        if (!source || !target) continue;
        edges.push({ source: source.id, target: target.id, route: geometry.route });
        if (source.movable === target.movable) continue;
        const moving = source.movable ? source : target;
        const anchor = moving === source ? target : source;
        const nearby = anchors.get(moving.id) ?? new Map<string, TidyNode>();
        nearby.set(anchor.id, anchor);
        anchors.set(moving.id, nearby);
      }
      const zoom = layers.viewport.scale.x || 1;
      const gap = Math.max(6, Math.min(24, 12 / zoom));
      const maxTravel = Math.max(50, Math.min(260, 180 / zoom));
      const input = [...bodies.values()].map(node => ({ ...node, anchors: [...(anchors.get(node.id)?.values() ?? [])] }));
      const gridStep = pane.gridSnapEnabled ? pane.gridSp : 0;
      const nearby = tidySelection(input, gap, maxTravel, gridStep);
      const branch = arrangeTidyBranches(input, selected, edges, gap, maxTravel);
      if (!nearby.positions.size && !branch) {
        showToast(nearby.remaining ? '这片区域太挤，所选节点附近没有空位' : '所选节点已有足够间距', 'info');
        return;
      }
      const revision = runtime.changeRevision;
      const edgeSnapshot = [...destination.edges];
      const current = () => allowed() && pane === focusedPaneState() && panePixi(pane) === layers
        && runtime.changeRevision === revision && manager.getSim() === simulation;
      const apply = ({ positions, remaining }: TidyPlan, transition: boolean): boolean => {
        if (!current() || destination.nodes.length !== models.size || destination.edges.length !== edgeSnapshot.length
          || destination.nodes.some(node => models.get(String(node.id)) !== node)
          || destination.edges.some((edge, index) => edgeSnapshot[index] !== edge)) return false;
        const memory = destination.settings?.semanticLayoutMemory;
        if (mode === 'auto' && [...positions.keys()].some(id => !memory?.nodes[id])) return false;
        const owners = allPaneOwners().filter(owner => paneRuntime(owner) === runtime);
        for (const owner of owners) {
          owner.currentAnimationCancel?.();
          owner.currentAnimationCancel = null;
        }
        // The force simulation displays its own live coordinates. Store that view
        // before snapshotting so undo restores the layout that the user selected.
        if (mode === 'force') {
          for (const [id, position] of livePositions) {
            const node = models.get(id);
            if (node && !node.fixed) Object.assign(node, position);
          }
        }
        runtime.undoManager.pushSnapshot(destination);
        for (const [id, position] of positions) {
          Object.assign(models.get(id)!, position);
          if (mode === 'auto' && memory) Object.assign(memory.nodes[id], position);
        }
        if (mode === 'force') {
          destination.settings ??= { ...DEFAULT_SETTINGS };
          destination.settings.forceLayoutPaused = true;
        } else reframeTidyRegions(destination);

        const animate = transition && !matchMedia('(prefers-reduced-motion: reduce)').matches;
        const managers = new Set(owners.filter(owner => scopedPaneGraph(owner) === destination).map(scopedPaneSimulationManager));
        for (const view of managers) {
          if (view === manager && animate && mode === 'auto') view.initStatic(livePositions);
          else view.initSim();
        }
        if (animate) {
          const animatedSimulation = manager.getSim();
          const moving = (animatedSimulation?.nodes() ?? []).filter((node: any) => positions.has(node.id));
          for (const node of moving) Object.assign(node, livePositions.get(node.id));
          const finish = () => {
            if (manager.getSim() !== animatedSimulation) return;
            if (mode === 'auto') manager.initStatic();
            else for (const node of moving) { Object.assign(node, positions.get(node.id)); node.fx = node.fy = null; }
          };
          const stop = startNodeAnimation({ nodes: moving.map((node: any) => ({ id: node.id })), simNodes: moving,
            getTarget: node => positions.get(node.id) ?? null, duration: 220,
            onFrame: () => { if (sharedState.directDraw) sharedState.directDraw(); else draw(); },
            onComplete: () => { pane.currentAnimationCancel = null; finish(); draw(); },
          });
          pane.currentAnimationCancel = () => { stop(); finish(); };
        }
        scheduleSaveForRuntime(runtime);
        draw();
        showToast(remaining ? `已整理 ${positions.size} 个节点 · 还有 ${remaining} 个较挤` : `已整理 ${positions.size} 个节点`, 'success');
        refreshOpenViewMenu();
        return true;
      };
      openTidyPreview({ pane, graph: destination, layers, bodies, edges, nearby,
        branches: branch ? () => tidySelection(branch.nodes, gap, maxTravel, gridStep) : undefined,
        center: branch ? String(models.get(branch.centerId)?.label || '未命名节点').trim() : undefined,
        current, apply,
        freeze: () => {
          const force = !manager.isStaticMode();
          const resume = force && !destination.settings?.forceLayoutPaused && simulation.alpha() >= simulation.alphaMin();
          if (force) simulation.stop();
          return restore => { if (resume && restore && manager.getSim() === simulation) simulation.restart(); };
        },
      });
    } };
  }

  // Search depends on pane-scope helpers; initialize its view only after those
  // helpers exist (startup executes this path synchronously).
  syncSearchControlsFromFocusedPane();

  const canStartMembershipDrag = (pane: PaneState, runtime: GraphRuntime, nodeId: string): boolean => {
    if (pane.structureView || pane.textViewActive || runtime.textEditActive || coordinateLayoutModes.has(pane.activeMode)) return false;
    if (isPaneStructureProxyNode(pane.structureView, nodeId)) return false;
    const node = runtime.graph.nodes.find(candidate => candidate.id === nodeId);
    return Boolean(node && !isStructureNode(node) && !node._structureInteriorProxy);
  };

  const beginMembershipDrag = (pane: PaneState, nodeId: string, worldX: number, worldY: number) => {
    const runtime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
    clearMembershipDragPreview(pane);
    if (!canStartMembershipDrag(pane, runtime, nodeId)) return;

    const node = runtime.graph.nodes.find(candidate => candidate.id === nodeId)!;
    const sourceStructureId = typeof node.structureParentId === 'string' && node.structureParentId.length > 0
      ? node.structureParentId
      : null;
    const expandedModels = getExpandedStructureBoundaryModels(runtime.graph);
    const sourceModel = sourceStructureId
      ? expandedModels.find(model => model.structureId === sourceStructureId && model.memberIds.includes(nodeId))
      : null;
    let sourceSnapshot: MembershipDragSourceSnapshot | null = null;
    if (sourceModel) {
      const simNodes = scopedPaneSimulationManager(pane)?.getSim?.()?.nodes?.() ?? [];
      const simNodesById = new Map<string, any>(simNodes.map((candidate: any) => [candidate.id, candidate]));
      const otherMembers = sourceModel.memberIds.flatMap(memberId => {
        if (memberId === nodeId) return [];
        const member = simNodesById.get(memberId);
        return member && Number.isFinite(member.x) && Number.isFinite(member.y)
          ? [{ x: member.x, y: member.y, visualRadius: getNodeVisualRadius(member) }]
          : [];
      });
      const shape = computeStructureBoundary(otherMembers) ?? undefined;
      const currentShape = pane.structureBoundaryShapes.get(sourceStructureId!);
      const center = shape?.center ?? currentShape?.center ?? { x: worldX, y: worldY };
      const fallbackRadius = currentShape
        ? Math.max(48, Math.hypot(currentShape.bounds.maxX - currentShape.bounds.minX, currentShape.bounds.maxY - currentShape.bounds.minY) / 2)
        : 64;
      sourceSnapshot = { shape, center, escapeRadius: fallbackRadius };
    }

    pane.hoverStructureId = null;
    pane.membershipDragSession = {
      runtime,
      nodeId,
      sourceStructureId,
      sourceExpanded: Boolean(sourceModel),
      sourceSnapshot,
    };
    pane.membershipDragPreview = {
      nodeId,
      sourceStructureId,
      targetStructureId: null,
      mode: 'none',
      message: sourceStructureId && !sourceModel ? '当前归属结构未展开' : '拖动以调整结构成员',
      sourceBoundaryShape: sourceSnapshot?.shape,
    };
    draw();
  };

  const resolveMembershipDragPreview = (pane: PaneState, nodeId: string, worldX: number, worldY: number) => {
    const session = pane.membershipDragSession;
    if (!session || session.nodeId !== nodeId) return null;
    const expandedIds = getExpandedStructureBoundaryModels(session.runtime.graph).map(model => model.structureId);
    if (!session.sourceStructureId) {
      const targetStructureId = pickMembershipBoundaryTarget(
        pane.structureBoundaryShapes,
        expandedIds,
        worldX,
        worldY,
      );
      return {
        nodeId,
        sourceStructureId: null,
        targetStructureId,
        mode: targetStructureId ? 'add' as const : 'none' as const,
        message: targetStructureId ? '松手加入结构' : '未命中展开结构',
      };
    }

    const otherTargetId = pickMembershipBoundaryTarget(
      pane.structureBoundaryShapes,
      expandedIds,
      worldX,
      worldY,
      session.sourceStructureId,
    );
    if (otherTargetId) {
      return {
        nodeId,
        sourceStructureId: session.sourceStructureId,
        targetStructureId: otherTargetId,
        mode: 'reject' as const,
        message: '节点已属于其他结构，不能直接转移',
        sourceBoundaryShape: session.sourceSnapshot?.shape,
      };
    }
    if (!session.sourceExpanded || !session.sourceSnapshot) {
      return {
        nodeId,
        sourceStructureId: session.sourceStructureId,
        targetStructureId: null,
        mode: 'none' as const,
        message: '仅可从展开结构移出成员',
      };
    }
    const remove = isOutsideMembershipSourceSnapshot(session.sourceSnapshot, worldX, worldY);
    return {
      nodeId,
      sourceStructureId: session.sourceStructureId,
      targetStructureId: null,
      mode: remove ? 'remove' as const : 'none' as const,
      message: remove ? '松手移出结构' : '仍在结构边界内',
      sourceBoundaryShape: session.sourceSnapshot.shape,
    };
  };

  const moveMembershipDrag = (pane: PaneState, nodeId: string, worldX: number, worldY: number) => {
    const preview = resolveMembershipDragPreview(pane, nodeId, worldX, worldY);
    if (!preview) return;
    pane.membershipDragPreview = preview;
    pane.hoverStructureId = null;
    draw();
  };

  const endMembershipDrag = (pane: PaneState, nodeId: string, worldX: number, worldY: number, cancelled: boolean) => {
    const session = pane.membershipDragSession;
    if (!session || session.nodeId !== nodeId) {
      clearMembershipDragPreview(pane);
      draw();
      return;
    }
    const finalPreview = cancelled ? null : resolveMembershipDragPreview(pane, nodeId, worldX, worldY);
    clearMembershipDragPreview(pane);
    draw();
    if (!finalPreview || finalPreview.mode === 'none' || finalPreview.mode === 'reject') return;
    const request: StructureMembershipRequest = finalPreview.mode === 'add'
      ? { action: 'add', structureId: finalPreview.targetStructureId!, nodeId }
      : { action: 'remove', structureId: finalPreview.sourceStructureId!, nodeId };
    void applyStructureMembershipTransaction(session.runtime, request);
  };

  const structureNodeForPane = (pane: PaneState) => {
    const id = pane.structureController.currentId;
    return id ? paneRuntimeGraph(pane).nodes.find(node => node.id === id && isStructureNode(node)) ?? null : null;
  };
  const updateStructureBreadcrumb = (pane: PaneState) => {
    const structureNode = structureNodeForPane(pane);
    if (!structureNode || !pane.structureBreadcrumb || !pane.structureView) {
      pane.structureBreadcrumb?.hide();
      return;
    }
    pane.structureBreadcrumb.update(
      [graphDisplayName(pane.index === PANE_LEFT ? activeTab : pane.activeTab), structureNode.label || structureNode.id],
      {
        purpose: structureNode.structure.purpose,
        summary: structureNode.structure.summary,
        directStructureEdgeCount: pane.structureView.directStructureEdgeCount,
      },
    );
    pane.structureBreadcrumb.show();
  };
  const commitStructureMemberDrag = (pane: PaneState, nodeId: string) => {
    const view = pane.structureView;
    if (!view || view.proxyNodeIds.has(nodeId)) return;
    const simNode = view.simManager?.getSim?.()?.nodes?.().find((node: any) => node.id === nodeId);
    const runtimeNode = paneRuntimeGraph(pane).nodes.find(node => node.id === nodeId);
    if (!simNode || !runtimeNode) return;
    runtimeNode.x = simNode.x;
    runtimeNode.y = simNode.y;
    if (simNode.fixed) {
      runtimeNode.fx = simNode.fx;
      runtimeNode.fy = simNode.fy;
    }
    if (pane.index === PANE_LEFT) scheduleSave();
    else scheduleSaveForPane(pane);
    reinitializeRuntimeViews(pane.index === PANE_LEFT ? primaryRuntime : pane.runtime);
  };
  exitStructureForPane = (pane: PaneState, fit = false): boolean => {
    clearMembershipDragPreview(pane);
    if (!pane.structureView) return false;
    pane.structureView.simManager?.getSim?.()?.stop?.();
    clearPaneStructureBoundaries(pane);
    pane.structureView = null;
    pane.structureController.exitTo(-1);
    pane.structurePath = [];
    pane.selNode = null;
    pane.selEdge = null;
    pane.selGroup = null;
    pane.draggingNode = null;
    pane.linkMode = false;
    pane.linkSrc = null;
    pane.structureBreadcrumb?.hide();
    if (pane.index === PANE_LEFT) {
      selNode = null; selEdge = null; selGroup = null;
    }
    draw();
    if (fit) requestAnimationFrame(fitFocusedPane);
    return true;
  };
  const buildStructureViewForPane = (pane: PaneState, structureId: string): PaneStructureView | null => {
    const base = createPaneStructureView(paneRuntimeGraph(pane), structureId);
    if (!base) return null;
    const view = { ...base, simManager: null } as PaneStructureView;
    view.simManager = createSimManager(
      view.graph,
      () => pane.gw, () => pane.gh,
      () => pane.linkDist, () => pane.linkStr, () => pane.charge, () => pane.centerS,
      () => pane.collideR, () => pane.groupBound,
      () => pane.alphaTarget, () => pane.heatingTime,
      () => getCollapsedHierarchyHiddenNodeIds(view.graph),
      () => draw(),
    );
    view.simManager.initSim();
    return view;
  };
  const rebuildStructureViewForPane = (pane: PaneState): boolean => {
    const structureId = pane.structureController.currentId;
    if (!structureId) return false;
    const next = buildStructureViewForPane(pane, structureId);
    if (!next) {
      exitStructureForPane(pane);
      return false;
    }
    pane.structureView?.simManager?.getSim?.()?.stop?.();
    pane.structureView = next;
    pane.structurePath = [...pane.structureController.path];
    pane.selNode = null;
    pane.selEdge = null;
    updateStructureBreadcrumb(pane);
    return true;
  };
  refreshStructureViews = (runtime: GraphRuntime) => {
    for (const pane of allPaneOwners()) {
      const ownerRuntime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
      if (ownerRuntime !== runtime || !pane.structureView) continue;
      rebuildStructureViewForPane(pane);
    }
  };
  const enterStructureForPane = (pane: PaneState, id: string): void => {
    const runtime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
    const node = scopedPaneGraph(pane).nodes.find(candidate => candidate.id === id);
    const markdownSource = node?.resourceRef?.kind === 'markdown'
      ? node.resourceRef
      : node?.sourceRef?.kind === 'markdown' ? node.sourceRef : null;
    if (markdownSource) {
      void openMarkdownSourceEditor(pane, node);
      return;
    }
    if (isCrossSpaceProxyNode(node)) {
      openLocalContextForPane(pane, id);
      return;
    }
    if (isSpaceReferenceNode(node)) {
      void openSpaceReferenceTarget(pane, node);
      return;
    }
    if (isResourceReferenceNode(node)) {
      void openResourceReferenceTarget(pane, node);
      return;
    }
    if (runtime.graph.settings?.sourceMode === 'vault-readonly' && node?.sourceRef) {
      void openVaultProjectionTarget(pane, node);
      return;
    }
    if (!isStructureNode(node)) {
      openLocalContextForPane(pane, id);
      return;
    }
    if (pane.textViewActive || runtime.textEditActive) {
      showToast('文字视图或文字编辑锁已激活，无法进入结构内部', 'warning', 4000);
      return;
    }
    if (pane.structureView || !pane.structureController.enter(id)) return;
    closeLocalContextForPane(pane);
    clearPaneStructureBoundaries(pane);
    pane.currentAnimationCancel?.();
    pane.currentAnimationCancel = null;
    if (pane.index === PANE_LEFT && activeMode === 'radial') stopStarLoop();
    clearPaneLayout(pane);
    const view = buildStructureViewForPane(pane, id);
    if (!view) {
      pane.structureController.exit();
      showToast('结构已失效，无法进入', 'warning', 3000);
      return;
    }
    pane.structureView = view;
    pane.structurePath = [...pane.structureController.path];
    pane.selNode = null;
    pane.selEdge = null;
    pane.selGroup = null;
    pane.linkMode = false;
    pane.linkSrc = null;
    updateStructureBreadcrumb(pane);
    draw();
    requestAnimationFrame(fitFocusedPane);
  };
  const attachStructureNavigation = (pane: PaneState) => {
    pane.structureController = new StructureNavigationState({ maxDepth: 1 });
    pane.structurePath = [];
    pane.structureBreadcrumb?.dispose();
    pane.structureBreadcrumb = createStructureBreadcrumb(pane.index === PANE_LEFT ? pixiContainer : pane.canvasContainer, {
      exit: () => exitStructureForPane(pane, true),
      exitTo: index => { if (index < 0) exitStructureForPane(pane, true); },
      editStructure: () => {
        const id = pane.structureController.currentId;
        if (!id) return;
        exitStructureForPane(pane);
        switchFocusedPane(pane.index);
        pane.selNode = id;
        if (pane.index === PANE_LEFT) selNode = id;
        fillNode(id);
      },
    });
    pane.disposeStructureBreadcrumb = () => pane.structureBreadcrumb?.dispose();
  };
  const attachLocalContextNavigation = (pane: PaneState) => {
    pane.localContextNavigator?.dispose();
    pane.localContextNavigator = createLocalContextNavigator(
      pane.index === PANE_LEFT ? pixiContainer : pane.canvasContainer,
      {
        back: () => backLocalContextForPane(pane),
        close: () => closeLocalContextForPane(pane),
        jump: pathIndex => jumpLocalContextForPane(pane, pathIndex),
      },
    );
  };
  attachStructureNavigation(pane0 as unknown as PaneState);
  attachLocalContextNavigation(pane0 as unknown as PaneState);
  attachStructureNavigation(pane1);
  attachLocalContextNavigation(pane1);

  deleteNodesForPane = (pane, requestedIds) => {
    const runtime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
    const runtimeGraph = paneRuntimeGraph(pane);
    if (runtimeGraph.settings?.sourceMode === 'vault-readonly') {
      showToast('这是由 Vault 原文生成的只读视图，不能删除投影卡片', 'info', 3500);
      return false;
    }
    if (runtime.textEditActive || pane.textViewActive) {
      showToast('请先完成文字编辑，再删除节点', 'info', 3000);
      return false;
    }
    const ids = [...new Set(requestedIds)].filter(id => !isPaneStructureProxyNode(pane.structureView, id));
    const nodes = ids.map(id => runtimeGraph.nodes.find(node => node.id === id)).filter(Boolean);
    if (nodes.length === 0) return false;

    const protectedEdgeIndexes = new Set<number>();
    for (const node of nodes) {
      if (!isStructureNode(node)) continue;
      for (const edge of getDirectStructureEdges(runtimeGraph, node.id)) protectedEdgeIndexes.add(edge.originalIndex);
    }
    if (protectedEdgeIndexes.size > 0) {
      showToast(`请先删除或改接 ${protectedEdgeIndexes.size} 条结构整体关系；未删除任何节点`, 'warning', 4500);
      return false;
    }

    pane.undoManager.pushSnapshot(runtimeGraph);
    const settings = runtimeGraph.settings;
    if (settings?.overviewViewpoints?.length) {
      const layers = panePixi(pane);
      const drawn = layers && canvasImageScenes.get(layers);
      runtimeGraph.settings = rememberOverviewPositions(settings, id => {
        const node = nodes.find(candidate => candidate.id === id);
        if (!node) return;
        const live = drawn?.graph === runtimeGraph && drawn.nodes.find(candidate => candidate.id === id && !candidate._dying);
        return pane.structureBoundaryShapes.get(id)?.center ?? (live || node);
      });
    }
    const beforeIds = new Set(runtimeGraph.nodes.map(node => node.id));
    for (const node of nodes) {
      if (isStructureNode(node)) {
        dissolveStructureNode(runtimeGraph, node.id);
        continue;
      }
      detachNodeFromStructure(runtimeGraph, node.id);
      const nodeIndex = runtimeGraph.nodes.findIndex(candidate => candidate.id === node.id);
      if (nodeIndex >= 0) runtimeGraph.nodes.splice(nodeIndex, 1);
    }
    const remainingIds = new Set(runtimeGraph.nodes.map(node => node.id));
    const removedIds = new Set([...beforeIds].filter(id => !remainingIds.has(id)));
    retainRuntimeMedia(runtime, id => !removedIds.has(id));
    // Deletion belongs to the document transaction, not a later animation
    // callback. Undo, redo and immediate saves must all see the complete result.
    for (let index = runtimeGraph.edges.length - 1; index >= 0; index--) {
      const edge = runtimeGraph.edges[index];
      const source = typeof edge.source === 'object' ? edge.source.id : edge.source;
      const target = typeof edge.target === 'object' ? edge.target.id : edge.target;
      if (removedIds.has(source) || removedIds.has(target)) runtimeGraph.edges.splice(index, 1);
    }
    pane.selNode = null;
    pane.selEdge = null;
    pane.selGroup = null;
    if (focusedPaneState() === pane) clearEd();
    reinitializeRuntimeViews(runtime);
    scheduleSaveForRuntime(runtime);
    draw();
    return true;
  };

  deleteEdgesForPane = (pane, projectedIndexes) => {
    const runtime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
    const runtimeGraph = paneRuntimeGraph(pane);
    if (runtimeGraph.settings?.sourceMode === 'vault-readonly') {
      showToast('这些关系来自 Markdown 原文（显式链接或标题层级），不能在投影视图中删除', 'info', 3800);
      return false;
    }
    if (runtime.textEditActive || pane.textViewActive) {
      showToast('请先完成文字编辑，再删除关系', 'info', 3000);
      return false;
    }
    const originalIndexes = [...new Set(projectedIndexes.map(index => originalEdgeIndexForPane(pane, index)))];
    if (originalIndexes.some(index => index === null)) {
      showToast('这是只读代理关系；请退出内部视图后编辑', 'info', 3500);
      return false;
    }
    const indexes = (originalIndexes as number[]).filter(index => Number.isInteger(index) && index >= 0 && runtimeGraph.edges[index]);
    if (indexes.length === 0) return false;
    pane.undoManager.pushSnapshot(runtimeGraph);
    for (const index of indexes.sort((a, b) => b - a)) runtimeGraph.edges.splice(index, 1);
    pane.selEdge = null;
    if (focusedPaneState() === pane) clearEd();
    reinitializeRuntimeViews(runtime);
    scheduleSaveForRuntime(runtime);
    draw();
    return true;
  };

  deleteGroupForPane = (pane, id) => {
    const runtime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
    const runtimeGraph = paneRuntimeGraph(pane);
    if (runtimeGraph.settings?.sourceMode === 'vault-readonly') {
      showToast('这是由 Vault 原文生成的只读视图，不能删除集合', 'info', 3500);
      return false;
    }
    if (runtime.textEditActive || pane.textViewActive) {
      showToast('请先完成文字编辑，再删除集合', 'info', 3000);
      return false;
    }
    const index = runtimeGraph.groups.findIndex(group => group.id === id);
    if (index < 0) return false;
    if (isStructureCollection(runtimeGraph.groups[index])) {
      showToast('结构集合随对应结构管理，请从结构卡片调整成员', 'info', 3500);
      return false;
    }
    pane.undoManager.pushSnapshot(runtimeGraph);
    runtimeGraph.groups.splice(index, 1);
    pane.selGroup = null;
    if (focusedPaneState() === pane) clearEd();
    reinitializeRuntimeViews(runtime);
    scheduleSaveForRuntime(runtime);
    draw();
    return true;
  };

  const textEditors = new Map<object, TextViewEditor>();
  const textEditorRuntimes = new Map<object, GraphRuntime>();
  const textRuntimeLocks = new Map<HTMLElement, HTMLDivElement>();
  const textHiddenGlobalUi = new Map<HTMLElement, string>();
  const setTextGlobalUiHidden = (hidden: boolean) => {
    const elements = [
      floatingTop, sidebar.sidebar, minimapBtn, consoleBtn, consolePanel,
      editCtx.editPanel, statsEl, selectionBox,
      document.querySelector('.fg-mobile-toolbar') as HTMLElement | null,
    ].filter((element): element is HTMLElement => Boolean(element));
    if (hidden) {
      for (const element of elements) {
        if (textHiddenGlobalUi.has(element)) continue;
        textHiddenGlobalUi.set(element, element.style.visibility);
        element.style.visibility = 'hidden';
      }
      return;
    }
    for (const [element, visibility] of textHiddenGlobalUi) element.style.visibility = visibility;
    textHiddenGlobalUi.clear();
  };
  const graphDisplayName = (fileName: string) => vaultDisplayName(fileName);
  const paneRuntime = (pane: object) => pane === pane0 ? primaryRuntime : (pane as PaneState).runtime;
  const paneContainer = (pane: object) => pane === pane0 ? pixiContainer : (pane as PaneState).canvasContainer;
  const setPaneTextActive = (pane: object, active: boolean) => {
    const paneState = pane === pane0 ? pane0St as unknown as PaneState : pane as PaneState;
    if (active) {
      overview.hide();
      clearMembershipDragPreview(paneState);
    }
    paneState.textViewActive = active;
  };
  const setRuntimeInteractionLock = (runtime: GraphRuntime, editingPane: object, locked: boolean) => {
    const owners: object[] = [pane0, ...extraPanes];
    for (const owner of owners) {
      if (owner === editingPane || paneRuntime(owner) !== runtime) continue;
      const container = paneContainer(owner);
      const existing = textRuntimeLocks.get(container);
      if (!locked) {
        if (!existing) continue;
        existing.remove();
        textRuntimeLocks.delete(container);
        continue;
      }
      if (existing) continue;
      const overlay = document.createElement('div');
      overlay.className = 'fg-text-runtime-lock';
      overlay.textContent = '此图正在另一窗格的文字视图中编辑';
      overlay.style.cssText = 'position:absolute;inset:0;z-index:999;display:flex;align-items:center;justify-content:center;padding:20px;text-align:center;background:rgba(20,22,28,.28);color:var(--fg-text,#fff);font-size:13px;pointer-events:auto;';
      overlay.addEventListener('pointerdown', event => {
        event.stopPropagation();
        showToast('请先在文字视图中“应用并返回”，再编辑这个共享图。', 'warning', 3500);
      });
      container.appendChild(overlay);
      textRuntimeLocks.set(container, overlay);
    }
  };
  const mountTextEditor = (pane: object) => {
    if (textEditors.has(pane)) return;
    const root = paneContainer(pane);
    let editingRuntime: GraphRuntime | null = null;
    const editor = createTextViewEditor(root, {
      getGraph: () => (editingRuntime ?? paneRuntime(pane)).graph as any,
      getGraphName: () => graphDisplayName((editingRuntime ?? paneRuntime(pane)).fileName),
      pauseSimulation: () => editingRuntime?.simManager?.getSim?.()?.stop?.(),
      resumeSimulation: () => {
        if (!editingRuntime) return;
        const runtime = editingRuntime;
        runtime.endTextEdit(pane);
        textEditorRuntimes.delete(pane);
        setPaneTextActive(pane, false);
        setRuntimeInteractionLock(runtime, pane, false);
        setTextGlobalUiHidden(false);
        editingRuntime = null;
        reinitializeRuntimeViews(runtime);
        refreshStructureViews(runtime);
        draw();
      },
      applyGraph: compiled => {
        if (!editingRuntime) throw new Error('文字编辑 runtime 已失效');
        applyCompiledTextGraph(editingRuntime, compiled as GraphData);
        editingRuntime.simManager?.getSim?.()?.stop?.();
      },
      markDirty: () => {
        if (!editingRuntime) return;
        const runtime = editingRuntime;
        runtime.cancelPendingSave();
        runtime.markDirty();
        if (runtime === primaryRuntime) {
          dirtyTabs.add(activeTab);
          pane0.layout.onGraphChanged();
        }
        for (const owner of extraPanes) {
          if (owner.runtime !== runtime) continue;
          owner.dirtyTabs.add(owner.activeTab);
          owner.layout.onGraphChanged();
        }
        if (!runtime.externalConflict && !runtime.fileOperationActive) {
          runtime.saveTimeout = setTimeout(async () => {
            runtime.saveTimeout = null;
            await persistRuntimeSnapshot(runtime, collectRuntimeSettings(runtime));
          }, 300);
        }
        syncSpaceNavigation();
      },
      draw,
      toast: (message, type) => showToast(message, type, 4000),
    });
    const wrapped: TextViewEditor = {
      isActive: editor.isActive,
      enter: () => {
        if (editor.isActive()) return;
        const targetPane = pane === pane0 ? pane0 as unknown as PaneState : pane as PaneState;
        const runtime = paneRuntime(pane);
        if (runtime.graph.settings?.sourceMode === 'vault-readonly') return;
        if (targetPane.structureView && !exitStructureForPane(targetPane)) {
          showToast('当前结构内部视图无法安全退出，暂不能进入文字视图', 'warning', 4000);
          return;
        }
        if (!runtime.beginTextEdit(pane)) {
          showToast('此图已在另一窗格的文字视图中编辑。', 'warning', 4000);
          return;
        }
        try {
          if (coordinateLayoutModes.has(targetPane.activeMode)) clearPaneLayout(targetPane);
          if (pane === pane0) {
            currentAnimationCancel?.();
            currentAnimationCancel = null;
            if (activeMode === 'radial') stopStarLoop();
          } else {
            (pane as PaneState).currentAnimationCancel?.();
            (pane as PaneState).currentAnimationCancel = null;
          }
          editingRuntime = runtime;
          textEditorRuntimes.set(pane, runtime);
          setPaneTextActive(pane, true);
          setRuntimeInteractionLock(runtime, pane, true);
          setTextGlobalUiHidden(true);
          editor.enter();
        } catch (error) {
          runtime.endTextEdit(pane);
          editingRuntime = null;
          textEditorRuntimes.delete(pane);
          setPaneTextActive(pane, false);
          setRuntimeInteractionLock(runtime, pane, false);
          setTextGlobalUiHidden(false);
          showToast(`无法进入文字视图：${error instanceof Error ? error.message : String(error)}`, 'error', 5000);
        }
      },
      requestExit: editor.requestExit,
      preserveDraft: editor.preserveDraft,
      dispose: () => {
        const runtime = editingRuntime;
        editor.dispose();
        if (runtime) {
          runtime.endTextEdit(pane);
          setRuntimeInteractionLock(runtime, pane, false);
        }
        textEditorRuntimes.delete(pane);
        setPaneTextActive(pane, false);
        setTextGlobalUiHidden(false);
        editingRuntime = null;
        textEditors.delete(pane);
      },
    };
    textEditors.set(pane, wrapped);
  };
  const activeTextPane = () => [...textEditors.entries()].find(([, editor]) => editor.isActive())?.[0] ?? null;
  hasActiveTextDraft = () => activeTextPane() !== null;
  blockForTextDraft = action => {
    if (!hasActiveTextDraft()) return false;
    showToast(`文字草稿尚未应用，请先点“应用并返回”再${action}。`, 'warning', 4500);
    return true;
  };
  blockExternalForTextDraft = graphName => {
    const clean = (value: string) => value.replace(/\.json$/, '');
    const affected = [...textEditorRuntimes.values()].some(runtime => clean(runtime.fileName) === clean(graphName));
    if (!affected) return false;
    for (const runtime of textEditorRuntimes.values()) {
      if (clean(runtime.fileName) !== clean(graphName)) continue;
      runtime.markExternalConflict();
      void runtime.invalidateSaves();
    }
    showToast('检测到外部修改；为保护文字草稿，已阻止自动合并。请先应用并返回，再处理冲突。', 'warning', 7000);
    return true;
  };
  mountTextEditor(pane0);
  mountTextEditor(pane1);

  // 即时重绘与聚焦窗格共享 sim 的其他窗格，并同步视觉配置（主题等）
  _syncGraphToOtherPanes_impl = (render = true) => {
    const focusedSM = focusedPaneIndex === PANE_LEFT ? simManager
      : (extraSims[focusedPaneIndex - 1] ?? simManager);

    // 聚焦窗格的视觉配置（用于同步到其他窗格）
    const srcTheme = focusedPaneIndex === PANE_LEFT ? graphTheme
      : (extraPanes[focusedPaneIndex - 1]?.graphTheme ?? graphTheme);
    const srcAccentColor = focusedPaneIndex === PANE_LEFT ? _pane0AccentColor
      : (extraPanes[focusedPaneIndex - 1]?.themeAccentColor ?? _pane0AccentColor);
    const srcAccentAltColor = focusedPaneIndex === PANE_LEFT ? _pane0AccentAltColor
      : (extraPanes[focusedPaneIndex - 1]?.themeAccentAltColor ?? _pane0AccentAltColor);

    const renderPane0IfNeeded = () => {
      if (!pixi || simManager !== focusedSM) return;
      const s = pane0St;
      s.graph = graph; s.selNode = selNode; s.selEdge = selEdge; s.selGroup = selGroup;
      s.linkDist = linkDist; s.labelSize = labelSize; s.charge = charge; s.linkStr = linkStr;
      s.collideR = collideR; s.centerS = centerS; s.groupBound = groupBound;
      s.heatingTime = heatingTime; s.alphaTarget = alphaTarget;
      s.editPanelOpacity = editPanelOpacity; s.useRAFL = useRAFL;
      s.nodeExpand = nodeExpand; s.lineExpand = lineExpand;
      s.showGLabels = showGLabels; s.glMin = glMin; s.glMax = glMax;
      s.gridVis = gridVis; s.gridMode = gridMode; s.axisVis = axisVis;
      s.axisTicks = axisTicks; s.gridSp = gridSp; s.gridWidth = gridWidth;
      s.ar = ar; s.graphTheme = graphTheme; s.focusMode = focusMode;
      (s as any).selectedTooltip = selectedTooltip;
      s.centerMode = centerMode ?? false;
      s.glowAppearance = glowAppearance; s.categoryLayout = categoryLayout;
      s.layoutMode = layoutMode; s.gridSnapEnabled = gridSnapEnabled;
      s.partialGridSnap = partialGridSnap; s.nodeColorStyle = nodeColorStyle;
      s.fixedHollow = fixedHollow; s.fontFamily = fontFamily;
      s.edgeColorGradient = edgeColorGradient; s.edgeWidthByLevel = edgeWidthByLevel;
      s.cardBorderStyle = cardBorderStyle;
      s.draggingNode = draggingNode; s.wasDragged = wasDragged;
      s.search = search; s.sField = sField; s.sDisplayMode = sDisplayMode; s.sMatchMode = sMatchMode;
      s.linkMode = linkMode; s.linkSrc = linkSrc;
      s.linkCursorX = linkCursorX; s.linkCursorY = linkCursorY;
      s.defArrow = defArrow;
      s.themeAccentColor = _pane0AccentColor; s.themeAccentAltColor = _pane0AccentAltColor;
      s.treeMode = treeMode; s.categoryMode = categoryMode;
      s.fullCatMode = fullCatMode; s.activeMode = activeMode;
      s.gw = gw; s.gh = gh; s.undoManager = undoManager;
      s.structureView = pane0.structureView;
      s.structureController = pane0.structureController;
      s.structurePath = [...pane0.structurePath];
      s.structureBoundaryShapes = pane0.structureBoundaryShapes;
      s.hoverStructureId = pane0.hoverStructureId;
      if (render) {
        renderPane(pixi!, scopedPaneGraph(s), scopedPaneSimulationManager(s), nodeSprites, s);
        pane0.hoverStructureId = s.hoverStructureId;
      }
    };

    // 左窗格被其他窗格共享 → 同步主题 + 重绘
    if (focusedPaneIndex !== PANE_LEFT && simManager === focusedSM) {
      graphTheme = srcTheme; _pane0AccentColor = srcAccentColor; _pane0AccentAltColor = srcAccentAltColor;
      applyPaneCanvasBg(pixiContainer, graphTheme);
      renderPane0IfNeeded();
    }
    // 其他窗格共享聚焦窗格的 sim → 同步主题 + 重绘
    for (let i = 0; i < extraPanes.length; i++) {
      if (i + 1 === focusedPaneIndex) continue;
      const sm = extraSims[i]; const px = extraPixis[i]; const pi = extraPanes[i];
      if (!sm || !px || sm !== focusedSM) continue;
      pi.graphTheme = srcTheme;
      pi.themeAccentColor = srcAccentColor;
      pi.themeAccentAltColor = srcAccentAltColor;
      applyPaneCanvasBg(pi.canvasContainer, srcTheme);
      if (render) renderPane(px, scopedPaneGraph(pi), scopedPaneSimulationManager(pi), extraSprites[i], pi);
    }
  };

  function resizeGraphCanvas(layers: PixiLayers, container: HTMLElement) {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    const { viewport } = layers;
    const center = { x: viewport.center.x, y: viewport.center.y };
    layers.app.renderer.resize(width, height);
    viewport.resize(width, height);
    viewport.moveCenter(center.x, center.y);
  }

  async function openFirstSplitPane(fileName: string, prepared?: GraphData, focus = true) {
    const destination = adapter;
    const outgoing = pane1.runtime;
    if (outgoing.fileName !== fileName && !await saveRuntimeNow(outgoing, collectPaneSettings(pane1))) return false;
    if (destination !== adapter || outgoing !== pane1.runtime || splitActive || mountWritesPaused) return false;
    splitActive = true;
    pane1Container.style.display = '';
    dualPane.layoutPanes();
    if (!extraPixis[0]) {
      const px = await createPixiApp(pane1Container);
      extraPixis[0] = pixi1 = pane1.pixi = px;
      bindViewportDrawing(pane1, px);
      px.onContextRestored = () => { simManager1.initSim(); draw(); };
      bindCanvasEvents(pane1, px.app.canvas as any, bindPaneEvents(pane1, px, simManager1, pane1.nodeSprites, { v: null }));
    }
    await loadGraphDataPane1(fileName, false, prepared);
    if (destination !== adapter || !splitActive || paneLoadedTab(pane1) !== fileName) return false;
    dualPane.layoutPanes();
    resizeGraphCanvas(extraPixis[0], pane1Container);
    if (!focus || focusedPaneIndex === PANE_RIGHT) draw();
    else switchFocusedPane(PANE_RIGHT);
    return true;
  }

  function addSplitPane(fileName: string, prepared?: GraphData, focus = true) {
    if (blockForTextDraft('调整分屏')) return;
    const newC = dualPane.addPane();
    const idx = extraPanes.length;
    const np = createPaneState(paneIndexForExtra(idx), newC);
    extraPanes.push(np);
    extraContainers.push(newC);
    extraPixis.push(null);
    extraSims.push(null);
    extraSprites.push(np.nodeSprites);
    attachStructureNavigation(np);
    attachLocalContextNavigation(np);
    mountTextEditor(np);
    // Keep the graph selection while the renderer initializes.
    np.openTabs = [fileName]; np.activeTab = fileName;
    const ready = createPixiApp(newC).then(async px => {
      extraPixis[idx] = px;
      extraPanes[idx].pixi = px;
      np.pixi = px;
      bindViewportDrawing(np, px);
      extraSims[idx] = createSimManager(
        np.graph, () => np.gw, () => np.gh,
        () => np.linkDist, () => np.linkStr, () => np.charge, () => np.centerS,
        () => np.collideR, () => np.groupBound,
        () => np.alphaTarget, () => np.heatingTime,
        () => getCollapsedHierarchyHiddenNodeIds(np.graph),
        () => draw()
      );
      np.simManager = extraSims[idx];
      px.onContextRestored = () => { (extraPanes[idx].simManager || extraSims[idx]).initSim(); draw(); };
      // 加载图数据（可能替换 simManager 为共享的）
      await loadGraphForPane(np, fileName, false, prepared);
      // 在加载之后绑定事件（确保捕获正确的 simManager）
      bindCanvasEvents(np, px.app.canvas as any, bindPaneEvents(
        np, px, extraSims[idx], extraSprites[idx], { v: null }
      ));
      if (!focus || focusedPaneIndex === np.index) draw();
      else switchFocusedPane(np.index);
    });
    syncSpaceNavigation(); draw();
    return ready;
  }
  function removeSplitPane(idx: number) {
    if (blockForTextDraft('关闭窗格')) return;
    // idx = extraPanes 索引。idx=0 是 pane1（右窗格），仅隐藏不销毁。
    if (idx < 0 || idx >= extraPanes.length) return;
    clearPaneMedia(extraPanes[idx]);
    if (graphPathSession?.pane === extraPanes[idx]) closeGraphPath(true);
    if (tidyPreview?.pane === extraPanes[idx]) closeTidyPreview();
    if (overviewOwner?.pane === extraPanes[idx]) clearOverviewTravel();
    saveSpaceViewportForPane(extraPanes[idx]);

    if (idx === 0 && extraPanes.length === 1) {
      splitActive = false;
      paneGraphLoads.delete(pane1);
      openTabRequests.delete(pane1);
      // 仅剩 pane1 → 隐藏分屏（复用 pane1 数据）
      exitStructureForPane(extraPanes[0]);
      extraPanes[0].localContextProjection?.simManager?.getSim?.()?.stop?.();
      extraPanes[0].localContextProjection = null;
      extraPanes[0].localContext = null;
      extraPanes[0].localContextNavigator?.update(null, () => '');
      clearPaneStructureBoundaries(extraPanes[0]);
      clearPaneLayout(extraPanes[0]);
      dualPane.paneContainers[PANE_RIGHT].style.display = 'none';
      dualPane.layoutPanes();
      if (focusedPaneIndex === PANE_RIGHT) switchFocusedPane(PANE_LEFT);
      syncSpaceNavigation(); draw();
      return;
    }

    const lastIdx = extraPanes.length - 1;
    const actualIdx = idx + 1;

    // 若移除的是当前聚焦窗格，先切走
    if (focusedPaneIndex === actualIdx) {
      switchFocusedPane(idx > 0 ? idx : PANE_LEFT);
    }

    // 销毁目标窗格的布局与 pixi
    const np = extraPanes[idx];
    paneGraphLoads.delete(np);
    openTabRequests.delete(np);
    exitStructureForPane(np);
    np.localContextProjection?.simManager?.getSim?.()?.stop?.();
    np.localContextProjection = null;
    np.localContext = null;
    np.localContextNavigator?.dispose();
    np.localContextNavigator = null;
    np.disposeStructureBreadcrumb?.();
    np.disposeStructureBreadcrumb = null;
    textEditors.get(np)?.dispose();
    np.disposeCanvasEvents?.();
    np.disposeCanvasEvents = null;
    clearPaneStructureBoundaries(np, true);
    clearPaneLayout(np);
    runtimeRegistry.release(np.runtime, np);
    // The boolean shortcut also releases Pixi's shared textures, which the surviving panes still use.
    np.pixi?.app.destroy({ removeView: true });

    // 若不是最后一个，用末尾数据填补空缺（保持各数组索引一致）
    if (idx !== lastIdx) {
      extraPanes[idx] = extraPanes[lastIdx];
      extraPanes[idx].index = paneIndexForExtra(idx);
      extraPixis[idx] = extraPixis[lastIdx];
      extraSims[idx] = extraSims[lastIdx];
      extraSprites[idx] = extraSprites[lastIdx];
      extraContainers[idx] = extraContainers[lastIdx];
      extraPanes[idx].canvasContainer = dualPane.paneContainers[idx + 1];
      if (focusedPaneIndex === lastIdx + 1) focusedPaneIndex = idx + 1;
    }

    // 移除末尾
    extraPanes.pop(); extraPixis.pop(); extraSims.pop();
    extraSprites.pop(); extraContainers.pop();
    dualPane.setFocusedPane(focusedPaneIndex);
    dualPane.removePane();

    // 修正关联；全局 pane 索引始终为 extra 数组索引 + 1。
    reindexExtraPanes(extraPanes);
    for (let i = idx; i < extraPanes.length; i++) {
      extraPanes[i].pixi = extraPixis[i];
      extraPanes[i].simManager = extraSims[i];
    }

    if (idx === 0 && extraPanes.length > 0) {
      pane1 = extraPanes[0];
      pixi1 = pane1.pixi;
      simManager1 = pane1.simManager;
      extraSims[0] = pane1.simManager;
    }

    syncSpaceNavigation(); draw();
  }
  // paneContainers 跟踪（兼容现有引用）
  const paneContainers = dualPane.paneContainers;
  const focusedUndoManager = () => focusedExtraPane()?.undoManager ?? undoManager;
  const focusedGraph = () => focusedExtraPane()?.graph ?? graph;
  const focusedLinkActive = () => focusedExtraPane()?.linkMode ?? linkMode;
  const clearLinkPreview = (pane: Pick<PaneState, 'pixi'> | null | undefined) => {
    const linkGfx = pane?.pixi && (pane.pixi.edgeLayer as any)._linkGfx;
    if (!linkGfx) return;
    if (!linkGfx.destroyed) linkGfx.clear();
    else (pane!.pixi!.edgeLayer as any)._linkGfx = null;
  };
  const finishLinkMode = (pane = focusedExtraPane()) => {
    if (pane) {
      pane.linkMode = false;
      pane.linkSrc = null;
      pane.linkCursorX = 0;
      pane.linkCursorY = 0;
      clearLinkPreview(pane);
    } else {
      linkMode = false;
      linkSrc = null;
      linkCursorX = 0;
      linkCursorY = 0;
      clearLinkPreview(pane0);
    }
    syncFocusedCommands();
    draw();
  };
  const focusedLayoutMode = () => focusedExtraPane()?.activeMode ?? activeMode;
  const isFocusedCardLayout = () => ['cardgrid', 'category', 'fullcat'].includes(focusedLayoutMode());

  const runFocusedHistory = (direction: 'undo' | 'redo') => {
    const targetPane = focusedExtraPane();
    const ownerPane = targetPane ?? pane0 as unknown as PaneState;
    if (ownerPane.structureView) {
      showToast('请先退出结构内部视图，再撤销或重做整图', 'warning', 3000);
      return;
    }
    const targetGraph = targetPane?.graph ?? graph;
    const manager = targetPane?.undoManager ?? undoManager;
    const previousNodes = new Map(targetGraph.nodes.map(node => [node.id, node]));
    if (!manager[direction](targetGraph)) return;
    const runtime = paneRuntime(ownerPane);
    const nextNodes = new Map(targetGraph.nodes.map(node => [node.id, node]));
    retainRuntimeMedia(runtime, id => {
      const previous = previousNodes.get(id), next = nextNodes.get(id);
      return !!next && !!previous && next.mediaType === previous.mediaType && next.mediaUrl === previous.mediaUrl;
    });
    for (const owner of allPaneOwners()) {
      if (paneRuntime(owner) !== runtime) continue;
      owner.currentAnimationCancel?.();
      owner.currentAnimationCancel = null;
    }
    if (ownerPane.activeMode === 'auto') reframeTidyRegions(targetGraph);
    reinitializeRuntimeViews(runtime);
    if (targetPane) {
      targetPane.selNode = null;
      targetPane.selEdge = null;
      targetPane.selGroup = null;
      scheduleSaveForPane(targetPane);
    } else {
      clearEd();
      scheduleSave();
    }
    syncFocusedCommands();
    draw();
  };

  const toggleFocusedLinkMode = () => {
    const targetPane = focusedExtraPane();
    const wasActive = targetPane?.linkMode ?? linkMode;
    const touchToolbar = document.documentElement.classList.contains('has-mobile-toolbar');
    if (wasActive) {
      finishLinkMode(targetPane);
      if (!touchToolbar) showToast('已退出连线模式', 'info', 2500);
      return false;
    }
    const pane = targetPane ?? pane0 as unknown as PaneState;
    if (pane.structureView || !canMutateCanvasPane(pane)) {
      showToast('请在可编辑的整图中开始连线', 'info', 2500);
      return false;
    }
    if (touchToolbar) boxSelectMode = false;
    const initialSource = focusedMobileSelectionState().isSingleOrdinaryNode
      ? pane.selNode
      : null;
    const sourceNode = initialSource
      ? (targetPane?.simManager ?? simManager).getSim()?.nodes().find((node: any) => node.id === initialSource)
      : null;
    if (targetPane) {
      targetPane.linkMode = true;
      targetPane.linkSrc = initialSource;
      targetPane.linkCursorX = sourceNode?.x ?? 0;
      targetPane.linkCursorY = sourceNode?.y ?? 0;
      clearLinkPreview(targetPane);
    } else {
      linkMode = true;
      linkSrc = initialSource;
      linkCursorX = sourceNode?.x ?? 0;
      linkCursorY = sourceNode?.y ?? 0;
      clearLinkPreview(pane0);
    }
    draw();
    syncFocusedCommands();
    if (!touchToolbar) showToast(initialSource
      ? '选择目标节点，或点击空白处长出新想法'
      : '点击源节点，再点击目标；点击空白处可以长出新想法', 'info', 3000);
    return true;
  };

  function syncEditorShellGeometry(): DOMRect {
    const shell = editorShell.getBoundingClientRect();
    const bottom = `${Math.ceil(shell.bottom - appShell.getBoundingClientRect().top)}px`;
    if (appShell.style.getPropertyValue('--fg-editor-shell-bottom') !== bottom) {
      appShell.style.setProperty('--fg-editor-shell-bottom', bottom);
    }
    return shell;
  }

  function graphTopClearance(canvas: DOMRect): number {
    const chrome = [syncEditorShellGeometry(), floatingTop.getBoundingClientRect()];
    let bottom = canvas.top;
    for (const rect of chrome) {
      if (rect.width > 0 && rect.height > 0 && rect.right > canvas.left && rect.left < canvas.right
        && rect.bottom > canvas.top && rect.top < canvas.bottom) bottom = Math.max(bottom, rect.bottom);
    }
    return bottom - canvas.top;
  }

  function manualNodeNoteArea(canvas: DOMRect, anchorY: number, inspector: HTMLElement | null) {
    const visual = window.visualViewport;
    const top = Math.max(canvas.top + graphTopClearance(canvas), visual?.offsetTop ?? 0);
    const bottom = Math.min(canvas.bottom, (visual?.offsetTop ?? 0) + (visual?.height ?? innerHeight));
    const occlusions = [inspector, document.querySelector<HTMLElement>('.fg-mobile-toolbar')]
      .flatMap(control => control ? [control.getBoundingClientRect()] : []);
    const reading = computeNodeNoteReadingRange({ left: canvas.left, right: canvas.right, top, bottom }, anchorY, occlusions);
    return DOMRect.fromRect({ x: canvas.left, y: reading?.top ?? top, width: canvas.width, height: reading ? reading.bottom - reading.top : 0 });
  }

  function graphFramingInsets(canvasRect: DOMRect, occluder?: HTMLElement, panelAbove?: boolean) {
    const sidebarRect = sidebar.sidebar.getBoundingClientRect();
    const left = sidebarRect.right > canvasRect.left && sidebarRect.left < canvasRect.right
      ? Math.max(14, sidebarRect.right - canvasRect.left + 14)
      : 14;
    const panelRect = occluder?.getBoundingClientRect();
    const above = Boolean(panelRect) && (panelAbove ?? canvasRect.width <= DRAFT_COMPACT_WIDTH);
    const top = Math.max(graphTopClearance(canvasRect), panelRect && above ? panelRect.bottom - canvasRect.top : 0) + 14;
    const mobileBar = document.querySelector<HTMLElement>('.fg-mobile-toolbar');
    const mobileBarStyle = mobileBar ? getComputedStyle(mobileBar) : null;
    const mobileBarRect = mobileBar && mobileBarStyle?.display !== 'none' && (occluder || mobileBarStyle?.visibility !== 'hidden')
      ? mobileBar.getBoundingClientRect() : null;
    const right = panelRect && !above ? canvasRect.right - panelRect.left + 16 : 22;
    const bottom = mobileBarRect ? Math.max(30, canvasRect.bottom - mobileBarRect.top + 18) : 30;
    return { left, top, right, bottom };
  }

  function fitPaneNodes(targetPane: PaneState | any, nodes: any[], time = FIT_ALL_DURATION, occluder?: HTMLElement, panelAbove?: boolean) {
    const targetPixi = targetPane?.pixi ?? (targetPane === pane0 ? pixi : null);
    const positionedNodes = nodes.filter(node => Number.isFinite(node.x) && Number.isFinite(node.y));
    if (!targetPixi || positionedNodes.length === 0) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const node of positionedNodes) {
      const card = node._semanticCard;
      const halfWidth = card?.width ? card.width / 2 : (node.radius || 9);
      const halfHeight = card?.height ? card.height / 2 : (node.radius || 9);
      minX = Math.min(minX, node.x - halfWidth);
      maxX = Math.max(maxX, node.x + halfWidth);
      minY = Math.min(minY, node.y - halfHeight);
      maxY = Math.max(maxY, node.y + halfHeight);
    }
    const viewport = targetPixi.viewport;
    const canvasRect = targetPixi.app.canvas.getBoundingClientRect();
    const { left: leftInset, top: topInset, right: rightInset, bottom: bottomInset } = graphFramingInsets(canvasRect, occluder, panelAbove);
    const availableWidth = Math.max(1, viewport.screenWidth - leftInset - rightInset);
    const availableHeight = Math.max(1, viewport.screenHeight - topInset - bottomInset);
    const compact = positionedNodes.every(node => node._semanticCard?.form === 'node')
      && !targetPane.localContext && !targetPane.structureBoundaryShapes?.size;
    // Node view has no card excerpts or region captions. Its existing label
    // footprints already reserve space, so an extra card-sized margin would
    // needlessly shrink even a handful of ideas on a phone.
    const width = Math.max(1, maxX - minX + (compact ? 28 : 90));
    const height = Math.max(1, maxY - minY + (compact ? 36 : 100));
    let scale = Math.min(availableWidth / width, availableHeight / height, 1.35) * (compact ? 0.96 : 0.9);
    if (time === 0) {
      viewport.setZoom(scale, false);
      scale = viewport.scale.x;
    }
    const screenCenterX = leftInset + availableWidth / 2;
    const screenCenterY = topInset + availableHeight / 2;
    const worldCenterX = (minX + maxX) / 2 - (screenCenterX - viewport.screenWidth / 2) / scale;
    const worldCenterY = (minY + maxY) / 2 - (screenCenterY - viewport.screenHeight / 2) / scale;
    if (time === 0) viewport.moveCenter(worldCenterX, worldCenterY);
    else viewport.animate({ scale, position: { x: worldCenterX, y: worldCenterY }, time });
  }

  /** Keep the reader's zoom and framing unless newly revealed content falls
   * outside the usable canvas. In that case, pan only by the missing margin. */
  function revealPaneNodes(targetPane: PaneState | any, nodes: any[], time = 280, occluder?: HTMLElement, panelAbove?: boolean) {
    const targetPixi = targetPane?.pixi ?? (targetPane === pane0 ? pixi : null);
    if (!targetPixi || nodes.length === 0) return;
    const viewport = targetPixi.viewport;
    const scale = Math.max(0.01, viewport.scale.x || 1);
    const canvasRect = targetPixi.app.canvas.getBoundingClientRect();
    const sidebarRect = sidebar.sidebar.getBoundingClientRect();
    const left = (sidebarRect.right > canvasRect.left && sidebarRect.left < canvasRect.right
      ? Math.max(18, sidebarRect.right - canvasRect.left + 18)
      : 18) + 22;
    const panelRect = occluder?.getBoundingClientRect();
    const above = Boolean(panelRect) && (panelAbove ?? canvasRect.width <= DRAFT_COMPACT_WIDTH);
    const top = Math.max(graphTopClearance(canvasRect), panelRect && above ? panelRect.bottom - canvasRect.top : 0) + 40;
    const right = Math.min(viewport.screenWidth, panelRect && !above ? panelRect.left - canvasRect.left : Infinity) - 42;
    const mobileBar = document.querySelector<HTMLElement>('.fg-mobile-toolbar');
    const mobileBarStyle = mobileBar ? getComputedStyle(mobileBar) : null;
    const mobileBarRect = mobileBar && mobileBarStyle?.display !== 'none' && mobileBarStyle?.visibility !== 'hidden'
      ? mobileBar.getBoundingClientRect() : null;
    const bottom = viewport.screenHeight - (mobileBarRect
      ? Math.max(50, canvasRect.bottom - mobileBarRect.top + 20)
      : 50);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const node of nodes) {
      const screen = viewport.toScreen(node.x, node.y);
      const card = node._semanticCard;
      const halfWidth = (card?.width ? card.width / 2 : (node.radius || 9)) * scale;
      const halfHeight = (card?.height ? card.height / 2 : (node.radius || 9)) * scale;
      minX = Math.min(minX, screen.x - halfWidth);
      maxX = Math.max(maxX, screen.x + halfWidth);
      minY = Math.min(minY, screen.y - halfHeight);
      maxY = Math.max(maxY, screen.y + halfHeight);
    }
    let dx = 0, dy = 0;
    if (minX < left) dx = minX - left;
    else if (maxX > right) dx = maxX - right;
    if (minY < top) dy = minY - top;
    else if (maxY > bottom) dy = maxY - bottom;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    const x = viewport.center.x + dx / scale, y = viewport.center.y + dy / scale;
    if (time === 0) viewport.moveCenter(x, y);
    else viewport.animate({ position: { x, y }, time });
  }

  function revealEditedSelection(occluder: HTMLElement, inlineTitle?: InlineNodeTitleAnchor) {
    // A keyboard opened by a tool should scroll that tool without reframing the selected node.
    if (document.activeElement?.closest('.fg-editor-tools .fg-toolbar-popover')) return;
    const pane = focusedPaneState();
    const targetPixi = panePixi(pane);
    if (!targetPixi || pane.centerMode || pane.draggingNode || targetPixi.viewport.pause
      || ['cardgrid', 'category', 'fullcat'].includes(pane.activeMode)) return;
    const incoming = targetPixi.viewport.plugins.get('animate');
    if (incoming && searchAnimations.has(incoming)) {
      return () => { if (targetPixi.viewport.plugins.get('animate') === incoming) targetPixi.viewport.plugins.remove('animate'); };
    }
    const ids = new Set<string>();
    if (pane.selNode) ids.add(pane.selNode);
    else if (pane.selEdge !== null) {
      const index = originalEdgeIndexForPane(pane, pane.selEdge);
      const edge = index === null ? null : paneRuntimeGraph(pane).edges[index];
      if (edge) for (const endpoint of [edge.source, edge.target]) ids.add(typeof endpoint === 'object' ? endpoint.id : endpoint);
    }
    const sprites = pane.index === PANE_LEFT ? nodeSprites : extraSprites[pane.index - 1];
    const viewport = targetPixi.viewport, canvas = targetPixi.app.canvas.getBoundingClientRect();
    if (!canvas.width || !canvas.height) return;
    const scaleX = viewport.screenWidth / canvas.width, scaleY = viewport.screenHeight / canvas.height;
    const titleTop = inlineTitle ? (inlineTitle.y - canvas.top) * scaleY : Infinity;
    const titleBottom = inlineTitle ? (inlineTitle.y - canvas.top + occluder.offsetHeight) * scaleY : -Infinity;
    const targets: RevealRect[] = [];
    for (const id of ids) {
      const sprite = sprites?.get(id);
      if (!sprite || !sprite.container.visible || sprite.container.destroyed) continue;
      const bounds = (inlineTitle ? sprite.circle : sprite.container).getBounds().rectangle;
      targets.push({ left: bounds.x, top: Math.min(bounds.y, titleTop), right: bounds.x + bounds.width,
        bottom: Math.max(bounds.y + bounds.height, titleBottom) });
    }
    const localRect = (rect: DOMRect): RevealRect => ({
      left: (rect.left - canvas.left) * scaleX, top: (rect.top - canvas.top) * scaleY,
      right: (rect.right - canvas.left) * scaleX, bottom: (rect.bottom - canvas.top) * scaleY,
    });
    const dock = inlineTitle || occluder.classList?.contains('is-keyboard-editing')
      ? null : document.querySelector<HTMLElement>('.fg-mobile-toolbar');
    const obstacles = [inlineTitle ? null : occluder, sidebar.sidebar, editorShell, floatingTop, dock]
      .filter((element): element is HTMLElement => !!element && getComputedStyle(element).display !== 'none' && getComputedStyle(element).visibility !== 'hidden')
      .map(element => localRect(element.getBoundingClientRect()));
    const visual = window.visualViewport;
    const screen = {
      left: Math.max(16, ((visual?.offsetLeft || 0) - canvas.left) * scaleX + 16),
      top: Math.max(16, ((visual?.offsetTop || 0) - canvas.top) * scaleY + 16),
      right: Math.min(viewport.screenWidth - 16, ((visual?.offsetLeft || 0) + (visual?.width || window.innerWidth) - canvas.left) * scaleX - 16),
      bottom: Math.min(viewport.screenHeight - 16, ((visual?.offsetTop || 0) + (visual?.height || window.innerHeight) - canvas.top) * scaleY - 16),
    };
    const shift = computeRevealTranslation(targets, screen, obstacles);
    if (!shift) return;
    const center = { x: viewport.center.x - shift.x / viewport.scale.x, y: viewport.center.y - shift.y / viewport.scale.y };
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      viewport.moveCenter(center.x, center.y); draw();
    } else {
      viewport.animate({ position: center, time: 240, removeOnInterrupt: true });
      const animation = viewport.plugins.get('animate');
      return () => { if (viewport.plugins.get('animate') === animation) viewport.plugins.remove('animate'); };
    }
  }

  function fitFocusedPane() {
    const targetPane = focusedExtraPane();
    const focusedPane = targetPane ?? pane0 as unknown as PaneState;
    const controller = focusedPane.layout.current;
    const automatic = controller instanceof SemanticLayoutController;
    if (automatic && controller.flush()) draw();
    const sprites = focusedPane.index === PANE_LEFT ? nodeSprites : extraSprites[focusedPane.index - 1];
    const finalNodes = automatic
      ? new Map(scopedPaneGraph(focusedPane).nodes.map(node => [node.id, node]))
      : null;
    const nodes = (scopedPaneSimulationManager(focusedPane)?.getSim()?.nodes() ?? [])
      .filter((node: any) => !sprites || sprites.has(node.id))
      .map((node: any) => finalNodes?.get(node.id) ?? node);
    fitPaneNodes(focusedPane, nodes);
  }

  const linkBtn = document.createElement('button');
  linkBtn.className = 'fg-action fg-action-toggle';
  linkBtn.setAttribute('aria-pressed', 'false');
  linkBtn.textContent = '关系';
  linkBtn.title = '在两条内容之间建立关系';
  linkBtn.dataset.mobileDuplicate = 'true';
  linkBtn.style.cssText = `font-size:${V('--fg-font-md', '0.85em')};padding:2px 8px;cursor:pointer;`;
  linkBtn.onclick = toggleFocusedLinkMode;
  primaryRow.appendChild(linkBtn);

  const focusedRelationCaption = () => {
    const pane = focusedPaneState(), index = pane.selEdge;
    if (index === null || inlineCaptionEdges.has(pane) || !canMutateCanvasPane(pane)) return null;
    const binding = edgeCaptionTarget(pane, index);
    return binding ? { pane, index, edge: binding.edge } : null;
  };

  // --- 移动端浮动工具栏 ---
  const mobileToolbar = createMobileToolbar({
    createNode: createNodeInFocusedPane,
    createChildNode: createChildNodeInFocusedPane,
    activateSelection: () => {
      const pane = focusedPaneState();
      const nodeId = pane.selNode;
      if (nodeId) enterStructureForPane(pane, nodeId);
    },
    raiseHeading: () => changeFocusedHeading(-1),
    lowerHeading: () => changeFocusedHeading(1),
    getSelectionState: focusedMobileSelectionState,
    undo: () => { if (!focusedInteractionBlocked('撤销')) runFocusedHistory('undo'); },
    redo: () => { if (!focusedInteractionBlocked('重做')) runFocusedHistory('redo'); },
    fitView: () => { if (!focusedInteractionBlocked('调整视图')) fitFocusedPane(); },
    toggleLinkMode: () => focusedInteractionBlocked('切换连线模式') ? focusedLinkActive() : toggleFocusedLinkMode(),
    toggleBoxSelectMode: () => {
      if (focusedInteractionBlocked('切换框选模式') || isFocusedCardLayout()) return false;
      boxSelectMode = !boxSelectMode;
      syncFocusedCommands();
      return boxSelectMode;
    },
    getLinkActive: focusedLinkActive,
    getLinkSourceLabel: () => {
      const pane = focusedPaneState();
      const source = pane.linkSrc && paneRuntimeGraph(pane).nodes.find(node => node.id === pane.linkSrc);
      return source ? String(source._spaceReferenceLabel || source.label || '').trim() || '未命名节点' : null;
    },
    getRelationCaptionAction: () => {
      const relation = focusedRelationCaption();
      return relation ? relation.edge.label?.trim() ? '修改关系说明' : '写关系说明' : null;
    },
    editRelationCaption: () => {
      const relation = focusedRelationCaption();
      if (relation) beginEdgeCaptionEditForPane(relation.pane, relation.index, undefined, relation.edge);
    },
    getBoxSelectActive: () => boxSelectMode,
    getBoxSelectEnabled: () => !focusedLinkActive() && !hasActiveTextDraft() && !isFocusedCardLayout(),
    canUndo: () => !hasActiveTextDraft() && focusedUndoManager().canUndo(),
    canRedo: () => !hasActiveTextDraft() && focusedUndoManager().canRedo(),
  });
  appShell.appendChild(mobileToolbar.element);
  syncFocusedCommands = () => {
    const linkActive = focusedLinkActive();
    linkBtn.setAttribute('aria-pressed', String(linkActive));
    mobileToolbar.sync();
  };
  syncFocusedCommands();
  window.addEventListener('beforeunload', () => mobileToolbar.destroy(), { once: true });

  // --- 布局切换时保存/恢复固定节点 ---
  let savedFixedNodes: { id: string; x: number; y: number; fx: number | null; fy: number | null; fixed: boolean }[] = [];
  let savedGroupModes: { id: string; mode: string; nodeColorMode: string; nodeColor: string }[] = [];
  const saveFixedState = () => {
    savedFixedNodes = graph.nodes.map(n => ({ id: n.id, x: n.x, y: n.y, fx: n.fx, fy: n.fy, fixed: n.fixed || false }));
    savedGroupModes = graph.groups.map(g => ({ id: g.id, mode: g.displayMode, nodeColorMode: g.nodeColorMode || 'off', nodeColor: g.nodeColor || g.color || '#5B8FF9' }));
  };
  const restoreFixedState = () => {
    for (const s of savedFixedNodes) {
      const n = graph.nodes.find(n => n.id === s.id);
      if (n) { n.x = s.x; n.y = s.y; n.fx = s.fx; n.fy = s.fy; n.fixed = s.fixed; }
    }
    for (const gs of savedGroupModes) {
      const g = graph.groups.find(g => g.id === gs.id);
      if (g) { g.displayMode = gs.mode as any; g.nodeColorMode = gs.nodeColorMode as any; g.nodeColor = gs.nodeColor; }
    }
  };

  // --- 树形布局 ---
  let treeMode = false;

  const applyTreeLayoutV3 = (runtime = primaryRuntime) => {
    const manager = simManager;
    const projection = getStructureProjection(graph);
    if (projection.nodes.length === 0) return;
    const result = computeTreeLayout(projection.nodes, projection.edges);
    const originalIndexByEdge = new Map(graph.edges.map((edge, index) => [edge, index]));
    for (const edge of graph.edges) {
      delete (edge as any)._conflict;
      delete (edge as any)._treeRoute;
    }
    for (const projectionIndex of result.treeEdgeIndices) {
      const edge = projection.edges[projectionIndex];
      if (!edge || edge._structureMembership) continue;
      const originalIndex = Number.isInteger(edge._originalIndex)
        ? edge._originalIndex
        : originalIndexByEdge.get(edge);
      if (originalIndex != null && graph.edges[originalIndex]) (graph.edges[originalIndex] as any)._treeRoute = true;
    }
    for (const projectionIndex of result.crossEdgeIndices) {
      const edge = projection.edges[projectionIndex];
      if (!edge || edge._structureMembership) continue;
      const originalIndex = Number.isInteger(edge._originalIndex)
        ? edge._originalIndex
        : originalIndexByEdge.get(edge);
      if (originalIndex != null && graph.edges[originalIndex]) (graph.edges[originalIndex] as any)._conflict = true;
    }
    for (const node of projection.nodes) {
      const target = result.positions.get(node.id);
      if (!target) continue;
      (node as any)._treeX = target.x;
      (node as any)._treeY = target.y;
      (node as any)._treeDepth = target.depth;
      (node as any)._treeParentId = result.parentByNode.get(node.id) ?? null;
    }
    const simNodes = manager.getSim()?.nodes() || [];
    manager.getSim()?.stop();
    manager.setStaticMode(true);
    currentAnimationCancel?.();
    currentAnimationCancel = startNodeAnimation({
      nodes: projection.nodes,
      simNodes,
      getTarget: node => {
        if (node.fixed) return null;
        const point = result.positions.get(node.id);
        return point ? { x: point.x, y: point.y } : null;
      },
      duration: 520,
      easing: EASING.smoothStep,
      onFrame: () => sharedState.directDraw?.(),
      onComplete: () => {
        for (const node of projection.nodes) {
          if (!node.fixed) { node.fx = null; node.fy = null; }
        }
        manager.initStatic();
        draw();
        scheduleSaveForRuntime(runtime);
      },
    });
  };

  // 导入多媒体按钮
  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.textContent = '导入附件';
  importBtn.onclick = async () => {
    const session = captureMediaImport(focusedPaneState());
    if (!session) return;
    controlsDetails.open = false;
    const ea = (window as any).electronAPI;
    if (ea?.openFile) {
      try {
        const filePath = await ea.openFile();
        if (!filePath) return;
        const name = filePath.split(/[\\/]/).pop() || 'file';
        const type = mediaTypeForFile(name);
        if (!type) { showToast('请选择图片、音视频、PDF 或文本文件', 'info'); return; }
        if (!session.valid()) { showToast('目标空间已变化，未导入附件', 'info'); return; }
        const value = type === 'md' ? await ea.readFile(filePath) : filePath;
        if (typeof value !== 'string') throw new Error(value?.error || 'Cannot read attachment');
        if (session.add([{ name, type, value }]).length) showToast('已导入附件', 'success');
        else showToast('目标空间已变化，未导入附件', 'info');
      } catch (error) {
        showToast('无法读取附件，请重新选择文件', 'error', 3500);
        console.warn('[nodespace] Attachment import:', error);
      }
      return;
    }
    const inp = document.createElement('input');
    inp.type = 'file'; inp.multiple = true; inp.accept = MEDIA_FILE_ACCEPT;
    inp.onchange = () => { if (inp.files?.length) void importBrowserFiles(session, Array.from(inp.files)); };
    inp.click();
  };

  const backupActions = document.createElement('div');
  backupActions.className = 'fg-backup-actions';
  backupActions.setAttribute('role', 'group');
  backupActions.setAttribute('aria-label', '图文件操作');
  const exportBackupButton = document.createElement('button');
  exportBackupButton.type = 'button';
  exportBackupButton.textContent = '导出备份';
  const restoreBackupButton = document.createElement('button');
  restoreBackupButton.type = 'button';
  restoreBackupButton.textContent = '从备份恢复';
  backupActions.append(importBtn, exportBackupButton, restoreBackupButton);

  exportBackupButton.onclick = async () => {
    const pane = focusedPaneState();
    const runtime = pane.index === PANE_LEFT ? primaryRuntime : pane.runtime;
    const graphId = runtime.fileName;
    const destination = adapter;
    if (!graphId || graphId !== (pane.index === PANE_LEFT ? activeTab : pane.activeTab)) {
      showToast('请等空间加载完再导出备份', 'info');
      return;
    }
    if (isVaultLocationTabId(graphId) || runtime.graph.settings?.sourceMode === 'vault-readonly') {
      showToast('备份只适用于可编辑的图空间。资料库原文请单独备份。', 'info', 5000);
      return;
    }
    if (blockForTextDraft('导出备份') || runtime.textEditActive) return;
    exportBackupButton.disabled = true;
    try {
      const name = graphId.split(/[\\/]/).pop()!.replace(/\.json$/i, '');
      const routes = readingRouteMemory.list(graphId);
      const routeOptions = routes.length ? createBackupRouteOptions(routes) : null;
      if (routeOptions && !await confirmAction(`导出「${name}」的备份`, { body: routeOptions.body, confirm: '导出备份' })) return;
      if (destination !== adapter || focusedPaneState() !== pane || runtime !== paneRuntime(pane)
        || runtime.fileName !== graphId || mountWritesPaused || blockForTextDraft('导出备份') || runtime.textEditActive) return;
      exportBackupButton.textContent = '正在整理…';
      const settings = pane.index === PANE_LEFT ? collectSettings() : collectPaneSettings(pane);
      const { text, summary } = await createSpaceBackup({
        name, graphId, graph: { ...runtime.graph, settings }, readingRoutes: routeOptions?.selected(),
      });
      const fileName = backupFileStem(name) + SPACE_BACKUP_EXTENSION;
      const contents = describeBackupContents(summary);
      const messageType = summary.missingAttachments ? 'warning' : 'success';
      if (safIsAvailable()) {
        const saved = await safSaveBackup(fileName, text);
        if (saved) showToast(`已保存备份 · ${contents}`, messageType, 5500);
        return;
      }
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      try { link.click(); }
      finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30_000); }
      showToast(`已提交备份下载 · ${contents}`, messageType, 5500);
    } catch (error) {
      showToast(`无法导出备份：${error instanceof Error ? error.message : '请重试'}`, 'error', 5500);
    } finally {
      exportBackupButton.disabled = false;
      exportBackupButton.textContent = '导出备份';
    }
  };

  restoreBackupButton.onclick = () => {
    if (blockForTextDraft('恢复备份')) return;
    const destination = adapter;
    const scope = mountedStorageScope;
    const pane = focusedPaneState();
    const originatingTab = paneLoadedTab(pane);
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file || restoreBackupButton.disabled) return;
      if (file.size > SPACE_BACKUP_MAX_FILE_BYTES) { showToast('备份文件太大，无法读取', 'error'); return; }
      restoreBackupButton.disabled = true;
      restoreBackupButton.textContent = '正在检查…';
      const restoreReceipt: { persistedPath: string | null } = { persistedPath: null };
      try {
        const text = await file.text();
        const { name, summary } = inspectSpaceBackup(text);
        if (destination !== adapter) { showToast('存储位置已切换，请重新选择备份', 'info'); return; }
        if (!await confirmAction(`恢复「${name}」为一个新空间？原有图不会被覆盖。${describeBackupContents(summary)}。`,
          { confirm: '恢复为新空间', cancel: '取消' })) return;
        if (destination !== adapter || blockForTextDraft('恢复备份')) {
          if (destination !== adapter) showToast('存储位置已切换，请重新选择备份', 'info');
          return;
        }
        await workspaceMutations.run(async lease => {
          if (lease.adapter !== destination || lease.scope !== scope || !lease.isCurrent()) throw new Error('存储位置已切换');
          restoreBackupButton.textContent = '正在恢复…';
          await graphPrintIndexReady;
          if (!lease.isCurrent()) throw new Error('存储位置已切换');
          const path = await findRestoreCopyPath(name, destination, candidate =>
            isNewGraphPathReserved(candidate) || graphPrintStore.list(scope, candidate).length > 0);
          const restored = await restoreSpaceBackup(text, {
            restoredGraphId: path,
            saveGraph: data => writeNewGraphInLease(lease, destination, path, data),
          });
          restoreReceipt.persistedPath = path;
          const graphName = path.replace(/\.json$/i, '');
          const routes = restored.readingRoutes;
          const restoredRoutes = !routes?.length || lease.isCurrent() && readingRouteMemory.saveMany(path, routes);
          if (restoredRoutes) showToast(`已恢复为「${graphName}」${(summary.vaultReferences || summary.spaceReferences) ? ' · 右键待关联节点可重新选择引用目标' : ''}`, 'success', 6500);
          else showToast(`图已恢复为「${graphName}」，阅读路线暂未写入本机`, 'warning', 6500);
          if (lease.isCurrent()) {
            await refreshFileTree();
            if (lease.isCurrent() && focusedPaneState() === pane && paneLoadedTab(pane) === originatingTab && !blockForTextDraft('打开恢复的空间')) {
              controlsDetails.open = false;
              await openTab(path);
            }
          }
        });
      } catch (error) {
        if (restoreReceipt.persistedPath) showToast(`备份已恢复，暂时无法打开「${restoreReceipt.persistedPath.replace(/\.json$/i, '')}」；请从侧栏打开。`, 'warning', 6500);
        else showToast(`无法恢复备份：${error instanceof Error ? error.message : '请重试'}`, 'error', 6500);
      } finally {
        restoreBackupButton.disabled = false;
        restoreBackupButton.textContent = '从备份恢复';
      }
    };
    input.click();
  };


  let categoryMode = false;
  let fullCatMode = false;

  // --- 统一布局模式选择器 ---
  interface SavedLayout { name: string; nodes: { id: string; x: number; y: number; fx: number | null; fy: number | null; fixed: boolean }[]; groupModes: { id: string; mode: string }[]; }
  const readSavedLayouts = (fileName: string): SavedLayout[] => {
    try {
      const items = JSON.parse(localStorage.getItem(`fg-layouts-${fileName}`) || '[]');
      return Array.isArray(items) ? items.filter(item => item && typeof item.name === 'string'
        && Array.isArray(item.nodes) && Array.isArray(item.groupModes)) : [];
    } catch { return []; }
  };
  const writeSavedLayouts = (fileName: string, layouts: SavedLayout[]) => {
    localStorage.setItem(`fg-layouts-${fileName}`, JSON.stringify(layouts));
  };

  const layoutDetails = document.createElement('details');
  layoutDetails.className = 'fg-toolbar-panel fg-layout-panel';
  layoutDetails.addEventListener('toggle', () => {
    if (layoutDetails.open) renderModeBar();
  });
  const layoutSum = document.createElement('summary');
  layoutSum.className = toolbarSummaryClass;
  layoutSum.textContent = '视图';
  layoutDetails.appendChild(layoutSum);
  const layoutPopover = document.createElement('div');
  layoutPopover.className = 'fg-toolbar-popover fg-layout-popover';
  layoutDetails.appendChild(layoutPopover);
  const modeRow = document.createElement('div');
  modeRow.className = 'fg-mode-switcher';
  layoutPopover.appendChild(modeRow);
  const viewAlternatives = document.createElement('details');
  viewAlternatives.className = 'fg-view-alternatives';
  const viewAlternativesSummary = document.createElement('summary');
  viewAlternativesSummary.textContent = '其他观察方式';
  viewAlternatives.appendChild(viewAlternativesSummary);
  const alternateModeRow = document.createElement('div');
  alternateModeRow.className = 'fg-view-alternate-modes';
  viewAlternatives.appendChild(alternateModeRow);
  layoutPopover.appendChild(viewAlternatives);
  const formRow = document.createElement('div');
  formRow.className = 'fg-semantic-form-switcher';
  formRow.style.cssText = `display:flex;align-items:center;gap:5px;padding:8px 1px 1px;border-top:1px solid ${V('--fg-border-light','rgba(255,255,255,0.12)')};`;
  layoutPopover.appendChild(formRow);
  const viewToolsRow = document.createElement('div');
  viewToolsRow.className = 'fg-view-tools';
  layoutPopover.appendChild(viewToolsRow);
  const semanticLegendDetails = document.createElement('details');
  semanticLegendDetails.className = 'fg-semantic-legend-details';
  const semanticLegendSummary = document.createElement('summary');
  semanticLegendSummary.textContent = '关系与内容标记';
  semanticLegendDetails.appendChild(semanticLegendSummary);
  const semanticLegend = document.createElement('div');
  semanticLegend.className = 'fg-semantic-legend';
  semanticLegend.style.cssText = `display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 2px 1px;font-size:${V('--fg-font-xs','0.72em')};opacity:.72;`;
  semanticLegendDetails.appendChild(semanticLegend);
  layoutPopover.appendChild(semanticLegendDetails);
  const updateSemanticModeLabel = () => {
    const pill = modeRow.querySelector<HTMLElement>('.fg-semantic-auto-pill');
    if (!pill) return;
    const pane = focusedPaneState();
    const model = scopedPaneGraph(pane);
    const lens = pane.semanticLensState;
    const adaptive = pane.activeMode === 'auto'
      && (model.settings?.semanticCardDensity ?? DEFAULT_SEMANTIC_CARD_DENSITY) === 'mixed' && lens;
    pill.textContent = `自动整理${adaptive ? ` · ${lens.expandedNodeIds.length} 张展开` : ''}`;
    const baseTitle = '自动整理 · 根据连线、层级和文字线索在本机排布';
    pill.title = adaptive
      ? `${baseTitle} · 自适应展开 ${lens.expandedNodeIds.length}/${model.nodes.length}`
      : baseTitle;
  };

  // Keep the dropdowns in their visual and keyboard order.
  primaryRow.appendChild(controlsDetails);
  primaryRow.appendChild(layoutDetails);
  primaryRow.appendChild(settingsDet);
  const splitDetails = document.createElement('details');
  splitDetails.className = 'fg-toolbar-panel fg-split-panel';
  const splitSummary = document.createElement('summary');
  splitSummary.className = toolbarSummaryClass;
  splitSummary.textContent = '分屏';
  const splitMenu = document.createElement('div');
  splitMenu.className = 'fg-toolbar-popover fg-split-menu';
  const addPaneControl = document.createElement('button');
  addPaneControl.type = 'button';
  addPaneControl.textContent = '添加窗格';
  const panePickControls = document.createElement('div');
  panePickControls.className = 'fg-split-pick-controls';
  const closePaneControl = document.createElement('button');
  closePaneControl.type = 'button';
  closePaneControl.textContent = '关闭最右窗格';
  const paneSwitchControls = document.createElement('div');
  paneSwitchControls.className = 'fg-split-pick-controls';
  const searchNeighborsControl = document.createElement('button');
  searchNeighborsControl.type = 'button';
  searchNeighborsControl.textContent = '同名邻居';
  searchNeighborsControl.hidden = true;
  searchNeighborsControl.setAttribute('aria-controls', 'ns-search-neighbors-panel');
  searchNeighborsControl.setAttribute('aria-expanded', 'false');
  const savePositionControl = document.createElement('button');
  savePositionControl.type = 'button';
  savePositionControl.textContent = '下次继续这里';
  const resumePositionControl = document.createElement('button');
  resumePositionControl.type = 'button';
  resumePositionControl.textContent = '继续上次并排';
  splitMenu.append(paneSwitchControls, panePickControls, searchNeighborsControl, savePositionControl, resumePositionControl, addPaneControl, closePaneControl);
  splitDetails.append(splitSummary, splitMenu);
  primaryRow.appendChild(splitDetails);
  let splitPending = false;
  let splitPickerPaneCount = -1;
  let compactPaneCount = 0;
  const panePickName = (index: number) => splitActive && extraPanes.length > 1
    ? `第 ${index + 1} 窗格`
    : index === PANE_LEFT ? '左侧' : '右侧';
  const focusPaneCanvas = (pane: PaneState) => {
    pane.canvasContainer.tabIndex = -1;
    pane.canvasContainer.focus({ preventScroll: true });
  };
  type SearchNeighborSide = {
    pane: PaneState; runtime: GraphRuntime; file: string; nodeId: string; load: symbol | undefined;
    revision?: number; generation?: number; conflict?: boolean; nodes?: GraphData['nodes']; edges?: GraphData['edges'];
  };
  let searchNeighborPair: { adapter: FileAdapter; sides: [SearchNeighborSide, SearchNeighborSide]; model?: SearchNeighborComparison } | undefined;
  let searchNeighborSelection: SearchNeighborSelection | undefined;
  const searchNeighborMotion = new Map<PaneState, () => void>();

  const searchNeighborRowVisible = (side: number, row: NodeRelation) => {
    const target = searchNeighborPair?.sides[side];
    if (!target || target.pane.textViewActive || coordinateLayoutModes.has(target.pane.activeMode)) return false;
    const geometry = renderedEdgeForPane(target.pane, row.edge);
    return geometry?.sourceId === row.sourceId && geometry.targetId === row.targetId;
  };

  function setSearchNeighborSelection(selection?: SearchNeighborSelection) {
    searchNeighborSelection = selection;
    let repaint = false;
    for (const [pane, mark] of searchNeighborMarks) {
      const side = searchNeighborPair?.sides.findIndex(item => item.pane === pane) ?? -1;
      if (selection?.rows[side]?.edge === mark.row.edge) continue;
      searchNeighborMotion.get(pane)?.();
      searchNeighborMotion.delete(pane);
      searchNeighborMarks.delete(pane);
      changedReferencePanes.add(pane);
      repaint = true;
    }
    if (selection && searchNeighborPair) for (const [side, { pane, runtime }] of searchNeighborPair.sides.entries()) {
      const row = selection.rows[side];
      if (!row || searchNeighborMarks.has(pane)) continue;
      searchNeighborMarks.set(pane, { graph: runtime.graph, row });
      changedReferencePanes.add(pane);
      repaint = true;
    }
    searchNeighborPanel.setSelection(selection, searchNeighborRowVisible);
    if (repaint) rafDraw();
  }

  const closeSearchNeighbors = (focus = false) => {
    if (searchNeighborPanel.element.hidden) return;
    searchNeighborPanel.hide();
    setSearchNeighborSelection();
    searchNeighborsControl.setAttribute('aria-expanded', 'false');
    if (focus) moreTools.anchor(splitSummary).focus({ preventScroll: true });
  };
  const searchNeighborPanel = createSearchNeighborPanel(appShell, () => closeSearchNeighbors(true),
    previewSearchNeighbor, setSearchNeighborSelection);

  function revealSearchNeighbor(pane: PaneState, row: NodeRelation) {
    const layers = panePixi(pane);
    if (!layers || pane.centerMode || pane.draggingNode || layers.viewport.pause) return;
    const { viewport } = layers;
    const canvas = layers.app.canvas.getBoundingClientRect();
    if (!canvas.width || !canvas.height) return;
    const sx = viewport.screenWidth / canvas.width, sy = viewport.screenHeight / canvas.height;
    const sprites = pane.index === PANE_LEFT ? nodeSprites : extraSprites[pane.index - 1];
    const targets: RevealRect[] = [];
    for (const id of [row.sourceId, row.targetId]) {
      const node = routeNodePosition(pane, id);
      if (!node) return;
      const card = pane.activeMode === 'auto' ? node._semanticCard : undefined;
      const radius = getNodeVisualRadius(node) + 6;
      const width = (card?.form === 'card' ? card.width / 2 : radius), height = (card?.form === 'card' ? card.height / 2 : radius);
      const title = renderedNodeTitleHitBounds(sprites?.get(id), viewport);
      const from = viewport.toScreen(Math.min(node.x - width, title?.left ?? node.x), Math.min(node.y - height, title?.top ?? node.y));
      const to = viewport.toScreen(Math.max(node.x + width, title?.right ?? node.x), Math.max(node.y + height, title?.bottom ?? node.y));
      targets.push({ left: from.x, right: to.x, top: from.y, bottom: to.y });
    }
    const inset = graphFramingInsets(canvas);
    const frame = { left: (inset.left + 8) * sx, right: viewport.screenWidth - (inset.right + 8) * sx,
      top: (inset.top + 8) * sy, bottom: viewport.screenHeight - (inset.bottom + 8) * sy };
    const panel = searchNeighborPanel.element.getBoundingClientRect();
    const obstacle = { left: (panel.left - canvas.left) * sx, right: (panel.right - canvas.left) * sx,
      top: (panel.top - canvas.top) * sy, bottom: (panel.bottom - canvas.top) * sy };
    const shift = computeRevealTranslation(targets, frame, [obstacle], 12);
    if (!shift) return;
    const position = { x: viewport.center.x - shift.x / viewport.scale.x, y: viewport.center.y - shift.y / viewport.scale.y };
    viewport.plugins.remove('animate');
    viewport.plugins.get('decelerate')?.reset();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      viewport.moveCenter(position.x, position.y);
      scheduleSpaceViewportSave(pane);
      drawViewport(pane);
      return;
    }
    viewport.animate({ position, time: 235, ease: EASING.easeInOut, removeOnInterrupt: true, callbackOnComplete: () => {
      if (searchNeighborMotion.get(pane) === cancel) searchNeighborMotion.delete(pane);
    } });
    const animation = viewport.plugins.get('animate');
    const cancel = () => { if (viewport.plugins.get('animate') === animation) viewport.plugins.remove('animate'); };
    searchNeighborMotion.set(pane, cancel);
  }

  function previewSearchNeighbor(choice: SearchNeighborChoice) {
    const pair = searchNeighborPair;
    if (!pair?.model || searchNeighborPanel.element.hidden) return;
    const previous = searchNeighborSelection;
    const selection = selectSearchNeighborRelations(pair.model, choice, previous, searchNeighborRowVisible);
    if (!selection) return;
    setSearchNeighborSelection(selection);
    draw();
    for (const [side, { pane }] of pair.sides.entries()) {
      const row = selection.rows[side];
      if (row && (choice.side === undefined || choice.side === side || previous?.rows[side]?.edge !== row.edge)
        && searchNeighborRowVisible(side, row)) revealSearchNeighbor(pane, row);
    }
  }

  syncSearchNeighborPanel = (opening = false) => {
    if (searchNeighborPair && (!splitActive || searchNeighborPair.adapter !== adapter || mountWritesPaused
      || searchNeighborPair.sides.some(({ pane, runtime, file, load }) => paneRuntime(pane) !== runtime
        || paneLoadedTab(pane) !== file || paneGraphLoads.get(pane) !== load))) searchNeighborPair = undefined;
    const hidden = !searchNeighborPair;
    if (searchNeighborsControl.hidden !== hidden) searchNeighborsControl.hidden = hidden;
    if (!searchNeighborPair) { closeSearchNeighbors(); return; }
    if (!opening && searchNeighborPanel.element.hidden) return;
    const [left, right] = searchNeighborPair.sides;
    if (!opening && searchNeighborPair.sides.every(side => side.runtime.changeRevision === side.revision
      && side.runtime.saveGeneration === side.generation && side.runtime.externalConflict === side.conflict
      && side.runtime.graph.nodes === side.nodes && side.runtime.graph.edges === side.edges)) {
      searchNeighborPanel.syncAvailability(searchNeighborRowVisible);
      return;
    }
    const comparison = collectSearchNeighborComparison({ ...left, graph: left.runtime.graph }, { ...right, graph: right.runtime.graph });
    if (!comparison) {
      searchNeighborPair = undefined;
      searchNeighborsControl.hidden = true;
      closeSearchNeighbors();
      if (opening) { moreTools.anchor(splitSummary).focus({ preventScroll: true }); showToast('有一处命中节点已不在原图', 'warning'); }
      return;
    }
    for (const side of searchNeighborPair.sides) {
      side.revision = side.runtime.changeRevision;
      side.generation = side.runtime.saveGeneration;
      side.conflict = side.runtime.externalConflict;
      side.nodes = side.runtime.graph.nodes;
      side.edges = side.runtime.graph.edges;
    }
    searchNeighborPair.model = comparison;
    searchNeighborPanel.update(comparison);
    setSearchNeighborSelection(retainSearchNeighborRelations(comparison, searchNeighborSelection));
    if (opening) {
      searchNeighborsControl.setAttribute('aria-expanded', 'true');
      searchNeighborPanel.show();
    }
  };
  searchNeighborsControl.onclick = () => {
    if (splitPending) return;
    splitDetails.open = false;
    if (!searchNeighborPanel.element.hidden) { closeSearchNeighbors(true); return; }
    closeNodeRelations();
    syncEditorShellGeometry();
    syncSearchNeighborPanel(true);
  };
  const readingRoutePanel = createReadingRoutePanel(appShell, message => showToast(message));
  const routeAnimation = new WeakMap<PaneState, () => void>();
  let routeBinding: { pane: PaneState; runtime: GraphRuntime; file: string; scope: string | null; key: string } | null = null;
  const routePanelKey = (file: string, index: number, scope = mountedStorageScope) => JSON.stringify([scope, file, index]);
  const graphCanvasAvailable = (pane: PaneState) => {
    const file = paneRuntime(pane).fileName;
    return Boolean(file && !isVaultLocationTabId(file) && !mountWritesPaused && panePixi(pane)
      && !pane.structureView && !pane.localContext && !pane.localContextProjection && !pane.textViewActive
      && (pane.index === PANE_LEFT || splitActive));
  };
  syncGraphSubsetOriginLinks = () => {
    const pane = focusedPaneState();
    const graph = graphCanvasAvailable(pane) ? paneRuntimeGraph(pane) : null;
    const origin = readGraphSubsetOrigin(graph?.settings?.subsetOrigin);
    const visit = graph ? subsetVisitAtPane(pane) : undefined;
    sidebar.setGraphOriginLinks(origin ? {
      file: subsetOriginMoves.resolve(origin),
      open: () => { void openGraphSubsetOrigin(pane, origin).catch(reportWorkbenchActionError); },
    } : undefined, visit ? {
      file: subsetOriginMoves.resolve({ file: visit.subset.file, createdAt: visit.openedAt }),
      open: () => { void returnToGraphSubset(visit).catch(reportWorkbenchActionError); },
    } : undefined, openingGraphSubsetOrigin);
  };
  const graphPrintPreview = createGraphPrintPreview(appShell);
  const captureGraphPrint = (pane: PaneState, layers: PixiLayers, ids?: ReadonlySet<string>, retake = false) => {
    const request: GraphPrintRequest = { layers, graph: paneRuntimeGraph(pane), ids, retake };
    graphPrintRequest = request;
    try { draw(); }
    finally { graphPrintRequest = null; }
    return request;
  };
  const graphPrintAction = (pane: PaneState, ids?: string[]): ContextMenuItem | undefined => {
    const layers = panePixi(pane), graph = paneRuntimeGraph(pane);
    if (!layers || !graphCanvasAvailable(pane) || graph.settings?.sourceMode === 'vault-readonly' || !graph.nodes.length) return;
    return {
      label: ids ? '从框选取图' : '从当前视野取图',
      preserveSelection: true,
      action: () => {
        if (graphPrintPreview.element.open || !graphCanvasAvailable(pane) || paneRuntimeGraph(pane) !== graph
          || panePixi(pane) !== layers || blockForTextDraft('取图预览')) return;
        const runtime = paneRuntime(pane), file = runtime.fileName, scope = mountedStorageScope;
        const { scene } = captureGraphPrint(pane, layers, ids ? new Set(ids.map(String)) : undefined);
        if (!scene?.nodes.length) { showToast('这里没有可取图的节点', 'info'); return; }
        const viewport = layers.viewport;
        const view = { centerX: viewport.center.x, centerY: viewport.center.y, scale: viewport.scale.x };
        pane.canvasContainer.tabIndex = -1;
        graphPrintPreview.open(scene, pane.canvasContainer, async composition => {
          if (!graphCanvasAvailable(pane) || mountedStorageScope !== scope || paneRuntime(pane) !== runtime
            || runtime.fileName !== file || runtime.fileOperationActive) throw new Error('原图已经切换');
          await graphPrintStore.save(scope, file, { composition, view, edgeCount: scene.edges.length },
            composition.caption || scene.nodes[0].label);
        });
      },
    };
  };
  const routePositionedNodes = (pane: PaneState): GraphData['nodes'] => coordinateLayoutModes.has(pane.activeMode)
    ? scopedPaneGraph(pane).nodes : scopedPaneSimulationManager(pane)?.getSim()?.nodes() ?? paneRuntimeGraph(pane).nodes;
  const routeNodePosition = (pane: PaneState, id: string) => {
    const layers = panePixi(pane);
    const g = paneRuntimeGraph(pane);
    const visibility = layers && canvasHitVisibility.get(layers);
    if (visibility && visibility.graph === g && visibility.hiddenNodes.has(id)) return null;
    const node = routePositionedNodes(pane).find(candidate => String(candidate.id) === id);
    return node && Number.isFinite(node.x) && Number.isFinite(node.y) ? node : null;
  };
  let nodeRelationsBinding: {
    pane: PaneState; view: GraphData; runtime: GraphRuntime; file: string; id: string; scope: string | null;
    sheet: NodeRelations | null; revision: number; nodes: GraphData['nodes']; edges: GraphData['edges']; layout: string;
    foldedKey?: string; foldedEdges?: readonly GraphEdge[]; foldedPaths?: ReadonlyMap<GraphEdge, FoldedRelationPath>;
    peerId?: string; pairedEdges?: readonly GraphEdge[];
  } | undefined;

  const foldedRelationCameraIsCurrent = (peek: NonNullable<typeof foldedRelationPreview>) =>
    panePixi(peek.pane) === peek.layers && paneLoadedTab(peek.pane) === peek.file
    && paneGraphLoads.get(peek.pane) === peek.load && mountedStorageScope === peek.scope && peek.pane.activeMode === peek.mode;

  function endFoldedRelationPreview() {
    const peek = foldedRelationPreview;
    if (!peek) return false;
    foldedRelationPreview = undefined;
    hideFoldedRelationView(peek.layers);
    changedReferencePanes.add(peek.pane);
    if (foldedRelationCameraIsCurrent(peek)) {
      const { viewport } = peek.layers;
      viewport.plugins.remove('animate');
      viewport.plugins.get('decelerate')?.reset();
      if (viewport.scale.x !== peek.origin.scale) viewport.setZoom(peek.origin.scale, false);
      viewport.moveCenter(peek.origin.centerX, peek.origin.centerY);
      scheduleSpaceViewportSave(peek.pane);
    }
    return true;
  }

  function returnToFoldedRelation() {
    if (!endFoldedRelationPreview()) return false;
    draw();
    nodeRelationsPanel.focus();
    return true;
  }

  const closeNodeRelations = (restoreFocus = false) => {
    const binding = nodeRelationsBinding;
    const endedPreview = endFoldedRelationPreview();
    nodeRelationsBinding = undefined;
    selectedFoldedRelation = undefined;
    nodeRelationsPanel.hide();
    if (restoreFocus && binding?.pane === focusedPaneState()) focusPaneCanvas(binding.pane);
    if (restoreFocus && binding?.foldedKey) draw();
    else if (endedPreview) rafDraw();
  };
  const nodeRelationsPanel = createNodeRelationsPanel(appShell, row => locateNodeRelation(row), () => closeNodeRelations(true), row => {
    const pane = nodeRelationsBinding?.pane;
    if (!pane || scopedPaneGraph(pane).edges[pane.selEdge ?? -1] !== row.edge || !relationAvailable(pane, row)) return;
    const binding = bindEvidenceEdge(pane, row.edge);
    if (binding) showEdgeEvidence(binding);
  }, returnToFoldedRelation, row => {
    const pane = nodeRelationsBinding?.pane;
    if (pane && scopedPaneGraph(pane).edges[pane.selEdge ?? -1] === row.edge) {
      beginEdgeCaptionEditForPane(pane, pane.selEdge!, undefined, row.edge);
    }
  });
  const relationAvailable = (pane: PaneState, row: NodeRelation): boolean => {
    const layers = panePixi(pane);
    const visibility = layers && canvasHitVisibility.get(layers);
    return Boolean(!row.edge._dyingAt && visibility?.graph === scopedPaneGraph(pane) && visibility.edgeGeometry.has(row.edge));
  };
  const renderedRelationsBetween = (layers: PixiLayers, view: GraphData, sourceId: string, targetId: string) => {
    const visibility = canvasHitVisibility.get(layers);
    if (visibility?.graph !== view) return [];
    const edges: GraphEdge[] = [];
    for (const [edge, geometry] of visibility.edgeGeometry) {
      if (sameRelationPair(geometry, { sourceId, targetId })) edges.push(edge);
    }
    return edges;
  };
  function locateNodeRelation(row: NodeRelation) {
    const binding = nodeRelationsBinding;
    if (!binding || binding.pane !== focusedPaneState() || binding.file !== paneLoadedTab(binding.pane)
      || binding.view !== scopedPaneGraph(binding.pane) || binding.scope !== mountedStorageScope) return;
    const { pane, view } = binding;
    if (row.folded) {
      const path = binding.foldedPaths?.get(row.edge);
      if (path) revealFoldedRelation(binding, path);
      return;
    }
    const index = view.edges.indexOf(row.edge);
    const layers = panePixi(pane), geometry = renderedEdgeForPane(pane, row.edge);
    if (!layers || !geometry || index < 0 || edgeEndpoint(row.edge.source) !== row.sourceId || edgeEndpoint(row.edge.target) !== row.targetId
      || !relationAvailable(pane, row)) {
      syncNodeRelationsPanel();
      return;
    }
    const source = routeNodePosition(pane, geometry.sourceId);
    const target = routeNodePosition(pane, geometry.targetId);
    const route = (geometry.clearance?.points ?? sampleSemanticEdgeRoute(geometry.route, 10)).map(point => ({
      ...point, radius: 1, _semanticCard: { form: 'node' },
    }));
    const nodes = [...route, ...(source ? [source] : []), ...(target && target !== source ? [target] : [])];
    inlineEdgeCaption.finish(true);
    clearEd();
    pane.selNode = pane.selGroup = null;
    pane.selEdge = index;
    syncFocusedCommands();
    draw();

    const { viewport } = layers;
    const canvas = layers.app.canvas.getBoundingClientRect(), panel = nodeRelationsPanel.element.getBoundingClientRect();
    const compact = canvas.width <= DRAFT_COMPACT_WIDTH;
    const dock = document.querySelector<HTMLElement>('.fg-mobile-toolbar');
    const dockRect = dock && getComputedStyle(dock).visibility !== 'hidden' && getComputedStyle(dock).display !== 'none'
      ? dock.getBoundingClientRect() : null;
    const sidebarBounds = sidebar.sidebar.getBoundingClientRect();
    const safeLeft = sidebarBounds.right > canvas.left && sidebarBounds.left < canvas.right
      ? sidebarBounds.right + 22 : canvas.left + 25;
    const safeRight = (compact ? canvas.right : panel.left) - 18;
    const safeTop = Math.max(canvas.top + graphTopClearance(canvas), compact ? panel.bottom : canvas.top) + 16;
    const safeBottom = Math.min(canvas.bottom, dockRect?.top ?? canvas.bottom) - 26;
    const scale = viewport.scale.x;
    const sx = canvas.width / (viewport.screenWidth || canvas.width), sy = canvas.height / (viewport.screenHeight || canvas.height);
    const inView = nodes.every(node => {
      const screen = viewport.toScreen(node.x, node.y);
      const x = canvas.left + screen.x * sx, y = canvas.top + screen.y * sy;
      const w = (node._semanticCard?.width ? node._semanticCard.width / 2 : node.radius || 9) * scale * sx;
      const h = (node._semanticCard?.height ? node._semanticCard.height / 2 : node.radius || 9) * scale * sy;
      return x - w >= safeLeft && x + w <= safeRight && y - h >= safeTop && y + h <= safeBottom;
    });
    viewport.plugins.remove('animate');
    if (inView) return;
    const time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260;
    fitPaneNodes(pane, nodes, time, nodeRelationsPanel.element);
    if (!time) draw();
  }

  function prepareFoldedPaths(pane: PaneState, view: GraphData, foldedEdges: readonly GraphEdge[]) {
    const paths = new Map<GraphEdge, FoldedRelationPath>();
    const trace = createFoldedRelationPlanner(view);
    const hidden = pane.structureView ? new Set<string>() : getStructureProjection(view).hiddenNodeIds;
    const nodes = new Map(view.nodes.map(node => [node.id, node]));
    for (const edge of foldedEdges) {
      const path = trace(edge);
      if (path && [...path.nodeIds].every(id => {
        const point = nodes.get(id);
        return !hidden.has(id) && !point?._dying && Number.isFinite(point?.x) && Number.isFinite(point?.y);
      })) paths.set(edge, path);
    }
    return paths;
  }

  function revealFoldedRelation(binding: NonNullable<typeof nodeRelationsBinding>, path: FoldedRelationPath) {
    const { pane, view, runtime, file, scope, foldedKey } = binding;
    const layers = panePixi(pane);
    if (!foldedKey || !layers || !view.edges.includes(path.relation) || path.relation._dyingAt
      || binding.revision !== runtime.changeRevision || (pane.sDisplayMode === 'show' && pane.search)) return;
    const { viewport } = layers, load = paneGraphLoads.get(pane);
    const origin = foldedRelationPreview?.origin ?? readOverviewView(layers);
    foldedRelationPreview = { pane, graph: view, layers, file, load, scope, mode: pane.activeMode,
      revision: runtime.changeRevision, origin, foldKey: foldedKey, path };
    viewport.plugins.remove('animate');
    viewport.plugins.get('decelerate')?.reset();
    draw();

    const focus = view.nodes.find(node => node.id === path.focusId);
    if (!focus) return;
    const panel = nodeRelationsPanel.element;
    const canvas = layers.app.canvas.getBoundingClientRect(), box = panel.getBoundingClientRect();
    const compact = canvas.width <= DRAFT_COMPACT_WIDTH;
    const anchors = [edgeEndpoint(path.relation.source), edgeEndpoint(path.relation.target)].map(id =>
      path.revealedIds.has(id) ? view.nodes.find(node => node.id === id) : routeNodePosition(pane, id)).filter(Boolean);
    const [a, b] = anchors;
    const scale = viewport.scale.x;
    const available = (compact ? canvas.width : box.left - canvas.left) - 110;
    const showBoth = a && b && Math.abs(a.x - b.x) * scale <= available
      && Math.abs(a.y - b.y) * scale <= canvas.height - (compact ? box.bottom - canvas.top : graphTopClearance(canvas)) - 145;
    const time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220;
    revealPaneNodes(pane, showBoth ? anchors : [focus], time, panel, compact);
    if (!time) draw();
  }

  syncNodeRelationsPanel = () => {
    const binding = nodeRelationsBinding;
    if (!binding) return;
    const { pane, view, runtime, id, file, scope } = binding;
    const layers = panePixi(pane);
    if (focusedPaneState() !== pane || !layers || scopedPaneGraph(pane) !== view || paneLoadedTab(pane) !== file
      || mountedStorageScope !== scope || pane.textViewActive || !layers.app.canvas.clientWidth) {
      closeNodeRelations();
      return;
    }
    const folded = binding.foldedKey ? canvasHitVisibility.get(layers)?.foldedLinks.get(binding.foldedKey) : undefined;
    const peek = foldedRelationPreview;
    if (peek && (!foldedRelationCameraIsCurrent(peek) || peek.revision !== runtime.changeRevision
      || !view.edges.includes(peek.path.relation) || (pane.sDisplayMode === 'show' && pane.search))) {
      closeNodeRelations();
      rafDraw();
      return;
    }
    if (binding.foldedKey && !folded && !peek) { closeNodeRelations(); return; }
    const foldedEdges = folded?.originals ?? (peek ? binding.foldedEdges : undefined);
    const changedFold = foldedEdges && (foldedEdges.length !== binding.foldedEdges?.length
      || foldedEdges.some((edge, i) => edge !== binding.foldedEdges?.[i]));
    const pairedEdges = binding.peerId ? renderedRelationsBetween(layers, view, id, binding.peerId) : undefined;
    const changedPair = pairedEdges && (pairedEdges.length !== binding.pairedEdges?.length
      || pairedEdges.some((edge, i) => edge !== binding.pairedEdges?.[i]));
    if (binding.revision !== runtime.changeRevision || binding.nodes !== view.nodes || binding.edges !== view.edges || changedFold || changedPair) {
      binding.revision = runtime.changeRevision;
      binding.nodes = view.nodes;
      binding.edges = view.edges;
      binding.foldedEdges = foldedEdges;
      binding.pairedEdges = pairedEdges;
      binding.sheet = collectNodeRelations(view, id, { edges: foldedEdges ?? pairedEdges, folded: Boolean(foldedEdges), peerId: binding.peerId });
      binding.foldedPaths = foldedEdges && prepareFoldedPaths(pane, view, foldedEdges);
    }
    if (!binding.sheet) { closeNodeRelations(); return; }
    const bounds = layers.app.canvas.getBoundingClientRect(), host = appShell.getBoundingClientRect();
    const layout = `${bounds.left}:${bounds.top}:${bounds.width}:${bounds.height}:${host.right}`;
    if (binding.layout !== layout) {
      binding.layout = layout;
      const panel = nodeRelationsPanel.element;
      panel.toggleAttribute('data-compact', bounds.width <= DRAFT_COMPACT_WIDTH);
      panel.style.setProperty('--ns-relations-top', `${bounds.top - host.top + graphTopClearance(bounds) + 12}px`);
      panel.style.setProperty('--ns-relations-right', `${Math.max(0, host.right - bounds.right)}px`);
      panel.style.setProperty('--ns-relations-width', `${bounds.width}px`);
    }
    nodeRelationsPanel.sync(binding.sheet, row => row.folded
      ? Boolean(binding.foldedPaths?.has(row.edge) && !(pane.sDisplayMode === 'show' && pane.search)) : relationAvailable(pane, row),
    peek?.path.relation ?? (pane.selEdge === null ? undefined : view.edges[pane.selEdge]), Boolean(peek),
    binding.peerId ? row => canMutateCanvasPane(pane) && !pane.linkMode && paneRuntimeGraph(pane).edges.includes(row.edge) : undefined);
  };
  const openNodeRelations = (pane: PaneState, view: GraphData, id: string,
    { folded, peerId, touch }: { folded?: FoldedLink; peerId?: string; touch?: boolean } = {}) => {
    const layers = panePixi(pane);
    if (scopedPaneGraph(pane) !== view || !layers || pane.textViewActive || blockForTextDraft('查看关系')) return false;
    const pairedEdges = peerId ? renderedRelationsBetween(layers, view, id, peerId) : undefined;
    const sheet = collectNodeRelations(view, id, { edges: folded?.originals ?? pairedEdges, folded: Boolean(folded), peerId });
    if (!sheet?.rows.length) return false;
    closeSearchNeighbors();
    if (focusedPaneState() !== pane) switchFocusedPane(pane.index);
    closeGraphPath(true);
    endFoldedRelationPreview();
    closeDraftComparison();
    inlineEdgeCaption.finish(true);
    saveCurrent();
    const selectedEdge = pairedEdges?.includes(view.edges[pane.selEdge ?? -1]) ? pane.selEdge : null;
    clearEd();
    selectedNotePreview.hide();
    pane.selNode = folded || peerId ? null : id;
    pane.selEdge = selectedEdge;
    pane.selGroup = null;
    const runtime = paneRuntime(pane);
    nodeRelationsBinding = {
      pane, view, runtime, file: paneLoadedTab(pane), id, scope: mountedStorageScope, sheet,
      revision: runtime.changeRevision, nodes: view.nodes, edges: view.edges, layout: '', foldedKey: folded?.key, foldedEdges: folded?.originals,
      peerId, pairedEdges,
      foldedPaths: folded && prepareFoldedPaths(pane, view, folded.originals),
    };
    selectedFoldedRelation = folded ? { pane, graph: view, key: folded.key } : undefined;
    nodeRelationsPanel.show(touch);
    syncFocusedCommands();
    draw();
    nodeRelationsPanel.focus();
    return true;
  };
  function canvasRelationAt(pane: PaneState, x: number, y: number, touch: boolean) {
    const layers = panePixi(pane), view = scopedPaneGraph(pane);
    const visibility = layers && canvasHitVisibility.get(layers);
    if (!layers || visibility?.graph !== view) return;
    const candidate = (value: GraphEdge, geometry: RenderedEdgeGeometry, folded = false): RenderedRelation<GraphEdge> => ({
      value, folded, sourceId: geometry.sourceId, targetId: geometry.targetId,
      caption: visibleEdgeCaptionBounds(layers, geometry), points: () => renderedRoutePoints(geometry),
    });
    function* candidates() {
      for (const [edge, geometry] of visibility!.edgeGeometry) yield candidate(edge, geometry);
      for (const link of visibility!.foldedLinks.values()) yield candidate(link.edge, link.geometry, true);
    }
    const hit = hitRenderedRelation(x, y, candidates(), {
      touch, scale: layers.viewport.scale.x, lineExpand: pane.lineExpand, preferred: view.edges[pane.selEdge ?? -1],
    });
    if (!hit) return;
    const { value } = hit.item;
    const folded = hit.item.folded ? [...visibility.foldedLinks.values()].find(link => link.edge === value) : undefined;
    return { ...hit, view, folded, index: folded ? -1 : view.edges.indexOf(value) };
  }

  function openPairedRelations(pane: PaneState, view: GraphData, relation: { sourceId: string; targetId: string }, touch = false) {
    const [id, peerId] = [relation.sourceId, relation.targetId].sort();
    return openNodeRelations(pane, view, id, { peerId, touch });
  }

  function openCanvasRelationChoices(pane: PaneState, relation: ReturnType<typeof canvasRelationAt>, touch: boolean) {
    if (!relation) return false;
    if (relation.folded) {
      const { folded, view, item } = relation;
      return openNodeRelations(pane, view, folded.sourceFolded ? item.sourceId : item.targetId, { folded, touch });
    }
    return relation.kind === 'pair' && openPairedRelations(pane, relation.view, relation.item, touch);
  }

  const PATH_COMPACT_WIDTH = 680;
  const graphPathPanel = createGraphPathPanel(appShell, {
    pick: which => {
      const session = graphPathSession;
      if (!session) return;
      session.picking = session.picking === which && session.to ? null : which;
      updateGraphPath(session);
    },
    swap: () => {
      const session = graphPathSession;
      if (!session?.to || session.picking) return;
      [session.from, session.to] = [session.to, session.from];
      updateGraphPath(session);
    },
    route: route => {
      const session = graphPathSession;
      if (!session?.paths[route] || session.route === route) return;
      session.route = route;
      updatePathDisplay(session);
      syncPathContents(session);
      draw();
    },
    compare: () => {
      const session = graphPathSession;
      if (!session?.comparison) return;
      session.comparing = !session.comparing;
      updatePathDisplay(session);
      syncPathContents(session);
      draw();
    },
    step: id => {
      const session = graphPathSession;
      const node = session && routeNodePosition(session.pane, id);
      if (!session?.paths[session.route]?.nodes.some(item => item.id === id) || !node) return;
      session.active = id;
      syncPathContents(session);
      moveGraphPathCamera(session, [node], false);
    },
    fit: () => {
      const session = graphPathSession;
      if (!session?.paths[session.route]) return;
      if (graphPathPanel.element.hasAttribute('data-compact')) graphPathPanel.collapseSteps();
      const nodes = Array.from(session.nodes, id => routeNodePosition(session.pane, id)).filter(Boolean);
      const routes = [...session.edges].flatMap(edge => (renderedEdgeHitRoute(session.pane, edge) ?? [])
        .map(point => ({ ...point, radius: 1, _semanticCard: { form: 'node' } })));
      moveGraphPathCamera(session, [...nodes, ...routes], true);
    },
    close: () => closeGraphPath(true, true),
  });

  function graphPathVisibility(pane: PaneState, graph: GraphData) {
    const layers = panePixi(pane);
    if (!layers || !graphCanvasAvailable(pane) || pane.linkMode || pane.centerMode
      || scopedPaneGraph(pane) !== graph || graph.settings?.sourceMode === 'vault-readonly') return;
    const visible = canvasHitVisibility.get(layers);
    return visible?.graph === graph ? visible : undefined;
  }

  function graphPathColors(themeName: string): Record<GraphPathBand, string> {
    const theme = getTheme(themeName), dark = isThemeDark(theme);
    return {
      first: theme.headingColors?.[0] ?? (dark ? '#e6a281' : '#a05b40'),
      second: theme.headingColors?.[4] ?? (dark ? '#83c7b8' : '#447868'),
      shared: theme.labelColor,
    };
  }

  function syncPathContents(session: GraphPathSession) {
    const byId = new Map(session.graph.nodes.map(node => [node.id, node]));
    const name = (node: GraphData['nodes'][number]) =>
      resolveNodeDisplayLabel(node, byId).replace(/\s+/g, ' ').trim() || '未命名节点';
    const from = byId.get(session.from), to = session.to && byId.get(session.to);
    const comparison = session.comparison;
    const junctions = comparison?.split && comparison.join
      ? `「${name(comparison.split)}」分开，在「${name(comparison.join)}」会合` : '';
    graphPathPanel.sync({ from: from ? name(from) : '', to: to ? name(to) : '',
      picking: session.picking, status: session.status, path: session.paths[session.route] ?? null,
      active: session.active, route: session.route, alternative: Boolean(comparison), comparing: session.comparing,
      junctions, shared: Boolean(comparison && [...comparison.bands.values()].includes('shared')), name });
  }

  function updatePathDisplay(session: GraphPathSession) {
    const path = session.paths[session.route];
    if (!path) return;
    const visible = session.comparing ? session.paths : [path];
    session.nodes = new Set(visible.flatMap(item => item.nodes.map(node => node.id)));
    session.edges = new Set(visible.flatMap(item => item.edges));
    if (!path.nodes.some(node => node.id === session.active)) {
      const split = path.nodes.findIndex(node => node.id === session.comparison?.split?.id);
      session.active = path.nodes[split + 1]?.id ?? path.nodes[0].id;
    }
    session.status = `${path.edges.length} 段关系`;
  }

  function updateGraphPath(session: GraphPathSession, redraw = true) {
    const visible = graphPathVisibility(session.pane, session.graph);
    if (!visible) { closeGraphPath(true, redraw); return; }
    const { graph, from, to, picking } = session;
    session.paths = [];
    session.route = 0;
    session.comparing = false;
    session.comparison = null;
    session.active = null;
    session.nodes = new Set(to ? [from, to] : [from]);
    session.edges = new Set();
    if (picking || !to) {
      session.status = picking === 'from' ? '在图上选择起点' : '在图上选择终点';
    } else {
      const find = createGraphPathFinder(graph, { hiddenNodes: visible.hiddenNodes, edges: visible.edgeGeometry });
      const path = find.shortest(from, to);
      if (path) {
        const alternative = find.alternative(path);
        session.paths = alternative ? [path, alternative] : [path];
        if (alternative) session.comparison = compareGraphPaths(path, alternative);
        session.active = from;
        updatePathDisplay(session);
      } else if (createGraphPathFinder(graph).shortest(from, to)) {
        session.status = '路径经过收起或隐藏的节点';
      } else {
        session.status = find.shortest(to, from) ? '这个方向走不通，可交换起点和终点' : '两点之间没有可走的路径';
      }
    }
    syncPathContents(session);
    if (redraw) draw();
  }

  function graphPathCameraIsCurrent(session: GraphPathSession) {
    const { pane } = session;
    return panePixi(pane) === session.layers && paneLoadedTab(pane) === session.file
      && paneGraphLoads.get(pane) === session.load && mountedStorageScope === session.scope;
  }

  function moveGraphPathCamera(session: GraphPathSession, nodes: GraphData['nodes'], fit: boolean) {
    if (!graphPathCameraIsCurrent(session) || !nodes.length) return;
    const { viewport } = session.layers;
    viewport.plugins.remove('animate');
    viewport.plugins.get('decelerate')?.reset();
    const time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240;
    const panel = graphPathPanel.element, above = panel.hasAttribute('data-compact');
    if (fit) fitPaneNodes(session.pane, nodes, time, panel, above);
    else revealPaneNodes(session.pane, nodes, time, panel, above);
    session.animation = viewport.plugins.get('animate');
    draw();
  }

  closeGraphPath = (restore = false, redraw = false) => {
    const session = graphPathSession;
    if (!session) return;
    graphPathSession = null;
    graphPathPanel.hide();
    const { viewport } = session.layers;
    if (session.animation && viewport.plugins.get('animate') === session.animation) viewport.plugins.remove('animate');
    if (restore && graphPathCameraIsCurrent(session)) {
      viewport.plugins.get('decelerate')?.reset();
      viewport.setZoom(session.origin.scale, false);
      viewport.moveCenter(session.origin.centerX, session.origin.centerY);
      scheduleSpaceViewportSave(session.pane);
      if (scopedPaneGraph(session.pane) === session.graph && paneRuntime(session.pane).changeRevision === session.revision) {
        session.pane.selNode = session.selection.selNode;
        session.pane.selEdge = session.selection.selEdge;
        session.pane.selGroup = session.selection.selGroup;
        if (focusedPaneState() === session.pane) syncFocusedCommands();
      }
      if (redraw && focusedPaneState() === session.pane) focusPaneCanvas(session.pane);
    }
    if (redraw) draw();
  };

  syncGraphPathPanel = () => {
    const session = graphPathSession;
    if (!session) return;
    const { pane, graph, layers } = session;
    const visible = graphPathVisibility(pane, graph);
    if (focusedPaneState() !== pane || !graphPathCameraIsCurrent(session) || !visible || pane.activeMode !== session.mode
      || paneRuntime(pane).changeRevision !== session.revision
      || [...session.nodes].some(id => visible.hiddenNodes.has(id))
      || session.paths.some(path => path.nodes.some(node => visible.hiddenNodes.has(node.id))
        || path.edges.some(edge => !visible.edgeGeometry.has(edge)))) {
      closeGraphPath(pane.activeMode === session.mode);
      rafDraw();
      return;
    }
    const box = layers.app.canvas.getBoundingClientRect(), host = appShell.getBoundingClientRect();
    const top = box.top - host.top + graphTopClearance(box) + 12;
    const layout = `${top}:${box.right}:${box.width}:${host.right}:${pane.graphTheme}`;
    if (session.layout === layout) return;
    session.layout = layout;
    const panel = graphPathPanel.element;
    panel.toggleAttribute('data-compact', box.width <= PATH_COMPACT_WIDTH);
    panel.style.setProperty('--ns-path-top', `${top}px`);
    panel.style.setProperty('--ns-path-right', `${Math.max(0, host.right - box.right)}px`);
    panel.style.setProperty('--ns-path-width', `${box.width}px`);
    for (const [band, color] of Object.entries(graphPathColors(pane.graphTheme))) {
      panel.style.setProperty(`--ns-path-${band}`, color);
    }
  };

  function graphPathCommand(pane: PaneState, graph: GraphData, from: string, to?: string): ContextMenuItem | undefined {
    const visible = graphPathVisibility(pane, graph);
    if (!visible || ![from, ...(to ? [to] : [])].every(id => !visible.hiddenNodes.has(id)
      && pathNodeAvailable(graph.nodes.find(node => node.id === id)))) return;
    return {
      label: to ? '查找路径' : '以此为起点',
      icon: 'context',
      preserveSelection: true,
      action: () => {
        const layers = panePixi(pane);
        if (!layers || focusedPaneState() !== pane || !graphPathVisibility(pane, graph) || blockForTextDraft('查找路径')) return;
        closeGraphPath(true);
        closeTidyPreview();
        closeNodeRelations();
        closeDraftComparison();
        overview.hide();
        inlineEdgeCaption.finish(true);
        selectedNotePreview.hide();
        saveCurrent();
        const selection = { selNode: pane.selNode, selEdge: pane.selEdge, selGroup: pane.selGroup };
        clearEd();
        sharedState.clearSelection?.();
        layers.viewport.plugins.remove('animate');
        layers.viewport.plugins.get('decelerate')?.reset();
        const session: GraphPathSession = {
          pane, graph, layers, file: paneLoadedTab(pane), mode: pane.activeMode, scope: mountedStorageScope,
          load: paneGraphLoads.get(pane), revision: paneRuntime(pane).changeRevision, origin: readOverviewView(layers), selection,
          from, to: to ?? null, picking: to ? null : 'to', paths: [], route: 0, comparing: false, comparison: null,
          status: '', active: null,
          nodes: new Set(), edges: new Set(), layout: '',
        };
        graphPathSession = session;
        updateGraphPath(session, false);
        if (graphPathSession !== session) return;
        graphPathPanel.show(Boolean(session.picking));
        draw();
      },
    };
  }

  function pickGraphPathEndpoint(pane: PaneState, id: string) {
    const session = graphPathSession;
    if (!session?.picking || session.pane !== pane) return false;
    const visible = graphPathVisibility(pane, session.graph);
    if (!visible || visible.hiddenNodes.has(id)
      || !pathNodeAvailable(session.graph.nodes.find(node => node.id === id))) return false;
    if (id === (session.picking === 'from' ? session.to : session.from)) {
      session.status = '请选择另一个节点';
      syncPathContents(session);
      return true;
    }
    session[session.picking] = id;
    session.picking = session.to ? null : 'to';
    updateGraphPath(session);
    return true;
  }

  const frameRouteStop = (pane: PaneState, stop: ReadingRouteStop, immediate = false): boolean => {
    const viewport = panePixi(pane)?.viewport;
    const node = routeNodePosition(pane, stop.nodeId);
    if (!viewport || !node || blockForTextDraft('前往停靠点')) return false;
    const { x, y, scale } = routeCamera(node, stop.view, viewport.scale.x);
    routeAnimation.get(pane)?.();
    viewport.plugins.remove('animate');
    if (immediate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      viewport.setZoom(scale, false);
      viewport.moveCenter(x, y);
    } else {
      viewport.animate({ position: { x, y }, scale, time: 285, ease: EASING.easeInOut, removeOnInterrupt: true });
      const animation = viewport.plugins.get('animate');
      routeAnimation.set(pane, () => {
        if (viewport.plugins.get('animate') === animation) viewport.plugins.remove('animate');
      });
    }
    pane.selNode = node.id;
    pane.selEdge = null;
    pane.selGroup = null;
    syncFocusedCommands();
    draw();
    return true;
  };
  const syncRoutePanelBounds = (pane: PaneState) => {
    const bounds = pane.canvasContainer.getBoundingClientRect();
    readingRoutePanel.element.style.setProperty('--ns-route-pane-left', `${bounds.left - appShell.getBoundingClientRect().left}px`);
    readingRoutePanel.element.style.setProperty('--ns-route-pane-width', `${bounds.width}px`);
  };
  syncReadingRoutePanel = (refresh = false) => {
    const pane = focusedPaneState();
    if (!graphCanvasAvailable(pane)) {
      if (routeBinding) {
        routeAnimation.get(routeBinding.pane)?.();
        routeBinding = null;
        readingRoutePanel.bind(null);
      }
      return;
    }
    const runtime = paneRuntime(pane), file = runtime.fileName, scope = mountedStorageScope;
    if (routeBinding?.pane === pane && routeBinding.runtime === runtime && routeBinding.file === file && routeBinding.scope === scope) {
      if (refresh) readingRoutePanel.refresh();
      return;
    }
    if (routeBinding) routeAnimation.get(routeBinding.pane)?.();
    const key = routePanelKey(file, pane.index, scope);
    routeBinding = { pane, runtime, file, scope, key };
    syncRoutePanelBounds(pane);
    readingRoutePanel.bind({
      key,
      node: id => {
        const node = runtime.graph.nodes.find(candidate => String(candidate.id) === id);
        return node ? { label: String(node.label ?? '').trim() || '未命名节点', visible: Boolean(routeNodePosition(pane, id)) } : null;
      },
      focusStop: (stop, immediate) => frameRouteStop(pane, stop, immediate),
      captureView: id => {
        const viewport = panePixi(pane)?.viewport;
        const node = routeNodePosition(pane, id);
        if (!viewport || !node) return undefined;
        const screen = viewport.toScreen(node.x, node.y);
        if (screen.x < 12 || screen.y < 12 || screen.x > viewport.screenWidth - 12 || screen.y > viewport.screenHeight - 12) return undefined;
        return { offsetX: viewport.center.x - node.x, offsetY: viewport.center.y - node.y, scale: viewport.scale.x };
      },
      save: route => runtime === paneRuntime(pane) && file === runtime.fileName && scope === mountedStorageScope
        && !mountWritesPaused && readingRouteMemory.save(file, route),
      remove: async route => {
        if (!await confirmAction(`删除阅读路线「${route.title}」？`, { confirm: '删除路线' })) return false;
        if (scope !== mountedStorageScope || file !== runtime.fileName || mountWritesPaused) return false;
        if (readingRouteMemory.remove(file, route.id)) return true;
        showToast('无法删除阅读路线', 'warning');
        return false;
      },
      focusCanvas: () => {
        routeAnimation.get(pane)?.();
        focusPaneCanvas(pane);
      },
      changed: draw,
    });
  };
  readingStopForPane = (pane, g) => routeBinding?.pane.index === pane.index && routeBinding.runtime.graph === g
    ? readingRoutePanel.stopId(routeBinding.key) : undefined;
  moveReadingRouteSessions = (from, to) => {
    for (const pane of allPaneOwners()) {
      readingRoutePanel.moveSession(routePanelKey(from, pane.index), to === null ? null : routePanelKey(to, pane.index));
    }
  };
  const routeMenuCommands = (pane: PaneState, type: 'blank' | 'node', id: string | null): ContextMenuItem[] => {
    if (!graphCanvasAvailable(pane)) return [];
    const runtime = paneRuntime(pane);
    const file = runtime.fileName, scope = mountedStorageScope;
    const invoke = (action: () => void) => () => {
      if (!graphCanvasAvailable(pane) || runtime !== paneRuntime(pane) || file !== runtime.fileName || scope !== mountedStorageScope) return;
      switchFocusedPane(pane.index);
      syncReadingRoutePanel();
      action();
    };
    const editing = routeBinding?.pane === pane && readingRoutePanel.hasDraft();
    if (type === 'node' && id) {
      return [editing
        ? { label: '加入阅读路线', action: invoke(() => { readingRoutePanel.add(id); }) }
        : { label: '从这里开始路线', action: invoke(() => readingRoutePanel.begin(id)) }];
    }
    if (editing) return [{ label: '继续编辑路线', action: invoke(readingRoutePanel.resumeDraft) }];
    const routes = readingRouteMemory.list(file);
    if (routes.length === 0) return [];
    return [{
      label: '阅读路线',
      children: routes.map(route => ({ label: route.title, action: invoke(() => readingRoutePanel.open(route)) })),
    }];
  };
  const pickReadingRouteNode = (pane: PaneState, id: string) => !pane.linkMode
    && routeBinding?.pane === pane && readingRoutePanel.isPicking() && readingRoutePanel.add(id);

  type DraftContext = {
    pane: PaneState;
    runtime: GraphRuntime;
    file: string;
    scope: string | null;
    drafts?: GraphDraft[];
    pending?: boolean;
  };
  let draftContext: DraftContext | null = null;
  type DraftComparisonSession = {
    context: DraftContext;
    draft: GraphDraft;
    layer: Graphics;
    labels: Container<Text>;
    side: DraftSide;
    focusKey?: string;
    current?: DraftScene;
    entries: DraftReviewEntry[];
    restoreCanvas?: () => void;
    stopCamera?: () => void;
  };
  let draftComparison: DraftComparisonSession | null = null;
  const closeDraftComparison = (focusCanvas = false) => {
    if (!draftComparison) return;
    const { layer, labels, context, restoreCanvas, stopCamera } = draftComparison;
    draftComparison = null;
    restoreCanvas?.();
    stopCamera?.();
    if (!layer.destroyed) layer.destroy();
    if (!labels.destroyed) labels.destroy({ children: true });
    graphDraftPanel.hide();
    if (focusCanvas) {
      focusPaneCanvas(context.pane);
      draw();
    }
  };
  const isDraftContextCurrent = (context: DraftContext) => draftContext === context
    && context.scope === mountedStorageScope && context.file === context.runtime.fileName
    && context.runtime === paneRuntime(context.pane) && !context.runtime.fileOperationActive
    && graphCanvasAvailable(context.pane);
  const removeGraphDraft = async () => {
    if (!draftComparison) return;
    const { context, draft } = draftComparison;
    if (!isDraftContextCurrent(context) || context.pending) return;
    context.pending = true;
    try {
      if (!await confirmAction(`删除底稿「${draft.title}」？`, { confirm: '删除底稿' })) return;
      if (!isDraftContextCurrent(context)) return;
      context.drafts = await graphDraftStore.remove(context.scope, context.file, draft.id);
      if (draftComparison?.draft === draft) closeDraftComparison(true);
    } catch {
      showToast('无法删除底稿', 'warning');
    } finally {
      context.pending = false;
    }
  };
  const graphDraftPanel = createGraphDraftPanel(appShell, {
    close: () => closeDraftComparison(true),
    remove: () => { void removeGraphDraft(); },
    locate: key => locateDraftChange(key),
    clear: () => clearDraftFocus(),
    changeSide: side => changeDraftSide(side),
  });
  const setDraftSide = (session: DraftComparisonSession, side: DraftSide) => {
    if (session.side === side) return;
    session.side = side;
    if (side === 'overlay') {
      session.restoreCanvas?.();
      session.restoreCanvas = undefined;
      return;
    }
    if (session.restoreCanvas) return;
    const { pane } = session.context;
    const layers = panePixi(pane);
    if (!layers) return;
    const maskedLayers = [layers.semanticLayer, layers.groupLayer, layers.structureLayer, layers.edgeLayer,
      layers.blobLayer, layers.nodeLayer, layers.labelLayer, layers.cardLayer];
    const renderable = maskedLayers.map(layer => layer.renderable);
    for (const layer of maskedLayers) layer.renderable = false;
    const tools = [primaryRow, mobileToolbar.element];
    const wasInert = tools.map(tool => tool.inert);
    for (const tool of tools) tool.inert = true;
    appShell.classList.add('is-draft-side-preview');
    closeHoveredMedia();
    const shield = document.createElement('div');
    shield.className = 'ns-draft-canvas-shield';
    shield.setAttribute('aria-hidden', 'true');
    shield.onpointerdown = event => { event.preventDefault(); event.stopPropagation(); };
    shield.oncontextmenu = event => { event.preventDefault(); event.stopPropagation(); };
    pane.canvasContainer.append(shield);
    session.restoreCanvas = () => {
      maskedLayers.forEach((layer, index) => { if (!layer.destroyed) layer.renderable = renderable[index]; });
      tools.forEach((tool, index) => { tool.inert = wasInert[index]; });
      appShell.classList.remove('is-draft-side-preview');
      shield.remove();
    };
  };
  const clearDraftFocus = () => {
    if (!draftComparison?.focusKey) return;
    draftComparison.focusKey = undefined;
    draftComparison.stopCamera?.();
    setDraftSide(draftComparison, 'overlay');
    draw();
    graphDraftPanel.focus();
  };
  const changeDraftSide = (side: DraftSide) => {
    if (!draftComparison?.focusKey || (side !== 'overlay' && !graphDraftPanel.element.hasAttribute('data-compact'))) return;
    if (blockForTextDraft('切换底稿对照')) return;
    setDraftSide(draftComparison, side);
    draw();
  };
  const locateDraftChange = (key: string) => {
    const session = draftComparison;
    const entry = session?.entries.find(row => row.key === key);
    if (!session?.current || !entry || !isDraftContextCurrent(session.context) || blockForTextDraft('定位变化')) return;
    const pane = session.context.pane;
    const viewport = panePixi(pane)?.viewport;
    if (!viewport) return;
    const ids = new Set(draftReviewNodeIds(entry));
    const nodes = [...session.draft.nodes, ...session.current.nodes]
      .filter(node => ids.has(node.id) && node.position)
      .map(node => ({ ...node.position, radius: node.radius, _semanticCard: { form: 'node' } }));
    session.focusKey = key;
    session.stopCamera?.();
    if (graphDraftPanel.element.hasAttribute('data-compact')) graphDraftPanel.collapseChanges();
    draw();
    if (!nodes.length) return;
    const time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 285;
    viewport.plugins.remove('animate');
    fitPaneNodes(pane, nodes, time, graphDraftPanel.element);
    const animation = viewport.plugins.get('animate');
    session.stopCamera = () => {
      if (animation && viewport.plugins.get('animate') === animation) viewport.plugins.remove('animate');
    };
    if (!time) draw();
  };
  const syncGraphDraftPanelBounds = (pane: PaneState) => {
    const bounds = pane.canvasContainer.getBoundingClientRect();
    const right = appShell.getBoundingClientRect().right - bounds.right;
    graphDraftPanel.element.style.setProperty('--ns-draft-pane-right', `${Math.max(0, right)}px`);
    graphDraftPanel.element.style.setProperty('--ns-draft-pane-width', `${bounds.width}px`);
    const compact = bounds.width <= DRAFT_COMPACT_WIDTH;
    graphDraftPanel.element.toggleAttribute('data-compact', compact);
    if (!compact && draftComparison && draftComparison.side !== 'overlay') {
      setDraftSide(draftComparison, 'overlay');
      draw();
    }
  };
  syncGraphDraftContext = () => {
    const pane = focusedPaneState();
    const runtime = paneRuntime(pane), file = runtime.fileName, scope = mountedStorageScope;
    const available = graphCanvasAvailable(pane) && runtime.graph.settings?.sourceMode !== 'vault-readonly';
    if (available && draftContext?.pane === pane && draftContext.runtime === runtime
      && draftContext.file === file && draftContext.scope === scope) return;
    closeDraftComparison();
    draftContext = null;
    if (!available) return;
    const context: DraftContext = { pane, runtime, file, scope };
    draftContext = context;
    void graphDraftStore.list(scope, file).then(drafts => { context.drafts ??= drafts; }).catch(error => {
      console.warn('Unable to list graph drafts', error);
    });
  };
  drawGraphDraft = (layers, graph, nodes, ink, accent, edges, routes) => {
    if (!draftComparison) return;
    const session = draftComparison;
    const { context, draft, layer, labels } = session;
    if (layers !== panePixi(context.pane) || graph !== context.runtime.graph || layer.destroyed) return;
    const current = captureDraftScene(graph, nodes);
    const diff = compareDraftScenes(draft, current);
    const entries = draftReviewEntries(draft, current, diff);
    session.current = current;
    session.entries = entries;
    const selected = entries.find(entry => entry.key === session.focusKey);
    if (!selected && session.focusKey) {
      session.focusKey = undefined;
      session.stopCamera?.();
      setDraftSide(session, 'overlay');
    }
    const liveRoutes = new Map<string, SemanticEdgeRoute>();
    if (session.side === 'overlay' && diff.edges.some(change => change.after)) {
      for (const [index, { route }] of routes) liveRoutes.set(draftEdgeKey(describeDraftEdge(edges[index])), route);
    }
    paintGraphDraftComparison(layer, draft, current, diff, { ink, accent }, layers.viewport.scale.x, selected, session.side, liveRoutes);
    paintDraftReviewLabels(labels, draft, current, selected, session.side, ink, layers.viewport.scale.x);
    graphDraftPanel.show(draft, diff, entries, selected, session.side);
  };
  const saveGraphDraft = async (context: DraftContext) => {
    if (!isDraftContextCurrent(context) || context.pending || blockForTextDraft('保存底稿')) return;
    context.pending = true;
    try {
      const title = (await safePrompt('底稿名称', `底稿 ${(context.drafts?.length ?? 0) + 1}`))?.trim();
      if (!title || !isDraftContextCurrent(context)) return;
      const { pane, runtime } = context;
      const cardMode = pane.activeMode === 'cardgrid' || pane.activeMode === 'category' || pane.activeMode === 'fullcat';
      const positions = cardMode ? runtime.graph.nodes : scopedPaneSimulationManager(pane)?.getSim()?.nodes();
      const draft: GraphDraft = {
        id: crypto.randomUUID(), title, savedAt: Date.now(), ...captureDraftScene(runtime.graph, positions),
      };
      context.drafts = await graphDraftStore.save(context.scope, context.file, draft);
      showToast('底稿已保存', 'success');
    } catch {
      showToast('无法保存底稿', 'warning');
    } finally {
      context.pending = false;
    }
  };
  const graphDraftMenuCommands = (pane: PaneState): ContextMenuItem[] => {
    if (pane.index !== focusedPaneIndex) return [];
    syncGraphDraftContext();
    const context = draftContext;
    if (!context || context.pane !== pane) return [];
    const save: ContextMenuItem = { label: '保存底稿', action: () => { void saveGraphDraft(context); } };
    if (!context.drafts?.length) return [save];
    return [{ label: '底稿', children: [save, ...context.drafts.map(draft => ({
      label: draft.title,
      action: () => {
        if (!isDraftContextCurrent(context)) return;
        const layers = panePixi(pane);
        if (!layers) return;
        closeDraftComparison();
        const layer = new Graphics({ label: 'graph-draft-comparison', eventMode: 'none' });
        const labels = new Container<Text>({ label: 'graph-draft-labels', eventMode: 'none' });
        layers.viewport.addChildAt(layer, layers.viewport.getChildIndex(layers.nodeLayer));
        layers.viewport.addChild(labels);
        draftComparison = { context, draft, layer, labels, side: 'overlay', entries: [] };
        syncGraphDraftPanelBounds(pane);
        draw();
        graphDraftPanel.focus();
      },
    }))] }];
  };

  const switchCompactPane = (index: number) => {
    if (splitPending || markdownReferenceVisit || blockForTextDraft('切换窗格')) return;
    const pane = allPaneOwners()[index];
    if (!pane) return;
    splitDetails.open = false;
    switchFocusedPane(index);
    if (!focusEvidenceComparison(index)) focusPaneCanvas(pane);
  };
  const getPanePosition = (pane: PaneState): WorkbenchPanePosition | null => {
    const id = paneLoadedTab(pane);
    const viewport = panePixi(pane)?.viewport;
    if (!id || paneViewportTabs.get(pane) !== id
      || (isBuiltin(id) && !demoEnabled) || (isVaultLocationTabId(id) && !vaultPathFromTabId(id))
      || pane.structureView || pane.localContextProjection || !viewport?.screenWidth || !viewport.screenHeight) return null;
    return {
      id,
      view: { centerX: viewport.center.x, centerY: viewport.center.y, scale: viewport.scale.x },
      nodeId: pane.selNode ?? undefined,
    };
  };
  savePositionControl.onclick = () => {
    if (!splitActive || extraPanes.length !== 1 || blockForTextDraft('记住工作位置')) return;
    const left = getPanePosition(allPaneOwners()[0]);
    const right = getPanePosition(pane1);
    if (!left || !right) {
      showToast('请让两个窗格都回到整图或原文，再记住位置。', 'warning');
      return;
    }
    if (!workbenchPositionMemory.save({
      panes: [left, right], ratio: dualPane.firstSplitRatio, focused: focusedPaneIndex === PANE_RIGHT ? PANE_RIGHT : PANE_LEFT,
    })) {
      showToast('无法记住这组工作位置', 'warning');
      return;
    }
    syncSplitControls();
    splitDetails.open = false;
    moreTools.anchor(splitSummary).focus({ preventScroll: true });
    showToast('已记住这组并排位置', 'success');
  };
  resumePositionControl.onclick = () => {
    splitDetails.open = false;
    void showWorkbench(false).then(resumeWorkbenchPosition).catch(reportWorkbenchActionError);
  };
  syncSplitControls = () => {
    syncEvidenceComparison();
    const readingEvidence = appShell.classList.contains('is-reading-evidence-comparison');
    const changingPanes = splitPending || readingEvidence || Boolean(markdownReferenceVisit);
    addPaneControl.disabled = changingPanes || !paneLoadedTab(focusedPaneState());
    closePaneControl.disabled = changingPanes || !splitActive;
    const count = splitActive ? extraPanes.length + 1 : 1;
    savePositionControl.hidden = count !== 2;
    savePositionControl.disabled = changingPanes;
    resumePositionControl.hidden = !workbenchPositionMemory.load();
    resumePositionControl.disabled = changingPanes;
    searchNeighborsControl.disabled = changingPanes;
    syncSearchNeighborPanel();
    const switchCount = dualPane.isCompact && count > 1 ? count : 0;
    if (switchCount !== compactPaneCount) {
      compactPaneCount = switchCount;
      const createSwitchButtons = () => Array.from({ length: switchCount }, (_, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `切到${panePickName(index)}`;
        button.onclick = () => switchCompactPane(index);
        return button;
      });
      paneSwitchControls.replaceChildren(...createSwitchButtons());
      sidebar.paneSwitchControls.replaceChildren(...createSwitchButtons());
      sidebar.paneSwitchControls.hidden = !switchCount;
    }
    for (const container of [paneSwitchControls, sidebar.paneSwitchControls]) {
      Array.from(container.querySelectorAll('button')).forEach((button, index) => {
        button.disabled = splitPending || Boolean(markdownReferenceVisit) || index === focusedPaneIndex;
        button.setAttribute('aria-pressed', String(index === focusedPaneIndex));
      });
    }
    if (splitPickerPaneCount !== count) {
      const indices = count === 1 ? [PANE_RIGHT] : Array.from({ length: count }, (_, index) => index);
      const buttons = indices.map(index => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `${panePickName(index)}选图`;
        button.onclick = () => {
          const pane = paneAtGlobalIndex<PaneState>(pane0 as unknown as PaneState, extraPanes, index);
          if (!pane || splitPending) return;
          splitDetails.open = false;
          moreTools.anchor(splitSummary).focus({ preventScroll: true });
          void showWorkbench(false, pane);
        };
        return button;
      });
      panePickControls.replaceChildren(...buttons);
      splitPickerPaneCount = count;
    }
    for (const button of panePickControls.querySelectorAll('button')) button.disabled = changingPanes;
  };
  const changeSplit = async (add: boolean) => {
    if (splitPending || markdownReferenceVisit || blockForTextDraft(add ? '添加窗格' : '关闭窗格')) return;
    const count = splitActive ? extraPanes.length : 0;
    const fileName = paneLoadedTab(focusedPaneState());
    if (add ? !fileName : count === 0) return;
    splitDetails.open = false;
    splitPending = true;
    syncSplitControls();
    try {
      if (add) {
        if (count) await addSplitPane(fileName);
        else await openFirstSplitPane(fileName);
      } else {
        const pane = extraPanes[count - 1];
        if (!await saveRuntimeNow(pane.runtime, collectPaneSettings(pane))) return;
        removeSplitPane(count - 1);
      }
      persistTabs();
    } catch (error) {
      if (add && extraPanes.length > count) removeSplitPane(extraPanes.length - 1);
      reportWorkbenchActionError(error);
    } finally {
      splitPending = false;
      syncSpaceNavigation();
    }
  };
  addPaneControl.onclick = () => { void changeSplit(true); };
  closePaneControl.onclick = () => { void changeSplit(false); };
  for (const control of primaryRow.querySelectorAll(':scope > .fg-action')) {
    control.classList.add('fg-shell-control');
  }
  const moreTools = createToolbarOverflow(editorShell, editorNavigation, primaryRow, [
    { element: addBtn, priority: 0 },
    { element: linkBtn, priority: 3 },
    { element: controlsDetails, priority: 1 },
    { element: layoutDetails, priority: 2 },
    { element: settingsDet, priority: 4 },
    { element: splitDetails, priority: 5 },
  ]);
  const toolbarPanels: ToolbarDropdownPanel[] = [
    { details: controlsDetails, summary: controlsSum, popover: controlsDiv, align: 'start' },
    { details: layoutDetails, summary: layoutSum, popover: layoutPopover, align: 'end' },
    { details: settingsDet, summary: settingsSum, popover: setDiv, align: 'end' },
    { details: splitDetails, summary: splitSummary, popover: splitMenu, align: 'end' },
  ];
  for (const panel of toolbarPanels) panel.anchor = () => moreTools.anchor(panel.summary);
  toolbarPanels.push({ details: moreTools.details, summary: moreTools.summary, popover: moreTools.popover, align: 'end' });
  const disposeToolbarDropdowns = setupToolbarDropdowns(toolbarPanels, {
    getPane: () => focusedPaneState().canvasContainer,
    avoid: [windowControls, editCtx.editPanel, appShell.querySelector<HTMLElement>('.fg-inline-node-title'),
      appShell.querySelector<HTMLElement>('.fg-inline-edge-caption')],
    keyboardOpen: () => appShell.classList.contains('is-mobile-keyboard-open'),
    focusCanvas: target => {
      const pane = focusedPaneState();
      if (target === panePixi(pane)?.app.canvas) focusPaneCanvas(pane);
    },
  });
  window.addEventListener('beforeunload', () => { moreTools.destroy(); disposeToolbarDropdowns(); }, { once: true });
  const toolbarDropdownDetails = toolbarPanels.map(panel => panel.details);
  const syncToolbarStacking = () => {
    const expanded = toolbarDropdownDetails.some(details => details.open);
    if (expanded) closeHoveredMedia();
    editorShell.style.zIndex = String(expanded ? Z_TOOLBAR_POPOVER : Z_FLOATING_UI);
  };
  for (const details of toolbarDropdownDetails) details.addEventListener('toggle', syncToolbarStacking);

  const applySemanticPositions = (
    targetPane: PaneState | any,
    animate = true,
    { fitAfter = false, animationDuration = 260, drawOnSettle = true, insertion, preserveZoomSelection }: SemanticLayoutOptions = {},
  ) => {
    const targetGraph = scopedPaneGraph(targetPane as PaneState);
    const targetSimManager = scopedPaneSimulationManager(targetPane as PaneState);
    if (!targetGraph || !targetSimManager) return;
    const density = targetGraph.settings?.semanticCardDensity ?? DEFAULT_SEMANTIC_CARD_DENSITY;
    const localContext = targetPane.localContext as LocalContextState | null | undefined;
    const localContextForms = { ...(targetGraph.settings?.semanticCardForms || {}) };
    for (const member of localContext?.members || []) localContextForms[member.id] = 'card';
    const viewport = targetPane.pixi?.viewport;
    const previousScene = (targetGraph as any)._semanticScene;
    const lens = computeSemanticLens({
      nodes: targetGraph.nodes,
      edges: targetGraph.edges,
      echoes: Array.isArray(previousScene?.echoes) ? previousScene.echoes : [],
      density: localContext && density === 'nodes' ? 'mixed' : density,
      zoom: viewport?.scale?.x ?? 1,
      viewportWidth: targetPane.pixi?.app?.screen?.width ?? targetPane.gw ?? 960,
      viewportHeight: targetPane.pixi?.app?.screen?.height ?? targetPane.gh ?? 640,
      focusNodeId: localContext?.currentId ?? targetPane.selNode ?? null,
      previous: targetPane.semanticLensState,
      manualForms: localContext ? localContextForms : targetGraph.settings?.semanticCardForms,
    });
    const collapsedNodeIds = lens.collapsedNodeIds;
    targetPane.semanticLensState = {
      band: lens.band,
      budget: lens.budget,
      edgeLabelBudget: lens.edgeLabelBudget,
      regionLabelBudget: lens.regionLabelBudget,
      echoBudget: lens.echoBudget,
      focusNodeId: lens.focusNodeId,
      expandedNodeIds: lens.expandedNodeIds,
    };
    const graphNodesById = new Map(targetGraph.nodes.map(node => [String(node.id), node]));
    const titleFont = targetPane.fontFamily?.trim() || DEFAULT_CANVAS_FONT;
    const ideal = computeSemanticLayout(targetGraph, {
      collapsedNodeIds,
      measureFormulaTitle: (node, form) => measureSemanticFormulaTitle(
        resolveNodeDisplayLabel(node, graphNodesById), titleFont, getConfiguredNodeRadius(node), form,
      ),
    });
    const previousNodes: GraphData['nodes'] = targetSimManager.getSim()?.nodes?.() || targetGraph.nodes;
    const viewAnchor = preserveZoomSelection && targetPane.selNode != null
      ? previousNodes.find(node => node.id === targetPane.selNode) : undefined;
    const stabilized = stabilizeSemanticLayout(
      targetGraph,
      ideal,
      targetGraph.settings?.semanticLayoutMemory,
      insertion,
      viewAnchor && { id: viewAnchor.id, x: viewAnchor.x, y: viewAnchor.y },
    );
    const result = stabilized.result;
    targetGraph.settings = {
      ...(targetGraph.settings ?? DEFAULT_SETTINGS),
      semanticLayoutMemory: stabilized.memory,
    };
    const regionByNode = new Map<string, number>();
    for (const region of result.regions) {
      for (const id of region.nodeIds) regionByNode.set(id, region.colorIndex);
    }
    (targetGraph as any)._semanticScene = {
      regions: result.regions,
      semanticEdgeCount: result.semanticEdgeCount,
      echoes: result.echoes,
      changedNodeCount: stabilized.changedNodeIds.length,
      newNodeCount: stabilized.newNodeIds.length,
      movedNodeCount: stabilized.movedNodeIds.length,
      globalReframe: stabilized.globalReframe,
      lens: targetPane.semanticLensState,
    };
    if (targetPane === focusedPaneState()) updateSemanticModeLabel();

    targetPane.currentAnimationCancel?.();
    const sourcePositions = new Map<string, { x: number; y: number }>();
    for (const node of previousNodes) {
      if (Number.isFinite(node.x) && Number.isFinite(node.y)) {
        sourcePositions.set(node.id, { x: node.x, y: node.y });
      }
    }

    // Graph coordinates are a cache of the derived result. The visible transition
    // runs on simulation nodes, so a save during animation still writes final data.
    for (const node of targetGraph.nodes) {
      const target = result.positions.get(node.id);
      if (!target) continue;
      node.x = target.x;
      node.y = target.y;
      node._semanticCard = { ...target.card, regionColorIndex: regionByNode.get(node.id) ?? -1 };
      if (node.fixed) { node.fx = target.x; node.fy = target.y; }
      else { node.fx = null; node.fy = null; }
    }

    // Auto mode owns no d3-force runtime. Position-only prototype views are
    // allocated during the short transition, then released on settle.
    targetSimManager.initStatic(animate ? sourcePositions : undefined);
    const simulation = targetSimManager.getSim();
    const simNodes = simulation?.nodes?.() || [];

    const settle = () => {
      const graphNodeById = new Map(targetGraph.nodes.map(node => [node.id, node]));
      for (const simNode of simNodes) {
        const target = result.positions.get(simNode.id);
        const graphNode = graphNodeById.get(simNode.id);
        if (!target || !graphNode) continue;
        simNode.x = target.x; simNode.y = target.y;
        simNode.fx = target.x; simNode.fy = target.y;
        simNode.vx = 0; simNode.vy = 0;
        simNode.fixed = !!graphNode.fixed;
        if (simNode._isNew === false) graphNode._isNew = false;
      }
      // Replace transition views with direct references to graph nodes. This is
      // the steady state: one node array, no force/link structures or timers.
      if (animate) targetSimManager.initStatic();
      const controller = targetPane.layout.current;
      if (controller instanceof SemanticLayoutController) controller.markApplied();
      if (drawOnSettle) draw();
      // Camera fitting is an explicit interaction. A synchronous/background
      // layout pass is not permission to recenter the viewport.
      if (fitAfter) {
        const load = paneGraphLoads.get(targetPane);
        const fittedNodes = [...result.positions.values()].map(position => ({
          x: position.x,
          y: position.y,
          _semanticCard: position.card,
        }));
        requestAnimationFrame(() => {
          if (paneGraphLoads.get(targetPane) === load && scopedPaneGraph(targetPane) === targetGraph) {
            fitPaneNodes(targetPane, fittedNodes);
          }
        });
      }
    };

    if (!animate || targetGraph.nodes.length === 0) {
      settle();
      return;
    }
    const animationNodes = targetGraph.nodes.map(node => ({ id: node.id }));
    targetPane.currentAnimationCancel = startNodeAnimation({
      nodes: animationNodes,
      simNodes,
      getTarget: node => result.positions.get(node.id) ?? null,
      duration: animationDuration,
      easing: EASING.smoothStep,
      onFrame: () => { if (sharedState.directDraw) sharedState.directDraw(); else draw(); },
      onComplete: settle,
    });
  };

  activateSemanticLayoutForPane = (targetPane, animate = true, options) => {
    let controller = targetPane.layout.current;
    if (!(controller instanceof SemanticLayoutController)) {
      controller = new SemanticLayoutController(
        () => scopedPaneGraph(targetPane as PaneState),
        () => applySemanticPositions(targetPane, true),
      );
      targetPane.layout.set(controller);
    }
    applySemanticPositions(targetPane, animate, options);
  };

  function refreshSemanticFormulaTypography(pane: PaneState): boolean {
    const controller = pane.layout.current;
    if (pane.activeMode !== 'auto' || pane.structureView || !(controller instanceof SemanticLayoutController)) return false;
    const nodes = scopedPaneGraph(pane).nodes;
    const graphNodesById = new Map(nodes.map(node => [String(node.id), node]));
    const titleFont = pane.fontFamily?.trim() || DEFAULT_CANVAS_FONT;
    const changed = nodes.some(node => {
      const card = node._semanticCard;
      const previous = card?.formulaTitle;
      if (!previous) return false;
      const next = measureSemanticFormulaTitle(resolveNodeDisplayLabel(node, graphNodesById),
        titleFont, getConfiguredNodeRadius(node), card.form);
      return next?.width !== previous.width || next?.height !== previous.height;
    });
    if (changed && !controller.flush()) applySemanticPositions(pane);
    return changed;
  }

  const LOCAL_CONTEXT_OPTIONS = { maxPerStep: 6, maxMembers: 24, maxDepth: 6 } as const;
  const localContextEchoes = (pane: PaneState): readonly any[] => {
    const scene = (scopedPaneGraph(pane) as any)._semanticScene
      ?? (paneRuntimeGraph(pane) as any)._semanticScene;
    return Array.isArray(scene?.echoes) ? scene.echoes : [];
  };
  const localContextNodeLabel = (pane: PaneState, id: string): string => {
    const contextGraph = scopedPaneGraph(pane);
    const node = contextGraph.nodes.find(candidate => String(candidate.id) === id);
    if (!node) return '已离开的节点';
    return resolveNodeDisplayLabel(node, new Map(contextGraph.nodes.map(candidate => [String(candidate.id), candidate])));
  };
  const installCrossSpaceProjection = (pane: PaneState, branches: readonly CrossSpaceBranch[]): void => {
    pane.localContextProjection?.simManager?.getSim?.()?.stop?.();
    if (branches.length === 0) {
      pane.localContextProjection = null;
      return;
    }
    const projection = composeCrossSpaceProjection(paneRuntimeGraph(pane), branches);
    const view = { ...projection, simManager: null as any };
    view.simManager = createSimManager(
      view.graph,
      () => pane.gw, () => pane.gh,
      () => pane.linkDist, () => pane.linkStr, () => pane.charge, () => pane.centerS,
      () => pane.collideR, () => pane.groupBound,
      () => pane.alphaTarget, () => pane.heatingTime,
      () => getCollapsedHierarchyHiddenNodeIds(view.graph),
      () => draw(),
    );
    view.simManager.setStaticMode(true);
    view.simManager.initStatic();
    pane.localContextProjection = view;
  };
  const pruneCrossSpaceProjection = (pane: PaneState, next: LocalContextState | null): boolean => {
    const projection = pane.localContextProjection;
    if (!projection) return false;
    const retained = next ? retainCrossSpaceBranches(projection.branches, next.path) : [];
    if (retained.length === projection.branches.length) return false;
    installCrossSpaceProjection(pane, retained);
    return true;
  };
  const applyLocalContextState = (pane: PaneState, next: LocalContextState | null, animate = true): void => {
    const projectionChanged = pruneCrossSpaceProjection(pane, next);
    const resolved = projectionChanged && next
      ? buildLocalContext(scopedPaneGraph(pane), localContextEchoes(pane), next.path, LOCAL_CONTEXT_OPTIONS)
      : next;
    pane.localContext = resolved;
    if (resolved) {
      pane.selNode = resolved.currentId;
      pane.selEdge = null;
      pane.selGroup = null;
    }
    syncLocalContextNavigator(pane);
    if (pane.activeMode === 'auto' && !pane.structureView) activateSemanticLayoutForPane(pane, animate);
    else draw();
  };
  syncLocalContextNavigator = pane => {
    pane.localContextNavigator?.update(pane.localContext, id => localContextNodeLabel(pane, id));
  };
  openLocalContextForPane = (pane, nodeId) => {
    if (pane.structureView || pane.activeMode !== 'auto') {
      showToast('局部空间目前只在自动布局的整图中展开', 'info', 3000);
      return;
    }
    const targetGraph = scopedPaneGraph(pane);
    if (!targetGraph.nodes.some(node => String(node.id) === String(nodeId))) return;
    const echoes = localContextEchoes(pane);
    const previous = pane.localContext;
    const next = previous
      ? extendLocalContext(targetGraph, echoes, previous, nodeId, LOCAL_CONTEXT_OPTIONS)
      : startLocalContext(targetGraph, echoes, nodeId, LOCAL_CONTEXT_OPTIONS);
    if (!next) return;
    if (previous && previous.path.length >= LOCAL_CONTEXT_OPTIONS.maxDepth && next.path.join('\u0000') === previous.path.join('\u0000')
      && next.currentId !== String(nodeId)) {
      showToast(`已经展开到 ${LOCAL_CONTEXT_OPTIONS.maxDepth} 层；可以先退回一层，再选择另一条脉络`, 'info', 3200);
      return;
    }
    const first = !previous || next.rootId !== previous.rootId;
    applyLocalContextState(pane, next, true);
    if (first) showToast('已展开局部上下文 · 双击周围卡片可以继续深入', 'info', 3200);
  };
  backLocalContextForPane = pane => {
    const current = pane.localContext;
    if (!current) return;
    applyLocalContextState(pane, backLocalContext(scopedPaneGraph(pane), localContextEchoes(pane), current, LOCAL_CONTEXT_OPTIONS), true);
  };
  closeLocalContextForPane = pane => applyLocalContextState(pane, null, true);
  jumpLocalContextForPane = (pane, pathIndex) => {
    const current = pane.localContext;
    if (!current || pathIndex < 0 || pathIndex >= current.path.length) return;
    const next = buildLocalContext(
      scopedPaneGraph(pane),
      localContextEchoes(pane),
      current.path.slice(0, pathIndex + 1),
      LOCAL_CONTEXT_OPTIONS,
    );
    applyLocalContextState(pane, next, true);
  };

  reloadVaultResourceViews = async (tabId: string, commit?: VaultMarkdownCommit) => {
    const runtime = runtimeRegistry.get(tabId);
    if (!runtime) return;
    const scope = mountedStorageScope;
    const retainedPrimaryMode = runtime === primaryRuntime ? activeMode : null;
    const retainedPaneModes = new Map<PaneState, string>();
    for (const owner of extraPanes) {
      if (owner.runtime === runtime) retainedPaneModes.set(owner, owner.activeMode);
    }
    const updated = await readVaultGraphData(tabId);
    if (mountedStorageScope !== scope || runtimeRegistry.get(tabId) !== runtime) return;
    if (!updated) {
      showToast(`原文已移动或删除：${vaultDisplayName(tabId)}`, 'warning', 4500);
      return;
    }
    const newPath = vaultPathFromTabId(tabId);
    const oldSource = runtime.graph.nodes[0]?.sourceRef as VaultSourceRef | undefined;
    const previousPath = oldSource?.kind === 'markdown' ? oldSource.path : null;
    const readers = allPaneOwners().filter(pane => paneRuntime(pane) === runtime);
    const projectedMarkdown = updated.nodes[0]?.mediaUrl;
    let keepMarkdownReaders = false;
    let restoreInspector: { pane: PaneState; nodeId: string; compact: boolean } | undefined;
    if (newPath && previousPath) {
      const identity = vaultProjectionFiles.get(runtime.graph.nodes[0]);
      const updatedIdentity = vaultProjectionFiles.get(updated.nodes[0]);
      if (identity && identity.fileId !== updatedIdentity?.fileId && identity.scope === scope
        && vaultIndex?.rootPath === identity.root && vaultIndex.notes.some(note =>
          note.fileId === identity.fileId && normalizeVaultPath(note.path) !== newPath)) return;
      const previousNodes = new Map(runtime.graph.nodes.map(node => [node.id, node]));
      const selected = readers.map(pane => [pane, previousNodes.get(pane.selNode ?? '')] as const);
      const sourceMoved = newPath !== previousPath;
      const sameFile = identity && updatedIdentity && identity.root === updatedIdentity.root
        && identity.scope === scope && updatedIdentity.scope === scope && identity.fileId === updatedIdentity.fileId;
      const savedHere = !sourceMoved && commit?.path === newPath && projectedMarkdown === commit.content;
      keepMarkdownReaders = !sourceMoved && Boolean(sameFile || savedHere);
      const rename = savedHere && commit?.projection?.field === 'title' ? commit.projection.target : undefined;
      const renamedSections = rename?.kind === 'section' && rename.line !== undefined
        ? updated.nodes.filter(node => node.sourceRef?.kind === 'markdown' && node.sourceRef.path === newPath
          && node.sourceRef.line === rename.line && node.sourceRef.heading && !node.sourceRef.block)
        : [];
      const active = focusedPaneState();
      const inspectorOpen = sourceMoved && readers.includes(active) && editCtx.editPanel.style.display !== 'none';
      for (const [pane, node] of selected) {
        const source = node?.sourceRef;
        const selectedRename = rename?.kind === 'section' && renamedSections.length === 1 && source?.kind === 'markdown'
          && source.path === previousPath && source.line === rename.line && source.heading === rename.heading;
        const nodeId = selectedRename ? renamedSections[0].id
          : findRelocatedVaultNode(node, updated.nodes, previousPath, newPath)?.id ?? null;
        if (inspectorOpen && pane === active) {
          if (nodeId) restoreInspector = { pane, nodeId, compact: editCtx.prefersCompactSelection() };
          else clearEd();
        }
        pane.selNode = nodeId;
        if (sourceMoved) pane.selEdge = pane.selGroup = null;
      }
    }
    const updatedById = new Map(updated.nodes.map(node => [node.id, node]));
    for (const pane of readers) {
      const owner = panePixi(pane);
      if (!keepMarkdownReaders || !owner || !newPath) { clearPaneMedia(pane); continue; }
      recentImageBatches.delete(pane);
      if (hoveredMedia?.owner === owner) closeHoveredMedia();
      reconcileVaultMarkdownMedia(owner, (id, path, referencePreview) => {
        if (normalizeVaultPath(path) !== newPath) return;
        const node = updatedById.get(id);
        const source = node?.sourceRef;
        if (node?.mediaType !== 'md' || typeof node.mediaUrl !== 'string'
          || source?.kind !== 'markdown' || normalizeVaultPath(source.path) !== newPath) return;
        const markdown = referencePreview && typeof projectedMarkdown === 'string'
          ? markdownForVaultReferencePreview(projectedMarkdown, createVaultResourceReference(source), node) : node.mediaUrl;
        return { title: node.label || vaultDisplayName(tabId), markdown };
      });
    }
    runtime.cancelPendingSave();
    runtime.graph.nodes.splice(0, runtime.graph.nodes.length, ...updated.nodes);
    runtime.graph.edges.splice(0, runtime.graph.edges.length, ...updated.edges);
    runtime.graph.groups.splice(0, runtime.graph.groups.length, ...(updated.groups || []));
    runtime.graph.settings = { ...DEFAULT_SETTINGS, ...(updated.settings || {}) };
    if (runtime === primaryRuntime) {
      applyPrimaryPaneSettings(runtime.graph.settings);
      activeMode = retainedPrimaryMode ?? activeMode;
      layoutMode = activeMode;
      if (activeMode === 'auto') {
        simManager.setStaticMode(true);
        activateSemanticLayoutForPane(pane0, false);
      } else if (activeMode === 'force') {
        simManager.setStaticMode(false);
        simManager.initSim();
      } else if (activeMode === 'tree') {
        applyTreeLayoutV3();
      } else if (activeMode === 'radial') {
        const projection = getStructureProjection(graph);
        computeRadialLayout(projection.nodes, projection.edges);
        simManager.setStaticMode(true);
        simManager.initStatic();
        startStarLoop();
      } else if (coordinateLayoutModes.has(activeMode)) {
        pane0.layout.onGraphChanged();
      } else {
        simManager.setStaticMode(true);
        simManager.initStatic();
      }
    }
    for (const owner of extraPanes) {
      if (owner.runtime !== runtime) continue;
      const retainedMode = retainedPaneModes.get(owner) ?? owner.activeMode;
      applyPaneSettings(owner, runtime.graph.settings);
      owner.activeMode = retainedMode;
      if (retainedMode === 'auto') {
        owner.simManager?.setStaticMode(true);
        activateSemanticLayoutForPane(owner, false);
      } else if (retainedMode === 'force') {
        owner.simManager?.setStaticMode(false);
        owner.simManager?.initSim();
      } else if (retainedMode === 'radial') {
        const projection = getStructureProjection(owner.graph);
        computeRadialLayout(projection.nodes, projection.edges);
        owner.simManager?.setStaticMode(true);
        owner.simManager?.initStatic();
      } else if (coordinateLayoutModes.has(retainedMode)) {
        owner.layout.onGraphChanged();
      } else {
        owner.simManager?.setStaticMode(true);
        owner.simManager?.initStatic();
      }
    }
    if (restoreInspector && restoreInspector.pane === focusedPaneState()) {
      fillNode(restoreInspector.nodeId, restoreInspector.compact ? 'compact' : undefined);
    }
    draw();
    syncFocusedCommands();
    if (!isVaultSpaceTabId(tabId)) showToast(`已同步原文：${vaultDisplayName(tabId)}`, 'info', 1800);
  };

  const semanticLensTimers = new WeakMap<object, ReturnType<typeof setTimeout>>();
  refreshSemanticLensForPane = (targetPane) => {
    const targetGraph = targetPane ? scopedPaneGraph(targetPane as PaneState) : undefined;
    if (!targetGraph || targetPane.activeMode !== 'auto'
      || (targetGraph.settings?.semanticCardDensity ?? DEFAULT_SEMANTIC_CARD_DENSITY) !== 'mixed') return;
    const previous = targetPane.semanticLensState;
    const nextBand = resolveSemanticLensBand(targetPane.pixi?.viewport?.scale?.x ?? 1, previous?.band);
    const focusNodeId = targetPane.selNode ?? null;
    if (previous?.band === nextBand && previous.focusNodeId === focusNodeId) return;
    const priorTimer = semanticLensTimers.get(targetPane);
    if (priorTimer) clearTimeout(priorTimer);
    const focusChanged = previous?.focusNodeId !== focusNodeId;
    if (focusChanged) {
      semanticLensTimers.delete(targetPane);
      applySemanticPositions(targetPane, true, { animationDuration: 120 });
      return;
    }
    const load = paneGraphLoads.get(targetPane);
    const timer = setTimeout(() => {
      semanticLensTimers.delete(targetPane);
      if (paneGraphLoads.get(targetPane) !== load || targetPane.activeMode !== 'auto'
        || scopedPaneGraph(targetPane as PaneState) !== targetGraph || (targetPane.selNode ?? null) !== focusNodeId
        || (targetGraph.settings?.semanticCardDensity ?? DEFAULT_SEMANTIC_CARD_DENSITY) !== 'mixed') return;
      const band = targetPane.semanticLensState?.band;
      const zoom = targetPane.pixi?.viewport?.scale?.x ?? 1;
      if (resolveSemanticLensBand(zoom, band) !== band) {
        applySemanticPositions(targetPane, true, { animationDuration: 160, preserveZoomSelection: true });
      }
    }, 24);
    semanticLensTimers.set(targetPane, timer);
  };

  // --- 格点吸附 ---
  const snapPosToGrid = (x: number, y: number, spacing: number): [number, number] => {
    const step = spacing || 30;
    return [Math.round(x / step) * step, Math.round(y / step) * step];
  };

  const applyGridSnapLayout = (pane: PaneState) => {
    const destination = paneRuntimeGraph(pane);
    if (scopedPaneGraph(pane) !== destination || destination.settings?.sourceMode === 'vault-readonly') return;
    const nodes: GraphData['nodes'] = scopedPaneSimulationManager(pane)?.getSim()?.nodes() ?? [];
    const nodesById = new Map(destination.nodes.map(node => [node.id, node]));
    const step = pane.gridSp || 30;
    const occupied = new Set<string>();
    const cellKey = (x: number, y: number) => `${x},${y}`;
    const held = (node: GraphData['nodes'][number]) => node.fixed || nodesById.get(node.id)?.fixed || node.id === pane.draggingNode?.id;
    for (const node of nodes) {
      if (held(node) && Number.isFinite(node.x) && Number.isFinite(node.y)) {
        occupied.add(cellKey(...snapPosToGrid(node.x, node.y, step)));
      }
    }
    const findFree = (sx: number, sy: number): [number, number] => {
      for (let radius = 0; radius <= 8; radius++) {
        for (let dx = -radius; dx <= radius; dx++) {
          for (let dy = -radius; dy <= radius; dy++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
            const x = sx + dx * step, y = sy + dy * step;
            if (!occupied.has(cellKey(x, y))) return [x, y];
          }
        }
      }
      return [sx, sy];
    };
    for (const node of nodes) {
      const saved = nodesById.get(node.id);
      if (!saved || held(node) || !Number.isFinite(node.x) || !Number.isFinite(node.y)) continue;
      const [x, y] = findFree(...snapPosToGrid(node.x, node.y, step));
      occupied.add(cellKey(x, y));
      node.x = saved.x = x;
      node.y = saved.y = y;
    }
  };

  const cycleGridSnapForPane = (pane: PaneState) => {
    const enableAll = !pane.gridSnapEnabled && pane.partialGridSnap;
    const enablePartial = !pane.gridSnapEnabled && !pane.partialGridSnap;
    const runtime = paneRuntime(pane);
    for (const owner of allPaneOwners()) {
      if (paneRuntime(owner) !== runtime) continue;
      owner.gridSnapEnabled = enableAll;
      owner.partialGridSnap = enablePartial;
    }
    if (enableAll) applyGridSnapLayout(pane);
    scheduleSaveForRuntime(runtime, pane.index === PANE_LEFT ? collectSettings() : collectPaneSettings(pane));
    draw();
  };

  const applyLayoutMode = (mode: string, persistSelection = true, paneIndex = focusedPaneIndex) => withFocusedPane(() => {
    const extraPane = paneIndex === PANE_LEFT ? null : extraPanes[paneIndex - 1];
    const targetRuntime = extraPane?.runtime ?? primaryRuntime;
    const layoutPane = extraPane ?? pane0;
    if (coordinateLayoutModes.has(mode) && targetRuntime.ownerCount > 1) {
      showToast('同一文件正在多个窗格中打开，当前布局需要独占文档', 'warning', 4000);
      return;
    }
    currentAnimationCancel?.(); // 取消正在进行的动画
    if (mode !== 'auto' && layoutPane?.localContext) closeLocalContextForPane(layoutPane as PaneState);
    // 自动和力导向都尊重用户固定状态；进入展示布局前暂存。
    if ((activeMode === 'auto' || activeMode === 'force') && activeMode !== mode) saveFixedState();
    // 清理当前模式
    if (activeMode === 'auto') layoutPane?.layout.clear();
    if (activeMode === 'tree') {
      for (const node of graph.nodes) if (!node.fixed) { node.fx = null; node.fy = null; }
      for (const edge of graph.edges) { delete (edge as any)._conflict; delete (edge as any)._treeRoute; }
    }
    if (activeMode === 'category' || activeMode === 'fullcat') clearTransientCategoryVisuals(graph);
    if (activeMode === 'radial') {
      if (paneIndex === PANE_LEFT) stopStarLoop();
      for (const n of graph.nodes) { delete (n as any)._starId; delete (n as any)._starRoot; delete (n as any)._radialX; delete (n as any)._radialY; delete (n as any)._starRadius; delete (n as any)._starAngle; }
    }
    if (activeMode === 'cardgrid' || activeMode === 'category' || activeMode === 'fullcat') {
      clearPaneLayout(layoutPane);
    }
    layoutPane.activeMode = activeMode = mode;
    if (mode === 'force' && persistSelection && graph.settings?.forceLayoutPaused) delete graph.settings.forceLayoutPaused;
    const usesStaticSimulation = mode === 'auto' || coordinateLayoutModes.has(mode);
    layoutPane?.simManager?.setStaticMode(usesStaticSimulation);
    // Card controllers own their small, bounded simulations. Keep the legacy
    // graph simulation as a direct-reference static facade so later settings
    // refreshes cannot restart a second, invisible coordinate source.
    if (coordinateLayoutModes.has(mode)) layoutPane?.simManager?.initStatic();
    if (paneIndex === focusedPaneIndex) {
      if (['cardgrid', 'category', 'fullcat'].includes(mode)) boxSelectMode = false;
      syncFocusedCommands();
      renderModeBar();
    }
    // Persist the selection itself for every mode. Derived coordinates may be
    // saved again when their animation settles, but the mode must survive an
    // immediate file refresh or app restart.
    if (persistSelection) {
      const settings = extraPane ? collectPaneSettings(extraPane) : collectSettings();
      scheduleSaveForRuntime(targetRuntime, settings);
    }
    const getCardLayoutBounds = (targetPixi: any) => () => {
      const canvasRect = targetPixi.app.canvas.getBoundingClientRect();
      const topRect = floatingTop.getBoundingClientRect();
      const x = Math.max(4, topRect.left - canvasRect.left);
      const y = Math.max(4, topRect.bottom - canvasRect.top + 4);
      // Appearance settings are a floating inspector, so they should not shrink
      // the graph or the card-grid layout area.
      const bottom = 4;
      return {
        x,
        y,
        w: Math.max(1, canvasRect.width - x - 4),
        h: Math.max(1, canvasRect.height - y - bottom),
      };
    };
    const clearCardBackgroundSelection = () => {
      selNode = null;
      selEdge = null;
      selGroup = null;
      clearEd();
    };
    const activateCardMode = (cardSource: 'components' | 'groups', allGroups = false) => {
      const simParams = {
        getLinkDist: () => linkDist,
        getLinkStr: () => linkStr,
        getCharge: () => charge,
        getCenterS: () => centerS,
        getCollideR: () => collideR,
      };
      const modeId = cardSource === 'components' ? 'cardgrid' : allGroups ? 'fullcat' : 'category';
      const controller = new CardGridController(modeId);
      const targetPane = layoutPane;
      const focusPixi = targetPane?.pixi ?? null;
      if (!targetPane || !focusPixi) return;
      const targetRuntime = extraPane?.runtime ?? primaryRuntime;
      const stillOwnsGraph = () => (extraPane?.runtime ?? primaryRuntime) === targetRuntime;
      controller.drawFn = () => { if (sharedState.directDraw) sharedState.directDraw(); else draw(); };
      controller.saveFn = () => {
        if (!stillOwnsGraph()) return;
        if (extraPane) scheduleSaveForPane(extraPane);
        else scheduleSaveForRuntime(targetRuntime, collectSettings());
      };
      controller.directSaveFn = controller.saveFn;
      targetPane.layout.clear();
      controller.activate(graph, focusPixi, simManager, simParams, {
        borderStyle: cardBorderStyle,
        gap: 4,
        cardSource,
        allGroups,
        onBackgroundTap: clearCardBackgroundSelection,
        getLayoutBounds: getCardLayoutBounds(focusPixi),
      });
      targetPane.layout.set(controller);
      controller.layoutAndAnimate();
    };
    if (mode === 'auto') {
      restoreFixedState();
      if (layoutPane) activateSemanticLayoutForPane(layoutPane, true);
    } else if (mode === 'force') {
      // 保存当前位置作为动画起点
      for (const n of graph.nodes) { (n as any)._sx = n.x; (n as any)._sy = n.y; }
      const previousPins = new Map(savedFixedNodes.map(node => [node.id, node]));
      for (const node of graph.nodes) {
        const previous = previousPins.get(node.id);
        if (previous) {
          node.fixed = previous.fixed;
          if (previous.fixed) { node.x = previous.x; node.y = previous.y; }
        }
        node.fx = node.fixed ? node.x : null;
        node.fy = node.fixed ? node.y : null;
        delete node._pieColors; delete node._treeX; delete node._treeY;
        delete node._starId; delete node._starRoot; delete node._radialX; delete node._radialY;
        delete node._starRadius; delete node._starAngle;
      }
      for (const e of graph.edges) { delete (e as any)._conflict; }
      (graph as any)._categoryBoxes = null;
      // 持久化并启动模拟（抑制首帧绘制，防止闪烁）
      _skipDraw = true;
      const forceGraph = graph;
      const forceManager = simManager;
      const forceGroups = savedGroupModes;
      savedFixedNodes = [];
      savedGroupModes = [];
      forceManager.initSim();
      const forceSimulation = forceManager.getSim();
      currentAnimationCancel = startNodeAnimation({
        nodes: forceGraph.nodes,
        simNodes: forceSimulation?.nodes() || [],
        getSource: (n) => ({ x: (n as any)._sx, y: (n as any)._sy }),
        getTarget: (n) => {
          if (n.fixed || forceManager.getSim() !== forceSimulation) return null;
          const sim = forceSimulation?.nodes() || [];
          const sn = sim.find((s: any) => s.id === n.id);
          return sn ? { x: sn.x, y: sn.y } : null;
        },
        duration: LAYOUT_ANIM_DURATION, // 900ms，匹配布局切换
        easing: EASING.smoothStep, // 比 easeInOutCubic 更柔和
        onFrame: () => { _skipDraw = false; draw(); },
        onComplete: () => {
          if (forceManager.getSim() !== forceSimulation) return;
          for (const node of forceGraph.nodes) if (!node.fixed) { node.fx = null; node.fy = null; }
          for (const node of forceSimulation?.nodes() ?? []) if (!node.fixed) { node.fx = null; node.fy = null; }
          // 恢复集合显示状态
          for (const gs of forceGroups) {
            const g = forceGraph.groups.find(g => g.id === gs.id);
            if (g) { g.displayMode = gs.mode as any; g.nodeColorMode = gs.nodeColorMode as any; g.nodeColor = gs.nodeColor; }
          }
          draw();
        },
      });
    } else if (mode === 'tree') {
      applyTreeLayoutV3(targetRuntime);
    } else if (mode === 'radial') {
      const radialGraph = graph;
      const radialManager = simManager;
      for (const n of graph.nodes) { (n as any)._sx = n.x; (n as any)._sy = n.y; }
      const radialProjection = getStructureProjection(graph);
      computeRadialLayout(radialProjection.nodes, radialProjection.edges);
      for (const n of radialProjection.nodes) { (n as any)._tx = n.x; (n as any)._ty = n.y; }
      for (const n of graph.nodes) { n.x = (n as any)._sx; n.y = (n as any)._sy; }
      simManager.initSim();
      const aSim = simManager.getSim();
      if (aSim) (aSim as any)._animating = true;
      currentAnimationCancel = startNodeAnimation({
        nodes: graph.nodes,
        simNodes: aSim?.nodes() || [],
        getTarget: (n) => {
          const tx = (n as any)._tx, ty = (n as any)._ty;
          return (tx != null) ? { x: tx, y: ty } : null;
        },
        duration: 600,
        easing: EASING.smoothStep,
        onFrame: () => { if (sharedState.directDraw) sharedState.directDraw(); else draw(); },
        onComplete: () => {
          for (const n of radialGraph.nodes) { delete (n as any)._sx; delete (n as any)._sy; delete (n as any)._tx; delete (n as any)._ty; n.fx = null; n.fy = null; }
          // 动画期间节点或结构可能已变化 → 用当前投影重算，保证数据一致
          const currentProjection = getStructureProjection(radialGraph);
          computeRadialLayout(currentProjection.nodes, currentProjection.edges);
          radialManager.initSim();
          const s2 = radialManager.getSim();
          if (s2) (s2 as any)._animating = false;
          radialManager.setStaticMode(true);
          radialManager.initStatic();
          if (paneIndex === PANE_LEFT) startStarLoop();
          draw();
        },
      });
    } else if (mode === 'cardgrid') {
      activateCardMode('components');
    } else if (mode === 'category') {
      activateCardMode('groups');
    } else if (mode === 'fullcat') {
      activateCardMode('groups', true);
    } else {
      // 自定义布局
      const l = readSavedLayouts(targetRuntime.fileName).find(x => x.name === mode);
      if (l) {
        for (const n of graph.nodes) { n.fixed = false; n.fx = null; n.fy = null; }
        for (const sn of l.nodes) { const n = graph.nodes.find(n => n.id === sn.id); if (n) { n.x = sn.x; n.y = sn.y; n.fx = sn.fx; n.fy = sn.fy; n.fixed = sn.fixed; } }
        for (const gm of l.groupModes) { const g = graph.groups.find(g => g.id === gm.id); if (g) g.displayMode = gm.mode as any; }
        simManager.initSim(); draw();
      }
    }
  }, paneIndex);

  let previousViewPane: PaneState | undefined;
  let previousViewMode = '';
  const renderModeBar = () => {
    const pane = focusedPaneState();
    const runtime = paneRuntime(pane);
    const fileName = runtime.fileName;
    const destination = adapter;
    const load = paneGraphLoads.get(pane);
    const isCurrent = () => adapter === destination && paneRuntime(pane) === runtime
      && runtime.fileName === fileName && paneGraphLoads.get(pane) === load;
    const mode = pane.activeMode;
    const model = runtime.graph;
    const layouts = readSavedLayouts(fileName);
    const focusedControl = document.activeElement instanceof HTMLButtonElement && layoutPopover.contains(document.activeElement)
      ? document.activeElement.dataset.viewAction : undefined;
    modeRow.innerHTML = '';
    alternateModeRow.innerHTML = '';
    formRow.innerHTML = '';
    viewToolsRow.innerHTML = '';
    semanticLegend.innerHTML = '';
    const modeNames: Record<string, string> = {
      auto: '自动整理',
      force: '自由布局',
      tree: '树形观察',
      radial: '星型观察',
      category: '分组观察',
      fullcat: '完整分组观察',
      cardgrid: '卡片平铺',
    };
    const activeViewName = modeNames[mode] || mode || '自动整理';
    viewAlternativesSummary.textContent = mode === 'auto'
      ? '其他观察方式'
      : `其他观察方式 · ${activeViewName}`;
    if (previousViewPane !== pane || previousViewMode !== mode) viewAlternatives.open = mode !== 'auto';
    previousViewPane = pane;
    previousViewMode = mode;
    const viewButton = (label: string, action: () => void, pressed?: boolean, key = label) => {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'fg-mode-pill' + (pressed ? ' is-active' : '');
      pill.textContent = label;
      pill.dataset.viewAction = key;
      if (pressed !== undefined) pill.setAttribute('aria-pressed', String(pressed));
      pill.onclick = () => {
        if (!isCurrent() || focusedInteractionBlocked('调整视图')) return;
        action();
      };
      return pill;
    };
    const layoutButton = (label: string, option: string) => {
      const paused = mode === option && option === 'force' && Boolean(model.settings?.forceLayoutPaused);
      return viewButton(paused ? '继续力导向' : label, () => {
        if (pane.activeMode !== option || paused) applyLayoutMode(option, true, pane.index);
      }, mode === option, `layout:${option}`);
    };
    const automaticPill = layoutButton('自动整理', 'auto');
    automaticPill.classList.add('fg-semantic-auto-pill');
    modeRow.appendChild(automaticPill);
    updateSemanticModeLabel();
    alternateModeRow.append(
      layoutButton('自由（力导向）', 'force'),
      layoutButton('树形', 'tree'),
      layoutButton('星型', 'radial'),
      layoutButton('分组', 'category'),
      layoutButton('完整分组', 'fullcat'),
      layoutButton('卡片平铺', 'cardgrid'),
    );
    if (mode === 'radial' && pane.index === PANE_LEFT) {
      alternateModeRow.appendChild(viewButton('星型旋转', () => {
        starRotateMode = !starRotateMode;
        scheduleSaveForRuntime(runtime, collectSettings());
        _starLastFrameTime = performance.now();
        renderModeBar();
      }, starRotateMode));
    }
    const fitAction = viewButton('全览', () => {
      layoutDetails.open = false;
      fitFocusedPane();
    });
    fitAction.title = '显示所有节点 (F)';
    fitAction.dataset.mobileDuplicate = 'true';
    viewToolsRow.appendChild(fitAction);
    const overviewAction = viewButton('全局视图', () => {
      layoutDetails.open = false;
      toggleOverview(layoutSum);
    }, overview.open, 'canvas-overview');
    overviewAction.setAttribute('aria-controls', overview.element.id);
    viewToolsRow.appendChild(overviewAction);
    if (canUseWordSea(pane)) {
      const seaState = wordSeaSettings.get(pane);
      const seaEnabled = seaState?.graph === model && seaState.enabled;
      viewToolsRow.appendChild(viewButton('词海', () => {
        toggleWordSea(pane);
        refreshOpenViewMenu();
      }, seaEnabled, 'word-sea'));
      if (seaEnabled) {
        viewToolsRow.appendChild(viewButton('随节点联网', () => { void toggleWordSeaFollow(pane); },
          seaState?.followMode === 'node', 'word-sea-follow'));
        viewToolsRow.appendChild(viewButton('自动联想', () => { void toggleWordSeaFollow(pane, 'context'); },
          seaState?.followMode === 'context', 'word-sea-context'));
        viewToolsRow.appendChild(viewButton('联网找词', () => { layoutDetails.open = false; void searchWordSea(pane); },
          undefined, 'word-sea-search'));
        if (seaState?.online.length) viewToolsRow.appendChild(viewButton('清除联网词条', () => {
          seaState.request?.abort();
          seaState.request = undefined;
          seaState.topic = undefined;
          seaState.online = [];
          syncWordSea(true);
          refreshOpenViewMenu();
        }, undefined, 'word-sea-clear'));
      }
    }
    if (model.settings?.sourceMode !== 'vault-readonly') {
      const textViewPill = viewButton('文字编辑', async () => {
        if (markdownSourceEditor?.isOpen()) {
          if (!await markdownSourceEditor.requestClose() || !isCurrent() || focusedPaneState() !== pane
            || focusedInteractionBlocked('打开文字编辑')) return;
        }
        mountTextEditor(pane);
        const editor = textEditors.get(pane);
        editor?.enter();
        if (editor?.isActive()) layoutDetails.open = false;
      });
      textViewPill.classList.add('fg-text-view-entry');
      textViewPill.title = '在当前窗格中以文字编辑整张图';
      viewToolsRow.appendChild(textViewPill);
    } else if (vaultPathFromTabId(fileName) && vaultIndex && desktopApi?.writeFile) {
      const note = model.nodes[0];
      if (note?.sourceRef?.kind === 'markdown') {
        viewToolsRow.appendChild(viewButton('编辑 Markdown', async () => {
          if (await openMarkdownSourceEditor(pane, note)) layoutDetails.open = false;
        }));
      }
    }
    const snapToggle = document.createElement('button');
    snapToggle.type = 'button';
    snapToggle.className = 'fg-mode-pill fg-grid-snap-control';
    snapToggle.dataset.viewAction = 'grid-snap';
    const fixedViewToggle = document.createElement('button');
    fixedViewToggle.type = 'button';
    fixedViewToggle.className = 'fg-mode-pill fg-fixed-view-control';
    fixedViewToggle.dataset.viewAction = 'fixed-node-style';
    const syncCanvasViewControls = () => {
      const snapMode = pane.gridSnapEnabled ? '全部' : pane.partialGridSnap ? '固定' : '关';
      snapToggle.textContent = `格点 · ${snapMode}`;
      snapToggle.title = pane.gridSnapEnabled ? '所有节点吸附到网格'
        : pane.partialGridSnap ? '仅固定节点吸附到网格' : '格点吸附已关闭';
      snapToggle.classList.toggle('is-active', pane.gridSnapEnabled || pane.partialGridSnap);
      fixedViewToggle.textContent = pane.fixedHollow ? '固定 · 镂空' : '固定 · 实心';
      fixedViewToggle.title = '切换固定节点的显示样式';
    };
    syncCanvasViewControls();
    snapToggle.onclick = () => {
      if (!isCurrent() || focusedInteractionBlocked('调整视图')) return;
      cycleGridSnapForPane(pane);
      syncCanvasViewControls();
    };
    fixedViewToggle.onclick = () => {
      if (!isCurrent() || focusedInteractionBlocked('调整视图')) return;
      const hollow = !pane.fixedHollow;
      for (const owner of allPaneOwners()) {
        if (paneRuntime(owner) === runtime) owner.fixedHollow = hollow;
      }
      scheduleSaveForRuntime(runtime, pane.index === PANE_LEFT ? collectSettings() : collectPaneSettings(pane));
      syncCanvasViewControls();
      draw();
    };
    viewToolsRow.append(snapToggle, fixedViewToggle);
    for (const layout of layouts) {
      const pill = layoutButton(layout.name, layout.name);
      bindContextMenuTrigger(pill, (x, y) => {
        const { left, top } = appShell.getBoundingClientRect();
        showActionWheel(appShell, x - left, y - top, [
          { label: '重命名', icon: 'edit', action: async () => {
            const name = (await safePrompt('排布名称', layout.name))?.trim();
            if (!name || !isCurrent() || name === layout.name) return;
            const latest = readSavedLayouts(fileName);
            const original = latest.find(item => item.name === layout.name);
            if (!original) return;
            if (Object.prototype.hasOwnProperty.call(modeNames, name) || latest.some(item => item.name === name)) {
              showToast('这个排布名称已在使用', 'warning');
              return;
            }
            original.name = name;
            writeSavedLayouts(fileName, latest);
            for (const owner of allPaneOwners()) {
              if (paneRuntime(owner) !== runtime || owner.activeMode !== layout.name) continue;
              owner.activeMode = name;
              scheduleSaveForRuntime(runtime, owner.index === PANE_LEFT ? collectSettings() : collectPaneSettings(owner));
            }
            renderModeBar();
          } },
          { label: '删除', icon: 'delete', destructive: true, action: async () => {
            if (!await confirmAction('删除「' + layout.name + '」？') || !isCurrent()) return;
            writeSavedLayouts(fileName, readSavedLayouts(fileName).filter(item => item.name !== layout.name));
            for (const owner of allPaneOwners()) {
              if (paneRuntime(owner) === runtime && owner.activeMode === layout.name) applyLayoutMode('auto', true, owner.index);
            }
            renderModeBar();
          } },
        ], { label: '排布操作', returnFocus: pill, clearSelection: false });
      });
      alternateModeRow.appendChild(pill);
    }

    const saveLayoutButton = viewButton('+ 保存当前排布', async () => {
      const current = readSavedLayouts(fileName).find(layout => layout.name === pane.activeMode);
      const name = current?.name ?? (await safePrompt('排布名称'))?.trim();
      if (!name || !isCurrent()) return;
      if (Object.prototype.hasOwnProperty.call(modeNames, name)) {
        showToast('这个排布名称已在使用', 'warning');
        return;
      }
      let latest = readSavedLayouts(fileName);
      if (!current && latest.some(layout => layout.name === name)) {
        if (!await confirmAction('覆盖「' + name + '」？') || !isCurrent()) return;
        latest = readSavedLayouts(fileName);
      }
      const visible: GraphData['nodes'] = pane.simManager?.getSim()?.nodes() ?? [];
      const byId = new Map(visible.map(node => [node.id, node]));
      const saved: SavedLayout = {
        name,
        nodes: model.nodes.map(node => {
          const position = byId.get(node.id) ?? node;
          return { id: node.id, x: position.x, y: position.y, fx: node.fx ?? null, fy: node.fy ?? null, fixed: !!node.fixed };
        }),
        groupModes: model.groups.map(group => ({ id: group.id, mode: group.displayMode })),
      };
      const index = latest.findIndex(layout => layout.name === name);
      if (index === -1) latest.push(saved);
      else latest[index] = saved;
      writeSavedLayouts(fileName, latest);
      renderModeBar();
    });
    saveLayoutButton.title = '把当前节点位置保存为一种观察方式';
    alternateModeRow.appendChild(saveLayoutButton);

    const density = model.settings?.semanticCardDensity ?? DEFAULT_SEMANTIC_CARD_DENSITY;
    const formLabel = document.createElement('span');
    formLabel.textContent = '信息粒度';
    formLabel.title = '自动整理中，内容以卡片或节点呈现的密度';
    formLabel.style.cssText = 'font-size:var(--fg-font-xs,.72em);opacity:.58;margin-right:2px;white-space:nowrap;';
    formRow.appendChild(formLabel);
    const densityChoices = [
      { value: 'nodes', label: '节点', title: '显示节点与明确连线，保持简洁的网络图' },
      { value: 'full', label: '阅读', title: '尽可能全部展开为卡片' },
      { value: 'mixed', label: '自适应', title: '根据缩放、焦点、关系和画面空间自动分配卡片' },
    ] as const;
    for (const choice of densityChoices) {
      const active = density === choice.value;
      const pill = viewButton(choice.label, () => {
        if (active) return;
        model.settings = {
          ...(model.settings ?? DEFAULT_SETTINGS),
          semanticCardDensity: choice.value,
          semanticLayoutMemory: undefined,
        };
        pane.semanticLensState = null;
        scheduleSaveForRuntime(runtime, pane.index === PANE_LEFT ? collectSettings() : collectPaneSettings(pane));
        if (pane.activeMode === 'auto') applySemanticPositions(pane, true, { fitAfter: true });
        renderModeBar();
      }, active);
      pill.classList.add('fg-semantic-form-pill');
      pill.title = choice.title;
      formRow.appendChild(pill);
    }


    const legendEntries = [
      { text: '⌒ 明确', title: '用户创建的明确关系：稳定浅弧，不暗示方向' },
      { text: '↗ 引用', title: '来自 Obsidian 原文的双链、嵌入与反向链接' },
      { text: '⌁ 方向', title: '箭头、因果、依赖或先后关系：弧线与方向记号' },
      { text: '└ 结构', title: '层级、包含或归属关系：骨架式曲线' },
      { text: '┄ 文字线索', title: '本机文字匹配得到的共同词语：在阅读、自适应或局部上下文中显示' },
      { text: '□ 待办', title: '文字看起来像待办或提醒' },
      { text: '◎ 问题', title: '文字看起来像一个问题' },
      { text: '● 摘要隐藏', title: '可能包含密码或密钥，自动排布时跳过文字匹配' },
    ];
    formRow.style.display = mode === 'auto' ? 'flex' : 'none';
    semanticLegendDetails.style.display = mode === 'auto' ? 'block' : 'none';
    for (const entry of legendEntries) {
      const item = document.createElement('span');
      item.textContent = entry.text;
      item.title = entry.title;
      item.style.whiteSpace = 'nowrap';
      semanticLegend.appendChild(item);
    }
    if (focusedControl && layoutDetails.open && document.activeElement === document.body) {
      const replacement = [...layoutPopover.querySelectorAll<HTMLButtonElement>('button[data-view-action]')]
        .find(button => button.dataset.viewAction === focusedControl && button.getClientRects().length);
      (replacement ?? layoutSum).focus({ preventScroll: true });
    }
  };
  refreshOpenViewMenu = () => { if (layoutDetails.open) renderModeBar(); };
  renderModeBar();

  controlsDiv.appendChild(backupActions);

  setupGroupSearch(groupInput, groupDropdown, () => {
    const targetPane = focusedPaneState();
    const targetGraph = paneRuntimeGraph(targetPane);
    if (canMutateCanvasPane(targetPane)) syncStructureCollections(targetGraph);
    const groups = targetGraph.groups;
    const isCurrent = () => allPaneOwners().includes(targetPane) && focusedPaneState() === targetPane
      && paneRuntimeGraph(targetPane) === targetGraph && targetGraph.groups === groups;
    return {
      groups, isCurrent, canCreate: () => isCurrent() && canMutateCanvasPane(targetPane),
      open: group => {
        if (!isCurrent() || !groups.includes(group)) return;
        controlsDetails.open = false; fillGroup(group.id);
      },
      create: label => {
        if (!isCurrent() || !canMutateCanvasPane(targetPane) || groups.some(group => group.label === label)) return;
        const color = '#' + getAccentColorsForTheme(targetPane.graphTheme).accent.toString(16).padStart(6, '0');
        const newGroup = { id: createGroupId(groups), label, color, borderColor: color,
          opacity: 0.15, displayMode: 'rect', nodeColorMode: 'off' };
        const runtime = targetPane.index === PANE_LEFT ? primaryRuntime : targetPane.runtime;
        runtime.undoManager.pushSnapshot(targetGraph); groups.push(newGroup);
        scheduleSaveForRuntime(runtime); controlsDetails.open = false; fillGroup(newGroup.id); draw();
      },
    };
  });

  // --- 缩放/平移由 pixi-viewport 处理 ---

  // --- 右键菜单 ---
  const graphTabLabel = (tabId: string): string => vaultDisplayName(tabId).replace(/\.json$/i, '') || '未命名图';

  const referenceDestinationTabs = (sourcePane: PaneState): string[] => {
    const paneTabs = sourcePane.index === PANE_LEFT ? openTabs : sourcePane.openTabs;
    const journeyStack = referenceJourneys.get(sourcePane.index) || [];
    const journeyOrigin = journeyStack[journeyStack.length - 1]?.originTab;
    const current = paneLoadedTab(sourcePane);
    return [...new Set([
      ...(!isVaultLocationTabId(current) ? [current] : []),
      ...(journeyOrigin ? [journeyOrigin] : []),
      ...[...paneTabs].reverse(),
      ..._flatTreePaths,
    ])].filter(tab => tab && !isVaultLocationTabId(tab) && !isBuiltin(tab));
  };

  const resourceReferencePreviewCache = new Map<string, Promise<string>>();
  const vaultReadPermissionCache = new Map<string, Promise<boolean>>();
  const referencePreviewHydrations = new WeakMap<object, Promise<boolean>>();

  const graphReferenceCardSummary = (target: GraphData): string => {
    const labels = (target.nodes || []).slice(0, 7)
      .map((candidate: any) => String(candidate.label || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const counts = `${target.nodes?.length || 0} 个节点 · ${target.edges?.length || 0} 条线`;
    return labels.length > 0 ? `${counts} · ${labels.join(' · ')}` : counts;
  };

  const unavailableReferenceCardPreview = (reference: ResourceReference): string => {
    if (reference.kind === 'markdown') return '暂时无法读取笔记摘要 · 双击阅读';
    if (reference.kind === 'graph') return '暂时无法读取图空间摘要 · 双击进入';
    return vaultIndex ? resourceReferenceCardFallback(reference, vaultIndex) : '引用内容暂时不可用';
  };

  const ensureVaultReadPermission = (rootPath: string): Promise<boolean> => {
    const cached = vaultReadPermissionCache.get(rootPath);
    if (cached) return cached;
    const ea = (window as any).electronAPI;
    const request = Promise.resolve(ea?.addAllowedDir ? ea.addAllowedDir(rootPath) : { ok: true })
      .then((result: any) => result?.error == null)
      .catch(() => false);
    vaultReadPermissionCache.set(rootPath, request);
    return request;
  };

  const readVaultTextForPreview = async (relativePath: string): Promise<string | null> => {
    if (mountedSAFVault) return safReadFile(relativePath).catch(() => null);
    const ea = (window as any).electronAPI;
    const rootPath = vaultIndex?.rootPath || fileSystemMountPath;
    if (!ea?.readFile || !rootPath || !await ensureVaultReadPermission(rootPath)) return null;
    const raw = await ea.readFile(joinVaultPath(rootPath, relativePath));
    return typeof raw === 'string' ? raw : null;
  };

  const vaultMarkdownReaderLinks = (pane: PaneState, path: string): VaultMarkdownReaderLinks | undefined => {
    const index = vaultIndex;
    const sourcePath = normalizeVaultPath(path);
    if (!index?.isObsidianVault || !canReadMarkdownSource() || !index.notes.some(note => note.path === sourcePath)) return;
    const root = index.rootPath, scope = mountedStorageScope, mounted = mountedSAFVault;
    const sourceAdapter = adapter, file = paneLoadedTab(pane), runtime = paneRuntime(pane);
    const owner = panePixi(pane), load = paneGraphLoads.get(pane);
    const isCurrent = () => vaultIndex?.isObsidianVault === true && vaultIndex.rootPath === root
      && mountedStorageScope === scope && mountedSAFVault === mounted && adapter === sourceAdapter && !mountWritesPaused
      && allPaneOwners().includes(pane) && panePixi(pane) === owner && paneLoadedTab(pane) === file
      && paneRuntime(pane) === runtime && paneGraphLoads.get(pane) === load;
    return {
      sourcePath, isCurrent,
      async read(from, href) {
        if (!isCurrent() || !vaultIndex) return null;
        const resolved = resolveVaultMarkdownLink(vaultIndex, from, href);
        if (!resolved) return null;
        const { note, fragment } = resolved;
        const markdown = await readVaultTextForPreview(note.path);
        if (markdown === null || !isCurrent() || !vaultIndex) return null;
        const current = resolveVaultMarkdownLink(vaultIndex, from, href)?.note;
        if (current?.path !== note.path || current.fileId !== note.fileId) return null;
        return { path: note.path, title: note.name.replace(/\.(?:md|markdown)$/i, ''), markdown, fragment,
          resolveImage: vaultMarkdownImageResolverForNote(note.path) };
      },
    };
  };

  const readMarkdownEditorSource = async (target: MarkdownSourceTarget): Promise<string> => {
    if (mountedSAFVault) {
      const raw = await safReadFile(target.path);
      if (typeof raw !== 'string') throw new Error(`找不到原文 · ${target.path}`);
      return raw;
    }
    const ea = (window as any).electronAPI;
    const rootPath = vaultIndex?.rootPath || fileSystemMountPath;
    if (!ea?.readFile || !rootPath || !await ensureVaultReadPermission(rootPath)) {
      throw new Error('Vault 目录尚未获得读取权限');
    }
    const raw = await ea.readFile(target.absolutePath);
    if (typeof raw !== 'string') throw new Error(`找不到原文 · ${target.path}`);
    return raw;
  };

  const markdownEditorOrigins = new WeakMap<MarkdownSourceTarget, { pane: PaneState; adapter: FileAdapter }>();
  const canReadMarkdownSource = () => Boolean(mountedSAFVault || (window as any).electronAPI?.readFile);
  const edgeEvidenceDialog = createEdgeEvidenceDialog(appShell);

  function lookupMarkdownReferences(target: MarkdownSourceTarget, markdown: string, selection: MarkdownSelection,
    publish: (results: MarkdownReferenceResults) => void) {
    const destination = adapter, root = vaultIndex?.rootPath;
    if (!root || !vaultIndex?.isObsidianVault || mountWritesPaused || vaultResourceForPath(target.path)?.kind !== 'markdown') return;
    const index = getWorkspaceSearchIndex();
    const match = createEvidenceSelectionMatcher(target.path, markdown, selection);
    let listing = true, active = true, frame = 0;
    const queueResults = () => {
      if (frame || !active) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const vault = vaultIndex;
        if (adapter !== destination || !vault?.isObsidianVault || vault.rootPath !== root || mountWritesPaused
          || vaultResourceForPath(target.path)?.kind !== 'markdown') {
          publish({ groups: [], indexing: false, unreadable: 0, unavailable: true });
          return;
        }
        const groups = index.findEvidence(reference => match(vault, reference));
        publish({ groups, indexing: listing || index.indexing, unreadable: index.unreadableCount });
      });
    };
    const unsubscribe = index.subscribe(queueResults);
    void refreshFileTree().catch(reportWorkbenchActionError).finally(() => {
      listing = false;
      queueResults();
    });
    return () => {
      active = false;
      unsubscribe();
      if (frame) cancelAnimationFrame(frame);
    };
  }

  const bindEvidenceEdge = (pane: PaneState, edge: GraphEdge) => {
    const runtime = paneRuntime(pane), destination = runtime.graph, view = scopedPaneGraph(pane);
    const file = runtime.fileName, scope = mountedStorageScope, originAdapter = adapter;
    const source = edgeEndpoint(edge.source), target = edgeEndpoint(edge.target);
    const label = String(edge.label ?? ''), arrow = edge.arrow;
    const relation = typeof source === 'string' && collectNodeRelations(destination, source)?.rows.find(row => row.edge === edge);
    if (!relation || !file || isBuiltin(paneLoadedTab(pane))) return null;
    const endpoints = `${relation.source} ${relation.directed ? '→' : '—'} ${relation.target}`;
    const description = endpoints + (relation.label ? ` · ${relation.label}` : '')
      + (relation.duplicate ? ` · 第 ${relation.duplicate} 条` : '');
    const currentIndex = (): number | null => {
      if (mountWritesPaused || adapter !== originAdapter || scope !== mountedStorageScope
        || !canMutateCanvasPane(pane) || paneRuntime(pane) !== runtime || runtime.fileName !== file
        || runtime.graph !== destination || scopedPaneGraph(pane) !== view || runtime.fileOperationActive || runtime.externalConflict
        || edge._dyingAt || edgeEndpoint(edge.source) !== source || edgeEndpoint(edge.target) !== target
        || String(edge.label ?? '') !== label || edge.arrow !== arrow) return null;
      const index = view.edges.indexOf(edge);
      const original = index < 0 ? null : originalEdgeIndexForPane(pane, index);
      return original !== null && destination.edges[original] === edge ? index : null;
    };
    if (currentIndex() === null) return null;
    return { pane, runtime, edge, description, currentIndex };
  };
  type EvidenceEdgeBinding = NonNullable<ReturnType<typeof bindEvidenceEdge>>;
  const edgeEvidenceCaptures = new WeakMap<MarkdownSourceTarget, { binding: EvidenceEdgeBinding; vaultRoot: string }>();
  let edgeEvidenceReviewRequest = 0;

  const selectEvidenceEdge = (binding: EvidenceEdgeBinding): boolean => {
    const { pane } = binding;
    const index = binding.currentIndex();
    if (index === null) return false;
    if (focusedPaneState() !== pane) switchFocusedPane(pane.index);
    clearEd();
    pane.selNode = pane.selGroup = null;
    pane.selEdge = index;
    syncFocusedCommands();
    draw();
    return true;
  };

  const evidenceReaderPane = (pane: PaneState, path: string) => {
    const companions = splitActive ? allPaneOwners().filter(owner => owner !== pane) : [];
    return companions.find(owner => paneLoadedTab(owner) === vaultTabId(path))
      ?? companions.find(owner => owner.canvasContainer.clientWidth >= 250) ?? pane;
  };

  const openEdgeEvidenceCapture = async (binding: EvidenceEdgeBinding) => {
    if (markdownReferenceVisit) { showToast('先回到正在读的原文'); return; }
    const index = vaultIndex, editor = markdownSourceEditor;
    if (!index?.isObsidianVault || !index.notes.length || !canReadMarkdownSource() || !editor) return;
    ++edgeEvidenceReviewRequest;
    if (editor.isOpen() && !await editor.requestClose()) return;
    if (vaultIndex?.rootPath !== index.rootPath || !selectEvidenceEdge(binding)) return;
    const note = await edgeEvidenceDialog.pick(binding.description, index.notes);
    if (!note) return;
    if (binding.currentIndex() === null || vaultIndex?.rootPath !== index.rootPath
      || vaultResourceForPath(note.path)?.kind !== 'markdown') {
      showToast('连线或原文已变化，请重新选择', 'warning');
      return;
    }
    const { pane } = binding;
    const readerPane = evidenceReaderPane(pane, note.path);
    const target: MarkdownSourceTarget = {
      path: normalizeVaultPath(note.path),
      absolutePath: joinVaultPath(index.rootPath, note.path),
      title: note.title || note.name.replace(/\.md$/i, ''),
      editable: false,
      captureFor: binding.description,
      returnLabel: '返回连线',
      returnToExcerpt: () => { if (selectEvidenceEdge(binding)) focusPaneCanvas(pane); },
    };
    edgeEvidenceCaptures.set(target, { binding, vaultRoot: index.rootPath });
    markdownEditorOrigins.set(target, { pane: readerPane, adapter });
    const opened = await openTrackedMarkdownSource(editor, target);
    if (opened && focusedPaneIndex !== readerPane.index && allPaneOwners().includes(readerPane)) switchFocusedPane(readerPane.index);
  };

  const evidenceVault = (reference: EdgeEvidence) =>
    vaultIndex?.isObsidianVault && canReadMarkdownSource() && markdownExcerptVaultKey(vaultIndex.rootPath) === reference.excerptVault
      ? vaultIndex : null;

  function rememberEvidenceReviewLocation(binding: EvidenceEdgeBinding, reference: EdgeEvidence, path: string, next: MarkdownExcerpt) {
    const current = evidenceVault(reference);
    const resource = current && vaultResourceForPath(path);
    if (!resource || resource.kind !== 'markdown' || binding.currentIndex() === null) {
      showToast('连线或原文已变化，暂时无法记住新位置', 'warning');
      return false;
    }
    const previous = reference.sourceLocation;
    if (previous?.path === path && previous.excerpt.from === next.from && previous.excerpt.text === next.text
      && previous.excerpt.before === next.before && previous.excerpt.after === next.after
      && previous.excerpt.line === next.line && previous.excerpt.headingPath === next.headingPath
      && previous.fingerprint?.size === resource.size && previous.fingerprint.mtime === resource.mtime) return true;
    binding.runtime.undoManager.pushSnapshot(binding.runtime.graph);
    reference.sourceLocation = { path, excerpt: next, fingerprint: { size: resource.size, mtime: resource.mtime } };
    scheduleSaveForRuntime(binding.runtime);
    return true;
  }

  type EvidenceComparison = {
    adapter: FileAdapter;
    sides: readonly { pane: PaneState; load: symbol | undefined; file: string }[];
    temporarySplit: boolean;
    binding: EvidenceEdgeBinding;
    left: EdgeEvidence;
    originFile: string;
    originLoad: symbol | undefined;
    originView?: OverviewView;
    originLine: ReturnType<typeof captureEvidenceLine>;
  };
  let evidenceComparison: EvidenceComparison | undefined;
  let evidenceReaders: { element: HTMLElement; editors: readonly [MarkdownSourceEditor, MarkdownSourceEditor] } | undefined;

  type MarkdownReferenceVisit = {
    adapter: FileAdapter;
    editor: MarkdownSourceEditor;
    target: MarkdownSourceTarget;
    sourcePane: PaneState;
    comparison?: EvidenceComparison;
    resume: () => void;
    ratios: number[];
    temporary?: PaneState;
    prior?: { pane: PaneState; file: string; load: symbol | undefined; view: OverviewView;
      revision: number; node: PaneState['selNode']; edge: PaneState['selEdge']; group: PaneState['selGroup'] };
  };
  const referenceReturn = document.createElement('button');
  referenceReturn.type = 'button';
  referenceReturn.className = 'fg-action fg-shell-control ns-md-reference-return';
  referenceReturn.textContent = '← 返回原文';
  referenceReturn.title = '返回原文选区 (Esc)';
  referenceReturn.setAttribute('aria-label', '返回原文选区');
  referenceReturn.hidden = true;
  referenceReturn.onclick = () => { void returnFromMarkdownReference().catch(reportWorkbenchActionError); };
  editorNavigation.append(referenceReturn);

  function restoreMarkdownReference(visit: MarkdownReferenceVisit) {
    if (markdownReferenceVisit !== visit) return;
    const sameWorkspace = visit.adapter === adapter && !mountWritesPaused;
    const sourcePanePresent = sameWorkspace && allPaneOwners().includes(visit.sourcePane);
    if (sourcePanePresent) switchFocusedPane(visit.sourcePane.index);
    dualPane.showOnlyPane();
    const temporaryIndex = visit.temporary ? extraPanes.indexOf(visit.temporary) : -1;
    if (sameWorkspace && splitActive && temporaryIndex >= 0) {
      removeSplitPane(temporaryIndex);
      dualPane.restoreSplitRatios(visit.ratios);
    }
    const prior = visit.prior;
    if (sameWorkspace && prior && allPaneOwners().includes(prior.pane) && prior.file === paneLoadedTab(prior.pane)
      && prior.load === paneGraphLoads.get(prior.pane)) {
      const layers = panePixi(prior.pane);
      if (layers) {
        resizeGraphCanvas(layers, prior.pane.canvasContainer);
        layers.viewport.plugins.remove('animate');
        layers.viewport.plugins.get('decelerate')?.reset();
        layers.viewport.scale.set(prior.view.scale);
        layers.viewport.moveCenter(prior.view.centerX, prior.view.centerY);
        saveSpaceViewportForPane(prior.pane);
      }
      if (prior.revision === paneRuntime(prior.pane).changeRevision) {
        prior.pane.selNode = prior.node;
        prior.pane.selEdge = prior.edge;
        prior.pane.selGroup = prior.group;
      }
    }
    markdownReferenceVisit = undefined;
    referenceReturn.hidden = true;
    appShell.classList.remove('is-following-markdown-reference');
    if (!sameWorkspace) visit.editor.closeNow();
    appShell.classList.toggle('is-markdown-editor-open', Boolean(markdownSourceEditor?.isOpen()));
    appShell.classList.toggle('is-reading-evidence-comparison', Boolean(visit.comparison && evidenceComparison === visit.comparison));
    syncSpaceNavigation();
    syncFocusedCommands();
    draw();
    if (sameWorkspace && visit.editor.hasTarget(visit.target)) requestAnimationFrame(visit.resume);
  }

  async function returnFromMarkdownReference() {
    const visit = markdownReferenceVisit;
    if (!visit) return true;
    if (splitPending || blockForTextDraft('返回原文')) return false;
    splitPending = referenceReturn.disabled = true;
    try {
      if (visit.adapter === adapter && visit.temporary && extraPanes.includes(visit.temporary)
        && !await saveRuntimeNow(visit.temporary.runtime, collectPaneSettings(visit.temporary))) return false;
      restoreMarkdownReference(visit);
      return true;
    } finally {
      splitPending = referenceReturn.disabled = false;
      syncSplitControls();
    }
  }

  async function openMarkdownReference(target: MarkdownSourceTarget, file: string, line: EvidenceSearchLine, current: () => boolean) {
    if (markdownReferenceVisit || splitPending || blockForTextDraft('查看原图连线')) return;
    const destination = adapter, comparison = evidenceComparison;
    const pairedIndex = comparison ? evidenceReaders?.editors.findIndex(editor => editor.hasTarget(target)) ?? -1 : -1;
    const editor = pairedIndex >= 0 ? evidenceReaders?.editors[pairedIndex] : markdownSourceEditor;
    const sourcePane = pairedIndex >= 0 ? comparison?.sides[pairedIndex]?.pane : markdownEditorOrigins.get(target)?.pane;
    const available = () => current() && adapter === destination && !mountWritesPaused && !workbenchHome.element.open
      && fileTreeAdapter === destination && _flatTreePaths.includes(file) && Boolean(editor?.hasTarget(target));
    if (!editor || !sourcePane || !available()) return '这个引用已不在当前工作区';
    const panes = allPaneOwners().filter(pane => pane.index === PANE_LEFT || splitActive);
    const existing = [sourcePane, ...panes].find(pane => panes.includes(pane) && paneLoadedTab(pane) === file
      && panePixi(pane) && !pane.structureView && !pane.localContext && !pane.textViewActive);
    const resumeSource = editor.rememberPosition();
    const resumeCompanion = pairedIndex >= 0 ? evidenceReaders?.editors[1 - pairedIndex]?.rememberPosition(false) : undefined;

    splitPending = true;
    syncSplitControls();
    let visit: MarkdownReferenceVisit | undefined;
    let reached = false;
    try {
      const prepared = existing ? undefined : await readGraphData(file);
      if (!available()) return;
      const graph = existing ? paneRuntimeGraph(existing) : prepared;
      if (!graph) return '暂时无法读取这张图';
      if (!resolveIndexedEvidenceLine(graph, line)) return '这条连线已变化，请重新查看引用清单';

      visit = { adapter: destination, editor, target, sourcePane, comparison, ratios: dualPane.readSplitRatios(),
        resume: () => { resumeCompanion?.(); resumeSource(); } };
      if (existing) {
        visit.prior = { pane: existing, file, load: paneGraphLoads.get(existing), view: readOverviewView(panePixi(existing)!),
          revision: paneRuntime(existing).changeRevision, node: existing.selNode, edge: existing.selEdge, group: existing.selGroup };
      }
      markdownReferenceVisit = visit;
      appShell.classList.add('is-following-markdown-reference');
      appShell.classList.remove('is-markdown-editor-open', 'is-reading-evidence-comparison');

      let pane = existing;
      if (!pane && splitActive) {
        const opening = addSplitPane(file, prepared ?? undefined, false);
        if (!opening) return '暂时无法打开原图';
        pane = visit.temporary = extraPanes[extraPanes.length - 1];
        await opening;
      } else if (!pane) {
        pane = visit.temporary = pane1;
        if (!await openFirstSplitPane(file, prepared ?? undefined, false)) return '暂时无法打开原图';
      }
      if (!available()) return;
      if (!pane || paneLoadedTab(pane) !== file) return '暂时无法打开原图';
      const layers = panePixi(pane), edge = resolveIndexedEvidenceLine(paneRuntimeGraph(pane), line);
      const binding = edge ? bindEvidenceEdge(pane, edge) : null;
      if (!layers || !binding) return '这条连线已变化，请重新查看引用清单';
      referenceReturn.hidden = false;
      switchFocusedPane(pane.index);
      dualPane.showOnlyPane(pane.canvasContainer);
      resizeGraphCanvas(layers, pane.canvasContainer);
      if (pane.layout.current instanceof SemanticLayoutController) pane.layout.current.flush();
      if (!selectEvidenceEdge(binding) || !frameMarkdownReferenceLine(pane, layers, binding.edge, line)) {
        return '这条连线当前折叠或隐藏在原图里';
      }
      draw();
      focusPaneCanvas(pane);
      reached = true;
    } finally {
      if (visit && !reached) restoreMarkdownReference(visit);
      splitPending = false;
      syncSplitControls();
    }
  }

  function frameMarkdownReferenceLine(pane: PaneState, layers: PixiLayers, edge: GraphEdge, line: EvidenceSearchLine) {
    const geometry = renderedEdgeForPane(pane, edge);
    const source = routeNodePosition(pane, line.sourceId), target = routeNodePosition(pane, line.targetId);
    if (!geometry || !source || !target) return false;
    const vertices = [...renderedRoutePoints(geometry)];
    const caption = geometry.captionPlacement?.bounds;
    if (caption) vertices.push({ x: caption.left, y: caption.top }, { x: caption.right, y: caption.bottom });
    const points = [source, target, ...vertices.map(point => ({ ...point, radius: 1, _semanticCard: { form: 'node' } }))];
    const { viewport } = layers, scale = viewport.scale.x;
    const insets = graphFramingInsets(layers.app.canvas.getBoundingClientRect());
    viewport.plugins.remove('animate');
    viewport.plugins.get('decelerate')?.reset();
    const fits = points.every(point => {
      const { x, y } = viewport.toScreen(point.x, point.y);
      const w = (point._semanticCard?.width / 2 || point.radius || 9) * scale;
      const h = (point._semanticCard?.height / 2 || point.radius || 9) * scale;
      return x - w >= insets.left + 14 && y - h >= insets.top + 14
        && x + w <= viewport.screenWidth - insets.right - 14 && y + h <= viewport.screenHeight - insets.bottom - 14;
    });
    if (!fits) fitPaneNodes(pane, points, 0);
    return true;
  }

  function evidenceReadersForSplit() {
    if (evidenceReaders) return evidenceReaders;
    const element = document.createElement('div');
    element.className = 'ns-edge-evidence-readers';
    element.hidden = true;
    appShell.append(element);
    const makeReader = (side: number) => createMarkdownSourceEditor(element, {
      readFile: readMarkdownEditorSource,
      imageResolver: target => vaultMarkdownImageResolverForNote(target.path, target.absolutePath),
      writeFile: async () => { throw new Error('依据阅读当前为只读'); },
      confirmDiscard: async () => false,
      createLiveInput: async (host, onInput, onSelection) =>
        (await import('./markdown-live-input')).createMarkdownLiveInput(host, onInput, onSelection),
      paneBounds: () => {
        const pane = evidenceComparison?.sides[side]?.pane;
        if (!pane) return null;
        const box = pane.canvasContainer.getBoundingClientRect();
        return { left: box.left - appShell.getBoundingClientRect().left, width: box.width };
      },
      excerptDestination: target => target.rememberExcerpt ? { label: '记住选区位置', place: target.rememberExcerpt } : null,
      lookupReferences: lookupMarkdownReferences,
      openReference: openMarkdownReference,
      notify: (message, type) => showToast(message, type),
    });
    const editors = [makeReader(0), makeReader(1)] as const;
    for (const [side, editor] of editors.entries()) editor.element.addEventListener('pointerdown', () => {
      const pane = evidenceComparison?.sides[side]?.pane;
      if (pane && focusedPaneState() !== pane) switchFocusedPane(pane.index);
    });
    return evidenceReaders = { element, editors };
  }

  function returnToEvidenceLine(comparison: EvidenceComparison, returnTo: 'line' | 'evidence') {
    const { pane, runtime } = comparison.binding;
    const current = comparison.adapter === adapter && !mountWritesPaused && paneRuntime(pane) === runtime
      && paneLoadedTab(pane) === comparison.originFile && paneGraphLoads.get(pane) === comparison.originLoad
      && (pane.index === PANE_LEFT || splitActive && extraPanes.includes(pane));
    const layers = current ? panePixi(pane) : null;
    if (!layers) {
      showToast('原图已切换，可以从主界面重新打开', 'warning');
      return;
    }
    if (focusedPaneState() !== pane) switchFocusedPane(pane.index);
    const edge = resolveEvidenceLine(runtime.graph.edges, comparison.originLine);
    const binding = edge ? bindEvidenceEdge(pane, edge) : null;
    const selected = binding && selectEvidenceEdge(binding);
    if (!selected) {
      clearEd();
      pane.selEdge = null;
      syncFocusedCommands();
    }
    const view = comparison.originView;
    if (view) {
      const { viewport } = layers;
      const { clientWidth, clientHeight } = pane.canvasContainer;
      if (viewport.screenWidth !== clientWidth || viewport.screenHeight !== clientHeight) resizeGraphCanvas(layers, pane.canvasContainer);
      viewport.plugins.remove('animate');
      viewport.plugins.get('decelerate')?.reset();
      viewport.scale.set(view.scale);
      viewport.moveCenter(view.centerX, view.centerY);
      saveSpaceViewportForPane(pane);
    }
    draw();
    focusPaneCanvas(pane);
    if (!binding || !selected || !renderedEdgeForPane(pane, binding.edge)) {
      showToast('已回到原图，原连线当前无法定位', 'warning');
    } else if (returnTo === 'evidence') {
      showEdgeEvidence(binding, findEvidenceReference(binding.edge, comparison.left));
    }
  }

  closeEvidenceComparison = returnTo => {
    const comparison = evidenceComparison;
    if (!comparison) return;
    evidenceComparison = undefined;
    if (evidenceReaders) {
      evidenceReaders.element.hidden = true;
      for (const reader of evidenceReaders.editors) reader.closeNow();
    }
    appShell.classList.remove('is-reading-evidence-comparison');
    const right = comparison.sides[1];
    if (comparison.temporarySplit && comparison.adapter === adapter && !mountWritesPaused && splitActive && extraPanes.length === 1
      && paneGraphLoads.get(right.pane) === right.load && paneLoadedTab(right.pane) === right.file) {
      removeSplitPane(0);
      persistTabs();
    }
    syncSplitControls();
    if (returnTo) returnToEvidenceLine(comparison, returnTo);
  };

  syncEvidenceComparison = () => {
    if (!evidenceReaders || !evidenceComparison) return;
    if (markdownReferenceVisit?.comparison === evidenceComparison) return;
    if (!splitActive || mountWritesPaused || evidenceComparison.adapter !== adapter
      || evidenceComparison.sides.some(({ pane, file, load }) => paneLoadedTab(pane) !== file || paneGraphLoads.get(pane) !== load)) {
      closeEvidenceComparison();
      return;
    }
    if (dualPane.isCompact && !evidenceComparison.sides.some(({ pane }) => pane.index === focusedPaneIndex)) {
      closeEvidenceComparison();
      return;
    }
    for (const [side, editor] of evidenceReaders.editors.entries()) {
      const offstage = dualPane.isCompact && evidenceComparison.sides[side].pane.index !== focusedPaneIndex;
      editor.element.inert = offstage;
      editor.element.toggleAttribute('data-offstage', offstage);
      editor.refreshPaneContext();
    }
  };
  focusEvidenceComparison = index => {
    if (markdownReferenceVisit) return false;
    const side = evidenceComparison?.sides.findIndex(({ pane }) => pane.index === index) ?? -1;
    if (!evidenceReaders || side < 0) return false;
    evidenceReaders.editors[side].focus();
    return true;
  };
  refreshComparedEvidence = async path => {
    const session = evidenceComparison;
    const readers = evidenceReaders?.editors.filter(editor => editor.activePath() === path) ?? [];
    if (!session || !readers.length) return;
    const content = await readVaultTextForPreview(path).catch(() => null);
    if (evidenceComparison === session) await Promise.all(readers.map(editor => editor.handleExternalChange(path, content ?? undefined)));
  };

  const openEdgeEvidenceComparison = async (binding: EvidenceEdgeBinding, pair: readonly [EdgeEvidence, EdgeEvidence], current: () => boolean) => {
    if (markdownReferenceVisit) return '先回到正在读的原文';
    const request = ++edgeEvidenceReviewRequest;
    const destination = adapter;
    const active = () => current() && destination === adapter && request === edgeEvidenceReviewRequest && binding.currentIndex() !== null
      && pair.every(reference => edgeEvidenceEntries(binding.edge).includes(reference) && Boolean(evidenceVault(reference)));
    const index = evidenceVault(pair[0]);
    if (!index || splitPending || !active() || blockForTextDraft('并排阅读依据')) return '当前无法打开这组原文';
    if (markdownSourceEditor?.isOpen() && !await markdownSourceEditor.requestClose()) return '请先处理正在编辑的原文';
    if (!active() || splitPending) return '连线或原文已变化，请重新选择';
    const originFile = paneLoadedTab(binding.pane), originLoad = paneGraphLoads.get(binding.pane);
    const originLayers = panePixi(binding.pane);
    const originView = originLayers ? readOverviewView(originLayers) : undefined;
    const originLine = captureEvidenceLine(binding.runtime.graph.edges, binding.edge, pair);

    async function loadSources(vault: VaultIndex) {
      const reads = new Map<string, Promise<string | null>>();
      return Promise.all(pair.map(async reference => {
        const location = edgeEvidenceLocation(reference);
        const note = resolveVaultExcerptNote(vault, reference.excerptVault, location);
        if (!note) return null;
        const path = normalizeVaultPath(note.path);
        let read = reads.get(path);
        if (!read) { read = readVaultTextForPreview(path).catch(() => null); reads.set(path, read); }
        const content = await read;
        return content === null ? null : { reference, location, note, path, content };
      }));
    }

    splitPending = true;
    syncSplitControls();
    let creatingSplit = false, complete = false;
    let session: EvidenceComparison | undefined;
    try {
      let sources = await loadSources(index);
      if (sources.some(source => !source) && active()) {
        await refreshVaultIndex();
        const latest = evidenceVault(pair[0]);
        if (latest && active()) sources = await loadSources(latest);
      }
      const [left, right] = sources;
      if (!active()) return '连线或原文已变化，请重新选择';
      if (!left || !right) return `找不到${left ? '右侧' : '左侧'}原文 · ${edgeEvidenceLocation(left ? pair[1] : pair[0]).path}`;
      closeEvidenceComparison();
      const fileName = binding.runtime.fileName;
      if (!splitActive) {
        creatingSplit = true;
        if (!await openFirstSplitPane(fileName, undefined, false)) return '暂时无法打开第二个窗格';
      }
      if (!active()) return '连线或原文已变化，请重新选择';
      const panes = [allPaneOwners()[0], pane1];
      const readers = evidenceReadersForSplit();
      session = { adapter: destination, sides: panes.map(pane => ({ pane, file: paneLoadedTab(pane), load: paneGraphLoads.get(pane) })),
        temporarySplit: creatingSplit, binding, left: pair[0], originFile, originLoad, originView, originLine };
      evidenceComparison = session;
      readers.element.hidden = false;
      readers.element.classList.add('is-staging');
      if (focusedPaneState() !== panes[0]) switchFocusedPane(panes[0].index);
      syncEvidenceComparison();
      const opened = await Promise.all([left, right].map(async (source, side) => {
        const { reference, location, note, path, content } = source;
        const reader = readers.editors[side];
        const target: MarkdownSourceTarget = {
          path, absolutePath: joinVaultPath(index.rootPath, path),
          title: location.excerpt.headingPath?.split('#').join(' › ') || location.excerpt.heading || note.title || note.name,
          comparisonSide: side === 0 ? '左侧' : '右侧',
          editable: false, excerpt: location.excerpt,
          excerptReview: { relation: binding.description, confirmLocation: path !== normalizeVaultPath(location.path) },
          rememberExcerpt: next => evidenceComparison === session && reader.hasTarget(target)
            && edgeEvidenceEntries(binding.edge).includes(reference) && rememberEvidenceReviewLocation(binding, reference, path, next),
          returnLabel: '返回连线', returnToExcerpt: () => { if (evidenceComparison === session) closeEvidenceComparison('line'); },
          returnToEvidence: () => { if (evidenceComparison === session) closeEvidenceComparison('evidence'); },
        };
        return reader.open(target, content, false);
      }));
      if (!opened.every(Boolean) || evidenceComparison !== session || !active()) return '暂时无法打开这组原文';
      syncEditorShellGeometry();
      syncEvidenceComparison();
      appShell.classList.add('is-reading-evidence-comparison');
      readers.element.classList.remove('is-staging');
      complete = true;
      requestAnimationFrame(() => { if (evidenceComparison === session) focusEvidenceComparison(focusedPaneIndex); });
    } finally {
      if (!complete) {
        if (session && evidenceComparison === session) closeEvidenceComparison();
        else if (creatingSplit && destination === adapter && splitActive && extraPanes.length === 1
          && paneLoadedTab(pane1) === binding.runtime.fileName) removeSplitPane(0);
      }
      splitPending = false;
      syncSplitControls();
    }
  };

  const showEdgeEvidence = (binding: EvidenceEdgeBinding, focus?: EdgeEvidence, issue?: string) => {
    if (!selectEvidenceEdge(binding)) return;
    const entries = edgeEvidenceEntries(binding.edge);
    if (!entries.length) return;
    ++edgeEvidenceReviewRequest;
    edgeEvidenceDialog.show(binding.description, entries, {
      canOpen: reference => Boolean(evidenceVault(reference)), focus, issue,
      onDismiss: () => {
        if (focusedPaneState() === binding.pane && binding.currentIndex() !== null) focusPaneCanvas(binding.pane);
      },
      open: (reference, chooseNote) => { void openEdgeEvidenceReview(binding, reference, chooseNote).catch(reportWorkbenchActionError); },
      compare: (pair, current) => openEdgeEvidenceComparison(binding, pair, current),
    });
  };

  const openEdgeEvidenceReview = async (binding: EvidenceEdgeBinding, reference: EdgeEvidence, chooseNote: boolean) => {
    if (markdownReferenceVisit) { showToast('先回到正在读的原文'); return; }
    const editor = markdownSourceEditor;
    const request = ++edgeEvidenceReviewRequest;
    const active = () => request === edgeEvidenceReviewRequest && binding.currentIndex() !== null
      && edgeEvidenceEntries(binding.edge).includes(reference) && !workbenchHome.element.open;
    const index = evidenceVault(reference);
    if (!editor || !index || !active() || blockForTextDraft('回到原文')) return;
    if (editor.isOpen() && !await editor.requestClose()) { if (active()) showEdgeEvidence(binding, reference); return; }
    if (!active()) return;
    const location = edgeEvidenceLocation(reference);
    const resolve = (current: VaultIndex) => resolveVaultExcerptNote(current, reference.excerptVault, location);
    let note = chooseNote ? await edgeEvidenceDialog.pick(binding.description, index.notes) : resolve(index);
    if (!active() || !evidenceVault(reference)) return;
    if (chooseNote && !note) { showEdgeEvidence(binding, reference, '原位置暂时无法读取。'); return; }
    let content = note ? await readVaultTextForPreview(note.path).catch(() => null) : null;
    if (content === null && !chooseNote && active()) {
      const previousPath = note?.path;
      await refreshVaultIndex();
      const latest = evidenceVault(reference);
      if (!active() || !latest) return;
      note = resolve(latest);
      if (note && note.path !== previousPath) content = await readVaultTextForPreview(note.path).catch(() => null);
    }
    const latest = evidenceVault(reference);
    if (!active() || !latest || editor.isOpen()) return;
    if (!note || content === null || vaultResourceForPath(note.path)?.kind !== 'markdown') {
      showEdgeEvidence(binding, reference, '找不到这段依据所在的笔记。可以从资料库中重新选择。');
      return;
    }

    const path = normalizeVaultPath(note.path);
    const readerPane = evidenceReaderPane(binding.pane, path);
    const target: MarkdownSourceTarget = {
      path,
      absolutePath: joinVaultPath(latest.rootPath, path),
      title: path,
      editable: false,
      excerpt: location.excerpt,
      excerptReview: { relation: binding.description, confirmLocation: chooseNote || path !== normalizeVaultPath(location.path) },
      rememberExcerpt: next => {
        if (!active() || !editor.hasTarget(target)) {
          showToast('连线或原文已变化，暂时无法记住新位置', 'warning');
          return false;
        }
        return rememberEvidenceReviewLocation(binding, reference, target.path, next);
      },
      returnLabel: '返回依据',
      returnToExcerpt: () => { if (active()) showEdgeEvidence(binding, reference); },
    };
    markdownEditorOrigins.set(target, { pane: readerPane, adapter });
    if (!await openTrackedMarkdownSource(editor, target, content)) {
      if (active()) showEdgeEvidence(binding, reference, '暂时无法打开这篇笔记。');
      return;
    }
    if (!active()) { if (editor.hasTarget(target)) editor.closeNow(); return; }
    if (focusedPaneIndex !== readerPane.index && allPaneOwners().includes(readerPane)) switchFocusedPane(readerPane.index);
  };

  const markdownDock = (target: MarkdownSourceTarget) => {
    const origin = markdownEditorOrigins.get(target);
    if (!origin || origin.adapter !== adapter || !splitActive || dualPane.isCompact
      || !allPaneOwners().includes(origin.pane) || origin.pane.canvasContainer.style.display === 'none') return null;
    const bounds = origin.pane.canvasContainer.getBoundingClientRect();
    return bounds.width >= 250 ? { left: bounds.left - appShell.getBoundingClientRect().left, width: bounds.width } : null;
  };
  const canPlaceExcerptInPane = (pane: PaneState) => pane.canvasContainer.clientWidth >= 200
    && !pane.structureView && !pane.localContextProjection && !pane.localContext
    && !coordinateLayoutModes.has(pane.activeMode)
    && canMutateCanvasPane(pane) && !paneRuntime(pane).fileOperationActive && !paneRuntime(pane).externalConflict
    && Boolean(paneRuntime(pane).fileName) && !isBuiltin(paneLoadedTab(pane)) && !isVaultLocationTabId(paneLoadedTab(pane));

  markdownSourceEditor = createMarkdownSourceEditor(appShell, {
    lookupReferences: lookupMarkdownReferences,
    openReference: openMarkdownReference,
    imageResolver: target => vaultMarkdownImageResolverForNote(target.path, target.absolutePath),
    createLiveInput: async (host, onInput, onSelection) =>
      (await import('./markdown-live-input')).createMarkdownLiveInput(host, onInput, onSelection),
    paneBounds: markdownDock,
    excerptDestination: target => {
      if (target.excerptReview && target.rememberExcerpt) return { label: '记住选区位置', place: target.rememberExcerpt };
      const capture = edgeEvidenceCaptures.get(target);
      if (capture) return {
        label: '附到这条连线',
        place: excerpt => {
          const { binding, vaultRoot } = capture;
          const index = vaultIndex;
          if (!index?.isObsidianVault || index.rootPath !== vaultRoot || binding.currentIndex() === null
            || !markdownSourceEditor?.hasTarget(target) || vaultResourceForPath(target.path)?.kind !== 'markdown') {
            showToast('连线或原文已变化，原文选区仍在', 'warning');
            return false;
          }
          const evidence = nextEdgeEvidence(binding.edge, createVaultExcerptReference(target.path, index, excerpt));
          if (!evidence) {
            showToast('这段原文已附到这条连线', 'info');
            return false;
          }
          binding.runtime.undoManager.pushSnapshot(binding.runtime.graph);
          binding.edge.evidence = evidence;
          scheduleSaveForRuntime(binding.runtime);
          showToast(`已附到连线 · ${evidence.length} 段原文`, 'success');
          return true;
        },
      };
      const origin = markdownEditorOrigins.get(target);
      if (!origin || origin.adapter !== adapter || mountWritesPaused || !vaultIndex?.isObsidianVault || !allPaneOwners().includes(origin.pane)) return null;
      const companions = allPaneOwners().filter(pane => pane !== origin.pane)
        .sort((a, b) => Math.abs(a.index - origin.pane.index) - Math.abs(b.index - origin.pane.index));
      const pane = companions.find(canPlaceExcerptInPane);
      const root = vaultIndex.rootPath;
      const sourceIsCurrent = () => origin.adapter === adapter && vaultIndex?.rootPath === root
        && !mountWritesPaused && markdownSourceEditor?.hasTarget(target) && allPaneOwners().includes(origin.pane);
      if (!pane) return {
        label: '选一张图并引用',
        place: excerpt => {
          if (!sourceIsCurrent() || !_flatTreePaths.some(isWorkbenchSpace)) {
            showToast('请先在工作区创建一张可写的图', 'info');
            return false;
          }
          const companion = companions[0];
          if (!companion) return false;
          void showWorkbench(false, companion, destination => {
            switchFocusedPane(origin.pane.index);
            if (sourceIsCurrent() && canPlaceExcerptInPane(destination)) placeMarkdownExcerpt(destination, target, excerpt);
            else showToast('目标图暂时无法加入摘录，原文选区仍在', 'warning');
          });
          return true;
        },
      };
      const runtime = paneRuntime(pane);
      const fileName = runtime.fileName;
      const label = `引用到${panePickName(pane.index)}「${graphTabLabel(fileName)}」`;
      return {
        label,
        place: excerpt => {
          if (!sourceIsCurrent() || !canPlaceExcerptInPane(pane) || runtime !== paneRuntime(pane) || fileName !== runtime.fileName) {
            showToast('目标图已变化，请重新选择引用位置', 'warning');
            return false;
          }
          return placeMarkdownExcerpt(pane, target, excerpt);
        },
      };
    },
    showExcerptMenu: (event, label, text, capture) => {
      event.preventDefault();
      event.stopPropagation();
      const rect = appShell.getBoundingClientRect();
      const copy: ContextMenuItem = {
        label: '复制',
        action: () => { void navigator.clipboard.writeText(text).catch(() => showToast('无法复制到剪贴板', 'warning')); },
      };
      const quote: ContextMenuItem = { label, action: capture };
      showContextWheel(appShell, event.clientX - rect.left, event.clientY - rect.top, [
        { icon: 'context', item: quote }, { icon: 'duplicate', item: copy },
      ], [], [quote, copy], { label: '原文选区', returnFocus: document.activeElement as HTMLElement | null, clearSelection: false });
    },
    readFile: readMarkdownEditorSource,
    writeFile: async (target, content, expectedContent) => {
      const ea = (window as any).electronAPI;
      const rootPath = vaultIndex?.rootPath || fileSystemMountPath;
      if (!ea?.writeFile || !rootPath || !await ensureVaultReadPermission(rootPath)) {
        throw new Error('当前环境不能写入 Vault 原文');
      }
      const result = await ea.writeFile(target.absolutePath, content, expectedContent);
      if (result?.conflict === true && typeof result.content === 'string') {
        return { conflict: true, content: result.content };
      }
      if (!result?.ok) throw new Error(result?.error || '写入没有完成');
      return { ok: true };
    },
    confirmDiscard: title => confirmAction(
      `“${title}”还有尚未保存的原文修改。`,
      { confirm: '放弃修改', cancel: '继续编辑' },
    ),
    openInObsidian: (window as any).electronAPI?.openInObsidian ? target => {
      void openVaultResourceInObsidian(target.path, target.block ? `^${target.block}` : target.heading);
    } : undefined,
    notify: (message, type = 'info') => showToast(message, type, type === 'error' ? 6000 : 3200),
    onSaved: async (target, content) => {
      const scope = mountedStorageScope, mount = fileSystemMountPath;
      resourceReferencePreviewCache.clear();
      const index = await refreshVaultIndex();
      if (mountedStorageScope !== scope || fileSystemMountPath !== mount) return;
      if (!index?.isObsidianVault) throw new Error('Obsidian 资料库刷新失败');
      const location = markdownSourceEditor?.activeTarget();
      if (location && markdownSourceEditor?.hasTarget(target)) {
        const identity = markdownSourceIdentity(location);
        if (identity) markdownSourceFiles.set(location, identity);
      }
      const path = normalizeVaultPath(target.path);
      await reloadOpenVaultProjections(new Set([path]), followMovedVaultProjections(index), { path, content, projection: target.projection });
      draw();
    },
  });

  const markdownProjectionTarget = (pane: PaneState, node: any): MarkdownProjectionTarget | null => {
    const source = node?.sourceRef as VaultSourceRef | undefined;
    const runtimeGraph = paneRuntimeGraph(pane);
    if (!vaultIndex || !(window as any).electronAPI?.writeFile || runtimeGraph.settings?.sourceMode !== 'vault-readonly'
      || source?.kind !== 'markdown' || source.block || node.mediaType !== 'md' || typeof node.mediaUrl !== 'string') return null;
    if (source.heading && source.line) {
      return { kind: 'section', heading: source.heading, headingPath: source.headingPath, line: source.line };
    }
    if (source.heading || source.line !== 1) return null;
    return { kind: 'document', wholeBody: true };
  };

  openMarkdownSourceEditor = async (sourcePane, node, field) => {
    if (markdownReferenceVisit) { showToast('先回到正在读的原文'); return false; }
    if (blockForTextDraft('编辑原文')) return false;
    const reference = (node?.resourceRef?.kind === 'markdown'
      ? node.resourceRef
      : node?.sourceRef?.kind === 'markdown' ? node.sourceRef : null) as ResourceReference | null;
    const rootPath = vaultIndex?.rootPath || fileSystemMountPath;
    if (!reference?.path || !rootPath || !markdownSourceEditor || !canReadMarkdownSource()) {
      showToast('连接来源资料库后可以打开原文', 'warning', 3500);
      return false;
    }
    const excerpt = reference.excerpt;
    if (excerpt && reference.excerptVault && reference.excerptVault !== markdownExcerptVaultKey(rootPath)) {
      showToast('此摘录属于另一个资料库，已保存的摘录仍可预览', 'warning', 4500);
      return false;
    }
    if (excerpt && vaultIndex) reconcileGraphResourceReferences({ nodes: [node], edges: [], groups: [] }, vaultIndex, rootPath);
    if (node?._resourceReferenceStatus === 'broken') {
      showToast(`引用目标不存在：${reference.path}`, 'warning', 4200);
      return false;
    }
    const projectionTarget = field && markdownProjectionTarget(sourcePane, node);
    if (field && (!projectionTarget || field === 'title' && projectionTarget.kind !== 'section')) return false;
    const originRuntime = paneRuntime(sourcePane);
    const originFile = paneLoadedTab(sourcePane);
    const originAdapter = adapter;
    const originIsCurrent = () => originAdapter === adapter && !mountWritesPaused && allPaneOwners().includes(sourcePane)
      && (sourcePane.index === PANE_LEFT || splitActive) && paneRuntime(sourcePane) === originRuntime && paneLoadedTab(sourcePane) === originFile;
    const companions = splitActive && excerpt ? allPaneOwners().filter(pane => pane !== sourcePane) : [];
    const readerPane = companions.find(pane => paneLoadedTab(pane) === vaultTabId(reference.path))
      ?? companions.find(pane => pane.canvasContainer.clientWidth >= 250) ?? sourcePane;
    const title = String((excerpt ? reference.displayLabel : node?.label) || reference.displayLabel
      || vaultDisplayName(vaultTabId(reference.path))).trim() || '未命名笔记';
    const target: MarkdownSourceTarget = {
      path: normalizeVaultPath(reference.path),
      absolutePath: joinVaultPath(rootPath, reference.path),
      title,
      heading: reference.heading,
      headingPath: reference.headingPath,
      block: reference.block,
      line: reference.line,
      editable: !!(window as any).electronAPI?.writeFile,
      projection: field && projectionTarget ? { target: projectionTarget, field } : undefined,
      excerpt,
      rememberExcerpt: excerpt ? next => {
        if (!originIsCurrent() || !canMutateCanvasPane(sourcePane)
          || originRuntime.fileOperationActive || originRuntime.externalConflict
          || !originRuntime.graph.nodes.includes(node) || node.resourceRef !== reference) {
          showToast('图已变化，暂时无法记住新的位置', 'warning');
          return false;
        }
        originRuntime.undoManager.pushSnapshot(originRuntime.graph);
        Object.assign(reference, { excerpt: next, line: next.line, heading: next.heading, headingPath: next.headingPath });
        reference.excerptVault = markdownExcerptVaultKey(rootPath);
        scheduleSaveForRuntime(originRuntime);
        return true;
      } : undefined,
      returnToExcerpt: excerpt ? () => {
        if (!originIsCurrent()) return;
        if (scopedPaneGraph(sourcePane).nodes.some(candidate => candidate.id === node.id)) sourcePane.selNode = node.id;
        switchFocusedPane(sourcePane.index);
        focusPaneCanvas(sourcePane);
        draw();
      } : undefined,
    };
    markdownEditorOrigins.set(target, { pane: readerPane, adapter });
    const opened = await openTrackedMarkdownSource(markdownSourceEditor, target);
    if (opened && focusedPaneIndex !== readerPane.index && allPaneOwners().includes(readerPane)) switchFocusedPane(readerPane.index);
    return opened;
  };

  const vaultReaderEditAction = (pane: PaneState, node: any) => {
    if (!vaultIndex || !canReadMarkdownSource() || node?._resourceReferenceStatus === 'broken') return undefined;
    if (node?.sourceRef?.kind !== 'markdown' && node?.resourceRef?.kind !== 'markdown') return undefined;
    const field = markdownProjectionTarget(pane, node) ? 'body' : undefined;
    const runtime = paneRuntime(pane);
    const load = paneGraphLoads.get(pane);
    return {
      label: node.resourceRef?.excerpt ? '定位原文' : field ? '修改内容' : (window as any).electronAPI?.writeFile ? '编辑原文' : '查看原文',
      onSelect: async () => {
        if (paneRuntime(pane) !== runtime || paneGraphLoads.get(pane) !== load) return;
        const owner = panePixi(pane);
        const source = node.sourceRef;
        const current = source?.kind === 'markdown'
          ? runtime.graph.nodes.find(candidate => candidate.id === node.id && candidate.sourceRef?.path === source.path)
          : node;
        if (owner && current && await openMarkdownSourceEditor(pane, current, field)) hideMedia({ id: node.id, owner }, true);
      },
    };
  };

  const loadResourceReferenceCardPreview = (reference: ResourceReference): Promise<string> => {
    if (reference.excerpt) return Promise.resolve(markdownResourceReferenceExcerpt(reference.excerpt.text) || reference.excerpt.text.trim());
    if (!vaultIndex) return Promise.resolve('连接 Vault 后读取内容');
    const fallback = resourceReferenceCardFallback(reference, vaultIndex);
    if (reference.kind === 'folder') return Promise.resolve(fallback);
    const fingerprint = reference.fingerprint
      ? `${reference.fingerprint.size}:${reference.fingerprint.mtime}`
      : 'unversioned';
    const key = `${normalizeVaultPath(vaultIndex.rootPath || fileSystemMountPath || '')}:${reference.kind}:${normalizeVaultPath(reference.path)}:${reference.heading || ''}:${reference.block || ''}:${reference.line || ''}:${fingerprint}`;
    const cached = resourceReferencePreviewCache.get(key);
    if (cached) return cached;
    let cacheable = true;
    const request = (async () => {
      if (reference.kind === 'markdown') {
        const raw = await readVaultTextForPreview(reference.path);
        if (typeof raw !== 'string') {
          cacheable = false;
          return unavailableReferenceCardPreview(reference);
        }
        return markdownResourceReferenceExcerpt(raw, reference) || '空白笔记';
      }
      if (reference.kind === 'graph') {
        const graphFile = vaultGraphFileName(vaultIndex!, reference.path);
        if (!graphFile) {
          cacheable = false;
          return unavailableReferenceCardPreview(reference);
        }
        let target = runtimeRegistry.get(graphFile)?.graph || null;
        if (!target) {
          const result = await adapter.readFile(graphFile);
          if (result.ok && result.value) {
            try { target = JSON.parse(result.value) as GraphData; } catch { target = null; }
          }
        }
        if (!target) cacheable = false;
        return target ? graphReferenceCardSummary(target) : unavailableReferenceCardPreview(reference);
      }
      return fallback;
    })().catch(() => {
      cacheable = false;
      return unavailableReferenceCardPreview(reference);
    });
    resourceReferencePreviewCache.set(key, request);
    void request.finally(() => {
      if (!cacheable && resourceReferencePreviewCache.get(key) === request) {
        resourceReferencePreviewCache.delete(key);
      }
    });
    return request;
  };

  const hydrateResourceReferenceNodePreview = async (node: any): Promise<boolean> => {
    if (!isResourceReferenceNode(node)) return false;
    const preview = node._resourceReferenceStatus === 'broken' && !node.resourceRef.excerpt
      ? '引用目标暂时不可用'
      : await loadResourceReferenceCardPreview(node.resourceRef);
    if (node._resourceReferencePreview === preview) return false;
    node._resourceReferencePreview = preview;
    return true;
  };

  hydrateGraphResourceReferencePreviews = async (data: GraphData): Promise<boolean> => {
    if (!vaultIndex || data.settings?.sourceMode === 'vault-readonly') return false;
    const changes = await Promise.all((data.nodes || []).map(hydrateResourceReferenceNodePreview));
    return changes.some(Boolean);
  };

  const referenceSourceNode = (reference: ResourceReference): any => {
    const resource = reference.kind === 'folder' ? null : vaultResourceForPath(reference.path);
    const label = reference.displayLabel || resource?.title || resource?.name?.replace(/\.[^.]+$/, '')
      || reference.path.split('/').pop() || '引用';
    return {
      label,
      headingLevel: reference.kind === 'folder' ? 2 : reference.kind === 'markdown' ? 3 : 4,
      tags: reference.kind === 'folder' ? ['文件夹'] : reference.kind === 'graph' ? ['图空间'] : [reference.kind],
      note: '',
      _resourceReferencePreview: vaultIndex && reference.kind === 'folder'
        ? resourceReferenceCardFallback(reference, vaultIndex)
        : '',
    };
  };

  const refreshRuntimeForReferenceChange = (runtime: GraphRuntime, animate = true, insertion?: NodeInsertionView) => {
    normalizeStructureRelations(runtime.graph);
    for (const owner of allPaneOwners()) {
      const ownerRuntime = owner.index === PANE_LEFT ? primaryRuntime : owner.runtime;
      if (ownerRuntime !== runtime) continue;
      if (owner.index !== PANE_LEFT) changedReferencePanes.add(owner);
      if (owner.activeMode === 'auto') activateSemanticLayoutForPane(owner, animate, { insertion });
      else scopedPaneSimulationManager(owner)?.initSim?.();
    }
    refreshStructureViews(runtime);
    draw();
  };

  const placeMarkdownExcerpt = (pane: PaneState, target: MarkdownSourceTarget, excerpt: MarkdownExcerpt): boolean => {
    const viewport = panePixi(pane)?.viewport;
    if (!viewport || !vaultIndex || !vaultResourceForPath(target.path)) {
      showToast('原文或目标画布暂时无法读取', 'warning');
      return false;
    }
    const reference = createVaultExcerptReference(target.path, vaultIndex, excerpt);
    const preview = markdownResourceReferenceExcerpt(excerpt.text) || excerpt.text.trim();
    const firstSentence = preview.split(/[。！？!?]|\.\s/u)[0].trim();
    const titleChars = Array.from(firstSentence);
    const title = (titleChars.length > 24 ? titleChars.slice(0, 23).join('') + '…' : firstSentence) || '原文摘录';
    const runtime = paneRuntime(pane);
    const graph = runtime.graph;
    const padX = Math.min(24, viewport.screenWidth * .07);
    const padY = Math.min(80, viewport.screenHeight * .16);
    const topLeft = viewport.toWorld(padX, padY);
    const bottomRight = viewport.toWorld(viewport.screenWidth - padX, viewport.screenHeight - padY);
    const bounds = { left: topLeft.x, top: topLeft.y, right: bottomRight.x, bottom: bottomRight.y };
    const onCanvas = scopedPaneSimulationManager(pane)?.getSim()?.nodes() ?? graph.nodes;
    const occupied = onCanvas.map((node: any) => {
      const diameter = getNodeVisualRadius(node) * 2;
      return { x: node.x, y: node.y, width: node._semanticCard?.width ?? diameter, height: node._semanticCard?.height ?? diameter };
    });
    const seed = findPositionInView(bounds, { width: 110, height: 60 }, occupied);
    const node = createResourceReferenceNode({ label: title, headingLevel: 4, _resourceReferencePreview: preview }, reference, seed);
    assignCreatedOrder(node, graph.nodes);
    runtime.undoManager.pushSnapshot(graph);
    graph.nodes.push(node);
    pane.selNode = node.id;
    pane.selEdge = null;
    pane.selGroup = null;
    refreshRuntimeForReferenceChange(runtime, false, { id: node.id, bounds });
    scheduleSaveForRuntime(runtime);
    showToast(`已引用到「${graphTabLabel(runtime.fileName)}」`, 'success');
    return true;
  };

  ensureGraphResourceReferencePreviews = (data: GraphData) => {
    if (!vaultIndex || data.settings?.sourceMode === 'vault-readonly' || referencePreviewHydrations.has(data)) return;
    const needsPreview = (data.nodes || []).some((node: any) => isResourceReferenceNode(node)
      && (!String(node._resourceReferencePreview || '').trim()
        || isResourceReferenceLoadingPreview(node._resourceReferencePreview)));
    if (!needsPreview) return;
    const request = hydrateGraphResourceReferencePreviews(data);
    referencePreviewHydrations.set(data, request);
    void request.then(changed => {
      referencePreviewHydrations.delete(data);
      if (!changed) return;
      const runtime = [...runtimeRegistry.values()].find(candidate => candidate.graph === data);
      if (runtime) refreshRuntimeForReferenceChange(runtime, false);
      else draw();
    }).catch(() => {
      referencePreviewHydrations.delete(data);
    });
  };

  const spaceReferenceHydrations = new WeakMap<object, Promise<boolean>>();
  const sameGraphId = (left: string, right: string) =>
    normalizeSpaceGraphId(left).toLocaleLowerCase('zh-CN') === normalizeSpaceGraphId(right).toLocaleLowerCase('zh-CN');

  const readSpaceReferenceSourceGraph = async (graphId: string, ownerGraph?: string, ownerData?: GraphData): Promise<GraphData | null> => {
    const normalized = normalizeSpaceGraphId(graphId);
    if (ownerData && ownerGraph && sameGraphId(normalized, ownerGraph)) return ownerData;
    const openRuntime = [...runtimeRegistry.values()].find(runtime => sameGraphId(runtime.fileName, normalized));
    if (openRuntime) return openRuntime.graph;
    const result = await adapter.readFile(normalized);
    if (result.ok && result.value) {
      try { return repairGraphCreatedOrders(JSON.parse(result.value) as GraphData); } catch { return null; }
    }
    const stored = readRecoveryGraph(normalized);
    return stored ? repairGraphCreatedOrders(stored) : null;
  };

  const resolveSpaceReferenceTarget = async (
    reference: SpaceReference,
    ownerGraph = '',
    ownerData?: GraphData,
  ): Promise<ResolvedSpaceReference> => {
    const source = await readSpaceReferenceSourceGraph(reference.graph, ownerGraph, ownerData);
    return resolveSpaceReference(reference, source);
  };

  hydrateGraphSpaceReferences = async (data: GraphData, ownerGraph: string): Promise<boolean> => {
    const changes = await Promise.all((data.nodes || []).map(async node => {
      if (!isSpaceReferenceNode(node)) return false;
      const before = JSON.stringify([
        node.label,
        node._spaceReferenceStatus,
        node._spaceReferencePreview,
        node._spaceReferenceLabel,
        node._spaceReferenceNodeIds,
        node._spaceReferenceMiniMap,
      ]);
      hydrateSpaceReferenceNode(node, await resolveSpaceReferenceTarget(node.spaceRef, ownerGraph, data));
      return before !== JSON.stringify([
        node.label,
        node._spaceReferenceStatus,
        node._spaceReferencePreview,
        node._spaceReferenceLabel,
        node._spaceReferenceNodeIds,
        node._spaceReferenceMiniMap,
      ]);
    }));
    return changes.some(Boolean);
  };

  ensureGraphSpaceReferences = (data: GraphData, ownerGraph: string) => {
    if (spaceReferenceHydrations.has(data)) return;
    const needsHydration = (data.nodes || []).some(node => isSpaceReferenceNode(node)
      && (!node._spaceReferenceStatus || !String(node._spaceReferencePreview || '').trim()));
    if (!needsHydration) return;
    const request = hydrateGraphSpaceReferences(data, ownerGraph);
    spaceReferenceHydrations.set(data, request);
    void request.then(changed => {
      spaceReferenceHydrations.delete(data);
      if (!changed) return;
      const runtime = [...runtimeRegistry.values()].find(candidate => candidate.graph === data);
      if (runtime) refreshRuntimeForReferenceChange(runtime, false);
      else draw();
    }).catch(() => { spaceReferenceHydrations.delete(data); });
  };

  refreshOpenSpaceReferences = async (sourceGraph?: string) => {
    const jobs: Promise<void>[] = [];
    const seen = new Set<GraphRuntime>();
    for (const runtime of runtimeRegistry.values()) {
      if (seen.has(runtime)) continue;
      seen.add(runtime);
      const relevant = !sourceGraph || runtime.graph.nodes.some(node => isSpaceReferenceNode(node)
        && sameGraphId(node.spaceRef.graph, sourceGraph));
      if (!relevant) continue;
      jobs.push(hydrateGraphSpaceReferences(runtime.graph, runtime.fileName).then(changed => {
        if (changed) refreshRuntimeForReferenceChange(runtime, false);
      }));
    }
    await Promise.all(jobs);
  };

  interface SpacePlacementEntry {
    reference: SpaceReference;
    source: any;
    sourceLocalId?: string;
  }

  const placeSpaceReferencesInGraph = async (
    targetTab: string,
    entries: SpacePlacementEntry[],
    sourceEdges: any[] = [],
  ): Promise<boolean> => {
    if (isVaultLocationTabId(targetTab) || isBuiltin(targetTab)) return false;
    const runtime = runtimeRegistry.get(targetTab) || [...runtimeRegistry.values()].find(candidate => sameGraphId(candidate.fileName, targetTab)) || null;
    const owner = runtime
      ? allPaneOwners().find(candidate => (candidate.index === PANE_LEFT ? primaryRuntime : candidate.runtime) === runtime) || null
      : null;
    const center = (owner ? panePixi(owner)?.viewport.center : null) ?? { x: 0, y: 0 };
    const targetGraph = runtime?.graph ?? await readGraphData(targetTab);
    if (!targetGraph || targetGraph.settings?.sourceMode === 'vault-readonly') {
      showToast(`无法写入“${graphTabLabel(targetTab)}”`, 'warning', 3200);
      return false;
    }
    const existingByKey = new Map<string, any>((targetGraph.nodes || [])
      .filter(isSpaceReferenceNode)
      .map(node => [spaceReferenceKey(node.spaceRef), node]));
    const occurrenceBySourceId = new Map<string, string>();
    const created: any[] = [];
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index];
      const existing = existingByKey.get(spaceReferenceKey(entry.reference));
      if (existing) {
        if (entry.sourceLocalId) occurrenceBySourceId.set(entry.sourceLocalId, existing.id);
        continue;
      }
      const columns = Math.max(1, Math.ceil(Math.sqrt(entries.length)));
      const row = Math.floor(index / columns);
      const column = index % columns;
      const node = createSpaceReferenceNode(entry.reference, entry.source, {
        x: center.x + (column - (columns - 1) / 2) * 190,
        y: center.y + (row - (Math.ceil(entries.length / columns) - 1) / 2) * 130,
      });
      hydrateSpaceReferenceNode(node, await resolveSpaceReferenceTarget(entry.reference));
      created.push(node);
      existingByKey.set(spaceReferenceKey(entry.reference), node);
      if (entry.sourceLocalId) occurrenceBySourceId.set(entry.sourceLocalId, node.id);
    }
    if (created.length === 0) {
      showToast('这些内容已经在目标空间中', 'info', 2400);
      return true;
    }
    runtime?.undoManager.pushSnapshot(targetGraph);
    assignCreatedOrders(created, targetGraph.nodes);
    targetGraph.nodes.push(...created);
    const createdEdges: any[] = [];
    for (const sourceEdge of sourceEdges) {
      const sourceId = String(typeof sourceEdge.source === 'object' ? sourceEdge.source.id : sourceEdge.source);
      const targetId = String(typeof sourceEdge.target === 'object' ? sourceEdge.target.id : sourceEdge.target);
      const occurrenceSource = occurrenceBySourceId.get(sourceId);
      const occurrenceTarget = occurrenceBySourceId.get(targetId);
      if (!occurrenceSource || !occurrenceTarget || targetGraph.edges.some(edge => {
        const currentSource = String(typeof edge.source === 'object' ? edge.source.id : edge.source);
        const currentTarget = String(typeof edge.target === 'object' ? edge.target.id : edge.target);
        return currentSource === occurrenceSource && currentTarget === occurrenceTarget;
      })) continue;
      createdEdges.push({
        ...JSON.parse(JSON.stringify(sourceEdge)),
        source: occurrenceSource,
        target: occurrenceTarget,
        spaceRelationRef: {
          provider: 'nodespace', version: 1,
          graph: entries[0]?.reference.graph || '',
          sourceNodeId: sourceId, targetNodeId: targetId,
        },
      });
    }
    targetGraph.edges.push(...createdEdges);
    targetGraph.settings = {
      ...DEFAULT_SETTINGS,
      ...(targetGraph.settings || {}),
      semanticCardForms: {
        ...(targetGraph.settings?.semanticCardForms || {}),
        ...Object.fromEntries(created.map(node => [node.id, 'card'])),
      },
    };
    if (runtime) {
      scheduleSaveForRuntime(runtime);
      refreshRuntimeForReferenceChange(runtime);
    } else if (!await writeGraphData(targetTab, targetGraph)) {
      return false;
    }
    showToast(`已在「${graphTabLabel(targetTab)}」放入 ${created.length} 个实时引用${createdEdges.length ? ` · ${createdEdges.length} 条关系` : ''}`, 'success', 3400);
    return true;
  };

  const compositionDestinationTabs = (sourcePane: PaneState): string[] => {
    const source = paneLoadedTab(sourcePane);
    return referenceDestinationTabs(sourcePane)
      .filter(tab => /\.json$/i.test(tab))
      .filter(tab => !sameGraphId(tab, source));
  };

  const shareNodesToSpace = async (sourcePane: PaneState, nodeIds: string[], targetTab: string) => {
    const sourceGraphId = paneLoadedTab(sourcePane);
    const sourceGraph = paneRuntimeGraph(sourcePane);
    if (sourceGraph.settings?.sourceMode === 'vault-readonly' || isBuiltin(sourceGraphId)) {
      showToast('只读空间和示例图不能作为共享内容的本体', 'warning', 3200);
      return;
    }
    const selected = new Set(nodeIds.map(String));
    const entries = sourceGraph.nodes.filter(node => selected.has(String(node.id))).map(node => ({
      reference: isSpaceReferenceNode(node) ? { ...node.spaceRef } : createNodeSpaceReference(sourceGraphId, node),
      source: node,
      sourceLocalId: String(node.id),
    }));
    const edges = sourceGraph.edges.filter(edge => {
      const source = String(typeof edge.source === 'object' ? edge.source.id : edge.source);
      const target = String(typeof edge.target === 'object' ? edge.target.id : edge.target);
      return selected.has(source) && selected.has(target);
    });
    await placeSpaceReferencesInGraph(targetTab, entries, edges);
  };

  const placeWholeSpacePortal = async (sourcePane: PaneState, targetTab: string) => {
    const sourceGraphId = paneLoadedTab(sourcePane);
    if (sourcePane.graph.settings?.sourceMode === 'vault-readonly' || isBuiltin(sourceGraphId)) return;
    const reference = createWholeSpaceReference(sourceGraphId, graphTabLabel(sourceGraphId));
    await placeSpaceReferencesInGraph(targetTab, [{ reference, source: { label: reference.displayLabel, headingLevel: 2 } }]);
  };

  const placeFragmentPortal = async (sourcePane: PaneState, nodeIds: string[], targetTab: string) => {
    const runtime = sourcePane.index === PANE_LEFT ? primaryRuntime : sourcePane.runtime;
    const sourceGraphId = runtime.fileName;
    if (runtime.graph.settings?.sourceMode === 'vault-readonly' || isBuiltin(sourceGraphId)) return;
    runtime.undoManager.pushSnapshot(runtime.graph);
    const fragment = createSpaceFragment(runtime.graph, nodeIds);
    if (fragment.nodeIds.length === 0) return;
    scheduleSaveForRuntime(runtime);
    const reference = createFragmentSpaceReference(sourceGraphId, fragment);
    await placeSpaceReferencesInGraph(targetTab, [{ reference, source: { label: fragment.label, headingLevel: 2 } }]);
  };

  const rectLike = (rect: DOMRect): RectLike => ({
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  });

  const transitionPause = (duration: number) => new Promise<void>(resolve => window.setTimeout(resolve, duration));
  const transitionPaint = () => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  const transitionDuration = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 1 : 315;

  const setSpaceTransitionRect = (surface: HTMLElement, rect: RectLike) => {
    surface.style.left = `${Math.round(rect.left)}px`;
    surface.style.top = `${Math.round(rect.top)}px`;
    surface.style.width = `${Math.round(rect.width)}px`;
    surface.style.height = `${Math.round(rect.height)}px`;
  };

  const usableSpaceTransitionRect = (pane: PaneState): RectLike | null => {
    const px = panePixi(pane);
    if (!px) return null;
    const canvas = rectLike(px.app.canvas.getBoundingClientRect());
    const side = sidebar.sidebar.getBoundingClientRect();
    const top = floatingTop.getBoundingClientRect();
    const overlapsSidebar = side.right > canvas.left && side.left < canvas.left + canvas.width;
    const overlapsTop = top.bottom > canvas.top && top.top < canvas.top + canvas.height;
    return expandedSpacePortalRect(canvas, {
      left: overlapsSidebar ? Math.max(16, side.right - canvas.left + 14) : 16,
      top: overlapsTop ? Math.max(16, top.bottom - canvas.top + 14) : 16,
      right: 18,
      bottom: 22,
    });
  };

  const captureSpacePortalAnchorForNode = (pane: PaneState, node: any): NormalizedSpacePortalAnchor | null => {
    const px = panePixi(pane);
    if (!px) return null;
    const simNode = scopedPaneSimulationManager(pane)?.getSim()?.nodes()
      .find((candidate: any) => String(candidate.id) === String(node.id)) || node;
    if (!Number.isFinite(Number(simNode?.x)) || !Number.isFinite(Number(simNode?.y))) return null;
    const canvas = rectLike(px.app.canvas.getBoundingClientRect());
    const screen = px.viewport.toScreen(Number(simNode.x), Number(simNode.y));
    const card = simNode._semanticCard || node._semanticCard;
    const zoom = Math.max(0.05, Number(px.viewport.scale.x) || 1);
    const nodeRadius = Math.max(9, Number(card?.nodeRadius) || Number(simNode.radius) || 12);
    const width = Math.max(48, Math.min(canvas.width * 0.72, Number(card?.width || nodeRadius * 2 + 28) * zoom));
    const height = Math.max(48, Math.min(canvas.height * 0.68, Number(card?.height || nodeRadius * 2 + 28) * zoom));
    const portal = {
      left: canvas.left + screen.x - width / 2,
      top: canvas.top + screen.y - height / 2,
      width,
      height,
    };
    return normalizeSpacePortalAnchor(canvas, portal);
  };

  const captureSpacePortalTransition = (
    pane: PaneState,
    node: any,
    resolved: ResolvedSpaceReference,
    capturedAnchor?: NormalizedSpacePortalAnchor | null,
  ): SpacePortalTransitionSnapshot | null => {
    const anchor = capturedAnchor || captureSpacePortalAnchorForNode(pane, node);
    if (!anchor) return null;
    return {
      anchor,
      label: resolved.label,
      kind: resolved.reference.kind,
      miniMap: resolved.miniMap,
    };
  };

  const captureVaultReferenceTransition = (
    pane: PaneState,
    node: any,
    reference: ResourceReference,
    capturedAnchor?: NormalizedSpacePortalAnchor | null,
  ): SpacePortalTransitionSnapshot | null => {
    const anchor = capturedAnchor || captureSpacePortalAnchorForNode(pane, node);
    if (!anchor) return null;
    return {
      anchor,
      label: node.label || reference.displayLabel || vaultDisplayName(vaultTabId(reference.path)),
      kind: reference.kind,
      miniMap: { points: [], edges: [] },
    };
  };

  const createSpaceTransitionMap = (snapshot: SpacePortalTransitionSnapshot): SVGSVGElement => {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.classList.add('fg-space-transition-map');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    const points = new Map(snapshot.miniMap.points.map(point => [point.id, point]));
    for (const edge of snapshot.miniMap.edges) {
      const source = points.get(edge.source), target = points.get(edge.target);
      if (!source || !target) continue;
      const line = document.createElementNS(ns, 'line');
      line.setAttribute('x1', String(8 + source.x * 84));
      line.setAttribute('y1', String(9 + source.y * 76));
      line.setAttribute('x2', String(8 + target.x * 84));
      line.setAttribute('y2', String(9 + target.y * 76));
      svg.appendChild(line);
    }
    const labels = [...snapshot.miniMap.points]
      .filter(point => String(point.label || '').trim())
      .sort((left, right) => (Number(left.level) || 6) - (Number(right.level) || 6))
      .slice(0, 8);
    for (const point of snapshot.miniMap.points) {
      const x = 8 + point.x * 84, y = 9 + point.y * 76;
      const circle = document.createElementNS(ns, 'circle');
      circle.setAttribute('cx', String(x));
      circle.setAttribute('cy', String(y));
      circle.setAttribute('r', String(1.55 + (6 - Math.max(1, Math.min(6, Number(point.level) || 6))) * 0.18));
      svg.appendChild(circle);
      if (labels.includes(point)) {
        const text = document.createElementNS(ns, 'text');
        const characters = Array.from(String(point.label || '').trim());
        text.textContent = characters.length > 9 ? `${characters.slice(0, 8).join('')}…` : characters.join('');
        text.setAttribute('x', String(x));
        text.setAttribute('y', String(Math.min(95, y + 5.5)));
        svg.appendChild(text);
      }
    }
    if (snapshot.miniMap.points.length === 0) {
      const circle = document.createElementNS(ns, 'circle');
      circle.setAttribute('cx', '50');
      circle.setAttribute('cy', '48');
      circle.setAttribute('r', '4');
      svg.appendChild(circle);
    }
    return svg;
  };

  const createSpaceTransitionOverlay = (snapshot: SpacePortalTransitionSnapshot, initialRect: RectLike) => {
    const overlay = document.createElement('div');
    overlay.className = 'fg-space-transition';
    overlay.setAttribute('aria-hidden', 'true');
    const surface = document.createElement('div');
    surface.className = 'fg-space-transition-surface';
    surface.dataset.kind = snapshot.kind;
    setSpaceTransitionRect(surface, initialRect);
    const header = document.createElement('div');
    header.className = 'fg-space-transition-header';
    const title = document.createElement('div');
    title.className = 'fg-space-transition-title';
    title.textContent = snapshot.label;
    const kind = document.createElement('div');
    kind.className = 'fg-space-transition-kind';
    kind.textContent = snapshot.kind === 'node'
      ? '共享节点'
      : snapshot.kind === 'fragment'
        ? '空间片段'
        : snapshot.kind === 'space'
          ? '空间'
          : snapshot.kind === 'markdown'
            ? 'Obsidian 笔记'
            : snapshot.kind === 'folder'
              ? '资料夹空间'
              : snapshot.kind === 'graph'
                ? 'NodeSpace 图空间'
                : snapshot.kind === 'pdf'
                  ? 'PDF 文档'
                  : 'Vault 资源';
    header.append(title, kind);
    surface.append(createSpaceTransitionMap(snapshot), header);
    overlay.appendChild(surface);
    appShell.appendChild(overlay);
    return { overlay, surface };
  };

  const playSpacePortalEntryTransition = async (
    pane: PaneState,
    snapshot: SpacePortalTransitionSnapshot | null,
    enter: () => Promise<void>,
  ) => {
    const px = panePixi(pane);
    const expanded = usableSpaceTransitionRect(pane);
    if (!snapshot || !px || !expanded) {
      await enter();
      return;
    }
    const canvas = rectLike(px.app.canvas.getBoundingClientRect());
    const initial = resolveSpacePortalAnchor(canvas, snapshot.anchor);
    const { overlay, surface } = createSpaceTransitionOverlay(snapshot, initial);
    const duration = transitionDuration();
    try {
      await transitionPaint();
      overlay.classList.add('is-active');
      setSpaceTransitionRect(surface, expanded);
      await transitionPause(duration);
      await enter();
      await transitionPaint();
      overlay.classList.add('is-complete');
      await transitionPause(duration === 1 ? 1 : 180);
    } finally {
      overlay.remove();
    }
  };

  const playSpacePortalReturnTransition = async (
    pane: PaneState,
    snapshot: SpacePortalTransitionSnapshot,
    leave: () => Promise<void>,
  ) => {
    const expanded = usableSpaceTransitionRect(pane);
    const px = panePixi(pane);
    if (!expanded || !px) {
      await leave();
      return;
    }
    const { overlay, surface } = createSpaceTransitionOverlay(snapshot, expanded);
    overlay.classList.add('is-active');
    const duration = transitionDuration();
    try {
      await transitionPaint();
      await leave();
      await transitionPaint();
      const currentPixi = panePixi(pane);
      const canvas = currentPixi ? rectLike(currentPixi.app.canvas.getBoundingClientRect()) : expanded;
      overlay.classList.remove('is-active');
      overlay.classList.add('is-returning');
      setSpaceTransitionRect(surface, resolveSpacePortalAnchor(canvas, snapshot.anchor));
      await transitionPause(duration);
      overlay.classList.add('is-complete');
      await transitionPause(duration === 1 ? 1 : 150);
    } finally {
      overlay.remove();
    }
  };

  const showSpaceReferencePreview = async (sourcePane: PaneState, node: any) => {
    if (!isSpaceReferenceNode(node)) return;
    const load = paneGraphLoads.get(sourcePane);
    const resolved = await resolveSpaceReferenceTarget(node.spaceRef, paneLoadedTab(sourcePane), paneRuntimeGraph(sourcePane));
    if (paneGraphLoads.get(sourcePane) !== load) return;
    hydrateSpaceReferenceNode(node, resolved);
    if (resolved.status === 'broken') {
      showToast('引用的节点、片段或空间已经不存在', 'warning', 3800);
      draw();
      return;
    }
    const px = panePixi(sourcePane);
    const simNode = scopedPaneSimulationManager(sourcePane)?.getSim()?.nodes()
      .find((candidate: any) => candidate.id === node.id) || node;
    if (!px || !simNode) return;
    const nodeContent = node.spaceRef.kind === 'node' ? String(resolved.nodes[0]?.note || resolved.preview) : '';
    const content = node.spaceRef.kind === 'node'
      ? [`# ${resolved.label}`, '', nodeContent || '空白节点'].join('\n')
      : [`# ${resolved.label}`, '', `${resolved.nodes.length} 个节点 · ${resolved.edges.length} 条线`, '',
        ...resolved.nodes.slice(0, 48).map(candidate => `- ${candidate.label || candidate.id}`),
        ...(resolved.nodes.length > 48 ? ['', `另有 ${resolved.nodes.length - 48} 个节点…`] : [])].join('\n');
    showMedia(mediaOverlayContainer, { id: node.id, owner: px, pane: sourcePane.canvasContainer },
      resolved.label, 'md', content, mediaAccentForNode(node, getTheme(sourcePane.graphTheme)), () => {
      const screen = px.viewport.toScreen(simNode.x, simNode.y);
      const rect = px.app.canvas.getBoundingClientRect();
      return { x: rect.left + screen.x, y: rect.top + screen.y };
    }, () => { px.viewport.pause = true; }, () => { px.viewport.pause = false; }, true, () => draw());
    draw();
  };

  const focusSpaceReferenceTarget = (pane: PaneState, resolved: ResolvedSpaceReference) => {
    pane.spaceFocusNodeIds = resolved.reference.kind === 'fragment' ? [...resolved.nodeIds] : null;
    if (resolved.reference.kind === 'space') return;
    const load = paneGraphLoads.get(pane);
    setTimeout(() => {
      if (paneGraphLoads.get(pane) !== load) return;
      const targetGraph = paneRuntimeGraph(pane);
      const wanted = new Set(resolved.nodeIds);
      const targets = targetGraph.nodes.filter(candidate => wanted.has(String(candidate.id)));
      if (targets.length === 0) return;
      sharedState.setSelectedNodeIds?.(targets.map(candidate => candidate.id));
      pane.selNode = targets.length === 1 ? targets[0].id : null;
      fitPaneNodes(pane, targets, 420);
      draw();
    }, 620);
  };

  const captureReferenceSelection = (pane: PaneState): ReferenceJourneyState['selection'] => {
    if (!pane.selNode) return undefined;
    const selected = paneRuntimeGraph(pane).nodes.find(node => node.id === pane.selNode);
    if (!selected) return undefined;
    return {
      node: { id: selected.id, sourceRef: selected.sourceRef && { ...selected.sourceRef }, resourceRef: Boolean(selected.resourceRef) },
      vaultPath: vaultPathFromTabId(paneLoadedTab(pane)),
      inspectorCompact: pane === focusedPaneState() && editCtx.editPanel.style.display !== 'none'
        ? editCtx.prefersCompactSelection() : null,
    };
  };

  const openSpaceReferenceTarget = async (sourcePane: PaneState, node: any) => {
    if (!isSpaceReferenceNode(node)) return;
    // Double-click also produces ordinary tap/focus work. Capture the camera and
    // entrance synchronously so async source resolution cannot move either.
    const entryViewport = panePixi(sourcePane)?.viewport;
    const entryViewportState = entryViewport
      ? { centerX: entryViewport.center.x, centerY: entryViewport.center.y, scale: entryViewport.scale.x }
      : null;
    const selection = captureReferenceSelection(sourcePane);
    const entryPortalAnchor = captureSpacePortalAnchorForNode(sourcePane, node);
    const resolved = await resolveSpaceReferenceTarget(node.spaceRef, paneLoadedTab(sourcePane), paneRuntimeGraph(sourcePane));
    hydrateSpaceReferenceNode(node, resolved);
    if (resolved.status === 'broken') {
      showToast('引用目标已经不存在', 'warning', 3800);
      draw();
      return;
    }
    if (blockForTextDraft('进入引用')) return;
    if (focusedPaneIndex !== sourcePane.index) switchFocusedPane(sourcePane.index);
    const originTab = paneLoadedTab(sourcePane);
    const targetTab = normalizeSpaceGraphId(node.spaceRef.graph);
    if (sameGraphId(originTab, targetTab)) {
      focusSpaceReferenceTarget(sourcePane, resolved);
      showToast(node.spaceRef.kind === 'space' ? '这个入口指向当前空间' : '已定位到当前空间中的本体', 'info', 2400);
      return;
    }
    const stack = referenceJourneys.get(sourcePane.index) || [];
    if (navigationWouldCycle([...stack.map(item => item.originTab), originTab], targetTab)) {
      showToast('这个入口会回到当前进入路径，已阻止循环进入', 'warning', 3500);
      return;
    }
    const spaceTransition = captureSpacePortalTransition(sourcePane, node, resolved, entryPortalAnchor) || undefined;
    stack.push({
      originTab,
      originLabel: graphTabLabel(originTab),
      targetTab,
      targetLabel: resolved.label,
      targetKind: 'graph',
      viewport: entryViewportState,
      selection,
      spaceTransition,
    });
    referenceJourneys.set(sourcePane.index, stack);
    referenceNavigationInFlight.add(sourcePane.index);
    try {
      await playSpacePortalEntryTransition(sourcePane, spaceTransition || null, async () => {
        if (!await openTab(targetTab, sourcePane)) return;
        syncVaultSpaceBreadcrumb();
        focusSpaceReferenceTarget(sourcePane, resolved);
      });
    } finally {
      referenceNavigationInFlight.delete(sourcePane.index);
    }
    syncVaultSpaceBreadcrumb();
  };

  const placeResourceReferenceInGraph = async (
    targetTab: string,
    reference: ResourceReference,
    sourceNode = referenceSourceNode(reference),
  ): Promise<boolean> => {
    if (isVaultLocationTabId(targetTab)) return false;
    const runtime = runtimeRegistry.get(targetTab) || null;
    const owner = runtime
      ? allPaneOwners().find(candidate => (candidate.index === PANE_LEFT ? primaryRuntime : candidate.runtime) === runtime) || null
      : null;
    const viewport = owner ? panePixi(owner)?.viewport : null;
    const center = viewport?.center ?? { x: 0, y: 0 };
    const targetGraph = runtime?.graph ?? await readGraphData(targetTab);
    if (!targetGraph || targetGraph.settings?.sourceMode === 'vault-readonly') {
      showToast(`无法写入“${graphTabLabel(targetTab)}”`, 'warning', 3200);
      return false;
    }
    const node = createResourceReferenceNode(sourceNode, reference, { x: center.x, y: center.y });
    await hydrateResourceReferenceNodePreview(node);
    assignCreatedOrder(node, targetGraph.nodes);
    runtime?.undoManager.pushSnapshot(targetGraph);
    targetGraph.nodes.push(node);
    targetGraph.settings = {
      ...DEFAULT_SETTINGS,
      ...(targetGraph.settings || {}),
      semanticCardForms: {
        ...(targetGraph.settings?.semanticCardForms || {}),
        [node.id]: 'card',
      },
    };
    if (vaultIndex) reconcileGraphResourceReferences(targetGraph, vaultIndex, fileSystemMountPath || vaultIndex.rootPath);
    if (runtime) {
      scheduleSaveForRuntime(runtime);
      refreshRuntimeForReferenceChange(runtime);
    } else if (!await writeGraphData(targetTab, targetGraph)) {
      return false;
    }
    showToast(`已把“${node.label}”作为引用放入「${graphTabLabel(targetTab)}」`, 'success', 3200);
    return true;
  };

  referenceVaultPathIntoFocusedGraph = async (path: string, kind: VaultResourceKind) => {
    if (!vaultIndex) {
      showToast('请先打开 Vault 目录', 'warning', 3000);
      return;
    }
    const reference = resourceReferenceForPath(vaultIndex, path, kind);
    if (!reference) {
      showToast('这个资源已经不在 Vault 中', 'warning', 3200);
      return;
    }
    const pane = focusedPaneState();
    const destination = referenceDestinationTabs(pane)[0];
    if (!destination) {
      showToast('请先打开或创建一个可写图，再放入引用', 'warning', 4000);
      return;
    }
    await placeResourceReferenceInGraph(destination, reference);
  };

  refreshOpenResourceReferences = () => {
    if (!vaultIndex) return;
    const seen = new Set<GraphRuntime>();
    const previewJobs: Promise<void>[] = [];
    for (const runtime of runtimeRegistry.values()) {
      if (seen.has(runtime) || runtime.graph.settings?.sourceMode === 'vault-readonly') continue;
      seen.add(runtime);
      const report = reconcileGraphResourceReferences(runtime.graph, vaultIndex, fileSystemMountPath || vaultIndex.rootPath);
      if (report.repaired > 0 || report.cleaned > 0) scheduleSaveForRuntime(runtime);
      previewJobs.push(hydrateGraphResourceReferencePreviews(runtime.graph).then(changed => {
        if (changed) refreshRuntimeForReferenceChange(runtime);
      }));
    }
    draw();
    void Promise.all(previewJobs);
  };

  const showReferencePreview = async (sourcePane: PaneState, node: any) => {
    const load = paneGraphLoads.get(sourcePane);
    const reference = node?.resourceRef as ResourceReference | undefined;
    const excerpt = reference?.excerpt?.text;
    if (!reference || !excerpt && (!vaultIndex || !fileSystemMountPath)) {
      showToast('Vault 尚未连接，暂时无法读取引用', 'warning', 3500);
      return;
    }
    if (vaultIndex) reconcileGraphResourceReferences({ nodes: [node], edges: [], groups: [] }, vaultIndex, fileSystemMountPath || vaultIndex.rootPath);
    if (!excerpt && node._resourceReferenceStatus === 'broken') {
      showToast(`引用目标不存在：${reference.path}`, 'warning', 4200);
      draw();
      return;
    }
    const canResolveImages = reference.kind === 'markdown' && node._resourceReferenceStatus !== 'broken'
      && (!excerpt || vaultIndex && reference.excerptVault === markdownExcerptVaultKey(vaultIndex.rootPath));
    const imageResolver = canResolveImages ? vaultMarkdownImageResolverForNote(reference.path) : undefined;
    const px = sourcePane.index === PANE_LEFT ? pixi : sourcePane.pixi;
    const simNode = scopedPaneSimulationManager(sourcePane)?.getSim()?.nodes()
      .find((candidate: any) => candidate.id === node.id) || node;
    if (!px || !simNode) return;
    let type = reference.kind as any;
    let content = '';
    if (excerpt) {
      type = 'md';
      content = excerpt;
    } else if (reference.kind === 'folder' && vaultIndex) {
      type = 'md';
      content = resourceReferencePreviewMarkdown(reference, vaultIndex);
    } else if (reference.kind === 'markdown') {
      type = 'md';
      const raw = await readVaultTextForPreview(reference.path);
      if (typeof raw !== 'string') {
        showToast('无法读取 Markdown 原文', 'error', 3500);
        return;
      }
      content = markdownForVaultReferencePreview(raw, reference, node);
    } else if (reference.kind === 'graph' && vaultIndex) {
      type = 'md';
      const graphFile = vaultGraphFileName(vaultIndex, reference.path);
      const target = graphFile ? await readGraphData(graphFile) : null;
      content = target
        ? [`# ${reference.displayLabel || graphTabLabel(graphFile!)}`, '', `${target.nodes.length} 个节点 · ${target.edges.length} 条线 · ${target.groups.length} 个集合`, '',
          ...target.nodes.slice(0, 36).map((candidate: any) => `- ${candidate.label || candidate.id}`),
          ...(target.nodes.length > 36 ? ['', `另有 ${target.nodes.length - 36} 个节点…`] : [])].join('\n')
        : resourceReferencePreviewMarkdown(reference, vaultIndex);
    } else {
      content = vaultResourceForPath(reference.path)?.mediaUrl || joinVaultPath(fileSystemMountPath || vaultIndex?.rootPath || '', reference.path);
    }
    if (paneGraphLoads.get(sourcePane) !== load) return;
    const displayLabel = node.label || reference.displayLabel || reference.path;
    showMedia(mediaOverlayContainer, { id: node.id, owner: px, pane: sourcePane.canvasContainer,
      vaultMarkdownPath: reference.kind === 'markdown' && !excerpt && node.sourceRef?.kind === 'markdown'
        && normalizeVaultPath(node.sourceRef.path) === normalizeVaultPath(reference.path) ? reference.path : undefined,
      vaultMarkdownLinks: !excerpt && canResolveImages ? vaultMarkdownReaderLinks(sourcePane, reference.path) : undefined,
      vaultMarkdownReferencePreview: true },
      displayLabel, type, content, mediaAccentForNode(node, getTheme(sourcePane.graphTheme)), () => {
      const screen = px.viewport.toScreen(simNode.x, simNode.y);
      const rect = px.app.canvas.getBoundingClientRect();
      return { x: rect.left + screen.x, y: rect.top + screen.y };
    }, () => { px.viewport.pause = true; }, () => { px.viewport.pause = false; }, true, () => draw(), 'reader', !excerpt && vaultIndex && node._resourceReferenceStatus !== 'broken' && reference.kind !== 'folder' && (window as any).electronAPI?.openInObsidian ? {
      label: '在 Obsidian 中打开',
      onSelect: () => { void openVaultResourceInObsidian(reference.path, reference.block ? `^${reference.block}` : reference.heading); },
    } : undefined, null, vaultReaderEditAction(sourcePane, node), undefined, imageResolver);
    draw();
  };

  const referencedNodeAnchor = (targetGraph: GraphData, reference: ResourceReference): string | null => {
    const target = targetGraph.nodes.find((candidate: any) =>
      (reference.block && candidate.sourceRef?.block === reference.block)
      || (reference.headingPath && candidate.sourceRef?.headingPath === reference.headingPath)
      || (reference.heading?.includes('#') && String(candidate.sourceRef?.headingPath || '').endsWith(reference.heading))
      || (reference.heading && candidate.sourceRef?.heading === reference.heading)
      || (reference.line && candidate.sourceRef?.line === reference.line));
    return target ? String(target.id) : targetGraph.nodes[0] ? String(targetGraph.nodes[0].id) : null;
  };

  const resolveCrossSpaceTarget = async (sourcePane: PaneState, node: any): Promise<CrossSpaceTarget | null> => {
    if (isSpaceReferenceNode(node)) {
      const proxySource = node._localContextProxy;
      const ownerGraph = proxySource?.sourceGraph || paneLoadedTab(sourcePane);
      const ownerData = proxySource ? undefined : paneRuntimeGraph(sourcePane);
      const resolved = await resolveSpaceReferenceTarget(node.spaceRef, ownerGraph, ownerData);
      hydrateSpaceReferenceNode(node, resolved);
      if (resolved.status === 'broken' || resolved.nodes.length === 0) return null;
      const sourceGraph = normalizeSpaceGraphId(node.spaceRef.graph);
      return {
        sourceKey: `nodespace:${sourceGraph.toLocaleLowerCase('zh-CN')}`,
        sourceKind: 'nodespace',
        sourceLabel: resolved.label,
        sourceGraph,
        graph: { nodes: resolved.nodes, edges: resolved.edges, groups: [] },
        anchorNodeId: node.spaceRef.kind === 'node' ? node.spaceRef.nodeId : resolved.nodeIds[0],
      };
    }

    const reference = node?.resourceRef as ResourceReference | undefined;
    if (!reference || !vaultIndex) return null;
    reconcileGraphResourceReferences({ nodes: [node], edges: [], groups: [] }, vaultIndex, fileSystemMountPath || vaultIndex.rootPath);
    if (node._resourceReferenceStatus === 'broken') return null;
    let targetTab = '';
    if (reference.kind === 'folder') targetTab = vaultSpaceTabId(reference.path);
    else if (reference.kind === 'graph') targetTab = vaultGraphFileName(vaultIndex, reference.path) || '';
    else if (reference.kind === 'markdown') targetTab = vaultTabId(reference.path);
    else return null;
    if (!targetTab) return null;
    const targetGraph = await readGraphData(targetTab);
    if (!targetGraph || targetGraph.nodes.length === 0) return null;
    return {
      sourceKey: `vault:${targetTab.toLocaleLowerCase('zh-CN')}`,
      sourceKind: 'vault',
      sourceLabel: reference.displayLabel || graphTabLabel(targetTab),
      sourceGraph: targetTab,
      graph: targetGraph,
      anchorNodeId: referencedNodeAnchor(targetGraph, reference),
    };
  };

  expandCrossSpaceLocalContextForPane = async (pane, nodeId) => {
    if (pane.structureView || pane.activeMode !== 'auto') {
      showToast('跨空间上下文目前只在自动布局的整图中展开', 'info', 3200);
      return;
    }
    const entryNode = scopedPaneGraph(pane).nodes.find(candidate => String(candidate.id) === String(nodeId));
    if (!entryNode || (!isSpaceReferenceNode(entryNode) && !isResourceReferenceNode(entryNode))) {
      showToast('这张卡片没有可展开的空间引用', 'info', 2800);
      return;
    }
    const target = await resolveCrossSpaceTarget(pane, entryNode);
    if (!target) {
      showToast('引用目标不可用，或它不是可以展开为卡片的空间', 'warning', 3800);
      draw();
      return;
    }
    const branch = createCrossSpaceBranch(entryNode, target, LOCAL_CONTEXT_OPTIONS.maxPerStep);
    if (!branch) {
      showToast('引用目标中暂时没有可以展开的内容', 'info', 3000);
      return;
    }
    const previous = pane.localContext;
    let path: string[];
    if (!previous || !previous.members.some(member => member.id === String(entryNode.id))) {
      path = [String(entryNode.id)];
    } else {
      const entryPathIndex = previous.path.indexOf(String(entryNode.id));
      path = entryPathIndex >= 0
        ? previous.path.slice(0, entryPathIndex + 1)
        : [...previous.path, String(entryNode.id)];
    }
    if (path.includes(branch.anchorProxyId)) {
      showToast(`“${branch.sourceLabel}”已经在这条观察路径中`, 'info', 2600);
      return;
    }
    if (path.length + 1 > LOCAL_CONTEXT_OPTIONS.maxDepth) {
      showToast(`已经展开到 ${LOCAL_CONTEXT_OPTIONS.maxDepth} 层；可以先退回一层，再进入另一空间`, 'info', 3400);
      return;
    }
    const branches = [
      ...(pane.localContextProjection?.branches || []).filter(candidate => candidate.id !== branch.id),
      branch,
    ];
    installCrossSpaceProjection(pane, branches);
    const next = buildLocalContext(
      scopedPaneGraph(pane),
      localContextEchoes(pane),
      [...path, branch.anchorProxyId],
      LOCAL_CONTEXT_OPTIONS,
    );
    if (!next) {
      installCrossSpaceProjection(pane, branches.filter(candidate => candidate.id !== branch.id));
      return;
    }
    applyLocalContextState(pane, next, true);
    setTimeout(() => {
      const currentProjection = pane.localContextProjection;
      if (!currentProjection?.branches.some(candidate => candidate.id === branch.id)) return;
      const anchor = currentProjection.graph.nodes.find(candidate => String(candidate.id) === branch.anchorProxyId);
      if (anchor) revealPaneNodes(pane, [anchor], 300);
    }, 300);
    showToast(
      `已在原地展开“${branch.sourceLabel}” · ${branch.proxyNodes.length} 张卡片${branch.omittedCount ? ` · 另 ${branch.omittedCount} 张已收束` : ''}`,
      'success',
      3800,
    );
  };

  const focusEnteredReference = (pane: PaneState, reference: ResourceReference) => {
    if (!reference.heading && !reference.headingPath && !reference.block && !reference.line) return;
    const load = paneGraphLoads.get(pane);
    setTimeout(() => {
      if (paneGraphLoads.get(pane) !== load) return;
      const targetGraph = paneRuntimeGraph(pane);
      const resolution = resolveReferenceTarget(targetGraph.nodes, reference);
      if (resolution.status !== 'found') {
        showToast(resolution.status === 'ambiguous' ? '引用位置有多处匹配，未自动定位' : '未找到引用位置，已保留当前视图', 'warning', 3800);
        return;
      }
      const target = resolution.target;
      const viewport = panePixi(pane)?.viewport;
      if (!viewport) return;
      pane.selNode = target.id;
      viewport.moveCenter(target.x, target.y);
      draw();
    }, 620);
  };

  const openResourceReferenceTarget = async (sourcePane: PaneState, node: any) => {
    if (referenceNavigationInFlight.has(sourcePane.index)) return;
    const reference = node?.resourceRef as ResourceReference | undefined;
    if (reference?.excerpt) {
      await openMarkdownSourceEditor(sourcePane, node);
      return;
    }
    if (!reference || !vaultIndex) {
      showToast('Vault 尚未连接，暂时无法进入引用', 'warning', 3500);
      return;
    }
    // Capture before reconciliation/opening can trigger a redraw or auto-layout.
    // Explicit Obsidian-link cards therefore return to the exact visual doorway.
    const entryViewport = panePixi(sourcePane)?.viewport;
    const entryViewportState = entryViewport
      ? { centerX: entryViewport.center.x, centerY: entryViewport.center.y, scale: entryViewport.scale.x }
      : null;
    const selection = captureReferenceSelection(sourcePane);
    const entryAnchor = node?._obsidianLinkRole ? captureSpacePortalAnchorForNode(sourcePane, node) : null;
    if (node._obsidianLinkRole && paneRuntimeGraph(sourcePane).settings?.sourceMode === 'vault-readonly') {
      if (node._obsidianLinkStatus !== 'resolved' || vaultResourceForPath(reference.path)?.kind !== reference.kind) {
        node._resourceReferenceStatus = 'broken';
      }
    } else {
      reconcileGraphResourceReferences({ nodes: [node], edges: [], groups: [] }, vaultIndex, fileSystemMountPath || vaultIndex.rootPath);
    }
    if (node._resourceReferenceStatus === 'broken') {
      showToast(`引用目标不存在：${reference.path}`, 'warning', 4200);
      draw();
      return;
    }
    if (reference.kind === 'image' || reference.kind === 'audio' || reference.kind === 'video' || reference.kind === 'pdf') {
      await showReferencePreview(sourcePane, node);
      return;
    }
    if (blockForTextDraft('进入引用')) return;
    if (focusedPaneIndex !== sourcePane.index) switchFocusedPane(sourcePane.index);
    const originTab = paneLoadedTab(sourcePane);
    let targetTab = '';
    if (reference.kind === 'folder') targetTab = vaultSpaceTabId(reference.path);
    else if (reference.kind === 'graph') targetTab = vaultGraphFileName(vaultIndex, reference.path) || '';
    else targetTab = vaultTabId(reference.path);
    if (!targetTab) {
      showToast('引用目标不在当前图文件夹中', 'warning', 3500);
      return;
    }
    if (originTab === targetTab) {
      showToast('这个引用指向当前图', 'info', 2200);
      return;
    }
    const viewport = panePixi(sourcePane)?.viewport;
    const referenceTransition = node?._obsidianLinkRole
      ? captureVaultReferenceTransition(sourcePane, node, reference, entryAnchor)
      : null;
    const stack = referenceJourneys.get(sourcePane.index) || [];
    const graphPath = [...stack.map(item => item.originTab), originTab];
    if (navigationWouldCycle(graphPath, targetTab)) {
      showToast('这个入口会回到当前进入路径，已阻止循环进入', 'warning', 3500);
      return;
    }
    stack.push({
      originTab,
      originLabel: graphTabLabel(originTab),
      targetTab,
      targetLabel: reference.displayLabel || graphTabLabel(targetTab),
      targetKind: isVaultLocationTabId(targetTab) ? 'vault' : 'graph',
      viewport: entryViewportState || (viewport ? { centerX: viewport.center.x, centerY: viewport.center.y, scale: viewport.scale.x } : null),
      selection,
      ...(referenceTransition ? { spaceTransition: referenceTransition } : {}),
    });
    referenceJourneys.set(sourcePane.index, stack);
    referenceNavigationInFlight.add(sourcePane.index);
    try {
      await playSpacePortalEntryTransition(sourcePane, referenceTransition, async () => {
        if (!await openTab(targetTab, sourcePane)) {
          stack.pop();
          if (!stack.length) referenceJourneys.delete(sourcePane.index);
          return;
        }
        syncVaultSpaceBreadcrumb();
        focusEnteredReference(sourcePane, reference);
      });
    } finally {
      referenceNavigationInFlight.delete(sourcePane.index);
    }
    syncVaultSpaceBreadcrumb();
  };

  returnFromResourceReference = async () => {
    const pane = focusedPaneState();
    const stack = referenceJourneys.get(pane.index) || [];
    const journey = stack[stack.length - 1];
    if (!journey || referenceNavigationInFlight.has(pane.index)) return;
    const leave = async () => {
      if (!await openTab(journey.originTab, pane) || paneLoadedTab(pane) !== journey.originTab) return;
      stack.pop();
      if (!stack.length) referenceJourneys.delete(pane.index);
      const selection = journey.selection;
      if (selection) {
        const { nodes } = paneRuntimeGraph(pane);
        const vaultPath = vaultPathFromTabId(journey.originTab);
        const selected = selection.vaultPath && vaultPath
          ? findRelocatedVaultNode(selection.node, nodes, selection.vaultPath, vaultPath)
          : nodes.find(node => node.id === selection.node.id);
        if (selected) {
          pane.selNode = selected.id;
          pane.selEdge = pane.selGroup = null;
          if (selection.inspectorCompact !== null && pane === focusedPaneState()) {
            fillNode(selected.id, selection.inspectorCompact ? 'compact' : undefined);
          }
        }
      }
      const viewport = panePixi(pane)?.viewport;
      if (viewport && journey.viewport) {
        viewport.setZoom(journey.viewport.scale, false);
        viewport.moveCenter(journey.viewport.centerX, journey.viewport.centerY);
      }
      draw();
      syncVaultSpaceBreadcrumb();
    };
    referenceNavigationInFlight.add(pane.index);
    try {
      if (journey.spaceTransition) await playSpacePortalReturnTransition(pane, journey.spaceTransition, leave);
      else await leave();
    } finally {
      referenceNavigationInFlight.delete(pane.index);
    }
    syncVaultSpaceBreadcrumb();
  };

  interface ImageReaderSession {
    graph: GraphData;
    view: OverviewView;
    isCurrent: () => boolean;
    batch?: ImportedImageBatch;
  }

  function startImageReaderSession(pane: PaneState, layers: PixiLayers): ImageReaderSession {
    const { viewport } = layers;
    const graph = scopedPaneGraph(pane), file = paneLoadedTab(pane), mode = pane.activeMode;
    const load = paneGraphLoads.get(pane), scope = mountedStorageScope;
    viewport.plugins.remove('animate');
    viewport.plugins.get('decelerate')?.reset();
    return { graph, view: readOverviewView(layers), batch: recentImageBatches.get(pane), isCurrent: () => focusedPaneState() === pane
      && panePixi(pane) === layers && scopedPaneGraph(pane) === graph && paneLoadedTab(pane) === file
      && pane.activeMode === mode && paneGraphLoads.get(pane) === load && mountedStorageScope === scope
      && !pane.textViewActive && !workbenchHome.element.open && layers.app.canvas.isConnected };
  }

  function connectedImageNodes(layers: PixiLayers, graph: GraphData, id: string) {
    const visible = canvasHitVisibility.get(layers);
    if (visible?.graph !== graph || visible.hiddenNodes.has(id)) return [];
    const ids = new Set<string>();
    for (const row of collectNodeRelations(graph, id)?.rows ?? []) {
      if (!visible.edgeGeometry.has(row.edge)) continue;
      const other = row.sourceId === id ? row.targetId : row.sourceId;
      if (other !== id && !visible.hiddenNodes.has(other)) ids.add(other);
    }
    return graph.nodes.filter(node => ids.has(node.id) && node.mediaType === 'image' && !node._dying);
  }

  function returnFromImageReader(pane: PaneState, layers: PixiLayers, session: ImageReaderSession, id: string) {
    if (!session.isCurrent() || canvasHitVisibility.get(layers)?.hiddenNodes.has(id)) return;
    const position = routeNodePosition(pane, id);
    if (!position || !session.graph.nodes.some(node => node.id === id && !node._dying)) return;
    const { viewport } = layers;
    const { scale, centerX, centerY } = session.view;
    viewport.plugins.remove('animate');
    viewport.plugins.get('decelerate')?.reset();
    if (viewport.scale.x !== scale) viewport.setZoom(scale, false);
    viewport.moveCenter(centerX, centerY);
    const screen = viewport.toScreen(position.x, position.y);
    const canvas = layers.app.canvas.getBoundingClientRect();
    if (screen.x < 0 || screen.x > viewport.screenWidth || screen.y < graphTopClearance(canvas) || screen.y > viewport.screenHeight) {
      revealPaneNodes(pane, [position], 0);
    }
    if (pane.selNode !== id || pane.selEdge !== null || pane.selGroup) {
      clearEd();
      pane.selNode = id;
      pane.selEdge = pane.selGroup = null;
      syncFocusedCommands();
    }
    focusPaneCanvas(pane);
  }

  const openVaultNodeContent = (sourcePane: PaneState, node: any, editable = false, imageSession?: ImageReaderSession,
    batchFocus?: 'previous' | 'next') => {
    if (!node?.mediaType) return;
    const px = sourcePane.index === PANE_LEFT ? pixi : sourcePane.pixi;
    const manager = scopedPaneSimulationManager(sourcePane);
    const simNode = manager?.getSim()?.nodes()?.find((candidate: any) => candidate.id === node.id) || node;
    if (!px || !simNode) return;
    const session = node.mediaType === 'image' ? imageSession ?? startImageReaderSession(sourcePane, px) : undefined;
    if (session && !imageSession && sourcePane === focusedPaneState() && editCtx.editPanel.style.display !== 'none') {
      void saveCurrent();
      clearEd();
      sourcePane.selNode = node.id;
      syncFocusedCommands();
    }
    const displayLabel = resolveNodeDisplayLabel(
      node,
      new Map(sourcePane.graph.nodes.map((candidate: any) => [candidate.id, candidate])),
    );
    let displayUrl = node.mediaUrl || '';
    if (displayUrl && /^[A-Z]:[\\/]/.test(displayUrl)) {
      displayUrl = toFileUrl(displayUrl);
    }
    const imageChoice = (other: GraphData['nodes'][number]) => ({
      id: other.id, label: String(other.label ?? '').trim() || '未命名节点',
    });
    const neighbors = session && connectedImageNodes(px, session.graph, node.id).map(imageChoice);
    const readBatch = () => {
      if (!session?.batch || recentImageBatches.get(sourcePane) !== session.batch || !session.isCurrent()) return;
      const visibility = canvasHitVisibility.get(px);
      if (visibility?.graph !== session.graph) return;
      return session.batch.read(session.graph, node, other => !visibility.hiddenNodes.has(other.id));
    };
    showMedia(mediaOverlayContainer, { id: node.id, owner: px, pane: sourcePane.canvasContainer,
      vaultMarkdownPath: node.mediaType === 'md' && node.sourceRef?.kind === 'markdown' ? node.sourceRef.path : undefined,
      vaultMarkdownLinks: node.mediaType === 'md' && node.sourceRef?.kind === 'markdown'
        ? vaultMarkdownReaderLinks(sourcePane, node.sourceRef.path) : undefined },
      displayLabel, node.mediaType, displayUrl, mediaAccentForNode(node, getTheme(sourcePane.graphTheme)), () => {
      const screen = px.viewport.toScreen(simNode.x, simNode.y);
      const rect = px.app.canvas.getBoundingClientRect();
      return { x: rect.left + screen.x, y: rect.top + screen.y };
    }, () => { px.viewport.pause = true; }, () => { px.viewport.pause = false; }, !editable || paneRuntimeGraph(sourcePane).settings?.sourceMode === 'vault-readonly', reason => {
      if (session && reason === 'dismiss') returnFromImageReader(sourcePane, px, session, node.id);
      draw();
    }, 'reader', node.sourceRef?.path && (window as any).electronAPI?.openInObsidian ? {
      label: '在 Obsidian 中打开',
      onSelect: () => { void openVaultResourceInObsidian(node.sourceRef.path, node.sourceRef.block ? `^${node.sourceRef.block}` : node.sourceRef.heading); },
    } : undefined, editable ? mediaTextEditorForPane(sourcePane, node, 'mediaUrl') : null, vaultReaderEditAction(sourcePane, node),
    session && (neighbors?.length || session.batch) ? {
      neighbors: neighbors ?? [],
      continuing: Boolean(imageSession),
      open: id => {
        if (!session.isCurrent()) return;
        const next = connectedImageNodes(px, session.graph, node.id).find(other => other.id === id);
        if (next) openVaultNodeContent(sourcePane, next, editable, session);
      },
      batch: session.batch ? {
        read: () => {
          const state = readBatch();
          if (!state) return;
          return { index: state.index, count: state.count,
            previous: state.previous && imageChoice(state.previous), next: state.next && imageChoice(state.next) };
        },
        open: (id, direction) => {
          const target = readBatch()?.[direction];
          if (target?.id === id) openVaultNodeContent(sourcePane, target, editable, session, direction);
        },
        focus: batchFocus,
      } : undefined,
    } : undefined, node.mediaType === 'md' && node.sourceRef?.kind === 'markdown'
      ? vaultMarkdownImageResolverForNote(node.sourceRef.path) : undefined);
    draw();
  };

  function syncCanvasImages(pane: PaneState) {
    const layers = panePixi(pane), scene = layers && canvasImageScenes.get(layers);
    const visibility = layers && canvasHitVisibility.get(layers);
    if (!layers || !scene?.images.length || visibility?.graph !== scene.graph || pane.textViewActive || pane.linkMode
      || pane.draggingNode || tidyPreview || graphPathSession || overview.open || hasOpenContextMenu() || hoveredMedia?.owner === layers
      || appShell.classList.contains('is-markdown-editor-open') || document.documentElement.classList.contains('has-media-reader')
      || document.querySelector('.ns-home[open], .fg-workbench-handoff, [aria-modal="true"]')) {
      imagePreviews.sync();
      return;
    }
    const chosen = scene.images.find(({ node }) => node.id === pane.selNode);
    const { viewport } = layers;
    if (!chosen && viewport.scale.x < 1.6) { imagePreviews.sync(); return; }
    const canvas = layers.app.canvas.getBoundingClientRect();
    if (canvas.width < 155 || canvas.height < 175) { imagePreviews.sync(); return; }
    const visual = window.visualViewport;
    const frame: EdgeCaptionArea = {
      left: Math.max(canvas.left, visual?.offsetLeft ?? 0) + 11,
      right: Math.min(canvas.right, (visual?.offsetLeft ?? 0) + (visual?.width ?? innerWidth)) - 11,
      top: Math.max(canvas.top + graphTopClearance(canvas), visual?.offsetTop ?? 0) + 10,
      bottom: Math.min(canvas.bottom, (visual?.offsetTop ?? 0) + (visual?.height ?? innerHeight)) - 13,
    };
    const dock = document.querySelector('.fg-mobile-toolbar')?.getBoundingClientRect();
    if (dock?.width && dock.right > frame.left && dock.left < frame.right && dock.top > frame.top) {
      frame.bottom = Math.min(frame.bottom, dock.top - 9);
    }
    const sx = canvas.width / (viewport.screenWidth || canvas.width);
    const sy = canvas.height / (viewport.screenHeight || canvas.height);
    const toScreen = (x: number, y: number) => {
      const point = viewport.toScreen(x, y);
      return { x: canvas.left + point.x * sx, y: canvas.top + point.y * sy };
    };
    const cx = (frame.left + frame.right) / 2, cy = (frame.top + frame.bottom) / 2;
    const candidates = (chosen ? [chosen] : scene.images).flatMap(record => {
      const { live, node } = record;
      if (visibility.hiddenNodes.has(node.id) || !Number.isFinite(live.x) || !Number.isFinite(live.y)) return [];
      const point = toScreen(live.x, live.y);
      if (point.x < frame.left || point.x > frame.right || point.y < frame.top || point.y > frame.bottom) return [];
      const source = imagePreviewSource(String(node.mediaUrl ?? ''), window.location.origin);
      if (!chosen && (!source || source.kind === 'remote')) return [];
      return [{ ...record, source, distance: (point.x - cx) ** 2 + (point.y - cy) ** 2 }];
    }).sort((a, b) => a.distance - b.distance).slice(0, 6);
    if (!candidates.length) { imagePreviews.sync(); return; }

    function footprint(live: GraphData['nodes'][number]): EdgeCaptionArea {
      const card = pane.activeMode === 'auto' && live._semanticCard?.form === 'card' ? live._semanticCard : undefined;
      const r = getNodeVisualRadius(live), w = card ? card.width / 2 : r, h = card ? card.height / 2 : r;
      const a = toScreen(live.x - w, live.y - h), b = toScreen(live.x + w, live.y + h);
      const box = { left: a.x, top: a.y, right: b.x, bottom: b.y };
      const title = renderedNodeTitleHitBounds(scene!.sprites.get(live.id), viewport);
      if (title) {
        const start = toScreen(title.left, title.top), end = toScreen(title.right, title.bottom);
        box.left = Math.min(box.left, start.x); box.top = Math.min(box.top, start.y);
        box.right = Math.max(box.right, end.x); box.bottom = Math.max(box.bottom, end.y);
      }
      return box;
    }
    const targets: CanvasImageTarget[] = candidates.map(({ live, node, title, source }) => {
      const resource = node.sourceRef?.path && vaultResourceForPath(node.sourceRef.path);
      return {
        id: node.id, source, title: title || '图片', box: footprint(live),
        version: resource ? coverFileVersion(resource) : undefined,
        open: () => {
          if (focusedPaneState() === pane && scopedPaneGraph(pane) === scene.graph
            && scene.graph.nodes.includes(node)) openVaultNodeContent(pane, node, true);
        },
      };
    });
    const vicinity = targets.map(({ box }) => ({
      left: box.left - 194, right: box.right + 194, top: box.top - 158, bottom: box.bottom + 158,
    }));
    const obstacles: EdgeCaptionArea[] = [];
    for (const live of scene.nodes) {
      if (!Number.isFinite(live.x) || !Number.isFinite(live.y) || visibility.hiddenNodes.has(live.id)) continue;
      const p = toScreen(live.x, live.y);
      const margin = Math.min(150, (live._semanticCard?.width || 50) * viewport.scale.x);
      if (!vicinity.some(box => p.x >= box.left - margin && p.x <= box.right + margin
        && p.y >= box.top - margin && p.y <= box.bottom + margin)) continue;
      obstacles.push(footprint(live));
    }
    for (const control of document.querySelectorAll('.fg-inspector, .fg-node-note-preview:not([hidden]), .fg-sidebar')) {
      const rect = control.getBoundingClientRect();
      if (rect.width && rect.height) obstacles.push(rect);
    }
    const strokes: PreviewStroke[] = [];
    for (const edge of visibility.edgeGeometry.values()) {
      const { route, clearance, captionPlacement } = edge;
      if (captionPlacement && edge.caption?.visible && edge.caption.renderable) {
        const { left, top, right, bottom } = captionPlacement.bounds;
        const a = toScreen(left, top), b = toScreen(right, bottom);
        obstacles.push({ left: a.x, top: a.y, right: b.x, bottom: b.y });
      }
      const a = toScreen(route.start.x, route.start.y), b = toScreen(route.end.x, route.end.y);
      const pad = viewport.scale.x * 62;
      if (!vicinity.some(box => Math.min(a.x, b.x) <= box.right + pad && Math.max(a.x, b.x) >= box.left - pad
        && Math.min(a.y, b.y) <= box.bottom + pad && Math.max(a.y, b.y) >= box.top - pad)) continue;
      const points = clearance?.points ?? (route.kind === 'line' ? [route.start, route.end] : sampleSemanticEdgeRoute(route, 8));
      let start = a;
      for (let i = 1; i < points.length; i++) {
        const end = toScreen(points[i].x, points[i].y);
        if (vicinity.some(box => segmentRectangleSpan(box, start, end))) strokes.push([start, end]);
        start = end;
      }
    }
    imagePreviews.sync({ scope: mountedStorageScope ?? 'local', frame, targets, selected: Boolean(chosen), obstacles, strokes });
  }

  const openVaultProjectionTarget = async (sourcePane: PaneState, node: any) => {
    const source = node?.sourceRef as VaultSourceRef | undefined;
    if (!source?.path && source?.kind !== 'folder') return;
    if (focusedPaneIndex !== sourcePane.index) switchFocusedPane(sourcePane.index);
    if (source.kind === 'folder') {
      await openTab(vaultSpaceTabId(source.path));
      return;
    }
    if (source.kind === 'graph') {
      const graphFile = vaultIndex ? vaultGraphFileName(vaultIndex, source.path) : null;
      if (!graphFile) {
        showToast('这个图不在当前图文件夹中', 'warning', 3500);
        return;
      }
      await openTab(graphFile);
      return;
    }
    await openTab(vaultTabId(source.path));
  };

  const onContextMenu = (menuPane: PaneState, type: 'blank'|'node'|'edge'|'group', id: string | null, screenX: number, screenY: number) => {
    const items: ContextMenuItem[] = [];
    const { left, top } = appShell.getBoundingClientRect();
    const mx = screenX - left, my = screenY - top;
    const presentMenu = () => {
      if (items.length === 0) return;
      closeHoveredMedia();
      if (type === 'node') {
        const { commands, remaining } = nodeContextActions(items);
        if (commands.length) showContextWheel(appShell, mx, my, commands, remaining, items);
        else showActionWheel(appShell, mx, my, items, { label: '节点操作' });
      } else {
        const label = { blank: '画布操作', edge: '连线操作', group: '分组操作' }[type];
        showActionWheel(appShell, mx, my, items, { label });
      }
    };
    const focusedPane = menuPane;
    const targetPane = menuPane.index === PANE_LEFT ? null : menuPane;
    const isExtra = menuPane.index !== PANE_LEFT;
    const _g = scopedPaneGraph(focusedPane);
    const _runtime = targetPane?.runtime ?? primaryRuntime;
    const _runtimeGraph = _runtime.graph;
    const _px = targetPane?.pixi ?? pixi!;
    const _sm = scopedPaneSimulationManager(focusedPane);
    const projectedNode = type === 'node' && id ? _g.nodes.find(candidate => String(candidate.id) === String(id)) : null;
    const projectedEdge = type === 'edge' && id !== null ? _g.edges[Number(id)] : null;
    if (type === 'blank' && focusedPane.localContext) {
      items.push({ label: focusedPane.localContextProjection ? '跨空间局部视图 · 不修改原图' : '局部视图 · 不修改观察范围', disabled: true });
      if (focusedPane.localContext.path.length > 1) {
        items.push({ label: '退回上一层', action: () => backLocalContextForPane(focusedPane) });
      }
      items.push({ label: '收束并返回整图', action: () => closeLocalContextForPane(focusedPane) });
      presentMenu();
      return;
    }
    if (isCrossSpaceProxyNode(projectedNode) || isCrossSpaceProxyEdge(projectedEdge)) {
      const source = projectedNode?._localContextProxy;
      items.push({
        label: source ? `临时投影 · 来自“${source.sourceLabel}”` : '跨空间临时关系',
        disabled: true,
      });
      if (projectedNode) {
        if (projectedNode.resourceRef?.kind === 'markdown' || projectedNode.sourceRef?.kind === 'markdown') {
          items.push({ label: '编辑 Markdown 原文', action: () => { void openMarkdownSourceEditor(focusedPane, projectedNode); } });
        }
        items.push({ label: '从这里继续观察', action: () => openLocalContextForPane(focusedPane, String(projectedNode.id)) });
        if (isSpaceReferenceNode(projectedNode) || isResourceReferenceNode(projectedNode)) {
          items.push({ label: '在此展开下一空间', action: () => { void expandCrossSpaceLocalContextForPane(focusedPane, String(projectedNode.id)); } });
        }
      }
      if ((focusedPane.localContext?.path.length || 0) > 1) {
        items.push({ label: '退回上一层', action: () => backLocalContextForPane(focusedPane) });
      }
      items.push({ label: '收束局部空间', action: () => closeLocalContextForPane(focusedPane) });
      presentMenu();
      return;
    }
    if ((type === 'node' && isPaneStructureProxyNode(focusedPane.structureView, id))
      || (type === 'edge' && isPaneStructureProxyEdge(focusedPane.structureView, id === null ? null : Number(id)))) {
      items.push({ label: '只读入口（退出内部视图后编辑）', disabled: true });
      items.push({ label: '返回整图', action: () => exitStructureForPane(focusedPane, true) });
      presentMenu();
      return;
    }
    if (_runtimeGraph.settings?.sourceMode === 'vault-readonly') {
      if (type === 'node' && id) {
        const node = _runtimeGraph.nodes.find(candidate => candidate.id === id);
        if (isResourceReferenceNode(node) && node._obsidianLinkStatus === 'resolved' && node._resourceReferenceStatus !== 'broken'
          && (node.resourceRef.kind === 'markdown' || node.resourceRef.kind === 'graph')) {
          items.push({ label: '进入引用', action: () => { void openResourceReferenceTarget(focusedPane, node); } });
        }
        const source = node?.sourceRef as VaultSourceRef | undefined;
        const reference = source ? createVaultResourceReference(source, vaultIndex) : null;
        const referenceNode = reference ? { ...node, resourceRef: reference, _resourceReferenceStatus: 'ok' } : null;
        const projectionTarget = markdownProjectionTarget(focusedPane, node);
        if (projectionTarget?.kind === 'section') {
          items.push({ label: '修改标题', action: () => { void openMarkdownSourceEditor(focusedPane, node, 'title'); } });
        }
        if (projectionTarget) {
          items.push({ label: '修改内容', action: () => { void openMarkdownSourceEditor(focusedPane, node, 'body'); } });
        }
        if (reference && referenceNode) {
          if (source?.kind === 'markdown' && canReadMarkdownSource()) {
            items.push({ label: (window as any).electronAPI?.writeFile ? '编辑原文' : '查看原文', action: () => { void openMarkdownSourceEditor(focusedPane, node); } });
          }
          const destinations = referenceDestinationTabs(focusedPane);
          if (destinations.length === 1) {
            items.push({
              label: `放入「${graphTabLabel(destinations[0])}」`,
              action: () => { void placeResourceReferenceInGraph(destinations[0], reference, node); },
            });
          } else if (destinations.length > 1) {
            items.push({
              label: '作为引用放入图',
              children: destinations.map(destination => ({
                label: graphTabLabel(destination),
                action: () => { void placeResourceReferenceInGraph(destination, reference, node); },
              })),
            });
          } else {
            items.push({ label: '先打开一个可写图，才能放入引用', disabled: true });
          }
          items.push({ label: source?.kind === 'folder' ? '预览文件夹' : source?.kind === 'graph' ? '预览图摘要' : '快速预览', action: () => { void showReferencePreview(focusedPane, referenceNode); } });
          if (source?.kind === 'folder' || source?.kind === 'markdown' || source?.kind === 'graph') {
            items.push({ label: source.kind === 'folder' ? '进入文件夹空间' : source.kind === 'graph' ? '打开图空间' : '进入 Markdown 空间', action: () => { void openVaultProjectionTarget(focusedPane, node); } });
          }
        } else if (node?.mediaType) {
          items.push({ label: node.mediaType === 'md' ? '阅读全文/小节' : '打开媒体', action: () => openVaultNodeContent(focusedPane, node) });
        }
        if (source?.kind === 'markdown' && (window as any).electronAPI?.openInObsidian) {
          items.push({ label: '在 Obsidian 中打开原文', action: () => { void openVaultResourceInObsidian(source.path, source.block ? `^${source.block}` : source.heading); } });
        }
        if (!projectionTarget) items.push({ label: '由 Vault 原文生成', disabled: true });
      } else {
        items.push({ label: '关系来自 Markdown 原文', disabled: true });
      }
      presentMenu();
      return;
    }
    const _getSim = () => _sm?.getSim();
    const _saveUndo = () => (targetPane?.undoManager ?? undoManager).pushSnapshot(_runtimeGraph);
    const captureReferenceEditGuard = (node: any, readPointer: () => unknown, extra = () => true) => {
      const identity = readPaneViewIdentity(focusedPane);
      if (!identity || identity.graph !== _runtimeGraph || identity.scopedGraph !== _g || !_runtimeGraph.nodes.includes(node)) return null;
      const lease = captureViewLease(identity);
      const scope = mountedStorageScope;
      const original = JSON.stringify(readPointer());
      return () => lease.isCurrent(readPaneViewIdentity(focusedPane)) && scope === mountedStorageScope
        && !mountWritesPaused && !workspaceMutations.switching && canMutateCanvasPane(focusedPane)
        && _runtimeGraph.nodes.includes(node) && JSON.stringify(readPointer()) === original && extra();
    };
    const _initSim = () => _sm.initSim();
    if (type === 'node' || type === 'blank') items.push(...routeMenuCommands(focusedPane, type, id));
    if (type === 'node' && id) {
      const path = graphPathCommand(focusedPane, _g, id);
      if (path) items.push(path);
    }
    if (type === 'node' && id && collectNodeRelations(_g, id)?.rows.length) {
      items.push({ label: '查看关系', icon: 'context', action: () => openNodeRelations(focusedPane, _g, id) });
    }
    if (type === 'blank') {
      items.push(...graphDraftMenuCommands(focusedPane));
      if (focusedPane.structureView) {
        items.push({ label: '返回整图', action: () => exitStructureForPane(focusedPane, true) });
        presentMenu();
        return;
      }
      const print = graphPrintAction(focusedPane);
      if (print) items.push(print);
      // 复制框选节点
      if (sharedState.selectedNodeIds.length >= 1) {
        const selectedIds = [...sharedState.selectedNodeIds];
        const destinations = compositionDestinationTabs(focusedPane);
        if (destinations.length > 0) {
          items.push({
            label: `共享所选到其他空间 (${selectedIds.length})`,
            children: destinations.map(destination => ({
              label: graphTabLabel(destination),
              action: () => { void shareNodesToSpace(focusedPane, selectedIds, destination); },
            })),
          });
          items.push({
            label: `将所选作为整体入口 (${selectedIds.length})`,
            children: destinations.map(destination => ({
              label: graphTabLabel(destination),
              action: () => { void placeFragmentPortal(focusedPane, selectedIds, destination); },
            })),
          });
        }
        items.push({
          label: `复制所选 (${sharedState.selectedNodeIds.length})`,
          action: () => {
            const selIds = new Set(sharedState.selectedNodeIds);
            const selNodes = _g.nodes.filter(n => selIds.has(n.id));
            const selEdges = _g.edges.filter(e => {
              const s = typeof e.source === 'object' ? (e.source as any).id : e.source;
              const t = typeof e.target === 'object' ? (e.target as any).id : e.target;
              return selIds.has(s) && selIds.has(t);
            });
            sharedState.nodeClipboard = {
              nodes: JSON.parse(JSON.stringify(selNodes)),
              edges: JSON.parse(JSON.stringify(selEdges)),
            };
            showToast(`已复制 ${selNodes.length} 个节点${selEdges.length ? `及 ${selEdges.length} 条内部边` : ''}`, 'success');
          },
        });
      }
      const spaceDestinations = compositionDestinationTabs(focusedPane);
      if (spaceDestinations.length > 0) {
        items.push({
          label: '将当前空间作为入口',
          children: spaceDestinations.map(destination => ({
            label: graphTabLabel(destination),
            action: () => { void placeWholeSpacePortal(focusedPane, destination); },
          })),
        });
      }
      // 粘贴剪贴板节点
      if (sharedState.nodeClipboard && sharedState.nodeClipboard.nodes.length > 0) {
        items.push({
          id: 'paste-nodes',
          label: `粘贴 (${sharedState.nodeClipboard.nodes.length} 节点)`,
          action: () => {
            if (!sharedState.nodeClipboard || !canMutateCanvasPane(focusedPane) || paneRuntimeGraph(focusedPane) !== _runtimeGraph) return;
            const center = _px?.viewport?.center ?? { x: 0, y: 0 };
            try {
              const copy = prepareGraphCopy(_runtimeGraph, sharedState.nodeClipboard, center);
              if (commitCreatedPaneNodes(focusedPane, _runtimeGraph, copy.nodes, null, copy.edges))
                showToast(`已粘贴 ${copy.nodes.length} 个节点${copy.edges.length ? `及 ${copy.edges.length} 条边` : ''}`, 'success');
            } catch (error) {
              console.warn('[nodespace] Paste:', error);
              showToast('无法粘贴，请重新复制节点后再试', 'info');
            }
          },
        });
      }
      items.push({
        label: '新建节点',
        icon: 'child',
        action: () => {
          const center = _px?.viewport?.center ?? { x: 0, y: 0 };
          const cx = center.x, cy = center.y;
          const node = { id: createNodeId(_runtimeGraph.nodes), label: '新记录', headingLevel: 6, tags: [], x: cx, y: cy, _isNew: true };
          if (commitCreatedPaneNodes(focusedPane, _runtimeGraph, [node], null)) beginNodeTitleEditForPane(focusedPane, node.id, true);
        },
      });
    } else if (type === 'node' && id) {
      const node = _g.nodes.find(n => n.id === id);
      if (node && canMutateCanvasPane(focusedPane)) {
        items.push({ id: 'edit-note', label: '修改内容', icon: 'edit', action: () => beginNodeNoteEditForPane(focusedPane, id) });
      }
      if (node && focusedPane.activeMode === 'auto' && !focusedPane.structureView && !isStructureNode(node)) {
        const inCurrentContext = focusedPane.localContext?.members.some(member => member.id === id) ?? false;
        items.push({
          label: focusedPane.localContext
            ? inCurrentContext ? '从这里继续展开上下文' : '以此为新的局部起点'
            : '展开局部上下文',
          action: () => openLocalContextForPane(focusedPane, id),
        });
        if (focusedPane.localContext) {
          items.push({ label: '收束局部空间', action: () => closeLocalContextForPane(focusedPane) });
          items.push({ separator: true });
        }
      }
      const spaceReference = isSpaceReferenceNode(node) ? node.spaceRef : null;
      const oldSpace = pendingSpaceReference(node) || (spaceReference && node._spaceReferenceStatus === 'broken' ? spaceReference : null);
      if (oldSpace) {
        items.push({ label: `待关联空间 · ${oldSpace.graph}`, disabled: true });
        items.push({ label: '手动选择空间引用目标…', action: async () => {
          if (!canMutateCanvasPane(focusedPane) || blockForTextDraft('重新关联空间引用')) return;
          const stillCurrent = captureReferenceEditGuard(node, () => node.spaceRef || node.backupReferences?.space);
          if (!stillCurrent?.()) return;
          const oldAddress = oldSpace.graph + (oldSpace.nodeId || oldSpace.fragmentId ? ' · ' + (oldSpace.nodeId || oldSpace.fragmentId) : '');
          const graphOptions = compositionDestinationTabs(focusedPane);
          const targetGraphId = await chooseRelinkTarget(oldAddress, graphOptions.map(path => ({ path, label: graphTabLabel(path) })), '先选来源空间。下一步还需核对并选择具体目标；不会自动匹配旧节点或片段。');
          if (!targetGraphId || !stillCurrent() || !compositionDestinationTabs(focusedPane).includes(targetGraphId)) return;
          const sourceGraph = async () => [...runtimeRegistry.values()].find(runtime => sameGraphId(runtime.fileName, targetGraphId))?.graph
            ?? await readGraphData(targetGraphId, true);
          let target: GraphData | null;
          try { target = await sourceGraph(); } catch { target = null; }
          if (!target || !stillCurrent()) { showToast('来源图不可用', 'warning'); return; }
          const options = spaceReferenceRelinkOptions(targetGraphId, target, oldSpace.kind);
          const selectedId = await chooseRelinkTarget(oldAddress, options.map(option => ({
            path: option.reference.nodeId || option.reference.fragmentId || targetGraphId, label: option.label,
            excerpt: option.preview,
          })), '请选择相同类型的真实目标，核对内容后确认。取消将保留旧引用。');
          if (selectedId === null || !stillCurrent() || blockForTextDraft('重新关联空间引用')) return;
          const choice = options.find(option => (option.reference.nodeId || option.reference.fragmentId || targetGraphId) === selectedId);
          if (!choice) return;
          try { target = await sourceGraph(); } catch { target = null; }
          if (!target || !stillCurrent()) return;
          const result = await createReferenceEditSession({
            isCurrent: stillCurrent, beforeApply: _saveUndo,
            afterApply: () => {
              scheduleSaveForRuntime(_runtime);
              refreshRuntimeForReferenceChange(_runtime);
            },
          }).run(() => prepareSpaceReferenceEdit(node, choice.reference, target!, choice));
          if (result !== 'committed') {
            if (result === 'missing' || result === 'incompatible') showToast('目标已变化，请重新选择', 'warning');
            return;
          }
          showToast('空间引用已重新关联，可撤销', 'success');
        } });
      }
      if (spaceReference && node) {
        if (node._spaceReferenceStatus === 'broken') {
          items.push({ label: '入口失效 · 来源已不存在', disabled: true });
        }
        items.push({ label: spaceReference.kind === 'node' ? '预览共享内容' : '预览空间摘要', action: () => { void showSpaceReferencePreview(focusedPane, node); } });
        if (focusedPane.activeMode === 'auto' && !focusedPane.structureView) {
          items.push({ label: '在此展开目标上下文', action: () => { void expandCrossSpaceLocalContextForPane(focusedPane, id); } });
        }
        items.push({ label: spaceReference.kind === 'node' ? '进入本体' : spaceReference.kind === 'fragment' ? '进入来源并聚焦片段' : '进入空间', action: () => { void openSpaceReferenceTarget(focusedPane, node); } });
        const destinations = compositionDestinationTabs(focusedPane);
        if (destinations.length > 0) {
          items.push({
            label: '将这个入口放入其他空间',
            children: destinations.map(destination => ({
              label: graphTabLabel(destination),
              action: () => { void placeSpaceReferencesInGraph(destination, [{ reference: { ...spaceReference }, source: node }]); },
            })),
          });
        }
        if (focusedPane.activeMode === 'auto' && !focusedPane.structureView) {
          const visibleAsNode = node._semanticCard?.form === 'node';
          items.push({
            label: visibleAsNode ? '展开为入口卡片' : '收束为入口节点',
            action: () => {
              const forms = { ...(_runtimeGraph.settings?.semanticCardForms || {}), [id]: visibleAsNode ? 'card' as const : 'node' as const };
              _runtimeGraph.settings = { ...(_runtimeGraph.settings ?? DEFAULT_SETTINGS), semanticCardForms: forms };
              scheduleSaveForRuntime(_runtime);
              activateSemanticLayoutForPane(focusedPane, true);
            },
          });
        }
        items.push({ separator: true });
        items.push({ label: '从当前空间移除', action: () => { deleteNodesForPane(focusedPane, [id]); } });
        presentMenu();
        return;
      }
      const resourceReference = isResourceReferenceNode(node) ? node.resourceRef : null;
      const archivedText = resourceReference ? null : readArchivedVaultExcerpt(node);
      if (node && archivedText) {
        items.push({ label: '快速预览', icon: 'open', action: () => {
          if (!allPaneOwners().includes(focusedPane) || scopedPaneGraph(focusedPane) !== _g || !_g.nodes.includes(node)) return;
          switchFocusedPane(focusedPane.index);
          closeManualNotePreview();
          focusedPane.selNode = node.id;
          focusedPane.selEdge = focusedPane.selGroup = null;
          manualNotePreview = { pane: focusedPane, node, archivedText };
          syncFocusedCommands();
          draw();
        } });
      }
      const isMedia = !!node?.mediaType && !resourceReference;
      const moreItems: ContextMenuItem[] = [];
      const addItem = (item: ContextMenuItem, highFrequency = false) => {
        if (isMedia && !highFrequency) moreItems.push(item); else items.push(item);
      };

      const pendingReference = pendingVaultReference(node);
      if (pendingReference || (resourceReference && !resourceReference.excerpt && node._resourceReferenceStatus === 'broken')) {
        const original = pendingReference || resourceReference!;
        items.push({ label: `引用失效 / 待关联 · ${original.path}`, disabled: true });
        items.push({ label: '重新扫描资料库', action: () => { void refreshVaultIndex(); } });
        items.push({ label: '手动选择新引用目标…', disabled: !vaultIndex, action: async () => {
          const index = vaultIndex;
          if (!index || !canMutateCanvasPane(focusedPane) || blockForTextDraft('重新关联引用')) return;
          const stillCurrent = captureReferenceEditGuard(node, () => node.resourceRef || node.backupReferences?.vault, () => vaultIndex === index);
          if (!stillCurrent?.()) return;
          const path = await chooseVaultRelinkTarget(index, original);
          if (path === null || !stillCurrent() || blockForTextDraft('重新关联引用')) return;
          const result = await createReferenceEditSession({
            isCurrent: stillCurrent, beforeApply: _saveUndo,
            afterApply: () => {
              scheduleSaveForRuntime(_runtime);
              refreshRuntimeForReferenceChange(_runtime);
              void hydrateGraphResourceReferencePreviews(_runtimeGraph).then(changed => {
                if (changed) refreshRuntimeForReferenceChange(_runtime);
              });
            },
          }).run(() => prepareVaultReferenceEdit(node, index, path));
          if (result !== 'committed') {
            if (result === 'missing' || result === 'incompatible') showToast('目标已不可用，请重新扫描', 'warning');
            return;
          }
          showToast('引用已重新关联，可撤销', 'success');
        } });
      }
      const backupRefs = node.backupReferences;
      const archivedExcerptPath = archivedText && backupRefs?.vault?.resourceRef?.path;
      if (archivedExcerptPath) items.push({ label: `摘录原文待关联 · ${archivedExcerptPath}（保留已保存摘录）`, disabled: true });
      if (archivedExcerptPath || backupRefs?.media || backupRefs?.missingAttachment || backupRefs?.hyperlink) {
        items.push({ label: '附件与其他待关联项', disabled: true });
        for (const key of ['media', 'missingAttachment'] as const) {
          if (!backupRefs[key]) continue;
          const original = pendingMediaReference(node, key);
          const kind = key === 'media' ? '外部媒体' : '缺失附件';
          items.push({ label: `${kind} · ${backupRefs[key].reference || '未知位置'}`, disabled: true });
          if (!original) continue;
          items.push({ label: `选择本地文件重新关联${kind}…`, action: () => {
            if (!canMutateCanvasPane(focusedPane) || blockForTextDraft('重新关联附件')) return;
            const stillCurrent = captureReferenceEditGuard(node, () => node.backupReferences?.[key]);
            if (!stillCurrent?.()) return;
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = original.accept;
            input.onchange = async () => {
              const file = input.files?.[0];
              if (!file || !stillCurrent()) return;
              if (mediaTypeForFile(file.name, file.type) !== original.type) {
                showToast('请选择与原附件相同类型的文件', 'warning'); return;
              }
              if (!await confirmAction(`原地址：${original.reference}\n新文件：${file.name}（${Math.ceil(file.size / 1024)} KB）。复制到本设备的附件存储并关联到此节点？`,
                { confirm: '确认重新关联', cancel: '保留待关联' })) return;
              if (!stillCurrent() || blockForTextDraft('重新关联附件')) return;
              let associated: boolean;
              try {
                associated = await relinkPendingMedia(node, key, file, { stillCurrent, beforeApply: _saveUndo });
              } catch {
                showToast('无法保存附件，原信息仍保留', 'error'); return;
              }
              if (!associated) {
                showToast('目标已变化或文件类型不符，原信息仍保留', 'warning'); return;
              }
              scheduleSaveForRuntime(_runtime);
              refreshRuntimeForReferenceChange(_runtime);
              showToast('附件已重新关联，可撤销', 'success');
            };
            input.click();
          } });
        }
        if (backupRefs.hyperlink) items.push({ label: `未恢复的超链接 · ${String(backupRefs.hyperlink)}`, disabled: true });
        items.push({ label: '复制待关联原地址', action: () => {
          const addresses = [archivedExcerptPath, backupRefs.media?.reference, backupRefs.missingAttachment?.reference, backupRefs.hyperlink].filter(value => typeof value === 'string').join('\n');
          if (!navigator.clipboard) { showToast('此设备不支持直接复制', 'warning'); return; }
          void navigator.clipboard.writeText(addresses).then(() => showToast('原地址已复制', 'success')).catch(() => showToast('无法写入剪贴板', 'warning'));
        } });
      }
      if (resourceReference && (resourceReference.excerpt || node._resourceReferenceStatus !== 'broken')) {
        if (resourceReference.excerpt) {
          items.push({ label: '定位原文', icon: 'open', action: () => { void openMarkdownSourceEditor(focusedPane, node); } });
        } else if (resourceReference.kind === 'markdown' && canReadMarkdownSource()) {
          items.push({ label: '编辑 Markdown 原文', action: () => { void openMarkdownSourceEditor(focusedPane, node); } });
        }
        items.push({ label: '快速预览', action: () => { void showReferencePreview(focusedPane, node); } });
        if (!resourceReference.excerpt && focusedPane.activeMode === 'auto'
          && !focusedPane.structureView
          && (resourceReference.kind === 'folder' || resourceReference.kind === 'markdown' || resourceReference.kind === 'graph')) {
          items.push({ label: '在此展开目标上下文', action: () => { void expandCrossSpaceLocalContextForPane(focusedPane, id); } });
        }
        if (!resourceReference.excerpt && resourceReference.kind !== 'image' && resourceReference.kind !== 'audio'
          && resourceReference.kind !== 'video' && resourceReference.kind !== 'pdf') {
          items.push({ label: '进入引用', action: () => { void openResourceReferenceTarget(focusedPane, node); } });
        }
        if (!resourceReference.excerpt && resourceReference.kind !== 'folder' && (window as any).electronAPI?.openInObsidian) {
          items.push({ label: '在 Obsidian 中打开原文', action: () => {
            void openVaultResourceInObsidian(resourceReference.path, resourceReference.block ? `^${resourceReference.block}` : resourceReference.heading);
          } });
        }
      }
      const nodeShareDestinations = compositionDestinationTabs(focusedPane);
      if (node && nodeShareDestinations.length > 0) {
        addItem({
          label: '共享到其他空间',
          children: nodeShareDestinations.map(destination => ({
            label: graphTabLabel(destination),
            action: () => { void shareNodesToSpace(focusedPane, [id], destination); },
          })),
        }, true);
      }
      addItem({ label: '重命名', icon: 'edit', action: () => beginNodeTitleEditForPane(focusedPane, id) }, true);
      addItem({ label: '编辑属性', action: () => { fillNode(id, 'details'); } }, true);
      const hlNode = _g.nodes.find(n => n.id === id);
      if (hlNode && !isStructureNode(hlNode)) {
        addItem({ label: '新建子节点', action: () => { createChildNodeForPane(id, targetPane); } }, true);
        const headingLevel = Math.max(1, Math.min(6, hlNode.headingLevel || 6));
        addItem({ label: '提升层级', disabled: headingLevel <= 1, action: () => { changeFocusedHeading(-1, id); } }, true);
        addItem({ label: '降低层级', disabled: headingLevel >= 6, action: () => { changeFocusedHeading(1, id); } }, true);
      }
      if (hlNode?.hyperlink) {
        addItem({ label: '打开链接', action: () => { window.open(hlNode.hyperlink!, '_blank'); } });
      }
      // 框选多个普通节点时可直接收束为结构
      if (sharedState.selectedNodeIds.length >= 2) {
        const ids = sharedState.selectedNodeIds;
        const saveSubset = saveGraphSubsetAction(focusedPane, [...ids]);
        if (saveSubset) items.unshift(saveSubset);
        const destinations = compositionDestinationTabs(focusedPane);
        if (destinations.length > 0) {
          items.unshift({
            label: `将所选作为整体入口 (${ids.length})`,
            children: destinations.map(destination => ({
              label: graphTabLabel(destination),
              action: () => { void placeFragmentPortal(focusedPane, [...ids], destination); },
            })),
          });
          items.unshift({
            label: `共享所选到其他空间 (${ids.length})`,
            children: destinations.map(destination => ({
              label: graphTabLabel(destination),
              action: () => { void shareNodesToSpace(focusedPane, [...ids], destination); },
            })),
          });
        }
        const structureEligible = ids.every(nid => {
          const selected = _g.nodes.find(n => n.id === nid);
          return selected && !isStructureNode(selected) && !selected.structureParentId;
        });
        if (structureEligible) {
          items.unshift({
            label: `收束为结构 (${ids.length})`,
            action: () => { void createStructureForPane(targetPane ?? pane0, targetPane?.runtime ?? primaryRuntime, [...ids]); },
          });
        }
        items.unshift({
          label: `复制所选 (${ids.length})`,
          action: () => {
            const selIds = new Set(ids);
            const selNodes = _g.nodes.filter(n => selIds.has(n.id));
            const selEdges = _g.edges.filter(e => {
              const s = typeof e.source === 'object' ? (e.source as any).id : e.source;
              const t = typeof e.target === 'object' ? (e.target as any).id : e.target;
              return selIds.has(s) && selIds.has(t);
            });
            sharedState.nodeClipboard = {
              nodes: JSON.parse(JSON.stringify(selNodes)),
              edges: JSON.parse(JSON.stringify(selEdges)),
            };
            showToast(`已复制 ${selNodes.length} 个节点${selEdges.length ? `及 ${selEdges.length} 条内部边` : ''}`, 'success');
          },
        });
      }
      // 复制节点
      addItem({ label: '创建副本', action: () => {
        duplicateNodeForPane(focusedPane, id, _runtimeGraph);
      }});
      const target = { id, owner: _px, pane: focusedPane.canvasContainer };
      const hovering = hoveredMedia?.owner === _px && hoveredMedia.id === id;
      if (!resourceReference && node?.mediaType && isExpanded(id, _px) && !hovering) {
        items.push({ label: '收起', action: () => { hideMedia(target, true); draw(); } });
      } else if (!resourceReference && node?.mediaType) {
        if (hovering) closeHoveredMedia();
        items.push({ label: '打开', action: () => {
          const n = _g.nodes.find(n => n.id === id)!;
          if (n.mediaType === 'image') { openVaultNodeContent(focusedPane, n, true); return; }
          let displayUrl = n.mediaUrl || '';
          if (displayUrl && /^[A-Z]:[\\/]/.test(displayUrl)) {
            displayUrl = toFileUrl(displayUrl);
          }
          showMedia(mediaOverlayContainer, target, n.label || n.id, n.mediaType, displayUrl, mediaAccentForNode(n, getTheme(focusedPane.graphTheme)), () => {
            const sp = _px.viewport.toScreen(n.x, n.y);
            const rect = _px.app.canvas.getBoundingClientRect();
            return { x: rect.left + sp.x, y: rect.top + sp.y };
          }, () => { _px.viewport.pause = true; }, () => { _px.viewport.pause = false; }, false, () => draw(), 'reader', undefined, mediaTextEditorForPane(focusedPane, n, 'mediaUrl'));
          draw();
        }});
      }
      addItem({ label: '设为图片', action: async () => {
        const url = await safePrompt('图片 URL：');
        if (url) { const n = _g.nodes.find(n => n.id === id); if (n) { n.mediaType = 'image'; n.mediaUrl = url; scheduleSave(); } }
      }});
      addItem({ label: '设为文档', action: async () => {
        const url = await safeTextareaPrompt('文档内容或 URL：');
        if (url) { const n = _g.nodes.find(n => n.id === id); if (n) { n.mediaType = 'md'; n.mediaUrl = url; scheduleSave(); } }
      }});
      // 非多媒体节点有内容 → 可打开查看
      if (!resourceReference && !node?.mediaType && node?.note?.trim()) {
        items.push({ label: '打开内容', action: () => {
          const n = _g.nodes.find(n => n.id === id)!;
          showMedia(mediaOverlayContainer, target, n.label || n.id, 'md', n.note || '', mediaAccentForNode(n, getTheme(focusedPane.graphTheme)), () => {
            const sp = _px.viewport.toScreen(n.x, n.y);
            const rect = _px.app.canvas.getBoundingClientRect();
            return { x: rect.left + sp.x, y: rect.top + sp.y };
          }, () => { _px.viewport.pause = true; }, () => { _px.viewport.pause = false; }, false, () => draw(), 'reader', undefined, mediaTextEditorForPane(focusedPane, n, 'note'));
          draw();
        }});
      }
      const pinTarget = _runtimeGraph.nodes.find(n => String(n.id) === String(id));
      if (pinTarget) {
        const fixed = Boolean(pinTarget.fixed);
        addItem({
          label: fixed ? '解除固定' : '固定',
          action: () => {
            if (_runtimeGraph.nodes.includes(pinTarget)) setPaneNodesFixed(focusedPane, [id], !fixed, _g);
          },
        });
      }
      const nodeForCollapse = _g.nodes.find(n => n.id === id);
      if (nodeForCollapse && focusedPane.activeMode === 'auto' && !focusedPane.structureView) {
        const visibleAsNode = nodeForCollapse._semanticCard?.form === 'node';
        const mapMode = (_runtimeGraph.settings?.semanticCardDensity ?? DEFAULT_SEMANTIC_CARD_DENSITY) === 'nodes';
        const hasManualForm = Object.prototype.hasOwnProperty.call(_runtimeGraph.settings?.semanticCardForms || {}, id);
        if (mapMode) {
          addItem({ label: '节点视图：全部收束', disabled: true });
        } else {
          addItem({
            label: visibleAsNode ? '展开为卡片' : '收束为节点',
            action: () => {
              const forms = { ...(_runtimeGraph.settings?.semanticCardForms || {}) };
              forms[id] = visibleAsNode ? 'card' : 'node';
              _runtimeGraph.settings = {
                ...(_runtimeGraph.settings ?? DEFAULT_SETTINGS),
                semanticCardForms: forms,
              };
              if (targetPane) scheduleSaveForPane(targetPane); else scheduleSave();
              activateSemanticLayoutForPane(focusedPane, true);
              showToast(visibleAsNode ? '已展开为卡片' : '已收束为节点', 'info', 1600);
            },
          });
        }
        if (hasManualForm) {
          addItem({
            label: mapMode ? '清除形态偏好' : '交给自适应',
            action: () => {
              const forms = { ...(_runtimeGraph.settings?.semanticCardForms || {}) };
              delete forms[id];
              _runtimeGraph.settings = {
                ...(_runtimeGraph.settings ?? DEFAULT_SETTINGS),
                semanticCardForms: forms,
              };
              if (targetPane) scheduleSaveForPane(targetPane); else scheduleSave();
              activateSemanticLayoutForPane(focusedPane, true);
              showToast(mapMode ? '已清除此节点的形态偏好' : '此节点已交回自适应镜头', 'info', 1800);
            },
          });
        }
      }
      if (isStructureNode(nodeForCollapse)) {
        const updateStructure = (collapsed: boolean) => {
          if (collapsed && coordinateLayoutModes.has(targetPane?.activeMode ?? activeMode)) {
            showToast('请先退出卡片或分类布局，再收束结构', 'warning', 3000);
            return;
          }
          _saveUndo();
          clearPaneStructureBoundaries(focusedPane);
          setStructureCollapsed(_g, id, collapsed);
          reinitializeRuntimeViews(targetPane?.runtime ?? primaryRuntime);
          if (targetPane) scheduleSaveForPane(targetPane); else scheduleSave();
          draw();
        };
        addItem({ label: '进入结构', action: () => enterStructureForPane(focusedPane, id) });
        addItem({
          label: nodeForCollapse.structure.collapsed ? `展开结构 (${nodeForCollapse.structure.memberIds.length})` : '收束结构',
          action: () => updateStructure(!nodeForCollapse.structure.collapsed),
        });
        addItem({ label: '解散结构', action: () => {
          const directEdges = getDirectStructureEdges(_runtimeGraph, id);
          if (!canDissolveStructure(_runtimeGraph, id)) {
            if (directEdges.length > 0) {
              showToast(`请先删除或改接 ${directEdges.length} 条结构整体关系`, 'warning', 4500);
            }
            return;
          }
          _saveUndo();
          dissolveStructureNode(_runtimeGraph, id);
          reinitializeRuntimeViews(targetPane?.runtime ?? primaryRuntime);
          if (targetPane) scheduleSaveForPane(targetPane); else scheduleSave();
          clearEd();
          draw();
        }});
      } else {
        const membershipMenuEnabled = !focusedPane.structureView
          && !focusedPane.textViewActive
          && !_runtime.textEditActive
          && !coordinateLayoutModes.has(focusedPane.activeMode)
          && !isPaneStructureProxyNode(focusedPane.structureView, id);
        if (membershipMenuEnabled && nodeForCollapse) {
          const ownerId = typeof nodeForCollapse.structureParentId === 'string' ? nodeForCollapse.structureParentId : null;
          const owner = ownerId
            ? _runtimeGraph.nodes.find(candidate => candidate.id === ownerId && isStructureNode(candidate))
            : null;
          if (owner && owner.structure.memberIds.includes(id)) {
            addItem({
              label: `移出「${owner.label || owner.id}」`,
              action: () => { void applyStructureMembershipTransaction(_runtime, { action: 'remove', structureId: owner.id, nodeId: id }); },
            });
          } else if (!ownerId) {
            const expandedStructures = getExpandedStructureBoundaryModels(_runtimeGraph);
            if (expandedStructures.length > 0) {
              addItem({
                label: '加入展开结构',
                children: expandedStructures.map(model => ({
                  label: model.label,
                  action: () => { void applyStructureMembershipTransaction(_runtime, { action: 'add', structureId: model.structureId, nodeId: id }); },
                })),
              });
            }
          }
        }

        if (nodeForCollapse && !focusedPane.localContextProjection) {
          const actions = getHierarchyFoldActions(_g, id);
          const labels = {
            collapse: '折叠一级', collapseAll: '逐级折叠', expand: '展开一级', expandAll: '全部展开',
          };
          for (const action of Object.keys(labels) as HierarchyFoldAction[]) {
            if (!actions.has(action)) continue;
            addItem({
              label: labels[action],
              action: () => applyHierarchyFoldForPane(focusedPane, _runtime, _g, id, action),
            });
          }
        }
      }
      addItem({ label: '连线', action: () => {
        if (document.documentElement.classList.contains('has-mobile-toolbar')) boxSelectMode = false;
        if (targetPane) {
          targetPane.linkMode = true;
          targetPane.linkSrc = id;
          targetPane.linkCursorX = 0;
          targetPane.linkCursorY = 0;
          clearLinkPreview(targetPane);
        } else {
          linkMode = true;
          linkSrc = id;
          linkCursorX = 0;
          linkCursorY = 0;
          clearLinkPreview(pane0);
        }
        draw();
        syncFocusedCommands();
      } });
      items.push({ label: '删除', icon: 'delete', destructive: true, action: () => { deleteNodesForPane(focusedPane, [id]); } });
      // 多媒体节点：其余操作收入"更多"子菜单
      if (isMedia && moreItems.length > 0) {
        items.push({ label: '更多', children: moreItems, action: () => {} });
      }
      const highFrequencyLabels = new Set(['定位原文', '快速预览', '进入引用', '重命名', '编辑属性', '新建子节点', '提升层级', '降低层级', '打开链接']);
      const isStructureAction = (label = '') =>
        label.startsWith('收束为结构') || label.startsWith('展开结构') || label.startsWith('移出「') || label === '加入展开结构' || label === '进入结构' || label === '收束结构' ||
        label === '解散结构' || label === '展开一级' || label === '全部展开' ||
        label === '折叠一级' || label === '逐级折叠' || label === '连线';
      const highFrequencyItems = items.filter(item => highFrequencyLabels.has(item.label ?? ''));
      const structureActionItems = items.filter(item => isStructureAction(item.label));
      const middleItems = items.filter(item =>
        !highFrequencyLabels.has(item.label ?? '') && !isStructureAction(item.label) && item.label !== '删除');
      const deleteItem = items.find(item => item.label === '删除');
      items.splice(0, items.length, ...highFrequencyItems);
      if (highFrequencyItems.length && structureActionItems.length) items.push({ separator: true });
      items.push(...structureActionItems);
      if ((highFrequencyItems.length || structureActionItems.length) && middleItems.length) items.push({ separator: true });
      items.push(...middleItems);
      if (deleteItem) {
        if (items.length) items.push({ separator: true });
        items.push(deleteItem);
      }
    } else if (type === 'edge' && id !== null) {
      const projectedIndex = parseInt(id);
      const originalIndex = originalEdgeIndexForPane(focusedPane, projectedIndex);
      if (originalIndex === null) {
        items.push({ label: '只读入口（退出内部视图后编辑）', disabled: true });
        items.push({ label: '返回整图', action: () => exitStructureForPane(focusedPane, true) });
      } else {
        const drawnEdge = projectedEdge && renderedEdgeForPane(focusedPane, projectedEdge);
        if (drawnEdge) {
          items.push({ label: '修改关系说明', icon: 'edit', action: () => {
            beginEdgeCaptionEditForPane(focusedPane, projectedIndex, { x: screenX, y: screenY }, projectedEdge);
          } });
          if (renderedRelationsBetween(_px, _g, drawnEdge.sourceId, drawnEdge.targetId).length > 1) {
            items.push({ label: '同组关系', icon: 'context', action: () => openPairedRelations(focusedPane, _g, drawnEdge) });
          }
        }
        const binding = projectedEdge && bindEvidenceEdge(focusedPane, projectedEdge);
        if (binding) {
          if (vaultIndex?.isObsidianVault && vaultIndex.notes.length && canReadMarkdownSource()) {
            items.push({ label: '附上原文依据', icon: 'link', action: () => {
              void openEdgeEvidenceCapture(binding).catch(reportWorkbenchActionError);
            } });
          }
          if (edgeEvidenceEntries(projectedEdge).length) {
            items.push({ label: '查看原文依据', icon: 'open', action: () => {
              showEdgeEvidence(binding);
            } });
          }
        }
        items.push({ label: '编辑', icon: 'edit', action: () => { fillEdge(originalIndex); } });
        items.push({ label: '交换方向', icon: 'swap', action: () => {
          const edge = _runtimeGraph.edges[originalIndex];
          if (!edge) return;
          _saveUndo();
          [edge.source, edge.target] = [edge.target, edge.source];
          reinitializeRuntimeViews(targetPane?.runtime ?? primaryRuntime);
          if (targetPane) scheduleSaveForPane(targetPane); else scheduleSave();
          fillEdge(originalIndex);
          draw();
        } });
        items.push({ label: '删除', icon: 'delete', destructive: true, action: () => { deleteEdgesForPane(focusedPane, [projectedIndex]); } });
      }
    } else if (type === 'group' && id) {
      items.push({ label: '编辑', icon: 'edit', action: () => { fillGroup(id); } });
    }
    presentMenu();
  };

  const handleLinkTap = (x: number, y: number, pi: PaneState, nodeId?: string, touch = false): boolean => {
    const ls = pi.linkSrc;
    if (!pi.linkMode || !ls) return false;
    if (pi.structureView) {
      showToast('结构内部视图暂不支持创建关系', 'warning', 3000);
      finishLinkMode(pi);
      return true;
    }
    const g = paneRuntimeGraph(pi);
    const finishCurrentLinkMode = () => finishLinkMode(pi);
    if (!g.nodes.some(node => node.id === ls)) {
      finishCurrentLinkMode();
      return true;
    }
    const n = nodeId ? g.nodes.find(node => node.id === nodeId) : undefined;
    if (n) {
      if (ls === n.id) { finishCurrentLinkMode(); return true; }
      if (g.edges.some(e => (typeof e.source === "object" ? e.source.id : e.source) === ls && (typeof e.target === "object" ? e.target.id : e.target) === n.id)) { finishCurrentLinkMode(); return true; }
      pi.undoManager.pushSnapshot(g);
      const edge = { source: ls, target: n.id, label: '', color: '#BFBFBF', arrow: pi.defArrow, _createdAt: performance.now() };
      g.edges.push(edge);
      scheduleSaveForPane(pi);
      const sim = scopedPaneSimulationManager(pi).getSim();
      if (sim) {
        const validEdges = g.edges.filter(e => (e.lineStyle || 'solid') === 'solid' && !(e as any)._conflict && !(e as any)._dyingAt);
        sim.force("link", d3.forceLink(validEdges).id((d: any) => d.id).distance(pi.linkDist).strength(pi.linkStr));
        sim.alpha(0.3).restart();
        setTimeout(() => sim.alphaTarget(0), 3000);
      }
      if (touch) {
        const index = scopedPaneGraph(pi).edges.indexOf(edge);
        if (index !== -1) {
          clearEd();
          pi.selEdge = index;
        }
      }
      draw();
    } else {
      createChildNodeForPane(ls, pi.index === PANE_LEFT ? null : pi, { x, y });
    }
    finishCurrentLinkMode();
    return true;
  };

  // --- 事件绑定将在 pixiReady 后进行 ---

  // --- 启动（等待 PixiJS 就绪）---
  bindCanvasMediaDrop(appShell, target => {
    const owner = allPaneOwners().find(pane => panePixi(pane)?.app.canvas === target);
    const layers = owner && panePixi(owner);
    if (!owner || !layers || owner.canvasContainer.inert || document.querySelector('.ns-home[open], .ns-home.is-departing')) return;
    const exact = (owner.activeMode === 'auto' || owner.activeMode === 'force') && !owner.localContextProjection;
    const gridStep = (owner.gridSnapEnabled || (exact && owner.partialGridSnap)) ? owner.gridSp || 30 : undefined;
    return {
      owner, canvas: layers.app.canvas, viewport: layers.viewport, theme: owner.graphTheme, exact, gridStep,
      drawsCards: owner.activeMode === 'auto' && (scopedPaneGraph(owner).settings?.semanticCardDensity ?? DEFAULT_SEMANTIC_CARD_DENSITY) !== 'nodes',
      chromeInsets: canvas => {
        const visual = window.visualViewport;
        let bottom = Math.min(canvas.bottom, (visual?.offsetTop ?? 0) + (visual?.height ?? innerHeight));
        for (const element of [statsEl, document.querySelector('.fg-mobile-toolbar')]) {
          if (!element || getComputedStyle(element).visibility === 'hidden') continue;
          const bounds = element.getBoundingClientRect();
          if (bounds.height && bounds.width && bounds.right > canvas.left && bounds.left < canvas.right
            && bounds.top > canvas.top && bounds.top < bottom) {
            bottom = bounds.top;
          }
        }
        return { top: graphTopClearance(canvas), bottom: canvas.bottom - bottom };
      },
      blocked: paneRuntimeGraph(owner).settings?.sourceMode === 'vault-readonly' ? '请在图空间添加附件'
        : canvasMediaImportAvailable(owner) ? undefined : '请完成当前操作后再添加附件',
    };
  }, (owner, files, placement) => {
    const session = captureMediaImport(owner, placement);
    if (!session) return;
    switchFocusedPane(owner.index);
    focusPaneCanvas(owner);
    void importBrowserFiles(session, files);
  });

  await pixiReady;
  // Pane 1 事件在首次开启分屏时绑定。
  // 不在这里绑定，因为 pixi1 尚未初始化
  // Pane 1 点击聚焦
  // 点击任意分屏 → 聚焦
  paneContainers.forEach((pc, i) => {
    pc.addEventListener('pointerdown', () => {
      if (focusedPaneIndex !== i) switchFocusedPane(i);
    });
  });

  const nodeGlowTexture = createNodeGlowTexture();
  // 标记图加载完成后才允许 viewport 事件触发绘制
  let readyToDraw = false;

  bindViewportDrawing(pane0 as unknown as PaneState, pixi!);

  const eventsCanvas = pixi!.app.canvas as any;
  // Pane 0 事件
  const bindPaneEvents = (pi: PaneState, px: PixiLayers, _origSM: any, sprites: Map<any,any>, lastDragId: { v: string | null }) => {
    const getSM = () => scopedPaneSimulationManager(pi) || _origSM;
    const runtimeGraph = () => paneRuntimeGraph(pi);
    const effectiveGraph = paneGraphFacade(pi, scopedPaneGraph);
    const hitVisibility = () => {
      const visibility = canvasHitVisibility.get(px);
      return visibility?.graph === scopedPaneGraph(pi) ? visibility : undefined;
    };
    const isVaultProjection = () => runtimeGraph().settings?.sourceMode === 'vault-readonly';
    const isSpaceOccurrence = (id: string | null | undefined) => Boolean(id && isSpaceReferenceNode(runtimeGraph().nodes.find(node => node.id === id)));
    const effectiveNode = (id: string | null | undefined) => id ? scopedPaneGraph(pi).nodes.find(node => String(node.id) === String(id)) : null;
    const titleCaretAt = (id: string, point: NodeTitlePointer) => {
      const sprite = sprites.get(id), source = effectiveNode(id)?.label;
      if (!sprite || typeof source !== 'string') return;
      return expandedNodeTitle.boundsFor(sprite)
        ? expandedNodeTitle.caretAt(sprite, source, point) : nodeTitleMathCaretAt(px, sprite, source, point);
    };
    const effectiveEdge = (index: number | null | undefined) => index === null || index === undefined ? null : scopedPaneGraph(pi).edges[index];
    const isReadOnlyNode = (id: string | null | undefined) => isVaultProjection()
      || isPaneStructureProxyNode(pi.structureView, id)
      || isCrossSpaceProxyNode(effectiveNode(id));
    const isReadOnlyEdge = (index: number | null | undefined) => isVaultProjection()
      || isPaneStructureProxyEdge(pi.structureView, index)
      || isCrossSpaceProxyEdge(effectiveEdge(index));
    const getOriginalEdgeIndex = (index: number) => getPaneOriginalEdgeIndex(pi.structureView, index);
    const fillProjectedEdge = (index: number) => {
      const originalIndex = getOriginalEdgeIndex(index);
      if (originalIndex === null) {
        showReadOnlyHint('edge');
        return;
      }
      fillEdge(originalIndex);
    };
    const showReadOnlyHint = (kind: 'node' | 'edge') => showToast(
      isVaultProjection()
        ? (kind === 'node'
          ? '这是 Vault 原文的投影卡片，右键可查看编辑与阅读操作'
          : runtimeGraph().edges[pi.selEdge ?? -1]?._obsidianLink
            ? '这是 Obsidian 原文中的显式链接；它比算法观察到的相似关系更权威'
            : '这条关系来自 Markdown 标题层级')
        : pi.localContextProjection
          ? (kind === 'node' ? '这是另一空间的临时投影；原内容没有被复制或修改' : '这是跨空间的临时关系；收束后会自动释放')
          : (kind === 'node' ? '这是结构外部的只读入口；请退出内部视图后编辑' : '这是只读代理关系；原关系不会在内部视图中修改'),
      'info',
      3500,
    );
    return {
    graph: effectiveGraph,
    isInteractionEnabled: () => (pi.index === PANE_LEFT ? primaryRuntime : pi.runtime).canInteract(pi.index === PANE_LEFT ? pane0 : pi),
    onInteractionBlocked: () => showToast('此图正在另一窗格的文字视图中编辑', 'warning', 3500),
    getSelNode: () => pi.selNode, setSelNode: (v: string | null) => { pi.selNode = v; syncFocusedCommands(); },
    getSelEdge: () => pi.selEdge, setSelEdge: (v: number | null) => { pi.selEdge = v; },
    getSelGroup: () => pi.selGroup, setSelGroup: (v: string | null) => { pi.selGroup = v; },
    getSimulation: () => getSM().getSim(),
    getVisibleNodes: () => coordinateLayoutModes.has(pi.activeMode)
      ? getStructureProjection(scopedPaneGraph(pi)).nodes
      : getSM().getSim()?.nodes?.() ?? [],
    getTransform: () => px ? { k: px.viewport.scale.x, x: px.viewport.x, y: px.viewport.y } : { k: 1, x: 0, y: 0 },
    viewport: px.viewport,
    getCanvas: () => px.app.canvas as any,
    captureMagnifierRegion: (region: Parameters<PixiLayers['captureMagnifierRegion']>[0]) => px.captureMagnifierRegion(region),
    getNodeExpand: () => pi.nodeExpand, getLineExpand: () => pi.lineExpand,
    getNodeTitleBounds: (node: any, x?: number, y?: number) => {
      const sprite = sprites.get(node.id);
      const expanded = sprite && expandedNodeTitle.boundsFor(sprite);
      if (!expanded) return renderedNodeTitleHitBounds(sprite, px.viewport, x, y);
      const rect = px.app.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const sx = px.viewport.screenWidth / rect.width, sy = px.viewport.screenHeight / rect.height;
      const start = px.viewport.toWorld((expanded.left - rect.left) * sx, (expanded.top - rect.top) * sy);
      const end = px.viewport.toWorld((expanded.right - rect.left) * sx, (expanded.bottom - rect.top) * sy);
      if (x !== undefined && y !== undefined && (x < start.x || x > end.x || y < start.y || y > end.y)) return null;
      return { left: start.x, top: start.y, right: end.x, bottom: end.y, visible: true, alpha: 1 };
    },
    getSemanticEdgeRouting: () => pi.activeMode === 'auto' || pi.activeMode === 'tree',
    getRenderedEdgeRoute: (edge: GraphEdge) => renderedEdgeHitRoute(pi, edge),
    getRenderedEdgeCaption: (edge: GraphEdge) => renderedEdgeCaptionBounds(pi, edge),
    getDraggingNode: () => pi.draggingNode, setDraggingNode: (v: any) => { pi.draggingNode = v; },
    getWasDragged: () => pi.wasDragged, setWasDragged: (v: boolean) => { pi.wasDragged = v; },
    draw, onContextMenu: (type: 'blank'|'node'|'edge'|'group', id: string | null, x: number, y: number) => onContextMenu(pi, type, id, x, y),
    onRelationContext: (x: number, y: number, screenX: number, screenY: number, touch: boolean) => {
      const relation = canvasRelationAt(pi, x, y, touch);
      if (openCanvasRelationChoices(pi, relation, touch)) return true;
      if (!relation || relation.index < 0) return false;
      onContextMenu(pi, 'edge', String(relation.index), screenX, screenY);
      return true;
    },
    isReadOnlyNode,
    isReadOnlyEdge,
    getOriginalEdgeIndex,
    deleteNodes: (ids: string[]) => deleteNodesForPane(pi, ids),
    deleteEdges: (indexes: number[]) => deleteEdgesForPane(pi, indexes),
    onReadOnlySelection: showReadOnlyHint,
    canDoubleClickReadOnlyNode: (id: string) => Boolean(
      (isVaultProjection() && runtimeGraph().nodes.find(node => node.id === id)?.sourceRef)
      || isSpaceReferenceNode(runtimeGraph().nodes.find(node => node.id === id))
      || isCrossSpaceProxyNode(effectiveNode(id)),
    ),
    onNodeTitleTap: (id: string, point: NodeTitlePointer) => activateRenderedNodeTitle(pi, id, titleCaretAt(id, point)),
    beginNodeNoteEdit: (id: string) => noteEditSessionForPane(pi, id),
    onNodeTitleDoubleClick: (id: string, point: NodeTitlePointer) => {
      if (routeBinding?.pane === pi && readingRoutePanel.isPicking()) return true;
      const node = effectiveNode(id);
      if (!node || isStructureNode(node) || isSpaceReferenceNode(node) || isResourceReferenceNode(node)) return false;
      return beginNodeTitleEditForPane(pi, id, false, titleCaretAt(id, point));
    },
    onNodeDoubleClick: (id: string) => {
      if (routeBinding?.pane === pi && readingRoutePanel.isPicking()) return;
      const node = effectiveNode(id);
      if (node?.mediaType === 'image') { openVaultNodeContent(pi, node, !isReadOnlyNode(id)); return; }
      enterStructureForPane(pi, id);
    },
    isFixedNode: (id: string) => Boolean(runtimeGraph().nodes.find(node => String(node.id) === String(id))?.fixed),
    selectionBox,
    getBoxSelectMode: () => boxSelectMode,
    setBoxSelectMode: (value: boolean) => { boxSelectMode = value; syncFocusedCommands(); },
    registerBoxSelectionReader: (read: () => CanvasBoxSelection) => paneBoxSelection.set(pi, read),
    tidySelection: (ids: readonly string[]) => tidySelectionAction(pi, ids),
    previewSelection: (ids: string[]) => graphPrintAction(pi, ids),
    saveSubset: (ids: readonly string[]) => saveGraphSubsetAction(pi, ids),
    pathSelection: (ids: string[]) => ids.length === 2 ? graphPathCommand(pi, scopedPaneGraph(pi), ids[0], ids[1]) : undefined,
    fixNodes: (ids: string[]) => setPaneNodesFixed(pi, ids, true),
    unfixNodes: (ids: string[]) => setPaneNodesFixed(pi, ids, false),
    appShell, triggerSave: () => scheduleSave(),
    onDragStart: (id: string) => { getSM().setDragNode(id); lastDragId.v = id; dragCount++; appShell.classList.add('is-dragging-node'); },
    onNodeMembershipDragStart: (id: string, x: number, y: number) => beginMembershipDrag(pi, id, x, y),
    onNodeMembershipDragMove: (id: string, x: number, y: number) => moveMembershipDrag(pi, id, x, y),
    onNodeMembershipDragEnd: (id: string, x: number, y: number, cancelled: boolean) => endMembershipDrag(pi, id, x, y, cancelled),
    onDragEnd: () => {
      const draggedId = lastDragId.v;
      const draggedGraphNode = draggedId
        ? runtimeGraph().nodes.find((node: any) => node.id === draggedId)
        : null;
      // In auto mode an ordinary drag is exploratory view state, not graph data.
      // Releasing an unfixed node returns it to the position derived from semantics.
      const returnToSemanticPosition = !!(
        pi.activeMode === 'auto' && draggedGraphNode && !draggedGraphNode.fixed && !pi.structureView
      );
      if ((pi.gridSnapEnabled || pi.partialGridSnap) && draggedId) {
        const sn = getSM().getSim()?.nodes()?.find((n2: any) => n2.id === draggedId);
        if (sn && (pi.gridSnapEnabled || sn.fixed)) {
          const [sx, sy] = snapPosToGrid(sn.x, sn.y, pi.gridSp);
          sn.x = sx; sn.y = sy;
          if (sn.fixed) { sn.fx = sx; sn.fy = sy; }
          if (draggedGraphNode && !pi.structureView && !pi.localContextProjection) {
            draggedGraphNode.x = sx; draggedGraphNode.y = sy;
            if (draggedGraphNode.fixed) { draggedGraphNode.fx = sx; draggedGraphNode.fy = sy; }
          }
        }
      }
      if (draggedId) {
        if (pi.structureView) commitStructureMemberDrag(pi, draggedId);
        else if (!returnToSemanticPosition) scheduleSaveForRuntime(pi.index === PANE_LEFT ? primaryRuntime : pi.runtime);
      }
      lastDragId.v = null;
      getSM().setDragNode(null);
      if (returnToSemanticPosition) activateSemanticLayoutForPane(pi, true);
      dragCount = Math.max(0, dragCount - 1);
      if (dragCount === 0) appShell.classList.remove('is-dragging-node');
    },
    getLinkMode: () => pi.linkMode, getLinkSrc: () => pi.linkSrc,
    onLinkCursorMove: (x: number, y: number) => { pi.linkCursorX = x; pi.linkCursorY = y; if (sharedState.directDraw) sharedState.directDraw(); else draw(); },
    initSim: () => getSM().initSim(),
    clearEd: () => { pi.selNode = null; pi.selEdge = null; pi.selGroup = null; },
    getGridSnapEnabled: () => pi.gridSnapEnabled || pi.partialGridSnap, getGridSp: () => pi.gridSp,
    getHiddenNodeIds: () => hitVisibility()?.hiddenNodes,
    getHiddenEdges: () => hitVisibility()?.hiddenEdges,
    isStructureBoundaryNode: (id: string) => pi.structureBoundaryShapes.has(id),
    getStructureBoundaryEndpoints: () => paneStructureBoundaryEndpoints(pi),
    hitStructureBoundary: (x: number, y: number) => hitPaneStructureBoundary(pi, x, y, Math.max(4, pi.lineExpand)),
    onStructureBoundaryHover: (id: string | null) => {
      const nextId = pi.membershipDragSession ? null : id;
      if (pi.hoverStructureId === nextId) return;
      pi.hoverStructureId = nextId;
      draw();
    },
    onStructureBoundaryTap: (id: string) => {
      if (foldedRelationPreview?.pane === pi) { returnToFoldedRelation(); return; }
      if (selectedFoldedRelation?.pane === pi) closeNodeRelations();
      pi.selNode = id;
      pi.selEdge = null;
      pi.selGroup = null;
      fillNode(id);
      draw();
    },
    createStructure: (ids: string[]) => createStructureForPane(pi, pi.index === PANE_LEFT ? primaryRuntime : pi.runtime, ids),
    setDragScale: (nodeId: string | null, scale: number) => { if (nodeId) { const sprite = sprites.get(nodeId); if (sprite) sprite.container.scale.set(scale); } },
    onTap: (x: number, y: number, nodeId?: string, touch = false) => {
      if (manualNotePreview?.pane === pi) closeManualNotePreview();
      if (clearGraphSubsetMark(pi)) rafDraw();
      if (foldedRelationPreview?.pane === pi) { returnToFoldedRelation(); return; }
      if (nodeId && pickGraphPathEndpoint(pi, nodeId)) return;
      if (readingRoutePanel.element.contains(document.activeElement) || graphDraftPanel.element.contains(document.activeElement)
        || nodeRelationsPanel.element.contains(document.activeElement)) focusPaneCanvas(pi);
      if (nodeId && pickReadingRouteNode(pi, nodeId)) return;
      if (selectedFoldedRelation?.pane === pi) closeNodeRelations();
      if (isVaultProjection()) {
        if (!nodeId && openCanvasRelationChoices(pi, canvasRelationAt(pi, x, y, touch), touch)) return;
        // Vault cards are source projections. Never let the legacy inspector
        // commit its current (possibly blank) form into their generated nodes.
        clearEd();
        if (nodeId) {
          pi.selNode = nodeId;
          pi.selEdge = null;
          pi.selGroup = null;
          const sourceNode = runtimeGraph().nodes.find(node => node.id === nodeId);
          if (sourceNode?.mediaType === 'image') closeHoveredMedia();
          else if (sourceNode?.mediaType) openVaultNodeContent(pi, sourceNode);
          else if (sourceNode?.sourceRef) showToast('双击进入这个文件夹、文档或图空间', 'info', 2600);
          else showReadOnlyHint('node');
        }
        syncFocusedCommands();
        draw();
        return;
      }
      if (nodeId && isReadOnlyNode(nodeId)) {
        pi.selNode = nodeId;
        pi.selEdge = null;
        pi.selGroup = null;
        showReadOnlyHint('node');
        syncFocusedCommands();
        draw();
        return;
      }
      if (nodeId && isSpaceOccurrence(nodeId)) {
        saveCurrent();
        pi.selNode = nodeId;
        pi.selEdge = null;
        pi.selGroup = null;
        clearEd();
        showToast('实时引用的内容由源节点提供；可拖动、连线或删除，双击进入本体编辑', 'info', 3600);
        syncFocusedCommands();
        draw();
        return;
      }
      saveCurrent();
      if (nodeId && !pi.linkMode) {
        const compactImage = px.app.canvas.clientWidth < 620 && effectiveNode(nodeId)?.mediaType === 'image';
        if (compactImage) clearEd();
        pi.selNode = nodeId;
        pi.selEdge = null;
        pi.selGroup = null;
        if (compactImage) syncFocusedCommands();
        else fillNode(nodeId, touch && editCtx.prefersCompactSelection() ? 'compact' : undefined);
        draw();
        refreshSemanticLensForPane(pi);
        return;
      }
      if (handleLinkTap(x, y, pi, nodeId, touch)) return;
      if (pi.linkMode && !pi.linkSrc) {
        const hit = nodeId ? runtimeGraph().nodes.find(node => node.id === nodeId) : undefined;
        if (hit) {
          pi.linkSrc = hit.id;
          pi.linkCursorX = x;
          pi.linkCursorY = y;
          syncFocusedCommands();
          draw();
          if (!touch) showToast(`从「${hit.label || hit.id}」连接 · 选节点或点击空白处`, 'info', 2600);
        }
        return;
      }
      const visibility = hitVisibility();
      const nodes = (getSM().getSim()?.nodes() || []).filter((node: any) =>
        !pi.structureBoundaryShapes.has(node.id) && !visibility?.hiddenNodes.has(node.id),
      );
      let n = nodes.find((nd: any) => nodeContainsPoint(nd, x, y, pi.nodeExpand));
      const relation = n || pi.linkMode ? undefined : canvasRelationAt(pi, x, y, touch);
      const zoom = px.viewport.scale.x;
      const exactRelation = relation && (relation.kind === 'caption' ? relation.distance === 0 : relation.distance * zoom <= 1);
      if (!n && touch && visibility && !pi.linkMode && !exactRelation && !coordinateLayoutModes.has(pi.activeMode)) {
        n = hitNearbyTouchNode(x, y, nodes, zoom, node => {
          const body = sprites.get(node.id)?.container;
          return !!body && !body.destroyed && body.visible && body.renderable && !body.culled
            && body.alpha > HIERARCHY_VISIBLE_ALPHA && !isReadOnlyNode(node.id) && !isSpaceOccurrence(node.id);
        });
      }
      if (n) {
        pi.selNode = n.id;
        fillNode(n.id, touch && editCtx.prefersCompactSelection() ? 'compact' : undefined);
        draw(); refreshSemanticLensForPane(pi); return;
      }
      if (openCanvasRelationChoices(pi, relation, touch)) return;
      const edgeIndex = relation?.index ?? -1;
      if (edgeIndex >= 0) {
        if (relation?.kind === 'caption' && edgeIndex === pi.selEdge && beginEdgeCaptionEditForPane(pi, edgeIndex)) return;
        if (isReadOnlyEdge(edgeIndex)) {
          pi.selEdge = edgeIndex;
          showReadOnlyHint('edge');
        } else if (px.app.canvas.clientWidth < 620) {
          clearEd();
          pi.selEdge = edgeIndex;
          syncFocusedCommands();
        } else {
          fillProjectedEdge(edgeIndex);
        }
        draw();
        return;
      }
      for (const g of runtimeGraph().groups) {
        if (g.displayMode === 'none') continue;
        const members = nodes.filter((nd: any) => isNodeInGroup(nd, g));
        if (members.length === 0) continue;
        if (g.displayMode === 'fluid') { for (const m of members) { if ((m.x - x) ** 2 + (m.y - y) ** 2 <= ((m.radius || 9) * (g.fluidRadius || 3)) ** 2) { pi.selGroup = g.id; if (pi.index === PANE_LEFT) fillGroup(g.id); draw(); return; } } continue; }
      }
      pi.selNode = null; pi.selEdge = null; pi.selGroup = null; clearEd(); syncFocusedCommands(); draw(); refreshSemanticLensForPane(pi);
    },
    fillNode,
    fillEdge: fillProjectedEdge,
    fillGroup,
    onMediaHover: (nodeId: string | null) => {
      const px = panePixi(pi);
      if (!px) return;
      if (runtimeGraph().settings?.sourceMode === 'vault-readonly' || hasOpenContextMenu()
        || toolbarDropdownDetails.some(details => details.open) || document.documentElement.classList.contains('has-media-reader')) {
        if (hoveredMedia?.owner === px) closeHoveredMedia();
        return;
      }
      if (nodeId) {
        if (hoveredMedia?.owner === px && hoveredMedia.id === nodeId) return;
        if (isExpanded(nodeId, px)) return;
        closeHoveredMedia();
        const gn = runtimeGraph().nodes.find(n => n.id === nodeId);
        if (gn?.mediaType && gn.mediaType !== 'image' && gn?.mediaUrl) {
          const vp = px.viewport;
          const sn = (pi.simManager || simManager)?.getSim()?.nodes()?.find((n: any) => n.id === nodeId);
          if (sn) {
            let displayUrl = gn.mediaUrl;
            if (displayUrl && /^[A-Z]:[\\/]/.test(displayUrl)) {
              displayUrl = toFileUrl(displayUrl);
            }
            const overlay = showMedia(mediaOverlayContainer, { id: nodeId, owner: px }, gn.label || nodeId, gn.mediaType, displayUrl, mediaAccentForNode(gn, getTheme(pi.graphTheme)), () => {
              const sp = vp.toScreen(sn.x, sn.y);
              const rect = px.app.canvas.getBoundingClientRect();
              return { x: rect.left + sp.x, y: rect.top + sp.y, radius: getNodeVisualRadius(sn) * vp.scale.x };
            }, undefined, undefined, true, undefined, 'hover');
            if (overlay) hoveredMedia = { id: nodeId, owner: px };
          }
        }
      } else if (hoveredMedia?.owner === px) {
        closeHoveredMedia();
      }
    },
    onCreateLinkedNode: (sourceId: string, x: number, y: number, shiftKey?: boolean) => {
      if (pi.structureView || isReadOnlyNode(sourceId)) return;
      switchFocusedPane(pi.index);
      createChildNodeForPane(sourceId, pi.index === PANE_LEFT ? null : pi, { x, y, dashed: shiftKey });
    },
    onCreateEdge: (sourceId: string, targetId: string, shiftKey?: boolean) => {
      if (pi.structureView || isReadOnlyNode(sourceId) || isReadOnlyNode(targetId)) {
        showToast('结构内部视图暂不支持创建关系；只读入口也不能连线', 'warning', 3500);
        return;
      }
      pi.undoManager.pushSnapshot(runtimeGraph());
      const edge: any = { source: sourceId, target: targetId, label: '', color: '#BFBFBF', arrow: pi.defArrow, _createdAt: performance.now() };
      if (shiftKey) edge.lineStyle = 'dash-2';
      runtimeGraph().edges.push(edge);
      scheduleSave();
      const sim = getSM().getSim();
      if (sim) {
        const validEdges = runtimeGraph().edges.filter((e2: any) => (e2.lineStyle || 'solid') === 'solid' && !e2._conflict && !e2._dyingAt);
        sim.force("link", d3.forceLink(validEdges).id((d: any) => d.id).distance(pi.linkDist).strength(pi.linkStr));
        sim.alpha(0.3).restart();
        setTimeout(() => sim.alphaTarget(0), 3000);
      }
      draw();
    },
    // 卡片网格模式标识（供 ui-events 节点拖拽保持 pin 用）
    isCardGridMode: () => pi.activeMode === 'cardgrid' || pi.activeMode === 'category' || pi.activeMode === 'fullcat',
    clampNodeDrag: (id: string, x: number, y: number) => {
      return pi.layout.constrainNodePosition(id, x, y);
    },
  };
};
  const lastDragId0 = { v: _lastDragNodeId };
  bindPane0CanvasEvents(eventsCanvas, bindPaneEvents(
    pane0 as unknown as PaneState,
    pixi!, simManager, nodeSprites, lastDragId0
  ));
  if (pixi1) {
    const p1x = pixi1 as PixiLayers;
    const eventsCanvas1 = p1x.app.canvas as any;
    bindCanvasEvents(pane1, eventsCanvas1, bindPaneEvents(
      pane1, p1x, simManager1, pane1.nodeSprites, { v: null }
    ));
  }

  // 清理旧 demo 数据（仅首次迁移）
  localStorage.removeItem('fg-data-demo');
  const DEMO_ENABLED_KEY = 'fg-demo-enabled';
  const getDemoEnabled = () => localStorage.getItem(DEMO_ENABLED_KEY) !== 'false';
  let demoEnabled = getDemoEnabled();

  // Resolve the physical mount before restoring relative graph IDs or local recovery.
  const safDir = safIsAvailable() ? await safRestoreDirectory() : null;
  const ea2 = (window as any).electronAPI;
  if (safDir) {
    fileSystemMountPath = safDir.name;
    mountedStorageScope = `saf:${safDir.path}`;
    try {
      mountedSAFVault = await detectSAFVault(safDir);
    } catch (error) {
      // The directory kind is unknown. Keep the authorized tree from receiving root-level writes.
      safVaultDetectionFailed = true;
      showToast(`无法读取所选目录：${error instanceof Error ? error.message : error}`, 'error', 6000);
    }
    if (mountedSAFVault) await refreshVaultIndex();
  } else if (ea2) {
    const config = await ea2.configRead();
    const savedPath = typeof config.folderPath === 'string' ? config.folderPath : '';
    configuredGraphFolderRelative = typeof config.graphFolderRelative === 'string' ? config.graphFolderRelative : null;
    // Restore permission before fs-exists, which is guarded by the selected directories.
    const permission = savedPath ? await ea2.addAllowedDir(savedPath) : null;
    if (savedPath) {
      fileSystemMountPath = savedPath;
      if (permission?.ok && await ea2.exists(savedPath)) {
        const index = await refreshVaultIndex();
        mountedStorageScope = desktopWorkspaceStorageScope(graphStorageMountPath || savedPath);
        if (!desktopWorkspaceIssue && index?.isObsidianVault && config.graphFolderRelative !== index.graphRootRelative) {
          await ea2.configWrite({ folderPath: savedPath, graphFolderRelative: index.graphRootRelative });
        }
      } else {
        desktopWorkspaceIssue = '资料库暂不可用';
        mountedStorageScope = desktopWorkspaceStorageScope(savedPath, configuredGraphFolderRelative);
      }
    }
  } else if (capApp) {
    fileSystemMountPath = 'graphs';
  } else {
    const savedFolder = await loadFolderSelection();
    if (savedFolder && await restoreFolder(savedFolder.handle)) {
      const id = savedFolder.id ?? crypto.randomUUID();
      if (savedFolder.id || await saveFolderHandle(savedFolder.handle, id)) {
        fileSystemMountPath = savedFolder.handle.name;
        mountedStorageScope = `fsa:${id}`;
      }
    }
  }
  const graphPrintIndexReady = graphPrintStore.loadIndex(mountedStorageScope).catch(error => {
    console.warn('Unable to load graph print titles', error);
  });
  desktopApi?.onExternalFileChange?.((graphName: string, scope?: DesktopWatchScope) => {
    if (isCurrentDesktopWatchScope(scope, fileSystemMountPath, graphStorageMountPath || fileSystemMountPath)) {
      void handleExternalGraphChange(graphName);
    }
  });
  desktopApi?.onVaultFileChange?.((relativePath: string, scope?: DesktopWatchScope) => {
    if (!isCurrentDesktopWatchScope(scope, fileSystemMountPath)) return;
    if (/\.(?:jpe?g|png|gif|webp|svg|bmp|avif|ico|tiff?)$/i.test(relativePath)) imagePreviews.refresh();
    queueExternalVaultChange(relativePath);
  });

  await refreshFileTree();
  workbenchHistory = createWorkbenchHistory(localStorage, mountedStorageScope);
  // Capacitor may initialize its file plugin after the initial listing.
  if (capApp && !safDir && _flatTreePaths.length === 0) {
    [500, 1500, 3000, 4500].forEach(delay => setTimeout(() => { void refreshFileTree(); }, delay));
  }

  // A new external mount should not inherit unsaved tabs or seed demo files.
  const eligibleTab = (name: string) => !desktopWorkspaceIssue && name !== 'demo' && (mountedStorageScope === null
    || _flatTreePaths.includes(name) || graphRecovery(name).hasUnsynced()
    || (isVaultLocationTabId(name) && Boolean(vaultIndex)));
  const restored = restoreTabs();
  const defaultOpen = demoEnabled ? BUILTIN_NAMES.filter(eligibleTab) : [];
  const restoredTabs = restored?.tabs.filter(eligibleTab) ?? [];
  if (restored && restoredTabs.length > 0) {
    openTabs = restoredTabs;
    if (defaultOpen.length) {
      for (let i = defaultOpen.length - 1; i >= 0; i--) {
        const name = defaultOpen[i];
        if (!openTabs.includes(name)) openTabs.unshift(name);
      }
    }
    activeTab = (restored.active && restored.active !== 'demo' && openTabs.includes(restored.active)) ? restored.active : (openTabs[0] || '');
  } else {
    openTabs = desktopWorkspaceIssue ? [] : defaultOpen.length ? [...defaultOpen] : [_flatTreePaths[0] ?? '未命名.json'];
    activeTab = openTabs[0] ?? '';
  }
  // 恢复 pane1 标签
  const fallbackFirst = defaultOpen[0] ?? '';
  try {
    const panelKey = (key: string) => localStorage.getItem(workspaceStateKey(key + '-ep0'))
      ?? (mountedStorageScope === null ? localStorage.getItem(key + '-p1') : null);
    const p1tabs = (JSON.parse(panelKey(TABS_KEY) || '[]') as string[]).filter(eligibleTab);
    const p1active = panelKey(ACTIVE_KEY) || fallbackFirst;
    if (p1tabs.length > 0) {
      pane1.openTabs = p1tabs.filter((t: string) => t !== 'demo');
      if (demoEnabled) {
        for (const name of defaultOpen) {
          if (!pane1.openTabs.includes(name)) pane1.openTabs.unshift(name);
        }
      }
      pane1.activeTab = (p1active && p1active !== 'demo' && pane1.openTabs.includes(p1active)) ? p1active : (pane1.openTabs[0] || fallbackFirst);
    } else {
      pane1.openTabs = [...defaultOpen];
      pane1.activeTab = fallbackFirst;
    }
  } catch {
    pane1.openTabs = [...defaultOpen];
    pane1.activeTab = fallbackFirst;
  }
  syncSpaceNavigation();

  // 在 loadGraphData（触发模拟）之前就把原点屏中
  {
    const p = pixi!;
    if (p.app.canvas.clientWidth > 0) {
      p.viewport.position.set(p.app.canvas.clientWidth / 2, p.app.canvas.clientHeight / 2);
    }
  }
  if (activeTab) {
    const file = activeTab;
    try {
      const opensWall = workbenchHistory.showAtStartup && !document.querySelector('[aria-modal="true"]');
      const exists = _flatTreePaths.includes(file) || isVaultLocationTabId(file) || graphRecovery(file).hasUnsynced();
      const prepared = exists ? await readGraphData(file) : undefined;
      if (activeTab === file) {
        if (prepared === null) startupGraphUnavailable = file;
        else await loadGraphData(file, false, prepared, opensWall);
      }
    } catch (error) {
      if (activeTab === file) startupGraphUnavailable = file;
      console.error('Unable to open the startup graph', error);
    }
    if (startupGraphUnavailable) loadingOverlay.style.display = 'none';
  } else if (desktopWorkspaceIssue) loadingOverlay.style.display = 'none';
  syncGraphSubsetOriginLinks();
  renderModeBar();
  updateGwGh();
  // Pane 1 加载内置图（演示关闭时跳过）
  if (demoEnabled && pane1.activeTab) {
    try {
      const builtin1 = repairGraphCreatedOrders(JSON.parse(JSON.stringify(BUILTIN_GRAPHS[pane1.activeTab] || BUILTIN_GRAPHS[BUILTIN_NAMES[0]])));
      pane1.graph.nodes = builtin1.nodes;
      pane1.graph.edges = builtin1.edges;
      pane1.graph.groups = builtin1.groups || [];
      if (builtin1.settings) {
        for (const [k, v] of Object.entries(builtin1.settings)) {
          (pane1 as any)[k] = v;
        }
        pane1.graphTheme = (builtin1.settings as any).graphTheme || pane1.graphTheme;
      }
      applyPaneCanvasBg(pane1Container, pane1.graphTheme);
      { const ac = getAccentColorsForTheme(pane1.graphTheme);
        pane1.themeAccentColor = ac.accent; pane1.themeAccentAltColor = ac.accentAlt; }
      simManager1.initSim();
    } catch (e) { console.error('pane1 init error:', e); }
  }
  readyToDraw = true;
  // 首次打开立即同步绘制（模拟切标签后的行为）
  draw();

  let workbenchCoverRevision = 0;
  let workbenchCoverQueue: readonly WorkbenchSpace[] | null = null;
  let loadingWorkbenchCovers = false;
  const loadedWorkbenchCovers = new Set<string>();
  type CoverSnapshot = { cover: WorkbenchCover; palette: WorkbenchCoverPalette };
  const workbenchCoverCache = createWorkbenchCoverCache<CoverSnapshot>();
  const preparedWorkbenchCovers = new Map<string, CoverSnapshot>();
  let workbenchCoverSourceEpoch = 0;
  const invalidateWorkbenchCovers = () => {
    workbenchCoverSourceEpoch++;
    preparedWorkbenchCovers.clear();
    loadedWorkbenchCovers.clear();
  };
  let workbenchOrder: string[] = [];
  let workbenchOrderAdapter: FileAdapter | null = null;
  let workbenchVaultPath: string | null = null;
  let workbenchIdea: IdeaCapture<PaneState, FileAdapter> | undefined;
  let openingGraphFromWall = false;
  let committedWorkbenchEntry: { cancel: AbortController; done: Promise<void> } | undefined;
  let cancelWorkbenchReturn: (() => void) | undefined;
  const isWorkbenchSpace = (id: string) => Boolean(id) && !isBuiltin(id) && !isVaultLocationTabId(id);
  const workbenchSpace = (id: string): WorkbenchSpace => {
    const separator = id.lastIndexOf('/');
    return { id, title: graphTabLabel(id.slice(separator + 1)), detail: separator >= 0 ? id.slice(0, separator) : undefined };
  };
  const writableIdeaPath = (id: string) => isWorkbenchSpace(id)
    && findExistingForFile(id)?.graph.settings?.sourceMode !== 'vault-readonly';
  const workbenchGraphPalette = (source: GraphData, themeOverride?: string): WorkbenchCoverPalette => {
    const themeName = themeOverride || source.settings?.graphTheme || DEFAULT_GRAPH_THEME;
    const theme = getTheme(themeName);
    const dark = isThemeDark(theme);
    const hex = (color: number) => '#' + color.toString(16).padStart(6, '0');
    const accent = hex(getAccentColorsForTheme(themeName).accent);
    const colorStyle = source.settings?.nodeColorStyle || DEFAULT_SETTINGS.nodeColorStyle;
    const levels = Array.from({ length: 6 }, (_, i) => {
      const level = i + 1;
      if (colorStyle === 'uniform') return theme.nodeDefaultColor;
      if (colorStyle === 'spectrum') return hex(getSpectrumColor(level, dark, accent));
      if (colorStyle === 'spectrum-narrow') return hex(getNarrowSpectrumColor(level, dark, accent));
      return theme.headingColors?.[i] ?? hex(getHeadingColor(level, accent, dark));
    });
    return {
      background: theme.canvasBackground, ink: theme.labelColor, accent,
      edge: theme.edgeColors?.explicit ?? theme.labelColor, levels,
    };
  };
  const updateWorkbench = () => {
    const pane = focusedPaneState();
    const ideaPicking = workbenchIdea?.picking === true;
    const id = ideaPicking ? workbenchIdea?.file ?? '' : workbenchPanePick?.create ? '' : paneLoadedTab(workbenchPanePick?.pane ?? pane);
    const available = new Set(fileTreeAdapter === adapter ? _flatTreePaths.filter(isWorkbenchSpace) : []);
    const retained = workbenchOrderAdapter === adapter ? workbenchOrder.filter(path => available.has(path)) : [];
    workbenchOrderAdapter = adapter;
    const newPaths = [...available].sort((a, b) => a.localeCompare(b));
    workbenchOrder = [...new Set([...retained, ...newPaths])];
    const library = vaultIndex?.isObsidianVault ? vaultIndex : null;
    if (!library) workbenchVaultPath = null;
    let folder = library && workbenchVaultPath !== null ? getVaultWallFolder(library, workbenchVaultPath) : null;
    while (library && workbenchVaultPath !== null && !folder) {
      workbenchVaultPath = workbenchVaultPath ? workbenchVaultPath.split('/').slice(0, -1).join('/') : null;
      folder = workbenchVaultPath !== null ? getVaultWallFolder(library, workbenchVaultPath) : null;
    }
    const spaces: WorkbenchSpace[] = ideaPicking ? workbenchOrder.filter(writableIdeaPath).map(workbenchSpace) : folder
      ? folder.entries.map(entry => entry.kind === 'graph'
        ? { id: entry.id, title: entry.title }
        : { id: entry.id, title: entry.title, kind: entry.kind === 'folder' ? 'folder' : 'resource', detail: entry.detail })
      : workbenchOrder.map(workbenchSpace);
    if (!ideaPicking && !folder && library) spaces.unshift({ id: vaultSpaceTabId(), title: library.name || 'Obsidian 资料库', kind: 'library' });
    if (!desktopWorkspaceIssue && !ideaPicking && !folder && !spaces.length && demoEnabled) {
      for (const name of BUILTIN_NAMES) spaces.push({ ...workbenchSpace(name), example: true });
    }
    const current = spaces.find(space => space.id === id) ?? null;
    const { headingColors } = getTheme(pane.graphTheme);
    for (let level = 1; level <= 6; level++) {
      const property = `--ns-wall-h${level}`;
      const color = headingColors?.[level - 1];
      if (color) workbenchHome.element.style.setProperty(property, color);
      else workbenchHome.element.style.removeProperty(property);
    }
    workbenchHome.update({
      current,
      spaces,
      location: folder && !ideaPicking ? {
        id: vaultSpaceTabId(folder.path), title: folder.title, parentTitle: folder.parentTitle ?? '主界面',
      } : null,
      paneTarget: workbenchPanePick ? panePickName(workbenchPanePick.pane.index) : undefined,
      pickingForExcerpt: Boolean(workbenchPanePick?.placeExcerpt),
      choosingIdeaDestination: ideaPicking,
      resumeSpaceIds: desktopWorkspaceIssue ? undefined : workbenchPositionMemory.load()?.panes.map(position => position.id),
      recoveryAvailable: !desktopWorkspaceIssue,
      workspaceUnavailable: folder ? undefined : desktopWorkspaceIssue ?? undefined,
      showAtStartup: workbenchHistory.showAtStartup,
      canReturnToCanvas: !startupGraphUnavailable && (!desktopWorkspaceIssue || isVaultLocationTabId(id)),
    });
  };

  const navigateWorkbenchVault = (path: string | null) => {
    if (path === workbenchVaultPath) return;
    cancelWorkbenchReturn?.();
    workbenchVaultPath = path;
    workbenchCoverRevision++;
    workbenchCoverQueue = null;
    loadedWorkbenchCovers.clear();
    updateWorkbench();
  };

  const dismissWorkbench = (restorePreviousFocus = true, animateDeparture = false) => {
    cancelWorkbenchReturn?.();
    const laidOut = finishStartupCanvasLayout();
    if (workbenchIdea) {
      ideaDialog.hide();
      workbenchIdea = undefined;
    }
    workbenchPanePick = null;
    workbenchCoverRevision++;
    workbenchCoverQueue = null;
    workbenchHome.setVisible(false, restorePreviousFocus, animateDeparture);
    wordSea.repaint();
    if (laidOut) draw();
  };

  const revealActiveSpace = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    focusedPaneState().canvasContainer.animate([{ opacity: 0.68 }, { opacity: 1 }], { duration: 165, easing: 'ease-out' });
  };

  const createWorkbenchHandoff = (
    anchor: WorkbenchCoverAnchor | undefined,
    bounds: DOMRectReadOnly,
    host: HTMLElement = appShell,
    returning = false,
    paintBackground = true,
  ) => {
    if (!anchor || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    if (!bounds.width || !bounds.height || !anchor.rect.width || !anchor.rect.height) return null;
    const layer = document.createElement('div');
    layer.className = 'fg-workbench-handoff';
    const cover = document.createElement('div');
    cover.className = 'fg-workbench-handoff-cover';
    cover.setAttribute('aria-hidden', 'true');
    const palette = getComputedStyle(anchor.artwork);
    const wallBackground = palette.getPropertyValue('--ns-home-field').trim();
    cover.style.backgroundColor = anchor.palette?.background || palette.getPropertyValue('--ns-cover-surface').trim() || wallBackground;
    cover.style.color = anchor.palette?.ink || palette.color;
    for (const property of ['--ns-cover-edge', '--ns-wall-h1', '--ns-wall-h2', '--ns-wall-h3', '--ns-wall-h4', '--ns-wall-h5', '--ns-wall-h6']) {
      const value = palette.getPropertyValue(property).trim();
      if (value) cover.style.setProperty(property, value);
    }
    cover.append(anchor.artwork.cloneNode(true));
    layer.append(cover);
    const frame = (rect: DOMRectReadOnly): Keyframe => ({
      left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
    });
    const frames = returning ? [frame(bounds), frame(anchor.rect)] : [frame(anchor.rect), frame(bounds)];
    const expansion = cover.animate(frames, {
      duration: WORKBENCH_MORPH_DURATION, easing: 'cubic-bezier(.2,.7,.25,1)', fill: 'both',
    });
    expansion.pause();
    // Measure the cloned SVG at the exhibit's size before either direction starts.
    expansion.currentTime = returning ? WORKBENCH_MORPH_DURATION : 0;
    if (!returning && paintBackground) {
      layer.animate([{ backgroundColor: 'transparent' }, { backgroundColor: cover.style.backgroundColor }], {
        duration: 190, fill: 'forwards',
      });
    }
    host.append(layer);
    return { layer, cover, expansion };
  };

  const workbenchNodeDestinations = (pane: PaneState, anchor: WorkbenchCoverAnchor) => {
    const px = panePixi(pane);
    const sprites = pane.index === PANE_LEFT ? nodeSprites : extraSprites[pane.index - 1];
    if (!px || !sprites || !anchor.cover) return null;
    const canvas = px.app.canvas.getBoundingClientRect();
    const viewport = px.viewport;
    if (!canvas.width || !canvas.height || !viewport.screenWidth || !viewport.screenHeight) return null;
    const ids = new Set(anchor.cover.points.map(point => point.id));
    const targets = new Map<string, NodeSprite>();
    for (const [id, sprite] of sprites) {
      if (ids.has(String(id))) targets.set(String(id), sprite);
    }
    return (id: string): ScreenNode | null => {
      const sprite = targets.get(id);
      if (!sprite || sprite.container.destroyed || !sprite.container.visible || !viewport.screenWidth || !viewport.screenHeight) return null;
      // The renderer may finish a pending window resize after this animation starts.
      const scaleX = canvas.width / viewport.screenWidth;
      const scaleY = canvas.height / viewport.screenHeight;
      const screen = viewport.toScreen(sprite.container.x, sprite.container.y);
      const x = canvas.left + screen.x * scaleX;
      const y = canvas.top + screen.y * scaleY;
      if (!Number.isFinite(x) || !Number.isFinite(y)
        || x < canvas.left || x > canvas.right || y < canvas.top || y > canvas.bottom) return null;
      const radius = sprite.radius * Math.abs(sprite.container.scale.x * viewport.scale.x) * scaleX;
      return { x, y, radius: Number.isFinite(radius) ? Math.max(.5, radius) : 1 };
    };
  };

  const captureWorkbenchPane = (pane: PaneState): HTMLCanvasElement | null => {
    const px = panePixi(pane);
    if (!px) return null;
    const bounds = px.app.canvas.getBoundingClientRect();
    const { width, height } = px.app.renderer.screen;
    if (!bounds.width || !bounds.height || !width || !height) return null;
    try {
      const snapshot = px.captureMagnifierRegion({ x: 0, y: 0, width, height, resolution: Math.min(1, 1600 / Math.max(width, height)) });
      if (!(snapshot instanceof HTMLCanvasElement)) return null;
      Object.assign(snapshot.style, {
        left: `${bounds.left}px`, top: `${bounds.top}px`, width: `${bounds.width}px`, height: `${bounds.height}px`,
        backgroundColor: getComputedStyle(pane.canvasContainer).backgroundColor,
      });
      snapshot.setAttribute('aria-hidden', 'true');
      return snapshot;
    } catch {
      // A lost WebGL context or unavailable capture still permits returning to the gallery.
      return null;
    }
  };

  const playWorkbenchReturn = (pane: PaneState, anchor: WorkbenchCoverAnchor): Promise<void> | null => {
    if (!isElectron || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches || !anchor.cover?.points.length) return null;
    const destination = workbenchNodeDestinations(pane, anchor);
    const px = panePixi(pane);
    if (!px || !destination) return null;
    const positions = new Map<string, ScreenNode>();
    for (const { id } of anchor.cover.points) {
      const position = id === null ? null : destination(id);
      if (id !== null && position) positions.set(id, position);
    }
    if (!positions.size) return null;
    const snapshot = captureWorkbenchPane(pane);
    if (!snapshot) return null;
    const home = workbenchHome.element;
    const handoff = createWorkbenchHandoff(anchor, px.app.canvas.getBoundingClientRect(), home, true);
    if (!handoff) return null;
    const { layer, cover, expansion } = handoff;
    layer.classList.add('fg-workbench-return');
    const snapshots = [snapshot];
    for (const other of allPaneOwners()) {
      if (other === pane) continue;
      const image = captureWorkbenchPane(other);
      if (image) snapshots.push(image);
    }
    layer.append(...snapshots);
    const movement = animateWorkbenchCoverNodes(layer, cover, anchor.cover, id => positions.get(id) ?? null, expansion, true);
    if (!movement) {
      layer.remove();
      return null;
    }

    const visibility = anchor.artwork.style.visibility;
    const events = new AbortController();
    const finish = () => {
      if (events.signal.aborted) return;
      events.abort();
      for (const animation of layer.getAnimations({ subtree: true })) animation.cancel();
      layer.remove();
      anchor.artwork.style.visibility = visibility;
      if (cancelWorkbenchReturn === finish) cancelWorkbenchReturn = undefined;
    };
    cancelWorkbenchReturn = finish;
    for (const event of ['pointerdown', 'wheel', 'keydown', 'resize']) {
      window.addEventListener(event, finish, { signal: events.signal, capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', finish, { signal: events.signal });
    anchor.artwork.style.visibility = 'hidden';
    home.classList.add('has-cover-return');
    const fades = snapshots.map(image => image.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 155, easing: 'ease-out', fill: 'forwards',
    }));
    const lines = layer.querySelector('.fg-workbench-handoff-map');
    if (lines) fades.push(lines.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 105, fill: 'forwards' }));
    expansion.currentTime = 0;
    expansion.play();
    return Promise.allSettled([movement, expansion.finished, ...fades.map(animation => animation.finished)])
      .then(finish);
  };

  const playWorkbenchEntry = async (
    pane: PaneState, handoff: NonNullable<ReturnType<typeof createWorkbenchHandoff>>, anchor: WorkbenchCoverAnchor, allowMotion: boolean,
    returnSignal?: AbortSignal,
  ) => {
    const interruption = watchWorkbenchEntryInterruption(handoff.layer, workbenchHome.finishDeparture, returnSignal);
    try {
      if (interruption.signal.aborted) return;
      await transitionPaint();
      if (interruption.signal.aborted) return;
      const destination = allowMotion && workbenchNodeDestinations(pane, anchor);
      const movement = destination
        ? animateWorkbenchCoverNodes(handoff.layer, handoff.cover, anchor.cover, destination, handoff.expansion)
        : null;
      handoff.expansion.play();
      const fade = movement
        ? handoff.layer.animate([{ opacity: 1 }, { opacity: 1, offset: .48 }, { opacity: 0 }], {
          duration: WORKBENCH_MORPH_DURATION, fill: 'forwards',
        })
        : handoff.layer.animate([{ opacity: 1 }, { opacity: 0 }], {
          delay: 225, duration: 150, easing: 'ease-out', fill: 'forwards',
        });
      await Promise.allSettled([movement, fade.finished]);
    } finally {
      interruption.abort();
    }
  };

  const enterWorkbenchSpace = async (anchor: WorkbenchCoverAnchor | undefined, fileName?: string, routeId?: string) => {
    if (openingGraphFromWall || blockForTextDraft('切换空间')) return;
    cancelWorkbenchReturn?.();
    openingGraphFromWall = true;
    let handoff: ReturnType<typeof createWorkbenchHandoff> = null;
    let loadingStatus: HTMLDivElement | undefined;
    const loadingNotice = fileName && window.setTimeout(() => {
      loadingStatus = document.createElement('div');
      loadingStatus.className = 'ns-home-opening-status';
      loadingStatus.setAttribute('role', 'status');
      loadingStatus.textContent = '正在打开…';
      workbenchHome.element.append(loadingStatus);
    }, 650);
    const clearLoadingNotice = () => {
      if (typeof loadingNotice === 'number') window.clearTimeout(loadingNotice);
      loadingStatus?.remove();
    };
    try {
      const pick = workbenchPanePick;
      const pane = pick?.pane ?? focusedPaneState();
      if (routeId) {
        if (pick || !fileName || isVaultLocationTabId(fileName) || !workbenchHome.element.open) return;
        const route = readingRouteMemory.list(fileName).find(item => item.id === routeId);
        if (!route) { showToast('这条阅读路线已移除', 'info'); return; }
        // Load and frame the destination behind the wall so there is only one visible camera handoff.
        handoff = createWorkbenchHandoff(anchor, pane.canvasContainer.getBoundingClientRect(), appShell, false, !splitActive);
        if (!await openWorkbenchPane(fileName, workbenchPickFor(pane))) return;
        syncReadingRoutePanel(true);
        if (routeBinding?.pane !== pane || !readingRoutePanel.open(route, { fromCover: true })) {
          showToast('当前画布暂时无法打开阅读路线', 'warning');
          return;
        }
      } else if (pick) {
        if (pick.placeExcerpt && (!fileName || !isWorkbenchSpace(fileName) || isVaultLocationTabId(fileName))) {
          showToast('请选择一张 NodeSpace 图放入摘录', 'info');
          return;
        }
        if (!fileName || !await openWorkbenchPane(fileName, pick)) return;
        if (pick.placeExcerpt) {
          pick.placeExcerpt(pane);
          clearLoadingNotice();
          dismissWorkbench();
          return;
        }
        switchFocusedPane(pane.index);
      } else if (fileName) {
        if (!await openWorkbenchPane(fileName, workbenchPickFor(pane))) return;
        if (anchor) anchor = workbenchHome.visibleCover(fileName);
      }
      clearLoadingNotice();
      if (!routeId) handoff = createWorkbenchHandoff(anchor, pane.canvasContainer.getBoundingClientRect(), appShell, false, !pick);
      dismissWorkbench(!pick && !routeId, Boolean(handoff));
      if (pick) focusPaneCanvas(pane);
      if (routeId) readingRoutePanel.focusNavigation();
      if (handoff && anchor) {
        // Only the visual handoff remains after the ordinary graph has opened.
        const cancel = !pick && !routeId ? new AbortController() : undefined;
        const done = playWorkbenchEntry(pane, handoff, anchor, !fileName || paneLoadedTab(pane) === fileName, cancel?.signal);
        const entry = cancel && { cancel, done };
        if (entry) committedWorkbenchEntry = entry;
        try {
          await done;
        } finally {
          if (entry && committedWorkbenchEntry === entry) committedWorkbenchEntry = undefined;
        }
      } else revealActiveSpace();
    } finally {
      clearLoadingNotice();
      handoff?.layer.remove();
      openingGraphFromWall = false;
    }
  };

  const workbenchPickFor = (pane: PaneState, placeExcerpt?: WorkbenchPanePick['placeExcerpt']): WorkbenchPanePick => ({
    pane, runtime: paneRuntime(pane), adapter, create: pane === pane1 && !splitActive, placeExcerpt,
  });

  const isWorkbenchPickAvailable = ({ pane, runtime, adapter: destination, create }: WorkbenchPanePick) =>
    destination === adapter && !mountWritesPaused && runtime === paneRuntime(pane)
      && (pane.index === PANE_LEFT || (create ? !splitActive && pane === pane1 : splitActive && extraPanes.includes(pane)));

  const openWorkbenchPane = async (
    fileName: string, pick: WorkbenchPanePick, reading?: Promise<GraphData | null | undefined>,
  ): Promise<boolean> => {
    const { pane, create } = pick;
    if (!isWorkbenchPickAvailable(pick)) throw new Error('目标窗格已变化，请取消后重新选图。');
    const prepared = await Promise.resolve(reading ?? prepareGraphForOpen(fileName)).catch(() => null);
    if (!workbenchHome.element.open) return false;
    if (!isWorkbenchPickAvailable(pick)) throw new Error('目标窗格已变化，请取消后重新选图。');
    if (prepared === null) throw new Error(graphOpenReadError(fileName));
    if (!create) return openTab(fileName, pane, prepared);
    let opened = false;
    try {
      opened = await openFirstSplitPane(fileName, prepared);
      if (opened) persistTabs();
      return opened;
    } finally {
      if (!opened && splitActive && extraPanes.length === 1 && adapter === pick.adapter) removeSplitPane(0);
    }
  };

  const returnFromGraphPrint = async (
    file: string, page: SavedGraphPrint, scope: string | null, view: GraphPrintOpening,
    bounds: () => DOMRectReadOnly, current: () => boolean,
  ): Promise<GraphPrintOpeningResult> => {
    const stillReading = () => current() && scope === mountedStorageScope && workbenchHome.element.open && !workbenchPanePick;
    if (!stillReading() || openingGraphFromWall || blockForTextDraft('返回原图')) return 'unavailable';
    const ids = new Set(page.composition.anchors.map(anchor => anchor.nodeId));
    const nodeId = typeof view === 'object' ? view.nodeId : undefined;
    if (nodeId !== undefined && !ids.has(nodeId)) return 'missing';
    cancelWorkbenchReturn?.();
    openingGraphFromWall = true;
    let handoff: ReturnType<typeof createWorkbenchHandoff> = null;
    try {
      const source = await openGraphPrintSource(file, stillReading);
      if (!source || !stillReading()) return 'unavailable';
      const { pane, layers, graph } = source;
      draw();
      const visibility = canvasHitVisibility.get(layers);
      const liveIds = new Set(graph.nodes.filter(node => !node._dying).map(node => String(node.id)));
      const layoutNodes = coordinateLayoutModes.has(pane.activeMode) ? graph.nodes
        : scopedPaneSimulationManager(pane)?.getSim()?.nodes() ?? graph.nodes;
      const positioned = layoutNodes.filter((node: any) => liveIds.has(String(node.id)) && Number.isFinite(node.x) && Number.isFinite(node.y)
        && (visibility?.graph !== graph || !visibility.hiddenNodes.has(node.id)));
      const matches = positioned.filter((node: any) => ids.has(String(node.id)));
      const selected = nodeId === undefined ? undefined : matches.find((node: any) => String(node.id) === nodeId);
      if (nodeId !== undefined && !selected) return liveIds.has(nodeId) ? 'hidden' : 'missing';
      if (view !== 'full' && !matches.length) return 'missing';

      const viewport = layers.viewport;
      viewport.plugins.remove('animate');
      viewport.plugins.get('decelerate')?.reset();
      pane.selEdge = pane.selGroup = null;
      pane.selNode = selected?.id ?? null;
      if (selected) fitPaneNodes(pane, [selected], 0);
      else if (view === 'saved') {
        viewport.setZoom(page.view.scale, false);
        viewport.moveCenter(page.view.centerX, page.view.centerY);
      } else if (view === 'current') fitPaneNodes(pane, matches, 0);
      else if (positioned.length) fitPaneNodes(pane, positioned, 0);
      else {
        viewport.setZoom(1, false);
        viewport.moveCenter(0, 0);
      }
      const cover = nodeId === undefined ? workbenchPrintCover(page) : buildWorkbenchPrintCover(page, nodeId);
      const anchor = workbenchPrintAnchor(cover, bounds());
      handoff = createWorkbenchHandoff(anchor, pane.canvasContainer.getBoundingClientRect(), appShell, false, !splitActive);
      graphPrintPreview.element.close();
      dismissWorkbench(false, Boolean(handoff));
      syncFocusedCommands();
      draw();
      saveSpaceViewportForPane(pane);
      focusPaneCanvas(pane);
      if (handoff) await playWorkbenchEntry(pane, handoff, anchor, true);
      else revealActiveSpace();
      return 'opened';
    } finally {
      handoff?.layer.remove();
      openingGraphFromWall = false;
    }
  };

  async function openGraphPrintSource(file: string, current: () => boolean) {
    const pane = focusedPaneState();
    if (!await openWorkbenchPane(file, workbenchPickFor(pane)) || !current() || paneLoadedTab(pane) !== file) return;
    const layers = panePixi(pane);
    if (!layers || pane.textViewActive) return;
    if (pane.structureView) exitStructureForPane(pane);
    if (pane.localContext) closeLocalContextForPane(pane);
    if (pane.layout.current instanceof SemanticLayoutController) pane.layout.current.flush();
    return { pane, layers, graph: paneRuntimeGraph(pane) };
  }

  async function retakeGraphPrint(
    file: string, previous: SavedGraphPrint, scope: string | null, current: () => boolean,
  ): Promise<GraphPrintRetake | Exclude<GraphPrintOpeningResult, 'opened'>> {
    const stillReadingScope = () => scope === mountedStorageScope && workbenchHome.element.open && !workbenchPanePick;
    const stillReading = () => current() && stillReadingScope();
    if (!stillReading() || openingGraphFromWall || blockForTextDraft('再次取图')) return 'unavailable';
    openingGraphFromWall = true;
    try {
      const source = await openGraphPrintSource(file, stillReading);
      if (!source || !stillReading() || !graphCanvasAvailable(source.pane)) return 'unavailable';
      const { pane, layers, graph } = source;
      const runtime = paneRuntime(pane);
      const ids = new Set(previous.composition.anchors.map(anchor => anchor.nodeId));
      const liveIds = new Set(graph.nodes.filter(node => !node._dying).map(node => String(node.id)));
      const missing = [...ids].filter(id => !liveIds.has(id)).length;
      if (missing === ids.size) return 'missing';
      const { scene, retained } = captureGraphPrint(pane, layers, ids, true);
      if (!scene || !retained?.size) return 'hidden';
      const hidden = ids.size - missing - retained.size;
      return {
        scene, retained, missing, hidden,
        keepPage: async composition => {
          if (!stillReadingScope() || panePixi(pane) !== layers || paneRuntime(pane) !== runtime || runtime.fileName !== file
            || runtime.fileOperationActive) throw new Error('原图已经切换');
          const { viewport } = layers;
          const paper = composition.framing;
          const view = paper ? {
            centerX: (composition.width / 2 - paper.offsetX) / paper.scale,
            centerY: (composition.height / 2 - paper.offsetY) / paper.scale,
            scale: Math.max(.05, Math.min(1.35, paper.scale * Math.min(
              viewport.screenWidth / composition.width, viewport.screenHeight / composition.height,
            ))),
          } : previous.view;
          const selected = new Set(composition.anchors.map(anchor => anchor.nodeId));
          const edgeCount = scene.edges.filter(edge => selected.has(edge.source) && selected.has(edge.target)).length;
          await graphPrintStore.save(scope, file, { composition, view, edgeCount }, composition.caption || previous.title);
        },
      };
    } finally {
      openingGraphFromWall = false;
    }
  }

  const resumeWorkbenchPosition = async () => {
    if (!workbenchHome.element.open || workbenchPanePick || openingGraphFromWall || blockForTextDraft('继续上次并排')) return;
    const saved = workbenchPositionMemory.load();
    if (!saved) return;
    cancelWorkbenchReturn?.();
    openingGraphFromWall = true;
    const picks = [workbenchPickFor(allPaneOwners()[0]), workbenchPickFor(pane1)];
    const prepared: (GraphData | null | undefined)[] = [];
    try {
      // Use the normal read and recovery path, with one recovery prompt at a time.
      for (const { id } of saved.panes) {
        try {
          prepared.push(isBuiltin(id) && !demoEnabled ? null : await prepareGraphForOpen(id));
        } catch {
          prepared.push(null);
        }
        if (!picks.every(isWorkbenchPickAvailable)) return;
      }
      const unavailable = prepared.map((data, index) => data === null ? panePickName(index) : null).filter(Boolean);
      if (unavailable.length === 2) {
        showToast('上次打开的两份空间都无法读取', 'warning');
        return;
      }
      commitAppearanceInput();
      for (const [index, pick] of picks.entries()) {
        if (prepared[index] === null || paneLoadedTab(pick.pane) === saved.panes[index].id) continue;
        const settings = index === PANE_LEFT ? collectSettings() : collectPaneSettings(pick.pane);
        if (!await saveRuntimeNow(pick.runtime, settings) || !picks.every(isWorkbenchPickAvailable)) return;
      }
      const restored: PaneState[] = [];
      for (const [index, pick] of picks.entries()) {
        const data = prepared[index];
        if (data === null) continue;
        if (!isWorkbenchPickAvailable(pick)) return;
        try {
          if (!await openWorkbenchPane(saved.panes[index].id, pick, Promise.resolve(data))) {
            if (!isWorkbenchPickAvailable(pick)) return;
            unavailable.push(panePickName(index));
            continue;
          }
        } catch (error) {
          if (pick.adapter !== adapter || mountWritesPaused) return;
          console.error('Unable to restore saved pane', error);
          unavailable.push(panePickName(index));
          continue;
        }
        const pane = pick.pane;
        if (pane.structureView) exitStructureForPane(pane);
        if (pane.localContext) closeLocalContextForPane(pane);
        restored.push(pane);
      }
      if (picks[0].adapter !== adapter || mountWritesPaused) return;
      if (!restored.length) {
        showToast('无法恢复这组并排位置，请重新选图。', 'warning');
        return;
      }
      if (restored.length === 2) dualPane.setFirstSplitRatio(saved.ratio);
      for (const pane of restored) {
        const { view, nodeId } = saved.panes[pane.index];
        const viewport = panePixi(pane)?.viewport;
        viewport?.setZoom(Math.max(.05, Math.min(8, view.scale)), false);
        viewport?.moveCenter(view.centerX, view.centerY);
        pane.selEdge = null;
        pane.selGroup = null;
        pane.selNode = nodeId && paneRuntimeGraph(pane).nodes.some(node => node.id === nodeId) ? nodeId : null;
        saveSpaceViewportForPane(pane);
      }
      const focus = restored.find(pane => pane.index === saved.focused) ?? restored[0];
      switchFocusedPane(focus.index);
      dismissWorkbench(false);
      draw();
      focusPaneCanvas(focus);
      revealActiveSpace();
      if (unavailable.length) showToast(`${unavailable[0]}的原空间无法读取，可在分屏菜单里重新选图。`, 'warning');
    } finally {
      openingGraphFromWall = false;
    }
  };

  const openWorkbenchBeside = async (space: WorkbenchSpace) => {
    if (workbenchPanePick || openingGraphFromWall || blockForTextDraft('并排打开')) return;
    cancelWorkbenchReturn?.();
    openingGraphFromWall = true;
    const source = focusedPaneState();
    const pick = workbenchPickFor(source.index === PANE_LEFT ? pane1 : pane0 as unknown as PaneState);
    try {
      if (await openWorkbenchPane(space.id, workbenchPickFor(source))) {
        workbenchPanePick = pick;
        updateWorkbench();
      }
    } finally {
      openingGraphFromWall = false;
    }
  };

  const createWorkbenchSpace = async (name: string, capture?: { title?: string }) => {
    if (desktopWorkspaceIssue) throw new Error(desktopWorkspaceIssue);
    const origin = focusedPaneState();
    const originatingTab = paneLoadedTab(origin);
    const { path, destination, scope } = await workspaceMutations.run(async lease => {
      const destination = lease.adapter;
      const path = await findAvailableSpacePath(backupFileStem(name), destination, isNewGraphPathReserved);
      const nodes: GraphData['nodes'] = [];
      if (capture) {
        const node = { id: createNodeId(nodes), label: capture.title || '新记录', x: 0, y: 0, headingLevel: 6, tags: [] };
        assignCreatedOrder(node, nodes);
        nodes.push(node);
      }
      await writeNewGraphInLease(lease, destination, path, { nodes, edges: [], groups: [], settings: { ...DEFAULT_SETTINGS, ...presetDefaults } });
      return { path, destination, scope: lease.scope };
    });
    const sameWorkspace = () => destination === adapter && scope === mountedStorageScope
      && !mountWritesPaused && !workspaceMutations.switching;
    try {
      if (!sameWorkspace()) return;
      await refreshFileTree();
      if (!sameWorkspace()) return;
      if (focusedPaneState() === origin && paneLoadedTab(origin) === originatingTab
        && !blockForTextDraft('打开新空间')) await openTab(path);
      if (!sameWorkspace()) return;
      workbenchHistory.visit(path);
      showToast('已新建「' + graphTabLabel(path) + '」', 'success');
    } catch {
      if (sameWorkspace()) showToast('已新建「' + graphTabLabel(path) + '」，可从侧栏打开', 'warning');
    }
  };

  const preparedPrintCovers = new Map<string, WorkbenchPrintCover>();
  const workbenchPrintCover = (page: SavedGraphPrint) => {
    const prepared = preparedPrintCovers.get(page.id);
    if (prepared) return prepared;
    const cover = buildWorkbenchPrintCover(page);
    if (preparedPrintCovers.size >= 56) {
      const oldest = preparedPrintCovers.keys().next();
      if (!oldest.done) preparedPrintCovers.delete(oldest.value);
    }
    preparedPrintCovers.set(page.id, cover);
    return cover;
  };

  const loadWorkbenchPrintCovers = async (spaces: readonly WorkbenchSpace[]) => {
    const scope = mountedStorageScope;
    await Promise.all(spaces.filter(space => !space.kind).map(async ({ id }) => {
      const printId = graphPrintStore.coverId(scope, id);
      if (!printId) { workbenchHome.setPrintCover(id); return; }
      const prepared = preparedPrintCovers.get(printId);
      if (prepared) { workbenchHome.setPrintCover(id, prepared); return; }
      try {
        const page = await graphPrintStore.read(scope, id, printId);
        if (scope !== mountedStorageScope || !workbenchHome.element.open || graphPrintStore.coverId(scope, id) !== printId) return;
        workbenchHome.setPrintCover(id, page ? workbenchPrintCover(page) : undefined);
      } catch (error) { console.warn('Unable to load this graph print cover', error); }
    }));
  };

  const loadWorkbenchCovers = async (spaces: readonly WorkbenchSpace[]) => {
    const paintCover = (id: string, { cover, palette }: CoverSnapshot) => {
      workbenchHome.setCover(id, cover, palette);
      loadedWorkbenchCovers.add(id);
    };
    const restorePrepared = (space: WorkbenchSpace) => {
      if (loadedWorkbenchCovers.has(space.id)) return false;
      const prepared = preparedWorkbenchCovers.get(space.id);
      if (!prepared) return true;
      paintCover(space.id, prepared);
      return false;
    };
    workbenchCoverRevision++;
    workbenchCoverQueue = spaces.filter(restorePrepared);
    if (loadingWorkbenchCovers) return;
    loadingWorkbenchCovers = true;
    try {
      while (workbenchCoverQueue && workbenchHome.element.open) {
        const visible = workbenchCoverQueue.filter(space => space.kind !== 'library' && space.kind !== 'folder'
          && (space.kind !== 'resource' || /\.md$/i.test(vaultPathFromTabId(space.id) || '')) && restorePrepared(space));
        workbenchCoverQueue = null;
        const revision = workbenchCoverRevision;
        const destination = adapter;
        const epoch = workbenchCoverSourceEpoch;
        const scope = mountedStorageScope ?? 'local';
        const isSourceCurrent = () => epoch === workbenchCoverSourceEpoch && destination === adapter
          && scope === (mountedStorageScope ?? 'local');
        const isCurrent = () => revision === workbenchCoverRevision && isSourceCurrent() && workbenchHome.element.open;
        const rememberCover = (id: string, snapshot: CoverSnapshot) => {
          if (!isSourceCurrent()) return;
          if (preparedWorkbenchCovers.size >= 512 && !preparedWorkbenchCovers.has(id)) {
            const oldest = preparedWorkbenchCovers.keys().next();
            if (!oldest.done) preparedWorkbenchCovers.delete(oldest.value);
          }
          preparedWorkbenchCovers.set(id, snapshot);
          if (isCurrent()) paintCover(id, snapshot);
        };
        const loadCover = async (space: WorkbenchSpace) => {
          try {
            const pane = focusedPaneState();
            const runtime = runtimeRegistry.get(space.id);
            const generation = runtime?.saveGeneration;
            const externalConflict = runtime?.externalConflict;
            const sourceTheme = runtime && (runtime.graph.settings?.graphTheme || DEFAULT_GRAPH_THEME);
            const focusedTheme = paneLoadedTab(pane) === space.id && pane.graphTheme !== sourceTheme ? pane.graphTheme : undefined;
            const useDraft = !!(runtime?.dirty || runtime?.savePending || runtime?.externalConflict);
            const vaultFile = space.kind === 'resource' ? vaultPathFromTabId(space.id) : null;
            const index = vaultIndex;
            const isItemSourceCurrent = () => isSourceCurrent() && (!vaultFile || index === vaultIndex)
              && generation === runtime?.saveGeneration && externalConflict === runtime?.externalConflict;
            const vaultResource = vaultFile ? vaultResourceForPath(vaultFile) : null;
            let vaultVersion: string | undefined;
            if (index && vaultResource) {
              if (mountedSAFVault) vaultVersion = vaultCoverInventoryVersion(index);
              else {
                await prepareObsidianBacklinks(index);
                if (!isCurrent() || index !== vaultIndex) return;
                vaultVersion = vaultMarkdownCoverVersion(index, vaultResource);
              }
            }
            let raw: string | null | undefined;
            const readRaw = async () => {
              const result = await destination.readFile(space.id);
              return result.ok && result.value && result.value.length <= 8 * 1024 * 1024 ? result.value : null;
            };
            const readVersion = async () => {
              if (space.example) return 'builtin';
              if (vaultFile) {
                if (!index || vaultVersion === undefined || index !== vaultIndex) return undefined;
                const stat = mountedSAFVault
                  ? await safStatFile(vaultFile).catch(() => undefined)
                  : await (window as any).electronAPI?.stat?.(joinVaultPath(index.rootPath, vaultFile));
                const version = stat?.isDir ? undefined : coverFileVersion(stat);
                return version && `${version}:${vaultVersion}`;
              }
              const stat = await destination.statFile?.(space.id);
              return stat?.ok ? coverFileVersion(stat.value) : undefined;
            };
            let version = useDraft ? undefined : await readVersion();
            if (!isItemSourceCurrent()) return;
            const verifyMetadata = version !== undefined && !space.example;
            if (!useDraft && version === undefined && !space.example) {
              if (!isCurrent()) return;
              raw = vaultFile ? await readVaultTextForPreview(vaultFile) : await readRaw();
              if (!isItemSourceCurrent()) return;
              if (raw !== null && (!vaultFile || vaultVersion !== undefined)) {
                version = `content:${coverFingerprint(raw)}${vaultVersion === undefined ? '' : `:${vaultVersion}`}`;
              }
            }
            const cacheKey = version === undefined ? null : {
              scope, id: space.id, version,
              theme: JSON.stringify([2, focusedTheme, vaultFile ? presetDefaults.graphTheme : null,
                vaultFile ? presetDefaults.nodeColorStyle : null]),
            };
            const cached = cacheKey ? await workbenchCoverCache.get(cacheKey) : undefined;
            if (!isItemSourceCurrent()) return;
            // Keep cache hits for re-entry, even if the wall has navigated since the lookup started.
            if (cached) {
              rememberCover(space.id, cached);
              return;
            }
            if (!isCurrent()) return;
            let source: GraphData | null | undefined;
            if (useDraft) source = runtime?.graph;
            else if (space.example) source = BUILTIN_GRAPHS[space.id];
            else if (vaultFile) source = raw === null ? null : await readVaultGraphData(space.id, raw);
            else {
              if (raw === undefined) raw = await readRaw();
              if (raw) {
                const parsed: unknown = JSON.parse(raw);
                if (isReadableGraphSnapshot(parsed)) source = parsed as GraphData;
              }
            }
            if (source && isItemSourceCurrent()) {
              const cover = buildWorkbenchCover(source);
              const palette = workbenchGraphPalette(source, focusedTheme);
              rememberCover(space.id, { cover, palette });
              if (cacheKey && (!verifyMetadata || await readVersion() === version) && isItemSourceCurrent()) {
                workbenchCoverCache.set(cacheKey, { cover, palette });
              }
            }
          } catch {
            // A preview can fail independently of opening the graph.
          }
        };
        for (let index = 0; index < visible.length && isCurrent(); index += 2) {
          await Promise.all(visible.slice(index, index + 2).map(loadCover));
        }
      }
    } finally {
      loadingWorkbenchCovers = false;
    }
  };

  let workbenchFileActionPending = false;
  const runWorkbenchFileAction = (action: () => Promise<void>) => {
    if (workbenchFileActionPending) return;
    workbenchFileActionPending = true;
    void action().catch(reportWorkbenchActionError).finally(() => { workbenchFileActionPending = false; });
  };

  const getWorkspaceSearchIndex = () => {
    if (workbenchSearch?.adapter !== adapter) {
      workbenchSearch = { adapter, index: new WorkspaceSearchIndex(adapter, path => workbenchSpace(path).title) };
      if (fileTreeAdapter === adapter) workbenchSearch.index.setFiles(_flatTreePaths.filter(isWorkbenchSpace));
    }
    return workbenchSearch.index;
  };
  const getWorkbenchSearch = () => {
    if (openingGraphFromWall || workbenchPanePick) return;
    const index = getWorkspaceSearchIndex();
    void refreshFileTree().catch(reportWorkbenchActionError);
    return index;
  };

  let searchReturn: { index: WorkspaceSearchIndex; targets: { pane: PaneState; file: string }[] } | undefined;
  const previewWorkbenchSearchResult = async (result: WorkspaceSearchResult, index: WorkspaceSearchIndex, version: object) => {
    if (!result.nodeId || workbenchSearch?.index !== index) return null;
    const graph = await index.readPreviewGraph(result.file, version);
    if (!graph || workbenchSearch?.index !== index) return null;
    const palette = workbenchGraphPalette(graph);
    return buildWorkspaceRelationPreview(graph, result.nodeId, palette, node => {
      const level = Number.isFinite(node.headingLevel) && node.headingLevel ? Math.round(node.headingLevel) : 6;
      return getExplicitGraphColor(node, 'node') ?? palette.levels[Math.max(1, Math.min(6, level)) - 1];
    });
  };

  const workspaceSearchNode = (graph: GraphData | null | undefined, id: string) =>
    graph?.nodes.find(candidate => candidate.id === id && !candidate._dying);

  const applyWorkbenchComparisonFrame = (pane: PaneState, layers: PixiLayers, anchor: GraphData['nodes'][number]) => {
    const { viewport } = layers;
    const { clientWidth, clientHeight } = pane.canvasContainer;
    if (clientWidth !== viewport.screenWidth || clientHeight !== viewport.screenHeight) resizeGraphCanvas(layers, pane.canvasContainer);
    const visibility = canvasHitVisibility.get(layers);
    const id = String(anchor.id);
    const neighbors = new Set<string>();
    if (visibility?.graph === scopedPaneGraph(pane)) {
      const addNeighbor = (edge: GraphEdge) => {
        const source = edgeEndpoint(edge.source), target = edgeEndpoint(edge.target);
        if (source === id && target !== id && !visibility.hiddenNodes.has(target)) neighbors.add(target);
        else if (target === id && source !== id && !visibility.hiddenNodes.has(source)) neighbors.add(source);
      };
      for (const edge of visibility.edgeGeometry.keys()) addNeighbor(edge);
      for (const { edge } of visibility.foldedLinks.values()) addNeighbor(edge);
    }
    const sprites = pane.index === PANE_LEFT ? nodeSprites : extraSprites[pane.index - 1];
    const boundsFor = (live: GraphData['nodes'][number]): ComparisonNodeBounds => {
      const { x, y } = live;
      const card = pane.activeMode === 'auto' ? live._semanticCard : undefined;
      const radius = getNodeVisualRadius(live);
      const w = card?.width > 0 ? card.width / 2 : radius, h = card?.height > 0 ? card.height / 2 : radius;
      const title = renderedNodeTitleHitBounds(sprites?.get(live.id), viewport);
      const header = pane.structureBoundaryShapes.get(live.id)?.headerRect;
      return { x, y, bounds: {
        left: Math.min(x - w, title?.left ?? x, header?.minX ?? x),
        top: Math.min(y - h, title?.top ?? y, header?.minY ?? y),
        right: Math.max(x + w, title?.right ?? x, header?.maxX ?? x),
        bottom: Math.max(y + h, title?.bottom ?? y, header?.maxY ?? y),
      } };
    };
    const candidates = routePositionedNodes(pane)
      .filter(live => neighbors.has(String(live.id)) && !live._dying && Number.isFinite(live.x) && Number.isFinite(live.y))
      .map(boundsFor);
    const canvas = layers.app.canvas.getBoundingClientRect();
    const insets = graphFramingInsets(canvas);
    const width = viewport.screenWidth, height = viewport.screenHeight;
    const left = insets.left + 12, right = width - insets.right - 12;
    const top = insets.top + 12, bottom = height - insets.bottom - 12;
    const titleSize = Number(sprites?.get(id)?.label.style.fontSize) || pane.labelSize;
    const view = frameSearchComparison(boundsFor(anchor), candidates, {
      width, height, frame: { left, right, top, bottom }, scale: viewport.scale.x, centerLocked: pane.centerMode,
    }, titleSize);
    if (!view) return false;
    viewport.setZoom(view.scale, false);
    viewport.moveCenter(view.centerX, view.centerY);
    return true;
  };

  const locateWorkbenchSearchNode = (pane: PaneState, node: GraphData['nodes'][number], includeNeighbors = false) => {
    if (pane.structureView) exitStructureForPane(pane);
    if (pane.localContext) closeLocalContextForPane(pane);
    if (pane.layout.current instanceof SemanticLayoutController) pane.layout.current.flush();
    if (includeNeighbors) changedReferencePanes.add(pane);
    draw();
    const layers = panePixi(pane);
    const anchor = routeNodePosition(pane, node.id)
      ?? (node.structureParentId ? routeNodePosition(pane, node.structureParentId) : null);
    if (!layers || !anchor) return { notice: '已打开原图，这个节点当前不在可见范围内' };
    const { viewport } = layers;
    viewport.plugins.remove('animate');
    viewport.plugins.get('decelerate')?.reset();
    if (!includeNeighbors || !applyWorkbenchComparisonFrame(pane, layers, anchor)) viewport.moveCenter(anchor.x, anchor.y);
    pane.selNode = anchor.id;
    pane.selEdge = pane.selGroup = null;
    if (includeNeighbors) changedReferencePanes.add(pane);
    return anchor.id === node.id ? { located: true } : { notice: '已定位到节点所在的折叠结构' };
  };

  const openWorkbenchSearchResult = async (
    result: WorkspaceSearchResult, index: WorkspaceSearchIndex, current: () => boolean,
    previewAnchor?: WorkbenchCoverAnchor,
  ): Promise<string | void> => {
    const available = () => current() && workbenchSearch?.index === index && fileTreeAdapter === adapter
      && _flatTreePaths.includes(result.file) && workbenchHome.element.open && !workbenchPanePick;
    if (!available()) return '这个结果已不在当前工作区';
    if (openingGraphFromWall || blockForTextDraft('打开查找结果')) return '当前无法切换空间';
    cancelWorkbenchReturn?.();
    openingGraphFromWall = true;
    let handoff: ReturnType<typeof createWorkbenchHandoff> = null;
    try {
      const pane = focusedPaneState();
      if (!await openWorkbenchPane(result.file, workbenchPickFor(pane)) || !available()) return '这个结果暂时无法打开';
      let notice: string | undefined;
      if (result.nodeId) {
        const node = workspaceSearchNode(paneRuntimeGraph(pane), result.nodeId);
        if (!node) {
          index.invalidate(result.file);
          return '这个节点已不在原图';
        }
        const location = locateWorkbenchSearchNode(pane, node);
        notice = location.notice;
        syncFocusedCommands();
        if (location.located) handoff = createWorkbenchHandoff(previewAnchor, pane.canvasContainer.getBoundingClientRect(), appShell, false, !splitActive);
      }
      searchReturn = { index, targets: [{ pane, file: result.file }] };
      dismissWorkbench(false, Boolean(handoff));
      if (notice) showToast(notice);
      draw();
      saveSpaceViewportForPane(pane);
      focusPaneCanvas(pane);
      if (handoff && previewAnchor) await playWorkbenchEntry(pane, handoff, previewAnchor, true);
      else revealActiveSpace();
    } finally {
      handoff?.layer.remove();
      openingGraphFromWall = false;
    }
  };

  const openWorkbenchSearchComparison: OpenSearchComparison = async (pair, index, current) => {
    const destination = adapter;
    const available = () => current() && adapter === destination && workbenchSearch?.index === index
      && fileTreeAdapter === adapter && !mountWritesPaused && workbenchHome.element.open && !workbenchPanePick
      && pair.every(result => _flatTreePaths.includes(result.file));
    if (!available()) return '有一处结果已不在当前工作区';
    if (openingGraphFromWall || splitPending || blockForTextDraft('打开对照')) return '当前无法打开对照';

    const origin = focusedPaneState();
    const targets = [allPaneOwners()[0], pane1].map((pane, side) => ({
      pane, pick: workbenchPickFor(pane), originalFile: paneLoadedTab(pane), result: pair[side],
    }));
    const wasSplit = splitActive;
    const prepared = new Map<string, GraphData | null | undefined>();
    let switching = false, completed = false;
    const targetsReady = () => available() && targets.every(({ pick }) => isWorkbenchPickAvailable(pick));
    cancelWorkbenchReturn?.();
    openingGraphFromWall = splitPending = true;
    syncSplitControls();
    try {
      for (const { result } of targets) {
        if (!prepared.has(result.file)) prepared.set(result.file, await prepareGraphForOpen(result.file));
        if (!targetsReady()) return '工作区已变化，请重新选择两处结果';
        const data = prepared.get(result.file);
        if (data === null) return `无法打开「${result.label}」的原图`;
        if (result.nodeId && !workspaceSearchNode(data ?? findExistingForFile(result.file)?.graph, result.nodeId)) {
          index.invalidate(result.file);
          return `「${result.label}」已不在原图，可以换一处对照`;
        }
      }

      commitAppearanceInput();
      for (const { pane, pick, result, originalFile } of targets) {
        if (originalFile === result.file) continue;
        const settings = pane.index === PANE_LEFT ? collectSettings() : collectPaneSettings(pane);
        if (!await saveRuntimeNow(pick.runtime, settings) || !targetsReady()) return '请先保存当前窗格，再打开对照';
      }

      switching = true;
      for (const { pick, result } of targets) {
        if (!available() || !await openWorkbenchPane(result.file, pick, Promise.resolve(prepared.get(result.file)))) {
          return `暂时无法打开「${result.label}」的原图`;
        }
      }
      if (!available() || !targets.every(({ pane, result }) => paneLoadedTab(pane) === result.file)) return '对照的目标已变化';
      const nodes = targets.map(({ pane, result }) => result.nodeId ? workspaceSearchNode(paneRuntimeGraph(pane), result.nodeId) : undefined);
      for (const [side, { result }] of targets.entries()) {
        if (!result.nodeId || nodes[side]) continue;
        index.invalidate(result.file);
        return `「${result.label}」已不在原图，可以换一处对照`;
      }

      const notices: string[] = [];
      for (const [side, { pane }] of targets.entries()) {
        const node = nodes[side];
        if (node) {
          const { notice } = locateWorkbenchSearchNode(pane, node, true);
          if (notice) notices.push(`${panePickName(pane.index)} ${notice}`);
        }
        saveSpaceViewportForPane(pane);
      }
      const focus = targets[0].pane;
      const comparisonSide = ({ pane, result }: typeof targets[number], nodeId: string): SearchNeighborSide => ({
        pane, file: result.file, nodeId, runtime: paneRuntime(pane), load: paneGraphLoads.get(pane),
      });
      searchNeighborPair = pair[0].nodeId && pair[1].nodeId ? { adapter: destination, sides: [
        comparisonSide(targets[0], pair[0].nodeId), comparisonSide(targets[1], pair[1].nodeId),
      ] } : undefined;
      searchReturn = { index, targets: targets.map(({ pane, result }) => ({ pane, file: result.file })) };
      switchFocusedPane(focus.index);
      syncFocusedCommands();
      dismissWorkbench(false);
      draw();
      focusPaneCanvas(focus);
      revealActiveSpace();
      if (notices.length) showToast(notices.join(' · '));
      completed = true;
    } finally {
      if (switching && !completed && adapter === destination && !mountWritesPaused) {
        if (!wasSplit && splitActive && extraPanes.length === 1) removeSplitPane(0);
        for (const { pane, originalFile, result } of [...targets].reverse()) {
          if (!originalFile || originalFile === result.file || paneLoadedTab(pane) !== result.file
            || (pane.index !== PANE_LEFT && !splitActive)) continue;
          await openTab(originalFile, pane).catch(error => console.error('Unable to restore previous pane', error));
        }
        if (allPaneOwners().includes(origin)) switchFocusedPane(origin.index);
      }
      openingGraphFromWall = splitPending = false;
      syncSplitControls();
    }
  };

  await graphPrintIndexReady;
  const ideaDialog = createWorkbenchIdeaDialog({
    choose: () => {
      const draft = workbenchIdea;
      if (!draft || !draft.matchesWorkspace(adapter, mountedStorageScope) || !workbenchOrder.some(writableIdeaPath)
        || !draft.beginChoice()) return;
      ideaDialog.hide();
      updateWorkbench();
    },
    cancel: () => {
      workbenchIdea = undefined;
      ideaDialog.hide();
    },
    save: saveWorkbenchIdea,
  });

  function showWorkbenchIdea(initial?: string) {
    const draft = workbenchIdea;
    if (!draft) return;
    ideaDialog.setDestination({
      label: draft.file ? draft.file.replace(/\.json$/i, '').split('/').join(' / ') : '新建「随手记」',
      canChoose: workbenchOrder.some(writableIdeaPath),
    });
    ideaDialog.show(initial);
  }

  function resumeWorkbenchIdea() {
    const draft = workbenchIdea;
    if (!draft?.cancelChoice()) return;
    updateWorkbench();
    showWorkbenchIdea();
  }

  async function chooseWorkbenchIdea(file: string) {
    const draft = workbenchIdea;
    if (!draft?.picking || !draft.matchesWorkspace(adapter, mountedStorageScope) || !workbenchOrder.includes(file) || !writableIdeaPath(file)) return;
    const choice = draft.issueChoice();
    if (!choice) return;
    const graph = findExistingForFile(file)?.graph ?? await readGraphData(file, true);
    if (workbenchIdea !== draft || !draft.isChoiceCurrent(choice) || !draft.matchesWorkspace(adapter, mountedStorageScope)) return;
    if (!graph || graph.settings?.sourceMode === 'vault-readonly') {
      showToast('这个空间暂时无法写入', 'warning');
      return;
    }
    if (!draft.acceptChoice(choice, file)) return;
    updateWorkbench();
    showWorkbenchIdea();
  }

  async function saveWorkbenchIdea(title: string): Promise<string | void> {
    const draft = workbenchIdea;
    if (!draft || !draft.matchesWorkspace(adapter, mountedStorageScope) || mountWritesPaused || workspaceMutations.switching) return '工作区已变化，当前草稿仍在';
    if (blockForTextDraft('记录想法')) return '请先应用画布中的文字草稿';
    if (!draft.beginSave()) return '请先完成当前记录操作';
    try {
      const file = draft.file;
      if (!file) {
        await createWorkbenchSpace('随手记', { title });
        if (workbenchIdea === draft) dismissWorkbench(false);
        return;
      }
      const { pane } = draft;
      const stillRecording = () => workbenchIdea === draft && workbenchHome.element.open && draft.matchesWorkspace(adapter, mountedStorageScope)
        && !mountWritesPaused && !workspaceMutations.switching && focusedPaneState() === pane;
      const destinationUnavailable = '目标空间暂时无法写入，可以改选后再记录';
      if (!writableIdeaPath(file)) return destinationUnavailable;
      const prepared = await prepareGraphForOpen(file);
      if (!stillRecording() || prepared === null || prepared?.settings?.sourceMode === 'vault-readonly') return destinationUnavailable;
      if (!await openWorkbenchPane(file, workbenchPickFor(pane), Promise.resolve(prepared))
        || !stillRecording() || paneLoadedTab(pane) !== file || !canvasMediaImportAvailable(pane)) return destinationUnavailable;
      if (pane.structureView) exitStructureForPane(pane);
      if (pane.localContext) closeLocalContextForPane(pane);
      const graph = paneRuntimeGraph(pane);
      const center = panePixi(pane)?.viewport.center ?? { x: 0, y: 0 };
      const node = { id: createNodeId(graph.nodes), label: title, headingLevel: 6, tags: [], x: center.x, y: center.y, _isNew: true };
      if (!commitCreatedPaneNodes(pane, graph, [node], null)) return destinationUnavailable;
      dismissWorkbench(false);
      showToast(`已记到「${graphTabLabel(file)}」`, 'success');
    } finally {
      draft.finishSave();
    }
  }

  let graphPrintOpenRequest = 0;
  let workbenchCoverLoad: Promise<void> | undefined;
  const workbenchHome = createWorkbenchHome({
    onContinue: anchor => { void enterWorkbenchSpace(anchor).catch(reportWorkbenchActionError); },
    onOpen: (space, anchor) => {
      if (workbenchIdea?.picking) {
        void chooseWorkbenchIdea(space.id).catch(reportWorkbenchActionError);
        return;
      }
      if (space.kind === 'library' || space.kind === 'folder') {
        const path = vaultSpacePathFromTabId(space.id);
        if (path !== null) navigateWorkbenchVault(path);
        return;
      }
      void enterWorkbenchSpace(anchor, space.id).catch(reportWorkbenchActionError);
    },
    onOpenBeside: space => { void openWorkbenchBeside(space).catch(reportWorkbenchActionError); },
    onSearch: getWorkbenchSearch,
    onOpenSearchResult: openWorkbenchSearchResult,
    onOpenSearchComparison: openWorkbenchSearchComparison,
    onPreviewSearchResult: previewWorkbenchSearchResult,
    listReadingRoutes: id => readingRouteMemory.list(id),
    onOpenReadingRoute: (space, routeId, anchor) => {
      void enterWorkbenchSpace(anchor, space.id, routeId).catch(reportWorkbenchActionError);
    },
    listGraphPrints: id => graphPrintStore.list(mountedStorageScope, id),
    hasPrintCover: id => Boolean(graphPrintStore.coverId(mountedStorageScope, id)),
    onRestoreAutomaticCover: space => runWorkbenchFileAction(async () => {
      const scope = mountedStorageScope;
      if (await graphPrintStore.setCover(scope, space.id, null) && scope === mountedStorageScope) {
        workbenchHome.setPrintCover(space.id);
      }
    }),
    onOpenGraphPrint: (space, id, trigger) => {
      const scope = mountedStorageScope, request = ++graphPrintOpenRequest;
      void graphPrintStore.read(scope, space.id, id).then(page => {
        if (request !== graphPrintOpenRequest || scope !== mountedStorageScope || !workbenchHome.element.open
          || !trigger.isConnected || workbenchPanePick || openingGraphFromWall) return;
        if (!page) { showToast('图页已无法打开', 'info'); return; }
        graphPrintPreview.openSaved(page, trigger, {
          coverSelected: graphPrintStore.coverId(scope, space.id) === id,
          setCover: async () => {
            if (scope !== mountedStorageScope || !trigger.isConnected) return false;
            const saved = await graphPrintStore.setCover(scope, space.id, id);
            if (saved && scope === mountedStorageScope) workbenchHome.setPrintCover(space.id, workbenchPrintCover(page));
            return saved;
          },
          openGraph: (view, bounds, current) => returnFromGraphPrint(space.id, page, scope, view, bounds, current),
          retake: current => retakeGraphPrint(space.id, page, scope, current),
        });
      }).catch(reportWorkbenchActionError);
    },
    onResumePosition: () => { void resumeWorkbenchPosition().catch(reportWorkbenchActionError); },
    onBack: () => {
      const path = workbenchVaultPath;
      navigateWorkbenchVault(path ? path.split('/').slice(0, -1).join('/') : null);
    },
    onVisibleSpaces: spaces => {
      const load = Promise.all([loadWorkbenchCovers(spaces), loadWorkbenchPrintCovers(spaces)]).then(() => {});
      workbenchCoverLoad ??= load.catch(reportWorkbenchActionError).finally(() => { workbenchCoverLoad = undefined; });
    },
    onNewSpace: () => runWorkbenchFileAction(async () => {
      if (blockForTextDraft('新建空间')) return;
      const name = await safePrompt('空间名称', '未命名空间');
      if (!name?.trim()) return;
      await createWorkbenchSpace(name);
      dismissWorkbench(false);
    }),
    onRenameSpace: space => runWorkbenchFileAction(async () => {
      const destination = adapter;
      const name = await safePrompt('重命名空间', space.title);
      if (name === null || destination !== adapter) return;
      if (await renameSpaceFile(space.id, name)) {
        if (vaultIndex?.isObsidianVault) await refreshVaultIndex();
        showToast('空间已重命名', 'success');
      }
    }),
    onDuplicateSpace: space => runWorkbenchFileAction(async () => {
      const newPath = await copySpaceFile(space.id);
      if (vaultIndex?.isObsidianVault) await refreshVaultIndex();
      showToast(`已创建「${graphTabLabel(newPath)}」`, 'success');
    }),
    onDeleteSpace: space => runWorkbenchFileAction(async () => {
      const destination = adapter;
      const original = await destination.readFile(space.id);
      if (!original.ok || original.value === null) throw new Error('无法读取要删除的空间');
      const printCount = graphPrintStore.list(mountedStorageScope, space.id).length;
      const question = printCount ? `删除空间「${space.title}」及其 ${printCount} 个本地图页？` : `删除空间「${space.title}」？`;
      const confirmed = await confirmAction(question, { confirm: '删除' });
      if (confirmed && destination === adapter && await deleteSpaceFile(space.id, original.value)) {
        if (vaultIndex?.isObsidianVault) await refreshVaultIndex();
        showToast(`已删除「${space.title}」`, 'success');
      }
    }),
    onOpenLibrary: () => {
      if (desktopWorkspaceIssue) {
        void openWorkspaceFolder().catch(reportWorkbenchActionError);
        return;
      }
      if (vaultIndex?.isObsidianVault) {
        navigateWorkbenchVault('');
        return;
      }
      if (mountedStorageScope === null) {
        void openWorkspaceFolder().catch(reportWorkbenchActionError);
        return;
      }
      dismissWorkbench(false);
      sidebar.open();
    },
    onRestore: () => {
      dismissWorkbench();
      restoreBackupButton.click();
    },
    onRecord: initial => {
      if (workbenchIdea || workbenchFileActionPending || workbenchPanePick || openingGraphFromWall
        || mountWritesPaused || blockForTextDraft('记录想法')) return;
      const pane = focusedPaneState();
      const current = paneLoadedTab(pane);
      const file = writableIdeaPath(current) && canvasMediaImportAvailable(pane)
        && !pane.structureView && !pane.localContextProjection ? current : null;
      workbenchIdea = new IdeaCapture(pane, adapter, mountedStorageScope, file);
      showWorkbenchIdea(initial ?? '');
    },
    onShowAtStartupChange: value => workbenchHistory.setShowAtStartup(value),
    onDismiss: () => {
      if (openingGraphFromWall) return;
      if (workbenchIdea?.picking) { resumeWorkbenchIdea(); return; }
      const picking = Boolean(workbenchPanePick);
      if (!picking && startupGraphUnavailable) {
        const file = startupGraphUnavailable;
        void enterWorkbenchSpace(workbenchHome.visibleCover(file), file).catch(reportWorkbenchActionError);
        return;
      }
      dismissWorkbench();
      if (!picking) revealActiveSpace();
    },
  }, windowControls);
  workbenchHome.element.append(ideaDialog.element);
  appShell.appendChild(workbenchHome.element);
  overviewReady = true;
  updateOpenWorkbench = invalidateCovers => {
    if (!workbenchHome.element.open) return;
    if (invalidateCovers) invalidateWorkbenchCovers();
    updateWorkbench();
    if (invalidateCovers) workbenchHome.refreshCovers();
  };
  refreshWorkbenchGraphCover = file => {
    preparedWorkbenchCovers.delete(file);
    loadedWorkbenchCovers.delete(file);
    if (workbenchHome.element.open) workbenchHome.refreshCovers();
  };
  if (mountedSAFVault) {
    let refreshing = false;
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState !== 'visible' || mountWritesPaused || workspaceMutations.switching || refreshing) return;
      refreshing = true;
      try {
        await refreshVaultIndex();
        await refreshFileTree();
      } catch (error) {
        reportWorkbenchActionError(error);
      } finally {
        refreshing = false;
      }
    });
  }
  let showingWorkbench = false;
  showWorkbench = async (fromCanvas = false, targetPane?: PaneState, placeExcerpt?: WorkbenchPanePick['placeExcerpt']) => {
    const entry = fromCanvas && !targetPane ? committedWorkbenchEntry : undefined;
    if (showingWorkbench || workbenchHome.element.open || (openingGraphFromWall && !entry) || blockForTextDraft('返回主界面')) return;
    showingWorkbench = true;
    const pick = targetPane ? workbenchPickFor(targetPane, placeExcerpt) : null;
    try {
      if (entry) {
        entry.cancel.abort();
        await entry.done.catch(() => {});
        if (workbenchHome.element.open || openingGraphFromWall) return;
      }
      if (markdownReferenceVisit && !await returnFromMarkdownReference()) return;
      if (!placeExcerpt && markdownSourceEditor?.isOpen()) {
        if (!await markdownSourceEditor.requestClose()) return;
        if (workbenchHome.element.open || openingGraphFromWall || blockForTextDraft('返回主界面')) return;
      }
      if (pick && !isWorkbenchPickAvailable(pick)) throw new Error('目标窗格已变化，请重新选图。');
      if (draftComparison) {
        closeDraftComparison();
        draw();
      }
      closeNodeRelations();
      closeSearchNeighbors();
      closeEvidenceComparison();
      closeTidyPreview();
      closeGraphPath(true);
      if (!pick) for (const pane of allPaneOwners()) clearPaneMedia(pane);
      closeManualNotePreview();
      imagePreviews.sync();
      overview.hide();
      workbenchPanePick = pick;
      invalidateWorkbenchCovers();
      updateWorkbench();
      workbenchHome.setVisible(true);
      wordSea.repaint();
      const refresh = () => refreshFileTree().catch(reportWorkbenchActionError);
      if (fromCanvas) {
        const pane = focusedPaneState();
        const id = paneLoadedTab(pane);
        const returnTo = searchReturn;
        searchReturn = undefined;
        if (!pick && returnTo?.index === workbenchSearch?.index && returnTo?.targets.some(target => target.pane === pane && target.file === id)
          && workbenchHome.resumeSearch()) return;
        const anchor = id ? workbenchHome.visibleCover(id) : undefined;
        if (id && anchor) {
          workbenchHome.focusCard(id);
          const returning = playWorkbenchReturn(pane, anchor);
          if (returning) {
            void returning.then(refresh);
            return;
          }
        }
      }
      void refresh();
    } catch (error) {
      reportWorkbenchActionError(error);
    } finally {
      showingWorkbench = false;
    }
  };
  const workbenchButton = document.createElement('button');
  workbenchButton.type = 'button';
  workbenchButton.className = 'fg-action fg-shell-control fg-shell-view-switch fg-workbench-trigger';
  workbenchButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5m5-5-5 5 5 5"/></svg><span>主界面</span>';
  workbenchButton.title = '返回主界面 (Esc)';
  workbenchButton.setAttribute('aria-label', '返回主界面');
  workbenchButton.setAttribute('aria-haspopup', 'dialog');
  workbenchButton.onclick = () => { void showWorkbench(true); };
  // Android can deliver the next touch before it resumes synthesizing clicks after a canvas drag.
  let workbenchTouch: { id: number; x: number; y: number } | null = null;
  workbenchButton.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' && event.isPrimary) {
      workbenchTouch = { id: event.pointerId, x: event.clientX, y: event.clientY };
    }
  });
  workbenchButton.addEventListener('pointermove', event => {
    if (workbenchTouch?.id === event.pointerId
      && Math.hypot(event.clientX - workbenchTouch.x, event.clientY - workbenchTouch.y) > 8) workbenchTouch = null;
  });
  workbenchButton.addEventListener('pointercancel', () => { workbenchTouch = null; });
  workbenchButton.addEventListener('lostpointercapture', () => { workbenchTouch = null; });
  workbenchButton.addEventListener('pointerup', event => {
    const touch = workbenchTouch;
    if (event.pointerType !== 'touch' || touch?.id !== event.pointerId) return;
    workbenchTouch = null;
    if (Math.hypot(event.clientX - touch.x, event.clientY - touch.y) <= 8
      && workbenchButton.contains(document.elementFromPoint(event.clientX, event.clientY))) void showWorkbench(true);
  });
  editorNavigation.prepend(workbenchButton);
  if ((workbenchHistory.showAtStartup || startupGraphUnavailable || desktopWorkspaceIssue)
    && !document.querySelector('[aria-modal="true"]')) await showWorkbench();
  if (startupGraphUnavailable) showToast(graphOpenReadError(startupGraphUnavailable), 'warning', 5500);
  if (!workbenchHome.element.open && finishStartupCanvasLayout()) draw();

  // ===== 键盘快捷键 =====
  document.addEventListener('keydown', (e: KeyboardEvent) => {
    if (workbenchHome.element.open || graphPrintPreview.element.open || e.defaultPrevented) return;
    if (manualNotePreview && e.key === 'Escape' && !e.isComposing
      && !hasOpenContextMenu() && !document.querySelector('dialog[open], [aria-modal="true"]')) {
      e.preventDefault();
      closeManualNotePreview(true);
      return;
    }
    if (markdownReferenceVisit && e.key === 'Escape' && !e.isComposing && !hasOpenContextMenu()
      && !document.querySelector('dialog[open], [aria-modal="true"]')) {
      e.preventDefault();
      void returnFromMarkdownReference().catch(reportWorkbenchActionError);
      return;
    }
    if (appShell.classList.contains('is-reading-evidence-comparison')) {
      if (e.key === 'Escape' && !e.isComposing && !hasOpenContextMenu() && !document.querySelector('dialog[open]')) {
        e.preventDefault();
        closeEvidenceComparison('line');
      }
      return;
    }
    if (foldedRelationPreview && e.key === 'Escape' && !e.isComposing && !hasOpenContextMenu() && !document.querySelector('[aria-modal="true"]')) {
      e.preventDefault();
      returnToFoldedRelation();
      return;
    }
    if (graphPathSession && e.key === 'Escape' && !hasOpenContextMenu() && !document.querySelector('[aria-modal="true"]')) {
      e.preventDefault();
      closeGraphPath(true, true);
      return;
    }
    if (tidyPreview) {
      if (e.key === 'Escape') { e.preventDefault(); closeTidyPreview(true); }
      return;
    }
    if (e.key === 'Escape' && !e.isComposing && !searchNeighborPanel.element.hidden
      && !hasOpenContextMenu() && !document.querySelector('[aria-modal="true"]')) {
      e.preventDefault();
      closeSearchNeighbors(true);
      return;
    }
    if ((e.target as HTMLElement)?.closest?.('.ns-route, .ns-draft, .ns-node-relations, .ns-search-neighbors, .ns-edge-evidence, .ns-canvas-overview, .ns-path-panel, .ns-word-sea-markers')) return;
    if (draftComparison && draftComparison.side !== 'overlay') {
      if (e.key === 'Escape' && !document.querySelector('[aria-modal="true"]')) {
        e.preventDefault();
        clearDraftFocus();
      }
      return;
    }
    // 输入控件中不处理快捷键
    const tag = (e.target as HTMLElement)?.tagName;
    const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable;
    if (isInput) return;

    const ctrl = e.ctrlKey || e.metaKey;
    const isExtra = focusedPaneIndex > PANE_LEFT;
    const fp = isExtra ? extraPanes[focusedPaneIndex - 1] : null;
    const fg = () => isExtra && fp ? scopedPaneGraph(fp) : scopedPaneGraph(pane0 as unknown as PaneState);
    const fsim = () => isExtra && fp ? scopedPaneSimulationManager(fp) : scopedPaneSimulationManager(pane0 as unknown as PaneState);

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const focusedPane = fp ?? pane0 as unknown as PaneState;
      const selectedNode = fp?.selNode ?? selNode;
      const selectedEdge = fp?.selEdge ?? selEdge;
      const selectedGroup = fp?.selGroup ?? selGroup;
      if (selectedNode) {
        deleteNodesForPane(focusedPane, [selectedNode]);
      } else if (selectedEdge !== null) {
        deleteEdgesForPane(focusedPane, [selectedEdge]);
      } else if (selectedGroup) {
        deleteGroupForPane(focusedPane, selectedGroup);
      }
    } else if (ctrl && /^z$/i.test(e.key) && !e.shiftKey) {
      e.preventDefault();
      runFocusedHistory('undo');
    } else if (ctrl && /^z$/i.test(e.key) && e.shiftKey) {
      e.preventDefault();
      runFocusedHistory('redo');
    } else if (ctrl && /^s$/i.test(e.key)) {
      e.preventDefault();
      void saveFocusedGraphWithFeedback();
    } else if (e.key === 'f' && !ctrl) {
      e.preventDefault();
      // F 键：有选中 → 切换固定；无选中 → 回正视口
      if (e.repeat) return;
      const focusedPane = fp ?? pane0 as unknown as PaneState;
      const boxIds = paneBoxSelection.get(focusedPane)?.().nodeIds ?? [];
      const ids = boxIds.length ? boxIds : focusedPane.selNode ? [focusedPane.selNode] : [];
      if (ids.length) setPaneNodesFixed(focusedPane, ids);
      else fitFocusedPane();
    } else if (e.key === 'n' && !ctrl) {
      e.preventDefault();
      createNodeInFocusedPane();
    } else if (e.key === 'F2' && !ctrl) {
      const pane = fp ?? pane0 as unknown as PaneState;
      if (pane.selNode && beginNodeTitleEditForPane(pane, pane.selNode)) e.preventDefault();
      else if (pane.selEdge !== null && beginEdgeCaptionEditForPane(pane, pane.selEdge)) e.preventDefault();
    } else if (/^[1-6]$/.test(e.key) && !ctrl && !e.shiftKey && !e.metaKey) {
      // 数字键 1-6：设置选中节点等级（输入框/可编辑元素聚焦时跳过）
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || (activeEl as any).isContentEditable)) return;
      e.preventDefault();
      const lv = parseInt(e.key);
      const levelR = [22, 19, 16, 13, 10, 7][lv - 1] || 9;
      if (isExtra && fp) {
        const targets = fp.selNode && !isPaneStructureProxyNode(fp.structureView, fp.selNode) ? [fp.selNode] : [];
        const runtimeGraph = paneRuntimeGraph(fp);
        const focusedSim = scopedPaneSimulationManager(fp)?.getSim();
        for (const nid of targets) {
          const n = runtimeGraph.nodes.find(n2 => n2.id === nid);
          if (n) { n.headingLevel = lv; n.radius = undefined; n.radiusMode = undefined; }
          const sn = focusedSim?.nodes().find((s: any) => s.id === nid);
          if (sn) { sn.headingLevel = lv; sn.radius = levelR; sn.radiusMode = undefined; }
        }
        if (targets.length > 0) { scheduleSaveForPane(fp); draw(); fillNode(targets[0]); }
        return;
      }
      const targets = sharedState.selectedNodeIds.length >= 2 ? sharedState.selectedNodeIds : selNode ? [selNode] : [];
      for (const nid of targets) {
        const n = graph.nodes.find(n2 => n2.id === nid);
        if (n) { n.headingLevel = lv; n.radius = undefined; n.radiusMode = undefined; }
        const sn = getSim()?.nodes().find((s: any) => s.id === nid);
        if (sn) { sn.headingLevel = lv; sn.radius = levelR; sn.radiusMode = undefined; }
      }
      if (targets.length > 0) {
        scheduleSave(); draw();
        // 同步编辑面板
        if (selNode && targets.includes(selNode)) fillNode(selNode);
      }
    } else if (ctrl && e.key === 'd') {
      e.preventDefault();
      const owner = fp ?? pane0 as unknown as PaneState;
      const selectedId = owner.selNode;
      if (selectedId && !isPaneStructureProxyNode(owner.structureView, selectedId)
        && duplicateNodeForPane(owner, selectedId)) showToast('节点已复制', 'success');
    } else if (e.key === 'Escape') {
      if (document.querySelector('[aria-modal="true"]')) return;
      const box = paneBoxSelection.get(fp ?? pane0 as unknown as PaneState)?.();
      if (readingRoutePanel.stopPicking()) { e.preventDefault(); }
      else if (sharedState.rightDragLink) { sharedState.rightDragLink = null; draw(); }
      else if (box?.nodeIds.length || box?.edges?.size) {
        e.preventDefault();
        sharedState.clearSelection?.();
      }
      else if (focusedLinkActive()) {
        finishLinkMode(fp);
        showToast('已退出连线模式', 'info');
      }
      else if ((fp ?? pane0 as unknown as PaneState).localContext) {
        e.preventDefault();
        closeLocalContextForPane(fp ?? pane0 as unknown as PaneState);
      }
      else if (exitStructureForPane(fp ?? pane0 as unknown as PaneState, true)) {
        e.preventDefault();
      }
      else if (fp && (fp.selNode || fp.selEdge !== null || fp.selGroup)) {
        fp.selNode = null; fp.selEdge = null; fp.selGroup = null;
        clearEd(); draw();
      }
      else if (!isExtra && (selNode || selEdge !== null || selGroup)) { clearEd(); }
      else if (toolbarDropdownDetails.some(details => details.open)) {
        for (const details of toolbarDropdownDetails) details.open = false;
      }
      else {
        e.preventDefault();
        if (!e.repeat) void showWorkbench(true);
      }
    } else if (e.key === 'Tab' && !ctrl && !e.altKey) {
      if (e.target instanceof Element && e.target.closest('button, summary, a[href], [role="button"], [role="menuitem"]')) return;
      const pane = fp ?? pane0 as unknown as PaneState;
      const selected = fp ? fp.selNode : selNode;
      if (!selected || isPaneStructureProxyNode(pane.structureView, selected)
        || hasActiveTextDraft() || !canMutateCanvasPane(pane)) return;
      e.preventDefault();
      if (isExtra && fp) {
        const isShift2 = e.shiftKey;
        const _g = paneRuntimeGraph(fp);
        if (isShift2) {
          const parentEdge = _g.edges.find(ed => (typeof ed.target === "object" ? ed.target.id : ed.target) === selected);
          const parentId = parentEdge ? (typeof parentEdge.source === 'object' ? parentEdge.source.id : parentEdge.source) : null;
          const parent2 = parentId ? _g.nodes.find(n => n.id === parentId) : null;
          const siblingId = createNodeId(_g.nodes);
          const sel2 = _g.nodes.find(n => n.id === selected);
          const siblingLevel = sel2?.headingLevel || 6;
          const simNodesSib = scopedPaneSimulationManager(fp)?.getSim()?.nodes();
          const simParentSib = parent2 ? simNodesSib?.find((n: any) => n.id === parent2.id) : null;
          const simSelSib = simNodesSib?.find((n: any) => n.id === selected);
          const cx = simParentSib ? simParentSib.x : (simSelSib?.x ?? sel2?.x ?? 200);
          const cy = simParentSib ? simParentSib.y : (simSelSib?.y ?? sel2?.y ?? 200);
          const sibling = { id: siblingId, label: '子节点', headingLevel: siblingLevel, tags: [], x: cx + 120, y: cy + 30, _isNew: true };
          assignCreatedOrder(sibling, _g.nodes);
          fp.undoManager.pushSnapshot(_g); _g.nodes.push(sibling);
          if (parentId) _g.edges.push({ source: parentId, target: siblingId, label: '', color: '#BFBFBF', arrow: fp.defArrow });
          scheduleSaveForPane(fp);
          reinitializeRuntimeViews(fp.runtime);
          fp.selNode = siblingId;
          fillNode(siblingId);
          draw();
          beginNodeTitleEditForPane(fp, siblingId, true);
        } else {
          createChildNodeForPane(selected, fp);
        }
        return;
      }
      const isShift = e.shiftKey;
      if (isShift) {
        // Shift+Tab：给选中节点的父级新建子节点（同级节点）
        const parentEdge = graph.edges.find(ed => (typeof ed.target === "object" ? ed.target.id : ed.target) === selected);
        const parentId = parentEdge ? (typeof parentEdge.source === 'object' ? parentEdge.source.id : parentEdge.source) : null;
        const parent = parentId ? graph.nodes.find(n => n.id === parentId) : null;
        const siblingId = createNodeId(graph.nodes);
        const sel = graph.nodes.find(n => n.id === selected);
        const siblingLevel = sel?.headingLevel || 6;
        const simNodes3 = getSim()?.nodes();
        const simPar = parent ? simNodes3?.find((n: any) => n.id === parent.id) : null;
        const simSel = simNodes3?.find((n: any) => n.id === selected);
        const cx = simPar?.x ?? (simSel?.x ?? sel?.x ?? 200);
        const cy = simPar?.y ?? (simSel?.y ?? sel?.y ?? 200);
        const sibling = { id: siblingId, label: '子节点', headingLevel: siblingLevel, tags: [], x: cx + 120, y: cy + 30, _isNew: true };
        assignCreatedOrder(sibling, graph.nodes);
        saveUndo(); graph.nodes.push(sibling);
        if (parentId) {
          graph.edges.push({ source: parentId, target: siblingId, label: '', color: '#BFBFBF', arrow: defArrow, _createdAt: performance.now() });
        }
        scheduleSave(); addNodeToSim(sibling); draw(); fillNode(siblingId);
        beginNodeTitleEditForPane(pane0 as unknown as PaneState, siblingId, true);
      } else {
        // Tab：给选中节点新建子节点
        createChildNodeForPane(selected, null);
      }
      return;
    }

    // ═══ 方向键：沿线跳转节点 ═══
    // ═══ Shift+上下：导航文件树 ═══
    if (e.shiftKey && !e.ctrlKey && !e.altKey) {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const files = _flatTreePaths;
        if (files.length > 1) {
          const idx = files.indexOf(paneLoadedTab(focusedPaneState()));
          const step = e.key === 'ArrowDown' ? 1 : -1;
          const newIdx = idx < 0 ? 0 : ((idx + step + files.length) % files.length);
          if (!blockForTextDraft('切换文件')) void openTab(files[newIdx]);
        }
        return;
      }
    }

    const ARROW_KEYS: Record<string, { dx: number; dy: number }> = {
      ArrowUp: { dx: 0, dy: -1 }, ArrowDown: { dx: 0, dy: 1 },
      ArrowLeft: { dx: -1, dy: 0 }, ArrowRight: { dx: 1, dy: 0 },
    };
    if (ARROW_KEYS[e.key] && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      const g = fg();
      const sim = fsim()?.getSim();
      const simNodes: any[] = sim?.nodes() || [];
      const { dx, dy } = ARROW_KEYS[e.key];

      let currentId = fp?.selNode ?? selNode;
      if (!currentId) {
        // 未选中：取鼠标位置该方向最近的节点
        const mx = sharedState.mouseWorldX ?? 0, my = sharedState.mouseWorldY ?? 0;
        let bestNode: any = null, bestScore = Infinity;
        for (const n of simNodes) {
          const ndx = n.x - mx, ndy = n.y - my;
          const dot = ndx * dx + ndy * dy;
          const dist = Math.sqrt(ndx * ndx + ndy * ndy);
          if (dot > 0) { const score = dist - dot * 3; if (score < bestScore) { bestScore = score; bestNode = n; } }
        }
        // 该方向无 → 临近方向
        if (!bestNode) {
          for (const n of simNodes) {
            const ndx = n.x - mx, ndy = n.y - my;
            const dot = ndx * dx + ndy * dy;
            const dist = Math.sqrt(ndx * ndx + ndy * ndy);
            const score = dist - dot * 2;
            if (score < bestScore) { bestScore = score; bestNode = n; }
          }
        }
        if (bestNode) currentId = bestNode.id;
      }

      if (currentId) {
        const current = simNodes.find((n: any) => n.id === currentId);
        if (!current) return;

        // 收集候选节点
        const neighbors: { id: string; x: number; y: number }[] = [];
        if (!ctrl) {
          // 普通方向键：沿线跳转（只考虑相邻节点）
          const seen = new Set<string>([currentId]);
          for (const ed of g.edges) {
            const s = typeof ed.source === 'object' ? (ed.source as any).id : ed.source;
            const t = typeof ed.target === 'object' ? (ed.target as any).id : ed.target;
            if (s === currentId && !seen.has(t)) {
              seen.add(t); const tn = simNodes.find((n: any) => n.id === t);
              if (tn) neighbors.push({ id: t, x: tn.x, y: tn.y });
            }
            if (t === currentId && !seen.has(s)) {
              seen.add(s); const sn = simNodes.find((n: any) => n.id === s);
              if (sn) neighbors.push({ id: s, x: sn.x, y: sn.y });
            }
          }
        } else {
          // Ctrl+方向键：越过线（不考虑连线，全校节点）
          for (const n of simNodes) {
            if (n.id !== currentId) neighbors.push({ id: n.id, x: n.x, y: n.y });
          }
        }

        if (neighbors.length > 0) {
          const cx = current.x, cy = current.y;
          // 过滤出在目标方向的邻居（dot > ε 避免 0 夹角）
          const dirNeighbors = neighbors.filter(nb => {
            return (nb.x - cx) * dx + (nb.y - cy) * dy > 0.001;
          });
          const candidates = dirNeighbors.length > 0 ? dirNeighbors : neighbors;
          if (ctrl) {
            // Ctrl：距离优先（最近）、方向对齐次之
            candidates.sort((a, b) => {
              const aDist = Math.sqrt((a.x - cx) ** 2 + (a.y - cy) ** 2);
              const bDist = Math.sqrt((b.x - cx) ** 2 + (b.y - cy) ** 2);
              if (Math.abs(aDist - bDist) > 0.5) return aDist - bDist;
              const aDot = (a.x - cx) * dx + (a.y - cy) * dy;
              const bDot = (b.x - cx) * dx + (b.y - cy) * dy;
              return bDot - aDot;
            });
          } else {
            // 普通模式：方向优先（沿线跳转）
            candidates.sort((a, b) => {
              const aDot = (a.x - cx) * dx + (a.y - cy) * dy;
              const bDot = (b.x - cx) * dx + (b.y - cy) * dy;
              if (Math.abs(aDot - bDot) > 0.01) return bDot - aDot;
              const aDist = Math.sqrt((a.x - cx) ** 2 + (a.y - cy) ** 2);
              const bDist = Math.sqrt((b.x - cx) ** 2 + (b.y - cy) ** 2);
              return aDist - bDist;
            });
          }
          const targetId = candidates[0].id;
          if (fp) {
            fp.selNode = targetId; fp.selEdge = null; fp.selGroup = null;
            fillNode(targetId); draw();
          } else {
            selNode = targetId; selEdge = null; selGroup = null;
            fillNode(targetId); draw();
          }
        }
      }
    }
  });

  // 侧边栏折叠动画同步
  let cardBoundsRefreshFrame: number | null = null;
  const refreshCardLayoutBounds = () => {
    if (cardBoundsRefreshFrame != null) cancelAnimationFrame(cardBoundsRefreshFrame);
    cardBoundsRefreshFrame = requestAnimationFrame(() => {
      cardBoundsRefreshFrame = null;
      const shellBottom = syncEditorShellGeometry().bottom;
      const breadcrumb = floatingTop.getBoundingClientRect();
      document.documentElement.style.setProperty(
        '--fg-floating-top-bottom',
        `${Math.ceil(Math.max(shellBottom, breadcrumb.height > 0 ? breadcrumb.bottom : 0) + 8)}px`,
      );
      const panesWithLayouts = [pane0, ...extraPanes];
      for (const pane of panesWithLayouts) {
        const canvas = pane.pixi?.app?.canvas;
        if (canvas) pane.layout.resize(canvas.clientWidth, canvas.clientHeight);
      }
    });
  };
  const cardUiResizeObserver = new ResizeObserver(refreshCardLayoutBounds);
  cardUiResizeObserver.observe(editorShell);
  cardUiResizeObserver.observe(floatingTop);

  window.addEventListener('sidebar-toggle', refreshCardLayoutBounds);
  window.addEventListener('sidebar-toggle', event => {
    if (!(event as CustomEvent<{ collapsed: boolean }>).detail.collapsed) syncGraphSubsetOriginLinks();
  });

  // 响应式窗口大小调整（移动端横竖屏切换）
  let resizeDebounceTimer: ReturnType<typeof setTimeout>;
  window.addEventListener('resize', () => {
    clearTimeout(resizeDebounceTimer);
    resizeDebounceTimer = setTimeout(() => {
      const newWidth = getResponsiveSidebarWidth();
      // 仅在展开状态下更新侧边栏宽度
      if (sidebar.sidebar.style.width !== `${SIDEBAR_COLLAPSED_WIDTH}px`) {
        sidebar.sidebar.style.width = `${newWidth}px`;
      }
      // Resize without discarding the current spatial context.
      if (pixi) resizeGraphCanvas(pixi, pixiContainer);
      if (pixi1) resizeGraphCanvas(pixi1, pane1Container);
      draw();
    }, 200);
  });

  // 分屏调整时更新所有 viewport 尺寸
  window.addEventListener('pane-resize', () => {
    if (dualPane.isCompact !== (compactPaneCount > 0)) syncSplitControls();
    markdownSourceEditor?.refreshPaneContext();
    if (routeBinding) syncRoutePanelBounds(routeBinding.pane);
    if (draftComparison) syncGraphDraftPanelBounds(draftComparison.context.pane);
    setTimeout(() => {
      if (pixi) resizeGraphCanvas(pixi, pixiContainer);
      for (let i = 0; i < extraPixis.length; i++) {
        const px = extraPixis[i];
        if (px) resizeGraphCanvas(px, extraContainers[i]);
      }
      draw();
    }, 16);
  });

  // 首帧强刷：连刷 5 次取保，消除时序导致的部分元素不渲染问题
  let _initDraws = 5;
  const _forceInitDraw = () => {
    if (!readyToDraw || !pixi) return;
    try { draw(); } catch {}
    if (--_initDraws > 0) requestAnimationFrame(_forceInitDraw);
  };
  requestAnimationFrame(_forceInitDraw);


  // 自定义字体加载完成后重新渲染（修复初次打开时线不显示/字体不刷新的问题）
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => {
      if (pixi) {
        // 更新 fontSize/fontFamily 到所有已有 text，触发刷新
        setNodeFontFamily(fontFamily);
        draw();
      }
    });
    document.fonts.addEventListener('loadingdone', () => {
      clearFormulaTitleMeasurements();
      let changed = expandedNodeTitle.invalidateMeasurements();
      for (const pane of allPaneOwners()) {
        changed = refreshSemanticFormulaTypography(pane) || changed;
      }
      if (changed || document.querySelector('.ns-formula-title')) draw();
    });
  }

  // 自动检查 GitHub 更新（延迟 3 秒，不阻塞启动）
  setTimeout(async () => {
    const autoUpdate = localStorage.getItem('fg-auto-update') === 'true';
    if (!autoUpdate) return;
    const info = await checkUpdate();
    if (!info) return;
    showUpdateDialog(info, () => {
      const ea = (window as any).electronAPI;
      if (ea?.openExternal) { ea.openExternal(info.htmlUrl); }
      else { window.open(info.htmlUrl, '_blank'); }
    });
  }, 3000);

  async function flushAllGraphs(): Promise<boolean> {
    let allSaved = true;
    for (const runtime of runtimeRegistry.values()) {
      if (!runtime.dirty && !runtime.externalConflict && !runtime.savePending && !runtime.fileOperationActive) continue;
      const saved = await saveRuntimeNow(runtime, collectRuntimeSettings(runtime));
      if (!saved) allSaved = false;
    }
    syncSpaceNavigation();
    return allSaved && !runtimeRegistry.values().some(runtime =>
      runtime.dirty || runtime.externalConflict || runtime.savePending || runtime.fileOperationActive);
  }

  const electronApi = (window as any).electronAPI;
  electronApi?.onBeforeClose?.(async () => {
    if (markdownSourceEditor?.hasDraft()) {
      showToast('Markdown 原文还有未保存修改，请先保存或关闭编辑器。', 'warning', 6000);
      electronApi.cancelClose();
      return;
    }
    if (hasActiveTextDraft()) {
      showToast('文字草稿尚未应用，请先点“应用并返回”再关闭应用。', 'warning', 6000);
      electronApi.cancelClose();
      return;
    }
    try {
      const saved = await flushAllGraphs();
      if (saved) { electronApi.confirmClose(); return; }
      showToast('仍有内容未能写入，已取消关闭。请检查存储目录后重试。', 'error', 8000);
      electronApi.cancelClose();
    } catch (error) {
      showToast(`关闭前保存失败：${error instanceof Error ? error.message : String(error)}`, 'error', 8000);
      electronApi.cancelClose();
    }
  });
  let desktopWallRequest = 0;
  electronApi?.onDesktopWallRequest?.(async ({ preview, capture }: { preview: boolean; capture?: DesktopWallpaperCapture }) => {
    const request = ++desktopWallRequest;
    if (!workbenchHome.element.open) {
      await showWorkbench(false);
      if (request !== desktopWallRequest) return;
      workbenchHome.restoreReadingFocus();
    }
    if (preview) await workbenchCoverLoad;
    if (request !== desktopWallRequest) return;
    workbenchHome.setDesktopPreview(preview);
    const frame = workbenchHome.desktopFrame();
    if (!capture) return;
    try {
      if (!frame) throw new Error('请先关闭当前编辑浮层，再设为桌面。');
      const png = await createDesktopWallpaperImage(frame, capture);
      if (request !== desktopWallRequest || frame !== workbenchHome.desktopFrame()) return;
      const result = await electronApi.submitDesktopWallpaper(capture.id, png);
      if (result?.error) throw new Error(result.error);
    } catch (error) {
      workbenchHome.setDesktopPreview(false);
      reportWorkbenchActionError(error);
    }
  });

  // Web/Android 页面关闭无法等待异步写盘；同步更新恢复缓存作为最后防线。
  window.addEventListener('beforeunload', event => {
    if (markdownSourceEditor?.hasDraft()) {
      event.preventDefault();
      event.returnValue = '';
      return;
    }
    if (hasActiveTextDraft()) {
      for (const editor of textEditors.values()) editor.preserveDraft();
      event.preventDefault();
      event.returnValue = '';
      return;
    }
    for (const pane of allPaneOwners()) saveSpaceViewportForPane(pane);
    disposePane0CanvasEvents?.();
    disposePane0CanvasEvents = null;
    for (const pane of extraPanes) {
      pane.disposeCanvasEvents?.();
      pane.disposeCanvasEvents = null;
    }
    try {
      for (const runtime of runtimeRegistry.values()) {
        if (!runtime.dirty || !runtime.fileName || !runtime.graph?.nodes) continue;
        const snapshot = serializeGraphSnapshot(runtime.graph, collectRuntimeSettings(runtime));
        const recovery = graphRecovery(runtime.fileName);
        if (recovery.writeSnapshot(snapshot)) recovery.markUnsynced();
      }
    } catch {}
  });

  // ---- Vite HMR：监听数据目录的文件变更（开发模式） ----
  if (import.meta.hot) {
    import.meta.hot.on('graph-external-change', (data: { graph: string }) => {
      handleExternalGraphChange(data.graph, true);
    });
  }
}

main().catch(console.error);
