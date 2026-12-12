'use client'

import { Copy, Crop, Frame, Grid3X3, Languages, Maximize2, Ruler, Sparkles, Wand2, X } from 'lucide-react'
import { useEditorStore, currentPageData } from '@/store/editor-store'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'

interface PageStylePreset {
  id: string
  name: string
  headingFont: string
  bodyFont: string
  bg: string
  headingColor: string
  bodyColor: string
  accent: string
  palette: [string, string, string, string]
}

const PAGE_STYLES: PageStylePreset[] = [
  {
    id: 'executive-navy',
    name: 'Executive Navy',
    headingFont: 'Montserrat',
    bodyFont: 'Inter',
    bg: '#FFFFFF',
    headingColor: '#0F223D',
    bodyColor: '#334155',
    accent: '#C99A3B',
    palette: ['#0F223D', '#C99A3B', '#334155', '#F1F5F9'],
  },
  {
    id: 'warm-editorial',
    name: 'Warm Editorial',
    headingFont: 'Playfair Display',
    bodyFont: 'Poppins',
    bg: '#FAF7F2',
    headingColor: '#231F20',
    bodyColor: '#4A443F',
    accent: '#A9C0A6',
    palette: ['#FAF7F2', '#A9C0A6', '#E7C888', '#231F20'],
  },
  {
    id: 'arsenal-coral',
    name: 'Arsenal',
    headingFont: 'Archivo Black',
    bodyFont: 'Inter',
    bg: '#F8FAFC',
    headingColor: '#1E293B',
    bodyColor: '#475569',
    accent: '#E76F51',
    palette: ['#1E293B', '#64748B', '#E76F51', '#F4A261'],
  },
  {
    id: 'terracotta',
    name: 'Terracotta',
    headingFont: 'Playfair Display',
    bodyFont: 'Poppins',
    bg: '#FFFBF7',
    headingColor: '#4A2511',
    bodyColor: '#6B4423',
    accent: '#C86D3B',
    palette: ['#4A2511', '#C86D3B', '#E2A76F', '#F5E6D3'],
  },
  {
    id: 'midnight-pro',
    name: 'Midnight Pro',
    headingFont: 'Montserrat',
    bodyFont: 'Inter',
    bg: '#0E1525',
    headingColor: '#FFFFFF',
    bodyColor: '#CBD5E1',
    accent: '#02C0CC',
    palette: ['#0E1525', '#1E293B', '#02C0CC', '#38BDF8'],
  },
  {
    id: 'clean-blue',
    name: 'Clean Blue',
    headingFont: 'Poppins',
    bodyFont: 'Inter',
    bg: '#F4F8FC',
    headingColor: '#0F172A',
    bodyColor: '#334155',
    accent: '#3CA0DB',
    palette: ['#0F172A', '#3CA0DB', '#F5C542', '#E2E8F0'],
  },
  {
    id: 'ishikawa-green',
    name: 'Forest Green',
    headingFont: 'Montserrat',
    bodyFont: 'Poppins',
    bg: '#FFFFFF',
    headingColor: '#1A2E1A',
    bodyColor: '#374151',
    accent: '#53A548',
    palette: ['#1A2E1A', '#53A548', '#81C784', '#ECFDF5'],
  },
  {
    id: 'canvix-brand',
    name: 'Canvix Vivid',
    headingFont: 'Archivo Black',
    bodyFont: 'Poppins',
    bg: '#FFFFFF',
    headingColor: '#1F142E',
    bodyColor: '#4B5563',
    accent: '#7630D7',
    palette: ['#7630D7', '#02C0CC', '#FF5C8A', '#FFD166'],
  },
]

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
  const duplicatePage = useEditorStore((s) => s.duplicatePage)
  const magicAnimateCurrentPage = useEditorStore((s) => s.magicAnimateCurrentPage)

  const applyPageStyle = (preset: PageStylePreset) => {
    const store = useEditorStore.getState()
    const page = currentPageData(store)
    const nextElements = page.elements.map((el) => {
      if (el.type === 'text') {
        const isHeading = el.fontSize >= 36 || el.bold
        return {
          ...el,
          fontFamily: isHeading ? preset.headingFont : preset.bodyFont,
          fill: isHeading ? preset.headingColor : preset.bodyColor,
          fillGradient: null,
        }
      }
      if (el.type === 'line') {
        return { ...el, stroke: preset.accent }
      }
      return el
    })
    store.replaceCurrentPage(
      { ...page, background: { type: 'solid', color: preset.bg }, elements: nextElements },
      { autoVersionReason: false },
    )
    toast({ title: `Style "${preset.name}" applied`, description: 'Updated page background, typography, and accent tones.' })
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
            <span className="text-[10px] text-white/35">1-click re-theme</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {PAGE_STYLES.map((st) => (
              <button
                key={st.id}
                onClick={() => applyPageStyle(st)}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-2 text-left hover:border-[#7630D7] hover:bg-[#7630D7]/10 transition-all cursor-pointer"
              >
                <div className="flex h-10 w-full overflow-hidden rounded-lg border border-white/10">
                  {st.palette.map((c, idx) => (
                    <span key={idx} className="flex-1 h-full" style={{ background: c }} />
                  ))}
                </div>
                <div className="mt-1.5 text-[11.5px] font-semibold text-white/90 truncate">{st.name}</div>
                <div className="text-[9.5px] text-white/45 truncate">{st.headingFont} · {st.bodyFont}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
