import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { db } from '@/lib/db'
import {
  createLineElement,
  createShapeElement,
  createTextElement,
  type AnyElement,
  type ChartElement,
  type PageData,
  type TableElement,
} from '@/lib/types'
import { chartPrimitives } from '@/lib/chart-geometry'
import { tableGeometry } from '@/lib/v06-geometry'
import { exportDesignToSVGs, exportPageToSVG } from '@/lib/svg-export'
import { ZipWriter } from '@/lib/pptx/zip-writer'
import {
  appPropsXml,
  contentTypesXml,
  corePropsXml,
  notesMasterRelsXml,
  notesMasterXml,
  notesSlideRelsXml,
  notesSlideXml,
  presentationRelsXml,
  presentationXml,
  rootRelsXml,
  slideLayoutRelsXml,
  slideLayoutXml,
  slideMasterRelsXml,
  slideMasterXml,
  themeXml,
} from '@/lib/pptx/parts'
import { mapSlide, type MappedSlide, type PptxMediaBag, type SlideMapContext } from '@/lib/pptx/slide-mapper'

export interface HeadlessPptxResult {
  bytes: Uint8Array
  pages: number
  natives: number
  notes: number
}

/**
 * Expands TableElement and ChartElement into native NAIXTE vector shapes & text
 * so pure Node.js headless PPTX export renders 100% editable tables and charts
 * without requiring a browser DOM or Konva canvas.
 */
function expandComplexElementForHeadlessPptx(el: AnyElement): AnyElement[] {
  if (!el.visible) return []

  if (el.type === 'table') {
    const tb = el as TableElement
    const geom = tableGeometry(tb)
    const out: AnyElement[] = []

    out.push(
      createShapeElement('rect', {
        x: tb.x,
        y: tb.y,
        width: tb.width,
        height: tb.height,
        fill: tb.fill || '#FFFFFF',
        stroke: tb.borderColor || '#D1D5DB',
        strokeWidth: tb.borderWidth || 1,
        opacity: tb.opacity,
      })
    )

    for (let r = 0; r < tb.rows; r++) {
      const rowY = tb.y + r * geom.rowH
      const rowH = geom.rowH
      const isHeader = r === 0 && Boolean(tb.headerFill)
      const rowDefaultBg = isHeader
        ? tb.headerFill || '#1E293B'
        : r % 2 === 0
          ? tb.fill || '#FFFFFF'
          : '#F8FAFC'

      for (let c = 0; c < tb.cols; c++) {
        const colX = tb.x + (geom.colX[c] ?? 0)
        const colW = geom.colW[c] ?? 80
        const cell = tb.cells[r * tb.cols + c]
        const bg = cell?.fill || rowDefaultBg
        const textColor = isHeader ? tb.headerTextColor || '#FFFFFF' : tb.textColor || '#1E293B'

        out.push(
          createShapeElement('rect', {
            x: colX,
            y: rowY,
            width: colW,
            height: rowH,
            fill: bg,
            stroke: tb.borderColor || '#E2E8F0',
            strokeWidth: Math.max(0.5, tb.borderWidth || 1),
            opacity: tb.opacity,
          })
        )

        if (cell?.text) {
          out.push(
            createTextElement({
              x: colX + 8,
              y: rowY + Math.max(4, Math.floor((rowH - (tb.fontSize || 14) * 1.25) / 2)),
              width: Math.max(20, colW - 16),
              height: Math.max(16, rowH - 8),
              text: cell.text,
              fontFamily: tb.fontFamily || 'Inter',
              fontSize: tb.fontSize || 14,
              bold: cell.bold ?? isHeader,
              fill: textColor,
              align: 'left',
              lineHeight: 1.2,
              opacity: tb.opacity,
            })
          )
        }
      }
    }
    return out
  }

  if (el.type === 'chart') {
    const ch = el as ChartElement
    const prims = chartPrimitives(ch)
    const out: AnyElement[] = []

    const pushSegment = (x1: number, y1: number, x2: number, y2: number, stroke: string, strokeWidth: number, dashed = false) => {
      const len = Math.hypot(x2 - x1, y2 - y1)
      if (len < 0.5) return
      const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI
      out.push(
        createLineElement({
          x: ch.x + x1,
          y: ch.y + y1,
          width: len,
          height: 0,
          rotation: angle,
          stroke,
          strokeWidth: Math.max(1, strokeWidth),
          dashed,
          opacity: ch.opacity,
        })
      )
    }

    for (const p of prims) {
      if (p.kind === 'rect') {
        out.push(
          createShapeElement('rect', {
            x: ch.x + p.x,
            y: ch.y + p.y,
            width: Math.max(1, p.w),
            height: Math.max(1, p.h),
            fill: p.fill,
            stroke: p.stroke || 'transparent',
            strokeWidth: p.strokeWidth || 0,
            cornerRadius: p.r || 0,
            opacity: ch.opacity,
          })
        )
      } else if (p.kind === 'line') {
        pushSegment(p.x1, p.y1, p.x2, p.y2, p.stroke, p.width, Boolean(p.dash?.length))
      } else if (p.kind === 'polyline' && p.points.length >= 4) {
        for (let i = 0; i < p.points.length - 2; i += 2) {
          pushSegment(p.points[i], p.points[i + 1], p.points[i + 2], p.points[i + 3], p.stroke, Math.max(1.5, p.width))
        }
      } else if (p.kind === 'circle') {
        out.push(
          createShapeElement('ellipse', {
            x: ch.x + p.cx - p.r,
            y: ch.y + p.cy - p.r,
            width: Math.max(2, p.r * 2),
            height: Math.max(2, p.r * 2),
            fill: p.fill,
            stroke: p.stroke || 'transparent',
            strokeWidth: p.strokeWidth || 0,
            opacity: ch.opacity,
          })
        )
      } else if (p.kind === 'text') {
        const boxW = Math.max(40, Math.min(ch.width, p.text.length * p.size * 0.72 + 16))
        const boxX =
          p.anchor === 'middle'
            ? ch.x + p.x - boxW / 2
            : p.anchor === 'end'
              ? ch.x + p.x - boxW
              : ch.x + p.x
        out.push(
          createTextElement({
            x: boxX,
            y: ch.y + p.y - p.size * 0.9,
            width: boxW,
            height: Math.ceil(p.size * 1.45),
            text: p.text,
            fontFamily: p.family || 'Inter',
            fontSize: Math.max(9, Math.round(p.size)),
            bold: Boolean(p.bold),
            fill: p.fill,
            align: p.anchor === 'middle' ? 'center' : p.anchor === 'end' ? 'right' : 'left',
            lineHeight: 1.15,
            opacity: ch.opacity,
          })
        )
      }
    }
    return out
  }

  return [el]
}

