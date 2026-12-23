import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { db } from '@/lib/db'
import { canonicalMediaMime, uploadBytesMatchMime } from '@/lib/media/sniff'
import { isKnownFamily, parseTtfUrlFromCss2, snapWeight } from '@/lib/pdf/fonts'
import { isBlockedHostname, safeFetch } from '@/lib/mcp/ssrf-guard'
import { exportPageToSVG } from '@/lib/svg-export'
import type { PageData } from '@/lib/types'
import { naixteQuery } from '@/naixte/db/pg'
import { fixNonSquareSvgPathsForResvg } from '@/naixte/vector-utils'

const MAX_INGEST_BYTES = 12 * 1024 * 1024 // 12 MB safety cap

export function isSafeRemoteImageUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl)
    if (u.protocol !== 'https:') return false
    const host = u.hostname.toLowerCase()
    if (!host) return false
    return !isBlockedHostname(host)
  } catch {
    return false
  }
}

export async function fetchRemoteImageSafe(url: string): Promise<{ bytes: Buffer; contentType: string }> {
  if (!isSafeRemoteImageUrl(url)) {
    throw new Error('Only public https:// image URLs are allowed (private/local hosts are blocked).')
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15_000)
  try {
    const res = await safeFetch(url, {
      signal: controller.signal,
      headers: { Accept: 'image/*' },
    })
    if (res.url) {
      const finalUrl = new URL(res.url)
      if (finalUrl.protocol !== 'https:') {
        throw new Error('Only public https:// image URLs are allowed (redirect to non-https blocked).')
      }
    }
    if (!res.ok) throw new Error(`Remote image returned HTTP ${res.status}`)
    const contentLength = Number(res.headers.get('content-length') || '0')
    if (contentLength > MAX_INGEST_BYTES) {
      throw new Error(`Image exceeds ${Math.round(MAX_INGEST_BYTES / 1048576)} MB limit`)
    }
    let buf: Buffer
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader()
      const chunks: Buffer[] = []
      let total = 0
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (!value) continue
          total += value.byteLength
          if (total > MAX_INGEST_BYTES) {
            await reader.cancel().catch(() => {})
            throw new Error(`Image exceeds ${Math.round(MAX_INGEST_BYTES / 1048576)} MB limit`)
          }
          chunks.push(Buffer.from(value))
        }
      } finally {
        reader.releaseLock()
      }
      buf = Buffer.concat(chunks, total)
    } else {
      buf = Buffer.from(await res.arrayBuffer())
    }
    if (buf.length === 0 || buf.length > MAX_INGEST_BYTES) {
      throw new Error(`Invalid image size (${buf.length} bytes)`)
    }
    const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    return { bytes: buf, contentType }
  } finally {
    clearTimeout(timer)
  }
}

function sniffRasterMime(bytes: Buffer, declared?: string): string | null {
  const candidates = [
    declared ? canonicalMediaMime(declared) : null,
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'image/avif',
    'image/bmp',
  ].filter((m): m is string => Boolean(m && m.startsWith('image/')))

  const seen = new Set<string>()
  const u8 = new Uint8Array(bytes)
  for (const mime of candidates) {
    if (seen.has(mime)) continue
    seen.add(mime)
    if (uploadBytesMatchMime(u8, mime)) return mime
  }
  return null
}

export interface StoredMediaResult {
  mediaId: string
  url: string
  mime: string
  bytes: number
  width: number
  height: number
  deduped: boolean
  assetId?: string
}

/**
 * Persists validated raster image bytes (PNG/JPEG/WebP/GIF/AVIF/BMP) into NAIXTE's
 * `"Media"` table (SHA-256 deduped per owner, magic-byte verified) and optionally
 * registers it inside `naixte.asset_catalog` so AI can search & reuse it immediately.
 */
