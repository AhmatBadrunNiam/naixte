import type { AnyElement, PageData, TextElement } from '@/lib/types'
import { exportPageToSVG } from '@/lib/svg-export'
import { pageSize } from '@/lib/editor-utils'
import { repairImportedPdfPage } from '@/naixte/pdf-repair'

export type SlideIssueKind = 'overlap' | 'text_overflow' | 'off_canvas' | 'tiny_font' | 'crowded'

export interface SlideIssue {
  kind: SlideIssueKind
  severity: 'error' | 'warning'
  elementId: string
  otherElementId?: string
  message: string
  suggestion: string
}

export interface SlideInspectionResult {
  slide: number
  pageId: string
  width: number
  height: number
  elementCount: number
  score: number
  status: 'clean' | 'warnings' | 'needs_fix'
  issues: SlideIssue[]
  svg?: string
}

export interface DeckInspectionReport {
  overallScore: number
  totalIssues: number
  errorCount: number
  warningCount: number
  slides: SlideInspectionResult[]
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

function getBox(el: AnyElement): Box {
  const x = Number.isFinite(el.x) ? el.x : 0
  const y = Number.isFinite(el.y) ? el.y : 0
  const w = Math.max(1, Number.isFinite(el.width) ? el.width : 1)
  const h = Math.max(1, Number.isFinite(el.height) ? el.height : 1)
  const rot = Number.isFinite(el.rotation) ? el.rotation : 0
  if (!rot || Math.abs(rot % 360) < 0.01) {
    return { x, y, w, h }
  }
  // Compute true axis-aligned bounding box around top-left pivot (Konva & SVG parity)
  const rad = (rot * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const corners: [number, number][] = [
    [x, y],
    [x + w * cos, y + w * sin],
    [x - h * sin, y + h * cos],
    [x + w * cos - h * sin, y + w * sin + h * cos],
  ]
  const xs = corners.map((c) => c[0])
  const ys = corners.map((c) => c[1])
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  return {
    x: minX,
    y: minY,
    w: Math.max(1, Math.max(...xs) - minX),
    h: Math.max(1, Math.max(...ys) - minY),
  }
}

function intersectArea(a: Box, b: Box): number {
  const x1 = Math.max(a.x, b.x)
  const y1 = Math.max(a.y, b.y)
  const x2 = Math.min(a.x + a.w, b.x + b.w)
  const y2 = Math.min(a.y + a.h, b.y + b.h)
  if (x2 <= x1 || y2 <= y1) return 0
  return (x2 - x1) * (y2 - y1)
}

/**
 * Deterministic text wrapping estimator (matches svg-export.ts fallback metrics
 * so it runs with 0 DOM/browser dependencies and 0 vision tokens).
 */
export function estimateTextHeight(el: TextElement): { lines: number; requiredHeight: number } {
  const fontSize = Math.max(8, el.fontSize || 16)
  const lineHeight = Math.max(1.0, el.lineHeight || 1.25)
  const letterSpacing = el.letterSpacing || 0
  const maxWidth = Math.max(24, el.width - 8)
  const fam = (el.fontFamily || '').toLowerCase()
  const isClassicNarrowSerif = /eb garamond|garamond|cormorant|times new roman|times|crimson|bodoni|baskerville/.test(fam)
  const isScriptOrNarrow = /dancing script|great vibes|sacramento|satisfy|alex brush|allura|parisienne|pacifico|oswald|bebas|anton|barlow condensed/.test(fam)
  const isEditorialSerif = /playfair display|libre baskerville|dm serif|cinzel|merriweather|lora/.test(fam)
  const isWideSans = /montserrat|poppins|outfit|syne|unbounded/.test(fam)
  const factor = isClassicNarrowSerif
    ? el.bold ? 0.455 : 0.425
    : isScriptOrNarrow
      ? el.bold ? 0.44 : 0.41
      : isEditorialSerif
        ? el.bold ? 0.51 : 0.48
        : isWideSans
          ? el.bold ? 0.62 : 0.57
          : el.bold ? 0.58 : 0.53
  const avgCharWidth = fontSize * factor + letterSpacing
  const text = (el.uppercase ? el.text.toUpperCase() : el.text) || ''

  let totalLines = 0
  for (const para of text.split('\n')) {
    if (!para.trim()) {
      totalLines += 1
      continue
    }
    const words = para.split(/\s+/)
    let curWidth = 0
    let paraLines = 1
    for (const word of words) {
      const wordW = word.length * avgCharWidth
      const spaceW = curWidth > 0 ? avgCharWidth * 0.55 : 0
      if (curWidth > 0 && curWidth + spaceW + wordW > maxWidth) {
        paraLines += 1
        curWidth = wordW
      } else {
        curWidth += spaceW + wordW
      }
      if (wordW > maxWidth) {
        const extra = Math.floor(wordW / maxWidth)
        paraLines += extra
        curWidth = wordW - extra * maxWidth
      }
    }
    totalLines += paraLines
  }

  const requiredHeight = Math.ceil(totalLines * fontSize * lineHeight)
  return { lines: Math.max(1, totalLines), requiredHeight }
}

function isDecorativeSvgShape(el: AnyElement): boolean {
  if (/^(decor|pattern)-/.test(el.name || '')) return true
  if (el.type !== 'image' || typeof el.src !== 'string' || !el.src.startsWith('data:image/svg+xml;base64,')) {
    return false
  }
  try {
    const decoded = Buffer.from(el.src.slice('data:image/svg+xml;base64,'.length), 'base64').toString('utf8')
    // Pure vector shapes/illustrations without text (polygons, starbursts, ribbons, icons) are decorative
    return !/<text\b/i.test(decoded) && /<(?:polygon|path|ellipse|circle)\b/i.test(decoded)
  } catch {
    return false
  }
}

function isForegroundContent(el: AnyElement): boolean {
  if (!el.visible) return false
  if (isDecorativeSvgShape(el)) return false
  return el.type === 'text' || el.type === 'table' || el.type === 'chart' || el.type === 'image'
}

function isDecorativeFullBleed(
  el: AnyElement,
  w: number,
  h: number,
  designType: 'presentation' | 'poster' | 'social' | 'diagram' = 'presentation'
): boolean {
  if (el.type === 'text' || el.type === 'table' || el.type === 'chart') return false
  if (/^(decor|pattern)-/.test(el.name || '')) return true
  const areaRatio = (el.width * el.height) / Math.max(1, w * h)
  if (areaRatio >= 0.45 || el.width <= 18 || el.height <= 18) return true

  // Intentional poster/social edge bleed: circular frames, grouped framed photos, showcase thumbnails,
  // waves/paths, or device mockups where >=22% of the element remains visible inside the canvas.
  if (designType === 'poster' || designType === 'social') {
    const isBleedEligible =
      el.type === 'path' ||
      el.type === 'ellipse' ||
      el.type === 'rect' ||
      el.type === 'frame' ||
      el.type === 'image' ||
      el.type === 'group'
    if (isBleedEligible) {
      const box = getBox(el)
      const canvasBox: Box = { x: 0, y: 0, w, h }
      const insideArea = intersectArea(box, canvasBox)
      const totalArea = Math.max(1, box.w * box.h)
      if (insideArea / totalArea >= 0.22) return true
    }
  }
  return false
}

export type InspectDesignType = 'auto' | 'presentation' | 'poster' | 'social' | 'diagram'

function resolveDesignType(
  requested: InspectDesignType | undefined,
  w: number,
  h: number,
  elements?: AnyElement[]
): 'presentation' | 'poster' | 'social' | 'diagram' {
  if (requested && requested !== 'auto') return requested
  if (elements && elements.length > 0) {
    const lineCount = elements.filter((e) => e.type === 'line').length
    const textCount = elements.filter((e) => e.type === 'text').length
    const hasDiagramPrefix = elements.some((e) => /^(fish-|diag-|bone-|cause-|root-)/.test(e.name || ''))
    if (hasDiagramPrefix || (lineCount >= 8 && textCount >= 14)) return 'diagram'
  }
  if (h > w) return 'poster'
  if (w === h) return 'social'
  return 'presentation'
}

export function inspectSlidePage(
  page: PageData,
  slideNumber: number,
  designWidth: number,
  designHeight: number,
  options?: { includeSvg?: boolean; designType?: InspectDesignType }
): SlideInspectionResult {
  const { width: W, height: H } = pageSize(page, designWidth, designHeight)
  const visible = (page.elements ?? []).filter((el) => el.visible !== false)
  const resolvedType = resolveDesignType(options?.designType, W, H, visible)
  const issues: SlideIssue[] = []
  const minFontThreshold = resolvedType === 'presentation' ? 12 : resolvedType === 'diagram' ? 8 : 8

  // 1. Per-element checks: off-canvas, text overflow, tiny font
  for (const el of visible) {
    const b = getBox(el)

    // Off-canvas check (skip intentional decorative bleed shapes/strips/poster frames)
    if (!isDecorativeFullBleed(el, W, H, resolvedType)) {
      const overflowLeft = b.x < -6
      const overflowTop = b.y < -6
      const overflowRight = b.x + b.w > W + 6
      const overflowBottom = b.y + b.h > H + 6
      if (overflowLeft || overflowTop || overflowRight || overflowBottom) {
        issues.push({
          kind: 'off_canvas',
          severity: 'error',
          elementId: el.id,
          message: `${el.type} "${el.name || el.id}" keluar batas kanvas (${Math.round(b.x)}, ${Math.round(b.y)}, ${Math.round(b.w)}×${Math.round(b.h)} pada ${W}×${H}).`,
          suggestion: 'Geser atau perkecil elemen agar berada di dalam margin aman 24px.',
        })
      }
    }

    if (el.type === 'text') {
      const te = el as TextElement
      const textLen = (te.text ?? '').trim().length
      if (textLen > 0) {
        if (te.fontSize < minFontThreshold && W >= 1000) {
          issues.push({
            kind: 'tiny_font',
            severity: 'warning',
            elementId: te.id,
            message: `Teks "${te.text.slice(0, 32)}" berukuran terlalu kecil (${te.fontSize}px) untuk ${resolvedType} ${W}px.`,
            suggestion:
              resolvedType === 'presentation'
                ? 'Naikkan fontSize minimal ke 14px–16px agar terbaca dari jarak proyektor.'
                : 'Naikkan fontSize minimal ke 8px–10px agar tetap terbaca saat dicetak atau dilihat di layar.',
          })
        }
        const { lines, requiredHeight } = estimateTextHeight(te)
        // Only flag overflow if autoFit isn't shrinking it and estimated height exceeds box by >18%
        if (!te.autoFit && requiredHeight > b.h * 1.18 + 8) {
          const suggestedFont = Math.max(8, Math.floor(te.fontSize * Math.sqrt(b.h / requiredHeight)))
          issues.push({
            kind: 'text_overflow',
            severity: requiredHeight > b.h * 1.4 ? 'error' : 'warning',
            elementId: te.id,
            message: `Teks "${te.text.slice(0, 36)}" butuh ~${requiredHeight}px (${lines} baris) tetapi kotak hanya ${Math.round(b.h)}px.`,
            suggestion: `Perbesar tinggi kotak ke ≥${requiredHeight + 8}px, aktifkan autoFit, atau turunkan fontSize ke ${suggestedFont}px.`,
          })
        }
      }
    }
  }

  // 2. Pairwise collision checks among foreground elements (exclude full-bleed background & poster hero cutouts!)
  const fg = visible.filter((el) => {
    if (!isForegroundContent(el)) return false
    if (el.type === 'image') {
      const ratio = (el.width * el.height) / Math.max(1, W * H)
      const heroThreshold = resolvedType === 'presentation' ? 0.55 : 0.28
      if (ratio >= heroThreshold) return false
    }
    return true
  })
  for (let i = 0; i < fg.length; i++) {
    const a = fg[i]
    const ba = getBox(a)
    const areaA = ba.w * ba.h
    for (let j = i + 1; j < fg.length; j++) {
      const b = fg[j]
      const bb = getBox(b)
      const areaB = bb.w * bb.h
      const inter = intersectArea(ba, bb)
      if (inter <= 0) continue

      // Text sitting intentionally over a large hero photo (image covers >70% of text) is allowed
      if ((a.type === 'image' && b.type === 'text') || (b.type === 'image' && a.type === 'text')) {
        const imgBox = a.type === 'image' ? ba : bb
        if ((imgBox.w * imgBox.h) / (W * H) >= 0.25) continue
      }

      const smallerArea = Math.min(areaA, areaB)
      const overlapRatio = inter / Math.max(1, smallerArea)
      if (overlapRatio >= 0.12 && inter >= 180) {
        issues.push({
          kind: 'overlap',
          severity: overlapRatio >= 0.25 ? 'error' : 'warning',
          elementId: a.id,
          otherElementId: b.id,
          message: `Tabrakan ${Math.round(overlapRatio * 100)}% antara ${a.type} (${a.name || a.id}) dan ${b.type} (${b.name || b.id}).`,
          suggestion: 'Pisahkan posisi y/x kedua elemen atau gunakan naixte_reflow_slide / auto_fix.',
        })
      }
    }
  }

  // 3. Crowding check (exclude structured table cells & chart axis ticks from raw text-box bloat)
  const textCount = visible.filter(
    (e) =>
      e.type === 'text' &&
      e.text.trim().length > 0 &&
      !/^(stbl|tbl|exec-chart)-/.test(e.name || '')
  ).length
  const maxTextBlocks = resolvedType === 'diagram' ? 90 : resolvedType === 'presentation' ? 22 : 34
  if (textCount > maxTextBlocks) {
    issues.push({
      kind: 'crowded',
      severity: 'warning',
      elementId: page.id,
      message: `Slide terlalu padat (${textCount} blok teks).`,
      suggestion: 'Pecah konten menjadi 2 slide atau ringkas ke format KPI/tabel agar mudah dipindai.',
    })
  }

  // 4. Compute readability/layout score
  let penalty = 0
  for (const iss of issues) {
    if (iss.kind === 'overlap') penalty += iss.severity === 'error' ? 16 : 8
    else if (iss.kind === 'text_overflow') penalty += iss.severity === 'error' ? 12 : 6
    else if (iss.kind === 'off_canvas') penalty += 14
    else if (iss.kind === 'tiny_font') penalty += 4
    else if (iss.kind === 'crowded') penalty += 8
  }
  const score = Math.max(0, 100 - penalty)
  const hasErrors = issues.some((i) => i.severity === 'error')
  const status: SlideInspectionResult['status'] = hasErrors ? 'needs_fix' : issues.length > 0 ? 'warnings' : 'clean'

  const result: SlideInspectionResult = {
    slide: slideNumber,
    pageId: page.id,
    width: W,
    height: H,
    elementCount: visible.length,
    score,
    status,
    issues: issues.slice(0, 25),
  }

  if (options?.includeSvg) {
    try {
      result.svg = exportPageToSVG(page, designWidth, designHeight)
    } catch {
      // ignore SVG errors during inspection
    }
  }

  return result
}

export function inspectDeckLayout(
  pages: PageData[],
  designWidth: number,
  designHeight: number,
  options?: { slideNumbers?: number[]; includeSvg?: boolean; designType?: InspectDesignType }
): DeckInspectionReport {
  const targets =
    options?.slideNumbers && options.slideNumbers.length > 0
      ? options.slideNumbers
          .map((n) => Math.floor(n))
          .filter((n) => n >= 1 && n <= pages.length)
      : pages.map((_, idx) => idx + 1)

  const slides = targets.map((slideNum) =>
    inspectSlidePage(pages[slideNum - 1], slideNum, designWidth, designHeight, {
      includeSvg: options?.includeSvg,
      designType: options?.designType,
    })
  )

  const totalIssues = slides.reduce((sum, s) => sum + s.issues.length, 0)
  const errorCount = slides.reduce((sum, s) => sum + s.issues.filter((i) => i.severity === 'error').length, 0)
  const warningCount = totalIssues - errorCount
  const overallScore = slides.length
    ? Math.round(slides.reduce((sum, s) => sum + s.score, 0) / slides.length)
    : 100

  return {
    overallScore,
    totalIssues,
    errorCount,
    warningCount,
    slides,
  }
}

/**
 * Deterministic auto-fix for detected layout issues:
 * - Clamps off-canvas foreground elements into safe 24px bounds
 * - Enables autoFit + adjusts fontSize/height for overflowing text
 * - Nudges colliding vertical text boxes downward when space allows
 */
export function autoFixSlidePage(
  page: PageData,
  designWidth: number,
  designHeight: number
): { page: PageData; fixesApplied: number } {
  const { width: W, height: H } = pageSize(page, designWidth, designHeight)
  const pdfRepaired = repairImportedPdfPage(page)
  const copy = pdfRepaired.page
  const margin = 24
  let fixesApplied =
    pdfRepaired.removedGlyphRects + pdfRepaired.mergedCardPairs + pdfRepaired.fixedContrastTexts

  for (const el of copy.elements) {
    if (!el.visible) continue
    if (!isDecorativeFullBleed(el, W, H)) {
      let clamped = false
      if (el.width > W - margin * 2) {
        el.width = Math.max(40, W - margin * 2)
        clamped = true
      }
      if (el.height > H - margin * 2) {
        el.height = Math.max(24, H - margin * 2)
        clamped = true
      }
      if (el.x < margin && el.x < 0) {
        el.x = margin
        clamped = true
      }
      if (el.y < margin && el.y < 0) {
        el.y = margin
        clamped = true
      }
      if (el.x + el.width > W - 6) {
        el.x = Math.max(margin, W - margin - el.width)
        clamped = true
      }
      if (el.y + el.height > H - 6) {
        el.y = Math.max(margin, H - margin - el.height)
        clamped = true
      }
      if (clamped) fixesApplied++
    }

    if (el.type === 'text') {
      const te = el as TextElement
      const { requiredHeight } = estimateTextHeight(te)
      if (!te.autoFit && requiredHeight > te.height * 1.18 + 8) {
        te.autoFit = true
        const ratio = te.height / Math.max(1, requiredHeight)
        te.fontSize = Math.max(12, Math.floor(te.fontSize * Math.max(0.76, Math.sqrt(ratio))))
        fixesApplied++
      }
    }
  }

  // Resolve simple vertical text-on-text collisions
  const texts = copy.elements.filter((e): e is TextElement => e.visible && e.type === 'text')
  texts.sort((a, b) => a.y - b.y)
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i]
      const b = texts[j]
      const inter = intersectArea(getBox(a), getBox(b))
      const minArea = Math.min(a.width * a.height, b.width * b.height)
      if (inter > 180 && inter / Math.max(1, minArea) >= 0.15) {
        const nextY = a.y + a.height + 10
        if (nextY + b.height <= H - margin) {
          b.y = nextY
          fixesApplied++
        }
      }
    }
  }

  return { page: copy, fixesApplied }
}
