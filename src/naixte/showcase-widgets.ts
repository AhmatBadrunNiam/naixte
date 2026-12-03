/**
 * Paket J — Showcase & Product Poster Widgets:
 * - `buildCircularStampSvgDataUrl`: Exact 360° polar-positioned circular ring text stamp (zero seam clip!)
 * - `buildChipGroupElements`: Auto-width flex-wrapping pill/badge chips (native editable rect + text)
 * - `buildCurveLineSvgDataUrl`: Smooth Catmull-Rom or Bezier open curve ribbon
 * - `buildWatermarkPatternSvgDataUrl`: Diagonal repeating background text watermark
 */

import {
  createShapeElement,
  createTextElement,
  type AnyElement,
  type ShadowConfig,
} from '@/lib/types'

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

const NO_SHADOW: ShadowConfig = { enabled: false, color: 'rgba(0,0,0,0.2)', blur: 0, offsetX: 0, offsetY: 0 }

export interface CircularStampOptions {
  ringText: string
  centerText?: string
  centerSubtext?: string
  centerMarkSvg?: string
  size?: number
  bg?: string
  bgOpacity?: number
  borderColor?: string
  borderWidth?: number
  ringTextColor?: string
  centerTextColor?: string
  fontFamily?: string
  ringFontSize?: number
  centerFontSize?: number
  repeat?: number
}

/**
 * Generates an exact 360° circular stamp SVG data URL using per-character polar trigonometry
 * (`cx + r*cos(θ), cy + r*sin(θ), rotate(deg)`), eliminating `<textPath>` seam clipping across
 * Konva, browsers, and Resvg.
 */
export function buildCircularStampSvgDataUrl(opts: CircularStampOptions): string {
  const size = Math.max(80, Math.round(opts.size || 280))
  const cx = size / 2
  const cy = size / 2
  const outerR = size * 0.48
  const innerLineR = size * 0.445
  const textR = size * 0.378

  const bg = opts.bg || '#26282D'
  const bgOpacity = opts.bgOpacity !== undefined ? Math.min(1, Math.max(0.05, opts.bgOpacity)) : 0.9
  const borderColor = opts.borderColor || '#15161A'
  const borderWidth = opts.borderWidth ?? 4
  const ringTextColor = opts.ringTextColor || '#FFFFFF'
  const centerTextColor = opts.centerTextColor || '#FFFFFF'
  const fontFamily = opts.fontFamily || 'Poppins'

  // Build full 360° string with guaranteed trailing separator so last char never touches first char
  const baseUnit = (opts.ringText || '• PREMIUM QUALITY ').trim()
  const repeat = opts.repeat && opts.repeat > 0 ? opts.repeat : Math.max(1, Math.round(48 / Math.max(6, baseUnit.length)))
  const rawJoined = Array.from({ length: repeat }, () => baseUnit).join(' ') + ' '
  const chars = [...rawJoined]
  const n = Math.max(1, chars.length)

  // Auto-fit font size to circumference so characters never collide
  const circum = 2 * Math.PI * textR
  const maxCharSlot = circum / n
  const autoFontSize = Math.min(size * 0.072, Math.max(8, maxCharSlot * 1.18))
  const ringFontSize = opts.ringFontSize ? Math.min(opts.ringFontSize, maxCharSlot * 1.35) : autoFontSize

  const charNodes = chars
    .map((ch, idx) => {
      if (ch === ' ') return ''
      const angleDeg = (idx / n) * 360 - 90
      const angleRad = (angleDeg * Math.PI) / 180
      const x = cx + textR * Math.cos(angleRad)
      const y = cy + textR * Math.sin(angleRad)
      const rot = angleDeg + 90
      return `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" transform="rotate(${rot.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)})" text-anchor="middle" dominant-baseline="central" font-family="${esc(fontFamily)}" font-weight="600" font-size="${ringFontSize.toFixed(1)}" fill="${esc(ringTextColor)}">${esc(ch)}</text>`
    })
    .filter(Boolean)
    .join('')

  const centerFontSize = opts.centerFontSize || Math.round(size * 0.135)
  const hasMark = Boolean(opts.centerMarkSvg && opts.centerMarkSvg.trim())
  const centerY = hasMark ? cy + size * 0.105 : cy + (opts.centerSubtext ? -size * 0.03 : 0)

  const markBlock = hasMark
    ? `<g transform="translate(${(cx - size * 0.1).toFixed(1)} ${(cy - size * 0.21).toFixed(1)}) scale(${((size * 0.2) / 56).toFixed(3)})">${opts.centerMarkSvg}</g>`
    : ''
  const centerTextNode = opts.centerText
    ? `<text x="${cx}" y="${centerY.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="${esc(fontFamily)}" font-weight="700" font-size="${centerFontSize}" fill="${esc(centerTextColor)}">${esc(opts.centerText)}</text>`
    : ''
  const subTextNode = opts.centerSubtext
    ? `<text x="${cx}" y="${(centerY + centerFontSize * 0.85).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-family="${esc(fontFamily)}" font-weight="500" font-size="${Math.round(centerFontSize * 0.42)}" fill="${esc(ringTextColor)}" opacity="0.82">${esc(opts.centerSubtext)}</text>`
    : ''

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">` +
    `<circle cx="${cx}" cy="${cy}" r="${outerR.toFixed(1)}" fill="${esc(bg)}" fill-opacity="${bgOpacity.toFixed(2)}" stroke="${esc(borderColor)}" stroke-width="${borderWidth}"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${innerLineR.toFixed(1)}" fill="none" stroke="${esc(ringTextColor)}" stroke-opacity="0.18" stroke-width="1.2"/>` +
    charNodes +
    markBlock +
    centerTextNode +
    subTextNode +
    `</svg>`

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
}

