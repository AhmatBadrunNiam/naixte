'use client'

import { useMemo, useState } from 'react'
import { Network, Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import {
  buildDiagramElements,
  DIAGRAM_BLUEPRINTS,
  DIAGRAM_THEMES,
  getDiagramTheme,
  type DiagramBlueprint,
  type DiagramCategory,
  type DiagramKind,
  type DiagramThemeId,
} from '@/lib/diagrams'
import { addLine } from '@/components/editor/add-element'
import { useEditorStore, currentPageData } from '@/store/editor-store'
import { pageSize } from '@/lib/editor-utils'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'

const CATEGORY_TABS: { id: 'all' | DiagramCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'analysis', label: 'Analysis' },
  { id: 'flows', label: 'Flows & Trees' },
  { id: 'systems', label: 'Systems' },
]

/** Mini honest SVG preview for each of the 15 diagram blueprints */
function DiagramMini({ kind, primary, secondary, accent, line }: { kind: DiagramKind; primary: string; secondary: string; accent: string; line: string }) {
  const stroke = line === '#2B2B2B' ? 'rgba(255,255,255,0.75)' : line
  switch (kind) {
    case 'fishbone':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          <line x1="8" y1="34" x2="82" y2="34" stroke={primary} strokeWidth="2.5" />
          <polygon points="86,34 78,29 80,34 78,39" fill={primary} />
          <rect x="86" y="23" width="22" height="22" rx="3" fill={primary} />
          {[22, 46, 68].map((x, i) => (
            <g key={i}>
              <rect x={x - 10} y="4" width="20" height="8" rx="2" fill={primary} />
              <line x1={x} y1="12" x2={x + 12} y2="33" stroke={primary} strokeWidth="2" />
            </g>
          ))}
          {[30, 56].map((x, i) => (
            <g key={i}>
              <rect x={x - 10} y="52" width="20" height="8" rx="2" fill={secondary} />
              <line x1={x} y1="52" x2={x + 12} y2="35" stroke={primary} strokeWidth="2" />
            </g>
          ))}
        </svg>
      )
    case 'timeline':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          <line x1="8" y1="32" x2="100" y2="32" stroke={stroke} strokeWidth="2.5" />
          <polygon points="105,32 97,27 99,32 97,37" fill={stroke} />
          {[22, 42, 62, 82].map((x, i) => (
            <g key={i}>
              <line x1={x} y1="32" x2={x} y2={i % 2 === 0 ? 16 : 48} stroke={stroke} strokeWidth="1.5" />
              <circle cx={x} cy="32" r="3" fill={stroke} />
              <rect x={x - 8} y={i % 2 === 0 ? 6 : 48} width="16" height="10" rx="2" fill={i % 2 === 0 ? primary : accent} />
            </g>
          ))}
        </svg>
      )
    case 'hierarchy':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          <rect x="44" y="4" width="24" height="11" rx="2" fill={primary} />
          <path d="M56 15 V22 H24 V28 M56 22 V28 M56 22 H88 V28" fill="none" stroke={stroke} strokeWidth="1.6" />
          {[14, 46, 78].map((x, i) => (
            <g key={i}>
              <rect x={x} y="28" width="20" height="10" rx="2" fill={secondary} />
              <path d={`M${x + 10} 38 V44 H${x + 4} V50 M${x + 10} 44 H${x + 16} V50`} fill="none" stroke={stroke} strokeWidth="1.3" />
              <rect x={x - 1} y="50" width="10" height="8" rx="1.5" fill="rgba(255,255,255,0.22)" stroke={stroke} strokeWidth="1" />
              <rect x={x + 11} y="50" width="10" height="8" rx="1.5" fill="rgba(255,255,255,0.22)" stroke={stroke} strokeWidth="1" />
            </g>
          ))}
        </svg>
      )
    case 'cluster':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          <rect x="10" y="6" width="92" height="52" rx="24" fill="rgba(255,255,255,0.04)" stroke={stroke} strokeWidth="1.5" />
          <ellipse cx="36" cy="26" rx="17" ry="13" fill="none" stroke={stroke} strokeWidth="1.3" strokeDasharray="3 2.5" />
          <ellipse cx="76" cy="26" rx="17" ry="13" fill="none" stroke={stroke} strokeWidth="1.3" strokeDasharray="3 2.5" />
          <ellipse cx="56" cy="44" rx="18" ry="11" fill="none" stroke={stroke} strokeWidth="1.3" strokeDasharray="3 2.5" />
          <circle cx="31" cy="24" r="4" fill={primary} /><circle cx="42" cy="29" r="4" fill={primary} />
          <circle cx="71" cy="24" r="4" fill={accent} /><circle cx="81" cy="29" r="4" fill={accent} />
          <circle cx="50" cy="44" r="4" fill={secondary} /><circle cx="62" cy="44" r="4" fill={secondary} />
        </svg>
      )
    case 'sequence':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          {[16, 42, 68, 94].map((x, i) => (
            <g key={i}>
              <circle cx={x} cy="24" r="8" fill={i % 2 === 0 ? primary : accent} stroke={stroke} strokeWidth="1.4" />
              {i < 3 && (
                <>
                  <line x1={x + 9} y1="24" x2={x + 17} y2="24" stroke={stroke} strokeWidth="1.8" />
                  <path d={`M ${x} 34 Q ${x + 13} 52 ${x + 26} 34`} fill="none" stroke={stroke} strokeWidth="1.3" strokeDasharray="3 2" />
                </>
              )}
            </g>
          ))}
        </svg>
      )
    case 'comparison':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          <rect x="14" y="8" width="84" height="48" rx="4" fill="rgba(255,255,255,0.04)" stroke={stroke} strokeWidth="1.6" />
          <line x1="14" y1="20" x2="98" y2="20" stroke={stroke} strokeWidth="1.3" />
          <line x1="46" y1="8" x2="46" y2="56" stroke={stroke} strokeWidth="1.3" />
          <line x1="72" y1="8" x2="72" y2="56" stroke={stroke} strokeWidth="1.3" />
          <circle cx="59" cy="29" r="6" fill={primary} /><circle cx="85" cy="29" r="3" fill={secondary} />
          <circle cx="59" cy="45" r="3.5" fill={primary} /><circle cx="85" cy="45" r="5.5" fill={secondary} />
        </svg>
      )
    case 'causalChain':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          {[6, 33, 60, 87].map((x, i) => (
            <g key={i}>
              <rect
                x={x}
                y="22"
                width="19"
                height="20"
                rx="3"
                fill={i === 3 ? 'transparent' : primary}
                stroke={stroke}
                strokeWidth="1.6"
                strokeDasharray={i === 3 ? '3 2' : undefined}
              />
              {i < 3 && <line x1={x + 20} y1="32" x2={x + 27} y2="32" stroke={stroke} strokeWidth="2" />}
            </g>
          ))}
        </svg>
      )
    case 'feedbackLoop':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          <rect x="14" y="24" width="22" height="16" rx="4" fill={primary} stroke={stroke} strokeWidth="1.5" />
          <rect x="76" y="24" width="22" height="16" rx="4" fill={secondary} stroke={stroke} strokeWidth="1.5" />
          <path d="M 26 22 Q 56 2 84 22" fill="none" stroke={stroke} strokeWidth="2" />
          <path d="M 86 42 Q 56 62 28 42" fill="none" stroke={stroke} strokeWidth="2" />
          <text x="56" y="14" textAnchor="middle" fill={accent} fontSize="10" fontWeight="bold">+</text>
          <text x="56" y="59" textAnchor="middle" fill={accent} fontSize="10" fontWeight="bold">−</text>
        </svg>
      )
    case 'constellation':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          <g stroke={stroke} strokeWidth="1.2" strokeDasharray="3 2">
            <line x1="56" y1="32" x2="24" y2="18" /><line x1="56" y1="32" x2="88" y2="16" />
            <line x1="56" y1="32" x2="22" y2="48" /><line x1="56" y1="32" x2="86" y2="48" />
            <line x1="24" y1="18" x2="88" y2="16" /><line x1="22" y1="48" x2="56" y2="54" />
            <line x1="56" y1="54" x2="86" y2="48" />
          </g>
          {[[56, 32, primary], [24, 18, secondary], [88, 16, accent], [22, 48, accent], [56, 54, secondary], [86, 48, primary]].map(([cx, cy, f], i) => (
            <circle key={i} cx={cx as number} cy={cy as number} r="5" fill={f as string} stroke={stroke} strokeWidth="1.2" />
          ))}
        </svg>
      )
    case 'spectrum':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          <defs>
            <linearGradient id="spec-mini" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={secondary} />
              <stop offset="100%" stopColor={accent} />
            </linearGradient>
          </defs>
          <line x1="12" y1="22" x2="100" y2="22" stroke={stroke} strokeWidth="2" />
          {[22, 39, 56, 73, 90].map((x) => (
            <line key={x} x1={x} y1="22" x2={x} y2="28" stroke={stroke} strokeWidth="1.5" />
          ))}
          <rect x="14" y="34" width="84" height="16" rx="4" fill="url(#spec-mini)" />
        </svg>
      )
    case 'tension':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          <polygon points="48,54 56,36 64,54" fill="rgba(255,255,255,0.25)" stroke={stroke} strokeWidth="1.5" />
          <line x1="18" y1="39" x2="94" y2="31" stroke={stroke} strokeWidth="3" strokeLinecap="round" />
          <rect x="20" y="21" width="16" height="16" rx="2.5" fill={accent} transform="rotate(-5 28 29)" />
          <rect x="76" y="13" width="16" height="16" rx="2.5" fill={secondary} transform="rotate(-5 84 21)" />
        </svg>
      )
    case 'layers':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          {[40, 29, 18, 7].map((y, i) => (
            <polygon
              key={y}
              points={`34,${y} 88,${y} 74,${y + 15} 20,${y + 15}`}
              fill={i % 2 === 0 ? primary : secondary}
              fillOpacity="0.82"
              stroke={stroke}
              strokeWidth="1.2"
            />
          ))}
        </svg>
      )
    case 'decisionTree':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          <g stroke="rgba(255,255,255,0.28)" strokeWidth="1.4">
            <line x1="14" y1="32" x2="46" y2="18" /><line x1="14" y1="32" x2="46" y2="46" />
            <line x1="46" y1="18" x2="80" y2="12" /><line x1="46" y1="18" x2="80" y2="26" />
            <line x1="46" y1="46" x2="80" y2="40" /><line x1="46" y1="46" x2="80" y2="54" />
          </g>
          <polyline points="14,32 46,18 80,26 98,26" fill="none" stroke={accent} strokeWidth="2.4" />
          <circle cx="14" cy="32" r="4" fill={accent} />
          <circle cx="46" cy="18" r="4" fill={accent} />
          <circle cx="46" cy="46" r="3.5" fill={primary} />
          <circle cx="80" cy="26" r="4" fill={accent} />
          <circle cx="80" cy="12" r="3" fill={primary} /><circle cx="80" cy="40" r="3" fill={primary} /><circle cx="80" cy="54" r="3" fill={primary} />
        </svg>
      )
    case 'radialHub':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          <circle cx="56" cy="32" r="10" fill={primary} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, i) => {
            const r = (deg * Math.PI) / 180
            const x = 56 + Math.cos(r) * 24
            const y = 32 + Math.sin(r) * 22
            const hot = i < 3
            return (
              <g key={deg}>
                <line x1={x} y1={y} x2={56 + Math.cos(r) * 12} y2={32 + Math.sin(r) * 12} stroke={hot ? accent : 'rgba(255,255,255,0.35)'} strokeWidth="1.5" />
                <rect x={x - 3.5} y={y - 3.5} width="7" height="7" rx="1.5" fill={hot ? accent : 'rgba(255,255,255,0.35)'} />
              </g>
            )
          })}
        </svg>
      )
    case 'staircase':
      return (
        <svg viewBox="0 0 112 64" className="h-14 w-full" aria-hidden="true">
          <circle cx="20" cy="48" r="7" fill={primary} />
          <polyline points="28,48 44,48 44,36 62,36 62,24 80,24 80,16 86,16" fill="none" stroke={stroke} strokeWidth="2.2" />
          <circle cx="92" cy="16" r="7" fill={accent} />
        </svg>
      )
  }
}

