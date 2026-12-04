'use client'

/**
 * Browser-safe zero-Node-dependency builders for NAIXTE Pro Studio UI.
 * Powers instant live previews & 1-click canvas insertions for:
 * - 360° Polar Circular Stamps
 * - Official Multi-Color Brand Social Icons
 * - Bold Outlined Sticker Display Text
 * - Auto-Width Wrapping Chip Groups (native editable rect + text)
 * - Smooth Bezier Curve Ribbons
 * - Diagonal Repeating Watermark Overlays
 * - Concentric Frame Rings (grouped cleanly with selected FrameElement)
 */

import {
  createGroupElement,
  createShapeElement,
  createTextElement,
  type AnyElement,
  type FrameElement,
  type ShadowConfig,
} from '@/lib/types'

const NO_SHADOW: ShadowConfig = { enabled: false, color: 'rgba(0,0,0,0.2)', blur: 0, offsetX: 0, offsetY: 0 }

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function svgToDataUrlBrowser(svg: string): string {
  const utf8 = encodeURIComponent(svg).replace(/%([0-9A-F]{2})/g, (_m, hex: string) =>
    String.fromCharCode(parseInt(hex, 16))
  )
  return `data:image/svg+xml;base64,${btoa(utf8)}`
}

export function buildCircularStampBrowser(opts: {
  ringText: string
  centerText: string
  centerSubtext?: string
  size?: number
  bg?: string
  bgOpacity?: number
  borderColor?: string
  ringTextColor?: string
  fontFamily?: string
  repeat?: number
}): string {
  const size = Math.max(100, Math.round(opts.size || 280))
  const cx = size / 2
  const cy = size / 2
  const outerR = size * 0.48
  const innerLineR = size * 0.445
  const textR = size * 0.378
  const bg = opts.bg || '#26282D'
  const bgOpacity = opts.bgOpacity !== undefined ? Math.min(1, Math.max(0.1, opts.bgOpacity)) : 0.92
  const borderColor = opts.borderColor || '#15161A'
  const textColor = opts.ringTextColor || '#FFFFFF'
  const fontFamily = opts.fontFamily || 'Poppins'

  const baseUnit = (opts.ringText || '• PREMIUM QUALITY').trim()
  const repeat = opts.repeat && opts.repeat > 0 ? opts.repeat : 3
  const chars = [...(Array.from({ length: repeat }, () => baseUnit).join(' ') + ' ')]
  const n = Math.max(1, chars.length)
  const circum = 2 * Math.PI * textR
  const ringFontSize = Math.min(size * 0.072, Math.max(8, (circum / n) * 1.18))

  const charNodes = chars
    .map((ch, idx) => {
      if (ch === ' ') return ''
      const angleDeg = (idx / n) * 360 - 90
      const rad = (angleDeg * Math.PI) / 180
      const x = cx + textR * Math.cos(rad)
      const y = cy + textR * Math.sin(rad)
      const rot = angleDeg + 90
      return `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" transform="rotate(${rot.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)})" text-anchor="middle" dominant-baseline="central" font-family="${esc(fontFamily)}" font-weight="600" font-size="${ringFontSize.toFixed(1)}" fill="${esc(textColor)}">${esc(ch)}</text>`
    })
    .filter(Boolean)
    .join('')

  const centerSize = Math.round(size * 0.14)
  const centerY = opts.centerSubtext ? cy - size * 0.03 : cy
  const subNode = opts.centerSubtext
    ? `<text x="${cx}" y="${(centerY + centerSize * 0.9).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="${esc(fontFamily)}" font-weight="500" font-size="${Math.round(centerSize * 0.42)}" fill="${esc(textColor)}" opacity="0.82">${esc(opts.centerSubtext)}</text>`
    : ''

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">` +
    `<circle cx="${cx}" cy="${cy}" r="${outerR.toFixed(1)}" fill="${esc(bg)}" fill-opacity="${bgOpacity.toFixed(2)}" stroke="${esc(borderColor)}" stroke-width="4"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${innerLineR.toFixed(1)}" fill="none" stroke="${esc(textColor)}" stroke-opacity="0.18" stroke-width="1.2"/>` +
    charNodes +
    `<text x="${cx}" y="${centerY.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="${esc(fontFamily)}" font-weight="700" font-size="${centerSize}" fill="${esc(textColor)}">${esc(opts.centerText || 'NAIXTE')}</text>` +
    subNode +
    `</svg>`

  return svgToDataUrlBrowser(svg)
}

