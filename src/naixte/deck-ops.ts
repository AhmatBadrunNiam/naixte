import {
  uid,
  type AnyElement,
  type ChartElement,
  type GroupElement,
  type ImageElement,
  type LineElement,
  type PageData,
  type ShapeElement,
  type StickerElement,
  type TableElement,
  type TextElement,
} from '@/lib/types'

export const RESIZE_PRESETS: Record<string, { label: string; width: number; height: number }> = {
  presentation_16_9: { label: 'Presentation 16:9', width: 1920, height: 1080 },
  presentation_4_3: { label: 'Presentation 4:3', width: 1440, height: 1080 },
  a4_portrait: { label: 'A4 Report Portrait', width: 1240, height: 1754 },
  a4_landscape: { label: 'A4 Report Landscape', width: 1754, height: 1240 },
  ig_post_square: { label: 'Instagram / LinkedIn 1:1', width: 1080, height: 1080 },
  ig_carousel_4_5: { label: 'Instagram Carousel 4:5', width: 1080, height: 1350 },
  ig_story_9_16: { label: 'Story / Poster 9:16', width: 1080, height: 1920 },
  linkedin_banner: { label: 'LinkedIn Banner', width: 1584, height: 396 },
}

export function cloneElementWithFreshIds(el: AnyElement): AnyElement {
  const copy = JSON.parse(JSON.stringify(el)) as AnyElement
  copy.id = uid(copy.type)
  if (copy.type === 'group') {
    const g = copy as GroupElement
    g.children = (g.children ?? []).map(cloneElementWithFreshIds)
  }
  return copy
}

export function clonePageWithFreshIds(page: PageData, keepPageId?: string): PageData {
  const copy = JSON.parse(JSON.stringify(page)) as PageData
  copy.id = keepPageId || uid('page')
  copy.elements = (copy.elements ?? []).map(cloneElementWithFreshIds)
  return copy
}

function scaleElementGeometry(
  el: AnyElement,
  sx: number,
  sy: number,
  ox: number,
  oy: number,
  uniformScale: number
): AnyElement {
  const copy = JSON.parse(JSON.stringify(el)) as AnyElement
  copy.x = Math.round(copy.x * sx + ox)
  copy.y = Math.round(copy.y * sy + oy)
  copy.width = Math.max(1, Math.round(copy.width * sx))
  copy.height = Math.max(copy.type === 'line' ? 0 : 1, Math.round(copy.height * sy))

  if (copy.type === 'text') {
    const te = copy as TextElement
    te.fontSize = Math.max(9, Math.round(te.fontSize * uniformScale))
    if (te.letterSpacing) te.letterSpacing = Number((te.letterSpacing * uniformScale).toFixed(2))
  } else if (copy.type === 'sticker') {
    const st = copy as StickerElement
    st.fontSize = Math.max(12, Math.round(st.fontSize * uniformScale))
  } else if (
    copy.type === 'rect' ||
    copy.type === 'ellipse' ||
    copy.type === 'triangle' ||
    copy.type === 'star' ||
    copy.type === 'polygon' ||
    copy.type === 'path'
  ) {
    const sh = copy as ShapeElement
    if (sh.strokeWidth) sh.strokeWidth = Math.max(0.5, Number((sh.strokeWidth * uniformScale).toFixed(2)))
    if (sh.cornerRadius) sh.cornerRadius = Math.round(sh.cornerRadius * uniformScale)
  } else if (copy.type === 'line') {
    const ln = copy as LineElement
    if (ln.strokeWidth) ln.strokeWidth = Math.max(1, Number((ln.strokeWidth * uniformScale).toFixed(2)))
  } else if (copy.type === 'image') {
    const im = copy as ImageElement
    if (im.radius) im.radius = Math.round(im.radius * uniformScale)
  } else if (copy.type === 'table') {
    const tb = copy as TableElement
    tb.fontSize = Math.max(9, Math.round(tb.fontSize * uniformScale))
    tb.rowHeight = Math.max(18, Math.round(tb.rowHeight * sy))
    tb.colWidths = (tb.colWidths ?? []).map((w) => Math.max(24, Math.round(w * sx)))
    if (tb.borderWidth) tb.borderWidth = Math.max(0.5, Number((tb.borderWidth * uniformScale).toFixed(2)))
  } else if (copy.type === 'group') {
    const g = copy as GroupElement
    g.children = (g.children ?? []).map((child) => scaleElementGeometry(child, sx, sy, ox, oy, uniformScale))
  }

  if (copy.shadow?.enabled) {
    copy.shadow = {
      ...copy.shadow,
      blur: Math.max(1, Math.round(copy.shadow.blur * uniformScale)),
      offsetX: Math.round(copy.shadow.offsetX * sx),
      offsetY: Math.round(copy.shadow.offsetY * sy),
    }
  }

  return copy
}

/**
 * Smart Resize / Magic Switch: proportionally adapts all pages and elements
 * from (fromW x fromH) to (toW x toH) without distorting typography or aspect ratios.
 */
