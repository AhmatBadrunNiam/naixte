'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type Konva from 'konva'
import { Circle, Group, Image as KonvaImage, Layer, Line, Rect, Stage, Text as KonvaText, Transformer } from 'react-konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import { useEditorStore, currentPageData } from '@/store/editor-store'
import { gradientProps, computeSnap, clamp, pageSize, type GuideLine } from '@/lib/editor-utils'
import { canvasBridge } from './canvas-bridge'
import { CanvasSinkProvider, type CanvasActionSink } from './canvas-sink'
import { ElementNode } from './element-node'
import { useLoadedImage } from './use-loaded-image'
import { Rulers } from './rulers'
import type { AnyElement, GroupElement, LineElement, ShapeElement, TextElement } from '@/lib/types'
import { createStrokeElement } from '@/lib/types'
import {
  connectorEndpoints,
  getElementAnchors,
  isConnectableElement,
  nearestAnchor,
  resolveConnectorGeometry,
  toSmartPatch,
  type AnchorPoint,
} from '@/lib/connectors'
import { combinedBounds, isFullContainMarquee, selectMarqueeIds } from '@/lib/marquee'
import { computeMeasurementRedlines, computePowerClipImageRect, computePowerClipTransformPatch, computeSpacingBadges, isPowerClipShape, type SpacingBadge } from '@/lib/canva-power-ops'
import { CanvasContextMenu, type ContextMenuState } from './context-menu'
import { CollabOverlay } from './CollabOverlay'
import { CommentPins } from './CommentPins'
import { CanvasLiveAnimOverlay } from './CanvasLiveAnimOverlay'
import { getActiveCollabSession } from '@/hooks/use-collab'
import {
  IDENTITY,
  LOOPING_EMPHASIS_KINDS,
  animateElementAt,
  isEmphasis,
} from '@/lib/animations'
import { animationBox, applyAnimationState, type AnimationBox } from '@/lib/animation-node'
import { playSfx } from '@/lib/sfx'
import { tableGeometry } from '@/lib/v06-geometry'
import {
  applyStyleToRange,
  LINK_COLOR,
  normalizeSpans,
  reconcileSpans,
  styleStateInRange,
  type RangeStyleState,
  type SpanStylePatch,
} from '@/lib/rich-text'
import type { TextSpan } from '@/lib/types'
import { Bold, Check, CopyPlus, Crop, FlipHorizontal2, FlipVertical2, ImagePlus, Italic, Link2, Lock, LockOpen, MoreHorizontal, RotateCcw, Strikethrough, Trash2, Underline, X } from 'lucide-react'

/** canva-measured tokens */
const GUIDE_COLOR = '#9954FF' // rgb(153,84,255) — measured 2026-09-03
const SELECTION_COLOR = '#7630D7' // rgb(118,48,215) — measured

