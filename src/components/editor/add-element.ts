'use client'

import {
  createImageElement,
  createTextElement,
  createShapeElement,
  createStickerElement,
  createLineElement,
  createTableElement,
  createFrameElement,
  createEmbedElement,
  createChartElement,
  type AnyElement,
  type ChartKind,
  type FrameShape,
} from '@/lib/types'
import { useEditorStore } from '@/store/editor-store'
import { GRAPHICS, pageSize } from '@/lib/editor-utils'

/** center-ish placement with a small cascade so stacked adds are visible */
export function placement(width: number, height: number, count: number) {
  const state = useEditorStore.getState()
  return {
    x: Math.max(0, (state.width - width) / 2 + ((count % 7) - 3) * 18),
    y: Math.max(0, (state.height - height) / 2 + ((count % 7) - 3) * 18),
  }
}

function addCentered(el: AnyElement) {
  const store = useEditorStore.getState()
  const page = store.pages[store.currentPage]
  const pos = placement(el.width, el.height, page.elements.length)
  Object.assign(el, pos)
  store.addElement(el)
}

export function addText(preset: 'heading' | 'subheading' | 'body') {
  const configs = {
    heading: { text: 'Add a heading', fontSize: 96, bold: true, fontFamily: 'Montserrat' },
    subheading: { text: 'Add a subheading', fontSize: 56, bold: true, fontFamily: 'Poppins' },
    body: { text: 'Add a little bit of body text', fontSize: 32, fontFamily: 'Poppins' },
  } as const
  const c = configs[preset]
  addCentered(
    createTextElement({
      ...c,
      // wide enough for a one-line slide title, never wider than the page
      width: Math.round(useEditorStore.getState().width * 0.8),
      align: 'center',
    })
  )
}

export function addTextStyled(opts: Partial<import('@/lib/types').TextElement>) {
  addCentered(createTextElement({ width: 760, align: 'center', ...opts }))
}

export function addShape(kind: 'rect' | 'rounded' | 'ellipse' | 'triangle' | 'star') {
  const size = 320
  if (kind === 'rect') addCentered(createShapeElement('rect', { width: size, height: size * 0.7, cornerRadius: 0 }))
  else if (kind === 'rounded') addCentered(createShapeElement('rect', { width: size, height: size * 0.7, cornerRadius: 40 }))
  else if (kind === 'ellipse') addCentered(createShapeElement('ellipse', { width: size, height: size }))
  else if (kind === 'triangle') addCentered(createShapeElement('triangle', { width: size, height: size * 0.85 }))
  else addCentered(createShapeElement('star', { width: size, height: size }))
}

/** v0.18 (Wave 3): native parametric polygon — sides 3..12, editable
 *  from the properties bar after insertion. */
export function addPolygon(sides: number) {
  addCentered(createShapeElement('polygon', { width: 320, height: 320, sides }))
}

/** v0.18 (Wave 3): star variant — points 3..16 + spike ratio. */
export function addStarVariant(numPoints: number, innerRatio?: number) {
  addCentered(createShapeElement('star', { width: 320, height: 320, numPoints, innerRatio }))
}

export function addGraphic(graphicId: string, fill?: string) {
  const def = GRAPHICS.find((g) => g.id === graphicId)
  if (!def) return
  addCentered(createShapeElement('path', { width: 300, height: 300, pathData: def.path, ...(fill ? { fill } : {}) }))
}

/**
 * v0.17 (Wave 2): insert an offline-pack icon as a stroke path element.
 * Icon art is authored in the 100×100 box (see lib/assets/icon-pack.ts)
 * — lucide stroke-weight 2 at 24px is ≈ 8.3 % of the icon size; strokeWidth
 * is design px. Recolourable from the properties bar.
 */
export function addIconPath(d: string, stroke: string) {
  addCentered(
    createShapeElement('path', {
      width: 240,
      height: 240,
      pathData: d,
      fill: 'transparent',
      stroke,
      strokeWidth: 20, // 8.3 % of 240
    })
  )
}

/**
 * v0.17 (Wave 2): insert an online Iconify icon (or any small SVG) as an
 * image element from a data URL — full colour fidelity for multi-colour
 * icon sets, same export path as brand logos.
 */
export function addSvgAsImage(svg: string) {
  const url = `data:image/svg+xml;base64,${typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(svg))) : Buffer.from(svg, 'utf8').toString('base64')}`
  addCentered(createImageElement(url, 240, 240, {}))
}

/** v0.17 (Wave 2): insert an illustration-pack SVG on the canvas. */
export function addIllustration(svg: string) {
  const url = `data:image/svg+xml;base64,${typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(svg))) : Buffer.from(svg, 'utf8').toString('base64')}`
  addCentered(createImageElement(url, 420, 420, {}))
}

