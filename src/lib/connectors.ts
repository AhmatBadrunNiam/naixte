// ─────────────────────────────────────────────────────────────
// Smart connector & line geometry engine
//
// Pure geometry shared across:
//   - Konva canvas & preview (element-node.tsx)
//   - Interactive endpoint / bend handles & snap anchors (CanvasStage.tsx)
//   - Store binding sync when connected shapes move (editor-store.ts)
//   - SVG / PDF / PPTX / Video exporters
// ─────────────────────────────────────────────────────────────

import type {
  AnyElement,
  ConnectorAnchorSide,
  ConnectorRouting,
  LineElement,
  LineEndCap,
  StrokeDashStyle,
} from '@/lib/types'

export interface Point {
  x: number
  y: number
}

export interface AnchorPoint extends Point {
  elementId: string
  anchor: ConnectorAnchorSide
}

export interface ConnectorGeometry {
  /** True when the line uses (dx, dy) endpoints instead of legacy width+rotation */
  isSmart: boolean
  routing: ConnectorRouting
  /** Page-space start and end points */
  x1: number
  y1: number
  x2: number
  y2: number
  /** Local polyline points [x0, y0, x1, y1, ...] relative to (line.x, line.y) */
  points: number[]
  /** Local quadratic Bezier control point (curved routing only) */
  controlPoint?: Point
  /** Tangent angle (radians) leaving start point */
  startAngle: number
  /** Tangent angle (radians) arriving at end point */
  endAngle: number
  /** Local visual midpoint along the path (used for bend handle & label) */
  mid: Point
  startCap: LineEndCap
  endCap: LineEndCap
  dashArray?: number[]
}

export type CapPrimitive =
  | { kind: 'polygon'; points: number[]; fill: boolean }
  | { kind: 'polyline'; points: number[] }
  | { kind: 'circle'; cx: number; cy: number; r: number }

const CURVE_SAMPLES = 24

/** Dash pattern for both shapes and connectors */
export function strokeDashArray(style: StrokeDashStyle | undefined, strokeWidth: number): number[] | undefined {
  const sw = Math.max(1, strokeWidth)
  if (style === 'dashed') return [sw * 2.6, sw * 2.0]
  if (style === 'dotted') return [sw * 0.2, sw * 2.2]
  return undefined
}

export function effectiveDashStyle(line: LineElement): StrokeDashStyle {
  if (line.dashStyle) return line.dashStyle
  return line.dashed ? 'dashed' : 'solid'
}

export function effectiveStartCap(line: LineElement): LineEndCap {
  if (line.startCap) return line.startCap
  return line.arrowStart ? 'arrow' : 'none'
}

export function effectiveEndCap(line: LineElement): LineEndCap {
  if (line.endCap) return line.endCap
  return line.arrowEnd ? 'arrow' : 'none'
}

export function isSmartConnector(line: LineElement): boolean {
  return typeof line.dx === 'number' && typeof line.dy === 'number'
}

/** True for element types that connectors can snap/bind to */
export function isConnectableElement(el: AnyElement): boolean {
  return (
    el.visible !== false &&
    (el.type === 'rect' ||
      el.type === 'ellipse' ||
      el.type === 'triangle' ||
      el.type === 'star' ||
      el.type === 'polygon' ||
      el.type === 'text' ||
      el.type === 'image' ||
      el.type === 'frame' ||
      el.type === 'table')
  )
}

/** Rotate a point around (ox, oy) by angleDeg degrees */
function rotateAround(x: number, y: number, ox: number, oy: number, angleDeg: number): Point {
  if (!angleDeg) return { x, y }
  const r = (angleDeg * Math.PI) / 180
  const cos = Math.cos(r)
  const sin = Math.sin(r)
  const dx = x - ox
  const dy = y - oy
  return { x: ox + dx * cos - dy * sin, y: oy + dx * sin + dy * cos }
}

