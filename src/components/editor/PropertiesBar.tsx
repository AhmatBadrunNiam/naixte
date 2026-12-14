'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  Bold, Italic, Underline, Strikethrough, CaseUpper, AlignLeft, AlignCenter, AlignRight,
  AlignJustify, Minus, Plus, LetterText, Percent, Sparkles, Move, CopyPlus, Trash2,
  Group, Ungroup, ArrowUpToLine, ArrowDownToLine, BringToFront, SendToBack,
  AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd,
  AlignHorizontalJustifyStart, AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd,
  AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter,
  FlipHorizontal, FlipVertical, Sun, Contrast, Palette, RotateCcw, Replace, Lock, LockOpen,
  Layers, SquareDashed, Crop, Spline, Table2, Rows3, Columns3, Trash, Upload, ExternalLink,
  Music, Film, Play, Repeat, Volume2, VolumeX, SlidersHorizontal, Activity, Puzzle, LayoutGrid, Wand2,
  BarChart3, LineChart, PieChart, ScatterChart, List, ListOrdered, Languages, Shrink, Hexagon, Shapes, Zap, PaintRoller, Image as ImageIcon, X,
} from 'lucide-react'
import { useEditorStore, selectedElements, currentPageData } from '@/store/editor-store'
import type { AudioElement, BlendMode, ChartElement, ChartSeries, ConnectorRouting, EmbedElement, FrameElement, GroupElement, ImageElement, LineElement, LineEndCap, PluginElement, ShapeElement, StickerElement, StrokeDashStyle, TableElement, TextElement, VideoElement, AnyElement, FrameShape, ChartKind } from '@/lib/types'
import { effectiveDashStyle, effectiveEndCap, effectiveStartCap, toSmartPatch } from '@/lib/connectors'
import { extractGroupColors } from '@/lib/canva-power-ops'
import { parseSpreadsheetText } from '@/lib/editor-utils'
import { FRAME_SHAPES, FRAME_SHAPE_LABELS, isGroup, CHART_KINDS, CHART_KIND_LABELS, createImageElement } from '@/lib/types'
import { readImageFile } from './add-element'
import { pageHoldDuration } from '@/lib/animations'
import { CHART_PALETTE, MAX_CHART_LABELS, MAX_CHART_SERIES, CHART_VALUE_LIMIT } from '@/lib/chart-geometry'
import { TEXT_EFFECTS } from '@/lib/types'
import { beatSourceOf } from '@/lib/media/beat-detect'
import { cn } from '@/lib/utils'
import { getPluginSystemState, subscribePluginSystem } from '@/lib/plugins/renderer-cache'
import { applyDesignAction } from '@/lib/design-actions'
import { normalizeSpans } from '@/lib/rich-text'
import { FontDropdown } from './toolbar/FontDropdown'
import { ColorMenu } from './toolbar/ColorMenu'
import { IMAGE_FILTER_PRESETS, DUOTONE_PRESETS, applyPresetToImageData, isImageFilterId, clampFilterIntensity } from '@/lib/image-filters'
import { MASK_SHAPES, MASK_SHAPE_LABELS, isMaskShape, maskPolygon } from '@/lib/shapes'
import { useLoadedImage } from './canvas/use-loaded-image'
import { ToolbarPopover, SliderRow, IconTile } from './toolbar/popover-kit'
import { BgRemoverPopover, MagicEraserPopover, EnhanceButton, UpscaleButton, BrushEraserDialog, AltTextPopover, AutoAdjustButton } from './ImageAI'

/** Normalize any hex/css color to a valid 6-digit `#rrggbb` string for `<input type="color">`. */
function toHex6(color: string | undefined, fallback: string): string {
  if (!color) return fallback
  const trimmed = color.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed
    return `#${r}${r}${g}${g}${b}${b}`
  }
  if (/^#[0-9a-fA-F]{8}$/.test(trimmed)) return trimmed.slice(0, 7)
  return fallback
}

const ALIGN_ICONS = {
  left: AlignLeft,
  center: AlignCenter,
  right: AlignRight,
  justify: AlignJustify,
} as const

const EFFECT_PREVIEW: Record<string, React.CSSProperties> = {
  none: {},
  shadow: { textShadow: '2px 3px 4px rgba(0,0,0,0.7)' },
  lift: { textShadow: '0 4px 0 rgba(0,0,0,0.75)' },
  glow: { textShadow: '0 0 10px rgba(255,255,255,0.9)' },
  hollow: { color: 'transparent', WebkitTextStroke: '0.8px #fff' },
  outline: { WebkitTextStroke: '0.7px #fff' },
  background: { background: '#EFEFEF', color: '#7630D7', padding: '2px 6px', borderRadius: 4 },
  splice: { textShadow: '0 -2px 0 rgba(255,255,255,0.4), 0 2px 0 rgba(255,255,255,0.4)' },
  neon: { textShadow: '0 0 6px #7630D7, 0 0 14px #7630D7, 0 0 22px #9954FF' },
  echo: { textShadow: '4px 4px 0 rgba(255,255,255,0.35)' },
}

