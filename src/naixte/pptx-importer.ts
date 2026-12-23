import { inflateRawSync } from 'node:zlib'
import { sanitizePluginSvg } from '@/lib/plugins/sanitize-svg'
import {
  createImageElement,
  createPage,
  createShapeElement,
  createTableElement,
  createTextElement,
  type AnyElement,
  type PageData,
  type TableCell,
} from '@/lib/types'

export interface ExtractedPptxResult {
  width: number
  height: number
  pages: PageData[]
  extractedAssets: { name: string; mime: string; dataUrl: string }[]
  detectedSlots: { key: string; type: string; label: string }[]
  summary: { slides: number; texts: number; shapes: number; images: number; tables: number }
}

/**
 * Minimal, zero-dependency ZIP reader (supports Stored=0 and Deflate=8 entries,
 * standard PPTX OOXML packages).
 */
function unzipBuffer(buf: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>()
  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) throw new Error('Invalid PPTX file (ZIP EOCD signature not found)')

  const totalEntries = buf.readUInt16LE(eocdOffset + 10)
  const MAX_ZIP_ENTRIES = 500
  const MAX_TOTAL_UNCOMPRESSED = 64 * 1024 * 1024
  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error(`PPTX archive has too many entries (${totalEntries} > ${MAX_ZIP_ENTRIES})`)
  }
  const cdOffset = buf.readUInt32LE(eocdOffset + 16)
  let pos = cdOffset
  let totalDecompressed = 0

  for (let i = 0; i < totalEntries; i++) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) break
    const compression = buf.readUInt16LE(pos + 10)
    const compSize = buf.readUInt32LE(pos + 20)
    const nameLen = buf.readUInt16LE(pos + 28)
    const extraLen = buf.readUInt16LE(pos + 30)
    const commentLen = buf.readUInt16LE(pos + 32)
    const localOffset = buf.readUInt32LE(pos + 42)
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8')
    pos += 46 + nameLen + extraLen + commentLen

    if (name.endsWith('/')) continue
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) continue
    const localNameLen = buf.readUInt16LE(localOffset + 26)
    const localExtraLen = buf.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    if (dataStart < 0 || dataStart + compSize > buf.length) continue
    const slice = buf.subarray(dataStart, dataStart + compSize)

    if (compression === 0) {
      if (totalDecompressed + slice.length > MAX_TOTAL_UNCOMPRESSED) {
        throw new Error('PPTX archive exceeds maximum uncompressed size limit (64 MB)')
      }
      totalDecompressed += slice.length
      entries.set(name, Buffer.from(slice))
    } else if (compression === 8) {
      try {
        const remaining = MAX_TOTAL_UNCOMPRESSED - totalDecompressed
        if (remaining <= 0) throw new Error('PPTX archive exceeds maximum uncompressed size limit (64 MB)')
        const inflated = inflateRawSync(slice, { maxOutputLength: Math.min(16 * 1024 * 1024, remaining) })
        totalDecompressed += inflated.length
        entries.set(name, inflated)
      } catch (err) {
        if (err instanceof Error && err.message.includes('maximum uncompressed')) throw err
        // skip corrupted or oversized compressed entry
      }
    }
  }
  return entries
}

const NO_SHADOW = { enabled: false, color: '#000000', blur: 0, offsetX: 0, offsetY: 0 }

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const cp = Number(n)
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ''
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => {
      const cp = parseInt(h, 16)
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : ''
    })
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`))
  return m ? m[1] : null
}

function extractColor(xml: string, fallback: string): string {
  const srgb = xml.match(/<a:srgbClr\b[^>]*\bval="([0-9A-Fa-f]{6})"/)
  if (srgb) return `#${srgb[1].toUpperCase()}`
  const scheme = xml.match(/<a:schemeClr\b[^>]*\bval="([^"]+)"/)
  if (scheme) {
    const map: Record<string, string> = {
      bg1: '#FFFFFF',
      lt1: '#FFFFFF',
      tx1: '#111827',
      dk1: '#111827',
      bg2: '#F1F5F9',
      lt2: '#F1F5F9',
      tx2: '#334155',
      dk2: '#1E293B',
      accent1: '#00C4CC',
      accent2: '#7D2AE8',
      accent3: '#F59E0B',
      accent4: '#10B981',
      accent5: '#3B82F6',
      accent6: '#EC4899',
    }
    return map[scheme[1]] || fallback
  }
  return fallback
}