/** Compute an element's anchor point in page space */
export function anchorPointOf(el: AnyElement, anchor: ConnectorAnchorSide): Point {
  const w = Math.max(0, el.width)
  const h = Math.max(0, el.height)
  const raw: Point =
    anchor === 'top'
      ? { x: el.x + w / 2, y: el.y }
      : anchor === 'right'
        ? { x: el.x + w, y: el.y + h / 2 }
        : anchor === 'bottom'
          ? { x: el.x + w / 2, y: el.y + h }
          : anchor === 'left'
            ? { x: el.x, y: el.y + h / 2 }
            : { x: el.x + w / 2, y: el.y + h / 2 }

  if (!el.rotation) return raw
  // Konva rotates ellipse/star/polygon around center, others around top-left
  const centered = el.type === 'ellipse' || el.type === 'star' || el.type === 'polygon'
  const ox = centered ? el.x + w / 2 : el.x
  const oy = centered ? el.y + h / 2 : el.y
  return rotateAround(raw.x, raw.y, ox, oy, el.rotation)
}

/** All 4 edge anchors for a connectable element */
export function getElementAnchors(el: AnyElement): AnchorPoint[] {
  const sides: ConnectorAnchorSide[] = ['top', 'right', 'bottom', 'left']
  return sides.map((anchor) => ({ elementId: el.id, anchor, ...anchorPointOf(el, anchor) }))
}

/** Find nearest snap anchor across page elements within `maxDist` (page px) */
export function nearestAnchor(
  pt: Point,
  elements: AnyElement[],
  excludeId: string,
  maxDist = 20,
): AnchorPoint | null {
  let best: AnchorPoint | null = null
  let bestD2 = maxDist * maxDist
  for (const el of elements) {
    if (el.id === excludeId || !isConnectableElement(el)) continue
    for (const a of getElementAnchors(el)) {
      const dx = a.x - pt.x
      const dy = a.y - pt.y
      const d2 = dx * dx + dy * dy
      if (d2 <= bestD2) {
        bestD2 = d2
        best = a
      }
    }
  }
  return best
}

/** Page-space endpoints for any line (legacy or smart) */
export function connectorEndpoints(line: LineElement): { x1: number; y1: number; x2: number; y2: number } {
  if (isSmartConnector(line)) {
    return {
      x1: line.x,
      y1: line.y,
      x2: line.x + (line.dx ?? 0),
      y2: line.y + (line.dy ?? 0),
    }
  }
  const len = Math.max(line.width, 12)
  const rad = ((line.rotation || 0) * Math.PI) / 180
  return {
    x1: line.x,
    y1: line.y,
    x2: line.x + Math.cos(rad) * len,
    y2: line.y + Math.sin(rad) * len,
  }
}

/** Convert any line (including legacy rotated horizontal line) into smart connector fields */
export function toSmartPatch(line: LineElement): Partial<LineElement> {
  const { x1, y1, x2, y2 } = connectorEndpoints(line)
  const dx = x2 - x1
  const dy = y2 - y1
  return {
    x: x1,
    y: y1,
    dx,
    dy,
    width: Math.max(12, Math.abs(dx)),
    height: Math.max(12, Math.abs(dy)),
    rotation: 0,
    routing: line.routing ?? 'straight',
  }
}

function defaultCurveOffset(dx: number, dy: number): number {
  const len = Math.hypot(dx, dy)
  return Math.round(Math.min(120, Math.max(36, len * 0.25)))
}

function buildElbowPoints(
  dx: number,
  dy: number,
  curveOffset: number | undefined,
  startAnchor?: ConnectorAnchorSide,
  endAnchor?: ConnectorAnchorSide,
): { points: number[]; mid: Point } {
  const off = curveOffset ?? 0
  const startHoriz = startAnchor === 'left' || startAnchor === 'right'
  const startVert = startAnchor === 'top' || startAnchor === 'bottom'
  const endHoriz = endAnchor === 'left' || endAnchor === 'right'
  const endVert = endAnchor === 'top' || endAnchor === 'bottom'

  // Clean 1-bend L-route when perpendicular anchors align naturally and no manual offset
  if (off === 0 && startVert && endHoriz) {
    return { points: [0, 0, 0, dy, dx, dy], mid: { x: 0, y: dy } }
  }
  if (off === 0 && startHoriz && endVert) {
    return { points: [0, 0, dx, 0, dx, dy], mid: { x: dx, y: 0 } }
  }

  // Decide horizontal-first vs vertical-first Z-route
  const horizontalFirst = startHoriz
    ? true
    : startVert
      ? false
      : Math.abs(dx) >= Math.abs(dy)

  if (horizontalFirst) {
    const midX = dx / 2 + off
    return {
      points: [0, 0, midX, 0, midX, dy, dx, dy],
      mid: { x: midX, y: dy / 2 },
    }
  }
  const midY = dy / 2 + off
  return {
    points: [0, 0, 0, midY, dx, midY, dx, dy],
    mid: { x: dx / 2, y: midY },
  }
}

