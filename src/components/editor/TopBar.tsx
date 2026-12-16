'use client'

import { useEffect, useRef, useState } from 'react'
import { Home, MessageCircle, Play, Presentation, Share2, ChevronDown, Undo2, Redo2, Download, Cloud, Check, Loader2, Ruler, History, Languages, Wand2, Zap, MousePointer2, Brush, Eye, BookMarked, Search, LayoutGrid, Columns2, ExternalLink, FolderKanban, FileUp } from 'lucide-react'
import { toast } from '@/hooks/use-toast'
import { openAudienceWindow } from '@/naixte/presenter-sync'
import { Github } from '@/components/icons/BrandIcons'
import { useAppStore } from '@/store/app-store'
import { useEditorStore } from '@/store/editor-store'
import { interactionMode } from '@/lib/editor-utils'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { ExportDialog } from './ExportDialog'
import { ResizeDialog } from './ResizeDialog'
import { ShareDialog } from './ShareDialog'
import { VersionHistoryDialog } from './VersionHistoryDialog'
import { SaveAsTemplateDialog } from './SaveAsTemplateDialog'
import { TranslateDialog } from './TranslateDialog'
import { MagicLayersDialog } from './MagicLayersDialog'
import { PresenceAvatars } from './PresenceAvatars'
import { useCommentsStore } from '@/lib/comments-store'
import { markAllCommentsRead } from '@/hooks/use-comments'
import { NaixteLayoutQaButton } from '@/naixte/components/NaixteLayoutQaButton'

