'use client'

import { useState } from 'react'
import { History, RotateCcw, Trash2, Save, Layers, Eye, ChevronLeft, ChevronRight } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { DesignPreview } from '@/components/design-preview'
import { pageSize } from '@/lib/editor-utils'
import { useEditorStore } from '@/store/editor-store'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'

/** v0.3.1 — canva-style version history with live visual snapshot previews. */

function timeAgo(at: number): string {
  const s = Math.floor((Date.now() - at) / 1000)
  if (s < 45) return 'just now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.floor(h / 24)
  if (d < 7) return `${d} day${d > 1 ? 's' : ''} ago`
  return new Date(at).toLocaleDateString()
}

export function VersionHistoryDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const versions = useEditorStore((s) => s.versions)
  const storeReadOnly = useEditorStore((s) => s.readOnly)
  const editingMode = useEditorStore((s) => s.editingMode)
  const readOnly = storeReadOnly || editingMode === 'viewing'
  const saveVersion = useEditorStore((s) => s.saveVersion)
  const restoreVersion = useEditorStore((s) => s.restoreVersion)
  const deleteVersion = useEditorStore((s) => s.deleteVersion)

  const [label, setLabel] = useState('')
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [previewSlideIdx, setPreviewSlideIdx] = useState(0)

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setLabel('')
      setPreviewId(null)
      setPreviewSlideIdx(0)
    }
    onOpenChange(nextOpen)
  }

  const save = () => {
    if (readOnly) return
    saveVersion(label)
    toast({ title: 'Version saved', description: label.trim() || undefined })
    setLabel('')
  }

  const inspectedVersion = previewId ? versions.find((v) => v.id === previewId) ?? null : null
  const safeSlideIdx = inspectedVersion
    ? Math.max(0, Math.min(previewSlideIdx, Math.max(0, inspectedVersion.pages.length - 1)))
    : 0
  const inspectedPage = inspectedVersion?.pages[safeSlideIdx]

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="rounded-[28px] bg-[#16181D] border-white/10 text-white sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History size={18} className="text-[#02C0CC]" /> Version history
          </DialogTitle>
          <DialogDescription className="text-white/55">
            Preview snapshots visually before restoring. Restoring keeps your current state on undo (Ctrl+Z).
          </DialogDescription>
        </DialogHeader>

        {/* save a new snapshot */}
        <div className="flex items-center gap-2">
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
            disabled={readOnly}
            placeholder={readOnly ? 'Read-only or viewing mode' : `Version ${versions.length + 1} (e.g. before print)`}
            maxLength={40}
            className="flex-1 min-w-0 h-9 rounded-xl bg-white/[0.08] border border-white/10 px-3 text-[13px] placeholder:text-white/35 outline-none focus:border-[#7630D7] disabled:opacity-50"
            aria-label="Version label"
          />
          <Button size="sm" disabled={readOnly} className="btn-cv-white h-9 px-4 rounded-xl font-semibold shrink-0" onClick={save}>
            <Save size={14} /> Save
          </Button>
        </div>

        {/* Live visual snapshot inspector */}
        {inspectedVersion && inspectedPage && (
          <div className="rounded-2xl border border-[#02C0CC]/35 bg-black/35 p-3 space-y-2" data-testid="version-visual-preview">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-cyan-200 truncate">
                Preview: {inspectedVersion.label}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {inspectedVersion.pages.length > 1 && (
                  <>
                    <button
                      type="button"
                      disabled={safeSlideIdx <= 0}
                      onClick={() => setPreviewSlideIdx((n) => Math.max(0, n - 1))}
                      className="h-6 w-6 rounded bg-white/10 hover:bg-white/20 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                      aria-label="Previous snapshot slide"
                    >
                      <ChevronLeft size={12} />
                    </button>
                    <span className="text-[11px] text-white/70 tabular-nums">
                      {safeSlideIdx + 1} / {inspectedVersion.pages.length}
                    </span>
                    <button
                      type="button"
                      disabled={safeSlideIdx >= inspectedVersion.pages.length - 1}
                      onClick={() => setPreviewSlideIdx((n) => Math.min(inspectedVersion.pages.length - 1, n + 1))}
                      className="h-6 w-6 rounded bg-white/10 hover:bg-white/20 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                      aria-label="Next snapshot slide"
                    >
                      <ChevronRight size={12} />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewId(null)}
                  className="text-[10.5px] text-white/50 hover:text-white px-1.5 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="flex justify-center">
              {(() => {
                const ps = pageSize(inspectedPage, inspectedVersion.width, inspectedVersion.height)
                return (
                  <div
                    className="w-full max-w-[340px] rounded-xl overflow-hidden bg-white shadow-lg border border-white/15"
                    style={{ aspectRatio: `${ps.width} / ${ps.height}` }}
                  >
                    <DesignPreview page={inspectedPage} width={ps.width} height={ps.height} lazy={false} animated={false} />
                  </div>
                )
              })()}
            </div>
          </div>
        )}

        {/* version list with cover thumbnails */}
        <div className="max-h-80 overflow-y-auto cv-scroll-dark -mx-1 px-1 space-y-1">
          {versions.length === 0 && (
            <div className="text-center text-[13px] text-white/40 py-10">
              No versions yet.<br />
              Save one before a big change — you can always come back.
            </div>
          )}
          {versions.map((v, i) => {
            const cover = v.pages[0]
            const coverSize = cover ? pageSize(cover, v.width, v.height) : { width: v.width, height: v.height }
            const isPreviewing = previewId === v.id
            return (
              <div
                key={v.id}
                className={cn(
                  'group flex items-center gap-2.5 rounded-xl px-2.5 py-2 transition-colors',
                  isPreviewing ? 'bg-[#02C0CC]/15 ring-1 ring-[#02C0CC]/40' : i === 0 ? 'bg-white/[0.05]' : 'hover:bg-white/[0.04]'
                )}
              >
                {/* Live miniature cover thumbnail */}
                {cover && (
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewId(isPreviewing ? null : v.id)
                      setPreviewSlideIdx(0)
                    }}
                    className="relative w-14 h-9 rounded-md overflow-hidden bg-white border border-white/15 shrink-0 shadow cursor-pointer group/thumb"
                    title="Klik untuk preview visual snapshot"
                    aria-label={`Preview version ${v.label}`}
                  >
                    <div className="w-full h-full pointer-events-none">
                      <DesignPreview page={cover} width={coverSize.width} height={coverSize.height} lazy animated={false} />
                    </div>
                    <span className="absolute inset-0 bg-black/45 opacity-0 group-hover/thumb:opacity-100 flex items-center justify-center transition-opacity">
                      <Eye size={12} className="text-white" />
                    </span>
                  </button>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold truncate">{v.label}</span>
                    {v.auto && (
                      <span
                        className="text-[10px] font-bold text-white/50 bg-white/[0.08] border border-white/15 rounded-full px-1.5 py-px uppercase tracking-wide shrink-0"
                        title="Saved automatically before a destructive operation"
                      >
                        auto
                      </span>
                    )}
                    {i === 0 && <span className="text-[10px] font-bold text-[#02C0CC] uppercase tracking-wide">latest</span>}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-white/45 mt-0.5">
                    <Layers size={11} /> {v.pages.length} page{v.pages.length > 1 ? 's' : ''}
                    <span className="text-white/25">·</span>
                    {v.width} × {v.height}
                    <span className="text-white/25">·</span>
                    {timeAgo(v.at)}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={readOnly}
                  className="h-8 px-2.5 rounded-lg text-white/85 hover:bg-white/10 hover:text-white text-[12px] font-semibold"
                  onClick={() => {
                    if (readOnly) return
                    restoreVersion(v.id)
                    toast({ title: `Restored "${v.label}"`, description: 'Ctrl+Z brings your previous state back.' })
                  }}
                >
                  <RotateCcw size={13} /> Restore
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  disabled={readOnly}
                  className="h-8 w-8 rounded-lg text-white/50 hover:bg-red-500/20 hover:text-red-400 shrink-0"
                  onClick={() => {
                    if (!readOnly) {
                      if (previewId === v.id) setPreviewId(null)
                      deleteVersion(v.id)
                    }
                  }}
                  aria-label={`Delete version ${v.label}`}
                  title="Delete version"
                >
                  <Trash2 size={13} />
                </Button>
              </div>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}
