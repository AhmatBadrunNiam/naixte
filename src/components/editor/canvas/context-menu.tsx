'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Copy,
  Scissors,
  ClipboardPaste,
  CopyPlus,
  Trash2,
  BringToFront,
  SendToBack,
  ArrowUpToLine,
  ArrowDownToLine,
  Group,
  Ungroup,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  SquareStack,
  FilePlus2,
  Palette,
  MousePointerClick,
  Crop,
  Ruler,
  PaintRoller,
  FlipHorizontal,
  Sparkles,
  Layers,
} from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { isGroup } from '@/lib/types'
import { toast } from '@/hooks/use-toast'

export interface ContextMenuState {
  x: number
  y: number
  kind: 'element' | 'page'
}

interface Item {
  label: string
  icon: React.ComponentType<{ size?: number | string; className?: string }>
  kbd?: string
  danger?: boolean
  disabled?: boolean
  onSelect?: () => void
}

const Sep = () => <div className="cv-menu-sep" />

export function CanvasContextMenu({ state, onClose }: { state: ContextMenuState; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const store = useEditorStore()
  const [pos, setPos] = useState<{ left: number; top: number }>({
    left: Math.max(8, Math.min(state.x, typeof window !== 'undefined' ? window.innerWidth - 248 : state.x)),
    top: Math.max(8, Math.min(state.y, typeof window !== 'undefined' ? window.innerHeight - 360 : state.y)),
  })

  // Measure actual rendered menu dimensions so it never clips off bottom/right edges
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const pad = 12
    const left = Math.max(pad, Math.floor(Math.min(state.x, window.innerWidth - rect.width - pad)))
    const top = Math.max(pad, Math.floor(Math.min(state.y, window.innerHeight - rect.height - pad)))
    setPos((prev) => (prev.left === left && prev.top === top ? prev : { left, top }))
  }, [state.x, state.y, state.kind])

  useEffect(() => {
    const close = () => onClose()
    const onMouseDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        onClose()
        return
      }
      if (!ref.current) return
      const btns = Array.from(ref.current.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)'))
      if (!btns.length) return
      const curIdx = btns.indexOf(document.activeElement as HTMLButtonElement)
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        btns[(curIdx + 1) % btns.length]?.focus()
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        btns[(curIdx - 1 + btns.length) % btns.length]?.focus()
      } else if (e.key === 'Home') {
        e.preventDefault()
        btns[0]?.focus()
      } else if (e.key === 'End') {
        e.preventDefault()
        btns[btns.length - 1]?.focus()
      }
    }
    window.addEventListener('mousedown', onMouseDown, { capture: true })
    window.addEventListener('wheel', close, { once: true, capture: true })
    window.addEventListener('keydown', onKey, { capture: true })
    return () => {
      window.removeEventListener('mousedown', onMouseDown, { capture: true })
      window.removeEventListener('wheel', close, { capture: true })
      window.removeEventListener('keydown', onKey, { capture: true })
    }
  }, [onClose])

  const curPage = store.pages[store.currentPage]
  const pageElements = curPage?.elements ?? []
  const canEdit = !store.readOnly && !curPage?.locked
  const selectedIds = store.selectedIds
  const canGroup = canEdit && selectedIds.length >= 2
  const pageId = curPage?.id
  const pageGuidesCount = store.manualGuides.filter((g) => g.pageId === pageId).length
  const canUngroup = canEdit && pageElements.some((el) => selectedIds.includes(el.id) && isGroup(el))
  const hasLocked = pageElements.some((el) => selectedIds.includes(el.id) && el.locked)
  const anyHidden = pageElements.some((el) => selectedIds.includes(el.id) && !el.visible)

  const singleImage =
    selectedIds.length === 1
      ? pageElements.find((el) => el.id === selectedIds[0] && el.type === 'image')
      : undefined

  const elementItems: Item[] = [
    { label: 'Copy', icon: Copy, kbd: 'Ctrl+C', onSelect: () => store.copySelection() },
    { label: 'Cut', icon: Scissors, kbd: 'Ctrl+X', disabled: !canEdit || hasLocked, onSelect: () => store.cutSelection() },
    { label: 'Paste', icon: ClipboardPaste, kbd: 'Ctrl+V', disabled: !canEdit || !store.hasInternalClipboard(), onSelect: () => store.pasteClipboard() },
    { label: 'Duplicate', icon: CopyPlus, kbd: 'Ctrl+D', disabled: !canEdit, onSelect: () => store.duplicateSelection() },
    ...(store.pages.length > 1
      ? [
          {
            label: 'Copy to all pages',
            icon: SquareStack,
            disabled: !canEdit,
            onSelect: () => {
              const n = store.copySelectionToAllPages()
              if (n > 0) toast({ title: `Copied to ${n} other page${n > 1 ? 's' : ''}` })
            },
          },
        ]
      : []),
    Sep as unknown as Item,
    {
      label: store.copiedStyle ? 'Apply copied style' : 'Copy style',
      icon: PaintRoller,
      kbd: store.copiedStyle ? 'Ctrl+Alt+V' : 'Ctrl+Alt+C',
      disabled: store.copiedStyle ? !canEdit : false,
      onSelect: () => {
        if (store.copiedStyle && selectedIds[0]) {
          store.applyCopiedStyleTo(selectedIds[0])
        } else {
          store.copyStyleFromSelection()
          toast({ title: 'Style copied — click a target element to apply' })
        }
      },
    },
    {
      label: 'Select similar color',
      icon: Sparkles,
      onSelect: () => {
        const n = store.selectSimilarElements('color')
        toast({ title: `Selected ${n} element${n === 1 ? '' : 's'} with same color` })
      },
    },
    { label: 'Flip horizontal', icon: FlipHorizontal, disabled: !canEdit || hasLocked, onSelect: () => store.flipSelection('h') },
    ...(singleImage ? [{ label: 'Crop image', icon: Crop, disabled: !canEdit, onSelect: () => store.openCrop(singleImage.id) }] : []),
    Sep as unknown as Item,
    { label: 'Bring to front', icon: BringToFront, kbd: 'Ctrl+Shift+]', disabled: !canEdit, onSelect: () => store.moveLayers(selectedIds, 'front') },
    { label: 'Bring forward', icon: ArrowUpToLine, kbd: 'Ctrl+]', disabled: !canEdit, onSelect: () => store.moveLayers(selectedIds, 'up') },
    { label: 'Send backward', icon: ArrowDownToLine, kbd: 'Ctrl+[', disabled: !canEdit, onSelect: () => store.moveLayers(selectedIds, 'down') },
    { label: 'Send to back', icon: SendToBack, kbd: 'Ctrl+Shift+[', disabled: !canEdit, onSelect: () => store.moveLayers(selectedIds, 'back') },
    { label: 'Show layers', icon: Layers, onSelect: () => store.setPanel('layers') },
    Sep as unknown as Item,
    { label: 'Group', icon: Group, kbd: 'Ctrl+G', disabled: !canGroup, onSelect: () => store.groupSelection() },
    { label: 'Ungroup', icon: Ungroup, kbd: 'Ctrl+Shift+G', disabled: !canUngroup, onSelect: () => store.ungroupSelection() },
    { label: hasLocked ? 'Unlock' : 'Lock', icon: hasLocked ? Unlock : Lock, kbd: 'Alt+Shift+L', disabled: !canEdit, onSelect: () => store.setLock(selectedIds, !hasLocked) },
    { label: anyHidden ? 'Show' : 'Hide', icon: anyHidden ? Eye : EyeOff, disabled: !canEdit, onSelect: () => store.setVisible(selectedIds, anyHidden) },
    Sep as unknown as Item,
    { label: 'Delete', icon: Trash2, kbd: 'DEL', danger: true, disabled: !canEdit || hasLocked, onSelect: () => store.deleteSelection() },
  ]

  const pageItems: Item[] = [
    { label: 'Paste', icon: ClipboardPaste, kbd: 'Ctrl+V', disabled: !canEdit, onSelect: () => store.pasteClipboard() },
    {
      label: 'Select all',
      icon: MousePointerClick,
      kbd: 'Ctrl+A',
      onSelect: () => store.setSelection(pageElements.filter((e) => !e.locked).map((e) => e.id)),
    },
    ...(pageGuidesCount > 0
      ? [{ label: `Clear guides (${pageGuidesCount})`, icon: Ruler, onSelect: () => store.clearManualGuides() }]
      : []),
    Sep as unknown as Item,
    { label: 'Add page', icon: FilePlus2, disabled: store.readOnly, onSelect: () => store.addPage() },
    { label: 'Duplicate page', icon: SquareStack, disabled: store.readOnly, onSelect: () => store.duplicatePage(store.currentPage) },
    { label: 'Page background', icon: Palette, disabled: !canEdit, onSelect: () => store.setPanel('background') },
    { label: 'Show layers', icon: Layers, onSelect: () => store.setPanel('layers') },
    Sep as unknown as Item,
    {
      label: 'Delete page',
      icon: Trash2,
      danger: true,
      disabled: store.readOnly || store.pages.length <= 1,
      onSelect: () => store.deletePage(store.currentPage),
    },
  ]

  const items = state.kind === 'element' ? elementItems : pageItems

  return (
    <div
      ref={ref}
      className="cv-menu max-h-[calc(100vh-24px)] overflow-y-auto cv-scroll-dark"
      style={{ left: pos.left, top: pos.top }}
      role="menu"
      aria-label="Context menu"
      onClick={(e) => e.stopPropagation()}
    >
      {items.map((item, i) =>
        'icon' in item && item.icon ? (
          <button
            key={i}
            type="button"
            role="menuitem"
            className={`cv-menu-item ${item.danger ? 'cv-menu-item-danger' : ''}`}
            disabled={item.disabled}
            onClick={() => {
              item.onSelect?.()
              onClose()
            }}
          >
            <item.icon size={15} className="shrink-0 opacity-70" />
            <span className="truncate">{item.label}</span>
            {item.kbd && <span className="cv-menu-kbd">{item.kbd}</span>}
          </button>
        ) : (
          <Sep key={`sep-${i}`} />
        ),
      )}
    </div>
  )
}
