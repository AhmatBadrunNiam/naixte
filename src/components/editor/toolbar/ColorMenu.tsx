'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Pipette, Plus, ChevronRight, Search, Sparkles } from 'lucide-react'
import { SOLID_SWATCHES, GRADIENT_PRESETS } from '@/lib/editor-utils'
import { useEditorStore } from '@/store/editor-store'
import { extractDocumentColors, normalizeHexColor } from '@/lib/canva-power-ops'
import { toast } from '@/hooks/use-toast'
import type { GradientFill } from '@/lib/types'
import { cn } from '@/lib/utils'

interface ColorMenuProps {
  /** current colour value */
  value: string
  onChange: (color: string, committed: boolean) => void
  /** current gradient of the target element/page (null/undefined = solid fill context) */
  gradient?: GradientFill | null
  /** apply a gradient (null removes it and restores the solid fill) */
  onGradient?: (g: GradientFill | null, committed: boolean) => void
  /** Allow selecting "No fill / Transparent" (default true) */
  allowTransparent?: boolean
  /** Optional opacity (0..1) slider right inside the color menu for quick transparency control */
  opacity?: number
  onOpacity?: (opacity: number, committed: boolean) => void
  /** menu title (canva: "Text colour" / "Background colour" / "Fill") */
  title?: string
  children?: React.ReactNode
}