function preprocessPageForHeadlessPptx(page: PageData): PageData {
  const expanded: AnyElement[] = []
  for (const el of page.elements ?? []) {
    if (el.type === 'group') {
      for (const child of el.children ?? []) {
        expanded.push(...expandComplexElementForHeadlessPptx(child))
      }
    } else {
      expanded.push(...expandComplexElementForHeadlessPptx(el))
    }
  }
  return { ...page, elements: expanded }
}

/**
 * Pure Node.js MediaBag for headless PPTX export.
 * Supports data:image/png|jpeg, local public/ assets, and /api/media/<id> DB assets.
 */
class HeadlessMediaBag implements PptxMediaBag {
  private parts = new Map<string, { name: string; bytes: Uint8Array }>()
  private counter = 0
  private readonly ownerId: string | null

  constructor(ownerId?: string | null) {
    this.ownerId = ownerId ?? null
  }

  private async resolveImageBytes(src: string): Promise<{ bytes: Uint8Array; ext: 'png' | 'jpeg' } | null> {
    if (!src) return null

    // 1. Base64 data URL (PNG or JPEG)
    const dataMatch = src.match(/^data:image\/(png|jpeg|jpg);base64,(.+)$/i)
    if (dataMatch) {
      const ext = dataMatch[1].toLowerCase() === 'png' ? 'png' : 'jpeg'
      return { bytes: new Uint8Array(Buffer.from(dataMatch[2], 'base64')), ext }
    }

    // 2. Local public/ file (/photos/... or /uploads/...)
    if (src.startsWith('/') && !src.startsWith('//') && !src.startsWith('/api/')) {
      const publicRoot = path.resolve(process.cwd(), 'public')
      const resolved = path.resolve(publicRoot, src.replace(/^\/+/, ''))
      if (resolved.startsWith(publicRoot + path.sep)) {
        const lower = resolved.toLowerCase()
        if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
          try {
            const buf = await fs.readFile(resolved)
            return { bytes: new Uint8Array(buf), ext: lower.endsWith('.png') ? 'png' : 'jpeg' }
          } catch {
            return null
          }
        }
      }
    }

