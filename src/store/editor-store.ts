'use client'

import { create } from 'zustand'
import {
  uid,
  type AnyElement,
  type Background,
  type BrandKit,
  createGroupElement,
  DEFAULT_BRAND,
  type DesignRecord,
  type DesignVersion,
  type ManualGuide,
  type PageData,
} from '@/lib/types'
import type { TemplateDef } from '@/lib/templates'
import type { DesignBrief } from '@/lib/agent/brief'
import { magicRelayoutPages } from '@/lib/magic'
import {
  applyMotionPreset,
  clearPageAnimations,
  animationSchedule,
  magicAnimatePage,
} from '@/lib/animations'
import type { AnimationSpeed, AnimationTrigger, ElementAnimation, MotionPresetId, PageTransition } from '@/lib/types'
import type { CollabOp, DesignEventRow } from '@/lib/collab/protocol'
import type { Collaborator, CollabStatus } from '@/lib/collab/protocol'
import { distributeEvenly } from '@/lib/distribute'
import { syncBoundConnectors } from '@/lib/connectors'
import { pageSize } from '@/lib/editor-utils'
import {
  type BlankMode,
  type PresenterInkStroke,
  loadPausedPresentationStorage,
  savePausedPresentationStorage,
  type PausedPresentationState,
} from '@/naixte/presenter-sync'
import {
  applyBatchStyleToElement,
  applyDeckFooter,
  applyDeckSlideNumbers,
  applyShapePowerClip,
  cloneElementFresh,
  computeTidyUpPatches,
  isPowerClipShape,
  movePageInList,
  refreshDeckSlideNumbers,
  removeDeckFooter,
  removeDeckSlideNumbers,
  replaceColorInGroup,
  replaceColorInPages,
  replaceFontInPages,
  replaceTextInPages,
  translateElementBy,
  updateGroupChildInElements,
  updatePageMeta,
  type BatchStylePatch,
  type DeckFooterOptions,
  type SlideNumberOptions,
} from '@/lib/canva-power-ops'
import type { GroupElement, ShapeImageFill } from '@/lib/types'
import { applyCuratedStyleToPages, type CuratedStylePack } from '@/lib/canva-styles'

export type PanelId =
  | 'templates'
  | 'elements'
  | 'diagrams'
  | 'text'
  | 'brand'
  | 'uploads'
  | 'photos'
  | 'videos'
  | 'audio'
  | 'tools'
  | 'projects'
  | 'apps'
  | 'background'
  | 'edit-page'
  | 'layers'
  | null

interface HistoryEntry {
  pages: PageData[]
  currentPage: number
}

// module-level clipboard (not reactive)
let clipboard: AnyElement[] = []

// ── v0.10 offline merge: stamping choke points ────────────────
// Local mutations that create/modify/delete elements stamp the change with
// the session's hybrid logical clock; full-replace ops (undo, resize,
// restore…) stamp the *broadcast copy* only, so local history snapshots keep
// their O(1) structural sharing (unstamped local state is content-equal to
// the stamped replicas — epoch loses to any stamped write, which is exactly
// the replace-op's intent). See src/lib/collab/{hlc,merge}.ts.
import { getClock } from '@/lib/collab/hlc'
import { mergePages, pagesHaveElementIdDiff, stampPage, stampPages, stampPagesWithDiff } from '@/lib/collab/merge'
import { eventHlc } from '@/lib/collab/protocol'

function nowHlc(): string {
  return getClock().nowHlc()
}

// ── v0.5 collaboration: op emission ─────────────────
// The store is the single source of truth for local mutations. After every
// LOCAL mutation it emits an op through the registered emitter (set by
// use-collab). Remote ops flow back through `applyRemoteOp`, which never
// emits — so there is no feedback loop and no re-entry flag needed.

type OpEmitter = (op: CollabOp) => void
let emitOp: OpEmitter | null = null

/** Register (or clear) the collaboration op emitter. */
export function setOpEmitter(fn: OpEmitter | null) {
  emitOp = fn
}

function emit(op: CollabOp) {
  try {
    emitOp?.(op)
  } catch {
    /* collab emission must never break local editing */
  }
}

export type CanvasAnimPlayback =
  | null
  | {
      mode: 'elements'
      elementIds: string[]
      runId: number
    }
  | {
      mode: 'page'
      withTransition: boolean
      runId: number
    }
  | {
      mode: 'all-pages'
      pageIndex: number
      startPageIndex: number
      runId: number
    }

let nextCanvasAnimRunId = 1

interface EditorState {
  designId: string | null
  designName: string
  width: number
  height: number
  pages: PageData[]
  currentPage: number
  selectedIds: string[]
  /** True when the user clicked the slide paper/background itself (shows Canva Page Edit/Replace bar) */
  pageSelected: boolean
  zoom: number
  panel: PanelId
  past: HistoryEntry[]
  future: HistoryEntry[]
  dirty: boolean
  savedAt: number | null
  saving: boolean
  /** increments on every content mutation — used by autosave */
  version: number

  // canva-2026 chrome
  /** read-only toggle (top bar) — viewing wins over any tool. v0.11.6:
   *  the top bar now labels the COMBINED mode (see interactionMode() in
   *  lib/editor-utils) so this field and `tool` can no longer be read as
   *  disagreeing controls (QA finding F3). */
  editingMode: 'editing' | 'viewing'
  previewOpen: boolean
  /** Direct PowerPoint-style live animation preview directly on the main editor canvas */
  canvasAnimPlayback: CanvasAnimPlayback
  /** v0.18 (Wave 3): presenter view — fullscreen present + speaker notes */
  presentOpen: boolean
  /** Paket Q: paused presentation state preserved when pressing Esc or switching to Full Editor */
  pausedPresentation: PausedPresentationState | null
  /** Live pen/highlighter annotations keyed by `${designId}` -> `${pageId}` -> strokes */
  presenterInkByDesign: Record<string, Record<string, PresenterInkStroke[]>>
  /** Paket Q/R/S: 2-tab Split Workspace with a single shared chrome/menu & 100% equal dual slots */
  splitView: boolean
  splitDesignId: string | null
  splitPageIndex: number
  splitRatio: number
  activePane: 1 | 2
  panePages: { 1: number; 2: number }
  paneZooms: { 1: number; 2: number }
  standbyDoc: StandbyWorkspaceDoc | null
  splitSelectedIds: string[]
  fileManagerOpen: boolean
  fileManagerTargetPane: 1 | 2
  /** v0.18 (Wave 3): grid overlay (editor preference — never document data) */
  showGrid: boolean
  /** v0.18 (Wave 3): grid cell size in page px (8..160) */
  gridSize: number
  /** v0.18 (Wave 3): snap element drags to the grid */
  snapToGrid: boolean
  /** Print layout guides: inner safe margins & outer print bleed trim box (editor-only, never exported) */
  showMargins: boolean
  showBleed: boolean
  /** freehand draw / eraser tool — activating one also leaves viewing mode (F3) */
  tool: 'select' | 'draw' | 'erase'
  drawBrush: 'pen' | 'marker' | 'highlighter'
  drawColor: string
  drawSize: number
  drawOpacity: number
  brand: BrandKit
  /** Format painter (Copy style): active style payload waiting for a target click */
  copiedStyle: { sourceType: AnyElement['type']; patch: Record<string, unknown> } | null

  // v0.3.1: rulers & manual guides
  showRulers: boolean
  manualGuides: ManualGuide[]
  toggleRulers: () => void
  addManualGuide: (axis: 'x' | 'y', position: number) => string
  moveManualGuide: (id: string, position: number) => void
  removeManualGuide: (id: string) => void
  clearManualGuides: () => void

  // v0.3.1: version history (server-backed on Postgres since v0.4; localStorage fallback)
  versions: DesignVersion[]
  saveVersion: (label?: string) => void
  /** v0.24 (D5): snapshot automatically before a destructive op — the
   *  caller names the operation so the label says what it protects. */
  autoVersion: (reason: string) => void
  restoreVersion: (id: string) => void
  deleteVersion: (id: string) => void

  // v0.3.1: image crop dialog target (set from context menu / toolbar)
  cropTargetId: string | null
  openCrop: (id: string) => void
  closeCrop: () => void

  // v0.9: read-only mode — the open design belongs to another account;
  // autosave is disabled and the editor shows a view-only banner
  readOnly: boolean

  // v0.32 (Unified NAIXTE AI): the design's stored brief contract (AI
  // provenance) — hydrates from the design GET, set at DesignAgent
  // Apply. Carried by the chat agent's design context so refinement
  // runs on this design stay gated on the verified requirements.
  aiBrief: DesignBrief | null
  setAIBrief: (brief: DesignBrief | null) => void
  /** v0.32.1: the contract waiting to be persisted. Set at Apply;
   *  the design save carries it to the server (PUT /api/designs/[id]
   *  body.aiProvenance), where it is normalized in 'reject' mode and
   *  verified against the saved pages; cleared once the save answers
   *  (stored or rejected — a rejection is surfaced, never silent). */
  aiPendingProvenance: { prompt: string; outcome: string; brief: DesignBrief } | null
  setAIPendingProvenance: (pending: { prompt: string; outcome: string; brief: DesignBrief } | null) => void

  // lifecycle
  loadDesign: (d: DesignRecord, opts?: { preserveSplit?: boolean }) => void
  rename: (name: string) => void

  // history
  pushHistory: () => void
  undo: () => void
  redo: () => void

  // selection
  setSelection: (ids: string[]) => void
  selectToggle: (id: string) => void
  clearSelection: () => void
  setPageSelected: (selected: boolean) => void

  // universal replace-in-place mode (keeps exact x, y, width, height, rotation, opacity, animation, z-index)
  replacingElementId: string | null
  setReplacingElementId: (id: string | null) => void
  replaceElementInPlace: (targetId: string, replacement: AnyElement) => void

  // Canva-parity power ops (10-feature dual-track UI state + actions)
  gridViewOpen: boolean
  setGridViewOpen: (open: boolean) => void
  findReplaceOpen: boolean
  setFindReplaceOpen: (open: boolean) => void
  quickInsertOpen: boolean
  setQuickInsertOpen: (open: boolean) => void
  editingGroupId: string | null
  setEditingGroupId: (id: string | null) => void
  /** CorelDRAW PowerClip edit mode: when non-null, user is inside this shape panning/zooming or picking an image */
  powerClipShapeId: string | null
  setPowerClipShapeId: (id: string | null) => void
  setShapePowerClip: (shapeId: string, fill: Partial<ShapeImageFill> | null, live?: boolean) => void
  replaceGroupColor: (groupId: string, fromColor: string, toColor: string) => void
  reorderPage: (fromIndex: number, toIndex: number) => void
  setPageTitle: (pageIndex: number, title: string) => void
  setPageLocked: (pageIndex: number, locked: boolean) => void
  setPageHidden: (pageIndex: number, hidden: boolean) => void
  replaceTextMatches: (
    query: string,
    replacement: string,
    opts?: { caseSensitive?: boolean; wholeWord?: boolean; pageIndices?: number[]; targetElementId?: string; targetCellIndex?: number }
  ) => number
  replaceColorEverywhere: (fromColor: string, toColor: string, scope?: 'all' | 'page') => number
  replaceFontEverywhere: (fromFamily: string, toFamily: string, scope?: 'all' | 'page') => number
  batchStyleSelection: (patch: BatchStylePatch, live?: boolean) => void
  tidyUpSelection: (mode?: 'auto' | 'row' | 'column' | 'grid') => void
  duplicateElementsForAltDrag: (ids: string[]) => string[]
  updateGroupChild: (
    groupId: string,
    childId: string,
    patch: Partial<Record<string, unknown>> | null,
    live?: boolean
  ) => void

  // element ops — live (no history) vs committed (history)
  addElement: (el: AnyElement) => void
  updateElementsLive: (ids: string[], patch: Partial<Record<string, unknown>>) => void
  updateElements: (ids: string[], patch: Partial<Record<string, unknown>>) => void
  deleteSelection: () => void
  duplicateSelection: () => void
  copySelection: () => void
  cutSelection: () => void
  pasteClipboard: () => void
  pasteElements: (elements: AnyElement[]) => void
  hasInternalClipboard: () => boolean
  moveLayer: (id: string, dir: 'up' | 'down' | 'front' | 'back') => void
  moveLayers: (ids: string[], dir: 'up' | 'down' | 'front' | 'back') => void
  reorderLayer: (dragId: string, targetIndex: number) => void
  setLock: (ids: string[], locked: boolean) => void
  setVisible: (ids: string[], visible: boolean) => void
  groupSelection: () => void
  ungroupSelection: () => void
  alignElements: (ids: string[], mode: 'left' | 'cx' | 'right' | 'top' | 'cy' | 'bottom', scope?: 'auto' | 'selection' | 'page') => void
  distributeElements: (ids: string[], axis: 'x' | 'y') => void
  matchSizeSelection: (mode: 'width' | 'height' | 'both') => void
  copySelectionToAllPages: () => number
  selectSimilarElements: (criterion: 'color' | 'font' | 'type') => number
  flipSelection: (axis: 'h' | 'v') => void

  // page ops
  addPage: () => void
  deletePage: (index: number) => void
  deletePages: (indices: number[]) => number
  duplicatePage: (index: number) => void
  duplicatePages: (indices: number[]) => number
  setPagesHidden: (indices: number[], hidden: boolean) => number
  setPagesLocked: (indices: number[], locked: boolean) => number
  applySlideNumbers: (opts?: SlideNumberOptions) => number
  removeSlideNumbers: () => number
  applyDeckFooter: (opts: DeckFooterOptions) => number
  removeDeckFooter: () => number
  applyLayoutAutoFix: (
    pageIndex: number,
    removedIds: string[],
    patches: Array<{ id: string; patch: Partial<Record<string, unknown>> }>
  ) => number
  /** v0.19 (Wave 4): append fully-prepared pages (agentic plan apply).
   *  Coarse pages:replace sync — same event undo rides. */
  appendPages: (newPages: PageData[]) => void
  setCurrentPage: (index: number) => void
  setPageBackground: (bg: Background) => void
  applyTemplate: (t: TemplateDef) => void

  // zoom
  setZoom: (z: number) => void
  setZoomForPane: (pane: 1 | 2, z: number) => void
  zoomIn: () => void
  zoomOut: () => void
  resetZoom: () => void
  fitToScreen: () => void
  setPageForPane: (pane: 1 | 2, index: number) => void
  /** workspace viewport size (set by CanvasStage for fit-to-screen) */
  viewport: { width: number; height: number }
  setViewport: (v: { width: number; height: number }) => void

  // canva-2026 chrome
  setEditingMode: (m: 'editing' | 'viewing') => void
  setPreviewOpen: (open: boolean) => void
  playElementAnimation: (elementIds: string[]) => void
  playPageAnimation: (opts?: { withTransition?: boolean }) => void
  playAllPagesAnimation: (startIndex?: number) => void
  advanceAllPagesAnimation: (nextIndex: number) => void
  stopCanvasAnimation: () => void
  setPresentOpen: (open: boolean) => void
  pausePresentationToEdit: (snapshot: Omit<PausedPresentationState, 'designId'> & { editPageIndex?: number }) => void
  resumePresentation: () => void
  endPresentationSession: () => void
  setPausedLiveSync: (liveSync: boolean) => void
  setPausedIndex: (index: number, step?: number) => void
  setPausedBlankMode: (blankMode: BlankMode) => void
  setPresenterPageInk: (designId: string, pageId: string, strokes: PresenterInkStroke[]) => void
  toggleSplitView: () => void
  setSplitTarget: (designId: string | null, pageIndex: number) => void
  setSplitRatio: (ratio: number) => void
  syncSplitZoom: boolean
  toggleSyncSplitZoom: () => void
  swapSplitPanes: () => void
  transferSelectionToOtherPane: () => number
  setActivePane: (pane: 1 | 2) => void
  switchActivePane: (pane: 1 | 2, preselectElementId?: string) => void
  setStandbyDoc: (doc: DesignRecord | null, pageIndex?: number) => void
  setSplitSelectedIds: (ids: string[]) => void
  setFileManagerOpen: (open: boolean, targetPane?: 1 | 2) => void
  openSameDesignSplit: (pageIndex?: number) => void
  updateElementsLiveAt: (pageIndex: number, ids: string[], patch: Partial<Record<string, unknown>>) => void
  updateElementsAt: (pageIndex: number, ids: string[], patch: Partial<Record<string, unknown>>) => void
  addElementAt: (el: AnyElement, pageIndex: number) => void
  deleteElementsAt: (pageIndex: number, ids: string[]) => void
  duplicateElementsAt: (pageIndex: number, ids: string[]) => string[]
  setPageBackgroundAt: (pageIndex: number, bg: Background) => void
  moveLayerAt: (pageIndex: number, id: string, dir: 'up' | 'down' | 'front' | 'back') => void
  transferElementsBetweenPages: (fromPageIdx: number, toPageIdx: number, ids: string[]) => number
  setShowGrid: (on: boolean) => void
  setGridSize: (n: number) => void
  setSnapToGrid: (on: boolean) => void
  toggleMargins: () => void
  toggleBleed: () => void
  /** v0.18 (Wave 3): resize ONE page (per-page size override) */
  resizePage: (pageId: string, width: number, height: number) => void
  /** v0.18 (Wave 3): speaker notes for one page */
  setPageNotes: (pageId: string, notes: string) => void
  setTool: (t: 'select' | 'draw' | 'erase') => void
  setDrawBrush: (b: 'pen' | 'marker' | 'highlighter') => void
  setDrawColor: (c: string) => void
  setDrawSize: (n: number) => void
  setDrawOpacity: (o: number) => void
  setBrand: (b: BrandKit) => void
  applyBrandStyle: (brand: BrandKit, scope?: 'page' | 'deck') => { recoloured: number; refonted: number; pagesTouched: number }
  shuffleBrandPalette: (colors: string[]) => number
  applyCuratedStyle: (style: CuratedStylePack, opts?: { scope?: 'page' | 'deck'; mode?: 'all' | 'colors' | 'fonts'; shuffleStep?: number }) => number
  copyStyleFromSelection: () => void
  applyCopiedStyleTo: (targetId: string) => boolean
  clearCopiedStyle: () => void
  resizeDesign: (width: number, height: number) => void

  // v0.4: magic translate — batch-update text elements across ALL pages
  translateTexts: (updates: { id: string; text: string }[]) => void

  // v0.5: magic layers — bulk element insertion + page replacement
  addElementsBulk: (els: AnyElement[]) => void
  replaceCurrentPage: (page: PageData, opts?: { skipHistory?: boolean; autoVersionReason?: string | false }) => void
  appendPage: (page: PageData) => void

  // v0.5: collaboration runtime state (not persisted — per-tab)
  collaborators: Collaborator[]
  collabStatus: CollabStatus
  setCollaborators: (list: Collaborator[]) => void
  setCollabStatus: (s: CollabStatus) => void
  /** apply a remote op (never emits, never pushes history) */
  applyRemoteOp: (event: DesignEventRow) => void

  // v0.10: offline merge bookkeeping
  /** server `updatedAt` our pages are based on (sent with every autosave so
   *  the server can merge instead of clobber when we were offline) */
  baseUpdatedAt: string | null
  setBaseUpdatedAt: (t: string | null) => void
  /** true when the editor opened with locally persisted offline work */
  offlineRestored: boolean
  /** collab ops queued but not yet accepted by the server (offline badge) */
  pendingOps: number

  // v0.5: comments mode
  commentsOpen: boolean
  toggleComments: () => void
  setCommentsOpen: (open: boolean) => void