export function addLine(
  variant: 'solid' | 'dashed' | 'dotted' | 'arrow' | 'arrowBoth' | 'elbowArrow' | 'curvedArrow'
) {
  const state = useEditorStore.getState()
  const width = Math.min(420, state.width * 0.4)
  const isElbow = variant === 'elbowArrow'
  const isCurved = variant === 'curvedArrow'
  const dy = isElbow ? 140 : 0
  const el = createLineElement({
    x: Math.round((state.width - width) / 2),
    y: Math.round(state.height / 2 - dy / 2),
    width,
    height: Math.max(12, Math.abs(dy)),
    dx: width,
    dy,
    routing: isElbow ? 'elbow' : isCurved ? 'curved' : 'straight',
    ...(isCurved ? { curveOffset: -70 } : {}),
    ...(variant === 'dashed' ? { dashed: true, dashStyle: 'dashed' as const } : {}),
    ...(variant === 'dotted' ? { dashed: true, dashStyle: 'dotted' as const } : {}),
    ...(variant === 'arrow' || isElbow || isCurved ? { arrowEnd: true, endCap: 'arrow' as const } : {}),
    ...(variant === 'arrowBoth'
      ? { arrowStart: true, arrowEnd: true, startCap: 'arrow' as const, endCap: 'arrow' as const }
      : {}),
  })
  state.addElement(el)
}

export function addSticker(char: string) {
  addCentered(createStickerElement(char, { width: 200, height: 200, fontSize: 150 }))
}

/** v0.22 sticker packs: add an authored vector sticker. The element
 *  keeps the emoji type (every renderer/serializer/export already
 *  handles it) with `svg` set — the vector render path. */
export function addPackSticker(sticker: { id: string; name: string; svg: string }) {
  const el = createStickerElement(sticker.name, {
    width: 200,
    height: 200,
    fontSize: 150,
    svg: sticker.svg,
    stickerId: sticker.id,
  })
  // accessibility: seed the Wave 4 alt field with the library name
  el.name = sticker.name
  el.alt = sticker.name
  addCentered(el)
}

// ── v0.6: tables, frames, embeds ───────────────────────────

export type TableStyle = 'classic' | 'minimal' | 'bold' | 'soft'

/** Add a native table — every cell stays editable on the canvas. */
export function addTable(style: TableStyle = 'classic') {
  const styles: Record<TableStyle, Partial<import('@/lib/types').TableElement> & { header?: string[] }> = {
    classic: {
      header: ['Header 1', 'Header 2', 'Header 3'],
      rows: 4,
      cols: 3,
      headerFill: '#1F142E',
      borderColor: '#E0E1E6',
      fill: 'transparent',
      textColor: '#1F2226',
    },
    minimal: {
      header: ['Item', 'Qty', 'Price'],
      rows: 4,
      cols: 3,
      headerFill: 'transparent',
      headerTextColor: '#7630D7',
      borderColor: '#EDEFF2',
      borderWidth: 1,
      fill: 'transparent',
      textColor: '#1F2226',
    },
    bold: {
      header: ['Plan', 'Features', 'Price'],
      rows: 4,
      cols: 3,
      headerFill: '#7630D7',
      borderColor: '#7630D7',
      borderWidth: 2,
      fill: '#F6F2FC',
      textColor: '#1F142E',
    },
    soft: {
      header: ['Task', 'Owner', 'Due'],
      rows: 4,
      cols: 3,
      headerFill: '#02C0CC',
      borderColor: '#C8EDF0',
      borderWidth: 1.5,
      fill: '#F2FBFC',
      textColor: '#0E3A40',
    },
  }
  const s = styles[style]
  addCentered(createTableElement({ width: 480, rowHeight: 46, ...s }))
}

export function addFrame(frameShape: FrameShape) {
  const size = 340
  addCentered(
    createFrameElement(frameShape, {
      width: size,
      height: frameShape === 'circle' || frameShape === 'ellipse' ? size : Math.round(size * 0.66),
    })
  )
}

export interface PhotoGridPreset {
  id: string
  label: string
  /** Normalized [x, y, w, h] rects in 0..1 */
  cells: readonly (readonly [number, number, number, number])[]
}

