'use client'

import { useMemo, useState } from 'react'
import {
  ChevronUp,
  ChevronDown,
  ChevronsUp,
  ChevronsDown,
  Lock,
  LockOpen,
  Eye,
  EyeOff,
  Trash2,
  Type,
  Image as ImageIcon,
  Square,
  Minus,
  Smile,
  PenTool,
  Group as GroupIcon,
  Table2,
  Frame as FrameIcon,
  ExternalLink,
  BarChart3,
  GripVertical,
  Search,
  Layers,
} from 'lucide-react'
import { useEditorStore, currentPageData } from '@/store/editor-store'
import { filterLayersByQuery, findOverlappingLayers } from '@/lib/canva-power-ops'
import { cn } from '@/lib/utils'
import type { AnyElement } from '@/lib/types'
import { CHART_KIND_LABELS } from '@/lib/types'

function elementIcon(el: AnyElement) {
  switch (el.type) {
    case 'text': return Type
    case 'image': return ImageIcon
    case 'line': return Minus
    case 'stroke': return PenTool
    case 'sticker': return Smile
    case 'path': return PenTool
    case 'group': return GroupIcon
    case 'table': return Table2
    case 'frame': return FrameIcon
    case 'embed': return ExternalLink
    case 'chart': return BarChart3
    default: return Square
  }
}

function elementLabel(el: AnyElement): string {
  if (el.name) return el.name
  if (el.type === 'text') return (el.text || 'Text').slice(0, 26) || 'Text'
  if (el.type === 'sticker') return `Sticker ${el.char}`
  if (el.type === 'image') return 'Image'
  if (el.type === 'line') return el.label ? `Connector: ${el.label.slice(0, 18)}` : 'Line'
  if (el.type === 'stroke') return 'Stroke'
  if (el.type === 'path') return 'Graphic'
  if (el.type === 'group') return `Group (${el.children.length})`
  if (el.type === 'table') return 'Table'
  if (el.type === 'frame') return el.src ? 'Frame' : 'Empty frame'
  if (el.type === 'embed') return 'Embed card'
  if (el.type === 'chart') return CHART_KIND_LABELS[el.kind] ?? 'Chart'
  return el.type.charAt(0).toUpperCase() + el.type.slice(1)
}

