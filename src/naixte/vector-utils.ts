/**
 * Paket I — Vector, Custom Polygon, Inline SVG Sanitizer, & Non-Square Path Stroke Helpers.
 * Ensures uniform stroke width on skewed trapezoids/waves in both Konva & Resvg,
 * and allows safe inline SVG logos/emblems via `type: "svg"` in `naixte_compose_freeform`.
 */

import type { GradientFill } from '@/lib/types'

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Transforms an SVG path `d` string authored in a 0..100 box into exact pixel-space
 * coordinates `translate(tx, ty) scale(sx, sy)` so renderers that ignore
 * `vector-effect="non-scaling-stroke"` (such as `@resvg/resvg-js`) draw uniform strokes.
 */
export function transformPathDataToPixels(
  d: string,
  tx: number,
  ty: number,
  sx: number,
  sy: number
): string {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g)
  if (!tokens) return d

  const out: string[] = []
  let i = 0
  let cmd = ''

  const fmt = (n: number) => Number(n.toFixed(2)).toString()
  const nextNum = () => {
    const v = Number(tokens[i++])
    return Number.isFinite(v) ? v : 0
  }

  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) {
      cmd = tokens[i++]
      out.push(cmd)
      if (cmd === 'Z' || cmd === 'z') continue
    } else if (!cmd) {
      i++
      continue
    }

    const isRel = cmd === cmd.toLowerCase()
    const upper = cmd.toUpperCase()
    const ox = isRel ? 0 : tx
    const oy = isRel ? 0 : ty

    if (upper === 'M' || upper === 'L' || upper === 'T') {
      const x = nextNum()
      const y = nextNum()
      out.push(fmt(ox + x * sx), fmt(oy + y * sy))
      // Implicit subsequent pairs after M/m are L/l
      if (cmd === 'M') cmd = 'L'
      else if (cmd === 'm') cmd = 'l'
    } else if (upper === 'H') {
      const x = nextNum()
      out.push(fmt(ox + x * sx))
    } else if (upper === 'V') {
      const y = nextNum()
      out.push(fmt(oy + y * sy))
    } else if (upper === 'C') {
      for (let k = 0; k < 3; k++) {
        const x = nextNum()
        const y = nextNum()
        out.push(fmt(ox + x * sx), fmt(oy + y * sy))
      }
    } else if (upper === 'S' || upper === 'Q') {
      for (let k = 0; k < 2; k++) {
        const x = nextNum()
        const y = nextNum()
        out.push(fmt(ox + x * sx), fmt(oy + y * sy))
      }
    } else if (upper === 'A') {
      const rx = nextNum()
      const ry = nextNum()
      const rot = nextNum()
      const largeArc = nextNum()
      const sweep = nextNum()
      const x = nextNum()
      const y = nextNum()
      out.push(
        fmt(rx * Math.abs(sx)),
        fmt(ry * Math.abs(sy)),
        fmt(rot),
        String(largeArc ? 1 : 0),
        String(sweep ? 1 : 0),
        fmt(ox + x * sx),
        fmt(oy + y * sy)
      )
    } else {
      i++
    }
  }

  return out.join(' ')
}

/**
 * Rewrites NAIXTE exported `<path d="..." transform="translate(x y) scale(sx sy)..." ... vector-effect="non-scaling-stroke">`
 * elements into baked pixel-space coordinates so `@resvg/resvg-js` renders uniform strokes on non-square paths.
 */
export function fixNonSquareSvgPathsForResvg(svg: string): string {
  return svg.replace(
    /<path\s+d="([^"]+)"\s+transform="translate\(([-0-9.]+)\s+([-0-9.]+)\)\s+scale\(([-0-9.]+)\s+([-0-9.]+)\)(?:\s+rotate\(([-0-9.]+)\s+0\s+0\))?"([^>]*?)vector-effect="non-scaling-stroke"([^>]*?)\/>/g,
    (_match, d: string, txStr: string, tyStr: string, sxStr: string, syStr: string, rotStr: string | undefined, beforeVe: string, afterVe: string) => {
      const tx = Number(txStr)
      const ty = Number(tyStr)
      const sx = Number(sxStr)
      const sy = Number(syStr)
      if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Number.isFinite(sx) || !Number.isFinite(sy)) {
        return _match
      }
      const bakedD = transformPathDataToPixels(d, tx, ty, sx, sy)
      // Restore true pixel strokeWidth (svg-export divided strokeWidth by sx)
      const fixedBefore = beforeVe.replace(/stroke-width="([-0-9.]+)"/, (_m, swStr: string) => {
        const trueSw = Math.max(0.5, Number(swStr) * Math.max(0.01, Math.abs(sx)))
        return `stroke-width="${Number(trueSw.toFixed(2))}"`
      })
      const rotAttr = rotStr ? ` transform="rotate(${rotStr} ${tx} ${ty})"` : ''
      return `<path d="${bakedD}"${rotAttr}${fixedBefore}${afterVe}/>`
    }
  )
}

