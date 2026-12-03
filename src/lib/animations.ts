// ─────────────────────────────────────────────────────────────
// NAIXTE animation engine (v0.5)
//
// Pure functions of time — completely independent from Konva.
// The same engine drives: editor preview playback, PreviewOverlay
// page playback + transitions, and video export frame rendering.
// Static exports (PNG/JPG/PDF/SVG) ignore animations entirely.
// ─────────────────────────────────────────────────────────────

import { isSfxId } from '@/lib/assets/sfx-pack'
import type {
  AnimationDirection,
  AnimationEasing,
  AnimationKind,
  AnyElement,
  ElementAnimation,
  PageData,
  PageTransition,
  TransitionKind,
} from '@/lib/types'

// ── easings ──────────────────────────────────────────────────

export function applyEasing(t: number, easing: AnimationEasing): number {
  switch (easing) {
    case 'linear':
      return t
    case 'easeIn':
      return t * t * t
    case 'easeOut':
      return 1 - Math.pow(1 - t, 3)
    case 'easeInOut':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
    case 'spring': {
      // damped spring approximation
      const c = 2 * Math.PI * 0.9 // frequency
      const decay = 4.5
      return 1 - Math.exp(-decay * t) * Math.cos(c * t)
    }
    default:
      return t
  }
}

// ── per-element animation state at time t ────────────────────

export interface AnimatedElementState {
  /** 0..1 multiplier over the element's base opacity */
  opacity: number
  /** page-space translation deltas */
  dx: number
  dy: number
  /** scale multipliers (relative to base size) */
  scaleX: number
  scaleY: number
  /** additional rotation in degrees */
  rotation: number
  /** hidden fraction of the element box per edge: [top, right, bottom, left] */
  clip: [number, number, number, number] | null
}

export const IDENTITY: AnimatedElementState = {
  opacity: 1,
  dx: 0,
  dy: 0,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  clip: null,
}

type AnimatedBox = { x?: number; y?: number; width: number; height: number; animation?: ElementAnimation }

export const isEmphasis = (kind: AnimationKind) =>
  kind === 'breathe' || kind === 'spin' || kind === 'shake' || kind === 'flash'

/** direction used when an effect has none: rise/fly come up, spins turn clockwise */
export function defaultDirection(kind: AnimationKind): AnimationDirection {
  if (kind === 'rise' || kind === 'fly') return 'up'
  if (kind === 'spin' || kind === 'rotate') return 'right'
  return 'left'
}

/** turning effects: 'left' = counter-clockwise, 'right' = clockwise */
export const isTurning = (kind: AnimationKind) => kind === 'spin' || kind === 'rotate'

/**
 * Compute an element's animated state at time `t` (seconds since the page
 * was shown). Returns IDENTITY when the animation is finished or absent.
 * `page` lets 'fly' start outside the page.
 */
export function animateElementAt(
  el: AnimatedBox,
  t: number,
  page: { width: number; height: number } = { width: 1920, height: 1080 }
): AnimatedElementState {
  const a = el.animation
  if (!a || !a.kind || a.kind === 'none') return IDENTITY
  const local = t - (a.delay || 0)
  const dur = Math.max(0.05, a.duration || 0.9)

  if (isEmphasis(a.kind)) {
    if (local <= 0) return IDENTITY
    // breathe loops for as long as the page is shown
    if (a.kind === 'breathe') return emphasisState(a, (local % dur) / dur)
    return local >= dur ? IDENTITY : emphasisState(a, local / dur)
  }

  // an exit is the entrance played backwards, ending hidden
  const progress = a.exit ? 1 - local / dur : local / dur
  if (progress >= 1) return IDENTITY
  if (progress <= 0) return { ...IDENTITY, opacity: 0 }
  return entranceState(el, a, applyEasing(progress, a.easing || 'easeOut'), progress, page)
}