    // 3. First-party /api/media/<id> stored in DB (enforces finalizedAt & optional ownerId)
    const mediaMatch = src.match(/^\/api\/media\/([a-zA-Z0-9_-]+)/)
    if (mediaMatch) {
      try {
        const rows = this.ownerId
          ? await db.$queryRawUnsafe<{ mime: string; bytes: Buffer }[]>(
              `SELECT mime, bytes FROM "Media" WHERE id = $1 AND "finalizedAt" IS NOT NULL AND ("ownerId" = $2 OR "ownerId" IS NULL) LIMIT 1`,
              mediaMatch[1],
              this.ownerId
            )
          : await db.$queryRawUnsafe<{ mime: string; bytes: Buffer }[]>(
              `SELECT mime, bytes FROM "Media" WHERE id = $1 AND "finalizedAt" IS NOT NULL LIMIT 1`,
              mediaMatch[1]
            )
        const asset = rows[0]
        if (asset?.bytes && (asset.mime === 'image/png' || asset.mime === 'image/jpeg')) {
          return {
            bytes: new Uint8Array(asset.bytes),
            ext: asset.mime === 'image/png' ? 'png' : 'jpeg',
          }
        }
      } catch {
        return null
      }
    }

    return null
  }

  async imagePart(src: string): Promise<string | null> {
    const hit = this.parts.get(src)
    if (hit) return hit.name
    const resolved = await this.resolveImageBytes(src)
    if (!resolved) return null
    const name = `media/image${++this.counter}.${resolved.ext === 'jpeg' ? 'jpg' : 'png'}`
    this.parts.set(src, { name, bytes: resolved.bytes })
    return name
  }

  async registerRaster(bytes: Uint8Array): Promise<string> {
    const name = `media/raster${++this.counter}.png`
    this.parts.set(`raster:${this.counter}`, { name, bytes })
    return name
  }

  async soundPart(): Promise<string | null> {
    return null
  }

  entries(): { name: string; bytes: Uint8Array }[] {
    return [...this.parts.values()]
  }
}