/**
 * Builds a clean pixel-space SVG data URL for a custom polygon (trapezoid, skewed banner,
 * ribbon, offset wireframe border) from normalized 0..100 or pixel points `[x, y][]`.
 */
export function buildCustomPolygonSvgDataUrl(opts: {
  points: [number, number][]
  width: number
  height: number
  normalized?: boolean
  fill?: string
  fillGradient?: GradientFill | null
  stroke?: string
  strokeWidth?: number
  strokeLinejoin?: 'miter' | 'round' | 'bevel'
}): string | null {
  if (!Array.isArray(opts.points) || opts.points.length < 3) return null
  const w = Math.max(4, Math.round(opts.width))
  const h = Math.max(4, Math.round(opts.height))
  const sw = Math.max(0, Number(opts.strokeWidth) || 0)
  const pad = Math.ceil(sw * 1.2)
  const vbW = w + pad * 2
  const vbH = h + pad * 2

  const isNorm =
    opts.normalized !== undefined
      ? opts.normalized
      : opts.points.every(([px, py]) => px >= -5 && px <= 105 && py >= -5 && py <= 105)

  const ptsStr = opts.points
    .map(([px, py]) => {
      const x = pad + (isNorm ? (px / 100) * w : px)
      const y = pad + (isNorm ? (py / 100) * h : py)
      return `${Number(x.toFixed(2))},${Number(y.toFixed(2))}`
    })
    .join(' ')

  let defs = ''
  let fillAttr = opts.fill && opts.fill !== 'transparent' ? esc(opts.fill) : 'none'
  if (opts.fillGradient) {
    const g = opts.fillGradient
    if (g.type === 'radial') {
      defs = `<defs><radialGradient id="pg" cx="50%" cy="50%" r="75%"><stop offset="0%" stop-color="${esc(g.from)}"/><stop offset="100%" stop-color="${esc(g.to)}"/></radialGradient></defs>`
    } else {
      const rad = ((g.angle ?? 90) * Math.PI) / 180
      const x1 = (0.5 - Math.cos(rad) * 0.5).toFixed(4)
      const y1 = (0.5 - Math.sin(rad) * 0.5).toFixed(4)
      const x2 = (0.5 + Math.cos(rad) * 0.5).toFixed(4)
      const y2 = (0.5 + Math.sin(rad) * 0.5).toFixed(4)
      defs = `<defs><linearGradient id="pg" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0%" stop-color="${esc(g.from)}"/><stop offset="100%" stop-color="${esc(g.to)}"/></linearGradient></defs>`
    }
    fillAttr = 'url(#pg)'
  }

  const strokeAttrs =
    opts.stroke && opts.stroke !== 'transparent' && sw > 0
      ? ` stroke="${esc(opts.stroke)}" stroke-width="${sw}" stroke-linejoin="${opts.strokeLinejoin || 'miter'}"`
      : ''

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW} ${vbH}" width="${vbW}" height="${vbH}">${defs}<polygon points="${ptsStr}" fill="${fillAttr}"${strokeAttrs}/></svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
}

/**
 * Sanitizes inline SVG markup (stripping scripts, event handlers, foreignObject, and
 * remote external references) and wraps it into a data URL for safe `type: "svg"` rendering.
 */
import { sanitizePluginSvg } from '@/lib/plugins/sanitize-svg'

export function sanitizeInlineSvgToDataUrl(rawSvg: string, width: number, height: number): string | null {
  const trimmed = rawSvg.trim()
  if (!trimmed || !/<svg[\s>]/i.test(trimmed)) return null

  let clean = trimmed
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*script\b[\s\S]*?<\s*\/\s*script\s*>/gi, '')
    .replace(/<\s*foreignObject\b[\s\S]*?<\s*\/\s*foreignObject\s*>/gi, '')
    .replace(/<\s*iframe\b[\s\S]*?<\s*\/\s*iframe\s*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|https?:|\/\/)[^"]*"|'\s*(?:javascript:|https?:|\/\/)[^']*')/gi, '')
    .trim()

  if (!/<svg[\s>]/i.test(clean) || !/<\/svg>\s*$/i.test(clean)) return null

  // Ensure xmlns is present for standalone data-URL rendering
  if (!/\bxmlns=/.test(clean.slice(0, clean.indexOf('>') + 1))) {
    clean = clean.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"')
  }
  // Ensure explicit viewBox or width/height exists
  const openTagEnd = clean.indexOf('>')
  const openTag = clean.slice(0, openTagEnd + 1)
  if (!/\bviewBox=/i.test(openTag) && !/\bwidth=/i.test(openTag)) {
    clean = clean.replace(/<svg\b/i, `<svg viewBox="0 0 ${Math.max(16, Math.round(width))} ${Math.max(16, Math.round(height))}"`)
  }

  // Enforce strict allowlist validation so obfuscated tags/attributes/CSS urls cannot slip through
  const checked = sanitizePluginSvg(clean)
  if (!checked.ok) return null

  return `data:image/svg+xml;base64,${Buffer.from(checked.svg, 'utf8').toString('base64')}`
}
