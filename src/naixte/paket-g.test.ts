import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { createPage, createTextElement } from '@/lib/types'
import { buildFilmGrainOverlayDataUrl, processImageSharp, renderSlideToPng } from './media-vision'

describe('Paket G — Resvg Google Fonts PNG Renderer & Analog Film Grain', () => {
  it('generates transparent film grain PNG overlay and applies grain in processImageSharp', async () => {
    const grainUrl = await buildFilmGrainOverlayDataUrl(540, 675, 0.1)
    expect(grainUrl).toMatch(/^data:image\/png;base64,/)
    const grainBuf = Buffer.from(grainUrl.split(',')[1], 'base64')
    expect(grainBuf[0]).toBe(0x89)
    expect(grainBuf[1]).toBe(0x50)

    const flat = await sharp({
      create: { width: 32, height: 32, channels: 4, background: { r: 120, g: 120, b: 120, alpha: 1 } },
    })
      .png()
      .toBuffer()

    const grainy = await processImageSharp({ bytes: flat, grain: 0.25 })
    const raw = await sharp(grainy.bytes).ensureAlpha().raw().toBuffer()
    // Ensure pixel luminance now varies around 120 (not flat)
    const vals = new Set<number>()
    for (let i = 0; i < 64; i += 4) vals.add(raw[i])
    expect(vals.size).toBeGreaterThan(3)
  })

  it('renders a slide via @resvg/resvg-js engine into a crisp PNG', async () => {
    const page = {
      ...createPage({ type: 'solid', color: '#1E293B' }),
      elements: [
        createTextElement({
          x: 80,
          y: 120,
          width: 800,
          height: 100,
          text: 'SORE — CINEMA',
          fontFamily: 'Cinzel',
          fontSize: 64,
          fill: '#F2C97D',
        }),
      ],
    }

    const res = await renderSlideToPng(page, 1080, 1350, 540)
    expect(res.engine).toBe('resvg')
    expect(res.pngBytes[0]).toBe(0x89)
    expect(res.pngBytes[1]).toBe(0x50)
    expect(res.width).toBe(540)
  })
})
