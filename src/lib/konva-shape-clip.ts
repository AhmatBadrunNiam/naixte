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
      const maxR = Math.min(w / 2, h / 2)
      const [tl, tr, br, bl] = s.cornerRadii
        ? s.cornerRadii.map((v) => Math.min(Math.max(0, v), maxR))
        : (() => {
            const r = Math.min(Math.max(0, s.cornerRadius ?? 0), maxR)
            return [r, r, r, r]
          })()
      ctx.beginPath()
      if (tl <= 0 && tr <= 0 && br <= 0 && bl <= 0) {
        ctx.rect(0, 0, w, h)
      } else {
        ctx.moveTo(tl, 0)
        ctx.lineTo(w - tr, 0)
        if (tr > 0) ctx.quadraticCurveTo(w, 0, w, tr)
        ctx.lineTo(w, h - br)
        if (br > 0) ctx.quadraticCurveTo(w, h, w - br, h)
        ctx.lineTo(bl, h)
        if (bl > 0) ctx.quadraticCurveTo(0, h, 0, h - bl)
        ctx.lineTo(0, tl)
        if (tl > 0) ctx.quadraticCurveTo(0, 0, tl, 0)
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
