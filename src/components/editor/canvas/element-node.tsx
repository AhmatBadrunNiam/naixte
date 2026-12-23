'use client'

import Konva from 'konva'
import { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import { Circle, Ellipse, Group, Image as KonvaImage, Line, Path, Rect, Text } from 'react-konva'
import type { KonvaEventObject } from 'konva/lib/Node'
import type {
  AnyElement,
  AudioElement,
  ChartElement,
  EmbedElement,
  FrameElement,
  GroupElement,
  ImageElement,
  LineElement,
  PluginElement,
  ShapeElement,
  StickerElement,
  StrokeElement,
  TableElement,
  TextElement,
  VideoElement,
} from '@/lib/types'
import { isLine, withAlpha, type GradientFill } from '@/lib/types'
import { elementGradientProps } from '@/lib/editor-utils'
import { useEditorStore } from '@/store/editor-store'
import { useCanvasSink } from './canvas-sink'
import { useLoadedImage } from './use-loaded-image'
import { isImageFilterId, clampFilterIntensity, applyPresetToImageData, applyExtendedAdjustmentsToImageData, applyDuotoneToImageData, applyTintToImageData, parseTintHex, clampTintOpacity } from '@/lib/image-filters'
import { createCanvasMeasure, layoutRichLines, normalizeSpans } from '@/lib/rich-text'
import type { TextSpan } from '@/lib/types'
import { CurvedTextNode, EmbedNode, FrameNode, TableNode, type TableCellRef } from './v06-nodes'
import { PluginNode } from './PluginNode'
import { ChartNode } from './chart-node'
import { transformPathDataToPixels } from '@/naixte/vector-utils'

// Deduplicate Konva multi-select Transformer batch gesture starts (same native DOM event)
let lastGestureStartEvent: Event | null = null
let lastTransformStartEvent: Event | null = null
import { isMaskShape, maskPolygon, polygonPoints, starPointsEx, stretchPts, tracePts, type MaskShape } from '@/lib/shapes'
import { computePowerClipImageRect, isPowerClipShape, normalizeFlippedTransformBox } from '@/lib/canva-power-ops'
import { traceShapeClipPath } from '@/lib/konva-shape-clip'
import { stickerDataUrl } from '@/lib/sticker-image'
import { fitFontSize } from '@/lib/text-fit'
import { layoutListLines } from '@/lib/list-text'
import {
  capGeometry,
  isSmartConnector,
  resolveConnectorGeometry,
  strokeDashArray,
  type CapPrimitive,
} from '@/lib/connectors'

function ConnectorCap({ cap, stroke, strokeWidth }: { cap: CapPrimitive | null; stroke: string; strokeWidth: number }) {
  if (!cap) return null
  if (cap.kind === 'polygon') {
    return <Line points={cap.points} closed fill={cap.fill ? stroke : undefined} stroke={stroke} strokeWidth={Math.max(1, strokeWidth * 0.4)} lineJoin="round" listening={false} perfectDrawEnabled={false} />
  }
  if (cap.kind === 'polyline') {
    return <Line points={cap.points} stroke={stroke} strokeWidth={strokeWidth} lineCap="round" lineJoin="round" listening={false} perfectDrawEnabled={false} />
  }
  return <Circle x={cap.cx} y={cap.cy} radius={cap.r} fill={stroke} listening={false} perfectDrawEnabled={false} />
}

function shapeLabelNode(s: ShapeElement, hiding?: boolean) {
  if (!s.text || hiding) return null
  const pad = Math.max(8, Math.min(s.width, s.height) * 0.08)
  const w = Math.max(12, s.width - pad * 2)
  const h = Math.max(12, s.height - pad * 2)
  const fontSize = s.fontSize ?? Math.max(14, Math.min(28, Math.round(Math.min(s.width, s.height) * 0.22)))
  return (
    <Text
      x={pad}
      y={pad}
      width={w}
      height={h}
      text={s.text}
      fontSize={fontSize}
      fontFamily={s.fontFamily ?? 'Poppins'}
      fontStyle={s.bold ? 'bold' : 'normal'}
      fill={s.textColor ?? '#1F2226'}
      align="center"
      verticalAlign="middle"
      lineHeight={1.2}
      wrap="word"
      listening={false}
      perfectDrawEnabled={false}
    />
  )
}

function shapeOutlineNode(
  s: ShapeElement,
  fill: string | undefined,
  grad: Record<string, unknown>,
  stroke: string | undefined,
  strokeWidth: number,
  dash: number[] | undefined,
  listening: boolean,
  extra?: Record<string, unknown>,
) {
  switch (s.type) {
    case 'rect':
      return <Rect width={s.width} height={s.height} {...grad} {...extra} fill={fill} stroke={stroke} strokeWidth={strokeWidth} dash={dash} cornerRadius={s.cornerRadii ?? s.cornerRadius} listening={listening} perfectDrawEnabled={false} />
    case 'ellipse':
      return <Ellipse x={s.width / 2} y={s.height / 2} radiusX={s.width / 2} radiusY={s.height / 2} {...grad} {...extra} fill={fill} stroke={stroke} strokeWidth={strokeWidth} dash={dash} listening={listening} perfectDrawEnabled={false} />
    case 'triangle':
      return <Line points={[0, s.height, s.width / 2, 0, s.width, s.height]} closed {...grad} {...extra} fill={fill} stroke={stroke} strokeWidth={strokeWidth} dash={dash} listening={listening} perfectDrawEnabled={false} />
    case 'star': {
      const pts = stretchPts(starPointsEx(s.numPoints ?? 5, s.innerRatio), 0, 0, s.width, s.height)
      return <Line points={pts.flat()} closed {...grad} {...extra} fill={fill} stroke={stroke} strokeWidth={strokeWidth} dash={dash} listening={listening} perfectDrawEnabled={false} />
    }
    case 'polygon': {
      const pts = stretchPts(polygonPoints(s.sides ?? 6), 0, 0, s.width, s.height)
      return <Line points={pts.flat()} closed {...grad} {...extra} fill={fill} stroke={stroke} strokeWidth={strokeWidth} dash={dash} listening={listening} perfectDrawEnabled={false} />
    }
    case 'path':
      return <Path data={transformPathDataToPixels(s.pathData ?? '', 0, 0, s.width / 100, s.height / 100)} {...grad} {...extra} fill={fill} stroke={stroke} strokeWidth={strokeWidth} dash={dash} lineCap="round" lineJoin="round" listening={listening} perfectDrawEnabled={false} />
  }
}

/** CorelDRAW-style PowerClip: renders an image clipped cleanly to any ShapeElement geometry. */
function ShapePowerClipNode({
  s,
  common,
  hiding,
  dash,
}: {
  s: ShapeElement
  common: Record<string, unknown>
  hiding?: boolean
  dash?: number[]
}) {
  const image = useLoadedImage(s.imageFill?.src)
  const centered = s.type === 'ellipse' || s.type === 'star' || s.type === 'polygon'
  const grad = s.fillGradient
    ? elementGradientProps(s.fillGradient, s.width, s.height, centered ? 'center' : 'corner')
    : {}
  const imgRect = s.imageFill
    ? computePowerClipImageRect(s.width, s.height, {
        ...s.imageFill,
        naturalWidth: s.imageFill.naturalWidth || image?.naturalWidth || 1000,
        naturalHeight: s.imageFill.naturalHeight || image?.naturalHeight || 1000,
      })
    : null

  const groupPos = centered
    ? { x: s.x + s.width / 2, y: s.y + s.height / 2, offsetX: s.width / 2, offsetY: s.height / 2 }
    : {}

  const baseFill = s.fillGradient ? undefined : (s.fill && s.fill !== 'transparent' ? s.fill : s.shadow?.enabled ? '#FFFFFF' : 'rgba(0,0,0,0.001)')
  const sh = shadowProps(s)

  return (
    <Group {...common} {...groupPos} visible={s.visible} width={s.width} height={s.height}>
      {shapeOutlineNode(s, baseFill, grad, undefined, 0, undefined, true, sh)}
      {image && imgRect && (
        <Group clipFunc={(ctx) => traceShapeClipPath(ctx, s)} listening={false}>
          <KonvaImage
            image={image}
            x={imgRect.cx}
            y={imgRect.cy}
            offsetX={imgRect.width / 2}
            offsetY={imgRect.height / 2}
            width={imgRect.width}
            height={imgRect.height}
            scaleX={imgRect.flipH ? -1 : 1}
            scaleY={imgRect.flipV ? -1 : 1}
            rotation={imgRect.rotation}
            listening={false}
            perfectDrawEnabled={false}
          />
        </Group>
      )}
      {s.strokeWidth > 0 && s.stroke && s.stroke !== 'transparent' &&
        shapeOutlineNode(s, 'transparent', {}, s.stroke, s.strokeWidth, dash, false)}
      {shapeLabelNode(s, hiding)}
    </Group>
  )
}

export interface ElementNodeProps {
  element: AnyElement
  /** editor mode: interactions enabled */
  interactive?: boolean
  /** text element currently being edited via overlay (hide the Konva text) */
  hiding?: boolean
  /** register node ref for the Transformer (editor) */
  registerNode?: (id: string, node: Konva.Node | null) => void
  /** called on every drag move so the parent can apply snapping to the node */
  onDragMoveNode?: (id: string, node: Konva.Node) => void
  /** called when a drag finishes (parent clears snapping guides) */
  onDragEndNode?: (id: string) => void
  /** double-click / double-tap (text editing; tables report the clicked cell) */
  onDoubleClick?: (id: string, cell?: TableCellRef) => void
  /** table cell currently edited via the overlay (its text is hidden underneath) */
  hideCell?: TableCellRef | null
  /** render nested (inside a group / preview) — page coords are baked by the parent */
  nested?: boolean
}

function shadowProps(el: AnyElement) {
  if (!el.shadow?.enabled) {
    return {
      shadowColor: 'transparent',
      shadowBlur: 0,
      shadowOffsetX: 0,
      shadowOffsetY: 0,
    }
  }
  return {
    shadowColor: el.shadow.color,
    shadowBlur: el.shadow.blur,
    shadowOffsetX: el.shadow.offsetX,
    shadowOffsetY: el.shadow.offsetY,
  }
}

/** canva-style text effect presets → Konva text attrs */
/** v0.15 (R1): the browser-side measure for rich text layout — canvas 2d
 *  with the codebase's graceful no-canvas fallback (svg-export pattern). */
const richMeasure = createCanvasMeasure()

/** v0.18 (Wave 3): the effective font size of a text element — the
 *  authored size, or the auto-fit shrink when enabled. ONE definition
 *  shared by the canvas, the SVG serializer and (through Konva) the
 *  video exporter, so every surface agrees to the pixel. */
export function effectiveFontSize(t: TextElement): number {
  if (!t.autoFit) return t.fontSize
  return fitFontSize(
    {
      text: t.uppercase ? t.text.toUpperCase() : t.text,
      fontFamily: t.fontFamily,
      bold: t.bold,
      italic: t.italic,
      letterSpacing: t.letterSpacing,
      lineHeight: t.lineHeight,
      fontSize: t.fontSize,
    },
    { width: t.width, height: t.height },
    (text, style) => richMeasure(text, style)
  )
}

/** v0.18 (Wave 3): a text element renders through the list layout when a
 *  list style is set (flat path — rich spans and curved text keep their
 *  own single-style renders, documented in docs/EDITOR-DEPTH.md). */
function isListText(t: TextElement): boolean {
  return !!t.listStyle && t.listStyle !== 'none' && (t.curve ?? 0) === 0 && t.effect !== 'splice'
}

/** shift a Konva gradient's anchor points so a per-run node maps the
 *  ELEMENT-box gradient continuously instead of restarting per run */
function shiftGradientForRun(grad: Record<string, unknown>, dx: number, dy: number): Record<string, unknown> {
  const pointKeys = new Set([
    'fillLinearGradientStartPoint', 'fillLinearGradientEndPoint',
    'fillRadialGradientStartPoint', 'fillRadialGradientEndPoint',
  ])
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(grad)) {
    if (pointKeys.has(k) && v && typeof v === 'object') {
      const p = v as { x: number; y: number }
      out[k] = { x: p.x - dx, y: p.y - dy }
    } else {
      out[k] = v
    }
  }
  return out
}

