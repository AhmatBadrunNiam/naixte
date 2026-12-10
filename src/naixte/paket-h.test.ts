import { describe, expect, it } from 'vitest'
import { createImageElement, createPage } from '@/lib/types'
import { buildExecutiveLineChartElements, buildStyledTableElements } from './executive-widgets'
import { renderSlideToPng } from './media-vision'
import { inspectDeckLayout } from './slide-inspector'

describe('Paket H — Styled Tables, Executive Line Charts & Nested SVG Text Fix', () => {
  it('builds a semantic styled_table with custom colWidths and scores 100/100 in slide inspector', () => {
    const tbl = buildStyledTableElements({
      x: 96,
      y: 220,
      width: 1728,
      colWidths: [648, 270, 270, 270, 270],
      colAligns: ['left', 'right', 'right', 'right', 'right'],
      headers: ['Pos Sumber', '2024 (JT)', '2025 (JT)', 'Selisih (JT)', 'Dampak Kas'],
      rows: [
        ['Piutang usaha', '27.871', '42.490', '+14.619', { text: '-Rp14,62 M', color: '#B91C1C', bold: true }],
        ['Persediaan', '23.257', '39.042', '+15.785', { text: '-Rp15,79 M', color: '#B91C1C', bold: true }],
        ['Utang usaha', '17.443', '21.934', '+4.491', { text: '+Rp4,49 M', color: '#15803D', bold: true }],
        { isTotal: true, cells: ['Total dana tertahan', '', '', '25.913', { text: '-Rp25,91 M', color: '#B91C1C', bold: true }] },
      ],
    })

    expect(tbl.elements.length).toBeGreaterThan(25)
    const page = { ...createPage({ type: 'solid', color: '#FFFFFF' }), elements: tbl.elements }
    const report = inspectDeckLayout([page], 1920, 1080, { designType: 'presentation' })
    expect(report.overallScore).toBe(100)
    expect(report.warningCount).toBe(0)
  })

  it('normalizes fractional colWidths, scales row height to spec.height, and renders cell.fill boxes', () => {
    const tbl = buildStyledTableElements({
      x: 72,
      y: 204,
      width: 1000,
      height: 458,
      colWidths: [0.3, 0.7],
      headers: ['Tab', 'Kegunaan'],
      rows: [
        ['Ringkasan', { text: 'Putusan direksi', fill: '#FEF2F2', color: '#DC2626', bold: true }],
        ['Arus Kas', 'Proyeksi 13 minggu'],
      ],
    })
    const hdr = tbl.elements.find((e) => e.name === 'stbl-hdr-bg')
    const col1 = tbl.elements.find((e) => e.name === 'stbl-hdr-0')
    const col2 = tbl.elements.find((e) => e.name === 'stbl-hdr-1')
    const cellBg = tbl.elements.find((e) => e.name === 'stbl-cbg-0-1')
    expect(hdr?.width).toBe(1000)
    expect(col1?.width).toBeGreaterThan(250)
    expect(col2?.width).toBeGreaterThan(650)
    expect(cellBg?.type).toBe('rect')
    expect(tbl.height).toBe(458)
  })

  it('builds an executive_line_chart with dashed referenceLines and native editable text labels', () => {
    const els = buildExecutiveLineChartElements({
      x: 96,
      y: 240,
      width: 1728,
      height: 480,
      labels: ['Des 25', 'Jan 26', 'Feb 26', 'Mar 26', 'Apr 26', 'Mei 26', 'Jun 26'],
      unit: 'M',
      yMin: -12,
      yMax: 8,
      series: [
        { name: 'Dasar', values: [6.53, 5.38, 4.23, 3.08, 1.93, 0.78, -0.37], color: '#0F2942', startLabel: 'Rp6,53 M', endLabel: 'Dasar: -Rp367 JT' },
        { name: 'Parah', values: [6.53, -3.5, -5.02, -6.55, -8.07, -9.6, -11.12], color: '#B91C1C', endLabel: 'DSO +15h: -Rp11,12 M' },
      ],
      referenceLines: [{ value: 1.61, label: 'Kas minimum Rp1,61 M', color: '#B91C1C', dashed: true }],
    })

    const texts = els.filter((e) => e.type === 'text')
    expect(texts.some((t) => t.type === 'text' && t.text.includes('Kas minimum Rp1,61 M'))).toBe(true)
    expect(texts.some((t) => t.type === 'text' && t.text.includes('Dasar: -Rp367 JT'))).toBe(true)
  })

  it('pre-rasterizes nested <text> SVGs cleanly in renderSlideToPng without losing text', async () => {
    const nestedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 60" width="240" height="60">
      <rect width="240" height="60" fill="#0F2942"/>
      <text x="120" y="38" text-anchor="middle" font-family="Inter" font-size="24" font-weight="700" fill="#FFFFFF">CERITA FILMS</text>
    </svg>`
    const dataUrl = `data:image/svg+xml;base64,${Buffer.from(nestedSvg, 'utf8').toString('base64')}`
    const page = {
      ...createPage({ type: 'solid', color: '#FFFFFF' }),
      elements: [createImageElement(dataUrl, 240, 60, { x: 40, y: 40, width: 240, height: 60 })],
    }

    const res = await renderSlideToPng(page, 400, 160, 400)
    expect(res.engine).toBe('resvg')
    expect(res.pngBytes[0]).toBe(0x89)
    expect(res.pngBytes[1]).toBe(0x50)
  })
})
