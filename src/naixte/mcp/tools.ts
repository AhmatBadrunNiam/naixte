import { db } from '@/lib/db'
import { isAdminUser } from '@/lib/admin/guard'
import { getClientForSlotForUser } from '@/lib/ai/provider'
import { searchStockPhotos, stockPhotoProviders, type StockPhotoProvider } from '@/lib/stock-photo'
import { FONTS } from '@/lib/fonts/catalog'
import { TEMPLATES } from '@/lib/templates'
import { fillTemplateFields } from '@/lib/templates/fields'
import {
  applyMotionPreset,
  clearPageAnimations,
  MOTION_PRESETS,
  pageAnimationDuration,
  sanitizeAnimation,
  sanitizePageTransition,
} from '@/lib/animations'
import {
  createChartElement,
  createFrameElement,
  createGroupElement,
  createImageElement,
  createLineElement,
  createPage,
  createShapeElement,
  createTableElement,
  createTextElement,
  type AnimationSpeed,
  type AnimationTrigger,
  type AnyElement,
  type Background,
  type ChartKind,
  type FrameShape,
  type GradientFill,
  type ImageElement,
  type MotionPresetId,
  type PageData,
  type ShadowConfig,
  type ShapeElement,
  type TableCell,
  type TextEffect,
  type TextElement,
  type TextSpan,
} from '@/lib/types'
import { naixteQuery } from '@/naixte/db/pg'
import { auditBrandCompliance } from '@/naixte/brand-guard'
import { extractPdfBuffer, MAX_PDF_IMPORT_BYTES } from '@/naixte/pdf-import'
import { repairImportedPdfPage } from '@/naixte/pdf-repair'
import { autoFixSlidePage, estimateTextHeight, inspectDeckLayout, type InspectDesignType } from '@/naixte/slide-inspector'
import { assertPublicHost, parseHttpUrl, safeFetch } from '@/lib/mcp/ssrf-guard'
import { formatHlc } from '@/lib/collab/hlc'
import { stampElementDeep, stampPages, stampPagesWithDiff } from '@/lib/collab/merge'
import { reconcileSpans } from '@/lib/rich-text'
import { sanitizePluginSvg } from '@/lib/plugins/sanitize-svg'
import {
  exportDesignHeadlessPptx,
  exportDesignHeadlessSvg,
  inlineServerMediaForPages,
  signExportUrlParams,
} from '@/naixte/headless-export'
import {
  clonePageWithFreshIds,
  extractTemplatePlaceholders,
  fillPagesForRow,
  interpolateTemplateString,
  RESIZE_PRESETS,
  resizeDeckPages,
} from '@/naixte/deck-ops'
import {
  buildFilmGrainOverlayDataUrl,
  cropImageForFrame,
  fetchRemoteImageSafe,
  loadImageSourceBytes,
  probeImageDimensions,
  processImageSharp,
  renderMaskedPhotoPng,
  renderSlideToPng,
  storeBinaryMedia,
} from '@/naixte/media-vision'
import {
  AVAILABLE_BRAND_ICONS,
  buildBrandIconDataUrl,
  buildStickerTextDataUrl,
  recolorSvgDataUrl,
} from '@/naixte/social-icons'
import {
  buildCustomPolygonSvgDataUrl,
  sanitizeInlineSvgToDataUrl,
} from '@/naixte/vector-utils'
import {
  AVAILABLE_DEVICE_MOCKUPS,
  renderDeviceMockupPng,
  type DeviceMockupPreset,
  type Quad2D,
} from '@/naixte/device-mockups'
import {
  buildChipGroupElements,
  buildCircularStampSvgDataUrl,
  buildCurveLineSvgDataUrl,
  buildWatermarkPatternSvgDataUrl,
  type ChipSpecInput,
} from '@/naixte/showcase-widgets'
import {
  buildCertificateFrameElements,
  buildFishboneDiagramElements,
  buildSignatureBlockElements,
  buildSketchCircleSvgDataUrl,
  type CertificateFrameStyle,
  type FishboneCategoryInput,
} from '@/naixte/diagram-cert-widgets'
import {
  buildDiagramElements,
  type DiagramKind,
  type DiagramThemeId,
} from '@/lib/diagrams'
import {
  applyBatchStyleToElement,
  applyDeckFooter,
  applyDeckSlideNumbers,
  applyImageStyle,
  applyShapePowerClip,
  buildQuickInsertElements,
  cloneElementFresh,
  computeFullResCropGeometry,
  computeTidyUpPatches,
  extractDocumentColors,
  extractDocumentFonts,
  filterLayersByQuery,
  findOverlappingLayers,
  findTextInPages,
  isPowerClipShape,
  QUICK_INSERT_ITEMS,
  refreshDeckSlideNumbers,
  removeDeckFooter,
  removeDeckSlideNumbers,
  reorderElementsArray,
  replaceColorInPages,
  replaceFontInPages,
  replaceTextInPages,
  updateGroupChildInElements,
  updatePageMeta,
  type BatchStylePatch,
  type QuickInsertPresetId,
} from '@/lib/canva-power-ops'
import {
  buildExecutiveLineChartElements,
  buildStyledTableElements,
  type ExecutiveLineSeries,
  type ExecutiveReferenceLine,
  type StyledTableRowInput,
} from '@/naixte/executive-widgets'
import {
  buildSemanticSlide,
  DEFAULT_BRAND_PROFILE,
  extractDeckOutline,
  reflowSlidePage,
  rethemeDeckPages,
  type BrandProfile,
  type SlideBuildSpec,
  type SlideLayoutPreset,
} from '@/naixte/slide-engine'

export const NAIXTE_MCP_VERSION = '1.0.0'

export interface NaixteMcpAuth {
  kind: 'operator' | 'user'
  userId: string | null
  username?: string
}

export interface NaixteToolDef {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  handler: (args: Record<string, unknown>, auth: NaixteMcpAuth) => Promise<NaixteToolResult>
}

export type NaixteContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }

export interface NaixteToolResult {
  content: NaixteContentBlock[]
  isError?: boolean
}

function okJson(data: unknown): NaixteToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data) }] }
}

function errText(message: string): NaixteToolResult {
  return { isError: true, content: [{ type: 'text', text: message }] }
}

function shiftElementTree(el: AnyElement, dx: number, dy: number): AnyElement {
  if (dx === 0 && dy === 0) return el
  if (el.type === 'group') {
    return {
      ...el,
      x: el.x + dx,
      y: el.y + dy,
      children: el.children.map((c) => shiftElementTree(c, dx, dy)),
    }
  }
  return { ...el, x: el.x + dx, y: el.y + dy } as AnyElement
}

function shiftGroupChildrenInPlace(el: AnyElement, dx: number, dy: number): void {
  if (el.type !== 'group' || (dx === 0 && dy === 0)) return
  el.children = el.children.map((c) => shiftElementTree(c, dx, dy))
}

async function verifyOwnedFolder(folderId: string, auth: NaixteMcpAuth): Promise<boolean> {
  const folder = await db.folder.findUnique({ where: { id: folderId } })
  if (!folder) return false
  if (auth.kind === 'operator') return true
  if (auth.userId && folder.ownerId === auth.userId) return true
  return false
}

export async function resolveBrandProfile(brandId: string | undefined, userId: string | null): Promise<BrandProfile> {
  if (!brandId) {
    const res = await naixteQuery<{
      id: string
      name: string
      palette: BrandProfile['palette']
      fonts: BrandProfile['fonts']
      default_width: number
      default_height: number
      style_rules: Record<string, unknown>
    }>(
      `SELECT id, name, palette, fonts, default_width, default_height, style_rules
       FROM naixte.brand_profiles
       WHERE owner_id IS NULL OR owner_id = $1
       ORDER BY (owner_id IS NOT NULL) DESC, id ASC
       LIMIT 1`,
      [userId]
    )
    if (res.rows[0]) return res.rows[0]
    return DEFAULT_BRAND_PROFILE
  }

  const res = await naixteQuery<{
    id: string
    name: string
    palette: BrandProfile['palette']
    fonts: BrandProfile['fonts']
    default_width: number
    default_height: number
    style_rules: Record<string, unknown>
  }>(
    `SELECT id, name, palette, fonts, default_width, default_height, style_rules
     FROM naixte.brand_profiles
     WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2)
     LIMIT 1`,
    [brandId, userId]
  )
  return res.rows[0] ?? DEFAULT_BRAND_PROFILE
}

async function syncDeckIndex(
  designId: string,
  ownerId: string | null,
  title: string,
  width: number,
  height: number,
  pages: PageData[],
  brandProfileId: string | null,
  tags: string[] = []
) {
  const outline = extractDeckOutline(pages).map((s) => ({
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
      owner_id = COALESCE(EXCLUDED.owner_id, naixte.deck_index.owner_id),
      title = EXCLUDED.title,
      brand_profile_id = COALESCE(EXCLUDED.brand_profile_id, naixte.deck_index.brand_profile_id),
      slide_count = EXCLUDED.slide_count,
      width = EXCLUDED.width,
      height = EXCLUDED.height,
      tags = CASE WHEN cardinality(EXCLUDED.tags) > 0 THEN EXCLUDED.tags ELSE naixte.deck_index.tags END,
      outline_summary = EXCLUDED.outline_summary,
      updated_at = NOW()`,
    [designId, ownerId, title, brandProfileId, pages.length, width, height, tags, JSON.stringify(outline)]
  )
}

async function logAudit(
  auth: NaixteMcpAuth,
  toolName: string,
  designId: string | null,
  snapshotVersionId: string | null,
  summary: string
) {
  try {
    await naixteQuery(
      `INSERT INTO naixte.mcp_audit_log (actor_kind, user_id, tool_name, design_id, snapshot_version_id, summary)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [auth.kind, auth.userId, toolName, designId, snapshotVersionId, summary.slice(0, 300)]
    )
  } catch {
    // audit log failures should never break tool output
  }
}

const NAIXTE_AGENT_ACTOR = 'naixte-mcp-agent'

let serverHlcLastW = 0
let serverHlcLastC = 0

/**
 * Issue a valid, monotonic, browser-compatible HLC stamp (`00xxxxxxxx:00000:actor`).
 * NEVER uses non-HLC prefixes like `w:...` that would permanently outrank human edits.
 */
export function nextServerHlc(actor = NAIXTE_AGENT_ACTOR): string {
  const now = Date.now()
  if (now > serverHlcLastW) {
    serverHlcLastW = now
    serverHlcLastC = 0
  } else {
    serverHlcLastC += 1
  }
  return formatHlc(serverHlcLastW, serverHlcLastC, actor)
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export interface LivePagesReplaceOptions {
  prevPages?: PageData[]
  width?: number
  height?: number
  rename?: string
  alreadyStamped?: boolean
}

/**
 * Broadcast live slide updates to any open NAIXTE editor browser tab via SSE collab log.
 * Stamps pages with real monotonic HLC (and diff tombstones when prevPages is provided),
 * emits `page:delete` for removed slides and `design:rename` when renamed, and returns
 * the exact stamped PageData[] so callers can persist the identical stamped state to DB.
 */
export async function emitLivePagesReplace(
  designId: string,
  pages: PageData[],
  opts?: LivePagesReplaceOptions
): Promise<PageData[]> {
  const hlc = nextServerHlc()
  const stamped = opts?.alreadyStamped
    ? pages
    : opts?.prevPages
      ? stampPagesWithDiff(opts.prevPages, pages, hlc)
      : stampPages(pages, hlc)

  try {
    if (opts?.prevPages) {
      const nextIds = new Set(stamped.map((p) => p.id))
      for (const prev of opts.prevPages) {
        if (prev?.id && !nextIds.has(prev.id)) {
          await db.designEvent.create({
            data: {
              designId,
              actorId: NAIXTE_AGENT_ACTOR,
              kind: 'page:delete',
              payload: { kind: 'page:delete', pageId: prev.id } as object,
            },
          })
        }
      }
    }
    if (opts?.rename) {
      await db.designEvent.create({
        data: {
          designId,
          actorId: NAIXTE_AGENT_ACTOR,
          kind: 'design:rename',
          payload: { kind: 'design:rename', name: opts.rename } as object,
        },
      })
    }
    await db.designEvent.create({
      data: {
        designId,
        actorId: NAIXTE_AGENT_ACTOR,
        kind: 'pages:replace',
        payload: {
          kind: 'pages:replace',
          pages: stamped,
          ...(typeof opts?.width === 'number' ? { width: opts.width } : {}),
          ...(typeof opts?.height === 'number' ? { height: opts.height } : {}),
        } as object,
      },
    })
  } catch {
    // non-fatal — DB design state is persisted separately
  }
  return stamped
}

/**
 * Streams a live build onto an open canvas step-by-step for small builds (<=3 slides & <=45 elements).
 * Larger multi-slide decks emit a single HLC-stamped `pages:replace` to prevent serverless 504 timeouts.
 * Returns the exact HLC-stamped pages so Postgres and live SSE never diverge.
 */
async function emitLiveProgressiveBuild(
  designId: string,
  oldPages: PageData[],
  newPages: PageData[],
  width: number,
  height: number
): Promise<PageData[]> {
  const totalEls = newPages.reduce((sum, p) => sum + (p.elements?.length ?? 0), 0)
  if (newPages.length > 3 || totalEls > 45) {
    return emitLivePagesReplace(designId, newPages, { prevPages: oldPages, width, height })
  }

  const finalStamped: PageData[] = []
  try {
    // 1. Delete any extra old pages beyond newPages.length
    const nextIds = new Set(newPages.map((p) => p.id))
    for (const old of oldPages) {
      if (old?.id && !nextIds.has(old.id)) {
        await db.designEvent.create({
          data: {
            designId,
            actorId: NAIXTE_AGENT_ACTOR,
            kind: 'page:delete',
            payload: { kind: 'page:delete', pageId: old.id } as object,
          },
        })
      }
    }

    // 2. Clear old elements on reused pages and set new background with valid HLC tombstones
    const clearStamp = nextServerHlc()
    const bgStamp = nextServerHlc()
    const emptyShells: PageData[] = newPages.map((np, idx) => {
      const old = oldPages[idx]
      const tombstones: Record<string, string> = { ...(old?.tombstones ?? {}) }
      for (const el of old?.elements ?? []) {
        tombstones[el.id] = clearStamp
      }
      return {
        ...np,
        elements: [],
        tombstones,
        _pm: bgStamp,
      }
    })

    await db.designEvent.create({
      data: {
        designId,
        actorId: NAIXTE_AGENT_ACTOR,
        kind: 'pages:replace',
        payload: { kind: 'pages:replace', pages: emptyShells, width, height } as object,
      },
    })

    // 3. Stream elements in visible waves on each page (valid HLC stamps, capped cadence)
    for (let pi = 0; pi < newPages.length; pi++) {
      const page = newPages[pi]
      const shell = emptyShells[pi]
      const els = page.elements ?? []
      const chunkSize = els.length > 10 ? 4 : 2
      const stampedEls: AnyElement[] = []
      for (let i = 0; i < els.length; i += chunkSize) {
        await sleep(120)
        const batch = els.slice(i, i + chunkSize).map((el) => stampElementDeep(el, nextServerHlc()))
        stampedEls.push(...batch)
        await db.designEvent.create({
          data: {
            designId,
            actorId: NAIXTE_AGENT_ACTOR,
            kind: 'elements:add',
            payload: { kind: 'elements:add', pageId: page.id, elements: batch } as object,
          },
        })
      }
      const nextTombs = { ...(shell.tombstones ?? {}) }
      for (const se of stampedEls) delete nextTombs[se.id]
      finalStamped.push({
        ...page,
        _pm: shell._pm,
        elements: stampedEls,
        ...(Object.keys(nextTombs).length > 0 ? { tombstones: nextTombs } : {}),
      })
    }
    return finalStamped
  } catch {
    return stampPagesWithDiff(oldPages, newPages, nextServerHlc())
  }
}

export async function getActiveWorksheetForAuth(auth: NaixteMcpAuth) {
  const res =
    auth.kind === 'user' && auth.userId
      ? await naixteQuery<{ user_id: string; design_id: string; design_title: string; slide_count: number; updated_at: string }>(
          `SELECT aw.user_id, aw.design_id, aw.design_title, aw.slide_count, aw.updated_at
           FROM naixte.active_worksheets aw
           JOIN "Design" d ON d.id = aw.design_id AND d."deletedAt" IS NULL
           WHERE aw.user_id = $1
           LIMIT 1`,
          [auth.userId]
        )
      : await naixteQuery<{ user_id: string; design_id: string; design_title: string; slide_count: number; updated_at: string }>(
          `SELECT aw.user_id, aw.design_id, aw.design_title, aw.slide_count, aw.updated_at
           FROM naixte.active_worksheets aw
           JOIN "Design" d ON d.id = aw.design_id AND d."deletedAt" IS NULL
           ORDER BY aw.updated_at DESC
           LIMIT 1`
        )
  return res.rows[0] ?? null
}

async function resolveOwnerIdForCreate(auth: NaixteMcpAuth, ownerUsername?: string): Promise<string | null> {
  if (auth.kind === 'user') return auth.userId
  if (!ownerUsername) return null
  const user = await db.user.findUnique({ where: { username: ownerUsername.trim().toLowerCase() } })
  return user?.id ?? null
}

async function loadOwnedDesign(designId: string, auth: NaixteMcpAuth) {
  const design = await db.design.findUnique({ where: { id: designId } })
  if (!design || design.deletedAt) return null
  if (auth.kind === 'user' && design.ownerId !== auth.userId) return null
  return design
}

async function isCallerAdmin(auth: NaixteMcpAuth): Promise<boolean> {
  if (auth.kind === 'operator') return true
  if (!auth.userId) return false
  const user = await db.user.findUnique({ where: { id: auth.userId }, select: { username: true, role: true } })
  return user ? isAdminUser(user) : false
}

async function materializeSlide(
  spec: SlideBuildSpec,
  brand: BrandProfile,
  slideNum: number,
  totalSlides: number,
  width: number,
  height: number,
  userId: string | null
): Promise<PageData> {
  if (spec.template_code) {
    const tplRes = await naixteQuery<{
      layout_preset: string | null
      canvix_template_slug: string | null
    }>(
      `SELECT layout_preset, canvix_template_slug
       FROM naixte.slide_templates
       WHERE code = $1 AND is_active = TRUE AND (owner_id IS NULL OR owner_id = $2)
       LIMIT 1`,
      [spec.template_code.trim().toUpperCase(), userId]
    )
    const row = tplRes.rows[0]
    if (row) {
      // Increment usage counter asynchronously
      void naixteQuery(`UPDATE naixte.slide_templates SET usage_count = usage_count + 1 WHERE code = $1`, [
        spec.template_code.trim().toUpperCase(),
      ]).catch(() => {})

      if (row.canvix_template_slug) {
        const cvxTpl = await db.template.findUnique({ where: { slug: row.canvix_template_slug } })
        if (cvxTpl && Array.isArray(cvxTpl.pages) && cvxTpl.pages.length > 0) {
          const cloned = JSON.parse(JSON.stringify(cvxTpl.pages)) as PageData[]
          const filled = spec.slots ? fillTemplateFields(cloned, spec.slots) : cloned
          const firstPage = filled[0]
          if (spec.notes) firstPage.notes = spec.notes
          return firstPage
        }
      }
      if (row.layout_preset) {
        return buildSemanticSlide(
          { ...spec, layout: row.layout_preset as SlideLayoutPreset },
          brand,
          slideNum,
          totalSlides,
          width,
          height
        )
      }
    }
  }
  return buildSemanticSlide(spec, brand, slideNum, totalSlides, width, height)
}

export function buildNaixteTools(): NaixteToolDef[] {
  return [
    {
      name: 'naixte_get_active_worksheet',
      description:
        'Returns the exact PPT/design currently open on the user browser canvas (design_id, title, slide count, and compact outline). Call this first when the user asks to work on their currently open page/lembar kerja.',
      inputSchema: {
        type: 'object',
        properties: {
          include_outline: { type: 'boolean', description: 'Include compact slide-by-slide outline (default true)' },
        },
      },
      handler: async (args, auth) => {
        const active = await getActiveWorksheetForAuth(auth)
        if (!active) {
          return okJson({
            active: false,
            message: 'No editor worksheet is currently open. Use naixte_deck_list or naixte_build_deck_batch to create a new deck.',
          })
        }
        const design = await loadOwnedDesign(active.design_id, auth)
        if (!design) {
          return okJson({
            active: false,
            message: 'Last opened worksheet is no longer accessible. Call naixte_deck_list to pick another deck.',
          })
        }
        const pages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        const includeOutline = args.include_outline !== false
        return okJson({
          active: true,
          design_id: design.id,
          title: design.name,
          size: `${design.width}x${design.height}`,
          slideCount: pages.length,
          url: `/design/${design.id}`,
          lastSeenAt: active.updated_at,
          ...(includeOutline ? { outline: extractDeckOutline(pages) } : {}),
        })
      },
    },

    {
      name: 'naixte_catalog_search',
      description:
        'Ultra-compact search across NAIXTE PPT templates (376+ indexed), assets (photos/icons/logos), and brand profiles. Returns compact IDs, codes, roles, and slot schemas — never raw canvas JSON.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Keywords (e.g. "kpi", "table", "timeline", "pitch", "business")' },
          scope: {
            type: 'string',
            enum: ['all', 'templates', 'assets', 'brands'],
            description: 'What catalog to search (default: all)',
          },
          role: {
            type: 'string',
            description: 'Optional slide role filter: cover|agenda|kpi_grid|bullets|two_column|table|chart_bar|timeline|quote|closing|custom',
          },
          category: { type: 'string', description: 'Optional category filter (presentation, social, print, logo, document)' },
          limit: { type: 'number', description: 'Max results per section (1-20, default 8)' },
        },
      },
      handler: async (args, auth) => {
        const q = typeof args.query === 'string' ? args.query.trim() : ''
        const scope = typeof args.scope === 'string' ? args.scope : 'all'
        const role = typeof args.role === 'string' && args.role.trim() ? args.role.trim() : null
        const category = typeof args.category === 'string' && args.category.trim() ? args.category.trim() : null
        const limit = Math.min(20, Math.max(1, Number(args.limit) || 8))

        const out: Record<string, unknown> = {}

        if (scope === 'all' || scope === 'templates') {
          const conditions: string[] = ['is_active = TRUE', '(owner_id IS NULL OR owner_id = $1)']
          const params: unknown[] = [auth.userId]
          if (q) {
            params.push(q)
            conditions.push(`(search_tsv @@ plainto_tsquery('simple', $${params.length}) OR title ILIKE '%' || $${params.length} || '%' OR code ILIKE '%' || $${params.length} || '%')`)
          }
          if (role) {
            params.push(role)
            conditions.push(`slide_role = $${params.length}`)
          }
          if (category) {
            params.push(category)
            conditions.push(`category = $${params.length}`)
          }
          params.push(limit)
          const tplRes = await naixteQuery<{
            code: string
            title: string
            slide_role: string
            category: string
            width: number
            height: number
            layout_preset: string | null
            slot_schema: unknown
            summary: string
          }>(
            `SELECT code, title, slide_role, category, width, height, layout_preset, slot_schema, summary
             FROM naixte.slide_templates
             WHERE ${conditions.join(' AND ')}
             ORDER BY (layout_preset IS NOT NULL) DESC, usage_count DESC, code ASC
             LIMIT $${params.length}`,
            params
          )
          out.templates = tplRes.rows.map((r) => ({
            code: r.code,
            title: r.title,
            role: r.slide_role,
            category: r.category,
            size: `${r.width}x${r.height}`,
            preset: r.layout_preset ?? undefined,
            slots: r.slot_schema,
            summary: r.summary,
          }))
        }

        if (scope === 'all' || scope === 'assets') {
          const conditions: string[] = ['(owner_id IS NULL OR owner_id = $1)']
          const params: unknown[] = [auth.userId]
          if (q) {
            params.push(q)
            conditions.push(`(search_tsv @@ plainto_tsquery('simple', $${params.length}) OR title ILIKE '%' || $${params.length} || '%')`)
          }
          params.push(limit)
          const assetRes = await naixteQuery<{
            id: string
            asset_type: string
            title: string
            tags: string[]
            source_ref: string
          }>(
            `SELECT id, asset_type, title, tags, source_ref
             FROM naixte.asset_catalog
             WHERE ${conditions.join(' AND ')}
             ORDER BY id ASC
             LIMIT $${params.length}`,
            params
          )
          out.assets = assetRes.rows.map((a) => ({
            id: a.id,
            type: a.asset_type,
            title: a.title,
            tags: a.tags,
            url: a.source_ref,
          }))
        }

        if (scope === 'all' || scope === 'brands') {
          const bParams: unknown[] = [auth.userId]
          let bWhere = `(owner_id IS NULL OR owner_id = $1)`
          if (q) {
            bParams.push(`%${q}%`)
            bWhere += ` AND (id ILIKE $${bParams.length} OR name ILIKE $${bParams.length} OR description ILIKE $${bParams.length})`
          }
          bParams.push(limit)
          const brandRes = await naixteQuery<{
            id: string
            name: string
            description: string
            palette: BrandProfile['palette']
            fonts: BrandProfile['fonts']
            default_width: number
            default_height: number
          }>(
            `SELECT id, name, description, palette, fonts, default_width, default_height
             FROM naixte.brand_profiles
             WHERE ${bWhere}
             ORDER BY (owner_id IS NOT NULL) DESC, id ASC
             LIMIT $${bParams.length}`,
            bParams
          )
          out.brands = brandRes.rows.map((b) => ({
            id: b.id,
            name: b.name,
            description: b.description,
            size: `${b.default_width}x${b.default_height}`,
            primary: b.palette.primary,
            bg: b.palette.bg,
            fonts: b.fonts,
          }))
        }

        return okJson(out)
      },
    },

    {
      name: 'naixte_deck_list',
      description:
        'List the account decks/PPTs in ultra-compact format (id, title, slide count, dimensions, updatedAt). Uses minimal tokens even with 100+ decks.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional keyword filter on deck title' },
          limit: { type: 'number', description: 'Max decks to return (1-50, default 20)' },
        },
      },
      handler: async (args, auth) => {
        const q = typeof args.query === 'string' ? args.query.trim() : ''
        const limit = Math.min(50, Math.max(1, Number(args.limit) || 20))

        const params: unknown[] = []
        const conds: string[] = [`"deletedAt" IS NULL`]
        if (auth.kind === 'user') {
          params.push(auth.userId)
          conds.push(`"ownerId" = $${params.length}`)
        }
        if (q) {
          params.push(`%${q}%`)
          conds.push(`name ILIKE $${params.length}`)
        }
        params.push(limit)
        const rows = await db.$queryRawUnsafe<
          { id: string; name: string; width: number; height: number; slide_count: number; updatedAt: Date }[]
        >(
          `SELECT id, name, width, height,
                  CASE WHEN jsonb_typeof(pages::jsonb) = 'array' THEN jsonb_array_length(pages::jsonb) ELSE 0 END::int AS slide_count,
                  "updatedAt"
           FROM "Design"
           WHERE ${conds.join(' AND ')}
           ORDER BY "updatedAt" DESC
           LIMIT $${params.length}`,
          ...params
        )

        return okJson({
          count: rows.length,
          decks: rows.map((d) => ({
            id: d.id,
            title: d.name,
            slides: Number(d.slide_count) || 0,
            size: `${d.width}x${d.height}`,
            url: `/design/${d.id}`,
            updatedAt: new Date(d.updatedAt).toISOString(),
          })),
        })
      },
    },

    {
      name: 'naixte_deck_outline',
      description:
        'Read a deck semantic outline (slide numbers, titles, text slots + element IDs, table/chart counts, speaker notes) without bulky Konva coordinates. Ideal before patching slides.',
      inputSchema: {
        type: 'object',
        required: ['design_id'],
        properties: {
          design_id: { type: 'string', description: 'Target NAIXTE design ID' },
        },
      },
      handler: async (args, auth) => {
        const designId = typeof args.design_id === 'string' ? args.design_id.trim() : ''
        if (!designId) return errText('design_id is required')

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const pages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        const versions = await db.designVersion.findMany({
          where: { designId },
          orderBy: { createdAt: 'desc' },
          take: 5,
          select: { id: true, label: true, createdAt: true },
        })

        return okJson({
          id: design.id,
          title: design.name,
          size: `${design.width}x${design.height}`,
          slideCount: pages.length,
          outline: extractDeckOutline(pages),
          recentSnapshots: versions.map((v) => ({
            versionId: v.id,
            label: v.label,
            at: v.createdAt.toISOString(),
          })),
        })
      },
    },

    {
      name: 'naixte_brand_upsert',
      description:
        'Create or update a structured Brand Profile in naixte.brand_profiles (palette, fonts, default size, formatting rules) for instant reuse across decks.',
      inputSchema: {
        type: 'object',
        required: ['id', 'name', 'palette', 'fonts'],
        properties: {
          id: { type: 'string', description: 'Slug ID (e.g. "hjmb-corporate")' },
          name: { type: 'string' },
          description: { type: 'string' },
          palette: {
            type: 'object',
            properties: {
              bg: { type: 'string' },
              surface: { type: 'string' },
              primary: { type: 'string' },
              secondary: { type: 'string' },
              accent: { type: 'string' },
              text: { type: 'string' },
              muted: { type: 'string' },
              border: { type: 'string' },
            },
          },
          fonts: {
            type: 'object',
            properties: {
              heading: { type: 'string' },
              body: { type: 'string' },
              mono: { type: 'string' },
            },
          },
          default_width: { type: 'number' },
          default_height: { type: 'number' },
          style_rules: { type: 'object' },
        },
      },
      handler: async (args, auth) => {
        const id = String(args.id ?? '').trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-')
        const name = String(args.name ?? '').trim()
        if (!id || !name) return errText('id and name are required')

        const palette = { ...DEFAULT_BRAND_PROFILE.palette, ...((args.palette as Record<string, string>) ?? {}) }
        const fonts = { ...DEFAULT_BRAND_PROFILE.fonts, ...((args.fonts as Record<string, string>) ?? {}) }
        const w = Number(args.default_width) || 1920
        const h = Number(args.default_height) || 1080
        const description = typeof args.description === 'string' ? args.description : ''
        const styleRules = (args.style_rules as Record<string, unknown>) ?? {}

        // Multi-tenant ownership guard: regular users cannot overwrite global or foreign brands
        const existingBrand = await naixteQuery<{ owner_id: string | null }>(
          `SELECT owner_id FROM naixte.brand_profiles WHERE id = $1 LIMIT 1`,
          [id]
        )
        const admin = await isCallerAdmin(auth)
        if (existingBrand.rows[0]) {
          const rowOwner = existingBrand.rows[0].owner_id
          if (!admin && (rowOwner === null || rowOwner !== auth.userId)) {
            return errText(`Forbidden: brand "${id}" belongs to global catalog or another account. Pick a unique personal brand ID.`)
          }
        }
        const targetOwner = admin && existingBrand.rows[0]?.owner_id === null ? null : auth.userId

        await naixteQuery(
          `INSERT INTO naixte.brand_profiles (id, owner_id, name, description, palette, fonts, default_width, default_height, style_rules, updated_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9::jsonb, NOW())
           ON CONFLICT (id) DO UPDATE SET
             name = EXCLUDED.name,
             description = EXCLUDED.description,
             palette = EXCLUDED.palette,
             fonts = EXCLUDED.fonts,
             default_width = EXCLUDED.default_width,
             default_height = EXCLUDED.default_height,
             style_rules = EXCLUDED.style_rules,
             updated_at = NOW()`,
          [id, targetOwner, name, description, JSON.stringify(palette), JSON.stringify(fonts), w, h, JSON.stringify(styleRules)]
        )

        await logAudit(auth, 'naixte_brand_upsert', null, null, `Upserted brand ${id}`)
        return okJson({ ok: true, id, name, size: `${w}x${h}` })
      },
    },

    {
      name: 'naixte_template_register',
      description:
        'Register or update a structured template entry in naixte.slide_templates (code, role, tags, slot_schema, layout_preset or canvix_template_slug) so AI & users can find it cleanly.',
      inputSchema: {
        type: 'object',
        required: ['code', 'title', 'slide_role'],
        properties: {
          code: { type: 'string', description: 'Unique short code e.g. PPT-FIN-WATERFALL' },
          title: { type: 'string' },
          slide_role: { type: 'string' },
          category: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } },
          slot_schema: { type: 'array', items: { type: 'object' } },
          layout_preset: { type: 'string' },
          canvix_template_slug: { type: 'string' },
          summary: { type: 'string' },
        },
      },
      handler: async (args, auth) => {
        const code = String(args.code ?? '').trim().toUpperCase().replace(/[^A-Z0-9-_]/g, '-')
        const title = String(args.title ?? '').trim()
        const role = String(args.slide_role ?? 'custom').trim().toLowerCase()
        if (!code || !title) return errText('code and title are required')

        const id = `naixte-${code.toLowerCase()}`
        const category = typeof args.category === 'string' ? args.category : 'presentation'
        const tags = Array.isArray(args.tags) ? args.tags.map((t) => String(t).trim()).filter(Boolean) : []
        const slotSchema = Array.isArray(args.slot_schema) ? args.slot_schema : []
        const layoutPreset = typeof args.layout_preset === 'string' ? args.layout_preset : null
        const slug = typeof args.canvix_template_slug === 'string' ? args.canvix_template_slug : null
        const summary = typeof args.summary === 'string' ? args.summary : title

        // Multi-tenant ownership guard: regular users can only register/update their own private templates
        const existingTpl = await naixteQuery<{ owner_id: string | null }>(
          `SELECT owner_id FROM naixte.slide_templates WHERE code = $1 LIMIT 1`,
          [code]
        )
        const admin = await isCallerAdmin(auth)
        if (existingTpl.rows[0]) {
          const rowOwner = existingTpl.rows[0].owner_id
          if (!admin && (rowOwner === null || rowOwner !== auth.userId)) {
            return errText(`Forbidden: template code "${code}" belongs to global catalog or another account. Choose a unique code.`)
          }
        }
        const targetOwner = admin && !args.private ? null : auth.userId

        await naixteQuery(
          `INSERT INTO naixte.slide_templates
            (id, owner_id, code, title, slide_role, category, tags, slot_schema, layout_preset, canvix_template_slug, summary, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, NOW())
           ON CONFLICT (code) DO UPDATE SET
            title = EXCLUDED.title,
            slide_role = EXCLUDED.slide_role,
            category = EXCLUDED.category,
            tags = EXCLUDED.tags,
            slot_schema = EXCLUDED.slot_schema,
            layout_preset = EXCLUDED.layout_preset,
            canvix_template_slug = EXCLUDED.canvix_template_slug,
            summary = EXCLUDED.summary,
            updated_at = NOW()`,
          [id, targetOwner, code, title, role, category, tags, JSON.stringify(slotSchema), layoutPreset, slug, summary]
        )

        await logAudit(auth, 'naixte_template_register', null, null, `Registered template ${code}`)
        return okJson({ ok: true, id, code, title, role })
      },
    },

    {
      name: 'naixte_build_deck_batch',
      description:
        'Build an entire multi-slide PPT deck (1-30 slides) in ONE single tool call from compact semantic JSON. Server handles coordinates, typography, brand colors, native tables/charts, version snapshot, and live sync. Exports directly to PPTX/PDF in NAIXTE.',
      inputSchema: {
        type: 'object',
        required: ['title', 'slides'],
        properties: {
          title: { type: 'string', description: 'Deck title' },
          target_design_id: {
            type: 'string',
            description:
              'Optional existing design_id (e.g. from naixte_get_active_worksheet) to replace LIVE on the user open canvas with an auto rollback snapshot instead of creating a separate deck.',
          },
          brand_id: {
            type: 'string',
            description: 'Brand profile ID (e.g. naixte-executive-dark, naixte-boardroom-light, naixte-modern-teal)',
          },
          owner_username: {
            type: 'string',
            description: 'Optional account username to assign ownership (operator token only)',
          },
          tags: { type: 'array', items: { type: 'string' } },
          width: { type: 'number', description: 'Canvas width px (default 1920)' },
          height: { type: 'number', description: 'Canvas height px (default 1080)' },
          motion_preset: {
            type: 'string',
            enum: ['keynote-minimal', 'executive-crisp', 'kinetic-launch', 'editorial-glide', 'data-story', 'playful-spring'],
            description: 'Optional 1-shot motion choreography preset applied to every slide (with KPI count-up, stagger & transitions).',
          },
          motion_speed: { type: 'string', enum: ['slow', 'medium', 'fast'], description: 'Optional motion speed (default medium)' },
          slides: {
            type: 'array',
            description: 'Ordered array of 1-30 slide specs',
            items: {
              type: 'object',
              properties: {
                template_code: { type: 'string', description: 'Optional code from naixte_catalog_search (e.g. PPT-KPI-01)' },
                layout: {
                  type: 'string',
                  enum: [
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
                  ],
                },
                kicker: { type: 'string' },
                title: { type: 'string' },
                subtitle: { type: 'string' },
                meta: { type: 'string' },
                takeaway: { type: 'string' },
                bullets: { type: 'array', items: { type: 'string' } },
                kpis: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      value: { type: 'string' },
                      delta: { type: 'string' },
                      note: { type: 'string' },
                      icon: { type: 'string', description: 'Optional Lucide icon id (e.g. trending-up, wallet, rocket)' },
                    },
                  },
                },
                cards: {
                  type: 'array',
                  description: 'For bento_grid layout (4-6 icon cards)',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      detail: { type: 'string' },
                      icon: { type: 'string' },
                      badge: { type: 'string' },
                    },
                  },
                },
                columns: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      heading: { type: 'string' },
                      badge: { type: 'string' },
                      icon: { type: 'string' },
                      bullets: { type: 'array', items: { type: 'string' } },
                    },
                  },
                },
                table: {
                  type: 'object',
                  properties: {
                    headers: { type: 'array', items: { type: 'string' } },
                    rows: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
                  },
                },
                chart: {
                  type: 'object',
                  properties: {
                    kind: { type: 'string', enum: ['bar', 'line', 'donut', 'scatter'] },
                    labels: { type: 'array', items: { type: 'string' } },
                    series: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          name: { type: 'string' },
                          values: { type: 'array', items: { type: 'number' } },
                          color: { type: 'string' },
                        },
                      },
                    },
                  },
                },
                waterfall: {
                  type: 'array',
                  description: 'For waterfall_bridge layout: financial bridge steps',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      value: { type: 'number' },
                      kind: { type: 'string', enum: ['start', 'delta', 'total'] },
                      display: { type: 'string' },
                    },
                  },
                },
                radar: {
                  type: 'object',
                  description: 'For radar_chart layout: multi-axis executive spider chart',
                  properties: {
                    axes: { type: 'array', items: { type: 'string' } },
                    max: { type: 'number' },
                    series: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          name: { type: 'string' },
                          values: { type: 'array', items: { type: 'number' } },
                          color: { type: 'string' },
                        },
                      },
                    },
                  },
                },
                steps: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      period: { type: 'string' },
                      title: { type: 'string' },
                      detail: { type: 'string' },
                    },
                  },
                },
                image_url: { type: 'string' },
                notes: { type: 'string' },
                slots: { type: 'object' },
              },
            },
          },
        },
      },
      handler: async (args, auth) => {
        const title = String(args.title ?? '').trim()
        const rawSlides = Array.isArray(args.slides) ? (args.slides as SlideBuildSpec[]) : []
        if (!title) return errText('title is required')
        if (rawSlides.length === 0 || rawSlides.length > 30) {
          return errText('slides must contain between 1 and 30 slides')
        }

        const brand = await resolveBrandProfile(
          typeof args.brand_id === 'string' ? args.brand_id : undefined,
          auth.userId
        )
        const width = Number(args.width) || brand.default_width || 1920
        const height = Number(args.height) || brand.default_height || 1080
        const ownerId = await resolveOwnerIdForCreate(
          auth,
          typeof args.owner_username === 'string' ? args.owner_username : undefined
        )
        const tags = Array.isArray(args.tags) ? args.tags.map((t) => String(t).trim()).filter(Boolean) : ['ppt', 'naixte-mcp']

        const batchPreset = MOTION_PRESETS.some((m) => m.id === args.motion_preset)
          ? (args.motion_preset as MotionPresetId)
          : null
        const batchSpeed: AnimationSpeed =
          args.motion_speed === 'slow' || args.motion_speed === 'fast' ? args.motion_speed : 'medium'

        const pages: PageData[] = []
        for (let i = 0; i < rawSlides.length; i++) {
          let page = await materializeSlide(rawSlides[i], brand, i + 1, rawSlides.length, width, height, auth.userId)
          if (batchPreset) page = applyMotionPreset(page, batchPreset, width, height, { speed: batchSpeed })
          pages.push(page)
        }

        const targetDesignId = typeof args.target_design_id === 'string' ? args.target_design_id.trim() : ''
        if (targetDesignId) {
          const existing = await loadOwnedDesign(targetDesignId, auth)
          if (!existing) return errText(`Target worksheet not found or access denied: ${targetDesignId}`)

          const oldPages = (Array.isArray(existing.pages) ? existing.pages : []) as unknown as PageData[]

          // Reuse existing page IDs so NAIXTE HLC mergePages updates in place instead of appending duplicate pages
          const alignedPages: PageData[] = pages.map((p, idx) => {
            const existingPage = oldPages[idx]
            return existingPage ? { ...p, id: existingPage.id } : p
          })

          const preSnap = await db.designVersion.create({
            data: {
              designId: existing.id,
              label: `Pre-AI Batch (${new Date().toISOString().slice(0, 16)})`,
              name: existing.name,
              width: existing.width,
              height: existing.height,
              pages: oldPages as unknown as object,
            },
          })

          const stampedPages = await emitLiveProgressiveBuild(existing.id, oldPages, alignedPages, width, height)
          await db.design.update({
            where: { id: existing.id },
            data: {
              name: title,
              width,
              height,
              pages: stampedPages as unknown as object,
            },
          })

          await syncDeckIndex(existing.id, existing.ownerId, title, width, height, stampedPages, brand.id, tags)
          await logAudit(auth, 'naixte_build_deck_batch', existing.id, preSnap.id, `Live-updated ${alignedPages.length} slides on "${title}"`)

          return okJson({
            ok: true,
            mode: 'live_worksheet_updated',
            design_id: existing.id,
            title,
            slides: alignedPages.length,
            brand: brand.id,
            size: `${width}x${height}`,
            rollback_version_id: preSnap.id,
            url: `/design/${existing.id}`,
          })
        }

        const created = await db.design.create({
          data: {
            name: title,
            width,
            height,
            pages: pages as unknown as object,
            source: 'naixte-mcp:batch',
            ownerId,
          },
        })

        const snap = await db.designVersion.create({
          data: {
            designId: created.id,
            label: 'Initial AI Build (NAIXTE MCP)',
            name: created.name,
            width: created.width,
            height: created.height,
            pages: pages as unknown as object,
          },
        })

        await emitLivePagesReplace(created.id, pages)
        await syncDeckIndex(created.id, ownerId, created.name, width, height, pages, brand.id, tags)
        await logAudit(auth, 'naixte_build_deck_batch', created.id, snap.id, `Built ${pages.length}-slide deck "${title}"`)

        return okJson({
          ok: true,
          mode: 'created_new_deck',
          design_id: created.id,
          title: created.name,
          slides: pages.length,
          brand: brand.id,
          size: `${width}x${height}`,
          snapshot_version_id: snap.id,
          url: `/design/${created.id}`,
        })
      },
    },

    {
      name: 'naixte_patch_slides',
      description:
        'Apply targeted semantic or element-level edits to an existing deck (replace text, set speaker notes, append/delete slides, rename, or move/resize/restyle/delete/reorder a single element by element_id). Automatically saves a pre-edit rollback snapshot. Omit design_id to patch the active worksheet.',
      inputSchema: {
        type: 'object',
        required: ['operations'],
        properties: {
          design_id: { type: 'string', description: 'Optional; defaults to active worksheet in browser' },
          brand_id: { type: 'string', description: 'Optional brand ID used when appending new slides' },
          operations: {
            type: 'array',
            items: {
              type: 'object',
              required: ['op'],
              properties: {
                op: {
                  type: 'string',
                  enum: [
                    'replace_text',
                    'set_notes',
                    'append_slide',
                    'delete_slide',
                    'rename_deck',
                    'update_element',
                    'delete_element',
                    'reorder_element',
                    'add_element',
                    'update_table_cell',
                  ],
                },
                slide: { type: 'number', description: '1-based slide index (alias: slide_number)' },
                slide_number: { type: 'number', description: '1-based slide index alias for slide' },
                element_id: { type: 'string', description: 'Target element id from naixte_deck_outline' },
                element_name: { type: 'string', description: 'Target element name (e.g. "tagline-script")' },
                slot: { type: 'string', description: 'Target slot or element name e.g. slot:title (alternative to element_id)' },
                text: { type: 'string' },
                notes: { type: 'string' },
                title: { type: 'string' },
                slide_spec: { type: 'object', description: 'SlideBuildSpec for append_slide' },
                element: {
                  type: 'object',
                  description:
                    'For add_element: { type: "text"|"rect"|"ellipse"|"line"|"image"|"table"|"chart", x, y, width, height, text?, fill?, stroke?, strokeWidth?, cornerRadius?, fontFamily?, fontSize?, bold?, align?, src?, name?, header?, rows?, cols?, kind?, labels?, series? }',
                },
                row: { type: 'number', description: 'For update_table_cell: 0-based row index' },
                col: { type: 'number', description: 'For update_table_cell: 0-based column index' },
                cell_index: { type: 'number', description: 'For update_table_cell: flat 0-based cell index (alternative to row/col)' },
                patch: {
                  type: 'object',
                  description:
                    'For update_element (alias: props): { x?, y?, width?, height?, rotation?, opacity?, visible?, fill?, fillGradient?, stroke?, strokeWidth?, cornerRadius?, shadow?, fontFamily?, fontSize?, bold?, italic?, align?, lineHeight?, letterSpacing?, autoFit?, text?, cells? }',
                },
                props: { type: 'object', description: 'Alias for patch in update_element' },
                direction: {
                  type: 'string',
                  enum: ['bring_to_front', 'send_to_back', 'move_up', 'move_down'],
                  description: 'For reorder_element z-index change',
                },
              },
            },
          },
        },
      },
      handler: async (args, auth) => {
        let designId = typeof args.design_id === 'string' ? args.design_id.trim() : ''
        if (!designId) {
          const active = await getActiveWorksheetForAuth(auth)
          if (active?.design_id) designId = active.design_id
        }
        const ops = Array.isArray(args.operations) ? (args.operations as Record<string, unknown>[]) : []
        if (!designId || ops.length === 0) return errText('design_id (or active worksheet) and non-empty operations[] are required')

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const prevPages = JSON.parse(JSON.stringify(Array.isArray(design.pages) ? design.pages : [])) as PageData[]
        const currentPages = JSON.parse(JSON.stringify(prevPages)) as PageData[]

        let nextName = design.name
        const explicitBrandId = typeof args.brand_id === 'string' && args.brand_id.trim() ? args.brand_id.trim() : undefined
        const brand = await resolveBrandProfile(explicitBrandId, auth.userId)
        let applied = 0
        let slidesTopologyChanged = false
        const addedElementIds: string[] = []
        const warnings: string[] = []

        const resolveSlideIndex = (op: Record<string, unknown>): number => {
          const raw = op.slide ?? op.slide_number
          const n = Number(raw)
          return Number.isFinite(n) ? n - 1 : -1
        }
        const matchTarget = (e: AnyElement, op: Record<string, unknown>): boolean => {
          const byId = typeof op.element_id === 'string' && op.element_id.trim() !== '' && e.id === op.element_id.trim()
          const targetName =
            (typeof op.element_name === 'string' && op.element_name.trim()) ||
            (typeof op.slot === 'string' && op.slot.trim()) ||
            ''
          const byName = targetName !== '' && e.name === targetName
          return byId || byName
        }
        const findElementDeep = (els: AnyElement[], op: Record<string, unknown>): AnyElement | undefined => {
          for (const e of els) {
            if (matchTarget(e, op)) return e
            if (e.type === 'group' && Array.isArray(e.children)) {
              const found = findElementDeep(e.children, op)
              if (found) return found
            }
          }
          return undefined
        }
        const deleteElementDeep = (els: AnyElement[], op: Record<string, unknown>): boolean => {
          const idx = els.findIndex((e) => matchTarget(e, op))
          if (idx >= 0) {
            els.splice(idx, 1)
            return true
          }
          for (const e of els) {
            if (e.type === 'group' && Array.isArray(e.children) && deleteElementDeep(e.children, op)) {
              return true
            }
          }
          return false
        }
        const reorderElementDeep = (els: AnyElement[], op: Record<string, unknown>, dir: string): boolean => {
          const idx = els.findIndex((e) => matchTarget(e, op))
          if (idx >= 0) {
            const [item] = els.splice(idx, 1)
            if (dir === 'bring_to_front') els.push(item)
            else if (dir === 'send_to_back') els.unshift(item)
            else if (dir === 'move_up') els.splice(Math.min(els.length, idx + 1), 0, item)
            else if (dir === 'move_down') els.splice(Math.max(0, idx - 1), 0, item)
            else els.splice(idx, 0, item)
            return true
          }
          for (const e of els) {
            if (e.type === 'group' && Array.isArray(e.children) && reorderElementDeep(e.children, op, dir)) {
              return true
            }
          }
          return false
        }

        for (let oi = 0; oi < ops.length; oi++) {
          const op = ops[oi]
          const kind = String(op.op ?? '')
          if (kind === 'rename_deck' && typeof op.title === 'string' && op.title.trim()) {
            nextName = op.title.trim()
            applied++
          } else if (kind === 'replace_text' && typeof op.text === 'string') {
            const slideIdx = resolveSlideIndex(op)
            const page = currentPages[slideIdx]
            if (!page) {
              warnings.push(`op[${oi}] replace_text: slide ${String(op.slide ?? op.slide_number ?? '?')} not found`)
              continue
            }
            const el = findElementDeep(page.elements, op)
            if (el && el.type === 'text') {
              const te = el as TextElement
              if (Array.isArray(te.spans) && te.spans.length) {
                te.spans = reconcileSpans(te.spans, te.text, op.text) ?? undefined
              }
              te.text = op.text
              applied++
            } else if (el && (el.type === 'rect' || el.type === 'ellipse' || el.type === 'triangle' || el.type === 'star' || el.type === 'polygon' || el.type === 'path')) {
              ;(el as ShapeElement).text = op.text
              applied++
            } else {
              warnings.push(`op[${oi}] replace_text: text/shape element "${String(op.element_id || op.element_name || op.slot || '?')}" not found on slide ${slideIdx + 1}`)
            }
          } else if (kind === 'set_notes' && typeof op.notes === 'string') {
            const slideIdx = resolveSlideIndex(op)
            const page = currentPages[slideIdx]
            if (page) {
              page.notes = op.notes
              applied++
            } else {
              warnings.push(`op[${oi}] set_notes: slide ${String(op.slide ?? op.slide_number ?? '?')} not found`)
            }
          } else if (kind === 'append_slide' && op.slide_spec && typeof op.slide_spec === 'object') {
            const page = await materializeSlide(
              op.slide_spec as SlideBuildSpec,
              brand,
              currentPages.length + 1,
              currentPages.length + 1,
              design.width,
              design.height,
              auth.userId
            )
            currentPages.push(page)
            slidesTopologyChanged = true
            applied++
          } else if (kind === 'delete_slide') {
            const slideIdx = resolveSlideIndex(op)
            if (currentPages.length > 1 && slideIdx >= 0 && slideIdx < currentPages.length) {
              currentPages.splice(slideIdx, 1)
              slidesTopologyChanged = true
              applied++
            } else {
              warnings.push(`op[${oi}] delete_slide: slide ${slideIdx + 1} invalid or last remaining slide`)
            }
          } else if (kind === 'update_table_cell') {
            const slideIdx = resolveSlideIndex(op)
            const page = currentPages[slideIdx]
            if (!page) {
              warnings.push(`op[${oi}] update_table_cell: slide ${String(op.slide ?? op.slide_number ?? '?')} not found`)
              continue
            }
            const el = findElementDeep(page.elements, op)
            if (!el || el.type !== 'table') {
              warnings.push(`op[${oi}] update_table_cell: table "${String(op.element_id || op.element_name || '?')}" not found on slide ${slideIdx + 1}`)
              continue
            }
            const idx =
              typeof op.cell_index === 'number' && Number.isFinite(op.cell_index)
                ? Math.floor(op.cell_index)
                : typeof op.row === 'number' && typeof op.col === 'number' && Number.isFinite(op.row) && Number.isFinite(op.col)
                  ? Math.floor(op.row) * el.cols + Math.floor(op.col)
                  : -1
            if (idx < 0 || idx >= el.cells.length) {
              warnings.push(`op[${oi}] update_table_cell: cell index ${idx} out of range (0..${el.cells.length - 1})`)
              continue
            }
            const cell = { ...(el.cells[idx] ?? { text: '' }) }
            if (typeof op.text === 'string') cell.text = op.text
            const patchObj = (op.patch && typeof op.patch === 'object' ? op.patch : null) as Record<string, unknown> | null
            if (patchObj) {
              if (typeof patchObj.text === 'string') cell.text = patchObj.text
              if (typeof patchObj.fill === 'string') cell.fill = patchObj.fill
              if (typeof patchObj.bold === 'boolean') cell.bold = patchObj.bold
            }
            el.cells[idx] = cell
            applied++
          } else if (kind === 'add_element') {
            const slideIdx = resolveSlideIndex(op)
            const page = currentPages[slideIdx]
            const spec = (op.element && typeof op.element === 'object' ? op.element : null) as Record<string, unknown> | null
            if (!page || !spec) {
              warnings.push(`op[${oi}] add_element: valid slide and element object required`)
              continue
            }
            const et = String(spec.type ?? 'text').toLowerCase()
            const ex = typeof spec.x === 'number' && Number.isFinite(spec.x) ? spec.x : Math.round(design.width * 0.1)
            const ey = typeof spec.y === 'number' && Number.isFinite(spec.y) ? spec.y : Math.round(design.height * 0.15)
            const ew = typeof spec.width === 'number' && Number.isFinite(spec.width) && spec.width >= 4 ? spec.width : 360
            const eh = typeof spec.height === 'number' && Number.isFinite(spec.height) && spec.height >= 0 ? spec.height : 120
            const ename = typeof spec.name === 'string' && spec.name.trim() ? spec.name.trim().slice(0, 80) : undefined
            let createdEl: AnyElement | null = null
            if (et === 'text') {
              createdEl = createTextElement({
                x: ex,
                y: ey,
                width: ew,
                height: eh,
                text: String(spec.text ?? 'New text'),
                fontFamily: typeof spec.fontFamily === 'string' && spec.fontFamily.trim() ? spec.fontFamily.trim() : brand.fonts.body,
                fontSize: typeof spec.fontSize === 'number' && Number.isFinite(spec.fontSize) ? Math.max(8, Math.min(300, spec.fontSize)) : 28,
                bold: Boolean(spec.bold),
                italic: Boolean(spec.italic),
                fill: typeof spec.fill === 'string' ? spec.fill : brand.palette.text,
                align: spec.align === 'center' || spec.align === 'right' || spec.align === 'justify' ? spec.align : 'left',
                ...(ename ? { name: ename } : {}),
              })
            } else if (et === 'rect' || et === 'ellipse' || et === 'triangle' || et === 'star' || et === 'polygon') {
              createdEl = createShapeElement(et, {
                x: ex,
                y: ey,
                width: ew,
                height: Math.max(4, eh),
                fill: typeof spec.fill === 'string' ? spec.fill : brand.palette.primary,
                stroke: typeof spec.stroke === 'string' ? spec.stroke : 'transparent',
                strokeWidth: typeof spec.strokeWidth === 'number' && Number.isFinite(spec.strokeWidth) ? Math.max(0, spec.strokeWidth) : 0,
                ...(typeof spec.cornerRadius === 'number' && Number.isFinite(spec.cornerRadius) ? { cornerRadius: Math.max(0, spec.cornerRadius) } : {}),
                ...(typeof spec.text === 'string' ? { text: spec.text } : {}),
                ...(ename ? { name: ename } : {}),
              })
            } else if (et === 'line') {
              createdEl = createLineElement({
                x: ex,
                y: ey,
                width: ew,
                height: 0,
                stroke: typeof spec.stroke === 'string' ? spec.stroke : brand.palette.primary,
                strokeWidth: typeof spec.strokeWidth === 'number' && Number.isFinite(spec.strokeWidth) ? Math.max(1, spec.strokeWidth) : 4,
                dashed: Boolean(spec.dashed),
                arrowStart: Boolean(spec.arrowStart),
                arrowEnd: Boolean(spec.arrowEnd),
                ...(ename ? { name: ename } : {}),
              })
            } else if (et === 'image' && typeof spec.src === 'string' && spec.src.trim()) {
              const s = spec.src.trim()
              const okSrc =
                /^\/api\/media\/[a-zA-Z0-9_-]{1,64}$/.test(s) ||
                /^\/photos\/[a-zA-Z0-9._/-]+$/.test(s) ||
                (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(s) && s.length <= 8 * 1024 * 1024)
              if (!okSrc) {
                warnings.push(`op[${oi}] add_element image: src must be /api/media/<id>, /photos/..., or raster data URL`)
                continue
              }
              createdEl = createImageElement(s, Math.round(ew), Math.max(16, Math.round(eh)), {
                x: ex,
                y: ey,
                width: ew,
                height: Math.max(16, eh),
                ...(ename ? { name: ename } : {}),
              })
            } else if (et === 'table') {
              const header = Array.isArray(spec.header) ? spec.header.map((c) => String(c).slice(0, 80)).slice(0, 10) : ['Column 1', 'Column 2', 'Column 3']
              const cols = Math.max(1, header.length)
              const rows = typeof spec.rows === 'number' && Number.isFinite(spec.rows) ? Math.max(2, Math.min(20, Math.round(spec.rows))) : 4
              createdEl = createTableElement({
                x: ex,
                y: ey,
                width: ew,
                rows,
                cols,
                header,
                ...(ename ? { name: ename } : {}),
              })
            } else if (et === 'chart') {
              const cKind: ChartKind =
                spec.kind === 'line' || spec.kind === 'donut' || spec.kind === 'scatter' ? spec.kind : 'bar'
              createdEl = createChartElement(cKind, {
                x: ex,
                y: ey,
                width: ew,
                height: Math.max(160, eh),
                ...(Array.isArray(spec.labels) ? { labels: spec.labels.map(String) } : {}),
                ...(Array.isArray(spec.series)
                  ? {
                      series: (spec.series as Record<string, unknown>[]).map((sr, si) => ({
                        name: String(sr.name ?? `Series ${si + 1}`),
                        color: typeof sr.color === 'string' ? sr.color : brand.palette.primary,
                        values: Array.isArray(sr.values) ? sr.values.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0)) : [10, 20, 30],
                      })),
                    }
                  : {}),
                ...(ename ? { name: ename } : {}),
              })
            }
            if (createdEl) {
              page.elements.push(createdEl)
              addedElementIds.push(createdEl.id)
              applied++
            } else {
              warnings.push(`op[${oi}] add_element: unsupported element type "${et}"`)
            }
          } else if (kind === 'update_element') {
            const patchObj =
              (op.patch && typeof op.patch === 'object' ? op.patch : null) ||
              (op.props && typeof op.props === 'object' ? op.props : null)
            if (!patchObj) {
              warnings.push(`op[${oi}] update_element: missing patch (or props) object`)
              continue
            }
            const slideIdx = resolveSlideIndex(op)
            const page = currentPages[slideIdx]
            if (!page) {
              warnings.push(`op[${oi}] update_element: slide ${String(op.slide ?? op.slide_number ?? '?')} not found`)
              continue
            }
            const el = findElementDeep(page.elements, op)
            if (el) {
              const p = patchObj as Record<string, unknown>
              const prevX = el.x
              const prevY = el.y
              if (typeof p.x === 'number' && Number.isFinite(p.x)) el.x = p.x
              if (typeof p.y === 'number' && Number.isFinite(p.y)) el.y = p.y
              if (el.type === 'group' && (el.x !== prevX || el.y !== prevY)) {
                shiftGroupChildrenInPlace(el, el.x - prevX, el.y - prevY)
              }
              if (typeof p.width === 'number' && Number.isFinite(p.width) && p.width >= 1) el.width = p.width
              if (typeof p.height === 'number' && Number.isFinite(p.height) && p.height >= 0) el.height = p.height
              if (typeof p.rotation === 'number' && Number.isFinite(p.rotation)) el.rotation = p.rotation
              if (typeof p.opacity === 'number' && Number.isFinite(p.opacity)) el.opacity = Math.min(1, Math.max(0, p.opacity))
              if (typeof p.visible === 'boolean') el.visible = p.visible
              if (typeof p.locked === 'boolean') el.locked = p.locked
              if (typeof p.fill === 'string' && 'fill' in el) {
                ;(el as { fill: string; fillGradient?: GradientFill | null }).fill = p.fill
                if (p.fillGradient === undefined) {
                  ;(el as { fillGradient?: GradientFill | null }).fillGradient = null
                }
              }
              if (typeof p.stroke === 'string' && 'stroke' in el) {
                ;(el as { stroke: string }).stroke = p.stroke
              }
              if (typeof p.strokeWidth === 'number' && Number.isFinite(p.strokeWidth) && 'strokeWidth' in el) {
                ;(el as { strokeWidth: number }).strokeWidth = Math.max(0, p.strokeWidth)
              }
              if (typeof p.cornerRadius === 'number' && Number.isFinite(p.cornerRadius) && 'cornerRadius' in el) {
                ;(el as { cornerRadius: number }).cornerRadius = Math.max(0, p.cornerRadius)
              }
              if (p.fillGradient === null && 'fill' in el) {
                ;(el as { fillGradient?: GradientFill | null }).fillGradient = null
              } else if (p.fillGradient && typeof p.fillGradient === 'object' && 'fill' in el) {
                const fg = p.fillGradient as Record<string, unknown>
                if (typeof fg.from === 'string' && typeof fg.to === 'string') {
                  ;(el as { fillGradient?: GradientFill | null }).fillGradient = {
                    type: fg.type === 'radial' ? 'radial' : 'linear',
                    from: fg.from,
                    to: fg.to,
                    angle: Number.isFinite(Number(fg.angle)) ? Number(fg.angle) : 90,
                  }
                }
              }
              if (p.shadow === null) {
                el.shadow = { enabled: false, color: '#000000', blur: 0, offsetX: 0, offsetY: 0 }
              } else if (p.shadow && typeof p.shadow === 'object') {
                const sh = p.shadow as Record<string, unknown>
                el.shadow = {
                  enabled: sh.enabled !== false,
                  color: typeof sh.color === 'string' ? sh.color : 'rgba(0,0,0,0.45)',
                  blur: Number.isFinite(Number(sh.blur)) ? Number(sh.blur) : 14,
                  offsetX: Number.isFinite(Number(sh.offsetX)) ? Number(sh.offsetX) : 0,
                  offsetY: Number.isFinite(Number(sh.offsetY)) ? Number(sh.offsetY) : 4,
                }
              }
              if (el.type === 'text') {
                const te = el as TextElement
                if (typeof p.text === 'string') {
                  if (Array.isArray(te.spans) && te.spans.length) {
                    te.spans = reconcileSpans(te.spans, te.text, p.text) ?? undefined
                  }
                  te.text = p.text
                }
                if (typeof p.fontFamily === 'string' && p.fontFamily.trim()) te.fontFamily = p.fontFamily.trim()
                if (typeof p.fontSize === 'number' && Number.isFinite(p.fontSize)) te.fontSize = Math.max(6, p.fontSize)
                if (typeof p.bold === 'boolean') te.bold = p.bold
                if (typeof p.italic === 'boolean') te.italic = p.italic
                if (typeof p.underline === 'boolean') te.underline = p.underline
                if (typeof p.autoFit === 'boolean') te.autoFit = p.autoFit
                if (typeof p.letterSpacing === 'number' && Number.isFinite(p.letterSpacing)) te.letterSpacing = p.letterSpacing
                if (typeof p.lineHeight === 'number' && Number.isFinite(p.lineHeight)) te.lineHeight = p.lineHeight
                if (p.align === 'left' || p.align === 'center' || p.align === 'right' || p.align === 'justify') te.align = p.align
              } else if (el.type === 'rect' || el.type === 'ellipse' || el.type === 'triangle' || el.type === 'star' || el.type === 'polygon' || el.type === 'path') {
                const se = el as ShapeElement
                if (typeof p.text === 'string') se.text = p.text
                if (typeof p.fontFamily === 'string' && p.fontFamily.trim()) se.fontFamily = p.fontFamily.trim()
                if (typeof p.fontSize === 'number' && Number.isFinite(p.fontSize)) se.fontSize = Math.max(6, p.fontSize)
                if (typeof p.bold === 'boolean') se.bold = p.bold
              } else if (el.type === 'table') {
                if (Array.isArray(p.cells)) {
                  el.cells = (p.cells as Record<string, unknown>[]).slice(0, el.rows * el.cols).map((c) => ({
                    text: String(c?.text ?? ''),
                    ...(typeof c?.fill === 'string' ? { fill: c.fill } : {}),
                    ...(typeof c?.textColor === 'string' ? { textColor: c.textColor } : {}),
                    ...(typeof c?.bold === 'boolean' ? { bold: c.bold } : {}),
                  }))
                }
              } else if (el.type === 'image') {
                const im = el as ImageElement
                if (typeof p.brightness === 'number' && Number.isFinite(p.brightness)) im.brightness = Math.min(100, Math.max(-100, p.brightness))
                if (typeof p.contrast === 'number' && Number.isFinite(p.contrast)) im.contrast = Math.min(100, Math.max(-100, p.contrast))
                if (typeof p.saturation === 'number' && Number.isFinite(p.saturation)) im.saturation = Math.min(100, Math.max(-100, p.saturation))
                if (typeof p.filter === 'string') im.filter = p.filter
                if (typeof p.filterIntensity === 'number' && Number.isFinite(p.filterIntensity)) im.filterIntensity = Math.min(100, Math.max(0, p.filterIntensity))
                if (typeof p.flipH === 'boolean') im.flipH = p.flipH
                if (typeof p.flipV === 'boolean') im.flipV = p.flipV
                if (typeof p.maskShape === 'string') im.maskShape = p.maskShape
              }
              if (p.animation === null) {
                el.animation = undefined
              } else if (p.animation && typeof p.animation === 'object') {
                const san = sanitizeAnimation(p.animation)
                if (san) el.animation = san
              }
              applied++
            } else {
              warnings.push(`op[${oi}] update_element: element "${String(op.element_id || op.element_name || op.slot || '?')}" not found on slide ${slideIdx + 1}`)
            }
          } else if (kind === 'delete_element') {
            const slideIdx = resolveSlideIndex(op)
            const page = currentPages[slideIdx]
            if (!page) {
              warnings.push(`op[${oi}] delete_element: slide ${String(op.slide ?? op.slide_number ?? '?')} not found`)
              continue
            }
            if (deleteElementDeep(page.elements, op)) {
              applied++
            } else {
              warnings.push(`op[${oi}] delete_element: element "${String(op.element_id || op.element_name || op.slot || '?')}" not found on slide ${slideIdx + 1}`)
            }
          } else if (kind === 'reorder_element') {
            const slideIdx = resolveSlideIndex(op)
            const page = currentPages[slideIdx]
            if (!page) {
              warnings.push(`op[${oi}] reorder_element: slide ${String(op.slide ?? op.slide_number ?? '?')} not found`)
              continue
            }
            const dir = String(op.direction ?? '')
            if (reorderElementDeep(page.elements, op, dir)) {
              applied++
            } else {
              warnings.push(`op[${oi}] reorder_element: element "${String(op.element_id || op.element_name || op.slot || '?')}" not found on slide ${slideIdx + 1}`)
            }
          } else {
            warnings.push(`op[${oi}] unknown or incomplete op "${kind}"`)
          }
        }

        if (applied === 0) {
          return okJson({
            ok: false,
            design_id: design.id,
            title: nextName,
            slides: currentPages.length,
            applied_ops: 0,
            warnings,
            rollback_version_id: null,
          })
        }

        const finalPages = slidesTopologyChanged ? refreshDeckSlideNumbers(currentPages) : currentPages

        // Only create rollback snapshot + persist + emit SSE when at least 1 op succeeded
        const snap = await db.designVersion.create({
          data: {
            designId: design.id,
            label: `Pre-MCP Patch (${new Date().toISOString().slice(0, 16)})`,
            name: design.name,
            width: design.width,
            height: design.height,
            pages: prevPages as unknown as object,
          },
        })

        const stampedPages = await emitLivePagesReplace(design.id, finalPages, {
          prevPages,
          rename: nextName !== design.name ? nextName : undefined,
        })

        await db.design.update({
          where: { id: design.id },
          data: {
            name: nextName,
            pages: stampedPages as unknown as object,
          },
        })

        await syncDeckIndex(
          design.id,
          design.ownerId,
          nextName,
          design.width,
          design.height,
          stampedPages,
          explicitBrandId ? brand.id : null
        )
        await logAudit(auth, 'naixte_patch_slides', design.id, snap.id, `Applied ${applied}/${ops.length} patch ops`)

        return okJson({
          ok: true,
          design_id: design.id,
          title: nextName,
          slides: stampedPages.length,
          applied_ops: applied,
          ...(addedElementIds.length > 0 ? { added_element_ids: addedElementIds } : {}),
          ...(warnings.length > 0 ? { warnings } : {}),
          rollback_version_id: snap.id,
        })
      },
    },

    {
      name: 'naixte_rollback_deck',
      description: 'Restore a deck to a previous DesignVersion snapshot ID (returned by naixte_patch_slides or naixte_deck_outline).',
      inputSchema: {
        type: 'object',
        required: ['design_id', 'version_id'],
        properties: {
          design_id: { type: 'string' },
          version_id: { type: 'string' },
        },
      },
      handler: async (args, auth) => {
        const designId = String(args.design_id ?? '').trim()
        const versionId = String(args.version_id ?? '').trim()
        if (!designId || !versionId) return errText('design_id and version_id are required')

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const version = await db.designVersion.findUnique({ where: { id: versionId } })
        if (!version || version.designId !== design.id) return errText(`Version not found: ${versionId}`)

        const prevPages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        const restoredRaw = (Array.isArray(version.pages) ? version.pages : []) as unknown as PageData[]
        const stampedPages = await emitLivePagesReplace(design.id, restoredRaw, {
          prevPages,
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
            pages: stampedPages as unknown as object,
          },
        })

        await syncDeckIndex(design.id, design.ownerId, version.name, version.width, version.height, stampedPages, null)
        await logAudit(auth, 'naixte_rollback_deck', design.id, version.id, `Rolled back to "${version.label}"`)

        return okJson({
          ok: true,
          design_id: design.id,
          restored_version_id: version.id,
          restored_label: version.label,
          slides: stampedPages.length,
        })
      },
    },

    {
      name: 'naixte_save_asset',
      description:
        'Save a reusable vector SVG illustration, icon, logo, or image URL directly into naixte.asset_catalog so it can be searched via naixte_catalog_search and dropped onto any poster/PPT via asset_id.',
      inputSchema: {
        type: 'object',
        required: ['title'],
        properties: {
          title: { type: 'string', description: 'Human-readable asset name (e.g. "Es Cendol Illustration")' },
          asset_type: { type: 'string', enum: ['illustration', 'icon', 'photo', 'logo'], description: 'Default: illustration' },
          tags: { type: 'array', items: { type: 'string' } },
          svg: { type: 'string', description: 'Raw <svg>...</svg> markup (sanitized and stored as transparent data URL)' },
          url: { type: 'string', description: 'Alternative image URL (/photos/..., /api/media/..., https://..., or safe raster data URL)' },
          private: { type: 'boolean', description: 'Keep private to caller account (non-admins are always private)' },
        },
      },
      handler: async (args, auth) => {
        const title = String(args.title ?? '').trim().slice(0, 100)
        if (!title) return errText('title is required')

        const assetType = ['illustration', 'icon', 'photo', 'logo'].includes(String(args.asset_type))
          ? String(args.asset_type)
          : 'illustration'
        const tags = Array.isArray(args.tags) ? args.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean) : [assetType]
        const rawSvg = typeof args.svg === 'string' ? args.svg.trim() : ''
        const rawUrl = typeof args.url === 'string' ? args.url.trim() : ''

        let sourceRef = ''
        if (rawSvg) {
          if (!rawSvg.toLowerCase().includes('<svg') || rawSvg.length > 250_000) {
            return errText('svg must be valid <svg> markup under 250 KB')
          }
          const checked = sanitizePluginSvg(rawSvg)
          if (!checked.ok) {
            return errText(`Unsafe SVG rejected: ${checked.error}`)
          }
          sourceRef = `data:image/svg+xml;base64,${Buffer.from(checked.svg, 'utf8').toString('base64')}`
        } else if (rawUrl) {
          if (/^\/photos\/[a-zA-Z0-9._/-]+$/.test(rawUrl) && !rawUrl.includes('..')) {
            sourceRef = rawUrl
          } else if (/^\/api\/media\/([a-zA-Z0-9_-]{1,64})$/.test(rawUrl)) {
            const mediaId = rawUrl.slice('/api/media/'.length)
            const rows =
              auth.kind === 'user' && auth.userId
                ? await db.$queryRawUnsafe<{ id: string }[]>(
                    `SELECT id FROM "Media" WHERE id = $1 AND "finalizedAt" IS NOT NULL AND ("ownerId" = $2 OR "ownerId" IS NULL) LIMIT 1`,
                    mediaId,
                    auth.userId
                  )
                : await db.$queryRawUnsafe<{ id: string }[]>(
                    `SELECT id FROM "Media" WHERE id = $1 AND "finalizedAt" IS NOT NULL LIMIT 1`,
                    mediaId
                  )
            if (!rows[0]) return errText('Media not found or access denied')
            sourceRef = rawUrl
          } else if (rawUrl.startsWith('data:image/svg+xml')) {
            // Decode & sanitize inline SVG data URLs instead of trusting raw bytes
            const m = rawUrl.match(/^data:image\/svg\+xml(;base64)?,(.+)$/i)
            if (!m) return errText('Malformed SVG data URL')
            const decoded = m[1] ? Buffer.from(m[2], 'base64').toString('utf8') : decodeURIComponent(m[2])
            if (decoded.length > 250_000) return errText('SVG data URL exceeds 250 KB')
            const checked = sanitizePluginSvg(decoded)
            if (!checked.ok) return errText(`Unsafe SVG rejected: ${checked.error}`)
            sourceRef = `data:image/svg+xml;base64,${Buffer.from(checked.svg, 'utf8').toString('base64')}`
          } else if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(rawUrl)) {
            if (rawUrl.length > 8 * 1024 * 1024) return errText('Image data URL exceeds 8 MB limit')
            sourceRef = rawUrl
          } else if (rawUrl.startsWith('https://')) {
            try {
              const parsed = parseHttpUrl(rawUrl)
              if (parsed.protocol !== 'https:') return errText('Only https:// URLs are allowed')
              await assertPublicHost(parsed.hostname)
            } catch (err) {
              return errText(`Blocked remote image URL: ${err instanceof Error ? err.message : 'unsafe host'}`)
            }
            sourceRef = rawUrl
          } else {
            return errText('url must be /photos/..., /api/media/<id>, public https://..., or safe raster/SVG data URL')
          }
        } else {
          return errText('Either svg or url is required')
        }

        const admin = await isCallerAdmin(auth)
        const ownerId = admin && !args.private ? null : auth.userId
        const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'asset'
        const id = `asset-${slug}-${Date.now().toString(36)}`

        await naixteQuery(
          `INSERT INTO naixte.asset_catalog (id, owner_id, asset_type, title, tags, source_ref, metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
          [id, ownerId, assetType, title, tags, sourceRef, JSON.stringify({ createdVia: 'naixte_save_asset' })]
        )

        await logAudit(auth, 'naixte_save_asset', null, null, `Saved ${assetType} asset "${title}" (${id})`)
        return okJson({ ok: true, asset_id: id, title, asset_type: assetType, tags, scope: ownerId ? 'private' : 'global' })
      },
    },

    {
      name: 'naixte_compose_freeform',
      description:
        'Compose a custom cinema-grade poster OR multi-slide executive deck (pass elements[] for 1 slide OR slides[] for 1-30 custom slides in 1 single call!). Supports full native NAIXTE visual features: background_gradient, fillGradient, shadow, type:"path", type:"frame", type:"icon", type:"sticker_text", type:"glass_card", type:"stack" (auto-layout), type:"styled_table" (per-cell semantic colors & custom colWidths), type:"executive_line_chart" (threshold referenceLines & direct end labels), pattern:"grain", target_design_id (replace live), or append_to_design_id (append live).',
      inputSchema: {
        type: 'object',
        required: ['title'],
        properties: {
          title: { type: 'string' },
          target_design_id: {
            type: 'string',
            description: 'Optional active design_id to replace LIVE on screen with auto rollback snapshot',
          },
          append_to_design_id: {
            type: 'string',
            description: 'Optional existing design_id to safely APPEND the composed slide(s) onto without deleting existing slides',
          },
          slides: {
            type: 'array',
            description:
              'Optional multi-slide mode (1-30 slides in 1 call): [{ background?, background_gradient?, pattern?, notes?, elements: [...] }]',
            items: {
              type: 'object',
              required: ['elements'],
              properties: {
                background: { type: 'string' },
                background_gradient: { type: 'object' },
                pattern: { type: 'object' },
                notes: { type: 'string' },
                elements: { type: 'array', items: { type: 'object' } },
              },
            },
          },
          owner_username: { type: 'string' },
          width: { type: 'number', description: 'Canvas width px (e.g. 1080 for poster, 1920 for slide)' },
          height: { type: 'number', description: 'Canvas height px (e.g. 1350 or 1920 for poster, 1080 for slide)' },
          background: { type: 'string', description: 'Hex background color (default #FFFFFF)' },
          background_gradient: {
            type: 'object',
            description: 'Optional gradient canvas background: { from, to, angle? } (NAIXTE angle: 0=left→right, 90=top→bottom, 180=right→left, 270=bottom→top)',
            properties: {
              from: { type: 'string' },
              to: { type: 'string' },
              angle: { type: 'number', description: '0=→, 90=↓ (top-to-bottom), 180=←, 270=↑' },
            },
          },
          pattern: {
            type: 'object',
            description: 'Optional background pattern (grid|dots|stripes|watermark) or top-layer cinema film grain (grain)',
            properties: {
              kind: { type: 'string', enum: ['grid', 'dots', 'stripes', 'grain', 'watermark'] },
              color: { type: 'string' },
              spacing: { type: 'number' },
              strokeWidth: { type: 'number' },
              intensity: { type: 'number', description: 'For kind:"grain" — 0.02..0.35 (default 0.08)' },
              text: { type: 'string', description: 'For kind:"watermark" — repeating diagonal text' },
              opacity: { type: 'number', description: 'For kind:"watermark" — 0.02..0.45 (default 0.1)' },
              fontSize: { type: 'number', description: 'For kind:"watermark" — font size px' },
              angle: { type: 'number', description: 'For kind:"watermark" — rotation angle deg (default -16)' },
            },
          },
          notes: { type: 'string' },
          motion_preset: {
            type: 'string',
            enum: ['keynote-minimal', 'executive-crisp', 'kinetic-launch', 'editorial-glide', 'data-story', 'playful-spring'],
            description: 'Optional 1-shot motion choreography preset for the composed slide(s).',
          },
          motion_speed: { type: 'string', enum: ['slow', 'medium', 'fast'] },
          transition: {
            type: 'object',
            description: 'Optional slide transition: { kind, duration?, direction?, sfxId? }',
          },
          save_as_template: {
            type: 'object',
            description: 'Optional: also save this creative poster as a reusable template in Supabase',
            properties: {
              code: { type: 'string' },
              slide_role: { type: 'string' },
              category: { type: 'string' },
              tags: { type: 'array', items: { type: 'string' } },
            },
          },
          elements: {
            type: 'array',
            description:
              'Single-slide mode: ordered bottom-to-top layers (rect|ellipse|triangle|star|polygon|path|frame|line|text|sticker_text|icon|glass_card|stack|styled_table|executive_line_chart|image|table|chart)',
            items: {
              type: 'object',
              required: ['type'],
              properties: {
                type: {
                  type: 'string',
                  enum: [
                    'rect',
                    'ellipse',
                    'triangle',
                    'star',
                    'polygon',
                    'polygon_custom',
                    'path',
                    'svg',
                    'curve_line',
                    'circular_stamp',
                    'chip_group',
                    'device_mockup',
                    'slide_preview',
                    'masked_image',
                    'fishbone',
                    'diagram',
                    'sketch_circle',
                    'certificate_frame',
                    'signature_block',
                    'frame',
                    'line',
                    'text',
                    'sticker_text',
                    'icon',
                    'glass_card',
                    'stack',
                    'styled_table',
                    'executive_line_chart',
                    'image',
                    'table',
                    'chart',
                  ],
                },
                name: { type: 'string' },
                x: { type: 'number' },
                y: { type: 'number' },
                width: { type: 'number' },
                height: { type: 'number' },
                rotation: { type: 'number' },
                opacity: { type: 'number' },
                shadow: {
                  type: 'object',
                  description: 'Drop shadow / glow: { enabled?: true, color, blur, offsetX, offsetY }',
                },
                fill: { type: 'string' },
                fillGradient: {
                  type: 'object',
                  description: 'Gradient fill: { type?: "linear"|"radial", from, to, angle? } (0=→, 90=↓, 180=←, 270=↑)',
                },
                stroke: { type: 'string' },
                strokeColor: { type: 'string', description: 'For type:"sticker_text" thick outer outline color' },
                strokeWidth: { type: 'number' },
                icon: {
                  type: 'string',
                  description: `For type:"icon": social brand icon (${AVAILABLE_BRAND_ICONS.join('|')}) or Lucide icon asset_id`,
                },
                brandColor: {
                  type: 'boolean',
                  description: 'For type:"icon": true renders official multi-color brand badge (IG gradient, WA green, YouTube red, LinkedIn blue, TikTok dual-tone)',
                },
                svg: {
                  type: 'string',
                  description: 'For type:"svg": sanitized inline <svg>...</svg> markup for crisp logos, emblems, or partner badges',
                },
                preset: {
                  type: 'string',
                  enum: AVAILABLE_DEVICE_MOCKUPS,
                  description: 'For type:"device_mockup": studio device frame preset (macbook-pro-angled|macbook-front|iphone-15|ipad-pro|browser-frame)',
                },
                design_id: {
                  type: 'string',
                  description: 'For type:"device_mockup" or "slide_preview": source NAIXTE deck ID whose live slide is rendered & embedded',
                },
                slide_number: {
                  type: 'number',
                  description: 'For type:"device_mockup" or "slide_preview": 1-based slide index to render (default 1)',
                },
                urlText: { type: 'string', description: 'For type:"device_mockup" browser-frame address bar label' },
                ringText: { type: 'string', description: 'For type:"circular_stamp": 360-degree circular perimeter text' },
                centerText: { type: 'string', description: 'For type:"circular_stamp": bold center brand/wordmark text' },
                centerSubtext: { type: 'string', description: 'For type:"circular_stamp": optional smaller subtitle below centerText' },
                centerMarkSvg: { type: 'string', description: 'For type:"circular_stamp": optional inner <g>/<path> emblem markup (56x56 coords)' },
                chips: {
                  type: 'array',
                  description: 'For type:"chip_group": auto-width wrapping pill badges [{ text, fill?, stroke?, textColor?, rotation?, opacity?, bold? }]',
                  items: { type: 'object' },
                },
                decorative: {
                  type: 'boolean',
                  description: 'Set true on purely decorative SVG/shape accents so slide-inspector skips foreground overlap warnings',
                },
                bgFill: { type: 'string', description: 'For type:"masked_image": solid color fill inside clipped shape' },
                photoRect: { type: 'object', description: 'For type:"masked_image": { x, y, width, height } placement of photo inside mask' },
                duotone: { type: 'object', description: 'For type:"masked_image": { shadowColor, highlightColor, intensity? }' },
                fadeToColor: { type: 'object', description: 'For type:"masked_image": { color, direction?, start?, end? }' },
                clipCircle: { type: 'object', description: 'For type:"masked_image": { cx, cy, r } circular mask in local element coords' },
                excludeCircle: { type: 'object', description: 'For type:"masked_image": { cx, cy, r } inner circle cut-out for crescent arcs' },
                fishEffect: { type: 'string', description: 'For type:"fishbone": main effect box label (alias: effect)' },
                categories: {
                  type: 'array',
                  description: 'For type:"fishbone": [{ name, position?: top|bottom, causes: [{ text, rootCause?, highlight?, rcHighlight? }] }]',
                  items: { type: 'object' },
                },
                diagramKind: { type: 'string', description: 'For type:"diagram": fishbone|timeline|hierarchy|cluster|sequence|comparison|causalChain|feedbackLoop|constellation|spectrum|tension|layers|decisionTree|radialHub|staircase' },
                diagramTheme: { type: 'string', description: 'For type:"diagram": ishikawa|editorial|cleanBlue|executive|brand' },
                frameStyle: { type: 'string', enum: ['corporate-wave', 'executive-gold', 'minimal-modern'], description: 'For type:"certificate_frame"' },
                watermarkText: { type: 'string', description: 'For type:"certificate_frame": optional center brand watermark' },
                watermarkSubtext: { type: 'string', description: 'For type:"certificate_frame": optional center brand sub-watermark' },
                cityDate: { type: 'string', description: 'For type:"signature_block": e.g. "Makassar, 18 September 2026"' },
                signerName: { type: 'string', description: 'For type:"signature_block": signer full name' },
                signerTitle: { type: 'string', description: 'For type:"signature_block": signer role/title' },
                signatureSrc: { type: 'string', description: 'For type:"signature_block": optional transparent signature PNG/SVG URL' },
                points: {
                  type: 'array',
                  description: 'For type:"polygon_custom" (or type:"polygon"): custom vertex pairs [[x,y],...] (0..100 normalized or pixels) with uniform stroke width',
                  items: { type: 'array', items: { type: 'number' } },
                },
                color: { type: 'string', description: 'For type:"icon": custom vector stroke hex color (default #FFFFFF)' },
                bg: { type: 'string', description: 'For type:"icon" or "stack": optional background hex' },
                blur: { type: 'number', description: 'For type:"glass_card": frosted backdrop blur radius (default 20)' },
                tint: { type: 'string', description: 'For type:"glass_card": glass tint color (default #1C1814)' },
                borderColor: { type: 'string', description: 'For type:"glass_card" or "frame": border/ring color' },
                borderWidth: { type: 'number', description: 'For type:"frame": integrated border ring width px' },
                outerRing: { type: 'object', description: 'For type:"frame": optional concentric outer ring { offset?, color?, strokeWidth?, opacity? }' },
                rings: { type: 'array', description: 'For type:"frame": multiple concentric rings [{ offset, color?, strokeWidth?, opacity? }]', items: { type: 'object' } },
                focalX: { type: 'number', description: 'For type:"frame": horizontal crop focal point 0..1 (default 0.5)' },
                focalY: { type: 'number', description: 'For type:"frame": vertical crop focal point 0..1 (default 0.5)' },
                zoom: { type: 'number', description: 'For type:"frame": cover-crop zoom factor 1..4 (default 1)' },
                source: { type: 'string', description: 'For type:"glass_card": optional explicit background image URL to blur' },
                grain: { type: 'number', description: 'For type:"glass_card": optional frosted grain 0..0.3' },
                direction: { type: 'string', enum: ['ltr', 'rtl', 'vertical', 'horizontal'] },
                justify: { type: 'string', enum: ['start', 'center', 'end', 'space-between'], description: 'For type:"stack" horizontal justification (e.g. "center" for partner logo strips)' },
                alignItems: { type: 'string', enum: ['start', 'center', 'end'], description: 'For type:"stack" cross-axis alignment (e.g. "center")' },
                padding: { type: 'number', description: 'For type:"stack": inner padding px (default 28)' },
                gap: { type: 'number', description: 'For type:"stack": spacing between children px (default 14)' },
                dividerColor: { type: 'string', description: 'For type:"stack": optional hairline divider color between children' },
                dividerOpacity: { type: 'number', description: 'For type:"stack": divider opacity 0..1 (default 0.45)' },
                children: {
                  type: 'array',
                  description: 'For type:"stack": ordered child specs (text|icon|svg|image|rect|line) laid out automatically',
                  items: { type: 'object' },
                },
                cornerRadius: { type: 'number' },
                pathData: { type: 'string', description: 'For type:"path" — SVG path d attribute in 100x100 box' },
                frameShape: {
                  type: 'string',
                  enum: ['rect', 'ellipse', 'triangle', 'hexagon', 'circle'],
                  description: 'For type:"frame"',
                },
                numPoints: { type: 'number' },
                innerRatio: { type: 'number' },
                sides: { type: 'number' },
                dashed: { type: 'boolean' },
                arrowStart: { type: 'boolean' },
                arrowEnd: { type: 'boolean' },
                text: { type: 'string' },
                spans: {
                  type: 'array',
                  description: 'Optional rich-text spans: [{ text, bold?, italic?, underline?, strike?, color? }]',
                  items: { type: 'object' },
                },
                fontSize: { type: 'number', description: '6 to 320 px' },
                fontFamily: { type: 'string' },
                bold: { type: 'boolean' },
                italic: { type: 'boolean' },
                underline: { type: 'boolean' },
                strike: { type: 'boolean' },
                uppercase: { type: 'boolean' },
                align: { type: 'string', enum: ['left', 'center', 'right', 'justify'] },
                lineHeight: { type: 'number' },
                letterSpacing: { type: 'number' },
                curve: { type: 'number' },
                effect: {
                  type: 'string',
                  enum: ['none', 'shadow', 'lift', 'hollow', 'neon', 'echo', 'glow', 'outline', 'background', 'splice'],
                },
                effectBackground: { type: 'string' },
                listStyle: { type: 'string', enum: ['none', 'bullet', 'number'] },
                autoFit: { type: 'boolean' },
                src: { type: 'string', description: 'Image URL or data URL' },
                asset_id: { type: 'string', description: 'Asset ID from naixte.asset_catalog (auto-resolved)' },
                radius: { type: 'number' },
                brightness: { type: 'number', description: 'Image brightness -100..100' },
                contrast: { type: 'number', description: 'Image contrast -100..100' },
                saturation: { type: 'number', description: 'Image saturation -100..100' },
                filter: { type: 'string', description: 'Image filter preset id' },
                filterIntensity: { type: 'number', description: '0..100' },
                flipH: { type: 'boolean' },
                flipV: { type: 'boolean' },
                maskShape: { type: 'string', description: 'Polygon/star image mask shape' },
                maskSides: { type: 'number' },
                maskInnerRatio: { type: 'number' },
                alt: { type: 'string' },
                headers: { type: 'array', items: { type: 'string' } },
                rows: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
                kind: { type: 'string', enum: ['bar', 'line', 'donut', 'scatter'] },
                labels: { type: 'array', items: { type: 'string' } },
                series: { type: 'array', items: { type: 'object' } },
              },
            },
          },
        },
      },
      handler: async (args, auth) => {
        const title = String(args.title ?? '').trim()
        const multiSlides = Array.isArray(args.slides) && args.slides.length > 0
          ? (args.slides as Record<string, unknown>[]).slice(0, 30)
          : null
        const slideInputs: Record<string, unknown>[] = multiSlides
          ? multiSlides
          : [
              {
                elements: args.elements,
                background: args.background,
                background_gradient: args.background_gradient,
                pattern: args.pattern,
                notes: args.notes,
              },
            ]

        if (!title || slideInputs.length === 0) {
          return errText('title and elements[] or slides[] are required')
        }
        for (let si = 0; si < slideInputs.length; si++) {
          const els = slideInputs[si].elements
          if (!Array.isArray(els) || els.length === 0 || els.length > 150) {
            return errText(`Slide #${si + 1} must have elements[] with 1-150 items`)
          }
        }

        const width = Math.min(3840, Math.max(320, Number(args.width) || (multiSlides ? 1920 : 1080)))
        const height = Math.min(3840, Math.max(320, Number(args.height) || (multiSlides ? 1080 : 1440)))
        const defaultBgColor = typeof args.background === 'string' && args.background.trim() ? args.background.trim() : '#FFFFFF'
        const NO_SHADOW = { enabled: false, color: '#000000', blur: 0, offsetX: 0, offsetY: 0 }

        // Resolve all asset_id / icon references across ALL slides (including stack.children) in one DB round-trip
        const mediaOwnerScope = auth.kind === 'user' ? auth.userId : null
        const allRawEls = slideInputs.flatMap((s) => (Array.isArray(s.elements) ? (s.elements as Record<string, unknown>[]) : []))
        const collectAssetIds = (els: Record<string, unknown>[]): string[] =>
          els.flatMap((e) => {
            const ids: string[] = []
            if (typeof e.asset_id === 'string' && e.asset_id.trim()) ids.push(e.asset_id.trim())
            if (e.type === 'icon' && typeof e.icon === 'string' && e.icon.trim()) {
              const rawIcon = e.icon.trim().toLowerCase()
              ids.push(rawIcon)
              if (!rawIcon.startsWith('icon-')) ids.push(`icon-${rawIcon}`)
            }
            if (Array.isArray(e.children)) {
              ids.push(...collectAssetIds(e.children as Record<string, unknown>[]))
            }
            return ids
          })
        const assetIds = [...new Set(collectAssetIds(allRawEls).filter(Boolean))]
        const assetMap = new Map<string, string>()
        if (assetIds.length > 0) {
          const aRes = await naixteQuery<{ id: string; source_ref: string }>(
            `SELECT id, source_ref FROM naixte.asset_catalog WHERE id = ANY($1::text[]) AND (owner_id IS NULL OR owner_id = $2)`,
            [assetIds, auth.userId]
          )
          for (const r of aRes.rows) assetMap.set(r.id, r.source_ref)
        }

        const parseShadow = (raw: unknown): ShadowConfig => {
          if (!raw || typeof raw !== 'object') return NO_SHADOW
          const s = raw as Record<string, unknown>
          return {
            enabled: s.enabled !== false,
            color: typeof s.color === 'string' && s.color.trim() ? s.color.trim() : 'rgba(0,0,0,0.45)',
            blur: Number.isFinite(Number(s.blur)) ? Math.max(0, Math.min(100, Number(s.blur))) : 16,
            offsetX: Number.isFinite(Number(s.offsetX)) ? Number(s.offsetX) : 0,
            offsetY: Number.isFinite(Number(s.offsetY)) ? Number(s.offsetY) : 6,
          }
        }

        const parseGradient = (raw: unknown): GradientFill | undefined => {
          if (!raw || typeof raw !== 'object') return undefined
          const g = raw as Record<string, unknown>
          if (typeof g.from !== 'string' || typeof g.to !== 'string') return undefined
          return {
            type: g.type === 'radial' ? 'radial' : 'linear',
            from: g.from.trim(),
            to: g.to.trim(),
            angle: Number.isFinite(Number(g.angle)) ? Number(g.angle) : 90,
          }
        }

        const VALID_TEXT_EFFECTS = new Set<TextEffect>([
          'none',
          'shadow',
          'lift',
          'hollow',
          'neon',
          'echo',
          'glow',
          'outline',
          'background',
          'splice',
        ])

        const builtPages: PageData[] = []
        let totalElements = 0

        for (const slideSpec of slideInputs) {
          const rawEls = slideSpec.elements as Record<string, unknown>[]
          const bgColor =
            typeof slideSpec.background === 'string' && slideSpec.background.trim()
              ? slideSpec.background.trim()
              : defaultBgColor
          const slidePattern = slideSpec.pattern ?? (!multiSlides ? args.pattern : undefined)
          const slideBgGrad = slideSpec.background_gradient ?? (!multiSlides ? args.background_gradient : undefined)
          const built: AnyElement[] = []

          // Optional background pattern (grid / dots / stripes)
          if (slidePattern && typeof slidePattern === 'object') {
            const pat = slidePattern as Record<string, unknown>
            const kind = String(pat.kind || 'grid')
            const pColor = typeof pat.color === 'string' ? pat.color : '#E5E7EB'
            const spacing = Math.min(240, Math.max(36, Number(pat.spacing) || 60))
            const sw = Math.min(6, Math.max(1, Number(pat.strokeWidth) || 1.5))
            if (kind === 'grid' || kind === 'stripes') {
              for (let gx = spacing; gx < width; gx += spacing) {
                built.push(createLineElement({ name: 'pattern-v', x: gx, y: 0, width: height, rotation: 90, stroke: pColor, strokeWidth: sw, shadow: NO_SHADOW }))
              }
            }
            if (kind === 'grid') {
              for (let gy = spacing; gy < height; gy += spacing) {
                built.push(createLineElement({ name: 'pattern-h', x: 0, y: gy, width, rotation: 0, stroke: pColor, strokeWidth: sw, shadow: NO_SHADOW }))
              }
            }
            if (kind === 'dots') {
              const dotSize = Math.max(4, Math.round(sw * 3))
              const step = Math.max(spacing, 80)
              for (let gx = step; gx < width; gx += step) {
                for (let gy = step; gy < height; gy += step) {
                  built.push(
                    createShapeElement('ellipse', {
                      name: 'pattern-dot',
                      x: gx,
                      y: gy,
                      width: dotSize,
                      height: dotSize,
                      fill: pColor,
                      shadow: NO_SHADOW,
                    })
                  )
                }
              }
            }
            if (kind === 'watermark') {
              const wmUrl = buildWatermarkPatternSvgDataUrl({
                width,
                height,
                text: typeof pat.text === 'string' && pat.text.trim() ? pat.text.trim() : 'NAIXTE',
                color: pColor,
                opacity: pat.opacity !== undefined ? Number(pat.opacity) : 0.1,
                fontSize: pat.fontSize !== undefined ? Number(pat.fontSize) : 58,
                fontFamily: typeof pat.fontFamily === 'string' ? pat.fontFamily : 'Poppins',
                angle: pat.angle !== undefined ? Number(pat.angle) : -16,
                spacingX: pat.spacingX !== undefined ? Number(pat.spacingX) : 360,
                spacingY: pat.spacingY !== undefined ? Number(pat.spacingY) : 250,
              })
              built.push(
                createImageElement(wmUrl, width, height, {
                  name: 'pattern-watermark',
                  x: 0,
                  y: 0,
                  width,
                  height,
                  shadow: NO_SHADOW,
                })
              )
            }
          }

          // Cache source decks when embedding live slides via slide_preview or device_mockup
          const embeddedDeckCache = new Map<string, { width: number; height: number; pages: PageData[] }>()
          const renderEmbeddedSlideBytes = async (
            srcDesignId: string,
            slideNum: number,
            renderW: number
          ): Promise<{ bytes: Buffer; width: number; height: number } | null> => {
            let deck = embeddedDeckCache.get(srcDesignId)
            if (!deck) {
              const loaded = await loadOwnedDesign(srcDesignId, auth)
              if (!loaded) return null
              deck = {
                width: loaded.width,
                height: loaded.height,
                pages: Array.isArray(loaded.pages) ? (loaded.pages as unknown as PageData[]) : [],
              }
              embeddedDeckCache.set(srcDesignId, deck)
            }
            const page = deck.pages[Math.max(0, Math.min(deck.pages.length - 1, Math.round(slideNum) - 1))]
            if (!page) return null
            const rendered = await renderSlideToPng(page, deck.width, deck.height, renderW, mediaOwnerScope)
            return { bytes: rendered.pngBytes, width: rendered.width, height: rendered.height }
          }

          for (const raw of rawEls) {
          const beforeBuiltLen = built.length
          const t = String(raw.type || '')
          const baseName = typeof raw.name === 'string' ? raw.name : undefined
          const taggedName = raw.decorative === true
            ? (baseName?.startsWith('decor-') ? baseName : `decor-${baseName || t}`)
            : baseName
          const common = {
            ...(taggedName ? { name: taggedName } : {}),
            x: Number(raw.x) || 0,
            y: Number(raw.y) || 0,
            width: Math.max(4, Number(raw.width) || 200),
            height: Math.max(0, Number(raw.height) || 100),
            rotation: Number(raw.rotation) || 0,
            opacity: raw.opacity !== undefined ? Math.min(1, Math.max(0, Number(raw.opacity))) : 1,
            shadow: parseShadow(raw.shadow),
          }

          if (t === 'fishbone' && Array.isArray(raw.categories)) {
            const fishEffect =
              (typeof raw.effect === 'string' && raw.effect.trim()) ||
              (typeof raw.fishEffect === 'string' && raw.fishEffect.trim()) ||
              'Main Effect'
            const fishEls = buildFishboneDiagramElements({
              effect: fishEffect,
              spineTitle: typeof raw.spineTitle === 'string' ? raw.spineTitle : undefined,
              x: common.x,
              y: common.y,
              width: raw.width ? common.width : width,
              height: raw.height ? common.height : height,
              effectColor: typeof raw.effectColor === 'string' ? raw.effectColor : undefined,
              boneColor: typeof raw.boneColor === 'string' ? raw.boneColor : undefined,
              categoryColor: typeof raw.categoryColor === 'string' ? raw.categoryColor : undefined,
              spineColor: typeof raw.spineColor === 'string' ? raw.spineColor : undefined,
              highlightColor: typeof raw.highlightColor === 'string' ? raw.highlightColor : undefined,
              categories: raw.categories as FishboneCategoryInput[],
            })
            built.push(...fishEls)
          } else if (t === 'diagram') {
            const dKind = (typeof raw.diagramKind === 'string' ? raw.diagramKind.trim() : 'fishbone') as DiagramKind
            const dTheme = (typeof raw.diagramTheme === 'string' ? raw.diagramTheme.trim() : 'executive') as DiagramThemeId
            const diagEls = buildDiagramElements(dKind, {
              pageWidth: raw.width ? common.width : width,
              pageHeight: raw.height ? common.height : height,
              themeId: dTheme,
              ...(typeof raw.title === 'string' ? { title: raw.title } : {}),
              ...(Array.isArray(raw.items) ? { items: raw.items.map(String) } : {}),
            })
            if (common.x || common.y) {
              for (const de of diagEls) {
                de.x += common.x
                de.y += common.y
                if (de.type === 'group') shiftGroupChildrenInPlace(de, common.x, common.y)
              }
            }
            built.push(...diagEls)
          } else if (t === 'sketch_circle') {
            const scW = Math.max(40, common.width)
            const scH = Math.max(24, common.height || 64)
            const scUrl = buildSketchCircleSvgDataUrl({
              width: scW,
              height: scH,
              color: typeof raw.color === 'string' ? raw.color : typeof raw.stroke === 'string' ? raw.stroke : '#DC2626',
              strokeWidth: typeof raw.strokeWidth === 'number' ? raw.strokeWidth : 3,
            })
            built.push(
              createImageElement(scUrl, scW, scH, {
                ...common,
                name: common.name?.startsWith('decor-') ? common.name : `decor-${common.name || 'sketch-circle'}`,
                width: scW,
                height: scH,
              })
            )
          } else if (t === 'certificate_frame') {
            const frameEls = buildCertificateFrameElements({
              width: raw.width ? common.width : width,
              height: raw.height ? common.height : height,
              style: (['corporate-wave', 'executive-gold', 'minimal-modern'].includes(String(raw.frameStyle))
                ? String(raw.frameStyle)
                : 'corporate-wave') as CertificateFrameStyle,
              primaryColor: typeof raw.primaryColor === 'string' ? raw.primaryColor : undefined,
              accentColor: typeof raw.accentColor === 'string' ? raw.accentColor : undefined,
              watermarkText: typeof raw.watermarkText === 'string' ? raw.watermarkText : undefined,
              watermarkSubtext: typeof raw.watermarkSubtext === 'string' ? raw.watermarkSubtext : undefined,
            })
            built.push(...frameEls)
          } else if (t === 'signature_block') {
            const sigEls = buildSignatureBlockElements({
              x: common.x,
              y: common.y,
              width: raw.width ? common.width : 380,
              cityDate: typeof raw.cityDate === 'string' ? raw.cityDate : undefined,
              signerName: typeof raw.signerName === 'string' ? raw.signerName : 'Nama Penandatangan',
              signerTitle: typeof raw.signerTitle === 'string' ? raw.signerTitle : undefined,
              signatureSrc: typeof raw.signatureSrc === 'string' ? raw.signatureSrc : undefined,
              fontFamily: typeof raw.fontFamily === 'string' ? raw.fontFamily : 'EB Garamond',
              color: typeof raw.color === 'string' ? raw.color : typeof raw.fill === 'string' ? raw.fill : '#111827',
            })
            built.push(...sigEls)
          } else if (t === 'circular_stamp') {
            const stampSize = Math.max(80, Math.round(common.width || common.height || 260))
            const stampUrl = buildCircularStampSvgDataUrl({
              ringText: typeof raw.ringText === 'string' ? raw.ringText : '• PREMIUM DESIGN',
              centerText: typeof raw.centerText === 'string' ? raw.centerText : undefined,
              centerSubtext: typeof raw.centerSubtext === 'string' ? raw.centerSubtext : undefined,
              centerMarkSvg: typeof raw.centerMarkSvg === 'string' ? raw.centerMarkSvg : undefined,
              size: stampSize,
              bg: typeof raw.bg === 'string' ? raw.bg : typeof raw.fill === 'string' ? raw.fill : '#26282D',
              bgOpacity: raw.bgOpacity !== undefined ? Number(raw.bgOpacity) : raw.opacity !== undefined ? Number(raw.opacity) : 0.9,
              borderColor: typeof raw.borderColor === 'string' ? raw.borderColor : typeof raw.stroke === 'string' ? raw.stroke : '#15161A',
              borderWidth: raw.borderWidth !== undefined ? Number(raw.borderWidth) : raw.strokeWidth !== undefined ? Number(raw.strokeWidth) : 4,
              ringTextColor: typeof raw.ringTextColor === 'string' ? raw.ringTextColor : '#FFFFFF',
              centerTextColor: typeof raw.centerTextColor === 'string' ? raw.centerTextColor : '#FFFFFF',
              fontFamily: typeof raw.fontFamily === 'string' ? raw.fontFamily : 'Poppins',
              ringFontSize: raw.ringFontSize !== undefined ? Number(raw.ringFontSize) : undefined,
              centerFontSize: raw.centerFontSize !== undefined ? Number(raw.centerFontSize) : undefined,
              repeat: raw.repeat !== undefined ? Number(raw.repeat) : undefined,
            })
            built.push(
              createImageElement(stampUrl, stampSize, stampSize, {
                ...common,
                width: stampSize,
                height: stampSize,
                opacity: 1,
              })
            )
          } else if (t === 'chip_group' && Array.isArray(raw.chips)) {
            const chipEls = buildChipGroupElements({
              name: common.name || 'chip',
              x: common.x,
              y: common.y,
              width: common.width,
              chips: raw.chips as ChipSpecInput[],
              fontFamily: typeof raw.fontFamily === 'string' ? raw.fontFamily : 'Poppins',
              fontSize: raw.fontSize !== undefined ? Number(raw.fontSize) : 21,
              pillHeight: raw.pillHeight !== undefined ? Number(raw.pillHeight) : undefined,
              padX: raw.padX !== undefined ? Number(raw.padX) : 24,
              gap: raw.gap !== undefined ? Number(raw.gap) : 16,
              rowGap: raw.rowGap !== undefined ? Number(raw.rowGap) : 18,
              defaultFill: typeof raw.fill === 'string' ? raw.fill : '#FFFFFF',
              defaultStroke: typeof raw.stroke === 'string' ? raw.stroke : 'transparent',
              defaultTextColor: typeof raw.color === 'string' ? raw.color : '#111827',
              defaultOpacity: raw.opacity !== undefined ? Number(raw.opacity) : 0.88,
              shadow: raw.shadow ? parseShadow(raw.shadow) : undefined,
            })
            built.push(...chipEls)
          } else if (t === 'curve_line') {
            const pts = Array.isArray(raw.points)
              ? (raw.points as unknown[])
                  .filter((p): p is [number, number] => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
                  .map((p) => [Number(p[0]), Number(p[1])] as [number, number])
              : undefined
            const curveH = common.height || common.width
            const curveUrl = buildCurveLineSvgDataUrl({
              width: common.width,
              height: curveH,
              pathData: typeof raw.pathData === 'string' ? raw.pathData : undefined,
              points: pts,
              stroke: typeof raw.stroke === 'string' ? raw.stroke : typeof raw.color === 'string' ? raw.color : '#FFFFFF',
              strokeWidth: raw.strokeWidth !== undefined ? Number(raw.strokeWidth) : 6,
              dashed: Boolean(raw.dashed),
              opacity: common.opacity,
            })
            if (curveUrl) {
              built.push(
                createImageElement(curveUrl, common.width, curveH, {
                  ...common,
                  name: common.name?.startsWith('decor-') ? common.name : `decor-${common.name || 'curve-line'}`,
                  height: curveH,
                  opacity: 1,
                })
              )
            }
          } else if (t === 'slide_preview') {
            const srcDesignId = typeof raw.design_id === 'string' ? raw.design_id.trim() : ''
            const slideNum = Number(raw.slide_number ?? raw.slide) || 1
            if (srcDesignId) {
              const rendered = await renderEmbeddedSlideBytes(srcDesignId, slideNum, Math.min(1200, Math.max(480, Math.round(common.width * 2))))
              if (rendered) {
                const stored = await storeBinaryMedia({
                  bytes: rendered.bytes,
                  declaredMime: 'image/png',
                  filename: `slide-prev-${srcDesignId.slice(-6)}-s${slideNum}.png`,
                  ownerId: auth.userId,
                  saveToCatalog: false,
                })
                const prevH = common.height || Math.round((common.width * rendered.height) / Math.max(1, rendered.width))
                if (typeof raw.borderColor === 'string' && raw.borderColor.trim()) {
                  built.push(
                    createShapeElement('rect', {
                      name: `${common.name || 'slide-preview'}-border`,
                      x: common.x,
                      y: common.y,
                      width: common.width,
                      height: prevH,
                      cornerRadius: raw.radius !== undefined ? Number(raw.radius) : 14,
                      fill: '#FFFFFF',
                      stroke: raw.borderColor.trim(),
                      strokeWidth: Number(raw.borderWidth) || 1.5,
                      shadow: raw.shadow ? common.shadow : { enabled: true, color: 'rgba(15,23,42,0.10)', blur: 20, offsetX: 0, offsetY: 10 },
                    })
                  )
                }
                built.push(
                  createImageElement(stored.url, rendered.width, rendered.height, {
                    ...common,
                    height: prevH,
                    radius: raw.radius !== undefined ? Number(raw.radius) : 14,
                    shadow: raw.borderColor ? NO_SHADOW : (raw.shadow ? common.shadow : { enabled: true, color: 'rgba(15,23,42,0.10)', blur: 20, offsetX: 0, offsetY: 10 }),
                  })
                )
              }
            }
          } else if (t === 'device_mockup') {
            const preset = (AVAILABLE_DEVICE_MOCKUPS.includes(String(raw.preset) as DeviceMockupPreset)
              ? String(raw.preset)
              : 'macbook-pro-angled') as DeviceMockupPreset
            let screenBytes: Buffer | null = null
            const srcDesignId = typeof raw.design_id === 'string' ? raw.design_id.trim() : ''
            if (srcDesignId) {
              const rendered = await renderEmbeddedSlideBytes(srcDesignId, Number(raw.slide_number ?? raw.slide) || 1, 1200)
              if (rendered) screenBytes = rendered.bytes
            }
            if (!screenBytes) {
              const resolvedSrc =
                (typeof raw.asset_id === 'string' ? assetMap.get(raw.asset_id.trim()) : undefined) ||
                (typeof raw.src === 'string' ? raw.src.trim() : '')
              if (resolvedSrc) {
                try {
                  screenBytes = (await loadImageSourceBytes(resolvedSrc, mediaOwnerScope)).bytes
                } catch {
                  screenBytes = null
                }
              }
            }
            if (screenBytes) {
              const customQuad = Array.isArray(raw.quad) && raw.quad.length === 4 ? (raw.quad as Quad2D) : undefined
              const mockup = await renderDeviceMockupPng({
                preset,
                screenBytes,
                urlText: typeof raw.urlText === 'string' ? raw.urlText : undefined,
                customQuad,
              })
              const stored = await storeBinaryMedia({
                bytes: mockup.bytes,
                declaredMime: 'image/png',
                filename: `mockup-${preset}-${Date.now().toString(36)}.png`,
                ownerId: auth.userId,
                saveToCatalog: false,
              })
              const targetH = common.height || Math.round((common.width * mockup.height) / Math.max(1, mockup.width))
              built.push(
                createImageElement(stored.url, mockup.width, mockup.height, {
                  ...common,
                  height: targetH,
                })
              )
            }
          } else if (t === 'masked_image') {
            const resolvedSrc =
              (typeof raw.asset_id === 'string' ? assetMap.get(raw.asset_id.trim()) : undefined) ||
              (typeof raw.src === 'string' ? raw.src.trim() : '')
            if (resolvedSrc) {
              try {
                const loaded = await loadImageSourceBytes(resolvedSrc, mediaOwnerScope)
                const maskH = common.height || common.width
                const rendered = await renderMaskedPhotoPng({
                  width: common.width,
                  height: maskH,
                  photoBytes: loaded.bytes,
                  ...(raw.photoRect && typeof raw.photoRect === 'object'
                    ? { photoRect: raw.photoRect as { x: number; y: number; width: number; height: number } }
                    : {}),
                  ...(typeof raw.bgFill === 'string' && raw.bgFill.trim() ? { bgFill: raw.bgFill.trim() } : {}),
                  ...(raw.duotone && typeof raw.duotone === 'object'
                    ? { duotone: raw.duotone as { shadowColor: string; highlightColor: string; intensity?: number } }
                    : {}),
                  ...(raw.fadeToColor && typeof raw.fadeToColor === 'object'
                    ? { fadeToColor: raw.fadeToColor as { color: string; direction?: 'bottom' | 'top' | 'left' | 'right'; start?: number; end?: number } }
                    : {}),
                  ...(typeof raw.brightness === 'number' ? { brightness: raw.brightness } : {}),
                  ...(typeof raw.saturation === 'number' ? { saturation: raw.saturation } : {}),
                  ...(typeof raw.contrast === 'number' ? { contrast: raw.contrast } : {}),
                  ...(raw.clipCircle && typeof raw.clipCircle === 'object'
                    ? { clipCircle: raw.clipCircle as { cx: number; cy: number; r: number } }
                    : {}),
                  ...(raw.excludeCircle && typeof raw.excludeCircle === 'object'
                    ? { excludeCircle: raw.excludeCircle as { cx: number; cy: number; r: number } }
                    : {}),
                })
                const stored = await storeBinaryMedia({
                  bytes: rendered.bytes,
                  declaredMime: 'image/png',
                  filename: `masked-${Date.now().toString(36)}.png`,
                  ownerId: auth.userId,
                  saveToCatalog: false,
                })
                built.push(
                  createImageElement(stored.url, rendered.width, rendered.height, {
                    ...common,
                    name: common.name?.startsWith('decor-') ? common.name : (raw.decorative !== false ? `decor-${common.name || 'masked-image'}` : common.name),
                    height: maskH,
                  })
                )
              } catch {
                // skip failed masked image load
              }
            }
          } else if (t === 'polygon_custom' || (t === 'polygon' && Array.isArray(raw.points))) {
            const pts = Array.isArray(raw.points)
              ? (raw.points as unknown[])
                  .filter((p): p is [number, number] => Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])))
                  .map((p) => [Number(p[0]), Number(p[1])] as [number, number])
              : []
            const fillGradient = parseGradient(raw.fillGradient)
            const sw = Number(raw.strokeWidth) || 0
            const polyUrl = buildCustomPolygonSvgDataUrl({
              points: pts,
              width: common.width,
              height: common.height || common.width,
              normalized: typeof raw.normalized === 'boolean' ? raw.normalized : undefined,
              fill: typeof raw.fill === 'string' ? raw.fill : 'transparent',
              fillGradient,
              stroke: typeof raw.stroke === 'string' ? raw.stroke : 'transparent',
              strokeWidth: sw,
              strokeLinejoin: raw.strokeLinejoin === 'round' || raw.strokeLinejoin === 'bevel' ? raw.strokeLinejoin : 'miter',
            })
            if (polyUrl) {
              const pad = Math.ceil(sw * 1.2)
              built.push(
                createImageElement(polyUrl, common.width + pad * 2, (common.height || common.width) + pad * 2, {
                  ...common,
                  x: common.x - pad,
                  y: common.y - pad,
                  width: common.width + pad * 2,
                  height: (common.height || common.width) + pad * 2,
                })
              )
            }
          } else if (t === 'svg') {
            const rawSvg = typeof raw.svg === 'string' ? raw.svg : ''
            const svgH = common.height || common.width
            const svgDataUrl = sanitizeInlineSvgToDataUrl(rawSvg, common.width, svgH)
            if (svgDataUrl) {
              built.push(
                createImageElement(svgDataUrl, common.width, svgH, {
                  ...common,
                  height: svgH,
                })
              )
            }
          } else if (['rect', 'ellipse', 'triangle', 'star', 'polygon', 'path'].includes(t)) {
            const fillGradient = parseGradient(raw.fillGradient)
            built.push(
              createShapeElement(t as 'rect' | 'ellipse' | 'triangle' | 'star' | 'polygon' | 'path', {
                ...common,
                fill: typeof raw.fill === 'string' ? raw.fill : '#00C4CC',
                ...(fillGradient ? { fillGradient } : {}),
                stroke: typeof raw.stroke === 'string' ? raw.stroke : 'transparent',
                strokeWidth: Number(raw.strokeWidth) || 0,
                cornerRadius: Number(raw.cornerRadius) || 0,
                ...(t === 'path' && typeof raw.pathData === 'string' ? { pathData: raw.pathData } : {}),
                ...(raw.numPoints ? { numPoints: Number(raw.numPoints) } : {}),
                ...(raw.innerRatio ? { innerRatio: Number(raw.innerRatio) } : {}),
                ...(raw.sides ? { sides: Number(raw.sides) } : {}),
              })
            )
          } else if (t === 'frame') {
            let resolvedSrc =
              (typeof raw.asset_id === 'string' ? assetMap.get(raw.asset_id.trim()) : undefined) ||
              (typeof raw.src === 'string' ? raw.src.trim() : '')
            const shape = (['rect', 'ellipse', 'triangle', 'hexagon', 'circle'].includes(String(raw.frameShape))
              ? String(raw.frameShape)
              : 'circle') as FrameShape
            const frameH = common.height || common.width
            let natW = common.width
            let natH = frameH

            // Optional focal-point/zoom cover-crop OR real dimension probing so non-square photos never stretch
            if (resolvedSrc) {
              const hasCrop =
                raw.focalX !== undefined ||
                raw.focalY !== undefined ||
                (raw.zoom !== undefined && Number(raw.zoom) > 1.01)
              if (hasCrop) {
                const cropped = await cropImageForFrame({
                  src: resolvedSrc,
                  targetWidth: common.width,
                  targetHeight: frameH,
                  focalX: raw.focalX !== undefined ? Number(raw.focalX) : 0.5,
                  focalY: raw.focalY !== undefined ? Number(raw.focalY) : 0.5,
                  zoom: raw.zoom !== undefined ? Number(raw.zoom) : 1,
                  ownerId: auth.userId,
                })
                if (cropped) {
                  resolvedSrc = cropped.url
                  natW = cropped.width
                  natH = cropped.height
                }
              } else {
                const probed = await probeImageDimensions(resolvedSrc, mediaOwnerScope)
                if (probed) {
                  natW = probed.width
                  natH = probed.height
                }
              }
            }

            const frameEl = createFrameElement(shape, {
              ...common,
              height: frameH,
              src: resolvedSrc,
              naturalWidth: natW,
              naturalHeight: natH,
              fill: typeof raw.fill === 'string' ? raw.fill : '#1E293B',
              radius: Number(raw.radius) || 0,
            })

            // Optional integrated border & concentric rings — wrapped in a single draggable GroupElement!
            const ringSpecs: { offset: number; stroke: string; strokeWidth: number; opacity: number }[] = []
            if (typeof raw.borderColor === 'string' && raw.borderColor.trim()) {
              const bw = Math.max(1, Number(raw.borderWidth) || 3)
              ringSpecs.push({
                offset: Number.isFinite(Number(raw.borderOffset)) ? Number(raw.borderOffset) : Math.ceil(bw / 2) + 2,
                stroke: raw.borderColor.trim(),
                strokeWidth: bw,
                opacity: raw.borderOpacity !== undefined ? Math.min(1, Math.max(0.05, Number(raw.borderOpacity))) : 0.95,
              })
            }
            if (raw.outerRing && typeof raw.outerRing === 'object') {
              const or = raw.outerRing as Record<string, unknown>
              ringSpecs.push({
                offset: Number.isFinite(Number(or.offset)) ? Number(or.offset) : 18,
                stroke: typeof or.color === 'string' ? or.color : typeof or.stroke === 'string' ? or.stroke : '#FFFFFF',
                strokeWidth: Number(or.strokeWidth) || 2,
                opacity: or.opacity !== undefined ? Math.min(1, Math.max(0.05, Number(or.opacity))) : 0.8,
              })
            }
            if (Array.isArray(raw.rings)) {
              for (const rg of raw.rings as Record<string, unknown>[]) {
                if (!rg || typeof rg !== 'object') continue
                ringSpecs.push({
                  offset: Number.isFinite(Number(rg.offset)) ? Number(rg.offset) : 10,
                  stroke: typeof rg.color === 'string' ? rg.color : typeof rg.stroke === 'string' ? rg.stroke : '#FFFFFF',
                  strokeWidth: Number(rg.strokeWidth) || 2,
                  opacity: rg.opacity !== undefined ? Math.min(1, Math.max(0.05, Number(rg.opacity))) : 0.85,
                })
              }
            }

            if (ringSpecs.length > 0 && (shape === 'circle' || shape === 'ellipse' || shape === 'rect')) {
              const ringShapeType = shape === 'rect' ? 'rect' : 'ellipse'
              const ringEls = ringSpecs
                .sort((a, b) => b.offset - a.offset)
                .map((rg, ri) =>
                  createShapeElement(ringShapeType, {
                    name: `${common.name || 'frame'}-ring-${ri + 1}`,
                    x: common.x - rg.offset,
                    y: common.y - rg.offset,
                    width: common.width + rg.offset * 2,
                    height: frameH + rg.offset * 2,
                    fill: 'transparent',
                    stroke: rg.stroke,
                    strokeWidth: rg.strokeWidth,
                    cornerRadius: shape === 'rect' ? (Number(raw.radius) || 0) + rg.offset : 0,
                    opacity: rg.opacity,
                    shadow: NO_SHADOW,
                  })
                )
              const grp = createGroupElement([...ringEls, frameEl])
              if (common.name) grp.name = common.name
              built.push(grp)
            } else {
              built.push(frameEl)
            }
          } else if (t === 'line') {
            built.push(
              createLineElement({
                ...common,
                height: 0,
                stroke: typeof raw.stroke === 'string' ? raw.stroke : '#111827',
                strokeWidth: Number(raw.strokeWidth) || 4,
                dashed: Boolean(raw.dashed),
                arrowStart: Boolean(raw.arrowStart),
                arrowEnd: Boolean(raw.arrowEnd),
              })
            )
          } else if (t === 'text') {
            const fillGradient = parseGradient(raw.fillGradient)
            const spans: TextSpan[] | undefined = Array.isArray(raw.spans)
              ? (raw.spans as Record<string, unknown>[])
                  .filter((sp) => typeof sp?.text === 'string')
                  .map((sp) => ({
                    text: String(sp.text),
                    ...(typeof sp.bold === 'boolean' ? { bold: sp.bold } : {}),
                    ...(typeof sp.italic === 'boolean' ? { italic: sp.italic } : {}),
                    ...(typeof sp.underline === 'boolean' ? { underline: sp.underline } : {}),
                    ...(typeof sp.strike === 'boolean' ? { strike: sp.strike } : {}),
                    ...(typeof sp.color === 'string' ? { color: sp.color } : {}),
                    ...(typeof sp.link === 'string' && /^https?:\/\//i.test(sp.link.trim()) ? { link: sp.link.trim() } : {}),
                  }))
              : undefined
            const fullText = spans && spans.length > 0 ? spans.map((s) => s.text).join('') : String(raw.text ?? '')
            const effectVal =
              typeof raw.effect === 'string' && VALID_TEXT_EFFECTS.has(raw.effect as TextEffect)
                ? (raw.effect as TextEffect)
                : undefined
            built.push(
              createTextElement({
                ...common,
                text: fullText,
                ...(spans && spans.length > 0 ? { spans } : {}),
                fontSize: Math.min(320, Math.max(6, Number(raw.fontSize) || 36)),
                fontFamily: typeof raw.fontFamily === 'string' ? raw.fontFamily : 'Plus Jakarta Sans',
                bold: Boolean(raw.bold),
                italic: Boolean(raw.italic),
                underline: Boolean(raw.underline),
                strike: Boolean(raw.strike),
                uppercase: Boolean(raw.uppercase),
                fill: typeof raw.fill === 'string' ? raw.fill : '#111827',
                ...(fillGradient ? { fillGradient } : {}),
                align: (['left', 'center', 'right', 'justify'].includes(String(raw.align)) ? String(raw.align) : 'left') as 'left' | 'center' | 'right' | 'justify',
                lineHeight: Number(raw.lineHeight) || 1.2,
                letterSpacing: Number(raw.letterSpacing) || 0,
                ...(raw.curve ? { curve: Number(raw.curve) } : {}),
                ...(effectVal ? { effect: effectVal } : {}),
                ...(typeof raw.effectBackground === 'string' ? { effectBackground: raw.effectBackground } : {}),
                ...(raw.listStyle ? { listStyle: raw.listStyle as 'none' | 'bullet' | 'number' } : {}),
                ...(raw.direction === 'rtl' || raw.direction === 'ltr' ? { direction: raw.direction } : {}),
                autoFit: raw.autoFit !== false,
              })
            )
          } else if (t === 'icon') {
            const iconKey = String(raw.icon ?? raw.name ?? '').trim()
            const iconColor = typeof raw.color === 'string' && raw.color.trim() ? raw.color.trim() : typeof raw.fill === 'string' ? raw.fill.trim() : '#FFFFFF'
            const bgColorIcon = typeof raw.bg === 'string' && raw.bg.trim() ? raw.bg.trim() : undefined
            const useBrandColor = Boolean(raw.brandColor)
            let iconDataUrl = buildBrandIconDataUrl({
              name: iconKey,
              color: iconColor,
              strokeWidth: typeof raw.strokeWidth === 'number' ? raw.strokeWidth : 2.1,
              bg: bgColorIcon,
              brandColor: useBrandColor,
            })
            if (!iconDataUrl) {
              const lower = iconKey.toLowerCase()
              const fromCatalog = assetMap.get(lower) || assetMap.get(`icon-${lower}`)
              if (fromCatalog) iconDataUrl = recolorSvgDataUrl(fromCatalog, iconColor)
            }
            if (!iconDataUrl) continue
            const size = common.width || 32
            built.push(
              createImageElement(iconDataUrl, size, common.height || size, {
                ...common,
                width: size,
                height: common.height || size,
                radius: !useBrandColor && bgColorIcon ? Math.round(size / 2) : 0,
              })
            )
          } else if (t === 'sticker_text') {
            const textStr = String(raw.text ?? '').trim()
            if (!textStr) continue
            const stickerUrl = buildStickerTextDataUrl({
              text: textStr,
              width: common.width,
              height: common.height || 140,
              fontFamily: typeof raw.fontFamily === 'string' ? raw.fontFamily : 'Titan One',
              fontSize: Number(raw.fontSize) || 96,
              fill: typeof raw.fill === 'string' ? raw.fill : '#FFFDF4',
              strokeColor:
                typeof raw.strokeColor === 'string'
                  ? raw.strokeColor
                  : typeof raw.stroke === 'string'
                    ? raw.stroke
                    : '#1A1E28',
              strokeWidth: typeof raw.strokeWidth === 'number' ? raw.strokeWidth : undefined,
              letterSpacing: typeof raw.letterSpacing === 'number' ? raw.letterSpacing : 2,
              lineHeight: typeof raw.lineHeight === 'number' ? raw.lineHeight : 1.05,
              align: (['left', 'center', 'right'].includes(String(raw.align)) ? String(raw.align) : 'center') as 'left' | 'center' | 'right',
            })
            built.push(
              createImageElement(stickerUrl, common.width, common.height || 140, {
                ...common,
                height: common.height || 140,
              })
            )
          } else if (t === 'glass_card') {
            const cardRadius = Number(raw.cornerRadius ?? raw.radius ?? 22)
            const blurVal = Math.min(30, Math.max(4, Number(raw.blur) || 20))
            const tintColor = typeof raw.tint === 'string' && raw.tint.trim() ? raw.tint.trim() : typeof raw.fill === 'string' ? raw.fill : '#1C1814'
            const borderColor = typeof raw.borderColor === 'string' && raw.borderColor.trim() ? raw.borderColor.trim() : typeof raw.stroke === 'string' ? raw.stroke : '#E8DFCF'
            const borderW = Number(raw.strokeWidth) || 2
            const tintOpacity = raw.opacity !== undefined ? Math.min(0.95, Math.max(0.08, Number(raw.opacity))) : 0.52

            // Find underlying image layer (explicit source/asset_id OR largest image already placed behind card)
            let bgSrc =
              (typeof raw.asset_id === 'string' ? assetMap.get(raw.asset_id.trim()) : undefined) ||
              (typeof raw.source === 'string' ? raw.source.trim() : '')
            let bgX = 0
            let bgY = 0
            let bgW = width
            let bgH = height
            if (!bgSrc) {
              const prevImgs = built.filter((el): el is ImageElement => el.type === 'image' && Boolean(el.src))
              const bestImg = prevImgs.sort((a, b) => b.width * b.height - a.width * a.height)[0]
              if (bestImg) {
                bgSrc = bestImg.src
                bgX = bestImg.x
                bgY = bestImg.y
                bgW = bestImg.width
                bgH = bestImg.height
              }
            }

            if (bgSrc) {
              try {
                const loaded = await loadImageSourceBytes(bgSrc, mediaOwnerScope)
                // Normalize background to canvas dimensions first so crop coordinates align 1:1
                const resizedBg = await processImageSharp({
                  bytes: loaded.bytes,
                  resize: { width: Math.max(16, Math.round(bgW)), height: Math.max(16, Math.round(bgH)), fit: 'fill' },
                })
                const cropLeft = Math.max(0, Math.round(common.x - bgX))
                const cropTop = Math.max(0, Math.round(common.y - bgY))
                const cropW = Math.max(16, Math.min(Math.round(bgW) - cropLeft, Math.round(common.width)))
                const cropH = Math.max(16, Math.min(Math.round(bgH) - cropTop, Math.round(common.height)))
                const blurred = await processImageSharp({
                  bytes: resizedBg.bytes,
                  crop: { left: cropLeft, top: cropTop, width: cropW, height: cropH },
                  blur: blurVal,
                  brightness: typeof raw.brightness === 'number' ? raw.brightness : 0.72,
                  saturation: typeof raw.saturation === 'number' ? raw.saturation : 0.92,
                  ...(typeof raw.grain === 'number' ? { grain: raw.grain } : { grain: 0.03 }),
                })
                const storedGlass = await storeBinaryMedia({
                  bytes: blurred.bytes,
                  declaredMime: 'image/png',
                  filename: `glass-${Date.now().toString(36)}.png`,
                  ownerId: auth.userId,
                  saveToCatalog: false,
                })
                built.push(
                  createImageElement(storedGlass.url, common.width, common.height, {
                    ...common,
                    name: `${common.name || 'glass-card'}-blur`,
                    opacity: 1,
                    radius: cardRadius,
                  })
                )
              } catch {
                // fallback to pure translucent glass rect below
              }
            }

            const glassGrad = parseGradient(raw.fillGradient)
            built.push(
              createShapeElement('rect', {
                ...common,
                name: `${common.name || 'glass-card'}-tint`,
                fill: tintColor,
                ...(glassGrad ? { fillGradient: glassGrad } : {}),
                opacity: tintOpacity,
                stroke: borderColor,
                strokeWidth: borderW,
                cornerRadius: cardRadius,
                shadow: bgSrc ? NO_SHADOW : common.shadow,
              })
            )
          } else if (t === 'stack' && Array.isArray(raw.children)) {
            const stackDir = raw.direction === 'horizontal' ? 'horizontal' : 'vertical'
            const justify =
              raw.justify === 'center' || raw.justify === 'end' || raw.justify === 'space-between'
                ? raw.justify
                : 'start'
            const alignItems =
              raw.alignItems === 'center' || raw.alignItems === 'end'
                ? raw.alignItems
                : 'start'
            const pad = Number.isFinite(Number(raw.padding)) ? Math.max(0, Number(raw.padding)) : (stackDir === 'horizontal' ? 0 : 28)
            const gap = Number.isFinite(Number(raw.gap)) ? Math.max(0, Number(raw.gap)) : 14
            const dividerColor = typeof raw.dividerColor === 'string' && raw.dividerColor.trim() ? raw.dividerColor.trim() : null
            const dividerOpacity = raw.dividerOpacity !== undefined ? Math.min(1, Math.max(0.05, Number(raw.dividerOpacity))) : 0.45
            const children = raw.children as Record<string, unknown>[]
            const innerW = Math.max(40, common.width - pad * 2)

            // Optional container background box (height auto-computed if omitted)
            const startIdx = built.length
            const stackBuilt: AnyElement[] = []
            let cursorX = common.x + pad
            let cursorY = common.y + pad
            let maxRowH = 0

            for (let ci = 0; ci < children.length; ci++) {
              const ch = children[ci]
              const ct = String(ch.type || 'text')

              if (dividerColor && ci > 0 && stackDir === 'vertical' && ch.noDivider !== true) {
                stackBuilt.push(
                  createLineElement({
                    name: `${common.name || 'stack'}-div-${ci}`,
                    x: common.x + pad,
                    y: cursorY,
                    width: innerW,
                    height: 0,
                    stroke: dividerColor,
                    strokeWidth: Number(ch.dividerWidth) || 1,
                    opacity: dividerOpacity,
                    shadow: NO_SHADOW,
                  })
                )
                cursorY += Math.max(8, Math.round(gap * 0.85))
              }

              if (ct === 'text') {
                const fontSize = Math.min(320, Math.max(6, Number(ch.fontSize) || 20))
                const lineHeight = Number(ch.lineHeight) || 1.28
                const letterSpacing = Number(ch.letterSpacing) || 0
                const txtStr = String(ch.text ?? '')
                const autoTextW =
                  stackDir === 'horizontal' && !ch.width && justify !== 'start'
                    ? Math.min(innerW, Math.max(36, Math.ceil(txtStr.length * fontSize * (Boolean(ch.bold) ? 0.56 : 0.52) + 12)))
                    : Math.floor(innerW / Math.max(1, children.length))
                const chW = stackDir === 'horizontal' ? Math.max(30, Number(ch.width) || autoTextW) : Math.min(innerW, Number(ch.width) || innerW)
                const tempEl = createTextElement({
                  x: cursorX,
                  y: cursorY,
                  width: chW,
                  height: 40,
                  text: txtStr,
                  fontSize,
                  fontFamily: typeof ch.fontFamily === 'string' ? ch.fontFamily : 'Montserrat',
                  bold: Boolean(ch.bold),
                  italic: Boolean(ch.italic),
                  uppercase: Boolean(ch.uppercase),
                  fill: typeof ch.fill === 'string' ? ch.fill : '#FFFFFF',
                  align: (['left', 'center', 'right', 'justify'].includes(String(ch.align)) ? String(ch.align) : 'left') as 'left' | 'center' | 'right' | 'justify',
                  lineHeight,
                  letterSpacing,
                  shadow: parseShadow(ch.shadow),
                  autoFit: false,
                })
                const est = estimateTextHeight(tempEl)
                const chH = typeof ch.height === 'number' && ch.height > 0 ? ch.height : est.requiredHeight + 4
                tempEl.height = chH
                const chGrad = parseGradient(ch.fillGradient)
                if (chGrad) tempEl.fillGradient = chGrad
                if (typeof ch.name === 'string') tempEl.name = ch.name
                stackBuilt.push(tempEl)
                if (stackDir === 'vertical') cursorY += chH + gap
                else {
                  cursorX += chW + gap
                  maxRowH = Math.max(maxRowH, chH)
                }
              } else if (ct === 'pill') {
                const label = String(ch.text ?? '').trim()
                const fontSize = Math.min(64, Math.max(10, Number(ch.fontSize) || 22))
                const isBold = ch.bold !== false
                const padX = Math.max(14, Number(ch.padX) || 28)
                const chH = Math.max(32, Number(ch.height) || Math.round(fontSize * 2.4))
                const autoW = Math.ceil(label.length * fontSize * (isBold ? 0.62 : 0.56) + padX * 2)
                const chW = Math.min(innerW, Math.max(68, Number(ch.width) || autoW))
                const pillBg = createShapeElement('rect', {
                  name: `${typeof ch.name === 'string' ? ch.name : `stack-pill-${ci}`}-bg`,
                  x: cursorX,
                  y: cursorY,
                  width: chW,
                  height: chH,
                  cornerRadius: Math.round(chH / 2),
                  fill: typeof ch.fill === 'string' ? ch.fill : '#FFFFFF',
                  stroke: typeof ch.stroke === 'string' ? ch.stroke : 'transparent',
                  strokeWidth: Number(ch.strokeWidth) || 0,
                  opacity: ch.opacity !== undefined ? Number(ch.opacity) : 1,
                  shadow: ch.shadow ? parseShadow(ch.shadow) : NO_SHADOW,
                })
                const pillTxt = createTextElement({
                  name: `${typeof ch.name === 'string' ? ch.name : `stack-pill-${ci}`}-txt`,
                  x: cursorX,
                  y: cursorY + Math.round((chH - fontSize * 1.2) / 2),
                  width: chW,
                  height: Math.round(fontSize * 1.3),
                  text: label,
                  fontFamily: typeof ch.fontFamily === 'string' ? ch.fontFamily : 'Inter',
                  fontSize,
                  bold: isBold,
                  fill: typeof ch.textColor === 'string' ? ch.textColor : typeof ch.color === 'string' ? ch.color : '#111111',
                  align: 'center',
                  autoFit: false,
                  shadow: NO_SHADOW,
                })
                const pillGrp = createGroupElement([pillBg, pillTxt])
                if (typeof ch.name === 'string') pillGrp.name = ch.name
                stackBuilt.push(pillGrp)
                if (stackDir === 'vertical') cursorY += chH + gap
                else {
                  cursorX += chW + gap
                  maxRowH = Math.max(maxRowH, chH)
                }
              } else if (ct === 'icon') {
                const iconSize = Number(ch.width) || Number(ch.size) || 24
                const iconColor = typeof ch.color === 'string' ? ch.color : '#FFFFFF'
                const useBrandColor = Boolean(ch.brandColor)
                const iconUrl = buildBrandIconDataUrl({
                  name: String(ch.icon ?? ch.name ?? 'star'),
                  color: iconColor,
                  bg: typeof ch.bg === 'string' ? ch.bg : undefined,
                  brandColor: useBrandColor,
                })
                if (iconUrl) {
                  stackBuilt.push(
                    createImageElement(iconUrl, iconSize, iconSize, {
                      name: typeof ch.name === 'string' ? ch.name : `stack-icon-${ci}`,
                      x: cursorX,
                      y: cursorY,
                      width: iconSize,
                      height: iconSize,
                      shadow: NO_SHADOW,
                    })
                  )
                  if (stackDir === 'vertical') cursorY += iconSize + gap
                  else {
                    cursorX += iconSize + gap
                    maxRowH = Math.max(maxRowH, iconSize)
                  }
                }
              } else if (ct === 'svg') {
                const chW = Math.max(12, Number(ch.width) || 64)
                const chH = Math.max(12, Number(ch.height) || 36)
                const svgUrl = typeof ch.svg === 'string' ? sanitizeInlineSvgToDataUrl(ch.svg, chW, chH) : null
                if (svgUrl) {
                  stackBuilt.push(
                    createImageElement(svgUrl, chW, chH, {
                      name: typeof ch.name === 'string' ? ch.name : `stack-svg-${ci}`,
                      x: cursorX,
                      y: cursorY,
                      width: chW,
                      height: chH,
                      shadow: NO_SHADOW,
                    })
                  )
                  if (stackDir === 'vertical') cursorY += chH + gap
                  else {
                    cursorX += chW + gap
                    maxRowH = Math.max(maxRowH, chH)
                  }
                }
              } else if (ct === 'image') {
                const chSrc =
                  (typeof ch.asset_id === 'string' ? assetMap.get(ch.asset_id.trim()) : undefined) ||
                  (typeof ch.src === 'string' ? ch.src.trim() : '')
                const chW = Math.max(12, Number(ch.width) || 64)
                const chH = Math.max(12, Number(ch.height) || 36)
                if (chSrc) {
                  stackBuilt.push(
                    createImageElement(chSrc, chW, chH, {
                      name: typeof ch.name === 'string' ? ch.name : `stack-img-${ci}`,
                      x: cursorX,
                      y: cursorY,
                      width: chW,
                      height: chH,
                      radius: Number(ch.radius) || 0,
                      shadow: NO_SHADOW,
                    })
                  )
                  if (stackDir === 'vertical') cursorY += chH + gap
                  else {
                    cursorX += chW + gap
                    maxRowH = Math.max(maxRowH, chH)
                  }
                }
              } else if (ct === 'rect' || ct === 'line') {
                const chW = Math.min(innerW, Number(ch.width) || innerW)
                const chH = ct === 'line' ? 0 : Math.max(4, Number(ch.height) || 40)
                if (ct === 'line') {
                  stackBuilt.push(
                    createLineElement({
                      x: cursorX,
                      y: cursorY,
                      width: chW,
                      height: 0,
                      stroke: typeof ch.stroke === 'string' ? ch.stroke : '#FFFFFF',
                      strokeWidth: Number(ch.strokeWidth) || 1,
                      opacity: ch.opacity !== undefined ? Number(ch.opacity) : 0.6,
                      shadow: NO_SHADOW,
                    })
                  )
                } else {
                  stackBuilt.push(
                    createShapeElement('rect', {
                      x: cursorX,
                      y: cursorY,
                      width: chW,
                      height: chH,
                      fill: typeof ch.fill === 'string' ? ch.fill : 'rgba(255,255,255,0.1)',
                      stroke: typeof ch.stroke === 'string' ? ch.stroke : 'transparent',
                      strokeWidth: Number(ch.strokeWidth) || 0,
                      cornerRadius: Number(ch.cornerRadius) || 10,
                      shadow: NO_SHADOW,
                    })
                  )
                }
                if (stackDir === 'vertical') cursorY += Math.max(2, chH) + gap
                else {
                  cursorX += chW + gap
                  maxRowH = Math.max(maxRowH, chH)
                }
              }
            }

            // Post-pass horizontal justify & cross-axis alignItems (group-safe for pill children!)
            const shiftEl = (el: AnyElement, dx: number, dy: number) => {
              el.x += dx
              el.y += dy
              if (el.type === 'group' && Array.isArray(el.children)) {
                for (const c of el.children) shiftEl(c, dx, dy)
              }
            }
            if (stackDir === 'horizontal' && stackBuilt.length > 0) {
              const usedW = Math.max(0, cursorX - (common.x + pad) - gap)
              const freeW = innerW - usedW
              if (justify === 'center' && freeW > 0) {
                const dx = Math.round(freeW / 2)
                for (const el of stackBuilt) shiftEl(el, dx, 0)
              } else if (justify === 'end' && freeW > 0) {
                const dx = Math.round(freeW)
                for (const el of stackBuilt) shiftEl(el, dx, 0)
              } else if (justify === 'space-between' && stackBuilt.length > 1 && freeW > 0) {
                const totalChildrenW = stackBuilt.reduce((acc, el) => acc + el.width, 0)
                const stepGap = (innerW - totalChildrenW) / (stackBuilt.length - 1)
                let curX = common.x + pad
                for (const el of stackBuilt) {
                  shiftEl(el, Math.round(curX) - el.x, 0)
                  curX += el.width + stepGap
                }
              }
              const boxH = Math.max(maxRowH, (common.height || 0) - pad * 2)
              if (alignItems === 'center') {
                for (const el of stackBuilt) {
                  const targetY = Math.round(common.y + pad + Math.max(0, (boxH - el.height) / 2))
                  shiftEl(el, 0, targetY - el.y)
                }
              } else if (alignItems === 'end') {
                for (const el of stackBuilt) {
                  const targetY = Math.round(common.y + pad + Math.max(0, boxH - el.height))
                  shiftEl(el, 0, targetY - el.y)
                }
              }
            }

            built.push(...stackBuilt)

            if (typeof raw.bg === 'string' && raw.bg.trim()) {
              const totalH = stackDir === 'vertical' ? Math.max(common.height || 0, cursorY - common.y - gap + pad) : Math.max(common.height || 0, maxRowH + pad * 2)
              built.splice(
                startIdx,
                0,
                createShapeElement('rect', {
                  ...common,
                  name: `${common.name || 'stack'}-bg`,
                  height: totalH,
                  fill: raw.bg.trim(),
                  stroke: typeof raw.stroke === 'string' ? raw.stroke : 'transparent',
                  strokeWidth: Number(raw.strokeWidth) || 0,
                  cornerRadius: Number(raw.cornerRadius) || 16,
                })
              )
            }
          } else if (t === 'image') {
            const resolvedSrc =
              (typeof raw.asset_id === 'string' ? assetMap.get(raw.asset_id.trim()) : undefined) ||
              (typeof raw.src === 'string' ? raw.src.trim() : '')
            if (!resolvedSrc) continue
            built.push(
              createImageElement(resolvedSrc, common.width, common.height || common.width, {
                ...common,
                height: common.height || common.width,
                radius: Number(raw.radius) || 0,
                ...(typeof raw.brightness === 'number' ? { brightness: Math.min(100, Math.max(-100, raw.brightness)) } : {}),
                ...(typeof raw.contrast === 'number' ? { contrast: Math.min(100, Math.max(-100, raw.contrast)) } : {}),
                ...(typeof raw.saturation === 'number' ? { saturation: Math.min(100, Math.max(-100, raw.saturation)) } : {}),
                ...(typeof raw.filter === 'string' && raw.filter.trim() ? { filter: raw.filter.trim() } : {}),
                ...(typeof raw.filterIntensity === 'number' ? { filterIntensity: Math.min(100, Math.max(0, raw.filterIntensity)) } : {}),
                ...(typeof raw.flipH === 'boolean' ? { flipH: raw.flipH } : {}),
                ...(typeof raw.flipV === 'boolean' ? { flipV: raw.flipV } : {}),
                ...(typeof raw.maskShape === 'string' && raw.maskShape.trim() ? { maskShape: raw.maskShape.trim() } : {}),
                ...(typeof raw.maskSides === 'number' ? { maskSides: raw.maskSides } : {}),
                ...(typeof raw.maskInnerRatio === 'number' ? { maskInnerRatio: raw.maskInnerRatio } : {}),
                ...(typeof raw.alt === 'string' ? { alt: raw.alt.slice(0, 200) } : {}),
              })
            )
          } else if (t === 'styled_table') {
            const tbl = buildStyledTableElements({
              name: typeof raw.name === 'string' ? raw.name : 'stbl',
              x: common.x,
              y: common.y,
              width: common.width || 1600,
              ...(raw.height !== undefined && Number(raw.height) > 60 ? { height: Number(raw.height) } : {}),
              headers: Array.isArray(raw.headers) ? raw.headers.map(String) : ['Col 1', 'Col 2'],
              rows: Array.isArray(raw.rows) ? (raw.rows as StyledTableRowInput[]) : [],
              ...(Array.isArray(raw.colWidths) ? { colWidths: raw.colWidths.map(Number) } : {}),
              ...(Array.isArray(raw.colAligns) ? { colAligns: raw.colAligns as ('left' | 'center' | 'right')[] } : {}),
              ...(typeof raw.headerFill === 'string' ? { headerFill: raw.headerFill } : typeof raw.fill === 'string' ? { headerFill: raw.fill } : {}),
              ...(typeof raw.headerTextColor === 'string'
                ? { headerTextColor: raw.headerTextColor }
                : typeof raw.headerColor === 'string'
                  ? { headerTextColor: raw.headerColor }
                  : {}),
              ...(typeof raw.rowHeight === 'number' ? { rowHeight: raw.rowHeight } : {}),
              ...(typeof raw.headerHeight === 'number' ? { headerHeight: raw.headerHeight } : {}),
              ...(typeof raw.fontSize === 'number' ? { fontSize: raw.fontSize } : {}),
            })
            built.push(...tbl.elements)
          } else if (t === 'executive_line_chart') {
            const chartEls = buildExecutiveLineChartElements({
              name: typeof raw.name === 'string' ? raw.name : 'exec-chart',
              x: common.x,
              y: common.y,
              width: common.width || 1600,
              height: common.height || 460,
              labels: Array.isArray(raw.labels) ? raw.labels.map(String) : ['T1', 'T2', 'T3'],
              series: Array.isArray(raw.series) ? (raw.series as ExecutiveLineSeries[]) : [],
              ...(Array.isArray(raw.referenceLines) ? { referenceLines: raw.referenceLines as ExecutiveReferenceLine[] } : {}),
              ...(typeof raw.yMin === 'number' ? { yMin: raw.yMin } : {}),
              ...(typeof raw.yMax === 'number' ? { yMax: raw.yMax } : {}),
              ...(typeof raw.unit === 'string' ? { unit: raw.unit } : {}),
            })
            built.push(...chartEls)
          } else if (t === 'table') {
            const headers = Array.isArray(raw.headers) ? raw.headers.map(String) : ['Col 1', 'Col 2']
            const rowsData = Array.isArray(raw.rows) ? (raw.rows as unknown[][]).map((r) => r.map(String)) : []
            const cols = Math.max(1, headers.length)
            const rows = Math.max(2, rowsData.length + 1)
            const cells: TableCell[] = []
            for (let c = 0; c < cols; c++) cells.push({ text: headers[c] ?? '', bold: true })
            for (let r = 0; r < rows - 1; r++) {
              for (let c = 0; c < cols; c++) cells.push({ text: rowsData[r]?.[c] ?? '', bold: c === 0 })
            }
            built.push(
              createTableElement({
                ...common,
                rows,
                cols,
                cells,
                rowHeight: Math.max(36, Math.round((common.height || 240) / rows)),
                headerFill: typeof raw.fill === 'string' ? raw.fill : '#1E293B',
                textColor: typeof raw.stroke === 'string' ? raw.stroke : '#0F172A',
                fontSize: Number(raw.fontSize) || 18,
              })
            )
          } else if (t === 'chart') {
            const kind = (['bar', 'line', 'donut', 'scatter'].includes(String(raw.kind)) ? String(raw.kind) : 'bar') as ChartKind
            built.push(
              createChartElement(kind, {
                ...common,
                ...(Array.isArray(raw.labels) ? { labels: raw.labels.map(String) } : {}),
                ...(Array.isArray(raw.series)
                  ? {
                      series: (raw.series as { name?: string; color?: string; values?: number[] }[]).map((s, idx) => ({
                        name: String(s.name || `Series ${idx + 1}`),
                        color: String(s.color || ['#00C4CC', '#7D2AE8', '#F59E0B'][idx % 3]),
                        values: Array.isArray(s.values) ? s.values.map(Number) : [],
                      })),
                    }
                  : {}),
                fill: typeof raw.fill === 'string' ? raw.fill : '#FFFFFF',
              })
            )
          }
          if (raw.animation && typeof raw.animation === 'object') {
            const elemAnim = sanitizeAnimation(raw.animation)
            if (elemAnim) {
              for (let bi = beforeBuiltLen; bi < built.length; bi++) {
                built[bi].animation = { ...elemAnim }
              }
            }
          }
        }

          // Optional top-layer cinema film grain texture (`pattern: { kind: "grain" }`)
          if (slidePattern && typeof slidePattern === 'object' && (slidePattern as Record<string, unknown>).kind === 'grain') {
            const intensity = Number((slidePattern as Record<string, unknown>).intensity) || 0.08
            const grainDataUrl = await buildFilmGrainOverlayDataUrl(width, height, intensity)
            built.push(
              createImageElement(grainDataUrl, width, height, {
                name: 'cinema-film-grain',
                x: 0,
                y: 0,
                width,
                height,
                opacity: 1,
                shadow: NO_SHADOW,
              })
            )
          }

          let pageBg: Background = { type: 'solid', color: bgColor }
          if (slideBgGrad && typeof slideBgGrad === 'object') {
            const bg = slideBgGrad as Record<string, unknown>
            if (typeof bg.from === 'string' && typeof bg.to === 'string') {
              pageBg = {
                type: 'gradient',
                from: bg.from.trim(),
                to: bg.to.trim(),
                angle: Number.isFinite(Number(bg.angle)) ? Number(bg.angle) : 90,
              }
            }
          }
          let slidePage = createPage(pageBg)
          slidePage.elements = built
          if (typeof slideSpec.notes === 'string' && slideSpec.notes.trim()) {
            slidePage.notes = slideSpec.notes.trim()
          }
          const slideMotionPreset =
            (typeof slideSpec.motion_preset === 'string' && MOTION_PRESETS.some((m) => m.id === slideSpec.motion_preset)
              ? (slideSpec.motion_preset as MotionPresetId)
              : null) ??
            (typeof args.motion_preset === 'string' && MOTION_PRESETS.some((m) => m.id === args.motion_preset)
              ? (args.motion_preset as MotionPresetId)
              : null)
          if (slideMotionPreset) {
            const sp: AnimationSpeed = args.motion_speed === 'slow' || args.motion_speed === 'fast' ? args.motion_speed : 'medium'
            slidePage = applyMotionPreset(slidePage, slideMotionPreset, width, height, { speed: sp })
          }
          const slideTrans = sanitizePageTransition(slideSpec.transition ?? args.transition)
          if (slideTrans) slidePage.transition = slideTrans
          totalElements += slidePage.elements.length
          builtPages.push(slidePage)
        }

        // Optional save_as_template
        let savedTemplateCode: string | null = null
        if (args.save_as_template && typeof args.save_as_template === 'object') {
          const st = args.save_as_template as Record<string, unknown>
          const tplCode = String(st.code || `FREE-${Date.now().toString(36)}`)
            .toUpperCase()
            .replace(/[^A-Z0-9-_]/g, '-')
            .slice(0, 40)
          const admin = await isCallerAdmin(auth)
          const existingTpl = await naixteQuery<{ owner_id: string | null }>(
            `SELECT owner_id FROM naixte.slide_templates WHERE code = $1 LIMIT 1`,
            [tplCode]
          )
          const existingRow = existingTpl.rows[0]
          if (!admin && existingRow && (existingRow.owner_id === null || existingRow.owner_id !== auth.userId)) {
            return errText(`Template code "${tplCode}" is owned by another user or is a global template.`)
          }
          const tplOwner = admin ? null : auth.userId
          const slug = `naixte-${tplCode.toLowerCase()}-${Date.now().toString(36).slice(-4)}`
          const cat = ['social', 'presentation', 'print', 'logo', 'thumbnail'].includes(String(st.category))
            ? String(st.category)
            : builtPages.length > 1
              ? 'presentation'
              : 'social'
          const role = String(st.slide_role || 'cover').toLowerCase()
          const tTags = Array.isArray(st.tags) ? st.tags.map(String) : ['poster', 'freeform']

          await db.template.create({
            data: { slug, name: title, category: cat, width, height, pages: builtPages as unknown as object, accent: '#00C4CC' },
          })
          await naixteQuery(
            `INSERT INTO naixte.slide_templates (id, owner_id, code, title, slide_role, category, width, height, tags, canvix_template_slug, summary, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
             ON CONFLICT (code) DO UPDATE SET title = EXCLUDED.title, canvix_template_slug = EXCLUDED.canvix_template_slug, updated_at = NOW()`,
            [`naixte-${slug}`, tplOwner, tplCode, title, role, cat, width, height, tTags, slug, `${title} (${width}x${height}, ${builtPages.length} slide)`]
          )
          savedTemplateCode = tplCode
        }

        // Safe APPEND mode onto an existing deck (never deletes existing slides!)
        const appendDesignId = typeof args.append_to_design_id === 'string' ? args.append_to_design_id.trim() : ''
        if (appendDesignId) {
          const existing = await loadOwnedDesign(appendDesignId, auth)
          if (!existing) return errText(`Target deck not found or access denied: ${appendDesignId}`)
          const oldPages = (Array.isArray(existing.pages) ? existing.pages : []) as unknown as PageData[]
          const preSnap = await db.designVersion.create({
            data: {
              designId: existing.id,
              label: `Pre-Freeform Append (+${builtPages.length} slide)`,
              name: existing.name,
              width: existing.width,
              height: existing.height,
              pages: oldPages as unknown as object,
            },
          })
          const mergedPages = [...oldPages, ...builtPages]
          await db.design.update({
            where: { id: existing.id },
            data: { pages: mergedPages as unknown as object },
          })
          await emitLivePagesReplace(existing.id, mergedPages)
          await syncDeckIndex(existing.id, existing.ownerId, existing.name, existing.width, existing.height, mergedPages, null)
          await logAudit(auth, 'naixte_compose_freeform', existing.id, preSnap.id, `Appended ${builtPages.length} slide(s) (${totalElements} layers)`)

          return okJson({
            ok: true,
            mode: 'appended_to_deck',
            design_id: existing.id,
            title: existing.name,
            slides_added: builtPages.length,
            total_slides: mergedPages.length,
            elements: totalElements,
            rollback_version_id: preSnap.id,
            url: `/design/${existing.id}`,
          })
        }

        const targetDesignId = typeof args.target_design_id === 'string' ? args.target_design_id.trim() : ''
        if (targetDesignId) {
          const existing = await loadOwnedDesign(targetDesignId, auth)
          if (!existing) return errText(`Target worksheet not found or access denied: ${targetDesignId}`)
          const oldPages = (Array.isArray(existing.pages) ? existing.pages : []) as unknown as PageData[]
          const alignedPages: PageData[] = builtPages.map((p, idx) =>
            oldPages[idx] ? { ...p, id: oldPages[idx].id } : p
          )

          const preSnap = await db.designVersion.create({
            data: {
              designId: existing.id,
              label: `Pre-Freeform (${new Date().toISOString().slice(0, 16)})`,
              name: existing.name,
              width: existing.width,
              height: existing.height,
              pages: oldPages as unknown as object,
            },
          })
          const stampedAligned =
            alignedPages.length === 1
              ? await emitLiveProgressiveBuild(existing.id, oldPages, alignedPages, width, height)
              : await emitLivePagesReplace(existing.id, alignedPages, { prevPages: oldPages, width, height, rename: title !== existing.name ? title : undefined })
          await db.design.update({
            where: { id: existing.id },
            data: { name: title, width, height, pages: stampedAligned as unknown as object },
          })
          await syncDeckIndex(existing.id, existing.ownerId, title, width, height, stampedAligned, null, ['freeform', builtPages.length > 1 ? 'presentation' : 'poster'])
          await logAudit(auth, 'naixte_compose_freeform', existing.id, preSnap.id, `Composed "${title}" (${alignedPages.length} slides, ${totalElements} layers)`)

          return okJson({
            ok: true,
            mode: 'live_worksheet_updated',
            design_id: existing.id,
            title,
            slides: alignedPages.length,
            elements: totalElements,
            size: `${width}x${height}`,
            rollback_version_id: preSnap.id,
            ...(savedTemplateCode ? { saved_template_code: savedTemplateCode } : {}),
            url: `/design/${existing.id}`,
          })
        }

        const ownerId = await resolveOwnerIdForCreate(
          auth,
          typeof args.owner_username === 'string' ? args.owner_username : undefined
        )
        const created = await db.design.create({
          data: { name: title, width, height, pages: builtPages as unknown as object, source: 'naixte-mcp:freeform', ownerId },
        })
        const snap = await db.designVersion.create({
          data: { designId: created.id, label: 'Initial Freeform (NAIXTE MCP)', name: title, width, height, pages: builtPages as unknown as object },
        })
        await emitLivePagesReplace(created.id, builtPages)
        await syncDeckIndex(created.id, ownerId, title, width, height, builtPages, null, ['freeform', builtPages.length > 1 ? 'presentation' : 'poster'])
        await logAudit(auth, 'naixte_compose_freeform', created.id, snap.id, `Created freeform "${title}" (${builtPages.length} slides, ${totalElements} layers)`)

        return okJson({
          ok: true,
          mode: 'created_new',
          design_id: created.id,
          title,
          slides: builtPages.length,
          elements: totalElements,
          size: `${width}x${height}`,
          rollback_version_id: snap.id,
          ...(savedTemplateCode ? { saved_template_code: savedTemplateCode } : {}),
          editor_url: `/design/${created.id}`,
          url: `/design/${created.id}`,
        })
      },
    },

    {
      name: 'naixte_retheme_deck',
      description:
        '1-click Re-Theme an entire PPT/design deck (all slides, cards, text, vector icons, native tables, and native charts) to any of the 13+ brand profiles (e.g. presenton-executive, presenton-momentum, presenton-editorial, presenton-dynamic) LIVE on canvas with automatic rollback snapshot.',
      inputSchema: {
        type: 'object',
        required: ['design_id', 'brand_id'],
        properties: {
          design_id: { type: 'string', description: 'Target design ID (from naixte_get_active_worksheet or naixte_deck_list)' },
          brand_id: { type: 'string', description: 'Target brand profile ID (e.g. presenton-momentum, presenton-executive, presenton-editorial)' },
        },
      },
      handler: async (args, auth) => {
        const designId = String(args.design_id ?? '').trim()
        const brandId = String(args.brand_id ?? '').trim()
        if (!designId || !brandId) return errText('design_id and brand_id are required')

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const brand = await resolveBrandProfile(brandId, auth.userId)
        const oldPages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        if (oldPages.length === 0) return errText('Deck has no slides to re-theme')

        const preSnap = await db.designVersion.create({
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
        await db.design.update({
          where: { id: design.id },
          data: { pages: rethemed as unknown as object },
        })

        await emitLivePagesReplace(design.id, rethemed)
        await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, rethemed, brand.id)
        await logAudit(auth, 'naixte_retheme_deck', design.id, preSnap.id, `Re-themed ${rethemed.length} slides to "${brand.name}"`)

        return okJson({
          ok: true,
          design_id: design.id,
          brand_id: brand.id,
          brand_name: brand.name,
          slides: rethemed.length,
          rollback_version_id: preSnap.id,
          url: `/design/${design.id}`,
        })
      },
    },

    {
      name: 'naixte_reflow_slide',
      description:
        'In-Slide Switch Layout: transform a single slide into another layout preset (e.g. bullets -> bento_grid, bullets -> timeline, two_column -> comparison_matrix, kpi_grid -> metrics_chart) without retyping content. Updates LIVE on canvas with automatic rollback snapshot.',
      inputSchema: {
        type: 'object',
        required: ['design_id', 'slide', 'target_layout'],
        properties: {
          design_id: { type: 'string' },
          slide: { type: 'number', description: '1-based slide index to reflow' },
          target_layout: {
            type: 'string',
            enum: [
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
            ],
          },
          brand_id: { type: 'string', description: 'Optional brand profile ID (defaults to current deck brand)' },
        },
      },
      handler: async (args, auth) => {
        const VALID_LAYOUTS = new Set([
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
        const designId = String(args.design_id ?? '').trim()
        const slideNum = Math.max(1, Math.round(Number(args.slide) || 1))
        const targetLayout = String(args.target_layout ?? '').trim() as SlideLayoutPreset
        if (!designId || !targetLayout || !VALID_LAYOUTS.has(targetLayout)) {
          return errText(`design_id, slide, and valid target_layout are required (got "${targetLayout}")`)
        }

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const oldPages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        const idx = slideNum - 1
        if (idx < 0 || idx >= oldPages.length) {
          return errText(`Slide ${slideNum} out of range (deck has ${oldPages.length} slides)`)
        }

        // Resolve deck's current brand if not passed explicitly
        let brandId = typeof args.brand_id === 'string' && args.brand_id.trim() ? args.brand_id.trim() : undefined
        if (!brandId) {
          const idxRow = await naixteQuery<{ brand_profile_id: string | null }>(
            `SELECT brand_profile_id FROM naixte.deck_index WHERE canvix_design_id = $1 LIMIT 1`,
            [design.id]
          )
          brandId = idxRow.rows[0]?.brand_profile_id ?? undefined
        }
        const brand = await resolveBrandProfile(brandId, auth.userId)

        const preSnap = await db.designVersion.create({
          data: {
            designId: design.id,
            label: `Pre-Reflow Slide ${slideNum} → ${targetLayout}`,
            name: design.name,
            width: design.width,
            height: design.height,
            pages: oldPages as unknown as object,
          },
        })

        const stamp = nextServerHlc()
        const oldTarget = oldPages[idx]
        const tombstones: Record<string, string> = { ...(oldTarget.tombstones ?? {}) }
        for (const el of oldTarget.elements ?? []) tombstones[el.id] = stamp

        const reflowed = reflowSlidePage(oldTarget, targetLayout, brand, slideNum, oldPages.length, design.width, design.height)
        const stampedReflowed: PageData = {
          ...reflowed,
          tombstones,
          _pm: stamp,
          elements: reflowed.elements.map((e) => ({ ...e, _m: stamp })),
        }

        const nextPages = oldPages.map((p, i) => (i === idx ? stampedReflowed : p))

        await db.design.update({
          where: { id: design.id },
          data: { pages: nextPages as unknown as object },
        })

        await emitLivePagesReplace(design.id, nextPages, { alreadyStamped: true })
        await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, nextPages, brand.id)
        await logAudit(auth, 'naixte_reflow_slide', design.id, preSnap.id, `Reflowed slide ${slideNum} to "${targetLayout}"`)

        return okJson({
          ok: true,
          design_id: design.id,
          slide: slideNum,
          target_layout: targetLayout,
          brand_id: brand.id,
          rollback_version_id: preSnap.id,
          url: `/design/${design.id}`,
        })
      },
    },

    {
      name: 'naixte_brand_guard',
      description:
        'Audit a deck for Brand Kit compliance (off-brand colors, fonts, backgrounds), toggle Brand Lock on/off, and optionally auto-fix all off-brand elements live with a rollback snapshot.',
      inputSchema: {
        type: 'object',
        required: ['design_id'],
        properties: {
          design_id: { type: 'string' },
          brand_id: { type: 'string', description: 'Optional target brand ID (defaults to current deck brand)' },
          set_lock: { type: 'boolean', description: 'Optional: turn Brand Lock ON (true) or OFF (false)' },
          auto_fix: { type: 'boolean', description: 'Optional: automatically re-theme off-brand elements live' },
        },
      },
      handler: async (args, auth) => {
        const designId = String(args.design_id ?? '').trim()
        if (!designId) return errText('design_id is required')

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        let brandId = typeof args.brand_id === 'string' && args.brand_id.trim() ? args.brand_id.trim() : undefined
        const idxRes = await naixteQuery<{ brand_profile_id: string | null; brand_locked: boolean }>(
          `SELECT brand_profile_id, brand_locked FROM naixte.deck_index WHERE canvix_design_id = $1 LIMIT 1`,
          [design.id]
        )
        if (!brandId) brandId = idxRes.rows[0]?.brand_profile_id ?? undefined
        const brand = await resolveBrandProfile(brandId, auth.userId)

        let pages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        let rollbackVersionId: string | null = null

        if (args.auto_fix === true && pages.length > 0) {
          const snap = await db.designVersion.create({
            data: {
              designId: design.id,
              label: `Pre-Brand Guard Fix → ${brand.name}`,
              name: design.name,
              width: design.width,
              height: design.height,
              pages: pages as unknown as object,
            },
          })
          rollbackVersionId = snap.id
          pages = rethemeDeckPages(pages, brand)
          await db.design.update({ where: { id: design.id }, data: { pages: pages as unknown as object } })
          await emitLivePagesReplace(design.id, pages)
          await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, pages, brand.id)
        }

        let brandLocked = idxRes.rows[0]?.brand_locked ?? false
        if (typeof args.set_lock === 'boolean') {
          brandLocked = args.set_lock
          await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, pages, brand.id)
          await naixteQuery(
            `UPDATE naixte.deck_index SET brand_locked = $1, brand_profile_id = $2, updated_at = NOW() WHERE canvix_design_id = $3`,
            [brandLocked, brand.id, design.id]
          )
        }

        const report = auditBrandCompliance(pages, brand)
        await logAudit(
          auth,
          'naixte_brand_guard',
          design.id,
          rollbackVersionId,
          `Brand Guard ${brand.id}: ${report.score}% (${report.issueCount} issues, lock=${brandLocked ? 'ON' : 'OFF'})`
        )

        return okJson({
          ok: true,
          design_id: design.id,
          brand_locked: brandLocked,
          ...(rollbackVersionId ? { rollback_version_id: rollbackVersionId } : {}),
          audit: report,
        })
      },
    },

    {
      name: 'naixte_deck_approval',
      description:
        'Manage deck approval status (draft -> review -> approved) with reviewer notes. Automatically creates an "Approved Snapshot" version on approval and checks Brand Lock compliance first.',
      inputSchema: {
        type: 'object',
        required: ['design_id', 'status'],
        properties: {
          design_id: { type: 'string' },
          status: { type: 'string', enum: ['draft', 'review', 'approved'] },
          note: { type: 'string', description: 'Optional reviewer note or sign-off comment' },
          force: { type: 'boolean', description: 'Override Brand Lock compliance warning if needed' },
        },
      },
      handler: async (args, auth) => {
        const designId = String(args.design_id ?? '').trim()
        const status = String(args.status ?? '').trim()
        if (!designId || !['draft', 'review', 'approved'].includes(status)) {
          return errText('design_id and status (draft|review|approved) are required')
        }

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const pages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, pages, null)

        const idxRes = await naixteQuery<{ brand_profile_id: string | null; brand_locked: boolean }>(
          `SELECT brand_profile_id, brand_locked FROM naixte.deck_index WHERE canvix_design_id = $1 LIMIT 1`,
          [design.id]
        )
        const brandLocked = idxRes.rows[0]?.brand_locked ?? false

        if (status === 'approved' && brandLocked && !args.force) {
          const brand = await resolveBrandProfile(idxRes.rows[0]?.brand_profile_id ?? undefined, auth.userId)
          const audit = auditBrandCompliance(pages, brand)
          if (!audit.compliant) {
            return errText(
              `Brand Lock aktif: skor kepatuhan ${audit.score}% (${audit.issueCount} elemen di luar brand "${brand.name}"). Jalankan naixte_brand_guard(auto_fix: true) dulu atau set force: true.`
            )
          }
        }

        const note = typeof args.note === 'string' ? args.note.trim().slice(0, 300) : ''
        const approver = status === 'approved' ? auth.username || 'operator' : null

        await naixteQuery(
          `UPDATE naixte.deck_index
           SET approval_status = $1,
               approval_note = $2,
               approved_by = $3,
               approved_at = CASE WHEN $1 = 'approved' THEN NOW() ELSE NULL END,
               updated_at = NOW()
           WHERE canvix_design_id = $4`,
          [status, note, approver, design.id]
        )

        let approvedVersionId: string | null = null
        if (status === 'approved') {
          const snap = await db.designVersion.create({
            data: {
              designId: design.id,
              label: `Approved Snapshot (${approver})`,
              name: design.name,
              width: design.width,
              height: design.height,
              pages: pages as unknown as object,
            },
          })
          approvedVersionId = snap.id
        }

        await logAudit(auth, 'naixte_deck_approval', design.id, approvedVersionId, `Approval status -> ${status}${note ? ` (${note})` : ''}`)

        return okJson({
          ok: true,
          design_id: design.id,
          approval_status: status,
          approval_note: note,
          approved_by: approver,
          ...(approvedVersionId ? { approved_version_id: approvedVersionId } : {}),
        })
      },
    },

    {
      name: 'naixte_inspect_slide',
      description:
        'AI Visual & Layout QA Linter (0 vision tokens). Checks slide bounding-box overlaps, text overflow/clipping, off-canvas bleed, tiny fonts, and density score (0-100). Optionally auto-fixes layout issues live on canvas (auto_fix: true) and/or returns clean SVG snapshots (include_svg: true). Omit design_id to inspect the active worksheet.',
      inputSchema: {
        type: 'object',
        properties: {
          design_id: { type: 'string', description: 'Optional; defaults to active worksheet in browser' },
          slide_numbers: {
            type: 'array',
            items: { type: 'number' },
            description: 'Optional 1-based slide numbers to inspect (defaults to all slides)',
          },
          auto_fix: {
            type: 'boolean',
            description: 'Automatically fix off-canvas bleed, overflowing text, and simple text overlaps + broadcast live update',
          },
          design_type: {
            type: 'string',
            enum: ['auto', 'presentation', 'poster', 'social', 'diagram'],
            description: 'Canvas type for readability thresholds (auto detects diagram, portrait=poster, square=social, landscape=presentation)',
          },
          include_svg: {
            type: 'boolean',
            description: 'Include standalone SVG render per inspected slide (recommend specifying 1-3 slide_numbers to save tokens)',
          },
          include_png: {
            type: 'boolean',
            description: 'Render up to 3 inspected slides to PNG and attach real MCP image blocks so vision AI can see the design',
          },
          png_width: {
            type: 'number',
            description: 'Max width px for PNG vision preview (default 800, max 1600)',
          },
        },
      },
      handler: async (args, auth) => {
        let designId = typeof args.design_id === 'string' ? args.design_id.trim() : ''
        if (!designId) {
          const active = await getActiveWorksheetForAuth(auth)
          if (active?.design_id) designId = active.design_id
        }
        if (!designId) return errText('design_id is required (no active worksheet found)')

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        let pages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        if (!pages.length) return errText('Design has no slides to inspect')

        const slideNumbers = Array.isArray(args.slide_numbers)
          ? args.slide_numbers.map((n) => Math.floor(Number(n))).filter((n) => Number.isFinite(n) && n >= 1 && n <= pages.length)
          : undefined

        let rollbackVersionId: string | null = null
        let totalFixes = 0

        if (args.auto_fix === true) {
          const targetIdxSet = new Set(
            slideNumbers && slideNumbers.length > 0 ? slideNumbers.map((n) => n - 1) : pages.map((_, i) => i)
          )
          const fixedPages = pages.map((p, idx) => {
            if (!targetIdxSet.has(idx)) return p
            const res = autoFixSlidePage(p, design.width, design.height)
            totalFixes += res.fixesApplied
            return res.page
          })
          if (totalFixes > 0) {
            const snap = await db.designVersion.create({
              data: {
                designId: design.id,
                label: `Pre-Layout Auto-Fix (${totalFixes} fixes)`,
                name: design.name,
                width: design.width,
                height: design.height,
                pages: pages as unknown as object,
              },
            })
            rollbackVersionId = snap.id
            pages = fixedPages
            await db.design.update({ where: { id: design.id }, data: { pages: pages as unknown as object } })
            await emitLivePagesReplace(design.id, pages)
            await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, pages, null)
          }
        }

        const designType =
          args.design_type === 'presentation' ||
          args.design_type === 'poster' ||
          args.design_type === 'social' ||
          args.design_type === 'diagram'
            ? (args.design_type as InspectDesignType)
            : 'auto'
        const report = inspectDeckLayout(pages, design.width, design.height, {
          slideNumbers,
          includeSvg: args.include_svg === true,
          designType,
        })

        await logAudit(
          auth,
          'naixte_inspect_slide',
          design.id,
          rollbackVersionId,
          `Inspected ${report.slides.length} slide(s): score ${report.overallScore}/100, ${report.totalIssues} issue(s), autoFixes=${totalFixes}`
        )

        const mediaOwnerScope = auth.kind === 'user' ? auth.userId : null
        const elementsMap = report.slides.map((sl) => {
          const targetPage = pages[sl.slide - 1]
          return {
            slide: sl.slide,
            elements: (targetPage?.elements ?? []).slice(0, 80).map((el) => ({
              id: el.id,
              ...(el.name ? { name: el.name } : {}),
              type: el.type,
              x: Math.round(el.x),
              y: Math.round(el.y),
              w: Math.round(el.width),
              h: Math.round(el.height),
              ...(el.type === 'text' ? { text: el.text.slice(0, 60) } : {}),
            })),
          }
        })

        const content: NaixteContentBlock[] = [
          {
            type: 'text',
            text: JSON.stringify({
              ok: true,
              design_id: design.id,
              design_name: design.name,
              ...(totalFixes > 0 ? { fixes_applied: totalFixes, rollback_version_id: rollbackVersionId } : {}),
              report,
              elements_map: elementsMap,
            }),
          },
        ]

        if (args.include_png === true) {
          const maxW = Math.min(1600, Math.max(320, Number(args.png_width) || 800))
          for (const sl of report.slides.slice(0, 6)) {
            const targetPage = pages[sl.slide - 1]
            if (!targetPage) continue
            try {
              const png = await renderSlideToPng(targetPage, design.width, design.height, maxW, mediaOwnerScope)
              content.push({ type: 'image', data: png.base64, mimeType: 'image/png' })
            } catch {
              // non-fatal PNG render fallback
            }
          }
        }

        return { content }
      },
    },

    {
      name: 'naixte_comments',
      description:
        'Human-in-the-Loop comment bridge synced live with the editor Comment Pins. List open/resolved review threads, reply to human feedback after executing edits, resolve/reopen threads, or pin a new AI review note on a slide. Omit design_id to use the active worksheet.',
      inputSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          design_id: { type: 'string', description: 'Optional; defaults to active worksheet in browser' },
          action: { type: 'string', enum: ['list', 'create', 'reply', 'resolve', 'reopen'] },
          include_resolved: { type: 'boolean', description: 'For list: include resolved threads (default false)' },
          slide_number: { type: 'number', description: 'For create: 1-based slide number (or pass page_id)' },
          page_id: { type: 'string', description: 'For create: explicit pageId' },
          x: { type: 'number', description: 'For create: normalized X coordinate 0..1 (default 0.5)' },
          y: { type: 'number', description: 'For create: normalized Y coordinate 0..1 (default 0.2)' },
          element_id: { type: 'string', description: 'Optional elementId anchor for create' },
          parent_id: { type: 'string', description: 'For reply: root comment ID to reply to' },
          comment_id: { type: 'string', description: 'For resolve/reopen: comment ID' },
          body: { type: 'string', description: 'Comment text (for create/reply)' },
          author_name: { type: 'string', description: 'Display name (default "NAIXTE AI")' },
        },
      },
      handler: async (args, auth) => {
        let designId = typeof args.design_id === 'string' ? args.design_id.trim() : ''
        if (!designId) {
          const active = await getActiveWorksheetForAuth(auth)
          if (active?.design_id) designId = active.design_id
        }
        if (!designId) return errText('design_id is required (no active worksheet found)')

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const pages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        const pageIndexById = new Map<string, number>()
        pages.forEach((p, idx) => pageIndexById.set(p.id, idx + 1))

        const action = String(args.action ?? '').trim()
        const authorId = auth.userId ? `ai_${auth.userId.slice(0, 20)}` : 'naixte_ai_agent'
        const authorName =
          typeof args.author_name === 'string' && args.author_name.trim()
            ? args.author_name.trim().slice(0, 40)
            : 'NAIXTE AI'

        if (action === 'list') {
          const rows = await db.comment.findMany({
            where: { designId: design.id },
            orderBy: [{ createdAt: 'asc' }],
            take: 500,
          })
          const includeResolved = args.include_resolved === true
          const repliesByParent = new Map<string, typeof rows>()
          const roots: typeof rows = []
          for (const r of rows) {
            if (r.parentId) {
              const list = repliesByParent.get(r.parentId) ?? []
              list.push(r)
              repliesByParent.set(r.parentId, list)
            } else {
              roots.push(r)
            }
          }
          const threads = roots
            .filter((r) => includeResolved || !r.resolved)
            .map((r) => ({
              id: r.id,
              slide: pageIndexById.get(r.pageId) ?? null,
              page_id: r.pageId,
              x: r.x,
              y: r.y,
              element_id: r.elementId,
              author: r.authorName,
              body: r.body,
              resolved: r.resolved,
              created_at: r.createdAt.toISOString(),
              replies: (repliesByParent.get(r.id) ?? []).map((rep) => ({
                id: rep.id,
                author: rep.authorName,
                body: rep.body,
                created_at: rep.createdAt.toISOString(),
              })),
            }))

          return okJson({
            ok: true,
            design_id: design.id,
            open_count: roots.filter((r) => !r.resolved).length,
            total_threads: roots.length,
            threads,
          })
        }

        if (action === 'create' || action === 'reply') {
          const text = typeof args.body === 'string' ? args.body.trim().slice(0, 2000) : ''
          if (!text) return errText('body is required for create/reply')

          let pageId = typeof args.page_id === 'string' ? args.page_id.trim() : ''
          let x = typeof args.x === 'number' && Number.isFinite(args.x) ? Math.min(1, Math.max(0, args.x)) : 0.5
          let y = typeof args.y === 'number' && Number.isFinite(args.y) ? Math.min(1, Math.max(0, args.y)) : 0.2
          let elementId = typeof args.element_id === 'string' && args.element_id.trim() ? args.element_id.trim().slice(0, 40) : null
          const parentId = action === 'reply' ? String(args.parent_id ?? args.comment_id ?? '').trim() : null

          if (action === 'reply') {
            if (!parentId) return errText('parent_id is required for reply')
            const parent = await db.comment.findFirst({ where: { id: parentId, designId: design.id } })
            if (!parent) return errText(`Parent comment not found: ${parentId}`)
            pageId = parent.pageId
            x = parent.x
            y = parent.y
            elementId = parent.elementId
          } else {
            if (!pageId) {
              const sn = typeof args.slide_number === 'number' ? Math.floor(args.slide_number) : 1
              const targetPage = pages[Math.max(0, Math.min(pages.length - 1, sn - 1))]
              if (!targetPage) return errText('Design has no pages to attach comment to')
              pageId = targetPage.id
            } else if (!pages.some((p) => p.id === pageId)) {
              return errText(`page_id not found in design: ${pageId}`)
            }
          }

          const created = await db.comment.create({
            data: {
              designId: design.id,
              pageId,
              x,
              y,
              elementId,
              authorId,
              authorName,
              authorColor: '#02C0CC',
              body: text,
              parentId,
            },
          })

          await db.designEvent
            .create({
              data: {
                designId: design.id,
                actorId: authorId,
                kind: 'comment:activity',
                payload: { commentId: created.id },
              },
            })
            .catch(() => {})

          await logAudit(auth, 'naixte_comments', design.id, null, `${action} comment ${created.id}: ${text.slice(0, 80)}`)

          return okJson({
            ok: true,
            action,
            comment: {
              id: created.id,
              slide: pageIndexById.get(created.pageId) ?? null,
              page_id: created.pageId,
              parent_id: created.parentId,
              author: created.authorName,
              body: created.body,
              resolved: created.resolved,
            },
          })
        }

        if (action === 'resolve' || action === 'reopen') {
          const commentId = String(args.comment_id ?? args.parent_id ?? '').trim()
          if (!commentId) return errText('comment_id is required for resolve/reopen')

          const existing = await db.comment.findFirst({ where: { id: commentId, designId: design.id } })
          if (!existing) return errText(`Comment not found in design: ${commentId}`)

          const resolved = action === 'resolve'
          const updated = await db.comment.update({ where: { id: commentId }, data: { resolved } })

          await db.designEvent
            .create({
              data: {
                designId: design.id,
                actorId: authorId,
                kind: 'comment:activity',
                payload: { commentId: updated.id },
              },
            })
            .catch(() => {})

          await logAudit(auth, 'naixte_comments', design.id, null, `${action} comment ${commentId}`)

          return okJson({
            ok: true,
            action,
            comment_id: updated.id,
            resolved: updated.resolved,
          })
        }

        return errText(`Unsupported action: ${action}`)
      },
    },

    {
      name: 'naixte_export_deck',
      description:
        'Headless server-side export to PowerPoint (.pptx with native editable shapes, tables, charts, and speaker notes), SVG, or crisp PNG without requiring a browser. Returns a signed 30-minute download URL ready to share with the user (and optionally an MCP image preview for format="png"). Omit design_id to export the active worksheet.',
      inputSchema: {
        type: 'object',
        properties: {
          design_id: { type: 'string', description: 'Optional; defaults to active worksheet in browser' },
          format: { type: 'string', enum: ['pptx', 'svg', 'png'], description: 'Export format (default "pptx")' },
          slide_number: { type: 'number', description: 'Optional 1-based single slide number to export' },
          include_inline_svg: {
            type: 'boolean',
            description: 'When format="svg" and slide_number is set, include raw SVG markup in response',
          },
          include_inline_png: {
            type: 'boolean',
            description: 'When format="png", also attach MCP image block so vision AI can see the exported image',
          },
        },
      },
      handler: async (args, auth) => {
        let designId = typeof args.design_id === 'string' ? args.design_id.trim() : ''
        if (!designId) {
          const active = await getActiveWorksheetForAuth(auth)
          if (active?.design_id) designId = active.design_id
        }
        if (!designId) return errText('design_id is required (no active worksheet found)')

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const allPages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        if (!allPages.length) return errText('Design has no pages to export')

        const format = args.format === 'svg' ? 'svg' : args.format === 'png' ? 'png' : 'pptx'
        const slideNum =
          typeof args.slide_number === 'number' && Number.isFinite(args.slide_number)
            ? Math.max(1, Math.min(allPages.length, Math.floor(args.slide_number)))
            : undefined

        const signed = signExportUrlParams({
          designId: design.id,
          format,
          slide: slideNum,
          ttlSeconds: 1800,
        })

        const mediaOwnerScope = auth.kind === 'user' ? auth.userId : null
        if (format === 'png') {
          const idx = slideNum ?? 1
          const rendered = await renderSlideToPng(allPages[idx - 1], design.width, design.height, Math.min(1920, design.width), mediaOwnerScope)
          await logAudit(
            auth,
            'naixte_export_deck',
            design.id,
            null,
            `Exported PNG slide ${idx} (${rendered.width}x${rendered.height}, ${rendered.pngBytes.length} bytes)`
          )
          const content: NaixteContentBlock[] = [
            {
              type: 'text',
              text: JSON.stringify({
                ok: true,
                design_id: design.id,
                design_name: design.name,
                format: 'png',
                slide_number: idx,
                width: rendered.width,
                height: rendered.height,
                bytes: rendered.pngBytes.length,
                download_path: signed.relativeUrl,
                expires_at: new Date(signed.exp * 1000).toISOString(),
              }),
            },
          ]
          if (args.include_inline_png === true) {
            content.push({ type: 'image', data: rendered.base64, mimeType: 'image/png' })
          }
          return { content }
        }

        if (format === 'pptx') {
          const targetPages = slideNum ? [allPages[slideNum - 1]] : allPages
          const res = await exportDesignHeadlessPptx({
            title: design.name,
            designWidth: design.width,
            designHeight: design.height,
            pages: targetPages,
            ownerId: mediaOwnerScope,
          })

          await logAudit(
            auth,
            'naixte_export_deck',
            design.id,
            null,
            `Exported PPTX (${res.pages} slide, ${res.natives} native shapes, ${res.bytes.length} bytes)`
          )

          return okJson({
            ok: true,
            design_id: design.id,
            design_name: design.name,
            format: 'pptx',
            slide_count: res.pages,
            native_shapes: res.natives,
            notes_slides: res.notes,
            bytes: res.bytes.length,
            download_path: signed.relativeUrl,
            expires_at: new Date(signed.exp * 1000).toISOString(),
          })
        }

        const svgPages = args.include_inline_svg === true ? await inlineServerMediaForPages(allPages, mediaOwnerScope) : allPages
        const svgRes = exportDesignHeadlessSvg({
          designWidth: design.width,
          designHeight: design.height,
          pages: svgPages,
          slideNumber: slideNum,
        })

        const totalBytes = svgRes.svgs.reduce((acc, s) => acc + Buffer.byteLength(s, 'utf8'), 0)
        await logAudit(
          auth,
          'naixte_export_deck',
          design.id,
          null,
          `Exported SVG (${svgRes.svgs.length} slide, ${totalBytes} bytes)`
        )

        return okJson({
          ok: true,
          design_id: design.id,
          design_name: design.name,
          format: 'svg',
          slide_count: svgRes.svgs.length,
          bytes: totalBytes,
          download_path: signed.relativeUrl,
          expires_at: new Date(signed.exp * 1000).toISOString(),
          ...(args.include_inline_svg === true && svgRes.singleSvg ? { svg: svgRes.singleSvg } : {}),
        })
      },
    },

    {
      name: 'naixte_deck_manage',
      description:
        'Operational deck, Slide Master & folder management for AI agents: copy/duplicate a deck, merge decks, reorder/duplicate/delete slides, insert slides from another deck, apply/remove dynamic Slide Master page numbers or footers, copy an element to all slides, set slide metadata (title, locked, hidden, duration), or manage folders. Omit design_id to act on the active worksheet.',
      inputSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: [
              'copy',
              'merge',
              'reorder_slides',
              'insert_slide_from',
              'duplicate_slides',
              'delete_slides',
              'delete_deck',
              'list_slides_grid',
              'set_page_meta',
              'slide_numbers',
              'deck_footer',
              'copy_element_to_all_slides',
              'list_folders',
              'create_folder',
              'move_to_folder',
            ],
          },
          design_id: { type: 'string', description: 'Target deck ID (defaults to active worksheet when applicable)' },
          slide_number: { type: 'number', description: 'For set_page_meta or copy_element_to_all_slides: 1-based slide index' },
          page_title: { type: 'string', description: 'For set_page_meta: human-readable slide title (empty clears)' },
          page_locked: { type: 'boolean', description: 'For set_page_meta: lock/unlock slide against accidental edits' },
          page_hidden: { type: 'boolean', description: 'For set_page_meta: hide/show slide in Presenter mode' },
          page_duration: { type: 'number', description: 'For set_page_meta: auto-advance playback duration in seconds (0 clears)' },
          page_meta: {
            type: 'array',
            description: 'For set_page_meta batch: [{ slide_number, title?, locked?, hidden?, duration? }]',
            items: {
              type: 'object',
              properties: {
                slide_number: { type: 'number' },
                title: { type: 'string' },
                locked: { type: 'boolean' },
                hidden: { type: 'boolean' },
                duration: { type: 'number' },
              },
            },
          },
          mode: { type: 'string', enum: ['apply', 'remove'], description: 'For slide_numbers or deck_footer (default apply)' },
          format: { type: 'string', enum: ['number', 'current_total', 'slide_n'], description: 'For slide_numbers (default current_total)' },
          position: { type: 'string', enum: ['bottom-right', 'bottom-center', 'bottom-left', 'top-right'], description: 'For slide_numbers / deck_footer' },
          skip_first: { type: 'boolean', description: 'Skip cover slide #1 (default true)' },
          color: { type: 'string', description: 'Text hex color for slide_numbers / deck_footer' },
          font_size: { type: 'number', description: 'Optional font size for slide_numbers / deck_footer' },
          font_family: { type: 'string', description: 'Optional font family for slide_numbers / deck_footer' },
          footer_text: { type: 'string', description: 'For deck_footer: footer text (e.g. "Confidential — Q4 Review")' },
          element_id: { type: 'string', description: 'For copy_element_to_all_slides: source element ID on slide_number' },
          new_name: { type: 'string', description: 'For copy or merge (new deck title)' },
          source_design_ids: {
            type: 'array',
            items: { type: 'string' },
            description: 'For merge: list of deck IDs whose slides will be appended in order',
          },
          source_design_id: {
            type: 'string',
            description: 'For insert_slide_from: source deck ID to copy slide(s) from',
          },
          slide_numbers: {
            type: 'array',
            items: { type: 'number' },
            description: '1-based slide numbers (for insert_slide_from or delete_slides)',
          },
          insert_at: {
            type: 'number',
            description: 'For insert_slide_from: 1-based insertion index (defaults to end of deck)',
          },
          order: {
            type: 'array',
            items: { type: 'number' },
            description: 'For reorder_slides: permutation of 1-based slide indices e.g. [1, 3, 2, 4]',
          },
          folder_name: { type: 'string', description: 'For create_folder: new folder name' },
          folder_id: { type: 'string', description: 'For move_to_folder / copy (null or empty moves to root)' },
        },
      },
      handler: async (args, auth) => {
        const action = String(args.action ?? '').trim()

        // Folder actions
        if (action === 'list_folders') {
          const folders = await db.folder.findMany({
            where: auth.kind === 'operator' && !auth.userId ? {} : { ownerId: auth.userId },
            orderBy: { createdAt: 'asc' },
            take: 100,
          })
          const counts = await db.design.groupBy({
            by: ['folderId'],
            where: { deletedAt: null, ...(auth.userId ? { ownerId: auth.userId } : {}) },
            _count: { id: true },
          })
          const countMap = new Map(counts.map((c) => [c.folderId, c._count.id]))
          return okJson({
            ok: true,
            folders: folders.map((f) => ({
              id: f.id,
              name: f.name,
              design_count: countMap.get(f.id) ?? 0,
            })),
          })
        }

        if (action === 'create_folder') {
          const name = String(args.folder_name ?? args.new_name ?? '')
            .replace(/[\\/]|\.\./g, '')
            .trim()
            .slice(0, 60)
          if (!name) return errText('folder_name is required')
          const folder = await db.folder.create({
            data: { name, ownerId: auth.userId },
          })
          await logAudit(auth, 'naixte_deck_manage', null, null, `Created folder "${name}" (${folder.id})`)
          return okJson({ ok: true, action, folder: { id: folder.id, name: folder.name } })
        }

        // Resolve target designId (or active worksheet)
        let designId = typeof args.design_id === 'string' ? args.design_id.trim() : ''
        if (!designId && action !== 'merge') {
          const active = await getActiveWorksheetForAuth(auth)
          if (active?.design_id) designId = active.design_id
        }

        if (action === 'delete_deck') {
          if (!designId) return errText('design_id is required for delete_deck')
          const design = await loadOwnedDesign(designId, auth)
          if (!design) return errText(`Design not found or access denied: ${designId}`)
          await naixteQuery(`DELETE FROM naixte.deck_index WHERE canvix_design_id = $1`, [design.id])
          await db.design.update({ where: { id: design.id }, data: { deletedAt: new Date() } })
          await logAudit(auth, 'naixte_deck_manage', design.id, null, `Deleted deck "${design.name}"`)
          return okJson({ ok: true, action, deleted_design_id: design.id, title: design.name })
        }

        if (action === 'move_to_folder') {
          if (!designId) return errText('design_id is required')
          const design = await loadOwnedDesign(designId, auth)
          if (!design) return errText(`Design not found or access denied: ${designId}`)
          const folderId = typeof args.folder_id === 'string' && args.folder_id.trim() ? args.folder_id.trim() : null
          if (folderId && !(await verifyOwnedFolder(folderId, auth))) {
            return errText(`Folder not found or access denied: ${folderId}`)
          }
          await db.design.update({ where: { id: design.id }, data: { folderId } })
          await logAudit(auth, 'naixte_deck_manage', design.id, null, `Moved deck to folder ${folderId ?? 'root'}`)
          return okJson({ ok: true, action, design_id: design.id, folder_id: folderId })
        }

        if (action === 'copy') {
          if (!designId) return errText('design_id is required for copy')
          const design = await loadOwnedDesign(designId, auth)
          if (!design) return errText(`Design not found or access denied: ${designId}`)
          const pages = ((Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]).map((p) =>
            clonePageWithFreshIds(p)
          )
          const copyName =
            typeof args.new_name === 'string' && args.new_name.trim()
              ? args.new_name.trim().slice(0, 120)
              : `${design.name} (Copy)`
          const folderId = typeof args.folder_id === 'string' && args.folder_id.trim() ? args.folder_id.trim() : null
          if (folderId && !(await verifyOwnedFolder(folderId, auth))) {
            return errText(`Folder not found or access denied: ${folderId}`)
          }
          const created = await db.design.create({
            data: {
              name: copyName,
              width: design.width,
              height: design.height,
              pages: pages as unknown as object,
              ownerId: auth.userId ?? design.ownerId,
              folderId,
            },
          })
          await syncDeckIndex(created.id, created.ownerId, created.name, created.width, created.height, pages, null)
          await logAudit(auth, 'naixte_deck_manage', created.id, null, `Copied from ${design.id} (${pages.length} slides)`)
          return okJson({
            ok: true,
            action,
            source_design_id: design.id,
            design_id: created.id,
            title: created.name,
            slides: pages.length,
            editor_url: `/design/${created.id}`,
          })
        }

        if (action === 'merge') {
          const sourceIds = Array.isArray(args.source_design_ids)
            ? args.source_design_ids.map((x) => String(x).trim()).filter(Boolean)
            : []
          if (sourceIds.length === 0) return errText('source_design_ids[] is required for merge')

          const collectedPages: PageData[] = []
          let baseWidth = 1920
          let baseHeight = 1080

          if (designId) {
            const target = await loadOwnedDesign(designId, auth)
            if (!target) return errText(`Target design not found or access denied: ${designId}`)
            const existingPages = (Array.isArray(target.pages) ? target.pages : []) as unknown as PageData[]
            const snap = await db.designVersion.create({
              data: {
                designId: target.id,
                label: `Pre-Merge (${sourceIds.length} deck)`,
                name: target.name,
                width: target.width,
                height: target.height,
                pages: existingPages as unknown as object,
              },
            })
            baseWidth = target.width
            baseHeight = target.height
            collectedPages.push(...existingPages)

            for (const sid of sourceIds) {
              const src = await loadOwnedDesign(sid, auth)
              if (!src) return errText(`Source design not found or access denied: ${sid}`)
              const srcPages = (Array.isArray(src.pages) ? src.pages : []) as unknown as PageData[]
              const normalized =
                src.width !== baseWidth || src.height !== baseHeight
                  ? resizeDeckPages(srcPages, src.width, src.height, baseWidth, baseHeight, 'fit', true)
                  : srcPages.map((p) => clonePageWithFreshIds(p))
              collectedPages.push(...normalized)
            }

            await db.design.update({
              where: { id: target.id },
              data: { pages: collectedPages as unknown as object },
            })
            await emitLivePagesReplace(target.id, collectedPages)
            await syncDeckIndex(target.id, target.ownerId, target.name, target.width, target.height, collectedPages, null)
            await logAudit(auth, 'naixte_deck_manage', target.id, snap.id, `Merged ${sourceIds.length} deck(s) -> ${collectedPages.length} slides`)
            return okJson({
              ok: true,
              action,
              design_id: target.id,
              slides: collectedPages.length,
              rollback_version_id: snap.id,
            })
          }

          // No target design_id -> create a brand-new merged deck
          for (let i = 0; i < sourceIds.length; i++) {
            const src = await loadOwnedDesign(sourceIds[i], auth)
            if (!src) return errText(`Source design not found or access denied: ${sourceIds[i]}`)
            if (i === 0) {
              baseWidth = src.width
              baseHeight = src.height
            }
            const srcPages = (Array.isArray(src.pages) ? src.pages : []) as unknown as PageData[]
            const normalized =
              src.width !== baseWidth || src.height !== baseHeight
                ? resizeDeckPages(srcPages, src.width, src.height, baseWidth, baseHeight, 'fit', true)
                : srcPages.map((p) => clonePageWithFreshIds(p))
            collectedPages.push(...normalized)
          }

          const mergedTitle =
            typeof args.new_name === 'string' && args.new_name.trim()
              ? args.new_name.trim().slice(0, 120)
              : `Merged Deck (${sourceIds.length})`
          const created = await db.design.create({
            data: {
              name: mergedTitle,
              width: baseWidth,
              height: baseHeight,
              pages: collectedPages as unknown as object,
              ownerId: auth.userId,
            },
          })
          await syncDeckIndex(created.id, created.ownerId, created.name, created.width, created.height, collectedPages, null)
          await logAudit(auth, 'naixte_deck_manage', created.id, null, `Created merged deck from ${sourceIds.length} source(s)`)
          return okJson({
            ok: true,
            action,
            design_id: created.id,
            title: created.name,
            slides: collectedPages.length,
            editor_url: `/design/${created.id}`,
          })
        }

        // Slide-level mutations on target deck
        if (!designId) return errText('design_id is required (no active worksheet found)')
        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)
        const pages = JSON.parse(JSON.stringify(Array.isArray(design.pages) ? design.pages : [])) as PageData[]

        if (action === 'list_slides_grid') {
          return okJson({
            ok: true,
            action,
            design_id: design.id,
            title: design.name,
            total_slides: pages.length,
            slides: pages.map((p, i) => ({
              slide: i + 1,
              page_id: p.id,
              title: p.title ?? null,
              locked: p.locked === true,
              hidden: p.hidden === true,
              duration: p.duration ?? null,
              elements: p.elements.length,
              background: p.background.type === 'solid' ? p.background.color : p.background.type,
              has_notes: Boolean(p.notes?.trim()),
            })),
          })
        }

        const prevPagesSnapshot = JSON.parse(JSON.stringify(pages)) as PageData[]
        const snap = await db.designVersion.create({
          data: {
            designId: design.id,
            label: `Pre-${action} (${new Date().toISOString().slice(0, 16)})`,
            name: design.name,
            width: design.width,
            height: design.height,
            pages: prevPagesSnapshot as unknown as object,
          },
        })

        if (action === 'set_page_meta') {
          let nextPages = pages
          const batch = Array.isArray(args.page_meta)
            ? (args.page_meta as Array<{ slide_number?: number; title?: string; locked?: boolean; hidden?: boolean; duration?: number | null }>)
            : [
                {
                  slide_number: typeof args.slide_number === 'number' ? args.slide_number : 1,
                  title: typeof args.page_title === 'string' ? args.page_title : undefined,
                  locked: typeof args.page_locked === 'boolean' ? args.page_locked : undefined,
                  hidden: typeof args.page_hidden === 'boolean' ? args.page_hidden : undefined,
                  duration: typeof args.page_duration === 'number' ? (args.page_duration > 0 ? args.page_duration : null) : undefined,
                },
              ]
          const updatedSlides: number[] = []
          for (const item of batch) {
            const idx = Math.floor(Number(item.slide_number ?? 0)) - 1
            if (idx < 0 || idx >= nextPages.length) continue
            nextPages = updatePageMeta(nextPages, idx, {
              ...(item.title !== undefined ? { title: item.title } : {}),
              ...(item.locked !== undefined ? { locked: item.locked } : {}),
              ...(item.hidden !== undefined ? { hidden: item.hidden } : {}),
              ...(item.duration !== undefined ? { duration: item.duration && item.duration > 0 ? item.duration : null } : {}),
            })
            updatedSlides.push(idx + 1)
          }
          if (!updatedSlides.length) return errText('No valid slide_number provided for set_page_meta')
          const stamped = await emitLivePagesReplace(design.id, nextPages, { prevPages: prevPagesSnapshot })
          await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
          await logAudit(auth, 'naixte_deck_manage', design.id, snap.id, `Updated page meta on slide(s) ${updatedSlides.join(',')}`)
          return okJson({
            ok: true,
            action,
            design_id: design.id,
            slides_updated: updatedSlides,
            rollback_version_id: snap.id,
          })
        }

        if (action === 'slide_numbers') {
          const mode = args.mode === 'remove' ? 'remove' : 'apply'
          let nextPages: PageData[]
          let count = 0
          if (mode === 'remove') {
            const res = removeDeckSlideNumbers(pages)
            nextPages = res.pages
            count = res.removed
          } else {
            const format =
              args.format === 'number' || args.format === 'current_only'
                ? 'current_only'
                : args.format === 'slide_n' || args.format === 'slide_label'
                  ? 'slide_label'
                  : 'current_total'
            const position =
              args.position === 'bottom-center' || args.position === 'bottom-left' || args.position === 'top-right' || args.position === 'bottom-right'
                ? args.position
                : 'bottom-right'
            const res = applyDeckSlideNumbers(pages, design.width, design.height, {
              format,
              position,
              skipFirst: args.skip_first !== false,
              ...(typeof args.color === 'string' && args.color.trim() ? { color: args.color.trim() } : {}),
              ...(typeof args.font_size === 'number' && Number.isFinite(args.font_size) ? { fontSize: args.font_size } : {}),
              ...(typeof args.font_family === 'string' && args.font_family.trim() ? { fontFamily: args.font_family.trim() } : {}),
            })
            nextPages = res.pages
            count = res.count
          }
          const stamped = await emitLivePagesReplace(design.id, nextPages, { prevPages: prevPagesSnapshot })
          await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
          await logAudit(auth, 'naixte_deck_manage', design.id, snap.id, `${mode === 'remove' ? 'Removed' : 'Applied'} slide numbers (${count} slides)`)
          return okJson({ ok: true, action, mode, design_id: design.id, affected_slides: count, rollback_version_id: snap.id })
        }

        if (action === 'deck_footer') {
          const mode = args.mode === 'remove' ? 'remove' : 'apply'
          let nextPages: PageData[]
          let count = 0
          if (mode === 'remove') {
            const res = removeDeckFooter(pages)
            nextPages = res.pages
            count = res.removed
          } else {
            const footerText = String(args.footer_text ?? args.page_title ?? '').trim()
            if (!footerText) return errText('footer_text is required for deck_footer mode="apply"')
            const position =
              args.position === 'bottom-center' || args.position === 'bottom-right' || args.position === 'bottom-left'
                ? args.position
                : 'bottom-left'
            const res = applyDeckFooter(pages, design.width, design.height, {
              text: footerText,
              position,
              skipFirst: args.skip_first !== false,
              ...(typeof args.color === 'string' && args.color.trim() ? { color: args.color.trim() } : {}),
              ...(typeof args.font_size === 'number' && Number.isFinite(args.font_size) ? { fontSize: args.font_size } : {}),
              ...(typeof args.font_family === 'string' && args.font_family.trim() ? { fontFamily: args.font_family.trim() } : {}),
            })
            nextPages = res.pages
            count = res.count
          }
          const stamped = await emitLivePagesReplace(design.id, nextPages, { prevPages: prevPagesSnapshot })
          await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
          await logAudit(auth, 'naixte_deck_manage', design.id, snap.id, `${mode === 'remove' ? 'Removed' : 'Applied'} deck footer (${count} slides)`)
          return okJson({ ok: true, action, mode, design_id: design.id, affected_slides: count, rollback_version_id: snap.id })
        }

        if (action === 'duplicate_slides') {
          const nums = Array.isArray(args.slide_numbers)
            ? [...new Set(args.slide_numbers.map((n) => Math.floor(Number(n))).filter((n) => n >= 1 && n <= pages.length))].sort((a, b) => a - b)
            : []
          if (!nums.length) return errText('slide_numbers[] is required for duplicate_slides')
          if (pages.length + nums.length > 60) return errText('Deck cannot exceed 60 slides')
          const nextPages: PageData[] = []
          const dupSet = new Set(nums)
          for (let i = 0; i < pages.length; i++) {
            nextPages.push(pages[i])
            if (dupSet.has(i + 1)) {
              nextPages.push(clonePageWithFreshIds(pages[i]))
            }
          }
          const refreshed = refreshDeckSlideNumbers(nextPages)
          const stamped = await emitLivePagesReplace(design.id, refreshed, { prevPages: prevPagesSnapshot })
          await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
          await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, stamped, null)
          await logAudit(auth, 'naixte_deck_manage', design.id, snap.id, `Duplicated slides [${nums.join(',')}] -> ${stamped.length} total`)
          return okJson({ ok: true, action, design_id: design.id, duplicated: nums.length, slides: stamped.length, rollback_version_id: snap.id })
        }

        if (action === 'copy_element_to_all_slides') {
          const srcSlide = Math.floor(Number(args.slide_number ?? 1)) - 1
          const elId = String(args.element_id ?? '').trim()
          if (srcSlide < 0 || srcSlide >= pages.length || !elId) {
            return errText('valid slide_number and element_id are required for copy_element_to_all_slides')
          }
          const sourceEl = pages[srcSlide].elements.find((e) => e.id === elId)
          if (!sourceEl) return errText(`Element ${elId} not found on slide ${srcSlide + 1}`)
          const skipFirst = args.skip_first === true
          let copied = 0
          const nextPages = pages.map((p, idx) => {
            if (idx === srcSlide || p.locked) return p
            if (skipFirst && idx === 0) return p
            copied++
            return { ...p, elements: [...p.elements, cloneElementFresh(sourceEl, 0, 0)] }
          })
          const stamped = await emitLivePagesReplace(design.id, nextPages, { prevPages: prevPagesSnapshot })
          await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
          await logAudit(auth, 'naixte_deck_manage', design.id, snap.id, `Copied element ${elId} to ${copied} slide(s)`)
          return okJson({ ok: true, action, design_id: design.id, copied_to_slides: copied, rollback_version_id: snap.id })
        }

        if (action === 'reorder_slides') {
          const order = Array.isArray(args.order) ? args.order.map((n) => Math.floor(Number(n))) : []
          if (order.length !== pages.length) {
            return errText(`order[] must contain exactly ${pages.length} 1-based slide indices`)
          }
          const seen = new Set<number>()
          const reordered: PageData[] = []
          for (const num of order) {
            if (!Number.isFinite(num) || num < 1 || num > pages.length || seen.has(num)) {
              return errText(`Invalid or duplicate slide index in order[]: ${num}`)
            }
            seen.add(num)
            reordered.push(pages[num - 1])
          }
          const refreshed = refreshDeckSlideNumbers(reordered)
          const stamped = await emitLivePagesReplace(design.id, refreshed, { prevPages: prevPagesSnapshot })
          await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
          await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, stamped, null)
          await logAudit(auth, 'naixte_deck_manage', design.id, snap.id, `Reordered slides: [${order.join(',')}]`)
          return okJson({ ok: true, action, design_id: design.id, slides: stamped.length, rollback_version_id: snap.id })
        }

        if (action === 'insert_slide_from') {
          const srcId = String(args.source_design_id ?? '').trim()
          if (!srcId) return errText('source_design_id is required for insert_slide_from')
          const src = await loadOwnedDesign(srcId, auth)
          if (!src) return errText(`Source design not found or access denied: ${srcId}`)
          const srcPages = (Array.isArray(src.pages) ? src.pages : []) as unknown as PageData[]
          const nums = Array.isArray(args.slide_numbers) && args.slide_numbers.length > 0
            ? args.slide_numbers.map((n) => Math.floor(Number(n))).filter((n) => n >= 1 && n <= srcPages.length)
            : srcPages.map((_, idx) => idx + 1)
          if (!nums.length) return errText('No valid slide_numbers found in source deck')

          const picked = nums.map((n) => srcPages[n - 1])
          const normalized =
            src.width !== design.width || src.height !== design.height
              ? resizeDeckPages(picked, src.width, src.height, design.width, design.height, 'fit', true)
              : picked.map((p) => clonePageWithFreshIds(p))

          const insertIdx =
            typeof args.insert_at === 'number' && Number.isFinite(args.insert_at)
              ? Math.max(0, Math.min(pages.length, Math.floor(args.insert_at) - 1))
              : pages.length
          pages.splice(insertIdx, 0, ...normalized)

          const refreshed = refreshDeckSlideNumbers(pages)
          const stamped = await emitLivePagesReplace(design.id, refreshed, { prevPages: prevPagesSnapshot })
          await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
          await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, stamped, null)
          await logAudit(auth, 'naixte_deck_manage', design.id, snap.id, `Inserted ${normalized.length} slide(s) from ${srcId} at #${insertIdx + 1}`)
          return okJson({
            ok: true,
            action,
            design_id: design.id,
            inserted: normalized.length,
            slides: stamped.length,
            rollback_version_id: snap.id,
          })
        }

        if (action === 'delete_slides') {
          const nums = Array.isArray(args.slide_numbers)
            ? [...new Set(args.slide_numbers.map((n) => Math.floor(Number(n))).filter((n) => n >= 1 && n <= pages.length))]
            : []
          if (!nums.length) return errText('slide_numbers[] is required for delete_slides')
          if (nums.length >= pages.length) return errText('Cannot delete all slides; at least 1 slide must remain')

          const removeSet = new Set(nums)
          const remaining = refreshDeckSlideNumbers(pages.filter((_, idx) => !removeSet.has(idx + 1)))

          const stamped = await emitLivePagesReplace(design.id, remaining, { prevPages: prevPagesSnapshot })
          await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
          await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, stamped, null)
          await logAudit(auth, 'naixte_deck_manage', design.id, snap.id, `Deleted slides [${nums.join(',')}]`)
          return okJson({
            ok: true,
            action,
            design_id: design.id,
            deleted: nums.length,
            slides: stamped.length,
            rollback_version_id: snap.id,
          })
        }

        return errText(`Unsupported action: ${action}`)
      },
    },

    {
      name: 'naixte_resize_deck',
      description:
        'Smart Resize / Magic Switch: proportionally convert a deck to another format (presentation_16_9, presentation_4_3, a4_portrait, a4_landscape, ig_post_square, ig_carousel_4_5, ig_story_9_16, linkedin_banner, or custom width/height). Defaults to create_copy=true so original deck stays untouched, or create_copy=false to resize live in-place with rollback snapshot.',
      inputSchema: {
        type: 'object',
        properties: {
          design_id: { type: 'string', description: 'Optional; defaults to active worksheet in browser' },
          preset: {
            type: 'string',
            enum: [
              'presentation_16_9',
              'presentation_4_3',
              'a4_portrait',
              'a4_landscape',
              'ig_post_square',
              'ig_carousel_4_5',
              'ig_story_9_16',
              'linkedin_banner',
            ],
          },
          width: { type: 'number', description: 'Custom width in px (used if preset omitted)' },
          height: { type: 'number', description: 'Custom height in px (used if preset omitted)' },
          mode: { type: 'string', enum: ['fit', 'fill', 'stretch'], description: 'Default: fit (preserves aspect ratio cleanly)' },
          create_copy: { type: 'boolean', description: 'Default: true (creates resized copy like Canva Magic Switch)' },
          new_name: { type: 'string', description: 'Optional name for resized copy' },
        },
      },
      handler: async (args, auth) => {
        let designId = typeof args.design_id === 'string' ? args.design_id.trim() : ''
        if (!designId) {
          const active = await getActiveWorksheetForAuth(auth)
          if (active?.design_id) designId = active.design_id
        }
        if (!designId) return errText('design_id is required (no active worksheet found)')

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const presetKey = typeof args.preset === 'string' ? args.preset.trim() : ''
        const preset = presetKey ? RESIZE_PRESETS[presetKey] : undefined
        const toW = preset ? preset.width : Math.round(Number(args.width ?? 0))
        const toH = preset ? preset.height : Math.round(Number(args.height ?? 0))

        if (!Number.isFinite(toW) || !Number.isFinite(toH) || toW < 200 || toH < 200 || toW > 6000 || toH > 6000) {
          return errText('Provide a valid preset or custom width/height between 200 and 6000 px')
        }

        const mode = args.mode === 'fill' || args.mode === 'stretch' ? args.mode : 'fit'
        const createCopy = args.create_copy !== false
        const pages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        const resizedPages = resizeDeckPages(pages, design.width, design.height, toW, toH, mode, createCopy)

        if (createCopy) {
          const suffix = preset ? preset.label : `${toW}x${toH}`
          const copyName =
            typeof args.new_name === 'string' && args.new_name.trim()
              ? args.new_name.trim().slice(0, 120)
              : `${design.name} — ${suffix}`
          const created = await db.design.create({
            data: {
              name: copyName,
              width: toW,
              height: toH,
              pages: resizedPages as unknown as object,
              ownerId: auth.userId ?? design.ownerId,
            },
          })
          await syncDeckIndex(created.id, created.ownerId, created.name, toW, toH, resizedPages, null)
          await logAudit(auth, 'naixte_resize_deck', created.id, null, `Magic Switch copy ${design.width}x${design.height} -> ${toW}x${toH}`)
          return okJson({
            ok: true,
            mode: 'copy',
            source_design_id: design.id,
            design_id: created.id,
            title: created.name,
            width: toW,
            height: toH,
            slides: resizedPages.length,
            editor_url: `/design/${created.id}`,
          })
        }

        const snap = await db.designVersion.create({
          data: {
            designId: design.id,
            label: `Pre-Resize (${design.width}x${design.height} -> ${toW}x${toH})`,
            name: design.name,
            width: design.width,
            height: design.height,
            pages: pages as unknown as object,
          },
        })
        await db.design.update({
          where: { id: design.id },
          data: { width: toW, height: toH, pages: resizedPages as unknown as object },
        })
        await emitLivePagesReplace(design.id, resizedPages)
        await syncDeckIndex(design.id, design.ownerId, design.name, toW, toH, resizedPages, null)
        await logAudit(auth, 'naixte_resize_deck', design.id, snap.id, `Resized in-place ${design.width}x${design.height} -> ${toW}x${toH}`)
        return okJson({
          ok: true,
          mode: 'in_place',
          design_id: design.id,
          width: toW,
          height: toH,
          slides: resizedPages.length,
          rollback_version_id: snap.id,
        })
      },
    },

    {
      name: 'naixte_bulk_fill',
      description:
        'Bulk Create / Autofill (Canva Bulk Create parity): feed an array of JSON rows (e.g. branch reports, product cards, certificates) into any template_slug or source_design_id containing {{placeholder}} tokens. Produces either 1 combined deck (single_deck) or N separate decks (multi_deck), or pass inspect_fields=true to list placeholders first.',
      inputSchema: {
        type: 'object',
        properties: {
          template_slug: { type: 'string', description: 'Template slug/code (e.g. from naixte_catalog_search)' },
          source_design_id: { type: 'string', description: 'Alternative: existing design ID containing {{field}} placeholders' },
          inspect_fields: { type: 'boolean', description: 'If true, only return discovered {{placeholder}} field names' },
          rows: {
            type: 'array',
            items: { type: 'object' },
            description: 'Array of data rows (1-30 rows), e.g. [{ cabang: "Jakarta", omzet: "Rp 12,4 M" }]',
          },
          mode: {
            type: 'string',
            enum: ['single_deck', 'multi_deck'],
            description: 'single_deck combines all filled slides into 1 deck (default); multi_deck creates 1 design per row (max 20)',
          },
          title_pattern: {
            type: 'string',
            description: 'Title or pattern with {{field}} tokens, e.g. "Laporan Cabang {{cabang}}"',
          },
          folder_id: { type: 'string', description: 'Optional destination folder ID' },
        },
      },
      handler: async (args, auth) => {
        const slug = typeof args.template_slug === 'string' ? args.template_slug.trim() : ''
        const sourceId = typeof args.source_design_id === 'string' ? args.source_design_id.trim() : ''
        if (!slug && !sourceId) {
          return errText('Either template_slug or source_design_id is required')
        }

        let baseName = 'Bulk Generated Deck'
        let width = 1920
        let height = 1080
        let templatePages: PageData[] = []

        if (sourceId) {
          const src = await loadOwnedDesign(sourceId, auth)
          if (!src) return errText(`Source design not found or access denied: ${sourceId}`)
          baseName = src.name
          width = src.width
          height = src.height
          templatePages = (Array.isArray(src.pages) ? src.pages : []) as unknown as PageData[]
        } else {
          // Check static TEMPLATES first, then verify naixte.slide_templates ownership BEFORE reading global db.template
          // so a private template owned by another user can never be read cross-tenant.
          const builtIn = TEMPLATES.find((t) => t.slug === slug)
          if (builtIn) {
            baseName = builtIn.name
            width = builtIn.width
            height = builtIn.height
            templatePages = builtIn.pages
          } else {
            const stOwnerCheck = await naixteQuery<{
              title: string
              width: number
              height: number
              owner_id: string | null
              canvix_template_slug: string | null
            }>(
              `SELECT title, width, height, owner_id, canvix_template_slug
               FROM naixte.slide_templates
               WHERE code = $1 OR canvix_template_slug = $1
               LIMIT 1`,
              [slug]
            )
            const stRow = stOwnerCheck.rows[0]
            if (stRow) {
              if (auth.kind === 'user' && stRow.owner_id && stRow.owner_id !== auth.userId) {
                return errText(`Template access denied: ${slug}`)
              }
              if (stRow.canvix_template_slug) {
                const linked = await db.template.findUnique({ where: { slug: stRow.canvix_template_slug } })
                if (linked) {
                  baseName = stRow.title
                  width = linked.width
                  height = linked.height
                  templatePages = (Array.isArray(linked.pages) ? linked.pages : []) as unknown as PageData[]
                }
              }
            } else {
              const dbTpl = await db.template.findUnique({ where: { slug } })
              if (dbTpl) {
                baseName = dbTpl.name
                width = dbTpl.width
                height = dbTpl.height
                templatePages = (Array.isArray(dbTpl.pages) ? dbTpl.pages : []) as unknown as PageData[]
              }
            }
          }
        }

        if (!templatePages.length) {
          return errText(`Template or source design not found or has no pages: ${slug || sourceId}`)
        }

        const fields = extractTemplatePlaceholders(templatePages)
        if (args.inspect_fields === true) {
          return okJson({
            ok: true,
            source: slug || sourceId,
            title: baseName,
            pages_per_row: templatePages.length,
            fields,
          })
        }

        const rawRows = Array.isArray(args.rows) ? (args.rows as Record<string, unknown>[]) : []
        if (!rawRows.length) return errText('rows[] must be a non-empty array of objects (or pass inspect_fields: true)')

        const mode = args.mode === 'multi_deck' ? 'multi_deck' : 'single_deck'
        const cappedRows = rawRows.slice(0, mode === 'multi_deck' ? 20 : 30)
        const titlePattern =
          typeof args.title_pattern === 'string' && args.title_pattern.trim()
            ? args.title_pattern.trim()
            : `${baseName} (Bulk)`
        const folderId = typeof args.folder_id === 'string' && args.folder_id.trim() ? args.folder_id.trim() : null
        if (folderId && !(await verifyOwnedFolder(folderId, auth))) {
          return errText(`Folder not found or access denied: ${folderId}`)
        }

        if (mode === 'single_deck') {
          const allFilled: PageData[] = []
          for (const row of cappedRows) {
            allFilled.push(...fillPagesForRow(templatePages, row))
          }
          const deckTitle = interpolateTemplateString(titlePattern, cappedRows[0]).slice(0, 120)
          const created = await db.design.create({
            data: {
              name: deckTitle,
              width,
              height,
              pages: allFilled as unknown as object,
              ownerId: auth.userId,
              folderId,
            },
          })
          await syncDeckIndex(created.id, created.ownerId, created.name, width, height, allFilled, null)
          await logAudit(auth, 'naixte_bulk_fill', created.id, null, `Bulk filled ${cappedRows.length} rows -> ${allFilled.length} slides`)
          return okJson({
            ok: true,
            mode: 'single_deck',
            rows_processed: cappedRows.length,
            fields_detected: fields,
            design_id: created.id,
            title: created.name,
            slides: allFilled.length,
            editor_url: `/design/${created.id}`,
          })
        }

        // multi_deck: create 1 design per row
        const createdDecks: { design_id: string; title: string; slides: number; editor_url: string }[] = []
        for (let i = 0; i < cappedRows.length; i++) {
          const row = cappedRows[i]
          const filledPages = fillPagesForRow(templatePages, row)
          const rowTitle = interpolateTemplateString(
            titlePattern.includes('{{') ? titlePattern : `${titlePattern} #${i + 1}`,
            row
          ).slice(0, 120)
          const created = await db.design.create({
            data: {
              name: rowTitle,
              width,
              height,
              pages: filledPages as unknown as object,
              ownerId: auth.userId,
              folderId,
            },
          })
          await syncDeckIndex(created.id, created.ownerId, created.name, width, height, filledPages, null)
          createdDecks.push({
            design_id: created.id,
            title: created.name,
            slides: filledPages.length,
            editor_url: `/design/${created.id}`,
          })
        }

        await logAudit(auth, 'naixte_bulk_fill', createdDecks[0]?.design_id ?? null, null, `Bulk created ${createdDecks.length} separate decks`)
        return okJson({
          ok: true,
          mode: 'multi_deck',
          rows_processed: createdDecks.length,
          fields_detected: fields,
          decks: createdDecks,
        })
      },
    },

    {
      name: 'naixte_list_fonts',
      description:
        'Search NAIXTE/NAIXTE built-in 260+ Google Fonts catalog by query or category (sans, serif, display, handwriting, mono) so AI never guesses typography names.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional substring filter e.g. "cinzel", "playfair", "oswald"' },
          category: { type: 'string', enum: ['all', 'sans', 'serif', 'display', 'handwriting', 'mono'] },
          limit: { type: 'number', description: 'Max results (default 30, max 100)' },
        },
      },
      handler: async (args) => {
        const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
        const cat = typeof args.category === 'string' ? args.category.trim().toLowerCase() : 'all'
        const limit = Math.min(100, Math.max(1, Number(args.limit) || 30))

        const matches = FONTS.filter((f) => {
          const okCat = !cat || cat === 'all' || f.category === cat
          const okQ = !q || f.family.toLowerCase().includes(q) || f.category.toLowerCase().includes(q)
          return okCat && okQ
        })

        return okJson({
          ok: true,
          total_catalog: FONTS.length,
          matched: matches.length,
          fonts: matches.slice(0, limit).map((f) => ({
            family: f.family,
            category: f.category,
            weights: f.weights,
          })),
        })
      },
    },

    {
      name: 'naixte_upload_media',
      description:
        'Ingest a binary raster image (PNG, JPEG, WebP, GIF, AVIF, BMP) from a public https:// URL or base64/data_url directly into the persistent Media library (/api/media/<id>) + naixte.asset_catalog. Images stored here survive reloads, show in the human Uploads panel, and embed cleanly into headless PPTX & PNG exports.',
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Public https:// image URL to fetch and store' },
          base64: { type: 'string', description: 'Raw base64 image payload or data:image/...;base64,... string' },
          mime: { type: 'string', description: 'Optional MIME hint (e.g. image/png, image/jpeg)' },
          title: { type: 'string', description: 'Human-readable title / filename' },
          tags: { type: 'array', items: { type: 'string' } },
          asset_type: { type: 'string', enum: ['photo', 'illustration', 'logo', 'icon'] },
          save_to_catalog: { type: 'boolean', description: 'Also index in naixte.asset_catalog (default true)' },
        },
      },
      handler: async (args, auth) => {
        const rawUrl = typeof args.url === 'string' ? args.url.trim() : ''
        const rawB64 = typeof args.base64 === 'string' ? args.base64.trim() : ''
        if (!rawUrl && !rawB64) {
          return errText('Either url (https://...) or base64 (or data:image/...;base64,...) is required')
        }

        let bytes: Buffer
        let declaredMime = typeof args.mime === 'string' ? args.mime.trim() : undefined

        try {
          if (rawUrl) {
            const fetched = await fetchRemoteImageSafe(rawUrl)
            bytes = fetched.bytes
            if (!declaredMime && fetched.contentType) declaredMime = fetched.contentType
          } else {
            const dataMatch = rawB64.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i)
            if (dataMatch) {
              declaredMime = declaredMime || dataMatch[1]
              bytes = Buffer.from(dataMatch[2], 'base64')
            } else {
              bytes = Buffer.from(rawB64, 'base64')
            }
          }

          const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'uploaded-image'
          const tags = Array.isArray(args.tags) ? args.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean) : undefined
          const assetType =
            args.asset_type === 'illustration' || args.asset_type === 'logo' || args.asset_type === 'icon'
              ? args.asset_type
              : 'photo'

          const stored = await storeBinaryMedia({
            bytes,
            declaredMime,
            filename: title,
            ownerId: auth.userId,
            saveToCatalog: args.save_to_catalog !== false,
            title,
            tags,
            assetType,
          })

          await logAudit(auth, 'naixte_upload_media', null, null, `Stored ${stored.mime} (${stored.width}x${stored.height}) -> ${stored.url}`)

          return okJson({
            ok: true,
            media_id: stored.mediaId,
            url: stored.url,
            asset_id: stored.assetId,
            mime: stored.mime,
            width: stored.width,
            height: stored.height,
            bytes: stored.bytes,
            deduped: stored.deduped,
          })
        } catch (err) {
          return errText(err instanceof Error ? err.message : 'Media upload failed')
        }
      },
    },

    {
      name: 'naixte_generate_image',
      description:
        'Generate a photorealistic or stylized AI image using the configured NAIXTE Image AI provider (user BYOK keys first, then Admin Console / env provider), automatically store it in /api/media/<id> + naixte.asset_catalog, and return a ready-to-use image URL & asset_id for naixte_compose_freeform or naixte_build_deck_batch.',
      inputSchema: {
        type: 'object',
        required: ['prompt'],
        properties: {
          prompt: { type: 'string', description: 'Detailed visual prompt (max 800 chars)' },
          size: {
            type: 'string',
            enum: ['1024x1024', '1344x768', '768x1344', '1152x864', '864x1152', '1440x720', '720x1440'],
            description: 'Output dimensions (default 1024x1024; use 864x1152 or 768x1344 for posters, 1344x768 for PPT slides)',
          },
          title: { type: 'string', description: 'Optional asset title for library indexing' },
          tags: { type: 'array', items: { type: 'string' } },
        },
      },
      handler: async (args, auth) => {
        const prompt = String(args.prompt ?? '').trim().slice(0, 800)
        if (!prompt) return errText('prompt is required')

        const allowedSizes = ['1024x1024', '1344x768', '768x1344', '1152x864', '864x1152', '1440x720', '720x1440'] as const
        const size = (allowedSizes as readonly string[]).includes(String(args.size ?? ''))
          ? (String(args.size) as (typeof allowedSizes)[number])
          : '1024x1024'

        const client = await getClientForSlotForUser('image', auth.userId)
        if (!client) {
          return errText(
            'Image AI provider belum dikonfigurasi. Tambahkan API key Image AI di Admin Console (/admin -> AI & Models) atau Profile -> AI Providers, atau set ZAI_BASE_URL + ZAI_API_KEY di .env. Alternatif: gunakan naixte_stock_photo_search atau naixte_upload_media.'
          )
        }

        try {
          const response = await client.zai.images.generations.create({
            model: client.model,
            prompt,
            size,
          })
          const item = response.data?.[0] as { base64?: string; b64_json?: string; url?: string } | undefined
          let bytes: Buffer | null = null
          if (item?.base64 || item?.b64_json) {
            bytes = Buffer.from(item.base64 ?? item.b64_json ?? '', 'base64')
          } else if (item?.url && item.url.startsWith('https://')) {
            const fetched = await fetchRemoteImageSafe(item.url)
            bytes = fetched.bytes
          }
          if (!bytes || !bytes.length) {
            return errText('Image provider returned an empty image payload.')
          }

          const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : `AI: ${prompt.slice(0, 48)}`
          const tags = Array.isArray(args.tags) ? args.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean) : ['ai-generated', 'photo']
          const stored = await storeBinaryMedia({
            bytes,
            declaredMime: 'image/png',
            filename: `${title}.png`,
            ownerId: auth.userId,
            saveToCatalog: true,
            title,
            tags,
            assetType: 'photo',
          })

          await logAudit(auth, 'naixte_generate_image', null, null, `Generated ${size} via ${client.label || client.source || 'provider'} -> ${stored.url}`)

          return okJson({
            ok: true,
            media_id: stored.mediaId,
            url: stored.url,
            asset_id: stored.assetId,
            width: stored.width || Number(size.split('x')[0]),
            height: stored.height || Number(size.split('x')[1]),
            provider: client.label || client.source || 'configured',
          })
        } catch (err) {
          return errText(`Image generation failed: ${err instanceof Error ? err.message : 'unknown error'}`)
        }
      },
    },

    {
      name: 'naixte_stock_photo_search',
      description:
        'Search licensed stock photos (Pexels / Pixabay configured on server) for posters and slides. Pass auto_ingest_first=true to automatically download the top photo into /api/media/<id> so it embeds permanently in the canvas and PPTX/PNG exports.',
      inputSchema: {
        type: 'object',
        required: ['query'],
        properties: {
          query: { type: 'string', description: 'Search keywords e.g. "spiral staircase architecture dark"' },
          count: { type: 'number', description: 'Max results 1..20 (default 8)' },
          provider: { type: 'string', enum: ['pexels', 'pixabay'] },
          auto_ingest_first: {
            type: 'boolean',
            description: 'If true, downloads the #1 search result into /api/media/<id> immediately',
          },
        },
      },
      handler: async (args, auth) => {
        const query = String(args.query ?? '').trim().slice(0, 120)
        if (!query) return errText('query is required')

        const providers = await stockPhotoProviders()
        if (!providers.length) {
          return errText(
            'Stock photo provider belum dikonfigurasi. Tambahkan PEXELS_API_KEY atau PIXABAY_API_KEY di .env atau Admin Console -> Stock Media (gratis dari Pexels/Pixabay). Alternatif: gunakan naixte_catalog_search(scope:"assets") atau naixte_upload_media.'
          )
        }

        const count = Math.min(20, Math.max(1, Number(args.count) || 8))
        const requested = typeof args.provider === 'string' ? args.provider.trim().toLowerCase() : ''
        const provider = requested && providers.includes(requested as StockPhotoProvider)
          ? (requested as StockPhotoProvider)
          : undefined

        try {
          const results = await searchStockPhotos(query, count, provider ? { provider } : {})
          let ingested: { media_id: string; url: string; asset_id?: string; width: number; height: number } | undefined

          if (args.auto_ingest_first === true && results[0]?.download) {
            const fetched = await fetchRemoteImageSafe(results[0].download)
            const stored = await storeBinaryMedia({
              bytes: fetched.bytes,
              declaredMime: fetched.contentType || 'image/jpeg',
              filename: `${query}.jpg`,
              ownerId: auth.userId,
              saveToCatalog: true,
              title: `${query} (${results[0].credit.author || results[0].provider})`,
              tags: ['stock', results[0].provider, ...query.toLowerCase().split(/\s+/).slice(0, 4)],
              assetType: 'photo',
            })
            ingested = {
              media_id: stored.mediaId,
              url: stored.url,
              asset_id: stored.assetId,
              width: stored.width,
              height: stored.height,
            }
          }

          return okJson({
            ok: true,
            query,
            providers,
            count: results.length,
            ...(ingested ? { ingested_first: ingested } : {}),
            photos: results.map((r) => ({
              id: r.id,
              provider: r.provider,
              url: r.download,
              preview: r.preview,
              width: r.width,
              height: r.height,
              author: r.credit.author,
              license: r.credit.license,
            })),
          })
        } catch (err) {
          return errText(`Stock photo search failed: ${err instanceof Error ? err.message : 'unknown error'}`)
        }
      },
    },

    {
      name: 'naixte_image_process',
      description:
        'Pure server-side Photobash Image Processor (powered by sharp, 0 external API needed): apply smooth linear alpha edge feathering (fade_bottom, fade_top, fade_left, fade_right so photos melt seamlessly into poster backgrounds with zero box edges), solid-backdrop transparency knockout (remove_solid_bg), crop, resize, and color grading (brightness, saturation, contrast, blur). Stores processed transparent PNG directly into /api/media/<id>.',
      inputSchema: {
        type: 'object',
        required: ['source'],
        properties: {
          source: {
            type: 'string',
            description: 'Source image: /api/media/<id>, /photos/..., https://..., data:image/..., or asset_id from naixte.asset_catalog',
          },
          fade_bottom: { type: 'number', description: '0..0.85 fraction of height to fade smoothly to transparent at bottom' },
          fade_top: { type: 'number', description: '0..0.85 fraction of height to fade smoothly at top' },
          fade_left: { type: 'number', description: '0..0.85 fraction of width to fade smoothly at left' },
          fade_right: { type: 'number', description: '0..0.85 fraction of width to fade smoothly at right' },
          remove_solid_bg: {
            type: 'object',
            description: 'Knock out solid backdrop color to alpha=0: { color?: "#FFFFFF", tolerance?: 32 }',
            properties: {
              color: { type: 'string' },
              tolerance: { type: 'number' },
            },
          },
          crop: {
            type: 'object',
            properties: {
              left: { type: 'number' },
              top: { type: 'number' },
              width: { type: 'number' },
              height: { type: 'number' },
            },
          },
          resize: {
            type: 'object',
            properties: {
              width: { type: 'number' },
              height: { type: 'number' },
              fit: { type: 'string', enum: ['cover', 'contain', 'fill'] },
            },
          },
          brightness: { type: 'number', description: 'Multiplier 0.2..2.5 (1.0 = neutral)' },
          saturation: { type: 'number', description: 'Multiplier 0..2.5 (1.0 = neutral)' },
          contrast: { type: 'number', description: '-50..50 (0 = neutral)' },
          blur: { type: 'number', description: 'Gaussian blur radius 0.3..20' },
          grain: { type: 'number', description: 'Analog monochrome film grain intensity 0..0.45' },
          duotone: {
            type: 'object',
            description: 'Editorial duotone color grading: { shadow_color (or shadowColor), highlight_color (or highlightColor), intensity?: 0..1 }',
          },
          fade_to_color: {
            type: 'object',
            description: 'Smooth gradient fade into solid hex color: { color, direction?: bottom|top|left|right, start?: 0..1, end?: 0..1 }',
          },
          clip_circle: {
            type: 'object',
            description: 'Anti-aliased circular clip mask: { cx, cy, r }',
          },
          title: { type: 'string', description: 'Output asset name' },
          tags: { type: 'array', items: { type: 'string' } },
        },
      },
      handler: async (args, auth) => {
        let source = String(args.source ?? '').trim()
        if (!source) return errText('source is required')

        // Resolve asset_id if passed instead of URL
        if (!source.startsWith('/') && !source.startsWith('https://') && !source.startsWith('data:')) {
          const aRes = await naixteQuery<{ source_ref: string }>(
            `SELECT source_ref FROM naixte.asset_catalog WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2) LIMIT 1`,
            [source, auth.userId]
          )
          if (aRes.rows[0]?.source_ref) source = aRes.rows[0].source_ref
        }

        try {
          const loaded = await loadImageSourceBytes(source, auth.kind === 'user' ? auth.userId : null)
          const processed = await processImageSharp({
            bytes: loaded.bytes,
            ...(args.crop && typeof args.crop === 'object'
              ? { crop: args.crop as { left: number; top: number; width: number; height: number } }
              : {}),
            ...(args.resize && typeof args.resize === 'object'
              ? { resize: args.resize as { width: number; height?: number; fit?: 'cover' | 'contain' | 'fill' } }
              : {}),
            ...(typeof args.fade_bottom === 'number' ? { fadeBottom: args.fade_bottom } : {}),
            ...(typeof args.fade_top === 'number' ? { fadeTop: args.fade_top } : {}),
            ...(typeof args.fade_left === 'number' ? { fadeLeft: args.fade_left } : {}),
            ...(typeof args.fade_right === 'number' ? { fadeRight: args.fade_right } : {}),
            ...(typeof args.brightness === 'number' ? { brightness: args.brightness } : {}),
            ...(typeof args.saturation === 'number' ? { saturation: args.saturation } : {}),
            ...(typeof args.contrast === 'number' ? { contrast: args.contrast } : {}),
            ...(typeof args.blur === 'number' ? { blur: args.blur } : {}),
            ...(typeof args.grain === 'number' ? { grain: args.grain } : {}),
            ...(args.duotone && typeof args.duotone === 'object'
              ? (() => {
                  const d = args.duotone as Record<string, unknown>
                  return {
                    duotone: {
                      shadowColor: String(d.shadow_color ?? d.shadowColor ?? '#111111'),
                      highlightColor: String(d.highlight_color ?? d.highlightColor ?? '#E2A829'),
                      ...(typeof d.intensity === 'number' ? { intensity: d.intensity } : {}),
                    },
                  }
                })()
              : {}),
            ...(args.fade_to_color && typeof args.fade_to_color === 'object'
              ? {
                  fadeToColor: args.fade_to_color as {
                    color: string
                    direction?: 'bottom' | 'top' | 'left' | 'right'
                    start?: number
                    end?: number
                  },
                }
              : {}),
            ...(args.clip_circle && typeof args.clip_circle === 'object'
              ? { clipCircle: args.clip_circle as { cx: number; cy: number; r: number } }
              : {}),
            ...(args.remove_solid_bg && typeof args.remove_solid_bg === 'object'
              ? { removeSolidBg: args.remove_solid_bg as { color?: string; tolerance?: number } }
              : {}),
          })

          const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'processed-image'
          const tags = Array.isArray(args.tags) ? args.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean) : ['processed', 'photobash']
          const stored = await storeBinaryMedia({
            bytes: processed.bytes,
            declaredMime: 'image/png',
            filename: `${title}.png`,
            ownerId: auth.userId,
            saveToCatalog: true,
            title,
            tags,
            assetType: 'photo',
          })

          await logAudit(auth, 'naixte_image_process', null, null, `Processed image (${processed.width}x${processed.height}) -> ${stored.url}`)

          return okJson({
            ok: true,
            media_id: stored.mediaId,
            url: stored.url,
            asset_id: stored.assetId,
            width: processed.width,
            height: processed.height,
            bytes: stored.bytes,
          })
        } catch (err) {
          return errText(`Image processing failed: ${err instanceof Error ? err.message : 'unknown error'}`)
        }
      },
    },

    {
      name: 'naixte_image_edit',
      description:
        'AI Image Edit & Background Removal (bg-remove, erase, enhance, upscale, or custom prompt edit/composite) wired to NAIXTE multi-provider imageEdit slot (BYOK user keys first, then Admin Console). Saves edited PNG into /api/media/<id> + naixte.asset_catalog.',
      inputSchema: {
        type: 'object',
        required: ['source'],
        properties: {
          source: { type: 'string', description: 'Source image (/api/media/<id>, https://..., data:image/..., or asset_id)' },
          mode: {
            type: 'string',
            enum: ['bg-remove', 'erase', 'enhance', 'upscale', 'edit'],
            description: 'Edit operation (default "bg-remove")',
          },
          prompt: { type: 'string', description: 'Instruction for mode="edit" or object description for mode="erase"' },
          size: {
            type: 'string',
            enum: ['1024x1024', '1344x768', '768x1344', '1152x864', '864x1152', '1440x720', '720x1440'],
          },
          title: { type: 'string' },
        },
      },
      handler: async (args, auth) => {
        let source = String(args.source ?? '').trim()
        if (!source) return errText('source is required')

        if (!source.startsWith('/') && !source.startsWith('https://') && !source.startsWith('data:')) {
          const aRes = await naixteQuery<{ source_ref: string }>(
            `SELECT source_ref FROM naixte.asset_catalog WHERE id = $1 AND (owner_id IS NULL OR owner_id = $2) LIMIT 1`,
            [source, auth.userId]
          )
          if (aRes.rows[0]?.source_ref) source = aRes.rows[0].source_ref
        }

        const client = await getClientForSlotForUser('imageEdit', auth.userId)
        if (!client) {
          return errText(
            'Image Edit AI provider belum dikonfigurasi. Tambahkan provider di /admin -> AI & Models slot "imageEdit" atau Profile -> AI Providers. Untuk cutout solid-backdrop atau soft alpha fade lokal tanpa API key, gunakan naixte_image_process.'
          )
        }

        const mode = ['bg-remove', 'erase', 'enhance', 'upscale', 'edit'].includes(String(args.mode ?? ''))
          ? String(args.mode)
          : 'bg-remove'

        const MODE_PROMPTS: Record<string, string> = {
          'bg-remove':
            'Remove the background completely and isolate the main subject with clean edges and full transparency (alpha 0). Output a PNG with no new background or watermark.',
          erase: `Remove the described object cleanly and reconstruct the background naturally. Object to remove: ${String(args.prompt ?? '').slice(0, 300)}`,
          enhance:
            'Enhance sharpness, lighting, and color balance naturally while keeping composition and subject identical.',
          upscale:
            'Upscale and restore crisp fine detail while remaining pixel-faithful to the original image.',
          edit: String(args.prompt ?? '').trim().slice(0, 600),
        }

        const prompt = MODE_PROMPTS[mode]
        if (!prompt) return errText('prompt is required for mode="edit"')

        try {
          const loaded = await loadImageSourceBytes(source, auth.kind === 'user' ? auth.userId : null)
          const dataUrl = `data:${loaded.mime};base64,${loaded.bytes.toString('base64')}`
          const size = typeof args.size === 'string' && args.size.includes('x') ? args.size : '1024x1024'

          const response = await client.zai.images.generations.edit({
            prompt,
            images: [{ url: dataUrl }],
            size,
          } as unknown as Parameters<typeof client.zai.images.generations.edit>[0])

          const item = response.data?.[0] as { base64?: string; b64_json?: string; url?: string } | undefined
          let outBytes: Buffer | null = null
          if (item?.base64 || item?.b64_json) {
            outBytes = Buffer.from(item.base64 ?? item.b64_json ?? '', 'base64')
          } else if (item?.url && item.url.startsWith('https://')) {
            outBytes = (await fetchRemoteImageSafe(item.url)).bytes
          }
          if (!outBytes?.length) return errText('Image edit provider returned no output image.')

          const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : `Edited (${mode})`
          const stored = await storeBinaryMedia({
            bytes: outBytes,
            declaredMime: 'image/png',
            filename: `${title}.png`,
            ownerId: auth.userId,
            saveToCatalog: true,
            title,
            tags: ['ai-edited', mode],
            assetType: 'photo',
          })

          await logAudit(auth, 'naixte_image_edit', null, null, `AI image edit (${mode}) -> ${stored.url}`)

          return okJson({
            ok: true,
            mode,
            media_id: stored.mediaId,
            url: stored.url,
            asset_id: stored.assetId,
            width: stored.width,
            height: stored.height,
            provider: client.label || client.source || 'configured',
          })
        } catch (err) {
          return errText(`AI image edit failed: ${err instanceof Error ? err.message : 'unknown error'}`)
        }
      },
    },

    {
      name: 'naixte_list_media',
      description:
        'List photos and raster files uploaded by the human user in the browser Uploads panel (or ingested via MCP) from the persistent Media library (/api/media/<id>). Use this whenever the user says "use the photo I just uploaded" or wants to reuse uploaded photos on a poster or slide.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional filename substring filter' },
          limit: { type: 'number', description: 'Max items (default 25, max 100)' },
          only_library: { type: 'boolean', description: 'Only show kept Uploads library items (default false = include all recent uploads)' },
        },
      },
      handler: async (args, auth) => {
        const q = typeof args.query === 'string' ? args.query.trim().toLowerCase() : ''
        const limit = Math.min(100, Math.max(1, Number(args.limit) || 25))
        const onlyLib = args.only_library === true

        const rows = await db.media.findMany({
          where: {
            finalizedAt: { not: null },
            ...(onlyLib ? { keepInLibrary: true } : {}),
            ...(auth.kind === 'user' && auth.userId ? { ownerId: auth.userId } : {}),
            ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
          },
          select: {
            id: true,
            name: true,
            mime: true,
            size: true,
            keepInLibrary: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
        })

        return okJson({
          ok: true,
          count: rows.length,
          media: rows.map((r) => ({
            media_id: r.id,
            name: r.name || r.id,
            mime: r.mime,
            bytes: r.size,
            url: `/api/media/${r.id}`,
            in_library: r.keepInLibrary,
            created_at: r.createdAt.toISOString(),
          })),
        })
      },
    },

    {
      name: 'naixte_animate_deck',
      description:
        'Choreograph pro-grade motion & transitions across a NAIXTE deck or slide in 1 call (Paket P). Supports 6 1-shot Motion Presets (keynote-minimal, executive-crisp, kinetic-launch, editorial-glide, data-story, playful-spring), 32 element effects (incl. blur_in, scale_down, skew_slide, elastic_pop, swing_drop, curtain, count_up KPI, word_reveal, typewriter, float, ken_burns), multi-phase entrance + continuous loop, 17 page transitions (incl. morph, blur_dissolve, dolly_zoom, parallax_push, curtain, iris_diamond, cube_3d), click triggers, auto-stagger, and live SSE canvas sync with rollback snapshot.',
      inputSchema: {
        type: 'object',
        required: ['design_id'],
        properties: {
          design_id: { type: 'string', description: 'Target design ID' },
          slide_number: { type: 'number', description: 'Optional 1-based slide index (omit to apply across ALL slides)' },
          slide_numbers: {
            type: 'array',
            items: { type: 'number' },
            description: 'Optional list of 1-based slide indices',
          },
          preset: {
            type: 'string',
            enum: ['keynote-minimal', 'executive-crisp', 'kinetic-launch', 'editorial-glide', 'data-story', 'playful-spring'],
            description: '1-shot spatial & semantic motion choreography preset (auto KPI count_up, stagger & transition)',
          },
          speed: { type: 'string', enum: ['slow', 'medium', 'fast'], description: 'Preset pacing (default medium)' },
          stagger_sec: { type: 'number', description: 'Optional override for per-element stagger interval in seconds (e.g. 0.08)' },
          trigger: { type: 'string', enum: ['with', 'after', 'click'], description: 'Optional trigger mode for preset elements' },
          with_loops: { type: 'boolean', description: 'Allow subtle continuous loops (float/ken_burns/pulse_glow) on hero accents (default true)' },
          transition: {
            type: 'object',
            description: 'Optional page transition override: { kind, duration?, direction?, sfxId? } or null to clear',
            properties: {
              kind: {
                type: 'string',
                enum: [
                  'none',
                  'fade',
                  'slide',
                  'morph',
                  'blur_dissolve',
                  'dolly_zoom',
                  'parallax_push',
                  'curtain',
                  'iris_diamond',
                  'cube_3d',
                  'cover',
                  'uncover',
                  'wipe',
                  'split',
                  'circle',
                  'zoom',
                  'flip',
                ],
              },
              duration: { type: 'number' },
              direction: { type: 'string', enum: ['left', 'right', 'up', 'down'] },
              sfxId: { type: 'string' },
            },
          },
          rules: {
            type: 'array',
            description:
              'Optional fine-grained per-element rules applied AFTER preset (if any): [{ slide_number?, element_id?, element_name?, element_type?, match_all?, animation: { kind, duration?, delay?, easing?, direction?, trigger?, exit?, order?, sfxId?, loop?: { kind, duration?, intensity? } } | null }]',
            items: {
              type: 'object',
              properties: {
                slide_number: { type: 'number' },
                element_id: { type: 'string' },
                element_name: { type: 'string', description: 'Case-insensitive substring match against element name or text' },
                element_type: { type: 'string' },
                match_all: { type: 'boolean' },
                stagger_sec: { type: 'number', description: 'Optional progressive delay step when a rule matches multiple elements' },
                animation: { type: ['object', 'null'] },
              },
            },
          },
          clear: { type: 'boolean', description: 'If true, clears all animations & transitions on target slides first' },
        },
      },
      handler: async (args, auth) => {
        const designId = String(args.design_id || '').trim()
        if (!designId) return errText('design_id is required')

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const oldPages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        if (!oldPages.length) return errText('Design has no slides')

        const nextPages: PageData[] = JSON.parse(JSON.stringify(oldPages))
        const targetIndices = new Set<number>()
        if (Array.isArray(args.slide_numbers) && args.slide_numbers.length) {
          for (const n of args.slide_numbers) {
            const idx = Math.round(Number(n)) - 1
            if (idx >= 0 && idx < nextPages.length) targetIndices.add(idx)
          }
        } else if (args.slide_number !== undefined && args.slide_number !== null) {
          const idx = Math.round(Number(args.slide_number)) - 1
          if (idx >= 0 && idx < nextPages.length) targetIndices.add(idx)
        } else {
          for (let i = 0; i < nextPages.length; i++) targetIndices.add(i)
        }
        if (!targetIndices.size) return errText(`No valid slides matched (deck has ${nextPages.length} slides)`)

        // Snapshot before mutating
        const snap = await db.designVersion.create({
          data: {
            designId: design.id,
            label: `Pre-Animate (${new Date().toISOString().slice(0, 16)})`,
            name: design.name,
            width: design.width,
            height: design.height,
            pages: oldPages as unknown as object,
          },
        })

        const speed: AnimationSpeed = args.speed === 'slow' || args.speed === 'fast' ? args.speed : 'medium'
        const trigger: AnimationTrigger | undefined =
          args.trigger === 'click' || args.trigger === 'after' || args.trigger === 'with' ? args.trigger : undefined
        const staggerSec = Number.isFinite(Number(args.stagger_sec)) ? Math.max(0, Number(args.stagger_sec)) : undefined
        const withLoops = args.with_loops !== false
        const presetId =
          typeof args.preset === 'string' && MOTION_PRESETS.some((m) => m.id === args.preset)
            ? (args.preset as MotionPresetId)
            : null

        for (const idx of targetIndices) {
          let page = nextPages[idx]
          if (args.clear === true) {
            page = clearPageAnimations(page)
          }
          if (presetId) {
            page = applyMotionPreset(page, presetId, page.width ?? design.width, page.height ?? design.height, {
              speed,
              trigger,
              staggerSec,
              withLoops,
            })
          }
          if (args.transition === null) {
            page = { ...page, transition: undefined }
          } else if (args.transition && typeof args.transition === 'object') {
            const tr = sanitizePageTransition(args.transition)
            page = { ...page, transition: tr }
          }
          nextPages[idx] = page
        }

        let ruleMatches = 0
        const warnings: string[] = []
        const rawRules = Array.isArray(args.rules) ? (args.rules as Record<string, unknown>[]) : []
        for (let ri = 0; ri < rawRules.length; ri++) {
          const rule = rawRules[ri]
          const ruleSlides =
            rule.slide_number !== undefined
              ? [Math.round(Number(rule.slide_number)) - 1].filter((i) => i >= 0 && i < nextPages.length)
              : [...targetIndices]
          const ruleStagger = Number.isFinite(Number(rule.stagger_sec)) ? Math.max(0, Number(rule.stagger_sec)) : 0
          const sanAnim = rule.animation === null ? null : sanitizeAnimation(rule.animation)
          if (rule.animation !== null && !sanAnim) {
            warnings.push(`rule[${ri}]: invalid animation config`)
            continue
          }

          let matchedThisRule = 0
          for (const sIdx of ruleSlides) {
            const page = nextPages[sIdx]
            let hitIndex = 0
            for (const el of page.elements) {
              const idMatch = typeof rule.element_id === 'string' && el.id === rule.element_id
              const nameQuery = typeof rule.element_name === 'string' ? rule.element_name.trim().toLowerCase() : ''
              const nameMatch =
                !!nameQuery &&
                ((el.name ?? '').toLowerCase().includes(nameQuery) ||
                  (el.type === 'text' && (el as TextElement).text.toLowerCase().includes(nameQuery)))
              const typeMatch = typeof rule.element_type === 'string' && el.type === rule.element_type
              const allMatch = rule.match_all === true

              if (idMatch || nameMatch || typeMatch || allMatch) {
                if (sanAnim === null) {
                  el.animation = undefined
                } else if (sanAnim) {
                  el.animation = {
                    ...sanAnim,
                    delay: Number((sanAnim.delay + hitIndex * ruleStagger).toFixed(3)),
                  }
                }
                hitIndex++
                matchedThisRule++
                ruleMatches++
              }
            }
          }
          if (matchedThisRule === 0) {
            warnings.push(`rule[${ri}]: matched 0 elements`)
          }
        }

        await db.design.update({
          where: { id: design.id },
          data: { pages: nextPages as unknown as object },
        })
        await emitLivePagesReplace(design.id, nextPages)

        const slideSummary = [...targetIndices].sort((a, b) => a - b).map((idx) => {
          const p = nextPages[idx]
          const animatedCount = p.elements.filter((e) => e.animation && e.animation.kind !== 'none').length
          const loopCount = p.elements.filter((e) => e.animation?.loop || (e.animation && ['float', 'breathe', 'pulse_glow', 'heartbeat', 'ken_burns', 'wiggle'].includes(e.animation.kind))).length
          return {
            slide: idx + 1,
            animated_elements: animatedCount,
            total_elements: p.elements.length,
            looping_elements: loopCount,
            transition: p.transition?.kind ?? 'none',
            duration_sec: Number(pageAnimationDuration(p).toFixed(2)),
          }
        })

        const summaryText = presetId
          ? `Applied "${presetId}" (${speed}) to ${targetIndices.size} slide(s) + ${ruleMatches} custom rule(s)`
          : `Updated motion on ${targetIndices.size} slide(s) (${ruleMatches} rule matches)`
        await logAudit(auth, 'naixte_animate_deck', design.id, snap.id, summaryText)

        return okJson({
          ok: true,
          design_id: design.id,
          editor_url: `/design/${design.id}`,
          snapshot_version_id: snap.id,
          preset_applied: presetId,
          slides_updated: slideSummary,
          rule_matches: ruleMatches,
          ...(warnings.length ? { warnings } : {}),
        })
      },
    },

    // ── Track 1 (MCP AI Priority): Canva-Parity Power Tools ───

    {
      name: 'naixte_find_replace_text',
      description:
        'Find or Find-and-Replace text across an entire NAIXTE deck (text boxes, shape labels, connector labels, table cells, and group children) in 1 call. Supports case_sensitive, whole_word, slide_numbers filter, rollback snapshot, and live SSE canvas sync.',
      inputSchema: {
        type: 'object',
        required: ['query'],
        properties: {
          design_id: { type: 'string', description: 'Target deck ID (omit to use active worksheet)' },
          action: { type: 'string', enum: ['find', 'replace'], description: 'Default: "find" if replacement omitted, "replace" if replacement provided' },
          query: { type: 'string', description: 'Text to search for' },
          replacement: { type: 'string', description: 'Replacement text (required when action="replace")' },
          case_sensitive: { type: 'boolean', description: 'Match exact case (default false)' },
          whole_word: { type: 'boolean', description: 'Match whole words only (default false)' },
          slide_numbers: {
            type: 'array',
            items: { type: 'number' },
            description: 'Optional 1-based slide numbers to restrict scope (omit = all slides)',
          },
          target_element_id: { type: 'string', description: 'Optional: restrict replacement to one element ID' },
        },
      },
      handler: async (args, auth) => {
        const query = String(args.query ?? '')
        if (!query) return errText('query is required')
        let designId = typeof args.design_id === 'string' ? args.design_id.trim() : ''
        if (!designId) {
          const active = await getActiveWorksheetForAuth(auth)
          if (active?.design_id) designId = active.design_id
        }
        if (!designId) return errText('design_id is required (no active worksheet found)')
        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const pages = JSON.parse(JSON.stringify(Array.isArray(design.pages) ? design.pages : [])) as PageData[]
        const pageIndices = Array.isArray(args.slide_numbers)
          ? (args.slide_numbers as unknown[]).map((n) => Math.floor(Number(n)) - 1).filter((i) => i >= 0 && i < pages.length)
          : undefined
        const opts = {
          caseSensitive: args.case_sensitive === true,
          wholeWord: args.whole_word === true,
          ...(pageIndices && pageIndices.length ? { pageIndices } : {}),
        }
        const action =
          typeof args.action === 'string'
            ? args.action
            : typeof args.replacement === 'string'
              ? 'replace'
              : 'find'

        if (action === 'find') {
          const hits = findTextInPages(pages, query, opts)
          return okJson({
            ok: true,
            action: 'find',
            design_id: design.id,
            query,
            total_matches: hits.reduce((s, h) => s + h.count, 0),
            elements_matched: hits.length,
            hits: hits.slice(0, 120).map((h) => ({
              slide: h.pageIndex + 1,
              element_id: h.elementId,
              ...(h.parentGroupId ? { parent_group_id: h.parentGroupId } : {}),
              ...(h.cellIndex !== undefined ? { cell_index: h.cellIndex } : {}),
              field: h.field,
              count: h.count,
              snippet: h.snippet,
            })),
          })
        }

        if (typeof args.replacement !== 'string') {
          return errText('replacement string is required for action="replace"')
        }

        const result = replaceTextInPages(pages, query, args.replacement, {
          ...opts,
          ...(typeof args.target_element_id === 'string' && args.target_element_id.trim()
            ? { targetElementId: args.target_element_id.trim() }
            : {}),
        })

        let snapId: string | null = null
        if (result.replacements > 0) {
          const snap = await db.designVersion.create({
            data: {
              designId: design.id,
              label: `Pre-find-replace (${new Date().toISOString().slice(0, 16)})`,
              name: design.name,
              width: design.width,
              height: design.height,
              pages: pages as unknown as object,
            },
          })
          snapId = snap.id
          await db.design.update({ where: { id: design.id }, data: { pages: result.pages as unknown as object } })
          await emitLivePagesReplace(design.id, result.pages)
          await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, result.pages, null)
          await logAudit(
            auth,
            'naixte_find_replace_text',
            design.id,
            snap.id,
            `Replaced "${query}" -> "${args.replacement}" (${result.replacements} matches across ${result.pagesChanged.length} slide(s))`,
          )
        }

        return okJson({
          ok: true,
          action: 'replace',
          design_id: design.id,
          query,
          replacement: args.replacement,
          replacements: result.replacements,
          elements_changed: result.elementsChanged,
          slides_changed: result.pagesChanged.map((i) => i + 1),
          rollback_version_id: snapId,
        })
      },
    },

    {
      name: 'naixte_color_ops',
      description:
        'Document Colors & Typography Global Swap for AI agents. Use action="list_colors" to inspect active hex colors, action="change_all" to swap one color (or to_color="transparent") across the deck, action="list_fonts" to inspect active font families, or action="replace_font" to globally replace a font family across slides live on canvas.',
      inputSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          design_id: { type: 'string', description: 'Target deck ID (omit to use active worksheet)' },
          action: { type: 'string', enum: ['list_colors', 'change_all', 'list_fonts', 'replace_font'] },
          from_color: { type: 'string', description: 'For change_all: source hex color (e.g. "#1D4ED8")' },
          to_color: { type: 'string', description: 'For change_all: destination hex color (e.g. "#7630D7") or "transparent"' },
          from_font: { type: 'string', description: 'For replace_font: current font family name (e.g. "Inter")' },
          to_font: { type: 'string', description: 'For replace_font: replacement font family name (e.g. "Plus Jakarta Sans")' },
          slide_numbers: {
            type: 'array',
            items: { type: 'number' },
            description: 'Optional 1-based slide numbers to restrict scope (omit = entire deck)',
          },
          include_backgrounds: { type: 'boolean', description: 'Include slide backgrounds (default true)' },
          include_strokes: { type: 'boolean', description: 'Include strokes & borders (default true)' },
          include_images: { type: 'boolean', description: 'Include image tintColor & borderColor (default true)' },
        },
      },
      handler: async (args, auth) => {
        const action = String(args.action ?? '').trim()
        let designId = typeof args.design_id === 'string' ? args.design_id.trim() : ''
        if (!designId) {
          const active = await getActiveWorksheetForAuth(auth)
          if (active?.design_id) designId = active.design_id
        }
        if (!designId) return errText('design_id is required (no active worksheet found)')
        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const pages = JSON.parse(JSON.stringify(Array.isArray(design.pages) ? design.pages : [])) as PageData[]

        if (action === 'list_colors') {
          const colors = extractDocumentColors(pages)
          return okJson({
            ok: true,
            action,
            design_id: design.id,
            unique_colors: colors.length,
            colors,
          })
        }

        if (action === 'list_fonts') {
          const fonts = extractDocumentFonts(pages)
          return okJson({
            ok: true,
            action,
            design_id: design.id,
            unique_fonts: fonts.length,
            fonts,
          })
        }

        if (action === 'replace_font') {
          const fromFont = String(args.from_font ?? '').trim()
          const toFont = String(args.to_font ?? '').trim()
          if (!fromFont || !toFont) return errText('from_font and to_font are required for replace_font')
          const pageIndices = Array.isArray(args.slide_numbers)
            ? (args.slide_numbers as unknown[]).map((n) => Math.floor(Number(n)) - 1).filter((i) => i >= 0 && i < pages.length)
            : undefined

          const res = replaceFontInPages(pages, fromFont, toFont, {
            ...(pageIndices && pageIndices.length ? { pageIndices } : {}),
          })

          let snapId: string | null = null
          if (res.changes > 0) {
            const snap = await db.designVersion.create({
              data: {
                designId: design.id,
                label: `Pre-font-swap (${fromFont} -> ${toFont})`,
                name: design.name,
                width: design.width,
                height: design.height,
                pages: pages as unknown as object,
              },
            })
            snapId = snap.id
            const stamped = await emitLivePagesReplace(design.id, res.pages, { prevPages: pages })
            await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
            await logAudit(auth, 'naixte_color_ops', design.id, snap.id, `Replaced font "${fromFont}" -> "${toFont}" (${res.changes} hits)`)
          }

          return okJson({
            ok: true,
            action,
            design_id: design.id,
            from_font: fromFont,
            to_font: toFont,
            changes: res.changes,
            rollback_version_id: snapId,
          })
        }

        if (action === 'change_all') {
          const fromColor = String(args.from_color ?? '').trim()
          const toColor = String(args.to_color ?? '').trim()
          if (!fromColor || !toColor) return errText('from_color and to_color are required for change_all')
          const pageIndices = Array.isArray(args.slide_numbers)
            ? (args.slide_numbers as unknown[]).map((n) => Math.floor(Number(n)) - 1).filter((i) => i >= 0 && i < pages.length)
            : undefined

          const res = replaceColorInPages(pages, fromColor, toColor, {
            ...(pageIndices && pageIndices.length ? { pageIndices } : {}),
            includeBackgrounds: args.include_backgrounds !== false,
            includeStrokes: args.include_strokes !== false,
            includeImages: args.include_images !== false,
          })

          let snapId: string | null = null
          if (res.changes > 0) {
            const snap = await db.designVersion.create({
              data: {
                designId: design.id,
                label: `Pre-color-swap (${new Date().toISOString().slice(0, 16)})`,
                name: design.name,
                width: design.width,
                height: design.height,
                pages: pages as unknown as object,
              },
            })
            snapId = snap.id
            const stamped = await emitLivePagesReplace(design.id, res.pages, { prevPages: pages })
            await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
            await logAudit(auth, 'naixte_color_ops', design.id, snap.id, `Changed color ${fromColor} -> ${toColor} (${res.changes} hits)`)
          }

          return okJson({
            ok: true,
            action,
            design_id: design.id,
            from_color: fromColor,
            to_color: toColor,
            changes: res.changes,
            slides_changed: res.pagesChanged.map((i) => i + 1),
            rollback_version_id: snapId,
          })
        }

        return errText(`Unknown action for naixte_color_ops: ${action}`)
      },
    },

    {
      name: 'naixte_power_edit',
      description:
        'Canva-parity precision canvas power tools for AI agents: batch_style, quick_insert (18 presets), layers_inspect, reorder_layer, tidy_up, align_elements, distribute_elements, group_elements, ungroup_elements, set_lock, edit_group_child (edit child inside Group without ungrouping), style_image, powerclip_shape, crop_image, and update_chart (labels, series, kind, slice_colors, hole, tooltip).',
      inputSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          design_id: { type: 'string', description: 'Target deck ID (omit to use active worksheet)' },
          slide_number: { type: 'number', description: '1-based slide index (default 1)' },
          action: {
            type: 'string',
            enum: [
              'batch_style',
              'quick_insert',
              'layers_inspect',
              'reorder_layer',
              'tidy_up',
              'align_elements',
              'distribute_elements',
              'group_elements',
              'ungroup_elements',
              'set_lock',
              'edit_group_child',
              'style_image',
              'powerclip_shape',
              'crop_image',
              'update_chart',
            ],
          },
          // batch_style, tidy_up, align/distribute/group/lock
          element_ids: {
            type: 'array',
            items: { type: 'string' },
            description: 'Target element IDs (for batch_style, tidy_up, align_elements, distribute_elements, group_elements, set_lock)',
          },
          alignment: {
            type: 'string',
            enum: ['left', 'center', 'right', 'top', 'middle', 'bottom'],
            description: 'For align_elements: alignment edge/axis',
          },
          axis: {
            type: 'string',
            enum: ['horizontal', 'vertical'],
            description: 'For distribute_elements: distribution axis',
          },
          locked: {
            type: 'boolean',
            description: 'For set_lock: true to lock elements, false to unlock',
          },
          group_name: {
            type: 'string',
            description: 'For group_elements: optional name for the created group',
          },
          chart_kind: {
            type: 'string',
            enum: ['bar', 'line', 'donut', 'scatter'],
            description: 'For update_chart: optional new chart kind',
          },
          series: {
            type: 'array',
            description: 'For update_chart: array of { name, color, values[] } series',
            items: { type: 'object' },
          },
          element_type: { type: 'string', description: 'Optional filter for batch_style when element_ids omitted (e.g. "text", "rect", "line")' },
          style: {
            type: 'object',
            description: 'For batch_style or style_image: { color?, strokeColor?, strokeWidth?, fontFamily?, fontSize?, bold?, italic?, opacity?, cornerRadius?, flipH?, flipV?, radius?, borderColor?, borderWidth?, tintColor?, tintOpacity?, shadow? }',
          },
          // quick_insert
          preset: {
            type: 'string',
            enum: QUICK_INSERT_ITEMS.map((i) => i.id),
            description: 'For quick_insert: preset id',
          },
          x: { type: 'number', description: 'Optional center X for quick_insert' },
          y: { type: 'number', description: 'Optional center Y for quick_insert' },
          text: { type: 'string', description: 'Optional custom label/text for quick_insert' },
          color: { type: 'string', description: 'Optional accent color for quick_insert' },
          theme: { type: 'string', enum: ['ishikawa', 'editorial', 'cleanBlue', 'executive', 'brand'], description: 'Optional diagram theme' },
          // layers_inspect & reorder_layer
          query: { type: 'string', description: 'For layers_inspect: search substring across id/name/text/type' },
          overlapping_element_id: { type: 'string', description: 'For layers_inspect: return only layers overlapping this element ID' },
          element_id: { type: 'string', description: 'Target element ID (for reorder_layer or style_image)' },
          target_index: { type: 'number', description: 'For reorder_layer: 0-based z-index (0=back, elements.length-1=front)' },
          // tidy_up
          mode: { type: 'string', enum: ['auto', 'row', 'column', 'grid'], description: 'For tidy_up: layout mode (default auto)' },
          gap: { type: 'number', description: 'For tidy_up: optional fixed pixel gap between items' },
          // edit_group_child
          group_id: { type: 'string', description: 'For edit_group_child: GroupElement ID' },
          child_id: { type: 'string', description: 'For edit_group_child: child element ID inside the group' },
          child_index: { type: 'number', description: 'For edit_group_child: 0-based child index if child_id omitted' },
          child_patch: { type: 'object', description: 'For edit_group_child: partial patch to apply to child (set delete_child:true to remove child)' },
          delete_child: { type: 'boolean', description: 'For edit_group_child: remove the child from the group' },
          // powerclip_shape (CorelDRAW PowerClip: scale, stretch, pan, rotate, mirror)
          image_src: { type: 'string', description: 'For powerclip_shape: image URL, /api/media/<id>, or dataURL to clip inside the shape' },
          scale: { type: 'number', description: 'For powerclip_shape: zoom multiplier inside shape (default 1, range 0.2..8)' },
          scale_x: { type: 'number', description: 'For powerclip_shape: horizontal stretch multiplier (default 1, range 0.1..8)' },
          scale_y: { type: 'number', description: 'For powerclip_shape: vertical stretch multiplier (default 1, range 0.1..8)' },
          offset_x: { type: 'number', description: 'For powerclip_shape: horizontal pan offset inside shape (px)' },
          offset_y: { type: 'number', description: 'For powerclip_shape: vertical pan offset inside shape (px)' },
          flip_h: { type: 'boolean', description: 'For powerclip_shape: mirror inner image horizontally (CorelDRAW flip)' },
          flip_v: { type: 'boolean', description: 'For powerclip_shape: mirror inner image vertically' },
          rotation: { type: 'number', description: 'For powerclip_shape: rotate inner image inside shape (degrees)' },
          clear: { type: 'boolean', description: 'For powerclip_shape: set true to remove PowerClip image from shape' },
          // crop_image (full-resolution crop without pixel shrink — works on ImageElement OR PowerClip ShapeElement!)
          crop: {
            type: 'object',
            description: 'For crop_image: normalized crop fractions { fx, fy, fw, fh } in [0..1] (e.g. { fx: 0.1, fy: 0, fw: 0.8, fh: 1 })',
            properties: {
              fx: { type: 'number' },
              fy: { type: 'number' },
              fw: { type: 'number' },
              fh: { type: 'number' },
            },
          },
          // update_chart (interactive Canva chart tooltips & slice colors)
          slice_colors: {
            type: 'array',
            items: { type: 'string' },
            description: 'For update_chart (donut): per-slice hex colors (e.g. ["#1E8E64", "#E2E8F0"])',
          },
          interactive_tooltip: { type: 'boolean', description: 'For update_chart: enable Canva-style hover dimming & data tooltip (default true)' },
          labels: { type: 'array', items: { type: 'string' }, description: 'For update_chart: category labels' },
          hole: { type: 'number', description: 'For update_chart (donut): inner hole ratio 0..0.85' },
          show_values: { type: 'boolean', description: 'For update_chart: show value/percent labels' },
          show_legend: { type: 'boolean', description: 'For update_chart: show legend' },
        },
      },
      handler: async (args, auth) => {
        const action = String(args.action ?? '').trim()
        let designId = typeof args.design_id === 'string' ? args.design_id.trim() : ''
        if (!designId) {
          const active = await getActiveWorksheetForAuth(auth)
          if (active?.design_id) designId = active.design_id
        }
        if (!designId) return errText('design_id is required (no active worksheet found)')
        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const pages = JSON.parse(JSON.stringify(Array.isArray(design.pages) ? design.pages : [])) as PageData[]
        const slideNum = Math.max(1, Math.floor(Number(args.slide_number ?? 1)))
        const pageIdx = slideNum - 1
        if (pageIdx < 0 || pageIdx >= pages.length) {
          return errText(`slide_number ${slideNum} out of range (1..${pages.length})`)
        }
        const page = pages[pageIdx]
        const pw = page.width && page.width > 0 ? page.width : design.width
        const ph = page.height && page.height > 0 ? page.height : design.height

        // Read-only inspect action
        if (action === 'layers_inspect') {
          let list = [...page.elements]
          if (typeof args.overlapping_element_id === 'string' && args.overlapping_element_id.trim()) {
            list = findOverlappingLayers(list, args.overlapping_element_id.trim())
          } else {
            list = [...list].reverse()
          }
          if (typeof args.query === 'string' && args.query.trim()) {
            list = filterLayersByQuery(list, args.query)
          }
          return okJson({
            ok: true,
            action,
            design_id: design.id,
            slide: slideNum,
            count: list.length,
            layers: list.map((el) => ({
              id: el.id,
              type: el.type,
              name: el.name ?? null,
              z_index: page.elements.findIndex((x) => x.id === el.id),
              x: Math.round(el.x),
              y: Math.round(el.y),
              width: Math.round(el.width),
              height: Math.round(el.height),
              locked: el.locked,
              visible: el.visible,
              ...(el.type === 'text' ? { text: el.text.slice(0, 60) } : {}),
              ...(el.type === 'group' ? { children: el.children.map((c, ci) => ({ index: ci, id: c.id, type: c.type, ...(c.type === 'text' ? { text: c.text.slice(0, 40) } : {}) })) } : {}),
            })),
          })
        }

        // Mutating actions take a snapshot first
        const prevPagesSnap = JSON.parse(JSON.stringify(pages)) as PageData[]
        const mediaOwnerScope = auth.kind === 'user' ? auth.userId : null
        const snap = await db.designVersion.create({
          data: {
            designId: design.id,
            label: `Pre-${action} (${new Date().toISOString().slice(0, 16)})`,
            name: design.name,
            width: design.width,
            height: design.height,
            pages: prevPagesSnap as unknown as object,
          },
        })

        let summary = ''
        let details: Record<string, unknown> = {}

        if (action === 'batch_style') {
          const styleObj = (args.style && typeof args.style === 'object' ? args.style : {}) as BatchStylePatch
          const idList = Array.isArray(args.element_ids) ? (args.element_ids as unknown[]).map(String) : []
          const typeFilter = typeof args.element_type === 'string' ? args.element_type.trim() : ''
          const idSet = new Set(idList)
          let changed = 0
          page.elements = page.elements.map((el) => {
            const match = idSet.size > 0 ? idSet.has(el.id) : typeFilter ? el.type === typeFilter : true
            if (!match) return el
            changed++
            return applyBatchStyleToElement(el, styleObj)
          })
          summary = `Batch-styled ${changed} element(s) on slide ${slideNum}`
          details = { elements_updated: changed }
        } else if (action === 'quick_insert') {
          const preset = String(args.preset ?? '') as QuickInsertPresetId
          if (!QUICK_INSERT_ITEMS.some((i) => i.id === preset)) {
            return errText(`Invalid quick_insert preset: ${preset}`)
          }
          const created = buildQuickInsertElements(preset, pw, ph, {
            ...(typeof args.x === 'number' ? { x: args.x } : {}),
            ...(typeof args.y === 'number' ? { y: args.y } : {}),
            ...(typeof args.text === 'string' ? { text: args.text } : {}),
            ...(typeof args.color === 'string' ? { color: args.color } : {}),
            ...(typeof args.theme === 'string' ? { theme: args.theme as DiagramThemeId } : {}),
          })
          page.elements.push(...created)
          summary = `Quick-inserted "${preset}" (${created.length} element(s)) on slide ${slideNum}`
          details = { preset, inserted_ids: created.map((c) => c.id) }
        } else if (action === 'reorder_layer') {
          const elId = String(args.element_id ?? '').trim()
          const targetIdx = Math.floor(Number(args.target_index))
          if (!elId || !Number.isFinite(targetIdx)) return errText('element_id and target_index are required for reorder_layer')
          if (!page.elements.some((e) => e.id === elId)) return errText(`Element not found on slide ${slideNum}: ${elId}`)
          page.elements = reorderElementsArray(page.elements, elId, targetIdx)
          const finalIdx = page.elements.findIndex((e) => e.id === elId)
          summary = `Reordered layer ${elId} to z-index ${finalIdx} on slide ${slideNum}`
          details = { element_id: elId, z_index: finalIdx }
        } else if (action === 'tidy_up') {
          const idList = Array.isArray(args.element_ids) ? (args.element_ids as unknown[]).map(String) : []
          const targets = idList.length > 0 ? page.elements.filter((e) => idList.includes(e.id)) : page.elements.filter((e) => !e.locked)
          if (targets.length < 2) return errText('Need at least 2 elements for tidy_up')
          const mode = (typeof args.mode === 'string' ? args.mode : 'auto') as 'auto' | 'row' | 'column' | 'grid'
          const patches = computeTidyUpPatches(targets, {
            mode,
            ...(typeof args.gap === 'number' && Number.isFinite(args.gap) ? { gap: args.gap } : {}),
          })
          const patchMap = new Map(patches.map((p) => [p.id, p]))
          page.elements = page.elements.map((el) => {
            const p = patchMap.get(el.id)
            if (!p) return el
            return shiftElementTree(el, p.x - el.x, p.y - el.y)
          })
          summary = `Tidied up ${patches.length} element(s) (mode=${mode}) on slide ${slideNum}`
          details = { elements_tidied: patches.length, mode }
        } else if (action === 'align_elements') {
          const alignment = String(args.alignment ?? '').trim()
          if (!['left', 'center', 'right', 'top', 'middle', 'bottom'].includes(alignment)) {
            return errText('alignment must be one of left|center|right|top|middle|bottom')
          }
          const idList = Array.isArray(args.element_ids) ? (args.element_ids as unknown[]).map(String) : []
          const targets = idList.length > 0 ? page.elements.filter((e) => idList.includes(e.id) && !e.locked) : []
          if (targets.length === 0) return errText('Provide at least 1 unlocked element_id in element_ids[] for align_elements')
          const useCanvas = targets.length === 1
          const minX = useCanvas ? 0 : Math.min(...targets.map((t) => t.x))
          const maxX = useCanvas ? pw : Math.max(...targets.map((t) => t.x + t.width))
          const minY = useCanvas ? 0 : Math.min(...targets.map((t) => t.y))
          const maxY = useCanvas ? ph : Math.max(...targets.map((t) => t.y + t.height))
          const centerX = (minX + maxX) / 2
          const centerY = (minY + maxY) / 2
          const targetSet = new Set(targets.map((t) => t.id))
          page.elements = page.elements.map((el) => {
            if (!targetSet.has(el.id)) return el
            let nx = el.x
            let ny = el.y
            if (alignment === 'left') nx = minX
            else if (alignment === 'center') nx = Math.round(centerX - el.width / 2)
            else if (alignment === 'right') nx = Math.round(maxX - el.width)
            else if (alignment === 'top') ny = minY
            else if (alignment === 'middle') ny = Math.round(centerY - el.height / 2)
            else if (alignment === 'bottom') ny = Math.round(maxY - el.height)
            return shiftElementTree(el, nx - el.x, ny - el.y)
          })
          summary = `Aligned ${targets.length} element(s) (${alignment}) on slide ${slideNum}`
          details = { aligned: targets.length, alignment }
        } else if (action === 'distribute_elements') {
          const axis = args.axis === 'vertical' ? 'vertical' : 'horizontal'
          const idList = Array.isArray(args.element_ids) ? (args.element_ids as unknown[]).map(String) : []
          const targets = page.elements.filter((e) => idList.includes(e.id) && !e.locked)
          if (targets.length < 3) return errText('distribute_elements requires at least 3 unlocked element_ids')
          const sorted = [...targets].sort((a, b) => (axis === 'horizontal' ? a.x - b.x : a.y - b.y))
          const first = sorted[0]
          const last = sorted[sorted.length - 1]
          const span =
            axis === 'horizontal'
              ? last.x + last.width - first.x - sorted.reduce((s, e) => s + e.width, 0)
              : last.y + last.height - first.y - sorted.reduce((s, e) => s + e.height, 0)
          const gap = span / (sorted.length - 1)
          const moveMap = new Map<string, { dx: number; dy: number }>()
          let cursor = axis === 'horizontal' ? first.x : first.y
          for (const el of sorted) {
            if (axis === 'horizontal') {
              moveMap.set(el.id, { dx: Math.round(cursor) - el.x, dy: 0 })
              cursor += el.width + gap
            } else {
              moveMap.set(el.id, { dx: 0, dy: Math.round(cursor) - el.y })
              cursor += el.height + gap
            }
          }
          page.elements = page.elements.map((el) => {
            const mv = moveMap.get(el.id)
            return mv ? shiftElementTree(el, mv.dx, mv.dy) : el
          })
          summary = `Distributed ${sorted.length} elements (${axis}) on slide ${slideNum}`
          details = { distributed: sorted.length, axis }
        } else if (action === 'group_elements') {
          const idList = Array.isArray(args.element_ids) ? (args.element_ids as unknown[]).map(String) : []
          const idSet = new Set(idList)
          const picked = page.elements.filter((e) => idSet.has(e.id))
          if (picked.length < 2) return errText('group_elements requires at least 2 valid element_ids on the slide')
          const firstIdx = page.elements.findIndex((e) => idSet.has(e.id))
          const grp = createGroupElement(picked)
          if (typeof args.group_name === 'string' && args.group_name.trim()) grp.name = args.group_name.trim().slice(0, 80)
          const remaining = page.elements.filter((e) => !idSet.has(e.id))
          remaining.splice(Math.max(0, Math.min(remaining.length, firstIdx)), 0, grp)
          page.elements = remaining
          summary = `Grouped ${picked.length} elements into ${grp.id} on slide ${slideNum}`
          details = { group_id: grp.id, child_count: picked.length }
        } else if (action === 'ungroup_elements') {
          const groupId = String(args.group_id ?? args.element_id ?? '').trim()
          const idx = page.elements.findIndex((e) => e.id === groupId && e.type === 'group')
          if (idx < 0) return errText(`Group not found on slide ${slideNum}: ${groupId}`)
          const grp = page.elements[idx]
          if (grp.type !== 'group') return errText(`Element is not a group: ${groupId}`)
          const children = grp.children ?? []
          page.elements.splice(idx, 1, ...children)
          summary = `Ungrouped ${groupId} into ${children.length} elements on slide ${slideNum}`
          details = { ungrouped_id: groupId, child_ids: children.map((c) => c.id) }
        } else if (action === 'set_lock') {
          const idList = Array.isArray(args.element_ids)
            ? (args.element_ids as unknown[]).map(String)
            : typeof args.element_id === 'string' && args.element_id.trim()
              ? [args.element_id.trim()]
              : []
          if (!idList.length) return errText('element_ids[] or element_id is required for set_lock')
          const lockVal = args.locked !== false
          const idSet = new Set(idList)
          let changed = 0
          page.elements = page.elements.map((el) => {
            if (!idSet.has(el.id)) return el
            changed++
            return { ...el, locked: lockVal }
          })
          summary = `${lockVal ? 'Locked' : 'Unlocked'} ${changed} element(s) on slide ${slideNum}`
          details = { locked: lockVal, elements_updated: changed }
        } else if (action === 'edit_group_child') {
          const groupId = String(args.group_id ?? '').trim()
          if (!groupId) return errText('group_id is required for edit_group_child')
          let safePatch: Partial<Record<string, unknown>> | null = null
          if (args.delete_child !== true) {
            const rawP = (args.child_patch && typeof args.child_patch === 'object' ? args.child_patch : {}) as Record<string, unknown>
            const p: Record<string, unknown> = {}
            for (const nk of ['x', 'y', 'width', 'height', 'rotation', 'opacity', 'fontSize', 'strokeWidth', 'cornerRadius', 'lineHeight', 'letterSpacing'] as const) {
              if (typeof rawP[nk] === 'number' && Number.isFinite(rawP[nk])) p[nk] = rawP[nk]
            }
            for (const sk of ['text', 'fill', 'stroke', 'fontFamily', 'align', 'name'] as const) {
              if (typeof rawP[sk] === 'string') p[sk] = rawP[sk]
            }
            for (const bk of ['bold', 'italic', 'underline', 'visible', 'locked'] as const) {
              if (typeof rawP[bk] === 'boolean') p[bk] = rawP[bk]
            }
            safePatch = p
          }
          const res = updateGroupChildInElements(
            page.elements,
            groupId,
            {
              ...(typeof args.child_id === 'string' && args.child_id.trim() ? { childId: args.child_id.trim() } : {}),
              ...(typeof args.child_index === 'number' && Number.isFinite(args.child_index) ? { childIndex: Math.floor(args.child_index) } : {}),
            },
            safePatch,
          )
          if (!res.updated) return errText(`Group or child not found on slide ${slideNum}`)
          page.elements = res.elements
          summary = `${args.delete_child ? 'Deleted' : 'Updated'} child ${res.childId} inside group ${groupId} on slide ${slideNum}`
          details = { group_id: groupId, child_id: res.childId }
        } else if (action === 'style_image') {
          const elId = String(args.element_id ?? '').trim()
          const target = page.elements.find((e) => e.id === elId && e.type === 'image') as ImageElement | undefined
          if (!target) return errText(`Image element not found on slide ${slideNum}: ${elId}`)
          const styleObj = (args.style && typeof args.style === 'object' ? args.style : {}) as Parameters<typeof applyImageStyle>[1]
          const styled = applyImageStyle(target, styleObj)
          page.elements = page.elements.map((e) => (e.id === elId ? styled : e))
          summary = `Styled image ${elId} on slide ${slideNum}`
          details = { element_id: elId }
        } else if (action === 'powerclip_shape') {
          const elId = String(args.element_id ?? '').trim()
          const target = page.elements.find((e) => e.id === elId)
          if (!target || !isPowerClipShape(target)) {
            return errText(`Shape element not found on slide ${slideNum}: ${elId}`)
          }
          if (args.clear === true) {
            const cleared = applyShapePowerClip(target, null)
            page.elements = page.elements.map((e) => (e.id === elId ? cleared : e))
            summary = `Cleared PowerClip image from shape ${elId} on slide ${slideNum}`
            details = { element_id: elId, cleared: true }
          } else {
            const src = typeof args.image_src === 'string' && args.image_src.trim() ? args.image_src.trim() : target.imageFill?.src
            if (!src) return errText('image_src is required for powerclip_shape')
            let natW = target.imageFill?.naturalWidth ?? Math.round(target.width)
            let natH = target.imageFill?.naturalHeight ?? Math.round(target.height)
            if (typeof args.image_src === 'string' && args.image_src.trim()) {
              try {
                const probed = await probeImageDimensions(src, mediaOwnerScope)
                if (probed && probed.width > 0 && probed.height > 0) {
                  natW = probed.width
                  natH = probed.height
                }
              } catch { /* fallback to shape box dims */ }
            }
            const clipped = applyShapePowerClip(target, {
              src,
              naturalWidth: natW,
              naturalHeight: natH,
              ...(typeof args.scale === 'number' && Number.isFinite(args.scale) ? { scale: args.scale } : {}),
              ...(typeof args.scale_x === 'number' && Number.isFinite(args.scale_x) ? { scaleX: args.scale_x } : {}),
              ...(typeof args.scale_y === 'number' && Number.isFinite(args.scale_y) ? { scaleY: args.scale_y } : {}),
              ...(typeof args.offset_x === 'number' && Number.isFinite(args.offset_x) ? { offsetX: args.offset_x } : {}),
              ...(typeof args.offset_y === 'number' && Number.isFinite(args.offset_y) ? { offsetY: args.offset_y } : {}),
              ...(typeof args.flip_h === 'boolean' ? { flipH: args.flip_h } : {}),
              ...(typeof args.flip_v === 'boolean' ? { flipV: args.flip_v } : {}),
              ...(typeof args.rotation === 'number' && Number.isFinite(args.rotation) ? { rotation: args.rotation } : {}),
            })
            page.elements = page.elements.map((e) => (e.id === elId ? clipped : e))
            summary = `Applied CorelDRAW PowerClip image to shape ${elId} on slide ${slideNum}`
            details = { element_id: elId, imageFill: clipped.imageFill }
          }
        } else if (action === 'crop_image') {
          const elId = String(args.element_id ?? '').trim()
          const rawTarget = page.elements.find((e) => e.id === elId)
          const isImg = rawTarget?.type === 'image'
          const isPcShape = Boolean(rawTarget && isPowerClipShape(rawTarget) && rawTarget.imageFill?.src)
          if (!rawTarget || (!isImg && !isPcShape)) {
            return errText(`Image or PowerClip Shape element not found on slide ${slideNum}: ${elId}`)
          }
          const cropObj = (args.crop && typeof args.crop === 'object' ? args.crop : {}) as {
            fx?: number
            fy?: number
            fw?: number
            fh?: number
          }
          const srcToCrop = isImg ? (rawTarget as ImageElement).src : (rawTarget as ShapeElement).imageFill!.src
          const loaded = await loadImageSourceBytes(srcToCrop, mediaOwnerScope)
          if (!loaded) return errText(`Could not load source image bytes for ${elId}`)
          const probed = await probeImageDimensions(srcToCrop, mediaOwnerScope)
          const refEl = isImg
            ? (rawTarget as ImageElement)
            : {
                x: rawTarget.x,
                y: rawTarget.y,
                width: rawTarget.width,
                height: rawTarget.height,
                naturalWidth: (rawTarget as ShapeElement).imageFill!.naturalWidth,
                naturalHeight: (rawTarget as ShapeElement).imageFill!.naturalHeight,
                src: srcToCrop,
              }
          const geom = computeFullResCropGeometry(refEl, probed?.width || refEl.naturalWidth, probed?.height || refEl.naturalHeight, {
            fx: Number(cropObj.fx ?? 0),
            fy: Number(cropObj.fy ?? 0),
            fw: Number(cropObj.fw ?? 1),
            fh: Number(cropObj.fh ?? 1),
          })
          const needsPreResize =
            !probed ||
            Math.round(geom.renderSrcW) !== Math.round(probed.width) ||
            Math.round(geom.renderSrcH) !== Math.round(probed.height)
          const processed = await processImageSharp({
            bytes: loaded.bytes,
            ...(needsPreResize ? { preResize: { width: geom.renderSrcW, height: geom.renderSrcH } } : {}),
            crop: { left: geom.cropX, top: geom.cropY, width: geom.cropW, height: geom.cropH },
          })
          const stored = await storeBinaryMedia({
            bytes: processed.bytes,
            declaredMime: 'image/png',
            filename: `${elId}-cropped.png`,
            ownerId: auth.userId,
            saveToCatalog: false,
          })
          if (isImg) {
            const updatedImg: ImageElement = {
              ...(rawTarget as ImageElement),
              src: stored.url,
              naturalWidth: processed.width,
              naturalHeight: processed.height,
              x: geom.nextX,
              y: geom.nextY,
              width: geom.nextWidth,
              height: geom.nextHeight,
            }
            page.elements = page.elements.map((e) => (e.id === elId ? updatedImg : e))
            summary = `Cropped image ${elId} at full resolution (${processed.width}×${processed.height}px) on slide ${slideNum}`
            details = { element_id: elId, src: stored.url, pixel_width: processed.width, pixel_height: processed.height, width: geom.nextWidth, height: geom.nextHeight }
          } else {
            const updatedShape = applyShapePowerClip(rawTarget as ShapeElement, {
              src: stored.url,
              naturalWidth: processed.width,
              naturalHeight: processed.height,
              offsetX: 0,
              offsetY: 0,
              scale: 1,
              scaleX: 1,
              scaleY: 1,
            })
            page.elements = page.elements.map((e) => (e.id === elId ? updatedShape : e))
            summary = `Cropped PowerClip image inside shape ${elId} at full resolution (${processed.width}×${processed.height}px) on slide ${slideNum}`
            details = { element_id: elId, src: stored.url, pixel_width: processed.width, pixel_height: processed.height, imageFill: updatedShape.imageFill }
          }
        } else if (action === 'update_chart') {
          const elId = String(args.element_id ?? '').trim()
          const target = page.elements.find((e) => e.id === elId && e.type === 'chart')
          if (!target || target.type !== 'chart') return errText(`Chart element not found on slide ${slideNum}: ${elId}`)
          const validKind =
            args.chart_kind === 'bar' || args.chart_kind === 'line' || args.chart_kind === 'donut' || args.chart_kind === 'scatter'
              ? (args.chart_kind as ChartKind)
              : undefined
          const cleanSeries = Array.isArray(args.series)
            ? (args.series as Record<string, unknown>[]).slice(0, 8).map((sr, si) => ({
                name: String(sr?.name ?? `Series ${si + 1}`).slice(0, 60),
                color: typeof sr?.color === 'string' && sr.color.trim() ? sr.color.trim() : target.series[si]?.color ?? '#3B82F6',
                values: Array.isArray(sr?.values)
                  ? sr.values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) ? Number(v) : 0))
                  : target.series[si]?.values ?? [],
              }))
            : undefined
          const updatedChart = {
            ...target,
            ...(validKind ? { kind: validKind } : {}),
            ...(Array.isArray(args.slice_colors) ? { sliceColors: (args.slice_colors as unknown[]).map(String) } : {}),
            ...(typeof args.interactive_tooltip === 'boolean' ? { interactiveTooltip: args.interactive_tooltip } : {}),
            ...(Array.isArray(args.labels) ? { labels: (args.labels as unknown[]).map(String) } : {}),
            ...(cleanSeries && cleanSeries.length > 0 ? { series: cleanSeries } : {}),
            ...(typeof args.hole === 'number' && Number.isFinite(args.hole) ? { hole: Math.max(0, Math.min(0.85, args.hole)) } : {}),
            ...(typeof args.show_values === 'boolean' ? { showValues: args.show_values } : {}),
            ...(typeof args.show_legend === 'boolean' ? { showLegend: args.show_legend } : {}),
          }
          page.elements = page.elements.map((e) => (e.id === elId ? updatedChart : e))
          summary = `Updated interactive chart ${elId} on slide ${slideNum}`
          details = { element_id: elId, kind: updatedChart.kind, interactive_tooltip: updatedChart.interactiveTooltip !== false }
        } else {
          return errText(`Unknown action for naixte_power_edit: ${action}`)
        }

        const stampedPages = await emitLivePagesReplace(design.id, pages, { prevPages: prevPagesSnap })
        await db.design.update({ where: { id: design.id }, data: { pages: stampedPages as unknown as object } })
        await logAudit(auth, 'naixte_power_edit', design.id, snap.id, summary)

        return okJson({
          ok: true,
          action,
          design_id: design.id,
          slide: slideNum,
          rollback_version_id: snap.id,
          ...details,
        })
      },
    },

    {
      name: 'naixte_import_pdf',
      description:
        'Convert a PDF (base64 or public https URL) into fully editable NAIXTE slides (native text boxes with rich spans, rounded cards, chart bars, lines, SVG vector icons, and embedded images). Creates a new deck or overwrites target_design_id live on canvas.',
      inputSchema: {
        type: 'object',
        properties: {
          pdf_base64: { type: 'string', description: 'Base64-encoded PDF bytes (max ~12 MB via JSON-RPC)' },
          pdf_url: { type: 'string', description: 'Public https:// URL to PDF file (SSRF-guarded)' },
          title: { type: 'string', description: 'Deck title (default: "Imported PDF")' },
          target_design_id: { type: 'string', description: 'Optional existing design ID to replace live on canvas with rollback snapshot' },
        },
      },
      handler: async (args, auth) => {
        const b64Raw = typeof args.pdf_base64 === 'string' ? args.pdf_base64.trim() : ''
        const urlRaw = typeof args.pdf_url === 'string' ? args.pdf_url.trim() : ''
        if (!b64Raw && !urlRaw) return errText('Provide either pdf_base64 or pdf_url')

        let buffer: Buffer
        if (b64Raw) {
          const cleanB64 = b64Raw.replace(/^data:application\/pdf;base64,/i, '')
          buffer = Buffer.from(cleanB64, 'base64')
        } else {
          if (!/^https?:\/\//i.test(urlRaw)) return errText('pdf_url must use http:// or https://')
          const fetched = await safeFetch(urlRaw, { method: 'GET', signal: AbortSignal.timeout(25_000) })
          if (!fetched.ok) return errText(`Failed to fetch PDF (${fetched.status})`)
          const cl = Number(fetched.headers.get('content-length') || '0')
          if (cl > MAX_PDF_IMPORT_BYTES) {
            return errText(`PDF exceeds ${Math.round(MAX_PDF_IMPORT_BYTES / 1048576)} MB limit`)
          }
          if (fetched.body && typeof fetched.body.getReader === 'function') {
            const reader = fetched.body.getReader()
            const chunks: Buffer[] = []
            let total = 0
            try {
              while (true) {
                const { done, value } = await reader.read()
                if (done) break
                if (!value) continue
                total += value.byteLength
                if (total > MAX_PDF_IMPORT_BYTES) {
                  await reader.cancel().catch(() => {})
                  return errText(`PDF exceeds ${Math.round(MAX_PDF_IMPORT_BYTES / 1048576)} MB limit`)
                }
                chunks.push(Buffer.from(value))
              }
            } finally {
              reader.releaseLock()
            }
            buffer = Buffer.concat(chunks, total)
          } else {
            buffer = Buffer.from(await fetched.arrayBuffer())
          }
        }

        const extracted = await extractPdfBuffer(buffer)
        if (!extracted.pages.length) return errText('PDF contained 0 pages')

        const title = (typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'Imported PDF').slice(0, 120)
        const targetId = typeof args.target_design_id === 'string' ? args.target_design_id.trim() : ''
        const width = Math.max(320, Math.round(extracted.width || 1920))
        const height = Math.max(240, Math.round(extracted.height || 1080))

        if (targetId) {
          const existing = await loadOwnedDesign(targetId, auth)
          if (!existing) return errText(`Target design not found or access denied: ${targetId}`)
          const snap = await db.designVersion.create({
            data: {
              designId: existing.id,
              label: `Pre-PDF Import (${title})`,
              name: existing.name,
              width: existing.width,
              height: existing.height,
              pages: existing.pages as object,
            },
          })
          await db.design.update({
            where: { id: existing.id },
            data: {
              name: title,
              width,
              height,
              pages: extracted.pages as unknown as object,
            },
          })
          await emitLivePagesReplace(existing.id, extracted.pages)
          await syncDeckIndex(existing.id, existing.ownerId, title, width, height, extracted.pages, null)
          await logAudit(auth, 'naixte_import_pdf', existing.id, snap.id, `Imported PDF (${extracted.pages.length} slides) live into ${existing.id}`)
          return okJson({
            ok: true,
            design_id: existing.id,
            title,
            size: `${width}x${height}`,
            slideCount: extracted.pages.length,
            rollback_version_id: snap.id,
            url: `/design/${existing.id}`,
          })
        }

        const ownerId = await resolveOwnerIdForCreate(auth)
        const created = await db.design.create({
          data: {
            name: title,
            width,
            height,
            pages: extracted.pages as unknown as object,
            source: 'pdf-import',
            ...(ownerId ? { ownerId } : {}),
          },
        })
        await syncDeckIndex(created.id, ownerId, title, width, height, extracted.pages, null)
        await logAudit(auth, 'naixte_import_pdf', created.id, null, `Created editable PDF deck (${extracted.pages.length} slides)`)
        return okJson({
          ok: true,
          design_id: created.id,
          title,
          size: `${width}x${height}`,
          slideCount: extracted.pages.length,
          url: `/design/${created.id}`,
        })
      },
    },

    {
      name: 'naixte_repair_imported_deck',
      description:
        'Repairs legacy/broken PDF imports on live canvas: strips solid vector-glyph rectangles covering text lines, samples real ink colors & restores dark-card contrast, deduplicates stacked cards, saves a rollback snapshot, and broadcasts live SSE update.',
      inputSchema: {
        type: 'object',
        properties: {
          design_id: { type: 'string', description: 'Optional; defaults to active worksheet in browser' },
          slide_numbers: {
            type: 'array',
            items: { type: 'number' },
            description: 'Optional 1-based slide numbers (defaults to all slides)',
          },
        },
      },
      handler: async (args, auth) => {
        let designId = typeof args.design_id === 'string' ? args.design_id.trim() : ''
        if (!designId) {
          const active = await getActiveWorksheetForAuth(auth)
          if (active?.design_id) designId = active.design_id
        }
        if (!designId) return errText('design_id is required (no active worksheet found)')

        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const pages = (Array.isArray(design.pages) ? design.pages : []) as unknown as PageData[]
        if (!pages.length) return errText('Design has no slides to repair')

        const targetSet = new Set(
          Array.isArray(args.slide_numbers) && args.slide_numbers.length > 0
            ? args.slide_numbers.map((n) => Math.floor(Number(n)) - 1).filter((idx) => idx >= 0 && idx < pages.length)
            : pages.map((_, idx) => idx)
        )

        let removedGlyphRects = 0
        let mergedCardPairs = 0
        let fixedContrastTexts = 0

        const nextPages = pages.map((p, idx) => {
          if (!targetSet.has(idx)) return p
          const res = repairImportedPdfPage(p)
          removedGlyphRects += res.removedGlyphRects
          mergedCardPairs += res.mergedCardPairs
          fixedContrastTexts += res.fixedContrastTexts
          return res.page
        })

        const totalRepaired = removedGlyphRects + mergedCardPairs + fixedContrastTexts
        let rollbackVersionId: string | null = null
        if (totalRepaired > 0) {
          const snap = await db.designVersion.create({
            data: {
              designId: design.id,
              label: `Pre-PDF Repair (${removedGlyphRects} glyph rects cleaned)`,
              name: design.name,
              width: design.width,
              height: design.height,
              pages: pages as unknown as object,
            },
          })
          rollbackVersionId = snap.id
          await db.design.update({ where: { id: design.id }, data: { pages: nextPages as unknown as object } })
          await emitLivePagesReplace(design.id, nextPages)
          await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, nextPages, null)
          await logAudit(auth, 'naixte_repair_imported_deck', design.id, snap.id, `Cleaned ${removedGlyphRects} glyph rects, ${mergedCardPairs} card pairs, ${fixedContrastTexts} contrast texts`)
        }

        return okJson({
          ok: true,
          design_id: design.id,
          repaired_total: totalRepaired,
          removed_glyph_rects: removedGlyphRects,
          merged_card_pairs: mergedCardPairs,
          fixed_contrast_texts: fixedContrastTexts,
          rollback_version_id: rollbackVersionId,
        })
      },
    },

    {
      name: 'naixte_ai_deck_assist',
      description:
        'High-leverage AI Deck Assistant (1-shot whole-deck operations): extract_deck_texts (compact text map across all slides/shapes/tables/notes for 1-shot translation or copywriting), batch_apply_texts (apply bulk text replacements atomically preserving rich-text spans + live HLC sync), generate_speaker_notes (auto-generate executive presenter notes for all/selected slides via configured AI provider with deterministic offline fallback), and audit_deck (deck-wide layout + brand QA report with optional auto_fix_all=true). Omit design_id to act on the active worksheet.',
      inputSchema: {
        type: 'object',
        required: ['action'],
        properties: {
          design_id: { type: 'string', description: 'Target deck ID (omit to use active worksheet)' },
          action: {
            type: 'string',
            enum: ['extract_deck_texts', 'batch_apply_texts', 'generate_speaker_notes', 'audit_deck'],
          },
          slide_numbers: {
            type: 'array',
            items: { type: 'number' },
            description: 'Optional 1-based slide numbers to restrict scope (omit = all slides)',
          },
          updates: {
            type: 'array',
            description:
              'For batch_apply_texts: [{ slide: 1, element_id?, cell_index?, field?: "text"|"notes", text: "..." }]',
            items: {
              type: 'object',
              properties: {
                slide: { type: 'number' },
                element_id: { type: 'string' },
                cell_index: { type: 'number' },
                field: { type: 'string', enum: ['text', 'notes'] },
                text: { type: 'string' },
              },
            },
          },
          language: { type: 'string', description: 'For generate_speaker_notes: target language (e.g. "Indonesian", "English")' },
          tone: { type: 'string', description: 'For generate_speaker_notes: tone (e.g. "executive", "persuasive", "technical")' },
          overwrite_existing: { type: 'boolean', description: 'For generate_speaker_notes: overwrite slides that already have notes (default false)' },
          auto_fix_all: { type: 'boolean', description: 'For audit_deck: automatically repair layout issues across all slides atomically' },
          brand_id: { type: 'string', description: 'For audit_deck: optional brand profile ID for compliance check' },
        },
      },
      handler: async (args, auth) => {
        const action = String(args.action ?? '').trim()
        let designId = typeof args.design_id === 'string' ? args.design_id.trim() : ''
        if (!designId) {
          const active = await getActiveWorksheetForAuth(auth)
          if (active?.design_id) designId = active.design_id
        }
        if (!designId) return errText('design_id is required (no active worksheet found)')
        const design = await loadOwnedDesign(designId, auth)
        if (!design) return errText(`Design not found or access denied: ${designId}`)

        const prevPages = JSON.parse(JSON.stringify(Array.isArray(design.pages) ? design.pages : [])) as PageData[]
        const pages = JSON.parse(JSON.stringify(prevPages)) as PageData[]
        const targetSet =
          Array.isArray(args.slide_numbers) && args.slide_numbers.length > 0
            ? new Set(args.slide_numbers.map((n) => Math.floor(Number(n)) - 1).filter((i) => i >= 0 && i < pages.length))
            : null

        const collectPageTextItems = (els: AnyElement[], slideNum: number, out: Array<Record<string, unknown>>) => {
          for (const el of els) {
            if (el.type === 'text' && el.text.trim()) {
              out.push({ slide: slideNum, element_id: el.id, ...(el.name ? { name: el.name } : {}), type: 'text', text: el.text })
            } else if (
              (el.type === 'rect' || el.type === 'ellipse' || el.type === 'triangle' || el.type === 'star' || el.type === 'polygon' || el.type === 'path') &&
              typeof el.text === 'string' &&
              el.text.trim()
            ) {
              out.push({ slide: slideNum, element_id: el.id, ...(el.name ? { name: el.name } : {}), type: 'shape_text', text: el.text })
            } else if (el.type === 'table') {
              el.cells.forEach((cell, ci) => {
                if (cell?.text?.trim()) {
                  out.push({ slide: slideNum, element_id: el.id, cell_index: ci, type: 'table_cell', text: cell.text })
                }
              })
            } else if (el.type === 'group' && Array.isArray(el.children)) {
              collectPageTextItems(el.children, slideNum, out)
            }
          }
        }

        if (action === 'extract_deck_texts') {
          const slidesOut: Array<{ slide: number; title: string | null; items: Array<Record<string, unknown>>; notes: string | null }> = []
          let totalItems = 0
          pages.forEach((p, idx) => {
            if (targetSet && !targetSet.has(idx)) return
            const items: Array<Record<string, unknown>> = []
            collectPageTextItems(p.elements ?? [], idx + 1, items)
            totalItems += items.length
            slidesOut.push({
              slide: idx + 1,
              title: p.title ?? null,
              items,
              notes: p.notes?.trim() ? p.notes : null,
            })
          })
          return okJson({
            ok: true,
            action,
            design_id: design.id,
            title: design.name,
            total_slides: slidesOut.length,
            total_text_items: totalItems,
            slides: slidesOut,
          })
        }

        if (action === 'batch_apply_texts') {
          const updates = Array.isArray(args.updates) ? (args.updates as Record<string, unknown>[]) : []
          if (!updates.length) return errText('updates[] array is required for batch_apply_texts')
          const findById = (els: AnyElement[], id: string): AnyElement | undefined => {
            for (const el of els) {
              if (el.id === id) return el
              if (el.type === 'group' && Array.isArray(el.children)) {
                const hit = findById(el.children, id)
                if (hit) return hit
              }
            }
            return undefined
          }

          let applied = 0
          const warnings: string[] = []
          for (let ui = 0; ui < updates.length; ui++) {
            const u = updates[ui]
            const slideIdx = Math.floor(Number(u.slide ?? u.slide_number ?? 0)) - 1
            const nextText = typeof u.text === 'string' ? u.text : null
            if (slideIdx < 0 || slideIdx >= pages.length || nextText === null) {
              warnings.push(`updates[${ui}]: invalid slide or missing text`)
              continue
            }
            const page = pages[slideIdx]
            if (u.field === 'notes') {
              page.notes = nextText
              applied++
              continue
            }
            const elId = typeof u.element_id === 'string' ? u.element_id.trim() : ''
            if (!elId) {
              warnings.push(`updates[${ui}]: element_id required`)
              continue
            }
            const el = findById(page.elements ?? [], elId)
            if (!el) {
              warnings.push(`updates[${ui}]: element ${elId} not found on slide ${slideIdx + 1}`)
              continue
            }
            if (el.type === 'text') {
              if (Array.isArray(el.spans) && el.spans.length) {
                el.spans = reconcileSpans(el.spans, el.text, nextText) ?? undefined
              }
              el.text = nextText
              applied++
            } else if (el.type === 'rect' || el.type === 'ellipse' || el.type === 'triangle' || el.type === 'star' || el.type === 'polygon' || el.type === 'path') {
              el.text = nextText
              applied++
            } else if (el.type === 'table') {
              const ci = typeof u.cell_index === 'number' && Number.isFinite(u.cell_index) ? Math.floor(u.cell_index) : -1
              if (ci < 0 || ci >= el.cells.length) {
                warnings.push(`updates[${ui}]: cell_index ${ci} out of range for table ${elId}`)
                continue
              }
              el.cells[ci] = { ...(el.cells[ci] ?? { text: '' }), text: nextText }
              applied++
            } else {
              warnings.push(`updates[${ui}]: element ${elId} (${el.type}) does not hold text`)
            }
          }

          if (applied === 0) {
            return okJson({ ok: false, action, design_id: design.id, applied: 0, warnings, rollback_version_id: null })
          }

          const snap = await db.designVersion.create({
            data: {
              designId: design.id,
              label: `Pre-Batch-Text (${applied} edits)`,
              name: design.name,
              width: design.width,
              height: design.height,
              pages: prevPages as unknown as object,
            },
          })
          const stamped = await emitLivePagesReplace(design.id, pages, { prevPages })
          await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
          await syncDeckIndex(design.id, design.ownerId, design.name, design.width, design.height, stamped, null)
          await logAudit(auth, 'naixte_ai_deck_assist', design.id, snap.id, `Batch-applied ${applied} text updates`)
          return okJson({
            ok: true,
            action,
            design_id: design.id,
            applied,
            ...(warnings.length ? { warnings } : {}),
            rollback_version_id: snap.id,
          })
        }

        if (action === 'generate_speaker_notes') {
          const lang = typeof args.language === 'string' && args.language.trim() ? args.language.trim() : 'Indonesian'
          const tone = typeof args.tone === 'string' && args.tone.trim() ? args.tone.trim() : 'executive'
          const overwrite = args.overwrite_existing === true

          const slidesToDraft: Array<{ idx: number; slideNum: number; summaryText: string }> = []
          pages.forEach((p, idx) => {
            if (targetSet && !targetSet.has(idx)) return
            if (!overwrite && p.notes?.trim()) return
            const items: Array<Record<string, unknown>> = []
            collectPageTextItems(p.elements ?? [], idx + 1, items)
            const joined = items.map((it) => String(it.text ?? '')).join(' | ').slice(0, 600)
            slidesToDraft.push({ idx, slideNum: idx + 1, summaryText: joined || p.title || `Slide ${idx + 1}` })
          })

          if (!slidesToDraft.length) {
            return okJson({ ok: true, action, design_id: design.id, notes_generated: 0, mode: 'skipped_existing' })
          }

          let notesMap: Record<string, string> = {}
          let engine: 'ai_provider' | 'deterministic_fallback' = 'deterministic_fallback'

          try {
            const slot = await getClientForSlotForUser('text', auth.userId)
            if (slot?.zai) {
              const prompt = [
                `Write concise, practical presenter speaker notes (2-4 spoken sentences per slide, ${tone} tone, in ${lang}) for the presentation "${design.name}".`,
                'Return ONLY JSON mapping slide number strings to note text: {"1": "...", "2": "..."}.',
                'Slides:',
                ...slidesToDraft.map((s) => `Slide ${s.slideNum}: ${s.summaryText}`),
              ].join('\n')
              const rawCreate = slot.zai.chat.completions.create as unknown as (
                b: Record<string, unknown>
              ) => Promise<{ choices?: { message?: { content?: unknown } }[] }>
              const completion = await rawCreate({
                ...(slot.model ? { model: slot.model } : {}),
                messages: [
                  { role: 'system', content: 'You are an executive presentation coach. Output valid JSON only.' },
                  { role: 'user', content: prompt },
                ],
                thinking: { type: 'disabled' },
              })
              const raw = String(completion.choices?.[0]?.message?.content ?? '')
              const s = raw.indexOf('{')
              const e = raw.lastIndexOf('}')
              if (s >= 0 && e > s) {
                const parsed = JSON.parse(raw.slice(s, e + 1)) as Record<string, unknown>
                for (const sl of slidesToDraft) {
                  const val = parsed[String(sl.slideNum)]
                  if (typeof val === 'string' && val.trim()) {
                    notesMap[String(sl.slideNum)] = val.trim().slice(0, 1200)
                  }
                }
                if (Object.keys(notesMap).length > 0) engine = 'ai_provider'
              }
            }
          } catch {
            // Fall through to deterministic speaker-notes builder so MCP works offline too
            notesMap = {}
          }

          let updatedCount = 0
          for (const sl of slidesToDraft) {
            const generated =
              notesMap[String(sl.slideNum)] ||
              `[Slide ${sl.slideNum}/${pages.length}] Fokus utama: ${sl.summaryText.slice(0, 260)}. Tekankan dampak keputusan bisnis dan langkah tindak lanjut sebelum berpindah ke slide berikutnya.`
            pages[sl.idx].notes = generated
            updatedCount++
          }

          const snap = await db.designVersion.create({
            data: {
              designId: design.id,
              label: `Pre-Speaker-Notes (${updatedCount} slides)`,
              name: design.name,
              width: design.width,
              height: design.height,
              pages: prevPages as unknown as object,
            },
          })
          const stamped = await emitLivePagesReplace(design.id, pages, { prevPages })
          await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
          await logAudit(auth, 'naixte_ai_deck_assist', design.id, snap.id, `Generated speaker notes for ${updatedCount} slide(s) via ${engine}`)
          return okJson({
            ok: true,
            action,
            design_id: design.id,
            engine,
            notes_generated: updatedCount,
            slides_updated: slidesToDraft.map((s) => s.slideNum),
            rollback_version_id: snap.id,
          })
        }

        if (action === 'audit_deck') {
          let totalFixes = 0
          let rollbackVersionId: string | null = null
          if (args.auto_fix_all === true) {
            const fixedPages = pages.map((p, idx) => {
              if (targetSet && !targetSet.has(idx)) return p
              const res = autoFixSlidePage(p, design.width, design.height)
              totalFixes += res.fixesApplied
              return res.page
            })
            if (totalFixes > 0) {
              const snap = await db.designVersion.create({
                data: {
                  designId: design.id,
                  label: `Pre-Deck-Audit-Fix (${totalFixes} fixes)`,
                  name: design.name,
                  width: design.width,
                  height: design.height,
                  pages: prevPages as unknown as object,
                },
              })
              rollbackVersionId = snap.id
              const stamped = await emitLivePagesReplace(design.id, fixedPages, { prevPages })
              await db.design.update({ where: { id: design.id }, data: { pages: stamped as unknown as object } })
              for (let i = 0; i < stamped.length; i++) pages[i] = stamped[i]
              await logAudit(auth, 'naixte_ai_deck_assist', design.id, snap.id, `Deck-wide auto-fix applied ${totalFixes} layout fixes`)
            }
          }

          const slideNums = targetSet ? [...targetSet].map((i) => i + 1) : undefined
          const layoutReport = inspectDeckLayout(pages, design.width, design.height, { slideNumbers: slideNums })
          let brandAudit: { brand_id: string; score: number; compliant: boolean; issue_count: number } | null = null
          try {
            let brandId = typeof args.brand_id === 'string' && args.brand_id.trim() ? args.brand_id.trim() : undefined
            if (!brandId) {
              const idxRow = await naixteQuery<{ brand_profile_id: string | null }>(
                `SELECT brand_profile_id FROM naixte.deck_index WHERE canvix_design_id = $1 LIMIT 1`,
                [design.id]
              )
              brandId = idxRow.rows[0]?.brand_profile_id ?? undefined
            }
            const brand = await resolveBrandProfile(brandId, auth.userId)
            const ba = auditBrandCompliance(pages, brand)
            brandAudit = { brand_id: brand.id, score: ba.score, compliant: ba.compliant, issue_count: ba.issueCount }
          } catch {
            brandAudit = null
          }

          const worstSlides = [...layoutReport.slides]
            .sort((a, b) => a.score - b.score)
            .slice(0, 5)
            .map((s) => ({ slide: s.slide, score: s.score, issues: s.issues.length }))

          return okJson({
            ok: true,
            action,
            design_id: design.id,
            title: design.name,
            slides_audited: layoutReport.slides.length,
            overall_layout_score: layoutReport.overallScore,
            total_layout_issues: layoutReport.totalIssues,
            worst_slides: worstSlides,
            ...(brandAudit ? { brand_audit: brandAudit } : {}),
            ...(totalFixes > 0 ? { fixes_applied: totalFixes, rollback_version_id: rollbackVersionId } : {}),
          })
        }

        return errText(`Unknown action for naixte_ai_deck_assist: ${action}`)
      },
    },
  ]
}
