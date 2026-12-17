'use client'

import { useMemo, useState } from 'react'
import { motion } from 'motion/react'
import {
  Sparkles,
  X,
  Zap,
  Play,
  Square,
  RotateCcw,
  RotateCw,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  ChevronUp,
  ChevronDown,
  MousePointerClick,
  Volume2,
  SlidersHorizontal,
  Layers,
  Clock,
  Repeat,
  Wand2,
  MonitorPlay,
} from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import {
  ANIMATION_KINDS,
  DIRECTIONAL_KINDS,
  DIRECTIONAL_TRANSITIONS,
  EASING_OPTIONS,
  LOOPING_EMPHASIS_KINDS,
  MOTION_PRESETS,
  TRANSITION_KINDS,
  animationSchedule,
  defaultDirection,
  isEmphasis,
  isTurning,
  pageAnimationDuration,
  type AnimationCategory,
} from '@/lib/animations'
import { SFX_PACK, isSfxId } from '@/lib/assets/sfx-pack'
import { playSfx } from '@/lib/sfx'
import type {
  AnimationDirection,
  AnimationKind,
  AnimationSpeed,
  AnimationTrigger,
  AnyElement,
  ElementAnimation,
  EmphasisLoopKind,
  MotionPresetId,
  PageData,
  PageTransition,
} from '@/lib/types'
import { SPEED_PRESETS } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'

type DirectionOption = { id: AnimationDirection; label: string; icon: typeof ArrowLeft }

/** elements: the id names where it comes from; every arrow shows the motion */
const DIRECTIONS: DirectionOption[] = [
  { id: 'left', label: 'From left', icon: ArrowRight },
  { id: 'right', label: 'From right', icon: ArrowLeft },
  { id: 'up', label: 'From bottom', icon: ArrowUp },
  { id: 'down', label: 'From top', icon: ArrowDown },
]

/** spin and rotate: the id names the way it turns */
const TURN_DIRECTIONS: DirectionOption[] = [
  { id: 'left', label: 'Counter-clockwise', icon: RotateCcw },
  { id: 'right', label: 'Clockwise', icon: RotateCw },
]

/** pages: the id names the way the motion travels */
const PAGE_DIRECTIONS: DirectionOption[] = [
  { id: 'left', label: 'Move left', icon: ArrowLeft },
  { id: 'right', label: 'Move right', icon: ArrowRight },
  { id: 'up', label: 'Move up', icon: ArrowUp },
  { id: 'down', label: 'Move down', icon: ArrowDown },
]

const TRIGGERS: { id: AnimationTrigger; label: string; hint: string }[] = [
  { id: 'click', label: 'On click', hint: 'Waits for a click in Preview and Present' },
  { id: 'with', label: 'With previous', hint: 'Starts together with the effect before it' },
  { id: 'after', label: 'After previous', hint: 'Starts when the effect before it ends' },
]

const CATEGORIES: { id: AnimationCategory; label: string }[] = [
  { id: 'entrance', label: 'Entrance' },
  { id: 'kinetic', label: 'Text & KPI' },
  { id: 'emphasis', label: 'Loop / FX' },
]

const LOOP_CHOICES: { id: EmphasisLoopKind | 'none'; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'float', label: 'Float' },
  { id: 'breathe', label: 'Breathe' },
  { id: 'pulse_glow', label: 'Glow' },
  { id: 'heartbeat', label: 'Beat' },
  { id: 'ken_burns', label: 'Ken Burns' },
  { id: 'wiggle', label: 'Wiggle' },
]

/**
 * Animate Studio Panel (Paket P — Track 2 Human UI):
 *  - Page tab: 6 1-click Motion Choreography Presets + 17 Page Transitions
 *  - Element tab: Categorized live-hover effect tiles + Multi-phase (Entrance + Loop) + 11 Pro Easings
 *  - Timeline tab: Visual Gantt timing bar + 1-click Auto-Stagger & Play Order
 */
