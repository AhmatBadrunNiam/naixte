'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Loader2, FileImage, FileType2, FileCode2, Film, ImagePlay, Presentation, Archive } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { captureStage, canvasBridge } from './canvas/canvas-bridge'
import { exportDesignToSVGs, downloadSVG } from '@/lib/svg-export'
import { collectPluginElements, primePluginRenders } from '@/lib/plugins/renderer-cache'
import {
  chooseVideoExportEngine,
  computeExportSize,
  detectVideoFormat,
  detectWebCodecsVideoSupport,
  downloadVideo,
  buildTimeline,
  estimateVideoDuration,
  exportVideo,
  pagesHaveAutoplayAudio,
  pagesHaveSfxCues,
  pagesHaveAutoplayVideo,
  type VideoExportEngineDecision,
} from '@/lib/video-export'
import { planGifFrames, selectGifPages, type GifPageRange } from '@/lib/gif-plan'
import { WEBP_QUALITY, assertWebpDataUrl, canvasEncodesWebp } from '@/lib/webp-plan'
import { toast } from '@/hooks/use-toast'
import { Progress } from '@/components/ui/progress'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

function sanitizeFilename(name: string): string {
  return (name || 'naixte-design').trim().toLowerCase().replace(/[^a-z0-9-_ ]/g, '').replace(/\s+/g, '-') || 'naixte-design'
}

function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',')
  if (!dataUrl.startsWith('data:') || comma < 0) {
    throw new Error('Export produced invalid image data.')
  }
  const header = dataUrl.slice(5, comma)
  const mime = header.split(';')[0] || 'application/octet-stream'
  const bytes = dataUrlToUint8Array(dataUrl)
  if (!bytes.length) {
    throw new Error('Export produced an empty file. Try a lower resolution scale.')
  }
  return new Blob([bytes as BlobPart], { type: mime })
}

function triggerDownload(url: string, filename: string) {
  let href = url
  let revoke = false
  // Chromium rejects/corrupts <a href="data:..."> above ~2 MB (common for 2x-4x PNGs).
  // Always convert data URLs to Blob object URLs before triggering the download.
  if (url.startsWith('data:')) {
    const blob = dataUrlToBlob(url)
    href = URL.createObjectURL(blob)
    revoke = true
  }
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  if (revoke) {
    setTimeout(() => URL.revokeObjectURL(href), 60_000)
  }
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',')
  const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/**
 * Parse a 1-based page selection spec like "1, 3-5" into sorted unique 0-based page indices.
 * Returns null if the spec is empty or contains invalid / out-of-range tokens.
 */
export function parsePageRange(spec: string, totalPages: number): number[] | null {
  const trimmed = spec.trim()
  if (!trimmed || totalPages < 1) return null
  const out = new Set<number>()
  for (const part of trimmed.split(',')) {
    const token = part.trim()
    if (!token) return null
    const dash = token.match(/^(\d+)\s*-\s*(\d+)$/)
    if (dash) {
      const start = parseInt(dash[1], 10)
      const end = parseInt(dash[2], 10)
      if (start < 1 || end < 1 || start > end || end > totalPages) return null
      for (let p = start; p <= end; p++) out.add(p - 1)
    } else if (/^\d+$/.test(token)) {
      const p = parseInt(token, 10)
      if (p < 1 || p > totalPages) return null
      out.add(p - 1)
    } else {
      return null
    }
  }
  return out.size > 0 ? Array.from(out).sort((a, b) => a - b) : null
}

const SCALES = [
  { id: 1, label: '1×', hint: 'Standard' },
  { id: 2, label: '2×', hint: 'High-res' },
  { id: 3, label: '3×', hint: 'Print' },
  { id: 4, label: '4×', hint: 'Ultra 4K' },
]

const FORMATS = [
  { id: 'png', label: 'PNG', hint: 'Lossless · transparency', icon: FileImage },
  { id: 'jpg', label: 'JPG', hint: 'Smaller file', icon: FileImage },
  { id: 'webp', label: 'WebP', hint: 'Modern · smallest file', icon: FileImage },
  { id: 'pdf', label: 'PDF', hint: 'Vector text · all pages', icon: FileType2 },
  { id: 'pptx', label: 'PPTX', hint: 'PowerPoint · editable slides', icon: Presentation },
  { id: 'svg', label: 'SVG', hint: 'Vector · editable', icon: FileCode2 },
  { id: 'mp4', label: 'Video', hint: 'MP4 / WebM · animated', icon: Film },
  { id: 'gif', label: 'GIF', hint: 'Animated · loops', icon: ImagePlay },
] as const