export async function storeBinaryMedia(opts: {
  bytes: Buffer
  declaredMime?: string
  filename?: string
  ownerId: string | null
  saveToCatalog?: boolean
  title?: string
  tags?: string[]
  assetType?: 'photo' | 'illustration' | 'logo' | 'icon'
}): Promise<StoredMediaResult> {
  if (!opts.bytes.length || opts.bytes.length > MAX_INGEST_BYTES) {
    throw new Error(`Image bytes must be between 1 byte and ${Math.round(MAX_INGEST_BYTES / 1048576)} MB.`)
  }

  const mime = sniffRasterMime(opts.bytes, opts.declaredMime)
  if (!mime) {
    throw new Error('Unsupported or invalid image bytes. Allowed raster formats: PNG, JPEG, WebP, GIF, AVIF, BMP.')
  }

  let width = 0
  let height = 0
  try {
    const meta = await sharp(opts.bytes).metadata()
    width = meta.width ?? 0
    height = meta.height ?? 0
  } catch {
    // non-fatal metadata probe
  }

  const contentHash = crypto.createHash('sha256').update(opts.bytes).digest('hex')
  const safeName = (opts.filename || opts.title || 'naixte-image')
    .replace(/[^a-zA-Z0-9._ -]/g, '')
    .trim()
    .slice(0, 140) || 'naixte-image'

  // Same-owner SHA-256 deduplication
  const existing = await db.media.findFirst({
    where: {
      contentHash,
      ownerId: opts.ownerId,
      finalizedAt: { not: null },
    },
    select: { id: true, mime: true, size: true },
  })

  let mediaId: string
  let deduped = false
  if (existing) {
    mediaId = existing.id
    deduped = true
  } else {
    const created = await db.media.create({
      data: {
        mime,
        size: opts.bytes.length,
        bytes: new Uint8Array(opts.bytes),
        ownerId: opts.ownerId,
        finalizedAt: new Date(),
        contentHash,
        name: safeName,
        keepInLibrary: true,
      },
      select: { id: true },
    })
    mediaId = created.id
  }

  const url = `/api/media/${mediaId}`
  let assetId: string | undefined

  if (opts.saveToCatalog !== false) {
    const title = (opts.title || safeName).slice(0, 100)
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'media'
    assetId = `media-${slug}-${mediaId.slice(-6)}`
    const tags = opts.tags?.length ? opts.tags : [opts.assetType || 'photo', 'uploaded']
    await naixteQuery(
      `INSERT INTO naixte.asset_catalog (id, owner_id, asset_type, title, tags, source_ref, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
       ON CONFLICT (id) DO UPDATE SET source_ref = EXCLUDED.source_ref, title = EXCLUDED.title`,
      [
        assetId,
        opts.ownerId,
        opts.assetType || 'photo',
        title,
        tags,
        url,
        JSON.stringify({ mediaId, mime, width, height, bytes: opts.bytes.length }),
      ]
    )
  }

  return {
    mediaId,
    url,
    mime,
    bytes: opts.bytes.length,
    width,
    height,
    deduped,
    ...(assetId ? { assetId } : {}),
  }
}

/**
 * Pre-inlines local `/photos/...` and `/api/media/<id>` image references into data URIs
 * so `sharp` (librsvg) renders embedded photos cleanly during server-side PNG preview rendering.
 */
async function inlinePageMediaForServerSvg(page: PageData, ownerId?: string | null): Promise<PageData> {
  const copy = JSON.parse(JSON.stringify(page)) as PageData
  const cache = new Map<string, string>()

  const resolveSrc = async (src: string): Promise<string> => {
    if (!src || src.startsWith('data:')) return src
    const hit = cache.get(src)
    if (hit) return hit

    if (src.startsWith('/api/media/')) {
      const m = src.match(/^\/api\/media\/([a-zA-Z0-9_-]+)/)
      if (m) {
        try {
          const rows = ownerId
            ? await db.$queryRawUnsafe<{ mime: string; bytes: Buffer }[]>(
                `SELECT mime, bytes FROM "Media" WHERE id = $1 AND "finalizedAt" IS NOT NULL AND ("ownerId" = $2 OR "ownerId" IS NULL) LIMIT 1`,
                m[1],
                ownerId
              )
            : await db.$queryRawUnsafe<{ mime: string; bytes: Buffer }[]>(
                `SELECT mime, bytes FROM "Media" WHERE id = $1 AND "finalizedAt" IS NOT NULL LIMIT 1`,
                m[1]
              )
          if (rows[0]?.bytes) {
            const dataUrl = `data:${rows[0].mime || 'image/png'};base64,${Buffer.from(rows[0].bytes).toString('base64')}`
            cache.set(src, dataUrl)
            return dataUrl
          }
        } catch {
          return src
        }
      }
    }

    if (src.startsWith('/') && !src.startsWith('//') && !src.startsWith('/api/')) {
      const publicRoot = path.resolve(process.cwd(), 'public')
      const resolved = path.resolve(publicRoot, src.replace(/^\/+/, ''))
      if (resolved.startsWith(publicRoot + path.sep)) {
        try {
          const buf = await fs.readFile(resolved)
          const lower = resolved.toLowerCase()
          const mime = lower.endsWith('.svg')
            ? 'image/svg+xml'
            : lower.endsWith('.png')
              ? 'image/png'
              : lower.endsWith('.webp')
                ? 'image/webp'
                : 'image/jpeg'
          const dataUrl = `data:${mime};base64,${buf.toString('base64')}`
          cache.set(src, dataUrl)
          return dataUrl
        } catch {
          return src
        }
      }
    }

    return src
  }

  const walk = async (els: unknown[]): Promise<void> => {
    for (const raw of els) {
      if (!raw || typeof raw !== 'object') continue
      const item = raw as { src?: unknown; imageFill?: { src?: unknown } | null; children?: unknown[] }
      if (typeof item.src === 'string' && !item.src.startsWith('data:')) {
        item.src = await resolveSrc(item.src)
      }
      if (item.imageFill && typeof item.imageFill.src === 'string' && !item.imageFill.src.startsWith('data:')) {
        item.imageFill.src = await resolveSrc(item.imageFill.src)
      }
      if (Array.isArray(item.children)) await walk(item.children)
    }
  }

  if (copy.background?.type === 'image' && typeof copy.background.src === 'string' && !copy.background.src.startsWith('data:')) {
    copy.background.src = await resolveSrc(copy.background.src)
  }
  await walk(copy.elements ?? [])
  return copy
}

/**
 * Splits `stop-color="rgba(r, g, b, a)"` into SVG-1.1-safe `stop-color="rgb(r,g,b)" stop-opacity="a"`
 * so librsvg / sharp renders smooth radial spotlights & transparent vignettes without hard rings.
 */
