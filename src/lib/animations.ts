// ─────────────────────────────────────────────────────────────
// NAIXTE animation engine (v2 — Paket P Physics & Choreography)
//
// Pure functions of time — completely independent from Konva.
// The same engine drives: editor preview playback, PreviewOverlay
// page playback + transitions, video export frame rendering,
// and NAIXTE MCP AI motion choreography.
// Static exports (PNG/JPG/PDF/SVG) ignore animations entirely.
// ─────────────────────────────────────────────────────────────

import { isSfxId } from '@/lib/assets/sfx-pack'
import type {
  AnimationDirection,
  AnimationEasing,
  AnimationKind,
  AnimationSpeed,
  AnimationTrigger,
  AnyElement,
  ElementAnimation,
  EmphasisLoopKind,
  MotionPresetId,
  PageData,
  PageTransition,
  TransitionKind,
} from '@/lib/types'

// ── easings (Apple Design + Emil Kowalski + GSAP curves) ─────

const ALL_EASINGS: readonly AnimationEasing[] = [
  'linear',
  'easeIn',
  'easeOut',
  'easeInOut',
  'spring',
  'expoOut',
  'quintOut',
  'backOut',
  'elasticOut',
  'appleSmooth',
  'appleBouncy',
]

export const EASING_OPTIONS: { id: AnimationEasing; label: string; hint: string }[] = [
  { id: 'appleSmooth', label: 'Apple Smooth', hint: 'Critically damped fluid settle (zero bounce)' },
  { id: 'expoOut', label: 'Expo Out', hint: 'Snappy keynote entrance (fast start, silk stop)' },
  { id: 'quintOut', label: 'Quint Out', hint: 'Strong deceleration for UI & cards' },
  { id: 'backOut', label: 'Back Out', hint: 'Subtle crisp overshoot (power/energy)' },
  { id: 'appleBouncy', label: 'Apple Bounce', hint: 'Physical spring with gentle momentum overshoot' },
  { id: 'elasticOut', label: 'Elastic', hint: 'Playful spring recoil for callouts' },
  { id: 'easeOut', label: 'Ease Out', hint: 'Classic smooth entrance' },
  { id: 'easeInOut', label: 'Ease In-Out', hint: 'Smooth on-screen movement & morph' },
  { id: 'spring', label: 'Spring', hint: 'Damped spring settle' },
  { id: 'linear', label: 'Linear', hint: 'Constant speed (loops / crawls)' },
  { id: 'easeIn', label: 'Ease In', hint: 'Accelerating exit' },
]

