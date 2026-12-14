'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { BookMarked, Wand2, Check, Plus, Palette, ImagePlus, Trash2, Layers, Type, CloudOff, Cloud, Shuffle, X } from 'lucide-react'
import { useEditorStore, selectedElements } from '@/store/editor-store'
import { PanelShell } from './panel-shell'
import { DEFAULT_BRAND, type BrandKit } from '@/lib/types'
import { createImageElement } from '@/lib/types'
import { FONTS } from '@/lib/editor-utils'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

const BRAND_KEY = 'naixte:brandkit'
const MAX_LOGO_DATA_URL_BYTES = 420_000

/** v0.17 (Wave 2): a server-side kit row (GET /api/brand-kits) */
interface ServerBrandKit extends BrandKit {
  id: string
  name: string
  updatedAt?: string
}

/** Resize & compress an uploaded logo to stay comfortably under server 600 KB limit. */
async function compressLogoFile(file: File): Promise<{ src: string; w: number; h: number }> {
  const raw = await new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(new Error('read failed'))
    r.readAsDataURL(file)
  })
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new window.Image()
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('invalid image'))
    el.src = raw
  })
  const w = img.naturalWidth || 240
  const h = img.naturalHeight || 240
  const allowedRaw = /^data:image\/(png|jpeg|webp|gif);base64,/i.test(raw)
  if (allowedRaw && raw.length <= MAX_LOGO_DATA_URL_BYTES && Math.max(w, h) <= 640) {
    return { src: raw, w, h }
  }
  const scale = Math.min(1, 640 / Math.max(w, h))
  const cw = Math.max(1, Math.round(w * scale))
  const ch = Math.max(1, Math.round(h * scale))
  const canvas = document.createElement('canvas')
  canvas.width = cw
  canvas.height = ch
  const ctx = canvas.getContext('2d')
  if (!ctx) return { src: raw, w, h }
  ctx.drawImage(img, 0, 0, cw, ch)
  // Prefer PNG for alpha crispness if small enough; fall back to WebP/JPEG
  const png = canvas.toDataURL('image/png')
  if (png.length <= MAX_LOGO_DATA_URL_BYTES) return { src: png, w: cw, h: ch }
  for (const q of [0.88, 0.72, 0.55]) {
    const webp = canvas.toDataURL('image/webp', q)
    if (webp.startsWith('data:image/webp') && webp.length <= MAX_LOGO_DATA_URL_BYTES) {
      return { src: webp, w: cw, h: ch }
    }
  }
  const jpeg = canvas.toDataURL('image/jpeg', 0.8)
  return { src: jpeg, w: cw, h: ch }
}

/** Canva Brand panel — colors, palettes, fonts, logos + apply-brand-style.
 *  v0.17 (Wave 2): kits live SERVER-SIDE (account or anon attribution,
 *  following the browser across devices); localStorage stays as the
 *  offline fallback and write-behind cache. */
