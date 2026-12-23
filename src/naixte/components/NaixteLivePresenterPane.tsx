'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  EyeOff,
  Maximize2,
  NotebookPen,
  Radio,
  Send,
  Snowflake,
  Square,
} from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { DesignPreview } from '@/components/design-preview'
import { pageSize } from '@/lib/editor-utils'
import {
  getVisibleSlides,
  openAudienceWindow,
  openPresenterChannel,
  postPresenterMessage,
  rawToVisibleSlideIndex,
  type BlankMode,
  type PresenterChannelMessage,
} from '@/naixte/presenter-sync'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

const PreviewStage = dynamic(() => import('@/components/editor/canvas/preview-stage'), { ssr: false })

/**
 * Dedicated Left Presenter Control Panel shown when editing during an active Presentation:
 * - Left pane = Full Presenter Control ONLY (large readable Live Audience Monitor,
 *   Prev/Next, Freeze/Blackout/Whiteboard, Auto-Sync, Send Edited Slide, rapid 1-click
 *   random-jump slide grid, and live Speaker Notes).
 * - Right pane = Full Single-Pane Editor Canvas (Split View is disabled while active so
 *   presenter controls remain uninterrupted and clean).
 */
export function NaixteLivePresenterPane({
  onPushSlide,
  widthPx,
}: {
  onPushSlide: (targetIdx?: number, opts?: { blankMode?: BlankMode }) => void
  widthPx: number
}) {
  const paused = useEditorStore((s) => s.pausedPresentation)
  const presentOpen = useEditorStore((s) => s.presentOpen)
  const designId = useEditorStore((s) => s.designId)
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const width = useEditorStore((s) => s.width)
  const height = useEditorStore((s) => s.height)
  const standbyDoc = useEditorStore((s) => s.standbyDoc)
  const storedInkByDesign = useEditorStore((s) => s.presenterInkByDesign)

  const presDesignId = paused?.designId ?? designId
  const isEditingPresentedDoc = Boolean(presDesignId && designId === presDesignId)
  const rawPresPages = isEditingPresentedDoc
    ? pages
    : standbyDoc?.designId === presDesignId
      ? standbyDoc.pages
      : pages
  const { pages: visiblePages, origIndices } = useMemo(() => getVisibleSlides(rawPresPages), [rawPresPages])
  const presWidth = isEditingPresentedDoc ? width : (standbyDoc?.designId === presDesignId ? standbyDoc.width : width)
  const presHeight = isEditingPresentedDoc ? height : (standbyDoc?.designId === presDesignId ? standbyDoc.height : height)

  const setPausedIndex = useEditorStore((s) => s.setPausedIndex)
  const setPausedLiveSync = useEditorStore((s) => s.setPausedLiveSync)
  const setPausedBlankMode = useEditorStore((s) => s.setPausedBlankMode)
  const resumePresentation = useEditorStore((s) => s.resumePresentation)
  const endPresentationSession = useEditorStore((s) => s.endPresentationSession)

  const [audienceConnected, setAudienceConnected] = useState(Boolean(paused?.audienceOpen))
  const blankMode: BlankMode = paused?.blankMode ?? 'none'
  const [notesExpanded, setNotesExpanded] = useState(false)
  const hasPaused = Boolean(paused)

  const onPushRef = useRef(onPushSlide)
  useEffect(() => {
    onPushRef.current = onPushSlide
  }, [onPushSlide])

  const blankModeRef = useRef<BlankMode>(blankMode)
  useEffect(() => {
    blankModeRef.current = blankMode
  }, [blankMode])

  // Keep wireless PageUp/PageDown presenter clicker & Monitor 2 health/nav active while editing on right!
  useEffect(() => {
    if (!paused || presentOpen || !presDesignId) return
    const resolveRawPages = () => {
      const st = useEditorStore.getState()
      if (st.designId === presDesignId) return st.pages
      if (st.standbyDoc?.designId === presDesignId) return st.standbyDoc.pages
      return st.pages
    }
    const stepLiveAudience = (delta: -1 | 1) => {
      const st = useEditorStore.getState()
      const p = st.pausedPresentation
      if (!p) return
      const vis = getVisibleSlides(resolveRawPages())
      if (!vis.origIndices.length) return
      const curVis = rawToVisibleSlideIndex(vis.origIndices, p.index)
      const nextVis = Math.max(0, Math.min(vis.origIndices.length - 1, curVis + delta))
      const nextOrigIdx = vis.origIndices[nextVis] ?? 0
      st.setPausedIndex(nextOrigIdx, 0)
      onPushRef.current(nextOrigIdx, { blankMode: blankModeRef.current })
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'PageDown' || e.key === 'PageUp') {
        const el = e.target as HTMLElement | null
        if (el?.closest?.('input, select, [role="dialog"]') || el?.isContentEditable) return
        if (el?.tagName === 'TEXTAREA' && el.scrollHeight > el.clientHeight) return
        e.preventDefault()
        e.stopPropagation()
        stepLiveAudience(e.key === 'PageDown' ? 1 : -1)
      }
    }

    const ch = openPresenterChannel(presDesignId)
    let lastPong = paused.audienceOpen ? Date.now() : 0
    if (ch) {
      ch.onmessage = (ev: MessageEvent<PresenterChannelMessage>) => {
        const msg = ev.data
        if (!msg || msg.designId !== presDesignId) return
        if (msg.kind === 'AUDIENCE_NAV') {
          lastPong = Date.now()
          setAudienceConnected(true)
          stepLiveAudience(msg.delta)
        } else if (msg.kind === 'AUDIENCE_HELLO') {
          lastPong = Date.now()
          setAudienceConnected(true)
          const p = useEditorStore.getState().pausedPresentation
          if (p) onPushRef.current(p.index, { blankMode: blankModeRef.current })
        } else if (msg.kind === 'AUDIENCE_PONG') {
          lastPong = Date.now()
          setAudienceConnected(true)
        } else if (msg.kind === 'AUDIENCE_CLOSED') {
          lastPong = 0
          setAudienceConnected(false)
        } else if (msg.kind === 'BLANK_UPDATE') {
          useEditorStore.getState().setPausedBlankMode(msg.blankMode)
        }
      }
      postPresenterMessage(ch, { kind: 'AUDIENCE_PING', designId: presDesignId })
    }

    const pingId = ch
      ? window.setInterval(() => {
          postPresenterMessage(ch, { kind: 'AUDIENCE_PING', designId: presDesignId })
          if (lastPong > 0 && Date.now() - lastPong > 7500) {
            setAudienceConnected(false)
          }
        }, 2500)
      : null

    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      if (pingId !== null) window.clearInterval(pingId)
      window.removeEventListener('keydown', onKeyDown, true)
      ch?.close()
    }
  }, [hasPaused, presentOpen, presDesignId])

  if (!paused || presentOpen) return null

  const liveVisIdx = rawToVisibleSlideIndex(origIndices, paused.index)
  const livePage = visiblePages[liveVisIdx] ?? rawPresPages[0]
  const ps = livePage ? pageSize(livePage, presWidth, presHeight) : { width: presWidth, height: presHeight }
  const liveInk = (livePage && presDesignId ? storedInkByDesign[presDesignId]?.[livePage.id] : undefined) ?? []
  const liveNotes = livePage?.notes?.trim() ?? ''

  const jumpAudienceToVisible = (visIdx: number) => {
    if (!origIndices.length) return
    const clampedVis = Math.max(0, Math.min(origIndices.length - 1, visIdx))
    const nextOrig = origIndices[clampedVis] ?? 0
    setPausedIndex(nextOrig, 0)
    onPushSlide(nextOrig, { blankMode })
  }

  const toggleBlank = (mode: 'frozen' | 'black' | 'white') => {
    const nextMode: BlankMode = blankMode === mode ? 'none' : mode
    setPausedBlankMode(nextMode)
    if (presDesignId) {
      const ch = openPresenterChannel(presDesignId)
      postPresenterMessage(ch, { kind: 'BLANK_UPDATE', designId: presDesignId, blankMode: nextMode })
      ch?.close()
    }
    if (nextMode === 'none') {
      onPushSlide(undefined, { blankMode: 'none' })
    }
  }

  const handleEnd = () => {
    if (presDesignId) {
      const ch = openPresenterChannel(presDesignId)
      postPresenterMessage(ch, { kind: 'CLOSE_AUDIENCE', designId: presDesignId })
      ch?.close()
    }
    endPresentationSession()
  }

  const statusLabel =
    blankMode === 'frozen' ? 'FROZEN' : blankMode === 'black' ? 'BLACK' : blankMode === 'white' ? 'WHITE' : 'LIVE'

  return (
    <aside
      data-testid="paused-presentation-bar"
      style={{ width: widthPx }}
      aria-label="Kontrol Presentasi Live"
      className="shrink-0 h-full bg-[#10131C] border-r border-emerald-400/25 flex flex-col select-none min-h-0 z-20"
    >
      {/* Header: Live Connection Status + Primary Session Controls */}
      <div className="px-3 py-2.5 border-b border-white/10 bg-gradient-to-r from-[#0B1E1A] to-[#131724] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Radio
            size={13}
            className={audienceConnected ? 'text-emerald-400 animate-pulse shrink-0' : 'text-amber-400 shrink-0'}
          />
          <span className="text-[11px] font-bold tracking-wide text-emerald-200 truncate">
            {audienceConnected ? 'MONITOR 2 AKTIF' : 'KONTROL PRESENTASI'}
          </span>
          <span
            className={cn(
              'rounded px-1.5 py-0.5 text-[9px] font-extrabold shrink-0',
              blankMode === 'frozen'
                ? 'bg-sky-500/25 text-sky-200'
                : blankMode === 'black'
                  ? 'bg-amber-500/25 text-amber-200'
                  : blankMode === 'white'
                    ? 'bg-white text-black'
                    : 'bg-emerald-500/25 text-emerald-200'
            )}
          >
            {statusLabel}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {presDesignId && (
            <button
              type="button"
              onClick={() => openAudienceWindow(presDesignId, liveVisIdx)}
              className="p-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white/80 hover:text-white cursor-pointer"
              title="Buka / Fokus Layar Audience (Monitor 2)"
              aria-label="Buka Monitor 2"
            >
              <ExternalLink size={12} />
            </button>
          )}
          <button
            type="button"
            onClick={() => resumePresentation()}
            className="inline-flex items-center gap-1 rounded-md bg-[#02C0CC] hover:bg-[#06D4E0] px-2 py-1 text-[10.5px] font-bold text-[#07142B] cursor-pointer"
            title="Kembali ke Console Presenter penuh"
          >
            <Maximize2 size={11} /> Console
          </button>
          <button
            type="button"
            onClick={handleEnd}
            className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 hover:bg-rose-500/35 px-2 py-1 text-[10.5px] font-semibold text-rose-200 cursor-pointer"
            title="Akhiri sesi presentasi"
          >
            <Square size={9} className="fill-current" /> Akhiri
          </button>
        </div>
      </div>

      {/* Big Readable Live Audience Stage Preview */}
      <div className="p-3 border-b border-white/10 bg-[#0B0D14] shrink-0">
        <div className="flex items-center justify-between mb-1.5 text-[10.5px]">
          <span className="font-semibold text-white/80">
            Sedang Tampil ke Audience:{' '}
            <span className="text-emerald-300 font-bold">
              Slide {liveVisIdx + 1}/{visiblePages.length}
            </span>
          </span>
          <span className="text-[10px] text-cyan-300/80">
            Edit kanan: Slide {currentPage + 1}
          </span>
        </div>

        <div
          className="relative w-full rounded-lg overflow-hidden ring-2 ring-emerald-400/55 bg-black shadow-xl"
          style={{ aspectRatio: `${ps.width} / ${ps.height}` }}
          data-testid="live-presenter-monitor-preview"
        >
          {livePage ? (
            <PreviewStage page={livePage} designWidth={presWidth} designHeight={presHeight} animated={false} />
          ) : null}

          {blankMode === 'black' && (
            <div className="absolute inset-0 bg-black/95 z-20 flex items-center justify-center text-xs font-semibold text-amber-200">
              Layar Gelap (Blackout)
            </div>
          )}
          {blankMode === 'white' && (
            <div className="absolute inset-0 bg-white z-20 flex items-center justify-center text-xs font-semibold text-black/70">
              Layar Putih (Whiteboard)
            </div>
          )}
          {liveInk.length > 0 && (
            <svg
              viewBox={`0 0 ${ps.width} ${ps.height}`}
              className="pointer-events-none absolute inset-0 w-full h-full z-30"
            >
              {liveInk.map((st) => {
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
        </div>

        {/* Prev / Counter / Next Big Meeting Controls */}
        <div className="mt-2.5 flex items-center gap-1.5">
          <button
            type="button"
            disabled={liveVisIdx <= 0}
            onClick={() => jumpAudienceToVisible(liveVisIdx - 1)}
            className="flex-1 h-8 rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1 disabled:opacity-30 cursor-pointer"
            title="Slide Audience Sebelumnya (PgUp)"
          >
            <ChevronLeft size={15} /> Prev
          </button>
          <span className="px-2.5 text-xs font-mono font-bold text-emerald-200 tabular-nums shrink-0">
            {liveVisIdx + 1} / {visiblePages.length}
          </span>
          <button
            type="button"
            disabled={liveVisIdx >= visiblePages.length - 1}
            onClick={() => jumpAudienceToVisible(liveVisIdx + 1)}
            className="flex-1 h-8 rounded-lg border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 text-xs font-semibold text-emerald-100 flex items-center justify-center gap-1 disabled:opacity-30 cursor-pointer"
            title="Slide Audience Berikutnya (PgDn)"
          >
            Next <ChevronRight size={15} />
          </button>
        </div>

        {/* Freeze / Blackout / Whiteboard / Auto-Sync / Push Edited Slide */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => toggleBlank('frozen')}
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-semibold cursor-pointer',
              blankMode === 'frozen'
                ? 'border-sky-400/60 bg-sky-500/25 text-sky-200'
                : 'border-white/12 bg-white/5 hover:bg-white/12 text-white/80'
            )}
            title="Bekukan layar Monitor 2 sementara Anda mengedit"
          >
            <Snowflake size={11} /> Freeze
          </button>
          <button
            type="button"
            onClick={() => toggleBlank('black')}
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-semibold cursor-pointer',
              blankMode === 'black'
                ? 'border-amber-400/60 bg-amber-500/25 text-amber-200'
                : 'border-white/12 bg-white/5 hover:bg-white/12 text-white/80'
            )}
            title="Gelapkan layar Monitor 2 (Blackout)"
          >
            <EyeOff size={11} /> Gelap
          </button>
          <button
            type="button"
            onClick={() => toggleBlank('white')}
            className={cn(
              'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-semibold cursor-pointer',
              blankMode === 'white'
                ? 'border-white bg-white text-black'
                : 'border-white/12 bg-white/5 hover:bg-white/12 text-white/80'
            )}
            title="Layar Putih (Whiteboard)"
          >
            <Square size={10} className="fill-current" /> Putih
          </button>
          <button
            type="button"
            onClick={() => setPausedLiveSync(!paused.liveSync)}
            className={cn(
              'rounded-md border px-2 py-1 text-[10.5px] font-semibold cursor-pointer',
              paused.liveSync
                ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                : 'border-white/12 bg-white/5 hover:bg-white/12 text-white/75'
            )}
            title="Auto-Sync: jika ON setiap editan di kanan otomatis tampil ke Monitor 2"
          >
            Auto-Sync: {paused.liveSync ? 'ON' : 'OFF'}
          </button>
        </div>

        {isEditingPresentedDoc && !rawPresPages[currentPage]?.hidden && (
          <button
            type="button"
            onClick={() => {
              setPausedIndex(currentPage, 0)
              setPausedBlankMode('none')
              onPushSlide(currentPage, { blankMode: 'none' })
              toast({ title: `Slide ${currentPage + 1} ditayangkan ke Layar Audience` })
            }}
            className="mt-2 w-full h-7 rounded-md bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/45 text-[11px] font-semibold text-cyan-200 flex items-center justify-center gap-1.5 cursor-pointer"
            title="Kirim & tayangkan slide yang sedang diedit di kanan ke Monitor 2"
          >
            <Send size={11} /> Tayangkan Slide {currentPage + 1} (dari Editor)
          </button>
        )}
      </div>

      {/* Fast Random-Jump Slide Grid (1-Click switches LIVE Audience slide without moving right editor!) */}
      <div className="px-3 pt-2 pb-1 flex items-center justify-between text-[10px] text-white/60 shrink-0">
        <span className="font-semibold uppercase tracking-wide">Ganti Cepat Slide Tampil ({visiblePages.length})</span>
        <span className="text-[9.5px] text-white/40">1-klik langsung tayang</span>
      </div>
      <div
        className="flex-1 min-h-0 overflow-y-auto cv-scroll-dark px-3 pb-3"
        data-testid="live-presenter-slide-grid"
      >
        <div className="grid grid-cols-2 gap-2">
          {visiblePages.map((p, visIdx) => {
            const origIdx = origIndices[visIdx] ?? visIdx
            const isLive = visIdx === liveVisIdx
            const isEditingHere = isEditingPresentedDoc && origIdx === currentPage
            const pps = pageSize(p, presWidth, presHeight)
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => jumpAudienceToVisible(visIdx)}
                className={cn(
                  'group relative rounded-md overflow-hidden border-2 bg-[#090B10] transition-all cursor-pointer text-left block',
                  isLive
                    ? 'border-emerald-400 ring-2 ring-emerald-400/45'
                    : isEditingHere
                      ? 'border-cyan-400/70 hover:border-emerald-300'
                      : 'border-white/15 hover:border-emerald-300/80'
                )}
                style={{ aspectRatio: `${pps.width} / ${pps.height}` }}
                title={`Klik untuk langsung menayangkan Slide ${visIdx + 1} ke Monitor 2`}
              >
                <div className="w-full h-full pointer-events-none">
                  <DesignPreview page={p} width={pps.width} height={pps.height} lazy animated={false} />
                </div>
                <span className="absolute bottom-1 left-1 rounded bg-black/80 px-1.5 py-0.5 text-[9.5px] font-bold text-white tabular-nums">
                  {visIdx + 1}
                </span>
                {isLive && (
                  <span className="absolute top-1 right-1 rounded bg-emerald-500 px-1.5 py-0.5 text-[8.5px] font-extrabold text-[#042f1a] shadow">
                    TAMPIL
                  </span>
                )}
                {!isLive && isEditingHere && (
                  <span className="absolute top-1 right-1 rounded bg-cyan-500/90 px-1.5 py-0.5 text-[8.5px] font-extrabold text-[#07142B] shadow">
                    EDIT
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Collapsible Live Speaker Notes Footer */}
      <div className="border-t border-white/10 bg-[#0D1018] shrink-0">
        <button
          type="button"
          onClick={() => setNotesExpanded((v) => !v)}
          className="w-full px-3 py-1.5 flex items-center justify-between text-[10.5px] font-semibold text-white/70 hover:text-white cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <NotebookPen size={11} className="text-[#02C0CC]" /> Catatan Slide {liveVisIdx + 1}
          </span>
          <span className="text-[10px] text-white/40">{notesExpanded ? 'Tutup' : liveNotes ? 'Lihat' : 'Kosong'}</span>
        </button>
        {notesExpanded && (
          <div className="max-h-28 overflow-y-auto cv-scroll-dark px-3 pb-2.5 text-[11px] leading-relaxed text-white/80 whitespace-pre-wrap">
            {liveNotes || 'Belum ada catatan pembicara untuk slide ini.'}
          </div>
        )}
      </div>
    </aside>
  )
}