export function applyEasing(rawT: number, easing: AnimationEasing): number {
  const t = Math.min(1, Math.max(0, rawT))
  if (t <= 0) return 0
  if (t >= 1) return 1
  switch (easing) {
    case 'linear':
      return t
    case 'easeIn':
      return t * t * t
    case 'easeOut':
      return 1 - Math.pow(1 - t, 3)
    case 'easeInOut':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
    case 'expoOut':
      return 1 - Math.pow(2, -10 * t)
    case 'quintOut':
      return 1 - Math.pow(1 - t, 5)
    case 'backOut': {
      const c1 = 1.4
      const c3 = c1 + 1
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
    }
    case 'elasticOut': {
      const c4 = (2 * Math.PI) / 3
      return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1
    }
    case 'appleSmooth': {
      // Critically damped spring approximation (damping = 1.0, response ≈ 0.4)
      const w = 8.2
      const val = 1 - (1 + w * t) * Math.exp(-w * t)
      const end = 1 - (1 + w) * Math.exp(-w)
      return val / end
    }
    case 'appleBouncy': {
      // Underdamped Apple fluid spring (damping ≈ 0.78)
      const decay = 5.4
      const freq = Math.PI * 1.85
      const val = 1 - Math.exp(-decay * t) * (Math.cos(freq * t) + (decay / freq) * Math.sin(freq * t) * 0.28)
      const end = 1 - Math.exp(-decay) * (Math.cos(freq) + (decay / freq) * Math.sin(freq) * 0.28)
      return val / end
    }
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
  /** Paket P: optional skew deltas (Konva skewX / skewY) */
  skewX?: number
  skewY?: number
  /** Paket P: optional Gaussian blur radius in px (for blur_in) */
  blur?: number
  /** Paket P: optional 0..1 kinetic text progress (typewriter / word_reveal / count_up) */
  textProgress?: number
  /** Paket P: kinetic text mode active when textProgress is set */
  textMode?: 'typewriter' | 'word_reveal' | 'count_up'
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

export const EMPHASIS_KINDS: readonly EmphasisLoopKind[] = [
  'breathe',
  'float',
  'pulse_glow',
  'heartbeat',
  'wiggle',
  'ken_burns',
  'spin',
  'shake',
  'flash',
]

export const LOOPING_EMPHASIS_KINDS: readonly EmphasisLoopKind[] = [
  'breathe',
  'float',
  'pulse_glow',
  'heartbeat',
  'wiggle',
  'ken_burns',
]

export const KINETIC_TEXT_KINDS: readonly AnimationKind[] = ['typewriter', 'word_reveal', 'count_up']

export const isEmphasis = (kind: AnimationKind): kind is EmphasisLoopKind =>
  (EMPHASIS_KINDS as readonly string[]).includes(kind)

export const isLoopingEmphasis = (kind: AnimationKind): boolean =>
  (LOOPING_EMPHASIS_KINDS as readonly string[]).includes(kind)

export const isKineticText = (kind: AnimationKind): kind is 'typewriter' | 'word_reveal' | 'count_up' =>
  (KINETIC_TEXT_KINDS as readonly string[]).includes(kind)

export const hasContinuousMotion = (a?: ElementAnimation): boolean =>
  !!a && (isLoopingEmphasis(a.kind) || (!!a.loop && !a.exit))

/** direction used when an effect has none: rise/fly come up, spins turn clockwise */
export function defaultDirection(kind: AnimationKind): AnimationDirection {
  if (kind === 'rise' || kind === 'fly' || kind === 'swing_drop') return 'up'
  if (kind === 'spin' || kind === 'rotate') return 'right'
  return 'left'
}

/** turning effects: 'left' = counter-clockwise, 'right' = clockwise */
export const isTurning = (kind: AnimationKind) => kind === 'spin' || kind === 'rotate'

export const DIRECTIONAL_KINDS: AnimationKind[] = [
  'pan',
  'fly',
  'rise',
  'wipe',
  'diagonal_wipe',
  'skew_slide',
  'rotate',
  'spin',
]

// ── kinetic text formatter (typewriter / word_reveal / count_up) ──

function formatAnimatedNumber(token: string, progress: number): string {
  // Detect separators: Indonesian format (e.g. 2.542.129.452 or 2,54) vs US format (1,250.50)
  const clean = token.trim()
  const dotCount = (clean.match(/\./g) || []).length
  const commaCount = (clean.match(/,/g) || []).length

  let decimalSep: '.' | ',' | null = null
  let thousandSep: '.' | ',' | null = null
  let numericStr = clean

  if (dotCount > 1 && commaCount <= 1) {
    // e.g. 2.542.129.452 or 2.542.129,50 (Indonesian)
    thousandSep = '.'
    decimalSep = commaCount === 1 ? ',' : null
    numericStr = clean.replace(/\./g, '').replace(',', '.')
  } else if (commaCount > 1 && dotCount <= 1) {
    // e.g. 1,250,000 or 1,250,000.50 (US)
    thousandSep = ','
    decimalSep = dotCount === 1 ? '.' : null
    numericStr = clean.replace(/,/g, '')
  } else if (dotCount === 1 && commaCount === 1) {
    if (clean.lastIndexOf(',') > clean.lastIndexOf('.')) {
      thousandSep = '.'
      decimalSep = ','
      numericStr = clean.replace(/\./g, '').replace(',', '.')
    } else {
      thousandSep = ','
      decimalSep = '.'
      numericStr = clean.replace(/,/g, '')
    }
  } else if (commaCount === 1) {
    const after = clean.split(',')[1]
    if (after.length === 3 && clean.split(',')[0].length >= 1) {
      thousandSep = ','
      numericStr = clean.replace(',', '')
    } else {
      decimalSep = ','
      numericStr = clean.replace(',', '.')
    }
  } else if (dotCount === 1) {
    const after = clean.split('.')[1]
    if (after.length === 3 && clean.split('.')[0].length >= 1 && !clean.startsWith('0.')) {
      thousandSep = '.'
      numericStr = clean.replace('.', '')
    } else {
      decimalSep = '.'
    }
  }

  const target = Number(numericStr)
  if (!Number.isFinite(target)) return token

  const decimals = decimalSep ? (clean.split(decimalSep)[1]?.length ?? 0) : 0
  const current = target * Math.min(1, Math.max(0, progress))
  const fixed = decimals > 0 ? current.toFixed(decimals) : String(Math.round(current))
  const [intPart, decPart] = fixed.split('.')

  const formattedInt = thousandSep
    ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, thousandSep)
    : intPart

  return decPart !== undefined && decimalSep ? `${formattedInt}${decimalSep}${decPart}` : formattedInt
}

/** Pure text transformer for kinetic text & KPI count-up animations. */
export function formatKineticText(
  fullText: string,
  mode: 'typewriter' | 'word_reveal' | 'count_up',
  progress: number
): string {
  const p = Math.min(1, Math.max(0, progress))
  if (p >= 0.999 || !fullText) return fullText
  if (p <= 0) return mode === 'count_up' ? fullText.replace(/\d[\d.,]*/g, (tok) => formatAnimatedNumber(tok, 0)) : ''

  if (mode === 'typewriter') {
    const count = Math.max(1, Math.floor(fullText.length * p))
    return fullText.slice(0, count)
  }

  if (mode === 'word_reveal') {
    const tokens = fullText.match(/\S+\s*/g) ?? [fullText]
    const count = Math.max(1, Math.ceil(tokens.length * p))
    return tokens.slice(0, count).join('').trimEnd()
  }

  // count_up: preserve text, currency symbols, and units while counting up numbers
  return fullText.replace(/\d[\d.,]*/g, (tok) => formatAnimatedNumber(tok, p))
}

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
    if (isLoopingEmphasis(a.kind)) return emphasisState(a.kind, (local % dur) / dur, a.easing, a.direction, 1)
    return local >= dur ? IDENTITY : emphasisState(a.kind, local / dur, a.easing, a.direction, 1)
  }

  // an exit is the entrance played backwards, ending hidden
  const progress = a.exit ? 1 - local / dur : local / dur
  if (progress >= 1) {
    // Paket P: multi-phase continuous loop after entrance completes
    if (!a.exit && a.loop && local > dur) {
      const loopDur = Math.max(0.4, a.loop.duration || 2.6)
      const after = local - dur
      const ramp = Math.min(1, after / 0.35)
      const intensity = Math.min(2, Math.max(0.25, a.loop.intensity ?? 1)) * ramp
      return emphasisState(a.loop.kind, (after % loopDur) / loopDur, 'easeInOut', a.direction, intensity)
    }
    return IDENTITY
  }
  if (progress <= 0) return { ...IDENTITY, opacity: 0 }
  return entranceState(el, a, applyEasing(progress, a.easing || 'easeOut'), progress, page)
}