function emphasisState(a: ElementAnimation, phase: number): AnimatedElementState {
  switch (a.kind) {
    case 'spin':
      return { ...IDENTITY, rotation: applyEasing(phase, a.easing || 'easeInOut') * (a.direction === 'left' ? -360 : 360) }
    case 'shake':
      return { ...IDENTITY, rotation: 5 * Math.sin(phase * Math.PI * 6) * (1 - phase) }
    case 'flash':
      return { ...IDENTITY, opacity: 0.6 + 0.4 * Math.cos(phase * Math.PI * 4) }
    default: {
      // breathe — scale pulse 1 → 1.04 → 1
      const s = 1 + 0.04 * Math.sin(phase * Math.PI * 2)
      return { ...IDENTITY, scaleX: s, scaleY: s }
    }
  }
}

/** p = eased progress (may overshoot 1 with 'spring'), raw = linear progress */
function entranceState(
  el: AnimatedBox,
  a: ElementAnimation,
  p: number,
  raw: number,
  page: { width: number; height: number }
): AnimatedElementState {
  const inv = 1 - p
  const fadeIn = Math.min(1, raw * 2.5)
  const dir = a.direction ?? defaultDirection(a.kind)
  // unit vector from the resting place towards where the element starts
  const from = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] }[dir]

  switch (a.kind) {
    case 'fade':
      return { ...IDENTITY, opacity: Math.min(1, p) }
    case 'rise':
    case 'pan': {
      const tx = Math.max(80, el.width * 0.35)
      const ty = Math.max(80, el.height * 0.35)
      return { ...IDENTITY, opacity: fadeIn, dx: from[0] * inv * tx, dy: from[1] * inv * ty }
    }
    case 'fly': {
      const x = el.x ?? 0
      const y = el.y ?? 0
      const dx = dir === 'left' ? -(x + el.width) : dir === 'right' ? page.width - x : 0
      const dy = dir === 'up' ? page.height - y : dir === 'down' ? -(y + el.height) : 0
      return { ...IDENTITY, dx: dx * inv, dy: dy * inv }
    }
    case 'bounce': {
      // drops in and settles with two smaller bounces
      const b = raw < 0.5 ? 1 - 4 * raw * raw : raw < 0.8 ? 0.2 * (1 - ((raw - 0.65) / 0.15) ** 2) : 0.06 * (1 - ((raw - 0.9) / 0.1) ** 2)
      return { ...IDENTITY, opacity: fadeIn, dy: -b * Math.max(160, page.height * 0.3) }
    }
    case 'pop': {
      const s = 0.6 + 0.4 * p * (1 + 0.25 * Math.sin(Math.min(1, p) * Math.PI))
      return { ...IDENTITY, scaleX: s, scaleY: s, opacity: fadeIn }
    }
    case 'wipe': {
      const hidden = Math.max(0, inv)
      return {
        ...IDENTITY,
        clip: [dir === 'up' ? hidden : 0, dir === 'left' ? hidden : 0, dir === 'down' ? hidden : 0, dir === 'right' ? hidden : 0],
      }
    }
    case 'split': {
      const side = Math.max(0, inv) / 2
      return { ...IDENTITY, clip: [0, side, 0, side] }
    }
    case 'zoom': {
      const s = 0.3 + 0.7 * p
      return { ...IDENTITY, scaleX: s, scaleY: s, opacity: fadeIn }
    }
    case 'rotate':
      // turns into place: counter-clockwise starts turned clockwise
      return { ...IDENTITY, rotation: inv * (dir === 'left' ? 90 : -90), opacity: fadeIn, scaleX: 0.8 + 0.2 * p, scaleY: 0.8 + 0.2 * p }
    case 'flip':
      return { ...IDENTITY, scaleX: Math.cos((inv * Math.PI) / 2), opacity: fadeIn }
    default:
      return IDENTITY
  }
}

// ── play order: click / with previous / after previous ───────

export interface ScheduledAnimation {
  el: AnyElement
  /** 0 = plays when the page appears, n = plays on the n-th click */
  step: number
  /** seconds after the step begins */
  start: number
  end: number
}

