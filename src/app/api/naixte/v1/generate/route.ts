import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { authenticateApiKey } from '@/lib/auth/api-key'
import { rateLimit } from '@/lib/ai/provider'
import { withLogging } from '@/lib/observability'
import type { PageData } from '@/lib/types'
import { naixteQuery } from '@/naixte/db/pg'
import { synthesizeOutlineFromText } from '@/naixte/doc-outline'
import { emitLivePagesReplace, resolveBrandProfile } from '@/naixte/mcp/tools'
import { buildSemanticSlide, extractDeckOutline, type SlideBuildSpec } from '@/naixte/slide-engine'

export const runtime = 'nodejs'
export const maxDuration = 60

function tokenMatches(expected: string, provided: string): boolean {
  if (!expected || !provided) return false
  const a = Buffer.from(expected)
  const b = Buffer.from(provided)
  if (a.length !== b.length) {
    a.compare(Buffer.alloc(a.length))
    return false
  }
  return a.compare(b) === 0
}

function originFrom(req: NextRequest): string {
  const proto = req.headers.get('x-forwarded-proto') || 'http'
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || 'localhost:3000'
  return `${proto}://${host}`
}

async function resolveRestAuth(req: NextRequest): Promise<
  | { ok: true; kind: 'operator' | 'user'; userId: string | null; username?: string }
  | { ok: false; status: number; error: string }
> {
  const header = req.headers.get('authorization') ?? ''
  const bearer = header.replace(/^Bearer\s+/i, '').trim()
  const opToken = process.env.NAIXTE_MCP_TOKEN || ''

  if (opToken && tokenMatches(opToken, bearer)) {
    return { ok: true, kind: 'operator', userId: null }
  }

  if (bearer.startsWith('cvx_')) {
    const auth = await authenticateApiKey(req, db)
    if (!auth) return { ok: false, status: 401, error: 'Missing Authorization: Bearer cvx_… header' }
    if (!auth.ok) return { ok: false, status: auth.status, error: auth.message }
    if (!auth.user.scopes.includes('designs:write') && !auth.user.scopes.includes('mcp')) {
      return { ok: false, status: 403, error: 'API key requires "designs:write" or "mcp" scope.' }
    }
    return { ok: true, kind: 'user', userId: auth.user.id, username: auth.user.username }
  }

  return { ok: false, status: 401, error: 'Unauthorized — pass Authorization: Bearer <cvx_api_key>.' }
}

/**
 * GET /api/naixte/v1/generate — Self-documenting API schema for external systems
 * (HJMB BOD Dashboard, Enotula, n8n, Zapier, internal cron scripts).
 */
async function __naixte_v1_get(req: NextRequest) {
  const origin = originFrom(req)
  return NextResponse.json({
    endpoint: `${origin}/api/naixte/v1/generate`,
    method: 'POST',
    auth: 'Authorization: Bearer cvx_<personal_api_key_with_mcp_or_designs_write_scope>',
    modes: {
      structured: {
        title: 'BOD Monthly Report — Dec 2026',
        brand_id: 'presenton-executive',
        slides: [
          { layout: 'cover', kicker: 'BOD REPORT', title: 'Performance Dec 2026', subtitle: 'Executive Summary' },
          {
            layout: 'metrics_chart',
            title: 'Revenue & EBITDA',
            kpis: [{ label: 'Revenue', value: 'Rp 48,6 M', delta: '+21% YoY', icon: 'trending-up' }],
            chart: { kind: 'bar', labels: ['Q1', 'Q2', 'Q3', 'Q4'], series: [{ name: 'Revenue (M)', values: [10, 12, 13, 14] }] },
          },
        ],
      },
      document_text: {
        title: 'Meeting Minutes Summary',
        brand_id: 'presenton-momentum',
        max_slides: 6,
        text: '# Rapat Evaluasi Q4\n## KPI Utama\nOmzet: Rp 14,4 M (+9%)\nEBITDA: Rp 2,8 M (+40%)',
      },
    },
  })
}

