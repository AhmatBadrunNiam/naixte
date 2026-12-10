'use client'

import { createContext, useContext } from 'react'

export interface CanvasActionSink {
  getSelectedIds: () => string[]
  setSelection: (ids: string[]) => void
  selectToggle: (id: string) => void
  pushHistory: () => void
  updateElementsLive: (ids: string[], patch: Partial<Record<string, unknown>>) => void
  duplicateElementsForAltDrag?: (ids: string[]) => string[]
  hasCopiedStyle?: () => boolean
  applyCopiedStyleTo?: (targetId: string) => void
}

const CanvasSinkContext = createContext<CanvasActionSink | null>(null)

export const CanvasSinkProvider = CanvasSinkContext.Provider

export function useCanvasSink(): CanvasActionSink | null {
  return useContext(CanvasSinkContext)
}
