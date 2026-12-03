import { describe, expect, it } from 'vitest'
import {
  anchorPointOf,
  capGeometry,
  connectorEndpoints,
  nearestAnchor,
  resolveConnectorGeometry,
  strokeDashArray,
  syncBoundConnectors,
} from './connectors'
import { createLineElement, createShapeElement } from './types'

describe('connectors geometry & bindings', () => {
  it('computes legacy rotated line endpoints and smart dx/dy endpoints identically', () => {
    const legacy = createLineElement({ x: 100, y: 200, width: 100, rotation: 90 })
    const eps = connectorEndpoints(legacy)
    expect(eps.x1).toBe(100)
    expect(eps.y1).toBe(200)
    expect(eps.x2).toBeCloseTo(100)
    expect(eps.y2).toBeCloseTo(300)

    const smart = createLineElement({ x: 100, y: 200, dx: 150, dy: -80, routing: 'straight' })
    expect(connectorEndpoints(smart)).toEqual({ x1: 100, y1: 200, x2: 250, y2: 120 })
  })

  it('builds elbow and curved connector geometries with valid tangents and caps', () => {
    const elbow = createLineElement({ x: 0, y: 0, dx: 200, dy: 100, routing: 'elbow', endCap: 'arrow' })
    const gElbow = resolveConnectorGeometry(elbow)
    expect(gElbow.points).toEqual([0, 0, 100, 0, 100, 100, 200, 100])
    expect(gElbow.endAngle).toBeCloseTo(0)

    const curved = createLineElement({ x: 0, y: 0, dx: 200, dy: 0, routing: 'curved', curveOffset: -60, endCap: 'openArrow' })
    const gCurved = resolveConnectorGeometry(curved)
    expect(gCurved.controlPoint).toEqual({ x: 100, y: -120 })
    expect(gCurved.mid).toEqual({ x: 100, y: -60 })
    expect(gCurved.points.length).toBe(50) // 25 sampled points

    expect(capGeometry(200, 0, 0, 4, 'arrow')?.kind).toBe('polygon')
    expect(capGeometry(200, 0, 0, 4, 'openArrow')?.kind).toBe('polyline')
    expect(capGeometry(200, 0, 0, 4, 'dot')?.kind).toBe('circle')
    expect(capGeometry(200, 0, 0, 4, 'diamond')?.kind).toBe('polygon')
    expect(capGeometry(200, 0, 0, 4, 'none')).toBeNull()
  })

  it('snaps to nearest connectable anchor and syncs bound connectors when shapes move', () => {
    const a = createShapeElement('rect', { x: 100, y: 100, width: 100, height: 60 })
    const b = createShapeElement('rect', { x: 400, y: 100, width: 100, height: 60 })
    expect(anchorPointOf(a, 'right')).toEqual({ x: 200, y: 130 })

    const hit = nearestAnchor({ x: 205, y: 128 }, [a, b], 'line-1', 20)
    expect(hit).toMatchObject({ elementId: a.id, anchor: 'right', x: 200, y: 130 })

    const conn = createLineElement({
      x: 200,
      y: 130,
      dx: 200,
      dy: 0,
      startBinding: { elementId: a.id, anchor: 'right' },
      endBinding: { elementId: b.id, anchor: 'left' },
    })

    // Move shape B down by 120px and right by 50px
    const movedB = { ...b, x: 450, y: 220 }
    const synced = syncBoundConnectors([a, movedB, conn], new Set([b.id]))
    const nextConn = synced[2]
    expect(nextConn.type).toBe('line')
    if (nextConn.type === 'line') {
      expect(nextConn.x).toBe(200)
      expect(nextConn.y).toBe(130)
      expect(nextConn.dx).toBe(250)
      expect(nextConn.dy).toBe(120)
    }
  })

  it('produces dash arrays for dashed and dotted styles', () => {
    expect(strokeDashArray('solid', 4)).toBeUndefined()
    expect(strokeDashArray('dashed', 4)).toEqual([10.4, 8])
    expect(strokeDashArray('dotted', 4)).toEqual([0.8, 8.8])
  })
})
