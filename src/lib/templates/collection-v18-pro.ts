// ─────────────────────────────────────────────────────────────
// collection-v18-pro — 80 new hand-authored Canva-Pro templates
// bringing BASE_TEMPLATES from 122 → 202 (and TEMPLATES from 366 → 606
// with deterministic Aurora & Ink variants).
//
// Packs included:
//   1. 12 Multi-Page Social Carousels (4–5 slides, 4:5 & 1:1)
//   2. 18 Indonesian Business, Executive BOD, Finance & UMKM Pack
//   3. 12 Multi-Page Executive & Strategy Presentation Decks (16:9)
//   4. 10 Reels / Shorts / Stories (9:16), LinkedIn Banners & Podcast Covers
//   5. 14 Print, E-Book, Resume, Infographic, Flyers & Event Templates
//   6. 14 High-CTR YouTube Thumbnails (8) & Brand Identity Logos (6)
// ─────────────────────────────────────────────────────────────

import type { TemplateDef } from './helpers'
import { tx, sh, ln, st, gr } from './helpers'
import type { PageData } from '../types'

// ── Reusable Multi-Page Builders (distinct layouts, rich visual layers) ──

interface CarouselSpec {
  slug: string
  name: string
  width: number
  height: number
  bg: string
  cardBg: string
  accent: string
  accent2: string
  ink: string
  muted: string
  headingFont: string
  bodyFont: string
  badge?: 'premium' | 'new'
  tag: string
  coverTitle: string
  coverSub: string
  author: string
  slides: { num: string; heading: string; body: string; stat?: string; statLabel?: string }[]
  ctaTitle: string
  ctaSub: string
  ctaButton: string
}

function buildCarousel(c: CarouselSpec): TemplateDef {
  const W = c.width
  const H = c.height
  const pad = 80
  const innerW = W - pad * 2
  const pages: PageData[] = [
    // Slide 1: Bold Hook Cover
    {
      id: 'p1',
      background: { type: 'solid', color: c.bg },
      elements: [
        sh('ellipse', { x: W - 360, y: -140, width: 520, height: 520, fill: c.accent, opacity: 0.16 }),
        sh('ellipse', { x: -160, y: H - 300, width: 420, height: 420, fill: c.accent2, opacity: 0.14 }),
        sh('rect', { x: pad, y: 96, width: 320, height: 46, fill: c.accent, cornerRadius: 23, opacity: 0.18 }),
        tx({ x: pad + 18, y: 105, width: 284, height: 32, text: c.tag.toUpperCase(), fontFamily: 'DM Mono', bold: true, fontSize: 18, letterSpacing: 3, fill: c.accent, align: 'center' }),
        tx({ x: pad, y: 220, width: innerW, height: 340, text: c.coverTitle, fontFamily: c.headingFont, bold: true, fontSize: H > 1200 ? 78 : 68, lineHeight: 1.08, fill: c.ink, align: 'left' }),
        ln({ x: pad, y: H > 1200 ? 600 : 540, width: 140, height: 0, stroke: c.accent, strokeWidth: 6 }),
        tx({ x: pad, y: H > 1200 ? 640 : 575, width: innerW - 40, height: 220, text: c.coverSub, fontFamily: c.bodyFont, fontSize: 30, lineHeight: 1.45, fill: c.muted, align: 'left' }),
        sh('rect', { x: pad, y: H - 150, width: innerW, height: 2, fill: c.muted, opacity: 0.2 }),
        tx({ x: pad, y: H - 120, width: innerW * 0.65, height: 44, text: c.author, fontFamily: c.bodyFont, bold: true, fontSize: 22, fill: c.ink, align: 'left' }),
        sh('rect', { x: W - pad - 180, y: H - 130, width: 180, height: 52, fill: c.accent, cornerRadius: 26 }),
        tx({ x: W - pad - 180, y: H - 117, width: 180, height: 34, text: 'SWIPE →', fontFamily: 'DM Mono', bold: true, fontSize: 18, letterSpacing: 2, fill: '#FFFFFF', align: 'center' }),
      ],
    },
    // Middle Value Slides
    ...c.slides.map((s, idx): PageData => ({
      id: `p${idx + 2}`,
      background: { type: 'solid', color: c.bg },
      elements: [
        tx({ x: pad, y: 80, width: 320, height: 36, text: c.tag.toUpperCase(), fontFamily: 'DM Mono', bold: true, fontSize: 16, letterSpacing: 3, fill: c.muted, align: 'left' }),
        tx({ x: W - pad - 140, y: 80, width: 140, height: 36, text: `${idx + 2} / ${c.slides.length + 2}`, fontFamily: 'DM Mono', bold: true, fontSize: 18, fill: c.accent, align: 'right' }),
        sh('rect', { x: pad, y: 140, width: 96, height: 96, fill: c.accent, cornerRadius: 24 }),
        tx({ x: pad, y: 158, width: 96, height: 64, text: s.num, fontFamily: c.headingFont, bold: true, fontSize: 44, fill: '#FFFFFF', align: 'center' }),
        tx({ x: pad, y: 276, width: innerW, height: 180, text: s.heading, fontFamily: c.headingFont, bold: true, fontSize: 54, lineHeight: 1.12, fill: c.ink, align: 'left' }),
        sh('rect', { x: pad, y: 475, width: innerW, height: H > 1200 ? 420 : 320, fill: c.cardBg, cornerRadius: 28 }),
        tx({ x: pad + 40, y: 520, width: innerW - 80, height: 220, text: s.body, fontFamily: c.bodyFont, fontSize: 28, lineHeight: 1.55, fill: c.ink, align: 'left' }),
        ...(s.stat
          ? [
              ln({ x: pad + 40, y: H > 1200 ? 760 : 695, width: innerW - 80, height: 0, stroke: c.accent, strokeWidth: 2 }),
              tx({ x: pad + 40, y: H > 1200 ? 785 : 710, width: 340, height: 74, text: s.stat, fontFamily: c.headingFont, bold: true, fontSize: 54, fill: c.accent, align: 'left' }),
              tx({ x: pad + 390, y: H > 1200 ? 802 : 726, width: innerW - 430, height: 50, text: s.statLabel ?? '', fontFamily: c.bodyFont, fontSize: 22, fill: c.muted, align: 'left' }),
            ]
          : []),
        tx({ x: pad, y: H - 104, width: innerW, height: 36, text: c.author, fontFamily: c.bodyFont, fontSize: 20, fill: c.muted, align: 'left' }),
      ],
    })),
    // Final CTA Slide
    {
      id: `p${c.slides.length + 2}`,
      background: { type: 'solid', color: c.accent },
      elements: [
        sh('ellipse', { x: -120, y: -120, width: 460, height: 460, fill: '#FFFFFF', opacity: 0.1 }),
        sh('ellipse', { x: W - 280, y: H - 280, width: 420, height: 420, fill: '#000000', opacity: 0.12 }),
        tx({ x: pad, y: 180, width: innerW, height: 40, text: 'SAVE & SHARE', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 4, fill: '#FFFFFF', align: 'center' }),
        tx({ x: pad, y: 260, width: innerW, height: 260, text: c.ctaTitle, fontFamily: c.headingFont, bold: true, fontSize: 64, lineHeight: 1.12, fill: '#FFFFFF', align: 'center' }),
        tx({ x: pad + 40, y: 540, width: innerW - 80, height: 150, text: c.ctaSub, fontFamily: c.bodyFont, fontSize: 28, lineHeight: 1.45, fill: '#F8FAFC', align: 'center' }),
        sh('rect', { x: W / 2 - 220, y: H - 300, width: 440, height: 84, fill: '#FFFFFF', cornerRadius: 42 }),
        tx({ x: W / 2 - 220, y: H - 277, width: 440, height: 44, text: c.ctaButton, fontFamily: c.headingFont, bold: true, fontSize: 26, fill: c.accent, align: 'center' }),
        tx({ x: pad, y: H - 120, width: innerW, height: 40, text: c.author, fontFamily: c.bodyFont, fontSize: 22, fill: '#FFFFFF', align: 'center' }),
      ],
    },
  ]
  return {
    slug: c.slug,
    name: c.name,
    category: 'social',
    width: W,
    height: H,
    accent: c.accent,
    badge: c.badge ?? 'new',
    pages,
  }
}

interface DeckSpec {
  slug: string
  name: string
  bgDark: string
  bgLight: string
  cardLight: string
  accent: string
  accent2: string
  headingFont: string
  bodyFont: string
  badge?: 'premium' | 'new'
  eyebrow: string
  title: string
  subtitle: string
  meta: string
  kpis: { value: string; label: string; delta: string }[]
  sectionTitle: string
  pillars: { num: string; title: string; desc: string }[]
  closingTitle?: string
  closingSub?: string
}

function buildDeck(d: DeckSpec): TemplateDef {
  const pages: PageData[] = [
    // Slide 1: Cover
    {
      id: 'p1',
      background: { type: 'solid', color: d.bgDark },
      elements: [
        sh('ellipse', { x: 1380, y: -220, width: 780, height: 780, fill: d.accent, opacity: 0.22 }),
        sh('ellipse', { x: 1520, y: 600, width: 520, height: 520, fill: d.accent2, opacity: 0.15 }),
        sh('rect', { x: 120, y: 150, width: 340, height: 46, fill: d.accent, cornerRadius: 23, opacity: 0.22 }),
        tx({ x: 136, y: 161, width: 308, height: 30, text: d.eyebrow, fontFamily: 'DM Mono', bold: true, fontSize: 18, letterSpacing: 3, fill: d.accent2, align: 'center' }),
        tx({ x: 120, y: 240, width: 1360, height: 260, text: d.title, fontFamily: d.headingFont, bold: true, fontSize: 96, lineHeight: 1.06, fill: '#FFFFFF', align: 'left' }),
        tx({ x: 120, y: 520, width: 1180, height: 120, text: d.subtitle, fontFamily: d.bodyFont, fontSize: 34, lineHeight: 1.4, fill: '#CBD5E1', align: 'left' }),
        ln({ x: 120, y: 700, width: 180, height: 0, stroke: d.accent, strokeWidth: 6 }),
        tx({ x: 120, y: 740, width: 1100, height: 50, text: d.meta, fontFamily: d.bodyFont, fontSize: 24, fill: '#94A3B8', align: 'left' }),
      ],
    },
    // Slide 2: Executive KPI Scorecard
    {
      id: 'p2',
      background: { type: 'solid', color: d.bgLight },
      elements: [
        tx({ x: 120, y: 80, width: 600, height: 36, text: '01 · KEY METRICS', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 4, fill: d.accent, align: 'left' }),
        tx({ x: 120, y: 130, width: 1500, height: 100, text: d.sectionTitle, fontFamily: d.headingFont, bold: true, fontSize: 60, fill: '#0F172A', align: 'left' }),
        ln({ x: 120, y: 255, width: 1680, height: 0, stroke: '#E2E8F0', strokeWidth: 2 }),
        ...d.kpis.slice(0, 3).flatMap((k, i) => {
          const x = 120 + i * 576
          const darkCard = i === 2
          return [
            sh('rect', { x, y: 320, width: 528, height: 470, fill: darkCard ? d.bgDark : d.cardLight, cornerRadius: 28 }),
            sh('rect', { x: x + 40, y: 365, width: 150, height: 38, fill: d.accent, cornerRadius: 19, opacity: darkCard ? 0.3 : 0.14 }),
            tx({ x: x + 48, y: 373, width: 134, height: 24, text: k.delta, fontFamily: 'DM Mono', bold: true, fontSize: 16, fill: darkCard ? d.accent2 : d.accent, align: 'center' }),
            tx({ x: x + 40, y: 450, width: 448, height: 120, text: k.value, fontFamily: d.headingFont, bold: true, fontSize: 78, fill: darkCard ? '#FFFFFF' : '#0F172A', align: 'left' }),
            tx({ x: x + 40, y: 590, width: 448, height: 140, text: k.label, fontFamily: d.bodyFont, fontSize: 26, lineHeight: 1.45, fill: darkCard ? '#CBD5E1' : '#475569', align: 'left' }),
          ]
        }),
        tx({ x: 120, y: 970, width: 800, height: 36, text: `${d.name.toUpperCase()} · 02`, fontFamily: 'DM Mono', fontSize: 18, letterSpacing: 3, fill: '#94A3B8', align: 'left' }),
      ],
    },
    // Slide 3: Strategic Pillars / Action Plan
    {
      id: 'p3',
      background: { type: 'solid', color: d.bgLight },
      elements: [
        tx({ x: 120, y: 80, width: 700, height: 36, text: '02 · EXECUTION PLAN', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 4, fill: d.accent, align: 'left' }),
        tx({ x: 120, y: 130, width: 1500, height: 100, text: 'Core Priorities & Milestones', fontFamily: d.headingFont, bold: true, fontSize: 58, fill: '#0F172A', align: 'left' }),
        ...d.pillars.slice(0, 3).flatMap((p, i) => {
          const y = 285 + i * 215
          return [
            sh('rect', { x: 120, y, width: 1680, height: 180, fill: d.cardLight, cornerRadius: 24 }),
            sh('rect', { x: 156, y: y + 40, width: 100, height: 100, fill: d.accent, cornerRadius: 20 }),
            tx({ x: 156, y: y + 60, width: 100, height: 60, text: p.num, fontFamily: d.headingFont, bold: true, fontSize: 42, fill: '#FFFFFF', align: 'center' }),
            tx({ x: 292, y: y + 34, width: 1440, height: 50, text: p.title, fontFamily: d.headingFont, bold: true, fontSize: 34, fill: '#0F172A', align: 'left' }),
            tx({ x: 292, y: y + 92, width: 1440, height: 70, text: p.desc, fontFamily: d.bodyFont, fontSize: 24, lineHeight: 1.4, fill: '#475569', align: 'left' }),
          ]
        }),
        tx({ x: 120, y: 970, width: 800, height: 36, text: `${d.name.toUpperCase()} · 03`, fontFamily: 'DM Mono', fontSize: 18, letterSpacing: 3, fill: '#94A3B8', align: 'left' }),
      ],
    },
  ]

  if (d.closingTitle) {
    pages.push({
      id: 'p4',
      background: { type: 'solid', color: d.bgDark },
      elements: [
        sh('rect', { x: 0, y: 0, width: 24, height: 1080, fill: d.accent }),
        tx({ x: 160, y: 260, width: 900, height: 40, text: 'NEXT STEPS & CONTACT', fontFamily: 'DM Mono', bold: true, fontSize: 22, letterSpacing: 4, fill: d.accent2, align: 'left' }),
        tx({ x: 160, y: 330, width: 1520, height: 220, text: d.closingTitle, fontFamily: d.headingFont, bold: true, fontSize: 84, lineHeight: 1.08, fill: '#FFFFFF', align: 'left' }),
        tx({ x: 160, y: 580, width: 1320, height: 110, text: d.closingSub ?? d.meta, fontFamily: d.bodyFont, fontSize: 30, lineHeight: 1.45, fill: '#CBD5E1', align: 'left' }),
        sh('rect', { x: 160, y: 740, width: 380, height: 78, fill: d.accent, cornerRadius: 39 }),
        tx({ x: 160, y: 760, width: 380, height: 42, text: 'Let us connect →', fontFamily: d.headingFont, bold: true, fontSize: 26, fill: '#FFFFFF', align: 'center' }),
      ],
    })
  }

  return {
    slug: d.slug,
    name: d.name,
    category: 'presentation',
    width: 1920,
    height: 1080,
    accent: d.accent,
    badge: d.badge ?? 'premium',
    pages,
  }
}

interface ThumbSpec {
  slug: string
  name: string
  bg: string
  accent: string
  accent2: string
  pill: string
  headline: string
  sub: string
  emoji: string
  font: string
}

function buildThumbnail(t: ThumbSpec): TemplateDef {
  return {
    slug: t.slug,
    name: t.name,
    category: 'thumbnail',
    width: 1280,
    height: 720,
    accent: t.accent,
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: t.bg },
        elements: [
          sh('ellipse', { x: 820, y: -120, width: 640, height: 640, fill: t.accent, opacity: 0.28 }),
          sh('rect', { x: 760, y: 68, width: 460, height: 584, fill: t.accent2, cornerRadius: 36, opacity: 0.2 }),
          sh('rect', { x: 64, y: 68, width: 300, height: 52, fill: t.accent, cornerRadius: 12 }),
          tx({ x: 64, y: 79, width: 300, height: 34, text: t.pill, fontFamily: 'Space Grotesk', bold: true, fontSize: 24, letterSpacing: 2, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 64, y: 155, width: 690, height: 350, text: t.headline, fontFamily: t.font, bold: true, fontSize: 96, lineHeight: 0.98, fill: '#FFFFFF', align: 'left' }),
          sh('rect', { x: 64, y: 548, width: 640, height: 84, fill: '#FFFFFF', cornerRadius: 18 }),
          tx({ x: 88, y: 569, width: 592, height: 48, text: t.sub, fontFamily: 'Poppins', bold: true, fontSize: 32, fill: t.bg, align: 'left' }),
          st(t.emoji, { x: 860, y: 180, width: 290, height: 290, fontSize: 210 }),
        ],
      },
    ],
  }
}

interface LogoSpec {
  slug: string
  name: string
  bg: string
  accent: string
  ink: string
  mark: 'rect' | 'ellipse' | 'star' | 'triangle'
  monogram: string
  brand: string
  tagline: string
  headingFont: string
}

function buildLogo(l: LogoSpec): TemplateDef {
  return {
    slug: l.slug,
    name: l.name,
    category: 'logo',
    width: 800,
    height: 800,
    accent: l.accent,
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: l.bg },
        elements: [
          sh(l.mark, { x: 250, y: 130, width: 300, height: 300, fill: l.accent, cornerRadius: l.mark === 'rect' ? 64 : 0 }),
          sh(l.mark, { x: 274, y: 154, width: 252, height: 252, fill: 'transparent', stroke: '#FFFFFF', strokeWidth: 4, cornerRadius: l.mark === 'rect' ? 48 : 0 }),
          tx({ x: 250, y: 215, width: 300, height: 140, text: l.monogram, fontFamily: l.headingFont, bold: true, fontSize: 112, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 80, y: 486, width: 640, height: 84, text: l.brand, fontFamily: l.headingFont, bold: true, fontSize: 64, letterSpacing: 6, fill: l.ink, align: 'center' }),
          ln({ x: 310, y: 586, width: 180, height: 0, stroke: l.accent, strokeWidth: 4 }),
          tx({ x: 100, y: 610, width: 600, height: 48, text: l.tagline, fontFamily: 'DM Mono', fontSize: 22, letterSpacing: 5, fill: l.ink, align: 'center', opacity: 0.7 }),
        ],
      },
    ],
  }
}

interface VerticalSocialSpec {
  slug: string
  name: string
  bg: string
  accent: string
  ink: string
  pill: string
  title: string
  sub: string
  cta: string
  emoji: string
  font: string
  fields?: TemplateDef['fields']
}

function buildVertical9x16(v: VerticalSocialSpec): TemplateDef {
  return {
    slug: v.slug,
    name: v.name,
    category: 'social',
    width: 1080,
    height: 1920,
    accent: v.accent,
    badge: 'new',
    ...(v.fields ? { fields: v.fields } : {}),
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: v.bg },
        elements: [
          sh('ellipse', { x: 580, y: -180, width: 720, height: 720, fill: v.accent, opacity: 0.2 }),
          sh('ellipse', { x: -240, y: 1280, width: 680, height: 680, fill: v.accent, opacity: 0.14 }),
          sh('rect', { x: 88, y: 180, width: 360, height: 54, fill: v.accent, cornerRadius: 27 }),
          tx({ x: 88, y: 192, width: 360, height: 34, text: v.pill, fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 88, y: 310, width: 904, height: 420, text: v.title, fontFamily: v.font, bold: true, fontSize: 96, lineHeight: 1.05, fill: v.ink, align: 'left' }),
          sh('rect', { x: 88, y: 800, width: 904, height: 520, fill: '#FFFFFF', opacity: 0.08, cornerRadius: 40, stroke: v.accent, strokeWidth: 2 }),
          st(v.emoji, { x: 380, y: 860, width: 320, height: 320, fontSize: 220 }),
          tx({ x: 128, y: 1180, width: 824, height: 110, text: v.sub, fontFamily: 'Inter', fontSize: 32, lineHeight: 1.4, fill: v.ink, align: 'center' }),
          sh('rect', { x: 140, y: 1520, width: 800, height: 110, fill: v.accent, cornerRadius: 55 }),
          tx({ x: 140, y: 1554, width: 800, height: 52, text: v.cta, fontFamily: v.font, bold: true, fontSize: 34, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 88, y: 1740, width: 904, height: 44, text: '@yourbrand · link in bio', fontFamily: 'DM Mono', fontSize: 22, letterSpacing: 2, fill: v.ink, align: 'center', opacity: 0.6 }),
        ],
      },
    ],
  }
}

