// ─────────────────────────────────────────────────────────────
// Canva-Pro Styles Studio — 24 curated Colour + Font Combinations,
// click-again palette shuffle, separated Font Sets, and full-element
// atomic re-theming (background, text, shapes, lines, tables, charts,
// and grouped children) for single page or entire deck.
// ─────────────────────────────────────────────────────────────

import type { AnyElement, PageData } from './types'

export interface CuratedStylePack {
  id: string
  name: string
  mood: 'Executive' | 'Editorial' | 'Tech' | 'Bold' | 'Warm' | 'Minimal'
  dark: boolean
  background: string
  surface: string
  ink: string
  muted: string
  accent: string
  accent2: string
  headingFont: string
  bodyFont: string
}

export interface CuratedFontSet {
  id: string
  name: string
  headingFont: string
  bodyFont: string
  mood: string
}

export const CURATED_STYLE_PACKS: CuratedStylePack[] = [
  { id: 'obsidian-cyan', name: 'Obsidian Cyan', mood: 'Tech', dark: true, background: '#0B1020', surface: '#162038', ink: '#FFFFFF', muted: '#94A3B8', accent: '#02C0CC', accent2: '#7630D7', headingFont: 'Outfit', bodyFont: 'Inter' },
  { id: 'executive-navy', name: 'Executive Navy', mood: 'Executive', dark: false, background: '#F8FAFC', surface: '#FFFFFF', ink: '#0F172A', muted: '#475569', accent: '#1D4ED8', accent2: '#0EA5E9', headingFont: 'Space Grotesk', bodyFont: 'DM Sans' },
  { id: 'swiss-monochrome', name: 'Swiss Minimal', mood: 'Minimal', dark: false, background: '#FFFFFF', surface: '#F4F4F5', ink: '#09090B', muted: '#52525B', accent: '#E11D48', accent2: '#18181B', headingFont: 'Montserrat', bodyFont: 'Inter' },
  { id: 'editorial-cream', name: 'Editorial Cream', mood: 'Editorial', dark: false, background: '#FAF7F2', surface: '#EFE9DF', ink: '#1C1917', muted: '#57534E', accent: '#B45309', accent2: '#92400E', headingFont: 'Playfair Display', bodyFont: 'Inter' },
  { id: 'midnight-gold', name: 'Midnight Gold', mood: 'Executive', dark: true, background: '#0F172A', surface: '#1E293B', ink: '#FFFFFF', muted: '#CBD5E1', accent: '#F59E0B', accent2: '#FDE68A', headingFont: 'Cinzel', bodyFont: 'Inter' },
  { id: 'emerald-ledger', name: 'Emerald Finance', mood: 'Executive', dark: false, background: '#F0FDF4', surface: '#FFFFFF', ink: '#064E3B', muted: '#3F6212', accent: '#059669', accent2: '#0D9488', headingFont: 'Outfit', bodyFont: 'DM Sans' },
  { id: 'royal-indigo', name: 'Royal Indigo', mood: 'Tech', dark: true, background: '#1E1B4B', surface: '#312E81', ink: '#FFFFFF', muted: '#C7D2FE', accent: '#22D3EE', accent2: '#818CF8', headingFont: 'Poppins', bodyFont: 'Inter' },
  { id: 'terracotta-warm', name: 'Terracotta Craft', mood: 'Warm', dark: false, background: '#FFF7ED', surface: '#FFEDD5', ink: '#292524', muted: '#78716C', accent: '#EA580C', accent2: '#B45309', headingFont: 'Fraunces', bodyFont: 'DM Sans' },
  { id: 'crimson-flash', name: 'Crimson Impact', mood: 'Bold', dark: true, background: '#18181B', surface: '#27272A', ink: '#FFFFFF', muted: '#A1A1AA', accent: '#EF4444', accent2: '#FACC15', headingFont: 'Bebas Neue', bodyFont: 'Inter' },
  { id: 'teal-horizon', name: 'Teal Horizon', mood: 'Executive', dark: false, background: '#F0FDFA', surface: '#FFFFFF', ink: '#134E4A', muted: '#475569', accent: '#0F766E', accent2: '#14B8A6', headingFont: 'Space Grotesk', bodyFont: 'Inter' },
  { id: 'cyber-lime', name: 'Cyber Lime', mood: 'Bold', dark: true, background: '#0A0A0A', surface: '#171717', ink: '#FFFFFF', muted: '#A1A1AA', accent: '#84CC16', accent2: '#22C55E', headingFont: 'Space Grotesk', bodyFont: 'Inter' },
  { id: 'blush-atelier', name: 'Blush Atelier', mood: 'Editorial', dark: false, background: '#FFF1F2', surface: '#FFFFFF', ink: '#4C0519', muted: '#881337', accent: '#DB2777', accent2: '#F43F5E', headingFont: 'Cormorant Garamond', bodyFont: 'DM Sans' },
  { id: 'nordic-slate', name: 'Nordic Slate', mood: 'Minimal', dark: false, background: '#F1F5F9', surface: '#FFFFFF', ink: '#0F172A', muted: '#64748B', accent: '#334155', accent2: '#0284C7', headingFont: 'Manrope', bodyFont: 'Inter' },
  { id: 'forest-deep', name: 'Deep Botanical', mood: 'Warm', dark: true, background: '#052E16', surface: '#064E3B', ink: '#ECFDF5', muted: '#A7F3D0', accent: '#34D399', accent2: '#FACC15', headingFont: 'Playfair Display', bodyFont: 'DM Sans' },
  { id: 'violet-pulse', name: 'Violet Pulse', mood: 'Tech', dark: false, background: '#FAF5FF', surface: '#FFFFFF', ink: '#1E1B4B', muted: '#6B7280', accent: '#7630D7', accent2: '#02C0CC', headingFont: 'Outfit', bodyFont: 'Inter' },
  { id: 'espresso-roast', name: 'Espresso Roast', mood: 'Warm', dark: true, background: '#1C1917', surface: '#292524', ink: '#FAF5F0', muted: '#D6D3D1', accent: '#D97706', accent2: '#F59E0B', headingFont: 'Playfair Display', bodyFont: 'Inter' },
  { id: 'electric-cobalt', name: 'Electric Cobalt', mood: 'Bold', dark: true, background: '#020617', surface: '#0F172A', ink: '#FFFFFF', muted: '#94A3B8', accent: '#3B82F6', accent2: '#38BDF8', headingFont: 'Poppins', bodyFont: 'Inter' },
  { id: 'sunlit-amber', name: 'Sunlit Amber', mood: 'Warm', dark: false, background: '#FFFBEB', surface: '#FFFFFF', ink: '#1C1917', muted: '#78716C', accent: '#D97706', accent2: '#0F172A', headingFont: 'Outfit', bodyFont: 'Inter' },
  { id: 'noir-magenta', name: 'Noir Magenta', mood: 'Bold', dark: true, background: '#09090B', surface: '#18181B', ink: '#FAFAFA', muted: '#A1A1AA', accent: '#EC4899', accent2: '#8B5CF6', headingFont: 'Montserrat', bodyFont: 'Inter' },
  { id: 'corporate-sky', name: 'Corporate Sky', mood: 'Executive', dark: false, background: '#FFFFFF', surface: '#EFF6FF', ink: '#0F172A', muted: '#475569', accent: '#2563EB', accent2: '#0284C7', headingFont: 'Poppins', bodyFont: 'Inter' },
  { id: 'sage-paper', name: 'Sage & Linen', mood: 'Minimal', dark: false, background: '#F6F7F4', surface: '#FFFFFF', ink: '#1F2937', muted: '#6B7280', accent: '#4D7C0F', accent2: '#15803D', headingFont: 'Lora', bodyFont: 'DM Sans' },
  { id: 'burgundy-luxe', name: 'Burgundy Luxe', mood: 'Editorial', dark: true, background: '#2A0A14', surface: '#450A1F', ink: '#FFF1F2', muted: '#FECDD3', accent: '#F43F5E', accent2: '#FDE68A', headingFont: 'Bodoni Moda', bodyFont: 'Inter' },
  { id: 'ocean-depth', name: 'Ocean Depth', mood: 'Executive', dark: true, background: '#0C4A6E', surface: '#075985', ink: '#FFFFFF', muted: '#BAE6FD', accent: '#38BDF8', accent2: '#FACC15', headingFont: 'Space Grotesk', bodyFont: 'DM Sans' },
  { id: 'clean-paper', name: 'Clean Paper', mood: 'Minimal', dark: false, background: '#FFFFFF', surface: '#F8FAFC', ink: '#111827', muted: '#6B7280', accent: '#0F172A', accent2: '#6366F1', headingFont: 'Inter', bodyFont: 'Inter' },
]