export interface ChipSpecInput {
  text: string
  fill?: string
  stroke?: string
  strokeWidth?: number
  textColor?: string
  opacity?: number
  rotation?: number
  bold?: boolean
  width?: number
  height?: number
}

export interface ChipGroupOptions {
  name?: string
  x: number
  y: number
  width: number
  chips: ChipSpecInput[]
  fontFamily?: string
  fontSize?: number
  pillHeight?: number
  padX?: number
  gap?: number
  rowGap?: number
  defaultFill?: string
  defaultStroke?: string
  defaultTextColor?: string
  defaultOpacity?: number
  shadow?: ShadowConfig
}

/**
 * Expands a `type: "chip_group"` spec into auto-width, flex-wrapping native NAIXTE
 * rounded pills (`rect` + centered `text`), editable individually by humans in the browser.
 */
export function buildChipGroupElements(opts: ChipGroupOptions): AnyElement[] {
  const out: AnyElement[] = []
  const prefix = opts.name || 'chip'
  const fontFamily = opts.fontFamily || 'Poppins'
  const fontSize = Math.min(64, Math.max(10, Number(opts.fontSize) || 21))
  const defaultH = Math.max(28, Number(opts.pillHeight) || Math.round(fontSize * 2.35))
  const padX = Math.max(12, Number(opts.padX) || 24)
  const gap = Math.max(6, Number(opts.gap) || 16)
  const rowGap = Math.max(6, Number(opts.rowGap) || 18)
  const maxRight = opts.x + Math.max(120, opts.width)

  let cursorX = opts.x
  let cursorY = opts.y
  let rowMaxH = 0

  for (let i = 0; i < opts.chips.length; i++) {
    const ch = opts.chips[i]
    const label = String(ch.text ?? '').trim()
    if (!label) continue

    const isBold = Boolean(ch.bold)
    const charW = fontSize * (isBold ? 0.62 : 0.57)
    const autoW = Math.ceil(label.length * charW + padX * 2)
    const chipW = Math.min(opts.width, Math.max(64, ch.width ? Number(ch.width) : autoW))
    const chipH = Math.max(26, ch.height ? Number(ch.height) : defaultH)

    if (cursorX > opts.x && cursorX + chipW > maxRight) {
      cursorX = opts.x
      cursorY += rowMaxH + rowGap
      rowMaxH = 0
    }

    const fill = ch.fill ?? opts.defaultFill ?? '#FFFFFF'
    const stroke = ch.stroke ?? opts.defaultStroke ?? 'transparent'
    const strokeWidth = ch.strokeWidth !== undefined ? ch.strokeWidth : stroke !== 'transparent' ? 1.8 : 0
    const textColor = ch.textColor ?? opts.defaultTextColor ?? '#111827'
    const opacity = ch.opacity !== undefined ? ch.opacity : (opts.defaultOpacity ?? 0.9)
    const rotation = Number(ch.rotation) || 0

    // Rotate pill around its center so tilted chips align naturally with horizontal neighbors
    const rad = (rotation * Math.PI) / 180
    const halfH = chipH / 2
    const txtYOffset = Math.round((chipH - fontSize * 1.2) / 2)
    // Offset text origin relative to rect top-left when rotated so text stays perfectly centered
    const dx = -Math.sin(rad) * txtYOffset
    const dy = Math.cos(rad) * txtYOffset

    out.push(
      createShapeElement('rect', {
        name: `${prefix}-${i + 1}-bg`,
        x: Math.round(cursorX),
        y: Math.round(cursorY),
        width: chipW,
        height: chipH,
        cornerRadius: Math.round(halfH),
        fill,
        stroke,
        strokeWidth,
        opacity,
        rotation,
        shadow: opts.shadow ?? { enabled: true, color: 'rgba(15,23,42,0.08)', blur: 10, offsetX: 0, offsetY: 4 },
      })
    )

    out.push(
      createTextElement({
        name: `${prefix}-${i + 1}-txt`,
        x: Math.round(cursorX + dx),
        y: Math.round(cursorY + dy),
        width: chipW,
        height: Math.round(fontSize * 1.35),
        text: label,
        fontFamily,
        fontSize,
        bold: isBold,
        fill: textColor,
        align: 'center',
        rotation,
        autoFit: false,
        shadow: NO_SHADOW,
      })
    )

    cursorX += chipW + gap
    rowMaxH = Math.max(rowMaxH, chipH)
  }

  return out
}

