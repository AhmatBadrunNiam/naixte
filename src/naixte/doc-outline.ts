import { inflateRawSync, inflateSync } from 'node:zlib'
import type { KpiItem, SlideBuildSpec, SlideLayoutPreset, TableSpec } from './slide-engine'

/**
 * Zero-dependency ZIP reader (Stored=0 and Deflate=8) for `.docx` extraction.
 */
function unzipEntries(buf: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>()
  let eocdOffset = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) throw new Error('File DOCX tidak valid (ZIP signature tidak ditemukan).')

  const totalEntries = buf.readUInt16LE(eocdOffset + 10)
  const cdOffset = buf.readUInt32LE(eocdOffset + 16)
  let pos = cdOffset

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

    if (name.endsWith('/') || localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) continue
    const localNameLen = buf.readUInt16LE(localOffset + 26)
    const localExtraLen = buf.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    const slice = buf.subarray(dataStart, dataStart + compSize)
    if (compression === 0) entries.set(name, Buffer.from(slice))
    else if (compression === 8) {
      try {
        entries.set(name, inflateRawSync(slice))
      } catch {
        // skip corrupted entry
      }
    }
  }
  return entries
}

function decodeXml(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
}

/** Extract structured Markdown-like text (headings, paragraphs, tables) from a `.docx` buffer. */
export function extractTextFromDocx(buf: Buffer): string {
  const zip = unzipEntries(buf)
  const docXml = zip.get('word/document.xml')?.toString('utf8')
  if (!docXml) throw new Error('word/document.xml tidak ditemukan di file DOCX.')

  const body = docXml.match(/<w:body>([\s\S]*?)<\/w:body>/)?.[1] ?? docXml
  const out: string[] = []
  const blockRe = /<(w:p|w:tbl)\b[^>]*>[\s\S]*?<\/\1>/g
  let m: RegExpExecArray | null

  while ((m = blockRe.exec(body))) {
    const tag = m[1]
    const xml = m[0]
    if (tag === 'w:tbl') {
      const rows = [...xml.matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)].map((r) =>
        [...r[1].matchAll(/<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g)].map((c) =>
          [...c[1].matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
            .map((t) => decodeXml(t[1]))
            .join('')
            .replace(/\|/g, '/')
            .trim()
        )
      )
      if (rows.length >= 2) {
        out.push(`| ${rows[0].join(' | ')} |`)
        out.push(`| ${rows[0].map(() => '---').join(' | ')} |`)
        for (const r of rows.slice(1)) out.push(`| ${r.join(' | ')} |`)
        out.push('')
      }
    } else {
      const style = xml.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/)?.[1] ?? ''
      const text = [...xml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
        .map((t) => decodeXml(t[1]))
        .join('')
        .trim()
      if (!text) continue
      if (/^Heading1|Title$/i.test(style)) out.push(`# ${text}`)
      else if (/^Heading[2-4]/i.test(style)) out.push(`## ${text}`)
      else out.push(text)
    }
  }
  return out.join('\n')
}

function decodePdfHexString(hexRaw: string): string {
  const hex = hexRaw.replace(/\s+/g, '')
  if (!hex || hex.length < 2) return ''
  const padded = hex.length % 2 === 1 ? `${hex}0` : hex
  // UTF-16BE BOM or 2-byte zero-padded ASCII (common in Word/Google Docs PDFs)
  const isUtf16Be =
    padded.toUpperCase().startsWith('FEFF') ||
    (padded.length >= 4 && padded.length % 4 === 0 && /^(?:00[2-7][0-9A-Fa-f]){2,}/.test(padded))
  if (isUtf16Be) {
    const start = padded.toUpperCase().startsWith('FEFF') ? 4 : 0
    let out = ''
    for (let i = start; i + 3 < padded.length; i += 4) {
      const code = parseInt(padded.slice(i, i + 4), 16)
      if (code >= 0x20 || code === 0x0a || code === 0x09) out += String.fromCharCode(code)
    }
    return out
  }
  let out = ''
  for (let i = 0; i + 1 < padded.length; i += 2) {
    const byte = parseInt(padded.slice(i, i + 2), 16)
    if (byte >= 0x20 || byte === 0x0a || byte === 0x09) out += String.fromCharCode(byte)
  }
  return out
}

