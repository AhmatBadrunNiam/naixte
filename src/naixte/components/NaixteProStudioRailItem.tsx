'use client'

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Award,
  CheckCircle2,
  CircleDot,
  Droplets,
  Eraser,
  Film,
  Focus,
  GitBranch,
  Laptop,
  Layers,
  Loader2,
  Monitor,
  Smartphone,
  Sparkles,
  Stamp,
  Tablet,
  Tag,
  Wand2,
  Waves,
  X,
} from 'lucide-react'
import { NaixteCertificateTab, NaixteFishboneTab } from '@/naixte/components/NaixteFishboneCertTabs'
import { useEditorStore } from '@/store/editor-store'
import { cn } from '@/lib/utils'
import { Tip } from '@/components/editor/tooltip'
import { toast } from '@/hooks/use-toast'
import {
  createImageElement,
  type FrameElement,
  type ImageElement,
} from '@/lib/types'
import {
  buildBrandIconBrowser,
  buildChipPillsForCanvas,
  buildCircularStampBrowser,
  buildCurveRibbonBrowser,
  buildStickerTextBrowser,
  buildWatermarkBrowser,
  PRO_BRAND_ICONS,
  wrapFrameWithRings,
} from '@/naixte/client-pro-builders'

type ProTab = 'mockups' | 'photofx' | 'fishbone' | 'cert' | 'stamp' | 'widgets'

const MOCKUP_PRESETS = [
  { id: 'macbook-pro-angled', label: 'MacBook 3D', hint: 'Perspektif 24°', icon: Laptop },
  { id: 'macbook-front', label: 'MacBook Front', hint: 'Lurus studio', icon: Laptop },
  { id: 'iphone-15', label: 'iPhone 15', hint: 'Vertikal 9:19', icon: Smartphone },
  { id: 'ipad-pro', label: 'iPad Pro', hint: 'Tablet 4:3', icon: Tablet },
  { id: 'browser-frame', label: 'Browser App', hint: 'macOS window', icon: Monitor },
] as const

const DUOTONE_PRESETS = [
  { label: 'Gold Editorial', shadow: '#80520E', highlight: '#F4CE72', fade: '#E2A829' },
  { label: 'McKinsey Navy', shadow: '#0B1D3A', highlight: '#60A5FA', fade: '#0F254A' },
  { label: 'Cinema Teal', shadow: '#0D2B2E', highlight: '#5EEAD4', fade: '#0F172A' },
  { label: 'Noir Charcoal', shadow: '#050505', highlight: '#78716C', fade: '#050505' },
  { label: 'Royal Violet', shadow: '#2E1065', highlight: '#C4B5FD', fade: '#1E1B4B' },
  { label: 'Warm Sepia', shadow: '#3B2314', highlight: '#F3D5B5', fade: '#24140B' },
] as const

