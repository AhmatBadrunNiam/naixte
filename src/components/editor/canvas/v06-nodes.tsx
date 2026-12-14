'use client'

// ─────────────────────────────────────────────────────────────
// v0.6 node renderers — curved text, tables, frames, embeds
// ─────────────────────────────────────────────────────────────

import Konva from 'konva'
import { Ellipse, Group, Image as KonvaImage, Line, Path, Rect, Text, TextPath } from 'react-konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import type { EmbedElement, FrameElement, TableElement, TextElement } from '@/lib/types'
import { withAlpha } from '@/lib/types'
import { arcForCurve, embedLayout, frameAperture, framePolygonPoints, hostOf, tableGeometry, youtubeThumbUrl } from '@/lib/v06-geometry'
import { useLoadedImage } from './use-loaded-image'

// ── curved text ──────────────────────────────────────────────

/** Curved text — rendered as a single Konva TextPath (no wrapping, canva-style). */
export function CurvedTextNode({ t, common }: { t: TextElement; common: Record<string, unknown> }) {
  const arc = arcForCurve(t.curve ?? 0, t.width)
  const rendered = t.uppercase ? t.text.toUpperCase() : t.text
  if (!arc) {
    return (
      <Text
        {...common}
        text={rendered}
        fontSize={t.fontSize}
        fontFamily={t.fontFamily}
        fontStyle={`${t.italic ? 'italic ' : ''}${t.bold ? 'bold' : 'normal'}`}
        textDecoration={[t.underline ? 'underline' : '', t.strike ? 'line-through' : ''].filter(Boolean).join(' ')}
        fill={t.fill}
        align={t.align === 'justify' ? 'left' : t.align}
        width={t.width}
        lineHeight={t.lineHeight}
        letterSpacing={t.letterSpacing}
        wrap="word"
        perfectDrawEnabled={false}
      />
    )
  }
  return (
    <TextPath
      {...common}
      data={arc.data}
      text={rendered}
      fontSize={t.fontSize}
      fontFamily={t.fontFamily}
      fontStyle={`${t.italic ? 'italic ' : ''}${t.bold ? 'bold' : 'normal'}`}
      textDecoration={[t.underline ? 'underline' : '', t.strike ? 'line-through' : ''].filter(Boolean).join(' ')}
      fill={t.fill}
      letterSpacing={t.letterSpacing}
      perfectDrawEnabled={false}
    />
  )
}

// ── tables ───────────────────────────────────────────────────

export interface TableCellRef {
  row: number
  col: number
}

export function TableNode({
  el,
  common,
  interactive,
  onCellDoubleClick,
  hideCell,
}: {
  el: TableElement
  common: Record<string, unknown>
  interactive?: boolean
  onCellDoubleClick?: (cell: TableCellRef) => void
  /** the cell whose text is being edited via the overlay (hidden underneath) */
  hideCell?: TableCellRef | null
}) {
  const { colX, colW, rowH } = tableGeometry(el)
  const bw = el.borderWidth

  const cellNodes = Array.from({ length: el.rows * el.cols }, (_, idx) => {
    const r = Math.floor(idx / el.cols)
    const c = idx % el.cols
    const cell = el.cells[idx] ?? { text: '' }
    const isHeader = r === 0
    const stripeTint = !isHeader && el.striped && r % 2 === 0 ? 'rgba(118, 48, 215, 0.06)' : undefined
    const cellFill = cell.fill ?? (isHeader ? el.headerFill : stripeTint ?? el.fill)
    const cx = colX[c] ?? 0
    const cw = colW[c] ?? Math.max(24, el.width / Math.max(1, el.cols))
    const hidingThis = hideCell && hideCell.row === r && hideCell.col === c
    const startDbl = (e: KonvaEventObject<MouseEvent | TouchEvent>) => {
      if (!interactive) return
      e.cancelBubble = true
      onCellDoubleClick?.({ row: r, col: c })
    }
    return (
      <Group key={`c${idx}`}>
        <Rect
          x={cx}
          y={r * rowH}
          width={cw}
          height={rowH}
          fill={cellFill === 'transparent' ? undefined : cellFill}
          stroke={el.borderColor}
          strokeWidth={bw}
          onDblClick={startDbl}
          onDblTap={startDbl}
        />
        <Text
          x={cx + 10}
          y={r * rowH}
          width={Math.max(8, cw - 20)}
          height={rowH}
          text={cell.text}
          fontSize={el.fontSize}
          fontFamily={el.fontFamily}
          fontStyle={cell.bold || isHeader ? 'bold' : 'normal'}
          fill={isHeader ? (el.headerTextColor ?? '#FFFFFF') : el.textColor}
          verticalAlign="middle"
          align="left"
          wrap="none"
          ellipsis
          visible={!hidingThis}
          onDblClick={startDbl}
          onDblTap={startDbl}
          perfectDrawEnabled={false}
        />
      </Group>
    )
  })

  const sh = el.shadow?.enabled
    ? { shadowColor: el.shadow.color, shadowBlur: el.shadow.blur, shadowOffsetX: el.shadow.offsetX, shadowOffsetY: el.shadow.offsetY }
    : {}
  const totalH = el.rows * rowH

  return (
    <Group {...common} clip={undefined}>
      {el.shadow?.enabled && (
        <Rect
          width={el.width}
          height={totalH}
          fill={el.fill && el.fill !== 'transparent' ? el.fill : '#FFFFFF'}
          listening={false}
          perfectDrawEnabled={false}
          {...sh}
        />
      )}
      {cellNodes}
    </Group>
  )
}

