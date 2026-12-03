import { describe, expect, it } from 'vitest'
import { createPage, createShapeElement, createTableElement, createTextElement, type TableElement, type TextElement } from '@/lib/types'
import {
  extractTemplatePlaceholders,
  fillPagesForRow,
  interpolateTemplateString,
  resizeDeckPages,
} from './deck-ops'

describe('Paket D — Smart Resize & Bulk Autofill Engine', () => {
  it('proportionally resizes 16:9 deck into 4:5 carousel while stretching full-bleed bg', () => {
    const page = {
      ...createPage(),
      elements: [
        createShapeElement('rect', { x: 0, y: 0, width: 1920, height: 1080, fill: '#0F172A' }),
        createTextElement({ x: 100, y: 120, width: 800, height: 80, text: 'Laporan Q4', fontSize: 48 }),
        createTableElement({ x: 100, y: 260, width: 1200, height: 320, rows: 3, cols: 3 }),
      ],
    }

    const resized = resizeDeckPages([page], 1920, 1080, 1080, 1350, 'fit', true)
    expect(resized).toHaveLength(1)
    expect(resized[0].id).not.toBe(page.id)

    // Full-bleed background stretches to 1080x1350
    expect(resized[0].elements[0].width).toBe(1080)
    expect(resized[0].elements[0].height).toBe(1350)

    // Text scales proportionally (scale = 1080 / 1920 = 0.5625)
    const resizedText = resized[0].elements[1] as TextElement
    expect(resizedText.fontSize).toBe(Math.round(48 * (1080 / 1920)))
    expect(resizedText.y).toBeGreaterThan(120) // vertically centered offset

    // Table scales width & colWidths proportionally
    const resizedTable = resized[0].elements[2] as TableElement
    expect(resizedTable.width).toBe(Math.round(1200 * (1080 / 1920)))
  })

  it('extracts {{placeholders}} and bulk-fills text, table cells, and notes with fresh IDs', () => {
    const tbl = createTableElement({ x: 80, y: 220, width: 800, height: 200, rows: 2, cols: 2 })
    tbl.cells = [
      { text: 'Cabang', bold: true },
      { text: 'Omzet', bold: true },
      { text: '{{cabang}}' },
      { text: '{{omzet}}' },
    ]
    const tplPage = {
      ...createPage(),
      notes: 'Presentasi untuk cabang {{cabang}}.',
      elements: [
        createTextElement({ x: 80, y: 60, width: 900, height: 80, text: 'Kinerja {{cabang}} — {{periode}}', fontSize: 40 }),
        tbl,
      ],
    }

    const fields = extractTemplatePlaceholders([tplPage])
    expect(fields).toContain('cabang')
    expect(fields).toContain('periode')
    expect(fields).toContain('omzet')

    const filledA = fillPagesForRow([tplPage], { cabang: 'Surabaya', periode: 'Q4 2026', omzet: 'Rp 14,5 M' })
    const filledB = fillPagesForRow([tplPage], { cabang: 'Bandung', periode: 'Q4 2026', omzet: 'Rp 9,8 M' })

    expect(filledA[0].id).not.toBe(filledB[0].id)
    expect((filledA[0].elements[0] as TextElement).text).toBe('Kinerja Surabaya — Q4 2026')
    expect((filledB[0].elements[1] as TableElement).cells[3].text).toBe('Rp 9,8 M')
    expect(filledA[0].notes).toBe('Presentasi untuk cabang Surabaya.')
    expect(interpolateTemplateString('Laporan {{cabang}}', { cabang: 'Medan' })).toBe('Laporan Medan')
  })
})
