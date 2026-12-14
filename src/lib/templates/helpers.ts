import {
  createShapeElement,
  createTextElement,
  createLineElement,
  createStickerElement,
  type PageData,
} from '../types'
import { GRAPHICS } from '../editor-utils'
import type { TemplateField } from './fields'

export interface TemplateDef {
  slug: string
  name: string
  category: string
  width: number
  height: number
  accent: string
  /** v0.7: premium library expansion — every template stays 100% free,
   *  the badge is a quality label only (never a paywall). */
  badge?: 'premium' | 'new'
  /** v0.17 (Wave 2): smart-template fields — text elements carry
   *  {{key}} markers, filled per-row by the editor dialog / CSV bulk
   *  fill / REST fill API. Absent = plain template. */
  fields?: TemplateField[]
  pages: PageData[]
}

// compact element builders
export const tx = (o: Record<string, unknown>) =>
  createTextElement(o as Parameters<typeof createTextElement>[0])
export const sh = (type: 'rect' | 'ellipse' | 'triangle' | 'star' | 'path', o: Record<string, unknown>) =>
  createShapeElement(type, o as Parameters<typeof createShapeElement>[1])
export const ln = (o: Record<string, unknown>) =>
  createLineElement(o as Parameters<typeof createLineElement>[0])
export const st = (char: string, o: Record<string, unknown>) =>
  createStickerElement(char, o as Parameters<typeof createStickerElement>[1])
export const gr = (graphicId: string, o: Record<string, unknown>) =>
  createShapeElement('path', {
    pathData: GRAPHICS.find((g) => g.id === graphicId)?.path ?? GRAPHICS[0].path,
    ...(o as Parameters<typeof createShapeElement>[1]),
  })

export type TemplateFormatFilter = 'all' | 'fit' | '16:9' | '1:1' | '4:5' | '9:16' | 'a4'

export function isVariantSlug(slug: string): boolean {
  return slug.endsWith('-aurora') || slug.endsWith('-ink')
}

export function matchTemplateFormat(
  t: Pick<TemplateDef, 'width' | 'height'>,
  format: TemplateFormatFilter,
  canvas?: { width: number; height: number }
): boolean {
  if (format === 'all') return true
  const ratio = t.width / Math.max(1, t.height)
  if (format === 'fit' && canvas) {
    const cRatio = canvas.width / Math.max(1, canvas.height)
    return Math.abs(ratio - cRatio) < 0.14
  }
  if (format === '16:9') return Math.abs(ratio - 16 / 9) < 0.14
  if (format === '1:1') return Math.abs(ratio - 1) < 0.08
  if (format === '4:5') return Math.abs(ratio - 0.8) < 0.08
  if (format === '9:16') return Math.abs(ratio - 9 / 16) < 0.1
  if (format === 'a4') return Math.abs(ratio - 1240 / 1754) < 0.08 || Math.abs(ratio - 1754 / 1240) < 0.08
  return true
}

export function matchTemplateQuery(t: Pick<TemplateDef, 'slug' | 'name' | 'category' | 'width' | 'height' | 'pages' | 'fields'>, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return true
  const ratio = t.width / Math.max(1, t.height)
  const ratioTag =
    Math.abs(ratio - 16 / 9) < 0.14
      ? '16:9 landscape widescreen'
      : Math.abs(ratio - 9 / 16) < 0.1
        ? '9:16 reels story shorts vertical'
        : Math.abs(ratio - 1) < 0.08
          ? '1:1 square'
          : Math.abs(ratio - 0.8) < 0.08
            ? '4:5 portrait carousel'
            : Math.abs(ratio - 1240 / 1754) < 0.08 || Math.abs(ratio - 1754 / 1240) < 0.08
              ? 'a4 print pdf'
              : ''
  const haystack = [
    t.name,
    t.slug,
    t.category,
    `${t.width}x${t.height}`,
    `${t.width}×${t.height}`,
    ratioTag,
    t.pages.length > 1 ? `multi-page multipage ${t.pages.length} slides deck carousel` : '',
    t.fields?.length ? 'smart fields bulk csv autofill' : '',
  ]
    .join(' ')
    .toLowerCase()
  return q.split(/\s+/).every((tok) => haystack.includes(tok))
}


