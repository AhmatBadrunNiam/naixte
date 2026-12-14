'use client'

import { useState } from 'react'
import { Brush, Eraser, Highlighter, MousePointer2, PenTool, BringToFront, SendToBack, ArrowUp, ArrowDown, AlignLeft, AlignCenter, AlignRight, AlignVerticalJustifyCenter, AlignHorizontalJustifyCenter, FlipHorizontal2, FlipVertical2, Palette, Layers as LayersIcon } from 'lucide-react'
import { useEditorStore, selectedElements, currentPageData } from '@/store/editor-store'
import { PanelShell } from './panel-shell'
import { BackgroundPanel } from './BackgroundPanel'
import { LayersPanel } from './LayersPanel'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'

const SUB_TABS = [
  { id: 'draw', label: 'Draw', icon: Brush },
  { id: 'position', label: 'Position', icon: ArrowUp },
  { id: 'background', label: 'Background', icon: Palette },
  { id: 'layers', label: 'Layers', icon: LayersIcon },
] as const

type SubTab = (typeof SUB_TABS)[number]['id']

/** Canva Tools panel — Draw (freehand), Position (arrange/align/flip), Background, Layers. */
export function ToolsPanel() {
  const [tab, setTab] = useState<SubTab>('draw')

  return (
    <div className="flex flex-col h-full bg-[#16181D] text-[#EDEEF2]">
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.07] shrink-0">
        <h3 className="font-bold text-sm">Tools</h3>
        <div className="flex gap-1 mt-2.5 bg-white/[0.05] rounded-xl p-1">
          {SUB_TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'flex-1 h-8 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors',
                tab === t.id ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white hover:bg-white/10'
              )}
              aria-pressed={tab === t.id}
            >
              <t.icon size={12} /> {t.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {tab === 'draw' && <DrawTab />}
        {tab === 'position' && <PositionTab />}
        {tab === 'background' && <div className="text-[#EDEEF2]"><BackgroundPanel /></div>}
        {tab === 'layers' && <div className="text-[#EDEEF2]"><LayersPanel /></div>}
      </div>
    </div>
  )
}

