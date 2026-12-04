'use client'

import { useState } from 'react'
import { Award, CircleDashed, FileSpreadsheet, GitBranch, Loader2, Upload } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'
import { createImageElement, type AnyElement, type PageData } from '@/lib/types'
import { buildSketchCircleBrowser, parseSimpleCsvRows } from '@/naixte/client-pro-builders'

interface FishCategoryForm {
  name: string
  position: 'top' | 'bottom'
  lines: string
}

const DEFAULT_FISHBONE_CATS: FishCategoryForm[] = [
  {
    name: 'MAN',
    position: 'top',
    lines: 'Komunikasi KP tersebar di banyak grup * => Tidak ada struktur transfer skill *\nKurang skill operator baru => Tidak ada QC Fiberglass *',
  },
  {
    name: 'MATERIAL',
    position: 'top',
    lines: 'Bahan baku terlambat => Perlu buffer stock 2–3 bulan *\nMat/WR lembab => Belum ada rak penataan tertutup *',
  },
  {
    name: 'MACHINE',
    position: 'top',
    lines: 'Cetakan sering rusak => Tidak ada jadwal perawatan & usia pakai *\nRoller cepat aus => Tidak ada standar inspeksi mesin *',
  },
  {
    name: 'METHOD',
    position: 'bottom',
    lines: 'Tidak ada SOP produk custom => Tidak ada kontrol perubahan spesifikasi *\nCycle time fluktuatif => Layout gudang belum berbasis alur *',
  },
  {
    name: 'ENVIRONMENT',
    position: 'bottom',
    lines: 'Suhu & ventilasi tidak stabil => Tidak ada kontrol suhu area resin *\nArea sempit & tercampur => Tidak ada pemisahan zona produksi & kirim *',
  },
]

function parseCauseLines(raw: string) {
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [leftRaw, rightRaw] = line.split('=>')
      const highlight = leftRaw.includes('*')
      const text = leftRaw.replace(/\*/g, '').trim()
      if (rightRaw && rightRaw.trim()) {
        const rcHighlight = rightRaw.includes('*')
        return { text, highlight, rootCause: rightRaw.replace(/\*/g, '').trim(), rcHighlight }
      }
      return { text, highlight }
    })
}