/** 10 Canva-style multi-slot photo collage grids */
export const PHOTO_GRID_PRESETS: readonly PhotoGridPreset[] = [
  { id: '2-col', label: '2 Columns', cells: [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]] },
  { id: '3-col', label: '3 Columns', cells: [[0, 0, 1 / 3, 1], [1 / 3, 0, 1 / 3, 1], [2 / 3, 0, 1 / 3, 1]] },
  { id: '2-row', label: '2 Rows', cells: [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] },
  { id: '2x2', label: '2 × 2 Grid', cells: [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] },
  { id: '1-2-left', label: 'Feature Left', cells: [[0, 0, 0.6, 1], [0.6, 0, 0.4, 0.5], [0.6, 0.5, 0.4, 0.5]] },
  { id: '1-2-top', label: 'Hero Top', cells: [[0, 0, 1, 0.58], [0, 0.58, 0.5, 0.42], [0.5, 0.58, 0.5, 0.42]] },
  { id: '1-3-hero', label: 'Hero + 3', cells: [[0, 0, 1, 0.62], [0, 0.62, 1 / 3, 0.38], [1 / 3, 0.62, 1 / 3, 0.38], [2 / 3, 0.62, 1 / 3, 0.38]] },
  { id: '3x2', label: '3 × 2 Gallery', cells: [[0, 0, 1 / 3, 0.5], [1 / 3, 0, 1 / 3, 0.5], [2 / 3, 0, 1 / 3, 0.5], [0, 0.5, 1 / 3, 0.5], [1 / 3, 0.5, 1 / 3, 0.5], [2 / 3, 0.5, 1 / 3, 0.5]] },
  { id: 'bento-4', label: 'Bento 4', cells: [[0, 0, 0.65, 0.55], [0.65, 0, 0.35, 0.55], [0, 0.55, 0.35, 0.45], [0.35, 0.55, 0.65, 0.45]] },
  { id: 'split-thirds', label: 'Asymmetric 3', cells: [[0, 0, 0.35, 1], [0.35, 0, 0.65, 0.4], [0.35, 0.4, 0.65, 0.6]] },
]

/** Insert a multi-cell Canva photo grid made of drop-to-fill FrameElements (1 atomic undo step). */
export function addPhotoGrid(presetId: string, opts?: { gap?: number; radius?: number; margin?: number }) {
  const preset = PHOTO_GRID_PRESETS.find((p) => p.id === presetId)
  if (!preset) return []
  const store = useEditorStore.getState()
  const page = store.pages[store.currentPage]
  if (!page) return []

  const { width: pw, height: ph } = pageSize(page, store.width, store.height)
  const margin = opts?.margin ?? Math.round(Math.min(pw, ph) * 0.06)
  const gap = Math.max(0, Math.min(64, Math.round(opts?.gap ?? 16)))
  const radius = Math.max(0, Math.min(64, Math.round(opts?.radius ?? 12)))
  const areaX = margin
  const areaY = margin
  const areaW = Math.max(120, pw - margin * 2)
  const areaH = Math.max(120, ph - margin * 2)
  const halfGap = gap / 2

  const created = preset.cells.map(([cx, cy, cw, ch], idx) => {
    const padL = cx > 0.001 ? halfGap : 0
    const padR = cx + cw < 0.999 ? halfGap : 0
    const padT = cy > 0.001 ? halfGap : 0
    const padB = cy + ch < 0.999 ? halfGap : 0
    const x = Math.round(areaX + cx * areaW + padL)
    const y = Math.round(areaY + cy * areaH + padT)
    const w = Math.max(24, Math.round(cw * areaW - padL - padR))
    const h = Math.max(24, Math.round(ch * areaH - padT - padB))
    const el = createFrameElement('rect', { x, y, width: w, height: h, radius })
    el.name = `${preset.label} · Slot ${idx + 1}`
    return el
  })

  store.addElementsBulk(created)
  return created
}

/** Add an embed link card (YouTube / Maps / generic URL). */
export function addEmbed(url: string, title?: string) {
  const trimmed = url.trim()
  if (!trimmed) return
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  addCentered(createEmbedElement(withProto, { width: 340, height: 214, ...(title ? { title } : {}) }))
}

// ── v0.14 (D7): data-bound charts ──────────────────────────

/** Add a native chart — data stays editable from the context toolbar. */
export function addChart(kind: ChartKind) {
  const w = kind === 'donut' ? 380 : kind === 'scatter' ? 520 : 560
  const h = kind === 'donut' ? 380 : 360
  addCentered(createChartElement(kind, { width: w, height: h }))
}

/** If a page point lands inside a frame element, fill that frame with the image (canva drop-to-fill). */
export function fillFrameAt(pageX: number, pageY: number, src: string, naturalWidth: number, naturalHeight: number): boolean {
  const state = useEditorStore.getState()
  const page = state.pages[state.currentPage]
  const hit = [...page.elements]
    .reverse()
    .find(
      (el) =>
        el.type === 'frame' &&
        el.visible &&
        pageX >= el.x &&
        pageX <= el.x + el.width &&
        pageY >= el.y &&
        pageY <= el.y + el.height
    ) as import('@/lib/types').FrameElement | undefined
  if (!hit) return false
  state.updateElements([hit.id], { src, naturalWidth, naturalHeight })
  return true
}

/** replace the image inside a selected frame (canva "Fill frame") */
export function fillSelectedFrame(src: string, naturalWidth: number, naturalHeight: number): boolean {
  const state = useEditorStore.getState()
  const sel = state.pages[state.currentPage].elements.find(
    (e) => state.selectedIds.includes(e.id) && e.type === 'frame'
  )
  if (!sel) return false
  state.updateElements([sel.id], { src, naturalWidth, naturalHeight })
  return true
}

/**
 * v0.5 perf: downscale oversized uploads before embedding. Huge photos (e.g. 12 MP)
 * used to bloat the jsonb document; we cap the stored dataURL at 2048px longest edge
 * (print-quality for typical designs, ~85% smaller documents). PNGs with transparency
 * keep their alpha; opaque images become JPEG.
 */