/** Canva-2026 contextual toolbar. Desktop: floating rounded pill centered above the canvas. Mobile: bottom bar. */
export function ContextToolbar({ variant = 'floating' }: { variant?: 'floating' | 'topbar' | 'mobile' }) {
  const state = useEditorStore()
  const sel = selectedElements(state)
  if (sel.length === 0) return null

  const ids = sel.map((e) => e.id)
  const update = state.updateElements
  const updateLive = state.updateElementsLive

  const first = sel[0]
  const isMulti = sel.length > 1
  const text = first.type === 'text' ? (first as TextElement) : null
  const shape = ['rect', 'ellipse', 'triangle', 'star', 'polygon', 'path'].includes(first.type) ? (first as ShapeElement) : null
  const line = first.type === 'line' ? (first as LineElement) : null
  const image = first.type === 'image' ? (first as ImageElement) : null
  const sticker = first.type === 'sticker' ? (first as StickerElement) : null
  const group = first.type === 'group' ? first : null
  const table = first.type === 'table' ? (first as TableElement) : null
  const frame = first.type === 'frame' ? (first as FrameElement) : null
  const embed = first.type === 'embed' ? (first as EmbedElement) : null
  const chart = first.type === 'chart' ? (first as ChartElement) : null
  const plugin = first.type === 'plugin' ? (first as PluginElement) : null
  const audio = first.type === 'audio' ? (first as AudioElement) : null
  const video = first.type === 'video' ? (first as VideoElement) : null
  // v0.11: the page's beat grid — powers the Beat Sync popover below
  const beatSource = beatSourceOf(currentPageData(state))

  const canGroup = isMulti
  const canUngroup = sel.some((e) => isGroup(e))

  return (
    <div
      data-testid="floating-object-toolbar"
      className={cn(
        'flex items-center gap-0.5 min-w-0 overflow-x-auto cv-scroll-dark',
        variant === 'floating'
          ? 'h-11 items-center px-2 rounded-2xl bg-[#1B1D24]/95 border border-white/15 shadow-[0_8px_30px_rgba(0,0,0,0.45)] backdrop-blur-md'
          : variant === 'topbar'
            ? 'h-14 items-center px-1'
            : 'h-14 items-center px-2 bg-[#16181D] border-t border-white/[0.09]'
      )}
      aria-label="Selected element common controls"
      style={{ scrollbarWidth: 'none' }}
    >
      {/* ── multi-select (Feature 4: Batch Edit + Feature 7: Tidy Up) ── */}
      {isMulti ? (() => {
        const hasTextLike = sel.some((e) => e.type === 'text' || ['rect', 'ellipse', 'triangle', 'star', 'polygon', 'path'].includes(e.type))
        const firstText = sel.find((e) => e.type === 'text') as TextElement | undefined
        const sampleColor =
          first.type === 'text'
            ? first.fill
            : first.type === 'line' || first.type === 'stroke'
              ? first.stroke
              : first.type === 'image'
                ? (first.tintColor ?? '#7630D7')
                : 'fill' in first && typeof first.fill === 'string'
                  ? first.fill
                  : '#7630D7'
        const avgOpacity = Math.round((sel.reduce((s, e) => s + e.opacity, 0) / sel.length) * 100)
        return (
          <>
            <span className="text-[12px] font-semibold text-white/85 px-2 shrink-0">{sel.length} selected</span>
            <ColorMenu
              value={sampleColor}
              onChange={(c, committed) => state.batchStyleSelection({ color: c }, !committed)}
              title="Batch colour (all selected)"
            />
            {hasTextLike && (
              <>
                <FontDropdown
                  value={firstText?.fontFamily ?? 'Poppins'}
                  onChange={(f) => state.batchStyleSelection({ fontFamily: f })}
                />
                <div className="flex items-center shrink-0">
                  <TBtn
                    onClick={() => state.batchStyleSelection({ fontSize: Math.max(8, (firstText?.fontSize ?? 18) - 2) })}
                    title="Decrease font size (all selected)"
                    ariaLabel="Batch decrease font size"
                    className="!rounded-r-none"
                  >
                    <Minus size={13} />
                  </TBtn>
                  <span className="h-8 px-1.5 bg-white/[0.06] border-y border-white/10 text-white/85 text-[11.5px] flex items-center tabular-nums">
                    {Math.round(firstText?.fontSize ?? 18)}
                  </span>
                  <TBtn
                    onClick={() => state.batchStyleSelection({ fontSize: Math.min(200, (firstText?.fontSize ?? 18) + 2) })}
                    title="Increase font size (all selected)"
                    ariaLabel="Batch increase font size"
                    className="!rounded-l-none"
                  >
                    <Plus size={13} />
                  </TBtn>
                </div>
                <TBtn
                  onClick={() => state.batchStyleSelection({ bold: !(firstText?.bold ?? false) })}
                  dataActive={firstText?.bold}
                  title="Batch Bold"
                  ariaLabel="Batch Bold"
                >
                  <Bold size={14} />
                </TBtn>
              </>
            )}
            <ToolbarPopover
              trigger={(open) => (
                <button className="cv-tbtn" data-active={open} aria-label="Batch transparency" title="Batch transparency">
                  <Percent size={14} />
                </button>
              )}
            >
              <SliderRow
                label="Transparency (all selected)"
                value={avgOpacity}
                min={0}
                max={100}
                step={1}
                onChange={(v) => state.batchStyleSelection({ opacity: v / 100 }, true)}
                onCommit={() => state.batchStyleSelection({ opacity: avgOpacity / 100 }, false)}
                format={(v) => `${100 - v}% transparent`}
              />
            </ToolbarPopover>
            <Divider />
            <button
              type="button"
              data-testid="tidy-up-btn"
              onClick={() => state.tidyUpSelection('auto')}
              className="cv-tbtn gap-1 !px-2.5 text-[#02C0CC]"
              title="Tidy up — rata & jarak seragam otomatis"
              aria-label="Tidy up selection"
            >
              <Sparkles size={13} />
              <span className="text-[12px] font-medium">Tidy up</span>
            </button>
            <TBtn onClick={() => state.groupSelection()} disabled={!canGroup} title="Group (Ctrl+G)" ariaLabel="Group">
              <Group size={15} />
            </TBtn>
            <TBtn onClick={() => state.ungroupSelection()} disabled={!canUngroup} title="Ungroup (Ctrl+Shift+G)" ariaLabel="Ungroup">
              <Ungroup size={15} />
            </TBtn>
            <Divider />
            <PositionPopover ids={ids} count={sel.length} />
            <Divider />
            <TBtn onClick={() => state.duplicateSelection()} title="Duplicate (Ctrl+D)" ariaLabel="Duplicate">
              <CopyPlus size={15} />
            </TBtn>
            <TBtn onClick={() => state.deleteSelection()} title="Delete (Del)" ariaLabel="Delete" danger>
              <Trash2 size={15} />
            </TBtn>
          </>
        )
      })() : text ? (
        <>
          <FontDropdown value={text.fontFamily} onChange={(f) => update(ids, { fontFamily: f })} />
          {/* size stepper */}
          <div className="flex items-center shrink-0">
            <TBtn onClick={() => update(ids, { fontSize: Math.max(6, text.fontSize - 2) })} title="Decrease font size" ariaLabel="Decrease font size" className="!rounded-r-none">
              <Minus size={14} />
            </TBtn>
            <input
              type="number"
              value={Math.round(text.fontSize)}
              min={6}
              max={400}
              onChange={(e) => { const v = Number(e.target.value); if (v >= 6 && v <= 400) updateLive(ids, { fontSize: v }) }}
              onBlur={() => update(ids, { fontSize: text.fontSize })}
              className="h-8 w-10 bg-white/[0.06] border-y border-white/10 text-white text-[12px] text-center outline-none focus:border-[#7630D7] [color-scheme:dark]"
              aria-label="Font size"
            />
            <TBtn onClick={() => update(ids, { fontSize: Math.min(400, text.fontSize + 2) })} title="Increase font size" ariaLabel="Increase font size" className="!rounded-l-none">
              <Plus size={14} />
            </TBtn>
          </div>

          <ColorMenu
            value={text.fill}
            gradient={text.fillGradient ?? null}
            onChange={(c, committed) => committed ? update(ids, { fill: c, fillGradient: null }) : updateLive(ids, { fill: c, fillGradient: null })}
            onGradient={(g, committed) => { const patch = g ? { fillGradient: g, fill: g.from } : { fillGradient: null }; if (committed) update(ids, patch); else updateLive(ids, patch) }}
            title="Text colour"
          />

          {/* v0.15 (R1): while the element carries rich spans, per-range
              styles rule the canvas — offer the honest one-click clear back
              to the flat base style instead of misleading flat toggles */}
          {normalizeSpans(text.spans, text.text) ? (
            <button
              className="cv-tbtn"
              style={{ width: 'auto', padding: '0 10px', fontSize: 11, gap: 6 }}
              onClick={() => update(ids, { spans: null })}
              title="Rich text active — clear per-range styling back to the base style"
              aria-label="Clear rich text styling"
              data-testid="clear-rich-text"
            >
              Rich text · Clear
            </button>
          ) : (
            <>
              <TBtn onClick={() => update(ids, { bold: !text.bold })} dataActive={text.bold} title="Bold" ariaLabel="Bold">
                <Bold size={14} />
              </TBtn>
              <TBtn onClick={() => update(ids, { italic: !text.italic })} dataActive={text.italic} title="Italic" ariaLabel="Italic">
                <Italic size={14} />
              </TBtn>
              <TBtn onClick={() => update(ids, { underline: !text.underline })} dataActive={text.underline} title="Underline" ariaLabel="Underline">
                <Underline size={14} />
              </TBtn>
              <TBtn onClick={() => update(ids, { strike: !text.strike })} dataActive={text.strike} title="Strikethrough" ariaLabel="Strikethrough">
                <Strikethrough size={14} />
              </TBtn>
            </>
          )}
          <TBtn onClick={() => update(ids, { uppercase: !text.uppercase })} dataActive={text.uppercase} title="Uppercase" ariaLabel="Uppercase">
            <CaseUpper size={14} />
          </TBtn>

          {/* alignment */}
          <ToolbarPopover
            trigger={(open) => (
              <button className="cv-tbtn" data-active={open} aria-label="Toggle text alignment" title="Text alignment">
                {(() => { const I = ALIGN_ICONS[text.align] ?? AlignLeft; return <I size={14} /> })()}
              </button>
            )}
          >
            <div className="grid grid-cols-2 gap-1 w-[150px]">
              {(['left', 'center', 'right', 'justify'] as const).map((a) => {
                const I = ALIGN_ICONS[a]
                return (
                  <button
                    key={a}
                    onClick={() => update(ids, { align: a })}
                    className={cn('flex items-center justify-center gap-1.5 h-8 rounded-lg text-[11px] font-medium capitalize', text.align === a ? 'bg-white/[0.16] text-white' : 'text-white/75 hover:bg-white/[0.08]')}
                  >
                    <I size={13} /> <span className="w-[42px] text-left">{a}</span>
                  </button>
                )
              })}
            </div>
          </ToolbarPopover>

          {/* spacing */}
          <ToolbarPopover
            trigger={(open) => (
              <button className="cv-tbtn" data-active={open} aria-label="Advanced settings" title="Letter & line spacing">
                <LetterText size={14} />
              </button>
            )}
          >
            <SliderRow label="Letter spacing" value={text.letterSpacing} min={-10} max={80} step={1} onChange={(v) => updateLive(ids, { letterSpacing: v })} onCommit={() => update(ids, { letterSpacing: text.letterSpacing })} />
            <SliderRow label="Line spacing" value={text.lineHeight} min={0.6} max={3} step={0.05} onChange={(v) => updateLive(ids, { lineHeight: v })} onCommit={() => update(ids, { lineHeight: text.lineHeight })} format={(v) => `${v.toFixed(2)}×`} />
          </ToolbarPopover>

          {/* v0.18 (Wave 3): list + direction + auto-fit */}
          <ToolbarPopover
            width={228}
            trigger={(open) => (
              <button className="cv-tbtn" data-active={open || !!text.listStyle || !!text.autoFit} aria-label="List and fit options" title="List & auto-fit">
                <List size={14} />
              </button>
            )}
          >
            <div className="text-[12px] font-bold text-white/90 mb-1.5">List style</div>
            <div className="flex gap-1 mb-2.5">
              <TBtn onClick={() => update(ids, { listStyle: 'none' })} dataActive={!text.listStyle || text.listStyle === 'none'} title="No list" ariaLabel="No list">
                <List size={13} className="opacity-40 line-through" />
              </TBtn>
              <TBtn onClick={() => update(ids, { listStyle: 'bullet' })} dataActive={text.listStyle === 'bullet'} title="Bulleted list" ariaLabel="Bulleted list" data-testid="list-bullet">
                <List size={13} />
              </TBtn>
              <TBtn onClick={() => update(ids, { listStyle: 'number' })} dataActive={text.listStyle === 'number'} title="Numbered list" ariaLabel="Numbered list" data-testid="list-number">
                <ListOrdered size={13} />
              </TBtn>
            </div>
            <div className="text-[12px] font-bold text-white/90 mb-1.5">Direction</div>
            <div className="flex gap-1 mb-2.5">
              <TBtn onClick={() => update(ids, { direction: 'ltr' })} dataActive={text.direction !== 'rtl'} title="Left to right" ariaLabel="Left to right">
                <span className="text-[11px] font-semibold px-1">LTR</span>
              </TBtn>
              <TBtn onClick={() => update(ids, { direction: 'rtl' })} dataActive={text.direction === 'rtl'} title="Right to left (Arabic, Hebrew…)" ariaLabel="Right to left" data-testid="dir-rtl">
                <Languages size={13} />
              </TBtn>
            </div>
            <label className="flex items-center justify-between text-[12px] text-white/80 mb-1 cursor-pointer" data-testid="autofit-toggle">
              <span className="flex items-center gap-1.5">
                <Shrink size={13} /> Auto-fit
              </span>
              <input type="checkbox" checked={!!text.autoFit} onChange={(e) => update(ids, { autoFit: e.target.checked })} className="accent-[#7630D7]" />
            </label>
            <div className="text-[11px] text-white/40 leading-snug">
              Shrinks the font so the text fits its box — never grows past the set size.
            </div>
          </ToolbarPopover>

          {/* v0.6: curved text (canva “Curve”) */}
          <ToolbarPopover
            width={228}
            trigger={(open) => (
              <button className="cv-tbtn" data-active={open || !!text.curve} aria-label="Curve text" title="Curve text">
                <Spline size={14} />
              </button>
            )}
          >
            <div className="flex items-center justify-between mb-1.5">
              <div className="text-[12px] font-bold text-white/90">Curved text</div>
              <button className="text-[11px] text-white/60 hover:text-white" onClick={() => update(ids, { curve: 0 })}>Reset</button>
            </div>
            <SliderRow label="Curve" value={text.curve ?? 0} min={-180} max={180} step={5} onChange={(v) => updateLive(ids, { curve: v })} onCommit={() => update(ids, { curve: text.curve ?? 0 })} format={(v) => `${v}°`} />
            <div className="flex justify-center pt-1.5">
              <span className="text-[15px] text-white/85" style={{ fontFamily: text.fontFamily, color: text.fill }} aria-hidden="true">
                {(text.curve ?? 0) >= 0 ? '◠' : '◡'} Curved preview
              </span>
            </div>
          </ToolbarPopover>

          {/* transparency + blend mode */}
          <TransparencyBlendPopover el={text} ids={ids} />

          {/* effects */}
          <ToolbarPopover width={276} trigger={(open) => (
            <button className="cv-tbtn gap-1 !px-2.5" data-active={open || (text.effect && text.effect !== 'none')} aria-label="Effects" title="Effects">
              <Sparkles size={14} /> <span className="text-[12px] hidden lg:inline">Effects</span>
            </button>
          )}>
            <div className="text-[12px] font-bold text-white/90 mb-2">Text effects</div>
            <div className="grid grid-cols-3 gap-1.5">
              {TEXT_EFFECTS.map((fx) => {
                const isActive = fx.id === 'none' ? (!text.effect || text.effect === 'none') : text.effect === fx.id
                return (
                  <button
                    key={fx.id}
                    onClick={() => update(ids, { effect: fx.id === 'none' ? undefined : fx.id })}
                    className={cn(
                      'flex flex-col items-center justify-center rounded-lg py-2 gap-1 border transition-colors',
                      isActive ? 'bg-white/[0.14] border-white/30' : 'border-white/[0.09] hover:bg-white/[0.07]'
                    )}
                    aria-label={`Effect ${fx.label}`}
                  >
                    <span className="text-[19px] leading-none text-white" style={{ fontFamily: 'Poppins', ...EFFECT_PREVIEW[fx.id] }}>Ag</span>
                    <span className="text-[9.5px] text-white/65 font-medium">{fx.label}</span>
                  </button>
                )
              })}
            </div>
            {text.effect && text.effect !== 'none' && (
              <div className="mt-2.5 border-t border-white/[0.08] pt-2.5 space-y-2.5">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] text-white/70 font-medium">
                      {text.effect === 'background' ? 'Background color' : 'Effect color'}
                    </span>
                    <input
                      type="color"
                      value={toHex6(text.effect === 'background' ? text.effectBackground : text.effectColor, text.effect === 'background' ? '#EFEFEF' : '#1F2226')}
                      onChange={(e) => {
                        const patch = text.effect === 'background' ? { effectBackground: e.target.value } : { effectColor: e.target.value }
                        updateLive(ids, patch)
                      }}
                      onBlur={(e) => {
                        const patch = text.effect === 'background' ? { effectBackground: e.target.value } : { effectColor: e.target.value }
                        update(ids, patch)
                      }}
                      className="h-5 w-7 rounded border border-white/20 bg-transparent cursor-pointer"
                      aria-label="Custom effect color"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {['#000000', '#FFFFFF', '#EFEFEF', '#7630D7', '#02C0CC', '#FF5C8A', '#FFE066', '#1F2226'].map((c) => {
                      const active = text.effect === 'background' ? text.effectBackground === c : text.effectColor === c
                      return (
                        <button
                          key={c}
                          className="cv-swatch h-6 w-6"
                          style={{ background: c }}
                          onClick={() => update(ids, text.effect === 'background' ? { effectBackground: c } : { effectColor: c })}
                          data-selected={active}
                          aria-label={`Effect color ${c}`}
                        />
                      )
                    })}
                  </div>
                </div>
                {(text.effect === 'outline' || text.effect === 'hollow') && (
                  <SliderRow
                    label="Thickness"
                    value={text.effectThickness ?? 50}
                    min={1}
                    max={100}
                    step={1}
                    onChange={(v) => updateLive(ids, { effectThickness: v })}
                    onCommit={() => update(ids, { effectThickness: text.effectThickness ?? 50 })}
                  />
                )}
                {(text.effect === 'shadow' || text.effect === 'echo' || text.effect === 'splice') && (
                  <SliderRow
                    label="Offset"
                    value={text.effectOffset ?? 50}
                    min={0}
                    max={100}
                    step={1}
                    onChange={(v) => updateLive(ids, { effectOffset: v })}
                    onCommit={() => update(ids, { effectOffset: text.effectOffset ?? 50 })}
                  />
                )}
                {(text.effect === 'shadow' || text.effect === 'echo') && (
                  <SliderRow
                    label="Direction"
                    value={text.effectDirection ?? 90}
                    min={-180}
                    max={180}
                    step={5}
                    onChange={(v) => updateLive(ids, { effectDirection: v })}
                    onCommit={() => update(ids, { effectDirection: text.effectDirection ?? 90 })}
                    format={(v) => `${v}°`}
                  />
                )}
                {(text.effect === 'shadow' || text.effect === 'lift' || text.effect === 'neon' || text.effect === 'glow') && (
                  <SliderRow
                    label="Blur"
                    value={text.effectBlur ?? 50}
                    min={0}
                    max={100}
                    step={1}
                    onChange={(v) => updateLive(ids, { effectBlur: v })}
                    onCommit={() => update(ids, { effectBlur: text.effectBlur ?? 50 })}
                  />
                )}
                {text.effect === 'background' && (
                  <>
                    <SliderRow
                      label="Spread"
                      value={text.effectSpread ?? 30}
                      min={0}
                      max={100}
                      step={1}
                      onChange={(v) => updateLive(ids, { effectSpread: v })}
                      onCommit={() => update(ids, { effectSpread: text.effectSpread ?? 30 })}
                    />
                    <SliderRow
                      label="Roundness"
                      value={text.effectRoundness ?? 30}
                      min={0}
                      max={100}
                      step={1}
                      onChange={(v) => updateLive(ids, { effectRoundness: v })}
                      onCommit={() => update(ids, { effectRoundness: text.effectRoundness ?? 30 })}
                    />
                  </>
                )}
              </div>
            )}
          </ToolbarPopover>

          <Divider />
          <PositionPopover ids={ids} count={1} element={first} />
        </>
      ) : shape || group || sticker || line ? (
        <>
          {shape && (
            <>
              <ColorMenu
                value={shape.fill}
                gradient={shape.fillGradient ?? null}
                opacity={shape.opacity}
                onOpacity={(op, committed) => (committed ? update(ids, { opacity: op }) : updateLive(ids, { opacity: op }))}
                onChange={(c, committed) => committed ? update(ids, { fill: c, fillGradient: null }) : updateLive(ids, { fill: c, fillGradient: null })}
                onGradient={(g, committed) => { const patch = g ? { fillGradient: g, fill: g.from } : { fillGradient: null }; if (committed) update(ids, patch); else updateLive(ids, patch) }}
                title="Fill"
              />
              {/* CorelDRAW-style PowerClip: insert / pan / zoom an image clipped inside this shape */}
              <PowerClipPopover shape={shape} />
              {/* border colour + width */}
              <ToolbarPopover trigger={(open) => (
                <button className="cv-tbtn gap-1 !px-2.5" data-active={open} aria-label="Border" title="Border">
                  <SquareDashed size={14} /> <span className="text-[12px] hidden lg:inline">Border</span>
                </button>
              )}>
                <div className="text-[12px] font-bold text-white/90 mb-2">Border</div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-[11px] text-white/60">Colour</span>
                  <ColorMenu value={shape.stroke === 'transparent' ? '#FFFFFF' : shape.stroke} onChange={(c, committed) => committed ? update(ids, { stroke: c, strokeWidth: shape.strokeWidth || 4 }) : updateLive(ids, { stroke: c, strokeWidth: shape.strokeWidth || 4 })} title="Border colour" />
                </div>
                <SliderRow label="Width" value={shape.strokeWidth} min={0} max={40} step={1} onChange={(v) => updateLive(ids, { strokeWidth: v })} onCommit={() => update(ids, { strokeWidth: shape.strokeWidth })} />
                <div className="mt-2 mb-2">
                  <div className="text-[11px] text-white/60 mb-1">Line style</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['solid', 'dashed', 'dotted'] as StrokeDashStyle[]).map((st) => (
                      <button
                        key={st}
                        onClick={() => update(ids, { strokeDash: st, strokeWidth: shape.strokeWidth || 3, stroke: shape.stroke === 'transparent' ? '#1F2226' : shape.stroke })}
                        className={cn(
                          'rounded-md border py-1 text-[10px] font-semibold capitalize transition-colors',
                          (shape.strokeDash ?? 'solid') === st
                            ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white'
                            : 'border-white/10 text-white/60 hover:border-white/25'
                        )}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
                {shape.type === 'rect' && <CornerRadiusControl shape={shape} ids={ids} />}
              </ToolbarPopover>
              {shape.type !== 'path' && (
                <ToolbarPopover
                  width={236}
                  trigger={(open) => (
                    <button className="cv-tbtn gap-1 !px-2.5" data-active={open || !!shape.text} aria-label="Shape text" title="Shape text (or double-click shape)">
                      <span className="text-[12px] font-bold">T</span>
                      <span className="text-[12px] hidden lg:inline">Label</span>
                    </button>
                  )}
                >
                  <div className="text-[12px] font-bold text-white/90 mb-2">Shape label</div>
                  <input
                    value={shape.text ?? ''}
                    onChange={(e) => updateLive(ids, { text: e.target.value || undefined })}
                    placeholder="Type text inside shape…"
                    aria-label="Shape label text"
                    className="w-full rounded-md border border-white/15 bg-white/[0.06] px-2 py-1.5 text-[12px] text-white placeholder:text-white/35 outline-none focus:border-[#02C0CC] mb-2.5"
                  />
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[11px] text-white/60">Text colour</span>
                    <div className="flex items-center gap-1.5">
                      <ColorMenu value={shape.textColor ?? '#1F2226'} onChange={(c, committed) => committed ? update(ids, { textColor: c }) : updateLive(ids, { textColor: c })} title="Label colour" />
                      <TBtn onClick={() => update(ids, { bold: !shape.bold })} dataActive={!!shape.bold} title="Bold label" ariaLabel="Bold label">
                        <Bold size={13} />
                      </TBtn>
                    </div>
                  </div>
                  <SliderRow
                    label="Size"
                    value={shape.fontSize ?? Math.max(14, Math.min(28, Math.round(Math.min(shape.width, shape.height) * 0.22)))}
                    min={10}
                    max={96}
                    step={1}
                    onChange={(v) => updateLive(ids, { fontSize: v })}
                    onCommit={() => update(ids, { fontSize: shape.fontSize ?? 20 })}
                    format={(v) => `${Math.round(v)}px`}
                  />
                </ToolbarPopover>
              )}
              {/* v0.18 (Wave 3): parametric polygon / star controls */}
              {(shape.type === 'polygon' || shape.type === 'star') && (
                <ToolbarPopover
                  width={228}
                  trigger={(open) => (
                    <button className="cv-tbtn gap-1 !px-2.5" data-active={open} aria-label="Shape properties" title="Shape properties">
                      {shape.type === 'polygon' ? <Hexagon size={14} /> : <Shapes size={14} />}
                      <span className="text-[12px] hidden lg:inline">Shape</span>
                    </button>
                  )}
                >
                  <div className="text-[12px] font-bold text-white/90 mb-1.5">
                    {shape.type === 'polygon' ? 'Polygon' : 'Star'}
                  </div>
                  <SliderRow
                    label={shape.type === 'polygon' ? 'Sides' : 'Points'}
                    value={shape.type === 'polygon' ? (shape.sides ?? 6) : (shape.numPoints ?? 5)}
                    min={3}
                    max={shape.type === 'polygon' ? 12 : 16}
                    step={1}
                    onChange={(v) => updateLive(ids, shape.type === 'polygon' ? { sides: Math.round(v) } : { numPoints: Math.round(v) })}
                    onCommit={() => update(ids, shape.type === 'polygon' ? { sides: shape.sides ?? 6 } : { numPoints: shape.numPoints ?? 5 })}
                    format={(v) => String(Math.round(v))}
                  />
                  {shape.type === 'star' && (
                    <SliderRow
                      label="Spike ratio"
                      value={shape.innerRatio ?? 0.55}
                      min={0.15}
                      max={0.85}
                      step={0.05}
                      onChange={(v) => updateLive(ids, { innerRatio: v })}
                      onCommit={() => update(ids, { innerRatio: shape.innerRatio ?? 0.55 })}
                      format={(v) => v.toFixed(2)}
                    />
                  )}
                </ToolbarPopover>
              )}
            </>
          )}
          {line && (
            <>
              <ColorMenu value={line.stroke} onChange={(c, committed) => committed ? update(ids, { stroke: c }) : updateLive(ids, { stroke: c })} title="Line colour" />
              {/* Smart connector routing switcher: Straight / Elbow / Curved */}
              <div className="flex items-center gap-0.5 rounded-lg bg-white/[0.06] p-0.5" role="group" aria-label="Connector routing">
                {([
                  { id: 'straight', label: 'Straight' },
                  { id: 'elbow', label: 'Elbow' },
                  { id: 'curved', label: 'Curved' },
                ] as { id: ConnectorRouting; label: string }[]).map((r) => (
                  <button
                    key={r.id}
                    onClick={() => {
                      const smart = toSmartPatch(line)
                      update(ids, {
                        ...smart,
                        routing: r.id,
                        ...(r.id === 'curved' && line.curveOffset === undefined ? { curveOffset: -60 } : {}),
                        ...(r.id === 'elbow' ? { curveOffset: 0 } : {}),
                      })
                    }}
                    className={cn(
                      'rounded-md px-2 py-1 text-[11px] font-semibold transition-colors',
                      (line.routing ?? 'straight') === r.id
                        ? 'bg-[#7630D7] text-white'
                        : 'text-white/60 hover:text-white'
                    )}
                    title={`${r.label} connector`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <ToolbarPopover
                width={256}
                trigger={(open) => (
                  <button className="cv-tbtn gap-1 !px-2.5" data-active={open} aria-label="Line style" title="Line style">
                    <Minus size={14} /> <span className="text-[12px] hidden lg:inline">Style</span>
                  </button>
                )}
              >
                <SliderRow label="Thickness" value={line.strokeWidth} min={1} max={40} step={1} onChange={(v) => updateLive(ids, { strokeWidth: v })} onCommit={() => update(ids, { strokeWidth: line.strokeWidth })} />
                <div className="mt-2 mb-2.5">
                  <div className="text-[11px] text-white/60 mb-1">Dash style</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['solid', 'dashed', 'dotted'] as StrokeDashStyle[]).map((st) => (
                      <button
                        key={st}
                        onClick={() => update(ids, { dashStyle: st, dashed: st !== 'solid' })}
                        className={cn(
                          'rounded-md border py-1 text-[10px] font-semibold capitalize transition-colors',
                          effectiveDashStyle(line) === st
                            ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white'
                            : 'border-white/10 text-white/60 hover:border-white/25'
                        )}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mb-2">
                  <div className="text-[11px] text-white/60 mb-1">Start cap</div>
                  <div className="grid grid-cols-5 gap-1">
                    {([
                      { id: 'none', label: '—' },
                      { id: 'arrow', label: '◀' },
                      { id: 'openArrow', label: '‹' },
                      { id: 'dot', label: '●' },
                      { id: 'diamond', label: '◆' },
                    ] as { id: LineEndCap; label: string }[]).map((c) => (
                      <button
                        key={c.id}
                        title={`Start: ${c.id}`}
                        onClick={() => update(ids, { startCap: c.id, arrowStart: c.id !== 'none' })}
                        className={cn(
                          'rounded-md border py-1 text-[11px] transition-colors',
                          effectiveStartCap(line) === c.id
                            ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white'
                            : 'border-white/10 text-white/60 hover:border-white/25'
                        )}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mb-2.5">
                  <div className="text-[11px] text-white/60 mb-1">End cap</div>
                  <div className="grid grid-cols-5 gap-1">
                    {([
                      { id: 'none', label: '—' },
                      { id: 'arrow', label: '▶' },
                      { id: 'openArrow', label: '›' },
                      { id: 'dot', label: '●' },
                      { id: 'diamond', label: '◆' },
                    ] as { id: LineEndCap; label: string }[]).map((c) => (
                      <button
                        key={c.id}
                        title={`End: ${c.id}`}
                        onClick={() => update(ids, { endCap: c.id, arrowEnd: c.id !== 'none' })}
                        className={cn(
                          'rounded-md border py-1 text-[11px] transition-colors',
                          effectiveEndCap(line) === c.id
                            ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white'
                            : 'border-white/10 text-white/60 hover:border-white/25'
                        )}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-white/60 mb-1">Connector label</div>
                  <input
                    value={line.label ?? ''}
                    onChange={(e) => updateLive(ids, { label: e.target.value || undefined })}
                    placeholder="Optional label (e.g. +, Yes)…"
                    aria-label="Connector label"
                    className="w-full rounded-md border border-white/15 bg-white/[0.06] px-2 py-1 text-[11.5px] text-white placeholder:text-white/35 outline-none focus:border-[#02C0CC]"
                  />
                </div>
              </ToolbarPopover>
            </>
          )}
          {sticker && (
            <SliderRowMini label="Size" value={sticker.fontSize} min={24} max={320} onChange={(v) => updateLive(ids, { fontSize: v, width: v * 1.3, height: v * 1.3 })} onCommit={() => update(ids, { fontSize: sticker.fontSize })} />
          )}
          {group && (() => {
            const grp = group as GroupElement
            const grpColors = extractGroupColors(grp).slice(0, 6)
            const firstTextChild = grp.children.find((c) => c.type === 'text') as TextElement | undefined
            const hasTextChild = grp.children.some((c) => c.type === 'text' || ('text' in c && Boolean((c as ShapeElement).text)))
            return (
              <>
                <span className="text-[11.5px] font-semibold text-white/80 px-1.5 shrink-0 flex items-center gap-1">
                  <Layers size={13} className="text-[#A855F7]" /> Group ({grp.children.length})
                </span>
                {/* Direct Group color chips — click any chip to recolor matching children without ungrouping! */}
                {grpColors.map((hex) => (
                  <ColorMenu
                    key={hex}
                    value={hex}
                    onChange={(nextColor, committed) => {
                      if (committed) state.replaceGroupColor(grp.id, hex, nextColor)
                    }}
                    title={`Ubah warna ${hex} di dalam Group`}
                  />
                ))}
                {hasTextChild && (
                  <>
                    <Divider />
                    <FontDropdown
                      value={firstTextChild?.fontFamily ?? 'Poppins'}
                      onChange={(f) => state.batchStyleSelection({ fontFamily: f })}
                    />
                    <div className="flex items-center shrink-0">
                      <TBtn
                        onClick={() => state.batchStyleSelection({ fontSize: Math.max(8, (firstTextChild?.fontSize ?? 18) - 2) })}
                        title="Perkecil huruf di dalam Group"
                        ariaLabel="Group decrease font size"
                        className="!rounded-r-none"
                      >
                        <Minus size={13} />
                      </TBtn>
                      <span className="h-8 px-1.5 bg-white/[0.06] border-y border-white/10 text-white/85 text-[11.5px] flex items-center tabular-nums">
                        {Math.round(firstTextChild?.fontSize ?? 18)}
                      </span>
                      <TBtn
                        onClick={() => state.batchStyleSelection({ fontSize: Math.min(200, (firstTextChild?.fontSize ?? 18) + 2) })}
                        title="Perbesar huruf di dalam Group"
                        ariaLabel="Group increase font size"
                        className="!rounded-l-none"
                      >
                        <Plus size={13} />
                      </TBtn>
                    </div>
                    <TBtn
                      onClick={() => state.batchStyleSelection({ bold: !(firstTextChild?.bold ?? false) })}
                      dataActive={firstTextChild?.bold}
                      title="Bold teks di dalam Group"
                      ariaLabel="Group bold"
                    >
                      <Bold size={14} />
                    </TBtn>
                    <TBtn
                      onClick={() => state.batchStyleSelection({ italic: !(firstTextChild?.italic ?? false) })}
                      dataActive={firstTextChild?.italic}
                      title="Italic teks di dalam Group"
                      ariaLabel="Group italic"
                    >
                      <Italic size={14} />
                    </TBtn>
                  </>
                )}
                <Divider />
                <button
                  type="button"
                  data-testid="group-edit-contents-btn"
                  onClick={() => state.setEditingGroupId(state.editingGroupId === grp.id ? null : grp.id)}
                  className={cn(
                    'cv-tbtn gap-1 !px-2.5',
                    state.editingGroupId === grp.id && '!bg-[#7630D7]/30 !text-[#E9D5FF]'
                  )}
                  title="Edit teks/warna masing-masing objek di dalam Group tanpa ungroup"
                >
                  <span className="text-[12px] font-medium">Edit isi</span>
                </button>
                <TBtn onClick={() => state.ungroupSelection()} title="Ungroup (Ctrl+Shift+G)" ariaLabel="Ungroup">
                  <Ungroup size={14} />
                </TBtn>
              </>
            )
          })()}
          {(shape || sticker) && <ReplaceElementPopover el={first} />}
          {(shape || group || sticker) && <ElementShadowPopover el={first} ids={ids} />}
          <TransparencyBlendPopover el={first} ids={ids} />
          <Divider />
          <PositionPopover ids={ids} count={1} element={first} />
        </>
      ) : image ? (
        <>
          <ImageTintPopover el={image} ids={ids} />
          <ReplaceElementPopover el={image} />
          <Divider />
          <TBtn onClick={() => state.openCrop(image.id)} title="Crop image" ariaLabel="Crop image">
            <Crop size={14} />
          </TBtn>
          <ImageFlipPopover el={image} ids={ids} />
          <ImageBorderRadiusPopover el={image} ids={ids} />
          <ElementShadowPopover el={image} ids={ids} />
          {/* v0.18 (Wave 3): shape masks */}
          <MaskPopover el={image} ids={ids} />
          <ImageAdjustPopover el={image} ids={ids} />
          {/* v0.4 Canva AI image tools */}
          <BgRemoverPopover el={image} />
          <MagicEraserPopover el={image} />
          <EnhanceButton el={image} />
          {/* v0.26: instant local auto-adjust (brightness/contrast/saturation) */}
          <AutoAdjustButton el={image} ids={ids} />
          {/* v0.19 (Wave 4): local image power tools — any image, offline */}
          <UpscaleButton el={image} />
          <BrushEraserDialog el={image} />
          <AltTextPopover el={image} />
          <Divider />
          <ImageFilterPopover el={image} ids={ids} />
          <TransparencyBlendPopover el={image} ids={ids} />
          {/* v0.16.4 (A4): durable stock-photo attribution — same pattern
              as the R6 video credit. User uploads show nothing. */}
          {image.credit ? (
            <a
              href={image.credit.url || undefined}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] font-semibold text-[#02C0CC] bg-[#02C0CC]/10 border border-[#02C0CC]/25 rounded-full px-2 py-0.5 shrink-0 max-w-[190px] truncate"
              title={`${image.credit.license}${image.credit.url ? ` — ${image.credit.url}` : ''}`}
              aria-label={`Stock photo by ${image.credit.author} on ${image.credit.provider}`}
            >
              {image.credit.provider} · {image.credit.author}
            </a>
          ) : null}
          <Divider />
          <PositionPopover ids={ids} count={1} element={first} />
        </>
      ) : table ? (
        <>
          <span className="text-[12px] font-semibold text-white/85 px-2 shrink-0 flex items-center gap-1.5">
            <Table2 size={13} /> Table
          </span>
          <TableToolbar table={table} ids={ids} />
          <ElementShadowPopover el={table} ids={ids} />
          <TransparencyBlendPopover el={table} ids={ids} />
          <Divider />
          <PositionPopover ids={ids} count={1} element={first} />
        </>
      ) : frame ? (
        <>
          <span className="text-[12px] font-semibold text-white/85 px-2 shrink-0 flex items-center gap-1.5">
            <SquareDashed size={13} /> Frame
          </span>
          <ReplaceElementPopover el={frame} />
          <FrameToolbar frame={frame} ids={ids} />
          <ElementShadowPopover el={frame} ids={ids} />
          <TransparencyBlendPopover el={frame} ids={ids} />
          <Divider />
          <PositionPopover ids={ids} count={1} element={first} />
        </>
      ) : embed ? (
        <>
          <span className="text-[12px] font-semibold text-white/85 px-2 shrink-0 flex items-center gap-1.5 capitalize">
            <ExternalLink size={13} /> {embed.kind} card
          </span>
          <EmbedToolbar embed={embed} ids={ids} />
          <TransparencyBlendPopover el={embed} ids={ids} />
          <Divider />
          <PositionPopover ids={ids} count={1} element={first} />
        </>
      ) : chart ? (
        <>
          <span className="text-[12px] font-semibold text-white/85 px-2 shrink-0 flex items-center gap-1.5">
            <BarChart3 size={13} /> {CHART_KIND_LABELS[chart.kind]}
          </span>
          <ChartToolbar chart={chart} ids={ids} />
          <ElementShadowPopover el={chart} ids={ids} />
          <TransparencyBlendPopover el={chart} ids={ids} />
          <Divider />
          <PositionPopover ids={ids} count={1} element={first} />
        </>
      ) : plugin ? (
        <>
          <span className="text-[12px] font-semibold text-white/85 px-2 shrink-0 flex items-center gap-1.5">
            <Puzzle size={13} /> {plugin.name?.trim() || plugin.kind}
          </span>
          <PluginToolbar plugin={plugin} ids={ids} />
          <Divider />
          <PositionPopover ids={ids} count={1} element={first} />
        </>
      ) : audio ? (
        <>
          <span className="text-[12px] font-semibold text-white/85 px-2 shrink-0 flex items-center gap-1.5">
            <Music size={13} /> Audio
          </span>
          <MediaToolbar
            ids={ids}
            volume={audio.volume}
            loop={audio.loop}
            autoplay={audio.autoplay}
            muted={false}
            onMuted={undefined}
            duration={audio.duration}
            trim={undefined}
          />
          {audio.bpm ? (
            <span className="text-[11px] font-semibold text-[#02C0CC] bg-[#02C0CC]/10 border border-[#02C0CC]/25 rounded-full px-2 py-0.5 shrink-0 tabular-nums" title="Detected tempo (Beat Sync grid)">
              {Math.round(audio.bpm)} BPM
            </span>
          ) : null}
          {/* Sound wave: durable audio attribution — the A4 photo pattern
              (Freesound results, pack sounds, voiceover recordings). */}
          {audio.credit ? (
            <a
              href={audio.credit.url || undefined}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] font-semibold text-[#02C0CC] bg-[#02C0CC]/10 border border-[#02C0CC]/25 rounded-full px-2 py-0.5 shrink-0 max-w-[190px] truncate"
              title={`${audio.credit.license}${audio.credit.url ? ` — ${audio.credit.url}` : ''}`}
              aria-label={`Audio by ${audio.credit.author} on ${audio.credit.provider}`}
            >
              {audio.credit.provider} · {audio.credit.author}
            </a>
          ) : null}
          <Divider />
          <PositionPopover ids={ids} count={1} element={first} />
        </>
      ) : video ? (
        <>
          <span className="text-[12px] font-semibold text-white/85 px-2 shrink-0 flex items-center gap-1.5">
            <Film size={13} /> Video
          </span>
          <MediaToolbar
            ids={ids}
            volume={video.volume}
            loop={video.loop}
            autoplay={video.autoplay}
            muted={video.muted}
            onMuted={(v) => update(ids, { muted: v })}
            duration={video.duration}
            trim={{ start: video.trimStart, end: video.trimEnd }}
          />
          {/* v0.15 (R6): durable stock-video attribution — the element
              carries its credit; selected = visible (license + source
              page in the tooltip). User uploads show nothing. */}
          {video.credit ? (
            <a
              href={video.credit.url || undefined}
              target="_blank"
              rel="noreferrer"
              className="text-[11px] font-semibold text-[#02C0CC] bg-[#02C0CC]/10 border border-[#02C0CC]/25 rounded-full px-2 py-0.5 shrink-0 max-w-[190px] truncate"
              title={`${video.credit.license}${video.credit.url ? ` — ${video.credit.url}` : ''}`}
              aria-label={`Stock video by ${video.credit.author} on ${video.credit.provider}`}
            >
              {video.credit.provider} · {video.credit.author}
            </a>
          ) : null}
          <Divider />
          <PositionPopover ids={ids} count={1} element={first} />
        </>
      ) : null}

      {/* ── v0.11: Beat Sync — available on any single-selected element ── */}
      {!isMulti && beatSource && (
        <>
          <Divider />
          <BeatSyncPopover el={first} ids={ids} bpm={beatSource.bpm} />
        </>
      )}

      {/* ── Canva-style Animate & Copy Style quick actions ── */}
      <Divider />
      <button
        className="cv-tbtn gap-1 !px-2.5 shrink-0"
        data-active={state.animateOpen ? 'true' : undefined}
        onClick={() => state.setAnimateOpen(!state.animateOpen)}
        aria-label="Animate element"
        title="Animate"
      >
        <Zap size={13} className="text-[#02C0CC]" />
        <span className="text-[12px] hidden lg:inline">Animate</span>
      </button>
      {!isMulti && (
        <TBtn
          onClick={() => (state.copiedStyle ? state.clearCopiedStyle() : state.copyStyleFromSelection())}
          dataActive={!!state.copiedStyle}
          title={state.copiedStyle ? 'Click another object to paste style (Esc to cancel)' : 'Copy style (format painter)'}
          ariaLabel="Copy style"
        >
          <PaintRoller size={14} />
        </TBtn>
      )}
    </div>
  )
}

/** Canva-2026 floating Page/Paper toolbar: shown when the user clicks the slide paper background. */
export function PageContextToolbar() {
  const state = useEditorStore()
  const page = currentPageData(state)
  if (!page) return null
  const bg = page.background
  const solidVal = bg.type === 'solid' ? bg.color : bg.type === 'image' ? (bg.fallbackColor ?? '#FFFFFF') : bg.from
  const gradVal = bg.type === 'gradient' ? { type: 'linear' as const, from: bg.from, to: bg.to, angle: bg.angle } : null
  const holdSec = pageHoldDuration(page).toFixed(1)

  return (
    <div
      data-testid="floating-page-toolbar"
      className="flex items-center gap-0.5 min-w-0 overflow-x-auto cv-scroll-dark h-11 px-2 rounded-2xl bg-[#1B1D24]/95 border border-white/15 shadow-[0_8px_30px_rgba(0,0,0,0.45)] backdrop-blur-md"
      aria-label="Selected page controls"
      style={{ scrollbarWidth: 'none' }}
    >
      <button
        className="cv-tbtn gap-1.5 !px-3 shrink-0"
        data-active={state.panel === 'edit-page' ? 'true' : undefined}
        onClick={() => state.setPanel('edit-page')}
        aria-label="Edit page"
        title="Edit page tools & styles"
      >
        <Wand2 size={13} className="text-[#02C0CC]" />
        <span className="text-[12px]">Edit</span>
      </button>
      <button
        className="cv-tbtn gap-1.5 !px-3 shrink-0"
        data-active={state.panel === 'background' ? 'true' : undefined}
        onClick={() => state.setPanel('background')}
        aria-label="Replace page background"
        title="Replace page background"
      >
        <Replace size={13} />
        <span className="text-[12px]">Replace</span>
      </button>
      <Divider />
      <button
        className="cv-tbtn gap-1 !px-2 shrink-0 text-white/80"
        onClick={() => state.setAnimateOpen(true)}
        title="Page timing & transition"
        aria-label="Page duration"
      >
        <span className="text-[11.5px] tabular-nums">{holdSec}s</span>
      </button>
      <ColorMenu
        value={solidVal}
        gradient={gradVal}
        onChange={(c) => state.setPageBackground({ type: 'solid', color: c })}
        onGradient={(g) =>
          state.setPageBackground(
            g ? { type: 'gradient', from: g.from, to: g.to, angle: g.angle } : { type: 'solid', color: solidVal }
          )
        }
        title="Background colour"
      />
      <Divider />
      <button
        className="cv-tbtn gap-1 !px-2.5 shrink-0"
        data-active={state.animateOpen ? 'true' : undefined}
        onClick={() => state.setAnimateOpen(!state.animateOpen)}
        aria-label="Animate page"
        title="Page animations & transitions"
      >
        <Zap size={13} className="text-[#02C0CC]" />
        <span className="text-[12px]">Animate</span>
      </button>
      <button
        className="cv-tbtn gap-1 !px-2.5 shrink-0"
        data-active={state.panel === 'layers' ? 'true' : undefined}
        onClick={() => state.setPanel('layers')}
        aria-label="Page layers"
        title="Position & layers"
      >
        <Layers size={13} />
        <span className="text-[12px]">Position</span>
      </button>
      <Divider />
      <TBtn
        onClick={() => state.setPageLocked(state.currentPage, !page.locked)}
        dataActive={page.locked === true}
        title={page.locked ? 'Unlock page' : 'Lock page'}
        ariaLabel={page.locked ? 'Unlock page' : 'Lock page'}
      >
        {page.locked ? <Lock size={13} className="text-[#FFD166]" /> : <LockOpen size={13} />}
      </TBtn>
      <TBtn
        onClick={() => state.setPageBackground({ type: 'solid', color: '#FFFFFF' })}
        title="Reset page background to white"
        ariaLabel="Reset background"
      >
        <RotateCcw size={13} />
      </TBtn>
    </div>
  )
}

// ── v0.11: media + beat sync toolbars ──────────────────────

function MediaToolbar({
  ids,
  volume,
  loop,
  autoplay,
  muted,
  onMuted,
  duration,
  trim,
}: {
  ids: string[]
  volume: number
  loop: boolean
  autoplay: boolean
  muted: boolean
  onMuted?: (v: boolean) => void
  duration: number
  trim?: { start: number; end: number }
}) {
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)
  return (
    <ToolbarPopover
      width={264}
      trigger={(open) => (
        <button className="cv-tbtn gap-1 !px-2.5" data-active={open} aria-label="Media settings" title="Media settings">
          <SlidersHorizontal size={14} /> <span className="text-[12px] hidden lg:inline">Media</span>
        </button>
      )}
    >
      <SliderRow label="Volume" value={Math.round(volume * 100)} min={0} max={100} step={1}
        onChange={(v) => updateLive(ids, { volume: v / 100 })}
        onCommit={() => update(ids, { volume })}
        format={(v) => `${v}%`} />
      <div className="flex gap-1.5 mt-1">
        <TBtn onClick={() => update(ids, { loop: !loop })} dataActive={loop} title="Loop" ariaLabel="Loop">
          <Repeat size={14} />
        </TBtn>
        <TBtn onClick={() => update(ids, { autoplay: !autoplay })} dataActive={autoplay} title="Play when the page appears (Preview / Present / video export)" ariaLabel="Play on page open">
          <Play size={14} />
        </TBtn>
        {onMuted ? (
          <TBtn onClick={() => onMuted(!muted)} dataActive={muted} title="Mute" ariaLabel="Mute">
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </TBtn>
        ) : null}
      </div>
      {trim && Number.isFinite(duration) && duration > 0.2 ? (
        <div className="mt-2 border-t border-white/[0.08] pt-2">
          <SliderRow label="Trim start" value={Number(trim.start.toFixed(1))} min={0} max={Math.max(0.1, duration - 0.1)} step={0.1}
            onChange={(v) => updateLive(ids, { trimStart: Math.min(v, trim.end - 0.1) })}
            onCommit={() => update(ids, { trimStart: trim.start })}
            format={(v) => `${v.toFixed(1)}s`} />
          <SliderRow label="Trim end" value={Number(trim.end.toFixed(1))} min={0.1} max={duration} step={0.1}
            onChange={(v) => updateLive(ids, { trimEnd: Math.max(v, trim.start + 0.1) })}
            onCommit={() => update(ids, { trimEnd: trim.end })}
            format={(v) => `${v.toFixed(1)}s`} />
        </div>
      ) : null}
      <p className="text-[10px] text-white/40 leading-relaxed mt-2">
        Media plays in Preview / Present mode and in exported video (audio muxing is best-effort per browser).
      </p>
    </ToolbarPopover>
  )
}

function BeatSyncPopover({ el, ids, bpm }: { el: AnyElement; ids: string[]; bpm: number }) {
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)
  const strength = Math.round((el.beatPulse ?? 0) * 100)
  return (
    <ToolbarPopover
      width={252}
      trigger={(open) => (
        <button className="cv-tbtn gap-1 !px-2.5" data-active={open || strength > 0} aria-label="Beat Sync" title="Beat Sync — pulse this element on the music's beats">
          <Activity size={14} /> <span className="text-[12px] hidden lg:inline">Beat{strength > 0 ? ` ${strength}%` : ''}</span>
        </button>
      )}
    >
      <div className="text-[10px] font-semibold text-white/45 uppercase tracking-wide mb-1.5">
        Beat Sync · {Math.round(bpm)} BPM
      </div>
      <SliderRow label="Pulse" value={strength} min={0} max={100} step={1}
        onChange={(v) => updateLive(ids, { beatPulse: v / 100 })}
        onCommit={() => update(ids, { beatPulse: (el.beatPulse ?? 0) })}
        format={(v) => (v === 0 ? 'off' : `+${(v * 0.12).toFixed(2)}× scale`)} />
      <p className="text-[10px] text-white/40 leading-relaxed mt-2">
        The element scales on every beat of the page's audio (Preview, Present and video export). Enable “Play on page open” on the audio element so the music runs with it.
      </p>
    </ToolbarPopover>
  )
}

// ── v0.6: table / frame / embed toolbars ──────────────────────

function TableToolbar({ table, ids }: { table: TableElement; ids: string[] }) {
  const readOnly = useEditorStore((s) => s.readOnly)
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)

  const addRow = () => {
    if (readOnly) return
    const expected = table.rows * table.cols
    const cells = Array.from({ length: expected }, (_, idx) => table.cells[idx] ?? { text: '' })
    for (let c = 0; c < table.cols; c += 1) cells.push({ text: '' })
    const rowH = table.height / Math.max(1, table.rows)
    update(ids, { rows: table.rows + 1, cells, rowHeight: Math.round(rowH), height: Math.round((table.rows + 1) * rowH) })
  }
  const addCol = () => {
    if (readOnly) return
    const cells: typeof table.cells = []
    for (let r = 0; r < table.rows; r += 1) {
      for (let c = 0; c < table.cols; c += 1) {
        cells.push(table.cells[r * table.cols + c] ?? { text: '' })
      }
      if (r === 0) cells.push({ text: '', bold: true })
      else cells.push({ text: '' })
    }
    const newColW = Math.round(table.width / (table.cols + 1))
    const baseWidths = table.colWidths.length === table.cols ? table.colWidths : Array(table.cols).fill(Math.round(table.width / Math.max(1, table.cols)))
    const colWidths = [...baseWidths, newColW]
    update(ids, { cols: table.cols + 1, cells, colWidths, width: colWidths.reduce((a, b) => a + b, 0) })
  }
  const removeRow = () => {
    if (readOnly || table.rows <= 1) return
    const rowH = table.height / Math.max(1, table.rows)
    update(ids, {
      rows: table.rows - 1,
      cells: table.cells.slice(0, (table.rows - 1) * table.cols),
      rowHeight: Math.round(rowH),
      height: Math.round((table.rows - 1) * rowH),
    })
  }
  const removeCol = () => {
    if (readOnly || table.cols <= 1) return
    const cells: typeof table.cells = []
    for (let r = 0; r < table.rows; r += 1) {
      for (let c = 0; c < table.cols - 1; c += 1) cells.push(table.cells[r * table.cols + c] ?? { text: '' })
    }
    const baseWidths = table.colWidths.length === table.cols ? table.colWidths : Array(table.cols).fill(Math.round(table.width / Math.max(1, table.cols)))
    const nextWidths = baseWidths.slice(0, -1)
    const nextWidth = Math.max(60, nextWidths.reduce((a, b) => a + b, 0))
    update(ids, { cols: table.cols - 1, cells, colWidths: nextWidths, width: nextWidth })
  }
  const setHeaderFill = (c: string, committed: boolean) => {
    if (readOnly) return
    // Clear legacy explicit row-0 cell.fill overrides so headerFill changes take effect immediately
    const clearedCells = table.cells.map((cell, idx) =>
      idx < table.cols && cell.fill !== undefined ? { ...cell, fill: undefined } : cell,
    )
    const patch = { headerFill: c, cells: clearedCells }
    if (committed) update(ids, patch)
    else updateLive(ids, patch)
  }

  return (
    <>
      <TBtn onClick={addRow} disabled={readOnly} title="Add row" ariaLabel="Add row"><Rows3 size={15} /><Plus size={9} className="-ml-1.5 -mb-1.5" /></TBtn>
      <TBtn onClick={removeRow} disabled={readOnly || table.rows <= 1} title="Remove row" ariaLabel="Remove row"><Rows3 size={15} /><Minus size={9} className="-ml-1.5 -mb-1.5" /></TBtn>
      <TBtn onClick={addCol} disabled={readOnly} title="Add column" ariaLabel="Add column"><Columns3 size={15} /><Plus size={9} className="-ml-1.5 -mb-1.5" /></TBtn>
      <TBtn onClick={removeCol} disabled={readOnly || table.cols <= 1} title="Remove column" ariaLabel="Remove column"><Columns3 size={15} /><Minus size={9} className="-ml-1.5 -mb-1.5" /></TBtn>
      <ToolbarPopover trigger={(open) => (
        <button className="cv-tbtn gap-1 !px-2.5" data-active={open} aria-label="Table style" title="Table style">
          <Palette size={14} /> <span className="text-[12px] hidden lg:inline">Style</span>
        </button>
      )}>
        <div className="text-[12px] font-bold text-white/90 mb-2">Table style</div>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-[11px] text-white/60">Border</span>
          <ColorMenu value={table.borderColor} onChange={(c, committed) => !readOnly && (committed ? update(ids, { borderColor: c }) : updateLive(ids, { borderColor: c }))} title="Border colour" />
        </div>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-[11px] text-white/60">Header</span>
          <ColorMenu value={table.headerFill} onChange={setHeaderFill} title="Header fill" />
        </div>
        <label className="flex items-center justify-between text-[11px] text-white/75 mb-2.5 cursor-pointer">
          <span>Zebra striping</span>
          <input
            type="checkbox"
            disabled={readOnly}
            checked={Boolean(table.striped)}
            onChange={(e) => !readOnly && update(ids, { striped: e.target.checked })}
            className="accent-[#7630D7] h-3.5 w-3.5"
          />
        </label>
        <SliderRow label="Border width" value={table.borderWidth} min={0} max={6} step={0.5} onChange={(v) => !readOnly && updateLive(ids, { borderWidth: v })} onCommit={(v) => !readOnly && update(ids, { borderWidth: v })} />
        <SliderRow label="Text size" value={table.fontSize} min={8} max={40} step={1} onChange={(v) => !readOnly && updateLive(ids, { fontSize: v })} onCommit={(v) => !readOnly && update(ids, { fontSize: v })} />
      </ToolbarPopover>
    </>
  )
}

function FrameToolbar({ frame, ids }: { frame: FrameElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)

  const onFill = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const src = String(reader.result)
      const img = new window.Image()
      img.onload = () => update(ids, { src, naturalWidth: img.naturalWidth, naturalHeight: img.naturalHeight })
      img.src = src
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  return (
    <>
      <label className="cv-tbtn gap-1 !px-2.5 cursor-pointer" title="Fill frame with an image" aria-label="Fill frame with an image">
        <Upload size={14} /> <span className="text-[12px] hidden lg:inline">Fill</span>
        <input type="file" accept="image/*" className="hidden" onChange={onFill} />
      </label>
      <ToolbarPopover width={264} trigger={(open) => (
        <button className="cv-tbtn gap-1 !px-2.5" data-active={open} aria-label="Frame shape" title="Frame shape">
          <SquareDashed size={14} /> <span className="text-[12px] hidden lg:inline">Shape</span>
        </button>
      )}>
        <div className="text-[12px] font-bold text-white/90 mb-2">Frame shape (15)</div>
        <div className="grid grid-cols-3 gap-1.5 max-h-[210px] overflow-y-auto cv-scroll-dark pr-0.5">
          {FRAME_SHAPES.map((fs: FrameShape) => (
            <button
              key={fs}
              onClick={() => update(ids, { frameShape: fs })}
              className={cn(
                'h-8 rounded-lg text-[10.5px] font-medium border transition-colors truncate px-1.5 cursor-pointer',
                frame.frameShape === fs ? 'bg-[#7630D7] border-transparent text-white' : 'border-white/[0.09] text-white/75 hover:bg-white/[0.07]'
              )}
              aria-label={`Frame shape ${FRAME_SHAPE_LABELS[fs]}`}
            >
              {FRAME_SHAPE_LABELS[fs]}
            </button>
          ))}
        </div>
        {frame.frameShape === 'rect' && (
          <div className="mt-2 border-t border-white/[0.08] pt-2">
            <SliderRow
              label="Corner radius"
              value={frame.radius}
              min={0}
              max={Math.round(frame.width / 2)}
              step={1}
              onChange={(v) => useEditorStore.getState().updateElementsLive(ids, { radius: v })}
              onCommit={(v) => update(ids, { radius: v })}
            />
          </div>
        )}
        <div className="mt-2.5 border-t border-white/[0.08] pt-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-white/65">Frame border</span>
            <ColorMenu
              value={frame.stroke && frame.stroke !== 'transparent' ? frame.stroke : '#FFFFFF'}
              onChange={(c, committed) =>
                committed
                  ? update(ids, { stroke: c, strokeWidth: frame.strokeWidth || 4 })
                  : useEditorStore.getState().updateElementsLive(ids, { stroke: c, strokeWidth: frame.strokeWidth || 4 })
              }
              title="Frame border colour"
            />
          </div>
          <SliderRow
            label="Border width"
            value={frame.strokeWidth ?? 0}
            min={0}
            max={24}
            step={1}
            onChange={(v) => useEditorStore.getState().updateElementsLive(ids, { strokeWidth: v, stroke: frame.stroke || '#FFFFFF' })}
            onCommit={(v) => update(ids, { strokeWidth: v, stroke: frame.stroke || '#FFFFFF' })}
            format={(v) => `${Math.round(v)}px`}
          />
        </div>
        {frame.src && (
          <div className="mt-2.5 border-t border-white/[0.08] pt-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-white/65">Image crop &amp; pan</span>
              <button
                type="button"
                onClick={() => update(ids, { imageScale: 1, imageOffsetX: 0, imageOffsetY: 0 })}
                className="text-[10px] text-[#02C0CC] hover:underline cursor-pointer"
              >
                Reset
              </button>
            </div>
            <SliderRow
              label="Zoom"
              value={Math.round((frame.imageScale ?? 1) * 100)}
              min={100}
              max={250}
              step={5}
              onChange={(v) => useEditorStore.getState().updateElementsLive(ids, { imageScale: v / 100 })}
              onCommit={(v) => update(ids, { imageScale: v / 100 })}
              format={(v) => `${Math.round(v)}%`}
            />
            <SliderRow
              label="Pan X"
              value={Math.round(frame.imageOffsetX ?? 0)}
              min={-200}
              max={200}
              step={2}
              onChange={(v) => useEditorStore.getState().updateElementsLive(ids, { imageOffsetX: v })}
              onCommit={(v) => update(ids, { imageOffsetX: v })}
              format={(v) => `${Math.round(v)}px`}
            />
            <SliderRow
              label="Pan Y"
              value={Math.round(frame.imageOffsetY ?? 0)}
              min={-200}
              max={200}
              step={2}
              onChange={(v) => useEditorStore.getState().updateElementsLive(ids, { imageOffsetY: v })}
              onCommit={(v) => update(ids, { imageOffsetY: v })}
              format={(v) => `${Math.round(v)}px`}
            />
          </div>
        )}
      </ToolbarPopover>
    </>
  )
}

function EmbedToolbar({ embed, ids }: { embed: EmbedElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)
  const [editingUrl, setEditingUrl] = useState(embed.url)

  return (
    <>
      <ToolbarPopover width={280} trigger={(open) => (
        <button className="cv-tbtn gap-1 !px-2.5" data-active={open} aria-label="Edit link" title="Edit link">
          <ExternalLink size={14} /> <span className="text-[12px] hidden lg:inline">Link</span>
        </button>
      )}>
        <div className="text-[12px] font-bold text-white/90 mb-2">Embed link</div>
        <input
          value={editingUrl}
          onChange={(e) => setEditingUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && editingUrl.trim()) update(ids, { url: editingUrl.trim(), title: undefined })
          }}
          className="w-full h-8 rounded-lg bg-white/[0.06] border border-white/10 px-2.5 text-[12px] text-white outline-none focus:border-[#7630D7]"
          aria-label="Embed URL"
        />
        <div className="flex gap-1.5 mt-2">
          <button className="btn-cv h-8 px-3 text-[11px]" onClick={() => editingUrl.trim() && update(ids, { url: editingUrl.trim(), title: undefined })}>Apply</button>
          <button className="h-8 px-3 text-[11px] rounded-lg border border-white/10 text-white/70 hover:bg-white/[0.07]" onClick={() => setEditingUrl(embed.url)}>Reset</button>
        </div>
        <p className="text-[10px] text-white/40 mt-2 leading-relaxed">Cards open their link in Preview &amp; shared views.</p>
      </ToolbarPopover>
    </>
  )
}

/** canva position popover: arrange 2×2 + align 6 + advanced W/H/X/Y/rotate */
function PositionPopover({ ids, count, element }: { ids: string[]; count: number; element?: AnyElement }) {
  const store = useEditorStore()
  const el = element ?? selectedElements(store)[0]

  const [ratio, setRatio] = useState(false)
  const [alignScope, setAlignScope] = useState<'auto' | 'selection' | 'page'>('auto')
  const effectiveAlignScope = count >= 2 ? (alignScope === 'auto' ? 'selection' : alignScope) : 'page'
  const W = el ? Math.round(el.width) : 0
  const H = el ? Math.round(el.height) : 0

  const setSize = (w: number, h: number) => {
    if (store.readOnly) return
    store.updateElements(ids, { width: Math.max(4, Math.round(w)), height: Math.max(4, Math.round(h)) })
  }

  return (
    <ToolbarPopover
      width={264}
      trigger={(open) => (
        <button className="cv-tbtn gap-1 !px-2.5" data-active={open} aria-label="Position" title="Position, layer ordering & size">
          <Move size={14} /> <span className="text-[12px] hidden lg:inline">Position</span>
        </button>
      )}
    >
      {/* arrange 2×2 — atomic multi-select z-order */}
      <div className="grid grid-cols-2 gap-1 mb-2.5">
        <IconTile icon={<ArrowUpToLine size={15} />} label="Forward" disabled={store.readOnly} onClick={() => store.moveLayers(ids, 'up')} />
        <IconTile icon={<ArrowDownToLine size={15} />} label="Backward" disabled={store.readOnly} onClick={() => store.moveLayers(ids, 'down')} />
        <IconTile icon={<BringToFront size={15} />} label="To front" disabled={store.readOnly} onClick={() => store.moveLayers(ids, 'front')} />
        <IconTile icon={<SendToBack size={15} />} label="To back" disabled={store.readOnly} onClick={() => store.moveLayers(ids, 'back')} />
      </div>

      <div className="border-t border-white/[0.08] pt-2 mb-2.5">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10px] font-semibold text-white/45 uppercase tracking-wide">
            {effectiveAlignScope === 'selection' ? 'Align selection' : 'Align to page'}
          </span>
          {count >= 2 && (
            <div className="flex rounded-md border border-white/10 bg-white/[0.04] p-0.5 text-[9.5px]">
              <button
                type="button"
                onClick={() => setAlignScope('selection')}
                className={cn(
                  'px-1.5 py-0.5 rounded font-semibold transition-colors',
                  effectiveAlignScope === 'selection' ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white',
                )}
              >
                Selection
              </button>
              <button
                type="button"
                onClick={() => setAlignScope('page')}
                className={cn(
                  'px-1.5 py-0.5 rounded font-semibold transition-colors',
                  effectiveAlignScope === 'page' ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white',
                )}
              >
                Page
              </button>
            </div>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1">
          <IconTile icon={<AlignVerticalJustifyStart size={15} />} label="Top" disabled={store.readOnly} onClick={() => store.alignElements(ids, 'top', effectiveAlignScope)} />
          <IconTile icon={<AlignVerticalJustifyCenter size={15} />} label="Middle" disabled={store.readOnly} onClick={() => store.alignElements(ids, 'cy', effectiveAlignScope)} />
          <IconTile icon={<AlignVerticalJustifyEnd size={15} />} label="Bottom" disabled={store.readOnly} onClick={() => store.alignElements(ids, 'bottom', effectiveAlignScope)} />
          <IconTile icon={<AlignHorizontalJustifyStart size={15} />} label="Left" disabled={store.readOnly} onClick={() => store.alignElements(ids, 'left', effectiveAlignScope)} />
          <IconTile icon={<AlignHorizontalJustifyCenter size={15} />} label="Centre" disabled={store.readOnly} onClick={() => store.alignElements(ids, 'cx', effectiveAlignScope)} />
          <IconTile icon={<AlignHorizontalJustifyEnd size={15} />} label="Right" disabled={store.readOnly} onClick={() => store.alignElements(ids, 'right', effectiveAlignScope)} />
        </div>
      </div>

      {count >= 2 && (
        <div className="border-t border-white/[0.08] pt-2 mb-2.5 space-y-2">
          <div>
            <div className="text-[10px] font-semibold text-white/45 uppercase tracking-wide mb-1.5">Space evenly</div>
            <div className="grid grid-cols-3 gap-1">
              <IconTile icon={<Sparkles size={15} className="text-[#02C0CC]" />} label="Tidy up" disabled={store.readOnly} onClick={() => store.tidyUpSelection('auto')} />
              {count >= 3 && <IconTile icon={<AlignHorizontalDistributeCenter size={15} />} label="Spacing H" disabled={store.readOnly} onClick={() => store.distributeElements(ids, 'x')} />}
              {count >= 3 && <IconTile icon={<AlignVerticalDistributeCenter size={15} />} label="Spacing V" disabled={store.readOnly} onClick={() => store.distributeElements(ids, 'y')} />}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-semibold text-white/45 uppercase tracking-wide mb-1.5">Match size</div>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                disabled={store.readOnly}
                onClick={() => store.matchSizeSelection('width')}
                className="rounded-lg border border-white/10 bg-white/[0.04] py-1.5 text-[10.5px] font-medium text-white/80 hover:border-[#02C0CC] hover:text-white disabled:opacity-40 transition-colors"
              >
                Same W
              </button>
              <button
                type="button"
                disabled={store.readOnly}
                onClick={() => store.matchSizeSelection('height')}
                className="rounded-lg border border-white/10 bg-white/[0.04] py-1.5 text-[10.5px] font-medium text-white/80 hover:border-[#02C0CC] hover:text-white disabled:opacity-40 transition-colors"
              >
                Same H
              </button>
              <button
                type="button"
                disabled={store.readOnly}
                onClick={() => store.matchSizeSelection('both')}
                className="rounded-lg border border-white/10 bg-white/[0.04] py-1.5 text-[10.5px] font-medium text-white/80 hover:border-[#02C0CC] hover:text-white disabled:opacity-40 transition-colors"
              >
                Same size
              </button>
            </div>
          </div>
        </div>
      )}

      {count === 1 && el && (
        <div className="border-t border-white/[0.08] pt-2">
          <div className="text-[10px] font-semibold text-white/45 uppercase tracking-wide mb-1.5">Advanced</div>
          <div className="grid grid-cols-3 gap-1.5 mb-1.5">
            <NumField
              label="W"
              value={W}
              disabled={store.readOnly}
              onCommit={(v) => setSize(v, ratio && W > 0 ? Math.round((v * H) / W) : H)}
            />
            <NumField
              label="H"
              value={H}
              disabled={store.readOnly}
              onCommit={(v) => setSize(ratio && H > 0 ? Math.round((v * W) / H) : W, v)}
            />
            <button
              type="button"
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 rounded-lg border text-[10px] font-medium py-1 transition-colors',
                ratio ? 'border-[#7630D7] bg-[#7630D7]/15 text-white' : 'border-white/10 text-white/65 hover:bg-white/[0.09]',
              )}
              onClick={() => setRatio(!ratio)}
              aria-pressed={ratio}
              title="Lock aspect ratio"
            >
              <Lock size={12} className={ratio ? 'text-[#A855F7]' : 'opacity-50'} />
              Ratio
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <NumField label="X" value={Math.round(el.x)} disabled={store.readOnly} onCommit={(v) => !store.readOnly && store.updateElements(ids, { x: Math.round(v) })} />
            <NumField label="Y" value={Math.round(el.y)} disabled={store.readOnly} onCommit={(v) => !store.readOnly && store.updateElements(ids, { y: Math.round(v) })} />
            <NumField label="Rotate" value={Math.round(el.rotation)} suffix="°" disabled={store.readOnly} onCommit={(v) => !store.readOnly && store.updateElements(ids, { rotation: ((v % 360) + 360) % 360 })} />
          </div>
        </div>
      )}
    </ToolbarPopover>
  )
}

/** v0.18 (Wave 3): one mask option's silhouette — the polygon scaled
 *  into a 34×34 chip (pure SVG, same geometry as the canvas clip). */
function MaskThumb({ shape, sides, innerRatio, active }: { shape: string; sides?: number; innerRatio?: number; active?: boolean }) {
  const pts = isMaskShape(shape) && shape !== 'none' ? maskPolygon(shape, sides, innerRatio) : null
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full" aria-hidden="true">
      {pts ? (
        <polygon
          points={pts.map(([x, y]) => `${x},${y}`).join(' ')}
          fill={active ? '#02C0CC33' : '#FFFFFF22'}
          stroke={active ? '#02C0CC' : '#FFFFFF66'}
          strokeWidth={4}
        />
      ) : (
        <rect x={10} y={10} width={80} height={80} rx={10} fill="none" stroke={active ? '#02C0CC' : '#FFFFFF66'} strokeWidth={4} strokeDasharray="10 8" />
      )}
    </svg>
  )
}

/** v0.18 (Wave 3): image shape-mask picker — 10 presets + parametric
 *  polygon / starburst. Writes maskShape/maskSides/maskInnerRatio onto
 *  the element (validated on render by isMaskShape — hostile pastes
 *  degrade to 'none'). */
function MaskPopover({ el, ids }: { el: ImageElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)
  const current = isMaskShape(el.maskShape) ? el.maskShape : 'none'
  return (
    <ToolbarPopover
      width={244}
      trigger={(open) => (
        <button className="cv-tbtn gap-1 !px-2.5" data-active={open || (current !== 'none' && !!current)} aria-label="Image mask" title="Mask shape">
          <Shapes size={14} /> <span className="text-[12px] hidden lg:inline">Mask</span>
        </button>
      )}
    >
      <div className="text-[12px] font-bold text-white/90 mb-1.5">Mask shape</div>
      <div className="grid grid-cols-4 gap-1.5" data-testid="mask-grid">
        {MASK_SHAPES.map((m) => (
          <button
            key={m}
            onClick={() => update(ids, { maskShape: m })}
            data-testid={`mask-${m}`}
            title={MASK_SHAPE_LABELS[m]}
            aria-label={MASK_SHAPE_LABELS[m]}
            className={cn(
              'h-[38px] rounded-lg border flex items-center justify-center p-1 transition-colors',
              current === m ? 'border-[#02C0CC] bg-[#02C0CC]/10' : 'border-white/10 hover:border-white/30'
            )}
          >
            <MaskThumb shape={m} sides={el.maskSides} innerRatio={el.maskInnerRatio} active={current === m} />
          </button>
        ))}
      </div>
      {(current === 'poly' || current === 'polyStar') && (
        <div className="mt-2">
          <SliderRow
            label={current === 'poly' ? 'Sides' : 'Points'}
            value={el.maskSides ?? 6}
            min={3}
            max={current === 'poly' ? 12 : 16}
            step={1}
            onChange={(v) => updateLive(ids, { maskSides: Math.round(v) })}
            onCommit={() => update(ids, { maskSides: el.maskSides ?? 6 })}
            format={(v) => String(Math.round(v))}
          />
          {current === 'polyStar' && (
            <SliderRow
              label="Spike ratio"
              value={el.maskInnerRatio ?? 0.55}
              min={0.15}
              max={0.85}
              step={0.05}
              onChange={(v) => updateLive(ids, { maskInnerRatio: v })}
              onCommit={() => update(ids, { maskInnerRatio: el.maskInnerRatio ?? 0.55 })}
              format={(v) => v.toFixed(2)}
            />
          )}
        </div>
      )}
      <div className="text-[11px] text-white/40 leading-snug mt-2">
        Clips the image to the shape — corner radius is ignored while a mask is set.
      </div>
    </ToolbarPopover>
  )
}

function ImageAdjustPopover({ el, ids }: { el: ImageElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)
  const hasAnyAdjust =
    (el.brightness ?? 0) !== 0 ||
    (el.contrast ?? 0) !== 0 ||
    (el.saturation ?? 0) !== 0 ||
    (el.warmth ?? 0) !== 0 ||
    (el.highlights ?? 0) !== 0 ||
    (el.shadows ?? 0) !== 0 ||
    (el.blurAmount ?? 0) > 0 ||
    (el.vignetteAmount ?? 0) > 0

  return (
    <ToolbarPopover
      width={272}
      trigger={(open) => (
        <button className="cv-tbtn gap-1 !px-2.5" data-active={open || hasAnyAdjust} aria-label="Adjust image" title="Adjust image">
          <Sun size={14} /> <span className="text-[12px] hidden lg:inline">Adjust</span>
        </button>
      )}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-[12px] font-bold text-white/90">Photo adjust</span>
        <button
          type="button"
          onClick={() => update(ids, { brightness: 6, contrast: 14, saturation: 12, warmth: 6, highlights: -6, shadows: 10 })}
          className="h-6 px-2 rounded-md bg-[#02C0CC]/15 hover:bg-[#02C0CC]/25 border border-[#02C0CC]/35 text-[10.5px] font-semibold text-[#67E8F9] cursor-pointer"
          title="Apply balanced studio enhancement"
        >
          Auto-Enhance
        </button>
      </div>
      <div className="max-h-[260px] overflow-y-auto cv-scroll-dark pr-1 space-y-0.5">
        <SliderRow label="Brightness" value={el.brightness ?? 0} min={-100} max={100} step={1} onChange={(v) => updateLive(ids, { brightness: v })} onCommit={(v) => update(ids, { brightness: v })} />
        <SliderRow label="Contrast" value={el.contrast ?? 0} min={-100} max={100} step={1} onChange={(v) => updateLive(ids, { contrast: v })} onCommit={(v) => update(ids, { contrast: v })} />
        <SliderRow label="Saturation" value={el.saturation ?? 0} min={-100} max={100} step={1} onChange={(v) => updateLive(ids, { saturation: v })} onCommit={(v) => update(ids, { saturation: v })} />
        <SliderRow label="Warmth" value={el.warmth ?? 0} min={-100} max={100} step={1} onChange={(v) => updateLive(ids, { warmth: v })} onCommit={(v) => update(ids, { warmth: v })} />
        <SliderRow label="Highlights" value={el.highlights ?? 0} min={-100} max={100} step={1} onChange={(v) => updateLive(ids, { highlights: v })} onCommit={(v) => update(ids, { highlights: v })} />
        <SliderRow label="Shadows" value={el.shadows ?? 0} min={-100} max={100} step={1} onChange={(v) => updateLive(ids, { shadows: v })} onCommit={(v) => update(ids, { shadows: v })} />
        <SliderRow label="Blur" value={el.blurAmount ?? 0} min={0} max={100} step={1} onChange={(v) => updateLive(ids, { blurAmount: v })} onCommit={(v) => update(ids, { blurAmount: v })} />
        <SliderRow label="Vignette" value={el.vignetteAmount ?? 0} min={0} max={100} step={1} onChange={(v) => updateLive(ids, { vignetteAmount: v })} onCommit={(v) => update(ids, { vignetteAmount: v })} />
      </div>
      <div className="flex gap-1.5 mt-2 border-t border-white/[0.08] pt-2.5">
        <TBtn onClick={() => update(ids, { flipH: !el.flipH })} dataActive={el.flipH} title="Flip horizontal" ariaLabel="Flip horizontal"><FlipHorizontal size={14} /></TBtn>
        <TBtn onClick={() => update(ids, { flipV: !el.flipV })} dataActive={el.flipV} title="Flip vertical" ariaLabel="Flip vertical"><FlipVertical size={14} /></TBtn>
        <TBtn
          onClick={() => update(ids, { brightness: 0, contrast: 0, saturation: 0, warmth: 0, highlights: 0, shadows: 0, blurAmount: 0, vignetteAmount: 0 })}
          title="Reset adjustments"
          ariaLabel="Reset adjustments"
        >
          <RotateCcw size={14} />
        </TBtn>
        <TBtn onClick={() => useEditorStore.getState().setPanel('uploads')} title="Replace image" ariaLabel="Replace image"><Replace size={14} /></TBtn>
      </div>
    </ToolbarPopover>
  )
}

/** v0.14+: 20-preset Canva filter gallery + Live Non-Destructive Duotone Studio. */
function ImageFilterPopover({ el, ids }: { el: ImageElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)
  const image = useLoadedImage(el.src)
  const [tab, setTab] = useState<'filters' | 'duotone'>(() => (el.duotone ? 'duotone' : 'filters'))
  const active = isImageFilterId(el.filter) ? el.filter : 'none'
  const intensity = clampFilterIntensity(el.filterIntensity)
  const duo = el.duotone ?? null

  return (
    <ToolbarPopover
      width={284}
      trigger={(open) => (
        <button className="cv-tbtn gap-1 !px-2.5" data-active={open || active !== 'none' || !!duo} aria-label="Filters and Duotone" title="Filters & Duotone">
          <Wand2 size={14} /> <span className="text-[12px] hidden lg:inline">Filters</span>
        </button>
      )}
    >
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/[0.05] p-0.5 mb-2.5">
        <button
          type="button"
          onClick={() => setTab('filters')}
          className={cn(
            'h-7 rounded-md text-[11px] font-semibold transition-colors cursor-pointer',
            tab === 'filters' ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white'
          )}
        >
          Filters ({IMAGE_FILTER_PRESETS.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('duotone')}
          className={cn(
            'h-7 rounded-md text-[11px] font-semibold transition-colors cursor-pointer',
            tab === 'duotone' ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white'
          )}
        >
          Duotone {duo ? '· On' : ''}
        </button>
      </div>

      {tab === 'filters' ? (
        <>
          <div className="grid grid-cols-4 gap-1.5 mb-2.5 max-h-[240px] overflow-y-auto cv-scroll-dark pr-0.5">
            {IMAGE_FILTER_PRESETS.map((p) => (
              <button
                key={p.id}
                title={p.hint}
                aria-label={`Filter ${p.label}`}
                aria-pressed={active === p.id}
                onClick={() => update(ids, { filter: p.id, filterIntensity: p.id === 'none' ? 100 : intensity })}
                className={cn(
                  'rounded-lg overflow-hidden border transition-colors cursor-pointer',
                  active === p.id ? 'border-[#7630D7] bg-white/[0.13]' : 'border-white/10 hover:border-white/25'
                )}
              >
                <FilterThumb image={image} preset={p.id} intensity={intensity} />
                <div className="text-[9.5px] text-white/80 py-1 text-center leading-none truncate px-0.5">{p.label}</div>
              </button>
            ))}
          </div>
          {active !== 'none' && (
            <SliderRow
              label="Intensity"
              value={intensity}
              min={0}
              max={100}
              step={1}
              onChange={(v) => updateLive(ids, { filterIntensity: v })}
              onCommit={(v) => update(ids, { filterIntensity: v })}
            />
          )}
        </>
      ) : (
        <div className="space-y-2.5">
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => update(ids, { duotone: null })}
              className={cn(
                'h-9 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer',
                !duo ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white' : 'border-white/10 text-white/65 hover:border-white/25'
              )}
            >
              None
            </button>
            {DUOTONE_PRESETS.map((dp) => {
              const isSelected = duo?.shadow === dp.shadow && duo?.highlight === dp.highlight
              return (
                <button
                  key={dp.id}
                  type="button"
                  onClick={() => update(ids, { duotone: { shadow: dp.shadow, highlight: dp.highlight, intensity: duo?.intensity ?? 100 } })}
                  className={cn(
                    'h-9 rounded-lg border px-1.5 flex items-center gap-1.5 transition-colors cursor-pointer',
                    isSelected ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white' : 'border-white/10 text-white/75 hover:border-white/25'
                  )}
                >
                  <span
                    className="w-4 h-4 rounded-full shrink-0 border border-white/20"
                    style={{ background: `linear-gradient(135deg, ${dp.shadow} 50%, ${dp.highlight} 50%)` }}
                  />
                  <span className="text-[10.5px] font-medium truncate">{dp.label}</span>
                </button>
              )
            })}
          </div>
          {duo && (
            <div className="border-t border-white/[0.08] pt-2.5 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center justify-between gap-1.5 rounded-lg bg-white/[0.04] border border-white/10 px-2 py-1 text-[10.5px] text-white/70">
                  <span>Shadows</span>
                  <input
                    type="color"
                    value={toHex6(duo.shadow, '#140B38')}
                    onChange={(e) => update(ids, { duotone: { ...duo, shadow: e.target.value } })}
                    className="h-5 w-6 bg-transparent border-0 cursor-pointer"
                    aria-label="Duotone shadows colour"
                  />
                </label>
                <label className="flex items-center justify-between gap-1.5 rounded-lg bg-white/[0.04] border border-white/10 px-2 py-1 text-[10.5px] text-white/70">
                  <span>Highlights</span>
                  <input
                    type="color"
                    value={toHex6(duo.highlight, '#02C0CC')}
                    onChange={(e) => update(ids, { duotone: { ...duo, highlight: e.target.value } })}
                    className="h-5 w-6 bg-transparent border-0 cursor-pointer"
                    aria-label="Duotone highlights colour"
                  />
                </label>
              </div>
              <SliderRow
                label="Intensity"
                value={duo.intensity ?? 100}
                min={0}
                max={100}
                step={1}
                onChange={(v) => updateLive(ids, { duotone: { ...duo, intensity: v } })}
                onCommit={(v) => update(ids, { duotone: { ...duo, intensity: v } })}
              />
            </div>
          )}
        </div>
      )}
    </ToolbarPopover>
  )
}

/** tiny live preview — the preset applied to the element's own image */
function FilterThumb({ image, preset, intensity }: { image: HTMLImageElement | null; preset: string; intensity: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const w = 56
    const h = 40
    canvas.width = w
    canvas.height = h
    ctx.clearRect(0, 0, w, h)
    if (!image) return
    // cover-crop the source into the thumb
    const sr = image.naturalWidth / image.naturalHeight
    const tr = w / h
    let sw = image.naturalWidth
    let sh = image.naturalHeight
    let sx = 0
    let sy = 0
    if (sr > tr) {
      sw = image.naturalHeight * tr
      sx = (image.naturalWidth - sw) / 2
    } else {
      sh = image.naturalWidth / tr
      sy = (image.naturalHeight - sh) / 2
    }
    ctx.drawImage(image, sx, sy, sw, sh, 0, 0, w, h)
    if (preset === 'none' || intensity <= 0) return
    const data = ctx.getImageData(0, 0, w, h)
    applyPresetToImageData(data, preset, intensity / 100)
    ctx.putImageData(data, 0, 0)
  }, [image, preset, intensity])
  return <canvas ref={ref} className="block w-full aspect-[7/5] bg-white/[0.06]" />
}

function SliderRowMini({ label, value, min, max, onChange, onCommit }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void; onCommit: () => void }) {
  return (
    <div className="flex items-center gap-2 px-2 shrink-0 w-[150px]">
      <span className="text-[11px] text-white/60 w-8">{label}</span>
      <input
        type="range"
        className="cv-slider w-full"
        style={{ background: `linear-gradient(to right, #7630D7 ${((value - min) / (max - min)) * 100}%, rgba(255,255,255,0.14) ${((value - min) / (max - min)) * 100}%)` }}
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit}
        aria-label={label}
      />
    </div>
  )
}

function NumField({ label, value, onCommit, suffix, disabled }: { label: string; value: number; onCommit: (v: number) => void; suffix?: string; disabled?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null)
  const display = draft ?? String(Math.round(value * 10) / 10)
  return (
    <label className="flex flex-col items-center gap-0.5">
      <span className="text-[9px] text-white/40 font-medium">{label}</span>
      <span className="relative w-full">
        <input
          value={display}
          disabled={disabled}
          onFocus={() => setDraft(String(Math.round(value * 10) / 10))}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            const raw = (draft ?? '').trim()
            setDraft(null)
            if (!raw) return
            const n = Number(raw)
            if (Number.isFinite(n)) onCommit(n)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.stopPropagation()
              ;(e.target as HTMLInputElement).blur()
            } else if (e.key === 'Escape') {
              e.stopPropagation()
              setDraft(null)
              ;(e.target as HTMLInputElement).blur()
            }
          }}
          className="h-7 w-full rounded-lg bg-white/[0.07] border border-white/10 px-1 text-[11px] text-white text-center outline-none focus:border-[#7630D7] disabled:opacity-45 [color-scheme:dark]"
          aria-label={label}
        />
        {suffix && <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] text-white/35 pointer-events-none">{suffix}</span>}
      </span>
    </label>
  )
}