export function fixSvgRgbaStops(svg: string): string {
  return svg.replace(
    /stop-color="rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)"/gi,
    (_m, r: string, g: string, b: string, a: string) =>
      `stop-color="rgb(${r},${g},${b})" stop-opacity="${Math.min(1, Math.max(0, Number(a))).toFixed(3)}"`
  )
}

const fontTtfFileCache = new Map<string, string | null>()

async function ensureGoogleFontTtfFile(family: string, weight: number, italic: boolean): Promise<string | null> {
  const key = `${family}|${weight}|${italic ? 'i' : 'n'}`
  if (fontTtfFileCache.has(key)) return fontTtfFileCache.get(key) ?? null
  if (!isKnownFamily(family)) {
    fontTtfFileCache.set(key, null)
    return null
  }
  const snapped = snapWeight(family, weight)
  const slug = `${family.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${snapped}${italic ? 'i' : ''}`
  const cacheDir = path.join(os.tmpdir(), 'naixte-fonts')
  const filePath = path.join(cacheDir, `${slug}.ttf`)

  try {
    await fs.access(filePath)
    fontTtfFileCache.set(key, filePath)
    return filePath
  } catch {
    // not cached on disk yet
  }

  const encFamily = encodeURIComponent(family).replace(/%20/g, '+')
  const candidateUrls = italic
    ? [
        `https://fonts.googleapis.com/css2?family=${encFamily}:ital,wght@1,${snapped}&display=swap`,
        `https://fonts.googleapis.com/css2?family=${encFamily}:wght@${snapped}&display=swap`,
      ]
    : [`https://fonts.googleapis.com/css2?family=${encFamily}:wght@${snapped}&display=swap`]

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    // `curl/7.81.0` UA makes Google Fonts CSS2 return raw TrueType (.ttf) URLs
    // (MSIE 8.0 returns legacy .eot kit URLs which Resvg cannot load).
    let ttfUrl: string | null = null
    for (const cssUrl of candidateUrls) {
      const cssRes = await fetch(cssUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'curl/7.81.0' },
      })
      if (!cssRes.ok) continue
      const css = await cssRes.text()
      ttfUrl = parseTtfUrlFromCss2(css)
      if (ttfUrl) break
    }
    if (!ttfUrl) {
      return null
    }
    const fontRes = await fetch(ttfUrl, { signal: controller.signal })
    if (!fontRes.ok) {
      return null
    }
    const buf = Buffer.from(await fontRes.arrayBuffer())
    await fs.mkdir(cacheDir, { recursive: true })
    await fs.writeFile(filePath, buf)
    fontTtfFileCache.set(key, filePath)
    return filePath
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function collectPageFontFiles(page: PageData): Promise<string[]> {
  const needed = new Map<string, { family: string; weight: number; italic: boolean }>()
  const addReq = (family: string, weight: number, italic: boolean) => {
    const clean = family.split(',')[0].replace(/['"]/g, '').trim()
    if (!clean || !isKnownFamily(clean)) return
    needed.set(`${clean}|${weight}|${italic}`, { family: clean, weight, italic })
  }

  const walk = (els: unknown[]) => {
    for (const raw of els) {
      if (!raw || typeof raw !== 'object') continue
      const el = raw as Record<string, unknown>
      if (el.type === 'text' && typeof el.fontFamily === 'string') {
        addReq(el.fontFamily, el.bold ? 700 : 400, Boolean(el.italic))
        if (Array.isArray(el.spans) && el.spans.length > 0) {
          addReq(el.fontFamily, 400, false)
          addReq(el.fontFamily, 700, false)
          for (const sp of el.spans as Record<string, unknown>[]) {
            if (sp?.italic) addReq(el.fontFamily, sp.bold ? 700 : 400, true)
          }
        }
      } else if (el.type === 'table' && typeof el.fontFamily === 'string') {
        addReq(el.fontFamily, 400, false)
        addReq(el.fontFamily, 700, false)
      } else if (el.type === 'image' && typeof el.src === 'string' && el.src.startsWith('data:image/svg+xml;base64,')) {
        try {
          const decoded = Buffer.from(el.src.slice('data:image/svg+xml;base64,'.length), 'base64').toString('utf8')
          const matches = decoded.matchAll(/font-family="([^"]+)"/g)
          for (const m of matches) {
            addReq(m[1], 400, false)
            addReq(m[1], 700, false)
          }
        } catch {
          // ignore decode error
        }
      }
      if (Array.isArray(el.children)) walk(el.children)
    }
  }
  walk(page.elements ?? [])

  addReq('Inter', 400, false)

  const files: string[] = []
  await Promise.all(
    [...needed.values()].slice(0, 20).map(async ({ family, weight, italic }) => {
      const fp = await ensureGoogleFontTtfFile(family, weight, italic)
      if (fp) files.push(fp)
    })
  )
  return files
}

export interface SlidePngPreview {
  pngBytes: Buffer
  base64: string
  width: number
  height: number
  engine?: 'resvg' | 'sharp'
  fontsLoaded?: number
}

/**
 * Pre-rasterizes any nested `data:image/svg+xml;base64,...` image containing `<text>`
 * using `@resvg/resvg-js` + the page's Google Fonts `fontFiles` so nested SVG wordmarks,
 * sticker titles, and custom SVG charts NEVER lose their `<text>` labels inside outer Resvg!
 */
async function rasterizeNestedTextSvgs(page: PageData, fontFiles: string[]): Promise<PageData> {
  const { Resvg } = await import('@resvg/resvg-js')
  const copy = JSON.parse(JSON.stringify(page)) as PageData

  const walk = (els: unknown[]): void => {
    for (const raw of els) {
      if (!raw || typeof raw !== 'object') continue
      const item = raw as { type?: string; src?: unknown; width?: number; children?: unknown[] }
      if (
        item.type === 'image' &&
        typeof item.src === 'string' &&
        item.src.startsWith('data:image/svg+xml;base64,')
      ) {
        try {
          const decoded = Buffer.from(item.src.slice('data:image/svg+xml;base64,'.length), 'base64').toString('utf8')
          if (/<text[\s>]/i.test(decoded)) {
            const fixedInner = fixSvgRgbaStops(decoded)
            const targetW = Math.min(1600, Math.max(160, Math.round((Number(item.width) || 400) * 2)))
            const innerResvg = new Resvg(fixedInner, {
              fitTo: { mode: 'width', value: targetW },
              font: {
                fontFiles,
                loadSystemFonts: true,
                defaultFontFamily: 'Inter',
              },
            })
            const innerPng = Buffer.from(innerResvg.render().asPng())
            item.src = `data:image/png;base64,${innerPng.toString('base64')}`
          }
        } catch {
          // leave original SVG src if inner rasterization fails
        }
      }
      if (Array.isArray(item.children)) walk(item.children)
    }
  }

  walk(copy.elements ?? [])
  return copy
}

/**
 * Headless server-side SVG -> PNG renderer.
 * Uses `@resvg/resvg-js` with real Google Fonts TTF `fontFiles` for 100% browser-faithful
 * typography on Windows/macOS/Linux without Chromium; pre-rasterizes nested `<text>` SVGs
 * so embedded logos/stickers/charts never drop text; falls back gracefully to `sharp`.
 */
export async function renderSlideToPng(
  page: PageData,
  designWidth: number,
  designHeight: number,
  maxWidth = 960,
  ownerId?: string | null
): Promise<SlidePngPreview> {
  const inlined = await inlinePageMediaForServerSvg(page, ownerId)
  const clampedW = Math.min(1920, Math.max(240, Math.round(maxWidth)))

  try {
    const fontFiles = await collectPageFontFiles(inlined)
    const prepared = await rasterizeNestedTextSvgs(inlined, fontFiles)
    const rawSvg = exportPageToSVG(prepared, designWidth, designHeight)
    const fixedSvg = fixNonSquareSvgPathsForResvg(fixSvgRgbaStops(rawSvg))
    const { Resvg } = await import('@resvg/resvg-js')
    const resvg = new Resvg(fixedSvg, {
      fitTo: { mode: 'width', value: clampedW },
      font: {
        fontFiles,
        loadSystemFonts: true,
        defaultFontFamily: 'Inter',
      },
    })
    const rendered = resvg.render()
    const pngBytes = Buffer.from(rendered.asPng())
    return {
      pngBytes,
      base64: pngBytes.toString('base64'),
      width: rendered.width,
      height: rendered.height,
      engine: 'resvg',
      fontsLoaded: fontFiles.length,
    }
  } catch {
    const rawSvg = exportPageToSVG(inlined, designWidth, designHeight)
    const fixedSvg = fixSvgRgbaStops(rawSvg)
    const { data, info } = await sharp(Buffer.from(fixedSvg, 'utf8'), { density: 144 })
      .resize({ width: clampedW, withoutEnlargement: true })
      .png({ compressionLevel: 8 })
      .toBuffer({ resolveWithObject: true })

    return {
      pngBytes: data,
      base64: data.toString('base64'),
      width: info.width,
      height: info.height,
      engine: 'sharp',
      fontsLoaded: 0,
    }
  }
}

/**
 * Generates a transparent organic monochrome analog film grain PNG data URL
 * for cinema/editorial poster texture overlays (`pattern: { kind: "grain" }`).
 */
export async function buildFilmGrainOverlayDataUrl(
  width: number,
  height: number,
  intensity = 0.08
): Promise<string> {
  const clampedInt = Math.min(0.45, Math.max(0.02, intensity))
  // Render at half-res (up to 640px) for crisp authentic 35mm grain particle size & fast payload
  const gw = Math.min(640, Math.max(160, Math.round(width / 2)))
  const gh = Math.min(800, Math.max(160, Math.round(height / 2)))
  const raw = Buffer.allocUnsafe(gw * gh * 4)
  // Fast deterministic PRNG (xorshift32) for consistent organic grain
  let seed = 2463534242
  const maxAlpha = Math.round(clampedInt * 255)
  for (let i = 0; i < raw.length; i += 4) {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    const v = seed & 0xff
    const bright = v > 127 ? 245 : 12
    raw[i] = bright
    raw[i + 1] = bright
    raw[i + 2] = bright
    raw[i + 3] = Math.round(((v & 0x7f) / 127) * maxAlpha)
  }
  const png = await sharp(raw, { raw: { width: gw, height: gh, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toBuffer()
  return `data:image/png;base64,${png.toString('base64')}`
}

export interface ProcessImageOptions {
  bytes: Buffer
  preResize?: { width: number; height: number }
  crop?: { left: number; top: number; width: number; height: number }
  resize?: { width: number; height?: number; fit?: 'cover' | 'contain' | 'fill' }
  fadeBottom?: number // 0..0.85 fraction of height to fade smoothly to alpha=0
  fadeTop?: number
  fadeLeft?: number
  fadeRight?: number
  duotone?: { shadowColor: string; highlightColor: string; intensity?: number }
  fadeToColor?: {
    color: string
    direction?: 'bottom' | 'top' | 'left' | 'right'
    start?: number // 0..1 fraction where fade begins (default 0.25)
    end?: number // 0..1 fraction where target color reaches 100% (default 0.92)
  }
  clipCircle?: { cx: number; cy: number; r: number }
  brightness?: number // multiplier e.g. 0.5..2.0 (default 1)
  saturation?: number // multiplier e.g. 0..2.5 (default 1)
  contrast?: number // -50..50
  blur?: number // 0..20
  grain?: number // 0..0.5 organic monochrome film grain intensity
  removeSolidBg?: { color?: string; tolerance?: number }
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, '').trim()
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
  if (full.length !== 6) return [255, 255, 255]
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)]
}

/**
 * Pure server-side Photobash Image Processor powered by `sharp`:
 * supports crop, resize, color grading, solid-color chroma alpha knockout,
 * and smooth linear alpha feathering (fadeBottom / fadeTop / fadeLeft / fadeRight)
 * so subject photos blend seamlessly into poster backgrounds with zero box edges.
 */
export async function processImageSharp(opts: ProcessImageOptions): Promise<{ bytes: Buffer; width: number; height: number }> {
  let workingBytes = opts.bytes
  if (opts.preResize && opts.preResize.width > 0 && opts.preResize.height > 0) {
    workingBytes = await sharp(opts.bytes)
      .resize(Math.min(4096, Math.round(opts.preResize.width)), Math.min(4096, Math.round(opts.preResize.height)), { fit: 'fill' })
      .png()
      .toBuffer()
  }
  let pipeline = sharp(workingBytes).ensureAlpha()

  if (opts.crop) {
    const meta = await sharp(workingBytes).metadata()
    const mw = meta.width || 1
    const mh = meta.height || 1
    const left = Math.max(0, Math.min(mw - 1, Math.round(opts.crop.left)))
    const top = Math.max(0, Math.min(mh - 1, Math.round(opts.crop.top)))
    const width = Math.max(1, Math.min(mw - left, Math.round(opts.crop.width)))
    const height = Math.max(1, Math.min(mh - top, Math.round(opts.crop.height)))
    pipeline = pipeline.extract({ left, top, width, height })
  }

  if (opts.resize?.width) {
    pipeline = pipeline.resize({
      width: Math.min(3840, Math.max(16, Math.round(opts.resize.width))),
      ...(opts.resize.height ? { height: Math.min(3840, Math.max(16, Math.round(opts.resize.height))) } : {}),
      fit: opts.resize.fit || 'cover',
    })
  }

  if (typeof opts.brightness === 'number' || typeof opts.saturation === 'number') {
    pipeline = pipeline.modulate({
      ...(typeof opts.brightness === 'number' ? { brightness: Math.min(2.5, Math.max(0.2, opts.brightness)) } : {}),
      ...(typeof opts.saturation === 'number' ? { saturation: Math.min(2.5, Math.max(0, opts.saturation)) } : {}),
    })
  }

  if (typeof opts.contrast === 'number' && opts.contrast !== 0) {
    const c = Math.min(50, Math.max(-50, opts.contrast))
    const slope = 1 + c / 100
    const intercept = 128 * (1 - slope)
    pipeline = pipeline.linear(slope, intercept)
  }

  if (typeof opts.blur === 'number' && opts.blur >= 0.3) {
    pipeline = pipeline.blur(Math.min(20, opts.blur))
  }

  let { data: rawBuf, info } = await pipeline.raw().toBuffer({ resolveWithObject: true })
  const w = info.width
  const h = info.height

  // Optional solid-backdrop alpha knockout with soft edge ramp
  if (opts.removeSolidBg) {
    const [tr, tg, tb] = parseHexRgb(opts.removeSolidBg.color || '#FFFFFF')
    const tol = Math.min(180, Math.max(5, Number(opts.removeSolidBg.tolerance ?? 32)))
    const feather = tol * 1.45
    const out = Buffer.from(rawBuf)
    for (let i = 0; i < out.length; i += 4) {
      const dr = out[i] - tr
      const dg = out[i + 1] - tg
      const db = out[i + 2] - tb
      const dist = Math.sqrt(dr * dr + dg * dg + db * db)
      if (dist <= tol) {
        out[i + 3] = 0
      } else if (dist < feather) {
        const factor = (dist - tol) / Math.max(1, feather - tol)
        out[i + 3] = Math.round(out[i + 3] * factor)
      }
    }
    rawBuf = out
  }

  // Soft linear alpha feathering along requested edges (dest-in alpha multiplier)
  const fBottom = typeof opts.fadeBottom === 'number' ? Math.min(0.85, Math.max(0, opts.fadeBottom)) : 0
  const fTop = typeof opts.fadeTop === 'number' ? Math.min(0.85, Math.max(0, opts.fadeTop)) : 0
  const fLeft = typeof opts.fadeLeft === 'number' ? Math.min(0.85, Math.max(0, opts.fadeLeft)) : 0
  const fRight = typeof opts.fadeRight === 'number' ? Math.min(0.85, Math.max(0, opts.fadeRight)) : 0

  if (fBottom > 0 || fTop > 0 || fLeft > 0 || fRight > 0) {
    const out = Buffer.from(rawBuf)
    const topPx = fTop * h
    const botStart = (1 - fBottom) * h
    const botSpan = Math.max(1, fBottom * h)
    const leftPx = fLeft * w
    const rightStart = (1 - fRight) * w
    const rightSpan = Math.max(1, fRight * w)

    for (let y = 0; y < h; y++) {
      let ay = 1
      if (fTop > 0 && y < topPx) ay *= y / Math.max(1, topPx)
      if (fBottom > 0 && y > botStart) ay *= Math.max(0, (h - y) / botSpan)
      for (let x = 0; x < w; x++) {
        let a = ay
        if (fLeft > 0 && x < leftPx) a *= x / Math.max(1, leftPx)
        if (fRight > 0 && x > rightStart) a *= Math.max(0, (w - x) / rightSpan)
        if (a < 1) {
          const idx = (y * w + x) * 4 + 3
          // Smoothstep curve for natural photographic falloff
          const smooth = a * a * (3 - 2 * a)
          out[idx] = Math.round(out[idx] * smooth)
        }
      }
    }
    rawBuf = out
  }

  // Optional duotone color grading (maps pixel luminance cleanly between shadowColor -> highlightColor)
  if (opts.duotone) {
    const [sr, sg, sb] = parseHexRgb(opts.duotone.shadowColor || '#111111')
    const [hr, hg, hb] = parseHexRgb(opts.duotone.highlightColor || '#E2A829')
    const intensity = opts.duotone.intensity !== undefined ? Math.min(1, Math.max(0, opts.duotone.intensity)) : 1
    const out = Buffer.from(rawBuf)
    for (let i = 0; i < out.length; i += 4) {
      if (out[i + 3] === 0) continue
      const lum = (0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2]) / 255
      const dr = sr + (hr - sr) * lum
      const dg = sg + (hg - sg) * lum
      const db = sb + (hb - sb) * lum
      out[i] = Math.round(out[i] * (1 - intensity) + dr * intensity)
      out[i + 1] = Math.round(out[i + 1] * (1 - intensity) + dg * intensity)
      out[i + 2] = Math.round(out[i + 2] * (1 - intensity) + db * intensity)
    }
    rawBuf = out
  }

  // Optional smooth gradient blend into a solid target hex color (e.g. photo fading smoothly into #E2A829 or #050505)
  if (opts.fadeToColor && opts.fadeToColor.color) {
    const [cr, cg, cb] = parseHexRgb(opts.fadeToColor.color)
    const dir = opts.fadeToColor.direction || 'bottom'
    const start = Math.min(0.95, Math.max(0, opts.fadeToColor.start ?? 0.25))
    const end = Math.min(1, Math.max(start + 0.05, opts.fadeToColor.end ?? 0.92))
    const span = Math.max(0.01, end - start)
    const out = Buffer.from(rawBuf)
    for (let y = 0; y < h; y++) {
      const ny = y / Math.max(1, h - 1)
      for (let x = 0; x < w; x++) {
        const nx = x / Math.max(1, w - 1)
        const pos = dir === 'bottom' ? ny : dir === 'top' ? 1 - ny : dir === 'right' ? nx : 1 - nx
        if (pos <= start) continue
        const rawT = Math.min(1, (pos - start) / span)
        const t = rawT * rawT * (3 - 2 * rawT)
        const idx = (y * w + x) * 4
        out[idx] = Math.round(out[idx] * (1 - t) + cr * t)
        out[idx + 1] = Math.round(out[idx + 1] * (1 - t) + cg * t)
        out[idx + 2] = Math.round(out[idx + 2] * (1 - t) + cb * t)
      }
    }
    rawBuf = out
  }

  // Optional anti-aliased circular clipping mask in local pixel coordinates
  if (opts.clipCircle && opts.clipCircle.r > 0) {
    const { cx, cy, r } = opts.clipCircle
    const out = Buffer.from(rawBuf)
    for (let y = 0; y < h; y++) {
      const dy = y + 0.5 - cy
      for (let x = 0; x < w; x++) {
        const dx = x + 0.5 - cx
        const dist = Math.sqrt(dx * dx + dy * dy)
        const edge = r + 0.75 - dist
        if (edge <= 0) {
          out[(y * w + x) * 4 + 3] = 0
        } else if (edge < 1.5) {
          const idx = (y * w + x) * 4 + 3
          out[idx] = Math.round(out[idx] * (edge / 1.5))
        }
      }
    }
    rawBuf = out
  }

  // Optional organic monochrome analog film grain (respects existing alpha transparency)
  if (typeof opts.grain === 'number' && opts.grain > 0.005) {
    const strength = Math.min(0.5, opts.grain) * 90
    const out = Buffer.from(rawBuf)
    let seed = 1357924681
    for (let i = 0; i < out.length; i += 4) {
      if (out[i + 3] === 0) continue
      seed ^= seed << 13
      seed ^= seed >>> 17
      seed ^= seed << 5
      const delta = (((seed & 0xff) / 255) - 0.5) * 2 * strength
      out[i] = Math.min(255, Math.max(0, Math.round(out[i] + delta)))
      out[i + 1] = Math.min(255, Math.max(0, Math.round(out[i + 1] + delta)))
      out[i + 2] = Math.min(255, Math.max(0, Math.round(out[i + 2] + delta)))
    }
    rawBuf = out
  }

  const pngBytes = await sharp(rawBuf, { raw: { width: w, height: h, channels: 4 } })
    .png({ compressionLevel: 8 })
    .toBuffer()

  return { bytes: pngBytes, width: w, height: h }
}