/** Lightweight best-effort text extraction from text-based `.pdf` buffers (zero native deps). */
export function extractTextFromPdf(buf: Buffer): string {
  const latin = buf.toString('latin1')
  const chunks: string[] = []

  const extractRuns = (streamText: string) => {
    // Extract literal strings `(text) Tj` AND hex strings `<48656C6C6F> Tj`
    const tjMatches = streamText.matchAll(/(?:\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9A-Fa-f\s]+)>)\s*Tj/g)
    for (const tm of tjMatches) {
      const cleaned = (
        tm[1] !== undefined
          ? tm[1]
              .replace(/\\n/g, '\n')
              .replace(/\\r/g, '')
              .replace(/\\t/g, ' ')
              .replace(/\\([()\\])/g, '$1')
          : decodePdfHexString(tm[2] ?? '')
      ).trim()
      if (cleaned) chunks.push(cleaned)
    }
    const tjArrMatches = streamText.matchAll(/\[([^\]]+)\]\s*TJ/g)
    for (const am of tjArrMatches) {
      const parts = [...am[1].matchAll(/(?:\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9A-Fa-f\s]+)>)/g)].map((p) =>
        p[1] !== undefined ? p[1].replace(/\\([()\\])/g, '$1') : decodePdfHexString(p[2] ?? '')
      )
      const joined = parts.join('').trim()
      if (joined) chunks.push(joined)
    }
  }

  // Scan FlateDecode and uncompressed streams
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g
  let sm: RegExpExecArray | null
  while ((sm = streamRe.exec(latin))) {
    const rawStream = Buffer.from(sm[1], 'latin1')
    let decoded = ''
    try {
      decoded = inflateSync(rawStream).toString('latin1')
    } catch {
      decoded = sm[1]
    }
    if (decoded.includes('Tj') || decoded.includes('TJ')) {
      extractRuns(decoded)
    }
  }

  const combined = chunks
    .join('\n')
    .replace(/[^\x09\x0A\x20-\x7E\u00C0-\u024F]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  if (combined.length < 30) {
    throw new Error(
      'PDF ini tampak berupa scan gambar atau font terenkode khusus. Silakan copy-paste teksnya langsung ke kotak catatan atau simpan sebagai .docx / .md.'
    )
  }
  return combined
}

/** Extract normalized text from uploaded file buffer by extension. */
export function extractDocumentText(fileName: string, buf: Buffer): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'docx') return extractTextFromDocx(buf)
  if (ext === 'pdf') return extractTextFromPdf(buf)
  if (['md', 'txt', 'csv', 'tsv', 'json'].includes(ext)) {
    const raw = buf.toString('utf8').trim()
    if (ext === 'csv') return csvToMarkdownTable(raw, fileName.replace(/\.[^.]+$/, ''))
    return raw
  }
  throw new Error('Format dokumen belum didukung. Gunakan .docx, .md, .txt, .csv, atau .pdf (teks).')
}

function parseCsvLine(line: string): string[] {
  const cols: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        cur += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      cols.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  cols.push(cur.trim())
  return cols
}

function csvToMarkdownTable(csv: string, title: string): string {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 50)
  if (lines.length < 2) return `# ${title}\n${csv}`
  const rows = lines.map((l) => parseCsvLine(l).map((c) => c.replace(/\|/g, '/')))
  const out = [`# ${title}`, `## Data ${title}`, `| ${rows[0].join(' | ')} |`, `| ${rows[0].map(() => '---').join(' | ')} |`]
  for (const r of rows.slice(1)) out.push(`| ${r.join(' | ')} |`)
  return out.join('\n')
}

interface ParsedSection {
  heading: string
  bullets: string[]
  table?: TableSpec
  kpis: KpiItem[]
}

const KPI_RE = /^([^:–—-]{2,42})[:–—-]\s*((?:Rp\s*)?[\d.,]+\s*(?:T|M|JT|rb|K|%|hari|bulan|unit|orang|cabang|klien)?)(?:\s*\(([^)]+)\))?(?:\s*[—–-]\s*(.+))?$/i
const DEFAULT_ICONS = ['trending-up', 'wallet', 'rocket', 'shield', 'zap', 'star']

/**
 * Deterministic, zero-token Document-to-Outline Synthesizer.
 * Converts Markdown, DOCX text, meeting minutes, or financial reports into
 * a ready-to-edit array of NAIXTE SlideBuildSpec items.
 */
