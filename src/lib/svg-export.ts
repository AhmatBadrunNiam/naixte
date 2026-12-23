// ─────────────────────────────────────────────────────────────
// SVG export (v0.5) — true vector serialization of NAIXTE pages
//
// text, shapes, paths, strokes, images (href/clip), gradients,
// opacity, transforms (rotation/shadow) — no rasterization of
// vector elements. Text uses font-family references (viewers
// fall back gracefully); wrapping is measured with canvas 2D,
// mirroring Konva's algorithm.
//
// SECURITY: all text is XML-escaped; hrefs only allow data:/https?/;
// no <script>, no event attributes, no foreignObject. Output is
// safe to open in browsers and vector editors.
// ─────────────────────────────────────────────────────────────

import type {
  AnyElement,
  ChartElement,
  EmbedElement,
  FrameElement,
  GradientFill,
  ImageElement,
  LineElement,
  PageData,
  ShapeElement,
  StrokeElement,
  StickerElement,
  TableElement,
  TextElement,
  TextSpan,
  GroupElement,
} from '@/lib/types'
import { svgImageFilterParts } from '@/lib/image-filters'
import { computePowerClipImageRect } from '@/lib/canva-power-ops'
import { chartPrimitives } from '@/lib/chart-geometry'
import { arcForCurve, embedLayout, frameAperture, frameClipPathD, hostOf, tableGeometry, youtubeThumbUrl } from '@/lib/v06-geometry'
import { layoutRichLines, normalizeSpans } from '@/lib/rich-text'
import { capGeometry, resolveConnectorGeometry, strokeDashArray } from '@/lib/connectors'
import type { PluginElement } from '@/lib/types'
import { getRenderEntry, renderKey } from '@/lib/plugins/renderer-cache'
import { sanitizePluginSvg } from '@/lib/plugins/sanitize-svg'
import { isMaskShape, maskPolygon, polygonPoints as shapePolygonPoints, starPointsEx, ptsToSvg, scalePts, stretchPts } from '@/lib/shapes'
import { fitFontSize } from '@/lib/text-fit'
import { layoutListLines } from '@/lib/list-text'
import { pageSize } from '@/lib/editor-utils'
import { transformPathDataToPixels } from '@/naixte/vector-utils'

// ── escaping ─────────────────────────────────────────────────

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function svgShapeLabel(s: ShapeElement, rotCx?: number, rotCy?: number): string {
  if (!s.text) return ''
  const fs = s.fontSize ?? Math.max(14, Math.min(28, Math.round(Math.min(s.width, s.height) * 0.22)))
  const cx = s.x + s.width / 2
  const cy = s.y + s.height / 2
  const lines = s.text.split('\n')
  const lh = fs * 1.2
  const startY = cy - ((lines.length - 1) * lh) / 2
  const rot = s.rotation ? ` transform="rotate(${s.rotation} ${rotCx ?? s.x} ${rotCy ?? s.y})"` : ''
  const tspans = lines
    .map((line, i) => `<tspan x="${cx.toFixed(1)}" y="${(startY + i * lh).toFixed(1)}">${esc(line)}</tspan>`)
    .join('')
  return `  <text font-family="${esc(s.fontFamily ?? 'Poppins')}, sans-serif" font-size="${fs}" font-weight="${s.bold ? '700' : '400'}" fill="${esc(s.textColor ?? '#1F2226')}" text-anchor="middle" dominant-baseline="central"${opacityAttr(s)}${rot}>${tspans}</text>`
}

function roundedRectPathD(x: number, y: number, w: number, h: number, radii: [number, number, number, number]): string {
  const maxR = Math.min(w, h) / 2
  const [tl, tr, br, bl] = radii.map((r) => Math.max(0, Math.min(maxR, Number(r) || 0)))
  return [
    `M ${(x + tl).toFixed(1)} ${y.toFixed(1)}`,
    `H ${(x + w - tr).toFixed(1)}`,
    tr > 0 ? `A ${tr.toFixed(1)} ${tr.toFixed(1)} 0 0 1 ${(x + w).toFixed(1)} ${(y + tr).toFixed(1)}` : '',
    `V ${(y + h - br).toFixed(1)}`,
    br > 0 ? `A ${br.toFixed(1)} ${br.toFixed(1)} 0 0 1 ${(x + w - br).toFixed(1)} ${(y + h).toFixed(1)}` : '',
    `H ${(x + bl).toFixed(1)}`,
    bl > 0 ? `A ${bl.toFixed(1)} ${bl.toFixed(1)} 0 0 1 ${x.toFixed(1)} ${(y + h - bl).toFixed(1)}` : '',
    `V ${(y + tl).toFixed(1)}`,
    tl > 0 ? `A ${tl.toFixed(1)} ${tl.toFixed(1)} 0 0 1 ${(x + tl).toFixed(1)} ${y.toFixed(1)}` : '',
    'Z',
  ]
    .filter(Boolean)
    .join(' ')
}

function blendStyleAttr(el: { blendMode?: string }): string {
  if (!el.blendMode || el.blendMode === 'source-over') return ''
  return ` style="mix-blend-mode:${esc(el.blendMode)}"`
}

export function safeHref(src: string): string | null {
  if (src.startsWith('data:image/')) return src
  if (/^https?:\/\//i.test(src)) return src
  // v0.14 (D1): media-store images are first-party same-origin — the
  // export inlines them to data URLs (inlineMediaImages) so files are
  // portable; if inlining failed we still emit the relative URL (a
  // visibly broken image beats silently losing content)
  if (src.startsWith('/api/media/')) return src
  return null
}

// ── v0.14 (D1): inline media-store images for portable exports ──

/** every image element src in these pages (media-store URLs only) */
function collectMediaSrcs(pages: { elements: unknown[] }[]): Set<string> {
  const srcs = new Set<string>()
  const walk = (value: unknown): void => {
    if (value && typeof value === 'object') {
      const v = value as {
        src?: unknown
        background?: { type?: unknown; src?: unknown } | null
        imageFill?: { src?: unknown } | null
        children?: unknown[]
        elements?: unknown[]
      }
      if (typeof v.src === 'string' && v.src.startsWith('/api/media/')) srcs.add(v.src)
      if (v.background?.type === 'image' && typeof v.background.src === 'string' && v.background.src.startsWith('/api/media/')) {
        srcs.add(v.background.src)
      }
      if (v.imageFill && typeof v.imageFill.src === 'string' && v.imageFill.src.startsWith('/api/media/')) {
        srcs.add(v.imageFill.src)
      }
      for (const key of ['children', 'elements'] as const) {
        if (Array.isArray(v[key])) v[key]!.forEach(walk)
      }
    }
  }
  for (const page of pages) walk(page)
  return srcs
}

/**
 * Rewrite every media-store image src in the pages to an inlined data
 * URL, so the exported .svg is self-contained (opens anywhere, not
 * just against the instance that served the bytes). Best-effort per
 * image: a fetch that fails leaves the original relative src, which
 * safeHref still accepts. Called by ExportDialog before serializing.
 */
function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64')
  }
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...slice)
  }
  return btoa(binary)
}

export async function inlineMediaImages<T extends { elements: unknown[] }>(pages: T[]): Promise<T[]> {
  const srcs = Array.from(collectMediaSrcs(pages))
  if (!srcs.length) return pages
  const dataUrl = new Map<string, string>()
  await Promise.all(
    srcs.map(async (src) => {
      try {
        const res = await fetch(src)
        if (!res.ok) return
        const blob = await res.blob()
        if (blob.size > 12 * 1024 * 1024) return // cap inlined size
        const bytes = new Uint8Array(await blob.arrayBuffer())
        const b64 = bytesToBase64(bytes)
        dataUrl.set(src, `data:${blob.type || 'image/png'};base64,${b64}`)
      } catch {
        // leave the relative src — safeHref accepts it
      }
    }),
  )
  if (!dataUrl.size) return pages
  const rewrite = (value: unknown): void => {
    if (value && typeof value === 'object') {
      const v = value as {
        src?: string
        background?: { type?: unknown; src?: string } | null
        imageFill?: { src?: string } | null
        children?: unknown[]
        elements?: unknown[]
      }
      if (typeof v.src === 'string' && dataUrl.has(v.src)) v.src = dataUrl.get(v.src)!
      if (v.background?.type === 'image' && typeof v.background.src === 'string' && dataUrl.has(v.background.src)) {
        v.background.src = dataUrl.get(v.background.src)!
      }
      if (v.imageFill && typeof v.imageFill.src === 'string' && dataUrl.has(v.imageFill.src)) {
        v.imageFill.src = dataUrl.get(v.imageFill.src)!
      }
      for (const key of ['children', 'elements'] as const) {
        if (Array.isArray(v[key])) v[key]!.forEach(rewrite)
      }
    }
  }
  // deep-copy so the live document is never mutated by an export
  const copy: T[] = JSON.parse(JSON.stringify(pages))
  for (const page of copy) rewrite(page)
  return copy
}

