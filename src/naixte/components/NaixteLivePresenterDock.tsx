'use client'

import { useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight, ExternalLink, Maximize2, Radio, Send, Square } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { DesignPreview } from '@/components/design-preview'
import { pageSize } from '@/lib/editor-utils'
import {
  openAudienceWindow,
  openPresenterChannel,
  postPresenterMessage,
  type PresenterChannelMessage,
} from '@/naixte/presenter-sync'
import { toast } from '@/hooks/use-toast'

/**
 * Floating Live Presenter Status & Remote-Safe Dock shown inside Editor/Split View
 * whenever a Presentation session is running while Operator edits slides (Points 8 & 9):
 * - Displays actual miniature monitor of the LIVE Audience slide
 * - Advances / rewinds Monitor 2 (including wireless PageUp/PageDown presenter remotes!)
 *   WITHOUT disturbing Operator's cursor, typing, or active edit slide.
 */
export function NaixteLivePresenterDock({
  onPushSlide,
}: {
  onPushSlide: (targetIdx?: number) => void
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
  const presPages = isEditingPresentedDoc
    ? pages
    : standbyDoc?.designId === presDesignId
      ? standbyDoc.pages
      : pages
  const presWidth = isEditingPresentedDoc ? width : (standbyDoc?.designId === presDesignId ? standbyDoc.width : width)
  const presHeight = isEditingPresentedDoc ? height : (standbyDoc?.designId === presDesignId ? standbyDoc.height : height)

  const setPausedIndex = useEditorStore((s) => s.setPausedIndex)
  const setPausedLiveSync = useEditorStore((s) => s.setPausedLiveSync)
  const resumePresentation = useEditorStore((s) => s.resumePresentation)
  const endPresentationSession = useEditorStore((s) => s.endPresentationSession)

  const onPushRef = useRef(onPushSlide)
  useEffect(() => {
    onPushRef.current = onPushSlide
  }, [onPushSlide])

  // Listen to PageUp/PageDown wireless presenter remote & Monitor 2 AUDIENCE_NAV clicks safely!
  useEffect(() => {
    if (!paused || presentOpen || !presDesignId) return
    const resolvePresPagesLen = () => {
      const st = useEditorStore.getState()
      if (st.designId === presDesignId) return st.pages.length
      if (st.standbyDoc?.designId === presDesignId) return st.standbyDoc.pages.length
      return st.pages.length
    }
    const stepLiveAudience = (delta: -1 | 1) => {
      const st = useEditorStore.getState()
      const p = st.pausedPresentation
      if (!p) return
      const nextIdx = Math.max(0, Math.min(Math.max(0, resolvePresPagesLen() - 1), p.index + delta))
      st.setPausedIndex(nextIdx, 0)
      onPushRef.current(nextIdx)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      // Standard wireless PPT presenter clickers emit PageDown/PageUp; keep working even while Operator edits!
      if (e.key === 'PageDown' || e.key === 'PageUp') {
        const el = e.target as HTMLElement | null
        if (el?.tagName === 'TEXTAREA' && el.scrollHeight > el.clientHeight) return
        e.preventDefault()
        e.stopPropagation()
        stepLiveAudience(e.key === 'PageDown' ? 1 : -1)
      }
    }

    const ch = openPresenterChannel(presDesignId)
    if (ch) {
      ch.onmessage = (ev: MessageEvent<PresenterChannelMessage>) => {
        const msg = ev.data
        if (!msg || msg.designId !== presDesignId) return
        if (msg.kind === 'AUDIENCE_NAV') {
          stepLiveAudience(msg.delta)
        } else if (msg.kind === 'AUDIENCE_HELLO') {
          const p = useEditorStore.getState().pausedPresentation
          if (p?.liveSync) onPushRef.current()
        }
      }
      postPresenterMessage(ch, { kind: 'AUDIENCE_PING', designId: presDesignId })
    }

    const pingId = ch
      ? window.setInterval(() => postPresenterMessage(ch, { kind: 'AUDIENCE_PING', designId: presDesignId }), 3000)
      : null

    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      if (pingId !== null) window.clearInterval(pingId)
      window.removeEventListener('keydown', onKeyDown, true)
      ch?.close()
    }
  }, [Boolean(paused), presentOpen, presDesignId])

  if (!paused || presentOpen) return null

  const liveIdx = Math.max(0, Math.min(paused.index, Math.max(0, presPages.length - 1)))
  const livePage = presPages[liveIdx]
  const ps = livePage ? pageSize(livePage, presWidth, presHeight) : { width: presWidth, height: presHeight }
  const thumbW = Math.round(38 * (ps.width / Math.max(1, ps.height)))

  const moveAudience = (delta: -1 | 1) => {
    const nextIdx = Math.max(0, Math.min(Math.max(0, presPages.length - 1), liveIdx + delta))
    setPausedIndex(nextIdx, 0)
    onPushSlide(nextIdx)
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
            title={`Sedang tampil di Layar Audience: Slide ${liveIdx + 1}`}
          >
            <DesignPreview page={livePage} width={ps.width} height={ps.height} />
          </div>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-emerald-300">
            <Radio size={12} className="text-emerald-400 animate-pulse shrink-0" />
            <span className="truncate">
              PRESENTASI AKTIF · Layar Audience: Slide {liveIdx + 1}/{presPages.length}
            </span>
          </div>
          <div className="text-[10px] text-white/60 truncate">
            Editor sedang di Slide {currentPage + 1} · Remote PPT (PgUp/PgDn) &amp; klik Monitor 2 tetap berjalan aman
          </div>
        </div>
      </div>

      {/* Center: Dedicated Live Presentation Controls (independent of Editor!) */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="flex items-center rounded-lg border border-white/15 bg-black/35 p-0.5">
          <button
            type="button"
            disabled={liveIdx <= 0}
            onClick={() => moveAudience(-1)}
            className="p-1 text-white/85 hover:text-white disabled:opacity-30 cursor-pointer"
            title="Slide Audience Sebelumnya (PgUp)"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="px-2 text-[11px] font-mono font-bold text-emerald-200 tabular-nums">
            Live {liveIdx + 1}/{presPages.length}
          </span>
          <button
            type="button"
            disabled={liveIdx >= presPages.length - 1}
            onClick={() => moveAudience(1)}
            className="p-1 text-white/85 hover:text-white disabled:opacity-30 cursor-pointer"
            title="Slide Audience Berikutnya (PgDn)"
          >
            <ChevronRight size={14} />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPausedLiveSync(!paused.liveSync)}
          className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/15 px-2.5 py-1 text-[10.5px] font-semibold text-white/85 cursor-pointer"
          title="Auto-Sync: jika ON setiap editan editor otomatis dikirim ke Monitor 2"
        >
          Auto-Sync: {paused.liveSync ? 'ON' : 'OFF'}
        </button>

        {isEditingPresentedDoc && (
          <button
            type="button"
            onClick={() => {
              setPausedIndex(currentPage, 0)
              onPushSlide(currentPage)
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
            onClick={() => openAudienceWindow(presDesignId, liveIdx)}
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
