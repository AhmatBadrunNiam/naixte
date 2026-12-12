import { describe, expect, it } from 'vitest'
import { createPage, createShapeElement, createTextElement, type DesignRecord, type StickerElement } from '@/lib/types'
import { useEditorStore } from '@/store/editor-store'
import { repairImportedPdfPage } from './pdf-repair'
import { validateUserProvider } from '@/lib/ai/byok'
import { normalizeSpans } from '@/lib/rich-text'
import { exportPageToSVG } from '@/lib/svg-export'
import { computeFullResCropGeometry } from '@/lib/canva-power-ops'
import { sanitizeInlineSvgToDataUrl } from './vector-utils'

function makeDeck(id: string, pageCount = 3): DesignRecord {
  const now = new Date().toISOString()
  return {
    id,
    name: `Deck ${id}`,
    width: 1920,
    height: 1080,
    pages: Array.from({ length: pageCount }, () => createPage({ type: 'solid', color: '#FFFFFF' })),
    thumbnail: null,
    source: 'user',
    createdAt: now,
    updatedAt: now,
  }
}

describe('Bugfix Regressions', () => {
  it('routes addElement and setPageBackground to Tab 2 after switchActivePane(2) in Same-File Split', () => {
    const store = useEditorStore.getState()
    store.loadDesign(makeDeck('split-tab2-fix', 4))
    store.openSameDesignSplit(2)
    store.switchActivePane(2)

    const t = createTextElement({ x: 80, y: 80, width: 320, text: 'Tab 2 Element' })
    useEditorStore.getState().addElement(t)
    useEditorStore.getState().setPageBackground({ type: 'solid', color: '#0F172A' })

    const s = useEditorStore.getState()
    expect(s.currentPage).toBe(2)
    expect(s.pages[0].elements).toHaveLength(0)
    expect(s.pages[0].background).toEqual({ type: 'solid', color: '#FFFFFF' })
    expect(s.pages[2].elements.some((e) => e.id === t.id)).toBe(true)
    expect(s.pages[2].background).toEqual({ type: 'solid', color: '#0F172A' })
    expect(s.selectedIds).toEqual([t.id])
  })

  it('clears transient edit modes and swaps standby metadata on switchActivePane', () => {
    const store = useEditorStore.getState()
    store.loadDesign(makeDeck('deck-a', 2))
    store.toggleSplitView()
    store.setStandbyDoc(makeDeck('deck-b', 2), 0)
    store.setEditingGroupId('grp-1')
    store.setPowerClipShapeId('shp-1')
    store.setReplacingElementId('el-1')
    store.openCrop('img-1')
    store.setAIPendingProvenance({ prompt: 'p', outcome: 'ok', brief: {} as never })

    useEditorStore.getState().switchActivePane(2)
    const after = useEditorStore.getState()
    expect(after.designId).toBe('deck-b')
    expect(after.editingGroupId).toBeNull()
    expect(after.powerClipShapeId).toBeNull()
    expect(after.replacingElementId).toBeNull()
    expect(after.cropTargetId).toBeNull()
    expect(after.aiPendingProvenance).toBeNull()
    expect(after.standbyDoc?.aiPendingProvenance?.prompt).toBe('p')
  })

  it('preserves non-PDF legend swatches and fixes black spans + transparent-stroke card pairs in repairImportedPdfPage', () => {
    const page = createPage({ type: 'solid', color: '#0F172A' })
    const normalText = createTextElement({ x: 200, y: 100, width: 300, height: 32, fontSize: 20, fill: '#E2E8F0', text: 'Revenue Breakdown' })
    const swatches = Array.from({ length: 4 }, (_, i) =>
      createShapeElement('rect', { x: 210 + i * 28, y: 106, width: 16, height: 16, fill: '#38BDF8', stroke: 'transparent', strokeWidth: 0 })
    )
    const cardFill = createShapeElement('rect', { x: 100, y: 260, width: 420, height: 180, fill: '#1E293B', stroke: 'transparent', strokeWidth: 0 })
    const cardBorder = createShapeElement('rect', { x: 100, y: 260, width: 420, height: 180, fill: 'transparent', stroke: '#38BDF8', strokeWidth: 2, cornerRadius: 14 })
    const richDarkText = createTextElement({
      x: 130,
      y: 300,
      width: 240,
      height: 30,
      fontSize: 18,
      fill: '#000000',
      text: 'KPI Value',
      spans: [
        { text: 'KPI ', bold: true, color: '#000000' },
        { text: 'Value', bold: false, color: '#000000' },
      ],
    })
    page.elements = [normalText, ...swatches, cardFill, cardBorder, richDarkText]

    const res = repairImportedPdfPage(page)
    // Swatches next to light text on normal slide are NOT deleted
    expect(res.removedGlyphRects).toBe(0)
    // Fill + stroke card pair merged and kept stroke
    expect(res.mergedCardPairs).toBe(1)
    const mergedCard = res.page.elements.find((e) => e.id === cardFill.id)
    expect(mergedCard?.type === 'rect' && mergedCard.stroke).toBe('#38BDF8')
    expect(mergedCard?.type === 'rect' && mergedCard.strokeWidth).toBe(2)
    // Rich spans contrast restored
    const fixedText = res.page.elements.find((e) => e.id === richDarkText.id)
    expect(fixedText?.type === 'text' && fixedText.fill).toBe('#F8FAFC')
    expect(fixedText?.type === 'text' && fixedText.spans?.every((sp) => sp.color === '#F8FAFC')).toBe(true)
  })

  it('rejects private/internal BYOK baseUrls and supports allowEmptyApiKey on update', () => {
    expect(
      validateUserProvider({ label: 'Local SSRF', baseUrl: 'http://127.0.0.1:8080/v1', apiKey: 'sk-1', slots: ['text'] }).ok
    ).toBe(false)
    expect(
      validateUserProvider({ label: 'Metadata', baseUrl: 'https://169.254.169.254/latest', apiKey: 'sk-1', slots: ['text'] }).ok
    ).toBe(false)
    const editOk = validateUserProvider(
      { label: 'My Provider', baseUrl: 'https://api.example.com/v1', apiKey: '', slots: ['text'] },
      { allowEmptyApiKey: true }
    )
    expect(editOk.ok).toBe(true)
    if (editOk.ok) expect(editOk.value.apiKey).toBe('')
  })

  it('rejects stale spans whose text differs from element text even with same length', () => {
    const stale = normalizeSpans([{ text: '2025', bold: true }], '2026')
    expect(stale).toBeNull()
    const matching = normalizeSpans([{ text: '2026', bold: true }], '2026')
    expect(matching).toEqual([{ text: '2026', bold: true }])
  })

  it('blocks unsafe SVG markup in exportPageToSVG and sanitizeInlineSvgToDataUrl', () => {
    const page = createPage({ type: 'solid', color: '#FFFFFF' })
    const badRect = createShapeElement('rect', {
      x: 10,
      y: 10,
      width: 100,
      height: 50,
      fill: '#fff" onload="alert(1)',
    })
    const badSticker: StickerElement = {
      id: 'st-1',
      type: 'sticker',
      x: 20,
      y: 20,
      width: 60,
      height: 60,
      rotation: 0,
      opacity: 1,
      locked: false,
      visible: true,
      shadow: { enabled: false, color: '#000000', blur: 0, offsetX: 0, offsetY: 0 },
      char: '★',
      fontSize: 40,
      svg: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><circle r="10"/></svg>',
    }
    page.elements = [badRect, badSticker]
    const svg = exportPageToSVG(page, 1920, 1080)
    expect(svg).not.toContain('onload="alert(1)"')
    expect(svg).not.toContain('<script>')

    const cleanedDataUrl = sanitizeInlineSvgToDataUrl(
      '<svg><foreignObject><body onload=alert(1)/></foreignObject></svg>',
      100,
      100
    )
    expect(cleanedDataUrl).toBeTruthy()
    const decoded = Buffer.from(cleanedDataUrl!.replace(/^data:image\/svg\+xml;base64,/, ''), 'base64').toString('utf8')
    expect(decoded.toLowerCase()).not.toContain('foreignobject')
    expect(decoded.toLowerCase()).not.toContain('alert')

    expect(
      sanitizeInlineSvgToDataUrl('<svg><style>@import url("https://evil.example/x.css")</style><rect/></svg>', 100, 100)
    ).toBeNull()
    expect(
      sanitizeInlineSvgToDataUrl('<svg><a href="&#106;avascript:alert(1)"><rect/></a></svg>', 100, 100)
    ).toBeNull()
  })

  it('guards NaN crop inputs in computeFullResCropGeometry', () => {
    const res = computeFullResCropGeometry(
      { x: 10, y: 20, width: 200, height: 100, naturalWidth: 800, naturalHeight: 400, src: '/photos/a.jpg' },
      800,
      400,
      { fx: Number.NaN, fy: Number.NaN, fw: Number.NaN, fh: Number.NaN }
    )
    expect(Number.isFinite(res.cropX)).toBe(true)
    expect(Number.isFinite(res.cropW)).toBe(true)
    expect(res.cropW).toBe(800)
    expect(res.cropH).toBe(400)
  })
})
