/**
 * Shared pure domain engine for all 10 Canva-parity power features.
 * Single source of truth consumed by BOTH:
 *   - Track 1 (Priority): NAIXTE MCP AI tools (`src/naixte/mcp/tools.ts`)
 *   - Track 2: Human Web App UI (`src/store/editor-store.ts`, `PropertiesBar`,
 *     `GridViewOverlay`, `FindReplaceDialog`, `QuickInsertPalette`, `LayersPanel`, `CanvasStage`)
 *
 * Pure & side-effect free: runs identically in Node (MCP server / Vitest) and Browser.
 */

import {
  createChartElement,
  createFrameElement,
  createLineElement,
  createShapeElement,
  createTableElement,
  createTextElement,
  uid,
  type AnyElement,
  type ChartElement,
  type GroupElement,
  type ImageElement,
  type LineElement,
  type PageData,
  type ShadowConfig,
  type ShapeElement,
  type TableElement,
  type TextElement,
} from '@/lib/types'
import { buildDiagramElements, type DiagramKind, type DiagramThemeId } from '@/lib/diagrams'
import { reconcileSpans } from '@/lib/rich-text'

// ── Feature 1: Reorder Pages ──────────────────────────────────

/** Move page at `fromIndex` to `toIndex`, returning a new PageData array. */
export function movePageInList(pages: PageData[], fromIndex: number, toIndex: number): PageData[] {
  if (fromIndex === toIndex) return pages
  if (fromIndex < 0 || fromIndex >= pages.length) return pages
  const clampedTo = Math.max(0, Math.min(pages.length - 1, toIndex))
  if (fromIndex === clampedTo) return pages
  const next = [...pages]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(clampedTo, 0, moved)
  return next
}

// ── Feature 2: Find & Replace Text ────────────────────────────

export interface TextMatchHit {
  pageIndex: number
  pageId: string
  elementId: string
  /** Present when the match lives inside a group child */
  parentGroupId?: string
  /** Present when the match lives inside a table cell */
  cellIndex?: number
  field: 'text' | 'label' | 'cell'
  snippet: string
  count: number
}

