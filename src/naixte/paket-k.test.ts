import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { processImageSharp, renderMaskedPhotoPng } from '@/naixte/media-vision'
import { inspectSlidePage } from '@/naixte/slide-inspector'
import { buildSemanticSlide, DEFAULT_BRAND_PROFILE } from '@/naixte/slide-engine'
import { createPage, createTextElement } from '@/lib/types'

describe('Paket K — Duotone Photo Masking, Rotated Inspector & Golden Circle Layout', () => {
  it('applies duotone color grading, fadeToColor, and circular crescent masking via sharp', async () => {
    const sample = await sharp({
      create: { width: 200, height: 200, channels: 4, background: { r: 220, g: 220, b: 220, alpha: 1 } },
    })
      .png()
      .toBuffer()

    const graded = await processImageSharp({
      bytes: sample,
      duotone: { shadowColor: '#7A510B', highlightColor: '#F4CE72' },
      fadeToColor: { color: '#E2A829', direction: 'bottom', start: 0.2, end: 0.9 },
    })
    const { data, info } = await sharp(graded.bytes).raw().toBuffer({ resolveWithObject: true })
    // Bottom pixel should match target gold #E2A829 (226, 168, 41)
    const botIdx = ((info.height - 1) * info.width + 100) * 4
    expect(Math.abs(data[botIdx] - 226)).toBeLessThanOrEqual(2)
    expect(Math.abs(data[botIdx + 1] - 168)).toBeLessThanOrEqual(2)
    expect(Math.abs(data[botIdx + 2] - 41)).toBeLessThanOrEqual(2)

    const masked = await renderMaskedPhotoPng({
      width: 240,
      height: 240,
      photoBytes: sample,
      bgFill: '#E2A829',
      clipCircle: { cx: 120, cy: 120, r: 100 },
      excludeCircle: { cx: 60, cy: 120, r: 50 },
    })
    const rawMask = await sharp(masked.bytes).raw().toBuffer()
    // Corner (0,0) outside clipCircle must be fully transparent
    expect(rawMask[3]).toBe(0)
    // Inside excludeCircle (60,120) must be transparent
    expect(rawMask[(120 * 240 + 60) * 4 + 3]).toBe(0)
    // Inside crescent (180,120) must be opaque
    expect(rawMask[(120 * 240 + 180) * 4 + 3]).toBe(255)
  })

  it('computes rotated AABB cleanly for 90-degree vertical margin text and serif display headlines', () => {
    const page = createPage()
    page.elements = [
      createTextElement({
        name: 'main-headline',
        x: 96,
        y: 168,
        width: 480,
        height: 170,
        text: 'Value\nProposition',
        fontFamily: 'Playfair Display',
        fontSize: 78,
        bold: true,
        lineHeight: 1.06,
        autoFit: false,
      }),
      createTextElement({
        name: 'vertical-copyright',
        x: 1854,
        y: 726,
        width: 240,
        height: 22,
        rotation: 90,
        text: 'Copyright. All rights reserved.',
        fontFamily: 'Inter',
        fontSize: 14,
        autoFit: false,
      }),
    ]

    const report = inspectSlidePage(page, 1, 1920, 1080)
    expect(report.issues.filter((i) => i.kind === 'off_canvas')).toHaveLength(0)
    expect(report.issues.filter((i) => i.kind === 'text_overflow')).toHaveLength(0)
    expect(report.score).toBe(100)
  })

  it('builds a clean 1-shot golden_circle semantic slide via slide-engine', () => {
    const page = buildSemanticSlide(
      {
        layout: 'golden_circle',
        title: 'Value\nProposition',
        subtitle: 'Detailed\ndescription',
        cards: [
          { title: 'Why', badge: 'Purpose', detail: 'Core organizational purpose.' },
          { title: 'How', badge: 'Process', detail: 'Differentiating operational excellence.' },
          { title: 'What', badge: 'Result', detail: 'Measurable market & financial outcomes.' },
        ],
      },
      DEFAULT_BRAND_PROFILE,
      4,
      10,
      1920,
      1080
    )
    expect(page.elements.length).toBeGreaterThanOrEqual(18)
    const report = inspectSlidePage(page, 4, 1920, 1080)
    expect(report.score).toBe(100)
  })
})