/** The page's effects in play order, resolved to click steps and start times. */
export function animationSchedule(page: Pick<PageData, 'elements'>): { items: ScheduledAnimation[]; steps: number } {
  const animated = page.elements
    .map((el, i) => ({ el, order: el.animation?.order ?? i }))
    .filter(({ el }) => el.visible !== false && el.animation && el.animation.kind !== 'none')
    .sort((a, b) => a.order - b.order)
  let step = 0
  let base = 0 // where 'with previous' effects start counting
  let stepEnd = 0
  const items = animated.map(({ el }) => {
    const a = el.animation as ElementAnimation
    if (a.trigger === 'click') {
      step++
      base = stepEnd = 0
    } else if (a.trigger === 'after') {
      base = stepEnd
    }
    const start = base + Math.max(0, a.delay || 0)
    const end = start + Math.max(0.05, a.duration || 0.9)
    stepEnd = Math.max(stepEnd, end)
    return { el, step, start, end }
  })
  return { items, steps: step }
}

/** Pause before a click step when nobody is there to click (video, autoplay). */
const AUTO_CLICK_GAP = 0.6

/** Resolve triggers into plain delays, so a page plays by itself. */
export function flattenAnimations(page: PageData): PageData {
  if (!page.elements.some((el) => el.animation?.trigger && el.animation.trigger !== 'with')) return page
  const { items } = animationSchedule(page)
  const startOf = new Map<string, number>()
  let stepStart = 0
  let end = 0
  items.forEach((it, i) => {
    if (i > 0 && it.step !== items[i - 1].step) stepStart = end + AUTO_CLICK_GAP
    else if (i === 0 && it.step > 0) stepStart = AUTO_CLICK_GAP
    startOf.set(it.el.id, stepStart + it.start)
    end = Math.max(end, stepStart + it.end)
  })
  return {
    ...page,
    elements: page.elements.map((el) =>
      el.animation && startOf.has(el.id)
        ? { ...el, animation: { ...el.animation, trigger: undefined, delay: startOf.get(el.id) as number } }
        : el
    ),
  }
}

// ── page transitions ─────────────────────────────────────────

/** How one page is drawn mid-transition; x/y and clip are page fractions. */
export interface TransitionLayer {
  x: number
  y: number
  scaleX: number
  scaleY: number
  opacity: number
  clip: [number, number, number, number] | null
  /** visible circle, 1 = reaches the corners */
  circle: number | null
}

const STILL: TransitionLayer = { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1, clip: null, circle: null }

/**
 * The one definition of every page transition, sampled by the preview (as
 * CSS keyframes) and by the video compositor. `raw` is 0..1 linear time.
 */
export function transitionFrame(
  kind: TransitionKind,
  direction: AnimationDirection | undefined,
  raw: number
): { incoming: TransitionLayer; outgoing: TransitionLayer; outgoingOnTop: boolean } {
  const p = applyEasing(Math.min(1, Math.max(0, raw)), 'easeInOut')
  const inv = 1 - p
  // the way the motion travels
  const [vx, vy] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[direction ?? 'left']
  const frame = (incoming: Partial<TransitionLayer>, outgoing: Partial<TransitionLayer> = {}, outgoingOnTop = false) => ({
    incoming: { ...STILL, ...incoming },
    outgoing: { ...STILL, ...outgoing },
    outgoingOnTop,
  })
  switch (kind) {
    case 'fade':
      return frame({ opacity: p })
    case 'slide':
      return frame({ x: -vx * inv || 0, y: -vy * inv || 0 }, { x: vx * p || 0, y: vy * p || 0 })
    case 'cover':
      return frame({ x: -vx * inv || 0, y: -vy * inv || 0 })
    case 'uncover':
      return frame({}, { x: vx * p || 0, y: vy * p || 0 }, true)
    case 'wipe':
      return frame({ clip: [vy < 0 ? inv : 0, vx > 0 ? inv : 0, vy > 0 ? inv : 0, vx < 0 ? inv : 0] })
    case 'split':
      return frame({ clip: [0, inv / 2, 0, inv / 2] })
    case 'circle':
      return frame({ circle: p })
    case 'zoom':
      return frame({ scaleX: 0.5 + 0.5 * p, scaleY: 0.5 + 0.5 * p, opacity: p })
    case 'flip':
      return p < 0.5
        ? frame({ opacity: 0 }, { scaleX: 1 - 2 * p })
        : frame({ scaleX: 2 * p - 1 }, { opacity: 0 })
    default:
      // none = cut; morph moves the elements themselves (see morphPairs)
      return frame({})
  }
}

