import { formatHlc } from '@/lib/collab/hlc'
import {
  createChartElement,
  createImageElement,
  createLineElement,
  createPage,
  createShapeElement,
  createTableElement,
  createTextElement,
  type AnyElement,
  type ChartElement,
  type ChartKind,
  type LineElement,
  type PageData,
  type ShapeElement,
  type TableCell,
  type TableElement,
  type TextElement,
} from '@/lib/types'
import { ICONS } from '@/lib/assets/icon-pack'

const ICON_BY_ID = new Map(ICONS.map((ic) => [ic.id, ic]))

function resolveIconPath(iconQuery?: string): string | null {
  if (!iconQuery) return null
  const clean = iconQuery.trim().toLowerCase().replace(/^icon:/, '')
  const exact = ICON_BY_ID.get(clean)
  if (exact) return exact.d
  const fuzzy = ICONS.find((ic) => ic.id.includes(clean) || ic.tags.includes(clean))
  return fuzzy ? fuzzy.d : null
}

function addIconBadge(
  elements: AnyElement[],
  iconQuery: string | undefined,
  x: number,
  y: number,
  size: number,
  accent: string,
  namePrefix: string
) {
  const pathData = resolveIconPath(iconQuery)
  if (!pathData) return false
  elements.push(
    createShapeElement('rect', {
      name: `${namePrefix}-bg`,
      x,
      y,
      width: size,
      height: size,
      fill: accent,
      opacity: 0.16,
      cornerRadius: Math.round(size * 0.28),
      shadow: NO_SHADOW,
    })
  )
  const pad = Math.round(size * 0.22)
  elements.push(
    createShapeElement('path', {
      name: `${namePrefix}-icon`,
      x: x + pad,
      y: y + pad,
      width: size - pad * 2,
      height: size - pad * 2,
      fill: 'transparent',
      stroke: accent,
      strokeWidth: Math.round((size - pad * 2) * 0.75) / 10,
      pathData,
      shadow: NO_SHADOW,
    })
  )
  return true
}

export interface BrandPalette {
  bg: string
  surface: string
  primary: string
  secondary: string
  accent: string
  text: string
  muted: string
  border: string
}

export interface BrandFonts {
  heading: string
  body: string
  mono?: string
}

export interface BrandProfile {
  id: string
  name: string
  palette: BrandPalette
  fonts: BrandFonts
  default_width: number
  default_height: number
  style_rules?: Record<string, unknown>
}

export const DEFAULT_BRAND_PROFILE: BrandProfile = {
  id: 'naixte-executive-dark',
  name: 'NAIXTE Executive Dark',
  palette: {
    bg: '#0F172A',
    surface: '#1E293B',
    primary: '#38BDF8',
    secondary: '#818CF8',
    accent: '#F59E0B',
    text: '#F8FAFC',
    muted: '#94A3B8',
    border: '#334155',
  },
  fonts: {
    heading: 'Plus Jakarta Sans',
    body: 'Inter',
    mono: 'JetBrains Mono',
  },
  default_width: 1920,
  default_height: 1080,
}

export type SlideLayoutPreset =
  | 'cover'
  | 'agenda'
  | 'kpi_grid'
  | 'bullets'
  | 'two_column'
  | 'table'
  | 'chart_bar'
  | 'timeline'
  | 'quote'
  | 'closing'
  | 'bento_grid'
  | 'split_hero'
  | 'metrics_chart'
  | 'comparison_matrix'
  | 'waterfall_bridge'
  | 'radar_chart'
  | 'golden_circle'

export interface WaterfallStep {
  label: string
  value: number
  kind?: 'start' | 'delta' | 'total'
  /** Optional explicit formatted label (e.g. "Rp 14,4 M", "+Rp 1,2 M") */
  display?: string
}

export interface RadarSpec {
  axes: string[]
  max?: number
  series: { name: string; values: number[]; color?: string }[]
}

export interface KpiItem {
  label: string
  value: string
  delta?: string
  note?: string
  icon?: string
}

export interface BentoCardSpec {
  title: string
  detail: string
  icon?: string
  badge?: string
}

export interface ColumnSpec {
  heading: string
  bullets: string[]
  badge?: string
  icon?: string
}

export interface TimelineStep {
  period: string
  title: string
  detail?: string
}

export interface TableSpec {
  headers: string[]
  rows: string[][]
}

export interface ChartSpec {
  kind?: ChartKind
  labels: string[]
  series: { name: string; values: number[]; color?: string }[]
}

export interface SlideBuildSpec {
  /** Optional NAIXTE template code (e.g. PPT-KPI-01 or CVX-...) */
  template_code?: string
  /** Optional explicit layout preset when not using a NAIXTE starter template */
  layout?: SlideLayoutPreset
  kicker?: string
  title?: string
  subtitle?: string
  meta?: string
  takeaway?: string
  bullets?: string[]
  kpis?: KpiItem[]
  cards?: BentoCardSpec[]
  columns?: ColumnSpec[]
  table?: TableSpec
  chart?: ChartSpec
  waterfall?: WaterfallStep[]
  radar?: RadarSpec
  steps?: TimelineStep[]
  image_url?: string
  notes?: string
  /** Key-value slots for Smart Template {{key}} replacement */
  slots?: Record<string, string>
}

const NO_SHADOW = { enabled: false, color: '#000000', blur: 0, offsetX: 0, offsetY: 0 }

function makeHeader(
  elements: AnyElement[],
  brand: BrandProfile,
  width: number,
  spec: SlideBuildSpec,
  slideNum: number,
  totalSlides: number
) {
  const { palette: p, fonts: f } = brand
  // Subtle top accent bar
  elements.push(
    createShapeElement('rect', {
      name: 'header-accent',
      x: 0,
      y: 0,
      width,
      height: 8,
      fill: p.primary,
      cornerRadius: 0,
      shadow: NO_SHADOW,
    })
  )
  if (spec.kicker) {
    elements.push(
      createTextElement({
        name: 'slot:kicker',
        x: 96,
        y: 52,
        width: width - 280,
        height: 36,
        text: spec.kicker.toUpperCase(),
        fontSize: 20,
        fontFamily: f.body,
        bold: true,
        letterSpacing: 2,
        fill: p.primary,
        align: 'left',
        shadow: NO_SHADOW,
      })
    )
  }
  elements.push(
    createTextElement({
      name: 'slot:title',
      x: 96,
      y: spec.kicker ? 92 : 68,
      width: width - 260,
      height: 76,
      text: spec.title || `Slide ${slideNum}`,
      fontSize: 48,
      fontFamily: f.heading,
      bold: true,
      fill: p.text,
      align: 'left',
      autoFit: true,
      shadow: NO_SHADOW,
    })
  )
  if (spec.subtitle) {
    elements.push(
      createTextElement({
        name: 'slot:subtitle',
        x: 96,
        y: spec.kicker ? 170 : 148,
        width: width - 260,
        height: 46,
        text: spec.subtitle,
        fontSize: 24,
        fontFamily: f.body,
        fill: p.muted,
        align: 'left',
        autoFit: true,
        shadow: NO_SHADOW,
      })
    )
  }
  // Slide number pill in top-right
  elements.push(
    createTextElement({
      name: 'slide-number',
      x: width - 196,
      y: 68,
      width: 100,
      height: 40,
      text: `${String(slideNum).padStart(2, '0')} / ${String(totalSlides).padStart(2, '0')}`,
      fontSize: 20,
      fontFamily: f.body,
      bold: true,
      fill: p.muted,
      align: 'right',
      shadow: NO_SHADOW,
    })
  )
}

function makeTakeawayFooter(elements: AnyElement[], brand: BrandProfile, width: number, height: number, takeaway?: string) {
  if (!takeaway) return
  const { palette: p, fonts: f } = brand
  const y = height - 132
  elements.push(
    createShapeElement('rect', {
      name: 'takeaway-box',
      x: 96,
      y,
      width: width - 192,
      height: 78,
      fill: p.surface,
      stroke: p.border,
      strokeWidth: 1.5,
      cornerRadius: 16,
      shadow: NO_SHADOW,
    })
  )
  elements.push(
    createShapeElement('rect', {
      name: 'takeaway-bar',
      x: 96,
      y,
      width: 10,
      height: 78,
      fill: p.accent,
      cornerRadius: 4,
      shadow: NO_SHADOW,
    })
  )
  elements.push(
    createTextElement({
      name: 'slot:takeaway',
      x: 128,
      y: y + 18,
      width: width - 250,
      height: 46,
      text: takeaway,
      fontSize: 22,
      fontFamily: f.body,
      bold: true,
      fill: p.text,
      align: 'left',
      autoFit: true,
      shadow: NO_SHADOW,
    })
  )
}

/**
 * Deterministically builds a clean, editable 1920x1080 (or custom brand size)
 * NAIXTE PageData from a compact semantic slide spec.
 */