/**
 * Loads image bytes from a local `/api/media/<id>`, `/photos/...`, `data:image/...`,
 * or public `https://` URL for processing by `naixte_image_process` / `naixte_image_edit`.
 */
export async function loadImageSourceBytes(
  src: string,
  ownerId?: string | null
): Promise<{ bytes: Buffer; mime: string }> {
  const s = src.trim()
  const dataMatch = s.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i)
  if (dataMatch) {
    return { bytes: Buffer.from(dataMatch[2], 'base64'), mime: dataMatch[1].toLowerCase() }
  }
  if (s.startsWith('/api/media/')) {
    const m = s.match(/^\/api\/media\/([a-zA-Z0-9_-]+)/)
    if (m) {
      const rows = ownerId
        ? await db.$queryRawUnsafe<{ mime: string; bytes: Buffer }[]>(
            `SELECT mime, bytes FROM "Media" WHERE id = $1 AND "finalizedAt" IS NOT NULL AND ("ownerId" = $2 OR "ownerId" IS NULL) LIMIT 1`,
            m[1],
            ownerId
          )
        : await db.$queryRawUnsafe<{ mime: string; bytes: Buffer }[]>(
            `SELECT mime, bytes FROM "Media" WHERE id = $1 AND "finalizedAt" IS NOT NULL LIMIT 1`,
            m[1]
          )
      if (rows[0]?.bytes) {
        return { bytes: Buffer.from(rows[0].bytes), mime: rows[0].mime || 'image/png' }
      }
    }
    throw new Error(`Media not found: ${s}`)
  }
  if (s.startsWith('/') && !s.startsWith('//') && !s.startsWith('/api/')) {
    const publicRoot = path.resolve(process.cwd(), 'public')
    const resolved = path.resolve(publicRoot, s.replace(/^\/+/, ''))
    if (resolved.startsWith(publicRoot + path.sep)) {
      const buf = await fs.readFile(resolved)
      const mime = resolved.toLowerCase().endsWith('.png')
        ? 'image/png'
        : resolved.toLowerCase().endsWith('.svg')
          ? 'image/svg+xml'
          : 'image/jpeg'
      return { bytes: buf, mime }
    }
  }
  if (s.startsWith('https://')) {
    const fetched = await fetchRemoteImageSafe(s)
    return { bytes: fetched.bytes, mime: fetched.contentType || 'image/png' }
  }
  throw new Error('Unsupported image source. Provide /api/media/<id>, /photos/..., https://..., or data:image/...;base64,...')
}

