// ─────────────────────────────────────────────────────────────
// NAIXTE local upscaler (Wave 4 — AI Power-Up).
//
// High-quality Lanczos-3 resampling in pure TypeScript — the local half
// of the "Real-ESRGAN / Lanczos" roadmap item. Zero downloads, zero
// provider calls, works offline on ANY image (uploads, stock photos,
// AI generations — the VibesAI-class providers only edit images they
// generated themselves, so local tools are the universal path).
//
// Pipeline: premultiply → separable Lanczos-3 (horizontal, then
// vertical) → unpremultiply. Premultiplication matters for cut-outs
// (the BG remover's alpha PNGs): filtering straight RGBA bleeds the
// color of fully-transparent pixels into the edges of the subject.
// ─────────────────────────────────────────────────────────────

/** A raw RGBA raster (the canvas ImageData shape — Uint8ClampedArray). */
export interface Raster {
  data: Uint8ClampedArray
  width: number
  height: number
}

/** Hard output cap — protects the tab from accidental 16k monsters. */
export const MAX_OUTPUT_SIDE = 8192

/** Largest accepted upscale factor. */
export const MAX_FACTOR = 4

function lanczos3(x: number): number {
  if (x === 0) return 1
  const ax = Math.abs(x)
  if (ax >= 3) return 0
  const px = Math.PI * x
  return (3 * Math.sin(px) * Math.sin(px / 3)) / (px * px)
}

/** Clamp an integer factor to the supported range (min 1). */
export function clampFactor(factor: number): number {
  if (Number.isNaN(factor)) return 1
  if (factor === Infinity) return MAX_FACTOR
  const f = Math.floor(factor)
  if (f < 1) return 1
  return Math.min(f, MAX_FACTOR)
}

/**
 * Largest usable factor: never let a side exceed MAX_OUTPUT_SIDE.
 * Returns ≥1 so a tiny upscale of an already-huge image is a no-op
 * (factor 1) rather than an error the UI has to special-case.
 */
export function factorFor(srcW: number, srcH: number, wanted: number): number {
  const f = clampFactor(wanted)
  const maxBySide = Math.max(1, Math.floor(Math.min(MAX_OUTPUT_SIDE / srcW, MAX_OUTPUT_SIDE / srcH)))
  return Math.max(1, Math.min(f, maxBySide))
}

