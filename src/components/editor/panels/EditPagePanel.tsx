'use client'

import { useMemo, useState } from 'react'
import { Copy, Crop, Frame, Grid3X3, Hash, Languages, Layers, Maximize2, Ruler, Shuffle, Sparkles, Trash2, Type, Wand2, X } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { CURATED_STYLE_PACKS, type CuratedStylePack } from '@/lib/canva-styles'
import {
  DECK_FOOTER_NAME,
  DECK_PAGE_NUM_NAME,
  type SlideNumberFormat,
  type SlideNumberPosition,
} from '@/lib/canva-power-ops'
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
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const pagesCount = pages.length
  const storeReadOnly = useEditorStore((s) => s.readOnly)
  const editingMode = useEditorStore((s) => s.editingMode)
  const readOnly = storeReadOnly || editingMode === 'viewing'
  const duplicatePage = useEditorStore((s) => s.duplicatePage)
  const magicAnimateCurrentPage = useEditorStore((s) => s.magicAnimateCurrentPage)
  const applyCuratedStyle = useEditorStore((s) => s.applyCuratedStyle)
  const applySlideNumbers = useEditorStore((s) => s.applySlideNumbers)
  const removeSlideNumbers = useEditorStore((s) => s.removeSlideNumbers)
  const applyDeckFooter = useEditorStore((s) => s.applyDeckFooter)
  const removeDeckFooter = useEditorStore((s) => s.removeDeckFooter)

  const [activeStyle, setActiveStyle] = useState<{ id: string; step: number } | null>(null)
  const [numPos, setNumPos] = useState<SlideNumberPosition>('bottom-right')
  const [numFmt, setNumFmt] = useState<SlideNumberFormat>('current_total')
  const [numSkipFirst, setNumSkipFirst] = useState(true)
  const [numColor, setNumColor] = useState('#64748B')
  const [footerText, setFooterText] = useState('')
  const [footerSkipFirst, setFooterSkipFirst] = useState(true)

  const hasSlideNumbers = useMemo(
    () => pages.some((p) => p.elements.some((e) => e.name === DECK_PAGE_NUM_NAME)),
    [pages]
  )
  const hasDeckFooter = useMemo(
    () => pages.some((p) => p.elements.some((e) => e.name === DECK_FOOTER_NAME)),
    [pages]
  )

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
    { id: 'resize', label: 'Resize', icon: Maximize2, bg: 'from-[#F97316] to-[#FB923C]', onClick: () => !readOnly && dispatchDialog('resize') },
    { id: 'layers', label: 'Magic Layers', icon: Wand2, bg: 'from-[#00C4CC] to-[#0284C7]', onClick: () => !readOnly && dispatchDialog('magic-layers') },
    { id: 'translate', label: 'Translate', icon: Languages, bg: 'from-[#3B82F6] to-[#6366F1]', onClick: () => !readOnly && dispatchDialog('translate') },
    {
      id: 'animate',
      label: 'Magic Animate',
      icon: Sparkles,
      bg: 'from-[#7630D7] to-[#EC4899]',
      onClick: () => {
        if (readOnly) return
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
                disabled={readOnly}
                onClick={t.onClick}
                className="flex flex-col items-center gap-1.5 group cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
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
              disabled={readOnly}
              onClick={() => {
                if (readOnly) return
                duplicatePage(currentPage)
                toast({ title: 'Page duplicated' })
              }}
              className="flex flex-col items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] py-2.5 text-[11px] font-medium text-white/70 hover:border-white/25 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
            >
              <Copy size={15} />
              Duplicate
            </button>
          </div>
        </div>

        {/* Dynamic Slide Master: Auto Slide Numbers & Synced Deck Footer */}
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-3" data-testid="slide-master-section">
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/70 flex items-center gap-1.5">
              <Hash size={12} className="text-[#02C0CC]" /> Slide Master
            </h4>
            <span className="text-[10px] text-white/40">Auto-update saat reorder</span>
          </div>

          {/* Auto Slide Numbers */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={numFmt}
                onChange={(e) => setNumFmt(e.target.value as SlideNumberFormat)}
                aria-label="Slide number format"
                className="h-8 rounded-lg bg-black/35 border border-white/10 px-2 text-[11px] text-white outline-none focus:border-[#02C0CC]"
              >
                <option value="current_total">1 / {pagesCount}</option>
                <option value="current_only">1</option>
                <option value="slide_label">Slide 1 / {pagesCount}</option>
              </select>
              <select
                value={numPos}
                onChange={(e) => setNumPos(e.target.value as SlideNumberPosition)}
                aria-label="Slide number position"
                className="h-8 rounded-lg bg-black/35 border border-white/10 px-2 text-[11px] text-white outline-none focus:border-[#02C0CC]"
              >
                <option value="bottom-right">Bawah Kanan</option>
                <option value="bottom-center">Bawah Tengah</option>
                <option value="bottom-left">Bawah Kiri</option>
                <option value="top-right">Atas Kanan</option>
              </select>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px] text-white/70">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={numSkipFirst}
                  onChange={(e) => setNumSkipFirst(e.target.checked)}
                  className="accent-[#02C0CC]"
                />
                Lewati Cover (Slide 1)
              </label>
              <label className="flex items-center gap-1">
                <span>Warna</span>
                <input
                  type="color"
                  value={numColor}
                  onChange={(e) => setNumColor(e.target.value)}
                  className="h-5 w-5 rounded bg-transparent cursor-pointer"
                  aria-label="Slide number color"
                />
              </label>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={readOnly}
                onClick={() => {
                  const n = applySlideNumbers({
                    position: numPos,
                    format: numFmt,
                    skipFirst: numSkipFirst,
                    color: numColor,
                  })
                  toast({
                    title: hasSlideNumbers ? `Nomor slide diperbarui (${n} slide)` : `Nomor slide dipasang di ${n} slide`,
                    description: 'Otomatis menyesuaikan saat slide ditambah/dihapus/diurutkan.',
                  })
                }}
                className="flex-1 h-8 rounded-lg bg-[#02C0CC]/20 hover:bg-[#02C0CC]/30 border border-[#02C0CC]/40 text-cyan-200 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40"
              >
                {hasSlideNumbers ? 'Update Nomor Slide' : 'Pasang Nomor Slide'}
              </button>
              {hasSlideNumbers && (
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => {
                    const n = removeSlideNumbers()
                    if (n > 0) toast({ title: `Nomor slide dihapus dari ${n} slide` })
                  }}
                  className="h-8 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 text-[11px] cursor-pointer disabled:opacity-40"
                  title="Hapus semua nomor slide"
                  aria-label="Remove slide numbers"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
          </div>

          {/* Synced Deck Footer */}
          <div className="pt-2 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between text-[11px] text-white/65">
              <span className="flex items-center gap-1 font-medium"><Type size={11} /> Footer Deck</span>
              <label className="flex items-center gap-1 cursor-pointer text-[10px]">
                <input
                  type="checkbox"
                  checked={footerSkipFirst}
                  onChange={(e) => setFooterSkipFirst(e.target.checked)}
                  className="accent-[#7630D7]"
                />
                Lewati Cover
              </label>
            </div>
            <input
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
              disabled={readOnly}
              placeholder="Mis. Confidential · PT Contoh 2026"
              maxLength={90}
              className="w-full h-8 rounded-lg bg-black/35 border border-white/10 px-2.5 text-[11.5px] text-white placeholder:text-white/35 outline-none focus:border-[#7630D7]"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={readOnly || !footerText.trim()}
                onClick={() => {
                  const n = applyDeckFooter({
                    text: footerText,
                    position: 'bottom-left',
                    skipFirst: footerSkipFirst,
                    color: numColor,
                  })
                  if (n > 0) toast({ title: `Footer dipasang di ${n} slide` })
                }}
                className="flex-1 h-8 rounded-lg bg-[#7630D7]/25 hover:bg-[#7630D7]/40 border border-[#7630D7]/50 text-violet-200 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40"
              >
                {hasDeckFooter ? 'Update Footer' : 'Pasang Footer'}
              </button>
              {hasDeckFooter && (
                <button
                  type="button"
                  disabled={readOnly}
                  onClick={() => {
                    const n = removeDeckFooter()
                    if (n > 0) toast({ title: `Footer dihapus dari ${n} slide` })
                  }}
                  className="h-8 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 text-[11px] cursor-pointer disabled:opacity-40"
                  title="Hapus footer dari semua slide"
                  aria-label="Remove deck footer"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </div>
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
