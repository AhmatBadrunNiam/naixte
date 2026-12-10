import {
  createImageElement,
  createLineElement,
  createShapeElement,
  createTextElement,
  type AnyElement,
  type ShadowConfig,
} from '@/lib/types'

const NO_SHADOW: ShadowConfig = { enabled: false, color: '#000000', blur: 0, offsetX: 0, offsetY: 0 }

export interface StyledTableCellInput {
  text: string
  color?: string
  fill?: string
  bold?: boolean
  align?: 'left' | 'center' | 'right'
  mono?: boolean
  fontSize?: number
}

export type StyledTableRowInput =
  | (string | StyledTableCellInput)[]
  | { cells: (string | StyledTableCellInput)[]; isTotal?: boolean; height?: number }

export interface StyledTableSpec {
  name?: string
  x: number
  y: number
  width: number
  height?: number
  headers: string[]
  rows: StyledTableRowInput[]
  colWidths?: number[]
  colAligns?: ('left' | 'center' | 'right')[]
  headerFill?: string
  headerTextColor?: string
  rowHeight?: number
  headerHeight?: number
  fontSize?: number
}

function normalizeColWidths(raw: number[] | undefined, cols: number, totalW: number): number[] {
  if (!raw || raw.length !== cols) {
    return Array.from({ length: cols }, () => Math.floor(totalW / cols))
  }
  const clean = raw.map((v) => (Number.isFinite(v) && v > 0 ? v : 0))
  const sum = clean.reduce((a, b) => a + b, 0)
  if (sum <= 0) return Array.from({ length: cols }, () => Math.floor(totalW / cols))
  // Auto-detect normalized fractional ratios (e.g. [0.28, 0.16, 0.34, 0.22])
  if (sum <= 1.05 && clean.every((v) => v <= 1)) {
    return clean.map((v) => Math.max(40, Math.round((v / sum) * totalW)))
  }
  return clean.map((v) => Math.max(24, Math.round(v)))
}

/**
 * Builds an executive McKinsey-grade styled table with custom column widths,
 * per-column alignments, alternating row bands, highlighted total rows, and
 * per-cell semantic red/green fills & text colors (all native editable shapes & text).
 */
