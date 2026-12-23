import { describe, expect, it, beforeEach } from 'vitest'
import {
  applyBatchStyleToElement,
  applyImageStyle,
  applyShapePowerClip,
  buildQuickInsertElements,
  cloneElementFresh,
  computeFullResCropGeometry,
  computePowerClipImageRect,
  computePowerClipTransformPatch,
  computeSpacingBadges,
  computeTidyUpPatches,
  extractDocumentColors,
  extractGroupColors,
  filterLayersByQuery,
  findOverlappingLayers,
  findTextInPages,
  isPowerClipShape,
  movePageInList,
  normalizeFlippedTransformBox,
  QUICK_INSERT_ITEMS,
  reorderElementsArray,
  replaceColorInGroup,
  replaceColorInPages,
  replaceTextInPages,
  updateGroupChildInElements,
  updatePageMeta,
} from './canva-power-ops'
import {
  createChartElement,
  createGroupElement,
  createImageElement,
  createLineElement,
  createPage,
  createShapeElement,
  createTableElement,
  createTextElement,
  type GroupElement,
  type ImageElement,
  type PageData,
  type ShapeElement,
  type TextElement,
} from './types'
import { chartPrimitives } from './chart-geometry'
import { exportPageToSVG } from './svg-export'
import { useEditorStore } from '@/store/editor-store'
import { buildNaixteTools } from '@/naixte/mcp/tools'

function samplePages(): PageData[] {
  const p1 = createPage({ type: 'solid', color: '#FFFFFF' })
  p1.id = 'p1'
  p1.elements = [
    createTextElement({ id: 't1', x: 40, y: 40, width: 300, height: 40, text: 'PT Alpha 2025 Report', fill: '#1D4ED8' }),
    createShapeElement('rect', {
      id: 's1',
      x: 40,
      y: 120,
      width: 200,
      height: 100,
      fill: '#1D4ED8',
      text: 'Alpha Target',
    }),
    createLineElement({ id: 'l1', x: 240, y: 170, dx: 120, dy: 0, width: 120, height: 10, stroke: '#1D4ED8', label: 'Alpha Flow' }),
    createGroupElement([
      createTextElement({ id: 'gt1', x: 400, y: 120, width: 160, height: 32, text: 'Alpha Group Note', fill: '#1D4ED8' }),
      createShapeElement('rect', { id: 'gs1', x: 400, y: 160, width: 160, height: 60, fill: '#FACC15' }),
    ]),
  ]
  p1.elements[3].id = 'g1'

  const p2 = createPage({ type: 'solid', color: '#1D4ED8' })
  p2.id = 'p2'
  const tbl = createTableElement({ rows: 2, cols: 2, id: 'tb1', x: 50, y: 50, width: 300, height: 120 })
  tbl.cells[0].text = 'Alpha Metric'
  p2.elements = [
    tbl,
    createImageElement('/spine.png', 600, 200, { id: 'im1', x: 50, y: 220, width: 400, height: 120 }),
  ]
  return [p1, p2]
}