function segmentAngle(points: number[], fromStart: boolean): number {
  const n = points.length / 2
  if (n < 2) return 0
  if (fromStart) {
    for (let i = 0; i < n - 1; i++) {
      const dx = points[(i + 1) * 2] - points[i * 2]
      const dy = points[(i + 1) * 2 + 1] - points[i * 2 + 1]
      if (Math.hypot(dx, dy) > 0.5) return Math.atan2(dy, dx)
    }
    return 0
  }
  for (let i = n - 1; i > 0; i--) {
    const dx = points[i * 2] - points[(i - 1) * 2]
    const dy = points[i * 2 + 1] - points[(i - 1) * 2 + 1]
    if (Math.hypot(dx, dy) > 0.5) return Math.atan2(dy, dx)
  }
  return 0
}

/** Resolve complete local geometry, tangents, caps, and dash pattern for any LineElement */
export function resolveConnectorGeometry(line: LineElement): ConnectorGeometry {
  const smart = isSmartConnector(line)
  const routing: ConnectorRouting = line.routing ?? 'straight'
  const startCap = effectiveStartCap(line)
  const endCap = effectiveEndCap(line)
  const dashArray = strokeDashArray(effectiveDashStyle(line), line.strokeWidth)

  if (!smart) {
    const len = Math.max(line.width, 12)
    const { x1, y1, x2, y2 } = connectorEndpoints(line)
    return {
      isSmart: false,
      routing: 'straight',
      x1,
      y1,
      x2,
      y2,
      points: [0, 0, len, 0],
      startAngle: 0,
      endAngle: 0,
      mid: { x: len / 2, y: 0 },
      startCap,
      endCap,
      dashArray,
    }
  }

  const dx = line.dx ?? 0
  const dy = line.dy ?? 0
  const x1 = line.x
  const y1 = line.y
  const x2 = x1 + dx
  const y2 = y1 + dy

  if (routing === 'curved') {
    const len = Math.max(1, Math.hypot(dx, dy))
    const bulge = line.curveOffset !== undefined ? line.curveOffset : defaultCurveOffset(dx, dy)
    // Perpendicular unit normal
    const nx = -dy / len
    const ny = dx / len
    // Quadratic Bezier control point chosen so midpoint at t=0.5 sits at offset `bulge`
    // Since B(0.5) = 0.25*P0 + 0.5*C + 0.25*P1 = M + 0.5*(C - M), C = M + 2 * bulge * N
    const cx = dx / 2 + nx * bulge * 2
    const cy = dy / 2 + ny * bulge * 2
    const points: number[] = []
    for (let i = 0; i <= CURVE_SAMPLES; i++) {
      const t = i / CURVE_SAMPLES
      const mt = 1 - t
      points.push(2 * mt * t * cx + t * t * dx, 2 * mt * t * cy + t * t * dy)
    }
    const startAngle = Math.hypot(cx, cy) > 0.5 ? Math.atan2(cy, cx) : Math.atan2(dy, dx)
    const endAngle = Math.hypot(dx - cx, dy - cy) > 0.5 ? Math.atan2(dy - cy, dx - cx) : Math.atan2(dy, dx)
    return {
      isSmart: true,
      routing,
      x1,
      y1,
      x2,
      y2,
      points,
      controlPoint: { x: cx, y: cy },
      startAngle,
      endAngle,
      mid: { x: dx / 2 + nx * bulge, y: dy / 2 + ny * bulge },
      startCap,
      endCap,
      dashArray,
    }
  }

  if (routing === 'elbow') {
    const { points, mid } = buildElbowPoints(
      dx,
      dy,
      line.curveOffset,
      line.startBinding?.anchor,
      line.endBinding?.anchor,
    )
    return {
      isSmart: true,
      routing,
      x1,
      y1,
      x2,
      y2,
      points,
      startAngle: segmentAngle(points, true),
      endAngle: segmentAngle(points, false),
      mid,
      startCap,
      endCap,
      dashArray,
    }
  }

  // straight smart connector
  const angle = Math.atan2(dy, dx)
  return {
    isSmart: true,
    routing: 'straight',
    x1,
    y1,
    x2,
    y2,
    points: [0, 0, dx, dy],
    startAngle: angle,
    endAngle: angle,
    mid: { x: dx / 2, y: dy / 2 },
    startCap,
    endCap,
    dashArray,
  }
}

