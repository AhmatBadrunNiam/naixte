'use client'

import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type Konva from 'konva'
import { Group, Image as KonvaImage, Layer, Rect, Stage } from 'react-konva'
import type { AnyElement, AudioElement, PageData, VideoElement } from '@/lib/types'
import { gradientProps, pageSize } from '@/lib/editor-utils'
import { IDENTITY, animateElementAt, animationSchedule, hasContinuousMotion, isEmphasis, morphState } from '@/lib/animations'
import { animationBox, applyAnimationState, type AnimationBox } from '@/lib/animation-node'
import { beatEnvelopeAt, beatSourceOf } from '@/lib/media/beat-detect'
import { playSfx } from '@/lib/sfx'
import { PreviewElements } from './element-node'
import { useLoadedImage } from './use-loaded-image'

interface PreviewStageProps {
  page: PageData
  designWidth: number
  designHeight: number
  /** v0.5: play element animations (preview mode) */
  animated?: boolean
  /** reset the timeline (bump = restart) */
  playKey?: number
  /** reduce-motion accessibility — jumps to the final state */
  reduceMotion?: boolean
  /** click steps already taken on this page (see animationSchedule) */
  step?: number
  /** seconds the page transition takes; element animations wait for it */
  startDelay?: number
  /** morph transition: where each element comes from on the previous page */
  morphFrom?: Map<string, AnyElement> | null
  /** no sounds and no media playback (the small preview in the panel) */
  silent?: boolean
}

/** start time of a step that is already over (finite, so looping effects keep their phase) */
const LONG_AGO = -1e9

/**
 * Renders one page of a design, scaled to fit its parent box. Non-interactive,
 * clipped to page bounds. When `animated`, runs a rAF timeline that applies
 * entry animations to the element nodes (never mutates the document).
 */