/** Canva-2026 editor topbar: 56px cyan→purple gradient, white text, File/Resize/Editing left, Preview/Share right. */
export function TopBar({ onSave, onShortcuts }: { onSave: () => Promise<void>; onShortcuts: () => void }) {
  const goDashboard = useAppStore((s) => s.goDashboard)
  const name = useEditorStore((s) => s.designName)
  const rename = useEditorStore((s) => s.rename)
  const undo = useEditorStore((s) => s.undo)
  const redo = useEditorStore((s) => s.redo)
  const canUndo = useEditorStore((s) => s.past.length > 0)
  const canRedo = useEditorStore((s) => s.future.length > 0)
  const dirty = useEditorStore((s) => s.dirty)
  const saving = useEditorStore((s) => s.saving)
  const savedAt = useEditorStore((s) => s.savedAt)
  const editingMode = useEditorStore((s) => s.editingMode)
  const setEditingMode = useEditorStore((s) => s.setEditingMode)
  // v0.11.6 (F3): the mode control also needs the active tool — both derive
  // from the same store via interactionMode(), so the top bar can never
  // read "Editing" while the canvas is in Draw mode again
  const tool = useEditorStore((s) => s.tool)
  const setTool = useEditorStore((s) => s.setTool)
  const setPreviewOpen = useEditorStore((s) => s.setPreviewOpen)
  const setPanel = useEditorStore((s) => s.setPanel)
  const showRulers = useEditorStore((s) => s.showRulers)
  const toggleRulers = useEditorStore((s) => s.toggleRulers)
  const commentsOpen = useEditorStore((s) => s.commentsOpen)
  const toggleComments = useEditorStore((s) => s.toggleComments)
  const animateOpen = useEditorStore((s) => s.animateOpen)
  const toggleAnimate = useEditorStore((s) => s.toggleAnimate)
  const splitView = useEditorStore((s) => s.splitView)
  const toggleSplitView = useEditorStore((s) => s.toggleSplitView)
  const setFileManagerOpen = useEditorStore((s) => s.setFileManagerOpen)
  const pausedPresentation = useEditorStore((s) => s.pausedPresentation)
  const resumePresentation = useEditorStore((s) => s.resumePresentation)
  const currentPage = useEditorStore((s) => s.currentPage)
  const designId = useEditorStore((s) => s.designId)
  const unreadCount = useCommentsStore((s) => s.unreadIds.size)

  const [exportOpen, setExportOpen] = useState(false)
  const [resizeOpen, setResizeOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [translateOpen, setTranslateOpen] = useState(false)
  const [saveTplOpen, setSaveTplOpen] = useState(false)
  const [magicLayersOpen, setMagicLayersOpen] = useState(false)
  const pdfInputRef = useRef<HTMLInputElement>(null)
  const openEditor = useAppStore((s) => s.openEditor)

  const handleImportPdf = async (file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    toast({ title: `Mengonversi "${file.name}" ke format editable…` })
    try {
      const res = await fetch('/api/naixte/import-pdf', { method: 'POST', body: fd })
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(errBody.error || 'Gagal mengimpor PDF')
      }
      const doc = (await res.json()) as import('@/lib/types').DesignRecord
      openEditor(doc)
      useEditorStore.getState().loadDesign(doc)
      toast({ title: `"${doc.name}" berhasil dibuka (${doc.pages.length} halaman editable)` })
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : 'Gagal mengimpor PDF', variant: 'destructive' })
    }
  }

  // Allow EditPagePanel tools to open the same TopBar dialogs cleanly
  useEffect(() => {
    const onOpen = (e: Event) => {
      const kind = (e as CustomEvent<string>).detail
      if (kind === 'resize') setResizeOpen(true)
      else if (kind === 'magic-layers') setMagicLayersOpen(true)
      else if (kind === 'translate') setTranslateOpen(true)
    }
    window.addEventListener('canvix:open-dialog', onOpen)
    return () => window.removeEventListener('canvix:open-dialog', onOpen)
  }, [])

  const item =
    'h-9 px-2.5 rounded-lg text-white/95 hover:bg-white/15 transition-colors text-[12.5px] font-semibold flex items-center gap-1 select-none whitespace-nowrap shrink-0'

  // v0.11.6 (F3): one derivation drives the label — the top bar and the
  // Tools panel can no longer disagree about the canvas mode
  const mode = interactionMode(editingMode, tool)

  return (
    <header className="h-14 cv-topbar-gradient flex items-center gap-1 px-2 sm:px-3 z-40 shrink-0 shadow-[0_1px_0_rgba(0,0,0,0.15)] overflow-x-auto cv-scroll-dark">
      <Button variant="ghost" size="icon" className="rounded-full text-white hover:bg-white/15 hover:text-white shrink-0 h-9 w-9" onClick={goDashboard} aria-label="Back to home" title="Home">
        <Home size={18} />
      </Button>

      {/* File menu */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className={item} aria-label="File menu">
            File <ChevronDown size={12} className="opacity-70" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56 bg-[#16181D] border-white/10 text-white">
          <DropdownMenuItem className="gap-2" onClick={goDashboard}>
            <Home size={15} /> Home
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onClick={() => setFileManagerOpen(true, splitView ? 2 : 1)}>
            <FolderKanban size={15} className="text-[#02C0CC]" /> File &amp; Multi-Screen Manager…
            <span className="ml-auto text-[10px] text-white/40 font-semibold">Ctrl+K</span>
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onClick={() => pdfInputRef.current?.click()}>
            <FileUp size={15} className="text-emerald-400" /> Import PDF (Editable)…
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onClick={() => void onSave()}>
            <Cloud size={15} /> Save changes
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onClick={() => setResizeOpen(true)}>
            <Play size={15} /> Magic Resize
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onClick={() => setMagicLayersOpen(true)}>
            <Wand2 size={15} /> Magic Layers — edit a flat design
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onClick={() => setTranslateOpen(true)}>
            <Languages size={15} /> Translate design…
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onClick={() => useEditorStore.getState().setFindReplaceOpen(true)}>
            <Search size={15} /> Find &amp; replace text…
            <span className="ml-auto text-[10px] text-white/40 font-semibold">Ctrl+F</span>
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onClick={() => useEditorStore.getState().setGridViewOpen(true)}>
            <LayoutGrid size={15} /> Grid view (all slides)
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onClick={toggleRulers}>
            <Ruler size={15} /> {showRulers ? 'Hide rulers' : 'Show rulers'}
            <span className="ml-auto text-[10px] text-white/40 font-semibold">⇧R</span>
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onClick={() => setVersionsOpen(true)}>
            <History size={15} /> Version history
          </DropdownMenuItem>
          {/* v0.17 (Wave 2): save the open design as a reusable template */}
          <DropdownMenuItem className="gap-2" onClick={() => setSaveTplOpen(true)}>
            <BookMarked size={15} /> Save as template…
          </DropdownMenuItem>
          <DropdownMenuSeparator className="bg-white/10" />
          <DropdownMenuItem className="gap-2" onClick={() => setExportOpen(true)}>
            <Download size={15} /> Download
          </DropdownMenuItem>
          <DropdownMenuSeparator className="bg-white/10" />
          <DropdownMenuItem className="gap-2" onClick={onShortcuts}>
            Keyboard shortcuts
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" asChild>
            <a href="https://github.com/AhmatBadrunNiam/naixte" target="_blank" rel="noreferrer">
              <Github size={15} /> GitHub repository
            </a>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Magic Layers */}
      <button className={cn(item, 'hidden 2xl:flex')} onClick={() => setMagicLayersOpen(true)} aria-label="Magic Layers">
        <Wand2 size={13} className="text-white/80" /> Magic Layers
      </button>

      {/* Magic Resize */}
      <button className={cn(item, 'hidden 2xl:flex')} onClick={() => setResizeOpen(true)} aria-label="Magic Resize">
        Magic Resize
      </button>

      {/* Editing / Draw / Viewing mode — v0.11.6 (F3): ONE derivation
          (interactionMode) drives this label, and the menu can activate
          drawing directly, where previously only the Tools panel could */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className={item} aria-label="Editing mode">
            {mode === 'viewing' ? <Eye size={13} className="text-white/80" /> : mode === 'draw' ? <Brush size={13} className="text-white/80" /> : <MousePointer2 size={13} className="text-white/80" />}
            {mode === 'viewing' ? 'Viewing' : mode === 'draw' ? 'Draw' : 'Editing'} <ChevronDown size={12} className="opacity-70" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44 bg-[#16181D] border-white/10 text-white">
          <DropdownMenuItem className="gap-2" onClick={() => { setEditingMode('editing'); setTool('select') }}>
            <MousePointer2 size={15} /> Editing — select & edit
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onClick={() => { setEditingMode('editing'); setTool('draw') }}>
            <Brush size={15} /> Draw — freehand brush
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2" onClick={() => setEditingMode('viewing')}>
            <Eye size={15} /> Viewing — read only
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* title + save state */}
      <div className="flex items-center gap-1.5 min-w-[90px] flex-1 overflow-hidden ml-0.5">
        <input
          value={name}
          onChange={(e) => rename(e.target.value)}
          onBlur={() => void onSave()}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="text-[13px] font-semibold bg-transparent text-white outline-none rounded-lg px-2 py-1 hover:bg-white/15 focus:bg-white/20 min-w-[88px] w-full max-w-[180px] truncate placeholder:text-white/60"
          aria-label="Design name"
          maxLength={80}
          placeholder="Untitled design"
        />
        <span className="hidden xl:inline-flex items-center gap-1 text-[11px] text-white/80 shrink-0 whitespace-nowrap">
          {saving ? (
            <>
              <Loader2 size={11} className="animate-spin" /> Saving…
            </>
          ) : dirty ? (
            <>
              <Cloud size={11} /> Unsaved
            </>
          ) : savedAt ? (
            <>
              <Check size={11} /> Saved
            </>
          ) : null}
        </span>
      </div>

      <div className="ml-auto flex items-center gap-0.5 shrink-0">
        {/* v0.5: collaborators + connection status */}
        <PresenceAvatars />
        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-white hover:bg-white/15 hover:text-white shrink-0" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)">
          <Undo2 size={16} />
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-white hover:bg-white/15 hover:text-white shrink-0" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)">
          <Redo2 size={16} />
        </Button>
        <Button variant="ghost" size="icon" className={cn('relative h-8 w-8 rounded-lg hover:bg-white/15 hover:text-white shrink-0', commentsOpen ? 'text-white bg-white/15' : 'text-white')} onClick={() => { toggleComments(); if (!commentsOpen && designId) markAllCommentsRead(designId) }} aria-label="Comments" title="Comments">
          <MessageCircle size={16} className={cn(commentsOpen && 'fill-white/20')} />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#FF5C8A] text-white text-[9px] font-bold flex items-center justify-center">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </Button>
        <NaixteLayoutQaButton />
        {/* Paket R: Quick File Manager & Multi-Screen Picker Shortcut */}
        <button
          className={cn(item, 'hidden sm:flex')}
          onClick={() => setFileManagerOpen(true, splitView ? useEditorStore.getState().activePane : 1)}
          aria-label="Kelola File & Multi-Tab"
          title="File & Multi-Screen Workspace Manager (Ctrl+K)"
          data-testid="quick-file-manager-btn"
        >
          <FolderKanban size={14} className="text-[#67E8F9]" /> <span className="hidden lg:inline">Files</span>
        </button>
        {/* Paket Q: 2-Tab Split Workspace in 1 Single Menu (locked while Presentation Control pane is open) */}
        <button
          className={cn(
            item,
            'hidden sm:flex',
            splitView && !pausedPresentation && 'bg-white/20 ring-1 ring-cyan-300/60',
            pausedPresentation && 'opacity-45 cursor-not-allowed hover:bg-transparent'
          )}
          onClick={() => {
            if (pausedPresentation) {
              toast({
                title: 'Mode Split nonaktif saat Presentasi Live',
                description: 'Panel kiri dikhususkan untuk Kontrol Presentasi agar tidak terganggu saat meeting.',
              })
              return
            }
            toggleSplitView()
          }}
          aria-label="Split workspace 2 tab"
          aria-pressed={splitView && !pausedPresentation}
          aria-disabled={Boolean(pausedPresentation)}
          title={
            pausedPresentation
              ? 'Mode Split nonaktif saat Presentasi Live agar Kontrol Presentasi di kiri tetap utuh'
              : 'Split 2 Tab Lembar Kerja dalam 1 Menu (Ctrl+\\)'
          }
          data-testid="split-workspace-btn"
        >
          <Columns2 size={14} className={cn(splitView && !pausedPresentation && 'text-[#67E8F9]')} /> Split
        </button>
        <button className={cn(item, 'hidden lg:flex')} onClick={toggleAnimate} aria-label="Animate" title="Animate">
          <Zap size={13} className={cn(animateOpen && 'text-[#02C0CC]')} /> Animate
        </button>
        <button className={cn(item, 'hidden lg:flex')} onClick={() => setPreviewOpen(true)} aria-label="Preview design" title="Preview">
          <Play size={14} /> Preview
        </button>
        {/* Paket Q: Dual-Screen Presenter & Persistent Resume */}
        <div className="hidden md:flex items-center rounded-xl overflow-hidden bg-white/[0.06] border border-white/10 shrink-0">
          <button
            className="h-8 px-2.5 text-white/95 hover:bg-white/15 transition-colors text-[12.5px] font-semibold flex items-center gap-1 select-none cursor-pointer whitespace-nowrap"
            onClick={() => resumePresentation()}
            aria-label="Present with speaker notes"
            title={pausedPresentation ? `Lanjutkan Presentasi di Slide ${pausedPresentation.index + 1}` : 'Present with speaker notes'}
            data-testid="present-notes-button"
          >
            <Presentation size={14} className={cn(pausedPresentation && 'text-[#67E8F9]')} />
            <span>{pausedPresentation ? `Lanjutkan (${pausedPresentation.index + 1})` : 'Present'}</span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="h-8 px-1.5 text-white/80 hover:bg-white/15 hover:text-white transition-colors border-l border-white/10 cursor-pointer"
                aria-label="Opsi mode presentasi"
                title="Opsi Presentasi (Single / Dual Screen)"
              >
                <ChevronDown size={12} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64 bg-[#16181D] border-white/10 text-white">
              <DropdownMenuItem className="gap-2" onClick={() => resumePresentation()}>
                <Presentation size={15} className="text-[#02C0CC]" />
                <div>
                  <div className="text-xs font-semibold">
                    {pausedPresentation ? `Lanjutkan Slide ${pausedPresentation.index + 1}` : 'Presenter Console (Operator)'}
                  </div>
                  <div className="text-[10px] text-white/50">Dengan catatan pembicara & edit cepat</div>
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem
                className="gap-2"
                onClick={() => {
                  const targetId = pausedPresentation?.designId ?? designId
                  if (targetId) openAudienceWindow(targetId, pausedPresentation?.index ?? currentPage)
                  resumePresentation()
                }}
              >
                <ExternalLink size={15} className="text-emerald-400" />
                <div>
                  <div className="text-xs font-semibold">Dual Screen (Operator + Monitor 2)</div>
                  <div className="text-[10px] text-white/50">Buka Layar Audience terpisah di Monitor 2</div>
                </div>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <Button size="sm" className="btn-cv-white h-8 px-3 gap-1 font-semibold whitespace-nowrap shrink-0" onClick={() => setShareOpen(true)}>
          <Share2 size={14} /> <span className="hidden sm:inline">Share</span>
        </Button>
        <Button size="icon" variant="ghost" className="h-8 w-8 rounded-lg text-white hover:bg-white/15 hover:text-white shrink-0" onClick={() => setExportOpen(true)} aria-label="Download" title="Download">
          <Download size={16} />
        </Button>
      </div>

      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} />
      <ResizeDialog open={resizeOpen} onOpenChange={setResizeOpen} />
      <ShareDialog open={shareOpen} onOpenChange={setShareOpen} />
      <VersionHistoryDialog open={versionsOpen} onOpenChange={setVersionsOpen} />
      <SaveAsTemplateDialog open={saveTplOpen} onOpenChange={setSaveTplOpen} />
      <TranslateDialog open={translateOpen} onOpenChange={setTranslateOpen} />
      {magicLayersOpen && <MagicLayersDialog open={magicLayersOpen} onOpenChange={setMagicLayersOpen} />}
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void handleImportPdf(f)
          e.target.value = ''
        }}
      />
    </header>
  )
}
