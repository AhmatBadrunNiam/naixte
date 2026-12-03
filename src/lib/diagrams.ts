// ─────────────────────────────────────────────────────────────
// NAIXTE / NAIXTE Diagram Blueprint Engine
//
// Generates structured, fully editable canvas diagrams made of
// native Shapes (with inline text), Text elements, and bound
// Smart Connectors (moving any node stretches its arrows live).
//
// Covers:
//   - Ishikawa (Fishbone) Cause & Effect
//   - All "Twelve Architectures of Thought" frameworks
//   - Infographic conceptual diagrams (Decision Tree, Radial Hub, Staircase)
// ─────────────────────────────────────────────────────────────

import {
  createLineElement,
  createShapeElement,
  createTextElement,
  type AnyElement,
  type ConnectorAnchorSide,
  type ConnectorRouting,
  type LineElement,
  type LineEndCap,
  type ShapeElement,
  type StrokeDashStyle,
} from '@/lib/types'
import { anchorPointOf } from '@/lib/connectors'

export type DiagramKind =
  | 'fishbone'
  | 'timeline'
  | 'hierarchy'
  | 'cluster'
  | 'sequence'
  | 'comparison'
  | 'causalChain'
  | 'feedbackLoop'
  | 'constellation'
  | 'spectrum'
  | 'tension'
  | 'layers'
  | 'decisionTree'
  | 'radialHub'
  | 'staircase'

export type DiagramCategory = 'analysis' | 'flows' | 'systems'

export type DiagramThemeId = 'ishikawa' | 'editorial' | 'cleanBlue' | 'executive' | 'brand'

export interface DiagramTheme {
  id: DiagramThemeId
  label: string
  primary: string
  secondary: string
  accent: string
  muted: string
  surface: string
  ink: string
  line: string
  palette: string[]
}

export const DIAGRAM_THEMES: DiagramTheme[] = [
  {
    id: 'ishikawa',
    label: 'Ishikawa Green',
    primary: '#53A548',
    secondary: '#2E7D32',
    accent: '#81C784',
    muted: '#DCEAD9',
    surface: '#FFFFFF',
    ink: '#1A241A',
    line: '#4E9F45',
    palette: ['#53A548', '#3E8E41', '#6BBF59', '#2E7D32', '#7CB342'],
  },
  {
    id: 'editorial',
    label: 'Editorial',
    primary: '#A9C0A6',
    secondary: '#9EB8C7',
    accent: '#E7C888',
    muted: '#E5E0D5',
    surface: '#FAF8F3',
    ink: '#222222',
    line: '#2B2B2B',
    palette: ['#A9C0A6', '#9EB8C7', '#E7C888', '#C6B0CC', '#E0A899'],
  },
  {
    id: 'cleanBlue',
    label: 'Clean Blue',
    primary: '#3CA0DB',
    secondary: '#1D74B3',
    accent: '#F5C542',
    muted: '#CBD5E1',
    surface: '#F8FAFC',
    ink: '#0F172A',
    line: '#334155',
    palette: ['#3CA0DB', '#F5C542', '#60A5FA', '#38BDF8', '#94A3B8'],
  },
  {
    id: 'executive',
    label: 'Executive',
    primary: '#1B365D',
    secondary: '#00A8B5',
    accent: '#E85D75',
    muted: '#CBD5E1',
    surface: '#FFFFFF',
    ink: '#102138',
    line: '#334155',
    palette: ['#1B365D', '#00A8B5', '#E85D75', '#F4A261', '#64748B'],
  },
  {
    id: 'brand',
    label: 'NAIXTE',
    primary: '#7630D7',
    secondary: '#02C0CC',
    accent: '#FF5C8A',
    muted: '#DDD6FE',
    surface: '#FFFFFF',
    ink: '#1F142E',
    line: '#4C1D95',
    palette: ['#7630D7', '#02C0CC', '#FF5C8A', '#FFD166', '#22C55E'],
  },
]

export interface DiagramBlueprint {
  kind: DiagramKind
  label: string
  category: DiagramCategory
  summary: string
  defaultTitle: string
  defaultItems: string[]
  defaultTheme: DiagramThemeId
}

export const DIAGRAM_BLUEPRINTS: DiagramBlueprint[] = [
  {
    kind: 'fishbone',
    label: 'Fishbone (Ishikawa)',
    category: 'analysis',
    summary: 'Cause & effect analysis with category ribs and sub-causes',
    defaultTitle: 'Root Problem / Effect',
    defaultItems: ['Environment', 'Material', 'Man', 'Method', 'Machine'],
    defaultTheme: 'ishikawa',
  },
  {
    kind: 'timeline',
    label: 'Timeline',
    category: 'flows',
    summary: 'Sequence and change over time with alternating milestones',
    defaultTitle: 'Timeline',
    defaultItems: ['Q1 Kickoff', 'Q2 Build', 'Q3 Pilot', 'Q4 Launch', 'Scale'],
    defaultTheme: 'editorial',
  },
  {
    kind: 'hierarchy',
    label: 'Hierarchy / Org Chart',
    category: 'flows',
    summary: 'Order, reporting lines, and top-down dependency',
    defaultTitle: 'Director',
    defaultItems: ['Operations', 'Finance', 'Growth'],
    defaultTheme: 'editorial',
  },
  {
    kind: 'cluster',
    label: 'Cluster',
    category: 'systems',
    summary: 'Groupings showing association and similarity',
    defaultTitle: 'Core Clusters',
    defaultItems: ['Cluster A', 'Cluster B', 'Cluster C'],
    defaultTheme: 'editorial',
  },
  {
    kind: 'sequence',
    label: 'Sequence Flow',
    category: 'flows',
    summary: 'Stages and transitions with curved step arcs',
    defaultTitle: 'Stage Sequence',
    defaultItems: ['Discover', 'Define', 'Design', 'Deliver'],
    defaultTheme: 'editorial',
  },
  {
    kind: 'comparison',
    label: 'Comparison Matrix',
    category: 'analysis',
    summary: 'Compare options side-by-side with proportional indicators',
    defaultTitle: 'Comparison',
    defaultItems: ['Speed', 'Cost', 'Quality', 'Risk'],
    defaultTheme: 'editorial',
  },
  {
    kind: 'causalChain',
    label: 'Causal Chain',
    category: 'flows',
    summary: 'Step-by-step directional influence toward an outcome',
    defaultTitle: 'Causal Chain',
    defaultItems: ['Trigger', 'Action', 'Effect', 'Outcome'],
    defaultTheme: 'editorial',
  },
  {
    kind: 'feedbackLoop',
    label: 'Feedback Loop',
    category: 'systems',
    summary: 'Recursion and reinforcement with + / − polarity',
    defaultTitle: 'Feedback Loop',
    defaultItems: ['Action', 'Result'],
    defaultTheme: 'editorial',
  },
  {
    kind: 'constellation',
    label: 'Constellation',
    category: 'systems',
    summary: 'Distributed network relationships without strict hierarchy',
    defaultTitle: 'Network Constellation',
    defaultItems: ['Hub', 'Data', 'Ops', 'Sales', 'Tech', 'Legal'],
    defaultTheme: 'editorial',
  },
  {
    kind: 'spectrum',
    label: 'Spectrum',
    category: 'analysis',
    summary: 'Gradual variation along a continuous scale',
    defaultTitle: 'Spectrum',
    defaultItems: ['Low / Conservative', 'Balanced', 'High / Aggressive'],
    defaultTheme: 'editorial',
  },
  {
    kind: 'tension',
    label: 'Tension / Tradeoff',
    category: 'analysis',
    summary: 'Opposition, balance, and competing priorities',
    defaultTitle: 'Tradeoff',
    defaultItems: ['Speed', 'Quality'],
    defaultTheme: 'editorial',
  },
  {
    kind: 'layers',
    label: 'Stacked Layers',
    category: 'systems',
    summary: 'Depth, architecture stack, and accumulation',
    defaultTitle: 'System Layers',
    defaultItems: ['Experience', 'Application', 'Data', 'Infrastructure'],
    defaultTheme: 'editorial',
  },
  {
    kind: 'decisionTree',
    label: 'Decision Tree',
    category: 'flows',
    summary: 'Branching choices with a highlighted clear path',
    defaultTitle: 'Highlight a Clear Path',
    defaultItems: ['Start', 'Option A', 'Step 2', 'Best Outcome'],
    defaultTheme: 'cleanBlue',
  },
  {
    kind: 'radialHub',
    label: 'Radial Hub & Spoke',
    category: 'systems',
    summary: 'Central focus with incoming priority factors',
    defaultTitle: 'Core Focus',
    defaultItems: ['Priority 1', 'Priority 2', 'Priority 3', 'Factor 4', 'Factor 5', 'Factor 6', 'Factor 7', 'Factor 8'],
    defaultTheme: 'cleanBlue',
  },
  {
    kind: 'staircase',
    label: 'Stepped Staircase',
    category: 'flows',
    summary: 'Break large goals into stepped incremental chunks',
    defaultTitle: 'Small Chunks',
    defaultItems: ['Start', 'Chunk 1', 'Chunk 2', 'Chunk 3', 'Goal'],
    defaultTheme: 'cleanBlue',
  },
]

