'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type Konva from 'konva'
import { Image as KonvaImage, Layer, Rect, Stage, Transformer } from 'react-konva'
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bold,
  CopyPlus,
  Italic,
  Lock,
  LockOpen,
  Minus,
  Palette,
  Plus,
  RotateCcw,
  Trash2,
  Underline,
} from 'lucide-react'
import type { AnyElement, Background, PageData, ShapeElement, TextElement } from '@/lib/types'
import { gradientProps, pageSize } from '@/lib/editor-utils'
import { ElementNode } from '@/components/editor/canvas/element-node'
import { useLoadedImage } from '@/components/editor/canvas/use-loaded-image'
import { CanvasSinkProvider, type CanvasActionSink } from '@/components/editor/canvas/canvas-sink'

const QUICK_COLORS = ['#0F2942', '#FFFFFF', '#0284C7', '#DC2626', '#16A34A', '#D97706']
const QUICK_FONTS = [
  'Plus Jakarta Sans',
  'Inter',
  'Poppins',
  'Montserrat',
  'Playfair Display',
  'Merriweather',
  'JetBrains Mono',
]

interface SplitEditableCanvasProps {
  page: PageData
  designWidth: number
  designHeight: number
  isActivePane: boolean
  readOnly?: boolean
  selectedIds: string[]
  onFocusPane: () => void
  onSelectionChange: (ids: string[]) => void
  onPushHistory: () => void
  onUpdateElementsLive: (ids: string[], patch: Partial<Record<string, unknown>>) => void
  onUpdateElements: (ids: string[], patch: Partial<Record<string, unknown>>) => void
  onDeleteSelected: () => void
  onDuplicateSelected: () => void
  onMoveLayer?: (id: string, dir: 'up' | 'down' | 'front' | 'back') => void
  onChangeBackground?: (bg: Background) => void
  onCopyToTab1?: (ids: string[]) => void
  copyButtonLabel?: string
}

