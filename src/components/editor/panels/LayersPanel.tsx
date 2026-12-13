'use client'

import { useMemo, useState } from 'react'
import {
  ChevronUp,
  ChevronDown,
  ChevronRight,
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
  X,
} from 'lucide-react'
import { useEditorStore, currentPageData } from '@/store/editor-store'
import { filterLayersByQuery, findOverlappingLayers } from '@/lib/canva-power-ops'
import { cn } from '@/lib/utils'
import { isGroup, type AnyElement } from '@/lib/types'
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
  if (el.type === 'text') return (el.text || 'Text').slice(0, 32) || 'Text'
  if (el.type === 'sticker') return `Sticker ${el.char}`
  if (el.type === 'image') return 'Image'
  if (el.type === 'line') return el.label ? `Connector: ${el.label.slice(0, 20)}` : 'Line'
  if (el.type === 'stroke') return 'Stroke'
  if (el.type === 'path') return 'Graphic'
  if (el.type === 'group') return `Group (${el.children.length})`
  if (el.type === 'table') return 'Table'
  if (el.type === 'frame') return el.src ? 'Frame' : 'Empty frame'
  if (el.type === 'embed') return 'Embed card'
  if (el.type === 'chart') return CHART_KIND_LABELS[el.kind] ?? 'Chart'
  return el.type.charAt(0).toUpperCase() + el.type.slice(1)
}

