'use client'

// ─────────────────────────────────────────────────────────────
// chart-node (v0.14, D7 + Canva Interactive Hover Highlight & Tooltip)
// ALL geometry comes from lib/chart-geometry.ts (parity across editor,
// preview/presenter, video export, and SVG export).
// Hovering any slice/bar/point dims siblings to soft pastel (0.28) and
// displays a crisp dark floating data tooltip pill — matching Canva.
// ─────────────────────────────────────────────────────────────

import { useState } from 'react'
import type Konva from 'konva'
import { Arc, Circle, Group, Line, Rect, Text } from 'react-konva'
import { chartPrimitives, type ChartPrimitive, type ChartTooltipMeta } from '@/lib/chart-geometry'
import type { ChartElement } from '@/lib/types'

/** Konva.Text positions its box TOP; chart primitives carry baselines.
 *  0.78 ≈ Inter's ascent — labels land within a pixel of the SVG export. */
const KONVA_TEXT_ASCENT = 0.78

function textProps(p: Extract<ChartPrimitive, { kind: 'text' }>) {
  return {
    x: p.x,
    y: p.y - p.size * KONVA_TEXT_ASCENT,
    text: p.text,
    fontSize: p.size,
    fontFamily: p.family,
    fill: p.fill,
    fontStyle: p.bold ? '700' : '400',
    listening: false,
    perfectDrawEnabled: false as const,
    ref: (n: Konva.Text | null) => {
      n?.offsetX(p.anchor === 'middle' ? n.width() / 2 : p.anchor === 'end' ? n.width() : 0)
    },
  }
}

function PrimNode({
  p,
  hoveredKey,
  onHover,
  interactiveTooltip,
}: {
  p: ChartPrimitive
  hoveredKey: string | null
  onHover: (tip: ChartTooltipMeta | null) => void
  interactiveTooltip: boolean
}) {
  const tip = 'tooltip' in p ? p.tooltip : undefined
  const dimmed = Boolean(interactiveTooltip && hoveredKey && tip && tip.key !== hoveredKey)
  const opacity = dimmed ? 0.28 : 1
  const hoverHandlers =
    interactiveTooltip && tip
      ? {
          onMouseEnter: () => onHover(tip),
          onMouseLeave: () => onHover(null),
        }
      : { listening: false }

  switch (p.kind) {
    case 'rect':
      return (
        <Rect
          x={p.x}
          y={p.y}
          width={p.w}
          height={p.h}
          cornerRadius={p.r ?? 0}
          fill={p.fill}
          stroke={p.stroke}
          strokeWidth={p.strokeWidth ?? 1}
          opacity={opacity}
          {...hoverHandlers}
        />
      )
    case 'line':
      return <Line points={[p.x1, p.y1, p.x2, p.y2]} stroke={p.stroke} strokeWidth={p.width} dash={p.dash} lineCap="round" listening={false} />
    case 'polyline':
      return <Line points={p.points} stroke={p.stroke} strokeWidth={p.width} lineCap="round" lineJoin="round" listening={false} />
    case 'circle':
      return (
        <Circle
          x={p.cx}
          y={p.cy}
          radius={p.r}
          fill={p.fill}
          stroke={p.stroke}
          strokeWidth={p.strokeWidth ?? 1}
          opacity={opacity}
          hitStrokeWidth={10}
          {...hoverHandlers}
        />
      )
    case 'arc':
      return (
        <Arc
          x={p.cx}
          y={p.cy}
          innerRadius={p.rIn}
          outerRadius={p.rOut}
          angle={((p.a1 - p.a0) * 180) / Math.PI}
          rotation={(p.a0 * 180) / Math.PI}
          fill={p.fill}
          opacity={opacity}
          {...hoverHandlers}
        />
      )
    case 'text':
      return <Text {...textProps(p)} />
  }
}

export function ChartNode({ el, common }: { el: ChartElement; common: Record<string, unknown> }) {
  const [activeTip, setActiveTip] = useState<ChartTooltipMeta | null>(null)
  const interactiveTooltip = el.interactiveTooltip !== false
  const prims = chartPrimitives(el)

  const tipLabel = activeTip ? `${activeTip.label}: ${activeTip.valueText}` : ''
  const tipFontSize = Math.max(10, Math.min(13, Math.round(el.fontSize * 0.92)))
  const tipW = Math.max(76, Math.min(el.width - 12, tipLabel.length * (tipFontSize * 0.62) + 18))
  const tipH = tipFontSize + 12
  const tipX = activeTip ? Math.max(6, Math.min(el.width - tipW - 6, activeTip.cx - tipW / 2)) : 0
  const tipY = activeTip ? Math.max(6, Math.min(el.height - tipH - 6, activeTip.cy - tipH - 8)) : 0

  const sh = el.shadow?.enabled
    ? { shadowColor: el.shadow.color, shadowBlur: el.shadow.blur, shadowOffsetX: el.shadow.offsetX, shadowOffsetY: el.shadow.offsetY }
    : {}

  return (
    <Group {...common} clip={undefined} onMouseLeave={() => setActiveTip(null)}>
      {/* invisible hit area so transparent charts remain selectable & draggable; casts card shadow when enabled */}
      <Rect
        width={el.width}
        height={el.height}
        cornerRadius={8}
        fill={el.shadow?.enabled ? '#FFFFFF' : 'rgba(0,0,0,0.001)'}
        {...sh}
      />
      {prims.map((p, i) => (
        <PrimNode
          key={i}
          p={p}
          hoveredKey={activeTip?.key ?? null}
          onHover={setActiveTip}
          interactiveTooltip={interactiveTooltip}
        />
      ))}
      {/* Canva-style floating dark data tooltip pill */}
      {interactiveTooltip && activeTip && (
        <Group x={tipX} y={tipY} listening={false}>
          <Rect
            width={tipW}
            height={tipH}
            cornerRadius={6}
            fill="#181A20"
            stroke="rgba(255,255,255,0.16)"
            strokeWidth={1}
            shadowColor="rgba(0,0,0,0.45)"
            shadowBlur={10}
            shadowOffsetY={3}
            perfectDrawEnabled={false}
          />
          <Text
            x={0}
            y={Math.round((tipH - tipFontSize) / 2)}
            width={tipW}
            text={tipLabel}
            fontSize={tipFontSize}
            fontFamily="Inter, system-ui, sans-serif"
            fontStyle="600"
            fill="#FFFFFF"
            align="center"
            ellipsis
            perfectDrawEnabled={false}
          />
        </Group>
      )}
    </Group>
  )
}
