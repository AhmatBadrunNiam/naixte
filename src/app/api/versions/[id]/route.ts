import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { isSameOrigin, CSRF_REJECTED } from '@/lib/auth/csrf'
import { resolveDesignMeta, NOT_YOUR_DESIGN } from '@/lib/auth/design-guard'
import { withLogging } from '@/lib/observability'

// DELETE /api/versions/[id] — remove one saved version snapshot
async function __naixte_delete(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(req)) return NextResponse.json(CSRF_REJECTED, { status: 403 })
  try {
    const { id } = await params
    const version = await db.designVersion.findUnique({
      where: { id },
      select: { id: true, designId: true },
    })
    if (!version) return NextResponse.json({ error: 'Version not found' }, { status: 404 })

    const access = await resolveDesignMeta(req, version.designId)
    if (access && !access.canEdit) return NextResponse.json(NOT_YOUR_DESIGN, { status: 403 })

    await db.designVersion.deleteMany({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('DELETE /api/versions/[id] failed', error)
    return NextResponse.json({ error: 'Failed to delete version' }, { status: 500 })
  }
}

// v0.12.5 (H7): opt-in request logging wrapper — passthrough
// unless NAIXTE_LOG=requests (see src/lib/observability.ts)
export const DELETE = withLogging('DELETE /api/versions/[id]', __naixte_delete)