// ── id sanitization for url(#id) references ─────────────────

let refCounter = 0
function refId(prefix: string): string {
  refCounter += 1
  return `${prefix}${refCounter}`
}

// ── gradient defs ────────────────────────────────────────────

function gradientDef(grad: GradientFill, w: number, h: number, id: string): string {
  if (grad.type === 'radial') {
    return `  <radialGradient id="${id}" cx="50%" cy="50%" r="75%">
    <stop offset="0%" stop-color="${esc(grad.from)}" />
    <stop offset="100%" stop-color="${esc(grad.to)}" />
  </radialGradient>`
  }
  // linear: angle in degrees (0 = →, 90 = ↓) — SVG gradient coords
  const rad = (grad.angle * Math.PI) / 180
  const cx = 0.5
  const cy = 0.5
  const half = 0.5
  const x1 = cx - Math.cos(rad) * half
  const y1 = cy - Math.sin(rad) * half
  const x2 = cx + Math.cos(rad) * half
  const y2 = cy + Math.sin(rad) * half
  return `  <linearGradient id="${id}" x1="${x1.toFixed(4)}" y1="${y1.toFixed(4)}" x2="${x2.toFixed(4)}" y2="${y2.toFixed(4)}">
    <stop offset="0%" stop-color="${esc(grad.from)}" />
    <stop offset="100%" stop-color="${esc(grad.to)}" />
  </linearGradient>`
}

// ── text wrapping (mirrors Konva word wrap) ─────────────────

function wrapText(text: string, fontFamily: string, fontSize: number, bold: boolean, maxWidth: number): string[] {
  if (!text) return []
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    if (!paragraph) {
      lines.push('')
      continue
    }
    const words = paragraph.split(' ')
    let line = ''
    for (const word of words) {
      const test = line ? `${line} ${word}` : word
      if (measureText(test, fontFamily, fontSize, bold) > maxWidth && line) {
        lines.push(line)
        line = word
      } else {
        line = test
      }
    }
    if (line) lines.push(line)
  }
  return lines
}

function fallbackCharWidthFactor(fontFamily: string, bold: boolean): number {
  const fam = (fontFamily || '').toLowerCase()
  if (/eb garamond|garamond|cormorant|times new roman|times|crimson|bodoni|baskerville/.test(fam)) {
    return bold ? 0.455 : 0.425
  }
  if (/playfair display|cinzel|dm serif|lora|merriweather/.test(fam)) {
    return bold ? 0.51 : 0.48
  }
  if (/dancing script|great vibes|sacramento|satisfy|alex brush|allura|parisienne|pacifico|oswald|bebas|anton|barlow condensed/.test(fam)) {
    return bold ? 0.44 : 0.41
  }
  if (/montserrat|poppins|outfit|syne|unbounded/.test(fam)) {
    return bold ? 0.61 : 0.56
  }
  return bold ? 0.58 : 0.54
}

let measureCtx: CanvasRenderingContext2D | null = null
function measureText(text: string, fontFamily: string, fontSize: number, bold: boolean): number {
  try {
    if (!measureCtx) {
      const canvas = document.createElement('canvas')
      measureCtx = canvas.getContext('2d')
    }
    if (!measureCtx) return text.length * fontSize * fallbackCharWidthFactor(fontFamily, bold)
    measureCtx.font = `${bold ? '700' : '400'} ${fontSize}px ${fontFamily}`
    return measureCtx.measureText(text).width
  } catch {
    return text.length * fontSize * fallbackCharWidthFactor(fontFamily, bold)
  }
}

/** v0.18 (Wave 3): the svg-side measure for auto-fit + list layout —
 *  adapts measureText to the shared signatures (letterSpacing/italic
 *  are approximated away; both are rare on list/autofit text). */
function svgMeasure(text: string, style: { fontFamily: string; bold: boolean; italic: boolean; letterSpacing: number; fontSize: number }): number {
  const w = measureText(text, style.fontFamily, style.fontSize, style.bold)
  return w + (style.letterSpacing ? style.letterSpacing * text.length : 0)
}

/** v0.18 (Wave 3): the svg-side effective font size — must match
 *  element-node's effectiveFontSize() (both derive from fitFontSize).
 *  letterSpacing is folded into the measure so the binary search sees
 *  the same widths the canvas measure does. */
function svgEffectiveFontSize(t: TextElement): number {
  if (!t.autoFit) return t.fontSize
  return fitFontSize(
    {
      text: t.uppercase ? t.text.toUpperCase() : t.text,
      fontFamily: t.fontFamily,
      bold: t.bold,
      italic: t.italic,
      letterSpacing: t.letterSpacing,
      lineHeight: t.lineHeight,
      fontSize: t.fontSize,
    },
    { width: t.width, height: t.height },
    svgMeasure
  )
}

// ── element serializers ──────────────────────────────────────

interface SvgContext {
  defs: string[]
}

function fillAttrs(el: { fill: string; fillGradient?: GradientFill | null; width: number; height: number }, ctx: SvgContext): { fill: string; strokeAttrs: string } {
  if (el.fillGradient) {
    const id = refId('grad')
    ctx.defs.push(gradientDef(el.fillGradient, el.width, el.height, id))
    return { fill: `url(#${id})`, strokeAttrs: '' }
  }
  return { fill: el.fill, strokeAttrs: '' }
}

function rotationTransform(el: { x: number; y: number; rotation?: number }, originX?: number, originY?: number): string {
  if (!el.rotation) return ''
  return ` rotate(${el.rotation} ${originX ?? el.x} ${originY ?? el.y})`
}

function opacityAttr(el: { opacity?: number }): string {
  return el.opacity !== undefined && el.opacity < 1 ? ` opacity="${el.opacity.toFixed(3)}"` : ''
}

function shadowAttrs(el: { shadow?: { enabled: boolean; color: string; blur: number; offsetX: number; offsetY: number } }, ctx: SvgContext): string {
  const s = el.shadow
  if (!s || !s.enabled) return ''
  const id = refId('shadow')
  ctx.defs.push(
    `  <filter id="${id}" x="-50%" y="-50%" width="200%" height="200%">
    <feDropShadow dx="${s.offsetX}" dy="${s.offsetY}" stdDeviation="${Math.max(0.5, s.blur / 3)}" flood-color="${esc(s.color)}" />
  </filter>`
  )
  return ` filter="url(#${id})"`
}

// ── v0.13 (P4): plugin element embedding ────────────────────

/** Opening <svg …> tag scanner — attrs may not run past the next
 *  `<` (same hardening as the plugin sanitizer's TAG_RE). */
