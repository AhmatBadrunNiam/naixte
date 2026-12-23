'use client'

import { useRef, useState } from 'react'
import { Plus, Copy, Trash2, NotebookPen, Scaling, Check, RotateCcw, LayoutGrid, Lock, LockOpen, Eye, EyeOff } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { DesignPreview } from '@/components/design-preview'
import { pageSize, PRESET_SIZES } from '@/lib/editor-utils'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'
import { NotesAIGenerator } from './NotesAIGenerator'

const THUMB_H = 52

export function PageBar({ pane }: { pane?: 1 | 2 } = {}) {
  const mainPages = useEditorStore((s) => s.pages)
  const mainCurrentPage = useEditorStore((s) => s.currentPage)
  const mainWidth = useEditorStore((s) => s.width)
  const mainHeight = useEditorStore((s) => s.height)
  const mainDesignId = useEditorStore((s) => s.designId)
  const splitView = useEditorStore((s) => s.splitView)
  const activePane = useEditorStore((s) => s.activePane)
  const standbyDoc = useEditorStore((s) => s.standbyDoc)
  const panePages = useEditorStore((s) => s.panePages)

  const setPageForPane = useEditorStore((s) => s.setPageForPane)
  const switchActivePane = useEditorStore((s) => s.switchActivePane)
  const addPage = useEditorStore((s) => s.addPage)
  const duplicatePage = useEditorStore((s) => s.duplicatePage)
  const deletePage = useEditorStore((s) => s.deletePage)
  const reorderPage = useEditorStore((s) => s.reorderPage)
  const resizePage = useEditorStore((s) => s.resizePage)
  const setPageNotes = useEditorStore((s) => s.setPageNotes)
  const setPageTitle = useEditorStore((s) => s.setPageTitle)
  const setPageLocked = useEditorStore((s) => s.setPageLocked)
  const setPageHidden = useEditorStore((s) => s.setPageHidden)
  const pushHistory = useEditorStore((s) => s.pushHistory)
  const storeReadOnly = useEditorStore((s) => s.readOnly)
  const editingMode = useEditorStore((s) => s.editingMode)
  const setGridViewOpen = useEditorStore((s) => s.setGridViewOpen)
  const showGrid = useEditorStore((s) => s.showGrid)
  const pausedPresentation = useEditorStore((s) => s.pausedPresentation)

  const isStandbyOtherFile = Boolean(
    pane &&
      splitView &&
      pane !== activePane &&
      standbyDoc &&
      standbyDoc.designId &&
      standbyDoc.designId !== mainDesignId
  )
  const isReadOnly =
    isStandbyOtherFile && standbyDoc
      ? Boolean(standbyDoc.readOnly)
      : storeReadOnly || editingMode === 'viewing'
  const targetPane = pane ?? activePane
  const designId = isStandbyOtherFile && standbyDoc ? standbyDoc.designId : mainDesignId
  const pages = isStandbyOtherFile && standbyDoc ? standbyDoc.pages : mainPages
  const currentPage =
    isStandbyOtherFile && standbyDoc
      ? Math.max(0, Math.min(standbyDoc.currentPage, Math.max(0, standbyDoc.pages.length - 1)))
      : pane && splitView
        ? Math.max(0, Math.min(panePages[pane] ?? mainCurrentPage, Math.max(0, mainPages.length - 1)))
        : mainCurrentPage
  const width = isStandbyOtherFile && standbyDoc ? standbyDoc.width : mainWidth
  const height = isStandbyOtherFile && standbyDoc ? standbyDoc.height : mainHeight

  const focusThisPane = () => {
    if (pane && splitView && activePane !== pane) {
      switchActivePane(pane)
    }
  }

  /** v0.18 (Wave 3): notes + per-page resize popovers (one at a time) */
  const [notesOpen, setNotesOpen] = useState(false)
  const [resizeOpen, setResizeOpen] = useState(false)
  const [sizeDraft, setSizeDraft] = useState<{ w: string; h: string } | null>(null)
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const [overIdx, setOverIdx] = useState<number | null>(null)
  const [editingTitlePage, setEditingTitlePage] = useState<number | null>(null)
  const [titleDraft, setTitleDraft] = useState('')
  const notesHistoryPushedRef = useRef<string | null>(null)
  const editingTitle = editingTitlePage === currentPage

  const page = pages[currentPage]
  const current = pageSize(page, width, height)

  const openResize = () => {
    if (isReadOnly) return
    setSizeDraft({ w: String(current.width), h: String(current.height) })
    setResizeOpen(true)
    setNotesOpen(false)
  }

  const applyResize = () => {
    if (isReadOnly || !sizeDraft || !page) return
    focusThisPane()
    const w = Math.round(Number(sizeDraft.w))
    const h = Math.round(Number(sizeDraft.h))
    if (Number.isFinite(w) && Number.isFinite(h) && w >= 32 && h >= 32 && w <= 8000 && h <= 8000) {
      resizePage(page.id, w, h)
      setResizeOpen(false)
    } else {
      toast({
        title: 'Invalid page dimensions',
        description: 'Width and height must be between 32 and 8000 px.',
        variant: 'destructive',
      })
    }
  }

  const resetPageSize = () => {
    if (isReadOnly || !page) return
    focusThisPane()
    resizePage(page.id, width, height)
    setResizeOpen(false)
  }

  return (
    <div
      className={cn(
        'absolute bottom-3 left-3 z-30 flex items-end gap-1.5',
        showGrid
          ? (splitView ? 'right-[330px]' : 'right-[386px]')
          : (splitView ? 'right-[220px]' : 'right-[272px]')
      )}
    >
      <div className="flex items-end gap-1.5 overflow-x-auto cv-scroll pb-1 min-w-0 flex-1">
        {pages.map((p, i) => {
          // v0.18 (Wave 3): thumbnails honour per-page sizes
          const ps = pageSize(p, width, height)
          const thumbW = Math.max(28, THUMB_H * (ps.width / ps.height))
          const isOver = overIdx === i && dragIdx !== null && dragIdx !== i
          return (
            <div
              key={p.id}
              draggable={!isReadOnly}
              onDragStart={(e) => {
                if (isReadOnly) return
                setDragIdx(i)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', String(i))
              }}
              onDragOver={(e) => {
                if (isReadOnly) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                if (overIdx !== i) setOverIdx(i)
              }}
              onDragLeave={() => {
                if (overIdx === i) setOverIdx(null)
              }}
              onDrop={(e) => {
                e.preventDefault()
                if (!isReadOnly && dragIdx !== null && dragIdx !== i) {
                  focusThisPane()
                  reorderPage(dragIdx, i)
                }
                setDragIdx(null)
                setOverIdx(null)
              }}
              onDragEnd={() => {
                setDragIdx(null)
                setOverIdx(null)
              }}
              className={cn(
                'group relative shrink-0 transition-transform',
                isOver && 'scale-105 ring-2 ring-[#A855F7] rounded-md',
                dragIdx === i && 'opacity-50'
              )}
            >
              <button
                onClick={() => setPageForPane(targetPane, i)}
                className={cn(
                  'block rounded-md overflow-hidden border-2 transition-all bg-white shadow-md',
                  pausedPresentation?.designId === designId && pausedPresentation?.index === i
                    ? 'border-emerald-400 ring-2 ring-emerald-400/45'
                    : i === currentPage
                      ? 'border-[#02C0CC]'
                      : 'border-white/20 hover:border-white/45'
                )}
                style={{ height: THUMB_H, width: thumbW }}
                title={p.title ? `${i + 1}. ${p.title} (drag to reorder)` : `Page ${i + 1} (drag to reorder)`}
                aria-label={`Go to page ${i + 1}`}
              >
                <div className={cn('w-full h-full pointer-events-none transition-opacity', p.hidden && 'opacity-40')}>
                  <DesignPreview page={p} width={ps.width} height={ps.height} lazy animated={false} />
                </div>
              </button>
              {pausedPresentation?.designId === designId && pausedPresentation?.index === i && (
                <span className="absolute -top-1.5 right-0 rounded bg-emerald-500 px-1 text-[8px] font-extrabold text-[#042f1a] shadow pointer-events-none">
                  LIVE
                </span>
              )}
              {p.hidden && (
                <span
                  className="absolute inset-x-1 bottom-1 rounded bg-black/75 px-1 py-0.5 text-[8px] font-bold text-white/85 text-center pointer-events-none"
                  title="Hidden from presentation playback"
                >
                  Hidden
                </span>
              )}
              <span className="absolute -top-1.5 -left-1.5 h-4 min-w-4 px-0.5 rounded-full bg-[#7630D7] text-white text-[9px] font-bold flex items-center justify-center shadow">
                {i + 1}
              </span>
              {p.locked && (
                <span
                  className="absolute -bottom-1.5 -left-1.5 h-4 w-4 rounded-full bg-[#1B1D24] border border-[#FFD166]/60 text-[#FFD166] flex items-center justify-center shadow"
                  title="Page locked"
                >
                  <Lock size={8} />
                </span>
              )}
              {p.notes?.trim() ? (
                <span
                  className="absolute -bottom-1.5 -right-1.5 h-4 w-4 rounded-full bg-[#02C0CC] text-white flex items-center justify-center shadow"
                  title="This page has speaker notes"
                >
                  <NotebookPen size={9} />
                </span>
              ) : null}
              {!isReadOnly && (
                <div className="absolute top-1 right-1 hidden group-hover:flex gap-0.5">
                  <button
                    type="button"
                    className={cn(
                      'h-5 w-5 rounded flex items-center justify-center',
                      p.hidden ? 'bg-amber-500 text-black hover:bg-amber-400' : 'bg-black/55 text-white hover:bg-black/80'
                    )}
                    onClick={() => { focusThisPane(); setPageHidden(i, !p.hidden) }}
                    title={p.hidden ? 'Show slide in presentation' : 'Hide slide from presentation'}
                    aria-label={p.hidden ? 'Show slide' : 'Hide slide'}
                  >
                    {p.hidden ? <Eye size={10} /> : <EyeOff size={10} />}
                  </button>
                  <button
                    type="button"
                    className="h-5 w-5 rounded bg-black/55 text-white flex items-center justify-center hover:bg-black/80"
                    onClick={() => { focusThisPane(); duplicatePage(i) }}
                    title="Duplicate page"
                    aria-label="Duplicate page"
                  >
                    <Copy size={10} />
                  </button>
                  {pages.length > 1 && (
                    <button
                      type="button"
                      className="h-5 w-5 rounded bg-black/55 text-white flex items-center justify-center hover:bg-red-600"
                      onClick={() => { focusThisPane(); deletePage(i) }}
                      title="Delete page"
                      aria-label="Delete page"
                    >
                      <Trash2 size={10} />
                    </button>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {!isReadOnly && (
        <button
          onClick={() => { focusThisPane(); addPage() }}
          className="h-9 w-9 rounded-lg border-2 border-dashed border-white/25 text-white/60 hover:border-[#02C0CC] hover:text-[#02C0CC] flex items-center justify-center shrink-0 bg-white/[0.06]"
          title="Add page"
          aria-label="Add page"
        >
          <Plus size={16} />
        </button>
      )}

      {/* Feature 1: Grid View (Slide Sorter) */}
      <button
        onClick={() => { focusThisPane(); setGridViewOpen(true) }}
        data-testid="grid-view-btn"
        className="h-9 px-2.5 rounded-lg border border-white/15 text-white/75 hover:border-[#02C0CC] hover:text-[#02C0CC] flex items-center gap-1.5 shrink-0 bg-white/[0.06] text-[11.5px] font-semibold transition-colors"
        title="Grid View — lihat & urutkan semua slide"
        aria-label="Open grid view"
      >
        <LayoutGrid size={14} />
        <span className="hidden sm:inline tabular-nums">{pages.length}</span>
      </button>

      {/* Feature 10: Inline Page Title + Lock Page toggle */}
      {page && (
        <div
          className={cn(
            'items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2 h-9 shrink-0',
            splitView ? 'hidden xl:flex' : 'hidden sm:flex'
          )}
        >
          {editingTitle && !isReadOnly ? (
            <input
              autoFocus
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => {
                focusThisPane()
                setPageTitle(currentPage, titleDraft)
                setEditingTitlePage(null)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  focusThisPane()
                  setPageTitle(currentPage, titleDraft)
                  setEditingTitlePage(null)
                } else if (e.key === 'Escape') {
                  setEditingTitlePage(null)
                }
                e.stopPropagation()
              }}
              placeholder={`Slide ${currentPage + 1}`}
              maxLength={60}
              className="w-28 bg-black/40 border border-[#02C0CC] rounded px-1.5 py-0.5 text-[11.5px] text-white outline-none"
              aria-label="Page title"
            />
          ) : (
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                if (isReadOnly) return
                setTitleDraft(page.title ?? '')
                setEditingTitlePage(currentPage)
              }}
              className="max-w-[116px] truncate text-[11.5px] font-medium text-white/80 hover:text-white disabled:cursor-default"
              title={isReadOnly ? (page.title || `Slide ${currentPage + 1}`) : 'Klik untuk beri nama halaman'}
            >
              {page.title || `Slide ${currentPage + 1}`}
            </button>
          )}
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => {
              if (isReadOnly) return
              focusThisPane()
              setPageHidden(currentPage, !page.hidden)
            }}
            data-testid="hide-page-btn"
            className={cn(
              'h-6 w-6 rounded flex items-center justify-center transition-colors disabled:opacity-35',
              page.hidden ? 'text-amber-300 bg-amber-400/15' : 'text-white/50 hover:text-white hover:bg-white/10'
            )}
            title={page.hidden ? 'Tampilkan slide saat presentasi' : 'Sembunyikan slide saat presentasi'}
            aria-label={page.hidden ? 'Show slide' : 'Hide slide'}
          >
            {page.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
          </button>
          <button
            type="button"
            disabled={isReadOnly}
            onClick={() => {
              if (isReadOnly) return
              focusThisPane()
              setPageLocked(currentPage, !page.locked)
            }}
            data-testid="lock-page-btn"
            className={cn(
              'h-6 w-6 rounded flex items-center justify-center transition-colors disabled:opacity-35',
              page.locked ? 'text-[#FFD166] bg-[#FFD166]/15' : 'text-white/50 hover:text-white hover:bg-white/10'
            )}
            title={page.locked ? 'Buka kunci halaman' : 'Kunci halaman'}
            aria-label={page.locked ? 'Unlock page' : 'Lock page'}
          >
            {page.locked ? <Lock size={12} /> : <LockOpen size={12} />}
          </button>
        </div>
      )}

      {/* v0.18 (Wave 3): speaker notes for the current page */}
      <div className="relative shrink-0">
        <button
          onClick={() => { setNotesOpen((v) => !v); setResizeOpen(false) }}
          className={cn(
            'h-9 w-9 rounded-lg border text-white/60 hover:border-[#02C0CC] hover:text-[#02C0CC] flex items-center justify-center bg-white/[0.06] transition-colors',
            notesOpen ? 'border-[#02C0CC] text-[#02C0CC]' : 'border-white/15',
            page?.notes ? 'text-[#02C0CC]' : ''
          )}
          title="Speaker notes"
          aria-label="Speaker notes"
          aria-expanded={notesOpen}
        >
          <NotebookPen size={15} />
        </button>
        {notesOpen && page && (
          <div className="absolute bottom-11 right-0 w-72 rounded-xl bg-[#16181D] border border-white/10 shadow-2xl p-3" data-testid="notes-popover">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-white/50 mb-2">
              Notes — page {currentPage + 1}
            </div>
            <textarea
              value={page.notes ?? ''}
              readOnly={isReadOnly}
              onFocus={() => {
                if (isReadOnly) return
                if (notesHistoryPushedRef.current !== page.id) {
                  focusThisPane()
                  pushHistory()
                  notesHistoryPushedRef.current = page.id
                }
              }}
              onBlur={() => {
                notesHistoryPushedRef.current = null
              }}
              onChange={(e) => {
                if (isReadOnly) return
                focusThisPane()
                setPageNotes(page.id, e.target.value)
              }}
              placeholder="Type speaker notes…"
              data-testid="notes-textarea"
              className="w-full h-28 resize-none rounded-lg bg-black/30 border border-white/10 px-2.5 py-2 text-[13px] text-white/85 placeholder:text-white/30 focus:outline-none focus:border-[#02C0CC]"
            />
            {/* v0.19 (Wave 4): AI notes generation (review gate inside) */}
            {!isReadOnly && (
              <div className="mt-1.5" onMouseDown={focusThisPane}>
                <NotesAIGenerator />
              </div>
            )}
            <div className="text-[11px] text-white/40 mt-1.5">
              Shown in presenter view — never on the canvas or in exports.
            </div>
          </div>
        )}
      </div>

      {/* v0.18 (Wave 3): per-page size */}
      <div className="relative shrink-0">
        <button
          onClick={() => (resizeOpen ? setResizeOpen(false) : openResize())}
          className={cn(
            'h-9 rounded-lg border text-white/60 hover:border-[#02C0CC] hover:text-[#02C0CC] flex items-center gap-1.5 bg-white/[0.06] transition-colors',
            splitView ? 'w-9 justify-center' : 'px-2.5',
            resizeOpen ? 'border-[#02C0CC] text-[#02C0CC]' : 'border-white/15'
          )}
          title="Resize this page"
          aria-label="Resize this page"
          aria-expanded={resizeOpen}
          data-testid="page-size-button"
        >
          <Scaling size={14} />
          {!splitView && (
            <span className="text-[11px] tabular-nums">
              {current.width}×{current.height}
            </span>
          )}
          {page?.width && page?.height ? <span className="w-1.5 h-1.5 rounded-full bg-[#FFB84C]" title="Custom page size" /> : null}
        </button>
        {resizeOpen && sizeDraft && page && (
          <div className="absolute bottom-11 right-0 w-72 rounded-xl bg-[#16181D] border border-white/10 shadow-2xl p-3" data-testid="page-size-popover">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-white/50 mb-2">
              Page {currentPage + 1} size
            </div>
            <div className="flex items-center gap-2 mb-2">
              <label className="flex items-center gap-1.5 flex-1">
                <span className="text-xs text-white/50">W</span>
                <input
                  inputMode="numeric"
                  value={sizeDraft.w}
                  onChange={(e) => setSizeDraft({ ...sizeDraft, w: e.target.value.replace(/[^0-9]/g, '') })}
                  className="w-full h-8 rounded-lg bg-black/30 border border-white/10 px-2 text-[13px] text-white focus:outline-none focus:border-[#02C0CC]"
                  data-testid="page-size-w"
                />
              </label>
              <span className="text-white/30">×</span>
              <label className="flex items-center gap-1.5 flex-1">
                <span className="text-xs text-white/50">H</span>
                <input
                  inputMode="numeric"
                  value={sizeDraft.h}
                  onChange={(e) => setSizeDraft({ ...sizeDraft, h: e.target.value.replace(/[^0-9]/g, '') })}
                  className="w-full h-8 rounded-lg bg-black/30 border border-white/10 px-2 text-[13px] text-white focus:outline-none focus:border-[#02C0CC]"
                  data-testid="page-size-h"
                />
              </label>
            </div>
            <div className="grid grid-cols-3 gap-1.5 mb-2">
              {PRESET_SIZES.slice(0, 6).map((p) => (
                <button
                  key={p.name}
                  onClick={() => setSizeDraft({ w: String(p.width), h: String(p.height) })}
                  className={cn(
                    'h-7 rounded-lg text-[10.5px] leading-tight border transition-colors',
                    sizeDraft.w === String(p.width) && sizeDraft.h === String(p.height)
                      ? 'border-[#02C0CC] text-[#02C0CC] bg-[#02C0CC]/10'
                      : 'border-white/10 text-white/60 hover:border-white/30'
                  )}
                >
                  {p.name}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={applyResize}
                className="flex-1 h-8 rounded-lg bg-[#02C0CC] text-[#0B0C10] text-xs font-semibold flex items-center justify-center gap-1 hover:bg-[#02C0CC]/85"
                data-testid="page-size-apply"
              >
                <Check size={13} /> Apply
              </button>
              {page.width || page.height ? (
                <button
                  onClick={resetPageSize}
                  className="h-8 px-2.5 rounded-lg border border-white/15 text-white/60 text-xs flex items-center gap-1 hover:border-white/35"
                  title="Back to the design size"
                >
                  <RotateCcw size={12} /> Reset
                </button>
              ) : null}
            </div>
            <div className="text-[11px] text-white/40 mt-1.5">
              Applies to this page only — other pages keep their size.
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
