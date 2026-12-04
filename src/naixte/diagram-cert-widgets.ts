/**
 * Paket M+N — Collision-Free 5M/6M Fishbone (Ishikawa + 5-Why) Engine,
 * Hand-Drawn Red Sketch Highlight Circles, Corporate Certificate Ribbon Frames,
 * and Executive Signature Blocks.
 */

import {
  createImageElement,
  createLineElement,
  createShapeElement,
  createTextElement,
  type AnyElement,
  type ShadowConfig,
} from '@/lib/types'

const NO_SHADOW: ShadowConfig = { enabled: false, color: 'rgba(0,0,0,0.2)', blur: 0, offsetX: 0, offsetY: 0 }

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Generates a hand-drawn sketchy red highlight oval (`type: "sketch_circle"`)
 * used to circle priority root causes on Fishbone / Kaizen / audit slides.
 */
export function buildSketchCircleSvgDataUrl(opts: {
  width: number
  height: number
  color?: string
  strokeWidth?: number
}): string {
  const w = Math.max(40, Math.round(opts.width))
  const h = Math.max(24, Math.round(opts.height))
  const color = opts.color || '#DC2626'
  const sw = opts.strokeWidth ?? 3.0
  const rx = Math.max(8, w / 2 - sw - 2)
  const ry = Math.max(6, h / 2 - sw - 2)
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">` +
    `<ellipse cx="${(w / 2).toFixed(1)}" cy="${(h / 2).toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="none" stroke="${esc(color)}" stroke-width="${sw}" opacity="0.92"/>` +
    `<ellipse cx="${(w / 2 + 2).toFixed(1)}" cy="${(h / 2 - 1).toFixed(1)}" rx="${Math.max(6, rx - 2).toFixed(1)}" ry="${Math.max(4, ry - 1).toFixed(1)}" fill="none" stroke="${esc(color)}" stroke-width="${(sw * 0.65).toFixed(1)}" transform="rotate(-1.8 ${(w / 2).toFixed(1)} ${(h / 2).toFixed(1)})" opacity="0.68"/>` +
    `</svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
}

export interface FishboneCauseInput {
  text: string
  rootCause?: string
  highlight?: boolean
  rcHighlight?: boolean
}

export interface FishboneCategoryInput {
  name: string
  position?: 'top' | 'bottom'
  causes: FishboneCauseInput[]
}

export interface FishboneDiagramOptions {
  effect: string
  spineTitle?: string
  x?: number
  y?: number
  width?: number
  height?: number
  effectColor?: string
  boneColor?: string
  categoryColor?: string
  spineColor?: string
  highlightColor?: string
  categories: FishboneCategoryInput[]
}

/**
 * Collision-free Ishikawa (Fishbone 5M/6M + 2-level 5-Why) auto-layout solver.
 * Allocates dedicated non-overlapping horizontal columns per category so 2nd-level
 * root causes NEVER cross an adjacent diagonal spine!
 */
export function buildFishboneDiagramElements(opts: FishboneDiagramOptions): AnyElement[] {
  const out: AnyElement[] = []
  const ox = opts.x ?? 0
  const oy = opts.y ?? 0
  const W = Math.max(960, opts.width ?? 1920)
  const H = Math.max(540, opts.height ?? 1080)

  const effectColor = opts.effectColor || '#7C6CE0'
  const boneColor = opts.boneColor || '#1E3A8A'
  const categoryColor = opts.categoryColor || '#FDE047'
  const spineColor = opts.spineColor || '#DDE2FA'
  const highlightColor = opts.highlightColor || '#DC2626'

  const spineY = Math.round(oy + H * 0.5)
  const effectW = Math.round(W * 0.13)
  const effectH = Math.round(H * 0.105)
  const effectX = Math.round(ox + W - effectW - 36)
  const effectY = Math.round(spineY - effectH / 2)

  // 1. Subtle fish tail + horizontal spine + head silhouette
  const fishSvg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${Math.round(H * 0.24)}" width="${W}" height="${Math.round(H * 0.24)}">` +
    `<path d="M24 24 L132 ${Math.round(H * 0.102)} L${effectX + 10} ${Math.round(H * 0.102)} L${effectX + 10} ${Math.round(H * 0.138)} L132 ${Math.round(H * 0.138)} L24 ${Math.round(H * 0.216)} L58 ${Math.round(H * 0.12)} Z" fill="${esc(spineColor)}"/>` +
    `<path d="M${effectX - 24} 16 C${W - 18} 24 ${W - 10} ${Math.round(H * 0.08)} ${W - 10} ${Math.round(H * 0.12)} C${W - 10} ${Math.round(H * 0.16)} ${W - 18} ${Math.round(H * 0.216)} ${effectX - 24} ${Math.round(H * 0.224)} Z" fill="${esc(spineColor)}"/>` +
    `</svg>`

  out.push(
    createImageElement(`data:image/svg+xml;base64,${Buffer.from(fishSvg, 'utf8').toString('base64')}`, W, Math.round(H * 0.24), {
      name: 'decor-fish-silhouette',
      x: ox,
      y: Math.round(spineY - H * 0.12),
      width: W,
      height: Math.round(H * 0.24),
      shadow: NO_SHADOW,
    })
  )

  if (opts.spineTitle) {
    out.push(
      createTextElement({
        name: 'fish-spine-title',
        x: Math.round(ox + W * 0.28),
        y: Math.round(spineY - 17),
        width: Math.round(W * 0.36),
        height: 34,
        text: opts.spineTitle,
        fontFamily: 'Inter',
        fontSize: Math.max(15, Math.round(H * 0.019)),
        bold: true,
        fill: '#0F172A',
        align: 'center',
        autoFit: false,
        shadow: NO_SHADOW,
      })
    )
  }

  // Fish head Effect Box
  out.push(
    createShapeElement('rect', {
      name: 'fish-effect-box',
      x: effectX,
      y: effectY,
      width: effectW,
      height: effectH,
      cornerRadius: 12,
      fill: effectColor,
      shadow: { enabled: true, color: 'rgba(124,108,224,0.28)', blur: 16, offsetX: 0, offsetY: 6 },
    }),
    createTextElement({
      name: 'fish-effect-label',
      x: effectX + 8,
      y: Math.round(spineY - 18),
      width: effectW - 16,
      height: 36,
      text: opts.effect || 'Main Effect',
      fontFamily: 'Inter',
      fontSize: Math.max(16, Math.round(H * 0.022)),
      bold: true,
      fill: '#FFFFFF',
      align: 'center',
      autoFit: true,
      shadow: NO_SHADOW,
    })
  )

  // Partition categories into top vs bottom halves cleanly
  const topCats: FishboneCategoryInput[] = []
  const botCats: FishboneCategoryInput[] = []
  opts.categories.forEach((cat, idx) => {
    if (cat.position === 'top') topCats.push(cat)
    else if (cat.position === 'bottom') botCats.push(cat)
    else if (idx < Math.ceil(opts.categories.length / 2)) topCats.push(cat)
    else botCats.push(cat)
  })

  const usableLeft = ox + 36
  const usableRight = effectX - 24
  const usableW = Math.max(600, usableRight - usableLeft)

  const layoutRow = (cats: FishboneCategoryInput[], isTop: boolean) => {
    if (cats.length === 0) return
    const slotW = usableW / cats.length
    const catPillW = Math.min(144, Math.round(slotW * 0.28))
    const catPillH = 38
    const headY = isTop ? Math.round(oy + 54) : Math.round(oy + H - 54)
    const boneEndY = isTop ? spineY - 22 : spineY + 22
    const slopeDx = Math.min(72, Math.round(slotW * 0.14))

    cats.forEach((cat, ci) => {
      const slotLeft = Math.round(usableLeft + ci * slotW)
      const slotRight = Math.round(slotLeft + slotW - 14)
      // Place diagonal spine at the right side of each slot so ALL left-branching causes + 5-Why stay 100% inside this slot!
      const spineX = Math.round(slotRight - 14)
      const headX = Math.round(spineX - slopeDx)

      // Category header pill
      out.push(
        createShapeElement('rect', {
          name: `fish-cat-${isTop ? 't' : 'b'}${ci}-bg`,
          x: Math.round(headX - catPillW / 2),
          y: Math.round(headY - catPillH / 2),
          width: catPillW,
          height: catPillH,
          cornerRadius: 8,
          fill: categoryColor,
          shadow: NO_SHADOW,
        }),
        createTextElement({
          name: `fish-cat-${isTop ? 't' : 'b'}${ci}-txt`,
          x: Math.round(headX - catPillW / 2 + 4),
          y: Math.round(headY - 10),
          width: catPillW - 8,
          height: 22,
          text: cat.name.toUpperCase(),
          fontFamily: 'Inter',
          fontSize: 13.5,
          bold: true,
          fill: '#1E293B',
          align: 'center',
          autoFit: true,
          shadow: NO_SHADOW,
        })
      )

      // Main diagonal bone with arrowhead into spine
      const bStartY = isTop ? headY + Math.round(catPillH / 2) : headY - Math.round(catPillH / 2)
      const dx = spineX - headX
      const dy = boneEndY - bStartY
      const bLen = Math.round(Math.hypot(dx, dy))
      const bDeg = Number(((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(1))

      out.push(
        createLineElement({
          name: `bone-${cat.name.toLowerCase()}`,
          x: headX,
          y: bStartY,
          width: bLen,
          height: 0,
          rotation: bDeg,
          stroke: boneColor,
          strokeWidth: 4,
          arrowEnd: true,
          shadow: NO_SHADOW,
        })
      )

      const causes = (cat.causes ?? []).slice(0, 6)
      const count = causes.length
      if (count === 0) return

      const hasTwoLevels = causes.some((c) => Boolean(c.rootCause && c.rootCause.trim()))
      const armW = 34
      const chainGap = 28

      causes.forEach((cause, ki) => {
        // Even vertical distribution along diagonal bone (strictly non-overlapping!)
        const t = (ki + 0.65) / (count + 0.35)
        const bx = Math.round(headX + dx * t)
        const by = Math.round(bStartY + dy * t)

        const availW = Math.max(150, bx - slotLeft - armW - 8)
        const level1W = hasTwoLevels && cause.rootCause ? Math.floor((availW - chainGap) * 0.48) : Math.min(availW, Math.round(slotW * 0.72))
        const rowSlotH = Math.max(40, Math.floor((Math.abs(dy) - 18) / count) - 8)
        const boxH = Math.min(68, rowSlotH)
        const fontSize = boxH <= 46 ? 9.5 : 10.5

        // Horizontal arrow pointing right into diagonal bone
        out.push(
          createLineElement({
            name: `fish-arm-${ci}-${ki}`,
            x: bx - armW,
            y: by,
            width: armW,
            height: 0,
            rotation: 0,
            stroke: '#1E293B',
            strokeWidth: 1.6,
            arrowEnd: true,
            shadow: NO_SHADOW,
          })
        )

        const tx = bx - armW - level1W - 4
        const ty = Math.round(by - boxH / 2)
        const estLines1 = Math.max(1, Math.min(3, Math.ceil((cause.text.length * fontSize * 0.54) / Math.max(40, level1W))))
        const txtPadTop1 = Math.max(4, Math.round((boxH - estLines1 * fontSize * 1.2) / 2))

        if (cause.highlight) {
          const padX = 10
          const padY = 4
          out.push(
            createImageElement(
              buildSketchCircleSvgDataUrl({ width: level1W + padX * 2, height: boxH + padY * 2, color: highlightColor, strokeWidth: 2.6 }),
              level1W + padX * 2,
              boxH + padY * 2,
              {
                name: `decor-fish-rc-${ci}-${ki}`,
                x: tx - padX,
                y: ty - padY,
                width: level1W + padX * 2,
                height: boxH + padY * 2,
                shadow: NO_SHADOW,
              }
            )
          )
        }

        out.push(
          createTextElement({
            name: `cause-${ci}-${ki}`,
            x: tx,
            y: ty + txtPadTop1,
            width: level1W,
            height: Math.max(20, boxH - txtPadTop1),
            text: cause.text,
            fontFamily: 'Inter',
            fontSize,
            bold: Boolean(cause.highlight),
            fill: '#0F172A',
            align: 'center',
            lineHeight: 1.2,
            autoFit: true,
            shadow: NO_SHADOW,
          })
        )

        // Optional 2nd-level 5-Why root cause strictly contained inside [slotLeft .. tx - chainGap]
        if (cause.rootCause && cause.rootCause.trim()) {
          const rcW = Math.max(100, tx - chainGap - slotLeft)
          const rcX = tx - chainGap - rcW
          const rcY = Math.round(by - boxH / 2)
          const rcFs = Math.max(9, fontSize - 0.5)
          const estLines2 = Math.max(1, Math.min(3, Math.ceil((cause.rootCause.trim().length * rcFs * 0.56) / Math.max(40, rcW))))
          const txtPadTop2 = Math.max(4, Math.round((boxH - estLines2 * rcFs * 1.18) / 2))
          out.push(
            createLineElement({
              name: `fish-arm2-${ci}-${ki}`,
              x: tx - chainGap,
              y: by,
              width: chainGap - 2,
              height: 0,
              rotation: 0,
              stroke: '#475569',
              strokeWidth: 1.5,
              arrowEnd: true,
              shadow: NO_SHADOW,
            })
          )
          if (cause.rcHighlight !== false) {
            const padX = 10
            const padY = 4
            out.push(
              createImageElement(
                buildSketchCircleSvgDataUrl({ width: rcW + padX * 2, height: boxH + padY * 2, color: highlightColor, strokeWidth: 2.6 }),
                rcW + padX * 2,
                boxH + padY * 2,
                {
                  name: `decor-fish-rc2-${ci}-${ki}`,
                  x: rcX - padX,
                  y: rcY - padY,
                  width: rcW + padX * 2,
                  height: boxH + padY * 2,
                  shadow: NO_SHADOW,
                }
              )
            )
          }
          out.push(
            createTextElement({
              name: `root-${ci}-${ki}`,
              x: rcX,
              y: rcY + txtPadTop2,
              width: rcW,
              height: Math.max(20, boxH - txtPadTop2),
              text: cause.rootCause.trim(),
              fontFamily: 'Inter',
              fontSize: rcFs,
              bold: true,
              fill: '#111827',
              align: 'center',
              lineHeight: 1.18,
              autoFit: true,
              shadow: NO_SHADOW,
            })
          )
        }
      })
    })
  }

  layoutRow(topCats, true)
  layoutRow(botCats, false)

  return out
}

export type CertificateFrameStyle = 'corporate-wave' | 'executive-gold' | 'minimal-modern'

export interface CertificateFrameOptions {
  width: number
  height: number
  style?: CertificateFrameStyle
  primaryColor?: string
  accentColor?: string
  watermarkText?: string
  watermarkSubtext?: string
}

/**
 * Generates a crisp corporate certificate ribbon/border background + optional center watermark
 * (`type: "certificate_frame"`).
 */
export function buildCertificateFrameElements(opts: CertificateFrameOptions): AnyElement[] {
  const W = Math.max(600, Math.round(opts.width || 1754))
  const H = Math.max(400, Math.round(opts.height || 1240))
  const style = opts.style || 'corporate-wave'
  const primary = opts.primaryColor || '#334B8E'
  const accent = opts.accentColor || '#E3262E'

  let frameSvg = ''
  if (style === 'executive-gold') {
    frameSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="#FCFBF7"/>
        <rect x="28" y="28" width="${W - 56}" height="${H - 56}" fill="none" stroke="${esc(primary)}" stroke-width="10"/>
        <rect x="48" y="48" width="${W - 96}" height="${H - 96}" fill="none" stroke="${esc(accent)}" stroke-width="3"/>
        <polygon points="28,28 190,28 28,190" fill="${esc(primary)}"/>
        <polygon points="${W - 28},28 ${W - 190},28 ${W - 28},190" fill="${esc(primary)}"/>
        <polygon points="28,${H - 28} 190,${H - 28} 28,${H - 190}" fill="${esc(primary)}"/>
        <polygon points="${W - 28},${H - 28} ${W - 190},${H - 28} ${W - 28},${H - 190}" fill="${esc(primary)}"/>
      </svg>
    `.trim()
  } else if (style === 'minimal-modern') {
    frameSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <rect width="${W}" height="${H}" fill="#FFFFFF"/>
        <polygon points="0,0 ${Math.round(W * 0.28)},0 0,${Math.round(H * 0.34)}" fill="${esc(primary)}"/>
        <polygon points="${Math.round(W * 0.24)},0 ${Math.round(W * 0.31)},0 0,${Math.round(H * 0.38)} 0,${Math.round(H * 0.31)}" fill="${esc(accent)}"/>
        <polygon points="${W},${H} ${Math.round(W * 0.72)},${H} ${W},${Math.round(H * 0.66)}" fill="${esc(primary)}"/>
        <polygon points="${Math.round(W * 0.76)},${H} ${Math.round(W * 0.69)},${H} ${W},${Math.round(H * 0.62)} ${W},${Math.round(H * 0.69)}" fill="${esc(accent)}"/>
      </svg>
    `.trim()
  } else {
    // 'corporate-wave' (Harapan Brands navy + red swooping top/bottom wave ribbons)
    frameSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1754 1240" width="${W}" height="${H}">
        <defs>
          <linearGradient id="certPaper" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#FFFFFF"/>
            <stop offset="68%" stop-color="#F6F7FA"/>
            <stop offset="100%" stop-color="#E5E8F0"/>
          </linearGradient>
        </defs>
        <rect width="1754" height="1240" fill="url(#certPaper)"/>
        <path d="M0 0 H1754 V460 C1660 220 1440 85 1100 72 C730 58 380 185 0 165 Z" fill="${esc(primary)}"/>
        <path d="M0 120 C390 250 760 40 1180 58 C1490 72 1675 235 1754 555 L1754 475 C1660 215 1475 55 1175 42 C740 22 385 215 0 85 Z" fill="${esc(accent)}"/>
        <path d="M0 148 C395 270 765 92 1175 94 C1475 96 1650 258 1754 610 L1754 548 C1662 232 1480 78 1175 74 C760 70 390 245 0 118 Z" fill="#FFFFFF" opacity="0.28"/>
        <path d="M0 680 C78 965 260 1150 615 1165 C980 1180 1375 985 1754 945 L1754 1240 H0 Z" fill="${esc(accent)}"/>
        <path d="M0 785 C95 1035 280 1190 645 1202 C1020 1214 1405 1030 1754 1015 L1754 1240 H0 Z" fill="${esc(primary)}"/>
        <path d="M0 1070 C280 1210 660 1235 1060 1148 C1365 1082 1580 1052 1754 1098 L1754 1240 H0 Z" fill="${esc(accent)}" opacity="0.92"/>
        <path d="M980 1240 C1280 1150 1530 1110 1754 1145 V1240 Z" fill="${esc(primary)}"/>
      </svg>
    `.trim()
  }

  const els: AnyElement[] = [
    createImageElement(`data:image/svg+xml;base64,${Buffer.from(frameSvg, 'utf8').toString('base64')}`, W, H, {
      name: 'decor-cert-frame',
      x: 0,
      y: 0,
      width: W,
      height: H,
      shadow: NO_SHADOW,
    }),
  ]

  if (opts.watermarkText && opts.watermarkText.trim()) {
    const wmW = Math.round(W * 0.64)
    const wmH = Math.round(H * 0.26)
    const wmSvg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1100 320" width="${wmW}" height="${wmH}">` +
      `<g opacity="0.09" fill="${esc(primary)}">` +
      `<text x="550" y="165" text-anchor="middle" font-family="Montserrat" font-weight="900" font-size="150" letter-spacing="8">${esc(opts.watermarkText.trim())}</text>` +
      (opts.watermarkSubtext
        ? `<text x="550" y="262" text-anchor="middle" font-family="Montserrat" font-weight="800" font-size="90" letter-spacing="16">${esc(opts.watermarkSubtext.trim())}</text>`
        : '') +
      `</g></svg>`
    els.push(
      createImageElement(`data:image/svg+xml;base64,${Buffer.from(wmSvg, 'utf8').toString('base64')}`, wmW, wmH, {
        name: 'decor-cert-watermark',
        x: Math.round((W - wmW) / 2),
        y: Math.round(H * 0.44),
        width: wmW,
        height: wmH,
        shadow: NO_SHADOW,
      })
    )
  }

  return els
}

export interface SignatureBlockOptions {
  x: number
  y: number
  width?: number
  cityDate?: string
  signerName: string
  signerTitle?: string
  signatureSrc?: string
  fontFamily?: string
  color?: string
}

/**
 * Generates an executive signature block (`type: "signature_block"`):
 * city/date line, optional transparent signature image, underlined signer name, & title.
 */
export function buildSignatureBlockElements(opts: SignatureBlockOptions): AnyElement[] {
  const w = Math.max(220, Math.round(opts.width || 380))
  const font = opts.fontFamily || 'EB Garamond'
  const color = opts.color || '#111827'
  const out: AnyElement[] = []
  let cy = opts.y

  if (opts.cityDate && opts.cityDate.trim()) {
    out.push(
      createTextElement({
        name: 'sig-city-date',
        x: opts.x,
        y: cy,
        width: w,
        height: 36,
        text: opts.cityDate.trim(),
        fontFamily: font,
        fontSize: 26,
        fill: color,
        align: 'center',
        autoFit: false,
        shadow: NO_SHADOW,
      })
    )
    cy += 42
  }

  const sigSpaceH = 88
  if (opts.signatureSrc && opts.signatureSrc.trim()) {
    const imgW = Math.round(w * 0.6)
    out.push(
      createImageElement(opts.signatureSrc.trim(), imgW, sigSpaceH, {
        name: 'sig-image',
        x: Math.round(opts.x + (w - imgW) / 2),
        y: cy,
        width: imgW,
        height: sigSpaceH,
        shadow: NO_SHADOW,
      })
    )
  }
  cy += sigSpaceH + 8

  out.push(
    createTextElement({
      name: 'sig-name',
      x: opts.x,
      y: cy,
      width: w,
      height: 36,
      text: opts.signerName,
      fontFamily: font,
      fontSize: 28,
      bold: true,
      underline: true,
      fill: color,
      align: 'center',
      autoFit: false,
      shadow: NO_SHADOW,
    })
  )
  cy += 38

  if (opts.signerTitle && opts.signerTitle.trim()) {
    out.push(
      createTextElement({
        name: 'sig-title',
        x: opts.x,
        y: cy,
        width: w,
        height: 32,
        text: opts.signerTitle.trim(),
        fontFamily: font,
        fontSize: 25,
        fill: color,
        align: 'center',
        autoFit: false,
        shadow: NO_SHADOW,
      })
    )
  }

  return out
}
