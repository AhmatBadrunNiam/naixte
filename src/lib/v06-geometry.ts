// ─────────────────────────────────────────────────────────────
// v0.6 shared geometry — pure functions used by BOTH the Konva
// renderers (client) and the SVG exporter (server-safe). No DOM,
// no Konva imports allowed in this file.
// ─────────────────────────────────────────────────────────────

import type { EmbedKind, FrameShape, TableElement } from '@/lib/types'

// ── curved text ──────────────────────────────────────────────

/** Arc geometry for a curved text element (local coords, origin = element x/y).
 *  curve: −180..180 (0 = straight). Positive = arch up, negative = valley.
 *  Returns the SVG path data + the arc's visual height. */
export function arcForCurve(curve: number, width: number): { data: string; height: number } | null {
  const deg = Math.max(-180, Math.min(180, Math.abs(curve)))
  if (deg < 2 || width < 12) return null
  const a = (deg * Math.PI) / 180 // total sweep (radians)
  const r = Math.max(10, width / 2 / Math.sin(a / 2))
  const sag = r - r * Math.cos(a / 2) // peak height of the arc
  if (!Number.isFinite(r) || !Number.isFinite(sag)) return null
  const largeArc = a > Math.PI ? 1 : 0
  if (curve > 0) {
    // arch up: baseline peaks at y=0, ends dip to y=sag
    return {
      data: `M 0 ${sag.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} 1 ${width.toFixed(2)} ${sag.toFixed(2)}`,
      height: sag,
    }
  }
  // valley: starts at y=0, dips to y=sag
  return {
    data: `M 0 0 A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArc} 0 ${width.toFixed(2)} 0`,
    height: sag,
  }
}

// ── tables ───────────────────────────────────────────────────

/** Effective column/row geometry (proportional when el.width ≠ ΣcolWidths). */
export function tableGeometry(el: TableElement): { colX: number[]; colW: number[]; rowH: number } {
  const sum = el.colWidths.reduce((a, b) => a + b, 0)
  const scale = sum > 0 ? el.width / sum : 1
  const colW = el.colWidths.map((w) => w * scale)
  const colX: number[] = []
  let acc = 0
  for (const w of colW) {
    colX.push(acc)
    acc += w
  }
  const rowH = el.rows > 0 ? el.height / el.rows : el.rowHeight
  return { colX, colW, rowH }
}

// ── frames ───────────────────────────────────────────────────

export function hexPoints(w: number, h: number): [number, number][] {
  return [
    [w, h / 2],
    [w * 0.75, h],
    [w * 0.25, h],
    [0, h / 2],
    [w * 0.25, 0],
    [w * 0.75, 0],
  ]
}

/** Inner photo aperture rect for bezel frames (polaroid, phone, laptop, browser). */
export function frameAperture(shape: FrameShape, w: number, h: number): { x: number; y: number; w: number; h: number; r: number } {
  if (shape === 'polaroid') {
    const pad = Math.max(8, Math.round(Math.min(w, h) * 0.065))
    const bottom = Math.max(28, Math.round(h * 0.2))
    return { x: pad, y: pad, w: Math.max(10, w - pad * 2), h: Math.max(10, h - pad - bottom), r: 4 }
  }
  if (shape === 'phone') {
    const pad = Math.max(6, Math.round(Math.min(w, h) * 0.055))
    const top = Math.max(14, Math.round(h * 0.065))
    const bot = Math.max(12, Math.round(h * 0.055))
    return { x: pad, y: top, w: Math.max(10, w - pad * 2), h: Math.max(10, h - top - bot), r: Math.max(8, Math.round(Math.min(w, h) * 0.07)) }
  }
  if (shape === 'laptop') {
    const screenW = w * 0.84
    const screenH = h * 0.82
    const pad = Math.max(6, Math.round(Math.min(screenW, screenH) * 0.05))
    const sx = (w - screenW) / 2
    return { x: sx + pad, y: pad, w: Math.max(10, screenW - pad * 2), h: Math.max(10, screenH - pad * 2), r: 4 }
  }
  if (shape === 'browser') {
    const barH = Math.max(20, Math.round(h * 0.11))
    return { x: 0, y: barH, w, h: Math.max(10, h - barH), r: 0 }
  }
  return { x: 0, y: 0, w, h, r: 0 }
}