describe('canva-power-ops — 10 Canva-parity features (shared engine)', () => {
  it('1. movePageInList reorders slides cleanly without mutating input', () => {
    const pages = samplePages()
    const moved = movePageInList(pages, 0, 1)
    expect(moved.map((p) => p.id)).toEqual(['p2', 'p1'])
    expect(pages.map((p) => p.id)).toEqual(['p1', 'p2'])
  })

  it('2. findTextInPages & replaceTextInPages cover text, shape, line label, table cell & group children', () => {
    const pages = samplePages()
    const hits = findTextInPages(pages, 'alpha')
    expect(hits.length).toBe(5)
    const res = replaceTextInPages(pages, 'Alpha', 'Beta')
    expect(res.replacements).toBe(5)
    expect(res.pagesChanged).toEqual([0, 1])
    expect((res.pages[0].elements[0] as TextElement).text).toBe('PT Beta 2025 Report')
    expect((res.pages[0].elements[1] as ShapeElement).text).toBe('Beta Target')
    expect(((res.pages[0].elements[3] as GroupElement).children[0] as TextElement).text).toBe('Beta Group Note')
    const afterHits = findTextInPages(res.pages, 'Alpha')
    expect(afterHits.length).toBe(0)
  })

  it('3. extractDocumentColors & replaceColorInPages ("Change All") work across elements and backgrounds', () => {
    const pages = samplePages()
    const colors = extractDocumentColors(pages)
    expect(colors[0].color).toBe('#1D4ED8')
    expect(colors[0].count).toBeGreaterThanOrEqual(5)

    const swapped = replaceColorInPages(pages, '#1d4ed8', '#7630d7')
    expect(swapped.changes).toBeGreaterThanOrEqual(5)
    expect((swapped.pages[0].elements[0] as TextElement).fill).toBe('#7630D7')
    expect(swapped.pages[1].background).toEqual({ type: 'solid', color: '#7630D7' })
  })

  it('4. applyBatchStyleToElement patches text, shape, line, image & group children intelligently', () => {
    const t = createTextElement({ text: 'Hi', fill: '#000000', fontSize: 16 })
    const styledT = applyBatchStyleToElement(t, { color: '#02C0CC', fontFamily: 'Poppins', fontSize: 28, bold: true, opacity: 0.7 }) as TextElement
    expect(styledT).toMatchObject({ fill: '#02C0CC', fontFamily: 'Poppins', fontSize: 28, bold: true, opacity: 0.7 })

    const im = createImageElement('/a.png', 100, 100)
    const styledIm = applyBatchStyleToElement(im, { color: '#FF0000', strokeColor: '#FFFFFF', strokeWidth: 4, cornerRadius: 12 }) as ImageElement
    expect(styledIm).toMatchObject({ tintColor: '#FF0000', borderColor: '#FFFFFF', borderWidth: 4, radius: 12 })
  })

  it('5. buildQuickInsertElements builds all 18 presets cleanly', () => {
    expect(QUICK_INSERT_ITEMS.length).toBe(18)
    for (const item of QUICK_INSERT_ITEMS) {
      const created = buildQuickInsertElements(item.id, 1280, 720)
      expect(created.length).toBeGreaterThanOrEqual(1)
    }
  })

  it('6. findOverlappingLayers, filterLayersByQuery & reorderElementsArray operate cleanly', () => {
    const a = createShapeElement('rect', { id: 'a', name: 'Hero Card', x: 0, y: 0, width: 100, height: 100 })
    const b = createShapeElement('rect', { id: 'b', name: 'Overlap Badge', x: 50, y: 50, width: 80, height: 80 })
    const c = createShapeElement('rect', { id: 'c', name: 'Far Footer', x: 500, y: 500, width: 80, height: 80 })
    const overlapping = findOverlappingLayers([a, b, c], 'a')
    expect(overlapping.map((e) => e.id)).toEqual(['b', 'a'])
    expect(filterLayersByQuery([a, b, c], 'hero').map((e) => e.id)).toEqual(['a'])
    expect(reorderElementsArray([a, b, c], 'a', 2).map((e) => e.id)).toEqual(['b', 'c', 'a'])
  })

  it('7. computeTidyUpPatches aligns & spaces rows/columns/grids + computeSpacingBadges reports exact gaps', () => {
    const cards = [
      createShapeElement('rect', { id: 'c1', x: 100, y: 200, width: 100, height: 80 }),
      createShapeElement('rect', { id: 'c2', x: 260, y: 215, width: 100, height: 80 }),
      createShapeElement('rect', { id: 'c3', x: 500, y: 195, width: 100, height: 80 }),
    ]
    const patches = computeTidyUpPatches(cards, { mode: 'row' })
    expect(patches.length).toBe(3)
    // All aligned to identical vertical center
    expect(patches[0].y).toBe(patches[1].y)
    expect(patches[1].y).toBe(patches[2].y)
    // Equal horizontal gaps between c1->c2 and c2->c3
    const gap1 = patches[1].x - (patches[0].x + 100)
    const gap2 = patches[2].x - (patches[1].x + 100)
    expect(Math.abs(gap1 - gap2)).toBeLessThanOrEqual(1)

    const badges = computeSpacingBadges(
      { x: 224, y: 200, width: 100, height: 80 },
      [{ x: 100, y: 200, width: 100, height: 80 }]
    )
    expect(badges).toHaveLength(1)
    expect(badges[0]).toMatchObject({ axis: 'x', distance: 24 })
  })

  it('8. updateGroupChildInElements edits & deletes a child inside a Group without ungrouping', () => {
    const pages = samplePages()
    const edited = updateGroupChildInElements(pages[0].elements, 'g1', { childId: 'gt1' }, { text: 'Updated Inside Group', fill: '#02C0CC' })
    expect(edited.updated).toBe(true)
    const grp = edited.elements.find((e) => e.id === 'g1') as GroupElement
    expect((grp.children[0] as TextElement).text).toBe('Updated Inside Group')
    expect((grp.children[0] as TextElement).fill).toBe('#02C0CC')

    const removed = updateGroupChildInElements(edited.elements, 'g1', { childId: 'gt1' }, null)
    const grp2 = removed.elements.find((e) => e.id === 'g1') as GroupElement
    expect(grp2.children).toHaveLength(1)
  })

  it('9. applyImageStyle applies flip, radius, border, tint & shadow cleanly', () => {
    const im = createImageElement('/photo.png', 800, 600)
    const next = applyImageStyle(im, {
      flipH: true,
      flipV: false,
      radius: 24,
      borderColor: '#02C0CC',
      borderWidth: 6,
      tintColor: '#7630D7',
      tintOpacity: 0.4,
      shadow: { enabled: true, color: '#000000', blur: 16, offsetX: 0, offsetY: 6 },
    })
    expect(next).toMatchObject({
      flipH: true,
      flipV: false,
      radius: 24,
      borderColor: '#02C0CC',
      borderWidth: 6,
      tintColor: '#7630D7',
      tintOpacity: 0.4,
      shadow: { enabled: true, color: '#000000', blur: 16, offsetX: 0, offsetY: 6 },
    })
  })

  it('10. updatePageMeta & cloneElementFresh handle Page Title, Lock Page & Alt+Drag clone', () => {
    const pages = samplePages()
    const titled = updatePageMeta(pages, 0, { title: 'Executive Cover', locked: true })
    expect(titled[0].title).toBe('Executive Cover')
    expect(titled[0].locked).toBe(true)

    const cloned = cloneElementFresh(pages[0].elements[3], 20, 20) as GroupElement
    expect(cloned.id).not.toBe('g1')
    expect(cloned.children[0].id).not.toBe('gt1')
  })
})