export const PRO_BRAND_ICONS = [
  { id: 'instagram', label: 'Instagram', paths: '<rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/>', officialFill: 'url(#igGrad)', rxRatio: 0.28, defs: '<defs><radialGradient id="igGrad" cx="30%" cy="107%" r="150%"><stop offset="0%" stop-color="#FDF497"/><stop offset="45%" stop-color="#FD5949"/><stop offset="68%" stop-color="#D6249F"/><stop offset="100%" stop-color="#285AEB"/></radialGradient></defs>' },
  { id: 'whatsapp', label: 'WhatsApp', paths: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/><path d="M9.5 9.5c.4 1.8 2.2 3.6 4 4l1.1-1.1a.8.8 0 0 1 .9-.15l1.3.65a.8.8 0 0 1 .4.95c-.3 1-1.3 1.55-2.3 1.45-2.9-.3-5.8-3.2-6.1-6.1-.1-1 .45-2 1.45-2.3a.8.8 0 0 1 .95.4l.65 1.3a.8.8 0 0 1-.15.9z"/>', officialFill: '#25D366', rxRatio: 0.5 },
  { id: 'tiktok', label: 'TikTok', paths: '<path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/>', officialFill: '#111111', rxRatio: 0.28, extraPaths: '<g transform="translate(-0.7 -0.7)" stroke="#25F4EE" opacity="0.85"><path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/></g><g transform="translate(0.7 0.7)" stroke="#FE2C55" opacity="0.85"><path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/></g>' },
  { id: 'youtube', label: 'YouTube', paths: '<rect width="20" height="14" x="2" y="5" rx="4"/><polygon points="10,9 15,12 10,15" fill="currentColor" stroke="none"/>', officialFill: '#FF0000', rxRatio: 0.26 },
  { id: 'linkedin', label: 'LinkedIn', paths: '<rect width="18" height="18" x="3" y="3" rx="3"/><path d="M8 11v5"/><path d="M8 8v.01"/><path d="M12 16v-5"/><path d="M16 16v-3a2 2 0 0 0-4 0"/>', officialFill: '#0A66C2', rxRatio: 0.22 },
  { id: 'facebook', label: 'Facebook', paths: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>', officialFill: '#1877F2', rxRatio: 0.5 },
  { id: 'x', label: 'X', paths: '<path d="M4 4l16 16"/><path d="M20 4L4 20"/>', officialFill: '#111111', rxRatio: 0.5 },
  { id: 'check-circle', label: 'Check', paths: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>', officialFill: '#10B981', rxRatio: 0.5 },
  { id: 'globe', label: 'Web', paths: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>', officialFill: '#0EA5E9', rxRatio: 0.5 },
  { id: 'phone', label: 'Phone', paths: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/>', officialFill: '#1E293B', rxRatio: 0.5 },
  { id: 'mail', label: 'Mail', paths: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>', officialFill: '#6366F1', rxRatio: 0.28 },
  { id: 'map-pin', label: 'Pin', paths: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>', officialFill: '#EF4444', rxRatio: 0.5 },
] as const

export function buildBrandIconBrowser(id: string, brandColor: boolean, customColor = '#111827'): string {
  const def = PRO_BRAND_ICONS.find((i) => i.id === id) ?? PRO_BRAND_ICONS[0]
  const pad = brandColor ? 6 : 2
  const vb = 24 + pad * 2
  const stroke = brandColor ? '#FFFFFF' : customColor
  const badge = brandColor
    ? `<rect x="0" y="0" width="${vb}" height="${vb}" rx="${(vb * def.rxRatio).toFixed(2)}" fill="${def.officialFill}"/>`
    : ''
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb} ${vb}" width="64" height="64">` +
    (brandColor && 'defs' in def ? def.defs : '') +
    badge +
    `<g transform="translate(${pad} ${pad})" fill="none" stroke="${esc(stroke)}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" color="${esc(stroke)}">` +
    (brandColor && 'extraPaths' in def ? def.extraPaths : '') +
    def.paths +
    `</g></svg>`
  return svgToDataUrlBrowser(svg)
}

export function buildStickerTextBrowser(opts: {
  text: string
  width?: number
  height?: number
  fontFamily?: string
  fontSize?: number
  fill?: string
  strokeColor?: string
  strokeWidth?: number
}): string {
  const w = Math.max(120, Math.round(opts.width || 620))
  const h = Math.max(80, Math.round(opts.height || 150))
  const fs = Math.max(24, Math.round(opts.fontSize || 88))
  const sw = opts.strokeWidth ?? Math.max(12, Math.round(fs * 0.2))
  const font = opts.fontFamily || 'Montserrat'
  const fill = opts.fill || '#FFFDF4'
  const stroke = opts.strokeColor || '#1A1E28'
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">` +
    `<text x="${w / 2}" y="${h / 2}" text-anchor="middle" dominant-baseline="central" font-family="${esc(font)}" font-weight="900" font-size="${fs}" fill="${esc(fill)}" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linejoin="round" paint-order="stroke fill">${esc(opts.text || 'PROMO!')}</text>` +
    `</svg>`
  return svgToDataUrlBrowser(svg)
}

export function buildWatermarkBrowser(opts: {
  width: number
  height: number
  text: string
  color?: string
  opacity?: number
  angle?: number
  fontSize?: number
}): string {
  const w = Math.max(200, Math.round(opts.width))
  const h = Math.max(200, Math.round(opts.height))
  const text = (opts.text || 'NAIXTE').trim()
  const color = opts.color || '#94A3B8'
  const opacity = opts.opacity ?? 0.1
  const angle = opts.angle ?? -16
  const fontSize = opts.fontSize ?? 56
  const stepX = Math.max(fontSize * 3.5, 360)
  const stepY = Math.max(fontSize * 2.6, 250)
  const items: string[] = []
  let row = 0
  for (let y = -stepY; y < h + stepY; y += stepY) {
    const ox = (row % 2) * (stepX * 0.45)
    for (let x = -stepX; x < w + stepX; x += stepX) {
      const px = Math.round(x + ox)
      const py = Math.round(y)
      items.push(`<text x="${px}" y="${py}" transform="rotate(${angle} ${px} ${py})" font-family="Poppins, sans-serif" font-weight="700" font-size="${fontSize}" fill="${esc(color)}" fill-opacity="${opacity.toFixed(3)}">${esc(text)}</text>`)
    }
    row++
  }
  return svgToDataUrlBrowser(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${items.join('')}</svg>`)
}

export function buildCurveRibbonBrowser(stroke = '#FFFFFF', strokeWidth = 7): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 360" width="520" height="360"><path d="M 10 350 C 40 220 160 205 270 190 C 375 176 420 110 398 58 C 376 12 300 22 280 86 C 258 158 308 300 490 350" fill="none" stroke="${esc(stroke)}" stroke-width="${strokeWidth}" stroke-linecap="round"/></svg>`
  return svgToDataUrlBrowser(svg)
}

export function buildSketchCircleBrowser(width = 240, height = 84, color = '#DC2626'): string {
  const w = Math.max(40, Math.round(width))
  const h = Math.max(24, Math.round(height))
  const rx = Math.max(8, w / 2 - 5)
  const ry = Math.max(6, h / 2 - 5)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">` +
    `<ellipse cx="${(w / 2).toFixed(1)}" cy="${(h / 2).toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="none" stroke="${esc(color)}" stroke-width="3.2" opacity="0.92"/>` +
    `<ellipse cx="${(w / 2 + 2).toFixed(1)}" cy="${(h / 2 - 1).toFixed(1)}" rx="${Math.max(6, rx - 2).toFixed(1)}" ry="${Math.max(4, ry - 1).toFixed(1)}" fill="none" stroke="${esc(color)}" stroke-width="2" transform="rotate(-1.8 ${(w / 2).toFixed(1)} ${(h / 2).toFixed(1)})" opacity="0.68"/>` +
    `</svg>`
  return svgToDataUrlBrowser(svg)
}

export function parseSimpleCsvRows(csvText: string): Record<string, string>[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (lines.length < 2) return []
  const splitLine = (line: string): string[] => {
    const out: string[] = []
    let cur = ''
    let inQuotes = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === '"') {
        inQuotes = !inQuotes
      } else if ((ch === ',' || ch === ';') && !inQuotes) {
        out.push(cur.trim())
        cur = ''
      } else {
        cur += ch
      }
    }
    out.push(cur.trim())
    return out
  }
  const headers = splitLine(lines[0]).map((h) => h.replace(/^["']|["']$/g, '').trim())
  const rows: Record<string, string>[] = []
  for (let i = 1; i < lines.length; i++) {
    const vals = splitLine(lines[i])
    const row: Record<string, string> = {}
    headers.forEach((h, idx) => {
      if (h) row[h] = (vals[idx] ?? '').replace(/^["']|["']$/g, '').trim()
    })
    if (Object.values(row).some(Boolean)) rows.push(row)
  }
  return rows
}

export function buildChipPillsForCanvas(opts: {
  labels: string[]
  x: number
  y: number
  maxWidth: number
  fill: string
  stroke: string
  textColor: string
  accentFirst?: boolean
}): AnyElement[] {
  const out: AnyElement[] = []
  const fontSize = 20
  const pillH = 48
  const padX = 24
  const gap = 14
  const rowGap = 14
  let cx = opts.x
  let cy = opts.y

  opts.labels.forEach((raw, idx) => {
    const label = raw.trim()
    if (!label) return
    const chipW = Math.min(opts.maxWidth, Math.max(84, Math.ceil(label.length * fontSize * 0.6 + padX * 2)))
    if (cx > opts.x && cx + chipW > opts.x + opts.maxWidth) {
      cx = opts.x
      cy += pillH + rowGap
    }
    const isAccent = Boolean(opts.accentFirst && idx === 0)
    const bg = createShapeElement('rect', {
      name: `chip-${idx + 1}-bg`,
      x: cx,
      y: cy,
      width: chipW,
      height: pillH,
      cornerRadius: Math.round(pillH / 2),
      fill: isAccent ? '#00DBA2' : opts.fill,
      stroke: isAccent ? 'transparent' : opts.stroke,
      strokeWidth: isAccent ? 0 : 1.8,
      rotation: isAccent ? -3 : 0,
      shadow: { enabled: true, color: 'rgba(15,23,42,0.08)', blur: 10, offsetX: 0, offsetY: 4 },
    })
    const txt = createTextElement({
      name: `chip-${idx + 1}-txt`,
      x: cx,
      y: cy + Math.round((pillH - fontSize * 1.2) / 2),
      width: chipW,
      height: Math.round(fontSize * 1.35),
      text: label,
      fontFamily: 'Poppins',
      fontSize,
      bold: isAccent,
      fill: isAccent ? '#FFFFFF' : opts.textColor,
      align: 'center',
      rotation: isAccent ? -3 : 0,
      autoFit: false,
      shadow: NO_SHADOW,
    })
    const grp = createGroupElement([bg, txt])
    grp.name = `chip-${idx + 1}`
    out.push(grp)
    cx += chipW + gap
  })
  return out
}

export function wrapFrameWithRings(frame: FrameElement, ringColor: string, doubleRing: boolean): AnyElement {
  const rings: AnyElement[] = []
  const isRect = frame.frameShape === 'rect'
  const ringType = isRect ? 'rect' : 'ellipse'
  const offsets = doubleRing ? [24, 10] : [10]
  offsets.forEach((off, idx) => {
    rings.push(
      createShapeElement(ringType, {
        name: `${frame.name || 'frame'}-ring-${idx + 1}`,
        x: frame.x - off,
        y: frame.y - off,
        width: frame.width + off * 2,
        height: frame.height + off * 2,
        fill: 'transparent',
        stroke: ringColor,
        strokeWidth: idx === offsets.length - 1 ? 3.5 : 2,
        opacity: idx === offsets.length - 1 ? 0.95 : 0.78,
        cornerRadius: isRect ? (frame.radius || 0) + off : 0,
        shadow: NO_SHADOW,
      })
    )
  })
  const grp = createGroupElement([...rings, { ...frame }])
  grp.name = frame.name || 'framed-photo-rings'
  return grp
}