export function resizeDeckPages(
  pages: PageData[],
  fromW: number,
  fromH: number,
  toW: number,
  toH: number,
  mode: 'fit' | 'fill' | 'stretch' = 'fit',
  freshIds = false
): PageData[] {
  const srcW = Math.max(1, fromW)
  const srcH = Math.max(1, fromH)
  const dstW = Math.max(100, Math.round(toW))
  const dstH = Math.max(100, Math.round(toH))

  let sx = dstW / srcW
  let sy = dstH / srcH
  let ox = 0
  let oy = 0

  if (mode === 'fit') {
    const s = Math.min(sx, sy)
    sx = s
    sy = s
    ox = (dstW - srcW * s) / 2
    oy = (dstH - srcH * s) / 2
  } else if (mode === 'fill') {
    const s = Math.max(sx, sy)
    sx = s
    sy = s
    ox = (dstW - srcW * s) / 2
    oy = (dstH - srcH * s) / 2
  }

  const uniformScale = Math.min(sx, sy)

  return pages.map((page) => {
    const base = freshIds ? clonePageWithFreshIds(page) : (JSON.parse(JSON.stringify(page)) as PageData)
    // Remove per-page size override so the resized design dimensions take effect cleanly
    delete base.width
    delete base.height
    base.elements = (base.elements ?? []).map((el) => {
      // Full-bleed background rectangles stretch to full destination canvas cleanly
      const isFullBgRect =
        el.type === 'rect' &&
        el.x <= 4 &&
        el.y <= 4 &&
        el.width >= srcW - 8 &&
        el.height >= srcH - 8
      if (isFullBgRect) {
        return { ...el, x: 0, y: 0, width: dstW, height: dstH }
      }
      return scaleElementGeometry(el, sx, sy, ox, oy, uniformScale)
    })
    return base
  })
}

export function interpolateTemplateString(input: string, row: Record<string, unknown>): string {
  if (!input || !input.includes('{{')) return input
  return input.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, rawKey: string) => {
    if (Object.prototype.hasOwnProperty.call(row, rawKey) && row[rawKey] !== undefined && row[rawKey] !== null) {
      return String(row[rawKey])
    }
    const lowerKey = rawKey.toLowerCase()
    for (const [k, v] of Object.entries(row)) {
      if (k.toLowerCase() === lowerKey && v !== undefined && v !== null) return String(v)
    }
    return match
  })
}

function fillElementPlaceholders(el: AnyElement, row: Record<string, unknown>): AnyElement {
  const copy = cloneElementWithFreshIds(el)
  if (copy.type === 'text') {
    const te = copy as TextElement
    te.text = interpolateTemplateString(te.text, row)
    if (Array.isArray(te.spans)) {
      te.spans = te.spans.map((sp) => ({ ...sp, text: interpolateTemplateString(sp.text, row) }))
    }
  } else if (copy.type === 'table') {
    const tb = copy as TableElement
    tb.cells = (tb.cells ?? []).map((cell) => ({
      ...cell,
      text: interpolateTemplateString(cell.text ?? '', row),
    }))
  } else if (copy.type === 'chart') {
    const ch = copy as ChartElement
    ch.labels = (ch.labels ?? []).map((l) => interpolateTemplateString(l, row))
    ch.series = (ch.series ?? []).map((s) => ({
      ...s,
      name: interpolateTemplateString(s.name, row),
    }))
  } else if (copy.type === 'group') {
    const g = copy as GroupElement
    g.children = (g.children ?? []).map((child) => fillElementPlaceholders(child, row))
  }
  return copy
}

export function fillPagesForRow(templatePages: PageData[], row: Record<string, unknown>): PageData[] {
  return templatePages.map((p) => {
    const copy = clonePageWithFreshIds(p)
    copy.elements = (copy.elements ?? []).map((el) => fillElementPlaceholders(el, row))
    if (copy.notes) copy.notes = interpolateTemplateString(copy.notes, row)
    return copy
  })
}

export function extractTemplatePlaceholders(pages: PageData[]): string[] {
  const keys = new Set<string>()
  const scan = (str: string | undefined) => {
    if (!str) return
    const matches = str.matchAll(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g)
    for (const m of matches) keys.add(m[1])
  }
  const walkEl = (el: AnyElement) => {
    if (el.type === 'text') scan((el as TextElement).text)
    else if (el.type === 'table') (el as TableElement).cells?.forEach((c) => scan(c.text))
    else if (el.type === 'chart') {
      ;(el as ChartElement).labels?.forEach((l) => scan(l))
      ;(el as ChartElement).series?.forEach((s) => scan(s.name))
    } else if (el.type === 'group') {
      ;(el as GroupElement).children?.forEach(walkEl)
    }
  }
  for (const p of pages) {
    scan(p.notes)
    p.elements?.forEach(walkEl)
  }
  return [...keys]
}