function parseXfrm(xml: string, scaleX: number, scaleY: number) {
  const xfrmMatch = xml.match(/<a:xfrm\b([^>]*)>([\s\S]*?)<\/a:xfrm>/)
  if (!xfrmMatch) return null
  const attrs = xfrmMatch[1]
  const body = xfrmMatch[2]
  const off = body.match(/<a:off\b[^>]*>/)
  const ext = body.match(/<a:ext\b[^>]*>/)
  if (!off || !ext) return null
  const x = Math.round((Number(attr(off[0], 'x')) || 0) * scaleX)
  const y = Math.round((Number(attr(off[0], 'y')) || 0) * scaleY)
  const w = Math.max(12, Math.round((Number(attr(ext[0], 'cx')) || 0) * scaleX))
  const h = Math.max(12, Math.round((Number(attr(ext[0], 'cy')) || 0) * scaleY))
  const rotRaw = Number(attr(attrs, 'rot')) || 0
  const rotation = Math.round(rotRaw / 60000)
  return { x, y, w, h, rotation }
}

function mimeFromExt(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase()
  switch (ext) {
    case 'png':
      return 'image/png'
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'webp':
      return 'image/webp'
    case 'gif':
      return 'image/gif'
    case 'svg':
      return 'image/svg+xml'
    default:
      return 'application/octet-stream'
  }
}

function parseRels(xml: string): Map<string, string> {
  const map = new Map<string, string>()
  const re = /<Relationship\b[^>]*>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(xml))) {
    const id = attr(m[0], 'Id')
    const target = attr(m[0], 'Target')
    if (id && target) map.set(id, target)
  }
  return map
}

