import { describe, expect, it } from 'vitest'
import { extractDocumentText, extractTextFromDocx, synthesizeOutlineFromText } from './doc-outline'

function buildStoredZip(files: Record<string, string>): Buffer {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8')
    const dataBuf = Buffer.from(content, 'utf8')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(dataBuf.length, 18)
    local.writeUInt32LE(dataBuf.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    localParts.push(local, nameBuf, dataBuf)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt32LE(dataBuf.length, 20)
    central.writeUInt32LE(dataBuf.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, nameBuf)

    offset += local.length + nameBuf.length + dataBuf.length
  }
  const cdBuf = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(Object.keys(files).length, 8)
  eocd.writeUInt16LE(Object.keys(files).length, 10)
  eocd.writeUInt32LE(cdBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...localParts, cdBuf, eocd])
}

describe('NAIXTE document parser & outline synthesizer', () => {
  it('extracts headings and paragraphs from a .docx buffer', () => {
    const docx = buildStoredZip({
      'word/document.xml': `
        <w:document><w:body>
          <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Laporan BOD</w:t></w:r></w:p>
          <w:p><w:pPr><w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t>KPI Q4</w:t></w:r></w:p>
          <w:p><w:r><w:t>Omzet: Rp 14,4 M (+9%)</w:t></w:r></w:p>
          <w:p><w:r><w:t>EBITDA: Rp 2,8 M (+40%)</w:t></w:r></w:p>
        </w:body></w:document>
      `,
    })
    const text = extractTextFromDocx(docx)
    expect(text).toContain('# Laporan BOD')
    expect(text).toContain('## KPI Q4')

    const outline = synthesizeOutlineFromText(text)
    expect(outline.title).toBe('Laporan BOD')
    expect(outline.slides.some((s) => s.layout === 'cover')).toBe(true)
    expect(outline.slides.some((s) => s.layout === 'kpi_grid')).toBe(true)
  })

  it('detects Markdown tables, bento cards, and timeline sections', () => {
    const md = `# Strategi 2027
## Anggaran vs Realisasi
| Pos | Realisasi | Anggaran |
| --- | --- | --- |
| Omzet | Rp 14,4 M | Rp 13,2 M |

## Roadmap Q1-Q4
- Q1: Persiapan cabang
- Q2: Pembukaan 4 cabang
- Q3: Evaluasi operasional`

    const outline = synthesizeOutlineFromText(md)
    expect(outline.slides.some((s) => s.layout === 'table')).toBe(true)
    expect(outline.slides.some((s) => s.layout === 'timeline')).toBe(true)
  })

  it('parses RFC-4180 CSV with quoted commas and >15 rows without corruption', () => {
    const rows = ['Perusahaan,Nilai Efisiensi,Catatan']
    for (let i = 1; i <= 20; i++) {
      rows.push(`"PT Harapan ${i}, Tbk","Rp2.542.129,50","Efisiensi tahap ${i}"`)
    }
    const md = extractDocumentText('laporan.csv', Buffer.from(rows.join('\n'), 'utf8'))
    expect(md).toContain('| PT Harapan 1, Tbk | Rp2.542.129,50 | Efisiensi tahap 1 |')
    expect(md).toContain('PT Harapan 20, Tbk')
  })

  it('extracts hex-encoded and UTF-16BE text strings from PDF streams', () => {
    const utf16Hex = 'FEFF' + [...'Laporan Efisiensi Operasional BOD 2026'].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')
    const fakePdf = `%PDF-1.4\n1 0 obj\n<<>>\nstream\nBT <${utf16Hex}> Tj [<4566697369656E7369205270322C3534204D>] TJ ET\nendstream\nendobj\n%%EOF`
    const extracted = extractDocumentText('bod.pdf', Buffer.from(fakePdf, 'latin1'))
    expect(extracted).toContain('Laporan Efisiensi Operasional BOD 2026')
    expect(extracted).toContain('Efisiensi Rp2,54 M')
  })
})
