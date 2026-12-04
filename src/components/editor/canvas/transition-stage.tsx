'use client'

import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PageData } from '@/lib/types'
import { morphPairs, transitionFrame, withoutExited, type TransitionLayer } from '@/lib/animations'
import { pageSize } from '@/lib/editor-utils'
import PreviewStage from './preview-stage'

interface TransitionStageProps {
  page: PageData
  /** page being left; null = the first page, which enters from black */
  from: PageData | null
  designWidth: number
  designHeight: number
  /** bump to play the transition and the animations again */
  playKey: number
  step?: number
  /** false = show the page at once (going back) */
  withTransition?: boolean
  reduceMotion?: boolean
  silent?: boolean
}

const KEYFRAMES = 24

function toCss(l: TransitionLayer): Keyframe {
  const clip = l.circle !== null
    ? `circle(${l.circle * 71}% at 50% 50%)` // 70.7 % reaches the corners
    : l.diamond != null
      ? (() => {
          const r = l.diamond * 100
          return `polygon(50% ${50 - r}%, ${50 + r}% 50%, 50% ${50 + r}%, ${50 - r}% 50%)`
        })()
      : l.clip
        ? `inset(${l.clip.map((v) => `${v * 100}%`).join(' ')})`
        : 'none'
  const rot = l.rotateY ? `perspective(1200px) rotateY(${l.rotateY.toFixed(1)}deg) ` : ''
  return {
    transform: `${rot}translate(${l.x * 100}%, ${l.y * 100}%) scale(${l.scaleX}, ${l.scaleY})`,
    opacity: l.opacity,
    clipPath: clip,
    filter: l.blur && l.blur > 0.05 ? `blur(${l.blur.toFixed(1)}px)` : 'none',
  }
}

/**
 * One slide-show screen: plays `page`'s transition over `from`, then its
 * element animations. Preview, Present and the Animate panel all use it.
 */
export default function TransitionStage(props: TransitionStageProps) {
  // remount per play: every run starts from a clean stage
  return <TransitionRun key={`${props.page.id}-${props.playKey}`} {...props} />
}

function TransitionRun({ page, from, designWidth, designHeight, playKey, step = 0, withTransition = true, reduceMotion = false, silent = false }: TransitionStageProps) {
  const inRef = useRef<HTMLDivElement>(null)
  const outRef = useRef<HTMLDivElement>(null)
  // the run is fixed at mount; edits to the page must not restart it
  const [run] = useState(() => {
    const t = page.transition
    const play = withTransition && !reduceMotion && !!t && t.kind !== 'none'
    // the page being left shows its end state: exited elements stay gone
    return { kind: t?.kind ?? 'none', direction: t?.direction, seconds: play ? Math.max(0.1, t?.duration ?? 0.7) : 0, from: from && withoutExited(from) }
  })
  const [done, setDone] = useState(run.seconds === 0)
  const morphFrom = useMemo(() => (run.kind === 'morph' && run.seconds > 0 ? morphPairs(run.from ?? { ...page, elements: [] }, page) : null), [run])
  const outgoing = useMemo(() => {
    if (!run.from || !morphFrom) return run.from
    // matched objects travel on the incoming page; the rest stays and fades
    const moved = new Set([...morphFrom.values()].map((e) => e.id))
    return { ...run.from, elements: run.from.elements.filter((e) => !moved.has(e.id)) }
  }, [run, morphFrom])

  useLayoutEffect(() => {
    if (run.seconds === 0) return
    const frames = Array.from({ length: KEYFRAMES + 1 }, (_, i) => transitionFrame(run.kind, run.direction, i / KEYFRAMES))
    const timing: KeyframeAnimationOptions = { duration: run.seconds * 1000, fill: 'both' }
    const animations = [
      inRef.current?.animate(frames.map((f) => toCss(f.incoming)), timing),
      outRef.current?.animate(frames.map((f) => toCss(f.outgoing)), timing),
    ]
    const t = setTimeout(() => setDone(true), run.seconds * 1000)
    return () => {
      clearTimeout(t)
      animations.forEach((a) => a?.cancel())
    }
  }, [run])

  const { width, height } = pageSize(page, designWidth, designHeight)
  const onTop = transitionFrame(run.kind, run.direction, 0).outgoingOnTop

  return (
    <div className="w-full h-full flex items-center justify-center" style={{ containerType: 'size' }}>
      <div
        className="relative overflow-hidden"
        style={{ aspectRatio: `${width} / ${height}`, width: `min(100cqw, calc(100cqh * ${width / height}))` }}
      >
        {!done && outgoing && (
          <div ref={outRef} className="absolute inset-0" style={{ zIndex: onTop ? 1 : 0 }}>
            <PreviewStage page={outgoing} designWidth={designWidth} designHeight={designHeight} animated={false} />
          </div>
        )}
        <div ref={inRef} className="absolute inset-0">
          <PreviewStage
            page={page}
            designWidth={designWidth}
            designHeight={designHeight}
            animated
            playKey={playKey}
            reduceMotion={reduceMotion}
            step={step}
            startDelay={run.seconds}
            morphFrom={morphFrom}
            silent={silent}
          />
        </div>
      </div>
    </div>
  )
}