export async function downscaleForEmbed(src: string, maxEdge = 2048): Promise<{ src: string; width: number; height: number }> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new window.Image()
    i.onload = () => resolve(i)
    i.onerror = () => reject(new Error('load failed'))
    i.src = src
  })
  const longest = Math.max(img.naturalWidth, img.naturalHeight)
  if (longest <= maxEdge) {
    return { src, width: img.naturalWidth, height: img.naturalHeight } // already small enough
  }
  const scale = maxEdge / longest
  const w = Math.round(img.naturalWidth * scale)
  const h = Math.round(img.naturalHeight * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return { src, width: img.naturalWidth, height: img.naturalHeight }
  ctx.drawImage(img, 0, 0, w, h)
  // detect alpha: sample the corners… simple heuristic — if the source is a
  // data:image/png keep PNG, otherwise JPEG
  const isPng = src.startsWith('data:image/png')
  const out = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9)
  // if PNG ballooned larger than the original, keep the original
  if (out.length > src.length && src.startsWith('data:')) return { src, width: img.naturalWidth, height: img.naturalHeight }
  return { src: out, width: w, height: h }
}

export function addImageFromSrc(src: string, naturalWidth: number, naturalHeight: number) {
  const state = useEditorStore.getState()
  const nw = Number.isFinite(naturalWidth) && naturalWidth > 0 ? naturalWidth : 500
  const nh = Number.isFinite(naturalHeight) && naturalHeight > 0 ? naturalHeight : 500
  const maxW = state.width * 0.7
  const maxH = state.height * 0.7
  const scale = Math.min(maxW / nw, maxH / nh, 1)
  const w = Math.max(16, Math.round(nw * scale))
  const h = Math.max(16, Math.round(nh * scale))
  const pos = placement(w, h, state.pages[state.currentPage].elements.length)
  state.addElement(
    createImageElement(src, nw, nh, {
      ...pos,
      width: w,
      height: h,
    })
  )
}

/** Classify a File into image / audio / video even when Windows leaves file.type empty. */
export function inferMediaKind(file: Pick<File, 'type' | 'name'>): 'image' | 'audio' | 'video' | null {
  const t = (file.type || '').toLowerCase()
  if (t.startsWith('image/')) return 'image'
  if (t.startsWith('audio/')) return 'audio'
  if (t.startsWith('video/')) return 'video'
  const ext = (file.name || '').split('.').pop()?.toLowerCase() ?? ''
  if (['png', 'jpg', 'jpeg', 'jfif', 'gif', 'webp', 'avif', 'bmp', 'svg'].includes(ext)) return 'image'
  if (['mp3', 'm4a', 'aac', 'ogg', 'wav', 'flac'].includes(ext)) return 'audio'
  if (['mp4', 'webm', 'mov', 'mkv', 'avi', 'ogv'].includes(ext)) return 'video'
  return null
}