  // v0.5: animations
  /** `live` = part of a drag: the caller already pushed history */
  setElementAnimation: (ids: string[], animation: ElementAnimation | null, live?: boolean) => void
  /** Patch selected elements' existing animations without clobbering each sibling's delay/trigger/order */
  patchElementAnimation: (ids: string[], patch: Partial<ElementAnimation>, live?: boolean) => void
  setPageTransition: (transition: PageTransition | null, opts?: { live?: boolean; allPages?: boolean }) => void
  /** play order of the current page's animations, first to last */
  setAnimationOrder: (orderedIds: string[]) => void
  magicAnimateCurrentPage: (speed?: 'slow' | 'medium' | 'fast') => void
  applyMotionPreset: (preset: MotionPresetId, opts?: { speed?: AnimationSpeed; allPages?: boolean; withLoops?: boolean }) => void
  autoStaggerCurrentPage: (stepSec: number, trigger?: AnimationTrigger) => void
  clearPageAnimations: (allPages?: boolean) => void
  animateOpen: boolean
  toggleAnimate: () => void
  setAnimateOpen: (open: boolean) => void

  // panels & save
  setPanel: (p: PanelId) => void
  markSaving: () => void
  /** `edited`: the document changed while the save was in flight */
  markSaved: (edited: boolean) => void
}

const clone = <T,>(v: T): T => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)))

// ── v0.7 rendering performance: structural sharing ────────────
// Every mutation below builds NEW page/element objects and never mutates
// existing ones. Untouched pages and elements keep referential identity,
// so memoized canvas nodes skip re-rendering and undo/redo history can
// share structure (snapshots are plain references — no deep clones).

/** fresh page object with individually-cloned elements */
const clonePage = (p: PageData): PageData => ({ ...p, elements: p.elements.map((e) => clone(e)) })

/** new pages array where only `index` gets a fresh page object (safe for
 *  call sites that still mutate that page's element list in place) */
const editPage = (pages: PageData[], index: number): PageData[] =>
  pages.map((p, i) => (i === index ? clonePage(p) : p))

/** new array of pages where every page is a fresh copy */
const cloneAllPages = (pages: PageData[]): PageData[] => pages.map(clonePage)

const ZOOM_MIN = 0.05
const ZOOM_MAX = 8
const HISTORY_LIMIT = 60

export interface StandbyWorkspaceDoc {
  designId: string | null
  designName: string
  width: number
  height: number
  pages: PageData[]
  currentPage: number
  selectedIds: string[]
  past: HistoryEntry[]
  future: HistoryEntry[]
  dirty: boolean
  saving: boolean
  savedAt: number | null
  version: number
  baseUpdatedAt: string | null
  readOnly: boolean
  zoom: number
  brand: BrandKit
  aiBrief: DesignBrief | null
  aiPendingProvenance: { prompt: string; outcome: string; brief: DesignBrief } | null
  versions: DesignVersion[]
}

