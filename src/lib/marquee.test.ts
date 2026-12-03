import { describe, expect, it } from 'vitest'
import { createLineElement, createShapeElement } from './types'
import { isFullContainMarquee, selectMarqueeIds } from './marquee'

describe('directional marquee selection (AutoCAD style)', () => {
  const inside = createShapeElement('rect', { id: 'inside', x: 100, y: 100, width: 80, height: 60 })
  const partial = createShapeElement('rect', { id: 'partial', x: 250, y: 100, width: 120, height: 60 })
  const outside = createShapeElement('rect', { id: 'outside', x: 500, y: 500, width: 80, height: 60 })
  const diagArrow = createLineElement({ id: 'diag', x: 120, y: 260, dx: 120, dy: -120, routing: 'straight' })

  it('left-to-right (Window) selects ONLY objects completely inside the box', () => {
    const rect = { x0: 80, y0: 80, x1: 280, y1: 200 }
    expect(isFullContainMarquee(rect)).toBe(true)
    const ids = selectMarqueeIds([inside, partial, outside, diagArrow], rect)
    expect(ids).toEqual(['inside'])
  })

  it('right-to-left (Crossing) selects any object touched even partially', () => {
    const rect = { x0: 280, y0: 80, x1: 80, y1: 200 }
    expect(isFullContainMarquee(rect)).toBe(false)
    const ids = selectMarqueeIds([inside, partial, outside, diagArrow], rect)
    expect(ids).toEqual(['inside', 'partial', 'diag'])
  })

  it('left-to-right includes diagonal upward smart connector when fully enclosed', () => {
    const rect = { x0: 100, y0: 120, x1: 260, y1: 280 }
    const ids = selectMarqueeIds([diagArrow], rect)
    expect(ids).toEqual(['diag'])
  })

  it('right-to-left ignores diagonal line when marquee only hits empty corner of its AABB', () => {
    // diag runs from (120, 260) to (240, 140); top-left corner (120..145, 140..165) does not touch the segment
    const rect = { x0: 145, y0: 140, x1: 120, y1: 165 }
    expect(selectMarqueeIds([diagArrow], rect)).toEqual([])
  })
})
