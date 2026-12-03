// Applies an AnimatedElementState to a Konva node. The target is a wrapper
// Group around the element, at identity when at rest, so the element's own
// attributes are never touched. Shared by the preview and the video export.

import type Konva from 'konva'
import type { AnimatedElementState } from '@/lib/animations'

export interface AnimationBox {
  x: number
  y: number
  width: number
  height: number
}

/** The content's resting box in page space (call while the wrapper is at rest or not, both work). */
export function animationBox(wrapper: Konva.Group): AnimationBox {
  return (wrapper.children[0] as Konva.Node | undefined)?.getClientRect({ relativeTo: wrapper, skipShadow: true }) ?? { x: 0, y: 0, width: 0, height: 0 }
}

export function applyAnimationState(wrapper: Konva.Group, s: AnimatedElementState, box: AnimationBox, extraScale = 1): void {
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const [top, right, bottom, left] = s.clip ?? [0, 0, 0, 0]
  wrapper.setAttrs({
    offsetX: cx,
    offsetY: cy,
    x: cx + s.dx,
    y: cy + s.dy,
    scaleX: s.scaleX * extraScale,
    scaleY: s.scaleY * extraScale,
    rotation: s.rotation,
    opacity: s.opacity,
    clipX: s.clip ? box.x + box.width * left : undefined,
    clipY: s.clip ? box.y + box.height * top : undefined,
    clipWidth: s.clip ? Math.max(0, box.width * (1 - left - right)) : undefined,
    clipHeight: s.clip ? Math.max(0, box.height * (1 - top - bottom)) : undefined,
  })
}
