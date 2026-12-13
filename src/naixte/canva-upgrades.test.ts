import { describe, expect, it, beforeEach } from 'vitest'
import { exportPageToSVG } from '@/lib/svg-export'
import { exportDesignToPdf } from '@/lib/pdf-export'
import {
  createShapeElement,
  createStrokeElement,
  createTextElement,
  type PageData,
  type ShapeElement,
  type TextElement,
} from '@/lib/types'
import { useEditorStore } from '@/store/editor-store'
import { addPhotoGrid, PHOTO_GRID_PRESETS } from '@/components/editor/add-element'
import { parsePageRange } from '@/components/editor/ExportDialog'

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
})