function TBtn({ children, onClick, title, ariaLabel, disabled, danger, className, dataActive, ...rest }: {
  children: React.ReactNode
  onClick?: () => void
  title?: string
  ariaLabel?: string
  disabled?: boolean
  danger?: boolean
  className?: string
  dataActive?: boolean
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'title' | 'className' | 'disabled'>) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={ariaLabel}
      data-active={dataActive ? 'true' : undefined}
      className={cn('cv-tbtn', danger && 'hover:bg-[#ff5a5a]/15 hover:text-[#ff8080]', className)}
      {...rest}
    >
      {children}
    </button>
  )
}

const Divider = () => <span className="w-px h-5 bg-white/15 mx-1 shrink-0" />

// ── v0.13 (P4): plugin element properties slot ───────────────

/** One schema-driven field row (host-rendered — no plugin code runs
 *  in the toolbar; research §4.4 "UI — properties slot"). */
function PluginToolbar({ plugin, ids }: { plugin: PluginElement; ids: string[] }) {
  const setPanel = useEditorStore((s) => s.setPanel)
  const system = useSyncExternalStore(subscribePluginSystem, getPluginSystemState, getPluginSystemState)

  const install = system.installs.get(plugin.pluginId)
  const spec = install?.elements.find((e) => e.kind === plugin.kind)
  const patchData = async (patch: Record<string, unknown>) => {
    if (!install) return
    // host-side editing acts with the install's identity (the host is
    // trusted; the caller scoping exists so PLUGINS cannot forge each
    // other's elements — the user owns the design)
    await applyDesignAction(
      { type: 'updatePluginElementData', ids, patch },
      { pluginId: install.pluginId, pluginVersion: install.version, elementKinds: install.elements.map((e) => e.kind) },
    )
  }

  return (
    <>
      {spec ? (
        spec.schema.slice(0, 5).map((raw) => {
          const f = raw as { key: string; type: string; label: string; min?: number; max?: number; step?: number; maxLength?: number; options?: { value: string; label: string }[] }
          const value = plugin.data[f.key]
          const inputCls = 'h-7 rounded-lg bg-white/[0.07] border border-white/10 px-1.5 text-[11px] text-white outline-none focus:border-[#7630D7] [color-scheme:dark]'
          return (
            <label key={f.key} className="flex items-center gap-1.5 shrink-0" title={f.label}>
              <span className="text-[10px] text-white/45">{f.label}</span>
              {f.type === 'text' && (
                <input
                  defaultValue={typeof value === 'string' ? value : ''}
                  maxLength={f.maxLength ?? 200}
                  onBlur={(e) => { const v = e.target.value; if (v !== (plugin.data[f.key] ?? '')) void patchData({ [f.key]: v }) }}
                  className={cn(inputCls, 'w-28')}
                  aria-label={f.label}
                />
              )}
              {(f.type === 'number' || f.type === 'range') && (
                <input
                  type="number"
                  defaultValue={Number(value ?? f.min ?? 0)}
                  min={f.min}
                  max={f.max}
                  step={f.step ?? 1}
                  onBlur={(e) => {
                    const n = Number(e.target.value)
                    const clamped = Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, Number.isFinite(n) ? n : (f.min ?? 0)))
                    if (clamped !== Number(plugin.data[f.key] ?? NaN)) void patchData({ [f.key]: clamped })
                  }}
                  className={cn(inputCls, 'w-16 text-center')}
                  aria-label={f.label}
                />
              )}
              {f.type === 'color' && (
                <input
                  type="color"
                  defaultValue={typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#7630D7'}
                  onBlur={(e) => { const v = e.target.value; if (v !== plugin.data[f.key]) void patchData({ [f.key]: v }) }}
                  className="h-7 w-8 rounded-lg border border-white/10 bg-transparent cursor-pointer"
                  aria-label={f.label}
                />
              )}
              {f.type === 'select' && (
                <select
                  defaultValue={typeof value === 'string' ? value : (f.options?.[0]?.value ?? '')}
                  onChange={(e) => { const v = e.target.value; if (v !== plugin.data[f.key]) void patchData({ [f.key]: v }) }}
                  className={cn(inputCls, 'w-24')}
                  aria-label={f.label}
                >
                  {(f.options ?? []).map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              )}
            </label>
          )
        })
      ) : (
        <span className="text-[11px] text-white/40 shrink-0" title="Install the app to edit this element's settings">
          {install ? `"${plugin.kind}" settings` : 'App not installed — settings unavailable'}
        </span>
      )}
      <TBtn onClick={() => setPanel('apps')} title="Open in app (Apps panel)" ariaLabel="Open in app">
        <LayoutGrid size={14} />
      </TBtn>
    </>
  )
}