/**
 * v0.15 (R1): rich text — one Konva.Text per positioned run at the exact
 * coordinates from the shared geometry module (src/lib/rich-text.ts);
 * the SVG serializer and the video-export frame builder draw the SAME
 * positions. Gradient fills map across the whole element box via
 * per-run point offsets; hollow/outline strokes follow the run colour.
 * The Group carries an explicit block height so the post-edit height
 * sync (CanvasStage's rAF) reads the true text block height, matching
 * the flat Konva.Text behaviour.
 */
function RichTextNode({
  t,
  spans,
  common,
  effect,
}: {
  t: TextElement
  spans: TextSpan[]
  common: Record<string, unknown>
  effect: Record<string, unknown>
}) {
  const runs = useMemo(() => layoutRichLines(t, spans, richMeasure), [t, spans])
  const blockH = runs.length
    ? Math.max(...runs.map((r) => r.y)) + t.fontSize * t.lineHeight
    : t.fontSize * t.lineHeight
  const grad =
    t.fillGradient && (!t.effect || ['none', 'shadow', 'lift', 'echo', 'splice'].includes(t.effect))
      ? elementGradientProps(t.fillGradient, t.width, Math.max(t.height, blockH), 'corner')
      : {}
  const strokeEffect = t.effect === 'hollow' || t.effect === 'outline'
  const spread = typeof t.effectSpread === 'number' ? Math.round((t.effectSpread / 100) * Math.max(16, t.fontSize * 0.6)) : 4
  const roundness =
    typeof t.effectRoundness === 'number'
      ? Math.round((t.effectRoundness / 100) * Math.max(12, (t.fontSize * t.lineHeight) / 2))
      : Math.min(8, t.fontSize * 0.2)
  const bgH = Math.max(t.height, blockH)
  return (
    <Group {...common} height={blockH}>
      {/* the element's declared box as a transparent hit rect — keeps the
          Group's clientRect (and therefore the Transformer's anchors and
          the click/marquee hit region) on the DECLARED box exactly like
          the flat Konva.Text, instead of the tight glyph bbox (without
          it, a click at the element centre lands on a bottom anchor and
          fires a phantom transformstart → an undo step that changes
          nothing) */}
      <Rect width={t.width} height={bgH} fill="transparent" perfectDrawEnabled={false} />
      {t.effect === 'background' && (
        <Rect
          x={-spread}
          y={-spread / 2}
          width={t.width + spread * 2}
          height={bgH + spread}
          fill={t.effectBackground ?? '#EFEFEF'}
          cornerRadius={roundness}
        />
      )}
      {runs.map((run, i) => {
        const runGrad =
          Object.keys(grad).length && !strokeEffect && run.style.color === t.fill
            ? shiftGradientForRun(grad, run.x, run.y)
            : {}
        const runEffect =
          t.effect === 'hollow'
            ? { ...effect, fill: 'transparent', stroke: t.effectColor || run.style.color }
            : t.effect === 'outline'
              ? { ...effect, stroke: t.effectColor || run.style.color }
              : effect
        return (
          <Text
            key={i}
            x={run.x}
            y={run.y}
            text={run.text}
            fontSize={t.fontSize}
            fontFamily={t.fontFamily}
            fontStyle={`${run.style.italic ? 'italic ' : ''}${run.style.bold ? 'bold' : 'normal'}`}
            textDecoration={[run.style.underline ? 'underline' : '', run.style.strike ? 'line-through' : ''].filter(Boolean).join(' ')}
            {...runGrad}
            fill={t.effect === 'hollow' ? 'transparent' : Object.keys(runGrad).length ? undefined : run.style.color}
            {...runEffect}
            perfectDrawEnabled={false}
          />
        )
      })}
    </Group>
  )
}

/** v0.18 (Wave 3): bullet / numbered list text — one Konva.Text per
 *  pre-wrapped line plus a marker glyph at the hanging indent, all
 *  positioned by the shared geometry module (lib/list-text.ts) so the
 *  SVG serializer emits byte-identical positions. */