export function buildStyledTableElements(spec: StyledTableSpec): { elements: AnyElement[]; height: number } {
  const headers = spec.headers.length ? spec.headers : ['Col 1', 'Col 2']
  const cols = headers.length
  const totalW = Math.max(200, Math.round(spec.width))
  const colWidths = normalizeColWidths(spec.colWidths, cols, totalW)
  const actualW = colWidths.reduce((a, b) => a + b, 0)
  const colAligns = spec.colAligns ?? []
  const headerFill = spec.headerFill || '#0F2942'
  const headerTextColor = spec.headerTextColor || '#FFFFFF'
  const headerH = Math.max(40, Math.round(spec.headerHeight ?? 58))
  const rowCount = Math.max(1, spec.rows.length)
  const computedRowH =
    spec.rowHeight !== undefined
      ? spec.rowHeight
      : spec.height && spec.height > headerH + rowCount * 36
        ? Math.floor((spec.height - headerH) / rowCount)
        : 72
  const defaultRowH = Math.max(40, Math.round(computedRowH))
  const fontSize = Math.max(11, Math.round(spec.fontSize ?? 18))
  const prefix = spec.name || 'stbl'

  const elements: AnyElement[] = []

  // Header band
  elements.push(
    createShapeElement('rect', {
      name: `${prefix}-hdr-bg`,
      x: spec.x,
      y: spec.y,
      width: actualW,
      height: headerH,
      fill: headerFill,
      stroke: 'transparent',
      strokeWidth: 0,
      shadow: NO_SHADOW,
    })
  )

  let cx = spec.x
  for (let c = 0; c < cols; c++) {
    elements.push(
      createTextElement({
        name: `${prefix}-hdr-${c}`,
        x: cx + 14,
        y: spec.y + Math.max(6, Math.round((headerH - fontSize * 1.25) / 2)),
        width: Math.max(24, colWidths[c] - 28),
        height: Math.max(20, headerH - 12),
        text: String(headers[c] ?? ''),
        fontFamily: 'Inter',
        fontSize: Math.max(11, fontSize - 1),
        bold: true,
        fill: headerTextColor,
        align: colAligns[c] || 'left',
        autoFit: false,
        shadow: NO_SHADOW,
      })
    )
    cx += colWidths[c]
  }

  let curY = spec.y + headerH
  for (let r = 0; r < spec.rows.length; r++) {
    const rawRow = spec.rows[r]
    const cells = Array.isArray(rawRow) ? rawRow : rawRow.cells ?? []
    const isTotal = !Array.isArray(rawRow) && Boolean(rawRow.isTotal)
    const rowH = !Array.isArray(rawRow) && rawRow.height ? Math.max(36, Math.round(rawRow.height)) : defaultRowH
    const rowBg = isTotal ? '#EFF6FF' : r % 2 === 1 ? '#F8FAFC' : '#FFFFFF'

    elements.push(
      createShapeElement('rect', {
        name: `${prefix}-rbg-${r}`,
        x: spec.x,
        y: curY,
        width: actualW,
        height: rowH,
        fill: rowBg,
        stroke: 'transparent',
        strokeWidth: 0,
        shadow: NO_SHADOW,
      }),
      createLineElement({
        name: `${prefix}-rdiv-${r}`,
        x: spec.x,
        y: curY + rowH,
        width: actualW,
        height: 0,
        stroke: isTotal ? headerFill : '#E5E7EB',
        strokeWidth: isTotal ? 2 : 1,
        shadow: NO_SHADOW,
      })
    )

    let rcx = spec.x
    for (let c = 0; c < cols; c++) {
      const rawCell = cells[c]
      const cell: StyledTableCellInput =
        typeof rawCell === 'string'
          ? { text: rawCell }
          : rawCell && typeof rawCell === 'object'
            ? rawCell
            : { text: '' }
      const fs = cell.fontSize ?? fontSize
      if (cell.fill) {
        elements.push(
          createShapeElement('rect', {
            name: `${prefix}-cbg-${r}-${c}`,
            x: rcx + 4,
            y: curY + 4,
            width: Math.max(16, colWidths[c] - 8),
            height: Math.max(20, rowH - 8),
            fill: cell.fill,
            stroke: 'transparent',
            strokeWidth: 0,
            cornerRadius: 8,
            shadow: NO_SHADOW,
          })
        )
      }
      elements.push(
        createTextElement({
          name: `${prefix}-c-${r}-${c}`,
          x: rcx + 14,
          y: curY + Math.max(8, Math.round((rowH - fs * 1.4) / 2)),
          width: Math.max(24, colWidths[c] - 28),
          height: Math.max(20, rowH - 16),
          text: String(cell.text ?? ''),
          fontFamily: cell.mono ? 'JetBrains Mono' : 'Inter',
          fontSize: fs,
          bold: cell.bold ?? (c === 0 || isTotal),
          lineHeight: 1.3,
          fill: cell.color || (c === 0 || isTotal ? '#111827' : '#374151'),
          align: cell.align || colAligns[c] || 'left',
          autoFit: false,
          shadow: NO_SHADOW,
        })
      )
      rcx += colWidths[c]
    }
    curY += rowH
  }

  return { elements, height: curY - spec.y }
}

export interface ExecutiveLineSeries {
  name: string
  values: number[]
  color?: string
  dashed?: boolean
  startLabel?: string
  endLabel?: string
}

export interface ExecutiveReferenceLine {
  value: number
  label: string
  color?: string
  dashed?: boolean
}

export interface ExecutiveLineChartSpec {
  name?: string
  x: number
  y: number
  width: number
  height: number
  labels: string[]
  series: ExecutiveLineSeries[]
  referenceLines?: ExecutiveReferenceLine[]
  yMin?: number
  yMax?: number
  unit?: string
}

/**
 * Builds a boardroom-grade multi-series line chart with dashed threshold referenceLines[]
 * and direct end-of-line data labels. Geometry renders as crisp vector SVG while ALL axis
 * ticks, threshold labels, and trajectory end labels are 100% NATIVE editable text elements!
 */