function resolveZipTarget(baseDir: string, target: string): string {
  // Leading "/" in OOXML relationships is package-root relative (e.g. "/ppt/media/image1.png")
  if (target.startsWith('/')) {
    return target.replace(/^\/+/, '')
  }
  if (!target.startsWith('..')) return `${baseDir}${target}`
  const parts = `${baseDir}${target}`.split('/')
  const out: string[] = []
  for (const part of parts) {
    if (!part || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return out.join('/')
}

/**
 * Extracts slides, shapes, text boxes, native tables, embedded images, and speaker notes
 * from a standard Canva/PowerPoint `.pptx` file into editable NAIXTE `PageData[]`.
 */
export function parsePptxToNaixte(buffer: Buffer): ExtractedPptxResult {
  const zip = unzipBuffer(buffer)

  // 1. Determine canvas dimensions from ppt/presentation.xml
  const presXml = zip.get('ppt/presentation.xml')?.toString('utf8') ?? ''
  const sldSz = presXml.match(/<p:sldSz\b[^>]*>/)
  const emuW = (sldSz && Number(attr(sldSz[0], 'cx'))) || 12192000 // default 16:9 (13.333in)
  const emuH = (sldSz && Number(attr(sldSz[0], 'cy'))) || 6858000 // default 16:9 (7.5in)

  // Normalize to crisp 1920px longest side (matching standard 1920x1080 or 1080x1920)
  const aspect = emuW / emuH
  const width = aspect >= 1 ? 1920 : Math.round(1920 * aspect)
  const height = aspect >= 1 ? Math.round(1920 / aspect) : 1920
  const scaleX = width / emuW
  const scaleY = height / emuH

  // 2. Discover slides in numeric order
  const slidePaths = [...zip.keys()]
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml$/i)?.[1] ?? 0)
      const nb = Number(b.match(/slide(\d+)\.xml$/i)?.[1] ?? 0)
      return na - nb
    })

  if (slidePaths.length === 0) {
    throw new Error('No slides found inside PPTX archive')
  }

  const extractedAssets: { name: string; mime: string; dataUrl: string }[] = []
  const seenAssets = new Set<string>()
  const slotMap = new Map<string, { key: string; type: string; label: string }>()
  const summary = { slides: 0, texts: 0, shapes: 0, images: 0, tables: 0 }
  const pages: PageData[] = []

  for (let sIdx = 0; sIdx < Math.min(slidePaths.length, 40); sIdx++) {
    const slidePath = slidePaths[sIdx]
    const slideNum = slidePath.match(/slide(\d+)\.xml$/i)?.[1] ?? String(sIdx + 1)
    const slideXml = zip.get(slidePath)?.toString('utf8') ?? ''
    const relsXml = zip.get(`ppt/slides/_rels/slide${slideNum}.xml.rels`)?.toString('utf8') ?? ''
    const rels = parseRels(relsXml)

    // Background color
    const bgBlock = slideXml.match(/<p:bg>[\s\S]*?<\/p:bg>/)
    const bgColor = bgBlock ? extractColor(bgBlock[0], '#FFFFFF') : '#FFFFFF'
    const page = createPage({ type: 'solid', color: bgColor })
    const elements: AnyElement[] = []

    // Walk top-level spTree children in document order (<p:sp>, <p:pic>, <p:graphicFrame>)
    const spTree = slideXml.match(/<p:spTree>([\s\S]*?)<\/p:spTree>/)?.[1] ?? slideXml
    const nodeRe = /<(p:sp|p:pic|p:graphicFrame)\b[^>]*>[\s\S]*?<\/\1>/g
    let textRank = 0
    let match: RegExpExecArray | null

    while ((match = nodeRe.exec(spTree))) {
      const tag = match[1]
      const block = match[0]

      if (tag === 'p:pic') {
        const box = parseXfrm(block, scaleX, scaleY)
        const blip = block.match(/<a:blip\b[^>]*>/)
        const embedId = blip ? attr(blip[0], 'r:embed') : null
        if (!box || !embedId) continue
        const target = rels.get(embedId)
        if (!target) continue
        const mediaPath = resolveZipTarget('ppt/slides/', target)
        const mediaBuf = zip.get(mediaPath)
        if (!mediaBuf || mediaBuf.length > 4_000_000) continue

        const mime = mimeFromExt(mediaPath)
        if (!mime.startsWith('image/')) continue
        let safeMediaBuf = mediaBuf
        if (mime === 'image/svg+xml') {
          const sanitized = sanitizePluginSvg(mediaBuf.toString('utf8'))
          if (!sanitized.ok) continue
          safeMediaBuf = Buffer.from(sanitized.svg, 'utf8')
        }
        const dataUrl = `data:${mime};base64,${safeMediaBuf.toString('base64')}`
        const fileName = mediaPath.split('/').pop() || `image-${summary.images + 1}`

        if (!seenAssets.has(mediaPath)) {
          seenAssets.add(mediaPath)
          extractedAssets.push({ name: fileName, mime, dataUrl })
        }

        elements.push(
          createImageElement(dataUrl, box.w, box.h, {
            name: `slot:image_${summary.images + 1}`,
            x: box.x,
            y: box.y,
            width: box.w,
            height: box.h,
            rotation: box.rotation,
            radius: 0,
            shadow: NO_SHADOW,
          })
        )
        summary.images++
      } else if (tag === 'p:graphicFrame') {
        // Native PPTX Table (<a:tbl>)
        const tblMatch = block.match(/<a:tbl>([\s\S]*?)<\/a:tbl>/)
        const xfrmMatch = block.match(/<p:xfrm\b([^>]*)>([\s\S]*?)<\/p:xfrm>/)
        if (!tblMatch || !xfrmMatch) continue
        const off = xfrmMatch[2].match(/<a:off\b[^>]*>/)
        const ext = xfrmMatch[2].match(/<a:ext\b[^>]*>/)
        if (!off || !ext) continue
        const x = Math.round((Number(attr(off[0], 'x')) || 0) * scaleX)
        const y = Math.round((Number(attr(off[0], 'y')) || 0) * scaleY)
        const w = Math.max(120, Math.round((Number(attr(ext[0], 'cx')) || 0) * scaleX))
        const h = Math.max(80, Math.round((Number(attr(ext[0], 'cy')) || 0) * scaleY))

        const rowMatches = [...tblMatch[1].matchAll(/<a:tr\b[^>]*>([\s\S]*?)<\/a:tr>/g)]
        if (rowMatches.length === 0) continue
        const parsedRows: string[][] = rowMatches.map((rm) => {
          const tcMatches = [...rm[1].matchAll(/<a:tc\b[^>]*>([\s\S]*?)<\/a:tc>/g)]
          return tcMatches.map((tc) => {
            const parts = [...tc[1].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((t) => decodeXmlEntities(t[1]))
            return parts.join('').trim()
          })
        })
        const cols = Math.max(1, ...parsedRows.map((r) => r.length))
        const rows = parsedRows.length
        const cells: TableCell[] = []
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            cells.push({ text: parsedRows[r]?.[c] ?? '', bold: r === 0 })
          }
        }
        elements.push(
          createTableElement({
            name: `slot:table_${summary.tables + 1}`,
            x,
            y,
            width: w,
            rows,
            cols,
            rowHeight: Math.max(36, Math.round(h / rows)),
            cells,
            headerFill: '#1E293B',
            headerTextColor: '#FFFFFF',
            textColor: '#0F172A',
            borderColor: '#CBD5E1',
            fontSize: 18,
            shadow: NO_SHADOW,
          })
        )
        summary.tables++
      } else if (tag === 'p:sp') {
        const box = parseXfrm(block, scaleX, scaleY)
        if (!box) continue

        // Extract shape geometry + fill if present (strip <a:ln> and <a:effectLst>
        // before inspecting shape fill so borderless shapes carrying <a:ln><a:noFill/></a:ln>
        // are not mistakenly treated as noFill and dropped!)
        const spPr = block.match(/<p:spPr>([\s\S]*?)<\/p:spPr>/)?.[1] ?? ''
        const prstGeom = spPr.match(/<a:prstGeom\b[^>]*\bprst="([^"]+)"/)?.[1] ?? 'rect'
        const lnBlock = spPr.match(/<a:ln\b([^>]*)>([\s\S]*?)<\/a:ln>/)
        const spPrFillScope = spPr
          .replace(/<a:ln\b[^>]*>[\s\S]*?<\/a:ln>/g, '')
          .replace(/<a:effectLst\b[^>]*>[\s\S]*?<\/a:effectLst>/g, '')
        const solidFill = spPrFillScope.match(/<a:solidFill>([\s\S]*?)<\/a:solidFill>/)
        const hasNoFill = /<a:noFill\s*\/>/.test(spPrFillScope)
        const stroke = lnBlock && !/<a:noFill\s*\/>/.test(lnBlock[2]) ? extractColor(lnBlock[2], 'transparent') : 'transparent'
        const strokeW =
          stroke !== 'transparent' && lnBlock
            ? Math.max(1, Math.round((Number(attr(lnBlock[1], 'w')) || 12700) * scaleX))
            : 0

        if ((solidFill && !hasNoFill) || (stroke !== 'transparent' && strokeW > 0)) {
          const fill = solidFill && !hasNoFill ? extractColor(solidFill[1], '#E2E8F0') : 'transparent'
          const shapeKind =
            prstGeom === 'ellipse'
              ? 'ellipse'
              : prstGeom === 'triangle' || prstGeom === 'rtTriangle'
                ? 'triangle'
                : prstGeom.startsWith('star')
                  ? 'star'
                  : 'rect'
          elements.push(
            createShapeElement(shapeKind, {
              name: `shape-${summary.shapes + 1}`,
              x: box.x,
              y: box.y,
              width: box.w,
              height: box.h,
              rotation: box.rotation,
              fill,
              stroke,
              strokeWidth: strokeW,
              cornerRadius: prstGeom === 'roundRect' ? Math.min(28, Math.round(Math.min(box.w, box.h) * 0.18)) : 0,
              shadow: NO_SHADOW,
            })
          )
          summary.shapes++
        }

        // Extract text body (<p:txBody>)
        const txBody = block.match(/<p:txBody>([\s\S]*?)<\/p:txBody>/)?.[1]
        if (txBody) {
          const paraMatches = [...txBody.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)]
          const lines: string[] = []
          let fontSize = 28
          let bold = false
          let italic = false
          let fill = bgColor.toUpperCase() === '#FFFFFF' ? '#111827' : '#F8FAFC'
          let align: 'left' | 'center' | 'right' = 'left'
          let fontFamily = 'Inter'
          let foundStyle = false

          for (const pm of paraMatches) {
            const pXml = pm[1]
            const pPr = pXml.match(/<a:pPr\b[^>]*>/)
            if (pPr && !foundStyle) {
              const algn = attr(pPr[0], 'algn')
              if (algn === 'ctr') align = 'center'
              else if (algn === 'r') align = 'right'
            }
            const rPr = pXml.match(/<a:rPr\b([^>]*)>([\s\S]*?)<\/a:rPr>/) || pXml.match(/<a:rPr\b([^>]*)\/>/)
            if (rPr && !foundStyle) {
              const rAttrs = rPr[1] || ''
              const rInner = rPr[2] || ''
              const sz = Number(attr(rAttrs, 'sz'))
              if (sz > 0) fontSize = Math.max(12, Math.min(180, Math.round((sz / 100) * (width / 960))))
              if (attr(rAttrs, 'b') === '1') bold = true
              if (attr(rAttrs, 'i') === '1') italic = true
              const latin = rInner.match(/<a:latin\b[^>]*\btypeface="([^"]+)"/)
              if (latin && !latin[1].startsWith('+')) fontFamily = latin[1]
              const tFill = rInner.match(/<a:solidFill>([\s\S]*?)<\/a:solidFill>/)
              if (tFill) fill = extractColor(tFill[1], fill)
              foundStyle = true
            }
            const textParts = [...pXml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((t) => decodeXmlEntities(t[1]))
            const line = textParts.join('')
            if (line.trim()) lines.push(line)
          }

          const fullText = lines.join('\n').trim()
          if (fullText) {
            textRank++
            const slotKey = textRank === 1 ? 'title' : textRank === 2 ? 'subtitle' : `body_${textRank - 2}`
            if (!slotMap.has(slotKey)) {
              slotMap.set(slotKey, { key: slotKey, type: 'text', label: slotKey.replace('_', ' ') })
            }
            elements.push(
              createTextElement({
                name: `slot:${slotKey}`,
                x: box.x,
                y: box.y,
                width: box.w,
                height: box.h,
                rotation: box.rotation,
                text: fullText,
                fontSize,
                fontFamily,
                bold,
                italic,
                fill,
                align,
                autoFit: true,
                shadow: NO_SHADOW,
              })
            )
            summary.texts++
          }
        }
      }
    }

    // Speaker notes if present
    const notesXml = zip.get(`ppt/notesSlides/notesSlide${slideNum}.xml`)?.toString('utf8')
    if (notesXml) {
      const noteTexts = [...notesXml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)]
        .map((m) => decodeXmlEntities(m[1]).trim())
        .filter((t) => t && t !== slideNum)
      if (noteTexts.length) page.notes = noteTexts.join(' ').slice(0, 1000)
    }

    page.elements = elements
    pages.push(page)
    summary.slides++
  }

  return {
    width,
    height,
    pages,
    extractedAssets,
    detectedSlots: [...slotMap.values()],
    summary,
  }
}