export default function SplitEditableCanvas({
  page,
  designWidth,
  designHeight,
  isActivePane,
  readOnly = false,
  selectedIds,
  onFocusPane,
  onSelectionChange,
  onPushHistory,
  onUpdateElementsLive,
  onUpdateElements,
  onDeleteSelected,
  onDuplicateSelected,
  onMoveLayer,
  onChangeBackground,
  onCopyToTab1,
  copyButtonLabel = 'Tab 1',
}: SplitEditableCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const trRef = useRef<Konva.Transformer | null>(null)
  const nodesRef = useRef<Map<string, Konva.Node>>(new Map())

  const [boxSize, setBoxSize] = useState({ w: 0, h: 0 })
  const [zoomMul, setZoomMul] = useState(1)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingDraft, setEditingDraft] = useState('')
  const [paperSelected, setPaperSelected] = useState(false)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      if (r) setBoxSize({ w: r.width, h: r.height })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const { width: pw, height: ph } = pageSize(page, designWidth, designHeight)
  const pad = 28
  const fitScale =
    boxSize.w > pad * 2 && boxSize.h > pad * 2
      ? Math.min((boxSize.w - pad * 2) / pw, (boxSize.h - pad * 2) / ph)
      : 0.4
  const scale = Math.max(0.08, fitScale * zoomMul)
  const offsetX = Math.max(12, (boxSize.w - pw * scale) / 2)
  const offsetY = Math.max(12, (boxSize.h - ph * scale) / 2)

  const registerNode = useCallback((id: string, node: Konva.Node | null) => {
    if (node) nodesRef.current.set(id, node)
    else nodesRef.current.delete(id)
  }, [])

  // Sync Konva Transformer with current Tab 2 selection
  useLayoutEffect(() => {
    const tr = trRef.current
    if (!tr) return
    const activeNodes = !readOnly && !page.locked && !editingId
      ? selectedIds
          .map((id) => nodesRef.current.get(id))
          .filter((n): n is Konva.Node => Boolean(n && n.getLayer()))
      : []
    tr.nodes(activeNodes)
    tr.getLayer()?.batchDraw()
  }, [selectedIds, page.elements, readOnly, page.locked, editingId])

  const selectedRef = useRef(selectedIds)
  useEffect(() => {
    selectedRef.current = selectedIds
  }, [selectedIds])

  const sink = useMemo<CanvasActionSink>(
    () => ({
      getSelectedIds: () => selectedRef.current,
      setSelection: (ids) => {
        onFocusPane()
        setPaperSelected(false)
        onSelectionChange(ids)
      },
      selectToggle: (id) => {
        onFocusPane()
        setPaperSelected(false)
        const cur = selectedRef.current
        onSelectionChange(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id])
      },
      pushHistory: onPushHistory,
      updateElementsLive: onUpdateElementsLive,
    }),
    [onFocusPane, onSelectionChange, onPushHistory, onUpdateElementsLive]
  )

  const beginEdit = useCallback(
    (id: string) => {
      if (readOnly || page.locked) return
      const target = page.elements.find((e) => e.id === id)
      if (!target) return
      if (target.type === 'text') {
        setEditingId(id)
        setEditingDraft((target as TextElement).text)
        onFocusPane()
      } else if (
        target.type === 'rect' ||
        target.type === 'ellipse' ||
        target.type === 'triangle' ||
        target.type === 'star' ||
        target.type === 'polygon'
      ) {
        setEditingId(id)
        setEditingDraft((target as ShapeElement).text ?? '')
        onFocusPane()
      }
    },
    [page.elements, page.locked, readOnly, onFocusPane]
  )

  const commitInlineEdit = useCallback(
    (save: boolean) => {
      if (!editingId) return
      const target = page.elements.find((e) => e.id === editingId)
      if (save && target) {
        if (target.type === 'text' && (target as TextElement).text !== editingDraft) {
          onUpdateElements([target.id], { text: editingDraft, spans: undefined })
        } else if (target.type !== 'text' && ((target as ShapeElement).text ?? '') !== editingDraft) {
          onUpdateElements([target.id], { text: editingDraft || undefined })
        }
      }
      setEditingId(null)
    },
    [editingId, editingDraft, page.elements, onUpdateElements]
  )

  // Keyboard shortcuts when Tab 2 has focus
  useEffect(() => {
    if (!isActivePane || editingId) return
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return
      }
      if (!selectedIds.length) return
      const mod = e.ctrlKey || e.metaKey
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        onDeleteSelected()
        return
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        onDuplicateSelected()
        return
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        onPushHistory()
        for (const id of selectedIds) {
          const el = page.elements.find((item) => item.id === id)
          if (el && !el.locked) {
            onUpdateElementsLive([id], { x: el.x + dx, y: el.y + dy })
          }
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isActivePane, editingId, selectedIds, page.elements, onDeleteSelected, onDuplicateSelected, onPushHistory, onUpdateElementsLive])

  const bg = page.background
  const bgImage = useLoadedImage(bg.type === 'image' ? bg.src : undefined)
  const bgRectProps =
    bg.type === 'gradient'
      ? gradientProps(bg.from, bg.to, bg.angle, pw, ph)
      : bg.type === 'image'
        ? { fill: bg.fallbackColor ?? '#FFFFFF' }
        : { fill: bg.color }

  const primarySel: AnyElement | undefined =
    selectedIds.length > 0 ? page.elements.find((e) => e.id === selectedIds[0]) : undefined
  const editingEl = editingId ? page.elements.find((e) => e.id === editingId) : undefined

  const adjustFontSize = (delta: number) => {
    if (!primarySel || primarySel.type !== 'text') return
    const next = Math.max(8, Math.min(260, Math.round(((primarySel as TextElement).fontSize || 24) + delta)))
    onUpdateElements([primarySel.id], { fontSize: next })
  }

  const cycleAlign = (textEl: TextElement) => {
    const next = textEl.align === 'left' ? 'center' : textEl.align === 'center' ? 'right' : 'left'
    onUpdateElements([textEl.id], { align: next })
  }

  const primaryColor =
    primarySel && 'fill' in primarySel && typeof primarySel.fill === 'string' && primarySel.fill.startsWith('#')
      ? primarySel.fill
      : '#0F2942'

  return (
    <div
      ref={containerRef}
      onMouseDownCapture={onFocusPane}
      className="relative w-full h-full overflow-hidden bg-[#0F1117] select-none"
      data-testid="split-editable-canvas"
    >
      {/* Floating Contextual Toolbar — Full Parity with Tab 1 */}
      {primarySel && !editingId && !readOnly && (
        <div
          className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 max-w-[96%] overflow-x-auto cv-scroll-dark flex items-center gap-1 rounded-full border border-white/15 bg-[#181B24]/95 px-2.5 py-1 shadow-xl backdrop-blur-md text-white text-[11px]"
          onMouseDown={(e) => e.stopPropagation()}
        >
          {primarySel.type === 'text' && (
            <>
              <select
                value={(primarySel as TextElement).fontFamily || 'Inter'}
                onChange={(e) => onUpdateElements([primarySel.id], { fontFamily: e.target.value })}
                className="rounded bg-[#0D1017] border border-white/10 px-1.5 py-0.5 text-[10.5px] text-white outline-none max-w-[112px]"
                title="Jenis Font"
              >
                {!QUICK_FONTS.includes((primarySel as TextElement).fontFamily) && (
                  <option value={(primarySel as TextElement).fontFamily}>
                    {(primarySel as TextElement).fontFamily}
                  </option>
                )}
                {QUICK_FONTS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => adjustFontSize(-2)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
                title="Perkecil teks"
              >
                <Minus size={12} />
              </button>
              <span className="font-mono text-[10.5px] px-0.5 tabular-nums">
                {Math.round((primarySel as TextElement).fontSize)}
              </span>
              <button
                type="button"
                onClick={() => adjustFontSize(2)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
                title="Perbesar teks"
              >
                <Plus size={12} />
              </button>
              <button
                type="button"
                onClick={() => onUpdateElements([primarySel.id], { bold: !(primarySel as TextElement).bold })}
                className={`p-1 rounded cursor-pointer ${(primarySel as TextElement).bold ? 'bg-[#02C0CC]/30 text-cyan-200' : 'hover:bg-white/10'}`}
                title="Bold"
              >
                <Bold size={12} />
              </button>
              <button
                type="button"
                onClick={() => onUpdateElements([primarySel.id], { italic: !(primarySel as TextElement).italic })}
                className={`p-1 rounded cursor-pointer ${(primarySel as TextElement).italic ? 'bg-[#02C0CC]/30 text-cyan-200' : 'hover:bg-white/10'}`}
                title="Italic"
              >
                <Italic size={12} />
              </button>
              <button
                type="button"
                onClick={() => onUpdateElements([primarySel.id], { underline: !(primarySel as TextElement).underline })}
                className={`p-1 rounded cursor-pointer ${(primarySel as TextElement).underline ? 'bg-[#02C0CC]/30 text-cyan-200' : 'hover:bg-white/10'}`}
                title="Underline"
              >
                <Underline size={12} />
              </button>
              <button
                type="button"
                onClick={() => cycleAlign(primarySel as TextElement)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
                title="Perataan Teks"
              >
                {(primarySel as TextElement).align === 'center' ? (
                  <AlignCenter size={12} />
                ) : (primarySel as TextElement).align === 'right' ? (
                  <AlignRight size={12} />
                ) : (
                  <AlignLeft size={12} />
                )}
              </button>
              <div className="h-3.5 w-px bg-white/15 mx-0.5 shrink-0" />
            </>
          )}

          {(primarySel.type === 'text' || 'fill' in primarySel) && (
            <div className="flex items-center gap-1 px-0.5 shrink-0">
              <label
                className="w-4 h-4 rounded-full border border-white/40 cursor-pointer overflow-hidden relative flex items-center justify-center"
                title="Pilih warna bebas"
                style={{ background: primaryColor }}
              >
                <input
                  type="color"
                  value={primaryColor.slice(0, 7)}
                  onChange={(e) => onUpdateElements([primarySel.id], { fill: e.target.value })}
                  className="opacity-0 absolute inset-0 cursor-pointer"
                />
              </label>
              {QUICK_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => onUpdateElements([primarySel.id], { fill: hex })}
                  className="w-3.5 h-3.5 rounded-full border border-white/30 hover:scale-110 transition-transform cursor-pointer"
                  style={{ background: hex }}
                  title={`Ubah warna ${hex}`}
                />
              ))}
              <div className="h-3.5 w-px bg-white/15 mx-0.5" />
            </div>
          )}

          {onMoveLayer && (
            <>
              <button
                type="button"
                onClick={() => onMoveLayer(primarySel.id, 'up')}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
                title="Naikkan Layer"
              >
                <ArrowUp size={12} />
              </button>
              <button
                type="button"
                onClick={() => onMoveLayer(primarySel.id, 'down')}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
                title="Turunkan Layer"
              >
                <ArrowDown size={12} />
              </button>
            </>
          )}

          {onCopyToTab1 && (
            <button
              type="button"
              onClick={() => onCopyToTab1(selectedIds)}
              className="inline-flex items-center gap-1 rounded-full bg-cyan-500/20 hover:bg-cyan-500/35 px-2 py-0.5 text-[10px] font-semibold text-cyan-200 cursor-pointer shrink-0"
              title={`Salin elemen terpilih ke ${copyButtonLabel}`}
            >
              <ArrowLeft size={11} /> {copyButtonLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onDuplicateSelected}
            className="p-1 rounded hover:bg-white/10 cursor-pointer"
            title="Duplikat (Ctrl+D)"
          >
            <CopyPlus size={12} />
          </button>
          <button
            type="button"
            onClick={() => onUpdateElements([primarySel.id], { locked: !primarySel.locked })}
            className="p-1 rounded hover:bg-white/10 cursor-pointer"
            title={primarySel.locked ? 'Buka kunci' : 'Kunci posisi'}
          >
            {primarySel.locked ? <Lock size={12} className="text-amber-300" /> : <LockOpen size={12} />}
          </button>
          <button
            type="button"
            onClick={onDeleteSelected}
            className="p-1 rounded hover:bg-rose-500/25 text-rose-300 cursor-pointer"
            title="Hapus (Del)"
          >
            <Trash2 size={12} />
          </button>
        </div>
      )}

      {/* Floating Background Toolbar when empty page paper is clicked */}
      {paperSelected && !primarySel && !readOnly && onChangeBackground && (
        <div
          className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 rounded-full border border-white/15 bg-[#181B24]/95 px-3 py-1 shadow-xl backdrop-blur-md text-white text-[11px]"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <Palette size={12} className="text-[#02C0CC]" />
          <span className="text-white/75 font-medium">Latar Slide:</span>
          {['#FFFFFF', '#F8FAFC', '#0F172A', '#0A1E3D', '#18181B', '#FEF3C7'].map((hex) => (
            <button
              key={hex}
              type="button"
              onClick={() => onChangeBackground({ type: 'solid', color: hex })}
              className="w-4 h-4 rounded-full border border-white/30 hover:scale-110 transition-transform cursor-pointer"
              style={{ background: hex }}
              title={`Ubah latar ${hex}`}
            />
          ))}
          <label
            className="ml-1 inline-flex items-center gap-1 rounded-full bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[10px] cursor-pointer relative overflow-hidden"
            title="Pilih warna latar custom"
          >
            Custom
            <input
              type="color"
              value={bg.type === 'solid' ? bg.color.slice(0, 7) : '#FFFFFF'}
              onChange={(e) => onChangeBackground({ type: 'solid', color: e.target.value })}
              className="opacity-0 absolute inset-0 cursor-pointer"
            />
          </label>
        </div>
      )}

      {boxSize.w > 0 && boxSize.h > 0 && (
        <Stage
          width={boxSize.w}
          height={boxSize.h}
          onMouseDown={(e) => {
            onFocusPane()
            if (e.target === e.target.getStage() || e.target.name() === 'split-paper-bg') {
              onSelectionChange([])
              setPaperSelected(e.target.name() === 'split-paper-bg')
              if (editingId) commitInlineEdit(true)
            }
          }}
        >
          <CanvasSinkProvider value={sink}>
            <Layer x={offsetX} y={offsetY} scaleX={scale} scaleY={scale}>
              {/* Paper Background */}
              <Rect
                name="split-paper-bg"
                x={0}
                y={0}
                width={pw}
                height={ph}
                {...bgRectProps}
                shadowColor="#000000"
                shadowBlur={24}
                shadowOpacity={0.4}
              />
              {bg.type === 'image' && bgImage && (
                <KonvaImage
                  name="split-paper-bg"
                  image={bgImage}
                  x={0}
                  y={0}
                  width={pw}
                  height={ph}
                />
              )}
              {page.elements.map((el) => (
                <ElementNode
                  key={el.id}
                  element={el}
                  interactive={!readOnly && !page.locked}
                  hiding={el.id === editingId}
                  registerNode={registerNode}
                  onDoubleClick={(id) => beginEdit(id)}
                />
              ))}
              <Transformer
                ref={trRef}
                rotateEnabled
                borderStroke="#02C0CC"
                anchorStroke="#02C0CC"
                anchorFill="#FFFFFF"
                anchorSize={8}
                anchorCornerRadius={2}
                boundBoxFunc={(oldBox, newBox) =>
                  newBox.width < 12 || newBox.height < 12 ? oldBox : newBox
                }
              />
            </Layer>
          </CanvasSinkProvider>
        </Stage>
      )}

      {/* Inline Textarea Editor Overlay inside Tab 2 */}
      {editingEl && (
        <textarea
          autoFocus
          value={editingDraft}
          onChange={(e) => setEditingDraft(e.target.value)}
          onBlur={() => commitInlineEdit(true)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              commitInlineEdit(false)
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault()
              commitInlineEdit(true)
            }
          }}
          style={{
            position: 'absolute',
            left: `${offsetX + editingEl.x * scale}px`,
            top: `${offsetY + editingEl.y * scale}px`,
            width: `${Math.max(90, editingEl.width * scale)}px`,
            minHeight: `${Math.max(36, editingEl.height * scale)}px`,
            fontSize: `${
              Math.max(
                11,
                ((editingEl.type === 'text' ? (editingEl as TextElement).fontSize : (editingEl as ShapeElement).fontSize) || 22) *
                  scale
              )
            }px`,
            fontFamily:
              editingEl.type === 'text'
                ? (editingEl as TextElement).fontFamily
                : (editingEl as ShapeElement).fontFamily || 'Inter, sans-serif',
            fontWeight:
              editingEl.type === 'text' && (editingEl as TextElement).bold ? 700 : 400,
            color: '#FFFFFF',
            background: 'rgba(13, 17, 23, 0.92)',
            border: '2px solid #02C0CC',
            borderRadius: 6,
            padding: '4px 6px',
            outline: 'none',
            resize: 'both',
            zIndex: 40,
            lineHeight: 1.25,
          }}
        />
      )}

      {/* Compact Zoom Controls at bottom-right of Tab 2 */}
      <div
        className="absolute bottom-2.5 right-2.5 z-20 flex items-center gap-0.5 rounded-full bg-[#16181F]/90 border border-white/10 px-1.5 py-0.5 text-[10.5px] text-white/80 shadow-lg"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setZoomMul((z) => Math.max(0.45, Math.round((z - 0.15) * 100) / 100))}
          className="p-1 hover:text-white cursor-pointer"
          title="Zoom Out Tab 2"
        >
          <Minus size={11} />
        </button>
        <button
          type="button"
          onClick={() => setZoomMul(1)}
          className="px-1.5 font-mono hover:text-cyan-300 cursor-pointer tabular-nums"
          title="Reset Zoom Tab 2 (Fit)"
        >
          {Math.round(scale * 100)}%
        </button>
        <button
          type="button"
          onClick={() => setZoomMul((z) => Math.min(2.4, Math.round((z + 0.15) * 100) / 100))}
          className="p-1 hover:text-white cursor-pointer"
          title="Zoom In Tab 2"
        >
          <Plus size={11} />
        </button>
        {zoomMul !== 1 && (
          <button
            type="button"
            onClick={() => setZoomMul(1)}
            className="p-1 hover:text-cyan-300 cursor-pointer"
            title="Fit layar"
          >
            <RotateCcw size={10} />
          </button>
        )}
      </div>
    </div>
  )
}