export interface DiagramBuildOptions {
  pageWidth: number
  pageHeight: number
  themeId?: DiagramThemeId
  title?: string
  items?: string[]
}

export function getDiagramTheme(id: DiagramThemeId | undefined): DiagramTheme {
  return DIAGRAM_THEMES.find((t) => t.id === id) ?? DIAGRAM_THEMES[0]
}

/** Pick dark or white text based on hex background luminance */
function contrastText(hex: string, darkFallback = '#1F2226'): string {
  const m = hex.replace('#', '')
  if (m.length !== 6) return darkFallback
  const r = parseInt(m.slice(0, 2), 16)
  const g = parseInt(m.slice(2, 4), 16)
  const b = parseInt(m.slice(4, 6), 16)
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return lum < 0.56 ? '#FFFFFF' : darkFallback
}

/** Helper to create a bound smart connector between two elements */
function connect(
  from: AnyElement,
  fromAnchor: ConnectorAnchorSide,
  to: AnyElement,
  toAnchor: ConnectorAnchorSide,
  opts: {
    stroke: string
    strokeWidth?: number
    routing?: ConnectorRouting
    curveOffset?: number
    dashStyle?: StrokeDashStyle
    startCap?: LineEndCap
    endCap?: LineEndCap
    label?: string
    labelColor?: string
  },
): LineElement {
  const p1 = anchorPointOf(from, fromAnchor)
  const p2 = anchorPointOf(to, toAnchor)
  const dx = p2.x - p1.x
  const dy = p2.y - p1.y
  const endCap = opts.endCap ?? 'arrow'
  const startCap = opts.startCap ?? 'none'
  const dashStyle = opts.dashStyle ?? 'solid'
  return createLineElement({
    x: Math.round(p1.x),
    y: Math.round(p1.y),
    dx: Math.round(dx),
    dy: Math.round(dy),
    width: Math.max(12, Math.round(Math.abs(dx))),
    height: Math.max(12, Math.round(Math.abs(dy))),
    rotation: 0,
    stroke: opts.stroke,
    strokeWidth: opts.strokeWidth ?? 4,
    routing: opts.routing ?? 'straight',
    ...(opts.curveOffset !== undefined ? { curveOffset: opts.curveOffset } : {}),
    dashStyle,
    dashed: dashStyle !== 'solid',
    startCap,
    endCap,
    arrowStart: startCap !== 'none',
    arrowEnd: endCap !== 'none',
    startBinding: { elementId: from.id, anchor: fromAnchor },
    endBinding: { elementId: to.id, anchor: toAnchor },
    ...(opts.label ? { label: opts.label, labelColor: opts.labelColor ?? opts.stroke } : {}),
  })
}

/** Helper to create a free point-to-point smart connector */
function arrowPt(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  opts: {
    stroke: string
    strokeWidth?: number
    routing?: ConnectorRouting
    curveOffset?: number
    dashStyle?: StrokeDashStyle
    startCap?: LineEndCap
    endCap?: LineEndCap
    label?: string
    endBinding?: LineElement['endBinding']
    startBinding?: LineElement['startBinding']
  },
): LineElement {
  const dx = x2 - x1
  const dy = y2 - y1
  const endCap = opts.endCap ?? 'arrow'
  const startCap = opts.startCap ?? 'none'
  const dashStyle = opts.dashStyle ?? 'solid'
  return createLineElement({
    x: Math.round(x1),
    y: Math.round(y1),
    dx: Math.round(dx),
    dy: Math.round(dy),
    width: Math.max(12, Math.round(Math.abs(dx))),
    height: Math.max(12, Math.round(Math.abs(dy))),
    rotation: 0,
    stroke: opts.stroke,
    strokeWidth: opts.strokeWidth ?? 4,
    routing: opts.routing ?? 'straight',
    ...(opts.curveOffset !== undefined ? { curveOffset: opts.curveOffset } : {}),
    dashStyle,
    dashed: dashStyle !== 'solid',
    startCap,
    endCap,
    arrowStart: startCap !== 'none',
    arrowEnd: endCap !== 'none',
    ...(opts.startBinding ? { startBinding: opts.startBinding } : {}),
    ...(opts.endBinding ? { endBinding: opts.endBinding } : {}),
    ...(opts.label ? { label: opts.label } : {}),
  })
}

