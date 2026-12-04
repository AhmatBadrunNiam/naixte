import { describe, expect, it } from 'vitest'
import {
  buildBrandIconBrowser,
  buildChipPillsForCanvas,
  buildCircularStampBrowser,
  buildCurveRibbonBrowser,
  buildStickerTextBrowser,
  buildWatermarkBrowser,
  wrapFrameWithRings,
} from '@/naixte/client-pro-builders'
import { createFrameElement } from '@/lib/types'

describe('Paket L — Human Web App Pro Studio Builders', () => {
  it('generates browser-safe 360-degree circular stamp, brand icons, sticker text, curve ribbon, and watermark', () => {
    const stamp = buildCircularStampBrowser({
      ringText: '• NAIXTE STUDIO',
      centerText: 'PRO',
      centerSubtext: '2026',
      repeat: 3,
    })
    expect(stamp).toMatch(/^data:image\/svg\+xml;base64,/)
    const decodedStamp = Buffer.from(stamp.split(',')[1], 'base64').toString('utf8')
    expect(decodedStamp).toContain('PRO')
    expect(decodedStamp).toContain('transform="rotate(')

    const ig = buildBrandIconBrowser('instagram', true)
    const decodedIg = Buffer.from(ig.split(',')[1], 'base64').toString('utf8')
    expect(decodedIg).toContain('igGrad')

    const sticker = buildStickerTextBrowser({ text: 'REVISI!' })
    const decodedSticker = Buffer.from(sticker.split(',')[1], 'base64').toString('utf8')
    expect(decodedSticker).toContain('REVISI!')
    expect(decodedSticker).toContain('paint-order="stroke fill"')

    expect(buildCurveRibbonBrowser('#FFFFFF', 7)).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(buildWatermarkBrowser({ width: 1080, height: 1080, text: 'NAIXTE' })).toMatch(/^data:image\/svg\+xml;base64,/)
  })

  it('builds grouped flex-wrapping chip pills and grouped concentric frame rings', () => {
    const pills = buildChipPillsForCanvas({
      labels: ['Light & Dark', '30+ Color Scheme', '100% Vector', '16:9 Ratio'],
      x: 80,
      y: 600,
      maxWidth: 420,
      fill: '#FFFFFF',
      stroke: '#6366F1',
      textColor: '#111827',
      accentFirst: true,
    })
    expect(pills).toHaveLength(4)
    expect(pills.every((p) => p.type === 'group')).toBe(true)
    const rowYs = new Set(pills.map((p) => p.y))
    expect(rowYs.size).toBeGreaterThanOrEqual(2)

    const frame = createFrameElement('circle', {
      name: 'avatar-circle',
      x: 300,
      y: 200,
      width: 240,
      height: 240,
      src: '/photos/people-1.jpg',
    })
    const wrapped = wrapFrameWithRings(frame, '#FFFFFF', true)
    expect(wrapped.type).toBe('group')
    if (wrapped.type === 'group') {
      expect(wrapped.children).toHaveLength(3) // 2 concentric rings + frame
    }
  })
})