export function AnimatePanel({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<'page' | 'element' | 'timeline'>(() =>
    useEditorStore.getState().selectedIds.length ? 'element' : 'page'
  )
  const [category, setCategory] = useState<AnimationCategory>('entrance')
  const [activePreset, setActivePreset] = useState<MotionPresetId>('keynote-minimal')
  const [speed, setSpeed] = useState<AnimationSpeed>('medium')
  const [withLoops, setWithLoops] = useState(true)

  const selectedIds = useEditorStore((s) => s.selectedIds)
  const readOnly = useEditorStore((s) => s.readOnly)
  const setElementAnimation = useEditorStore((s) => s.setElementAnimation)
  const patchElementAnimation = useEditorStore((s) => s.patchElementAnimation)
  const setPageTransition = useEditorStore((s) => s.setPageTransition)
  const pushHistory = useEditorStore((s) => s.pushHistory)
  const applyMotionPreset = useEditorStore((s) => s.applyMotionPreset)
  const autoStaggerCurrentPage = useEditorStore((s) => s.autoStaggerCurrentPage)
  const clearPageAnimations = useEditorStore((s) => s.clearPageAnimations)
  const setPreviewOpen = useEditorStore((s) => s.setPreviewOpen)
  const canvasAnimPlayback = useEditorStore((s) => s.canvasAnimPlayback)
  const playElementAnimation = useEditorStore((s) => s.playElementAnimation)
  const playPageAnimation = useEditorStore((s) => s.playPageAnimation)
  const playAllPagesAnimation = useEditorStore((s) => s.playAllPagesAnimation)
  const stopCanvasAnimation = useEditorStore((s) => s.stopCanvasAnimation)
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)

  const page = pages[currentPage]
  const selection = selectedIds.length > 0
  const selectedAnim = selection
    ? page?.elements.find((e) => e.id === selectedIds[0])?.animation
    : undefined
  const pageTransition = page?.transition

  const filteredKinds = useMemo(
    () =>
      ANIMATION_KINDS.filter(
        (k) => k.kind === 'none' || k.category === category
      ),
    [category]
  )

  const applyKind = (kind: AnimationKind) => {
    if (!selection || readOnly) return
    if (kind === 'none') {
      setElementAnimation(selectedIds, null)
      stopCanvasAnimation()
      return
    }
    const defaultEasing =
      kind === 'elastic_pop' || kind === 'swing_drop' || kind === 'bounce'
        ? 'appleBouncy'
        : kind === 'pop'
          ? 'backOut'
          : kind === 'skew_slide' || kind === 'word_reveal' || kind === 'count_up'
            ? 'expoOut'
            : 'appleSmooth'

    const direction = DIRECTIONAL_KINDS.includes(kind) ? defaultDirection(kind) : undefined
    const selectedEls = page?.elements.filter((e) => selectedIds.includes(e.id)) ?? []
    const allHaveAnim = selectedEls.length > 1 && selectedEls.every((e) => e.animation && e.animation.kind !== 'none')
    if (allHaveAnim) {
      // Preserve each sibling's own delay, duration, trigger & play order
      patchElementAnimation(selectedIds, {
        kind,
        easing: defaultEasing,
        direction,
        ...(isEmphasis(kind) ? { exit: undefined, loop: undefined } : {}),
      })
      // Immediately preview ONLY the selected element(s) right on the main canvas (PowerPoint-style)
      playElementAnimation(selectedIds)
      return
    }
    const base: ElementAnimation = {
      kind,
      duration: selectedAnim ? selectedAnim.duration : SPEED_PRESETS[speed],
      delay: selectedAnim ? selectedAnim.delay : 0,
      easing: defaultEasing,
      direction,
      trigger: selectedAnim ? selectedAnim.trigger : 'click',
      ...(selectedAnim?.exit && !isEmphasis(kind) ? { exit: true } : {}),
      ...(selectedAnim?.sfxId ? { sfxId: selectedAnim.sfxId } : {}),
      ...(selectedAnim?.loop && !isEmphasis(kind) ? { loop: selectedAnim.loop } : {}),
    }
    setElementAnimation(selectedIds, base)
    // Immediately preview ONLY the selected element(s) right on the main canvas (PowerPoint-style)
    playElementAnimation(selectedIds)
  }

  const patchAnim = (patch: Partial<ElementAnimation>, live = false) => {
    if (!selection || !selectedAnim || readOnly) return
    if (selectedIds.length > 1) {
      patchElementAnimation(selectedIds, patch, live)
    } else {
      setElementAnimation(selectedIds, { ...selectedAnim, ...patch }, live)
    }
    // Instant PowerPoint preview on discrete property clicks (direction, easing, exit, loop, trigger)
    if (!live) {
      playElementAnimation(selectedIds)
    }
  }

  const applyTransition = (kind: PageTransition['kind']) => {
    if (readOnly) return
    if (kind === 'none') {
      setPageTransition(null)
      stopCanvasAnimation()
      return
    }
    setPageTransition({
      kind,
      duration: pageTransition?.kind === kind ? pageTransition.duration : 0.7,
      direction: pageTransition?.direction ?? 'left',
      ...(isSfxId(pageTransition?.sfxId) ? { sfxId: pageTransition.sfxId } : {}),
    })
    // Immediately preview the page transition directly on the main canvas
    playPageAnimation({ withTransition: true })
  }

  const handleApplyPreset = (presetId: MotionPresetId, allPages = false) => {
    if (readOnly) return
    setActivePreset(presetId)
    applyMotionPreset(presetId, { speed, allPages, withLoops })
    const meta = MOTION_PRESETS.find((m) => m.id === presetId)
    toast({
      title: `${meta?.label ?? presetId} diterapkan`,
      description: allPages
        ? `Koreografi aktif di seluruh ${pages.length} slide.`
        : 'Seluruh elemen & transisi slide ini sudah dianimasikan.',
    })
    // Immediately play the choreography directly on the main canvas
    playPageAnimation({ withTransition: true })
  }

  const animCount = page ? page.elements.filter((e) => e.animation && e.animation.kind !== 'none').length : 0

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 pt-4 pb-2.5 shrink-0">
        <h2 className="font-bold text-sm text-white flex items-center gap-2">
          <Zap size={15} className="text-[#02C0CC]" /> Motion Studio
        </h2>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full text-white/70 hover:bg-white/10 hover:text-white h-7 w-7 nx-tactile"
          onClick={onClose}
          aria-label="Close animate panel"
        >
          <X size={14} />
        </Button>
      </div>

      {page && (
        <DirectCanvasControls
          page={page}
          pageCount={pages.length}
          currentPage={currentPage}
          playback={canvasAnimPlayback}
          onPlayPage={() => playPageAnimation({ withTransition: true })}
          onPlayAllPages={() => playAllPagesAnimation(0)}
          onStop={stopCanvasAnimation}
        />
      )}

      {/* 3-Tab Switcher with Apple-fluid spring pill */}
      <div className="px-4 pb-3 shrink-0">
        <div className="relative flex gap-1 rounded-lg bg-white/[0.05] p-0.5 border border-white/[0.06]">
          {(
            [
              { id: 'page', label: 'Choreography', icon: Sparkles },
              { id: 'element', label: 'Element', icon: SlidersHorizontal },
              { id: 'timeline', label: `Timeline${animCount ? ` (${animCount})` : ''}`, icon: Clock },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                'relative flex-1 rounded-md px-1.5 py-1.5 text-[10.5px] font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1 z-10',
                tab === t.id ? 'text-white' : 'text-white/50 hover:text-white/80'
              )}
            >
              {tab === t.id && (
                <motion.span
                  layoutId="nx-anim-tab-pill"
                  transition={{ type: 'spring', bounce: 0.15, duration: 0.3 }}
                  className="absolute inset-0 rounded-md bg-white/[0.14] -z-10"
                />
              )}
              <t.icon size={11} />
              <span className="truncate">{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4">
        {/* ── TAB 1: CHOREOGRAPHY & PAGE TRANSITION ─────────────────── */}
        {tab === 'page' && (
          <div className="space-y-4">
            {/* 6 Motion Style Presets (Anti-Monoton) */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-semibold text-white/70 flex items-center gap-1.5">
                  <Wand2 size={12} className="text-[#02C0CC]" /> 6 Gaya Koreografi (1-Klik)
                </span>
                <label className="flex items-center gap-1 text-[10px] text-white/50 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={withLoops}
                    onChange={(e) => setWithLoops(e.target.checked)}
                    className="accent-[#02C0CC] rounded"
                  />
                  Loop halus
                </label>
              </div>

              {/* Speed pills */}
              <div className="grid grid-cols-3 gap-1 mb-2">
                {(['fast', 'medium', 'slow'] as AnimationSpeed[]).map((s) => (
                  <button
                    key={s}
                    onClick={() => setSpeed(s)}
                    className={cn(
                      'rounded-md border py-1 text-[10px] font-semibold capitalize cursor-pointer nx-tactile',
                      speed === s
                        ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white'
                        : 'border-white/10 text-white/55 hover:border-white/25'
                    )}
                  >
                    {s === 'fast' ? 'Cepat' : s === 'slow' ? 'Sinematik' : 'Standar'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {MOTION_PRESETS.map((preset) => {
                  const active = activePreset === preset.id
                  return (
                    <button
                      key={preset.id}
                      onClick={() => handleApplyPreset(preset.id, false)}
                      className={cn(
                        'rounded-xl border p-2.5 text-left cursor-pointer nx-tactile group relative overflow-hidden',
                        active
                          ? 'border-[#02C0CC] bg-[#02C0CC]/10'
                          : 'border-white/10 bg-white/[0.025] hover:border-white/25 hover:bg-white/[0.05]'
                      )}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span
                          className="inline-block w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: preset.accent }}
                        />
                        <span className="text-[9px] font-semibold uppercase tracking-wider text-white/45 truncate">
                          {preset.mood}
                        </span>
                      </div>
                      <div className="text-[11.5px] font-bold text-white leading-tight">{preset.label}</div>
                      <div className="text-[9.5px] text-white/45 mt-0.5 leading-snug line-clamp-2">{preset.tagline}</div>
                    </button>
                  )
                })}
              </div>

              {pages.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-2 w-full border border-[#02C0CC]/30 bg-[#02C0CC]/10 text-[#67E8F9] hover:bg-[#02C0CC]/20 hover:text-white text-[11px] h-8 nx-tactile"
                  onClick={() => handleApplyPreset(activePreset, true)}
                >
                  <Layers size={12} className="mr-1.5" /> Terapkan ke Semua {pages.length} Slide
                </Button>
              )}
            </div>

            {/* 17 Page Transitions */}
            <div>
              <span className="text-[11px] font-semibold text-white/70 block mb-1">Transisi Halaman (17 Gaya)</span>
              <p className="text-[10px] text-white/35 mb-2">Berjalan saat berpindah ke halaman ini.</p>
              <div className="grid grid-cols-2 gap-1.5">
                {TRANSITION_KINDS.map((t) => (
                  <button
                    key={t.kind}
                    onClick={() => applyTransition(t.kind)}
                    className={cn(
                      'rounded-lg border px-2.5 py-2 text-left cursor-pointer nx-tactile',
                      (pageTransition?.kind ?? 'none') === t.kind
                        ? 'border-[#02C0CC] bg-[#02C0CC]/12'
                        : 'border-white/10 hover:border-white/25'
                    )}
                  >
                    <div className="text-[11.5px] font-semibold text-white/90">{t.label}</div>
                    <div className="text-[9.5px] text-white/40 truncate">{t.hint}</div>
                  </button>
                ))}
              </div>

              {pageTransition && pageTransition.kind !== 'none' && (
                <div className="mt-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 space-y-2">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[10px] font-semibold text-white/50">Durasi Transisi</span>
                      <span className="text-[10px] text-white/70 font-mono">{pageTransition.duration.toFixed(2)}s</span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={2.5}
                      step={0.05}
                      value={pageTransition.duration}
                      disabled={readOnly}
                      onPointerDown={pushHistory}
                      onChange={(e) =>
                        setPageTransition({ ...pageTransition, duration: Number(e.target.value) }, { live: true })
                      }
                      className="w-full accent-[#02C0CC]"
                      aria-label="Transition duration"
                    />
                  </div>
                  {DIRECTIONAL_TRANSITIONS.includes(pageTransition.kind) && (
                    <div className="flex gap-1">
                      {PAGE_DIRECTIONS.map((d) => (
                        <button
                          key={d.id}
                          title={d.label}
                          onClick={() => {
                            setPageTransition({ ...pageTransition, direction: d.id })
                            playPageAnimation({ withTransition: true })
                          }}
                          className={cn(
                            'flex-1 rounded-md border py-1.5 flex items-center justify-center cursor-pointer nx-tactile',
                            (pageTransition.direction ?? 'left') === d.id
                              ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white'
                              : 'border-white/10 text-white/50 hover:border-white/25'
                          )}
                        >
                          <d.icon size={12} />
                        </button>
                      ))}
                    </div>
                  )}
                  <SfxPicker
                    label="Transition sound"
                    value={pageTransition.sfxId}
                    onChange={(sfxId) => setPageTransition({ ...pageTransition, ...(sfxId ? { sfxId } : { sfxId: undefined }) })}
                  />
                </div>
              )}

              {pages.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={readOnly || !pageTransition || pageTransition.kind === 'none'}
                  className="mt-2 w-full border border-white/10 text-white/80 hover:bg-white/10 hover:text-white disabled:opacity-35 nx-tactile"
                  onClick={() => {
                    if (!pageTransition || pageTransition.kind === 'none') return
                    setPageTransition(pageTransition, { allPages: true })
                    toast({ title: `Transisi diterapkan ke semua ${pages.length} slide` })
                  }}
                >
                  Apply to all pages
                </Button>
              )}
            </div>

            {/* Bottom actions */}
            <div className="flex gap-2">
              <Button
                size="sm"
                className="flex-1 btn-brand-gradient gap-1.5 nx-tactile"
                onClick={() => setPreviewOpen(true)}
              >
                <Play size={12} /> Preview Fullscreen
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-white/70 hover:bg-white/10 hover:text-white gap-1.5 nx-tactile"
                onClick={() => clearPageAnimations(false)}
                title="Hapus semua animasi di halaman ini"
              >
                <RotateCcw size={12} /> Clear
              </Button>
            </div>
          </div>
        )}

        {/* ── TAB 2: ELEMENT ANIMATION & MULTI-PHASE LOOP ───────────── */}
        {tab === 'element' && (
          <div className="space-y-3.5">
            {!selection ? (
              <div className="text-center py-8 px-2 rounded-xl border border-dashed border-white/10 bg-white/[0.02]">
                <Zap size={24} className="mx-auto text-white/25 mb-2" />
                <div className="text-[12.5px] font-semibold text-white/70">Pilih elemen di kanvas</div>
                <p className="text-[10.5px] text-white/40 mt-1">
                  Klik 1 atau beberapa elemen untuk memilih efek Entrance, Kinetic KPI Count-Up, atau Loop.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-white/60">
                    Target: <strong className="text-white">{selectedIds.length} elemen</strong>
                  </span>
                  <button
                    type="button"
                    disabled={!selectedAnim || selectedAnim.kind === 'none'}
                    onClick={() => playElementAnimation(selectedIds)}
                    data-testid="play-element-animation-btn"
                    className="flex items-center gap-1 rounded-md border border-[#02C0CC]/45 bg-[#02C0CC]/15 hover:bg-[#02C0CC]/25 px-2 py-1 text-[10px] font-semibold text-[#67E8F9] hover:text-white disabled:opacity-35 cursor-pointer transition-colors nx-tactile"
                    title="Putar animasi hanya untuk elemen yang dipilih langsung di kanvas"
                  >
                    <Play size={10} fill="currentColor" /> Putar Elemen
                  </button>
                </div>

                {/* Category filter pills */}
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-white/[0.04] p-0.5">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setCategory(c.id)}
                      className={cn(
                        'rounded-md py-1 text-[10px] font-semibold cursor-pointer transition-colors',
                        category === c.id ? 'bg-[#02C0CC]/20 text-white' : 'text-white/50 hover:text-white/80'
                      )}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                {/* Hover-Animated Effect Tiles */}
                <div className="grid grid-cols-3 gap-1.5">
                  {filteredKinds.map((k) => (
                    <button
                      key={k.kind}
                      onClick={() => applyKind(k.kind)}
                      title={k.hint}
                      className={cn(
                        'nx-tile-preview nx-tactile rounded-lg border px-1.5 py-2 text-center cursor-pointer',
                        (selectedAnim?.kind ?? 'none') === k.kind
                          ? 'border-[#02C0CC] bg-[#02C0CC]/15'
                          : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                      )}
                    >
                      <AnimationGlyph kind={k.kind} />
                      <div className="text-[10.5px] font-semibold text-white/90 mt-1 truncate">{k.label}</div>
                    </button>
                  ))}
                </div>

                {/* Timing, Multi-Phase Loop & Physics Controls */}
                {selectedAnim && selectedAnim.kind !== 'none' && (
                  <div className="space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                    <div>
                      <span className="text-[10px] font-semibold text-white/55 block mb-1.5">Start</span>
                      <div className="grid grid-cols-3 gap-1">
                        {TRIGGERS.map((t) => (
                          <button
                            key={t.id}
                            title={t.hint}
                            onClick={() => patchAnim({ trigger: t.id })}
                            className={optionClass((selectedAnim.trigger ?? 'with') === t.id)}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {!isEmphasis(selectedAnim.kind) && (
                      <div>
                        <span className="text-[10px] font-semibold text-white/55 block mb-1.5">Phase Mode</span>
                        <div className="grid grid-cols-2 gap-1">
                          <button
                            onClick={() => patchAnim({ exit: undefined })}
                            className={optionClass(!selectedAnim.exit)}
                            title="The element appears"
                          >
                            Entrance
                          </button>
                          <button
                            onClick={() => patchAnim({ exit: true, loop: undefined })}
                            className={optionClass(!!selectedAnim.exit)}
                            title="The element disappears"
                          >
                            Exit
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Multi-Phase Secondary Loop (runs smoothly after Entrance!) */}
                    {!isEmphasis(selectedAnim.kind) && !selectedAnim.exit && (
                      <div>
                        <span className="text-[10px] font-semibold text-white/55 flex items-center gap-1 mb-1.5">
                          <Repeat size={10} className="text-[#02C0CC]" /> Loop Setelah Masuk (Multi-Phase)
                        </span>
                        <div className="grid grid-cols-4 gap-1">
                          {LOOP_CHOICES.map((lc) => {
                            const active = (selectedAnim.loop?.kind ?? 'none') === lc.id
                            return (
                              <button
                                key={lc.id}
                                onClick={() =>
                                  patchAnim({
                                    loop:
                                      lc.id === 'none'
                                        ? undefined
                                        : { kind: lc.id, duration: lc.id === 'ken_burns' ? 9 : 3, intensity: 0.75 },
                                  })
                                }
                                className={optionClass(active)}
                              >
                                {lc.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] font-semibold text-white/55">Duration</span>
                          <span className="text-[10px] text-white/70 font-mono">{selectedAnim.duration.toFixed(2)}s</span>
                        </div>
                        <input
                          type="range"
                          min={0.1}
                          max={4}
                          step={0.05}
                          value={selectedAnim.duration}
                          disabled={readOnly}
                          onPointerDown={pushHistory}
                          onChange={(e) => patchAnim({ duration: Number(e.target.value) }, true)}
                          onPointerUp={() => playElementAnimation(selectedIds)}
                          className="w-full accent-[#02C0CC]"
                          aria-label="Animation duration"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] font-semibold text-white/55">Delay</span>
                          <span className="text-[10px] text-white/70 font-mono">{selectedAnim.delay.toFixed(2)}s</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={5}
                          step={0.05}
                          value={selectedAnim.delay}
                          disabled={readOnly}
                          onPointerDown={pushHistory}
                          onChange={(e) => patchAnim({ delay: Number(e.target.value) }, true)}
                          className="w-full accent-[#02C0CC]"
                          aria-label="Animation delay"
                        />
                      </div>
                    </div>

                    {/* 11 Physics & Pro Easings */}
                    <div>
                      <span className="text-[10px] font-semibold text-white/55 block mb-1.5">Physics Easing</span>
                      <div className="grid grid-cols-3 gap-1">
                        {EASING_OPTIONS.map((e) => (
                          <button
                            key={e.id}
                            title={e.hint}
                            disabled={readOnly}
                            onClick={() => patchAnim({ easing: e.id })}
                            className={optionClass((selectedAnim.easing ?? 'appleSmooth') === e.id)}
                          >
                            {e.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {DIRECTIONAL_KINDS.includes(selectedAnim.kind) && (
                      <div>
                        <span className="text-[10px] font-semibold text-white/55 block mb-1.5">Direction</span>
                        <div className="flex gap-1">
                          {(isTurning(selectedAnim.kind) ? TURN_DIRECTIONS : DIRECTIONS).map((d) => (
                            <button
                              key={d.id}
                              title={d.label}
                              aria-label={d.label}
                              onClick={() => patchAnim({ direction: d.id })}
                              className={cn(
                                'flex-1 rounded-md border py-1.5 flex items-center justify-center cursor-pointer nx-tactile',
                                (selectedAnim.direction ?? defaultDirection(selectedAnim.kind)) === d.id
                                  ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white'
                                  : 'border-white/10 text-white/50 hover:border-white/25'
                              )}
                            >
                              <d.icon size={12} />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <SfxPicker
                      label={selectedAnim.exit ? 'Exit sound' : isEmphasis(selectedAnim.kind) ? 'Effect sound' : 'Entrance sound'}
                      value={selectedAnim.sfxId}
                      onChange={(sfxId) => patchAnim({ ...(sfxId ? { sfxId } : { sfxId: undefined }) })}
                    />
                  </div>
                )}
              </>
            )}
            {page && <AnimationOrder page={page} compact />}
          </div>
        )}

        {/* ── TAB 3: VISUAL TIMELINE & AUTO-STAGGER ────────────────── */}
        {tab === 'timeline' && page && (
          <div className="space-y-3.5">
            {/* 1-Click Auto-Stagger Rhythm */}
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10.5px] font-semibold text-white/70">Auto-Stagger Ritme</span>
                <span className="text-[10px] font-mono text-[#02C0CC]">
                  Total {pageAnimationDuration(page).toFixed(2)}s
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                <button
                  onClick={() => {
                    autoStaggerCurrentPage(0.06)
                    playPageAnimation({ withTransition: false })
                  }}
                  className={optionClass(false)}
                  title="Stagger cepat 60ms antar objek"
                >
                  0.06s
                </button>
                <button
                  onClick={() => {
                    autoStaggerCurrentPage(0.12)
                    playPageAnimation({ withTransition: false })
                  }}
                  className={optionClass(false)}
                  title="Stagger standar 120ms (Keynote)"
                >
                  0.12s
                </button>
                <button
                  onClick={() => {
                    autoStaggerCurrentPage(0.22)
                    playPageAnimation({ withTransition: false })
                  }}
                  className={optionClass(false)}
                  title="Stagger dramatis 220ms"
                >
                  0.22s
                </button>
                <button
                  onClick={() => {
                    autoStaggerCurrentPage(0, 'click')
                    playPageAnimation({ withTransition: false })
                  }}
                  className={optionClass(false)}
                  title="Ubah semua jadi klik bertahap (presenter)"
                >
                  Per Klik
                </button>
              </div>
            </div>

            <AnimationOrder page={page} />
          </div>
        )}
      </div>
    </div>
  )
}

const optionClass = (active: boolean) =>
  cn(
    'rounded-md border py-1 px-1 text-[10px] font-semibold cursor-pointer truncate nx-tactile',
    active ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white' : 'border-white/10 text-white/55 hover:border-white/25 hover:text-white/85'
  )

/**
 * PowerPoint-style Direct Canvas Playback controls:
 * Animations play live right on the big main canvas (no cramped side thumbnail).
 * Provides 1-click "View Page Animasi" (current slide) and "Semua Slide" (full-deck simulation).
 */
function DirectCanvasControls({
  page,
  pageCount,
  currentPage,
  playback,
  onPlayPage,
  onPlayAllPages,
  onStop,
}: {
  page: PageData
  pageCount: number
  currentPage: number
  playback: import('@/store/editor-store').CanvasAnimPlayback
  onPlayPage: () => void
  onPlayAllPages: () => void
  onStop: () => void
}) {
  const totalSec = useMemo(() => pageAnimationDuration(page), [page])
  const isPlayingPage = playback?.mode === 'page'
  const isPlayingAll = playback?.mode === 'all-pages'
  const isPlayingAny = playback !== null

  return (
    <div className="px-4 pb-3 shrink-0">
      <div className="rounded-xl border border-white/10 bg-white/[0.035] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={cn(
                'h-2 w-2 rounded-full shrink-0',
                isPlayingAny ? 'bg-[#02C0CC] animate-pulse' : 'bg-emerald-400/80'
              )}
            />
            <span className="text-[10.5px] font-semibold text-white/85 truncate">
              {playback?.mode === 'elements'
                ? `Memutar ${playback.elementIds.length} Elemen di Kanvas`
                : isPlayingAll
                  ? `Simulasi Slide ${playback.pageIndex + 1} / ${pageCount}`
                  : isPlayingPage
                    ? `Memutar Animasi Slide ${currentPage + 1}`
                    : 'Preview Langsung di Kanvas'}
            </span>
          </div>
          <span className="text-[9.5px] font-mono text-white/55 shrink-0">
            {totalSec > 0 ? `${totalSec.toFixed(1)}s` : 'Static'}
            {page.transition && page.transition.kind !== 'none' ? ` · ${page.transition.kind}` : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="view-page-animation-btn"
            onClick={() => (isPlayingPage ? onStop() : onPlayPage())}
            className={cn(
              'flex-1 h-8 rounded-lg px-2.5 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all nx-tactile',
              isPlayingPage
                ? 'bg-rose-500/85 hover:bg-rose-500 text-white'
                : 'bg-gradient-to-r from-[#02C0CC] to-[#7630D7] hover:brightness-110 text-white shadow-sm'
            )}
            title="Jalankan simulasi semua animasi & transisi di halaman ini langsung di kanvas utama"
          >
            {isPlayingPage ? (
              <>
                <Square size={10} fill="currentColor" /> Stop Halaman
              </>
            ) : (
              <>
                <Play size={11} fill="currentColor" /> View Page Animasi
              </>
            )}
          </button>

          {pageCount > 1 && (
            <button
              type="button"
              data-testid="simulate-all-pages-btn"
              onClick={() => (isPlayingAll ? onStop() : onPlayAllPages())}
              className={cn(
                'h-8 rounded-lg border px-2.5 text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-all shrink-0 nx-tactile',
                isPlayingAll
                  ? 'border-rose-400/60 bg-rose-500/85 text-white hover:bg-rose-500'
                  : 'border-[#02C0CC]/35 bg-[#02C0CC]/10 text-[#67E8F9] hover:bg-[#02C0CC]/20 hover:text-white'
              )}
              title={`Simulasikan animasi seluruh ${pageCount} slide secara berurutan langsung di kanvas`}
            >
              {isPlayingAll ? (
                <>
                  <Square size={9} fill="currentColor" /> Stop
                </>
              ) : (
                <>
                  <MonitorPlay size={12} /> Semua ({pageCount})
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function elementLabel(el: AnyElement): string {
  if (el.name) return el.name.slice(0, 26)
  if (el.type === 'text') return el.text.replace(/\s+/g, ' ').slice(0, 26) || 'Text'
  return el.type.charAt(0).toUpperCase() + el.type.slice(1)
}

/** Visual Mini-Timeline + Play Order pane (Gantt bars + click step indicators). */
function AnimationOrder({ page, compact = false }: { page: PageData; compact?: boolean }) {
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const setSelection = useEditorStore((s) => s.setSelection)
  const setAnimationOrder = useEditorStore((s) => s.setAnimationOrder)
  const playElementAnimation = useEditorStore((s) => s.playElementAnimation)
  const { items } = animationSchedule(page)
  if (!items.length) {
    return compact ? null : (
      <div className="text-center py-6 text-[11px] text-white/40 border border-dashed border-white/10 rounded-xl">
        Belum ada elemen beranimasi di slide ini. Pilih preset di tab Choreography atau pilih objek di kanvas.
      </div>
    )
  }

  const maxEnd = Math.max(1.5, ...items.map((it) => it.end))
  const move = (from: number, to: number) => {
    const ids = items.map((it) => it.el.id)
    ids.splice(to, 0, ...ids.splice(from, 1))
    setAnimationOrder(ids)
  }

  return (
    <div data-testid="animation-order">
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[11px] font-semibold text-white/65">
          {compact ? 'Play order' : 'Visual Timeline & Urutan'}
        </span>
        {!compact && <span className="text-[9.5px] font-mono text-white/40">0s — {maxEnd.toFixed(1)}s</span>}
      </div>
      <div className="space-y-1.5">
        {items.map(({ el, step, start, end }, i) => {
          const a = el.animation as ElementAnimation
          const leftPct = Math.min(92, (start / maxEnd) * 100)
          const widthPct = Math.max(8, Math.min(100 - leftPct, ((end - start) / maxEnd) * 100))
          const hasLoop = !!a.loop || (LOOPING_EMPHASIS_KINDS as readonly string[]).includes(a.kind)

          return (
            <div
              key={el.id}
              className={cn(
                'rounded-lg border pl-2 pr-1 py-1.5 transition-colors',
                selectedIds.includes(el.id)
                  ? 'border-[#02C0CC] bg-[#02C0CC]/10'
                  : 'border-white/10 bg-white/[0.02]'
              )}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="w-6 shrink-0 text-[10px] font-bold text-[#02C0CC] flex items-center gap-0.5"
                  title={step ? `Plays on click ${step}` : 'Plays when the page appears'}
                >
                  {a.trigger === 'click' ? (
                    <>
                      <MousePointerClick size={10} />
                      {step}
                    </>
                  ) : (
                    step || '–'
                  )}
                </span>
                <button className="min-w-0 flex-1 text-left cursor-pointer" onClick={() => setSelection([el.id])}>
                  <div className="truncate text-[11px] text-white/90 font-medium">{elementLabel(el)}</div>
                  <div className="text-[9px] text-white/45 flex items-center gap-1 flex-wrap">
                    <span>
                      {ANIMATION_KINDS.find((k) => k.kind === a.kind)?.label}
                      {a.exit ? ' (exit)' : ''}
                    </span>
                    {a.loop && <span className="text-amber-300/80">+ {a.loop.kind}</span>}
                    <span>· {TRIGGERS.find((t) => t.id === (a.trigger ?? 'with'))?.label}</span>
                  </div>
                </button>
                <button
                  onClick={() => {
                    setSelection([el.id])
                    playElementAnimation([el.id])
                  }}
                  aria-label="Putar animasi elemen ini"
                  title="Putar animasi elemen ini di kanvas"
                  className="p-1 text-[#02C0CC]/80 hover:text-[#67E8F9] cursor-pointer"
                >
                  <Play size={11} fill="currentColor" />
                </button>
                <button
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                  aria-label="Play earlier"
                  title="Play earlier"
                  className="p-1 text-white/60 hover:text-white disabled:opacity-25 cursor-pointer"
                >
                  <ChevronUp size={13} />
                </button>
                <button
                  disabled={i === items.length - 1}
                  onClick={() => move(i, i + 1)}
                  aria-label="Play later"
                  title="Play later"
                  className="p-1 text-white/60 hover:text-white disabled:opacity-25 cursor-pointer"
                >
                  <ChevronDown size={13} />
                </button>
              </div>

              {/* Visual Gantt timing bar */}
              {!compact && (
                <div className="mt-1.5 relative h-2 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className={cn(
                      'absolute top-0 bottom-0 rounded-full',
                      a.exit
                        ? 'bg-rose-400/80'
                        : a.trigger === 'click'
                          ? 'bg-violet-400/85'
                          : 'bg-[#02C0CC]/85'
                    )}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  />
                  {hasLoop && (
                    <div
                      className="absolute top-0 bottom-0 right-0 bg-amber-400/35"
                      style={{ left: `${Math.min(98, leftPct + widthPct)}%` }}
                      title="Continuous loop active"
                    />
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Animated visual mini-glyphs (GPU CSS hover preview via globals.css). */
function AnimationGlyph({ kind }: { kind: AnimationKind }) {
  const animClass = kind === 'none' ? '' : `nx-glyph-${kind}`
  return (
    <div className="mx-auto w-8 h-7 rounded-md bg-white/[0.06] flex items-center justify-center overflow-hidden">
      {kind === 'none' ? (
        <RotateCcw size={12} className="text-white/40" />
      ) : kind === 'count_up' ? (
        <span className={cn('text-[9.5px] font-extrabold font-mono text-[#02C0CC]', animClass)}>123</span>
      ) : kind === 'typewriter' || kind === 'word_reveal' ? (
        <span className={cn('text-[9.5px] font-bold tracking-tight text-[#02C0CC]', animClass)}>Abc</span>
      ) : (
        <div
          className={cn(
            'w-3.5 h-3.5 rounded-[4px] bg-gradient-to-br from-[#02C0CC] to-[#7630D7] shadow-sm',
            animClass
          )}
        />
      )}
    </div>
  )
}

function SfxPicker({
  label,
  value,
  onChange,
}: {
  label: string
  value: string | undefined
  onChange: (sfxId: string | undefined) => void
}) {
  return (
    <div className="mt-2" data-testid="sfx-picker">
      <span className="text-[10px] font-semibold text-white/55 block mb-1.5">{label}</span>
      <div className="flex items-center gap-1.5">
        <select
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value || undefined)}
          className="min-w-0 flex-1 rounded-md border border-white/10 bg-[#16181D] px-2 py-1.5 text-[11px] text-white/85 outline-none focus:border-[#02C0CC]"
          aria-label={label}
        >
          <option value="">None</option>
          {SFX_PACK.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label} · {s.seconds}s
            </option>
          ))}
        </select>
        <button
          onClick={() => value && playSfx(value, 0.8)}
          disabled={!value}
          title={value ? 'Audition this sound' : 'Pick a sound first'}
          aria-label={`Audition ${label}`}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/10 text-white/60 transition-colors hover:text-white hover:border-white/25 disabled:opacity-40 nx-tactile"
        >
          <Volume2 size={13} />
        </button>
      </div>
      <p className="mt-1 text-[9px] leading-snug text-white/30">
        Plays in Preview and Present.
      </p>
    </div>
  )
}
