'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Clock, Columns2, Folder, FolderOpen, FolderPlus, Layers, RotateCcw, Search, X } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { useEditorStore } from '@/store/editor-store'
import { PanelShell } from './panel-shell'
import type { DesignRecord } from '@/lib/types'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

interface DesignRow {
  id: string
  name: string
  width: number
  height: number
  updatedAt: string
  thumbnail?: string | null
  folderId?: string | null
}

interface FolderRow {
  id: string
  name: string
  designCount: number
}

/** Projects & Multi-Screen Quick File Manager inside LeftRail. */
export function ProjectsPanel() {
  const openEditor = useAppStore((s) => s.openEditor)
  const loadDesign = useEditorStore((s) => s.loadDesign)
  const designId = useEditorStore((s) => s.designId)
  const splitView = useEditorStore((s) => s.splitView)
  const activePane = useEditorStore((s) => s.activePane)
  const standbyDoc = useEditorStore((s) => s.standbyDoc)
  const toggleSplitView = useEditorStore((s) => s.toggleSplitView)
  const setStandbyDoc = useEditorStore((s) => s.setStandbyDoc)
  const switchActivePane = useEditorStore((s) => s.switchActivePane)
  const setActivePane = useEditorStore((s) => s.setActivePane)
  const openSameDesignSplit = useEditorStore((s) => s.openSameDesignSplit)
  const setFileManagerOpen = useEditorStore((s) => s.setFileManagerOpen)

  const tab1DesignId = !splitView || activePane === 1 ? designId : (standbyDoc?.designId ?? designId)
  const tab2DesignId = splitView
    ? activePane === 2
      ? designId
      : (standbyDoc?.designId ?? designId)
    : null

  const [designs, setDesigns] = useState<DesignRow[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [folders, setFolders] = useState<FolderRow[]>([])
  const [folderId, setFolderId] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [tick, setTick] = useState(0)
  const [showNewFolder, setShowNewFolder] = useState(false)
  const [newFolderDraft, setNewFolderDraft] = useState('')
  const openReqSeqRef = useRef(0)

  const refresh = useCallback(() => {
    setLoadError(null)
    setTick((t) => t + 1)
  }, [])

  const flushDirtyDocs = useCallback(async () => {
    const st = useEditorStore.getState()
    const jobs: Promise<unknown>[] = []
    if (st.dirty && !st.readOnly && st.designId) {
      const id = st.designId
      jobs.push(
        fetch(`/api/designs/${encodeURIComponent(id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: st.designName,
            width: st.width,
            height: st.height,
            pages: st.pages,
            baseUpdatedAt: st.baseUpdatedAt,
          }),
        })
          .then(async (r) => {
            if (!r.ok) return
            const saved = (await r.json().catch(() => null)) as { updatedAt?: string } | null
            const cur = useEditorStore.getState()
            if (cur.designId === id) {
              useEditorStore.setState({
                dirty: false,
                savedAt: Date.now(),
                ...(saved?.updatedAt ? { baseUpdatedAt: saved.updatedAt } : {}),
              })
            }
          })
          .catch(() => {})
      )
    }
    const sb = st.standbyDoc
    if (sb?.dirty && !sb.readOnly && sb.designId) {
      const sbId = sb.designId
      jobs.push(
        fetch(`/api/designs/${encodeURIComponent(sbId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: sb.designName,
            width: sb.width,
            height: sb.height,
            pages: sb.pages,
            baseUpdatedAt: sb.baseUpdatedAt,
          }),
        })
          .then(async (r) => {
            if (!r.ok) return
            const saved = (await r.json().catch(() => null)) as { updatedAt?: string } | null
            const cur = useEditorStore.getState()
            if (cur.standbyDoc?.designId === sbId) {
              useEditorStore.setState({
                standbyDoc: {
                  ...cur.standbyDoc,
                  dirty: false,
                  savedAt: Date.now(),
                  ...(saved?.updatedAt ? { baseUpdatedAt: saved.updatedAt } : {}),
                },
              })
            }
          })
          .catch(() => {})
      )
    }
    if (jobs.length) await Promise.all(jobs)
  }, [])

  useEffect(() => {
    let alive = true
    void Promise.all([
      fetch('/api/designs', { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      }),
      fetch('/api/folders', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { folders: [] })),
    ])
      .then(([dBody, fBody]) => {
        if (!alive) return
        setLoadError(null)
        setDesigns(Array.isArray(dBody?.designs) ? dBody.designs : [])
        setFolders(Array.isArray(fBody?.folders) ? fBody.folders : [])
      })
      .catch((err) => {
        if (!alive) return
        setLoadError(err instanceof Error ? err.message : 'Gagal memuat daftar proyek')
        setDesigns([])
      })
    return () => {
      alive = false
    }
  }, [tick])

  const openInTab1 = async (row: DesignRow) => {
    const st = useEditorStore.getState()
    if (st.splitView && st.activePane === 2 && row.id === st.designId) {
      openSameDesignSplit(st.currentPage)
      toast({ title: 'Mode File Sama aktif (Tab 1 + Tab 2)' })
      return
    }
    if (st.splitView && st.activePane === 1 && st.standbyDoc?.designId === row.id) {
      switchActivePane(2)
      openSameDesignSplit()
      toast({ title: 'Mode File Sama aktif (Tab 1 + Tab 2)' })
      return
    }
    const seq = ++openReqSeqRef.current
    try {
      await flushDirtyDocs()
      const res = await fetch(`/api/designs/${encodeURIComponent(row.id)}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const d = (await res.json()) as DesignRecord
      if (seq !== openReqSeqRef.current) return
      const latest = useEditorStore.getState()
      // Preserve the other pane's document when replacing one pane of a Same-File Split!
      if (latest.splitView && (!latest.standbyDoc || latest.standbyDoc.designId === latest.designId) && latest.designId && latest.designId !== d.id) {
        const otherPane: 1 | 2 = latest.activePane === 1 ? 2 : 1
        setStandbyDoc(
          {
            id: latest.designId,
            name: latest.designName,
            width: latest.width,
            height: latest.height,
            pages: latest.pages,
            readOnly: latest.readOnly,
            updatedAt: latest.baseUpdatedAt ?? undefined,
          } as DesignRecord,
          latest.panePages[otherPane] ?? 0
        )
      }
      if (latest.splitView && latest.activePane === 2) {
        setStandbyDoc(d, 0)
        switchActivePane(1)
      } else {
        openEditor(d)
        loadDesign(d, { preserveSplit: latest.splitView })
        setActivePane(1)
      }
      toast({ title: `Dibuka di Tab 1: "${d.name}"` })
    } catch {
      if (seq === openReqSeqRef.current) {
        toast({ title: 'Could not open that design', variant: 'destructive' })
      }
    }
  }

  const openInTab2 = async (row: DesignRow) => {
    const st = useEditorStore.getState()
    if (st.pausedPresentation && !st.presentOpen) {
      toast({
        title: 'Mode Split nonaktif saat Presentasi Live',
        description: 'Akhiri presentasi terlebih dahulu untuk membuka 2 tab editor.',
      })
      return
    }
    if (row.id === st.designId && (!st.splitView || st.activePane === 1)) {
      openSameDesignSplit()
      toast({ title: 'Mode File Sama aktif (Tab 1 + Tab 2)' })
      return
    }
    if (st.splitView && st.activePane === 2 && st.standbyDoc?.designId === row.id) {
      switchActivePane(1)
      openSameDesignSplit()
      toast({ title: 'Mode File Sama aktif (Tab 1 + Tab 2)' })
      return
    }
    const seq = ++openReqSeqRef.current
    try {
      await flushDirtyDocs()
      const res = await fetch(`/api/designs/${encodeURIComponent(row.id)}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const d = (await res.json()) as DesignRecord
      if (seq !== openReqSeqRef.current) return
      if (!useEditorStore.getState().splitView) toggleSplitView()
      if (useEditorStore.getState().activePane === 2) {
        openEditor(d)
        loadDesign(d, { preserveSplit: true })
      } else {
        setStandbyDoc(d, 0)
        switchActivePane(2)
      }
      toast({ title: `Dibuka di Tab 2: "${d.name}"` })
    } catch {
      if (seq === openReqSeqRef.current) {
        toast({ title: 'Gagal membuka di Tab 2', variant: 'destructive' })
      }
    }
  }

  const submitNewFolder = async () => {
    const clean = newFolderDraft.trim()
    if (!clean) return
    try {
      const r = await fetch('/api/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: clean }),
      })
      if (!r.ok) {
        const j = (await r.json().catch(() => ({}))) as { error?: string }
        throw new Error(j.error || 'Gagal membuat folder')
      }
      setNewFolderDraft('')
      setShowNewFolder(false)
      toast({ title: `Folder "${clean}" dibuat` })
      refresh()
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal membuat folder', variant: 'destructive' })
    }
  }

  const moveDesign = async (id: string, nextFolderId: string | null) => {
    setDesigns((prev) =>
      prev ? prev.map((d) => (d.id === id ? { ...d, folderId: nextFolderId } : d)) : prev
    )
    try {
      const r = await fetch(`/api/designs/${encodeURIComponent(id)}/move`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderId: nextFolderId }),
      })
      if (!r.ok) throw new Error('Move failed')
      toast({ title: 'Dipindah ke folder' })
      refresh()
    } catch {
      toast({ title: 'Gagal memindahkan ke folder', variant: 'destructive' })
      refresh()
    }
  }

  const filtered = useMemo(
    () =>
      (designs ?? []).filter((d) => {
        if (query && !d.name.toLowerCase().includes(query.toLowerCase())) return false
        if (folderId === 'unfiled') return !d.folderId
        if (folderId !== 'all') return d.folderId === folderId
        return true
      }),
    [designs, folderId, query]
  )

  return (
    <PanelShell title="Projects & Files" subtitle="Multi-screen workspace" searchPlaceholder="Cari file…" onSearch={setQuery}>
      <div className="space-y-2 pb-2 border-b border-white/10">
        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => openSameDesignSplit()}
            className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#02C0CC]/20 hover:bg-[#02C0CC]/30 border border-[#02C0CC]/40 py-1.5 text-[11px] font-bold text-cyan-200 cursor-pointer"
          >
            <Layers size={12} /> File Sama 2 Layar
          </button>
          <button
            type="button"
            onClick={() => setFileManagerOpen(true, 2)}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
            title="Buka File Manager Lengkap (Ctrl+K)"
          >
            Kelola (Ctrl+K)
          </button>
        </div>

        {/* Folder pills */}
        <div className="flex items-center gap-1 overflow-x-auto cv-scroll-dark pb-1">
          <button
            type="button"
            onClick={() => setFolderId('all')}
            className={cn(
              'shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer',
              folderId === 'all' ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:text-white'
            )}
          >
            Semua
          </button>
          <button
            type="button"
            onClick={() => setFolderId('unfiled')}
            className={cn(
              'shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer',
              folderId === 'unfiled' ? 'bg-white/20 text-white' : 'bg-white/5 text-white/60 hover:text-white'
            )}
          >
            Tanpa Folder
          </button>
          {folders.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFolderId(f.id)}
              className={cn(
                'shrink-0 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer',
                folderId === f.id ? 'bg-[#02C0CC]/25 text-cyan-200' : 'bg-white/5 text-white/60 hover:text-white'
              )}
            >
              <Folder size={10} /> {f.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setShowNewFolder((v) => !v)}
            className="shrink-0 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] bg-white/5 text-cyan-300 hover:bg-white/15 cursor-pointer"
            title="Buat Folder Baru"
          >
            <FolderPlus size={11} />
          </button>
        </div>

        {showNewFolder && (
          <div className="flex items-center gap-1">
            <input
              autoFocus
              value={newFolderDraft}
              onChange={(e) => setNewFolderDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitNewFolder()
                if (e.key === 'Escape') setShowNewFolder(false)
              }}
              placeholder="Nama folder baru..."
              className="flex-1 min-w-0 rounded bg-[#0F1015] border border-[#02C0CC]/60 px-2 py-1 text-[11px] text-white outline-none"
            />
            <button
              type="button"
              onClick={() => void submitNewFolder()}
              className="p-1 rounded bg-[#02C0CC] text-black cursor-pointer"
              title="Simpan Folder"
            >
              <Check size={12} />
            </button>
          </div>
        )}
      </div>

      {designs === null ? (
        <div className="py-10 text-center text-white/40 text-sm">Loading projects…</div>
      ) : loadError ? (
        <div className="py-8 text-center space-y-2.5">
          <p className="text-xs text-red-300">Gagal memuat proyek ({loadError})</p>
          <button
            type="button"
            onClick={refresh}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
          >
            <RotateCcw size={12} /> Coba lagi
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-10 text-center">
          <FolderOpen size={28} className="mx-auto text-white/25" />
          <p className="mt-2 text-sm text-white/50">{designs.length === 0 ? 'Belum ada file' : 'Tidak ada yang cocok'}</p>
        </div>
      ) : (
        <div className="space-y-2 pt-2">
          {filtered.map((d) => {
            const isTab1 = d.id === tab1DesignId
            const isTab2 = Boolean(splitView && tab2DesignId && d.id === tab2DesignId)
            return (
              <div
                key={d.id}
                className={cn(
                  'rounded-xl overflow-hidden border transition-colors bg-[#191B22]',
                  isTab1 || isTab2 ? 'border-[#02C0CC]/60' : 'border-white/10 hover:border-white/25'
                )}
              >
                <div className="flex gap-2.5 p-2 items-center">
                  <div className="w-14 h-10 rounded-md bg-[#0F1015] overflow-hidden shrink-0">
                    {d.thumbnail ? (
                      <img src={d.thumbnail} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-white/20">
                        <FolderOpen size={15} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11.5px] font-semibold truncate text-white/90">{d.name}</div>
                    <div className="text-[9.5px] text-white/40 flex items-center gap-1">
                      <Clock size={9} /> {new Date(d.updatedAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>
                {folders.length > 0 && (
                  <div className="px-2 pb-1.5">
                    <select
                      value={d.folderId ?? ''}
                      onChange={(e) => void moveDesign(d.id, e.target.value || null)}
                      className="w-full rounded border border-white/10 bg-[#0F1117] px-1.5 py-0.5 text-[10px] text-white/75"
                      title="Pindah Folder"
                    >
                      <option value="">Tanpa Folder</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          📁 {f.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="flex border-t border-white/10 text-[10.5px] font-semibold">
                  <button
                    type="button"
                    onClick={() => void openInTab1(d)}
                    className="flex-1 py-1.5 text-center text-white/80 hover:bg-white/10 cursor-pointer border-r border-white/10"
                  >
                    {isTab1 ? 'Tab 1 (Aktif)' : 'Buka Tab 1'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void openInTab2(d)}
                    className="flex-1 py-1.5 inline-flex items-center justify-center gap-1 text-cyan-300 hover:bg-[#02C0CC]/15 cursor-pointer"
                  >
                    <Columns2 size={11} /> {isTab2 ? 'Tab 2 (Aktif)' : 'Split Tab 2'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </PanelShell>
  )
}

void Search
void X
