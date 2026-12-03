/**
 * Paket J — 4-Corner Homography Perspective Warp Engine & Studio Device Mockups.
 * Maps any raster image or rendered NAIXTE slide into true 3D perspective on
 * MacBook Pro (angled/front), iPhone 15, iPad Pro, or macOS Browser frames
 * using pure Node.js bilinear homography + Sharp RGBA compositing + Resvg.
 */

import sharp, { type OverlayOptions } from 'sharp'

export type Point2D = [number, number]
export type Quad2D = [Point2D, Point2D, Point2D, Point2D] // TL, TR, BR, BL

export type DeviceMockupPreset =
  | 'macbook-pro-angled'
  | 'macbook-front'
  | 'iphone-15'
  | 'ipad-pro'
  | 'browser-frame'

export const AVAILABLE_DEVICE_MOCKUPS: DeviceMockupPreset[] = [
  'macbook-pro-angled',
  'macbook-front',
  'iphone-15',
  'ipad-pro',
  'browser-frame',
]

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Solves an 8x8 linear system `A * x = b` via Gaussian elimination with partial pivoting.
 */
function solve8x8(A: number[][], b: number[]): number[] {
  const n = 8
  const M = A.map((row, i) => [...row, b[i]])

  for (let col = 0; col < n; col++) {
    let maxRow = col
    let maxVal = Math.abs(M[col][col])
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col])
      if (v > maxVal) {
        maxVal = v
        maxRow = r
      }
    }
    if (maxVal < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0]
    if (maxRow !== col) {
      const tmp = M[col]
      M[col] = M[maxRow]
      M[maxRow] = tmp
    }
    const piv = M[col][col]
    for (let c = col; c <= n; c++) M[col][c] /= piv
    for (let r = 0; r < n; r++) {
      if (r === col) continue
      const f = M[r][col]
      if (f === 0) continue
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c]
    }
  }
  return M.map((row) => row[n])
}

/**
 * Computes projective 3x3 homography matrix `H` (row-major 9 floats) mapping
 * `fromQuad` -> `toQuad`. For inverse-mapping destination pixels to source pixels,
 * pass `(dstQuad, srcQuad)`.
 */
export function computeHomography(fromQuad: Quad2D, toQuad: Quad2D): number[] {
  const A: number[][] = []
  const b: number[] = []
  for (let i = 0; i < 4; i++) {
    const [x, y] = fromQuad[i]
    const [u, v] = toQuad[i]
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y])
    b.push(u)
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y])
    b.push(v)
  }
  const h = solve8x8(A, b)
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1]
}

/**
 * Warps a raster image buffer (`PNG`/`JPEG`/`WebP`) into a 4-corner perspective quad
 * (`[TL, TR, BR, BL]`) on a transparent `canvasWidth x canvasHeight` RGBA PNG.
 * Uses inverse homography + bilinear interpolation + 1px anti-aliased edge feathering.
 */
