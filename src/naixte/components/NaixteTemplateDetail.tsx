'use client'

import { ArrowLeft, Check, CopyPlus, Layers, Plus, Replace } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { DesignPreview } from '@/components/design-preview'
import { magicRelayoutPages } from '@/lib/magic'
import type { TemplateDef } from '@/lib/templates'
import { uid, type AnyElement, type PageData } from '@/lib/types'

function cloneWithFreshIds(page: PageData, keepPageId?: string): PageData {
  const copy = JSON.parse(JSON.stringify(page)) as PageData
  copy.id = keepPageId || uid('page')
  copy.elements = (copy.elements ?? []).map((el: AnyElement) => ({
    ...el,
    id: uid(el.type),
  }))
  return copy
}

export function safeInsertTemplatePages(
  template: TemplateDef,
  mode: 'append_all' | 'replace_current' | 'replace_all',
  singlePageIndex?: number
) {
  const store = useEditorStore.getState()
  const activePage = store.pages[store.currentPage]
  const activeIsEmpty = activePage ? activePage.elements.length === 0 : false

  if (mode === 'replace_all') {
    store.applyTemplate(template)
    return
  }

  // the deck keeps its size: fit a differently sized template to it
  if (template.width !== store.width || template.height !== store.height) {
    template = { ...template, pages: magicRelayoutPages(template.pages, template.width, template.height, store.width, store.height) }
  }

  if (typeof singlePageIndex === 'number') {
    const srcPage = template.pages[singlePageIndex] ?? template.pages[0]
    if (!srcPage) return
    if (mode === 'replace_current' || activeIsEmpty) {
      const targetId = activePage?.id || uid('page')
      store.replaceCurrentPage(cloneWithFreshIds(srcPage, targetId))
      return
    }
    store.appendPage(cloneWithFreshIds(srcPage))
    useEditorStore.setState((s) => ({ dirty: true, version: s.version + 1 }))
    return
  }

  // mode === 'append_all': add all template slides without deleting existing work
  const freshPages = template.pages.map((p) => cloneWithFreshIds(p))
  if (store.pages.length === 1 && activeIsEmpty) {
    // Only 1 completely empty page exists — fill it cleanly + append remaining pages
    store.replaceCurrentPage({ ...freshPages[0], id: activePage.id })
    if (freshPages.length > 1) {
      store.appendPages(freshPages.slice(1))
      useEditorStore.setState((s) => ({ dirty: true, version: s.version + 1 }))
    }
    return
  }

  store.appendPages(freshPages)
  useEditorStore.setState((s) => ({ dirty: true, version: s.version + 1 }))
}

interface NaixteTemplateDetailProps {
  template: TemplateDef
  onBack: () => void
  onSmartFill?: (template: TemplateDef, mode: 'append_all' | 'replace_current' | 'replace_all', pageIndex?: number) => void
}

/**
 * Canva-style multi-page Template Detail View inside the Templates panel.
 * Protects existing slides: adding a template slide NEVER wipes out existing slides
 * unless the user explicitly clicks "Ganti Semua Slide".
 */
export function NaixteTemplateDetail({ template, onBack, onSmartFill }: NaixteTemplateDetailProps) {
  const existingCount = useEditorStore((s) => s.pages.length)
  const currentPage = useEditorStore((s) => s.currentPage)
  const hasExistingContent = useEditorStore((s) => s.pages.some((p) => p.elements.length > 0))
  const pageCount = template.pages.length

  const trigger = (mode: 'append_all' | 'replace_current' | 'replace_all', pageIndex?: number) => {
    if (template.fields?.length && onSmartFill) {
      onSmartFill(template, mode, pageIndex)
      return
    }
    safeInsertTemplatePages(template, mode, pageIndex)
  }

  return (
    <div className="flex flex-col h-full bg-[#16181D] text-[#EDEEF2]">
      {/* Top Bar with Back Arrow (Canva-style) */}
      <div className="px-4 pt-3.5 pb-3 border-b border-white/[0.08] space-y-2.5 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 -ml-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition cursor-pointer"
            aria-label="Kembali ke daftar template"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-sm text-white truncate">{template.name}</h3>
            <p className="text-[11px] text-white/50">
              {template.width} × {template.height} px · {pageCount} slide
            </p>
          </div>
        </div>

        {/* Safe Primary Action: Add all pages (never destroys existing deck!) */}
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => trigger('append_all')}
            className="w-full h-9 rounded-xl bg-gradient-to-r from-[#02C0CC] to-[#7630D7] hover:opacity-95 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow cursor-pointer"
          >
            <CopyPlus size={14} />
            {pageCount > 1 ? `Tambah Semua (${pageCount} Slide) — Aman` : '+ Tambah sebagai Slide Baru'}
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => trigger('replace_current', 0)}
              className="h-8 rounded-lg border border-white/12 bg-white/[0.05] hover:bg-white/[0.1] text-[11px] font-medium text-white/85 flex items-center justify-center gap-1 cursor-pointer"
            >
              <Replace size={12} />
              Ganti Slide #{currentPage + 1}
            </button>
            <button
              type="button"
              onClick={() => trigger('replace_all')}
              className="h-8 rounded-lg border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-[11px] font-medium text-amber-200 flex items-center justify-center gap-1 cursor-pointer"
              title="Menimpa seluruh slide di deck saat ini"
            >
              <Layers size={12} />
              Ganti Semua
            </button>
          </div>
        </div>

        {hasExistingContent && (
          <p className="text-[10px] text-emerald-300/90 bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-2.5 py-1.5">
            Deck Anda punya {existingCount} slide. Klik slide di bawah untuk <strong>menambah slide baru</strong> tanpa menghapus karya sebelumnya.
          </p>
        )}
      </div>

      {/* Individual Page Cards (Canva-style grid per page) */}
      <div className="flex-1 overflow-y-auto cv-scroll-dark p-4">
        <div className="grid grid-cols-2 gap-3">
          {template.pages.map((page, idx) => (
            <div
              key={page.id || idx}
              className="group relative rounded-xl overflow-hidden border border-white/10 hover:border-[#02C0CC] bg-[#0F1015] transition-all"
            >
              <button
                type="button"
                onClick={() => trigger('append_all', idx)}
                className="block w-full text-left cursor-pointer"
                title={`Tambah Slide ${idx + 1} ke deck`}
              >
                <div style={{ aspectRatio: `${template.width} / ${template.height}` }}>
                  <DesignPreview page={page} width={template.width} height={template.height} />
                </div>
              </button>

              <span className="absolute top-1.5 left-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-white/90 pointer-events-none">
                {idx + 1} / {pageCount}
              </span>

              <div className="p-1.5 bg-[#16181D] border-t border-white/[0.06] flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => trigger('append_all', idx)}
                  className="flex-1 h-6 rounded-md bg-[#7630D7] hover:bg-[#8b5cf6] text-white text-[10px] font-semibold flex items-center justify-center gap-0.5 cursor-pointer"
                >
                  <Plus size={11} /> Tambah
                </button>
                <button
                  type="button"
                  onClick={() => trigger('replace_current', idx)}
                  className="h-6 px-2 rounded-md bg-white/10 hover:bg-white/20 text-white/80 text-[10px] font-medium flex items-center justify-center cursor-pointer"
                  title={`Pasang hanya di Slide #${currentPage + 1}`}
                >
                  <Check size={11} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