export async function exportDesignHeadlessPptx(opts: {
  title: string
  designWidth: number
  designHeight: number
  pages: PageData[]
  ownerId?: string | null
}): Promise<HeadlessPptxResult> {
  const pages = opts.pages.map(preprocessPageForHeadlessPptx)
  const n = pages.length
  if (!n) throw new Error('Design has no pages to export.')

  const media = new HeadlessMediaBag(opts.ownerId)
  let idCounter = 1
  const ctx: SlideMapContext = {
    images: new Map(),
    pixelScale: 1,
    media,
    nextId: () => ++idCounter,
  }

  const mapped: MappedSlide[] = []
  let natives = 0
  let notes = 0

  for (let i = 0; i < n; i++) {
    const slide = await mapSlide(pages[i], opts.designWidth, opts.designHeight, ctx)
    mapped.push(slide)
    natives += slide.natives
    if (pages[i].notes?.trim()) notes++
  }

  const zip = new ZipWriter()
  const hasNotesMaster = notes > 0
  const slideParts = mapped.map((_, i) => `/ppt/slides/slide${i + 1}.xml`)
  const notesParts = pages
    .map((p, i) => (p.notes?.trim() ? `/ppt/notesSlides/notesSlide${i + 1}.xml` : null))
    .filter((p): p is string => Boolean(p))

  await zip.addText('[Content_Types].xml', contentTypesXml(slideParts, notesParts, { fonts: 0, sounds: 0 }))
  await zip.addText('_rels/.rels', rootRelsXml())
  await zip.addText('docProps/core.xml', corePropsXml(opts.title || 'NAIXTE Presentation'))
  await zip.addText('docProps/app.xml', appPropsXml(n))
  await zip.addText('ppt/presentation.xml', presentationXml(opts.designWidth, opts.designHeight, n, hasNotesMaster, []))
  await zip.addText('ppt/_rels/presentation.xml.rels', presentationRelsXml(n, hasNotesMaster, []))
  await zip.addText('ppt/theme/theme1.xml', themeXml())
  await zip.addText('ppt/slideMasters/slideMaster1.xml', slideMasterXml())
  await zip.addText('ppt/slideMasters/_rels/slideMaster1.xml.rels', slideMasterRelsXml())
  await zip.addText('ppt/slideLayouts/slideLayout1.xml', slideLayoutXml())
  await zip.addText('ppt/slideLayouts/_rels/slideLayout1.xml.rels', slideLayoutRelsXml())
  if (hasNotesMaster) {
    await zip.addText('ppt/theme/theme2.xml', themeXml())
    await zip.addText('ppt/notesMasters/notesMaster1.xml', notesMasterXml())
    await zip.addText('ppt/notesMasters/_rels/notesMaster1.xml.rels', notesMasterRelsXml())
  }

  for (let i = 0; i < n; i++) {
    const slide = mapped[i]
    await zip.addText(`ppt/slides/slide${i + 1}.xml`, slide.xml)
    const hasNotes = Boolean(pages[i].notes?.trim())
    const notesRel = hasNotes
      ? `<Relationship Id="rId${slide.imageRels.size + slide.soundRels.size + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${i + 1}.xml"/>`
      : ''
    const rels =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>` +
      [...slide.imageRels.entries()]
        .map(([rid, part]) => `<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../${part}"/>`)
        .join('') +
      notesRel +
      `</Relationships>`
    await zip.addText(`ppt/slides/_rels/slide${i + 1}.xml.rels`, rels)
    if (hasNotes) {
      await zip.addText(`ppt/notesSlides/notesSlide${i + 1}.xml`, notesSlideXml(pages[i].notes!.trim()))
      await zip.addText(`ppt/notesSlides/_rels/notesSlide${i + 1}.xml.rels`, notesSlideRelsXml(i + 1))
    }
  }

  for (const m of media.entries()) {
    await zip.addBytes(`ppt/${m.name}`, m.bytes)
  }

  const bytes = await zip.finalize()
  return { bytes, pages: n, natives, notes }
}

/** Resolve relative `/api/media/<id>` URLs in pages to self-contained data URLs on the server. */
export async function inlineServerMediaForPages(pages: PageData[], ownerId?: string | null): Promise<PageData[]> {
  const ids = new Set<string>()
  const scan = (val: unknown): void => {
    if (!val || typeof val !== 'object') return
    const v = val as {
      src?: string
      background?: { type?: unknown; src?: string } | null
      imageFill?: { src?: string } | null
      children?: unknown[]
      elements?: unknown[]
    }
    for (const s of [v.src, v.background?.type === 'image' ? v.background.src : undefined, v.imageFill?.src]) {
      if (typeof s === 'string') {
        const m = s.match(/^\/api\/media\/([a-zA-Z0-9_-]+)/)
        if (m) ids.add(m[1])
      }
    }
    if (Array.isArray(v.children)) v.children.forEach(scan)
    if (Array.isArray(v.elements)) v.elements.forEach(scan)
  }
  for (const p of pages) scan(p)
  if (!ids.size) return pages

  const dataMap = new Map<string, string>()
  try {
    const idList = [...ids]
    const rows = ownerId
      ? await db.$queryRawUnsafe<{ id: string; mime: string; bytes: Buffer }[]>(
          `SELECT id, mime, bytes FROM "Media" WHERE id = ANY($1::text[]) AND "finalizedAt" IS NOT NULL AND ("ownerId" = $2 OR "ownerId" IS NULL)`,
          idList,
          ownerId
        )
      : await db.$queryRawUnsafe<{ id: string; mime: string; bytes: Buffer }[]>(
          `SELECT id, mime, bytes FROM "Media" WHERE id = ANY($1::text[]) AND "finalizedAt" IS NOT NULL`,
          idList
        )
    for (const asset of rows) {
      if (asset?.bytes && asset.bytes.length <= 12 * 1024 * 1024) {
        const mime = asset.mime || 'image/png'
        dataMap.set(`/api/media/${asset.id}`, `data:${mime};base64,${Buffer.from(asset.bytes).toString('base64')}`)
      }
    }
  } catch {
    /* keep relative urls if DB lookup fails */
  }
  if (!dataMap.size) return pages

  const copy = JSON.parse(JSON.stringify(pages)) as PageData[]
  const rewrite = (val: unknown): void => {
    if (!val || typeof val !== 'object') return
    const v = val as {
      src?: string
      background?: { type?: unknown; src?: string } | null
      imageFill?: { src?: string } | null
      children?: unknown[]
      elements?: unknown[]
    }
    if (typeof v.src === 'string' && dataMap.has(v.src)) v.src = dataMap.get(v.src)!
    if (v.background?.type === 'image' && typeof v.background.src === 'string' && dataMap.has(v.background.src)) {
      v.background.src = dataMap.get(v.background.src)!
    }
    if (v.imageFill && typeof v.imageFill.src === 'string' && dataMap.has(v.imageFill.src)) {
      v.imageFill.src = dataMap.get(v.imageFill.src)!
    }
    if (Array.isArray(v.children)) v.children.forEach(rewrite)
    if (Array.isArray(v.elements)) v.elements.forEach(rewrite)
  }
  for (const p of copy) rewrite(p)
  return copy
}