const PLUGIN_SVG_OPEN_RE = /^\uFEFF?\s*(?:<\?xml[^>]*\?>\s*)?<svg\b((?:"[^"]*"|'[^']*'|[^>"'<])*)>/

/**
 * Re-emit a (sanitized) plugin svg as a NESTED <svg> pinned to the
 * element box: keep the plugin's viewBox and attributes, override
 * x/y/width/height with host geometry. Returns null when the string
 * does not parse as an <svg> document (caller falls back to the
 * placeholder card — never a broken export).
 */
function nestPluginSvg(svg: string, x: number, y: number, w: number, h: number): string | null {
  const m = PLUGIN_SVG_OPEN_RE.exec(svg)
  if (!m) return null
  const end = svg.lastIndexOf('</svg>')
  if (end === -1 || end < m[0].length) return null
  const inner = svg.slice(m[0].length, end)
  // keep the plugin's own attributes (viewBox, xmlns, defs ids…) but
  // strip any x/y/width/height — duplicates would invalidate the
  // document, and geometry is the HOST's call, never the plugin's
  const attrs = (m[1] ?? '').replace(/\s(?:x|y|width|height)\s*=\s*(?:"[^"]*"|'[^']*')/g, '')
  return `<svg${attrs} x="${x}" y="${y}" width="${w}" height="${h}">${inner}</svg>`
}

/** The export-side placeholder card — mirrors the canvas card so a
 *  missing/failed plugin still shows an honest, styled box. */
function pluginPlaceholderSvg(el: PluginElement, rotate: string): string {
  const title = el.name?.trim() || el.kind
  const titleSize = Math.max(11, Math.min(20, Math.round(Math.min(el.width, el.height) / 12)))
  const subSize = Math.max(9, Math.round(titleSize * 0.72))
  const r = Math.min(10, Math.min(el.width, el.height) / 8)
  return `  <g${rotate ? ` transform="${rotate.trim()}"` : ''}>
    <rect x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" rx="${r}" fill="#F4F5F7" stroke="#C9CDD6" stroke-width="1" stroke-dasharray="6 4" />
    <text x="${el.x + el.width / 2}" y="${el.y + el.height / 2}" text-anchor="middle" dominant-baseline="central" font-size="${titleSize}" font-weight="600" font-family="Inter, system-ui, sans-serif" fill="#3A3F4B">${esc(title)}</text>
    <text x="${el.x + el.width / 2}" y="${el.y + el.height / 2 + titleSize}" text-anchor="middle" font-size="${subSize}" font-family="Inter, system-ui, sans-serif" fill="#878E9C">${esc(el.pluginId)}</text>
  </g>`
}

// v0.15 (R1): rich text — per-run tspans at the shared layout's exact
// positions. The measure adapter wraps this serializer's own
// measureText (adding letterSpacing per character) so SVG output stays
// consistent with the editor's canvas metrics to the pixel.
function richTextSvg(t: TextElement, spans: TextSpan[], ctx: SvgContext): string {
  const runs = layoutRichLines(t, spans, (text, style) => measureText(text, t.fontFamily, t.fontSize, style.bold) + style.letterSpacing * text.length)
  const gradientFill = t.fillGradient ? gradientRefFor(t, ctx) : null
  const sharedAttrs = [
    `font-family="${esc(t.fontFamily)}"`,
    `font-size="${t.fontSize}"`,
    t.letterSpacing ? `letter-spacing="${t.letterSpacing}"` : '',
    opacityAttr(t),
    shadowAttrs(t, ctx),
  ]
    .filter(Boolean)
    .join(' ')
  const transform = t.rotation ? ` transform="rotate(${t.rotation} ${t.x} ${t.y})"` : ''
  let lastLineY: number | null = null
  const tspans = runs
    .map((r) => {
      const decor = [r.style.underline ? 'underline' : '', r.style.strike ? 'line-through' : ''].filter(Boolean).join(' ')
      const fill = gradientFill && r.style.color === t.fill ? gradientFill : esc(r.style.color)
      const isLineStart = lastLineY === null || Math.abs(r.y - lastLineY) > 0.5
      lastLineY = r.y
      // Only pin x/y at line start so inline bold/colored spans flow naturally with exact TTF glyph widths (no server fallback gaps!)
      const attrs = [
        isLineStart ? `x="${(t.x + r.x).toFixed(2)}"` : '',
        isLineStart ? `y="${(t.y + r.y + t.fontSize * 0.8).toFixed(2)}"` : '',
        `font-weight="${r.style.bold ? 700 : 400}"`,
        `font-style="${r.style.italic ? 'italic' : 'normal'}"`,
        decor ? `text-decoration="${decor}"` : '',
        `fill="${fill}"`,
      ]
        .filter(Boolean)
        .join(' ')
      return `<tspan ${attrs}>${esc(r.text)}</tspan>`
    })
    .join('')
  return `  <text ${sharedAttrs}${transform} xml:space="preserve">${tspans}</text>`
}

/** Render a CorelDRAW PowerClip shape (image clipped to exact shape geometry) in SVG export. */
function svgPowerClipShape(
  s: ShapeElement,
  clipShapeInner: string,
  baseFillSvg: string,
  strokeTopSvg: string,
  ctx: SvgContext,
  rotOriginX: number,
  rotOriginY: number,
  labelCx?: number,
  labelCy?: number,
): string {
  const fill = s.imageFill!
  const href = safeHref(fill.src)
  if (!href) return baseFillSvg
  const clipId = refId('pclip')
  ctx.defs.push(`  <clipPath id="${clipId}">${clipShapeInner}</clipPath>`)
  const r = computePowerClipImageRect(s.width, s.height, fill)
  const rot = s.rotation ? ` transform="rotate(${s.rotation} ${rotOriginX} ${rotOriginY})"` : ''
  const imgCx = s.x + r.cx
  const imgCy = s.y + r.cy
  const innerParts: string[] = []
  if (r.rotation) innerParts.push(`rotate(${r.rotation} ${imgCx.toFixed(2)} ${imgCy.toFixed(2)})`)
  if (r.flipH || r.flipV) {
    innerParts.push(
      `translate(${imgCx.toFixed(2)} ${imgCy.toFixed(2)}) scale(${r.flipH ? -1 : 1} ${r.flipV ? -1 : 1}) translate(${(-imgCx).toFixed(2)} ${(-imgCy).toFixed(2)})`,
    )
  }
  const innerTransform = innerParts.length ? ` transform="${innerParts.join(' ')}"` : ''
  const parts: string[] = []
  parts.push(`  <g${opacityAttr(s)}${shadowAttrs(s, ctx)}${rot}>`)
  if (baseFillSvg) parts.push(`    ${baseFillSvg}`)
  parts.push(
    `    <g clip-path="url(#${clipId})"><image href="${esc(href)}" xlink:href="${esc(href)}" x="${(s.x + r.x).toFixed(2)}" y="${(s.y + r.y).toFixed(2)}" width="${r.width.toFixed(2)}" height="${r.height.toFixed(2)}" preserveAspectRatio="none"${innerTransform} /></g>`,
  )
  if (strokeTopSvg) parts.push(`    ${strokeTopSvg}`)
  parts.push(`  </g>`)
  if (s.text) parts.push(svgShapeLabel(s, labelCx, labelCy))
  return parts.join('\n')
}

function serializeElement(el: AnyElement, ctx: SvgContext): string {
  if (!el.visible) return ''
  const transformBase = rotationTransform(el)

  switch (el.type) {
    case 'text': {
      const t = el as TextElement
      const rendered = t.uppercase ? t.text.toUpperCase() : t.text

      // v0.18 (Wave 3): list text — the shared layout (lib/list-text.ts)
      // positions marker + line tspans; flat path, single style (like
      // curved text — rich spans keep their own renderer)
      if (t.listStyle && t.listStyle !== 'none' && (t.curve ?? 0) === 0 && t.effect !== 'splice') {
        const size = svgEffectiveFontSize(t)
        const rtl = t.direction === 'rtl'
        const lines = layoutListLines(
          {
            text: rendered,
            fontFamily: t.fontFamily,
            bold: t.bold,
            italic: t.italic,
            letterSpacing: t.letterSpacing,
            lineHeight: t.lineHeight,
            fontSize: size,
            width: t.width,
            listStyle: t.listStyle,
            direction: rtl ? 'rtl' : 'ltr',
          },
          svgMeasure
        )
        const fill = t.fillGradient ? gradientRefFor(t, ctx) : t.fill
        const decor = [t.underline ? 'underline' : '', t.strike ? 'line-through' : ''].filter(Boolean).join(' ')
        const attrs = [
          `font-family="${esc(t.fontFamily)}"`,
          `font-size="${size}"`,
          `font-weight="${t.bold ? 700 : 400}"`,
          `font-style="${t.italic ? 'italic' : 'normal'}"`,
          decor ? `text-decoration="${decor}"` : '',
          t.letterSpacing ? `letter-spacing="${t.letterSpacing}"` : '',
          rtl ? `direction="rtl"` : '',
          `fill="${esc(fill)}"`,
          opacityAttr(t),
          shadowAttrs(t, ctx),
        ]
          .filter(Boolean)
          .join(' ')
        const transform = t.rotation ? ` transform="rotate(${t.rotation} ${t.x} ${t.y})"` : ''
        const body = lines
          .map((line) => {
            const y = (t.y + line.y + size * 0.8).toFixed(1)
            const anchor = t.align === 'center' ? 'middle' : t.align === 'right' ? 'end' : 'start'
            const anchorX = t.align === 'center' ? t.x + line.textX + line.textWidth / 2 : t.align === 'right' ? t.x + line.textX + line.textWidth : t.x + line.textX
            let out = `<tspan x="${anchorX.toFixed(1)}" y="${y}">${esc(line.text)}</tspan>`
            if (line.marker) {
              const mAnchor = rtl ? 'end' : 'start'
              const mX = rtl ? (t.x + line.markerX).toFixed(1) : (t.x + line.markerX).toFixed(1)
              out += `<tspan x="${mX}" y="${y}" text-anchor="${mAnchor}">${esc(line.marker)}</tspan>`
            }
            return out
          })
          .join('')
        return `  <text ${attrs}${transform} xml:space="preserve">${body}</text>`
      }

      // v0.18 (Wave 3): auto-fit — the derived size drives every attribute
      const effSize = svgEffectiveFontSize(t)

      // v0.15 (R1): rich text — spans before the flat paths (curved text
      // stays flat: the arc path is single-style by design)
      if (t.curve === 0 || t.curve === undefined) {
        const richSpans = normalizeSpans(t.spans, t.text)
        if (richSpans) return richTextSvg(t, richSpans, ctx)
      }

      // v0.6: curved text → textPath on an arc (path def carries the translate)
      const arc = arcForCurve(t.curve ?? 0, t.width)
      if (arc) {
        const pathId = refId('arc')
        ctx.defs.push(`  <path id="${pathId}" transform="translate(${t.x} ${t.y})" d="${arc.data}" fill="none" />`)
        const fill = t.fillGradient ? gradientRefFor(t, ctx) : t.fill
        const decor = [t.underline ? 'underline' : '', t.strike ? 'line-through' : ''].filter(Boolean).join(' ')
        const attrs = [
          `font-family="${esc(t.fontFamily)}"`,
          `font-size="${t.fontSize}"`,
          `font-weight="${t.bold ? 700 : 400}"`,
          `font-style="${t.italic ? 'italic' : 'normal'}"`,
          decor ? `text-decoration="${decor}"` : '',
          t.letterSpacing ? `letter-spacing="${t.letterSpacing}"` : '',
          `fill="${esc(fill)}"`,
          opacityAttr(t),
          shadowAttrs(t, ctx),
        ]
          .filter(Boolean)
          .join(' ')
        const transform = t.rotation ? ` transform="rotate(${t.rotation} ${t.x} ${t.y})"` : ''
        return `  <text ${attrs}${transform} xml:space="preserve"><textPath href="#${pathId}" xlink:href="#${pathId}">${esc(rendered)}</textPath></text>`
      }

      const lines = wrapText(rendered, t.fontFamily, effSize, t.bold, t.width)
      const lineHeight = effSize * t.lineHeight
      const fill = t.effect === 'hollow' ? 'none' : t.fillGradient ? gradientRefFor(t, ctx) : t.fill
      const fxStroke =
        t.effect === 'hollow' || t.effect === 'outline'
          ? `stroke="${esc(t.effectColor || t.fill)}" stroke-width="${(
              typeof t.effectThickness === 'number'
                ? Math.max(1, (t.effectThickness / 50) * effSize * (t.effect === 'hollow' ? 0.05 : 0.045))
                : Math.max(1, effSize * (t.effect === 'hollow' ? 0.05 : 0.045))
            ).toFixed(2)}" stroke-linejoin="round"`
          : ''
      // v0.18 (Wave 3): rtl mirrors the alignment (centre stays)
      const rtl = t.direction === 'rtl'
      const effAlign = t.align === 'center' ? 'center' : t.align === 'justify' ? 'left' : rtl ? (t.align === 'left' ? 'right' : 'left') : t.align
      const anchor = effAlign === 'center' ? 'middle' : effAlign === 'right' ? 'end' : 'start'
      const anchorX = effAlign === 'center' ? t.x + t.width / 2 : effAlign === 'right' ? t.x + t.width : t.x
      // first baseline ≈ top + ascent (0.8 × fontSize approximates Konva's ascent)
      const firstBaseline = t.y + effSize * 0.8
      const tspans = lines
        .map((line, i) => `<tspan x="${anchorX}" ${i === 0 ? `y="${firstBaseline.toFixed(1)}"` : `dy="${lineHeight.toFixed(1)}"`}>${esc(line)}</tspan>`)
        .join('')
      const decor = [t.underline ? 'underline' : '', t.strike ? 'line-through' : ''].filter(Boolean).join(' ')
      const attrs = [
        `font-family="${esc(t.fontFamily)}"`,
        `font-size="${effSize}"`,
        `font-weight="${t.bold ? 700 : 400}"`,
        `font-style="${t.italic ? 'italic' : 'normal'}"`,
        decor ? `text-decoration="${decor}"` : '',
        t.letterSpacing ? `letter-spacing="${t.letterSpacing}"` : '',
        rtl ? `direction="rtl"` : '',
        `text-anchor="${anchor}"`,
        `fill="${esc(fill)}"`,
        fxStroke,
        opacityAttr(t),
        shadowAttrs(t, ctx),
      ]
        .filter(Boolean)
        .join(' ')
      // rotation around the text box top-left (Konva semantics)
      const transform = t.rotation ? ` transform="rotate(${t.rotation} ${t.x} ${t.y})"` : ''
      if (t.effect === 'background') {
        const spread = typeof t.effectSpread === 'number' ? Math.round((t.effectSpread / 100) * Math.max(16, effSize * 0.6)) : 4
        const roundness =
          typeof t.effectRoundness === 'number'
            ? Math.round((t.effectRoundness / 100) * Math.max(12, lineHeight / 2))
            : Math.min(8, effSize * 0.2)
        const h = Math.max(t.height, lines.length * lineHeight + 8)
        return `  <g${transform}>\n    <rect x="${(t.x - spread).toFixed(1)}" y="${(t.y - spread / 2).toFixed(1)}" width="${(t.width + spread * 2).toFixed(1)}" height="${(h + spread).toFixed(1)}" rx="${roundness.toFixed(1)}" fill="${esc(t.effectBackground ?? '#EFEFEF')}" />\n    <text ${attrs} xml:space="preserve">${tspans}</text>\n  </g>`
      }
      return `  <text ${attrs}${transform} xml:space="preserve">${tspans}</text>`
    }

    case 'rect': {
      const s = el as ShapeElement
      const { fill } = fillAttrs(s, ctx)
      const gradFill = s.fillGradient ? gradientRefFor(s, ctx) : fill
      const dash = strokeDashArray(s.strokeDash, s.strokeWidth)
      const dashAttr = dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''
      if (s.imageFill?.src) {
        const rxAttr = s.cornerRadius ? ` rx="${s.cornerRadius}"` : ''
        const clipInner = s.cornerRadii
          ? `<path d="${roundedRectPathD(s.x, s.y, s.width, s.height, s.cornerRadii)}" />`
          : `<rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}"${rxAttr} />`
        const baseFill =
          gradFill && gradFill !== 'transparent'
            ? s.cornerRadii
              ? `<path d="${roundedRectPathD(s.x, s.y, s.width, s.height, s.cornerRadii)}" fill="${esc(gradFill)}" />`
              : `<rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}"${rxAttr} fill="${esc(gradFill)}" />`
            : ''
        const strokeTop =
          s.stroke && s.stroke !== 'transparent' && s.strokeWidth
            ? s.cornerRadii
              ? `<path d="${roundedRectPathD(s.x, s.y, s.width, s.height, s.cornerRadii)}" fill="none" stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}"${dashAttr} />`
              : `<rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}"${rxAttr} fill="none" stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}"${dashAttr} />`
            : ''
        return svgPowerClipShape(s, clipInner, baseFill, strokeTop, ctx, s.x, s.y)
      }
      const shapeSvg = s.cornerRadii
        ? `  <path d="${roundedRectPathD(s.x, s.y, s.width, s.height, s.cornerRadii)}"${s.stroke && s.stroke !== 'transparent' && s.strokeWidth ? ` stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}"${dashAttr}` : ''} fill="${esc(gradFill)}"${opacityAttr(s)}${blendStyleAttr(s)}${shadowAttrs(s, ctx)}${transformBase ? ` transform="rotate(${s.rotation} ${s.x} ${s.y})"` : ''} />`
        : `  <rect x="${s.x}" y="${s.y}" width="${s.width}" height="${s.height}"${s.cornerRadius ? ` rx="${s.cornerRadius}"` : ''}${s.stroke && s.stroke !== 'transparent' && s.strokeWidth ? ` stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}"${dashAttr}` : ''} fill="${esc(gradFill)}"${opacityAttr(s)}${blendStyleAttr(s)}${shadowAttrs(s, ctx)}${transformBase ? ` transform="rotate(${s.rotation} ${s.x} ${s.y})"` : ''} />`
      return s.text ? `${shapeSvg}\n${svgShapeLabel(s)}` : shapeSvg
    }

    case 'ellipse': {
      const s = el as ShapeElement
      const cx = s.x + s.width / 2
      const cy = s.y + s.height / 2
      const gradFill = s.fillGradient ? gradientRefFor(s, ctx) : s.fill
      const dash = strokeDashArray(s.strokeDash, s.strokeWidth)
      const dashAttr = dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''
      if (s.imageFill?.src) {
        const clipInner = `<ellipse cx="${cx}" cy="${cy}" rx="${s.width / 2}" ry="${s.height / 2}" />`
        const baseFill = gradFill && gradFill !== 'transparent' ? `<ellipse cx="${cx}" cy="${cy}" rx="${s.width / 2}" ry="${s.height / 2}" fill="${esc(gradFill)}" />` : ''
        const strokeTop = s.stroke && s.stroke !== 'transparent' && s.strokeWidth ? `<ellipse cx="${cx}" cy="${cy}" rx="${s.width / 2}" ry="${s.height / 2}" fill="none" stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}"${dashAttr} />` : ''
        return svgPowerClipShape(s, clipInner, baseFill, strokeTop, ctx, cx, cy, cx, cy)
      }
      const shapeSvg = `  <ellipse cx="${cx}" cy="${cy}" rx="${s.width / 2}" ry="${s.height / 2}"${s.stroke && s.stroke !== 'transparent' && s.strokeWidth ? ` stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}"${dashAttr}` : ''} fill="${esc(gradFill)}"${opacityAttr(s)}${shadowAttrs(s, ctx)}${transformBase ? ` transform="rotate(${s.rotation} ${cx} ${cy})"` : ''} />`
      return s.text ? `${shapeSvg}\n${svgShapeLabel(s, cx, cy)}` : shapeSvg
    }

    case 'triangle': {
      const s = el as ShapeElement
      const pts = `${s.x},${s.y + s.height} ${s.x + s.width / 2},${s.y} ${s.x + s.width},${s.y + s.height}`
      const gradFill = s.fillGradient ? gradientRefFor(s, ctx) : s.fill
      const dash = strokeDashArray(s.strokeDash, s.strokeWidth)
      const dashAttr = dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''
      if (s.imageFill?.src) {
        const clipInner = `<polygon points="${pts}" />`
        const baseFill = gradFill && gradFill !== 'transparent' ? `<polygon points="${pts}" fill="${esc(gradFill)}" />` : ''
        const strokeTop = s.stroke && s.stroke !== 'transparent' && s.strokeWidth ? `<polygon points="${pts}" fill="none" stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}" stroke-linejoin="round"${dashAttr} />` : ''
        return svgPowerClipShape(s, clipInner, baseFill, strokeTop, ctx, s.x, s.y)
      }
      const shapeSvg = `  <polygon points="${pts}"${s.stroke && s.stroke !== 'transparent' && s.strokeWidth ? ` stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}" stroke-linejoin="round"${dashAttr}` : ''} fill="${esc(gradFill)}"${opacityAttr(s)}${shadowAttrs(s, ctx)}${transformBase ? ` transform="rotate(${s.rotation} ${s.x} ${s.y})"` : ''} />`
      return s.text ? `${shapeSvg}\n${svgShapeLabel(s)}` : shapeSvg
    }

    case 'star': {
      // v0.18 (Wave 3): parametric — points + spike ratio from the element
      const s = el as ShapeElement
      const cx = s.x + s.width / 2
      const cy = s.y + s.height / 2
      const gradFill = s.fillGradient ? gradientRefFor(s, ctx) : s.fill
      const dash = strokeDashArray(s.strokeDash, s.strokeWidth)
      const dashAttr = dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''
      const pts = stretchPts(starPointsEx(s.numPoints ?? 5, s.innerRatio), s.x, s.y, s.width, s.height)
      if (s.imageFill?.src) {
        const ptsStr = ptsToSvg(pts)
        const clipInner = `<polygon points="${ptsStr}" />`
        const baseFill = gradFill && gradFill !== 'transparent' ? `<polygon points="${ptsStr}" fill="${esc(gradFill)}" />` : ''
        const strokeTop = s.stroke && s.stroke !== 'transparent' && s.strokeWidth ? `<polygon points="${ptsStr}" fill="none" stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}" stroke-linejoin="round"${dashAttr} />` : ''
        return svgPowerClipShape(s, clipInner, baseFill, strokeTop, ctx, cx, cy, cx, cy)
      }
      const shapeSvg = `  <polygon points="${ptsToSvg(pts)}"${s.stroke && s.stroke !== 'transparent' && s.strokeWidth ? ` stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}" stroke-linejoin="round"${dashAttr}` : ''} fill="${esc(gradFill)}"${opacityAttr(s)}${shadowAttrs(s, ctx)}${transformBase ? ` transform="rotate(${s.rotation} ${cx} ${cy})"` : ''} />`
      return s.text ? `${shapeSvg}\n${svgShapeLabel(s, cx, cy)}` : shapeSvg
    }

    case 'polygon': {
      // v0.18 (Wave 3): regular polygon — same centred geometry as star
      const s = el as ShapeElement
      const cx = s.x + s.width / 2
      const cy = s.y + s.height / 2
      const gradFill = s.fillGradient ? gradientRefFor(s, ctx) : s.fill
      const dash = strokeDashArray(s.strokeDash, s.strokeWidth)
      const dashAttr = dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''
      const pts = stretchPts(shapePolygonPoints(s.sides ?? 6), s.x, s.y, s.width, s.height)
      if (s.imageFill?.src) {
        const ptsStr = ptsToSvg(pts)
        const clipInner = `<polygon points="${ptsStr}" />`
        const baseFill = gradFill && gradFill !== 'transparent' ? `<polygon points="${ptsStr}" fill="${esc(gradFill)}" />` : ''
        const strokeTop = s.stroke && s.stroke !== 'transparent' && s.strokeWidth ? `<polygon points="${ptsStr}" fill="none" stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}" stroke-linejoin="round"${dashAttr} />` : ''
        return svgPowerClipShape(s, clipInner, baseFill, strokeTop, ctx, cx, cy, cx, cy)
      }
      const shapeSvg = `  <polygon points="${ptsToSvg(pts)}"${s.stroke && s.stroke !== 'transparent' && s.strokeWidth ? ` stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}" stroke-linejoin="round"${dashAttr}` : ''} fill="${esc(gradFill)}"${opacityAttr(s)}${shadowAttrs(s, ctx)}${transformBase ? ` transform="rotate(${s.rotation} ${cx} ${cy})"` : ''} />`
      return s.text ? `${shapeSvg}\n${svgShapeLabel(s, cx, cy)}` : shapeSvg
    }

    case 'path': {
      const s = el as ShapeElement
      if (!s.pathData) return ''
      const sx = s.width / 100
      const sy = s.height / 100
      const gradFill = s.fillGradient ? gradientRefFor(s, ctx) : s.fill
      const dash = strokeDashArray(s.strokeDash, s.strokeWidth)
      const dashAttr = dash ? ` stroke-dasharray="${dash.join(' ')}"` : ''
      // scale baked into the data: stroke-width stays uniform design px
      const d = transformPathDataToPixels(sanitizePathData(s.pathData), 0, 0, sx, sy)
      if (s.imageFill?.src) {
        const dAtPos = transformPathDataToPixels(sanitizePathData(s.pathData), s.x, s.y, sx, sy)
        const clipInner = `<path d="${dAtPos}" />`
        const baseFill = gradFill && gradFill !== 'transparent' ? `<path d="${dAtPos}" fill="${esc(gradFill)}" />` : ''
        const strokeTop = s.stroke && s.stroke !== 'transparent' && s.strokeWidth ? `<path d="${dAtPos}" fill="none" stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />` : ''
        return svgPowerClipShape(s, clipInner, baseFill, strokeTop, ctx, s.x, s.y)
      }
      return `  <path d="${d}" transform="translate(${s.x} ${s.y})${s.rotation ? ` rotate(${s.rotation} 0 0)` : ''}"${s.stroke && s.stroke !== 'transparent' && s.strokeWidth ? ` stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dashAttr}` : ''} fill="${esc(gradFill)}"${opacityAttr(s)}${shadowAttrs(s, ctx)} />`
    }

    case 'line': {
      const l = el as LineElement
      const geom = resolveConnectorGeometry(l)
      const dashAttr = geom.dashArray ? ` stroke-dasharray="${geom.dashArray.join(' ')}"` : ''
      const rot = !geom.isSmart && l.rotation ? ` transform="rotate(${l.rotation} ${l.x} ${l.y})"` : ''
      const parts: string[] = []
      if (geom.isSmart && geom.routing === 'curved' && geom.controlPoint) {
        const cx = l.x + geom.controlPoint.x
        const cy = l.y + geom.controlPoint.y
        parts.push(
          `  <path d="M ${geom.x1} ${geom.y1} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${geom.x2} ${geom.y2}" fill="none" stroke="${esc(l.stroke)}" stroke-width="${l.strokeWidth}" stroke-linecap="round"${dashAttr}${opacityAttr(l)} />`
        )
      } else if (geom.points.length > 4) {
        const pts: string[] = []
        for (let i = 0; i + 1 < geom.points.length; i += 2) {
          pts.push(`${(l.x + geom.points[i]).toFixed(1)},${(l.y + geom.points[i + 1]).toFixed(1)}`)
        }
        parts.push(
          `  <polyline points="${pts.join(' ')}" fill="none" stroke="${esc(l.stroke)}" stroke-width="${l.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dashAttr}${opacityAttr(l)}${rot} />`
        )
      } else {
        const ex = l.x + (geom.points[2] ?? 12)
        const ey = l.y + (geom.points[3] ?? 0)
        parts.push(
          `  <line x1="${l.x}" y1="${l.y}" x2="${ex}" y2="${ey}" stroke="${esc(l.stroke)}" stroke-width="${l.strokeWidth}" stroke-linecap="round"${dashAttr}${opacityAttr(l)}${rot} />`
        )
      }
      const endX = geom.points[geom.points.length - 2] ?? 0
      const endY = geom.points[geom.points.length - 1] ?? 0
      const caps = [
        capGeometry(l.x, l.y, geom.startAngle + Math.PI, l.strokeWidth, geom.startCap),
        capGeometry(l.x + endX, l.y + endY, geom.endAngle, l.strokeWidth, geom.endCap),
      ]
      for (const c of caps) {
        if (!c) continue
        if (c.kind === 'polygon') {
          const pts: string[] = []
          for (let i = 0; i + 1 < c.points.length; i += 2) pts.push(`${c.points[i].toFixed(1)},${c.points[i + 1].toFixed(1)}`)
          parts.push(`  <polygon points="${pts.join(' ')}" fill="${esc(l.stroke)}"${opacityAttr(l)}${rot} />`)
        } else if (c.kind === 'polyline') {
          const pts: string[] = []
          for (let i = 0; i + 1 < c.points.length; i += 2) pts.push(`${c.points[i].toFixed(1)},${c.points[i + 1].toFixed(1)}`)
          parts.push(`  <polyline points="${pts.join(' ')}" fill="none" stroke="${esc(l.stroke)}" stroke-width="${l.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${opacityAttr(l)}${rot} />`)
        } else {
          parts.push(`  <circle cx="${c.cx.toFixed(1)}" cy="${c.cy.toFixed(1)}" r="${c.r.toFixed(1)}" fill="${esc(l.stroke)}"${opacityAttr(l)}${rot} />`)
        }
      }
      if (l.label) {
        const fs = l.labelSize ?? 16
        parts.push(
          `  <text x="${(l.x + geom.mid.x).toFixed(1)}" y="${(l.y + geom.mid.y).toFixed(1)}" font-family="Poppins, sans-serif" font-size="${fs}" font-weight="700" fill="${esc(l.labelColor ?? l.stroke)}" text-anchor="middle" dominant-baseline="central">${esc(l.label)}</text>`
        )
      }
      return parts.join('\n')
    }

    case 'stroke': {
      const s = el as StrokeElement
      if (!s.points || s.points.length < 4) return ''
      const pts: string[] = []
      for (let i = 0; i + 1 < s.points.length; i += 2) {
        pts.push(`${(s.x + s.points[i]).toFixed(1)},${(s.y + s.points[i + 1]).toFixed(1)}`)
      }
      const strokeTransform = transformBase.trim() ? ` transform="${transformBase.trim()}"` : ''
      return `  <polyline points="${pts.join(' ')}" fill="none" stroke="${esc(s.stroke)}" stroke-width="${s.strokeWidth}" stroke-linecap="${esc(s.lineCap ?? 'round')}" stroke-linejoin="round"${opacityAttr(s)}${shadowAttrs(s, ctx)}${strokeTransform} />`
    }

    case 'image': {
      const im = el as ImageElement
      const href = safeHref(im.src)
      if (!href) return ''
      // v0.18 (Wave 3): shape mask wins over the corner-radius clip
      const maskPts =
        isMaskShape(im.maskShape) && im.maskShape !== 'none'
          ? maskPolygon(im.maskShape, im.maskSides, im.maskInnerRatio)
          : null
      const clipId = maskPts || im.radius ? refId('clip') : null
      if (maskPts) {
        ctx.defs.push(`  <clipPath id="${clipId}"><polygon points="${ptsToSvg(scalePts(maskPts, im.x, im.y, im.width, im.height))}" /></clipPath>`)
      } else if (im.radius) {
        ctx.defs.push(`  <clipPath id="${clipId}"><rect x="${im.x}" y="${im.y}" width="${im.width}" height="${im.height}" rx="${im.radius}" /></clipPath>`)
      }
      // flips mirror around the image center; rotation pivots around top-left (im.x, im.y) to match Konva ImageNode!
      const cxImg = im.x + im.width / 2
      const cyImg = im.y + im.height / 2
      const fx = im.flipH ? `translate(${2 * cxImg} 0) scale(-1 1)` : ''
      const fy = im.flipV ? `translate(0 ${2 * cyImg}) scale(1 -1)` : ''
      const transform = [im.rotation ? `rotate(${im.rotation} ${im.x} ${im.y})` : '', fx, fy]
        .filter(Boolean)
        .join(' ')
      // v0.14 (D4): adjustments + filter preset as SVG filter primitives
      // (documented approximations — see lib/image-filters.ts); the
      // vignette preset renders as a clipped radial-gradient overlay
      // riding the same clip + transform as the image
      const filt = svgImageFilterParts(
        im,
        { defs: (markup) => ctx.defs.push(markup), nextId: refId },
        { x: im.x, y: im.y, w: im.width, h: im.height },
        `${clipId ? ` clip-path="url(#${clipId})"` : ''}${transform ? ` transform="${transform}"` : ''}`
      )
      const imgShadow = shadowAttrs(im, ctx)
      const imageCore = `  <image href="${esc(href)}" x="${im.x}" y="${im.y}" width="${im.width}" height="${im.height}"${clipId ? ` clip-path="url(#${clipId})"` : ''}${transform ? ` transform="${transform}"` : ''}${filt.attr}${opacityAttr(im)}${filt.attr ? '' : imgShadow} preserveAspectRatio="none" />`
      const image = filt.attr && imgShadow ? `  <g${imgShadow}>\n${imageCore}\n  </g>` : imageCore
      const border =
        (im.borderWidth ?? 0) > 0 && im.borderColor
          ? `\n  <rect x="${im.x}" y="${im.y}" width="${im.width}" height="${im.height}"${im.radius && !maskPts ? ` rx="${im.radius}"` : ''} fill="none" stroke="${esc(im.borderColor)}" stroke-width="${im.borderWidth}"${im.rotation ? ` transform="rotate(${im.rotation} ${im.x} ${im.y})"` : ''}${opacityAttr(im)} />`
          : ''
      return filt.overlay ? `${image}\n${filt.overlay}${border}` : `${image}${border}`
    }

    case 'sticker': {
      const sk = el as StickerElement
      const cx = sk.x + sk.width / 2
      const cy = sk.y + sk.height / 2
      // v0.22 sticker packs: authored vector stickers nest inline —
      // the exported file stays vector (same approach as plugin SVGs)
      if (sk.svg) {
        const checked = sanitizePluginSvg(sk.svg.trim())
        if (checked.ok) {
          const open = /^<svg[^>]*>/.exec(checked.svg)
          const end = checked.svg.lastIndexOf('</svg>')
          if (open && end > open[0].length) {
            const inner = checked.svg.slice(open[0].length, end)
            const attrs = open[0]
              .slice(4, -1)
              .replace(/\s(?:x|y|width|height)\s*=\s*(?:"[^"]*"|'[^']*')/g, '')
            return `  <svg${attrs} x="${sk.x}" y="${sk.y}" width="${sk.width}" height="${sk.height}"${opacityAttr(sk)}${transformBase ? ` transform="rotate(${sk.rotation} ${cx} ${cy})"` : ''}>${inner}</svg>`
          }
        }
      }
      return `  <text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" font-size="${sk.fontSize}" font-family="'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif"${opacityAttr(sk)}${transformBase ? ` transform="rotate(${sk.rotation} ${cx} ${cy})"` : ''}>${esc(sk.char)}</text>`
    }

    // v0.13 (P4): plugin elements — the renderer's SANITIZED svg is
    // embedded as a nested <svg> positioned at the element box (the
    // research §4.4/§4.5 promise: plugin elements in every export
    // with zero per-plugin code). No cached render (plugin missing /
    // failed / timed out) → the same neutral placeholder card the
    // canvas shows — the element stays VISIBLE in the file.
    case 'plugin': {
      const pl = el as PluginElement
      const entry = getRenderEntry(renderKey(pl, 'export'))
      const cx = pl.x + pl.width / 2
      const cy = pl.y + pl.height / 2
      const rotate = pl.rotation ? ` rotate(${pl.rotation} ${cx} ${cy})` : ''
      if (entry?.status === 'ok' && entry.svg) {
        const nested = nestPluginSvg(entry.svg, pl.x, pl.y, pl.width, pl.height)
        if (nested) {
          return `  <g${rotate ? ` transform="${rotate.trim()}"` : ''}${opacityAttr(pl)}${shadowAttrs(pl, ctx)}>${nested}</g>`
        }
      }
      if (entry?.status === 'ok' && entry.dataUrl) {
        // raster renderer output — embed like an image
        return `  <image href="${esc(entry.dataUrl)}" x="${pl.x}" y="${pl.y}" width="${pl.width}" height="${pl.height}"${rotate ? ` transform="${rotate.trim()}"` : ''}${opacityAttr(pl)} preserveAspectRatio="none" />`
      }
      return pluginPlaceholderSvg(pl, rotate)
    }

    case 'group': {
      const g = el as GroupElement
      const children = g.children
        .filter((c) => c.visible)
        .map((c) => serializeElement({ ...c, x: c.x - g.x, y: c.y - g.y, rotation: c.rotation } as AnyElement, ctx))
        .filter(Boolean)
        .join('\n')
      return `  <g transform="translate(${g.x} ${g.y})${g.rotation ? ` rotate(${g.rotation})` : ''}"${opacityAttr(g)}>\n${children}\n  </g>`
    }

    case 'table': {
      const tb = el as TableElement
      const geo = tableGeometry(tb)
      const parts: string[] = []
      for (let idx = 0; idx < tb.rows * tb.cols; idx += 1) {
        const r = Math.floor(idx / tb.cols)
        const c = idx % tb.cols
        const cell = tb.cells[idx] ?? { text: '' }
        const isHeader = r === 0
        const cellFill = cell.fill ?? (isHeader ? tb.headerFill : tb.fill)
        const x = tb.x + geo.colX[c]
        const y = tb.y + r * geo.rowH
        const w = geo.colW[c]
        const h = geo.rowH
        parts.push(`  <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"${cellFill !== 'transparent' ? ` fill="${esc(cellFill)}"` : ' fill="none"'} stroke="${esc(tb.borderColor)}" stroke-width="${tb.borderWidth}" />`)
        if (cell.text) {
          const textColor = isHeader ? (tb.headerTextColor ?? '#FFFFFF') : tb.textColor
          const baseline = y + h / 2 + tb.fontSize * 0.35
          parts.push(`  <text x="${(x + 10).toFixed(1)}" y="${baseline.toFixed(1)}" font-family="${esc(tb.fontFamily)}" font-size="${tb.fontSize}" font-weight="${cell.bold || isHeader ? 700 : 400}" fill="${esc(textColor)}">${esc(cell.text)}</text>`)
        }
      }
      const transform = tb.rotation ? ` transform="rotate(${tb.rotation} ${tb.x} ${tb.y})"` : ''
      const open = `<g${transform}${opacityAttr(tb)}${shadowAttrs(tb, ctx)}>`
      return `${open}\n${parts.join('\n')}\n  </g>`
    }

    case 'frame': {
      const fr = el as FrameElement
      const clipId = refId('fclip')
      const d = frameClipPathD(fr.frameShape, fr.width, fr.height, fr.radius)
      ctx.defs.push(`  <clipPath id="${clipId}"><path transform="translate(${fr.x} ${fr.y})" d="${d}" /></clipPath>`)
      const rotate = fr.rotation ? ` transform="rotate(${fr.rotation} ${fr.x} ${fr.y})"` : ''
      const href = fr.src ? safeHref(fr.src) : null
      const ap = frameAperture(fr.frameShape, fr.width, fr.height)
      const zoomMul = Math.max(1, Math.min(3, fr.imageScale ?? 1))
      const panX = fr.imageOffsetX ?? 0
      const panY = fr.imageOffsetY ?? 0
      let bezel = ''
      if (fr.frameShape === 'polaroid') {
        bezel = `  <rect x="${fr.x}" y="${fr.y}" width="${fr.width}" height="${fr.height}" rx="6" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.5" />\n`
      } else if (fr.frameShape === 'phone') {
        bezel = `  <rect x="${fr.x}" y="${fr.y}" width="${fr.width}" height="${fr.height}" rx="${Math.max(16, Math.round(Math.min(fr.width, fr.height) * 0.11))}" fill="#111827" stroke="#334155" stroke-width="3" />\n`
      } else if (fr.frameShape === 'browser') {
        bezel = `  <rect x="${fr.x}" y="${fr.y}" width="${fr.width}" height="${fr.height}" rx="10" fill="#1E293B" stroke="#334155" stroke-width="1.5" />\n`
      }
      let content = ''
      if (href && fr.naturalWidth > 0 && fr.naturalHeight > 0) {
        const scale = Math.max(ap.w / fr.naturalWidth, ap.h / fr.naturalHeight) * zoomMul
        const dw = fr.naturalWidth * scale
        const dh = fr.naturalHeight * scale
        const dx = fr.x + ap.x + (ap.w - dw) / 2 + panX
        const dy = fr.y + ap.y + (ap.h - dh) / 2 + panY
        content = `  <image href="${esc(href)}" x="${dx.toFixed(1)}" y="${dy.toFixed(1)}" width="${dw.toFixed(1)}" height="${dh.toFixed(1)}" clip-path="url(#${clipId})" preserveAspectRatio="none" />`
      } else {
        content = `  <path transform="translate(${fr.x} ${fr.y})" d="${d}" fill="${esc(fr.fill)}" fill-opacity="0.16" stroke="rgba(255,255,255,0.85)" stroke-width="2" stroke-dasharray="8 6" />`
      }
      const border =
        fr.stroke && fr.stroke !== 'transparent' && fr.strokeWidth && fr.strokeWidth > 0
          ? `\n  <path transform="translate(${fr.x} ${fr.y})" d="${d}" fill="none" stroke="${esc(fr.stroke)}" stroke-width="${fr.strokeWidth}" />`
          : ''
      const open = `<g${rotate}${opacityAttr(fr)}${shadowAttrs(fr, ctx)}>`
      return `${open}\n${bezel}${content}${border}\n  </g>`
    }

    case 'chart': {
      // v0.14 (D7): primitives → SVG. Geometry identical to the editor
      // and video export by construction (lib/chart-geometry.ts).
      const ch = el as ChartElement
      const f = (n: number): string => (Math.round(n * 10) / 10).toString()
      const parts: string[] = []
      for (const p of chartPrimitives(ch)) {
        switch (p.kind) {
          case 'rect':
            parts.push(`  <rect x="${f(p.x)}" y="${f(p.y)}" width="${f(p.w)}" height="${f(p.h)}"${p.r ? ` rx="${f(p.r)}"` : ''} fill="${esc(p.fill)}"${p.stroke ? ` stroke="${esc(p.stroke)}" stroke-width="${f(p.strokeWidth ?? 1)}"` : ''} />`)
            break
          case 'line':
            parts.push(`  <line x1="${f(p.x1)}" y1="${f(p.y1)}" x2="${f(p.x2)}" y2="${f(p.y2)}" stroke="${esc(p.stroke)}" stroke-width="${f(p.width)}"${p.dash ? ` stroke-dasharray="${p.dash.join(' ')}"` : ''} />`)
            break
          case 'polyline':
            parts.push(`  <polyline points="${p.points.map(f).join(' ')}" fill="none" stroke="${esc(p.stroke)}" stroke-width="${f(p.width)}" stroke-linecap="round" stroke-linejoin="round" />`)
            break
          case 'circle':
            parts.push(`  <circle cx="${f(p.cx)}" cy="${f(p.cy)}" r="${f(p.r)}" fill="${esc(p.fill)}"${p.stroke ? ` stroke="${esc(p.stroke)}" stroke-width="${f(p.strokeWidth ?? 1)}"` : ''} />`)
            break
          case 'arc': {
            // annular sector path (clockwise in the y-down system)
            const x0 = p.cx + p.rOut * Math.cos(p.a0)
            const y0 = p.cy + p.rOut * Math.sin(p.a0)
            const x1 = p.cx + p.rOut * Math.cos(p.a1)
            const y1 = p.cy + p.rOut * Math.sin(p.a1)
            const x2 = p.cx + p.rIn * Math.cos(p.a1)
            const y2 = p.cy + p.rIn * Math.sin(p.a1)
            const x3 = p.cx + p.rIn * Math.cos(p.a0)
            const y3 = p.cy + p.rIn * Math.sin(p.a0)
            const large = p.a1 - p.a0 > Math.PI ? 1 : 0
            parts.push(`  <path d="M ${f(x0)} ${f(y0)} A ${f(p.rOut)} ${f(p.rOut)} 0 ${large} 1 ${f(x1)} ${f(y1)} L ${f(x2)} ${f(y2)} A ${f(p.rIn)} ${f(p.rIn)} 0 ${large} 0 ${f(x3)} ${f(y3)} Z" fill="${esc(p.fill)}" />`)
            break
          }
          case 'text':
            parts.push(`  <text x="${f(p.x)}" y="${f(p.y)}" font-family="${esc(p.family)}" font-size="${f(p.size)}"${p.bold ? ' font-weight="700"' : ''} fill="${esc(p.fill)}" text-anchor="${p.anchor}">${esc(p.text)}</text>`)
            break
        }
      }
      const transform = `translate(${ch.x} ${ch.y})${ch.rotation ? ` rotate(${ch.rotation})` : ''}`
      return `<g transform="${transform}"${opacityAttr(ch)}${shadowAttrs(ch, ctx)}>\n${parts.join('\n')}\n  </g>`
    }

    case 'embed': {
      const em = el as EmbedElement
      const { bandH, iconR } = embedLayout(em.width, em.height)
      const x = em.x
      const y = em.y
      const w = em.width
      const h = em.height
      const cx = x + w / 2
      const cy = y + bandH / 2
      const parts: string[] = []
      parts.push(`  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="#15171C" />`)
      const thumb = em.kind === 'youtube' ? youtubeThumbUrl(em.url) : null
      // top-rounded media band path (bottom edge straight, meets the label area)
      const bandPath = `M ${x + 14} ${y} H ${x + w - 14} Q ${x + w} ${y} ${x + w} ${y + 14} V ${y + bandH} H ${x} V ${y + 14} Q ${x} ${y} ${x + 14} ${y} Z`
      if (thumb) {
        const clipId = refId('eclip')
        ctx.defs.push(`  <clipPath id="${clipId}"><path d="${bandPath}" /></clipPath>`)
        parts.push(`  <image href="${esc(thumb)}" x="${x}" y="${y}" width="${w}" height="${bandH}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})" />`)
      } else {
        parts.push(`  <path d="${bandPath}" fill="${esc(em.tint)}" fill-opacity="0.28" />`)
      }
      // icon glyph
      if (em.kind === 'youtube') {
        parts.push(`  <circle cx="${cx}" cy="${cy}" r="${iconR}" fill="rgba(255,255,255,0.92)" />`)
        parts.push(`  <polygon points="${cx - iconR * 0.32},${cy - iconR * 0.42} ${cx - iconR * 0.32},${cy + iconR * 0.42} ${cx + iconR * 0.46},${cy}" fill="#FF0033" />`)
      } else if (em.kind === 'map') {
        parts.push(`  <circle cx="${cx}" cy="${cy}" r="${iconR}" fill="rgba(255,255,255,0.95)" />`)
        parts.push(`  <ellipse cx="${cx}" cy="${cy - iconR * 0.12}" rx="${iconR * 0.34}" ry="${iconR * 0.46}" fill="#34A853" />`)
        parts.push(`  <polygon points="${cx - iconR * 0.24},${cy + iconR * 0.1} ${cx},${cy + iconR * 0.58} ${cx + iconR * 0.24},${cy + iconR * 0.1}" fill="#34A853" />`)
      } else {
        const s = iconR * 0.8
        parts.push(`  <circle cx="${cx}" cy="${cy}" r="${iconR}" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.9)" stroke-width="2.5" />`)
        parts.push(`  <path d="M ${cx - s * 0.4} ${cy + s * 0.4} L ${cx + s * 0.42} ${cy - s * 0.42} M ${cx - s * 0.05} ${cy - s * 0.42} L ${cx + s * 0.42} ${cy - s * 0.42} L ${cx + s * 0.42} ${cy + s * 0.05}" stroke="#FFFFFF" stroke-width="${Math.max(2, iconR * 0.16)}" stroke-linecap="round" stroke-linejoin="round" fill="none" />`)
      }
      // labels
      const host = hostOf(em.url).toUpperCase()
      const title = em.title ?? em.url
      parts.push(`  <text x="${x + 14}" y="${y + bandH + 24}" font-family="Inter" font-size="${Math.max(9, Math.round(h * 0.055))}" letter-spacing="1.2" fill="rgba(255,255,255,0.55)">${esc(host)}</text>`)
      parts.push(`  <text x="${x + 14}" y="${y + bandH + 44}" font-family="Inter" font-size="${Math.max(11, Math.round(h * 0.07))}" font-weight="600" fill="#FFFFFF">${esc(title.length > 46 ? title.slice(0, 46) + '…' : title)}</text>`)
      const rotate = em.rotation ? ` transform="rotate(${em.rotation} ${x} ${y})"` : ''
      const open = `<g${rotate}${opacityAttr(em)}${shadowAttrs(em, ctx)}>`
      return `${open}\n${parts.join('\n')}\n  </g>`
    }

    default:
      return ''
    }
}