export function NaixteProStudioRailItem({ vertical = true }: { vertical?: boolean }) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<ProTab>('mockups')
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    const onOtherDrawer = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== 'pro-studio') setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('naixte:drawer-open', onOtherDrawer)
    if (open) window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('naixte:drawer-open', onOtherDrawer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const width = useEditorStore((s) => s.width)
  const height = useEditorStore((s) => s.height)
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const addElement = useEditorStore((s) => s.addElement)
  const pasteElements = useEditorStore((s) => s.pasteElements)
  const updateElements = useEditorStore((s) => s.updateElements)
  const deleteSelection = useEditorStore((s) => s.deleteSelection)
  const appendPages = useEditorStore((s) => s.appendPages)
  const setCurrentPage = useEditorStore((s) => s.setCurrentPage)

  const activePage = pages[currentPage]
  const selectedElement = useMemo(() => {
    if (!activePage || selectedIds.length === 0) return null
    return activePage.elements.find((e) => e.id === selectedIds[0]) ?? null
  }, [activePage, selectedIds])

  const selectedMedia =
    selectedElement && (selectedElement.type === 'image' || selectedElement.type === 'frame')
      ? (selectedElement as ImageElement | FrameElement)
      : null

  // ── Mockups state ──
  const [mockupPreset, setMockupPreset] = useState<(typeof MOCKUP_PRESETS)[number]['id']>('macbook-pro-angled')
  const [mockupSource, setMockupSource] = useState<'active-slide' | 'selected-image'>('active-slide')
  const [browserUrl, setBrowserUrl] = useState('naixte.app/presentation')

  // ── Photo FX state ──
  const [shadowHex, setShadowHex] = useState('#80520E')
  const [highlightHex, setHighlightHex] = useState('#F4CE72')
  const [fadeColorHex, setFadeColorHex] = useState('#E2A829')
  const [fadeDir, setFadeDir] = useState<'bottom' | 'top' | 'left' | 'right'>('bottom')
  const [cutoutColor, setCutoutColor] = useState('#FFFFFF')
  const [cutoutTol, setCutoutTol] = useState(32)
  const [frameZoom, setFrameZoom] = useState(1.35)
  const [frameFocalY, setFrameFocalY] = useState(0.5)
  const [ringColor, setRingColor] = useState('#FFFFFF')

  // ── Stamp 360° state ──
  const [stampRing, setStampRing] = useState('• ITEMS BELONG TO')
  const [stampCenter, setStampCenter] = useState('NAIXTE®')
  const [stampSub, setStampSub] = useState('PRO STUDIO')
  const [stampBg, setStampBg] = useState('#26282D')
  const [stampText, setStampText] = useState('#FFFFFF')
  const [stampRepeat, setStampRepeat] = useState(3)

  // ── Widgets state ──
  const [iconBrandMode, setIconBrandMode] = useState(true)
  const [iconCustomColor, setIconCustomColor] = useState('#111827')
  const [stickerText, setStickerText] = useState('REVISI!')
  const [stickerFill, setStickerFill] = useState('#FFFDF4')
  const [stickerStroke, setStickerStroke] = useState('#1A1E28')
  const [chipsInput, setChipsInput] = useState('Light & Dark, 30+ Color Scheme, 100% Vector, 16:9 Ratio')
  const [watermarkText, setWatermarkText] = useState('NAIXTE')
  const [ribbonColor, setRibbonColor] = useState('#FFFFFF')

  const stampPreviewUrl = useMemo(
    () =>
      buildCircularStampBrowser({
        ringText: stampRing,
        centerText: stampCenter,
        centerSubtext: stampSub,
        bg: stampBg,
        ringTextColor: stampText,
        repeat: stampRepeat,
        size: 240,
      }),
    [stampRing, stampCenter, stampSub, stampBg, stampText, stampRepeat]
  )

  async function callProApi(payload: Record<string, unknown>) {
    const res = await fetch('/api/naixte/pro-tools', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
    return data
  }

  async function handleInsertMockup() {
    if (!activePage) return
    setBusy('mockup')
    try {
      const useSelected = mockupSource === 'selected-image' && selectedMedia?.src
      const data = await callProApi({
        action: 'device_mockup',
        preset: mockupPreset,
        urlText: browserUrl,
        ...(useSelected
          ? { src: selectedMedia.src }
          : { page: activePage, width, height }),
      })
      const targetW = Math.round(Math.min(width * 0.65, data.width || 720))
      const targetH = Math.round((targetW * (data.height || 720)) / Math.max(1, data.width || 720))
      const el = createImageElement(data.url, data.width, data.height, {
        name: `mockup-${mockupPreset}`,
        x: Math.round((width - targetW) / 2),
        y: Math.round((height - targetH) / 2),
        width: targetW,
        height: targetH,
      })
      addElement(el)
      toast({ title: 'Mockup 3D terpasang', description: `Preset ${mockupPreset} siap digeser di kanvas.` })
    } catch (err) {
      toast({ title: 'Gagal membuat mockup', description: err instanceof Error ? err.message : 'Error', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  async function handlePhotoFx(fxPayload: Record<string, unknown>, label: string) {
    if (!selectedMedia?.src) {
      toast({ title: 'Pilih foto dulu', description: 'Klik foto atau frame di kanvas sebelum menerapkan efek.', variant: 'destructive' })
      return
    }
    setBusy(label)
    try {
      const data = await callProApi({ action: 'photo_fx', src: selectedMedia.src, ...fxPayload })
      updateElements([selectedMedia.id], {
        src: data.url,
        naturalWidth: data.width,
        naturalHeight: data.height,
      })
      toast({ title: `${label} diterapkan`, description: 'Bisa di-Undo kapan saja dengan Ctrl+Z.' })
    } catch (err) {
      toast({ title: `Gagal: ${label}`, description: err instanceof Error ? err.message : 'Error', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  async function handleFrameZoomCrop() {
    if (!selectedMedia || selectedMedia.type !== 'frame' || !selectedMedia.src) {
      toast({ title: 'Pilih Frame Foto dulu', description: 'Klik elemen Frame yang sudah berisi foto.', variant: 'destructive' })
      return
    }
    setBusy('frame-crop')
    try {
      const data = await callProApi({
        action: 'frame_crop',
        src: selectedMedia.src,
        targetWidth: selectedMedia.width,
        targetHeight: selectedMedia.height,
        focalX: 0.5,
        focalY: frameFocalY,
        zoom: frameZoom,
      })
      updateElements([selectedMedia.id], {
        src: data.url,
        naturalWidth: data.width,
        naturalHeight: data.height,
      })
      toast({ title: 'Crop fokus diterapkan', description: `Zoom ${frameZoom.toFixed(2)}× pada frame.` })
    } catch (err) {
      toast({ title: 'Gagal crop frame', description: err instanceof Error ? err.message : 'Error', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  function handleAddFrameRings(doubleRing: boolean) {
    if (!selectedMedia || selectedMedia.type !== 'frame') {
      toast({ title: 'Pilih Frame dulu', description: 'Klik elemen Frame bulat/kotak di kanvas.', variant: 'destructive' })
      return
    }
    const grouped = wrapFrameWithRings(selectedMedia, ringColor, doubleRing)
    deleteSelection()
    addElement(grouped)
    toast({ title: doubleRing ? 'Double Ring terpasang' : 'Ring terpasang', description: 'Foto & ring otomatis ter-group agar ikut saat digeser.' })
  }

  function handleInsertStamp() {
    const size = Math.round(Math.min(width, height) * 0.28)
    const url = buildCircularStampBrowser({
      ringText: stampRing,
      centerText: stampCenter,
      centerSubtext: stampSub,
      bg: stampBg,
      ringTextColor: stampText,
      repeat: stampRepeat,
      size: 320,
    })
    addElement(
      createImageElement(url, size, size, {
        name: 'circular-stamp-360',
        x: Math.round((width - size) / 2),
        y: Math.round((height - size) / 2),
        width: size,
        height: size,
        shadow: { enabled: true, color: 'rgba(0,0,0,0.22)', blur: 18, offsetX: 0, offsetY: 8 },
      })
    )
    toast({ title: 'Stempel 360° ditambahkan' })
  }

  function handleInsertBrandIcon(iconId: string) {
    const url = buildBrandIconBrowser(iconId, iconBrandMode, iconCustomColor)
    const size = 64
    addElement(
      createImageElement(url, size, size, {
        name: `icon-${iconId}`,
        x: Math.round((width - size) / 2),
        y: Math.round((height - size) / 2),
        width: size,
        height: size,
      })
    )
  }

  function handleInsertStickerText() {
    const url = buildStickerTextBrowser({
      text: stickerText,
      fill: stickerFill,
      strokeColor: stickerStroke,
      width: 640,
      height: 160,
      fontSize: 86,
    })
    const w = Math.min(640, Math.round(width * 0.6))
    const h = Math.round(w * 0.25)
    addElement(
      createImageElement(url, w, h, {
        name: 'sticker-text',
        x: Math.round((width - w) / 2),
        y: Math.round((height - h) / 2),
        width: w,
        height: h,
      })
    )
  }

  function handleInsertChipGroup() {
    const labels = chipsInput.split(',').map((s) => s.trim()).filter(Boolean)
    if (labels.length === 0) return
    const els = buildChipPillsForCanvas({
      labels,
      x: Math.round(width * 0.1),
      y: Math.round(height * 0.65),
      maxWidth: Math.round(width * 0.58),
      fill: '#FFFFFF',
      stroke: '#6366F1',
      textColor: '#111827',
      accentFirst: true,
    })
    pasteElements(els)
    toast({ title: `${labels.length} Chip Pill ditambahkan`, description: 'Setiap pill ter-group & bisa diedit langsung.' })
  }

  async function handleInsertFilmGrain() {
    setBusy('grain')
    try {
      const data = await callProApi({ action: 'film_grain', width, height, intensity: 0.08 })
      addElement(
        createImageElement(data.dataUrl, width, height, {
          name: 'decor-film-grain',
          x: 0,
          y: 0,
          width,
          height,
          opacity: 0.9,
          locked: true,
        })
      )
      toast({ title: 'Analog Film Grain terpasang', description: 'Layer terkunci otomatis agar tidak mengganggu seleksi.' })
    } catch (err) {
      toast({ title: 'Gagal membuat grain', description: err instanceof Error ? err.message : 'Error', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  function handleInsertWatermark() {
    const url = buildWatermarkBrowser({ width, height, text: watermarkText || 'NAIXTE', opacity: 0.09 })
    addElement(
      createImageElement(url, width, height, {
        name: 'pattern-watermark',
        x: 0,
        y: 0,
        width,
        height,
        locked: true,
      })
    )
    toast({ title: 'Watermark diagonal terpasang' })
  }

  function handleInsertRibbon() {
    const url = buildCurveRibbonBrowser(ribbonColor, 7)
    const w = Math.round(width * 0.48)
    const h = Math.round(w * 0.7)
    addElement(
      createImageElement(url, w, h, {
        name: 'decor-curve-ribbon',
        x: Math.round(width - w),
        y: Math.round(height - h),
        width: w,
        height: h,
      })
    )
  }

  async function handleAppendGoldenCircle() {
    setBusy('golden')
    try {
      const data = await callProApi({
        action: 'golden_circle',
        width,
        height,
        slideNumber: pages.length + 1,
        totalSlides: pages.length + 1,
      })
      if (data.page) {
        appendPages([data.page])
        setCurrentPage(pages.length)
        toast({ title: 'Slide Golden Circle ditambahkan', description: 'Why / How / What siap diedit.' })
      }
    } catch (err) {
      toast({ title: 'Gagal membuat Golden Circle', description: err instanceof Error ? err.message : 'Error', variant: 'destructive' })
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <Tip label="NAIXTE Pro Studio" side={vertical ? 'right' : 'top'}>
        <button
          type="button"
          onClick={() =>
            setOpen((v) => {
              const next = !v
              if (next) window.dispatchEvent(new CustomEvent('naixte:drawer-open', { detail: 'pro-studio' }))
              return next
            })
          }
          data-testid="naixte-pro-studio-btn"
          className={cn(
            'flex flex-col items-center justify-center gap-1 transition-colors',
            vertical ? 'w-[72px] h-[72px] rounded-2xl' : 'w-16 h-11 shrink-0 rounded-xl',
            open ? 'bg-gradient-to-br from-violet-500/30 to-cyan-500/25 text-white ring-1 ring-violet-400/50' : 'text-cyan-300/85 hover:text-white hover:bg-white/5'
          )}
          aria-label="NAIXTE Pro Studio"
          aria-pressed={open}
        >
          <Sparkles size={21} strokeWidth={2.1} />
          <span className="text-[10px] font-semibold leading-none">Pro Studio</span>
        </button>
      </Tip>

      {open && typeof document !== 'undefined' && createPortal(
        <aside
          className="fixed top-14 left-[72px] bottom-0 w-[356px] bg-[#1E2028] border-r border-white/10 text-white z-40 flex flex-col shadow-2xl"
          aria-label="NAIXTE Pro Studio Drawer"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-gradient-to-r from-violet-600/20 to-cyan-500/15">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-cyan-300" />
              <div>
                <h2 className="text-sm font-bold leading-tight">NAIXTE Pro Studio</h2>
                <p className="text-[11px] text-white/60">Mockups 3D · Photo FX · Stamps · Widgets</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1.5 rounded-lg text-white/60 hover:text-white hover:bg-white/10"
              aria-label="Close Pro Studio"
            >
              <X size={16} />
            </button>
          </div>

          {/* Tabs (2 rows x 3 cols for crisp readability) */}
          <div className="grid grid-cols-3 gap-1 p-2 border-b border-white/10 bg-[#171920]">
            {[
              { id: 'mockups', label: 'Mockups', icon: Laptop },
              { id: 'photofx', label: 'Photo FX', icon: Droplets },
              { id: 'fishbone', label: 'Fishbone 5M', icon: GitBranch },
              { id: 'cert', label: 'Sertifikat', icon: Award },
              { id: 'stamp', label: 'Stamp 360°', icon: Stamp },
              { id: 'widgets', label: 'Widgets', icon: Layers },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as ProTab)}
                className={cn(
                  'flex items-center justify-center gap-1.5 py-1.5 px-1.5 rounded-lg text-[10px] font-semibold transition-colors',
                  tab === t.id ? 'bg-violet-600 text-white shadow' : 'text-white/60 hover:text-white hover:bg-white/5'
                )}
              >
                <t.icon size={13} />
                {t.label}
              </button>
            ))}
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-4 cv-scroll-dark">
            {/* TAB 1: 3D DEVICE MOCKUPS */}
            {tab === 'mockups' && (
              <div className="space-y-3.5">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55 mb-2">Pilih Perangkat 3D</p>
                  <div className="grid grid-cols-2 gap-2">
                    {MOCKUP_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setMockupPreset(p.id)}
                        className={cn(
                          'p-2.5 rounded-xl border text-left transition-all flex items-start gap-2',
                          mockupPreset === p.id
                            ? 'bg-violet-600/25 border-violet-400 text-white'
                            : 'bg-white/[0.03] border-white/10 text-white/75 hover:bg-white/[0.07]'
                        )}
                      >
                        <p.icon size={18} className="shrink-0 mt-0.5 text-cyan-300" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{p.label}</div>
                          <div className="text-[10px] text-white/55">{p.hint}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55 mb-1.5">Sumber Layar</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setMockupSource('active-slide')}
                      className={cn(
                        'py-2 px-2.5 rounded-lg text-xs font-semibold border transition-colors',
                        mockupSource === 'active-slide'
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                          : 'bg-white/[0.03] border-white/10 text-white/65'
                      )}
                    >
                      Slide Aktif Ini
                    </button>
                    <button
                      type="button"
                      onClick={() => setMockupSource('selected-image')}
                      className={cn(
                        'py-2 px-2.5 rounded-lg text-xs font-semibold border transition-colors',
                        mockupSource === 'selected-image'
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                          : 'bg-white/[0.03] border-white/10 text-white/65'
                      )}
                    >
                      Foto Terpilih
                    </button>
                  </div>
                </div>

                {mockupPreset === 'browser-frame' && (
                  <div>
                    <label className="text-[11px] text-white/60 block mb-1">URL Address Bar</label>
                    <input
                      value={browserUrl}
                      onChange={(e) => setBrowserUrl(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-black/30 border border-white/15 text-xs text-white outline-none focus:border-cyan-400"
                    />
                  </div>
                )}

                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void handleInsertMockup()}
                  className="w-full h-10 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 hover:brightness-110 font-semibold text-xs text-white flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {busy === 'mockup' ? <Loader2 size={15} className="animate-spin" /> : <Laptop size={15} />}
                  Render & Pasang Mockup 3D
                </button>
                <p className="text-[11px] text-white/50 leading-relaxed">
                  Layar otomatis di-warp dengan homografi 4-sudut 3D sehingga pas di bezel miring MacBook, iPhone, atau iPad.
                </p>
              </div>
            )}

            {/* TAB 2: PHOTO FX (DUOTONE, FADE, CUTOUT, FRAME RINGS) */}
            {tab === 'photofx' && (
              <div className="space-y-4">
                <div
                  className={cn(
                    'p-2.5 rounded-xl border text-xs flex items-center gap-2',
                    selectedMedia
                      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100'
                      : 'bg-amber-500/10 border-amber-400/30 text-amber-100'
                  )}
                >
                  <CheckCircle2 size={15} className="shrink-0" />
                  <span className="truncate">
                    {selectedMedia
                      ? `Terpilih: ${selectedMedia.name || selectedMedia.type}`
                      : 'Klik foto atau frame di kanvas dulu'}
                  </span>
                </div>

                {/* Duotone Presets */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">Duotone Editorial</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {DUOTONE_PRESETS.map((d) => (
                      <button
                        key={d.label}
                        type="button"
                        disabled={!selectedMedia || busy !== null}
                        onClick={() => {
                          setShadowHex(d.shadow)
                          setHighlightHex(d.highlight)
                          setFadeColorHex(d.fade)
                          void handlePhotoFx(
                            { duotone: { shadowColor: d.shadow, highlightColor: d.highlight, intensity: 1 } },
                            `Duotone ${d.label}`
                          )
                        }}
                        className="p-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-left flex items-center gap-2 disabled:opacity-40"
                      >
                        <span
                          className="w-5 h-5 rounded-full shrink-0 border border-white/25"
                          style={{ background: `linear-gradient(135deg, ${d.shadow}, ${d.highlight})` }}
                        />
                        <span className="text-[11px] font-medium truncate">{d.label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <label className="text-[10px] text-white/60 flex items-center gap-1">
                      Shadow <input type="color" value={shadowHex} onChange={(e) => setShadowHex(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer" />
                    </label>
                    <label className="text-[10px] text-white/60 flex items-center gap-1">
                      Highlight <input type="color" value={highlightHex} onChange={(e) => setHighlightHex(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer" />
                    </label>
                    <button
                      type="button"
                      disabled={!selectedMedia || busy !== null}
                      onClick={() =>
                        void handlePhotoFx(
                          { duotone: { shadowColor: shadowHex, highlightColor: highlightHex, intensity: 1 } },
                          'Custom Duotone'
                        )
                      }
                      className="ml-auto px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-[11px] font-semibold disabled:opacity-40"
                    >
                      Terapkan
                    </button>
                  </div>
                </div>

                {/* Fade-to-Color & Soft Alpha Feather */}
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">Fade Tepi & Lebur ke Warna</p>
                  <div className="grid grid-cols-4 gap-1">
                    {(['bottom', 'top', 'left', 'right'] as const).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => setFadeDir(dir)}
                        className={cn(
                          'py-1.5 rounded-lg text-[11px] font-semibold capitalize border',
                          fadeDir === dir ? 'bg-cyan-500/25 border-cyan-400 text-white' : 'bg-white/[0.03] border-white/10 text-white/60'
                        )}
                      >
                        {dir}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!selectedMedia || busy !== null}
                      onClick={() =>
                        void handlePhotoFx(
                          {
                            ...(fadeDir === 'bottom' ? { fadeBottom: 0.42 } : {}),
                            ...(fadeDir === 'top' ? { fadeTop: 0.42 } : {}),
                            ...(fadeDir === 'left' ? { fadeLeft: 0.42 } : {}),
                            ...(fadeDir === 'right' ? { fadeRight: 0.42 } : {}),
                          },
                          'Alpha Feather'
                        )
                      }
                      className="flex-1 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold disabled:opacity-40"
                    >
                      Fade Transparan
                    </button>
                    <input type="color" value={fadeColorHex} onChange={(e) => setFadeColorHex(e.target.value)} className="w-7 h-7 bg-transparent cursor-pointer shrink-0" />
                    <button
                      type="button"
                      disabled={!selectedMedia || busy !== null}
                      onClick={() =>
                        void handlePhotoFx(
                          { fadeToColor: { color: fadeColorHex, direction: fadeDir, start: 0.25, end: 0.92 } },
                          'Fade ke Warna'
                        )
                      }
                      className="flex-1 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-[11px] font-semibold disabled:opacity-40"
                    >
                      Lebur Warna
                    </button>
                  </div>
                </div>

                {/* Solid Background Knockout */}
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55 flex items-center gap-1.5">
                    <Eraser size={13} /> Hapus Latar Solid (Lokal)
                  </p>
                  <div className="flex items-center gap-2">
                    <input type="color" value={cutoutColor} onChange={(e) => setCutoutColor(e.target.value)} className="w-7 h-7 bg-transparent cursor-pointer" />
                    <input
                      type="range"
                      min={10}
                      max={95}
                      value={cutoutTol}
                      onChange={(e) => setCutoutTol(Number(e.target.value))}
                      className="flex-1 accent-cyan-400"
                    />
                    <span className="text-[11px] w-8 text-right text-white/70">{cutoutTol}</span>
                    <button
                      type="button"
                      disabled={!selectedMedia || busy !== null}
                      onClick={() =>
                        void handlePhotoFx(
                          { removeSolidBg: { color: cutoutColor, tolerance: cutoutTol } },
                          'Hapus Latar'
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold disabled:opacity-40"
                    >
                      Hapus
                    </button>
                  </div>
                </div>

                {/* Frame Concentric Rings & Focal Zoom */}
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55 flex items-center gap-1.5">
                    <Focus size={13} /> Frame Rings & Zoom Fokus
                  </p>
                  <div className="flex items-center gap-2">
                    <input type="color" value={ringColor} onChange={(e) => setRingColor(e.target.value)} className="w-7 h-7 bg-transparent cursor-pointer" />
                    <button
                      type="button"
                      disabled={!selectedMedia || selectedMedia.type !== 'frame'}
                      onClick={() => handleAddFrameRings(false)}
                      className="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold disabled:opacity-40"
                    >
                      +1 Ring
                    </button>
                    <button
                      type="button"
                      disabled={!selectedMedia || selectedMedia.type !== 'frame'}
                      onClick={() => handleAddFrameRings(true)}
                      className="flex-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold disabled:opacity-40"
                    >
                      +Double Ring
                    </button>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-white/60">
                      <span>Zoom: {frameZoom.toFixed(2)}×</span>
                      <span>Fokus Y: {Math.round(frameFocalY * 100)}%</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input type="range" min={1.05} max={2.6} step={0.05} value={frameZoom} onChange={(e) => setFrameZoom(Number(e.target.value))} className="flex-1 accent-violet-400" />
                      <input type="range" min={0.1} max={0.9} step={0.05} value={frameFocalY} onChange={(e) => setFrameFocalY(Number(e.target.value))} className="flex-1 accent-cyan-400" />
                    </div>
                    <button
                      type="button"
                      disabled={!selectedMedia || selectedMedia.type !== 'frame' || busy !== null}
                      onClick={() => void handleFrameZoomCrop()}
                      className="w-full py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-[11px] font-semibold disabled:opacity-40"
                    >
                      Terapkan Crop Fokus Frame
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* TAB: FISHBONE 5M + 5-WHY BUILDER */}
            {tab === 'fishbone' && (
              <NaixteFishboneTab callProApi={callProApi} busy={busy} setBusy={setBusy} />
            )}

            {/* TAB: CERTIFICATE BUILDER & BULK CSV MAIL-MERGE */}
            {tab === 'cert' && (
              <NaixteCertificateTab callProApi={callProApi} busy={busy} setBusy={setBusy} />
            )}

            {/* TAB 3: 360° CIRCULAR STAMP */}
            {tab === 'stamp' && (
              <div className="space-y-3">
                <div className="flex justify-center py-3 rounded-xl bg-black/25 border border-white/10">
                  <img src={stampPreviewUrl} alt="Circular stamp preview" className="w-40 h-40 object-contain" />
                </div>
                <div className="space-y-2">
                  <div>
                    <label className="text-[11px] text-white/60 block mb-1">Teks Lingkaran 360°</label>
                    <input value={stampRing} onChange={(e) => setStampRing(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-black/30 border border-white/15 text-xs outline-none focus:border-cyan-400" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] text-white/60 block mb-1">Teks Tengah</label>
                      <input value={stampCenter} onChange={(e) => setStampCenter(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-black/30 border border-white/15 text-xs outline-none focus:border-cyan-400" />
                    </div>
                    <div>
                      <label className="text-[11px] text-white/60 block mb-1">Subteks</label>
                      <input value={stampSub} onChange={(e) => setStampSub(e.target.value)} className="w-full h-9 px-2.5 rounded-lg bg-black/30 border border-white/15 text-xs outline-none focus:border-cyan-400" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <label className="text-[11px] text-white/65 flex items-center gap-1.5">
                      Bg <input type="color" value={stampBg} onChange={(e) => setStampBg(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer" />
                    </label>
                    <label className="text-[11px] text-white/65 flex items-center gap-1.5">
                      Teks <input type="color" value={stampText} onChange={(e) => setStampText(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer" />
                    </label>
                    <label className="text-[11px] text-white/65 flex items-center gap-1.5">
                      Ulang
                      <select value={stampRepeat} onChange={(e) => setStampRepeat(Number(e.target.value))} className="bg-black/40 border border-white/15 rounded px-1.5 py-1 text-xs">
                        <option value={2}>2×</option>
                        <option value={3}>3×</option>
                        <option value={4}>4×</option>
                      </select>
                    </label>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleInsertStamp}
                  className="w-full h-10 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-500 hover:brightness-110 font-semibold text-xs text-white flex items-center justify-center gap-2"
                >
                  <Stamp size={15} /> Tambah Stempel 360° ke Kanvas
                </button>
              </div>
            )}

            {/* TAB 4: BRAND ICONS, STICKER TEXT, CHIPS, WATERMARK, GRAIN, GOLDEN CIRCLE */}
            {tab === 'widgets' && (
              <div className="space-y-4">
                {/* Brand Icons */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">Ikon Sosial & Brand</p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIconBrandMode((v) => !v)}
                        className={cn(
                          'px-2 py-0.5 rounded text-[10px] font-semibold border',
                          iconBrandMode ? 'bg-pink-500/20 border-pink-400 text-pink-200' : 'bg-white/5 border-white/15 text-white/60'
                        )}
                      >
                        {iconBrandMode ? 'Warna Resmi' : 'Custom'}
                      </button>
                      {!iconBrandMode && (
                        <input type="color" value={iconCustomColor} onChange={(e) => setIconCustomColor(e.target.value)} className="w-5 h-5 bg-transparent cursor-pointer" />
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {PRO_BRAND_ICONS.map((ic) => (
                      <button
                        key={ic.id}
                        type="button"
                        onClick={() => handleInsertBrandIcon(ic.id)}
                        className="p-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 flex flex-col items-center gap-1"
                        title={`Tambah ikon ${ic.label}`}
                      >
                        <img src={buildBrandIconBrowser(ic.id, iconBrandMode, iconCustomColor)} alt={ic.label} className="w-7 h-7" />
                        <span className="text-[9px] text-white/70 truncate w-full text-center">{ic.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sticker Outline Text */}
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55 flex items-center gap-1.5">
                    <Wand2 size={13} /> Sticker Outline Text
                  </p>
                  <div className="flex items-center gap-1.5">
                    <input value={stickerText} onChange={(e) => setStickerText(e.target.value)} className="flex-1 h-8 px-2 rounded-lg bg-black/30 border border-white/15 text-xs outline-none" />
                    <input type="color" value={stickerFill} onChange={(e) => setStickerFill(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer" title="Fill" />
                    <input type="color" value={stickerStroke} onChange={(e) => setStickerStroke(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer" title="Outline" />
                    <button type="button" onClick={handleInsertStickerText} className="px-2.5 h-8 rounded-lg bg-violet-600 hover:bg-violet-500 text-[11px] font-semibold">
                      Tambah
                    </button>
                  </div>
                </div>

                {/* Auto-Wrap Chip Pills */}
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55 flex items-center gap-1.5">
                    <Tag size={13} /> Auto-Wrap Pill Chips
                  </p>
                  <textarea
                    rows={2}
                    value={chipsInput}
                    onChange={(e) => setChipsInput(e.target.value)}
                    placeholder="Pisahkan dengan koma..."
                    className="w-full p-2 rounded-lg bg-black/30 border border-white/15 text-xs outline-none resize-none"
                  />
                  <button type="button" onClick={handleInsertChipGroup} className="w-full py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold">
                    + Pasang Deretan Pill ke Kanvas
                  </button>
                </div>

                {/* Overlays & Quick Editorial Slide */}
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">Efek Kanvas & Framework</p>
                  <div className="flex items-center gap-1.5">
                    <input value={watermarkText} onChange={(e) => setWatermarkText(e.target.value)} placeholder="Teks watermark" className="flex-1 h-8 px-2 rounded-lg bg-black/30 border border-white/15 text-xs outline-none" />
                    <button type="button" onClick={handleInsertWatermark} className="px-2.5 h-8 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-semibold">
                      Watermark
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void handleInsertFilmGrain()}
                      className="py-2 px-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-semibold flex items-center justify-center gap-1.5"
                    >
                      {busy === 'grain' ? <Loader2 size={13} className="animate-spin" /> : <Film size={13} className="text-amber-300" />}
                      Film Grain
                    </button>
                    <div className="flex items-center gap-1">
                      <input type="color" value={ribbonColor} onChange={(e) => setRibbonColor(e.target.value)} className="w-6 h-6 bg-transparent cursor-pointer shrink-0" />
                      <button
                        type="button"
                        onClick={handleInsertRibbon}
                        className="flex-1 py-2 px-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-semibold flex items-center justify-center gap-1"
                      >
                        <Waves size={13} className="text-cyan-300" /> Pita Bezier
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleAppendGoldenCircle()}
                    className="w-full py-2 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 text-[11px] font-semibold flex items-center justify-center gap-1.5"
                  >
                    {busy === 'golden' ? <Loader2 size={13} className="animate-spin" /> : <CircleDot size={13} />}
                    + Tambah Slide Golden Circle (Why/How/What)
                  </button>
                </div>
              </div>
            )}
          </div>
        </aside>,
        document.body
      )}
    </>
  )
}
