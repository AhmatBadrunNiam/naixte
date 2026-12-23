import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth/session'
import { authenticateApiKey } from '@/lib/auth/api-key'
import { isAdminUser } from '@/lib/admin/guard'
import { withLogging } from '@/lib/observability'
import type { PageData } from '@/lib/types'
import { ZipWriter } from '@/lib/pptx/zip-writer'
import {
  exportDesignHeadlessPptx,
  exportDesignHeadlessSvg,
  inlineServerMediaForPages,
  verifyExportSignature,
} from '@/naixte/headless-export'
import { renderSlideToPng } from '@/naixte/media-vision'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function sanitizeFilename(name: string): string {
  return (
    (name || 'naixte-presentation')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_ ]/g, '')
      .replace(/\s+/g, '-')
      .slice(0, 80) || 'naixte-presentation'
  )
}

function operatorTokenMatches(req: NextRequest): boolean {
  const expected = process.env.NAIXTE_MCP_TOKEN || ''
  if (!expected) return false
  const header = req.headers.get('authorization') ?? ''
  const bearer = header.replace(/^Bearer\s+/i, '').trim()
  if (!bearer) return false
  const a = Buffer.from(bearer)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

async function __naixte_export_get(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const designId = (sp.get('designId') ?? '').trim()
  const format = (sp.get('format') ?? 'pptx').trim().toLowerCase()
  const slideParam = sp.get('slide')
  const exp = sp.get('exp')
  const sig = sp.get('sig')

  if (!designId) {
    return NextResponse.json({ error: 'designId query parameter is required.' }, { status: 400 })
  }
  if (format !== 'pptx' && format !== 'svg' && format !== 'png') {
    return NextResponse.json({ error: 'Supported formats: pptx, svg, png' }, { status: 400 })
  }

  // Authorize via: (1) valid short-lived HMAC signature, (2) operator token, (3) cvx_ API key, or (4) browser session
  let authorized = false
  let allowedOwnerId: string | null = null
  let isPrivileged = false

  if (verifyExportSignature({ designId, format, slide: slideParam, exp, sig })) {
    authorized = true
    isPrivileged = true
  } else if (operatorTokenMatches(req)) {
    authorized = true
    isPrivileged = true
  } else if ((req.headers.get('authorization') ?? '').includes('cvx_')) {
    const apiRes = await authenticateApiKey(req, db)
    if (apiRes && apiRes.ok) {
      if (!apiRes.user.scopes.includes('designs:read')) {
        return NextResponse.json({ error: 'API key lacks designs:read scope.' }, { status: 403 })
      }
      authorized = true
      allowedOwnerId = apiRes.user.id
      isPrivileged = false
    }
  } else {
    const user = await getSessionUser(req)
    if (user) {
      authorized = true
      allowedOwnerId = user.id
      isPrivileged = isAdminUser(user)
    }
  }

  if (!authorized) {
    return NextResponse.json({ error: 'Unauthorized export request.' }, { status: 401 })
  }

  const design = await db.design.findFirst({
    where: { id: designId, deletedAt: null },
    select: { id: true, ownerId: true, name: true, width: true, height: true, pages: true },
  })
  if (!design) {
    return NextResponse.json({ error: 'Design not found.' }, { status: 404 })
  }
  if (!isPrivileged && design.ownerId !== allowedOwnerId) {
    return NextResponse.json({ error: 'Access denied.' }, { status: 403 })
  }

  const allPages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
  if (!allPages.length) {
    return NextResponse.json({ error: 'Design has no pages to export.' }, { status: 400 })
  }

  const slideNum = slideParam ? Math.floor(Number(slideParam)) : undefined
  if (slideParam && (!Number.isFinite(slideNum) || !slideNum || slideNum < 1 || slideNum > allPages.length)) {
    return NextResponse.json({ error: `slide must be between 1 and ${allPages.length}` }, { status: 400 })
  }

  const baseName = sanitizeFilename(design.name)

  try {
    if (format === 'pptx') {
      const targetPages = slideNum ? [allPages[slideNum - 1]] : allPages
      const result = await exportDesignHeadlessPptx({
        title: design.name,
        designWidth: design.width,
        designHeight: design.height,
        pages: targetPages,
      })
      const suffix = slideNum ? `-slide-${slideNum}` : ''
      return new NextResponse(Buffer.from(result.bytes), {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'Content-Disposition': `attachment; filename="${baseName}${suffix}.pptx"`,
          'Cache-Control': 'private, max-age=60',
          'X-Naixte-Pages': String(result.pages),
          'X-Naixte-Native-Shapes': String(result.natives),
        },
      })
    }

    if (format === 'png') {
      const idx = slideNum ?? 1
      const rendered = await renderSlideToPng(allPages[idx - 1], design.width, design.height, Math.min(1920, design.width))
      return new NextResponse(new Uint8Array(rendered.pngBytes), {
        status: 200,
        headers: {
          'Content-Type': 'image/png',
          'Content-Disposition': `inline; filename="${baseName}-slide-${idx}.png"`,
          'Cache-Control': 'private, max-age=60',
          'X-Naixte-Width': String(rendered.width),
          'X-Naixte-Height': String(rendered.height),
        },
      })
    }

    // SVG format: inline /api/media/... assets so exported SVGs are self-contained everywhere
    const inlinedSvgPages = await inlineServerMediaForPages(allPages)
    if (slideNum || inlinedSvgPages.length === 1) {
      const idx = slideNum ?? 1
      const { singleSvg } = exportDesignHeadlessSvg({
        designWidth: design.width,
        designHeight: design.height,
        pages: inlinedSvgPages,
        slideNumber: idx,
      })
      return new NextResponse(singleSvg ?? '', {
        status: 200,
        headers: {
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Content-Disposition': `inline; filename="${baseName}-slide-${idx}.svg"`,
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, max-age=60',
        },
      })
    }

    const { svgs } = exportDesignHeadlessSvg({
      designWidth: design.width,
      designHeight: design.height,
      pages: inlinedSvgPages,
    })
    const zip = new ZipWriter()
    for (let i = 0; i < svgs.length; i++) {
      await zip.addText(`${baseName}-slide-${String(i + 1).padStart(2, '0')}.svg`, svgs[i])
    }
    const zipBytes = await zip.finalize()
    return new NextResponse(Buffer.from(zipBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${baseName}-svgs.zip"`,
        'Cache-Control': 'private, max-age=60',
      },
    })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Export failed'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

export const GET = withLogging('GET /api/naixte/export', __naixte_export_get)