/**
 * Compute geometric primitive for an end cap at (tipX, tipY) pointing along `angle` (radians).
 * For start caps, pass `startAngle + Math.PI` so the tip points outward from the start!
 */
export function capGeometry(
  tipX: number,
  tipY: number,
  angle: number,
  strokeWidth: number,
  cap: LineEndCap,
): CapPrimitive | null {
  if (cap === 'none') return null
  const pl = Math.max(11, strokeWidth * 2.8)
  const pw = Math.max(9, strokeWidth * 2.2)
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const lx = (x: number, y: number) => tipX + x * cos - y * sin
  const ly = (x: number, y: number) => tipY + x * sin + y * cos

  if (cap === 'arrow') {
    return {
      kind: 'polygon',
      fill: true,
      points: [tipX, tipY, lx(-pl, -pw / 2), ly(-pl, -pw / 2), lx(-pl * 0.82, 0), ly(-pl * 0.82, 0), lx(-pl, pw / 2), ly(-pl, pw / 2)],
    }
  }
  if (cap === 'openArrow') {
    return {
      kind: 'polyline',
      points: [lx(-pl, -pw * 0.55), ly(-pl, -pw * 0.55), tipX, tipY, lx(-pl, pw * 0.55), ly(-pl, pw * 0.55)],
    }
  }
  if (cap === 'dot') {
    const r = Math.max(4, strokeWidth * 1.15)
    return { kind: 'circle', cx: lx(-r * 0.3, 0), cy: ly(-r * 0.3, 0), r }
  }
  if (cap === 'diamond') {
    const hl = pl * 0.65
    const hw = pw * 0.5
    return {
      kind: 'polygon',
      fill: true,
      points: [tipX, tipY, lx(-hl, -hw), ly(-hl, -hw), lx(-hl * 2, 0), ly(-hl * 2, 0), lx(-hl, hw), ly(-hl, hw)],
    }
  }
  return null
}

/**
 * Recompute any connector whose startBinding or endBinding references an element in `movedIds`.
 * Returns the original array reference unchanged when nothing is bound (zero overhead on non-diagram pages).
 */
export function syncBoundConnectors(elements: AnyElement[], movedIds: ReadonlySet<string>): AnyElement[] {
  let changed = false
  const byId = new Map<string, AnyElement>()
  for (const el of elements) byId.set(el.id, el)

  const out = elements.map((el) => {
    if (el.type !== 'line') return el
    const sb = el.startBinding
    const eb = el.endBinding
    const hitStart = sb && movedIds.has(sb.elementId)
    const hitEnd = eb && movedIds.has(eb.elementId)
    if (!hitStart && !hitEnd) return el

    const cur = connectorEndpoints(el)
    const sEl = sb ? byId.get(sb.elementId) : undefined
    const eEl = eb ? byId.get(eb.elementId) : undefined
    const p1 = sEl && sb ? anchorPointOf(sEl, sb.anchor) : { x: cur.x1, y: cur.y1 }
    const p2 = eEl && eb ? anchorPointOf(eEl, eb.anchor) : { x: cur.x2, y: cur.y2 }
    const dx = p2.x - p1.x
    const dy = p2.y - p1.y
    if (
      Math.abs(p1.x - el.x) < 0.01 &&
      Math.abs(p1.y - el.y) < 0.01 &&
      el.dx !== undefined &&
      el.dy !== undefined &&
      Math.abs(dx - el.dx) < 0.01 &&
      Math.abs(dy - el.dy) < 0.01
    ) {
      return el
    }
    changed = true
    return {
      ...el,
      x: p1.x,
      y: p1.y,
      dx,
      dy,
      width: Math.max(12, Math.abs(dx)),
      height: Math.max(12, Math.abs(dy)),
      rotation: 0,
    }
  })

  return changed ? out : elements
}
