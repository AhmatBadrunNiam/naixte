import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth/session'
import { withLogging } from '@/lib/observability'
import type { PageData } from '@/lib/types'
import { naixteQuery } from '@/naixte/db/pg'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type DbTemplateRow = {
  code: string
  title: string
  category: string
  width: number
  height: number
  canvix_template_slug: string | null
  tags: string[]
  pages: PageData[] | null
  accent: string | null
}

/**
 * GET /api/naixte/templates
 * Surfaces PPTX-imported and AI-saved templates from `naixte.slide_templates` + `public."Template"`
 * directly inside the human editor's TemplatesPanel (NAIXTE Library).
 */
async function __naixte_templates_get(req: NextRequest) {
  const user = await getSessionUser(req)
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().toLowerCase()

  try {
    const res = await naixteQuery<DbTemplateRow>(
      `SELECT st.code,
              st.title,
              st.category,
              st.width,
              st.height,
              st.canvix_template_slug,
              st.tags,
              t.pages,
              t.accent
       FROM naixte.slide_templates st
       INNER JOIN public."Template" t ON t.slug = st.canvix_template_slug
       WHERE (st.owner_id = $1 OR (st.owner_id IS NULL AND (st.code LIKE 'PPTX-%' OR st.code LIKE 'FREE-%' OR st.code LIKE 'USR-%')))
         AND ($2 = '' OR LOWER(st.title) LIKE '%' || $2 || '%' OR LOWER(st.code) LIKE '%' || $2 || '%' OR LOWER(st.category) LIKE '%' || $2 || '%')
       ORDER BY (st.owner_id IS NOT NULL) DESC, st.updated_at DESC
       LIMIT 40`,
      [user.id, q]
    )

    const templates = res.rows
      .filter((r) => Array.isArray(r.pages) && r.pages.length > 0)
      .map((r) => ({
        slug: r.canvix_template_slug || `naixte:${r.code}`,
        code: r.code,
        name: r.title,
        category: r.category || 'presentation',
        width: r.width || 1920,
        height: r.height || 1080,
        accent: r.accent || '#02C0CC',
        tags: r.tags ?? [],
        pages: r.pages as PageData[],
      }))

    return NextResponse.json({ templates })
  } catch (err) {
    console.error('[api/naixte/templates]', err)
    return NextResponse.json({ templates: [] })
  }
}

export const GET = withLogging('GET /api/naixte/templates', __naixte_templates_get)
