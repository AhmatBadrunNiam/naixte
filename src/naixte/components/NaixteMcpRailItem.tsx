'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Activity,
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  LayoutGrid,
  Loader2,
  Lock,
  Palette,
  Plug,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Unlock,
  Wrench,
  X,
} from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { useAppStore } from '@/store/app-store'
import { cn } from '@/lib/utils'
import { Tip } from '@/components/editor/tooltip'

interface BrandSwatchItem {
  id: string
  name: string
  description: string
  palette: {
    bg: string
    surface: string
    primary: string
    secondary: string
    accent: string
    text: string
  }
}

interface ConnectorPayload {
  ok: boolean
  user: { id: string; username: string }
  endpointUrl: string
  operatorTokenEnabled: boolean
  capabilities: { tools: number; resources: number; prompts: number; liveSync: boolean }
  counts: { templates: number; brands: number; assets: number }
  brands?: BrandSwatchItem[]
  governance?: {
    designId: string
    brandId: string
    brandLocked: boolean
    approvalStatus: 'draft' | 'review' | 'approved'
    approvalNote: string
    approvedBy: string | null
    approvedAt: string | null
    audit: {
      brandId: string
      brandName: string
      score: number
      compliant: boolean
      issueCount: number
      issues: { slide: number; kind: string; label: string }[]
    }
  } | null
  activeWorksheet: { designId: string; title: string; slideCount: number; updatedAt: string } | null
  mcpKeys: { id: string; label: string; scopes: string; createdAt: string; lastUsedAt: string | null }[]
  recentActivity: {
    id: number
    actorKind: string
    toolName: string
    designId: string | null
    snapshotVersionId: string | null
    summary: string
    createdAt: string
  }[]
  skillMarkdown: string
}

type ConnectorTab = 'studio' | 'connect' | 'tools' | 'skill' | 'activity'
type HarnessKind = 'antigravity' | 'claude' | 'cursor' | 'codex'

const QUICK_REFLOW_LAYOUTS = [
  { id: 'bento_grid', label: 'Bento Grid', hint: 'Kartu ber-icon' },
  { id: 'waterfall_bridge', label: 'Waterfall Bridge', hint: 'Jembatan keuangan' },
  { id: 'radar_chart', label: 'Radar Chart', hint: 'Multi-dimensi' },
  { id: 'metrics_chart', label: 'KPI + Chart', hint: 'Metrik + grafik' },
  { id: 'kpi_grid', label: 'KPI Grid', hint: '3–4 metrik' },
  { id: 'table', label: 'Tabel Data', hint: 'Baris & kolom' },
  { id: 'bullets', label: 'Bullets', hint: 'Poin lapang' },
  { id: 'two_column', label: '2 Kolom', hint: 'Perbandingan' },
  { id: 'comparison_matrix', label: '3 Pilar Matrix', hint: 'Opsi / paket' },
  { id: 'timeline', label: 'Timeline', hint: 'Roadmap fase' },
  { id: 'split_hero', label: 'Split 50/50', hint: 'Narasi + visual' },
  { id: 'golden_circle', label: 'Golden Circle', hint: 'Why / How / What' },
  { id: 'agenda', label: 'Agenda', hint: 'Daftar bernomor' },
  { id: 'quote', label: 'Quote', hint: 'Pernyataan inti' },
  { id: 'closing', label: 'Closing', hint: 'Penutup & CTA' },
] as const