/** Polygon points in element-local px for polygon-based frames. */
export function framePolygonPoints(shape: FrameShape, w: number, h: number): [number, number][] | null {
  switch (shape) {
    case 'triangle':
      return [[0, h], [w / 2, 0], [w, h]]
    case 'hexagon':
      return hexPoints(w, h)
    case 'diamond':
      return [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]
    case 'star': {
      const pts: [number, number][] = []
      const cx = w / 2
      const cy = h / 2
      const rx = w / 2
      const ry = h / 2
      for (let i = 0; i < 10; i += 1) {
        const a = (i * Math.PI) / 5 - Math.PI / 2
        const f = i % 2 === 0 ? 1 : 0.44
        pts.push([cx + Math.cos(a) * rx * f, cy + Math.sin(a) * ry * f])
      }
      return pts
    }
    case 'heart': {
      const pts: [number, number][] = []
      const steps = 36
      for (let i = 0; i < steps; i += 1) {
        const t = (i / steps) * Math.PI * 2
        const hx = 16 * Math.sin(t) ** 3
        const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))
        pts.push([((hx + 16.5) / 33) * w, ((hy + 14.5) / 32) * h])
      }
      return pts
    }
    case 'blob': {
      const pts: [number, number][] = []
      const steps = 36
      for (let i = 0; i < steps; i += 1) {
        const t = (i / steps) * Math.PI * 2
        const mod = 0.84 + 0.12 * Math.sin(3 * t + 0.6) + 0.06 * Math.cos(5 * t - 0.3)
        pts.push([w / 2 + Math.cos(t) * (w / 2) * mod, h / 2 + Math.sin(t) * (h / 2) * mod])
      }
      return pts
    }
    case 'arch': {
      const pts: [number, number][] = []
      const rx = w / 2
      const ry = Math.min(h * 0.48, w / 2)
      const steps = 24
      for (let i = 0; i <= steps; i += 1) {
        const a = Math.PI + (i / steps) * Math.PI
        pts.push([rx + Math.cos(a) * rx, ry + Math.sin(a) * ry])
      }
      pts.push([w, h], [0, h])
      return pts
    }
    default:
      return null
  }
}

function roundedRectPathD(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2))
  if (rr <= 0) return `M ${x} ${y} H ${x + w} V ${y + h} H ${x} Z`
  return `M ${x + rr} ${y} H ${x + w - rr} Q ${x + w} ${y} ${x + w} ${y + rr} V ${y + h - rr} Q ${x + w} ${y + h} ${x + w - rr} ${y + h} H ${x + rr} Q ${x} ${y + h} ${x} ${y + h - rr} V ${y + rr} Q ${x} ${y} ${x + rr} ${y} Z`
}

/** SVG path data for a frame clip shape (local coords, origin = element x/y). */
export function frameClipPathD(shape: FrameShape, w: number, h: number, r: number): string {
  if (shape === 'polaroid' || shape === 'phone' || shape === 'laptop' || shape === 'browser') {
    const ap = frameAperture(shape, w, h)
    return roundedRectPathD(ap.x, ap.y, ap.w, ap.h, ap.r)
  }
  if (shape === 'squircle') {
    return roundedRectPathD(0, 0, w, h, Math.min(w, h) * 0.28)
  }
  const poly = framePolygonPoints(shape, w, h)
  if (poly) {
    return poly.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ') + ' Z'
  }
  if (shape === 'ellipse' || shape === 'circle') {
    const rx = shape === 'circle' ? Math.min(w, h) / 2 : w / 2
    const ry = shape === 'circle' ? Math.min(w, h) / 2 : h / 2
    const cx = w / 2
    const cy = h / 2
    return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx + rx} ${cy} A ${rx} ${ry} 0 0 1 ${cx - rx} ${cy} Z`
  }
  return roundedRectPathD(0, 0, w, h, r)
}

// ── embeds ───────────────────────────────────────────────────

export function youtubeThumbUrl(url: string): string | null {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, '')
    if (host !== 'youtube.com' && host !== 'm.youtube.com' && host !== 'youtu.be') return null
    const v = u.searchParams.get('v') || (host === 'youtu.be' ? u.pathname.split('/').pop() : '') || ''
    return v ? `https://i.ytimg.com/vi/${v}/hqdefault.jpg` : null
  } catch {
    return null
  }
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return 'link'
  }
}

export function embedTintFor(kind: EmbedKind): string {
  if (kind === 'youtube') return '#FF0033'
  if (kind === 'map') return '#34A853'
  return '#7630D7'
}

/** embed card layout metrics */
export function embedLayout(w: number, h: number): { bandH: number; iconR: number } {
  const bandH = Math.round(h * 0.62)
  const iconR = Math.max(18, Math.min(34, Math.round(Math.min(w, bandH) * 0.18)))
  return { bandH, iconR }
}