/** Generate ready-to-insert editable elements for any of the 15 diagram kinds */
export function buildDiagramElements(kind: DiagramKind, opts: DiagramBuildOptions): AnyElement[] {
  const bp = DIAGRAM_BLUEPRINTS.find((b) => b.kind === kind)!
  const theme = getDiagramTheme(opts.themeId ?? bp.defaultTheme)
  const title = (opts.title ?? bp.defaultTitle).trim() || bp.defaultTitle
  const items = (opts.items?.length ? opts.items : bp.defaultItems).map((s) => s.trim()).filter(Boolean)

  // Fit inside an 82% safe workbox centered on the page
  const padX = Math.round(opts.pageWidth * 0.09)
  const padY = Math.round(opts.pageHeight * 0.11)
  const w = Math.max(480, opts.pageWidth - padX * 2)
  const h = Math.max(320, opts.pageHeight - padY * 2)
  const x0 = Math.round((opts.pageWidth - w) / 2)
  const y0 = Math.round((opts.pageHeight - h) / 2)

  switch (kind) {
    case 'fishbone':
      return buildFishbone(x0, y0, w, h, title, items, theme)
    case 'timeline':
      return buildTimeline(x0, y0, w, h, title, items, theme)
    case 'hierarchy':
      return buildHierarchy(x0, y0, w, h, title, items, theme)
    case 'cluster':
      return buildCluster(x0, y0, w, h, title, items, theme)
    case 'sequence':
      return buildSequence(x0, y0, w, h, title, items, theme)
    case 'comparison':
      return buildComparison(x0, y0, w, h, title, items, theme)
    case 'causalChain':
      return buildCausalChain(x0, y0, w, h, title, items, theme)
    case 'feedbackLoop':
      return buildFeedbackLoop(x0, y0, w, h, title, items, theme)
    case 'constellation':
      return buildConstellation(x0, y0, w, h, title, items, theme)
    case 'spectrum':
      return buildSpectrum(x0, y0, w, h, title, items, theme)
    case 'tension':
      return buildTension(x0, y0, w, h, title, items, theme)
    case 'layers':
      return buildLayers(x0, y0, w, h, title, items, theme)
    case 'decisionTree':
      return buildDecisionTree(x0, y0, w, h, title, items, theme)
    case 'radialHub':
      return buildRadialHub(x0, y0, w, h, title, items, theme)
    case 'staircase':
      return buildStaircase(x0, y0, w, h, title, items, theme)
  }
}

// ── 1. Ishikawa (Fishbone) Diagram ───────────────────────────

