import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { getSessionUser } from '@/lib/auth/session'
import { isAdminUser } from '@/lib/admin/guard'
import { isSameOrigin, CSRF_REJECTED } from '@/lib/auth/csrf'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { sniffImageMime } from '@/lib/media/sniff'
import { sanitizePluginSvg } from '@/lib/plugins/sanitize-svg'
import { withLogging } from '@/lib/observability'
import { naixteQuery } from '@/naixte/db/pg'
import { parsePptxToNaixte } from '@/naixte/pptx-importer'
import { extractDeckOutline } from '@/naixte/slide-engine'

export const runtime = 'nodejs'
export const maxDuration = 60

const MAX_FILE_BYTES = 25 * 1024 * 1024 // 25 MB

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || `item-${Date.now().toString(36)}`
  )
}

async function __naixte_import_post(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json(CSRF_REJECTED, { status: 403 })
  const limit = checkRateLimit(req, 'media:init')
  if (!limit.ok) return rateLimitResponse(limit)
  const user = await getSessionUser(req)
  if (!user) return NextResponse.json({ error: 'Silakan login terlebih dahulu.' }, { status: 401 })

  try {
    const form = await req.formData()
    const file = form.get('file')
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'File wajib dipilih (.pptx, .svg, .png, .jpg, .webp).' }, { status: 400 })
    }
    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: 'Ukuran file maksimal 25 MB.' }, { status: 400 })
    }

    const fileName = file.name || 'upload'
    const ext = fileName.split('.').pop()?.toLowerCase() || ''
    const baseName = fileName.replace(/\.[^.]+$/, '')
    const title = String(form.get('title') || baseName).trim().slice(0, 100) || baseName
    const target = String(form.get('target') || 'template') // 'template' | 'deck' | 'asset'
    const category = String(form.get('category') || 'presentation').trim().toLowerCase()
    const slideRole = String(form.get('slide_role') || 'custom').trim().toLowerCase()
    const rawTags = String(form.get('tags') || '')
    const tags = rawTags
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 15)
    const extractImages = String(form.get('extract_images') || 'true') !== 'false'
    const makeGlobal = isAdminUser(user) && String(form.get('is_global') || 'true') === 'true'
    const ownerId = makeGlobal ? null : user.id

    const buffer = Buffer.from(await file.arrayBuffer())

    // ── Path A: Image / SVG Asset Upload directly to naixte.asset_catalog ──
    if (['svg', 'png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
      if (buffer.length > 4_000_000) {
        return NextResponse.json({ error: 'Ukuran gambar/SVG aset maksimal 4 MB.' }, { status: 400 })
      }
      let mime: string
      let safeBuf: Buffer
      if (ext === 'svg') {
        const sanitized = sanitizePluginSvg(buffer.toString('utf8'))
        if (!sanitized.ok) {
          return NextResponse.json({ error: `SVG ditolak karena konten tidak aman: ${sanitized.error}` }, { status: 400 })
        }
        mime = 'image/svg+xml'
        safeBuf = Buffer.from(sanitized.svg, 'utf8')
      } else {
        const sniffed = sniffImageMime(new Uint8Array(buffer))
        if (!sniffed) {
          return NextResponse.json({ error: 'Isi file bukan gambar raster yang valid (PNG/JPEG/WebP).' }, { status: 415 })
        }
        mime = sniffed
        safeBuf = buffer
      }

      const dataUrl = `data:${mime};base64,${safeBuf.toString('base64')}`
      const assetId = `asset-${slugify(title)}-${Date.now().toString(36)}`
      const assetType = ext === 'svg' ? 'illustration' : 'photo'
      const finalTags = tags.length ? tags : [assetType, 'uploaded']

      await naixteQuery(
        `INSERT INTO naixte.asset_catalog (id, owner_id, asset_type, title, tags, source_ref, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
        [assetId, ownerId, assetType, title, finalTags, dataUrl, JSON.stringify({ fileName, bytes: safeBuf.length })]
      )

      return NextResponse.json({
        ok: true,
        kind: 'asset',
        assetId,
        title,
        assetType,
        tags: finalTags,
        scope: ownerId ? 'private' : 'global',
      })
    }

    // ── Path B: PPTX Extractor (.pptx from Canva / PowerPoint) ──
    if (ext !== 'pptx') {
      return NextResponse.json(
        { error: 'Format tidak didukung. Unggah file .pptx (export Canva/PowerPoint) atau .svg/.png/.jpg/.webp.' },
        { status: 400 }
      )
    }

    const parsed = parsePptxToNaixte(buffer)
    const finalTags = tags.length ? tags : [category, slideRole, 'pptx-import']

    // Optionally index embedded images into naixte.asset_catalog for AI reuse
    let savedAssetCount = 0
    if (extractImages && parsed.extractedAssets.length > 0) {
      for (const asset of parsed.extractedAssets.slice(0, 20)) {
        const assetId = `pptx-${slugify(baseName)}-${slugify(asset.name)}-${Date.now().toString(36)}`
        await naixteQuery(
          `INSERT INTO naixte.asset_catalog (id, owner_id, asset_type, title, tags, source_ref, metadata)
           VALUES ($1, $2, 'photo', $3, $4, $5, $6::jsonb)
           ON CONFLICT (id) DO NOTHING`,
          [
            assetId,
            ownerId,
            `${title} — ${asset.name}`,
            [...finalTags, 'pptx-asset'],
            asset.dataUrl,
            JSON.stringify({ sourcePptx: fileName }),
          ]
        )
        savedAssetCount++
      }
    }

    if (target === 'deck') {
      const created = await db.design.create({
        data: {
          name: title,
          width: parsed.width,
          height: parsed.height,
          pages: parsed.pages as unknown as object,
          source: 'naixte:pptx-import',
          ownerId: user.id,
        },
      })

      const outline = extractDeckOutline(parsed.pages).map((s) => ({
        slide: s.slide,
        pageId: s.pageId,
        title: s.title,
        tables: s.tableCount,
        charts: s.chartCount,
      }))

      await naixteQuery(
        `INSERT INTO naixte.deck_index
          (canvix_design_id, owner_id, title, deck_type, slide_count, width, height, tags, outline_summary, updated_at)
         VALUES ($1, $2, $3, 'presentation', $4, $5, $6, $7, $8::jsonb, NOW())
         ON CONFLICT (canvix_design_id) DO UPDATE SET
          title = EXCLUDED.title,
          slide_count = EXCLUDED.slide_count,
          outline_summary = EXCLUDED.outline_summary,
          updated_at = NOW()`,
        [created.id, user.id, created.name, parsed.pages.length, parsed.width, parsed.height, finalTags, JSON.stringify(outline)]
      )

      return NextResponse.json({
        ok: true,
        kind: 'deck',
        designId: created.id,
        title: created.name,
        url: `/design/${created.id}`,
        summary: parsed.summary,
        savedAssetCount,
      })
    }

    // Default: save as reusable Template in public."Template" + indexed in naixte.slide_templates
    const rawCode = String(form.get('code') || '').trim()
    const slug = `naixte-${slugify(rawCode || title)}-${Date.now().toString(36).slice(-4)}`
    const code = (rawCode || `TPL-${slugify(title)}`)
      .toUpperCase()
      .replace(/[^A-Z0-9-_]/g, '-')
      .slice(0, 40)

    const existingTpl = await naixteQuery<{ owner_id: string | null }>(
      `SELECT owner_id FROM naixte.slide_templates WHERE code = $1 LIMIT 1`,
      [code]
    )
    if (existingTpl.rows.length > 0 && !isAdminUser(user)) {
      const existingOwner = existingTpl.rows[0]?.owner_id ?? null
      if (!existingOwner || existingOwner !== user.id) {
        return NextResponse.json(
          { error: `Kode template "${code}" sudah digunakan oleh template lain.` },
          { status: 403 }
        )
      }
    }

    const fieldsForNaixte = parsed.detectedSlots.slice(0, 24).map((s) => ({
      key: s.key,
      label: s.label,
      example: '',
    }))

    await db.template.create({
      data: {
        slug,
        name: title,
        category: ['social', 'presentation', 'print', 'logo', 'thumbnail'].includes(category) ? category : 'presentation',
        width: parsed.width,
        height: parsed.height,
        pages: parsed.pages as unknown as object,
        accent: '#00C4CC',
        fields: fieldsForNaixte.length ? (fieldsForNaixte as unknown as object) : undefined,
      },
    })

    const tplId = `naixte-${slug}`
    await naixteQuery(
      `INSERT INTO naixte.slide_templates
        (id, owner_id, code, title, slide_role, category, width, height, tags, slot_schema, canvix_template_slug, summary, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, NOW())
       ON CONFLICT (code) DO UPDATE SET
        title = EXCLUDED.title,
        slide_role = EXCLUDED.slide_role,
        category = EXCLUDED.category,
        width = EXCLUDED.width,
        height = EXCLUDED.height,
        tags = EXCLUDED.tags,
        slot_schema = EXCLUDED.slot_schema,
        canvix_template_slug = EXCLUDED.canvix_template_slug,
        summary = EXCLUDED.summary,
        updated_at = NOW()`,
      [
        tplId,
        ownerId,
        code,
        title,
        slideRole,
        category,
        parsed.width,
        parsed.height,
        finalTags,
        JSON.stringify(parsed.detectedSlots),
        slug,
        `${title} (${parsed.summary.slides} slide · ${parsed.width}x${parsed.height} · imported from PPTX)`,
      ]
    )

    return NextResponse.json({
      ok: true,
      kind: 'template',
      templateId: tplId,
      code,
      slug,
      title,
      scope: ownerId ? 'private' : 'global',
      summary: parsed.summary,
      detectedSlots: parsed.detectedSlots,
      savedAssetCount,
    })
  } catch (err) {
    console.error('POST /api/naixte/import-pptx failed:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Gagal mengekstrak file PPTX.' },
      { status: 500 }
    )
  }
}

export const POST = withLogging('POST /api/naixte/import-pptx', __naixte_import_post)