export async function warpImageToQuad(opts: {
  imageBytes: Buffer
  canvasWidth: number
  canvasHeight: number
  quad: Quad2D
}): Promise<Buffer> {
  const { width: outW, height: outH } = {
    width: Math.max(32, Math.round(opts.canvasWidth)),
    height: Math.max(32, Math.round(opts.canvasHeight)),
  }

  // Decode source image to RGBA raw buffer (cap source at 1400px for crisp & fast interpolation)
  const srcObj = await sharp(opts.imageBytes)
    .resize({ width: 1400, height: 1400, fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const sw = srcObj.info.width
  const sh = srcObj.info.height
  const src = srcObj.data

  const srcQuad: Quad2D = [
    [0, 0],
    [sw - 1, 0],
    [sw - 1, sh - 1],
    [0, sh - 1],
  ]
  const Hinv = computeHomography(opts.quad, srcQuad)

  // Tight bounding box of destination quad to avoid scanning empty transparent space
  const xs = opts.quad.map((p) => p[0])
  const ys = opts.quad.map((p) => p[1])
  const minX = Math.max(0, Math.floor(Math.min(...xs)) - 1)
  const maxX = Math.min(outW - 1, Math.ceil(Math.max(...xs)) + 1)
  const minY = Math.max(0, Math.floor(Math.min(...ys)) - 1)
  const maxY = Math.min(outH - 1, Math.ceil(Math.max(...ys)) + 1)

  const out = Buffer.alloc(outW * outH * 4, 0)
  const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = Hinv

  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5
    const rowOff = y * outW * 4
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5
      const w = h6 * px + h7 * py + h8
      if (Math.abs(w) < 1e-9) continue
      const sx = (h0 * px + h1 * py + h2) / w
      const sy = (h3 * px + h4 * py + h5) / w

      if (sx < -0.5 || sy < -0.5 || sx > sw - 0.5 || sy > sh - 0.5) continue

      // Edge anti-aliasing coverage (smooth 1px ramp at quad boundary)
      const edgeDist = Math.min(sx + 0.5, sy + 0.5, sw - 0.5 - sx, sh - 0.5 - sy)
      const cov = edgeDist >= 1 ? 1 : Math.max(0, edgeDist)

      const cx = Math.min(sw - 1.0001, Math.max(0, sx))
      const cy = Math.min(sh - 1.0001, Math.max(0, sy))
      const x0 = Math.floor(cx)
      const y0 = Math.floor(cy)
      const x1 = Math.min(sw - 1, x0 + 1)
      const y1 = Math.min(sh - 1, y0 + 1)
      const fx = cx - x0
      const fy = cy - y0

      const i00 = (y0 * sw + x0) * 4
      const i10 = (y0 * sw + x1) * 4
      const i01 = (y1 * sw + x0) * 4
      const i11 = (y1 * sw + x1) * 4

      const w00 = (1 - fx) * (1 - fy)
      const w10 = fx * (1 - fy)
      const w01 = (1 - fx) * fy
      const w11 = fx * fy

      const dstIdx = rowOff + x * 4
      out[dstIdx] = Math.round(src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11)
      out[dstIdx + 1] = Math.round(src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11)
      out[dstIdx + 2] = Math.round(src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11)
      const a = src[i00 + 3] * w00 + src[i10 + 3] * w10 + src[i01 + 3] * w01 + src[i11 + 3] * w11
      out[dstIdx + 3] = Math.round(a * cov)
    }
  }

  return sharp(out, { raw: { width: outW, height: outH, channels: 4 } }).png({ compressionLevel: 7 }).toBuffer()
}

interface MockupTemplateSpec {
  width: number
  height: number
  screenQuad: Quad2D
  baseSvg: string
  overlaySvg?: string
}

function buildKeyGridSvg(
  quad: Quad2D,
  rows: number,
  cols: number
): string {
  const [tl, tr, br, bl] = quad
  const lerp = (a: Point2D, b: Point2D, t: number): Point2D => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  const bilerp = (u: number, v: number): Point2D => {
    const top = lerp(tl, tr, u)
    const bot = lerp(bl, br, u)
    return lerp(top, bot, v)
  }

  const polys: string[] = []
  const padU = 0.008
  const padV = 0.025
  for (let r = 0; r < rows; r++) {
    const v0 = r / rows + padV
    const v1 = (r + 1) / rows - padV
    const colCount = r === rows - 1 ? 8 : cols
    for (let c = 0; c < colCount; c++) {
      let u0 = c / colCount + padU
      let u1 = (c + 1) / colCount - padU
      if (r === rows - 1) {
        // Spacebar wider in center
        const segments = [0, 0.1, 0.2, 0.3, 0.66, 0.76, 0.86, 0.93, 1.0]
        u0 = segments[c] + padU
        u1 = segments[c + 1] - padU
      }
      const p1 = bilerp(u0, v0)
      const p2 = bilerp(u1, v0)
      const p3 = bilerp(u1, v1)
      const p4 = bilerp(u0, v1)
      polys.push(
        `<polygon points="${p1[0].toFixed(1)},${p1[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)} ${p3[0].toFixed(1)},${p3[1].toFixed(1)} ${p4[0].toFixed(1)},${p4[1].toFixed(1)}" fill="#1B1E24" stroke="#2D323B" stroke-width="0.9"/>`
      )
    }
  }
  return polys.join('')
}