function emphasisState(
  kind: EmphasisLoopKind,
  phase: number,
  easing: AnimationEasing = 'easeInOut',
  direction?: AnimationDirection,
  intensity = 1
): AnimatedElementState {
  switch (kind) {
    case 'spin':
      return { ...IDENTITY, rotation: applyEasing(phase, easing || 'easeInOut') * (direction === 'left' ? -360 : 360) }
    case 'shake':
      return { ...IDENTITY, rotation: 5 * intensity * Math.sin(phase * Math.PI * 6) * (1 - phase) }
    case 'flash':
      return { ...IDENTITY, opacity: 0.6 + 0.4 * Math.cos(phase * Math.PI * 4) }
    case 'float': {
      // Smooth weightless levitation
      const dy = -10 * intensity * Math.sin(phase * Math.PI * 2)
      const rot = 0.8 * intensity * Math.sin(phase * Math.PI * 2)
      return { ...IDENTITY, dy, rotation: rot }
    }
    case 'pulse_glow': {
      const wave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2)
      const s = 1 + 0.03 * intensity * wave
      return { ...IDENTITY, scaleX: s, scaleY: s, opacity: 0.84 + 0.16 * (1 - wave * 0.65) }
    }
    case 'heartbeat': {
      // Double lub-dub beat per cycle
      const beat1 = Math.exp(-Math.pow((phase - 0.18) / 0.07, 2))
      const beat2 = 0.72 * Math.exp(-Math.pow((phase - 0.36) / 0.08, 2))
      const s = 1 + 0.085 * intensity * (beat1 + beat2)
      return { ...IDENTITY, scaleX: s, scaleY: s }
    }
    case 'wiggle': {
      const rot = 4.5 * intensity * Math.sin(phase * Math.PI * 4) * Math.sin(phase * Math.PI)
      return { ...IDENTITY, rotation: rot }
    }
    case 'ken_burns': {
      // Slow editorial photo drift + zoom (smooth ping-pong)
      const wave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2)
      const s = 1 + 0.07 * intensity * wave
      return { ...IDENTITY, scaleX: s, scaleY: s, dx: -10 * intensity * wave, dy: -6 * intensity * wave }
    }
    default: {
      // breathe — scale pulse 1 → 1.04 → 1
      const s = 1 + 0.04 * intensity * Math.sin(phase * Math.PI * 2)
      return { ...IDENTITY, scaleX: s, scaleY: s }
    }
  }
}