export function NaixteFishboneTab({
  callProApi,
  busy,
  setBusy,
}: {
  callProApi: (payload: Record<string, unknown>) => Promise<Record<string, unknown>>
  busy: string | null
  setBusy: (val: string | null) => void
}) {
  const width = useEditorStore((s) => s.width)
  const height = useEditorStore((s) => s.height)
  const addElement = useEditorStore((s) => s.addElement)
  const pasteElements = useEditorStore((s) => s.pasteElements)

  const [effect, setEffect] = useState('Penurunan HPP')
  const [spineTitle, setSpineTitle] = useState('Root Cause Analysis — 5M Ishikawa')
  const [cats, setCats] = useState<FishCategoryForm[]>(DEFAULT_FISHBONE_CATS)
  const [sketchColor, setSketchColor] = useState('#DC2626')

  async function handleBuildFishbone() {
    setBusy('fishbone')
    try {
      const payloadCats = cats
        .map((c) => ({ name: c.name.trim() || 'KATEGORI', position: c.position, causes: parseCauseLines(c.lines) }))
        .filter((c) => c.causes.length > 0)
      const data = await callProApi({
        action: 'fishbone',
        effect,
        spineTitle,
        width,
        height,
        categories: payloadCats,
      })
      const els = Array.isArray(data.elements) ? (data.elements as AnyElement[]) : []
      if (els.length > 0) {
        pasteElements(els)
        toast({ title: 'Fishbone 5M terpasang!', description: `${els.length} elemen anti-tabrakan siap diedit.` })
      }
    } catch (err) {
      toast({ title: 'Gagal buat Fishbone', description: err instanceof Error ? err.message : 'Error', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  function handleAddSketchCircle() {
    const w = 240
    const h = 84
    const url = buildSketchCircleBrowser(w, h, sketchColor)
    addElement(
      createImageElement(url, w, h, {
        name: 'decor-sketch-highlight',
        x: Math.round((width - w) / 2),
        y: Math.round((height - h) / 2),
        width: w,
        height: h,
      })
    )
    toast({ title: 'Lingkaran Highlight ditambahkan', description: 'Geser & ubah ukuran di atas akar masalah.' })
  }

  return (
    <div className="space-y-3">
      <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-white/80 flex items-center gap-1.5">
            <CircleDashed size={13} className="text-rose-400" /> Stempel Highlight Root Cause
          </span>
          <input type="color" value={sketchColor} onChange={(e) => setSketchColor(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer" />
        </div>
        <button
          type="button"
          onClick={handleAddSketchCircle}
          className="w-full py-1.5 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-xs font-semibold text-white"
        >
          + Lingkaran Merah ke Kanvas
        </button>
      </div>

      <div className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">Form Fishbone 5M + 5-Why</p>
        <div className="grid grid-cols-2 gap-1.5">
          <div>
            <label className="text-[10px] text-white/55 block mb-0.5">Efek Utama (Kepala)</label>
            <input value={effect} onChange={(e) => setEffect(e.target.value)} className="w-full h-8 px-2 rounded-lg bg-black/30 border border-white/15 text-xs outline-none" />
          </div>
          <div>
            <label className="text-[10px] text-white/55 block mb-0.5">Judul Tulang Tengah</label>
            <input value={spineTitle} onChange={(e) => setSpineTitle(e.target.value)} className="w-full h-8 px-2 rounded-lg bg-black/30 border border-white/15 text-xs outline-none" />
          </div>
        </div>
        <p className="text-[10px] text-cyan-200/80 leading-snug">
          Format tiap baris: <code>Sebab =&gt; Akar 5-Why *</code> (tanda <code>*</code> = lingkari merah otomatis).
        </p>

        <div className="space-y-2">
          {cats.map((cat, idx) => (
            <div key={cat.name + idx} className="p-2 rounded-lg bg-black/25 border border-white/10 space-y-1">
              <div className="flex items-center justify-between gap-1.5">
                <input
                  value={cat.name}
                  onChange={(e) => {
                    const next = [...cats]
                    next[idx] = { ...cat, name: e.target.value }
                    setCats(next)
                  }}
                  className="bg-amber-300/20 text-amber-200 font-bold text-[11px] px-2 py-0.5 rounded w-32 outline-none"
                />
                <span className="text-[10px] text-white/45 uppercase">{cat.position}</span>
              </div>
              <textarea
                rows={2}
                value={cat.lines}
                onChange={(e) => {
                  const next = [...cats]
                  next[idx] = { ...cat, lines: e.target.value }
                  setCats(next)
                }}
                className="w-full p-1.5 rounded bg-black/30 border border-white/10 text-[11px] text-white/90 outline-none resize-none leading-snug"
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void handleBuildFishbone()}
          className="w-full h-10 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 hover:brightness-110 font-semibold text-xs text-white flex items-center justify-center gap-2 disabled:opacity-50"
        >
          {busy === 'fishbone' ? <Loader2 size={14} className="animate-spin" /> : <GitBranch size={14} />}
          Generate Fishbone 5M ke Kanvas
        </button>
      </div>
    </div>
  )
}

export function NaixteCertificateTab({
  callProApi,
  busy,
  setBusy,
}: {
  callProApi: (payload: Record<string, unknown>) => Promise<Record<string, unknown>>
  busy: string | null
  setBusy: (val: string | null) => void
}) {
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const appendPages = useEditorStore((s) => s.appendPages)
  const setCurrentPage = useEditorStore((s) => s.setCurrentPage)

  const [style, setStyle] = useState<'corporate-wave' | 'executive-gold' | 'minimal-modern'>('corporate-wave')
  const [primaryColor, setPrimaryColor] = useState('#334B8E')
  const [accentColor, setAccentColor] = useState('#E3262E')
  const [title, setTitle] = useState('APPRECIATE LETTER')
  const [recipient, setRecipient] = useState('{{name}}')
  const [bodyText, setBodyText] = useState(
    'Through mentoring, strategic guidance, and knowledge transfer during the Excellence Manufacturing System (EMS) implementation at PT Harapan Jaya Multi Bisnis, measurable operational excellence has been achieved.'
  )
  const [highlightMetric, setHighlightMetric] = useState('Total Measurable Efficiency: {{value}}')
  const [watermarkText, setWatermarkText] = useState('HARAPAN')
  const [cityDate, setCityDate] = useState('Makassar, 18 September 2026')
  const [signerName, setSignerName] = useState('Kurniawan Tanjung')
  const [signerTitle, setSignerTitle] = useState('Direktur Utama')
  const [signatureSrc, setSignatureSrc] = useState('')

  const [csvText, setCsvText] = useState(
    'name,value\nAhmat Badrun Ni\'am,IDR Rp2.542.129.452\nBudi Santoso,IDR Rp1.180.000.000\nSiti Rahmawati,IDR Rp940.500.000'
  )

  function handleSigUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setSignatureSrc(reader.result)
    }
    reader.readAsDataURL(file)
  }

  async function handleCreateCertificate() {
    setBusy('cert')
    try {
      const data = await callProApi({
        action: 'certificate',
        width: 1754,
        height: 1240,
        style,
        primaryColor,
        accentColor,
        title,
        recipient,
        bodyText,
        highlightMetric,
        watermarkText,
        watermarkSubtext: 'BRANDS',
        cityDate,
        signerName,
        signerTitle,
        signatureSrc: signatureSrc || undefined,
      })
      if (data.page) {
        appendPages([data.page as PageData])
        setCurrentPage(pages.length)
        toast({ title: 'Sertifikat A4 Landscape dibuat!', description: 'Gunakan Bulk CSV di bawah untuk menggandakan banyak penerima.' })
      }
    } catch (err) {
      toast({ title: 'Gagal buat sertifikat', description: err instanceof Error ? err.message : 'Error', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  async function handleBulkCsv() {
    const activePage = pages[currentPage]
    if (!activePage) return
    const rows = parseSimpleCsvRows(csvText)
    if (rows.length === 0) {
      toast({ title: 'CSV kosong', description: 'Pastikan baris 1 header (mis. name,value) dan minimal 1 baris data.', variant: 'destructive' })
      return
    }
    setBusy('bulk-csv')
    try {
      const data = await callProApi({
        action: 'bulk_csv',
        page: activePage,
        rows,
      })
      const newPages = Array.isArray(data.pages) ? (data.pages as PageData[]) : []
      if (newPages.length > 0) {
        appendPages(newPages)
        setCurrentPage(pages.length)
        toast({ title: `${newPages.length} Sertifikat massal dibuat!`, description: 'Placeholder {{...}} otomatis terisi dari CSV.' })
      }
    } catch (err) {
      toast({ title: 'Gagal Bulk CSV', description: err instanceof Error ? err.message : 'Error', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">Builder Sertifikat (A4 Landscape)</p>
        <div className="grid grid-cols-3 gap-1">
          {[
            { id: 'corporate-wave', label: 'Wave' },
            { id: 'executive-gold', label: 'Gold' },
            { id: 'minimal-modern', label: 'Modern' },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStyle(s.id as typeof style)}
              className={cn(
                'py-1.5 rounded-lg text-[11px] font-semibold border',
                style === s.id ? 'bg-violet-600/30 border-violet-400 text-white' : 'bg-white/[0.03] border-white/10 text-white/60'
              )}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 text-[11px] text-white/65">
          <label className="flex items-center gap-1">
            Primer <input type="color" value={primaryColor} onChange={(e) => setPrimaryColor(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer" />
          </label>
          <label className="flex items-center gap-1">
            Aksen <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer" />
          </label>
          <input value={watermarkText} onChange={(e) => setWatermarkText(e.target.value)} placeholder="Watermark" className="flex-1 h-7 px-2 rounded bg-black/30 border border-white/15 text-[11px] outline-none" />
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Judul Sertifikat" className="h-8 px-2 rounded-lg bg-black/30 border border-white/15 text-xs outline-none" />
          <input value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="Penerima / {{name}}" className="h-8 px-2 rounded-lg bg-black/30 border border-white/15 text-xs outline-none" />
        </div>
        <textarea rows={2} value={bodyText} onChange={(e) => setBodyText(e.target.value)} className="w-full p-2 rounded-lg bg-black/30 border border-white/15 text-[11px] outline-none resize-none" />
        <input value={highlightMetric} onChange={(e) => setHighlightMetric(e.target.value)} placeholder="Angka highlight bold / {{value}}" className="w-full h-8 px-2 rounded-lg bg-black/30 border border-white/15 text-xs outline-none" />

        <div className="grid grid-cols-2 gap-1.5">
          <input value={cityDate} onChange={(e) => setCityDate(e.target.value)} placeholder="Kota, Tanggal" className="h-8 px-2 rounded-lg bg-black/30 border border-white/15 text-[11px] outline-none" />
          <input value={signerName} onChange={(e) => setSignerName(e.target.value)} placeholder="Nama Penandatangan" className="h-8 px-2 rounded-lg bg-black/30 border border-white/15 text-[11px] outline-none" />
        </div>
        <div className="flex items-center gap-1.5">
          <input value={signerTitle} onChange={(e) => setSignerTitle(e.target.value)} placeholder="Jabatan" className="flex-1 h-8 px-2 rounded-lg bg-black/30 border border-white/15 text-[11px] outline-none" />
          <label className="px-2.5 h-8 rounded-lg bg-white/10 hover:bg-white/15 text-[10px] font-semibold flex items-center gap-1 cursor-pointer shrink-0">
            <Upload size={12} /> {signatureSrc ? 'TTD OK' : 'Upload TTD'}
            <input type="file" accept="image/png,image/svg+xml" onChange={handleSigUpload} className="hidden" />
          </label>
        </div>

        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void handleCreateCertificate()}
          className="w-full h-9 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 hover:brightness-110 font-semibold text-xs text-white flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {busy === 'cert' ? <Loader2 size={14} className="animate-spin" /> : <Award size={14} />}
          + Buat Halaman Sertifikat A4
        </button>
      </div>

      {/* Bulk CSV Mail-Merge */}
      <div className="space-y-2 pt-3 border-t border-white/10">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55 flex items-center gap-1.5">
          <FileSpreadsheet size={13} className="text-emerald-300" /> Bulk Mail-Merge CSV (Sertifikat Massal)
        </p>
        <p className="text-[10px] text-white/55 leading-snug">
          Tempel CSV berisi kolom yang cocok dengan <code>{'{{name}}'}</code> / <code>{'{{value}}'}</code> pada slide aktif:
        </p>
        <textarea
          rows={4}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          className="w-full p-2 rounded-lg bg-black/30 border border-white/15 text-[11px] font-mono outline-none resize-none"
        />
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => void handleBulkCsv()}
          className="w-full h-9 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-semibold text-xs text-white flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {busy === 'bulk-csv' ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
          Generate Semua Baris CSV ({parseSimpleCsvRows(csvText).length} penerima)
        </button>
      </div>
    </div>
  )
}