/**
 * Probes actual pixel dimensions of an image source (`/api/media/...`, `/photos/...`, `data:...`, `https://...`)
 * so `FrameElement` and `ImageElement` never distort non-square photos inside circular/custom frames.
 */
export async function probeImageDimensions(
  src: string,
  ownerId?: string | null
): Promise<{ width: number; height: number } | null> {
  try {
    const loaded = await loadImageSourceBytes(src, ownerId)
    const meta = await sharp(loaded.bytes).metadata()
    if (meta.width && meta.height) {
      return { width: meta.width, height: meta.height }
    }
    return null
  } catch {
    return null
  }
}

/**
 * Crops an image around `(focalX, focalY)` in `[0..1, 0..1]` with `zoom >= 1`
 * to match the exact aspect ratio of a target frame, preserving crisp quality.
 */
export async function cropImageForFrame(opts: {
  src: string
  targetWidth: number
  targetHeight: number
  focalX?: number
  focalY?: number
  zoom?: number
  ownerId: string | null
}): Promise<{ url: string; width: number; height: number } | null> {
  try {
    const loaded = await loadImageSourceBytes(opts.src)
    const meta = await sharp(loaded.bytes).metadata()
    const iw = meta.width || 0
    const ih = meta.height || 0
    if (!iw || !ih) return null

    const zoom = Math.min(4, Math.max(1, Number(opts.zoom) || 1))
    const fx = Math.min(1, Math.max(0, opts.focalX !== undefined ? Number(opts.focalX) : 0.5))
    const fy = Math.min(1, Math.max(0, opts.focalY !== undefined ? Number(opts.focalY) : 0.5))

    const targetAspect = Math.max(0.1, opts.targetWidth / Math.max(1, opts.targetHeight))
    const srcAspect = iw / ih

    let cropW: number
    let cropH: number
    if (srcAspect > targetAspect) {
      cropH = ih / zoom
      cropW = cropH * targetAspect
    } else {
      cropW = iw / zoom
      cropH = cropW / targetAspect
    }
    cropW = Math.max(16, Math.min(iw, Math.round(cropW)))
    cropH = Math.max(16, Math.min(ih, Math.round(cropH)))

    const left = Math.max(0, Math.min(iw - cropW, Math.round(fx * iw - cropW / 2)))
    const top = Math.max(0, Math.min(ih - cropH, Math.round(fy * ih - cropH / 2)))

    const outW = Math.min(1400, Math.max(64, Math.round(opts.targetWidth * 1.5)))
    const outH = Math.min(1400, Math.max(64, Math.round(opts.targetHeight * 1.5)))
    const buf = await sharp(loaded.bytes)
      .extract({ left, top, width: cropW, height: cropH })
      .resize(outW, outH, { fit: 'cover' })
      .jpeg({ quality: 88 })
      .toBuffer()

    const stored = await storeBinaryMedia({
      bytes: buf,
      declaredMime: 'image/jpeg',
      filename: `frame-crop-${Date.now().toString(36)}.jpg`,
      ownerId: opts.ownerId,
      saveToCatalog: false,
    })
    return { url: stored.url, width: outW, height: outH }
  } catch {
    return null
  }
}