export function DiagramsPanel() {
  const [category, setCategory] = useState<'all' | DiagramCategory>('all')
  const [query, setQuery] = useState('')
  const [themeId, setThemeId] = useState<DiagramThemeId>('ishikawa')
  const [customizing, setCustomizing] = useState<DiagramBlueprint | null>(null)
  const [draftTitle, setDraftTitle] = useState('')
  const [draftItems, setDraftItems] = useState('')

  const theme = getDiagramTheme(themeId)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return DIAGRAM_BLUEPRINTS.filter((bp) => {
      if (category !== 'all' && bp.category !== category) return false
      if (!q) return true
      return bp.label.toLowerCase().includes(q) || bp.summary.toLowerCase().includes(q)
    })
  }, [category, query])

  const insertDiagram = (bp: DiagramBlueprint, opts?: { title?: string; items?: string[]; useTheme?: DiagramThemeId }) => {
    const state = useEditorStore.getState()
    const page = currentPageData(state)
    if (state.readOnly || state.editingMode === 'viewing' || page?.locked) {
      toast({
        title: page?.locked ? 'Page is locked' : 'View-only mode',
        variant: 'destructive',
      })
      return
    }
    const { width: pw, height: ph } = pageSize(page, state.width, state.height)
    const els = buildDiagramElements(bp.kind, {
      pageWidth: pw,
      pageHeight: ph,
      themeId: opts?.useTheme ?? themeId,
      title: opts?.title ?? bp.defaultTitle,
      items: opts?.items ?? bp.defaultItems,
    })
    state.addElementsBulk(els)
    toast({
      title: `${bp.label} inserted`,
      description: 'Double-click any box to edit text, or drag boxes — arrows stay connected.',
    })
  }

  const openCustomize = (bp: DiagramBlueprint) => {
    setCustomizing(bp)
    setDraftTitle(bp.defaultTitle)
    setDraftItems(bp.defaultItems.join('\n'))
    setThemeId(bp.defaultTheme)
  }

  return (
    <div className="flex flex-col h-full bg-[#16181D] text-[#EDEEF2]">
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.07] shrink-0">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm flex items-center gap-1.5">
            <Network size={15} className="text-[#02C0CC]" /> Diagrams
          </h3>
          <span className="text-[10px] text-white/45">{DIAGRAM_BLUEPRINTS.length} frameworks</span>
        </div>

        <div className="flex items-center gap-2 h-9 rounded-lg bg-white/[0.06] border border-white/10 px-2.5 mt-2.5">
          <Search size={13} className="text-white/40 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="bg-transparent outline-none text-[12px] text-white w-full placeholder:text-white/35"
            placeholder="Search fishbone, timeline, tree…"
            aria-label="Search diagrams"
          />
        </div>

        {/* Color theme strip */}
        <div className="mt-2.5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-white/45">Theme</span>
            <span className="text-[10px] text-white/60">{theme.label}</span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {DIAGRAM_THEMES.map((t) => (
              <button
                key={t.id}
                onClick={() => setThemeId(t.id)}
                title={t.label}
                aria-label={`Theme ${t.label}`}
                aria-pressed={themeId === t.id}
                className={cn(
                  'h-7 rounded-lg border p-1 flex items-center gap-0.5 transition-all cursor-pointer',
                  themeId === t.id ? 'border-[#02C0CC] bg-white/10 scale-[1.03]' : 'border-white/10 hover:border-white/30'
                )}
              >
                <span className="flex-1 h-full rounded-sm" style={{ background: t.primary }} />
                <span className="flex-1 h-full rounded-sm" style={{ background: t.secondary }} />
                <span className="flex-1 h-full rounded-sm" style={{ background: t.accent }} />
              </button>
            ))}
          </div>
        </div>

        {/* Category tabs */}
        <div className="mt-2.5 flex gap-1 rounded-lg bg-white/[0.05] p-1">
          {CATEGORY_TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setCategory(t.id)}
              className={cn(
                'flex-1 rounded-md py-1 text-[11px] font-semibold transition-colors cursor-pointer',
                category === t.id ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white'
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto cv-scroll-dark p-4 space-y-4">
        {/* Inline customizer when user clicks "Customize" on any blueprint */}
        {customizing && (
          <div className="rounded-xl border border-[#02C0CC]/45 bg-[#02C0CC]/[0.07] p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-[12px] font-bold text-white flex items-center gap-1.5">
                <SlidersHorizontal size={12} className="text-[#02C0CC]" />
                {customizing.label}
              </div>
              <button
                onClick={() => setCustomizing(null)}
                aria-label="Close customizer"
                className="text-white/50 hover:text-white p-0.5 cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>
            <div>
              <label className="text-[10px] font-semibold text-white/60 block mb-1">
                {customizing.kind === 'fishbone' ? 'Effect / Root Problem' : 'Diagram Title / Root'}
              </label>
              <input
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#16181D] px-2.5 py-1.5 text-[12px] text-white outline-none focus:border-[#02C0CC]"
              />
            </div>
            <div>
              <label className="text-[10px] font-semibold text-white/60 block mb-1">
                {customizing.kind === 'fishbone' ? 'Categories (one per line, up to 6)' : 'Nodes / Steps (one per line)'}
              </label>
              <textarea
                rows={4}
                value={draftItems}
                onChange={(e) => setDraftItems(e.target.value)}
                className="w-full rounded-lg border border-white/15 bg-[#16181D] px-2.5 py-1.5 text-[11.5px] text-white outline-none focus:border-[#02C0CC] resize-none leading-snug"
              />
            </div>
            <button
              onClick={() => {
                const parsed = draftItems.split('\n').map((s) => s.trim()).filter(Boolean)
                insertDiagram(customizing, { title: draftTitle, items: parsed.length ? parsed : customizing.defaultItems })
                setCustomizing(null)
              }}
              className="w-full rounded-lg bg-gradient-to-r from-[#00C4CC] to-[#7630D7] py-2 text-[12px] font-bold text-white flex items-center justify-center gap-1.5 hover:opacity-95 cursor-pointer"
            >
              <Plus size={14} /> Insert {customizing.label}
            </button>
          </div>
        )}

        {/* Quick smart connectors row */}
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-white/45 mb-1.5">
            Quick Smart Connectors
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { id: 'arrow' as const, label: 'Straight →' },
              { id: 'elbowArrow' as const, label: 'Elbow ↳' },
              { id: 'curvedArrow' as const, label: 'Curved ↷' },
            ].map((c) => (
              <button
                key={c.id}
                onClick={() => {
                  const st = useEditorStore.getState()
                  const pg = currentPageData(st)
                  if (st.readOnly || st.editingMode === 'viewing' || pg?.locked) {
                    toast({ title: pg?.locked ? 'Page is locked' : 'View-only mode', variant: 'destructive' })
                    return
                  }
                  addLine(c.id)
                }}
                className="rounded-lg border border-white/10 bg-white/[0.03] py-1.5 text-[11px] font-semibold text-white/80 hover:border-[#02C0CC] hover:bg-[#02C0CC]/10 transition-colors cursor-pointer"
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {/* Diagram blueprint cards */}
        <div className="grid grid-cols-2 gap-2.5">
          {filtered.map((bp) => (
            <div
              key={bp.kind}
              className="group rounded-xl border border-white/10 bg-white/[0.03] hover:border-[#7630D7] hover:bg-[#7630D7]/[0.07] transition-all flex flex-col overflow-hidden"
            >
              <button
                onClick={() => insertDiagram(bp)}
                className="p-2.5 pb-1.5 text-left flex-1 cursor-pointer"
                title={`Insert ${bp.label}`}
                aria-label={`Insert ${bp.label}`}
              >
                <DiagramMini
                  kind={bp.kind}
                  primary={theme.primary}
                  secondary={theme.secondary}
                  accent={theme.accent}
                  line={theme.line}
                />
                <div className="mt-1.5 text-[11.5px] font-bold text-white/90 leading-tight">{bp.label}</div>
                <div className="mt-0.5 text-[9.5px] text-white/45 leading-snug line-clamp-2">{bp.summary}</div>
              </button>
              <div className="px-2 pb-2 pt-1 flex gap-1">
                <button
                  onClick={() => insertDiagram(bp)}
                  className="flex-1 rounded-md bg-white/[0.07] hover:bg-[#7630D7] py-1 text-[10px] font-semibold text-white/85 hover:text-white transition-colors cursor-pointer"
                >
                  Insert
                </button>
                <button
                  onClick={() => openCustomize(bp)}
                  title={`Customize ${bp.label}`}
                  aria-label={`Customize ${bp.label}`}
                  className="rounded-md border border-white/10 px-2 py-1 text-[10px] text-white/60 hover:text-white hover:border-white/30 transition-colors cursor-pointer"
                >
                  <SlidersHorizontal size={11} />
                </button>
              </div>
            </div>
          ))}
        </div>

        {filtered.length === 0 && (
          <p className="text-center text-[12px] text-white/45 py-8">No diagrams match &ldquo;{query}&rdquo;.</p>
        )}
      </div>
    </div>
  )
}