/**
 * Generates an open smooth Bezier ribbon (`type: "curve_line"`) from either raw SVG `pathData`
 * or an array of control waypoints `points: [[x,y], ...]` interpolated via Catmull-Rom splines.
 */
export function buildCurveLineSvgDataUrl(opts: {
  width: number
  height: number
  pathData?: string
  points?: [number, number][]
  stroke?: string
  strokeWidth?: number
  dashed?: boolean
  opacity?: number
}): string | null {
  const w = Math.max(16, Math.round(opts.width))
  const h = Math.max(16, Math.round(opts.height))
  const sw = Math.max(1, Number(opts.strokeWidth) || 5)
  const stroke = opts.stroke || '#FFFFFF'
  const opacity = opts.opacity !== undefined ? Math.min(1, Math.max(0.05, opts.opacity)) : 1

  let d = opts.pathData?.trim() || ''
  if (!d && Array.isArray(opts.points) && opts.points.length >= 2) {
    const isNorm = opts.points.every(([px, py]) => px >= -5 && px <= 105 && py >= -5 && py <= 105)
    const pts = opts.points.map(([px, py]) => [isNorm ? (px / 100) * w : px, isNorm ? (py / 100) * h : py])
    d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`
    if (pts.length === 2) {
      d += ` L ${pts[1][0].toFixed(1)} ${pts[1][1].toFixed(1)}`
    } else {
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)]
        const p1 = pts[i]
        const p2 = pts[i + 1]
        const p3 = pts[Math.min(pts.length - 1, i + 2)]
        const cp1x = p1[0] + (p2[0] - p0[0]) / 6
        const cp1y = p1[1] + (p2[1] - p0[1]) / 6
        const cp2x = p2[0] - (p3[0] - p1[0]) / 6
        const cp2y = p2[1] - (p3[1] - p1[1]) / 6
        d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`
      }
    }
  }
  if (!d) return null

  const dashAttr = opts.dashed ? ` stroke-dasharray="${(sw * 2.2).toFixed(1)} ${(sw * 1.6).toFixed(1)}"` : ''
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">` +
    `<path d="${esc(d)}" fill="none" stroke="${esc(stroke)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="${opacity.toFixed(2)}"${dashAttr}/>` +
    `</svg>`

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
}

/**
 * Generates a subtle diagonal repeating background watermark SVG (`pattern: { kind: "watermark" }`).
 */
export function buildWatermarkPatternSvgDataUrl(opts: {
  width: number
  height: number
  text: string
  color?: string
  opacity?: number
  fontSize?: number
  fontFamily?: string
  angle?: number
  spacingX?: number
  spacingY?: number
}): string {
  const w = Math.max(200, Math.round(opts.width))
  const h = Math.max(200, Math.round(opts.height))
  const text = (opts.text || 'NAIXTE').trim()
  const color = opts.color || '#94A3B8'
  const opacity = opts.opacity !== undefined ? Math.min(0.45, Math.max(0.02, opts.opacity)) : 0.1
  const fontSize = Math.min(140, Math.max(18, Number(opts.fontSize) || 56))
  const fontFamily = opts.fontFamily || 'Poppins'
  const angle = Number.isFinite(Number(opts.angle)) ? Number(opts.angle) : -16
  const stepX = Math.max(fontSize * 3.5, Number(opts.spacingX) || 360)
  const stepY = Math.max(fontSize * 2.6, Number(opts.spacingY) || 260)

  const items: string[] = []
  let row = 0
  for (let y = -stepY; y < h + stepY; y += stepY) {
    const offsetX = (row % 2) * (stepX * 0.45)
    for (let x = -stepX; x < w + stepX; x += stepX) {
      const px = Math.round(x + offsetX)
      const py = Math.round(y)
      items.push(
        `<text x="${px}" y="${py}" transform="rotate(${angle} ${px} ${py})" font-family="${esc(fontFamily)}" font-weight="700" font-size="${fontSize}" fill="${esc(color)}" fill-opacity="${opacity.toFixed(3)}">${esc(text)}</text>`
      )
    }
    row++
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${items.join('')}</svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
}
