import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth/session'
import { isSameOrigin, CSRF_REJECTED } from '@/lib/auth/csrf'
import { withLogging } from '@/lib/observability'
import type { PageData } from '@/lib/types'
import { naixteQuery } from '@/naixte/db/pg'
import { extractDocumentText, synthesizeOutlineFromText } from '@/naixte/doc-outline'
import { resolveBrandProfile } from '@/naixte/mcp/tools'
import { buildSemanticSlide, extractDeckOutline, type SlideBuildSpec } from '@/naixte/slide-engine'

export const runtime = 'nodejs'
export const maxDuration = 60

const MAX_DOC_BYTES = 15 * 1024 * 1024 // 15 MB

async function __naixte_studio_post(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json(CSRF_REJECTED, { status: 403 })
  const user = await getSessionUser(req)
  if (!user) return NextResponse.json({ error: 'Silakan login terlebih dahulu.' }, { status: 401 })

  try {
    const contentType = req.headers.get('content-type') || ''

    // ── Path A: Multipart upload (.docx/.md/.txt/.csv/.pdf) -> Synthesize Editable Outline ──
    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData()
      const file = form.get('file')
      const pastedText = String(form.get('text') || '').trim()
      const titleHint = String(form.get('title') || '').trim()
      const maxSlides = Math.min(20, Math.max(3, Number(form.get('maxSlides')) || 8))

      let rawText = pastedText
      let fallbackTitle = titleHint
      if (file instanceof File && file.size > 0) {
        if (file.size > MAX_DOC_BYTES) {
          return NextResponse.json({ error: 'Ukuran dokumen maksimal 15 MB.' }, { status: 400 })
        }
        const buf = Buffer.from(await file.arrayBuffer())
        rawText = extractDocumentText(file.name, buf)
        if (!fallbackTitle) fallbackTitle = file.name.replace(/\.[^.]+$/, '')
      }

      if (!rawText || rawText.length < 15) {
        return NextResponse.json({ error: 'Masukkan teks catatan atau unggah file dokumen (.docx/.md/.txt/.csv/.pdf).' }, { status: 400 })
      }

      const outline = synthesizeOutlineFromText(rawText, {
        title: fallbackTitle,
        maxSlides,
        meta: `${user.username}  •  ${new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}`,
      })
      return NextResponse.json({
        ok: true,
        title: outline.title,
        slides: outline.slides,
        extractedChars: rawText.length,
      })
    }

    // ── Path B: JSON actions ('outline' from pasted text | 'generate' final deck) ──
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const action = String(body.action || 'outline')

    if (action === 'outline') {
      const rawText = String(body.text || '').trim()
      if (rawText.length < 15) {
        return NextResponse.json({ error: 'Teks terlalu pendek (minimal 15 karakter).' }, { status: 400 })
      }
      const outline = synthesizeOutlineFromText(rawText, {
        title: typeof body.title === 'string' ? body.title : undefined,
        maxSlides: Number(body.maxSlides) || 8,
        meta: `${user.username}  •  ${new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}`,
      })
      return NextResponse.json({ ok: true, title: outline.title, slides: outline.slides })
    }

    if (action === 'generate') {
      const title = String(body.title || '').trim() || 'Presentasi NAIXTE'
      const brandId = typeof body.brandId === 'string' ? body.brandId : 'presenton-executive'
      const slidesSpec = Array.isArray(body.slides) ? (body.slides as SlideBuildSpec[]) : []
      if (slidesSpec.length === 0 || slidesSpec.length > 30) {
        return NextResponse.json({ error: 'Minimal 1 slide dan maksimal 30 slide.' }, { status: 400 })
      }

      const brand = await resolveBrandProfile(brandId, user.id)
      const width = brand.default_width || 1920
      const height = brand.default_height || 1080

      const pages: PageData[] = slidesSpec.map((spec, idx) =>
        buildSemanticSlide(spec, brand, idx + 1, slidesSpec.length, width, height)
      )

      const created = await db.design.create({
        data: {
          name: title,
          width,
          height,
          pages: pages as unknown as object,
          source: 'naixte:studio-wizard',
          ownerId: user.id,
        },
      })

      const snap = await db.designVersion.create({
        data: {
          designId: created.id,
          label: 'Initial Studio Wizard Build',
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
        tables: s.tableCount,
        charts: s.chartCount,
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
        [created.id, user.id, created.name, brand.id, pages.length, width, height, ['ppt', 'studio-wizard'], JSON.stringify(outlineSummary)]
      )

      await naixteQuery(
        `INSERT INTO naixte.mcp_audit_log (actor_kind, user_id, tool_name, design_id, snapshot_version_id, summary)
         VALUES ('user', $1, 'naixte_studio_wizard', $2, $3, $4)`,
        [user.id, created.id, snap.id, `Wizard built ${pages.length}-slide deck "${title}" (${brand.name})`]
      ).catch(() => {})

      return NextResponse.json({
        ok: true,
        designId: created.id,
        title: created.name,
        slides: pages.length,
        brandId: brand.id,
        snapshotVersionId: snap.id,
        url: `/design/${created.id}`,
      })
    }

    return NextResponse.json({ error: `Action tidak dikenal: ${action}` }, { status: 400 })
  } catch (err) {
    console.error('POST /api/naixte/studio failed:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal memproses dokumen.' },
      { status: 500 }
    )
  }
}

export const POST = withLogging('POST /api/naixte/studio', __naixte_studio_post)
