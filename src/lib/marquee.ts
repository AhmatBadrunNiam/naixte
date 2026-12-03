// ─────────────────────────────────────────────────────────────
// Directional marquee selection geometry (AutoCAD / SketchUp style)
//
//   - Left → Right (x1 >= x0): Window / full-contain selection —
//     only elements completely inside the marquee box are selected.
//   - Right → Left (x1 < x0): Crossing / touch selection — any
//     element that intersects the marquee box (even partially)
//     is selected.
// ─────────────────────────────────────────────────────────────

import type { AnyElement } from '@/lib/types'
import { resolveConnectorGeometry } from '@/lib/connectors'

export interface MarqueeRect {
  x0: number
  y0: number
  x1: number
  y1: number
}

export interface ElementBox {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** True page-space bounding box of any element (including diagonal/curved smart connectors) */
export function elementBounds(el: AnyElement): ElementBox {
  if (el.type === 'line') {
    const g = resolveConnectorGeometry(el)
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    const rot = !g.isSmart && el.rotation ? (el.rotation * Math.PI) / 180 : 0
    const cos = Math.cos(rot)
    const sin = Math.sin(rot)
    for (let i = 0; i + 1 < g.points.length; i += 2) {
      const lx = g.points[i]
      const ly = g.points[i + 1]
      const px = el.x + (rot ? lx * cos - ly * sin : lx)
      const py = el.y + (rot ? lx * sin + ly * cos : ly)
      if (px < minX) minX = px
      if (py < minY) minY = py
      if (px > maxX) maxX = px
      if (py > maxY) maxY = py
    }
    return Number.isFinite(minX)
      ? { minX, minY, maxX, maxY }
      : { minX: el.x, minY: el.y, maxX: el.x + el.width, maxY: el.y + el.height }
  }
  return {
    minX: el.x,
    minY: el.y,
    maxX: el.x + el.width,
    maxY: el.y + el.height,
  }
}

/** Cohen-Sutherland-style segment vs axis-aligned box intersection (for accurate diagonal arrow touch) */
function segmentIntersectsBox(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): boolean {
  let t0 = 0
  let t1 = 1
  const dx = bx - ax
  const dy = by - ay
  const checks: [number, number][] = [
    [-dx, ax - minX],
    [dx, maxX - ax],
    [-dy, ay - minY],
    [dy, maxY - ay],
  ]
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false
    } else {
      const r = q / p
      if (p < 0) {
        if (r > t1) return false
        if (r > t0) t0 = r
      } else {
        if (r < t0) return false
        if (r < t1) t1 = r
      }
    }
  }
  return t0 <= t1
}

function lineIntersectsBox(el: AnyElement, minX: number, minY: number, maxX: number, maxY: number): boolean {
  if (el.type !== 'line') return false
  const g = resolveConnectorGeometry(el)
  const rot = !g.isSmart && el.rotation ? (el.rotation * Math.PI) / 180 : 0
  const cos = Math.cos(rot)
  const sin = Math.sin(rot)
  const pt = (idx: number) => {
    const lx = g.points[idx * 2]
    const ly = g.points[idx * 2 + 1]
    return {
      x: el.x + (rot ? lx * cos - ly * sin : lx),
      y: el.y + (rot ? lx * sin + ly * cos : ly),
    }
  }
  const n = g.points.length / 2
  for (let i = 0; i < n - 1; i++) {
    const a = pt(i)
    const b = pt(i + 1)
    if (segmentIntersectsBox(a.x, a.y, b.x, b.y, minX, minY, maxX, maxY)) return true
  }
  return false
}

/** Combined page-space bounding box of a set of elements */
export function combinedBounds(elements: AnyElement[]): ElementBox | null {
  if (!elements.length) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const el of elements) {
    const b = elementBounds(el)
    if (b.minX < minX) minX = b.minX
    if (b.minY < minY) minY = b.minY
    if (b.maxX > maxX) maxX = b.maxX
    if (b.maxY > maxY) maxY = b.maxY
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null
}

/** True when dragging left-to-right (AutoCAD Window = full-contain mode) */
export function isFullContainMarquee(m: MarqueeRect): boolean {
  return m.x1 >= m.x0
}

/** Return IDs of visible, unlocked elements matched by a directional marquee drag */
export function selectMarqueeIds(elements: AnyElement[], m: MarqueeRect): string[] {
  const minX = Math.min(m.x0, m.x1)
  const maxX = Math.max(m.x0, m.x1)
  const minY = Math.min(m.y0, m.y1)
  const maxY = Math.max(m.y0, m.y1)
  const fullContain = isFullContainMarquee(m)

  return elements
    .filter((el) => el.visible && !el.locked)
    .filter((el) => {
      const b = elementBounds(el)
      if (fullContain) {
        return b.minX >= minX && b.maxX <= maxX && b.minY >= minY && b.maxY <= maxY
      }
      if (el.type === 'line') {
        return lineIntersectsBox(el, minX, minY, maxX, maxY)
      }
      return b.minX < maxX && b.maxX > minX && b.minY < maxY && b.maxY > minY
    })
    .map((el) => el.id)
}
