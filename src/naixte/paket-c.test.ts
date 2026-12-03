import { describe, expect, it } from 'vitest'
import { createPage, createTextElement } from '@/lib/types'
import { buildSemanticSlide, DEFAULT_BRAND_PROFILE } from './slide-engine'
import { autoFixSlidePage, inspectDeckLayout } from './slide-inspector'
import {
  exportDesignHeadlessPptx,
  exportDesignHeadlessSvg,
  signExportUrlParams,
  verifyExportSignature,
} from './headless-export'

describe('Paket C — Visual Layout Inspector & Headless Exporter', () => {
  it('detects off-canvas, text overflow, and overlap and auto-fixes them cleanly', () => {
    const page = {
      ...createPage(),
      elements: [
        createTextElement({
          name: 'OffCanvasTitle',
          x: 1700,
          y: 40,
          width: 400,
          height: 60,
          text: 'Judul keluar kanvas',
          fontSize: 36,
        }),
        createTextElement({
          name: 'OverflowBody',
          x: 80,
          y: 120,
          width: 240,
          height: 40,
          text: 'Teks laporan bisnis yang sangat panjang sekali sampai meluap jauh keluar dari tinggi kotak teks yang kecil ini sehingga perlu perbaikan otomatis.',
          fontSize: 28,
          autoFit: false,
        }),
        createTextElement({
          name: 'CollidingText',
          x: 85,
          y: 130,
          width: 240,
          height: 40,
          text: 'Teks tabrakan',
          fontSize: 24,
        }),
      ],
    }

    const before = inspectDeckLayout([page], 1920, 1080)
    expect(before.errorCount).toBeGreaterThanOrEqual(2)
    expect(before.slides[0].issues.some((i) => i.kind === 'off_canvas')).toBe(true)
    expect(before.slides[0].issues.some((i) => i.kind === 'text_overflow')).toBe(true)
    expect(before.slides[0].issues.some((i) => i.kind === 'overlap')).toBe(true)

    const fixed = autoFixSlidePage(page, 1920, 1080)
    expect(fixed.fixesApplied).toBeGreaterThanOrEqual(2)

    const after = inspectDeckLayout([fixed.page], 1920, 1080, { includeSvg: true })
    expect(after.overallScore).toBeGreaterThan(before.overallScore)
    expect(after.slides[0].svg).toContain('<svg')
  })

  it('exports semantic slides with tables, charts, and speaker notes to headless PPTX and SVG', async () => {
    const tableSlide = buildSemanticSlide(
      {
        layout: 'table',
        title: 'Ringkasan Kinerja Q4',
        table: {
          headers: ['Unit', 'Realisasi', 'Target', 'Variansi'],
          rows: [
            ['Ritel', 'Rp 12,4 M', 'Rp 11,5 M', '+7,8%'],
            ['B2B', 'Rp 8,2 M', 'Rp 8,0 M', '+2,5%'],
          ],
        },
        takeaway: 'Pertumbuhan kuat di segmen Ritel (+Rp 900 JT di atas anggaran).',
        notes: 'Fokus jelaskan kenaikan margin Q4 kepada direksi.',
      },
      DEFAULT_BRAND_PROFILE,
      1,
      2,
      1920,
      1080
    )

    const chartSlide = buildSemanticSlide(
      {
        layout: 'chart_bar',
        title: 'Tren Pendapatan Semester II',
        chart: {
          kind: 'bar',
          labels: ['Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
          series: [{ name: 'Omzet (JT)', values: [820, 890, 940, 1050, 1180, 1340] }],
        },
      },
      DEFAULT_BRAND_PROFILE,
      2,
      2,
      1920,
      1080
    )

    const pptx = await exportDesignHeadlessPptx({
      title: 'BOD Q4 Test',
      designWidth: 1920,
      designHeight: 1080,
      pages: [tableSlide, chartSlide],
    })

    // Valid ZIP/OPC signature PK\x03\x04
    expect(pptx.bytes[0]).toBe(0x50)
    expect(pptx.bytes[1]).toBe(0x4b)
    expect(pptx.pages).toBe(2)
    expect(pptx.natives).toBeGreaterThan(15)
    expect(pptx.notes).toBe(1)

    const svgRes = exportDesignHeadlessSvg({
      designWidth: 1920,
      designHeight: 1080,
      pages: [tableSlide, chartSlide],
      slideNumber: 1,
    })
    expect(svgRes.singleSvg).toContain('<svg')
    expect(svgRes.singleSvg).toContain('Ringkasan Kinerja Q4')
  })

  it('signs and verifies short-lived export URLs securely', () => {
    const signed = signExportUrlParams({ designId: 'des_123', format: 'pptx', slide: 2, ttlSeconds: 300 })
    expect(signed.relativeUrl).toContain('/api/naixte/export?')
    expect(
      verifyExportSignature({
        designId: 'des_123',
        format: 'pptx',
        slide: '2',
        exp: String(signed.exp),
        sig: signed.sig,
      })
    ).toBe(true)

    // Tampered designId fails
    expect(
      verifyExportSignature({
        designId: 'des_999',
        format: 'pptx',
        slide: '2',
        exp: String(signed.exp),
        sig: signed.sig,
      })
    ).toBe(false)
  })
})
