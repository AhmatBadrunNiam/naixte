'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crosshair,
  Eraser,
  ExternalLink,
  EyeOff,
  Highlighter,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Monitor,
  NotebookPen,
  Pen,
  Pencil,
  Play,
  Radio,
  RotateCcw,
  Send,
  Snowflake,
  Square,
  Timer,
  X,
  ZoomIn,
} from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { Button } from '@/components/ui/button'
import { DesignPreview } from '@/components/design-preview'
import { cn } from '@/lib/utils'
import { pageSize } from '@/lib/editor-utils'
import { usePlayback, usePlaybackKeys } from './use-playback'
import {
  openAudienceWindow,
  openPresenterChannel,
  postPresenterMessage,
  type BlankMode,
  type PresenterChannelMessage,
  type PresenterInkStroke,
  type PresenterLaserPoint,
} from '@/naixte/presenter-sync'
import type { TextElement } from '@/lib/types'
import { toast } from '@/hooks/use-toast'

const PreviewStage = dynamic(() => import('./canvas/preview-stage'), { ssr: false })
const TransitionStage = dynamic(() => import('./canvas/transition-stage'), { ssr: false })

function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}

/**
 * PowerPoint+ Dual-Screen Operator Presenter Console:
 * - Monitor 1 (Operator): Interactive live stage + Pen/Highlighter/Laser ink synced to Monitor 2,
 *   Blackout/Whiteout/Freeze/Zoom/Grid, Speaker Notes with A-/A+, Wall Clock + Timer,
 *   Live "Versi Layar Audience" check monitor, and bottom visual All-Slides Filmstrip
 *   (clicking any slide thumbnail enters 2-Tab Split Edit directly on that slide while
 *   keeping Monitor 2 presentation uninterrupted!).
 */
export function PresenterOverlay() {
  const open = useEditorStore((s) => s.presentOpen)
  const designId = useEditorStore((s) => s.designId) ?? ''
  const paused = useEditorStore((s) => s.pausedPresentation)
  if (!open) return null
  // Key by designId + session startedAt (never by paused.index, so slide shifts never remount!)
  return (
    <PresenterOverlayInner
      key={`presenter-${designId}-${paused?.startedAt ?? 0}`}
    />
  )
}