export function synthesizeOutlineFromText(
  rawText: string,
  options: { title?: string; maxSlides?: number; meta?: string } = {}
): { title: string; slides: SlideBuildSpec[] } {
  const maxSlides = Math.min(20, Math.max(3, Number(options.maxSlides) || 8))
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())

  let docTitle = options.title?.trim() || ''
  let docSubtitle = ''
  const sections: ParsedSection[] = []
  let current: ParsedSection | null = null

  const ensureSection = (fallbackHeading: string) => {
    if (!current) {
      current = { heading: fallbackHeading, bullets: [], kpis: [] }
      sections.push(current)
    }
    return current
  }

  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line) {
      i++
      continue
    }

    // Markdown H1 -> Deck Title
    if (/^#\s+/.test(line)) {
      const h1 = line.replace(/^#\s+/, '').trim()
      if (!docTitle) {
        docTitle = h1
      } else {
        current = { heading: h1, bullets: [], kpis: [] }
        sections.push(current)
      }
      i++
      continue
    }

    // Markdown H2 / H3 or numbered section header ("1. Judul Bagian")
    if (/^#{2,3}\s+/.test(line) || (/^\d+\.\s+[A-Z]/.test(line) && line.length <= 80 && !line.includes(':'))) {
      const heading = line.replace(/^#{2,3}\s+/, '').replace(/^\d+\.\s+/, '').trim()
      current = { heading, bullets: [], kpis: [] }
      sections.push(current)
      i++
      continue
    }

    // Markdown Pipe Table
    if (line.startsWith('|') && line.endsWith('|') && i + 1 < lines.length && lines[i + 1].includes('---')) {
      const sec = ensureSection('Ringkasan Data')
      const parseRow = (r: string) =>
        r
          .slice(1, -1)
          .split('|')
          .map((c) => c.trim())
      const headers = parseRow(line)
      i += 2 // skip separator line
      const rows: string[][] = []
      while (i < lines.length && lines[i].startsWith('|') && lines[i].endsWith('|')) {
        rows.push(parseRow(lines[i]))
        i++
      }
      if (headers.length >= 2 && rows.length >= 1) {
        sec.table = { headers, rows: rows.slice(0, 7) }
      }
      continue
    }

    // Bullet or regular paragraph line
    const cleanLine = line.replace(/^[-*•]\s+/, '').replace(/^\d+\)\s+/, '').trim()
    if (!docTitle && sections.length === 0 && cleanLine.length <= 90) {
      docTitle = cleanLine
      i++
      continue
    }
    if (!docSubtitle && sections.length === 0 && cleanLine.length <= 160 && !KPI_RE.test(cleanLine)) {
      docSubtitle = cleanLine
      i++
      continue
    }

    const sec = ensureSection('Poin Utama')
    const kpiMatch = cleanLine.match(KPI_RE)
    if (kpiMatch) {
      sec.kpis.push({
        label: kpiMatch[1].trim(),
        value: kpiMatch[2].trim(),
        ...(kpiMatch[3] ? { delta: kpiMatch[3].trim() } : {}),
        ...(kpiMatch[4] ? { note: kpiMatch[4].trim() } : {}),
        icon: DEFAULT_ICONS[sec.kpis.length % DEFAULT_ICONS.length],
      })
    } else {
      sec.bullets.push(cleanLine)
    }
    i++
  }

  const finalTitle = docTitle || 'Presentasi Eksekutif NAIXTE'
  const slides: SlideBuildSpec[] = []

  // Slide 1: Cover
  slides.push({
    layout: 'cover',
    kicker: 'PRESENTASI EKSEKUTIF',
    title: finalTitle,
    subtitle: docSubtitle || `Disusun otomatis dari dokumen (${sections.length || 1} topik utama)`,
    meta: options.meta || new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }),
  })

  // Optional Agenda slide when >= 4 sections and budget permits
  const bodyBudget = maxSlides - 2 // reserve cover + closing
  const usableSections = sections.filter((s) => s.bullets.length > 0 || s.kpis.length > 0 || s.table)
  const showAgenda = usableSections.length >= 4 && bodyBudget >= 5
  if (showAgenda) {
    slides.push({
      layout: 'agenda',
      kicker: 'DAFTAR ISI',
      title: 'Agenda Pembahasan',
      bullets: usableSections.slice(0, 6).map((s) => s.heading),
    })
  }

  const maxBodySlides = Math.max(1, bodyBudget - (showAgenda ? 1 : 0))
  const chosenSections = usableSections.slice(0, maxBodySlides)

  for (const sec of chosenSections) {
    let layout: SlideLayoutPreset = 'bullets'
    if (sec.table) {
      layout = 'table'
    } else if (sec.kpis.length >= 2) {
      layout = 'kpi_grid'
    } else if (/timeline|roadmap|jadwal|tahap|fase|kuartal|q1/i.test(sec.heading) && sec.bullets.length >= 3) {
      layout = 'timeline'
    } else if (/banding|vs|skenario|paket|opsi|risiko/i.test(sec.heading) && sec.bullets.length >= 2) {
      layout = 'two_column'
    } else if (sec.bullets.length >= 4 && sec.bullets.length <= 6) {
      layout = 'bento_grid'
    }

    if (layout === 'table' && sec.table) {
      slides.push({
        layout: 'table',
        kicker: 'DATA & ANALISIS',
        title: sec.heading,
        table: sec.table,
        ...(sec.bullets[0] ? { takeaway: sec.bullets[0] } : {}),
      })
    } else if (layout === 'kpi_grid') {
      slides.push({
        layout: 'kpi_grid',
        kicker: 'INDIKATOR UTAMA',
        title: sec.heading,
        kpis: sec.kpis.slice(0, 4),
        ...(sec.bullets[0] ? { takeaway: sec.bullets[0] } : {}),
      })
    } else if (layout === 'timeline') {
      slides.push({
        layout: 'timeline',
        kicker: 'TAHAPAN EKSEKUSI',
        title: sec.heading,
        steps: sec.bullets.slice(0, 5).map((b, idx) => {
          const [head, ...rest] = b.split(/:\s+|—\s+/)
          return {
            period: `Tahap ${idx + 1}`,
            title: rest.length ? head.trim() : `Fase ${idx + 1}`,
            detail: rest.length ? rest.join(': ').trim() : head.trim(),
          }
        }),
      })
    } else if (layout === 'two_column') {
      const mid = Math.ceil(sec.bullets.length / 2)
      slides.push({
        layout: 'two_column',
        kicker: 'PERBANDINGAN',
        title: sec.heading,
        columns: [
          { heading: 'Fokus / Kondisi A', bullets: sec.bullets.slice(0, mid) },
          { heading: 'Target / Solusi B', bullets: sec.bullets.slice(mid) },
        ],
      })
    } else if (layout === 'bento_grid') {
      slides.push({
        layout: 'bento_grid',
        kicker: 'POIN STRATEGIS',
        title: sec.heading,
        cards: sec.bullets.slice(0, 6).map((b, idx) => {
          const [head, ...rest] = b.split(/:\s+|—\s+/)
          return {
            title: rest.length ? head.trim() : `Poin ${idx + 1}`,
            detail: rest.length ? rest.join(': ').trim() : head.trim(),
            badge: `0${idx + 1}`,
            icon: DEFAULT_ICONS[idx % DEFAULT_ICONS.length],
          }
        }),
      })
    } else {
      const combinedBullets = [
        ...sec.kpis.map((k) => `${k.label}: ${k.value}${k.delta ? ` (${k.delta})` : ''}`),
        ...sec.bullets,
      ]
      slides.push({
        layout: 'bullets',
        kicker: 'PEMBAHASAN',
        title: sec.heading,
        bullets: combinedBullets.slice(0, 6),
      })
    }
  }

  // Final Closing Slide
  if (slides.length < maxSlides) {
    const lastSec = chosenSections[chosenSections.length - 1]
    slides.push({
      layout: 'closing',
      title: 'Kesimpulan & Langkah Berikutnya',
      subtitle: `Ringkasan eksekusi — ${finalTitle}`,
      bullets: lastSec?.bullets.slice(0, 3).length
        ? lastSec.bullets.slice(0, 3)
        : ['Review bersama tim & persetujuan prioritas', 'Penetapan jadwal eksekusi & PIC', 'Evaluasi berkala terhadap target KPI'],
      meta: 'NAIXTE Studio  •  Terima Kasih',
    })
  }

  return { title: finalTitle, slides }
}
