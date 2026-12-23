'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { X, Keyboard, Eye, Replace, ImagePlus, FileText, FolderKanban, Layers, Columns2, ArrowLeftRight, Link2, Send } from 'lucide-react'
import { NaixteFileManagerDialog } from '@/naixte/components/NaixteFileManagerDialog'
import { NaixteLivePresenterPane } from '@/naixte/components/NaixteLivePresenterPane'
import {
  getVisibleSlides,
  openPresenterChannel,
  postPresenterMessage,
  rawToVisibleSlideIndex,
  type BlankMode,
} from '@/naixte/presenter-sync'
import { useAppStore } from '@/store/app-store'
import { useEditorStore, type PanelId } from '@/store/editor-store'
import { readPastedElements, capturePastedImage, fileFromClipboard } from '@/lib/clipboard/system-clipboard'
import { TopBar } from './TopBar'
import { LeftRail } from './LeftRail'
import { ContextToolbar, PageContextToolbar } from './PropertiesBar'
import { PageBar } from './PageBar'
import { ZoomControls } from './ZoomControls'
import { PreviewOverlay } from './PreviewOverlay'
import { PresenterOverlay } from './PresenterOverlay'
import { GridViewOverlay } from './GridViewOverlay'
import { FindReplaceDialog } from './FindReplaceDialog'
import { QuickInsertPalette } from './QuickInsertPalette'
import { TemplatesPanel } from './panels/TemplatesPanel'
import { ElementsPanel } from './panels/ElementsPanel'
import { DiagramsPanel } from './panels/DiagramsPanel'
import { TextPanel } from './panels/TextPanel'
import { UploadsPanel } from './panels/UploadsPanel'
import { PhotosPanel } from './panels/PhotosPanel'
import { VideosPanel } from './panels/VideosPanel'
import { AudioPanel } from './panels/AudioPanel'
import { BrandPanel } from './panels/BrandPanel'
import { ToolsPanel } from './panels/ToolsPanel'
import { ProjectsPanel } from './panels/ProjectsPanel'
import { AppsPanel } from './panels/AppsPanel'
import { BackgroundPanel } from './panels/BackgroundPanel'
import { EditPagePanel } from './panels/EditPagePanel'
import { LayersPanel } from './panels/LayersPanel'
import { captureThumbnail, canvasBridge } from './canvas/canvas-bridge'
import { addLine, addShape, addText } from './add-element'
import { CropDialog } from './CropDialog'
import { useIsMobile } from '@/hooks/use-mobile'
import { useCollab } from '@/hooks/use-collab'
import { useComments, markAllCommentsRead } from '@/hooks/use-comments'
import { CommentsPanel } from './CommentsPanel'
import { AnimatePanel } from './AnimatePanel'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { toast } from '@/hooks/use-toast'
import { DEFAULT_BRAND, type BrandKit, type DesignRecord, type ImageElement, type PageData, type ShapeElement } from '@/lib/types'
import { isPowerClipShape } from '@/lib/canva-power-ops'
import { ensureDocumentFonts } from '@/lib/fonts/loader'

const CanvasStage = dynamic(() => import('./canvas/CanvasStage'), { ssr: false })

// v0.13 (P4): hidden plugin service iframes — mounted only when the
// open design actually contains plugin elements and the install
// list says the plugin is enabled. Flag-off instances fetch once,
// get 503, and never download the frame chunk at all.
const PluginServiceLayer = dynamic(() => import('./apps/PluginServiceLayer').then((m) => m.PluginServiceLayer), { ssr: false })

const PANEL_TITLES: Record<Exclude<PanelId, null>, string> = {
  templates: 'Templates',
  elements: 'Elements',
  diagrams: 'Diagrams',
  text: 'Text',
  brand: 'Brand',
  uploads: 'Uploads',
  photos: 'Photos',
  videos: 'Videos',
  audio: 'Audio',
  tools: 'Tools',
  projects: 'Projects',
  apps: 'Apps',
  background: 'Replace',
  'edit-page': 'Edit Page',
  layers: 'Layers',
}

const SHORTCUTS: [string, string][] = [
  ['T / R / C / L', 'Add text / rectangle / circle / line'],
  ['/ or Ctrl + /', 'Quick insert & command palette'],
  ['Ctrl + Z / Ctrl + Shift + Z', 'Undo / redo'],
  ['Ctrl + S', 'Save design'],
  ['Ctrl + Alt + S', 'Save a version snapshot'],
  ['Ctrl + D', 'Duplicate selection'],
  ['Ctrl + C / X / V', 'Copy / cut / paste elements'],
  ['Ctrl + Alt + C / V', 'Copy style / apply copied style'],
  ['Ctrl + G / Ctrl + Shift + G', 'Group / ungroup selection'],
  ['Ctrl + A', 'Select all elements'],
  ['Alt + Shift + L', 'Lock / unlock selection'],
  ['Ctrl + ] / [', 'Bring forward / send backward'],
  ['Shift + Ctrl + ] / [', 'Bring to front / send to back'],
  ['Delete / Backspace', 'Delete unlocked selection'],
  ['Arrows (+ Shift ×10)', 'Nudge selection'],
  ['Ctrl + 0 / Ctrl + 1', 'Fit to screen / 100% zoom'],
  ['+ / −', 'Zoom in / out'],
  ['Space + drag', 'Pan the canvas'],
  ['Drag on empty canvas', 'Marquee (box) select'],
  ['Double-click text', 'Edit text'],
  ['Double-click layer name', 'Rename layer'],
  ['Ctrl + K', 'File & Multi-Screen Manager'],
  ['Ctrl + \\', 'Split 2 Tab Edit Paralel'],
  ['V', 'Select tool'],
  ['Shift + R', 'Show / hide rulers'],
  ['Drag from a ruler', 'Pull out a guide line'],
  ['Ctrl + F', 'Find & replace text across slides'],
  ['/', 'Quick insert element / diagram'],
  ['Alt + drag', 'Duplicate element while dragging'],
  ['Double-click group', 'Edit child inside group'],
  ['Escape', 'Deselect / close'],
  ['Ctrl + mouse wheel', 'Zoom at cursor'],
]

