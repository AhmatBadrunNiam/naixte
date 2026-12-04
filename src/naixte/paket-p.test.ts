import { describe, expect, it } from 'vitest'
import {
  EASING_OPTIONS,
  MOTION_PRESETS,
  animateElementAt,
  applyEasing,
  applyMotionPreset,
  formatKineticText,
  sanitizeAnimation,
  sanitizePageTransition,
  transitionFrame,
} from '@/lib/animations'
import { timingXml, transitionXml } from '@/lib/pptx/transitions'
import { createLineElement, createShapeElement, createTextElement, type AnyElement, type PageData } from '@/lib/types'

describe('Paket P — Physics Motion Engine & Choreography', () => {
  it('all 11 physics easings start at 0 and land cleanly at 1', () => {
    for (const { id } of EASING_OPTIONS) {
      expect(applyEasing(0, id)).toBe(0)
      expect(applyEasing(1, id)).toBe(1)
      expect(Number.isFinite(applyEasing(0.5, id))).toBe(true)
    }
    // backOut and appleBouncy should overshoot > 1 during settle
    expect(applyEasing(0.65, 'backOut')).toBeGreaterThan(1)
    // expoOut accelerates fast early
    expect(applyEasing(0.25, 'expoOut')).toBeGreaterThan(0.75)
  })

  it('formatKineticText preserves Rupiah/percentage formatting for count_up and reveals typewriter/words', () => {
    const idr = formatKineticText('IDR Rp2.542.129.452', 'count_up', 0.5)
    expect(idr).toMatch(/^IDR Rp1\.271\.064\.\d{3}$/)
    expect(formatKineticText('IDR Rp2.542.129.452', 'count_up', 1)).toBe('IDR Rp2.542.129.452')

    const miliar = formatKineticText('Rp2,54 M', 'count_up', 0.5)
    expect(miliar).toBe('Rp1,27 M')

    const pct = formatKineticText('+94,5%', 'count_up', 0.5)
    expect(pct).toBe('+47,3%')

    expect(formatKineticText('NAIXTE Studio Pro', 'word_reveal', 0.5)).toBe('NAIXTE Studio')
    expect(formatKineticText('NAIXTE', 'typewriter', 0.5)).toBe('NAI')
  })

  it('supports multi-phase entrance + continuous loop after entrance completes', () => {
    const el: AnyElement = {
      ...createShapeElement('rect', { x: 100, y: 100, width: 220, height: 120 }),
      animation: {
        kind: 'blur_in',
        duration: 0.6,
        delay: 0,
        easing: 'appleSmooth',
        loop: { kind: 'float', duration: 2.0, intensity: 1 },
      },
    }
    expect(animateElementAt(el, 0).opacity).toBe(0)
    const mid = animateElementAt(el, 0.25)
    expect(mid.blur).toBeGreaterThan(0)
    expect(mid.opacity).toBeGreaterThan(0)

    // After entrance (t = 0.6) + 0.5s into 2.0s float cycle -> sin(pi/2) = 1 -> dy < 0
    const looping = animateElementAt(el, 1.1)
    expect(looping.opacity).toBe(1)
    expect(looping.dy).toBeLessThan(-5)
  })

  it('all 6 Motion Choreography Presets assign role-aware animations & KPI count_up cleanly', () => {
    const heading = createTextElement({ name: 'title', x: 80, y: 60, width: 900, text: 'Laporan Kinerja BOD', fontSize: 64, bold: true })
    const kpi = createTextElement({ name: 'kpi-val', x: 80, y: 240, width: 320, text: 'Rp2,54 M', fontSize: 54, bold: true })
    const spine = createLineElement({ name: 'fishbone-spine', x: 100, y: 500, width: 1200, height: 4 })
    const callout = createShapeElement('ellipse', { name: 'sketch-circle-1', x: 400, y: 300, width: 180, height: 80 })
    const page: PageData = {
      id: 'p1',
      background: { type: 'solid', color: '#FFFFFF' },
      elements: [heading, kpi, spine, callout],
    }

    for (const meta of MOTION_PRESETS) {
      const result = applyMotionPreset(page, meta.id, 1920, 1080, { speed: 'medium', withLoops: true })
      expect(result.transition?.kind).toBe(meta.transition.kind)
      const animated = result.elements.filter((e) => e.animation && e.animation.kind !== 'none')
      expect(animated.length).toBe(4)

      if (meta.id === 'executive-crisp' || meta.id === 'data-story') {
        const kpiEl = result.elements.find((e) => e.name === 'kpi-val')
        expect(kpiEl?.animation?.kind).toBe('count_up')
      }
      if (meta.id === 'data-story') {
        // In data-story, spine appears before red sketch callout
        const spineOrder = result.elements.find((e) => e.name === 'fishbone-spine')?.animation?.order ?? 99
        const calloutOrder = result.elements.find((e) => e.name === 'sketch-circle-1')?.animation?.order ?? 0
        expect(spineOrder).toBeLessThan(calloutOrder)
      }
    }
  })

  it('sanitizes new Paket P animations/transitions and exports valid PPTX XML', () => {
    const anim = sanitizeAnimation({
      kind: 'skew_slide',
      duration: 0.55,
      delay: 0.1,
      easing: 'expoOut',
      direction: 'left',
      loop: { kind: 'float', duration: 3, intensity: 0.8 },
    })
    expect(anim?.kind).toBe('skew_slide')
    expect(anim?.easing).toBe('expoOut')
    expect(anim?.loop?.kind).toBe('float')

    const tr = sanitizePageTransition({ kind: 'blur_dissolve', duration: 0.7 })
    expect(tr?.kind).toBe('blur_dissolve')

    const midFrame = transitionFrame('blur_dissolve', 'left', 0.5)
    expect(midFrame.incoming.blur).toBeGreaterThan(0)
    expect(transitionFrame('cube_3d', 'left', 1).incoming.rotateY).toBe(0)

    expect(transitionXml({ kind: 'iris_diamond', duration: 0.6 })).toContain('<p:diamond/>')
    expect(transitionXml({ kind: 'curtain', duration: 0.6 })).toContain('horz')
    expect(timingXml([{ spid: 10, animation: anim! }])).toContain('<p:timing>')
  })
})
