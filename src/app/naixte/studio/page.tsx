'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  FileText,
  Loader2,
  Palette,
  Plus,
  Sparkles,
  Trash2,
  UploadCloud,
  Wand2,
} from 'lucide-react'
import { NaixteAuthGate } from '@/naixte/components/NaixteAuthGate'
import type { SlideBuildSpec, SlideLayoutPreset } from '@/naixte/slide-engine'

interface BrandSwatch {
  id: string
  name: string
  description: string
  palette: { bg: string; surface: string; primary: string; secondary: string; accent: string; text: string }
}

const LAYOUT_OPTIONS: { value: SlideLayoutPreset; label: string }[] = [
  { value: 'cover', label: 'Cover' },
  { value: 'agenda', label: 'Agenda' },
  { value: 'bento_grid', label: 'Bento Grid (Icon)' },
  { value: 'kpi_grid', label: 'KPI Scorecard' },
  { value: 'metrics_chart', label: 'KPI + Chart' },
  { value: 'table', label: 'Tabel Data' },
  { value: 'bullets', label: 'Bullets Lapang' },
  { value: 'two_column', label: '2 Kolom' },
  { value: 'comparison_matrix', label: '3 Pilar Matrix' },
  { value: 'timeline', label: 'Timeline / Roadmap' },
  { value: 'split_hero', label: 'Split 50/50' },
  { value: 'quote', label: 'Quote / Statement' },
  { value: 'closing', label: 'Closing & CTA' },
]

const SAMPLE_REPORT = `# Laporan Kinerja Bisnis Q4 2026
Ringkasan performa keuangan, operasional, dan rencana ekspansi 2027.

## Indikator Utama Q4
Total Omzet: Rp 14,4 M (+9,1% vs Anggaran) — Didorong kontrak 4 klien B2B baru
EBITDA Bersih: Rp 2,8 M (+40% vs Anggaran) — Margin operasional naik ke 19,4%
Kas Operasional: Rp 6,1 M (+Rp 900 JT) — Penagihan piutang lebih cepat 6 hari
Retensi Klien: 89,5% (+3,2% YoY) — SLA pengiriman terjaga di bawah 24 jam

## Perbandingan Realisasi vs Anggaran
| Pos Keuangan | Realisasi Q4 | Anggaran Q4 | Variansi | Catatan Operasional |
| --- | --- | --- | --- | --- |
| Pendapatan Usaha | Rp 14,4 M | Rp 13,2 M | +Rp 1,2 M | Kontrak korporat baru |
| Harga Pokok (HPP) | Rp 9,4 M | Rp 8,8 M | -Rp 600 JT | Sejalan kenaikan volume |
| Beban Operasional | Rp 2,2 M | Rp 2,4 M | +Rp 200 JT | Efisiensi logistik |
| EBITDA | Rp 2,8 M | Rp 2,0 M | +Rp 800 JT | Surplus kas ekspansi |

## 4 Pilar Prioritas 2027
- Ekspansi Kanal B2B: Target tambahan omzet Rp 14,5 M di 8 kota prioritas
- Efisiensi OPEX: Otomatisasi rantai pasok memangkas biaya operasional 3,8%
- Standar SLA Layanan: Waktu respon pelanggan maksimal 2 jam kerja
- Kontrol Piutang: Menjaga DSO di bawah 32 hari dengan penagihan otomatis

## Roadmap Eksekusi Q1–Q4 2027
- Q1 2027: Persetujuan CAPEX Rp 3,2 M & survei 4 lokasi cabang pertama
- Q2 2027: Pembukaan 4 cabang gelombang pertama & integrasi ERP
- Q3 2027: Evaluasi margin & peluncuran 4 cabang gelombang kedua
- Q4 2027: Konsolidasi target tahunan Rp 63 M & audit tata kelola`