export function buildSemanticSlide(
  spec: SlideBuildSpec,
  brand: BrandProfile,
  slideNum: number,
  totalSlides: number,
  width: number,
  height: number
): PageData {
  const layout: SlideLayoutPreset = spec.layout || (slideNum === 1 ? 'cover' : 'bullets')
  const { palette: p, fonts: f } = brand
  const elements: AnyElement[] = []

  if (layout === 'cover') {
    const isPortrait = height > width
    if (isPortrait) {
      // Portrait Poster / Story layout (e.g. 1080x1920)
      const pad = 72
      const innerW = width - pad * 2
      const heroH = Math.round(height * 0.34)

      // Top accent bar
      elements.push(
        createShapeElement('rect', {
          name: 'poster-top-bar',
          x: 0,
          y: 0,
          width,
          height: 14,
          fill: p.primary,
          cornerRadius: 0,
          shadow: NO_SHADOW,
        })
      )

      // Hero visual banner at top
      if (spec.image_url) {
        elements.push(
          createImageElement(spec.image_url, 1080, 720, {
            name: 'slot:image',
            x: pad,
            y: 72,
            width: innerW,
            height: heroH,
            radius: 32,
            shadow: NO_SHADOW,
          })
        )
      } else {
        elements.push(
          createShapeElement('rect', {
            name: 'poster-hero-card',
            x: pad,
            y: 72,
            width: innerW,
            height: heroH,
            fill: p.surface,
            stroke: p.border,
            strokeWidth: 2,
            cornerRadius: 32,
            shadow: NO_SHADOW,
          })
        )
        elements.push(
          createShapeElement('ellipse', {
            name: 'poster-orb-1',
            x: Math.round(width * 0.52),
            y: 120,
            width: 340,
            height: 340,
            fill: p.primary,
            opacity: 0.22,
            shadow: NO_SHADOW,
          })
        )
        elements.push(
          createShapeElement('ellipse', {
            name: 'poster-orb-2',
            x: Math.round(width * 0.2),
            y: 260,
            width: 260,
            height: 260,
            fill: p.secondary,
            opacity: 0.25,
            shadow: NO_SHADOW,
          })
        )
      }

      const contentTop = 72 + heroH + 56

      // Kicker badge pill
      if (spec.kicker) {
        elements.push(
          createShapeElement('rect', {
            name: 'poster-kicker-pill',
            x: pad,
            y: contentTop,
            width: Math.min(innerW, 560),
            height: 54,
            fill: p.surface,
            stroke: p.primary,
            strokeWidth: 2,
            cornerRadius: 27,
            shadow: NO_SHADOW,
          })
        )
        elements.push(
          createTextElement({
            name: 'slot:kicker',
            x: pad + 24,
            y: contentTop + 12,
            width: Math.min(innerW, 560) - 48,
            height: 32,
            text: spec.kicker.toUpperCase(),
            fontSize: 22,
            fontFamily: f.body,
            bold: true,
            letterSpacing: 2,
            fill: p.primary,
            align: 'center',
            autoFit: true,
            shadow: NO_SHADOW,
          })
        )
      }

      // Main poster headline
      const titleY = spec.kicker ? contentTop + 82 : contentTop
      elements.push(
        createTextElement({
          name: 'slot:title',
          x: pad,
          y: titleY,
          width: innerW,
          height: 230,
          text: spec.title || 'Promo Spesial',
          fontSize: 88,
          fontFamily: f.heading,
          bold: true,
          lineHeight: 1.08,
          fill: p.text,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )

      // Subtitle
      const subY = titleY + 246
      if (spec.subtitle) {
        elements.push(
          createTextElement({
            name: 'slot:subtitle',
            x: pad,
            y: subY,
            width: innerW,
            height: 130,
            text: spec.subtitle,
            fontSize: 32,
            fontFamily: f.body,
            lineHeight: 1.4,
            fill: p.muted,
            align: 'left',
            autoFit: true,
            shadow: NO_SHADOW,
          })
        )
      }

      // Optional highlight bullets card
      const cardY = subY + 156
      if ((spec.bullets?.length ?? 0) > 0) {
        const cardH = Math.max(200, height - cardY - 260)
        elements.push(
          createShapeElement('rect', {
            name: 'poster-highlights-card',
            x: pad,
            y: cardY,
            width: innerW,
            height: cardH,
            fill: p.surface,
            stroke: p.border,
            strokeWidth: 2,
            cornerRadius: 24,
            shadow: NO_SHADOW,
          })
        )
        elements.push(
          createShapeElement('rect', {
            name: 'poster-highlights-accent',
            x: pad,
            y: cardY,
            width: 10,
            height: cardH,
            fill: p.accent,
            cornerRadius: 5,
            shadow: NO_SHADOW,
          })
        )
        elements.push(
          createTextElement({
            name: 'slot:bullets',
            x: pad + 38,
            y: cardY + 32,
            width: innerW - 68,
            height: cardH - 64,
            text: (spec.bullets ?? []).join('\n'),
            fontSize: 28,
            fontFamily: f.body,
            lineHeight: 1.55,
            listStyle: 'bullet',
            fill: p.text,
            align: 'left',
            autoFit: true,
            shadow: NO_SHADOW,
          })
        )
      }

      // Bold CTA button + footer meta
      const ctaY = height - 210
      elements.push(
        createShapeElement('rect', {
          name: 'poster-cta-btn',
          x: pad,
          y: ctaY,
          width: innerW,
          height: 96,
          fill: p.primary,
          cornerRadius: 24,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: 'slot:takeaway',
          x: pad + 24,
          y: ctaY + 26,
          width: innerW - 48,
          height: 48,
          text: spec.takeaway || 'DAFTAR & KLAIM PROMO SEKARANG →',
          fontSize: 30,
          fontFamily: f.heading,
          bold: true,
          fill: p.bg,
          align: 'center',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )

      if (spec.meta) {
        elements.push(
          createTextElement({
            name: 'slot:meta',
            x: pad,
            y: height - 92,
            width: innerW,
            height: 44,
            text: spec.meta,
            fontSize: 24,
            fontFamily: f.body,
            fill: p.muted,
            align: 'center',
            autoFit: true,
            shadow: NO_SHADOW,
          })
        )
      }
    } else {
      // Landscape Cover layout (1920x1080 PPT)
      elements.push(
        createShapeElement('rect', {
          name: 'cover-accent-band',
          x: 0,
          y: 0,
          width: 22,
          height,
          fill: p.primary,
          cornerRadius: 0,
          shadow: NO_SHADOW,
        })
      )
      if (spec.image_url) {
        elements.push(
          createImageElement(spec.image_url, 800, 900, {
            name: 'slot:image',
            x: width - 660,
            y: 120,
            width: 560,
            height: height - 240,
            radius: 28,
            shadow: NO_SHADOW,
          })
        )
      } else {
        elements.push(
          createShapeElement('rect', {
            name: 'cover-deco-panel',
            x: width - 520,
            y: 110,
            width: 420,
            height: height - 220,
            fill: p.surface,
            stroke: p.border,
            strokeWidth: 2,
            cornerRadius: 32,
            shadow: NO_SHADOW,
          })
        )
        elements.push(
          createShapeElement('ellipse', {
            name: 'cover-deco-orb',
            x: width - 440,
            y: 260,
            width: 260,
            height: 260,
            fill: p.primary,
            opacity: 0.2,
            shadow: NO_SHADOW,
          })
        )
        elements.push(
          createShapeElement('ellipse', {
            name: 'cover-deco-orb-2',
            x: width - 350,
            y: 440,
            width: 180,
            height: 180,
            fill: p.secondary,
            opacity: 0.25,
            shadow: NO_SHADOW,
          })
        )
      }

      const contentW = spec.image_url ? width - 820 : width - 680
      if (spec.kicker) {
        elements.push(
          createTextElement({
            name: 'slot:kicker',
            x: 116,
            y: 220,
            width: contentW,
            height: 44,
            text: spec.kicker.toUpperCase(),
            fontSize: 24,
            fontFamily: f.body,
            bold: true,
            letterSpacing: 3,
            fill: p.primary,
            align: 'left',
            shadow: NO_SHADOW,
          })
        )
      }
      elements.push(
        createTextElement({
          name: 'slot:title',
          x: 116,
          y: 284,
          width: contentW,
          height: 240,
          text: spec.title || 'Presentation Title',
          fontSize: 78,
          fontFamily: f.heading,
          bold: true,
          lineHeight: 1.12,
          fill: p.text,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
      if (spec.subtitle) {
        elements.push(
          createTextElement({
            name: 'slot:subtitle',
            x: 116,
            y: 552,
            width: contentW,
            height: 120,
            text: spec.subtitle,
            fontSize: 30,
            fontFamily: f.body,
            lineHeight: 1.38,
            fill: p.muted,
            align: 'left',
            autoFit: true,
            shadow: NO_SHADOW,
          })
        )
      }
      elements.push(
        createLineElement({
          name: 'cover-rule',
          x: 116,
          y: height - 180,
          width: 240,
          stroke: p.accent,
          strokeWidth: 4,
          shadow: NO_SHADOW,
        })
      )
      if (spec.meta) {
        elements.push(
          createTextElement({
            name: 'slot:meta',
            x: 116,
            y: height - 150,
            width: contentW,
            height: 48,
            text: spec.meta,
            fontSize: 24,
            fontFamily: f.body,
            fill: p.muted,
            align: 'left',
            shadow: NO_SHADOW,
          })
        )
      }
    }
  } else if (layout === 'kpi_grid') {
    makeHeader(elements, brand, width, spec, slideNum, totalSlides)
    const kpis = (spec.kpis ?? []).slice(0, 4)
    const count = Math.max(1, kpis.length)
    const gap = 36
    const innerW = width - 192
    const cardW = Math.floor((innerW - gap * (count - 1)) / count)
    const cardY = 250
    const cardH = spec.takeaway ? 540 : 640
    const accents = [p.primary, p.secondary, p.accent, p.primary]

    kpis.forEach((item, idx) => {
      const cx = 96 + idx * (cardW + gap)
      const accent = accents[idx % accents.length]
      elements.push(
        createShapeElement('rect', {
          name: `kpi-card-${idx + 1}`,
          x: cx,
          y: cardY,
          width: cardW,
          height: cardH,
          fill: p.surface,
          stroke: p.border,
          strokeWidth: 2,
          cornerRadius: 24,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createShapeElement('rect', {
          name: `kpi-top-${idx + 1}`,
          x: cx + 32,
          y: cardY + 32,
          width: 64,
          height: 8,
          fill: accent,
          cornerRadius: 4,
          shadow: NO_SHADOW,
        })
      )
      if (item.icon) {
        addIconBadge(elements, item.icon, cx + cardW - 88, cardY + 28, 56, accent, `kpi-badge-${idx + 1}`)
      }
      elements.push(
        createTextElement({
          name: `slot:kpi_${idx + 1}_label`,
          x: cx + 32,
          y: cardY + 64,
          width: cardW - 64,
          height: 60,
          text: item.label,
          fontSize: 24,
          fontFamily: f.body,
          bold: true,
          fill: p.muted,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: `slot:kpi_${idx + 1}_value`,
          x: cx + 32,
          y: cardY + 148,
          width: cardW - 64,
          height: 120,
          text: item.value,
          fontSize: count <= 3 ? 68 : 54,
          fontFamily: f.heading,
          bold: true,
          fill: p.text,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
      if (item.delta) {
        elements.push(
          createTextElement({
            name: `slot:kpi_${idx + 1}_delta`,
            x: cx + 32,
            y: cardY + 286,
            width: cardW - 64,
            height: 48,
            text: item.delta,
            fontSize: 24,
            fontFamily: f.body,
            bold: true,
            fill: accent,
            align: 'left',
            autoFit: true,
            shadow: NO_SHADOW,
          })
        )
      }
      if (item.note) {
        elements.push(
          createTextElement({
            name: `slot:kpi_${idx + 1}_note`,
            x: cx + 32,
            y: cardY + 352,
            width: cardW - 64,
            height: cardH - 384,
            text: item.note,
            fontSize: 20,
            fontFamily: f.body,
            lineHeight: 1.4,
            fill: p.muted,
            align: 'left',
            autoFit: true,
            shadow: NO_SHADOW,
          })
        )
      }
    })
    makeTakeawayFooter(elements, brand, width, height, spec.takeaway)
  } else if (layout === 'agenda') {
    makeHeader(elements, brand, width, spec, slideNum, totalSlides)
    const items = (spec.bullets ?? []).slice(0, 6)
    const cols = items.length > 4 ? 2 : 1
    const rows = Math.ceil(Math.max(1, items.length) / cols)
    const innerW = width - 192
    const colGap = 40
    const rowGap = 24
    const cardW = cols === 2 ? Math.floor((innerW - colGap) / 2) : innerW
    const areaH = height - 320
    const cardH = Math.min(148, Math.floor((areaH - rowGap * (rows - 1)) / rows))

    items.forEach((text, idx) => {
      const col = cols === 2 ? idx % 2 : 0
      const row = cols === 2 ? Math.floor(idx / 2) : idx
      const cx = 96 + col * (cardW + colGap)
      const cy = 240 + row * (cardH + rowGap)
      elements.push(
        createShapeElement('rect', {
          name: `agenda-card-${idx + 1}`,
          x: cx,
          y: cy,
          width: cardW,
          height: cardH,
          fill: p.surface,
          stroke: p.border,
          strokeWidth: 1.5,
          cornerRadius: 20,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: `agenda-num-${idx + 1}`,
          x: cx + 28,
          y: cy + Math.floor((cardH - 54) / 2),
          width: 72,
          height: 54,
          text: String(idx + 1).padStart(2, '0'),
          fontSize: 38,
          fontFamily: f.heading,
          bold: true,
          fill: p.primary,
          align: 'left',
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: `slot:agenda_${idx + 1}`,
          x: cx + 116,
          y: cy + Math.floor((cardH - 54) / 2) + 4,
          width: cardW - 148,
          height: cardH - 36,
          text,
          fontSize: 28,
          fontFamily: f.body,
          bold: true,
          fill: p.text,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
    })
  } else if (layout === 'two_column') {
    makeHeader(elements, brand, width, spec, slideNum, totalSlides)
    const cols = (spec.columns ?? []).slice(0, 2)
    const gap = 48
    const innerW = width - 192
    const colW = Math.floor((innerW - gap) / 2)
    const cardY = 240
    const cardH = spec.takeaway ? height - 410 : height - 320
    const accents = [p.primary, p.secondary]

    cols.forEach((col, idx) => {
      const cx = 96 + idx * (colW + gap)
      elements.push(
        createShapeElement('rect', {
          name: `col-card-${idx + 1}`,
          x: cx,
          y: cardY,
          width: colW,
          height: cardH,
          fill: p.surface,
          stroke: p.border,
          strokeWidth: 2,
          cornerRadius: 24,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createShapeElement('rect', {
          name: `col-head-bar-${idx + 1}`,
          x: cx,
          y: cardY,
          width: colW,
          height: 10,
          fill: accents[idx % accents.length],
          cornerRadius: 6,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: `slot:col_${idx + 1}_heading`,
          x: cx + 40,
          y: cardY + 38,
          width: colW - 80,
          height: 54,
          text: col.heading,
          fontSize: 32,
          fontFamily: f.heading,
          bold: true,
          fill: accents[idx % accents.length],
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: `slot:col_${idx + 1}_bullets`,
          x: cx + 40,
          y: cardY + 114,
          width: colW - 80,
          height: cardH - 146,
          text: (col.bullets ?? []).join('\n'),
          fontSize: 25,
          fontFamily: f.body,
          lineHeight: 1.55,
          listStyle: 'bullet',
          fill: p.text,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
    })
    makeTakeawayFooter(elements, brand, width, height, spec.takeaway)
  } else if (layout === 'table') {
    makeHeader(elements, brand, width, spec, slideNum, totalSlides)
    const headers = spec.table?.headers ?? ['Item', 'Current', 'Prior', 'Variance']
    const dataRows = spec.table?.rows ?? []
    const colsCount = Math.max(1, headers.length)
    const rowsCount = Math.max(2, dataRows.length + 1)
    const tableW = width - 192
    const maxTableH = spec.takeaway ? height - 420 : height - 330
    const rowHeight = Math.max(48, Math.min(82, Math.floor(maxTableH / rowsCount)))

    const cells: TableCell[] = []
    for (let c = 0; c < colsCount; c++) {
      cells.push({ text: headers[c] ?? '', bold: true, fill: p.primary })
    }
    for (let r = 0; r < rowsCount - 1; r++) {
      const row = dataRows[r] ?? []
      const rowBg = r % 2 === 1 ? p.surface : undefined
      for (let c = 0; c < colsCount; c++) {
        cells.push({ text: row[c] ?? '', bold: c === 0, fill: rowBg })
      }
    }

    elements.push(
      createTableElement({
        name: 'slot:table',
        x: 96,
        y: 244,
        width: tableW,
        rows: rowsCount,
        cols: colsCount,
        rowHeight,
        cells,
        borderColor: p.border,
        borderWidth: 1.5,
        headerFill: p.primary,
        headerTextColor: '#FFFFFF',
        fill: p.bg,
        textColor: p.text,
        fontSize: 21,
        fontFamily: f.body,
        shadow: NO_SHADOW,
      })
    )
    makeTakeawayFooter(elements, brand, width, height, spec.takeaway)
  } else if (layout === 'chart_bar') {
    makeHeader(elements, brand, width, spec, slideNum, totalSlides)
    const chartSpec = spec.chart
    const kind: ChartKind = chartSpec?.kind ?? 'bar'
    const seriesColors = [p.primary, p.secondary, p.accent, '#10B981']
    const series =
      chartSpec?.series?.map((s, idx) => ({
        name: s.name,
        color: s.color || seriesColors[idx % seriesColors.length],
        values: s.values,
      })) ?? undefined

    const hasBullets = (spec.bullets?.length ?? 0) > 0
    const chartW = hasBullets ? Math.floor((width - 240) * 0.64) : width - 192
    const chartH = spec.takeaway ? height - 420 : height - 330

    elements.push(
      createChartElement(kind, {
        name: 'slot:chart',
        x: 96,
        y: 244,
        width: chartW,
        height: chartH,
        ...(chartSpec?.labels ? { labels: chartSpec.labels } : {}),
        ...(series ? { series } : {}),
        fill: p.surface,
        textColor: p.text,
        fontFamily: f.body,
        fontSize: 18,
        showValues: true,
        showLegend: true,
        shadow: NO_SHADOW,
      })
    )

    if (hasBullets) {
      const panelX = 96 + chartW + 40
      const panelW = width - 96 - panelX
      elements.push(
        createShapeElement('rect', {
          name: 'chart-insight-card',
          x: panelX,
          y: 244,
          width: panelW,
          height: chartH,
          fill: p.surface,
          stroke: p.border,
          strokeWidth: 2,
          cornerRadius: 24,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: 'chart-insight-heading',
          x: panelX + 32,
          y: 278,
          width: panelW - 64,
          height: 44,
          text: 'Key Insights',
          fontSize: 28,
          fontFamily: f.heading,
          bold: true,
          fill: p.primary,
          align: 'left',
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: 'slot:bullets',
          x: panelX + 32,
          y: 340,
          width: panelW - 64,
          height: chartH - 128,
          text: (spec.bullets ?? []).join('\n'),
          fontSize: 22,
          fontFamily: f.body,
          lineHeight: 1.5,
          listStyle: 'bullet',
          fill: p.text,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
    }
    makeTakeawayFooter(elements, brand, width, height, spec.takeaway)
  } else if (layout === 'timeline') {
    makeHeader(elements, brand, width, spec, slideNum, totalSlides)
    const steps = (spec.steps ?? []).slice(0, 5)
    const count = Math.max(1, steps.length)
    const gap = 28
    const innerW = width - 192
    const cardW = Math.floor((innerW - gap * (count - 1)) / count)
    const trackY = 330

    // Horizontal connecting line
    elements.push(
      createLineElement({
        name: 'timeline-track',
        x: 130,
        y: trackY,
        width: innerW - 68,
        stroke: p.border,
        strokeWidth: 4,
        shadow: NO_SHADOW,
      })
    )

    steps.forEach((step, idx) => {
      const cx = 96 + idx * (cardW + gap)
      elements.push(
        createShapeElement('ellipse', {
          name: `timeline-node-${idx + 1}`,
          x: cx + 24,
          y: trackY - 22,
          width: 44,
          height: 44,
          fill: p.primary,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: `slot:step_${idx + 1}_period`,
          x: cx + 82,
          y: trackY - 16,
          width: cardW - 88,
          height: 36,
          text: step.period,
          fontSize: 22,
          fontFamily: f.heading,
          bold: true,
          fill: p.accent,
          align: 'left',
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createShapeElement('rect', {
          name: `timeline-card-${idx + 1}`,
          x: cx,
          y: trackY + 56,
          width: cardW,
          height: 470,
          fill: p.surface,
          stroke: p.border,
          strokeWidth: 1.5,
          cornerRadius: 20,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: `slot:step_${idx + 1}_title`,
          x: cx + 26,
          y: trackY + 86,
          width: cardW - 52,
          height: 84,
          text: step.title,
          fontSize: 26,
          fontFamily: f.heading,
          bold: true,
          fill: p.text,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
      if (step.detail) {
        elements.push(
          createTextElement({
            name: `slot:step_${idx + 1}_detail`,
            x: cx + 26,
            y: trackY + 186,
            width: cardW - 52,
            height: 310,
            text: step.detail,
            fontSize: 20,
            fontFamily: f.body,
            lineHeight: 1.48,
            fill: p.muted,
            align: 'left',
            autoFit: true,
            shadow: NO_SHADOW,
          })
        )
      }
    })
  } else if (layout === 'quote') {
    elements.push(
      createShapeElement('rect', {
        name: 'quote-accent-bar',
        x: Math.floor(width / 2) - 80,
        y: 260,
        width: 160,
        height: 8,
        fill: p.primary,
        cornerRadius: 4,
        shadow: NO_SHADOW,
      })
    )
    elements.push(
      createTextElement({
        name: 'slot:title',
        x: 180,
        y: 320,
        width: width - 360,
        height: 340,
        text: spec.title || 'Key Executive Statement',
        fontSize: 58,
        fontFamily: f.heading,
        bold: true,
        lineHeight: 1.25,
        fill: p.text,
        align: 'center',
        autoFit: true,
        shadow: NO_SHADOW,
      })
    )
    if (spec.subtitle) {
      elements.push(
        createTextElement({
          name: 'slot:subtitle',
          x: 240,
          y: 700,
          width: width - 480,
          height: 70,
          text: spec.subtitle,
          fontSize: 28,
          fontFamily: f.body,
          fill: p.muted,
          align: 'center',
          shadow: NO_SHADOW,
        })
      )
    }
  } else if (layout === 'closing') {
    elements.push(
      createShapeElement('rect', {
        name: 'closing-top-bar',
        x: 0,
        y: 0,
        width,
        height: 12,
        fill: p.primary,
        cornerRadius: 0,
        shadow: NO_SHADOW,
      })
    )
    elements.push(
      createTextElement({
        name: 'slot:title',
        x: 140,
        y: 220,
        width: width - 280,
        height: 140,
        text: spec.title || 'Terima Kasih & Langkah Berikutnya',
        fontSize: 68,
        fontFamily: f.heading,
        bold: true,
        fill: p.text,
        align: 'left',
        autoFit: true,
        shadow: NO_SHADOW,
      })
    )
    if (spec.subtitle) {
      elements.push(
        createTextElement({
          name: 'slot:subtitle',
          x: 140,
          y: 374,
          width: width - 280,
          height: 64,
          text: spec.subtitle,
          fontSize: 28,
          fontFamily: f.body,
          fill: p.muted,
          align: 'left',
          shadow: NO_SHADOW,
        })
      )
    }
    if ((spec.bullets?.length ?? 0) > 0) {
      elements.push(
        createShapeElement('rect', {
          name: 'closing-steps-box',
          x: 140,
          y: 472,
          width: width - 280,
          height: 360,
          fill: p.surface,
          stroke: p.border,
          strokeWidth: 2,
          cornerRadius: 24,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: 'slot:bullets',
          x: 184,
          y: 514,
          width: width - 368,
          height: 280,
          text: (spec.bullets ?? []).join('\n'),
          fontSize: 26,
          fontFamily: f.body,
          lineHeight: 1.6,
          listStyle: 'number',
          fill: p.text,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
    }
    if (spec.meta) {
      elements.push(
        createTextElement({
          name: 'slot:meta',
          x: 140,
          y: height - 130,
          width: width - 280,
          height: 48,
          text: spec.meta,
          fontSize: 22,
          fontFamily: f.body,
          fill: p.primary,
          align: 'left',
          shadow: NO_SHADOW,
        })
      )
    }
  } else if (layout === 'bento_grid') {
    // Presenton/Gamma signature Bento Grid (4-6 icon cards)
    makeHeader(elements, brand, width, spec, slideNum, totalSlides)
    const cards = (spec.cards ?? []).slice(0, 6)
    const count = Math.max(1, cards.length)
    const cols = count <= 4 ? 2 : 3
    const rows = Math.ceil(count / cols)
    const innerW = width - 192
    const gapX = 32
    const gapY = 28
    const cardW = Math.floor((innerW - gapX * (cols - 1)) / cols)
    const topY = 236
    const areaH = (spec.takeaway ? height - 156 : height - 76) - topY
    const cardH = Math.floor((areaH - gapY * (rows - 1)) / rows)
    const accents = [p.primary, p.secondary, p.accent, p.primary, p.secondary, p.accent]

    cards.forEach((card, idx) => {
      const col = idx % cols
      const row = Math.floor(idx / cols)
      const cx = 96 + col * (cardW + gapX)
      const cy = topY + row * (cardH + gapY)
      const accent = accents[idx % accents.length]

      elements.push(
        createShapeElement('rect', {
          name: `bento-card-${idx + 1}`,
          x: cx,
          y: cy,
          width: cardW,
          height: cardH,
          fill: p.surface,
          stroke: p.border,
          strokeWidth: 2,
          cornerRadius: 24,
          shadow: NO_SHADOW,
        })
      )

      const hasIcon = addIconBadge(elements, card.icon || 'sparkles', cx + 30, cy + 28, 56, accent, `bento-icon-${idx + 1}`)
      if (card.badge) {
        elements.push(
          createTextElement({
            name: `slot:bento_${idx + 1}_badge`,
            x: cx + cardW - 190,
            y: cy + 36,
            width: 160,
            height: 36,
            text: card.badge.toUpperCase(),
            fontSize: 16,
            fontFamily: f.body,
            bold: true,
            letterSpacing: 1.5,
            fill: accent,
            align: 'right',
            shadow: NO_SHADOW,
          })
        )
      }

      const titleY = hasIcon ? cy + 102 : cy + 34
      elements.push(
        createTextElement({
          name: `slot:bento_${idx + 1}_title`,
          x: cx + 30,
          y: titleY,
          width: cardW - 60,
          height: 52,
          text: card.title,
          fontSize: 28,
          fontFamily: f.heading,
          bold: true,
          fill: p.text,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: `slot:bento_${idx + 1}_detail`,
          x: cx + 30,
          y: titleY + 56,
          width: cardW - 60,
          height: Math.max(60, cardH - (titleY - cy) - 76),
          text: card.detail,
          fontSize: 21,
          fontFamily: f.body,
          lineHeight: 1.45,
          fill: p.muted,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
    })
    makeTakeawayFooter(elements, brand, width, height, spec.takeaway)
  } else if (layout === 'split_hero') {
    // Presenton Momentum 50/50 Split Hero + Narrative + Mini KPIs
    const splitX = Math.round(width * 0.52)
    elements.push(
      createShapeElement('rect', {
        name: 'split-top-bar',
        x: 0,
        y: 0,
        width,
        height: 8,
        fill: p.primary,
        cornerRadius: 0,
        shadow: NO_SHADOW,
      })
    )
    if (spec.kicker) {
      elements.push(
        createTextElement({
          name: 'slot:kicker',
          x: 96,
          y: 88,
          width: splitX - 140,
          height: 36,
          text: spec.kicker.toUpperCase(),
          fontSize: 20,
          fontFamily: f.body,
          bold: true,
          letterSpacing: 2.5,
          fill: p.primary,
          align: 'left',
          shadow: NO_SHADOW,
        })
      )
    }
    elements.push(
      createTextElement({
        name: 'slot:title',
        x: 96,
        y: 136,
        width: splitX - 140,
        height: 180,
        text: spec.title || 'Strategic Overview',
        fontSize: 56,
        fontFamily: f.heading,
        bold: true,
        lineHeight: 1.12,
        fill: p.text,
        align: 'left',
        autoFit: true,
        shadow: NO_SHADOW,
      })
    )
    if (spec.subtitle) {
      elements.push(
        createTextElement({
          name: 'slot:subtitle',
          x: 96,
          y: 332,
          width: splitX - 140,
          height: 110,
          text: spec.subtitle,
          fontSize: 25,
          fontFamily: f.body,
          lineHeight: 1.45,
          fill: p.muted,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
    }
    if ((spec.bullets?.length ?? 0) > 0) {
      elements.push(
        createTextElement({
          name: 'slot:bullets',
          x: 96,
          y: 460,
          width: splitX - 140,
          height: 300,
          text: (spec.bullets ?? []).join('\n'),
          fontSize: 24,
          fontFamily: f.body,
          lineHeight: 1.55,
          listStyle: 'bullet',
          fill: p.text,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
    }
    const miniKpis = (spec.kpis ?? []).slice(0, 3)
    if (miniKpis.length > 0) {
      const kw = Math.floor((splitX - 140 - 20 * (miniKpis.length - 1)) / miniKpis.length)
      miniKpis.forEach((k, i) => {
        const kx = 96 + i * (kw + 20)
        elements.push(
          createShapeElement('rect', {
            name: `split-kpi-${i + 1}`,
            x: kx,
            y: height - 230,
            width: kw,
            height: 146,
            fill: p.surface,
            stroke: p.border,
            strokeWidth: 1.5,
            cornerRadius: 18,
            shadow: NO_SHADOW,
          })
        )
        elements.push(
          createTextElement({
            name: `slot:split_kpi_${i + 1}_val`,
            x: kx + 20,
            y: height - 206,
            width: kw - 40,
            height: 58,
            text: k.value,
            fontSize: 38,
            fontFamily: f.heading,
            bold: true,
            fill: p.primary,
            align: 'left',
            autoFit: true,
            shadow: NO_SHADOW,
          })
        )
        elements.push(
          createTextElement({
            name: `slot:split_kpi_${i + 1}_lbl`,
            x: kx + 20,
            y: height - 142,
            width: kw - 40,
            height: 44,
            text: k.label,
            fontSize: 18,
            fontFamily: f.body,
            fill: p.muted,
            align: 'left',
            autoFit: true,
            shadow: NO_SHADOW,
          })
        )
      })
    }

    const rightW = width - splitX - 84
    if (spec.image_url) {
      elements.push(
        createImageElement(spec.image_url, rightW, height - 172, {
          name: 'slot:image',
          x: splitX,
          y: 88,
          width: rightW,
          height: height - 172,
          radius: 28,
          shadow: NO_SHADOW,
        })
      )
    } else {
      elements.push(
        createShapeElement('rect', {
          name: 'split-visual-card',
          x: splitX,
          y: 88,
          width: rightW,
          height: height - 172,
          fill: p.surface,
          stroke: p.border,
          strokeWidth: 2,
          cornerRadius: 28,
          shadow: NO_SHADOW,
        })
      )
      addIconBadge(elements, 'bar-chart-3', splitX + Math.round(rightW / 2) - 64, Math.round(height / 2) - 64, 128, p.primary, 'split-hero-icon')
    }
  } else if (layout === 'metrics_chart') {
    // Presenton Executive KPI Stack (left) + Native Chart (right)
    makeHeader(elements, brand, width, spec, slideNum, totalSlides)
    const kpis = (spec.kpis ?? []).slice(0, 3)
    const leftW = 540
    const topY = 238
    const areaH = (spec.takeaway ? height - 156 : height - 76) - topY
    const gap = 22
    const kpiCount = Math.max(1, kpis.length)
    const cardH = Math.floor((areaH - gap * (kpiCount - 1)) / kpiCount)
    const accents = [p.primary, p.secondary, p.accent]

    kpis.forEach((item, idx) => {
      const cy = topY + idx * (cardH + gap)
      const accent = accents[idx % accents.length]
      elements.push(
        createShapeElement('rect', {
          name: `mc-kpi-${idx + 1}`,
          x: 96,
          y: cy,
          width: leftW,
          height: cardH,
          fill: p.surface,
          stroke: p.border,
          strokeWidth: 2,
          cornerRadius: 20,
          shadow: NO_SHADOW,
        })
      )
      addIconBadge(elements, item.icon || 'trending-up', 124, cy + Math.floor((cardH - 56) / 2), 56, accent, `mc-icon-${idx + 1}`)
      elements.push(
        createTextElement({
          name: `slot:mc_${idx + 1}_label`,
          x: 200,
          y: cy + 24,
          width: leftW - 126,
          height: 36,
          text: item.label,
          fontSize: 20,
          fontFamily: f.body,
          bold: true,
          fill: p.muted,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: `slot:mc_${idx + 1}_value`,
          x: 200,
          y: cy + 62,
          width: leftW - 126,
          height: 66,
          text: item.value,
          fontSize: 44,
          fontFamily: f.heading,
          bold: true,
          fill: p.text,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
      if (item.delta) {
        elements.push(
          createTextElement({
            name: `slot:mc_${idx + 1}_delta`,
            x: 200,
            y: cy + cardH - 46,
            width: leftW - 126,
            height: 32,
            text: item.delta,
            fontSize: 20,
            fontFamily: f.body,
            bold: true,
            fill: accent,
            align: 'left',
            shadow: NO_SHADOW,
          })
        )
      }
    })

    const chartX = 96 + leftW + 40
    const chartW = width - 96 - chartX
    const chartSpec = spec.chart
    const kind: ChartKind = chartSpec?.kind ?? 'bar'
    const seriesColors = [p.primary, p.secondary, p.accent, '#10B981']
    const series =
      chartSpec?.series?.map((s, idx) => ({
        name: s.name,
        color: s.color || seriesColors[idx % seriesColors.length],
        values: s.values,
      })) ?? undefined

    elements.push(
      createChartElement(kind, {
        name: 'slot:chart',
        x: chartX,
        y: topY,
        width: chartW,
        height: areaH,
        ...(chartSpec?.labels ? { labels: chartSpec.labels } : {}),
        ...(series ? { series } : {}),
        fill: p.surface,
        textColor: p.text,
        fontFamily: f.body,
        fontSize: 18,
        showValues: true,
        showLegend: true,
        shadow: NO_SHADOW,
      })
    )
    makeTakeawayFooter(elements, brand, width, height, spec.takeaway)
  } else if (layout === 'comparison_matrix') {
    // 3-Pillar Strategic Matrix (highlighted center card + icons)
    makeHeader(elements, brand, width, spec, slideNum, totalSlides)
    const cols = (spec.columns ?? []).slice(0, 3)
    const count = Math.max(1, cols.length)
    const gap = 36
    const innerW = width - 192
    const colW = Math.floor((innerW - gap * (count - 1)) / count)
    const cardY = 238
    const cardH = (spec.takeaway ? height - 156 : height - 76) - cardY
    const accents = [p.secondary, p.primary, p.accent]

    cols.forEach((col, idx) => {
      const cx = 96 + idx * (colW + gap)
      const highlighted = count === 3 && idx === 1
      const accent = accents[idx % accents.length]
      elements.push(
        createShapeElement('rect', {
          name: `matrix-col-${idx + 1}`,
          x: cx,
          y: cardY,
          width: colW,
          height: cardH,
          fill: p.surface,
          stroke: highlighted ? p.primary : p.border,
          strokeWidth: highlighted ? 3.5 : 1.5,
          cornerRadius: 24,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createShapeElement('rect', {
          name: `matrix-bar-${idx + 1}`,
          x: cx,
          y: cardY,
          width: colW,
          height: 10,
          fill: accent,
          cornerRadius: 6,
          shadow: NO_SHADOW,
        })
      )
      addIconBadge(elements, col.icon || (highlighted ? 'star' : 'layers'), cx + 32, cardY + 34, 56, accent, `matrix-icon-${idx + 1}`)
      if (col.badge) {
        elements.push(
          createTextElement({
            name: `slot:matrix_${idx + 1}_badge`,
            x: cx + colW - 210,
            y: cardY + 42,
            width: 178,
            height: 36,
            text: col.badge.toUpperCase(),
            fontSize: 16,
            fontFamily: f.body,
            bold: true,
            letterSpacing: 1.5,
            fill: accent,
            align: 'right',
            shadow: NO_SHADOW,
          })
        )
      }
      elements.push(
        createTextElement({
          name: `slot:matrix_${idx + 1}_heading`,
          x: cx + 32,
          y: cardY + 108,
          width: colW - 64,
          height: 54,
          text: col.heading,
          fontSize: 30,
          fontFamily: f.heading,
          bold: true,
          fill: p.text,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: `slot:matrix_${idx + 1}_bullets`,
          x: cx + 32,
          y: cardY + 178,
          width: colW - 64,
          height: cardH - 210,
          text: (col.bullets ?? []).join('\n'),
          fontSize: 22,
          fontFamily: f.body,
          lineHeight: 1.55,
          listStyle: 'bullet',
          fill: p.muted,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
    })
    makeTakeawayFooter(elements, brand, width, height, spec.takeaway)
  } else if (layout === 'waterfall_bridge') {
    // Clean-Room Native Vector Financial Waterfall Bridge Chart
    makeHeader(elements, brand, width, spec, slideNum, totalSlides)
    const rawSteps: WaterfallStep[] =
      spec.waterfall && spec.waterfall.length >= 2
        ? spec.waterfall.slice(0, 9)
        : [
            { label: 'Periode Lalu', value: 10.2, kind: 'start', display: 'Rp 10,2 M' },
            { label: 'Ekspansi B2B', value: 4.8, kind: 'delta', display: '+Rp 4,8 M' },
            { label: 'Kenaikan HPP', value: -1.8, kind: 'delta', display: '-Rp 1,8 M' },
            { label: 'Efisiensi OPEX', value: 1.2, kind: 'delta', display: '+Rp 1,2 M' },
            { label: 'Realisasi Q4', value: 14.4, kind: 'total', display: 'Rp 14,4 M' },
          ]

    const chartX = 112
    const chartY = 250
    const chartW = width - 224
    const chartH = (spec.takeaway ? height - 170 : height - 96) - chartY

    // Card surface behind waterfall chart
    elements.push(
      createShapeElement('rect', {
        name: 'waterfall-surface',
        x: 96,
        y: 234,
        width: width - 192,
        height: chartH + 28,
        fill: p.surface,
        stroke: p.border,
        strokeWidth: 1.5,
        cornerRadius: 24,
        shadow: NO_SHADOW,
      })
    )

    // Compute running cumulative intervals [low, high]
    let running = 0
    const bars = rawSteps.map((st, idx) => {
      const kind = st.kind ?? (idx === 0 ? 'start' : idx === rawSteps.length - 1 ? 'total' : 'delta')
      if (kind === 'start') {
        running = st.value
        return { ...st, kind, low: Math.min(0, st.value), high: Math.max(0, st.value), endVal: st.value }
      }
      if (kind === 'total') {
        const endVal = st.value || running
        return { ...st, kind, low: Math.min(0, endVal), high: Math.max(0, endVal), endVal }
      }
      const prev = running
      running = prev + st.value
      return { ...st, kind, low: Math.min(prev, running), high: Math.max(prev, running), endVal: running }
    })

    const maxVal = Math.max(1, ...bars.map((b) => b.high)) * 1.15
    const minVal = Math.min(0, ...bars.map((b) => b.low))
    const range = Math.max(1, maxVal - minVal)
    const plotTop = chartY + 64
    const plotBottom = chartY + chartH - 84
    const plotH = Math.max(180, plotBottom - plotTop)
    const yFor = (val: number) => plotTop + Math.round(((maxVal - val) / range) * plotH)

    // 4 horizontal gridlines
    for (let g = 0; g <= 3; g++) {
      const gy = plotTop + Math.round((plotH * g) / 3)
      elements.push(
        createLineElement({
          name: `waterfall-grid-${g}`,
          x: chartX + 20,
          y: gy,
          width: chartW - 40,
          stroke: p.border,
          strokeWidth: 1,
          dashed: g < 3,
          shadow: NO_SHADOW,
        })
      )
    }

    const slotW = Math.floor((chartW - 60) / bars.length)
    const barW = Math.min(148, Math.max(64, Math.floor(slotW * 0.56)))

    bars.forEach((b, idx) => {
      const bx = chartX + 30 + idx * slotW + Math.floor((slotW - barW) / 2)
      const yTop = yFor(b.high)
      const yBot = yFor(b.low)
      const bh = Math.max(10, yBot - yTop)
      const barColor = b.kind === 'delta' ? (b.value >= 0 ? '#10B981' : '#EF4444') : p.primary

      elements.push(
        createShapeElement('rect', {
          name: `waterfall-bar-${idx + 1}`,
          x: bx,
          y: yTop,
          width: barW,
          height: bh,
          fill: barColor,
          cornerRadius: 10,
          shadow: NO_SHADOW,
        })
      )

      // Dashed bridge connector to next bar
      if (idx < bars.length - 1) {
        const nextBx = chartX + 30 + (idx + 1) * slotW + Math.floor((slotW - barW) / 2)
        const connY = yFor(b.endVal)
        elements.push(
          createLineElement({
            name: `waterfall-conn-${idx + 1}`,
            x: bx + barW,
            y: connY,
            width: Math.max(8, nextBx - (bx + barW)),
            stroke: p.muted,
            strokeWidth: 2,
            dashed: true,
            shadow: NO_SHADOW,
          })
        )
      }

      // Value label above bar
      const valText = b.display || `${b.kind === 'delta' && b.value > 0 ? '+' : ''}${b.value}`
      elements.push(
        createTextElement({
          name: `slot:wf_${idx + 1}_val`,
          x: bx - 24,
          y: Math.max(chartY + 12, yTop - 42),
          width: barW + 48,
          height: 36,
          text: valText,
          fontSize: 22,
          fontFamily: f.heading,
          bold: true,
          fill: b.kind === 'delta' ? barColor : p.text,
          align: 'center',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )

      // Bottom category label
      elements.push(
        createTextElement({
          name: `slot:wf_${idx + 1}_lbl`,
          x: bx - 28,
          y: plotBottom + 16,
          width: barW + 56,
          height: 54,
          text: b.label,
          fontSize: 19,
          fontFamily: f.body,
          bold: b.kind !== 'delta',
          fill: b.kind === 'delta' ? p.muted : p.text,
          align: 'center',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
    })

    // Compact legend top-right inside card
    const legendItems = [
      { label: 'Total / Dasar', color: p.primary },
      { label: 'Kenaikan (+)', color: '#10B981' },
      { label: 'Penurunan (-)', color: '#EF4444' },
    ]
    legendItems.forEach((lg, idx) => {
      const lx = width - 640 + idx * 180
      elements.push(
        createShapeElement('rect', {
          name: `wf-lg-dot-${idx + 1}`,
          x: lx,
          y: 254,
          width: 16,
          height: 16,
          fill: lg.color,
          cornerRadius: 4,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: `wf-lg-lbl-${idx + 1}`,
          x: lx + 24,
          y: 250,
          width: 150,
          height: 26,
          text: lg.label,
          fontSize: 16,
          fontFamily: f.body,
          fill: p.muted,
          align: 'left',
          shadow: NO_SHADOW,
        })
      )
    })

    makeTakeawayFooter(elements, brand, width, height, spec.takeaway)
  } else if (layout === 'radar_chart') {
    // Clean-Room Native Vector Multi-Axis Executive Radar / Spider Chart
    makeHeader(elements, brand, width, spec, slideNum, totalSlides)
    const radar = spec.radar ?? {
      axes: ['Profitabilitas', 'Likuiditas', 'Efisiensi', 'Pertumbuhan', 'Retensi', 'Tata Kelola'],
      max: 100,
      series: [
        { name: 'Realisasi Q4', values: [86, 78, 82, 91, 88, 84], color: p.primary },
        { name: 'Target BOD', values: [80, 75, 80, 85, 85, 80], color: p.accent },
      ],
    }

    const axes = radar.axes.slice(0, 8)
    const n = Math.max(3, axes.length)
    const maxScore = Math.max(1, radar.max ?? 100)
    const hasRightPanel = (spec.bullets?.length ?? 0) > 0 || radar.series.length > 0

    const areaTop = 238
    const areaH = (spec.takeaway ? height - 158 : height - 78) - areaTop
    const radarCardW = hasRightPanel ? Math.round((width - 232) * 0.58) : width - 192
    const cx = 96 + Math.round(radarCardW / 2)
    const cy = areaTop + Math.round(areaH / 2)
    const radius = Math.min(Math.round(radarCardW * 0.34), Math.round(areaH * 0.37))

    // Radar card surface
    elements.push(
      createShapeElement('rect', {
        name: 'radar-surface',
        x: 96,
        y: areaTop,
        width: radarCardW,
        height: areaH,
        fill: p.surface,
        stroke: p.border,
        strokeWidth: 1.5,
        cornerRadius: 24,
        shadow: NO_SHADOW,
      })
    )

    // Helper: build SVG path inside 100x100 normalized box centered at (50,50) with max radius 50
    const buildRadarPath = (ratios: number[]) =>
      ratios
        .map((r, i) => {
          const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n
          const px = 50 + Math.cos(ang) * 50 * r
          const py = 50 + Math.sin(ang) * 50 * r
          return `${i === 0 ? 'M' : 'L'} ${px.toFixed(2)} ${py.toFixed(2)}`
        })
        .join(' ') + ' Z'

    // Concentric polygon grid rings (25%, 50%, 75%, 100%)
    for (const frac of [0.25, 0.5, 0.75, 1]) {
      const ringD = buildRadarPath(Array.from({ length: n }, () => frac))
      elements.push(
        createShapeElement('path', {
          name: `radar-ring-${Math.round(frac * 100)}`,
          x: cx - radius,
          y: cy - radius,
          width: radius * 2,
          height: radius * 2,
          fill: 'transparent',
          stroke: p.border,
          strokeWidth: frac === 1 ? 1.8 : 1,
          pathData: ringD,
          shadow: NO_SHADOW,
        })
      )
    }

    // Radial spokes + outer axis labels
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n
      const deg = (ang * 180) / Math.PI
      elements.push(
        createLineElement({
          name: `radar-spoke-${i + 1}`,
          x: cx,
          y: cy,
          width: radius,
          rotation: deg,
          stroke: p.border,
          strokeWidth: 1.2,
          shadow: NO_SHADOW,
        })
      )
      const lx = cx + Math.cos(ang) * (radius + 54)
      const ly = cy + Math.sin(ang) * (radius + 42)
      elements.push(
        createTextElement({
          name: `slot:radar_axis_${i + 1}`,
          x: Math.round(lx - 90),
          y: Math.round(ly - 18),
          width: 180,
          height: 36,
          text: axes[i],
          fontSize: 19,
          fontFamily: f.body,
          bold: true,
          fill: p.text,
          align: 'center',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
    }

    // Data series polygons + dots
    const seriesColors = [p.primary, p.accent, p.secondary]
    radar.series.slice(0, 3).forEach((s, sIdx) => {
      const col = s.color || seriesColors[sIdx % seriesColors.length]
      const ratios = Array.from({ length: n }, (_, i) => Math.min(1, Math.max(0.05, (s.values[i] ?? 0) / maxScore)))
      const polyD = buildRadarPath(ratios)

      // Translucent fill polygon
      elements.push(
        createShapeElement('path', {
          name: `radar-fill-${sIdx + 1}`,
          x: cx - radius,
          y: cy - radius,
          width: radius * 2,
          height: radius * 2,
          fill: col,
          opacity: sIdx === 0 ? 0.24 : 0.14,
          stroke: 'transparent',
          strokeWidth: 0,
          pathData: polyD,
          shadow: NO_SHADOW,
        })
      )
      // Crisp outline stroke polygon
      elements.push(
        createShapeElement('path', {
          name: `radar-stroke-${sIdx + 1}`,
          x: cx - radius,
          y: cy - radius,
          width: radius * 2,
          height: radius * 2,
          fill: 'transparent',
          stroke: col,
          strokeWidth: 2.5,
          pathData: polyD,
          shadow: NO_SHADOW,
        })
      )
      // Vertex dots
      ratios.forEach((r, i) => {
        const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n
        const vx = cx + Math.cos(ang) * radius * r
        const vy = cy + Math.sin(ang) * radius * r
        elements.push(
          createShapeElement('ellipse', {
            name: `radar-dot-${sIdx + 1}-${i + 1}`,
            x: Math.round(vx - 6),
            y: Math.round(vy - 6),
            width: 12,
            height: 12,
            fill: col,
            shadow: NO_SHADOW,
          })
        )
      })
    })

    // Right panel: legend + key insights
    if (hasRightPanel) {
      const rx = 96 + radarCardW + 36
      const rw = width - 96 - rx
      elements.push(
        createShapeElement('rect', {
          name: 'radar-insight-card',
          x: rx,
          y: areaTop,
          width: rw,
          height: areaH,
          fill: p.surface,
          stroke: p.border,
          strokeWidth: 1.5,
          cornerRadius: 24,
          shadow: NO_SHADOW,
        })
      )
      elements.push(
        createTextElement({
          name: 'radar-panel-heading',
          x: rx + 32,
          y: areaTop + 30,
          width: rw - 64,
          height: 44,
          text: 'Ringkasan Dimensi',
          fontSize: 28,
          fontFamily: f.heading,
          bold: true,
          fill: p.primary,
          align: 'left',
          shadow: NO_SHADOW,
        })
      )

      // Legend items
      radar.series.slice(0, 3).forEach((s, sIdx) => {
        const col = s.color || seriesColors[sIdx % seriesColors.length]
        const ly = areaTop + 92 + sIdx * 38
        elements.push(
          createShapeElement('rect', {
            name: `radar-lg-${sIdx + 1}`,
            x: rx + 32,
            y: ly + 6,
            width: 18,
            height: 18,
            fill: col,
            cornerRadius: 5,
            shadow: NO_SHADOW,
          })
        )
        const avg = s.values.length ? Math.round(s.values.reduce((a, b) => a + b, 0) / s.values.length) : 0
        elements.push(
          createTextElement({
            name: `slot:radar_series_${sIdx + 1}`,
            x: rx + 62,
            y: ly,
            width: rw - 94,
            height: 32,
            text: `${s.name} (Rata-rata: ${avg}/${maxScore})`,
            fontSize: 20,
            fontFamily: f.body,
            bold: true,
            fill: p.text,
            align: 'left',
            autoFit: true,
            shadow: NO_SHADOW,
          })
        )
      })

      const insightY = areaTop + 108 + radar.series.slice(0, 3).length * 38
      const insightLines =
        (spec.bullets?.length ?? 0) > 0
          ? spec.bullets!
          : axes.slice(0, 5).map((ax, i) => `${ax}: ${radar.series[0]?.values[i] ?? 0}/${maxScore}`)
      elements.push(
        createTextElement({
          name: 'slot:bullets',
          x: rx + 32,
          y: insightY,
          width: rw - 64,
          height: Math.max(120, areaTop + areaH - insightY - 28),
          text: insightLines.join('\n'),
          fontSize: 21,
          fontFamily: f.body,
          lineHeight: 1.55,
          listStyle: 'bullet',
          fill: p.muted,
          align: 'left',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
    }

    makeTakeawayFooter(elements, brand, width, height, spec.takeaway)
  } else if (layout === 'golden_circle') {
    // Editorial Strategic Framework: Nested Golden Circle (Why / How / What)
    const sx = width / 1920
    const sy = height / 1080
    elements.push(
      createShapeElement('rect', {
        name: 'decor-gc-canvas-bg',
        x: 0,
        y: 0,
        width,
        height,
        fill: '#FFFFFF',
        shadow: NO_SHADOW,
      })
    )
    const ringCards: BentoCardSpec[] =
      spec.cards && spec.cards.length >= 3
        ? spec.cards.slice(0, 3)
        : [
            { title: 'Why', badge: 'Purpose', detail: spec.bullets?.[0] || 'Alasan fundamental organisasi hadir dan nilai inti yang diperjuangkan.' },
            { title: 'How', badge: 'Process', detail: spec.bullets?.[1] || 'Sistem kerja, kapabilitas unik, dan disiplin eksekusi yang membedakan.' },
            { title: 'What', badge: 'Result', detail: spec.bullets?.[2] || 'Produk, layanan, dan dampak finansial terukur bagi pemangku kepentingan.' },
          ]

    const outerGold = p.accent || '#E2A829'
    const midDark = '#0A0B0E'
    const coreSlate = '#3D3E3F'
    const arcSvg = (cx: number, cy: number, r: number, fill: string) =>
      `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/></svg>`, 'utf8').toString('base64')}`

    elements.push(
      createImageElement(arcSvg(642, 540, 1250, outerGold), width, height, { name: 'decor-gc-outer', x: 0, y: 0, width, height, shadow: NO_SHADOW }),
      createImageElement(arcSvg(365, 540, 930, midDark), width, height, { name: 'decor-gc-mid', x: 0, y: 0, width, height, shadow: NO_SHADOW }),
      createImageElement(arcSvg(-152, 540, 862, '#FFFFFF'), width, height, { name: 'decor-gc-inner', x: 0, y: 0, width, height, shadow: NO_SHADOW }),
      createShapeElement('ellipse', {
        name: 'gc-core-circle',
        x: Math.round(138 * sx),
        y: Math.round(352 * sy),
        width: Math.round(496 * sx),
        height: Math.round(496 * sy),
        fill: coreSlate,
        shadow: NO_SHADOW,
      }),
      createTextElement({
        name: 'slot:title',
        x: Math.round(96 * sx),
        y: Math.round(140 * sy),
        width: Math.round(480 * sx),
        height: Math.round(180 * sy),
        text: spec.title || 'Value\nProposition',
        fontFamily: 'Playfair Display',
        fontSize: Math.round(74 * sy),
        bold: true,
        fill: '#111111',
        lineHeight: 1.06,
        autoFit: true,
        shadow: NO_SHADOW,
      }),
      createLineElement({
        name: 'gc-desc-bar',
        x: Math.round(112 * sx),
        y: Math.round(786 * sy),
        width: Math.round(42 * sy),
        rotation: 90,
        stroke: '#111111',
        strokeWidth: 3,
        shadow: NO_SHADOW,
      }),
      createTextElement({
        name: 'slot:subtitle',
        x: Math.round(104 * sx),
        y: Math.round(858 * sy),
        width: Math.round(280 * sx),
        height: Math.round(120 * sy),
        text: spec.subtitle || 'Detailed\ndescription\nof headline',
        fontFamily: f.body,
        fontSize: Math.round(26 * sy),
        fill: '#111111',
        lineHeight: 1.3,
        autoFit: true,
        shadow: NO_SHADOW,
      }),
      createTextElement({
        name: 'slot:meta',
        x: Math.round(96 * sx),
        y: Math.round(1014 * sy),
        width: Math.round(460 * sx),
        height: Math.round(28 * sy),
        text: spec.meta || 'Strategic Framework The Golden Circle',
        fontFamily: f.body,
        fontSize: Math.round(18 * sy),
        bold: true,
        fill: '#111111',
        shadow: NO_SHADOW,
      })
    )

    const lockups = [
      { cx: 386, labelColor: '#FFFFFF', pillBg: '#FFFFFF', pillTxt: '#111111', bodyColor: '#E5E7EB', bodyW: 400 },
      { cx: 1005, labelColor: '#FFFFFF', pillBg: '#FFFFFF', pillTxt: '#111111', bodyColor: '#E5E7EB', bodyW: 430 },
      { cx: 1580, labelColor: '#111111', pillBg: '#0A0A0A', pillTxt: '#FFFFFF', bodyColor: '#111111', bodyW: 430 },
    ]

    lockups.forEach((lk, i) => {
      const card = ringCards[i]
      const pillW = 172
      const labelW = 160
      const gap = 16
      const startX = lk.cx - (labelW + gap + pillW) / 2
      elements.push(
        createTextElement({
          name: `gc-ring-${i + 1}-title`,
          x: Math.round(startX * sx),
          y: Math.round(492 * sy),
          width: Math.round(labelW * sx),
          height: Math.round(64 * sy),
          text: card.title,
          fontFamily: 'Playfair Display',
          fontSize: Math.round(50 * sy),
          bold: true,
          fill: lk.labelColor,
          align: 'right',
          autoFit: true,
          shadow: NO_SHADOW,
        }),
        createShapeElement('rect', {
          name: `gc-ring-${i + 1}-pill-bg`,
          x: Math.round((startX + labelW + gap) * sx),
          y: Math.round(492 * sy),
          width: Math.round(pillW * sx),
          height: Math.round(62 * sy),
          cornerRadius: Math.round(31 * sy),
          fill: lk.pillBg,
          shadow: NO_SHADOW,
        }),
        createTextElement({
          name: `gc-ring-${i + 1}-pill-txt`,
          x: Math.round((startX + labelW + gap) * sx),
          y: Math.round(507 * sy),
          width: Math.round(pillW * sx),
          height: Math.round(32 * sy),
          text: card.badge || (i === 0 ? 'Purpose' : i === 1 ? 'Process' : 'Result'),
          fontFamily: f.body,
          fontSize: Math.round(24 * sy),
          bold: true,
          fill: lk.pillTxt,
          align: 'center',
          autoFit: true,
          shadow: NO_SHADOW,
        }),
        createTextElement({
          name: `gc-ring-${i + 1}-detail`,
          x: Math.round((lk.cx - lk.bodyW / 2) * sx),
          y: Math.round(594 * sy),
          width: Math.round(lk.bodyW * sx),
          height: Math.round(140 * sy),
          text: card.detail,
          fontFamily: f.body,
          fontSize: Math.round(21 * sy),
          fill: lk.bodyColor,
          align: 'center',
          lineHeight: 1.4,
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )
    })

    elements.push(
      createLineElement({
        name: 'gc-right-guide',
        x: Math.round(1848 * sx),
        y: 0,
        width: height,
        rotation: 90,
        stroke: '#B8B8B8',
        strokeWidth: 1.5,
        shadow: NO_SHADOW,
      }),
      createTextElement({
        name: 'gc-page-num',
        x: Math.round(1830 * sx),
        y: Math.round(1012 * sy),
        width: Math.round(36 * sx),
        height: Math.round(26 * sy),
        text: String(slideNum),
        fontFamily: f.body,
        fontSize: Math.round(18 * sy),
        bold: true,
        fill: '#111111',
        align: 'center',
        shadow: NO_SHADOW,
      })
    )
  } else {
    // Default: 'bullets'
    makeHeader(elements, brand, width, spec, slideNum, totalSlides)
    const hasImage = Boolean(spec.image_url)
    const cardW = hasImage ? Math.floor((width - 240) * 0.62) : width - 192
    const cardH = spec.takeaway ? height - 420 : height - 330

    elements.push(
      createShapeElement('rect', {
        name: 'bullets-card',
        x: 96,
        y: 244,
        width: cardW,
        height: cardH,
        fill: p.surface,
        stroke: p.border,
        strokeWidth: 2,
        cornerRadius: 24,
        shadow: NO_SHADOW,
      })
    )
    elements.push(
      createTextElement({
        name: 'slot:bullets',
        x: 142,
        y: 288,
        width: cardW - 92,
        height: cardH - 88,
        text: (spec.bullets ?? ['Tambahkan poin utama di sini']).join('\n'),
        fontSize: 28,
        fontFamily: f.body,
        lineHeight: 1.6,
        listStyle: 'bullet',
        fill: p.text,
        align: 'left',
        autoFit: true,
        shadow: NO_SHADOW,
      })
    )

    if (spec.image_url) {
      const imgX = 96 + cardW + 44
      const imgW = width - 96 - imgX
      elements.push(
        createImageElement(spec.image_url, 800, 600, {
          name: 'slot:image',
          x: imgX,
          y: 244,
          width: imgW,
          height: cardH,
          radius: 24,
          shadow: NO_SHADOW,
        })
      )
    }
    makeTakeawayFooter(elements, brand, width, height, spec.takeaway)
  }

  const page = createPage({ type: 'solid', color: p.bg })
  page.elements = elements
  if (spec.notes) page.notes = spec.notes
  return page
}

export interface CompactSlideOutline {
  slide: number
  pageId: string
  title: string
  texts: { id: string; slot?: string; text: string }[]
  tableCount: number
  chartCount: number
  imageCount: number
  notes?: string
}

/**
 * Extracts a compact, token-efficient outline of a NAIXTE deck.
 * Strips coordinates, shadows, base64 thumbnails, and canvas chrome.
 */
export function extractDeckOutline(pages: PageData[]): CompactSlideOutline[] {
  return pages.map((page, index) => {
    const texts: { id: string; slot?: string; text: string }[] = []
    let tableCount = 0
    let chartCount = 0
    let imageCount = 0

    for (const el of page.elements ?? []) {
      if (el.type === 'text') {
        const t = el as TextElement
        const trimmed = (t.text ?? '').trim()
        if (trimmed) {
          texts.push({
            id: t.id,
            ...(t.name ? { slot: t.name } : {}),
            text: trimmed.length > 220 ? `${trimmed.slice(0, 220)}…` : trimmed,
          })
        }
      } else if (el.type === 'table') {
        tableCount++
      } else if (el.type === 'chart') {
        chartCount++
      } else if (el.type === 'image') {
        imageCount++
      }
    }

    const titleItem =
      texts.find((t) => t.slot === 'slot:title') ??
      texts.find((t) => t.slot !== 'slot:kicker' && t.slot !== 'slide-number') ??
      texts[0]

    return {
      slide: index + 1,
      pageId: page.id,
      title: titleItem?.text.split('\n')[0].slice(0, 90) || `Slide ${index + 1}`,
      texts,
      tableCount,
      chartCount,
      imageCount,
      ...(page.notes ? { notes: page.notes.slice(0, 200) } : {}),
    }
  })
}

/**
 * 1-Click Re-Theme Engine (Presenton-style):
 * Recolors backgrounds, card surfaces, accents, vector icons, typography,
 * native tables, and native charts across ALL slides in a deck while keeping
 * every text, coordinate, image, and page.id intact.
 */
export function rethemeDeckPages(pages: PageData[], brand: BrandProfile): PageData[] {
  const { palette: p, fonts: f } = brand
  const accents = [p.primary, p.secondary, p.accent]
  const chartColors = [p.primary, p.secondary, p.accent, '#10B981']
  const stamp = formatHlc(Date.now(), 0, 'naixte-mcp-agent')

  const pickAccentByName = (name: string): string => {
    const numMatch = name.match(/(\d+)/)
    if (numMatch) {
      const idx = Math.max(0, Number(numMatch[1]) - 1)
      return accents[idx % accents.length]
    }
    if (name.includes('takeaway') || name.includes('accent')) return p.accent
    if (name.includes('orb-2') || name.includes('col-2')) return p.secondary
    return p.primary
  }

  return pages.map((page) => {
    const cloned = JSON.parse(JSON.stringify(page)) as PageData
    cloned.background = { type: 'solid', color: p.bg }
    cloned._pm = stamp

    const hasPosterCta = (cloned.elements ?? []).some((e) => e.name === 'poster-cta-btn')

    cloned.elements = (cloned.elements ?? []).map((el) => {
      const name = el.name ?? ''
      const stamped = { ...el, _m: stamp }

      if (stamped.type === 'text') {
        const t = stamped as TextElement
        const isHeading =
          name === 'slot:title' ||
          name.endsWith('_title') ||
          name.endsWith('_heading') ||
          name.endsWith('_value') ||
          name.endsWith('_val') ||
          name.startsWith('agenda-num-') ||
          (t.bold && t.fontSize >= 28)

        t.fontFamily = isHeading ? f.heading : f.body

        if (hasPosterCta && name === 'slot:takeaway') {
          t.fill = p.bg
        } else if (
          name === 'slot:kicker' ||
          name === 'chart-insight-heading' ||
          name.startsWith('agenda-num-') ||
          name.endsWith('_val') ||
          (name === 'slot:meta' && cloned.elements.some((e) => e.name === 'closing-top-bar'))
        ) {
          t.fill = p.primary
        } else if (name.endsWith('_delta') || name.endsWith('_badge') || name.endsWith('_period')) {
          t.fill = pickAccentByName(name)
        } else if (name.includes('col_') && name.endsWith('_heading')) {
          t.fill = pickAccentByName(name)
        } else if (
          name === 'slot:subtitle' ||
          name === 'slide-number' ||
          name === 'slot:meta' ||
          name.endsWith('_label') ||
          name.endsWith('_lbl') ||
          name.endsWith('_note') ||
          name.endsWith('_detail') ||
          name.startsWith('slot:matrix_') && name.endsWith('_bullets')
        ) {
          t.fill = p.muted
        } else {
          t.fill = p.text
        }
        return t
      }

      if (stamped.type === 'path') {
        const sh = stamped as ShapeElement
        if (name.endsWith('-icon')) {
          sh.stroke = pickAccentByName(name)
          sh.fill = 'transparent'
        } else {
          sh.fill = p.primary
        }
        return sh
      }

      if (['rect', 'ellipse', 'triangle', 'star', 'polygon'].includes(stamped.type)) {
        const sh = stamped as ShapeElement
        if (name.endsWith('-bg') && sh.opacity < 0.5) {
          sh.fill = pickAccentByName(name)
        } else if (
          name.includes('header-accent') ||
          name.includes('cover-accent-band') ||
          name.includes('poster-top-bar') ||
          name.includes('poster-cta-btn') ||
          name.includes('split-top-bar') ||
          name.includes('closing-top-bar') ||
          name.includes('quote-accent-bar') ||
          name.startsWith('timeline-node-')
        ) {
          sh.fill = p.primary
        } else if (
          name.includes('takeaway-bar') ||
          name.includes('poster-highlights-accent')
        ) {
          sh.fill = p.accent
        } else if (
          name.startsWith('kpi-top-') ||
          name.startsWith('col-head-bar-') ||
          name.startsWith('matrix-bar-') ||
          name.includes('orb')
        ) {
          sh.fill = pickAccentByName(name)
        } else if (name === 'poster-kicker-pill') {
          sh.fill = p.surface
          sh.stroke = p.primary
        } else if (name === 'matrix-col-2' && sh.strokeWidth >= 3) {
          sh.fill = p.surface
          sh.stroke = p.primary
        } else {
          // Default card/panel surface
          sh.fill = p.surface
          if (sh.stroke && sh.stroke !== 'transparent') sh.stroke = p.border
        }
        return sh
      }

      if (stamped.type === 'line') {
        const ln = stamped as LineElement
        ln.stroke = name === 'cover-rule' ? p.accent : p.border
        return ln
      }

      if (stamped.type === 'table') {
        const tb = stamped as TableElement
        tb.headerFill = p.primary
        tb.headerTextColor = '#FFFFFF'
        tb.fill = p.bg
        tb.textColor = p.text
        tb.borderColor = p.border
        tb.fontFamily = f.body
        tb.cells = tb.cells.map((cell, idx) => {
          const row = Math.floor(idx / tb.cols)
          if (row === 0) return { ...cell, fill: p.primary }
          return { ...cell, fill: row % 2 === 0 ? p.surface : undefined }
        })
        return tb
      }

      if (stamped.type === 'chart') {
        const ch = stamped as ChartElement
        ch.fill = p.surface
        ch.textColor = p.text
        ch.fontFamily = f.body
        ch.series = ch.series.map((s, idx) => ({
          ...s,
          color: chartColors[idx % chartColors.length],
        }))
        return ch
      }

      return stamped
    })

    return cloned
  })
}

const DEFAULT_REFLOW_ICONS = ['rocket', 'zap', 'star', 'shield', 'trending-up', 'layers']

/**
 * In-Slide Switch Layout Engine (Presenton-style):
 * Extracts semantic content (title, subtitle, bullets, cards, KPIs, columns, steps,
 * table, chart, image, notes) from an existing slide and reflows it into `targetLayout`
 * while preserving the original `page.id`.
 */
export function reflowSlidePage(
  page: PageData,
  targetLayout: SlideLayoutPreset,
  brand: BrandProfile,
  slideNum: number,
  totalSlides: number,
  width: number,
  height: number
): PageData {
  const els = page.elements ?? []
  const texts = els.filter((e): e is TextElement => e.type === 'text')
  const bySlot = (slotName: string) => texts.find((t) => t.name === slotName)?.text?.trim()

  const kicker = bySlot('slot:kicker')
  const subtitle = bySlot('slot:subtitle')
  const takeaway = bySlot('slot:takeaway')
  const meta = bySlot('slot:meta')

  const title =
    bySlot('slot:title') ||
    texts
      .filter((t) => t.name !== 'slot:kicker' && t.name !== 'slide-number')
      .sort((a, b) => b.fontSize - a.fontSize)[0]
      ?.text?.trim() ||
    `Slide ${slideNum}`

  const imgEl = els.find((e) => e.type === 'image') as { src?: string } | undefined
  const tableEl = els.find((e) => e.type === 'table') as TableElement | undefined
  const chartEl = els.find((e) => e.type === 'chart') as ChartElement | undefined

  // Collect structured content from whichever source layout the slide currently has
  const bulletList: string[] = []
  const cards: BentoCardSpec[] = []
  const kpis: KpiItem[] = []
  const columns: ColumnSpec[] = []
  const steps: TimelineStep[] = []

  // 1. From explicit slot:bullets
  const rawBullets = bySlot('slot:bullets')
  if (rawBullets) {
    for (const line of rawBullets.split('\n').map((l) => l.trim()).filter(Boolean)) {
      bulletList.push(line)
    }
  }

  // 2. From bento cards
  for (let i = 1; i <= 6; i++) {
    const bt = bySlot(`slot:bento_${i}_title`)
    const bd = bySlot(`slot:bento_${i}_detail`)
    const bb = bySlot(`slot:bento_${i}_badge`)
    if (bt || bd) {
      cards.push({ title: bt || `Poin ${i}`, detail: bd || bt || '', badge: bb, icon: DEFAULT_REFLOW_ICONS[(i - 1) % DEFAULT_REFLOW_ICONS.length] })
      bulletList.push(bt && bd ? `${bt}: ${bd}` : bt || bd || '')
    }
  }

  // 3. From KPI cards or metrics_chart KPIs
  for (let i = 1; i <= 4; i++) {
    const lbl = bySlot(`slot:kpi_${i}_label`) || bySlot(`slot:mc_${i}_label`) || bySlot(`slot:split_kpi_${i}_lbl`)
    const val = bySlot(`slot:kpi_${i}_value`) || bySlot(`slot:mc_${i}_value`) || bySlot(`slot:split_kpi_${i}_val`)
    const delta = bySlot(`slot:kpi_${i}_delta`) || bySlot(`slot:mc_${i}_delta`)
    const note = bySlot(`slot:kpi_${i}_note`)
    if (lbl || val) {
      kpis.push({ label: lbl || `Metrik ${i}`, value: val || '-', delta, note, icon: DEFAULT_REFLOW_ICONS[(i - 1) % DEFAULT_REFLOW_ICONS.length] })
      bulletList.push(`${lbl || `Metrik ${i}`}: ${val || '-'}${delta ? ` (${delta})` : ''}${note ? ` — ${note}` : ''}`)
    }
  }

  // 4. From agenda items
  for (let i = 1; i <= 6; i++) {
    const ag = bySlot(`slot:agenda_${i}`)
    if (ag) bulletList.push(ag)
  }

  // 5. From two_column / comparison_matrix
  for (let i = 1; i <= 3; i++) {
    const h = bySlot(`slot:col_${i}_heading`) || bySlot(`slot:matrix_${i}_heading`)
    const b = bySlot(`slot:col_${i}_bullets`) || bySlot(`slot:matrix_${i}_bullets`)
    const badge = bySlot(`slot:matrix_${i}_badge`)
    if (h || b) {
      const colBullets = (b || '').split('\n').map((l) => l.trim()).filter(Boolean)
      columns.push({ heading: h || `Pilar ${i}`, bullets: colBullets, badge, icon: DEFAULT_REFLOW_ICONS[(i - 1) % DEFAULT_REFLOW_ICONS.length] })
      bulletList.push(`${h || `Pilar ${i}`}: ${colBullets.join('; ')}`)
    }
  }

  // 6. From timeline steps
  for (let i = 1; i <= 5; i++) {
    const per = bySlot(`slot:step_${i}_period`)
    const st = bySlot(`slot:step_${i}_title`)
    const sd = bySlot(`slot:step_${i}_detail`)
    if (per || st || sd) {
      steps.push({ period: per || `Fase ${i}`, title: st || `Tahap ${i}`, detail: sd })
      bulletList.push(`${per ? `[${per}] ` : ''}${st || ''}${sd ? `: ${sd}` : ''}`.trim())
    }
  }

  // 7. Fallback: collect any unslotted body texts
  if (bulletList.length === 0) {
    const reserved = new Set(['slot:kicker', 'slot:title', 'slot:subtitle', 'slot:takeaway', 'slot:meta', 'slide-number', 'chart-insight-heading'])
    for (const t of texts) {
      if (t.name && (reserved.has(t.name) || t.name.startsWith('agenda-num-'))) continue
      const clean = t.text.trim()
      if (clean && clean !== title) bulletList.push(clean)
    }
  }

  const dedupBullets = [...new Set(bulletList.filter(Boolean))]
  const safeBullets = dedupBullets.length > 0 ? dedupBullets : [subtitle || title]

  // Synthesize target-specific structures when converting between different layout families
  const derivedCards: BentoCardSpec[] =
    cards.length > 0
      ? cards
      : safeBullets.slice(0, 6).map((line, i) => {
          const [head, ...rest] = line.split(/:\s+|—\s+/)
          return {
            title: rest.length ? head.trim() : `Poin ${i + 1}`,
            detail: rest.length ? rest.join(': ').trim() : head.trim(),
            badge: `0${i + 1}`,
            icon: DEFAULT_REFLOW_ICONS[i % DEFAULT_REFLOW_ICONS.length],
          }
        })

  const derivedKpis: KpiItem[] =
    kpis.length > 0
      ? kpis
      : safeBullets.slice(0, 4).map((line, i) => {
          const [head, ...rest] = line.split(/:\s+/)
          return {
            label: head.slice(0, 32),
            value: rest.length ? rest[0].slice(0, 24) : `0${i + 1}`,
            note: rest.length > 1 ? rest.slice(1).join(' ') : rest.length === 0 ? line : undefined,
            icon: DEFAULT_REFLOW_ICONS[i % DEFAULT_REFLOW_ICONS.length],
          }
        })

  const derivedSteps: TimelineStep[] =
    steps.length > 0
      ? steps
      : safeBullets.slice(0, 5).map((line, i) => {
          const [head, ...rest] = line.split(/:\s+|—\s+/)
          return {
            period: `Fase ${i + 1}`,
            title: rest.length ? head.trim() : `Langkah ${i + 1}`,
            detail: rest.length ? rest.join(': ').trim() : head.trim(),
          }
        })

  const colTargetCount = targetLayout === 'comparison_matrix' ? 3 : 2
  const derivedColumns: ColumnSpec[] =
    columns.length >= colTargetCount
      ? columns.slice(0, colTargetCount)
      : Array.from({ length: colTargetCount }, (_, i) => {
          const sliceSize = Math.ceil(safeBullets.length / colTargetCount)
          const chunk = safeBullets.slice(i * sliceSize, (i + 1) * sliceSize)
          return {
            heading: columns[i]?.heading || `Pilar ${i + 1}`,
            badge: i === 1 && colTargetCount === 3 ? 'Utama' : undefined,
            icon: DEFAULT_REFLOW_ICONS[i % DEFAULT_REFLOW_ICONS.length],
            bullets: chunk.length ? chunk : [safeBullets[i % safeBullets.length]],
          }
        })

  let tableSpec: TableSpec | undefined
  if (tableEl) {
    const headers: string[] = []
    const rows: string[][] = []
    for (let r = 0; r < tableEl.rows; r++) {
      const rowVals: string[] = []
      for (let c = 0; c < tableEl.cols; c++) {
        rowVals.push(tableEl.cells[r * tableEl.cols + c]?.text ?? '')
      }
      if (r === 0) headers.push(...rowVals)
      else rows.push(rowVals)
    }
    tableSpec = { headers, rows }
  } else if (targetLayout === 'table') {
    tableSpec = {
      headers: ['No', 'Aspek / Poin', 'Ringkasan'],
      rows: derivedCards.slice(0, 5).map((c, idx) => [String(idx + 1), c.title, c.detail]),
    }
  }

  const chartSpec: ChartSpec | undefined = chartEl
    ? {
        kind: chartEl.kind,
        labels: chartEl.labels,
        series: chartEl.series.map((s) => ({ name: s.name, values: s.values, color: s.color })),
      }
    : undefined

  const rebuilt = buildSemanticSlide(
    {
      layout: targetLayout,
      kicker,
      title,
      subtitle,
      takeaway,
      meta,
      bullets: safeBullets,
      cards: derivedCards,
      kpis: derivedKpis,
      columns: derivedColumns,
      steps: derivedSteps,
      table: tableSpec,
      chart: chartSpec,
      image_url: imgEl?.src,
      notes: page.notes,
    },
    brand,
    slideNum,
    totalSlides,
    width,
    height
  )

  return { ...rebuilt, id: page.id }
}