/** loads an image, downscales oversized sources, then adds it to the canvas */
export function addImageFromFile(file: File): Promise<void> {
  return new Promise((resolve, reject) => {
    if (inferMediaKind(file) !== 'image') {
      reject(new Error('Not an image'))
      return
    }
    if (file.size > 25 * 1024 * 1024) {
      reject(new Error('Image too large (max 25 MB)'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const src = String(reader.result)
      const img = new window.Image()
      img.onload = () => {
        const iw = img.naturalWidth || 500
        const ih = img.naturalHeight || 500
        void downscaleForEmbed(src).then(({ src: scaled, width, height }) => {
          addImageFromSrc(scaled, width || iw, height || ih)
          resolve()
        }).catch(() => {
          addImageFromSrc(src, iw, ih)
          resolve()
        })
      }
      img.onerror = () => reject(new Error('Failed to load image'))
      img.src = src
    }
    reader.onerror = () => reject(new Error('Failed to read file'))
    reader.readAsDataURL(file)
  })
}

/** replace the src of the currently selected image element (canva "Replace") */
export function replaceSelectedImage(src: string, naturalWidth: number, naturalHeight: number) {
  const nw = Number.isFinite(naturalWidth) && naturalWidth > 0 ? naturalWidth : 500
  const nh = Number.isFinite(naturalHeight) && naturalHeight > 0 ? naturalHeight : 500
  const state = useEditorStore.getState()
  const sel = state.pages[state.currentPage].elements.filter((e) => state.selectedIds.includes(e.id) && e.type === 'image')
  if (!sel.length) {
    addImageFromSrc(src, nw, nh)
    return
  }
  for (const el of sel) {
    const im = el as import('@/lib/types').ImageElement
    // keep the box, refit aspect if it distorts more than 15%
    const boxRatio = im.width / Math.max(1, im.height)
    const imgRatio = nw / nh
    let { width, height } = im
    if (Math.abs(boxRatio - imgRatio) / imgRatio > 0.15) {
      const refit = Math.min(im.width / nw, im.height / nh)
      width = Math.max(16, Math.round(nw * refit))
      height = Math.max(16, Math.round(nh * refit))
    }
    state.updateElements([im.id], { src, naturalWidth: nw, naturalHeight: nh, width, height })
  }
}

/** load a File → {src, w, h} without touching the canvas */
export function readImageFile(file: File): Promise<{ src: string; w: number; h: number }> {
  return new Promise((resolve, reject) => {
    if (inferMediaKind(file) !== 'image') {
      reject(new Error('Not an image'))
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      const src = String(reader.result)
      const img = new window.Image()
      img.onload = () => resolve({ src, w: img.naturalWidth || 500, h: img.naturalHeight || 500 })
      img.onerror = () => resolve({ src, w: 500, h: 500 })
      img.src = src
    }
    reader.onerror = () => reject(new Error('read failed'))
    reader.readAsDataURL(file)
  })
}

/** add an image dropped at a page position */
export function addImageAt(src: string, naturalWidth: number, naturalHeight: number, x: number, y: number) {
  const nw = Number.isFinite(naturalWidth) && naturalWidth > 0 ? naturalWidth : 500
  const nh = Number.isFinite(naturalHeight) && naturalHeight > 0 ? naturalHeight : 500
  const state = useEditorStore.getState()
  const maxW = state.width * 0.7
  const scale = Math.min(maxW / nw, 1)
  const w = Math.max(16, Math.round(nw * scale))
  const h = Math.max(16, Math.round(nh * scale))
  state.addElement(
    createImageElement(src, nw, nh, {
      x: Math.max(0, Math.round(x - w / 2)),
      y: Math.max(0, Math.round(y - h / 2)),
      width: w,
      height: h,
    })
  )
}

// ── v0.11: audio/video elements ──────────────────────────────

/**
 * Upload an audio file to the media store, analyze it (waveform peaks +
 * BPM + beat grid — all baked into the element so every replica renders
 * and beat-syncs without the multi-MB file), and add it to the canvas.
 * onProgress reports upload chunks (0..1).
 */
export async function addAudioFromFile(
  file: File,
  onProgress?: (ratio: number) => void,
): Promise<void> {
  const { uploadMediaFile, mediaSrc } = await import('@/lib/media/media-client')
  const { analyzeAudioFile } = await import('@/lib/media/decode')
  const { createAudioElement } = await import('@/lib/types')
  const [handle, analysis] = await Promise.all([uploadMediaFile(file, onProgress), analyzeAudioFile(file)])
  const store = useEditorStore.getState()
  const w = Math.min(520, Math.max(360, store.width * 0.55))
  const pos = placement(w, 96, store.pages[store.currentPage].elements.length)
  store.addElement(
    createAudioElement(mediaSrc(handle.id), file.name.replace(/\.[^.]+$/, '').slice(0, 60), analysis.duration, {
      ...pos,
      width: Math.round(w),
      height: 96,
      peaks: analysis.peaks,
      bpm: analysis.bpm,
      beats: analysis.beats,
    })
  )
}

/**
 * Sound wave: shared insert path for bytes we hold in the browser —
 * stock previews (Freesound), pack sounds, voiceover recordings.
 * Uploads through the chunked media store, bakes the analysis in
 * (waveform + BPM + beats — beat sync works day one), and stores a
 * durable credit block on the element when one applies.
 */
async function addAudioBlob(
  blob: Blob,
  name: string,
  credit?: { provider: string; author: string; license: string; url: string },
  onProgress?: (ratio: number) => void,
): Promise<void> {
  const { uploadMediaFile, mediaSrc } = await import('@/lib/media/media-client')
  const { analyzeAudioFile } = await import('@/lib/media/decode')
  const { createAudioElement } = await import('@/lib/types')
  const file = new File([blob], name, { type: blob.type || 'audio/mpeg' })
  const [handle, analysis] = await Promise.all([uploadMediaFile(file, onProgress), analyzeAudioFile(file)])
  const store = useEditorStore.getState()
  const w = Math.min(520, Math.max(360, store.width * 0.55))
  const pos = placement(w, 96, store.pages[store.currentPage].elements.length)
  store.addElement(
    createAudioElement(mediaSrc(handle.id), name.replace(/\.[^.]+$/, '').slice(0, 60), analysis.duration, {
      ...pos,
      width: Math.round(w),
      height: 96,
      peaks: analysis.peaks,
      bpm: analysis.bpm,
      beats: analysis.beats,
      ...(credit ? { credit } : {}),
    })
  )
}

/**
 * Sound wave: insert a Freesound search result. Downloads the CC0
 * preview MP3 in the browser (the CDN answers CORS-open on GET),
 * then rides the shared audio insert — quota, dedupe, caps and the
 * full analysis all apply as-is.
 */
export async function addStockSound(
  sound: {
    id: string
    name: string
    preview: string
    credit: { provider: string; author: string; license: string; url: string }
  },
  onProgress?: (ratio: number) => void,
): Promise<void> {
  const blob = await fetch(sound.preview).then((r) => {
    if (!r.ok) throw new Error(`Download failed (${r.status}).`)
    return r.blob()
  })
  await addAudioBlob(blob, `${sound.id}.mp3`, sound.credit, onProgress)
}

/**
 * Sound wave: insert an offline pack sound as a native audio
 * element — the same bundled file the animation SFX player uses,
 * landing on the canvas so it can autoplay in preview/present and
 * ride video export (the per-animation sfxId triggers do not).
 */
export async function addSfxToCanvas(id: string): Promise<void> {
  const { sfxUrl, sfxById } = await import('@/lib/assets/sfx-pack')
  const def = sfxById(id)
  if (!def) return
  const blob = await fetch(sfxUrl(id)).then((r) => {
    if (!r.ok) throw new Error(`Could not load the sound (${r.status}).`)
    return r.blob()
  })
  await addAudioBlob(blob, `${def.label}.wav`, {
    provider: 'NAIXTE',
    author: 'NAIXTE sound pack',
    license: 'CC0 (synthesized for NAIXTE)',
    url: 'https://github.com/AhmatBadrunNiam/naixte',
  })
}

/**
 * Sound wave: persist a voiceover recording (MediaRecorder blob
 * from the Audio panel) through the shared audio insert path.
 * Carries the "recorded by the author" credit block.
 */
export async function addVoiceoverRecording(blob: Blob): Promise<void> {
  const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('webm') ? 'webm' : 'audio'
  await addAudioBlob(blob, `voiceover-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.${ext}`, {
    provider: 'NAIXTE',
    author: 'Recorded in the editor',
    license: 'Yours — recorded locally, stored in your media library',
    url: 'https://github.com/AhmatBadrunNiam/naixte',
  })
}

/** Upload a video file, capture its poster frame, and add it to the canvas. */
export async function addVideoFromFile(
  file: File,
  onProgress?: (ratio: number) => void,
): Promise<void> {
  const { uploadMediaFile, mediaSrc } = await import('@/lib/media/media-client')
  const { probeVideoFile } = await import('@/lib/media/decode')
  const { createVideoElement } = await import('@/lib/types')
  const [handle, probe] = await Promise.all([uploadMediaFile(file, onProgress), probeVideoFile(file)])
  const store = useEditorStore.getState()
  const maxW = store.width * 0.7
  const w = Math.round(Math.min(maxW, Math.max(200, probe.naturalWidth || 480)))
  const h = Math.round(probe.naturalWidth ? (w * probe.naturalHeight) / probe.naturalWidth : w * 0.5625)
  const pos = placement(w, h, store.pages[store.currentPage].elements.length)
  store.addElement(
    createVideoElement(mediaSrc(handle.id), probe.poster, probe.duration, probe.naturalWidth, probe.naturalHeight, {
      ...pos,
      width: w,
      height: h,
    })
  )
}

// ── v0.14 (D1): the persistent uploads library ──────────────

/** Rasterize an SVG File to a crisp PNG File so it passes the CWE-79 raster-only
 *  media store allowlist and renders identically across Canvas, PDF, PPTX, and Video. */
async function rasterizeSvgFileToPng(file: File): Promise<{ file: File; w: number; h: number }> {
  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new window.Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('Could not decode SVG file'))
      i.src = objectUrl
    })
    const baseW = img.naturalWidth || 1024
    const baseH = img.naturalHeight || 1024
    const scale = Math.min(2048 / Math.max(baseW, baseH), Math.max(1, 1024 / Math.max(baseW, baseH)))
    const w = Math.max(16, Math.round(baseW * scale))
    const h = Math.max(16, Math.round(baseH * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    ctx.drawImage(img, 0, 0, w, h)
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), 'image/png'))
    if (!blob) throw new Error('Could not convert SVG to PNG')
    const pngName = file.name.replace(/\.svg$/i, '') + '.png'
    return { file: new File([blob], pngName, { type: 'image/png' }), w, h }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

