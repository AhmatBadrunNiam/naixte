'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, ShieldCheck, Wand2, X } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'
import type { AnyElement } from '@/lib/types'

interface QaIssue {
  kind: 'overlap' | 'text_overflow' | 'off_canvas' | 'tiny_font' | 'crowded'
  severity: 'error' | 'warning'
  elementId: string
  otherElementId?: string
  message: string
  suggestion: string
}

interface QaReport {
  slide: number
  score: number
  status: 'clean' | 'warnings' | 'needs_fix'
  issues: QaIssue[]
}

/**
 * Mounted in TopBar (1-line upstream-safe hook):
 * Gives human users 1-click access to NAIXTE's deterministic Layout QA Inspector
 * (score 0–100, clickable issue jump-to-element, and 1-click Auto-Fix with single-step Ctrl+Z undo).
 */
export function NaixteLayoutQaButton() {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [fixing, setFixing] = useState(false)
  const [reportState, setReportState] = useState<{
    designId: string | null
    pageId: string | undefined
    report: QaReport
  } | null>(null)
  const [anchorPos, setAnchorPos] = useState<{ top: number; right: number }>({ top: 56, right: 16 })
  const btnRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)

  const designId = useEditorStore((s) => s.designId)
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const width = useEditorStore((s) => s.width)
  const height = useEditorStore((s) => s.height)
  const readOnly = useEditorStore((s) => s.readOnly)
  const editingMode = useEditorStore((s) => s.editingMode)
  const setSelection = useEditorStore((s) => s.setSelection)
  const applyLayoutAutoFix = useEditorStore((s) => s.applyLayoutAutoFix)

  const activePage = pages[currentPage]
  const canAutoFix = !readOnly && editingMode === 'editing' && !activePage?.locked
  const report =
    reportState && reportState.designId === designId && reportState.pageId === activePage?.id
      ? reportState.report
      : null

  const updateAnchor = useCallback(() => {
    const rect = btnRef.current?.getBoundingClientRect()
    if (!rect || typeof window === 'undefined') return
    setAnchorPos({
      top: Math.round(rect.bottom + 8),
      right: Math.max(12, Math.round(window.innerWidth - rect.right)),
    })
  }, [])

  const runInspect = useCallback(async () => {
    const page = pages[currentPage]
    if (!page) return
    setLoading(true)
    try {
      const res = await fetch('/api/naixte/pro-tools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'inspect_layout',
          page,
          width,
          height,
          slideNumber: currentPage + 1,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      if (data.report) setReportState({ designId, pageId: page.id, report: data.report as QaReport })
    } catch (err) {
      toast({
        title: 'Gagal cek layout',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }, [designId, pages, currentPage, width, height])

  // Re-scan automatically when switching slides while the QA inspector is open
  useEffect(() => {
    if (!open) return
    const timer = window.setTimeout(() => {
      void runInspect()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [open, currentPage, designId, runInspect])

  // Click-outside, Escape, and viewport resize anchoring for portal popover
  useEffect(() => {
    if (!open) return
    updateAnchor()
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node | null
      if (btnRef.current?.contains(t) || popoverRef.current?.contains(t)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', updateAnchor)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', updateAnchor)
    }
  }, [open, updateAnchor])

  const handleToggle = () => {
    const next = !open
    if (next) updateAnchor()
    setOpen(next)
    if (next) void runInspect()
  }

  const handleAutoFix = async () => {
    const page = pages[currentPage]
    if (!page || !canAutoFix) return
    setFixing(true)
    try {
      const res = await fetch('/api/naixte/pro-tools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'auto_fix_layout',
          page,
          width,
          height,
          slideNumber: currentPage + 1,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)

      const fixedEls = Array.isArray(data.elements) ? (data.elements as AnyElement[]) : []
      const keepIds = new Set(fixedEls.map((e) => e.id))
      const removedIds = page.elements.filter((e) => !keepIds.has(e.id)).map((e) => e.id)
      const patches: Array<{ id: string; patch: Partial<Record<string, unknown>> }> = []
      for (const nextEl of fixedEls) {
        const orig = page.elements.find((e) => e.id === nextEl.id)
        if (!orig) continue
        const patch: Record<string, unknown> = {}
        if (orig.x !== nextEl.x) patch.x = nextEl.x
        if (orig.y !== nextEl.y) patch.y = nextEl.y
        if (orig.width !== nextEl.width) patch.width = nextEl.width
        if (orig.height !== nextEl.height) patch.height = nextEl.height
        if (orig.type === 'text' && nextEl.type === 'text') {
          if (orig.fontSize !== nextEl.fontSize) patch.fontSize = nextEl.fontSize
          if (orig.autoFit !== nextEl.autoFit) patch.autoFit = nextEl.autoFit
          if (orig.fill !== nextEl.fill) patch.fill = nextEl.fill
          if (JSON.stringify(orig.spans ?? null) !== JSON.stringify(nextEl.spans ?? null)) {
            patch.spans = nextEl.spans
          }
        }
        if ((orig.type === 'rect' || orig.type === 'ellipse') && orig.type === nextEl.type) {
          if (orig.fill !== nextEl.fill) patch.fill = nextEl.fill
          if (orig.stroke !== nextEl.stroke) patch.stroke = nextEl.stroke
          if (orig.strokeWidth !== nextEl.strokeWidth) patch.strokeWidth = nextEl.strokeWidth
          if (orig.cornerRadius !== nextEl.cornerRadius) patch.cornerRadius = nextEl.cornerRadius
        }
        if (Object.keys(patch).length > 0) {
          patches.push({ id: nextEl.id, patch })
        }
      }
      // Single atomic undo step so Ctrl+Z reverts the entire Auto-Fix at once!
      const applied = applyLayoutAutoFix(currentPage, removedIds, patches)
      if (data.report) setReportState({ designId, pageId: page.id, report: data.report as QaReport })
      toast({
        title: applied > 0 ? `${applied} elemen diperbaiki otomatis` : 'Slide sudah rapi',
        description: applied > 0 ? 'Tekan Ctrl+Z kapan saja jika ingin membatalkan.' : 'Tidak ada elemen yang perlu digeser.',
      })
    } catch (err) {
      toast({
        title: 'Gagal Auto-Fix',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'destructive',
      })
    } finally {
      setFixing(false)
    }
  }

  const badgeTone =
    !report
      ? 'text-white/95 hover:bg-white/15'
      : report.score >= 90
        ? 'bg-emerald-500/25 text-emerald-100 hover:bg-emerald-500/35 ring-1 ring-emerald-300/40'
        : report.score >= 70
          ? 'bg-amber-500/25 text-amber-100 hover:bg-amber-500/35 ring-1 ring-amber-300/40'
          : 'bg-rose-500/30 text-rose-100 hover:bg-rose-500/40 ring-1 ring-rose-300/40'

  return (
    <div className="relative shrink-0">
      <button
        ref={btnRef}
        type="button"
        onClick={handleToggle}
        data-testid="naixte-layout-qa-btn"
        className={cn(
          'h-9 px-2.5 rounded-lg transition-colors text-xs font-semibold hidden md:flex items-center gap-1.5 select-none whitespace-nowrap',
          badgeTone
        )}
        title="Cek Layout & Auto-Fix (NAIXTE QA)"
        aria-label="Cek Layout QA"
        aria-expanded={open}
      >
        {loading ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
        <span>{report ? `QA ${report.score}` : 'Cek Layout'}</span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            style={{ top: anchorPos.top, right: anchorPos.right }}
            className="fixed w-[360px] max-w-[calc(100vw-24px)] rounded-2xl bg-[#181A22] border border-white/15 text-white shadow-2xl z-[90] overflow-hidden"
            role="dialog"
            aria-label="NAIXTE Layout QA Inspector"
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-white/[0.03]">
              <div className="flex items-center gap-2">
                <ShieldCheck size={16} className="text-cyan-300" />
                <div>
                  <div className="text-xs font-bold">NAIXTE Layout QA — Slide {currentPage + 1}</div>
                  <div className="text-[10px] text-white/55">Deteksi tabrakan, overflow teks, & batas kanvas</div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void runInspect()}
                  disabled={loading}
                  className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10"
                  title="Scan ulang"
                >
                  <RefreshCw size={13} className={cn(loading && 'animate-spin')} />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10"
                  aria-label="Tutup"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            <div className="p-3.5 space-y-3 max-h-[420px] overflow-y-auto cv-scroll-dark">
              {loading && !report ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-white/60">
                  <Loader2 size={15} className="animate-spin" /> Menganalisa tata letak…
                </div>
              ) : report ? (
                <>
                  <div className="flex items-center justify-between p-3 rounded-xl bg-black/25 border border-white/10">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-white/50">Skor Tata Letak</div>
                      <div className="text-2xl font-extrabold leading-tight">
                        {report.score}
                        <span className="text-xs font-normal text-white/45"> / 100</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={fixing || report.issues.length === 0 || !canAutoFix}
                      onClick={() => void handleAutoFix()}
                      title={!canAutoFix ? 'Slide terkunci atau mode lihat saja' : 'Perbaiki otomatis (1 langkah Undo)'}
                      className="px-3 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 hover:brightness-110 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40"
                    >
                      {fixing ? <Loader2 size={13} className="animate-spin" /> : <Wand2 size={13} />}
                      Auto-Fix Slide
                    </button>
                  </div>

                  {report.issues.length === 0 ? (
                    <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-100 text-xs flex items-center gap-2.5">
                      <CheckCircle2 size={18} className="shrink-0 text-emerald-300" />
                      <div>
                        <div className="font-semibold">Layout bersih 100%!</div>
                        <div className="text-[11px] text-emerald-200/75">Tidak ada teks terpotong, keluar kanvas, atau tabrakan.</div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {report.issues.map((iss, idx) => (
                        <button
                          key={`${iss.elementId}-${idx}`}
                          type="button"
                          onClick={() => {
                            setSelection([iss.elementId])
                          }}
                          className="w-full text-left p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 transition-colors space-y-1"
                        >
                          <div className="flex items-center gap-1.5">
                            <AlertTriangle
                              size={13}
                              className={iss.severity === 'error' ? 'text-rose-400 shrink-0' : 'text-amber-400 shrink-0'}
                            />
                            <span className="text-[10px] font-bold uppercase tracking-wider text-white/75">
                              {iss.kind.replace('_', ' ')}
                            </span>
                            <span className="ml-auto text-[10px] text-cyan-300">Klik untuk pilih</span>
                          </div>
                          <p className="text-[11px] text-white/90 leading-snug">{iss.message}</p>
                          <p className="text-[10px] text-white/55 leading-snug">{iss.suggestion}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