// ── morph: the same object on two pages travels between its places ──

/** The page as it looks once its effects have played: exited elements are gone. */
export function withoutExited(page: PageData): PageData {
  return page.elements.some((e) => e.animation?.exit)
    ? { ...page, elements: page.elements.filter((e) => !e.animation?.exit) }
    : page
}

/** what makes two elements "the same object" when their ids differ */
function morphIdentity(el: AnyElement): string {
  const e = el as unknown as Record<string, unknown>
  return `${el.type}|${e.text ?? e.src ?? e.pathData ?? e.svg ?? e.emoji ?? e.fill ?? ''}`
}

/** incoming element id → its counterpart on the outgoing page */
export function morphPairs(from: PageData, to: PageData): Map<string, AnyElement> {
  const pairs = new Map<string, AnyElement>()
  // an object that already left its page does not travel back
  const left = withoutExited(from).elements.filter((e) => e.visible !== false)
  const take = (el: AnyElement, same: (c: AnyElement) => boolean) => {
    const i = left.findIndex(same)
    if (i >= 0) pairs.set(el.id, left.splice(i, 1)[0])
  }
  const targets = to.elements.filter((e) => e.visible !== false)
  for (const el of targets) take(el, (c) => c.id === el.id && c.type === el.type)
  for (const el of targets) if (!pairs.has(el.id)) take(el, (c) => morphIdentity(c) === morphIdentity(el))
  return pairs
}

/** centre of an element; Konva rotates around the top-left corner */
function centerOf(el: AnyElement): [number, number] {
  const r = ((el.rotation ?? 0) * Math.PI) / 180
  const w = el.width / 2
  const h = el.height / 2
  return [el.x + w * Math.cos(r) - h * Math.sin(r), el.y + w * Math.sin(r) + h * Math.cos(r)]
}

/** State of `el` at `raw` (0..1) of a morph that starts at `prev`'s place. */
export function morphState(el: AnyElement, prev: AnyElement | undefined, raw: number): AnimatedElementState {
  const p = applyEasing(Math.min(1, Math.max(0, raw)), 'easeInOut')
  if (!prev) return { ...IDENTITY, opacity: p }
  const inv = 1 - p
  const [cx, cy] = centerOf(el)
  const [px, py] = centerOf(prev)
  let sx = prev.width / Math.max(1, el.width)
  let sy = prev.height / Math.max(1, el.height)
  if (el.type === 'text' && prev.type === 'text') sx = sy = prev.fontSize / Math.max(1, el.fontSize)
  else if (el.type === 'line') sy = 1
  else if (el.rotation || prev.rotation) sx = sy = Math.sqrt(sx * sy) // a turned box would shear
  const prevOpacity = (prev.opacity ?? 1) / Math.max(0.01, el.opacity ?? 1)
  return {
    ...IDENTITY,
    dx: (px - cx) * inv,
    dy: (py - cy) * inv,
    scaleX: 1 + (sx - 1) * inv,
    scaleY: 1 + (sy - 1) * inv,
    rotation: ((prev.rotation ?? 0) - (el.rotation ?? 0)) * inv,
    opacity: Math.min(1, 1 + (prevOpacity - 1) * inv),
  }
}

// ── timing helpers ───────────────────────────────────────────

/** Total playback time of a page's element animations (seconds). */
export function pageAnimationDuration(page: PageData): number {
  let max = 0
  for (const el of flattenAnimations(page).elements) {
    const a = el.animation
    if (!a || a.kind === 'none') continue
    if (a.kind === 'breathe') continue // looping — does not extend the timeline
    max = Math.max(max, (a.delay || 0) + Math.max(0.05, a.duration || 0.9))
  }
  return max
}

/** Minimum seconds a page stays visible in autoplay (canva-like pacing). */
export function pageHoldDuration(page: PageData): number {
  const anim = pageAnimationDuration(page)
  const complexity = Math.min(4, page.elements.length / 4)
  return Math.max(2.2, anim + 0.8 + complexity * 0.4)
}

// ── Magic Animate — deterministic one-click animation pass ──

const HEADING_FONT_RATIO = 0.06 // fontSize > 6% of page height = heading

