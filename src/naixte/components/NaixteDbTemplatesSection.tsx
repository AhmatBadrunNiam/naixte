'use client'

import { useEffect, useState } from 'react'
import { Database, Plus } from 'lucide-react'
import { DesignPreview } from '@/components/design-preview'
import type { TemplateDef } from '@/lib/templates'

interface NaixteDbTemplate extends TemplateDef {
  code?: string
  tags?: string[]
}

interface NaixteDbTemplatesSectionProps {
  query: string
  onOpenDetail: (t: TemplateDef) => void
  onSafeAppend: (t: TemplateDef) => void
}

/**
 * Surfaces PPTX-imported and AI-saved templates from `naixte.slide_templates`
 * inside the editor's Templates panel with safe multi-slide insertion.
 */
export function NaixteDbTemplatesSection({
  query,
  onOpenDetail,
  onSafeAppend,
}: NaixteDbTemplatesSectionProps) {
  const [items, setItems] = useState<NaixteDbTemplate[]>([])

  useEffect(() => {
    let active = true
    const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ''
    fetch(`/api/naixte/templates${qs}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { templates: [] }))
      .then((b: { templates?: NaixteDbTemplate[] }) => {
        if (active) setItems(b.templates ?? [])
      })
      .catch(() => {
        if (active) setItems([])
      })
    return () => {
      active = false
    }
  }, [query])

  if (!items.length) return null

  return (
    <div className="mb-5">
      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#02C0CC] mb-2">
        <Database size={11} />
        <span>NAIXTE Library (AI &amp; PPTX)</span>
        <span className="ml-auto text-[10px] text-white/40 font-normal normal-case">{items.length}</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {items.map((t) => (
          <div
            key={t.slug}
            className="group relative text-left rounded-lg overflow-hidden border border-[#02C0CC]/25 hover:border-[#02C0CC] transition-all bg-[#0F1015]"
          >
            <button
              type="button"
              className="block w-full cursor-pointer"
              onClick={() => onOpenDetail(t)}
              aria-label={`Buka detail ${t.name}`}
            >
              <div style={{ aspectRatio: `${t.width} / ${t.height}` }}>
                <DesignPreview page={t.pages[0]} width={t.width} height={t.height} />
              </div>
            </button>

            {t.pages.length > 1 && (
              <span className="absolute bottom-9 left-1.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[9px] font-bold text-white pointer-events-none">
                1 of {t.pages.length}
              </span>
            )}

            <div className="absolute inset-x-0 bottom-8 p-1.5 opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-t from-black/80 to-transparent">
              <button
                type="button"
                onClick={() => onSafeAppend(t)}
                className="w-full h-7 rounded-md bg-gradient-to-r from-[#02C0CC] to-[#7630D7] text-white text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus size={11} />
                {t.pages.length > 1 ? `Tambah (${t.pages.length})` : 'Tambah Slide'}
              </button>
            </div>

            <div className="px-2 py-1.5 text-[11px] font-medium truncate bg-[#16181D] text-white/85 flex items-center justify-between gap-1">
              <span className="truncate">{t.name}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
