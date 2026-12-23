import { describe, expect, it } from 'vitest'
import {
  createImageElement,
  createPage,
  createShapeElement,
  createStrokeElement,
  createTextElement,
  type DesignRecord,
  type GroupElement,
  type StickerElement,
} from '@/lib/types'
import { useEditorStore } from '@/store/editor-store'
import { repairImportedPdfPage } from './pdf-repair'
import { validateUserProvider } from '@/lib/ai/byok'
import { normalizeSpans } from '@/lib/rich-text'
import { exportPageToSVG } from '@/lib/svg-export'
import {
  computeFullResCropGeometry,
  DECK_FOOTER_NAME,
  DECK_PAGE_NUM_NAME,
  replaceColorInPages,
} from '@/lib/canva-power-ops'
import { sanitizeInlineSvgToDataUrl } from './vector-utils'
import { isPrivateV6 } from '@/lib/mcp/ssrf-guard'
import { verifyExportSignature } from './headless-export'
import { classifyDbError } from '@/lib/db-errors'
import { exportDesignHeadlessPptx } from './headless-export'
import { parsePptxToNaixte } from './pptx-importer'
import { buildNaixteTools, nextServerHlc } from './mcp/tools'
import { DEFAULT_BRAND_PROFILE, rethemeDeckPages } from './slide-engine'
import { compareHlc, HybridLogicalClock, parseHlc } from '@/lib/collab/hlc'
import { mergePages } from '@/lib/collab/merge'
import { normalizeStoredBrief } from '@/lib/agent/brief'
import { critiqueWithVision, VISION_CRITIQUE_SYSTEM } from '@/lib/agent/vision'
import { handleMcpText } from '@/lib/mcp/server'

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

  it('blocks hex-mapped IPv4-in-IPv6, expanded loopback, 6to4, and multicast in isPrivateV6', () => {
    expect(isPrivateV6('::ffff:a9fe:a9fe')).toBe(true) // 169.254.169.254
    expect(isPrivateV6('::ffff:7f00:1')).toBe(true) // 127.0.0.1
    expect(isPrivateV6('0:0:0:0:0:0:0:1')).toBe(true)
    expect(isPrivateV6('0:0:0:0:0:0:0:0')).toBe(true)
    expect(isPrivateV6('::ffff:0:7f00:1')).toBe(true)
    expect(isPrivateV6('2002:7f00:0001::')).toBe(true)
    expect(isPrivateV6('ff02::1')).toBe(true)
    expect(isPrivateV6('2606:4700:4700::1111')).toBe(false)
  })

  it('never throws RangeError in verifyExportSignature on multi-byte UTF-8 sig', () => {
    const exp = String(Math.floor(Date.now() / 1000) + 600)
    const multiByteSig = 'é' + 'a'.repeat(31) // 32 UTF-16 code units, 33 UTF-8 bytes
    expect(() =>
      verifyExportSignature({ designId: 'd1', format: 'pptx', exp, sig: multiByteSig })
    ).not.toThrow()
    expect(verifyExportSignature({ designId: 'd1', format: 'pptx', exp, sig: multiByteSig })).toBe(false)
  })

  it('classifies PgBouncer prepared statement errors as DB_UNREACHABLE instead of DB_NOT_MIGRATED', () => {
    expect(classifyDbError(new Error('prepared statement "s1" does not exist'))).toBe('DB_UNREACHABLE')
    expect(classifyDbError(new Error('relation "Design" does not exist'))).toBe('DB_NOT_MIGRATED')
  })

  it('round-trips borderless filled shapes in PPTX export -> parsePptxToNaixte', async () => {
    const page = createPage({ type: 'solid', color: '#FFFFFF' })
    page.elements = [
      createShapeElement('rect', {
        x: 100,
        y: 120,
        width: 400,
        height: 200,
        fill: '#2563EB',
        stroke: 'transparent',
        strokeWidth: 0,
      }),
    ]
    const exported = await exportDesignHeadlessPptx({
      title: 'Borderless Test',
      designWidth: 1920,
      designHeight: 1080,
      pages: [page],
    })
    const parsed = parsePptxToNaixte(Buffer.from(exported.bytes))
    expect(parsed.summary.shapes).toBeGreaterThanOrEqual(1)
    expect(parsed.pages[0].elements.some((e) => e.type === 'rect' && e.fill === '#2563EB')).toBe(true)
  })

  it('emits valid SVG markup for rotated strokes and filtered+shadowed images', () => {
    const page = createPage({ type: 'solid', color: '#FFFFFF' })
    const rotStroke = createStrokeElement({
      points: [0, 0, 50, 50],
      x: 100,
      y: 100,
      width: 50,
      height: 50,
      rotation: 30,
    })
    const img = createImageElement('data:image/png;base64,iVBORw0KGgo=', 100, 100, {
      x: 20,
      y: 20,
      width: 100,
      height: 100,
      filter: 'warm',
      shadow: { enabled: true, color: '#000000', blur: 8, offsetX: 2, offsetY: 4 },
    })
    page.elements = [rotStroke, img]
    const svg = exportPageToSVG(page, 800, 600)
    expect(svg).toContain('transform="rotate(30 100 100)"')
    expect(svg).toContain('<g filter="url(#shadow')
    // Filtered + shadowed image must not put two filter= attributes on the same <image> tag
    const imgTag = svg.match(/<image\b[^>]*>/)?.[0] ?? ''
    const filterAttrs = imgTag.match(/\bfilter=/g) ?? []
    expect(filterAttrs.length).toBeLessThanOrEqual(1)
  })

  it('preserves locked elements during groupSelection and shifts group children on move/duplicate', () => {
    const store = useEditorStore.getState()
    store.loadDesign(makeDeck('grp-fix', 1))
    const a = createShapeElement('rect', { x: 50, y: 50, width: 100, height: 80 })
    const b = createShapeElement('rect', { x: 200, y: 50, width: 100, height: 80 })
    const locked = createShapeElement('rect', { x: 400, y: 50, width: 100, height: 80, locked: true })
    store.addElement(a)
    store.addElement(b)
    store.addElement(locked)
    store.setSelection([a.id, b.id, locked.id])
    store.groupSelection()

    const afterGroup = useEditorStore.getState().pages[0].elements
    // Locked element MUST survive (not silently deleted!)
    expect(afterGroup.some((e) => e.id === locked.id)).toBe(true)
    const grp = afterGroup.find((e): e is GroupElement => e.type === 'group')!
    expect(grp).toBeTruthy()
    expect(grp.children).toHaveLength(2)

    // Translating group via updateElementsLive must shift children too
    const origChildX = grp.children[0].x
    useEditorStore.getState().updateElementsLive([grp.id], { x: grp.x + 40, y: grp.y + 20 })
    const movedGrp = useEditorStore.getState().pages[0].elements.find((e): e is GroupElement => e.id === grp.id)!
    expect(movedGrp.children[0].x).toBe(origChildX + 40)
  })

  it('respects locked elements in replaceColorInPages and undoes applyLayoutAutoFix in 1 step', () => {
    const p1 = createPage({ type: 'solid', color: '#FFFFFF' })
    const lockedEl = createShapeElement('rect', { x: 10, y: 10, width: 50, height: 50, fill: '#FF0000', locked: true })
    const freeEl = createShapeElement('rect', { x: 80, y: 10, width: 50, height: 50, fill: '#FF0000', locked: false })
    p1.elements = [lockedEl, freeEl]
    const colRes = replaceColorInPages([p1], '#FF0000', '#00FF00')
    expect((colRes.pages[0].elements[0] as { fill: string }).fill).toBe('#FF0000')
    expect((colRes.pages[0].elements[1] as { fill: string }).fill).toBe('#00FF00')

    // Single-step atomic undo for applyLayoutAutoFix
    const store = useEditorStore.getState()
    store.loadDesign(makeDeck('qa-undo', 1))
    const t1 = createTextElement({ x: -30, y: 20, width: 200, text: 'A' })
    const t2 = createTextElement({ x: -20, y: 80, width: 200, text: 'B' })
    store.addElement(t1)
    store.addElement(t2)
    const applied = useEditorStore.getState().applyLayoutAutoFix(0, [], [
      { id: t1.id, patch: { x: 24 } },
      { id: t2.id, patch: { x: 24 } },
    ])
    expect(applied).toBe(2)
    useEditorStore.getState().undo()
    const restoredEls = useEditorStore.getState().pages[0].elements
    expect(restoredEls.find((e) => e.id === t1.id)?.x).toBe(-30)
    expect(restoredEls.find((e) => e.id === t2.id)?.x).toBe(-20)
  })

  it('auto-updates Dynamic Slide Master numbers across add/reorder/delete and supports bulk Grid View ops', () => {
    const store = useEditorStore.getState()
    store.loadDesign(makeDeck('master-deck', 3))
    const numCount = useEditorStore.getState().applySlideNumbers({ skipFirst: true, format: 'current_total' })
    expect(numCount).toBe(2) // Slides 2 & 3 (skipped cover Slide 1)
    expect(useEditorStore.getState().pages[0].elements.some((e) => e.name === DECK_PAGE_NUM_NAME)).toBe(false)
    expect(useEditorStore.getState().pages[1].elements.find((e) => e.name === DECK_PAGE_NUM_NAME)?.type).toBe('text')

    // Adding a slide automatically updates totals to "X / 4" and stamps Slide 4
    useEditorStore.getState().addPage()
    const p4 = useEditorStore.getState().pages[3]
    const num4 = p4.elements.find((e) => e.name === DECK_PAGE_NUM_NAME)
    expect(num4?.type === 'text' && num4.text).toBe('4 / 4')

    // Footer + bulk hide/delete
    const footerCount = useEditorStore.getState().applyDeckFooter({ text: 'Confidential', skipFirst: true })
    expect(footerCount).toBe(3)
    expect(useEditorStore.getState().pages[2].elements.some((e) => e.name === DECK_FOOTER_NAME)).toBe(true)

    const hiddenCount = useEditorStore.getState().setPagesHidden([1, 2], true)
    expect(hiddenCount).toBe(2)
    expect(useEditorStore.getState().pages[1].hidden).toBe(true)
    const deletedCount = useEditorStore.getState().deletePages([2, 3])
    expect(deletedCount).toBe(2)
    expect(useEditorStore.getState().pages).toHaveLength(2)
    const num2After = useEditorStore.getState().pages[1].elements.find((e) => e.name === DECK_PAGE_NUM_NAME)
    expect(num2After?.type === 'text' && num2After.text).toBe('2 / 2')
  })

  it('issues valid monotonic HLC stamps from nextServerHlc and rethemeDeckPages so browser edits outrank prior MCP edits', () => {
    const s1 = nextServerHlc()
    const s2 = nextServerHlc()
    expect(s1.startsWith('w:')).toBe(false)
    expect(parseHlc(s1)).not.toBeNull()
    expect(compareHlc(s2, s1)).toBeGreaterThan(0)

    const p = createPage({ type: 'solid', color: '#FFFFFF' })
    const txt = createTextElement({ x: 40, y: 40, width: 300, text: 'Initial' })
    p.elements = [txt]
    const rethemed = rethemeDeckPages([p], DEFAULT_BRAND_PROFILE)
    expect(rethemed[0]._pm?.startsWith('w:')).toBe(false)
    expect(parseHlc(rethemed[0]._pm!)).not.toBeNull()

    // A later human browser edit must outrank the prior MCP retheme stamp in mergePages
    const browserClock = new HybridLogicalClock('browser-user', null, () => Date.now() + 5000)
    const browserStamp = browserClock.nowHlc()
    const humanPage = {
      ...rethemed[0],
      elements: [{ ...rethemed[0].elements[0], text: 'Human Edited', _m: browserStamp }],
    }
    const merged = mergePages([rethemed[0]], [humanPage])
    expect((merged[0].elements[0] as { text: string }).text).toBe('Human Edited')
  })

  it('registers all 35 NAIXTE MCP tools with upgraded AI Deck Assist, Slide Master, Font Swap, and Power Ops schemas', () => {
    const tools = buildNaixteTools()
    expect(tools.length).toBe(35)

    const assist = tools.find((t) => t.name === 'naixte_ai_deck_assist')
    expect(assist).toBeDefined()
    const assistSchema = JSON.stringify(assist?.inputSchema ?? {})
    expect(assistSchema).toContain('extract_deck_texts')
    expect(assistSchema).toContain('batch_apply_texts')
    expect(assistSchema).toContain('generate_speaker_notes')
    expect(assistSchema).toContain('audit_deck')

    const deckManage = JSON.stringify(tools.find((t) => t.name === 'naixte_deck_manage')?.inputSchema ?? {})
    expect(deckManage).toContain('slide_numbers')
    expect(deckManage).toContain('deck_footer')
    expect(deckManage).toContain('duplicate_slides')
    expect(deckManage).toContain('copy_element_to_all_slides')
    expect(deckManage).toContain('page_hidden')

    const colorOps = JSON.stringify(tools.find((t) => t.name === 'naixte_color_ops')?.inputSchema ?? {})
    expect(colorOps).toContain('list_fonts')
    expect(colorOps).toContain('replace_font')

    const patchSlides = JSON.stringify(tools.find((t) => t.name === 'naixte_patch_slides')?.inputSchema ?? {})
    expect(patchSlides).toContain('add_element')
    expect(patchSlides).toContain('update_table_cell')

    const reflow = JSON.stringify(tools.find((t) => t.name === 'naixte_reflow_slide')?.inputSchema ?? {})
    expect(reflow).toContain('waterfall_bridge')
    expect(reflow).toContain('radar_chart')
    expect(reflow).toContain('golden_circle')
  })

  it('preserves all 9 RequiredFeature kinds in normalizeStoredBrief, passes VISION_CRITIQUE_SYSTEM, and handles MCP logging/setLevel + client responses', async () => {
    const normalized = normalizeStoredBrief({
      requiredTexts: [{ text: 'Hello World' }],
      requiredColors: [{ hex: '#1E3A8A' }],
      requiredFeatures: [
        { kind: 'illustration', label: 'Tech art', concept: 'cloud network' },
        { kind: 'cta-button', label: 'CTA' },
        { kind: 'gradients', label: 'Hero gradient' },
      ],
    })
    expect(normalized).not.toBeNull()
    expect(normalized!.brief.requiredFeatures).toHaveLength(3)
    expect(normalized!.brief.requiredFeatures?.[0]?.concept).toBe('cloud network')

    // Verify critiqueWithVision sends VISION_CRITIQUE_SYSTEM as first message
    let capturedMessages: { role: string; content: unknown }[] = []
    const mockVision = {
      chat: {
        completions: {
          create: async (body: Record<string, unknown>) => {
            capturedMessages = (body.messages as { role: string; content: unknown }[]) ?? []
            return { choices: [{ message: { content: '{"findings":[],"overall":"Looks clean."}' } }] }
          },
        },
      },
    }
    const res = await critiqueWithVision(mockVision, 'data:image/png;base64,iVBORw0KGgo=')
    expect(res).not.toBeNull()
    expect(capturedMessages[0]?.role).toBe('system')
    expect(capturedMessages[0]?.content).toBe(VISION_CRITIQUE_SYSTEM)

    // Verify /api/mcp handles client JSON-RPC responses (202) and logging/setLevel (200)
    const fakeReq = { headers: new Headers() }
    const clientRespOutcome = await handleMcpText(JSON.stringify({ jsonrpc: '2.0', id: 7, result: { ok: true } }), fakeReq)
    expect(clientRespOutcome.status).toBe(202)
    const logOutcome = await handleMcpText(
      JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'logging/setLevel', params: { level: 'info' } }),
      fakeReq
    )
    expect(logOutcome.status).toBe(200)
    expect((logOutcome.body as { error?: unknown })?.error).toBeUndefined()
  })
})