export const CURATED_FONT_SETS: CuratedFontSet[] = [
  { id: 'outfit-inter', name: 'Modern Startup', headingFont: 'Outfit', bodyFont: 'Inter', mood: 'Clean SaaS' },
  { id: 'space-dm', name: 'Tech Executive', headingFont: 'Space Grotesk', bodyFont: 'DM Sans', mood: 'Sharp Data' },
  { id: 'playfair-inter', name: 'Editorial Serif', headingFont: 'Playfair Display', bodyFont: 'Inter', mood: 'Luxury' },
  { id: 'bebas-inter', name: 'Bold Headline', headingFont: 'Bebas Neue', bodyFont: 'Inter', mood: 'High Impact' },
  { id: 'poppins-dm', name: 'Friendly Pro', headingFont: 'Poppins', bodyFont: 'DM Sans', mood: 'Modern' },
  { id: 'montserrat-inter', name: 'Swiss Agency', headingFont: 'Montserrat', bodyFont: 'Inter', mood: 'Geometric' },
  { id: 'cinzel-garamond', name: 'Classic Prestige', headingFont: 'Cinzel', bodyFont: 'Cormorant Garamond', mood: 'Formal' },
  { id: 'fraunces-dm', name: 'Artisan Warmth', headingFont: 'Fraunces', bodyFont: 'DM Sans', mood: 'Craft' },
  { id: 'lora-inter', name: 'Report & Essay', headingFont: 'Lora', bodyFont: 'Inter', mood: 'Readable' },
  { id: 'oswald-lato', name: 'Poster Impact', headingFont: 'Oswald', bodyFont: 'Lato', mood: 'Promo' },
  { id: 'manrope-inter', name: 'Fintech Crisp', headingFont: 'Manrope', bodyFont: 'Inter', mood: 'Analytical' },
  { id: 'bodoni-dm', name: 'Fashion Magazine', headingFont: 'Bodoni Moda', bodyFont: 'DM Sans', mood: 'High Fashion' },
]

