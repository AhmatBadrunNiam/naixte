'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Columns2,
  Copy,
  FilePlus2,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  RotateCcw,
  Search,
  Trash2,
  FileUp,
  X,
} from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { useEditorStore } from '@/store/editor-store'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { createPage, type DesignRecord } from '@/lib/types'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

interface DesignMetaRow {
  id: string
  name: string
  width: number
  height: number
  thumbnail?: string | null
  folderId?: string | null
  updatedAt: string
}

interface FolderMetaRow {
  id: string
  name: string
  designCount: number
}

async function readErrMsg(res: Response, fallback: string): Promise<string> {
  try {
    const j = (await res.json()) as { error?: string }
    return j?.error || fallback
  } catch {
    return `${fallback} (${res.status})`
  }
}

export function NaixteFileManagerDialog() {
  const open = useEditorStore((s) => s.fileManagerOpen)
  const targetPane = useEditorStore((s) => s.fileManagerTargetPane)
  const setFileManagerOpen = useEditorStore((s) => s.setFileManagerOpen)

  const activeDesignId = useEditorStore((s) => s.designId)
  const activeDesignName = useEditorStore((s) => s.designName)
  const activePages = useEditorStore((s) => s.pages)
  const activeCurrentPage = useEditorStore((s) => s.currentPage)
  const renameActive = useEditorStore((s) => s.rename)
  const loadDesign = useEditorStore((s) => s.loadDesign)

  const activePane = useEditorStore((s) => s.activePane)
  const splitView = useEditorStore((s) => s.splitView)
  const standbyDoc = useEditorStore((s) => s.standbyDoc)
  const toggleSplitView = useEditorStore((s) => s.toggleSplitView)
  const setStandbyDoc = useEditorStore((s) => s.setStandbyDoc)
  const switchActivePane = useEditorStore((s) => s.switchActivePane)
  const openSameDesignSplit = useEditorStore((s) => s.openSameDesignSplit)
  const setActivePane = useEditorStore((s) => s.setActivePane)

  const tab1DesignId = !splitView || activePane === 1 ? activeDesignId : (standbyDoc?.designId ?? activeDesignId)
  const tab2DesignId = splitView
    ? activePane === 2
      ? activeDesignId
      : (standbyDoc?.designId ?? activeDesignId)
    : null

  const openEditor = useAppStore((s) => s.openEditor)

  const [designs, setDesigns] = useState<DesignMetaRow[]>([])
  const [folders, setFolders] = useState<FolderMetaRow[]>([])
  const [viewMode, setViewMode] = useState<'active' | 'trash'>('active')
  const [layoutMode, setLayoutMode] = useState<'list' | 'grid'>('list')
  const [folderFilter, setFolderFilter] = useState<'all' | 'unfiled' | string>('all')
  const [query, setQuery] = useState('')
  const [sortBy, setSortBy] = useState<'recent' | 'name'>('recent')
  const [nextCursor, setNextCursor] = useState<{ cursor: string; id: string } | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [refreshTick, setRefreshTick] = useState(0)
  const [loadedKey, setLoadedKey] = useState('')

  const [newFolderName, setNewFolderName] = useState('')
  const [creatingFolder, setCreatingFolder] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null)
  const [folderDraft, setFolderDraft] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [creatingDoc, setCreatingDoc] = useState(false)
  const [uploadingPdf, setUploadingPdf] = useState(false)
  const pdfInputRef = useRef<HTMLInputElement>(null)

  const fetchKey = open ? `${viewMode}:${refreshTick}` : ''
  const fetchKeyRef = useRef(fetchKey)
  useEffect(() => {
    fetchKeyRef.current = fetchKey
  }, [fetchKey])
  const loading = Boolean(fetchKey) && loadedKey !== fetchKey

  const bumpRefresh = useCallback(() => setRefreshTick((t) => t + 1), [])

  useEffect(() => {
    if (!open || !fetchKey) return
    let cancelled = false
    const designsUrl = viewMode === 'trash' ? '/api/designs?trash=1' : '/api/designs'
    void Promise.all([
      fetch(designsUrl, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { designs: [] })),
      fetch('/api/folders', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { folders: [] })),
    ])
      .then(([dJson, fJson]) => {
        if (cancelled) return
        const rows = Array.isArray(dJson) ? dJson : Array.isArray(dJson?.designs) ? dJson.designs : []
        const fRows = Array.isArray(fJson?.folders) ? fJson.folders : []
        const cursorNext =
          dJson && !Array.isArray(dJson) && dJson.nextCursor && typeof dJson.nextCursor.cursor === 'string'
            ? { cursor: String(dJson.nextCursor.cursor), id: String(dJson.nextCursor.id || '') }
            : null
        setNextCursor(cursorNext)
        setDesigns(
          rows.map((d: Record<string, unknown>) => ({
            id: String(d.id || ''),
            name: String(d.name || 'Untitled'),
            width: Number(d.width) || 1920,
            height: Number(d.height) || 1080,
            thumbnail: typeof d.thumbnail === 'string' ? d.thumbnail : null,
            folderId: typeof d.folderId === 'string' ? d.folderId : null,
            updatedAt: String(d.updatedAt || ''),
          }))
        )
        setFolders(
          fRows.map((f: Record<string, unknown>) => ({
            id: String(f.id || ''),
            name: String(f.name || 'Folder'),
            designCount: Number(f.designCount) || 0,
          }))
        )
      })
      .catch(() => {
        if (!cancelled) toast({ title: 'Gagal memuat daftar file', variant: 'destructive' })
      })
      .finally(() => {
        if (!cancelled) setLoadedKey(fetchKey)
      })
    return () => {
      cancelled = true
    }
  }, [open, viewMode, fetchKey])

  const filteredDesigns = useMemo(() => {
    const q = query.trim().toLowerCase()
    const base = designs.filter((d) => {
      if (q && !d.name.toLowerCase().includes(q)) return false
      if (viewMode === 'active') {
        if (folderFilter === 'unfiled') return !d.folderId
        if (folderFilter !== 'all') return d.folderId === folderFilter
      }
      return true
    })
    return sortBy === 'name'
      ? [...base].sort((a, b) => a.name.localeCompare(b.name))
      : base
  }, [designs, query, viewMode, folderFilter, sortBy])

  const flushDirtySlot = async (slot: 'active' | 'standby') => {
    const st = useEditorStore.getState()
    if (slot === 'active' && st.designId && st.dirty && !st.readOnly) {
      const targetId = st.designId
      try {
        const res = await fetch(`/api/designs/${encodeURIComponent(targetId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: st.designName, pages: st.pages, baseUpdatedAt: st.baseUpdatedAt }),
        })
        if (res.ok) {
          const saved = (await res.json().catch(() => null)) as { updatedAt?: string } | null
          const cur = useEditorStore.getState()
          if (cur.designId === targetId) {
            useEditorStore.setState({
              dirty: false,
              savedAt: Date.now(),
              ...(saved?.updatedAt ? { baseUpdatedAt: saved.updatedAt } : {}),
            })
          }
        }
      } catch {
        // best-effort flush
      }
    } else if (slot === 'standby' && st.standbyDoc?.designId && st.standbyDoc.dirty && !st.standbyDoc.readOnly) {
      const targetId = st.standbyDoc.designId
      try {
        const res = await fetch(`/api/designs/${encodeURIComponent(targetId)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: st.standbyDoc.designName,
            pages: st.standbyDoc.pages,
            baseUpdatedAt: st.standbyDoc.baseUpdatedAt,
          }),
        })
        if (res.ok) {
          const saved = (await res.json().catch(() => null)) as { updatedAt?: string } | null
          const cur = useEditorStore.getState()
          if (cur.standbyDoc?.designId === targetId) {
            useEditorStore.setState({
              standbyDoc: {
                ...cur.standbyDoc,
                dirty: false,
                savedAt: Date.now(),
                ...(saved?.updatedAt ? { baseUpdatedAt: saved.updatedAt } : {}),
              },
            })
          }
        }
      } catch {
        // best-effort flush
      }
    }
  }

  const preserveOtherPaneInSameFileSplit = (incomingDocId: string, destPane: 1 | 2) => {
    const cur = useEditorStore.getState()
    if (!cur.splitView || cur.standbyDoc || !cur.designId || incomingDocId === cur.designId || destPane !== cur.activePane) {
      return
    }
    const otherPane: 1 | 2 = destPane === 1 ? 2 : 1
    const otherIdx = Math.max(0, Math.min(cur.panePages[otherPane] ?? 0, Math.max(0, cur.pages.length - 1)))
    const nowIso = cur.baseUpdatedAt ?? new Date().toISOString()
    setStandbyDoc(
      {
        id: cur.designId,
        name: cur.designName,
        width: cur.width,
        height: cur.height,
        pages: cur.pages,
        thumbnail: null,
        source: 'user',
        readOnly: cur.readOnly,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      otherIdx
    )
  }

  const placeDocInPane = async (doc: DesignRecord, destPane: 1 | 2) => {
    const st = useEditorStore.getState()
    if (destPane === 1) {
      if (st.splitView && st.activePane === 2) {
        if (doc.id === st.designId) {
          await flushDirtySlot('standby')
          openSameDesignSplit(st.currentPage)
        } else {
          await flushDirtySlot('standby')
          setStandbyDoc(doc, 0)
          switchActivePane(1)
        }
      } else if (st.splitView && st.activePane === 1 && st.standbyDoc?.designId === doc.id) {
        await flushDirtySlot('active')
        switchActivePane(2)
        openSameDesignSplit()
      } else {
        await flushDirtySlot('active')
        preserveOtherPaneInSameFileSplit(doc.id, 1)
        openEditor(doc)
        loadDesign(doc, { preserveSplit: st.splitView })
        setActivePane(1)
      }
      setFileManagerOpen(false)
      toast({ title: `Dibuka di Tab 1: "${doc.name}"` })
      return
    }

    // destPane === 2
    if (st.pausedPresentation && !st.presentOpen) {
      toast({
        title: 'Mode Split nonaktif saat Presentasi Live',
        description: 'Panel kiri dikhususkan untuk Kontrol Presentasi; akhiri presentasi untuk memakai Split View.',
      })
      return
    }
    if (doc.id === st.designId && (!st.splitView || st.activePane === 1)) {
      openSameDesignSplit()
      setFileManagerOpen(false)
      toast({ title: 'Mode File Sama aktif', description: 'Tab 1 & Tab 2 mengedit file yang sama secara paralel.' })
      return
    }
    if (st.splitView && st.activePane === 2 && st.standbyDoc?.designId === doc.id) {
      await flushDirtySlot('active')
      switchActivePane(1)
      openSameDesignSplit()
      setFileManagerOpen(false)
      toast({ title: 'Mode File Sama aktif', description: 'Tab 1 & Tab 2 mengedit file yang sama secara paralel.' })
      return
    }
    if (!st.splitView) toggleSplitView()
    if (useEditorStore.getState().activePane === 2) {
      await flushDirtySlot('active')
      preserveOtherPaneInSameFileSplit(doc.id, 2)
      openEditor(doc)
      loadDesign(doc, { preserveSplit: true })
    } else {
      await flushDirtySlot('standby')
      setStandbyDoc(doc, 0)
      switchActivePane(2)
    }
    setFileManagerOpen(false)
    toast({ title: `Dibuka di Tab 2: "${doc.name}"`, description: 'Kedua layar punya 100% fitur editor yang sama.' })
  }

  const openInTab1 = async (row: DesignMetaRow) => {
    setBusyId(row.id)
    try {
      const res = await fetch(`/api/designs/${encodeURIComponent(row.id)}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(await readErrMsg(res, 'Gagal membuka file'))
      const doc = (await res.json()) as DesignRecord
      await placeDocInPane(doc, 1)
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal membuka dokumen di Tab 1', variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const openInTab2 = async (row: DesignMetaRow) => {
    const st = useEditorStore.getState()
    if (row.id === st.designId && (!st.splitView || st.activePane === 1)) {
      openSameDesignSplit()
      setFileManagerOpen(false)
      toast({ title: 'Mode File Sama aktif', description: 'Tab 1 & Tab 2 mengedit file yang sama secara paralel.' })
      return
    }
    setBusyId(row.id)
    try {
      const res = await fetch(`/api/designs/${encodeURIComponent(row.id)}`, { cache: 'no-store' })
      if (!res.ok) throw new Error(await readErrMsg(res, 'Gagal memuat file Tab 2'))
      const doc = (await res.json()) as DesignRecord
      await placeDocInPane(doc, 2)
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal membuka di Tab 2', variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const importPdfIntoPane = async (file: File, destination: 1 | 2) => {
    setUploadingPdf(true)
    toast({ title: `Mengonversi "${file.name}" ke format editable…` })
    try {
      const fd = new FormData()
      fd.append('file', file)
      if (viewMode === 'active' && folderFilter !== 'all' && folderFilter !== 'unfiled') {
        fd.append('folderId', folderFilter)
      }
      const res = await fetch('/api/naixte/import-pdf', { method: 'POST', body: fd })
      if (!res.ok) throw new Error(await readErrMsg(res, 'Gagal mengonversi PDF'))
      const doc = (await res.json()) as DesignRecord
      await placeDocInPane(doc, destination)
      bumpRefresh()
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal upload PDF', variant: 'destructive' })
    } finally {
      setUploadingPdf(false)
    }
  }

  const createNewFile = async (destination: 1 | 2) => {
    setCreatingDoc(true)
    try {
      const folderId =
        viewMode === 'active' && folderFilter !== 'all' && folderFilter !== 'unfiled'
          ? folderFilter
          : null
      const res = await fetch('/api/designs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Presentasi Baru',
          width: 1920,
          height: 1080,
          pages: [createPage({ type: 'solid', color: '#FFFFFF' })],
          source: 'blank',
          folderId,
        }),
      })
      if (!res.ok) throw new Error(await readErrMsg(res, 'Gagal membuat file baru'))
      const created = (await res.json()) as DesignRecord
      await placeDocInPane(created, destination)
      bumpRefresh()
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal membuat file baru', variant: 'destructive' })
    } finally {
      setCreatingDoc(false)
    }
  }

  const duplicateFile = async (row: DesignMetaRow) => {
    setBusyId(row.id)
    try {
      const fullRes = await fetch(`/api/designs/${encodeURIComponent(row.id)}`, { cache: 'no-store' })
      if (!fullRes.ok) throw new Error(await readErrMsg(fullRes, 'Gagal memuat file'))
      const full = (await fullRes.json()) as DesignRecord
      const mineFolder = row.folderId && folders.some((f) => f.id === row.folderId) ? row.folderId : null
      const postRes = await fetch('/api/designs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `${full.name} (Salinan)`,
          width: full.width,
          height: full.height,
          pages: full.pages,
          source: 'duplicate',
          folderId: mineFolder,
        }),
      })
      if (!postRes.ok) throw new Error(await readErrMsg(postRes, 'Gagal menduplikasi file'))
      toast({ title: `Duplikat "${row.name}" berhasil` })
      bumpRefresh()
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal menduplikasi file', variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const commitRename = async (row: DesignMetaRow) => {
    const clean = renameDraft.trim()
    setRenamingId(null)
    if (!clean || clean === row.name) return
    try {
      const r = await fetch(`/api/designs/${encodeURIComponent(row.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: clean }),
      })
      if (!r.ok) throw new Error(await readErrMsg(r, 'Gagal mengganti nama'))
      if (row.id === activeDesignId) renameActive(clean)
      const curSb = useEditorStore.getState().standbyDoc
      if (curSb?.designId === row.id) {
        useEditorStore.setState({ standbyDoc: { ...curSb, designName: clean } })
      }
      setDesigns((prev) => prev.map((d) => (d.id === row.id ? { ...d, name: clean } : d)))
      toast({ title: `Nama diubah jadi "${clean}"` })
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal mengganti nama file', variant: 'destructive' })
    }
  }

  const moveFile = async (rowId: string, nextFolderId: string | null) => {
    const prevDesign = designs.find((d) => d.id === rowId)
    const oldFolderId = prevDesign?.folderId ?? null
    // Optimistic update for responsive folder tree counts
    setDesigns((prev) => prev.map((d) => (d.id === rowId ? { ...d, folderId: nextFolderId } : d)))
    setFolders((prev) =>
      prev.map((f) => {
        if (f.id === oldFolderId && f.id !== nextFolderId) {
          return { ...f, designCount: Math.max(0, f.designCount - 1) }
        }
        if (f.id === nextFolderId && f.id !== oldFolderId) {
          return { ...f, designCount: f.designCount + 1 }
        }
        return f
      })
    )
    try {
      const r = await fetch(`/api/designs/${encodeURIComponent(rowId)}/move`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderId: nextFolderId }),
      })
      if (!r.ok) throw new Error(await readErrMsg(r, 'Gagal memindahkan folder'))
      toast({ title: 'Folder file diperbarui' })
      bumpRefresh()
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal memindahkan folder', variant: 'destructive' })
      bumpRefresh()
    }
  }

  const trashOrDeleteFile = async (row: DesignMetaRow, permanent = false) => {
    if ((row.id === tab1DesignId || row.id === tab2DesignId) && !permanent) {
      toast({ title: 'Tidak bisa membuang file yang sedang terbuka di editor', variant: 'destructive' })
      return
    }
    setBusyId(row.id)
    try {
      const url = permanent
        ? `/api/designs/${encodeURIComponent(row.id)}?permanent=1`
        : `/api/designs/${encodeURIComponent(row.id)}`
      const r = await fetch(url, { method: 'DELETE' })
      if (!r.ok) throw new Error(await readErrMsg(r, 'Gagal menghapus file'))
      toast({ title: permanent ? `"${row.name}" dihapus permanen` : `"${row.name}" dipindah ke Sampah` })
      bumpRefresh()
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal menghapus file', variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const restoreFile = async (row: DesignMetaRow) => {
    setBusyId(row.id)
    try {
      const r = await fetch(`/api/designs/${encodeURIComponent(row.id)}/restore`, { method: 'POST' })
      if (!r.ok) throw new Error(await readErrMsg(r, 'Gagal memulihkan file'))
      toast({ title: `"${row.name}" dipulihkan` })
      bumpRefresh()
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal memulihkan file', variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const createFolder = async () => {
    const clean = newFolderName.trim()
    if (!clean) return
    setCreatingFolder(true)
    try {
      const r = await fetch('/api/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: clean }),
      })
      if (!r.ok) throw new Error(await readErrMsg(r, 'Gagal membuat folder'))
      const resBody = (await r.json()) as { folder?: FolderMetaRow }
      setNewFolderName('')
      if (resBody.folder) {
        setFolders((prev) => [...prev, resBody.folder!])
        setFolderFilter(resBody.folder.id)
      }
      toast({ title: `Folder "${clean}" dibuat` })
      bumpRefresh()
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal membuat folder', variant: 'destructive' })
    } finally {
      setCreatingFolder(false)
    }
  }

  const commitFolderRename = async (folderId: string) => {
    const clean = folderDraft.trim()
    setRenamingFolderId(null)
    if (!clean) return
    try {
      const r = await fetch(`/api/folders/${encodeURIComponent(folderId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: clean }),
      })
      if (!r.ok) throw new Error(await readErrMsg(r, 'Gagal mengganti nama folder'))
      setFolders((prev) => prev.map((f) => (f.id === folderId ? { ...f, name: clean } : f)))
      bumpRefresh()
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal rename folder', variant: 'destructive' })
    }
  }

  const deleteFolder = async (folderId: string) => {
    try {
      const r = await fetch(`/api/folders/${encodeURIComponent(folderId)}`, { method: 'DELETE' })
      if (!r.ok) throw new Error(await readErrMsg(r, 'Gagal menghapus folder'))
      if (folderFilter === folderId) setFolderFilter('all')
      toast({ title: 'Folder dihapus (file tetap aman di Semua Folder)' })
      bumpRefresh()
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal menghapus folder', variant: 'destructive' })
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => setFileManagerOpen(o)}>
      <DialogContent
        className="sm:max-w-5xl max-w-5xl w-[95vw] h-[85vh] p-0 gap-0 bg-[#12141B] border-white/15 text-white flex flex-col overflow-hidden rounded-2xl shadow-2xl"
        data-testid="naixte-file-manager-dialog"
      >
        <DialogHeader className="px-5 py-3.5 border-b border-white/10 bg-[#171A23] flex flex-row items-center justify-between space-y-0 shrink-0">
          <div className="flex items-center gap-2.5">
            <FolderOpen size={18} className="text-[#02C0CC]" />
            <DialogTitle className="text-base font-bold">
              File &amp; Multi-Screen Workspace Manager
            </DialogTitle>
            <span className="hidden sm:inline-flex rounded bg-white/10 px-2 py-0.5 text-[10px] font-mono text-white/65">
              Ctrl + K
            </span>
          </div>
          <div className="flex items-center gap-2 pr-6">
            <button
              type="button"
              disabled={uploadingPdf}
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50 whitespace-nowrap"
              title="Upload PDF & konversi menjadi editable"
            >
              {uploadingPdf ? <Loader2 size={13} className="animate-spin text-[#02C0CC]" /> : <FileUp size={13} className="text-[#02C0CC]" />}
              Import PDF
            </button>
            <button
              type="button"
              disabled={creatingDoc}
              onClick={() => void createNewFile(targetPane)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#02C0CC] hover:bg-[#06D4E0] px-3 py-1.5 text-xs font-bold text-[#07142B] cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {creatingDoc ? <Loader2 size={13} className="animate-spin" /> : <FilePlus2 size={13} />}
              + File Baru (Tab {targetPane})
            </button>
          </div>
        </DialogHeader>

        {/* Pinned Same-File Parallel Banner */}
        <div className="px-5 py-2.5 border-b border-white/10 bg-gradient-to-r from-[#0B2333] via-[#132238] to-[#1D1633] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Layers size={15} className="text-cyan-300 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">
                File Aktif: {activeDesignName} (Slide {activeCurrentPage + 1}/{activePages.length})
              </div>
              <div className="text-[11px] text-cyan-200/80">
                Kerjakan file yang sama di Tab 1 &amp; Tab 2 secara paralel — sinkron langsung 1 penyimpanan.
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openSameDesignSplit(activeCurrentPage)}
              className="rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
            >
              2 Layar · Slide Sama
            </button>
            <button
              type="button"
              onClick={() => openSameDesignSplit()}
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-400/20 border border-cyan-300/45 hover:bg-cyan-400/30 px-3 py-1 text-[11px] font-bold text-cyan-100 cursor-pointer"
              data-testid="same-file-parallel-btn"
            >
              <Columns2 size={12} /> 2 Layar · Slide Berbeda
            </button>
          </div>
        </div>

        {/* Body: Spacious Folder Tree + File Area */}
        <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
          {/* Left Folder Sidebar */}
          <aside className="w-full sm:w-64 border-b sm:border-b-0 sm:border-r border-white/10 bg-[#151720] p-3 flex flex-col gap-2 shrink-0 overflow-y-auto cv-scroll-dark">
            <div className="flex gap-1 rounded-lg bg-black/30 p-1">
              <button
                type="button"
                onClick={() => setViewMode('active')}
                className={cn(
                  'flex-1 rounded-md py-1 text-[11px] font-semibold cursor-pointer',
                  viewMode === 'active' ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white'
                )}
              >
                Semua File
              </button>
              <button
                type="button"
                onClick={() => setViewMode('trash')}
                className={cn(
                  'flex-1 rounded-md py-1 text-[11px] font-semibold cursor-pointer',
                  viewMode === 'trash' ? 'bg-rose-500/25 text-rose-200' : 'text-white/55 hover:text-white'
                )}
              >
                Sampah
              </button>
            </div>

            {viewMode === 'active' && (
              <>
                <div className="space-y-0.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setFolderFilter('all')}
                    className={cn(
                      'w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer',
                      folderFilter === 'all' ? 'bg-[#02C0CC]/20 text-cyan-200' : 'text-white/75 hover:bg-white/5'
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <FolderOpen size={13} /> Semua Folder
                    </span>
                    <span className="text-[10px] text-white/50">{designs.length}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFolderFilter('unfiled')}
                    className={cn(
                      'w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer',
                      folderFilter === 'unfiled' ? 'bg-[#02C0CC]/20 text-cyan-200' : 'text-white/75 hover:bg-white/5'
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Folder size={13} /> Tanpa Folder
                    </span>
                    <span className="text-[10px] text-white/50">
                      {designs.filter((d) => !d.folderId).length}
                    </span>
                  </button>
                </div>

                {/* New Folder Form prominently positioned */}
                <div className="pt-2 border-t border-white/10">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/45 px-1 mb-1.5">
                    Folder Saya ({folders.length})
                  </div>
                  <div className="mb-2 flex items-center gap-1">
                    <input
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && void createFolder()}
                      placeholder="Buat folder baru..."
                      className="min-w-0 flex-1 rounded-md border border-white/15 bg-black/40 px-2.5 py-1 text-xs text-white outline-none focus:border-[#02C0CC]"
                    />
                    <button
                      type="button"
                      disabled={creatingFolder || !newFolderName.trim()}
                      onClick={() => void createFolder()}
                      className="p-1.5 rounded-md bg-[#02C0CC]/20 hover:bg-[#02C0CC]/35 text-cyan-200 disabled:opacity-35 cursor-pointer"
                      title="Tambah Folder"
                    >
                      {creatingFolder ? <Loader2 size={13} className="animate-spin" /> : <FolderPlus size={13} />}
                    </button>
                  </div>

                  <div className="space-y-1">
                    {folders.map((f) => (
                      <div key={f.id} className="group flex items-center gap-1">
                        {renamingFolderId === f.id ? (
                          <input
                            autoFocus
                            value={folderDraft}
                            onChange={(e) => setFolderDraft(e.target.value)}
                            onBlur={() => void commitFolderRename(f.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void commitFolderRename(f.id)
                              if (e.key === 'Escape') setRenamingFolderId(null)
                            }}
                            className="flex-1 rounded bg-black/50 border border-[#02C0CC] px-2 py-1 text-xs text-white outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => setFolderFilter(f.id)}
                            className={cn(
                              'flex-1 min-w-0 flex items-center justify-between rounded-lg px-2 py-1.5 text-xs font-medium cursor-pointer text-left',
                              folderFilter === f.id ? 'bg-[#02C0CC]/20 text-cyan-200' : 'text-white/75 hover:bg-white/5'
                            )}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <Folder size={13} className="shrink-0" />
                              <span className="truncate">{f.name}</span>
                            </span>
                            <span className="text-[10px] text-white/45 shrink-0 ml-1">{f.designCount}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingFolderId(f.id)
                            setFolderDraft(f.name)
                          }}
                          className="p-1 text-white/45 hover:text-white cursor-pointer"
                          title="Rename folder"
                        >
                          <Pencil size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteFolder(f.id)}
                          className="p-1 text-white/45 hover:text-rose-400 cursor-pointer"
                          title="Hapus folder"
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </aside>

          {/* Right File List / Grid */}
          <div className="flex-1 min-w-0 flex flex-col">
            <div className="px-4 py-2.5 border-b border-white/10 flex items-center gap-2.5 bg-[#14161E]">
              <div className="relative flex-1 min-w-0">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari nama file, laporan, webinar..."
                  className="w-full rounded-lg border border-white/10 bg-[#0C0E13] pl-8 pr-3 py-1.5 text-xs text-white outline-none focus:border-[#02C0CC]"
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'recent' | 'name')}
                className="rounded-lg border border-white/10 bg-[#0C0E13] px-2.5 py-1.5 text-xs text-white outline-none shrink-0"
              >
                <option value="recent">Terbaru diubah</option>
                <option value="name">Nama (A–Z)</option>
              </select>
              <div className="flex rounded-lg border border-white/10 bg-[#0C0E13] p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setLayoutMode('list')}
                  className={cn('p-1 rounded cursor-pointer', layoutMode === 'list' ? 'bg-white/15 text-white' : 'text-white/50')}
                  title="Tampilan List"
                >
                  <List size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setLayoutMode('grid')}
                  className={cn('p-1 rounded cursor-pointer', layoutMode === 'grid' ? 'bg-white/15 text-white' : 'text-white/50')}
                  title="Tampilan Grid"
                >
                  <LayoutGrid size={13} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 cv-scroll-dark">
              {loading ? (
                <div className="h-40 flex items-center justify-center gap-2 text-xs text-white/55">
                  <Loader2 size={16} className="animate-spin text-[#02C0CC]" /> Memuat workspace…
                </div>
              ) : filteredDesigns.length === 0 ? (
                <div className="h-40 flex flex-col items-center justify-center gap-2 text-xs text-white/45">
                  <FolderOpen size={24} className="text-white/25" />
                  <span>Tidak ada file di tampilan ini.</span>
                </div>
              ) : layoutMode === 'grid' ? (
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredDesigns.map((d) => {
                    const isTab1 = d.id === tab1DesignId
                    const isTab2 = Boolean(splitView && tab2DesignId && d.id === tab2DesignId)
                    const busy = busyId === d.id
                    return (
                      <div
                        key={d.id}
                        className={cn(
                          'rounded-xl border p-2.5 flex flex-col gap-2 bg-[#181B24]/80',
                          isTab1 || isTab2 ? 'border-[#02C0CC]/55' : 'border-white/10'
                        )}
                      >
                        <div className="aspect-[16/9] rounded-lg bg-[#0C0E14] overflow-hidden border border-white/10 relative flex items-center justify-center">
                          {d.thumbnail ? (
                            <img src={d.thumbnail} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <FolderOpen size={20} className="text-white/20" />
                          )}
                          <div className="absolute top-1.5 left-1.5 flex gap-1">
                            {isTab1 && (
                              <span className="rounded bg-[#02C0CC] px-1.5 py-0.5 text-[9px] font-bold text-[#07142B]">
                                Tab 1
                              </span>
                            )}
                            {isTab2 && (
                              <span className="rounded bg-emerald-400 px-1.5 py-0.5 text-[9px] font-bold text-[#052e16]">
                                Tab 2
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">{d.name}</div>
                          <div className="text-[10px] text-white/45">{d.width}×{d.height}</div>
                        </div>
                        {viewMode === 'active' ? (
                          <div className="flex items-center gap-1 pt-1 border-t border-white/10">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void openInTab1(d)}
                              className="flex-1 rounded bg-white/10 hover:bg-white/20 py-1 text-[10.5px] font-semibold text-white cursor-pointer"
                            >
                              Tab 1
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void openInTab2(d)}
                              className="flex-1 rounded bg-[#02C0CC]/20 hover:bg-[#02C0CC]/35 py-1 text-[10.5px] font-bold text-cyan-200 cursor-pointer"
                            >
                              Tab 2
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void duplicateFile(d)}
                              className="p-1.5 rounded hover:bg-white/10 text-white/70 cursor-pointer"
                              title="Duplikat"
                            >
                              <Copy size={11} />
                            </button>
                            <button
                              type="button"
                              disabled={busy || isTab1 || isTab2}
                              onClick={() => void trashOrDeleteFile(d, false)}
                              className="p-1.5 rounded hover:bg-rose-500/20 text-white/60 hover:text-rose-300 disabled:opacity-25 cursor-pointer"
                              title={isTab1 ? 'Aktif di Tab 1' : isTab2 ? 'Aktif di Tab 2' : 'Pindah ke Sampah'}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 pt-1 border-t border-white/10">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void restoreFile(d)}
                              className="flex-1 inline-flex items-center justify-center gap-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 py-1 text-[10.5px] font-semibold text-emerald-200 cursor-pointer"
                            >
                              <RotateCcw size={10} /> Pulihkan
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void trashOrDeleteFile(d, true)}
                              className="p-1.5 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 cursor-pointer"
                              title="Hapus Permanen"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredDesigns.map((d) => {
                    const isTab1 = d.id === tab1DesignId
                    const isTab2 = Boolean(splitView && tab2DesignId && d.id === tab2DesignId)
                    const busy = busyId === d.id
                    return (
                      <div
                        key={d.id}
                        className={cn(
                          'flex items-center gap-3 rounded-xl border p-2.5 transition-colors bg-[#181B24]/75',
                          isTab1 || isTab2 ? 'border-[#02C0CC]/50' : 'border-white/10 hover:border-white/25'
                        )}
                      >
                        <div className="w-20 h-11 rounded-lg bg-[#0C0E14] overflow-hidden shrink-0 border border-white/10 flex items-center justify-center">
                          {d.thumbnail ? (
                            <img src={d.thumbnail} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <FolderOpen size={16} className="text-white/25" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          {renamingId === d.id ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                autoFocus
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') void commitRename(d)
                                  if (e.key === 'Escape') setRenamingId(null)
                                }}
                                className="flex-1 rounded bg-black/50 border border-[#02C0CC] px-2 py-0.5 text-xs text-white outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => void commitRename(d)}
                                className="p-1 rounded bg-[#02C0CC] text-black cursor-pointer"
                              >
                                <Check size={12} />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-semibold text-white truncate">{d.name}</span>
                              {isTab1 && (
                                <span className="rounded bg-[#02C0CC]/20 border border-[#02C0CC]/45 px-1.5 py-0.5 text-[9.5px] font-bold text-cyan-200 shrink-0">
                                  Tab 1
                                </span>
                              )}
                              {isTab2 && (
                                <span className="rounded bg-emerald-500/20 border border-emerald-400/45 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-200 shrink-0">
                                  Tab 2
                                </span>
                              )}
                            </div>
                          )}
                          <div className="text-[10.5px] text-white/45 flex items-center gap-2 mt-0.5">
                            <span>{d.width}×{d.height}</span>
                            <span>·</span>
                            <span className="truncate">{new Date(d.updatedAt).toLocaleString()}</span>
                          </div>
                        </div>

                        {viewMode === 'active' ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <select
                              value={d.folderId ?? ''}
                              onChange={(e) => void moveFile(d.id, e.target.value || null)}
                              className="rounded-md border border-white/10 bg-[#0F1117] px-2 py-1 text-[11px] text-white/85 w-32 shrink-0"
                              title="Pindah Folder"
                            >
                              <option value="">Tanpa Folder</option>
                              {folders.map((f) => (
                                <option key={f.id} value={f.id}>
                                  {f.name}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void openInTab1(d)}
                              className="rounded-md bg-white/10 hover:bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer whitespace-nowrap"
                            >
                              Tab 1
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void openInTab2(d)}
                              className="inline-flex items-center gap-1 rounded-md bg-[#02C0CC]/20 hover:bg-[#02C0CC]/35 border border-[#02C0CC]/45 px-2.5 py-1 text-[11px] font-bold text-cyan-200 cursor-pointer whitespace-nowrap"
                            >
                              <Columns2 size={11} /> Tab 2
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(d.id)
                                setRenameDraft(d.name)
                              }}
                              className="p-1.5 rounded-md text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
                              title="Rename file"
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void duplicateFile(d)}
                              className="p-1.5 rounded-md text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
                              title="Duplikat file"
                            >
                              <Copy size={12} />
                            </button>
                            <button
                              type="button"
                              disabled={busy || isTab1 || isTab2}
                              onClick={() => void trashOrDeleteFile(d, false)}
                              className="p-1.5 rounded-md text-white/60 hover:text-rose-400 hover:bg-rose-500/15 disabled:opacity-25 cursor-pointer"
                              title={isTab1 ? 'File aktif di Tab 1' : isTab2 ? 'File aktif di Tab 2' : 'Pindah ke Sampah'}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void restoreFile(d)}
                              className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 cursor-pointer"
                            >
                              <RotateCcw size={11} /> Pulihkan
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void trashOrDeleteFile(d, true)}
                              className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 hover:bg-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-200 cursor-pointer"
                            >
                              <Trash2 size={11} /> Hapus Permanen
                            </button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
              {nextCursor && (
                <div className="mt-3 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => {
                      if (!nextCursor || loadingMore) return
                      const reqKey = fetchKeyRef.current
                      setLoadingMore(true)
                      const base = viewMode === 'trash' ? '/api/designs?trash=1&' : '/api/designs?'
                      const url = `${base}cursor=${encodeURIComponent(nextCursor.cursor)}&id=${encodeURIComponent(nextCursor.id)}`
                      void fetch(url, { cache: 'no-store' })
                        .then((r) => (r.ok ? r.json() : { designs: [], nextCursor: null }))
                        .then((moreJson) => {
                          if (fetchKeyRef.current !== reqKey) return
                          const moreRows = Array.isArray(moreJson?.designs) ? moreJson.designs : []
                          setDesigns((prev) => {
                            const seen = new Set(prev.map((p) => p.id))
                            const mapped = moreRows
                              .filter((d: Record<string, unknown>) => !seen.has(String(d.id || '')))
                              .map((d: Record<string, unknown>) => ({
                                id: String(d.id || ''),
                                name: String(d.name || 'Untitled'),
                                width: Number(d.width) || 1920,
                                height: Number(d.height) || 1080,
                                thumbnail: typeof d.thumbnail === 'string' ? d.thumbnail : null,
                                folderId: typeof d.folderId === 'string' ? d.folderId : null,
                                updatedAt: String(d.updatedAt || ''),
                              }))
                            return [...prev, ...mapped]
                          })
                          setNextCursor(
                            moreJson?.nextCursor?.cursor
                              ? { cursor: String(moreJson.nextCursor.cursor), id: String(moreJson.nextCursor.id || '') }
                              : null
                          )
                        })
                        .catch(() => {
                          if (fetchKeyRef.current === reqKey) {
                            toast({ title: 'Gagal memuat halaman berikutnya', variant: 'destructive' })
                          }
                        })
                        .finally(() => {
                          if (fetchKeyRef.current === reqKey) setLoadingMore(false)
                        })
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-3 py-1.5 text-xs font-medium text-white/85 disabled:opacity-50 cursor-pointer"
                  >
                    {loadingMore ? <Loader2 size={12} className="animate-spin" /> : null}
                    Muat lebih banyak file
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void importPdfIntoPane(f, targetPane)
          e.target.value = ''
        }}
      />
      </DialogContent>
    </Dialog>
  )
}
