import { execFile, spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unlink } from 'node:fs/promises'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { createPage, createShapeElement, createTextElement } from '@/lib/types'
import { repairImportedPdfPage } from './pdf-repair'
import { autoFixSlidePage } from './slide-inspector'
import { buildNaixteTools } from './mcp/tools'

const execFileAsync = promisify(execFile)
const PY_BIN = process.platform === 'win32' ? 'python' : 'python3'
const HAS_PYMUPDF = spawnSync(PY_BIN, ['-c', 'import fitz'], { stdio: 'ignore' }).status === 0

describe('Website & PDF Stress Improvements', () => {
  it.skipIf(!HAS_PYMUPDF)('stress-tests PDF extraction on heavy outlined-glyph PDFs (>1,000 paths) without black glyph blocks or truncation', async () => {
    const pdfPath = join(tmpdir(), `naixte-stress-${Date.now()}.pdf`)
    const pyBin = PY_BIN

    try {
      await execFileAsync(pyBin, [
        '-c',
        [
          'import fitz, sys',
          'doc = fitz.open()',
          'p = doc.new_page(width=960, height=540)',
          'p.draw_rect(fitz.Rect(0, 0, 960, 540), fill=(0.965, 0.949, 0.918), width=0)',
          'p.draw_rect(fitz.Rect(30, 120, 460, 320), fill=(1, 1, 1), color=(0.8, 0.5, 0.2), width=1.5)',
          'p.draw_rect(fitz.Rect(490, 120, 930, 320), fill=(1, 1, 1), color=(0.12, 0.39, 0.69), width=1.5)',
          'p.draw_circle(fitz.Point(85, 165), 18, fill=(0.91, 0.95, 0.91), width=0)',
          'p.draw_line(fitz.Point(80, 155), fitz.Point(80, 178), color=(0.1, 0.1, 0.1), width=2)',
          'p.draw_rect(fitz.Rect(80, 155, 96, 166), fill=(0.1, 0.1, 0.1), width=0)',
          'p.insert_text(fitz.Point(55, 45), "MANUSIA VS STRUKTUR AI", fontsize=12, color=(0, 0, 0))',
          'for i in range(25): p.draw_rect(fitz.Rect(55 + i * 9, 34, 62 + i * 9, 45), fill=(0.12, 0.39, 0.69), width=0)',
          'p.insert_text(fitz.Point(55, 86), "Orang tidak bisa diduplikat. Struktur AI bisa.", fontsize=29, color=(0, 0, 0))',
          'for i in range(42): p.draw_rect(fitz.Rect(55 + i * 16, 62, 67 + i * 16, 87), fill=(0.06, 0.09, 0.16), width=0)',
          'for row in range(10):',
          '  ry = 150 + row * 18',
          '  p.insert_text(fitz.Point(510, ry), f"Baris konten {row}", fontsize=10, color=(0, 0, 0))',
          '  for j in range(95): p.draw_rect(fitz.Rect(510 + (j % 35) * 6, ry - 8, 514 + (j % 35) * 6, ry), fill=(0.15, 0.15, 0.2), width=0)',
          'p.draw_rect(fitz.Rect(30, 355, 310, 445), fill=(0.04, 0.06, 0.11), width=0)',
          'p.insert_text(fitz.Point(52, 385), "Claude", fontsize=12, color=(0, 0, 0))',
          'p.insert_text(fitz.Point(55, 495), "Materi tambahan", fontsize=11, color=(0.45, 0.43, 0.40))',
          'p.insert_text(fitz.Point(895, 495), "T3", fontsize=11, color=(0.45, 0.43, 0.40))',
          'doc.save(sys.argv[1])',
        ].join('\n'),
        pdfPath,
      ])

      const scriptPath = join(process.cwd(), 'scripts', 'naixte_pdf_extract.py')
      const { stdout } = await execFileAsync(pyBin, [scriptPath, pdfPath], {
        timeout: 20_000,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      })
      const parsed = JSON.parse(stdout) as {
        pages: Array<{
          background: { color: string }
          elements: Array<{ id: string; type: string; text?: string; fill?: string; src?: string; x: number }>
        }>
      }
      const p0 = parsed.pages[0]
      expect(p0.background.color).toBe('#F6F2EA')

      const rects = p0.elements.filter((e) => e.type === 'rect')
      // Only the 2 bordered column cards + 1 dark terminal card (NOT the 1,000+ vector glyph rects!)
      expect(rects.length).toBeLessThanOrEqual(4)
      expect(rects.some((r) => r.fill === '#0A0F1C')).toBe(true)

      // Multi-part icon (circle + pole + flag) clustered cleanly into crisp SVG vector image
      const svgIcons = p0.elements.filter((e) => e.type === 'image' && e.src?.startsWith('data:image/svg+xml;base64,'))
      expect(svgIcons.length).toBeGreaterThanOrEqual(1)

      // Dark card white contrast fallback restored automatically
      const claudeLabel = p0.elements.find((e) => e.type === 'text' && e.text === 'Claude')
      expect(claudeLabel?.fill).toBe('#F8FAFC')

      // Headline color sampled from blue glyph hints & footer columns kept split
      const subLabel = p0.elements.find((e) => e.type === 'text' && e.text?.includes('MANUSIA VS'))
      expect(subLabel?.fill).toBe('#1F63B0')

      const leftFooter = p0.elements.find((e) => e.type === 'text' && e.text?.includes('Materi tambahan'))
      const rightFooter = p0.elements.find((e) => e.type === 'text' && e.text === 'T3')
      expect(leftFooter).toBeTruthy()
      expect(rightFooter).toBeTruthy()
      expect((rightFooter?.x ?? 0) - (leftFooter?.x ?? 0)).toBeGreaterThan(1000)
    } finally {
      await unlink(pdfPath).catch(() => {})
    }
  }, 25_000)

  it('repairs broken legacy PDF slides (strips micro-glyph rects, restores contrast & merges fill+stroke cards)', () => {
    const page = createPage({ type: 'solid', color: '#F6F2EA' })
    const cardFill = createShapeElement('rect', { x: 100, y: 300, width: 500, height: 180, fill: '#0A0F1C', stroke: '', strokeWidth: 0 })
    const cardStroke = createShapeElement('rect', { x: 100, y: 300, width: 500, height: 180, fill: 'transparent', stroke: '#1F64B0', strokeWidth: 2, cornerRadius: 12 })
    const heading = createTextElement({ x: 110, y: 80, width: 420, height: 34, fontSize: 24, fill: '#000000', text: 'MANUSIA VS STRUKTUR AI' })
    const darkText = createTextElement({ x: 140, y: 340, width: 200, height: 30, fontSize: 22, fill: '#000000', text: 'Claude' })

    const glyphJunk = Array.from({ length: 6 }, (_, i) =>
      createShapeElement('rect', {
        x: 112 + i * 24,
        y: 86,
        width: 18,
        height: 18,
        fill: '#1F64B0',
        stroke: '',
        strokeWidth: 0,
      })
    )

    page.elements = [cardFill, cardStroke, ...glyphJunk, heading, darkText]

    const repaired = repairImportedPdfPage(page)
    expect(repaired.removedGlyphRects).toBe(6)
    expect(repaired.mergedCardPairs).toBe(1)
    expect(repaired.fixedContrastTexts).toBe(2)

    const fixedHeading = repaired.page.elements.find((e) => e.id === heading.id)
    expect(fixedHeading?.type === 'text' && fixedHeading.fill).toBe('#1F64B0')

    const fixedDarkText = repaired.page.elements.find((e) => e.id === darkText.id)
    expect(fixedDarkText?.type === 'text' && fixedDarkText.fill).toBe('#F8FAFC')

    // Auto-fix pipeline runs legacy PDF repair automatically too
    const autoFixed = autoFixSlidePage(page, 1920, 1080)
    expect(autoFixed.fixesApplied).toBeGreaterThanOrEqual(8)
  })

  it('registers all 35 NAIXTE MCP tools including naixte_import_pdf, naixte_repair_imported_deck & naixte_ai_deck_assist cleanly', async () => {
    const tools = buildNaixteTools()
    expect(tools.length).toBe(35)

    const importTool = tools.find((t) => t.name === 'naixte_import_pdf')
    const repairTool = tools.find((t) => t.name === 'naixte_repair_imported_deck')
    expect(importTool).toBeTruthy()
    expect(repairTool).toBeTruthy()

    const badProtocol = await importTool!.handler({ pdf_url: 'file:///etc/passwd' }, { kind: 'operator', userId: null })
    expect(badProtocol.isError).toBe(true)

    const ssrfBlocked = await importTool!.handler(
      { pdf_url: 'http://127.0.0.1:3000/secret.pdf' },
      { kind: 'operator', userId: null }
    ).catch((err) => ({ isError: true, msg: String(err) }))
    expect(ssrfBlocked.isError).toBe(true)
  })
})
