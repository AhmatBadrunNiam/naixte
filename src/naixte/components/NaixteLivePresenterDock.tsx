'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ExternalLink, EyeOff, Maximize2, Radio, Send, Snowflake, Square } from 'lucide-react'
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

/**
 * Floating Live Presenter Status & Remote-Safe Dock shown inside Editor/Split View
 * whenever a Presentation session is running while Operator edits slides:
 * - Displays actual miniature monitor of the LIVE Audience slide (filtering hidden slides!)
 * - Advances / rewinds Monitor 2 (including wireless PageUp/PageDown presenter remotes!)
 *   WITHOUT disturbing Operator's cursor, typing, or active edit slide.
 * - Provides 1-click Freeze / Blackout & live Monitor-2 connection status.
 */
export function NaixteLivePresenterDock({
  onPushSlide,
}: {
  onPushSlide: (targetIdx?: number, opts?: { blankMode?: BlankMode }) => void
}) {
  const paused = useEditorStore((s) => s.pausedPresentation)
  const presentOpen = useEditorStore((s) => s.presentOpen)
  const designId = useEditorStore((s) => s.designId)
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const width = useEditorStore((s) => s.width)
  const height = useEditorStore((s) => s.height)
  const standbyDoc = useEditorStore((s) => s.standbyDoc)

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
  const resumePresentation = useEditorStore((s) => s.resumePresentation)
  const endPresentationSession = useEditorStore((s) => s.endPresentationSession)

  const [audienceConnected, setAudienceConnected] = useState(Boolean(paused?.audienceOpen))
  const [blankMode, setBlankMode] = useState<BlankMode>(paused?.blankMode ?? 'none')

  const onPushRef = useRef(onPushSlide)
  useEffect(() => {
    onPushRef.current = onPushSlide
  }, [onPushSlide])

  const blankModeRef = useRef<BlankMode>(blankMode)
  useEffect(() => {
    blankModeRef.current = blankMode
  }, [blankMode])

  // Listen to PageUp/PageDown wireless presenter remote & Monitor 2 health/nav safely!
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
      // Standard wireless PPT presenter clickers emit PageDown/PageUp; keep working even while Operator edits,
      // except when actively typing inside inputs/dialogs/scrollable textareas!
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
          setBlankMode(msg.blankMode)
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
  }, [Boolean(paused), presentOpen, presDesignId])

  if (!paused || presentOpen) return null

  const liveVisIdx = rawToVisibleSlideIndex(origIndices, paused.index)
  const livePage = visiblePages[liveVisIdx] ?? rawPresPages[0]
  const ps = livePage ? pageSize(livePage, presWidth, presHeight) : { width: presWidth, height: presHeight }
  const thumbW = Math.round(38 * (ps.width / Math.max(1, ps.height)))

  const moveAudience = (delta: -1 | 1) => {
    if (!origIndices.length) return
    const nextVis = Math.max(0, Math.min(origIndices.length - 1, liveVisIdx + delta))
    const nextOrig = origIndices[nextVis] ?? 0
    setPausedIndex(nextOrig, 0)
    onPushSlide(nextOrig, { blankMode })
  }

  const toggleDockBlank = (mode: 'frozen' | 'black') => {
    const nextMode: BlankMode = blankMode === mode ? 'none' : mode
    setBlankMode(nextMode)
    if (presDesignId) {
      const ch = openPresenterChannel(presDesignId)
      postPresenterMessage(ch, { kind: 'BLANK_UPDATE', designId: presDesignId, blankMode: nextMode })
      ch?.close()
    }
    if (nextMode === 'none') {
      onPushSlide(undefined, { blankMode: 'none' })
    }
  }

  return (
    <div
      data-testid="paused-presentation-bar"
      className="h-12 px-3 border-b border-emerald-400/35 bg-gradient-to-r from-[#0B1E1A] via-[#101827] to-[#131522] flex items-center justify-between gap-3 shrink-0 z-30 shadow-md"
    >
      {/* Left: Live Audience Monitor Snapshot */}
      <div className="flex items-center gap-2.5 min-w-0">
        {livePage && (
          <div
            className="rounded overflow-hidden border border-emerald-400/70 bg-black shrink-0 shadow"
            style={{ width: Math.max(46, Math.min(72, thumbW)), height: 34 }}
            title={`Sedang tampil di Layar Audience: Slide ${liveVisIdx + 1}`}
          >
            <DesignPreview page={livePage} width={ps.width} height={ps.height} />
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-emerald-300">
            <Radio
              size={12}
              className={audienceConnected ? 'text-emerald-400 animate-pulse shrink-0' : 'text-amber-400 shrink-0'}
            />
            <span className="truncate">
              {audienceConnected ? 'MONITOR 2 TERHUBUNG' : 'PRESENTASI AKTIF'} · Slide {liveVisIdx + 1}/{visiblePages.length}
              {blankMode !== 'none' ? ` · ${blankMode.toUpperCase()}` : ''}
            </span>
          </div>
          <div className="text-[10px] text-white/60 truncate">
            Editor di Slide {currentPage + 1} · Remote PPT (PgUp/PgDn) &amp; Monitor 2 tetap berjalan aman
          </div>
        </div>
      </div>

      {/* Center: Dedicated Live Presentation Controls (independent of Editor!) */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="flex items-center rounded-lg border border-white/15 bg-black/35 p-0.5">
          <button
            type="button"
            disabled={liveVisIdx <= 0}
            onClick={() => moveAudience(-1)}
            className="p-1 text-white/85 hover:text-white disabled:opacity-30 cursor-pointer"
            title="Slide Audience Sebelumnya (PgUp)"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="px-2 text-[11px] font-mono font-bold text-emerald-200 tabular-nums">
            Live {liveVisIdx + 1}/{visiblePages.length}
          </span>
          <button
            type="button"
            disabled={liveVisIdx >= visiblePages.length - 1}
            onClick={() => moveAudience(1)}
            className="p-1 text-white/85 hover:text-white disabled:opacity-30 cursor-pointer"
            title="Slide Audience Berikutnya (PgDn)"
          >
            <ChevronRight size={14} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => toggleDockBlank('frozen')}
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
            blankMode === 'frozen'
              ? 'border-sky-400/60 bg-sky-500/25 text-sky-200'
              : 'border-white/15 bg-white/5 hover:bg-white/15 text-white/80'
          }`}
          title="Bekukan layar Monitor 2 sementara Anda mengedit"
        >
          <Snowflake size={11} /> Freeze
        </button>

        <button
          type="button"
          onClick={() => toggleDockBlank('black')}
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-semibold cursor-pointer ${
            blankMode === 'black'
              ? 'border-amber-400/60 bg-amber-500/25 text-amber-200'
              : 'border-white/15 bg-white/5 hover:bg-white/15 text-white/80'
          }`}
          title="Gelapkan layar Monitor 2 (Blackout)"
        >
          <EyeOff size={11} />
        </button>

        <button
          type="button"
          onClick={() => setPausedLiveSync(!paused.liveSync)}
          className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 px-2.5 py-1 text-[10.5px] font-semibold text-white/85 cursor-pointer"
          title="Auto-Sync: jika ON setiap editan editor otomatis dikirim ke Monitor 2"
        >
          Auto-Sync: {paused.liveSync ? 'ON' : 'OFF'}
        </button>

        {isEditingPresentedDoc && !rawPresPages[currentPage]?.hidden && (
          <button
            type="button"
            onClick={() => {
              setPausedIndex(currentPage, 0)
              onPushSlide(currentPage, { blankMode: 'none' })
              setBlankMode('none')
              toast({ title: `Slide ${currentPage + 1} ditampilkan ke Layar Audience` })
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/40 px-2.5 py-1 text-[10.5px] font-semibold text-cyan-200 cursor-pointer"
            title="Tayangkan slide yang sedang diedit ke Monitor 2"
          >
            <Send size={11} /> Kirim Slide {currentPage + 1}
          </button>
        )}
      </div>

      {/* Right: Re-open Monitor 2, Console Penuh, End */}
      <div className="flex items-center gap-1.5 shrink-0">
        {presDesignId && (
          <button
            type="button"
            onClick={() => openAudienceWindow(presDesignId, liveVisIdx)}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/80 hover:text-white cursor-pointer"
            title="Buka ulang jendela Monitor 2"
          >
            <ExternalLink size={13} />
          </button>
        )}
        <button
          type="button"
          onClick={() => resumePresentation()}
          className="inline-flex items-center gap-1 rounded-lg bg-[#02C0CC] hover:bg-[#06D4E0] px-3 py-1 text-[11px] font-bold text-[#07142B] cursor-pointer"
        >
          <Maximize2 size={11} /> Console Presenter
        </button>
        <button
          type="button"
          onClick={() => {
            if (presDesignId) {
              const ch = openPresenterChannel(presDesignId)
              postPresenterMessage(ch, { kind: 'CLOSE_AUDIENCE', designId: presDesignId })
              ch?.close()
            }
            endPresentationSession()
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 px-2.5 py-1 text-[10.5px] font-semibold text-rose-200 cursor-pointer"
          title="Akhiri sesi presentasi"
        >
          <Square size={10} className="fill-current" /> Akhiri
        </button>
      </div>
    </div>
  )
}