/** Probe natural dimensions of a local File before/alongside server upload. */
async function probeLocalImageFile(file: File): Promise<{ w: number; h: number } | null> {
  try {
    if (typeof createImageBitmap === 'function') {
      const bmp = await createImageBitmap(file)
      const res = bmp.width > 0 && bmp.height > 0 ? { w: bmp.width, h: bmp.height } : null
      bmp.close()
      if (res) return res
    }
  } catch {
    /* fallback to object URL */
  }
  if (typeof URL === 'undefined' || typeof window === 'undefined') return null
  const url = URL.createObjectURL(file)
  try {
    const dims = await probeImageSize(url)
    return dims.w > 0 && dims.h > 0 ? dims : null
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Upload an image through the media store (NOT document embedding):
 * the original bytes land server-side — sha256-deduped within the
 * account, quota-counted, and listed in the Uploads panel from the
 * database. Returns the element-facing src + natural dimensions.
 */
export async function uploadImageToLibrary(
  file: File,
  onProgress?: (ratio: number) => void,
): Promise<{ id: string; src: string; w: number; h: number }> {
  if (inferMediaKind(file) !== 'image') throw new Error('Not an image')
  const { uploadMediaFile, mediaSrc } = await import('@/lib/media/media-client')
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)
  let uploadFile = file
  let localDims: { w: number; h: number } | null = null
  if (isSvg) {
    const raster = await rasterizeSvgFileToPng(file)
    uploadFile = raster.file
    localDims = { w: raster.w, h: raster.h }
  } else {
    localDims = await probeLocalImageFile(file)
  }
  const handle = await uploadMediaFile(uploadFile, onProgress)
  const src = mediaSrc(handle.id)
  const dims = localDims ?? (await probeImageSize(src))
  return { id: handle.id, src, w: dims.w, h: dims.h }
}

/** natural dimensions of an image URL (same-origin media or data). */
export function probeImageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new window.Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve({ w: img.naturalWidth || 500, h: img.naturalHeight || 500 })
    img.onerror = () => resolve({ w: 500, h: 500 })
    img.src = src
  })
}