function ListTextNode({
  t,
  common,
  effect,
}: {
  t: TextElement
  common: Record<string, unknown>
  effect: Record<string, unknown>
}) {
  const size = effectiveFontSize(t)
  const rtl = t.direction === 'rtl'
  const rendered = t.uppercase ? t.text.toUpperCase() : t.text
  const lines = useMemo(
    () =>
      layoutListLines(
        {
          text: rendered,
          fontFamily: t.fontFamily,
          bold: t.bold,
          italic: t.italic,
          letterSpacing: t.letterSpacing,
          lineHeight: t.lineHeight,
          fontSize: size,
          width: t.width,
          listStyle: t.listStyle ?? 'none',
          direction: rtl ? 'rtl' : 'ltr',
        },
        (text, style) => richMeasure(text, style)
      ),
    [rendered, t.fontFamily, t.bold, t.italic, t.letterSpacing, t.lineHeight, size, t.width, t.listStyle, rtl]
  )
  const blockH = lines.length ? Math.max(...lines.map((l) => l.y)) + size * t.lineHeight : size * t.lineHeight
  const fontStyle = `${t.italic ? 'italic ' : ''}${t.bold ? 'bold' : 'normal'}`
  // rtl mirrors the default alignment (an explicit centre stays centred)
  const align =
    t.align === 'center' ? 'center' : t.align === 'justify' ? 'left' : rtl ? (t.align === 'left' ? 'right' : 'left') : t.align
  const spread = typeof t.effectSpread === 'number' ? Math.round((t.effectSpread / 100) * Math.max(16, size * 0.6)) : 4
  const roundness =
    typeof t.effectRoundness === 'number'
      ? Math.round((t.effectRoundness / 100) * Math.max(12, (size * t.lineHeight) / 2))
      : Math.min(8, size * 0.2)
  const bgH = Math.max(t.height, blockH)
  return (
    <Group {...common} height={blockH}>
      {/* declared-box hit rect — mirrors RichTextNode */}
      <Rect width={t.width} height={bgH} fill="transparent" perfectDrawEnabled={false} />
      {t.effect === 'background' && (
        <Rect
          x={-spread}
          y={-spread / 2}
          width={t.width + spread * 2}
          height={bgH + spread}
          fill={t.effectBackground ?? '#EFEFEF'}
          cornerRadius={roundness}
        />
      )}
      {lines.map((line, i) => (
        <Group key={i}>
          {line.marker && (
            <Text
              x={line.markerX}
              y={line.y}
              text={line.marker}
              fontSize={size}
              fontFamily={t.fontFamily}
              fontStyle={fontStyle}
              fill={t.effect === 'hollow' ? 'transparent' : t.fill}
              {...effect}
              width={t.width}
              align={rtl ? 'right' : 'left'}
              perfectDrawEnabled={false}
            />
          )}
          <Text
            x={line.textX}
            y={line.y}
            text={line.text}
            fontSize={size}
            fontFamily={t.fontFamily}
            fontStyle={fontStyle}
            textDecoration={[t.underline ? 'underline' : '', t.strike ? 'line-through' : ''].filter(Boolean).join(' ')}
            fill={t.effect === 'hollow' ? 'transparent' : t.fill}
            {...effect}
            align={align}
            width={line.textWidth}
            lineHeight={t.lineHeight}
            letterSpacing={t.letterSpacing}
            wrap="none"
            perfectDrawEnabled={false}
          />
        </Group>
      ))}
    </Group>
  )
}

function textEffectProps(t: TextElement): Record<string, string | number> {
  // Screen-space angle: 0° = right (+x), 90° = down (+y), -90° = up (-y)
  const dirRad = ((t.effectDirection ?? 90) * Math.PI) / 180
  const effSize = effectiveFontSize(t)
  const distPx = (defPx: number) =>
    typeof t.effectOffset === 'number' ? Math.round((t.effectOffset / 50) * defPx) : defPx
  const ox = (defPx: number) => Math.round(Math.cos(dirRad) * distPx(defPx))
  const oy = (defPx: number) => Math.round(Math.sin(dirRad) * distPx(defPx))
  const thickness = (defMult: number) =>
    typeof t.effectThickness === 'number'
      ? Math.max(1, (t.effectThickness / 50) * effSize * defMult)
      : Math.max(1, effSize * defMult)
  const fxColor = t.effectColor || undefined

  switch (t.effect) {
    case 'shadow': {
      const d = typeof t.effectOffset === 'number' ? Math.round((t.effectOffset / 50) * 8) : 5
      const sx = Math.round(Math.cos(dirRad) * d)
      const sy = Math.round(Math.sin(dirRad) * d)
      const blur = typeof t.effectBlur === 'number' ? Math.round((t.effectBlur / 100) * 40) : 14
      return {
        shadowColor: fxColor ? withAlpha(fxColor, 0.55) : withAlpha('#000000', 0.35),
        shadowBlur: blur,
        shadowOffsetX: sx,
        shadowOffsetY: sy,
      }
    }
    case 'lift': {
      const blur = typeof t.effectBlur === 'number' ? Math.round((t.effectBlur / 100) * 40) : 18
      return {
        shadowColor: fxColor ? withAlpha(fxColor, 0.55) : withAlpha('#000000', 0.55),
        shadowBlur: blur,
        shadowOffsetX: 0,
        shadowOffsetY: distPx(9),
      }
    }
    case 'hollow':
      return {
        fill: 'transparent',
        stroke: fxColor ?? t.fill,
        strokeWidth: thickness(0.05),
        lineJoin: 'round' as unknown as string,
      }
    case 'neon': {
      const blur = typeof t.effectBlur === 'number' ? Math.round((t.effectBlur / 100) * 50) : 30
      return { shadowColor: fxColor ?? t.fill, shadowBlur: blur, shadowOffsetX: 0, shadowOffsetY: 0 }
    }
    case 'glow': {
      const blur = typeof t.effectBlur === 'number' ? Math.round((t.effectBlur / 100) * 32) : 12
      return { shadowColor: withAlpha(fxColor ?? t.fill, 0.85), shadowBlur: blur, shadowOffsetX: 0, shadowOffsetY: 0 }
    }
    case 'outline':
      return {
        stroke: fxColor ?? t.fill,
        strokeWidth: thickness(0.045),
        lineJoin: 'round' as unknown as string,
      }
    case 'echo': {
      const def = Math.max(4, effSize * 0.12)
      const sx = typeof t.effectDirection === 'number' ? ox(def) : distPx(def)
      const sy = typeof t.effectDirection === 'number' ? oy(def) : distPx(def)
      return {
        shadowColor: withAlpha(fxColor ?? t.fill, 0.45),
        shadowBlur: 0,
        shadowOffsetX: sx,
        shadowOffsetY: sy,
      }
    }
    case 'splice': {
      const def = Math.max(3, effSize * 0.09)
      return {
        shadowColor: withAlpha(fxColor ?? t.fill, 0.5),
        shadowBlur: 0,
        shadowOffsetX: ox(def),
        shadowOffsetY: oy(def),
      }
    }
    default:
      return {}
  }
}

/** v0.22 sticker packs: an authored vector sticker drawn as a cached
 *  bitmap. The SVG rides the same data-URL image cache photos use
 *  (decode once per markup string, app-wide); until decode finishes
 *  Konva paints nothing — a blank frame at most on first add. */
function StickerVectorNode({ el, common }: { el: StickerElement; common: Record<string, unknown> }) {
  const image = useLoadedImage(el.svg ? stickerDataUrl(el.svg) : undefined)
  return <KonvaImage {...common} image={image ?? undefined} width={el.width} height={el.height} />
}

/** image with Konva filters (brightness / contrast / saturation).
 *  v0.18 (Wave 3): optional shape mask — the image clips to a polygon
 *  (lib/shapes.ts) drawn into the Group's clipShapeFunc, so filters,
 *  flips, adjustments and the Transformer all keep working unchanged. */