/** One separable pass. `toSrc` maps a destination index to source space. */
function resampleAxis(
  src: Raster,
  dstW: number,
  dstH: number,
  horizontal: boolean,
): Raster {
  const srcLen = horizontal ? src.width : src.height
  const dstLen = horizontal ? dstW : dstH
  const out = new Uint8ClampedArray(dstW * dstH * 4)
  // scale factor: source pixels per destination pixel
  const scale = srcLen / dstLen
  // True Lanczos-3 kernel support in SOURCE pixels:
  // - upscaling (scale <= 1): filterScale = 1, support = 3 source px (6-tap Lanczos-3)
  // - downscaling (scale > 1): filterScale = scale, support = 3 * scale (anti-aliased)
  const filterScale = Math.max(1, scale)
  const support = 3 * filterScale
  // weight lookup across [0..3] kernel domain — shared table keeps loop allocation-light
  const TABLE_N = 1024
  const table = new Float32Array(TABLE_N + 1)
  for (let i = 0; i <= TABLE_N; i++) table[i] = lanczos3((i / TABLE_N) * 3)

  const srcStride = src.width * 4
  const dstStride = dstW * 4

  for (let d = 0; d < dstLen; d++) {
    // centre of destination pixel d in source coordinates
    const centre = (d + 0.5) * scale - 0.5
    const lo = Math.max(0, Math.ceil(centre - support))
    const hi = Math.min(srcLen - 1, Math.floor(centre + support))
    const taps: { idx: number; w: number; dist: number }[] = []
    let wsum = 0
    for (let s = lo; s <= hi; s++) {
      const dist = Math.abs(s - centre)
      const w = dist >= support ? 0 : table[Math.min(TABLE_N, Math.round((dist / support) * TABLE_N))]
      if (w !== 0) {
        taps.push({ idx: s, w, dist })
        wsum += w
      }
    }
    if (wsum === 0) {
      // degenerate window (can't happen with support ≥1, but stay safe):
      // nearest neighbour
      taps.push({ idx: Math.min(srcLen - 1, Math.max(0, Math.round(centre))), w: 1, dist: 0 })
      wsum = 1
    }
    for (let other = 0; other < (horizontal ? src.height : src.width); other++) {
      const dstBase = horizontal
        ? other * dstStride + d * 4
        : d * dstStride + other * 4
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      let aPosSum = 0
      for (const t of taps) {
        const srcBase = horizontal
          ? other * srcStride + t.idx * 4
          : t.idx * srcStride + other * 4
        const w = t.w / wsum
        const av = src.data[srcBase + 3]
        // premultiplied sampling: weight color by its own alpha so
        // transparent pixels contribute nothing
        r += src.data[srcBase] * (av / 255) * w
        g += src.data[srcBase + 1] * (av / 255) * w
        b += src.data[srcBase + 2] * (av / 255) * w
        // Use the central lobe (dist < filterScale) for alpha so hard
        // cut-out boundaries stay crisp without 2-3px ringing halos inside opaque areas.
        if (t.dist < filterScale && w > 0) {
          a += av * w
          aPosSum += w
        }
      }
      const alphaOut = aPosSum > 0 ? a / aPosSum : 0
      if (alphaOut > 0.0001) {
        // unpremultiply
        out[dstBase] = r / (alphaOut / 255)
        out[dstBase + 1] = g / (alphaOut / 255)
        out[dstBase + 2] = b / (alphaOut / 255)
      }
      out[dstBase + 3] = alphaOut
    }
  }
  return { data: out, width: dstW, height: dstH }
}

/**
 * Lanczos-3 upscale (or downscale) of an RGBA raster. `factor` is
 * clamped to 1..4 and by the MAX_OUTPUT_SIDE cap; factor 1 returns a
 * copy. Deterministic and pure — the same input always yields the same
 * output, which is what the unit tests pin down.
 */
export function lanczosUpscale(src: Raster, factor: number): Raster {
  if (src.width < 1 || src.height < 1) throw new Error('upscale: empty raster')
  if (src.data.length < src.width * src.height * 4) throw new Error('upscale: data/size mismatch')
  const f = clampFactor(factor)
  if (f === 1) {
    return { data: new Uint8ClampedArray(src.data), width: src.width, height: src.height }
  }
  const dstW = Math.min(MAX_OUTPUT_SIDE, src.width * f)
  const dstH = Math.min(MAX_OUTPUT_SIDE, src.height * f)
  // horizontal pass: W×H → dstW×H
  const mid = resampleAxis(src, dstW, src.height, true)
  // vertical pass: dstW×H → dstW×dstH
  return resampleAxis(mid, dstW, dstH, false)
}

/**
 * Resize to EXACT dimensions with the same separable Lanczos-3 kernel
 * (v0.22: the provider upscale path lands on the tool's advertised
 * target size after the provider's AI re-render, which snaps to its own
 * supported sizes). Sides are rounded and clamped to 1..MAX_OUTPUT_SIDE;
 * a no-op request returns a copy.
 */
export function lanczosResize(src: Raster, dstW: number, dstH: number): Raster {
  if (src.width < 1 || src.height < 1) throw new Error('upscale: empty raster')
  if (src.data.length < src.width * src.height * 4) throw new Error('upscale: data/size mismatch')
  const w = Math.max(1, Math.min(MAX_OUTPUT_SIDE, Math.round(dstW)))
  const h = Math.max(1, Math.min(MAX_OUTPUT_SIDE, Math.round(dstH)))
  if (w === src.width && h === src.height) {
    return { data: new Uint8ClampedArray(src.data), width: w, height: h }
  }
  // horizontal pass: W×H → w×H
  const mid = resampleAxis(src, w, src.height, true)
  // vertical pass: w×H → w×h
  return resampleAxis(mid, w, h, false)
}

