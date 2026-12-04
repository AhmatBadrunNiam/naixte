'use client'

import { useMemo, useState } from 'react'
import { Search, Type, Square, ArrowRight, Table2, Network, X, Sparkles } from 'lucide-react'
import { useEditorStore, currentPageData } from '@/store/editor-store'
import { pageSize } from '@/lib/editor-utils'
import {
  buildQuickInsertElements,
  QUICK_INSERT_ITEMS,
  type QuickInsertItemDef,
} from '@/lib/canva-power-ops'
import { cn } from '@/lib/utils'

function categoryIcon(cat: QuickInsertItemDef['category']) {
  switch (cat) {
    case 'Text': return Type
    case 'Shapes': return Square
    case 'Connectors': return ArrowRight
    case 'Data': return Table2
    case 'Diagrams': return Network
  }
}

/** Canva-style `/` Quick-Insert command palette — keyboard-first instant element & diagram insertion. */
export function QuickInsertPalette() {
  const open = useEditorStore((s) => s.quickInsertOpen)
  const setOpen = useEditorStore((s) => s.setQuickInsertOpen)
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const width = useEditorStore((s) => s.width)
  const height = useEditorStore((s) => s.height)
  const addElement = useEditorStore((s) => s.addElement)
  const setSelection = useEditorStore((s) => s.setSelection)

  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return QUICK_INSERT_ITEMS
    return QUICK_INSERT_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q))
    )
  }, [query])

  if (!open) return null

  const safeIdx = filtered.length > 0 ? Math.min(activeIdx, filtered.length - 1) : 0

  const insertItem = (item: QuickInsertItemDef) => {
    const page = currentPageData({ pages, currentPage })
    const { width: pw, height: ph } = pageSize(page, width, height)
    const created = buildQuickInsertElements(item.id, pw, ph)
    for (const el of created) addElement(el)
    if (created.length > 1) setSelection(created.map((e) => e.id))
    setQuery('')
    setActiveIdx(0)
    setOpen(false)
  }

  return (
    <div
      data-testid="quick-insert-palette"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] bg-black/45 backdrop-blur-[2px]"
      onMouseDown={() => setOpen(false)}
      role="dialog"
      aria-label="Quick insert command palette"
    >
      <div
        className="w-full max-w-[440px] mx-4 rounded-2xl border border-white/15 bg-[#1B1D24]/98 text-white shadow-[0_20px_60px_rgba(0,0,0,0.65)] overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-3.5 h-12 border-b border-white/10">
          <Sparkles size={15} className="text-[#02C0CC] shrink-0" />
          <Search size={14} className="text-white/40 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIdx(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActiveIdx((i) => (filtered.length ? (i + 1) % filtered.length : 0))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActiveIdx((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0))
              } else if (e.key === 'Enter' && filtered[safeIdx]) {
                e.preventDefault()
                insertItem(filtered[safeIdx])
              } else if (e.key === 'Escape') {
                e.preventDefault()
                setOpen(false)
              }
              e.stopPropagation()
            }}
            placeholder="Ketik objek: heading, card, arrow, table, fishbone…"
            aria-label="Search quick insert elements"
            className="flex-1 bg-transparent text-sm text-white placeholder:text-white/35 outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="h-6 w-6 rounded-md hover:bg-white/10 flex items-center justify-center text-white/50 hover:text-white"
            aria-label="Close quick insert"
          >
            <X size={14} />
          </button>
        </div>

        <div className="max-h-[340px] overflow-y-auto cv-scroll-dark p-1.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-white/40">Tidak ada elemen cocok untuk &ldquo;{query}&rdquo;</div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = categoryIcon(item.category)
              const active = idx === safeIdx
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => insertItem(item)}
                  className={cn(
                    'w-full flex items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors',
                    active ? 'bg-[#7630D7]/30 text-white' : 'text-white/80 hover:bg-white/[0.06]'
                  )}
                >
                  <span
                    className={cn(
                      'h-8 w-8 rounded-lg flex items-center justify-center shrink-0',
                      active ? 'bg-[#7630D7] text-white' : 'bg-white/[0.07] text-white/70'
                    )}
                  >
                    <Icon size={15} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-semibold truncate">{item.label}</div>
                    <div className="text-[11px] text-white/45 truncate">{item.description}</div>
                  </div>
                  <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-white/[0.07] text-white/50 shrink-0">
                    {item.category}
                  </span>
                </button>
              )
            })
          )}
        </div>

        <div className="flex items-center justify-between px-3.5 py-2 border-t border-white/[0.07] bg-black/20 text-[10.5px] text-white/45">
          <span>↑↓ navigasi • Enter sisipkan • Esc tutup</span>
          <span>Shortcut: /</span>
        </div>
      </div>
    </div>
  )
}
