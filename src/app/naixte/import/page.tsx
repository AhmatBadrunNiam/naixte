'use client'

import { useCallback, useState, type DragEvent, type FormEvent } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  Layers,
  Loader2,
  Sparkles,
  UploadCloud,
} from 'lucide-react'
import { NaixteAuthGate } from '@/naixte/components/NaixteAuthGate'

interface ImportResult {
  ok: boolean
  kind: 'template' | 'deck' | 'asset'
  title: string
  code?: string
  designId?: string
  url?: string
  assetId?: string
  scope?: string
  savedAssetCount?: number
  summary?: { slides: number; texts: number; shapes: number; images: number; tables: number }
  detectedSlots?: { key: string; label: string }[]
  error?: string
}

function ImportWorkspace() {
  const [file, setFile] = useState<File | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [target, setTarget] = useState<'template' | 'deck'>('template')
  const [title, setTitle] = useState('')
  const [code, setCode] = useState('')
  const [category, setCategory] = useState('presentation')
  const [slideRole, setSlideRole] = useState('custom')
  const [tags, setTags] = useState('canva, ppt, bisnis')
  const [extractImages, setExtractImages] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const selectFile = useCallback((f: File | null) => {
    setResult(null)
    setError(null)
    if (!f) {
      setFile(null)
      return
    }
    const isPptx = /\.pptx$/i.test(f.name)
    const isImgAsset = /\.(svg|png|jpe?g|webp)$/i.test(f.name)
    if (!isPptx && !isImgAsset) {
      setFile(null)
      setError('Format tidak didukung. Pilih file .pptx, .svg, .png, .jpg, atau .webp.')
      return
    }
    const maxBytes = isPptx ? 25 * 1024 * 1024 : 4 * 1024 * 1024
    if (f.size > maxBytes) {
      setFile(null)
      setError(
        isPptx
          ? `Ukuran file .pptx (${(f.size / (1024 * 1024)).toFixed(1)} MB) melebihi batas maksimal 25 MB.`
          : `Ukuran aset (${(f.size / (1024 * 1024)).toFixed(1)} MB) melebihi batas maksimal 4 MB.`
      )
      return
    }
    setFile(f)
    const clean = f.name.replace(/\.[^.]+$/, '')
    setTitle(clean)
    setCode(
      `TPL-${clean
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 24)}`
    )
  }, [])

  const onDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      setDragActive(false)
      const dropped = e.dataTransfer.files?.[0] ?? null
      if (dropped) selectFile(dropped)
    },
    [selectFile]
  )

  const isAssetFile = file ? /\.(svg|png|jpe?g|webp)$/i.test(file.name) : false

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!file) {
      setError('Pilih file .pptx atau aset gambar/SVG terlebih dahulu.')
      return
    }
    setSubmitting(true)
    setError(null)
    setResult(null)
    try {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('title', title.trim() || file.name)
      fd.append('target', target)
      fd.append('code', code.trim())
      fd.append('category', category)
      fd.append('slide_role', slideRole)
      fd.append('tags', tags)
      fd.append('extract_images', String(extractImages))

      const res = await fetch('/api/naixte/import-pptx', { method: 'POST', body: fd })
      const json = (await res.json().catch(() => ({}))) as ImportResult
      if (!res.ok || !json.ok) {
        setError(json.error || 'Import gagal.')
        return
      }
      setResult(json)
      setFile(null)
    } catch {
      setError('Gagal terhubung ke server saat import.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#0B0D14] text-zinc-100 p-4 md:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-cyan-400 to-violet-600 flex items-center justify-center shadow-lg">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">NAIXTE PPTX &amp; Canva Extractor</h1>
              <p className="text-xs text-zinc-400">
                Upload file .pptx (hasil download Canva/PowerPoint) atau .svg/.png → langsung jadi template &amp; aset AI di Supabase
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Kembali ke Dashboard
          </Link>
        </div>

        {/* Main Card */}
        <form onSubmit={handleSubmit} className="rounded-2xl border border-white/10 bg-[#141722] p-6 space-y-5 shadow-2xl">
          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragActive(true)
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onDrop}
            className={`relative rounded-xl border-2 border-dashed p-8 text-center transition ${
              dragActive ? 'border-cyan-400 bg-cyan-500/10' : 'border-white/15 bg-black/25 hover:border-white/30'
            }`}
          >
            <input
              type="file"
              accept=".pptx,.svg,.png,.jpg,.jpeg,.webp"
              onChange={(e) => {
                selectFile(e.target.files?.[0] ?? null)
                e.target.value = ''
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            <UploadCloud className="h-10 w-10 text-cyan-400 mx-auto mb-3" />
            {file ? (
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">{file.name}</p>
                <p className="text-xs text-emerald-400">
                  {(file.size / 1024).toFixed(1)} KB · {isAssetFile ? 'Mode Aset Gambar/SVG' : 'Mode Ekstrak PPTX Editable'}
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-sm font-medium text-zinc-200">Tarik &amp; lepas file .pptx atau .svg/.png ke sini</p>
                <p className="text-xs text-zinc-500">Atau klik untuk memilih file (maks. 25 MB untuk .pptx, 4 MB untuk aset)</p>
              </div>
            )}
          </div>

          {/* Mode Toggle for PPTX */}
          {!isAssetFile && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTarget('template')}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 px-3 text-xs font-semibold transition cursor-pointer ${
                  target === 'template'
                    ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                    : 'border-white/10 bg-black/20 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Layers className="h-4 w-4" />
                Simpan ke Database Template (AI-Ready)
              </button>
              <button
                type="button"
                onClick={() => setTarget('deck')}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 px-3 text-xs font-semibold transition cursor-pointer ${
                  target === 'deck'
                    ? 'border-violet-400/60 bg-violet-500/15 text-violet-200'
                    : 'border-white/10 bg-black/20 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <FileSpreadsheet className="h-4 w-4" />
                Import Jadi Deck PPT Editan Saya
              </button>
            </div>
          )}

          {/* Metadata Fields */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Nama Template / Aset</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Pitch Deck Keuangan Q4"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {!isAssetFile && target === 'template' && (
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Kode Template (untuk AI MCP)</label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="TPL-PITCH-01"
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2 text-sm text-cyan-200 font-mono focus:border-cyan-400 focus:outline-none"
                />
              </div>
            )}

            {!isAssetFile && (
              <>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Kategori</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0D0F16] px-3.5 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="presentation">Presentation (PPT)</option>
                    <option value="social">Social Media / Poster</option>
                    <option value="print">Print / Flyer</option>
                    <option value="logo">Logo / Brand</option>
                    <option value="thumbnail">Thumbnail</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">Peran Slide (Slide Role)</label>
                  <select
                    value={slideRole}
                    onChange={(e) => setSlideRole(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0D0F16] px-3.5 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="custom">Custom / Multi-Slide Deck</option>
                    <option value="cover">Cover / Poster Utama</option>
                    <option value="kpi_grid">KPI / Scorecard</option>
                    <option value="table">Tabel Keuangan / Data</option>
                    <option value="chart_bar">Grafik / Visualisasi</option>
                    <option value="bullets">Poin Strategis</option>
                    <option value="timeline">Timeline / Roadmap</option>
                    <option value="closing">Penutup / CTA</option>
                  </select>
                </div>
              </>
            )}

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">Tags Pencarian AI (pisahkan dengan koma)</label>
              <input
                type="text"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="keuangan, promo, minuman, modern, canva"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2 text-sm text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>
          </div>

          {!isAssetFile && (
            <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={extractImages}
                onChange={(e) => setExtractImages(e.target.checked)}
                className="rounded border-white/20 bg-black/40 accent-cyan-400"
              />
              <ImageIcon className="h-3.5 w-3.5 text-cyan-400" />
              Ekstrak gambar di dalam .pptx sekalian ke katalog aset AI (`naixte.asset_catalog`)
            </label>
          )}

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">{error}</div>
          )}

          <button
            type="submit"
            disabled={submitting || !file}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-lg hover:opacity-95 disabled:opacity-50 transition cursor-pointer"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
            {submitting
              ? 'Mengekstrak & menyimpan ke Supabase…'
              : isAssetFile
                ? 'Simpan Aset ke Katalog AI'
                : target === 'template'
                  ? 'Ekstrak & Simpan ke Database Template'
                  : 'Ekstrak & Buat Deck PPT Editan'}
          </button>
        </form>

        {/* Success Result */}
        {result && (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 space-y-3">
            <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
              <CheckCircle2 className="h-5 w-5" />
              <span>
                {result.kind === 'template'
                  ? `Template "${result.title}" berhasil diekstrak & masuk katalog AI!`
                  : result.kind === 'deck'
                    ? `Deck "${result.title}" siap diedit di Canvas!`
                    : `Aset "${result.title}" berhasil masuk naixte.asset_catalog!`}
              </span>
            </div>

            {result.summary && (
              <div className="grid grid-cols-5 gap-2 text-center">
                {[
                  { k: 'Slides', v: result.summary.slides },
                  { k: 'Teks', v: result.summary.texts },
                  { k: 'Shapes', v: result.summary.shapes },
                  { k: 'Gambar', v: result.summary.images },
                  { k: 'Tabel', v: result.summary.tables },
                ].map((s) => (
                  <div key={s.k} className="rounded-lg bg-black/30 p-2 border border-white/10">
                    <div className="text-base font-bold text-white">{s.v}</div>
                    <div className="text-[10px] text-zinc-400">{s.k}</div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-300">
              {result.code && (
                <span>
                  Kode MCP: <code className="text-cyan-300 font-mono">{result.code}</code>
                </span>
              )}
              {result.savedAssetCount ? <span>· {result.savedAssetCount} gambar ikut masuk Asset Catalog AI</span> : null}
              {result.url && (
                <Link
                  href={result.url}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition ml-auto"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Buka di Canvas Editor
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function NaixteImportPage() {
  return (
    <NaixteAuthGate>
      <ImportWorkspace />
    </NaixteAuthGate>
  )
}
