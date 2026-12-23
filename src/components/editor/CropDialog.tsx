'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Crop, RotateCcw, RotateCw, FlipHorizontal2, FlipVertical2, Check } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useEditorStore } from '@/store/editor-store'
import { useLoadedImage } from './canvas/use-loaded-image'
import { computeFullResCropGeometry, computeStraightenCoverScale, isPowerClipShape } from '@/lib/canva-power-ops'
import type { ImageElement, ShapeElement } from '@/lib/types'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'

/** Canva-style Pro Image Crop: free/preset ratios, 90° rotate, straighten (-45°..+45°), flip H/V, full-res bake. */

interface NormRect { fx: number; fy: number; fw: number; fh: number }
interface Rect { x: number; y: number; w: number; h: number }
type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'move'

const ASPECTS: { id: string; label: string; ratio: number | null }[] = [
  { id: 'free', label: 'Free', ratio: null },
  { id: 'orig', label: 'Original', ratio: 0 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '5:4', label: '5:4', ratio: 5 / 4 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '2:3', label: '2:3', ratio: 2 / 3 },
]

const BOX_W = 540
const BOX_H = 340
const MIN_CROP = 16

export function CropDialog({ element, open, onOpenChange }: { element: ImageElement | ShapeElement; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[28px] bg-[#16181D] border-white/10 text-white sm:max-w-2xl">
        {/* keyed inner: every dialog open / image switch starts from a full frame */}
        {open && <CropDialogInner key={element.id} element={element} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function CropDialogInner({ element, onClose }: { element: ImageElement | ShapeElement; onClose: () => void }) {
  const updateElements = useEditorStore((s) => s.updateElements)
  const setShapePowerClip = useEditorStore((s) => s.setShapePowerClip)
  const readOnly = useEditorStore((s) => s.readOnly)
  const pageLocked = useEditorStore((s) => Boolean(s.pages[s.currentPage]?.locked))

  const isPowerClip = isPowerClipShape(element) && Boolean(element.imageFill?.src)
  const srcUrl = isPowerClip ? element.imageFill!.src : (element as ImageElement).src
  const initFlipH = isPowerClip ? Boolean(element.imageFill?.flipH) : Boolean((element as ImageElement).flipH)
  const initFlipV = isPowerClip ? Boolean(element.imageFill?.flipV) : Boolean((element as ImageElement).flipV)
  const storedNatW = isPowerClip ? element.imageFill!.naturalWidth : (element as ImageElement).naturalWidth
  const storedNatH = isPowerClip ? element.imageFill!.naturalHeight : (element as ImageElement).naturalHeight
  const image = useLoadedImage(srcUrl)

  const [loadFailed, setLoadFailed] = useState(false)
  const [quarterTurns, setQuarterTurns] = useState<0 | 1 | 2 | 3>(0)
  const [straightenDeg, setStraightenDeg] = useState(0)
  const [editFlipH, setEditFlipH] = useState(initFlipH)
  const [editFlipV, setEditFlipV] = useState(initFlipV)

  const rawNatW = image?.naturalWidth || storedNatW || Math.round(element.width) || 1
  const rawNatH = image?.naturalHeight || storedNatH || Math.round(element.height) || 1
  const swapped = quarterTurns % 2 === 1
  const natW = swapped ? rawNatH : rawNatW
  const natH = swapped ? rawNatW : rawNatH

  // Display scale: fit rotated image inside the dialog box
  const fit = useMemo(() => {
    const s = Math.min(BOX_W / natW, BOX_H / natH)
    return { w: Math.max(1, Math.round(natW * s)), h: Math.max(1, Math.round(natH * s)) }
  }, [natW, natH])

  const coverScale = useMemo(
    () => computeStraightenCoverScale(fit.w, fit.h, straightenDeg),
    [fit.w, fit.h, straightenDeg]
  )

  // Store crop selection as normalized 0..1 fractions so image load / rotation never desyncs it
  const [norm, setNorm] = useState<NormRect>({ fx: 0, fy: 0, fw: 1, fh: 1 })
  const rect: Rect = {
    x: norm.fx * fit.w,
    y: norm.fy * fit.h,
    w: norm.fw * fit.w,
    h: norm.fh * fit.h,
  }
  const [aspectId, setAspectId] = useState('free')
  const dragRef = useRef<{ handle: Handle; startX: number; startY: number; rect: Rect } | null>(null)
  const dragCleanupRef = useRef<(() => void) | null>(null)

  // Always detach active window pointer listeners on unmount
  useEffect(() => {
    return () => {
      dragCleanupRef.current?.()
      dragCleanupRef.current = null
      dragRef.current = null
    }
  }, [])

  const origRatio = natW / natH
  const aspect =
    aspectId === 'free'
      ? null
      : aspectId === 'orig'
        ? origRatio
        : (ASPECTS.find((a) => a.id === aspectId)?.ratio ?? null)

  const clampRect = (r: Rect): Rect => {
    const w = Math.min(fit.w, Math.max(MIN_CROP, r.w))
    const h = Math.min(fit.h, Math.max(MIN_CROP, r.h))
    return {
      w,
      h,
      x: Math.min(Math.max(0, r.x), fit.w - w),
      y: Math.min(Math.max(0, r.y), fit.h - h),
    }
  }

  const setRectFromPx = (r: Rect) => {
    const clamped = clampRect(r)
    setNorm({
      fx: clamped.x / fit.w,
      fy: clamped.y / fit.h,
      fw: clamped.w / fit.w,
      fh: clamped.h / fit.h,
    })
  }

  const attachDragListeners = (onMove: (ev: PointerEvent) => void, onEnd: () => void) => {
    dragCleanupRef.current?.()
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', handleEnd)
      window.removeEventListener('pointercancel', handleEnd)
      if (dragCleanupRef.current === cleanup) dragCleanupRef.current = null
    }
    const handleEnd = () => {
      cleanup()
      onEnd()
    }
    dragCleanupRef.current = cleanup
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', handleEnd)
    window.addEventListener('pointercancel', handleEnd)
  }

  const onHandleDown = (handle: Handle) => (e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    dragRef.current = { handle, startX: e.clientX, startY: e.clientY, rect: { ...rect } }
    const base = dragRef.current.rect

    const onMove = (ev: PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return
      const dx = ev.clientX - drag.startX
      const dy = ev.clientY - drag.startY
      if (drag.handle === 'move') {
        setRectFromPx({ ...base, x: base.x + dx, y: base.y + dy })
        return
      }
      let left = base.x
      let top = base.y
      let right = base.x + base.w
      let bottom = base.y + base.h
      if (handle.includes('w')) left = Math.min(right - MIN_CROP, base.x + dx)
      if (handle.includes('e')) right = Math.max(left + MIN_CROP, right + dx)
      if (handle.includes('n')) top = Math.min(bottom - MIN_CROP, base.y + dy)
      if (handle.includes('s')) bottom = Math.max(top + MIN_CROP, bottom + dy)
      if (aspect) {
        const verticalOnly = (handle === 'n' || handle === 's')
        const anchorX = handle.includes('w') ? right : left
        const anchorY = handle.includes('n') ? bottom : top
        let w: number
        let h: number
        if (verticalOnly) {
          h = Math.max(MIN_CROP, Math.abs(bottom - top))
          w = h * aspect
        } else {
          w = Math.max(MIN_CROP, Math.abs(right - left))
          h = w / aspect
        }
        if (h > fit.h) {
          h = fit.h
          w = h * aspect
        }
        if (w > fit.w) {
          w = fit.w
          h = w / aspect
        }
        if (verticalOnly) {
          const cx = (base.x + base.x + base.w) / 2
          left = Math.max(0, Math.min(Math.max(0, fit.w - w), cx - w / 2))
        } else {
          left = handle.includes('w') ? anchorX - w : anchorX
        }
        top = handle.includes('n') ? anchorY - h : anchorY
        right = left + w
        bottom = top + h
      }
      setRectFromPx({ x: left, y: top, w: right - left, h: bottom - top })
    }
    attachDragListeners(onMove, () => {
      dragRef.current = null
    })
  }

  /** Clicking outside the crop rect starts a brand-new rect (Canva behaviour). */
  const onStageDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left
    const py = e.clientY - r.top
    const inside = px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h
    if (inside) {
      onHandleDown('move')(e)
      return
    }
    e.preventDefault()
    e.stopPropagation()
    const startX = px
    const startY = py
    let lastW = 0
    let lastH = 0
    const onMove = (ev: PointerEvent) => {
      const cx = ev.clientX - r.left
      const cy = ev.clientY - r.top
      if (aspect) {
        let w = Math.abs(cx - startX)
        let h = w / aspect
        if (h > fit.h) {
          h = fit.h
          w = h * aspect
        }
        if (w > fit.w) {
          w = fit.w
          h = w / aspect
        }
        lastW = w
        lastH = h
        setRectFromPx({
          x: cx < startX ? startX - w : startX,
          y: cy < startY ? startY - h : startY,
          w,
          h,
        })
      } else {
        lastW = Math.abs(cx - startX)
        lastH = Math.abs(cy - startY)
        setRectFromPx({
          x: Math.min(startX, cx),
          y: Math.min(startY, cy),
          w: lastW,
          h: lastH,
        })
      }
    }
    attachDragListeners(onMove, () => {
      if (lastW < MIN_CROP || lastH < MIN_CROP) setNorm({ fx: 0, fy: 0, fw: 1, fh: 1 })
    })
  }

  const applyAspect = (id: string) => {
    setAspectId(id)
    const ratio =
      id === 'free'
        ? null
        : id === 'orig'
          ? origRatio
          : (ASPECTS.find((a) => a.id === id)?.ratio ?? null)
    if (ratio === null) return
    let w = fit.w
    let h = w / ratio
    if (h > fit.h) {
      h = fit.h
      w = h * ratio
    }
    setRectFromPx({
      x: Math.round((fit.w - w) / 2),
      y: Math.round((fit.h - h) / 2),
      w: Math.round(w),
      h: Math.round(h),
    })
  }

  const rotate90 = (delta: 1 | -1) => {
    setQuarterTurns((q) => (((q + delta) % 4 + 4) % 4) as 0 | 1 | 2 | 3)
    setNorm({ fx: 0, fy: 0, fw: 1, fh: 1 })
    setAspectId('free')
  }

  const reset = () => {
    setAspectId('free')
    setNorm({ fx: 0, fy: 0, fw: 1, fh: 1 })
    setQuarterTurns(0)
    setStraightenDeg(0)
    setEditFlipH(initFlipH)
    setEditFlipV(initFlipV)
  }

  const refImageBox = {
    x: element.x,
    y: element.y,
    width: swapped ? element.height : element.width,
    height: swapped ? element.width : element.height,
    naturalWidth: natW,
    naturalHeight: natH,
    src: srcUrl,
  }
  const cropGeom = computeFullResCropGeometry(refImageBox, natW, natH, norm)
  const outW = cropGeom.cropW
  const outH = cropGeom.cropH

  const apply = () => {
    if (readOnly || pageLocked || element.locked) {
      toast({ title: 'Cannot edit locked element or view-only design', variant: 'destructive' })
      return
    }
    if (!image) return
    try {
      const g = computeFullResCropGeometry(refImageBox, natW, natH, norm)
      const srcCanvas = document.createElement('canvas')
      srcCanvas.width = g.renderSrcW
      srcCanvas.height = g.renderSrcH
      const sctx = srcCanvas.getContext('2d')
      if (!sctx) return
      sctx.imageSmoothingEnabled = true
      sctx.imageSmoothingQuality = 'high'

      const renderCover = computeStraightenCoverScale(g.renderSrcW, g.renderSrcH, straightenDeg)
      const totalRad = ((quarterTurns * 90 + straightenDeg) * Math.PI) / 180
      sctx.translate(g.renderSrcW / 2, g.renderSrcH / 2)
      sctx.scale((editFlipH ? -1 : 1) * renderCover, (editFlipV ? -1 : 1) * renderCover)
      sctx.rotate(totalRad)
      const drawW = swapped ? g.renderSrcH : g.renderSrcW
      const drawH = swapped ? g.renderSrcW : g.renderSrcH
      sctx.drawImage(image, -drawW / 2, -drawH / 2, drawW, drawH)

      const out = document.createElement('canvas')
      out.width = g.cropW
      out.height = g.cropH
      const ctx = out.getContext('2d')
      if (!ctx) return
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(srcCanvas, g.cropX, g.cropY, g.cropW, g.cropH, 0, 0, g.cropW, g.cropH)

      const isJpeg = srcUrl.startsWith('data:image/jpeg')
      const src = isJpeg ? out.toDataURL('image/jpeg', 0.94) : out.toDataURL('image/png')
      if (isPowerClip) {
        setShapePowerClip(element.id, {
          src,
          naturalWidth: g.cropW,
          naturalHeight: g.cropH,
          offsetX: 0,
          offsetY: 0,
          scale: 1,
          scaleX: 1,
          scaleY: 1,
          flipH: false,
          flipV: false,
          rotation: 0,
        })
      } else {
        // Keep center anchored cleanly when 90°/270° rotation swaps width and height
        const cx = element.x + element.width / 2
        const cy = element.y + element.height / 2
        const nextX = swapped ? Math.round(cx - g.nextWidth / 2) : g.nextX
        const nextY = swapped ? Math.round(cy - g.nextHeight / 2) : g.nextY
        updateElements([element.id], {
          src,
          naturalWidth: g.cropW,
          naturalHeight: g.cropH,
          x: nextX,
          y: nextY,
          width: g.nextWidth,
          height: g.nextHeight,
          flipH: false,
          flipV: false,
        })
      }
      onClose()
      toast({ title: `Image cropped (${g.cropW} × ${g.cropH} px)` })
    } catch {
      toast({ title: 'Could not crop this image', description: 'It may be from a site that blocks pixel access.' })
    }
  }

  const handles: { id: Handle; style: React.CSSProperties; cursor: string }[] = [
    { id: 'nw', style: { left: -6, top: -6 }, cursor: 'nwse-resize' },
    { id: 'n', style: { left: rect.w / 2 - 5, top: -6 }, cursor: 'ns-resize' },
    { id: 'ne', style: { right: -6, top: -6 }, cursor: 'nesw-resize' },
    { id: 'e', style: { right: -6, top: rect.h / 2 - 5 }, cursor: 'ew-resize' },
    { id: 'se', style: { right: -6, bottom: -6 }, cursor: 'nwse-resize' },
    { id: 's', style: { left: rect.w / 2 - 5, bottom: -6 }, cursor: 'ns-resize' },
    { id: 'sw', style: { left: -6, bottom: -6 }, cursor: 'nesw-resize' },
    { id: 'w', style: { left: -6, top: rect.h / 2 - 5 }, cursor: 'ew-resize' },
  ]

  const previewImgW = swapped ? fit.h : fit.w
  const previewImgH = swapped ? fit.w : fit.h
  const previewTransform = `translate(-50%, -50%) scale(${(editFlipH ? -1 : 1) * coverScale}, ${(editFlipV ? -1 : 1) * coverScale}) rotate(${quarterTurns * 90 + straightenDeg}deg)`

  return (
    <div className="flex flex-col items-center gap-3">
      <DialogHeader className="text-left w-full">
        <DialogTitle className="flex items-center gap-2">
          <Crop size={18} className="text-[#02C0CC]" /> Crop &amp; straighten image
        </DialogTitle>
        <DialogDescription className="text-white/55">
          Drag handles, draw a new frame, rotate 90°, straighten, or flip before baking at full resolution.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col items-center gap-3 w-full">
        {/* Crop stage */}
        <div
          className="relative overflow-hidden rounded-xl bg-black/40 touch-none select-none flex items-center justify-center"
          style={{ width: fit.w, height: fit.h, cursor: 'crosshair' }}
          onPointerDown={onStageDown}
        >
          {loadFailed ? (
            <div className="px-4 text-center text-xs text-red-300">
              Image failed to load for cropping. Check the source URL or CORS permissions.
            </div>
          ) : image ? (
            <img
              src={srcUrl}
              alt="Crop source"
              draggable={false}
              onError={() => setLoadFailed(true)}
              className="absolute left-1/2 top-1/2 max-w-none pointer-events-none"
              style={{
                width: previewImgW,
                height: previewImgH,
                transform: previewTransform,
              }}
            />
          ) : (
            <div className="text-xs text-white/45">Loading full-resolution image…</div>
          )}

          {/* Dimmed mask outside crop box */}
          {!loadFailed && (
            <div
              className="absolute cursor-move"
              style={{
                left: rect.x,
                top: rect.y,
                width: rect.w,
                height: rect.h,
                boxShadow: '0 0 0 100000px rgba(0,0,0,0.55)',
                border: '1.5px solid #FFFFFF',
              }}
            >
              {/* Rule-of-thirds grid */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(to right, transparent calc(33.33% - 0.5px), rgba(255,255,255,0.25) 33.33%, transparent calc(33.33% + 0.5px)),' +
                    'linear-gradient(to right, transparent calc(66.66% - 0.5px), rgba(255,255,255,0.25) 66.66%, transparent calc(66.66% + 0.5px)),' +
                    'linear-gradient(to bottom, transparent calc(33.33% - 0.5px), rgba(255,255,255,0.25) 33.33%, transparent calc(33.33% + 0.5px)),' +
                    'linear-gradient(to bottom, transparent calc(66.66% - 0.5px), rgba(255,255,255,0.25) 66.66%, transparent calc(66.66% + 0.5px))',
                }}
              />
              {handles.map((h) => (
                <div
                  key={h.id}
                  onPointerDown={onHandleDown(h.id)}
                  className="absolute w-[11px] h-[11px] rounded-[3px] bg-white border-2 border-[#7630D7] shadow"
                  style={{ ...h.style, cursor: h.cursor, touchAction: 'none' }}
                  aria-label={`Crop handle ${h.id}`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Rotate, Straighten & Flip toolbar */}
        <div className="w-full flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => rotate90(-1)}
              className="h-8 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/15 text-xs font-medium text-white/85 flex items-center gap-1"
              title="Rotate 90° counter-clockwise"
              aria-label="Rotate 90 degrees left"
            >
              <RotateCcw size={13} /> -90°
            </button>
            <button
              type="button"
              onClick={() => rotate90(1)}
              className="h-8 px-2.5 rounded-lg bg-white/[0.07] hover:bg-white/15 text-xs font-medium text-white/85 flex items-center gap-1"
              title="Rotate 90° clockwise"
              aria-label="Rotate 90 degrees right"
            >
              <RotateCw size={13} /> +90°
            </button>
            <button
              type="button"
              onClick={() => setEditFlipH((v) => !v)}
              className={cn(
                'h-8 w-8 rounded-lg flex items-center justify-center transition-colors',
                editFlipH ? 'bg-[#7630D7] text-white' : 'bg-white/[0.07] text-white/75 hover:bg-white/15'
              )}
              title="Flip horizontal"
              aria-label="Flip horizontal"
              aria-pressed={editFlipH}
            >
              <FlipHorizontal2 size={14} />
            </button>
            <button
              type="button"
              onClick={() => setEditFlipV((v) => !v)}
              className={cn(
                'h-8 w-8 rounded-lg flex items-center justify-center transition-colors',
                editFlipV ? 'bg-[#7630D7] text-white' : 'bg-white/[0.07] text-white/75 hover:bg-white/15'
              )}
              title="Flip vertical"
              aria-label="Flip vertical"
              aria-pressed={editFlipV}
            >
              <FlipVertical2 size={14} />
            </button>
          </div>

          <div className="flex items-center gap-2.5 flex-1 min-w-[200px] max-w-[270px]">
            <span className="text-[11px] font-semibold text-white/65 shrink-0">Straighten</span>
            <input
              type="range"
              min={-45}
              max={45}
              step={1}
              value={straightenDeg}
              onChange={(e) => setStraightenDeg(Number(e.target.value))}
              aria-label="Straighten angle"
              className="flex-1 accent-[#02C0CC] h-1.5"
            />
            <span className="text-[11px] font-semibold tabular-nums text-white/85 w-9 text-right">
              {straightenDeg > 0 ? `+${straightenDeg}°` : `${straightenDeg}°`}
            </span>
          </div>
        </div>

        {/* Aspect presets */}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {ASPECTS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => applyAspect(a.id)}
              className={cn(
                'h-7 px-2.5 rounded-full text-[11.5px] font-semibold transition-colors',
                aspectId === a.id ? 'bg-[#7630D7] text-white' : 'bg-white/[0.08] text-white/75 hover:bg-white/[0.14]'
              )}
            >
              {a.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between w-full">
          <span className="text-[12px] text-white/55 font-medium tabular-nums">
            {outW} × {outH} px{quarterTurns ? ` · ${quarterTurns * 90}°` : ''}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="text-white/80 hover:bg-white/10 hover:text-white rounded-xl"
              onClick={reset}
            >
              <RotateCcw size={14} /> Reset
            </Button>
            <Button
              size="sm"
              className="btn-cv-white h-9 px-5 rounded-xl font-semibold"
              onClick={apply}
              disabled={!image || loadFailed || readOnly || pageLocked || Boolean(element.locked)}
            >
              <Check size={15} /> Apply crop
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