export const useEditorStore = create<EditorState>((set, get) => ({
  designId: null,
  designName: 'Untitled design',
  width: 1080,
  height: 1080,
  pages: [{ id: uid('page'), background: { type: 'solid', color: '#FFFFFF' }, elements: [] }],
  currentPage: 0,
  selectedIds: [],
  pageSelected: false,
  zoom: 1,
  panel: null,
  past: [],
  future: [],
  dirty: false,
  savedAt: null,
  saving: false,
  version: 0,

  editingMode: 'editing',
  previewOpen: false,
  canvasAnimPlayback: null,
  presentOpen: false,
  pausedPresentation: null,
  presenterInkByDesign: {},
  splitView: false,
  splitDesignId: null,
  splitPageIndex: 0,
  splitRatio: 0.5,
  syncSplitZoom: false,
  activePane: 1,
  panePages: { 1: 0, 2: 0 },
  paneZooms: { 1: 1, 2: 1 },
  standbyDoc: null,
  splitSelectedIds: [],
  fileManagerOpen: false,
  fileManagerTargetPane: 2,
  showGrid: false,
  gridSize: 40,
  snapToGrid: false,
  showMargins: false,
  showBleed: false,
  tool: 'select',
  drawBrush: 'pen',
  drawColor: '#FFFFFF',
  drawSize: 6,
  drawOpacity: 1,
  brand: DEFAULT_BRAND,
  copiedStyle: null,

  // v0.32 (Unified NAIXTE AI): the design's stored brief contract
  // (AI provenance). Hydrated from the design GET when the editor
  // opens; set when a DesignAgent run is applied. The chat agent's
  // requests carry it so refinement runs stay gated on it.
  aiBrief: null,
  aiPendingProvenance: null,

  // v0.5: collaboration runtime
  collaborators: [],
  collabStatus: 'offline',
  commentsOpen: false,
  animateOpen: false,
  baseUpdatedAt: null,
  offlineRestored: false,
  pendingOps: 0,

  showRulers: false,
  manualGuides: [],
  versions: [],
  cropTargetId: null,
  replacingElementId: null,
  gridViewOpen: false,
  findReplaceOpen: false,
  quickInsertOpen: false,
  editingGroupId: null,
  powerClipShapeId: null,
  readOnly: false,

  loadDesign: (d, opts) => {
    const prev = get()
    const keepSplit = Boolean(opts?.preserveSplit && prev.splitView)
    const cleanSameDocSplit =
      keepSplit && (!prev.standbyDoc || prev.standbyDoc.designId === d.id)
    set({
      designId: d.id,
      designName: d.name,
      width: d.width,
      height: d.height,
      pages: d.pages.length ? d.pages : [{ id: uid('page'), background: { type: 'solid', color: '#FFFFFF' }, elements: [] }],
      currentPage: 0,
      selectedIds: [],
      pageSelected: false,
      zoom: 1,
      past: [],
      future: [],
      dirty: false,
      savedAt: Date.now(),
      saving: false,
      previewOpen: false,
      canvasAnimPlayback: null,
      presentOpen: false,
      // When opening a second file in Split View while presenting another deck,
      // keep the live presentation session intact if it belongs to the standby or previous deck!
      pausedPresentation:
        keepSplit &&
        prev.pausedPresentation &&
        (prev.pausedPresentation.designId === d.id ||
          prev.pausedPresentation.designId === prev.standbyDoc?.designId)
          ? prev.pausedPresentation
          : loadPausedPresentationStorage(d.id),
      tool: 'select',
      cropTargetId: null,
      replacingElementId: null,
      readOnly: d.readOnly === true,
      editingMode: d.readOnly === true ? 'viewing' : 'editing',
      baseUpdatedAt: d.updatedAt ?? null,
      offlineRestored: false,
      splitView: keepSplit,
      activePane: keepSplit ? prev.activePane : 1,
      splitDesignId: cleanSameDocSplit ? null : keepSplit ? prev.standbyDoc?.designId ?? null : null,
      standbyDoc: cleanSameDocSplit ? null : keepSplit ? prev.standbyDoc : null,
      splitPageIndex: cleanSameDocSplit ? 0 : keepSplit ? prev.splitPageIndex : 0,
      panePages: keepSplit
        ? { ...prev.panePages, [prev.activePane]: 0 }
        : { 1: 0, 2: 0 },
      paneZooms: keepSplit ? prev.paneZooms : { 1: 1, 2: 1 },
      splitSelectedIds: [],
      // v0.32: the stored brief contract rides the load — null for
      // designs without AI provenance (behaviour unchanged).
      // v0.32.1: hydrate from the PAYLOAD's brief (the GET returns
      // {prompt?, brief, verified…} — the old code stored the whole
      // payload as the brief, silently breaking reload continuation)
      aiBrief: d.aiProvenance?.brief ?? null,
      aiPendingProvenance: null,
    })
    // v0.10: seed the collab replay cursor from the server's current seq —
    // our freshly loaded document already contains every persisted edit,
    // so replaying older log events is pure staleness (the _m gates would
    // skip them anyway; the cursor avoids the wasted bandwidth).
    try {
      const seq = (d as { seq?: unknown }).seq
      if (typeof seq === 'number' && seq >= 0) {
        localStorage.setItem(`naixte-seq-${d.id}`, String(Math.floor(seq)))
      }
    } catch {
      /* storage unavailable — since=0 replay is gate-protected */
    }
    // v0.10: offline restore — if this browser holds unsynced work for this
    // design (persisted while offline), it wins over the server copy and its
    // op queue replays on reconnect. Fire-and-forget: the editor renders the
    // server copy immediately and swaps when the local state is newer.
    if (!d.readOnly && typeof indexedDB !== 'undefined') {
      void (async () => {
        try {
          const { getDoc, getQueue, decideRestore, purge } = await import('@/lib/collab/offline-store')
          const [doc, queue] = await Promise.all([getDoc(d.id), getQueue(d.id)])
          const decision = decideRestore(doc, d.updatedAt, queue.length)
          if (!decision.restore) {
            if (doc || queue.length) void purge(d.id).catch(() => {})
            return
          }
          if (doc && Array.isArray(doc.pages) && doc.pages.length) {
            const s = get()
            // Never clobber active edits or undo history the user already made after loadDesign()
            if (s.designId !== d.id || s.past.length > 0 || s.dirty || s.version > 0) return
            set({
              designName: doc.name || s.designName,
              width: doc.width || s.width,
              height: doc.height || s.height,
              pages: doc.pages,
              past: [],
              future: [],
              selectedIds: [],
              pageSelected: false,
              dirty: true,
              baseUpdatedAt: doc.baseUpdatedAt ?? s.baseUpdatedAt,
              offlineRestored: true,
            })
            try {
              localStorage.setItem(`naixte-seq-${d.id}`, String(doc.seq || 0))
            } catch {
              /* keep the seeded cursor */
            }
          }
        } catch {
          /* IndexedDB blocked/unavailable — keep authoritative server copy */
        }
      })()
    }
    // v0.4: load server-side versions (Postgres); local list is the offline fallback
    const local = loadVersions(d.id)
    set({ versions: local })
    fetch(`/api/designs/${d.id}/versions`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list: unknown) => {
        if (get().designId !== d.id) return
        if (Array.isArray(list) && list.length) {
          set({
            versions: list.map((v: Record<string, unknown>) => ({
              id: String(v.id),
              label: String(v.label ?? 'Version'),
              at: Date.parse(String(v.createdAt ?? '')) || Date.now(),
              name: String(v.name ?? d.name),
              width: Number(v.width) || d.width,
              height: Number(v.height) || d.height,
              pages: (v.pages ?? []) as PageData[],
            })),
          })
        }
      })
      .catch(() => { /* offline — keep local list */ })
  },

  rename: (name) => {
    set({ designName: name, dirty: true })
    emit({ kind: 'design:rename', name: name.slice(0, 80) })
  },

  // v0.32: set/clear the design's stored brief contract. DesignAgent
  // Apply sets it right after appending the pages (and persists it
  // via /ai-provenance); loadDesign hydrates it from the design GET
  // on open.
  setAIBrief: (brief) => set({ aiBrief: brief }),

  // v0.32.1: queue the contract for the next design save (Apply) /
  // clear it once the save answered (stored or rejected)
  setAIPendingProvenance: (pending) => set({ aiPendingProvenance: pending }),

  pushHistory: () => {
    // v0.7: snapshots share structure — pages are never mutated in place,
    // so storing the reference is safe and keeps history O(1) per push.
    const { pages, currentPage, past } = get()
    set({
      past: [...past.slice(-HISTORY_LIMIT + 1), { pages, currentPage }],
      future: [],
      dirty: true,
      version: get().version + 1,
    })
  },

  undo: () => {
    const { past, future, pages, currentPage, version, readOnly } = get()
    if (readOnly || !past.length) return
    const prev = past[past.length - 1]
    const h = nowHlc()
    // Record tombstones whenever element IDs were added/removed so divergent
    // server mergePages() never resurrects undone layers as zombies; keep O(1)
    // structural sharing for pure property edits with identical element IDs.
    const reconciled = stampPagesWithDiff(pages, prev.pages, h)
    const localPages = pagesHaveElementIdDiff(pages, prev.pages) ? reconciled : prev.pages
    const maxIdx = Math.max(0, localPages.length - 1)
    set((s) => {
      const isSameFileSplit = s.splitView && (!s.standbyDoc || s.standbyDoc.designId === s.designId)
      const otherPane: 1 | 2 = s.activePane === 1 ? 2 : 1
      // In Same-File Split, keep active pane on its current slide if still valid instead of
      // collapsing both tabs onto the same slide! Always clamp the other pane index too.
      const nextCur = isSameFileSplit
        ? Math.min(s.currentPage, maxIdx)
        : Math.min(prev.currentPage, maxIdx)
      const clampedOther = Math.min(s.panePages[otherPane] ?? 0, maxIdx)
      return {
        pages: localPages,
        currentPage: nextCur,
        panePages: isSameFileSplit
          ? { ...s.panePages, [s.activePane]: nextCur, [otherPane]: clampedOther }
          : { ...s.panePages, [s.activePane]: nextCur },
        ...(isSameFileSplit ? { splitPageIndex: clampedOther } : {}),
        past: past.slice(0, -1),
        future: [...future, { pages, currentPage }],
        selectedIds: [],
        pageSelected: false,
        dirty: true,
        version: version + 1,
      }
    })
    emit({ kind: 'pages:replace', pages: reconciled, width: get().width, height: get().height })
  },

  redo: () => {
    const { past, future, pages, currentPage, version, readOnly } = get()
    if (readOnly || !future.length) return
    const next = future[future.length - 1]
    const h = nowHlc()
    const reconciled = stampPagesWithDiff(pages, next.pages, h)
    const localPages = pagesHaveElementIdDiff(pages, next.pages) ? reconciled : next.pages
    const maxIdx = Math.max(0, localPages.length - 1)
    set((s) => {
      const isSameFileSplit = s.splitView && (!s.standbyDoc || s.standbyDoc.designId === s.designId)
      const otherPane: 1 | 2 = s.activePane === 1 ? 2 : 1
      const nextCur = isSameFileSplit
        ? Math.min(s.currentPage, maxIdx)
        : Math.min(next.currentPage, maxIdx)
      const clampedOther = Math.min(s.panePages[otherPane] ?? 0, maxIdx)
      return {
        pages: localPages,
        currentPage: nextCur,
        panePages: isSameFileSplit
          ? { ...s.panePages, [s.activePane]: nextCur, [otherPane]: clampedOther }
          : { ...s.panePages, [s.activePane]: nextCur },
        ...(isSameFileSplit ? { splitPageIndex: clampedOther } : {}),
        future: future.slice(0, -1),
        past: [...past, { pages, currentPage }],
        selectedIds: [],
        pageSelected: false,
        dirty: true,
        version: version + 1,
      }
    })
    emit({ kind: 'pages:replace', pages: reconciled, width: get().width, height: get().height })
  },

  setSelection: (ids) => set({ selectedIds: ids, ...(ids.length ? { pageSelected: false } : {}) }),
  selectToggle: (id) => {
    const { selectedIds } = get()
    set({
      selectedIds: selectedIds.includes(id) ? selectedIds.filter((i) => i !== id) : [...selectedIds, id],
      pageSelected: false,
    })
  },
  clearSelection: () => set({ selectedIds: [], pageSelected: false }),
  setPageSelected: (pageSelected) => set((s) => ({ pageSelected, selectedIds: pageSelected ? [] : s.selectedIds, replacingElementId: pageSelected ? null : s.replacingElementId })),

  setReplacingElementId: (id) => set({ replacingElementId: id }),

  setGridViewOpen: (open) => set({ gridViewOpen: open }),
  setFindReplaceOpen: (open) => set({ findReplaceOpen: open }),
  setQuickInsertOpen: (open) => set({ quickInsertOpen: open }),
  setEditingGroupId: (id) => set({ editingGroupId: id }),
  setPowerClipShapeId: (id) => set({ powerClipShapeId: id }),

  setShapePowerClip: (shapeId, fill, live = false) => {
    const { pages, currentPage, version } = get()
    const page = pages[currentPage]
    if (!page) return
    const target = page.elements.find((e) => e.id === shapeId)
    if (!target || !isPowerClipShape(target)) return
    if (!live) get().pushHistory()
    const h = nowHlc()
    const updated = { ...applyShapePowerClip(target, fill), _m: h }
    const next = pages.map((p, i) =>
      i !== currentPage ? p : { ...p, elements: p.elements.map((e) => (e.id === shapeId ? updated : e)) }
    )
    set({
      pages: next,
      selectedIds: [shapeId],
      dirty: true,
      version: version + 1,
      ...(fill === null ? { powerClipShapeId: null } : {}),
    })
    emit({ kind: 'pages:replace', pages: stampPages(next, h), width: get().width, height: get().height })
  },

  replaceGroupColor: (groupId, fromColor, toColor) => {
    const { pages, currentPage, version } = get()
    const page = pages[currentPage]
    if (!page) return
    const target = page.elements.find((e) => e.id === groupId && e.type === 'group') as GroupElement | undefined
    if (!target) return
    get().pushHistory()
    const h = nowHlc()
    const updated = { ...replaceColorInGroup(target, fromColor, toColor), _m: h }
    const next = pages.map((p, i) =>
      i !== currentPage ? p : { ...p, elements: p.elements.map((e) => (e.id === groupId ? updated : e)) }
    )
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(next, h), width: get().width, height: get().height })
  },

  reorderPage: (fromIndex, toIndex) => {
    const { pages, currentPage, version, readOnly } = get()
    if (readOnly) return
    const next = refreshDeckSlideNumbers(movePageInList(pages, fromIndex, toIndex))
    if (next === pages) return
    get().pushHistory()
    let nextCur = currentPage
    if (currentPage === fromIndex) nextCur = Math.max(0, Math.min(next.length - 1, toIndex))
    else if (fromIndex < currentPage && toIndex >= currentPage) nextCur = currentPage - 1
    else if (fromIndex > currentPage && toIndex <= currentPage) nextCur = currentPage + 1
    const shiftIdx = (idx: number) => {
      if (idx === fromIndex) return Math.max(0, Math.min(next.length - 1, toIndex))
      if (fromIndex < idx && toIndex >= idx) return idx - 1
      if (fromIndex > idx && toIndex <= idx) return idx + 1
      return idx
    }
    const { activePane, panePages, standbyDoc, splitView, pausedPresentation, designId } = get()
    const otherPane: 1 | 2 = activePane === 1 ? 2 : 1
    const isSameDeck = splitView && (!standbyDoc || standbyDoc.designId === designId)
    const nextPanePages = {
      ...panePages,
      [activePane]: nextCur,
      ...(isSameDeck ? { [otherPane]: shiftIdx(panePages[otherPane]) } : {}),
    }
    const nextPaused =
      pausedPresentation && pausedPresentation.designId === designId
        ? { ...pausedPresentation, index: shiftIdx(pausedPresentation.index) }
        : pausedPresentation
    if (nextPaused && designId) savePausedPresentationStorage(nextPaused, designId)
    const h = nowHlc()
    set({
      pages: next,
      currentPage: nextCur,
      panePages: nextPanePages,
      ...(isSameDeck ? { splitPageIndex: nextPanePages[otherPane] } : {}),
      ...(pausedPresentation ? { pausedPresentation: nextPaused } : {}),
      dirty: true,
      version: version + 1,
    })
    emit({ kind: 'pages:replace', pages: stampPages(next, h), width: get().width, height: get().height })
  },

  setPageTitle: (pageIndex, title) => {
    const { pages, version, readOnly } = get()
    if (readOnly) return
    const next = updatePageMeta(pages, pageIndex, { title })
    const h = nowHlc()
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(next, h), width: get().width, height: get().height })
  },

  setPageLocked: (pageIndex, locked) => {
    const { pages, version, currentPage, readOnly } = get()
    if (readOnly) return
    const next = updatePageMeta(pages, pageIndex, { locked })
    const h = nowHlc()
    set({
      pages: next,
      ...(pageIndex === currentPage && locked ? { selectedIds: [], editingGroupId: null } : {}),
      dirty: true,
      version: version + 1,
    })
    emit({ kind: 'pages:replace', pages: stampPages(next, h), width: get().width, height: get().height })
  },

  setPageHidden: (pageIndex, hidden) => {
    const { pages, version, readOnly } = get()
    if (readOnly || pageIndex < 0 || pageIndex >= pages.length) return
    if (Boolean(pages[pageIndex]?.hidden) === hidden) return
    get().pushHistory()
    const next = updatePageMeta(get().pages, pageIndex, { hidden })
    const h = nowHlc()
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(next, h), width: get().width, height: get().height })
  },

  replaceTextMatches: (query, replacement, opts) => {
    const { pages, version, readOnly } = get()
    if (readOnly) return 0
    const res = replaceTextInPages(pages, query, replacement, opts)
    if (res.replacements === 0) return 0
    get().pushHistory()
    const h = nowHlc()
    set({ pages: res.pages, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(res.pages, h), width: get().width, height: get().height })
    return res.replacements
  },

  replaceColorEverywhere: (fromColor, toColor, scope = 'all') => {
    const { pages, currentPage, version, readOnly } = get()
    if (readOnly) return 0
    const res = replaceColorInPages(pages, fromColor, toColor, {
      ...(scope === 'page' ? { pageIndices: [currentPage] } : {}),
    })
    if (res.changes === 0) return 0
    get().pushHistory()
    const h = nowHlc()
    set({ pages: res.pages, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(res.pages, h), width: get().width, height: get().height })
    return res.changes
  },

  replaceFontEverywhere: (fromFamily, toFamily, scope = 'all') => {
    const { pages, currentPage, version, readOnly } = get()
    if (readOnly) return 0
    const res = replaceFontInPages(pages, fromFamily, toFamily, {
      ...(scope === 'page' ? { pageIndices: [currentPage] } : {}),
    })
    if (res.changes === 0) return 0
    get().pushHistory()
    const h = nowHlc()
    set({ pages: res.pages, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(res.pages, h), width: get().width, height: get().height })
    return res.changes
  },

  batchStyleSelection: (patch, live = false) => {
    const { selectedIds, pages, currentPage, version } = get()
    if (!selectedIds.length) return
    if (!live) get().pushHistory()
    const idSet = new Set(selectedIds)
    const h = nowHlc()
    const next = pages.map((p, i) => {
      if (i !== currentPage) return p
      return {
        ...p,
        elements: p.elements.map((el) =>
          idSet.has(el.id) ? ({ ...applyBatchStyleToElement(el, patch), _m: h } as AnyElement) : el
        ),
      }
    })
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(next, h), width: get().width, height: get().height })
  },

  tidyUpSelection: (mode = 'auto') => {
    const { selectedIds, pages, currentPage, version } = get()
    const page = pages[currentPage]
    if (!page) return
    const targets = selectedIds.length >= 2 ? page.elements.filter((e) => selectedIds.includes(e.id)) : []
    if (targets.length < 2) return
    const patches = computeTidyUpPatches(targets, { mode })
    if (!patches.length) return
    get().pushHistory()
    const patchMap = new Map(patches.map((p) => [p.id, p]))
    const h = nowHlc()
    const idSet = new Set(patches.map((p) => p.id))
    const next = pages.map((p, i) => {
      if (i !== currentPage) return p
      const moved = p.elements.map((el) => {
        const pt = patchMap.get(el.id)
        return pt ? ({ ...el, x: pt.x, y: pt.y, _m: h } as AnyElement) : el
      })
      return { ...p, elements: syncBoundConnectors(moved, idSet) }
    })
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(next, h), width: get().width, height: get().height })
  },

  duplicateElementsForAltDrag: (ids) => {
    const { pages, currentPage, version } = get()
    const page = pages[currentPage]
    if (!page || !ids.length) return []
    const originals = page.elements.filter((e) => ids.includes(e.id) && !e.locked)
    if (!originals.length) return []
    get().pushHistory()
    const h = nowHlc()
    const copies = originals.map((el) => ({ ...cloneElementFresh(el, 0, 0), _m: h } as AnyElement))
    const next = editPage(pages, currentPage)
    // Insert copies directly BEFORE originals (so user drags the original cleanly while clone stays behind!)
    next[currentPage].elements = [...copies, ...next[currentPage].elements]
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(next, h), width: get().width, height: get().height })
    return copies.map((c) => c.id)
  },

  updateGroupChild: (groupId, childId, patch, live = false) => {
    const { pages, currentPage, version } = get()
    const page = pages[currentPage]
    if (!page) return
    const res = updateGroupChildInElements(page.elements, groupId, { childId }, patch)
    if (!res.updated) return
    if (!live) get().pushHistory()
    const h = nowHlc()
    const next = pages.map((p, i) => (i !== currentPage ? p : { ...p, elements: res.elements }))
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(next, h), width: get().width, height: get().height })
  },

  replaceElementInPlace: (targetId, replacement) => {
    const { pages, currentPage } = get()
    const cur = pages[currentPage]
    const idx = cur ? cur.elements.findIndex((e) => e.id === targetId) : -1
    if (idx === -1) {
      set({ replacingElementId: null })
      get().addElement(replacement)
      return
    }
    const target = cur.elements[idx]
    get().pushHistory()
    const next = editPage(pages, currentPage)
    const h = nowHlc()
    const basePreserved = {
      id: target.id,
      x: target.x,
      y: target.y,
      width: target.width,
      height: target.height,
      rotation: target.rotation,
      opacity: target.opacity,
      locked: target.locked,
      visible: target.visible,
      ...(target.animation ? { animation: target.animation } : {}),
      ...(target.beatPulse !== undefined ? { beatPulse: target.beatPulse } : {}),
      _m: h,
    }
    let replaced: AnyElement = { ...replacement, ...basePreserved } as AnyElement
    if (target.type === 'image' && replacement.type === 'image') {
      replaced = {
        ...replacement,
        ...basePreserved,
        radius: target.radius,
        shadow: target.shadow,
        ...(target.maskShape ? { maskShape: target.maskShape } : {}),
        ...(target.maskSides !== undefined ? { maskSides: target.maskSides } : {}),
        ...(target.maskInnerRatio !== undefined ? { maskInnerRatio: target.maskInnerRatio } : {}),
        ...(target.flipH !== undefined ? { flipH: target.flipH } : {}),
        ...(target.flipV !== undefined ? { flipV: target.flipV } : {}),
      }
    } else if (replacement.type === 'sticker') {
      replaced = {
        ...replacement,
        ...basePreserved,
        fontSize: Math.max(12, Math.round(Math.min(target.width, target.height) * 0.77)),
      }
    } else if (target.type === 'line' && replacement.type === 'line') {
      replaced = {
        ...replacement,
        ...basePreserved,
        ...(target.dx !== undefined ? { dx: target.dx } : {}),
        ...(target.dy !== undefined ? { dy: target.dy } : {}),
        ...(target.startBinding !== undefined ? { startBinding: target.startBinding } : {}),
        ...(target.endBinding !== undefined ? { endBinding: target.endBinding } : {}),
      }
    }
    next[currentPage].elements[idx] = replaced
    set({
      pages: next,
      selectedIds: [replaced.id],
      pageSelected: false,
      replacingElementId: null,
      dirty: true,
      version: get().version + 1,
    })
    emit({ kind: 'pages:replace', pages: stampPages(next, h), width: get().width, height: get().height })
  },

  addElement: (el) => {
    if (get().readOnly) return
    const {
      replacingElementId,
      powerClipShapeId,
      pages,
      currentPage,
      splitView,
      activePane,
      panePages,
      standbyDoc,
      splitDesignId,
      splitPageIndex,
      designId,
    } = get()
    // Only route directly into the alternate slide if a legacy caller used setActivePane(2) without switchActivePane(2).
    // Note: switchActivePane(2) sets currentPage === panePages[2] (and splitPageIndex to Tab 1's page),
    // whereas legacy setActivePane(2) leaves currentPage on Tab 1 and panePages[2] on Tab 2.
    const isSameFileMode = splitView && (!standbyDoc || !splitDesignId || splitDesignId === designId)
    const legacyAltSlideIdx = panePages[2]
    const routeLegacySplit =
      isSameFileMode && activePane === 2 && currentPage !== legacyAltSlideIdx && legacyAltSlideIdx >= 0 && legacyAltSlideIdx < pages.length
    const targetIdx = routeLegacySplit ? legacyAltSlideIdx : currentPage
    // CorelDRAW PowerClip mode: picking any image from Uploads/Photos clips it straight into the active shape!
    if (
      powerClipShapeId &&
      el.type === 'image' &&
      pages[targetIdx]?.elements.some((e) => e.id === powerClipShapeId && isPowerClipShape(e))
    ) {
      get().setShapePowerClip(powerClipShapeId, {
        src: el.src,
        naturalWidth: el.naturalWidth,
        naturalHeight: el.naturalHeight,
        offsetX: 0,
        offsetY: 0,
        scale: 1,
      })
      return
    }
    if (replacingElementId && pages[targetIdx]?.elements.some((e) => e.id === replacingElementId)) {
      get().replaceElementInPlace(replacingElementId, el)
      return
    }
    get().pushHistory()
    const next = editPage(pages, targetIdx)
    const stamped = { ...el, _m: nowHlc() } as AnyElement
    next[targetIdx].elements.push(stamped)
    set(
      routeLegacySplit
        ? { pages: next, splitSelectedIds: [stamped.id], replacingElementId: null, dirty: true, version: get().version + 1 }
        : { pages: next, selectedIds: [stamped.id], pageSelected: false, replacingElementId: null, dirty: true, version: get().version + 1 }
    )
    emit({ kind: 'element:add', pageId: next[targetIdx].id, element: stamped })
  },

  updateElementsLive: (ids, patch) => {
    // v0.7 hot path (typing, slider drags, remote/MCP live edits):
    // pure immutable update — only the patched elements get new identities,
    // every other page/element keeps its reference so memoized nodes skip.
    // v0.10: the patch carries an HLC stamp (_m) — it lands on the element
    // locally AND rides the broadcast, so replicas gate stale replays by it.
    const { pages, currentPage, version } = get()
    const stampedPatch = { ...patch, _m: nowHlc() } as Partial<Record<string, unknown>>
    const idSet = new Set(ids)
    const geomMoved =
      'x' in patch || 'y' in patch || 'width' in patch || 'height' in patch || 'rotation' in patch
    const next = pages.map((p, i) => {
      if (i !== currentPage) return p
      const mapped = p.elements.map((e) => {
        if (!idSet.has(e.id)) return e
        // When translating a GroupElement without explicitly rewriting `children`,
        // shift its children by the same delta so artwork stays aligned with the group box.
        if (e.type === 'group' && !('children' in patch) && ('x' in patch || 'y' in patch)) {
          const nextX = typeof patch.x === 'number' ? patch.x : e.x
          const nextY = typeof patch.y === 'number' ? patch.y : e.y
          const dx = nextX - e.x
          const dy = nextY - e.y
          const shifted = translateElementBy(e, dx, dy)
          return { ...shifted, ...stampedPatch, children: shifted.children } as AnyElement
        }
        return { ...e, ...stampedPatch } as AnyElement
      })
      const synced = geomMoved ? syncBoundConnectors(mapped, idSet) : mapped
      return { ...p, elements: synced }
    })
    set({ pages: next, version: version + 1, dirty: true })
    emit({ kind: 'elements:update', pageId: next[currentPage].id, ids: [...ids], patch: stampedPatch })
  },

  updateElements: (ids, patch) => {
    get().pushHistory()
    get().updateElementsLive(ids, patch)
  },

  deleteSelection: () => {
    const { selectedIds, pages, currentPage, readOnly } = get()
    if (!selectedIds.length || readOnly) return
    const curPage = pages[currentPage]
    if (!curPage || curPage.locked) return
    const deletableIds = curPage.elements
      .filter((e) => selectedIds.includes(e.id) && !e.locked)
      .map((e) => e.id)
    if (!deletableIds.length) return
    get().pushHistory()
    const next = editPage(pages, currentPage)
    const deleted = new Set(deletableIds)
    next[currentPage].elements = next[currentPage].elements
      .filter((e) => !deleted.has(e.id))
      .map((e) => {
        if (e.type !== 'line') return e
        const clearStart = e.startBinding && deleted.has(e.startBinding.elementId)
        const clearEnd = e.endBinding && deleted.has(e.endBinding.elementId)
        if (!clearStart && !clearEnd) return e
        return {
          ...e,
          ...(clearStart ? { startBinding: null } : {}),
          ...(clearEnd ? { endBinding: null } : {}),
        }
      })
    // v0.10: tombstone the deletion so it merges deterministically against
    // concurrent edits of the same elements (delete wins while it is the
    // newer write; a later re-add clears it).
    const h = nowHlc()
    const tombs: Record<string, string> = {}
    for (const id of deletableIds) tombs[id] = h
    next[currentPage] = { ...next[currentPage], tombstones: { ...(next[currentPage].tombstones ?? {}), ...tombs } }
    const remainingSelected = selectedIds.filter((id) => !deleted.has(id))
    set({ pages: next, selectedIds: remainingSelected, dirty: true, version: get().version + 1 })
    emit({ kind: 'element:delete', pageId: next[currentPage].id, ids: [...deletableIds] })
  },

  duplicateSelection: () => {
    const { selectedIds, pages, currentPage, readOnly } = get()
    if (!selectedIds.length || readOnly) return
    const page = pages[currentPage]
    if (!page || page.locked) return
    const originals = page.elements.filter((e) => selectedIds.includes(e.id))
    if (!originals.length) return
    get().pushHistory()
    const idMap = new Map<string, string>()
    for (const e of originals) idMap.set(e.id, uid(e.type))
    const clones = originals.map((e) => {
      const fresh = cloneElementFresh(e, 32, 32)
      const copy = { ...fresh, id: idMap.get(e.id)!, _m: nowHlc() } as AnyElement
      if (copy.type === 'line') {
        if (copy.startBinding) {
          const mapped = idMap.get(copy.startBinding.elementId)
          copy.startBinding = mapped ? { ...copy.startBinding, elementId: mapped } : null
        }
        if (copy.endBinding) {
          const mapped = idMap.get(copy.endBinding.elementId)
          copy.endBinding = mapped ? { ...copy.endBinding, elementId: mapped } : null
        }
      }
      return copy
    })
    const next = editPage(pages, currentPage)
    next[currentPage].elements = [...next[currentPage].elements, ...clones]
    set({ pages: next, selectedIds: clones.map((c) => c.id), dirty: true, version: get().version + 1 })
    emit({ kind: 'elements:add', pageId: next[currentPage].id, elements: clones })
  },

  copySelection: () => {
    const { selectedIds, pages, currentPage } = get()
    if (!selectedIds.length) return
    const picked = pages[currentPage]?.elements.filter((e) => selectedIds.includes(e.id)) ?? []
    if (!picked.length) return
    clipboard = clone(picked)
    // v0.14 (D2): mirror to the SYSTEM clipboard (custom MIME + text
    // fallback) so another tab — or another NAIXTE window — can paste.
    // Best-effort: no permissions → internal clipboard still works.
    if (clipboard.length && typeof navigator !== 'undefined') {
      void import('@/lib/clipboard/system-clipboard').then((m) =>
        m.copySelectionToSystem(clipboard),
      ).catch(() => { /* internal clipboard still covers same-tab */ })
    }
  },

  cutSelection: () => {
    const { selectedIds, pages, currentPage } = get()
    if (!selectedIds.length) return
    clipboard = clone(pages[currentPage].elements.filter((e) => selectedIds.includes(e.id)))
    // v0.14 (D2): cut mirrors to the system clipboard too
    if (typeof navigator !== 'undefined') {
      void import('@/lib/clipboard/system-clipboard').then((m) =>
        m.copySelectionToSystem(clipboard),
      ).catch(() => { /* internal clipboard still covers same-tab */ })
    }
    get().deleteSelection()
  },

  pasteClipboard: () => {
    if (!clipboard.length) return
    get().pasteElements(clipboard)
  },

  // v0.14 (D2): the single insertion path for pasted elements —
  // internal clipboard, system-clipboard envelope, whatever. Ids are
  // ALWAYS remapped (a paste never reuses an existing element id) and
  // the paste offset keeps stacks visually separated.
  pasteElements: (elements: AnyElement[]) => {
    const { pages, currentPage, readOnly } = get()
    if (!elements.length || readOnly) return
    const curPage = pages[currentPage]
    if (!curPage || curPage.locked) return
    get().pushHistory()
    const idMap = new Map<string, string>()
    for (const e of elements) idMap.set(e.id, uid(e.type))
    const clones = elements.map((e) => {
      const fresh = cloneElementFresh(e, 32, 32)
      const copy = { ...fresh, id: idMap.get(e.id)!, _m: nowHlc() } as AnyElement
      if (copy.type === 'line') {
        if (copy.startBinding) {
          const mapped = idMap.get(copy.startBinding.elementId)
          copy.startBinding = mapped ? { ...copy.startBinding, elementId: mapped } : null
        }
        if (copy.endBinding) {
          const mapped = idMap.get(copy.endBinding.elementId)
          copy.endBinding = mapped ? { ...copy.endBinding, elementId: mapped } : null
        }
      }
      return copy
    })
    const next = editPage(pages, currentPage)
    next[currentPage].elements = [...next[currentPage].elements, ...clones]
    set({ pages: next, selectedIds: clones.map((c) => c.id), dirty: true, version: get().version + 1 })
    emit({ kind: 'elements:add', pageId: next[currentPage].id, elements: clones })
  },

  // v0.14 (D2): does the internal (same-tab) clipboard hold anything?
  // The paste handler prefers system-clipboard content; this decides
  // the internal fallback.
  hasInternalClipboard: () => clipboard.length > 0,

  moveLayer: (id, dir) => {
    get().moveLayers([id], dir)
  },

  moveLayers: (ids, dir) => {
    const { pages, currentPage, version, readOnly } = get()
    if (!ids.length || readOnly) return
    const curPage = pages[currentPage]
    if (!curPage || curPage.locked) return
    const idSet = new Set(ids)
    const oldOrder = curPage.elements.map((e) => e.id)
    const arr = [...curPage.elements]
    if (dir === 'front') {
      const rest = arr.filter((e) => !idSet.has(e.id))
      const moving = arr.filter((e) => idSet.has(e.id))
      arr.splice(0, arr.length, ...rest, ...moving)
    } else if (dir === 'back') {
      const moving = arr.filter((e) => idSet.has(e.id))
      const rest = arr.filter((e) => !idSet.has(e.id))
      arr.splice(0, arr.length, ...moving, ...rest)
    } else if (dir === 'up') {
      for (let i = arr.length - 2; i >= 0; i--) {
        if (idSet.has(arr[i].id) && !idSet.has(arr[i + 1].id)) {
          const tmp = arr[i]
          arr[i] = arr[i + 1]
          arr[i + 1] = tmp
        }
      }
    } else if (dir === 'down') {
      for (let i = 1; i < arr.length; i++) {
        if (idSet.has(arr[i].id) && !idSet.has(arr[i - 1].id)) {
          const tmp = arr[i]
          arr[i] = arr[i - 1]
          arr[i - 1] = tmp
        }
      }
    }
    const newOrder = arr.map((e) => e.id)
    if (newOrder.every((id, idx) => id === oldOrder[idx])) return
    get().pushHistory()
    const next = editPage(pages, currentPage)
    next[currentPage].elements = arr
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'elements:reorder', pageId: next[currentPage].id, orderedIds: newOrder })
  },

  reorderLayer: (dragId, targetIndex) => {
    const { pages, currentPage, version, readOnly } = get()
    if (readOnly) return
    const curPage = pages[currentPage]
    if (!curPage || curPage.locked) return
    const els = curPage.elements
    const i = els.findIndex((e) => e.id === dragId)
    if (i === -1) return
    const clampedTarget = Math.max(0, Math.min(els.length - 1, targetIndex))
    if (i === clampedTarget) return
    get().pushHistory()
    const next = editPage(pages, currentPage)
    const arr = next[currentPage].elements
    arr.splice(clampedTarget, 0, ...arr.splice(i, 1))
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'elements:reorder', pageId: next[currentPage].id, orderedIds: arr.map((e) => e.id) })
  },

  setLock: (ids, locked) => get().updateElements(ids, { locked }),
  setVisible: (ids, visible) => get().updateElements(ids, { visible }),

  groupSelection: () => {
    const { selectedIds, pages, currentPage, readOnly } = get()
    if (readOnly) return
    const page = pages[currentPage]
    if (!page || page.locked) return
    const children = page.elements.filter((e) => selectedIds.includes(e.id) && !e.locked)
    if (children.length < 2) return
    get().pushHistory()
    const groupedIds = new Set(children.map((c) => c.id))
    const group = createGroupElement(children)
    const next = editPage(pages, currentPage)
    // Only strip the elements that actually entered the group (never drop locked elements!)
    next[currentPage].elements = [...next[currentPage].elements.filter((e) => !groupedIds.has(e.id)), group]
    set({ pages: next, selectedIds: [group.id], dirty: true, version: get().version + 1 })
    // v0.10: structural page change — broadcast a fully stamped copy
    emit({ kind: 'page:replace', pageId: next[currentPage].id, page: stampPage(next[currentPage], nowHlc()) })
  },

  ungroupSelection: () => {
    const { selectedIds, pages, currentPage, readOnly } = get()
    if (readOnly) return
    const page = pages[currentPage]
    if (!page || page.locked) return
    const groups = page.elements.filter((e) => selectedIds.includes(e.id) && e.type === 'group' && !e.locked)
    if (!groups.length) return
    get().pushHistory()
    const next = editPage(pages, currentPage)
    let released: string[] = []
    for (const g of groups) {
      if (g.type !== 'group') continue
      next[currentPage].elements = next[currentPage].elements.filter((e) => e.id !== g.id)
      // v0.3.1: children live in the group's local (unrotated) space — when the
      // group has a rotation, orbit each child around the group origin (respecting
      // center-pivoted shapes vs top-left-pivoted elements) so nothing jumps on ungroup.
      const rad = ((g.rotation || 0) * Math.PI) / 180
      const cos = Math.cos(rad)
      const sin = Math.sin(rad)
      const releasedEls = g.children.map((c) => {
        if (!rad) return { ...clone(c) }
        const centerPivot = c.type === 'ellipse' || c.type === 'star' || c.type === 'polygon'
        if (centerPivot) {
          const cx = c.x + c.width / 2 - g.x
          const cy = c.y + c.height / 2 - g.y
          const nx = g.x + cx * cos - cy * sin - c.width / 2
          const ny = g.y + cx * sin + cy * cos - c.height / 2
          return {
            ...clone(c),
            x: Math.round(nx),
            y: Math.round(ny),
            rotation: (c.rotation + (g.rotation || 0)) % 360,
          }
        }
        const lx = c.x - g.x
        const ly = c.y - g.y
        const nx = g.x + lx * cos - ly * sin
        const ny = g.y + lx * sin + ly * cos
        return {
          ...clone(c),
          x: Math.round(nx),
          y: Math.round(ny),
          rotation: (c.rotation + (g.rotation || 0)) % 360,
        }
      })
      next[currentPage].elements.push(...releasedEls)
      released = [...released, ...releasedEls.map((c) => c.id)]
    }
    set({ pages: next, selectedIds: released, dirty: true, version: get().version + 1 })
    emit({ kind: 'page:replace', pageId: next[currentPage].id, page: stampPage(next[currentPage], nowHlc()) })
  },

  alignElements: (ids, mode, scope = 'auto') => {
    const { pages, currentPage, width, height, version, readOnly } = get()
    if (!ids.length || readOnly) return
    const curPage = pages[currentPage]
    if (!curPage || curPage.locked) return
    const idSet = new Set(ids)
    const unlocked = curPage.elements.filter((el) => idSet.has(el.id) && !el.locked)
    if (!unlocked.length) return
    const useSelectionBounds = scope === 'selection' || (scope === 'auto' && unlocked.length >= 2)
    const { width: pw, height: ph } = pageSize(curPage, width, height)
    const minX = useSelectionBounds ? Math.min(...unlocked.map((e) => e.x)) : 0
    const maxX = useSelectionBounds ? Math.max(...unlocked.map((e) => e.x + e.width)) : pw
    const minY = useSelectionBounds ? Math.min(...unlocked.map((e) => e.y)) : 0
    const maxY = useSelectionBounds ? Math.max(...unlocked.map((e) => e.y + e.height)) : ph
    const midX = (minX + maxX) / 2
    const midY = (minY + maxY) / 2

    get().pushHistory()
    const h = nowHlc()
    const movedIds = new Set(unlocked.map((e) => e.id))
    const next = pages.map((p, i) => {
      if (i !== currentPage) return p
      const moved = p.elements.map((el) => {
        if (!movedIds.has(el.id)) return el
        const touched = (() => {
          switch (mode) {
            case 'left': return { x: Math.round(minX) }
            case 'cx': return { x: Math.round(midX - el.width / 2) }
            case 'right': return { x: Math.round(maxX - el.width) }
            case 'top': return { y: Math.round(minY) }
            case 'cy': return { y: Math.round(midY - el.height / 2) }
            case 'bottom': return { y: Math.round(maxY - el.height) }
          }
        })()
        const dx = 'x' in touched && typeof touched.x === 'number' ? touched.x - el.x : 0
        const dy = 'y' in touched && typeof touched.y === 'number' ? touched.y - el.y : 0
        return { ...translateElementBy(el, dx, dy), _m: h } as AnyElement
      })
      return { ...p, elements: syncBoundConnectors(moved, movedIds) }
    })
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'page:replace', pageId: next[currentPage].id, page: next[currentPage] })
  },

  // v0.14 (D3): even distribution — Canva/Figma "spacing". Equal gaps
  // between element edges, extremes stay fixed; ONE history entry and
  // one collab page:replace.
  distributeElements: (ids, axis) => {
    const { pages, currentPage, version, readOnly } = get()
    if (ids.length < 3 || readOnly) return
    const curPage = pages[currentPage]
    if (!curPage || curPage.locked) return
    const targets = curPage.elements.filter((el) => ids.includes(el.id) && !el.locked)
    if (targets.length < 3) return
    get().pushHistory()
    const h = nowHlc()
    const movedIds = new Set(targets.map((e) => e.id))
    const next = pages.map((p, i) => {
      if (i !== currentPage) return p
      const positions = distributeEvenly(targets, axis)
      const byId = new Map(targets.map((el, idx) => [el.id, positions[idx]]))
      const moved = p.elements.map((el) => {
        const pos = byId.get(el.id)
        if (!pos) return el
        const dx = typeof pos.x === 'number' ? pos.x - el.x : 0
        const dy = typeof pos.y === 'number' ? pos.y - el.y : 0
        return { ...translateElementBy(el, dx, dy), _m: h } as AnyElement
      })
      return { ...p, elements: syncBoundConnectors(moved, movedIds) }
    })
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'page:replace', pageId: next[currentPage].id, page: next[currentPage] })
  },

  /** Match width and/or height of selected unlocked elements to the first selected anchor element. */
  matchSizeSelection: (mode) => {
    const { selectedIds, pages, currentPage, version, readOnly } = get()
    if (selectedIds.length < 2 || readOnly) return
    const curPage = pages[currentPage]
    if (!curPage || curPage.locked) return
    const anchor = curPage.elements.find((e) => e.id === selectedIds[0])
    if (!anchor) return
    const targetIds = new Set(
      curPage.elements
        .filter((e) => selectedIds.includes(e.id) && e.id !== anchor.id && !e.locked)
        .map((e) => e.id),
    )
    if (!targetIds.size) return
    get().pushHistory()
    const h = nowHlc()
    const next = pages.map((p, i) => {
      if (i !== currentPage) return p
      const resized = p.elements.map((el) => {
        if (!targetIds.has(el.id)) return el
        return {
          ...el,
          ...(mode === 'width' || mode === 'both' ? { width: Math.max(8, Math.round(anchor.width)) } : {}),
          ...(mode === 'height' || mode === 'both' ? { height: Math.max(8, Math.round(anchor.height)) } : {}),
          _m: h,
        } as AnyElement
      })
      return { ...p, elements: syncBoundConnectors(resized, targetIds) }
    })
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'page:replace', pageId: next[currentPage].id, page: next[currentPage] })
  },

  /** Stamp selected visible elements onto every other unlocked page in the deck (1 atomic undo step). */
  copySelectionToAllPages: () => {
    const { selectedIds, pages, currentPage, width, height, version, readOnly } = get()
    if (!selectedIds.length || pages.length < 2 || readOnly) return 0
    const srcPage = pages[currentPage]
    if (!srcPage) return 0
    const originals = srcPage.elements.filter((e) => selectedIds.includes(e.id) && e.visible !== false)
    if (!originals.length) return 0
    let copiedPages = 0
    const h = nowHlc()
    const next = pages.map((p, idx) => {
      if (idx === currentPage || p.locked) return p
      copiedPages += 1
      const clones = originals.map((el) => ({ ...cloneElementFresh(el, 0), _m: h }) as AnyElement)
      return { ...p, elements: [...p.elements, ...clones] }
    })
    if (copiedPages === 0) return 0
    get().pushHistory()
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: next, width, height })
    return copiedPages
  },

  /** Select all unlocked visible elements on current page matching anchor's color, font, or element type. */
  selectSimilarElements: (criterion) => {
    const { selectedIds, pages, currentPage } = get()
    if (!selectedIds.length) return 0
    const curPage = pages[currentPage]
    if (!curPage) return 0
    const anchor = curPage.elements.find((e) => e.id === selectedIds[0])
    if (!anchor) return 0
    const colorOf = (el: AnyElement): string | null => {
      if ('fill' in el && typeof el.fill === 'string' && el.fill && el.fill !== 'transparent') return el.fill.trim().toLowerCase()
      if ('stroke' in el && typeof el.stroke === 'string' && el.stroke && el.stroke !== 'transparent') return el.stroke.trim().toLowerCase()
      return null
    }
    const anchorColor = colorOf(anchor)
    const anchorFont = anchor.type === 'text' ? anchor.fontFamily.trim().toLowerCase() : null
    const matched = curPage.elements
      .filter((el) => {
        if (!el.visible || el.locked) return false
        if (criterion === 'type') return el.type === anchor.type
        if (criterion === 'font') return el.type === 'text' && anchorFont !== null && el.fontFamily.trim().toLowerCase() === anchorFont
        if (criterion === 'color') return anchorColor !== null && colorOf(el) === anchorColor
        return false
      })
      .map((e) => e.id)
    if (!matched.length) return 0
    set({ selectedIds: matched, pageSelected: false })
    return matched.length
  },

  flipSelection: (axis) => {
    const { selectedIds, pages, currentPage, version } = get()
    if (!selectedIds.length) return
    get().pushHistory()
    const h = nowHlc()
    const next = pages.map((p, i) =>
      i !== currentPage
        ? p
        : {
            ...p,
            elements: p.elements.map((el) => {
              if (!selectedIds.includes(el.id)) return el
              if (el.type === 'image') return { ...el, flipH: axis === 'h' ? !el.flipH : el.flipH, flipV: axis === 'v' ? !el.flipV : el.flipV, _m: h } as AnyElement
              // shapes/text: mirror via negative scale is not in the model; rotate 180 for symmetric flip feel
              return { ...el, rotation: (el.rotation + (axis === 'h' ? 0 : 180)) % 360, _m: h } as AnyElement
            }),
          }
    )
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'page:replace', pageId: next[currentPage].id, page: next[currentPage] })
  },

  addPage: () => {
    if (get().readOnly) return
    get().pushHistory()
    const { pages, activePane, panePages } = get()
    const page: PageData = { id: uid('page'), background: { type: 'solid', color: '#FFFFFF' }, elements: [] }
    const rawNext = [...pages, page]
    const next = refreshDeckSlideNumbers(rawNext)
    const newIdx = pages.length
    set({
      pages: next,
      currentPage: newIdx,
      panePages: { ...panePages, [activePane]: newIdx },
      selectedIds: [],
      dirty: true,
      version: get().version + 1,
    })
    if (next !== rawNext) {
      emit({ kind: 'pages:replace', pages: stampPages(next, nowHlc()), width: get().width, height: get().height })
    } else {
      emit({ kind: 'page:add', page })
    }
  },

  appendPages: (newPages) => {
    if (!Array.isArray(newPages) || !newPages.length) return
    get().pushHistory()
    const { pages, activePane, panePages } = get()
    const stamped = stampPages(newPages, nowHlc())
    const next = [...pages, ...stamped]
    const newIdx = pages.length
    set({
      pages: next,
      currentPage: newIdx,
      panePages: { ...panePages, [activePane]: newIdx },
      selectedIds: [],
    })
    emit({ kind: 'pages:replace', pages: next, width: get().width, height: get().height })
  },

  deletePage: (index) => {
    const { pages, activePane, panePages, splitView, standbyDoc, designId, pausedPresentation, readOnly } = get()
    if (readOnly || pages.length <= 1) return
    get().autoVersion('page delete')
    get().pushHistory()
    const removedId = pages[index].id
    const rawNext = [...pages]
    rawNext.splice(index, 1)
    const next = refreshDeckSlideNumbers(rawNext)
    const shiftAfterDelete = (idx: number) =>
      Math.max(0, Math.min(next.length - 1, idx > index ? idx - 1 : idx === index ? Math.min(index, next.length - 1) : idx))
    const nextCur = shiftAfterDelete(get().currentPage)
    const otherPane: 1 | 2 = activePane === 1 ? 2 : 1
    const isSameDeck = splitView && (!standbyDoc || standbyDoc.designId === designId)
    const nextPanePages = {
      ...panePages,
      [activePane]: nextCur,
      ...(isSameDeck ? { [otherPane]: shiftAfterDelete(panePages[otherPane]) } : {}),
    }
    const nextPaused =
      pausedPresentation && pausedPresentation.designId === designId
        ? { ...pausedPresentation, index: shiftAfterDelete(pausedPresentation.index), step: 0 }
        : pausedPresentation
    if (nextPaused && designId) savePausedPresentationStorage(nextPaused, designId)
    set({
      pages: next,
      currentPage: nextCur,
      panePages: nextPanePages,
      ...(isSameDeck ? { splitPageIndex: nextPanePages[otherPane] } : {}),
      ...(pausedPresentation ? { pausedPresentation: nextPaused } : {}),
      selectedIds: [],
      dirty: true,
      version: get().version + 1,
    })
    if (next !== rawNext) {
      emit({ kind: 'pages:replace', pages: stampPages(next, nowHlc()), width: get().width, height: get().height })
    } else {
      emit({ kind: 'page:delete', pageId: removedId })
    }
  },

  deletePages: (indices) => {
    const { pages, activePane, panePages, splitView, standbyDoc, designId, readOnly } = get()
    if (readOnly || pages.length <= 1) return 0
    const delSet = new Set(indices.filter((i) => i >= 0 && i < pages.length))
    if (!delSet.size || delSet.size >= pages.length) return 0
    get().autoVersion('bulk slide delete')
    get().pushHistory()
    const remaining = refreshDeckSlideNumbers(pages.filter((_, i) => !delSet.has(i)))
    const nextCur = Math.min(get().currentPage, remaining.length - 1)
    const otherPane: 1 | 2 = activePane === 1 ? 2 : 1
    const isSameDeck = splitView && (!standbyDoc || standbyDoc.designId === designId)
    set({
      pages: remaining,
      currentPage: nextCur,
      panePages: {
        ...panePages,
        [activePane]: nextCur,
        ...(isSameDeck ? { [otherPane]: Math.min(panePages[otherPane], remaining.length - 1) } : {}),
      },
      selectedIds: [],
      dirty: true,
      version: get().version + 1,
    })
    emit({ kind: 'pages:replace', pages: stampPages(remaining, nowHlc()), width: get().width, height: get().height })
    return delSet.size
  },

  duplicatePage: (index) => {
    if (get().readOnly) return
    get().pushHistory()
    const { pages, activePane, panePages, splitView, standbyDoc, designId, pausedPresentation } = get()
    const rawNext = [...pages]
    const copy = clonePage(pages[index])
    copy.id = uid('page')
    copy.tombstones = undefined
    const idMap = new Map<string, string>()
    for (const e of copy.elements) idMap.set(e.id, uid(e.type))
    copy.elements = copy.elements.map((e) => {
      const fresh = cloneElementFresh(e, 0, 0)
      const mapped = { ...fresh, id: idMap.get(e.id)!, _m: nowHlc() } as AnyElement
      if (mapped.type === 'line') {
        if (mapped.startBinding) {
          const t = idMap.get(mapped.startBinding.elementId)
          mapped.startBinding = t ? { ...mapped.startBinding, elementId: t } : null
        }
        if (mapped.endBinding) {
          const t = idMap.get(mapped.endBinding.elementId)
          mapped.endBinding = t ? { ...mapped.endBinding, elementId: t } : null
        }
      }
      return mapped
    })
    rawNext.splice(index + 1, 0, copy)
    const next = refreshDeckSlideNumbers(rawNext)
    const nextCur = index + 1
    const otherPane: 1 | 2 = activePane === 1 ? 2 : 1
    const isSameDeck = splitView && (!standbyDoc || standbyDoc.designId === designId)
    const nextOtherIdx = isSameDeck
      ? panePages[otherPane] >= nextCur
        ? panePages[otherPane] + 1
        : panePages[otherPane]
      : panePages[otherPane]
    const nextPaused =
      pausedPresentation && pausedPresentation.designId === designId && pausedPresentation.index >= nextCur
        ? { ...pausedPresentation, index: pausedPresentation.index + 1 }
        : pausedPresentation
    if (nextPaused && designId) savePausedPresentationStorage(nextPaused, designId)
    set({
      pages: next,
      currentPage: nextCur,
      panePages: { ...panePages, [activePane]: nextCur, ...(isSameDeck ? { [otherPane]: nextOtherIdx } : {}) },
      ...(isSameDeck ? { splitPageIndex: nextOtherIdx } : {}),
      ...(pausedPresentation ? { pausedPresentation: nextPaused } : {}),
      selectedIds: [],
    })
    emit({ kind: 'page:add', page: copy, afterId: next[index].id })
  },

  setCurrentPage: (index) =>
    set((s) => {
      const safe = Math.max(0, Math.min(index, Math.max(0, s.pages.length - 1)))
      return {
        currentPage: safe,
        panePages: { ...s.panePages, [s.activePane]: safe },
        selectedIds: [],
        pageSelected: false,
        replacingElementId: null,
      }
    }),

  setPageBackground: (bg) => {
    const { splitView, activePane, splitDesignId, designId, standbyDoc, currentPage, panePages, pages, readOnly } = get()
    if (readOnly) return
    // Only route to panePages[2] if legacy caller used setActivePane(2) without switchActivePane(2)
    const isSameFileMode = splitView && (!standbyDoc || !splitDesignId || splitDesignId === designId)
    const legacyAltSlideIdx = panePages[2]
    if (
      isSameFileMode &&
      activePane === 2 &&
      currentPage !== legacyAltSlideIdx &&
      legacyAltSlideIdx >= 0 &&
      legacyAltSlideIdx < pages.length
    ) {
      get().setPageBackgroundAt(legacyAltSlideIdx, bg)
      return
    }
    const targetIdx = currentPage ?? panePages[activePane] ?? 0
    get().pushHistory()
    const { pages: latestPages, version } = get()
    const h = nowHlc()
    const next = latestPages.map((p, i) => (i !== targetIdx ? p : { ...p, background: bg, _pm: h }))
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'page:background', pageId: next[targetIdx].id, background: bg })
  },

  applyTemplate: (t) => {
    get().autoVersion('template apply')
    get().pushHistory()
    const pages = clone(t.pages.map((p) => ({ ...p, id: uid('page') })))
    set((s) => {
      const isSameFileSplit = s.splitView && (!s.standbyDoc || s.standbyDoc.designId === s.designId)
      const otherPane: 1 | 2 = s.activePane === 1 ? 2 : 1
      const otherIdx = pages.length > 1 ? 1 : 0
      return {
        pages,
        width: t.width,
        height: t.height,
        currentPage: 0,
        panePages: isSameFileSplit
          ? { ...s.panePages, [s.activePane]: 0, [otherPane]: otherIdx }
          : { ...s.panePages, [s.activePane]: 0 },
        ...(isSameFileSplit ? { splitPageIndex: otherIdx } : {}),
        selectedIds: [],
        pageSelected: false,
        dirty: true,
        version: s.version + 1,
      }
    })
    emit({ kind: 'pages:replace', pages: stampPages(pages, nowHlc()), width: t.width, height: t.height })
  },

  setZoom: (z) => {
    const clamped = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))
    set((s) => ({
      zoom: clamped,
      paneZooms: s.splitView && s.syncSplitZoom
        ? { 1: clamped, 2: clamped }
        : { ...s.paneZooms, [s.activePane]: clamped },
    }))
  },
  setZoomForPane: (pane, z) => {
    const clamped = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z))
    set((s) => ({
      paneZooms: s.splitView && s.syncSplitZoom
        ? { 1: clamped, 2: clamped }
        : { ...s.paneZooms, [pane]: clamped },
      ...(s.activePane === pane || !s.splitView || s.syncSplitZoom ? { zoom: clamped } : {}),
    }))
  },
  zoomIn: () => {
    const clamped = Math.min(ZOOM_MAX, get().zoom * 1.2)
    set((s) => ({
      zoom: clamped,
      paneZooms: s.splitView && s.syncSplitZoom ? { 1: clamped, 2: clamped } : { ...s.paneZooms, [s.activePane]: clamped },
    }))
  },
  zoomOut: () => {
    const clamped = Math.max(ZOOM_MIN, get().zoom / 1.2)
    set((s) => ({
      zoom: clamped,
      paneZooms: s.splitView && s.syncSplitZoom ? { 1: clamped, 2: clamped } : { ...s.paneZooms, [s.activePane]: clamped },
    }))
  },
  resetZoom: () =>
    set((s) => ({
      zoom: 1,
      paneZooms: s.splitView && s.syncSplitZoom ? { 1: 1, 2: 1 } : { ...s.paneZooms, [s.activePane]: 1 },
    })),
  fitToScreen: () => {
    const { width, height, viewport } = get()
    if (!viewport.width || !viewport.height) {
      get().setZoom(1)
      return
    }
    const z = Math.min((viewport.width - 96) / width, (viewport.height - 96) / height)
    get().setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)))
  },
  setPageForPane: (pane, index) => {
    const s = get()
    const hasDistinctStandby = Boolean(s.standbyDoc && s.standbyDoc.designId && s.standbyDoc.designId !== s.designId)
    if (s.splitView && hasDistinctStandby && pane !== s.activePane && s.standbyDoc) {
      const safe = Math.max(0, Math.min(index, Math.max(0, s.standbyDoc.pages.length - 1)))
      set({
        standbyDoc: { ...s.standbyDoc, currentPage: safe, selectedIds: [] },
        panePages: { ...s.panePages, [pane]: safe },
        splitPageIndex: safe,
      })
      return
    }
    const safe = Math.max(0, Math.min(index, Math.max(0, s.pages.length - 1)))
    if (!s.splitView || pane === s.activePane) {
      set({
        currentPage: safe,
        panePages: { ...s.panePages, [pane]: safe },
        selectedIds: [],
        pageSelected: false,
        replacingElementId: null,
      })
      return
    }
    set({
      panePages: { ...s.panePages, [pane]: safe },
      splitPageIndex: safe,
    })
  },
  viewport: { width: 0, height: 0 },
  setViewport: (v) => set({ viewport: v }),

  setEditingMode: (m) => set({ editingMode: m }),
  setPreviewOpen: (open) => set({ previewOpen: open, ...(open ? { canvasAnimPlayback: null } : {}) }),
  playElementAnimation: (elementIds) => {
    const clean = elementIds.filter(Boolean)
    if (!clean.length) return
    set({
      canvasAnimPlayback: {
        mode: 'elements',
        elementIds: [...clean],
        runId: nextCanvasAnimRunId++,
      },
    })
  },
  playPageAnimation: (opts) => {
    set({
      canvasAnimPlayback: {
        mode: 'page',
        withTransition: opts?.withTransition ?? true,
        runId: nextCanvasAnimRunId++,
      },
    })
  },
  playAllPagesAnimation: (startIndex) => {
    const { pages, currentPage, activePane, panePages } = get()
    if (!pages.length) return
    const idx = Math.max(0, Math.min(startIndex ?? 0, pages.length - 1))
    set({
      currentPage: idx,
      panePages: { ...panePages, [activePane]: idx },
      selectedIds: [],
      pageSelected: false,
      canvasAnimPlayback: {
        mode: 'all-pages',
        pageIndex: idx,
        startPageIndex: currentPage,
        runId: nextCanvasAnimRunId++,
      },
    })
  },
  advanceAllPagesAnimation: (nextIndex) => {
    const { pages, canvasAnimPlayback, activePane, panePages } = get()
    if (!canvasAnimPlayback || canvasAnimPlayback.mode !== 'all-pages') return
    if (nextIndex < 0 || nextIndex >= pages.length) {
      set({ canvasAnimPlayback: null })
      return
    }
    set({
      currentPage: nextIndex,
      panePages: { ...panePages, [activePane]: nextIndex },
      selectedIds: [],
      pageSelected: false,
      canvasAnimPlayback: {
        ...canvasAnimPlayback,
        pageIndex: nextIndex,
        runId: nextCanvasAnimRunId++,
      },
    })
  },
  stopCanvasAnimation: () => {
    if (get().canvasAnimPlayback !== null) {
      set({ canvasAnimPlayback: null })
    }
  },
  setPresentOpen: (open) => set({ presentOpen: open, ...(open ? { canvasAnimPlayback: null } : {}) }),
  pausePresentationToEdit: (snapshot) => {
    const { designId, pages, splitView, standbyDoc, zoom } = get()
    if (!designId) {
      set({ presentOpen: false })
      return
    }
    // Flush dirty standbyDoc before closing Split View so entering Presentation-Edit
    // always gives the clean Left Presenter Control + Right Single-Pane Editor layout!
    if (splitView && typeof window !== 'undefined' && standbyDoc?.dirty && !standbyDoc.readOnly && standbyDoc.designId) {
      void fetch(`/api/designs/${encodeURIComponent(standbyDoc.designId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: standbyDoc.designName,
          pages: standbyDoc.pages,
          baseUpdatedAt: standbyDoc.baseUpdatedAt,
        }),
      }).catch(() => {})
    }
    const safeIdx = Math.max(0, Math.min(snapshot.index, Math.max(0, pages.length - 1)))
    const editIdx =
      typeof snapshot.editPageIndex === 'number'
        ? Math.max(0, Math.min(snapshot.editPageIndex, Math.max(0, pages.length - 1)))
        : safeIdx
    const state: PausedPresentationState = {
      designId,
      index: safeIdx,
      step: snapshot.step,
      startedAt: snapshot.startedAt,
      liveSync: snapshot.liveSync,
      audienceOpen: snapshot.audienceOpen,
      ...(snapshot.blankMode ? { blankMode: snapshot.blankMode } : {}),
    }
    savePausedPresentationStorage(state, designId)
    set({
      presentOpen: false,
      pausedPresentation: state,
      currentPage: editIdx,
      splitView: false,
      activePane: 1,
      splitDesignId: null,
      standbyDoc: null,
      panePages: { 1: editIdx, 2: editIdx },
      paneZooms: { 1: zoom, 2: zoom },
      splitSelectedIds: [],
      selectedIds: [],
      pageSelected: false,
    })
  },
  resumePresentation: () => {
    const st = get()
    const { pausedPresentation, currentPage, designId, standbyDoc, activePane } = st
    if (pausedPresentation && pausedPresentation.designId !== designId && standbyDoc?.designId === pausedPresentation.designId) {
      st.switchActivePane(activePane === 1 ? 2 : 1)
    }
    const latest = get()
    if (latest.pausedPresentation) {
      set({
        presentOpen: true,
        selectedIds: [],
        pausedPresentation: { ...latest.pausedPresentation, index: latest.pausedPresentation.index ?? currentPage },
      })
    } else {
      set({ presentOpen: true, selectedIds: [] })
    }
  },
  endPresentationSession: () => {
    const { designId, pausedPresentation, presenterInkByDesign } = get()
    const targetId = pausedPresentation?.designId ?? designId
    if (targetId) savePausedPresentationStorage(null, targetId)
    if (designId && designId !== targetId) savePausedPresentationStorage(null, designId)
    if (targetId && presenterInkByDesign[targetId]) {
      const nextInk = { ...presenterInkByDesign }
      delete nextInk[targetId]
      set({ presentOpen: false, pausedPresentation: null, presenterInkByDesign: nextInk })
    } else {
      set({ presentOpen: false, pausedPresentation: null })
    }
  },
  setPresenterPageInk: (dId, pageId, strokes) =>
    set((s) => ({
      presenterInkByDesign: {
        ...s.presenterInkByDesign,
        [dId]: {
          ...(s.presenterInkByDesign[dId] ?? {}),
          [pageId]: strokes,
        },
      },
    })),
  setPausedLiveSync: (liveSync) => {
    const { pausedPresentation, designId } = get()
    const targetId = pausedPresentation?.designId ?? designId
    if (!pausedPresentation || !targetId) return
    const updated = { ...pausedPresentation, liveSync }
    savePausedPresentationStorage(updated, targetId)
    set({ pausedPresentation: updated })
  },
  setPausedIndex: (index, step = 0) => {
    const { pausedPresentation, designId, pages, standbyDoc } = get()
    if (!pausedPresentation) return
    const targetId = pausedPresentation.designId || designId
    if (!targetId) return
    const targetPages =
      designId === targetId
        ? pages
        : standbyDoc?.designId === targetId
          ? standbyDoc.pages
          : pages
    const safeIdx = Math.max(0, Math.min(index, Math.max(0, targetPages.length - 1)))
    const updated = { ...pausedPresentation, index: safeIdx, step }
    savePausedPresentationStorage(updated, targetId)
    set({ pausedPresentation: updated })
  },
  setPausedBlankMode: (blankMode) => {
    const { pausedPresentation, designId } = get()
    if (!pausedPresentation) return
    const targetId = pausedPresentation.designId || designId
    if (!targetId) return
    const updated = { ...pausedPresentation, blankMode }
    savePausedPresentationStorage(updated, targetId)
    set({ pausedPresentation: updated })
  },
  duplicatePages: (indices) => {
    const { pages, readOnly } = get()
    if (readOnly || !indices.length) return 0
    const sorted = [...new Set(indices.filter((i) => i >= 0 && i < pages.length))].sort((a, b) => a - b)
    if (!sorted.length) return 0
    get().pushHistory()
    const rawNext = [...pages]
    let inserted = 0
    for (const origIdx of sorted) {
      const insertAt = origIdx + inserted + 1
      const copy = clonePage(pages[origIdx])
      copy.id = uid('page')
      copy.tombstones = undefined
      copy.elements = copy.elements.map((e) => ({ ...cloneElementFresh(e, 0, 0), _m: nowHlc() }) as AnyElement)
      rawNext.splice(insertAt, 0, copy)
      inserted++
    }
    const next = refreshDeckSlideNumbers(rawNext)
    set({ pages: next, dirty: true, version: get().version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(next, nowHlc()), width: get().width, height: get().height })
    return inserted
  },
  setPagesHidden: (indices, hidden) => {
    const { pages, readOnly } = get()
    if (readOnly || !indices.length) return 0
    const idxSet = new Set(indices.filter((i) => i >= 0 && i < pages.length))
    if (!idxSet.size) return 0
    let changed = 0
    const next = pages.map((p, i) => {
      if (!idxSet.has(i) || Boolean(p.hidden) === hidden) return p
      changed++
      return { ...p, hidden }
    })
    if (!changed) return 0
    get().pushHistory()
    set({ pages: next, dirty: true, version: get().version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(next, nowHlc()), width: get().width, height: get().height })
    return changed
  },
  setPagesLocked: (indices, locked) => {
    const { pages, readOnly } = get()
    if (readOnly || !indices.length) return 0
    const idxSet = new Set(indices.filter((i) => i >= 0 && i < pages.length))
    if (!idxSet.size) return 0
    let changed = 0
    const next = pages.map((p, i) => {
      if (!idxSet.has(i) || Boolean(p.locked) === locked) return p
      changed++
      return { ...p, locked }
    })
    if (!changed) return 0
    get().pushHistory()
    set({ pages: next, dirty: true, version: get().version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(next, nowHlc()), width: get().width, height: get().height })
    return changed
  },
  applySlideNumbers: (opts) => {
    const { pages, width, height, readOnly, editingMode } = get()
    if (readOnly || editingMode === 'viewing') return 0
    const res = applyDeckSlideNumbers(pages, width, height, opts)
    get().pushHistory()
    const stamped = stampPagesWithDiff(pages, res.pages, nowHlc())
    set({ pages: stamped, dirty: true, version: get().version + 1 })
    emit({ kind: 'pages:replace', pages: stamped, width, height })
    return res.count
  },
  removeSlideNumbers: () => {
    const { pages, width, height, readOnly, editingMode } = get()
    if (readOnly || editingMode === 'viewing') return 0
    const res = removeDeckSlideNumbers(pages)
    if (!res.removed) return 0
    get().pushHistory()
    const stamped = stampPagesWithDiff(pages, res.pages, nowHlc())
    set({ pages: stamped, dirty: true, version: get().version + 1 })
    emit({ kind: 'pages:replace', pages: stamped, width, height })
    return res.removed
  },
  applyDeckFooter: (opts) => {
    const { pages, width, height, readOnly, editingMode } = get()
    if (readOnly || editingMode === 'viewing') return 0
    const res = applyDeckFooter(pages, width, height, opts)
    if (!res.count) return 0
    get().pushHistory()
    const stamped = stampPagesWithDiff(pages, res.pages, nowHlc())
    set({ pages: stamped, dirty: true, version: get().version + 1 })
    emit({ kind: 'pages:replace', pages: stamped, width, height })
    return res.count
  },
  removeDeckFooter: () => {
    const { pages, width, height, readOnly, editingMode } = get()
    if (readOnly || editingMode === 'viewing') return 0
    const res = removeDeckFooter(pages)
    if (!res.removed) return 0
    get().pushHistory()
    const stamped = stampPagesWithDiff(pages, res.pages, nowHlc())
    set({ pages: stamped, dirty: true, version: get().version + 1 })
    emit({ kind: 'pages:replace', pages: stamped, width, height })
    return res.removed
  },
  applyLayoutAutoFix: (pageIndex, removedIds, patches) => {
    const { pages, readOnly, editingMode, width, height } = get()
    if (readOnly || editingMode === 'viewing') return 0
    const page = pages[pageIndex]
    if (!page || page.locked) return 0
    const removeSet = new Set(removedIds)
    const patchMap = new Map(patches.map((p) => [p.id, p.patch]))
    if (!removeSet.size && !patchMap.size) return 0
    get().pushHistory()
    const h = nowHlc()
    let applied = 0
    const nextPages = pages.map((p, idx) => {
      if (idx !== pageIndex) return p
      const kept: AnyElement[] = []
      const tombs: Record<string, string> = { ...(p.tombstones ?? {}) }
      for (const el of p.elements) {
        if (removeSet.has(el.id) && !el.locked) {
          tombs[el.id] = h
          applied++
          continue
        }
        const patch = patchMap.get(el.id)
        if (patch && !el.locked) {
          applied++
          kept.push({ ...el, ...patch, _m: h } as AnyElement)
        } else {
          kept.push(el)
        }
      }
      return { ...p, elements: kept, tombstones: tombs }
    })
    if (!applied) return 0
    set({ pages: nextPages, dirty: true, version: get().version + 1 })
    emit({ kind: 'pages:replace', pages: stampPagesWithDiff(pages, nextPages, h), width, height })
    return applied
  },
  toggleSplitView: () => {
    const { splitView, pages, currentPage, designId, splitDesignId, panePages, standbyDoc, pausedPresentation, presentOpen } = get()
    // Never allow opening Split View while editing during an active presentation —
    // the left column is dedicated to Presenter Control and the right column is the Editor.
    if (!splitView && pausedPresentation && !presentOpen) return
    if (splitView) {
      if (typeof window !== 'undefined' && standbyDoc?.dirty && !standbyDoc.readOnly && standbyDoc.designId) {
        void fetch(`/api/designs/${encodeURIComponent(standbyDoc.designId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: standbyDoc.designName,
            pages: standbyDoc.pages,
            baseUpdatedAt: standbyDoc.baseUpdatedAt,
          }),
        }).catch(() => {})
      }
      set({
        splitView: false,
        activePane: 1,
        splitDesignId: null,
        standbyDoc: null,
        panePages: { 1: currentPage, 2: currentPage },
        paneZooms: { 1: get().zoom, 2: get().zoom },
        splitSelectedIds: [],
      })
      return
    }
    const defaultIdx = pages.length > 1 ? (currentPage + 1) % pages.length : 0
    set({
      splitView: true,
      activePane: 1,
      splitDesignId: splitDesignId === designId ? null : splitDesignId,
      splitPageIndex: defaultIdx,
      panePages: { ...panePages, 1: currentPage, 2: defaultIdx },
      paneZooms: { 1: get().zoom, 2: get().zoom },
      splitSelectedIds: [],
    })
  },
  setSplitTarget: (designId, pageIndex) =>
    set((s) => {
      const nextIdx = Math.max(0, pageIndex)
      const inactivePane: 1 | 2 = s.activePane === 1 ? 2 : 1
      return {
        splitDesignId: designId,
        splitPageIndex: nextIdx,
        panePages: { ...s.panePages, [inactivePane]: nextIdx },
        standbyDoc:
          s.standbyDoc && s.standbyDoc.designId === designId
            ? { ...s.standbyDoc, currentPage: nextIdx }
            : designId === null || designId === s.designId
              ? null
              : s.standbyDoc,
        splitSelectedIds: [],
      }
    }),
  setSplitRatio: (ratio) =>
    set({
      splitRatio: Math.min(0.72, Math.max(0.32, ratio)),
    }),
  toggleSyncSplitZoom: () =>
    set((s) => {
      const nextSync = !s.syncSplitZoom
      return {
        syncSplitZoom: nextSync,
        ...(nextSync ? { paneZooms: { 1: s.zoom, 2: s.zoom } } : {}),
      }
    }),
  swapSplitPanes: () => {
    const s = get()
    if (!s.splitView) return
    const nextActivePane: 1 | 2 = s.activePane === 1 ? 2 : 1
    set({
      activePane: nextActivePane,
      panePages: { 1: s.panePages[2], 2: s.panePages[1] },
      paneZooms: { 1: s.paneZooms[2], 2: s.paneZooms[1] },
    })
  },
  transferSelectionToOtherPane: () => {
    const s = get()
    if (!s.splitView || !s.selectedIds.length) return 0
    const hasDistinctStandby = Boolean(s.standbyDoc && s.standbyDoc.designId && s.standbyDoc.designId !== s.designId)
    if (!hasDistinctStandby) {
      const otherPane: 1 | 2 = s.activePane === 1 ? 2 : 1
      const targetIdx = Math.max(0, Math.min(s.panePages[otherPane] ?? 0, Math.max(0, s.pages.length - 1)))
      return get().transferElementsBetweenPages(s.currentPage, targetIdx, s.selectedIds)
    }
    const sb = s.standbyDoc!
    if (sb.readOnly) return 0
    const srcPage = s.pages[s.currentPage]
    if (!srcPage) return 0
    const originals = srcPage.elements.filter((e) => s.selectedIds.includes(e.id))
    if (!originals.length) return 0
    const targetIdx = Math.max(0, Math.min(sb.currentPage, Math.max(0, sb.pages.length - 1)))
    if (sb.pages[targetIdx]?.locked) return 0
    const clones = originals.map((e) => ({
      ...clone(e),
      id: uid(e.type),
      _m: nowHlc(),
    })) as AnyElement[]
    const nextSbPages = sb.pages.map((p, idx) =>
      idx === targetIdx ? { ...p, elements: [...p.elements, ...clones] } : p
    )
    set({
      standbyDoc: {
        ...sb,
        pages: nextSbPages,
        selectedIds: clones.map((c) => c.id),
        dirty: true,
        version: sb.version + 1,
      },
    })
    return clones.length
  },
  setActivePane: (pane) => set({ activePane: pane }),
  setStandbyDoc: (doc, pageIndex = 0) =>
    set((s) => {
      if (!doc) return { standbyDoc: null }
      const safePages = doc.pages?.length
        ? doc.pages
        : [{ id: uid('page'), background: { type: 'solid', color: '#FFFFFF' } as Background, elements: [] }]
      const safeIdx = Math.max(0, Math.min(pageIndex, safePages.length - 1))
      const inactivePane: 1 | 2 = s.activePane === 1 ? 2 : 1
      return {
        standbyDoc: {
          designId: doc.id,
          designName: doc.name,
          width: doc.width,
          height: doc.height,
          pages: safePages,
          currentPage: safeIdx,
          selectedIds: [],
          past: [],
          future: [],
          dirty: false,
          saving: false,
          savedAt: Date.now(),
          version: 0,
          baseUpdatedAt: doc.updatedAt ?? null,
          readOnly: Boolean(doc.readOnly),
          zoom: 1,
          brand: s.brand,
          aiBrief: doc.aiProvenance?.brief ?? null,
          aiPendingProvenance: null,
          versions: loadVersions(doc.id),
        },
        splitDesignId: doc.id,
        splitPageIndex: safeIdx,
        panePages: { ...s.panePages, [inactivePane]: safeIdx },
      }
    }),
  switchActivePane: (targetPane, preselectElementId) => {
    const s = get()
    if (s.activePane === targetPane) {
      if (preselectElementId) set({ selectedIds: [preselectElementId], pageSelected: false })
      return
    }
    const prevPane = s.activePane
    const hasDistinctStandby = Boolean(s.standbyDoc && s.standbyDoc.designId && s.standbyDoc.designId !== s.designId)

    if (hasDistinctStandby && s.standbyDoc) {
      const nextStandby: StandbyWorkspaceDoc = {
        designId: s.designId,
        designName: s.designName,
        width: s.width,
        height: s.height,
        pages: s.pages,
        currentPage: s.currentPage,
        selectedIds: s.selectedIds,
        past: s.past,
        future: s.future,
        dirty: s.dirty,
        saving: s.saving,
        savedAt: s.savedAt,
        version: s.version,
        baseUpdatedAt: s.baseUpdatedAt,
        readOnly: s.readOnly,
        zoom: s.zoom,
        brand: s.brand,
        aiBrief: s.aiBrief,
        aiPendingProvenance: s.aiPendingProvenance,
        versions: s.versions,
      }
      const nextActive = s.standbyDoc
      // Silently persist previous pane if dirty; reconcile both standby and active slots
      // in case the user switched panes back before the PUT resolved!
      if (typeof window !== 'undefined' && nextStandby.dirty && !nextStandby.readOnly && nextStandby.designId) {
        const bgId = nextStandby.designId
        const sentVersion = nextStandby.version
        void fetch(`/api/designs/${encodeURIComponent(bgId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: nextStandby.designName,
            pages: nextStandby.pages,
            baseUpdatedAt: nextStandby.baseUpdatedAt,
          }),
        })
          .then(async (r) => {
            if (!r.ok) return
            const saved = (await r.json().catch(() => null)) as { updatedAt?: string } | null
            const cur = get()
            if (cur.standbyDoc?.designId === bgId) {
              set({
                standbyDoc: {
                  ...cur.standbyDoc,
                  dirty: cur.standbyDoc.version !== sentVersion ? cur.standbyDoc.dirty : false,
                  savedAt: Date.now(),
                  ...(saved?.updatedAt ? { baseUpdatedAt: saved.updatedAt } : {}),
                },
              })
            } else if (cur.designId === bgId) {
              set({
                dirty: cur.version !== sentVersion ? cur.dirty : false,
                savedAt: Date.now(),
                ...(saved?.updatedAt ? { baseUpdatedAt: saved.updatedAt } : {}),
              })
            }
          })
          .catch(() => {})
      }
      set({
        activePane: targetPane,
        designId: nextActive.designId,
        designName: nextActive.designName,
        width: nextActive.width,
        height: nextActive.height,
        pages: nextActive.pages,
        currentPage: nextActive.currentPage,
        selectedIds: preselectElementId ? [preselectElementId] : nextActive.selectedIds,
        pageSelected: false,
        past: nextActive.past,
        future: nextActive.future,
        dirty: nextActive.dirty,
        saving: false,
        savedAt: nextActive.savedAt,
        version: nextActive.version,
        baseUpdatedAt: nextActive.baseUpdatedAt,
        readOnly: nextActive.readOnly,
        editingMode: nextActive.readOnly ? 'viewing' : 'editing',
        zoom: s.paneZooms[targetPane] ?? nextActive.zoom,
        brand: nextActive.brand,
        aiBrief: nextActive.aiBrief,
        aiPendingProvenance: nextActive.aiPendingProvenance,
        versions: nextActive.versions,
        replacingElementId: null,
        powerClipShapeId: null,
        editingGroupId: null,
        cropTargetId: null,
        standbyDoc: { ...nextStandby, saving: false },
        splitDesignId: nextStandby.designId,
        splitPageIndex: nextStandby.currentPage,
        panePages: {
          ...s.panePages,
          [prevPane]: nextStandby.currentPage,
          [targetPane]: nextActive.currentPage,
        },
      })
      return
    }

    // Same-File Mode: both screens edit pages[] cleanly; active pane locks onto its page index & preserves zoom
    const nextIdx = Math.max(0, Math.min(s.panePages[targetPane], Math.max(0, s.pages.length - 1)))
    set({
      activePane: targetPane,
      currentPage: nextIdx,
      zoom: s.paneZooms[targetPane] ?? s.zoom,
      splitPageIndex: s.currentPage,
      panePages: { ...s.panePages, [prevPane]: s.currentPage, [targetPane]: nextIdx },
      selectedIds: preselectElementId ? [preselectElementId] : [],
      pageSelected: false,
      replacingElementId: null,
      powerClipShapeId: null,
      editingGroupId: null,
      cropTargetId: null,
    })
  },
  setSplitSelectedIds: (ids) => set({ splitSelectedIds: ids }),
  setFileManagerOpen: (open, targetPane) =>
    set((s) => ({
      fileManagerOpen: open,
      fileManagerTargetPane: targetPane ?? s.fileManagerTargetPane,
    })),
  openSameDesignSplit: (pageIndex) => {
    const { pages, currentPage, activePane, splitView, zoom, paneZooms, standbyDoc, pausedPresentation, presentOpen } = get()
    if (pausedPresentation && !presentOpen) return
    // Flush dirty standbyDoc before dropping it so unsaved cross-file edits are never silently discarded!
    if (typeof window !== 'undefined' && standbyDoc?.dirty && !standbyDoc.readOnly && standbyDoc.designId) {
      void fetch(`/api/designs/${encodeURIComponent(standbyDoc.designId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: standbyDoc.designName,
          pages: standbyDoc.pages,
          baseUpdatedAt: standbyDoc.baseUpdatedAt,
        }),
      }).catch(() => {})
    }
    const targetActivePane: 1 | 2 = splitView ? activePane : 1
    const defaultIdx =
      typeof pageIndex === 'number'
        ? Math.max(0, Math.min(pageIndex, Math.max(0, pages.length - 1)))
        : pages.length > 1
          ? (currentPage + 1) % pages.length
          : 0
    const otherPane: 1 | 2 = targetActivePane === 1 ? 2 : 1
    set({
      splitView: true,
      activePane: targetActivePane,
      splitDesignId: null,
      standbyDoc: null,
      splitPageIndex: defaultIdx,
      panePages: { ...get().panePages, [targetActivePane]: currentPage, [otherPane]: defaultIdx },
      paneZooms: splitView ? paneZooms : { 1: zoom, 2: zoom },
      splitSelectedIds: [],
      fileManagerOpen: false,
    })
  },
  updateElementsLiveAt: (pageIndex, ids, patch) => {
    const { pages, version } = get()
    if (pageIndex < 0 || pageIndex >= pages.length || !ids.length) return
    const stampedPatch = { ...patch, _m: nowHlc() } as Partial<Record<string, unknown>>
    const idSet = new Set(ids)
    const geomMoved =
      'x' in patch || 'y' in patch || 'width' in patch || 'height' in patch || 'rotation' in patch
    const next = pages.map((p, i) => {
      if (i !== pageIndex) return p
      const mapped = p.elements.map((e) => (idSet.has(e.id) ? ({ ...e, ...stampedPatch } as AnyElement) : e))
      const synced = geomMoved ? syncBoundConnectors(mapped, idSet) : mapped
      return { ...p, elements: synced }
    })
    set({ pages: next, version: version + 1, dirty: true })
    emit({ kind: 'elements:update', pageId: next[pageIndex].id, ids: [...ids], patch: stampedPatch })
  },
  updateElementsAt: (pageIndex, ids, patch) => {
    get().pushHistory()
    get().updateElementsLiveAt(pageIndex, ids, patch)
  },
  addElementAt: (el, pageIndex) => {
    const { pages, version } = get()
    if (pageIndex < 0 || pageIndex >= pages.length) return
    get().pushHistory()
    const next = editPage(pages, pageIndex)
    const stamped = { ...el, _m: nowHlc() } as AnyElement
    next[pageIndex].elements.push(stamped)
    set({
      pages: next,
      splitSelectedIds: [stamped.id],
      activePane: 2,
      dirty: true,
      version: version + 1,
    })
    emit({ kind: 'element:add', pageId: next[pageIndex].id, element: stamped })
  },
  deleteElementsAt: (pageIndex, ids) => {
    const { pages, version } = get()
    if (!ids.length || pageIndex < 0 || pageIndex >= pages.length) return
    get().pushHistory()
    const next = editPage(pages, pageIndex)
    const deleted = new Set(ids)
    next[pageIndex].elements = next[pageIndex].elements
      .filter((e) => !deleted.has(e.id))
      .map((e) => {
        if (e.type !== 'line') return e
        const clearStart = e.startBinding && deleted.has(e.startBinding.elementId)
        const clearEnd = e.endBinding && deleted.has(e.endBinding.elementId)
        if (!clearStart && !clearEnd) return e
        return {
          ...e,
          ...(clearStart ? { startBinding: null } : {}),
          ...(clearEnd ? { endBinding: null } : {}),
        }
      })
    const h = nowHlc()
    const tombs: Record<string, string> = {}
    for (const id of ids) tombs[id] = h
    next[pageIndex] = { ...next[pageIndex], tombstones: { ...(next[pageIndex].tombstones ?? {}), ...tombs } }
    set({ pages: next, splitSelectedIds: [], dirty: true, version: version + 1 })
    emit({ kind: 'element:delete', pageId: next[pageIndex].id, ids: [...ids] })
  },
  duplicateElementsAt: (pageIndex, ids) => {
    const { pages, version } = get()
    if (!ids.length || pageIndex < 0 || pageIndex >= pages.length) return []
    get().pushHistory()
    const page = pages[pageIndex]
    const originals = page.elements.filter((e) => ids.includes(e.id))
    const idMap = new Map<string, string>()
    for (const e of originals) idMap.set(e.id, uid(e.type))
    const clones = originals.map((e) => {
      const copy = { ...clone(e), id: idMap.get(e.id)!, x: e.x + 28, y: e.y + 28, _m: nowHlc() } as AnyElement
      if (copy.type === 'line') {
        if (copy.startBinding) {
          const mapped = idMap.get(copy.startBinding.elementId)
          copy.startBinding = mapped ? { ...copy.startBinding, elementId: mapped } : null
        }
        if (copy.endBinding) {
          const mapped = idMap.get(copy.endBinding.elementId)
          copy.endBinding = mapped ? { ...copy.endBinding, elementId: mapped } : null
        }
      }
      return copy
    })
    const next = editPage(pages, pageIndex)
    next[pageIndex].elements = [...next[pageIndex].elements, ...clones]
    const newIds = clones.map((c) => c.id)
    set({ pages: next, splitSelectedIds: newIds, dirty: true, version: version + 1 })
    emit({ kind: 'elements:add', pageId: next[pageIndex].id, elements: clones })
    return newIds
  },
  setPageBackgroundAt: (pageIndex, bg) => {
    const { pages, version } = get()
    if (pageIndex < 0 || pageIndex >= pages.length) return
    get().pushHistory()
    const next = editPage(pages, pageIndex)
    next[pageIndex].background = bg
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'page:background', pageId: next[pageIndex].id, background: bg })
  },
  moveLayerAt: (pageIndex, id, dir) => {
    const { pages, version } = get()
    if (pageIndex < 0 || pageIndex >= pages.length) return
    get().pushHistory()
    const next = editPage(pages, pageIndex)
    const els = next[pageIndex].elements
    const i = els.findIndex((e) => e.id === id)
    if (i === -1) return
    let j = i
    if (dir === 'up') j = Math.min(els.length - 1, i + 1)
    if (dir === 'down') j = Math.max(0, i - 1)
    if (dir === 'front') j = els.length - 1
    if (dir === 'back') j = 0
    els.splice(j, 0, ...els.splice(i, 1))
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'elements:reorder', pageId: next[pageIndex].id, orderedIds: els.map((e) => e.id) })
  },
  transferElementsBetweenPages: (fromPageIdx, toPageIdx, ids) => {
    const { pages, currentPage, version } = get()
    if (
      !ids.length ||
      fromPageIdx < 0 ||
      fromPageIdx >= pages.length ||
      toPageIdx < 0 ||
      toPageIdx >= pages.length
    ) {
      return 0
    }
    const src = pages[fromPageIdx]
    const originals = src.elements.filter((e) => ids.includes(e.id))
    if (!originals.length) return 0
    get().pushHistory()
    const offset = fromPageIdx === toPageIdx ? 28 : 0
    const clones = originals.map((e) => ({
      ...clone(e),
      id: uid(e.type),
      x: e.x + offset,
      y: e.y + offset,
      _m: nowHlc(),
    })) as AnyElement[]
    const next = editPage(pages, toPageIdx)
    next[toPageIdx].elements = [...next[toPageIdx].elements, ...clones]
    const newIds = clones.map((c) => c.id)
    set(
      toPageIdx === currentPage
        ? { pages: next, selectedIds: newIds, dirty: true, version: version + 1 }
        : { pages: next, splitSelectedIds: newIds, dirty: true, version: version + 1 }
    )
    emit({ kind: 'elements:add', pageId: next[toPageIdx].id, elements: clones })
    return clones.length
  },
  setShowGrid: (on) => set({ showGrid: on }),
  setGridSize: (n) => set({ gridSize: Math.min(160, Math.max(8, Math.round(n))) }),
  setSnapToGrid: (on) => set({ snapToGrid: on }),
  toggleMargins: () => set((s) => ({ showMargins: !s.showMargins })),
  toggleBleed: () => set((s) => ({ showBleed: !s.showBleed })),

  // v0.18 (Wave 3): per-page size — history-stamped like every other page op.
  // Values are clamped by pageSize() on read; here we just round + store.
  resizePage: (pageId, width, height) => {
    get().pushHistory()
    const { pages, version } = get()
    const h = nowHlc()
    const next = pages.map((p) => (p.id !== pageId ? p : { ...p, width: Math.round(width), height: Math.round(height), _pm: h }))
    set({ pages: next, dirty: true, version: version + 1 })
    const replaced = next.find((p) => p.id === pageId)
    if (replaced) emit({ kind: 'page:replace', pageId, page: replaced })
  },

  // v0.18 (Wave 3): speaker notes — debounced by the caller (typing);
  // history only once per editing session (the notes panel commits on blur).
  setPageNotes: (pageId, notes) => {
    const { pages, version, readOnly } = get()
    if (readOnly) return
    const h = nowHlc()
    const next = pages.map((p) => (p.id !== pageId ? p : { ...p, notes, _pm: h }))
    set({ pages: next, dirty: true, version: version + 1 })
    const replaced = next.find((p) => p.id === pageId)
    if (replaced) emit({ kind: 'page:replace', pageId, page: replaced })
  },
  // v0.11.6 (F3): activating a tool also leaves read-only viewing — the
  // Tools-panel toggle used to show "Draw" pressed while the canvas stayed
  // read-only, because editingMode and tool were set from separate controls
  // that never reconciled. One store write now covers both.
  setTool: (t) => set({ tool: t, selectedIds: [], editingMode: 'editing' }),
  setDrawBrush: (b) =>
    set({
      drawBrush: b,
      tool: 'draw',
      selectedIds: [],
      editingMode: 'editing',
      drawSize: b === 'pen' ? 4 : b === 'marker' ? 12 : 28,
      drawOpacity: b === 'pen' ? 1 : b === 'marker' ? 0.92 : 0.38,
    }),
  setDrawColor: (c) => set({ drawColor: c }),
  setDrawSize: (n) => set({ drawSize: Math.min(64, Math.max(1, n)) }),
  setDrawOpacity: (o) => set({ drawOpacity: Math.min(1, Math.max(0.1, o)) }),
  setBrand: (b) => set({ brand: b }),
  applyBrandStyle: (brand, scope = 'page') => {
    const { pages, currentPage, version, readOnly } = get()
    if (readOnly || !brand.colors.length) return { recoloured: 0, refonted: 0, pagesTouched: 0 }
    const targetIndices = scope === 'deck' ? pages.map((_, i) => i) : [currentPage]
    const h = nowHlc()
    const stats = { recoloured: 0, refonted: 0, pagesTouched: 0 }
    const nextPages = pages.map((page, idx) => {
      if (!targetIndices.includes(idx) || page.locked) return page
      let pageChanged = false
      let nextBg = page.background
      if (nextBg.type === 'solid' && isChromaticHex(nextBg.color)) {
        const nearestBg = nearestBrandHex(nextBg.color, brand.colors)
        if (nearestBg.toLowerCase() !== nextBg.color.toLowerCase()) {
          nextBg = { ...nextBg, color: nearestBg }
          stats.recoloured += 1
          pageChanged = true
        }
      }
      const nextEls = page.elements.map((el) => {
        if (el.locked) return el
        const res = applyBrandToElement(el, brand, h)
        if (res.changed) {
          stats.recoloured += res.recoloured
          stats.refonted += res.refonted
          pageChanged = true
          return res.el
        }
        return el
      })
      if (!pageChanged) return page
      stats.pagesTouched += 1
      return { ...page, background: nextBg, elements: nextEls, _pm: h }
    })
    if (!stats.pagesTouched) return stats
    get().pushHistory()
    set({ pages: nextPages, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(nextPages, h), width: get().width, height: get().height })
    return stats
  },
  shuffleBrandPalette: (colors) => {
    const { pages, currentPage, version, readOnly } = get()
    const palette = colors.filter((c) => /^#[0-9a-f]{3,6}$/i.test(c.trim()))
    const page = pages[currentPage]
    if (readOnly || !page || page.locked || palette.length < 2) return 0
    const h = nowHlc()
    let changedCount = 0
    let nextBg = page.background
    if (nextBg.type === 'solid' && isChromaticHex(nextBg.color)) {
      const shifted = shiftBrandHex(nextBg.color, palette)
      if (shifted.toLowerCase() !== nextBg.color.toLowerCase()) {
        nextBg = { ...nextBg, color: shifted }
        changedCount += 1
      }
    }
    const nextEls = page.elements.map((el) => {
      if (el.locked) return el
      const res = shuffleElementBrandColors(el, palette, h)
      if (res.changed) {
        changedCount += res.count
        return res.el
      }
      return el
    })
    if (!changedCount) return 0
    get().pushHistory()
    const nextPages = pages.map((p, i) => (i !== currentPage ? p : { ...p, background: nextBg, elements: nextEls, _pm: h }))
    set({ pages: nextPages, dirty: true, version: version + 1 })
    emit({ kind: 'page:replace', pageId: nextPages[currentPage].id, page: stampPage(nextPages[currentPage], h) })
    return changedCount
  },
  applyCuratedStyle: (style, opts = {}) => {
    const { pages, currentPage, version, readOnly } = get()
    if (readOnly || !pages.length) return 0
    const scope = opts.scope ?? 'page'
    const h = nowHlc()
    const res = applyCuratedStyleToPages(pages, style, {
      mode: opts.mode ?? 'all',
      shuffleStep: opts.shuffleStep ?? 0,
      ...(scope === 'page' ? { pageIndices: [currentPage] } : {}),
      stamp: h,
    })
    if (!res.pagesTouched) return 0
    get().pushHistory()
    set({ pages: res.pages, dirty: true, version: version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(res.pages, h), width: get().width, height: get().height })
    return res.pagesTouched
  },
  copyStyleFromSelection: () => {
    const state = get()
    const page = state.pages[state.currentPage]
    const first = page?.elements.find((e) => e.id === state.selectedIds[0])
    if (!first) return
    const patch: Record<string, unknown> = { opacity: first.opacity, blendMode: first.blendMode }
    if (first.shadow) patch.shadow = clone(first.shadow)
    if (first.type === 'text') {
      Object.assign(patch, {
        fontFamily: first.fontFamily,
        fontSize: first.fontSize,
        fill: first.fill,
        fillGradient: first.fillGradient ? clone(first.fillGradient) : null,
        bold: first.bold,
        italic: first.italic,
        underline: first.underline,
        strike: first.strike,
        align: first.align,
        lineHeight: first.lineHeight,
        letterSpacing: first.letterSpacing,
        uppercase: first.uppercase,
        effect: first.effect,
        effectBackground: first.effectBackground,
        effectColor: first.effectColor,
        effectThickness: first.effectThickness,
        effectOffset: first.effectOffset,
        effectDirection: first.effectDirection,
        effectBlur: first.effectBlur,
        effectSpread: first.effectSpread,
        effectRoundness: first.effectRoundness,
      })
    } else if (
      first.type === 'rect' ||
      first.type === 'ellipse' ||
      first.type === 'triangle' ||
      first.type === 'star' ||
      first.type === 'polygon' ||
      first.type === 'path'
    ) {
      Object.assign(patch, {
        fill: first.fill,
        fillGradient: first.fillGradient ? clone(first.fillGradient) : null,
        stroke: first.stroke,
        strokeWidth: first.strokeWidth,
        strokeDash: first.strokeDash,
        cornerRadius: first.cornerRadius,
        cornerRadii: first.cornerRadii ? [...first.cornerRadii] : undefined,
        ...(first.textColor ? { textColor: first.textColor } : {}),
        ...(first.fontSize ? { fontSize: first.fontSize } : {}),
        ...(first.fontFamily ? { fontFamily: first.fontFamily } : {}),
        ...(first.bold !== undefined ? { bold: first.bold } : {}),
      })
    } else if (first.type === 'line') {
      Object.assign(patch, {
        stroke: first.stroke,
        strokeWidth: first.strokeWidth,
        dashed: first.dashed,
        dashStyle: first.dashStyle,
        startCap: first.startCap,
        endCap: first.endCap,
        arrowStart: first.arrowStart,
        arrowEnd: first.arrowEnd,
        routing: first.routing,
      })
    }
    set({ copiedStyle: { sourceType: first.type, patch } })
  },
  applyCopiedStyleTo: (targetId) => {
    const state = get()
    const cs = state.copiedStyle
    if (!cs) return false
    const page = state.pages[state.currentPage]
    const target = page?.elements.find((e) => e.id === targetId)
    if (!target || target.locked) {
      set({ copiedStyle: null })
      return false
    }
    const shapeTypes = new Set(['rect', 'ellipse', 'triangle', 'star', 'polygon', 'path'])
    const compatible: Record<string, unknown> = {}
    if (cs.patch.opacity !== undefined) compatible.opacity = cs.patch.opacity
    if (cs.patch.shadow !== undefined) compatible.shadow = cs.patch.shadow
    if (cs.patch.blendMode !== undefined) compatible.blendMode = cs.patch.blendMode
    if (target.type === 'text' && cs.sourceType === 'text') {
      Object.assign(compatible, cs.patch)
    } else if (shapeTypes.has(target.type) && shapeTypes.has(cs.sourceType)) {
      Object.assign(compatible, cs.patch)
      if (target.type !== 'rect') {
        delete compatible.cornerRadius
        delete compatible.cornerRadii
      }
    } else if (target.type === 'line' && cs.sourceType === 'line') {
      Object.assign(compatible, cs.patch)
    } else if (cs.patch.fill && (target.type === 'text' || shapeTypes.has(target.type))) {
      compatible.fill = cs.patch.fill
    }
    state.updateElements([targetId], compatible)
    set({ copiedStyle: null, selectedIds: [targetId] })
    return true
  },
  clearCopiedStyle: () => set({ copiedStyle: null }),

  // ── v0.3.1: rulers & manual guides (per-page since v0.3.2) ─
  toggleRulers: () => set({ showRulers: !get().showRulers }),
  addManualGuide: (axis, position) => {
    const id = uid('guide')
    const pageId = get().pages[get().currentPage]?.id ?? ''
    set({ manualGuides: [...get().manualGuides, { id, axis, position: Math.round(position), pageId }] })
    return id
  },
  moveManualGuide: (id, position) => {
    set({
      manualGuides: get().manualGuides.map((g) => (g.id === id ? { ...g, position: Math.round(position) } : g)),
    })
  },
  removeManualGuide: (id) => set({ manualGuides: get().manualGuides.filter((g) => g.id !== id) }),
  clearManualGuides: () => {
    // clears only the current page's guides
    const pageId = get().pages[get().currentPage]?.id ?? ''
    set({ manualGuides: get().manualGuides.filter((g) => g.pageId !== pageId) })
  },

  // ── version history (server-backed; localStorage fallback) ─
  saveVersion: (label) => {
    const { designId, designName, width, height, pages, versions, readOnly } = get()
    if (!designId || readOnly) return
    const v: DesignVersion = {
      id: uid('ver'),
      label: label?.trim() || `Version ${versions.length + 1}`,
      at: Date.now(),
      name: designName,
      width,
      height,
      pages, // v0.7: immutable snapshot — reference shares structure, no deep clone
    }
    const next = [v, ...versions].slice(0, 30) // keep the 30 most recent
    set({ versions: next })
    persistVersions(designId, next)
    // server snapshot (best-effort; replaces the optimistic entry on success)
    fetch(`/api/designs/${designId}/versions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: v.label, name: designName, width, height, pages }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((saved: { id?: string } | null) => {
        if (!saved?.id) return
        set({ versions: [{ ...v, id: saved.id }, ...get().versions.filter((x) => x.id !== v.id)].slice(0, 30) })
        persistVersions(designId, get().versions)
      })
      .catch(() => { /* offline — local entry already stored */ })
  },
  /** v0.24 (D5): auto-snapshot before a destructive op. Same shape as
   *  saveVersion but: (a) the label names the incoming operation, (b)
   *  the snapshot is flagged `auto`, and (c) when the 30-slot list is
   *  full an OLD AUTO is evicted first — a manual snapshot is never
   *  dropped to make room for one. No network hop: these fire on
   *  hot paths (the op itself already saves), so the optimistic local
   *  entry is the record; restore works from it exactly like a manual
   *  snapshot. */
  autoVersion: (reason) => {
    const { designId, designName, width, height, pages, versions } = get()
    if (!designId) return
    // throttle: a repeated op of the same kind within 60 s refreshes
    // nothing — one protective snapshot is enough, and a user clicking
    // through five template previews must not evict five slots.
    const [head] = versions
    if (head?.auto && head.label === `Auto — before ${reason}` && Date.now() - head.at < 60_000) return
    const v: DesignVersion = {
      id: uid('ver'),
      label: `Auto — before ${reason}`,
      at: Date.now(),
      name: designName,
      width,
      height,
      pages, // immutable snapshot — reference shares structure, no deep clone
      auto: true,
    }
    let next = [v, ...versions]
    if (next.length > 30) {
      // preferential prune: drop the OLDEST auto (scanning from the
      // tail — the list is newest-first, and index 0 is the snapshot
      // we just made); if there is none, fall back to the plain
      // 30-most-recent cut (all-manual list, original behavior)
      const victim = findIndexRight(next.slice(1), (x) => x.auto === true)
      next = victim === -1 ? next.slice(0, 30) : next.filter((_, i) => i !== victim + 1)
    }
    set({ versions: next })
    persistVersions(designId, next)
  },
  restoreVersion: (id) => {
    if (get().readOnly || get().editingMode === 'viewing') return
    const v = get().versions.find((x) => x.id === id)
    if (!v) return
    get().pushHistory()
    const prevPages = get().pages
    const restored = stampPagesWithDiff(prevPages, cloneAllPages(v.pages), nowHlc())
    const { activePane, panePages, splitView, standbyDoc, designId } = get()
    const otherPane: 1 | 2 = activePane === 1 ? 2 : 1
    const isSameDeck = splitView && (!standbyDoc || standbyDoc.designId === designId)
    set({
      pages: restored, // detached + HLC-diff-stamped so post-snapshot elements never resurrect on merge
      width: v.width,
      height: v.height,
      designName: v.name,
      currentPage: 0,
      panePages: {
        ...panePages,
        [activePane]: 0,
        ...(isSameDeck ? { [otherPane]: Math.min(panePages[otherPane], Math.max(0, restored.length - 1)) } : {}),
      },
      selectedIds: [],
      pageSelected: false,
      dirty: true,
      version: get().version + 1,
    })
    emit({ kind: 'pages:replace', pages: restored, width: v.width, height: v.height })
  },
  deleteVersion: (id) => {
    if (get().readOnly) return
    const { designId, versions } = get()
    const next = versions.filter((v) => v.id !== id)
    set({ versions: next })
    if (designId) persistVersions(designId, next)
    // server snapshots have cuid ids; local ones use the ver_ prefix
    if (!id.startsWith('ver_')) {
      fetch(`/api/versions/${id}`, { method: 'DELETE' }).catch(() => {})
    }
  },

  // v0.3.1: image crop dialog
  openCrop: (id) => set({ cropTargetId: id }),
  closeCrop: () => set({ cropTargetId: null }),

  resizeDesign: (width, height) => {
    get().autoVersion('Magic Resize')
    get().pushHistory()
    const { pages, width: oldW, height: oldH } = get()
    // v0.4 magic resize: smart re-layout — elements scale & keep their relative
    // position instead of all being dumped in the centre
    const next = magicRelayoutPages(cloneAllPages(pages), oldW, oldH, width, height)
    set({ width, height, pages: next, selectedIds: [], zoom: 1, dirty: true, version: get().version + 1 })
    emit({ kind: 'pages:replace', pages: stampPages(next, nowHlc()), width, height })
  },

  // ── v0.4: magic translate ────────────────────────────
  translateTexts: (updates) => {
    if (!updates.length) return
    get().autoVersion('Translate')
    get().pushHistory()
    const { pages, version } = get()
    const map = new Map(updates.map((u) => [u.id, u.text]))
    const h = nowHlc()
    const applyTexts = (els: AnyElement[]): AnyElement[] =>
      els.map((el) => {
        if (el.type === 'group') return { ...el, children: applyTexts(el.children) }
        return map.has(el.id) ? ({ ...el, text: map.get(el.id)!, _m: h } as AnyElement) : el
      })
    const next = pages.map((p) => ({ ...p, elements: applyTexts(p.elements) }))
    set({ pages: next, version: version + 1, dirty: true })
    emit({ kind: 'pages:replace', pages: next })
  },

  // ── v0.5: magic layers insertion ────────────────────
  addElementsBulk: (els) => {
    if (!els.length || get().readOnly) return
    get().pushHistory()
    const { pages, currentPage } = get()
    const next = editPage(pages, currentPage)
    const stamped = els.map((e) => ({ ...clone(e), _m: nowHlc() }) as AnyElement)
    next[currentPage].elements = [...next[currentPage].elements, ...stamped]
    set({ pages: next, selectedIds: stamped.map((e) => e.id), dirty: true, version: get().version + 1 })
    emit({ kind: 'elements:add', pageId: next[currentPage].id, elements: stamped })
  },
  replaceCurrentPage: (page, opts) => {
    const reason = opts?.autoVersionReason === undefined ? 'Magic Layers' : opts.autoVersionReason
    if (reason) get().autoVersion(reason)
    if (!opts?.skipHistory) get().pushHistory()
    const { pages, currentPage } = get()
    const next = [...pages]
    next[currentPage] = clonePage(page)
    set({ pages: next, selectedIds: [], dirty: true, version: get().version + 1 })
    emit({ kind: 'page:replace', pageId: page.id, page: stampPage(clonePage(page), nowHlc()) })
  },
  appendPage: (page) => {
    if (get().readOnly || get().editingMode === 'viewing') return
    get().pushHistory()
    const { pages, activePane, panePages } = get()
    const nextIdx = pages.length
    const next = refreshDeckSlideNumbers([...pages, clonePage(page)])
    set({
      pages: next,
      currentPage: nextIdx,
      panePages: { ...panePages, [activePane]: nextIdx },
      selectedIds: [],
      dirty: true,
      version: get().version + 1,
    })
    emit({ kind: 'page:add', page })
  },

  setPanel: (p) => set({ panel: get().panel === p ? null : p }),

  // ── v0.5: comments mode ─────────────────
  toggleComments: () => set({ commentsOpen: !get().commentsOpen, panel: null }),
  setCommentsOpen: (open) => set({ commentsOpen: open }),

  // ── v0.5: animations ─────────────────
  toggleAnimate: () => set({ animateOpen: !get().animateOpen }),
  setAnimateOpen: (open) => set({ animateOpen: open }),
  setElementAnimation: (ids, animation, live) => {
    if (!ids.length || get().readOnly) return
    if (!live) get().pushHistory()
    const { pages, currentPage, version } = get()
    const h = nowHlc()
    // an element keeps its place in the play order; a new one goes last
    let last = Math.max(-1, ...animationSchedule(pages[currentPage]).items.map(({ el }) => el.animation?.order ?? pages[currentPage].elements.indexOf(el)))
    const next = pages.map((p, i) =>
      i !== currentPage
        ? p
        : {
            ...p,
            elements: p.elements.map((e, at) =>
              ids.includes(e.id)
                ? ({ ...e, animation: animation ? { ...animation, order: e.animation ? e.animation.order ?? at : ++last } : undefined, _m: h } as AnyElement)
                : e
            ),
          }
    )
    set({ pages: next, dirty: true, version: version + 1 })
    emit({
      kind: 'page:replace',
      pageId: next[currentPage].id,
      page: next[currentPage],
    })
  },
  patchElementAnimation: (ids, patch, live) => {
    if (!ids.length || get().readOnly) return
    const { pages, currentPage, version } = get()
    const cur = pages[currentPage]
    if (!cur) return
    const idSet = new Set(ids)
    const hasTarget = cur.elements.some((e) => idSet.has(e.id) && e.animation)
    if (!hasTarget) return
    if (!live) get().pushHistory()
    const h = nowHlc()
    const next = pages.map((p, i) =>
      i !== currentPage
        ? p
        : {
            ...p,
            elements: p.elements.map((e) =>
              idSet.has(e.id) && e.animation
                ? ({ ...e, animation: { ...e.animation, ...patch }, _m: h } as AnyElement)
                : e
            ),
          }
    )
    set({ pages: next, dirty: true, version: version + 1 })
    emit({
      kind: 'page:replace',
      pageId: next[currentPage].id,
      page: next[currentPage],
    })
  },
  setPageTransition: (transition, { live = false, allPages = false } = {}) => {
    if (get().readOnly) return
    if (!live) get().pushHistory()
    const { pages, currentPage, version } = get()
    const h = nowHlc()
    const next = pages.map((p, i) => (!allPages && i !== currentPage ? p : { ...p, transition: transition ?? undefined, _pm: h }))
    set({ pages: next, dirty: true, version: version + 1 })
    next.forEach((page, i) => {
      if (page !== pages[i]) emit({ kind: 'page:replace', pageId: page.id, page })
    })
  },
  setAnimationOrder: (orderedIds) => {
    if (get().readOnly) return
    get().pushHistory()
    const { pages, currentPage, version } = get()
    const h = nowHlc()
    const next = pages.map((p, i) =>
      i !== currentPage
        ? p
        : {
            ...p,
            elements: p.elements.map((e) =>
              e.animation && orderedIds.includes(e.id)
                ? ({ ...e, animation: { ...e.animation, order: orderedIds.indexOf(e.id) }, _m: h } as AnyElement)
                : e
            ),
          }
    )
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'page:replace', pageId: next[currentPage].id, page: next[currentPage] })
  },
  magicAnimateCurrentPage: (speed = 'medium') => {
    if (get().readOnly) return
    get().pushHistory()
    const { pages, currentPage, height, version } = get()
    const next = pages.map((p, i) => (i !== currentPage ? p : magicAnimatePage(p, height, speed, get().width)))
    const animated = next[currentPage]
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'page:replace', pageId: animated.id, page: stampPage(animated, nowHlc()) })
  },
  applyMotionPreset: (preset, { speed = 'medium', allPages = false, withLoops = true } = {}) => {
    if (get().readOnly) return
    get().pushHistory()
    const { pages, currentPage, width, height, version } = get()
    const h = nowHlc()
    const next = pages.map((p, i) =>
      !allPages && i !== currentPage
        ? p
        : applyMotionPreset(p, preset, p.width ?? width, p.height ?? height, { speed, withLoops })
    )
    set({ pages: next, dirty: true, version: version + 1 })
    next.forEach((page, i) => {
      if (page !== pages[i]) emit({ kind: 'page:replace', pageId: page.id, page: stampPage(page, h) })
    })
  },
  autoStaggerCurrentPage: (stepSec, trigger) => {
    if (get().readOnly) return
    const { pages, currentPage, version } = get()
    const page = pages[currentPage]
    if (!page) return
    const { items } = animationSchedule(page)
    if (!items.length) return
    get().pushHistory()
    const h = nowHlc()
    const patchMap = new Map<string, ElementAnimation>()
    items.forEach(({ el }, idx) => {
      const a = el.animation as ElementAnimation
      patchMap.set(el.id, {
        ...a,
        order: idx,
        trigger: trigger && idx > 0 ? trigger : undefined,
        delay: trigger === 'click' ? 0 : Number((idx * Math.max(0, stepSec)).toFixed(2)),
      })
    })
    const next = pages.map((p, i) =>
      i !== currentPage
        ? p
        : {
            ...p,
            elements: p.elements.map((e) =>
              patchMap.has(e.id) ? ({ ...e, animation: patchMap.get(e.id), _m: h } as AnyElement) : e
            ),
          }
    )
    set({ pages: next, dirty: true, version: version + 1 })
    emit({ kind: 'page:replace', pageId: next[currentPage].id, page: next[currentPage] })
  },
  clearPageAnimations: (allPages = false) => {
    if (get().readOnly) return
    get().pushHistory()
    const { pages, currentPage, version } = get()
    const h = nowHlc()
    const next = pages.map((p, i) => (!allPages && i !== currentPage ? p : clearPageAnimations(p)))
    set({ pages: next, dirty: true, version: version + 1 })
    next.forEach((page, i) => {
      if (page !== pages[i]) emit({ kind: 'page:replace', pageId: page.id, page: stampPage(page, h) })
    })
  },

  // ── v0.5: collaboration runtime state ─────────
  setCollaborators: (list) => {
    const prev = get().collaborators
    if (prev.length === 0 && list.length === 0) return
    if (
      prev.length === list.length &&
      prev.every((p, i) => {
        const n = list[i]
        return (
          p.id === n.id &&
          p.name === n.name &&
          p.color === n.color &&
          p.cursor?.page === n.cursor?.page &&
          p.cursor?.x === n.cursor?.x &&
          p.cursor?.y === n.cursor?.y
        )
      })
    ) {
      return
    }
    set({ collaborators: list })
  },
  setCollabStatus: (s) => set({ collabStatus: s }),
  setBaseUpdatedAt: (t) => set({ baseUpdatedAt: t }),
  applyRemoteOp: (event) => {
    const payload = event.payload as Record<string, unknown> | null
    if (!payload) return
    const { pages, version } = get()

    // v0.10: absorb the event's HLC into the local clock (causality moves
    // forward), then read it as this event's write-stamp.
    const evHlc = eventHlc(event)
    if (evHlc) getClock().observe(evHlc)

    const findPage = (pageId: unknown): number => pages.findIndex((p) => p.id === pageId)

    // v0.7: immutable update — only the touched page gets a new object;
    // untouched pages/elements keep identity so memoized nodes skip re-render.
    const mapPage = (pageId: unknown, fn: (page: PageData) => PageData): PageData[] => {
      const i = findPage(pageId)
      if (i < 0) return pages
      return pages.map((p, k) => (k === i ? fn(p) : p))
    }

    let next = pages

    switch (event.kind) {
      case 'elements:update': {
        const ids = (payload.ids as string[]) ?? []
        const patch = (payload.patch as Record<string, unknown>) ?? {}
        // v0.10 LWW gate: the write-stamp travels in the patch (_m) or, for
        // server-stamped legacy events, at the payload root (_h). Apply only
        // to elements whose current stamp is strictly older. No stamp at all
        // = pre-v0.10 event → legacy passthrough (today's behaviour).
        const stamp = (typeof patch._m === 'string' && patch._m) || evHlc
        const gate = (el: AnyElement): boolean => !stamp || !el._m || stamp > el._m
        next = mapPage(payload.pageId, (page) => ({
          ...page,
          elements: page.elements.map((e) =>
            ids.includes(e.id) && gate(e) ? ({ ...e, ...patch, ...(stamp ? { _m: stamp } : {}) } as AnyElement) : e,
          ),
        }))
        break
      }
      case 'element:add': {
        const el = payload.element as AnyElement | undefined
        if (el?.id) {
          const stampedEl = { ...el, _m: el._m ?? evHlc } as AnyElement
          next = mapPage(payload.pageId, (page) => {
            const existing = page.elements.find((e) => e.id === el.id)
            if (!existing) {
              // re-add clears any tombstone that is older than this write
              const tombs = { ...(page.tombstones ?? {}) }
              let mutated = false
              for (const [id, h] of Object.entries(tombs)) {
                if (id === el.id && (!stampedEl._m || stampedEl._m > h)) {
                  delete tombs[id]
                  mutated = true
                }
              }
              return {
                ...page,
                elements: [...page.elements, clone(stampedEl)],
                ...(mutated ? { tombstones: tombs } : {}),
              }
            }
            // exists: a newer re-add replaces it; an older one is stale
            if (stampedEl._m && existing._m && stampedEl._m <= existing._m) return page
            return {
              ...page,
              elements: page.elements.map((e) => (e.id === el.id ? clone(stampedEl) : e)),
            }
          })
        }
        break
      }
      case 'elements:add': {
        const els = (payload.elements as AnyElement[]) ?? []
        if (els.length) {
          next = mapPage(payload.pageId, (page) => {
            const known = new Map(page.elements.map((e) => [e.id, e]))
            const tombs = { ...(page.tombstones ?? {}) }
            let tombsChanged = false
            const additions: AnyElement[] = []
            const replacements = new Map<string, AnyElement>()
            for (const raw of els) {
              if (!raw?.id) continue
              const el = { ...raw, _m: raw._m ?? evHlc } as AnyElement
              const existing = known.get(raw.id)
              if (!existing) {
                const t = tombs[raw.id]
                if (t && el._m && el._m <= t) continue // tombstone newer — stays deleted
                if (t && el._m) {
                  delete tombs[raw.id]
                  tombsChanged = true
                }
                additions.push(clone(el))
              } else if (!el._m || !existing._m || el._m > existing._m) {
                replacements.set(raw.id, clone(el))
              }
            }
            if (!additions.length && !replacements.size) return page
            return {
              ...page,
              elements: [
                ...page.elements.map((e) => replacements.get(e.id) ?? e),
                ...additions,
              ],
              ...(tombsChanged ? { tombstones: tombs } : {}),
            }
          })
        }
        break
      }
      case 'element:delete': {
        const ids = new Set((payload.ids as string[]) ?? [])
        next = mapPage(payload.pageId, (page) => {
          const tombs = { ...(page.tombstones ?? {}) }
          let changed = false
          for (const id of ids) {
            if (!evHlc) continue // legacy event — no stamp, no tombstone
            const prev = tombs[id]
            if (!prev || evHlc > prev) {
              tombs[id] = evHlc
              changed = true
            }
          }
          // a delete only removes elements it is NOT older than (a stale
          // offline delete must not kill a newer re-add)
          const survivors = page.elements.filter((e) => {
            if (!ids.has(e.id)) return true
            return !!(evHlc && e._m && evHlc < e._m)
          })
          if (!changed && survivors.length === page.elements.length) return page
          return { ...page, elements: survivors, tombstones: tombs }
        })
        break
      }
      case 'elements:reorder': {
        const orderedIds = (payload.orderedIds as string[]) ?? []
        next = mapPage(payload.pageId, (page) => {
          const byId = new Map(page.elements.map((e) => [e.id, e]))
          const ordered = orderedIds.map((id) => byId.get(id)).filter((e): e is AnyElement => !!e)
          const rest = page.elements.filter((e) => !orderedIds.includes(e.id))
          return { ...page, elements: [...rest, ...ordered] }
        })
        break
      }
      case 'page:add': {
        const page = clone(payload.page as PageData)
        if (page?.id && !pages.some((p) => p.id === page.id)) {
          const afterIdx = payload.afterId ? findPage(payload.afterId) : -1
          next = [...pages]
          next.splice(afterIdx >= 0 ? afterIdx + 1 : next.length, 0, page)
        }
        break
      }
      case 'page:delete': {
        if (pages.length > 1) {
          const i = findPage(payload.pageId)
          if (i >= 0) next = pages.filter((_, k) => k !== i)
        }
        break
      }
      case 'page:background': {
        next = mapPage(payload.pageId, (page) =>
          !evHlc || !page._pm || evHlc > page._pm
            ? { ...page, background: clone(payload.background as Background), _pm: evHlc ?? page._pm }
            : page,
        )
        break
      }
      case 'page:replace': {
        const page = clone(payload.page as PageData)
        if (page?.id) {
          const i = findPage(page.id)
          if (i < 0) {
            next = [...pages, page]
          } else {
            // v0.10: merge per element by stamp instead of blind replace —
            // same rule as the server's divergent-PUT merge (merge.ts)
            const merged = mergePages([pages[i]], [page])[0]
            next = pages.map((p, k) => (k === i ? merged : p))
          }
        }
        break
      }
      case 'pages:replace': {
        const replaced = clone((payload.pages as PageData[]) ?? [])
        if (replaced.length) {
          // v0.10: full-replace ops are stamped broadcasts — merge them per
          // element/page by stamp so concurrent newer local edits survive
          // (identical rule to the server-side PUT merge → convergence).
          next = mergePages(pages, replaced)
          const currentPage = Math.min(get().currentPage, next.length - 1)
          const { activePane, panePages } = get()
          const survivingIds = new Set((next[currentPage]?.elements ?? []).map((e) => e.id))
          const keptSelected = get().selectedIds.filter((id) => survivingIds.has(id))
          set({
            pages: next,
            currentPage,
            panePages: {
              1: Math.min(panePages[1], next.length - 1),
              2: Math.min(panePages[2], next.length - 1),
              [activePane]: currentPage,
            },
            selectedIds: keptSelected,
            version: version + 1,
          })
          const w = Number(payload.width)
          const h = Number(payload.height)
          if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) set({ width: w, height: h })
          return
        }
        break
      }
      case 'design:rename': {
        const name = String(payload.name ?? '').slice(0, 80)
        if (name) set({ designName: name })
        return
      }
      default:
        return // unknown op — ignore (forward/backward compatibility)
    }

    // Skip no-op LWW updates so unchanged remote ops don't bump version or trigger autosave
    if (next === pages) return
    const currentPage = Math.min(get().currentPage, next.length - 1)
    const { activePane, panePages } = get()
    const survivingIds = new Set((next[currentPage]?.elements ?? []).map((e) => e.id))
    const keptSelected = get().selectedIds.filter((id) => survivingIds.has(id))
    set({
      pages: next,
      currentPage,
      panePages: {
        1: Math.min(panePages[1], next.length - 1),
        2: Math.min(panePages[2], next.length - 1),
        [activePane]: currentPage,
      },
      selectedIds: keptSelected,
      version: version + 1,
    })
  },

  markSaving: () => set({ saving: true }),
  markSaved: (edited) =>
    set({
      saving: false,
      dirty: edited,
      savedAt: Date.now(),
      ...(edited ? {} : { offlineRestored: false }),
    }),
}))

// ── selectors ────────────────────────────────────────────────

export function currentPageData(s: Pick<EditorState, 'pages' | 'currentPage'>): PageData {
  return s.pages[Math.min(s.currentPage, s.pages.length - 1)] ?? s.pages[0]
}

export function selectedElements(s: Pick<EditorState, 'pages' | 'currentPage' | 'selectedIds'>): AnyElement[] {
  const cur = currentPageData(s)
  return cur ? cur.elements.filter((e) => s.selectedIds.includes(e.id)) : []
}

// ── v0.3.1: version persistence (localStorage, per design) ──

const VERSIONS_KEY = (designId: string) => `naixte-versions-${designId}`
const VERSIONS_LIMIT_JSON = 4.5 * 1024 * 1024 // ~4.5 MB safety budget

function loadVersions(designId: string): DesignVersion[] {
  try {
    const raw = localStorage.getItem(VERSIONS_KEY(designId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as DesignVersion[]) : []
  } catch {
    return []
  }
}

/** v0.24 (D5): last index matching pred — the versions list is newest-
 *  first, so the LAST auto is the OLDEST one, the eviction candidate. */
function findIndexRight<T>(list: T[], pred: (x: T) => boolean): number {
  for (let i = list.length - 1; i >= 0; i--) if (pred(list[i])) return i
  return -1
}

function persistVersions(designId: string, versions: DesignVersion[]) {
  try {
    // guard against quota errors: drop oldest versions until we fit
    let list = versions
    while (list.length > 1) {
      try {
        localStorage.setItem(VERSIONS_KEY(designId), JSON.stringify(list))
        return
      } catch {
        list = list.slice(0, -1)
      }
    }
    localStorage.setItem(VERSIONS_KEY(designId), JSON.stringify(list))
  } catch {
    /* localStorage unavailable (private mode) — versions stay in memory */
  }
}

/** drop stored versions above the size budget (called after big saves) */
export function pruneVersionsIfNeeded(designId: string) {
  try {
    const raw = localStorage.getItem(VERSIONS_KEY(designId))
    if (raw && raw.length > VERSIONS_LIMIT_JSON) {
      const list = (JSON.parse(raw) as DesignVersion[]).slice(0, -1)
      persistVersions(designId, list)
    }
  } catch {
    /* ignore */
  }
}

// ── Brand Kit style restyle & shuffle helpers ────────────────

const BRAND_SHAPE_TYPES = new Set(['rect', 'ellipse', 'triangle', 'star', 'polygon', 'path'])

function parseHexRgb(color: string): [number, number, number] | null {
  const m = color.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return null
  const raw = m[1]
  const hex = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)]
}

function brandColorDistance(a: string, b: string): number {
  const rgb1 = parseHexRgb(a)
  const rgb2 = parseHexRgb(b)
  if (!rgb1 || !rgb2) return Number.POSITIVE_INFINITY
  return (rgb1[0] - rgb2[0]) ** 2 + (rgb1[1] - rgb2[1]) ** 2 + (rgb1[2] - rgb2[2]) ** 2
}

/** True if color has meaningful chroma (so white/off-white slide backgrounds stay crisp). */
function isChromaticHex(color: string): boolean {
  const rgb = parseHexRgb(color)
  if (!rgb) return false
  const max = Math.max(rgb[0], rgb[1], rgb[2])
  const min = Math.min(rgb[0], rgb[1], rgb[2])
  // Pure/near-white stays untouched; dark backgrounds or saturated fills participate
  if (min > 235) return false
  return max - min > 18 || max < 90
}

function nearestBrandHex(color: string, palette: string[]): string {
  let best = palette[0]
  let bestDist = brandColorDistance(color, best)
  for (let i = 1; i < palette.length; i++) {
    const d = brandColorDistance(color, palette[i])
    if (d < bestDist) {
      bestDist = d
      best = palette[i]
    }
  }
  return best
}

function shiftBrandHex(color: string, palette: string[]): string {
  const exactIdx = palette.findIndex((c) => c.toLowerCase() === color.toLowerCase())
  if (exactIdx >= 0) return palette[(exactIdx + 1) % palette.length]
  let bestIdx = 0
  let bestDist = brandColorDistance(color, palette[0])
  for (let i = 1; i < palette.length; i++) {
    const d = brandColorDistance(color, palette[i])
    if (d < bestDist) {
      bestDist = d
      bestIdx = i
    }
  }
  return palette[(bestIdx + 1) % palette.length]
}

function applyBrandToElement(
  el: AnyElement,
  brand: BrandKit,
  h: string
): { el: AnyElement; changed: boolean; recoloured: number; refonted: number } {
  const colors = brand.colors.filter((c) => parseHexRgb(c) !== null)
  if (el.type === 'group') {
    let anyChanged = false
    let recoloured = 0
    let refonted = 0
    const children = el.children.map((child) => {
      const r = applyBrandToElement(child, brand, h)
      if (r.changed) {
        anyChanged = true
        recoloured += r.recoloured
        refonted += r.refonted
        return r.el
      }
      return child
    })
    return anyChanged
      ? { el: { ...el, children, _m: h } as AnyElement, changed: true, recoloured, refonted }
      : { el, changed: false, recoloured: 0, refonted: 0 }
  }

  let recoloured = 0
  let refonted = 0
  const patch: Record<string, unknown> = {}

  if (el.type === 'text') {
    if (colors.length && parseHexRgb(el.fill)) {
      const next = nearestBrandHex(el.fill, colors)
      if (next.toLowerCase() !== el.fill.toLowerCase()) {
        patch.fill = next
        recoloured += 1
      }
    }
    const family = el.fontSize >= 36 ? brand.headingFont : brand.bodyFont
    if (family && family !== el.fontFamily) {
      patch.fontFamily = family
      refonted += 1
    }
  } else if (BRAND_SHAPE_TYPES.has(el.type)) {
    const shape = el as { fill?: string; stroke?: string; fontFamily?: string }
    if (colors.length && shape.fill && shape.fill !== 'transparent' && parseHexRgb(shape.fill)) {
      const next = nearestBrandHex(shape.fill, colors)
      if (next.toLowerCase() !== shape.fill.toLowerCase()) {
        patch.fill = next
        recoloured += 1
      }
    }
    if (colors.length && shape.stroke && shape.stroke !== 'transparent' && parseHexRgb(shape.stroke)) {
      const next = nearestBrandHex(shape.stroke, colors)
      if (next.toLowerCase() !== shape.stroke.toLowerCase()) {
        patch.stroke = next
        recoloured += 1
      }
    }
    if (shape.fontFamily && brand.bodyFont && shape.fontFamily !== brand.bodyFont) {
      patch.fontFamily = brand.bodyFont
      refonted += 1
    }
  } else if (el.type === 'line' || el.type === 'stroke') {
    const strokeVal = (el as { stroke?: string }).stroke
    if (colors.length && strokeVal && parseHexRgb(strokeVal)) {
      const next = nearestBrandHex(strokeVal, colors)
      if (next.toLowerCase() !== strokeVal.toLowerCase()) {
        patch.stroke = next
        recoloured += 1
      }
    }
  } else if (el.type === 'table') {
    if (colors.length) {
      const currentHeader = el.headerFill ?? colors[0]
      const nextHeader = nearestBrandHex(currentHeader, colors)
      if (nextHeader.toLowerCase() !== (el.headerFill ?? '').toLowerCase()) {
        patch.headerFill = nextHeader
        if (el.cells.slice(0, el.cols).some((c) => c.fill)) {
          patch.cells = el.cells.map((c, idx) => (idx < el.cols ? { ...c, fill: undefined } : c))
        }
        recoloured += 1
      }
    }
    if (brand.bodyFont && el.fontFamily !== brand.bodyFont) {
      patch.fontFamily = brand.bodyFont
      refonted += 1
    }
  } else if (el.type === 'chart') {
    if (colors.length) {
      const nextSeries = el.series.map((s, idx) => ({ ...s, color: colors[idx % colors.length] }))
      const seriesChanged = nextSeries.some((s, idx) => s.color.toLowerCase() !== (el.series[idx]?.color ?? '').toLowerCase())
      if (seriesChanged) {
        patch.series = nextSeries
        recoloured += 1
      }
      if (el.kind === 'donut' && el.labels.length > 0) {
        patch.sliceColors = el.labels.map((_, idx) => colors[idx % colors.length])
        if (!seriesChanged) recoloured += 1
      }
    }
  }

  if (!Object.keys(patch).length) return { el, changed: false, recoloured: 0, refonted: 0 }
  return { el: { ...el, ...patch, _m: h } as AnyElement, changed: true, recoloured, refonted }
}

function shuffleElementBrandColors(
  el: AnyElement,
  palette: string[],
  h: string
): { el: AnyElement; changed: boolean; count: number } {
  if (el.type === 'group') {
    let count = 0
    const children = el.children.map((child) => {
      const r = shuffleElementBrandColors(child, palette, h)
      if (r.changed) {
        count += r.count
        return r.el
      }
      return child
    })
    return count ? { el: { ...el, children, _m: h } as AnyElement, changed: true, count } : { el, changed: false, count: 0 }
  }

  const patch: Record<string, unknown> = {}
  let count = 0

  if (el.type === 'text') {
    if (parseHexRgb(el.fill)) {
      const next = shiftBrandHex(el.fill, palette)
      if (next.toLowerCase() !== el.fill.toLowerCase()) {
        patch.fill = next
        count += 1
      }
    }
  } else if (BRAND_SHAPE_TYPES.has(el.type)) {
    const shape = el as { fill?: string; stroke?: string }
    if (shape.fill && shape.fill !== 'transparent' && parseHexRgb(shape.fill)) {
      const next = shiftBrandHex(shape.fill, palette)
      if (next.toLowerCase() !== shape.fill.toLowerCase()) {
        patch.fill = next
        count += 1
      }
    }
    if (shape.stroke && shape.stroke !== 'transparent' && parseHexRgb(shape.stroke)) {
      const next = shiftBrandHex(shape.stroke, palette)
      if (next.toLowerCase() !== shape.stroke.toLowerCase()) {
        patch.stroke = next
        count += 1
      }
    }
  } else if (el.type === 'line' || el.type === 'stroke') {
    const strokeVal = (el as { stroke?: string }).stroke
    if (strokeVal && parseHexRgb(strokeVal)) {
      const next = shiftBrandHex(strokeVal, palette)
      if (next.toLowerCase() !== strokeVal.toLowerCase()) {
        patch.stroke = next
        count += 1
      }
    }
  } else if (el.type === 'table') {
    const cur = el.headerFill ?? palette[0]
    const next = shiftBrandHex(cur, palette)
    if (next.toLowerCase() !== (el.headerFill ?? '').toLowerCase()) {
      patch.headerFill = next
      if (el.cells.slice(0, el.cols).some((c) => c.fill)) {
        patch.cells = el.cells.map((c, idx) => (idx < el.cols ? { ...c, fill: undefined } : c))
      }
      count += 1
    }
  } else if (el.type === 'chart') {
    const nextSeries = el.series.map((s) => ({ ...s, color: shiftBrandHex(s.color, palette) }))
    patch.series = nextSeries
    if (el.kind === 'donut' && el.labels.length > 0) {
      const prevSlices = el.sliceColors?.length ? el.sliceColors : el.labels.map((_, idx) => palette[idx % palette.length])
      patch.sliceColors = prevSlices.map((c) => shiftBrandHex(c, palette))
    }
    count += 1
  }

  if (!count) return { el, changed: false, count: 0 }
  return { el: { ...el, ...patch, _m: h } as AnyElement, changed: true, count }
}