/** p = eased progress (may overshoot 1 with spring/backOut/elasticOut), raw = linear progress */
function entranceState(
  el: AnimatedBox,
  a: ElementAnimation,
  p: number,
  raw: number,
  page: { width: number; height: number }
): AnimatedElementState {
  const inv = 1 - p
  const fadeIn = Math.min(1, raw * 2.6)
  const dir = a.direction ?? defaultDirection(a.kind)
  // unit vector from the resting place towards where the element starts
  const from = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] }[dir]

  switch (a.kind) {
    case 'fade':
      return { ...IDENTITY, opacity: Math.min(1, Math.max(0, p)) }
    case 'rise':
    case 'pan': {
      const tx = Math.max(56, Math.min(220, el.width * 0.28))
      const ty = Math.max(48, Math.min(180, el.height * 0.32))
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
      const s = 0.72 + 0.28 * p * (1 + 0.18 * Math.sin(Math.min(1, raw) * Math.PI))
      return { ...IDENTITY, scaleX: s, scaleY: s, opacity: fadeIn }
    }
    case 'elastic_pop': {
      const ep = applyEasing(raw, 'elasticOut')
      const s = 0.65 + 0.35 * ep
      return { ...IDENTITY, scaleX: s, scaleY: s, opacity: fadeIn }
    }
    case 'scale_down': {
      // Apple Keynote signature: starts slightly larger (1.12x) and settles to 1.0x
      const s = 1 + 0.14 * inv
      return { ...IDENTITY, scaleX: s, scaleY: s, opacity: Math.min(1, raw * 2.2) }
    }
    case 'blur_in': {
      // Cinematic focus-in with subtle settle (Apple / Linear)
      const s = 1.04 - 0.04 * p
      return {
        ...IDENTITY,
        opacity: Math.min(1, Math.max(0, p * 1.15)),
        scaleX: s,
        scaleY: s,
        dy: 14 * inv,
        blur: Math.max(0, 12 * inv),
      }
    }
    case 'skew_slide': {
      // Kinetic editorial slide with velocity skew that snaps straight
      const tx = Math.max(90, Math.min(260, el.width * 0.42))
      const skewSign = dir === 'right' ? 1 : -1
      return {
        ...IDENTITY,
        opacity: fadeIn,
        dx: from[0] * inv * tx,
        dy: from[1] * inv * 72,
        skewX: skewSign * 0.22 * inv,
      }
    }
    case 'swing_drop': {
      // Swings down from top edge with damped pendulum settle
      const swing = Math.sin(raw * Math.PI * 2.2) * Math.exp(-3.4 * raw) * 14
      return {
        ...IDENTITY,
        opacity: fadeIn,
        dy: -54 * inv,
        rotation: -14 * inv + swing,
        scaleX: 0.92 + 0.08 * p,
        scaleY: 0.92 + 0.08 * p,
      }
    }
    case 'wipe': {
      const hidden = Math.max(0, inv)
      return {
        ...IDENTITY,
        clip: [dir === 'up' ? hidden : 0, dir === 'left' ? hidden : 0, dir === 'down' ? hidden : 0, dir === 'right' ? hidden : 0],
      }
    }
    case 'diagonal_wipe': {
      const hidden = Math.max(0, inv)
      return {
        ...IDENTITY,
        opacity: Math.min(1, raw * 3),
        clip: [hidden * 0.65, dir === 'right' ? 0 : hidden, 0, dir === 'right' ? hidden : 0],
      }
    }
    case 'curtain': {
      // Vertical curtain opening smoothly from horizontal centerline
      const half = Math.max(0, inv) / 2
      return { ...IDENTITY, clip: [half, 0, half, 0] }
    }
    case 'split': {
      const side = Math.max(0, inv) / 2
      return { ...IDENTITY, clip: [0, side, 0, side] }
    }
    case 'zoom': {
      const s = 0.82 + 0.18 * p
      return { ...IDENTITY, scaleX: s, scaleY: s, opacity: fadeIn }
    }
    case 'rotate':
      // turns into place: counter-clockwise starts turned clockwise
      return { ...IDENTITY, rotation: inv * (dir === 'left' ? 90 : -90), opacity: fadeIn, scaleX: 0.86 + 0.14 * p, scaleY: 0.86 + 0.14 * p }
    case 'flip':
      return { ...IDENTITY, scaleX: Math.max(0.01, Math.cos((Math.max(0, inv) * Math.PI) / 2)), opacity: fadeIn }
    case 'flip_x':
      return { ...IDENTITY, scaleY: Math.max(0.01, Math.cos((Math.max(0, inv) * Math.PI) / 2)), opacity: fadeIn }
    case 'typewriter':
      return { ...IDENTITY, opacity: Math.min(1, raw * 6), textProgress: raw, textMode: 'typewriter' }
    case 'word_reveal':
      return { ...IDENTITY, opacity: Math.min(1, raw * 3), dy: 10 * inv, textProgress: p, textMode: 'word_reveal' }
    case 'count_up':
      return {
        ...IDENTITY,
        opacity: Math.min(1, raw * 3),
        scaleX: 0.94 + 0.06 * Math.min(1, p),
        scaleY: 0.94 + 0.06 * Math.min(1, p),
        textProgress: Math.min(1, Math.max(0, p)),
        textMode: 'count_up',
      }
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

// ── page transitions (16 varieties incl. cinematic Paket P) ──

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
  /** Paket P: Gaussian blur px */
  blur?: number
  /** Paket P: diamond iris 0..1 (1 = full) */
  diamond?: number | null
  /** Paket P: 3D perspective Y rotation in degrees */
  rotateY?: number
}

const STILL: TransitionLayer = { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1, clip: null, circle: null, blur: 0, diamond: null, rotateY: 0 }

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
    case 'blur_dissolve':
      return frame(
        { opacity: p, blur: 14 * inv, scaleX: 1.03 - 0.03 * p, scaleY: 1.03 - 0.03 * p },
        { opacity: inv, blur: 10 * p, scaleX: 1 - 0.03 * p, scaleY: 1 - 0.03 * p }
      )
    case 'slide':
      return frame({ x: -vx * inv || 0, y: -vy * inv || 0 }, { x: vx * p || 0, y: vy * p || 0 })
    case 'parallax_push':
      // Outgoing moves at 40% speed and dims softly while incoming glides cleanly on top
      return frame(
        { x: -vx * inv || 0, y: -vy * inv || 0 },
        { x: vx * p * 0.4 || 0, y: vy * p * 0.4 || 0, opacity: 1 - 0.35 * p, scaleX: 1 - 0.04 * p, scaleY: 1 - 0.04 * p }
      )
    case 'cover':
      return frame({ x: -vx * inv || 0, y: -vy * inv || 0 })
    case 'uncover':
      return frame({}, { x: vx * p || 0, y: vy * p || 0 }, true)
    case 'wipe':
      return frame({ clip: [vy < 0 ? inv : 0, vx > 0 ? inv : 0, vy > 0 ? inv : 0, vx < 0 ? inv : 0] })
    case 'split':
      return frame({ clip: [0, inv / 2, 0, inv / 2] })
    case 'curtain':
      return frame({ clip: [inv / 2, 0, inv / 2, 0] })
    case 'circle':
      return frame({ circle: p })
    case 'iris_diamond':
      return frame({ diamond: p })
    case 'zoom':
      return frame({ scaleX: 0.5 + 0.5 * p, scaleY: 0.5 + 0.5 * p, opacity: p })
    case 'dolly_zoom':
      // Cinematic camera push-through: outgoing zooms forward & fades, incoming glides from 0.88 → 1
      return frame(
        { scaleX: 0.88 + 0.12 * p, scaleY: 0.88 + 0.12 * p, opacity: p },
        { scaleX: 1 + 0.18 * p, scaleY: 1 + 0.18 * p, opacity: inv }
      )
    case 'flip':
      return p < 0.5
        ? frame({ opacity: 0 }, { scaleX: 1 - 2 * p })
        : frame({ scaleX: 2 * p - 1 }, { opacity: 0 })
    case 'cube_3d': {
      const sign = vx >= 0 ? 1 : -1
      return frame(
        { x: -vx * inv * 0.72 || 0, rotateY: -sign * 72 * inv, opacity: Math.min(1, p * 1.4) },
        { x: vx * p * 0.72 || 0, rotateY: sign * 72 * p, opacity: Math.max(0, 1 - p * 1.3) }
      )
    }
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
    if (isLoopingEmphasis(a.kind)) continue // looping — does not extend the timeline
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