describe('Dual-Track parity — Store actions & MCP tool registration', () => {
  beforeEach(() => {
    const pages = samplePages()
    useEditorStore.getState().loadDesign({
      id: 'd-test',
      name: 'Power Ops Test',
      width: 1280,
      height: 720,
      pages,
      thumbnail: null,
      source: 'user',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
  })

  it('editor-store wires reorderPage, setPageTitle, setPageLocked, replaceTextMatches, replaceColorEverywhere, batchStyleSelection, tidyUpSelection & updateGroupChild', () => {
    const s = useEditorStore.getState()
    s.setPageTitle(0, 'Cover 5M')
    s.setPageLocked(1, true)
    expect(useEditorStore.getState().pages[0].title).toBe('Cover 5M')
    expect(useEditorStore.getState().pages[1].locked).toBe(true)

    s.reorderPage(0, 1)
    expect(useEditorStore.getState().pages[1].title).toBe('Cover 5M')
    expect(useEditorStore.getState().currentPage).toBe(1)

    const replacedCount = s.replaceTextMatches('Alpha', 'Gamma')
    expect(replacedCount).toBe(5)

    const colorChanges = s.replaceColorEverywhere('#1D4ED8', '#02C0CC', 'all')
    expect(colorChanges).toBeGreaterThanOrEqual(5)

    s.updateGroupChild('g1', 'gt1', { text: 'Direct Edit' })
    const grp = useEditorStore.getState().pages[1].elements.find((e) => e.id === 'g1') as GroupElement
    expect((grp.children[0] as TextElement).text).toBe('Direct Edit')
  })

  it('Track 1 MCP server registers all new Canva-parity & AI Deck Assist tools (35 total)', () => {
    const tools = buildNaixteTools()
    const names = tools.map((t) => t.name)
    expect(names).toContain('naixte_find_replace_text')
    expect(names).toContain('naixte_color_ops')
    expect(names).toContain('naixte_power_edit')
    expect(names).toContain('naixte_deck_manage')
    expect(names).toContain('naixte_import_pdf')
    expect(names).toContain('naixte_repair_imported_deck')
    expect(names).toContain('naixte_ai_deck_assist')
    expect(tools.length).toBe(35)
    const powerEdit = tools.find((t) => t.name === 'naixte_power_edit')
    const schemaJson = JSON.stringify(powerEdit?.inputSchema ?? {})
    expect(schemaJson).toContain('powerclip_shape')
    expect(schemaJson).toContain('flip_h')
    expect(schemaJson).toContain('crop_image')
    expect(schemaJson).toContain('update_chart')
    expect(schemaJson).toContain('align_elements')
    expect(schemaJson).toContain('distribute_elements')
    expect(schemaJson).toContain('group_elements')
    expect(schemaJson).toContain('ungroup_elements')
  })
})

describe('5-Feature Batch (Interactive Charts, CorelDRAW PowerClip, Direct Group Edit, No-Fill Transparent, Full-Res Crop)', () => {
  beforeEach(() => {
    const pages = samplePages()
    useEditorStore.getState().loadDesign({
      id: 'd-test-5',
      name: '5 Features Test',
      width: 1280,
      height: 720,
      pages,
      thumbnail: null,
      source: 'user',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })
  })

  it('1. Interactive Canva donut charts emit hover tooltip metadata & per-slice colors', () => {
    const donut = createChartElement('donut', {
      labels: ['Tercapai', 'Sisa'],
      series: [{ name: 'CFO', color: '#2F8F63', values: [50, 50] }],
      sliceColors: ['#D49B27', '#F25C54'],
      interactiveTooltip: true,
    })
    const prims = chartPrimitives(donut)
    const arcs = prims.filter((p) => p.kind === 'arc')
    expect(arcs).toHaveLength(2)
    expect(arcs[0].fill).toBe('#D49B27')
    expect(arcs[1].fill).toBe('#F25C54')
    expect(arcs[0].tooltip?.label).toBe('Tercapai')
    expect(arcs[0].tooltip?.valueText).toContain('50%')
    expect(arcs[1].tooltip?.label).toBe('Sisa')
    expect(arcs[1].tooltip?.valueText).toContain('50%')
  })

  it('2. CorelDRAW PowerClip clips image inside shapes, computes cover/pan/zoom rect, and exports <clipPath> in SVG', () => {
    const star = createShapeElement('star', { id: 'st1', x: 100, y: 100, width: 300, height: 300 })
    expect(isPowerClipShape(star)).toBe(true)

    const clipped = applyShapePowerClip(star, {
      src: 'data:image/png;base64,iVBORw0KGgo=',
      naturalWidth: 1600,
      naturalHeight: 900,
      offsetX: 25,
      offsetY: -15,
      scale: 1.5,
    })
    expect(clipped.imageFill?.scale).toBe(1.5)
    expect(clipped.imageFill?.offsetX).toBe(25)

    const rect = computePowerClipImageRect(300, 300, clipped.imageFill!)
    expect(rect.width).toBeGreaterThan(300)
    expect(rect.height).toBeCloseTo(450, 1)

    const pg = createPage({ type: 'solid', color: '#FFFFFF' })
    pg.elements = [clipped]
    const svg = exportPageToSVG(pg, 1280, 720)
    expect(svg).toMatch(/<clipPath id="pclip\d+">/)
    expect(svg).toMatch(/clip-path="url\(#pclip\d+\)"/)

    const cleared = applyShapePowerClip(clipped, null)
    expect(cleared.imageFill).toBeNull()
  })

  it('3. Direct Group editing: extractGroupColors & replaceColorInGroup edit colors inside Group without ungrouping', () => {
    const grp = createGroupElement([
      createShapeElement('rect', { id: 'c1', x: 0, y: 0, width: 100, height: 100, fill: '#E11D48' }),
      createTextElement({ id: 'c2', x: 10, y: 10, width: 80, height: 30, text: 'KPI', fill: '#E11D48' }),
    ])
    expect(extractGroupColors(grp)).toContain('#E11D48')
    const recolored = replaceColorInGroup(grp, '#E11D48', '#02C0CC')
    expect((recolored.children[0] as ShapeElement).fill).toBe('#02C0CC')
    expect((recolored.children[1] as TextElement).fill).toBe('#02C0CC')
  })

  it('4. No-Fill / Transparent color is supported across replaceColorInPages and replaceColorInGroup', () => {
    const pages = samplePages()
    const res = replaceColorInPages(pages, '#1D4ED8', 'transparent')
    expect(res.changes).toBeGreaterThanOrEqual(4)
    expect((res.pages[0].elements[1] as ShapeElement).fill).toBe('transparent')

    const grp = createGroupElement([
      createShapeElement('rect', { id: 'c1', x: 0, y: 0, width: 100, height: 100, fill: '#FACC15' }),
    ])
    const transparentGrp = replaceColorInGroup(grp, '#FACC15', 'transparent')
    expect((transparentGrp.children[0] as ShapeElement).fill).toBe('transparent')
  })

  it('5. Full-Resolution Crop upscales tiny 300×169 SVG to crisp high-DPI and keeps exact on-canvas proportion', () => {
    const svgEl = createImageElement('data:image/svg+xml;utf8,<svg/>', 300, 169, {
      x: 100,
      y: 50,
      width: 900,
      height: 507,
    })
    const geom = computeFullResCropGeometry(svgEl, 300, 169, { fx: 0.25, fy: 0.1, fw: 0.5, fh: 0.8 })
    expect(geom.renderSrcW).toBeGreaterThanOrEqual(1600)
    expect(geom.cropW).toBeGreaterThanOrEqual(800)
    expect(geom.cropH).toBeGreaterThanOrEqual(700)
    expect(geom.nextWidth).toBe(450)
    expect(geom.nextHeight).toBe(406)
    expect(geom.nextX).toBe(325)
    expect(geom.nextY).toBe(101)
  })

  it('Store PowerClip auto-clips added image when powerClipShapeId is active', () => {
    const s = useEditorStore.getState()
    s.setPowerClipShapeId('s1')
    const img = createImageElement('data:image/png;base64,iVBORw0KGgo=', 1200, 800)
    s.addElement(img)
    const updated = useEditorStore.getState().pages[0].elements.find((e) => e.id === 's1') as ShapeElement
    expect(updated.imageFill?.src).toBe('data:image/png;base64,iVBORw0KGgo=')
    expect(updated.imageFill?.naturalWidth).toBe(1200)
    expect(useEditorStore.getState().pages[0].elements.some((e) => e.id === img.id)).toBe(false)
  })

  it('CorelDRAW drag-across mirror normalizes flipped boxes (0° & rotated) + PowerClip resize/mirror/SVG export', () => {
    // Unrotated image at x=100, w=200 dragged right→left past x=100 to [-50, 100] (rawScaleX=-0.75)
    const norm0 = normalizeFlippedTransformBox({
      x: 100,
      y: 50,
      width: 200,
      height: 100,
      rawScaleX: -0.75,
      rawScaleY: 1,
      rotationDeg: 0,
    })
    expect(norm0.flippedH).toBe(true)
    expect(norm0.flippedV).toBe(false)
    expect(norm0.x).toBeCloseTo(-50, 5)
    expect(norm0.width).toBeCloseTo(150, 5)

    // Left handle dragged right past right edge (x=300) to [300, 450] (node.x=450, rawScaleX=-0.75)
    const normLR = normalizeFlippedTransformBox({
      x: 450,
      y: 50,
      width: 200,
      height: 100,
      rawScaleX: -0.75,
      rawScaleY: 1,
      rotationDeg: 0,
    })
    expect(normLR.flippedH).toBe(true)
    expect(normLR.x).toBeCloseTo(300, 5)
    expect(normLR.width).toBeCloseTo(150, 5)

    // PowerClip inner transform commit: enlarge 1.6x + mirror H (drag right→left) + rotate 15°
    const circle = createShapeElement('ellipse', { id: 'c-pc', x: 50, y: 50, width: 300, height: 300 })
    const initial = applyShapePowerClip(circle, {
      src: 'data:image/png;base64,iVBORw0KGgo=',
      naturalWidth: 1200,
      naturalHeight: 800,
      offsetX: 0,
      offsetY: 0,
      scale: 1,
    })
    const curRect = computePowerClipImageRect(300, 300, initial.imageFill!)
    const patch = computePowerClipTransformPatch({
      shapeW: 300,
      shapeH: 300,
      fill: initial.imageFill!,
      currentRect: { width: curRect.width, height: curRect.height },
      centerX: 180,
      centerY: 140,
      rawScaleX: -1.6,
      rawScaleY: 1.6,
      rotationDeg: 15,
    })
    expect(patch.flipH).toBe(true)
    expect(patch.flipV).toBe(false)
    expect(patch.scale).toBeCloseTo(1.6, 2)
    expect(patch.offsetX).toBe(30)
    expect(patch.offsetY).toBe(-10)
    expect(patch.rotation).toBe(15)

    const transformed = applyShapePowerClip(initial, patch)
    const pg = createPage({ type: 'solid', color: '#FFFFFF' })
    pg.elements = [transformed]
    const svg = exportPageToSVG(pg, 1280, 720)
    expect(svg).toContain('scale(-1 1)')
    expect(svg).toContain('rotate(15 ')
  })
})