const MCP_TOOLS_CATALOG = [
  { name: 'naixte_get_active_worksheet', desc: 'Baca ID & outline lembar kerja yang sedang terbuka di browser' },
  { name: 'naixte_ai_deck_assist', desc: 'Asisten AI 1-shot seluruh deck: extract/batch teks, speaker notes, & audit QA + auto-fix' },
  { name: 'naixte_import_pdf', desc: 'Konversi PDF (base64 / URL) menjadi slide NAIXTE yang bisa diedit penuh' },
  { name: 'naixte_repair_imported_deck', desc: 'Bersihkan hasil impor PDF bermasalah (kotak glyph, kontras, kartu bertumpuk)' },
  { name: 'naixte_catalog_search', desc: 'Cari 382+ template, 562+ icon/aset, & 14 tema (incl. CFO Navy)' },
  { name: 'naixte_list_fonts', desc: 'Cari 369 Google Fonts berdasarkan kategori (serif/display/sans/script)' },
  { name: 'naixte_list_media', desc: 'Daftar foto upload dari panel Uploads browser (/api/media/<id>)' },
  { name: 'naixte_upload_media', desc: 'Ingest gambar PNG/JPEG/WebP (URL atau base64 s.d. 12 MB)' },
  { name: 'naixte_image_process', desc: 'Proses foto server-side: duotone, fade, cutout, clip circle, grain' },
  { name: 'naixte_image_edit', desc: 'Edit foto AI & hapus background via provider aktif' },
  { name: 'naixte_generate_image', desc: 'Generate gambar AI via BYOK/Admin provider ke /api/media/<id>' },
  { name: 'naixte_stock_photo_search', desc: 'Cari stok foto Pexels/Pixabay + auto-ingest' },
  { name: 'naixte_deck_list', desc: 'Daftar semua PPT milik akun dalam format ringkas' },
  { name: 'naixte_deck_outline', desc: 'Baca struktur teks, slot, element ID, & snapshot rollback' },
  { name: 'naixte_build_deck_batch', desc: 'Bangun 1–30 slide PPT 1-shot (17 layout + motion_preset)' },
  { name: 'naixte_compose_freeform', desc: 'Susun poster, Fishbone 5M, 15 bagan, sertifikat, mockup 3D, stempel 360°' },
  { name: 'naixte_animate_deck', desc: 'Koreografi 6 Motion Presets, 32 efek (KPI count_up, blur_in, loop) & 17 transisi' },
  { name: 'naixte_patch_slides', desc: 'Edit teks/notes/sel tabel, tambah/ubah/hapus elemen secara presisi + snapshot rollback' },
  { name: 'naixte_rollback_deck', desc: 'Kembalikan lembar kerja ke versi snapshot sebelumnya (live)' },
  { name: 'naixte_inspect_slide', desc: 'QA layout 0-token + auto_fix + peta elemen + PNG vision (s.d. 6 slide)' },
  { name: 'naixte_comments', desc: 'Pin, balas, dan selesaikan komentar langsung di kanvas' },
  { name: 'naixte_export_deck', desc: 'Ekspor headless server-side ke PPTX, SVG, atau PNG' },
  { name: 'naixte_deck_manage', desc: 'Copy, merge, Slide Master (nomor halaman/footer), duplikat/susun/hapus slide, & folder' },
  { name: 'naixte_find_replace_text', desc: 'Cari & ganti teks massal di seluruh slide, bentuk, tabel, dan grup' },
  { name: 'naixte_color_ops', desc: 'Ekstrak & ganti warna (Change All / No Fill) serta ganti font global seluruh deck' },
  { name: 'naixte_power_edit', desc: 'Align/distribute/group/lock, PowerClip, full-res crop, update chart, tidy-up, & batch style' },
  { name: 'naixte_resize_deck', desc: 'Smart Resize proporsional (16:9 ↔ A4 ↔ 4:5 ↔ 9:16 ↔ custom)' },
  { name: 'naixte_bulk_fill', desc: 'Mail-merge massal template {{placeholder}} dari data baris' },
  { name: 'naixte_retheme_deck', desc: '1-klik ganti tema seluruh deck (warna, kartu, tabel, grafik, font)' },
  { name: 'naixte_reflow_slide', desc: 'Ubah bentuk 1 slide across 17 layout (bento, waterfall, radar, golden_circle, dll.)' },
  { name: 'naixte_brand_guard', desc: 'Audit kepatuhan Brand Kit (0–100%), Brand Lock, & Auto-Fix' },
  { name: 'naixte_deck_approval', desc: 'Atur status persetujuan deck (Draft → Review → Approved + snapshot)' },
  { name: 'naixte_save_asset', desc: 'Simpan ilustrasi SVG vektor / icon / foto ke katalog aset AI' },
  { name: 'naixte_brand_upsert', desc: 'Simpan/ubah Brand Kit (palet, font, format Rupiah)' },
  { name: 'naixte_template_register', desc: 'Daftarkan template baru ke katalog terindeks AI' },
]

function buildHarnessConfig(harness: HarnessKind, endpointUrl: string, token: string): string {
  const bearer = token || 'PASTE_YOUR_CVX_TOKEN_HERE'
  if (harness === 'codex') {
    return `[mcp_servers.naixte]
url = "${endpointUrl}"
bearer_token_env_var = "NAIXTE_MCP_TOKEN"

# Set di terminal / environment sebelum menjalankan Codex:
# NAIXTE_MCP_TOKEN="${bearer}"`
  }

  const serverEntry =
    harness === 'antigravity'
      ? {
          serverUrl: endpointUrl,
          headers: { Authorization: `Bearer ${bearer}` },
        }
      : {
          type: 'http',
          url: endpointUrl,
          headers: { Authorization: `Bearer ${bearer}` },
        }

  return JSON.stringify(
    {
      mcpServers: {
        naixte: serverEntry,
      },
    },
    null,
    2
  )
}

let lastActiveWorksheetSyncKey = ''

/**
 * Mounted right below `Apps` in LeftRail (1-line upstream-safe hook).
 *
 * 1) Keeps `naixte.active_worksheets` synchronized with the currently open canvas
 *    so AI Desktop Harnesses automatically know which worksheet Pak Ahmat is viewing.
 * 2) Opens the NAIXTE MCP Connector Drawer (1-click token mint, desktop harness configs,
 *    built-in SKILL.md download/copy, tool/resource list, and live AI activity + rollback).
 */