function PreviewStageInner({ page, designWidth, designHeight, animated = true, playKey = 0, reduceMotion = false, step = 0, startDelay = 0, morphFrom = null, silent = false }: PreviewStageProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<Konva.Layer | null>(null)
  const bgRef = useRef<Konva.Rect | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  // v0.18 (Wave 3): per-page size — derived once here so every caller
  // (preview, presenter, thumbnails) gets page overrides for free
  const { width: pw, height: ph } = pageSize(page, designWidth, designHeight)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect
      setSize({ w: r.width, h: r.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const scale = size.w > 0 && size.h > 0 ? Math.min(size.w / pw, size.h / ph) : 0
  const offsetX = size.w > 0 ? (size.w - pw * scale) / 2 : 0
  const offsetY = size.h > 0 ? (size.h - ph * scale) / 2 : 0
  // v0.11.1 fix: the Konva Stage only renders once the ResizeObserver has
  // measured the container (scale > 0), but both playback effects used to
  // bail on the first run (layerRef still null) and their deps never changed
  // afterwards — so preview audio/video and entry animations silently
  // no-op'd depending on a commit-vs-observer race. `stageReady` flips once
  // the stage mounts and re-runs the effects with the layer present.
  const stageReady = scale > 0

  const bg = page.background
  const bgImage = useLoadedImage(bg.type === 'image' ? bg.src : undefined)
  const bgProps =
    bg.type === 'gradient'
      ? gradientProps(bg.from, bg.to, bg.angle, pw, ph)
      : bg.type === 'image'
        ? { fill: bg.fallbackColor ?? '#FFFFFF' }
        : { fill: bg.color }

  // ── v0.5: element animation playback (rAF timeline over Konva nodes) ──
  // depend on the parts playback uses: typing speaker notes replaces `page`
  // and must not restart the animations or the music
  const { elements, transition } = page
  // Sound wave: page-transition SFX — fires when this page's animated
  // stage mounts (the incoming page of a transition; outgoing pages
  // render non-animated, so no double-fire). reduce-motion mutes it —
  // the same accessibility posture as the animation itself.
  useEffect(() => {
    if (!animated || silent || reduceMotion || !stageReady) return
    const sfxId = transition?.sfxId
    if (sfxId && transition?.kind !== 'none') playSfx(sfxId, 0.7)
  }, [animated, silent, reduceMotion, playKey, stageReady, transition])
  /** when each click step began (performance.now ms) */
  const stepStartsRef = useRef<number[]>([])
  const stepRef = useRef(step)
  const firedRef = useRef<Set<string>>(new Set())
  const wakeRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    const layer = layerRef.current
    // Static thumbnails (animated === false) never run timelines or mutate wrapper transforms
    if (!layer || !stageReady || !animated) return
    const { items } = animationSchedule({ elements })
    const schedule = new Map(items.map((it) => [it.el.id, it]))
    const playing = animated && !reduceMotion
    const morphing = playing && morphFrom && startDelay > 0
    const tracked: { el: AnyElement; wrapper: Konva.Group; box: AnimationBox }[] = []
    for (const el of elements) {
      const wrapper = layer.findOne<Konva.Group>(`#anim-${el.id}`)
      if (wrapper && (morphing || schedule.has(el.id))) tracked.push({ el, wrapper, box: animationBox(wrapper) })
    }
    const rest = () => {
      for (const { wrapper, box } of tracked) applyAnimationState(wrapper, IDENTITY, box)
      bgRef.current?.opacity(1)
      bgRef.current?.getLayer()?.batchDraw()
      layer.batchDraw()
    }
    // reduce-motion still honours clicks and exits, it only skips the movement
    if (!animated || !tracked.length) {
      rest()
      return
    }

    const begin = performance.now()
    const starts = stepStartsRef.current
    starts.length = 0
    for (let i = 0; i < stepRef.current; i++) starts.push(LONG_AGO)
    starts.push(begin + (playing ? startDelay * 1000 : 0))

    let raf = 0
    const fired = new Set<string>()
    firedRef.current = fired
    const tick = (now: number) => {
      raf = 0
      const morphRaw = morphing ? (now - begin) / (startDelay * 1000) : 1
      bgRef.current?.opacity(Math.min(1, Math.max(0, morphRaw)))
      let active = morphRaw < 1
      for (const { el, wrapper, box } of tracked) {
        const it = schedule.get(el.id)
        const stepStart = it ? starts[it.step] : undefined
        const t = stepStart === undefined ? -1 : reduceMotion ? Infinity : (now - stepStart) / 1000
        if (it && t >= it.start && !fired.has(el.id)) {
          fired.add(el.id)
          if (el.animation?.sfxId && !silent && Number.isFinite(t) && t < it.end) playSfx(el.animation.sfxId, 0.8)
        }
        let state = IDENTITY
        if (it && el.animation && !(reduceMotion && isEmphasis(el.animation.kind))) {
          state = animateElementAt({ ...el, animation: { ...el.animation, delay: it.start } }, t, { width: pw, height: ph })
          if (stepStart !== undefined && (t < it.end || hasContinuousMotion(el.animation)) && !reduceMotion) active = true
        }
        // an element waiting for its own entrance stays hidden during the morph
        if (morphRaw < 1 && state.opacity > 0) state = morphState(el, morphFrom?.get(el.id), morphRaw)
        applyAnimationState(wrapper, state, box)
      }
      bgRef.current?.getLayer()?.batchDraw()
      layer.batchDraw()
      if (active) raf = requestAnimationFrame(tick)
    }
    wakeRef.current = () => {
      if (!raf) raf = requestAnimationFrame(tick)
    }
    tick(begin) // first frame now, so nothing flashes at its final place
    return () => {
      wakeRef.current = null
      cancelAnimationFrame(raf)
      rest()
    }
  }, [elements, animated, silent, reduceMotion, playKey, pw, ph, stageReady, startDelay, morphFrom])

  // a click: start the next step (or step back) without restarting the page
  useEffect(() => {
    const starts = stepStartsRef.current
    const prevStep = stepRef.current
    stepRef.current = step
    if (step < prevStep) {
      // Stepping backward: allow SFX on current/future steps to fire again when stepping forward
      const { items } = animationSchedule({ elements })
      for (const it of items) {
        if (it.step >= step) firedRef.current.delete(it.el.id)
      }
    }
    while (starts.length <= step) starts.push(starts.length < step ? LONG_AGO : performance.now())
    starts.length = step + 1
    // a click during earlier effects finishes them, like any slide show
    for (let i = 0; i < step; i++) starts[i] = LONG_AGO
    wakeRef.current?.()
  }, [step, elements])

  // ── v0.11: media playback — audio elements, video frames, Beat Sync ──
  // Presentation/preview is where media plays (the editor canvas always
  // shows the poster/waveform representation). Audio drives the beat clock:
  // pulses run only while the beat-source audio is actually playing.
  useEffect(() => {
    const layer = layerRef.current
    if (!layer || !animated || silent) return

    const cleanups: Array<() => void> = []
    const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0))

    // 1. audio: play every autoplay audio element; the first one with a
    //    beat grid becomes the Beat Sync clock
    let beatAudio: HTMLAudioElement | null = null
    for (const el of elements) {
      if (el.type !== 'audio' || el.visible === false || !el.autoplay) continue
      const a = el as AudioElement
      const audio = new Audio(a.src)
      audio.volume = clamp01(a.volume)
      audio.loop = a.loop
      void audio.play().catch(() => { /* autoplay policy — stays silent */ })
      cleanups.push(() => {
        audio.pause()
        audio.removeAttribute('src')
      })
      if (!beatAudio && a.beats?.length) beatAudio = audio
    }

    // 2. video: swap the poster Konva image for a live <video> + redraw
    const videos: Array<{ v: HTMLVideoElement; node: Konva.Image; prev: CanvasImageSource | undefined; trimStart: number; trimEnd: number; loop: boolean }> = []
    if (!reduceMotion) {
      for (const el of elements) {
        if (el.type !== 'video' || el.visible === false || !el.autoplay) continue
        const vd = el as VideoElement
        // v0.11.1 fix: VideoNode renders a GROUP (poster + play chip + trim
        // badge) that carries the element id — findOne('#id') returns that
        // Group, which has no .image(), so the live-frame swap silently
        // skipped EVERY video. Target the KonvaImage inside the group.
        const group = layer.findOne<Konva.Group>(`#${vd.id}`)
        const node = (group?.findOne('Image') as Konva.Image | undefined) ?? undefined
        if (!node || typeof node.image !== 'function') continue
        const v = document.createElement('video')
        v.src = vd.src
        v.loop = vd.loop
        v.muted = vd.muted
        v.volume = clamp01(vd.volume)
        v.playsInline = true
        const prev = node.image() as CanvasImageSource | undefined
        // v0.11.1 fix: the trim seek must happen ONCE. Seeking inside every
        // `canplay` event self-sustains a loop (seek completes → readyState
        // transitions → canplay refires → seek back to trimStart…) that
        // freezes the video at trimStart with play() re-invoked ~130×/s.
        let didTrimSeek = false
        const onCanPlay = () => {
          try {
            if (!didTrimSeek && vd.trimStart > 0) {
              didTrimSeek = true
              v.currentTime = vd.trimStart
            }
          } catch {
            /* seek not ready */
          }
          void v.play().catch(() => { /* autoplay policy — poster stays */ })
        }
        v.addEventListener('canplay', onCanPlay)
        node.image(v)
        videos.push({ v, node, prev, trimStart: vd.trimStart, trimEnd: vd.trimEnd, loop: vd.loop })
        cleanups.push(() => {
          v.removeEventListener('canplay', onCanPlay)
          v.pause()
          v.removeAttribute('src')
          v.load()
          node.image(prev ?? undefined)
        })
      }
    }

    // 3. beat pulses + continuous video redraw
    const beatTargets = elements.filter(
      (e) => (e.beatPulse ?? 0) > 0 && e.visible !== false,
    )
    const beats = beatSourceOf({ elements })?.beats
    const bases = new Map<string, { x: number; y: number; scaleX: number; scaleY: number; offsetX: number; offsetY: number }>()
    for (const el of beatTargets) {
      const node = layer.findOne(`#${el.id}`)
      if (!node) continue
      bases.set(el.id, { x: node.x(), y: node.y(), scaleX: node.scaleX(), scaleY: node.scaleY(), offsetX: node.offsetX(), offsetY: node.offsetY() })
    }

    const restoreBeatTargets = () => {
      for (const el of beatTargets) {
        const node = layer.findOne(`#${el.id}`)
        const base = bases.get(el.id)
        if (node && base) {
          node.x(base.x)
          node.y(base.y)
          node.scaleX(base.scaleX)
          node.scaleY(base.scaleY)
          node.offsetX(base.offsetX)
          node.offsetY(base.offsetY)
        }
      }
      layer.batchDraw()
    }

    if (videos.length > 0 || (beatTargets.length > 0 && beatAudio && beats && !reduceMotion)) {
      let raf = 0
      const tick = () => {
        for (const { v, node, trimStart, trimEnd, loop } of videos) {
          // v0.11.1: honour the trim window — non-looping pauses at trimEnd,
          // looping wraps back to trimStart (the native loop attr wraps to 0)
          if (trimEnd < v.duration && v.currentTime >= trimEnd) {
            if (loop) {
              try {
                v.currentTime = trimStart
              } catch {
                /* seek not ready */
              }
            } else v.pause()
          }
          node.getLayer()?.batchDraw()
        }
        if (beatAudio && beats) {
          const t = beatAudio.currentTime
          for (const el of beatTargets) {
            const node = layer.findOne(`#${el.id}`)
            const base = bases.get(el.id)
            if (!node || !base) continue
            const pulse = 1 + (el.beatPulse ?? 0) * 0.12 * beatEnvelopeAt(beats, t)
            node.scaleX(base.scaleX * pulse)
            node.scaleY(base.scaleY * pulse)
            node.x(base.x)
            node.y(base.y)
          }
          layer.batchDraw()
        }
        raf = requestAnimationFrame(tick)
      }
      raf = requestAnimationFrame(tick)
      cleanups.push(() => cancelAnimationFrame(raf))
    }

    return () => {
      for (const fn of cleanups) fn()
      restoreBeatTargets()
    }
  }, [elements, animated, silent, reduceMotion, playKey, stageReady])

  const containerBg =
    bg.type === 'gradient'
      ? `linear-gradient(${bg.angle}deg, ${bg.from}, ${bg.to})`
      : bg.type === 'image'
        ? (bg.fallbackColor ?? '#FFFFFF')
        : bg.color

  const visibleEmbeds = useMemo(
    () =>
      animated
        ? page.elements.filter((el): el is import('@/lib/types').EmbedElement => el.type === 'embed' && el.visible)
        : [],
    [animated, page.elements]
  )

  return (
    <div
      ref={containerRef}
      className="w-full h-full overflow-hidden"
      style={{ background: containerBg }}
      data-testid="preview-stage"
    >
      {scale > 0 && (
        <Stage width={size.w} height={size.h}>
          {/* Background and elements share one Layer so Canvas 2D blend modes composite against page background */}
          <Layer
            ref={layerRef}
            listening={false}
            x={offsetX}
            y={offsetY}
            scale={{ x: scale, y: scale }}
            clip={{ x: 0, y: 0, width: pw, height: ph }}
          >
            <Rect ref={bgRef} width={pw} height={ph} {...bgProps} />
            {bg.type === 'image' && bgImage && (() => {
              const iw = bgImage.naturalWidth || bgImage.width || pw
              const ih = bgImage.naturalHeight || bgImage.height || ph
              const s = Math.max(pw / iw, ph / ih)
              const dw = iw * s
              const dh = ih * s
              return (
                <Group clipX={0} clipY={0} clipWidth={pw} clipHeight={ph}>
                  <KonvaImage image={bgImage} x={(pw - dw) / 2} y={(ph - dh) / 2} width={dw} height={dh} />
                </Group>
              )
            })()}
            <PreviewElements elements={page.elements} />
          </Layer>
          {/* Only mount interactive embed hit-layer when animated preview actually has visible embeds */}
          {visibleEmbeds.length > 0 && (
            <Layer x={offsetX} y={offsetY} scale={{ x: scale, y: scale }}>
              {visibleEmbeds.map((el) => (
                <Rect
                  key={el.id}
                  x={el.x}
                  y={el.y}
                  width={el.width}
                  height={el.height}
                  fill="transparent"
                  cursor="pointer"
                  onClick={(e) => {
                    e.cancelBubble = true
                    e.evt?.stopPropagation?.()
                    window.open(el.url, '_blank', 'noopener,noreferrer')
                  }}
                  onTap={(e) => {
                    e.cancelBubble = true
                    e.evt?.stopPropagation?.()
                    window.open(el.url, '_blank', 'noopener,noreferrer')
                  }}
                />
              ))}
            </Layer>
          )}
        </Stage>
      )}
    </div>
  )
}

const PreviewStage = memo(PreviewStageInner)
export default PreviewStage
