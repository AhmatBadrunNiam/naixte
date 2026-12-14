'use client'

import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Search, Sparkles, Clock, X, Check, Gem, BadgeCheck, BookMarked, Trash2, Braces, Palette, Type, Layers, Shuffle, SlidersHorizontal } from 'lucide-react'
import { TEMPLATES, BASE_TEMPLATES, type TemplateDef } from '@/lib/templates'
import { isVariantSlug, matchTemplateFormat, matchTemplateQuery, type TemplateFormatFilter } from '@/lib/templates/helpers'
import { fillTemplateFields } from '@/lib/templates/fields'
import { CURATED_STYLE_PACKS, CURATED_FONT_SETS, type CuratedStylePack } from '@/lib/canva-styles'
import { useEditorStore } from '@/store/editor-store'
import { DesignPreview } from '@/components/design-preview'
import { ensureDocumentFonts } from '@/lib/fonts/loader'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'
import { TEMPLATE_CATEGORIES, type PageData } from '@/lib/types'
import { NaixteTemplateDetail, safeInsertTemplatePages } from '@/naixte/components/NaixteTemplateDetail'
import { NaixteDbTemplatesSection } from '@/naixte/components/NaixteDbTemplatesSection'

/** v0.17 (Wave 2): the shape GET /api/templates/user returns */
interface UserTemplateRecord {
  id: string
  name: string
  category: string
  width: number
  height: number
  accent: string
  pages: PageData[]
  createdAt: string
}

const FORMAT_CHIPS: { id: TemplateFormatFilter; label: string }[] = [
  { id: 'all', label: 'All sizes' },
  { id: 'fit', label: 'Fits canvas' },
  { id: '16:9', label: '16:9' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '9:16', label: '9:16' },
  { id: 'a4', label: 'A4' },
]

