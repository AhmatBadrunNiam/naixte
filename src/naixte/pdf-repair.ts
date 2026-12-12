import type { AnyElement, PageData, ShapeElement, TextElement } from '@/lib/types'

function hexLuminance(hex: string | undefined): number {
  const clean = (hex || '#FFFFFF').replace('#', '').trim()
  if (clean.length !== 6) return 1
  const r = parseInt(clean.slice(0, 2), 16) / 255
  const g = parseInt(clean.slice(2, 4), 16) / 255
  const b = parseInt(clean.slice(4, 6), 16) / 255
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return 1
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function hasVisibleFill(s: ShapeElement): boolean {
  return Boolean(s.fill && s.fill !== 'transparent' && s.fill !== 'none')
}

function hasVisibleStroke(s: ShapeElement): boolean {
  return Boolean(s.stroke && s.stroke !== 'transparent' && s.stroke !== 'none' && (s.strokeWidth ?? 0) > 0)
}

function isBlackHex(hex: string | undefined): boolean {
  const norm = (hex || '#000000').trim().toUpperCase()
  return norm === '#000000' || norm === '#010101'
}

export interface PdfRepairSummary {
  page: PageData
  removedGlyphRects: number
  mergedCardPairs: number
  fixedContrastTexts: number
}

/**
 * Repairs slides from broken/legacy PDF imports:
 * 1) Strips horizontal runs of outlined vector-glyph rectangles covering text lines while sampling their color
 * 2) Merges consecutive fill + stroke duplicate rects at the same bbox
 * 3) Restores high-contrast fill on invisible #000000 OCR text resting on dark cards/backgrounds
 */
export function repairImportedPdfPage(page: PageData): PdfRepairSummary {
  const copy = JSON.parse(JSON.stringify(page)) as PageData
  const texts = copy.elements.filter((e): e is TextElement => e.type === 'text' && e.visible !== false)
  const removeIds = new Set<string>()
  const colorHints: Array<{ x0: number; y0: number; x1: number; y1: number; fill: string }> = []

  for (const t of texts) {
    // Legacy PDF OCR fallback emits black text overlaid by colored vector glyph rectangles.
    // Restricting to black text + unstroked micro-shapes directly overlapping the text box avoids
    // deleting intentional legend swatches, step dots, or timeline markers on normal slides.
    if (!isBlackHex(t.fill)) continue
    const ty0 = t.y
    const ty1 = t.y + t.height
    const lh = Math.max(14, t.fontSize * (t.lineHeight || 1.25))
    const matches: ShapeElement[] = []

    for (const el of copy.elements) {
      if ((el.type !== 'rect' && el.type !== 'ellipse') || el.visible === false) continue
      const shp = el as ShapeElement
      if (hasVisibleStroke(shp)) continue
      if (shp.width > Math.max(72, lh * 1.65) || shp.height > Math.max(78, lh * 1.45)) continue
      const cy = shp.y + shp.height / 2
      if (cy < ty0 - 12 || cy > ty1 + 12) continue
      const enclosesText = texts.some(
        (other) =>
          other.text.trim().length >= 2 &&
          other.x >= shp.x - 3 &&
          other.y >= shp.y - 3 &&
          other.x + other.width <= shp.x + shp.width + 3 &&
          other.y + other.height <= shp.y + shp.height + 3
      )
      if (enclosesText) continue
      if (shp.x + shp.width >= t.x - 8 && shp.x <= t.x + t.width + 8) {
        matches.push(shp)
      }
    }

    if (matches.length >= 3) {
      for (const m of matches) {
        removeIds.add(m.id)
        if (m.fill && m.fill !== 'transparent') {
          colorHints.push({
            x0: m.x,
            y0: m.y,
            x1: m.x + m.width,
            y1: m.y + m.height,
            fill: m.fill,
          })
        }
      }
    }
  }

  let kept = copy.elements.filter((e) => !removeIds.has(e.id))

  // Merge stacked fill + stroke duplicates at virtually the same bbox
  let mergedCardPairs = 0
  const deduped: AnyElement[] = []
  for (const el of kept) {
    if ((el.type === 'rect' || el.type === 'ellipse') && deduped.length > 0) {
      const prev = deduped[deduped.length - 1]
      if (prev.type === el.type) {
        const a = prev as ShapeElement
        const b = el as ShapeElement
        const sameBox =
          Math.abs(a.x - b.x) <= 3 &&
          Math.abs(a.y - b.y) <= 3 &&
          Math.abs(a.width - b.width) <= 4 &&
          Math.abs(a.height - b.height) <= 4
        const aHasFill = hasVisibleFill(a)
        const bHasFill = hasVisibleFill(b)
        const aHasStroke = hasVisibleStroke(a)
        const bHasStroke = hasVisibleStroke(b)
        const complementary = aHasFill !== bHasFill && aHasStroke !== bHasStroke
        if (sameBox && complementary) {
          if (!aHasFill && bHasFill) a.fill = b.fill
          if (!aHasStroke && bHasStroke) {
            a.stroke = b.stroke
            a.strokeWidth = b.strokeWidth
          }
          a.cornerRadius = Math.max(a.cornerRadius || 0, b.cornerRadius || 0)
          mergedCardPairs++
          continue
        }
      }
    }
    deduped.push(el)
  }
  kept = deduped

  // Restore text colors from removed glyph hints or dark background contrast
  const bgFallback = copy.background.type === 'solid' ? copy.background.color : '#FFFFFF'
  let fixedContrastTexts = 0
  for (const el of kept) {
    if (el.type !== 'text') continue
    const t = el as TextElement
    const norm = (t.fill || '#000000').toUpperCase()
    const hasBlackSpan = Array.isArray(t.spans) && t.spans.some((sp) => sp.color && isBlackHex(sp.color))
    if (norm === '#000000' || norm === '#010101' || hasBlackSpan) {
      const replaceBlackSpans = (nextColor: string) => {
        if (!Array.isArray(t.spans)) return
        t.spans = t.spans.map((sp) => (sp.color && isBlackHex(sp.color) ? { ...sp, color: nextColor } : sp))
      }
      const votes = new Map<string, number>()
      for (const h of colorHints) {
        if (h.x1 >= t.x - 6 && h.x0 <= t.x + t.width + 6 && h.y1 >= t.y - 6 && h.y0 <= t.y + t.height + 6) {
          votes.set(h.fill, (votes.get(h.fill) ?? 0) + 1)
        }
      }
      if (votes.size > 0) {
        let best = t.fill
        let bestCount = -1
        for (const [col, cnt] of votes.entries()) {
          if (cnt > bestCount) {
            best = col
            bestCount = cnt
          }
        }
        if (best && best.toUpperCase() !== norm) {
          if (norm === '#000000' || norm === '#010101') t.fill = best
          replaceBlackSpans(best)
          fixedContrastTexts++
          continue
        }
      }

      const cx = t.x + t.width / 2
      const cy = t.y + t.height / 2
      let localBg = bgFallback
      for (const candidate of kept) {
        if ((candidate.type === 'rect' || candidate.type === 'ellipse') && candidate.visible !== false) {
          const s = candidate as ShapeElement
          if (
            s.fill &&
            s.fill !== 'transparent' &&
            cx >= s.x &&
            cx <= s.x + s.width &&
            cy >= s.y &&
            cy <= s.y + s.height
          ) {
            localBg = s.fill
          }
        }
      }
      if (hexLuminance(localBg) < 0.35) {
        if (norm === '#000000' || norm === '#010101') t.fill = '#F8FAFC'
        replaceBlackSpans('#F8FAFC')
        fixedContrastTexts++
      }
    }
  }

  copy.elements = kept
  return {
    page: copy,
    removedGlyphRects: removeIds.size,
    mergedCardPairs,
    fixedContrastTexts,
  }
}