// ── frames ───────────────────────────────────────────────────

function roundedRectPath(ctx: Konva.Context, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(rr, 0)
  ctx.lineTo(w - rr, 0)
  ctx.quadraticCurveTo(w, 0, w, rr)
  ctx.lineTo(w, h - rr)
  ctx.quadraticCurveTo(w, h, w - rr, h)
  ctx.lineTo(rr, h)
  ctx.quadraticCurveTo(0, h, 0, h - rr)
  ctx.lineTo(0, rr)
  ctx.quadraticCurveTo(0, 0, rr, 0)
  ctx.closePath()
}

function polygonPath(ctx: Konva.Context, pts: [number, number][]) {
  ctx.beginPath()
  ctx.moveTo(pts[0][0], pts[0][1])
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1])
  ctx.closePath()
}

function roundedRectAt(ctx: Konva.Context, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h)
  ctx.lineTo(x + rr, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr)
  ctx.lineTo(x, y + rr)
  ctx.quadraticCurveTo(x, y, x + rr, y)
  ctx.closePath()
}

/** clip function for a frame shape (used by the Konva group) */
function frameClip(el: FrameElement) {
  return (ctx: Konva.Context) => {
    const { width: w, height: h, frameShape } = el
    if (frameShape === 'polaroid' || frameShape === 'phone' || frameShape === 'laptop' || frameShape === 'browser') {
      const ap = frameAperture(frameShape, w, h)
      roundedRectAt(ctx, ap.x, ap.y, ap.w, ap.h, ap.r)
      return
    }
    if (frameShape === 'squircle') {
      roundedRectAt(ctx, 0, 0, w, h, Math.min(w, h) * 0.28)
      return
    }
    const poly = framePolygonPoints(frameShape, w, h)
    if (poly) {
      polygonPath(ctx, poly)
      return
    }
    if (frameShape === 'ellipse' || frameShape === 'circle') {
      const rx = frameShape === 'circle' ? Math.min(w, h) / 2 : w / 2
      const ry = frameShape === 'circle' ? Math.min(w, h) / 2 : h / 2
      ctx.beginPath()
      ctx.ellipse(w / 2, h / 2, rx, ry, 0, 0, Math.PI * 2, false)
      ctx.closePath()
      return
    }
    roundedRectPath(ctx, w, h, el.radius)
  }
}