export function TemplatesPanel() {
  const applyTemplate = useEditorStore((s) => s.applyTemplate)
  const applyCuratedStyle = useEditorStore((s) => s.applyCuratedStyle)
  const pages = useEditorStore((s) => s.pages)
  const canvasWidth = useEditorStore((s) => s.width)
  const canvasHeight = useEditorStore((s) => s.height)
  const readOnly = useEditorStore((s) => s.readOnly)
  const [panelTab, setPanelTab] = useState<'templates' | 'styles'>('templates')
  const [styleTab, setStyleTab] = useState<'all' | 'colors' | 'fonts'>('all')
  const [activeStyle, setActiveStyle] = useState<{ id: string; step: number } | null>(null)
  const [category, setCategory] = useState('all')
  const [format, setFormat] = useState<TemplateFormatFilter>('all')
  const [multiPageOnly, setMultiPageOnly] = useState(false)
  const [smartOnly, setSmartOnly] = useState(false)
  const [showVariants, setShowVariants] = useState(false)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [preview, setPreview] = useState<TemplateDef | null>(null)
  const [detailTemplate, setDetailTemplate] = useState<TemplateDef | null>(null)
  // v0.17 (Wave 2): user-saved templates + smart-template fill dialog
  const [userTemplates, setUserTemplates] = useState<UserTemplateRecord[]>([])
  const [fillTarget, setFillTarget] = useState<TemplateDef | null>(null)
  const [fillMode, setFillMode] = useState<{ mode: 'append_all' | 'replace_current' | 'replace_all'; pageIndex?: number }>({ mode: 'append_all' })
  const [fillValues, setFillValues] = useState<Record<string, string>>({})

  useEffect(() => {
    fetch('/api/templates/user', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { templates: [] }))
      .then((b: { templates?: UserTemplateRecord[] }) => setUserTemplates(b.templates ?? []))
      .catch(() => setUserTemplates([]))
  }, [])

  // brief skeleton on first open (canva templates load with skeletons)
  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 260)
    return () => clearTimeout(t)
  }, [])

  const list = useMemo(
    () =>
      (showVariants ? TEMPLATES : BASE_TEMPLATES).filter((t) => {
        if (!showVariants && isVariantSlug(t.slug)) return false
        if (category !== 'all' && t.category !== category) return false
        if (!matchTemplateFormat(t, format, { width: canvasWidth, height: canvasHeight })) return false
        if (multiPageOnly && t.pages.length <= 1) return false
        if (smartOnly && !t.fields?.length) return false
        return matchTemplateQuery(t, query)
      }),
    [category, format, canvasWidth, canvasHeight, multiPageOnly, smartOnly, showVariants, query]
  )

  const recommended = useMemo(() => BASE_TEMPLATES.filter((t) => t.pages.length > 1 || t.badge === 'premium').slice(0, 6), [])
  const premiumList = useMemo(() => list.filter((t) => t.badge === 'premium'), [list])
  const hasFiltersActive = Boolean(query.trim()) || category !== 'all' || format !== 'all' || multiPageOnly || smartOnly || showVariants
  const hasPremiumSection = !hasFiltersActive

  const handleStylePick = (pack: CuratedStylePack, mode: 'all' | 'colors' | 'fonts', scope: 'page' | 'deck' = 'page') => {
    if (readOnly) return
    const nextStep = scope === 'page' && mode !== 'fonts' && activeStyle?.id === pack.id ? (activeStyle.step + 1) % 4 : 0
    const touched = applyCuratedStyle(pack, { scope, mode, shuffleStep: nextStep })
    setActiveStyle({ id: pack.id, step: nextStep })
    if (!touched) {
      toast({ title: `Style "${pack.name}" already matches this page` })
      return
    }
    toast({
      title:
        scope === 'deck'
          ? `Applied "${pack.name}" to ${touched} slides`
          : nextStep > 0
            ? `Shuffled "${pack.name}" palette`
            : `Applied "${pack.name}"`,
      description: 'Press Ctrl+Z to undo.',
    })
  }

  const designHasContent = pages.some((p) => p.elements.length > 0)

  /** Safe apply: adds slides without wiping existing work when deck already has content */
  const use = (
    t: TemplateDef,
    mode: 'append_all' | 'replace_current' | 'replace_all' = 'append_all',
    pageIndex?: number
  ) => {
    if (t.fields?.length) {
      setFillTarget(t)
      setFillMode({ mode, pageIndex })
      setFillValues(Object.fromEntries(t.fields.map((f) => [f.key, f.example])))
      setPreview(null)
      return
    }
    safeInsertTemplatePages(t, mode, pageIndex)
    setPreview(null)
  }

  const applyFilled = () => {
    if (!fillTarget) return
    const filled: TemplateDef = { ...fillTarget, pages: fillTemplateFields(fillTarget.pages, fillValues) }
    safeInsertTemplatePages(filled, fillMode.mode, fillMode.pageIndex)
    setFillTarget(null)
  }

  const applyUserTemplate = (u: UserTemplateRecord) => {
    setDetailTemplate({
      slug: `user:${u.id}`,
      name: u.name,
      category: u.category,
      width: u.width,
      height: u.height,
      accent: u.accent,
      pages: u.pages,
    })
  }
  void applyTemplate

  const deleteUserTemplate = async (id: string) => {
    const res = await fetch(`/api/templates/user?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (res.ok) setUserTemplates((list) => list.filter((t) => t.id !== id))
  }

  if (detailTemplate && !fillTarget) {
    return (
      <NaixteTemplateDetail
        template={detailTemplate}
        onBack={() => setDetailTemplate(null)}
        onSmartFill={(t, mode, pageIndex) => use(t, mode, pageIndex)}
      />
    )
  }

  return (
    <div className="flex flex-col h-full bg-[#16181D] text-[#EDEEF2]">
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.07] shrink-0">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm">Design</h3>
          <span className="flex items-center gap-1 text-[10px] font-bold text-[#00E5A0] bg-[#00E5A0]/10 border border-[#00E5A0]/25 rounded-full px-2 py-0.5">
            <BadgeCheck size={11} /> {TEMPLATES.length} free
          </span>
        </div>

        {/* Canva-style Templates | Styles top tab switcher */}
        <div className="mt-2.5 grid grid-cols-2 gap-1 rounded-lg bg-white/[0.05] p-0.5 border border-white/[0.07]">
          <button
            onClick={() => setPanelTab('templates')}
            className={cn(
              'h-7 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer',
              panelTab === 'templates' ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white'
            )}
          >
            Templates ({list.length})
          </button>
          <button
            onClick={() => setPanelTab('styles')}
            className={cn(
              'h-7 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1',
              panelTab === 'styles' ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white'
            )}
          >
            <Palette size={12} /> Styles ({CURATED_STYLE_PACKS.length})
          </button>
        </div>

        {panelTab === 'templates' ? (
          <>
            <div className="flex items-center gap-2 h-9 rounded-lg bg-white/[0.06] border border-white/10 px-2.5 mt-2.5">
              <Search size={13} className="text-white/40 shrink-0" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="bg-transparent outline-none text-[12px] text-white w-full placeholder:text-white/35"
                placeholder="Search carousel, BOD, 16:9, A4, invoice..."
                aria-label="Search templates"
              />
              {query && (
                <button onClick={() => setQuery('')} aria-label="Clear search" className="text-white/40 hover:text-white">
                  <X size={12} />
                </button>
              )}
            </div>
            {/* Category chips */}
            <div className="cv-tabscroll -mx-4 mt-2.5 flex gap-1.5 overflow-x-auto px-4">
              {[{ id: 'all', label: 'All' }, ...TEMPLATE_CATEGORIES.map((c) => ({ id: c.id, label: c.label }))].map((c) => (
                <button
                  key={c.id}
                  onClick={() => setCategory(c.id)}
                  className={cn(
                    'shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium border transition-colors cursor-pointer',
                    category === c.id ? 'bg-[#7630D7] text-white border-transparent' : 'border-white/12 text-white/60 hover:border-white/30 hover:text-white'
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
            {/* Aspect-ratio & format filter chips */}
            <div className="cv-tabscroll -mx-4 mt-2 flex gap-1 overflow-x-auto px-4">
              {FORMAT_CHIPS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFormat(f.id)}
                  className={cn(
                    'shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-[10.5px] font-semibold border transition-colors cursor-pointer',
                    format === f.id ? 'bg-[#02C0CC]/20 text-[#67E8F9] border-[#02C0CC]/50' : 'border-white/10 text-white/50 hover:text-white'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
            {/* Quick facet pills: Multi-page, Smart fields, Originals vs All Variants */}
            <div className="mt-2 flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setMultiPageOnly((v) => !v)}
                className={cn(
                  'rounded-md px-2 py-0.5 text-[10px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1',
                  multiPageOnly ? 'bg-[#7630D7]/25 border-[#7630D7] text-purple-200' : 'border-white/10 text-white/50 hover:text-white'
                )}
              >
                <Layers size={10} /> Multi-page
              </button>
              <button
                onClick={() => setSmartOnly((v) => !v)}
                className={cn(
                  'rounded-md px-2 py-0.5 text-[10px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1',
                  smartOnly ? 'bg-[#02C0CC]/20 border-[#02C0CC]/50 text-[#67E8F9]' : 'border-white/10 text-white/50 hover:text-white'
                )}
              >
                <Braces size={10} /> Smart fields
              </button>
              <button
                onClick={() => setShowVariants((v) => !v)}
                className={cn(
                  'ml-auto rounded-md px-2 py-0.5 text-[10px] font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1',
                  showVariants ? 'bg-amber-500/20 border-amber-400/50 text-amber-200' : 'border-white/10 text-white/50 hover:text-white'
                )}
                title="Show computed Aurora colourway and Ink typography variants"
              >
                <SlidersHorizontal size={10} /> {showVariants ? `All ${TEMPLATES.length}` : 'Originals'}
              </button>
            </div>
          </>
        ) : (
          <div className="mt-2.5 grid grid-cols-3 gap-1">
            {(
              [
                { id: 'all', label: 'Combos' },
                { id: 'colors', label: 'Palettes' },
                { id: 'fonts', label: 'Font sets' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                onClick={() => setStyleTab(t.id)}
                className={cn(
                  'h-7 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer',
                  styleTab === t.id ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white' : 'border-white/10 text-white/55 hover:text-white'
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {panelTab === 'styles' ? (
        <div className="flex-1 overflow-y-auto cv-scroll-dark p-4 space-y-3">
          <div className="flex items-center justify-between text-[11px] text-white/50">
            <span>{styleTab === 'fonts' ? 'Click any pairing to update typography' : 'Click a style; click again to shuffle'}</span>
            {activeStyle && pages.length > 1 && (
              <button
                disabled={readOnly}
                onClick={() => {
                  const pack = CURATED_STYLE_PACKS.find((p) => p.id === activeStyle.id)
                  if (pack) handleStylePick(pack, styleTab, 'deck')
                }}
                className="text-[#67E8F9] hover:text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <Layers size={11} /> All {pages.length} slides
              </button>
            )}
          </div>

          {styleTab === 'fonts' ? (
            <div className="space-y-2">
              {CURATED_FONT_SETS.map((fs) => {
                const synthPack: CuratedStylePack = {
                  ...CURATED_STYLE_PACKS[0],
                  id: `font:${fs.id}`,
                  name: fs.name,
                  headingFont: fs.headingFont,
                  bodyFont: fs.bodyFont,
                }
                const isSelected = activeStyle?.id === synthPack.id
                return (
                  <button
                    key={fs.id}
                    disabled={readOnly}
                    onClick={() => handleStylePick(synthPack, 'fonts', 'page')}
                    className={cn(
                      'w-full rounded-xl border p-3 text-left transition-all cursor-pointer disabled:opacity-40',
                      isSelected ? 'border-[#02C0CC] bg-[#02C0CC]/10' : 'border-white/10 bg-white/[0.03] hover:border-[#7630D7]'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-[#02C0CC]">{fs.mood}</span>
                      <Type size={12} className="text-white/40" />
                    </div>
                    <div className="mt-1 text-[16px] font-bold text-white leading-tight" style={{ fontFamily: fs.headingFont }}>
                      {fs.name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-white/60" style={{ fontFamily: fs.bodyFont }}>
                      {fs.headingFont} + {fs.bodyFont}
                    </div>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {CURATED_STYLE_PACKS.map((pack) => {
                const isSelected = activeStyle?.id === pack.id
                return (
                  <button
                    key={pack.id}
                    disabled={readOnly}
                    onClick={() => handleStylePick(pack, styleTab, 'page')}
                    className={cn(
                      'rounded-xl border p-2 text-left transition-all cursor-pointer disabled:opacity-40',
                      isSelected ? 'border-[#02C0CC] bg-[#02C0CC]/10' : 'border-white/10 bg-white/[0.03] hover:border-[#7630D7]'
                    )}
                  >
                    {styleTab === 'all' && (
                      <div className="rounded-lg p-2 mb-2 border border-white/10" style={{ background: pack.background }}>
                        <div className="text-[13px] font-bold truncate leading-tight" style={{ color: pack.ink, fontFamily: pack.headingFont }}>
                          Aa {pack.name.split(' ')[0]}
                        </div>
                        <div className="text-[10px] truncate mt-0.5" style={{ color: pack.accent, fontFamily: pack.bodyFont }}>
                          {pack.mood} style
                        </div>
                      </div>
                    )}
                    <div className="flex h-6 w-full overflow-hidden rounded-md border border-white/10">
                      {[pack.background, pack.surface, pack.accent, pack.accent2, pack.ink].map((c, idx) => (
                        <span key={idx} className="flex-1 h-full" style={{ background: c }} />
                      ))}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-1">
                      <span className="text-[11px] font-semibold text-white/90 truncate">{pack.name}</span>
                      {isSelected && <Shuffle size={10} className="text-[#02C0CC] shrink-0" />}
                    </div>
                    <div className="text-[9.5px] text-white/45 truncate">
                      {styleTab === 'colors' ? pack.mood : `${pack.headingFont} · ${pack.bodyFont}`}
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          {activeStyle && pages.length > 1 && (
            <button
              disabled={readOnly}
              onClick={() => {
                const pack = CURATED_STYLE_PACKS.find((p) => p.id === activeStyle.id)
                if (pack) handleStylePick(pack, styleTab, 'deck')
              }}
              className="w-full h-9 rounded-xl border border-[#02C0CC]/35 bg-[#02C0CC]/10 hover:bg-[#02C0CC]/20 text-[#67E8F9] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
            >
              <Layers size={13} /> Apply style to all {pages.length} slides
            </button>
          )}
        </div>
      ) : (
      <div className="flex-1 overflow-y-auto cv-scroll-dark p-4">
        {loading ? (
          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="cv-skeleton aspect-[4/5] w-full" />
            ))}
          </div>
        ) : (
          <>
            {/* NAIXTE Library: PPTX imports & AI-saved DB templates */}
            <NaixteDbTemplatesSection
              query={query}
              onOpenDetail={(t) => setDetailTemplate(t)}
              onSafeAppend={(t) => use(t, 'append_all')}
            />
            {/* v0.17 (Wave 2): user-saved templates first */}
            {userTemplates.length > 0 && (
              <>
                <SectionLabel icon={<BookMarked size={11} />}>Your templates</SectionLabel>
                <div className="grid grid-cols-2 gap-3 mb-5">
                  {userTemplates.map((u) => (
                    <div
                      key={u.id}
                      className="group relative text-left rounded-lg overflow-hidden border border-white/10 hover:border-[#7630D7] transition-all"
                      aria-label={`Your template ${u.name}`}
                    >
                      <button className="block w-full" onClick={() => applyUserTemplate(u)} aria-label={`Apply ${u.name}`}>
                        <div className="bg-[#0F1015]" style={{ aspectRatio: `${u.width} / ${u.height}` }}>
                          <LazyPreview page={u.pages[0]} width={u.width} height={u.height} />
                        </div>
                      </button>
                      <div className="px-2 py-1.5 text-[11px] font-medium truncate bg-[#16181D] text-white/80 flex items-center justify-between">
                        <span className="truncate">{u.name}</span>
                        <button
                          onClick={() => void deleteUserTemplate(u.id)}
                          className="opacity-0 group-hover:opacity-100 text-white/40 hover:text-red-400 shrink-0"
                          aria-label={`Delete template ${u.name}`}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
            {hasPremiumSection ? (
              <>
            <SectionLabel icon={<Sparkles size={11} />}>Recommended for you</SectionLabel>
            <div className="grid grid-cols-2 gap-3 mb-5">
              {recommended.map((t) => (
                <TemplateCard key={t.slug} t={t} onApply={() => use(t, 'append_all')} onPreview={() => setDetailTemplate(t)} />
              ))}
            </div>
            {premiumList.length > 0 && (
              <>
                <SectionLabel icon={<Gem size={11} />}>
                  Premium collection <span className="text-[#00E5A0] normal-case font-semibold tracking-normal">· free forever</span>
                </SectionLabel>
                <div className="grid grid-cols-2 gap-3 mb-5">
                  {premiumList.map((t) => (
                    <TemplateCard key={t.slug} t={t} onApply={() => use(t, 'append_all')} onPreview={() => setDetailTemplate(t)} />
                  ))}
                </div>
              </>
            )}
            <SectionLabel icon={<Clock size={11} />}>All templates</SectionLabel>
            <div className="grid grid-cols-2 gap-3">
              {list.filter((t) => !t.badge).slice(4).map((t) => (
                <TemplateCard key={t.slug} t={t} onApply={() => use(t, 'append_all')} onPreview={() => setDetailTemplate(t)} />
              ))}
            </div>
          </>
        ) : list.length ? (
          <div className="grid grid-cols-2 gap-3">
            {list.map((t) => (
              <TemplateCard key={t.slug} t={t} onApply={() => use(t, 'append_all')} onPreview={() => setDetailTemplate(t)} />
            ))}
          </div>
        ) : (
          <EmptyState label={`No templates match “${query}”`} />
        )}
          </>
        )}
      </div>
      )}

      {/* v0.17 (Wave 2): smart-template fill dialog */}
      {fillTarget && fillTarget.fields && (
        <>
          <div className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-[2px]" onClick={() => setFillTarget(null)} />
          <div className="fixed z-[76] left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(440px,92vw)] max-h-[86vh] overflow-y-auto cv-scroll rounded-2xl bg-[#16181D] border border-white/12 shadow-2xl p-4">
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-bold text-white truncate">{fillTarget.name}</span>
              <button className="text-white/60 hover:text-white" onClick={() => setFillTarget(null)} aria-label="Close fill dialog">
                <X size={16} />
              </button>
            </div>
            <p className="text-[11px] text-white/50 mb-3">Fill in the fields — they flow into the design's marked slots.</p>
            <div className="space-y-3">
              {fillTarget.fields.map((f) => (
                <div key={f.key}>
                  <label className="text-[11px] font-semibold text-white/60" htmlFor={`fill-${f.key}`}>{f.label}</label>
                  <input
                    id={`fill-${f.key}`}
                    value={fillValues[f.key] ?? ''}
                    onChange={(e) => setFillValues((v) => ({ ...v, [f.key]: e.target.value }))}
                    maxLength={200}
                    className="mt-1 w-full h-10 rounded-xl bg-white/[0.06] border border-white/10 px-3 text-[13px] text-white outline-none focus:border-[#7630D7] placeholder:text-white/30"
                    placeholder={f.example}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between mt-4">
              <span className="text-[10px] text-white/35">Tip: fill with CSV in bulk from the dashboard</span>
              <button className="btn-cv h-9 px-4 text-[13px] flex items-center gap-1.5" onClick={applyFilled}>
                <Check size={14} /> Use this template
              </button>
            </div>
          </div>
        </>
      )}

      {/* full-size preview modal */}
      {preview && (
        <>
          <div className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-[2px]" onClick={() => setPreview(null)} />
          <div className="fixed z-[76] left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(520px,92vw)] rounded-2xl bg-[#16181D] border border-white/12 shadow-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white truncate">{preview.name}</span>
                {preview.badge === 'premium' && (
                  <span className="flex items-center gap-1 text-[10px] font-bold text-[#F5C518] bg-[#F5C518]/10 border border-[#F5C518]/25 rounded-full px-2 py-0.5 shrink-0">
                    <Gem size={10} /> Premium · Free
                  </span>
                )}
                {preview.fields?.length ? (
                  <span className="flex items-center gap-1 text-[10px] font-bold text-[#02C0CC] bg-[#02C0CC]/10 border border-[#02C0CC]/25 rounded-full px-2 py-0.5 shrink-0">
                    <Braces size={10} /> {preview.fields.length} fields
                  </span>
                ) : null}
              </div>
              <button className="text-white/60 hover:text-white" onClick={() => setPreview(null)} aria-label="Close preview">
                <X size={16} />
              </button>
            </div>
            <div className="rounded-xl overflow-hidden border border-white/10 bg-[#0F1015]" style={{ aspectRatio: `${preview.width} / ${preview.height}` }}>
              <DesignPreview page={preview.pages[0]} width={preview.width} height={preview.height} />
            </div>
            <div className="flex items-center justify-between mt-3">
              <span className="text-[11px] text-white/50">
                {preview.width} × {preview.height} px · {preview.pages.length} page{preview.pages.length > 1 ? 's' : ''}
                {designHasContent && ' · replaces current pages'}
              </span>
              <button className="btn-cv h-9 px-4 text-[13px] flex items-center gap-1.5" onClick={() => use(preview)}>
                <Check size={14} /> Use this template
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

/**
 * v0.7 rendering performance: preview thumbnails mount their Konva stage only
 * when scrolled near the viewport (IntersectionObserver). With a 60+ template
 * library this keeps the panel scroll buttery and the DOM light — only the
 * visible cards pay the canvas cost.
 */
const LazyPreview = memo(function LazyPreview({ page, width, height }: { page: import('@/lib/types').PageData; width: number; height: number }) {
  const ref = useRef<HTMLDivElement>(null)
  // environments without IntersectionObserver (old browsers, tests) render eagerly
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined')

  // v0.17 (Wave 2): cards use their own typefaces — load them on demand
  // so thumbnails render true to the design (not in fallback serif)
  useEffect(() => {
    if (visible) ensureDocumentFonts([page])
  }, [visible, page])

  useEffect(() => {
    const el = ref.current
    if (!el || visible) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true)
          io.disconnect()
        }
      },
      { rootMargin: '300px 0px' }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [visible])

  return (
    <div ref={ref} className="w-full h-full">
      {visible ? <DesignPreview page={page} width={width} height={height} /> : null}
    </div>
  )
})

const TemplateCard = memo(function TemplateCard({ t, onPreview }: { t: TemplateDef; onApply: () => void; onPreview: () => void }) {
  return (
    <div
      className="group relative text-left rounded-lg overflow-hidden border border-white/10 hover:border-[#7630D7] transition-all"
      aria-label={`Template ${t.name}`}
    >
      <button className="block w-full cursor-pointer" onClick={onPreview} aria-label={`Gunakan template ${t.name}`}>
        <div className="bg-[#0F1015]" style={{ aspectRatio: `${t.width} / ${t.height}` }}>
          <LazyPreview page={t.pages[0]} width={t.width} height={t.height} />
        </div>
      </button>
      {/* v0.7: premium quality badge — a label, never a paywall */}
      {t.badge === 'premium' && (
        <span className="absolute top-1.5 left-1.5 flex items-center gap-1 text-[9px] font-bold text-[#F5C518] bg-black/70 backdrop-blur-sm border border-[#F5C518]/30 rounded-full px-1.5 py-0.5 pointer-events-none">
          <Gem size={9} /> PREMIUM
        </span>
      )}
      {t.pages.length > 1 && (
        <span className="absolute bottom-8 left-1.5 rounded-md bg-black/75 backdrop-blur-sm px-1.5 py-0.5 text-[9px] font-bold text-white pointer-events-none">
          1 of {t.pages.length}
        </span>
      )}
      <div className="px-2 py-1.5 text-[11px] font-medium truncate bg-[#16181D] text-white/80 flex items-center justify-between">
        <span className="truncate">{t.name}</span>
      </div>
    </div>
  )
})

function SectionLabel({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <h4 className="flex items-center gap-1.5 text-[11px] font-bold text-white/45 uppercase tracking-wide mb-2.5">
      {icon} {children}
    </h4>
  )
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center py-10 text-white/35">
      <Search size={26} strokeWidth={1.4} />
      <p className="text-xs mt-2.5 text-center">{label}</p>
      <p className="text-[11px] mt-1 text-white/25">Try “instagram”, “poster” or “logo”</p>
    </div>
  )
}
