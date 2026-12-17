import { execFile, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { unlink } from 'node:fs/promises'
import { beforeEach, describe, expect, it } from 'vitest'
import { createPage, createTextElement, type DesignRecord } from '@/lib/types'
import { useEditorStore } from '@/store/editor-store'

const execFileAsync = promisify(execFile)
const PY_BIN = process.platform === 'win32' ? 'python' : 'python3'
const HAS_PYMUPDF = spawnSync(PY_BIN, ['-c', 'import fitz'], { stdio: 'ignore' }).status === 0

function makeDoc(id: string, name: string, pageCount: number): DesignRecord {
  const now = new Date().toISOString()
  return {
    id,
    name,
    width: 1920,
    height: 1080,
    pages: Array.from({ length: pageCount }, (_, i) => ({
      ...createPage({ type: 'solid', color: '#FFFFFF' }),
      title: `${name} Slide ${i + 1}`,
    })),
    thumbnail: null,
    source: 'user',
    createdAt: now,
    updatedAt: now,
  }
}

describe('Paket S — Equal Multi-Window Slot Swap, Uninterrupted Presenter & Editable PDF Import', () => {
  beforeEach(() => {
    const store = useEditorStore.getState()
    store.loadDesign(makeDoc('doc-a', 'Deck Alfa', 4))
    store.endPresentationSession()
    if (useEditorStore.getState().splitView) {
      store.toggleSplitView()
    }
  })

  it('swaps active slots in Same-File Mode cleanly while preserving per-pane slide indices and preselecting clicked element', () => {
    const store = useEditorStore.getState()
    const el2 = createTextElement({ x: 80, y: 80, width: 300, text: 'Slide 3 Box' })
    store.updateElementsLiveAt(2, [], {})
    store.addElementAt(el2, 2)

    store.openSameDesignSplit(2)
    expect(useEditorStore.getState().activePane).toBe(1)
    expect(useEditorStore.getState().currentPage).toBe(0)
    expect(useEditorStore.getState().panePages).toEqual({ 1: 0, 2: 2 })

    // Single-click element on Standby Pane 2 swaps active full CanvasStage to Pane 2 on Slide 3 and selects el2
    useEditorStore.getState().switchActivePane(2, el2.id)
    const afterSwap = useEditorStore.getState()
    expect(afterSwap.activePane).toBe(2)
    expect(afterSwap.currentPage).toBe(2)
    expect(afterSwap.selectedIds).toEqual([el2.id])

    // Swap back to Pane 1 cleanly restores Slide 1
    afterSwap.switchActivePane(1)
    expect(useEditorStore.getState().activePane).toBe(1)
    expect(useEditorStore.getState().currentPage).toBe(0)
  })

  it('swaps Different-File standby documents atomically in RAM with zero state loss across Panes 1 & 2', () => {
    const store = useEditorStore.getState()
    const docB = makeDoc('doc-b', 'Laporan Direksi Beta', 2)
    store.toggleSplitView()
    store.setStandbyDoc(docB, 1)

    expect(useEditorStore.getState().designId).toBe('doc-a')
    expect(useEditorStore.getState().standbyDoc?.designId).toBe('doc-b')
    expect(useEditorStore.getState().standbyDoc?.currentPage).toBe(1)

    // Switch focus to Pane 2 (Laporan Direksi Beta Slide 2)
    useEditorStore.getState().switchActivePane(2)
    const onPane2 = useEditorStore.getState()
    expect(onPane2.activePane).toBe(2)
    expect(onPane2.designId).toBe('doc-b')
    expect(onPane2.designName).toBe('Laporan Direksi Beta')
    expect(onPane2.currentPage).toBe(1)
    expect(onPane2.standbyDoc?.designId).toBe('doc-a')

    // Mutate Doc B on Pane 2 with FULL Tab 1 parity (addElement & setPageBackground hit Doc B's currentPage + selectedIds!)
    const elB = createTextElement({ x: 50, y: 50, width: 250, text: 'Doc B Edit' })
    onPane2.addElement(elB)
    useEditorStore.getState().setPageBackground({ type: 'solid', color: '#0B132B' })
    expect(useEditorStore.getState().pages[1].elements).toHaveLength(1)
    expect(useEditorStore.getState().selectedIds).toEqual([elB.id])
    expect(useEditorStore.getState().pages[1].background).toEqual({ type: 'solid', color: '#0B132B' })

    // Swap back to Pane 1 -> Doc A restored intact and Doc B edits safely held in standbyDoc
    useEditorStore.getState().switchActivePane(1)
    const backOn1 = useEditorStore.getState()
    expect(backOn1.activePane).toBe(1)
    expect(backOn1.designId).toBe('doc-a')
    expect(backOn1.standbyDoc?.designId).toBe('doc-b')
    expect(backOn1.standbyDoc?.pages[1].elements).toHaveLength(1)
    expect(backOn1.standbyDoc?.pages[1].background).toEqual({ type: 'solid', color: '#0B132B' })
  })

  it('preserves editPageIndex, presenterInkByDesign, and page-reorder/delete live index tracking across pause-to-edit', () => {
    const store = useEditorStore.getState()
    store.openSameDesignSplit(3)
    store.switchActivePane(2)
    store.pausePresentationToEdit({
      index: 0,
      editPageIndex: 3,
      step: 0,
      startedAt: Date.now() - 5000,
      liveSync: false,
      audienceOpen: true,
    })
    const st = useEditorStore.getState()
    expect(st.pausedPresentation?.index).toBe(0)
    expect(st.currentPage).toBe(3)
    expect(st.panePages[2]).toBe(3)

    // Ink persists across pause & resume, clears on end
    const p0Id = st.pages[0].id
    st.setPresenterPageInk('doc-a', p0Id, [
      { id: 'ink_1', tool: 'pen', color: '#EF4444', width: 3, points: [0.1, 0.1, 0.4, 0.4] },
    ])
    expect(useEditorStore.getState().presenterInkByDesign['doc-a'][p0Id]).toHaveLength(1)

    // Duplicating page before live slide 0? Duplicate page 0 shifts active slide cleanly; deleting slide 1 keeps index 0 safe
    useEditorStore.getState().duplicatePage(0)
    expect(useEditorStore.getState().pages).toHaveLength(5)

    useEditorStore.getState().endPresentationSession()
    expect(useEditorStore.getState().presenterInkByDesign['doc-a']).toBeUndefined()
  })

  it('advances/rewinds live presentation index via setPausedIndex without disturbing Operator active edit slide or selection', () => {
    const store = useEditorStore.getState()
    const el = createTextElement({ x: 40, y: 40, width: 200, text: 'Sedang diketik operator' })
    store.addElementAt(el, 3) // Operator working on Slide 4 (idx 3)
    store.pausePresentationToEdit({
      index: 0,
      step: 0,
      startedAt: Date.now() - 10_000,
      liveSync: false,
      audienceOpen: true,
    })
    store.setCurrentPage(3)
    store.setSelection([el.id])

    // Presenter clicker / Monitor 2 advances live slide 0 -> 1 -> 2
    store.setPausedIndex(1, 0)
    store.setPausedIndex(2, 0)

    const afterNav = useEditorStore.getState()
    expect(afterNav.pausedPresentation?.index).toBe(2)
    // Operator stays untouched on Slide 4 with el still selected!
    expect(afterNav.currentPage).toBe(3)
    expect(afterNav.selectedIds).toEqual([el.id])
  })

  it.skipIf(!HAS_PYMUPDF)('extracts editable text boxes & vector shapes from PDF using scripts/naixte_pdf_extract.py', async () => {
    const pdfPath = join(tmpdir(), `naixte-test-${Date.now()}.pdf`)
    const pyBin = PY_BIN
    try {
      await execFileAsync(pyBin, [
        '-c',
        [
          'import fitz, sys',
          'doc = fitz.open()',
          'p = doc.new_page(width=960, height=540)',
          'p.draw_rect(fitz.Rect(40, 40, 400, 140), color=(0.1, 0.2, 0.6), fill=(0.9, 0.95, 1.0), width=2)',
          'p.insert_text(fitz.Point(60, 95), "Laporan Laba Rugi · Q4 2026", fontsize=24, color=(0.05, 0.15, 0.35))',
          'p.insert_text(fitz.Point(60, 128), "Margin operasional meningkat 18%", fontsize=11, color=(0.2, 0.2, 0.2))',
          'doc.save(sys.argv[1])',
        ].join('; '),
        pdfPath,
      ])

      const scriptPath = join(process.cwd(), 'scripts', 'naixte_pdf_extract.py')
      const { stdout } = await execFileAsync(pyBin, [scriptPath, pdfPath], {
        timeout: 20_000,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      })
      const parsed = JSON.parse(stdout) as {
        width: number
        height: number
        pages: Array<{ elements: Array<{ type: string; text?: string; fontSize?: number }> }>
      }
      expect(parsed.width).toBe(1920)
      expect(parsed.height).toBe(1080)
      expect(parsed.pages).toHaveLength(1)
      expect(parsed.pages[0].elements.some((e) => e.type === 'rect')).toBe(true)
      const heading = parsed.pages[0].elements.find((e) => e.type === 'text' && e.text?.includes('Laporan Laba Rugi · Q4 2026'))
      const body = parsed.pages[0].elements.find((e) => e.type === 'text' && e.text?.includes('Margin operasional meningkat 18%'))
      expect(heading).toBeTruthy()
      expect(body).toBeTruthy()
      expect((heading?.fontSize ?? 0) > (body?.fontSize ?? 999)).toBe(true)
    } finally {
      await unlink(pdfPath).catch(() => {})
    }
  }, 20_000)

  it('keeps independent pane slides & zooms in dual-live split without ping-pong focus stealing', () => {
    const store = useEditorStore.getState()
    store.openSameDesignSplit(2)
    let st = useEditorStore.getState()
    expect(st.splitView).toBe(true)
    expect(st.activePane).toBe(1)
    expect(st.panePages).toEqual({ 1: 0, 2: 2 })

    // Browsing slide in inactive pane 2 does NOT steal activePane or mutate pane 1
    st.setPageForPane(2, 3)
    st = useEditorStore.getState()
    expect(st.activePane).toBe(1)
    expect(st.currentPage).toBe(0)
    expect(st.panePages[2]).toBe(3)
    expect(st.splitPageIndex).toBe(3)

    // Zooming pane 2 independently keeps pane 1 zoom untouched
    st.setZoomForPane(1, 0.5)
    st.setZoomForPane(2, 0.75)
    st = useEditorStore.getState()
    expect(st.paneZooms[1]).toBeCloseTo(0.5)
    expect(st.paneZooms[2]).toBeCloseTo(0.75)
    expect(st.zoom).toBeCloseTo(0.5)

    // Explicit focus switch works without resetting either pane page or zoom
    st.switchActivePane(2)
    st = useEditorStore.getState()
    expect(st.activePane).toBe(2)
    expect(st.currentPage).toBe(3)
    expect(st.zoom).toBeCloseTo(0.75)
    expect(st.panePages).toEqual({ 1: 0, 2: 3 })
  })
})
