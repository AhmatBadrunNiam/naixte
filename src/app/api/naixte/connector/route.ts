import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth/session'
import { isAdminUser } from '@/lib/admin/guard'
import { isSameOrigin, CSRF_REJECTED } from '@/lib/auth/csrf'
import { rateLimit } from '@/lib/ai/provider'
import { withLogging } from '@/lib/observability'
import type { PageData } from '@/lib/types'
import { naixteQuery } from '@/naixte/db/pg'
import { auditBrandCompliance, type BrandAuditReport } from '@/naixte/brand-guard'
import { buildNaixteOperatorSkill } from '@/naixte/mcp/skill-doc'
import { buildNaixteTools, emitLivePagesReplace, nextServerHlc, resolveBrandProfile } from '@/naixte/mcp/tools'
import {
  reflowSlidePage,
  rethemeDeckPages,
  type BrandPalette,
  type SlideLayoutPreset,
} from '@/naixte/slide-engine'

const VALID_REFLOW_LAYOUTS = new Set<string>([
  'cover',
  'agenda',
  'kpi_grid',
  'bullets',
  'two_column',
  'table',
  'chart_bar',
  'timeline',
  'quote',
  'closing',
  'bento_grid',
  'split_hero',
  'metrics_chart',
  'comparison_matrix',
  'waterfall_bridge',
  'radar_chart',
  'golden_circle',
])

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function resolveEndpointUrl(req: NextRequest): string {
  const rawProto = (req.headers.get('x-forwarded-proto') || 'http').split(',')[0].trim().toLowerCase()
  const proto = rawProto === 'https' ? 'https' : 'http'
  const rawHost = (req.headers.get('x-forwarded-host') || req.headers.get('host') || 'localhost:3000').split(',')[0].trim()
  const host = /^[a-zA-Z0-9.:-]+$/.test(rawHost) ? rawHost : 'localhost:3000'
  return `${proto}://${host}/api/naixte/mcp`
}