/**
 * Magic Animate: assign tasteful entry animations to every element of a page
 * (deterministic — no AI needed). Layout-aware rules:
 *   - large text (headline) → rise, slight delay
 *   - body text → fade
 *   - images → pan (from the nearest edge) or zoom
 *   - shapes/decorations → pop / breathe
 *   - page transition → fade
 * Elements keep relative order: delay scales with stacking order.
 */
export function magicAnimatePage(page: PageData, pageHeight: number, speed: 'slow' | 'medium' | 'fast' = 'medium', pageWidth = 1080): PageData {
  const base = speed === 'slow' ? 1.25 : speed === 'fast' ? 0.7 : 1
  let delayCursor = 0
  const elements = page.elements.map((el) => {
    const anim = magicAnimationFor(el, pageWidth, pageHeight, base, delayCursor)
    if (anim) delayCursor = Math.min(delayCursor + 0.12 * base, 1.4)
    return anim ? { ...el, animation: anim } : { ...el, animation: undefined }
  })
  return {
    ...page,
    elements,
    transition: { kind: 'fade', duration: 0.7 },
  }
}

function magicAnimationFor(
  el: AnyElement,
  pageWidth: number,
  pageHeight: number,
  base: number,
  delay: number
): ElementAnimation | undefined {
  const duration = 0.8 * base
  const direction = pickDirection(el, pageWidth)

  if (el.type === 'text') {
    const isHeading = el.fontSize / pageHeight > HEADING_FONT_RATIO || el.bold
    return {
      kind: isHeading ? 'rise' : 'fade',
      duration,
      delay: Math.min(delay, isHeading ? 0.1 : 0.5 * base),
      easing: 'easeOut',
      direction: isHeading ? 'up' : undefined,
    }
  }
  if (el.type === 'image' || el.type === 'sticker') {
    return { kind: 'pan', duration: duration * 1.15, delay: Math.min(delay, 0.8 * base), easing: 'easeOut', direction }
  }
  if (el.type === 'rect' || el.type === 'ellipse' || el.type === 'triangle' || el.type === 'star' || el.type === 'path') {
    return { kind: 'pop', duration: duration * 0.9, delay: Math.min(delay, 1.0 * base), easing: 'spring' }
  }
  if (el.type === 'line' || el.type === 'stroke') {
    return { kind: 'wipe', duration, delay: Math.min(delay, 1.1 * base), easing: 'easeOut', direction: 'left' }
  }
  return { kind: 'fade', duration, delay: Math.min(delay, 1.2 * base), easing: 'easeOut' }
}

function pickDirection(el: { x: number; y: number; width: number; height: number }, pageWidth: number): 'left' | 'right' | 'up' | 'down' {
  // pan in from the nearest edge of the element
  const distLeft = el.x
  const distRight = Math.abs(pageWidth - (el.x + el.width))
  const distTop = el.y
  const min = Math.min(distLeft, distTop, distRight)
  if (min === distTop) return 'down'
  if (min === distLeft) return 'left'
  return 'right'
}

/** Remove animations from every element on a page. */
export function clearPageAnimations(page: PageData): PageData {
  return {
    ...page,
    elements: page.elements.map((el) => ({ ...el, animation: undefined })),
    transition: undefined,
  }
}

/** Human labels for the animation panel. */
export const ANIMATION_KINDS: { kind: AnimationKind; label: string; hint: string }[] = [
  { kind: 'none', label: 'None', hint: 'Remove animation' },
  { kind: 'fade', label: 'Fade', hint: 'Softly fades in' },
  { kind: 'rise', label: 'Rise', hint: 'Floats up into place' },
  { kind: 'pan', label: 'Pan', hint: 'Drifts in from one side' },
  { kind: 'fly', label: 'Fly in', hint: 'Flies in from outside the page' },
  { kind: 'pop', label: 'Pop', hint: 'Springy scale-in' },
  { kind: 'bounce', label: 'Bounce', hint: 'Drops in and bounces' },
  { kind: 'wipe', label: 'Wipe', hint: 'Reveals from an edge' },
  { kind: 'split', label: 'Split', hint: 'Opens from the centre' },
  { kind: 'zoom', label: 'Zoom', hint: 'Scales up into view' },
  { kind: 'rotate', label: 'Rotate', hint: 'Spins in' },
  { kind: 'flip', label: 'Flip', hint: 'Turns around its vertical axis' },
  { kind: 'breathe', label: 'Breathe', hint: 'Gently pulses (loops)' },
  { kind: 'spin', label: 'Spin', hint: 'One full turn' },
  { kind: 'shake', label: 'Shake', hint: 'Short shake for attention' },
  { kind: 'flash', label: 'Flash', hint: 'Blinks twice' },
]