/**
 * Deterministic on-device photo enhancement (pure RGBA buffer):
 *  1. Gentle 1%/99% percentile contrast & black/white point balance
 *  2. Mild vibrance lift for dull images
 *  3. Edge-aware 3×3 unsharp mask for crisp detail & clarity
 * Preserves alpha channel cleanly; works offline on any image.
 */
export function enhanceRaster(src: Raster, opts: { sharpenAmount?: number; contrastBlend?: number } = {}): Raster {
  const { width, height, data } = src
  if (width < 1 || height < 1) throw new Error('enhance: empty raster')
  if (data.length < width * height * 4) throw new Error('enhance: data/size mismatch')

  const sharpenAmount = opts.sharpenAmount ?? 0.45
  const contrastBlend = opts.contrastBlend ?? 0.55

  // 1. Build luma histogram on opaque/semi-opaque pixels
  const hist = new Uint32Array(256)
  let opaqueCount = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 16) continue
    const luma = Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])
    hist[luma]++
    opaqueCount++
  }

  let lo = 0
  let hi = 255
  if (opaqueCount > 16) {
    const loCut = opaqueCount * 0.01
    const hiCut = opaqueCount * 0.99
    let acc = 0
    for (let v = 0; v < 256; v++) {
      acc += hist[v]
      if (acc <= loCut) lo = v
      if (acc <= hiCut) hi = v
    }
  }
  const span = Math.max(24, hi - lo)
  const stretchGain = 255 / span

  // 2. Tone balance + subtle vibrance into intermediate buffer
  const toned = new Uint8ClampedArray(data.length)
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3]
    toned[i + 3] = a
    if (a === 0) continue
    let r = data[i]
    let g = data[i + 1]
    let b = data[i + 2]
    if (span < 245) {
      const sr = Math.max(0, Math.min(255, (r - lo) * stretchGain))
      const sg = Math.max(0, Math.min(255, (g - lo) * stretchGain))
      const sb = Math.max(0, Math.min(255, (b - lo) * stretchGain))
      r = r + (sr - r) * contrastBlend
      g = g + (sg - g) * contrastBlend
      b = b + (sb - b) * contrastBlend
    }
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const satBoost = 1.08
    toned[i] = Math.max(0, Math.min(255, luma + (r - luma) * satBoost))
    toned[i + 1] = Math.max(0, Math.min(255, luma + (g - luma) * satBoost))
    toned[i + 2] = Math.max(0, Math.min(255, luma + (b - luma) * satBoost))
  }

  // 3. 3×3 Gaussian blur unsharp mask (skip if tiny image)
  if (width < 3 || height < 3 || sharpenAmount <= 0) {
    return { data: toned, width, height }
  }
  const out = new Uint8ClampedArray(toned.length)
  const stride = width * 4
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - 1) * stride
    const y1 = y * stride
    const y2 = Math.min(height - 1, y + 1) * stride
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - 1) * 4
      const x1 = x * 4
      const x2 = Math.min(width - 1, x + 1) * 4
      const idx = y1 + x1
      out[idx + 3] = toned[idx + 3]
      if (toned[idx + 3] === 0) continue
      for (let c = 0; c < 3; c++) {
        const blur =
          (toned[y0 + x0 + c] +
            2 * toned[y0 + x1 + c] +
            toned[y0 + x2 + c] +
            2 * toned[y1 + x0 + c] +
            4 * toned[y1 + x1 + c] +
            2 * toned[y1 + x2 + c] +
            toned[y2 + x0 + c] +
            2 * toned[y2 + x1 + c] +
            toned[y2 + x2 + c]) /
          16
        const detail = toned[idx + c] - blur
        // Threshold tiny noise (< 2) while sharpening real edges cleanly
        const sharpened = Math.abs(detail) > 2 ? toned[idx + c] + detail * sharpenAmount : toned[idx + c]
        out[idx + c] = Math.max(0, Math.min(255, Math.round(sharpened)))
      }
    }
  }
  return { data: out, width, height }
}