function getMockupSpec(preset: DeviceMockupPreset, urlText?: string): MockupTemplateSpec {
  if (preset === 'macbook-pro-angled') {
    // True 3D perspective studio MacBook Pro (tilted ~24° clockwise, foreshortened upper-right lid!)
    const screenQuad: Quad2D = [
      [285, 58],
      [818, 268],
      [675, 560],
      [182, 355],
    ]
    const kbQuad: Quad2D = [
      [204, 412],
      [626, 610],
      [536, 756],
      [114, 558],
    ]
    const keysSvg = buildKeyGridSvg(kbQuad, 5, 13)
    const baseSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 900" width="900" height="900">
        <defs>
          <linearGradient id="lidFrame" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#22252B"/>
            <stop offset="50%" stop-color="#111317"/>
            <stop offset="100%" stop-color="#07080A"/>
          </linearGradient>
          <linearGradient id="deckMetal" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#2C3038"/>
            <stop offset="48%" stop-color="#1A1C21"/>
            <stop offset="88%" stop-color="#3E434D"/>
            <stop offset="100%" stop-color="#606775"/>
          </linearGradient>
          <linearGradient id="deckEdge" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#15171C"/>
            <stop offset="50%" stop-color="#4B5260"/>
            <stop offset="100%" stop-color="#1E2128"/>
          </linearGradient>
          <filter id="dropShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="20"/>
          </filter>
        </defs>
        <!-- Soft studio contact shadow -->
        <polygon points="150,395 725,620 560,880 18,675" fill="#0F172A" opacity="0.28" filter="url(#dropShadow)"/>
        <!-- Lid outer aluminum rim -->
        <polygon points="274,36 842,254 686,576 164,362" fill="#3E434E" stroke="#525866" stroke-width="2" stroke-linejoin="round"/>
        <!-- Lid black glass bezel -->
        <polygon points="278,42 836,258 683,572 168,360" fill="url(#lidFrame)" stroke="#1E2128" stroke-width="2" stroke-linejoin="round"/>
        <!-- Screen white backing -->
        <polygon points="285,58 818,268 675,560 182,355" fill="#FFFFFF"/>
        <!-- Aluminum base lip thickness -->
        <polygon points="22,646 476,884 492,866 38,632" fill="url(#deckEdge)"/>
        <!-- Main keyboard deck (3D perspective quad) -->
        <polygon points="164,362 686,576 484,876 28,640" fill="url(#deckMetal)" stroke="#4C5260" stroke-width="2" stroke-linejoin="round"/>
        <!-- Hinge groove -->
        <polygon points="184,368 668,568 656,584 174,382" fill="#0A0B0D"/>
        <!-- Keyboard well -->
        <polygon points="196,404 636,606 540,764 106,564" fill="#0D0F13" stroke="#252830" stroke-width="1.5"/>
        <!-- Individual 3D perspective keycaps -->
        ${keysSvg}
        <!-- Force Touch Glass Trackpad -->
        <polygon points="210,636 426,738 358,832 142,728" fill="#23272E" stroke="#3F4552" stroke-width="1.5"/>
      </svg>
    `.trim()

    const overlaySvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 900" width="900" height="900">
        <defs>
          <linearGradient id="glassGlare" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.13"/>
            <stop offset="38%" stop-color="#FFFFFF" stop-opacity="0.02"/>
            <stop offset="100%" stop-color="#000000" stop-opacity="0.06"/>
          </linearGradient>
        </defs>
        <!-- Subtle camera notch on angled screen top edge -->
        <polygon points="522,148 594,176 588,189 516,161" fill="#0B0C0E"/>
        <!-- Subtle screen glass sheen -->
        <polygon points="285,58 818,268 675,560 182,355" fill="url(#glassGlare)"/>
      </svg>
    `.trim()

    return { width: 900, height: 900, screenQuad, baseSvg, overlaySvg }
  }

  if (preset === 'macbook-front') {
    const screenQuad: Quad2D = [
      [112, 56],
      [888, 56],
      [888, 540],
      [112, 540],
    ]
    const baseSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 640" width="1000" height="640">
        <defs>
          <linearGradient id="mbBase" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#9CA3AF"/>
            <stop offset="10%" stop-color="#E5E7EB"/>
            <stop offset="50%" stop-color="#F3F4F6"/>
            <stop offset="90%" stop-color="#D1D5DB"/>
            <stop offset="100%" stop-color="#9CA3AF"/>
          </linearGradient>
        </defs>
        <ellipse cx="500" cy="602" rx="450" ry="18" fill="#0F172A" opacity="0.18"/>
        <rect x="92" y="34" width="816" height="528" rx="22" fill="#111318" stroke="#4B5563" stroke-width="3"/>
        <rect x="112" y="56" width="776" height="484" rx="6" fill="#FFFFFF"/>
        <path d="M26 562 H974 V576 C974 586 958 592 936 592 H64 C42 592 26 586 26 576 Z" fill="url(#mbBase)" stroke="#9CA3AF" stroke-width="1"/>
        <rect x="430" y="562" width="140" height="10" rx="5" fill="#9CA3AF"/>
      </svg>
    `.trim()
    const overlaySvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 640" width="1000" height="640">
        <path d="M454 56 H546 V68 C546 72 542 75 538 75 H462 C458 75 454 72 454 68 Z" fill="#111318"/>
      </svg>
    `.trim()
    return { width: 1000, height: 640, screenQuad, baseSvg, overlaySvg }
  }

  if (preset === 'iphone-15') {
    const screenQuad: Quad2D = [
      [44, 42],
      [406, 42],
      [406, 826],
      [44, 826],
    ]
    const baseSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 450 870" width="450" height="870">
        <rect x="20" y="18" width="410" height="834" rx="64" fill="#1C1E24" stroke="#6B7280" stroke-width="6"/>
        <rect x="30" y="28" width="390" height="814" rx="56" fill="#0B0C0E"/>
        <rect x="44" y="42" width="362" height="784" rx="44" fill="#FFFFFF"/>
      </svg>
    `.trim()
    const overlaySvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 450 870" width="450" height="870">
        <rect x="166" y="54" width="118" height="30" rx="15" fill="#0B0C0E"/>
        <rect x="166" y="806" width="118" height="5" rx="2.5" fill="#111827" opacity="0.35"/>
      </svg>
    `.trim()
    return { width: 450, height: 870, screenQuad, baseSvg, overlaySvg }
  }

  if (preset === 'ipad-pro') {
    const screenQuad: Quad2D = [
      [54, 54],
      [946, 54],
      [946, 686],
      [54, 686],
    ]
    const baseSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 740" width="1000" height="740">
        <rect x="20" y="20" width="960" height="700" rx="34" fill="#14161B" stroke="#525866" stroke-width="4"/>
        <rect x="54" y="54" width="892" height="632" rx="14" fill="#FFFFFF"/>
        <circle cx="500" cy="37" r="4" fill="#374151"/>
      </svg>
    `.trim()
    return { width: 1000, height: 740, screenQuad, baseSvg }
  }

  // Default: 'browser-frame'
  const screenQuad: Quad2D = [
    [20, 68],
    [980, 68],
    [980, 610],
    [20, 610],
  ]
  const safeUrl = esc(urlText || 'naixte.app/presentation')
  const baseSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 630" width="1000" height="630">
      <rect x="16" y="16" width="968" height="598" rx="16" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
      <path d="M16 32 C16 23 23 16 32 16 H968 C977 16 984 23 984 32 V68 H16 Z" fill="#F1F5F9"/>
      <line x1="16" y1="68" x2="984" y2="68" stroke="#E2E8F0" stroke-width="1.5"/>
      <circle cx="44" cy="42" r="7" fill="#FF5F56"/>
      <circle cx="68" cy="42" r="7" fill="#FFBD2E"/>
      <circle cx="92" cy="42" r="7" fill="#27C93F"/>
      <rect x="280" y="28" width="440" height="28" rx="8" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
      <text x="500" y="46" text-anchor="middle" font-family="Inter, sans-serif" font-size="13" fill="#64748B">${safeUrl}</text>
    </svg>
  `.trim()
  return { width: 1000, height: 630, screenQuad, baseSvg }
}

async function svgToPngBuffer(svg: string, width: number): Promise<Buffer> {
  try {
    const { Resvg } = await import('@resvg/resvg-js')
    const r = new Resvg(svg, { fitTo: { mode: 'width', value: width } })
    return Buffer.from(r.render().asPng())
  } catch {
    return sharp(Buffer.from(svg, 'utf8')).resize({ width }).png().toBuffer()
  }
}

/**
 * Renders a complete studio Device Mockup PNG with the supplied screen image
 * warped in true 3D perspective onto the device display!
 */
export async function renderDeviceMockupPng(opts: {
  preset: DeviceMockupPreset
  screenBytes: Buffer
  urlText?: string
  customQuad?: Quad2D
}): Promise<{ bytes: Buffer; width: number; height: number }> {
  const spec = getMockupSpec(opts.preset, opts.urlText)
  const quad = opts.customQuad ?? spec.screenQuad

  const [basePng, warpedScreenPng, overlayPng] = await Promise.all([
    svgToPngBuffer(spec.baseSvg, spec.width),
    warpImageToQuad({
      imageBytes: opts.screenBytes,
      canvasWidth: spec.width,
      canvasHeight: spec.height,
      quad,
    }),
    spec.overlaySvg ? svgToPngBuffer(spec.overlaySvg, spec.width) : Promise.resolve(null),
  ])

  const composites: OverlayOptions[] = [{ input: warpedScreenPng, left: 0, top: 0 }]
  if (overlayPng) composites.push({ input: overlayPng, left: 0, top: 0 })

  const finalBytes = await sharp(basePng)
    .composite(composites)
    .png({ compressionLevel: 8 })
    .toBuffer()

  return { bytes: finalBytes, width: spec.width, height: spec.height }
}
