import { describe, expect, it, beforeEach } from 'vitest'
import { exportPageToSVG } from '@/lib/svg-export'
import { exportDesignToPdf } from '@/lib/pdf-export'
import {
  createChartElement,
  createFrameElement,
  createShapeElement,
  createStrokeElement,
  createTableElement,
  createTextElement,
  FRAME_SHAPES,
  type BrandKit,
  type ChartElement,
  type PageData,
  type ShapeElement,
  type TableElement,
  type TextElement,
} from '@/lib/types'
import { useEditorStore } from '@/store/editor-store'
import { addPhotoGrid, PHOTO_GRID_PRESETS } from '@/components/editor/add-element'
import { parsePageRange } from '@/components/editor/ExportDialog'
import { parseSpreadsheetText, TEXT_LOCKUPS } from '@/lib/editor-utils'
import { chartPrimitives } from '@/lib/chart-geometry'
import { BASE_TEMPLATES, TEMPLATES } from '@/lib/templates'
import { matchTemplateFormat, matchTemplateQuery } from '@/lib/templates/helpers'
import { CURATED_STYLE_PACKS, CURATED_FONT_SETS, rotateStylePack } from '@/lib/canva-styles'
import { frameClipPathD } from '@/lib/v06-geometry'
import { IMAGE_FILTER_PRESETS, DUOTONE_PRESETS, applyDuotoneToImageData, applyExtendedAdjustmentsToImageData, imageHasFilters } from '@/lib/image-filters'
import { buildQrPayload } from '@/components/editor/apps/QRApp'
import { mergePages, stampPagesWithDiff } from '@/lib/collab/merge'
import {
  computeMeasurementRedlines,
  computeStraightenCoverScale,
  extractDocumentFonts,
  replaceTextInPages,
} from '@/lib/canva-power-ops'
import { ZipWriter } from '@/lib/pptx/zip-writer'
import { PdfWriter, pdfTextString } from '@/lib/pdf/pdf-writer'
import { PdfImageEmbedder } from '@/lib/pdf/image-embed'
import { exportDesignToPptx } from '@/lib/pptx-export'
import { svgImageFilterParts } from '@/lib/image-filters'
import { enhanceRaster, lanczosUpscale } from '@/lib/upscale'
import { createImageElement } from '@/lib/types'