export function BrandPanel() {
  const state = useEditorStore()
  const brand = state.brand
  const readOnly = state.readOnly
  const pagesCount = state.pages.length
  const setBrand = state.setBrand
  const updateElements = state.updateElements
  const applyBrandStyle = state.applyBrandStyle
  const shuffleBrandPalette = state.shuffleBrandPalette
  const selected = selectedElements(state)
  const logoInputRef = useRef<HTMLInputElement>(null)

  const [local, setLocal] = useState<BrandKit>(() => {
    if (typeof window === 'undefined') return brand ?? DEFAULT_BRAND
    try {
      const saved = localStorage.getItem(BRAND_KEY)
      if (saved) return { ...DEFAULT_BRAND, ...JSON.parse(saved) }
    } catch { /* ignore */ }
    return brand ?? DEFAULT_BRAND
  })

  // ── v0.17 (Wave 2): server-side kit state ──
  const [kits, setKits] = useState<ServerBrandKit[]>([])
  const [activeKitId, setActiveKitId] = useState<string | null>(null)
  const [synced, setSynced] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [creatingKit, setCreatingKit] = useState(false)
  const [newKitName, setNewKitName] = useState('')
  const [busyKit, setBusyKit] = useState(false)

  // load kits on mount — server wins when it has any
  useEffect(() => {
    let active = true
    fetch('/api/brand-kits', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { kits: [] }))
      .then((b: { kits?: ServerBrandKit[] }) => {
        if (!active) return
        const serverKits = b.kits ?? []
        setKits(serverKits)
        if (serverKits.length) {
          const newest = serverKits[0]
          setActiveKitId(newest.id)
          const merged = { ...DEFAULT_BRAND, ...newest }
          setLocal(merged)
          useEditorStore.getState().setBrand(merged)
          try { localStorage.setItem(BRAND_KEY, JSON.stringify(merged)) } catch { /* ignore */ }
        }
      })
      .catch(() => { /* offline — localStorage kit stays active */ })
      .finally(() => {
        if (active) setLoaded(true)
      })
    return () => { active = false }
  }, [])

  // debounced server sync for the active kit
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (syncTimer.current) clearTimeout(syncTimer.current)
  }, [])

  const pushToServer = useCallback((kit: BrandKit, id: string | null, name: string) => {
    if (syncTimer.current) clearTimeout(syncTimer.current)
    setSynced(false)
    syncTimer.current = setTimeout(async () => {
      try {
        const payload = JSON.stringify({
          name,
          colors: kit.colors,
          palettes: kit.palettes ?? [],
          headingFont: kit.headingFont,
          bodyFont: kit.bodyFont,
          logos: kit.logos ?? [],
        })
        let ok = false
        if (id) {
          const res = await fetch(`/api/brand-kits?id=${encodeURIComponent(id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: payload,
          })
          if (res.status === 404) {
            // kit vanished (another device deleted it) — recreate
            const made = await fetch('/api/brand-kits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload })
            if (made.ok) {
              const created = (await made.json()) as { id: string; name?: string }
              setActiveKitId(created.id)
              setKits((ks) => [{ ...kit, id: created.id, name: created.name ?? name }, ...ks.filter((k) => k.id !== id)])
              ok = true
            }
          } else {
            ok = res.ok
          }
        } else {
          const res = await fetch('/api/brand-kits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload })
          if (res.ok) {
            const created = (await res.json()) as { id: string; name: string }
            setActiveKitId(created.id)
            setKits((ks) => [{ ...kit, id: created.id, name: created.name }, ...ks])
            ok = true
          }
        }
        setSynced(ok)
        if (!ok) {
          toast({ title: 'Could not sync brand kit to server', description: 'Saved locally in this browser.', variant: 'destructive' })
        }
      } catch {
        setSynced(false) // offline — cache stays in localStorage
      }
    }, 800)
  }, [])

  const activeKitName = kits.find((k) => k.id === activeKitId)?.name ?? 'My brand'
  const persist = (b: BrandKit) => {
    setLocal(b)
    setBrand(b)
    if (activeKitId) {
      setKits((ks) => ks.map((k) => (k.id === activeKitId ? { ...k, ...b } : k)))
    }
    try { localStorage.setItem(BRAND_KEY, JSON.stringify(b)) } catch { /* ignore */ }
    if (loaded) pushToServer(b, activeKitId, activeKitName)
  }

  const createKit = async () => {
    const trimmed = newKitName.trim()
    if (!trimmed || busyKit) return
    setBusyKit(true)
    try {
      const res = await fetch('/api/brand-kits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed.slice(0, 60),
          colors: local.colors,
          palettes: local.palettes ?? [],
          headingFont: local.headingFont,
          bodyFont: local.bodyFont,
          logos: local.logos ?? [],
        }),
      })
      if (res.ok) {
        const created = (await res.json()) as { id: string; name: string }
        setKits((ks) => [{ ...local, id: created.id, name: created.name }, ...ks])
        setActiveKitId(created.id)
        setCreatingKit(false)
        setNewKitName('')
        setSynced(true)
        toast({ title: `Brand kit "${created.name}" created` })
      } else {
        toast({ title: 'Could not create the kit', variant: 'destructive' })
      }
    } catch {
      toast({ title: 'Network error while creating brand kit', variant: 'destructive' })
    } finally {
      setBusyKit(false)
    }
  }

  const deleteActiveKit = async () => {
    if (!activeKitId || busyKit) return
    setBusyKit(true)
    try {
      const res = await fetch(`/api/brand-kits?id=${encodeURIComponent(activeKitId)}`, { method: 'DELETE' })
      if (res.ok) {
        const remaining = kits.filter((k) => k.id !== activeKitId)
        setKits(remaining)
        const nextBrand = remaining.length ? { ...DEFAULT_BRAND, ...remaining[0] } : DEFAULT_BRAND
        setActiveKitId(remaining.length ? remaining[0].id : null)
        setLocal(nextBrand)
        useEditorStore.getState().setBrand(nextBrand)
        try { localStorage.setItem(BRAND_KEY, JSON.stringify(nextBrand)) } catch { /* ignore */ }
        toast({ title: 'Brand kit deleted' })
      } else {
        toast({ title: 'Could not delete brand kit', variant: 'destructive' })
      }
    } catch {
      toast({ title: 'Network error while deleting brand kit', variant: 'destructive' })
    } finally {
      setBusyKit(false)
    }
  }

  const setColor = (i: number, c: string) => {
    const colors = [...local.colors]
    colors[i] = c
    persist({ ...local, colors })
  }

  const applyColor = (c: string) => {
    if (readOnly) return
    if (!selected.length) {
      toast({ title: 'Select an element first' })
      return
    }
    const fillIds: string[] = []
    const strokeIds: string[] = []
    const tableIds: string[] = []
    let stickerOnly = false
    for (const el of selected) {
      if (el.locked) continue
      if (el.type === 'text' || ['rect', 'ellipse', 'triangle', 'star', 'polygon', 'path'].includes(el.type)) {
        fillIds.push(el.id)
      } else if (el.type === 'line' || el.type === 'stroke') {
        strokeIds.push(el.id)
      } else if (el.type === 'table') {
        tableIds.push(el.id)
      } else if (el.type === 'sticker') {
        stickerOnly = true
      }
    }
    if (fillIds.length) updateElements(fillIds, { fill: c })
    if (strokeIds.length) updateElements(strokeIds, { stroke: c })
    if (tableIds.length) updateElements(tableIds, { headerFill: c })
    if (fillIds.length || strokeIds.length || tableIds.length) {
      toast({ title: 'Brand colour applied' })
    } else if (stickerOnly) {
      toast({ title: 'Stickers keep their own colours' })
    }
  }

  const applyFont = (family: string, heading: boolean) => {
    if (readOnly) return
    const texts = selected.filter((e) => e.type === 'text' && !e.locked)
    if (!texts.length) {
      toast({ title: 'Select a text element first' })
      return
    }
    updateElements(texts.map((t) => t.id), { fontFamily: family, bold: heading })
    toast({ title: `Brand ${heading ? 'heading' : 'body'} font applied` })
  }

  /** Atomic 1-Undo-step brand restyle for current page or entire deck */
  const handleApplyBrand = (scope: 'page' | 'deck') => {
    if (readOnly) return
    const res = applyBrandStyle(local, scope)
    if (!res.pagesTouched) {
      toast({ title: 'Slide already matches your brand kit' })
      return
    }
    toast({
      title: scope === 'deck' ? `Brand applied across ${res.pagesTouched} slides` : 'Brand style applied to page',
      description: `${res.recoloured} recoloured, ${res.refonted} refonted. Press Ctrl+Z to undo.`,
    })
  }

  /** Atomic 1-Undo-step palette rotation across current slide */
  const handleShufflePalette = () => {
    if (readOnly) return
    const changed = shuffleBrandPalette(local.colors)
    if (!changed) {
      toast({ title: 'Add colour elements on this slide to shuffle' })
      return
    }
    toast({ title: `Shuffled brand palette (${changed} updates)` })
  }

  const savePalette = () => {
    const palettes = [local.colors, ...(local.palettes ?? [])].slice(0, 8)
    persist({ ...local, palettes })
    toast({ title: 'Palette saved to Brand Kit' })
  }

  const addLogo = async (file: File) => {
    try {
      const { src, w, h } = await compressLogoFile(file)
      persist({ ...local, logos: [src, ...(local.logos ?? [])].slice(0, 8) })
      if (!readOnly) {
        const s = useEditorStore.getState()
        const scale = Math.min((s.width * 0.25) / Math.max(1, w), 1)
        s.addElement(
          createImageElement(src, w, h, {
            x: 40, y: 40,
            width: Math.round(w * scale),
            height: Math.round(h * scale),
          })
        )
        toast({ title: 'Logo saved & added to canvas' })
      } else {
        toast({ title: 'Logo saved to Brand Kit' })
      }
    } catch {
      toast({ title: 'Could not read logo file', variant: 'destructive' })
    }
  }

  const addLogoToCanvas = (src: string) => {
    if (readOnly) return
    const img = new window.Image()
    img.onload = () => {
      const s = useEditorStore.getState()
      const w = img.naturalWidth || 240
      const h = img.naturalHeight || 240
      const scale = Math.min((s.width * 0.25) / w, 1)
      s.addElement(
        createImageElement(src, w, h, {
          x: 40, y: 40,
          width: Math.round(w * scale),
          height: Math.round(h * scale),
        })
      )
    }
    img.src = src
  }

  return (
    <PanelShell title="Brand" subtitle="Your colours, fonts, palettes & logos.">
      {/* v0.17 (Wave 2): server-side kit selector + sync state */}
      <div className="mt-2 flex items-center gap-2">
        <select
          value={activeKitId ?? ''}
          onChange={(e) => {
            const kit = kits.find((k) => k.id === e.target.value)
            if (!kit) return
            setActiveKitId(kit.id)
            const merged = { ...DEFAULT_BRAND, ...kit }
            setLocal(merged)
            useEditorStore.getState().setBrand(merged)
            try { localStorage.setItem(BRAND_KEY, JSON.stringify(merged)) } catch { /* ignore */ }
          }}
          className="flex-1 min-w-0 h-9 rounded-xl bg-white/[0.05] border border-white/10 text-white text-[12px] px-2 outline-none focus:border-[#7630D7] [color-scheme:dark]"
          aria-label="Active brand kit"
        >
          <option value="">{activeKitId ? 'Choose a kit…' : 'My brand (unsaved)'}</option>
          {kits.map((k) => (
            <option key={k.id} value={k.id}>{k.name}</option>
          ))}
        </select>
        <button
          onClick={() => {
            setCreatingKit((v) => !v)
            setNewKitName('New brand kit')
          }}
          className="h-9 px-2.5 rounded-xl border border-white/12 bg-white/[0.05] hover:bg-[#7630D7] hover:border-transparent text-white/80 text-[11px] font-semibold shrink-0"
          aria-label="Create a new brand kit"
          title="New brand kit"
          disabled={busyKit}
        >
          <Plus size={13} />
        </button>
        {activeKitId && (
          <button
            onClick={() => { void deleteActiveKit() }}
            className="h-9 px-2.5 rounded-xl border border-white/12 bg-white/[0.05] hover:bg-red-500/20 hover:border-red-400/40 text-white/80 shrink-0 disabled:opacity-40"
            aria-label="Delete this brand kit"
            title="Delete kit"
            disabled={busyKit}
          >
            <Trash2 size={13} />
          </button>
        )}
        <span
          className={cn('shrink-0 flex items-center gap-1 text-[10px] font-semibold', synced ? 'text-white/35' : 'text-[#FFD166]')}
          title={synced ? 'Synced to your account' : 'Pending sync'}
        >
          {synced ? <Cloud size={12} /> : <CloudOff size={12} className="animate-pulse" />}
        </span>
      </div>
      {creatingKit && (
        <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-[#7630D7]/50 bg-white/[0.04] p-1.5">
          <input
            type="text"
            value={newKitName}
            onChange={(e) => setNewKitName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void createKit()
              if (e.key === 'Escape') setCreatingKit(false)
            }}
            placeholder="Brand kit name"
            maxLength={60}
            autoFocus
            className="flex-1 min-w-0 h-7 rounded-lg bg-white/[0.06] px-2 text-[12px] text-white outline-none focus:ring-1 focus:ring-[#7630D7]"
            aria-label="New brand kit name"
          />
          <button
            type="button"
            onClick={() => { void createKit() }}
            disabled={!newKitName.trim() || busyKit}
            className="h-7 px-2.5 rounded-lg bg-[#7630D7] hover:bg-[#8B5CF6] disabled:opacity-40 text-white text-[11px] font-semibold shrink-0"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setCreatingKit(false)}
            className="h-7 w-7 rounded-lg text-white/50 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0"
            aria-label="Cancel creating brand kit"
          >
            <X size={12} />
          </button>
        </div>
      )}
      <h4 className="mt-4 mb-2 text-xs font-semibold text-white/50 uppercase tracking-wide flex items-center gap-1.5">
        <BookMarked size={13} /> Brand colours
      </h4>
      <div className="grid grid-cols-5 gap-2">
        {local.colors.map((c, i) => (
          <div key={i} className="relative group">
            <label
              className="block w-full aspect-square rounded-full border-2 border-white/15 cursor-pointer overflow-hidden hover:scale-105 transition-transform"
              style={{ background: c }}
              title={`Brand colour ${i + 1}: ${c}`}
            >
              <input
                type="color"
                value={c}
                onChange={(e) => setColor(i, e.target.value)}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                aria-label={`Edit brand colour ${i + 1}`}
              />
            </label>
            <button
              onClick={() => applyColor(c)}
              className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-[#7630D7] text-white items-center justify-center hidden group-hover:flex hover:bg-[#8B5CF6] shadow-lg"
              aria-label={`Apply ${c} to selection`}
              title="Apply to selection"
            >
              <Check size={13} />
            </button>
          </div>
        ))}
      </div>
      <button onClick={savePalette} className="mt-2 text-[11px] text-white/50 hover:text-white inline-flex items-center gap-1">
        <Palette size={11} /> Save current colours as palette
      </button>

      {(local.palettes?.length ?? 0) > 0 && (
        <>
          <h4 className="mt-5 mb-2 text-xs font-semibold text-white/50 uppercase tracking-wide flex items-center gap-1.5">
            <Layers size={13} /> Palettes
          </h4>
          <div className="space-y-1.5">
            {local.palettes!.map((pal, pi) => (
              <div key={pi} className="group flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] p-1.5 hover:border-[#7630D7]/50 transition-colors">
                <div className="flex gap-1.5 flex-1">
                  {pal.map((c, ci) => (
                    <button
                      key={`${c}-${ci}`}
                      className="h-6 w-6 rounded-full border border-white/20 hover:scale-110 transition-transform"
                      style={{ background: c }}
                      onClick={() => applyColor(c)}
                      title={`Apply ${c}`}
                      aria-label={`Apply ${c}`}
                    />
                  ))}
                </div>
                <button
                  className="opacity-0 group-hover:opacity-100 text-white/40 hover:text-red-400"
                  onClick={() => persist({ ...local, palettes: local.palettes!.filter((_, i) => i !== pi) })}
                  aria-label="Delete palette"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <h4 className="mt-6 mb-2 text-xs font-semibold text-white/50 uppercase tracking-wide flex items-center gap-1.5">
        <Type size={13} /> Brand fonts
      </h4>
      <div className="space-y-2">
        <FontRow
          label="Heading"
          font={local.headingFont}
          onChange={(f) => persist({ ...local, headingFont: f })}
          onApply={() => applyFont(local.headingFont, true)}
        />
        <FontRow
          label="Body"
          font={local.bodyFont}
          onChange={(f) => persist({ ...local, bodyFont: f })}
          onApply={() => applyFont(local.bodyFont, false)}
        />
      </div>

      <h4 className="mt-6 mb-2 text-xs font-semibold text-white/50 uppercase tracking-wide flex items-center gap-1.5">
        <ImagePlus size={13} /> Logos
      </h4>
      <div className="grid grid-cols-4 gap-2">
        {(local.logos ?? []).map((src, i) => (
          <div key={i} className="group relative rounded-lg border border-white/10 bg-[#0F1015] aspect-square overflow-hidden">
            <button onClick={() => addLogoToCanvas(src)} className="w-full h-full flex items-center justify-center" aria-label="Add logo to canvas" title="Add to canvas">
              <img src={src} alt="Brand logo" className="max-w-full max-h-full object-contain p-1" />
            </button>
            <button
              className="absolute top-0.5 right-0.5 opacity-0 group-hover:opacity-100 text-white/60 hover:text-red-400 bg-black/50 rounded p-0.5"
              onClick={() => persist({ ...local, logos: local.logos!.filter((_, j) => j !== i) })}
              aria-label="Remove logo"
            >
              <Trash2 size={11} />
            </button>
          </div>
        ))}
        <button
          onClick={() => logoInputRef.current?.click()}
          className="rounded-lg border-2 border-dashed border-white/15 hover:border-[#7630D7] aspect-square flex flex-col items-center justify-center text-white/40 hover:text-white transition-colors"
          aria-label="Upload logo"
        >
          <Plus size={16} />
          <span className="text-[9px] mt-1">Logo</span>
        </button>
        <input
          ref={logoInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void addLogo(f)
            e.target.value = ''
          }}
          aria-label="Logo file"
        />
      </div>

      <div className="mt-6 rounded-xl border border-dashed border-white/15 p-4 text-center">
        <div className="text-white/70 text-sm font-semibold">Brand kit preview</div>
        <div className="mt-2 rounded-lg p-3" style={{ background: local.colors[0], color: '#fff' }}>
          <div style={{ fontFamily: local.headingFont, fontWeight: 800, fontSize: 20, lineHeight: 1.1 }}>Aa Your brand heading</div>
          <div style={{ fontFamily: local.bodyFont, fontSize: 12, marginTop: 6, opacity: 0.85 }}>Body text in your brand voice, consistent everywhere.</div>
        </div>
      </div>

      <button
        className="w-full h-10 rounded-xl bg-gradient-to-r from-[#02C0CC] to-[#7630D7] hover:brightness-110 disabled:opacity-40 text-white text-[13px] font-semibold mt-3 flex items-center justify-center gap-1.5 transition-all"
        onClick={() => handleApplyBrand('page')}
        disabled={readOnly}
      >
        <Wand2 size={14} /> Apply brand style to page
      </button>

      <div className="grid grid-cols-2 gap-2 mt-2">
        <button
          className="h-9 rounded-xl border border-[#02C0CC]/35 bg-[#02C0CC]/10 hover:bg-[#02C0CC]/20 disabled:opacity-40 text-[#67E8F9] text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
          onClick={() => handleApplyBrand('deck')}
          disabled={readOnly}
          title="Recolour and restyle every unlocked slide in one undoable step"
        >
          <Layers size={13} /> {pagesCount > 1 ? `All ${pagesCount} slides` : 'Entire deck'}
        </button>
        <button
          className="h-9 rounded-xl border border-[#7630D7]/40 bg-[#7630D7]/15 hover:bg-[#7630D7]/30 disabled:opacity-40 text-purple-200 text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
          onClick={handleShufflePalette}
          disabled={readOnly || local.colors.length < 2}
          title="Cycle harmonious brand colour assignments on this slide"
        >
          <Shuffle size={13} /> Shuffle
        </button>
      </div>

      <button
        className="w-full h-9 rounded-xl border border-white/12 hover:bg-white/[0.06] text-white/70 text-[12px] font-semibold mt-2 transition-colors"
        onClick={() => persist(DEFAULT_BRAND)}
      >
        Reset to defaults
      </button>
    </PanelShell>
  )
}

function FontRow({ label, font, onChange, onApply }: { label: string; font: string; onChange: (f: string) => void; onApply: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] text-white/50 w-14 shrink-0">{label}</span>
      <select
        value={font}
        onChange={(e) => onChange(e.target.value)}
        className="flex-1 min-w-0 h-10 rounded-xl bg-white/[0.05] border border-white/10 text-white text-[13px] px-2 outline-none focus:border-[#7630D7] [color-scheme:dark]"
        aria-label={`Brand ${label} font`}
      >
        {FONTS.map((f) => (
          <option key={f.family} value={f.family}>
            {f.label}
          </option>
        ))}
      </select>
      <button
        className={cn('h-10 px-3 rounded-xl border border-white/12 bg-white/[0.05] hover:bg-[#7630D7] hover:border-transparent text-white text-[12px] font-semibold flex items-center gap-1 shrink-0 transition-colors')}
        onClick={onApply}
        title={`Apply as ${label.toLowerCase()} font`}
      >
        <Plus size={13} /> Apply
      </button>
    </div>
  )
}
