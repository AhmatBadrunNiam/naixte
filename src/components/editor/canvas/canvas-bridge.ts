'use client'

import Konva from 'konva'

/**
 * Shared mutable bridge between the editor store (autosave / export)
 * and the live Konva stage. Set by CanvasStage on mount.
 */
export const canvasBridge: {
  stage: Konva.Stage | null
  layer: Konva.Layer | null
  pageWidth: number
  pageHeight: number
  zoom: number
  pan: { x: number; y: number }
  fitToScreen: (() => void) | null
  paneFitters: Partial<Record<1 | 2, () => void>>
  refreshTransformer: (() => void) | null
  captureThumbnail: (() => Promise<string | null>) | null
} = {
  stage: null,
  layer: null,
  pageWidth: 1080,
  pageHeight: 1080,
  zoom: 1,
  pan: { x: 0, y: 0 },
  fitToScreen: null,
  paneFitters: {},
  refreshTransformer: null,
  captureThumbnail: null,
}

/**
 * Capture the current stage page as a dataURL, cropped to the page bounds at
 * the given output scale. Must be called while the desired page is shown.
 *
 * Uses `layer.toDataURL({ x, y, width, height })` directly on the content layer
 * without mutating `layer.clip(...)` — Konva's offscreen `SceneCanvas` already
 * clips strictly to `{ x, y, width, height }`, and never mutating the live
 * layer's clip prevents autosave / zoom from ever leaving the editor clipped
 * to a stale box.
 */
export async function captureStage(opts: {
  pixelScale: number
  mimeType?: 'image/png' | 'image/jpeg' | 'image/webp'
  quality?: number
  transparentBg?: boolean
}): Promise<string> {
  const { stage, layer, pageWidth, pageHeight, zoom, pan } = canvasBridge
  if (!stage || !layer) throw new Error('Canvas not ready')

  const rect = {
    x: pan.x,
    y: pan.y,
    width: pageWidth * zoom,
    height: pageHeight * zoom,
  }

  // Editor grid/margin/bleed overlays live in the content layer — hide during capture.
  const gridNodes = layer.find('.editor-grid').filter((n) => n.visible())
  const bgNodes = opts.transparentBg ? layer.find('.page-bg').filter((n) => n.visible()) : []
  gridNodes.forEach((n) => n.hide())
  bgNodes.forEach((n) => n.hide())
  try {
    // Ensure any stale clip on the live layer is cleared before rendering.
    layer.clip(null)
    const mimeType = opts.mimeType ?? 'image/png'
    const quality = opts.quality ?? 0.92

    const renderAtScale = (scale: number): string => {
      // Avoid float off-by-1 truncation in Konva's SceneCanvas (Math.floor(rect.width * ratio))
      const targetW = Math.max(1, Math.round(pageWidth * scale))
      const exactRatio = (targetW + 0.01) / Math.max(1e-6, rect.width)
      return layer.toDataURL({
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
        pixelRatio: exactRatio,
        mimeType,
        quality,
      })
    }

    const isValidDataUrl = (u: string): boolean =>
      typeof u === 'string' && u.startsWith('data:image/') && u.length > 64

    const maxSide = 16384
    const maxSafeScale = Math.min(opts.pixelScale, maxSide / Math.max(1, pageWidth, pageHeight))
    let out = renderAtScale(maxSafeScale)

    // If the GPU/browser rejected a huge offscreen canvas (e.g. 4× on Safari/low-VRAM)
    // and returned "data:,", retry gracefully at a safe 16 MP cap instead of emitting a 0-byte file.
    if (!isValidDataUrl(out)) {
      const areaCapScale = Math.sqrt(16_000_000 / Math.max(1, pageWidth * pageHeight))
      const fallbackScale = Math.max(1, Math.min(maxSafeScale * 0.7, areaCapScale))
      if (fallbackScale < maxSafeScale) {
        out = renderAtScale(fallbackScale)
      }
    }

    if (!isValidDataUrl(out)) {
      throw new Error('Could not render canvas image (canvas may be too large or contain a blocked external image).')
    }
    return out
  } finally {
    if (gridNodes.length || bgNodes.length) {
      gridNodes.forEach((n) => n.show())
      bgNodes.forEach((n) => n.show())
      layer.batchDraw()
    }
  }
}

/** Small thumbnail capture (max ~360px wide). */
export async function captureThumbnail(): Promise<string | null> {
  const { pageWidth } = canvasBridge
  if (!canvasBridge.stage) return null
  const scale = Math.min(360 / pageWidth, 1)
  try {
    return await captureStage({ pixelScale: scale, mimeType: 'image/jpeg', quality: 0.8 })
  } catch {
    return null
  }
}