export const TRANSITION_KINDS: { kind: TransitionKind; label: string; hint: string }[] = [
  { kind: 'none', label: 'None', hint: 'Instant cut' },
  { kind: 'fade', label: 'Fade', hint: 'Crossfade between pages' },
  { kind: 'slide', label: 'Push', hint: 'New page pushes the old one' },
  { kind: 'morph', label: 'Morph', hint: 'Same objects move to their new place' },
  { kind: 'cover', label: 'Cover', hint: 'New page slides over' },
  { kind: 'uncover', label: 'Uncover', hint: 'Old page slides away' },
  { kind: 'wipe', label: 'Wipe', hint: 'Reveals from an edge' },
  { kind: 'split', label: 'Split', hint: 'Opens from the centre' },
  { kind: 'circle', label: 'Circle', hint: 'Opens in a circle' },
  { kind: 'zoom', label: 'Zoom', hint: 'Scales up into view' },
  { kind: 'flip', label: 'Flip', hint: 'Turns like a card' },
]

/** transitions whose direction can be chosen */
export const DIRECTIONAL_TRANSITIONS: TransitionKind[] = ['slide', 'cover', 'uncover', 'wipe']

/** normalize/clamp an incoming animation config (used by store + AI actions) */
export function sanitizeAnimation(input: unknown): ElementAnimation | undefined {
  if (!input || typeof input !== 'object') return undefined
  const a = input as Partial<ElementAnimation>
  const kind = a.kind
  if (!kind || !ANIMATION_KINDS.some((k) => k.kind === kind)) return undefined
  if (kind === 'none') return undefined
  const easing = (['linear', 'easeIn', 'easeOut', 'easeInOut', 'spring'] as const).includes(a.easing as never)
    ? (a.easing as AnimationEasing)
    : 'easeOut'
  const direction = (['left', 'right', 'up', 'down'] as const).includes(a.direction as never)
    ? (a.direction as ElementAnimation['direction'])
    : undefined
  // Sound wave: sfxId must name a real pack sound — unknown ids are
  // dropped (never stored), so hostile/AI input can only pick from
  // the 16 bundled files.
  const sfxId = isSfxId(a.sfxId) ? a.sfxId : undefined
  return {
    kind,
    duration: Math.min(4, Math.max(0.1, Number(a.duration) || 0.9)),
    delay: Math.min(5, Math.max(0, Number(a.delay) || 0)),
    easing,
    direction,
    ...(a.trigger === 'click' || a.trigger === 'after' ? { trigger: a.trigger } : {}),
    ...(a.exit === true ? { exit: true } : {}),
    ...(Number.isFinite(a.order) ? { order: a.order } : {}),
    ...(sfxId ? { sfxId } : {}),
  }
}

/** normalize/clamp a page transition config (Sound wave: sfxId rides along) */
export function sanitizePageTransition(input: unknown): PageTransition | undefined {
  if (!input || typeof input !== 'object') return undefined
  const t = input as Partial<PageTransition>
  const kind = t.kind
  if (!kind || !TRANSITION_KINDS.some((k) => k.kind === kind)) return undefined
  if (kind === 'none') return undefined
  const direction = (['left', 'right', 'up', 'down'] as const).includes(t.direction as never)
    ? (t.direction as PageTransition['direction'])
    : undefined
  const sfxId = isSfxId(t.sfxId) ? t.sfxId : undefined
  return {
    kind,
    duration: Math.min(2.5, Math.max(0.1, Number(t.duration) || 0.7)),
    ...(direction ? { direction } : {}),
    ...(sfxId ? { sfxId } : {}),
  }
}