/** Canva-style Interactive Layers Tree: multi-select, expandable groups, accurate DnD, search & Overlapping filter. */
export function LayersPanel() {
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const readOnly = useEditorStore((s) => s.readOnly)
  const editingMode = useEditorStore((s) => s.editingMode)
  const setSelection = useEditorStore((s) => s.setSelection)
  const selectToggle = useEditorStore((s) => s.selectToggle)
  const moveLayers = useEditorStore((s) => s.moveLayers)
  const reorderLayer = useEditorStore((s) => s.reorderLayer)
  const setLock = useEditorStore((s) => s.setLock)
  const setVisible = useEditorStore((s) => s.setVisible)
  const deleteSelection = useEditorStore((s) => s.deleteSelection)
  const groupSelection = useEditorStore((s) => s.groupSelection)
  const updateElements = useEditorStore((s) => s.updateElements)
  const setEditingGroupId = useEditorStore((s) => s.setEditingGroupId)
  const updateGroupChild = useEditorStore((s) => s.updateGroupChild)

  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'all' | 'overlapping'>('all')
  const [dragId, setDragId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<{ id: string; pos: 'above' | 'below' } | null>(null)
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({})

  const page = currentPageData({ pages, currentPage })
  const canEdit = !readOnly && editingMode !== 'viewing' && !page.locked
  const activeSelectionId = selectedIds[0] ?? null

  const commitRename = () => {
    if (!renaming || !canEdit) {
      setRenaming(null)
      return
    }
    const value = renaming.value.trim()
    updateElements([renaming.id], { name: value || undefined })
    setRenaming(null)
  }

  const ordered = useMemo(() => {
    if (tab === 'overlapping') {
      if (!activeSelectionId) return []
      return filterLayersByQuery(findOverlappingLayers(page.elements, activeSelectionId), query)
    }
    return filterLayersByQuery([...page.elements].reverse(), query)
  }, [page.elements, tab, activeSelectionId, query])

  const handleRowClick = (e: React.MouseEvent, elId: string) => {
    if (e.shiftKey && activeSelectionId && ordered.length > 0) {
      const a = ordered.findIndex((item) => item.id === activeSelectionId)
      const b = ordered.findIndex((item) => item.id === elId)
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a < b ? [a, b] : [b, a]
        setSelection(ordered.slice(lo, hi + 1).map((item) => item.id))
        return
      }
    }
    if (e.ctrlKey || e.metaKey) {
      selectToggle(elId)
      return
    }
    setSelection([elId])
  }

  /**
   * Compute the exact destination index in `page.elements` (where index 0 = back, len-1 = front)
   * matching the top/bottom drop indicator shown on the reversed UI list.
   */
  const handleDropOn = (targetElId: string, pos: 'above' | 'below') => {
    if (!canEdit || !dragId || dragId === targetElId) {
      setDragId(null)
      setDropTarget(null)
      return
    }
    const dragIdx = page.elements.findIndex((e) => e.id === dragId)
    const targetIdx = page.elements.findIndex((e) => e.id === targetElId)
    if (dragIdx !== -1 && targetIdx !== -1) {
      // Visual "above" = higher z-index; visual "below" = lower z-index.
      // After removing dragIdx from array, target shifts left by 1 if dragIdx < targetIdx.
      const shiftedTarget = dragIdx < targetIdx ? targetIdx - 1 : targetIdx
      const destIdx = pos === 'above' ? shiftedTarget + 1 : shiftedTarget
      reorderLayer(dragId, destIdx)
    }
    setDragId(null)
    setDropTarget(null)
  }

  const selectedUnlockable = page.elements.filter((el) => selectedIds.includes(el.id))
  const anySelectedLocked = selectedUnlockable.some((el) => el.locked)
  const anySelectedHidden = selectedUnlockable.some((el) => !el.visible)

  return (
    <div className="flex flex-col h-full" data-testid="layers-panel">
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.07] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm flex items-center gap-1.5">
              <Layers size={14} className="text-[#02C0CC]" /> Layers
            </h3>
            <p className="text-[11px] text-white/45 mt-0.5">Drag to reorder · Shift/Ctrl click multi-select</p>
          </div>
          <span className="text-[11px] text-white/40 tabular-nums">{page.elements.length}</span>
        </div>

        {/* All vs Overlapping filter tabs */}
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/[0.05] p-0.5">
          <button
            type="button"
            onClick={() => setTab('all')}
            aria-pressed={tab === 'all'}
            className={cn(
              'h-7 rounded-md text-[11.5px] font-semibold transition-colors',
              tab === 'all' ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white',
            )}
          >
            All ({page.elements.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('overlapping')}
            aria-pressed={tab === 'overlapping'}
            className={cn(
              'h-7 rounded-md text-[11.5px] font-semibold transition-colors',
              tab === 'overlapping' ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white',
            )}
            title="Show only layers overlapping the selected element"
          >
            Overlapping
          </button>
        </div>

        {/* Search input with clear button */}
        <div className="relative">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/35" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search layers (name, text, type)…"
            aria-label="Search layers"
            className="w-full h-8 rounded-lg bg-white/[0.06] border border-white/10 pl-7 pr-7 text-xs text-white placeholder:text-white/35 outline-none focus:border-[#02C0CC]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear layer search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded flex items-center justify-center text-white/45 hover:text-white hover:bg-white/10"
            >
              <X size={11} />
            </button>
          )}
        </div>

        {/* Bulk action bar when 1+ layers are selected */}
        {canEdit && selectedIds.length > 0 && (
          <div className="flex items-center justify-between gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px]">
            <span className="text-white/70 font-medium">{selectedIds.length} selected</span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                className="h-6 w-6 flex items-center justify-center rounded hover:bg-white/10 text-white/75"
                title="Bring forward"
                aria-label="Bring selected forward"
                onClick={() => moveLayers(selectedIds, 'up')}
              >
                <ChevronUp size={13} />
              </button>
              <button
                type="button"
                className="h-6 w-6 flex items-center justify-center rounded hover:bg-white/10 text-white/75"
                title="Send backward"
                aria-label="Send selected backward"
                onClick={() => moveLayers(selectedIds, 'down')}
              >
                <ChevronDown size={13} />
              </button>
              {selectedIds.length >= 2 && (
                <button
                  type="button"
                  className="h-6 px-1.5 flex items-center justify-center rounded hover:bg-white/10 text-white/80 font-medium"
                  title="Group selected"
                  onClick={() => groupSelection()}
                >
                  Group
                </button>
              )}
              <button
                type="button"
                className="h-6 w-6 flex items-center justify-center rounded hover:bg-white/10 text-white/75"
                title={anySelectedLocked ? 'Unlock selected' : 'Lock selected'}
                aria-label={anySelectedLocked ? 'Unlock selected' : 'Lock selected'}
                onClick={() => setLock(selectedIds, !anySelectedLocked)}
              >
                {anySelectedLocked ? <Lock size={12} className="text-[#FFD166]" /> : <LockOpen size={12} />}
              </button>
              <button
                type="button"
                className="h-6 w-6 flex items-center justify-center rounded hover:bg-white/10 text-white/75"
                title={anySelectedHidden ? 'Show selected' : 'Hide selected'}
                aria-label={anySelectedHidden ? 'Show selected' : 'Hide selected'}
                onClick={() => setVisible(selectedIds, anySelectedHidden)}
              >
                {anySelectedHidden ? <EyeOff size={12} /> : <Eye size={12} />}
              </button>
              <button
                type="button"
                className="h-6 w-6 flex items-center justify-center rounded hover:bg-red-500/20 text-white/75 hover:text-red-400"
                title="Delete selected unlocked"
                aria-label="Delete selected layers"
                onClick={() => deleteSelection()}
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto cv-scroll-dark p-2 space-y-0.5">
        {tab === 'overlapping' && !activeSelectionId && (
          <div className="text-center text-xs text-white/50 pt-10 px-4">
            Select an object on the canvas to inspect layers overlapping it.
          </div>
        )}
        {ordered.length === 0 && (tab === 'all' || activeSelectionId) && (
          <div className="text-center text-xs text-white/45 pt-10">
            {query ? `No layers matching "${query}".` : 'No elements on this page yet.'}
          </div>
        )}
        {ordered.map((el) => {
          const Icon = elementIcon(el)
          const selected = selectedIds.includes(el.id)
          const groupEl = isGroup(el) ? el : null
          const isExpanded = Boolean(groupEl && expandedGroups[el.id])
          const isDropAbove = dropTarget?.id === el.id && dropTarget.pos === 'above' && dragId !== el.id
          const isDropBelow = dropTarget?.id === el.id && dropTarget.pos === 'below' && dragId !== el.id

          return (
            <div key={el.id}>
              <div
                draggable={canEdit && !renaming}
                onDragStart={(e) => {
                  if (!canEdit) return
                  setDragId(el.id)
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', el.id)
                }}
                onDragOver={(e) => {
                  if (!canEdit || !dragId || dragId === el.id) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  const rect = e.currentTarget.getBoundingClientRect()
                  const pos: 'above' | 'below' = e.clientY < rect.top + rect.height / 2 ? 'above' : 'below'
                  if (dropTarget?.id !== el.id || dropTarget.pos !== pos) {
                    setDropTarget({ id: el.id, pos })
                  }
                }}
                onDragLeave={() => {
                  if (dropTarget?.id === el.id) setDropTarget(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  const rect = e.currentTarget.getBoundingClientRect()
                  const pos: 'above' | 'below' = e.clientY < rect.top + rect.height / 2 ? 'above' : 'below'
                  handleDropOn(el.id, pos)
                }}
                onDragEnd={() => {
                  setDragId(null)
                  setDropTarget(null)
                }}
                className={cn(
                  'group flex items-center gap-1.5 rounded-lg px-2 py-1.5 cursor-pointer text-sm border border-transparent transition-all',
                  selected ? 'bg-[#7630D7]/25 text-white border-[#7630D7]/40' : 'text-white/80 hover:bg-white/[0.06]',
                  isDropAbove && 'border-t-2 border-t-[#02C0CC] bg-[#02C0CC]/10',
                  isDropBelow && 'border-b-2 border-b-[#02C0CC] bg-[#02C0CC]/10',
                  dragId === el.id && 'opacity-45',
                )}
                onClick={(e) => handleRowClick(e, el.id)}
              >
                {canEdit && (
                  <GripVertical size={12} className="text-white/25 group-hover:text-white/55 cursor-grab shrink-0" />
                )}
                {groupEl ? (
                  <button
                    type="button"
                    aria-label={isExpanded ? 'Collapse group' : 'Expand group'}
                    aria-expanded={isExpanded}
                    onClick={(e) => {
                      e.stopPropagation()
                      setExpandedGroups((prev) => ({ ...prev, [el.id]: !prev[el.id] }))
                    }}
                    className="h-5 w-5 -ml-0.5 flex items-center justify-center rounded hover:bg-white/10 text-white/60 shrink-0"
                  >
                    <ChevronRight size={12} className={cn('transition-transform', isExpanded && 'rotate-90')} />
                  </button>
                ) : null}
                <Icon size={14} className="shrink-0 opacity-75" />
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
                      if (e.key === 'Escape') {
                        e.nativeEvent.stopImmediatePropagation()
                        setRenaming(null)
                      }
                    }}
                    className="flex-1 min-w-0 bg-white/10 border border-[#7630D7] rounded-md px-1.5 py-0.5 text-[12.5px] text-white outline-none"
                    aria-label="Layer name"
                    maxLength={60}
                  />
                ) : (
                  <span
                    className={cn('flex-1 min-w-0 truncate text-[12.5px]', !el.visible && 'opacity-40')}
                    title={canEdit ? 'Double-click to rename' : elementLabel(el)}
                    onDoubleClick={(e) => {
                      if (!canEdit) return
                      e.stopPropagation()
                      setRenaming({ id: el.id, value: el.name ?? elementLabel(el) })
                    }}
                  >
                    {elementLabel(el)}
                  </span>
                )}

                {/* Compact always-accessible visibility & lock toggles — never crushes layer label */}
                <button
                  type="button"
                  disabled={!canEdit}
                  className={cn(
                    'h-6 w-6 flex items-center justify-center rounded hover:bg-white/10 shrink-0 disabled:opacity-35',
                    !el.locked && 'opacity-35 group-hover:opacity-100',
                    el.locked && 'opacity-100 text-[#FFD166]',
                  )}
                  title={el.locked ? 'Unlock' : 'Lock'}
                  aria-label={el.locked ? 'Unlock layer' : 'Lock layer'}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (canEdit) setLock([el.id], !el.locked)
                  }}
                >
                  {el.locked ? <Lock size={12} /> : <LockOpen size={12} />}
                </button>
                <button
                  type="button"
                  disabled={!canEdit}
                  className={cn(
                    'h-6 w-6 flex items-center justify-center rounded hover:bg-white/10 shrink-0 disabled:opacity-35',
                    el.visible && 'opacity-35 group-hover:opacity-100',
                    !el.visible && 'opacity-100 text-white/60',
                  )}
                  title={el.visible ? 'Hide' : 'Show'}
                  aria-label={el.visible ? 'Hide layer' : 'Show layer'}
                  onClick={(e) => {
                    e.stopPropagation()
                    if (canEdit) setVisible([el.id], !el.visible)
                  }}
                >
                  {el.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
              </div>

              {/* Expandable group child rows */}
              {groupEl && isExpanded && (
                <div className="ml-5 pl-2 border-l border-white/10 my-0.5 space-y-0.5">
                  {groupEl.children.map((child) => {
                    const ChildIcon = elementIcon(child)
                    return (
                      <div
                        key={child.id}
                        className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] text-white/65 hover:bg-white/[0.05] hover:text-white cursor-pointer"
                        onClick={() => {
                          setSelection([groupEl.id])
                          if (canEdit) setEditingGroupId(groupEl.id)
                        }}
                      >
                        <ChildIcon size={12} className="shrink-0 opacity-70" />
                        <span className={cn('flex-1 min-w-0 truncate', !child.visible && 'opacity-40')}>
                          {elementLabel(child)}
                        </span>
                        <button
                          type="button"
                          disabled={!canEdit}
                          className="h-5 w-5 flex items-center justify-center rounded hover:bg-white/10 shrink-0 disabled:opacity-35"
                          title={child.visible ? 'Hide child' : 'Show child'}
                          aria-label={child.visible ? 'Hide group child' : 'Show group child'}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (canEdit) updateGroupChild(groupEl.id, child.id, { visible: !child.visible })
                          }}
                        >
                          {child.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