export const COLLECTION_V18_PRO: TemplateDef[] = [
  // ═══════════════════════════════════════════════════════════
  // PACK 1 — 12 MULTI-PAGE SOCIAL CAROUSELS (4–5 SLIDES EACH)
  // ═══════════════════════════════════════════════════════════
  buildCarousel({
    slug: 'carousel-5-step-framework',
    name: '5-Step Growth Carousel (5 Slides)',
    width: 1080,
    height: 1350,
    bg: '#0B1020',
    cardBg: '#151E35',
    accent: '#02C0CC',
    accent2: '#7630D7',
    ink: '#FFFFFF',
    muted: '#94A3B8',
    headingFont: 'Outfit',
    bodyFont: 'Inter',
    badge: 'premium',
    tag: 'Growth Playbook',
    coverTitle: '5 Steps to 3x Your Conversion',
    coverSub: 'A repeatable framework we tested across 40+ product launches in 2026.',
    author: '@studio.growth',
    slides: [
      { num: '01', heading: 'Lead with One Clear Outcome', body: 'Replace vague slogans with a concrete result your audience can measure in 7 days.', stat: '+42%', statLabel: 'higher hero CTR' },
      { num: '02', heading: 'Show Proof Before Asking', body: 'Place real customer metrics and before/after snapshots directly beneath your headline.', stat: '2.4x', statLabel: 'trust lift' },
      { num: '03', heading: 'Cut Friction to One Click', body: 'Remove unnecessary form fields and let users preview value before signing up.', stat: '-58%', statLabel: 'drop-off rate' },
    ],
    ctaTitle: 'Want the Full Checklist?',
    ctaSub: 'Bookmark this carousel and share it with your marketing team.',
    ctaButton: 'Save This Post',
  }),
  buildCarousel({
    slug: 'carousel-saas-growth-playbook',
    name: 'SaaS Metrics Carousel (5 Slides)',
    width: 1080,
    height: 1350,
    bg: '#F8FAFC',
    cardBg: '#FFFFFF',
    accent: '#2563EB',
    accent2: '#38BDF8',
    ink: '#0F172A',
    muted: '#475569',
    headingFont: 'Space Grotesk',
    bodyFont: 'DM Sans',
    badge: 'premium',
    tag: 'SaaS Metrics',
    coverTitle: 'The 3 SaaS Numbers Investors Check First',
    coverSub: 'Skip vanity traffic charts. Focus on retention, payback, and net expansion.',
    author: 'SaaS Weekly · @saasmetrics',
    slides: [
      { num: '01', heading: 'Net Revenue Retention', body: 'Great SaaS companies grow even with zero new logos because existing accounts expand.', stat: '120%+', statLabel: 'top-quartile NRR' },
      { num: '02', heading: 'CAC Payback Period', body: 'Measure how many months of gross margin it takes to recover customer acquisition cost.', stat: '<12 mo', statLabel: 'efficient payback' },
      { num: '03', heading: 'Magic Number Velocity', body: 'Compare net new ARR added this quarter against last quarter sales & marketing spend.', stat: '>0.85', statLabel: 'scale signal' },
    ],
    ctaTitle: 'Build Better Decks Faster',
    ctaSub: 'Follow for weekly SaaS benchmarks and financial templates.',
    ctaButton: 'Follow for More',
  }),
  buildCarousel({
    slug: 'carousel-founder-story',
    name: 'Founder Story Carousel (4 Slides)',
    width: 1080,
    height: 1350,
    bg: '#FAF7F2',
    cardBg: '#EFE9DF',
    accent: '#B45309',
    accent2: '#D97706',
    ink: '#1C1917',
    muted: '#57534E',
    headingFont: 'Playfair Display',
    bodyFont: 'Inter',
    tag: 'Founder Notes',
    coverTitle: 'How We Built a Profitable Studio from Scratch',
    coverSub: 'No outside funding. Three honest lessons from our first 24 months.',
    author: 'Nadia Tan · Founder',
    slides: [
      { num: '01', heading: 'Start Narrow, Stay Sharp', body: 'Serving one niche deeply beat chasing ten industries with generic decks.' },
      { num: '02', heading: 'Productize Your Delivery', body: 'Reusable systems cut turnaround time by 60% while raising client satisfaction.', stat: '60%', statLabel: 'faster turnaround' },
    ],
    ctaTitle: 'Building Something Bold?',
    ctaSub: 'Drop your biggest milestone this month in the comments.',
    ctaButton: 'Comment Below',
  }),
  buildCarousel({
    slug: 'carousel-data-insights',
    name: 'Data Insight Carousel (5 Slides)',
    width: 1080,
    height: 1350,
    bg: '#0F172A',
    cardBg: '#1E293B',
    accent: '#10B981',
    accent2: '#34D399',
    ink: '#F8FAFC',
    muted: '#94A3B8',
    headingFont: 'Montserrat',
    bodyFont: 'Inter',
    tag: '2026 Benchmark',
    coverTitle: 'Visual Content Trends That Actually Convert',
    coverSub: 'Analyzed from 12,000 high-performing posts across LinkedIn & Instagram.',
    author: 'DataLab Studio',
    slides: [
      { num: '01', heading: 'Carousels Beat Single Images', body: 'Multi-slide posts hold dwell time 2.8x longer and drive higher save rates.', stat: '2.8x', statLabel: 'longer dwell time' },
      { num: '02', heading: 'High-Contrast Headlines Win', body: 'Bold 6-word titles with generous whitespace outperform dense slides.', stat: '+64%', statLabel: 'swipe-through rate' },
      { num: '03', heading: 'One Stat Per Slide', body: 'Readers scan on mobile. Anchor every card with a single unforgettable number.', stat: '1 KPI', statLabel: 'ideal cognitive load' },
    ],
    ctaTitle: 'Save for Your Next Post',
    ctaSub: 'Duplicate this carousel and plug in your own research data.',
    ctaButton: 'Use This Layout',
  }),
  buildCarousel({
    slug: 'carousel-before-after-case',
    name: 'Case Study Before/After (4 Slides)',
    width: 1080,
    height: 1350,
    bg: '#18181B',
    cardBg: '#27272A',
    accent: '#F43F5E',
    accent2: '#FB7185',
    ink: '#FFFFFF',
    muted: '#A1A1AA',
    headingFont: 'Poppins',
    bodyFont: 'Inter',
    tag: 'Case Study',
    coverTitle: 'Redesigning a Checkout Flow in 14 Days',
    coverSub: 'How simplifying 5 screens into 2 unlocked Rp 480 JT in extra monthly revenue.',
    author: 'Product Craft Co.',
    slides: [
      { num: '01', heading: 'Before: 5 Confusing Steps', body: 'Hidden shipping fees and forced account creation caused 71% cart abandonment.', stat: '71%', statLabel: 'old cart drop-off' },
      { num: '02', heading: 'After: Express Summary', body: 'Upfront totals, guest checkout, and clear progress bar lifted completion immediately.', stat: '+38%', statLabel: 'completed orders' },
    ],
    ctaTitle: 'Need a UX Teardown?',
    ctaSub: 'Send your landing page URL for a free 3-slide visual audit.',
    ctaButton: 'DM "AUDIT"',
  }),
  buildCarousel({
    slug: 'carousel-tips-bisnis-id',
    name: 'Carousel Tips Bisnis ID (5 Slides)',
    width: 1080,
    height: 1350,
    bg: '#09152B',
    cardBg: '#132444',
    accent: '#F59E0B',
    accent2: '#38BDF8',
    ink: '#FFFFFF',
    muted: '#94A3B8',
    headingFont: 'Poppins',
    bodyFont: 'Inter',
    badge: 'premium',
    tag: 'Strategi Bisnis ID',
    coverTitle: '5 Cara Naikkan Margin Bisnis Tanpa Perang Harga',
    coverSub: 'Panduan praktis untuk pemilik UMKM & tim komersial di Indonesia.',
    author: '@bisniscerdas.id',
    slides: [
      { num: '01', heading: 'Bundling Produk Unggulan', body: 'Gabungkan produk terlaris dengan item margin tinggi agar nilai keranjang naik alami.', stat: '+28%', statLabel: 'rata-rata nilai order' },
      { num: '02', heading: 'Audit HPP Tiap Bulan', body: 'Pisahkan biaya bahan baku, kemasan, dan ongkir agar kebocoran margin langsung terlihat.', stat: 'Rp 18 JT', statLabel: 'potensi hemat / bulan' },
      { num: '03', heading: 'Bangun Repeat Order VIP', body: 'Biaya menjaga pelanggan lama 5x lebih murah daripada iklan mencari pembeli baru.', stat: '5x', statLabel: 'lebih hemat biaya akuisisi' },
    ],
    ctaTitle: 'Simpan untuk Evaluasi Tim!',
    ctaSub: 'Bagikan ke partner bisnis agar strategi margin makin solid bulan ini.',
    ctaButton: 'Simpan & Bagikan',
  }),
  buildCarousel({
    slug: 'carousel-analisa-keuangan-id',
    name: 'Carousel Analisa Keuangan ID (5 Slides)',
    width: 1080,
    height: 1350,
    bg: '#F8FAFC',
    cardBg: '#FFFFFF',
    accent: '#0F766E',
    accent2: '#14B8A6',
    ink: '#0F172A',
    muted: '#475569',
    headingFont: 'Outfit',
    bodyFont: 'DM Sans',
    badge: 'premium',
    tag: 'Keuangan Bisnis',
    coverTitle: 'Omzet Rp 1,2 M Tapi Kas Kosong? Cek 3 Pos Ini',
    coverSub: 'Membaca arus kas operasional agar profit di kertas benar-benar jadi uang tunai.',
    author: 'Klinik Keuangan Bisnis',
    slides: [
      { num: '01', heading: 'Piutang Macet > 45 Hari', body: 'Penjualan kredit menaikkan laba akuntansi, tapi menahan kas operasional harian.', stat: 'Rp 340 JT', statLabel: 'tertahan di piutang' },
      { num: '02', heading: 'Stok Lambat Berputar', body: 'Gudang penuh barang slow-moving mengunci modal kerja yang seharusnya produktif.', stat: '68 hari', statLabel: 'umur persediaan' },
      { num: '03', heading: 'Beban Tetap Tak Terkontrol', body: 'Tetapkan batas rasio OPEX terhadap omzet bulanan dan evaluasi setiap akhir pekan.', stat: '<22%', statLabel: 'target rasio OPEX sehat' },
    ],
    ctaTitle: 'Mau Template Dashboard Kas?',
    ctaSub: 'Simpan postingan ini dan jadwalkan review laporan keuangan rutin tiap bulan.',
    ctaButton: 'Simpan Panduan',
  }),
  buildCarousel({
    slug: 'carousel-product-launch-swipe',
    name: 'Product Launch Swipe (5 Slides, 1:1)',
    width: 1080,
    height: 1080,
    bg: '#111116',
    cardBg: '#1E1E28',
    accent: '#7630D7',
    accent2: '#02C0CC',
    ink: '#FFFFFF',
    muted: '#A1A1AA',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    tag: 'New Release',
    coverTitle: 'Introducing Version 3.0',
    coverSub: 'Faster workflow, smarter automation, built for modern teams.',
    author: 'NAIXTE Product Team',
    slides: [
      { num: '01', heading: '1-Click Smart Layouts', body: 'Turn raw notes into presentation-ready slides in seconds without fighting alignment.', stat: '10x', statLabel: 'faster deck creation' },
      { num: '02', heading: 'Live Data & Charts', body: 'Paste spreadsheet cells directly onto your canvas and recolor with one click.', stat: '0', statLabel: 'manual retyping' },
      { num: '03', heading: 'Deck-Wide Brand Lock', body: 'Switch palettes and typography across every slide in a single undoable action.', stat: '100%', statLabel: 'brand consistency' },
    ],
    ctaTitle: 'Try It Free Today',
    ctaSub: 'Open the workspace and explore 600+ ready-to-edit templates.',
    ctaButton: 'Launch Workspace',
  }),
  buildCarousel({
    slug: 'carousel-pricing-breakdown',
    name: 'Pricing & Package Guide (4 Slides)',
    width: 1080,
    height: 1350,
    bg: '#FFFFFF',
    cardBg: '#F1F5F9',
    accent: '#6366F1',
    accent2: '#8B5CF6',
    ink: '#0F172A',
    muted: '#64748B',
    headingFont: 'Outfit',
    bodyFont: 'Inter',
    tag: 'Service Packages',
    coverTitle: 'Transparent Pricing for Growing Brands',
    coverSub: 'Pick the tier that fits your stage. Zero hidden retainers.',
    author: 'Studio Elevate',
    slides: [
      { num: '01', heading: 'Starter Brand Kit', body: 'Logo suite, 5-color palette, typography guide, and 10 social media templates.', stat: 'Rp 4,5 JT', statLabel: 'one-time delivery' },
      { num: '02', heading: 'Growth Scale System', body: 'Full brand book, 20-slide investor deck, motion templates, and priority support.', stat: 'Rp 12 JT', statLabel: 'most popular tier' },
    ],
    ctaTitle: 'Ready to Upgrade Your Brand?',
    ctaSub: 'Book a 15-minute discovery call to lock your slot this month.',
    ctaButton: 'Book Discovery Call',
  }),
  buildCarousel({
    slug: 'carousel-checklist-marketing',
    name: 'Marketing Launch Checklist (4 Slides)',
    width: 1080,
    height: 1080,
    bg: '#FFFBEB',
    cardBg: '#FEF3C7',
    accent: '#D97706',
    accent2: '#F59E0B',
    ink: '#1C1917',
    muted: '#78716C',
    headingFont: 'Poppins',
    bodyFont: 'DM Sans',
    tag: 'Launch Kit',
    coverTitle: 'Pre-Launch Checklist for Busy Marketers',
    coverSub: 'Never ship a campaign missing tracking links or clear CTAs again.',
    author: 'Campaign Ops',
    slides: [
      { num: '01', heading: 'Verify Offer & Urgency', body: 'Confirm headline promise, deadline banner, and mobile readability above the fold.' },
      { num: '02', heading: 'Test Tracking & Funnel', body: 'Click every UTM link, checkout coupon, and confirmation email on a real phone.' },
    ],
    ctaTitle: 'Save Before Launch Day',
    ctaSub: 'Share with your content & ads team for smooth execution.',
    ctaButton: 'Bookmark Post',
  }),
  buildCarousel({
    slug: 'carousel-ai-workflow-guide',
    name: 'AI Productivity Carousel (5 Slides)',
    width: 1080,
    height: 1350,
    bg: '#09090B',
    cardBg: '#18181B',
    accent: '#8B5CF6',
    accent2: '#06B6D4',
    ink: '#FAFAFA',
    muted: '#A1A1AA',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    tag: 'AI Workflow',
    coverTitle: 'Save 8 Hours a Week With Smart Templates',
    coverSub: 'Combine structured data inputs with reusable visual systems.',
    author: 'FutureWork Lab',
    slides: [
      { num: '01', heading: 'Standardize Recurring Reports', body: 'Turn weekly updates into field-driven templates so you never rebuild charts.', stat: '3 hrs', statLabel: 'saved every Monday' },
      { num: '02', heading: 'Batch Social Carousels', body: 'Draft hooks in a spreadsheet and bulk-populate 10 posts in one session.', stat: '5x', statLabel: 'content output' },
      { num: '03', heading: 'One-Click Brand Restyle', body: 'Adapt a single presentation across 3 client brands in under 30 seconds.', stat: '30 sec', statLabel: 'full deck rebrand' },
    ],
    ctaTitle: 'Work Smarter Every Week',
    ctaSub: 'Save this workflow and test it on your next client deck.',
    ctaButton: 'Try Workflow',
  }),
  buildCarousel({
    slug: 'carousel-umkm-branding-id',
    name: 'Carousel Branding UMKM ID (4 Slides)',
    width: 1080,
    height: 1350,
    bg: '#FFF7ED',
    cardBg: '#FFEDD5',
    accent: '#EA580C',
    accent2: '#F97316',
    ink: '#1C1917',
    muted: '#57534E',
    headingFont: 'Poppins',
    bodyFont: 'Inter',
    tag: 'UMKM Naik Kelas',
    coverTitle: '3 Rahasia Desain Kemasan & Feed UMKM Makin Laris',
    coverSub: 'Tampilan rapi bikin produk lokal percaya diri bersaing di pasar premium.',
    author: '@umkmnaikkelas.id',
    slides: [
      { num: '01', heading: 'Maksimal 3 Warna Utama', body: 'Pilih 1 warna dominan, 1 aksen, dan 1 warna netral agar feed Instagram langsung dikenali.' },
      { num: '02', heading: 'Harga & Benefit Jelas', body: 'Cantumkan ukuran, varian, dan harga Rupiah yang kontras supaya pembeli cepat ambil keputusan.' },
    ],
    ctaTitle: 'Yuk Rapikan Brand Kamu!',
    ctaSub: 'Simpan panduan ini dan mulai dari template katalog hari ini.',
    ctaButton: 'Simpan Tips',
  }),

  // ═══════════════════════════════════════════════════════════
  // PACK 2 — 18 INDONESIAN BUSINESS, BOD, FINANCE & UMKM PACK
  // ═══════════════════════════════════════════════════════════
  buildDeck({
    slug: 'bod-executive-report-id',
    name: 'Laporan BOD & Keuangan ID (4 Slide)',
    bgDark: '#0B132B',
    bgLight: '#F8FAFC',
    cardLight: '#FFFFFF',
    accent: '#02C0CC',
    accent2: '#38BDF8',
    headingFont: 'Outfit',
    bodyFont: 'Inter',
    badge: 'premium',
    eyebrow: 'RAPAT DIREKSI · Q4 2026',
    title: 'Laporan Kinerja & Analisa Keuangan BOD',
    subtitle: 'Ringkasan pendapatan, efisiensi margin operasional, posisi arus kas, dan prioritas kuartal berikutnya.',
    meta: 'Disusun untuk Board of Directors · Satuan: JT (Juta Rp) & M (Miliar Rp)',
    sectionTitle: 'Ringkasan Kinerja Keuangan Kuartal',
    kpis: [
      { value: 'Rp 14,8 M', label: 'Pendapatan Konsolidasi Q4 (Target Rp 13,5 M · +9,6% vs anggaran)', delta: '+18,4% YoY' },
      { value: 'Rp 3,12 M', label: 'EBITDA Operasional dengan rasio margin 21,1% setelah efisiensi logistik', delta: '+240 bps' },
      { value: 'Rp 4,65 M', label: 'Saldo Kas & Setara Kas Bersih · Runway operasional sangat sehat', delta: 'KAS AMAN' },
    ],
    pillars: [
      { num: '01', title: 'Percepatan Penagihan Piutang B2B', desc: 'Menurunkan rata-rata DSO dari 48 hari menjadi 32 hari untuk membuka kas tambahan Rp 850 JT.' },
      { num: '02', title: 'Optimalisasi Margin Produk Inti', desc: 'Fokus kapasitas pada 3 lini margin >34% serta renegosiasi kontrak pemasok utama.' },
      { num: '03', title: 'Disiplin Belanja Modal & OPEX', desc: 'Menjaga rasio biaya operasional di bawah 19% omzet sambil mendanai ekspansi cabang baru.' },
    ],
    closingTitle: 'Keputusan & Tindak Lanjut Direksi',
    closingSub: 'Persetujuan alokasi CapEx Q1 Rp 1,2 M · Review mingguan setiap Senin pukul 09.00 WIB.',
  }),
  buildDeck({
    slug: 'pitch-deck-umkm-investor-id',
    name: 'Pitch Deck Bisnis & Investor ID (4 Slide)',
    bgDark: '#111827',
    bgLight: '#FFFFFF',
    cardLight: '#F3F4F6',
    accent: '#7630D7',
    accent2: '#A78BFA',
    headingFont: 'Poppins',
    bodyFont: 'Inter',
    badge: 'premium',
    eyebrow: 'INVESTOR PITCH · 2026',
    title: 'Ekspansi Jaringan Kuliner Nusantara Modern',
    subtitle: 'Model gerai hemat tempat dengan suplai dapur terpusat dan tingkat repeat order tinggi.',
    meta: 'Pendanaan Seri Awal · Target Dana Rp 5,0 M · Jakarta & Surabaya',
    sectionTitle: 'Traksi Nyata 12 Bulan Terakhir',
    kpis: [
      { value: '12 Gerai', label: 'Beroperasi aktif di Jabodetabek & Bandung dengan tingkat okupansi 88%', delta: 'AKTIF' },
      { value: 'Rp 820 JT', label: 'Rata-rata omzet bulanan gabungan dengan kontribusi delivery 46%', delta: '+24% MoM' },
      { value: '9 Bulan', label: 'Rata-rata balik modal (payback period) per gerai baru sejak pembukaan', delta: 'TERBUKTI' },
    ],
    pillars: [
      { num: '01', title: 'Standardisasi Central Kitchen', desc: 'Menjaga konsistensi rasa dan menekan food cost hingga 31% di seluruh cabang.' },
      { num: '02', title: 'Ekspansi 15 Titik Baru', desc: 'Lokasi strategis area perkantoran & residensial dengan biaya sewa efisien.' },
      { num: '03', title: 'Aplikasi Loyalitas Pelanggan', desc: 'Meningkatkan transaksi langsung tanpa komisi aggregator sebesar 35%.' },
    ],
    closingTitle: 'Mari Bertumbuh Bersama Kami',
    closingSub: 'Hubungi tim pendiri untuk jadwal uji coba produk & bedah proyeksi keuangan lengkap.',
  }),
  buildDeck({
    slug: 'company-profile-korporat-id',
    name: 'Company Profile Korporat ID (4 Slide)',
    bgDark: '#0F172A',
    bgLight: '#F8FAFC',
    cardLight: '#FFFFFF',
    accent: '#2563EB',
    accent2: '#60A5FA',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    eyebrow: 'COMPANY PROFILE · 2026',
    title: 'PT Solusi Integrasi Nusantara',
    subtitle: 'Mitra transformasi digital, distribusi nasional, dan layanan korporasi terpercaya sejak 2016.',
    meta: 'ISO 9001:2015 Certified · Kantor Pusat Jakarta Selatan · www.solusinusantara.co.id',
    sectionTitle: 'Skala & Kepercayaan Klien Kami',
    kpis: [
      { value: '240+', label: 'Klien korporasi aktif di sektor manufaktur, ritel, logistik, dan perbankan', delta: 'NASIONAL' },
      { value: '99,4%', label: 'Tingkat ketepatan SLA layanan operasional dalam 3 tahun berturut-turut', delta: 'SLA PRIMA' },
      { value: '18 Kota', label: 'Jangkauan operasional dan tim dukungan teknis langsung di seluruh Indonesia', delta: 'CAKUPAN' },
    ],
    pillars: [
      { num: '01', title: 'Konsultasi & Implementasi Sistem', desc: 'Integrasi ERP, analitik bisnis, dan otomatisasi operasional sesuai regulasi lokal.' },
      { num: '02', title: 'Dukungan Operasional 24/7', desc: 'Tim engineer tersertifikasi siap memastikan kelancaran operasional tanpa henti.' },
      { num: '03', title: 'Keamanan & Kepatuhan Data', desc: 'Arsitektur terenkripsi dan audit berkala untuk melindungi aset informasi perusahaan.' },
    ],
    closingTitle: 'Siap Menjadi Mitra Strategis Anda',
    closingSub: 'partnership@solusinusantara.co.id · +62 21 5550 1820 · Menara Sudirman Lt. 18',
  }),
  buildDeck({
    slug: 'review-kinerja-kuartal-id',
    name: 'Review Kinerja Kuartal & OKR ID (3 Slide)',
    bgDark: '#134E4A',
    bgLight: '#F0FDFA',
    cardLight: '#FFFFFF',
    accent: '#0D9488',
    accent2: '#2DD4BF',
    headingFont: 'Outfit',
    bodyFont: 'DM Sans',
    eyebrow: 'EVALUASI KUARTAL · Q3 → Q4',
    title: 'Review Pencapaian Tim & Target OKR',
    subtitle: 'Ringkasan capaian penjualan, kepuasan pelanggan, dan fokus eksekusi kuartal mendatang.',
    meta: 'Divisi Komersial & Operasional · Internal Management Review',
    sectionTitle: 'Skor Pencapaian OKR Utama',
    kpis: [
      { value: '108%', label: 'Pencapaian target penjualan kuartal (Rp 4,32 M dari target Rp 4,0 M)', delta: 'MELAMPAUI' },
      { value: '4,8 / 5', label: 'Indeks kepuasan pelanggan (CSAT) dari 1.450 responden pasca-layanan', delta: '+0,3 pts' },
      { value: '92%', label: 'Proyek strategis selesai tepat waktu sesuai jadwal yang disepakati', delta: 'ON TRACK' },
    ],
    pillars: [
      { num: '01', title: 'Penguatan Kanal Penjualan B2B', desc: 'Menambah 25 akun korporasi baru melalui program demo terarah.' },
      { num: '02', title: 'Percepatan Waktu Respon CS', desc: 'Menurunkan SLA balasan rata-rata di bawah 5 menit pada jam operasional.' },
      { num: '03', title: 'Pelatihan Kapabilitas Tim', desc: 'Sertifikasi internal untuk 40 staf operasional pada kuartal depan.' },
    ],
  }),
  buildDeck({
    slug: 'webinar-finansial-deck-id',
    name: 'Slide Webinar Analisa Keuangan ID (4 Slide)',
    bgDark: '#1E1B4B',
    bgLight: '#FFFFFF',
    cardLight: '#F5F3FF',
    accent: '#6366F1',
    accent2: '#22D3EE',
    headingFont: 'Poppins',
    bodyFont: 'Inter',
    badge: 'premium',
    eyebrow: 'WEBINAR EKSEKUTIF · 2026',
    title: 'Membaca Laporan Keuangan untuk Keputusan Cepat',
    subtitle: 'Panduan praktis membedah Laba Rugi, Neraca, dan Arus Kas tanpa jargon rumit.',
    meta: 'Pembicara: Praktisi Keuangan & Audit Bisnis · Durasi 90 Menit',
    sectionTitle: '3 Pilar Kesehatan Finansial Perusahaan',
    kpis: [
      { value: 'Gross >35%', label: 'Margin kotor sehat memberi ruang aman bagi biaya pemasaran & tim', delta: 'PROFIT' },
      { value: 'CR >1,5x', label: 'Rasio lancar memastikan kewajiban jangka pendek selalu tertutup kas & piutang', delta: 'LIKUIDITAS' },
      { value: 'OCF (+)', label: 'Arus kas operasional positif membuktikan bisnis hidup dari penjualan, bukan utang', delta: 'KAS NYATA' },
    ],
    pillars: [
      { num: '01', title: 'Bedah Variansi Anggaran vs Realisasi', desc: 'Kenali pos biaya yang melampaui anggaran sejak bulan berjalan.' },
      { num: '02', title: 'Jaga Siklus Konversi Kas (CCC)', desc: 'Seimbangkan tempo bayar pemasok dengan kecepatan tagih pelanggan.' },
      { num: '03', title: 'Rencana Aksi 30-60-90 Hari', desc: 'Ubah angka laporan menjadi target operasional konkret per kepala divisi.' },
    ],
    closingTitle: 'Sesi Tanya Jawab & Bedah Kasus',
    closingSub: 'Siapkan pertanyaan seputar laporan keuangan bisnis Anda untuk dibahas langsung.',
  }),
  // 6 — Invoice / Faktur Rupiah Smart Fields
  {
    slug: 'invoice-rupiah-pro-id',
    name: 'Invoice / Faktur Rupiah (Smart Fields)',
    category: 'document',
    width: 1240,
    height: 1754,
    accent: '#0F766E',
    badge: 'new',
    fields: [
      { key: 'company_name', label: 'Nama Perusahaan', example: 'PT Karya Digital Nusantara' },
      { key: 'invoice_no', label: 'Nomor Invoice', example: 'INV/2026/08/0142' },
      { key: 'client_name', label: 'Ditagihkan Kepada', example: 'PT Maju Bersama Sejahtera' },
      { key: 'due_date', label: 'Jatuh Tempo', example: '30 Agustus 2026' },
      { key: 'grand_total', label: 'Total Tagihan (Rp)', example: 'Rp 27.750.000' },
    ],
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#FFFFFF' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 1240, height: 220, fill: '#0F172A' }),
          sh('rect', { x: 0, y: 220, width: 1240, height: 12, fill: '#0F766E' }),
          tx({ x: 80, y: 62, width: 700, height: 56, text: '{{company_name}}', fontFamily: 'Outfit', bold: true, fontSize: 42, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 80, y: 126, width: 700, height: 40, text: 'NPWP: 01.234.567.8-012.000 · Jakarta Selatan', fontFamily: 'Inter', fontSize: 20, fill: '#94A3B8', align: 'left' }),
          tx({ x: 820, y: 62, width: 340, height: 60, text: 'INVOICE', fontFamily: 'Space Grotesk', bold: true, fontSize: 52, letterSpacing: 4, fill: '#2DD4BF', align: 'right' }),
          tx({ x: 820, y: 128, width: 340, height: 40, text: '{{invoice_no}}', fontFamily: 'DM Mono', bold: true, fontSize: 22, fill: '#E2E8F0', align: 'right' }),
          tx({ x: 80, y: 290, width: 520, height: 34, text: 'DITAGIHKAN KEPADA', fontFamily: 'DM Mono', bold: true, fontSize: 18, letterSpacing: 3, fill: '#0F766E', align: 'left' }),
          tx({ x: 80, y: 332, width: 560, height: 50, text: '{{client_name}}', fontFamily: 'Outfit', bold: true, fontSize: 32, fill: '#0F172A', align: 'left' }),
          tx({ x: 80, y: 386, width: 560, height: 64, text: 'Jl. Jend. Sudirman Kav. 52, Jakarta 12190\nfinance@klien.co.id', fontFamily: 'Inter', fontSize: 20, lineHeight: 1.45, fill: '#475569', align: 'left' }),
          sh('rect', { x: 740, y: 286, width: 420, height: 164, fill: '#F0FDFA', cornerRadius: 18, stroke: '#99F6E4', strokeWidth: 2 }),
          tx({ x: 772, y: 312, width: 356, height: 30, text: 'JATUH TEMPO PEMBAYARAN', fontFamily: 'DM Mono', bold: true, fontSize: 16, letterSpacing: 2, fill: '#0F766E', align: 'left' }),
          tx({ x: 772, y: 348, width: 356, height: 42, text: '{{due_date}}', fontFamily: 'Outfit', bold: true, fontSize: 28, fill: '#0F172A', align: 'left' }),
          tx({ x: 772, y: 396, width: 356, height: 36, text: 'Status: Menunggu Pembayaran', fontFamily: 'Inter', bold: true, fontSize: 18, fill: '#0F766E', align: 'left' }),
          sh('rect', { x: 80, y: 510, width: 1080, height: 62, fill: '#0F172A', cornerRadius: 12 }),
          tx({ x: 108, y: 528, width: 540, height: 30, text: 'DESKRIPSI LAYANAN / PRODUK', fontFamily: 'DM Mono', bold: true, fontSize: 18, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 660, y: 528, width: 120, height: 30, text: 'QTY', fontFamily: 'DM Mono', bold: true, fontSize: 18, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 800, y: 528, width: 332, height: 30, text: 'SUBTOTAL (RP)', fontFamily: 'DM Mono', bold: true, fontSize: 18, fill: '#FFFFFF', align: 'right' }),
          tx({ x: 108, y: 604, width: 540, height: 44, text: 'Paket Pengembangan Desain & Brand System', fontFamily: 'Inter', bold: true, fontSize: 22, fill: '#0F172A', align: 'left' }),
          tx({ x: 660, y: 604, width: 120, height: 44, text: '1', fontFamily: 'Inter', fontSize: 22, fill: '#334155', align: 'center' }),
          tx({ x: 800, y: 604, width: 332, height: 44, text: 'Rp 18.000.000', fontFamily: 'DM Mono', bold: true, fontSize: 22, fill: '#0F172A', align: 'right' }),
          ln({ x: 80, y: 668, width: 1080, height: 0, stroke: '#E2E8F0', strokeWidth: 2 }),
          tx({ x: 108, y: 696, width: 540, height: 44, text: 'Produksi Pitch Deck Direksi (20 Slide)', fontFamily: 'Inter', bold: true, fontSize: 22, fill: '#0F172A', align: 'left' }),
          tx({ x: 660, y: 696, width: 120, height: 44, text: '1', fontFamily: 'Inter', fontSize: 22, fill: '#334155', align: 'center' }),
          tx({ x: 800, y: 696, width: 332, height: 44, text: 'Rp 7.000.000', fontFamily: 'DM Mono', bold: true, fontSize: 22, fill: '#0F172A', align: 'right' }),
          ln({ x: 80, y: 760, width: 1080, height: 0, stroke: '#E2E8F0', strokeWidth: 2 }),
          tx({ x: 660, y: 816, width: 220, height: 36, text: 'Subtotal', fontFamily: 'Inter', fontSize: 22, fill: '#475569', align: 'left' }),
          tx({ x: 880, y: 816, width: 252, height: 36, text: 'Rp 25.000.000', fontFamily: 'DM Mono', fontSize: 22, fill: '#0F172A', align: 'right' }),
          tx({ x: 660, y: 866, width: 220, height: 36, text: 'PPN 11%', fontFamily: 'Inter', fontSize: 22, fill: '#475569', align: 'left' }),
          tx({ x: 880, y: 866, width: 252, height: 36, text: 'Rp 2.750.000', fontFamily: 'DM Mono', fontSize: 22, fill: '#0F172A', align: 'right' }),
          sh('rect', { x: 640, y: 928, width: 520, height: 96, fill: '#0F766E', cornerRadius: 16 }),
          tx({ x: 672, y: 958, width: 180, height: 38, text: 'TOTAL', fontFamily: 'DM Mono', bold: true, fontSize: 22, fill: '#CCFBF1', align: 'left' }),
          tx({ x: 820, y: 952, width: 312, height: 48, text: '{{grand_total}}', fontFamily: 'Outfit', bold: true, fontSize: 34, fill: '#FFFFFF', align: 'right' }),
          sh('rect', { x: 80, y: 1120, width: 1080, height: 220, fill: '#F8FAFC', cornerRadius: 20, stroke: '#E2E8F0', strokeWidth: 2 }),
          tx({ x: 116, y: 1152, width: 600, height: 36, text: 'INSTRUKSI TRANSFER BANK', fontFamily: 'DM Mono', bold: true, fontSize: 18, letterSpacing: 2, fill: '#0F766E', align: 'left' }),
          tx({ x: 116, y: 1198, width: 1000, height: 110, text: 'Bank BCA · No. Rekening: 882-0192-4410 · a.n. {{company_name}}\nMohon cantumkan nomor invoice {{invoice_no}} pada berita transfer.', fontFamily: 'Inter', fontSize: 21, lineHeight: 1.55, fill: '#334155', align: 'left' }),
          tx({ x: 80, y: 1620, width: 1080, height: 40, text: 'Terima kasih atas kepercayaan dan kerja sama Anda.', fontFamily: 'Inter', italic: true, fontSize: 22, fill: '#64748B', align: 'center' }),
        ],
      },
    ],
  },
  // 7 — Kwitansi Resmi Rupiah Smart Fields
  {
    slug: 'kwitansi-resmi-rupiah-id',
    name: 'Kwitansi Pembayaran Resmi ID',
    category: 'document',
    width: 1240,
    height: 874,
    accent: '#1D4ED8',
    badge: 'new',
    fields: [
      { key: 'receipt_no', label: 'No. Kwitansi', example: 'KWT-2026-089' },
      { key: 'payer_name', label: 'Sudah Terima Dari', example: 'Bapak Hendra Wijaya' },
      { key: 'amount_rp', label: 'Jumlah Uang (Rp)', example: 'Rp 12.500.000' },
      { key: 'purpose', label: 'Untuk Pembayaran', example: 'Pelunasan Jasa Konsultasi Audit Keuangan Q3' },
    ],
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#FFFFFF' },
        elements: [
          sh('rect', { x: 32, y: 32, width: 1176, height: 810, fill: 'transparent', stroke: '#1D4ED8', strokeWidth: 6, cornerRadius: 20 }),
          sh('rect', { x: 32, y: 32, width: 1176, height: 132, fill: '#1E3A8A', cornerRadius: 16 }),
          tx({ x: 72, y: 66, width: 640, height: 56, text: 'KWITANSI PEMBAYARAN', fontFamily: 'Outfit', bold: true, fontSize: 44, letterSpacing: 3, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 760, y: 78, width: 410, height: 42, text: 'No: {{receipt_no}}', fontFamily: 'DM Mono', bold: true, fontSize: 24, fill: '#93C5FD', align: 'right' }),
          tx({ x: 76, y: 212, width: 320, height: 40, text: 'Sudah Terima Dari', fontFamily: 'Inter', bold: true, fontSize: 24, fill: '#475569', align: 'left' }),
          tx({ x: 400, y: 212, width: 760, height: 44, text: ':  {{payer_name}}', fontFamily: 'Outfit', bold: true, fontSize: 28, fill: '#0F172A', align: 'left' }),
          ln({ x: 416, y: 264, width: 744, height: 0, stroke: '#CBD5E1', strokeWidth: 2 }),
          tx({ x: 76, y: 304, width: 320, height: 40, text: 'Untuk Pembayaran', fontFamily: 'Inter', bold: true, fontSize: 24, fill: '#475569', align: 'left' }),
          tx({ x: 400, y: 304, width: 760, height: 96, text: ':  {{purpose}}', fontFamily: 'Inter', fontSize: 24, lineHeight: 1.45, fill: '#0F172A', align: 'left' }),
          ln({ x: 416, y: 408, width: 744, height: 0, stroke: '#CBD5E1', strokeWidth: 2 }),
          sh('rect', { x: 76, y: 474, width: 520, height: 116, fill: '#EFF6FF', cornerRadius: 18, stroke: '#3B82F6', strokeWidth: 3 }),
          tx({ x: 108, y: 492, width: 456, height: 28, text: 'JUMLAH DITERIMA', fontFamily: 'DM Mono', bold: true, fontSize: 16, letterSpacing: 2, fill: '#1D4ED8', align: 'left' }),
          tx({ x: 108, y: 524, width: 456, height: 54, text: '{{amount_rp}}', fontFamily: 'Space Grotesk', bold: true, fontSize: 44, fill: '#1E3A8A', align: 'left' }),
          tx({ x: 760, y: 500, width: 380, height: 36, text: 'Jakarta, 14 Desember 2026', fontFamily: 'Inter', fontSize: 22, fill: '#475569', align: 'center' }),
          ln({ x: 790, y: 700, width: 320, height: 0, stroke: '#1E3A8A', strokeWidth: 2 }),
          tx({ x: 760, y: 716, width: 380, height: 36, text: 'Penerima / Keuangan', fontFamily: 'Inter', bold: true, fontSize: 20, fill: '#0F172A', align: 'center' }),
        ],
      },
    ],
  },
  // 8 — Proposal Kerja Sama Bisnis ID (3 Pages A4)
  {
    slug: 'proposal-kerjasama-bisnis-id',
    name: 'Proposal Kerja Sama Bisnis ID (3 Hal)',
    category: 'document',
    width: 1240,
    height: 1754,
    accent: '#2563EB',
    badge: 'premium',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#0F172A' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 40, height: 1754, fill: '#2563EB' }),
          sh('ellipse', { x: 760, y: -160, width: 680, height: 680, fill: '#2563EB', opacity: 0.2 }),
          tx({ x: 120, y: 220, width: 900, height: 44, text: 'PROPOSAL KERJA SAMA STRATEGIS · 2026', fontFamily: 'DM Mono', bold: true, fontSize: 22, letterSpacing: 4, fill: '#38BDF8', align: 'left' }),
          tx({ x: 120, y: 310, width: 1000, height: 320, text: 'Program Kemitraan\nDistribusi &\nPemasaran Digital', fontFamily: 'Outfit', bold: true, fontSize: 88, lineHeight: 1.08, fill: '#FFFFFF', align: 'left' }),
          ln({ x: 120, y: 690, width: 180, height: 0, stroke: '#38BDF8', strokeWidth: 6 }),
          tx({ x: 120, y: 740, width: 960, height: 140, text: 'Diajukan kepada Manajemen Mitra untuk kolaborasi penjualan, aktivasi merek, dan target pertumbuhan bersama 2026.', fontFamily: 'Inter', fontSize: 28, lineHeight: 1.5, fill: '#CBD5E1', align: 'left' }),
          sh('rect', { x: 120, y: 1380, width: 1000, height: 220, fill: '#1E293B', cornerRadius: 24 }),
          tx({ x: 164, y: 1422, width: 900, height: 40, text: 'DISUSUN OLEH', fontFamily: 'DM Mono', bold: true, fontSize: 18, letterSpacing: 3, fill: '#38BDF8', align: 'left' }),
          tx({ x: 164, y: 1470, width: 900, height: 48, text: 'PT Nusantara Sinergi Kreatif', fontFamily: 'Outfit', bold: true, fontSize: 34, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 164, y: 1524, width: 900, height: 36, text: 'bizdev@nusantarasinergi.id · +62 812 9000 4411', fontFamily: 'Inter', fontSize: 22, fill: '#94A3B8', align: 'left' }),
        ],
      },
      {
        id: 'p2',
        background: { type: 'solid', color: '#FFFFFF' },
        elements: [
          tx({ x: 96, y: 96, width: 600, height: 36, text: '01 · RINGKASAN EKSEKUTIF', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#2563EB', align: 'left' }),
          tx({ x: 96, y: 148, width: 1048, height: 96, text: 'Ruang Lingkup & Nilai Tambah Kerja Sama', fontFamily: 'Outfit', bold: true, fontSize: 52, fill: '#0F172A', align: 'left' }),
          ln({ x: 96, y: 264, width: 1048, height: 0, stroke: '#E2E8F0', strokeWidth: 2 }),
          sh('rect', { x: 96, y: 316, width: 1048, height: 360, fill: '#F8FAFC', cornerRadius: 24 }),
          tx({ x: 140, y: 356, width: 960, height: 48, text: '1. Strategi & Kampanye Terintegrasi', fontFamily: 'Outfit', bold: true, fontSize: 32, fill: '#0F172A', align: 'left' }),
          tx({ x: 140, y: 416, width: 960, height: 220, text: 'Penyusunan materi kreatif, aktivasi kanal media sosial, dan pelaporan konversi bulanan berbasis KPI yang disepakati bersama.', fontFamily: 'Inter', fontSize: 25, lineHeight: 1.55, fill: '#475569', align: 'left' }),
          sh('rect', { x: 96, y: 720, width: 1048, height: 360, fill: '#F8FAFC', cornerRadius: 24 }),
          tx({ x: 140, y: 760, width: 960, height: 48, text: '2. Target Terukur & Transparansi Data', fontFamily: 'Outfit', bold: true, fontSize: 32, fill: '#0F172A', align: 'left' }),
          tx({ x: 140, y: 820, width: 960, height: 220, text: 'Dashboard pemantauan kinerja real-time mencakup jangkauan, prospek berkualitas, biaya akuisisi, serta proyeksi ROI Rp setiap kuartal.', fontFamily: 'Inter', fontSize: 25, lineHeight: 1.55, fill: '#475569', align: 'left' }),
          sh('rect', { x: 96, y: 1140, width: 1048, height: 440, fill: '#0F172A', cornerRadius: 28 }),
          tx({ x: 144, y: 1188, width: 950, height: 40, text: 'ESTIMASI INVESTASI KEMITRAAN', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#38BDF8', align: 'left' }),
          tx({ x: 144, y: 1244, width: 950, height: 96, text: 'Rp 45.000.000 / Kuartal', fontFamily: 'Space Grotesk', bold: true, fontSize: 64, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 144, y: 1360, width: 950, height: 160, text: 'Termasuk produksi 30 aset kreatif bulanan, 1 deck laporan direksi, manajemen kampanye, dan sesi evaluasi 2 mingguan.', fontFamily: 'Inter', fontSize: 24, lineHeight: 1.55, fill: '#CBD5E1', align: 'left' }),
        ],
      },
      {
        id: 'p3',
        background: { type: 'solid', color: '#FFFFFF' },
        elements: [
          tx({ x: 96, y: 96, width: 600, height: 36, text: '02 · JADWAL IMPLEMENTASI', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#2563EB', align: 'left' }),
          tx({ x: 96, y: 148, width: 1048, height: 96, text: 'Tahapan Pelaksanaan 90 Hari', fontFamily: 'Outfit', bold: true, fontSize: 52, fill: '#0F172A', align: 'left' }),
          sh('rect', { x: 96, y: 310, width: 1048, height: 260, fill: '#EFF6FF', cornerRadius: 22 }),
          tx({ x: 136, y: 348, width: 968, height: 42, text: 'Bulan 1 · Riset, Audit & Blueprint Brand', fontFamily: 'Outfit', bold: true, fontSize: 32, fill: '#1E3A8A', align: 'left' }),
          tx({ x: 136, y: 404, width: 968, height: 130, text: 'Pemetaan audiens inti, penyelarasan pesan komersial, dan penyusunan bank template siap pakai.', fontFamily: 'Inter', fontSize: 24, lineHeight: 1.5, fill: '#334155', align: 'left' }),
          sh('rect', { x: 96, y: 610, width: 1048, height: 260, fill: '#F0FDFA', cornerRadius: 22 }),
          tx({ x: 136, y: 648, width: 968, height: 42, text: 'Bulan 2 · Peluncuran Kampanye & Optimasi', fontFamily: 'Outfit', bold: true, fontSize: 32, fill: '#115E59', align: 'left' }),
          tx({ x: 136, y: 704, width: 968, height: 130, text: 'Eksekusi materi rutin, uji A/B pada penawaran utama, dan penyesuaian anggaran iklan.', fontFamily: 'Inter', fontSize: 24, lineHeight: 1.5, fill: '#334155', align: 'left' }),
          sh('rect', { x: 96, y: 910, width: 1048, height: 260, fill: '#F5F3FF', cornerRadius: 22 }),
          tx({ x: 136, y: 948, width: 968, height: 42, text: 'Bulan 3 · Skala Hasil & Laporan BOD', fontFamily: 'Outfit', bold: true, fontSize: 32, fill: '#4C1D95', align: 'left' }),
          tx({ x: 136, y: 1004, width: 968, height: 130, text: 'Evaluasi capaian omzet, dokumentasi playbook pemenang, dan rencana ekspansi kuartal berikutnya.', fontFamily: 'Inter', fontSize: 24, lineHeight: 1.5, fill: '#334155', align: 'left' }),
          ln({ x: 96, y: 1480, width: 420, height: 0, stroke: '#0F172A', strokeWidth: 2 }),
          tx({ x: 96, y: 1500, width: 420, height: 40, text: 'Persetujuan Pihak Mitra', fontFamily: 'Inter', bold: true, fontSize: 22, fill: '#0F172A', align: 'left' }),
          ln({ x: 724, y: 1480, width: 420, height: 0, stroke: '#0F172A', strokeWidth: 2 }),
          tx({ x: 724, y: 1500, width: 420, height: 40, text: 'Direktur PT Nusantara Sinergi', fontFamily: 'Inter', bold: true, fontSize: 22, fill: '#0F172A', align: 'left' }),
        ],
      },
    ],
  },
  // 9 — Laporan Bulanan UMKM Rupiah (A4)
  {
    slug: 'laporan-bulanan-umkm-id',
    name: 'Ringkasan Keuangan Bulanan UMKM',
    category: 'document',
    width: 1240,
    height: 1754,
    accent: '#059669',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#F8FAFC' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 1240, height: 240, fill: '#064E3B' }),
          tx({ x: 84, y: 64, width: 900, height: 38, text: 'LAPORAN KEUANGAN BULANAN · UMKM', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#6EE7B7', align: 'left' }),
          tx({ x: 84, y: 112, width: 1060, height: 76, text: 'Ringkasan Laba Rugi & Arus Kas', fontFamily: 'Outfit', bold: true, fontSize: 54, fill: '#FFFFFF', align: 'left' }),
          sh('rect', { x: 84, y: 292, width: 332, height: 210, fill: '#FFFFFF', cornerRadius: 22 }),
          tx({ x: 114, y: 326, width: 272, height: 32, text: 'OMZET BULAN INI', fontFamily: 'DM Mono', bold: true, fontSize: 16, fill: '#64748B', align: 'left' }),
          tx({ x: 114, y: 368, width: 272, height: 64, text: 'Rp 185 JT', fontFamily: 'Space Grotesk', bold: true, fontSize: 44, fill: '#0F172A', align: 'left' }),
          tx({ x: 114, y: 440, width: 272, height: 32, text: '+14,2% vs bulan lalu', fontFamily: 'Inter', bold: true, fontSize: 18, fill: '#059669', align: 'left' }),
          sh('rect', { x: 454, y: 292, width: 332, height: 210, fill: '#FFFFFF', cornerRadius: 22 }),
          tx({ x: 484, y: 326, width: 272, height: 32, text: 'TOTAL BIAYA & HPP', fontFamily: 'DM Mono', bold: true, fontSize: 16, fill: '#64748B', align: 'left' }),
          tx({ x: 484, y: 368, width: 272, height: 64, text: 'Rp 132 JT', fontFamily: 'Space Grotesk', bold: true, fontSize: 44, fill: '#0F172A', align: 'left' }),
          tx({ x: 484, y: 440, width: 272, height: 32, text: '71,4% dari omzet', fontFamily: 'Inter', fontSize: 18, fill: '#64748B', align: 'left' }),
          sh('rect', { x: 824, y: 292, width: 332, height: 210, fill: '#059669', cornerRadius: 22 }),
          tx({ x: 854, y: 326, width: 272, height: 32, text: 'LABA BERSIH', fontFamily: 'DM Mono', bold: true, fontSize: 16, fill: '#D1FAE5', align: 'left' }),
          tx({ x: 854, y: 368, width: 272, height: 64, text: 'Rp 53 JT', fontFamily: 'Space Grotesk', bold: true, fontSize: 44, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 854, y: 440, width: 272, height: 32, text: 'Margin bersih 28,6%', fontFamily: 'Inter', bold: true, fontSize: 18, fill: '#ECFDF5', align: 'left' }),
          sh('rect', { x: 84, y: 556, width: 1072, height: 580, fill: '#FFFFFF', cornerRadius: 24 }),
          tx({ x: 124, y: 596, width: 992, height: 48, text: 'Rincian Pos Pengeluaran Utama', fontFamily: 'Outfit', bold: true, fontSize: 32, fill: '#0F172A', align: 'left' }),
          tx({ x: 124, y: 676, width: 580, height: 38, text: 'Bahan Baku & Kemasan (HPP)', fontFamily: 'Inter', fontSize: 24, fill: '#334155', align: 'left' }),
          tx({ x: 740, y: 676, width: 360, height: 38, text: 'Rp 84.500.000', fontFamily: 'DM Mono', bold: true, fontSize: 24, fill: '#0F172A', align: 'right' }),
          sh('rect', { x: 124, y: 726, width: 680, height: 18, fill: '#059669', cornerRadius: 9 }),
          tx({ x: 124, y: 786, width: 580, height: 38, text: 'Gaji Tim & Operasional Toko', fontFamily: 'Inter', fontSize: 24, fill: '#334155', align: 'left' }),
          tx({ x: 740, y: 786, width: 360, height: 38, text: 'Rp 31.200.000', fontFamily: 'DM Mono', bold: true, fontSize: 24, fill: '#0F172A', align: 'right' }),
          sh('rect', { x: 124, y: 836, width: 320, height: 18, fill: '#10B981', cornerRadius: 9 }),
          tx({ x: 124, y: 896, width: 580, height: 38, text: 'Pemasaran Digital & Ongkir', fontFamily: 'Inter', fontSize: 24, fill: '#334155', align: 'left' }),
          tx({ x: 740, y: 896, width: 360, height: 38, text: 'Rp 16.300.000', fontFamily: 'DM Mono', bold: true, fontSize: 24, fill: '#0F172A', align: 'right' }),
          sh('rect', { x: 124, y: 946, width: 180, height: 18, fill: '#34D399', cornerRadius: 9 }),
          sh('rect', { x: 84, y: 1184, width: 1072, height: 420, fill: '#ECFDF5', cornerRadius: 24, stroke: '#A7F3D0', strokeWidth: 2 }),
          tx({ x: 124, y: 1226, width: 992, height: 44, text: 'CATATAN KEPUTUSAN BULAN DEPAN', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 2, fill: '#065F46', align: 'left' }),
          tx({ x: 124, y: 1290, width: 992, height: 260, text: '• Sisihkan Rp 15 JT ke dana cadangan kas operasional.\n• Evaluasi pemasok kemasan untuk hemat HPP 3%.\n• Naikkan kuota iklan produk terlaris dengan ROAS > 4,5x.', fontFamily: 'Inter', fontSize: 25, lineHeight: 1.7, fill: '#064E3B', align: 'left' }),
        ],
      },
    ],
  },
  // 10 — Sertifikat Webinar / Pelatihan ID (Smart Fields)
  {
    slug: 'sertifikat-webinar-id',
    name: 'Sertifikat Pelatihan & Webinar ID',
    category: 'print',
    width: 1754,
    height: 1240,
    accent: '#0284C7',
    badge: 'new',
    fields: [
      { key: 'nama_peserta', label: 'Nama Peserta', example: 'Budi Santoso, S.E.' },
      { key: 'nama_program', label: 'Judul Pelatihan / Webinar', example: 'Masterclass Analisa Laporan Keuangan & KPI' },
      { key: 'tanggal', label: 'Tanggal', example: '14 Desember 2026' },
      { key: 'penyelenggara', label: 'Penyelenggara', example: 'Akademi Bisnis Nusantara' },
    ],
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#FFFFFF' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 1754, height: 56, fill: '#0F172A' }),
          sh('rect', { x: 0, y: 1184, width: 1754, height: 56, fill: '#0284C7' }),
          sh('rect', { x: 64, y: 96, width: 1626, height: 1048, fill: 'transparent', stroke: '#CBD5E1', strokeWidth: 3, cornerRadius: 20 }),
          gr('badge', { x: 817, y: 140, width: 120, height: 120, fill: '#0284C7' }),
          tx({ x: 277, y: 280, width: 1200, height: 74, text: 'SERTIFIKAT PENGHARGAAN', fontFamily: 'Outfit', bold: true, fontSize: 58, letterSpacing: 8, fill: '#0F172A', align: 'center' }),
          tx({ x: 377, y: 370, width: 1000, height: 48, text: 'Diberikan dengan bangga kepada:', fontFamily: 'Inter', fontSize: 28, fill: '#64748B', align: 'center' }),
          tx({ x: 177, y: 446, width: 1400, height: 116, text: '{{nama_peserta}}', fontFamily: 'Playfair Display', bold: true, fontSize: 84, fill: '#0284C7', align: 'center' }),
          ln({ x: 477, y: 584, width: 800, height: 0, stroke: '#0284C7', strokeWidth: 3 }),
          tx({ x: 277, y: 626, width: 1200, height: 130, text: 'Atas partisipasi aktif dan kelulusan pada program\n{{nama_program}}', fontFamily: 'Inter', fontSize: 32, lineHeight: 1.5, fill: '#334155', align: 'center' }),
          tx({ x: 277, y: 786, width: 1200, height: 44, text: 'Diselenggarakan pada {{tanggal}}', fontFamily: 'DM Mono', fontSize: 24, fill: '#64748B', align: 'center' }),
          ln({ x: 300, y: 990, width: 380, height: 0, stroke: '#0F172A', strokeWidth: 2 }),
          tx({ x: 280, y: 1008, width: 420, height: 42, text: 'Ketua Panitia', fontFamily: 'Inter', bold: true, fontSize: 22, fill: '#0F172A', align: 'center' }),
          ln({ x: 1074, y: 990, width: 380, height: 0, stroke: '#0F172A', strokeWidth: 2 }),
          tx({ x: 1054, y: 1008, width: 420, height: 42, text: '{{penyelenggara}}', fontFamily: 'Inter', bold: true, fontSize: 22, fill: '#0F172A', align: 'center' }),
        ],
      },
    ],
  },
  // 11 — Sertifikat Penghargaan Emas ID (Smart Fields)
  {
    slug: 'sertifikat-penghargaan-emas-id',
    name: 'Sertifikat Penghargaan Emas ID',
    category: 'print',
    width: 1754,
    height: 1240,
    accent: '#D97706',
    badge: 'premium',
    fields: [
      { key: 'nama_penerima', label: 'Nama Penerima', example: 'Siti Rahmawati' },
      { key: 'prestasi', label: 'Prestasi / Kategori', example: 'Karyawan Berprestasi Terbaik Tahun 2026' },
      { key: 'tanggal', label: 'Tanggal', example: '20 Desember 2026' },
    ],
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#0F172A' },
        elements: [
          sh('rect', { x: 48, y: 48, width: 1658, height: 1144, fill: 'transparent', stroke: '#F59E0B', strokeWidth: 6 }),
          sh('rect', { x: 72, y: 72, width: 1610, height: 1096, fill: 'transparent', stroke: '#FDE68A', strokeWidth: 2, opacity: 0.6 }),
          st('🏆', { x: 807, y: 132, width: 140, height: 140, fontSize: 104 }),
          tx({ x: 277, y: 294, width: 1200, height: 74, text: 'PIAGAM PENGHARGAAN', fontFamily: 'Cinzel', bold: true, fontSize: 60, letterSpacing: 10, fill: '#FDE68A', align: 'center' }),
          tx({ x: 377, y: 392, width: 1000, height: 46, text: 'Dianugerahkan kepada', fontFamily: 'Cormorant Garamond', italic: true, fontSize: 34, fill: '#CBD5E1', align: 'center' }),
          tx({ x: 177, y: 468, width: 1400, height: 120, text: '{{nama_penerima}}', fontFamily: 'Playfair Display', bold: true, fontSize: 88, fill: '#FFFFFF', align: 'center' }),
          ln({ x: 527, y: 610, width: 700, height: 0, stroke: '#F59E0B', strokeWidth: 3 }),
          tx({ x: 277, y: 654, width: 1200, height: 110, text: 'Sebagai bentuk apresiasi atas dedikasi & pencapaian:\n{{prestasi}}', fontFamily: 'Inter', fontSize: 30, lineHeight: 1.5, fill: '#E2E8F0', align: 'center' }),
          tx({ x: 577, y: 850, width: 600, height: 44, text: '{{tanggal}}', fontFamily: 'DM Mono', fontSize: 24, fill: '#FDE68A', align: 'center' }),
          ln({ x: 677, y: 1010, width: 400, height: 0, stroke: '#F59E0B', strokeWidth: 2 }),
          tx({ x: 677, y: 1030, width: 400, height: 40, text: 'DIREKTUR UTAMA', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 4, fill: '#94A3B8', align: 'center' }),
        ],
      },
    ],
  },
  // 12 — Kartu Nama Eksekutif ID (Smart Fields)
  {
    slug: 'kartu-nama-eksekutif-id',
    name: 'Kartu Nama Eksekutif ID (Smart Fields)',
    category: 'print',
    width: 1050,
    height: 600,
    accent: '#02C0CC',
    badge: 'new',
    fields: [
      { key: 'nama', label: 'Nama Lengkap', example: 'Ahmat Badrun Niam' },
      { key: 'jabatan', label: 'Jabatan', example: 'Direktur Utama' },
      { key: 'perusahaan', label: 'Perusahaan', example: 'NAIXTE Indonesia' },
      { key: 'kontak', label: 'Telepon / Email', example: '+62 812 3456 7890 · halo@naixte.id' },
    ],
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#0F172A' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 22, height: 600, fill: '#02C0CC' }),
          sh('ellipse', { x: 760, y: -120, width: 420, height: 420, fill: '#7630D7', opacity: 0.25 }),
          tx({ x: 84, y: 78, width: 620, height: 42, text: '{{perusahaan}}', fontFamily: 'DM Mono', bold: true, fontSize: 22, letterSpacing: 4, fill: '#02C0CC', align: 'left' }),
          tx({ x: 84, y: 196, width: 880, height: 74, text: '{{nama}}', fontFamily: 'Outfit', bold: true, fontSize: 54, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 84, y: 274, width: 880, height: 44, text: '{{jabatan}}', fontFamily: 'Inter', fontSize: 28, fill: '#CBD5E1', align: 'left' }),
          ln({ x: 84, y: 392, width: 200, height: 0, stroke: '#02C0CC', strokeWidth: 4 }),
          tx({ x: 84, y: 440, width: 880, height: 44, text: '{{kontak}}', fontFamily: 'DM Mono', fontSize: 22, fill: '#94A3B8', align: 'left' }),
        ],
      },
    ],
  },
  // 13 — Undangan Seminar / Rapat ID (Smart Fields)
  {
    slug: 'undangan-seminar-bisnis-id',
    name: 'Undangan Seminar & Gathering ID',
    category: 'print',
    width: 1240,
    height: 1754,
    accent: '#7630D7',
    badge: 'new',
    fields: [
      { key: 'judul_acara', label: 'Nama Acara', example: 'Executive Business Forum 2026' },
      { key: 'tanggal_waktu', label: 'Hari & Jam', example: 'Sabtu, 19 Desember 2026 · 09.00 WIB' },
      { key: 'lokasi', label: 'Lokasi Acara', example: 'Ballroom Hotel Mulia, Jakarta' },
    ],
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#0B0F1A' },
        elements: [
          sh('ellipse', { x: 640, y: -200, width: 840, height: 840, fill: '#7630D7', opacity: 0.28 }),
          sh('ellipse', { x: -240, y: 1120, width: 720, height: 720, fill: '#02C0CC', opacity: 0.2 }),
          sh('rect', { x: 96, y: 128, width: 340, height: 52, fill: '#7630D7', cornerRadius: 26 }),
          tx({ x: 96, y: 140, width: 340, height: 32, text: 'UNDANGAN RESMI', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 96, y: 244, width: 1048, height: 340, text: '{{judul_acara}}', fontFamily: 'Outfit', bold: true, fontSize: 92, lineHeight: 1.06, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 96, y: 616, width: 1048, height: 120, text: 'Dengan hormat, kami mengundang Bapak/Ibu pimpinan perusahaan untuk menghadiri sesi diskusi strategis & jejaring eksklusif.', fontFamily: 'Inter', fontSize: 28, lineHeight: 1.5, fill: '#CBD5E1', align: 'left' }),
          sh('rect', { x: 96, y: 816, width: 1048, height: 390, fill: '#161B2E', cornerRadius: 32, stroke: '#7630D7', strokeWidth: 2 }),
          tx({ x: 144, y: 868, width: 952, height: 36, text: 'WAKTU PELAKSANAAN', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#02C0CC', align: 'left' }),
          tx({ x: 144, y: 916, width: 952, height: 52, text: '{{tanggal_waktu}}', fontFamily: 'Outfit', bold: true, fontSize: 38, fill: '#FFFFFF', align: 'left' }),
          ln({ x: 144, y: 1004, width: 952, height: 0, stroke: '#334155', strokeWidth: 2 }),
          tx({ x: 144, y: 1040, width: 952, height: 36, text: 'TEMPAT / VENUE', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#02C0CC', align: 'left' }),
          tx({ x: 144, y: 1088, width: 952, height: 64, text: '{{lokasi}}', fontFamily: 'Outfit', bold: true, fontSize: 36, fill: '#FFFFFF', align: 'left' }),
          sh('rect', { x: 96, y: 1320, width: 520, height: 96, fill: '#02C0CC', cornerRadius: 48 }),
          tx({ x: 96, y: 1348, width: 520, height: 48, text: 'Konfirmasi Kehadiran (RSVP)', fontFamily: 'Outfit', bold: true, fontSize: 30, fill: '#0B0F1A', align: 'center' }),
          tx({ x: 96, y: 1580, width: 1048, height: 42, text: 'Dresscode: Smart Business · RSVP via WA 0812-0000-8899', fontFamily: 'Inter', fontSize: 24, fill: '#94A3B8', align: 'left' }),
        ],
      },
    ],
  },
  // 14 — Menu Kafe & Restoran Nusantara Rp
  {
    slug: 'menu-kafe-nusantara-id',
    name: 'Daftar Menu Kafe Nusantara (Rp)',
    category: 'print',
    width: 1240,
    height: 1754,
    accent: '#92400E',
    badge: 'premium',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#FDF8F3' },
        elements: [
          sh('rect', { x: 48, y: 48, width: 1144, height: 1658, fill: 'transparent', stroke: '#92400E', strokeWidth: 4, cornerRadius: 24 }),
          tx({ x: 120, y: 104, width: 1000, height: 40, text: 'KOPI & DAPUR NUSANTARA · EST. 2022', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 5, fill: '#B45309', align: 'center' }),
          tx({ x: 120, y: 158, width: 1000, height: 100, text: 'KEDAI SENJA', fontFamily: 'Playfair Display', bold: true, fontSize: 82, fill: '#292524', align: 'center' }),
          ln({ x: 460, y: 274, width: 320, height: 0, stroke: '#92400E', strokeWidth: 3 }),
          tx({ x: 112, y: 336, width: 1016, height: 48, text: 'SIGNATURE KOPI', fontFamily: 'Space Grotesk', bold: true, fontSize: 34, letterSpacing: 4, fill: '#92400E', align: 'left' }),
          tx({ x: 112, y: 412, width: 720, height: 42, text: 'Es Kopi Susu Gula Aren', fontFamily: 'Outfit', bold: true, fontSize: 30, fill: '#1C1917', align: 'left' }),
          tx({ x: 860, y: 412, width: 268, height: 42, text: 'Rp 28.000', fontFamily: 'DM Mono', bold: true, fontSize: 28, fill: '#92400E', align: 'right' }),
          tx({ x: 112, y: 454, width: 760, height: 34, text: 'Espresso arabika Gayo, susu segar, gula aren organik', fontFamily: 'Inter', fontSize: 20, fill: '#78716C', align: 'left' }),
          tx({ x: 112, y: 522, width: 720, height: 42, text: 'Manual Brew V60 Toraja', fontFamily: 'Outfit', bold: true, fontSize: 30, fill: '#1C1917', align: 'left' }),
          tx({ x: 860, y: 522, width: 268, height: 42, text: 'Rp 34.000', fontFamily: 'DM Mono', bold: true, fontSize: 28, fill: '#92400E', align: 'right' }),
          tx({ x: 112, y: 564, width: 760, height: 34, text: 'Notes cokelat hitam, rempah hangat, aftertaste bersih', fontFamily: 'Inter', fontSize: 20, fill: '#78716C', align: 'left' }),
          tx({ x: 112, y: 632, width: 720, height: 42, text: 'Matcha Latte Uji Premium', fontFamily: 'Outfit', bold: true, fontSize: 30, fill: '#1C1917', align: 'left' }),
          tx({ x: 860, y: 632, width: 268, height: 42, text: 'Rp 36.000', fontFamily: 'DM Mono', bold: true, fontSize: 28, fill: '#92400E', align: 'right' }),
          ln({ x: 112, y: 730, width: 1016, height: 0, stroke: '#E7E5E4', strokeWidth: 2 }),
          tx({ x: 112, y: 786, width: 1016, height: 48, text: 'MAKANAN HANGAT', fontFamily: 'Space Grotesk', bold: true, fontSize: 34, letterSpacing: 4, fill: '#92400E', align: 'left' }),
          tx({ x: 112, y: 862, width: 720, height: 42, text: 'Nasi Goreng Kampung Spesial', fontFamily: 'Outfit', bold: true, fontSize: 30, fill: '#1C1917', align: 'left' }),
          tx({ x: 860, y: 862, width: 268, height: 42, text: 'Rp 42.000', fontFamily: 'DM Mono', bold: true, fontSize: 28, fill: '#92400E', align: 'right' }),
          tx({ x: 112, y: 940, width: 720, height: 42, text: 'Croissant Butter & Srikaya', fontFamily: 'Outfit', bold: true, fontSize: 30, fill: '#1C1917', align: 'left' }),
          tx({ x: 860, y: 940, width: 268, height: 42, text: 'Rp 32.000', fontFamily: 'DM Mono', bold: true, fontSize: 28, fill: '#92400E', align: 'right' }),
          tx({ x: 112, y: 1018, width: 720, height: 42, text: 'Pisang Goreng Madu Keju', fontFamily: 'Outfit', bold: true, fontSize: 30, fill: '#1C1917', align: 'left' }),
          tx({ x: 860, y: 1018, width: 268, height: 42, text: 'Rp 29.000', fontFamily: 'DM Mono', bold: true, fontSize: 28, fill: '#92400E', align: 'right' }),
          sh('rect', { x: 112, y: 1200, width: 1016, height: 220, fill: '#292524', cornerRadius: 24 }),
          tx({ x: 152, y: 1244, width: 936, height: 48, text: 'PAKET HEMAT SARAPAN · Rp 49.000', fontFamily: 'Outfit', bold: true, fontSize: 34, fill: '#FDE68A', align: 'center' }),
          tx({ x: 152, y: 1306, width: 936, height: 76, text: '1 Kopi Susu Gula Aren + 1 Croissant Butter · Berlaku 07.00 - 11.00 WIB', fontFamily: 'Inter', fontSize: 24, fill: '#E7E5E4', align: 'center' }),
          tx({ x: 120, y: 1580, width: 1000, height: 40, text: 'Harga belum termasuk PB1 10% · Wi-Fi: KedaiSenja2026', fontFamily: 'DM Mono', fontSize: 20, fill: '#78716C', align: 'center' }),
        ],
      },
    ],
  },
  // 15 — Price List Jasa / Produk UMKM Rp
  {
    slug: 'pricelist-jasa-umkm-id',
    name: 'Daftar Harga / Price List UMKM (Rp)',
    category: 'social',
    width: 1080,
    height: 1350,
    accent: '#DB2777',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#FDF2F8' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 1080, height: 250, fill: '#831843' }),
          tx({ x: 80, y: 66, width: 920, height: 40, text: 'DAFTAR HARGA RESMI · 2026', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 4, fill: '#F9A8D4', align: 'center' }),
          tx({ x: 80, y: 118, width: 920, height: 86, text: 'PRICE LIST PAKET', fontFamily: 'Outfit', bold: true, fontSize: 68, fill: '#FFFFFF', align: 'center' }),
          sh('rect', { x: 80, y: 310, width: 920, height: 240, fill: '#FFFFFF', cornerRadius: 28, stroke: '#FBCFE8', strokeWidth: 3 }),
          tx({ x: 124, y: 348, width: 520, height: 46, text: 'PAKET HEMAT', fontFamily: 'Outfit', bold: true, fontSize: 34, fill: '#831843', align: 'left' }),
          tx({ x: 640, y: 344, width: 320, height: 54, text: 'Rp 499.000', fontFamily: 'Space Grotesk', bold: true, fontSize: 40, fill: '#DB2777', align: 'right' }),
          tx({ x: 124, y: 416, width: 836, height: 100, text: '10 Desain Feed Instagram · 5 Story Promo · File Siap Posting · 2x Revisi', fontFamily: 'Inter', fontSize: 24, lineHeight: 1.5, fill: '#475569', align: 'left' }),
          sh('rect', { x: 80, y: 586, width: 920, height: 260, fill: '#831843', cornerRadius: 28 }),
          sh('rect', { x: 124, y: 620, width: 200, height: 34, fill: '#F472B6', cornerRadius: 17 }),
          tx({ x: 124, y: 626, width: 200, height: 24, text: 'PALING LARIS', fontFamily: 'DM Mono', bold: true, fontSize: 15, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 124, y: 668, width: 520, height: 46, text: 'PAKET BISNIS PRO', fontFamily: 'Outfit', bold: true, fontSize: 34, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 640, y: 664, width: 320, height: 54, text: 'Rp 1,25 JT', fontFamily: 'Space Grotesk', bold: true, fontSize: 42, fill: '#FDE047', align: 'right' }),
          tx({ x: 124, y: 734, width: 836, height: 96, text: '24 Desain Konten + 4 Carousel + Copywriting + Riset Hashtag', fontFamily: 'Inter', fontSize: 24, lineHeight: 1.5, fill: '#FCE7F3', align: 'left' }),
          sh('rect', { x: 80, y: 882, width: 920, height: 240, fill: '#FFFFFF', cornerRadius: 28, stroke: '#FBCFE8', strokeWidth: 3 }),
          tx({ x: 124, y: 920, width: 520, height: 46, text: 'PAKET FULL BRAND', fontFamily: 'Outfit', bold: true, fontSize: 34, fill: '#831843', align: 'left' }),
          tx({ x: 640, y: 916, width: 320, height: 54, text: 'Rp 2,9 JT', fontFamily: 'Space Grotesk', bold: true, fontSize: 40, fill: '#DB2777', align: 'right' }),
          tx({ x: 124, y: 988, width: 836, height: 100, text: 'Logo + Brand Kit + 30 Konten + Katalog PDF + Prioritas Support', fontFamily: 'Inter', fontSize: 24, lineHeight: 1.5, fill: '#475569', align: 'left' }),
          sh('rect', { x: 240, y: 1184, width: 600, height: 84, fill: '#DB2777', cornerRadius: 42 }),
          tx({ x: 240, y: 1208, width: 600, height: 40, text: 'Order via WA: 0812-8899-2026', fontFamily: 'Outfit', bold: true, fontSize: 28, fill: '#FFFFFF', align: 'center' }),
        ],
      },
    ],
  },
  // 16 — Promo Flash Sale ID
  {
    slug: 'promo-flash-sale-id',
    name: 'Promo Flash Sale Diskon ID (1:1)',
    category: 'social',
    width: 1080,
    height: 1080,
    accent: '#EF4444',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#7F1D1D' },
        elements: [
          sh('ellipse', { x: -160, y: -160, width: 560, height: 560, fill: '#EF4444', opacity: 0.35 }),
          sh('ellipse', { x: 640, y: 580, width: 620, height: 620, fill: '#FACC15', opacity: 0.2 }),
          sh('rect', { x: 310, y: 88, width: 460, height: 58, fill: '#FACC15', cornerRadius: 29 }),
          tx({ x: 310, y: 102, width: 460, height: 34, text: '⚡ HANYA HARI INI · 12.12', fontFamily: 'Space Grotesk', bold: true, fontSize: 24, letterSpacing: 2, fill: '#7F1D1D', align: 'center' }),
          tx({ x: 80, y: 184, width: 920, height: 160, text: 'FLASH SALE', fontFamily: 'Bebas Neue', bold: true, fontSize: 158, letterSpacing: 6, fill: '#FFFFFF', align: 'center' }),
          sh('rect', { x: 180, y: 368, width: 720, height: 260, fill: '#FFFFFF', cornerRadius: 36 }),
          tx({ x: 180, y: 392, width: 720, height: 42, text: 'DISKON HINGGA', fontFamily: 'DM Mono', bold: true, fontSize: 24, letterSpacing: 4, fill: '#991B1B', align: 'center' }),
          tx({ x: 180, y: 432, width: 720, height: 170, text: '50% OFF', fontFamily: 'Outfit', bold: true, fontSize: 136, fill: '#DC2626', align: 'center' }),
          tx({ x: 120, y: 676, width: 840, height: 74, text: 'Gratis Ongkir Seluruh Indonesia · Kode: HEMAT50', fontFamily: 'Poppins', bold: true, fontSize: 30, fill: '#FEF08A', align: 'center' }),
          sh('rect', { x: 260, y: 816, width: 560, height: 96, fill: '#FACC15', cornerRadius: 48 }),
          tx({ x: 260, y: 844, width: 560, height: 44, text: 'BELANJA SEKARANG →', fontFamily: 'Outfit', bold: true, fontSize: 32, fill: '#7F1D1D', align: 'center' }),
          tx({ x: 120, y: 962, width: 840, height: 36, text: '*Syarat & ketentuan berlaku · Stok terbatas', fontFamily: 'Inter', fontSize: 20, fill: '#FECACA', align: 'center' }),
        ],
      },
    ],
  },
  // 17 — Poster Lowongan Kerja ID
  {
    slug: 'poster-loker-hiring-id',
    name: 'Poster Lowongan Kerja / Hiring ID',
    category: 'social',
    width: 1080,
    height: 1350,
    accent: '#2563EB',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#0F172A' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 1080, height: 18, fill: '#2563EB' }),
          sh('rect', { x: 84, y: 92, width: 320, height: 50, fill: '#2563EB', cornerRadius: 25 }),
          tx({ x: 84, y: 104, width: 320, height: 30, text: 'WE ARE HIRING!', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 84, y: 180, width: 912, height: 220, text: 'Lowongan\nKerja Terbuka', fontFamily: 'Outfit', bold: true, fontSize: 88, lineHeight: 1.05, fill: '#FFFFFF', align: 'left' }),
          sh('rect', { x: 84, y: 444, width: 912, height: 164, fill: '#1E293B', cornerRadius: 24 }),
          tx({ x: 124, y: 478, width: 832, height: 42, text: '01 · Staff Finance & Accounting', fontFamily: 'Outfit', bold: true, fontSize: 32, fill: '#38BDF8', align: 'left' }),
          tx({ x: 124, y: 530, width: 832, height: 48, text: 'S1 Akuntansi · Pengalaman min. 2 tahun · Full-time Jakarta', fontFamily: 'Inter', fontSize: 23, fill: '#CBD5E1', align: 'left' }),
          sh('rect', { x: 84, y: 636, width: 912, height: 164, fill: '#1E293B', cornerRadius: 24 }),
          tx({ x: 124, y: 670, width: 832, height: 42, text: '02 · Graphic Designer & Content', fontFamily: 'Outfit', bold: true, fontSize: 32, fill: '#38BDF8', align: 'left' }),
          tx({ x: 124, y: 722, width: 832, height: 48, text: 'Kreatif, portofolio visual kuat · Hybrid / WFA fleksibel', fontFamily: 'Inter', fontSize: 23, fill: '#CBD5E1', align: 'left' }),
          sh('rect', { x: 84, y: 828, width: 912, height: 164, fill: '#1E293B', cornerRadius: 24 }),
          tx({ x: 124, y: 862, width: 832, height: 42, text: '03 · Account Executive B2B', fontFamily: 'Outfit', bold: true, fontSize: 32, fill: '#38BDF8', align: 'left' }),
          tx({ x: 124, y: 914, width: 832, height: 48, text: 'Komunikatif · Gaji pokok kompetitif + komisi menarik', fontFamily: 'Inter', fontSize: 23, fill: '#CBD5E1', align: 'left' }),
          sh('rect', { x: 84, y: 1080, width: 912, height: 140, fill: '#2563EB', cornerRadius: 28 }),
          tx({ x: 124, y: 1110, width: 832, height: 40, text: 'Kirim CV & Portofolio ke:', fontFamily: 'Inter', fontSize: 22, fill: '#DBEAFE', align: 'center' }),
          tx({ x: 124, y: 1154, width: 832, height: 48, text: 'karir@perusahaananda.co.id', fontFamily: 'Space Grotesk', bold: true, fontSize: 34, fill: '#FFFFFF', align: 'center' }),
        ],
      },
    ],
  },
  // 18 — Banner Marketplace Toko Online ID (16:9)
  {
    slug: 'banner-marketplace-toko-id',
    name: 'Banner Promo Toko Marketplace ID',
    category: 'social',
    width: 1920,
    height: 1080,
    accent: '#16A34A',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#052E16' },
        elements: [
          sh('ellipse', { x: 1260, y: -160, width: 860, height: 860, fill: '#22C55E', opacity: 0.24 }),
          sh('rect', { x: 112, y: 140, width: 420, height: 58, fill: '#22C55E', cornerRadius: 29 }),
          tx({ x: 112, y: 154, width: 420, height: 34, text: 'OFFICIAL STORE PROMO', fontFamily: 'DM Mono', bold: true, fontSize: 22, letterSpacing: 3, fill: '#052E16', align: 'center' }),
          tx({ x: 112, y: 244, width: 1080, height: 280, text: 'Diskon Gajian\nCashback Rp 100.000', fontFamily: 'Outfit', bold: true, fontSize: 96, lineHeight: 1.06, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 112, y: 564, width: 960, height: 96, text: 'Produk 100% Original · Garansi Resmi 1 Tahun · Pengiriman Instan Hari Ini', fontFamily: 'Inter', fontSize: 32, lineHeight: 1.4, fill: '#BBF7D0', align: 'left' }),
          sh('rect', { x: 112, y: 740, width: 480, height: 104, fill: '#FACC15', cornerRadius: 52 }),
          tx({ x: 112, y: 772, width: 480, height: 46, text: 'KLAIM VOUCHER →', fontFamily: 'Outfit', bold: true, fontSize: 34, fill: '#052E16', align: 'center' }),
          st('🛍️', { x: 1320, y: 260, width: 420, height: 420, fontSize: 310 }),
        ],
      },
    ],
  },

  // ═══════════════════════════════════════════════════════════
  // PACK 3 — 12 EXECUTIVE & STRATEGY PRESENTATION DECKS (16:9)
  // ═══════════════════════════════════════════════════════════
  buildDeck({
    slug: 'saas-product-roadmap-deck',
    name: 'Product Roadmap Deck (4 Slides)',
    bgDark: '#0F172A',
    bgLight: '#FFFFFF',
    cardLight: '#F8FAFC',
    accent: '#6366F1',
    accent2: '#22D3EE',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    eyebrow: 'PRODUCT STRATEGY · H2 2026',
    title: '2026 Product Roadmap & Architecture',
    subtitle: 'Shipping enterprise collaboration, AI workflows, and real-time analytics across web & mobile.',
    meta: 'Product & Engineering Leadership · Quarterly All-Hands',
    sectionTitle: 'Delivery Velocity & Adoption',
    kpis: [
      { value: '99.98%', label: 'Platform uptime across global edge nodes during peak launch traffic', delta: 'SLA MET' },
      { value: '4.2x', label: 'Increase in weekly active power users since v2.0 workspace rollout', delta: '+320%' },
      { value: '18 ms', label: 'Median p50 interaction latency across collaborative canvas sessions', delta: 'FAST' },
    ],
    pillars: [
      { num: 'Q2', title: 'Real-Time Multiplayer & Permissions', desc: 'Granular workspace roles, live cursors, and instant comment resolution.' },
      { num: 'Q3', title: 'Native Data Connectors & Automation', desc: 'Sync live spreadsheets, KPI dashboards, and bulk template fills.' },
      { num: 'Q4', title: 'Enterprise Security & Audit Controls', desc: 'SSO/SAML, custom brand governance, and export compliance trails.' },
    ],
    closingTitle: 'Ship Fast. Keep Craft High.',
    closingSub: 'Questions & RFC feedback open in #product-roadmap.',
  }),
  buildDeck({
    slug: 'quarterly-okr-review-deck',
    name: 'Quarterly OKR Review (3 Slides)',
    bgDark: '#1E293B',
    bgLight: '#F8FAFC',
    cardLight: '#FFFFFF',
    accent: '#0EA5E9',
    accent2: '#38BDF8',
    headingFont: 'Outfit',
    bodyFont: 'DM Sans',
    eyebrow: 'Q3 OKR REVIEW',
    title: 'Objectives & Key Results Scorecard',
    subtitle: 'Transparent scoring across revenue, customer retention, and engineering quality.',
    meta: 'Executive Leadership · Weekly Cadence',
    sectionTitle: 'Company-Wide Objective Progress',
    kpis: [
      { value: '0.86', label: 'Average company OKR score across 4 strategic themes (Green >= 0.70)', delta: 'ON TRACK' },
      { value: '$1.85M', label: 'Net new ARR closed in Q3, driven by mid-market expansion deals', delta: '+22% QoQ' },
      { value: '94%', label: 'Customer logo retention with NPS climbing to 64 across enterprise tier', delta: '+6 NPS' },
    ],
    pillars: [
      { num: 'O1', title: 'Accelerate Self-Serve Conversion', desc: 'Lift free-to-paid activation from 4.8% to 7.0% via guided onboarding templates.' },
      { num: 'O2', title: 'Double Enterprise Expansion', desc: 'Launch team brand kits and seat-based admin console.' },
      { num: 'O3', title: 'Zero P0 Reliability Incidents', desc: 'Automated canary rollouts and end-to-end synthetic monitoring.' },
    ],
  }),
  buildDeck({
    slug: 'brand-guidelines-mini-book',
    name: 'Brand Guidelines Deck (4 Slides)',
    bgDark: '#18181B',
    bgLight: '#FAFAFA',
    cardLight: '#F4F4F5',
    accent: '#E11D48',
    accent2: '#FB7185',
    headingFont: 'Montserrat',
    bodyFont: 'Inter',
    eyebrow: 'BRAND IDENTITY SYSTEM',
    title: 'Visual Identity & Voice Guidelines',
    subtitle: 'Our logo architecture, calibrated color system, typography hierarchy, and motion standards.',
    meta: 'Design Systems Team · Version 2.4 · Confidential',
    sectionTitle: 'Core Visual Pillars',
    kpis: [
      { value: '5 Colors', label: 'Calibrated primary, ink, canvas, and semantic accent palette passing WCAG AA', delta: 'AA+ SAFE' },
      { value: '2 Fonts', label: 'Montserrat display headings paired with Inter body copy for crisp legibility', delta: 'TYPE PAIR' },
      { value: '8 px', label: 'Base spacing grid governing margins, card padding, and typographic rhythm', delta: 'GRID' },
    ],
    pillars: [
      { num: '01', title: 'Logo Clear Space & Minimum Size', desc: 'Always keep clear space equal to the cap-height around all four sides.' },
      { num: '02', title: 'Photography & Art Direction', desc: 'Natural daylight, authentic human subjects, high clarity, zero stock clichés.' },
      { num: '03', title: 'Voice & Messaging Tone', desc: 'Direct, confident, helpful, and free of buzzwords across every touchpoint.' },
    ],
    closingTitle: 'Every Touchpoint Builds Trust',
    closingSub: 'Download logos, tokens, and deck templates from the Brand Kit panel.',
  }),
  buildDeck({
    slug: 'marketing-campaign-plan-deck',
    name: 'Marketing Campaign Plan (4 Slides)',
    bgDark: '#1E1B4B',
    bgLight: '#FFFFFF',
    cardLight: '#EEF2FF',
    accent: '#4F46E5',
    accent2: '#818CF8',
    headingFont: 'Poppins',
    bodyFont: 'Inter',
    eyebrow: 'GO-TO-MARKET · Q4 LAUNCH',
    title: 'Omnichannel Growth Campaign Plan',
    subtitle: 'Full-funnel creative strategy across paid social, creator partnerships, and lifecycle email.',
    meta: 'Growth Marketing · Budget Allocation & Channel Targets',
    sectionTitle: 'Projected Campaign Impact',
    kpis: [
      { value: '2.4M', label: 'Projected qualified impressions across Instagram, LinkedIn, and YouTube', delta: 'REACH' },
      { value: '4.6x', label: 'Blended return on ad spend (ROAS) target across retargeting & lookalikes', delta: 'TARGET' },
      { value: '8,500', label: 'Expected trial signups during the 21-day launch sprint window', delta: 'LEADS' },
    ],
    pillars: [
      { num: '01', title: 'Teaser & Waitlist Phase (Days 1–7)', desc: 'Creator sneak peeks, countdown stories, and early-access referral rewards.' },
      { num: '02', title: 'Launch Day Blitz (Days 8–14)', desc: 'Product demo video, carousel breakdowns, and live Q&A webinar.' },
      { num: '03', title: 'Social Proof & Conversion (Days 15–21)', desc: 'Customer case studies, comparison charts, and limited launch offer.' },
    ],
    closingTitle: 'Ready for Launch Day',
    closingSub: 'Creative assets locked · Tracking verified · Weekly optimization every Friday.',
  }),
  buildDeck({
    slug: 'sales-enablement-playbook',
    name: 'Sales Enablement Deck (3 Slides)',
    bgDark: '#0C4A6E',
    bgLight: '#F8FAFC',
    cardLight: '#FFFFFF',
    accent: '#0284C7',
    accent2: '#38BDF8',
    headingFont: 'Outfit',
    bodyFont: 'Inter',
    eyebrow: 'ENTERPRISE SALES PLAYBOOK',
    title: 'Closing Mid-Market Accounts Faster',
    subtitle: 'Discovery questions, ROI calculator framing, and objection handling for AEs.',
    meta: 'Revenue Enablement · 2026 Edition',
    sectionTitle: 'Why Buyers Choose Us',
    kpis: [
      { value: '62%', label: 'Average reduction in design production turnaround within 30 days', delta: 'SPEED' },
      { value: '3.8x', label: 'Documented first-year ROI for teams migrating from fragmented tools', delta: 'ROI' },
      { value: '14 Days', label: 'Typical onboarding time from kickoff to full team adoption', delta: 'FAST GO-LIVE' },
    ],
    pillars: [
      { num: '01', title: 'Quantify the Current Bottleneck', desc: 'Ask how many hours per week teams lose reformatting decks and fixing brand drift.' },
      { num: '02', title: 'Run a Live 5-Minute Custom Demo', desc: 'Load the prospect brand colors live and restyle a sample slide in 1 click.' },
      { num: '03', title: 'Propose a 30-Day Pilot', desc: 'Define 3 measurable success criteria with the champion before contract review.' },
    ],
  }),
  buildDeck({
    slug: 'annual-impact-report-deck',
    name: 'Annual Impact Report (4 Slides)',
    bgDark: '#064E3B',
    bgLight: '#F0FDF4',
    cardLight: '#FFFFFF',
    accent: '#059669',
    accent2: '#34D399',
    headingFont: 'Playfair Display',
    bodyFont: 'DM Sans',
    eyebrow: 'ANNUAL REPORT · 2026',
    title: 'Sustainability & Community Impact',
    subtitle: 'Measuring environmental stewardship, inclusive education, and transparent governance.',
    meta: 'Published Annually · Audited Impact Metrics',
    sectionTitle: '2026 Impact Highlights',
    kpis: [
      { value: '42,000', label: 'Students and creators trained through free digital design workshops', delta: '+65% YoY' },
      { value: '-38%', label: 'Reduction in operational carbon intensity across partner facilities', delta: 'VERIFIED' },
      { value: '100%', label: 'Renewable energy powering our core cloud and studio infrastructure', delta: 'CLEAN' },
    ],
    pillars: [
      { num: '01', title: 'Accessible Education Programs', desc: 'Partnering with 80+ universities and local communities across Southeast Asia.' },
      { num: '02', title: 'Responsible Supply Chain', desc: 'Supporting certified local vendors and recyclable packaging standards.' },
      { num: '03', title: 'Open Annual Transparency', desc: 'Publishing independently reviewed ESG data every December.' },
    ],
    closingTitle: 'Building a Resilient Future Together',
    closingSub: 'Full ESG appendix and methodology available at impact.org/2026.',
  }),
  buildDeck({
    slug: 'workshop-training-slides',
    name: 'Workshop & Training Deck (3 Slides)',
    bgDark: '#312E81',
    bgLight: '#FFFFFF',
    cardLight: '#F5F3FF',
    accent: '#7C3AED',
    accent2: '#A78BFA',
    headingFont: 'Poppins',
    bodyFont: 'Inter',
    eyebrow: 'HANDS-ON WORKSHOP',
    title: 'Visual Storytelling for Leaders',
    subtitle: 'Turn complex spreadsheets into clear, persuasive executive slides in 60 minutes.',
    meta: 'Facilitator Deck · Interactive Exercises Included',
    sectionTitle: 'Workshop Agenda & Outcomes',
    kpis: [
      { value: '60 Min', label: 'Structured into 3 focused sprints: framing, visual hierarchy, and live critique', delta: 'TIMED' },
      { value: '3 Labs', label: 'Practical redesign exercises using real financial & strategy slides', delta: 'HANDS-ON' },
      { value: '1 Kit', label: 'Take-home library of reusable executive templates and chart styles', delta: 'INCLUDED' },
    ],
    pillars: [
      { num: '01', title: 'One Message Per Slide', desc: 'Write the takeaway in the headline so executives grasp the point in 3 seconds.' },
      { num: '02', title: 'Chart Over Table When Showing Trend', desc: 'Highlight the single anomaly or milestone with accent color.' },
      { num: '03', title: 'Design With Breathing Room', desc: 'Protect generous margins and align every box to a strict grid.' },
    ],
  }),
  buildDeck({
    slug: 'competitive-landscape-deck',
    name: 'Competitive Analysis Deck (3 Slides)',
    bgDark: '#111827',
    bgLight: '#FFFFFF',
    cardLight: '#F1F5F9',
    accent: '#F59E0B',
    accent2: '#FBBF24',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    eyebrow: 'MARKET INTELLIGENCE',
    title: 'Competitive Landscape & Differentiation',
    subtitle: 'Mapping positioning, pricing tiers, and feature moats across top category players.',
    meta: 'Strategy Team · Q4 Market Scan',
    sectionTitle: 'Where We Win Unfairly',
    kpis: [
      { value: '3x', label: 'Faster multi-slide deck generation compared to legacy desktop tools', delta: 'ADVANTAGE' },
      { value: '$0', label: 'Paywall friction on core templates, brand kits, and print-ready exports', delta: 'OPEN' },
      { value: '98%', label: 'Compatibility with PowerPoint & PDF workflows across enterprise teams', delta: 'SEAMLESS' },
    ],
    pillars: [
      { num: '01', title: 'Local-First Speed & Data Privacy', desc: 'Deploy privately or in the cloud without locking sensitive financial decks.' },
      { num: '02', title: 'Built-In Presentation & Data Native Tools', desc: 'Dual-screen presenter, live charts, and spreadsheet paste in one workspace.' },
      { num: '03', title: 'AI + Human Craft Balance', desc: 'Editable vector layers instead of flat locked raster outputs.' },
    ],
  }),
  buildDeck({
    slug: 'agency-credentials-deck',
    name: 'Creative Agency Credentials (4 Slides)',
    bgDark: '#09090B',
    bgLight: '#FAFAFA',
    cardLight: '#F4F4F5',
    accent: '#EC4899',
    accent2: '#F472B6',
    headingFont: 'Outfit',
    bodyFont: 'Inter',
    eyebrow: 'STUDIO CREDENTIALS · 2026',
    title: 'We Design Brands People Remember',
    subtitle: 'Identity systems, digital products, and campaign worlds for ambitious teams.',
    meta: 'Jakarta · Singapore · Remote Worldwide',
    sectionTitle: 'Selected Studio Track Record',
    kpis: [
      { value: '140+', label: 'Brand launches & digital rebrands shipped across 12 countries', delta: 'SHIPPED' },
      { value: '19', label: 'International design awards in typography, packaging, and web craft', delta: 'AWARDED' },
      { value: '88%', label: 'Repeat client partnership rate spanning multi-year product evolutions', delta: 'TRUSTED' },
    ],
    pillars: [
      { num: '01', title: 'Brand Strategy & Visual Identity', desc: 'Positioning workshops, marks, typography, color tokens, and guidelines.' },
      { num: '02', title: 'Product & Marketing Websites', desc: 'High-converting landing systems engineered for speed and clarity.' },
      { num: '03', title: 'Motion & Campaign Assets', desc: 'Launch films, social carousels, and executive pitch decks.' },
    ],
    closingTitle: 'Let Us Build Your Next Chapter',
    closingSub: 'hello@atelierstudio.co · Available for Q1 2027 engagements.',
  }),
  buildDeck({
    slug: 'startup-demo-day-deck',
    name: 'Startup Demo Day Pitch (4 Slides)',
    bgDark: '#020617',
    bgLight: '#FFFFFF',
    cardLight: '#F8FAFC',
    accent: '#10B981',
    accent2: '#34D399',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    eyebrow: 'DEMO DAY · COHORT 2026',
    title: 'Automating Back-Office Finance in Real Time',
    subtitle: 'Instant reconciliation, cash-flow alerts, and board-ready reports for SMEs.',
    meta: 'Seed Round · $1.5M Target · Live Demo Ready',
    sectionTitle: 'Momentum Since Launch',
    kpis: [
      { value: '1,420', label: 'Active businesses reconciling invoices automatically every week', delta: '+31% MoM' },
      { value: '$84K', label: 'Monthly recurring revenue with 84% gross margin and organic referrals', delta: '$1M ARR' },
      { value: '12 hrs', label: 'Average bookkeeping time saved per business owner every month', delta: 'LOVED' },
    ],
    pillars: [
      { num: '01', title: '1-Click Bank & ERP Sync', desc: 'Connects to 15+ local banks and accounting ledgers in under two minutes.' },
      { num: '02', title: 'Anomaly & Cash Runway Alerts', desc: 'Flags overdue receivables and margin compression automatically.' },
      { num: '03', title: 'Board-Ready Export in Seconds', desc: 'Generates clean monthly PDF and presentation packs automatically.' },
    ],
    closingTitle: 'Join Our Seed Round',
    closingSub: 'founders@finpulse.app · Data room ready upon request.',
  }),
  buildDeck({
    slug: 'course-module-lesson-deck',
    name: 'Online Course Lesson Slides (3 Slides)',
    bgDark: '#1E293B',
    bgLight: '#FFFBEB',
    cardLight: '#FFFFFF',
    accent: '#D97706',
    accent2: '#FBBF24',
    headingFont: 'Poppins',
    bodyFont: 'Inter',
    eyebrow: 'MODULE 01 · LESSON 03',
    title: 'Mastering Color & Typography Hierarchy',
    subtitle: 'How contrast, scale, and spacing guide the reader eye automatically.',
    meta: 'Design Academy · Self-Paced Video Course',
    sectionTitle: 'Key Rules to Remember',
    kpis: [
      { value: '60-30-10', label: 'Classic color ratio: 60% neutral surface, 30% secondary, 10% accent', delta: 'RATIO' },
      { value: '4.5 : 1', label: 'Minimum WCAG AA text contrast ratio for crisp body readability', delta: 'CONTRAST' },
      { value: '2–3x', label: 'Recommended scale jump between display headline and body font size', delta: 'HIERARCHY' },
    ],
    pillars: [
      { num: '01', title: 'Anchor With One Focal Point', desc: 'Give every slide one clear hero element before adding supporting copy.' },
      { num: '02', title: 'Group Related Items Closely', desc: 'Use proximity instead of heavy boxes and borders to show structure.' },
      { num: '03', title: 'Practice Exercise', desc: 'Duplicate this slide and test 3 Styles presets to compare visual moods.' },
    ],
  }),
  buildDeck({
    slug: 'event-keynote-opener-deck',
    name: 'Conference Keynote Opener (3 Slides)',
    bgDark: '#0A0A0F',
    bgLight: '#FFFFFF',
    cardLight: '#F4F4F5',
    accent: '#02C0CC',
    accent2: '#7630D7',
    headingFont: 'Outfit',
    bodyFont: 'Inter',
    eyebrow: 'MAIN STAGE KEYNOTE · 2026',
    title: 'Designing the Next Decade of Work',
    subtitle: 'Where human taste meets intelligent creative tooling at scale.',
    meta: 'Annual Innovation Summit · Main Auditorium',
    sectionTitle: 'Three Shifts Shaping 2026',
    kpis: [
      { value: '74%', label: 'Of creative teams now co-design with AI-assisted layout systems', delta: 'SHIFT 01' },
      { value: '5x', label: 'Growth in visual communication decks inside non-design departments', delta: 'SHIFT 02' },
      { value: '100%', label: 'Premium placed on original taste, clarity, and verified data storytelling', delta: 'SHIFT 03' },
    ],
    pillars: [
      { num: '01', title: 'Tools Remove Drudgery, Not Taste', desc: 'Speed matters only when visual craft and strategic clarity stay high.' },
      { num: '02', title: 'Live Data Beats Static Screenshots', desc: 'Connected charts and tables keep decisions grounded in truth.' },
      { num: '03', title: 'Open Ecosystems Win', desc: 'Interoperable formats let teams move freely between web, print, and stage.' },
    ],
  }),

  // ═══════════════════════════════════════════════════════════
  // PACK 4 — 10 REELS/SHORTS (9:16), LINKEDIN & PODCAST COVERS
  // ═══════════════════════════════════════════════════════════
  buildVertical9x16({
    slug: 'reels-product-drop-9x16',
    name: 'Reels / Shorts Product Drop (9:16)',
    bg: '#09090B',
    accent: '#02C0CC',
    ink: '#FFFFFF',
    pill: 'NEW DROP · 2026',
    title: 'Meet Your New Everyday Essential',
    sub: 'Minimal silhouette, engineered for all-day comfort. Limited first batch.',
    cta: 'Shop Collection →',
    emoji: '✨',
    font: 'Outfit',
  }),
  buildVertical9x16({
    slug: 'shorts-tech-tips-9x16',
    name: 'YouTube Shorts Tech Tip (9:16)',
    bg: '#0F172A',
    accent: '#7630D7',
    ink: '#FFFFFF',
    pill: '60-SEC TUTORIAL',
    title: '3 Shortcuts That Save Hours Every Week',
    sub: 'Stop clicking menus one by one. Master quick commands in 60 seconds.',
    cta: 'Watch Full Guide',
    emoji: '⚡',
    font: 'Space Grotesk',
  }),
  buildVertical9x16({
    slug: 'story-flash-offer-9x16',
    name: 'Instagram Story Flash Offer (9:16)',
    bg: '#FFF1F2',
    accent: '#E11D48',
    ink: '#18181B',
    pill: '24-HOUR OFFER',
    title: 'Weekend Flash Sale — 40% Off',
    sub: 'Use code WEEKEND40 at checkout before midnight Sunday.',
    cta: 'Claim Discount',
    emoji: '🔥',
    font: 'Poppins',
  }),
  buildVertical9x16({
    slug: 'story-event-countdown-9x16',
    name: 'Event Countdown Story (Smart Fields)',
    bg: '#1E1B4B',
    accent: '#F59E0B',
    ink: '#FFFFFF',
    pill: 'LIVE WEBINAR',
    title: '{{event_title}}',
    sub: '{{event_date}} · Free registration for the first 200 attendees.',
    cta: 'Register Free Now',
    emoji: '🎙️',
    font: 'Outfit',
    fields: [
      { key: 'event_title', label: 'Event Title', example: 'Design Systems Live 2026' },
      { key: 'event_date', label: 'Date & Time', example: 'Friday, 19:00 WIB' },
    ],
  }),
  buildVertical9x16({
    slug: 'story-testimonial-quote-9x16',
    name: 'Client Review Story (Smart Fields)',
    bg: '#F8FAFC',
    accent: '#0F766E',
    ink: '#0F172A',
    pill: 'CLIENT LOVE · 5.0★',
    title: '“{{quote}}”',
    sub: '— {{client_name}}, Verified Customer',
    cta: 'Read More Stories',
    emoji: '💬',
    font: 'Playfair Display',
    fields: [
      { key: 'quote', label: 'Customer Quote', example: 'Cut our weekly deck prep time from 6 hours to 20 minutes.' },
      { key: 'client_name', label: 'Customer Name', example: 'Rina Kusuma, Head of Finance' },
    ],
  }),
  buildVertical9x16({
    slug: 'tiktok-cover-tutorial-9x16',
    name: 'TikTok Cover Tutorial Bold (9:16)',
    bg: '#111827',
    accent: '#10B981',
    ink: '#FFFFFF',
    pill: 'STEP-BY-STEP',
    title: 'How to Build a Clean Pitch Deck',
    sub: 'Layout formula, color balance, and live charts explained simply.',
    cta: 'Save for Later',
    emoji: '📊',
    font: 'Montserrat',
  }),
  // LinkedIn Banner — Executive
  {
    slug: 'linkedin-banner-executive',
    name: 'LinkedIn Banner — Executive Leader',
    category: 'social',
    width: 1584,
    height: 396,
    accent: '#02C0CC',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#0B132B' },
        elements: [
          sh('ellipse', { x: 1180, y: -180, width: 560, height: 560, fill: '#02C0CC', opacity: 0.2 }),
          sh('rect', { x: 460, y: 88, width: 8, height: 220, fill: '#02C0CC', cornerRadius: 4 }),
          tx({ x: 500, y: 92, width: 960, height: 76, text: 'Helping Teams Turn Strategy Into Numbers', fontFamily: 'Outfit', bold: true, fontSize: 48, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 500, y: 178, width: 920, height: 48, text: 'Finance Advisory · Business Transformation · Keynote Speaker', fontFamily: 'Inter', fontSize: 24, fill: '#CBD5E1', align: 'left' }),
          sh('rect', { x: 500, y: 252, width: 290, height: 48, fill: '#02C0CC', cornerRadius: 24 }),
          tx({ x: 500, y: 263, width: 290, height: 30, text: 'yourwebsite.com', fontFamily: 'DM Mono', bold: true, fontSize: 18, fill: '#0B132B', align: 'center' }),
        ],
      },
    ],
  },
  // LinkedIn Banner — Creator / Designer
  {
    slug: 'linkedin-banner-creator',
    name: 'LinkedIn Banner — Product & Design',
    category: 'social',
    width: 1584,
    height: 396,
    accent: '#7630D7',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#FAF5FF' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 1584, height: 14, fill: '#7630D7' }),
          sh('ellipse', { x: 1220, y: -120, width: 480, height: 480, fill: '#7630D7', opacity: 0.12 }),
          tx({ x: 460, y: 78, width: 900, height: 34, text: 'PRODUCT DESIGN · BRAND SYSTEMS · MOTION', fontFamily: 'DM Mono', bold: true, fontSize: 18, letterSpacing: 4, fill: '#7630D7', align: 'left' }),
          tx({ x: 460, y: 124, width: 1020, height: 84, text: 'Crafting Clear, Human Software', fontFamily: 'Space Grotesk', bold: true, fontSize: 58, fill: '#0F172A', align: 'left' }),
          tx({ x: 460, y: 224, width: 960, height: 44, text: 'Open for advisory & design systems consulting · hello@studio.co', fontFamily: 'Inter', fontSize: 24, fill: '#475569', align: 'left' }),
        ],
      },
    ],
  },
  // Podcast Cover — Business
  {
    slug: 'podcast-cover-business',
    name: 'Podcast Cover — Business Insights',
    category: 'social',
    width: 1400,
    height: 1400,
    accent: '#F59E0B',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#0F172A' },
        elements: [
          sh('ellipse', { x: 820, y: -160, width: 780, height: 780, fill: '#F59E0B', opacity: 0.22 }),
          sh('rect', { x: 112, y: 112, width: 380, height: 58, fill: '#F59E0B', cornerRadius: 29 }),
          tx({ x: 112, y: 126, width: 380, height: 34, text: 'WEEKLY PODCAST', fontFamily: 'DM Mono', bold: true, fontSize: 24, letterSpacing: 4, fill: '#0F172A', align: 'center' }),
          tx({ x: 112, y: 250, width: 1176, height: 420, text: 'THE\nFOUNDER\nLEDGER', fontFamily: 'Bebas Neue', bold: true, fontSize: 196, lineHeight: 0.94, fill: '#FFFFFF', align: 'left' }),
          ln({ x: 112, y: 740, width: 220, height: 0, stroke: '#F59E0B', strokeWidth: 8 }),
          tx({ x: 112, y: 790, width: 960, height: 140, text: 'Candid conversations on profit, scaling teams, and enduring strategy.', fontFamily: 'Inter', fontSize: 38, lineHeight: 1.4, fill: '#CBD5E1', align: 'left' }),
          tx({ x: 112, y: 1210, width: 900, height: 48, text: 'HOSTED BY DANA & RAKA · NEW EPISODES TUESDAYS', fontFamily: 'DM Mono', bold: true, fontSize: 24, letterSpacing: 2, fill: '#FDE68A', align: 'left' }),
          st('🎙️', { x: 960, y: 920, width: 320, height: 320, fontSize: 240 }),
        ],
      },
    ],
  },
  // Podcast Cover — Midnight Tech
  {
    slug: 'podcast-cover-midnight',
    name: 'Podcast Cover — Creative & Tech',
    category: 'social',
    width: 1400,
    height: 1400,
    accent: '#02C0CC',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#111116' },
        elements: [
          sh('ellipse', { x: 260, y: 260, width: 880, height: 880, fill: '#7630D7', opacity: 0.22 }),
          sh('ellipse', { x: 360, y: 360, width: 680, height: 680, fill: 'transparent', stroke: '#02C0CC', strokeWidth: 6 }),
          tx({ x: 140, y: 210, width: 1120, height: 44, text: 'SEASON 04 · AUDIO SHOW', fontFamily: 'DM Mono', bold: true, fontSize: 26, letterSpacing: 6, fill: '#02C0CC', align: 'center' }),
          tx({ x: 140, y: 470, width: 1120, height: 320, text: 'SIGNAL\n& CRAFT', fontFamily: 'Space Grotesk', bold: true, fontSize: 158, lineHeight: 0.98, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 200, y: 860, width: 1000, height: 100, text: 'Inside the minds of builders, designers & founders', fontFamily: 'Inter', fontSize: 36, fill: '#CBD5E1', align: 'center' }),
          sh('rect', { x: 460, y: 1120, width: 480, height: 84, fill: '#02C0CC', cornerRadius: 42 }),
          tx({ x: 460, y: 1146, width: 480, height: 42, text: 'LISTEN ON SPOTIFY', fontFamily: 'Outfit', bold: true, fontSize: 28, letterSpacing: 2, fill: '#111116', align: 'center' }),
        ],
      },
    ],
  },

  // ═══════════════════════════════════════════════════════════
  // PACK 5 — 14 PRINT, E-BOOK, RESUME, INFOGRAPHIC & EVENTS
  // ═══════════════════════════════════════════════════════════
  // E-Book Cover — Finance
  {
    slug: 'ebook-cover-finance-pro',
    name: 'E-Book Cover — Business & Finance',
    category: 'document',
    width: 1600,
    height: 2560,
    accent: '#0EA5E9',
    badge: 'premium',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#0B132B' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 44, height: 2560, fill: '#0EA5E9' }),
          sh('ellipse', { x: 760, y: 1120, width: 1100, height: 1100, fill: '#0EA5E9', opacity: 0.18 }),
          tx({ x: 140, y: 200, width: 1320, height: 50, text: 'EXECUTIVE PLAYBOOK · 2026 EDITION', fontFamily: 'DM Mono', bold: true, fontSize: 30, letterSpacing: 6, fill: '#38BDF8', align: 'left' }),
          tx({ x: 140, y: 340, width: 1320, height: 580, text: 'THE\nMODERN\nCFO\nHANDBOOK', fontFamily: 'Outfit', bold: true, fontSize: 164, lineHeight: 0.98, fill: '#FFFFFF', align: 'left' }),
          ln({ x: 140, y: 1020, width: 260, height: 0, stroke: '#38BDF8', strokeWidth: 10 }),
          tx({ x: 140, y: 1090, width: 1220, height: 220, text: 'Cash-flow discipline, margin intelligence, and boardroom storytelling for fast-growing companies.', fontFamily: 'Inter', fontSize: 44, lineHeight: 1.45, fill: '#CBD5E1', align: 'left' }),
          sh('rect', { x: 140, y: 2040, width: 1320, height: 320, fill: '#1E293B', cornerRadius: 36 }),
          tx({ x: 200, y: 2110, width: 1200, height: 52, text: 'WRITTEN BY', fontFamily: 'DM Mono', bold: true, fontSize: 26, letterSpacing: 4, fill: '#38BDF8', align: 'left' }),
          tx({ x: 200, y: 2180, width: 1200, height: 96, text: 'Dr. Armand Kusuma', fontFamily: 'Playfair Display', bold: true, fontSize: 68, fill: '#FFFFFF', align: 'left' }),
        ],
      },
    ],
  },
  // E-Book Cover — Design System
  {
    slug: 'ebook-cover-design-system',
    name: 'E-Book Cover — Creative & Design',
    category: 'document',
    width: 1600,
    height: 2560,
    accent: '#7630D7',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#FAF5FF' },
        elements: [
          sh('rect', { x: 120, y: 120, width: 1360, height: 2320, fill: 'transparent', stroke: '#7630D7', strokeWidth: 6, cornerRadius: 36 }),
          sh('rect', { x: 220, y: 240, width: 420, height: 68, fill: '#7630D7', cornerRadius: 34 }),
          tx({ x: 220, y: 256, width: 420, height: 40, text: 'PRACTICAL GUIDE', fontFamily: 'DM Mono', bold: true, fontSize: 26, letterSpacing: 4, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 220, y: 400, width: 1160, height: 480, text: 'Designing\nSystems That\nScale', fontFamily: 'Space Grotesk', bold: true, fontSize: 150, lineHeight: 1.02, fill: '#0F172A', align: 'left' }),
          sh('rect', { x: 220, y: 1020, width: 540, height: 540, fill: '#7630D7', cornerRadius: 48 }),
          sh('ellipse', { x: 820, y: 1020, width: 540, height: 540, fill: '#02C0CC' }),
          tx({ x: 220, y: 1700, width: 1160, height: 180, text: 'Tokens, grids, accessible palettes, and component craft for modern digital teams.', fontFamily: 'Inter', fontSize: 42, lineHeight: 1.45, fill: '#475569', align: 'left' }),
          tx({ x: 220, y: 2240, width: 1160, height: 64, text: 'CLARA CHEN · NAIXTE PRESS', fontFamily: 'DM Mono', bold: true, fontSize: 30, letterSpacing: 4, fill: '#7630D7', align: 'left' }),
        ],
      },
    ],
  },
  // Resume — Software Engineer
  {
    slug: 'resume-tech-engineer',
    name: 'Resume / CV — Software Engineer',
    category: 'document',
    width: 1240,
    height: 1754,
    accent: '#2563EB',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#FFFFFF' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 390, height: 1754, fill: '#0F172A' }),
          tx({ x: 48, y: 96, width: 294, height: 130, text: 'RAKA\nPRATAMA', fontFamily: 'Outfit', bold: true, fontSize: 54, lineHeight: 1.04, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 48, y: 244, width: 294, height: 48, text: 'Senior Full-Stack Engineer', fontFamily: 'DM Mono', bold: true, fontSize: 20, fill: '#38BDF8', align: 'left' }),
          ln({ x: 48, y: 320, width: 294, height: 0, stroke: '#334155', strokeWidth: 2 }),
          tx({ x: 48, y: 360, width: 294, height: 34, text: 'CONTACT', fontFamily: 'DM Mono', bold: true, fontSize: 18, letterSpacing: 3, fill: '#38BDF8', align: 'left' }),
          tx({ x: 48, y: 408, width: 294, height: 170, text: 'raka@devmail.io\n+62 812 9900 1122\nJakarta, Indonesia\ngithub.com/rakapratama', fontFamily: 'Inter', fontSize: 20, lineHeight: 1.65, fill: '#CBD5E1', align: 'left' }),
          tx({ x: 48, y: 630, width: 294, height: 34, text: 'CORE STACK', fontFamily: 'DM Mono', bold: true, fontSize: 18, letterSpacing: 3, fill: '#38BDF8', align: 'left' }),
          tx({ x: 48, y: 678, width: 294, height: 340, text: '• TypeScript / Next.js\n• React & Node.js\n• PostgreSQL & Prisma\n• Redis & Docker\n• System Architecture\n• CI/CD & Testing', fontFamily: 'Inter', fontSize: 21, lineHeight: 1.75, fill: '#E2E8F0', align: 'left' }),
          tx({ x: 454, y: 96, width: 720, height: 36, text: 'PROFILE', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#2563EB', align: 'left' }),
          tx({ x: 454, y: 146, width: 720, height: 160, text: 'Product-minded engineer with 7+ years shipping high-throughput web apps, collaborative canvas tools, and reliable cloud APIs.', fontFamily: 'Inter', fontSize: 23, lineHeight: 1.55, fill: '#334155', align: 'left' }),
          ln({ x: 454, y: 336, width: 720, height: 0, stroke: '#E2E8F0', strokeWidth: 2 }),
          tx({ x: 454, y: 376, width: 720, height: 36, text: 'EXPERIENCE', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#2563EB', align: 'left' }),
          tx({ x: 454, y: 432, width: 720, height: 42, text: 'Lead Engineer · CloudCraft Studio', fontFamily: 'Outfit', bold: true, fontSize: 30, fill: '#0F172A', align: 'left' }),
          tx({ x: 454, y: 478, width: 720, height: 34, text: '2023 – Present · Jakarta', fontFamily: 'DM Mono', fontSize: 19, fill: '#64748B', align: 'left' }),
          tx({ x: 454, y: 526, width: 720, height: 220, text: '• Architected real-time editor serving 50K monthly active users.\n• Cut API p95 latency by 64% through query pooling & caching.\n• Mentored 6 engineers and introduced automated visual QA.', fontFamily: 'Inter', fontSize: 22, lineHeight: 1.6, fill: '#334155', align: 'left' }),
          tx({ x: 454, y: 800, width: 720, height: 42, text: 'Software Engineer · FinScale Indonesia', fontFamily: 'Outfit', bold: true, fontSize: 30, fill: '#0F172A', align: 'left' }),
          tx({ x: 454, y: 846, width: 720, height: 34, text: '2020 – 2023 · Jakarta', fontFamily: 'DM Mono', fontSize: 19, fill: '#64748B', align: 'left' }),
          tx({ x: 454, y: 894, width: 720, height: 220, text: '• Built automated invoicing and reconciliation engine handling Rp 120 M/month.\n• Designed modular React component library adopted by 4 squads.', fontFamily: 'Inter', fontSize: 22, lineHeight: 1.6, fill: '#334155', align: 'left' }),
          ln({ x: 454, y: 1180, width: 720, height: 0, stroke: '#E2E8F0', strokeWidth: 2 }),
          tx({ x: 454, y: 1220, width: 720, height: 36, text: 'EDUCATION', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#2563EB', align: 'left' }),
          tx({ x: 454, y: 1272, width: 720, height: 42, text: 'B.Sc. Computer Science · Institut Teknologi Bandung', fontFamily: 'Outfit', bold: true, fontSize: 28, fill: '#0F172A', align: 'left' }),
          tx({ x: 454, y: 1320, width: 720, height: 34, text: '2015 – 2019 · GPA 3.82 / 4.00', fontFamily: 'Inter', fontSize: 21, fill: '#64748B', align: 'left' }),
        ],
      },
    ],
  },
  // Resume — Creative Director
  {
    slug: 'resume-creative-director',
    name: 'Resume / CV — Creative Editorial',
    category: 'document',
    width: 1240,
    height: 1754,
    accent: '#B45309',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#FAF8F5' },
        elements: [
          tx({ x: 96, y: 96, width: 1048, height: 104, text: 'ALYA MAHENDRA', fontFamily: 'Playfair Display', bold: true, fontSize: 82, fill: '#1C1917', align: 'left' }),
          tx({ x: 96, y: 204, width: 1048, height: 42, text: 'CREATIVE DIRECTOR · BRAND & EDITORIAL DESIGN · ALYA@ATELIER.ID', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#B45309', align: 'left' }),
          ln({ x: 96, y: 274, width: 1048, height: 0, stroke: '#1C1917', strokeWidth: 3 }),
          tx({ x: 96, y: 320, width: 1048, height: 120, text: 'Multidisciplinary design director crafting cohesive visual identities, flagship campaigns, and editorial publications for regional lifestyle & tech brands.', fontFamily: 'Inter', fontSize: 25, lineHeight: 1.55, fill: '#44403C', align: 'left' }),
          tx({ x: 96, y: 496, width: 660, height: 36, text: 'SELECTED EXPERIENCE', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#B45309', align: 'left' }),
          tx({ x: 96, y: 552, width: 660, height: 42, text: 'Creative Director · Studio Karsa', fontFamily: 'Playfair Display', bold: true, fontSize: 32, fill: '#1C1917', align: 'left' }),
          tx({ x: 96, y: 600, width: 660, height: 180, text: '2022 – Present · Led 12 designers across 35+ brand launches, increasing studio retainer retention to 91%.', fontFamily: 'Inter', fontSize: 22, lineHeight: 1.55, fill: '#57534E', align: 'left' }),
          tx({ x: 96, y: 816, width: 660, height: 42, text: 'Senior Brand Designer · Forma Collective', fontFamily: 'Playfair Display', bold: true, fontSize: 32, fill: '#1C1917', align: 'left' }),
          tx({ x: 96, y: 864, width: 660, height: 180, text: '2019 – 2022 · Directed packaging, typography systems, and annual exhibition art direction.', fontFamily: 'Inter', fontSize: 22, lineHeight: 1.55, fill: '#57534E', align: 'left' }),
          sh('rect', { x: 816, y: 496, width: 328, height: 760, fill: '#F3EDE4', cornerRadius: 24 }),
          tx({ x: 852, y: 536, width: 256, height: 36, text: 'EXPERTISE', fontFamily: 'DM Mono', bold: true, fontSize: 18, letterSpacing: 3, fill: '#B45309', align: 'left' }),
          tx({ x: 852, y: 586, width: 256, height: 360, text: 'Brand Strategy\nArt Direction\nTypography Systems\nEditorial Layout\nMotion Direction\nTeam Leadership', fontFamily: 'Inter', fontSize: 22, lineHeight: 1.9, fill: '#1C1917', align: 'left' }),
          tx({ x: 852, y: 980, width: 256, height: 36, text: 'AWARDS', fontFamily: 'DM Mono', bold: true, fontSize: 18, letterSpacing: 3, fill: '#B45309', align: 'left' }),
          tx({ x: 852, y: 1030, width: 256, height: 180, text: 'ASEAN Design Prize 2025\nGood Design Award 2024', fontFamily: 'Inter', fontSize: 21, lineHeight: 1.65, fill: '#44403C', align: 'left' }),
        ],
      },
    ],
  },
  // Infographic — Vertical Process Timeline
  {
    slug: 'infographic-process-timeline',
    name: 'Infographic — 4-Step Process Timeline',
    category: 'document',
    width: 1000,
    height: 1800,
    accent: '#02C0CC',
    badge: 'premium',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#0F172A' },
        elements: [
          tx({ x: 80, y: 80, width: 840, height: 36, text: 'VISUAL PROCESS INFOGRAPHIC', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 4, fill: '#02C0CC', align: 'center' }),
          tx({ x: 80, y: 132, width: 840, height: 140, text: 'From Idea to Launch\nin 4 Focused Sprints', fontFamily: 'Outfit', bold: true, fontSize: 64, lineHeight: 1.08, fill: '#FFFFFF', align: 'center' }),
          ln({ x: 164, y: 360, width: 0, height: 1220, stroke: '#334155', strokeWidth: 6 }),
          ...[
            { n: '01', t: 'Discover & Frame', d: 'Interview 10 core users, map friction points, and define one measurable goal.', c: '#02C0CC' },
            { n: '02', t: 'Prototype Fast', d: 'Turn flows into clickable visual screens and test assumptions before writing code.', c: '#7630D7' },
            { n: '03', t: 'Build & Polish', d: 'Ship clean architecture with responsive states, accessibility, and automated tests.', c: '#10B981' },
            { n: '04', t: 'Launch & Iterate', d: 'Measure real adoption metrics and refine based on live customer behavior.', c: '#F59E0B' },
          ].flatMap((s, i) => {
            const y = 340 + i * 320
            return [
              sh('ellipse', { x: 112, y: y + 40, width: 104, height: 104, fill: s.c }),
              tx({ x: 112, y: y + 66, width: 104, height: 52, text: s.n, fontFamily: 'Space Grotesk', bold: true, fontSize: 38, fill: '#FFFFFF', align: 'center' }),
              sh('rect', { x: 260, y, width: 660, height: 244, fill: '#1E293B', cornerRadius: 28 }),
              tx({ x: 300, y: y + 36, width: 580, height: 48, text: s.t, fontFamily: 'Outfit', bold: true, fontSize: 38, fill: '#FFFFFF', align: 'left' }),
              tx({ x: 300, y: y + 100, width: 580, height: 112, text: s.d, fontFamily: 'Inter', fontSize: 25, lineHeight: 1.5, fill: '#CBD5E1', align: 'left' }),
            ]
          }),
          tx({ x: 80, y: 1680, width: 840, height: 36, text: 'NAIXTE INFOGRAPHIC SERIES · 2026', fontFamily: 'DM Mono', fontSize: 18, letterSpacing: 3, fill: '#64748B', align: 'center' }),
        ],
      },
    ],
  },
  // Infographic — Comparison VS
  {
    slug: 'infographic-comparison-vs',
    name: 'Infographic — Side-by-Side Comparison',
    category: 'document',
    width: 1080,
    height: 1600,
    accent: '#6366F1',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#F8FAFC' },
        elements: [
          tx({ x: 80, y: 80, width: 920, height: 40, text: 'COMPARISON GUIDE', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 4, fill: '#6366F1', align: 'center' }),
          tx({ x: 80, y: 132, width: 920, height: 110, text: 'Traditional vs Modern Workflow', fontFamily: 'Outfit', bold: true, fontSize: 60, fill: '#0F172A', align: 'center' }),
          sh('rect', { x: 64, y: 296, width: 452, height: 1140, fill: '#FFFFFF', cornerRadius: 32, stroke: '#E2E8F0', strokeWidth: 2 }),
          sh('rect', { x: 64, y: 296, width: 452, height: 110, fill: '#475569', cornerRadius: 28 }),
          tx({ x: 84, y: 328, width: 412, height: 46, text: 'OLD WAY', fontFamily: 'Space Grotesk', bold: true, fontSize: 34, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 104, y: 460, width: 372, height: 880, text: '✗ Manual slide formatting\n\n✗ Scattered static files\n\n✗ Inconsistent brand colors\n\n✗ Slow export revisions\n\n✗ Siloed feedback threads', fontFamily: 'Inter', fontSize: 26, lineHeight: 1.55, fill: '#475569', align: 'left' }),
          sh('rect', { x: 564, y: 296, width: 452, height: 1140, fill: '#0F172A', cornerRadius: 32 }),
          sh('rect', { x: 564, y: 296, width: 452, height: 110, fill: '#6366F1', cornerRadius: 28 }),
          tx({ x: 584, y: 328, width: 412, height: 46, text: 'MODERN WAY', fontFamily: 'Space Grotesk', bold: true, fontSize: 34, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 604, y: 460, width: 372, height: 880, text: '✓ 1-click deck restyling\n\n✓ Live data & CSV paste\n\n✓ Locked team Brand Kits\n\n✓ Print PDF & SVG ready\n\n✓ Real-time comments', fontFamily: 'Inter', bold: true, fontSize: 26, lineHeight: 1.55, fill: '#E0E7FF', align: 'left' }),
        ],
      },
    ],
  },
  // Newsletter Header Digest
  {
    slug: 'newsletter-header-digest',
    name: 'Email Newsletter Header Banner',
    category: 'document',
    width: 1200,
    height: 630,
    accent: '#0F766E',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#042F2E' },
        elements: [
          sh('ellipse', { x: 820, y: -140, width: 560, height: 560, fill: '#14B8A6', opacity: 0.22 }),
          tx({ x: 84, y: 88, width: 760, height: 36, text: 'ISSUE #48 · WEEKLY EXECUTIVE BRIEFING', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 3, fill: '#5EEAD4', align: 'left' }),
          tx({ x: 84, y: 156, width: 960, height: 220, text: 'Signals, Metrics &\nDesign Craft Weekly', fontFamily: 'Playfair Display', bold: true, fontSize: 78, lineHeight: 1.08, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 84, y: 420, width: 920, height: 54, text: 'Read in 4 minutes every Monday morning · 28,000+ subscribers', fontFamily: 'Inter', fontSize: 26, fill: '#CCFBF1', align: 'left' }),
        ],
      },
    ],
  },
  // Real Estate Property Flyer
  {
    slug: 'real-estate-property-flyer',
    name: 'Real Estate Property Listing Flyer',
    category: 'print',
    width: 1240,
    height: 1754,
    accent: '#0F766E',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#FFFFFF' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 1240, height: 820, fill: '#0F172A' }),
          sh('rect', { x: 80, y: 80, width: 320, height: 56, fill: '#0F766E', cornerRadius: 28 }),
          tx({ x: 80, y: 94, width: 320, height: 34, text: 'FOR SALE · EXCLUSIVE', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 2, fill: '#FFFFFF', align: 'center' }),
          st('🏡', { x: 460, y: 220, width: 320, height: 320, fontSize: 240 }),
          tx({ x: 80, y: 630, width: 1080, height: 110, text: 'Modern Tropical Residence', fontFamily: 'Playfair Display', bold: true, fontSize: 74, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 80, y: 880, width: 680, height: 48, text: 'Kemang Selatan, Jakarta Selatan', fontFamily: 'Inter', bold: true, fontSize: 30, fill: '#475569', align: 'left' }),
          tx({ x: 760, y: 870, width: 400, height: 64, text: 'Rp 6,8 M', fontFamily: 'Space Grotesk', bold: true, fontSize: 54, fill: '#0F766E', align: 'right' }),
          ln({ x: 80, y: 970, width: 1080, height: 0, stroke: '#E2E8F0', strokeWidth: 2 }),
          sh('rect', { x: 80, y: 1020, width: 332, height: 170, fill: '#F8FAFC', cornerRadius: 20 }),
          tx({ x: 80, y: 1054, width: 332, height: 56, text: '4 KT', fontFamily: 'Outfit', bold: true, fontSize: 44, fill: '#0F172A', align: 'center' }),
          tx({ x: 80, y: 1120, width: 332, height: 36, text: 'Kamar Tidur Utama', fontFamily: 'Inter', fontSize: 20, fill: '#64748B', align: 'center' }),
          sh('rect', { x: 454, y: 1020, width: 332, height: 170, fill: '#F8FAFC', cornerRadius: 20 }),
          tx({ x: 454, y: 1054, width: 332, height: 56, text: '320 m²', fontFamily: 'Outfit', bold: true, fontSize: 44, fill: '#0F172A', align: 'center' }),
          tx({ x: 454, y: 1120, width: 332, height: 36, text: 'Luas Bangunan', fontFamily: 'Inter', fontSize: 20, fill: '#64748B', align: 'center' }),
          sh('rect', { x: 828, y: 1020, width: 332, height: 170, fill: '#F8FAFC', cornerRadius: 20 }),
          tx({ x: 828, y: 1054, width: 332, height: 56, text: 'SHM', fontFamily: 'Outfit', bold: true, fontSize: 44, fill: '#0F766E', align: 'center' }),
          tx({ x: 828, y: 1120, width: 332, height: 36, text: 'Sertifikat Hak Milik', fontFamily: 'Inter', fontSize: 20, fill: '#64748B', align: 'center' }),
          tx({ x: 80, y: 1260, width: 1080, height: 180, text: 'Dilengkapi kolam renang privat, carport 2 mobil, smart home lock, dan akses 10 menit menuju kawasan bisnis SCBD.', fontFamily: 'Inter', fontSize: 26, lineHeight: 1.55, fill: '#334155', align: 'left' }),
          sh('rect', { x: 80, y: 1520, width: 1080, height: 140, fill: '#0F172A', cornerRadius: 24 }),
          tx({ x: 120, y: 1564, width: 1000, height: 52, text: 'Jadwalkan Private Viewing · WA 0811-2233-9900', fontFamily: 'Outfit', bold: true, fontSize: 32, fill: '#FFFFFF', align: 'center' }),
        ],
      },
    ],
  },
  // Gym & Fitness Promo Poster
  {
    slug: 'gym-fitness-promo-poster',
    name: 'Fitness & Gym Membership Poster',
    category: 'print',
    width: 1240,
    height: 1754,
    accent: '#84CC16',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#0A0A0A' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 1240, height: 24, fill: '#84CC16' }),
          sh('ellipse', { x: 640, y: 420, width: 820, height: 820, fill: '#84CC16', opacity: 0.16 }),
          tx({ x: 96, y: 120, width: 1048, height: 48, text: 'APEX PERFORMANCE CLUB', fontFamily: 'DM Mono', bold: true, fontSize: 26, letterSpacing: 6, fill: '#84CC16', align: 'left' }),
          tx({ x: 96, y: 210, width: 1048, height: 420, text: 'TRAIN\nSTRONGER\nEVERY DAY', fontFamily: 'Bebas Neue', bold: true, fontSize: 184, lineHeight: 0.92, fill: '#FFFFFF', align: 'left' }),
          sh('rect', { x: 96, y: 740, width: 1048, height: 340, fill: '#171717', cornerRadius: 32, stroke: '#84CC16', strokeWidth: 3 }),
          tx({ x: 144, y: 788, width: 952, height: 44, text: 'PROMO MEMBER BARU · ALL ACCESS', fontFamily: 'Space Grotesk', bold: true, fontSize: 28, fill: '#BEF264', align: 'left' }),
          tx({ x: 144, y: 850, width: 952, height: 112, text: 'Rp 399.000 / Bulan', fontFamily: 'Outfit', bold: true, fontSize: 82, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 144, y: 976, width: 952, height: 56, text: 'Gratis 2 Sesi Personal Trainer + InBody Analysis', fontFamily: 'Inter', fontSize: 28, fill: '#D4D4D8', align: 'left' }),
          sh('rect', { x: 96, y: 1460, width: 640, height: 110, fill: '#84CC16', cornerRadius: 55 }),
          tx({ x: 96, y: 1492, width: 640, height: 50, text: 'KLAIM FREE TRIAL 7 HARI', fontFamily: 'Outfit', bold: true, fontSize: 34, fill: '#0A0A0A', align: 'center' }),
          tx({ x: 96, y: 1620, width: 1048, height: 40, text: 'Buka 06.00 – 22.00 · Jl. Senopati No. 88 · @apexclub.id', fontFamily: 'Inter', fontSize: 24, fill: '#A1A1AA', align: 'left' }),
        ],
      },
    ],
  },
  // Restaurant Grand Opening Poster
  {
    slug: 'restaurant-grand-opening',
    name: 'Restaurant Grand Opening Flyer',
    category: 'print',
    width: 1240,
    height: 1754,
    accent: '#EA580C',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#1C1917' },
        elements: [
          sh('rect', { x: 56, y: 56, width: 1128, height: 1642, fill: 'transparent', stroke: '#FDBA74', strokeWidth: 3, cornerRadius: 24 }),
          tx({ x: 120, y: 140, width: 1000, height: 44, text: 'YOU ARE INVITED TO OUR', fontFamily: 'DM Mono', bold: true, fontSize: 24, letterSpacing: 6, fill: '#FDBA74', align: 'center' }),
          tx({ x: 120, y: 220, width: 1000, height: 240, text: 'GRAND\nOPENING', fontFamily: 'Playfair Display', bold: true, fontSize: 126, lineHeight: 0.98, fill: '#FFFFFF', align: 'center' }),
          st('🍽️', { x: 480, y: 520, width: 280, height: 280, fontSize: 210 }),
          tx({ x: 140, y: 850, width: 960, height: 84, text: 'BISTRO REMPAH & KOPI', fontFamily: 'Space Grotesk', bold: true, fontSize: 54, letterSpacing: 4, fill: '#FB923C', align: 'center' }),
          tx({ x: 180, y: 960, width: 880, height: 120, text: 'Nikmati diskon 30% semua menu selama pekan pembukaan + live acoustic music.', fontFamily: 'Inter', fontSize: 30, lineHeight: 1.5, fill: '#E7E5E4', align: 'center' }),
          sh('rect', { x: 240, y: 1180, width: 760, height: 180, fill: '#EA580C', cornerRadius: 28 }),
          tx({ x: 260, y: 1218, width: 720, height: 48, text: 'SABTU, 20 DESEMBER 2026', fontFamily: 'Outfit', bold: true, fontSize: 36, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 260, y: 1280, width: 720, height: 44, text: 'Mulai 10.00 WIB · Kemang Raya No. 12', fontFamily: 'Inter', fontSize: 26, fill: '#FFEDD5', align: 'center' }),
        ],
      },
    ],
  },
  // VIP Event Ticket Pass (Smart Fields)
  {
    slug: 'vip-event-ticket-pass',
    name: 'VIP Event Ticket Pass (Smart Fields)',
    category: 'print',
    width: 1240,
    height: 620,
    accent: '#7630D7',
    badge: 'new',
    fields: [
      { key: 'event_name', label: 'Event Name', example: 'CREATIVE SUMMIT 2026' },
      { key: 'guest_name', label: 'Guest Name', example: 'Ahmat Badrun Niam' },
      { key: 'seat_no', label: 'Seat / Zone', example: 'VIP · ROW A-04' },
    ],
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#0B0F1A' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 860, height: 620, fill: '#111827' }),
          sh('rect', { x: 860, y: 0, width: 380, height: 620, fill: '#7630D7' }),
          sh('rect', { x: 56, y: 56, width: 220, height: 46, fill: '#02C0CC', cornerRadius: 23 }),
          tx({ x: 56, y: 66, width: 220, height: 30, text: 'VIP ALL-ACCESS', fontFamily: 'DM Mono', bold: true, fontSize: 18, letterSpacing: 2, fill: '#0B0F1A', align: 'center' }),
          tx({ x: 56, y: 140, width: 760, height: 150, text: '{{event_name}}', fontFamily: 'Outfit', bold: true, fontSize: 64, lineHeight: 1.05, fill: '#FFFFFF', align: 'left' }),
          tx({ x: 56, y: 340, width: 760, height: 36, text: 'PASS HOLDER', fontFamily: 'DM Mono', fontSize: 18, letterSpacing: 3, fill: '#94A3B8', align: 'left' }),
          tx({ x: 56, y: 382, width: 760, height: 56, text: '{{guest_name}}', fontFamily: 'Space Grotesk', bold: true, fontSize: 40, fill: '#38BDF8', align: 'left' }),
          tx({ x: 56, y: 500, width: 760, height: 40, text: 'DEC 19, 2026 · 09:00 WIB · MAIN CONVENTION HALL', fontFamily: 'DM Mono', fontSize: 20, fill: '#CBD5E1', align: 'left' }),
          tx({ x: 896, y: 180, width: 308, height: 40, text: 'ADMIT ONE', fontFamily: 'DM Mono', bold: true, fontSize: 22, letterSpacing: 4, fill: '#E9D5FF', align: 'center' }),
          tx({ x: 896, y: 248, width: 308, height: 96, text: '{{seat_no}}', fontFamily: 'Outfit', bold: true, fontSize: 44, fill: '#FFFFFF', align: 'center' }),
          ln({ x: 920, y: 400, width: 260, height: 0, stroke: '#C4B5FD', strokeWidth: 2 }),
          tx({ x: 896, y: 430, width: 308, height: 40, text: '#NX-2026-0042', fontFamily: 'DM Mono', fontSize: 22, fill: '#F3E8FF', align: 'center' }),
        ],
      },
    ],
  },
  // Wedding Save The Date (Smart Fields)
  {
    slug: 'wedding-save-the-date-floral',
    name: 'Wedding Save The Date (Smart Fields)',
    category: 'print',
    width: 1080,
    height: 1560,
    accent: '#9F1239',
    badge: 'new',
    fields: [
      { key: 'couple', label: 'Couple Names', example: 'Nadia & Dimas' },
      { key: 'wedding_date', label: 'Wedding Date', example: '27 Desember 2026' },
      { key: 'city', label: 'City / Venue', example: 'Ubud, Bali' },
    ],
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#FFFBF7' },
        elements: [
          sh('rect', { x: 56, y: 56, width: 968, height: 1448, fill: 'transparent', stroke: '#D6B99B', strokeWidth: 4, cornerRadius: 24 }),
          tx({ x: 140, y: 180, width: 800, height: 42, text: 'SAVE THE DATE', fontFamily: 'Cinzel', bold: true, fontSize: 32, letterSpacing: 10, fill: '#9F1239', align: 'center' }),
          ln({ x: 420, y: 256, width: 240, height: 0, stroke: '#D6B99B', strokeWidth: 3 }),
          tx({ x: 100, y: 430, width: 880, height: 220, text: '{{couple}}', fontFamily: 'Great Vibes', fontSize: 124, fill: '#1C1917', align: 'center' }),
          tx({ x: 180, y: 690, width: 720, height: 96, text: 'With joyful hearts, we invite you to celebrate our wedding day', fontFamily: 'Cormorant Garamond', italic: true, fontSize: 36, lineHeight: 1.4, fill: '#57534E', align: 'center' }),
          tx({ x: 140, y: 920, width: 800, height: 74, text: '{{wedding_date}}', fontFamily: 'Playfair Display', bold: true, fontSize: 54, fill: '#9F1239', align: 'center' }),
          tx({ x: 140, y: 1020, width: 800, height: 50, text: '{{city}}', fontFamily: 'Cinzel', fontSize: 30, letterSpacing: 6, fill: '#44403C', align: 'center' }),
          tx({ x: 180, y: 1320, width: 720, height: 42, text: 'Formal invitation to follow', fontFamily: 'Cormorant Garamond', italic: true, fontSize: 28, fill: '#78716C', align: 'center' }),
        ],
      },
    ],
  },
  // Product Lookbook Catalog (3 Pages A4)
  {
    slug: 'product-lookbook-catalog',
    name: 'Product Lookbook Catalog (3 Pages)',
    category: 'print',
    width: 1240,
    height: 1754,
    accent: '#18181B',
    badge: 'premium',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#F5F5F4' },
        elements: [
          tx({ x: 96, y: 112, width: 1048, height: 40, text: 'AUTUMN / WINTER COLLECTION · 2026', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 5, fill: '#78716C', align: 'left' }),
          tx({ x: 96, y: 180, width: 1048, height: 220, text: 'ATELIER\nLOOKBOOK', fontFamily: 'Playfair Display', bold: true, fontSize: 118, lineHeight: 0.96, fill: '#18181B', align: 'left' }),
          sh('rect', { x: 96, y: 480, width: 1048, height: 980, fill: '#27272A', cornerRadius: 24 }),
          tx({ x: 156, y: 1320, width: 928, height: 64, text: 'Minimal Craft · Natural Linen & Leather', fontFamily: 'Inter', fontSize: 32, fill: '#F5F5F4', align: 'left' }),
          tx({ x: 96, y: 1580, width: 1048, height: 42, text: 'CATALOGUE NO. 09 · WWW.ATELIER.CO', fontFamily: 'DM Mono', fontSize: 20, letterSpacing: 4, fill: '#57534E', align: 'left' }),
        ],
      },
      {
        id: 'p2',
        background: { type: 'solid', color: '#FFFFFF' },
        elements: [
          tx({ x: 96, y: 88, width: 1048, height: 44, text: '01 · SIGNATURE PIECES', fontFamily: 'DM Mono', bold: true, fontSize: 20, letterSpacing: 4, fill: '#78716C', align: 'left' }),
          sh('rect', { x: 96, y: 180, width: 496, height: 620, fill: '#F4F4F5', cornerRadius: 20 }),
          tx({ x: 96, y: 824, width: 496, height: 42, text: 'Structured Linen Coat', fontFamily: 'Playfair Display', bold: true, fontSize: 30, fill: '#18181B', align: 'left' }),
          tx({ x: 96, y: 874, width: 496, height: 36, text: 'Rp 1.450.000 · Sizes S–XL', fontFamily: 'DM Mono', fontSize: 22, fill: '#52525B', align: 'left' }),
          sh('rect', { x: 648, y: 180, width: 496, height: 620, fill: '#E4E4E7', cornerRadius: 20 }),
          tx({ x: 648, y: 824, width: 496, height: 42, text: 'Artisan Leather Tote', fontFamily: 'Playfair Display', bold: true, fontSize: 30, fill: '#18181B', align: 'left' }),
          tx({ x: 648, y: 874, width: 496, height: 36, text: 'Rp 1.890.000 · 3 Shades', fontFamily: 'DM Mono', fontSize: 22, fill: '#52525B', align: 'left' }),
          sh('rect', { x: 96, y: 980, width: 1048, height: 600, fill: '#18181B', cornerRadius: 24 }),
          tx({ x: 148, y: 1180, width: 944, height: 180, text: 'Designed to outlast seasons.\nSmall-batch craftsmanship.', fontFamily: 'Playfair Display', italic: true, fontSize: 54, lineHeight: 1.25, fill: '#FFFFFF', align: 'center' }),
        ],
      },
      {
        id: 'p3',
        background: { type: 'solid', color: '#18181B' },
        elements: [
          tx({ x: 120, y: 580, width: 1000, height: 44, text: 'WHOLESALE & PRIVATE ORDERS', fontFamily: 'DM Mono', bold: true, fontSize: 22, letterSpacing: 5, fill: '#A1A1AA', align: 'center' }),
          tx({ x: 120, y: 660, width: 1000, height: 200, text: 'Visit Our Flagship\nShowroom', fontFamily: 'Playfair Display', bold: true, fontSize: 82, lineHeight: 1.1, fill: '#FFFFFF', align: 'center' }),
          tx({ x: 160, y: 920, width: 920, height: 96, text: 'Plaza Senayan Lt. 2 · Open Daily 10.00 – 21.00 WIB\norders@atelier.co · @atelier.official', fontFamily: 'Inter', fontSize: 28, lineHeight: 1.6, fill: '#D4D4D8', align: 'center' }),
        ],
      },
    ],
  },
  // Workshop Workbook (2 Pages A4)
  {
    slug: 'workshop-workbook-cover',
    name: 'Course Workbook & Notes (2 Pages)',
    category: 'document',
    width: 1240,
    height: 1754,
    accent: '#4F46E5',
    badge: 'new',
    pages: [
      {
        id: 'p1',
        background: { type: 'solid', color: '#EEF2FF' },
        elements: [
          sh('rect', { x: 0, y: 0, width: 1240, height: 32, fill: '#4F46E5' }),
          tx({ x: 100, y: 160, width: 1040, height: 40, text: 'PARTICIPANT WORKBOOK · MODULE 01', fontFamily: 'DM Mono', bold: true, fontSize: 22, letterSpacing: 4, fill: '#4F46E5', align: 'left' }),
          tx({ x: 100, y: 240, width: 1040, height: 300, text: 'Strategic Planning\nAction Workbook', fontFamily: 'Outfit', bold: true, fontSize: 96, lineHeight: 1.06, fill: '#0F172A', align: 'left' }),
          sh('rect', { x: 100, y: 620, width: 1040, height: 680, fill: '#FFFFFF', cornerRadius: 32 }),
          tx({ x: 156, y: 684, width: 928, height: 48, text: 'What You Will Complete Today:', fontFamily: 'Outfit', bold: true, fontSize: 36, fill: '#0F172A', align: 'left' }),
          tx({ x: 156, y: 768, width: 928, height: 420, text: '01 · Define your 90-day North Star metric\n\n02 · Audit top 3 revenue & margin bottlenecks\n\n03 · Assign clear owners & weekly check-ins\n\n04 · Prepare your 1-page leadership summary', fontFamily: 'Inter', fontSize: 28, lineHeight: 1.55, fill: '#334155', align: 'left' }),
          tx({ x: 100, y: 1540, width: 1040, height: 44, text: 'Name: ____________________________   Date: ______________', fontFamily: 'Inter', fontSize: 26, fill: '#475569', align: 'left' }),
        ],
      },
      {
        id: 'p2',
        background: { type: 'solid', color: '#FFFFFF' },
        elements: [
          tx({ x: 96, y: 88, width: 1048, height: 48, text: 'WORKSHEET 01 · ACTION CANVAS', fontFamily: 'DM Mono', bold: true, fontSize: 22, letterSpacing: 3, fill: '#4F46E5', align: 'left' }),
          sh('rect', { x: 96, y: 176, width: 1048, height: 420, fill: '#F8FAFC', cornerRadius: 24, stroke: '#CBD5E1', strokeWidth: 2 }),
          tx({ x: 136, y: 212, width: 968, height: 42, text: '1. Top Goal & Target Metric (Rp / %)', fontFamily: 'Outfit', bold: true, fontSize: 30, fill: '#0F172A', align: 'left' }),
          sh('rect', { x: 96, y: 644, width: 1048, height: 420, fill: '#F8FAFC', cornerRadius: 24, stroke: '#CBD5E1', strokeWidth: 2 }),
          tx({ x: 136, y: 680, width: 968, height: 42, text: '2. Key Obstacles & Root Causes', fontFamily: 'Outfit', bold: true, fontSize: 30, fill: '#0F172A', align: 'left' }),
          sh('rect', { x: 96, y: 1112, width: 1048, height: 480, fill: '#EEF2FF', cornerRadius: 24, stroke: '#818CF8', strokeWidth: 2 }),
          tx({ x: 136, y: 1148, width: 968, height: 42, text: '3. Immediate Next 3 Actions (This Week)', fontFamily: 'Outfit', bold: true, fontSize: 30, fill: '#312E81', align: 'left' }),
        ],
      },
    ],
  },

  // ═══════════════════════════════════════════════════════════
  // PACK 6 — 8 HIGH-CTR YOUTUBE THUMBNAILS + 6 MODERN LOGOS
  // ═══════════════════════════════════════════════════════════
  buildThumbnail({ slug: 'yt-thumb-finance-chart', name: 'YouTube — Finance & Profit Breakdown', bg: '#0B132B', accent: '#10B981', accent2: '#34D399', pill: 'FINANCE DEEP DIVE', headline: 'HOW PROFIT\nDOUBLED\nIN 90 DAYS', sub: 'Real numbers & cashflow sheet', emoji: '📈', font: 'Bebas Neue' }),
  buildThumbnail({ slug: 'yt-thumb-before-after', name: 'YouTube — Before & After Redesign', bg: '#111827', accent: '#EF4444', accent2: '#F59E0B', pill: 'LIVE REDESIGN', headline: 'FIXING\nUGLY SLIDES\nIN 5 MINS', sub: 'Before vs After transformation', emoji: '🎨', font: 'Outfit' }),
  buildThumbnail({ slug: 'yt-thumb-tutorial-step', name: 'YouTube — Step-by-Step Tutorial', bg: '#0F172A', accent: '#02C0CC', accent2: '#38BDF8', pill: 'FULL TUTORIAL', headline: 'DESIGN LIKE\nA PRO\nFOR FREE', sub: 'Zero experience needed · 2026', emoji: '💻', font: 'Space Grotesk' }),
  buildThumbnail({ slug: 'yt-thumb-vs-battle', name: 'YouTube — VS Comparison Battle', bg: '#1E1B4B', accent: '#F43F5E', accent2: '#8B5CF6', pill: 'HONEST REVIEW', headline: 'TOOL A\nVS TOOL B\nWINNER?!', sub: 'Speed, export & price tested', emoji: '⚔️', font: 'Bebas Neue' }),
  buildThumbnail({ slug: 'yt-thumb-podcast-clip', name: 'YouTube — Podcast Highlight Clip', bg: '#18181B', accent: '#F59E0B', accent2: '#FBBF24', pill: 'EPISODE #42', headline: 'THE TRUTH\nABOUT\nSCALING', sub: 'Unfiltered founder advice', emoji: '🎙️', font: 'Outfit' }),
  buildThumbnail({ slug: 'yt-thumb-ai-breakthrough', name: 'YouTube — AI Workflow Breakthrough', bg: '#09090B', accent: '#7630D7', accent2: '#02C0CC', pill: 'AI WORKFLOW', headline: '10X FASTER\nSLIDE DECKS\nWITH AI', sub: 'Editable charts + brand lock', emoji: '🤖', font: 'Space Grotesk' }),
  buildThumbnail({ slug: 'yt-thumb-top-5-list', name: 'YouTube — Top 5 Tips Countdown', bg: '#064E3B', accent: '#22C55E', accent2: '#A3E635', pill: 'TOP 5 TIPS', headline: '5 MISTAKES\nKILLING YOUR\nCONVERSION', sub: 'Fix #3 immediately today', emoji: '🎯', font: 'Poppins' }),
  buildThumbnail({ slug: 'yt-thumb-case-study-id', name: 'YouTube — Bedah Bisnis ID', bg: '#7C2D12', accent: '#F59E0B', accent2: '#FB923C', pill: 'BEDAH BISNIS ID', headline: 'RAHASIA\nOMZET 1 M\nDARI RUMAH', sub: 'Analisa margin & strategi UMKM', emoji: '🚀', font: 'Bebas Neue' }),

  buildLogo({ slug: 'logo-tech-hex-mark', name: 'Logo — Modern Tech Geometric', bg: '#0F172A', accent: '#02C0CC', ink: '#FFFFFF', mark: 'rect', monogram: 'NX', brand: 'NEXORA', tagline: 'CLOUD SYSTEMS', headingFont: 'Space Grotesk' }),
  buildLogo({ slug: 'logo-minimal-monogram', name: 'Logo — Luxury Serif Monogram', bg: '#FDFBF7', accent: '#1C1917', ink: '#1C1917', mark: 'ellipse', monogram: 'AV', brand: 'ATELIER VERA', tagline: 'FINE STUDIO', headingFont: 'Cinzel' }),
  buildLogo({ slug: 'logo-artisan-coffee-seal', name: 'Logo — Artisan Coffee Roasters', bg: '#FEF3C7', accent: '#78350F', ink: '#451A03', mark: 'ellipse', monogram: 'KS', brand: 'KEDAI SENJA', tagline: 'NUSANTARA ROASTERY', headingFont: 'Playfair Display' }),
  buildLogo({ slug: 'logo-fintech-shield', name: 'Logo — Fintech & Advisory Mark', bg: '#FFFFFF', accent: '#1D4ED8', ink: '#0F172A', mark: 'rect', monogram: 'FN', brand: 'FINLEDGER', tagline: 'CAPITAL ADVISORY', headingFont: 'Outfit' }),
  buildLogo({ slug: 'logo-studio-geometric', name: 'Logo — Bold Creative Agency', bg: '#18181B', accent: '#7630D7', ink: '#FFFFFF', mark: 'star', monogram: 'K', brand: 'KARSA LAB', tagline: 'DESIGN & MOTION', headingFont: 'Montserrat' }),
  buildLogo({ slug: 'logo-organic-botanical', name: 'Logo — Organic Wellness Brand', bg: '#F0FDF4', accent: '#059669', ink: '#064E3B', mark: 'ellipse', monogram: 'SL', brand: 'SELA EARTH', tagline: 'NATURAL BOTANICALS', headingFont: 'Cormorant Garamond' }),
]