function DrawTab() {
  const tool = useEditorStore((s) => s.tool)
  const setTool = useEditorStore((s) => s.setTool)
  const editingMode = useEditorStore((s) => s.editingMode)
  const drawBrush = useEditorStore((s) => s.drawBrush)
  const setDrawBrush = useEditorStore((s) => s.setDrawBrush)
  const drawColor = useEditorStore((s) => s.drawColor)
  const setDrawColor = useEditorStore((s) => s.setDrawColor)
  const drawSize = useEditorStore((s) => s.drawSize)
  const setDrawSize = useEditorStore((s) => s.setDrawSize)
  const drawOpacity = useEditorStore((s) => s.drawOpacity)
  const setDrawOpacity = useEditorStore((s) => s.setDrawOpacity)

  const swatches = ['#FFFFFF', '#0F1015', '#7630D7', '#02C0CC', '#FF5C8A', '#FFD166', '#22C55E', '#3B82F6', '#F97316', '#EF4444']
  const brushes = [
    { id: 'pen' as const, label: 'Pen', icon: PenTool },
    { id: 'marker' as const, label: 'Marker', icon: Brush },
    { id: 'highlighter' as const, label: 'Highlight', icon: Highlighter },
  ]

  return (
    <div className="p-4 space-y-4">
      {editingMode === 'viewing' && (
        <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11.5px] leading-relaxed text-white/60">
          Viewing mode is read-only. Picking a drawing tool resumes editing.
        </p>
      )}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          onClick={() => setTool('draw')}
          className={cn(
            'h-10 rounded-xl border font-semibold text-[12px] flex items-center justify-center gap-1.5 transition-colors',
            tool === 'draw' ? 'bg-[#7630D7] border-transparent text-white' : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/10'
          )}
          aria-pressed={tool === 'draw'}
        >
          <Brush size={14} /> Draw
        </button>
        <button
          onClick={() => setTool('erase')}
          className={cn(
            'h-10 rounded-xl border font-semibold text-[12px] flex items-center justify-center gap-1.5 transition-colors',
            tool === 'erase' ? 'bg-[#EC4899] border-transparent text-white' : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/10'
          )}
          aria-pressed={tool === 'erase'}
        >
          <Eraser size={14} /> Erase
        </button>
        <button
          onClick={() => setTool('select')}
          className={cn(
            'h-10 rounded-xl border font-semibold text-[12px] flex items-center justify-center gap-1.5 transition-colors',
            tool === 'select' ? 'bg-[#02C0CC] border-transparent text-[#0E1525]' : 'bg-white/[0.05] border-white/10 text-white/70 hover:bg-white/10'
          )}
          aria-pressed={tool === 'select'}
        >
          <MousePointer2 size={14} /> Select
        </button>
      </div>

      <div>
        <h4 className="text-xs font-semibold text-white/50 uppercase tracking-wide mb-2">Brush style</h4>
        <div className="grid grid-cols-3 gap-1.5">
          {brushes.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setDrawBrush(b.id)}
              className={cn(
                'flex flex-col items-center gap-1 rounded-xl border py-2 text-[11px] font-semibold transition-colors',
                tool === 'draw' && drawBrush === b.id
                  ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white'
                  : 'border-white/10 bg-white/[0.03] text-white/65 hover:border-white/25 hover:text-white'
              )}
              aria-pressed={tool === 'draw' && drawBrush === b.id}
            >
              <b.icon size={15} />
              {b.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <h4 className="text-xs font-semibold text-white/50 uppercase tracking-wide mb-2">Brush color</h4>
        <div className="grid grid-cols-5 gap-2">
          {swatches.map((c) => (
            <button
              key={c}
              onClick={() => setDrawColor(c)}
              className={cn('aspect-square rounded-xl border-2 transition-transform hover:scale-105', drawColor === c ? 'border-[#02C0CC] scale-105' : 'border-white/15')}
              style={{ background: c }}
              aria-label={`Brush color ${c}`}
              aria-pressed={drawColor === c}
            />
          ))}
        </div>
        <label className="mt-2 flex items-center gap-2 text-[11px] text-white/50">
          Custom
          <input
            type="color"
            value={drawColor}
            onChange={(e) => setDrawColor(e.target.value)}
            className="w-8 h-8 rounded-lg bg-transparent border border-white/15 cursor-pointer"
            aria-label="Custom brush color"
          />
        </label>
      </div>

      <div className="space-y-3">
        <div>
          <h4 className="text-xs font-semibold text-white/50 uppercase tracking-wide mb-2">Weight: {drawSize}px</h4>
          <input
            type="range"
            min={1}
            max={48}
            value={drawSize}
            onChange={(e) => setDrawSize(parseInt(e.target.value, 10))}
            className="w-full accent-[#7630D7]"
            aria-label="Brush size"
          />
        </div>
        <div>
          <h4 className="text-xs font-semibold text-white/50 uppercase tracking-wide mb-2">Opacity: {Math.round(drawOpacity * 100)}%</h4>
          <input
            type="range"
            min={10}
            max={100}
            step={2}
            value={Math.round(drawOpacity * 100)}
            onChange={(e) => setDrawOpacity(parseInt(e.target.value, 10) / 100)}
            className="w-full accent-[#02C0CC]"
            aria-label="Brush opacity"
          />
        </div>
        <div className="h-12 rounded-xl bg-white/[0.06] flex items-center justify-center">
          <div
            className={drawBrush === 'highlighter' ? 'rounded-sm' : 'rounded-full'}
            style={{
              width: drawBrush === 'highlighter' ? Math.min(Math.max(drawSize * 1.4, 18), 52) : Math.min(drawSize, 36),
              height: Math.min(drawSize, 36),
              background: drawColor,
              opacity: drawOpacity,
            }}
          />
        </div>
      </div>

      <p className="text-[11px] text-white/45 leading-relaxed">
        Drag on the canvas to sketch with Pen, Marker, or Highlighter. Switch to Erase and drag over any drawn stroke to remove it.
      </p>
    </div>
  )
}

