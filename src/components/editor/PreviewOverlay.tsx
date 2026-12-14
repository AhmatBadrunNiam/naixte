'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X, Gauge } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { animationSchedule, pageHoldDuration } from '@/lib/animations'
import { usePlayback, usePlaybackKeys } from './use-playback'

const TransitionStage = dynamic(() => import('./canvas/transition-stage'), { ssr: false })

/** Canva-style fullscreen Preview — animated pages, transitions, autoplay. */
export function PreviewOverlay() {
  const open = useEditorStore((s) => s.previewOpen)
  // mounts fresh per session, so it always starts on the page being edited
  return open ? <PreviewOverlayInner /> : null
}

function PreviewOverlayInner() {
  const setOpen = useEditorStore((s) => s.setPreviewOpen)
  const rawPages = useEditorStore((s) => s.pages)
  const width = useEditorStore((s) => s.width)
  const height = useEditorStore((s) => s.height)
  const { pages, startIdx } = useMemo(() => {
    const cur = useEditorStore.getState().currentPage
    const entries = rawPages.map((p, origIdx) => ({ p, origIdx })).filter(({ p }) => !p.hidden)
    if (!entries.length) return { pages: rawPages, startIdx: Math.min(cur, Math.max(0, rawPages.length - 1)) }
    const found = entries.findIndex((e) => e.origIdx === cur)
    const fallback = entries.findIndex((e) => e.origIdx > cur)
    return {
      pages: entries.map((e) => e.p),
      startIdx: found >= 0 ? found : fallback >= 0 ? fallback : 0,
    }
  }, [rawPages])
  const { index, steps, step, next, prev, goTo, replay, atStart, atEnd, stage } = usePlayback(pages, startIdx)
  const [autoPlay, setAutoPlay] = useState(false)
  const [reduceMotion, setReduceMotion] = useState(false)
  const page = pages[index]

  const close = useCallback(() => setOpen(false), [setOpen])
  usePlaybackKeys(next, prev, close)

  // autoplay: take the next click step, then the next page
  useEffect(() => {
    if (!autoPlay || !page) return
    const stepEnd = Math.max(0, ...animationSchedule(page).items.filter((it) => it.step === step).map((it) => it.end))
    const wait = step < steps ? stepEnd + 0.6 : steps > 0 ? stepEnd + 2.2 : pageHoldDuration(page)
    const transition = step === 0 && !reduceMotion && page.transition ? page.transition.duration : 0
    const t = setTimeout(() => {
      if (!atEnd) next()
      else if (pages.length > 1) goTo(0)
      else replay()
    }, (wait + transition) * 1000)
    return () => clearTimeout(t)
  }, [autoPlay, page, step, steps, atEnd, next, goTo, replay, pages.length, reduceMotion, stage.playKey])

  return (
    <div className="fixed inset-0 z-[100] bg-[#0F1015] flex flex-col" role="dialog" aria-label="Design preview">
      <div className="h-14 flex items-center justify-between px-3 shrink-0">
        <div className="flex items-center gap-2 text-sm font-semibold text-white/90 px-2">
          Preview <span className="text-white/50 font-normal">— page {index + 1} of {pages.length}{steps > 0 && ` · click ${step} of ${steps}`}</span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full text-white hover:bg-white/15 hover:text-white"
            onClick={replay}
            aria-label="Replay this page"
            title="Replay this page"
          >
            <RotateCcw size={16} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className={cn('rounded-full text-white hover:bg-white/15 hover:text-white', autoPlay && 'bg-white/15')}
            onClick={() => setAutoPlay((v) => !v)}
            aria-label={autoPlay ? 'Pause autoplay' : 'Play presentation'}
            title={autoPlay ? 'Pause' : 'Auto-play'}
          >
            {autoPlay ? <Pause size={17} /> : <Play size={17} />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className={cn('rounded-full text-white hover:bg-white/15 hover:text-white', reduceMotion && 'bg-white/15 text-[#02C0CC]')}
            onClick={() => setReduceMotion((v) => !v)}
            aria-label="Toggle reduced motion"
            title="Reduce motion (accessibility)"
          >
            <Gauge size={17} />
          </Button>
          <Button variant="ghost" size="icon" className="rounded-full text-white hover:bg-white/15 hover:text-white" onClick={() => setOpen(false)} aria-label="Close preview">
            <X size={19} />
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 relative bg-[#0F1015]">
        {/* a click anywhere advances, like a slide show */}
        <div className="absolute inset-0 p-4 cursor-pointer" onClick={next}>
          {page && <TransitionStage page={page} designWidth={width} designHeight={height} reduceMotion={reduceMotion} {...stage} />}
        </div>

        {(pages.length > 1 || steps > 0) && (
          <>
            <button
              onClick={prev}
              disabled={atStart}
              className={cn('absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-[#16171D]/90 text-white flex items-center justify-center hover:bg-[#7630D7] transition-colors disabled:opacity-30 disabled:hover:bg-[#16171D]/90')}
              aria-label="Previous page"
            >
              <ChevronLeft size={22} />
            </button>
            <button
              onClick={next}
              disabled={atEnd}
              className={cn('absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-[#16171D]/90 text-white flex items-center justify-center hover:bg-[#7630D7] transition-colors disabled:opacity-30 disabled:hover:bg-[#16171D]/90')}
              aria-label="Next page"
            >
              <ChevronRight size={22} />
            </button>
          </>
        )}
      </div>

      {pages.length > 1 && (
        <div className="h-14 flex items-center justify-center gap-2 shrink-0">
          {pages.map((_, i) => (
            <button
              key={i}
              onClick={() => goTo(i)}
              className={cn('h-2 rounded-full transition-all', i === index ? 'w-7 bg-[#02C0CC]' : 'w-2 bg-white/25 hover:bg-white/50')}
              aria-label={`Go to page ${i + 1}`}
              aria-current={i === index}
            />
          ))}
        </div>
      )}
    </div>
  )
}
