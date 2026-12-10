'use client'

import { useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { Loader2, MousePointerClick } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { DesignPreview } from '@/components/design-preview'
import { pageSize } from '@/lib/editor-utils'
import { ensureDocumentFonts } from '@/lib/fonts/loader'
import type { DesignRecord } from '@/lib/types'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

const PreviewStage = dynamic(() => import('@/components/editor/canvas/preview-stage'), { ssr: false })

const THUMB_H = 52

interface NaixteSplitPaneProps {
  pane?: 1 | 2
}

/**
 * Renders the Standby window of the 100% Equal Multi-Window Split Workspace.
 * Clicking anywhere on the canvas or slide strip calls `switchActivePane(pane, hitElId)`,
 * moving the full native CanvasStage, ContextToolbar, PageBar, ZoomControls, and ALL 15
 * LeftRail + TopBar tools onto this window in < 1ms without duplicating heavy chrome.
 */
export function NaixteSplitPane({ pane = 2 }: NaixteSplitPaneProps) {
  const activeDesignId = useEditorStore((s) => s.designId)
  const activePages = useEditorStore((s) => s.pages)
  const activeWidth = useEditorStore((s) => s.width)
  const activeHeight = useEditorStore((s) => s.height)

  const splitDesignId = useEditorStore((s) => s.splitDesignId)
  const panePages = useEditorStore((s) => s.panePages)
  const standbyDoc = useEditorStore((s) => s.standbyDoc)
  const pausedPresentation = useEditorStore((s) => s.pausedPresentation)

  const setStandbyDoc = useEditorStore((s) => s.setStandbyDoc)
  const setSplitTarget = useEditorStore((s) => s.setSplitTarget)
  const switchActivePane = useEditorStore((s) => s.switchActivePane)

  const [fetchedKey, setFetchedKey] = useState('')
  const paperBoxRef = useRef<HTMLDivElement>(null)

  const isSameDeck = !splitDesignId || splitDesignId === activeDesignId
  const needFetch = !isSameDeck && Boolean(splitDesignId) && standbyDoc?.designId !== splitDesignId
  const loadingDoc = needFetch && fetchedKey !== splitDesignId

  useEffect(() => {
    if (!needFetch || !splitDesignId) return
    let cancelled = false
    const targetIdx = useEditorStore.getState().panePages[pane] ?? 0
    void fetch(`/api/designs/${encodeURIComponent(splitDesignId)}`, { cache: 'no-store' })
      .then((r) => {
        if (!r.ok) throw new Error('Gagal memuat dokumen')
        return r.json() as Promise<DesignRecord>
      })
      .then((doc) => {
        if (cancelled) return
        if (doc && Array.isArray(doc.pages)) {
          setStandbyDoc(doc, targetIdx)
          ensureDocumentFonts(doc.pages)
        }
      })
      .catch(() => {
        if (!cancelled) toast({ title: 'Gagal memuat dokumen layar pembanding', variant: 'destructive' })
      })
      .finally(() => {
        if (!cancelled) setFetchedKey(splitDesignId)
      })
    return () => {
      cancelled = true
    }
  }, [needFetch, splitDesignId, pane, setStandbyDoc])

  const docId = isSameDeck ? activeDesignId : standbyDoc?.designId ?? null
  const docPages = isSameDeck ? activePages : standbyDoc?.pages ?? []
  const docWidth = isSameDeck ? activeWidth : standbyDoc?.width ?? 1920
  const docHeight = isSameDeck ? activeHeight : standbyDoc?.height ?? 1080
  const rawIdx = isSameDeck ? (panePages[pane] ?? 0) : (standbyDoc?.currentPage ?? panePages[pane] ?? 0)
  const safeIdx = Math.max(0, Math.min(rawIdx, Math.max(0, docPages.length - 1)))
  const page = docPages[safeIdx]
  const ps = page ? pageSize(page, docWidth, docHeight) : { width: docWidth, height: docHeight }

  const handleStageMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!page || !paperBoxRef.current) {
      switchActivePane(pane)
      return
    }
    const rect = paperBoxRef.current.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) {
      switchActivePane(pane)
      return
    }
    const px = ((e.clientX - rect.left) / rect.width) * ps.width
    const py = ((e.clientY - rect.top) / rect.height) * ps.height
    // Pick top-most visible unlocked element under click cursor for 1-click selection parity
    let hitId: string | undefined
    for (let i = page.elements.length - 1; i >= 0; i--) {
      const el = page.elements[i]
      if (el.visible === false) continue
      if (px >= el.x && px <= el.x + el.width && py >= el.y && py <= el.y + el.height) {
        hitId = el.id
        break
      }
    }
    switchActivePane(pane, hitId)
  }

  return (
    <div
      className="flex-1 relative min-w-0 min-h-0 flex flex-col bg-[#0F1015] select-none"
      data-testid={`split-standby-pane-${pane}`}
    >
      {/* Main Interactive Standby Canvas */}
      <div
        onMouseDown={handleStageMouseDown}
        className="flex-1 min-h-0 p-6 flex items-center justify-center relative cursor-pointer group"
        title="Klik mana saja di layar ini untuk mengaktifkan seluruh menu & toolbar editor pada layar ini"
      >
        {loadingDoc ? (
          <div className="flex flex-col items-center gap-2 text-white/60 text-xs">
            <Loader2 size={22} className="animate-spin text-[#02C0CC]" />
            <span>Memuat dokumen…</span>
          </div>
        ) : page ? (
          <div
            ref={paperBoxRef}
            className="relative max-w-full max-h-full rounded-sm overflow-hidden shadow-2xl ring-1 ring-white/15 group-hover:ring-[#02C0CC]/70 transition-all"
            style={{
              aspectRatio: `${ps.width} / ${ps.height}`,
              width: ps.width >= ps.height ? 'min(100%, 920px)' : 'auto',
              height: ps.height > ps.width ? '100%' : 'auto',
              maxHeight: '100%',
            }}
          >
            <PreviewStage page={page} designWidth={docWidth} designHeight={docHeight} animated={false} />
          </div>
        ) : (
          <div className="text-xs text-white/45">Tidak ada slide untuk ditampilkan.</div>
        )}

        <div className="pointer-events-none opacity-80 group-hover:opacity-100 transition-opacity absolute top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full bg-[#161820]/90 border border-white/15 px-3 py-1 text-[10.5px] text-white/80 shadow-lg">
          <MousePointerClick size={12} className="text-[#02C0CC]" />
          <span>Klik elemen untuk mengedit penuh di Tab {pane}</span>
        </div>
      </div>

      {/* Bottom Visual Thumbnail Strip — Explicit pixel widths matching PageBar */}
      {docPages.length > 0 && (
        <div
          className="h-[72px] border-t border-white/10 bg-[#14161E] px-3 flex items-center gap-2 overflow-x-auto cv-scroll-dark shrink-0"
          data-testid={`split-standby-pagebar-${pane}`}
        >
          {docPages.map((p, idx) => {
            const pps = pageSize(p, docWidth, docHeight)
            const thumbW = Math.max(36, Math.round(THUMB_H * (pps.width / pps.height)))
            const active = idx === safeIdx
            const isPresentingLive =
              Boolean(pausedPresentation && docId && pausedPresentation.designId === docId && pausedPresentation.index === idx)
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSplitTarget(splitDesignId, idx)
                  switchActivePane(pane)
                }}
                style={{ width: thumbW, height: THUMB_H }}
                className={cn(
                  'relative shrink-0 rounded-md overflow-hidden border transition-all bg-[#0B0D13] cursor-pointer block',
                  isPresentingLive
                    ? 'border-emerald-400 ring-2 ring-emerald-400/50'
                    : active
                      ? 'border-[#02C0CC] ring-2 ring-[#02C0CC]/40'
                      : 'border-white/15 hover:border-white/45 opacity-80 hover:opacity-100'
                )}
                title={p.title ? `${idx + 1}. ${p.title}` : `Slide ${idx + 1}`}
              >
                <DesignPreview page={p} width={pps.width} height={pps.height} />
                <span className="absolute bottom-0.5 left-0.5 rounded bg-black/80 px-1 text-[9px] font-bold text-white tabular-nums">
                  {idx + 1}
                </span>
                {isPresentingLive && (
                  <span className="absolute top-0.5 right-0.5 rounded bg-emerald-500 px-1 text-[8px] font-extrabold text-[#042f1a]">
                    LIVE
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
