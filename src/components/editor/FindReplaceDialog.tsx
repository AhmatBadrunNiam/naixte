'use client'

import { useMemo, useState } from 'react'
import { Search, Replace, ChevronUp, ChevronDown, X, CaseSensitive, WholeWord } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { findTextInPages } from '@/lib/canva-power-ops'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

/** Canva-style floating Find & Replace bar (Ctrl+F) across all slides, shapes, connectors, tables & groups. */
export function FindReplaceDialog() {
  const open = useEditorStore((s) => s.findReplaceOpen)
  const setOpen = useEditorStore((s) => s.setFindReplaceOpen)
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const setCurrentPage = useEditorStore((s) => s.setCurrentPage)
  const setSelection = useEditorStore((s) => s.setSelection)
  const replaceTextMatches = useEditorStore((s) => s.replaceTextMatches)
  const readOnly = useEditorStore((s) => s.readOnly)

  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [scope, setScope] = useState<'all' | 'page'>('all')
  const [hitIdx, setHitIdx] = useState(0)

  const hits = useMemo(() => {
    if (!open || !query) return []
    return findTextInPages(pages, query, {
      caseSensitive,
      wholeWord,
      ...(scope === 'page' ? { pageIndices: [currentPage] } : {}),
    })
  }, [open, pages, query, caseSensitive, wholeWord, scope, currentPage])

  if (!open) return null

  const safeIdx = hits.length > 0 ? ((hitIdx % hits.length) + hits.length) % hits.length : 0
  const activeHit = hits[safeIdx] ?? null
  const totalOccurrences = hits.reduce((s, h) => s + h.count, 0)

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
    if (readOnly || !activeHit || !query) return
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
      // Advance past self-containing replacements (e.g. "foo" -> "foobar")
      if (hits.length > 1) setHitIdx((i) => i + 1)
    }
  }

  const handleReplaceAll = () => {
    if (readOnly || !query || hits.length === 0) return
    const unlockedIndices = pages
      .map((p, idx) => (!p.locked && (scope === 'all' || idx === currentPage) ? idx : -1))
      .filter((idx) => idx >= 0)
    if (!unlockedIndices.length) return
    const count = replaceTextMatches(query, replacement, {
      caseSensitive,
      wholeWord,
      pageIndices: unlockedIndices,
    })
    if (count > 0) {
      toast({ title: `Replaced ${count} match${count > 1 ? 'es' : ''}${scope === 'all' ? ' across deck' : ' on this slide'}` })
    }
  }

  return (
    <div
      data-testid="find-replace-dialog"
      className="fixed top-16 right-4 z-50 w-[340px] rounded-2xl border border-white/15 bg-[#1B1D24]/98 p-3.5 text-white shadow-[0_14px_40px_rgba(0,0,0,0.55)] backdrop-blur-md"
      role="dialog"
      aria-label="Find and replace text"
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
          disabled={readOnly || !activeHit}
          className="flex-1 h-8 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/12 text-xs font-semibold text-white disabled:opacity-35 flex items-center justify-center gap-1.5 transition-colors"
        >
          <Replace size={12} /> Replace
        </button>
        <button
          type="button"
          onClick={handleReplaceAll}
          disabled={readOnly || hits.length === 0}
          className="flex-1 h-8 rounded-lg bg-[#7630D7] hover:bg-[#8B5CF6] text-xs font-semibold text-white disabled:opacity-35 transition-colors"
        >
          Replace all ({totalOccurrences})
        </button>
      </div>
    </div>
  )
}
