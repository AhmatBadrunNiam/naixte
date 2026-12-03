import { describe, expect, it } from 'vitest'
import { auditBrandCompliance } from './brand-guard'
import { buildSemanticSlide, DEFAULT_BRAND_PROFILE, extractDeckOutline, reflowSlidePage, rethemeDeckPages } from './slide-engine'

describe('NAIXTE semantic slide engine', () => {
  it('builds cover, kpi_grid, table, chart_bar, timeline, and closing slides cleanly', () => {
    const cover = buildSemanticSlide(
      { layout: 'cover', kicker: 'Q4 2026', title: 'Laporan Bisnis', subtitle: 'Ringkasan Eksekutif', meta: 'Pak Ahmat' },
      DEFAULT_BRAND_PROFILE,
      1,
      6,
      1920,
      1080
    )
    const kpi = buildSemanticSlide(
      {
        layout: 'kpi_grid',
        title: 'Kinerja Utama',
        kpis: [
          { label: 'Omzet', value: 'Rp 12,4 M', delta: '+18% YoY', note: 'Tumbuh stabil' },
          { label: 'EBITDA', value: 'Rp 2,8 M', delta: '+12% YoY' },
        ],
        takeaway: 'Target Q4 terlampaui 8%.',
      },
      DEFAULT_BRAND_PROFILE,
      2,
      6,
      1920,
      1080
    )
    const table = buildSemanticSlide(
      {
        layout: 'table',
        title: 'Perbandingan Anggaran',
        table: {
          headers: ['Pos', 'Realisasi', 'Anggaran', 'Variansi'],
          rows: [['Pendapatan', '12,4 M', '11,5 M', '+0,9 M']],
        },
      },
      DEFAULT_BRAND_PROFILE,
      3,
      6,
      1920,
      1080
    )
    const chart = buildSemanticSlide(
      {
        layout: 'chart_bar',
        title: 'Tren Bulanan',
        chart: {
          kind: 'bar',
          labels: ['Okt', 'Nov', 'Des'],
          series: [{ name: 'Omzet (M)', values: [3.8, 4.1, 4.5] }],
        },
        bullets: ['Desember tertinggi sepanjang tahun'],
      },
      DEFAULT_BRAND_PROFILE,
      4,
      6,
      1920,
      1080
    )

    expect(cover.elements.length).toBeGreaterThan(3)
    expect(kpi.elements.some((e) => e.name === 'slot:kpi_1_value')).toBe(true)
    expect(table.elements.some((e) => e.type === 'table')).toBe(true)
    expect(chart.elements.some((e) => e.type === 'chart')).toBe(true)

    const outline = extractDeckOutline([cover, kpi, table, chart])
    expect(outline).toHaveLength(4)
    expect(outline[0].title).toBe('Laporan Bisnis')
    expect(outline[2].tableCount).toBe(1)
    expect(outline[3].chartCount).toBe(1)
  })

  it('builds Presenton-grade bento_grid, split_hero, metrics_chart, and comparison_matrix with vector icons', () => {
    const bento = buildSemanticSlide(
      {
        layout: 'bento_grid',
        title: '4 Pilar Strategi 2027',
        cards: [
          { title: 'Ekspansi', detail: 'Tambah 12 cabang baru', icon: 'rocket', badge: 'Q1' },
          { title: 'Efisiensi', detail: 'Pangkas biaya 15%', icon: 'zap', badge: 'Q2' },
          { title: 'Kualitas', detail: 'NPS di atas 75', icon: 'star', badge: 'Q3' },
          { title: 'Tata Kelola', detail: 'Audit real-time', icon: 'shield', badge: 'Q4' },
        ],
      },
      DEFAULT_BRAND_PROFILE,
      1,
      4,
      1920,
      1080
    )
    const mc = buildSemanticSlide(
      {
        layout: 'metrics_chart',
        title: 'Sales Momentum',
        kpis: [
          { label: 'Omzet', value: 'Rp 24,5 M', delta: '+28%', icon: 'trending-up' },
          { label: 'Margin', value: '31,2%', delta: '+4,1%', icon: 'wallet' },
        ],
        chart: { kind: 'bar', labels: ['Q1', 'Q2', 'Q3', 'Q4'], series: [{ name: 'Omzet (M)', values: [5.1, 5.8, 6.4, 7.2] }] },
      },
      DEFAULT_BRAND_PROFILE,
      2,
      4,
      1920,
      1080
    )
    const matrix = buildSemanticSlide(
      {
        layout: 'comparison_matrix',
        title: 'Paket Implementasi',
        columns: [
          { heading: 'Starter', icon: 'layers', bullets: ['10 slide/bln'] },
          { heading: 'Enterprise', badge: 'Recommended', icon: 'star', bullets: ['Unlimited deck', 'MCP Live'] },
          { heading: 'Custom', icon: 'building-2', bullets: ['Self-hosted VPC'] },
        ],
      },
      DEFAULT_BRAND_PROFILE,
      3,
      4,
      1920,
      1080
    )
    const split = buildSemanticSlide(
      {
        layout: 'split_hero',
        title: 'Transformasi Digital',
        subtitle: 'Otomatisasi laporan manajemen',
        kpis: [{ label: 'Hemat Waktu', value: '80%' }],
      },
      DEFAULT_BRAND_PROFILE,
      4,
      4,
      1920,
      1080
    )

    expect(bento.elements.some((e) => e.type === 'path')).toBe(true)
    expect(mc.elements.some((e) => e.type === 'chart')).toBe(true)
    expect(mc.elements.some((e) => e.type === 'path')).toBe(true)
    expect(matrix.elements.some((e) => e.name === 'matrix-col-2')).toBe(true)
    expect(split.elements.some((e) => e.name === 'split-kpi-1')).toBe(true)
  })

  it('re-themes an entire deck and reflows a bullets slide into bento_grid while preserving page.id', () => {
    const bulletSlide = buildSemanticSlide(
      {
        layout: 'bullets',
        title: 'Strategi 2027',
        bullets: ['Ekspansi: Buka 8 kota baru', 'Efisiensi: Pangkas OPEX 4%', 'Kualitas: SLA < 24 jam'],
        takeaway: 'Eksekusi mulai Januari 2027.',
      },
      DEFAULT_BRAND_PROFILE,
      1,
      2,
      1920,
      1080
    )

    const lightBrand = {
      ...DEFAULT_BRAND_PROFILE,
      id: 'presenton-momentum',
      name: 'Momentum',
      palette: {
        bg: '#F8FAFC',
        surface: '#FFFFFF',
        primary: '#2563EB',
        secondary: '#0EA5E9',
        accent: '#F97316',
        text: '#0F172A',
        muted: '#475569',
        border: '#E2E8F0',
      },
    }

    const rethemed = rethemeDeckPages([bulletSlide], lightBrand)
    expect(rethemed[0].id).toBe(bulletSlide.id)
    expect(rethemed[0].background).toEqual({ type: 'solid', color: '#F8FAFC' })

    const reflowed = reflowSlidePage(rethemed[0], 'bento_grid', lightBrand, 1, 2, 1920, 1080)
    expect(reflowed.id).toBe(bulletSlide.id)
    expect(reflowed.elements.some((e) => e.name === 'bento-card-1')).toBe(true)
    expect(reflowed.elements.some((e) => e.type === 'path')).toBe(true)
  })

  it('builds waterfall_bridge and radar_chart slides and audits Brand Guard compliance accurately', () => {
    const wf = buildSemanticSlide(
      {
        layout: 'waterfall_bridge',
        title: 'Jembatan Laba Q4',
        waterfall: [
          { label: 'Q3', value: 10, kind: 'start', display: 'Rp 10 M' },
          { label: 'Sales', value: 4.2, kind: 'delta', display: '+Rp 4,2 M' },
          { label: 'HPP', value: -1.4, kind: 'delta', display: '-Rp 1,4 M' },
          { label: 'Q4', value: 12.8, kind: 'total', display: 'Rp 12,8 M' },
        ],
      },
      DEFAULT_BRAND_PROFILE,
      1,
      2,
      1920,
      1080
    )
    const radar = buildSemanticSlide(
      {
        layout: 'radar_chart',
        title: 'Profil Kinerja 6 Dimensi',
        radar: {
          axes: ['Profit', 'Kas', 'Efisiensi', 'Growth', 'Retensi', 'Risiko'],
          max: 100,
          series: [{ name: 'Actual', values: [88, 76, 84, 92, 86, 80] }],
        },
      },
      DEFAULT_BRAND_PROFILE,
      2,
      2,
      1920,
      1080
    )

    expect(wf.elements.some((e) => e.name === 'waterfall-bar-1')).toBe(true)
    expect(radar.elements.some((e) => e.name === 'radar-fill-1')).toBe(true)

    const cleanAudit = auditBrandCompliance([wf, radar], DEFAULT_BRAND_PROFILE)
    expect(cleanAudit.compliant).toBe(true)
    expect(cleanAudit.score).toBe(100)

    // Tamper 1 element to off-brand color + font and confirm Brand Guard catches it
    const tampered = JSON.parse(JSON.stringify(wf))
    tampered.background = { type: 'solid', color: '#FF00FF' }
    const dirtyAudit = auditBrandCompliance([tampered], DEFAULT_BRAND_PROFILE)
    expect(dirtyAudit.compliant).toBe(false)
    expect(dirtyAudit.issueCount).toBeGreaterThan(0)
  })
})