/**
 * POST /api/naixte/v1/generate — Headless Presentation Generation API.
 * Accepts either structured `slides[]` OR raw `text` (auto-synthesized outline),
 * builds an editable 1920x1080 NAIXTE deck in Supabase, and returns the editor URL.
 */
async function __naixte_v1_post(req: NextRequest) {
  const rl = rateLimit('naixte-v1-generate', req, 60, 60)
  if (!rl.ok) {
    return NextResponse.json(
      { ok: false, error: `Rate limit reached — retry in ${rl.retryAfterSec}s` },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
    )
  }

  const auth = await resolveRestAuth(req)
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status })
  }

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ ok: false, error: 'Invalid JSON request body' }, { status: 400 })
    }

    const brandId = typeof body.brand_id === 'string' ? body.brand_id : 'presenton-executive'
    const brand = await resolveBrandProfile(brandId, auth.userId)
    const width = Math.min(3840, Math.max(640, Number(body.width) || brand.default_width || 1920))
    const height = Math.min(3840, Math.max(480, Number(body.height) || brand.default_height || 1080))

    let title = typeof body.title === 'string' ? body.title.trim() : ''
    let slideSpecs: SlideBuildSpec[] = []

    if (Array.isArray(body.slides) && body.slides.length > 0) {
      slideSpecs = (body.slides as SlideBuildSpec[]).slice(0, 30)
      if (!title) title = slideSpecs[0]?.title || 'Generated Presentation'
    } else if (typeof body.text === 'string' && body.text.trim().length >= 15) {
      const synthesized = synthesizeOutlineFromText(body.text, {
        title: title || undefined,
        maxSlides: Number(body.max_slides) || 8,
        meta: auth.username ? `${auth.username}  •  NAIXTE API` : 'NAIXTE API',
      })
      title = title || synthesized.title
      slideSpecs = synthesized.slides
    } else {
      return NextResponse.json(
        { ok: false, error: 'Provide either non-empty slides[] (structured mode) or text (>= 15 chars, document mode).' },
        { status: 400 }
      )
    }

    const pages: PageData[] = slideSpecs.map((spec, idx) =>
      buildSemanticSlide(spec, brand, idx + 1, slideSpecs.length, width, height)
    )

    let ownerId = auth.userId
    if (auth.kind === 'operator' && typeof body.owner_username === 'string' && body.owner_username.trim()) {
      const u = await db.user.findUnique({ where: { username: body.owner_username.trim().toLowerCase() } })
      if (u) ownerId = u.id
    }

    const tags = Array.isArray(body.tags)
      ? body.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
      : ['ppt', 'rest-api']

    const targetDesignId = typeof body.target_design_id === 'string' ? body.target_design_id.trim() : ''
    const origin = originFrom(req)

    if (targetDesignId) {
      const existing = await db.design.findUnique({ where: { id: targetDesignId } })
      if (!existing || existing.deletedAt) {
        return NextResponse.json({ ok: false, error: `Design not found: ${targetDesignId}` }, { status: 404 })
      }
      if (auth.kind === 'user' && existing.ownerId !== auth.userId) {
        return NextResponse.json({ ok: false, error: 'Forbidden: you do not own target_design_id' }, { status: 403 })
      }

      const oldPages = (Array.isArray(existing.pages) ? existing.pages : []) as unknown as PageData[]
      const alignedPages = pages.map((p, i) => (oldPages[i] ? { ...p, id: oldPages[i].id } : p))

      const snap = await db.designVersion.create({
        data: {
          designId: existing.id,
          label: `Pre-REST API Update (${new Date().toISOString().slice(0, 16)})`,
          name: existing.name,
          width: existing.width,
          height: existing.height,
          pages: oldPages as unknown as object,
        },
      })

      await db.design.update({
        where: { id: existing.id },
        data: { name: title, width, height, pages: alignedPages as unknown as object },
      })

      await emitLivePagesReplace(existing.id, alignedPages)

      const outlineSummary = extractDeckOutline(alignedPages).map((s) => ({
        slide: s.slide,
        pageId: s.pageId,
        title: s.title,
      }))
      await naixteQuery(
        `INSERT INTO naixte.deck_index
          (canvix_design_id, owner_id, title, deck_type, brand_profile_id, slide_count, width, height, tags, outline_summary, updated_at)
         VALUES ($1, $2, $3, 'presentation', $4, $5, $6, $7, $8, $9::jsonb, NOW())
         ON CONFLICT (canvix_design_id) DO UPDATE SET
          title = EXCLUDED.title,
          brand_profile_id = EXCLUDED.brand_profile_id,
          slide_count = EXCLUDED.slide_count,
          outline_summary = EXCLUDED.outline_summary,
          updated_at = NOW()`,
        [existing.id, existing.ownerId, title, brand.id, alignedPages.length, width, height, tags, JSON.stringify(outlineSummary)]
      )

      await naixteQuery(
        `INSERT INTO naixte.mcp_audit_log (actor_kind, user_id, tool_name, design_id, snapshot_version_id, summary)
         VALUES ($1, $2, 'rest_v1_generate', $3, $4, $5)`,
        [auth.kind, auth.userId, existing.id, snap.id, `REST API updated ${alignedPages.length} slides on "${title}"`]
      ).catch(() => {})

      return NextResponse.json({
        ok: true,
        mode: 'updated',
        design_id: existing.id,
        title,
        brand_id: brand.id,
        slides: alignedPages.length,
        size: `${width}x${height}`,
        rollback_version_id: snap.id,
        url: `/design/${existing.id}`,
        edit_url: `${origin}/design/${existing.id}`,
      })
    }

    const created = await db.design.create({
      data: {
        name: title,
        width,
        height,
        pages: pages as unknown as object,
        source: 'naixte:rest-v1',
        ownerId,
      },
    })

    const snap = await db.designVersion.create({
      data: {
        designId: created.id,
        label: 'Initial REST API Build',
        name: created.name,
        width: created.width,
        height: created.height,
        pages: pages as unknown as object,
      },
    })

    const outlineSummary = extractDeckOutline(pages).map((s) => ({
      slide: s.slide,
      pageId: s.pageId,
      title: s.title,
    }))
    await naixteQuery(
      `INSERT INTO naixte.deck_index
        (canvix_design_id, owner_id, title, deck_type, brand_profile_id, slide_count, width, height, tags, outline_summary, updated_at)
       VALUES ($1, $2, $3, 'presentation', $4, $5, $6, $7, $8, $9::jsonb, NOW())
       ON CONFLICT (canvix_design_id) DO UPDATE SET
        title = EXCLUDED.title,
        brand_profile_id = EXCLUDED.brand_profile_id,
        slide_count = EXCLUDED.slide_count,
        outline_summary = EXCLUDED.outline_summary,
        updated_at = NOW()`,
      [created.id, ownerId, created.name, brand.id, pages.length, width, height, tags, JSON.stringify(outlineSummary)]
    )

    await naixteQuery(
      `INSERT INTO naixte.mcp_audit_log (actor_kind, user_id, tool_name, design_id, snapshot_version_id, summary)
       VALUES ($1, $2, 'rest_v1_generate', $3, $4, $5)`,
      [auth.kind, auth.userId, created.id, snap.id, `REST API created ${pages.length}-slide deck "${title}"`]
    ).catch(() => {})

    return NextResponse.json(
      {
        ok: true,
        mode: 'created',
        design_id: created.id,
        title: created.name,
        brand_id: brand.id,
        slides: pages.length,
        size: `${width}x${height}`,
        snapshot_version_id: snap.id,
        url: `/design/${created.id}`,
        edit_url: `${origin}/design/${created.id}`,
      },
      { status: 201 }
    )
  } catch (err) {
    console.error('POST /api/naixte/v1/generate failed:', err)
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Internal generation error' },
      { status: 500 }
    )
  }
}

export const GET = withLogging('GET /api/naixte/v1/generate', __naixte_v1_get)
export const POST = withLogging('POST /api/naixte/v1/generate', __naixte_v1_post)
