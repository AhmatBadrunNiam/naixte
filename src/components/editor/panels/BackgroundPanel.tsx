'use client'

import { useMemo, useRef, useState } from 'react'
import { RotateCcw, Search, Upload, X } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { GRADIENT_PRESETS, SOLID_SWATCHES } from '@/lib/editor-utils'
import { ColorPicker } from './color-picker'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

interface TexturePreset {
  id: string
  label: string
  tags: string
  fallback: string
  svg: string
}

function toSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

const TEXTURE_PRESETS: TexturePreset[] = [
  {
    id: 'warm-paper',
    label: 'Warm Paper',
    tags: 'paper ivory cream minimal light',
    fallback: '#FAF6F0',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><radialGradient id="g" cx="30%" cy="20%" r="90%"><stop offset="0%" stop-color="#FFFDF9"/><stop offset="100%" stop-color="#EFE7DA"/></radialGradient><pattern id="p" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="4" cy="6" r="0.8" fill="#B8A992" opacity="0.22"/><circle cx="16" cy="18" r="0.7" fill="#A99982" opacity="0.18"/></pattern></defs><rect width="800" height="450" fill="url(#g)"/><rect width="800" height="450" fill="url(#p)"/></svg>`,
  },
  {
    id: 'blueprint-grid',
    label: 'Studio Grid',
    tags: 'grid blueprint light clean diagram',
    fallback: '#F8FAFC',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><pattern id="sm" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M 20 0 L 0 0 0 20" fill="none" stroke="#CBD5E1" stroke-width="0.7" opacity="0.6"/></pattern><pattern id="lg" width="100" height="100" patternUnits="userSpaceOnUse"><rect width="100" height="100" fill="url(#sm)"/><path d="M 100 0 L 0 0 0 100" fill="none" stroke="#94A3B8" stroke-width="1" opacity="0.45"/></pattern></defs><rect width="800" height="450" fill="#F8FAFC"/><rect width="800" height="450" fill="url(#lg)"/></svg>`,
  },
  {
    id: 'dot-matrix',
    label: 'Dot Matrix',
    tags: 'dots minimal notebook whiteboard light',
    fallback: '#FFFFFF',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><pattern id="d" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="11" cy="11" r="1.4" fill="#94A3B8" opacity="0.48"/></pattern></defs><rect width="800" height="450" fill="#FFFFFF"/><rect width="800" height="450" fill="url(#d)"/></svg>`,
  },
  {
    id: 'marble-light',
    label: 'Soft Marble',
    tags: 'marble stone white luxury',
    fallback: '#F4F4F6',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><linearGradient id="m" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="50%" stop-color="#ECEEF2"/><stop offset="100%" stop-color="#F8F9FB"/></linearGradient></defs><rect width="800" height="450" fill="url(#m)"/><path d="M-20 120 Q 180 60 360 180 T 820 140" fill="none" stroke="#CBD5E1" stroke-width="3" opacity="0.45"/><path d="M-20 340 Q 240 240 480 320 T 840 260" fill="none" stroke="#94A3B8" stroke-width="2" opacity="0.3"/><path d="M120 -10 Q 320 180 640 460" fill="none" stroke="#CBD5E1" stroke-width="1.5" opacity="0.35"/></svg>`,
  },
  {
    id: 'warm-wood',
    label: 'Warm Wood',
    tags: 'wood brown organic texture',
    fallback: '#5D4037',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#6D4C41"/><stop offset="50%" stop-color="#5D4037"/><stop offset="100%" stop-color="#4E342E"/></linearGradient></defs><rect width="800" height="450" fill="url(#w)"/><g stroke="#3E2723" fill="none" opacity="0.28"><path d="M0 45 Q 240 25 500 50 T 800 40" stroke-width="5"/><path d="M0 125 Q 300 155 580 115 T 800 135" stroke-width="4"/><path d="M0 225 Q 200 195 450 235 T 800 215" stroke-width="6"/><path d="M0 325 Q 280 355 520 315 T 800 330" stroke-width="4"/><path d="M0 405 Q 220 385 520 415 T 800 395" stroke-width="5"/></g></svg>`,
  },
  {
    id: 'executive-navy-mesh',
    label: 'Navy Mesh',
    tags: 'dark navy corporate executive presentation',
    fallback: '#0D1B35',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><radialGradient id="a" cx="15%" cy="15%" r="65%"><stop offset="0%" stop-color="#1E4B8A"/><stop offset="100%" stop-color="#0A1428" stop-opacity="0"/></radialGradient><radialGradient id="b" cx="85%" cy="85%" r="60%"><stop offset="0%" stop-color="#0284C7" stop-opacity="0.45"/><stop offset="100%" stop-color="#0A1428" stop-opacity="0"/></radialGradient></defs><rect width="800" height="450" fill="#0B1528"/><rect width="800" height="450" fill="url(#a)"/><rect width="800" height="450" fill="url(#b)"/></svg>`,
  },
  {
    id: 'sunset-mesh',
    label: 'Warm Sunset',
    tags: 'sunset orange gold warm gradient mesh',
    fallback: '#FDE8D7',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><radialGradient id="s1" cx="20%" cy="20%" r="75%"><stop offset="0%" stop-color="#FDE68A"/><stop offset="100%" stop-color="#FDE68A" stop-opacity="0"/></radialGradient><radialGradient id="s2" cx="82%" cy="78%" r="70%"><stop offset="0%" stop-color="#FCA5A5"/><stop offset="100%" stop-color="#FCA5A5" stop-opacity="0"/></radialGradient></defs><rect width="800" height="450" fill="#FFF7ED"/><rect width="800" height="450" fill="url(#s1)"/><rect width="800" height="450" fill="url(#s2)"/></svg>`,
  },
  {
    id: 'aurora-dark',
    label: 'Aurora Glow',
    tags: 'aurora purple teal dark modern ai',
    fallback: '#131129',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><radialGradient id="au1" cx="25%" cy="25%" r="65%"><stop offset="0%" stop-color="#7630D7" stop-opacity="0.7"/><stop offset="100%" stop-color="#131129" stop-opacity="0"/></radialGradient><radialGradient id="au2" cx="80%" cy="30%" r="60%"><stop offset="0%" stop-color="#02C0CC" stop-opacity="0.55"/><stop offset="100%" stop-color="#131129" stop-opacity="0"/></radialGradient></defs><rect width="800" height="450" fill="#0F101E"/><rect width="800" height="450" fill="url(#au1)"/><rect width="800" height="450" fill="url(#au2)"/></svg>`,
  },
  {
    id: 'sage-mist',
    label: 'Sage Mist',
    tags: 'green sage botanical soft light',
    fallback: '#ECF3EC',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><linearGradient id="sg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#F4F8F4"/><stop offset="100%" stop-color="#DCE9DC"/></linearGradient></defs><rect width="800" height="450" fill="url(#sg)"/><circle cx="700" cy="70" r="180" fill="#A9C0A6" opacity="0.22"/><circle cx="110" cy="400" r="160" fill="#81C784" opacity="0.18"/></svg>`,
  },
  {
    id: 'soft-lavender',
    label: 'Lavender Cloud',
    tags: 'lavender blue pastel infographic light',
    fallback: '#EEF2FF',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><linearGradient id="lv" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#F1F5FF"/><stop offset="100%" stop-color="#E6E9FA"/></linearGradient></defs><rect width="800" height="450" fill="url(#lv)"/><circle cx="660" cy="360" r="200" fill="#C7D2FE" opacity="0.35"/></svg>`,
  },
  {
    id: 'dark-grid',
    label: 'Dark Blueprint',
    tags: 'dark grid tech blueprint slate',
    fallback: '#111827',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><pattern id="dg" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M 32 0 L 0 0 0 32" fill="none" stroke="#334155" stroke-width="0.8" opacity="0.55"/></pattern></defs><rect width="800" height="450" fill="#0F172A"/><rect width="800" height="450" fill="url(#dg)"/></svg>`,
  },
  {
    id: 'terrazzo-light',
    label: 'Terrazzo Pastel',
    tags: 'terrazzo pattern playful editorial',
    fallback: '#FAF6F1',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><defs><pattern id="tz" width="120" height="120" patternUnits="userSpaceOnUse"><polygon points="15,20 32,12 28,32" fill="#E0A899" opacity="0.55"/><polygon points="75,18 96,26 84,42" fill="#9EB8C7" opacity="0.55"/><polygon points="45,70 64,62 60,84 42,80" fill="#E7C888" opacity="0.6"/><polygon points="95,88 112,78 108,104" fill="#A9C0A6" opacity="0.6"/><circle cx="24" cy="95" r="5" fill="#C6B0CC" opacity="0.55"/></pattern></defs><rect width="800" height="450" fill="#FAF6F1"/><rect width="800" height="450" fill="url(#tz)"/></svg>`,
  },
]

const QUICK_COLORS = ['#FFFFFF', '#FAF7F2', '#0F172A', '#B91C1C', '#EAB308', '#15803D', '#0284C7', '#7630D7']

export function BackgroundPanel() {
  const page = useEditorStore((s) => s.pages[s.currentPage])
  const readOnly = useEditorStore((s) => s.readOnly)
  const editingMode = useEditorStore((s) => s.editingMode)
  const setBackground = useEditorStore((s) => s.setPageBackground)
  const setPanel = useEditorStore((s) => s.setPanel)
  const [query, setQuery] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const bg = page?.background

  const ensureEditable = (): boolean => {
    if (readOnly || editingMode === 'viewing' || page?.locked) {
      toast({
        title: page?.locked ? 'Page is locked' : 'View-only mode',
        variant: 'destructive',
      })
      return false
    }
    return true
  }

  const applySolid = (color: string) => {
    if (!ensureEditable()) return
    if (bg?.type === 'solid' && bg.color === color) return
    setBackground({ type: 'solid', color })
  }

  const applyGradient = (from: string, to: string, angle: number) => {
    if (!ensureEditable()) return
    if (bg?.type === 'gradient' && bg.from === from && bg.to === to && bg.angle === angle) return
    setBackground({ type: 'gradient', from, to, angle })
  }

  const applyTexture = (t: TexturePreset) => {
    if (!ensureEditable()) return
    setBackground({ type: 'image', src: toSvgDataUrl(t.svg), fallbackColor: t.fallback })
  }

  const onUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !ensureEditable()) return
    if (!file.type.startsWith('image/')) {
      toast({ title: 'Unsupported file type', description: 'Select a PNG, JPG, WebP, or SVG image.', variant: 'destructive' })
      return
    }
    if (file.size > 12 * 1024 * 1024) {
      toast({ title: 'Image too large', description: 'Background images must be under 12 MB.', variant: 'destructive' })
      return
    }
    const reader = new FileReader()
    reader.onerror = () => {
      toast({ title: 'Could not read image file', variant: 'destructive' })
    }
    reader.onload = () => {
      const raw = reader.result
      if (typeof raw !== 'string') return
      if (file.type === 'image/svg+xml' || raw.length <= 420_000) {
        setBackground({ type: 'image', src: raw, fallbackColor: '#FFFFFF' })
        return
      }
      // Downscale oversized raster backdrops so autosave payloads remain fast and reliable
      const img = new Image()
      img.onerror = () => {
        toast({ title: 'Could not decode image file', variant: 'destructive' })
      }
      img.onload = () => {
        const maxSide = 1920
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
        const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale))
        const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          setBackground({ type: 'image', src: raw, fallbackColor: '#FFFFFF' })
          return
        }
        ctx.drawImage(img, 0, 0, w, h)
        const optimized = canvas.toDataURL('image/jpeg', 0.86)
        setBackground({ type: 'image', src: optimized, fallbackColor: '#FFFFFF' })
      }
      img.src = raw
    }
    reader.readAsDataURL(file)
  }

  const filteredTextures = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return TEXTURE_PRESETS
    return TEXTURE_PRESETS.filter(
      (t) => t.label.toLowerCase().includes(q) || t.tags.toLowerCase().includes(q)
    )
  }, [query])

  return (
    <div className="flex flex-col h-full bg-[#16181D] text-[#EDEEF2]">
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.07] shrink-0">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm">Replace</h3>
          <button
            onClick={() => setPanel(null)}
            aria-label="Close Replace panel"
            className="flex h-7 w-7 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>

        {/* Search backgrounds (Canva Replace top search) */}
        <div className="flex items-center gap-2 h-9 rounded-lg bg-white/[0.06] border border-white/10 px-2.5 mt-2.5">
          <Search size={13} className="text-white/40 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="bg-transparent outline-none text-[12px] text-white w-full placeholder:text-white/35"
            placeholder="Search backgrounds…"
            aria-label="Search backgrounds"
          />
        </div>

        {/* Quick solid color circles (matching Canva Image 3) */}
        <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
          <ColorPicker
            value={bg?.type === 'solid' ? bg.color : '#FFFFFF'}
            onChange={(color) => applySolid(color)}
            label="Custom background color"
          />
          {QUICK_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => applySolid(c)}
              className={cn(
                'h-6 w-6 rounded-full border border-white/20 hover:scale-110 transition-transform cursor-pointer',
                bg?.type === 'solid' && bg.color === c && 'ring-2 ring-[#02C0CC] ring-offset-1 ring-offset-[#16181D]'
              )}
              style={{ background: c }}
              aria-label={`Background ${c}`}
              title={c}
            />
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto cv-scroll-dark p-4 space-y-5">
        {/* Upload custom image or reset to white */}
        <div className="flex gap-2">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onUploadFile} />
          <button
            onClick={() => fileRef.current?.click()}
            className="flex-1 h-9 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/10 text-[11.5px] font-semibold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Upload size={13} /> Upload image
          </button>
          <button
            onClick={() => applySolid('#FFFFFF')}
            className="h-9 px-3 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/10 text-[11.5px] text-white/70 hover:text-white flex items-center gap-1 transition-colors cursor-pointer"
            title="Reset to plain white"
          >
            <RotateCcw size={12} /> Reset
          </button>
        </div>

        {/* Textured & Studio Backgrounds (3-column Canva Replace gallery) */}
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50 mb-2">Textures & Backdrops</h4>
          <div className="grid grid-cols-3 gap-2">
            {filteredTextures.map((t) => {
              const url = toSvgDataUrl(t.svg)
              const active = bg?.type === 'image' && bg.src === url
              return (
                <button
                  key={t.id}
                  onClick={() => applyTexture(t)}
                  title={t.label}
                  aria-label={`Background ${t.label}`}
                  className={cn(
                    'group relative h-16 rounded-lg overflow-hidden border transition-all cursor-pointer',
                    active ? 'border-[#02C0CC] ring-2 ring-[#02C0CC]/50' : 'border-white/15 hover:border-white/40 hover:scale-[1.03]'
                  )}
                  style={{ backgroundColor: t.fallback, backgroundImage: `url("${url}")`, backgroundSize: 'cover' }}
                >
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1 py-0.5 text-[9px] font-medium text-white truncate">
                    {t.label}
                  </span>
                </button>
              )
            })}
          </div>
          {!filteredTextures.length && (
            <p className="text-[11px] text-white/40 text-center py-3">No backdrops match &ldquo;{query}&rdquo;.</p>
          )}
        </div>

        {/* Gradients */}
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50 mb-2">Gradients</h4>
          <div className="grid grid-cols-3 gap-2">
            {GRADIENT_PRESETS.map((g, i) => (
              <button
                key={i}
                onClick={() => applyGradient(g.from, g.to, g.angle)}
                className={cn(
                  'h-14 rounded-lg border border-white/15 hover:scale-[1.03] transition-transform cursor-pointer',
                  bg?.type === 'gradient' && bg.from === g.from && bg.to === g.to && 'ring-2 ring-[#02C0CC] ring-offset-1 ring-offset-[#16181D]'
                )}
                style={{ background: `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})` }}
                aria-label={`Gradient ${g.from} to ${g.to}`}
              />
            ))}
          </div>
        </div>

        {/* Full Solid palette */}
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50 mb-2">Solid colors</h4>
          <div className="grid grid-cols-8 gap-1.5">
            {SOLID_SWATCHES.map((c) => (
              <button
                key={c}
                onClick={() => applySolid(c)}
                className={cn(
                  'h-6 w-6 rounded-md border border-white/15 hover:scale-110 transition-transform cursor-pointer',
                  bg?.type === 'solid' && bg.color === c && 'ring-2 ring-[#02C0CC] ring-offset-1 ring-offset-[#16181D]'
                )}
                style={{ background: c }}
                aria-label={`Background ${c}`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