function gradientRefFor(el: { fillGradient?: GradientFill | null; width: number; height: number }, ctx: SvgContext): string {
  if (!el.fillGradient) return 'none'
  const id = refId('grad')
  ctx.defs.push(gradientDef(el.fillGradient, el.width, el.height, id))
  return `url(#${id})`
}

/** Path data sanitizer — keeps a safe subset of SVG path commands. */
function sanitizePathData(d: string): string {
  // allow M,m,L,l,H,h,V,v,C,c,S,s,Q,q,T,t,A,a,Z,z + numbers (including scientific e/E)/commas/spaces
  const cleaned = d.replace(/[^MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]/g, '')
  return esc(cleaned)
}

// ── page → SVG ───────────────────────────────────────────────

export interface SvgExportOptions {
  transparentBg?: boolean
}

/** Serialize one page to a standalone SVG document string. */
export function exportPageToSVG(
  page: PageData,
  designWidth: number,
  designHeight: number,
  opts?: SvgExportOptions
): string {
  refCounter = 0
  const ctx: SvgContext = { defs: [] }
  // v0.18 (Wave 3): per-page size override (falls back to the design size
  // for every pre-v0.18 document — pageSize validates + clamps)
  const { width: W, height: H } = pageSize(page, designWidth, designHeight)

  // background (omitted when transparentBg is enabled)
  let bgOut = ''
  if (!opts?.transparentBg) {
    if (page.background.type === 'solid') {
      bgOut = `  <rect width="${W}" height="${H}" fill="${esc(page.background.color)}" />`
    } else if (page.background.type === 'gradient') {
      const bgGrad: GradientFill = {
        type: 'linear',
        from: page.background.from,
        to: page.background.to,
        angle: page.background.angle,
      }
      const fill = gradientRefFor({ fillGradient: bgGrad, width: W, height: H }, ctx)
      bgOut = `  <rect width="${W}" height="${H}" fill="${fill}" />`
    } else if (page.background.type === 'image') {
      const href = safeHref(page.background.src)
      const fallback = esc(page.background.fallbackColor ?? '#FFFFFF')
      bgOut = `  <rect width="${W}" height="${H}" fill="${fallback}" />` +
        (href ? `\n  <image href="${esc(href)}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice" />` : '')
    }
  }

  const elements = page.elements
    .map((el) => {
      const out = serializeElement(el, ctx)
      if (!out) return ''
      if (el.blendMode && el.blendMode !== 'source-over' && !out.includes('mix-blend-mode:')) {
        return `  <g${blendStyleAttr(el)}>\n${out}\n  </g>`
      }
      return out
    })
    .filter(Boolean)
    .join('\n')

  const defs = ctx.defs.length ? `<defs>\n${ctx.defs.join('\n')}\n</defs>\n` : ''

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
${defs}${bgOut}
${elements}
</svg>
`
}

/** Serialize all pages → array of SVG strings (one file per page). */
export function exportDesignToSVGs(
  pages: PageData[],
  designWidth: number,
  designHeight: number,
  opts?: SvgExportOptions
): string[] {
  return pages.map((p) => exportPageToSVG(p, designWidth, designHeight, opts))
}

/** Trigger a browser download of an SVG string. */
export function downloadSVG(svg: string, filename: string): void {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
