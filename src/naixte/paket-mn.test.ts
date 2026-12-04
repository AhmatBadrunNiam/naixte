import { describe, expect, it } from 'vitest'
import {
  buildCertificateFrameElements,
  buildFishboneDiagramElements,
  buildSignatureBlockElements,
  buildSketchCircleSvgDataUrl,
} from '@/naixte/diagram-cert-widgets'
import { buildSketchCircleBrowser, parseSimpleCsvRows } from '@/naixte/client-pro-builders'
import { inspectSlidePage } from '@/naixte/slide-inspector'
import { exportPageToSVG } from '@/lib/svg-export'
import { createPage, createTextElement } from '@/lib/types'

describe('Paket M+N — Fishbone 5M Engine, Rich-Text Serif Fix, Certificate & Bulk CSV', () => {
  it('generates a collision-free 5M Ishikawa Fishbone + 5-Why diagram scoring 100 in diagram QA mode', () => {
    const page = createPage()
    page.elements = buildFishboneDiagramElements({
      effect: 'Penurunan HPP',
      spineTitle: 'Root Cause Analysis — 5M Ishikawa',
      width: 1920,
      height: 1080,
      categories: [
        {
          name: 'MAN',
          position: 'top',
          causes: [
            { text: 'Komunikasi KP tersebar', rootCause: 'Tidak ada struktur transfer skill', highlight: true },
            { text: 'Skill operator baru kurang', rootCause: 'Tidak ada QC Fiberglass' },
          ],
        },
        {
          name: 'MATERIAL',
          position: 'top',
          causes: [
            { text: 'Bahan baku terlambat', rootCause: 'Perlu buffer stock 2–3 bulan', highlight: true },
          ],
        },
        {
          name: 'MACHINE',
          position: 'top',
          causes: [
            { text: 'Cetakan sering rusak', rootCause: 'Tidak ada jadwal perawatan', highlight: true },
          ],
        },
        {
          name: 'METHOD',
          position: 'bottom',
          causes: [
            { text: 'Tidak ada SOP custom', rootCause: 'Tidak ada kontrol perubahan spesifikasi' },
          ],
        },
        {
          name: 'ENVIRONMENT',
          position: 'bottom',
          causes: [
            { text: 'Ventilasi kurang baik', rootCause: 'Area produksi tanpa kontrol suhu' },
          ],
        },
      ],
    })

    expect(page.elements.length).toBeGreaterThan(35)
    const report = inspectSlidePage(page, 1, 1920, 1080)
    expect(report.issues.filter((i) => i.kind === 'crowded')).toHaveLength(0)
    expect(report.issues.filter((i) => i.kind === 'off_canvas')).toHaveLength(0)
    expect(report.score).toBe(100)
  })

  it('keeps inline bold spans contiguous on the same SVG line without server fallback x-jumps', () => {
    const page = createPage()
    page.elements = [
      createTextElement({
        name: 'cert-p2',
        x: 68,
        y: 600,
        width: 1580,
        height: 160,
        text: 'These initiatives generated a total measurable efficiency value of approximately IDR Rp2.542.129.452, accompanied by an integrated management system.',
        spans: [
          { text: 'These initiatives generated a total measurable efficiency value of approximately ' },
          { text: 'IDR Rp2.542.129.452', bold: true, color: '#0F172A' },
          { text: ', accompanied by an integrated management system.' },
        ],
        fontFamily: 'EB Garamond',
        fontSize: 31,
        align: 'justify',
        lineHeight: 1.44,
        autoFit: false,
      }),
    ]

    const svg = exportPageToSVG(page, 1754, 1240)
    // Inline bold span following normal text on the same line should NOT carry a hardcoded x= attribute jump
    expect(svg).toContain('<tspan font-weight="700" font-style="normal" fill="#0F172A">IDR Rp2.542.129.452</tspan>')
  })

  it('builds corporate certificate frame, signature block, sketch circles, and parses bulk CSV rows', () => {
    const frameEls = buildCertificateFrameElements({
      width: 1754,
      height: 1240,
      style: 'corporate-wave',
      watermarkText: 'HARAPAN',
      watermarkSubtext: 'BRANDS',
    })
    expect(frameEls).toHaveLength(2)

    const sigEls = buildSignatureBlockElements({
      x: 430,
      y: 960,
      cityDate: 'Makassar, 18 September 2026',
      signerName: 'Kurniawan Tanjung',
      signerTitle: 'Direktur Utama',
    })
    expect(sigEls).toHaveLength(3)

    expect(buildSketchCircleSvgDataUrl({ width: 200, height: 70 })).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(buildSketchCircleBrowser(200, 70)).toMatch(/^data:image\/svg\+xml;base64,/)

    const parsed = parseSimpleCsvRows(
      'name,value\n"Ahmat Badrun Ni\'am","IDR Rp2.542.129.452"\nBudi Santoso,IDR Rp1.180.000.000'
    )
    expect(parsed).toHaveLength(2)
    expect(parsed[0].name).toBe("Ahmat Badrun Ni'am")
    expect(parsed[0].value).toBe('IDR Rp2.542.129.452')
  })
})
