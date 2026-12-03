import { describe, expect, it } from 'vitest'
import { createImageElement, createPage, createTextElement } from '@/lib/types'
import { inspectDeckLayout } from './slide-inspector'

describe('Paket E1 — Poster-Aware Layout Inspector', () => {
  it('does not false-positive on full-bleed poster backdrop + overlay logo + 9px billing block', () => {
    const poster = {
      ...createPage(),
      elements: [
        createImageElement('/photos/demo.jpg', 1080, 1350, { name: 'hero-backdrop', x: 0, y: 0, width: 1080, height: 1350 }),
        createImageElement('/photos/logo.png', 160, 48, { name: 'studio-logo', x: 56, y: 44, width: 160, height: 48 }),
        createTextElement({ name: 'title', x: 60, y: 150, width: 520, height: 120, text: 'SORE', fontSize: 108 }),
        createTextElement({
          name: 'billing-block',
          x: 760,
          y: 900,
          width: 260,
          height: 300,
          text: 'CERITA FILMS PRESENTS\nA FILM BY YANDY LAURENS',
          fontSize: 9,
          autoFit: false,
        }),
      ],
    }

    const report = inspectDeckLayout([poster], 1080, 1350)
    expect(report.overallScore).toBe(100)
    expect(report.errorCount).toBe(0)
    expect(report.warningCount).toBe(0)
  })

  it('still flags 10px text on landscape presentation slides', () => {
    const slide = {
      ...createPage(),
      elements: [
        createTextElement({ name: 'too-small', x: 80, y: 120, width: 400, height: 40, text: 'Keterangan kecil', fontSize: 10 }),
      ],
    }

    const report = inspectDeckLayout([slide], 1920, 1080, { designType: 'presentation' })
    expect(report.warningCount).toBe(1)
    expect(report.slides[0].issues[0].kind).toBe('tiny_font')
  })
})