// ── Paket P: 6 Motion Choreography Presets (Anti-Monoton) ───

export interface MotionPresetMeta {
  id: MotionPresetId
  label: string
  tagline: string
  mood: string
  accent: string
  transition: PageTransition
}

export const MOTION_PRESETS: MotionPresetMeta[] = [
  {
    id: 'keynote-minimal',
    label: 'Keynote Minimal',
    tagline: 'Apple-grade blur focus, scale settle & Morph',
    mood: 'Apple Keynote',
    accent: '#38BDF8',
    transition: { kind: 'morph', duration: 0.75 },
  },
  {
    id: 'executive-crisp',
    label: 'Executive Crisp',
    tagline: 'Snappy 0.45s Expo Out + KPI Count-Up untuk BOD',
    mood: 'McKinsey / CFO',
    accent: '#1E3A8A',
    transition: { kind: 'parallax_push', duration: 0.55, direction: 'left' },
  },
  {
    id: 'kinetic-launch',
    label: 'Kinetic Launch',
    tagline: 'Word reveal, elastic pop & Dolly Zoom energik',
    mood: 'Startup Pitch',
    accent: '#A855F7',
    transition: { kind: 'dolly_zoom', duration: 0.65 },
  },
  {
    id: 'editorial-glide',
    label: 'Editorial Glide',
    tagline: 'Skew slide, Ken Burns foto & Blur Dissolve halus',
    mood: 'Brand / Magazine',
    accent: '#F59E0B',
    transition: { kind: 'blur_dissolve', duration: 0.8 },
  },
  {
    id: 'data-story',
    label: 'Data & Diagram Story',
    tagline: 'Stagger berurutan: struktur → angka KPI → sorotan',
    mood: 'Fishbone / Analytics',
    accent: '#10B981',
    transition: { kind: 'curtain', duration: 0.6 },
  },
  {
    id: 'playful-spring',
    label: 'Playful Spring',
    tagline: 'Swing drop, bounce, float ringan & Apple Bounce',
    mood: 'Social / Poster',
    accent: '#F43F5E',
    transition: { kind: 'iris_diamond', duration: 0.65 },
  },
]

const HEADING_FONT_RATIO = 0.055
const KPI_VALUE_RE = /^(?:(?:IDR|Rp|\$|USD|€|±|\+|-)\s*)?\d[\d.,]*\s*(?:%|JT|M|T|K|rb|B|x|hari|bulan|tahun)?$/i

function isBackgroundBackdrop(el: AnyElement, pageWidth: number, pageHeight: number): boolean {
  const areaRatio = (el.width * el.height) / Math.max(1, pageWidth * pageHeight)
  return areaRatio >= 0.72 && (el.type === 'rect' || el.type === 'image')
}

function isKpiNumericText(el: AnyElement): boolean {
  if (el.type !== 'text') return false
  const t = el.text.trim()
  if (!t || t.length > 26 || t.includes('\n')) return false
  return KPI_VALUE_RE.test(t) && /\d/.test(t)
}

function isRedCalloutSketch(el: AnyElement): boolean {
  const name = (el.name ?? '').toLowerCase()
  return name.includes('sketch') || name.includes('lingkaran') || name.includes('callout') || name.includes('highlight')
}

function pickDirection(el: { x: number; y: number; width: number; height: number }, pageWidth: number): AnimationDirection {
  const distLeft = el.x
  const distRight = Math.abs(pageWidth - (el.x + el.width))
  const distTop = el.y
  const min = Math.min(distLeft, distTop, distRight)
  if (min === distTop) return 'down'
  if (min === distLeft) return 'left'
  return 'right'
}

export interface MotionPresetOptions {
  speed?: AnimationSpeed
  trigger?: AnimationTrigger
  /** override stagger step in seconds */
  staggerSec?: number
  /** include subtle continuous loop on hero/accent elements */
  withLoops?: boolean
}

/**
 * Spatial & semantic choreography engine (shared by Track 1 MCP AI & Track 2 Human UI).
 * Analyzes every element's role (heading, KPI number, body, image, line/connector,
 * table/chart, highlight callout) and applies a cohesive, non-monotone motion preset.
 */