/** Canva-style Layers panel with Drag-and-Drop reorder, Search, and All / Overlapping filter tabs. */
export function LayersPanel() {
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const setSelection = useEditorStore((s) => s.setSelection)
  const moveLayer = useEditorStore((s) => s.moveLayer)
  const reorderLayer = useEditorStore((s) => s.reorderLayer)
  const setLock = useEditorStore((s) => s.setLock)
  const setVisible = useEditorStore((s) => s.setVisible)
  const deleteSelection = useEditorStore((s) => s.deleteSelection)
  const updateElements = useEditorStore((s) => s.updateElements)

  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'all' | 'overlapping'>('all')
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)

  const commitRename = () => {
    if (!renaming) return
    const value = renaming.value.trim()
    updateElements([renaming.id], { name: value || undefined })
    setRenaming(null)
  }

  const page = currentPageData({ pages, currentPage })
  const activeSelectionId = selectedIds[0] ?? null

  const ordered = useMemo(() => {
    const base =
      tab === 'overlapping' && activeSelectionId
        ? findOverlappingLayers(page.elements, activeSelectionId)
        : [...page.elements].reverse()
    return filterLayersByQuery(base, query)
  }, [page.elements, tab, activeSelectionId, query])

  const handleDropOn = (targetElId: string) => {
    if (!dragId || dragId === targetElId) return
    const targetIdx = page.elements.findIndex((e) => e.id === targetElId)
    if (targetIdx !== -1) {
      reorderLayer(dragId, targetIdx)
    }
    setDragId(null)
    setOverId(null)
  }

  return (
    <div className="flex flex-col h-full" data-testid="layers-panel">
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.07] space-y-2.5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm flex items-center gap-1.5">
              <Layers size={14} className="text-[#02C0CC]" /> Layers
            </h3>
            <p className="text-[11px] text-white/45 mt-0.5">Drag untuk ubah urutan • Paling atas = terdepan</p>
          </div>
          <span className="text-[11px] text-white/40 tabular-nums">{page.elements.length}</span>
        </div>

        {/* All vs Overlapping filter tabs (Canva Position → Layers parity) */}
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/[0.05] p-0.5">
          <button
            type="button"
            onClick={() => setTab('all')}
            className={cn(
              'h-7 rounded-md text-[11.5px] font-semibold transition-colors',
              tab === 'all' ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white'
            )}
          >
            All ({page.elements.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('overlapping')}
            className={cn(
              'h-7 rounded-md text-[11.5px] font-semibold transition-colors',
              tab === 'overlapping' ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white'
            )}
            title="Tampilkan hanya elemen yang bertumpuk dengan objek terpilih"
          >
            Overlapping
          </button>
        </div>

        {/* Search input */}
        <div className="relative">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/35" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari layer (nama, teks, tipe)…"
            aria-label="Search layers"
            className="w-full h-8 rounded-lg bg-white/[0.06] border border-white/10 pl-7 pr-2.5 text-xs text-white placeholder:text-white/35 outline-none focus:border-[#02C0CC]"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto cv-scroll-dark p-2">
        {tab === 'overlapping' && !activeSelectionId && (
          <div className="text-center text-xs text-white/40 pt-10 px-4">
            Klik salah satu objek di kanvas untuk melihat semua layer yang bertumpuk dengannya.
          </div>
        )}
        {ordered.length === 0 && (tab === 'all' || activeSelectionId) && (
          <div className="text-center text-xs text-white/40 pt-10">
            {query ? `Tidak ada layer cocok "${query}".` : 'Belum ada elemen di halaman ini.'}
          </div>
        )}
        {ordered.map((el) => {
          const Icon = elementIcon(el)
          const selected = selectedIds.includes(el.id)
          const isDropTarget = overId === el.id && dragId !== null && dragId !== el.id
          return (
            <div
              key={el.id}
              draggable={!renaming}
              onDragStart={(e) => {
                setDragId(el.id)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', el.id)
              }}
              onDragOver={(e) => {
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                if (overId !== el.id) setOverId(el.id)
              }}
              onDragLeave={() => {
                if (overId === el.id) setOverId(null)
              }}
              onDrop={(e) => {
                e.preventDefault()
                handleDropOn(el.id)
              }}
              onDragEnd={() => {
                setDragId(null)
                setOverId(null)
              }}
              className={cn(
                'group flex items-center gap-1.5 rounded-lg px-2 py-2 cursor-pointer text-sm border border-transparent transition-all',
                selected ? 'bg-[#7630D7]/25 text-white border-[#7630D7]/40' : 'text-white/75 hover:bg-white/[0.06]',
                isDropTarget && 'border-t-2 border-t-[#02C0CC] bg-[#02C0CC]/10',
                dragId === el.id && 'opacity-45'
              )}
              onClick={() => setSelection([el.id])}
            >
              <GripVertical size={12} className="text-white/30 group-hover:text-white/60 cursor-grab shrink-0" />
              <Icon size={14} className="shrink-0 opacity-80" />
              {renaming?.id === el.id ? (
                <input
                  autoFocus
                  value={renaming.value}
                  onChange={(e) => setRenaming((r) => (r ? { ...r, value: e.target.value } : r))}
                  onBlur={commitRename}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    e.stopPropagation()
                    if (e.key === 'Enter') commitRename()
                    if (e.key === 'Escape') setRenaming(null)
                  }}
                  className="flex-1 min-w-0 bg-white/10 border border-[#7630D7] rounded-md px-1.5 py-0.5 text-[13px] outline-none"
                  aria-label="Layer name"
                  maxLength={60}
                />
              ) : (
                <span
                  className={cn('flex-1 truncate text-[12.5px]', !el.visible && 'opacity-40')}
                  title="Double-click to rename"
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    setRenaming({ id: el.id, value: el.name ?? elementLabel(el) })
                  }}
                >
                  {elementLabel(el)}
                </span>
              )}

              <div className="hidden group-hover:flex items-center gap-0.5">
                <button className="h-6 w-6 flex items-center justify-center rounded hover:bg-white/10" title="Bring to front" aria-label="Bring to front" onClick={(e) => { e.stopPropagation(); moveLayer(el.id, 'front') }}>
                  <ChevronsUp size={13} />
                </button>
                <button className="h-6 w-6 flex items-center justify-center rounded hover:bg-white/10" title="Move up" aria-label="Move up" onClick={(e) => { e.stopPropagation(); moveLayer(el.id, 'up') }}>
                  <ChevronUp size={13} />
                </button>
                <button className="h-6 w-6 flex items-center justify-center rounded hover:bg-white/10" title="Move down" aria-label="Move down" onClick={(e) => { e.stopPropagation(); moveLayer(el.id, 'down') }}>
                  <ChevronDown size={13} />
                </button>
                <button className="h-6 w-6 flex items-center justify-center rounded hover:bg-white/10" title="Send to back" aria-label="Send to back" onClick={(e) => { e.stopPropagation(); moveLayer(el.id, 'back') }}>
                  <ChevronsDown size={13} />
                </button>
                <button className="h-6 w-6 flex items-center justify-center rounded hover:bg-red-500/20 hover:text-red-400" title="Delete" aria-label="Delete layer" onClick={(e) => { e.stopPropagation(); setSelection([el.id]); deleteSelection() }}>
                  <Trash2 size={13} />
                </button>
              </div>

              <button
                className={cn('h-6 w-6 flex items-center justify-center rounded hover:bg-white/10 shrink-0', !el.locked && 'opacity-0 group-hover:opacity-100', el.locked && 'opacity-100 text-[#FFD166]')}
                title={el.locked ? 'Unlock' : 'Lock'}
                aria-label={el.locked ? 'Unlock layer' : 'Lock layer'}
                onClick={(e) => { e.stopPropagation(); setLock([el.id], !el.locked) }}
              >
                {el.locked ? <Lock size={12} /> : <LockOpen size={12} />}
              </button>
              <button
                className={cn('h-6 w-6 flex items-center justify-center rounded hover:bg-white/10 shrink-0', el.visible && 'opacity-0 group-hover:opacity-100', !el.visible && 'opacity-100')}
                title={el.visible ? 'Hide' : 'Show'}
                aria-label={el.visible ? 'Hide layer' : 'Show layer'}
                onClick={(e) => { e.stopPropagation(); setVisible([el.id], !el.visible) }}
              >
                {el.visible ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