/** canva-style colour menu: quick row, No Fill / Transparent, opacity, Document colors, brand kit, solid grid, gradient rows. */
export function ColorMenu({
  value,
  onChange,
  gradient,
  onGradient,
  allowTransparent = true,
  opacity,
  onOpacity,
  title = 'Colour',
  children,
}: ColorMenuProps) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const [hex, setHex] = useState(value)
  const [mirrored, setMirrored] = useState(value)
  /** Tracks (initial → newly chosen) color during this popover session to power Canva "Change all" */
  const [swapOffer, setSwapOffer] = useState<{ from: string; to: string } | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const brand = useEditorStore((s) => s.brand)
  const pages = useEditorStore((s) => s.pages)
  const replaceColorEverywhere = useEditorStore((s) => s.replaceColorEverywhere)

  const docColors = useMemo(() => (open ? extractDocumentColors(pages).slice(0, 14) : []), [open, pages])

  // prop → state mirror, done during render instead of in an effect
  // (react-hooks/set-state-in-effect): when the incoming value changes,
  // reset both the mirror and the editable hex in one pass.
  if (mirrored !== value) {
    setMirrored(value)
    setHex(value)
  }

  const openMenu = () => {
    const r = triggerRef.current?.getBoundingClientRect()
    if (r) {
      const W = 256
      const x = Math.max(8, Math.min(r.left, window.innerWidth - W - 12))
      const y = r.bottom + 6 > window.innerHeight - 420 ? Math.max(8, r.top - 426) : r.bottom + 6
      setPos({ x, y })
    }
    setSwapOffer(null)
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [open])

  const apply = (c: string) => {
    const prevNorm = normalizeHexColor(swapOffer?.from ?? value)
    const nextNorm = c === 'transparent' ? 'transparent' : normalizeHexColor(c)
    if (prevNorm && nextNorm && prevNorm !== nextNorm) {
      setSwapOffer({ from: prevNorm, to: nextNorm })
    }
    onChange(c, true)
  }

  const tryHex = () => {
    const trimmed = hex.trim().toLowerCase()
    if (allowTransparent && (trimmed === 'transparent' || trimmed === 'none' || trimmed === 'no fill')) {
      apply('transparent')
      return
    }
    const m = hex.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i)
    if (m) {
      const h = m[1].length === 3 ? '#' + m[1].split('').map((c) => c + c).join('') : '#' + m[1]
      apply(h)
    }
  }

  const eyedropper = async () => {
    const EyeDropper = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper
    if (!EyeDropper) {
      toast({
        title: 'Eyedropper not supported in this browser',
        description: 'Use Chrome or Edge, or enter a hex colour directly.',
      })
      return
    }
    try {
      const res = await new EyeDropper().open()
      apply(res.sRGBHex)
    } catch { /* cancelled */ }
  }

  return (
    <>
      <button ref={triggerRef} onClick={openMenu} className="cv-tbtn" aria-label={title} title={title}>
        {children ?? (
          <span
            className="block h-[18px] w-[18px] rounded-full border-2 border-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
            style={{
              background: gradient
                ? gradient.type === 'radial'
                  ? `radial-gradient(circle, ${gradient.from}, ${gradient.to})`
                  : `linear-gradient(${gradient.angle}deg, ${gradient.from}, ${gradient.to})`
                : value === 'transparent'
                  ? 'repeating-conic-gradient(#e3e3e8 0% 25%, #ffffff 0% 50%) 50% / 8px 8px'
                  : value,
            }}
          />
        )}
      </button>

      {open &&
        pos &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[70]"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={() => setOpen(false)}
              onContextMenu={(e) => { e.preventDefault(); setOpen(false) }}
            />
            <div
              className="cv-menu !min-w-[256px] !max-w-[256px] !p-0 max-h-[82vh] overflow-y-auto cv-scroll-dark"
              style={{ left: pos.x, top: pos.y }}
              onMouseDown={(e) => e.stopPropagation()}
            >
            {/* header */}
            <div className="flex items-center justify-between px-3 h-10 border-b border-white/[0.07]">
              <span className="text-[13px] font-bold text-white">{title}</span>
              <button className="text-white/60 hover:text-white" onClick={() => setOpen(false)} aria-label="Close colour menu">
                <X size={15} />
              </button>
            </div>

            {/* hex input */}
            <div className="px-3 pt-2.5 pb-1">
              <div className="flex items-center gap-2 h-8 rounded-lg bg-white/[0.06] border border-white/10 px-2.5">
                <Search size={12} className="text-white/40 shrink-0" />
                <input
                  value={hex}
                  onChange={(e) => setHex(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') tryHex() }}
                  onBlur={tryHex}
                  className="bg-transparent outline-none text-[12px] text-white w-full placeholder:text-white/35"
                  placeholder="Try “blue” or “#00c4cc”"
                  maxLength={9}
                />
              </div>
            </div>

            {/* quick row: spectrum / eyedropper / no-fill transparent / current */}
            <div className="flex items-center gap-2.5 px-3 py-2.5">
              <label className="relative cursor-pointer" title="Spectrum">
                <span
                  className="block h-9 w-9 rounded-full relative"
                  style={{ background: 'conic-gradient(from 0deg, #ff004c, #ff7a00, #ffe600, #4dff00, #00ffc8, #00c2ff, #4d00ff, #ff00d4, #ff004c)' }}
                >
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="h-5 w-5 rounded-full bg-[#1a1b22] flex items-center justify-center">
                      <Plus size={12} className="text-white" />
                    </span>
                  </span>
                </span>
                <input
                  type="color"
                  value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff'}
                  onChange={(e) => onChange(e.target.value, false)}
                  onBlur={(e) => apply(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                  aria-label="Open spectrum picker"
                />
              </label>
              <button className="h-9 w-9 rounded-full bg-white/[0.08] border border-white/10 flex items-center justify-center text-white/80 hover:bg-white/[0.14]" onClick={eyedropper} title="Eyedropper" aria-label="Eyedropper">
                <Pipette size={14} />
              </button>
              {allowTransparent && (
                <button
                  type="button"
                  data-testid="color-no-fill-btn"
                  onClick={() => apply('transparent')}
                  className={cn(
                    'relative h-9 w-9 rounded-full border-2 overflow-hidden transition-transform hover:scale-105',
                    value === 'transparent' ? 'border-[#02C0CC] ring-2 ring-[#02C0CC]/40' : 'border-white/40'
                  )}
                  style={{
                    background: 'repeating-conic-gradient(#d4d6de 0% 25%, #ffffff 0% 50%) 50% / 8px 8px',
                  }}
                  title="No fill / Transparan"
                  aria-label="No fill / Transparent"
                >
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="block w-10 h-[2.5px] bg-[#EF4444] -rotate-45 shadow-sm" />
                  </span>
                </button>
              )}
              <button
                className="h-9 w-9 rounded-full border-2 border-white/80"
                style={{ background: value === 'transparent' ? 'repeating-conic-gradient(#e3e3e8 0% 25%, #ffffff 0% 50%) 50% / 8px 8px' : value }}
                title="Current colour"
                aria-label="Current colour"
                onClick={() => apply(value)}
              />
            </div>

            {/* Quick No-Fill + Opacity bar */}
            {(allowTransparent || onOpacity) && (
              <div className="px-3 pb-2.5 space-y-2">
                {allowTransparent && (
                  <button
                    type="button"
                    onClick={() => apply('transparent')}
                    className={cn(
                      'w-full h-7 rounded-lg border text-[11.5px] font-semibold flex items-center justify-center gap-1.5 transition-colors',
                      value === 'transparent'
                        ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-[#02C0CC]'
                        : 'border-white/10 bg-white/[0.05] text-white/80 hover:bg-white/10 hover:text-white'
                    )}
                  >
                    <span className="relative h-3.5 w-3.5 rounded-full border border-white/40 overflow-hidden bg-white shrink-0">
                      <span className="absolute inset-0 flex items-center justify-center">
                        <span className="block w-4 h-[1.8px] bg-[#EF4444] -rotate-45" />
                      </span>
                    </span>
                    No fill (Transparan)
                  </button>
                )}
                {onOpacity && typeof opacity === 'number' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10.5px] text-white/60">
                      <span>Transparansi / Opacity</span>
                      <span className="tabular-nums font-semibold text-white/85">{Math.round(opacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(opacity * 100)}
                      onChange={(e) => onOpacity(Number(e.target.value) / 100, false)}
                      onPointerUp={(e) => onOpacity(Number((e.target as HTMLInputElement).value) / 100, true)}
                      className="w-full accent-[#02C0CC] h-1.5"
                      aria-label="Transparency opacity"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Document colors (active colors in this design) */}
            {docColors.length > 0 && (
              <Section label="Document colours" icon="doc">
                <div className="grid grid-cols-7 gap-2 px-3 pb-2.5">
                  {docColors.map(({ color, count }) => (
                    <button
                      key={color}
                      className="cv-swatch h-7 w-7"
                      style={{ background: color }}
                      data-selected={normalizeHexColor(value) === color}
                      onClick={() => apply(color)}
                      aria-label={`Document colour ${color}`}
                      title={`${color} (${count}×)`}
                    />
                  ))}
                </div>
              </Section>
            )}

            {/* brand kit */}
            <Section label="Brand Kit" icon="palette">
              <div className="flex flex-wrap gap-2 px-3 pb-2.5">
                {brand.colors.map((c, idx) => (
                  <button key={`${c}-${idx}`} className="cv-swatch h-7 w-7" style={{ background: c }} data-selected={value === c} onClick={() => apply(c)} aria-label={`Brand colour ${c}`} />
                ))}
              </div>
            </Section>

            {/* default solid colours */}
            <Section label="Default solid colours" icon="droplet">
              <div className="grid grid-cols-7 gap-2 px-3 pb-2.5">
                {SOLID_SWATCHES.map((c) => (
                  <button key={c} className="cv-swatch h-7 w-7" style={{ background: c }} data-selected={value === c} onClick={() => apply(c)} aria-label={c} />
                ))}
              </div>
            </Section>

            {/* gradients — element fills & page background */}
            {onGradient && (
              <Section label="Default gradient colours" icon="gradient">
                <div className="grid grid-cols-7 gap-2 px-3 pb-2.5">
                  {GRADIENT_PRESETS.map((g, i) => (
                    <button
                      key={i}
                      className="cv-swatch h-7 w-7"
                      style={{ background: `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})` }}
                      onClick={() => onGradient({ type: 'linear', from: g.from, to: g.to, angle: g.angle }, true)}
                      aria-label={`Gradient ${g.from} to ${g.to}`}
                    />
                  ))}
                  <button
                    className="cv-swatch h-7 w-7"
                    style={{ background: `radial-gradient(circle, ${gradient?.from ?? '#7D2AE8'}, ${gradient?.to ?? '#00C4CC'})` }}
                    onClick={() => onGradient({ type: 'radial', from: gradient?.from ?? '#7D2AE8', to: gradient?.to ?? '#00C4CC', angle: 0 }, true)}
                    aria-label="Radial gradient"
                    title="Radial gradient"
                  />
                </div>

                {gradient && (
                  <div className="px-3 pb-3 space-y-2.5 border-t border-white/[0.05] pt-2.5">
                    {/* type toggle */}
                    <div className="flex items-center gap-1.5">
                      {(['linear', 'radial'] as const).map((t) => (
                        <button
                          key={t}
                          onClick={() => onGradient({ ...gradient, type: t }, true)}
                          className={cn(
                            'flex-1 h-7 rounded-lg text-[11px] font-semibold capitalize transition-colors',
                            gradient.type === t ? 'bg-[#7630D7] text-white' : 'bg-white/[0.08] text-white/70 hover:bg-white/[0.14]'
                          )}
                        >
                          {t}
                        </button>
                      ))}
                    </div>

                    {/* angle (linear only) */}
                    {gradient.type === 'linear' && (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-white/50 w-8 shrink-0">Angle</span>
                        <input
                          type="range"
                          min={0}
                          max={360}
                          value={gradient.angle}
                          onChange={(e) => onGradient({ ...gradient, angle: Number(e.target.value) }, false)}
                          onPointerUp={() => onGradient(gradient, true)}
                          className="flex-1 accent-[#7630D7] h-1.5"
                          aria-label="Gradient angle"
                        />
                        <span className="text-[10px] text-white/70 w-8 text-right tabular-nums">{gradient.angle}°</span>
                      </div>
                    )}

                    {/* from / to editors */}
                    <div className="flex items-center gap-2">
                      {(['from', 'to'] as const).map((stop) => (
                        <label key={stop} className="relative flex-1 cursor-pointer" title={`Gradient ${stop}`}>
                          <span className="flex items-center gap-1.5 h-7 rounded-lg bg-white/[0.06] border border-white/10 px-2">
                            <span className="h-4 w-4 rounded border border-black/10" style={{ background: gradient[stop] }} />
                            <span className="text-[10px] text-white/60 capitalize">{stop}</span>
                          </span>
                          <input
                            type="color"
                            value={/^#[0-9a-fA-F]{6}$/.test(gradient[stop]) ? gradient[stop] : '#ffffff'}
                            onChange={(e) => onGradient({ ...gradient, [stop]: e.target.value }, false)}
                            onBlur={() => onGradient(gradient, true)}
                            className="absolute inset-0 opacity-0 cursor-pointer"
                            aria-label={`Gradient ${stop} colour`}
                          />
                        </label>
                      ))}
                    </div>

                    <button
                      onClick={() => onGradient(null, true)}
                      className="w-full h-7 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] font-semibold text-white/70 hover:text-white hover:bg-white/[0.12]"
                    >
                      Remove gradient
                    </button>
                  </div>
                )}
              </Section>
            )}

            {/* Canva "Change all" color swap footer */}
            {swapOffer && (
              <div className="sticky bottom-0 border-t border-white/10 bg-[#1B1D24]/95 px-3 py-2.5 backdrop-blur-md">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[11px] font-semibold text-white/85 flex items-center gap-1.5">
                    <Sparkles size={12} className="text-[#02C0CC]" /> Change all
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-3.5 w-3.5 rounded-full border border-white/30" style={{ background: swapOffer.from }} />
                    <span className="text-[10px] text-white/45">→</span>
                    <span className="h-3.5 w-3.5 rounded-full border border-white/30" style={{ background: swapOffer.to }} />
                  </span>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    data-testid="color-change-all-btn"
                    onClick={() => {
                      const n = replaceColorEverywhere(swapOffer.from, swapOffer.to, 'all')
                      setSwapOffer(null)
                      toast({ title: n > 0 ? `Warna diganti di ${n} bagian (semua slide)` : 'Tidak ada warna lain yang cocok' })
                    }}
                    className="flex-1 h-7 rounded-lg bg-[#7630D7] hover:bg-[#8B5CF6] text-[11px] font-semibold text-white transition-colors"
                  >
                    Semua slide
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const n = replaceColorEverywhere(swapOffer.from, swapOffer.to, 'page')
                      setSwapOffer(null)
                      toast({ title: n > 0 ? `Warna diganti di ${n} bagian (slide ini)` : 'Tidak ada warna lain di slide ini' })
                    }}
                    className="h-7 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/15 text-[11px] font-semibold text-white/85 transition-colors"
                  >
                    Slide ini
                  </button>
                </div>
              </div>
            )}
          </div>
          </>,
          document.body,
        )}
    </>
  )
}

function Section({ label, icon, children }: { label: string; icon: string; children: React.ReactNode }) {
  const [expanded, setExpanded] = useState(true)
  return (
    <div className="border-t border-white/[0.07]">
      <button className="w-full flex items-center gap-2 px-3 py-2 text-[12px] font-semibold text-white/85 hover:text-white" onClick={() => setExpanded(!expanded)}>
        <ChevronRight size={12} className={cn('transition-transform', expanded && 'rotate-90')} />
        {label}
      </button>
      {expanded && children}
    </div>
  )
}
