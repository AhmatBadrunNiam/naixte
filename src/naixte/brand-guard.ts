import type { PageData, ShapeElement, TextElement } from '@/lib/types'
import type { BrandProfile } from './slide-engine'

export interface BrandGuardIssue {
  slide: number
  elementId?: string
  kind: 'background' | 'color' | 'font'
  found: string
  expected: string
  label: string
}

export interface BrandAuditReport {
  brandId: string
  brandName: string
  score: number
  compliant: boolean
  totalChecked: number
  issueCount: number
  issues: BrandGuardIssue[]
}

function normHex(color?: string | null): string {
  if (!color) return ''
  return color.trim().toUpperCase()
}

/**
 * Clean-room Brand Compliance Auditor.
 * Audits every slide's background, typography families, and fills against
 * the active BrandProfile palette & fonts (allowing standard chart green/red & neutrals).
 */
export function auditBrandCompliance(pages: PageData[], brand: BrandProfile): BrandAuditReport {
  const allowedColors = new Set(
    [
      brand.palette.bg,
      brand.palette.surface,
      brand.palette.primary,
      brand.palette.secondary,
      brand.palette.accent,
      brand.palette.text,
      brand.palette.muted,
      brand.palette.border,
      '#FFFFFF',
      '#000000',
      '#10B981', // semantic positive waterfall/chart green
      '#EF4444', // semantic negative waterfall/chart red
      'TRANSPARENT',
    ].map(normHex)
  )

  const allowedFonts = new Set(
    [brand.fonts.heading, brand.fonts.body, brand.fonts.mono || 'JetBrains Mono']
      .filter(Boolean)
      .map((f) => f.trim().toLowerCase())
  )

  const issues: BrandGuardIssue[] = []
  let totalChecked = 0

  pages.forEach((page, pIdx) => {
    const slideNum = pIdx + 1

    // 1. Check background
    if (page.background?.type === 'solid') {
      totalChecked++
      const bg = normHex(page.background.color)
      if (bg && !allowedColors.has(bg)) {
        issues.push({
          slide: slideNum,
          kind: 'background',
          found: bg,
          expected: normHex(brand.palette.bg),
          label: `Slide ${slideNum} background di luar palet brand`,
        })
      }
    }

    // 2. Check elements
    for (const el of page.elements ?? []) {
      if (el.type === 'text') {
        const t = el as TextElement
        totalChecked += 2
        const fill = normHex(t.fill)
        if (fill && !allowedColors.has(fill)) {
          issues.push({
            slide: slideNum,
            elementId: t.id,
            kind: 'color',
            found: fill,
            expected: normHex(brand.palette.text),
            label: `Teks "${t.text.slice(0, 22)}" pakai warna ${fill}`,
          })
        }
        const font = (t.fontFamily || '').trim().toLowerCase()
        if (font && !allowedFonts.has(font)) {
          issues.push({
            slide: slideNum,
            elementId: t.id,
            kind: 'font',
            found: t.fontFamily,
            expected: `${brand.fonts.heading} / ${brand.fonts.body}`,
            label: `Teks "${t.text.slice(0, 22)}" pakai font ${t.fontFamily}`,
          })
        }
      } else if (['rect', 'ellipse', 'triangle', 'star', 'polygon', 'path'].includes(el.type)) {
        const sh = el as ShapeElement
        totalChecked++
        const fill = normHex(sh.fill)
        if (fill && !allowedColors.has(fill)) {
          issues.push({
            slide: slideNum,
            elementId: sh.id,
            kind: 'color',
            found: fill,
            expected: normHex(brand.palette.primary),
            label: `Shape ${sh.name || sh.type} pakai warna ${fill}`,
          })
        }
      }
    }
  })

  const score = totalChecked === 0 ? 100 : Math.max(0, Math.round(((totalChecked - issues.length) / totalChecked) * 100))

  return {
    brandId: brand.id,
    brandName: brand.name,
    score,
    compliant: issues.length === 0,
    totalChecked,
    issueCount: issues.length,
    issues: issues.slice(0, 25),
  }
}