export interface FindTextOptions {
  caseSensitive?: boolean
  wholeWord?: boolean
  /** 0-based page indices to search; omit to search all pages */
  pageIndices?: number[]
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function buildFindRegex(query: string, opts?: { caseSensitive?: boolean; wholeWord?: boolean }): RegExp | null {
  if (!query) return null
  const escaped = escapeRegExp(query)
  const pattern = opts?.wholeWord ? `\\b${escaped}\\b` : escaped
  const flags = opts?.caseSensitive ? 'g' : 'gi'
  return new RegExp(pattern, flags)
}

function makeSnippet(text: string, rx: RegExp): { snippet: string; count: number } {
  rx.lastIndex = 0
  let count = 0
  let firstIdx = -1
  let firstLen = 0
  let m: RegExpExecArray | null
  while ((m = rx.exec(text)) !== null) {
    if (firstIdx === -1) {
      firstIdx = m.index
      firstLen = m[0].length
    }
    count++
    if (m[0].length === 0) rx.lastIndex++
  }
  if (count === 0) return { snippet: '', count: 0 }
  const start = Math.max(0, firstIdx - 22)
  const end = Math.min(text.length, firstIdx + firstLen + 30)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  return { snippet: `${prefix}${text.slice(start, end).replace(/\s+/g, ' ')}${suffix}`, count }
}

/** Find all text matches across pages (text, shape labels, connector labels, table cells, group children). */
export function findTextInPages(pages: PageData[], query: string, opts?: FindTextOptions): TextMatchHit[] {
  const rx = buildFindRegex(query, opts)
  if (!rx) return []
  const allowed = opts?.pageIndices ? new Set(opts.pageIndices) : null
  const hits: TextMatchHit[] = []

  const scanElement = (el: AnyElement, pageIndex: number, pageId: string, parentGroupId?: string) => {
    if (el.type === 'text') {
      const { snippet, count } = makeSnippet(el.text, rx)
      if (count > 0) hits.push({ pageIndex, pageId, elementId: el.id, parentGroupId, field: 'text', snippet, count })
    } else if (
      (el.type === 'rect' || el.type === 'ellipse' || el.type === 'triangle' || el.type === 'star' || el.type === 'polygon' || el.type === 'path') &&
      el.text
    ) {
      const { snippet, count } = makeSnippet(el.text, rx)
      if (count > 0) hits.push({ pageIndex, pageId, elementId: el.id, parentGroupId, field: 'text', snippet, count })
    } else if (el.type === 'line' && el.label) {
      const { snippet, count } = makeSnippet(el.label, rx)
      if (count > 0) hits.push({ pageIndex, pageId, elementId: el.id, parentGroupId, field: 'label', snippet, count })
    } else if (el.type === 'table') {
      el.cells.forEach((cell, cellIndex) => {
        if (!cell.text) return
        const { snippet, count } = makeSnippet(cell.text, rx)
        if (count > 0) {
          hits.push({ pageIndex, pageId, elementId: el.id, parentGroupId, cellIndex, field: 'cell', snippet, count })
        }
      })
    } else if (el.type === 'group') {
      for (const child of el.children) scanElement(child, pageIndex, pageId, el.id)
    }
  }

  pages.forEach((page, pageIndex) => {
    if (allowed && !allowed.has(pageIndex)) return
    for (const el of page.elements) scanElement(el, pageIndex, page.id)
  })
  return hits
}

export interface ReplaceTextResult {
  pages: PageData[]
  replacements: number
  elementsChanged: number
  pagesChanged: number[]
}

/** Replace all (or targeted element) text matches cleanly across pages, reconciling rich-text spans. */
export function replaceTextInPages(
  pages: PageData[],
  query: string,
  replacement: string,
  opts?: FindTextOptions & { targetElementId?: string; targetCellIndex?: number }
): ReplaceTextResult {
  const rx = buildFindRegex(query, opts)
  if (!rx) return { pages, replacements: 0, elementsChanged: 0, pagesChanged: [] }
  const allowed = opts?.pageIndices ? new Set(opts.pageIndices) : null

  let replacements = 0
  let elementsChanged = 0
  const pagesChangedSet = new Set<number>()

  const replaceStr = (s: string): { next: string; count: number } => {
    let count = 0
    const next = s.replace(rx, () => {
      count++
      return replacement
    })
    return { next, count }
  }

  const patchEl = (el: AnyElement, pageIndex: number): AnyElement => {
    const targeted = !opts?.targetElementId || opts.targetElementId === el.id
    if (el.type === 'text' && targeted) {
      const { next, count } = replaceStr(el.text)
      if (count === 0) return el
      replacements += count
      elementsChanged++
      pagesChangedSet.add(pageIndex)
      const nextSpans = el.spans ? reconcileSpans(el.spans, el.text, next) : el.spans
      return { ...el, text: next, ...(nextSpans !== undefined ? { spans: nextSpans } : {}) }
    }
    if (
      targeted &&
      (el.type === 'rect' || el.type === 'ellipse' || el.type === 'triangle' || el.type === 'star' || el.type === 'polygon' || el.type === 'path') &&
      el.text
    ) {
      const { next, count } = replaceStr(el.text)
      if (count === 0) return el
      replacements += count
      elementsChanged++
      pagesChangedSet.add(pageIndex)
      return { ...el, text: next }
    }
    if (targeted && el.type === 'line' && el.label) {
      const { next, count } = replaceStr(el.label)
      if (count === 0) return el
      replacements += count
      elementsChanged++
      pagesChangedSet.add(pageIndex)
      return { ...el, label: next }
    }
    if (targeted && el.type === 'table') {
      let tableCount = 0
      const cells = el.cells.map((c, ci) => {
        if (opts?.targetCellIndex !== undefined && opts.targetCellIndex !== ci) return c
        if (!c.text) return c
        const { next, count } = replaceStr(c.text)
        if (count === 0) return c
        tableCount += count
        return { ...c, text: next }
      })
      if (tableCount === 0) return el
      replacements += tableCount
      elementsChanged++
      pagesChangedSet.add(pageIndex)
      return { ...el, cells }
    }
    if (el.type === 'group') {
      let groupDirty = false
      const children = el.children.map((c) => {
        const updated = patchEl(c, pageIndex)
        if (updated !== c) groupDirty = true
        return updated
      })
      return groupDirty ? { ...el, children } : el
    }
    return el
  }

  const nextPages = pages.map((p, pi) => {
    if (allowed && !allowed.has(pi)) return p
    let pageDirty = false
    const elements = p.elements.map((el) => {
      const updated = patchEl(el, pi)
      if (updated !== el) pageDirty = true
      return updated
    })
    return pageDirty ? { ...p, elements } : p
  })

  return {
    pages: nextPages,
    replacements,
    elementsChanged,
    pagesChanged: [...pagesChangedSet].sort((a, b) => a - b),
  }
}

// ── Feature 3: Document Colors + "Change All" ─────────────────

export function normalizeHexColor(c: unknown): string | null {
  if (typeof c !== 'string') return null
  const s = c.trim()
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toUpperCase()
  const m3 = /^#([0-9a-f]{3})$/i.exec(s)
  if (m3) {
    const [r, g, b] = m3[1].split('')
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase()
  }
  return null
}

export interface DocumentColorUsage {
  color: string
  count: number
}

/** Extract all unique hex colors currently used in the design, sorted by usage frequency descending. */
export function extractDocumentColors(pages: PageData[]): DocumentColorUsage[] {
  const counts = new Map<string, number>()
  const add = (raw: unknown) => {
    const h = normalizeHexColor(raw)
    if (!h) return
    counts.set(h, (counts.get(h) ?? 0) + 1)
  }

  const scanEl = (el: AnyElement) => {
    switch (el.type) {
      case 'text':
        add(el.fill)
        if (el.fillGradient) {
          add(el.fillGradient.from)
          add(el.fillGradient.to)
        }
        if (el.effectBackground) add(el.effectBackground)
        el.spans?.forEach((sp) => add(sp.color))
        break
      case 'rect':
      case 'ellipse':
      case 'triangle':
      case 'star':
      case 'polygon':
      case 'path':
        add(el.fill)
        add(el.stroke)
        add(el.textColor)
        if (el.fillGradient) {
          add(el.fillGradient.from)
          add(el.fillGradient.to)
        }
        break
      case 'line':
        add(el.stroke)
        add(el.labelColor)
        break
      case 'stroke':
        add(el.stroke)
        break
      case 'image':
        add(el.tintColor)
        add(el.borderColor)
        break
      case 'table':
        add(el.fill)
        add(el.headerFill)
        add(el.headerTextColor)
        add(el.textColor)
        add(el.borderColor)
        el.cells.forEach((c) => add(c.fill))
        break
      case 'chart':
        add(el.fill)
        add(el.textColor)
        el.series.forEach((sr) => add(sr.color))
        break
      case 'frame':
        add(el.fill)
        break
      case 'embed':
        add(el.tint)
        break
      case 'group':
        el.children.forEach(scanEl)
        break
    }
  }

  for (const p of pages) {
    if (p.background.type === 'solid') add(p.background.color)
    else if (p.background.type === 'gradient') {
      add(p.background.from)
      add(p.background.to)
    } else if (p.background.fallbackColor) {
      add(p.background.fallbackColor)
    }
    for (const el of p.elements) scanEl(el)
  }

  return [...counts.entries()]
    .map(([color, count]) => ({ color, count }))
    .sort((a, b) => b.count - a.count)
}

export interface ReplaceColorOptions {
  pageIndices?: number[]
  includeBackgrounds?: boolean
  includeStrokes?: boolean
  includeImages?: boolean
}

export interface ReplaceColorResult {
  pages: PageData[]
  changes: number
  pagesChanged: number[]
}

/** Canva "Change All": swap every occurrence of `fromColor` to `toColor` across the selected pages (or whole deck). */
export function replaceColorInPages(
  pages: PageData[],
  fromColor: string,
  toColor: string,
  opts?: ReplaceColorOptions
): ReplaceColorResult {
  const fromNorm = normalizeHexColor(fromColor)
  const toNorm = normalizeHexColor(toColor)
  if (!fromNorm || !toNorm || fromNorm === toNorm) {
    return { pages, changes: 0, pagesChanged: [] }
  }
  const allowed = opts?.pageIndices ? new Set(opts.pageIndices) : null
  const incBg = opts?.includeBackgrounds !== false
  const incStroke = opts?.includeStrokes !== false
  const incImg = opts?.includeImages !== false

  let changes = 0
  const pagesChangedSet = new Set<number>()

  const swap = (val: string | null | undefined, pageIndex: number): string | undefined => {
    if (!val) return undefined
    if (normalizeHexColor(val) === fromNorm) {
      changes++
      pagesChangedSet.add(pageIndex)
      return toNorm
    }
    return undefined
  }

  const patchEl = (el: AnyElement, pi: number): AnyElement => {
    switch (el.type) {
      case 'text': {
        const nextFill = swap(el.fill, pi)
        const nextEffBg = swap(el.effectBackground, pi)
        let gradChanged = false
        let nextGrad = el.fillGradient
        if (el.fillGradient) {
          const gf = swap(el.fillGradient.from, pi)
          const gt = swap(el.fillGradient.to, pi)
          if (gf || gt) {
            gradChanged = true
            nextGrad = { ...el.fillGradient, from: gf ?? el.fillGradient.from, to: gt ?? el.fillGradient.to }
          }
        }
        let spansChanged = false
        const nextSpans = el.spans?.map((sp) => {
          const sc = swap(sp.color, pi)
          if (!sc) return sp
          spansChanged = true
          return { ...sp, color: sc }
        })
        if (!nextFill && !nextEffBg && !gradChanged && !spansChanged) return el
        return {
          ...el,
          ...(nextFill ? { fill: nextFill } : {}),
          ...(nextEffBg ? { effectBackground: nextEffBg } : {}),
          ...(gradChanged ? { fillGradient: nextGrad } : {}),
          ...(spansChanged ? { spans: nextSpans } : {}),
        }
      }
      case 'rect':
      case 'ellipse':
      case 'triangle':
      case 'star':
      case 'polygon':
      case 'path': {
        const nextFill = swap(el.fill, pi)
        const nextStroke = incStroke ? swap(el.stroke, pi) : undefined
        const nextTextColor = swap(el.textColor, pi)
        let gradChanged = false
        let nextGrad = el.fillGradient
        if (el.fillGradient) {
          const gf = swap(el.fillGradient.from, pi)
          const gt = swap(el.fillGradient.to, pi)
          if (gf || gt) {
            gradChanged = true
            nextGrad = { ...el.fillGradient, from: gf ?? el.fillGradient.from, to: gt ?? el.fillGradient.to }
          }
        }
        if (!nextFill && !nextStroke && !nextTextColor && !gradChanged) return el
        return {
          ...el,
          ...(nextFill ? { fill: nextFill } : {}),
          ...(nextStroke ? { stroke: nextStroke } : {}),
          ...(nextTextColor ? { textColor: nextTextColor } : {}),
          ...(gradChanged ? { fillGradient: nextGrad } : {}),
        }
      }
      case 'line': {
        const nextStroke = incStroke ? swap(el.stroke, pi) : undefined
        const nextLabel = swap(el.labelColor, pi)
        if (!nextStroke && !nextLabel) return el
        return { ...el, ...(nextStroke ? { stroke: nextStroke } : {}), ...(nextLabel ? { labelColor: nextLabel } : {}) }
      }
      case 'stroke': {
        const nextStroke = incStroke ? swap(el.stroke, pi) : undefined
        return nextStroke ? { ...el, stroke: nextStroke } : el
      }
      case 'image': {
        if (!incImg) return el
        const nextTint = swap(el.tintColor, pi)
        const nextBorder = incStroke ? swap(el.borderColor, pi) : undefined
        if (!nextTint && !nextBorder) return el
        return { ...el, ...(nextTint ? { tintColor: nextTint } : {}), ...(nextBorder ? { borderColor: nextBorder } : {}) }
      }
      case 'table': {
        const nextFill = swap(el.fill, pi)
        const nextHeaderFill = swap(el.headerFill, pi)
        const nextHeaderText = swap(el.headerTextColor, pi)
        const nextText = swap(el.textColor, pi)
        const nextBorder = incStroke ? swap(el.borderColor, pi) : undefined
        let cellsDirty = false
        const cells = el.cells.map((c) => {
          const cf = swap(c.fill, pi)
          if (!cf) return c
          cellsDirty = true
          return { ...c, fill: cf }
        })
        if (!nextFill && !nextHeaderFill && !nextHeaderText && !nextText && !nextBorder && !cellsDirty) return el
        return {
          ...el,
          ...(nextFill ? { fill: nextFill } : {}),
          ...(nextHeaderFill ? { headerFill: nextHeaderFill } : {}),
          ...(nextHeaderText ? { headerTextColor: nextHeaderText } : {}),
          ...(nextText ? { textColor: nextText } : {}),
          ...(nextBorder ? { borderColor: nextBorder } : {}),
          ...(cellsDirty ? { cells } : {}),
        }
      }
      case 'chart': {
        const nextFill = swap(el.fill, pi)
        const nextText = swap(el.textColor, pi)
        let sDirty = false
        const series = el.series.map((sr) => {
          const sc = swap(sr.color, pi)
          if (!sc) return sr
          sDirty = true
          return { ...sr, color: sc }
        })
        if (!nextFill && !nextText && !sDirty) return el
        return {
          ...el,
          ...(nextFill ? { fill: nextFill } : {}),
          ...(nextText ? { textColor: nextText } : {}),
          ...(sDirty ? { series } : {}),
        }
      }
      case 'frame': {
        const nextFill = swap(el.fill, pi)
        return nextFill ? { ...el, fill: nextFill } : el
      }
      case 'embed': {
        const nextTint = swap(el.tint, pi)
        return nextTint ? { ...el, tint: nextTint } : el
      }
      case 'group': {
        let gDirty = false
        const children = el.children.map((c) => {
          const updated = patchEl(c, pi)
          if (updated !== c) gDirty = true
          return updated
        })
        return gDirty ? { ...el, children } : el
      }
      default:
        return el
    }
  }

  const nextPages = pages.map((p, pi) => {
    if (allowed && !allowed.has(pi)) return p
    let pageDirty = false
    let background = p.background
    if (incBg) {
      if (background.type === 'solid') {
        const nc = swap(background.color, pi)
        if (nc) {
          background = { type: 'solid', color: nc }
          pageDirty = true
        }
      } else if (background.type === 'gradient') {
        const nf = swap(background.from, pi)
        const nt = swap(background.to, pi)
        if (nf || nt) {
          background = { ...background, from: nf ?? background.from, to: nt ?? background.to }
          pageDirty = true
        }
      } else if (background.fallbackColor) {
        const nf = swap(background.fallbackColor, pi)
        if (nf) {
          background = { ...background, fallbackColor: nf }
          pageDirty = true
        }
      }
    }
    const elements = p.elements.map((el) => {
      const updated = patchEl(el, pi)
      if (updated !== el) pageDirty = true
      return updated
    })
    return pageDirty ? { ...p, background, elements } : p
  })

  return {
    pages: nextPages,
    changes,
    pagesChanged: [...pagesChangedSet].sort((a, b) => a - b),
  }
}

// ── Feature 4: Batch Style Multi-Select ───────────────────────

export interface BatchStylePatch {
  color?: string
  strokeColor?: string
  strokeWidth?: number
  fontFamily?: string
  fontSize?: number
  bold?: boolean
  italic?: boolean
  opacity?: number
  cornerRadius?: number
  shadow?: ShadowConfig
}

/** Intelligently apply a batch style patch to heterogeneous selected elements. */
export function applyBatchStyleToElement(el: AnyElement, patch: BatchStylePatch): AnyElement {
  let out: AnyElement = { ...el }
  if (patch.opacity !== undefined) {
    out = { ...out, opacity: Math.max(0, Math.min(1, patch.opacity)) }
  }
  if (patch.shadow !== undefined) {
    out = { ...out, shadow: patch.shadow }
  }
  if (out.type === 'text') {
    const t: TextElement = { ...out }
    if (patch.color) {
      t.fill = patch.color
      t.fillGradient = null
    }
    if (patch.fontFamily) t.fontFamily = patch.fontFamily
    if (patch.fontSize !== undefined) t.fontSize = Math.max(6, Math.min(400, patch.fontSize))
    if (patch.bold !== undefined) t.bold = patch.bold
    if (patch.italic !== undefined) t.italic = patch.italic
    return t
  }
  if (out.type === 'rect' || out.type === 'ellipse' || out.type === 'triangle' || out.type === 'star' || out.type === 'polygon' || out.type === 'path') {
    const s: ShapeElement = { ...out }
    if (patch.color) {
      s.fill = patch.color
      s.fillGradient = null
    }
    if (patch.strokeColor !== undefined) s.stroke = patch.strokeColor
    if (patch.strokeWidth !== undefined) s.strokeWidth = Math.max(0, patch.strokeWidth)
    if (patch.cornerRadius !== undefined) s.cornerRadius = Math.max(0, patch.cornerRadius)
    if (patch.fontFamily) s.fontFamily = patch.fontFamily
    if (patch.fontSize !== undefined) s.fontSize = Math.max(6, Math.min(200, patch.fontSize))
    if (patch.bold !== undefined) s.bold = patch.bold
    return s
  }
  if (out.type === 'line') {
    const l: LineElement = { ...out }
    if (patch.color) l.stroke = patch.color
    if (patch.strokeColor) l.stroke = patch.strokeColor
    if (patch.strokeWidth !== undefined) l.strokeWidth = Math.max(1, patch.strokeWidth)
    return l
  }
  if (out.type === 'stroke') {
    return {
      ...out,
      ...(patch.color ? { stroke: patch.color } : {}),
      ...(patch.strokeColor ? { stroke: patch.strokeColor } : {}),
      ...(patch.strokeWidth !== undefined ? { strokeWidth: Math.max(1, patch.strokeWidth) } : {}),
    }
  }
  if (out.type === 'image') {
    const im: ImageElement = { ...out }
    if (patch.color) {
      im.tintColor = patch.color
      im.tintOpacity = im.tintOpacity ?? 1
    }
    if (patch.strokeColor !== undefined) im.borderColor = patch.strokeColor
    if (patch.strokeWidth !== undefined) im.borderWidth = Math.max(0, patch.strokeWidth)
    if (patch.cornerRadius !== undefined) im.radius = Math.max(0, patch.cornerRadius)
    return im
  }
  if (out.type === 'group') {
    return {
      ...out,
      children: out.children.map((c) => applyBatchStyleToElement(c, patch)),
    }
  }
  return out
}

// ── Feature 5: Quick-Insert (`/`) Presets ─────────────────────

export type QuickInsertPresetId =
  | 'heading'
  | 'subheading'
  | 'body'
  | 'rect'
  | 'rounded-card'
  | 'circle'
  | 'pill-badge'
  | 'arrow'
  | 'elbow-arrow'
  | 'curved-arrow'
  | 'table'
  | 'bar-chart'
  | 'donut-chart'
  | 'frame'
  | 'diagram-fishbone'
  | 'diagram-timeline'
  | 'diagram-hierarchy'
  | 'diagram-decision-tree'

export interface QuickInsertItemDef {
  id: QuickInsertPresetId
  label: string
  category: 'Text' | 'Shapes' | 'Connectors' | 'Data' | 'Diagrams'
  keywords: string[]
  description: string
}

export const QUICK_INSERT_ITEMS: readonly QuickInsertItemDef[] = [
  { id: 'heading', label: 'Heading', category: 'Text', keywords: ['text', 'title', 'h1', 'judul'], description: 'Bold headline text' },
  { id: 'subheading', label: 'Subheading', category: 'Text', keywords: ['text', 'subtitle', 'h2', 'subjudul'], description: 'Section subtitle text' },
  { id: 'body', label: 'Body text', category: 'Text', keywords: ['text', 'paragraph', 'teks', 'isi'], description: 'Clean body paragraph' },
  { id: 'rect', label: 'Rectangle', category: 'Shapes', keywords: ['box', 'square', 'kotak', 'shape'], description: 'Solid rectangle shape' },
  { id: 'rounded-card', label: 'KPI Card', category: 'Shapes', keywords: ['card', 'kartu', 'panel', 'box'], description: 'Rounded card with label' },
  { id: 'circle', label: 'Circle / Node', category: 'Shapes', keywords: ['ellipse', 'oval', 'lingkaran', 'bulat'], description: 'Circle shape' },
  { id: 'pill-badge', label: 'Pill Badge', category: 'Shapes', keywords: ['tag', 'chip', 'label', 'badge'], description: 'Rounded category pill' },
  { id: 'arrow', label: 'Straight Arrow', category: 'Connectors', keywords: ['line', 'panah', 'garis', 'connector'], description: 'Smart straight connector arrow' },
  { id: 'elbow-arrow', label: 'Elbow Connector', category: 'Connectors', keywords: ['orthogonal', 'flowchart', 'siku', 'panah'], description: '90° elbow flowchart connector' },
  { id: 'curved-arrow', label: 'Curved Arrow', category: 'Connectors', keywords: ['curve', 'lengkung', 'panah'], description: 'Smooth curved connector arrow' },
  { id: 'table', label: 'Table (3×3)', category: 'Data', keywords: ['grid', 'tabel', 'data', 'matrix'], description: 'Editable 3×3 data table' },
  { id: 'bar-chart', label: 'Bar Chart', category: 'Data', keywords: ['graph', 'grafik', 'batang', 'chart'], description: 'Editable bar chart' },
  { id: 'donut-chart', label: 'Donut Chart', category: 'Data', keywords: ['pie', 'grafik', 'donat', 'chart'], description: 'Editable donut chart' },
  { id: 'frame', label: 'Photo Frame', category: 'Shapes', keywords: ['image', 'foto', 'bingkai', 'frame'], description: 'Drop-zone image frame' },
  { id: 'diagram-fishbone', label: 'Fishbone (Ishikawa)', category: 'Diagrams', keywords: ['5m', 'rca', 'tulang ikan', 'diagram', 'bagan'], description: 'Cause & effect Ishikawa diagram' },
  { id: 'diagram-timeline', label: 'Timeline Diagram', category: 'Diagrams', keywords: ['roadmap', 'milestone', 'lini masa', 'diagram'], description: 'Horizontal milestone timeline' },
  { id: 'diagram-hierarchy', label: 'Org / Hierarchy Tree', category: 'Diagrams', keywords: ['struktur', 'organisasi', 'tree', 'diagram'], description: 'Top-down hierarchy tree' },
  { id: 'diagram-decision-tree', label: 'Decision Flowchart', category: 'Diagrams', keywords: ['flowchart', 'alur', 'keputusan', 'diagram'], description: 'Yes/No branching flowchart' },
]

/** Build element(s) for a Quick-Insert preset centered at `(cx, cy)` on a page of `(pw, ph)`. */
export function buildQuickInsertElements(
  preset: QuickInsertPresetId,
  pw: number,
  ph: number,
  opts?: { x?: number; y?: number; text?: string; color?: string; theme?: DiagramThemeId }
): AnyElement[] {
  const cx = opts?.x ?? Math.round(pw / 2)
  const cy = opts?.y ?? Math.round(ph / 2)
  const accent = opts?.color ?? '#7630D7'

  switch (preset) {
    case 'heading':
      return [
        createTextElement({
          x: Math.round(cx - 260),
          y: Math.round(cy - 34),
          width: 520,
          height: 68,
          text: opts?.text ?? 'Judul Utama Slide',
          fontSize: 44,
          fontFamily: 'Poppins',
          bold: true,
          fill: opts?.color ?? '#1E293B',
        }),
      ]
    case 'subheading':
      return [
        createTextElement({
          x: Math.round(cx - 220),
          y: Math.round(cy - 22),
          width: 440,
          height: 44,
          text: opts?.text ?? 'Subjudul Bagian',
          fontSize: 24,
          fontFamily: 'Poppins',
          bold: true,
          fill: opts?.color ?? '#475569',
        }),
      ]
    case 'body':
      return [
        createTextElement({
          x: Math.round(cx - 200),
          y: Math.round(cy - 36),
          width: 400,
          height: 72,
          text: opts?.text ?? 'Tambahkan penjelasan ringkas di sini.',
          fontSize: 16,
          fontFamily: 'Inter',
          fill: opts?.color ?? '#334155',
        }),
      ]
    case 'rect':
      return [
        createShapeElement('rect', {
          x: Math.round(cx - 110),
          y: Math.round(cy - 70),
          width: 220,
          height: 140,
          fill: accent,
          cornerRadius: 12,
          ...(opts?.text ? { text: opts.text, textColor: '#FFFFFF', bold: true } : {}),
        }),
      ]
    case 'rounded-card':
      return [
        createShapeElement('rect', {
          x: Math.round(cx - 140),
          y: Math.round(cy - 85),
          width: 280,
          height: 170,
          fill: '#F8FAFC',
          stroke: '#CBD5E1',
          strokeWidth: 1.5,
          cornerRadius: 16,
          text: opts?.text ?? 'KPI Card',
          textColor: '#0F172A',
          fontSize: 20,
          bold: true,
        }),
      ]
    case 'circle':
      return [
        createShapeElement('ellipse', {
          x: Math.round(cx - 75),
          y: Math.round(cy - 75),
          width: 150,
          height: 150,
          fill: opts?.color ?? '#02C0CC',
          ...(opts?.text ? { text: opts.text, textColor: '#FFFFFF', bold: true } : {}),
        }),
      ]
    case 'pill-badge':
      return [
        createShapeElement('rect', {
          x: Math.round(cx - 80),
          y: Math.round(cy - 22),
          width: 160,
          height: 44,
          fill: opts?.color ?? '#FACC15',
          cornerRadius: 22,
          text: opts?.text ?? 'KATEGORI',
          textColor: '#1E293B',
          fontSize: 14,
          bold: true,
        }),
      ]
    case 'arrow':
      return [
        createLineElement({
          x: Math.round(cx - 110),
          y: Math.round(cy),
          dx: 220,
          dy: 0,
          width: 220,
          height: 12,
          routing: 'straight',
          stroke: opts?.color ?? '#1E3A8A',
          strokeWidth: 3,
          arrowEnd: true,
          endCap: 'arrow',
          ...(opts?.text ? { label: opts.text } : {}),
        }),
      ]
    case 'elbow-arrow':
      return [
        createLineElement({
          x: Math.round(cx - 110),
          y: Math.round(cy - 40),
          dx: 220,
          dy: 80,
          width: 220,
          height: 80,
          routing: 'elbow',
          stroke: opts?.color ?? '#1E3A8A',
          strokeWidth: 3,
          arrowEnd: true,
          endCap: 'arrow',
          ...(opts?.text ? { label: opts.text } : {}),
        }),
      ]
    case 'curved-arrow':
      return [
        createLineElement({
          x: Math.round(cx - 110),
          y: Math.round(cy),
          dx: 220,
          dy: 0,
          width: 220,
          height: 60,
          routing: 'curved',
          curveOffset: -55,
          stroke: opts?.color ?? '#7630D7',
          strokeWidth: 3,
          arrowEnd: true,
          endCap: 'arrow',
          ...(opts?.text ? { label: opts.text } : {}),
        }),
      ]
    case 'table':
      return [
        createTableElement({
          rows: 3,
          cols: 3,
          x: Math.round(cx - 220),
          y: Math.round(cy - 90),
          width: 440,
          height: 180,
          headerFill: '#1E293B',
          headerTextColor: '#FFFFFF',
          fill: '#FFFFFF',
          textColor: '#1E293B',
          borderColor: '#CBD5E1',
        }),
      ]
    case 'bar-chart':
      return [
        createChartElement('bar', {
          x: Math.round(cx - 220),
          y: Math.round(cy - 140),
          width: 440,
          height: 280,
        }),
      ]
    case 'donut-chart':
      return [
        createChartElement('donut', {
          x: Math.round(cx - 170),
          y: Math.round(cy - 150),
          width: 340,
          height: 300,
        }),
      ]
    case 'frame':
      return [
        createFrameElement('rect', {
          x: Math.round(cx - 150),
          y: Math.round(cy - 110),
          width: 300,
          height: 220,
          radius: 16,
        }),
      ]
    case 'diagram-fishbone':
    case 'diagram-timeline':
    case 'diagram-hierarchy':
    case 'diagram-decision-tree': {
      const map: Record<string, DiagramKind> = {
        'diagram-fishbone': 'fishbone',
        'diagram-timeline': 'timeline',
        'diagram-hierarchy': 'hierarchy',
        'diagram-decision-tree': 'decisionTree',
      }
      return buildDiagramElements(map[preset], {
        pageWidth: pw,
        pageHeight: ph,
        themeId: opts?.theme ?? 'executive',
      })
    }
  }
}

// ── Feature 6: Layers Search, Overlapping Filter & Reorder ────

export interface BoxRect {
  x: number
  y: number
  width: number
  height: number
}

export function elementBox(el: AnyElement): BoxRect {
  if (el.type === 'line' && (el.dx !== undefined || el.dy !== undefined)) {
    const x2 = el.x + (el.dx ?? el.width)
    const y2 = el.y + (el.dy ?? 0)
    return {
      x: Math.min(el.x, x2),
      y: Math.min(el.y, y2),
      width: Math.max(4, Math.abs(x2 - el.x)),
      height: Math.max(4, Math.abs(y2 - el.y)),
    }
  }
  return { x: el.x, y: el.y, width: Math.max(1, el.width), height: Math.max(1, el.height) }
}

export function boxesOverlap(a: BoxRect, b: BoxRect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

/** Return elements that overlap `targetId` (including `targetId` itself), in top-to-bottom paint order. */
export function findOverlappingLayers(elements: AnyElement[], targetId: string): AnyElement[] {
  const target = elements.find((e) => e.id === targetId)
  if (!target) return []
  const tBox = elementBox(target)
  return [...elements].reverse().filter((el) => el.id === targetId || boxesOverlap(tBox, elementBox(el)))
}

/** Filter layers by search query (matches name, text, label, type, id). */
export function filterLayersByQuery(elements: AnyElement[], query: string): AnyElement[] {
  const q = query.trim().toLowerCase()
  if (!q) return elements
  return elements.filter((el) => {
    if (el.id.toLowerCase().includes(q)) return true
    if (el.type.toLowerCase().includes(q)) return true
    if (el.name && el.name.toLowerCase().includes(q)) return true
    if (el.type === 'text' && el.text.toLowerCase().includes(q)) return true
    if ('text' in el && typeof el.text === 'string' && el.text.toLowerCase().includes(q)) return true
    if (el.type === 'line' && el.label && el.label.toLowerCase().includes(q)) return true
    return false
  })
}

/** Move `dragId` to `targetIndex` (0 = back-most, length - 1 = front-most). */
export function reorderElementsArray(elements: AnyElement[], dragId: string, targetIndex: number): AnyElement[] {
  const from = elements.findIndex((e) => e.id === dragId)
  if (from === -1) return elements
  const to = Math.max(0, Math.min(elements.length - 1, targetIndex))
  if (from === to) return elements
  const next = [...elements]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

// ── Feature 7: 1-Click Canva Tidy Up & Smart Spacing Badges ───

export interface TidyPatch {
  id: string
  x: number
  y: number
}

/**
 * Canva-style 1-click Tidy Up:
 * - Detects whether elements form a horizontal row, vertical column, or 2D grid.
 * - Aligns each row's vertical center / column's horizontal center cleanly.
 * - Equalizes horizontal/vertical gaps between items.
 */
export function computeTidyUpPatches(
  elements: AnyElement[],
  opts?: { mode?: 'auto' | 'row' | 'column' | 'grid'; gap?: number }
): TidyPatch[] {
  if (elements.length < 2) return []
  const items = elements.map((el) => ({ el, box: elementBox(el) }))
  const minX = Math.min(...items.map((i) => i.box.x))
  const maxX = Math.max(...items.map((i) => i.box.x + i.box.width))
  const minY = Math.min(...items.map((i) => i.box.y))
  const maxY = Math.max(...items.map((i) => i.box.y + i.box.height))
  const spanX = maxX - minX
  const spanY = maxY - minY
  const avgH = items.reduce((s, i) => s + i.box.height, 0) / items.length
  const avgW = items.reduce((s, i) => s + i.box.width, 0) / items.length

  let mode = opts?.mode ?? 'auto'
  if (mode === 'auto') {
    if (elements.length >= 4 && spanY > avgH * 1.6 && spanX > avgW * 1.6) {
      mode = 'grid'
    } else if (spanX >= spanY) {
      mode = 'row'
    } else {
      mode = 'column'
    }
  }

  if (mode === 'row') {
    const sorted = [...items].sort((a, b) => a.box.x - b.box.x)
    const centerY = sorted.reduce((s, i) => s + (i.box.y + i.box.height / 2), 0) / sorted.length
    const totalW = sorted.reduce((s, i) => s + i.box.width, 0)
    const gap =
      opts?.gap !== undefined
        ? opts.gap
        : sorted.length > 2
          ? Math.max(8, (spanX - totalW) / (sorted.length - 1))
          : Math.max(12, sorted[1].box.x - (sorted[0].box.x + sorted[0].box.width))
    let curX = sorted[0].box.x
    return sorted.map((it) => {
      const nx = Math.round(curX)
      const ny = Math.round(centerY - it.box.height / 2)
      curX += it.box.width + gap
      return { id: it.el.id, x: nx, y: ny }
    })
  }

  if (mode === 'column') {
    const sorted = [...items].sort((a, b) => a.box.y - b.box.y)
    const centerX = sorted.reduce((s, i) => s + (i.box.x + i.box.width / 2), 0) / sorted.length
    const totalH = sorted.reduce((s, i) => s + i.box.height, 0)
    const gap =
      opts?.gap !== undefined
        ? opts.gap
        : sorted.length > 2
          ? Math.max(8, (spanY - totalH) / (sorted.length - 1))
          : Math.max(12, sorted[1].box.y - (sorted[0].box.y + sorted[0].box.height))
    let curY = sorted[0].box.y
    return sorted.map((it) => {
      const nx = Math.round(centerX - it.box.width / 2)
      const ny = Math.round(curY)
      curY += it.box.height + gap
      return { id: it.el.id, x: nx, y: ny }
    })
  }

  // 2D Grid tidy-up: cluster into rows by Y proximity, then align columns & uniform gaps
  const byY = [...items].sort((a, b) => a.box.y - b.box.y)
  const rows: typeof items[] = []
  const rowThreshold = Math.max(20, avgH * 0.6)
  for (const it of byY) {
    const lastRow = rows[rows.length - 1]
    if (!lastRow || Math.abs(it.box.y - lastRow[0].box.y) > rowThreshold) {
      rows.push([it])
    } else {
      lastRow.push(it)
    }
  }
  const gapX = opts?.gap ?? 24
  const gapY = opts?.gap ?? 24
  const patches: TidyPatch[] = []
  let curY = minY
  for (const row of rows) {
    row.sort((a, b) => a.box.x - b.box.x)
    const rowH = Math.max(...row.map((r) => r.box.height))
    let curX = minX
    for (const it of row) {
      patches.push({
        id: it.el.id,
        x: Math.round(curX),
        y: Math.round(curY + (rowH - it.box.height) / 2),
      })
      curX += it.box.width + gapX
    }
    curY += rowH + gapY
  }
  return patches
}

export interface SpacingBadge {
  axis: 'x' | 'y'
  x1: number
  y1: number
  x2: number
  y2: number
  distance: number
}

/**
 * Compute Canva-style pixel distance badges (`24px`) between the actively dragged box
 * and its nearest vertically/horizontally aligned neighbors (within overlap tolerance).
 */
export function computeSpacingBadges(active: BoxRect, others: BoxRect[], maxGap = 240): SpacingBadge[] {
  const badges: SpacingBadge[] = []
  const acy = active.y + active.height / 2
  const acx = active.x + active.width / 2

  let nearestLeft: { gap: number; other: BoxRect } | null = null
  let nearestRight: { gap: number; other: BoxRect } | null = null
  let nearestTop: { gap: number; other: BoxRect } | null = null
  let nearestBottom: { gap: number; other: BoxRect } | null = null

  for (const o of others) {
    // Horizontal neighbors share vertical band
    const yOverlap = Math.min(active.y + active.height, o.y + o.height) - Math.max(active.y, o.y)
    if (yOverlap > 4) {
      const gapL = active.x - (o.x + o.width)
      if (gapL >= 2 && gapL <= maxGap && (!nearestLeft || gapL < nearestLeft.gap)) {
        nearestLeft = { gap: gapL, other: o }
      }
      const gapR = o.x - (active.x + active.width)
      if (gapR >= 2 && gapR <= maxGap && (!nearestRight || gapR < nearestRight.gap)) {
        nearestRight = { gap: gapR, other: o }
      }
    }
    // Vertical neighbors share horizontal band
    const xOverlap = Math.min(active.x + active.width, o.x + o.width) - Math.max(active.x, o.x)
    if (xOverlap > 4) {
      const gapT = active.y - (o.y + o.height)
      if (gapT >= 2 && gapT <= maxGap && (!nearestTop || gapT < nearestTop.gap)) {
        nearestTop = { gap: gapT, other: o }
      }
      const gapB = o.y - (active.y + active.height)
      if (gapB >= 2 && gapB <= maxGap && (!nearestBottom || gapB < nearestBottom.gap)) {
        nearestBottom = { gap: gapB, other: o }
      }
    }
  }

  if (nearestLeft) {
    const o = nearestLeft.other
    const midY = (Math.max(active.y, o.y) + Math.min(active.y + active.height, o.y + o.height)) / 2 || acy
    badges.push({ axis: 'x', x1: o.x + o.width, y1: midY, x2: active.x, y2: midY, distance: Math.round(nearestLeft.gap) })
  }
  if (nearestRight) {
    const o = nearestRight.other
    const midY = (Math.max(active.y, o.y) + Math.min(active.y + active.height, o.y + o.height)) / 2 || acy
    badges.push({ axis: 'x', x1: active.x + active.width, y1: midY, x2: o.x, y2: midY, distance: Math.round(nearestRight.gap) })
  }
  if (nearestTop) {
    const o = nearestTop.other
    const midX = (Math.max(active.x, o.x) + Math.min(active.x + active.width, o.x + o.width)) / 2 || acx
    badges.push({ axis: 'y', x1: midX, y1: o.y + o.height, x2: midX, y2: active.y, distance: Math.round(nearestTop.gap) })
  }
  if (nearestBottom) {
    const o = nearestBottom.other
    const midX = (Math.max(active.x, o.x) + Math.min(active.x + active.width, o.x + o.width)) / 2 || acx
    badges.push({ axis: 'y', x1: midX, y1: active.y + active.height, x2: midX, y2: o.y, distance: Math.round(nearestBottom.gap) })
  }

  return badges
}

// ── Feature 8: Edit Child Inside Group (No Ungroup Needed) ────

/** Patch (or delete) a single child inside a `GroupElement` without ungrouping. */
export function updateGroupChildInElements(
  elements: AnyElement[],
  groupId: string,
  childSelector: { childId?: string; childIndex?: number },
  patch: Partial<Record<string, unknown>> | null
): { elements: AnyElement[]; updated: boolean; childId?: string } {
  const gIdx = elements.findIndex((e) => e.id === groupId && e.type === 'group')
  if (gIdx === -1) return { elements, updated: false }
  const grp = elements[gIdx] as GroupElement
  const cIdx =
    childSelector.childId !== undefined
      ? grp.children.findIndex((c) => c.id === childSelector.childId)
      : typeof childSelector.childIndex === 'number'
        ? childSelector.childIndex
        : -1
  if (cIdx < 0 || cIdx >= grp.children.length) return { elements, updated: false }

  const targetChild = grp.children[cIdx]
  let nextChildren: AnyElement[]
  if (patch === null) {
    nextChildren = grp.children.filter((_, i) => i !== cIdx)
  } else {
    nextChildren = grp.children.map((c, i) => (i === cIdx ? ({ ...c, ...patch } as AnyElement) : c))
  }

  if (nextChildren.length === 0) {
    return { elements: elements.filter((_, i) => i !== gIdx), updated: true, childId: targetChild.id }
  }

  // Recompute outer group bounds so selection box stays accurate if a child moved/resized
  const boxes = nextChildren.map((c) => elementBox(c))
  const minX = Math.min(...boxes.map((b) => b.x))
  const minY = Math.min(...boxes.map((b) => b.y))
  const maxX = Math.max(...boxes.map((b) => b.x + b.width))
  const maxY = Math.max(...boxes.map((b) => b.y + b.height))

  const nextGroup: GroupElement = {
    ...grp,
    x: minX,
    y: minY,
    width: Math.max(8, maxX - minX),
    height: Math.max(8, maxY - minY),
    children: nextChildren,
  }
  const nextEls = elements.map((e, i) => (i === gIdx ? nextGroup : e))
  return { elements: nextEls, updated: true, childId: targetChild.id }
}

// ── Feature 9: Image Style (Flip, Border, Radius, Shadow, Tint)

export interface ImageStylePatch {
  flipH?: boolean
  flipV?: boolean
  radius?: number
  borderColor?: string
  borderWidth?: number
  tintColor?: string | null
  tintOpacity?: number
  shadow?: ShadowConfig
}

export function applyImageStyle(im: ImageElement, patch: ImageStylePatch): ImageElement {
  return {
    ...im,
    ...(patch.flipH !== undefined ? { flipH: patch.flipH } : {}),
    ...(patch.flipV !== undefined ? { flipV: patch.flipV } : {}),
    ...(patch.radius !== undefined ? { radius: Math.max(0, Math.min(500, Math.round(patch.radius))) } : {}),
    ...(patch.borderColor !== undefined ? { borderColor: patch.borderColor } : {}),
    ...(patch.borderWidth !== undefined ? { borderWidth: Math.max(0, Math.min(48, patch.borderWidth)) } : {}),
    ...(patch.tintColor !== undefined ? { tintColor: patch.tintColor } : {}),
    ...(patch.tintOpacity !== undefined ? { tintOpacity: Math.max(0, Math.min(1, patch.tintOpacity)) } : {}),
    ...(patch.shadow !== undefined ? { shadow: patch.shadow } : {}),
  }
}

// ── Feature 10: Page Title & Lock Page ────────────────────────

export function updatePageMeta(
  pages: PageData[],
  pageIndex: number,
  meta: { title?: string | null; locked?: boolean }
): PageData[] {
  if (pageIndex < 0 || pageIndex >= pages.length) return pages
  return pages.map((p, i) => {
    if (i !== pageIndex) return p
    const next = { ...p }
    if (meta.title !== undefined) {
      const clean = (meta.title ?? '').trim().slice(0, 80)
      if (clean) next.title = clean
      else delete next.title
    }
    if (meta.locked !== undefined) {
      if (meta.locked) next.locked = true
      else delete next.locked
    }
    return next
  })
}

/** Deep-clone an element with fresh ID(s) at `(dx, dy)` offset (used by Alt+Drag duplicate). */
export function cloneElementFresh(el: AnyElement, dx = 0, dy = 0): AnyElement {
  const copy = JSON.parse(JSON.stringify(el)) as AnyElement
  const reid = (node: AnyElement): AnyElement => {
    node.id = uid(node.type)
    node.x += dx
    node.y += dy
    if (node.type === 'group') {
      node.children = node.children.map((c) => reid(c))
    }
    return node
  }
  return reid(copy)
}
