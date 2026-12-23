'use client'

import { useMemo, useState } from 'react'
import {
  Search,
  Replace,
  ChevronUp,
  ChevronDown,
  X,
  CaseSensitive,
  WholeWord,
  Palette,
  Type,
  ArrowRight,
} from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import {
  buildFindRegex,
  extractDocumentColors,
  extractDocumentFonts,
  findTextInPages,
  normalizeHexColor,
} from '@/lib/canva-power-ops'
import { FONTS, SOLID_SWATCHES } from '@/lib/editor-utils'
import { ensureFontLoaded } from '@/lib/fonts/loader'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

type StudioTab = 'text' | 'colors' | 'fonts'

/** Canva-style floating Find & Replace Studio (Ctrl+F): Text, Colors, and Fonts across the deck. */
export function FindReplaceDialog() {
  const open = useEditorStore((s) => s.findReplaceOpen)
  const setOpen = useEditorStore((s) => s.setFindReplaceOpen)
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const setCurrentPage = useEditorStore((s) => s.setCurrentPage)
  const setSelection = useEditorStore((s) => s.setSelection)
  const replaceTextMatches = useEditorStore((s) => s.replaceTextMatches)
  const replaceColorEverywhere = useEditorStore((s) => s.replaceColorEverywhere)
  const replaceFontEverywhere = useEditorStore((s) => s.replaceFontEverywhere)
  const readOnly = useEditorStore((s) => s.readOnly)
  const editingMode = useEditorStore((s) => s.editingMode)

  const [tab, setTab] = useState<StudioTab>('text')
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [scope, setScope] = useState<'all' | 'page'>('all')
  const [hitIdx, setHitIdx] = useState(0)

  // Colors tab state
  const [fromColor, setFromColor] = useState<string>('')
  const [toColor, setToColor] = useState<string>('#7630D7')

  // Fonts tab state
  const [fromFont, setFromFont] = useState<string>('')
  const [toFont, setToFont] = useState<string>('Inter')
  const [fontFilter, setFontFilter] = useState<string>('')

  const isLockedMode = readOnly || editingMode === 'viewing'

  const hits = useMemo(() => {
    if (!open || tab !== 'text' || !query) return []
    return findTextInPages(pages, query, {
      caseSensitive,
      wholeWord,
      ...(scope === 'page' ? { pageIndices: [currentPage] } : {}),
    })
  }, [open, tab, pages, query, caseSensitive, wholeWord, scope, currentPage])

  const scopedPages = useMemo(
    () => (scope === 'page' && pages[currentPage] ? [pages[currentPage]] : pages),
    [scope, pages, currentPage]
  )

  const docColors = useMemo(
    () => (open && tab === 'colors' ? extractDocumentColors(scopedPages) : []),
    [open, tab, scopedPages]
  )

  const docFonts = useMemo(
    () => (open && tab === 'fonts' ? extractDocumentFonts(scopedPages) : []),
    [open, tab, scopedPages]
  )

  const filteredFonts = useMemo(() => {
    const q = fontFilter.trim().toLowerCase()
    if (!q) return FONTS.slice(0, 60)
    return FONTS.filter((f) => f.label.toLowerCase().includes(q)).slice(0, 60)
  }, [fontFilter])

  if (!open) return null

  const safeIdx = hits.length > 0 ? ((hitIdx % hits.length) + hits.length) % hits.length : 0
  const activeHit = hits[safeIdx] ?? null
  const totalOccurrences = hits.reduce((s, h) => s + h.count, 0)

  const activeFromColor =
    fromColor && docColors.some((c) => c.color === fromColor) ? fromColor : (docColors[0]?.color ?? '')
  const activeFromFont =
    fromFont && docFonts.some((f) => f.family === fromFont) ? fromFont : (docFonts[0]?.family ?? '')

  const jumpTo = (idx: number) => {
    if (!hits.length) return
    const next = ((idx % hits.length) + hits.length) % hits.length
    setHitIdx(next)
    const h = hits[next]
    if (h) {
      if (h.pageIndex !== currentPage) setCurrentPage(h.pageIndex)
      setSelection([h.parentGroupId ?? h.elementId])
    }
  }

  const handleReplaceOne = () => {
    if (isLockedMode || !activeHit || !query) return
    if (pages[activeHit.pageIndex]?.locked) {
      toast({ title: `Slide ${activeHit.pageIndex + 1} is locked` })
      return
    }
    const count = replaceTextMatches(query, replacement, {
      caseSensitive,
      wholeWord,
      pageIndices: [activeHit.pageIndex],
      targetElementId: activeHit.elementId,
      ...(activeHit.cellIndex !== undefined ? { targetCellIndex: activeHit.cellIndex } : {}),
    })
    if (count > 0) {
      toast({ title: `Replaced ${count} match${count > 1 ? 'es' : ''} on Slide ${activeHit.pageIndex + 1}` })
      const rx = buildFindRegex(query, { caseSensitive, wholeWord })
      const selfContained = Boolean(rx && replacement && rx.test(replacement))
      if (selfContained) {
        if (hits.length > 1) setHitIdx((safeIdx + 1) % hits.length)
      } else {
        const remaining = Math.max(0, hits.length - 1)
        setHitIdx(remaining > 0 ? Math.min(safeIdx, remaining - 1) : 0)
      }
    } else {
      toast({ title: 'No unlocked matches to replace', description: 'Element or slide may be locked.' })
    }
  }

  const handleReplaceAll = () => {
    if (isLockedMode || !query || hits.length === 0) return
    const unlockedIndices = pages
      .map((p, idx) => (!p.locked && (scope === 'all' || idx === currentPage) ? idx : -1))
      .filter((idx) => idx >= 0)
    if (!unlockedIndices.length) {
      toast({ title: 'All target slides are locked' })
      return
    }
    const count = replaceTextMatches(query, replacement, {
      caseSensitive,
      wholeWord,
      pageIndices: unlockedIndices,
    })
    if (count > 0) {
      setHitIdx(0)
      toast({ title: `Replaced ${count} match${count > 1 ? 'es' : ''}${scope === 'all' ? ' across deck' : ' on this slide'}` })
    } else {
      toast({ title: 'All matching elements are locked' })
    }
  }

  const handleReplaceColor = () => {
    if (isLockedMode || !activeFromColor) return
    const targetHex = normalizeHexColor(toColor)
    if (!targetHex) {
      toast({ title: 'Enter a valid hex colour (e.g. #7630D7)', variant: 'destructive' })
      return
    }
    if (activeFromColor.toUpperCase() === targetHex.toUpperCase()) {
      toast({ title: 'Source and target colour are identical' })
      return
    }
    const n = replaceColorEverywhere(activeFromColor, targetHex, scope)
    if (n > 0) {
      setFromColor(targetHex)
      toast({
        title: `Replaced ${n} colour${n > 1 ? 's' : ''}`,
        description: `${activeFromColor} → ${targetHex}${scope === 'all' ? ' across deck' : ` on Slide ${currentPage + 1}`}`,
      })
    } else {
      toast({ title: 'No unlocked colour matches found' })
    }
  }

  const handleReplaceFont = () => {
    if (isLockedMode || !activeFromFont || !toFont) return
    if (activeFromFont.toLowerCase() === toFont.toLowerCase()) {
      toast({ title: 'Source and target font are identical' })
      return
    }
    ensureFontLoaded(toFont)
    const n = replaceFontEverywhere(activeFromFont, toFont, scope)
    if (n > 0) {
      setFromFont(toFont)
      toast({
        title: `Updated ${n} text item${n > 1 ? 's' : ''}`,
        description: `${activeFromFont} → ${toFont}${scope === 'all' ? ' across deck' : ` on Slide ${currentPage + 1}`}`,
      })
    } else {
      toast({ title: 'No unlocked font matches found' })
    }
  }

  return (
    <div
      data-testid="find-replace-dialog"
      className="fixed top-16 right-4 z-50 w-[356px] rounded-2xl border border-white/15 bg-[#1B1D24]/98 p-3.5 text-white shadow-[0_14px_40px_rgba(0,0,0,0.55)] backdrop-blur-md"
      role="dialog"
      aria-label="Find and replace studio"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Search size={14} className="text-[#02C0CC]" />
          <span>Find &amp; Replace</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setScope(scope === 'all' ? 'page' : 'all')}
            className="rounded-md bg-white/[0.08] hover:bg-white/15 px-2 py-0.5 text-[10.5px] font-medium text-white/80"
            title="Switch search scope"
          >
            {scope === 'all' ? `Semua (${pages.length} slide)` : `Slide ${currentPage + 1}`}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="h-6 w-6 rounded-md hover:bg-white/10 flex items-center justify-center text-white/60 hover:text-white"
            aria-label="Close find and replace"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* 3-Tab Studio Switcher */}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/[0.06] p-1 mb-3" role="tablist" aria-label="Replace mode">
        {[
          { id: 'text' as const, label: 'Text', icon: Search },
          { id: 'colors' as const, label: 'Colors', icon: Palette },
          { id: 'fonts' as const, label: 'Fonts', icon: Type },
        ].map((t) => {
          const Icon = t.icon
          const active = tab === t.id
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={cn(
                'h-7 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors',
                active ? 'bg-[#7630D7] text-white shadow-sm' : 'text-white/65 hover:text-white hover:bg-white/[0.06]'
              )}
            >
              <Icon size={12} />
              {t.label}
            </button>
          )
        })}
      </div>

      {tab === 'text' && (
        <>
          {/* Find input */}
          <div className="flex items-center gap-1.5 mb-2">
            <div className="relative flex-1">
              <input
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setHitIdx(0)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    jumpTo(e.shiftKey ? safeIdx - 1 : safeIdx + 1)
                  } else if (e.key === 'Escape') {
                    e.preventDefault()
                    setOpen(false)
                  }
                  e.stopPropagation()
                }}
                placeholder="Cari teks…"
                aria-label="Find text"
                className="w-full h-8 rounded-lg bg-white/[0.07] border border-white/15 px-2.5 pr-16 text-xs text-white placeholder:text-white/35 outline-none focus:border-[#02C0CC]"
              />
              {query && (
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium text-white/50 tabular-nums">
                  {hits.length > 0 ? `${safeIdx + 1}/${hits.length}` : '0'}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCaseSensitive((v) => !v)}
              className={cn(
                'h-8 w-7 rounded-lg border flex items-center justify-center transition-colors',
                caseSensitive ? 'border-[#02C0CC] bg-[#02C0CC]/20 text-[#02C0CC]' : 'border-white/10 text-white/55 hover:text-white'
              )}
              title="Case sensitive"
              aria-label="Case sensitive"
            >
              <CaseSensitive size={14} />
            </button>
            <button
              type="button"
              onClick={() => setWholeWord((v) => !v)}
              className={cn(
                'h-8 w-7 rounded-lg border flex items-center justify-center transition-colors',
                wholeWord ? 'border-[#02C0CC] bg-[#02C0CC]/20 text-[#02C0CC]' : 'border-white/10 text-white/55 hover:text-white'
              )}
              title="Whole word"
              aria-label="Whole word"
            >
              <WholeWord size={14} />
            </button>
          </div>

          {/* Replace input */}
          <div className="flex items-center gap-1.5 mb-2.5">
            <input
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleReplaceOne()
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  e.nativeEvent.stopImmediatePropagation()
                  setOpen(false)
                }
                e.stopPropagation()
              }}
              placeholder="Ganti dengan…"
              aria-label="Replace with"
              className="flex-1 h-8 rounded-lg bg-white/[0.07] border border-white/15 px-2.5 text-xs text-white placeholder:text-white/35 outline-none focus:border-[#7630D7]"
            />
            <button
              type="button"
              onClick={() => jumpTo(safeIdx - 1)}
              disabled={hits.length === 0}
              className="h-8 w-7 rounded-lg border border-white/10 flex items-center justify-center text-white/70 hover:bg-white/10 disabled:opacity-35"
              title="Previous match"
              aria-label="Previous match"
            >
              <ChevronUp size={14} />
            </button>
            <button
              type="button"
              onClick={() => jumpTo(safeIdx + 1)}
              disabled={hits.length === 0}
              className="h-8 w-7 rounded-lg border border-white/10 flex items-center justify-center text-white/70 hover:bg-white/10 disabled:opacity-35"
              title="Next match"
              aria-label="Next match"
            >
              <ChevronDown size={14} />
            </button>
          </div>

          {/* Active match preview */}
          {activeHit && (
            <div className="mb-2.5 rounded-lg bg-white/[0.04] border border-white/[0.07] px-2.5 py-1.5 text-[11px] text-white/75 flex items-center justify-between gap-2">
              <span className="truncate">{activeHit.snippet}</span>
              <span className="shrink-0 rounded bg-[#7630D7]/30 px-1.5 py-0.5 text-[10px] font-semibold text-[#E9D5FF]">
                Slide {activeHit.pageIndex + 1}
              </span>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleReplaceOne}
              disabled={isLockedMode || !activeHit}
              className="flex-1 h-8 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/12 text-xs font-semibold text-white disabled:opacity-35 flex items-center justify-center gap-1.5 transition-colors"
            >
              <Replace size={12} /> Replace
            </button>
            <button
              type="button"
              onClick={handleReplaceAll}
              disabled={isLockedMode || hits.length === 0}
              className="flex-1 h-8 rounded-lg bg-[#7630D7] hover:bg-[#8B5CF6] text-xs font-semibold text-white disabled:opacity-35 transition-colors"
            >
              Replace all ({totalOccurrences})
            </button>
          </div>
        </>
      )}

      {tab === 'colors' && (
        <div className="space-y-3">
          <div>
            <div className="text-[11px] font-semibold text-white/65 mb-1.5">
              Document colours ({docColors.length})
            </div>
            {docColors.length === 0 ? (
              <div className="rounded-lg bg-white/[0.04] px-3 py-3 text-[11px] text-white/45 text-center">
                No solid colours found in this design.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5 max-h-[88px] overflow-y-auto cv-scroll-dark">
                {docColors.map(({ color, count }) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setFromColor(color)}
                    title={`${color} (${count}×)`}
                    className={cn(
                      'flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] font-mono transition-colors',
                      activeFromColor === color
                        ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white'
                        : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/10'
                    )}
                  >
                    <span className="h-3.5 w-3.5 rounded-full border border-white/40 shrink-0" style={{ background: color }} />
                    <span>{color}</span>
                    <span className="text-white/45">({count})</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-white/[0.04] border border-white/10 p-2">
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <span
                className="h-6 w-6 rounded-full border border-white/40 shrink-0"
                style={{ background: activeFromColor || '#333333' }}
              />
              <span className="text-[11px] font-mono text-white/80 truncate">{activeFromColor || 'None'}</span>
            </div>
            <ArrowRight size={13} className="text-white/45 shrink-0" />
            <label className="flex items-center gap-1.5 flex-1 min-w-0 cursor-pointer">
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(toColor) ? toColor : '#7630D7'}
                onChange={(e) => setToColor(e.target.value.toUpperCase())}
                className="h-6 w-6 rounded-full border-0 bg-transparent cursor-pointer shrink-0"
                aria-label="Target replacement colour"
              />
              <input
                value={toColor}
                onChange={(e) => setToColor(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setOpen(false)
                  e.stopPropagation()
                }}
                maxLength={7}
                aria-label="Target hex colour"
                className="w-full bg-transparent text-[11px] font-mono text-white outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SOLID_SWATCHES.slice(0, 14).map((sw) => (
              <button
                key={sw}
                type="button"
                onClick={() => setToColor(sw.toUpperCase())}
                className={cn(
                  'h-5 w-5 rounded-full border transition-transform hover:scale-110',
                  toColor.toUpperCase() === sw.toUpperCase() ? 'border-[#02C0CC] ring-2 ring-[#02C0CC]/40' : 'border-white/25'
                )}
                style={{ background: sw }}
                title={sw}
                aria-label={`Select target colour ${sw}`}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={handleReplaceColor}
            disabled={isLockedMode || !activeFromColor}
            className="w-full h-8 rounded-lg bg-[#7630D7] hover:bg-[#8B5CF6] text-xs font-semibold text-white disabled:opacity-35 transition-colors"
          >
            Replace colour {scope === 'all' ? 'across deck' : `on Slide ${currentPage + 1}`}
          </button>
        </div>
      )}

      {tab === 'fonts' && (
        <div className="space-y-3">
          <div>
            <div className="text-[11px] font-semibold text-white/65 mb-1.5">
              Fonts in document ({docFonts.length})
            </div>
            {docFonts.length === 0 ? (
              <div className="rounded-lg bg-white/[0.04] px-3 py-3 text-[11px] text-white/45 text-center">
                No text fonts found in this design.
              </div>
            ) : (
              <div className="space-y-1 max-h-[104px] overflow-y-auto cv-scroll-dark">
                {docFonts.map(({ family, count }) => (
                  <button
                    key={family}
                    type="button"
                    onClick={() => {
                      setFromFont(family)
                      ensureFontLoaded(family)
                    }}
                    className={cn(
                      'w-full flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors',
                      activeFromFont === family
                        ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white'
                        : 'border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/10'
                    )}
                  >
                    <span className="truncate font-medium" style={{ fontFamily: family }}>
                      {family}
                    </span>
                    <span className="text-[10px] text-white/45 tabular-nums shrink-0">{count}×</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-white/65 block">Replace with font</label>
            <input
              value={fontFilter}
              onChange={(e) => setFontFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setOpen(false)
                e.stopPropagation()
              }}
              placeholder="Filter font catalog…"
              aria-label="Filter replacement fonts"
              className="w-full h-7 rounded-lg bg-white/[0.07] border border-white/12 px-2.5 text-[11.5px] text-white placeholder:text-white/35 outline-none focus:border-[#02C0CC]"
            />
            <select
              value={toFont}
              onChange={(e) => {
                setToFont(e.target.value)
                ensureFontLoaded(e.target.value)
              }}
              aria-label="Target replacement font"
              className="w-full h-8 rounded-lg bg-[#111319] border border-white/15 px-2.5 text-xs text-white outline-none focus:border-[#7630D7]"
            >
              {!filteredFonts.some((f) => f.family === toFont) && (
                <option value={toFont}>{toFont}</option>
              )}
              {filteredFonts.map((f) => (
                <option key={f.family} value={f.family}>
                  {f.label} ({f.category})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleReplaceFont}
            disabled={isLockedMode || !activeFromFont}
            className="w-full h-8 rounded-lg bg-[#7630D7] hover:bg-[#8B5CF6] text-xs font-semibold text-white disabled:opacity-35 transition-colors"
          >
            Replace font {scope === 'all' ? 'across deck' : `on Slide ${currentPage + 1}`}
          </button>
        </div>
      )}
    </div>
  )
}