export function applyMotionPreset(
  page: PageData,
  preset: MotionPresetId,
  pageWidth = 1920,
  pageHeight = 1080,
  opts: MotionPresetOptions = {}
): PageData {
  const speed = opts.speed ?? 'medium'
  const base = speed === 'slow' ? 1.25 : speed === 'fast' ? 0.72 : 1
  const meta = MOTION_PRESETS.find((m) => m.id === preset) ?? MOTION_PRESETS[0]
  const trigger: AnimationTrigger | undefined = opts.trigger && opts.trigger !== 'with' ? opts.trigger : undefined

  // Sort elements spatially so stagger flows naturally across the slide
  const indexed = page.elements.map((el, idx) => ({ el, idx }))
  const roleRank = (el: AnyElement): number => {
    if (isBackgroundBackdrop(el, pageWidth, pageHeight)) return 0
    if (preset === 'data-story') {
      if (isRedCalloutSketch(el)) return 5 // red root-cause rings land LAST for dramatic reveal
      if (el.type === 'line' || el.type === 'stroke') return 1 // spine/ribs appear first
      if (el.type === 'rect' || el.type === 'ellipse' || el.type === 'path') return 2
      if (isKpiNumericText(el)) return 4
      return 3
    }
    if (isKpiNumericText(el)) return 4
    if (el.type === 'text' && (el.fontSize / pageHeight > HEADING_FONT_RATIO || el.bold)) return 1
    if (el.type === 'image' || el.type === 'frame') return 2
    if (el.type === 'chart' || el.type === 'table') return 3
    return 3
  }

  const ordered = [...indexed].sort((a, b) => {
    const rDiff = roleRank(a.el) - roleRank(b.el)
    if (rDiff !== 0) return rDiff
    const rowA = Math.floor(a.el.y / Math.max(80, pageHeight * 0.14))
    const rowB = Math.floor(b.el.y / Math.max(80, pageHeight * 0.14))
    if (rowA !== rowB) return rowA - rowB
    return a.el.x - b.el.x
  })

  // Adaptive stagger keeps total reveal tight even on 100-element Fishbone diagrams
  const count = Math.max(1, ordered.length)
  const defaultStagger = count > 40 ? 0.018 : count > 18 ? 0.045 : 0.095
  const stepSec = (opts.staggerSec ?? defaultStagger) * base
  const maxDelay = count > 40 ? 2.2 : 1.65

  const animById = new Map<string, ElementAnimation>()
  let cursor = 0

  ordered.forEach(({ el }, orderIdx) => {
    if (el.visible === false) return
    if (isBackgroundBackdrop(el, pageWidth, pageHeight)) {
      if (preset === 'editorial-glide' && el.type === 'image') {
        animById.set(el.id, { kind: 'fade', duration: 0.7 * base, delay: 0, easing: 'appleSmooth', order: orderIdx, loop: { kind: 'ken_burns', duration: 10, intensity: 0.7 } })
      }
      return
    }

    const delay = Math.min(maxDelay, Number(cursor.toFixed(3)))
    cursor += stepSec

    const isKpi = isKpiNumericText(el)
    const isHeading = !isKpi && el.type === 'text' && (el.fontSize / pageHeight > HEADING_FONT_RATIO || (el.bold && el.fontSize >= 24))
    const isMedia = el.type === 'image' || el.type === 'frame' || el.type === 'sticker'
    const isDataViz = el.type === 'chart' || el.type === 'table'
    const isLine = el.type === 'line' || el.type === 'stroke'
    const isCallout = isRedCalloutSketch(el)
    const dir = pickDirection(el, pageWidth)

    let anim: ElementAnimation
    switch (preset) {
      case 'keynote-minimal':
        if (isHeading) {
          anim = { kind: 'blur_in', duration: 0.65 * base, delay, easing: 'appleSmooth' }
        } else if (isKpi) {
          anim = { kind: 'count_up', duration: 0.85 * base, delay, easing: 'expoOut' }
        } else if (isMedia) {
          anim = { kind: 'scale_down', duration: 0.75 * base, delay, easing: 'appleSmooth' }
        } else if (isLine) {
          anim = { kind: 'wipe', duration: 0.5 * base, delay, easing: 'expoOut', direction: 'left' }
        } else {
          anim = { kind: 'rise', duration: 0.58 * base, delay, easing: 'appleSmooth', direction: 'up' }
        }
        break

      case 'executive-crisp':
        if (isHeading) {
          anim = { kind: 'rise', duration: 0.42 * base, delay, easing: 'expoOut', direction: 'up' }
        } else if (isKpi) {
          anim = { kind: 'count_up', duration: 0.75 * base, delay, easing: 'quintOut' }
        } else if (isDataViz) {
          anim = { kind: 'curtain', duration: 0.52 * base, delay, easing: 'expoOut' }
        } else if (isLine) {
          anim = { kind: 'wipe', duration: 0.38 * base, delay, easing: 'expoOut', direction: 'left' }
        } else if (isMedia) {
          anim = { kind: 'fade', duration: 0.45 * base, delay, easing: 'quintOut' }
        } else {
          anim = { kind: 'pan', duration: 0.42 * base, delay, easing: 'expoOut', direction: 'left' }
        }
        break

      case 'kinetic-launch':
        if (isHeading) {
          anim = { kind: 'word_reveal', duration: 0.65 * base, delay, easing: 'expoOut' }
        } else if (isKpi) {
          anim = { kind: 'count_up', duration: 0.85 * base, delay, easing: 'backOut' }
        } else if (isMedia) {
          anim = {
            kind: 'elastic_pop',
            duration: 0.72 * base,
            delay,
            easing: 'appleBouncy',
            ...(opts.withLoops ? { loop: { kind: 'float', duration: 3.6, intensity: 0.55 } } : {}),
          }
        } else if (isLine) {
          anim = { kind: 'diagonal_wipe', duration: 0.48 * base, delay, easing: 'expoOut', direction: 'left' }
        } else {
          anim = { kind: 'skew_slide', duration: 0.55 * base, delay, easing: 'backOut', direction: dir }
        }
        break

      case 'editorial-glide':
        if (isHeading) {
          anim = { kind: 'skew_slide', duration: 0.72 * base, delay, easing: 'appleSmooth', direction: 'left' }
        } else if (isMedia) {
          anim = {
            kind: 'blur_in',
            duration: 0.85 * base,
            delay,
            easing: 'appleSmooth',
            ...(opts.withLoops !== false ? { loop: { kind: 'ken_burns', duration: 9, intensity: 0.65 } } : {}),
          }
        } else if (isLine) {
          anim = { kind: 'split', duration: 0.6 * base, delay, easing: 'easeInOut' }
        } else {
          anim = { kind: 'fade', duration: 0.68 * base, delay, easing: 'appleSmooth' }
        }
        break

      case 'data-story':
        if (isCallout) {
          anim = {
            kind: 'elastic_pop',
            duration: 0.55 * base,
            delay,
            easing: 'backOut',
            ...(opts.withLoops ? { loop: { kind: 'pulse_glow', duration: 2.6, intensity: 0.7 } } : {}),
          }
        } else if (isLine) {
          anim = { kind: 'wipe', duration: 0.42 * base, delay, easing: 'expoOut', direction: 'left' }
        } else if (isKpi) {
          anim = { kind: 'count_up', duration: 0.8 * base, delay, easing: 'expoOut' }
        } else if (isDataViz) {
          anim = { kind: 'curtain', duration: 0.58 * base, delay, easing: 'appleSmooth' }
        } else if (isHeading) {
          anim = { kind: 'rise', duration: 0.48 * base, delay, easing: 'expoOut', direction: 'up' }
        } else {
          anim = { kind: 'fade', duration: 0.36 * base, delay, easing: 'quintOut' }
        }
        break

      case 'playful-spring':
      default:
        if (isHeading) {
          anim = { kind: 'swing_drop', duration: 0.72 * base, delay, easing: 'appleBouncy' }
        } else if (isKpi) {
          anim = { kind: 'count_up', duration: 0.85 * base, delay, easing: 'backOut' }
        } else if (isMedia) {
          anim = {
            kind: 'bounce',
            duration: 0.82 * base,
            delay,
            easing: 'appleBouncy',
            ...(opts.withLoops !== false ? { loop: { kind: 'float', duration: 3.2, intensity: 0.7 } } : {}),
          }
        } else {
          anim = { kind: 'elastic_pop', duration: 0.65 * base, delay, easing: 'appleBouncy' }
        }
        break
    }

    animById.set(el.id, {
      ...anim,
      order: orderIdx,
      ...(trigger && orderIdx > 0 ? { trigger } : {}),
    })
  })

  return {
    ...page,
    elements: page.elements.map((el) => ({ ...el, animation: animById.get(el.id) })),
    transition: { ...meta.transition, duration: Number((meta.transition.duration * base).toFixed(2)) },
  }
}