function ImageNode({ el, common }: { el: ImageElement; common: Record<string, unknown> }) {
  const image = useLoadedImage(el.src)
  const nodeRef = useRef<Konva.Image | null>(null)

  const bright = (el.brightness ?? 0) / 100 // konva Brighten: -0.5..0.5 approx
  const contrast = el.contrast ?? 0
  const sat = el.saturation ?? 0
  const warmth = el.warmth ?? 0
  const highlights = el.highlights ?? 0
  const shadows = el.shadows ?? 0
  const blurAmount = el.blurAmount ?? 0
  const vignetteAmount = el.vignetteAmount ?? 0
  const duotoneShadow = el.duotone?.shadow ?? ''
  const duotoneHighlight = el.duotone?.highlight ?? ''
  const duotoneIntensity = el.duotone?.intensity ?? 100
  // v0.14 (D4): filter-gallery preset rides the same cached pipeline
  const preset = isImageFilterId(el.filter) ? el.filter : 'none'
  const intensity = clampFilterIntensity(el.filterIntensity) / 100
  const tintColor = parseTintHex(el.tintColor) ? el.tintColor! : null
  const tintOpacity = tintColor ? clampTintOpacity(el.tintOpacity) : 0

  useEffect(() => {
    const node = nodeRef.current
    if (!node || !image) return
    const filters: Konva.Filter[] = []
    if (bright !== 0) filters.push(Konva.Filters.Brighten)
    if (contrast !== 0) filters.push(Konva.Filters.Contrast)
    if (sat !== 0) filters.push(Konva.Filters.HSL)
    if (warmth !== 0 || highlights !== 0 || shadows !== 0 || blurAmount > 0 || vignetteAmount > 0) {
      filters.push((imageData: ImageData) =>
        applyExtendedAdjustmentsToImageData(imageData, { warmth, highlights, shadows, blurAmount, vignetteAmount })
      )
    }
    if (preset !== 'none' && intensity > 0) {
      const id = preset
      const t = intensity
      filters.push((imageData: ImageData) => applyPresetToImageData(imageData, id, t))
    }
    if (duotoneShadow && duotoneHighlight && duotoneIntensity > 0) {
      const d = { shadow: duotoneShadow, highlight: duotoneHighlight, intensity: duotoneIntensity }
      filters.push((imageData: ImageData) => applyDuotoneToImageData(imageData, d))
    }
    if (tintColor && tintOpacity > 0) {
      const tc = tintColor
      const to = tintOpacity
      filters.push((imageData: ImageData) => applyTintToImageData(imageData, tc, to))
    }
    node.filters(filters)
    node.brightness(bright)
    node.contrast(contrast)
    node.saturation(sat / 100)
    if (filters.length) {
      try {
        node.cache()
      } catch {
        node.clearCache()
      }
    } else {
      node.clearCache()
    }
    node.getLayer()?.batchDraw()
    return () => {
      try {
        node.clearCache()
      } catch {
        /* node already destroyed */
      }
    }
    // size and radius are baked into the filter cache
  }, [image, bright, contrast, sat, warmth, highlights, shadows, blurAmount, vignetteAmount, preset, intensity, duotoneShadow, duotoneHighlight, duotoneIntensity, tintColor, tintOpacity, el.width, el.height, el.radius])

  // v0.18 (Wave 3): validated mask — hostile pastes can't smuggle junk in
  const maskPts = useMemo(() => {
    if (!isMaskShape(el.maskShape) || el.maskShape === 'none') return null
    return maskPolygon(el.maskShape as MaskShape, el.maskSides, el.maskInnerRatio)
  }, [el.maskShape, el.maskSides, el.maskInnerRatio])

  const sh = shadowProps(el)
  const img = (
    <KonvaImage
      // inner node only: the wrapping Group registers via common.ref, and the
      // Transformer must attach to that Group for onTransformEnd to fire
      ref={nodeRef}
      image={image ?? undefined}
      width={el.width}
      height={el.height}
      cornerRadius={maskPts ? 0 : el.radius}
      scaleX={el.flipH ? -1 : 1}
      scaleY={el.flipV ? -1 : 1}
      offsetX={el.flipH ? el.width : 0}
      offsetY={el.flipV ? el.height : 0}
      {...(!maskPts ? sh : {})}
    />
  )

  const borderStroke =
    el.borderWidth && el.borderWidth > 0 && el.borderColor ? (
      <Rect
        x={0}
        y={0}
        width={el.width}
        height={el.height}
        cornerRadius={maskPts ? 0 : el.radius}
        stroke={el.borderColor}
        strokeWidth={el.borderWidth}
        listening={false}
        perfectDrawEnabled={false}
      />
    ) : null

  if (!maskPts) {
    return (
      <Group {...common} clip={undefined}>
        {img}
        {borderStroke}
      </Group>
    )
  }
  const maskFlat = maskPts.flatMap(([px, py]) => [px * el.width, py * el.height])
  return (
    <Group {...common} clip={undefined}>
      {el.shadow?.enabled && (
        <Line points={maskFlat} closed fill="#000000" listening={false} perfectDrawEnabled={false} {...sh} />
      )}
      <Group clipShapeFunc={(ctx) => tracePts(ctx, maskPts, el.width, el.height)}>
        {img}
        {borderStroke}
      </Group>
    </Group>
  )
}

/** v0.11: audio — waveform player card. Pure vector: dark rounded card,
 *  peak bars from the baked-in analysis (so every replica renders it
 *  without the multi-MB file), a play glyph, the name, duration and a
 *  Beat Sync chip when a grid was detected. Playback happens in
 *  preview/present (see preview-stage.tsx), never in the editor canvas. */
function AudioNode({ el, common }: { el: AudioElement; common: Record<string, unknown> }) {
  const peaks = el.peaks && el.peaks.length ? el.peaks : null
  const barCount = peaks ? Math.min(peaks.length, Math.max(24, Math.floor(el.width / 6))) : 48
  const bars: number[] = []
  if (peaks) {
    for (let i = 0; i < barCount; i++) {
      bars.push(peaks[Math.floor((i / barCount) * peaks.length)] ?? 0)
    }
  }
  const barW = 3
  const gap = peaks ? Math.max(1.5, (el.width - 116 - barCount * barW) / Math.max(1, barCount - 1)) : 4
  const midY = el.height / 2

  return (
    <Group {...common} clip={undefined}>
      <Rect width={el.width} height={el.height} cornerRadius={14} fill="#1B1D27" stroke="#FFFFFF22" strokeWidth={1} />
      {/* play glyph */}
      <Path
        x={18}
        y={midY - 13}
        data="M13 0 L26 13 L13 26 Z"
        fill="#02C0CC"
      />
      {/* waveform */}
      {bars.length > 0 ? (
        bars.map((v, i) => {
          const h = Math.max(2, v * (el.height - 34))
          return (
            <Rect
              key={i}
              x={116 + i * (barW + gap)}
              y={midY - h / 2}
              width={barW}
              height={h}
              cornerRadius={1.5}
              fill="#7BE8E1"
              opacity={0.35 + 0.65 * v}
            />
          )
        })
      ) : (
        <Text x={116} y={midY - 8} text="♪" fontSize={20} fill="#7BE8E1" />
      )}
      {/* label + duration */}
      <Text
        x={18}
        y={el.height - 20}
        text={el.name.slice(0, 42)}
        fontSize={11}
        fontFamily="Inter, system-ui, sans-serif"
        fill="#FFFFFF99"
        width={el.width - 36}
        ellipsis
      />
      <Text
        x={el.width - 62}
        y={10}
        text={formatDuration(el.duration)}
        fontSize={11}
        fontFamily="Inter, system-ui, sans-serif"
        fill="#FFFFFF66"
      />
      {el.bpm ? (
        <Group x={el.width - 62} y={el.height - 21}>
          <Rect width={50} height={14} cornerRadius={7} fill="#02C0CC26" />
          <Text x={4} y={2.5} text={`${Math.round(el.bpm)} BPM`} fontSize={9} fontFamily="Inter, system-ui, sans-serif" fill="#02C0CC" />
        </Group>
      ) : null}
    </Group>
  )
}

/** v0.11: video — poster frame + play affordance + duration chip. The
 *  poster is a dataURL captured at upload, so it renders identically on
 *  every replica and in exports. Frame playback runs in preview/present. */