/**
 * Renders a clipped editorial photo-panel (`type: "masked_image"`):
 * places a photo inside `photoRect` on a `width x height` transparent canvas (optionally backed
 * by `bgFill`), applies `duotone` + `fadeToColor`, and clips cleanly to `clipCircle` (minus
 * optional `excludeCircle` for crescent arcs!) or an arbitrary SVG `clipPath`.
 */
export async function renderMaskedPhotoPng(opts: {
  width: number
  height: number
  photoBytes: Buffer
  photoRect?: { x: number; y: number; width: number; height: number }
  bgFill?: string
  duotone?: { shadowColor: string; highlightColor: string; intensity?: number }
  fadeToColor?: { color: string; direction?: 'bottom' | 'top' | 'left' | 'right'; start?: number; end?: number }
  brightness?: number
  saturation?: number
  contrast?: number
  clipCircle?: { cx: number; cy: number; r: number }
  excludeCircle?: { cx: number; cy: number; r: number }
}): Promise<{ bytes: Buffer; width: number; height: number }> {
  const w = Math.min(1920, Math.max(32, Math.round(opts.width)))
  const h = Math.min(1920, Math.max(32, Math.round(opts.height)))
  const rect = opts.photoRect ?? { x: 0, y: 0, width: w, height: h }
  const pw = Math.max(16, Math.round(rect.width))
  const ph = Math.max(16, Math.round(rect.height))

  const graded = await processImageSharp({
    bytes: opts.photoBytes,
    resize: { width: pw, height: ph, fit: 'cover' },
    duotone: opts.duotone,
    fadeToColor: opts.fadeToColor,
    brightness: opts.brightness,
    saturation: opts.saturation,
    contrast: opts.contrast,
  })

  const [br, bg, bb] = opts.bgFill ? parseHexRgb(opts.bgFill) : [0, 0, 0]
  const base = sharp({
    create: {
      width: w,
      height: h,
      channels: 4,
      background: { r: br, g: bg, b: bb, alpha: opts.bgFill ? 1 : 0 },
    },
  })

  const { data: compBuf } = await base
    .composite([{ input: graded.bytes, left: Math.round(rect.x), top: Math.round(rect.y) }])
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const out = Buffer.from(compBuf)
  if (opts.clipCircle && opts.clipCircle.r > 0) {
    const { cx, cy, r } = opts.clipCircle
    for (let y = 0; y < h; y++) {
      const dy = y + 0.5 - cy
      for (let x = 0; x < w; x++) {
        const dx = x + 0.5 - cx
        const edge = r + 0.75 - Math.sqrt(dx * dx + dy * dy)
        const idx = (y * w + x) * 4 + 3
        if (edge <= 0) out[idx] = 0
        else if (edge < 1.5) out[idx] = Math.round(out[idx] * (edge / 1.5))
      }
    }
  }
  if (opts.excludeCircle && opts.excludeCircle.r > 0) {
    const { cx, cy, r } = opts.excludeCircle
    for (let y = 0; y < h; y++) {
      const dy = y + 0.5 - cy
      for (let x = 0; x < w; x++) {
        const dx = x + 0.5 - cx
        const dist = Math.sqrt(dx * dx + dy * dy)
        const edge = dist - (r - 0.75)
        const idx = (y * w + x) * 4 + 3
        if (edge <= 0) out[idx] = 0
        else if (edge < 1.5) out[idx] = Math.round(out[idx] * (edge / 1.5))
      }
    }
  }

  const bytes = await sharp(out, { raw: { width: w, height: h, channels: 4 } })
    .png({ compressionLevel: 8 })
    .toBuffer()
  return { bytes, width: w, height: h }
}