export function NaixteMcpRailItem({ vertical = true }: { vertical?: boolean }) {
  const designId = useEditorStore((s) => s.designId)
  const designName = useEditorStore((s) => s.designName)
  const slideCount = useEditorStore((s) => s.pages.length)
  const currentPage = useEditorStore((s) => s.currentPage)
  const openEditor = useAppStore((s) => s.openEditor)

  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<ConnectorTab>('studio')
  const [harness, setHarness] = useState<HarnessKind>('antigravity')
  const [data, setData] = useState<ConnectorPayload | null>(null)
  const [loading, setLoading] = useState(false)
  const [minting, setMinting] = useState(false)
  const [freshToken, setFreshToken] = useState<string>('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [actionMsg, setActionMsg] = useState<string | null>(null)
  const [rollingBack, setRollingBack] = useState<string | null>(null)
  const [applyingStudio, setApplyingStudio] = useState<string | null>(null)
  const [approvalNote, setApprovalNote] = useState('')

  const tokenStorageKey = data?.user?.id ? `naixte_mcp_token:${data.user.id}` : null

  // Always keep active worksheet registered in Supabase whenever design changes (deduped across StrictMode double-mounts)
  useEffect(() => {
    if (!designId) return
    const syncKey = `${designId}|${designName || 'Untitled design'}|${slideCount}`
    if (lastActiveWorksheetSyncKey === syncKey) return
    const timer = window.setTimeout(() => {
      if (lastActiveWorksheetSyncKey === syncKey) return
      lastActiveWorksheetSyncKey = syncKey
      void fetch('/api/naixte/connector', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_active_worksheet',
          designId,
          title: designName || 'Untitled design',
          slideCount,
        }),
      }).catch(() => {
        if (lastActiveWorksheetSyncKey === syncKey) lastActiveWorksheetSyncKey = ''
      })
    }, 400)
    return () => window.clearTimeout(timer)
  }, [designId, designName, slideCount])

  // Mutual exclusion with Pro Studio drawer + Escape key closes drawer cleanly
  useEffect(() => {
    const onOtherDrawer = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== 'mcp') setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('naixte:drawer-open', onOtherDrawer)
    if (open) window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('naixte:drawer-open', onOtherDrawer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const loadConnector = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      try {
        const qs = designId ? `?designId=${encodeURIComponent(designId)}` : ''
        const res = await fetch(`/api/naixte/connector${qs}`, { cache: 'no-store' })
        if (res.ok) {
          const json = (await res.json()) as ConnectorPayload
          setData(json)
        }
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [designId]
  )

  // Load when drawer opens + live poll activity every 5s while open
  useEffect(() => {
    if (!open) return
    let cancelled = false
    const qs = designId ? `?designId=${encodeURIComponent(designId)}` : ''
    const poll = () => {
      if (typeof document !== 'undefined' && document.hidden) return
      void fetch(`/api/naixte/connector${qs}`, { cache: 'no-store' })
        .then((res) => (res.ok ? (res.json() as Promise<ConnectorPayload>) : null))
        .then((json) => {
          if (!cancelled && json) {
            setData(json)
            if (json.user?.id) {
              try {
                const saved = window.sessionStorage.getItem(`naixte_mcp_token:${json.user.id}`)
                if (saved && saved.startsWith('cvx_')) setFreshToken((prev) => prev || saved)
              } catch {
                // ignore storage errors
              }
            }
          }
        })
        .catch(() => {})
    }
    poll()
    const interval = window.setInterval(poll, 5000)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [designId, open])

  const copyText = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800)
    } catch {
      setActionMsg('Gagal copy otomatis — silakan pilih & salin manual.')
    }
  }, [])

  const mintToken = useCallback(async (): Promise<string | null> => {
    setMinting(true)
    setActionMsg(null)
    try {
      const label = `NAIXTE Desktop MCP ${new Date().toISOString().slice(5, 16).replace('T', ' ')}`
      const res = await fetch('/api/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label, scopes: ['all'] }),
      })
      const json = (await res.json().catch(() => ({}))) as { key?: string; error?: string }
      if (!res.ok || !json.key) {
        setActionMsg(json.error || 'Gagal membuat token MCP.')
        return null
      }
      setFreshToken(json.key)
      if (tokenStorageKey && typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem(tokenStorageKey, json.key)
        } catch {
          // ignore storage quota errors
        }
      }
      setActionMsg('Token MCP otomatis diisi ke Config di bawah (tersimpan selama sesi login ini).')
      void loadConnector(true)
      return json.key
    } catch {
      setActionMsg('Koneksi gagal saat membuat token MCP.')
      return null
    } finally {
      setMinting(false)
    }
  }, [loadConnector, tokenStorageKey])

  const handleMintKey = useCallback(async () => {
    await mintToken()
  }, [mintToken])

  const handleCopyConfigSmart = useCallback(async () => {
    let tokenToUse = freshToken
    if (!tokenToUse) {
      const minted = await mintToken()
      if (!minted) return
      tokenToUse = minted
    }
    const resolvedEndpoint =
      data?.endpointUrl ||
      (typeof window !== 'undefined' ? `${window.location.origin}/api/naixte/mcp` : 'http://localhost:3000/api/naixte/mcp')
    const snippet = buildHarnessConfig(harness, resolvedEndpoint, tokenToUse)
    await copyText('config', snippet)
  }, [copyText, data?.endpointUrl, freshToken, harness, mintToken])

  const handleDownloadSkill = useCallback(() => {
    const markdown = data?.skillMarkdown
    if (!markdown) return
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'SKILL.md'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }, [data])

  const handleOpenDesign = useCallback(
    async (targetId: string) => {
      try {
        const res = await fetch(`/api/designs/${encodeURIComponent(targetId)}`, { cache: 'no-store' })
        if (!res.ok) {
          setActionMsg('Deck tidak ditemukan atau sudah dihapus.')
          return
        }
        const design = await res.json()
        if (design && Array.isArray(design.pages)) {
          openEditor(design)
          setActionMsg(`Membuka "${design.name}" di lembar kerja.`)
        }
      } catch {
        setActionMsg('Gagal membuka deck.')
      }
    },
    [openEditor]
  )

  const handleRollback = useCallback(
    async (targetDesignId: string, versionId: string) => {
      setRollingBack(versionId)
      setActionMsg(null)
      try {
        const res = await fetch('/api/naixte/connector', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'rollback', designId: targetDesignId, versionId }),
        })
        const json = (await res.json().catch(() => ({}))) as { ok?: boolean; restoredLabel?: string; error?: string }
        if (!res.ok || !json.ok) {
          setActionMsg(json.error || 'Rollback gagal.')
          return
        }
        setActionMsg(`Rollback berhasil ke "${json.restoredLabel}" (canvas ter-update live).`)
        void loadConnector(true)
      } finally {
        setRollingBack(null)
      }
    },
    [loadConnector]
  )

  const handleRethemeDeck = useCallback(
    async (brandId: string, brandName: string) => {
      if (!designId) {
        setActionMsg('Buka lembar kerja dulu sebelum mengganti tema.')
        return
      }
      setApplyingStudio(`theme:${brandId}`)
      setActionMsg(null)
      try {
        const res = await fetch('/api/naixte/connector', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'retheme_deck', designId, brandId }),
        })
        const json = (await res.json().catch(() => ({}))) as { ok?: boolean; slides?: number; error?: string }
        if (!res.ok || !json.ok) {
          setActionMsg(json.error || 'Gagal mengganti tema deck.')
          return
        }
        setActionMsg(`Seluruh ${json.slides ?? slideCount} slide diganti ke tema "${brandName}" (auto-snapshot tersimpan di tab Live AI).`)
        void loadConnector(true)
      } finally {
        setApplyingStudio(null)
      }
    },
    [designId, loadConnector, slideCount]
  )

  const handleReflowSlide = useCallback(
    async (targetLayout: string, label: string) => {
      if (!designId) {
        setActionMsg('Buka lembar kerja dulu sebelum mengubah layout slide.')
        return
      }
      setApplyingStudio(`layout:${targetLayout}`)
      setActionMsg(null)
      try {
        const res = await fetch('/api/naixte/connector', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reflow_slide', designId, slideIndex: currentPage, targetLayout }),
        })
        const json = (await res.json().catch(() => ({}))) as { ok?: boolean; slide?: number; error?: string }
        if (!res.ok || !json.ok) {
          setActionMsg(json.error || 'Gagal mengubah layout slide.')
          return
        }
        setActionMsg(`Slide #${json.slide ?? currentPage + 1} diubah ke layout "${label}" secara live (bisa Rollback di tab Live AI).`)
        void loadConnector(true)
      } finally {
        setApplyingStudio(null)
      }
    },
    [currentPage, designId, loadConnector]
  )

  const handleToggleBrandLock = useCallback(async () => {
    if (!designId) return
    const nextLocked = !(data?.governance?.brandLocked ?? false)
    setApplyingStudio('brand-lock')
    setActionMsg(null)
    try {
      const res = await fetch('/api/naixte/connector', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_brand_lock',
          designId,
          locked: nextLocked,
          brandId: data?.governance?.brandId,
        }),
      })
      if (res.ok) {
        setActionMsg(nextLocked ? 'Brand Lock diaktifkan — persetujuan deck akan memverifikasi kepatuhan brand.' : 'Brand Lock dinonaktifkan.')
        void loadConnector(true)
      }
    } finally {
      setApplyingStudio(null)
    }
  }, [data?.governance?.brandId, data?.governance?.brandLocked, designId, loadConnector])

  const handleSetApproval = useCallback(
    async (status: 'draft' | 'review' | 'approved') => {
      if (!designId) return
      setApplyingStudio(`approval:${status}`)
      setActionMsg(null)
      try {
        const res = await fetch('/api/naixte/connector', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'set_approval', designId, status, note: approvalNote }),
        })
        const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string }
        if (!res.ok || !json.ok) {
          setActionMsg(json.error || 'Gagal memperbarui status persetujuan.')
          return
        }
        setActionMsg(
          status === 'approved'
            ? 'Deck disetujui (APPROVED) dan Approved Snapshot otomatis disimpan!'
            : `Status deck diperbarui menjadi "${status.toUpperCase()}".`
        )
        void loadConnector(true)
      } finally {
        setApplyingStudio(null)
      }
    },
    [approvalNote, designId, loadConnector]
  )

  const endpointUrl = useMemo(() => {
    if (data?.endpointUrl) return data.endpointUrl
    if (typeof window !== 'undefined') return `${window.location.origin}/api/naixte/mcp`
    return 'http://localhost:3000/api/naixte/mcp'
  }, [data?.endpointUrl])

  const configSnippet = useMemo(
    () => buildHarnessConfig(harness, endpointUrl, freshToken),
    [harness, endpointUrl, freshToken]
  )

  const quickPrompt = useMemo(
    () =>
      `Gunakan MCP naixte (baca resource naixte://skill/operator dan panggil naixte_get_active_worksheet). Kerjakan langsung di lembar kerja aktif saya${
        designId ? ` (design_id: ${designId})` : ''
      } menggunakan template & brand dari katalog NAIXTE.`,
    [designId]
  )

  return (
    <>
      <Tip label="MCP Connector & AI Skill" side={vertical ? 'right' : 'top'}>
        <button
          type="button"
          onClick={() =>
            setOpen((v) => {
              const next = !v
              if (next) window.dispatchEvent(new CustomEvent('naixte:drawer-open', { detail: 'mcp' }))
              return next
            })
          }
          className={cn(
            'relative flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer',
            vertical ? 'w-[72px] h-[72px] rounded-2xl mt-0.5' : 'w-16 h-11 shrink-0 rounded-xl',
            open
              ? 'bg-gradient-to-br from-cyan-500/25 to-violet-600/30 text-cyan-200 ring-1 ring-cyan-400/50'
              : 'text-cyan-300/80 hover:text-white hover:bg-white/[0.06]'
          )}
          aria-label="MCP Connector"
          aria-pressed={open}
        >
          <span className="absolute top-2.5 right-3.5 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          <Plug size={21} strokeWidth={open ? 2.2 : 1.9} />
          <span className="text-[10px] font-semibold leading-none tracking-tight">MCP AI</span>
        </button>
      </Tip>

      {open && typeof document !== 'undefined' && createPortal(
        <aside
          aria-label="NAIXTE MCP Connector"
          className="fixed left-[72px] top-[52px] bottom-0 z-40 w-[390px] max-w-[calc(100vw-72px)] bg-[#1B1D26] border-r border-white/10 shadow-2xl flex flex-col text-zinc-100"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 bg-[#161822]">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-cyan-400 to-violet-600 flex items-center justify-center shrink-0">
                <Sparkles className="h-4 w-4 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-sm font-bold text-white truncate">NAIXTE MCP Connector</h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    LIVE
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 truncate">
                  {data ? `${data.capabilities.tools} Tools · ${data.counts.templates} Templates · Live Sync` : 'Menghubungkan status…'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void loadConnector(false)}
                title="Refresh status"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Tutup panel"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="grid grid-cols-5 gap-1 p-2 border-b border-white/10 bg-[#181A24]">
            {(
              [
                { id: 'studio', label: 'Studio', icon: Palette },
                { id: 'connect', label: 'Koneksi', icon: Plug },
                { id: 'tools', label: 'Tools', icon: Wrench },
                { id: 'skill', label: 'Skill', icon: BookOpen },
                { id: 'activity', label: 'Live AI', icon: Activity },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  'flex items-center justify-center gap-1 rounded-lg py-1.5 text-[10px] font-medium transition cursor-pointer',
                  tab === t.id ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40' : 'text-zinc-400 hover:text-white hover:bg-white/5'
                )}
              >
                <t.icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            ))}
          </div>

          {actionMsg && (
            <div className="mx-3 mt-3 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-[11px] text-cyan-200">
              {actionMsg}
            </div>
          )}

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 cv-scroll-dark">
            {tab === 'studio' && (
              <>
                {/* Brand Guard & Approval Governance */}
                {data?.governance && (
                  <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-3">
                    {/* Brand Guard Header */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <ShieldCheck
                          className={cn(
                            'h-4 w-4 shrink-0',
                            data.governance.audit.compliant ? 'text-emerald-400' : 'text-amber-400'
                          )}
                        />
                        <span className="text-xs font-semibold text-white truncate">
                          Brand Guard: {data.governance.audit.score}%
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(applyingStudio)}
                        onClick={() => void handleToggleBrandLock()}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold border transition cursor-pointer',
                          data.governance.brandLocked
                            ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                            : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
                        )}
                      >
                        {data.governance.brandLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                        {data.governance.brandLocked ? 'Locked' : 'Unlock'}
                      </button>
                    </div>

                    {!data.governance.audit.compliant && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 space-y-1.5">
                        <p className="text-[10px] text-amber-200">
                          {data.governance.audit.issueCount} elemen di luar tema{' '}
                          <strong>{data.governance.audit.brandName}</strong>.
                        </p>
                        <button
                          type="button"
                          disabled={Boolean(applyingStudio)}
                          onClick={() =>
                            void handleRethemeDeck(data.governance!.brandId, data.governance!.audit.brandName)
                          }
                          className="w-full rounded-md bg-amber-400 px-2 py-1 text-[10px] font-bold text-slate-950 hover:bg-amber-300 cursor-pointer"
                        >
                          1-Klik Auto-Fix ke Brand Kit
                        </button>
                      </div>
                    )}

                    {/* Approval Workflow */}
                    <div className="pt-2 border-t border-white/10 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-zinc-200">Status Persetujuan Deck</span>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] font-bold uppercase',
                            data.governance.approvalStatus === 'approved'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : data.governance.approvalStatus === 'review'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-zinc-500/20 text-zinc-300'
                          )}
                        >
                          {data.governance.approvalStatus}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={approvalNote}
                        onChange={(e) => setApprovalNote(e.target.value)}
                        placeholder={data.governance.approvalNote || 'Catatan review / persetujuan (opsional)'}
                        className="w-full rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11px] text-white placeholder:text-zinc-500 focus:border-cyan-400 focus:outline-none"
                      />
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'draft', label: 'Draft' },
                            { id: 'review', label: 'In Review' },
                            { id: 'approved', label: 'Approve' },
                          ] as const
                        ).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            disabled={Boolean(applyingStudio)}
                            onClick={() => void handleSetApproval(st.id)}
                            className={cn(
                              'rounded-lg py-1.5 text-[10px] font-semibold transition cursor-pointer disabled:opacity-50',
                              data.governance?.approvalStatus === st.id
                                ? st.id === 'approved'
                                  ? 'bg-emerald-500 text-slate-950'
                                  : st.id === 'review'
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-white/20 text-white'
                                : 'bg-white/5 text-zinc-300 hover:bg-white/10'
                            )}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* 1-Click Switch Layout for Active Slide */}
                <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <LayoutGrid className="h-3.5 w-3.5 text-cyan-400" />
                      <p className="text-xs font-semibold text-white">Switch Layout — Slide #{currentPage + 1}</p>
                    </div>
                    <span className="text-[10px] text-zinc-400">Tanpa ketik ulang</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {QUICK_REFLOW_LAYOUTS.map((item) => {
                      const busy = applyingStudio === `layout:${item.id}`
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={Boolean(applyingStudio)}
                          onClick={() => void handleReflowSlide(item.id, item.label)}
                          className="flex flex-col items-start rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-left hover:border-cyan-400/50 hover:bg-cyan-500/10 disabled:opacity-50 transition cursor-pointer"
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="text-[11px] font-semibold text-white">{item.label}</span>
                            {busy && <Loader2 className="h-3 w-3 animate-spin text-cyan-300" />}
                          </div>
                          <span className="text-[10px] text-zinc-400">{item.hint}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* 1-Click Re-Theme Entire Deck */}
                <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <Palette className="h-3.5 w-3.5 text-violet-400" />
                      <p className="text-xs font-semibold text-white">
                        Re-Theme Seluruh Deck ({slideCount} Slide)
                      </p>
                    </div>
                    <span className="text-[10px] text-zinc-400">{data?.brands?.length ?? 13} tema</span>
                  </div>

                  <div className="space-y-1.5">
                    {(data?.brands ?? []).map((b) => {
                      const busy = applyingStudio === `theme:${b.id}`
                      return (
                        <button
                          key={b.id}
                          type="button"
                          disabled={Boolean(applyingStudio)}
                          onClick={() => void handleRethemeDeck(b.id, b.name)}
                          className="w-full flex items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-left hover:border-violet-400/50 hover:bg-violet-500/10 disabled:opacity-50 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{b.name}</p>
                            <p className="text-[10px] text-zinc-400 truncate">{b.description}</p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {busy ? (
                              <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
                            ) : (
                              <>
                                <span
                                  className="h-4 w-4 rounded-full border border-white/25"
                                  style={{ backgroundColor: b.palette.bg }}
                                  title="Background"
                                />
                                <span
                                  className="h-4 w-4 rounded-full border border-white/25"
                                  style={{ backgroundColor: b.palette.primary }}
                                  title="Primary"
                                />
                                <span
                                  className="h-4 w-4 rounded-full border border-white/25"
                                  style={{ backgroundColor: b.palette.accent }}
                                  title="Accent"
                                />
                              </>
                            )}
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </>
            )}

            {tab === 'connect' && (
              <>
                {/* Active Worksheet Card */}
                <div className="rounded-xl border border-white/10 bg-black/25 p-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                      Lembar Kerja Aktif (Live Sync)
                    </span>
                    <span className="text-[10px] text-emerald-400">Auto-tracked</span>
                  </div>
                  <p className="text-xs font-medium text-white truncate">{designName || 'Untitled design'}</p>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <code className="text-[11px] text-zinc-400 truncate">ID: {designId || '—'}</code>
                    {designId && (
                      <button
                        type="button"
                        onClick={() => void copyText('designId', designId)}
                        className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[10px] text-zinc-200 hover:bg-white/15 cursor-pointer"
                      >
                        {copiedId === 'designId' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                        Copy ID
                      </button>
                    )}
                  </div>
                </div>

                {/* 1-Click Token Generator */}
                <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-semibold text-white">1. Token Akses Akun (MCP)</p>
                      <p className="text-[11px] text-zinc-400">
                        Aktif: {data?.mcpKeys.length ?? 0} key personal · scoped ke akun Anda
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={minting}
                      onClick={() => void handleMintKey()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-95 disabled:opacity-60 cursor-pointer"
                    >
                      {minting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
                      Buat Token
                    </button>
                  </div>
                  {freshToken && (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[10px] font-semibold text-emerald-300">Token baru (simpan sekarang):</span>
                        <button
                          type="button"
                          onClick={() => void copyText('token', freshToken)}
                          className="inline-flex items-center gap-1 text-[10px] text-emerald-200 hover:text-white cursor-pointer"
                        >
                          {copiedId === 'token' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          Copy
                        </button>
                      </div>
                      <code className="block break-all text-[10px] text-emerald-100">{freshToken}</code>
                    </div>
                  )}
                </div>

                {/* Desktop Harness Config */}
                <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-white">2. Config AI Harness Desktop</p>
                    <button
                      type="button"
                      disabled={minting}
                      onClick={() => void handleCopyConfigSmart()}
                      className="inline-flex items-center gap-1 rounded-md bg-cyan-500/20 border border-cyan-400/40 px-2.5 py-1 text-[10px] font-semibold text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-60 cursor-pointer"
                    >
                      {copiedId === 'config' ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : minting ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {freshToken ? 'Copy Config' : 'Buat Token & Copy'}
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { id: 'antigravity', label: 'Antigravity' },
                        { id: 'claude', label: 'Claude' },
                        { id: 'cursor', label: 'Cursor' },
                        { id: 'codex', label: 'Codex' },
                      ] as const
                    ).map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => setHarness(h.id)}
                        className={cn(
                          'rounded-md py-1 text-[10px] font-medium transition cursor-pointer',
                          harness === h.id ? 'bg-white/15 text-white' : 'bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                        )}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>

                  <pre className="rounded-lg bg-[#0D0F16] border border-white/10 p-2.5 text-[10px] leading-relaxed text-cyan-200 overflow-x-auto">
                    {configSnippet}
                  </pre>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[10px] text-zinc-400 truncate">Endpoint: {endpointUrl}</span>
                    <button
                      type="button"
                      onClick={() => void copyText('endpoint', endpointUrl)}
                      className="text-[10px] text-cyan-300 hover:text-cyan-200 shrink-0 cursor-pointer"
                    >
                      {copiedId === 'endpoint' ? 'Disalin!' : 'Copy URL'}
                    </button>
                  </div>
                </div>

                {/* Quick Starter Prompt */}
                <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-white">3. Prompt Pembuka di Desktop AI</p>
                    <button
                      type="button"
                      onClick={() => void copyText('prompt', quickPrompt)}
                      className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[10px] text-white hover:bg-white/15 cursor-pointer"
                    >
                      {copiedId === 'prompt' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      Copy
                    </button>
                  </div>
                  <p className="rounded-lg bg-[#0D0F16] p-2.5 text-[11px] leading-relaxed text-zinc-300">{quickPrompt}</p>
                </div>

                {/* Studio & Importer Shortcuts */}
                <div className="space-y-2">
                  <a
                    href="/naixte/studio"
                    className="flex items-center justify-between rounded-xl border border-cyan-400/30 bg-cyan-500/10 p-3 hover:bg-cyan-500/20 transition"
                  >
                    <div>
                      <p className="text-xs font-semibold text-cyan-100">Wizard Dokumen → PPT (`/naixte/studio`)</p>
                      <p className="text-[10px] text-cyan-300/80">Upload .docx/.md/.csv/.pdf → edit outline → jadi deck</p>
                    </div>
                    <ExternalLink className="h-4 w-4 text-cyan-300 shrink-0" />
                  </a>
                  <a
                    href="/naixte/import"
                    className="flex items-center justify-between rounded-xl border border-violet-400/30 bg-violet-500/10 p-3 hover:bg-violet-500/20 transition"
                  >
                    <div>
                      <p className="text-xs font-semibold text-violet-100">Import .PPTX Canva / Aset ke Database</p>
                      <p className="text-[10px] text-violet-300/80">Ekstrak slide Canva jadi template &amp; aset AI-ready</p>
                    </div>
                    <ExternalLink className="h-4 w-4 text-violet-300 shrink-0" />
                  </a>
                </div>
              </>
            )}

            {tab === 'tools' && (
              <div className="space-y-2.5">
                <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3 text-[11px] text-cyan-100">
                  Server MCP ini otomatis menyertakan <strong>{data?.capabilities.tools ?? MCP_TOOLS_CATALOG.length} Tools</strong>,{' '}
                  <strong>{data?.capabilities.resources ?? 2} Resources</strong> (
                  <code>naixte://skill/operator</code>, <code>naixte://workspace/active</code>), dan{' '}
                  <strong>{data?.capabilities.prompts ?? 2} Prompts</strong> siap pakai di Desktop AI Harness.
                </div>
                {MCP_TOOLS_CATALOG.map((tool) => (
                  <div key={tool.name} className="rounded-xl border border-white/10 bg-black/25 p-2.5">
                    <code className="text-[11px] font-semibold text-cyan-300">{tool.name}</code>
                    <p className="mt-1 text-[11px] text-zinc-400 leading-snug">{tool.desc}</p>
                  </div>
                ))}
              </div>
            )}

            {tab === 'skill' && (
              <div className="space-y-3">
                <div className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
                  <p className="text-xs font-semibold text-white">Skill Operasional AI (`SKILL.md`)</p>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    Skill ini juga otomatis disajikan lewat MCP Resource <code>naixte://skill/operator</code>. Unduh atau
                    salin file ini ke folder skill Antigravity / Claude / Cursor agar AI selalu mengikuti aturan layout &amp;
                    format Rupiah NAIXTE.
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => void copyText('skill', data?.skillMarkdown || '')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/15 cursor-pointer"
                    >
                      {copiedId === 'skill' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      Copy SKILL.md
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadSkill}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-violet-600 px-3 py-2 text-xs font-semibold text-white hover:opacity-95 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download SKILL.md
                    </button>
                  </div>
                </div>
                <pre className="rounded-xl bg-[#0D0F16] border border-white/10 p-3 text-[10px] leading-relaxed text-zinc-300 overflow-x-auto whitespace-pre-wrap max-h-[380px]">
                  {data?.skillMarkdown || 'Memuat SKILL.md…'}
                </pre>
              </div>
            )}

            {tab === 'activity' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Riwayat kerja AI live (refresh otomatis tiap 5 detik)</span>
                  <span className="text-emerald-400">● Aktif</span>
                </div>
                {!data?.recentActivity?.length ? (
                  <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-zinc-500">
                    Belum ada aktivitas MCP AI. Kirim prompt dari Desktop AI Harness Anda untuk melihat perubahan masuk
                    secara live di sini.
                  </div>
                ) : (
                  data.recentActivity.map((item) => (
                    <div key={item.id} className="rounded-xl border border-white/10 bg-black/25 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <code className="text-[11px] font-semibold text-cyan-300">{item.toolName}</code>
                        <span className="text-[10px] text-zinc-500">
                          {new Date(item.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-200">{item.summary}</p>
                      <div className="flex items-center gap-2 pt-0.5">
                        {item.designId && (
                          <button
                            type="button"
                            onClick={() => void handleOpenDesign(item.designId!)}
                            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[10px] font-medium text-white hover:bg-white/15 cursor-pointer"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Buka di Canvas
                          </button>
                        )}
                        {item.designId && item.snapshotVersionId && (
                          <button
                            type="button"
                            disabled={rollingBack === item.snapshotVersionId}
                            onClick={() => void handleRollback(item.designId!, item.snapshotVersionId!)}
                            className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-1 text-[10px] font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-50 cursor-pointer"
                          >
                            {rollingBack === item.snapshotVersionId ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3 w-3" />
                            )}
                            Rollback
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>,
        document.body
      )}
    </>
  )
}
