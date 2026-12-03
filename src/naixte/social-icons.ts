/**
 * Brand & Social Vector Icon Library + Sticker-Outline Typography SVG Builder.
 * Gives `naixte_compose_freeform` crisp custom-colored social icons (WhatsApp,
 * Instagram, TikTok, Link, YouTube, LinkedIn, Phone, Mail, etc.) and bold
 * rounded sticker-outlined display typography without external emoji glitches.
 */

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** 24x24 viewBox crisp vector icon definitions */
const BRAND_ICON_PATHS: Record<string, { paths: string; filled?: boolean }> = {
  link: {
    paths:
      '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>' +
      '<path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  },
  globe: {
    paths:
      '<circle cx="12" cy="12" r="10"/><path d="M2 12h20"/>' +
      '<path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  },
  phone: {
    paths:
      '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/>',
  },
  whatsapp: {
    paths:
      '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>' +
      '<path d="M9.5 9.5c.4 1.8 2.2 3.6 4 4l1.1-1.1a.8.8 0 0 1 .9-.15l1.3.65a.8.8 0 0 1 .4.95c-.3 1-1.3 1.55-2.3 1.45-2.9-.3-5.8-3.2-6.1-6.1-.1-1 .45-2 1.45-2.3a.8.8 0 0 1 .95.4l.65 1.3a.8.8 0 0 1-.15.9z"/>',
  },
  instagram: {
    paths:
      '<rect width="20" height="20" x="2" y="2" rx="5" ry="5"/>' +
      '<path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/>' +
      '<line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/>',
  },
  tiktok: {
    paths:
      '<path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/>',
  },
  youtube: {
    paths:
      '<rect width="20" height="14" x="2" y="5" rx="4"/>' +
      '<polygon points="10,9 15,12 10,15" fill="currentColor" stroke="none"/>',
  },
  linkedin: {
    paths:
      '<rect width="18" height="18" x="3" y="3" rx="3"/>' +
      '<path d="M8 11v5"/><path d="M8 8v.01"/><path d="M12 16v-5"/><path d="M16 16v-3a2 2 0 0 0-4 0"/>',
  },
  x: {
    paths: '<path d="M4 4l16 16"/><path d="M20 4L4 20"/>',
  },
  facebook: {
    paths: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>',
  },
  mail: {
    paths:
      '<rect width="20" height="16" x="2" y="4" rx="2"/>' +
      '<path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  },
  'map-pin': {
    paths:
      '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>' +
      '<circle cx="12" cy="10" r="3"/>',
  },
  calendar: {
    paths:
      '<rect width="18" height="18" x="3" y="4" rx="2"/><line x1="16" x2="16" y1="2" y2="6"/>' +
      '<line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/>',
  },
  clock: {
    paths: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  },
  'check-circle': {
    paths: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  },
  star: {
    paths: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  },
  sparkles: {
    paths:
      '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/>',
  },
}

export const AVAILABLE_BRAND_ICONS = Object.keys(BRAND_ICON_PATHS)

const OFFICIAL_BRAND_BADGES: Record<
  string,
  { defs?: string; fill: string; rxRatio: number; glyphColor: string; extraPaths?: string }
> = {
  instagram: {
    defs:
      '<defs><radialGradient id="igGrad" cx="30%" cy="107%" r="150%">' +
      '<stop offset="0%" stop-color="#FDF497"/>' +
      '<stop offset="10%" stop-color="#FDF497"/>' +
      '<stop offset="45%" stop-color="#FD5949"/>' +
      '<stop offset="68%" stop-color="#D6249F"/>' +
      '<stop offset="100%" stop-color="#285AEB"/>' +
      '</radialGradient></defs>',
    fill: 'url(#igGrad)',
    rxRatio: 0.28,
    glyphColor: '#FFFFFF',
  },
  whatsapp: {
    fill: '#25D366',
    rxRatio: 0.5,
    glyphColor: '#FFFFFF',
  },
  youtube: {
    fill: '#FF0000',
    rxRatio: 0.26,
    glyphColor: '#FFFFFF',
  },
  linkedin: {
    fill: '#0A66C2',
    rxRatio: 0.22,
    glyphColor: '#FFFFFF',
  },
  facebook: {
    fill: '#1877F2',
    rxRatio: 0.5,
    glyphColor: '#FFFFFF',
  },
  tiktok: {
    fill: '#111111',
    rxRatio: 0.28,
    glyphColor: '#FFFFFF',
    extraPaths:
      '<g transform="translate(-0.7 -0.7)" stroke="#25F4EE" opacity="0.85"><path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/></g>' +
      '<g transform="translate(0.7 0.7)" stroke="#FE2C55" opacity="0.85"><path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5"/></g>',
  },
  x: {
    fill: '#111111',
    rxRatio: 0.5,
    glyphColor: '#FFFFFF',
  },
}

export function buildBrandIconDataUrl(opts: {
  name: string
  color?: string
  strokeWidth?: number
  bg?: string
  padding?: number
  brandColor?: boolean
}): string | null {
  const key = opts.name.trim().toLowerCase().replace(/^icon-/, '')
  const def = BRAND_ICON_PATHS[key]
  if (!def) return null

  const official = opts.brandColor ? OFFICIAL_BRAND_BADGES[key] : undefined
  const color = official ? official.glyphColor : opts.color || '#FFFFFF'
  const sw = opts.strokeWidth ?? 2.1
  const hasBadge = Boolean(official || opts.bg)
  const pad = hasBadge ? (opts.padding ?? 6) : 0
  const vb = 24 + pad * 2
  const badgeRx = official ? Number((vb * official.rxRatio).toFixed(2)) : Math.round(vb / 2)
  const defsMarkup = official?.defs || ''
  const bgMarkup = official
    ? `<rect x="0" y="0" width="${vb}" height="${vb}" rx="${badgeRx}" fill="${official.fill}"/>`
    : opts.bg
      ? `<rect x="0" y="0" width="${vb}" height="${vb}" rx="${badgeRx}" fill="${esc(opts.bg)}"/>`
      : ''
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vb} ${vb}" width="64" height="64">` +
    defsMarkup +
    bgMarkup +
    `<g transform="translate(${pad} ${pad})" fill="none" stroke="${esc(color)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" color="${esc(color)}">` +
    (official?.extraPaths || '') +
    def.paths +
    `</g></svg>`

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
}

/**
 * Recolors a Lucide SVG data URL stored in `naixte.asset_catalog` to any custom hex color.
 */
export function recolorSvgDataUrl(dataUrl: string, color: string): string {
  const m = dataUrl.match(/^data:image\/svg\+xml;base64,(.+)$/i)
  if (!m) return dataUrl
  try {
    const raw = Buffer.from(m[1], 'base64').toString('utf8')
    const recolored = raw
      .replace(/stroke="(?!none)[^"]*"/gi, `stroke="${esc(color)}"`)
      .replace(/stroke='(?!none)[^']*'/gi, `stroke='${esc(color)}'`)
    return `data:image/svg+xml;base64,${Buffer.from(recolored, 'utf8').toString('base64')}`
  } catch {
    return dataUrl
  }
}

/**
 * Generates a crisp thick rounded sticker-outlined typography SVG data URL
 * (for movie poster titles, YouTube thumbnails, promo headlines) supporting
 * multi-line text, custom strokeWidth, paint-order: stroke, and rounded joins.
 */
export function buildStickerTextDataUrl(opts: {
  text: string
  width: number
  height: number
  fontFamily?: string
  fontSize?: number
  fill?: string
  strokeColor?: string
  strokeWidth?: number
  letterSpacing?: number
  lineHeight?: number
  align?: 'left' | 'center' | 'right'
}): string {
  const W = Math.max(120, Math.round(opts.width))
  const H = Math.max(60, Math.round(opts.height))
  const fontSize = Math.max(16, Math.round(opts.fontSize ?? 96))
  const strokeWidth = Math.max(4, Math.round(opts.strokeWidth ?? Math.round(fontSize * 0.28)))
  const fill = opts.fill || '#FFFDF4'
  const strokeColor = opts.strokeColor || '#1A1E28'
  const fontFamily = opts.fontFamily || 'Titan One, Impact, Arial Black, sans-serif'
  const ls = opts.letterSpacing ?? 2
  const lh = opts.lineHeight ?? 1.05
  const lines = opts.text.split('\n').filter((l) => l.length > 0)
  const align = opts.align || 'center'
  const anchor = align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle'
  const x = align === 'left' ? strokeWidth : align === 'right' ? W - strokeWidth : W / 2

  const totalTextH = lines.length * fontSize * lh
  const startY = Math.max(fontSize + strokeWidth * 0.5, (H - totalTextH) / 2 + fontSize * 0.85)

  const lineNodes = lines
    .map((line, i) => {
      const y = (startY + i * fontSize * lh).toFixed(1)
      const common = `x="${x}" y="${y}" text-anchor="${anchor}" font-family="${esc(fontFamily)}" font-size="${fontSize}" font-weight="900" letter-spacing="${ls}"`
      return (
        `<text ${common} fill="${esc(strokeColor)}" stroke="${esc(strokeColor)}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke">${esc(line)}</text>` +
        `<text ${common} fill="${esc(fill)}">${esc(line)}</text>`
      )
    })
    .join('\n')

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n` +
    `${lineNodes}\n` +
    `</svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
}
