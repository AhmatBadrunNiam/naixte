import { describe, expect, it } from 'vitest'
import { ANIMATION_KINDS, TRANSITION_KINDS, animateElementAt, animationSchedule, defaultDirection, flattenAnimations, isEmphasis, morphPairs, morphState, transitionFrame, withoutExited } from './animations'
import { createShapeElement, createTextElement, type AnyElement, type ElementAnimation, type PageData } from './types'

const anim = (a: Partial<ElementAnimation>): ElementAnimation => ({ kind: 'fade', duration: 1, delay: 0, easing: 'linear', ...a })
const box = (a?: Partial<ElementAnimation>): AnyElement => ({ ...createShapeElement('rect', { x: 100, y: 100, width: 200, height: 100 }), animation: a && anim(a) })
const page = (elements: AnyElement[]): PageData => ({ id: 'p', background: { type: 'solid', color: '#fff' }, elements }) as PageData

describe('animateElementAt', () => {
  it('hides before an entrance and rests after it; an exit does the opposite', () => {
    for (const { kind } of ANIMATION_KINDS) {
      if (kind === 'none' || isEmphasis(kind)) continue
      const at = (t: number, exit?: boolean) => animateElementAt(box({ kind, exit }), t)
      expect([kind, at(0).opacity, at(1).opacity]).toEqual([kind, 0, 1])
      expect([kind, at(0, true).opacity, at(1, true).opacity]).toEqual([kind, 1, 0])
      expect(at(1)).toMatchObject({ dx: 0, dy: 0, scaleX: 1, rotation: 0, clip: null })
    }
  })
  it('emphasis never hides the element, and breathe keeps looping', () => {
    for (const kind of ['breathe', 'spin', 'shake', 'flash'] as const) expect(animateElementAt(box({ kind }), 0).opacity).toBe(1)
    expect(animateElementAt(box({ kind: 'breathe' }), 60.25).scaleX).toBeCloseTo(1.04)
  })
  it('"up" enters from below and "down" from above', () => {
    expect(animateElementAt(box({ kind: 'rise', direction: 'up' }), 0.5).dy).toBeGreaterThan(0)
    expect(animateElementAt(box({ kind: 'fly', direction: 'down' }), 0.5).dy).toBeLessThan(0)
  })
})

describe('play order', () => {
  it('resolves click, with and after in the chosen order', () => {
    const els = [box({ trigger: 'after', order: 2, delay: 0.5 }), box({ order: 0 }), box({ trigger: 'click', order: 1, duration: 2 }), box()]
    const { items, steps } = animationSchedule(page(els))
    expect(steps).toBe(1)
    expect(items.map((i) => [els.indexOf(i.el), i.step, i.start, i.end])).toEqual([[1, 0, 0, 1], [2, 1, 0, 2], [0, 1, 2.5, 3.5]])
  })
  it('flattens to plain delays for video, and leaves untriggered pages alone', () => {
    const plain = page([box({ delay: 0.3 })])
    expect(flattenAnimations(plain)).toBe(plain)
    const flat = flattenAnimations(page([box({}), box({ trigger: 'click' }), box({ trigger: 'after' })]))
    expect(flat.elements.map((e) => e.animation?.delay)).toEqual([0, 1.6, 2.6])
  })
})

describe('transitions', () => {
  it('every kind ends with the new page alone and at rest', () => {
    for (const { kind } of TRANSITION_KINDS) {
      const { incoming } = transitionFrame(kind, 'left', 1)
      expect([kind, incoming.x, incoming.y, incoming.scaleX, incoming.opacity]).toEqual([kind, 0, 0, 1, 1])
      expect((incoming.clip ?? [0]).every((v) => v === 0) && (incoming.circle ?? 1) === 1).toBe(true)
    }
  })
  it('push to the left brings the new page from the right', () => {
    const start = transitionFrame('slide', 'left', 0)
    expect([start.incoming.x, start.outgoing.x]).toEqual([1, 0])
    expect(transitionFrame('slide', 'left', 1).outgoing.x).toBe(-1)
  })
  it('morph matches copies by content and starts at the old place', () => {
    const a = createTextElement({ x: 0, y: 0, width: 200, text: 'Judul', fontSize: 40 })
    const b = { ...a, id: 'copy', x: 300, fontSize: 80 }
    const pairs = morphPairs(page([box(), a]), page([b]))
    expect(pairs.get('copy')).toBe(a)
    expect(morphState(b, a, 0)).toMatchObject({ dx: -300, scaleX: 0.5, opacity: 1 })
    expect(morphState(b, a, 1).dx).toBeCloseTo(0)
  })
  it('an element that exited does not travel back or show on the page being left', () => {
    const a = createTextElement({ x: 0, y: 0, width: 200, text: 'Judul', fontSize: 40 })
    const gone = { ...a, animation: anim({ exit: true }) }
    expect(morphPairs(page([gone]), page([{ ...a, id: 'copy' }])).size).toBe(0)
    expect(withoutExited(page([gone, box()])).elements).toHaveLength(1)
  })
})

describe('turning effects', () => {
  it('spin and rotate share one meaning: left turns counter-clockwise, default clockwise', () => {
    // Konva: a growing angle turns clockwise
    const spinMid = (direction?: 'left' | 'right') => animateElementAt(box({ kind: 'spin', direction }), 0.5).rotation
    expect(spinMid()).toBeGreaterThan(0)
    expect(spinMid('left')).toBeLessThan(0)
    // rotate approaches 0: a clockwise turn starts at a negative angle
    expect(animateElementAt(box({ kind: 'rotate' }), 0.1).rotation).toBeLessThan(0)
    expect(animateElementAt(box({ kind: 'rotate', direction: 'left' }), 0.1).rotation).toBeGreaterThan(0)
    expect([defaultDirection('rise'), defaultDirection('pan'), defaultDirection('spin')]).toEqual(['up', 'left', 'right'])
  })
})
