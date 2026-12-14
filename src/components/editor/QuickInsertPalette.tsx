'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Search,
  Type,
  Square,
  ArrowRight,
  Table2,
  Network,
  X,
  Sparkles,
  Wand2,
  Layers,
  Grid3X3,
  Ruler,
  AlignHorizontalJustifyCenter,
  CopyPlus,
  PaintRoller,
  FlipHorizontal,
  Maximize2,
  Presentation,
  Group,
  QrCode,
  Frame,
  Palette,
} from 'lucide-react'
import { addFrame } from './add-element'
import { useEditorStore, currentPageData } from '@/store/editor-store'
import { pageSize } from '@/lib/editor-utils'
import {
  buildQuickInsertElements,
  QUICK_INSERT_ITEMS,
  type QuickInsertItemDef,
} from '@/lib/canva-power-ops'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

interface PaletteCommand {
  kind: 'action'
  id: string
  label: string
  category: 'Actions' | 'View'
  description: string
  keywords: string[]
  icon: React.ComponentType<{ size?: number; className?: string }>
  disabled?: boolean
  run: () => void
}

type PaletteEntry =
  | ({ kind: 'insert' } & QuickInsertItemDef)
  | PaletteCommand

function categoryIcon(cat: QuickInsertItemDef['category']) {
  switch (cat) {
    case 'Text': return Type
    case 'Shapes': return Square
    case 'Connectors': return ArrowRight
    case 'Data': return Table2
    case 'Diagrams': return Network
  }
}

