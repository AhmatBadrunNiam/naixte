import { NextRequest, NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth/session'
import { isSameOrigin, CSRF_REJECTED } from '@/lib/auth/csrf'
import { withLogging } from '@/lib/observability'
import type { PageData } from '@/lib/types'
import {
  AVAILABLE_DEVICE_MOCKUPS,
  renderDeviceMockupPng,
  type DeviceMockupPreset,
} from '@/naixte/device-mockups'
import {
  buildFilmGrainOverlayDataUrl,
  cropImageForFrame,
  loadImageSourceBytes,
  processImageSharp,
  renderSlideToPng,
  storeBinaryMedia,
} from '@/naixte/media-vision'
import {
  autoFixSlidePage,
  inspectSlidePage,
  type InspectDesignType,
} from '@/naixte/slide-inspector'
import { buildSemanticSlide, DEFAULT_BRAND_PROFILE } from '@/naixte/slide-engine'
import {
  buildCertificateFrameElements,
  buildFishboneDiagramElements,
  buildSignatureBlockElements,
  type CertificateFrameStyle,
  type FishboneCategoryInput,
} from '@/naixte/diagram-cert-widgets'
import { fillPagesForRow } from '@/naixte/deck-ops'
import { createPage, createTextElement } from '@/lib/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function __naixte_pro_tools_post(req: NextRequest) {
  if (!isSameOrigin(req)) return NextResponse.json(CSRF_REJECTED, { status: 403 })
  const user = await getSessionUser(req)
  if (!user) {
    return NextResponse.json({ error: 'Not signed in' }, { status: 401 })
  }

  let body: Record<string, unknown>
  try {
    body = (await req.json()) as Record<string, unknown>
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 })
  }

  const action = String(body.action || '').trim()

  try {
    if (action === 'device_mockup') {
      const preset = (AVAILABLE_DEVICE_MOCKUPS.includes(String(body.preset) as DeviceMockupPreset)
        ? String(body.preset)
        : 'macbook-pro-angled') as DeviceMockupPreset
      const urlText = typeof body.urlText === 'string' ? body.urlText.trim() : undefined

      let screenBytes: Buffer | null = null
      if (body.page && typeof body.page === 'object') {
        const w = Math.min(2560, Math.max(320, Number(body.width) || 1920))
        const h = Math.min(2560, Math.max(320, Number(body.height) || 1080))
        const rendered = await renderSlideToPng(body.page as PageData, w, h, 1200)
        screenBytes = rendered.pngBytes
      } else if (typeof body.src === 'string' && body.src.trim()) {
        const loaded = await loadImageSourceBytes(body.src.trim())
        screenBytes = loaded.bytes
      }

      if (!screenBytes) {
        return NextResponse.json({ error: 'Provide either active slide page or image src' }, { status: 400 })
      }

      const mockup = await renderDeviceMockupPng({ preset, screenBytes, urlText })
      const stored = await storeBinaryMedia({
        bytes: mockup.bytes,
        declaredMime: 'image/png',
        filename: `mockup-${preset}-${Date.now().toString(36)}.png`,
        ownerId: user.id,
        saveToCatalog: false,
      })

      return NextResponse.json({
        ok: true,
        url: stored.url,
        width: mockup.width,
        height: mockup.height,
        preset,
      })
    }

    if (action === 'photo_fx') {
      const src = typeof body.src === 'string' ? body.src.trim() : ''
      if (!src) return NextResponse.json({ error: 'src is required' }, { status: 400 })

      const loaded = await loadImageSourceBytes(src)
      const processed = await processImageSharp({
        bytes: loaded.bytes,
        ...(body.duotone && typeof body.duotone === 'object'
          ? {
              duotone: body.duotone as {
                shadowColor: string
                highlightColor: string
                intensity?: number
              },
            }
          : {}),
        ...(body.fadeToColor && typeof body.fadeToColor === 'object'
          ? {
              fadeToColor: body.fadeToColor as {
                color: string
                direction?: 'bottom' | 'top' | 'left' | 'right'
                start?: number
                end?: number
              },
            }
          : {}),
        ...(typeof body.fadeBottom === 'number' ? { fadeBottom: body.fadeBottom } : {}),
        ...(typeof body.fadeTop === 'number' ? { fadeTop: body.fadeTop } : {}),
        ...(typeof body.fadeLeft === 'number' ? { fadeLeft: body.fadeLeft } : {}),
        ...(typeof body.fadeRight === 'number' ? { fadeRight: body.fadeRight } : {}),
        ...(body.removeSolidBg && typeof body.removeSolidBg === 'object'
          ? { removeSolidBg: body.removeSolidBg as { color?: string; tolerance?: number } }
          : {}),
        ...(typeof body.grain === 'number' ? { grain: body.grain } : {}),
      })

      const stored = await storeBinaryMedia({
        bytes: processed.bytes,
        declaredMime: 'image/png',
        filename: `photo-fx-${Date.now().toString(36)}.png`,
        ownerId: user.id,
        saveToCatalog: false,
      })

      return NextResponse.json({
        ok: true,
        url: stored.url,
        width: processed.width,
        height: processed.height,
      })
    }

    if (action === 'frame_crop') {
      const src = typeof body.src === 'string' ? body.src.trim() : ''
      if (!src) return NextResponse.json({ error: 'src is required' }, { status: 400 })
      const cropped = await cropImageForFrame({
        src,
        targetWidth: Math.max(64, Number(body.targetWidth) || 400),
        targetHeight: Math.max(64, Number(body.targetHeight) || 400),
        focalX: body.focalX !== undefined ? Number(body.focalX) : 0.5,
        focalY: body.focalY !== undefined ? Number(body.focalY) : 0.5,
        zoom: body.zoom !== undefined ? Number(body.zoom) : 1.2,
        ownerId: user.id,
      })
      if (!cropped) {
        return NextResponse.json({ error: 'Failed to crop frame photo' }, { status: 422 })
      }
      return NextResponse.json({ ok: true, ...cropped })
    }

    if (action === 'film_grain') {
      const w = Math.min(2560, Math.max(200, Number(body.width) || 1080))
      const h = Math.min(2560, Math.max(200, Number(body.height) || 1080))
      const intensity = Math.min(0.35, Math.max(0.02, Number(body.intensity) || 0.08))
      const dataUrl = await buildFilmGrainOverlayDataUrl(w, h, intensity)
      return NextResponse.json({ ok: true, dataUrl, width: w, height: h })
    }

    if (action === 'inspect_layout') {
      if (!body.page || typeof body.page !== 'object') {
        return NextResponse.json({ error: 'page is required' }, { status: 400 })
      }
      const w = Math.max(200, Number(body.width) || 1920)
      const h = Math.max(200, Number(body.height) || 1080)
      const slideNum = Math.max(1, Number(body.slideNumber) || 1)
      const designType = (['auto', 'presentation', 'poster', 'social', 'diagram'].includes(String(body.designType))
        ? String(body.designType)
        : 'auto') as InspectDesignType
      const report = inspectSlidePage(body.page as PageData, slideNum, w, h, { designType })
      return NextResponse.json({ ok: true, report })
    }

    if (action === 'auto_fix_layout') {
      if (!body.page || typeof body.page !== 'object') {
        return NextResponse.json({ error: 'page is required' }, { status: 400 })
      }
      const w = Math.max(200, Number(body.width) || 1920)
      const h = Math.max(200, Number(body.height) || 1080)
      const slideNum = Math.max(1, Number(body.slideNumber) || 1)
      const pageCopy = JSON.parse(JSON.stringify(body.page)) as PageData
      const { page: fixedPage, fixesApplied } = autoFixSlidePage(pageCopy, w, h)
      const report = inspectSlidePage(fixedPage, slideNum, w, h)
      return NextResponse.json({
        ok: true,
        fixedCount: fixesApplied,
        elements: fixedPage.elements,
        report,
      })
    }

    if (action === 'golden_circle') {
      const w = Math.max(640, Number(body.width) || 1920)
      const h = Math.max(360, Number(body.height) || 1080)
      const slideNum = Math.max(1, Number(body.slideNumber) || 1)
      const totalSlides = Math.max(slideNum, Number(body.totalSlides) || slideNum)
      const page = buildSemanticSlide(
        {
          layout: 'golden_circle',
          title: typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'Value\nProposition',
          subtitle: typeof body.subtitle === 'string' && body.subtitle.trim() ? body.subtitle.trim() : 'Strategic Framework\nThe Golden Circle',
          meta: typeof body.meta === 'string' && body.meta.trim() ? body.meta.trim() : 'Strategic Framework The Golden Circle',
          cards: Array.isArray(body.cards) ? (body.cards as { title: string; badge?: string; detail: string }[]) : undefined,
        },
        DEFAULT_BRAND_PROFILE,
        slideNum,
        totalSlides,
        w,
        h
      )
      return NextResponse.json({ ok: true, page })
    }

    if (action === 'fishbone') {
      const w = Math.max(960, Number(body.width) || 1920)
      const h = Math.max(540, Number(body.height) || 1080)
      const categories = Array.isArray(body.categories) ? (body.categories as FishboneCategoryInput[]) : []
      if (categories.length === 0) {
        return NextResponse.json({ error: 'categories[] is required' }, { status: 400 })
      }
      const elements = buildFishboneDiagramElements({
        effect: typeof body.effect === 'string' && body.effect.trim() ? body.effect.trim() : 'Penurunan HPP',
        spineTitle: typeof body.spineTitle === 'string' ? body.spineTitle : 'Root Cause Analysis — 5M Ishikawa',
        width: w,
        height: h,
        effectColor: typeof body.effectColor === 'string' ? body.effectColor : '#7C6CE0',
        boneColor: typeof body.boneColor === 'string' ? body.boneColor : '#1E3A8A',
        categoryColor: typeof body.categoryColor === 'string' ? body.categoryColor : '#FDE047',
        categories,
      })
      return NextResponse.json({ ok: true, elements })
    }

    if (action === 'certificate') {
      const w = Math.max(800, Number(body.width) || 1754)
      const h = Math.max(600, Number(body.height) || 1240)
      const style = (['corporate-wave', 'executive-gold', 'minimal-modern'].includes(String(body.style))
        ? String(body.style)
        : 'corporate-wave') as CertificateFrameStyle
      const primaryColor = typeof body.primaryColor === 'string' ? body.primaryColor : '#334B8E'
      const accentColor = typeof body.accentColor === 'string' ? body.accentColor : '#E3262E'
      const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'APPRECIATE LETTER'
      const subtitle =
        typeof body.subtitle === 'string' && body.subtitle.trim()
          ? body.subtitle.trim()
          : 'With great appreciation and pride, this certificate is presented to:'
      const recipient = typeof body.recipient === 'string' && body.recipient.trim() ? body.recipient.trim() : '{{name}}'
      const bodyText =
        typeof body.bodyText === 'string' && body.bodyText.trim()
          ? body.bodyText.trim()
          : 'In recognition of outstanding mentoring, strategic leadership, and measurable operational excellence impact delivered throughout the program.'
      const highlightMetric = typeof body.highlightMetric === 'string' ? body.highlightMetric.trim() : ''

      const page = createPage()
      page.width = w
      page.height = h
      const els = [
        ...buildCertificateFrameElements({
          width: w,
          height: h,
          style,
          primaryColor,
          accentColor,
          watermarkText: typeof body.watermarkText === 'string' ? body.watermarkText : undefined,
          watermarkSubtext: typeof body.watermarkSubtext === 'string' ? body.watermarkSubtext : undefined,
        }),
        createTextElement({
          name: 'cert-title',
          x: Math.round(w * 0.2),
          y: Math.round(h * 0.08),
          width: Math.round(w * 0.6),
          height: 82,
          text: title,
          fontFamily: 'Montserrat',
          fontSize: Math.round(h * 0.052),
          bold: true,
          fill: primaryColor,
          align: 'center',
          letterSpacing: 2,
          autoFit: true,
        }),
        createTextElement({
          name: 'cert-subtitle',
          x: Math.round(w * 0.2),
          y: Math.round(h * 0.175),
          width: Math.round(w * 0.6),
          height: 40,
          text: subtitle,
          fontFamily: 'EB Garamond',
          fontSize: Math.round(h * 0.023),
          fill: '#1E293B',
          align: 'center',
          autoFit: true,
        }),
        createTextElement({
          name: 'cert-recipient',
          x: Math.round(w * 0.16),
          y: Math.round(h * 0.235),
          width: Math.round(w * 0.68),
          height: 82,
          text: recipient,
          fontFamily: 'Montserrat',
          fontSize: Math.round(h * 0.046),
          bold: true,
          fill: accentColor,
          align: 'center',
          autoFit: true,
        }),
        createTextElement({
          name: 'cert-body',
          x: Math.round(w * 0.07),
          y: Math.round(h * 0.345),
          width: Math.round(w * 0.86),
          height: Math.round(h * 0.36),
          text: highlightMetric ? `${bodyText}\n\n${highlightMetric}` : bodyText,
          ...(highlightMetric
            ? {
                spans: [
                  { text: `${bodyText}\n\n` },
                  { text: highlightMetric, bold: true, color: '#0F172A' },
                ],
              }
            : {}),
          fontFamily: 'EB Garamond',
          fontSize: Math.round(h * 0.025),
          fill: '#111827',
          align: 'center',
          lineHeight: 1.44,
          autoFit: true,
        }),
        ...buildSignatureBlockElements({
          x: Math.round(w * 0.24),
          y: Math.round(h * 0.74),
          width: 400,
          cityDate: typeof body.cityDate === 'string' ? body.cityDate : 'Makassar, 18 September 2026',
          signerName: typeof body.signerName === 'string' && body.signerName.trim() ? body.signerName.trim() : 'Kurniawan Tanjung',
          signerTitle: typeof body.signerTitle === 'string' ? body.signerTitle : 'Direktur Utama',
          signatureSrc: typeof body.signatureSrc === 'string' ? body.signatureSrc : undefined,
        }),
      ]
      page.elements = els
      return NextResponse.json({ ok: true, page })
    }

    if (action === 'bulk_csv') {
      if (!body.page || typeof body.page !== 'object' || !Array.isArray(body.rows)) {
        return NextResponse.json({ error: 'page template and rows[] are required' }, { status: 400 })
      }
      const rows = (body.rows as Record<string, string>[]).slice(0, 60)
      const generated: PageData[] = []
      for (const row of rows) {
        const filled = fillPagesForRow([body.page as PageData], row)
        if (filled[0]) generated.push(filled[0])
      }
      return NextResponse.json({ ok: true, count: generated.length, pages: generated })
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Pro tool operation failed' },
      { status: 500 }
    )
  }
}

export const POST = withLogging('POST /api/naixte/pro-tools', __naixte_pro_tools_post)
