import Konva from 'konva'
import type { ShapeElement } from '@/lib/types'
import { polygonPoints, starPointsEx, stretchPts } from '@/lib/shapes'
import { transformPathDataToPixels } from '@/naixte/vector-utils'

/**
 * Shared Konva clip path tracer for CorelDRAW-style PowerClip inside any ShapeElement.
 * Used identically by both the interactive canvas (`element-node.tsx`) and offscreen
 * export renderer (`video-export.ts`, PDF/PPTX raster fallback).
 */
export function traceShapeClipPath(ctx: Konva.Context, s: ShapeElement): void {
  const w = Math.max(1, s.width)
  const h = Math.max(1, s.height)

  switch (s.type) {
    case 'rect': {
      const r = Math.min(Math.max(0, s.cornerRadius ?? 0), w / 2, h / 2)
      ctx.beginPath()
      if (r <= 0) {
        ctx.rect(0, 0, w, h)
      } else {
        ctx.moveTo(r, 0)
        ctx.lineTo(w - r, 0)
        ctx.quadraticCurveTo(w, 0, w, r)
        ctx.lineTo(w, h - r)
        ctx.quadraticCurveTo(w, h, w - r, h)
        ctx.lineTo(r, h)
        ctx.quadraticCurveTo(0, h, 0, h - r)
        ctx.lineTo(0, r)
        ctx.quadraticCurveTo(0, 0, r, 0)
      }
      ctx.closePath()
      return
    }
    case 'ellipse': {
      ctx.beginPath()
      ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2, false)
      ctx.closePath()
      return
    }
    case 'triangle': {
      ctx.beginPath()
      ctx.moveTo(0, h)
      ctx.lineTo(w / 2, 0)
      ctx.lineTo(w, h)
      ctx.closePath()
      return
    }
    case 'star': {
      const pts = stretchPts(starPointsEx(s.numPoints ?? 5, s.innerRatio), 0, 0, w, h)
      ctx.beginPath()
      for (let i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i][0], pts[i][1])
        else ctx.lineTo(pts[i][0], pts[i][1])
      }
      ctx.closePath()
      return
    }
    case 'polygon': {
      const pts = stretchPts(polygonPoints(s.sides ?? 6), 0, 0, w, h)
      ctx.beginPath()
      for (let i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i][0], pts[i][1])
        else ctx.lineTo(pts[i][0], pts[i][1])
      }
      ctx.closePath()
      return
    }
    case 'path': {
      const scaled = transformPathDataToPixels(s.pathData ?? '', 0, 0, w / 100, h / 100)
      const commands = Konva.Path.parsePathData(scaled)
      ctx.beginPath()
      for (const cmd of commands) {
        const p = cmd.points
        switch (cmd.command) {
          case 'M':
            ctx.moveTo(p[0], p[1])
            break
          case 'L':
            ctx.lineTo(p[0], p[1])
            break
          case 'C':
            ctx.bezierCurveTo(p[0], p[1], p[2], p[3], p[4], p[5])
            break
          case 'Q':
            ctx.quadraticCurveTo(p[0], p[1], p[2], p[3])
            break
          case 'A':
            ctx.ellipse(p[0], p[1], p[2], p[3], p[6], p[4], p[4] + p[5], !p[7])
            break
          case 'z':
            ctx.closePath()
            break
        }
      }
      return
    }
  }
}