function StudioWizardInner() {
  const router = useRouter()
  const [step, setStep] = useState<1 | 2>(1)
  const [file, setFile] = useState<File | null>(null)
  const [rawText, setRawText] = useState('')
  const [title, setTitle] = useState('')
  const [maxSlides, setMaxSlides] = useState(8)
  const [brands, setBrands] = useState<BrandSwatch[]>([])
  const [brandId, setBrandId] = useState('presenton-executive')
  const [slides, setSlides] = useState<SlideBuildSpec[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void fetch('/api/naixte/connector', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { brands?: BrandSwatch[] } | null) => {
        if (!cancelled && json?.brands?.length) setBrands(json.brands)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const handleBuildOutline = useCallback(async () => {
    setError(null)
    if (!file && rawText.trim().length < 15) {
      setError('Upload file dokumen (.docx/.md/.txt/.csv/.pdf) atau tempel teks minimal 15 karakter.')
      return
    }
    setBusy(true)
    try {
      let res: Response
      if (file) {
        const fd = new FormData()
        fd.append('file', file)
        fd.append('text', rawText)
        fd.append('title', title)
        fd.append('maxSlides', String(maxSlides))
        res = await fetch('/api/naixte/studio', { method: 'POST', body: fd })
      } else {
        res = await fetch('/api/naixte/studio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'outline', text: rawText, title, maxSlides }),
        })
      }
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; title?: string; slides?: SlideBuildSpec[]; error?: string }
      if (!res.ok || !json.ok || !json.slides) {
        setError(json.error || 'Gagal menyusun outline.')
        return
      }
      setTitle(json.title || title || 'Presentasi NAIXTE')
      setSlides(json.slides)
      setStep(2)
    } catch {
      setError('Koneksi ke server gagal.')
    } finally {
      setBusy(false)
    }
  }, [file, maxSlides, rawText, title])

  const updateSlide = (idx: number, patch: Partial<SlideBuildSpec>) => {
    setSlides((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)))
  }

  const moveSlide = (idx: number, dir: -1 | 1) => {
    setSlides((prev) => {
      const target = idx + dir
      if (target < 0 || target >= prev.length) return prev
      const copy = [...prev]
      const [item] = copy.splice(idx, 1)
      copy.splice(target, 0, item)
      return copy
    })
  }

  const removeSlide = (idx: number) => {
    setSlides((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))
  }

  const addBlankSlide = () => {
    setSlides((prev) => [
      ...prev,
      { layout: 'bullets', kicker: 'SLIDE BARU', title: `Topik ${prev.length + 1}`, bullets: ['Tambahkan poin utama di sini'] },
    ])
  }

  const handleGenerateDeck = async () => {
    setError(null)
    setBusy(true)
    try {
      const res = await fetch('/api/naixte/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate', title, brandId, slides }),
      })
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; url?: string; error?: string }
      if (!res.ok || !json.ok || !json.url) {
        setError(json.error || 'Gagal membuat deck.')
        return
      }
      router.push(json.url)
    } catch {
      setError('Koneksi ke server gagal saat membuat deck.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0B0D14] text-zinc-100 p-4 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-cyan-400 to-violet-600 flex items-center justify-center shadow-lg">
              <Wand2 className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">NAIXTE Document → PPT Studio</h1>
              <p className="text-xs text-zinc-400">
                Upload dokumen (.docx, .md, .txt, .csv, .pdf) atau paste notula → review outline → jadi PPT siap edit &amp; export
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/naixte/import"
              className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-white/10 transition"
            >
              PPTX Extractor
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Dashboard
            </Link>
          </div>
        </div>

        {/* Step Indicator */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={`rounded-xl border px-4 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
              step === 1 ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-100' : 'border-white/10 bg-white/[0.03] text-zinc-400'
            }`}
          >
            1. Sumber Dokumen / Catatan
          </button>
          <button
            type="button"
            disabled={slides.length === 0}
            onClick={() => slides.length > 0 && setStep(2)}
            className={`rounded-xl border px-4 py-2.5 text-left text-xs font-semibold transition cursor-pointer disabled:opacity-40 ${
              step === 2 ? 'border-violet-400/60 bg-violet-500/15 text-violet-100' : 'border-white/10 bg-white/[0.03] text-zinc-400'
            }`}
          >
            2. Review Outline ({slides.length} Slide) &amp; Pilih Tema
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">{error}</div>
        )}

        {step === 1 && (
          <div className="rounded-2xl border border-white/10 bg-[#141722] p-6 space-y-5 shadow-2xl">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Judul Presentasi (Opsional — otomatis dari dokumen)</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Laporan Kinerja BOD Q4 2026"
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Maksimal Jumlah Slide</label>
                <select
                  value={maxSlides}
                  onChange={(e) => setMaxSlides(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-[#0D0F16] px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
                >
                  {[5, 6, 8, 10, 12, 15, 20].map((n) => (
                    <option key={n} value={n}>
                      {n} Slide
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* File Upload Bar */}
            <div className="relative rounded-xl border border-dashed border-white/20 bg-black/25 p-5 flex items-center justify-between gap-4 hover:border-cyan-400/50 transition">
              <input
                type="file"
                accept=".docx,.md,.txt,.csv,.pdf"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              <div className="flex items-center gap-3 min-w-0">
                <UploadCloud className="h-7 w-7 text-cyan-400 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">
                    {file ? file.name : 'Upload Dokumen (.docx, .md, .txt, .csv, .pdf)'}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    {file ? `${(file.size / 1024).toFixed(1)} KB — siap diekstrak` : 'Atau langsung tempel catatan/laporan di kotak teks bawah'}
                  </p>
                </div>
              </div>
              {file && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setFile(null)
                  }}
                  className="relative z-10 rounded-lg bg-white/10 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/20 cursor-pointer"
                >
                  Hapus
                </button>
              )}
            </div>

            {/* Textarea */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-cyan-400" />
                  Catatan Rapat / Laporan / Outline Markdown
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setFile(null)
                    setRawText(SAMPLE_REPORT)
                    setTitle('Laporan Kinerja Bisnis Q4 2026')
                  }}
                  className="text-[11px] font-medium text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  Muat Contoh Laporan Keuangan →
                </button>
              </div>
              <textarea
                rows={11}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder={`Tempel teks laporan, notula rapat, atau Markdown (# Judul, ## Sub-bagian, tabel | A | B |, dan metrik seperti Omzet: Rp 14,4 M (+9%)...)`}
                className="w-full rounded-xl border border-white/10 bg-black/35 p-4 text-xs leading-relaxed text-zinc-100 font-mono focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBuildOutline()}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-lg hover:opacity-95 disabled:opacity-50 transition cursor-pointer"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
              {busy ? 'Menganalisis dokumen & menyusun outline…' : 'Susun Outline Slide (Review Sebelum Generate)'}
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: Editable Outline Slides */}
            <div className="lg:col-span-2 space-y-3">
              <div className="flex items-center justify-between">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="bg-transparent text-base font-bold text-white border-b border-white/10 focus:border-cyan-400 focus:outline-none pb-1 w-full mr-4"
                />
                <button
                  type="button"
                  onClick={addBlankSlide}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 shrink-0 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Slide
                </button>
              </div>

              {slides.map((slide, idx) => (
                <div key={idx} className="rounded-xl border border-white/10 bg-[#141722] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-md bg-cyan-500/20 px-2 py-0.5 text-[11px] font-bold text-cyan-300">
                        Slide {idx + 1}
                      </span>
                      <select
                        value={slide.layout || 'bullets'}
                        onChange={(e) => updateSlide(idx, { layout: e.target.value as SlideLayoutPreset })}
                        className="rounded-lg border border-white/10 bg-[#0D0F16] px-2.5 py-1 text-xs text-zinc-200 focus:border-cyan-400 focus:outline-none"
                      >
                        {LAYOUT_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveSlide(idx, -1)}
                        disabled={idx === 0}
                        className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSlide(idx, 1)}
                        disabled={idx === slides.length - 1}
                        className="p-1 rounded-md text-zinc-400 hover:text-white hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSlide(idx)}
                        disabled={slides.length <= 1}
                        className="p-1 rounded-md text-zinc-400 hover:text-red-400 hover:bg-red-500/10 disabled:opacity-30 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={slide.title || ''}
                    onChange={(e) => updateSlide(idx, { title: e.target.value })}
                    placeholder="Judul Slide"
                    className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm font-semibold text-white focus:border-cyan-400 focus:outline-none"
                  />

                  {slide.table ? (
                    <div className="rounded-lg bg-black/25 border border-white/10 p-2.5 text-[11px] text-zinc-300">
                      Tabel terdeteksi: <strong>{slide.table.headers.join(' · ')}</strong> ({slide.table.rows.length} baris)
                    </div>
                  ) : slide.kpis?.length ? (
                    <div className="grid grid-cols-2 gap-2">
                      {slide.kpis.map((k, ki) => (
                        <div key={ki} className="rounded-lg bg-black/25 border border-white/10 px-2.5 py-1.5 text-[11px]">
                          <span className="text-zinc-400">{k.label}: </span>
                          <strong className="text-cyan-300">{k.value}</strong>
                          {k.delta && <span className="text-emerald-400 ml-1">({k.delta})</span>}
                        </div>
                      ))}
                    </div>
                  ) : slide.cards?.length ? (
                    <div className="grid grid-cols-2 gap-2">
                      {slide.cards.map((c, ci) => (
                        <div key={ci} className="rounded-lg bg-black/25 border border-white/10 px-2.5 py-1.5 text-[11px]">
                          <p className="font-semibold text-white">{c.title}</p>
                          <p className="text-zinc-400 line-clamp-2">{c.detail}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <textarea
                      rows={3}
                      value={(slide.bullets ?? (slide.subtitle ? [slide.subtitle] : [])).join('\n')}
                      onChange={(e) => {
                        const arr = e.target.value.split('\n').filter((l) => l.trim().length > 0)
                        if (slide.layout === 'cover' || slide.layout === 'quote') {
                          updateSlide(idx, { subtitle: arr.join(' ') })
                        } else {
                          updateSlide(idx, { bullets: arr })
                        }
                      }}
                      placeholder="Satu baris = satu poin bullet"
                      className="w-full rounded-lg border border-white/10 bg-black/30 p-2.5 text-xs text-zinc-200 focus:border-cyan-400 focus:outline-none"
                    />
                  )}
                </div>
              ))}
            </div>

            {/* Right: Theme Picker + Generate CTA */}
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/10 bg-[#141722] p-4 space-y-3 sticky top-6">
                <div className="flex items-center gap-2">
                  <Palette className="h-4 w-4 text-violet-400" />
                  <h2 className="text-sm font-bold text-white">Pilih Tema Deck ({brands.length || 13})</h2>
                </div>

                <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1">
                  {brands.map((b) => {
                    const active = brandId === b.id
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setBrandId(b.id)}
                        className={`w-full flex items-center justify-between gap-2 rounded-xl border p-2.5 text-left transition cursor-pointer ${
                          active ? 'border-cyan-400 bg-cyan-500/15' : 'border-white/10 bg-black/20 hover:border-white/25'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{b.name}</p>
                          <p className="text-[10px] text-zinc-400 truncate">{b.description}</p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="h-3.5 w-3.5 rounded-full border border-white/25" style={{ backgroundColor: b.palette.bg }} />
                          <span className="h-3.5 w-3.5 rounded-full border border-white/25" style={{ backgroundColor: b.palette.primary }} />
                          <span className="h-3.5 w-3.5 rounded-full border border-white/25" style={{ backgroundColor: b.palette.accent }} />
                        </div>
                      </button>
                    )
                  })}
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleGenerateDeck()}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-lg hover:opacity-95 disabled:opacity-50 transition cursor-pointer"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {busy ? 'Membuat Deck di Supabase…' : `Generate ${slides.length} Slide ke Canvas`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function NaixteStudioPage() {
  return (
    <NaixteAuthGate>
      <StudioWizardInner />
    </NaixteAuthGate>
  )
}