export default function CanvasStage({ pane }: { pane?: 1 | 2 } = {}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Konva.Stage | null>(null)
  const layerRef = useRef<Konva.Layer | null>(null)
  const trRef = useRef<Konva.Transformer | null>(null)
  const nodesRef = useRef<Map<string, Konva.Node>>(new Map())

  const splitView = useEditorStore((s) => s.splitView)
  const activePane = useEditorStore((s) => s.activePane)
  const standbyDoc = useEditorStore((s) => s.standbyDoc)
  const panePages = useEditorStore((s) => s.panePages)
  const paneZooms = useEditorStore((s) => s.paneZooms)
  const mainDesignId = useEditorStore((s) => s.designId)
  const mainPages = useEditorStore((s) => s.pages)
  const mainCurrentPage = useEditorStore((s) => s.currentPage)
  const mainWidth = useEditorStore((s) => s.width)
  const mainHeight = useEditorStore((s) => s.height)
  const mainZoom = useEditorStore((s) => s.zoom)
  const storeSetZoom = useEditorStore((s) => s.setZoom)
  const setZoomForPane = useEditorStore((s) => s.setZoomForPane)
  const setViewport = useEditorStore((s) => s.setViewport)
  const clearSelection = useEditorStore((s) => s.clearSelection)
  const setSelection = useEditorStore((s) => s.setSelection)
  const setPageSelected = useEditorStore((s) => s.setPageSelected)
  const selectToggle = useEditorStore((s) => s.selectToggle)
  const mainSelectedIds = useEditorStore((s) => s.selectedIds)
  const mainPageSelected = useEditorStore((s) => s.pageSelected)

  const isStandbyOtherFile = Boolean(
    pane &&
      splitView &&
      pane !== activePane &&
      standbyDoc &&
      standbyDoc.designId &&
      standbyDoc.designId !== mainDesignId
  )
  const isFocusedPane = !pane || !splitView || activePane === pane
  const isFocusedPaneRef = useRef(isFocusedPane)
  useEffect(() => {
    isFocusedPaneRef.current = isFocusedPane
  }, [isFocusedPane])
  const editTargetRef = useRef<{ designId: string | null; pageIndex: number } | null>(null)

  const pages = isStandbyOtherFile && standbyDoc ? standbyDoc.pages : mainPages
  const currentPage =
    isStandbyOtherFile && standbyDoc
      ? Math.max(0, Math.min(standbyDoc.currentPage, Math.max(0, standbyDoc.pages.length - 1)))
      : pane && splitView
        ? Math.max(0, Math.min(panePages[pane] ?? mainCurrentPage, Math.max(0, mainPages.length - 1)))
        : mainCurrentPage
  const width = isStandbyOtherFile && standbyDoc ? standbyDoc.width : mainWidth
  const height = isStandbyOtherFile && standbyDoc ? standbyDoc.height : mainHeight
  const zoom = pane && splitView ? (paneZooms[pane] ?? mainZoom) : mainZoom
  const selectedIds = isFocusedPane ? mainSelectedIds : []
  const pageSelected = isFocusedPane ? mainPageSelected : false

  const setZoom = useCallback(
    (z: number) => {
      if (pane && splitView) setZoomForPane(pane, z)
      else storeSetZoom(z)
    },
    [pane, splitView, setZoomForPane, storeSetZoom]
  )

  const ensurePaneFocused = useCallback(() => {
    if (!pane) return
    const st = useEditorStore.getState()
    if (st.splitView && st.activePane !== pane) {
      st.switchActivePane(pane)
    }
  }, [pane])

  const paneSink = useMemo<CanvasActionSink>(
    () => ({
      getSelectedIds: () => {
        const st = useEditorStore.getState()
        if (pane && st.splitView && st.activePane !== pane) return []
        return st.selectedIds
      },
      setSelection: (ids) => {
        ensurePaneFocused()
        useEditorStore.getState().setSelection(ids)
      },
      selectToggle: (id) => {
        ensurePaneFocused()
        useEditorStore.getState().selectToggle(id)
      },
      pushHistory: () => {
        ensurePaneFocused()
        useEditorStore.getState().pushHistory()
      },
      updateElementsLive: (ids, patch) => {
        ensurePaneFocused()
        useEditorStore.getState().updateElementsLive(ids, patch)
      },
      duplicateElementsForAltDrag: (ids) => {
        ensurePaneFocused()
        return useEditorStore.getState().duplicateElementsForAltDrag(ids)
      },
      hasCopiedStyle: () => Boolean(useEditorStore.getState().copiedStyle),
      applyCopiedStyleTo: (targetId) => {
        ensurePaneFocused()
        useEditorStore.getState().applyCopiedStyleTo(targetId)
      },
    }),
    [pane, ensurePaneFocused]
  )
  const tool = useEditorStore((s) => s.tool)
  const copiedStyle = useEditorStore((s) => s.copiedStyle)
  const drawBrush = useEditorStore((s) => s.drawBrush)
  const drawColor = useEditorStore((s) => s.drawColor)
  const drawSize = useEditorStore((s) => s.drawSize)
  const drawOpacity = useEditorStore((s) => s.drawOpacity)
  const showMargins = useEditorStore((s) => s.showMargins)
  const showBleed = useEditorStore((s) => s.showBleed)
  const editingMode = useEditorStore((s) => s.editingMode)
  // v0.3.1: rulers & manual guides (v0.3.2: per-page)
  const showRulers = useEditorStore((s) => s.showRulers)
  const allGuides = useEditorStore((s) => s.manualGuides)
  const currentPageId = pages[currentPage]?.id
  const manualGuides = useMemo(
    () => allGuides.filter((g) => g.pageId === currentPageId),
    [allGuides, currentPageId]
  )
  const addManualGuide = useEditorStore((s) => s.addManualGuide)
  const moveManualGuide = useEditorStore((s) => s.moveManualGuide)
  const removeManualGuide = useEditorStore((s) => s.removeManualGuide)
  // v0.5: collaboration
  const collaborators = useEditorStore((s) => s.collaborators)
  // v0.5: comments mode
  const commentsOpen = useEditorStore((s) => s.commentsOpen)
  const editingGroupId = useEditorStore((s) => s.editingGroupId)
  const setEditingGroupId = useEditorStore((s) => s.setEditingGroupId)
  const updateGroupChild = useEditorStore((s) => s.updateGroupChild)
  const setPageLocked = useEditorStore((s) => s.setPageLocked)
  const powerClipShapeId = useEditorStore((s) => s.powerClipShapeId)
  const setPowerClipShapeId = useEditorStore((s) => s.setPowerClipShapeId)
  const setShapePowerClip = useEditorStore((s) => s.setShapePowerClip)
  const setPanel = useEditorStore((s) => s.setPanel)
  const openCrop = useEditorStore((s) => s.openCrop)
  const canvasAnimPlayback = useEditorStore((s) => s.canvasAnimPlayback)
  const stopCanvasAnimation = useEditorStore((s) => s.stopCanvasAnimation)
  const isElementAnimating = isFocusedPane && canvasAnimPlayback?.mode === 'elements'
  const powerClipDragRef = useRef<{ startX: number; startY: number; baseOffX: number; baseOffY: number } | null>(null)
  const pcNodeRef = useRef<Konva.Group | null>(null)
  const pcTrRef = useRef<Konva.Transformer | null>(null)

  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 })
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [guides, setGuides] = useState<GuideLine[]>([])
  const [spacingBadges, setSpacingBadges] = useState<SpacingBadge[]>([])
  const [activeGroupChildId, setActiveGroupChildId] = useState<string | null>(null)

  // Konva measures text once, with whatever font is ready at that moment.
  // When a webfont settles, remount the elements so wrapping and alignment
  // are measured again (a plain redraw keeps the fallback font's widths).
  // `loadingdone` also covers the preloaded families the loader never
  // broadcasts; it fires for panel previews too, hence the family filter.
  const [fontEpoch, setFontEpoch] = useState(0)
  useEffect(() => {
    const remeasure = () => setFontEpoch((n) => n + 1)
    const onLoadingDone = (e: FontFaceSetLoadEvent) => {
      const used = JSON.stringify(currentPageData(useEditorStore.getState()).elements)
      if (e.fontfaces.some((f) => used.includes(f.family.replace(/["']/g, '')))) remeasure()
    }
    window.addEventListener('naixte:fonts-loaded', remeasure)
    document.fonts.addEventListener('loadingdone', onLoadingDone)
    return () => {
      window.removeEventListener('naixte:fonts-loaded', remeasure)
      document.fonts.removeEventListener('loadingdone', onLoadingDone)
    }
  }, [])
  /** v0.7: mirror of `guides` & `spacingBadges` for cheap equality checks during drag */
  const guidesRef = useRef<GuideLine[]>([])
  const spacingBadgesRef = useRef<SpacingBadge[]>([])
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  /** inline label editing on a shape or connector (double-click) */
  const [editingShapeId, setEditingShapeId] = useState<string | null>(null)
  /** active smart-connector endpoint drag & snap indicator */
  const [draggingHandle, setDraggingHandle] = useState<'start' | 'end' | null>(null)
  const [snapAnchor, setSnapAnchor] = useState<AnchorPoint | null>(null)
  /** Canva-style hover focus outline — stores exact live Konva node dims so hover box === clicked Transformer box */
  const [hoveredMeta, setHoveredMeta] = useState<{ id: string; w?: number; h?: number } | null>(null)
  const hoveredIdRef = useRef<string | null>(null)
  /** Measured rendered sizes for selected text nodes (matches Transformer tightly instead of stale JSON height) */
  const [measuredSizes, setMeasuredSizes] = useState<Record<string, { w: number; h: number }>>({})
  /** Right-click hold/drag grab state (starts marquee even on top of crowded objects) */
  const [rightGrabReady, setRightGrabReady] = useState(false)
  const rightPressRef = useRef<{
    clientX: number
    clientY: number
    pagePt: { x: number; y: number }
    timer: number | null
    active: boolean
  } | null>(null)
  useEffect(() => {
    return () => {
      if (rightPressRef.current?.timer) {
        window.clearTimeout(rightPressRef.current.timer)
        rightPressRef.current.timer = null
      }
    }
  }, [])
  const suppressContextMenuUntilRef = useRef(0)
  const marqueeStartedOnPageBgRef = useRef(false)
  /** v0.6: table cell being edited via the overlay ({ id, row, col }) */
  const [editingCell, setEditingCell] = useState<{ id: string; row: number; col: number } | null>(null)
  const [editValue, setEditValue] = useState('')
  /** v0.15 (R1): rich text — spans for the element being edited (null = flat) */
  const [editSpans, setEditSpans] = useState<TextSpan[] | null>(null)
  /** toolbar chip state for the CURRENT textarea selection */
  const [selState, setSelState] = useState<RangeStyleState | null>(null)
  /** true while the textarea has a NON-collapsed selection (drives the
   *  toolbar buttons' disabled state) */
  const [hasSelRange, setHasSelRange] = useState(false)
  /** link popover */
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkDraft, setLinkDraft] = useState('')
  /** live mirror of {value, spans} — the onChange diff needs the PREVIOUS
   *  value synchronously, and commit must read the freshest spans */
  const textEditRef = useRef<{ value: string; spans: TextSpan[] | null }>({ value: '', spans: null })
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null)
  /** freehand draft: [x0,y0,x1,y1,…] in page coords */
  const [draft, setDraft] = useState<number[] | null>(null)
  /** marquee draft in PAGE coords */
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null)
  /** v0.3.1: guide being pulled out of a ruler (page coords) */
  const [draftGuide, setDraftGuide] = useState<{ axis: 'x' | 'y'; position: number } | null>(null)
  const drawingRef = useRef(false)
  const erasingRef = useRef<{ active: boolean; pushedHistory: boolean }>({ active: false, pushedHistory: false })
  const marqueeRef = useRef(false)
  /** v0.11.7 (F5): latest marquee rect for the window-level gesture
   * listeners — lets mouseup select OUTSIDE any setState updater.
   * (Store writes inside updaters run during render and trigger React's
   * "Cannot update a component while rendering a different component".) */
  const marqueeShapeRef = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const spaceRef = useRef(false)
  const [altHeld, setAltHeld] = useState(false)

  const page = currentPageData({ pages, currentPage })
  const pageLocked = page.locked === true
  const storeReadOnly = useEditorStore((s) => s.readOnly)
  const paneReadOnly = isStandbyOtherFile ? Boolean(standbyDoc?.readOnly) : storeReadOnly
  const interactive = !paneReadOnly && editingMode === 'editing' && tool === 'select' && !commentsOpen && !pageLocked

  const userZoomedRef = useRef(false)
  const prevZoomRef = useRef(zoom)
  const prevPanRef = useRef(pan)
  const prevContainerRef = useRef({ w: 0, h: 0 })
  const panGestureRef = useRef<{ active: boolean; startX: number; startY: number; baseX: number; baseY: number } | null>(null)
  const pinchRef = useRef<{ dist: number; zoom: number; mid: { x: number; y: number }; pan: { x: number; y: number } } | null>(null)
  // v0.18 (Wave 3): grid overlay prefs + per-page size override
  const showGrid = useEditorStore((s) => s.showGrid)
  const gridSize = useEditorStore((s) => s.gridSize)
  const { width: pw, height: ph } = useMemo(() => pageSize(page, width, height), [page, width, height])
  // v0.18 (Wave 3): the grid lines (page px) — memoised so typing doesn't rebuild
  const gridLines = useMemo(() => {
    if (!showGrid) return []
    const lines: Array<{ x1: number; y1: number; x2: number; y2: number }> = []
    for (let x = gridSize; x < pw; x += gridSize) lines.push({ x1: x, y1: 0, x2: x, y2: ph })
    for (let y = gridSize; y < ph; y += gridSize) lines.push({ x1: 0, y1: y, x2: pw, y2: y })
    return lines
  }, [showGrid, gridSize, pw, ph])

  // ── container size ─────────────────────────────────────────
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const syncSize = (w: number, h: number) => {
      const nw = Math.round(w)
      const nh = Math.round(h)
      setContainerSize((prev) => (prev.w === nw && prev.h === nh ? prev : { w: nw, h: nh }))
      // Keep Konva canvas layers synced with browser zoom / DPR changes
      const stage = stageRef.current
      if (stage) {
        const dpr = window.devicePixelRatio || 1
        stage.getLayers().forEach((l) => {
          if (Math.abs(l.getCanvas().getPixelRatio() - dpr) > 0.01) {
            l.getCanvas().setPixelRatio(dpr)
          }
          l.clip(null)
        })
      }
    }
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect
      syncSize(r.width, r.height)
    })
    ro.observe(el)
    const onWinResize = () => {
      const r = el.getBoundingClientRect()
      syncSize(r.width, r.height)
    }
    window.addEventListener('resize', onWinResize)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', onWinResize)
    }
  }, [])

  // report viewport size to the store (zoom menu "Fit") — only for focused pane
  useEffect(() => {
    if (isFocusedPane) setViewport({ width: containerSize.w, height: containerSize.h })
  }, [containerSize, setViewport, isFocusedPane])

  // ── space (pan) & alt (Figma/Canva distance redlines) tracking ──
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inField = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (e.code === 'Space') {
        if (inField) return
        spaceRef.current = true
        containerRef.current?.style.setProperty('cursor', 'grab')
      } else if (e.key === 'Alt' && !inField) {
        setAltHeld(true)
      }
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceRef.current = false
        if (!panGestureRef.current?.active) containerRef.current?.style.setProperty('cursor', 'default')
      } else if (e.key === 'Alt') {
        setAltHeld(false)
      }
    }
    const onBlur = () => {
      spaceRef.current = false
      setAltHeld(false)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  // ── fit to screen ──────────────────────────────────────────
  const fitToScreen = useCallback(() => {
    if (containerSize.w < 50 || containerSize.h < 50) return
    const pad = showRulers ? 128 : 100
    const z = Math.min((containerSize.w - pad) / pw, (containerSize.h - pad) / ph, 1.5)
    const clamped = Math.max(0.05, z)
    setZoom(clamped)
    prevZoomRef.current = clamped
    const centered = {
      x: (containerSize.w - pw * clamped) / 2,
      y: (containerSize.h - ph * clamped) / 2,
    }
    prevPanRef.current = centered
    setPan(centered)
    userZoomedRef.current = false
  }, [containerSize, pw, ph, setZoom, showRulers])

  // Re-fit smoothly whenever Split View toggles open/closed
  useEffect(() => {
    userZoomedRef.current = false
  }, [splitView])

  // fit on mount & on design size change & on resize (if user hasn't zoomed);
  // when already zoomed, shift pan by half the container delta so opening/closing
  // side panels keeps the zoomed slide centered cleanly inside the full viewport.
  useLayoutEffect(() => {
    const prev = prevContainerRef.current
    prevContainerRef.current = containerSize
    if (containerSize.w < 50) return
    if (userZoomedRef.current) {
      if (prev.w > 50 && prev.h > 50 && (prev.w !== containerSize.w || prev.h !== containerSize.h)) {
        const dx = (containerSize.w - prev.w) / 2
        const dy = (containerSize.h - prev.h) / 2
        setPan((p) => {
          const next = { x: p.x + dx, y: p.y + dy }
          prevPanRef.current = next
          if (isFocusedPaneRef.current) canvasBridge.pan = next
          return next
        })
      }
      return
    }
    fitToScreen()
  }, [containerSize, pw, ph, splitView, fitToScreen])

  // ── bridge registration ────────────────────────────────────
  useEffect(() => {
    canvasBridge.paneFitters[pane ?? 1] = fitToScreen
    if (!isFocusedPane) {
      return () => {
        delete canvasBridge.paneFitters[pane ?? 1]
      }
    }
    canvasBridge.stage = stageRef.current
    canvasBridge.layer = layerRef.current
    canvasBridge.pageWidth = pw
    canvasBridge.pageHeight = ph
    canvasBridge.fitToScreen = fitToScreen
    return () => {
      delete canvasBridge.paneFitters[pane ?? 1]
      if (canvasBridge.stage === stageRef.current) {
        canvasBridge.stage = null
        canvasBridge.layer = null
        canvasBridge.fitToScreen = null
      }
    }
  }, [pw, ph, fitToScreen, isFocusedPane, pane])

  // keep bridge pan/zoom fresh for focused pane
  useEffect(() => {
    if (!isFocusedPane) return
    canvasBridge.zoom = zoom
    canvasBridge.pan = pan
    prevPanRef.current = pan
  }, [zoom, pan, isFocusedPane])

  // ── zoom change anchoring (buttons / keyboard) ─────────────
  useEffect(() => {
    const prevZoom = prevZoomRef.current
    const prevPan = prevPanRef.current
    prevZoomRef.current = zoom
    if (prevZoom === zoom) return
    userZoomedRef.current = true
    if (containerSize.w < 50) return
    // keep the page point under the viewport center stationary
    const cx = containerSize.w / 2
    const cy = containerSize.h / 2
    const pagePt = { x: (cx - prevPan.x) / prevZoom, y: (cy - prevPan.y) / prevZoom }
    const next = { x: cx - pagePt.x * zoom, y: cy - pagePt.y * zoom }
    prevPanRef.current = next
    setPan(next)
    if (isFocusedPaneRef.current) canvasBridge.pan = next
  }, [zoom])

  // ── transformer sync ───────────────────────────────────────
  const refreshTransformer = useCallback(() => {
    const tr = trRef.current
    if (!tr || tr.isTransforming()) return
    // Hide box Transformer while inside CorelDRAW PowerClip image pan/zoom mode
    if (powerClipShapeId) {
      tr.nodes([])
      tr.getLayer()?.batchDraw()
      return
    }
    // A single selected line uses interactive endpoint/bend handles instead of the box Transformer
    if (selectedIds.length === 1) {
      const only = page.elements.find((e) => e.id === selectedIds[0])
      if (only && only.type === 'line' && !only.locked) {
        tr.nodes([])
        tr.getLayer()?.batchDraw()
        return
      }
    }
    const nodes = selectedIds.map((id) => nodesRef.current.get(id)).filter((n): n is Konva.Node => !!n)
    const unlocked = nodes.filter((n) => {
      const el = page.elements.find((e) => e.id === n.id())
      return el ? !el.locked : true
    })
    tr.nodes(unlocked)
    tr.getLayer()?.batchDraw()
  }, [selectedIds, page, powerClipShapeId])

  useEffect(() => {
    refreshTransformer()
    // Sync rendered sizes for selected text elements after Konva paints so multi-select boxes & quick-bar match Transformer height
    const raf = requestAnimationFrame(() => {
      const nextSizes: Record<string, { w: number; h: number }> = {}
      let hasAny = false
      for (const id of selectedIds) {
        const el = page.elements.find((e) => e.id === id)
        if (!el || el.type !== 'text') continue
        const node = nodesRef.current.get(id)
        if (!node) continue
        const rw = node.width()
        const rh = node.height()
        if (rw > 0 && rh > 0) {
          nextSizes[id] = { w: rw, h: rh }
          hasAny = true
        }
      }
      setMeasuredSizes((prev) => {
        const prevKeys = Object.keys(prev)
        const nextKeys = Object.keys(nextSizes)
        if (!hasAny && prevKeys.length === 0) return prev
        if (
          prevKeys.length === nextKeys.length &&
          nextKeys.every((k) => prev[k]?.w === nextSizes[k].w && prev[k]?.h === nextSizes[k].h)
        ) {
          return prev
        }
        return nextSizes
      })
    })
    if (isFocusedPane) {
      canvasBridge.refreshTransformer = refreshTransformer
    }
    return () => {
      cancelAnimationFrame(raf)
      if (canvasBridge.refreshTransformer === refreshTransformer) {
        canvasBridge.refreshTransformer = null
      }
    }
  }, [refreshTransformer, fontEpoch, selectedIds, page, isFocusedPane])

  // ── node registry ──────────────────────────────────────────
  const registerNode = useCallback((id: string, node: Konva.Node | null) => {
    if (node) nodesRef.current.set(id, node)
    else nodesRef.current.delete(id)
  }, [])

  // ── snapping during element drag ───────────────────────────
  const handleDragMoveNode = useCallback((id: string, node: Konva.Node) => {
    const state = useEditorStore.getState()
    const p = currentPageData(state)
    const el = p.elements.find((e) => e.id === id)
    if (!el) return
    const rect =
      el.type === 'ellipse' || el.type === 'star' || el.type === 'polygon'
        ? { x: node.x() - el.width / 2, y: node.y() - el.height / 2, width: el.width, height: el.height, rotation: el.rotation }
        : { x: node.x(), y: node.y(), width: el.width, height: el.height, rotation: el.rotation }
    // v0.18 (Wave 3): snap-to-grid — rounds the drag position to the grid
    // BEFORE element snapping, so element alignment still wins on top
    if (state.snapToGrid && state.gridSize >= 8) {
      const gs = state.gridSize
      const topLeft =
        el.type === 'ellipse' || el.type === 'star' || el.type === 'polygon'
          ? { x: node.x() - el.width / 2, y: node.y() - el.height / 2 }
          : { x: node.x(), y: node.y() }
      const snappedX = Math.round(topLeft.x / gs) * gs
      const snappedY = Math.round(topLeft.y / gs) * gs
      node.x(node.x() + (snappedX - topLeft.x))
      node.y(node.y() + (snappedY - topLeft.y))
      rect.x = snappedX
      rect.y = snappedY
    }
    const visibleOthers = p.elements.filter((e) => e.id !== id && e.visible)
    const others = visibleOthers.map((e) => ({
      x: e.x,
      y: e.y,
      width: e.width,
      height: e.height,
      rotation: e.rotation,
    }))
    // v0.3.1: manual guides act as snap targets (zero-size virtual edges)
    if (state.showRulers) {
      const pageId = p.id
      for (const g of state.manualGuides.filter((gg) => gg.pageId === pageId)) {
        others.push(
          g.axis === 'x'
            ? { x: g.position, y: 0, width: 0, height: 0, rotation: 0 }
            : { x: 0, y: g.position, width: 0, height: 0, rotation: 0 }
        )
      }
    }
    const { width: pageW, height: pageH } = pageSize(p, state.width, state.height)
    const { dx, dy, guides: g } = computeSnap(rect, others, { width: pageW, height: pageH })
    if (dx !== 0 || dy !== 0) {
      node.x(node.x() + dx)
      node.y(node.y() + dy)
    }
    // Feature 7: live Canva-style pixel distance badges — diff before setState so dragmove doesn't re-render CanvasStage every pixel
    const activeBox = {
      x: rect.x + dx,
      y: rect.y + dy,
      width: rect.width,
      height: rect.height,
    }
    const neighborBoxes = visibleOthers.map((e) => ({ x: e.x, y: e.y, width: e.width, height: e.height }))
    const nextBadges = computeSpacingBadges(activeBox, neighborBoxes)
    const prevBadges = spacingBadgesRef.current
    const sameBadges =
      prevBadges.length === nextBadges.length &&
      prevBadges.every(
        (b, i) =>
          b.axis === nextBadges[i].axis &&
          b.x1 === nextBadges[i].x1 &&
          b.y1 === nextBadges[i].y1 &&
          b.x2 === nextBadges[i].x2 &&
          b.y2 === nextBadges[i].y2 &&
          b.distance === nextBadges[i].distance
      )
    if (!sameBadges) {
      spacingBadgesRef.current = nextBadges
      setSpacingBadges(nextBadges)
    }
    // Live-follow bound connectors while dragging a connected shape
    const hasBound = p.elements.some(
      (e) => e.type === 'line' && (e.startBinding?.elementId === id || e.endBinding?.elementId === id)
    )
    if (hasBound) {
      const livePos =
        el.type === 'ellipse' || el.type === 'star' || el.type === 'polygon'
          ? { x: node.x() - el.width / 2, y: node.y() - el.height / 2 }
          : { x: node.x(), y: node.y() }
      state.updateElementsLive([id], livePos)
    }
    // v0.7: only re-render when the visible guides actually changed — a new
    // array with identical values used to re-render the whole canvas per frame.
    const prev = guidesRef.current
    const same =
      prev.length === g.length &&
      prev.every((pg, i) => pg.axis === g[i].axis && pg.position === g[i].position)
    if (!same) {
      guidesRef.current = g
      setGuides(g)
    }
  }, [])

  // v0.7: stable callback passed to the memoized ElementNodes — an inline
  // closure here would defeat React.memo on every canvas re-render.
  const handleDragEndNode = useCallback(() => {
    if (guidesRef.current.length) {
      guidesRef.current = []
      setGuides([])
    }
    if (spacingBadgesRef.current.length) {
      spacingBadgesRef.current = []
      setSpacingBadges([])
    }
  }, [])

  // ── Direct PowerPoint-style live element animation on the main Konva canvas ──
  useEffect(() => {
    if (!isFocusedPane || !canvasAnimPlayback || canvasAnimPlayback.mode !== 'elements') return
    const layer = layerRef.current
    if (!layer) return
    const st = useEditorStore.getState()
    const livePage = st.pages[st.currentPage]
    if (!livePage) return

    const idSet = new Set(canvasAnimPlayback.elementIds)
    const tracked: Array<{
      el: AnyElement
      wrapper: Konva.Group
      box: AnimationBox
      durationSec: number
    }> = []

    for (const el of livePage.elements) {
      if (!idSet.has(el.id) || !el.animation || el.animation.kind === 'none') continue
      const wrapper = layer.findOne<Konva.Group>(`#edit-anim-${el.id}`)
      if (!wrapper) continue
      const box = animationBox(wrapper)
      // Override delay=0 so clicking/choosing an element previews IMMEDIATELY like PowerPoint
      const previewEl: AnyElement = {
        ...el,
        animation: { ...el.animation, delay: 0 },
      }
      const isLoopKind = (LOOPING_EMPHASIS_KINDS as readonly string[]).includes(el.animation.kind)
      const baseDur = Math.max(0.15, el.animation.duration || 0.7)
      const durationSec = isLoopKind
        ? Math.min(2.2, Math.max(1.4, baseDur * 1.4))
        : el.animation.exit
          ? baseDur + 0.35
          : el.animation.loop
            ? baseDur + 1.3
            : isEmphasis(el.animation.kind)
              ? Math.max(0.9, baseDur)
              : baseDur + 0.2
      tracked.push({ el: previewEl, wrapper, box, durationSec })
    }

    if (!tracked.length) {
      stopCanvasAnimation()
      return
    }

    // Play SFX if first targeted element carries one
    const firstSfx = tracked[0]?.el.animation?.sfxId
    if (firstSfx) playSfx(firstSfx, 0.7)

    const maxDurationSec = Math.max(...tracked.map((t) => t.durationSec))
    let rafId = 0
    let stopped = false
    const startMs = performance.now()

    const resetWrappers = () => {
      for (const { wrapper, box } of tracked) {
        try {
          applyAnimationState(wrapper, IDENTITY, box)
          wrapper.setAttrs({
            x: 0,
            y: 0,
            offsetX: 0,
            offsetY: 0,
            scaleX: 1,
            scaleY: 1,
            skewX: 0,
            skewY: 0,
            rotation: 0,
            opacity: 1,
            clipX: undefined,
            clipY: undefined,
            clipWidth: undefined,
            clipHeight: undefined,
          })
        } catch {
          /* node destroyed on page switch */
        }
      }
      layer.batchDraw()
    }

    const tick = (now: number) => {
      if (stopped) return
      const elapsedSec = (now - startMs) / 1000
      if (elapsedSec >= maxDurationSec) {
        stopped = true
        resetWrappers()
        const cur = useEditorStore.getState().canvasAnimPlayback
        if (cur && cur.runId === canvasAnimPlayback.runId) {
          stopCanvasAnimation()
        }
        return
      }
      for (const { el, wrapper, box } of tracked) {
        const animState = animateElementAt(el, elapsedSec)
        applyAnimationState(wrapper, animState, box)
      }
      layer.batchDraw()
      rafId = window.requestAnimationFrame(tick)
    }

    // Apply frame 0 immediately so there is zero flash of resting frame
    for (const { el, wrapper, box } of tracked) {
      applyAnimationState(wrapper, animateElementAt(el, 0), box)
    }
    layer.batchDraw()
    rafId = window.requestAnimationFrame(tick)

    return () => {
      stopped = true
      if (rafId) window.cancelAnimationFrame(rafId)
      resetWrappers()
    }
  }, [isFocusedPane, canvasAnimPlayback, stopCanvasAnimation])

  // ── text editing ───────────────────────────────────────────
  const startEditText = useCallback((id: string, cell?: { row: number; col: number }) => {
    ensurePaneFocused()
    const state = useEditorStore.getState()
    const p = currentPageData(state)
    const el = p.elements.find((e) => e.id === id)
    if (!el || el.locked || p.locked) return
    editTargetRef.current = { designId: state.designId, pageIndex: state.currentPage }
    if (el.type === 'group') {
      // Feature 8: double-click Group enters inline Group Child Edit mode without ungrouping!
      state.setEditingGroupId(el.id)
      setActiveGroupChildId(el.children[0]?.id ?? null)
      return
    }
    if (cell && el.type === 'table') {
      // v0.6: table cell editing
      state.pushHistory()
      setEditingCell({ id, row: cell.row, col: cell.col })
      const tb = el as import('@/lib/types').TableElement
      setEditValue(tb.cells[cell.row * tb.cols + cell.col]?.text ?? '')
      return
    }
    if (
      el.type === 'rect' ||
      el.type === 'ellipse' ||
      el.type === 'triangle' ||
      el.type === 'star' ||
      el.type === 'polygon' ||
      el.type === 'path'
    ) {
      // CorelDRAW PowerClip: double-clicking a shape that holds a clipped image enters inner pan/zoom edit mode
      if ((el as ShapeElement).imageFill?.src) {
        state.setPowerClipShapeId(el.id)
        return
      }
      if (el.type === 'path') return
      state.pushHistory()
      setEditingShapeId(id)
      setEditValue((el as ShapeElement).text ?? '')
      return
    }
    if (el.type === 'line') {
      state.pushHistory()
      setEditingShapeId(id)
      setEditValue((el as LineElement).label ?? '')
      return
    }
    if (el.type !== 'text') return
    // if the text lives inside a group, edit via double-click is disabled for simplicity
    state.pushHistory()
    setEditingTextId(id)
    const startText = (el as TextElement).text
    const startSpans = normalizeSpans((el as TextElement).spans ?? null, startText)
    setEditValue(startText)
    setEditSpans(startSpans)
    textEditRef.current = { value: startText, spans: startSpans }
    setSelState(null)
    setHasSelRange(false)
    setLinkOpen(false)
  }, [ensurePaneFocused, setActiveGroupChildId, setEditValue, setEditSpans, setSelState, setHasSelRange, setLinkOpen, setEditingCell])

  const commitEditText = useCallback(async () => {
    const cellRef = editingCell
    const shapeId = editingShapeId
    const id = editingTextId
    const text = editValue
    const target = editTargetRef.current

    const resolveTargetPage = (state: ReturnType<typeof useEditorStore.getState>) => {
      if (target && state.designId === target.designId) {
        return state.pages[target.pageIndex] ?? currentPageData(state)
      }
      if (target && state.standbyDoc?.designId === target.designId) {
        return state.standbyDoc.pages[target.pageIndex] ?? null
      }
      return currentPageData(state)
    }

    const patchTargetElement = (elId: string, patch: Partial<Record<string, unknown>>) => {
      const state = useEditorStore.getState()
      if (!target || (state.designId === target.designId && state.currentPage === target.pageIndex)) {
        state.updateElementsLive([elId], patch)
        return
      }
      if (state.designId === target.designId) {
        state.updateElementsAt(target.pageIndex, [elId], patch)
        return
      }
      if (state.standbyDoc?.designId === target.designId) {
        const sb = state.standbyDoc
        const nextPages = sb.pages.map((pg, idx) =>
          idx !== target.pageIndex
            ? pg
            : {
                ...pg,
                elements: pg.elements.map((e) => (e.id === elId ? ({ ...e, ...patch } as typeof e) : e)),
              }
        )
        useEditorStore.setState({
          standbyDoc: { ...sb, pages: nextPages, dirty: true, version: sb.version + 1 },
        })
      }
    }

    if (shapeId) {
      setEditingShapeId(null)
      editTargetRef.current = null
      const state = useEditorStore.getState()
      const p = resolveTargetPage(state)
      const el = p?.elements.find((e) => e.id === shapeId)
      if (el?.type === 'line') {
        patchTargetElement(shapeId, { label: text.trim() || undefined })
      } else if (el) {
        patchTargetElement(shapeId, { text: text || undefined })
      }
      return
    }
    if (cellRef) {
      const { id: tid, row, col } = cellRef
      setEditingCell(null)
      editTargetRef.current = null
      const state = useEditorStore.getState()
      const p = resolveTargetPage(state)
      const el = p?.elements.find((e) => e.id === tid) as import('@/lib/types').TableElement | undefined
      if (el && el.type === 'table') {
        const cells = el.cells.map((c, i) => (i === row * el.cols + col ? { ...c, text } : c))
        patchTargetElement(tid, { cells })
      }
      return
    }
    if (!id) return
    setEditingTextId(null)
    setEditSpans(null)
    setSelState(null)
    setHasSelRange(false)
    setLinkOpen(false)
    editTargetRef.current = null
    const final = textEditRef.current
    patchTargetElement(id, { text: final.value, spans: final.spans })
    // sync measured height after the Konva text re-renders (only if same design & slide still focused)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const cur = useEditorStore.getState()
        if (target && (cur.designId !== target.designId || cur.currentPage !== target.pageIndex)) return
        const node = nodesRef.current.get(id)
        if (node) {
          cur.updateElementsLive([id], { height: node.height() })
        }
      })
    )
  }, [editingTextId, editingCell, editingShapeId, editValue, setEditSpans, setSelState, setHasSelRange, setLinkOpen, setEditingCell])

  // ── v0.5: local cursor broadcast (throttled inside the session) ─
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const onMove = (e: MouseEvent) => {
      // Only broadcast collaborator cursor from the actively focused Split pane!
      if (!isFocusedPaneRef.current) return
      const rect = container.getBoundingClientRect()
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return
      const px = (e.clientX - rect.left - pan.x) / zoom
      const py = (e.clientY - rect.top - pan.y) / zoom
      if (!Number.isFinite(px) || !Number.isFinite(py)) return
      const session = getActiveCollabSession()
      session?.sendCursor({
        page: useEditorStore.getState().currentPage,
        x: Math.max(-500, Math.min(px, 100000)),
        y: Math.max(-500, Math.min(py, 100000)),
        selection: useEditorStore.getState().selectedIds.slice(0, 50),
      })
    }
    container.addEventListener('mousemove', onMove)
    return () => container.removeEventListener('mousemove', onMove)
  }, [pan, zoom])

  // ── empty-area pan (space+drag / middle-mouse / touch) ─────
  const beginPan = (clientX: number, clientY: number) => {
    panGestureRef.current = { active: true, startX: clientX, startY: clientY, baseX: pan.x, baseY: pan.y }
    containerRef.current?.style.setProperty('cursor', 'grabbing')
  }
  const movePan = (clientX: number, clientY: number) => {
    const g = panGestureRef.current
    if (!g?.active) return
    const next = { x: g.baseX + (clientX - g.startX), y: g.baseY + (clientY - g.startY) }
    setPan(next)
    if (isFocusedPaneRef.current) canvasBridge.pan = next
  }
  const endPan = () => {
    panGestureRef.current = null
    containerRef.current?.style.setProperty('cursor', spaceRef.current ? 'grab' : 'default')
  }

  // ── marquee helpers (page coords) ──────────────────────────
  const pagePoint = (clientX: number, clientY: number) => {
    const container = containerRef.current?.getBoundingClientRect()
    if (!container) return null
    return {
      x: (clientX - container.left - pan.x) / zoom,
      y: (clientY - container.top - pan.y) / zoom,
    }
  }

  const selectInMarquee = (a: { x0: number; y0: number; x1: number; y1: number }, fromRightGrab = false) => {
    const w = Math.abs(a.x1 - a.x0), h = Math.abs(a.y1 - a.y0)
    if (w < 4 && h < 4) {
      if (fromRightGrab) return
      ensurePaneFocused()
      // Clicking directly on the paper background selects the page (Canva Edit/Replace bar);
      // clicking the outer workspace outside the paper deselects everything.
      if (marqueeStartedOnPageBgRef.current) {
        setPageSelected(true)
      } else {
        clearSelection()
      }
      return
    }
    ensurePaneFocused()
    const hits = selectMarqueeIds(page.elements, a)
    if (hits.length) setSelection(hits)
    else clearSelection()
  }

  // ── v0.3.1: pull a guide out of a ruler ──────────────────
  const guideDragging = draftGuide !== null
  useEffect(() => {
    if (!guideDragging) return
    // v0.11.7 (F5): the guide's axis is fixed for the whole drag; the
    // position is tracked locally so mouseup can commit the guide at EVENT
    // time — outside any setState updater (updaters run during render).
    const axis = draftGuide?.axis ?? 'x'
    let position = draftGuide?.position ?? 0
    const onMove = (e: MouseEvent) => {
      const pt = pagePoint(e.clientX, e.clientY)
      if (!pt) return
      position = axis === 'x' ? pt.x : pt.y
      setDraftGuide((d) => (d ? { ...d, position } : d))
    }
    const onUp = () => {
      setDraftGuide(null)
      const limit = axis === 'x' ? pw : ph
      if (position > -30 && position < limit + 30) addManualGuide(axis, position)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDraftGuide(null)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('keydown', onKey)
    }
  }, [guideDragging, pan, zoom, pw, ph, addManualGuide])

  const beginGuideFromRuler = (axis: 'x' | 'y', pagePos: number) => {
    ensurePaneFocused()
    if (editingMode !== 'editing' || tool !== 'select') return
    clearSelection()
    setDraftGuide({ axis, position: pagePos })
  }

  /** commit / delete a manually-dragged guide line */
  const commitGuideDrag = (g: { id: string; axis: 'x' | 'y'; position: number }, node: Konva.Node) => {
    if (g.axis === 'x') {
      const nx = node.x()
      node.x(g.position) // restore; state drives the final position
      if (nx < -40 || nx > pw + 40) removeManualGuide(g.id)
      else moveManualGuide(g.id, nx)
    } else {
      const ny = node.y()
      node.y(g.position)
      if (ny < -40 || ny > ph + 40) removeManualGuide(g.id)
      else moveManualGuide(g.id, ny)
    }
  }

  const handleStageMouseDown = (e: KonvaEventObject<MouseEvent>) => {
    ensurePaneFocused()
    // Cancel any live canvas animation immediately so user click/drag is never blocked
    if (useEditorStore.getState().canvasAnimPlayback) {
      useEditorStore.getState().stopCanvasAnimation()
    }
    // Read fresh store state AFTER ensurePaneFocused() swaps Split View panes!
    const liveSt = useEditorStore.getState()
    const liveEditingMode = liveSt.editingMode
    const livePageLocked = Boolean(liveSt.pages[liveSt.currentPage]?.locked)
    if (liveEditingMode !== 'editing') return
    // v0.5: comments mode — clicking the canvas drops a comment pin
    // (clicking an element anchors the pin to that element — canva behaviour)
    if (commentsOpen) {
      if (e.evt.button === 0) {
        const pt = pagePoint(e.evt.clientX, e.evt.clientY)
        if (pt) {
          // resolve the top-level element under the click (walk up from the target)
          let elementId: string | null = null
          let node: Konva.Node | null = e.target
          while (node && node.parent && node.parent !== layerRef.current) node = node.parent
          if (node && node !== stageRef.current && node.id()) elementId = node.id()
          window.dispatchEvent(new CustomEvent('naixte:comment-drop', { detail: { ...pt, elementId } }))
        }
      }
      return
    }
    if (tool === 'draw') {
      if (e.evt.button !== 0 || livePageLocked) return
      const stage = stageRef.current
      const pointer = stage?.getPointerPosition()
      if (!pointer) return
      const px = (pointer.x - pan.x) / zoom
      const py = (pointer.y - pan.y) / zoom
      drawingRef.current = true
      setDraft([px, py, px, py])
      return
    }
    if (tool === 'erase') {
      if (e.evt.button !== 0 || livePageLocked) return
      const pt = pagePoint(e.evt.clientX, e.evt.clientY)
      if (!pt) return
      erasingRef.current = { active: true, pushedHistory: false }
      eraseStrokesAt(pt.x, pt.y)
      return
    }
    // Right-click hold & drag ANYWHERE (even on top of crowded objects!) → marquee grab.
    // A quick right-click (<5px move) still opens the normal context menu.
    if (e.evt.button === 2 && tool === 'select') {
      const pt = pagePoint(e.evt.clientX, e.evt.clientY)
      if (pt) {
        if (rightPressRef.current?.timer) window.clearTimeout(rightPressRef.current.timer)
        const timer = window.setTimeout(() => {
          if (rightPressRef.current) setRightGrabReady(true)
        }, 180)
        rightPressRef.current = {
          clientX: e.evt.clientX,
          clientY: e.evt.clientY,
          pagePt: pt,
          timer,
          active: false,
        }
      }
      return
    }

    const target = e.target
    const onPageBg = target.name() === 'page-bg'
    const onEmpty = target === e.target.getStage() || onPageBg
    if (!onEmpty) return

    const middleButton = e.evt.button === 1
    if (middleButton || spaceRef.current) {
      clearSelection()
      beginPan(e.evt.clientX, e.evt.clientY)
      e.evt.preventDefault()
      return
    }

    if (e.evt.button === 0) {
      if (useEditorStore.getState().powerClipShapeId) {
        useEditorStore.getState().setPowerClipShapeId(null)
        return
      }
      if (useEditorStore.getState().copiedStyle) {
        useEditorStore.getState().clearCopiedStyle()
        return
      }
      // left button on empty area → marquee selection (or click paper to select page)
      const pt = pagePoint(e.evt.clientX, e.evt.clientY)
      if (!pt) return
      marqueeStartedOnPageBgRef.current = onPageBg
      marqueeRef.current = true
      const m = { x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y }
      marqueeShapeRef.current = m
      setMarquee(m)
    }
  }

  const handleStageTouchStart = (e: KonvaEventObject<TouchEvent>) => {
    ensurePaneFocused()
    if (editingMode !== 'editing' || tool !== 'select') return
    if (e.evt.touches.length === 2) {
      const [a, b] = [e.evt.touches[0], e.evt.touches[1]]
      const container = containerRef.current?.getBoundingClientRect()
      if (!container) return
      pinchRef.current = {
        dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        zoom,
        mid: { x: (a.clientX + b.clientX) / 2 - container.left, y: (a.clientY + b.clientY) / 2 - container.top },
        pan,
      }
      panGestureRef.current = null
      return
    }
    const target = e.target
    if (target === e.target.getStage() || target.name() === 'page-bg') {
      clearSelection()
      if (e.evt.touches[0]) beginPan(e.evt.touches[0].clientX, e.evt.touches[0].clientY)
    }
  }

  // window-level gesture listeners (pan + pinch + marquee + right-click grab)
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      // Promote right-button press to marquee grab once dragged >= 5px (works on top of any object!)
      const rp = rightPressRef.current
      if (rp && !rp.active) {
        if (Math.hypot(e.clientX - rp.clientX, e.clientY - rp.clientY) >= 5) {
          rp.active = true
          if (rp.timer) {
            window.clearTimeout(rp.timer)
            rp.timer = null
          }
          setRightGrabReady(true)
          const curPt = pagePoint(e.clientX, e.clientY)
          if (curPt) {
            marqueeStartedOnPageBgRef.current = false
            marqueeRef.current = true
            const m = { x0: rp.pagePt.x, y0: rp.pagePt.y, x1: curPt.x, y1: curPt.y }
            marqueeShapeRef.current = m
            setMarquee(m)
          }
          return
        }
      }
      if (marqueeRef.current) {
        const pt = pagePoint(e.clientX, e.clientY)
        if (pt) {
          const prev = marqueeShapeRef.current
          if (prev) {
            const next = { ...prev, x1: pt.x, y1: pt.y }
            marqueeShapeRef.current = next
            setMarquee(next)
          }
        }
        return
      }
      movePan(e.clientX, e.clientY)
    }
    const onUp = () => {
      const rp = rightPressRef.current
      let wasRightGrab = false
      if (rp) {
        if (rp.timer) window.clearTimeout(rp.timer)
        wasRightGrab = rp.active
        rightPressRef.current = null
        setRightGrabReady(false)
        if (wasRightGrab) {
          // Suppress the contextmenu event fired on right-button release
          suppressContextMenuUntilRef.current = performance.now() + 300
        }
      }
      if (marqueeRef.current) {
        marqueeRef.current = false
        // v0.11.7 (F5): select at event time, NOT inside the setMarquee
        // updater — updaters run during render, and the store write would
        // re-render other components mid-render (the F5 warning)
        const m = marqueeShapeRef.current
        marqueeShapeRef.current = null
        setMarquee(null)
        if (m) selectInMarquee(m, wasRightGrab)
        return
      }
      endPan()
    }
    const onTouchMove = (e: TouchEvent) => {
      const pinch = pinchRef.current
      if (pinch && e.touches.length === 2) {
        const [a, b] = [e.touches[0], e.touches[1]]
        const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
        const container = containerRef.current?.getBoundingClientRect()
        if (!container || pinch.dist <= 0) return
        const factor = dist / pinch.dist
        const nextZoom = clamp(pinch.zoom * factor, 0.05, 8)
        const pagePt = { x: (pinch.mid.x - pinch.pan.x) / pinch.zoom, y: (pinch.mid.y - pinch.pan.y) / pinch.zoom }
        const nextPan = { x: pinch.mid.x - pagePt.x * nextZoom, y: pinch.mid.y - pagePt.y * nextZoom }
        userZoomedRef.current = true
        prevZoomRef.current = nextZoom
        prevPanRef.current = nextPan
        setZoom(nextZoom)
        setPan(nextPan)
        if (e.cancelable) e.preventDefault()
        return
      }
      if (e.touches.length === 1) {
        movePan(e.touches[0].clientX, e.touches[0].clientY)
      }
    }
    const onTouchEnd = (e: TouchEvent) => {
      if (pinchRef.current && e.touches.length < 2) pinchRef.current = null
      if (e.touches.length === 0) endPan()
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('touchend', onTouchEnd)
    window.addEventListener('touchcancel', onTouchEnd)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [pan, zoom, page])

  // ── Canva-style hover outline tracking ─────────────────────
  const setHoveredIfChanged = useCallback((nextId: string | null, node?: Konva.Node | null) => {
    if (hoveredIdRef.current !== nextId) {
      hoveredIdRef.current = nextId
      if (!nextId) {
        setHoveredMeta(null)
      } else {
        const nw = node?.width() ?? 0
        const nh = node?.height() ?? 0
        setHoveredMeta({
          id: nextId,
          w: nw > 0 ? nw : undefined,
          h: nh > 0 ? nh : undefined,
        })
      }
    }
  }, [])

  const handleStageMouseMove = useCallback(
    (e: KonvaEventObject<MouseEvent>) => {
      if (!interactive || marqueeRef.current || panGestureRef.current?.active || drawingRef.current) {
        setHoveredIfChanged(null)
        return
      }
      const target = e.target.findAncestors('.cv-element', true).at(-1)
      const id = target?.id() || null
      setHoveredIfChanged(id, target)
    },
    [interactive, setHoveredIfChanged],
  )

  const handleStageMouseLeave = useCallback(() => {
    setHoveredIfChanged(null)
  }, [setHoveredIfChanged])

  // ── right-click context menu ───────────────────────────────
  const handleContextMenu = (e: KonvaEventObject<PointerEvent>) => {
    e.evt.preventDefault()
    if (performance.now() < suppressContextMenuUntilRef.current) return
    ensurePaneFocused()
    const liveSt = useEditorStore.getState()
    if (liveSt.editingMode !== 'editing') return
    const curSelected = liveSt.selectedIds
    const livePage = liveSt.pages[liveSt.currentPage] ?? page
    // composite elements (image, chart, group…) hit an inner shape: walk up to
    // the outermost element, since group children are cv-element nodes too
    const target = e.target.findAncestors('.cv-element', true).at(-1)
    if (target) {
      const id = target.id()
      if (id && !curSelected.includes(id)) setSelection([id])
      setCtxMenu({ x: e.evt.clientX, y: e.evt.clientY, kind: 'element' })
      return
    }
    // Right-clicking inside the active multi-selection / group bounding box
    // (or on the Transformer itself) keeps the selection intact!
    if (curSelected.length > 0) {
      const pt = pagePoint(e.evt.clientX, e.evt.clientY)
      const inTransformer = e.target.getClassName() === 'Transformer' || e.target.getParent()?.getClassName() === 'Transformer'
      const curBounds = combinedBounds(livePage.elements.filter((el) => curSelected.includes(el.id) && el.visible !== false))
      const inBounds =
        !!pt &&
        !!curBounds &&
        pt.x >= curBounds.minX &&
        pt.x <= curBounds.maxX &&
        pt.y >= curBounds.minY &&
        pt.y <= curBounds.maxY
      if (inTransformer || inBounds) {
        setCtxMenu({ x: e.evt.clientX, y: e.evt.clientY, kind: 'element' })
        return
      }
    }
    clearSelection()
    setCtxMenu({ x: e.evt.clientX, y: e.evt.clientY, kind: 'page' })
  }

  // ── wheel: ctrl/cmd = zoom, plain = pan ────────────────────
  const handleWheel = (e: KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault()
    const stage = stageRef.current
    if (!stage) return
    if (e.evt.ctrlKey || e.evt.metaKey) {
      const pointer = stage.getPointerPosition()
      if (!pointer) return
      const factor = e.evt.deltaY > 0 ? 0.95 : 1.05
      const nextZoom = clamp(zoom * factor, 0.05, 8)
      const pagePt = { x: (pointer.x - pan.x) / zoom, y: (pointer.y - pan.y) / zoom }
      const nextPan = { x: pointer.x - pagePt.x * nextZoom, y: pointer.y - pagePt.y * nextZoom }
      userZoomedRef.current = true
      prevZoomRef.current = nextZoom
      prevPanRef.current = nextPan
      setZoom(nextZoom)
      setPan(nextPan)
    } else {
      const nextPan = { x: pan.x - e.evt.deltaX, y: pan.y - e.evt.deltaY }
      userZoomedRef.current = true
      prevPanRef.current = nextPan
      setPan(nextPan)
    }
  }

  const eraseStrokesAt = useCallback((px: number, py: number) => {
    const st = useEditorStore.getState()
    const pg = st.pages[st.currentPage]
    if (!pg || pg.locked) return
    const hitIds: string[] = []
    for (const el of pg.elements) {
      if (el.type !== 'stroke' || !el.visible || el.locked) continue
      const hitRadius = Math.max(18, el.strokeWidth / 2 + 10)
      const pts = el.points
      // Transform pointer into the stroke's local (unrotated) coordinate frame
      const rad = -((el.rotation ?? 0) * Math.PI) / 180
      const cos = Math.cos(rad)
      const sin = Math.sin(rad)
      const rdx = px - el.x
      const rdy = py - el.y
      const lpx = rdx * cos - rdy * sin
      const lpy = rdx * sin + rdy * cos
      let hit = false
      for (let i = 0; i + 1 < pts.length; i += 2) {
        const x1 = pts[i]
        const y1 = pts[i + 1]
        if (Math.hypot(lpx - x1, lpy - y1) <= hitRadius) {
          hit = true
          break
        }
        if (i + 3 < pts.length) {
          const x2 = pts[i + 2]
          const y2 = pts[i + 3]
          const dx = x2 - x1
          const dy = y2 - y1
          const lenSq = dx * dx + dy * dy
          const t = lenSq > 0 ? Math.max(0, Math.min(1, ((lpx - x1) * dx + (lpy - y1) * dy) / lenSq)) : 0
          if (Math.hypot(lpx - (x1 + t * dx), lpy - (y1 + t * dy)) <= hitRadius) {
            hit = true
            break
          }
        }
      }
      if (hit) hitIds.push(el.id)
    }
    if (hitIds.length > 0) {
      if (!erasingRef.current.pushedHistory) {
        st.pushHistory()
        erasingRef.current.pushedHistory = true
      }
      const hitSet = new Set(hitIds)
      st.replaceCurrentPage(
        { ...pg, elements: pg.elements.filter((item) => !hitSet.has(item.id)) },
        { skipHistory: true, autoVersionReason: false },
      )
    }
  }, [])

  // Window-level eraser listeners — cleaned up automatically on unmount, blur, or tool switch
  useEffect(() => {
    if (tool !== 'erase') {
      erasingRef.current = { active: false, pushedHistory: false }
      return
    }
    const onEraseMove = (ev: MouseEvent) => {
      if (!erasingRef.current.active) return
      const rect = containerRef.current?.getBoundingClientRect()
      if (!rect) return
      const px = (ev.clientX - rect.left - pan.x) / zoom
      const py = (ev.clientY - rect.top - pan.y) / zoom
      eraseStrokesAt(px, py)
    }
    const onEraseEnd = () => {
      erasingRef.current = { active: false, pushedHistory: false }
    }
    window.addEventListener('mousemove', onEraseMove)
    window.addEventListener('mouseup', onEraseEnd)
    window.addEventListener('blur', onEraseEnd)
    return () => {
      erasingRef.current = { active: false, pushedHistory: false }
      window.removeEventListener('mousemove', onEraseMove)
      window.removeEventListener('mouseup', onEraseEnd)
      window.removeEventListener('blur', onEraseEnd)
    }
  }, [tool, pan, zoom, eraseStrokesAt])

  // ── freehand drawing (window-level so strokes continue off-element) ────
  useEffect(() => {
    if (!drawingRef.current && draft === null) return
    // v0.11.7 (F5): local mirror of the stroke-so-far — mouseup commits the
    // element from it at event time, OUTSIDE the setDraft updater (updaters
    // run during render; the store write re-rendered other components
    // mid-render → "Cannot update a component while rendering …").
    let points = draft
    const onMove = (e: MouseEvent) => {
      if (!drawingRef.current) return
      const stage = stageRef.current
      const container = containerRef.current?.getBoundingClientRect()
      if (!stage || !container) return
      const px = (e.clientX - container.left - pan.x) / zoom
      const py = (e.clientY - container.top - pan.y) / zoom
      points = points ? [...points, px, py] : [px, py, px, py]
      setDraft(points)
    }
    const commit = () => {
      if (!drawingRef.current) return
      drawingRef.current = false
      const d = points
      setDraft(null)
      if (d && d.length >= 6) {
        const minX = Math.min(...d.filter((_, i) => i % 2 === 0))
        const minY = Math.min(...d.filter((_, i) => i % 2 === 1))
        const rel = d.map((v, i) => (i % 2 === 0 ? v - minX : v - minY))
        useEditorStore.getState().addElement(
          createStrokeElement({
            x: Math.round(minX),
            y: Math.round(minY),
            points: rel.map((v) => Math.round(v)),
            stroke: drawColor,
            strokeWidth: drawSize,
            opacity: drawOpacity,
            lineCap: drawBrush === 'highlighter' ? 'square' : 'round',
          })
        )
      }
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', commit)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', commit)
    }
  }, [draft, pan, zoom, drawBrush, drawColor, drawSize, drawOpacity])

  // ── render ─────────────────────────────────────────────────
  const bg = page.background
  const bgImage = useLoadedImage(bg.type === 'image' ? bg.src : undefined)
  const bgProps =
    bg.type === 'gradient'
      ? gradientProps(bg.from, bg.to, bg.angle, pw, ph)
      : bg.type === 'image'
        ? { fill: bg.fallbackColor ?? '#FFFFFF' }
        : { fill: bg.color }

  const editingText = editingTextId ? (page.elements.find((e) => e.id === editingTextId) as TextElement | undefined) : undefined
  const editingShapeEl = editingShapeId ? page.elements.find((e) => e.id === editingShapeId) : undefined
  const shapeEditStyle: React.CSSProperties | null = editingShapeEl
    ? (() => {
        if (editingShapeEl.type === 'line') {
          const g = resolveConnectorGeometry(editingShapeEl)
          const mx = editingShapeEl.x + g.mid.x
          const my = editingShapeEl.y + g.mid.y
          const fs = editingShapeEl.labelSize ?? 16
          const bw = Math.max(110, 140) * zoom
          const bh = Math.max(28, (fs + 12) * zoom)
          return {
            left: pan.x + mx * zoom - bw / 2,
            top: pan.y + my * zoom - bh / 2,
            width: bw,
            height: bh,
            fontSize: fs * zoom,
            fontFamily: 'Poppins',
            fontWeight: 700,
            color: editingShapeEl.labelColor ?? editingShapeEl.stroke,
            background: 'rgba(255,255,255,0.96)',
            textAlign: 'center' as const,
            lineHeight: 1.2,
            borderRadius: 6,
            padding: '2px 6px',
          }
        }
        const s = editingShapeEl as ShapeElement
        const pad = Math.max(6, Math.min(s.width, s.height) * 0.08)
        const fs = s.fontSize ?? Math.max(14, Math.min(28, Math.round(Math.min(s.width, s.height) * 0.22)))
        return {
          left: pan.x + (s.x + pad) * zoom,
          top: pan.y + (s.y + pad) * zoom,
          width: Math.max(24, (s.width - pad * 2) * zoom),
          height: Math.max(24, (s.height - pad * 2) * zoom),
          transform: s.rotation ? `rotate(${s.rotation}deg)` : undefined,
          fontSize: fs * zoom,
          fontFamily: s.fontFamily ?? 'Poppins',
          fontWeight: s.bold ? 700 : 400,
          color: s.textColor ?? '#1F2226',
          background: 'transparent',
          textAlign: 'center' as const,
          lineHeight: 1.2,
          padding: 4,
        }
      })()
    : null

  const selectedLine = useMemo(() => {
    if (!interactive || selectedIds.length !== 1) return null
    const el = page.elements.find((e) => e.id === selectedIds[0])
    return el && el.type === 'line' && !el.locked ? el : null
  }, [interactive, selectedIds, page.elements])
  const selectedLineGeom = useMemo(() => (selectedLine ? resolveConnectorGeometry(selectedLine) : null), [selectedLine])
  const handleFixedPtRef = useRef<{ x: number; y: number } | null>(null)

  // Selected elements & combined visual bounds for multi-select / group indicators
  const selectedEls = useMemo(() => {
    if (!interactive || !selectedIds.length) return [] as AnyElement[]
    const idSet = new Set(selectedIds)
    return page.elements.filter((e) => idSet.has(e.id) && e.visible !== false)
  }, [interactive, selectedIds, page.elements])

  const selectedGroup = useMemo(
    () => (selectedEls.length === 1 && selectedEls[0].type === 'group' ? (selectedEls[0] as GroupElement) : null),
    [selectedEls],
  )

  const selectionBounds = useMemo(() => {
    const adjusted = selectedEls.map((el) => {
      if (el.type === 'text' && measuredSizes[el.id]) {
        return { ...el, width: measuredSizes[el.id].w, height: measuredSizes[el.id].h }
      }
      return el
    })
    return combinedBounds(adjusted)
  }, [selectedEls, measuredSizes])

  const hoveredEl = useMemo(() => {
    const hid = hoveredMeta?.id
    if (!interactive || !hid || selectedIds.includes(hid)) return null
    return page.elements.find((e) => e.id === hid && e.visible !== false) ?? null
  }, [interactive, hoveredMeta, selectedIds, page.elements])

  const altRedlines = useMemo(() => {
    if (
      !altHeld ||
      !isFocusedPane ||
      !interactive ||
      !selectionBounds ||
      editingTextId ||
      editingShapeId ||
      editingCell ||
      marquee ||
      spacingBadges.length > 0
    ) {
      return null
    }
    const targetBox = hoveredEl
      ? {
          x: hoveredEl.x,
          y: hoveredEl.y,
          width: hoveredEl.type === 'text' && measuredSizes[hoveredEl.id] ? measuredSizes[hoveredEl.id].w : hoveredEl.width,
          height: hoveredEl.type === 'text' && measuredSizes[hoveredEl.id] ? measuredSizes[hoveredEl.id].h : hoveredEl.height,
        }
      : null
    const sourceBox = {
      x: selectionBounds.minX,
      y: selectionBounds.minY,
      width: selectionBounds.maxX - selectionBounds.minX,
      height: selectionBounds.maxY - selectionBounds.minY,
    }
    return {
      targetBox,
      ...computeMeasurementRedlines(sourceBox, targetBox, { width: pw, height: ph }),
    }
  }, [
    altHeld,
    isFocusedPane,
    interactive,
    selectionBounds,
    editingTextId,
    editingShapeId,
    editingCell,
    marquee,
    spacingBadges.length,
    hoveredEl,
    measuredSizes,
    pw,
    ph,
  ])

  const powerClipShape = useMemo(() => {
    if (!isFocusedPane || !interactive || !powerClipShapeId) return null
    const found = page.elements.find((e) => e.id === powerClipShapeId)
    return found && isPowerClipShape(found) ? (found as ShapeElement) : null
  }, [isFocusedPane, interactive, powerClipShapeId, page.elements])
  const powerClipImage = useLoadedImage(powerClipShape?.imageFill?.src)

  // Attach dedicated CorelDRAW PowerClip Transformer (resize, rotate, drag-mirror) to the ghost image
  useEffect(() => {
    const tr = pcTrRef.current
    const node = pcNodeRef.current
    if (!tr) return
    if (powerClipShape?.imageFill?.src && powerClipImage && node) {
      tr.nodes([node])
      tr.forceUpdate()
      tr.getLayer()?.batchDraw()
    } else {
      tr.nodes([])
      tr.getLayer()?.batchDraw()
    }
  }, [powerClipShape, powerClipImage, zoom])

  /** v0.15 (R1): apply a rich-text style patch to the CURRENT textarea
   *  selection (one live element patch — the editing session already owns
   *  a single history entry from beginEditText, so undo stays one step). */
  const applyRichStyle = useCallback(
    (patch: SpanStylePatch) => {
      const ta = textAreaRef.current
      if (!ta || !editingTextId) return
      const start = ta.selectionStart
      const end = ta.selectionEnd
      if (start === end) return
      const cur = textEditRef.current
      const next = applyStyleToRange(cur.spans, cur.value, start, end, patch)
      textEditRef.current = { value: cur.value, spans: next }
      setEditSpans(next)
      useEditorStore.getState().updateElementsLive([editingTextId], { spans: next })
      setSelState(styleStateInRange(next, cur.value, start, end))
      setHasSelRange(start !== end)
    },
    [editingTextId, setEditSpans, setSelState, setHasSelRange],
  )

  // v0.6: table cell overlay geometry
  const editingTable = editingCell ? (page.elements.find((e) => e.id === editingCell.id) as import('@/lib/types').TableElement | undefined) : undefined
  const cellStyle: React.CSSProperties | null = editingTable && editingCell
    ? (() => {
        const geo = tableGeometry(editingTable)
        const cell = editingTable.cells[editingCell.row * editingTable.cols + editingCell.col]
        const isHeader = editingCell.row === 0
        const rawFill = cell?.fill ?? (isHeader ? editingTable.headerFill : editingTable.fill)
        return {
          left: pan.x + (editingTable.x + (geo.colX[editingCell.col] ?? 0)) * zoom,
          top: pan.y + (editingTable.y + editingCell.row * geo.rowH) * zoom,
          width: Math.max(32, (geo.colW[editingCell.col] ?? 80) * zoom),
          height: geo.rowH * zoom,
          boxSizing: 'border-box' as const,
          transform: `rotate(${editingTable.rotation}deg)`,
          fontSize: editingTable.fontSize * zoom,
          fontFamily: editingTable.fontFamily,
          fontWeight: cell?.bold || isHeader ? 700 : 400,
          color: isHeader ? (editingTable.headerTextColor ?? '#FFFFFF') : editingTable.textColor,
          background: rawFill && rawFill !== 'transparent' ? rawFill : '#FFFFFF',
          textAlign: 'left' as const,
          lineHeight: 1.2,
          padding: '0 10px',
          borderRadius: 4,
        }
      })()
    : null

  const textareaStyle: React.CSSProperties | null = editingText
    ? {
        left: pan.x + editingText.x * zoom,
        top: pan.y + editingText.y * zoom,
        width: editingText.width * zoom,
        minHeight: Math.max(24, editingText.fontSize * editingText.lineHeight * zoom),
        transform: `rotate(${editingText.rotation}deg)`,
        fontSize: editingText.fontSize * zoom,
        fontFamily: editingText.fontFamily,
        fontWeight: editingText.bold ? 700 : 400,
        fontStyle: editingText.italic ? 'italic' : 'normal',
        textDecoration:
          [editingText.underline ? 'underline' : '', editingText.strike ? 'line-through' : ''].filter(Boolean).join(' ') || 'none',
        lineHeight: `${editingText.lineHeight}`,
        letterSpacing: `${editingText.letterSpacing * zoom}px`,
        color: editingText.fill,
        textAlign: editingText.align === 'justify' ? 'left' : editingText.align,
        // v0.18 (Wave 3): bidi base direction — the browser applies the
        // Unicode bidi algorithm per the textarea's dir while typing
        direction: editingText.direction === 'rtl' ? 'rtl' : 'ltr',
      }
    : null

  // the edit box grows with the text, so the first lines never scroll away
  useLayoutEffect(() => {
    const ta = textAreaRef.current
    if (!ta) return
    ta.style.height = '0'
    ta.style.height = `${ta.scrollHeight}px`
  })

  const singleSelectedText = selectedEls.length === 1 && selectedEls[0].type === 'text'

  /** Canva-style circle corner anchors + vertical pill side handles for text reflow */
  const anchorStyleFunc = useCallback((anchor: Konva.Shape) => {
    const a = anchor as Konva.Rect
    const name = a.name()
    if (name.includes('middle-left') || name.includes('middle-right')) {
      a.width(6 / zoom)
      a.height(22 / zoom)
      a.offsetX(3 / zoom)
      a.offsetY(11 / zoom)
      a.cornerRadius(3 / zoom)
    } else {
      a.cornerRadius(a.width() / 2)
    }
    // white handles vanish on white slides without an outline
    a.strokeWidth(1 / zoom)
  }, [zoom])

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden"
      style={{
        touchAction: 'none',
        cursor: rightGrabReady
          ? 'crosshair'
          : copiedStyle
            ? 'copy'
            : (tool === 'draw' || tool === 'erase') && editingMode === 'editing'
              ? 'crosshair'
              : editingMode === 'viewing'
                ? 'default'
                : hoveredEl
                  ? 'pointer'
                  : undefined,
      }}
    >
      {containerSize.w > 0 && (
        <CanvasSinkProvider value={paneSink}>
          <Stage
          ref={stageRef}
          width={containerSize.w}
          height={containerSize.h}
          onMouseDown={handleStageMouseDown}
          onMouseMove={handleStageMouseMove}
          onMouseLeave={handleStageMouseLeave}
          onTouchStart={handleStageTouchStart}
          onContextMenu={handleContextMenu}
          onWheel={handleWheel}
        >
          <Layer ref={layerRef}>
            <Rect x={pan.x} y={pan.y} width={pw * zoom} height={ph * zoom} {...bgProps} name="page-bg" />
            {bg.type === 'image' && bgImage && (() => {
              const iw = bgImage.naturalWidth || bgImage.width || pw
              const ih = bgImage.naturalHeight || bgImage.height || ph
              const s = Math.max((pw * zoom) / iw, (ph * zoom) / ih)
              const dw = iw * s
              const dh = ih * s
              return (
                <Group x={pan.x} y={pan.y} clipX={0} clipY={0} clipWidth={pw * zoom} clipHeight={ph * zoom}>
                  <KonvaImage
                    image={bgImage}
                    x={(pw * zoom - dw) / 2}
                    y={(ph * zoom - dh) / 2}
                    width={dw}
                    height={dh}
                    name="page-bg"
                  />
                </Group>
              )
            })()}
            <Group key={fontEpoch} x={pan.x} y={pan.y} scaleX={zoom} scaleY={zoom}>
              {/* v0.18 (Wave 3): grid overlay — under the elements, never exported */}
              {gridLines.map((l, i) => (
                <Line key={i} name="editor-grid" points={[l.x1, l.y1, l.x2, l.y2]} stroke="#B3B6C4" strokeWidth={1 / zoom} listening={false} perfectDrawEnabled={false} />
              ))}
              {page.elements.map((el) => (
                <Group key={el.id} id={`edit-anim-${el.id}`}>
                  <ElementNode
                    element={el}
                    interactive={interactive}
                    registerNode={registerNode}
                    onDragMoveNode={handleDragMoveNode}
                    onDragEndNode={handleDragEndNode}
                    onDoubleClick={startEditText}
                    hiding={isFocusedPane && (editingTextId === el.id || editingShapeId === el.id)}
                    hideCell={editingCell && editingCell.id === el.id ? { row: editingCell.row, col: editingCell.col } : null}
                  />
                </Group>
              ))}
              {/* Print margins & bleed guides — above elements so opaque backgrounds never hide them, never exported */}
              {showMargins && pw > 120 && ph > 120 && (
                <Rect
                  name="editor-grid"
                  x={48}
                  y={48}
                  width={pw - 96}
                  height={ph - 96}
                  stroke="#02C0CC"
                  strokeWidth={1.25 / zoom}
                  dash={[8 / zoom, 5 / zoom]}
                  opacity={0.8}
                  listening={false}
                  perfectDrawEnabled={false}
                />
              )}
              {showBleed && pw > 64 && ph > 64 && (
                <Rect
                  name="editor-grid"
                  x={24}
                  y={24}
                  width={pw - 48}
                  height={ph - 48}
                  stroke="#EC4899"
                  strokeWidth={1.25 / zoom}
                  dash={[6 / zoom, 4 / zoom]}
                  opacity={0.85}
                  listening={false}
                  perfectDrawEnabled={false}
                />
              )}
            </Group>
          </Layer>
          {/* v0.7 rendering performance: interaction chrome lives in its own
              layer (its own <canvas>) — guide/marquee/transformer updates no
              longer re-draw the content layer, and vice versa. */}
          <Layer>
            <Group x={pan.x} y={pan.y} scaleX={zoom} scaleY={zoom}>
              {/* Paper/Page selection frame when the user clicked the slide paper */}
              {pageSelected && selectedIds.length === 0 && (
                <Rect
                  x={0}
                  y={0}
                  width={pw}
                  height={ph}
                  stroke={SELECTION_COLOR}
                  strokeWidth={2.5 / zoom}
                  listening={false}
                  perfectDrawEnabled={false}
                />
              )}
              <Transformer
                ref={trRef}
                visible={!isElementAnimating}
                keepRatio
                rotateEnabled
                flipEnabled
                enabledAnchors={
                  singleSelectedText
                    ? ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'middle-left', 'middle-right']
                    : undefined
                }
                boundBoxFunc={(oldBox, newBox) => {
                  if (Math.abs(newBox.width) < 10 || Math.abs(newBox.height) < 10) return oldBox
                  // CorelDRAW drag-across mirror: dragging right handle past left edge flips images & PowerClip shapes
                  const allowFlip =
                    selectedEls.length === 1 &&
                    (selectedEls[0].type === 'image' ||
                      (isPowerClipShape(selectedEls[0]) && Boolean((selectedEls[0] as ShapeElement).imageFill?.src)))
                  if (!allowFlip && (newBox.width < 10 || newBox.height < 10)) return oldBox
                  return newBox
                }}
                // canva-measured selection chrome: #7630D7 2px border + white circle handles
                borderStroke={SELECTION_COLOR}
                borderStrokeWidth={2 / zoom}
                borderDash={undefined}
                anchorStroke={SELECTION_COLOR}
                anchorFill="#FFFFFF"
                anchorSize={10 / zoom}
                anchorCornerRadius={5 / zoom}
                anchorStyleFunc={anchorStyleFunc}
                anchorStrokeWidth={1 / zoom}
                rotateAnchorOffset={26 / zoom}
                rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
                rotationSnapTolerance={4}
                padding={2 / zoom}
                useSingleNodeRotation
              />
              {/* Canva-style hover focus outline — shows exact object boundary under cursor */}
              {hoveredEl && !marquee && !draggingHandle && (() => {
                if (hoveredEl.type === 'line') {
                  const g = resolveConnectorGeometry(hoveredEl)
                  return (
                    <Line
                      x={hoveredEl.x}
                      y={hoveredEl.y}
                      rotation={g.isSmart ? 0 : hoveredEl.rotation}
                      points={g.points}
                      stroke="#8B3DFF"
                      strokeWidth={hoveredEl.strokeWidth + 4 / zoom}
                      opacity={0.45}
                      lineCap="round"
                      lineJoin="round"
                      listening={false}
                      perfectDrawEnabled={false}
                    />
                  )
                }
                const centered = hoveredEl.type === 'ellipse' || hoveredEl.type === 'star' || hoveredEl.type === 'polygon'
                // Use live Konva node dims for text so hover box BEFORE click matches Transformer box AFTER click
                const hw = hoveredEl.type === 'text' && hoveredMeta?.w ? hoveredMeta.w : hoveredEl.width
                const hh = hoveredEl.type === 'text' && hoveredMeta?.h ? hoveredMeta.h : hoveredEl.height
                const pad = 2 / zoom
                return (
                  <Rect
                    x={centered ? hoveredEl.x + hw / 2 : hoveredEl.x}
                    y={centered ? hoveredEl.y + hh / 2 : hoveredEl.y}
                    offsetX={centered ? hw / 2 + pad : pad}
                    offsetY={centered ? hh / 2 + pad : pad}
                    width={hw + pad * 2}
                    height={hh + pad * 2}
                    rotation={hoveredEl.rotation}
                    stroke="#8B3DFF"
                    strokeWidth={1.75 / zoom}
                    listening={false}
                    perfectDrawEnabled={false}
                  />
                )
              })()}
              {/* Per-object highlight when multi-selecting (shows exactly which objects are clicked) */}
              {selectedEls.length > 1 &&
                selectedEls.map((el) => {
                  if (el.type === 'line') {
                    const g = resolveConnectorGeometry(el)
                    const ex = g.points[g.points.length - 2] ?? 0
                    const ey = g.points[g.points.length - 1] ?? 0
                    return (
                      <Group key={`ms-${el.id}`} x={el.x} y={el.y} rotation={g.isSmart ? 0 : el.rotation} listening={false}>
                        <Line
                          points={g.points}
                          stroke="#02C0CC"
                          strokeWidth={el.strokeWidth + 6 / zoom}
                          opacity={0.42}
                          lineCap="round"
                          lineJoin="round"
                          perfectDrawEnabled={false}
                        />
                        <Circle x={0} y={0} radius={3.5 / zoom} fill="#02C0CC" />
                        <Circle x={ex} y={ey} radius={3.5 / zoom} fill="#02C0CC" />
                      </Group>
                    )
                  }
                  const centered = el.type === 'ellipse' || el.type === 'star' || el.type === 'polygon'
                  const ew = el.type === 'text' && measuredSizes[el.id] ? measuredSizes[el.id].w : el.width
                  const eh = el.type === 'text' && measuredSizes[el.id] ? measuredSizes[el.id].h : el.height
                  return (
                    <Group
                      key={`ms-${el.id}`}
                      x={centered ? el.x + ew / 2 : el.x}
                      y={centered ? el.y + eh / 2 : el.y}
                      offsetX={centered ? ew / 2 : 0}
                      offsetY={centered ? eh / 2 : 0}
                      rotation={el.rotation}
                      listening={false}
                    >
                      <Rect
                        x={0}
                        y={0}
                        width={ew}
                        height={eh}
                        fill="rgba(2, 192, 204, 0.08)"
                        stroke="#02C0CC"
                        strokeWidth={1.5 / zoom}
                        dash={[4 / zoom, 3 / zoom]}
                        perfectDrawEnabled={false}
                      />
                      <Circle x={0} y={0} radius={3.5 / zoom} fill="#02C0CC" stroke="#FFFFFF" strokeWidth={1 / zoom} />
                    </Group>
                  )
                })}
              {/* Per-member dashed outline when a Group is selected (shows all items inside the 1 group) */}
              {selectedGroup &&
                selectedGroup.children.map((c) => {
                  const rotRad = ((selectedGroup.rotation || 0) * Math.PI) / 180
                  const gx = selectedGroup.x
                  const gy = selectedGroup.y
                  const lx = c.x - gx
                  const ly = c.y - gy
                  if (c.type === 'line') {
                    const g = resolveConnectorGeometry(c)
                    return (
                      <Group
                        key={`grp-c-${c.id}`}
                        x={gx}
                        y={gy}
                        rotation={selectedGroup.rotation || 0}
                        listening={false}
                      >
                        <Line
                          x={lx}
                          y={ly}
                          rotation={g.isSmart ? 0 : c.rotation}
                          points={g.points}
                          stroke={SELECTION_COLOR}
                          strokeWidth={c.strokeWidth + 4 / zoom}
                          opacity={0.3}
                          lineCap="round"
                          lineJoin="round"
                          perfectDrawEnabled={false}
                        />
                      </Group>
                    )
                  }
                  void rotRad
                  const centered = c.type === 'ellipse' || c.type === 'star' || c.type === 'polygon'
                  return (
                    <Group
                      key={`grp-c-${c.id}`}
                      x={gx}
                      y={gy}
                      rotation={selectedGroup.rotation || 0}
                      listening={false}
                    >
                      <Rect
                        x={centered ? lx + c.width / 2 : lx}
                        y={centered ? ly + c.height / 2 : ly}
                        offsetX={centered ? c.width / 2 : 0}
                        offsetY={centered ? c.height / 2 : 0}
                        width={c.width}
                        height={c.height}
                        rotation={c.rotation}
                        stroke={SELECTION_COLOR}
                        strokeWidth={1.25 / zoom}
                        dash={[3 / zoom, 3 / zoom]}
                        opacity={0.68}
                        perfectDrawEnabled={false}
                      />
                    </Group>
                  )
                })}
              {/* CorelDRAW PowerClip interactive edit overlay: drag + resize corners/sides + rotate + drag-across mirror */}
              {powerClipShape && (() => {
                const fill = powerClipShape.imageFill
                const centered = powerClipShape.type === 'ellipse' || powerClipShape.type === 'star' || powerClipShape.type === 'polygon'
                const gx = centered ? powerClipShape.x + powerClipShape.width / 2 : powerClipShape.x
                const gy = centered ? powerClipShape.y + powerClipShape.height / 2 : powerClipShape.y
                const ox = centered ? powerClipShape.width / 2 : 0
                const oy = centered ? powerClipShape.height / 2 : 0
                const effFill = fill
                  ? {
                      ...fill,
                      naturalWidth: fill.naturalWidth || powerClipImage?.naturalWidth || 1000,
                      naturalHeight: fill.naturalHeight || powerClipImage?.naturalHeight || 1000,
                    }
                  : null
                const r = effFill && powerClipImage
                  ? computePowerClipImageRect(powerClipShape.width, powerClipShape.height, effFill)
                  : null
                return (
                  <Group x={gx} y={gy} offsetX={ox} offsetY={oy} rotation={powerClipShape.rotation}>
                    {r && powerClipImage && effFill && (
                      <>
                        <Group
                          ref={pcNodeRef}
                          x={r.cx}
                          y={r.cy}
                          offsetX={r.width / 2}
                          offsetY={r.height / 2}
                          width={r.width}
                          height={r.height}
                          rotation={r.rotation}
                          draggable
                          onMouseDown={(e) => { e.cancelBubble = true }}
                          onDragStart={(e) => {
                            useEditorStore.getState().pushHistory()
                            powerClipDragRef.current = {
                              startX: e.target.x(),
                              startY: e.target.y(),
                              baseOffX: effFill.offsetX ?? 0,
                              baseOffY: effFill.offsetY ?? 0,
                            }
                          }}
                          onDragMove={(e) => {
                            const st = powerClipDragRef.current
                            if (!st) return
                            const dx = e.target.x() - st.startX
                            const dy = e.target.y() - st.startY
                            setShapePowerClip(
                              powerClipShape.id,
                              {
                                offsetX: Math.round(st.baseOffX + dx),
                                offsetY: Math.round(st.baseOffY + dy),
                              },
                              true,
                            )
                          }}
                          onDragEnd={() => {
                            powerClipDragRef.current = null
                          }}
                          onTransformStart={() => {
                            useEditorStore.getState().pushHistory()
                          }}
                          onTransformEnd={(e) => {
                            const node = e.target
                            const rawSx = node.scaleX()
                            const rawSy = node.scaleY()
                            const patch = computePowerClipTransformPatch({
                              shapeW: powerClipShape.width,
                              shapeH: powerClipShape.height,
                              fill: effFill,
                              currentRect: { width: r.width, height: r.height },
                              centerX: node.x(),
                              centerY: node.y(),
                              rawScaleX: rawSx,
                              rawScaleY: rawSy,
                              rotationDeg: node.rotation(),
                            })
                            node.scaleX(1)
                            node.scaleY(1)
                            setShapePowerClip(powerClipShape.id, patch, true)
                          }}
                        >
                          <KonvaImage
                            image={powerClipImage}
                            width={r.width}
                            height={r.height}
                            scaleX={r.flipH ? -1 : 1}
                            scaleY={r.flipV ? -1 : 1}
                            offsetX={r.flipH ? r.width : 0}
                            offsetY={r.flipV ? r.height : 0}
                            opacity={0.42}
                            stroke="#02C0CC"
                            strokeWidth={1.5 / zoom}
                            dash={[6 / zoom, 4 / zoom]}
                          />
                        </Group>
                        <Transformer
                          ref={pcTrRef}
                          flipEnabled
                          keepRatio={false}
                          boundBoxFunc={(oldBox, newBox) =>
                            Math.abs(newBox.width) < 12 || Math.abs(newBox.height) < 12 ? oldBox : newBox
                          }
                          borderStroke="#02C0CC"
                          borderStrokeWidth={2 / zoom}
                          anchorStroke="#02C0CC"
                          anchorFill="#FFFFFF"
                          anchorSize={10 / zoom}
                          anchorCornerRadius={5 / zoom}
                          anchorStrokeWidth={1.5 / zoom}
                          rotateAnchorOffset={24 / zoom}
                          rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
                          rotationSnapTolerance={4}
                        />
                      </>
                    )}
                    <Rect
                      x={0}
                      y={0}
                      width={powerClipShape.width}
                      height={powerClipShape.height}
                      stroke="#02C0CC"
                      strokeWidth={2 / zoom}
                      dash={[6 / zoom, 4 / zoom]}
                      listening={false}
                      perfectDrawEnabled={false}
                    />
                  </Group>
                )
              })()}
              {/* Smart connector anchor dots (visible while dragging an endpoint) */}
              {draggingHandle &&
                selectedLine &&
                page.elements
                  .filter((el) => el.id !== selectedLine.id && isConnectableElement(el))
                  .flatMap((el) => getElementAnchors(el))
                  .map((a) => {
                    const active =
                      snapAnchor?.elementId === a.elementId && snapAnchor?.anchor === a.anchor
                    return (
                      <Circle
                        key={`${a.elementId}-${a.anchor}`}
                        x={a.x}
                        y={a.y}
                        radius={(active ? 7 : 4.5) / zoom}
                        fill={active ? '#02C0CC' : '#FFFFFF'}
                        stroke="#02C0CC"
                        strokeWidth={2 / zoom}
                        listening={false}
                      />
                    )
                  })}
              {/* Smart connector interactive Start / End / Bend handles */}
              {selectedLine && selectedLineGeom && (
                <>
                  {/* Start handle */}
                  <Circle
                    x={selectedLineGeom.x1}
                    y={selectedLineGeom.y1}
                    radius={6.5 / zoom}
                    fill={selectedLine.startBinding ? '#02C0CC' : '#FFFFFF'}
                    stroke={SELECTION_COLOR}
                    strokeWidth={2 / zoom}
                    draggable
                    onMouseDown={(e) => { e.cancelBubble = true }}
                    onDragStart={() => {
                      useEditorStore.getState().pushHistory()
                      const eps = connectorEndpoints(selectedLine)
                      handleFixedPtRef.current = { x: eps.x2, y: eps.y2 }
                      setDraggingHandle('start')
                    }}
                    onDragMove={(e) => {
                      const fixed = handleFixedPtRef.current
                      if (!fixed) return
                      let nx = e.target.x()
                      let ny = e.target.y()
                      const hit = nearestAnchor({ x: nx, y: ny }, page.elements, selectedLine.id, 22 / zoom)
                      if (hit) {
                        nx = hit.x
                        ny = hit.y
                        e.target.position({ x: nx, y: ny })
                      }
                      setSnapAnchor(hit)
                      const dx = fixed.x - nx
                      const dy = fixed.y - ny
                      useEditorStore.getState().updateElementsLive([selectedLine.id], {
                        ...toSmartPatch(selectedLine),
                        x: nx,
                        y: ny,
                        dx,
                        dy,
                        width: Math.max(12, Math.abs(dx)),
                        height: Math.max(12, Math.abs(dy)),
                        rotation: 0,
                        startBinding: hit ? { elementId: hit.elementId, anchor: hit.anchor } : null,
                      })
                    }}
                    onDragEnd={() => {
                      handleFixedPtRef.current = null
                      setDraggingHandle(null)
                      setSnapAnchor(null)
                    }}
                  />
                  {/* End handle */}
                  <Circle
                    x={selectedLineGeom.x2}
                    y={selectedLineGeom.y2}
                    radius={6.5 / zoom}
                    fill={selectedLine.endBinding ? '#02C0CC' : '#FFFFFF'}
                    stroke={SELECTION_COLOR}
                    strokeWidth={2 / zoom}
                    draggable
                    onMouseDown={(e) => { e.cancelBubble = true }}
                    onDragStart={() => {
                      useEditorStore.getState().pushHistory()
                      const eps = connectorEndpoints(selectedLine)
                      handleFixedPtRef.current = { x: eps.x1, y: eps.y1 }
                      setDraggingHandle('end')
                    }}
                    onDragMove={(e) => {
                      const fixed = handleFixedPtRef.current
                      if (!fixed) return
                      let nx = e.target.x()
                      let ny = e.target.y()
                      const hit = nearestAnchor({ x: nx, y: ny }, page.elements, selectedLine.id, 22 / zoom)
                      if (hit) {
                        nx = hit.x
                        ny = hit.y
                        e.target.position({ x: nx, y: ny })
                      }
                      setSnapAnchor(hit)
                      const dx = nx - fixed.x
                      const dy = ny - fixed.y
                      useEditorStore.getState().updateElementsLive([selectedLine.id], {
                        ...toSmartPatch(selectedLine),
                        x: fixed.x,
                        y: fixed.y,
                        dx,
                        dy,
                        width: Math.max(12, Math.abs(dx)),
                        height: Math.max(12, Math.abs(dy)),
                        rotation: 0,
                        endBinding: hit ? { elementId: hit.elementId, anchor: hit.anchor } : null,
                      })
                    }}
                    onDragEnd={() => {
                      handleFixedPtRef.current = null
                      setDraggingHandle(null)
                      setSnapAnchor(null)
                    }}
                  />
                  {/* Bend / curve control handle for curved & elbow connectors */}
                  {(selectedLineGeom.routing === 'curved' || selectedLineGeom.routing === 'elbow') && (
                    <Circle
                      x={selectedLineGeom.x1 + selectedLineGeom.mid.x}
                      y={selectedLineGeom.y1 + selectedLineGeom.mid.y}
                      radius={5.5 / zoom}
                      fill="#02C0CC"
                      stroke="#FFFFFF"
                      strokeWidth={1.5 / zoom}
                      draggable
                      onMouseDown={(e) => { e.cancelBubble = true }}
                      onDragStart={() => {
                        useEditorStore.getState().pushHistory()
                      }}
                      onDragMove={(e) => {
                        const nx = e.target.x()
                        const ny = e.target.y()
                        const dx = selectedLineGeom.x2 - selectedLineGeom.x1
                        const dy = selectedLineGeom.y2 - selectedLineGeom.y1
                        let curveOffset = 0
                        if (selectedLineGeom.routing === 'curved') {
                          const len = Math.max(1, Math.hypot(dx, dy))
                          const mx = selectedLineGeom.x1 + dx / 2
                          const my = selectedLineGeom.y1 + dy / 2
                          curveOffset = Math.round(((nx - mx) * (-dy / len)) + ((ny - my) * (dx / len)))
                        } else {
                          const sa = selectedLine.startBinding?.anchor
                          const horizFirst = sa === 'left' || sa === 'right' ? true : sa === 'top' || sa === 'bottom' ? false : Math.abs(dx) >= Math.abs(dy)
                          curveOffset = Math.round(horizFirst ? nx - (selectedLineGeom.x1 + dx / 2) : ny - (selectedLineGeom.y1 + dy / 2))
                        }
                        useEditorStore.getState().updateElementsLive([selectedLine.id], {
                          ...toSmartPatch(selectedLine),
                          curveOffset,
                        })
                      }}
                    />
                  )}
                </>
              )}
              {/* snapping guides — canva #9954FF 2px */}
              {guides.map((g, i) =>
                g.axis === 'x' ? (
                  <Rect key={i} x={g.position} y={0} width={2 / zoom} height={ph} fill={GUIDE_COLOR} listening={false} />
                ) : (
                  <Rect key={i} x={0} y={g.position} width={pw} height={2 / zoom} fill={GUIDE_COLOR} listening={false} />
                )
              )}
              {/* Feature 7: Canva-style smart spacing distance badges (px) while dragging */}
              {spacingBadges.map((b, i) => {
                const mx = (b.x1 + b.x2) / 2
                const my = (b.y1 + b.y2) / 2
                const label = `${b.distance}px`
                const pillW = Math.max(30, label.length * 6.5 + 10) / zoom
                const pillH = 16 / zoom
                return (
                  <Group key={`sp-${i}`} listening={false}>
                    <Line
                      points={[b.x1, b.y1, b.x2, b.y2]}
                      stroke="#FF3B8B"
                      strokeWidth={1.25 / zoom}
                      dash={[3 / zoom, 2 / zoom]}
                      perfectDrawEnabled={false}
                    />
                    <Rect
                      x={mx - pillW / 2}
                      y={my - pillH / 2}
                      width={pillW}
                      height={pillH}
                      cornerRadius={4 / zoom}
                      fill="#FF3B8B"
                      perfectDrawEnabled={false}
                    />
                    <KonvaText
                      x={mx - pillW / 2}
                      y={my - pillH / 2 + 2.5 / zoom}
                      width={pillW}
                      text={label}
                      fontSize={10 / zoom}
                      fontStyle="bold"
                      fill="#FFFFFF"
                      align="center"
                      perfectDrawEnabled={false}
                    />
                  </Group>
                )
              })}
              {/* Figma/Canva Alt-Hover distance measurement redlines */}
              {altRedlines && (
                <Group listening={false}>
                  {altRedlines.targetBox && (
                    <Rect
                      x={altRedlines.targetBox.x}
                      y={altRedlines.targetBox.y}
                      width={altRedlines.targetBox.width}
                      height={altRedlines.targetBox.height}
                      stroke="#FF3B8B"
                      strokeWidth={1.25 / zoom}
                      dash={[4 / zoom, 3 / zoom]}
                      perfectDrawEnabled={false}
                    />
                  )}
                  {altRedlines.extensions.map((ext, i) => (
                    <Line
                      key={`ext-${i}`}
                      points={[ext.x1, ext.y1, ext.x2, ext.y2]}
                      stroke="#FF3B8B"
                      opacity={0.55}
                      strokeWidth={1 / zoom}
                      dash={[3 / zoom, 3 / zoom]}
                      perfectDrawEnabled={false}
                    />
                  ))}
                  {altRedlines.lines.map((ln, i) => {
                    const label = `${ln.distance}px`
                    const pillW = Math.max(30, label.length * 6.5 + 10) / zoom
                    const pillH = 16 / zoom
                    const tick = 4 / zoom
                    return (
                      <Group key={`alt-ln-${i}`}>
                        <Line
                          points={[ln.x1, ln.y1, ln.x2, ln.y2]}
                          stroke="#FF3B8B"
                          strokeWidth={1.25 / zoom}
                          perfectDrawEnabled={false}
                        />
                        {ln.axis === 'x' ? (
                          <>
                            <Line points={[ln.x1, ln.y1 - tick, ln.x1, ln.y1 + tick]} stroke="#FF3B8B" strokeWidth={1.25 / zoom} perfectDrawEnabled={false} />
                            <Line points={[ln.x2, ln.y2 - tick, ln.x2, ln.y2 + tick]} stroke="#FF3B8B" strokeWidth={1.25 / zoom} perfectDrawEnabled={false} />
                          </>
                        ) : (
                          <>
                            <Line points={[ln.x1 - tick, ln.y1, ln.x1 + tick, ln.y1]} stroke="#FF3B8B" strokeWidth={1.25 / zoom} perfectDrawEnabled={false} />
                            <Line points={[ln.x2 - tick, ln.y2, ln.x2 + tick, ln.y2]} stroke="#FF3B8B" strokeWidth={1.25 / zoom} perfectDrawEnabled={false} />
                          </>
                        )}
                        <Rect
                          x={ln.labelX - pillW / 2}
                          y={ln.labelY - pillH / 2}
                          width={pillW}
                          height={pillH}
                          cornerRadius={4 / zoom}
                          fill="#FF3B8B"
                          perfectDrawEnabled={false}
                        />
                        <KonvaText
                          x={ln.labelX - pillW / 2}
                          y={ln.labelY - pillH / 2 + 2.5 / zoom}
                          width={pillW}
                          text={label}
                          fontSize={10 / zoom}
                          fontStyle="bold"
                          fill="#FFFFFF"
                          align="center"
                          perfectDrawEnabled={false}
                        />
                      </Group>
                    )
                  })}
                </Group>
              )}
              {/* v0.3.1: manual ruler guides — draggable; double-click or drag off-page to delete */}
              {showRulers && manualGuides.map((g) =>
                g.axis === 'x' ? (
                  <Line
                    key={g.id}
                    x={g.position}
                    y={0}
                    points={[0, -40, 0, ph + 40]}
                    stroke={GUIDE_COLOR}
                    strokeWidth={1 / zoom}
                    hitStrokeWidth={10 / zoom}
                    draggable
                    onDragMove={(e) => e.target.y(0)}
                    onDragEnd={(e) => commitGuideDrag(g, e.target)}
                    onDblClick={() => removeManualGuide(g.id)}
                    onDblTap={() => removeManualGuide(g.id)}
                  />
                ) : (
                  <Line
                    key={g.id}
                    x={0}
                    y={g.position}
                    points={[-40, 0, pw + 40, 0]}
                    stroke={GUIDE_COLOR}
                    strokeWidth={1 / zoom}
                    hitStrokeWidth={10 / zoom}
                    draggable
                    onDragMove={(e) => e.target.x(0)}
                    onDragEnd={(e) => commitGuideDrag(g, e.target)}
                    onDblClick={() => removeManualGuide(g.id)}
                    onDblTap={() => removeManualGuide(g.id)}
                  />
                )
              )}
              {/* v0.3.1: guide currently being pulled from a ruler */}
              {draftGuide &&
                (draftGuide.axis === 'x' ? (
                  <Line
                    points={[draftGuide.position, -40, draftGuide.position, ph + 40]}
                    stroke={GUIDE_COLOR}
                    strokeWidth={1 / zoom}
                    dash={[6 / zoom, 4 / zoom]}
                    opacity={0.85}
                    listening={false}
                  />
                ) : (
                  <Line
                    points={[-40, draftGuide.position, pw + 40, draftGuide.position]}
                    stroke={GUIDE_COLOR}
                    strokeWidth={1 / zoom}
                    dash={[6 / zoom, 4 / zoom]}
                    opacity={0.85}
                    listening={false}
                  />
                ))}
              {/* AutoCAD-style marquee rect: Left→Right = full-contain window (solid purple), Right→Left = crossing touch (dashed teal) */}
              {marquee && (() => {
                const full = isFullContainMarquee(marquee)
                return (
                  <Rect
                    x={Math.min(marquee.x0, marquee.x1)}
                    y={Math.min(marquee.y0, marquee.y1)}
                    width={Math.abs(marquee.x1 - marquee.x0)}
                    height={Math.abs(marquee.y1 - marquee.y0)}
                    fill={full ? 'rgba(118,48,215,0.09)' : 'rgba(2,192,204,0.10)'}
                    stroke={full ? SELECTION_COLOR : '#02C0CC'}
                    strokeWidth={1.5 / zoom}
                    dash={full ? undefined : [5 / zoom, 3 / zoom]}
                    listening={false}
                  />
                )
              })()}
              {/* freehand draft */}
              {draft && draft.length >= 4 && (
                <Line
                  points={draft}
                  stroke={drawColor}
                  strokeWidth={drawSize}
                  opacity={drawOpacity}
                  lineCap={drawBrush === 'highlighter' ? 'square' : 'round'}
                  lineJoin="round"
                  tension={0.25}
                  listening={false}
                />
              )}
            </Group>
          </Layer>
        </Stage>
        </CanvasSinkProvider>
      )}

      {/* v0.5: remote collaborator cursors + selections (DOM overlay, never blocks input) */}
      {collaborators.length > 0 && (
        <CollabOverlay collaborators={collaborators} currentPage={currentPage} pan={pan} zoom={zoom} elements={page.elements} />
      )}

      {/* v0.5: comment pins (comments mode) */}
      {commentsOpen && <CommentPins pan={pan} zoom={zoom} />}

      {/* v0.3.1: rulers overlay (desktop) */}
      {showRulers && containerSize.w > 0 && (
        <Rulers
          width={pw}
          height={ph}
          zoom={zoom}
          pan={pan}
          containerW={containerSize.w}
          containerH={containerSize.h}
          onGuideStart={beginGuideFromRuler}
        />
      )}

      {/* canva-style right-click context menu */}
      {isFocusedPane && ctxMenu && (
        <CanvasContextMenu
          state={ctxMenu}
          onClose={() => setCtxMenu(null)}
        />
      )}

      {/* v0.15 (R1): rich-text editing — floating selection toolbar */}
      {isFocusedPane && editingText && textareaStyle && (editingText.curve ?? 0) === 0 && (
        <div
          className="cv-rich-toolbar"
          role="toolbar"
          aria-label="Rich text formatting"
          data-testid="rich-toolbar"
          style={{
            left: Math.max(8, pan.x + editingText.x * zoom),
            top: Math.max(8, pan.y + editingText.y * zoom - 46),
          }}
          onMouseDown={(e) => {
            // keep the textarea's selection & focus — but never block the
            // native colour picker's own activation
            if (!(e.target as HTMLElement).closest('input')) e.preventDefault()
          }}
        >
          <button className="cv-tbtn" title="Bold" aria-label="Bold selection" data-active={selState?.bold === 'all' ? 'true' : undefined} disabled={!hasSelRange} onClick={() => applyRichStyle({ bold: selState?.bold !== 'all' })}>
            <Bold size={14} />
          </button>
          <button className="cv-tbtn" title="Italic" aria-label="Italic selection" data-active={selState?.italic === 'all' ? 'true' : undefined} disabled={!hasSelRange} onClick={() => applyRichStyle({ italic: selState?.italic !== 'all' })}>
            <Italic size={14} />
          </button>
          <button className="cv-tbtn" title="Underline" aria-label="Underline selection" data-active={selState?.underline === 'all' ? 'true' : undefined} disabled={!hasSelRange} onClick={() => applyRichStyle({ underline: selState?.underline !== 'all' })}>
            <Underline size={14} />
          </button>
          <button className="cv-tbtn" title="Strikethrough" aria-label="Strikethrough selection" data-active={selState?.strike === 'all' ? 'true' : undefined} disabled={!hasSelRange} onClick={() => applyRichStyle({ strike: selState?.strike !== 'all' })}>
            <Strikethrough size={14} />
          </button>
          <label className="cv-tbtn" title="Colour" aria-label="Colour selection" style={{ position: 'relative', overflow: 'hidden' }}>
            <input
              type="color"
              className="cv-rich-color-input"
              aria-label="Rich text colour"
              value={typeof selState?.color === 'string' ? selState.color : '#FFFFFF'}
              onChange={(e) => applyRichStyle({ color: e.target.value })}
            />
          </label>
          <button className="cv-tbtn" title="Link" aria-label="Link selection" data-active={selState?.link ? 'true' : undefined} onClick={() => { setLinkDraft(typeof selState?.link === 'string' ? selState.link : ''); setLinkOpen((o) => !o) }}>
            <Link2 size={14} />
          </button>
          <button className="cv-tbtn" title="Clear styling" aria-label="Clear styling" disabled={!hasSelRange} onClick={() => applyRichStyle({ bold: false, italic: false, underline: false, strike: false, color: null, link: null })}>
            <X size={14} />
          </button>
          {linkOpen && (
            <span className="cv-rich-link-pop" role="dialog" aria-label="Link editor">
              <input
                aria-label="Link URL"
                placeholder="https://…"
                value={linkDraft}
                onChange={(e) => setLinkDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    applyRichStyle({ link: linkDraft })
                    setLinkOpen(false)
                  }
                  e.stopPropagation()
                }}
              />
              <button className="cv-tbtn" title="Apply link" aria-label="Apply link" onClick={() => { applyRichStyle({ link: linkDraft }); setLinkOpen(false) }}>
                <Check size={14} />
              </button>
              <button className="cv-tbtn" title="Remove link" aria-label="Remove link" disabled={selState?.link == null} onClick={() => { applyRichStyle({ link: null }); setLinkOpen(false) }}>
                <X size={14} />
              </button>
            </span>
          )}
        </div>
      )}

      {/* text editing overlay */}
      {isFocusedPane && editingText && textareaStyle && (
        <>
          {editSpans && (
            <div
              className="cv-rich-mirror"
              aria-hidden="true"
              data-testid="rich-mirror"
              style={{ ...textareaStyle, outline: 'none', color: editingText.fill }}
            >
              {editSpans.map((s, i) => {
                let node: React.ReactNode = s.text
                if (s.bold) node = <strong>{node}</strong>
                if (s.italic) node = <em>{node}</em>
                const color = s.color ?? (s.link ? LINK_COLOR : undefined)
                const decor = [s.underline ? 'underline' : '', s.strike ? 'line-through' : ''].filter(Boolean).join(' ')
                if (color || decor || s.link) {
                  node = (
                    <span style={{ color, textDecoration: decor || (s.link ? 'underline' : undefined) }}>
                      {node}
                    </span>
                  )
                }
                return <span key={i}>{node}</span>
              })}
            </div>
          )}
          <textarea
            ref={textAreaRef}
            className={`cv-textarea-overlay${editSpans ? ' cv-rich-editing' : ''}`}
            style={editSpans ? { ...textareaStyle, color: 'transparent', caretColor: editingText.fill } : textareaStyle}
            value={editValue}
            autoFocus
            onChange={(e) => {
              const v = e.target.value
              const prev = textEditRef.current
              const nextSpans = reconcileSpans(prev.spans, prev.value, v)
              textEditRef.current = { value: v, spans: nextSpans }
              setEditValue(v)
              setEditSpans(nextSpans)
              useEditorStore.getState().updateElementsLive([editingText.id], { text: v, spans: nextSpans })
            }}
            onSelect={(e) => {
              const ta = e.currentTarget
              setHasSelRange(ta.selectionStart !== ta.selectionEnd)
              setSelState(styleStateInRange(textEditRef.current.spans, textEditRef.current.value, ta.selectionStart, ta.selectionEnd))
            }}
            onBlur={(e) => {
              // v0.15 (R1): focus moving INTO the floating toolbar (colour
              // picker, link popover input) is not an editing-session exit
              // — only a blur outside the whole overlay commits
              const related = e.relatedTarget as HTMLElement | null
              if (related && related.closest('.cv-rich-toolbar')) return
              void commitEditText()
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                void commitEditText()
              }
              e.stopPropagation()
            }}
            onFocus={(e) => {
              const len = e.target.value.length
              e.target.setSelectionRange(len, len)
            }}
            aria-label="Edit text"
          />
        </>
      )}

      {/* Feature 10: Locked page indicator pill with 1-click unlock */}
      {pageLocked && (
        <div
          data-testid="page-locked-banner"
          className="absolute top-3 left-3 z-30 flex items-center gap-2 rounded-full border border-[#FFD166]/40 bg-[#1B1D24]/95 px-3 py-1.5 text-[11.5px] font-medium text-[#FFD166] shadow-lg backdrop-blur-md"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <Lock size={12} />
          <span>Halaman dikunci</span>
          <button
            type="button"
            onClick={() => {
              ensurePaneFocused()
              setPageLocked(currentPage, false)
            }}
            className="rounded-full bg-[#FFD166]/20 hover:bg-[#FFD166]/30 px-2 py-0.5 text-[11px] font-semibold text-white transition-colors"
          >
            Buka kunci
          </button>
        </div>
      )}

      {/* Feature 8: Inline Group Child Editor (edit child text/color/delete without ungrouping) */}
      {isFocusedPane && editingGroupId && (() => {
        const grp = page.elements.find((e) => e.id === editingGroupId && e.type === 'group') as GroupElement | undefined
        if (!grp) return null
        const activeChild = grp.children.find((c) => c.id === activeGroupChildId) ?? grp.children[0]
        const cx = pan.x + (grp.x + grp.width / 2) * zoom
        const top = Math.max(66, Math.min(containerSize.h - 210, pan.y + grp.y * zoom - 150))
        const left = Math.max(170, Math.min(containerSize.w - 170, cx))
        return (
          <div
            data-testid="group-child-editor"
            className="absolute z-30 -translate-x-1/2 w-[320px] rounded-2xl border border-[#A855F7]/45 bg-[#1B1D24]/98 p-3 text-white shadow-[0_14px_38px_rgba(0,0,0,0.55)] backdrop-blur-md"
            style={{ left, top }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[#C4B5FD]">
                Edit isi Group ({grp.children.length} objek)
              </span>
              <button
                type="button"
                onClick={() => setEditingGroupId(null)}
                className="h-6 px-2 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-semibold"
              >
                Selesai
              </button>
            </div>
            <div className="flex gap-1 overflow-x-auto cv-scroll pb-1.5 mb-2">
              {grp.children.map((c, idx) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setActiveGroupChildId(c.id)}
                  className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-medium border transition-colors ${
                    activeChild?.id === c.id
                      ? 'border-[#02C0CC] bg-[#02C0CC]/20 text-white'
                      : 'border-white/10 bg-white/[0.04] text-white/65 hover:text-white'
                  }`}
                >
                  {idx + 1}. {c.type === 'text' ? (c.text.slice(0, 14) || 'Text') : c.type}
                </button>
              ))}
            </div>
            {activeChild && (
              <div className="space-y-2">
                {activeChild.type === 'text' && (
                  <input
                    value={activeChild.text}
                    onChange={(e) => updateGroupChild(grp.id, activeChild.id, { text: e.target.value }, true)}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="w-full h-8 rounded-lg bg-white/[0.07] border border-white/15 px-2.5 text-xs text-white outline-none focus:border-[#02C0CC]"
                    aria-label="Group child text"
                  />
                )}
                {(activeChild.type === 'rect' || activeChild.type === 'ellipse' || activeChild.type === 'triangle' || activeChild.type === 'star' || activeChild.type === 'polygon') && (
                  <input
                    value={activeChild.text ?? ''}
                    placeholder="Label teks pada shape…"
                    onChange={(e) => updateGroupChild(grp.id, activeChild.id, { text: e.target.value || undefined }, true)}
                    onKeyDown={(e) => e.stopPropagation()}
                    className="w-full h-8 rounded-lg bg-white/[0.07] border border-white/15 px-2.5 text-xs text-white placeholder:text-white/35 outline-none focus:border-[#02C0CC]"
                    aria-label="Group child shape label"
                  />
                )}
                <div className="flex items-center justify-between gap-2">
                  {'fill' in activeChild && typeof activeChild.fill === 'string' && (
                    <label className="flex items-center gap-1.5 text-[11px] text-white/75 cursor-pointer">
                      <span>Warna</span>
                      <input
                        type="color"
                        value={/^#[0-9a-f]{6}$/i.test(activeChild.fill) ? activeChild.fill : '#7630D7'}
                        onChange={(e) => updateGroupChild(grp.id, activeChild.id, { fill: e.target.value }, true)}
                        className="h-6 w-8 rounded border border-white/20 bg-transparent cursor-pointer"
                      />
                    </label>
                  )}
                  {activeChild.type === 'line' && (
                    <label className="flex items-center gap-1.5 text-[11px] text-white/75 cursor-pointer">
                      <span>Garis</span>
                      <input
                        type="color"
                        value={/^#[0-9a-f]{6}$/i.test(activeChild.stroke) ? activeChild.stroke : '#1E3A8A'}
                        onChange={(e) => updateGroupChild(grp.id, activeChild.id, { stroke: e.target.value }, true)}
                        className="h-6 w-8 rounded border border-white/20 bg-transparent cursor-pointer"
                      />
                    </label>
                  )}
                  <button
                    type="button"
                    onClick={() => updateGroupChild(grp.id, activeChild.id, null)}
                    className="ml-auto h-7 px-2 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-[11px] text-red-300 flex items-center gap-1"
                    title="Hapus elemen ini dari group"
                  >
                    <Trash2 size={11} /> Hapus anak
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      })()}

      {/* CorelDRAW PowerClip floating edit pill (resize, mirror, crop, zoom, replace, finish inside shape) */}
      {powerClipShape && (() => {
        const fill = powerClipShape.imageFill
        const cx = pan.x + (powerClipShape.x + powerClipShape.width / 2) * zoom
        const top = Math.max(66, Math.min(containerSize.h - 110, pan.y + powerClipShape.y * zoom - 56))
        const left = Math.max(230, Math.min(containerSize.w - 230, cx))
        return (
          <div
            data-testid="powerclip-edit-bar"
            className="absolute z-30 -translate-x-1/2 flex items-center gap-1.5 rounded-full border border-[#02C0CC]/50 bg-[#14171F]/95 px-3 py-1.5 text-white shadow-[0_12px_34px_rgba(0,0,0,0.55)] backdrop-blur-md"
            style={{ left, top }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <span className="h-2 w-2 rounded-full bg-[#02C0CC] shrink-0" />
            <span className="text-[11px] font-semibold text-[#67E8F9] whitespace-nowrap">PowerClip</span>
            {fill?.src ? (
              <>
                <input
                  type="range"
                  min={0.25}
                  max={4}
                  step={0.05}
                  value={fill.scale ?? 1}
                  onChange={(e) => setShapePowerClip(powerClipShape.id, { scale: Number(e.target.value) }, true)}
                  className="w-20 accent-[#02C0CC]"
                  aria-label="PowerClip zoom"
                />
                <span className="text-[10.5px] font-mono text-white/80 w-9 text-right">{Math.round((fill.scale ?? 1) * 100)}%</span>
                <span className="h-3.5 w-px bg-white/15" />
                <button
                  type="button"
                  data-testid="powerclip-crop-btn"
                  onClick={() => openCrop(powerClipShape.id)}
                  className="flex h-6 items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2 text-[11px] font-medium whitespace-nowrap"
                  title="Crop gambar di dalam shape (Full-Res)"
                >
                  <Crop size={12} /> Crop
                </button>
                <button
                  type="button"
                  data-testid="powerclip-fliph-btn"
                  onClick={() => setShapePowerClip(powerClipShape.id, { flipH: !fill.flipH })}
                  className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors ${fill.flipH ? 'bg-[#02C0CC]/25 text-[#67E8F9]' : 'hover:bg-white/10 text-white/75 hover:text-white'}`}
                  title="Mirror Horizontal (atau tarik handle kanan ke kiri)"
                  aria-label="Mirror horizontal"
                >
                  <FlipHorizontal2 size={12} />
                </button>
                <button
                  type="button"
                  data-testid="powerclip-flipv-btn"
                  onClick={() => setShapePowerClip(powerClipShape.id, { flipV: !fill.flipV })}
                  className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors ${fill.flipV ? 'bg-[#02C0CC]/25 text-[#67E8F9]' : 'hover:bg-white/10 text-white/75 hover:text-white'}`}
                  title="Mirror Vertikal (atau tarik handle bawah ke atas)"
                  aria-label="Mirror vertical"
                >
                  <FlipVertical2 size={12} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setShapePowerClip(powerClipShape.id, {
                      offsetX: 0,
                      offsetY: 0,
                      scale: 1,
                      scaleX: 1,
                      scaleY: 1,
                      flipH: false,
                      flipV: false,
                      rotation: 0,
                    })
                  }
                  className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/10 text-white/75 hover:text-white"
                  title="Reset posisi, ukuran, mirror & rotasi"
                  aria-label="Reset PowerClip"
                >
                  <RotateCcw size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => setPanel('uploads')}
                  className="flex h-6 items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2 text-[11px] font-medium whitespace-nowrap"
                  title="Ganti gambar dari Uploads/Photos"
                >
                  <ImagePlus size={12} /> Ganti
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShapePowerClip(powerClipShape.id, null)
                    setPowerClipShapeId(null)
                  }}
                  className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-red-500/20 text-red-300"
                  title="Keluarkan gambar dari shape"
                  aria-label="Remove PowerClip image"
                >
                  <Trash2 size={12} />
                </button>
              </>
            ) : (
              <span className="text-[11px] text-white/80 whitespace-nowrap">
                Klik gambar di panel Uploads / Photos untuk masuk ke shape
              </span>
            )}
            <button
              type="button"
              data-testid="powerclip-finish-btn"
              onClick={() => setPowerClipShapeId(null)}
              className="rounded-full bg-[#02C0CC] hover:bg-[#06D3E0] px-2.5 py-0.5 text-[11px] font-bold text-[#0F1116] transition-colors whitespace-nowrap"
            >
              Selesai
            </button>
          </div>
        )
      })()}

      {/* Canva-style floating quick-action pill directly above selected object(s) */}
      {interactive &&
        selectionBounds &&
        selectedEls.length > 0 &&
        !powerClipShape &&
        !editingText &&
        !editingShapeEl &&
        !editingCell &&
        !draggingHandle &&
        !marquee && (() => {
          const allLocked = selectedEls.every((e) => e.locked)
          const centerX = pan.x + ((selectionBounds.minX + selectionBounds.maxX) / 2) * zoom
          const rawTop = pan.y + selectionBounds.minY * zoom - 38
          // Stay below the centered top floating properties bar (height 44 + 12 top offset)
          const top = Math.max(64, Math.min(containerSize.h - 44, rawTop))
          const left = Math.max(90, Math.min(containerSize.w - 90, centerX))
          return (
            <div
              data-testid={selectedEls.length > 1 || selectedGroup ? 'selection-group-badge' : 'selection-quick-bar'}
              className="pointer-events-auto absolute z-20 -translate-x-1/2 flex items-center gap-0.5 rounded-full border border-white/15 bg-[#1B1D24]/95 px-1.5 h-7 text-white/85 shadow-[0_4px_16px_rgba(0,0,0,0.4)] backdrop-blur-md select-none"
              style={{ left, top }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              {(selectedEls.length > 1 || selectedGroup) && (
                <>
                  <span
                    className="ml-1 h-1.5 w-1.5 rounded-full shrink-0"
                    style={{ background: selectedGroup ? '#A855F7' : '#02C0CC' }}
                  />
                  <span className="px-1 text-[9.5px] font-medium leading-none tracking-tight text-white/80 whitespace-nowrap">
                    {selectedGroup ? `Group · ${selectedGroup.children.length}` : `${selectedEls.length} dipilih`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const st = useEditorStore.getState()
                      if (selectedGroup) st.ungroupSelection()
                      else st.groupSelection()
                    }}
                    className="px-1.5 py-0.5 rounded-full text-[9.5px] font-semibold leading-none tracking-tight hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
                    style={{ color: selectedGroup ? '#C4B5FD' : '#02C0CC' }}
                    title={selectedGroup ? 'Ungroup (Ctrl+Shift+G)' : 'Group selection (Ctrl+G)'}
                  >
                    {selectedGroup ? 'Ungroup' : 'Group'}
                  </button>
                  <span className="mx-0.5 h-3 w-px bg-white/15" />
                </>
              )}
              <button
                type="button"
                onClick={() => useEditorStore.getState().setLock(selectedIds, !allLocked)}
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                title={allLocked ? 'Unlock (Ctrl+L)' : 'Lock (Ctrl+L)'}
                aria-label={allLocked ? 'Unlock' : 'Lock'}
              >
                {allLocked ? <Lock size={12} className="text-[#FFD166]" /> : <LockOpen size={12} />}
              </button>
              <button
                type="button"
                onClick={() => useEditorStore.getState().duplicateSelection()}
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                title="Duplicate (Ctrl+D)"
                aria-label="Duplicate"
              >
                <CopyPlus size={12} />
              </button>
              <button
                type="button"
                onClick={() => useEditorStore.getState().deleteSelection()}
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-red-500/20 hover:text-red-300 transition-colors cursor-pointer"
                title="Delete (Del)"
                aria-label="Delete"
              >
                <Trash2 size={12} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  setCtxMenu({ x: r.left, y: r.bottom + 6, kind: 'element' })
                }}
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
                title="More actions"
                aria-label="More actions"
              >
                <MoreHorizontal size={13} />
              </button>
            </div>
          )
        })()}

      {/* Inline shape / connector label editing overlay */}
      {isFocusedPane && editingShapeEl && shapeEditStyle && (
        <textarea
          className="cv-textarea-overlay"
          style={shapeEditStyle}
          value={editValue}
          autoFocus
          onChange={(e) => {
            const v = e.target.value
            setEditValue(v)
            if (editingShapeEl.type === 'line') {
              useEditorStore.getState().updateElementsLive([editingShapeEl.id], { label: v.trim() || undefined })
            } else {
              useEditorStore.getState().updateElementsLive([editingShapeEl.id], { text: v || undefined })
            }
          }}
          onBlur={() => void commitEditText()}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
              e.preventDefault()
              void commitEditText()
            }
            e.stopPropagation()
          }}
          onFocus={(e) => {
            const len = e.target.value.length
            e.target.setSelectionRange(len, len)
          }}
          aria-label={editingShapeEl.type === 'line' ? 'Edit connector label' : 'Edit shape text'}
        />
      )}

      {/* v0.6: table cell editing overlay */}
      {isFocusedPane && editingTable && editingCell && cellStyle && (
        <textarea
          className="cv-textarea-overlay"
          style={cellStyle}
          value={editValue}
          autoFocus
          onChange={(e) => {
            setEditValue(e.target.value)
            // live-update the cell so the rest of the table reflects typing
            const tb = editingTable
            const { row, col } = editingCell
            const cells = tb.cells.map((c, i) => (i === row * tb.cols + col ? { ...c, text: e.target.value } : c))
            useEditorStore.getState().updateElementsLive([tb.id], { cells })
          }}
          onPaste={(e) => {
            const raw = e.clipboardData?.getData('text/plain') ?? ''
            if (!raw.includes('\t') && !raw.includes('\n')) return
            e.preventDefault()
            const rowsData = raw
              .replace(/\r\n/g, '\n')
              .replace(/\r/g, '\n')
              .trim()
              .split('\n')
              .filter(Boolean)
              .map((line) => (line.includes('\t') ? line.split('\t') : line.split(',')).map((c) => c.trim()))
            if (!rowsData.length) return
            const tb = editingTable
            const startR = editingCell.row
            const startC = editingCell.col
            const maxPasteCols = Math.max(...rowsData.map((r) => r.length))
            const nextRows = Math.min(30, Math.max(tb.rows, startR + rowsData.length))
            const nextCols = Math.min(16, Math.max(tb.cols, startC + maxPasteCols))
            const avgColW = Math.round(tb.width / Math.max(1, tb.cols))
            const nextColWidths = Array.from({ length: nextCols }, (_, c) => tb.colWidths[c] ?? avgColW)
            const nextWidth = nextColWidths.reduce((a, b) => a + b, 0)
            const nextHeight = Math.round(nextRows * (tb.height / Math.max(1, tb.rows)))
            const nextCells: typeof tb.cells = []
            for (let r = 0; r < nextRows; r++) {
              for (let c = 0; c < nextCols; c++) {
                const existing = r < tb.rows && c < tb.cols ? tb.cells[r * tb.cols + c] : undefined
                const pasted =
                  r >= startR && r < startR + rowsData.length && c >= startC && c < startC + (rowsData[r - startR]?.length ?? 0)
                    ? rowsData[r - startR][c - startC]
                    : undefined
                nextCells.push({
                  ...(existing ?? { text: '' }),
                  ...(pasted !== undefined ? { text: pasted } : {}),
                })
              }
            }
            useEditorStore.getState().updateElements([tb.id], {
              rows: nextRows,
              cols: nextCols,
              cells: nextCells,
              colWidths: nextColWidths,
              width: nextWidth,
              height: nextHeight,
            })
            setEditValue(rowsData[0]?.[0] ?? '')
          }}
          onBlur={() => void commitEditText()}
          onKeyDown={(e) => {
            if (e.key === 'Tab') {
              e.preventDefault()
              const total = editingTable.rows * editingTable.cols
              const cur = editingCell.row * editingTable.cols + editingCell.col
              const next = (cur + (e.shiftKey ? -1 : 1) + total) % total
              const nr = Math.floor(next / editingTable.cols)
              const nc = next % editingTable.cols
              setEditingCell({ id: editingTable.id, row: nr, col: nc })
              setEditValue(editingTable.cells[next]?.text ?? '')
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const nr = Math.max(0, Math.min(editingTable.rows - 1, editingCell.row + (e.key === 'ArrowDown' ? 1 : -1)))
              const nextIdx = nr * editingTable.cols + editingCell.col
              setEditingCell({ id: editingTable.id, row: nr, col: editingCell.col })
              setEditValue(editingTable.cells[nextIdx]?.text ?? '')
            } else if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
              e.preventDefault()
              void commitEditText()
            }
            e.stopPropagation()
          }}
          onFocus={(e) => {
            const len = e.target.value.length
            e.target.setSelectionRange(len, len)
          }}
          aria-label="Edit table cell"
        />
      )}

      {/* Direct PowerPoint-style live animation preview & full-deck simulation right on the main canvas */}
      {isFocusedPane && canvasAnimPlayback && (
        <CanvasLiveAnimOverlay
          pages={pages}
          currentPage={currentPage}
          designWidth={mainWidth}
          designHeight={mainHeight}
          panX={pan.x}
          panY={pan.y}
          slideWidthPx={pw * zoom}
          slideHeightPx={ph * zoom}
        />
      )}
    </div>
  )
}
