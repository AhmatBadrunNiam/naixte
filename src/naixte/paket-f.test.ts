import { describe, expect, it } from 'vitest'
import sharp from 'sharp'
import { fixSvgRgbaStops, processImageSharp } from './media-vision'
import { buildBrandIconDataUrl, buildStickerTextDataUrl, recolorSvgDataUrl } from './social-icons'

describe('Paket F1 + F2 — SVG Alpha Fix, Social Icons, Sticker Text & Sharp Photobash', () => {
  it('fixes rgba gradient stop-color into SVG stop-opacity cleanly', () => {
    const raw = `<stop offset="100%" stop-color="rgba(130, 2, 8, 0)" />`
    const fixed = fixSvgRgbaStops(raw)
    expect(fixed).toContain('stop-color="rgb(130,2,8)"')
    expect(fixed).toContain('stop-opacity="0.000"')
  })

  it('builds custom-colored social icons, recolors Lucide SVGs, and builds sticker typography', () => {
    const wa = buildBrandIconDataUrl({ name: 'whatsapp', color: '#FFFFFF' })
    const ig = buildBrandIconDataUrl({ name: 'instagram', color: '#FF0066', bg: '#111111' })
    const tt = buildBrandIconDataUrl({ name: 'tiktok', color: '#00F2EA' })
    expect(wa).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(ig).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(tt).toMatch(/^data:image\/svg\+xml;base64,/)

    const decodedWa = Buffer.from(wa!.split(',')[1], 'base64').toString('utf8')
    expect(decodedWa).toContain('stroke="#FFFFFF"')

    const recolored = recolorSvgDataUrl(wa!, '#02C0CC')
    const decodedRec = Buffer.from(recolored.split(',')[1], 'base64').toString('utf8')
    expect(decodedRec).toContain('stroke="#02C0CC"')

    const sticker = buildStickerTextDataUrl({
      text: 'SEPORSI\nREVISI',
      width: 680,
      height: 240,
      fill: '#FFFDF4',
      strokeColor: '#1D222B',
      strokeWidth: 32,
    })
    const decodedSt = Buffer.from(sticker.split(',')[1], 'base64').toString('utf8')
    expect(decodedSt).toContain('paint-order="stroke"')
    expect(decodedSt).toContain('REVISI')
  })

  it('applies smooth fadeBottom alpha feathering and removeSolidBg via sharp', async () => {
    // Build a 40x40 solid red PNG
    const redPng = await sharp({
      create: { width: 40, height: 40, channels: 4, background: { r: 220, g: 20, b: 20, alpha: 1 } },
    })
      .png()
      .toBuffer()

    const faded = await processImageSharp({ bytes: redPng, fadeBottom: 0.5 })
    const rawFaded = await sharp(faded.bytes).ensureAlpha().raw().toBuffer()
    // Top row pixel alpha should remain opaque (255); bottom row pixel alpha should be near 0
    const topAlpha = rawFaded[(2 * 40 + 20) * 4 + 3]
    const bottomAlpha = rawFaded[(39 * 40 + 20) * 4 + 3]
    expect(topAlpha).toBe(255)
    expect(bottomAlpha).toBeLessThan(25)

    // Build a 20x20 white PNG and knock out #FFFFFF -> alpha should become 0
    const whitePng = await sharp({
      create: { width: 20, height: 20, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
    })
      .png()
      .toBuffer()
    const knocked = await processImageSharp({ bytes: whitePng, removeSolidBg: { color: '#FFFFFF', tolerance: 20 } })
    const rawKnocked = await sharp(knocked.bytes).ensureAlpha().raw().toBuffer()
    expect(rawKnocked[3]).toBe(0)
  })
})