/** Decorative outer bezel for Polaroid / Phone / Laptop / Browser frames */
function frameBezel(el: FrameElement, sh: Record<string, unknown>) {
  const { width: w, height: h, frameShape } = el
  if (frameShape === 'polaroid') {
    return <Rect width={w} height={h} cornerRadius={6} fill="#FFFFFF" stroke="#E2E8F0" strokeWidth={1.5} listening={false} {...sh} />
  }
  if (frameShape === 'phone') {
    const r = Math.max(16, Math.round(Math.min(w, h) * 0.11))
    const notchW = Math.max(36, Math.round(w * 0.3))
    const notchH = Math.max(6, Math.round(h * 0.02))
    return (
      <Group listening={false}>
        <Rect width={w} height={h} cornerRadius={r} fill="#111827" stroke="#334155" strokeWidth={3} {...sh} />
        <Rect x={(w - notchW) / 2} y={Math.max(8, Math.round(h * 0.025))} width={notchW} height={notchH} cornerRadius={notchH / 2} fill="#334155" />
      </Group>
    )
  }
  if (frameShape === 'laptop') {
    const screenW = w * 0.84
    const screenH = h * 0.82
    const sx = (w - screenW) / 2
    const baseH = Math.max(10, h - screenH)
    return (
      <Group listening={false}>
        <Rect x={sx} y={0} width={screenW} height={screenH} cornerRadius={[12, 12, 2, 2]} fill="#111827" stroke="#334155" strokeWidth={2} {...sh} />
        <Rect x={0} y={screenH} width={w} height={baseH} cornerRadius={[2, 2, 10, 10]} fill="#CBD5E1" stroke="#94A3B8" strokeWidth={1} />
        <Rect x={w * 0.42} y={screenH} width={w * 0.16} height={Math.max(4, baseH * 0.35)} cornerRadius={[0, 0, 4, 4]} fill="#94A3B8" />
      </Group>
    )
  }
  if (frameShape === 'browser') {
    const barH = Math.max(20, Math.round(h * 0.11))
    const dotR = Math.max(3, Math.min(5.5, barH * 0.2))
    const cy = barH / 2
    return (
      <Group listening={false}>
        <Rect width={w} height={h} cornerRadius={10} fill="#1E293B" stroke="#334155" strokeWidth={1.5} {...sh} />
        <Ellipse x={14} y={cy} radiusX={dotR} radiusY={dotR} fill="#EF4444" />
        <Ellipse x={14 + dotR * 3.2} y={cy} radiusX={dotR} radiusY={dotR} fill="#F59E0B" />
        <Ellipse x={14 + dotR * 6.4} y={cy} radiusX={dotR} radiusY={dotR} fill="#22C55E" />
        <Rect x={w * 0.22} y={barH * 0.25} width={w * 0.56} height={barH * 0.5} cornerRadius={barH * 0.25} fill="#0F172A" />
      </Group>
    )
  }
  return null
}

/** placeholder outline shape for an empty frame */
function framePlaceholder(el: FrameElement) {
  const stroke = withAlpha('#FFFFFF', 0.85)
  const { width: w, height: h, frameShape } = el
  if (frameShape === 'polaroid' || frameShape === 'phone' || frameShape === 'laptop' || frameShape === 'browser') {
    const ap = frameAperture(frameShape, w, h)
    return <Rect x={ap.x} y={ap.y} width={ap.w} height={ap.h} cornerRadius={ap.r} fill={withAlpha(el.fill, 0.22)} stroke={stroke} strokeWidth={2} dash={[8, 6]} />
  }
  if (frameShape === 'squircle') {
    return <Rect width={w} height={h} cornerRadius={Math.min(w, h) * 0.28} fill={withAlpha(el.fill, 0.16)} stroke={stroke} strokeWidth={2} dash={[8, 6]} />
  }
  const poly = framePolygonPoints(frameShape, w, h)
  if (poly) {
    return <Line points={poly.flat()} closed fill={withAlpha(el.fill, 0.16)} stroke={stroke} strokeWidth={2} dash={[8, 6]} />
  }
  if (frameShape === 'ellipse' || frameShape === 'circle') {
    const rx = frameShape === 'circle' ? Math.min(w, h) / 2 : w / 2
    const ry = frameShape === 'circle' ? Math.min(w, h) / 2 : h / 2
    return <Ellipse x={w / 2} y={h / 2} radiusX={rx} radiusY={ry} fill={withAlpha(el.fill, 0.16)} stroke={stroke} strokeWidth={2} dash={[8, 6]} />
  }
  return <Rect width={w} height={h} cornerRadius={el.radius} fill={withAlpha(el.fill, 0.16)} stroke={stroke} strokeWidth={2} dash={[8, 6]} />
}