/** Insert an image that already lives in the media store (library). */
export function addImageFromLibrary(id: string, w: number, h: number) {
  addImageFromSrc(`/api/media/${id}`, w, h)
}

/**
 * Insert audio that already lives in the media store — the element
 * references the served URL; duration is probed from the fetched blob
 * (the store keeps bytes, not metadata).
 */
export async function addAudioFromLibrary(id: string, name: string): Promise<void> {
  const { analyzeAudioFile } = await import('@/lib/media/decode')
  const { createAudioElement } = await import('@/lib/types')
  const blob = await fetch(`/api/media/${id}`).then((r) => {
    if (!r.ok) throw new Error('Media unavailable')
    return r.blob()
  })
  const analysis = await analyzeAudioFile(new File([blob], name || 'audio', { type: blob.type }))
  const store = useEditorStore.getState()
  const w = Math.min(520, Math.max(360, store.width * 0.55))
  const pos = placement(w, 96, store.pages[store.currentPage].elements.length)
  store.addElement(
    createAudioElement(`/api/media/${id}`, (name || 'Audio').replace(/\.[^.]+$/, '').slice(0, 60), analysis.duration, {
      ...pos,
      width: Math.round(w),
      height: 96,
      peaks: analysis.peaks,
      bpm: analysis.bpm,
      beats: analysis.beats,
    })
  )
}

/** Insert video that already lives in the media store (library). */
export async function addVideoFromLibrary(id: string, name: string): Promise<void> {
  const { probeVideoFile } = await import('@/lib/media/decode')
  const { createVideoElement } = await import('@/lib/types')
  const blob = await fetch(`/api/media/${id}`).then((r) => {
    if (!r.ok) throw new Error('Media unavailable')
    return r.blob()
  })
  const probe = await probeVideoFile(new File([blob], name || 'video', { type: blob.type }))
  const store = useEditorStore.getState()
  const maxW = store.width * 0.7
  const w = Math.round(Math.min(maxW, Math.max(200, probe.naturalWidth || 480)))
  const h = Math.round(probe.naturalWidth ? (w * probe.naturalHeight) / probe.naturalWidth : w * 0.5625)
  const pos = placement(w, h, store.pages[store.currentPage].elements.length)
  store.addElement(
    createVideoElement(`/api/media/${id}`, probe.poster, probe.duration, probe.naturalWidth, probe.naturalHeight, {
      ...pos,
      width: w,
      height: h,
    })
  )
}

// ── v0.15 (R6): stock videos ─────────────────────────────────

/**
 * Download a stock-video rendition in the BROWSER (both provider
 * CDNs answer Access-Control-Allow-Origin: * on GET — verified
 * empirically, see src/lib/stock-video.ts) and ride the existing
 * upload → probe → element path, so quota, sha256 dedupe, the
 * 32 MB cap, poster capture and the R3 export semantics all apply
 * unchanged. The rendition list is a LADDER: when the media store
 * rejects the primary (size cap 413, quota) or a download fails,
 * the next smaller rendition is tried; the FIRST error is rethrown
 * once every tier fails. The sanitized credit block is stored
 * durably on the element (toast + properties bar surface it).
 */