/** Canva-style `/` & `Ctrl+/` unified Quick-Insert + Command Palette. */
export function QuickInsertPalette() {
  const open = useEditorStore((s) => s.quickInsertOpen)
  const setOpen = useEditorStore((s) => s.setQuickInsertOpen)
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const width = useEditorStore((s) => s.width)
  const height = useEditorStore((s) => s.height)
  const readOnly = useEditorStore((s) => s.readOnly)
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const addElementsBulk = useEditorStore((s) => s.addElementsBulk)

  const [query, setQuery] = useState('')
  const [activeIdx, setActiveIdx] = useState(0)
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([])

  const closePalette = () => {
    setQuery('')
    setActiveIdx(0)
    setOpen(false)
  }

  const commands = useMemo<PaletteCommand[]>(() => {
    const hasSel = selectedIds.length > 0
    const multiSel = selectedIds.length >= 2
    const pageLocked = Boolean(pages[currentPage]?.locked)
    const canEdit = !readOnly && !pageLocked
    return [
      {
        kind: 'action',
        id: 'cmd-align-center',
        label: 'Align center & middle',
        category: 'Actions',
        description: 'Center selected elements horizontally and vertically',
        keywords: ['center', 'middle', 'align', 'tengah'],
        icon: AlignHorizontalJustifyCenter,
        disabled: !canEdit || !hasSel,
        run: () => {
          const st = useEditorStore.getState()
          st.alignElements(st.selectedIds, 'cx')
          st.alignElements(st.selectedIds, 'cy')
        },
      },
      {
        kind: 'action',
        id: 'cmd-tidy-up',
        label: 'Tidy up selection',
        category: 'Actions',
        description: 'Auto-align and evenly space selected elements',
        keywords: ['tidy', 'space', 'rapikan', 'distribute'],
        icon: Wand2,
        disabled: !canEdit || !multiSel,
        run: () => useEditorStore.getState().tidyUpSelection('auto'),
      },
      {
        kind: 'action',
        id: 'cmd-match-size',
        label: 'Match same size',
        category: 'Actions',
        description: 'Resize selected elements to match the first selected element',
        keywords: ['match', 'size', 'same', 'width', 'height', 'ukuran'],
        icon: Maximize2,
        disabled: !canEdit || !multiSel,
        run: () => useEditorStore.getState().matchSizeSelection('both'),
      },
      {
        kind: 'action',
        id: 'cmd-copy-all-pages',
        label: 'Copy selection to all pages',
        category: 'Actions',
        description: 'Stamp selected header, logo, or footer onto every other slide',
        keywords: ['copy', 'all', 'pages', 'slides', 'watermark', 'footer', 'header'],
        icon: CopyPlus,
        disabled: !canEdit || !hasSel || pages.length < 2,
        run: () => {
          const n = useEditorStore.getState().copySelectionToAllPages()
          if (n > 0) toast({ title: `Copied to ${n} other page${n > 1 ? 's' : ''}` })
        },
      },
      {
        kind: 'action',
        id: 'cmd-select-similar-color',
        label: 'Select similar color',
        category: 'Actions',
        description: 'Select all elements sharing the same fill or stroke color',
        keywords: ['select', 'similar', 'color', 'warna'],
        icon: PaintRoller,
        disabled: !hasSel,
        run: () => {
          const n = useEditorStore.getState().selectSimilarElements('color')
          toast({ title: `Selected ${n} matching element${n === 1 ? '' : 's'}` })
        },
      },
      {
        kind: 'action',
        id: 'cmd-group',
        label: 'Group selection',
        category: 'Actions',
        description: 'Combine selected elements into a group (Ctrl+G)',
        keywords: ['group', 'gabung'],
        icon: Group,
        disabled: !canEdit || !multiSel,
        run: () => useEditorStore.getState().groupSelection(),
      },
      {
        kind: 'action',
        id: 'cmd-flip-h',
        label: 'Flip horizontal',
        category: 'Actions',
        description: 'Mirror selected element horizontally',
        keywords: ['flip', 'mirror', 'horizontal'],
        icon: FlipHorizontal,
        disabled: !canEdit || !hasSel,
        run: () => useEditorStore.getState().flipSelection('h'),
      },
      {
        kind: 'action',
        id: 'cmd-copy-style',
        label: 'Copy style (Format painter)',
        category: 'Actions',
        description: 'Copy fill, font, effects, and blend mode to apply on another element',
        keywords: ['copy', 'style', 'format', 'painter'],
        icon: PaintRoller,
        disabled: !hasSel,
        run: () => {
          useEditorStore.getState().copyStyleFromSelection()
          toast({ title: 'Style copied — click a target element to apply' })
        },
      },
      {
        kind: 'action',
        id: 'cmd-toggle-grid',
        label: 'Toggle canvas grid',
        category: 'View',
        description: 'Show or hide alignment grid overlay',
        keywords: ['grid', 'view', 'snap'],
        icon: Grid3X3,
        run: () => {
          const st = useEditorStore.getState()
          st.setShowGrid(!st.showGrid)
        },
      },
      {
        kind: 'action',
        id: 'cmd-toggle-rulers',
        label: 'Toggle rulers & guides',
        category: 'View',
        description: 'Show or hide page rulers (Shift+R)',
        keywords: ['rulers', 'guides', 'penggaris'],
        icon: Ruler,
        run: () => useEditorStore.getState().toggleRulers(),
      },
      {
        kind: 'action',
        id: 'cmd-toggle-margins',
        label: 'Toggle print margins & bleed',
        category: 'View',
        description: 'Show or hide print safe margins and bleed guides',
        keywords: ['margins', 'bleed', 'print', 'cetak'],
        icon: Grid3X3,
        run: () => {
          const st = useEditorStore.getState()
          st.toggleMargins()
          st.toggleBleed()
        },
      },
      {
        kind: 'action',
        id: 'cmd-open-layers',
        label: 'Open Layers panel',
        category: 'View',
        description: 'Inspect, reorder, lock, or rename elements on this page',
        keywords: ['layers', 'order', 'z-index'],
        icon: Layers,
        run: () => useEditorStore.getState().setPanel('layers'),
      },
      {
        kind: 'action',
        id: 'cmd-open-qr',
        label: 'QR Code Studio (URL / WhatsApp / Wi-Fi)',
        category: 'Actions',
        description: 'Open Apps panel to build a custom re-editable QR code',
        keywords: ['qr', 'code', 'barcode', 'whatsapp', 'wifi', 'vcard'],
        icon: QrCode,
        disabled: !canEdit,
        run: () => useEditorStore.getState().setPanel('apps'),
      },
      {
        kind: 'action',
        id: 'cmd-add-polaroid-frame',
        label: 'Insert Polaroid photo frame',
        category: 'Actions',
        description: 'Add a drop-to-fill Polaroid photo frame onto the canvas',
        keywords: ['frame', 'photo', 'polaroid', 'bingkai'],
        icon: Frame,
        disabled: !canEdit,
        run: () => addFrame('polaroid'),
      },
      {
        kind: 'action',
        id: 'cmd-add-arch-frame',
        label: 'Insert Arch photo frame',
        category: 'Actions',
        description: 'Add a drop-to-fill editorial Arch photo frame',
        keywords: ['frame', 'arch', 'photo', 'bingkai'],
        icon: Frame,
        disabled: !canEdit,
        run: () => addFrame('arch'),
      },
      {
        kind: 'action',
        id: 'cmd-add-phone-frame',
        label: 'Insert Phone screen frame',
        category: 'Actions',
        description: 'Add a drop-to-fill smartphone bezel frame',
        keywords: ['frame', 'phone', 'mockup', 'mobile'],
        icon: Frame,
        disabled: !canEdit,
        run: () => addFrame('phone'),
      },
      {
        kind: 'action',
        id: 'cmd-open-styles',
        label: 'Open Design Templates & Styles Studio',
        category: 'View',
        description: 'Browse 600+ templates and 24 curated 1-click Styles packs',
        keywords: ['templates', 'styles', 'theme', 'palette', 'font'],
        icon: Palette,
        run: () => useEditorStore.getState().setPanel('templates'),
      },
      {
        kind: 'action',
        id: 'cmd-present',
        label: 'Start Presenter view',
        category: 'View',
        description: 'Open full-screen slideshow with speaker notes',
        keywords: ['present', 'slideshow', 'play'],
        icon: Presentation,
        run: () => useEditorStore.getState().setPresentOpen(true),
      },
    ]
  }, [selectedIds.length, pages, currentPage, readOnly])

  const allEntries = useMemo<PaletteEntry[]>(() => {
    const pageLocked = Boolean(pages[currentPage]?.locked)
    const inserts: PaletteEntry[] = readOnly || pageLocked
      ? []
      : QUICK_INSERT_ITEMS.map((item) => ({ kind: 'insert' as const, ...item }))
    const availableActions = commands.filter((c) => !c.disabled)
    return [...inserts, ...availableActions]
  }, [commands, pages, currentPage, readOnly])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allEntries
    return allEntries.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q)),
    )
  }, [query, allEntries])

  const safeIdx = filtered.length > 0 ? Math.min(activeIdx, filtered.length - 1) : 0

  useEffect(() => {
    if (!open) return
    itemRefs.current[safeIdx]?.scrollIntoView({ block: 'nearest' })
  }, [open, safeIdx])

  if (!open) return null

  const executeEntry = (entry: PaletteEntry) => {
    if (entry.kind === 'insert') {
      const page = currentPageData({ pages, currentPage })
      const { width: pw, height: ph } = pageSize(page, width, height)
      const created = buildQuickInsertElements(entry.id, pw, ph)
      if (created.length) addElementsBulk(created)
    } else {
      entry.run()
    }
    closePalette()
  }

  return (
    <div
      data-testid="quick-insert-palette"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] bg-black/45 backdrop-blur-[2px]"
      onMouseDown={closePalette}
      role="dialog"
      aria-label="Quick insert and command palette"
    >
      <div
        className="w-full max-w-[460px] mx-4 rounded-2xl border border-white/15 bg-[#1B1D24]/98 text-white shadow-[0_20px_60px_rgba(0,0,0,0.65)] overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-3.5 h-12 border-b border-white/10">
          <Sparkles size={15} className="text-[#02C0CC] shrink-0" />
          <Search size={14} className="text-white/40 shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              // Ignore a stray leading "/" if the opening shortcut leaked into the newly mounted input
              const val = query === '' && e.target.value === '/' ? '' : e.target.value
              setQuery(val)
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
                executeEntry(filtered[safeIdx])
              } else if (e.key === 'Escape') {
                e.preventDefault()
                e.nativeEvent.stopImmediatePropagation()
                closePalette()
              }
              e.stopPropagation()
            }}
            placeholder={
              readOnly
                ? 'Search view commands: layers, rulers, grid, present…'
                : 'Insert elements or run actions: heading, table, align, tidy up…'
            }
            aria-label="Search quick insert elements and commands"
            className="flex-1 bg-transparent text-sm text-white placeholder:text-white/35 outline-none"
          />
          <button
            type="button"
            onClick={closePalette}
            className="h-6 w-6 rounded-md hover:bg-white/10 flex items-center justify-center text-white/50 hover:text-white"
            aria-label="Close quick insert"
          >
            <X size={14} />
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto cv-scroll-dark p-1.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-white/40">No matching elements or actions for &ldquo;{query}&rdquo;</div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.kind === 'insert' ? categoryIcon(item.category) : item.icon
              const active = idx === safeIdx
              return (
                <button
                  key={item.id}
                  ref={(node) => {
                    itemRefs.current[idx] = node
                  }}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => executeEntry(item)}
                  className={cn(
                    'w-full flex items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors',
                    active ? 'bg-[#7630D7]/30 text-white' : 'text-white/80 hover:bg-white/[0.06]',
                  )}
                >
                  <span
                    className={cn(
                      'h-8 w-8 rounded-lg flex items-center justify-center shrink-0',
                      active ? 'bg-[#7630D7] text-white' : 'bg-white/[0.07] text-white/70',
                    )}
                  >
                    <Icon size={15} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13px] font-semibold truncate">{item.label}</div>
                    <div className="text-[11px] text-white/45 truncate">{item.description}</div>
                  </div>
                  <span
                    className={cn(
                      'text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded shrink-0',
                      item.kind === 'action' ? 'bg-[#02C0CC]/15 text-[#02C0CC]' : 'bg-white/[0.07] text-white/50',
                    )}
                  >
                    {item.category}
                  </span>
                </button>
              )
            })
          )}
        </div>

        <div className="flex items-center justify-between px-3.5 py-2 border-t border-white/[0.07] bg-black/20 text-[10.5px] text-white/45">
          <span>↑↓ navigate · Enter run · Esc close</span>
          <span>Shortcuts: / · Ctrl+/ · T R C L</span>
        </div>
      </div>
    </div>
  )
}
