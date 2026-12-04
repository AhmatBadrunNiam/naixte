// ─────────────────────────────────────────────────────────────
// pptx transitions, sounds and entrance timing (v0.22 — the
// "PPTX limits" wave: text re-wrap safety, font embedding, and
// animations/transitions/SFX carrying into the file format).
//
// Three builders, all pure string functions (the house style):
//   transitionXml()  a page's <p:transition> — the kind/direction/
//                    speed map, plus the page's SFX wired as the
//                    transition sound (<p:sndAc><p:stSnd><p:snd>)
//   timingXml()      the <p:timing> tree — entrance, exit and emphasis
//                    effects with their click / with / after triggers;
//                    effects before the first click start by themselves
//
// Honest mapping (docs/PPTX-EXPORT.md):
//   page:    fade, push, cover, uncover, wipe, split, circle, zoom are
//            native; morph is PowerPoint's own Morph with a fade for
//            older versions; flip → fade
//   element: fade, wipe, split, fly in/pan, rise, zoom/pop are native;
//            bounce, rotate and flip → Fade; breathe → Grow/Shrink,
//            spin → Spin; shake and flash are dropped
// ─────────────────────────────────────────────────────────────

import type { AnimationDirection, ElementAnimation, PageTransition } from '@/lib/types'

/** one animated element the mapper saw (native or raster — both are
 *  real OOXML shapes and can carry an entrance). */
export interface AnimatedShape {
  spid: number
  animation: ElementAnimation
}

/** duration (seconds) → the coarse speed attribute PowerPoint's
 *  non-extended transition element accepts. */
function speedOf(seconds: number): 'slow' | 'med' | 'fast' {
  if (seconds < 0.6) return 'fast'
  if (seconds < 1.4) return 'med'
  return 'slow'
}

const PUSH_DIR: Record<AnimationDirection, 'u' | 'd' | 'l' | 'r'> = {
  up: 'u',
  down: 'd',
  left: 'l',
  right: 'r',
}

/** The page transition element, or '' when the page has none.
 *  `sndRid` (optional) wires the page's SFX as the transition sound. */
export function transitionXml(t: PageTransition | undefined, sndRid?: string): string {
  if (!t || t.kind === 'none') return ''
  const spd = speedOf(t.duration)
  const dir = PUSH_DIR[t.direction ?? 'left']
  const effect =
    t.kind === 'slide' || t.kind === 'parallax_push' || t.kind === 'cube_3d' ? `<p:push dir="${dir}"/>`
    : t.kind === 'cover' ? `<p:cover dir="${dir}"/>`
    : t.kind === 'uncover' ? `<p:pull dir="${dir}"/>`
    : t.kind === 'wipe' ? `<p:wipe dir="${dir}"/>`
    : t.kind === 'split' ? `<p:split orient="vert" dir="out"/>`
    : t.kind === 'curtain' ? `<p:split orient="horz" dir="out"/>`
    : t.kind === 'circle' ? `<p:circle/>`
    : t.kind === 'iris_diamond' ? `<p:diamond/>`
    : t.kind === 'zoom' || t.kind === 'dolly_zoom' ? `<p:zoom dir="in"/>`
    : `<p:fade/>`
  const sound = sndRid
    ? `<p:sndAc><p:stSnd><p:snd r:embed="${sndRid}"/></p:stSnd></p:sndAc>`
    : ''
  const plain = `<p:transition spd="${spd}">${effect}${sound}</p:transition>`
  if (t.kind !== 'morph') return plain
  return (
    `<mc:AlternateContent xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">` +
    `<mc:Choice xmlns:p159="http://schemas.microsoft.com/office/powerpoint/2015/09/main" Requires="p159">` +
    `<p:transition spd="${spd}"><p159:morph option="byObject"/>${sound}</p:transition>` +
    `</mc:Choice><mc:Fallback>${plain}</mc:Fallback></mc:AlternateContent>`
  )
}

// ── element timing ───────────────────────────────────────────

interface Effect {
  presetId: number
  subtype: number
  presetClass: 'entr' | 'exit' | 'emph'
  /** behaviour nodes; ids come from `nid`, `tgt` is the shape target */
  body: (nid: () => number, tgt: string, dur: number) => string
}

