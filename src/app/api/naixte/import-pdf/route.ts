import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@/generated/prisma/client'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth/session'
import { readAnonToken, newAnonToken, anonKeyHash, setAnonCookie } from '@/lib/auth/anon'
import { isSameOrigin, CSRF_REJECTED } from '@/lib/auth/csrf'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { withLogging } from '@/lib/observability'
import { extractPdfBuffer, MAX_PDF_IMPORT_BYTES, PdfExtractorUnavailableError } from '@/naixte/pdf-import'

export const runtime = 'nodejs'
export const maxDuration = 60

async function __naixte_import_pdf_post(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json(CSRF_REJECTED, { status: 403 })
  const limit = checkRateLimit(req, 'designs:create')
  if (!limit.ok) return rateLimitResponse(limit)

  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Pilih file PDF (.pdf) untuk diimpor.' }, { status: 400 })
  }
  if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
    return NextResponse.json({ error: 'Hanya file PDF (.pdf) yang didukung.' }, { status: 400 })
  }
  if (file.size === 0 || file.size > MAX_PDF_IMPORT_BYTES) {
    return NextResponse.json({ error: 'Ukuran PDF maksimal 25 MB.' }, { status: 400 })
  }

  const folderIdRaw = form?.get('folderId')
  const folderId = typeof folderIdRaw === 'string' && folderIdRaw.trim() ? folderIdRaw.trim() : null
  const customTitle = form?.get('name')
  const baseName = file.name.replace(/\.pdf$/i, '').trim()
  const title = (typeof customTitle === 'string' && customTitle.trim() ? customTitle.trim() : baseName) || 'Imported PDF'

  try {
    const buffer = Buffer.from(await file.arrayBuffer())
    const extracted = await extractPdfBuffer(buffer)
    if (!extracted.pages.length) {
      return NextResponse.json({ error: 'PDF tidak memiliki halaman.' }, { status: 400 })
    }

    const user = await getSessionUser(req)
    const token = user ? null : readAnonToken(req) ?? newAnonToken()
    const ownerId = user?.id ?? null
    const anonKey = user ? null : anonKeyHash(token!)

    let verifiedFolderId: string | null = null
    if (folderId) {
      const owned = await db.$queryRawUnsafe<{ id: string }[]>(
        `SELECT id FROM "Folder"
          WHERE id = $1 AND (
            ("ownerId" = $2 AND $2 IS NOT NULL) OR ("anonKey" = $3 AND $3 IS NOT NULL))`,
        folderId,
        ownerId,
        anonKey
      )
      if (owned.length > 0) verifiedFolderId = folderId
    }

    const design = await db.design.create({
      data: {
        name: title.slice(0, 120),
        width: Math.max(320, Math.round(extracted.width || 1920)),
        height: Math.max(240, Math.round(extracted.height || 1080)),
        pages: extracted.pages as unknown as Prisma.InputJsonValue,
        source: 'pdf-import',
        ...(user ? { ownerId: user.id } : { anonKey }),
        ...(verifiedFolderId ? { folderId: verifiedFolderId } : {}),
      },
    })

    const res = NextResponse.json(design, { status: 201 })
    if (token) setAnonCookie(res, token)
    return res
  } catch (err) {
    if (err instanceof PdfExtractorUnavailableError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: 503 }
      )
    }
    console.error('POST /api/naixte/import-pdf failed:', err)
    return NextResponse.json(
      { error: 'Gagal mengonversi PDF menjadi dokumen editable.' },
      { status: 500 }
    )
  }
}

export const POST = withLogging('POST /api/naixte/import-pdf', __naixte_import_pdf_post)