function PositionTab() {
  const store = useEditorStore()
  const selected = selectedElements(store)
  const page = currentPageData(store)
  const readOnly = store.readOnly
  const moveLayers = store.moveLayers
  const alignElements = store.alignElements
  const distributeElements = store.distributeElements
  const tidyUpSelection = store.tidyUpSelection
  const matchSizeSelection = store.matchSizeSelection
  const flipSelection = store.flipSelection

  if (!selected.length) {
    return (
      <div className="p-4">
        <p className="text-[13px] text-white/50 text-center py-10">Select an element to arrange, align, match size, or flip it.</p>
      </div>
    )
  }

  const ids = selected.map((e) => e.id)
  const applyAlign = (mode: 'left' | 'cx' | 'right' | 'top' | 'cy' | 'bottom') => {
    if (readOnly) return
    alignElements(ids, mode, 'auto')
    toast({ title: 'Aligned' })
  }

  void page

  const btn = 'flex-1 h-10 rounded-xl bg-white/[0.05] hover:bg-[#7630D7] disabled:opacity-40 text-white flex items-center justify-center transition-colors cursor-pointer'

  return (
    <div className="p-4 space-y-4">
      <div>
        <h4 className="text-xs font-semibold text-white/50 uppercase tracking-wide mb-2">Arrange</h4>
        <div className="grid grid-cols-4 gap-2">
          <button disabled={readOnly} className={btn} onClick={() => moveLayers(ids, 'front')} aria-label="Bring to front" title="Bring to front"><BringToFront size={16} /></button>
          <button disabled={readOnly} className={btn} onClick={() => moveLayers(ids, 'up')} aria-label="Forward" title="Forward"><ArrowUp size={16} /></button>
          <button disabled={readOnly} className={btn} onClick={() => moveLayers(ids, 'down')} aria-label="Backward" title="Backward"><ArrowDown size={16} /></button>
          <button disabled={readOnly} className={btn} onClick={() => moveLayers(ids, 'back')} aria-label="Send to back" title="Send to back"><SendToBack size={16} /></button>
        </div>
      </div>

      <div>
        <h4 className="text-xs font-semibold text-white/50 uppercase tracking-wide mb-2">
          Align {selected.length >= 2 ? '(to selection)' : '(to page)'}
        </h4>
        <div className="grid grid-cols-3 gap-2">
          <button disabled={readOnly} className={btn} onClick={() => applyAlign('left')} aria-label="Align left"><AlignLeft size={15} /></button>
          <button disabled={readOnly} className={btn} onClick={() => applyAlign('cx')} aria-label="Align horizontal center"><AlignVerticalJustifyCenter size={15} className="rotate-90" /></button>
          <button disabled={readOnly} className={btn} onClick={() => applyAlign('right')} aria-label="Align right"><AlignRight size={15} /></button>
          <button disabled={readOnly} className={btn} onClick={() => applyAlign('top')} aria-label="Align top"><AlignLeft size={15} className="rotate-90" /></button>
          <button disabled={readOnly} className={btn} onClick={() => applyAlign('cy')} aria-label="Align vertical center"><AlignHorizontalJustifyCenter size={15} /></button>
          <button disabled={readOnly} className={btn} onClick={() => applyAlign('bottom')} aria-label="Align bottom"><AlignRight size={15} className="-rotate-90" /></button>
        </div>
      </div>

      {selected.length >= 2 && (
        <div>
          <h4 className="text-xs font-semibold text-white/50 uppercase tracking-wide mb-2">Space &amp; Match Size</h4>
          <div className="grid grid-cols-3 gap-1.5 mb-2">
            <button disabled={readOnly} className="h-9 rounded-xl bg-white/[0.05] hover:bg-[#7630D7] text-[11px] font-semibold text-white transition-colors cursor-pointer disabled:opacity-40" onClick={() => tidyUpSelection('auto')}>
              Tidy up
            </button>
            <button disabled={readOnly} className="h-9 rounded-xl bg-white/[0.05] hover:bg-[#7630D7] text-[11px] font-semibold text-white transition-colors cursor-pointer disabled:opacity-40" onClick={() => distributeElements(ids, 'x')}>
              Dist H
            </button>
            <button disabled={readOnly} className="h-9 rounded-xl bg-white/[0.05] hover:bg-[#7630D7] text-[11px] font-semibold text-white transition-colors cursor-pointer disabled:opacity-40" onClick={() => distributeElements(ids, 'y')}>
              Dist V
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button disabled={readOnly} className="h-9 rounded-xl bg-white/[0.05] hover:bg-[#02C0CC]/25 text-[11px] font-semibold text-white/85 transition-colors cursor-pointer disabled:opacity-40" onClick={() => matchSizeSelection('width')}>
              Match W
            </button>
            <button disabled={readOnly} className="h-9 rounded-xl bg-white/[0.05] hover:bg-[#02C0CC]/25 text-[11px] font-semibold text-white/85 transition-colors cursor-pointer disabled:opacity-40" onClick={() => matchSizeSelection('height')}>
              Match H
            </button>
            <button disabled={readOnly} className="h-9 rounded-xl bg-white/[0.05] hover:bg-[#02C0CC]/25 text-[11px] font-semibold text-white/85 transition-colors cursor-pointer disabled:opacity-40" onClick={() => matchSizeSelection('both')}>
              Match Both
            </button>
          </div>
        </div>
      )}

      <div>
        <h4 className="text-xs font-semibold text-white/50 uppercase tracking-wide mb-2">Flip</h4>
        <div className="grid grid-cols-2 gap-2">
          <button
            disabled={readOnly}
            className="h-10 rounded-xl bg-white/[0.05] hover:bg-[#7630D7] disabled:opacity-40 text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            onClick={() => flipSelection('h')}
          >
            <FlipHorizontal2 size={15} /> Horizontal
          </button>
          <button
            disabled={readOnly}
            className="h-10 rounded-xl bg-white/[0.05] hover:bg-[#7630D7] disabled:opacity-40 text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            onClick={() => flipSelection('v')}
          >
            <FlipVertical2 size={15} /> Vertical
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-[12px] text-white/60">
        <span className="text-white/90 font-semibold">{selected.length}</span> element{selected.length > 1 ? 's' : ''} selected on this page
      </div>
    </div>
  )
}

void PanelShell
