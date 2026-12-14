'use client'

import { useState } from 'react'
import { X, Plus, Copy, Trash2, Lock, LockOpen, Eye, EyeOff, GripVertical, LayoutGrid } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { DesignPreview } from '@/components/design-preview'
import { pageSize } from '@/lib/editor-utils'
import { cn } from '@/lib/utils'

/** Canva-style Grid View (Slide Sorter) — drag-and-drop reorder, rename page titles, lock/unlock, duplicate & delete slides. */
export function GridViewOverlay() {
  const open = useEditorStore((s) => s.gridViewOpen)
  const setOpen = useEditorStore((s) => s.setGridViewOpen)
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const setCurrentPage = useEditorStore((s) => s.setCurrentPage)
  const reorderPage = useEditorStore((s) => s.reorderPage)
  const addPage = useEditorStore((s) => s.addPage)
  const duplicatePage = useEditorStore((s) => s.duplicatePage)
  const deletePage = useEditorStore((s) => s.deletePage)
  const setPageTitle = useEditorStore((s) => s.setPageTitle)
  const setPageLocked = useEditorStore((s) => s.setPageLocked)
  const setPageHidden = useEditorStore((s) => s.setPageHidden)
  const storeReadOnly = useEditorStore((s) => s.readOnly)
  const editingMode = useEditorStore((s) => s.editingMode)
  const readOnly = storeReadOnly || editingMode === 'viewing'
  const width = useEditorStore((s) => s.width)
  const height = useEditorStore((s) => s.height)

  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const [overIdx, setOverIdx] = useState<number | null>(null)
  const [editingTitleIdx, setEditingTitleIdx] = useState<number | null>(null)
  const [titleDraft, setTitleDraft] = useState('')

  if (!open) return null

  const commitTitle = (idx: number) => {
    setPageTitle(idx, titleDraft)
    setEditingTitleIdx(null)
  }

  return (
    <div
      data-testid="grid-view-overlay"
      className="fixed inset-0 z-50 flex flex-col bg-[#0F1015]/95 backdrop-blur-md text-white"
      role="dialog"
      aria-label="Grid view"
    >
      <header className="flex items-center justify-between px-5 h-14 border-b border-white/10 bg-[#16181D] shrink-0">
        <div className="flex items-center gap-2.5">
          <LayoutGrid size={18} className="text-[#02C0CC]" />
          <h2 className="text-sm font-bold tracking-tight">Grid View — {pages.length} slide{pages.length > 1 ? 's' : ''}</h2>
          <span className="text-[11px] text-white/45 hidden sm:inline">Drag slide untuk mengubah urutan • Klik 2× judul untuk rename</span>
        </div>
        <div className="flex items-center gap-2">
          {!readOnly && (
            <button
              type="button"
              onClick={addPage}
              className="h-8 px-3 rounded-lg bg-[#7630D7] hover:bg-[#8B5CF6] text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Plus size={14} /> Add Page
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="h-8 w-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-white/75 hover:text-white"
            aria-label="Close grid view"
          >
            <X size={16} />
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto cv-scroll p-6">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-5 max-w-[1440px] mx-auto">
          {pages.map((p, idx) => {
            const ps = pageSize(p, width, height)
            const active = idx === currentPage
            const isOver = overIdx === idx && dragIdx !== null && dragIdx !== idx
            return (
              <div
                key={p.id}
                draggable={!readOnly && editingTitleIdx !== idx}
                onDragStart={(e) => {
                  if (readOnly || editingTitleIdx === idx) return
                  setDragIdx(idx)
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', String(idx))
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (overIdx !== idx) setOverIdx(idx)
                }}
                onDragLeave={() => {
                  if (overIdx === idx) setOverIdx(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  if (dragIdx !== null && dragIdx !== idx) {
                    reorderPage(dragIdx, idx)
                  }
                  setDragIdx(null)
                  setOverIdx(null)
                }}
                onDragEnd={() => {
                  setDragIdx(null)
                  setOverIdx(null)
                }}
                className={cn(
                  'group flex flex-col rounded-2xl border bg-[#181A21] p-2.5 transition-all select-none',
                  active ? 'border-[#02C0CC] ring-2 ring-[#02C0CC]/30' : 'border-white/10 hover:border-white/25',
                  isOver && 'border-[#A855F7] ring-2 ring-[#A855F7]/50 scale-[1.02]',
                  dragIdx === idx && 'opacity-50'
                )}
              >
                {/* Header strip */}
                <div className="flex items-center gap-1.5 mb-2 min-w-0">
                  <GripVertical size={13} className="text-white/35 cursor-grab shrink-0" />
                  <span className="h-5 min-w-5 px-1 rounded-md bg-[#7630D7]/80 text-[10px] font-bold flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  {editingTitleIdx === idx ? (
                    <input
                      autoFocus
                      value={titleDraft}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onBlur={() => commitTitle(idx)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitTitle(idx)
                        if (e.key === 'Escape') {
                          e.nativeEvent.stopImmediatePropagation()
                          setEditingTitleIdx(null)
                        }
                        e.stopPropagation()
                      }}
                      className="flex-1 min-w-0 bg-white/10 border border-[#02C0CC] rounded px-1.5 py-0.5 text-[11px] outline-none"
                      placeholder={`Slide ${idx + 1}`}
                      maxLength={80}
                    />
                  ) : (
                    <span
                      onDoubleClick={() => {
                        if (readOnly) return
                        setEditingTitleIdx(idx)
                        setTitleDraft(p.title ?? '')
                      }}
                      className="flex-1 min-w-0 truncate text-[11.5px] font-medium text-white/80 cursor-text"
                      title={readOnly ? (p.title || `Slide ${idx + 1}`) : 'Double-click to rename slide'}
                    >
                      {p.title || `Slide ${idx + 1}`}
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => !readOnly && setPageHidden(idx, !p.hidden)}
                    className={cn(
                      'h-6 w-6 rounded-md flex items-center justify-center transition-colors shrink-0 disabled:opacity-35',
                      p.hidden ? 'text-amber-300 bg-amber-400/15' : 'text-white/40 hover:text-white hover:bg-white/10'
                    )}
                    title={p.hidden ? 'Show slide in presentation' : 'Hide slide from presentation'}
                    aria-label={p.hidden ? 'Show slide' : 'Hide slide'}
                  >
                    {p.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                  </button>
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => !readOnly && setPageLocked(idx, !p.locked)}
                    className={cn(
                      'h-6 w-6 rounded-md flex items-center justify-center transition-colors shrink-0 disabled:opacity-35',
                      p.locked ? 'text-[#FFD166] bg-[#FFD166]/15' : 'text-white/40 hover:text-white hover:bg-white/10'
                    )}
                    title={p.locked ? 'Unlock page' : 'Lock page'}
                    aria-label={p.locked ? 'Unlock page' : 'Lock page'}
                  >
                    {p.locked ? <Lock size={12} /> : <LockOpen size={12} />}
                  </button>
                </div>

                {/* Live thumbnail */}
                <button
                  type="button"
                  onClick={() => {
                    setCurrentPage(idx)
                    setOpen(false)
                  }}
                  className="relative w-full overflow-hidden rounded-xl bg-white shadow-md cursor-pointer"
                  style={{ aspectRatio: `${ps.width} / ${ps.height}` }}
                  aria-label={`Open slide ${idx + 1}`}
                >
                  <div className={cn('w-full h-full pointer-events-none transition-opacity', p.hidden && 'opacity-40')}>
                    <DesignPreview page={p} width={ps.width} height={ps.height} lazy animated={false} />
                  </div>
                  {p.hidden && (
                    <span className="absolute top-1.5 left-1.5 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-amber-300 flex items-center gap-1">
                      <EyeOff size={10} /> Hidden
                    </span>
                  )}
                  {p.locked && (
                    <span className="absolute top-1.5 right-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-[#FFD166] flex items-center gap-1">
                      <Lock size={10} /> Locked
                    </span>
                  )}
                </button>

                {/* Quick footer actions */}
                <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-white/[0.06] text-[10.5px] text-white/45">
                  <span>{p.elements.length} objects</span>
                  {!readOnly && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => duplicatePage(idx)}
                        className="h-6 px-1.5 rounded hover:bg-white/10 hover:text-white flex items-center gap-1"
                        title="Duplicate slide"
                      >
                        <Copy size={11} />
                      </button>
                      {pages.length > 1 && (
                        <button
                          type="button"
                          onClick={() => deletePage(idx)}
                          className="h-6 px-1.5 rounded hover:bg-red-500/20 hover:text-red-300 flex items-center gap-1"
                          title="Delete slide"
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}

          {/* Add new page card */}
          {!readOnly && (
            <button
              type="button"
              onClick={addPage}
              className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-white/15 hover:border-[#02C0CC] bg-white/[0.02] hover:bg-[#02C0CC]/[0.06] min-h-[160px] text-white/50 hover:text-[#02C0CC] transition-colors cursor-pointer"
            >
              <Plus size={24} />
              <span className="text-xs font-semibold">Add Slide</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