/** v0.15 (R5): GIF export options — size caps, centisecond-friendly
 *  frame rates, and dithering (the roadmap acceptance: "size cap +
 *  dithering options"). */
const GIF_SIZES = [
  { id: 480, label: 'Small', hint: '480 px' },
  { id: 720, label: 'Medium', hint: '720 px' },
  { id: 1080, label: 'Large', hint: '1080 px' },
] as const

const GIF_FPSES = [
  { id: 10, label: '10 fps', hint: 'Smallest file' },
  { id: 15, label: '15 fps', hint: 'Balanced' },
  { id: 20, label: '20 fps', hint: 'Smooth' },
] as const

type FormatId = (typeof FORMATS)[number]['id']

export function ExportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const name = useEditorStore((s) => s.designName)
  const pages = useEditorStore((s) => s.pages)
  const designWidth = useEditorStore((s) => s.width)
  const designHeight = useEditorStore((s) => s.height)
  const setCurrentPage = useEditorStore((s) => s.setCurrentPage)
  const currentPage = useEditorStore((s) => s.currentPage)
  const safeCurrentPage = Math.max(0, Math.min(currentPage, Math.max(0, pages.length - 1)))

  const [format, setFormat] = useState<FormatId>('png')
  const [scale, setScale] = useState(2)
  const [pageMode, setPageMode] = useState<'current' | 'all' | 'custom'>('current')
  const [customRange, setCustomRange] = useState('')
  const [transparentBg, setTransparentBg] = useState(false)
  const [bundleZip, setBundleZip] = useState(true)
  const [quality, setQuality] = useState(92)
  const [cropMarksAndBleed, setCropMarksAndBleed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [progressLabel, setProgressLabel] = useState('')
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  // v0.15 (R5): GIF options — size cap, frame rate, dithering, and
  // the page range ("a social-loop GIF from any page range")
  const [gifSize, setGifSize] = useState<number>(720)
  const [gifFps, setGifFps] = useState<number>(15)
  const [gifDither, setGifDither] = useState(true)
  const [gifRangeMode, setGifRangeMode] = useState<'current' | 'all' | 'range'>('all')
  const [gifFrom, setGifFrom] = useState(1)
  const [gifToOverride, setGifToOverride] = useState<number | null>(null)
  const gifTo = gifToOverride === null ? pages.length : Math.max(1, Math.min(gifToOverride, pages.length))
  const videoFormat = useMemo(() => (open ? detectVideoFormat() : null), [open])
  const videoDuration = useMemo(() => (open ? estimateVideoDuration(pages) : 0), [open, pages])
  const hasAutoplayVideo = useMemo(() => (open ? pagesHaveAutoplayVideo(pages) : false), [open, pages])
  // v0.15 R2: which engine will exportVideo use for THIS design?
  // (audio designs keep MediaRecorder; silent designs get WebCodecs)
  const [engine, setEngine] = useState<VideoExportEngineDecision | null>(null)
  useEffect(() => {
    if (!open) return
    let live = true
    void (async () => {
      const { width, height } = computeExportSize(
        designWidth || 1080,
        designHeight || 1080,
        scale >= 4 ? 2560 : scale === 3 ? 1920 : scale === 2 ? 1440 : 960,
      )
      const wc = await detectWebCodecsVideoSupport(width, height)
      const mr = detectVideoFormat()
      const decision = chooseVideoExportEngine({
        webcodecs: wc.supported,
        mediaRecorder: mr !== null,
        mediaRecorderAudio: mr?.audio ?? false,
        hasPageAudio: pagesHaveAutoplayAudio(pages),
        // v0.22: transition/element SFX are timeline audio too — the
        // dialog's engine note must match what exportVideo will do
        hasSfxCues: pagesHaveSfxCues(pages),
      })
      if (live) setEngine(decision)
    })()
    return () => {
      live = false
    }
  }, [open, pages, scale, designWidth, designHeight])

  // Wave 5: does THIS browser's canvas actually encode WebP?
  const [webpSupported, setWebpSupported] = useState<boolean | null>(null)
  useEffect(() => {
    if (!open || webpSupported !== null) return
    let live = true
    void (async () => {
      const scratch = document.createElement('canvas')
      scratch.width = 1
      scratch.height = 1
      const supported = canvasEncodesWebp((m) => scratch.toDataURL(m, 0.8))
      if (live) setWebpSupported(supported)
    })()
    return () => {
      live = false
    }
  }, [open, webpSupported])

  const base = sanitizeFilename(name)
  const parsedCustomIndices = pageMode === 'custom' ? parsePageRange(customRange, pages.length) : null
  const selectedPageIndices =
    pages.length <= 1 || pageMode === 'current'
      ? [safeCurrentPage]
      : pageMode === 'all'
        ? pages.map((_, i) => i)
        : (parsedCustomIndices ?? [])
  const customRangeInvalid = pages.length > 1 && format !== 'mp4' && format !== 'gif' && pageMode === 'custom' && parsedCustomIndices === null
  const pageCount = selectedPageIndices.length
  const canZipBundle =
    selectedPageIndices.length > 1 &&
    (format === 'png' || format === 'jpg' || format === 'webp' || format === 'svg')
  const estWidth = (canvasBridge.pageWidth || designWidth || 1080) * scale
  const estHeight = (canvasBridge.pageHeight || designHeight || 1080) * scale

  // GIF pre-flight: skipped completely while dialog is closed
  const { gifPages, gifError, gifDuration, gifFrames } = useMemo(() => {
    if (!open || format !== 'gif') {
      return { gifPages: null as typeof pages | null, gifError: null as string | null, gifDuration: 0, gifFrames: 0 }
    }
    const gifRange: GifPageRange =
      gifRangeMode === 'all'
        ? { mode: 'all' }
        : gifRangeMode === 'current'
          ? { mode: 'current', currentPage: safeCurrentPage }
          : { mode: 'range', from: Math.min(gifFrom, pages.length), to: Math.min(gifTo, pages.length) }
    try {
      const selected = selectGifPages(pages, gifRange)
      const { total } = buildTimeline(selected)
      const plan = planGifFrames(total, gifFps)
      return { gifPages: selected, gifError: null, gifDuration: plan.durationSec, gifFrames: plan.frames }
    } catch (e) {
      return { gifPages: null, gifError: e instanceof Error ? e.message : String(e), gifDuration: 0, gifFrames: 0 }
    }
  }, [open, format, pages, gifRangeMode, safeCurrentPage, gifFrom, gifTo, gifFps])
  const gifSize2d = useMemo(
    () => (open ? computeExportSize(designWidth || 1080, designHeight || 1080, gifSize) : { width: 0, height: 0 }),
    [open, designWidth, designHeight, gifSize]
  )

  const run = async () => {
    setBusy(true)
    setProgress(null)
    try {
      if (format === 'mp4') {
        if ((engine !== null && engine.engine === null) || (!videoFormat && engine === null)) {
          throw new Error('This browser cannot record video. Try Chrome or Edge.')
        }
        const result = await exportVideo({
          designWidth: designWidth || 1080,
          designHeight: designHeight || 1080,
          pages,
          maxWidth: scale >= 4 ? 2560 : scale === 3 ? 1920 : scale === 2 ? 1440 : 960,
          onProgress: (ratio, label) => {
            if (!mountedRef.current) return
            setProgress(Math.round(ratio * 100))
            setProgressLabel(label)
          },
        })
        downloadVideo(result, base)
        toast({
          title: `Video downloaded (${result.extension.toUpperCase()})`,
          description: `${result.frames} frames · ${result.durationSec.toFixed(1)}s · rendered locally in your browser`,
        })
        onOpenChange(false)
        return
      }
      if (format === 'gif') {
        if (!gifPages) throw new Error(gifError ?? 'The GIF export has no pages.')
        // the encoder (quantizer + LZW writer) loads on demand — the
        // editor page's module graph stays as light as it was (the
        // pdf-export precedent)
        const { exportGif, downloadGif } = await import('@/lib/gif-export')
        const result = await exportGif({
          designWidth: designWidth || 1080,
          designHeight: designHeight || 1080,
          pages: gifPages,
          maxWidth: gifSize,
          fps: gifFps,
          dither: gifDither,
          onProgress: (ratio, label) => {
            setProgress(Math.round(ratio * 100))
            setProgressLabel(label)
          },
        })
        downloadGif(result, base)
        toast({
          title: 'GIF downloaded',
          description: `${result.frames} frames · ${result.durationSec.toFixed(1)}s · ${(result.bytes / 1048576).toFixed(1)} MB · loops forever · rendered locally in your browser`,
        })
        onOpenChange(false)
        return
      }
      if (format === 'pptx') {
        // Wave 5: PowerPoint export — native editable shapes, text
        // and images; speaker notes ride along as notes slides;
        // charts/tables/embeds/plugins fall back to PNG snapshots.
        // Pages render from DATA (the PDF posture — no stage flips).
        const pagesToExport = selectedPageIndices.map((idx) => pages[idx])
        await primePluginRenders(collectPluginElements(pagesToExport), 'export')
        const { inlineMediaImages } = await import('@/lib/svg-export')
        const inlined = await inlineMediaImages(pagesToExport)
        const { exportDesignToPptx, downloadPptx } = await import('@/lib/pptx-export')
        const result = await exportDesignToPptx({
          designWidth: designWidth || 1080,
          designHeight: designHeight || 1080,
          pages: inlined,
          pixelScale: scale,
          title: name,
          onProgress: (ratio, label) => {
            setProgress(Math.round(ratio * 100))
            setProgressLabel(label)
          },
        })
        downloadPptx(result, `${base}.pptx`)
        toast({
          title: `PPTX downloaded (${result.pages} slide${result.pages > 1 ? 's' : ''})`,
          description: `${result.natives} editable elements · ${result.rasters} snapshot${result.rasters === 1 ? '' : 's'}${result.notes ? ` · ${result.notes} notes page${result.notes === 1 ? '' : 's'}` : ''} — opens in PowerPoint, Keynote and Google Slides.`,
        })
        onOpenChange(false)
        return
      }
      if (format === 'svg') {
        // true vector export — no rasterization of vector elements.
        // v0.13 (P4): plugin renders are awaited FIRST (bounded by
        // the 10 s contract deadline) so their sanitized svg can be
        // embedded; missing plugins degrade to placeholder cards.
        const pagesToExport = selectedPageIndices.map((idx) => pages[idx])
        await primePluginRenders(collectPluginElements(pagesToExport), 'export')
        // v0.14 (D1): media-store images inline to data URLs so the
        // file is portable (deep-copy inside — the live pages untouched)
        const { inlineMediaImages } = await import('@/lib/svg-export')
        const inlined = await inlineMediaImages(pagesToExport)
        const svgs = exportDesignToSVGs(inlined, designWidth || 1080, designHeight || 1080, { transparentBg })
        if (svgs.length > 1 && bundleZip) {
          const { ZipWriter } = await import('@/lib/pptx/zip-writer')
          const zip = new ZipWriter()
          for (let k = 0; k < svgs.length; k++) {
            if (mountedRef.current) {
              setProgress(Math.round(((k + 1) / svgs.length) * 100))
              setProgressLabel(`Packing SVG ${k + 1} of ${svgs.length}…`)
            }
            await zip.addText(`${base}-page-${selectedPageIndices[k] + 1}.svg`, svgs[k])
          }
          const zipBytes = await zip.finalize()
          const blob = new Blob([zipBytes as BlobPart], { type: 'application/zip' })
          const zipUrl = URL.createObjectURL(blob)
          triggerDownload(zipUrl, `${base}-svg.zip`)
          setTimeout(() => URL.revokeObjectURL(zipUrl), 60_000)
          toast({
            title: `ZIP downloaded (${svgs.length} SVGs)`,
            description: 'All slides packed into a single archive.',
          })
        } else {
          for (let k = 0; k < svgs.length; k++) {
            const suffix = svgs.length > 1 ? `-page-${selectedPageIndices[k] + 1}` : ''
            downloadSVG(svgs[k], `${base}${suffix}.svg`)
            if (svgs.length > 1) await new Promise((r) => setTimeout(r, 380))
          }
          toast({
            title: `SVG downloaded (${svgs.length} file${svgs.length > 1 ? 's' : ''})`,
            description: 'Text keeps font-family references; viewers fall back to installed fonts.',
          })
        }
        onOpenChange(false)
        return
      }
      if (format === 'pdf') {
        // v0.15 (R4): vector-text PDF — real selectable, searchable text
        // with embedded subset fonts. Pages render from DATA (no stage
        // capture, no page-flip waits); anything vectors can't express
        // (emoji, plugin renders, filtered images, shadows) falls back to
        // per-element raster strips at the chosen detail level.
        const pagesToExport = selectedPageIndices.map((idx) => pages[idx])
        await primePluginRenders(collectPluginElements(pagesToExport), 'export')
        const { inlineMediaImages } = await import('@/lib/svg-export')
        const inlined = await inlineMediaImages(pagesToExport)
        const { exportDesignToPdf, downloadPdf } = await import('@/lib/pdf-export')
        const result = await exportDesignToPdf({
          designWidth: designWidth || 1080,
          designHeight: designHeight || 1080,
          pages: inlined,
          pixelScale: scale,
          title: name,
          cropMarksAndBleed,
          onProgress: (ratio, label) => {
            setProgress(Math.round(ratio * 100))
            setProgressLabel(label)
          },
        })
        downloadPdf(result, `${base}.pdf`)
        toast({
          title: `PDF downloaded (${result.pages} page${result.pages > 1 ? 's' : ''})`,
          description: cropMarksAndBleed
            ? 'Print-ready PDF with crop marks & bleed included.'
            : 'Vector text — selectable & searchable, fonts embedded when available.',
        })
        onOpenChange(false)
        return
      }
      const mimeType =
        format === 'png' ? 'image/png' : format === 'jpg' ? 'image/jpeg' : 'image/webp'
      const indices = selectedPageIndices
      if (!indices.length) throw new Error('Select at least one page to export.')
      const savedPage = safeCurrentPage
      const packZip = indices.length > 1 && bundleZip
      const zip = packZip ? new (await import('@/lib/pptx/zip-writer')).ZipWriter() : null
      try {
        for (let k = 0; k < indices.length; k++) {
          const idx = indices[k]
          if (mountedRef.current) {
            setProgress(Math.round((k / indices.length) * 100))
            setProgressLabel(`Rendering page ${k + 1} of ${indices.length}…`)
          }
          if (idx !== useEditorStore.getState().currentPage) {
            setCurrentPage(idx)
            // wait for the stage to re-render the page
            await new Promise((r) => setTimeout(r, 220))
          }
          const url = await captureStage({
            pixelScale: scale,
            mimeType,
            quality: format === 'jpg' || format === 'webp' ? quality / 100 : WEBP_QUALITY,
            transparentBg: format === 'png' && transparentBg,
          })
          if (!url || !url.startsWith('data:image/') || url.length < 64) {
            throw new Error('Browser canvas could not encode this resolution. Try 2× or 3× quality.')
          }
          // honest-degradation guard: if the browser handed back PNG
          // bytes despite the webp request, refuse rather than save a
          // mislabelled file (the Safari fallback path)
          if (format === 'webp') assertWebpDataUrl(url)
          if (zip) {
            await zip.addBytes(`${base}-page-${idx + 1}.${format}`, dataUrlToUint8Array(url), { store: true })
          } else {
            const suffix = indices.length > 1 ? `-page-${idx + 1}` : ''
            triggerDownload(url, `${base}${suffix}.${format}`)
            if (indices.length > 1) await new Promise((r) => setTimeout(r, 380))
          }
          if (mountedRef.current) {
            setProgress(Math.round(((k + 1) / indices.length) * 100))
          }
        }
        if (zip) {
          if (mountedRef.current) setProgressLabel('Packaging ZIP archive…')
          const zipBytes = await zip.finalize()
          const blob = new Blob([zipBytes as BlobPart], { type: 'application/zip' })
          const zipUrl = URL.createObjectURL(blob)
          triggerDownload(zipUrl, `${base}-${format}.zip`)
          setTimeout(() => URL.revokeObjectURL(zipUrl), 60_000)
        }
      } finally {
        if (savedPage !== useEditorStore.getState().currentPage) setCurrentPage(savedPage)
      }
      toast({
        title: zip
          ? `Downloaded ZIP (${indices.length} ${format.toUpperCase()} files)`
          : `Downloaded ${indices.length} ${indices.length > 1 ? 'files' : 'file'}`,
      })
      onOpenChange(false)
    } catch (err) {
      console.error('Export failed', err)
      toast({
        title: 'Export failed',
        description: err instanceof Error ? err.message : 'An unexpected error occurred during export.',
        variant: 'destructive',
      })
    } finally {
      if (mountedRef.current) {
        setBusy(false)
        setProgress(null)
        setProgressLabel('')
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      {/* Sticky header & footer with internally scrollable body so Download button never clips at 720p/800p */}
      <DialogContent className="flex flex-col max-h-[calc(100vh-3rem)] overflow-hidden p-0 rounded-[28px] sm:max-w-md">
        <DialogHeader className="px-6 pt-6 pb-3 shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <FileImage size={18} className="text-[#7D2AE8]" /> Download your design
          </DialogTitle>
          <DialogDescription>No watermarks. Files are generated locally in your browser.</DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-2 space-y-5">
          <div>
            <h4 className="text-xs font-semibold text-muted-foreground mb-2">File type</h4>
            <div className="grid grid-cols-3 gap-1.5">
              {FORMATS.filter((f) => f.id !== 'webp' || webpSupported === true).map((f) => {
                const Ico = f.icon
                return (
                  <button
                    key={f.id}
                    onClick={() => setFormat(f.id)}
                    className={cn(
                      'rounded-xl border-2 p-3 text-left transition-all',
                      format === f.id ? 'border-[#00C4CC] bg-[#F0FBFC]' : 'border-black/10 hover:border-black/25'
                    )}
                  >
                    <div className="font-bold text-sm flex items-center gap-1.5">
                      <Ico size={13} className="text-[#7D2AE8]" /> {f.label}
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">{f.hint}</div>
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-muted-foreground mb-2">Quality</h4>
            {format === 'svg' ? (
              <p className="text-[11px] text-muted-foreground py-3">
                Vector export — resolution-independent, opens in browsers & vector editors.
              </p>
            ) : format === 'pdf' || format === 'pptx' ? (
              <div className="space-y-2.5">
                <p className="text-[11px] text-muted-foreground">
                  {format === 'pdf'
                    ? 'Vector text with embedded fonts — selectable & searchable, print-ready. The detail level sets the resolution of photos, stickers and other raster content.'
                    : 'Editable PowerPoint — text, shapes and images stay native objects, speaker notes ride along. The detail level sets the resolution of chart/table/plugin snapshots.'}
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {SCALES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setScale(s.id)}
                      className={cn(
                        'rounded-xl border-2 p-2.5 text-center transition-all',
                        scale === s.id ? 'border-[#00C4CC] bg-[#F0FBFC]' : 'border-black/10 hover:border-black/25'
                      )}
                    >
                      <div className="font-bold text-sm">{s.label}</div>
                      <div className="text-[11px] text-muted-foreground mt-0.5">{s.hint}</div>
                    </button>
                  ))}
                </div>
              </div>
            ) : format === 'gif' ? (
              <div className="text-[11px] text-muted-foreground space-y-3 py-1">
                <p>
                  Renders <strong>{gifDuration.toFixed(1)}s</strong> from {gifPages ? gifPages.length : 0} page{gifPages && gifPages.length > 1 ? 's' : ''} — {gifFrames} frames,{' '}
                  <strong>looping forever</strong>.
                </p>
                {hasAutoplayVideo ? (
                  <p>Autoplay videos export with their moving content frame-accurately; non-autoplay videos keep their poster.</p>
                ) : null}
                <p>GIFs are <strong>silent</strong> — the format has no audio track. Capped at 25 MB and 1 800 frames; the export stops with advice if it would exceed either.</p>
                <div>
                  <div className="grid grid-cols-3 gap-2">
                    {GIF_SIZES.map((sz) => (
                      <button
                        key={sz.id}
                        onClick={() => setGifSize(sz.id)}
                        className={cn(
                          'rounded-xl border-2 p-2.5 text-center transition-all',
                          gifSize === sz.id ? 'border-[#00C4CC] bg-[#F0FBFC]' : 'border-black/10 hover:border-black/25',
                        )}
                      >
                        <div className="font-bold text-sm">{sz.label}</div>
                        <div className="mt-0.5">{sz.hint}</div>
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5">Output: {gifSize2d.width} × {gifSize2d.height} px</p>
                </div>
                <div>
                  <div className="grid grid-cols-3 gap-2">
                    {GIF_FPSES.map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setGifFps(f.id)}
                        className={cn(
                          'rounded-xl border-2 p-2.5 text-center transition-all',
                          gifFps === f.id ? 'border-[#00C4CC] bg-[#F0FBFC]' : 'border-black/10 hover:border-black/25',
                        )}
                      >
                        <div className="font-bold text-sm">{f.label}</div>
                        <div className="mt-0.5">{f.hint}</div>
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex items-center justify-between rounded-xl border border-black/10 px-4 py-3 cursor-pointer">
                  <span>
                    Dithering
                    <span className="block font-normal">Smoother gradients, slightly larger file</span>
                  </span>
                  <input type="checkbox" checked={gifDither} onChange={(e) => setGifDither(e.target.checked)} className="accent-[#00C4CC] h-4 w-4" />
                </label>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-4">
                    {(['all', 'current', 'range'] as const).map((m) => (
                      <label key={m} className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="gif-page-range"
                          checked={gifRangeMode === m}
                          onChange={() => setGifRangeMode(m)}
                          className="accent-[#00C4CC]"
                        />
                        {m === 'all' ? 'All pages' : m === 'current' ? 'Current page' : 'Range'}
                      </label>
                    ))}
                  </div>
                  {gifRangeMode === 'range' && (
                    <div className="flex items-center gap-2 pl-6">
                      <span>Pages</span>
                      <input
                        type="number"
                        min={1}
                        max={pages.length}
                        value={gifFrom}
                        onChange={(e) => setGifFrom(Math.min(pages.length, Math.max(1, Math.round(Number(e.target.value) || 1))))}
                        className="w-16 rounded-lg border border-black/15 px-2 py-1 text-sm"
                        aria-label="First page"
                      />
                      <span>to</span>
                      <input
                        type="number"
                        min={1}
                        max={pages.length}
                        value={gifTo}
                        onChange={(e) => setGifToOverride(Math.max(1, Math.round(Number(e.target.value) || 1)))}
                        className="w-16 rounded-lg border border-black/15 px-2 py-1 text-sm"
                        aria-label="Last page"
                      />
                      <span className="text-muted-foreground">of {pages.length}</span>
                    </div>
                  )}
                </div>
                {gifError ? <p className="text-red-500">{gifError}</p> : null}
              </div>
            ) : format === 'mp4' ? (
              <div className="text-[11px] text-muted-foreground space-y-1.5 py-1">
                <p>
                  Renders <strong>{videoDuration.toFixed(1)}s</strong> of animated playback ({pages.length} page{pages.length > 1 ? 's' : ''}) — element animations and page transitions included.
                </p>
                <p>
                  {engine === null ? (
                    <>Choosing the export engine…</>
                  ) : engine.engine === 'webcodecs' ? (
                    <>Engine: <strong>WebCodecs → WebM (VP9)</strong> — frame-exact timeline, explicit bitrate, rendered locally (no upload)</>
                  ) : engine.engine === 'mediarecorder' && videoFormat ? (
                    <>
                      Engine: <strong>MediaRecorder → {videoFormat.label}</strong>
                      {engine.reason.includes('page audio') ? (
                        <> — renders the page audio</>
                      ) : videoFormat.extension === 'webm' ? (
                        <> — this browser can’t encode MP4, so NAIXTE produces WebM (plays everywhere)</>
                      ) : null}
                      {' '}· rendered locally (no upload)
                    </>
                  ) : (
                    <span className="text-red-500">This browser cannot export video — try Chrome or Edge.</span>
                  )}
                </p>
                {hasAutoplayVideo ? (
                  <p>Autoplay videos export with their moving content frame-accurately; non-autoplay videos keep their poster.</p>
                ) : null}
              </div>
            ) : (
              <>
            <div className="grid grid-cols-4 gap-2">
              {SCALES.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setScale(s.id)}
                  className={cn(
                    'rounded-xl border-2 p-3 text-center transition-all',
                    scale === s.id ? 'border-[#00C4CC] bg-[#F0FBFC]' : 'border-black/10 hover:border-black/25'
                  )}
                >
                  <div className="font-bold text-sm">{s.label}</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">{s.hint}</div>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground mt-2">
              Output: {estWidth} × {estHeight} px per file
            </p>
              </>
            )}
          </div>

          {(format === 'png' || format === 'svg') && (
            <label className="flex items-center justify-between rounded-xl border border-black/10 px-4 py-3 cursor-pointer">
              <span className="text-sm font-medium">
                Transparent background
                <span className="block text-[11px] text-muted-foreground font-normal">
                  Omits page background fill for overlays and logos
                </span>
              </span>
              <input
                type="checkbox"
                checked={transparentBg}
                onChange={(e) => setTransparentBg(e.target.checked)}
                className="accent-[#00C4CC] h-4 w-4"
              />
            </label>
          )}

          {(format === 'jpg' || format === 'webp') && (
            <div className="rounded-xl border border-black/10 px-4 py-3 space-y-2">
              <div className="flex items-center justify-between text-xs font-medium">
                <span>Compression quality</span>
                <span className="font-bold text-[#7D2AE8]">{quality}%</span>
              </div>
              <input
                type="range"
                min={50}
                max={100}
                step={2}
                value={quality}
                onChange={(e) => setQuality(parseInt(e.target.value, 10))}
                className="w-full accent-[#00C4CC]"
                aria-label="Compression quality"
              />
            </div>
          )}

          {format === 'pdf' && (
            <label className="flex items-center justify-between rounded-xl border border-black/10 px-4 py-3 cursor-pointer">
              <span className="text-sm font-medium">
                Crop marks and bleed
                <span className="block text-[11px] text-muted-foreground font-normal">
                  Adds 0.5 in print margin, TrimBox, BleedBox, and corner crop marks
                </span>
              </span>
              <input
                type="checkbox"
                checked={cropMarksAndBleed}
                onChange={(e) => setCropMarksAndBleed(e.target.checked)}
                className="accent-[#00C4CC] h-4 w-4"
              />
            </label>
          )}

          {pages.length > 1 && format !== 'mp4' && format !== 'gif' && (
            <div className="rounded-xl border border-black/10 px-4 py-3 space-y-2.5">
              <div className="text-xs font-semibold text-muted-foreground">Select pages</div>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { id: 'current', label: `Current (${currentPage + 1})` },
                  { id: 'all', label: `All (${pages.length})` },
                  { id: 'custom', label: 'Custom range' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPageMode(opt.id)}
                    className={cn(
                      'rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors',
                      pageMode === opt.id
                        ? 'border-[#00C4CC] bg-[#F0FBFC] text-[#0E3A40]'
                        : 'border-black/10 text-muted-foreground hover:border-black/25'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {pageMode === 'custom' && (
                <div>
                  <input
                    type="text"
                    value={customRange}
                    onChange={(e) => setCustomRange(e.target.value)}
                    placeholder={`e.g. 1, 3-${Math.min(5, pages.length)}`}
                    aria-label="Custom page range"
                    className="w-full rounded-lg border border-black/15 px-3 py-1.5 text-xs outline-none focus:border-[#00C4CC]"
                  />
                  {customRangeInvalid && (
                    <p className="text-[11px] text-red-600 mt-1">
                      Enter valid page numbers between 1 and {pages.length} (example: 1, 2-4).
                    </p>
                  )}
                </div>
              )}
              {canZipBundle && (
                <label className="flex items-center justify-between rounded-lg border border-black/10 bg-black/[0.02] px-3 py-2 cursor-pointer">
                  <span className="text-xs font-medium flex items-center gap-1.5">
                    <Archive size={13} className="text-[#7D2AE8] shrink-0" />
                    <span>
                      Bundle as .zip
                      <span className="block text-[10.5px] text-muted-foreground font-normal">
                        One archive instead of {selectedPageIndices.length} separate downloads
                      </span>
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    checked={bundleZip}
                    onChange={(e) => setBundleZip(e.target.checked)}
                    className="accent-[#00C4CC] h-4 w-4"
                  />
                </label>
              )}
            </div>
          )}
        </div>

        {busy && progress !== null && (
          <div className="space-y-2 px-6 py-2 shrink-0 border-t border-black/5">
            <Progress value={progress} className="h-2" />
            <p className="text-[11px] text-muted-foreground text-center">{progressLabel}</p>
          </div>
        )}

        <DialogFooter className="px-6 py-4 border-t border-black/10 bg-background shrink-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            className="btn-brand-gradient gap-2 px-6"
            onClick={run}
            disabled={
              busy ||
              (format === 'gif' && gifError !== null) ||
              (format === 'mp4' && engine !== null && engine.engine === null) ||
              customRangeInvalid ||
              (format !== 'gif' && format !== 'mp4' && selectedPageIndices.length === 0)
            }
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
            {busy
              ? 'Exporting…'
              : format === 'gif'
                ? 'Download GIF'
                : format === 'mp4'
                  ? 'Download Video'
                  : canZipBundle && bundleZip
                    ? `Download ZIP (${pageCount} ${format.toUpperCase()})`
                    : `Download ${pageCount} ${format.toUpperCase()}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
