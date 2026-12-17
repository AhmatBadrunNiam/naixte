'use client'

import { useEffect, useMemo } from 'react'
import dynamic from 'next/dynamic'
import { ChevronLeft, ChevronRight, RotateCcw, Square, Sparkles } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { flattenAnimations, hasContinuousMotion, pageAnimationDuration } from '@/lib/animations'
import type { PageData } from '@/lib/types'

const TransitionStage = dynamic(() => import('./transition-stage'), { ssr: false })

interface CanvasLiveAnimOverlayProps {
  pages: PageData[]
  currentPage: number
  designWidth: number
  designHeight: number
  panX: number
  panY: number
  slideWidthPx: number
  slideHeightPx: number
}

/**
 * Direct PowerPoint-style live animation simulation overlay rendered right over
 * the exact main editor canvas slide rectangle for `page` and `all-pages` modes.
 */
export function CanvasLiveAnimOverlay({
  pages,
  currentPage,
  designWidth,
  designHeight,
  panX,
  panY,
  slideWidthPx,
  slideHeightPx,
}: CanvasLiveAnimOverlayProps) {
  const playback = useEditorStore((s) => s.canvasAnimPlayback)
  const stopCanvasAnimation = useEditorStore((s) => s.stopCanvasAnimation)
  const playPageAnimation = useEditorStore((s) => s.playPageAnimation)
  const advanceAllPagesAnimation = useEditorStore((s) => s.advanceAllPagesAnimation)

  const activeIdx = playback?.mode === 'all-pages' ? playback.pageIndex : currentPage
  const rawPage = pages[activeIdx] ?? null
  const prevPage = activeIdx > 0 ? (pages[activeIdx - 1] ?? null) : null
  const flatPage = useMemo(() => (rawPage ? flattenAnimations(rawPage) : null), [rawPage])

  const isOverlayMode = playback?.mode === 'page' || playback?.mode === 'all-pages'
  const withTransition = playback?.mode === 'all-pages' ? activeIdx > 0 || Boolean(rawPage?.transition && rawPage.transition.kind !== 'none') : Boolean(playback?.mode === 'page' && playback.withTransition)

  // Compute exact playback duration for current slide (transition + all flattened element animations + brief hold)
  const slideDurationMs = useMemo(() => {
    if (!rawPage || !flatPage) return 1500
    const transSec =
      withTransition && rawPage.transition && rawPage.transition.kind !== 'none'
        ? Math.max(0.1, rawPage.transition.duration ?? 0.7)
        : 0
    const animSec = pageAnimationDuration(flatPage)
    const loopExtra = flatPage.elements.some((e) => e.animation && hasContinuousMotion(e.animation)) ? 1.1 : 0
    const holdSec = playback?.mode === 'all-pages' ? 0.95 : 0.75
    return Math.round(Math.max(1.3, transSec + animSec + loopExtra + holdSec) * 1000)
  }, [rawPage, flatPage, withTransition, playback?.mode])

  // Auto-finish (`page`) or auto-advance (`all-pages`)
  useEffect(() => {
    if (!playback || !isOverlayMode) return
    const timer = window.setTimeout(() => {
      const cur = useEditorStore.getState().canvasAnimPlayback
      if (!cur || cur.runId !== playback.runId) return
      if (cur.mode === 'all-pages') {
        if (cur.pageIndex + 1 < pages.length) {
          advanceAllPagesAnimation(cur.pageIndex + 1)
        } else {
          stopCanvasAnimation()
        }
      } else {
        stopCanvasAnimation()
      }
    }, slideDurationMs)
    return () => window.clearTimeout(timer)
  }, [playback, isOverlayMode, slideDurationMs, pages.length, advanceAllPagesAnimation, stopCanvasAnimation])

  // Esc cancels playback immediately
  useEffect(() => {
    if (!playback) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        stopCanvasAnimation()
      }
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [playback, stopCanvasAnimation])

  if (!playback) return null

  // Element-only mode: elements animate directly on Konva layer; show only a lightweight non-blocking HUD pill
  if (playback.mode === 'elements') {
    return (
      <div
        data-testid="canvas-anim-hud"
        className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full border border-[#02C0CC]/40 bg-[#12141A]/90 backdrop-blur-md px-3 py-1.5 shadow-xl"
      >
        <span className="h-2 w-2 rounded-full bg-[#02C0CC] animate-pulse" />
        <span className="text-[11px] font-semibold text-white">
          Preview Elemen ({playback.elementIds.length})
        </span>
        <button
          type="button"
          onClick={stopCanvasAnimation}
          className="pointer-events-auto ml-1 flex items-center gap-1 rounded-full bg-white/10 hover:bg-rose-500/80 px-2 py-0.5 text-[10px] font-semibold text-white transition-colors cursor-pointer"
        >
          <Square size={9} fill="currentColor" /> Stop
        </button>
      </div>
    )
  }

  if (!flatPage || slideWidthPx <= 0 || slideHeightPx <= 0) return null

  const isAll = playback.mode === 'all-pages'
  const progressPct = isAll ? Math.round(((activeIdx + 1) / Math.max(1, pages.length)) * 100) : 100

  return (
    <>
      {/* Exact pixel-aligned live stage right over the main editor canvas slide */}
      <div
        data-testid="canvas-live-anim-stage"
        onMouseDown={(e) => {
          e.stopPropagation()
        }}
        style={{
          position: 'absolute',
          left: panX,
          top: panY,
          width: slideWidthPx,
          height: slideHeightPx,
          zIndex: 25,
          borderRadius: 2,
          overflow: 'hidden',
          boxShadow: '0 0 0 2px rgba(2, 192, 204, 0.75), 0 18px 48px rgba(0, 0, 0, 0.45)',
        }}
      >
        <TransitionStage
          page={flatPage}
          from={withTransition ? prevPage : null}
          designWidth={designWidth}
          designHeight={designHeight}
          playKey={playback.runId}
          withTransition={withTransition}
        />
      </div>

      {/* Floating top-center simulation control HUD */}
      <div
        data-testid="canvas-anim-hud"
        className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-full border border-[#02C0CC]/45 bg-[#12141A]/92 backdrop-blur-md px-3.5 py-1.5 shadow-2xl"
      >
        <Sparkles size={12} className="text-[#02C0CC] shrink-0" />
        <span className="text-[11px] font-semibold text-white whitespace-nowrap">
          {isAll
            ? `Simulasi Semua Slide · ${activeIdx + 1} / ${pages.length}`
            : `View Page Animasi · Slide ${activeIdx + 1} / ${pages.length}`}
        </span>

        {isAll && pages.length > 1 && (
          <div className="flex items-center gap-1 ml-0.5">
            <div className="w-16 h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full bg-[#02C0CC] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <button
              type="button"
              disabled={activeIdx <= 0}
              onClick={() => advanceAllPagesAnimation(activeIdx - 1)}
              aria-label="Slide sebelumnya"
              className="p-1 rounded-full text-white/75 hover:text-white hover:bg-white/10 disabled:opacity-30 cursor-pointer"
            >
              <ChevronLeft size={13} />
            </button>
            <button
              type="button"
              disabled={activeIdx >= pages.length - 1}
              onClick={() => advanceAllPagesAnimation(activeIdx + 1)}
              aria-label="Slide berikutnya"
              className="p-1 rounded-full text-white/75 hover:text-white hover:bg-white/10 disabled:opacity-30 cursor-pointer"
            >
              <ChevronRight size={13} />
            </button>
          </div>
        )}

        {!isAll && (
          <button
            type="button"
            onClick={() => playPageAnimation({ withTransition: true })}
            className="flex items-center gap-1 rounded-full bg-white/10 hover:bg-[#02C0CC]/30 px-2 py-0.5 text-[10px] font-semibold text-white transition-colors cursor-pointer"
          >
            <RotateCcw size={10} /> Ulangi
          </button>
        )}

        <button
          type="button"
          onClick={stopCanvasAnimation}
          data-testid="stop-canvas-anim-btn"
          className="flex items-center gap-1 rounded-full bg-rose-500/85 hover:bg-rose-500 px-2.5 py-0.5 text-[10px] font-semibold text-white transition-colors cursor-pointer"
        >
          <Square size={9} fill="currentColor" /> Stop
        </button>
      </div>
    </>
  )
}