function frameBorderOutline(el: FrameElement) {
  if (!el.stroke || el.stroke === 'transparent' || !el.strokeWidth || el.strokeWidth <= 0) return null
  const { width: w, height: h, frameShape } = el
  if (frameShape === 'polaroid' || frameShape === 'phone' || frameShape === 'laptop' || frameShape === 'browser') {
    const ap = frameAperture(frameShape, w, h)
    return <Rect x={ap.x} y={ap.y} width={ap.w} height={ap.h} cornerRadius={ap.r} stroke={el.stroke} strokeWidth={el.strokeWidth} listening={false} />
  }
  if (frameShape === 'squircle') {
    return <Rect width={w} height={h} cornerRadius={Math.min(w, h) * 0.28} stroke={el.stroke} strokeWidth={el.strokeWidth} listening={false} />
  }
  const poly = framePolygonPoints(frameShape, w, h)
  if (poly) {
    return <Line points={poly.flat()} closed stroke={el.stroke} strokeWidth={el.strokeWidth} listening={false} />
  }
  if (frameShape === 'ellipse' || frameShape === 'circle') {
    const rx = frameShape === 'circle' ? Math.min(w, h) / 2 : w / 2
    const ry = frameShape === 'circle' ? Math.min(w, h) / 2 : h / 2
    return <Ellipse x={w / 2} y={h / 2} radiusX={rx} radiusY={ry} stroke={el.stroke} strokeWidth={el.strokeWidth} listening={false} />
  }
  return <Rect width={w} height={h} cornerRadius={el.radius} stroke={el.stroke} strokeWidth={el.strokeWidth} listening={false} />
}

function frameShadowShape(el: FrameElement, sh: Record<string, unknown>) {
  const { width: w, height: h, frameShape } = el
  if (frameShape === 'polaroid' || frameShape === 'phone' || frameShape === 'laptop' || frameShape === 'browser') {
    return null
  }
  if (frameShape === 'squircle') {
    return <Rect width={w} height={h} cornerRadius={Math.min(w, h) * 0.28} fill="#000000" listening={false} perfectDrawEnabled={false} {...sh} />
  }
  const poly = framePolygonPoints(frameShape, w, h)
  if (poly) {
    return <Line points={poly.flat()} closed fill="#000000" listening={false} perfectDrawEnabled={false} {...sh} />
  }
  if (frameShape === 'ellipse' || frameShape === 'circle') {
    const rx = frameShape === 'circle' ? Math.min(w, h) / 2 : w / 2
    const ry = frameShape === 'circle' ? Math.min(w, h) / 2 : h / 2
    return <Ellipse x={w / 2} y={h / 2} radiusX={rx} radiusY={ry} fill="#000000" listening={false} perfectDrawEnabled={false} {...sh} />
  }
  return <Rect width={w} height={h} cornerRadius={el.radius} fill="#000000" listening={false} perfectDrawEnabled={false} {...sh} />
}

export function FrameNode({ el, common }: { el: FrameElement; common: Record<string, unknown> }) {
  const image = useLoadedImage(el.src || undefined)
  const sh = el.shadow?.enabled
    ? { shadowColor: el.shadow.color, shadowBlur: el.shadow.blur, shadowOffsetX: el.shadow.offsetX, shadowOffsetY: el.shadow.offsetY }
    : {}

  const ap = frameAperture(el.frameShape, el.width, el.height)
  const zoomMul = Math.max(1, Math.min(3, el.imageScale ?? 1))
  const panX = el.imageOffsetX ?? 0
  const panY = el.imageOffsetY ?? 0

  let img: React.ReactNode = null
  if (image && el.naturalWidth > 0 && el.naturalHeight > 0) {
    const scale = Math.max(ap.w / el.naturalWidth, ap.h / el.naturalHeight) * zoomMul
    const dw = el.naturalWidth * scale
    const dh = el.naturalHeight * scale
    const dx = ap.x + (ap.w - dw) / 2 + panX
    const dy = ap.y + (ap.h - dh) / 2 + panY
    img = <KonvaImage image={image} x={dx} y={dy} width={dw} height={dh} listening={false} />
  }

  return (
    <Group {...common} clip={undefined}>
      {el.shadow?.enabled && frameShadowShape(el, sh)}
      {frameBezel(el, sh)}
      <Group clipFunc={frameClip(el)}>
        {img ?? framePlaceholder(el)}
      </Group>
      {frameBorderOutline(el)}
    </Group>
  )
}