export function exportDesignHeadlessSvg(opts: {
  designWidth: number
  designHeight: number
  pages: PageData[]
  slideNumber?: number
}): { svgs: string[]; singleSvg?: string } {
  if (typeof opts.slideNumber === 'number') {
    const idx = Math.max(0, Math.min(opts.pages.length - 1, Math.floor(opts.slideNumber) - 1))
    const svg = exportPageToSVG(opts.pages[idx], opts.designWidth, opts.designHeight)
    return { svgs: [svg], singleSvg: svg }
  }
  const svgs = exportDesignToSVGs(opts.pages, opts.designWidth, opts.designHeight)
  return { svgs }
}

// ── Short-lived HMAC signed export URL helper ────────────────

function exportSigningSecret(): string {
  const seed = process.env.NAIXTE_EXPORT_SECRET || process.env.NAIXTE_MCP_TOKEN || process.env.DATABASE_URL || 'naixte-local-export'
  return crypto.createHash('sha256').update(`naixte-export-v1:${seed}`).digest('hex')
}

export function signExportUrlParams(params: {
  designId: string
  format: 'pptx' | 'svg' | 'png'
  slide?: number
  ttlSeconds?: number
}): { exp: number; sig: string; relativeUrl: string } {
  const exp = Math.floor(Date.now() / 1000) + (params.ttlSeconds ?? 1800)
  const slideStr = typeof params.slide === 'number' ? String(params.slide) : ''
  const payload = `${params.designId}|${params.format}|${slideStr}|${exp}`
  const sig = crypto.createHmac('sha256', exportSigningSecret()).update(payload).digest('hex').slice(0, 32)
  const qs = new URLSearchParams({
    designId: params.designId,
    format: params.format,
    exp: String(exp),
    sig,
  })
  if (slideStr) qs.set('slide', slideStr)
  return { exp, sig, relativeUrl: `/api/naixte/export?${qs.toString()}` }
}

export function verifyExportSignature(params: {
  designId: string
  format: string
  slide?: string | null
  exp?: string | null
  sig?: string | null
}): boolean {
  if (!params.exp || !params.sig) return false
  const expNum = Number(params.exp)
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) return false
  const payload = `${params.designId}|${params.format}|${params.slide ?? ''}|${expNum}`
  const expected = crypto.createHmac('sha256', exportSigningSecret()).update(payload).digest('hex').slice(0, 32)
  const providedBuf = Buffer.from(params.sig)
  const expectedBuf = Buffer.from(expected)
  if (providedBuf.length !== expectedBuf.length) return false
  return crypto.timingSafeEqual(providedBuf, expectedBuf)
}