function buildFishbone(
  x0: number,
  y0: number,
  w: number,
  h: number,
  effectTitle: string,
  categories: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  const headerH = Math.round(h * 0.13)
  els.push(
    createTextElement({
      x: x0,
      y: y0,
      width: w,
      height: Math.round(headerH * 0.6),
      text: 'Ishikawa (Fishbone) Diagram',
      fontSize: Math.max(28, Math.round(h * 0.055)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
    createTextElement({
      x: x0,
      y: y0 + Math.round(headerH * 0.56),
      width: w,
      height: Math.round(headerH * 0.4),
      text: 'Cause and Effect Analysis',
      fontSize: Math.max(18, Math.round(h * 0.032)),
      fontFamily: 'Poppins',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const bodyTop = y0 + headerH + 14
  const bodyH = h - headerH - 14
  const spineY = bodyTop + Math.round(bodyH * 0.52)
  const effectW = Math.round(w * 0.19)
  const effectH = Math.round(bodyH * 0.24)
  const spineEndX = x0 + w - effectW - 14

  // Effect head box (right)
  const effectBox = createShapeElement('rect', {
    x: spineEndX + 14,
    y: spineY - Math.round(effectH / 2),
    width: effectW,
    height: effectH,
    fill: theme.primary,
    stroke: theme.secondary,
    strokeWidth: 3,
    cornerRadius: 8,
    text: effectTitle,
    textColor: contrastText(theme.primary, theme.ink),
    fontSize: Math.max(16, Math.round(h * 0.026)),
    bold: true,
  })
  els.push(effectBox)

  // Central horizontal spine arrow pointing into effect box
  els.push(
    arrowPt(x0 + 10, spineY, spineEndX + 10, spineY, {
      stroke: theme.line,
      strokeWidth: 5,
      endCap: 'arrow',
      endBinding: { elementId: effectBox.id, anchor: 'left' },
    }),
  )

  // Split categories between top ribs and bottom ribs
  const cats = categories.length >= 2 ? categories.slice(0, 6) : ['Environment', 'Material', 'Man', 'Method', 'Machine']
  const topCount = Math.ceil(cats.length / 2)
  const topCats = cats.slice(0, topCount)
  const botCats = cats.slice(topCount)

  const catW = Math.round(Math.min(w * 0.18, (spineEndX - x0) / Math.max(topCount, 3) * 0.72))
  const catH = Math.round(bodyH * 0.115)
  const slant = Math.round(w * 0.11)
  const subFontSize = Math.max(13, Math.round(h * 0.021))

  // Helper to place a rib (top or bottom) with 2 editable sub-causes
  const addRib = (label: string, idx: number, count: number, isTop: boolean) => {
    const usableW = spineEndX - x0 - slant - catW * 0.5
    const step = count > 1 ? usableW / count : usableW
    const boxX = Math.round(x0 + (isTop ? 12 : Math.round(w * 0.08)) + idx * step)
    const boxY = isTop ? bodyTop : bodyTop + bodyH - catH

    const box = createShapeElement('rect', {
      x: boxX,
      y: boxY,
      width: catW,
      height: catH,
      fill: theme.primary,
      stroke: theme.secondary,
      strokeWidth: 2,
      cornerRadius: 6,
      text: label,
      textColor: contrastText(theme.primary, theme.ink),
      fontSize: Math.max(15, Math.round(h * 0.024)),
      bold: true,
    })
    els.push(box)

    const ribStartX = boxX + Math.round(catW * 0.5)
    const ribStartY = isTop ? boxY + catH : boxY
    const ribEndX = Math.min(spineEndX - 24, ribStartX + slant)
    const ribEndY = spineY + (isTop ? -6 : 6)

    els.push(
      arrowPt(ribStartX, ribStartY, ribEndX, ribEndY, {
        stroke: theme.line,
        strokeWidth: 4,
        endCap: 'arrow',
        startBinding: { elementId: box.id, anchor: isTop ? 'bottom' : 'top' },
      }),
    )

    // 2 sub-cause branches feeding horizontally into the rib
    for (let s = 0; s < 2; s++) {
      const frac = 0.34 + s * 0.34
      const hitX = ribStartX + (ribEndX - ribStartX) * frac
      const hitY = ribStartY + (ribEndY - ribStartY) * frac
      const subLen = Math.round(w * 0.075)
      const fromRight = idx === count - 1 && isTop
      const startX = fromRight ? hitX + subLen : hitX - subLen
      const subBoxW = Math.round(w * 0.115)
      const subBoxH = Math.round(bodyH * 0.095)
      const subBox = createShapeElement('rect', {
        x: Math.round(fromRight ? startX + 6 : startX - subBoxW - 6),
        y: Math.round(hitY - subBoxH / 2),
        width: subBoxW,
        height: subBoxH,
        fill: s === 0 ? theme.surface : 'transparent',
        stroke: s === 0 ? theme.primary : 'transparent',
        strokeWidth: s === 0 ? 2 : 0,
        cornerRadius: 4,
        text: `Cause ${idx + 1}.${s + 1}`,
        textColor: theme.ink,
        fontSize: subFontSize,
      })
      els.push(subBox)
      els.push(
        arrowPt(
          fromRight ? subBox.x : subBox.x + subBox.width,
          hitY,
          hitX + (fromRight ? 8 : -8),
          hitY,
          {
            stroke: theme.line,
            strokeWidth: 3,
            endCap: 'arrow',
            startBinding: { elementId: subBox.id, anchor: fromRight ? 'left' : 'right' },
          },
        ),
      )
    }
  }

  topCats.forEach((c, i) => addRib(c, i, topCats.length, true))
  botCats.forEach((c, i) => addRib(c, i, botCats.length, false))
  return els
}

// ── 2. Timeline ──────────────────────────────────────────────

function buildTimeline(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  items: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  els.push(
    createTextElement({
      x: x0,
      y: y0,
      width: w,
      height: 52,
      text: title,
      fontSize: Math.max(26, Math.round(h * 0.06)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const midY = y0 + Math.round(h * 0.54)
  els.push(arrowPt(x0 + 20, midY, x0 + w - 20, midY, { stroke: theme.line, strokeWidth: 5, endCap: 'arrow' }))

  const count = Math.max(3, Math.min(6, items.length))
  const list = items.slice(0, count)
  const cardW = Math.round(Math.min(w / count * 0.78, 220))
  const cardH = Math.round(h * 0.17)
  const span = w - 160

  list.forEach((label, i) => {
    const cx = x0 + 80 + (count > 1 ? (span * i) / (count - 1) : span / 2)
    const above = i % 2 === 0
    const dotR = 14
    const dot = createShapeElement('ellipse', {
      x: Math.round(cx - dotR),
      y: Math.round(midY - dotR),
      width: dotR * 2,
      height: dotR * 2,
      fill: theme.line,
      stroke: theme.surface,
      strokeWidth: 3,
    })
    const fill = theme.palette[i % theme.palette.length]
    const card = createShapeElement('rect', {
      x: Math.round(cx - cardW / 2),
      y: above ? midY - cardH - Math.round(h * 0.13) : midY + Math.round(h * 0.13),
      width: cardW,
      height: cardH,
      fill,
      stroke: theme.line,
      strokeWidth: 2,
      cornerRadius: 10,
      text: label,
      textColor: contrastText(fill, theme.ink),
      fontSize: Math.max(15, Math.round(h * 0.028)),
      bold: true,
    })
    els.push(
      connect(dot, above ? 'top' : 'bottom', card, above ? 'bottom' : 'top', {
        stroke: theme.line,
        strokeWidth: 3,
        endCap: 'none',
      }),
      dot,
      card,
    )
  })
  return els
}

// ── 3. Hierarchy / Org Chart ─────────────────────────────────

function buildHierarchy(
  x0: number,
  y0: number,
  w: number,
  h: number,
  rootLabel: string,
  branches: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  const cols = Math.max(2, Math.min(4, branches.length))
  const branchList = branches.slice(0, cols)
  const boxH = Math.round(h * 0.15)
  const rootW = Math.round(Math.min(w * 0.26, 280))
  const midW = Math.round(Math.min((w / cols) * 0.68, 220))
  const leafW = Math.round(midW * 0.46)
  const leafH = Math.round(boxH * 0.78)

  const root = createShapeElement('rect', {
    x: Math.round(x0 + (w - rootW) / 2),
    y: y0 + 20,
    width: rootW,
    height: boxH,
    fill: theme.primary,
    stroke: theme.line,
    strokeWidth: 2.5,
    cornerRadius: 10,
    text: rootLabel,
    textColor: contrastText(theme.primary, theme.ink),
    fontSize: Math.max(18, Math.round(h * 0.032)),
    bold: true,
  })
  els.push(root)

  const row2Y = y0 + Math.round(h * 0.37)
  const row3Y = y0 + Math.round(h * 0.72)

  branchList.forEach((bLabel, i) => {
    const cx = x0 + ((i + 0.5) * w) / cols
    const midFill = theme.palette[(i + 1) % theme.palette.length]
    const mid = createShapeElement('rect', {
      x: Math.round(cx - midW / 2),
      y: row2Y,
      width: midW,
      height: boxH,
      fill: midFill,
      stroke: theme.line,
      strokeWidth: 2,
      cornerRadius: 10,
      text: bLabel,
      textColor: contrastText(midFill, theme.ink),
      fontSize: Math.max(16, Math.round(h * 0.027)),
      bold: true,
    })
    els.push(
      connect(root, 'bottom', mid, 'top', {
        stroke: theme.line,
        strokeWidth: 3,
        routing: 'elbow',
        endCap: 'none',
      }),
      mid,
    )

    for (let k = 0; k < 2; k++) {
      const lx = Math.round(cx + (k === 0 ? -leafW - 10 : 10))
      const leaf = createShapeElement('rect', {
        x: lx,
        y: row3Y,
        width: leafW,
        height: leafH,
        fill: theme.surface,
        stroke: theme.line,
        strokeWidth: 2,
        cornerRadius: 8,
        text: `${bLabel.slice(0, 8)} ${k + 1}`,
        textColor: theme.ink,
        fontSize: Math.max(13, Math.round(h * 0.022)),
      })
      els.push(
        connect(mid, 'bottom', leaf, 'top', {
          stroke: theme.line,
          strokeWidth: 2.5,
          routing: 'elbow',
          endCap: 'none',
        }),
        leaf,
      )
    }
  })

  return els
}

// ── 4. Cluster Diagram ───────────────────────────────────────

function buildCluster(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  items: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  els.push(
    createTextElement({
      x: x0,
      y: y0,
      width: w,
      height: 48,
      text: title,
      fontSize: Math.max(26, Math.round(h * 0.055)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const outerY = y0 + 64
  const outerH = h - 74
  // Outer enclosing boundary
  els.push(
    createShapeElement('rect', {
      x: x0 + 20,
      y: outerY,
      width: w - 40,
      height: outerH,
      fill: theme.surface,
      stroke: theme.line,
      strokeWidth: 2.5,
      cornerRadius: Math.round(Math.min(w, outerH) * 0.24),
    }),
  )

  const clusters = [
    { cx: x0 + w * 0.3, cy: outerY + outerH * 0.38, r: Math.min(w, outerH) * 0.24, label: items[0] ?? 'Cluster A' },
    { cx: x0 + w * 0.7, cy: outerY + outerH * 0.38, r: Math.min(w, outerH) * 0.24, label: items[1] ?? 'Cluster B' },
    { cx: x0 + w * 0.5, cy: outerY + outerH * 0.72, r: Math.min(w, outerH) * 0.22, label: items[2] ?? 'Cluster C' },
  ]

  clusters.forEach((c, idx) => {
    const fill = theme.palette[idx % theme.palette.length]
    els.push(
      createShapeElement('ellipse', {
        x: Math.round(c.cx - c.r),
        y: Math.round(c.cy - c.r * 0.85),
        width: Math.round(c.r * 2),
        height: Math.round(c.r * 1.7),
        fill: 'transparent',
        stroke: theme.line,
        strokeWidth: 2.5,
        strokeDash: 'dashed',
      }),
      createTextElement({
        x: Math.round(c.cx - c.r * 0.8),
        y: Math.round(c.cy - c.r * 0.72),
        width: Math.round(c.r * 1.6),
        height: 30,
        text: c.label,
        fontSize: Math.max(15, Math.round(h * 0.026)),
        fontFamily: 'Poppins',
        bold: true,
        fill: theme.ink,
        align: 'center',
      }),
    )

    const nodeR = Math.max(22, Math.round(c.r * 0.22))
    const offsets = [
      [-0.4, -0.05],
      [0.35, -0.1],
      [-0.1, 0.35],
      [0.38, 0.32],
    ]
    offsets.forEach(([ox, oy], k) => {
      els.push(
        createShapeElement('ellipse', {
          x: Math.round(c.cx + ox * c.r - nodeR),
          y: Math.round(c.cy + oy * c.r - nodeR),
          width: nodeR * 2,
          height: nodeR * 2,
          fill,
          stroke: theme.line,
          strokeWidth: 2,
          text: `${k + 1}`,
          textColor: contrastText(fill, theme.ink),
          fontSize: Math.max(13, Math.round(nodeR * 0.75)),
          bold: true,
        }),
      )
    })
  })
  return els
}

// ── 5. Sequence Flow ─────────────────────────────────────────

function buildSequence(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  items: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  els.push(
    createTextElement({
      x: x0,
      y: y0,
      width: w,
      height: 52,
      text: title,
      fontSize: Math.max(26, Math.round(h * 0.06)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const list = items.slice(0, 5)
  const n = Math.max(3, list.length)
  const d = Math.round(Math.min(w / (n * 1.65), h * 0.32, 180))
  const cy = y0 + Math.round(h * 0.48)
  const gap = (w - n * d) / Math.max(1, n - 1)
  const nodes: ShapeElement[] = []

  list.forEach((label, i) => {
    const fill = theme.palette[i % theme.palette.length]
    const node = createShapeElement('ellipse', {
      x: Math.round(x0 + i * (d + gap)),
      y: Math.round(cy - d / 2),
      width: d,
      height: d,
      fill,
      stroke: theme.line,
      strokeWidth: 3,
      text: label,
      textColor: contrastText(fill, theme.ink),
      fontSize: Math.max(15, Math.round(d * 0.16)),
      bold: true,
    })
    nodes.push(node)
    els.push(node)
  })

  for (let i = 0; i < nodes.length - 1; i++) {
    // Forward straight arrow
    els.push(
      connect(nodes[i], 'right', nodes[i + 1], 'left', {
        stroke: theme.line,
        strokeWidth: 4,
        endCap: 'arrow',
      }),
    )
    // Curved dashed transition arc underneath
    els.push(
      connect(nodes[i], 'bottom', nodes[i + 1], 'bottom', {
        stroke: theme.line,
        strokeWidth: 2.5,
        routing: 'curved',
        curveOffset: Math.round(d * 0.55),
        dashStyle: 'dashed',
        endCap: 'openArrow',
      }),
    )
  }
  return els
}

// ── 6. Comparison Matrix ─────────────────────────────────────

function buildComparison(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  rows: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  els.push(
    createTextElement({
      x: x0,
      y: y0,
      width: w,
      height: 48,
      text: title,
      fontSize: Math.max(26, Math.round(h * 0.055)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const list = rows.slice(0, 5)
  const gridY = y0 + 68
  const gridH = h - 78
  const headerH = Math.round(gridH * 0.18)
  const rowH = Math.round((gridH - headerH) / list.length)
  const col0W = Math.round(w * 0.36)
  const colW = Math.round((w - col0W) / 2)

  // Outer card
  els.push(
    createShapeElement('rect', {
      x: x0,
      y: gridY,
      width: w,
      height: gridH,
      fill: theme.surface,
      stroke: theme.line,
      strokeWidth: 3,
      cornerRadius: 12,
    }),
    // Header row background
    createShapeElement('rect', {
      x: x0 + col0W,
      y: gridY,
      width: colW,
      height: headerH,
      fill: theme.muted,
      stroke: theme.line,
      strokeWidth: 2,
      cornerRadius: 0,
      text: 'Option A',
      textColor: theme.ink,
      fontSize: Math.max(18, Math.round(h * 0.032)),
      bold: true,
    }),
    createShapeElement('rect', {
      x: x0 + col0W + colW,
      y: gridY,
      width: colW,
      height: headerH,
      fill: theme.muted,
      stroke: theme.line,
      strokeWidth: 2,
      cornerRadius: 0,
      text: 'Option B',
      textColor: theme.ink,
      fontSize: Math.max(18, Math.round(h * 0.032)),
      bold: true,
    }),
  )

  // Vertical dividers
  els.push(
    arrowPt(x0 + col0W, gridY, x0 + col0W, gridY + gridH, { stroke: theme.line, strokeWidth: 2, endCap: 'none' }),
    arrowPt(x0 + col0W + colW, gridY, x0 + col0W + colW, gridY + gridH, { stroke: theme.line, strokeWidth: 2, endCap: 'none' }),
  )

  const sizesA = [0.72, 0.44, 0.56, 0.3, 0.62]
  const sizesB = [0.36, 0.68, 0.34, 0.6, 0.42]

  list.forEach((rowLabel, i) => {
    const ry = gridY + headerH + i * rowH
    if (i > 0) {
      els.push(arrowPt(x0, ry, x0 + w, ry, { stroke: theme.muted, strokeWidth: 1.5, endCap: 'none' }))
    }
    els.push(
      createTextElement({
        x: x0 + 24,
        y: ry + Math.round(rowH * 0.32),
        width: col0W - 40,
        height: 36,
        text: rowLabel,
        fontSize: Math.max(17, Math.round(h * 0.028)),
        fontFamily: 'Poppins',
        bold: true,
        fill: theme.ink,
        align: 'left',
      }),
    )

    const maxD = Math.min(rowH * 0.72, 74)
    const dA = Math.round(maxD * sizesA[i % sizesA.length])
    const dB = Math.round(maxD * sizesB[i % sizesB.length])
    els.push(
      createShapeElement('ellipse', {
        x: Math.round(x0 + col0W + colW / 2 - dA / 2),
        y: Math.round(ry + rowH / 2 - dA / 2),
        width: dA,
        height: dA,
        fill: theme.primary,
        stroke: theme.line,
        strokeWidth: 2,
      }),
      createShapeElement('ellipse', {
        x: Math.round(x0 + col0W + colW + colW / 2 - dB / 2),
        y: Math.round(ry + rowH / 2 - dB / 2),
        width: dB,
        height: dB,
        fill: theme.secondary,
        stroke: theme.line,
        strokeWidth: 2,
      }),
    )
  })
  return els
}

// ── 7. Causal Chain ──────────────────────────────────────────

function buildCausalChain(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  items: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  els.push(
    createTextElement({
      x: x0,
      y: y0 + Math.round(h * 0.14),
      width: w,
      height: 52,
      text: title,
      fontSize: Math.max(26, Math.round(h * 0.06)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const list = items.slice(0, 5)
  const n = Math.max(3, list.length)
  const gap = Math.round(w * 0.065)
  const boxW = Math.round((w - gap * (n - 1)) / n)
  const boxH = Math.round(Math.min(h * 0.28, 150))
  const cy = y0 + Math.round(h * 0.56)
  const boxes: ShapeElement[] = []

  list.forEach((label, i) => {
    const isLast = i === list.length - 1
    const fill = isLast ? theme.surface : theme.palette[i % theme.palette.length]
    const box = createShapeElement('rect', {
      x: Math.round(x0 + i * (boxW + gap)),
      y: Math.round(cy - boxH / 2),
      width: boxW,
      height: boxH,
      fill,
      stroke: theme.line,
      strokeWidth: 3,
      strokeDash: isLast ? 'dashed' : 'solid',
      cornerRadius: 10,
      text: label,
      textColor: isLast ? theme.ink : contrastText(fill, theme.ink),
      fontSize: Math.max(16, Math.round(h * 0.03)),
      bold: true,
    })
    boxes.push(box)
    els.push(box)
  })

  for (let i = 0; i < boxes.length - 1; i++) {
    els.push(
      connect(boxes[i], 'right', boxes[i + 1], 'left', {
        stroke: theme.line,
        strokeWidth: 4,
        endCap: 'arrow',
      }),
    )
  }
  return els
}

// ── 8. Feedback Loop ─────────────────────────────────────────

function buildFeedbackLoop(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  items: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  els.push(
    createTextElement({
      x: x0,
      y: y0,
      width: w,
      height: 52,
      text: title,
      fontSize: Math.max(26, Math.round(h * 0.06)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const cx = x0 + w / 2
  const cy = y0 + h * 0.56
  const boxW = Math.round(Math.min(w * 0.24, 240))
  const boxH = Math.round(Math.min(h * 0.22, 120))
  const spanX = Math.round(Math.min(w * 0.3, 300))

  const leftNode = createShapeElement('rect', {
    x: Math.round(cx - spanX - boxW / 2),
    y: Math.round(cy - boxH / 2),
    width: boxW,
    height: boxH,
    fill: theme.primary,
    stroke: theme.line,
    strokeWidth: 3,
    cornerRadius: 14,
    text: items[0] ?? 'Action',
    textColor: contrastText(theme.primary, theme.ink),
    fontSize: Math.max(18, Math.round(h * 0.032)),
    bold: true,
  })
  const rightNode = createShapeElement('rect', {
    x: Math.round(cx + spanX - boxW / 2),
    y: Math.round(cy - boxH / 2),
    width: boxW,
    height: boxH,
    fill: theme.secondary,
    stroke: theme.line,
    strokeWidth: 3,
    cornerRadius: 14,
    text: items[1] ?? 'Result',
    textColor: contrastText(theme.secondary, theme.ink),
    fontSize: Math.max(18, Math.round(h * 0.032)),
    bold: true,
  })

  const arcBulge = Math.round(Math.min(h * 0.28, 170))
  els.push(
    leftNode,
    rightNode,
    connect(leftNode, 'top', rightNode, 'top', {
      stroke: theme.line,
      strokeWidth: 4.5,
      routing: 'curved',
      curveOffset: -arcBulge,
      endCap: 'arrow',
      label: '+',
    }),
    connect(rightNode, 'bottom', leftNode, 'bottom', {
      stroke: theme.line,
      strokeWidth: 4.5,
      routing: 'curved',
      curveOffset: -arcBulge,
      endCap: 'arrow',
      label: '−',
    }),
  )
  return els
}

// ── 9. Constellation / Network ───────────────────────────────

function buildConstellation(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  items: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  els.push(
    createTextElement({
      x: x0,
      y: y0,
      width: w,
      height: 48,
      text: title,
      fontSize: Math.max(26, Math.round(h * 0.055)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const coords: [number, number][] = [
    [0.5, 0.48],
    [0.2, 0.3],
    [0.78, 0.28],
    [0.18, 0.72],
    [0.52, 0.82],
    [0.82, 0.7],
  ]
  const nodeD = Math.round(Math.min(w, h) * 0.16)
  const nodes: ShapeElement[] = coords.map(([fx, fy], i) => {
    const fill = theme.palette[i % theme.palette.length]
    return createShapeElement('ellipse', {
      x: Math.round(x0 + fx * w - nodeD / 2),
      y: Math.round(y0 + 50 + fy * (h - 60) - nodeD / 2),
      width: nodeD,
      height: nodeD,
      fill,
      stroke: theme.line,
      strokeWidth: 2.5,
      text: items[i] ?? `Node ${i + 1}`,
      textColor: contrastText(fill, theme.ink),
      fontSize: Math.max(14, Math.round(nodeD * 0.2)),
      bold: true,
    })
  })

  const edges: [number, number][] = [
    [0, 1], [0, 2], [0, 3], [0, 4], [0, 5],
    [1, 2], [1, 3], [2, 5], [3, 4], [4, 5],
  ]
  for (const [a, b] of edges) {
    els.push(
      connect(nodes[a], 'center', nodes[b], 'center', {
        stroke: theme.line,
        strokeWidth: 2.5,
        dashStyle: a === 0 ? 'solid' : 'dashed',
        endCap: 'none',
      }),
    )
  }
  els.push(...nodes)
  return els
}

// ── 10. Spectrum / Continuum ─────────────────────────────────

function buildSpectrum(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  items: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  els.push(
    createTextElement({
      x: x0,
      y: y0 + Math.round(h * 0.12),
      width: w,
      height: 52,
      text: title,
      fontSize: Math.max(26, Math.round(h * 0.06)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const arrowY = y0 + Math.round(h * 0.44)
  els.push(
    arrowPt(x0 + 20, arrowY, x0 + w - 20, arrowY, {
      stroke: theme.line,
      strokeWidth: 4.5,
      startCap: 'openArrow',
      endCap: 'openArrow',
    }),
  )

  // 7 tick marks along the scale
  for (let i = 0; i <= 6; i++) {
    const tx = Math.round(x0 + 60 + ((w - 120) * i) / 6)
    els.push(arrowPt(tx, arrowY, tx, arrowY + 18, { stroke: theme.line, strokeWidth: 3, endCap: 'none' }))
  }

  // Gradient bar
  const barY = arrowY + 34
  const barH = Math.round(h * 0.14)
  els.push(
    createShapeElement('rect', {
      x: x0 + 30,
      y: barY,
      width: w - 60,
      height: barH,
      fill: theme.primary,
      fillGradient: { type: 'linear', from: theme.secondary, to: theme.accent, angle: 0 },
      stroke: theme.line,
      strokeWidth: 2,
      cornerRadius: 10,
    }),
  )

  const labels = [items[0] ?? 'Low', items[1] ?? 'Balanced', items[2] ?? 'High']
  const aligns: ('left' | 'center' | 'right')[] = ['left', 'center', 'right']
  labels.forEach((lbl, i) => {
    const lw = Math.round((w - 60) / 3)
    els.push(
      createTextElement({
        x: x0 + 30 + i * lw,
        y: barY + barH + 18,
        width: lw,
        height: 40,
        text: lbl,
        fontSize: Math.max(16, Math.round(h * 0.03)),
        fontFamily: 'Poppins',
        bold: true,
        fill: theme.ink,
        align: aligns[i],
      }),
    )
  })
  return els
}

// ── 11. Tension / Balance Seesaw ─────────────────────────────

function buildTension(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  items: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  els.push(
    createTextElement({
      x: x0,
      y: y0 + Math.round(h * 0.06),
      width: w,
      height: 52,
      text: title,
      fontSize: Math.max(26, Math.round(h * 0.06)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const cx = x0 + w / 2
  const fulcW = Math.round(w * 0.12)
  const fulcH = Math.round(h * 0.22)
  const fulcTopY = y0 + Math.round(h * 0.62)

  // Fulcrum triangle
  els.push(
    createShapeElement('triangle', {
      x: Math.round(cx - fulcW / 2),
      y: fulcTopY,
      width: fulcW,
      height: fulcH,
      fill: theme.muted,
      stroke: theme.line,
      strokeWidth: 3,
    }),
  )

  // Tilted seesaw beam
  const beamW = Math.round(w * 0.68)
  const beamH = 18
  els.push(
    createShapeElement('rect', {
      x: Math.round(cx - beamW / 2),
      y: fulcTopY - beamH,
      width: beamW,
      height: beamH,
      rotation: -4,
      fill: theme.line,
      stroke: theme.line,
      strokeWidth: 1,
      cornerRadius: 6,
    }),
  )

  // Two opposing weighted blocks
  const blockW = Math.round(w * 0.2)
  const blockH = Math.round(h * 0.2)
  els.push(
    createShapeElement('rect', {
      x: Math.round(cx - beamW * 0.44),
      y: fulcTopY - blockH - 4,
      width: blockW,
      height: blockH,
      rotation: -4,
      fill: theme.accent,
      stroke: theme.line,
      strokeWidth: 3,
      cornerRadius: 10,
      text: items[0] ?? 'Speed',
      textColor: contrastText(theme.accent, theme.ink),
      fontSize: Math.max(18, Math.round(h * 0.032)),
      bold: true,
    }),
    createShapeElement('rect', {
      x: Math.round(cx + beamW * 0.44 - blockW),
      y: fulcTopY - blockH - 48,
      width: blockW,
      height: blockH,
      rotation: -4,
      fill: theme.secondary,
      stroke: theme.line,
      strokeWidth: 3,
      cornerRadius: 10,
      text: items[1] ?? 'Quality',
      textColor: contrastText(theme.secondary, theme.ink),
      fontSize: Math.max(18, Math.round(h * 0.032)),
      bold: true,
    }),
  )
  return els
}

// ── 12. Stacked Isometric Layers ─────────────────────────────

function buildLayers(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  items: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  els.push(
    createTextElement({
      x: x0,
      y: y0,
      width: w,
      height: 48,
      text: title,
      fontSize: Math.max(26, Math.round(h * 0.055)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const list = items.slice(0, 5)
  const n = Math.max(3, list.length)
  const planeW = Math.round(w * 0.46)
  const planeH = Math.round(h * 0.22)
  const stepY = Math.round((h - 140 - planeH) / Math.max(1, n - 1))
  const leftX = x0 + Math.round(w * 0.08)
  const startY = y0 + 70
  // Diamond/isometric parallelogram SVG path in 100x100 space
  const isoPath = 'M 22 0 L 100 0 L 78 100 L 0 100 Z'

  // Draw bottom-to-top so upper layers overlap lower layers cleanly
  for (let i = n - 1; i >= 0; i--) {
    const py = startY + i * stepY
    const fill = theme.palette[i % theme.palette.length]
    const plane = createShapeElement('path', {
      x: leftX,
      y: py,
      width: planeW,
      height: planeH,
      pathData: isoPath,
      fill,
      opacity: 0.88,
      stroke: theme.line,
      strokeWidth: 2.5,
    })
    const labelBox = createShapeElement('rect', {
      x: leftX + planeW + Math.round(w * 0.09),
      y: Math.round(py + planeH * 0.25),
      width: Math.round(w * 0.28),
      height: Math.round(planeH * 0.52),
      fill: theme.surface,
      stroke: fill,
      strokeWidth: 2.5,
      cornerRadius: 8,
      text: list[i] ?? `Layer ${i + 1}`,
      textColor: theme.ink,
      fontSize: Math.max(16, Math.round(h * 0.028)),
      bold: true,
    })
    els.push(
      plane,
      arrowPt(leftX + planeW - Math.round(planeW * 0.08), py + Math.round(planeH * 0.5), labelBox.x - 4, labelBox.y + Math.round(labelBox.height / 2), {
        stroke: theme.line,
        strokeWidth: 2.5,
        dashStyle: 'dashed',
        endCap: 'dot',
        endBinding: { elementId: labelBox.id, anchor: 'left' },
      }),
      labelBox,
    )
  }
  return els
}

// ── 13. Decision Tree (Clear Path) ───────────────────────────

function buildDecisionTree(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  items: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  els.push(
    createTextElement({
      x: x0,
      y: y0,
      width: w,
      height: 48,
      text: title,
      fontSize: Math.max(26, Math.round(h * 0.055)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const bodyY = y0 + 70
  const bodyH = h - 80
  const levels = [1, 2, 4, 8]
  const activeIndices = [0, 0, 1, 2] // Clear highlighted golden path
  const colSpan = (w - 80) / (levels.length - 1)
  const nodeD = Math.max(22, Math.round(Math.min(bodyH / 12, 34)))

  const levelNodes: ShapeElement[][] = levels.map((count, col) => {
    const cx = x0 + 40 + col * colSpan
    const out: ShapeElement[] = []
    for (let r = 0; r < count; r++) {
      const cy = bodyY + ((r + 0.5) * bodyH) / count
      const isHot = activeIndices[col] === r
      out.push(
        createShapeElement('ellipse', {
          x: Math.round(cx - nodeD / 2),
          y: Math.round(cy - nodeD / 2),
          width: nodeD,
          height: nodeD,
          fill: isHot ? theme.accent : theme.primary,
          opacity: isHot ? 1 : 0.65,
          stroke: isHot ? theme.ink : 'transparent',
          strokeWidth: isHot ? 2.5 : 0,
        }),
      )
    }
    return out
  })

  // Edges first (under nodes)
  for (let col = 0; col < levels.length - 1; col++) {
    const parents = levelNodes[col]
    const children = levelNodes[col + 1]
    children.forEach((child, cIdx) => {
      const pIdx = Math.floor(cIdx / 2)
      const isHot = activeIndices[col] === pIdx && activeIndices[col + 1] === cIdx
      els.push(
        connect(parents[pIdx], 'right', child, 'left', {
          stroke: isHot ? theme.ink : theme.muted,
          strokeWidth: isHot ? 4 : 2,
          endCap: isHot ? 'arrow' : 'none',
        }),
      )
    })
  }
  for (const row of levelNodes) els.push(...row)

  // Stage labels along the bottom
  levels.forEach((_, col) => {
    const cx = x0 + 40 + col * colSpan
    els.push(
      createTextElement({
        x: Math.round(cx - 75),
        y: y0 + h - 22,
        width: 150,
        height: 28,
        text: items[col] ?? `Step ${col + 1}`,
        fontSize: Math.max(14, Math.round(h * 0.024)),
        fontFamily: 'Poppins',
        bold: true,
        fill: theme.ink,
        align: 'center',
      }),
    )
  })
  return els
}

// ── 14. Radial Hub & Spoke ───────────────────────────────────

function buildRadialHub(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  items: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  const cx = x0 + w / 2
  const cy = y0 + h / 2
  const hubD = Math.round(Math.min(w, h) * 0.24)
  const ringR = Math.round(Math.min(w, h) * 0.37)
  const satW = Math.round(Math.min(w * 0.16, 165))
  const satH = Math.round(Math.min(h * 0.12, 66))

  const hub = createShapeElement('ellipse', {
    x: Math.round(cx - hubD / 2),
    y: Math.round(cy - hubD / 2),
    width: hubD,
    height: hubD,
    fill: theme.primary,
    stroke: theme.line,
    strokeWidth: 3,
    text: title,
    textColor: contrastText(theme.primary, theme.ink),
    fontSize: Math.max(17, Math.round(hubD * 0.14)),
    bold: true,
  })

  const count = Math.max(4, Math.min(8, items.length))
  const sats: ShapeElement[] = []
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / count
    const sx = cx + Math.cos(angle) * ringR
    const sy = cy + Math.sin(angle) * ringR
    const isPriority = i < 3
    const fill = isPriority ? theme.accent : theme.surface
    const sat = createShapeElement('rect', {
      x: Math.round(sx - satW / 2),
      y: Math.round(sy - satH / 2),
      width: satW,
      height: satH,
      fill,
      stroke: isPriority ? theme.ink : theme.muted,
      strokeWidth: isPriority ? 2.5 : 2,
      cornerRadius: 10,
      text: items[i] ?? `Factor ${i + 1}`,
      textColor: isPriority ? contrastText(fill, theme.ink) : theme.ink,
      fontSize: Math.max(13, Math.round(h * 0.022)),
      bold: isPriority,
    })
    sats.push(sat)

    // Pick clean inward-facing anchor based on angle quadrant
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const satAnchor: ConnectorAnchorSide =
      Math.abs(cos) >= Math.abs(sin) ? (cos > 0 ? 'left' : 'right') : sin > 0 ? 'top' : 'bottom'
    const hubAnchor: ConnectorAnchorSide =
      Math.abs(cos) >= Math.abs(sin) ? (cos > 0 ? 'right' : 'left') : sin > 0 ? 'bottom' : 'top'

    els.push(
      connect(sat, satAnchor, hub, hubAnchor, {
        stroke: isPriority ? theme.ink : theme.muted,
        strokeWidth: isPriority ? 3.5 : 2.5,
        endCap: 'arrow',
      }),
    )
  }

  els.push(hub, ...sats)
  return els
}

// ── 15. Stepped Staircase ────────────────────────────────────

function buildStaircase(
  x0: number,
  y0: number,
  w: number,
  h: number,
  title: string,
  items: string[],
  theme: DiagramTheme,
): AnyElement[] {
  const els: AnyElement[] = []
  els.push(
    createTextElement({
      x: x0,
      y: y0,
      width: w,
      height: 52,
      text: title,
      fontSize: Math.max(26, Math.round(h * 0.06)),
      fontFamily: 'Montserrat',
      bold: true,
      fill: theme.ink,
      align: 'center',
    }),
  )

  const list = items.slice(0, 6)
  const n = Math.max(4, list.length)
  const stepW = Math.round((w - 140) / n)
  const stepH = Math.round((h - 160) / n)
  const startY = y0 + h - 80
  const nodes: ShapeElement[] = []

  list.forEach((label, i) => {
    const isEnd = i === 0 || i === n - 1
    const nx = Math.round(x0 + 60 + i * stepW)
    const ny = Math.round(startY - i * stepH)
    const fill = isEnd ? theme.primary : theme.palette[(i + 1) % theme.palette.length]
    const node = createShapeElement(isEnd ? 'ellipse' : 'rect', {
      x: nx,
      y: ny - 34,
      width: isEnd ? 84 : Math.max(120, Math.round(stepW * 0.78)),
      height: isEnd ? 84 : 64,
      fill,
      stroke: theme.line,
      strokeWidth: 2.5,
      cornerRadius: 12,
      text: label,
      textColor: contrastText(fill, theme.ink),
      fontSize: Math.max(14, Math.round(h * 0.025)),
      bold: true,
    })
    nodes.push(node)
    els.push(node)
  })

  for (let i = 0; i < nodes.length - 1; i++) {
    els.push(
      connect(nodes[i], 'right', nodes[i + 1], 'bottom', {
        stroke: theme.line,
        strokeWidth: 3.5,
        routing: 'elbow',
        endCap: 'arrow',
      }),
    )
  }
  return els
}