// ── v0.14 (D7): chart toolbar — kind switcher, data editor, options ──

const CHART_KIND_ICONS: Record<ChartKind, typeof BarChart3> = {
  bar: BarChart3,
  line: LineChart,
  donut: PieChart,
  scatter: ScatterChart,
}

function ChartToolbar({ chart, ids }: { chart: ChartElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)

  /** convert in place — scatter keeps labels empty; scatter→other reuses
   *  the y values as data so nothing is lost in the round trip */
  const switchKind = (k: ChartKind) => {
    if (k === chart.kind) return
    const patch: Partial<ChartElement> = { kind: k }
    if (k === 'scatter') {
      patch.labels = []
    } else if (chart.kind === 'scatter' && !chart.labels.length) {
      const n = Math.max(2, Math.floor((chart.series[0]?.values.length ?? 0) / 2))
      patch.labels = Array.from({ length: n }, (_, i) => `Item ${i + 1}`)
      patch.series = chart.series.map((sr) => ({ ...sr, values: sr.values.filter((_, j) => j % 2 === 1) }))
    }
    update(ids, patch)
  }

  return (
    <>
      {CHART_KINDS.map((k) => {
        const Icon = CHART_KIND_ICONS[k]
        return (
          <TBtn key={k} onClick={() => switchKind(k)} title={CHART_KIND_LABELS[k]} ariaLabel={`Convert to ${CHART_KIND_LABELS[k]}`} dataActive={chart.kind === k}>
            <Icon size={15} />
          </TBtn>
        )
      })}
      <Divider />
      <ToolbarPopover
        width={540}
        trigger={(open) => (
          <button className="cv-tbtn gap-1 !px-2.5" data-active={open} aria-label="Edit chart data" title="Edit chart data">
            <Table2 size={14} /> <span className="text-[12px] hidden lg:inline">Edit data</span>
          </button>
        )}
      >
        <ChartDataEditor chart={chart} ids={ids} />
      </ToolbarPopover>
      <ToolbarPopover
        trigger={(open) => (
          <button className="cv-tbtn gap-1 !px-2.5" data-active={open} aria-label="Chart options" title="Chart options">
            <SlidersHorizontal size={14} /> <span className="text-[12px] hidden lg:inline">Options</span>
          </button>
        )}
      >
        <div className="text-[12px] font-bold text-white/90 mb-2">Chart options</div>
        {chart.kind === 'bar' && (
          <div className="flex items-center gap-2 mb-2">
            <span className="text-[11px] text-white/60 w-16">Bars</span>
            <ChartToggle label="Group" active={chart.barMode !== 'stack'} onClick={() => update(ids, { barMode: 'group' })} />
            <ChartToggle label="Stack" active={chart.barMode === 'stack'} onClick={() => update(ids, { barMode: 'stack' })} />
          </div>
        )}
        {chart.kind === 'donut' && (
          <SliderRow
            label="Hole size"
            value={Math.round(chart.hole * 100)}
            min={0}
            max={85}
            step={1}
            onChange={(v) => updateLive(ids, { hole: v / 100 })}
            onCommit={() => update(ids, { hole: chart.hole })}
            format={(v) => `${v}%`}
          />
        )}
        {chart.kind === 'line' && (
          <div className="flex items-center gap-2 mb-2">
            <span className="text-[11px] text-white/60 w-16">Line</span>
            <ChartToggle label="Smooth" active={chart.smooth} onClick={() => update(ids, { smooth: !chart.smooth })} />
          </div>
        )}
        <div className="flex items-center gap-2 mb-2 flex-wrap">
          <ChartToggle label="Grid" active={chart.showGrid} onClick={() => update(ids, { showGrid: !chart.showGrid })} />
          <ChartToggle label="Values" active={chart.showValues} onClick={() => update(ids, { showValues: !chart.showValues })} />
          <ChartToggle label="Legend" active={chart.showLegend} onClick={() => update(ids, { showLegend: !chart.showLegend })} />
        </div>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-[11px] text-white/60">Panel</span>
          <ColorMenu value={chart.fill} onChange={(c, committed) => committed ? update(ids, { fill: c }) : updateLive(ids, { fill: c })} title="Chart background" />
          <span className="text-[11px] text-white/60 ml-2">Text</span>
          <ColorMenu value={chart.textColor} onChange={(c, committed) => committed ? update(ids, { textColor: c }) : updateLive(ids, { textColor: c })} title="Text colour" />
        </div>
        <SliderRow
          label="Text size"
          value={chart.fontSize}
          min={8}
          max={24}
          step={1}
          onChange={(v) => updateLive(ids, { fontSize: v })}
          onCommit={(v) => update(ids, { fontSize: v })}
        />
      </ToolbarPopover>
    </>
  )
}

