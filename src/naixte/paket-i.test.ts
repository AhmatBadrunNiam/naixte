import { describe, expect, it } from 'vitest'
import {
  buildCustomPolygonSvgDataUrl,
  fixNonSquareSvgPathsForResvg,
  sanitizeInlineSvgToDataUrl,
  transformPathDataToPixels,
} from '@/naixte/vector-utils'
import { buildBrandIconDataUrl } from '@/naixte/social-icons'
import { inspectSlidePage } from '@/naixte/slide-inspector'
import { createFrameElement, createPage, createShapeElement, createTextElement } from '@/lib/types'

describe('Paket I — Print/Flyer Fidelity & Vector Engine', () => {
  it('bakes non-square SVG path coordinates to pixel space for uniform Resvg strokes', () => {
    const baked = transformPathDataToPixels('M 0 10 L 100 0 L 95 90 L 5 100 Z', 50, 100, 3.2, 1.2)
    expect(baked).toContain('M 50 112')
    expect(baked).toContain('L 370 100')

    const rawSvg =
      '<svg><path d="M 0 0 L 100 0 L 100 100 L 0 100 Z" transform="translate(66 912) scale(3.0800 1.3200)" stroke="#142A68" stroke-width="1.13636" vector-effect="non-scaling-stroke" fill="transparent" /></svg>'
    const fixed = fixNonSquareSvgPathsForResvg(rawSvg)
    expect(fixed).not.toContain('vector-effect="non-scaling-stroke"')
    expect(fixed).not.toContain('scale(3.0800 1.3200)')
    expect(fixed).toContain('stroke-width="3.5"')
    expect(fixed).toContain('M 66 912 L 374 912 L 374 1044 L 66 1044 Z')
  })

  it('builds custom polygons and sanitizes inline SVG logos safely', () => {
    const polyUrl = buildCustomPolygonSvgDataUrl({
      points: [
        [0, 12],
        [100, 0],
        [94, 88],
        [4, 100],
      ],
      width: 320,
      height: 120,
      fill: '#FFD400',
      stroke: '#142A68',
      strokeWidth: 3.5,
    })
    expect(polyUrl).toMatch(/^data:image\/svg\+xml;base64,/)
    const decodedPoly = Buffer.from(polyUrl!.split(',')[1], 'base64').toString('utf8')
    expect(decodedPoly).toContain('<polygon points=')
    expect(decodedPoly).toContain('stroke="#142A68"')
    expect(decodedPoly).toContain('stroke-width="3.5"')

    const dirtySvg =
      '<svg viewBox="0 0 100 100"><script>alert(1)</script><rect x="0" y="0" width="100" height="100" onclick="evil()" fill="#1D4ED8"/></svg>'
    const safeUrl = sanitizeInlineSvgToDataUrl(dirtySvg, 100, 100)
    expect(safeUrl).toMatch(/^data:image\/svg\+xml;base64,/)
    const decodedSvg = Buffer.from(safeUrl!.split(',')[1], 'base64').toString('utf8')
    expect(decodedSvg).not.toContain('<script>')
    expect(decodedSvg).not.toContain('onclick')
    expect(decodedSvg).toContain('xmlns="http://www.w3.org/2000/svg"')
  })

  it('renders official multi-color brand social icons when brandColor is true', () => {
    const ig = buildBrandIconDataUrl({ name: 'instagram', brandColor: true })
    expect(ig).toMatch(/^data:image\/svg\+xml;base64,/)
    const decodedIg = Buffer.from(ig!.split(',')[1], 'base64').toString('utf8')
    expect(decodedIg).toContain('radialGradient id="igGrad"')
    expect(decodedIg).toContain('#D6249F')

    const wa = buildBrandIconDataUrl({ name: 'whatsapp', brandColor: true })
    const decodedWa = Buffer.from(wa!.split(',')[1], 'base64').toString('utf8')
    expect(decodedWa).toContain('fill="#25D366"')
  })

  it('allows intentional poster edge bleed on frames/shapes while keeping text off-canvas checks strict', () => {
    const page = createPage()
    page.elements = [
      // Circular photo bleeding right edge by 44px (>90% inside canvas) — allowed on poster!
      createFrameElement('circle', {
        name: 'hero-circle',
        x: 484,
        y: 360,
        width: 640,
        height: 640,
        src: 'data:image/png;base64,AAAA',
      }),
      // Decorative ring bleeding right edge — allowed on poster!
      createShapeElement('ellipse', {
        name: 'hero-ring',
        x: 464,
        y: 340,
        width: 680,
        height: 680,
        fill: 'transparent',
        stroke: '#FFFFFF',
        strokeWidth: 2,
      }),
      // Text running off right edge — MUST STILL be flagged as error!
      createTextElement({
        name: 'clipped-headline',
        x: 900,
        y: 100,
        width: 300,
        height: 60,
        text: 'Judul Terpotong',
        fontSize: 32,
      }),
    ]

    const res = inspectSlidePage(page, 1, 1080, 1528)
    const offCanvasIds = res.issues.filter((i) => i.kind === 'off_canvas').map((i) => i.elementId)
    expect(offCanvasIds).toHaveLength(1)
    expect(offCanvasIds[0]).toBe(page.elements[2].id)
  })
})
