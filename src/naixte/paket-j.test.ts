import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { computeHomography, renderDeviceMockupPng, warpImageToQuad } from '@/naixte/device-mockups'
import {
  buildChipGroupElements,
  buildCircularStampSvgDataUrl,
  buildCurveLineSvgDataUrl,
  buildWatermarkPatternSvgDataUrl,
} from '@/naixte/showcase-widgets'
import { createImageElement, createPage, createTextElement } from '@/lib/types'
import { exportPageToSVG } from '@/lib/svg-export'
import { inspectSlidePage } from '@/naixte/slide-inspector'

describe('Paket J — Device Mockups, 360° Stamps, Chip Groups & Rotation Parity', () => {
  it('computes projective homography and renders a perspective-warped angled MacBook Pro mockup PNG', async () => {
    const H = computeHomography(
      [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
      ],
      [
        [10, 20],
        [110, 20],
        [110, 120],
        [10, 120],
      ]
    )
    expect(H).toHaveLength(9)
    expect(Math.round(H[2])).toBe(10)
    expect(Math.round(H[5])).toBe(20)

    const sampleScreen = await sharp({
      create: { width: 320, height: 200, channels: 4, background: { r: 124, g: 58, b: 237, alpha: 1 } },
    })
      .png()
      .toBuffer()

    const warped = await warpImageToQuad({
      imageBytes: sampleScreen,
      canvasWidth: 300,
      canvasHeight: 300,
      quad: [
        [60, 30],
        [260, 70],
        [220, 220],
        [30, 170],
      ],
    })
    const metaW = await sharp(warped).metadata()
    expect(metaW.width).toBe(300)
    expect(metaW.height).toBe(300)

    const mockup = await renderDeviceMockupPng({
      preset: 'macbook-pro-angled',
      screenBytes: sampleScreen,
    })
    expect(mockup.width).toBe(900)
    expect(mockup.height).toBe(900)
    expect(mockup.bytes.length).toBeGreaterThan(5000)
  })

  it('builds 360-degree polar circular stamps, wrapping chip groups, curve lines, and watermarks', () => {
    const stampUrl = buildCircularStampSvgDataUrl({
      ringText: '• ITEMS BELONG TO',
      centerText: 'rrgraph',
      size: 280,
      repeat: 3,
    })
    expect(stampUrl).toMatch(/^data:image\/svg\+xml;base64,/)
    const decodedStamp = Buffer.from(stampUrl.split(',')[1], 'base64').toString('utf8')
    expect(decodedStamp).not.toContain('<textPath')
    expect(decodedStamp).toContain('rrgraph')
    expect(decodedStamp).toContain('transform="rotate(')

    const chips = buildChipGroupElements({
      x: 60,
      y: 750,
      width: 480,
      chips: [
        { text: 'Light & Dark', fill: '#00DBA2', textColor: '#FFFFFF', rotation: -3 },
        { text: '30+ Color Scheme', stroke: '#6366F1' },
        { text: '100% Vector Objects', stroke: '#6366F1' },
        { text: '16:9 Ratio', stroke: '#6366F1' },
      ],
    })
    expect(chips).toHaveLength(8) // 4 rect + 4 text
    // Should wrap onto at least 2 rows because total width > 480px
    const ys = new Set(chips.filter((c) => c.type === 'rect').map((c) => c.y))
    expect(ys.size).toBeGreaterThanOrEqual(2)

    const curveUrl = buildCurveLineSvgDataUrl({
      width: 400,
      height: 300,
      points: [
        [0, 100],
        [50, 40],
        [100, 90],
      ],
      stroke: '#FFFFFF',
      strokeWidth: 7,
    })
    expect(curveUrl).toMatch(/^data:image\/svg\+xml;base64,/)

    const wmUrl = buildWatermarkPatternSvgDataUrl({ width: 1080, height: 1080, text: 'rrgraph' })
    expect(wmUrl).toMatch(/^data:image\/svg\+xml;base64,/)
  })

  it('rotates ImageElement around top-left (Konva parity) and ignores decorative SVGs in slide inspector', () => {
    const page = createPage()
    page.elements = [
      createImageElement('data:image/png;base64,AAAA', 100, 100, {
        name: 'rotated-photo',
        x: 200,
        y: 300,
        width: 120,
        height: 160,
        rotation: 24,
      }),
      createImageElement(
        `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><ellipse cx="100" cy="100" rx="90" ry="30" fill="#B9EAEF"/></svg>').toString('base64')}`,
        200,
        200,
        { name: 'decor-starburst', x: 50, y: 50, width: 300, height: 300 }
      ),
      createTextElement({
        name: 'hero-title',
        x: 80,
        y: 80,
        width: 300,
        height: 80,
        text: 'Agenda Slides',
        fontSize: 42,
        bold: true,
      }),
    ]

    const svg = exportPageToSVG(page, 1080, 1080)
    expect(svg).toContain('rotate(24 200 300)')

    const report = inspectSlidePage(page, 1, 1080, 1080)
    expect(report.issues.filter((i) => i.kind === 'overlap')).toHaveLength(0)
  })
})