function ChartToggle({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'h-7 rounded-md px-2.5 text-[11px] border transition-colors shrink-0',
        active ? 'bg-[#7630D7] border-[#7630D7] text-white' : 'bg-white/[0.05] border-white/10 text-white/60 hover:text-white'
      )}
    >
      {label}
    </button>
  )
}

/** number input with a typing draft — "-" and partial numbers never
 *  snap back mid-edit, valid numbers commit live (the house pattern) */
function ChartNumInput({ value, onCommit, ariaLabel, className }: { value: number; onCommit: (n: number) => void; ariaLabel: string; className?: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      value={draft ?? String(value)}
      onChange={(e) => {
        const raw = e.target.value
        setDraft(raw)
        if (raw === '' || raw === '-' || raw === '.' || raw === '-.') return
        const n = Number(raw)
        if (Number.isFinite(n)) onCommit(Math.max(-CHART_VALUE_LIMIT, Math.min(CHART_VALUE_LIMIT, n)))
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
      }}
      className={cn('w-14 bg-white/[0.06] rounded-md px-1.5 py-1 text-[12px] text-white/90 border border-white/10 focus:border-[#7630D7] outline-none tabular-nums', className)}
    />
  )
}

const CV_INPUT_CLS = 'bg-white/[0.06] rounded-md px-1.5 py-1 text-[12px] text-white/90 border border-white/10 focus:border-[#7630D7] outline-none'