const SHAPE_TYPES = new Set(['rect', 'ellipse', 'triangle', 'star', 'polygon', 'path'])

function hexLuminance(hex: string): number {
  const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return 0.5
  const raw = m[1]
  const h = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw
  const r = parseInt(h.slice(0, 2), 16) / 255
  const g = parseInt(h.slice(2, 4), 16) / 255
  const b = parseInt(h.slice(4, 6), 16) / 255
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function isChromatic(hex: string): boolean {
  const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (!m) return false
  const raw = m[1]
  const h = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return Math.max(r, g, b) - Math.min(r, g, b) > 22
}

/** Rotate a style pack's palette cleanly when user clicks the same style again (Canva Shuffle). */
export function rotateStylePack(style: CuratedStylePack, step: number): CuratedStylePack {
  const s = ((step % 4) + 4) % 4
  if (s === 0) return style
  if (s === 1) {
    // Swap primary & secondary accents
    return { ...style, accent: style.accent2, accent2: style.accent }
  }
  if (s === 2) {
    // Flip canvas to accent hero look
    return {
      ...style,
      dark: hexLuminance(style.accent) < 0.45,
      background: style.accent,
      surface: style.background,
      ink: hexLuminance(style.accent) < 0.45 ? '#FFFFFF' : '#0F172A',
      muted: hexLuminance(style.accent) < 0.45 ? '#E2E8F0' : '#334155',
      accent: style.accent2,
      accent2: style.ink,
    }
  }
  // Invert dark/light polarity using surface/ink
  const nextDark = !style.dark
  return {
    ...style,
    dark: nextDark,
    background: nextDark ? '#0F172A' : '#FFFFFF',
    surface: nextDark ? '#1E293B' : '#F8FAFC',
    ink: nextDark ? '#FFFFFF' : '#0F172A',
    muted: nextDark ? '#CBD5E1' : '#475569',
    accent: style.accent,
    accent2: style.accent2,
  }
}

export interface StyleApplyOptions {
  mode?: 'all' | 'colors' | 'fonts'
  shuffleStep?: number
  pageIndices?: number[]
  stamp?: string
}

function themeElement(
  el: AnyElement,
  style: CuratedStylePack,
  mode: 'all' | 'colors' | 'fonts',
  stamp?: string
): { el: AnyElement; changed: boolean } {
  if (el.locked) return { el, changed: false }
  const doColors = mode === 'all' || mode === 'colors'
  const doFonts = mode === 'all' || mode === 'fonts'

  if (el.type === 'group') {
    let any = false
    const children = el.children.map((ch) => {
      const r = themeElement(ch, style, mode, stamp)
      if (r.changed) any = true
      return r.el
    })
    return any
      ? { el: { ...el, children, ...(stamp ? { _m: stamp } : {}) } as AnyElement, changed: true }
      : { el, changed: false }
  }

  const patch: Record<string, unknown> = {}

  if (el.type === 'text') {
    if (doFonts) {
      const nextFont = el.fontSize >= 36 ? style.headingFont : style.bodyFont
      if (nextFont !== el.fontFamily) patch.fontFamily = nextFont
    }
    if (doColors) {
      let nextFill: string
      if (isChromatic(el.fill)) {
        nextFill = el.fontSize >= 36 ? style.accent : style.accent2
      } else {
        const lum = hexLuminance(el.fill)
        // Mid-tone neutral text maps to muted; strong ink maps to ink
        nextFill = lum > 0.25 && lum < 0.72 ? style.muted : style.ink
      }
      if (nextFill.toLowerCase() !== el.fill.toLowerCase()) patch.fill = nextFill
    }
  } else if (SHAPE_TYPES.has(el.type)) {
    const shEl = el as { fill?: string; stroke?: string; fontFamily?: string; width: number; height: number }
    if (doColors) {
      if (shEl.fill && shEl.fill !== 'transparent') {
        const nextFill = isChromatic(shEl.fill) ? style.accent : style.surface
        if (nextFill.toLowerCase() !== shEl.fill.toLowerCase()) patch.fill = nextFill
      }
      if (shEl.stroke && shEl.stroke !== 'transparent') {
        const nextStroke = isChromatic(shEl.stroke) ? style.accent2 : style.muted
        if (nextStroke.toLowerCase() !== shEl.stroke.toLowerCase()) patch.stroke = nextStroke
      }
    }
    if (doFonts && shEl.fontFamily && shEl.fontFamily !== style.bodyFont) {
      patch.fontFamily = style.bodyFont
    }
  } else if (el.type === 'line' || el.type === 'stroke') {
    if (doColors) {
      const nextStroke = isChromatic(el.stroke) ? style.accent : style.muted
      if (nextStroke.toLowerCase() !== el.stroke.toLowerCase()) patch.stroke = nextStroke
    }
  } else if (el.type === 'table') {
    if (doColors) {
      patch.headerFill = style.accent
      patch.headerTextColor = hexLuminance(style.accent) < 0.5 ? '#FFFFFF' : '#0F172A'
      patch.fill = style.surface
      patch.textColor = style.ink
      patch.borderColor = style.dark ? '#334155' : '#E2E8F0'
      if (el.cells.slice(0, el.cols).some((c) => c.fill)) {
        patch.cells = el.cells.map((c, idx) => (idx < el.cols ? { ...c, fill: undefined } : c))
      }
    }
    if (doFonts && el.fontFamily !== style.bodyFont) {
      patch.fontFamily = style.bodyFont
    }
  } else if (el.type === 'chart') {
    if (doColors) {
      const palette = [style.accent, style.accent2, style.ink, style.muted]
      patch.series = el.series.map((s, idx) => ({ ...s, color: palette[idx % palette.length] }))
      if (el.kind === 'donut' && el.labels.length) {
        patch.sliceColors = el.labels.map((_, idx) => palette[idx % palette.length])
      }
      patch.textColor = style.ink
      if (el.fill && el.fill !== 'transparent') patch.fill = style.surface
    }
    if (doFonts && el.fontFamily !== style.bodyFont) {
      patch.fontFamily = style.bodyFont
    }
  }

  if (!Object.keys(patch).length) return { el, changed: false }
  return { el: { ...el, ...patch, ...(stamp ? { _m: stamp } : {}) } as AnyElement, changed: true }
}

/** Apply a curated Canva Style pack across specified pages (or all unlocked pages). */
export function applyCuratedStyleToPages(
  pages: PageData[],
  rawStyle: CuratedStylePack,
  opts: StyleApplyOptions = {}
): { pages: PageData[]; pagesTouched: number } {
  const mode = opts.mode ?? 'all'
  const style = rotateStylePack(rawStyle, opts.shuffleStep ?? 0)
  const targetSet = opts.pageIndices ? new Set(opts.pageIndices) : null
  const doColors = mode === 'all' || mode === 'colors'
  let pagesTouched = 0

  const nextPages = pages.map((page, idx) => {
    if (page.locked) return page
    if (targetSet && !targetSet.has(idx)) return page
    let changed = false
    let nextBg = page.background
    if (doColors) {
      if (nextBg.type === 'solid' && nextBg.color.toLowerCase() !== style.background.toLowerCase()) {
        nextBg = { type: 'solid', color: style.background }
        changed = true
      } else if (nextBg.type === 'gradient') {
        nextBg = { ...nextBg, from: style.background, to: style.surface }
        changed = true
      }
    }
    const nextEls = page.elements.map((el) => {
      const r = themeElement(el, style, mode, opts.stamp)
      if (r.changed) changed = true
      return r.el
    })
    if (!changed) return page
    pagesTouched += 1
    return { ...page, background: nextBg, elements: nextEls, ...(opts.stamp ? { _pm: opts.stamp } : {}) }
  })

  return { pages: nextPages, pagesTouched }
}