export function buildExecutiveLineChartElements(spec: ExecutiveLineChartSpec): AnyElement[] {
  const W = Math.max(360, Math.round(spec.width))
  const H = Math.max(220, Math.round(spec.height))
  const labels = spec.labels.length ? spec.labels : ['T1', 'T2', 'T3']
  const series = spec.series.length ? spec.series : [{ name: 'Series 1', values: [0, 0, 0] }]
  const refLines = spec.referenceLines ?? []
  const unit = spec.unit ? ` ${spec.unit}` : ''
  const prefix = spec.name || 'exec-chart'

  // Determine Y-axis domain
  const allVals: number[] = []
  for (const s of series) for (const v of s.values) if (Number.isFinite(v)) allVals.push(v)
  for (const r of refLines) if (Number.isFinite(r.value)) allVals.push(r.value)
  const rawMin = allVals.length ? Math.min(...allVals) : 0
  const rawMax = allVals.length ? Math.max(...allVals) : 10
  const pad = Math.max(1, (rawMax - rawMin) * 0.14)
  const yMin = typeof spec.yMin === 'number' && Number.isFinite(spec.yMin) ? spec.yMin : Math.floor(rawMin - pad)
  const yMax = typeof spec.yMax === 'number' && Number.isFinite(spec.yMax) ? spec.yMax : Math.ceil(rawMax + pad)
  const span = Math.max(0.001, yMax - yMin)

  const plotLeft = 104
  const plotRight = W - 40
  const plotTop = 36
  const plotBottom = H - 56
  const plotW = Math.max(100, plotRight - plotLeft)
  const plotH = Math.max(80, plotBottom - plotTop)

  const yOf = (v: number) => plotTop + ((yMax - v) / span) * plotH
  const xOf = (i: number) =>
    labels.length <= 1 ? plotLeft + plotW / 2 : plotLeft + (i / (labels.length - 1)) * plotW

  // 5 clean Y-axis ticks
  const tickCount = 5
  const yTicks: number[] = []
  for (let i = 0; i <= tickCount; i++) {
    const val = yMin + (span * i) / tickCount
    yTicks.push(Math.round(val * 10) / 10)
  }

  const palette = ['#0F2942', '#64748B', '#B91C1C', '#0284C7', '#15803D']

  // Pure geometry SVG (NO <text> inside SVG — all labels become native editable NAIXTE text!)
  const gridSvg = yTicks
    .map((t) => {
      const yy = yOf(t).toFixed(1)
      const isZero = Math.abs(t) < 0.001
      return `<line x1="${plotLeft}" y1="${yy}" x2="${plotRight}" y2="${yy}" stroke="${isZero ? '#9CA3AF' : '#E5E7EB'}" stroke-width="${isZero ? 1.8 : 1}"/>`
    })
    .join('\n')

  const zeroSvg =
    yMin < 0 && yMax > 0 && !yTicks.some((t) => Math.abs(t) < 0.001)
      ? `<line x1="${plotLeft}" y1="${yOf(0).toFixed(1)}" x2="${plotRight}" y2="${yOf(0).toFixed(1)}" stroke="#9CA3AF" stroke-width="1.8"/>`
      : ''

  const refSvg = refLines
    .map((r) => {
      const yy = yOf(r.value).toFixed(1)
      const col = r.color || '#B91C1C'
      const dash = r.dashed === false ? '' : ' stroke-dasharray="10 7"'
      return `<line x1="${plotLeft}" y1="${yy}" x2="${plotRight}" y2="${yy}" stroke="${col}" stroke-width="2.4"${dash}/>`
    })
    .join('\n')

  const seriesSvg = series
    .map((s, idx) => {
      const col = s.color || palette[idx % palette.length]
      const pts = s.values
        .slice(0, labels.length)
        .map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`)
        .join(' ')
      const dash = s.dashed ? ' stroke-dasharray="9 6"' : ''
      const firstV = s.values[0]
      const lastIdx = Math.min(s.values.length, labels.length) - 1
      const lastV = s.values[lastIdx]
      return (
        `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="${s.dashed ? 3.5 : 4.5}" stroke-linejoin="round" stroke-linecap="round"${dash}/>` +
        (Number.isFinite(firstV) ? `<circle cx="${xOf(0).toFixed(1)}" cy="${yOf(firstV).toFixed(1)}" r="6" fill="${col}"/>` : '') +
        (lastIdx >= 0 && Number.isFinite(lastV) ? `<circle cx="${xOf(lastIdx).toFixed(1)}" cy="${yOf(lastV).toFixed(1)}" r="6.5" fill="${col}"/>` : '')
      )
    })
    .join('\n')

  const geomSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" fill="#FFFFFF"/>
  ${gridSvg}
  ${zeroSvg}
  ${refSvg}
  ${seriesSvg}
</svg>`
  const geomUrl = `data:image/svg+xml;base64,${Buffer.from(geomSvg, 'utf8').toString('base64')}`

  const elements: AnyElement[] = [
    createImageElement(geomUrl, W, H, {
      name: `${prefix}-geometry`,
      x: spec.x,
      y: spec.y,
      width: W,
      height: H,
      shadow: NO_SHADOW,
    }),
  ]

  // Native editable Y-axis tick labels
  for (let i = 0; i < yTicks.length; i++) {
    const t = yTicks[i]
    const label = `${t > 0 ? '+' : ''}${t}${unit}`
    elements.push(
      createTextElement({
        name: `${prefix}-ytick-${i}`,
        x: spec.x,
        y: Math.round(spec.y + yOf(t) - 11),
        width: plotLeft - 14,
        height: 22,
        text: label,
        fontFamily: 'Inter',
        fontSize: 16,
        bold: Math.abs(t) < 0.001,
        fill: Math.abs(t) < 0.001 ? '#111827' : '#6B7280',
        align: 'right',
        autoFit: false,
        shadow: NO_SHADOW,
      })
    )
  }

  // Native editable X-axis labels
  for (let i = 0; i < labels.length; i++) {
    elements.push(
      createTextElement({
        name: `${prefix}-xtick-${i}`,
        x: Math.round(spec.x + xOf(i) - 52),
        y: Math.round(spec.y + plotBottom + 16),
        width: 104,
        height: 24,
        text: labels[i],
        fontFamily: 'Inter',
        fontSize: 16,
        fill: '#4B5563',
        align: 'center',
        autoFit: false,
        shadow: NO_SHADOW,
      })
    )
  }

  // Native threshold labels
  for (let i = 0; i < refLines.length; i++) {
    const r = refLines[i]
    elements.push(
      createTextElement({
        name: `${prefix}-ref-${i}`,
        x: Math.round(spec.x + plotRight - 460),
        y: Math.round(spec.y + yOf(r.value) - 30),
        width: 450,
        height: 24,
        text: r.label,
        fontFamily: 'Inter',
        fontSize: 17,
        bold: true,
        fill: r.color || '#B91C1C',
        align: 'right',
        autoFit: false,
        shadow: NO_SHADOW,
      })
    )
  }

  // Native direct start/end series labels
  for (let idx = 0; idx < series.length; idx++) {
    const s = series[idx]
    const col = s.color || palette[idx % palette.length]
    if (s.startLabel && Number.isFinite(s.values[0])) {
      elements.push(
        createTextElement({
          name: `${prefix}-sstart-${idx}`,
          x: Math.round(spec.x + xOf(0) + 14),
          y: Math.round(spec.y + yOf(s.values[0]) - 30),
          width: 220,
          height: 24,
          text: s.startLabel,
          fontFamily: 'Inter',
          fontSize: 18,
          bold: true,
          fill: col,
          autoFit: false,
          shadow: NO_SHADOW,
        })
      )
    }
    const lastIdx = Math.min(s.values.length, labels.length) - 1
    const lastVal = s.values[lastIdx]
    if (lastIdx >= 0 && Number.isFinite(lastVal)) {
      const endText = s.endLabel || `${s.name}: ${lastVal}${unit}`
      elements.push(
        createTextElement({
          name: `${prefix}-send-${idx}`,
          x: Math.round(spec.x + plotRight - 400),
          y: Math.round(spec.y + yOf(lastVal) + 10),
          width: 396,
          height: 24,
          text: endText,
          fontFamily: 'Inter',
          fontSize: 18,
          bold: true,
          fill: col,
          align: 'right',
          autoFit: false,
          shadow: NO_SHADOW,
        })
      )
    }
  }

  return elements
}