async function __naixte_connector_get(req: NextRequest) {
  const user = await getSessionUser(req)
  if (!user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  }

  const endpointUrl = resolveEndpointUrl(req)
  const admin = isAdminUser(user)

  const [countsRes, activeRes, auditRes, brandsRes, keys] = await Promise.all([
    naixteQuery<{ templates: number; brands: number; assets: number }>(
      `SELECT
        (SELECT COUNT(*)::int FROM naixte.slide_templates WHERE is_active = TRUE AND (owner_id IS NULL OR owner_id = $1)) AS templates,
        (SELECT COUNT(*)::int FROM naixte.brand_profiles WHERE owner_id IS NULL OR owner_id = $1) AS brands,
        (SELECT COUNT(*)::int FROM naixte.asset_catalog WHERE owner_id IS NULL OR owner_id = $1) AS assets`,
      [user.id]
    ),
    naixteQuery<{ design_id: string; design_title: string; slide_count: number; updated_at: string }>(
      `SELECT design_id, design_title, slide_count, updated_at
       FROM naixte.active_worksheets
       WHERE user_id = $1
       LIMIT 1`,
      [user.id]
    ),
    naixteQuery<{
      id: number
      actor_kind: string
      tool_name: string
      design_id: string | null
      snapshot_version_id: string | null
      summary: string
      created_at: string
    }>(
      admin
        ? `SELECT id, actor_kind, tool_name, design_id, snapshot_version_id, summary, created_at
           FROM naixte.mcp_audit_log
           WHERE user_id = $1 OR user_id IS NULL
           ORDER BY created_at DESC
           LIMIT 15`
        : `SELECT id, actor_kind, tool_name, design_id, snapshot_version_id, summary, created_at
           FROM naixte.mcp_audit_log
           WHERE user_id = $1
           ORDER BY created_at DESC
           LIMIT 15`,
      [user.id]
    ),
    naixteQuery<{ id: string; name: string; description: string; palette: BrandPalette }>(
      `SELECT id, name, description, palette
       FROM naixte.brand_profiles
       WHERE owner_id IS NULL OR owner_id = $1
       ORDER BY (owner_id IS NOT NULL) DESC, id ASC
       LIMIT 24`,
      [user.id]
    ),
    db.apiKey.findMany({
      where: { userId: user.id, revokedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true, label: true, scopes: true, createdAt: true, lastUsedAt: true },
    }),
  ])

  const counts = countsRes.rows[0] ?? { templates: 0, brands: 0, assets: 0 }
  const active = activeRes.rows[0] ?? null

  // Compute Brand Guard compliance + Approval status for the active worksheet
  let governance: {
    designId: string
    brandId: string
    brandLocked: boolean
    approvalStatus: 'draft' | 'review' | 'approved'
    approvalNote: string
    approvedBy: string | null
    approvedAt: string | null
    audit: BrandAuditReport
  } | null = null

  const queryDesignId = req.nextUrl.searchParams.get('designId')?.trim() || active?.design_id || null
  if (queryDesignId) {
    const d = await db.design.findUnique({ where: { id: queryDesignId }, select: { id: true, ownerId: true, pages: true, deletedAt: true } })
    if (d && !d.deletedAt && (d.ownerId === user.id || admin)) {
      const idxRes = await naixteQuery<{
        brand_profile_id: string | null
        brand_locked: boolean
        approval_status: string
        approval_note: string
        approved_by: string | null
        approved_at: string | null
      }>(
        `SELECT brand_profile_id, brand_locked, approval_status, approval_note, approved_by, approved_at
         FROM naixte.deck_index WHERE canvix_design_id = $1 LIMIT 1`,
        [d.id]
      )
      const row = idxRes.rows[0]
      const brand = await resolveBrandProfile(row?.brand_profile_id ?? undefined, user.id)
      const pages = (Array.isArray(d.pages) ? d.pages : []) as unknown as PageData[]
      const audit = auditBrandCompliance(pages, brand)
      const st = row?.approval_status
      governance = {
        designId: d.id,
        brandId: brand.id,
        brandLocked: Boolean(row?.brand_locked),
        approvalStatus: st === 'review' || st === 'approved' ? st : 'draft',
        approvalNote: row?.approval_note || '',
        approvedBy: row?.approved_by ?? null,
        approvedAt: row?.approved_at ?? null,
        audit,
      }
    }
  }

  return NextResponse.json({
    ok: true,
    user: { id: user.id, username: user.username },
    endpointUrl,
    operatorTokenEnabled: Boolean(process.env.NAIXTE_MCP_TOKEN),
    capabilities: {
      tools: buildNaixteTools().length,
      resources: 2,
      prompts: 2,
      liveSync: true,
    },
    counts,
    brands: brandsRes.rows,
    governance,
    activeWorksheet: active
      ? {
          designId: active.design_id,
          title: active.design_title,
          slideCount: active.slide_count,
          updatedAt: active.updated_at,
        }
      : null,
    mcpKeys: keys.filter((k) => k.scopes.includes('mcp') || k.scopes.includes('all')),
    recentActivity: auditRes.rows.map((r) => ({
      id: Number(r.id),
      actorKind: r.actor_kind,
      toolName: r.tool_name,
      designId: r.design_id,
      snapshotVersionId: r.snapshot_version_id,
      summary: r.summary,
      createdAt: r.created_at,
    })),
    skillMarkdown: buildNaixteOperatorSkill(endpointUrl),
  })
}