describe('Canva parity upgrades', () => {
  beforeEach(() => {
    const now = new Date().toISOString()
    useEditorStore.getState().loadDesign({
      id: 'test-canva-upgrades',
      name: 'Canva Upgrades Test',
      width: 1000,
      height: 800,
      thumbnail: '',
      source: 'user',
      createdAt: now,
      updatedAt: now,
      pages: [
        {
          id: 'p1',
          background: { type: 'solid', color: '#FFFFFF' },
          elements: [],
        },
      ],
    })
  })

  it('exports SVG with transparentBg, per-corner radii path, blend mode, and square stroke cap', () => {
    const rect = createShapeElement('rect', {
      x: 40,
      y: 40,
      width: 240,
      height: 120,
      fill: '#7630D7',
      cornerRadius: 20,
      cornerRadii: [20, 4, 24, 0],
      blendMode: 'multiply',
    })
    const stroke = createStrokeElement({
      x: 100,
      y: 220,
      points: [0, 0, 120, 40],
      stroke: '#FFE066',
      strokeWidth: 28,
      opacity: 0.38,
      lineCap: 'square',
    })
    const page: PageData = {
      id: 'p-svg',
      background: { type: 'solid', color: '#FAFAFA' },
      elements: [rect, stroke],
    }

    const opaqueSvg = exportPageToSVG(page, 1000, 800)
    expect(opaqueSvg).toContain('fill="#FAFAFA"')

    const transparentSvg = exportPageToSVG(page, 1000, 800, { transparentBg: true })
    expect(transparentSvg).not.toContain('fill="#FAFAFA"')
    expect(transparentSvg).toContain('<path d="M 60.0 40.0')
    expect(transparentSvg).toContain('A 24.0 24.0 0 0 1 256.0 160.0')
    expect(transparentSvg).toContain('mix-blend-mode:multiply')
    expect(transparentSvg).toContain('stroke-linecap="square"')
  })

  it('exports print-ready PDF with Crop Marks, TrimBox, BleedBox, and expanded MediaBox', async () => {
    const page: PageData = {
      id: 'p-pdf',
      background: { type: 'solid', color: '#FFFFFF' },
      elements: [
        createShapeElement('rect', { x: 50, y: 50, width: 200, height: 100, fill: '#02C0CC' }),
      ],
    }

    const plain = await exportDesignToPdf({
      designWidth: 800,
      designHeight: 600,
      pages: [page],
    })
    const plainText = new TextDecoder('latin1').decode(await plain.blob.arrayBuffer())
    expect(plainText).not.toContain('/TrimBox')

    const printPdf = await exportDesignToPdf({
      designWidth: 800,
      designHeight: 600,
      pages: [page],
      cropMarksAndBleed: true,
    })
    const printText = new TextDecoder('latin1').decode(await printPdf.blob.arrayBuffer())
    expect(printText).toContain('/TrimBox [36 36 836 636]')
    expect(printText).toContain('/BleedBox [27 27 845 645]')
    expect(printText).toContain('/MediaBox [0 0 872 672]')
    expect(printText).toContain('q 0 0 0 RG 0.5 w')
  })

  it('inserts multi-slot Photo Grids with custom gap & corner radius and undoes atomically', () => {
    expect(PHOTO_GRID_PRESETS.length).toBe(10)
    for (const preset of PHOTO_GRID_PRESETS) {
      expect(preset.cells.length).toBeGreaterThanOrEqual(2)
      for (const [cx, cy, cw, ch] of preset.cells) {
        expect(cx).toBeGreaterThanOrEqual(0)
        expect(cy).toBeGreaterThanOrEqual(0)
        expect(cw).toBeGreaterThan(0)
        expect(ch).toBeGreaterThan(0)
        expect(cx + cw).toBeLessThanOrEqual(1.001)
        expect(cy + ch).toBeLessThanOrEqual(1.001)
      }
    }

    const created = addPhotoGrid('2x2', { gap: 20, radius: 14 })
    expect(created).toHaveLength(4)
    const st = useEditorStore.getState()
    expect(st.pages[0].elements).toHaveLength(4)
    expect(st.selectedIds).toHaveLength(4)
    for (const el of st.pages[0].elements) {
      expect(el.type).toBe('frame')
      if (el.type === 'frame') {
        expect(el.radius).toBe(14)
      }
    }
    // Verify non-overlapping horizontal gap between top-left and top-right cells
    const [tl, tr] = created
    expect(tr.x - (tl.x + tl.width)).toBe(20)

    // Single undo removes all 4 cells cleanly
    st.undo()
    expect(useEditorStore.getState().pages[0].elements).toHaveLength(0)
  })

  it('parses custom export page ranges accurately and rejects invalid inputs', () => {
    expect(parsePageRange('1, 3-5', 6)).toEqual([0, 2, 3, 4])
    expect(parsePageRange('4, 2-3, 2', 5)).toEqual([1, 2, 3])
    expect(parsePageRange(' 2 ', 5)).toEqual([1])
    expect(parsePageRange('', 5)).toBeNull()
    expect(parsePageRange('0', 5)).toBeNull()
    expect(parsePageRange('6', 5)).toBeNull()
    expect(parsePageRange('4-2', 5)).toBeNull()
    expect(parsePageRange('1, abc', 5)).toBeNull()
    expect(parsePageRange('1,,2', 5)).toBeNull()
  })

  it('supports Multi-Brush presets, Eraser tool, Print Guides, and Format Painter for new style fields', () => {
    const store = useEditorStore.getState()

    store.setDrawBrush('highlighter')
    expect(useEditorStore.getState().tool).toBe('draw')
    expect(useEditorStore.getState().drawBrush).toBe('highlighter')
    expect(useEditorStore.getState().drawSize).toBe(28)
    expect(useEditorStore.getState().drawOpacity).toBeCloseTo(0.38, 2)

    store.setTool('erase')
    expect(useEditorStore.getState().tool).toBe('erase')

    expect(useEditorStore.getState().showMargins).toBe(false)
    expect(useEditorStore.getState().showBleed).toBe(false)
    store.toggleMargins()
    store.toggleBleed()
    expect(useEditorStore.getState().showMargins).toBe(true)
    expect(useEditorStore.getState().showBleed).toBe(true)

    // Format Painter (Copy style) carries blendMode, cornerRadii, and custom text effect params
    const srcText = createTextElement({
      text: 'Source',
      effect: 'shadow',
      effectColor: '#FF5C8A',
      effectOffset: 72,
      effectDirection: 135,
      effectBlur: 40,
      blendMode: 'overlay',
    })
    const dstText = createTextElement({ text: 'Target' })
    const srcShape = createShapeElement('rect', {
      cornerRadius: 16,
      cornerRadii: [24, 8, 24, 8],
      blendMode: 'multiply',
    })
    const dstShape = createShapeElement('rect', { cornerRadius: 0 })

    store.addElement(srcText)
    store.addElement(dstText)
    store.addElement(srcShape)
    store.addElement(dstShape)

    useEditorStore.getState().setSelection([srcText.id])
    useEditorStore.getState().copyStyleFromSelection()
    useEditorStore.getState().applyCopiedStyleTo(dstText.id)

    const updatedText = useEditorStore.getState().pages[0].elements.find((e) => e.id === dstText.id) as TextElement
    expect(updatedText.effect).toBe('shadow')
    expect(updatedText.effectColor).toBe('#FF5C8A')
    expect(updatedText.effectOffset).toBe(72)
    expect(updatedText.effectDirection).toBe(135)
    expect(updatedText.effectBlur).toBe(40)
    expect(updatedText.blendMode).toBe('overlay')

    useEditorStore.getState().setSelection([srcShape.id])
    useEditorStore.getState().copyStyleFromSelection()
    useEditorStore.getState().applyCopiedStyleTo(dstShape.id)

    const updatedShape = useEditorStore.getState().pages[0].elements.find((e) => e.id === dstShape.id) as ShapeElement
    expect(updatedShape.cornerRadii).toEqual([24, 8, 24, 8])
    expect(updatedShape.blendMode).toBe('multiply')
  })

  it('prevents bug regressions: single undo on photo grid + per-page size, universal blend copy, PDF blend/gradient/cap parity, and SVG effects', async () => {
    // 1. Photo grid respects per-page custom size, pushes exactly 1 undo entry, and creates 0 fake Magic Layers versions
    const st = useEditorStore.getState()
    const beforePast = st.past.length
    const beforeVersions = st.versions.length
    st.resizePage(st.pages[0].id, 600, 400)
    const pastAfterResize = useEditorStore.getState().past.length
    const created = addPhotoGrid('2-col', { gap: 10, radius: 8 })
    expect(created).toHaveLength(2)
    expect(useEditorStore.getState().past.length).toBe(pastAfterResize + 1)
    expect(useEditorStore.getState().versions.length).toBe(beforeVersions)
    expect(created[1].x + created[1].width).toBeLessThanOrEqual(600)
    useEditorStore.getState().undo()
    expect(useEditorStore.getState().pages[0].elements).toHaveLength(0)
    expect(useEditorStore.getState().past.length).toBe(pastAfterResize)
    expect(beforePast).toBe(0)

    // 2. Format Painter copies blendMode across element types and strips cornerRadii on non-rect shapes
    const rectSrc = createShapeElement('rect', { cornerRadius: 16, cornerRadii: [20, 4, 20, 4], blendMode: 'screen' })
    const ellipseDst = createShapeElement('ellipse', { x: 100, y: 100 })
    const textDst = createTextElement({ text: 'Hello' })
    useEditorStore.getState().addElement(rectSrc)
    useEditorStore.getState().addElement(ellipseDst)
    useEditorStore.getState().addElement(textDst)

    useEditorStore.getState().setSelection([rectSrc.id])
    useEditorStore.getState().copyStyleFromSelection()
    useEditorStore.getState().applyCopiedStyleTo(ellipseDst.id)
    const patchedEllipse = useEditorStore.getState().pages[0].elements.find((e) => e.id === ellipseDst.id) as ShapeElement
    expect(patchedEllipse.blendMode).toBe('screen')
    expect(patchedEllipse.cornerRadii).toBeUndefined()

    useEditorStore.getState().setSelection([rectSrc.id])
    useEditorStore.getState().copyStyleFromSelection()
    useEditorStore.getState().applyCopiedStyleTo(textDst.id)
    const patchedText = useEditorStore.getState().pages[0].elements.find((e) => e.id === textDst.id) as TextElement
    expect(patchedText.blendMode).toBe('screen')

    // 3. PDF export aligns gradient Matrix with print margin (+36,+36), emits /BM /Multiply, 2 J square cap, and crop marks outside bleed
    const pdfPage: PageData = {
      id: 'p-pdf-parity',
      background: { type: 'gradient', from: '#111111', to: '#EEEEEE', angle: 90 },
      elements: [
        createShapeElement('rect', {
          x: 20,
          y: 20,
          width: 200,
          height: 100,
          fill: '#7630D7',
          cornerRadii: [24, 6, 24, 6],
          blendMode: 'multiply',
        }),
        createStrokeElement({
          x: 40,
          y: 160,
          points: [0, 0, 120, 0],
          stroke: '#FFE066',
          strokeWidth: 24,
          lineCap: 'square',
        }),
      ],
    }
    const printPdf = await exportDesignToPdf({
      designWidth: 800,
      designHeight: 600,
      pages: [pdfPage],
      cropMarksAndBleed: true,
    })
    const pdfText = new TextDecoder('latin1').decode(await printPdf.blob.arrayBuffer())
    expect(pdfText).toContain('/Matrix [800 0 0 -600 36 636]')
    expect(pdfText).toContain('/BM /Multiply')
    expect(pdfText).toContain('2 J 1 j')
    // Crop mark gap is 11pt > bleed 9pt -> horizontal bottom-left mark ends at x=36-11=25 (outside BleedBox min x=27)
    expect(pdfText).toContain('9 36 m 25 36 l S')

    // 4. SVG export wraps universal blend modes, supports hollow/background text effects, and omits invalid empty textLength=""
    const svgPage: PageData = {
      id: 'p-svg-parity',
      background: { type: 'solid', color: '#FFFFFF' },
      elements: [
        createTextElement({ text: 'Hollow', effect: 'hollow', effectColor: '#02C0CC', blendMode: 'overlay' }),
        createTextElement({ text: 'Item 1\nItem 2', listStyle: 'bullet' }),
      ],
    }
    const svg = exportPageToSVG(svgPage, 800, 600)
    expect(svg).toContain('mix-blend-mode:overlay')
    expect(svg).toContain('fill="none"')
    expect(svg).toContain('stroke="#02C0CC"')
    expect(svg).not.toContain('textLength=""')
  })

  it('enforces lock/readOnly guards, smart selection-aware alignment, match size, atomic moveLayers, copy-to-all-pages, and select-similar', () => {
    const store = useEditorStore.getState()
    const a = createShapeElement('rect', { x: 100, y: 100, width: 200, height: 100, fill: '#7630D7' })
    const b = createShapeElement('rect', { x: 420, y: 260, width: 80, height: 60, fill: '#7630D7' })
    const c = createShapeElement('rect', { x: 50, y: 50, width: 90, height: 90, fill: '#02C0CC', locked: true })
    const d = createTextElement({ text: 'Brand Title', fontFamily: 'Poppins', fill: '#7630D7' })
    store.addElementsBulk([a, b, c, d])

    // 1. deleteSelection skips locked elements
    useEditorStore.getState().setSelection([c.id])
    useEditorStore.getState().deleteSelection()
    expect(useEditorStore.getState().pages[0].elements.some((e) => e.id === c.id)).toBe(true)

    // 2. Smart Align (auto): 2+ elements align to selection bounding box, not page edges
    useEditorStore.getState().alignElements([a.id, b.id], 'left', 'auto')
    const afterAlign = useEditorStore.getState().pages[0].elements
    expect(afterAlign.find((e) => e.id === a.id)?.x).toBe(100)
    expect(afterAlign.find((e) => e.id === b.id)?.x).toBe(100)

    // Explicit page scope aligns to page 0 (and respects per-page custom size)
    useEditorStore.getState().resizePage(useEditorStore.getState().pages[0].id, 600, 400)
    useEditorStore.getState().alignElements([b.id], 'right', 'page')
    expect(useEditorStore.getState().pages[0].elements.find((e) => e.id === b.id)?.x).toBe(520)

    // 3. Match Size resizes unlocked targets to anchor dimensions in 1 undo step
    useEditorStore.getState().setSelection([a.id, b.id, c.id])
    useEditorStore.getState().matchSizeSelection('both')
    const afterMatch = useEditorStore.getState().pages[0].elements
    expect(afterMatch.find((e) => e.id === b.id)?.width).toBe(200)
    expect(afterMatch.find((e) => e.id === b.id)?.height).toBe(100)
    // Locked element c stays untouched
    expect(afterMatch.find((e) => e.id === c.id)?.width).toBe(90)

    // 4. Atomic moveLayers preserves relative z-order across multi-selection in 1 undo step
    const beforeMovePast = useEditorStore.getState().past.length
    useEditorStore.getState().moveLayers([a.id, b.id], 'front')
    const zIds = useEditorStore.getState().pages[0].elements.map((e) => e.id)
    expect(zIds.slice(-2)).toEqual([a.id, b.id])
    expect(useEditorStore.getState().past.length).toBe(beforeMovePast + 1)

    // 5. Select Similar selects all unlocked visible elements matching fill color
    useEditorStore.getState().setSelection([a.id])
    const matchedColor = useEditorStore.getState().selectSimilarElements('color')
    expect(matchedColor).toBe(3) // a, b, d all have #7630D7; c is #02C0CC & locked
    expect(useEditorStore.getState().selectedIds.sort()).toEqual([a.id, b.id, d.id].sort())

    // 6. Copy to All Pages stamps selected elements onto every other unlocked page in 1 undo step
    useEditorStore.getState().addPage()
    useEditorStore.getState().addPage()
    useEditorStore.getState().setCurrentPage(0)
    useEditorStore.getState().setSelection([a.id])
    const copiedCount = useEditorStore.getState().copySelectionToAllPages()
    expect(copiedCount).toBe(2)
    expect(useEditorStore.getState().pages[1].elements).toHaveLength(1)
    expect(useEditorStore.getState().pages[2].elements).toHaveLength(1)
    expect(useEditorStore.getState().pages[1].elements[0].id).not.toBe(a.id)

    // 7. Loading a readOnly design enforces editingMode: 'viewing'
    const now = new Date().toISOString()
    useEditorStore.getState().loadDesign({
      id: 'ro-test',
      name: 'Read Only',
      width: 1000,
      height: 800,
      thumbnail: '',
      source: 'user',
      readOnly: true,
      createdAt: now,
      updatedAt: now,
      pages: [{ id: 'p-ro', background: { type: 'solid', color: '#FFFFFF' }, elements: [a] }],
    })
    expect(useEditorStore.getState().readOnly).toBe(true)
    expect(useEditorStore.getState().editingMode).toBe('viewing')
  })

  it('supports spreadsheet TSV/CSV parsing, stacked bar & donut/scatter chart geometry, atomic brand kit restyle/shuffle, and animation/version guards', () => {
    // 1. parseSpreadsheetText handles Excel/Sheets TSV and quoted CSV
    expect(parseSpreadsheetText('Region\tQ1\tQ2\nJakarta\t120\t150\nBandung\t80\t95')).toEqual([
      ['Region', 'Q1', 'Q2'],
      ['Jakarta', '120', '150'],
      ['Bandung', '80', '95'],
    ])
    expect(parseSpreadsheetText('Item,"Revenue, JT",Note\n"Coffee, Arabica",250,"Best ""Q4"""')).toEqual([
      ['Item', 'Revenue, JT', 'Note'],
      ['Coffee, Arabica', '250', 'Best "Q4"'],
    ])

    // 2. Stacked bar Y-scale uses summed totals so bars never overflow above plot top
    const stackedBar = createChartElement('bar', {
      width: 600,
      height: 400,
      barMode: 'stack',
      labels: ['Q1', 'Q2'],
      series: [
        { name: 'A', color: '#02C0CC', values: [80, 70] },
        { name: 'B', color: '#7630D7', values: [90, 80] },
      ],
    })
    const stackedPrims = chartPrimitives(stackedBar)
    const barRects = stackedPrims.filter((p) => p.kind === 'rect' && p.tooltip)
    expect(barRects.length).toBe(4)
    for (const r of barRects) {
      if (r.kind === 'rect') expect(r.y).toBeGreaterThanOrEqual(0)
    }

    // 3. Single-series Donut renders slice-based legend with custom sliceColors
    const donut = createChartElement('donut', {
      width: 520,
      height: 360,
      showLegend: true,
      labels: ['Retail', 'B2B', 'Export'],
      series: [{ name: 'Share', color: '#02C0CC', values: [50, 30, 20] }],
      sliceColors: ['#112233', '#445566', '#778899'],
    })
    const donutPrims = chartPrimitives(donut)
    const legendSwatches = donutPrims.filter((p) => p.kind === 'rect' && p.r === 3)
    expect(legendSwatches).toHaveLength(3)
    expect(legendSwatches.map((s) => (s.kind === 'rect' ? s.fill : ''))).toEqual(['#112233', '#445566', '#778899'])

    // 4. Scatter points carry interactive tooltip metadata
    const scatter = createChartElement('scatter', {
      width: 520,
      height: 360,
      series: [{ name: 'Deals', color: '#02C0CC', values: [10, 20, 30, 45] }],
    })
    const scatterCircles = chartPrimitives(scatter).filter((p) => p.kind === 'circle')
    expect(scatterCircles).toHaveLength(2)
    expect(scatterCircles[0].kind === 'circle' && scatterCircles[0].tooltip?.label).toBe('Deals')

    // 5. Atomic Brand Kit deck restyle & palette shuffle + locked guards
    const titleEl = createTextElement({ text: 'Executive Summary', fontSize: 54, fontFamily: 'Inter', fill: '#FF0000' })
    const bodyEl = createTextElement({ text: 'Details', fontSize: 20, fontFamily: 'Inter', fill: '#0000FF' })
    const lockedShape = createShapeElement('rect', { fill: '#FF0000', locked: true })
    const tableEl = createTableElement({ headerFill: '#FF0000', fontFamily: 'Inter' })
    const chartEl = createChartElement('bar', { series: [{ name: 'S1', color: '#FF0000', values: [10, 20] }] })
    useEditorStore.getState().addElementsBulk([titleEl, bodyEl, lockedShape, tableEl, chartEl])
    useEditorStore.getState().addPage()
    const slide2Shape = createShapeElement('rect', { fill: '#0000FF' })
    useEditorStore.getState().addElement(slide2Shape)
    useEditorStore.getState().setCurrentPage(0)

    const brand: BrandKit = {
      colors: ['#10B981', '#6366F1', '#F59E0B'],
      headingFont: 'Poppins',
      bodyFont: 'DM Sans',
    }
    const pastBeforeDeck = useEditorStore.getState().past.length
    const res = useEditorStore.getState().applyBrandStyle(brand, 'deck')
    expect(res.pagesTouched).toBe(2)
    expect(useEditorStore.getState().past.length).toBe(pastBeforeDeck + 1)
    const p0Els = useEditorStore.getState().pages[0].elements
    expect((p0Els.find((e) => e.id === titleEl.id) as TextElement).fontFamily).toBe('Poppins')
    expect((p0Els.find((e) => e.id === bodyEl.id) as TextElement).fontFamily).toBe('DM Sans')
    expect((p0Els.find((e) => e.id === lockedShape.id) as ShapeElement).fill).toBe('#FF0000')
    expect((p0Els.find((e) => e.id === tableEl.id) as TableElement).fontFamily).toBe('DM Sans')
    expect((p0Els.find((e) => e.id === chartEl.id) as ChartElement).series[0].color).toBe('#10B981')
    expect((useEditorStore.getState().pages[1].elements[0] as ShapeElement).fill).toBe('#6366F1')

    // Shuffle rotates colors on current slide in 1 undo step
    const beforeShuffleFill = (useEditorStore.getState().pages[0].elements.find((e) => e.id === titleEl.id) as TextElement).fill
    const shuffled = useEditorStore.getState().shuffleBrandPalette(brand.colors)
    expect(shuffled).toBeGreaterThan(0)
    const afterShuffleFill = (useEditorStore.getState().pages[0].elements.find((e) => e.id === titleEl.id) as TextElement).fill
    expect(afterShuffleFill).not.toBe(beforeShuffleFill)

    // 6. Multi-select patchElementAnimation preserves sibling delays
    useEditorStore.getState().setElementAnimation([titleEl.id], { kind: 'fade', duration: 0.5, delay: 0.1, easing: 'appleSmooth' })
    useEditorStore.getState().setElementAnimation([bodyEl.id], { kind: 'rise', duration: 0.6, delay: 0.35, easing: 'appleSmooth' })
    useEditorStore.getState().patchElementAnimation([titleEl.id, bodyEl.id], { easing: 'expoOut' })
    const animTitle = useEditorStore.getState().pages[0].elements.find((e) => e.id === titleEl.id)?.animation
    const animBody = useEditorStore.getState().pages[0].elements.find((e) => e.id === bodyEl.id)?.animation
    expect(animTitle?.easing).toBe('expoOut')
    expect(animTitle?.delay).toBe(0.1)
    expect(animBody?.easing).toBe('expoOut')
    expect(animBody?.delay).toBe(0.35)

    // 7. restoreVersion increments version for Monitor 2 live sync, and readOnly blocks mutations
    useEditorStore.getState().saveVersion('Checkpoint 1')
    const savedVer = useEditorStore.getState().versions[0]
    const verBefore = useEditorStore.getState().version
    useEditorStore.getState().restoreVersion(savedVer.id)
    expect(useEditorStore.getState().version).toBeGreaterThan(verBefore)

    // Read-only design refuses animation/brand/version mutations
    const now = new Date().toISOString()
    useEditorStore.getState().loadDesign({
      id: 'ro-guards-test',
      name: 'RO Guards',
      width: 1000,
      height: 800,
      thumbnail: '',
      source: 'user',
      readOnly: true,
      createdAt: now,
      updatedAt: now,
      pages: [{ id: 'p-ro-g', background: { type: 'solid', color: '#FFFFFF' }, elements: [titleEl] }],
    })
    expect(useEditorStore.getState().applyBrandStyle(brand, 'deck').pagesTouched).toBe(0)
    useEditorStore.getState().setElementAnimation([titleEl.id], { kind: 'pop', duration: 0.4, delay: 0, easing: 'appleSmooth' })
    expect(useEditorStore.getState().pages[0].elements[0].animation?.kind).not.toBe('pop')
  })

  it('expands template library past 600 with format/query discovery, Canva Styles Studio, 15 photo frames, 18 text lockups, 20 filters + live Duotone, and Pro QR payloads', () => {
    // 1. Mega template catalog invariants (202 originals × 3 = 606 templates)
    expect(BASE_TEMPLATES.length).toBeGreaterThanOrEqual(200)
    expect(TEMPLATES.length).toBe(BASE_TEMPLATES.length * 3)
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(600)
    const bodDeck = BASE_TEMPLATES.find((t) => t.slug === 'bod-executive-report-id')
    const carousel = BASE_TEMPLATES.find((t) => t.slug === 'carousel-5-step-framework')
    expect(bodDeck?.pages.length).toBe(4)
    expect(carousel?.pages.length).toBe(5)
    expect(matchTemplateFormat(bodDeck!, '16:9')).toBe(true)
    expect(matchTemplateFormat(carousel!, '4:5')).toBe(true)
    expect(matchTemplateQuery(bodDeck!, 'bod 16:9 multi-page')).toBe(true)
    expect(matchTemplateQuery(carousel!, 'carousel 4:5')).toBe(true)

    // 2. Canva Styles Studio (24 style packs, 12 font sets, atomic deck restyle + shuffle)
    expect(CURATED_STYLE_PACKS.length).toBeGreaterThanOrEqual(24)
    expect(CURATED_FONT_SETS.length).toBeGreaterThanOrEqual(12)
    const tEl = createTextElement({ text: 'Quarterly Review', fontSize: 56, fontFamily: 'Inter', fill: '#111111' })
    const sEl = createShapeElement('rect', { fill: '#FF0000' })
    const tbEl = createTableElement({ headerFill: '#FF0000' })
    const chEl = createChartElement('bar', { series: [{ name: 'Q1', color: '#FF0000', values: [10, 20] }] })
    useEditorStore.getState().addElementsBulk([tEl, sEl, tbEl, chEl])
    useEditorStore.getState().addPage()
    useEditorStore.getState().addElement(createTextElement({ text: 'Slide 2', fontSize: 48, fill: '#222222' }))
    useEditorStore.getState().setCurrentPage(0)

    const pack = CURATED_STYLE_PACKS[0]
    const pastBefore = useEditorStore.getState().past.length
    const touched = useEditorStore.getState().applyCuratedStyle(pack, { scope: 'deck', mode: 'all', shuffleStep: 0 })
    expect(touched).toBe(2)
    expect(useEditorStore.getState().past.length).toBe(pastBefore + 1)
    expect((useEditorStore.getState().pages[0].background as { color: string }).color).toBe(pack.background)
    expect((useEditorStore.getState().pages[0].elements.find((e) => e.id === tEl.id) as TextElement).fontFamily).toBe(pack.headingFont)
    expect((useEditorStore.getState().pages[0].elements.find((e) => e.id === tbEl.id) as TableElement).headerFill).toBe(pack.accent)
    expect((useEditorStore.getState().pages[0].elements.find((e) => e.id === chEl.id) as ChartElement).series[0].color).toBe(pack.accent)
    expect(rotateStylePack(pack, 1).accent).toBe(pack.accent2)

    // 3. 15 Photo Frames + SVG export parity + 18 Styled Text Lockups
    expect(FRAME_SHAPES.length).toBe(15)
    for (const fs of FRAME_SHAPES) {
      const d = frameClipPathD(fs, 300, 300, 16)
      expect(d.length).toBeGreaterThan(10)
    }
    const polaroid = createFrameElement('polaroid', { stroke: '#02C0CC', strokeWidth: 4, imageScale: 1.4, imageOffsetX: 12 })
    const frameSvg = exportPageToSVG({ id: 'p-frame', background: { type: 'solid', color: '#FFFFFF' }, elements: [polaroid] }, 800, 600)
    expect(frameSvg).toContain('stroke="#02C0CC"')
    expect(TEXT_LOCKUPS.length).toBeGreaterThanOrEqual(18)

    // 4. 20 Photo Filters + Extended Adjustments + Live Duotone
    expect(IMAGE_FILTER_PRESETS.length).toBeGreaterThanOrEqual(20)
    expect(DUOTONE_PRESETS.length).toBeGreaterThanOrEqual(8)
    expect(imageHasFilters({ warmth: 20 })).toBe(true)
    expect(imageHasFilters({ duotone: { shadow: '#081F44', highlight: '#22D3EE', intensity: 80 } })).toBe(true)
    const buf = new Uint8ClampedArray([120, 120, 120, 255, 0, 0, 0, 0])
    const fakeImg = { width: 2, height: 1, data: buf } as unknown as ImageData
    applyExtendedAdjustmentsToImageData(fakeImg, { warmth: 50, highlights: 20, shadows: 10 })
    expect(buf[0]).toBeGreaterThan(buf[2]) // warmth boosts red over blue
    applyDuotoneToImageData(fakeImg, { shadow: '#0000FF', highlight: '#00FF00', intensity: 100 })
    expect(buf[7]).toBe(0) // transparent pixel alpha preserved
    expect(buf[1]).toBeGreaterThan(0) // highlight green applied

    // 5. Pro QR Code payload builders (URL, WhatsApp, Wi-Fi, vCard, Email)
    expect(buildQrPayload('url', { url: 'https://naixte.id' })).toBe('https://naixte.id')
    expect(buildQrPayload('whatsapp', { waPhone: '+62 812-3456-7890', waMessage: 'Halo Pak' })).toBe('https://wa.me/6281234567890?text=Halo%20Pak')
    expect(buildQrPayload('wifi', { wifiSsid: 'Cafe;Guest', wifiPass: 'secret123', wifiAuth: 'WPA' })).toBe('WIFI:T:WPA;S:Cafe\\;Guest;P:secret123;;')
    expect(buildQrPayload('vcard', { vcardName: 'Ahmat', vcardPhone: '08123', vcardEmail: 'a@b.id' })).toContain('BEGIN:VCARD')
    expect(buildQrPayload('email', { emailTo: 'halo@naixte.id', emailSubject: 'Order' })).toBe('mailto:halo@naixte.id?subject=Order')
  })

  it('prevents undo zombie resurrection on divergent collab merge, supports global font replace, straighten cover scale, Alt redlines, slide hide, readOnly guards, and ZIP packing', async () => {
    // 1. P0 Collab/Undo Tombstone Convergence (no zombie layer resurrection)
    const el = createShapeElement('rect', { x: 100, y: 120, width: 240, height: 140, fill: '#7630D7' })
    useEditorStore.getState().addElement(el)
    const serverPagesWithEl = structuredClone(useEditorStore.getState().pages)
    expect(serverPagesWithEl[0].elements.some((e) => e.id === el.id)).toBe(true)

    // User presses Undo — reconciled pages carry tombstone for `el.id` with newer HLC
    useEditorStore.getState().undo()
    const clientAfterUndo = useEditorStore.getState().pages
    expect(clientAfterUndo[0].elements).toHaveLength(0)
    expect(clientAfterUndo[0].tombstones?.[el.id]).toBeTruthy()

    // Divergent PUT merge on server: server still has `el`, client sends undone pages
    const mergedAfterUndo = mergePages(serverPagesWithEl, clientAfterUndo)
    expect(mergedAfterUndo[0].elements).toHaveLength(0)
    expect(mergedAfterUndo[0].tombstones?.[el.id]).toBeTruthy()

    // User presses Redo — stale tombstone cleared and element re-stamped newer than tombstone
    useEditorStore.getState().redo()
    const clientAfterRedo = useEditorStore.getState().pages
    expect(clientAfterRedo[0].elements.some((e) => e.id === el.id)).toBe(true)
    const mergedAfterRedo = mergePages(mergedAfterUndo, clientAfterRedo)
    expect(mergedAfterRedo[0].elements.some((e) => e.id === el.id)).toBe(true)

    // stampPagesWithDiff + mergePages preserve page metadata (title, notes, hidden, locked)
    useEditorStore.getState().setPageTitle(0, 'Executive Summary')
    useEditorStore.getState().setPageHidden(0, true)
    const metaA = structuredClone(useEditorStore.getState().pages)
    const metaB = stampPagesWithDiff(metaA, metaA, '9999999999999-0000-test')
    const mergedMeta = mergePages(metaA, metaB)
    expect(mergedMeta[0].title).toBe('Executive Summary')
    expect(mergedMeta[0].hidden).toBe(true)
    useEditorStore.getState().setPageHidden(0, false)

    // markSaved(false) clears offlineRestored; applyRemoteOp keeps dirty=false and preserves surviving selection
    useEditorStore.setState({ offlineRestored: true, dirty: false, selectedIds: [el.id] })
    useEditorStore.getState().markSaved(false)
    expect(useEditorStore.getState().offlineRestored).toBe(false)
    useEditorStore.getState().applyRemoteOp({
      seq: 1,
      id: 'evt-remote-test',
      designId: 'test-canva-upgrades',
      actorId: 'peer-1',
      kind: 'pages:replace',
      payload: { pages: useEditorStore.getState().pages },
      createdAt: new Date().toISOString(),
    })
    expect(useEditorStore.getState().dirty).toBe(false)
    expect(useEditorStore.getState().selectedIds).toEqual([el.id])

    // 2. Global Font Replacement & Locked Element Protection
    const tOpen = createTextElement({ text: 'Revenue Q1', fontFamily: 'Poppins' })
    const tLocked = createTextElement({ text: 'Revenue Q1 Locked', fontFamily: 'Poppins', locked: true })
    const tbl = createTableElement({ fontFamily: 'Poppins' })
    useEditorStore.getState().addElementsBulk([tOpen, tLocked, tbl])
    const fonts = extractDocumentFonts(useEditorStore.getState().pages)
    expect(fonts.find((f) => f.family === 'Poppins')?.count).toBeGreaterThanOrEqual(3)

    const pastBeforeFont = useEditorStore.getState().past.length
    const fontChanges = useEditorStore.getState().replaceFontEverywhere('Poppins', 'Montserrat', 'all')
    expect(fontChanges).toBe(2) // tOpen + tbl changed; tLocked skipped
    expect(useEditorStore.getState().past.length).toBe(pastBeforeFont + 1)
    const elsAfterFont = useEditorStore.getState().pages[0].elements
    expect((elsAfterFont.find((e) => e.id === tOpen.id) as TextElement).fontFamily).toBe('Montserrat')
    expect((elsAfterFont.find((e) => e.id === tLocked.id) as TextElement).fontFamily).toBe('Poppins')
    expect((elsAfterFont.find((e) => e.id === tbl.id) as TableElement).fontFamily).toBe('Montserrat')

    // replaceTextInPages skips locked elements
    const txtRes = replaceTextInPages(useEditorStore.getState().pages, 'Revenue', 'Profit')
    expect(txtRes.replacements).toBe(1)
    expect((txtRes.pages[0].elements.find((e) => e.id === tLocked.id) as TextElement).text).toBe('Revenue Q1 Locked')

    // 3. Straighten Cover Scale & Alt-Hover Measurement Redlines
    expect(computeStraightenCoverScale(1000, 500, 0)).toBe(1)
    expect(computeStraightenCoverScale(1000, 500, 15)).toBeGreaterThan(1.1)

    const edgeRedlines = computeMeasurementRedlines(
      { x: 100, y: 80, width: 200, height: 100 },
      null,
      { width: 1000, height: 800 }
    )
    expect(edgeRedlines.lines.map((l) => l.distance)).toEqual([100, 700, 80, 620])

    const siblingRedlines = computeMeasurementRedlines(
      { x: 100, y: 100, width: 100, height: 100 },
      { x: 260, y: 240, width: 100, height: 100 },
      { width: 1000, height: 800 }
    )
    expect(siblingRedlines.lines.map((l) => l.distance)).toEqual([60, 40])
    expect(siblingRedlines.extensions.length).toBe(2)

    const nestedRedlines = computeMeasurementRedlines(
      { x: 120, y: 130, width: 60, height: 40 },
      { x: 100, y: 100, width: 200, height: 200 },
      { width: 1000, height: 800 }
    )
    expect(nestedRedlines.lines.map((l) => l.distance)).toEqual([20, 120, 30, 130])

    // 4. readOnly Guards
    useEditorStore.setState({ readOnly: true })
    const countBefore = useEditorStore.getState().pages[0].elements.length
    const pagesBefore = useEditorStore.getState().pages.length
    useEditorStore.getState().addElement(createShapeElement('ellipse'))
    useEditorStore.getState().addPage()
    useEditorStore.getState().setPageHidden(0, true)
    expect(useEditorStore.getState().pages[0].elements.length).toBe(countBefore)
    expect(useEditorStore.getState().pages.length).toBe(pagesBefore)
    expect(useEditorStore.getState().pages[0].hidden).toBeUndefined()
    useEditorStore.setState({ readOnly: false })

    // 5. Multi-page ZIP packaging via ZipWriter (with UTF-8 flag 0x0800)
    const zip = new ZipWriter()
    await zip.addText('deck-page-1.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>')
    await zip.addBytes('deck-page-2.png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), { store: true })
    const archive = await zip.finalize()
    expect(zip.size).toBe(2)
    expect(archive[0]).toBe(0x50) // 'P'
    expect(archive[1]).toBe(0x4b) // 'K'
    expect(archive[2]).toBe(0x03)
    expect(archive[3]).toBe(0x04)
    // Local file header flags at offset 6..7 must include UTF-8 bit 0x0800
    expect(archive[6] | (archive[7] << 8)).toBe(0x0800)
  })

  it('produces valid non-corrupt PDF image streams, valid OOXML PPTX rels/order, valid SVG kernelMatrix, and working Lanczos-3 + enhanceRaster', async () => {
    // 1. PDF image stream dictionary must NEVER emit double `<< <<` syntax
    const pdf = new PdfWriter()
    const embedder = new PdfImageEmbedder(pdf)
    const rgba = new Uint8Array([255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 255, 255, 255, 0, 255])
    await embedder.embedCanvas({ width: 2, height: 2, data: rgba })
    const root = pdf.addObject('<< /Type /Catalog >>')
    const pdfStr = new TextDecoder('latin1').decode(pdf.finalize(root))
    expect(pdfStr).not.toContain('<< <<')
    expect(pdfStr).toContain('/Type /XObject /Subtype /Image /Width 2 /Height 2')
    expect(pdfStr).toContain('/SMask ')

    // Astral Unicode (emoji) in /Title emits valid even-length UTF-16BE surrogate pair hex
    const emojiTitle = pdfTextString('Banner 🚀 Mutu')
    expect(emojiTitle).toMatch(/^<FEFF[0-9A-F]+>$/)
    expect((emojiTitle.length - 2) % 4).toBe(0)

    // 2. PPTX OOXML integrity: valid rId2/rId3 image rels, .jpg extension for JPEG, closed </a:blip>,
    //    <a:solidFill> before <a:latin>, <a:prstDash> before <a:round/>, and notesSlide relationship
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6QAAAABJRU5ErkJggg=='
    const tinyJpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q=='
    const pptxPage: PageData = {
      id: 'p-pptx-ooxml',
      background: { type: 'solid', color: '#E30613' },
      notes: 'Speaker note for slide 1',
      elements: [
        createShapeElement('rect', {
          x: 20,
          y: 20,
          width: 300,
          height: 120,
          fill: '#FFFFFF',
          stroke: '#C81022',
          strokeWidth: 3,
          strokeDash: 'dashed',
          cornerRadii: [18, 18, 18, 18],
        }),
        createTextElement({ text: 'KEBIJAKAN MUTU ≥ 90%', x: 40, y: 40, width: 260, height: 60, fill: '#1E1E1E', fontFamily: 'Montserrat', bold: true }),
        createImageElement(tinyPng, 1, 1, { x: 40, y: 160, width: 100, height: 100, opacity: 0.85 }),
        createImageElement(tinyJpg, 1, 1, { x: 160, y: 160, width: 100, height: 100, opacity: 1 }),
      ],
    }
    const pptxRes = await exportDesignToPptx({
      designWidth: 1920,
      designHeight: 1278,
      pages: [pptxPage],
      title: 'Kebijakan Mutu',
    })
    const pptxBytes = new Uint8Array(await pptxRes.blob.arrayBuffer())
    // Extract entries from ZIP (all entries are small or stored/deflated; use Node zlib for verification)
    const zlib = await import('node:zlib')
    const entries = new Map<string, string>()
    let off = 0
    const dv = new DataView(pptxBytes.buffer, pptxBytes.byteOffset, pptxBytes.byteLength)
    while (off + 30 <= pptxBytes.length && dv.getUint32(off, true) === 0x04034b50) {
      const method = dv.getUint16(off + 8, true)
      const csize = dv.getUint32(off + 18, true)
      const nlen = dv.getUint16(off + 26, true)
      const xlen = dv.getUint16(off + 28, true)
      const name = new TextDecoder().decode(pptxBytes.subarray(off + 30, off + 30 + nlen))
      const dataStart = off + 30 + nlen + xlen
      const raw = pptxBytes.subarray(dataStart, dataStart + csize)
      if (name.endsWith('.xml') || name.endsWith('.rels')) {
        const plain = method === 8 ? zlib.inflateRawSync(raw) : raw
        entries.set(name, new TextDecoder().decode(plain))
      }
      off = dataStart + csize
    }
    const slideXml = entries.get('ppt/slides/slide1.xml') ?? ''
    const slideRels = entries.get('ppt/slides/_rels/slide1.xml.rels') ?? ''
    expect(slideRels).toContain('Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout"')
    expect(slideRels).toContain('Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"')
    expect(slideRels).toContain('Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image2.jpg"')
    expect(slideRels).toContain('relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"')
    expect(slideRels).not.toContain('Id="media/')
    expect(slideXml).not.toContain('</a:blip<a:stretch>')
    expect(slideXml).toContain('</a:blip><a:stretch>')
    expect(slideXml).toContain('<a:prstDash val="dash"/><a:round/></a:ln>')
    const rPrStart = slideXml.indexOf('<a:rPr ')
    const rPrEnd = slideXml.indexOf('</a:rPr>', rPrStart)
    const rPrSnippet = slideXml.slice(rPrStart, rPrEnd)
    expect(rPrSnippet.indexOf('<a:solidFill>')).toBeGreaterThan(-1)
    expect(rPrSnippet.indexOf('<a:latin ')).toBeGreaterThan(rPrSnippet.indexOf('<a:solidFill>'))

    // 3. SVG filter uses valid `kernelMatrix` (never `kernel=`) and supports warmth + duotone
    const defs: string[] = []
    let fid = 0
    const flt = svgImageFilterParts(
      { filter: 'sharpen', filterIntensity: 80, warmth: 25, duotone: { shadow: '#112233', highlight: '#FFEECC', intensity: 60 } },
      { nextId: (p) => `${p}${++fid}`, defs: (s) => defs.push(s) },
      { x: 0, y: 0, w: 100, h: 100 }
    )
    expect(flt.attr).toContain('filter="url(#')
    const defXml = defs.join('\n')
    expect(defXml).toContain('kernelMatrix=')
    expect(defXml).not.toContain(' kernel=')

    // 4. Lanczos-3 4x upscale + deterministic on-device enhanceRaster preserve alpha and boost contrast/clarity
    const srcW = 4
    const srcH = 4
    const srcBuf = new Uint8ClampedArray(srcW * srcH * 4)
    for (let y = 0; y < srcH; y++) {
      for (let x = 0; x < srcW; x++) {
        const i = (y * srcW + x) * 4
        const v = (x + y) % 2 === 0 ? 70 : 185
        srcBuf[i] = v
        srcBuf[i + 1] = v
        srcBuf[i + 2] = v
        srcBuf[i + 3] = x === 0 && y === 0 ? 0 : 255
      }
    }
    const up = lanczosUpscale({ data: srcBuf, width: srcW, height: srcH }, 4)
    expect(up.width).toBe(16)
    expect(up.height).toBe(16)
    const enh = enhanceRaster({ data: srcBuf, width: srcW, height: srcH })
    expect(enh.data[3]).toBe(0) // transparent pixel stays transparent
    expect(enh.data[4]).toBeGreaterThan(185) // bright pixel boosted by contrast/clarity
    expect(enh.data[8]).toBeLessThan(70) // dark pixel deepened cleanly
  })

  it('prevents Microsoft PowerPoint notes/font corruption, strict PDF JPEG/subset issues, and deduped media-upload 404s', async () => {
    const { presentationXml, notesMasterRelsXml, notesMasterXml, notesSlideXml, contentTypesXml } = await import('@/lib/pptx/parts')
    const { parseJpegInfo } = await import('@/lib/pdf/pdf-writer')
    const { uploadMediaFile, resolveUploadMime } = await import('@/lib/media/media-client')

    // 1. PowerPoint strict PresentationML schema compliance
    const pres = presentationXml(1920, 1278, 1, true, [
      { family: 'Plus Jakarta Sans', faces: { regular: 'rIdF1', bold: 'rIdF2', italic: 'rIdF3', bi: 'rIdF4' } },
    ])
    expect(pres).toContain('<p:boldItalic r:id="rIdF4"/>')
    expect(pres).not.toContain('<p:bi ')
    expect(pres).toContain('<p:notesMasterId r:id="rId3"/>')
    expect(pres).not.toMatch(/<p:notesMasterId\s+id="/)

    // Dedicated theme2.xml for notesMaster1 (PowerPoint rejects shared theme1.xml)
    const ct = contentTypesXml(['/ppt/slides/slide1.xml'], ['/ppt/notesSlides/notesSlide1.xml'], { fonts: 1, sounds: 0 })
    expect(ct).toContain('PartName="/ppt/theme/theme2.xml"')
    expect(notesMasterRelsXml()).toContain('Target="../theme/theme2.xml"')
    expect(notesMasterXml()).toContain('<p:ph type="sldImg"/>')
    expect(notesMasterXml()).toContain('<p:ph type="body" idx="1"/>')
    expect(notesSlideXml('Speaker note')).toContain('<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>')
    expect(notesSlideXml('Speaker note')).not.toContain('<a:lstStyle/><a:p/><a:p>')

    // 2. JPEG SOF parser identifies components & progressive flag for safe PDF passthrough
    const cmykJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x10, 0x00, 0x20, 0x04])
    const cmykInfo = parseJpegInfo(cmykJpeg)
    expect(cmykInfo).toEqual({ width: 32, height: 16, components: 4, precision: 8, progressive: false })

    // 3. uploadMediaFile honors server deduplicated id instead of deleted temp id
    const origFetch = globalThis.fetch
    try {
      const seenCalls: string[] = []
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = init?.method ?? 'GET'
        seenCalls.push(`${method} ${url}`)
        if (method === 'POST' && url === '/api/media') {
          return new Response(JSON.stringify({ id: 'temp_deleted_id', chunkSize: 3 * 1024 * 1024 }), { status: 201 })
        }
        if (method === 'PATCH' && url.startsWith('/api/media/temp_deleted_id')) {
          return new Response(JSON.stringify({ size: 4 }), { status: 200 })
        }
        if (method === 'PUT' && url === '/api/media/temp_deleted_id') {
          return new Response(JSON.stringify({ id: 'existing_kept_id', mime: 'image/png', deduplicated: true }), { status: 200 })
        }
        return new Response('unexpected', { status: 500 })
      }) as typeof fetch

      const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'logo.png', { type: '' })
      expect(resolveUploadMime(file)).toBe('image/png')
      expect(resolveUploadMime({ name: 'photo.jfif', type: '' })).toBe('image/jpeg')
      expect(resolveUploadMime({ name: 'banner.webp', type: '' })).toBe('image/webp')

      const handle = await uploadMediaFile(file)
      expect(handle.id).toBe('existing_kept_id')
      expect(handle.mime).toBe('image/png')
      expect(seenCalls).toHaveLength(3)
    } finally {
      globalThis.fetch = origFetch
    }
  })

  it('prevents Presentation and Split View/Edit regressions: hidden slides, editingMode swap, pausedPresentation preservation, undo pane isolation, swap/syncZoom/cross-tab transfer', async () => {
    const { getVisibleSlides, rawToVisibleSlideIndex } = await import('@/naixte/presenter-sync')

    // 1. Hidden-slide mapping helper stays consistent across Presenter Console, Audience, and Live Dock
    const deckPages: PageData[] = [
      { id: 'p0', background: { type: 'solid', color: '#FFFFFF' }, elements: [], hidden: true },
      { id: 'p1', background: { type: 'solid', color: '#FFFFFF' }, elements: [createTextElement({ text: 'Slide 2' })] },
      { id: 'p2', background: { type: 'solid', color: '#FFFFFF' }, elements: [createTextElement({ text: 'Slide 3' })] },
    ]
    const vis = getVisibleSlides(deckPages)
    expect(vis.pages.map((p) => p.id)).toEqual(['p1', 'p2'])
    expect(vis.origIndices).toEqual([1, 2])
    expect(rawToVisibleSlideIndex(vis.origIndices, 0)).toBe(0)
    expect(rawToVisibleSlideIndex(vis.origIndices, 2)).toBe(1)

    // 2. Split View: switchActivePane restores editingMode properly between read-only and editable docs
    const store = useEditorStore.getState()
    const customBrand = { ...store.brand, colors: ['#C81022', '#1F2937'] }
    store.setBrand(customBrand)
    const nowIso = new Date().toISOString()
    store.loadDesign({
      id: 'deck-a',
      name: 'Deck A (Read-only)',
      width: 1920,
      height: 1080,
      readOnly: true,
      thumbnail: null,
      source: 'blank',
      createdAt: nowIso,
      updatedAt: nowIso,
      pages: [
        { id: 'a1', background: { type: 'solid', color: '#FFFFFF' }, elements: [createTextElement({ text: 'A1' })] },
        { id: 'a2', background: { type: 'solid', color: '#FFFFFF' }, elements: [] },
      ],
    })
    expect(useEditorStore.getState().editingMode).toBe('viewing')
    useEditorStore.getState().toggleSplitView()
    useEditorStore.getState().setStandbyDoc(
      {
        id: 'deck-b',
        name: 'Deck B (Editable)',
        width: 1920,
        height: 1080,
        readOnly: false,
        thumbnail: null,
        source: 'blank',
        createdAt: nowIso,
        updatedAt: nowIso,
        pages: [{ id: 'b1', background: { type: 'solid', color: '#FFFFFF' }, elements: [] }],
      },
      0
    )
    // Brand Kit preserved on standbyDoc (never wiped to DEFAULT_BRAND)
    expect(useEditorStore.getState().standbyDoc?.brand.colors[0]).toBe('#C81022')

    // Switching to editable Tab 2 must restore editingMode === 'editing'
    useEditorStore.getState().switchActivePane(2)
    expect(useEditorStore.getState().designId).toBe('deck-b')
    expect(useEditorStore.getState().readOnly).toBe(false)
    expect(useEditorStore.getState().editingMode).toBe('editing')

    // Switching back to read-only Tab 1 must restore editingMode === 'viewing'
    useEditorStore.getState().switchActivePane(1)
    expect(useEditorStore.getState().designId).toBe('deck-a')
    expect(useEditorStore.getState().readOnly).toBe(true)
    expect(useEditorStore.getState().editingMode).toBe('viewing')

    // 3. Cross-file transferSelectionToOtherPane clones selected element into standby editable doc
    const a1El = useEditorStore.getState().pages[0].elements[0]
    useEditorStore.getState().setSelection([a1El.id])
    const transferred = useEditorStore.getState().transferSelectionToOtherPane()
    expect(transferred).toBe(1)
    expect(useEditorStore.getState().standbyDoc?.pages[0].elements).toHaveLength(1)
    expect(useEditorStore.getState().standbyDoc?.dirty).toBe(true)

    // 4. pausePresentationToEdit automatically closes Split View and locks Split View while editing in presentation mode
    useEditorStore.getState().pausePresentationToEdit({
      index: 0,
      editPageIndex: 1,
      step: 0,
      startedAt: 123456,
      liveSync: true,
      audienceOpen: true,
      blankMode: 'frozen',
    })
    expect(useEditorStore.getState().splitView).toBe(false)
    expect(useEditorStore.getState().currentPage).toBe(1)
    expect(useEditorStore.getState().pausedPresentation?.designId).toBe('deck-a')
    expect(useEditorStore.getState().pausedPresentation?.index).toBe(0)
    expect(useEditorStore.getState().pausedPresentation?.blankMode).toBe('frozen')
    // Split View cannot be enabled while Left Presenter Control + Right Editor is active
    useEditorStore.getState().toggleSplitView()
    useEditorStore.getState().openSameDesignSplit(0)
    expect(useEditorStore.getState().splitView).toBe(false)

    // 5. Same-File Split: undo preserves Tab 2 slide index (doesn't collapse onto Tab 1) + swap + syncZoom
    useEditorStore.getState().endPresentationSession()
    useEditorStore.getState().loadDesign({
      id: 'deck-same',
      name: 'Same File Split',
      width: 1920,
      height: 1080,
      readOnly: false,
      thumbnail: null,
      source: 'blank',
      createdAt: nowIso,
      updatedAt: nowIso,
      pages: [
        { id: 's1', background: { type: 'solid', color: '#FFFFFF' }, elements: [] },
        { id: 's2', background: { type: 'solid', color: '#FFFFFF' }, elements: [] },
      ],
    })
    useEditorStore.getState().openSameDesignSplit(1) // Tab 1 = Slide 0, Tab 2 = Slide 1
    useEditorStore.getState().addElement(createTextElement({ text: 'On Slide 1' }))
    useEditorStore.getState().switchActivePane(2)
    expect(useEditorStore.getState().currentPage).toBe(1)
    useEditorStore.getState().undo()
    // Tab 2 stays on Slide 2 (index 1) instead of jumping onto Tab 1's Slide 1!
    expect(useEditorStore.getState().currentPage).toBe(1)
    expect(useEditorStore.getState().panePages[1]).toBe(0)
    expect(useEditorStore.getState().panePages[2]).toBe(1)

    // Swap panes & sync split zoom
    useEditorStore.getState().swapSplitPanes()
    expect(useEditorStore.getState().panePages[1]).toBe(1)
    expect(useEditorStore.getState().panePages[2]).toBe(0)
    useEditorStore.getState().toggleSyncSplitZoom()
    useEditorStore.getState().setZoomForPane(1, 0.75)
    expect(useEditorStore.getState().paneZooms).toEqual({ 1: 0.75, 2: 0.75 })
  })

  it('drives PowerPoint-style direct main-canvas animation playback (element-only, page simulation, and all-pages simulation)', () => {
    const store = useEditorStore.getState()
    const nowIso = new Date().toISOString()
    store.loadDesign({
      id: 'deck-anim',
      name: 'Direct Anim Deck',
      width: 1920,
      height: 1080,
      readOnly: false,
      thumbnail: null,
      source: 'blank',
      createdAt: nowIso,
      updatedAt: nowIso,
      pages: [
        { id: 'a1', background: { type: 'solid', color: '#FFFFFF' }, elements: [createTextElement({ id: 'el-1', text: 'Slide 1' })] },
        { id: 'a2', background: { type: 'solid', color: '#FFFFFF' }, elements: [createTextElement({ id: 'el-2', text: 'Slide 2' })] },
        { id: 'a3', background: { type: 'solid', color: '#FFFFFF' }, elements: [createTextElement({ id: 'el-3', text: 'Slide 3' })] },
      ],
    })

    expect(useEditorStore.getState().canvasAnimPlayback).toBeNull()

    // 1. Element-only live playback targets ONLY selected element IDs
    useEditorStore.getState().playElementAnimation(['el-1'])
    const elemPlay = useEditorStore.getState().canvasAnimPlayback
    expect(elemPlay?.mode).toBe('elements')
    if (elemPlay?.mode === 'elements') expect(elemPlay.elementIds).toEqual(['el-1'])

    // 2. View Page Animasi runs current page simulation
    useEditorStore.getState().playPageAnimation({ withTransition: true })
    const pagePlay = useEditorStore.getState().canvasAnimPlayback
    expect(pagePlay?.mode).toBe('page')
    if (pagePlay?.mode === 'page') expect(pagePlay.withTransition).toBe(true)

    // 3. All-pages simulation starts from Slide 1, advances through deck, and stops past end
    useEditorStore.getState().setCurrentPage(2)
    useEditorStore.getState().playAllPagesAnimation(0)
    expect(useEditorStore.getState().currentPage).toBe(0)
    expect(useEditorStore.getState().canvasAnimPlayback?.mode).toBe('all-pages')

    useEditorStore.getState().advanceAllPagesAnimation(1)
    expect(useEditorStore.getState().currentPage).toBe(1)
    useEditorStore.getState().advanceAllPagesAnimation(2)
    expect(useEditorStore.getState().currentPage).toBe(2)
    // Advancing past final slide cleanly terminates simulation
    useEditorStore.getState().advanceAllPagesAnimation(3)
    expect(useEditorStore.getState().canvasAnimPlayback).toBeNull()

    // 4. Opening fullscreen preview or stopCanvasAnimation clears active playback
    useEditorStore.getState().playPageAnimation()
    useEditorStore.getState().setPreviewOpen(true)
    expect(useEditorStore.getState().canvasAnimPlayback).toBeNull()
  })
})