// ── embed cards ──────────────────────────────────────────────

/** Embed card — a native vector link card (opens in the browser on click). */
export function EmbedNode({ el, common }: { el: EmbedElement; common: Record<string, unknown> }) {
  const w = el.width
  const h = el.height
  const thumbUrl = el.kind === 'youtube' ? youtubeThumbUrl(el.url) : null
  const thumb = useLoadedImage(thumbUrl ?? undefined)

  const { bandH, iconR } = embedLayout(w, h)
  const cx = w / 2
  const cy = bandH / 2

  // icon glyphs (pure vector, export-safe)
  let glyph: React.ReactNode = null
  if (el.kind === 'youtube') {
    glyph = (
      <Group>
        <Ellipse x={cx} y={cy} radiusX={iconR} radiusY={iconR} fill="rgba(255,255,255,0.92)" />
        <Line points={[cx - iconR * 0.32, cy - iconR * 0.42, cx - iconR * 0.32, cy + iconR * 0.42, cx + iconR * 0.46, cy]} closed fill="#FF0033" />
      </Group>
    )
  } else if (el.kind === 'map') {
    glyph = (
      <Group>
        <Ellipse x={cx} y={cy} radiusX={iconR} radiusY={iconR} fill="rgba(255,255,255,0.95)" />
        <Ellipse x={cx} y={cy - iconR * 0.12} radiusX={iconR * 0.34} radiusY={iconR * 0.46} fill="#34A853" />
        <Line points={[cx - iconR * 0.24, cy + iconR * 0.1, cx, cy + iconR * 0.58, cx + iconR * 0.24, cy + iconR * 0.1]} closed fill="#34A853" />
      </Group>
    )
  } else {
    const s = iconR * 0.8
    glyph = (
      <Group>
        <Ellipse x={cx} y={cy} radiusX={iconR} radiusY={iconR} fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.9)" strokeWidth={2.5} />
        <Path
          data={`M ${cx - s * 0.4} ${cy + s * 0.4} L ${cx + s * 0.42} ${cy - s * 0.42} M ${cx - s * 0.05} ${cy - s * 0.42} L ${cx + s * 0.42} ${cy - s * 0.42} L ${cx + s * 0.42} ${cy + s * 0.05}`}
          stroke="#FFFFFF"
          strokeWidth={Math.max(2, iconR * 0.16)}
          lineCap="round"
          lineJoin="round"
        />
      </Group>
    )
  }

  const sh = el.shadow?.enabled
    ? { shadowColor: el.shadow.color, shadowBlur: el.shadow.blur, shadowOffsetX: el.shadow.offsetX, shadowOffsetY: el.shadow.offsetY }
    : {}

  return (
    <Group {...common} clip={undefined}>
      <Rect width={w} height={h} cornerRadius={14} fill="#15171C" {...sh} />
      {/* media band */}
      {thumb ? (
        <KonvaImage image={thumb} y={0} width={w} height={bandH} crop={{ x: 45, y: 0, width: 270, height: 157 }} listening={false} />
      ) : (
        <Rect y={0} width={w} height={bandH} cornerRadius={[14, 14, 0, 0]} fill={withAlpha(el.tint, 0.28)} />
      )}
      {glyph}
      {/* text block */}
      <Text
        x={14}
        y={bandH + 10}
        width={Math.max(8, w - 28)}
        height={18}
        text={hostOf(el.url).toUpperCase()}
        fontSize={Math.max(9, Math.round(h * 0.055))}
        fontFamily="Inter"
        fill="rgba(255,255,255,0.55)"
        letterSpacing={1.2}
        wrap="none"
        ellipsis
        listening={false}
        perfectDrawEnabled={false}
      />
      <Text
        x={14}
        y={bandH + 30}
        width={Math.max(8, w - 28)}
        height={Math.max(16, h - bandH - 40)}
        text={el.title ?? el.url}
        fontSize={Math.max(11, Math.round(h * 0.07))}
        fontFamily="Inter"
        fontStyle="600"
        fill="#FFFFFF"
        wrap="word"
        ellipsis
        listening={false}
        perfectDrawEnabled={false}
      />
    </Group>
  )
}