/**
 * Magic Animate (backward-compatible entry point): delegates to `keynote-minimal`
 * so even existing 1-click Magic Animate feels fluid and modern instead of monotone.
 */
export function magicAnimatePage(
  page: PageData,
  pageHeight: number,
  speed: AnimationSpeed = 'medium',
  pageWidth = 1080,
  preset: MotionPresetId = 'keynote-minimal'
): PageData {
  return applyMotionPreset(page, preset, pageWidth, pageHeight, { speed })
}

/** Remove animations from every element on a page. */
export function clearPageAnimations(page: PageData): PageData {
  return {
    ...page,
    elements: page.elements.map((el) => ({ ...el, animation: undefined })),
    transition: undefined,
  }
}

// ── Catalog metadata for Human UI & MCP validation ───────────

export type AnimationCategory = 'entrance' | 'kinetic' | 'emphasis'

/** Human labels & categories for the animation panel and MCP validator. */
export const ANIMATION_KINDS: { kind: AnimationKind; label: string; hint: string; category: AnimationCategory }[] = [
  { kind: 'none', label: 'None', hint: 'Remove animation', category: 'entrance' },
  // Entrance (Pro + Classic)
  { kind: 'blur_in', label: 'Blur Focus', hint: 'Apple-style focus-in with smooth settle', category: 'entrance' },
  { kind: 'scale_down', label: 'Keynote Settle', hint: 'Scales smoothly from 114% to 100%', category: 'entrance' },
  { kind: 'rise', label: 'Rise', hint: 'Floats up smoothly into place', category: 'entrance' },
  { kind: 'fade', label: 'Fade', hint: 'Softly fades in', category: 'entrance' },
  { kind: 'skew_slide', label: 'Skew Glide', hint: 'Kinetic editorial slide with slant snap', category: 'entrance' },
  { kind: 'elastic_pop', label: 'Elastic Pop', hint: 'Energetic spring overshoot pop', category: 'entrance' },
  { kind: 'swing_drop', label: 'Swing Drop', hint: 'Pendulum drop from above', category: 'entrance' },
  { kind: 'curtain', label: 'Curtain', hint: 'Opens vertically from the center', category: 'entrance' },
  { kind: 'diagonal_wipe', label: 'Diag Wipe', hint: 'Dynamic diagonal clip reveal', category: 'entrance' },
  { kind: 'pan', label: 'Pan', hint: 'Drifts in from one side', category: 'entrance' },
  { kind: 'fly', label: 'Fly in', hint: 'Flies in from outside the page', category: 'entrance' },
  { kind: 'pop', label: 'Pop', hint: 'Springy scale-in', category: 'entrance' },
  { kind: 'bounce', label: 'Bounce', hint: 'Drops in and bounces', category: 'entrance' },
  { kind: 'wipe', label: 'Wipe', hint: 'Reveals from an edge', category: 'entrance' },
  { kind: 'split', label: 'Split', hint: 'Opens horizontally from center', category: 'entrance' },
  { kind: 'zoom', label: 'Zoom', hint: 'Scales up cleanly into view', category: 'entrance' },
  { kind: 'rotate', label: 'Rotate', hint: 'Spins smoothly into place', category: 'entrance' },
  { kind: 'flip', label: 'Flip Y', hint: 'Turns around vertical axis', category: 'entrance' },
  { kind: 'flip_x', label: 'Flip X', hint: 'Turns around horizontal axis', category: 'entrance' },
  // Kinetic Text & Data
  { kind: 'count_up', label: 'KPI Count Up', hint: 'Animates numbers (Rp2,54 M / 94,5%) from 0', category: 'kinetic' },
  { kind: 'word_reveal', label: 'Word Reveal', hint: 'Reveals headline word by word', category: 'kinetic' },
  { kind: 'typewriter', label: 'Typewriter', hint: 'Types text character by character', category: 'kinetic' },
  // Emphasis / Continuous Loop
  { kind: 'float', label: 'Float', hint: 'Weightless continuous levitation', category: 'emphasis' },
  { kind: 'breathe', label: 'Breathe', hint: 'Gently pulses (loops)', category: 'emphasis' },
  { kind: 'pulse_glow', label: 'Pulse Glow', hint: 'Subtle spotlight breathing pulse', category: 'emphasis' },
  { kind: 'heartbeat', label: 'Heartbeat', hint: 'Double-beat attention pulse', category: 'emphasis' },
  { kind: 'ken_burns', label: 'Ken Burns', hint: 'Slow cinematic zoom + pan (photos)', category: 'emphasis' },
  { kind: 'wiggle', label: 'Wiggle', hint: 'Playful tilt wiggle', category: 'emphasis' },
  { kind: 'spin', label: 'Spin', hint: 'One full turn', category: 'emphasis' },
  { kind: 'shake', label: 'Shake', hint: 'Short shake for attention', category: 'emphasis' },
  { kind: 'flash', label: 'Flash', hint: 'Blinks twice', category: 'emphasis' },
]