export default function Editor() {
  const pendingDesign = useAppStore((s) => s.pendingDesign)
  const goDashboard = useAppStore((s) => s.goDashboard)
  const loadDesign = useEditorStore((s) => s.loadDesign)
  const designId = useEditorStore((s) => s.designId)
  const readOnly = useEditorStore((s) => s.readOnly)
  const panel = useEditorStore((s) => s.panel)
  const setPanel = useEditorStore((s) => s.setPanel)
  const dirty = useEditorStore((s) => s.dirty)
  const saving = useEditorStore((s) => s.saving)
  const version = useEditorStore((s) => s.version)
  const savedAt = useEditorStore((s) => s.savedAt)
  const isMobile = useIsMobile()
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const pageSelected = useEditorStore((s) => s.pageSelected)
  const replacingElementId = useEditorStore((s) => s.replacingElementId)
  const setReplacingElementId = useEditorStore((s) => s.setReplacingElementId)
  const powerClipShapeId = useEditorStore((s) => s.powerClipShapeId)
  const setPowerClipShapeId = useEditorStore((s) => s.setPowerClipShapeId)
  const commentsOpen = useEditorStore((s) => s.commentsOpen)
  const animateOpen = useEditorStore((s) => s.animateOpen)
  const setAnimateOpen = useEditorStore((s) => s.setAnimateOpen)
  const splitView = useEditorStore((s) => s.splitView)
  const splitRatio = useEditorStore((s) => s.splitRatio)
  const setSplitRatio = useEditorStore((s) => s.setSplitRatio)
  const syncSplitZoom = useEditorStore((s) => s.syncSplitZoom)
  const toggleSyncSplitZoom = useEditorStore((s) => s.toggleSyncSplitZoom)
  const swapSplitPanes = useEditorStore((s) => s.swapSplitPanes)
  const transferSelectionToOtherPane = useEditorStore((s) => s.transferSelectionToOtherPane)
  const activePane = useEditorStore((s) => s.activePane)
  const switchActivePane = useEditorStore((s) => s.switchActivePane)
  const standbyDoc = useEditorStore((s) => s.standbyDoc)
  const setStandbyDoc = useEditorStore((s) => s.setStandbyDoc)
  const panePages = useEditorStore((s) => s.panePages)
  const setFileManagerOpen = useEditorStore((s) => s.setFileManagerOpen)
  const openSameDesignSplit = useEditorStore((s) => s.openSameDesignSplit)
  const toggleSplitView = useEditorStore((s) => s.toggleSplitView)
  const splitDesignId = useEditorStore((s) => s.splitDesignId)
  const pausedPresentation = useEditorStore((s) => s.pausedPresentation)
  const presentOpen = useEditorStore((s) => s.presentOpen)
  const designWidth = useEditorStore((s) => s.width)
  const designHeight = useEditorStore((s) => s.height)
  const designName = useEditorStore((s) => s.designName)
  const splitMainRef = useRef<HTMLDivElement>(null)
  const splitDragCleanupRef = useRef<(() => void) | null>(null)
  const livePlayKeyRef = useRef(0)
  const [presenterPaneWidth, setPresenterPaneWidth] = useState(380)

  useEffect(() => {
    return () => {
      splitDragCleanupRef.current?.()
      splitDragCleanupRef.current = null
    }
  }, [])

  // v0.3.1: image crop dialog (opened from the toolbar or context menu)
  const cropTargetId = useEditorStore((s) => s.cropTargetId)
  const closeCrop = useEditorStore((s) => s.closeCrop)
  const cropPages = useEditorStore((s) => s.pages)
  const cropPageIdx = useEditorStore((s) => s.currentPage)
  const cropElement = cropTargetId
    ? (cropPages[cropPageIdx]?.elements.find(
        (e) => e.id === cropTargetId && (e.type === 'image' || (isPowerClipShape(e) && Boolean(e.imageFill?.src)))
      ) as ImageElement | ShapeElement | undefined)
    : undefined

  const loadedRef = useRef(false)

  // ── v0.5: real-time collaboration session for the open design ──
  useCollab()

  // ── v0.5: comments (live refresh) ──
  useComments()

  // ── load pending design (from dashboard or live MCP open) ───
  useEffect(() => {
    if (!loadedRef.current) {
      loadedRef.current = true
      if (pendingDesign) {
        loadDesign(pendingDesign)
        if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('split') === '1') {
          useEditorStore.getState().openSameDesignSplit()
        }
      } else if (!designId) {
        // no design to open → back home
        goDashboard()
      }
      return
    }
    // If openEditor(newDesign) was triggered while Editor is already mounted (e.g. MCP rail),
    // switch smoothly to the new design instead of staying stuck on the previous one.
    if (pendingDesign && pendingDesign.id !== useEditorStore.getState().designId) {
      loadDesign(pendingDesign)
    }
  }, [pendingDesign, designId, loadDesign, goDashboard])

  // ── v0.17 (Wave 2): on-demand webfonts (debounced so live drags/typing don't scan 40+ slides per frame) ──
  useEffect(() => {
    const timer = window.setTimeout(() => ensureDocumentFonts(cropPages), 350)
    return () => window.clearTimeout(timer)
  }, [cropPages])

  // Keep distinct Split target document loaded in standbyDoc so BOTH CanvasStages stay live
  useEffect(() => {
    if (!splitView || !splitDesignId || splitDesignId === designId) return
    if (standbyDoc?.designId === splitDesignId) return
    let cancelled = false
    const inactivePane: 1 | 2 = activePane === 1 ? 2 : 1
    const targetIdx = useEditorStore.getState().panePages[inactivePane] ?? 0
    void fetch(`/api/designs/${encodeURIComponent(splitDesignId)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('load failed'))))
      .then((doc: DesignRecord) => {
        if (!cancelled && doc && Array.isArray(doc.pages)) {
          setStandbyDoc(doc, targetIdx)
          ensureDocumentFonts(doc.pages)
        }
      })
      .catch(() => {
        if (!cancelled) toast({ title: 'Gagal memuat dokumen layar pembanding', variant: 'destructive' })
      })
    return () => {
      cancelled = true
    }
  }, [splitView, splitDesignId, designId, standbyDoc?.designId, activePane, setStandbyDoc])

  // ── Paket Q/S: auto-sync & explicit push to Monitor 2 Audience screen while editing ──
  const pushLiveSlideToAudience = useCallback(
    (targetIdx?: number, opts?: { blankMode?: BlankMode }) => {
      if (!pausedPresentation || presentOpen) return
      const st = useEditorStore.getState()
      const presId = pausedPresentation.designId
      if (!presId) return
      const isPresentingActiveDoc = st.designId === presId
      const rawPresPages = isPresentingActiveDoc
        ? cropPages
        : st.standbyDoc?.designId === presId
          ? st.standbyDoc.pages
          : null
      if (!rawPresPages || !rawPresPages.length) return
      const { pages: visPages, origIndices } = getVisibleSlides(rawPresPages)
      if (!visPages.length) return
      const presWidth = isPresentingActiveDoc ? designWidth : (st.standbyDoc?.width ?? designWidth)
      const presHeight = isPresentingActiveDoc ? designHeight : (st.standbyDoc?.height ?? designHeight)
      const presVersion = isPresentingActiveDoc ? version : (st.standbyDoc?.version ?? version)
      const ch = openPresenterChannel(presId)
      if (!ch) return
      const desiredRawIdx = typeof targetIdx === 'number' ? targetIdx : pausedPresentation.index
      const nextVisIdx = rawToVisibleSlideIndex(origIndices, desiredRawIdx)
      const livePageId = visPages[nextVisIdx]?.id
      const liveInk = (livePageId ? st.presenterInkByDesign[presId]?.[livePageId] : undefined) ?? []
      // Only bump playKey when explicitly navigating slides so live edits never flash/remount Monitor 2!
      if (typeof targetIdx === 'number') livePlayKeyRef.current += 1
      const effectiveBlank: BlankMode = opts?.blankMode ?? pausedPresentation.blankMode ?? 'none'
      postPresenterMessage(ch, {
        kind: 'SYNC_STATE',
        designId: presId,
        index: nextVisIdx,
        fromIndex: null,
        step: typeof targetIdx === 'number' ? 0 : pausedPresentation.step,
        playKey: livePlayKeyRef.current,
        pagesVersion: presVersion,
        withTransition: typeof targetIdx === 'number',
        blankMode: effectiveBlank,
        pages: visPages,
        width: presWidth,
        height: presHeight,
        timestamp: Date.now(),
        inkStrokes: liveInk,
      })
      ch.close()
    },
    [pausedPresentation, presentOpen, version, cropPages, designWidth, designHeight]
  )

  useEffect(() => {
    if (!pausedPresentation || !pausedPresentation.liveSync || presentOpen) return
    if (designId !== pausedPresentation.designId) return
    const timer = window.setTimeout(() => pushLiveSlideToAudience(), 180)
    return () => window.clearTimeout(timer)
  }, [pausedPresentation, presentOpen, designId, pushLiveSlideToAudience])

  // Auto-hydrate Brand Kit on editor mount so ColorMenu & FontDropdown immediately reflect saved brand colours/fonts
  useEffect(() => {
    let active = true
    try {
      const saved = localStorage.getItem('naixte:brandkit')
      if (saved) {
        useEditorStore.getState().setBrand({ ...DEFAULT_BRAND, ...(JSON.parse(saved) as Partial<BrandKit>) })
      }
    } catch { /* ignore */ }
    fetch('/api/brand-kits?summary=1', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: { kits?: Array<Partial<BrandKit>> } | null) => {
        if (!active || !b?.kits?.length) return
        const merged = { ...DEFAULT_BRAND, ...b.kits[0] }
        useEditorStore.getState().setBrand(merged)
        try { localStorage.setItem('naixte:brandkit', JSON.stringify(merged)) } catch { /* ignore */ }
      })
      .catch(() => { /* offline — keep localStorage kit */ })
    return () => { active = false }
  }, [])

  // ── autosave ───────────────────────────────────────────────
  // v0.9: view-only designs (owned by another account) never autosave —
  // the API would refuse with 403 anyway; skipping keeps the console
  // clean and the “saved” indicator honest.
  const persistOfflineDoc = useCallback(async () => {
    const state = useEditorStore.getState()
    if (!state.designId || state.readOnly) return
    try {
      const { putDoc } = await import('@/lib/collab/offline-store')
      const { getActiveCollabSession } = await import('@/hooks/use-collab')
      await putDoc({
        designId: state.designId,
        name: state.designName,
        width: state.width,
        height: state.height,
        pages: state.pages,
        baseUpdatedAt: state.baseUpdatedAt,
        seq: getActiveCollabSession()?.lastSeq ?? 0,
        savedAt: Date.now(),
      })
      // Also back up dirty Split View standby document so cross-file edits survive offline/reload
      const sb = state.standbyDoc
      if (sb?.dirty && !sb.readOnly && sb.designId && sb.designId !== state.designId) {
        await putDoc({
          designId: sb.designId,
          name: sb.designName,
          width: sb.width,
          height: sb.height,
          pages: sb.pages,
          baseUpdatedAt: sb.baseUpdatedAt,
          seq: 0,
          savedAt: Date.now(),
        })
      }
    } catch {
      /* IndexedDB unavailable — offline durability is best-effort */
    }
  }, [])

  const saveRetryTimerRef = useRef<number | null>(null)
  const saveRetryCountRef = useRef(0)
  const saveRef = useRef<((withThumbnail: boolean) => Promise<boolean>) | null>(null)

  const save = useCallback(
    async (withThumbnail: boolean): Promise<boolean> => {
      const state = useEditorStore.getState()
      if (!state.designId || state.saving || state.readOnly) return false
      if (saveRetryTimerRef.current) {
        window.clearTimeout(saveRetryTimerRef.current)
        saveRetryTimerRef.current = null
      }
      state.markSaving()
      try {
        let thumbnail: string | null = null
        // the thumbnail captures the page on screen; only slide 1 is the cover
        if (withThumbnail && state.currentPage === 0) {
          thumbnail = (await canvasBridge.captureThumbnail?.()) ?? (await captureThumbnail().catch(() => null))
        }
        const res = await fetch(`/api/designs/${state.designId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: state.designName,
            width: state.width,
            height: state.height,
            pages: state.pages,
            baseUpdatedAt: state.baseUpdatedAt,
            ...(thumbnail ? { thumbnail } : {}),
            // v0.32.1: the apply flow's pending contract rides THIS save —
            // the server normalizes it ('reject' mode: over-limit is
            // refused, never weakened) and verifies it against the
            // saved pages (proof, not a claim)
            ...(state.aiPendingProvenance ? { aiProvenance: state.aiPendingProvenance } : {}),
          }),
        })
        if (!res.ok) throw new Error('save failed')
        const saved = (await res.json()) as {
          updatedAt?: string
          merged?: boolean
          pages?: PageData[]
          aiProvenance?: unknown
          aiProvenanceRejected?: string
        }
        // loadDesign ran meanwhile (it drops our `saving` lock) — this answer
        // is not about the document that is open now
        const now = useEditorStore.getState()
        if (now.designId !== state.designId || !now.saving) return false
        // compared before the merge below, which replaces `pages` itself
        const edited =
          now.pages !== state.pages ||
          now.designName !== state.designName ||
          now.width !== state.width ||
          now.height !== state.height
        // v0.32.1: the contract was stored or explicitly rejected —
        // either way the pending payload is settled (a rejection is
        // surfaced, never silently retried into a weakened store)
        if (saved.aiProvenance !== undefined || saved.aiProvenanceRejected !== undefined) {
          if (saved.aiProvenanceRejected) {
            toast({
              title: 'AI contract not saved',
              description: saved.aiProvenanceRejected.slice(0, 160),
              variant: 'destructive',
            })
          }
          useEditorStore.getState().setAIPendingProvenance(null)
        }
        // v0.10: the server merged our pages with concurrent edits — adopt
        // the merged result (applying through the merge gate is a no-op for
        // our own content and pulls in the kept remote parts)
        if (saved.merged && Array.isArray(saved.pages) && saved.pages.length) {
          useEditorStore.getState().applyRemoteOp({
            seq: 0,
            id: `save-merge-${Date.now()}`,
            designId: state.designId,
            actorId: 'server-merge',
            kind: 'pages:replace',
            payload: { pages: saved.pages },
            createdAt: new Date().toISOString(),
          })
        }
        saveRetryCountRef.current = 0
        useEditorStore.getState().setBaseUpdatedAt(saved.updatedAt ?? null)
        useEditorStore.getState().markSaved(edited)
        // Server now holds the canonical copy; purge stale IndexedDB mirror when
        // no further local edits arrived in flight so reload never falsely flags "Recovered".
        if (!edited && typeof indexedDB !== 'undefined') {
          void import('@/lib/collab/offline-store').then(({ purge }) => purge(state.designId!)).catch(() => {})
        } else if (edited) {
          void persistOfflineDoc()
        }
        return true
      } catch (err) {
        console.error('Autosave failed', err)
        useEditorStore.setState({ saving: false })
        void persistOfflineDoc()
        // Schedule exponential backoff retry so a transient blip never leaves changes unsaved forever
        const attempt = saveRetryCountRef.current + 1
        saveRetryCountRef.current = attempt
        if (attempt <= 5 && typeof window !== 'undefined') {
          const delayMs = Math.min(30_000, 3000 * 2 ** (attempt - 1))
          saveRetryTimerRef.current = window.setTimeout(() => {
            saveRetryTimerRef.current = null
            const latest = useEditorStore.getState()
            if (latest.dirty && !latest.saving && !latest.readOnly && latest.designId === state.designId) {
              void saveRef.current?.(false)
            }
          }, delayMs)
        }
        return false
      }
    },
    [persistOfflineDoc]
  )

  useEffect(() => {
    saveRef.current = save
  }, [save])

  useEffect(() => {
    const onOnline = () => {
      const latest = useEditorStore.getState()
      if (latest.dirty && !latest.saving && !latest.readOnly && latest.designId) {
        saveRetryCountRef.current = 0
        void save(false)
      }
    }
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const latest = useEditorStore.getState()
      if (latest.dirty || latest.standbyDoc?.dirty) {
        e.preventDefault()
      }
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('beforeunload', onBeforeUnload)
      if (saveRetryTimerRef.current) {
        window.clearTimeout(saveRetryTimerRef.current)
        saveRetryTimerRef.current = null
      }
    }
  }, [save])

  // Autosave dirty Split View standby document so cross-file transfers persist automatically
  useEffect(() => {
    if (!standbyDoc?.dirty || standbyDoc.readOnly || !standbyDoc.designId || standbyDoc.designId === designId) return
    const targetId = standbyDoc.designId
    const t = window.setTimeout(() => {
      const sb = useEditorStore.getState().standbyDoc
      if (!sb || !sb.dirty || sb.readOnly || sb.designId !== targetId) return
      void fetch(`/api/designs/${encodeURIComponent(sb.designId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: sb.designName,
          width: sb.width,
          height: sb.height,
          pages: sb.pages,
          baseUpdatedAt: sb.baseUpdatedAt,
        }),
      })
        .then(async (r) => {
          if (!r.ok) return
          const saved = (await r.json().catch(() => ({}))) as { updatedAt?: string }
          useEditorStore.setState((cur) => {
            if (!cur.standbyDoc || cur.standbyDoc.designId !== targetId) return cur
            const stillEdited = cur.standbyDoc.version !== sb.version
            return {
              standbyDoc: {
                ...cur.standbyDoc,
                dirty: stillEdited,
                baseUpdatedAt: saved.updatedAt ?? cur.standbyDoc.baseUpdatedAt,
              },
            }
          })
        })
        .catch(() => {})
    }, 1800)
    return () => window.clearTimeout(t)
  }, [standbyDoc?.dirty, standbyDoc?.version, standbyDoc?.designId, standbyDoc?.readOnly, designId])

  // debounced autosave on changes; savedAt re-arms it for edits made while
  // a save was in flight (their own timer hit the `saving` guard)
  useEffect(() => {
    if (!dirty || !designId) return
    const t = setTimeout(() => void save(true), 1600)
    return () => clearTimeout(t)
  }, [dirty, designId, version, savedAt, save])

  // v0.10: offline mirror — persist the working document (debounced) on
  // every content mutation so a crash/reload/offline spell loses nothing
  useEffect(() => {
    if (!dirty || !designId) return
    const t = setTimeout(() => void persistOfflineDoc(), 700)
    return () => clearTimeout(t)
  }, [dirty, designId, version, persistOfflineDoc])

  // save when leaving the editor (including any dirty standby split doc)
  useEffect(() => {
    return () => {
      const { designId: leavingId, saving: inFlight, standbyDoc: sb } = useEditorStore.getState()
      if (typeof window !== 'undefined' && sb?.dirty && !sb.readOnly && sb.designId) {
        void fetch(`/api/designs/${encodeURIComponent(sb.designId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: sb.designName,
            pages: sb.pages,
            baseUpdatedAt: sb.baseUpdatedAt,
          }),
        }).catch(() => {})
      }
      const flush = () => {
        const state = useEditorStore.getState()
        if (leavingId && state.designId === leavingId && state.dirty) void save(false)
      }
      if (!inFlight) return flush()
      // save() refuses to overlap: wait for the running one, then send the rest
      const off = useEditorStore.subscribe((s) => {
        if (s.saving) return
        off()
        flush()
      })
    }
  }, [])

  // ── keyboard shortcuts ─────────────────────────────────────
  useEffect(() => {
    const isTyping = () => {
      const el = document.activeElement
      if (!el) return false
      const tag = el.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el as HTMLElement).isContentEditable
    }

    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      const state = useEditorStore.getState()

      // Do not intercept or mutate canvas elements while full-screen Presenter/Preview overlays are open
      if (state.presentOpen || state.previewOpen) return
      if (state.fileManagerOpen) {
        if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
          e.preventDefault()
          state.setFileManagerOpen(false)
        }
        return
      }

      if (e.key === 'Escape') {
        if (isTyping()) return
        if (state.quickInsertOpen) {
          state.setQuickInsertOpen(false)
          return
        }
        if (state.findReplaceOpen) {
          state.setFindReplaceOpen(false)
          return
        }
        if (state.gridViewOpen) {
          state.setGridViewOpen(false)
          return
        }
        if (state.powerClipShapeId) {
          state.setPowerClipShapeId(null)
          return
        }
        if (state.editingGroupId) {
          state.setEditingGroupId(null)
          return
        }
        if (state.replacingElementId) {
          state.setReplacingElementId(null)
          return
        }
        if (state.copiedStyle) {
          state.clearCopiedStyle()
          return
        }
        if (state.tool !== 'select') {
          state.setTool('select')
          return
        }
        state.clearSelection()
        return
      }
      // Feature 2: Ctrl+F opens Find & Replace across all slides
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        state.setFindReplaceOpen(true)
        return
      }
      // Ctrl+/ opens unified Quick-Insert & Command Palette
      if (mod && !e.altKey && (e.key === '/' || e.code === 'Slash')) {
        e.preventDefault()
        state.setQuickInsertOpen(!state.quickInsertOpen)
        return
      }
      // Paket R: Ctrl+K opens Workspace File Manager & Multi-Screen Picker
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        state.setFileManagerOpen(!state.fileManagerOpen, state.splitView ? state.activePane : 1)
        return
      }
      if (isTyping()) return

      const curPage = state.pages[state.currentPage]
      const canMutate = !state.readOnly && state.editingMode === 'editing' && !curPage?.locked

      // Feature 5: `/` opens Canva-style Quick-Insert & Command Palette
      if (!mod && !e.altKey && e.key === '/') {
        e.preventDefault()
        state.setQuickInsertOpen(true)
        return
      }

      // Canva 1-key quick creation shortcuts (T text, R rect, C circle, L line)
      if (!mod && !e.shiftKey && !e.altKey && canMutate) {
        const k = e.key.toLowerCase()
        if (k === 't') {
          e.preventDefault()
          addText('body')
          return
        }
        if (k === 'r') {
          e.preventDefault()
          addShape('rect')
          return
        }
        if (k === 'c') {
          e.preventDefault()
          addShape('ellipse')
          return
        }
        if (k === 'l') {
          e.preventDefault()
          addLine('solid')
          return
        }
      }

      // Zoom shortcuts: Ctrl+0 (fit active pane to screen properly centered), Ctrl+1 (100%)
      if (mod && !e.shiftKey && !e.altKey && e.key === '0') {
        e.preventDefault()
        const fitter = canvasBridge.paneFitters[state.activePane] ?? canvasBridge.fitToScreen
        if (fitter) fitter()
        else state.fitToScreen()
        return
      }
      if (mod && !e.shiftKey && !e.altKey && e.key === '1') {
        e.preventDefault()
        state.resetZoom()
        return
      }
      // Split View focus hotkeys: Alt+1 / Alt+2 switch active pane cleanly
      if (!mod && e.altKey && !e.shiftKey && state.splitView && (e.key === '1' || e.key === '2')) {
        e.preventDefault()
        state.switchActivePane(e.key === '1' ? 1 : 2)
        return
      }

      // Format painter shortcuts: Ctrl+Alt+C copy style, Ctrl+Alt+V apply style
      if (mod && e.altKey && (e.code === 'KeyC' || e.key.toLowerCase() === 'c')) {
        e.preventDefault()
        if (state.selectedIds.length) {
          state.copyStyleFromSelection()
          toast({ title: 'Style copied — click any element or press Ctrl+Alt+V' })
        }
        return
      }
      if (mod && e.altKey && (e.code === 'KeyV' || e.key.toLowerCase() === 'v') && canMutate) {
        e.preventDefault()
        if (state.copiedStyle && state.selectedIds.length) {
          for (const targetId of state.selectedIds) {
            state.applyCopiedStyleTo(targetId)
          }
        }
        return
      }

      // Alt+Shift+L toggles Lock without hijacking browser address bar (Ctrl+L)
      if (!mod && e.altKey && e.shiftKey && (e.code === 'KeyL' || e.key.toLowerCase() === 'l') && canMutate && state.selectedIds.length) {
        e.preventDefault()
        const hasLocked = (curPage?.elements ?? []).some((el) => state.selectedIds.includes(el.id) && el.locked)
        state.setLock(state.selectedIds, !hasLocked)
        return
      }

      // v0.3.1: Shift+R toggles rulers & guides
      if (!mod && e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault()
        state.toggleRulers()
        return
      }
      // Paket Q: Ctrl+\ toggles 2-tab split workspace (locked while editing in active presentation mode)
      if (mod && e.key === '\\') {
        e.preventDefault()
        if (state.pausedPresentation && !state.presentOpen) {
          toast({
            title: 'Mode Split nonaktif saat Presentasi Live',
            description: 'Panel kiri dikhususkan untuk Kontrol Presentasi dan kanan untuk Edit.',
          })
          return
        }
        state.toggleSplitView()
        return
      }
      // canva: V switches back to the select tool
      if (!mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'v') {
        state.setTool('select')
        return
      }
      // v0.3.1: Ctrl+Alt+S saves a version snapshot
      if (mod && e.altKey && (e.code === 'KeyS' || e.key.toLowerCase() === 's')) {
        e.preventDefault()
        if (!state.readOnly) {
          state.saveVersion()
          toast({ title: 'Version saved' })
        }
        return
      }

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (!state.readOnly && state.editingMode === 'editing') {
          if (e.shiftKey) state.redo()
          else state.undo()
        }
        return
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        if (!state.readOnly && state.editingMode === 'editing') state.redo()
        return
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault()
        if (!state.readOnly) {
          void save(true).then((ok) => {
            if (ok) toast({ title: 'Design saved' })
            else if (!useEditorStore.getState().saving) toast({ title: 'Save failed — will retry automatically', variant: 'destructive' })
          })
        }
        return
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        if (canMutate) state.duplicateSelection()
        return
      }
      if (mod && e.key.toLowerCase() === 'c') {
        state.copySelection()
        return
      }
      if (mod && e.key.toLowerCase() === 'x') {
        state.copySelection()
        if (canMutate) state.deleteSelection()
        return
      }
      // NOTE: Ctrl+V is handled solely by the native `paste` listener below so elements never double-paste!
      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault()
        if (canMutate) {
          if (e.shiftKey) state.ungroupSelection()
          else state.groupSelection()
        }
        return
      }
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        const els = (curPage?.elements ?? []).filter((el) => !el.locked)
        state.setSelection(els.map((el) => el.id))
        return
      }
      if (mod && (e.code === 'BracketRight' || e.code === 'BracketLeft' || e.key === ']' || e.key === '[' || e.key === '}' || e.key === '{')) {
        e.preventDefault()
        if (canMutate && state.selectedIds.length) {
          const forward = e.code === 'BracketRight' || e.key === ']' || e.key === '}'
          state.moveLayers(state.selectedIds, forward ? (e.shiftKey ? 'front' : 'up') : (e.shiftKey ? 'back' : 'down'))
        }
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (canMutate && state.selectedIds.length) {
          e.preventDefault()
          state.deleteSelection()
        }
        return
      }
      // undoable nudge (respects locked elements, locked page, and readOnly)
      if (e.key.startsWith('Arrow') && canMutate && state.selectedIds.length) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        const movable = (curPage?.elements ?? []).filter((el) => state.selectedIds.includes(el.id) && !el.locked)
        if (!movable.length) return
        if (!e.repeat) state.pushHistory()
        for (const el of movable) {
          state.updateElementsLive([el.id], { x: Math.round(el.x + dx), y: Math.round(el.y + dy) })
        }
        return
      }
      if (e.key === '+' || e.key === '=') state.zoomIn()
      if (e.key === '-') state.zoomOut()
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [save])

  // ── v0.14 (D2): the paste pipeline ─────────────────────────
  // ONE native handler (the keydown path can't read clipboardData):
  //   1. an OS image file (screenshots, "copy image") → image element
  //      through the uploads-library rail (D1), embed as fallback
  //   2. a NAIXTE envelope (custom MIME, or the text/plain fallback
  //      Firefox writes) → sanitized elements — cross-tab copy
  //   3. otherwise the internal clipboard (same-tab latency path)
  // Read-only designs never paste; typing surfaces keep their default.
  useEffect(() => {
    const isTyping = () => {
      const el = document.activeElement
      if (!el) return false
      const tag = el.tagName
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el as HTMLElement).isContentEditable
    }
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping()) return
      const state = useEditorStore.getState()
      if (
        state.readOnly ||
        state.editingMode !== 'editing' ||
        state.presentOpen ||
        state.previewOpen ||
        state.fileManagerOpen ||
        state.pages[state.currentPage]?.locked
      ) {
        return
      }
      const dt = e.clipboardData
      if (!dt) return

      // read EVERYTHING synchronously — the DataTransfer is neutered
      // the moment this handler returns (async continuations see '');
      // for files that means starting the byte read inside the handler
      const img = capturePastedImage(dt)
      const els = readPastedElements(dt)

      // 1. OS image → the media-store library rail (D1)
      if (img) {
        e.preventDefault()
        void (async () => {
          try {
            const file = await fileFromClipboard(img)
            const { uploadImageToLibrary, addImageFromFile, addImageFromSrc } = await import('@/components/editor/add-element')
            try {
              const { src, w, h } = await uploadImageToLibrary(file)
              addImageFromSrc(src, w, h)
            } catch {
              // library rail failed (quota/offline) → document embed
              await addImageFromFile(file).catch(() => undefined)
            }
          } catch {
            toast({ title: 'Gagal menempel gambar dari clipboard', variant: 'destructive' })
          }
        })()
        return
      }
      // 2. NAIXTE envelope (cross-tab / cross-window copy)
      if (els.length) {
        e.preventDefault()
        state.pasteElements(els)
        return
      }
      // 3. internal clipboard — the same-tab fast path
      if (state.hasInternalClipboard()) {
        e.preventDefault()
        state.pasteClipboard()
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  // ── drag & drop image files onto the canvas ───────────────
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
      }
    }
    const onDrop = async (e: DragEvent) => {
      const files = e.dataTransfer?.files
      if (!files?.length) return
      e.preventDefault()
      // If dropped onto a specific Split View pane, activate that pane first!
      const dropTarget = e.target as HTMLElement | null
      const paneEl = dropTarget?.closest?.('[data-split-pane]') as HTMLElement | null
      const dropPane = paneEl?.dataset.splitPane === '2' ? 2 : paneEl?.dataset.splitPane === '1' ? 1 : null
      if (dropPane && useEditorStore.getState().splitView && useEditorStore.getState().activePane !== dropPane) {
        useEditorStore.getState().switchActivePane(dropPane)
      }
      const st = useEditorStore.getState()
      if (st.readOnly || st.pages[st.currentPage]?.locked) {
        toast({ title: st.readOnly ? 'View-only mode' : 'Page is locked', variant: 'destructive' })
        return
      }
      try {
        const { addImageFromFile, fillFrameAt, readImageFile, inferMediaKind } = await import('./add-element')
        const images = Array.from(files).filter((f) => inferMediaKind(f) === 'image')
        if (!images.length) return
        const { canvasBridge } = await import('./canvas/canvas-bridge')
        let ok = 0
        let filled = 0
        let failed = 0
        for (const file of images) {
          try {
            const { src, w, h } = await readImageFile(file)
          // CorelDRAW PowerClip: if a shape is in PowerClip mode, drop fills it directly
          const pcId = useEditorStore.getState().powerClipShapeId
          if (pcId) {
            useEditorStore.getState().setShapePowerClip(pcId, {
              src,
              naturalWidth: w,
              naturalHeight: h,
              offsetX: 0,
              offsetY: 0,
              scale: 1,
            })
            filled += 1
            ok += 1
            continue
          }
          // v0.6: dropping over a frame fills the frame instead of adding an image
          // Compute coordinates relative to the canvas container (fixes LeftRail & Split Pane 2 offset!)
          const stageContainer = canvasBridge.stage?.container()?.getBoundingClientRect()
          const relX = stageContainer ? e.clientX - stageContainer.left : e.clientX
          const relY = stageContainer ? e.clientY - stageContainer.top : e.clientY
          const pageX = (relX - canvasBridge.pan.x) / canvasBridge.zoom
          const pageY = (relY - canvasBridge.pan.y) / canvasBridge.zoom
          if (fillFrameAt(pageX, pageY, src, w, h)) {
            filled += 1
            ok += 1
            continue
          }
          await addImageFromFile(file)
          ok += 1
        } catch {
          failed += 1
        }
      }
        if (filled) toast({ title: `Frame filled with ${filled} image${filled > 1 ? 's' : ''}` })
        else if (ok) toast({ title: `${ok} image${ok > 1 ? 's' : ''} added` })
        else if (failed) toast({ title: 'Could not add dropped image', variant: 'destructive' })
      } catch {
        toast({ title: 'Could not add dropped image', variant: 'destructive' })
      }
    }
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  // ── render panel ───────────────────────────────────────────
  const renderPanel = () => {
    switch (panel) {
      case 'templates': return <TemplatesPanel />
      case 'elements': return <ElementsPanel />
      case 'diagrams': return <DiagramsPanel />
      case 'text': return <TextPanel />
      case 'uploads': return <UploadsPanel />
      case 'photos': return <PhotosPanel />
      case 'videos': return <VideosPanel />
      case 'audio': return <AudioPanel />
      case 'brand': return <BrandPanel />
      case 'tools': return <ToolsPanel />
      case 'projects': return <ProjectsPanel />
      case 'apps': return <AppsPanel />
      case 'background': return <BackgroundPanel />
      case 'edit-page': return <EditPagePanel />
      case 'layers': return <LayersPanel />
      default: return null
    }
  }

  const hasPanel = panel !== null

  const pane1IsActive = !splitView || isMobile || activePane === 1
  const isDistinctStandby = Boolean(standbyDoc && standbyDoc.designId && standbyDoc.designId !== designId)
  const pane1Name = pane1IsActive
    ? designName
    : isDistinctStandby && standbyDoc
      ? standbyDoc.designName
      : designName
  const pane1Idx = pane1IsActive ? cropPageIdx : panePages[1] ?? 0
  const pane1Total = pane1IsActive
    ? cropPages.length
    : isDistinctStandby && standbyDoc
      ? standbyDoc.pages.length
      : cropPages.length

  const pane2Name = !pane1IsActive
    ? designName
    : isDistinctStandby && standbyDoc
      ? standbyDoc.designName
      : designName
  const pane2Idx = !pane1IsActive
    ? cropPageIdx
    : isDistinctStandby && standbyDoc
      ? standbyDoc.currentPage
      : panePages[2] ?? 0
  const pane2Total = !pane1IsActive
    ? cropPages.length
    : isDistinctStandby && standbyDoc
      ? standbyDoc.pages.length
      : cropPages.length

  const pane1Dirty = pane1IsActive ? dirty : Boolean(isDistinctStandby && standbyDoc?.dirty)
  const pane2Dirty = !pane1IsActive ? dirty : Boolean(isDistinctStandby && standbyDoc?.dirty)
  const pane1ReadOnly = pane1IsActive ? readOnly : Boolean(isDistinctStandby && standbyDoc?.readOnly)
  const pane2ReadOnly = !pane1IsActive ? readOnly : Boolean(isDistinctStandby && standbyDoc?.readOnly)

  const handleTransferToOtherPane = () => {
    const targetTab = activePane === 1 ? 2 : 1
    const moved = transferSelectionToOtherPane()
    if (moved > 0) {
      toast({ title: `${moved} elemen dikirim ke Tab ${targetTab}` })
    } else {
      toast({
        title: `Tidak dapat mengirim ke Tab ${targetTab}`,
        description: 'Pastikan ada elemen yang dipilih dan Tab tujuan tidak terkunci/read-only.',
        variant: 'destructive',
      })
    }
  }

  const isPresenterEditLayout = Boolean(pausedPresentation && !presentOpen && !isMobile)
  const effectiveSplitView = splitView && !isMobile && !isPresenterEditLayout

  const renderPaneSurface = (pane: 1 | 2) => {
    const paneFocused = !effectiveSplitView || activePane === pane
    return (
      <div className="flex-1 relative min-w-0 min-h-0">
        {/* Canva-2026 floating contextual toolbar (Object OR Page/Paper) centered at top of canvas */}
        {!isMobile && paneFocused && (selectedIds.length > 0 || pageSelected) && (
          <div className="hidden md:flex pointer-events-none absolute inset-x-3 top-3 z-30 justify-center">
            <div className="pointer-events-auto max-w-full min-w-0" onMouseDown={(e) => e.stopPropagation()}>
              {selectedIds.length > 0 ? <ContextToolbar variant="floating" /> : <PageContextToolbar />}
            </div>
          </div>
        )}

        {/* Active CorelDRAW PowerClip mode banner */}
        {paneFocused && powerClipShapeId && (
          <div className="pointer-events-none absolute inset-x-3 top-16 z-30 flex justify-center">
            <div
              data-testid="powerclip-mode-banner"
              className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#02C0CC]/45 bg-[#0F1E26]/95 px-3.5 py-1.5 text-[11.5px] font-medium text-[#A5F3FC] shadow-[0_6px_22px_rgba(0,0,0,0.45)] backdrop-blur-md"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <ImagePlus size={13} className="text-[#02C0CC] shrink-0" />
              <span>Mode PowerClip aktif — tarik sudut untuk besarkan/kecilkan, tarik kanan ke kiri untuk mirror, atau klik Crop</span>
              <button
                type="button"
                onClick={() => setPowerClipShapeId(null)}
                className="ml-1 rounded-full bg-[#02C0CC] hover:bg-[#06D3E0] px-2.5 py-0.5 text-[11px] font-bold text-[#0F1116] transition-colors"
              >
                Selesai
              </button>
            </div>
          </div>
        )}
        {/* Active Replace-in-place mode banner */}
        {paneFocused && replacingElementId && (
          <div className="pointer-events-none absolute inset-x-3 top-16 z-30 flex justify-center">
            <div
              data-testid="replace-mode-banner"
              className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#A855F7]/40 bg-[#1B1328]/95 px-3.5 py-1.5 text-[11.5px] font-medium text-[#E9D5FF] shadow-[0_6px_22px_rgba(0,0,0,0.45)] backdrop-blur-md"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <Replace size={13} className="text-[#02C0CC] shrink-0" />
              <span>Mode Replace aktif — klik objek baru di panel kiri (ukuran &amp; posisi tetap sama)</span>
              <button
                type="button"
                onClick={() => setReplacingElementId(null)}
                className="ml-1 rounded-full bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[11px] font-semibold text-white transition-colors"
              >
                Batal
              </button>
            </div>
          </div>
        )}
        <CanvasStage pane={effectiveSplitView ? pane : undefined} />
        <PageBar pane={effectiveSplitView ? pane : undefined} />
        <ZoomControls pane={effectiveSplitView ? pane : undefined} />
        {paneFocused && <PluginServiceLayer />}
      </div>
    )
  }

  return (
    <div className="h-screen w-full flex flex-col bg-[#0F1015] overflow-hidden">
      <TopBar onSave={async () => { await save(true) }} onShortcuts={() => setShortcutsOpen(true)} />
      {readOnly && (
        <div className="flex items-center justify-center gap-2 bg-[#3B2A00] border-b border-[#F59E0B]/25 px-4 py-1.5 text-[12px] text-[#FBBF24]" role="status">
          <Eye size={13} /> View-only — this design belongs to another account. Sign in as its owner to edit it.
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* desktop rail — mount conditionally so hooks/MCP sync never double-fire */}
        {!isMobile && (
          <div className="flex">
            <LeftRail vertical />
          </div>
        )}

        {/* v0.5: comments panel — replaces the tool panel while open */}
        {commentsOpen ? (
          <aside
            className={
              isMobile
                ? 'fixed inset-x-0 bottom-14 top-14 z-40 bg-[#16181D] shadow-2xl flex flex-col'
                : 'w-[340px] bg-[#16181D] border-r border-white/[0.07] flex flex-col shrink-0'
            }
          >
            <CommentsPanel />
          </aside>
        ) : (
          <>
        {/* panel — desktop: sidebar; mobile: overlay sheet */}
        {hasPanel && (
          <aside
            className={
              isMobile
                ? 'fixed inset-x-0 bottom-14 top-14 z-40 bg-[#16181D] shadow-2xl flex flex-col'
                : 'w-[320px] bg-[#16181D] border-r border-white/[0.07] flex flex-col shrink-0'
            }
          >
            {isMobile && (
              <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.07] shrink-0">
                <h2 className="font-bold text-sm text-white">{PANEL_TITLES[panel]}</h2>
                <Button variant="ghost" size="icon" className="rounded-full text-white hover:bg-white/10 hover:text-white" onClick={() => setPanel(null)} aria-label="Close panel">
                  <X size={16} />
                </Button>
              </div>
            )}
            <div className="flex-1 min-h-0">{renderPanel()}</div>
          </aside>
        )}
          </>
        )}

        {/* canvas workspace:
            - During active Presentation-Edit: LEFT = Dedicated Live Presenter Control Pane, RIGHT = Full Single-Pane Editor (Split View locked!)
            - Normal editing: Single-Pane OR 2-Tab Equal Split Workspace */}
        <div ref={splitMainRef} className="flex-1 min-w-0 min-h-0 flex">
          {isPresenterEditLayout && (
            <>
              <NaixteLivePresenterPane onPushSlide={pushLiveSlideToAudience} widthPx={presenterPaneWidth} />
              <div
                role="separator"
                tabIndex={0}
                aria-orientation="vertical"
                aria-label="Geser lebar panel Kontrol Presentasi (klik 2x untuk reset)"
                title="Geser lebar panel Kontrol Presentasi · Klik 2x untuk reset"
                onDoubleClick={() => setPresenterPaneWidth(380)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault()
                    setPresenterPaneWidth((w) => Math.max(290, w - 24))
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault()
                    setPresenterPaneWidth((w) => Math.min(560, w + 24))
                  } else if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setPresenterPaneWidth(380)
                  }
                }}
                onMouseDown={(e) => {
                  e.preventDefault()
                  const startX = e.clientX
                  const startW = presenterPaneWidth
                  document.body.classList.add('select-none')
                  const onMove = (mv: MouseEvent) => {
                    const nextW = Math.max(290, Math.min(560, startW + (mv.clientX - startX)))
                    setPresenterPaneWidth(nextW)
                  }
                  const cleanup = () => {
                    document.body.classList.remove('select-none')
                    window.removeEventListener('mousemove', onMove)
                    window.removeEventListener('mouseup', cleanup)
                    splitDragCleanupRef.current = null
                  }
                  splitDragCleanupRef.current?.()
                  splitDragCleanupRef.current = cleanup
                  window.addEventListener('mousemove', onMove)
                  window.addEventListener('mouseup', cleanup)
                }}
                className="w-1.5 bg-emerald-400/20 hover:bg-emerald-400 focus:bg-emerald-400 focus:outline-none transition-colors cursor-col-resize shrink-0"
              />
            </>
          )}
          <main
            data-split-pane="1"
            className={
              effectiveSplitView && activePane === 1
                ? 'relative min-w-0 min-h-0 flex flex-col ring-1 ring-inset ring-[#02C0CC]/70'
                : 'relative flex-1 min-w-0 min-h-0 flex flex-col'
            }
            style={effectiveSplitView ? { width: `${Math.round(splitRatio * 100)}%` } : undefined}
            aria-label={isPresenterEditLayout ? 'Editor Kanvas (Mode Presentasi)' : 'Design canvas Tab 1'}
          >
            {effectiveSplitView && (
              <div
                onClick={(e) => {
                  if (!(e.target as HTMLElement).closest('button') && activePane !== 1) switchActivePane(1)
                }}
                className="h-[42px] px-3 border-b border-white/10 bg-[#181B24] flex items-center justify-between gap-2 shrink-0"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => switchActivePane(1)}
                    className={
                      activePane === 1
                        ? 'inline-flex items-center gap-1 rounded-md bg-[#02C0CC]/25 border border-[#02C0CC]/60 px-2 py-0.5 text-[10.5px] font-bold text-cyan-200 shrink-0 cursor-pointer'
                        : 'inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[10.5px] font-bold text-white/75 shrink-0 cursor-pointer'
                    }
                    title="Aktifkan Tab 1 (Alt+1)"
                  >
                    <FileText size={11} /> {activePane === 1 ? 'Tab 1 · Aktif' : 'Tab 1'}
                  </button>
                  <span className="truncate text-[11px] font-semibold text-white/85">{pane1Name}</span>
                  {pane1Dirty && (
                    <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" title="Belum tersimpan" aria-label="Unsaved changes" />
                  )}
                  {pane1ReadOnly && (
                    <span className="rounded bg-amber-500/20 border border-amber-400/35 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200 shrink-0">
                      View-only
                    </span>
                  )}
                  <span className="text-white/45 font-mono text-[10.5px] shrink-0">
                    Slide {pane1Idx + 1}/{pane1Total}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {activePane === 1 && selectedIds.length > 0 && !pane2ReadOnly && (
                    <button
                      type="button"
                      onClick={handleTransferToOtherPane}
                      className="inline-flex items-center gap-1 rounded-md bg-cyan-500/20 border border-cyan-400/45 hover:bg-cyan-500/35 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 cursor-pointer"
                      title="Salin elemen terpilih ke slide aktif di Tab 2"
                    >
                      <Send size={10} /> Ke Tab 2
                    </button>
                  )}
                  {Boolean(splitDesignId && splitDesignId !== designId) && (
                    <button
                      type="button"
                      onClick={() => openSameDesignSplit()}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 border border-emerald-400/35 hover:bg-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 cursor-pointer"
                      title="Kerjakan file ini di kedua layar"
                    >
                      <Layers size={10} /> File Sama
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setFileManagerOpen(true, 1)}
                    className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 hover:bg-white/15 px-2 py-0.5 text-[10.5px] font-medium text-white/85 cursor-pointer"
                    title="Pilih File untuk Tab 1 (Ctrl+K)"
                  >
                    <FolderKanban size={11} className="text-[#02C0CC]" /> Pilih File
                  </button>
                </div>
              </div>
            )}
            {renderPaneSurface(1)}
          </main>

          {effectiveSplitView && (
            <>
              <div
                role="separator"
                tabIndex={0}
                aria-orientation="vertical"
                aria-label="Geser batas split workspace (klik 2x untuk reset 50/50)"
                title="Geser untuk ubah lebar · Klik 2x untuk 50/50 · Panah Kiri/Kanan"
                onDoubleClick={() => setSplitRatio(0.5)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault()
                    setSplitRatio(splitRatio - 0.04)
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault()
                    setSplitRatio(splitRatio + 0.04)
                  } else if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    setSplitRatio(0.5)
                  }
                }}
                onMouseDown={(e) => {
                  e.preventDefault()
                  document.body.classList.add('select-none')
                  const onMove = (mv: MouseEvent) => {
                    const rect = splitMainRef.current?.getBoundingClientRect()
                    if (!rect || rect.width <= 0) return
                    setSplitRatio((mv.clientX - rect.left) / rect.width)
                  }
                  const cleanup = () => {
                    document.body.classList.remove('select-none')
                    window.removeEventListener('mousemove', onMove)
                    window.removeEventListener('mouseup', cleanup)
                    splitDragCleanupRef.current = null
                  }
                  splitDragCleanupRef.current?.()
                  splitDragCleanupRef.current = cleanup
                  window.addEventListener('mousemove', onMove)
                  window.addEventListener('mouseup', cleanup)
                }}
                className="w-1.5 bg-white/10 hover:bg-[#02C0CC] focus:bg-[#02C0CC] focus:outline-none transition-colors cursor-col-resize shrink-0"
              />
              <section
                data-split-pane="2"
                className={
                  activePane === 2
                    ? 'flex-1 min-w-0 min-h-0 flex flex-col ring-1 ring-inset ring-[#02C0CC]/70'
                    : 'flex-1 min-w-0 min-h-0 flex flex-col border-l border-white/10'
                }
                aria-label="Design canvas Tab 2"
                data-testid="naixte-split-pane"
              >
                <div
                  onClick={(e) => {
                    if (!(e.target as HTMLElement).closest('button') && activePane !== 2) switchActivePane(2)
                  }}
                  className="h-[42px] px-3 border-b border-white/10 bg-[#181B24] flex items-center justify-between gap-2 shrink-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => switchActivePane(2)}
                      className={
                        activePane === 2
                          ? 'inline-flex items-center gap-1 rounded-md bg-[#02C0CC]/25 border border-[#02C0CC]/60 px-2 py-0.5 text-[10.5px] font-bold text-cyan-200 shrink-0 cursor-pointer'
                          : 'inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-0.5 text-[10.5px] font-bold text-white/75 shrink-0 cursor-pointer'
                      }
                      title="Aktifkan Tab 2 (Alt+2)"
                    >
                      <Columns2 size={11} /> {activePane === 2 ? 'Tab 2 · Aktif' : 'Tab 2'}
                    </button>
                    <span className="truncate text-[11px] font-semibold text-white/85">{pane2Name}</span>
                    {pane2Dirty && (
                      <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" title="Belum tersimpan" aria-label="Unsaved changes" />
                    )}
                    {pane2ReadOnly && (
                      <span className="rounded bg-amber-500/20 border border-amber-400/35 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200 shrink-0">
                        View-only
                      </span>
                    )}
                    <span className="text-white/45 font-mono text-[10.5px] shrink-0">
                      Slide {pane2Idx + 1}/{pane2Total}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {activePane === 2 && selectedIds.length > 0 && !pane1ReadOnly && (
                      <button
                        type="button"
                        onClick={handleTransferToOtherPane}
                        className="inline-flex items-center gap-1 rounded-md bg-cyan-500/20 border border-cyan-400/45 hover:bg-cyan-500/35 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 cursor-pointer"
                        title="Salin elemen terpilih ke slide aktif di Tab 1"
                      >
                        <Send size={10} /> Ke Tab 1
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={swapSplitPanes}
                      className="p-1 rounded-md border border-white/10 bg-white/5 hover:bg-white/15 text-white/75 hover:text-white cursor-pointer"
                      title="Tukar posisi Tab 1 ⇄ Tab 2"
                      aria-label="Tukar posisi Tab 1 dan Tab 2"
                    >
                      <ArrowLeftRight size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={toggleSyncSplitZoom}
                      className={
                        syncSplitZoom
                          ? 'p-1 rounded-md border border-[#02C0CC]/60 bg-[#02C0CC]/20 text-cyan-200 cursor-pointer'
                          : 'p-1 rounded-md border border-white/10 bg-white/5 hover:bg-white/15 text-white/65 hover:text-white cursor-pointer'
                      }
                      title={syncSplitZoom ? 'Kunci Zoom aktif (zoom disinkronkan antara Tab 1 & Tab 2)' : 'Sinkronkan zoom Tab 1 & Tab 2'}
                      aria-label="Sinkronkan zoom Tab 1 dan Tab 2"
                      aria-pressed={syncSplitZoom}
                    >
                      <Link2 size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setFileManagerOpen(true, 2)}
                      className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 hover:bg-white/15 px-2 py-0.5 text-[10.5px] font-medium text-white/85 cursor-pointer"
                      title="Pilih File untuk Tab 2 (Ctrl+K)"
                      data-testid="split-file-picker-btn"
                    >
                      <FolderKanban size={11} className="text-[#02C0CC]" /> Pilih File
                    </button>
                    <button
                      type="button"
                      onClick={toggleSplitView}
                      className="p-1 rounded text-white/55 hover:text-white hover:bg-white/10 cursor-pointer"
                      title="Tutup Split View (Ctrl+\)"
                      aria-label="Tutup Split View"
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
                {renderPaneSurface(2)}
              </section>
            </>
          )}
        </div>

        {/* v0.5: Animate panel — canva-style right side panel */}
        {animateOpen && (
          <aside className="w-[300px] bg-[#16181D] border-l border-white/[0.07] flex flex-col shrink-0 hidden md:flex">
            <AnimatePanel onClose={() => setAnimateOpen(false)} />
          </aside>
        )}
      </div>

      {/* mobile contextual action bar (canva mobile: bottom bar on selection) */}
      {isMobile && selectedIds.length > 0 && (
        <div className="fixed inset-x-0 bottom-14 z-40">
          <ContextToolbar variant="mobile" />
        </div>
      )}

      {/* mobile rail */}
      {isMobile && (
        <div className="border-t border-white/[0.07]">
          <LeftRail vertical={false} />
        </div>
      )}

      {/* save indicator (mobile) */}
      {isMobile && saving && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 text-xs bg-[#7630D7] text-white px-3 py-1 rounded-full">
          Saving…
        </div>
      )}

      <PreviewOverlay />
      {/* v0.18 (Wave 3): present with speaker notes */}
      <PresenterOverlay />
      {/* Canva-parity overlays: Grid View, Find & Replace, / Quick-Insert */}
      <GridViewOverlay />
      <FindReplaceDialog />
      <QuickInsertPalette />
      <NaixteFileManagerDialog />

      {/* v0.3.1: image crop dialog */}
      {cropElement && (
        <CropDialog element={cropElement} open onOpenChange={(o) => { if (!o) closeCrop() }} />
      )}

      <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <DialogContent className="rounded-[28px] bg-[#16181D] border-white/10 text-white sm:max-w-sm max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold">
              <Keyboard size={18} className="text-[#02C0CC]" /> Keyboard shortcuts
            </DialogTitle>
          </DialogHeader>
          <div className="divide-y divide-white/[0.07] overflow-y-auto cv-scroll-dark pr-1">
            {SHORTCUTS.map(([keys, label]) => (
              <div key={keys} className="flex items-center justify-between py-2 gap-2">
                <span className="text-[13px] text-white/70">{label}</span>
                <kbd className="text-[11px] font-semibold bg-white/[0.08] border border-white/10 rounded-md px-2 py-1 shrink-0">{keys}</kbd>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
