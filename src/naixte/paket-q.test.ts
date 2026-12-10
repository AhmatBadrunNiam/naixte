import { beforeEach, describe, expect, it } from 'vitest'
import { createPage, createTextElement, type DesignRecord } from '@/lib/types'
import {
  loadPausedPresentationStorage,
  presenterChannelName,
  savePausedPresentationStorage,
  type PausedPresentationState,
} from './presenter-sync'
import { useEditorStore } from '@/store/editor-store'

function makeDesignRecord(id = 'design-q-test', pageCount = 4): DesignRecord {
  const pages = Array.from({ length: pageCount }, (_, i) => ({
    ...createPage({ type: 'solid', color: '#FFFFFF' }),
    title: `Slide ${i + 1}`,
  }))
  const now = new Date().toISOString()
  return {
    id,
    name: 'Paket Q Test Deck',
    width: 1920,
    height: 1080,
    pages,
    thumbnail: null,
    source: 'user',
    createdAt: now,
    updatedAt: now,
  }
}

describe('Paket Q — Lightweight 2-Tab Split Workspace & Dual-Screen Pause-to-Edit Presenter', () => {
  beforeEach(() => {
    const store = useEditorStore.getState()
    store.loadDesign(makeDesignRecord('design-q-test', 5))
    store.endPresentationSession()
    if (useEditorStore.getState().splitView) {
      store.toggleSplitView()
    }
  })

  it('toggles split workspace, resolves secondary tab target cleanly, and clamps splitRatio to [0.32..0.72]', () => {
    const initial = useEditorStore.getState()
    expect(initial.splitView).toBe(false)
    expect(initial.splitRatio).toBe(0.5)

    initial.toggleSplitView()
    const opened = useEditorStore.getState()
    expect(opened.splitView).toBe(true)
    expect(opened.splitDesignId).toBeNull() // null = same active deck by default
    expect(opened.splitPageIndex).toBe(1) // auto-opens next slide when viewing slide 0

    opened.setSplitTarget('other-deck-99', 3)
    expect(useEditorStore.getState().splitDesignId).toBe('other-deck-99')
    expect(useEditorStore.getState().splitPageIndex).toBe(3)

    opened.setSplitRatio(0.1)
    expect(useEditorStore.getState().splitRatio).toBe(0.32)
    opened.setSplitRatio(0.95)
    expect(useEditorStore.getState().splitRatio).toBe(0.72)
    opened.setSplitRatio(0.6)
    expect(useEditorStore.getState().splitRatio).toBe(0.6)

    opened.toggleSplitView()
    expect(useEditorStore.getState().splitView).toBe(false)
  })

  it('pauses presentation to editor without losing slide/step/timer/audienceOpen state, supports liveSync toggle, and resumes cleanly', () => {
    const store = useEditorStore.getState()
    const startedAt = Date.now() - 45_000

    store.pausePresentationToEdit({
      index: 3,
      step: 2,
      startedAt,
      liveSync: true,
      audienceOpen: true,
    })

    const pausedState = useEditorStore.getState()
    expect(pausedState.presentOpen).toBe(false)
    expect(pausedState.currentPage).toBe(3) // jumps editor directly to the paused slide
    expect(pausedState.pausedPresentation).toEqual({
      designId: 'design-q-test',
      index: 3,
      step: 2,
      startedAt,
      liveSync: true,
      audienceOpen: true,
    })

    // Toggle liveSync off and back on
    pausedState.setPausedLiveSync(false)
    expect(useEditorStore.getState().pausedPresentation?.liveSync).toBe(false)
    pausedState.setPausedLiveSync(true)
    expect(useEditorStore.getState().pausedPresentation?.liveSync).toBe(true)

    // Resume opens PresenterOverlay at paused slide while retaining pausedPresentation until ended
    useEditorStore.getState().resumePresentation()
    const resumed = useEditorStore.getState()
    expect(resumed.presentOpen).toBe(true)
    expect(resumed.currentPage).toBe(3)

    // Explicit end clears paused state
    resumed.endPresentationSession()
    const ended = useEditorStore.getState()
    expect(ended.presentOpen).toBe(false)
    expect(ended.pausedPresentation).toBeNull()
  })

  it('builds consistent BroadcastChannel name and persists paused presentation via sessionStorage', () => {
    expect(presenterChannelName('abc-123')).toBe('naixte-presenter-abc-123')

    const map = new Map<string, string>()
    const mockStorage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v)
      },
      removeItem: (k: string) => {
        map.delete(k)
      },
    }
    const origWindow = (globalThis as { window?: unknown }).window
    ;(globalThis as { window?: { sessionStorage: typeof mockStorage } }).window = { sessionStorage: mockStorage }

    try {
      const payload: PausedPresentationState = {
        designId: 'deck-77',
        index: 12,
        step: 1,
        startedAt: 1700000000000,
        liveSync: true,
        audienceOpen: true,
      }
      savePausedPresentationStorage(payload, 'deck-77')
      expect(loadPausedPresentationStorage('deck-77')).toEqual(payload)
      expect(loadPausedPresentationStorage('other-deck')).toBeNull()

      savePausedPresentationStorage(null, 'deck-77')
      expect(loadPausedPresentationStorage('deck-77')).toBeNull()
    } finally {
      if (origWindow === undefined) {
        delete (globalThis as { window?: unknown }).window
      } else {
        ;(globalThis as { window?: unknown }).window = origWindow
      }
    }
  })

  it('Paket R: edits Tab 1 and Tab 2 in parallel on the same file with activePane routing, cross-pane copy, and fileManager state', () => {
    const store = useEditorStore.getState()
    store.openSameDesignSplit(2)
    expect(useEditorStore.getState().splitView).toBe(true)
    expect(useEditorStore.getState().splitDesignId).toBeNull()
    expect(useEditorStore.getState().splitPageIndex).toBe(2)

    // Focus Tab 2 and add text via shared single-menu addElement -> routes to slide 2
    store.setActivePane(2)
    const t2 = createTextElement({ x: 100, y: 100, width: 400, text: 'Edited on Tab 2' })
    store.addElement(t2)
    const afterAdd = useEditorStore.getState()
    expect(afterAdd.pages[0].elements).toHaveLength(0)
    expect(afterAdd.pages[2].elements.some((e) => e.id === t2.id)).toBe(true)
    expect(afterAdd.splitSelectedIds).toEqual([t2.id])

    // Update element on Tab 2 in parallel without changing Tab 1's currentPage (0)
    afterAdd.updateElementsAt(2, [t2.id], { text: 'Parallel Updated' })
    const updatedEl = useEditorStore.getState().pages[2].elements.find((e) => e.id === t2.id)
    expect(updatedEl?.type === 'text' ? updatedEl.text : '').toBe('Parallel Updated')
    expect(useEditorStore.getState().currentPage).toBe(0)

    // Transfer element from Tab 2 (slide 2) to Tab 1 (slide 0)
    const copied = useEditorStore.getState().transferElementsBetweenPages(2, 0, [t2.id])
    expect(copied).toBe(1)
    expect(useEditorStore.getState().pages[0].elements).toHaveLength(1)

    // File manager open / target pane toggles cleanly
    useEditorStore.getState().setFileManagerOpen(true, 2)
    expect(useEditorStore.getState().fileManagerOpen).toBe(true)
    expect(useEditorStore.getState().fileManagerTargetPane).toBe(2)
    useEditorStore.getState().setFileManagerOpen(false)
    expect(useEditorStore.getState().fileManagerOpen).toBe(false)

    // Parity features on Tab 2: background routing + layer ordering
    const t2b = createTextElement({ x: 140, y: 180, width: 320, text: 'Layer B' })
    useEditorStore.getState().addElementAt(t2b, 2)
    expect(useEditorStore.getState().pages[2].elements.map((e) => e.id)).toEqual([t2.id, t2b.id])
    useEditorStore.getState().moveLayerAt(2, t2.id, 'up')
    expect(useEditorStore.getState().pages[2].elements.map((e) => e.id)).toEqual([t2b.id, t2.id])

    useEditorStore.getState().setActivePane(2)
    useEditorStore.getState().setPageBackground({ type: 'solid', color: '#0F172A' })
    expect(useEditorStore.getState().pages[2].background).toEqual({ type: 'solid', color: '#0F172A' })
    expect(useEditorStore.getState().pages[0].background).toEqual({ type: 'solid', color: '#FFFFFF' })
  })
})