async function __naixte_connector_post(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json(CSRF_REJECTED, { status: 403 })
  if (!rateLimit('naixte-connector', req, 60, 60).ok) {
    return NextResponse.json({ error: 'Too many requests, please retry shortly.' }, { status: 429 })
  }
  const user = await getSessionUser(req)
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 })

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
  const action = String(body.action ?? '')

  if (action === 'set_active_worksheet') {
    const designId = typeof body.designId === 'string' ? body.designId.trim() : ''
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : ''
    const slideCount = Math.max(1, Number(body.slideCount) || 1)
    if (!designId) return NextResponse.json({ error: 'designId required' }, { status: 400 })

    const design = await db.design.findUnique({
      where: { id: designId },
      select: { id: true, ownerId: true, deletedAt: true },
    })
    if (!design || design.deletedAt) {
      return NextResponse.json({ error: 'Design not found' }, { status: 404 })
    }
    if (design.ownerId !== user.id && !isAdminUser(user)) {
      return NextResponse.json({ error: 'Forbidden: design belongs to another account' }, { status: 403 })
    }

    await naixteQuery(
      `INSERT INTO naixte.active_worksheets (user_id, design_id, design_title, slide_count, updated_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         design_id = EXCLUDED.design_id,
         design_title = EXCLUDED.design_title,
         slide_count = EXCLUDED.slide_count,
         updated_at = NOW()`,
      [user.id, designId, title, slideCount]
    )
    return NextResponse.json({ ok: true, designId })
  }

  if (action === 'rollback') {
    const designId = typeof body.designId === 'string' ? body.designId.trim() : ''
    const versionId = typeof body.versionId === 'string' ? body.versionId.trim() : ''
    if (!designId || !versionId) {
      return NextResponse.json({ error: 'designId and versionId required' }, { status: 400 })
    }

    const design = await db.design.findUnique({ where: { id: designId } })
    if (!design || design.deletedAt) return NextResponse.json({ error: 'Design not found' }, { status: 404 })
    if (design.ownerId !== user.id && !isAdminUser(user)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const version = await db.designVersion.findUnique({ where: { id: versionId } })
    if (!version || version.designId !== design.id) {
      return NextResponse.json({ error: 'Snapshot not found' }, { status: 404 })
    }

    const oldPages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
    const restoredRaw = (Array.isArray(version.pages) ? version.pages : []) as unknown as PageData[]
    const stampedRestored = await emitLivePagesReplace(design.id, restoredRaw, {
      prevPages: oldPages,
      width: version.width,
      height: version.height,
      rename: version.name !== design.name ? version.name : undefined,
    })

    await db.design.update({
      where: { id: design.id },
      data: {
        name: version.name,
        width: version.width,
        height: version.height,
        pages: stampedRestored as unknown as object,
      },
    })

    await naixteQuery(
      `INSERT INTO naixte.deck_index (canvix_design_id, owner_id, title, slide_count, width, height, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, NOW())
       ON CONFLICT (canvix_design_id) DO UPDATE SET
         title = EXCLUDED.title, slide_count = EXCLUDED.slide_count, width = EXCLUDED.width, height = EXCLUDED.height, updated_at = NOW()`,
      [design.id, design.ownerId, version.name, stampedRestored.length, version.width, version.height]
    ).catch(() => {})
    await naixteQuery(
      `INSERT INTO naixte.mcp_audit_log (actor_kind, user_id, tool_name, design_id, snapshot_version_id, summary)
       VALUES ('user', $1, 'naixte_rollback_deck', $2, $3, $4)`,
      [user.id, design.id, version.id, `Rolled back to "${version.label}"`]
    ).catch(() => {})

    return NextResponse.json({ ok: true, designId: design.id, restoredLabel: version.label })
  }

  if (action === 'retheme_deck') {
    const designId = typeof body.designId === 'string' ? body.designId.trim() : ''
    const brandId = typeof body.brandId === 'string' ? body.brandId.trim() : ''
    if (!designId || !brandId) {
      return NextResponse.json({ error: 'designId and brandId required' }, { status: 400 })
    }
    const design = await db.design.findUnique({ where: { id: designId } })
    if (!design || design.deletedAt) return NextResponse.json({ error: 'Design not found' }, { status: 404 })
    if (design.ownerId !== user.id && !isAdminUser(user)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const brand = await resolveBrandProfile(brandId, user.id)
    const oldPages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
    if (oldPages.length === 0) return NextResponse.json({ error: 'Deck has no slides' }, { status: 400 })

    const snap = await db.designVersion.create({
      data: {
        designId: design.id,
        label: `Pre-ReTheme → ${brand.name}`,
        name: design.name,
        width: design.width,
        height: design.height,
        pages: oldPages as unknown as object,
      },
    })

    const rethemed = rethemeDeckPages(oldPages, brand)
    const stampedRethemed = await emitLivePagesReplace(design.id, rethemed, { prevPages: oldPages })
    await db.design.update({
      where: { id: design.id },
      data: { pages: stampedRethemed as unknown as object },
    })
    await naixteQuery(
      `INSERT INTO naixte.deck_index (canvix_design_id, owner_id, title, slide_count, width, height, brand_profile_id, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
       ON CONFLICT (canvix_design_id) DO UPDATE SET
         brand_profile_id = EXCLUDED.brand_profile_id,
         slide_count = EXCLUDED.slide_count,
         updated_at = NOW()`,
      [design.id, design.ownerId, design.name, stampedRethemed.length, design.width, design.height, brand.id]
    ).catch(() => {})
    await naixteQuery(
      `INSERT INTO naixte.mcp_audit_log (actor_kind, user_id, tool_name, design_id, snapshot_version_id, summary)
       VALUES ('user', $1, 'naixte_retheme_deck', $2, $3, $4)`,
      [user.id, design.id, snap.id, `Re-themed ${rethemed.length} slides to "${brand.name}"`]
    ).catch(() => {})

    return NextResponse.json({ ok: true, brandName: brand.name, slides: rethemed.length, rollbackVersionId: snap.id })
  }

  if (action === 'reflow_slide') {
    const designId = typeof body.designId === 'string' ? body.designId.trim() : ''
    const slideIndex = Math.max(0, Math.round(Number(body.slideIndex) || 0))
    const targetLayout = typeof body.targetLayout === 'string' ? (body.targetLayout.trim() as SlideLayoutPreset) : null
    if (!designId || !targetLayout || !VALID_REFLOW_LAYOUTS.has(targetLayout)) {
      return NextResponse.json({ error: 'designId and valid targetLayout required' }, { status: 400 })
    }
    const design = await db.design.findUnique({ where: { id: designId } })
    if (!design || design.deletedAt) return NextResponse.json({ error: 'Design not found' }, { status: 404 })
    if (design.ownerId !== user.id && !isAdminUser(user)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const oldPages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
    if (slideIndex < 0 || slideIndex >= oldPages.length) {
      return NextResponse.json({ error: 'Slide index out of range' }, { status: 400 })
    }

    let brandId = typeof body.brandId === 'string' && body.brandId.trim() ? body.brandId.trim() : undefined
    if (!brandId) {
      const idxRow = await naixteQuery<{ brand_profile_id: string | null }>(
        `SELECT brand_profile_id FROM naixte.deck_index WHERE canvix_design_id = $1 LIMIT 1`,
        [design.id]
      )
      brandId = idxRow.rows[0]?.brand_profile_id ?? undefined
    }
    const brand = await resolveBrandProfile(brandId, user.id)

    const snap = await db.designVersion.create({
      data: {
        designId: design.id,
        label: `Pre-Reflow Slide ${slideIndex + 1} → ${targetLayout}`,
        name: design.name,
        width: design.width,
        height: design.height,
        pages: oldPages as unknown as object,
      },
    })

    const stamp = nextServerHlc()
    const oldTarget = oldPages[slideIndex]
    const tombstones: Record<string, string> = { ...(oldTarget.tombstones ?? {}) }
    for (const el of oldTarget.elements ?? []) tombstones[el.id] = stamp

    const reflowed = reflowSlidePage(oldTarget, targetLayout, brand, slideIndex + 1, oldPages.length, design.width, design.height)
    const stampedReflowed: PageData = {
      ...reflowed,
      tombstones,
      _pm: stamp,
      elements: reflowed.elements.map((e) => ({ ...e, _m: stamp })),
    }
    const nextPages = oldPages.map((p, i) => (i === slideIndex ? stampedReflowed : p))

    await db.design.update({
      where: { id: design.id },
      data: { pages: nextPages as unknown as object },
    })
    await emitLivePagesReplace(design.id, nextPages, { alreadyStamped: true })
    await naixteQuery(
      `INSERT INTO naixte.mcp_audit_log (actor_kind, user_id, tool_name, design_id, snapshot_version_id, summary)
       VALUES ('user', $1, 'naixte_reflow_slide', $2, $3, $4)`,
      [user.id, design.id, snap.id, `Reflowed slide ${slideIndex + 1} to "${targetLayout}"`]
    ).catch(() => {})

    return NextResponse.json({ ok: true, slide: slideIndex + 1, targetLayout, rollbackVersionId: snap.id })
  }

  if (action === 'toggle_brand_lock') {
    const designId = typeof body.designId === 'string' ? body.designId.trim() : ''
    const locked = Boolean(body.locked)
    if (!designId) return NextResponse.json({ error: 'designId required' }, { status: 400 })
    const design = await db.design.findUnique({ where: { id: designId } })
    if (!design || design.deletedAt) return NextResponse.json({ error: 'Design not found' }, { status: 404 })
    if (design.ownerId !== user.id && !isAdminUser(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const brandId = typeof body.brandId === 'string' && body.brandId.trim() ? body.brandId.trim() : 'presenton-executive'
    await naixteQuery(
      `INSERT INTO naixte.deck_index (canvix_design_id, owner_id, title, slide_count, width, height, brand_profile_id, brand_locked, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (canvix_design_id) DO UPDATE SET
         brand_locked = EXCLUDED.brand_locked,
         brand_profile_id = COALESCE(naixte.deck_index.brand_profile_id, EXCLUDED.brand_profile_id),
         updated_at = NOW()`,
      [design.id, design.ownerId, design.name, Array.isArray(design.pages) ? design.pages.length : 1, design.width, design.height, brandId, locked]
    )
    return NextResponse.json({ ok: true, brandLocked: locked })
  }

  if (action === 'set_approval') {
    const designId = typeof body.designId === 'string' ? body.designId.trim() : ''
    const status = String(body.status || '')
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : ''
    const force = Boolean(body.force)
    if (!designId || !['draft', 'review', 'approved'].includes(status)) {
      return NextResponse.json({ error: 'designId and valid status required' }, { status: 400 })
    }
    const design = await db.design.findUnique({ where: { id: designId } })
    if (!design || design.deletedAt) return NextResponse.json({ error: 'Design not found' }, { status: 404 })
    if (design.ownerId !== user.id && !isAdminUser(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const pages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
    const idxRes = await naixteQuery<{ brand_profile_id: string | null; brand_locked: boolean }>(
      `SELECT brand_profile_id, brand_locked FROM naixte.deck_index WHERE canvix_design_id = $1 LIMIT 1`,
      [design.id]
    )
    if (status === 'approved' && idxRes.rows[0]?.brand_locked && !force) {
      const brand = await resolveBrandProfile(idxRes.rows[0]?.brand_profile_id ?? undefined, user.id)
      const audit = auditBrandCompliance(pages, brand)
      if (!audit.compliant) {
        return NextResponse.json(
          { error: `Brand Lock aktif (${audit.score}% — ${audit.issueCount} elemen off-brand). Klik Auto-Fix Brand terlebih dahulu.` },
          { status: 409 }
        )
      }
    }

    const approver = status === 'approved' ? user.username : null
    await naixteQuery(
      `INSERT INTO naixte.deck_index (canvix_design_id, owner_id, title, slide_count, width, height, approval_status, approval_note, approved_by, approved_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $7 = 'approved' THEN NOW() ELSE NULL END, NOW())
       ON CONFLICT (canvix_design_id) DO UPDATE SET
         approval_status = EXCLUDED.approval_status,
         approval_note = EXCLUDED.approval_note,
         approved_by = EXCLUDED.approved_by,
         approved_at = EXCLUDED.approved_at,
         updated_at = NOW()`,
      [design.id, design.ownerId, design.name, pages.length, design.width, design.height, status, note, approver]
    )

    let approvedVersionId: string | null = null
    if (status === 'approved') {
      const snap = await db.designVersion.create({
        data: {
          designId: design.id,
          label: `Approved Snapshot (${user.username})`,
          name: design.name,
          width: design.width,
          height: design.height,
          pages: pages as unknown as object,
        },
      })
      approvedVersionId = snap.id
    }

    await naixteQuery(
      `INSERT INTO naixte.mcp_audit_log (actor_kind, user_id, tool_name, design_id, snapshot_version_id, summary)
       VALUES ('user', $1, 'naixte_deck_approval', $2, $3, $4)`,
      [user.id, design.id, approvedVersionId, `Status deck → ${status.toUpperCase()}${note ? ` (${note})` : ''}`]
    ).catch(() => {})

    return NextResponse.json({ ok: true, approvalStatus: status, approvedVersionId })
  }

  return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 })
}

async function safeConnectorGet(req: NextRequest) {
  try {
    return await __naixte_connector_get(req)
  } catch (err) {
    const code = (err as { code?: string })?.code
    // Fresh DB without optional `naixte.*` schema: degrade gracefully instead of 500
    if (code === '42P01' || code === '3F000') {
      return NextResponse.json({
        ok: true,
        degraded: true,
        endpointUrl: resolveEndpointUrl(req),
        operatorTokenEnabled: Boolean(process.env.NAIXTE_MCP_TOKEN),
        capabilities: { tools: buildNaixteTools().length, resources: 2, prompts: 2, liveSync: true },
        counts: { templates: 0, brands: 0, assets: 0 },
        brands: [],
        governance: null,
        activeWorksheet: null,
        mcpKeys: [],
        recentActivity: [],
      })
    }
    console.error('GET /api/naixte/connector failed:', err)
    return NextResponse.json({ error: 'Connector temporarily unavailable' }, { status: 503 })
  }
}

async function safeConnectorPost(req: NextRequest) {
  try {
    return await __naixte_connector_post(req)
  } catch (err) {
    console.error('POST /api/naixte/connector failed:', err)
    return NextResponse.json({ error: 'Connector action failed' }, { status: 500 })
  }
}

export const GET = withLogging('GET /api/naixte/connector', safeConnectorGet)
export const POST = withLogging('POST /api/naixte/connector', safeConnectorPost)