function PresenterOverlayInner() {
  const designId = useEditorStore((s) => s.designId) ?? ''
  const rawPages = useEditorStore((s) => s.pages)
  const version = useEditorStore((s) => s.version)
  const width = useEditorStore((s) => s.width)
  const height = useEditorStore((s) => s.height)
  const readOnly = useEditorStore((s) => s.readOnly)
  const currentPage = useEditorStore((s) => s.currentPage)
  const paused = useEditorStore((s) => s.pausedPresentation)
  const storedInkMap = useEditorStore((s) => (designId ? s.presenterInkByDesign[designId] : undefined))
  const setPresenterPageInk = useEditorStore((s) => s.setPresenterPageInk)
  const updateElements = useEditorStore((s) => s.updateElements)
  const pausePresentationToEdit = useEditorStore((s) => s.pausePresentationToEdit)
  const endPresentationSession = useEditorStore((s) => s.endPresentationSession)

  const visibleEntries = useMemo(() => {
    const shown = rawPages.map((p, origIdx) => ({ p, origIdx })).filter(({ p }) => !p.hidden)
    return shown.length > 0 ? shown : rawPages.map((p, origIdx) => ({ p, origIdx }))
  }, [rawPages])
  const pages = useMemo(() => visibleEntries.map((e) => e.p), [visibleEntries])

  const desiredOrigIdx = paused ? paused.index : currentPage
  const initialIdx = useMemo(() => {
    const exact = visibleEntries.findIndex((e) => e.origIdx === desiredOrigIdx)
    if (exact >= 0) return exact
    const nextVis = visibleEntries.findIndex((e) => e.origIdx > desiredOrigIdx)
    return nextVis >= 0 ? nextVis : 0
  }, [visibleEntries, desiredOrigIdx])
  const initialStep = paused ? paused.step : 0

  const {
    index: safeIndex,
    fromIndex,
    steps,
    step,
    next,
    prev,
    goTo,
    atStart,
    atEnd,
    stage,
  } = usePlayback(pages, initialIdx, initialStep)

  const [notesOpen, setNotesOpen] = useState(true)
  const [notesFontSize, setNotesFontSize] = useState(14)
  const [quickEditOpen, setQuickEditOpen] = useState(false)
  const [allSlidesGridOpen, setAllSlidesGridOpen] = useState(false)
  const [filmstripMode, setFilmstripMode] = useState<'edit' | 'jump'>('edit')
  const [blankMode, setBlankMode] = useState<BlankMode>(paused?.blankMode ?? 'none')
  const [pointerTool, setPointerTool] = useState<'advance' | 'laser' | 'pen' | 'highlighter'>('advance')
  const [inkColor, setInkColor] = useState('#EF4444')
  const [zoomed, setZoomed] = useState(false)
  const [isFs, setIsFs] = useState(false)
  const [jumpDigits, setJumpDigits] = useState('')
  const jumpTimerRef = useRef<number | null>(null)
  const [laser, setLaser] = useState<PresenterLaserPoint>({ x: 0.5, y: 0.5, visible: false })
  const [activeStrokeEntry, setActiveStrokeEntry] = useState<{ pageId: string; stroke: PresenterInkStroke } | null>(null)
  const [audienceConnected, setAudienceConnected] = useState(Boolean(paused?.audienceOpen))
  const [liveSync, setLiveSync] = useState(paused?.liveSync ?? true)
  const [pausedSyncPages, setPausedSyncPages] = useState<typeof pages | null>(() =>
    paused?.liveSync === false ? pages : null
  )
  const [pausedAtVersion, setPausedAtVersion] = useState(version)

  const [startedAt, setStartedAt] = useState<number>(() => paused?.startedAt || Date.now())
  const [elapsed, setElapsed] = useState<number>(() => (paused?.startedAt ? Date.now() - paused.startedAt : 0))
  const [clockLabel, setClockLabel] = useState<string>('')
  const [running, setRunning] = useState(true)

  const channelRef = useRef<BroadcastChannel | null>(null)
  const navRef = useRef({ next, prev })
  useEffect(() => {
    navRef.current = { next, prev }
  }, [next, prev])
  const [frozenSnapshot, setFrozenSnapshot] = useState<{
    pages: typeof pages
    index: number
    step: number
    playKey: number
    blankMode: BlankMode
    inkStrokes: PresenterInkStroke[]
  } | null>(null)

  const page = pages[safeIndex]
  const pageInk = useMemo(() => (page ? storedInkMap?.[page.id] ?? [] : []), [storedInkMap, page])
  const activeStroke = activeStrokeEntry && page && activeStrokeEntry.pageId === page.id ? activeStrokeEntry.stroke : null
  const ps = useMemo(
    () => (page ? pageSize(page, width, height) : { width, height }),
    [page, width, height]
  )

  // Track browser fullscreen state cleanly
  useEffect(() => {
    const onFs = () => setIsFs(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  const enterEditOnSlide = useCallback(
    (editSlideIdx: number) => {
      const st = useEditorStore.getState()
      const origLiveIdx = visibleEntries[safeIndex]?.origIdx ?? safeIndex
      const origTargetIdx = visibleEntries[editSlideIdx]?.origIdx ?? Math.max(0, Math.min(editSlideIdx, Math.max(0, rawPages.length - 1)))
      if (origTargetIdx !== origLiveIdx) {
        st.setCurrentPage(origLiveIdx)
        st.openSameDesignSplit(origTargetIdx)
        st.switchActivePane(2)
      } else {
        if (!st.splitView) st.openSameDesignSplit()
      }
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
      pausePresentationToEdit({
        index: origLiveIdx,
        editPageIndex: origTargetIdx,
        step,
        startedAt: running ? startedAt : Date.now() - elapsed,
        liveSync: false, // keep Monitor 2 rock-solid uninterrupted while Operator edits
        audienceOpen: audienceConnected,
        blankMode,
      })
      toast({
        title: `Edit Slide ${origTargetIdx + 1} di Multi-Screen (Presentasi Live di Slide ${origLiveIdx + 1})`,
        description: 'Presentasi tetap aman berjalan; klik PgUp/PgDn atau Monitor 2 tetap berpindah normal.',
      })
    },
    [visibleEntries, rawPages.length, pausePresentationToEdit, safeIndex, step, startedAt, running, elapsed, audienceConnected, blankMode]
  )

  // Esc pauses cleanly into Full Editor on current slide instead of destroying session
  const pauseToEditor = useCallback(() => {
    const origLiveIdx = visibleEntries[safeIndex]?.origIdx ?? safeIndex
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    pausePresentationToEdit({
      index: origLiveIdx,
      step,
      startedAt: running ? startedAt : Date.now() - elapsed,
      liveSync,
      audienceOpen: audienceConnected,
      blankMode,
    })
    toast({
      title: `Presentasi aktif di Slide ${origLiveIdx + 1} (Mode Editor)`,
      description: 'Menu Live Presenter tetap tampil di atas agar remote PPT & Monitor 2 tetap jalan aman.',
    })
  }, [visibleEntries, pausePresentationToEdit, safeIndex, step, startedAt, running, elapsed, liveSync, audienceConnected, blankMode])

  const endCompletely = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    if (channelRef.current && designId) {
      postPresenterMessage(channelRef.current, { kind: 'CLOSE_AUDIENCE', designId })
    }
    endPresentationSession()
  }, [designId, endPresentationSession])

  const handleEscape = useCallback(() => {
    if (jumpDigits) {
      setJumpDigits('')
      return
    }
    if (allSlidesGridOpen) {
      setAllSlidesGridOpen(false)
      return
    }
    if (quickEditOpen) {
      setQuickEditOpen(false)
      return
    }
    pauseToEditor()
  }, [jumpDigits, allSlidesGridOpen, quickEditOpen, pauseToEditor])

  usePlaybackKeys(next, prev, handleEscape)

  const toggleFreeze = useCallback(() => {
    if (blankMode === 'frozen') {
      setFrozenSnapshot(null)
      setBlankMode('none')
      return
    }
    setFrozenSnapshot({
      pages,
      index: safeIndex,
      step,
      playKey: stage.playKey,
      blankMode: 'frozen',
      inkStrokes: activeStroke ? [...pageInk, activeStroke] : pageInk,
    })
    setBlankMode('frozen')
  }, [blankMode, pages, safeIndex, step, stage.playKey, pageInk, activeStroke])

  const toggleBlank = useCallback((mode: 'black' | 'white') => {
    setFrozenSnapshot(null)
    setBlankMode((m) => (m === mode ? 'none' : mode))
  }, [])

  const clearCurrentInk = useCallback(() => {
    if (!page || !designId) return
    setPresenterPageInk(designId, page.id, [])
  }, [page, designId, setPresenterPageInk])

  const undoLastInk = useCallback(() => {
    if (!page || !designId || !pageInk.length) return
    setPresenterPageInk(designId, page.id, pageInk.slice(0, -1))
  }, [page, designId, pageInk, setPresenterPageInk])

  const emitLaser = useCallback(
    (nextLaser: PresenterLaserPoint) => {
      setLaser(nextLaser)
      if (designId && channelRef.current) {
        postPresenterMessage(channelRef.current, { kind: 'LASER', designId, laser: nextLaser })
      }
    },
    [designId]
  )

  // PowerPoint hotkeys: N=Notes, E=Quick Edit, F=Freeze, B=Blackout, W=Whiteout,
  // L=Laser, P=Pen, H=Highlighter, C=Clear Ink, Z=Zoom, G=Grid, 0-9 + Enter = Jump to slide N
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest?.('textarea, input, select') || target?.isContentEditable) return
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault()
        setJumpDigits((prevDigits) => (prevDigits + e.key).slice(0, 3))
        if (jumpTimerRef.current) window.clearTimeout(jumpTimerRef.current)
        jumpTimerRef.current = window.setTimeout(() => setJumpDigits(''), 2000)
        return
      }
      if (e.key === 'Enter' && jumpDigits) {
        e.preventDefault()
        e.stopPropagation()
        const targetSlide = parseInt(jumpDigits, 10)
        setJumpDigits('')
        if (jumpTimerRef.current) window.clearTimeout(jumpTimerRef.current)
        if (Number.isFinite(targetSlide) && targetSlide >= 1 && targetSlide <= pages.length) {
          goTo(targetSlide - 1)
        }
        return
      }
      const k = e.key.toLowerCase()
      if (k === 'n') {
        e.preventDefault()
        setNotesOpen((v) => !v)
      } else if (k === 'e' && !readOnly) {
        e.preventDefault()
        setQuickEditOpen((v) => !v)
      } else if (k === 'f') {
        e.preventDefault()
        toggleFreeze()
      } else if (k === 'b' || e.key === '.') {
        e.preventDefault()
        toggleBlank('black')
      } else if (k === 'w') {
        e.preventDefault()
        toggleBlank('white')
      } else if (k === 'l') {
        e.preventDefault()
        setPointerTool((t) => {
          const nextTool = t === 'laser' ? 'advance' : 'laser'
          if (nextTool !== 'laser') emitLaser({ x: 0.5, y: 0.5, visible: false })
          return nextTool
        })
      } else if (k === 'p') {
        e.preventDefault()
        setInkColor('#EF4444')
        setPointerTool((t) => (t === 'pen' ? 'advance' : 'pen'))
      } else if (k === 'h') {
        e.preventDefault()
        setInkColor('#FACC15')
        setPointerTool((t) => (t === 'highlighter' ? 'advance' : 'highlighter'))
      } else if (k === 'c') {
        e.preventDefault()
        clearCurrentInk()
      } else if (k === 'z') {
        e.preventDefault()
        setZoomed((z) => !z)
      } else if (k === 'g') {
        e.preventDefault()
        setAllSlidesGridOpen((g) => !g)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      if (jumpTimerRef.current) window.clearTimeout(jumpTimerRef.current)
    }
  }, [readOnly, toggleFreeze, toggleBlank, clearCurrentInk, emitLaser, jumpDigits, pages.length, goTo])

  // Wall-clock + elapsed timer tick
  useEffect(() => {
    const updateClock = () => {
      const now = new Date()
      setClockLabel(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
      if (running) setElapsed(Date.now() - startedAt)
    }
    const id = window.setInterval(updateClock, 500)
    const init = window.setTimeout(updateClock, 0)
    return () => {
      window.clearInterval(id)
      window.clearTimeout(init)
    }
  }, [running, startedAt])

  const combinedInk = useMemo(
    () => (activeStroke ? [...pageInk, activeStroke] : pageInk),
    [pageInk, activeStroke]
  )

  // Structural sync payload excludes live 60Hz `activeStroke` so drawing never
  // structured-clones the entire `pages[]` deck across BroadcastChannel at 60fps!
  const syncPayload = useMemo(
    () =>
      designId
        ? {
            kind: 'SYNC_STATE' as const,
            designId,
            index: safeIndex,
            fromIndex,
            step,
            playKey: stage.playKey,
            pagesVersion: version,
            withTransition: stage.withTransition,
            blankMode,
            pages: liveSync || !pausedSyncPages ? pages : pausedSyncPages,
            width,
            height,
            timestamp: Date.now(),
            inkStrokes: pageInk,
          }
        : null,
    [designId, safeIndex, fromIndex, step, stage.playKey, version, stage.withTransition, blankMode, liveSync, pausedSyncPages, pages, width, height, pageInk]
  )
  const syncPayloadRef = useRef(syncPayload)
  useEffect(() => {
    syncPayloadRef.current = syncPayload
  }, [syncPayload])

  // Lightweight 60Hz ink broadcast (strokes only, zero deck serialization!)
  useEffect(() => {
    if (!designId || !channelRef.current) return
    postPresenterMessage(channelRef.current, {
      kind: 'INK_UPDATE',
      designId,
      inkStrokes: combinedInk,
    })
  }, [designId, combinedInk])

  // Sync Operator zoom state (Z) to Monitor 2
  useEffect(() => {
    if (!designId || !channelRef.current) return
    postPresenterMessage(channelRef.current, {
      kind: 'ZOOM_UPDATE',
      designId,
      zoomed,
    })
  }, [designId, zoomed])

  // Persistent BroadcastChannel connection (never torn down across slide/step changes!)
  useEffect(() => {
    if (!designId) return
    const ch = openPresenterChannel(designId)
    channelRef.current = ch
    if (!ch) return

    let lastPong = paused?.audienceOpen ? Date.now() : 0
    let connected = Boolean(paused?.audienceOpen)
    ch.onmessage = (ev: MessageEvent<PresenterChannelMessage>) => {
      const msg = ev.data
      if (!msg || msg.designId !== designId) return
      if (msg.kind === 'AUDIENCE_HELLO') {
        lastPong = Date.now()
        connected = true
        setAudienceConnected(true)
        if (syncPayloadRef.current) postPresenterMessage(ch, syncPayloadRef.current)
      } else if (msg.kind === 'AUDIENCE_PONG') {
        lastPong = Date.now()
        const wasDisconnected = !connected
        connected = true
        setAudienceConnected(true)
        if (wasDisconnected && syncPayloadRef.current) {
          postPresenterMessage(ch, syncPayloadRef.current)
        }
      } else if (msg.kind === 'AUDIENCE_CLOSED') {
        connected = false
        setAudienceConnected(false)
      } else if (msg.kind === 'AUDIENCE_NAV') {
        if (msg.delta > 0) navRef.current.next()
        else navRef.current.prev()
      } else if (msg.kind === 'BLANK_UPDATE') {
        setBlankMode(msg.blankMode)
      }
    }

    postPresenterMessage(ch, { kind: 'AUDIENCE_PING', designId })
    if (syncPayloadRef.current) postPresenterMessage(ch, syncPayloadRef.current)

    const pingTimer = window.setInterval(() => {
      postPresenterMessage(ch, { kind: 'AUDIENCE_PING', designId })
      if (lastPong > 0 && Date.now() - lastPong > 6500) {
        connected = false
        setAudienceConnected(false)
      }
    }, 2000)

    return () => {
      window.clearInterval(pingTimer)
      ch.close()
      channelRef.current = null
    }
  }, [designId])

  useEffect(() => {
    if (!syncPayload || !channelRef.current) return
    postPresenterMessage(channelRef.current, syncPayload)
  }, [syncPayload])

  const pushManualSync = useCallback(() => {
    setPausedSyncPages(pages)
    setPausedAtVersion(version)
    if (channelRef.current && designId) {
      postPresenterMessage(channelRef.current, {
        kind: 'SYNC_STATE',
        designId,
        index: safeIndex,
        fromIndex: null,
        step,
        playKey: stage.playKey,
        pagesVersion: version,
        withTransition: false,
        blankMode,
        pages,
        width,
        height,
        timestamp: Date.now(),
        inkStrokes: combinedInk,
      })
    }
    toast({ title: 'Perubahan slide dikirim ke Monitor 2' })
  }, [pages, version, designId, safeIndex, step, stage.playKey, blankMode, width, height, combinedInk])

  const handleOpenDualScreen = () => {
    if (!designId) return
    const win = openAudienceWindow(designId, safeIndex)
    if (!win) {
      toast({
        title: 'Popup diblokir browser',
        description: `Izinkan popup atau buka manual /present/${designId} di monitor kedua.`,
        variant: 'destructive',
      })
      return
    }
    setAudienceConnected(true)
    toast({
      title: 'Layar Audience dibuka!',
      description: 'Geser ke Proyektor / Monitor 2 dan tekan Fullscreen.',
    })
  }

  // Inline Quick-Fix text drafts keyed per slide:elementId
  const textElements = useMemo(
    () =>
      (page?.elements ?? [])
        .filter((el): el is TextElement => el.type === 'text' && el.visible !== false && el.text.trim().length > 0)
        .sort((a, b) => a.y - b.y || a.x - b.x),
    [page]
  )
  const [drafts, setDrafts] = useState<Record<string, string>>({})

  const applyQuickFix = (elId: string) => {
    const key = `${safeIndex}:${elId}`
    const nextText = drafts[key]
    if (nextText === undefined || readOnly) return
    const origIdx = visibleEntries[safeIndex]?.origIdx ?? safeIndex
    useEditorStore.getState().setCurrentPage(origIdx)
    updateElements([elId], { text: nextText })
    setDrafts((prevMap) => {
      const copy = { ...prevMap }
      delete copy[key]
      return copy
    })
    toast({
      title: liveSync ? 'Teks diperbarui & disinkronkan ke Monitor 2' : 'Teks diperbarui (Auto-Sync nonaktif)',
    })
  }

  const notes = page?.notes ?? ''
  const onNotesChange = (value: string) => {
    if (readOnly || !page) return
    useEditorStore.getState().setPageNotes(page.id, value)
  }

  const audienceCheckData =
    blankMode === 'frozen' && frozenSnapshot
      ? frozenSnapshot
      : { pages, index: safeIndex, step, playKey: stage.playKey, blankMode, inkStrokes: combinedInk }
  const audiencePage = audienceCheckData.pages[audienceCheckData.index] ?? page
  const hasUnsyncedChanges = !liveSync && version > pausedAtVersion

  const getNormCoords = (e: React.MouseEvent<HTMLDivElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect()
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height))),
    }
  }

  return (
    <div className="fixed inset-0 z-[100] bg-[#0B0C10] flex flex-col" role="dialog" aria-label="Presenter view">
      {/* PowerPoint+ Operator Top Bar */}
      <div className="h-13 flex items-center justify-between px-3 shrink-0 border-b border-white/10 bg-[#11131A] gap-2 overflow-x-auto cv-scroll-dark">
        <div className="flex items-center gap-2 text-sm font-semibold text-white/90 px-1 shrink-0">
          <Monitor size={15} className="text-[#02C0CC]" />
          <span>Presenter</span>
          <span className="text-white/50 font-normal text-xs tabular-nums">
            Slide {safeIndex + 1}/{pages.length}
            {steps > 0 && ` · Klik ${step}/${steps}`}
          </span>
          {clockLabel && (
            <span className="hidden xl:inline-flex items-center gap-1 rounded bg-white/5 px-2 py-0.5 text-[11px] text-white/65 tabular-nums">
              <Clock size={11} /> {clockLabel}
            </span>
          )}
        </div>

        {/* Center Multi-Screen & PowerPoint Pointer/Blanking Tools */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleOpenDualScreen}
            className={cn(
              'inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer',
              audienceConnected
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                : 'bg-[#02C0CC]/15 border-[#02C0CC]/45 text-cyan-200 hover:bg-[#02C0CC]/25'
            )}
            title="Buka Layar Audience terpisah untuk Monitor 2 / Proyektor"
            data-testid="open-audience-screen-btn"
          >
            {audienceConnected ? <Radio size={13} className="text-emerald-400 animate-pulse" /> : <ExternalLink size={13} />}
            <span>{audienceConnected ? 'Monitor 2 Aktif' : 'Buka Monitor 2'}</span>
          </button>
          {hasUnsyncedChanges && (
            <button
              type="button"
              onClick={pushManualSync}
              className="inline-flex items-center gap-1 h-8 px-2 rounded-lg text-[11px] font-semibold bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 cursor-pointer"
              title="Ada editan yang belum tayang ke Monitor 2 — klik untuk kirim sekarang"
            >
              <Send size={11} /> Kirim Perubahan
            </button>
          )}

          <div className="h-5 w-px bg-white/10 mx-0.5" />

          {/* Laser / Pen / Highlighter / Clear Ink */}
          <button
            type="button"
            onClick={() => {
              const nextTool = pointerTool === 'laser' ? 'advance' : 'laser'
              setPointerTool(nextTool)
              if (nextTool !== 'laser') emitLaser({ x: 0.5, y: 0.5, visible: false })
            }}
            className={cn(
              'inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs font-medium border cursor-pointer',
              pointerTool === 'laser'
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                : 'border-white/10 text-white/75 hover:bg-white/10'
            )}
            title="Laser Pointer merah (L)"
          >
            <Crosshair size={13} />
          </button>
          <button
            type="button"
            onClick={() => {
              setInkColor('#EF4444')
              setPointerTool((t) => (t === 'pen' ? 'advance' : 'pen'))
            }}
            className={cn(
              'inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs font-medium border cursor-pointer',
              pointerTool === 'pen'
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                : 'border-white/10 text-white/75 hover:bg-white/10'
            )}
            title="Pena Coretan Live ke Monitor 2 (P)"
          >
            <Pen size={13} />
          </button>
          <button
            type="button"
            onClick={() => {
              setInkColor('#FACC15')
              setPointerTool((t) => (t === 'highlighter' ? 'advance' : 'highlighter'))
            }}
            className={cn(
              'inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs font-medium border cursor-pointer',
              pointerTool === 'highlighter'
                ? 'bg-yellow-500/20 border-yellow-400/50 text-yellow-200'
                : 'border-white/10 text-white/75 hover:bg-white/10'
            )}
            title="Stabilo / Highlighter Live (H)"
          >
            <Highlighter size={13} />
          </button>
          {pageInk.length > 0 && (
            <>
              <button
                type="button"
                onClick={undoLastInk}
                className="inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs border border-white/10 text-white/75 hover:bg-white/10 cursor-pointer"
                title="Batalkan coretan terakhir"
              >
                <RotateCcw size={12} />
              </button>
              <button
                type="button"
                onClick={clearCurrentInk}
                className="inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs border border-white/10 text-white/75 hover:bg-white/10 cursor-pointer"
                title="Hapus semua coretan slide ini (C)"
              >
                <Eraser size={13} />
              </button>
            </>
          )}
          {(pointerTool === 'pen' || pointerTool === 'highlighter') && (
            <div className="hidden lg:flex items-center gap-1 px-1.5 py-1 rounded-lg bg-white/5 border border-white/10">
              {(pointerTool === 'pen' ? ['#EF4444', '#38BDF8', '#22C55E', '#FFFFFF'] : ['#FACC15', '#EC4899', '#34D399']).map(
                (col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setInkColor(col)}
                    className={cn(
                      'w-3.5 h-3.5 rounded-full border cursor-pointer transition-transform',
                      inkColor === col ? 'border-white scale-125' : 'border-white/25'
                    )}
                    style={{ backgroundColor: col }}
                    title={`Warna ${col}`}
                  />
                )
              )}
            </div>
          )}

          <div className="h-5 w-px bg-white/10 mx-0.5" />

          <button
            type="button"
            onClick={toggleFreeze}
            className={cn(
              'inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs font-medium border cursor-pointer',
              blankMode === 'frozen'
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                : 'border-white/10 text-white/75 hover:bg-white/10'
            )}
            title="Freeze Monitor 2 (F)"
          >
            <Snowflake size={13} />
            <span className="hidden xl:inline">Freeze</span>
          </button>
          <button
            type="button"
            onClick={() => toggleBlank('black')}
            className={cn(
              'inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs font-medium border cursor-pointer',
              blankMode === 'black'
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'border-white/10 text-white/75 hover:bg-white/10'
            )}
            title="Layar Hitam / Blackout (B)"
          >
            <EyeOff size={13} />
          </button>
          <button
            type="button"
            onClick={() => toggleBlank('white')}
            className={cn(
              'inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs font-medium border cursor-pointer',
              blankMode === 'white'
                ? 'bg-white text-black border-white'
                : 'border-white/10 text-white/75 hover:bg-white/10'
            )}
            title="Layar Putih / Whiteboard (W)"
          >
            <Square size={12} className="fill-current" />
          </button>
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className={cn(
              'inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs font-medium border cursor-pointer',
              zoomed ? 'bg-[#02C0CC]/25 border-[#02C0CC]/60 text-cyan-200' : 'border-white/10 text-white/75 hover:bg-white/10'
            )}
            title="Zoom Slide (Z)"
          >
            <ZoomIn size={13} />
          </button>
          <button
            type="button"
            onClick={() => setAllSlidesGridOpen((g) => !g)}
            className={cn(
              'inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs font-medium border cursor-pointer',
              allSlidesGridOpen ? 'bg-[#02C0CC]/25 border-[#02C0CC]/60 text-cyan-200' : 'border-white/10 text-white/75 hover:bg-white/10'
            )}
            title="Lihat Semua Slide dalam Grid (G)"
          >
            <LayoutGrid size={13} />
          </button>

          {!readOnly && (
            <>
              <button
                type="button"
                onClick={() => setQuickEditOpen((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs font-semibold border cursor-pointer',
                  quickEditOpen
                    ? 'bg-violet-500/25 border-violet-400/55 text-violet-200'
                    : 'bg-white/10 border-white/15 text-white hover:bg-white/15'
                )}
                title="Edit teks slide cepat (E)"
                data-testid="presenter-quick-edit-btn"
              >
                <Pencil size={12} />
                <span className="hidden lg:inline">Edit Cepat</span>
              </button>
              <button
                type="button"
                onClick={pauseToEditor}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 cursor-pointer"
                title="Buka Editor Penuh sementara Monitor 2 Presentasi tetap berjalan (Esc)"
                data-testid="presenter-pause-to-edit-btn"
              >
                <Play size={11} className="fill-current" />
                <span>Edit Kanvas</span>
              </button>
            </>
          )}
        </div>

        {/* Right Controls: Timer, Notes, Fullscreen, Akhiri */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => {
              setRunning((r) => {
                if (!r) setStartedAt(Date.now() - elapsed)
                return !r
              })
            }}
            className="flex items-center gap-1 h-8 px-2 rounded-lg text-xs text-white/75 hover:bg-white/10 cursor-pointer"
            title={running ? 'Pause timer' : 'Resume timer'}
          >
            <Timer size={13} />
            <span className="tabular-nums">{formatElapsed(elapsed)}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setStartedAt(Date.now())
              setElapsed(0)
            }}
            className="p-1.5 rounded-lg text-white/55 hover:text-white hover:bg-white/10 cursor-pointer"
            title="Reset Timer"
          >
            <RotateCcw size={12} />
          </button>
          <Button
            variant="ghost"
            size="icon"
            className={cn('rounded-full text-white hover:bg-white/15 hover:text-white h-8 w-8', notesOpen && 'bg-white/15 text-[#02C0CC]')}
            onClick={() => setNotesOpen((v) => !v)}
            aria-label="Toggle notes"
            title="Notes (N)"
          >
            <NotebookPen size={15} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full text-white hover:bg-white/15 hover:text-white h-8 w-8"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen()
              else void document.documentElement.requestFullscreen()
            }}
            aria-label={isFs ? 'Keluar Fullscreen' : 'Fullscreen'}
            title={isFs ? 'Keluar Fullscreen' : 'Fullscreen'}
          >
            {isFs ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </Button>
          <button
            type="button"
            onClick={endCompletely}
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-semibold text-rose-300 hover:bg-rose-500/20 border border-transparent hover:border-rose-500/35 cursor-pointer"
            aria-label="Close presenter view"
            title="Akhiri Presentasi & Tutup Monitor 2"
          >
            <Square size={11} className="fill-current" />
            <span className="hidden sm:inline">Akhiri</span>
          </button>
        </div>
      </div>

      {/* Main Operator Body */}
      <div className="flex-1 min-h-0 flex">
        {quickEditOpen && !readOnly && (
          <aside className="w-[310px] shrink-0 border-r border-white/10 bg-[#12141C] flex flex-col">
            <div className="px-3 py-2.5 border-b border-white/10 flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Pencil size={12} className="text-violet-400" /> Edit Cepat Slide {safeIndex + 1}
                </div>
                <div className="text-[10.5px] text-white/50">Ubah teks langsung tanpa keluar</div>
              </div>
              <button
                type="button"
                onClick={() => setQuickEditOpen(false)}
                className="p-1 text-white/50 hover:text-white rounded cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
            <div className="p-3 border-b border-white/10 bg-white/[0.02] flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-white/80 cursor-pointer">
                <input
                  type="checkbox"
                  checked={liveSync}
                  onChange={(e) => {
                    const checked = e.target.checked
                    setLiveSync(checked)
                    setPausedSyncPages(checked ? null : pages)
                  }}
                  className="accent-[#02C0CC]"
                />
                Auto-Sync ke Audience
              </label>
              <button
                type="button"
                onClick={pauseToEditor}
                className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 underline cursor-pointer"
              >
                Editor Penuh →
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 cv-scroll-dark">
              {textElements.length === 0 ? (
                <p className="text-xs text-white/45 py-4 text-center">
                  Tidak ada blok teks. Klik &quot;Edit Kanvas&quot; untuk editor lengkap.
                </p>
              ) : (
                textElements.map((te, i) => {
                  const key = `${safeIndex}:${te.id}`
                  const val = drafts[key] ?? te.text
                  const changed = val !== te.text
                  return (
                    <div key={te.id} className="rounded-lg border border-white/10 bg-black/30 p-2 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-semibold text-white/55 truncate">
                          {te.name || `Teks #${i + 1}`}
                        </span>
                        {changed && (
                          <button
                            type="button"
                            onClick={() => applyQuickFix(te.id)}
                            className="inline-flex items-center gap-1 rounded bg-[#02C0CC] hover:bg-[#05D4E0] px-2 py-0.5 text-[10px] font-bold text-[#07142B] cursor-pointer"
                          >
                            <Check size={10} /> Terapkan
                          </button>
                        )}
                      </div>
                      <textarea
                        value={val}
                        onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                        rows={Math.min(4, Math.max(2, Math.ceil(val.length / 44)))}
                        className="w-full rounded bg-[#0B0D13] border border-white/10 px-2 py-1.5 text-xs text-white outline-none focus:border-[#02C0CC] resize-y"
                      />
                    </div>
                  )
                })
              )}
            </div>
          </aside>
        )}

        {/* Primary Live Stage + Bottom All-Slides Filmstrip */}
        <div className="flex-1 min-w-0 flex flex-col relative">
          <div className="flex-1 min-h-0 relative p-4 flex items-center justify-center overflow-hidden">
            <div
              className={cn(
                'relative max-w-full max-h-full transition-transform duration-300 shadow-2xl',
                pointerTool === 'advance' ? 'cursor-pointer' : 'cursor-crosshair',
                zoomed && 'scale-[1.45]'
              )}
              style={{
                aspectRatio: `${ps.width} / ${ps.height}`,
                width: `min(100%, calc((100vh - 180px) * ${ps.width / Math.max(1, ps.height)}))`,
              }}
              onClick={() => {
                if (pointerTool === 'advance') next()
              }}
              onMouseDown={(e) => {
                if ((pointerTool === 'pen' || pointerTool === 'highlighter') && page) {
                  const pt = getNormCoords(e)
                  setActiveStrokeEntry({
                    pageId: page.id,
                    stroke: {
                      id: `ink_${Date.now().toString(36)}`,
                      tool: pointerTool,
                      color: inkColor,
                      width: pointerTool === 'highlighter' ? 14 : 3,
                      points: [pt.x, pt.y],
                    },
                  })
                }
              }}
              onMouseMove={(e) => {
                if (pointerTool === 'laser') {
                  const pt = getNormCoords(e)
                  emitLaser({ x: pt.x, y: pt.y, visible: true })
                } else if (activeStroke && page && (pointerTool === 'pen' || pointerTool === 'highlighter')) {
                  const pt = getNormCoords(e)
                  setActiveStrokeEntry((prevS) =>
                    prevS && prevS.pageId === page.id
                      ? { ...prevS, stroke: { ...prevS.stroke, points: [...prevS.stroke.points, pt.x, pt.y] } }
                      : prevS
                  )
                }
              }}
              onMouseUp={() => {
                if (activeStroke && page && designId) {
                  if (activeStroke.points.length >= 4) {
                    setPresenterPageInk(designId, page.id, [...pageInk, activeStroke])
                  }
                  setActiveStrokeEntry(null)
                }
              }}
              onMouseLeave={() => {
                if (pointerTool === 'laser') emitLaser({ x: laser.x, y: laser.y, visible: false })
                if (activeStroke && page && designId) {
                  if (activeStroke.points.length >= 4) {
                    setPresenterPageInk(designId, page.id, [...pageInk, activeStroke])
                  }
                  setActiveStrokeEntry(null)
                }
              }}
            >
              {page && (
                <TransitionStage
                  page={page}
                  designWidth={width}
                  designHeight={height}
                  silent={audienceConnected}
                  {...stage}
                />
              )}

              {/* Whiteboard / Blackout Surface on Operator stage (below ink & laser so drawing works on Whiteboard!) */}
              {blankMode === 'black' && (
                <div className="pointer-events-none absolute inset-0 bg-black/92 z-15 flex items-end justify-end p-3">
                  <span className="rounded bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                    BLACKOUT (B untuk kembali)
                  </span>
                </div>
              )}
              {blankMode === 'white' && (
                <div className="pointer-events-none absolute inset-0 bg-white z-15 flex items-end justify-end p-3">
                  <span className="rounded bg-black/10 px-2 py-0.5 text-[10px] font-semibold text-black/60">
                    WHITEBOARD (Pena / Stabilo aktif · W untuk kembali)
                  </span>
                </div>
              )}

              {/* Live Ink Overlay (uniform aspect-ratio stroke width, above Whiteboard!) */}
              {combinedInk.length > 0 && (
                <svg
                  viewBox={`0 0 ${ps.width} ${ps.height}`}
                  className="pointer-events-none absolute inset-0 w-full h-full z-20"
                >
                  {combinedInk.map((st) => {
                    if (st.points.length < 4) return null
                    const d = st.points.reduce((acc, v, i) => {
                      const c = (v * (i % 2 === 0 ? ps.width : ps.height)).toFixed(1)
                      return i % 2 === 0 ? `${acc}${i === 0 ? 'M' : ' L'}${c}` : `${acc},${c}`
                    }, '')
                    const unit = Math.min(ps.width, ps.height)
                    return (
                      <path
                        key={st.id}
                        d={d}
                        fill="none"
                        stroke={st.color}
                        strokeOpacity={st.tool === 'highlighter' ? 0.42 : 0.95}
                        strokeWidth={st.tool === 'highlighter' ? unit * 0.028 : unit * 0.006}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )
                  })}
                </svg>
              )}

              {pointerTool === 'laser' && laser.visible && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 shadow-[0_0_16px_4px_rgba(239,68,68,0.85)] ring-2 ring-white/80 z-30"
                  style={{ left: `${laser.x * 100}%`, top: `${laser.y * 100}%` }}
                />
              )}
            </div>

            {jumpDigits && (
              <div className="pointer-events-none absolute bottom-4 right-4 z-40 rounded-lg border border-[#02C0CC]/60 bg-[#0F111A]/95 px-3 py-1.5 text-xs font-mono font-bold text-cyan-200 shadow-xl">
                Ke Slide: {jumpDigits} <span className="text-white/50 font-sans font-normal">(Enter)</span>
              </div>
            )}

            {(pages.length > 1 || steps > 0) && (
              <>
                <button
                  onClick={prev}
                  disabled={atStart}
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-[#16171D]/90 text-white flex items-center justify-center hover:bg-[#7630D7] transition-colors disabled:opacity-30 cursor-pointer z-30"
                  aria-label="Previous page"
                >
                  <ChevronLeft size={22} />
                </button>
                <button
                  onClick={next}
                  disabled={atEnd}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-[#16171D]/90 text-white flex items-center justify-center hover:bg-[#7630D7] transition-colors disabled:opacity-30 cursor-pointer z-30"
                  aria-label="Next page"
                >
                  <ChevronRight size={22} />
                </button>
              </>
            )}

            {/* PowerPoint "See All Slides" Visual Grid Overlay */}
            {allSlidesGridOpen && (
              <div className="absolute inset-0 z-40 bg-[#0B0C10]/95 backdrop-blur-md p-6 overflow-y-auto cv-scroll-dark">
                <div className="flex items-center justify-between mb-4">
                  <div className="text-sm font-bold text-white">Semua Slide ({pages.length}) — Klik untuk Tayangkan, Klik ✎ untuk Edit</div>
                  <button
                    type="button"
                    onClick={() => setAllSlidesGridOpen(false)}
                    className="rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1 text-xs text-white cursor-pointer"
                  >
                    Tutup (G)
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                  {pages.map((p, idx) => {
                    const pps = pageSize(p, width, height)
                    const isLive = idx === safeIndex
                    return (
                      <div key={p.id} className="group relative">
                        <button
                          type="button"
                          onClick={() => {
                            goTo(idx)
                            setAllSlidesGridOpen(false)
                          }}
                          className={cn(
                            'w-full rounded-lg overflow-hidden border-2 transition-all bg-[#0F1015] cursor-pointer block',
                            isLive ? 'border-emerald-400 ring-2 ring-emerald-400/50' : 'border-white/15 hover:border-[#02C0CC]'
                          )}
                          style={{ aspectRatio: `${pps.width} / ${pps.height}` }}
                        >
                        <DesignPreview page={p} width={pps.width} height={pps.height} lazy animated={false} />
                        </button>
                        <div className="mt-1 flex items-center justify-between text-xs text-white/80">
                          <span>{idx + 1}. {p.title || `Slide ${idx + 1}`}</span>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => enterEditOnSlide(idx)}
                              className="inline-flex items-center gap-1 rounded bg-[#02C0CC]/20 hover:bg-[#02C0CC]/35 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200 cursor-pointer"
                            >
                              <Pencil size={10} /> Edit
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {/* PowerPoint-style Bottom Visual All-Slides Filmstrip (NO "Next Slide" label; explicit LIVE indicator; click = enter edit!) */}
          <div
            className="h-[92px] border-t border-white/10 bg-[#101219] px-3 py-1.5 flex flex-col justify-between shrink-0"
            data-testid="presenter-visual-filmstrip"
          >
            <div className="flex items-center justify-between text-[10px] text-white/55">
              <span>
                Semua Slide ({pages.length}) ·{' '}
                <span className="text-emerald-300 font-semibold">Sedang Tampil: Slide {safeIndex + 1}</span>
              </span>
              {!readOnly && (
                <div className="flex items-center gap-1">
                  <span>Saat klik slide:</span>
                  <button
                    type="button"
                    onClick={() => setFilmstripMode('edit')}
                    className={cn(
                      'px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer',
                      filmstripMode === 'edit' ? 'bg-[#02C0CC]/25 text-cyan-200' : 'text-white/55 hover:text-white'
                    )}
                  >
                    Masuk Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilmstripMode('jump')}
                    className={cn(
                      'px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer',
                      filmstripMode === 'jump' ? 'bg-emerald-500/25 text-emerald-200' : 'text-white/55 hover:text-white'
                    )}
                  >
                    Tayangkan Langsung
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto cv-scroll-dark">
              {pages.map((p, idx) => {
                const isLive = idx === safeIndex
                const pps = pageSize(p, width, height)
                const thumbW = Math.max(44, Math.round(58 * (pps.width / Math.max(1, pps.height))))
                return (
                  <div key={p.id} className="group relative shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (!readOnly && filmstripMode === 'edit') enterEditOnSlide(idx)
                        else goTo(idx)
                      }}
                      style={{ width: thumbW, height: 58 }}
                      className={cn(
                        'relative rounded-md overflow-hidden border-2 transition-all cursor-pointer bg-[#0B0D13] block',
                        isLive
                          ? 'border-emerald-400 ring-2 ring-emerald-400/50'
                          : 'border-white/20 hover:border-[#02C0CC]'
                      )}
                      title={
                        filmstripMode === 'edit' && !readOnly
                          ? `Klik untuk edit Slide ${idx + 1} (presentasi tetap aman di Monitor 2)`
                          : `Tayangkan Slide ${idx + 1}`
                      }
                    >
                      <div className="w-full h-full pointer-events-none">
                        <DesignPreview page={p} width={pps.width} height={pps.height} lazy animated={false} />
                      </div>
                      <span className="absolute bottom-0.5 left-0.5 rounded bg-black/80 px-1 text-[9px] font-bold text-white tabular-nums">
                        {idx + 1}
                      </span>
                      {isLive && (
                        <span className="absolute top-0.5 right-0.5 rounded bg-emerald-500 px-1 text-[8px] font-extrabold text-[#042f1a]">
                          TAMPIL
                        </span>
                      )}
                    </button>
                    {/* Quick Go-Live trigger when filmstripMode is 'edit' */}
                    {filmstripMode === 'edit' && !isLive && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          goTo(idx)
                        }}
                        className="opacity-0 group-hover:opacity-100 absolute top-1 right-1 h-4 w-4 rounded-full bg-emerald-500 text-[#042f1a] flex items-center justify-center shadow cursor-pointer"
                        title={`Tayangkan Slide ${idx + 1}`}
                      >
                        <Play size={8} className="fill-current" />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Right Sidebar: Live Audience Check Monitor + Speaker Notes (NO Next Slide!) */}
        {notesOpen && (
          <aside className="w-[330px] shrink-0 border-l border-white/10 flex flex-col bg-[#0F1015]">
            {/* Dual-Monitor Verification Tile: "Versi yang Dipresentasikan ke Audience" */}
            <div className="p-3 border-b border-white/10 bg-black/25">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10.5px] font-semibold uppercase tracking-wide text-cyan-300 flex items-center gap-1">
                  <Radio size={11} className={audienceConnected ? 'text-emerald-400' : 'text-white/40'} />
                  Sedang Tampil ke Audience
                </span>
                <span
                  className={cn(
                    'text-[10px] font-semibold px-1.5 py-0.5 rounded',
                    blankMode === 'frozen'
                      ? 'bg-sky-500/20 text-sky-300'
                      : blankMode === 'black'
                        ? 'bg-amber-500/20 text-amber-300'
                        : blankMode === 'white'
                          ? 'bg-white text-black'
                          : 'bg-emerald-500/15 text-emerald-300'
                  )}
                >
                  {blankMode === 'frozen'
                    ? 'FROZEN'
                    : blankMode === 'black'
                      ? 'BLACK'
                      : blankMode === 'white'
                        ? 'WHITE'
                        : 'LIVE'}
                </span>
              </div>
              <div
                className="relative rounded-lg overflow-hidden ring-1 ring-white/15 bg-black"
                style={{
                  aspectRatio: audiencePage
                    ? `${pageSize(audiencePage, width, height).width} / ${pageSize(audiencePage, width, height).height}`
                    : '16 / 9',
                }}
              >
                {blankMode === 'black' ? (
                  <div className="absolute inset-0 bg-black flex items-center justify-center text-[11px] text-white/50">
                    Layar Gelap (Blackout)
                  </div>
                ) : blankMode === 'white' ? (
                  <div className="absolute inset-0 bg-white flex items-center justify-center text-[11px] text-black/60">
                    Layar Putih (Whiteboard)
                  </div>
                ) : audiencePage ? (
                  <PreviewStage page={audiencePage} designWidth={width} designHeight={height} animated={false} />
                ) : null}
                {/* Overlay live/frozen ink + laser on Audience check monitor too */}
                {audienceCheckData.inkStrokes.length > 0 && audiencePage && (() => {
                  const aps = pageSize(audiencePage, width, height)
                  const unit = Math.min(aps.width, aps.height)
                  return (
                    <svg
                      viewBox={`0 0 ${aps.width} ${aps.height}`}
                      className="pointer-events-none absolute inset-0 w-full h-full z-20"
                    >
                      {audienceCheckData.inkStrokes.map((st) => {
                        if (st.points.length < 4) return null
                        const d = st.points.reduce((acc, v, i) => {
                          const c = (v * (i % 2 === 0 ? aps.width : aps.height)).toFixed(1)
                          return i % 2 === 0 ? `${acc}${i === 0 ? 'M' : ' L'}${c}` : `${acc},${c}`
                        }, '')
                        return (
                          <path
                            key={st.id}
                            d={d}
                            fill="none"
                            stroke={st.color}
                            strokeOpacity={st.tool === 'highlighter' ? 0.42 : 0.95}
                            strokeWidth={st.tool === 'highlighter' ? unit * 0.028 : unit * 0.006}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        )
                      })}
                    </svg>
                  )
                })()}
                {pointerTool === 'laser' && laser.visible && blankMode !== 'frozen' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute w-2 h-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 ring-1 ring-white z-30"
                    style={{ left: `${laser.x * 100}%`, top: `${laser.y * 100}%` }}
                  />
                )}
              </div>
            </div>

            <div className="px-4 pt-3 pb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-white/50">
                Speaker notes
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setNotesFontSize((s) => Math.max(11, s - 2))}
                  className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-[10px] text-white/75 cursor-pointer"
                  title="Perkecil huruf catatan"
                >
                  A-
                </button>
                <button
                  type="button"
                  onClick={() => setNotesFontSize((s) => Math.min(26, s + 2))}
                  className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/15 text-[10px] text-white/75 cursor-pointer"
                  title="Perbesar huruf catatan"
                >
                  A+
                </button>
              </div>
            </div>
            <textarea
              value={notes}
              onChange={(e) => onNotesChange(e.target.value)}
              readOnly={readOnly}
              placeholder={readOnly ? 'View-only design — notes are read-only.' : 'Ketik catatan pembicara di sini…'}
              data-testid="presenter-notes"
              style={{ fontSize: notesFontSize }}
              className="flex-1 min-h-0 resize-none bg-transparent px-4 pb-4 leading-relaxed text-white/85 placeholder:text-white/30 focus:outline-none"
            />
          </aside>
        )}
      </div>
    </div>
  )
}
