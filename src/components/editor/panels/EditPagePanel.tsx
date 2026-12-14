'use client'

import { useState } from 'react'
import { Copy, Crop, Frame, Grid3X3, Languages, Layers, Maximize2, Ruler, Shuffle, Sparkles, Wand2, X } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { CURATED_STYLE_PACKS, type CuratedStylePack } from '@/lib/canva-styles'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'

function dispatchDialog(kind: 'resize' | 'magic-layers' | 'translate') {
  window.dispatchEvent(new CustomEvent('canvix:open-dialog', { detail: kind }))
}

export function EditPagePanel() {
  const setPanel = useEditorStore((s) => s.setPanel)
  const showGrid = useEditorStore((s) => s.showGrid)
  const setShowGrid = useEditorStore((s) => s.setShowGrid)
  const showRulers = useEditorStore((s) => s.showRulers)
  const toggleRulers = useEditorStore((s) => s.toggleRulers)
  const showMargins = useEditorStore((s) => s.showMargins)
  const toggleMargins = useEditorStore((s) => s.toggleMargins)
  const showBleed = useEditorStore((s) => s.showBleed)
  const toggleBleed = useEditorStore((s) => s.toggleBleed)
  const currentPage = useEditorStore((s) => s.currentPage)
  const pagesCount = useEditorStore((s) => s.pages.length)
  const readOnly = useEditorStore((s) => s.readOnly)
  const duplicatePage = useEditorStore((s) => s.duplicatePage)
  const magicAnimateCurrentPage = useEditorStore((s) => s.magicAnimateCurrentPage)
  const applyCuratedStyle = useEditorStore((s) => s.applyCuratedStyle)
  const [activeStyle, setActiveStyle] = useState<{ id: string; step: number } | null>(null)

  const handleApplyStyle = (preset: CuratedStylePack, scope: 'page' | 'deck' = 'page') => {
    if (readOnly) return
    const nextStep = scope === 'page' && activeStyle?.id === preset.id ? (activeStyle.step + 1) % 4 : 0
    const touched = applyCuratedStyle(preset, { scope, mode: 'all', shuffleStep: nextStep })
    setActiveStyle({ id: preset.id, step: nextStep })
    if (!touched) {
      toast({ title: `Style "${preset.name}" already active` })
      return
    }
    toast({
      title: scope === 'deck' ? `Style "${preset.name}" applied to ${touched} slides` : nextStep > 0 ? `Shuffled "${preset.name}" palette` : `Style "${preset.name}" applied`,
      description: 'Updated background, typography, shapes, tables & charts. Press Ctrl+Z to undo.',
    })
  }

  const tools = [
    { id: 'resize', label: 'Resize', icon: Maximize2, bg: 'from-[#F97316] to-[#FB923C]', onClick: () => dispatchDialog('resize') },
    { id: 'layers', label: 'Magic Layers', icon: Wand2, bg: 'from-[#00C4CC] to-[#0284C7]', onClick: () => dispatchDialog('magic-layers') },
    { id: 'translate', label: 'Translate', icon: Languages, bg: 'from-[#3B82F6] to-[#6366F1]', onClick: () => dispatchDialog('translate') },
    {
      id: 'animate',
      label: 'Magic Animate',
      icon: Sparkles,
      bg: 'from-[#7630D7] to-[#EC4899]',
      onClick: () => {
        magicAnimateCurrentPage('medium')
        toast({ title: 'Magic Animate applied to page' })
      },
    },
  ]

  return (
    <div className="flex flex-col h-full bg-[#16181D] text-[#EDEEF2]">
      <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-white/[0.07] shrink-0">
        <h3 className="font-bold text-sm">Edit Page</h3>
        <button
          onClick={() => setPanel(null)}
          aria-label="Close Edit Page panel"
          className="flex h-7 w-7 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
        >
          <X size={14} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto cv-scroll-dark p-4 space-y-5">
        {/* Tools row (Canva Edit Page top grid) */}
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50 mb-2.5">Tools</h4>
          <div className="grid grid-cols-4 gap-2">
            {tools.map((t) => (
              <button
                key={t.id}
                onClick={t.onClick}
                className="flex flex-col items-center gap-1.5 group cursor-pointer"
              >
                <div className={cn('h-11 w-11 rounded-full bg-gradient-to-br flex items-center justify-center text-white shadow-md group-hover:scale-105 transition-transform', t.bg)}>
                  <t.icon size={18} />
                </div>
                <span className="text-[10.5px] text-white/75 group-hover:text-white leading-tight text-center">{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Quick page layout aids */}
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50 mb-2">Page helpers</h4>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              onClick={() => setShowGrid(!showGrid)}
              aria-pressed={showGrid}
              className={cn(
                'flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[11px] font-medium transition-colors cursor-pointer',
                showGrid ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white' : 'border-white/10 bg-white/[0.03] text-white/70 hover:border-white/25'
              )}
            >
              <Grid3X3 size={15} />
              Grid
            </button>
            <button
              onClick={toggleRulers}
              aria-pressed={showRulers}
              className={cn(
                'flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[11px] font-medium transition-colors cursor-pointer',
                showRulers ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white' : 'border-white/10 bg-white/[0.03] text-white/70 hover:border-white/25'
              )}
            >
              <Ruler size={15} />
              Rulers
            </button>
            <button
              onClick={toggleMargins}
              className={cn(
                'flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[11px] font-medium transition-colors cursor-pointer',
                showMargins ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white' : 'border-white/10 bg-white/[0.03] text-white/70 hover:border-white/25'
              )}
              aria-pressed={showMargins}
            >
              <Frame size={15} />
              Margins
            </button>
            <button
              onClick={toggleBleed}
              className={cn(
                'flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[11px] font-medium transition-colors cursor-pointer',
                showBleed ? 'border-[#EC4899] bg-[#EC4899]/15 text-white' : 'border-white/10 bg-white/[0.03] text-white/70 hover:border-white/25'
              )}
              aria-pressed={showBleed}
            >
              <Crop size={15} />
              Bleed
            </button>
            <button
              onClick={() => {
                duplicatePage(currentPage)
                toast({ title: 'Page duplicated' })
              }}
              className="flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] py-2.5 text-[11px] font-medium text-white/70 hover:border-white/25 hover:text-white transition-colors cursor-pointer"
            >
              <Copy size={15} />
              Duplicate
            </button>
          </div>
        </div>

        {/* Page Styles (Canva Styles section) */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Styles</h4>
            <span className="text-[10px] text-white/40">Click again to shuffle</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {CURATED_STYLE_PACKS.slice(0, 12).map((st) => {
              const isSelected = activeStyle?.id === st.id
              return (
                <button
                  key={st.id}
                  disabled={readOnly}
                  onClick={() => handleApplyStyle(st, 'page')}
                  className={cn(
                    'rounded-xl border p-2 text-left transition-all cursor-pointer disabled:opacity-40',
                    isSelected
                      ? 'border-[#02C0CC] bg-[#02C0CC]/10'
                      : 'border-white/10 bg-white/[0.03] hover:border-[#7630D7] hover:bg-[#7630D7]/10'
                  )}
                >
                  <div className="flex h-10 w-full overflow-hidden rounded-lg border border-white/10">
                    {[st.background, st.surface, st.accent, st.accent2, st.ink].map((c, idx) => (
                      <span key={idx} className="flex-1 h-full" style={{ background: c }} />
                    ))}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-1">
                    <span className="text-[11.5px] font-semibold text-white/90 truncate">{st.name}</span>
                    {isSelected && <Shuffle size={10} className="text-[#02C0CC] shrink-0" />}
                  </div>
                  <div className="text-[9.5px] text-white/45 truncate">{st.headingFont} · {st.bodyFont}</div>
                </button>
              )
            })}
          </div>
          {activeStyle && pagesCount > 1 && (
            <button
              disabled={readOnly}
              onClick={() => {
                const pack = CURATED_STYLE_PACKS.find((p) => p.id === activeStyle.id)
                if (pack) handleApplyStyle(pack, 'deck')
              }}
              className="mt-2.5 w-full h-9 rounded-xl border border-[#02C0CC]/35 bg-[#02C0CC]/10 hover:bg-[#02C0CC]/20 text-[#67E8F9] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Layers size={13} /> Apply to all {pagesCount} slides
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