function VideoNode({ el, common }: { el: VideoElement; common: Record<string, unknown> }) {
  const image = useLoadedImage(el.poster)
  const isTrimmed = el.trimStart > 0.05 || el.trimEnd < el.duration - 0.05
  return (
    <Group {...common} clip={undefined}>
      <Rect width={el.width} height={el.height} cornerRadius={12} fill="#101218" />
      <KonvaImage
        image={image ?? undefined}
        x={0}
        y={0}
        width={el.width}
        height={el.height}
        cornerRadius={12}
        crop={undefined}
      />
      {/* play affordance */}
      <Group x={el.width / 2 - 24} y={el.height / 2 - 24} opacity={0.92}>
        <Ellipse radiusX={24} radiusY={24} fill="#000000AA" />
        <Path x={24 - 8} y={24 - 10} data="M0 0 L16 10 L0 20 Z" fill="#FFFFFF" />
      </Group>
      <Text
        x={el.width - 62}
        y={10}
        text={formatDuration(el.duration)}
        fontSize={11}
        fontFamily="Inter, system-ui, sans-serif"
        fill="#FFFFFFCC"
      />
      {isTrimmed && (
        <Group x={12} y={10}>
          <Rect width={44} height={14} cornerRadius={7} fill="#FFB84C26" />
          <Text x={5} y={2.5} text="TRIM" fontSize={9} fontFamily="Inter, system-ui, sans-serif" fill="#FFB84C" />
        </Group>
      )}
    </Group>
  )
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

function ElementNodeImpl({ element: el, interactive, hiding, hideCell, registerNode, onDragMoveNode, onDragEndNode, onDoubleClick, nested }: ElementNodeProps) {
  const customSink = useCanvasSink()
  const getSink = () => {
    if (customSink) return customSink
    const st = useEditorStore.getState()
    return {
      getSelectedIds: () => st.selectedIds,
      setSelection: (ids: string[]) => st.setSelection(ids),
      selectToggle: (id: string) => st.selectToggle(id),
      pushHistory: () => st.pushHistory(),
      updateElementsLive: (ids: string[], patch: Partial<Record<string, unknown>>) => st.updateElementsLive(ids, patch),
      duplicateElementsForAltDrag: (ids: string[]) => st.duplicateElementsForAltDrag(ids),
      hasCopiedStyle: () => Boolean(st.copiedStyle),
      applyCopiedStyleTo: (targetId: string) => { st.applyCopiedStyleTo(targetId) },
    }
  }

  // v0.7 rendering performance: this component no longer subscribes to the
  // editor store. Store actions are read at event time via getState(), and
  // the component is memoized (see bottom of file) — it re-renders only when
  // its own element changes identity. Combined with structural sharing in
  // the store, a keystroke or remote live edit re-renders exactly ONE node
  // instead of the whole canvas.

  // ── shared interaction handlers ────────────────────────────
  const handleClick = (e: KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (!interactive) return
    // Right-click opens context menu without collapsing multi-selection
    if (e.evt && 'button' in e.evt && (e.evt as MouseEvent).button !== 0) return
    e.cancelBubble = true
    const sink = getSink()
    if (sink.hasCopiedStyle?.() && sink.applyCopiedStyleTo) {
      sink.applyCopiedStyleTo(el.id)
      return
    }
    const additive = !!e.evt && 'shiftKey' in e.evt && (e.evt as MouseEvent).shiftKey
    if (additive) {
      sink.selectToggle(el.id)
    } else {
      sink.setSelection([el.id])
    }
  }

  const handleDragStart = (e?: KonvaEventObject<DragEvent>) => {
    if (!interactive) return
    const sink = getSink()
    // Konva's multi-select Transformer fires dragstart on EVERY attached node in the same event tick.
    // Deduplicate by native event object so pushHistory() and Alt+Drag cloning execute ONCE per gesture!
    const nativeEvt = e?.evt ?? null
    if (nativeEvt && nativeEvt === lastGestureStartEvent) {
      return
    }
    lastGestureStartEvent = nativeEvt
    const altPressed = Boolean(nativeEvt && 'altKey' in nativeEvt && (nativeEvt as MouseEvent).altKey)
    if (altPressed && sink.duplicateElementsForAltDrag) {
      // Feature 7: Alt + Drag leaves a fresh clone in place while dragging the element
      const curIds = sink.getSelectedIds()
      const idsToClone = curIds.includes(el.id) ? curIds : [el.id]
      sink.duplicateElementsForAltDrag(idsToClone)
      if (!sink.getSelectedIds().includes(el.id)) sink.setSelection([el.id])
      return
    }
    sink.pushHistory()
    if (!sink.getSelectedIds().includes(el.id)) sink.setSelection([el.id])
  }

  const handleDragMove = (node: Konva.Node) => {
    if (!interactive) return
    // position is applied directly to the node; state is committed on dragEnd
    onDragMoveNode?.(el.id, node)
  }

  const handleDragEnd = (node: Konva.Node) => {
    if (!interactive) return
    const sink = getSink()
    if (el.type === 'group') {
      // bake drag delta into children so ungroup restores the moved positions
      const g = el as GroupElement
      const dx = node.x() - g.x
      const dy = node.y() - g.y
      sink.updateElementsLive([el.id], {
        x: Math.round(node.x()),
        y: Math.round(node.y()),
        children: g.children.map((c) => ({ ...c, x: Math.round(c.x + dx), y: Math.round(c.y + dy) })),
      })
      return
    }
    if (el.type === 'ellipse' || el.type === 'star' || el.type === 'polygon') {
      sink.updateElementsLive([el.id], { x: node.x() - el.width / 2, y: node.y() - el.height / 2 })
    } else if (el.type === 'line') {
      const l = el as LineElement
      sink.updateElementsLive([el.id], {
        x: node.x(),
        y: node.y(),
        ...(l.startBinding ? { startBinding: null } : {}),
        ...(l.endBinding ? { endBinding: null } : {}),
      })
    } else {
      sink.updateElementsLive([el.id], { x: node.x(), y: node.y() })
    }
  }

  const handleTransformStart = (e?: KonvaEventObject<Event>) => {
    if (!interactive) return
    const nativeEvt = e?.evt ?? null
    if (nativeEvt && nativeEvt === lastTransformStartEvent) {
      return
    }
    lastTransformStartEvent = nativeEvt
    const sink = getSink()
    sink.pushHistory()
    if (!sink.getSelectedIds().includes(el.id)) sink.setSelection([el.id])
  }

  /** Live 60fps interactive reflow & proportional font scaling while dragging handles */
  const handleTransform = (node: Konva.Node) => {
    if (!interactive) return
    const sx = Math.abs(node.scaleX())
    const sy = Math.abs(node.scaleY())
    if (Math.abs(sx - 1) < 0.001 && Math.abs(sy - 1) < 0.001) return

    if (el.type === 'text') {
      const sideOnly = Math.abs(sy - 1) < 0.005
      if (node instanceof Konva.Text) {
        const nextW = Math.max(24, node.width() * sx)
        node.scaleX(1)
        node.scaleY(1)
        node.width(nextW)
        if (!sideOnly) {
          const nextFs = Math.max(6, Math.min(400, node.fontSize() * sy))
          node.fontSize(nextFs)
        }
        node.getLayer()?.batchDraw()
        return
      }
      // Rich-text / list / background-effect TextElement (rendered as a Konva.Group)
      const t = el as TextElement
      const nextW = Math.max(24, t.width * sx)
      node.scaleX(1)
      node.scaleY(1)
      const livePatch: Record<string, number> = { width: nextW, x: node.x(), y: node.y() }
      if (!sideOnly) {
        livePatch.fontSize = Math.max(6, Math.min(400, Math.round(t.fontSize * sy * 10) / 10))
      }
      getSink().updateElementsLive([el.id], livePatch)
      return
    }

    // Labeled shapes (Group containing shape + centered Konva.Text): keep label crisp & reflowed live
    if (
      (el.type === 'rect' || el.type === 'ellipse') &&
      (el as ShapeElement).text &&
      node instanceof Konva.Group
    ) {
      const nextW = Math.max(24, node.width() * sx)
      const nextH = Math.max(24, node.height() * sy)
      node.scaleX(1)
      node.scaleY(1)
      node.width(nextW)
      node.height(nextH)
      const isEll = el.type === 'ellipse'
      if (isEll) {
        node.offsetX(nextW / 2)
        node.offsetY(nextH / 2)
      }
      const shapeChild = node.children[0]
      if (shapeChild instanceof Konva.Rect) {
        shapeChild.width(nextW)
        shapeChild.height(nextH)
      } else if (shapeChild instanceof Konva.Ellipse) {
        shapeChild.x(nextW / 2)
        shapeChild.y(nextH / 2)
        shapeChild.radiusX(nextW / 2)
        shapeChild.radiusY(nextH / 2)
      }
      const textChild = node.children[1]
      if (textChild instanceof Konva.Text) {
        const pad = Math.max(8, Math.min(nextW, nextH) * 0.08)
        textChild.x(pad)
        textChild.y(pad)
        textChild.width(Math.max(12, nextW - pad * 2))
        textChild.height(Math.max(12, nextH - pad * 2))
      }
      node.getLayer()?.batchDraw()
    }
  }

  const handleTransformEnd = (node: Konva.Node) => {
    if (!interactive) return
    const sink = getSink()
    const rawSx = node.scaleX()
    const rawSy = node.scaleY()
    const sx = Math.abs(rawSx)
    const sy = Math.abs(rawSy)
    // image flips live on the inner KonvaImage, never on this node
    node.scaleX(1)
    node.scaleY(1)

    if (el.type === 'group') {
      // bake scale into children (children use page coords relative to group origin).
      // NOTE: children keep their own rotation — they render inside the rotated
      // Konva group, so adding node.rotation() here would double-rotate them.
      const g = el as GroupElement
      const dx = node.x() - g.x
      const dy = node.y() - g.y
      const children = g.children.map((c) => ({
        ...c,
        x: Math.round(g.x + dx + (c.x - g.x) * sx),
        y: Math.round(g.y + dy + (c.y - g.y) * sy),
        width: Math.max(4, c.width * sx),
        height: Math.max(4, c.height * sy),
        ...(c.type === 'line' && typeof c.dx === 'number' && typeof c.dy === 'number'
          ? {
              dx: Math.round(c.dx * sx),
              dy: Math.round(c.dy * sy),
              ...(c.curveOffset !== undefined ? { curveOffset: Math.round(c.curveOffset * Math.sqrt(sx * sy)) } : {}),
            }
          : {}),
      }))
      sink.updateElementsLive([el.id], {
        children,
        x: Math.round(node.x()),
        y: Math.round(node.y()),
        width: Math.max(8, g.width * sx),
        height: Math.max(8, g.height * sy),
        rotation: node.rotation(),
      })
      return
    }

    const patch: Record<string, number> = {}

    if (el.type === 'stroke') {
      // bake the scale into the point list (points are relative to x/y)
      const s = el as StrokeElement
      const scaled = s.points.map((v, i) => (i % 2 === 0 ? v * sx : v * sy))
      sink.updateElementsLive([el.id], {
        points: scaled,
        strokeWidth: Math.max(1, s.strokeWidth * (sx + sy) / 2),
        rotation: node.rotation(),
        x: node.x(),
        y: node.y(),
      })
      return
    } else if (isLine(el)) {
      if (isSmartConnector(el)) {
        const rawDx = (el.dx ?? 0) * sx
        const rawDy = (el.dy ?? 0) * sy
        const rotRad = (node.rotation() * Math.PI) / 180
        const cos = Math.cos(rotRad)
        const sin = Math.sin(rotRad)
        const nextDx = rawDx * cos - rawDy * sin
        const nextDy = rawDx * sin + rawDy * cos
        node.rotation(0)
        sink.updateElementsLive([el.id], {
          x: node.x(),
          y: node.y(),
          dx: nextDx,
          dy: nextDy,
          width: Math.max(12, Math.abs(nextDx)),
          height: Math.max(12, Math.abs(nextDy)),
          rotation: 0,
          ...(el.curveOffset !== undefined ? { curveOffset: el.curveOffset * Math.sqrt(sx * sy) } : {}),
          ...(el.startBinding ? { startBinding: null } : {}),
          ...(el.endBinding ? { endBinding: null } : {}),
        })
        return
      }
      patch.width = Math.max(12, el.width * sx)
      patch.x = node.x()
      patch.y = node.y()
    } else if (el.type === 'text') {
      const t = el as TextElement
      if (node instanceof Konva.Text) {
        // node.width() and node.fontSize() were already updated live during handleTransform
        const finalW = Math.max(24, node.width() * sx)
        const finalFs = Math.max(6, Math.min(400, Math.round(node.fontSize() * sy * 10) / 10))
        node.width(finalW)
        node.fontSize(finalFs)
        patch.width = finalW
        patch.fontSize = finalFs
        patch.height = node.height()
      } else {
        patch.width = Math.max(24, el.width * sx)
        if (Math.abs(sy - 1) > 0.01) patch.fontSize = Math.max(6, Math.min(400, Math.round(t.fontSize * sy * 10) / 10))
        patch.height = node.height() * sy
      }
      patch.x = node.x()
      patch.y = node.y()
    } else if (el.type === 'sticker') {
      const s = el as StickerElement
      patch.fontSize = Math.max(8, s.fontSize * sy)
      patch.width = Math.max(8, el.width * sx)
      patch.height = Math.max(8, el.height * sy)
      patch.x = node.x()
      patch.y = node.y()
    } else if (el.type === 'image') {
      // Universal CorelDRAW drag-across mirror + resize for all images
      const im = el as ImageElement
      const norm = normalizeFlippedTransformBox({
        x: node.x(),
        y: node.y(),
        width: el.width,
        height: el.height,
        rawScaleX: rawSx,
        rawScaleY: rawSy,
        rotationDeg: node.rotation(),
      })
      sink.updateElementsLive([el.id], {
        x: norm.x,
        y: norm.y,
        width: norm.width,
        height: norm.height,
        rotation: node.rotation(),
        ...(norm.flippedH ? { flipH: !im.flipH } : {}),
        ...(norm.flippedV ? { flipV: !im.flipV } : {}),
      })
      return
    } else {
      // rect / ellipse / triangle / path / star / polygon / frame / chart / table
      const baseW = (el.type === 'rect' || el.type === 'ellipse') && (el as ShapeElement).text && node instanceof Konva.Group ? node.width() : el.width
      const baseH = (el.type === 'rect' || el.type === 'ellipse') && (el as ShapeElement).text && node instanceof Konva.Group ? node.height() : el.height
      const newW = Math.max(4, baseW * sx)
      const newH = Math.max(4, baseH * sy)
      // line icons keep their weight relative to their size; borders stay fixed
      if (el.type === 'path' && (el as ShapeElement).fill === 'transparent') {
        patch.strokeWidth = (el as ShapeElement).strokeWidth * Math.sqrt(sx * sy)
      }
      patch.width = newW
      patch.height = newH
      const centered = el.type === 'ellipse' || el.type === 'star' || el.type === 'polygon'
      if (centered) {
        patch.x = node.x() - newW / 2
        patch.y = node.y() - newH / 2
      } else if (rawSx < 0 || rawSy < 0) {
        const norm = normalizeFlippedTransformBox({
          x: node.x(),
          y: node.y(),
          width: baseW,
          height: baseH,
          rawScaleX: rawSx,
          rawScaleY: rawSy,
          rotationDeg: node.rotation(),
        })
        patch.x = norm.x
        patch.y = norm.y
      } else {
        patch.x = node.x()
        patch.y = node.y()
      }
      // If a PowerClip shape itself is dragged across to mirror, mirror its clipped image too!
      if (isPowerClipShape(el) && el.imageFill?.src && (rawSx < 0 || rawSy < 0)) {
        sink.updateElementsLive([el.id], {
          ...patch,
          rotation: node.rotation(),
          imageFill: {
            ...el.imageFill,
            flipH: rawSx < 0 ? !el.imageFill.flipH : Boolean(el.imageFill.flipH),
            flipV: rawSy < 0 ? !el.imageFill.flipV : Boolean(el.imageFill.flipV),
          },
        })
        return
      }
    }
    patch.rotation = node.rotation()
    sink.updateElementsLive([el.id], patch)
  }

  // stable node ref (avoids re-register churn on every render)
  const setNodeRef = useCallback(
    (node: Konva.Node | null) => registerNode?.(el.id, node),
    [registerNode, el.id]
  )

  const common = {
    id: el.id,
    name: 'cv-element',
    x: el.x,
    y: el.y,
    rotation: el.rotation,
    opacity: el.opacity,
    visible: el.visible && !hiding,
    globalCompositeOperation: el.blendMode ?? 'source-over',
    draggable: interactive && !el.locked,
    // v0.7: skip Konva's "perfect draw" hit-canvas pass — big win while
    // dragging/transforming, no visible change for our node types.
    perfectDrawEnabled: false,
    onClick: handleClick,
    onTap: handleClick,
    onDragStart: (e: KonvaEventObject<DragEvent>) => handleDragStart(e),
    onDragMove: (e: KonvaEventObject<DragEvent>) => handleDragMove(e.target),
    onDragEnd: (e: KonvaEventObject<DragEvent>) => {
      handleDragEnd(e.target)
      onDragEndNode?.(el.id)
    },
    onTransformStart: handleTransformStart,
    onTransform: (e: KonvaEventObject<Event>) => handleTransform(e.target),
    onTransformEnd: (e: KonvaEventObject<Event>) => handleTransformEnd(e.target),
    onDblClick: () => interactive && onDoubleClick?.(el.id),
    onDblTap: () => interactive && onDoubleClick?.(el.id),
    ref: setNodeRef,
    ...shadowProps(el),
  }

  const { curve = 0 } = el as TextElement
  if (el.type === 'text' && curve !== 0) {
    // v0.6: curved text (single-line arc — effects fall back to plain fill)
    const t = el as TextElement
    return <CurvedTextNode t={t} common={common} />
  }

  switch (el.type) {
    case 'text': {
      const t = el as TextElement
      const effect = t.effect && t.effect !== 'none' ? textEffectProps(t) : {}
      const rendered = t.uppercase ? t.text.toUpperCase() : t.text
      // v0.18 (Wave 3): list text renders through the shared list
      // layout (flat — rich spans keep their own path, like curved text)
      if (isListText(t)) {
        return <ListTextNode t={t} common={common} effect={effect} />
      }
      // v0.15 (R1): rich text — spans render through the shared layout;
      // curved text and the splice ghost-copies effect stay on the flat
      // path (single-style by design, documented in README · R1)
      const richSpans = (t.curve ?? 0) === 0 && t.effect !== 'splice' ? normalizeSpans(t.spans, t.text) : null
      if (richSpans) {
        return <RichTextNode t={t} spans={richSpans} common={common} effect={effect} />
      }
      // v0.18 (Wave 3): auto-fit — the effective size is derived at render
      // (lib/text-fit.ts); the authored fontSize is never mutated
      const effSize = effectiveFontSize(t)
      // v0.18 (Wave 3): rtl mirrors the default alignment (centre stays)
      const rtl = t.direction === 'rtl'
      const alignAttr =
        t.align === 'center' ? 'center' : t.align === 'justify' ? 'left' : rtl ? (t.align === 'left' ? 'right' : 'left') : t.align
      // gradient fill (skipped for effects that own the fill, e.g. Hollow)
      const textGrad: GradientFill | null | undefined = t.fillGradient
      const gradProps =
        textGrad && (!t.effect || ['none', 'shadow', 'lift', 'echo', 'splice'].includes(t.effect))
          ? elementGradientProps(textGrad, t.width, Math.max(t.height, t.fontSize * t.lineHeight), 'corner')
          : {}

      if (t.effect === 'background') {
        // canva "Background" effect: solid block behind the text with customizable spread & roundness
        const bg = t.effectBackground ?? '#EFEFEF'
        const spread = typeof t.effectSpread === 'number' ? Math.round((t.effectSpread / 100) * Math.max(16, effSize * 0.6)) : 4
        const roundness =
          typeof t.effectRoundness === 'number'
            ? Math.round((t.effectRoundness / 100) * Math.max(12, (effSize * t.lineHeight) / 2))
            : Math.min(8, effSize * 0.2)
        const h = Math.max(t.height, effSize * t.lineHeight + 8)
        return (
          <Group {...common} width={t.width} height={h}>
            <Rect
              x={-spread}
              y={-spread / 2}
              width={t.width + spread * 2}
              height={h + spread}
              fill={bg}
              cornerRadius={roundness}
            />
            <Text
              text={rendered}
              fontSize={effSize}
              fontFamily={t.fontFamily}
              fontStyle={`${t.italic ? 'italic ' : ''}${t.bold ? 'bold' : 'normal'}`}
              textDecoration={[t.underline ? 'underline' : '', t.strike ? 'line-through' : ''].filter(Boolean).join(' ')}
              fill={t.fill}
              align={alignAttr}
              width={t.width}
              lineHeight={t.lineHeight}
              letterSpacing={t.letterSpacing}
              wrap="word"
              perfectDrawEnabled={false}
              ref={() => undefined}
            />
          </Group>
        )
      }

      if (t.effect === 'splice') {
        // canva "Splice": sliced look — ghost copies with customizable color, offset & direction
        const ghostColor = withAlpha(t.effectColor || t.fill, 0.35)
        const off =
          typeof t.effectOffset === 'number'
            ? Math.max(1, Math.round((t.effectOffset / 50) * Math.max(3, effSize * 0.09)))
            : Math.max(3, effSize * 0.09)
        const rad = ((t.effectDirection ?? 90) * Math.PI) / 180
        const dx = Math.round(Math.cos(rad) * off)
        const dy = Math.round(Math.sin(rad) * off)
        const textDec = [t.underline ? 'underline' : '', t.strike ? 'line-through' : ''].filter(Boolean).join(' ')
        const h = Math.max(t.height, effSize * t.lineHeight)
        return (
          <Group {...common} width={t.width} height={h}>
            <Text text={rendered} fontSize={effSize} fontFamily={t.fontFamily} fontStyle={`${t.italic ? 'italic ' : ''}${t.bold ? 'bold' : 'normal'}`} textDecoration={textDec} fill={ghostColor} align={alignAttr} width={t.width} lineHeight={t.lineHeight} letterSpacing={t.letterSpacing} wrap="word" x={-dx} y={-dy} perfectDrawEnabled={false} />
            <Text text={rendered} fontSize={effSize} fontFamily={t.fontFamily} fontStyle={`${t.italic ? 'italic ' : ''}${t.bold ? 'bold' : 'normal'}`} textDecoration={textDec} fill={ghostColor} align={alignAttr} width={t.width} lineHeight={t.lineHeight} letterSpacing={t.letterSpacing} wrap="word" x={dx} y={dy} perfectDrawEnabled={false} />
            <Text {...gradProps} text={rendered} fontSize={effSize} fontFamily={t.fontFamily} fontStyle={`${t.italic ? 'italic ' : ''}${t.bold ? 'bold' : 'normal'}`} textDecoration={textDec} fill={Object.keys(gradProps).length ? undefined : t.fill} align={alignAttr} width={t.width} lineHeight={t.lineHeight} letterSpacing={t.letterSpacing} wrap="word" perfectDrawEnabled={false} />
          </Group>
        )
      }

      return (
        <Text
          {...common}
          {...effect}
          {...gradProps}
          text={rendered}
          fontSize={effSize}
          fontFamily={t.fontFamily}
          fontStyle={`${t.italic ? 'italic ' : ''}${t.bold ? 'bold' : 'normal'}`}
          textDecoration={[t.underline ? 'underline' : '', t.strike ? 'line-through' : ''].filter(Boolean).join(' ')}
          fill={t.effect === 'hollow' ? 'transparent' : Object.keys(gradProps).length ? undefined : t.fill}
          align={alignAttr}
          width={t.width}
          lineHeight={t.lineHeight}
          letterSpacing={t.letterSpacing}
          wrap="word"
          perfectDrawEnabled={false}
        />
      )
    }

    case 'rect': {
      const s = el as ShapeElement
      const grad = s.fillGradient ? elementGradientProps(s.fillGradient, s.width, s.height, 'corner') : {}
      const dash = strokeDashArray(s.strokeDash, s.strokeWidth)
      if (s.imageFill?.src) {
        return <ShapePowerClipNode s={s} common={common} hiding={hiding} dash={dash} />
      }
      const effCornerRadius = s.cornerRadii ?? s.cornerRadius
      if (s.text) {
        return (
          <Group {...common} visible={el.visible} width={s.width} height={s.height}>
            <Rect width={s.width} height={s.height} {...grad} {...shadowProps(s)} fill={s.fillGradient ? undefined : s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} dash={dash} cornerRadius={effCornerRadius} perfectDrawEnabled={false} />
            {shapeLabelNode(s, hiding)}
          </Group>
        )
      }
      return <Rect {...common} visible={el.visible} width={s.width} height={s.height} {...grad} fill={s.fillGradient ? undefined : s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} dash={dash} cornerRadius={effCornerRadius} />
    }

    case 'ellipse': {
      const s = el as ShapeElement
      const grad = s.fillGradient ? elementGradientProps(s.fillGradient, s.width, s.height, 'center') : {}
      const dash = strokeDashArray(s.strokeDash, s.strokeWidth)
      if (s.imageFill?.src) {
        return <ShapePowerClipNode s={s} common={common} hiding={hiding} dash={dash} />
      }
      if (s.text) {
        return (
          <Group {...common} visible={el.visible} x={s.x + s.width / 2} y={s.y + s.height / 2} offsetX={s.width / 2} offsetY={s.height / 2} width={s.width} height={s.height}>
            <Ellipse x={s.width / 2} y={s.height / 2} radiusX={s.width / 2} radiusY={s.height / 2} {...grad} {...shadowProps(s)} fill={s.fillGradient ? undefined : s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} dash={dash} perfectDrawEnabled={false} />
            {shapeLabelNode(s, hiding)}
          </Group>
        )
      }
      return <Ellipse {...common} visible={el.visible} x={s.x + s.width / 2} y={s.y + s.height / 2} radiusX={s.width / 2} radiusY={s.height / 2} {...grad} fill={s.fillGradient ? undefined : s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} dash={dash} />
    }

    case 'triangle': {
      const s = el as ShapeElement
      const grad = s.fillGradient ? elementGradientProps(s.fillGradient, s.width, s.height, 'corner') : {}
      const dash = strokeDashArray(s.strokeDash, s.strokeWidth)
      if (s.imageFill?.src) {
        return <ShapePowerClipNode s={s} common={common} hiding={hiding} dash={dash} />
      }
      if (s.text) {
        return (
          <Group {...common} visible={el.visible} width={s.width} height={s.height}>
            <Line points={[0, s.height, s.width / 2, 0, s.width, s.height]} closed {...grad} {...shadowProps(s)} fill={s.fillGradient ? undefined : s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} dash={dash} perfectDrawEnabled={false} />
            {shapeLabelNode(s, hiding)}
          </Group>
        )
      }
      return <Line {...common} visible={el.visible} points={[0, s.height, s.width / 2, 0, s.width, s.height]} closed {...grad} fill={s.fillGradient ? undefined : s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} dash={dash} />
    }

    case 'star': {
      const s = el as ShapeElement
      const grad = s.fillGradient ? elementGradientProps(s.fillGradient, s.width, s.height, 'center') : {}
      const dash = strokeDashArray(s.strokeDash, s.strokeWidth)
      if (s.imageFill?.src) {
        return <ShapePowerClipNode s={s} common={common} hiding={hiding} dash={dash} />
      }
      const pts = stretchPts(starPointsEx(s.numPoints ?? 5, s.innerRatio), 0, 0, s.width, s.height)
      if (s.text) {
        return (
          <Group {...common} visible={el.visible} x={s.x + s.width / 2} y={s.y + s.height / 2} offsetX={s.width / 2} offsetY={s.height / 2} width={s.width} height={s.height}>
            <Line x={s.width / 2} y={s.height / 2} points={pts.flatMap(([px, py]): number[] => [px - s.width / 2, py - s.height / 2])} closed {...grad} {...shadowProps(s)} fill={s.fillGradient ? undefined : s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} dash={dash} perfectDrawEnabled={false} />
            {shapeLabelNode(s, hiding)}
          </Group>
        )
      }
      return (
        <Line
          {...common}
          visible={el.visible}
          x={s.x + s.width / 2}
          y={s.y + s.height / 2}
          points={pts.flatMap(([px, py]): number[] => [px - s.width / 2, py - s.height / 2])}
          closed
          {...grad}
          fill={s.fillGradient ? undefined : s.fill}
          stroke={s.stroke}
          strokeWidth={s.strokeWidth}
          dash={dash}
        />
      )
    }

    case 'polygon': {
      const s = el as ShapeElement
      const grad = s.fillGradient ? elementGradientProps(s.fillGradient, s.width, s.height, 'center') : {}
      const dash = strokeDashArray(s.strokeDash, s.strokeWidth)
      if (s.imageFill?.src) {
        return <ShapePowerClipNode s={s} common={common} hiding={hiding} dash={dash} />
      }
      const pts = stretchPts(polygonPoints(s.sides ?? 6), 0, 0, s.width, s.height)
      if (s.text) {
        return (
          <Group {...common} visible={el.visible} x={s.x + s.width / 2} y={s.y + s.height / 2} offsetX={s.width / 2} offsetY={s.height / 2} width={s.width} height={s.height}>
            <Line x={s.width / 2} y={s.height / 2} points={pts.flatMap(([px, py]): number[] => [px - s.width / 2, py - s.height / 2])} closed {...grad} {...shadowProps(s)} fill={s.fillGradient ? undefined : s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} dash={dash} perfectDrawEnabled={false} />
            {shapeLabelNode(s, hiding)}
          </Group>
        )
      }
      return (
        <Line
          {...common}
          visible={el.visible}
          x={s.x + s.width / 2}
          y={s.y + s.height / 2}
          points={pts.flatMap(([px, py]): number[] => [px - s.width / 2, py - s.height / 2])}
          closed
          {...grad}
          fill={s.fillGradient ? undefined : s.fill}
          stroke={s.stroke}
          strokeWidth={s.strokeWidth}
          dash={dash}
        />
      )
    }

    case 'path': {
      const s = el as ShapeElement
      const grad = s.fillGradient ? elementGradientProps(s.fillGradient, s.width, s.height, 'corner') : {}
      const dash = strokeDashArray(s.strokeDash, s.strokeWidth)
      if (s.imageFill?.src) {
        return <ShapePowerClipNode s={s} common={common} hiding={hiding} dash={dash} />
      }
      return <Path {...common} data={transformPathDataToPixels(s.pathData ?? '', 0, 0, s.width / 100, s.height / 100)} {...grad} fill={s.fillGradient ? undefined : s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} dash={dash} lineCap="round" lineJoin="round" />
    }

    case 'line': {
      const l = el as LineElement
      const geom = resolveConnectorGeometry(l)
      const endX = geom.points[geom.points.length - 2] ?? 0
      const endY = geom.points[geom.points.length - 1] ?? 0
      const startCapPrim = capGeometry(0, 0, geom.startAngle + Math.PI, l.strokeWidth, geom.startCap)
      const endCapPrim = capGeometry(endX, endY, geom.endAngle, l.strokeWidth, geom.endCap)
      const labelSize = l.labelSize ?? 16
      const labelW = l.label ? Math.max(44, l.label.length * labelSize * 0.68 + 16) : 0
      const labelH = labelSize + 10
      return (
        <Group {...common} visible={el.visible} x={l.x} y={l.y} rotation={geom.isSmart ? 0 : l.rotation}>
          <Line
            points={geom.points}
            stroke={l.stroke}
            strokeWidth={l.strokeWidth}
            lineCap="round"
            lineJoin="round"
            dash={geom.dashArray}
            hitStrokeWidth={Math.max(16, l.strokeWidth + 8)}
            perfectDrawEnabled={false}
          />
          <ConnectorCap cap={startCapPrim} stroke={l.stroke} strokeWidth={l.strokeWidth} />
          <ConnectorCap cap={endCapPrim} stroke={l.stroke} strokeWidth={l.strokeWidth} />
          {l.label && !hiding && (
            <Group x={geom.mid.x - labelW / 2} y={geom.mid.y - labelH / 2} listening={false}>
              <Rect width={labelW} height={labelH} fill="#FFFFFF" cornerRadius={4} opacity={0.92} perfectDrawEnabled={false} />
              <Text width={labelW} height={labelH} text={l.label} fontSize={labelSize} fontFamily="Poppins" fontStyle="bold" fill={l.labelColor ?? l.stroke} align="center" verticalAlign="middle" perfectDrawEnabled={false} />
            </Group>
          )}
        </Group>
      )
    }

    case 'stroke': {
      const s = el as StrokeElement
      return (
        <Line
          {...common}
          points={s.points}
          stroke={s.stroke}
          strokeWidth={s.strokeWidth}
          lineCap={s.lineCap ?? 'round'}
          lineJoin="round"
          tension={0.25}
          hitStrokeWidth={Math.max(14, s.strokeWidth)}
        />
      )
    }

    case 'image': {
      const im = el as ImageElement
      return <ImageNode el={im} common={common} />
    }

    case 'audio': {
      const au = el as AudioElement
      return <AudioNode el={au} common={common} />
    }

    case 'video': {
      const vd = el as VideoElement
      return <VideoNode el={vd} common={common} />
    }

    case 'table': {
      const tb = el as TableElement
      return (
        <TableNode
          el={tb}
          common={common}
          interactive={interactive}
          onCellDoubleClick={(cell) => interactive && onDoubleClick?.(el.id, cell)}
          hideCell={hideCell ?? null}
        />
      )
    }

    case 'frame': {
      const fr = el as FrameElement
      return <FrameNode el={fr} common={common} />
    }

    case 'embed': {
      const em = el as EmbedElement
      return <EmbedNode el={em} common={common} />
    }

    // v0.14 (D7): data-bound chart — geometry from lib/chart-geometry.ts
    case 'chart': {
      const ch = el as ChartElement
      return <ChartNode el={ch} common={common} />
    }

    // v0.13 (P4): plugin-owned elements — pixels delegated to the
    // plugin's registered renderer via the cache; every failure
    // state degrades to a placeholder card, never data loss
    case 'plugin': {
      const pl = el as PluginElement
      return <PluginNode el={pl} common={common} />
    }

    case 'sticker': {
      const sk = el as StickerElement
      // v0.22: authored vector stickers draw as a cached bitmap
      // (data-URL SVG → useLoadedImage — the photo pipeline); emoji
      // stickers stay on the text path below
      if (sk.svg) return <StickerVectorNode el={sk} common={common} />
      return <Text {...common} text={sk.char} fontSize={sk.fontSize} fontFamily="'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif" width={sk.width} height={sk.height} align="center" />
    }

    case 'group': {
      const g = el as GroupElement
      return (
        <Group {...common} clip={undefined}>
          {g.children
            .filter((c) => c.visible)
            .map((c) => (
              <ElementNode
                key={c.id}
                element={{
                  ...c,
                  x: c.x - g.x,
                  y: c.y - g.y,
                  ...(g.shadow?.enabled && !c.shadow?.enabled ? { shadow: g.shadow } : {}),
                } as AnyElement}
                interactive={false}
                nested
              />
            ))}
        </Group>
      )
    }

    default: {
      // exhaustive: every ElementType is handled above
      return null
    }
  }
}

/**
 * v0.7 rendering performance: memoized canvas element node. With structural
 * sharing in the editor store, untouched elements keep referential identity,
 * so a mutation re-renders only the nodes whose elements actually changed.
 */
export const ElementNode = memo(ElementNodeImpl)

/** non-interactive renderer used inside thumbnails / previews */
export const PreviewElements = memo(function PreviewElements({ elements }: { elements: AnyElement[] }) {
  const reg = useCallback(() => undefined, [])
  return (
    <Group listening={false}>
      {elements.map((el) => (
        // wrapper the playback animates; React never sets its attributes
        <Group key={el.id} id={`anim-${el.id}`}>
          <ElementNode element={el} interactive={false} registerNode={reg} />
        </Group>
      ))}
    </Group>
  )
})