/** PowerPoint's edge codes: 1 top, 2 right, 4 bottom, 8 left */
const FROM_EDGE: Record<AnimationDirection, { subtype: number; wipe: string; x: string; y: string }> = {
  left: { subtype: 8, wipe: 'left', x: '0-#ppt_w/2', y: '#ppt_y' },
  right: { subtype: 2, wipe: 'right', x: '1+#ppt_w/2', y: '#ppt_y' },
  up: { subtype: 4, wipe: 'down', x: '#ppt_x', y: '1+#ppt_h/2' },
  down: { subtype: 1, wipe: 'up', x: '#ppt_x', y: '0-#ppt_h/2' },
}

const animEffect = (filter: string, exit: boolean) => (nid: () => number, tgt: string, dur: number) =>
  `<p:animEffect transition="${exit ? 'out' : 'in'}" filter="${filter}"><p:cBhvr><p:cTn id="${nid()}" dur="${dur}"/>${tgt}</p:cBhvr></p:animEffect>`

const animNumber = (attr: string, start: string, end: string) => (nid: () => number, tgt: string, dur: number) =>
  `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${nid()}" dur="${dur}" fill="hold"/>${tgt}` +
  `<p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr>` +
  `<p:tavLst><p:tav tm="0"><p:val><p:strVal val="${start}"/></p:val></p:tav><p:tav tm="100000"><p:val><p:strVal val="${end}"/></p:val></p:tav></p:tavLst></p:anim>`

/** our kinds → a PowerPoint preset. null = not carried. */
function effectOf(a: ElementAnimation): Effect | null {
  const exit = a.exit === true
  const presetClass = exit ? 'exit' : 'entr'
  const num = (attr: string, away: string) => (exit ? animNumber(attr, `#${attr}`, away) : animNumber(attr, away, `#${attr}`))
  const all = (...parts: Effect['body'][]): Effect['body'] => (nid, tgt, dur) => parts.map((p) => p(nid, tgt, dur)).join('')
  switch (a.kind) {
    case 'wipe':
    case 'diagonal_wipe':
    case 'typewriter': {
      const edge = FROM_EDGE[a.direction ?? 'left']
      return { presetId: 22, subtype: edge.subtype, presetClass, body: animEffect(`wipe(${edge.wipe})`, exit) }
    }
    case 'split':
      return { presetId: 16, subtype: 37, presetClass, body: animEffect('barn(outVertical)', exit) }
    case 'curtain':
      return { presetId: 16, subtype: 26, presetClass, body: animEffect('barn(outHorizontal)', exit) }
    case 'pan':
    case 'fly':
    case 'skew_slide': {
      const edge = FROM_EDGE[a.direction ?? (a.kind === 'fly' ? 'up' : 'left')]
      return { presetId: 2, subtype: edge.subtype, presetClass, body: all(num('ppt_x', edge.x), num('ppt_y', edge.y)) }
    }
    case 'rise':
    case 'swing_drop':
    case 'word_reveal': {
      const down = a.direction === 'down' || a.kind === 'swing_drop'
      return { presetId: down ? 47 : 42, subtype: 0, presetClass, body: all(animEffect('fade', exit), num('ppt_y', down ? '#ppt_y-.1' : '#ppt_y+.1')) }
    }
    case 'zoom':
    case 'pop':
    case 'elastic_pop':
    case 'scale_down':
    case 'count_up':
      return { presetId: 53, subtype: 16, presetClass, body: all(num('ppt_w', '0'), num('ppt_h', '0'), animEffect('fade', exit)) }
    case 'fade':
    case 'blur_in':
    case 'bounce':
    case 'rotate':
    case 'flip':
    case 'flip_x':
      return { presetId: 10, subtype: 0, presetClass, body: animEffect('fade', exit) }
    case 'spin':
      return {
        presetId: 8, subtype: 0, presetClass: 'emph',
        body: (nid, tgt, dur) =>
          `<p:animRot by="${a.direction === 'left' ? -21600000 : 21600000}"><p:cBhvr><p:cTn id="${nid()}" dur="${dur}" fill="hold"/>${tgt}<p:attrNameLst><p:attrName>r</p:attrName></p:attrNameLst></p:cBhvr></p:animRot>`,
      }
    case 'breathe':
    case 'float':
    case 'pulse_glow':
    case 'heartbeat':
    case 'ken_burns':
      return {
        presetId: 6, subtype: 0, presetClass: 'emph',
        body: (nid, tgt, dur) =>
          `<p:animScale><p:cBhvr><p:cTn id="${nid()}" dur="${Math.round(dur / 2)}" autoRev="1" repeatCount="indefinite" fill="hold"/>${tgt}</p:cBhvr><p:by x="104000" y="104000"/></p:animScale>`,
      }
    default:
      return null // shake/flash/wiggle: no faithful preset
  }
}

