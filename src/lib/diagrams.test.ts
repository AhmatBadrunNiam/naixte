import { describe, expect, it } from 'vitest'
import { buildDiagramElements, DIAGRAM_BLUEPRINTS, DIAGRAM_THEMES } from './diagrams'
import { exportPageToSVG } from './svg-export'
import { createPage } from './types'
import { exportDesignToPptx } from './pptx-export'

describe('diagram blueprints', () => {
  it('generates valid editable elements for all 15 diagram kinds', () => {
    expect(DIAGRAM_BLUEPRINTS).toHaveLength(15)
    for (const bp of DIAGRAM_BLUEPRINTS) {
      const els = buildDiagramElements(bp.kind, {
        pageWidth: 1920,
        pageHeight: 1080,
        themeId: bp.defaultTheme,
      })
      expect(els.length, `${bp.kind} should produce elements`).toBeGreaterThan(3)
      for (const el of els) {
        expect(Number.isFinite(el.x), `${bp.kind} x`).toBe(true)
        expect(Number.isFinite(el.y), `${bp.kind} y`).toBe(true)
        expect(Number.isFinite(el.width), `${bp.kind} width`).toBe(true)
        expect(Number.isFinite(el.height), `${bp.kind} height`).toBe(true)
      }
    }
  })

  it('builds Ishikawa Fishbone with custom effect title, category ribs, and bound arrows', () => {
    const els = buildDiagramElements('fishbone', {
      pageWidth: 1920,
      pageHeight: 1080,
      themeId: 'ishikawa',
      title: 'Difficulty on Locating a Drawing',
      items: ['Environment', 'Material', 'Man', 'Method', 'Machine'],
    })
    const rectsWithText = els.filter((e) => e.type === 'rect' && e.text)
    expect(rectsWithText.some((r) => r.type === 'rect' && r.text === 'Difficulty on Locating a Drawing')).toBe(true)
    for (const cat of ['Environment', 'Material', 'Man', 'Method', 'Machine']) {
      expect(rectsWithText.some((r) => r.type === 'rect' && r.text === cat)).toBe(true)
    }
    const boundLines = els.filter((e) => e.type === 'line' && (e.startBinding || e.endBinding))
    expect(boundLines.length).toBeGreaterThanOrEqual(6)
  })

  it('exports generated diagrams cleanly to SVG and PPTX without errors', async () => {
    const fishbone = buildDiagramElements('fishbone', { pageWidth: 1920, pageHeight: 1080, themeId: DIAGRAM_THEMES[0].id })
    const feedback = buildDiagramElements('feedbackLoop', { pageWidth: 1920, pageHeight: 1080, themeId: 'editorial' })

    const p1 = createPage()
    p1.elements = fishbone
    const p2 = createPage()
    p2.elements = feedback

    const svg1 = exportPageToSVG(p1, 1920, 1080)
    expect(svg1).toContain('<svg')
    expect(svg1).toContain('Root Problem / Effect')
    expect(svg1).toContain('<polygon') // arrowheads

    const svg2 = exportPageToSVG(p2, 1920, 1080)
    expect(svg2).toContain(' Q ') // curved feedback arrows

    const res = await exportDesignToPptx({
      pages: [p1, p2],
      designWidth: 1920,
      designHeight: 1080,
      title: 'Diagrams Export Test',
    })
    expect(res.blob.size).toBeGreaterThan(2000)
    expect(res.natives).toBeGreaterThan(20)
  })
})
