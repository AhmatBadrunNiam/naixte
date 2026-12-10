import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { writeFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { PageData } from '@/lib/types'

const execFileAsync = promisify(execFile)

export const MAX_PDF_IMPORT_BYTES = 25 * 1024 * 1024

export interface ExtractedPdfResult {
  width: number
  height: number
  pages: PageData[]
}

export async function runPdfExtractorFromFile(tmpPath: string): Promise<ExtractedPdfResult> {
  const scriptPath = join(process.cwd(), 'scripts', 'naixte_pdf_extract.py')
  const pyBins = process.platform === 'win32' ? ['python', 'python3', 'py'] : ['python3', 'python']
  let lastErr: unknown = null

  for (const bin of pyBins) {
    try {
      const { stdout } = await execFileAsync(bin, [scriptPath, tmpPath], {
        maxBuffer: 48 * 1024 * 1024,
        timeout: 45_000,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      })
      const parsed = JSON.parse(stdout) as ExtractedPdfResult
      if (parsed && Array.isArray(parsed.pages)) return parsed
    } catch (err) {
      lastErr = err
    }
  }
  throw lastErr ?? new Error('Python PyMuPDF extractor failed')
}

export async function extractPdfBuffer(buffer: Buffer): Promise<ExtractedPdfResult> {
  if (!buffer.length || buffer.length > MAX_PDF_IMPORT_BYTES) {
    throw new Error('Ukuran PDF harus antara 1 byte dan 25 MB.')
  }
  const tmpPath = join(tmpdir(), `naixte-pdf-${randomUUID()}.pdf`)
  try {
    await writeFile(tmpPath, buffer)
    return await runPdfExtractorFromFile(tmpPath)
  } finally {
    await unlink(tmpPath).catch(() => {})
  }
}