export async function addStockVideo(
  stock: {
    id: string
    mp4: string
    alternates: string[]
    width: number
    height: number
    credit: { provider: string; author: string; license: string; url: string }
  },
  onProgress?: (ratio: number) => void,
): Promise<void> {
  const { uploadMediaFile, mediaSrc } = await import('@/lib/media/media-client')
  const { probeVideoFile } = await import('@/lib/media/decode')
  const { createVideoElement } = await import('@/lib/types')

  let firstError: unknown = null
  for (const url of [stock.mp4, ...stock.alternates]) {
    try {
      const blob = await fetch(url).then((r) => {
        if (!r.ok) throw new Error(`Download failed (${r.status}).`)
        return r.blob()
      })
      const file = new File([blob], `${stock.id}.mp4`, { type: blob.type || 'video/mp4' })
      const [handle, probe] = await Promise.all([uploadMediaFile(file, onProgress), probeVideoFile(file)])

      const store = useEditorStore.getState()
      const naturalW = probe.naturalWidth || stock.width || 480
      const naturalH = probe.naturalHeight || stock.height || Math.round(naturalW * 0.5625)
      const maxW = store.width * 0.7
      const w = Math.round(Math.min(maxW, Math.max(200, naturalW)))
      const h = Math.round((w * naturalH) / naturalW)
      const pos = placement(w, h, store.pages[store.currentPage].elements.length)
      store.addElement(
        createVideoElement(mediaSrc(handle.id), probe.poster, probe.duration, naturalW, naturalH, {
          ...pos,
          width: w,
          height: h,
          credit: stock.credit,
        })
      )
      return
    } catch (err) {
      firstError ??= err
    }
  }
  throw firstError instanceof Error ? firstError : new Error('Could not add the stock video.')
}

/** v0.16.4 (A4): insert a stock PHOTO from the Photos panel's search
 *  (Pexels/Pixabay). The addStockVideo pattern one class over: download
 *  the preferred rendition in the browser (provider CDNs are CORS-open),
 *  ride the existing chunked media store (quota, sha256 dedupe, size cap
 *  all apply), probe the REAL dimensions from the bytes, and store the
 *  durable credit on the element. The alternates ladder retries smaller
 *  renditions when the store's cap rejects the primary. */
export async function addStockPhoto(
  stock: {
    id: string
    download: string
    alternates: string[]
    width: number
    height: number
    credit: { provider: string; author: string; license: string; url: string }
  },
  onProgress?: (ratio: number) => void,
): Promise<void> {
  const { uploadMediaFile, mediaSrc } = await import('@/lib/media/media-client')
  const { createImageElement } = await import('@/lib/types')

  let firstError: unknown = null
  for (const url of [stock.download, ...stock.alternates]) {
    try {
      const blob = await fetch(url).then((r) => {
        if (!r.ok) throw new Error(`Download failed (${r.status}).`)
        return r.blob()
      })
      // real dimensions from the actual bytes — provider metadata is a
      // hint, the blob is the truth (createImageBitmap, with a metadata
      // fallback for engines without it)
      let naturalW = stock.width || 1200
      let naturalH = stock.height || 800
      try {
        const bmp = await createImageBitmap(blob)
        naturalW = bmp.width || naturalW
        naturalH = bmp.height || naturalH
        bmp.close()
      } catch {
        /* keep the metadata dims */
      }
      const file = new File([blob], `${stock.id}.jpg`, { type: blob.type || 'image/jpeg' })
      const handle = await uploadMediaFile(file, onProgress)

      const store = useEditorStore.getState()
      const maxW = store.width * 0.7
      const maxH = store.height * 0.7
      const scale = Math.min(maxW / naturalW, maxH / naturalH, 1)
      const w = Math.round(naturalW * scale)
      const h = Math.round(naturalH * scale)
      const pos = placement(w, h, store.pages[store.currentPage].elements.length)
      store.addElement(
        createImageElement(mediaSrc(handle.id), naturalW, naturalH, {
          ...pos,
          width: w,
          height: h,
          credit: stock.credit,
        })
      )
      return
    } catch (err) {
      firstError ??= err
    }
  }
  throw firstError instanceof Error ? firstError : new Error('Could not add the stock photo.')
}

/** v0.19 (Wave 4): insert an AI-GENERATED video (the /api/ai/video
 *  proxy URL). Same pipeline as stock video: download the bytes in the
 *  browser, ride the chunked media store (quota, dedupe, size cap),
 *  probe the real dimensions + first-frame poster, place it. No credit
 *  block — the element is the user's own generation. */
export async function addGeneratedVideo(url: string, onProgress?: (ratio: number) => void): Promise<void> {
  const { uploadMediaFile, mediaSrc } = await import('@/lib/media/media-client')
  const { probeVideoFile } = await import('@/lib/media/decode')
  const { createVideoElement } = await import('@/lib/types')

  const blob = await fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Download failed (${r.status}).`)
    return r.blob()
  })
  const file = new File([blob], `ai-video-${Date.now()}.mp4`, { type: blob.type || 'video/mp4' })
  const [handle, probe] = await Promise.all([uploadMediaFile(file, onProgress), probeVideoFile(file)])

  const store = useEditorStore.getState()
  const naturalW = probe.naturalWidth || 1024
  const naturalH = probe.naturalHeight || 576
  const maxW = store.width * 0.7
  const w = Math.round(Math.min(maxW, Math.max(200, naturalW)))
  const h = Math.round((w * naturalH) / naturalW)
  const pos = placement(w, h, store.pages[store.currentPage].elements.length)
  store.addElement(
    createVideoElement(mediaSrc(handle.id), probe.poster, probe.duration, naturalW, naturalH, {
      ...pos,
      width: w,
      height: h,
    }),
  )
}
