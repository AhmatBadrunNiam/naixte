'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { Sparkles, X, Zap, Play, RotateCcw, RotateCw, ArrowLeft, ArrowRight, ArrowUp, ArrowDown, ChevronUp, ChevronDown, MousePointerClick, Volume2 } from 'lucide-react'
import { useEditorStore } from '@/store/editor-store'
import { ANIMATION_KINDS, DIRECTIONAL_TRANSITIONS, TRANSITION_KINDS, animationSchedule, defaultDirection, flattenAnimations, isEmphasis, isTurning } from '@/lib/animations'
import { SFX_PACK, isSfxId } from '@/lib/assets/sfx-pack'
import { playSfx } from '@/lib/sfx'
import type { AnimationDirection, AnimationEasing, AnimationKind, AnimationSpeed, AnimationTrigger, AnyElement, ElementAnimation, PageData, PageTransition } from '@/lib/types'
import { SPEED_PRESETS } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'

const TransitionStage = dynamic(() => import('./canvas/transition-stage'), { ssr: false })

const EASINGS: { id: AnimationEasing; label: string }[] = [
  { id: 'linear', label: 'Linear' },
  { id: 'easeIn', label: 'Ease in' },
  { id: 'easeOut', label: 'Ease out' },
  { id: 'easeInOut', label: 'Ease in-out' },
  { id: 'spring', label: 'Spring' },
]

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

const DIRECTIONAL_KINDS: AnimationKind[] = ['pan', 'fly', 'rise', 'wipe', 'rotate', 'spin']

/**
 * Animate panel (canva-style side panel) — tabs: Page / Element.
 * Element tab animates the current selection; Page tab sets the page
 * transition + Magic Animate for the whole page.
 */
