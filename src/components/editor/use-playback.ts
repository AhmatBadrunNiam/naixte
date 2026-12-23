'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { PageData } from '@/lib/types'
import { animationSchedule } from '@/lib/animations'

/** Slide-show position: forward plays the next click step, then the next page. */
export function usePlayback(pages: PageData[], startIndex: number, startStep = 0) {
  const [pos, setPos] = useState({ index: startIndex, from: null as number | null, step: startStep, key: 0 })
  const index = Math.max(0, Math.min(pos.index, pages.length - 1))
  const steps = useMemo(() => (pages[index] ? animationSchedule(pages[index]).steps : 0), [pages, index])

  const goTo = useCallback((target: number) => {
    setPos((p) => {
      const next = Math.max(0, Math.min(target, pages.length - 1))
      return next === p.index ? p : { index: next, from: next > p.index ? p.index : null, step: 0, key: p.key + 1 }
    })
  }, [pages.length])
  const setPosition = useCallback((targetIndex: number, targetStep = 0) => {
    const safeIdx = Math.max(0, Math.min(targetIndex, pages.length - 1))
    setPos((p) => ({ index: safeIdx, from: null, step: Math.max(0, targetStep), key: p.key + 1 }))
  }, [pages.length])
  const next = useCallback(() => {
    setPos((p) => {
      const curIdx = Math.max(0, Math.min(p.index, pages.length - 1))
      const curSteps = pages[curIdx] ? animationSchedule(pages[curIdx]).steps : 0
      if (p.step < curSteps) return { ...p, step: p.step + 1 }
      const nextIdx = Math.max(0, Math.min(curIdx + 1, pages.length - 1))
      return nextIdx === curIdx ? p : { index: nextIdx, from: curIdx, step: 0, key: p.key + 1 }
    })
  }, [pages])
  const prev = useCallback(() => {
    setPos((p) => {
      if (p.step > 0) return { ...p, step: p.step - 1 }
      const curIdx = Math.max(0, Math.min(p.index, pages.length - 1))
      const prevIdx = Math.max(0, curIdx - 1)
      return prevIdx === curIdx ? p : { index: prevIdx, from: null, step: 0, key: p.key + 1 }
    })
  }, [pages.length])
  const replay = useCallback(() => setPos((p) => ({ ...p, step: 0, key: p.key + 1 })), [])

  const atEnd = index >= pages.length - 1 && pos.step >= steps
  const atStart = index === 0 && pos.step === 0
  /** props for <TransitionStage> */
  const stage = {
    from: pos.from !== null ? pages[pos.from] ?? null : null,
    step: pos.step,
    playKey: pos.key,
    // going back shows the page at once, like any slide show
    withTransition: pos.from !== null || pos.key === 0,
  }
  return { index, fromIndex: pos.from, steps, step: pos.step, next, prev, goTo, setPosition, replay, atEnd, atStart, stage }
}

/** next/prev on the usual slide-show keys */
export function usePlaybackKeys(next: () => void, prev: () => void, close: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const inField = Boolean(target?.closest?.('textarea, input, select') || target?.isContentEditable)
      if (e.key === 'Escape') {
        if (inField) {
          // Blur notes/quick-edit input first instead of exiting presentation immediately
          target?.blur?.()
          return
        }
        return close()
      }
      // typing in the speaker notes must not change the slide
      if (inField) return
      if ((e.key === 'Enter' || e.key === ' ') && target?.closest?.('button')) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        next()
      }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        prev()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, prev, close])
}