export const TRANSITION_KINDS: { kind: TransitionKind; label: string; hint: string }[] = [
  { kind: 'none', label: 'None', hint: 'Instant cut' },
  { kind: 'morph', label: 'Morph', hint: 'Same objects glide to new place' },
  { kind: 'blur_dissolve', label: 'Blur Dissolve', hint: 'Cinematic optical cross-blur' },
  { kind: 'dolly_zoom', label: 'Dolly Zoom', hint: 'Camera push-through depth zoom' },
  { kind: 'parallax_push', label: 'Parallax Push', hint: 'Layered depth slide' },
  { kind: 'curtain', label: 'Curtain', hint: 'Vertical stage reveal' },
  { kind: 'iris_diamond', label: 'Diamond Iris', hint: 'Geometric diamond reveal' },
  { kind: 'cube_3d', label: 'Cube 3D', hint: 'Perspective 3D turn' },
  { kind: 'fade', label: 'Fade', hint: 'Crossfade between pages' },
  { kind: 'slide', label: 'Push', hint: 'New page pushes old one' },
  { kind: 'cover', label: 'Cover', hint: 'New page slides over' },
  { kind: 'uncover', label: 'Uncover', hint: 'Old page slides away' },
  { kind: 'wipe', label: 'Wipe', hint: 'Reveals from an edge' },
  { kind: 'split', label: 'Split', hint: 'Opens from the centre' },
  { kind: 'circle', label: 'Circle', hint: 'Opens in a circle' },
  { kind: 'zoom', label: 'Zoom', hint: 'Scales up into view' },
  { kind: 'flip', label: 'Flip', hint: 'Turns like a card' },
]

/** transitions whose direction can be chosen */
export const DIRECTIONAL_TRANSITIONS: TransitionKind[] = ['slide', 'parallax_push', 'cover', 'uncover', 'wipe', 'cube_3d']

/** normalize/clamp an incoming animation config (used by store + MCP AI actions) */
export function sanitizeAnimation(input: unknown): ElementAnimation | undefined {
  if (!input || typeof input !== 'object') return undefined
  const a = input as Partial<ElementAnimation>
  const kind = a.kind
  if (!kind || !ANIMATION_KINDS.some((k) => k.kind === kind)) return undefined
  if (kind === 'none') return undefined
  const easing = (ALL_EASINGS as readonly string[]).includes(a.easing as string)
    ? (a.easing as AnimationEasing)
    : 'appleSmooth'
  const direction = (['left', 'right', 'up', 'down'] as const).includes(a.direction as never)
    ? (a.direction as ElementAnimation['direction'])
    : undefined
  const sfxId = isSfxId(a.sfxId) ? a.sfxId : undefined

  let loop: ElementAnimation['loop']
  if (a.loop && typeof a.loop === 'object' && isEmphasis(a.loop.kind)) {
    loop = {
      kind: a.loop.kind,
      duration: Math.min(14, Math.max(0.4, Number(a.loop.duration) || 2.6)),
      intensity: Math.min(2, Math.max(0.25, Number(a.loop.intensity) || 1)),
    }
  }

  return {
    kind,
    duration: Math.min(8, Math.max(0.1, Number(a.duration) || 0.75)),
    delay: Math.min(10, Math.max(0, Number(a.delay) || 0)),
    easing,
    direction,
    ...(a.trigger === 'click' || a.trigger === 'after' ? { trigger: a.trigger } : {}),
    ...(a.exit === true ? { exit: true } : {}),
    ...(Number.isFinite(a.order) ? { order: a.order } : {}),
    ...(sfxId ? { sfxId } : {}),
    ...(loop ? { loop } : {}),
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