export function AnimatePanel({ onClose }: { onClose: () => void }) {
  // opened with something selected = the user wants to animate that
  const [tab, setTab] = useState<'page' | 'element'>(() => (useEditorStore.getState().selectedIds.length ? 'element' : 'page'))
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const setElementAnimation = useEditorStore((s) => s.setElementAnimation)
  const setPageTransition = useEditorStore((s) => s.setPageTransition)
  const pushHistory = useEditorStore((s) => s.pushHistory)
  const magicAnimateCurrentPage = useEditorStore((s) => s.magicAnimateCurrentPage)
  const clearPageAnimations = useEditorStore((s) => s.clearPageAnimations)
  const setPreviewOpen = useEditorStore((s) => s.setPreviewOpen)
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const [speed, setSpeed] = useState<AnimationSpeed>('medium')
  const [showSpeed, setShowSpeed] = useState(false)

  const page = pages[currentPage]
  const selection = selectedIds.length > 0
  const selectedAnim = selection
    ? page.elements.find((e) => e.id === selectedIds[0])?.animation
    : undefined
  const pageTransition = page?.transition

  const applyKind = (kind: AnimationKind) => {
    if (!selection) return
    if (kind === 'none') {
      setElementAnimation(selectedIds, null)
      return
    }
    const base: ElementAnimation = {
      kind,
      duration: SPEED_PRESETS[speed],
      delay: 0,
      easing: kind === 'pop' ? 'spring' : 'easeOut',
      direction: DIRECTIONAL_KINDS.includes(kind) ? defaultDirection(kind) : undefined,
      // like PowerPoint: a new effect waits for a click; a changed one keeps its timing
      trigger: selectedAnim ? selectedAnim.trigger : 'click',
      ...(selectedAnim?.exit && !isEmphasis(kind) ? { exit: true } : {}),
      ...(selectedAnim ? { delay: selectedAnim.delay, duration: selectedAnim.duration } : {}),
      ...(selectedAnim?.sfxId ? { sfxId: selectedAnim.sfxId } : {}),
    }
    setElementAnimation(selectedIds, base)
  }

  const patchAnim = (patch: Partial<ElementAnimation>, live = false) => {
    if (!selection || !selectedAnim) return
    setElementAnimation(selectedIds, { ...selectedAnim, ...patch }, live)
  }

  const applyTransition = (kind: PageTransition['kind']) => {
    if (kind === 'none') {
      setPageTransition(null)
      return
    }
    setPageTransition({
      kind,
      duration: pageTransition?.kind === kind ? pageTransition.duration : 0.7,
      direction: pageTransition?.direction ?? 'left',
      ...(isSfxId(pageTransition?.sfxId) ? { sfxId: pageTransition.sfxId } : {}),
    })
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 pt-4 pb-3 shrink-0">
        <h2 className="font-bold text-sm text-white flex items-center gap-2">
          <Zap size={15} className="text-[#02C0CC]" /> Animate
        </h2>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full text-white/70 hover:bg-white/10 hover:text-white h-7 w-7"
          onClick={onClose}
          aria-label="Close animate panel"
        >
          <X size={14} />
        </Button>
      </div>

      {page && <LivePreview page={page} previous={pages[currentPage - 1] ?? null} />}

      {/* tabs — canva: Page / Element / Text (we fold text into element) */}
      <div className="px-4 pb-3 shrink-0">
        <div className="flex gap-1 rounded-lg bg-white/[0.05] p-0.5">
          {(['page', 'element'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cn(
                'flex-1 rounded-md px-2 py-1.5 text-[11px] font-semibold capitalize transition-colors cursor-pointer',
                tab === t ? 'bg-white/[0.12] text-white' : 'text-white/50 hover:text-white/80'
              )}
            >
              {t === 'page' ? 'Page' : 'Element'}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4">
        {/* ── Page tab ─────────────────────────────── */}
        {tab === 'page' && (
          <div className="space-y-4">
            {/* Magic Animate */}
            <button
              className="w-full rounded-xl bg-gradient-to-r from-[#00C4CC] to-[#7630D7] p-[1px] cursor-pointer group"
              onClick={() => {
                magicAnimateCurrentPage(speed)
                toast({ title: 'Magic Animate applied', description: 'Every element got a fitting animation. Preview to see it play.' })
              }}
            >
              <div className="rounded-[11px] bg-[#16181D] px-3 py-3 flex items-center gap-2.5 group-hover:bg-transparent transition-colors">
                <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#00C4CC] to-[#7630D7] flex items-center justify-center shrink-0">
                  <Sparkles size={16} className="text-white" />
                </div>
                <div className="text-left">
                  <div className="text-[13px] font-bold text-white">Magic Animate</div>
                  <div className="text-[11px] text-white/55">One click — animate everything on this page</div>
                </div>
              </div>
            </button>

            {/* speed */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-semibold text-white/60">Animation speed</span>
                <button
                  className="text-[10px] text-[#02C0CC] font-semibold cursor-pointer"
                  onClick={() => setShowSpeed((v) => !v)}
                >
                  {showSpeed ? 'hide presets' : 'show presets'}
                </button>
              </div>
              {showSpeed && (
                <div className="grid grid-cols-3 gap-1.5 mb-2">
                  {(Object.keys(SPEED_PRESETS) as AnimationSpeed[]).map((s) => (
                    <button
                      key={s}
                      onClick={() => setSpeed(s)}
                      className={cn(
                        'rounded-lg border px-2 py-1.5 text-[11px] font-semibold capitalize cursor-pointer transition-colors',
                        speed === s ? 'border-[#02C0CC] bg-[#02C0CC]/10 text-white' : 'border-white/10 text-white/60 hover:border-white/25'
                      )}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* page transition */}
            <div>
              <span className="text-[11px] font-semibold text-white/60 block mb-1.5">Page transition</span>
              <p className="text-[10px] text-white/35 mb-2">Plays when this page appears after another.</p>
              <div className="grid grid-cols-2 gap-1.5">
                {TRANSITION_KINDS.map((t) => (
                  <button
                    key={t.kind}
                    onClick={() => applyTransition(t.kind)}
                    className={cn(
                      'rounded-lg border px-2.5 py-2 text-left cursor-pointer transition-colors',
                      pageTransition?.kind === t.kind
                        ? 'border-[#02C0CC] bg-[#02C0CC]/10'
                        : 'border-white/10 hover:border-white/25'
                    )}
                  >
                    <div className="text-[12px] font-semibold text-white/90">{t.label}</div>
                    <div className="text-[10px] text-white/40">{t.hint}</div>
                  </button>
                ))}
              </div>

              {pageTransition && pageTransition.kind !== 'none' && (
                <div className="mt-2.5">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-semibold text-white/50">Duration</span>
                    <span className="text-[10px] text-white/60">{pageTransition.duration.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={2.5}
                    step={0.1}
                    value={pageTransition.duration}
                    // one undo step per drag, not one per tick
                    onPointerDown={pushHistory}
                    onKeyDown={pushHistory}
                    onChange={(e) =>
                      setPageTransition({ ...pageTransition, duration: Number(e.target.value) }, { live: true })
                    }
                    className="w-full accent-[#02C0CC]"
                    aria-label="Transition duration"
                  />
                  {DIRECTIONAL_TRANSITIONS.includes(pageTransition.kind) && (
                    <div className="flex gap-1 mt-2">
                      {PAGE_DIRECTIONS.map((d) => (
                        <button
                          key={d.id}
                          title={d.label}
                          onClick={() => setPageTransition({ ...pageTransition, direction: d.id })}
                          className={cn(
                            'flex-1 rounded-md border py-1.5 flex items-center justify-center cursor-pointer',
                            (pageTransition.direction ?? 'left') === d.id
                              ? 'border-[#02C0CC] bg-[#02C0CC]/10 text-white'
                              : 'border-white/10 text-white/50 hover:border-white/25'
                          )}
                        >
                          <d.icon size={12} />
                        </button>
                      ))}
                    </div>
                  )}
                  {/* Sound wave: transition SFX — the 16 offline pack sounds,
                      auditioned inline, stored on the transition config */}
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
                  className="mt-2.5 w-full border border-white/10 text-white/80 hover:bg-white/10 hover:text-white"
                  onClick={() => {
                    setPageTransition(pageTransition ?? null, { allPages: true })
                    toast({ title: `Transition applied to all ${pages.length} pages` })
                  }}
                >
                  Apply to all pages
                </Button>
              )}
            </div>

            {/* actions */}
            <div className="flex gap-2">
              <Button
                size="sm"
                className="flex-1 btn-brand-gradient gap-1.5"
                onClick={() => setPreviewOpen(true)}
              >
                <Play size={12} /> Preview animations
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-white/70 hover:bg-white/10 hover:text-white gap-1.5"
                onClick={() => clearPageAnimations()}
                title="Remove all animations from this page"
              >
                <RotateCcw size={12} /> Clear
              </Button>
            </div>
          </div>
        )}

        {/* ── Element tab ──────────────────────────── */}
        {tab === 'element' && (
          <div className="space-y-4">
            {!selection ? (
              <div className="text-center py-10 px-2">
                <Zap size={26} className="mx-auto text-white/20 mb-2" />
                <div className="text-[13px] font-semibold text-white/60">Select an element</div>
                <p className="text-[11px] text-white/40 mt-1">
                  Pick one or more elements on the canvas, then choose an animation.
                </p>
              </div>
            ) : (
              <>
                <p className="text-[11px] text-white/50">
                  Animating {selectedIds.length} element{selectedIds.length > 1 ? 's' : ''}
                </p>

                <div className="grid grid-cols-3 gap-1.5">
                  {ANIMATION_KINDS.map((k) => (
                    <button
                      key={k.kind}
                      onClick={() => applyKind(k.kind)}
                      title={k.hint}
                      className={cn(
                        'rounded-lg border px-2 py-2 text-center cursor-pointer transition-colors',
                        (selectedAnim?.kind ?? 'none') === k.kind
                          ? 'border-[#02C0CC] bg-[#02C0CC]/10'
                          : 'border-white/10 hover:border-white/25'
                      )}
                    >
                      <AnimationGlyph kind={k.kind} />
                      <div className="text-[11px] font-semibold text-white/85 mt-1">{k.label}</div>
                    </button>
                  ))}
                </div>

                {/* timing controls */}
                {selectedAnim && selectedAnim.kind !== 'none' && (
                  <div className="space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3">
                    <div>
                      <span className="text-[10px] font-semibold text-white/50 block mb-1.5">Start</span>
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
                        <span className="text-[10px] font-semibold text-white/50 block mb-1.5">Effect</span>
                        <div className="grid grid-cols-2 gap-1">
                          <button onClick={() => patchAnim({ exit: undefined })} className={optionClass(!selectedAnim.exit)} title="The element appears">Entrance</button>
                          <button onClick={() => patchAnim({ exit: true })} className={optionClass(!!selectedAnim.exit)} title="The element disappears">Exit</button>
                        </div>
                      </div>
                    )}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-semibold text-white/50">Duration</span>
                        <span className="text-[10px] text-white/60">{selectedAnim.duration.toFixed(1)}s</span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={4}
                        step={0.1}
                        value={selectedAnim.duration}
                        onPointerDown={pushHistory}
                        onKeyDown={pushHistory}
                        onChange={(e) => patchAnim({ duration: Number(e.target.value) }, true)}
                        className="w-full accent-[#02C0CC]"
                        aria-label="Animation duration"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-semibold text-white/50">Delay</span>
                        <span className="text-[10px] text-white/60">{selectedAnim.delay.toFixed(1)}s</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={5}
                        step={0.1}
                        value={selectedAnim.delay}
                        onPointerDown={pushHistory}
                        onKeyDown={pushHistory}
                        onChange={(e) => patchAnim({ delay: Number(e.target.value) }, true)}
                        className="w-full accent-[#02C0CC]"
                        aria-label="Animation delay"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold text-white/50 block mb-1.5">Easing</span>
                      <div className="grid grid-cols-3 gap-1">
                        {EASINGS.map((e) => (
                          <button
                            key={e.id}
                            onClick={() => patchAnim({ easing: e.id })}
                            className={cn(
                              'rounded-md border py-1 text-[10px] font-semibold cursor-pointer',
                              (selectedAnim.easing ?? 'easeOut') === e.id
                                ? 'border-[#02C0CC] bg-[#02C0CC]/10 text-white'
                                : 'border-white/10 text-white/50 hover:border-white/25'
                            )}
                          >
                            {e.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {DIRECTIONAL_KINDS.includes(selectedAnim.kind) && (
                      <div>
                        <span className="text-[10px] font-semibold text-white/50 block mb-1.5">Direction</span>
                        <div className="flex gap-1">
                          {(isTurning(selectedAnim.kind) ? TURN_DIRECTIONS : DIRECTIONS).map((d) => (
                            <button
                              key={d.id}
                              title={d.label}
                              aria-label={d.label}
                              onClick={() => patchAnim({ direction: d.id })}
                              className={cn(
                                'flex-1 rounded-md border py-1.5 flex items-center justify-center cursor-pointer',
                                (selectedAnim.direction ?? defaultDirection(selectedAnim.kind)) === d.id
                                  ? 'border-[#02C0CC] bg-[#02C0CC]/10 text-white'
                                  : 'border-white/10 text-white/50 hover:border-white/25'
                              )}
                            >
                              <d.icon size={12} />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {/* Sound wave: element animation SFX — fires when the
                        animation triggers (at its delay) in preview/present */}
                    <SfxPicker
                      label={selectedAnim.exit ? 'Exit sound' : isEmphasis(selectedAnim.kind) ? 'Effect sound' : 'Entrance sound'}
                      value={selectedAnim.sfxId}
                      onChange={(sfxId) => patchAnim({ ...(sfxId ? { sfxId } : { sfxId: undefined }) })}
                    />
                  </div>
                )}
              </>
            )}
            {page && <AnimationOrder page={page} />}
          </div>
        )}
      </div>
    </div>
  )
}

const optionClass = (active: boolean) =>
  cn(
    'rounded-md border py-1 text-[10px] font-semibold cursor-pointer',
    active ? 'border-[#02C0CC] bg-[#02C0CC]/10 text-white' : 'border-white/10 text-white/50 hover:border-white/25'
  )

/**
 * Small live stage: replays whatever was just changed, so every choice
 * shows its effect without leaving the editor.
 */
function LivePreview({ page, previous }: { page: PageData; previous: PageData | null }) {
  const width = useEditorStore((s) => s.width)
  const height = useEditorStore((s) => s.height)
  const transitionKey = JSON.stringify(page.transition ?? null)
  const animationKey = JSON.stringify(page.elements.map((e) => e.animation ?? null))
  const seen = useRef({ id: page.id, transitionKey, animationKey })
  const [play, setPlay] = useState({ key: 0, withTransition: true })

  useEffect(() => {
    const before = seen.current
    const transitionChanged = before.transitionKey !== transitionKey
    if (before.id === page.id && !transitionChanged && before.animationKey === animationKey) return
    // wait for a slider drag to settle
    const t = setTimeout(() => {
      seen.current = { id: page.id, transitionKey, animationKey }
      setPlay((p) => ({ key: p.key + 1, withTransition: transitionChanged }))
    }, 200)
    return () => clearTimeout(t)
  }, [page.id, transitionKey, animationKey])

  // clicks play by themselves here
  const flat = useMemo(() => flattenAnimations(page), [page])
  return (
    <div className="px-4 pb-3 shrink-0">
      <button
        onClick={() => setPlay((p) => ({ key: p.key + 1, withTransition: true }))}
        title="Play again"
        aria-label="Play the page animations again"
        className="group relative block w-full h-[150px] rounded-lg bg-black/40 border border-white/10 hover:border-white/25 overflow-hidden cursor-pointer"
      >
        <TransitionStage page={flat} from={previous} designWidth={width} designHeight={height} playKey={play.key} withTransition={play.withTransition} silent />
        <span className="absolute bottom-1.5 right-1.5 z-10 rounded-full bg-black/70 p-1.5 text-white">
          <Play size={11} />
        </span>
      </button>
    </div>
  )
}

function elementLabel(el: AnyElement): string {
  if (el.type === 'text') return el.text.replace(/\s+/g, ' ').slice(0, 28) || 'Text'
  return el.type.charAt(0).toUpperCase() + el.type.slice(1)
}

/** PowerPoint-style animation pane: the page's effects in play order. */
function AnimationOrder({ page }: { page: PageData }) {
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const setSelection = useEditorStore((s) => s.setSelection)
  const setAnimationOrder = useEditorStore((s) => s.setAnimationOrder)
  const { items } = animationSchedule(page)
  if (!items.length) return null

  const move = (from: number, to: number) => {
    const ids = items.map((it) => it.el.id)
    ids.splice(to, 0, ...ids.splice(from, 1))
    setAnimationOrder(ids)
  }
  return (
    <div data-testid="animation-order">
      <span className="text-[11px] font-semibold text-white/60 block mb-1.5">Play order on this page</span>
      <div className="space-y-1">
        {items.map(({ el, step }, i) => {
          const a = el.animation as ElementAnimation
          return (
            <div
              key={el.id}
              className={cn(
                'flex items-center gap-1.5 rounded-md border pl-2 pr-1 py-1',
                selectedIds.includes(el.id) ? 'border-[#02C0CC] bg-[#02C0CC]/10' : 'border-white/10'
              )}
            >
              <span className="w-6 shrink-0 text-[10px] font-bold text-[#02C0CC] flex items-center gap-0.5" title={step ? `Plays on click ${step}` : 'Plays when the page appears'}>
                {a.trigger === 'click' ? <><MousePointerClick size={10} />{step}</> : step || '–'}
              </span>
              <button className="min-w-0 flex-1 text-left cursor-pointer" onClick={() => setSelection([el.id])}>
                <div className="truncate text-[11px] text-white/85">{elementLabel(el)}</div>
                <div className="text-[9px] text-white/45">
                  {ANIMATION_KINDS.find((k) => k.kind === a.kind)?.label}{a.exit ? ' (exit)' : ''} · {TRIGGERS.find((t) => t.id === (a.trigger ?? 'with'))?.label}
                </div>
              </button>
              <button disabled={i === 0} onClick={() => move(i, i - 1)} aria-label="Play earlier" title="Play earlier" className="p-1 text-white/60 hover:text-white disabled:opacity-25 cursor-pointer"><ChevronUp size={13} /></button>
              <button disabled={i === items.length - 1} onClick={() => move(i, i + 1)} aria-label="Play later" title="Play later" className="p-1 text-white/60 hover:text-white disabled:opacity-25 cursor-pointer"><ChevronDown size={13} /></button>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function AnimationGlyph({ kind }: { kind: AnimationKind }) {
  const cls = 'mx-auto w-7 h-7 rounded-md bg-white/[0.06] flex items-center justify-center text-[#02C0CC]'
  switch (kind) {
    case 'none':
      return <div className={cls}><RotateCcw size={12} /></div>
    case 'fade':
      return <div className={cls}><span className="text-[10px] font-bold">Fa</span></div>
    case 'rise':
      return <div className={cls}><ArrowUp size={12} /></div>
    case 'pan':
      return <div className={cls}><ArrowRight size={12} /></div>
    case 'pop':
      return <div className={cls}><span className="text-[10px] font-bold">Po</span></div>
    case 'wipe':
      return <div className={cls}><span className="text-[10px] font-bold">Wi</span></div>
    case 'zoom':
      return <div className={cls}><span className="text-[10px] font-bold">Zo</span></div>
    case 'rotate':
      return <div className={cls}><RotateCcw size={12} className="rotate-[135deg]" /></div>
    case 'breathe':
      return <div className={cls}><span className="text-[10px] font-bold">Br</span></div>
    default:
      return <div className={cls}><span className="text-[10px] font-bold capitalize">{kind.slice(0, 2)}</span></div>
  }
}

/**
 * Sound wave: the SFX picker — a compact select over the 16 offline
 * pack sounds with an inline audition button. `value` undefined =
 * "None". Changing the pick previews nothing (Preview plays it in
 * context); the speaker button auditions immediately.
 */
function SfxPicker({ label, value, onChange }: { label: string; value: string | undefined; onChange: (sfxId: string | undefined) => void }) {
  return (
    <div className="mt-2.5" data-testid="sfx-picker">
      <span className="text-[10px] font-semibold text-white/50 block mb-1.5">{label}</span>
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
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/10 text-white/60 transition-colors hover:text-white hover:border-white/25 disabled:opacity-40"
        >
          <Volume2 size={13} />
        </button>
      </div>
      <p className="mt-1 text-[9px] leading-snug text-white/30">
        Plays in Preview and Present. For video export, insert the sound from the Audio panel as an autoplay element instead.
      </p>
    </div>
  )
}