function ChartDataEditor({ chart, ids }: { chart: ChartElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)
  const scatter = chart.kind === 'scatter'

  // typing = live (house pattern — table cells do the same);
  // structural ops = one undo step each
  const setLabels = (labels: string[]) => updateLive(ids, { labels })
  const setSeries = (series: ChartSeries[]) => updateLive(ids, { series })
  const setSeriesField = (i: number, patch: Partial<ChartSeries>) =>
    setSeries(chart.series.map((sr, j) => (j === i ? { ...sr, ...patch } : sr)))

  const setLabel = (i: number, v: string) => {
    const labels = [...chart.labels]
    labels[i] = v.slice(0, 24)
    setLabels(labels)
  }
  const addLabel = () => {
    if (chart.labels.length >= MAX_CHART_LABELS) return
    update(ids, {
      labels: [...chart.labels, `Item ${chart.labels.length + 1}`],
      series: chart.series.map((sr) => ({ ...sr, values: [...sr.values, 0] })),
    })
  }
  const removeLabel = () => {
    if (chart.labels.length <= 1) return
    update(ids, {
      labels: chart.labels.slice(0, -1),
      series: chart.series.map((sr) => ({ ...sr, values: sr.values.slice(0, -1) })),
    })
  }
  const addSeries = () => {
    if (chart.series.length >= MAX_CHART_SERIES) return
    const values = scatter ? [10, 20, 30, 40] : chart.labels.map((_, i) => 20 + i * 5)
    update(ids, {
      series: [...chart.series, { name: `Series ${chart.series.length + 1}`, color: CHART_PALETTE[chart.series.length % CHART_PALETTE.length], values }],
    })
  }
  const removeSeries = (i: number) => {
    if (chart.series.length <= 1) return
    update(ids, { series: chart.series.filter((_, j) => j !== i) })
  }
  const setValue = (si: number, vi: number, n: number) => {
    const values = [...chart.series[si].values]
    values[vi] = n
    setSeriesField(si, { values })
  }
  const addPoint = (si: number) => {
    const values = [...chart.series[si].values]
    if (values.length >= 48) return
    const lastX = values.length >= 2 ? values[values.length - 2] : 0
    values.push(Math.round(lastX + 10), 50)
    update(ids, { series: chart.series.map((sr, j) => (j === si ? { ...sr, values } : sr)) })
  }
  const removePoint = (si: number, pi: number) => {
    if (chart.series[si].values.length <= 4) return
    const values = [...chart.series[si].values]
    values.splice(pi * 2, 2)
    update(ids, { series: chart.series.map((sr, j) => (j === si ? { ...sr, values } : sr)) })
  }
  const setSliceColor = (sliceIdx: number, c: string, committed: boolean) => {
    const next = chart.labels.map(
      (_, idx) => chart.sliceColors?.[idx] ?? (idx === 0 ? chart.series[0]?.color ?? CHART_PALETTE[0] : CHART_PALETTE[idx % CHART_PALETTE.length]),
    )
    next[sliceIdx] = c
    if (committed) update(ids, { sliceColors: next })
    else updateLive(ids, { sliceColors: next })
  }
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteRaw, setPasteRaw] = useState('')
  const applyCsvPaste = () => {
    const grid = parseSpreadsheetText(pasteRaw)
    if (grid.length < 2 || grid[0].length < 2) return
    const labels = grid[0].slice(1, 1 + MAX_CHART_LABELS).map((l, i) => (l || `Item ${i + 1}`).slice(0, 24))
    const series: ChartSeries[] = grid.slice(1, 1 + MAX_CHART_SERIES).map((row, si) => ({
      name: (row[0] || `Series ${si + 1}`).slice(0, 40),
      color: chart.series[si]?.color ?? CHART_PALETTE[si % CHART_PALETTE.length],
      values: labels.map((_, ci) => {
        const cleaned = (row[ci + 1] ?? '0').replace(/[^0-9.\-]/g, '')
        const n = Number(cleaned)
        return Number.isFinite(n) ? Math.max(-CHART_VALUE_LIMIT, Math.min(CHART_VALUE_LIMIT, n)) : 0
      }),
    }))
    if (labels.length && series.length) {
      update(ids, { labels, series })
      setPasteRaw('')
      setPasteOpen(false)
    }
  }
  const transposeData = () => {
    if (scatter || !chart.labels.length || !chart.series.length) return
    const nextLabels = chart.series.map((s) => s.name.slice(0, 24)).slice(0, MAX_CHART_LABELS)
    const nextSeries: ChartSeries[] = chart.labels.slice(0, MAX_CHART_SERIES).map((lbl, li) => ({
      name: lbl.slice(0, 40),
      color: chart.series[li]?.color ?? CHART_PALETTE[li % CHART_PALETTE.length],
      values: chart.series.map((s) => s.values[li] ?? 0),
    }))
    update(ids, { labels: nextLabels, series: nextSeries })
  }

  return (
    <div>
      <div className="text-[12px] font-bold text-white/90 mb-2">Chart data</div>
      {scatter ? (
        <div className="max-h-[320px] overflow-y-auto cv-scroll-dark pr-1">
          {chart.series.map((sr, si) => (
            <div key={si} className="mb-3 pb-2 border-b border-white/[0.07] last:border-b-0">
              <div className="flex items-center gap-1.5 mb-1.5">
                <ColorMenu value={sr.color} onChange={(c, committed) => committed ? update(ids, { series: chart.series.map((x, j) => (j === si ? { ...x, color: c } : x)) }) : setSeriesField(si, { color: c })} title={`Series ${si + 1} colour`} />
                <input value={sr.name} onChange={(e) => setSeriesField(si, { name: e.target.value.slice(0, 40) })} aria-label={`Series ${si + 1} name`} className={cn(CV_INPUT_CLS, 'w-28')} />
                {chart.series.length > 1 && (
                  <TBtn onClick={() => removeSeries(si)} title="Remove series" ariaLabel={`Remove series ${si + 1}`} danger className="!h-7 !w-7">
                    <Trash2 size={12} />
                  </TBtn>
                )}
              </div>
              {Array.from({ length: Math.floor(sr.values.length / 2) }, (_, pi) => (
                <div key={pi} className="flex items-center gap-1.5 mb-1">
                  <span className="w-4 text-[10px] text-white/35 text-right">x</span>
                  <ChartNumInput value={sr.values[pi * 2] ?? 0} onCommit={(n) => setValue(si, pi * 2, n)} ariaLabel={`Series ${si + 1} point ${pi + 1} x`} />
                  <span className="w-4 text-[10px] text-white/35 text-right">y</span>
                  <ChartNumInput value={sr.values[pi * 2 + 1] ?? 0} onCommit={(n) => setValue(si, pi * 2 + 1, n)} ariaLabel={`Series ${si + 1} point ${pi + 1} y`} />
                  <TBtn onClick={() => removePoint(si, pi)} title="Remove point" ariaLabel={`Remove point ${pi + 1}`} disabled={sr.values.length <= 4} className="!h-6 !w-6">
                    <Minus size={11} />
                  </TBtn>
                </div>
              ))}
              <button onClick={() => addPoint(si)} disabled={sr.values.length >= 48} className="btn-cv h-7 px-3 text-[11px] mt-1">
                + Point
              </button>
            </div>
          ))}
          <p className="text-[10px] text-white/35">Each point is an x, y pair on numeric axes.</p>
        </div>
      ) : (
        <div>
          <div className="max-h-[240px] overflow-auto cv-scroll-dark">
            <table className="border-collapse text-[12px]">
              <thead>
                <tr>
                  <th className="sticky left-0 bg-[#1B1D24] z-10 pr-2 pb-2 text-left text-white/40 font-medium text-[10px] w-[128px]">Series \ Labels</th>
                  {chart.labels.map((l, i) => (
                    <th key={i} className="px-1 pb-2">
                      <input value={l} onChange={(e) => setLabel(i, e.target.value)} aria-label={`Label ${i + 1}`} className={cn(CV_INPUT_CLS, 'w-16')} />
                    </th>
                  ))}
                  <th className="pl-1 pb-2 w-[52px]">
                    <TBtn onClick={addLabel} title="Add label" ariaLabel="Add label" disabled={chart.labels.length >= MAX_CHART_LABELS} className="!h-6 !w-6">
                      <Plus size={11} />
                    </TBtn>
                  </th>
                  <th className="pb-2 w-[36px]">
                    <TBtn onClick={removeLabel} title="Remove last label" ariaLabel="Remove last label" disabled={chart.labels.length <= 1} className="!h-6 !w-6">
                      <Minus size={11} />
                    </TBtn>
                  </th>
                </tr>
              </thead>
              <tbody>
                {chart.series.map((sr, si) => (
                  <tr key={si}>
                    <td className="sticky left-0 bg-[#1B1D24] z-10 pr-2 pb-2">
                      <div className="flex items-center gap-1">
                        <ColorMenu value={sr.color} onChange={(c, committed) => committed ? update(ids, { series: chart.series.map((x, j) => (j === si ? { ...x, color: c } : x)) }) : setSeriesField(si, { color: c })} title={`Series ${si + 1} colour`} />
                        <input value={sr.name} onChange={(e) => setSeriesField(si, { name: e.target.value.slice(0, 40) })} aria-label={`Series ${si + 1} name`} className={cn(CV_INPUT_CLS, 'w-16')} />
                        {chart.series.length > 1 && (
                          <TBtn onClick={() => removeSeries(si)} title="Remove series" ariaLabel={`Remove series ${si + 1}`} danger className="!h-6 !w-6">
                            <Trash2 size={11} />
                          </TBtn>
                        )}
                      </div>
                    </td>
                    {chart.labels.map((_, vi) => (
                      <td key={vi} className="px-1 pb-2">
                        <ChartNumInput value={sr.values[vi] ?? 0} onCommit={(n) => setValue(si, vi, n)} ariaLabel={`Series ${si + 1} value ${vi + 1}`} />
                      </td>
                    ))}
                    <td />
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 mt-2">
        <button onClick={addSeries} disabled={chart.series.length >= MAX_CHART_SERIES} className="btn-cv h-7 px-3 text-[11px]">
          + Series
        </button>
        {!scatter && (
          <>
            <button
              type="button"
              onClick={() => setPasteOpen((v) => !v)}
              className="h-7 px-2.5 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/10 text-[11px] font-medium text-white/85 transition-colors"
            >
              Paste CSV/TSV
            </button>
            <button
              type="button"
              onClick={transposeData}
              className="h-7 px-2.5 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/10 text-[11px] font-medium text-white/85 transition-colors"
              title="Swap rows and columns"
            >
              Transpose
            </button>
          </>
        )}
      </div>
      {chart.kind === 'donut' && chart.labels.length > 0 && (
        <div className="mt-2.5 pt-2 border-t border-white/[0.08]">
          <div className="text-[10.5px] font-semibold text-white/60 mb-1.5">Slice colors</div>
          <div className="flex flex-wrap gap-2">
            {chart.labels.map((lbl, idx) => {
              const col = chart.sliceColors?.[idx] ?? (idx === 0 ? chart.series[0]?.color ?? CHART_PALETTE[0] : CHART_PALETTE[idx % CHART_PALETTE.length])
              return (
                <div key={idx} className="flex items-center gap-1 text-[10.5px] text-white/75">
                  <ColorMenu value={col} onChange={(c, committed) => setSliceColor(idx, c, committed)} title={`${lbl || `Slice ${idx + 1}`} color`} />
                  <span className="max-w-[60px] truncate">{lbl || `S${idx + 1}`}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}
      {pasteOpen && !scatter && (
        <div className="mt-2.5 pt-2 border-t border-white/[0.08] space-y-1.5">
          <textarea
            value={pasteRaw}
            onChange={(e) => setPasteRaw(e.target.value)}
            placeholder={'Series, Q1, Q2, Q3\nRevenue, 120, 180, 240\nCosts, 80, 95, 110'}
            rows={4}
            aria-label="Paste CSV or spreadsheet data"
            className="w-full rounded-lg bg-white/[0.06] border border-white/15 p-2 text-[11px] text-white placeholder:text-white/35 outline-none focus:border-[#02C0CC] font-mono"
          />
          <div className="flex justify-end gap-1.5">
            <button type="button" onClick={() => setPasteOpen(false)} className="h-7 px-2.5 rounded-lg border border-white/10 text-[11px] text-white/65 hover:text-white">
              Cancel
            </button>
            <button type="button" onClick={applyCsvPaste} className="btn-cv h-7 px-3 text-[11px]">
              Apply data
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

const IMAGE_TINT_SWATCHES = [
  '#1F2937', '#475569', '#94A3B8', '#FFFFFF',
  '#1D4ED8', '#2563EB', '#02C0CC', '#0D9488',
  '#16A34A', '#65A30D', '#EAB308', '#F97316',
  '#DC2626', '#EC4899', '#7630D7', '#4F46E5',
]

/** Image Color / Tint popover — recolors silhouettes/graphics cleanly & tints photos */
function ImageTintPopover({ el, ids }: { el: ImageElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)
  const activeColor = el.tintColor ?? null
  const opacityPct = Math.round((el.tintOpacity ?? 1) * 100)

  const pickColor = (hex: string, commit: boolean) => {
    const patch = { tintColor: hex, tintOpacity: el.tintOpacity ?? 1 }
    if (commit) update(ids, patch)
    else updateLive(ids, patch)
  }

  return (
    <ToolbarPopover
      width={256}
      trigger={(open) => (
        <button
          className="cv-tbtn gap-1.5 !px-2.5"
          data-active={open || Boolean(activeColor)}
          data-testid="image-tint-btn"
          aria-label="Color image"
          title="Ubah warna / tint gambar"
        >
          <span
            className="h-4 w-4 rounded-full border border-white/35 shrink-0"
            style={{
              background: activeColor
                ? activeColor
                : 'conic-gradient(#FF5C8A, #F97316, #FACC15, #22C55E, #02C0CC, #7630D7, #FF5C8A)',
            }}
          />
          <span className="text-[12px] font-medium">Color</span>
        </button>
      )}
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-white/55">Image color / tint</span>
        {activeColor && (
          <button
            type="button"
            onClick={() => update(ids, { tintColor: null, tintOpacity: undefined })}
            className="flex items-center gap-1 text-[11px] text-[#02C0CC] hover:text-white transition-colors"
            title="Kembalikan warna asli"
          >
            <RotateCcw size={11} /> Reset
          </button>
        )}
      </div>

      <div className="grid grid-cols-8 gap-1.5 mb-2.5">
        {IMAGE_TINT_SWATCHES.map((hex) => {
          const selected = activeColor?.toLowerCase() === hex.toLowerCase()
          return (
            <button
              key={hex}
              type="button"
              onClick={() => pickColor(hex, true)}
              className="cv-swatch h-6 w-6"
              data-selected={selected ? 'true' : undefined}
              style={{ background: hex }}
              aria-label={`Tint ${hex}`}
              title={hex}
            />
          )
        })}
      </div>

      <div className="flex items-center gap-2 mb-3">
        <label className="relative h-7 w-7 rounded-lg overflow-hidden border border-white/20 cursor-pointer shrink-0" title="Custom color">
          <input
            type="color"
            value={activeColor ?? '#7630D7'}
            onChange={(e) => pickColor(e.target.value, false)}
            onBlur={(e) => pickColor(e.target.value, true)}
            aria-label="Custom tint color"
            className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
          />
          <span
            className="block h-full w-full"
            style={{ background: activeColor ?? 'conic-gradient(#FF5C8A,#FACC15,#22C55E,#02C0CC,#7630D7,#FF5C8A)' }}
          />
        </label>
        <input
          value={activeColor ?? ''}
          placeholder="#7630D7 (original)"
          onChange={(e) => {
            const v = e.target.value.trim()
            if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) pickColor(v, true)
          }}
          aria-label="Hex tint color"
          className="flex-1 h-7 rounded-lg bg-white/[0.06] border border-white/10 px-2 text-[11.5px] font-mono text-white placeholder:text-white/35 outline-none focus:border-[#02C0CC]"
        />
      </div>

      {activeColor && (
        <SliderRow
          label="Color strength"
          value={opacityPct}
          min={0}
          max={100}
          step={1}
          onChange={(v) => updateLive(ids, { tintOpacity: v / 100 })}
          onCommit={() => update(ids, { tintOpacity: (el.tintOpacity ?? 1) })}
          format={(v) => `${v}%`}
        />
      )}
      <p className="text-[10px] text-white/40 mt-2 leading-relaxed">
        100% mengubah warna siluet/ikon penuh; turunkan untuk efek tint halus pada foto.
      </p>
    </ToolbarPopover>
  )
}

/** Universal Replace In-Place popover — replaces selected object while keeping exact size & position */
function ReplaceElementPopover({ el }: { el: AnyElement }) {
  const replacingElementId = useEditorStore((s) => s.replacingElementId)
  const setReplacingElementId = useEditorStore((s) => s.setReplacingElementId)
  const replaceElementInPlace = useEditorStore((s) => s.replaceElementInPlace)
  const setPanel = useEditorStore((s) => s.setPanel)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const isActive = replacingElementId === el.id

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const { src, w, h } = await readImageFile(file)
      const replacement = createImageElement(src, w, h, { x: el.x, y: el.y, width: el.width, height: el.height })
      replaceElementInPlace(el.id, replacement)
    } catch {
      /* ignore invalid file */
    }
  }

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void handleFileChange(e)}
      />
      <ToolbarPopover
        width={244}
        trigger={(open) => (
          <button
            className={cn(
              'cv-tbtn gap-1.5 !px-2.5',
              isActive && '!bg-[#7630D7]/30 !text-[#E9D5FF] ring-1 ring-[#A855F7]/60'
            )}
            data-active={open || isActive}
            data-testid="replace-element-btn"
            aria-label="Replace object"
            title="Replace objek (ukuran & posisi tetap sama)"
          >
            <Replace size={13} />
            <span className="text-[12px] font-medium">Replace</span>
          </button>
        )}
      >
        {({ close }) => (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-white/55 px-1 pb-1">
              Replace object
            </div>
            <p className="text-[10.5px] text-white/45 px-1 pb-1.5 leading-snug">
              Objek baru akan dipasang dengan ukuran &amp; posisi yang sama persis.
            </p>
            <button
              type="button"
              onClick={() => {
                close()
                fileRef.current?.click()
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-white/90 hover:bg-white/[0.09] transition-colors text-left"
            >
              <Upload size={14} className="text-[#02C0CC] shrink-0" />
              <span>Upload gambar baru…</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setReplacingElementId(el.id)
                setPanel('uploads')
                close()
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-white/90 hover:bg-white/[0.09] transition-colors text-left"
            >
              <ImageIcon size={14} className="text-[#A855F7] shrink-0" />
              <span>Pilih dari Uploads</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setReplacingElementId(el.id)
                setPanel('photos')
                close()
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-white/90 hover:bg-white/[0.09] transition-colors text-left"
            >
              <ImageIcon size={14} className="text-[#38BDF8] shrink-0" />
              <span>Pilih dari Photos</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setReplacingElementId(el.id)
                setPanel('elements')
                close()
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-white/90 hover:bg-white/[0.09] transition-colors text-left"
            >
              <Shapes size={14} className="text-[#F59E0B] shrink-0" />
              <span>Pilih dari Elements / Shape</span>
            </button>
            {isActive && (
              <button
                type="button"
                onClick={() => {
                  setReplacingElementId(null)
                  close()
                }}
                className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium text-red-300 hover:bg-red-500/15 transition-colors text-left mt-1 border-t border-white/10 pt-2"
              >
                <X size={13} className="shrink-0" />
                <span>Batalkan mode Replace</span>
              </button>
            )}
          </div>
        )}
      </ToolbarPopover>
    </>
  )
}

/** Feature 9: Flip H / Flip V popover for ImageElement */
function ImageFlipPopover({ el, ids }: { el: ImageElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)
  return (
    <ToolbarPopover
      width={196}
      trigger={(open) => (
        <button
          className="cv-tbtn gap-1 !px-2"
          data-active={open || Boolean(el.flipH || el.flipV)}
          data-testid="image-flip-btn"
          aria-label="Flip image"
          title="Flip Horizontal / Vertical"
        >
          <FlipHorizontal size={14} />
          <span className="text-[11.5px] hidden lg:inline">Flip</span>
        </button>
      )}
    >
      <div className="space-y-1">
        <button
          type="button"
          onClick={() => update(ids, { flipH: !el.flipH })}
          className={cn(
            'w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium transition-colors text-left',
            el.flipH ? 'bg-[#7630D7]/25 text-white' : 'text-white/85 hover:bg-white/[0.08]'
          )}
        >
          <FlipHorizontal size={14} className="text-[#02C0CC]" /> Flip horizontal
        </button>
        <button
          type="button"
          onClick={() => update(ids, { flipV: !el.flipV })}
          className={cn(
            'w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium transition-colors text-left',
            el.flipV ? 'bg-[#7630D7]/25 text-white' : 'text-white/85 hover:bg-white/[0.08]'
          )}
        >
          <FlipVertical size={14} className="text-[#A855F7]" /> Flip vertical
        </button>
      </div>
    </ToolbarPopover>
  )
}

/** Feature 9: Border stroke + Corner Radius popover for ImageElement */
function ImageBorderRadiusPopover({ el, ids }: { el: ImageElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)
  const bw = el.borderWidth ?? 0
  const bc = el.borderColor ?? '#FFFFFF'

  return (
    <ToolbarPopover
      width={248}
      trigger={(open) => (
        <button
          className="cv-tbtn gap-1 !px-2"
          data-active={open || bw > 0 || el.radius > 0}
          data-testid="image-border-btn"
          aria-label="Image border and corners"
          title="Border & Corner Radius"
        >
          <SquareDashed size={14} />
          <span className="text-[11.5px] hidden xl:inline">Border</span>
        </button>
      )}
    >
      <div className="space-y-3">
        <SliderRow
          label="Corner rounding"
          value={Math.round(el.radius)}
          min={0}
          max={160}
          step={1}
          onChange={(v) => updateLive(ids, { radius: v })}
          onCommit={() => update(ids, { radius: el.radius })}
          format={(v) => `${v}px`}
        />
        <SliderRow
          label="Border weight"
          value={Math.round(bw)}
          min={0}
          max={24}
          step={1}
          onChange={(v) => updateLive(ids, { borderWidth: v, borderColor: el.borderColor ?? '#FFFFFF' })}
          onCommit={() => update(ids, { borderWidth: bw, borderColor: bc })}
          format={(v) => (v === 0 ? 'None' : `${v}px`)}
        />
        {bw > 0 && (
          <div className="flex items-center justify-between pt-1 border-t border-white/10">
            <span className="text-[11px] text-white/65">Border colour</span>
            <ColorMenu
              value={bc}
              onChange={(c, committed) =>
                committed ? update(ids, { borderColor: c }) : updateLive(ids, { borderColor: c })
              }
              title="Border colour"
            />
          </div>
        )}
      </div>
    </ToolbarPopover>
  )
}

const BLEND_MODES: { id: BlendMode; label: string }[] = [
  { id: 'source-over', label: 'Normal' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'screen', label: 'Screen' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'darken', label: 'Darken' },
  { id: 'lighten', label: 'Lighten' },
  { id: 'soft-light', label: 'Soft Light' },
]

/** Transparency + Layer Blend Mode popover for any element */
function TransparencyBlendPopover({ el, ids }: { el: AnyElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)
  const currentMode: BlendMode = el.blendMode ?? 'source-over'

  return (
    <ToolbarPopover
      width={248}
      trigger={(open) => (
        <button
          className="cv-tbtn"
          data-active={open || currentMode !== 'source-over'}
          aria-label="Transparency and blend mode"
          title="Transparency & Blend Mode"
        >
          <Percent size={14} />
        </button>
      )}
    >
      <div className="space-y-3">
        <SliderRow
          label="Transparency"
          value={Math.round(el.opacity * 100)}
          min={0}
          max={100}
          step={1}
          onChange={(v) => updateLive(ids, { opacity: v / 100 })}
          onCommit={() => update(ids, { opacity: el.opacity })}
          format={(v) => `${100 - v}% transparent`}
        />
        <div className="border-t border-white/[0.08] pt-2.5">
          <div className="text-[11px] font-medium text-white/65 mb-1.5">Blend mode</div>
          <div className="grid grid-cols-2 gap-1">
            {BLEND_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => update(ids, { blendMode: m.id === 'source-over' ? undefined : m.id })}
                className={cn(
                  'rounded-md border px-2 py-1 text-[10.5px] font-medium text-left transition-colors',
                  currentMode === m.id
                    ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white'
                    : 'border-white/10 text-white/65 hover:border-white/25 hover:text-white'
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </ToolbarPopover>
  )
}

/** Uniform or independent 4-corner rounding for rectangle shapes */
function CornerRadiusControl({ shape, ids }: { shape: ShapeElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)
  const maxR = Math.max(0, Math.round(Math.min(shape.width, shape.height) / 2))
  const isCustom = Array.isArray(shape.cornerRadii)
  const radii: [number, number, number, number] = shape.cornerRadii ?? [
    shape.cornerRadius,
    shape.cornerRadius,
    shape.cornerRadius,
    shape.cornerRadius,
  ]

  const setCorner = (idx: 0 | 1 | 2 | 3, val: number) => {
    const clamped = Math.max(0, Math.min(maxR, Math.round(val) || 0))
    const next: [number, number, number, number] = [...radii] as [number, number, number, number]
    next[idx] = clamped
    update(ids, { cornerRadii: next, cornerRadius: next[0] })
  }

  return (
    <div className="mt-1 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-white/60">Corner rounding</span>
        <div className="flex rounded-md border border-white/10 bg-white/[0.04] p-0.5 text-[10px]">
          <button
            type="button"
            onClick={() => update(ids, { cornerRadii: undefined, cornerRadius: radii[0] })}
            className={cn('px-1.5 py-0.5 rounded font-semibold transition-colors', !isCustom ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white')}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => update(ids, { cornerRadii: radii })}
            className={cn('px-1.5 py-0.5 rounded font-semibold transition-colors', isCustom ? 'bg-[#7630D7] text-white' : 'text-white/60 hover:text-white')}
          >
            4 corners
          </button>
        </div>
      </div>
      {!isCustom ? (
        <SliderRow
          label="Radius"
          value={shape.cornerRadius}
          min={0}
          max={maxR}
          step={1}
          onChange={(v) => updateLive(ids, { cornerRadius: v, cornerRadii: undefined })}
          onCommit={() => update(ids, { cornerRadius: shape.cornerRadius, cornerRadii: undefined })}
        />
      ) : (
        <div className="grid grid-cols-2 gap-1.5">
          {(['TL', 'TR', 'BL', 'BR'] as const).map((lbl) => {
            const idx: 0 | 1 | 2 | 3 = lbl === 'TL' ? 0 : lbl === 'TR' ? 1 : lbl === 'BR' ? 2 : 3
            return (
              <label key={lbl} className="flex items-center justify-between rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[10.5px] text-white/70">
                <span>{lbl}</span>
                <input
                  type="number"
                  min={0}
                  max={maxR}
                  value={radii[idx]}
                  onChange={(e) => setCorner(idx, parseInt(e.target.value, 10))}
                  className="w-12 bg-transparent text-right text-white font-semibold outline-none"
                  aria-label={`Corner radius ${lbl}`}
                />
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Universal Drop Shadow popover for Images, Shapes, Groups, Stickers, Frames, Tables, Charts */
function ElementShadowPopover({ el, ids }: { el: AnyElement; ids: string[] }) {
  const update = useEditorStore((s) => s.updateElements)
  const updateLive = useEditorStore((s) => s.updateElementsLive)
  const sh = el.shadow ?? { enabled: false, color: 'rgba(0,0,0,0.35)', blur: 18, offsetX: 0, offsetY: 8 }

  const patchShadow = (partial: Partial<typeof sh>, commit: boolean) => {
    const next = { ...sh, ...partial }
    if (commit) update(ids, { shadow: next })
    else updateLive(ids, { shadow: next })
  }

  return (
    <ToolbarPopover
      width={256}
      trigger={(open) => (
        <button
          className="cv-tbtn gap-1 !px-2"
          data-active={open || sh.enabled}
          data-testid="image-shadow-btn"
          aria-label="Drop shadow"
          title="Drop Shadow"
        >
          <Sparkles size={13} />
          <span className="text-[11.5px] hidden xl:inline">Shadow</span>
        </button>
      )}
    >
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11.5px] font-semibold text-white/85">Drop shadow</span>
          <button
            type="button"
            onClick={() => patchShadow({ enabled: !sh.enabled, blur: sh.blur || 18, offsetY: sh.offsetY || 8 }, true)}
            className={cn(
              'h-6 px-2.5 rounded-full text-[11px] font-semibold transition-colors',
              sh.enabled ? 'bg-[#7630D7] text-white' : 'bg-white/10 text-white/65 hover:text-white'
            )}
          >
            {sh.enabled ? 'On' : 'Off'}
          </button>
        </div>
        {sh.enabled && (
          <>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] text-white/65">Color</span>
                <input
                  type="color"
                  value={toHex6(sh.color, '#0F172A')}
                  onChange={(e) => patchShadow({ color: e.target.value }, false)}
                  onBlur={(e) => patchShadow({ color: e.target.value }, true)}
                  className="h-5 w-7 rounded border border-white/20 bg-transparent cursor-pointer"
                  aria-label="Custom shadow color"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['rgba(0,0,0,0.35)', '#0F172A', '#7630D7', '#02C0CC', '#EC4899', '#F97316'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="cv-swatch h-5 w-5"
                    style={{ background: c }}
                    onClick={() => patchShadow({ color: c }, true)}
                    data-selected={sh.color === c}
                    aria-label={`Shadow color ${c}`}
                  />
                ))}
              </div>
            </div>
            <SliderRow
              label="Blur"
              value={Math.round(sh.blur)}
              min={0}
              max={64}
              step={1}
              onChange={(v) => patchShadow({ blur: v }, false)}
              onCommit={() => patchShadow({ blur: sh.blur }, true)}
              format={(v) => `${v}px`}
            />
            <SliderRow
              label="Offset Y"
              value={Math.round(sh.offsetY)}
              min={-32}
              max={48}
              step={1}
              onChange={(v) => patchShadow({ offsetY: v }, false)}
              onCommit={() => patchShadow({ offsetY: sh.offsetY }, true)}
              format={(v) => `${v}px`}
            />
            <SliderRow
              label="Offset X"
              value={Math.round(sh.offsetX)}
              min={-32}
              max={32}
              step={1}
              onChange={(v) => patchShadow({ offsetX: v }, false)}
              onCommit={() => patchShadow({ offsetX: sh.offsetX }, true)}
              format={(v) => `${v}px`}
            />
          </>
        )}
      </div>
    </ToolbarPopover>
  )
}

/** CorelDRAW-style PowerClip popover on any ShapeElement: upload/pick image inside shape, enter PowerClip edit mode, or clear */
function PowerClipPopover({ shape }: { shape: ShapeElement }) {
  const powerClipShapeId = useEditorStore((s) => s.powerClipShapeId)
  const setPowerClipShapeId = useEditorStore((s) => s.setPowerClipShapeId)
  const setShapePowerClip = useEditorStore((s) => s.setShapePowerClip)
  const setPanel = useEditorStore((s) => s.setPanel)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const hasImg = Boolean(shape.imageFill?.src)
  const isEditing = powerClipShapeId === shape.id

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const { src, w, h } = await readImageFile(file)
      setShapePowerClip(shape.id, { src, naturalWidth: w, naturalHeight: h, offsetX: 0, offsetY: 0, scale: 1 })
      setPowerClipShapeId(shape.id)
    } catch { /* ignore */ }
  }

  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void handleUpload(e)} />
      <ToolbarPopover
        width={248}
        trigger={(open) => (
          <button
            className={cn(
              'cv-tbtn gap-1 !px-2.5',
              (hasImg || isEditing) && '!text-[#02C0CC] bg-[#02C0CC]/10'
            )}
            data-active={open || isEditing}
            data-testid="powerclip-btn"
            aria-label="PowerClip image inside shape"
            title="PowerClip (CorelDRAW) — masukkan & potong gambar sesuai bentuk shape"
          >
            <ImageIcon size={13} />
            <span className="text-[12px] hidden lg:inline">{hasImg ? 'Edit Clip' : 'PowerClip'}</span>
          </button>
        )}
      >
        {({ close }) => (
          <div className="space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-white/55 px-1 pb-0.5">
              PowerClip (Isi Gambar)
            </div>
            <p className="text-[10.5px] text-white/45 px-1 pb-1.5 leading-snug">
              Masuk ke dalam shape untuk geser &amp; zoom gambar — saat selesai otomatis terpotong presisi sesuai bentuk shape.
            </p>
            {hasImg && (
              <div className="space-y-1 pb-1">
                <button
                  type="button"
                  onClick={() => {
                    setPowerClipShapeId(isEditing ? null : shape.id)
                    close()
                  }}
                  className="w-full flex items-center gap-2 rounded-lg bg-[#7630D7]/25 hover:bg-[#7630D7]/40 px-2.5 py-2 text-[12px] font-semibold text-white transition-colors text-left"
                >
                  <ImageIcon size={14} className="text-[#02C0CC] shrink-0" />
                  <span>{isEditing ? 'Selesai edit PowerClip' : 'Masuk ke shape (Geser / Resize / Mirror)'}</span>
                </button>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      useEditorStore.getState().openCrop(shape.id)
                      close()
                    }}
                    className="flex items-center justify-center gap-1 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] py-1.5 text-[11px] font-medium text-white/90"
                    title="Crop gambar di dalam shape"
                  >
                    <Crop size={12} className="text-[#02C0CC]" /> Crop
                  </button>
                  <button
                    type="button"
                    onClick={() => setShapePowerClip(shape.id, { flipH: !shape.imageFill?.flipH })}
                    className={cn(
                      'flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition-colors',
                      shape.imageFill?.flipH ? 'bg-[#02C0CC]/25 text-[#67E8F9]' : 'bg-white/[0.07] hover:bg-white/[0.14] text-white/90'
                    )}
                    title="Mirror horizontal"
                  >
                    <FlipHorizontal size={12} /> Mirror H
                  </button>
                  <button
                    type="button"
                    onClick={() => setShapePowerClip(shape.id, { flipV: !shape.imageFill?.flipV })}
                    className={cn(
                      'flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition-colors',
                      shape.imageFill?.flipV ? 'bg-[#02C0CC]/25 text-[#67E8F9]' : 'bg-white/[0.07] hover:bg-white/[0.14] text-white/90'
                    )}
                    title="Mirror vertikal"
                  >
                    <FlipVertical size={12} /> Mirror V
                  </button>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                close()
                fileRef.current?.click()
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-white/90 hover:bg-white/[0.09] transition-colors text-left"
            >
              <Upload size={14} className="text-[#02C0CC] shrink-0" />
              <span>{hasImg ? 'Ganti gambar (Upload)…' : 'Upload gambar ke shape…'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPowerClipShapeId(shape.id)
                setPanel('uploads')
                close()
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-white/90 hover:bg-white/[0.09] transition-colors text-left"
            >
              <ImageIcon size={14} className="text-[#A855F7] shrink-0" />
              <span>Pilih dari Uploads</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPowerClipShapeId(shape.id)
                setPanel('photos')
                close()
              }}
              className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12px] font-medium text-white/90 hover:bg-white/[0.09] transition-colors text-left"
            >
              <ImageIcon size={14} className="text-[#38BDF8] shrink-0" />
              <span>Pilih dari Photos</span>
            </button>
            {hasImg && (
              <button
                type="button"
                onClick={() => {
                  setShapePowerClip(shape.id, null)
                  close()
                }}
                className="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium text-red-300 hover:bg-red-500/15 transition-colors text-left mt-1 border-t border-white/10 pt-2"
              >
                <Trash2 size={13} className="shrink-0" />
                <span>Keluarkan / Hapus gambar</span>
              </button>
            )}
          </div>
        )}
      </ToolbarPopover>
    </>
  )
}
