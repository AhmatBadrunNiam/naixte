import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync } from 'node:fs'
import { writeFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { PageData } from '@/lib/types'

const execFileAsync = promisify(execFile)

export const MAX_PDF_IMPORT_BYTES = 25 * 1024 * 1024

export class PdfExtractorUnavailableError extends Error {
  readonly code = 'PDF_EXTRACTOR_UNAVAILABLE'
  constructor(message = 'Impor PDF editable memerlukan runtime Python + PyMuPDF di server ini.') {
    super(message)
    this.name = 'PdfExtractorUnavailableError'
  }
}

export interface ExtractedPdfResult {
  width: number
  height: number
  pages: PageData[]
}

function isRecoverablePythonLaunchError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: unknown; killed?: unknown; signal?: unknown; stderr?: unknown; message?: unknown }
  if (e.killed || e.signal) return false
  if (e.code === 'ENOENT' || e.code === 9009) return true
  const text = `${String(e.stderr ?? '')}\n${String(e.message ?? '')}`
  return /ModuleNotFoundError|No module named ['"]fitz['"]|Python was not found|not recognized as an internal or external command/i.test(text)
}

export async function runPdfExtractorFromFile(tmpPath: string): Promise<ExtractedPdfResult> {
  const scriptPath = join(process.cwd(), 'scripts', 'naixte_pdf_extract.py')
  if (!existsSync(scriptPath)) {
    throw new PdfExtractorUnavailableError('Skrip ekstraktor PDF tidak tersedia di lingkungan deploy ini.')
  }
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
      throw new Error('Invalid JSON output from PyMuPDF extractor')
    } catch (err) {
      lastErr = err
      if (!isRecoverablePythonLaunchError(err)) {
        throw err
      }
    }
  }
  if (lastErr && isRecoverablePythonLaunchError(lastErr)) {
    throw new PdfExtractorUnavailableError()
  }
  throw lastErr ?? new PdfExtractorUnavailableError()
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