/** The <p:timing> tree for a slide's effects, or ''. `animated` is in
 *  stacking order; the play order and the triggers come from the effects
 *  (the same rules as animationSchedule in lib/animations.ts). */
export function timingXml(animated: AnimatedShape[]): string {
  const carried = animated
    .map((entry, i) => ({ ...entry, effect: effectOf(entry.animation), order: entry.animation.order ?? i }))
    .filter((e): e is typeof e & { effect: Effect } => e.effect !== null)
    .sort((a, b) => a.order - b.order)
  if (!carried.length) return ''
  let id = 2 // 1 = root, 2 = main sequence
  const nid = () => ++id

  // click steps → "after previous" groups → effects that run together
  const steps: { auto: boolean; groups: { delay: number; length: number; items: typeof carried }[] }[] = []
  for (const entry of carried) {
    const trigger = entry.animation.trigger ?? 'with'
    const length = Math.round((Math.max(0, entry.animation.delay) + Math.max(0.2, entry.animation.duration)) * 1000)
    if (!steps.length || trigger === 'click') steps.push({ auto: trigger !== 'click', groups: [{ delay: 0, length: 0, items: [] }] })
    const groups = steps[steps.length - 1].groups
    let group = groups[groups.length - 1]
    if (trigger === 'after' && group.items.length) {
      group = { delay: group.delay + group.length, length: 0, items: [] }
      groups.push(group)
    }
    group.items.push(entry)
    group.length = Math.max(group.length, length)
  }

  const effectXml = (entry: (typeof carried)[number], first: boolean): string => {
    const { effect, animation: a } = entry
    const dur = Math.max(200, Math.round(a.duration * 1000))
    const nodeType = !first || (a.trigger ?? 'with') === 'with' ? 'withEffect' : a.trigger === 'click' ? 'clickEffect' : 'afterEffect'
    const tgt = `<p:tgtEl><p:spTgt spid="${entry.spid}"/></p:tgtEl>`
    const visibility = (value: string, at: number) =>
      `<p:set><p:cBhvr><p:cTn id="${nid()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="${at}"/></p:stCondLst></p:cTn>${tgt}` +
      `<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${value}"/></p:to></p:set>`
    return (
      `<p:par><p:cTn id="${nid()}" presetID="${effect.presetId}" presetClass="${effect.presetClass}" presetSubtype="${effect.subtype}" fill="hold" grpId="0" nodeType="${nodeType}">` +
      `<p:stCondLst><p:cond delay="${Math.max(0, Math.round(a.delay * 1000))}"/></p:stCondLst><p:childTnLst>` +
      (effect.presetClass === 'entr' ? visibility('visible', 0) : '') +
      effect.body(nid, tgt, dur) +
      (effect.presetClass === 'exit' ? visibility('hidden', dur - 1) : '') +
      `</p:childTnLst></p:cTn></p:par>`
    )
  }

  const stepsXml = steps
    .map(
      (s) =>
        `<p:par><p:cTn id="${nid()}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/>` +
        // effects before the first click start with the slide
        (s.auto ? `<p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>` : '') +
        `</p:stCondLst><p:childTnLst>` +
        s.groups
          .map(
            (g) =>
              `<p:par><p:cTn id="${nid()}" fill="hold"><p:stCondLst><p:cond delay="${g.delay}"/></p:stCondLst><p:childTnLst>` +
              g.items.map((e, i) => effectXml(e, i === 0)).join('') +
              `</p:childTnLst></p:cTn></p:par>`
          )
          .join('') +
        `</p:childTnLst></p:cTn></p:par>`
    )
    .join('')

  return (
    `<p:timing><p:tnLst><p:par>` +
    `<p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>` +
    `<p:seq concurrent="1" nextAc="seek">` +
    `<p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${stepsXml}</p:childTnLst></p:cTn>` +
    `<p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst>` +
    `<p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst>` +
    `</p:seq>` +
    `</p:childTnLst></p:cTn></p:par></p:tnLst>` +
    `<p:bldLst>${carried.map((a) => `<p:bldP spid="${a.spid}" grpId="0"/>`).join('')}</p:bldLst>` +
    `</p:timing>`
  )
}
