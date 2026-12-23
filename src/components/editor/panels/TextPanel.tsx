'use client'

import { useState } from 'react'
import { Heading1, Heading2, Type as TypeIcon, Plus, Sparkles, BookMarked, Loader2, Replace } from 'lucide-react'
import { addText, addTextStyled } from '../add-element'
import { FONT_STYLES, pageSize, TEXT_LOCKUPS, type StyledTextLockup } from '@/lib/editor-utils'
import { createGroupElement, createTextElement, type AnyElement, type TextElement } from '@/lib/types'
import { useEditorStore } from '@/store/editor-store'
import { useT } from '@/lib/i18n'
import { toast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { PanelShell } from './panel-shell'

/** Insert a multi-line typographic lockup cleanly stacked (zero overlap) and grouped in 1 Undo step. */
function insertStackedLockup(lines: StyledTextLockup['lines']) {
  const s = useEditorStore.getState()
  const curPage = s.pages[s.currentPage]
  if (s.readOnly || s.editingMode === 'viewing' || curPage?.locked) return
  const ps = pageSize(curPage, s.width, s.height)
  const boxW = Math.min(760, Math.round(ps.width * 0.72))
  const startX = Math.round((ps.width - boxW) / 2)
  const heights = lines.map((l) => Math.max(44, Math.round(l.fontSize * (l.curve ? 1.75 : 1.25))))
  const gap = 14
  const totalH = heights.reduce((a, b) => a + b, 0) + gap * Math.max(0, lines.length - 1)
  let curY = Math.round((ps.height - totalH) / 2)

  const children: AnyElement[] = lines.map((l, idx) => {
    const h = heights[idx]
    const el = createTextElement({
      x: startX,
      y: curY,
      width: boxW,
      height: h,
      text: l.text,
      fontFamily: l.fontFamily,
      fontSize: l.fontSize,
      bold: l.bold ?? false,
      italic: l.italic ?? false,
      uppercase: l.uppercase ?? false,
      letterSpacing: l.letterSpacing ?? 0,
      fill: l.fill,
      align: l.align ?? 'center',
      ...(l.effect ? { effect: l.effect } : {}),
      ...(l.effectColor ? { effectColor: l.effectColor } : {}),
      ...(l.effectBackground ? { effectBackground: l.effectBackground } : {}),
      ...(l.curve ? { curve: l.curve } : {}),
    })
    curY += h + gap
    return el
  })

  if (children.length === 1) {
    s.addElement(children[0])
    return
  }
  s.addElement(createGroupElement(children))
}

export function TextPanel() {
  const brand = useEditorStore((s) => s.brand)
  const storeReadOnly = useEditorStore((s) => s.readOnly)
  const editingMode = useEditorStore((s) => s.editingMode)
  const pages = useEditorStore((s) => s.pages)
  const currentPage = useEditorStore((s) => s.currentPage)
  const selectedIds = useEditorStore((s) => s.selectedIds)
  const updateElements = useEditorStore((s) => s.updateElements)
  const readOnly = storeReadOnly || editingMode === 'viewing' || Boolean(pages[currentPage]?.locked)
  const t = useT()
  const [lockupCat, setLockupCat] = useState<'All' | StyledTextLockup['category']>('All')
  const [magicOpen, setMagicOpen] = useState(false)
  const [magicPrompt, setMagicPrompt] = useState('')
  const [magicKind, setMagicKind] = useState<'headline' | 'tagline' | 'body' | 'social'>('headline')
  const [magicTone, setMagicTone] = useState<'bold' | 'corporate' | 'minimal' | 'elegant' | 'playful' | 'warm'>('corporate')
  const [magicBusy, setMagicBusy] = useState(false)
  const [magicOptions, setMagicOptions] = useState<string[]>([])

  const selectedTextEl = pages[currentPage]?.elements.find(
    (e): e is TextElement => selectedIds.includes(e.id) && e.type === 'text' && !e.locked
  )

  const runMagicWrite = async () => {
    const prompt = magicPrompt.trim()
    if (!prompt || magicBusy || readOnly) return
    setMagicBusy(true)
    try {
      const res = await fetch('/api/ai/write', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, kind: magicKind, tone: magicTone }),
      })
      const data = (await res.json().catch(() => ({}))) as { options?: string[]; error?: string }
      if (!res.ok || !Array.isArray(data.options) || !data.options.length) {
        throw new Error(data.error || 'AI provider belum dikonfigurasi atau gagal menghasilkan teks.')
      }
      setMagicOptions(data.options)
    } catch (err) {
      toast({
        title: 'Magic Write gagal',
        description: err instanceof Error ? err.message : 'Cek pengaturan AI di Profile/Admin.',
        variant: 'destructive',
      })
    } finally {
      setMagicBusy(false)
    }
  }

  const visibleLockups = lockupCat === 'All' ? TEXT_LOCKUPS : TEXT_LOCKUPS.filter((l) => l.category === lockupCat)

  return (
    <PanelShell title={t('Text')} subtitle={t('Click to add — style it from the toolbar above the canvas.')}>
      {/* canva signature purple pill */}
      <button
        onClick={() => addText('body')}
        disabled={readOnly}
        className="w-full h-11 rounded-full bg-[#7630D7] hover:bg-[#8B5CF6] disabled:opacity-40 text-white text-[14px] font-semibold flex items-center justify-center gap-2 transition-colors mt-1 shadow-lg shadow-[#7630D7]/25 cursor-pointer"
        aria-label={t('Add a text box')}
      >
        <Plus size={16} /> {t('Add a text box')}
      </button>

      <div className="flex gap-2 mt-2">
        <button
          disabled={readOnly}
          className={cn(
            'flex-1 h-10 rounded-xl border text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40',
            magicOpen
              ? 'border-[#02C0CC] bg-[#02C0CC]/15 text-white'
              : 'border-white/12 bg-white/[0.05] hover:bg-white/10 text-white/85'
          )}
          onClick={() => {
            setMagicOpen((v) => !v)
            if (!magicPrompt && selectedTextEl?.text) {
              setMagicPrompt(selectedTextEl.text.slice(0, 180))
            }
          }}
          aria-expanded={magicOpen}
          aria-label={t('Magic Write')}
        >
          <Sparkles size={13} className="text-[#02C0CC]" /> {t('Magic Write')}
        </button>
      </div>

      {magicOpen && (
        <div className="mt-2.5 rounded-xl border border-[#02C0CC]/35 bg-[#12141B] p-3 space-y-2.5" data-testid="magic-write-box">
          <div className="text-[11px] font-semibold text-cyan-200 flex items-center gap-1.5">
            <Sparkles size={12} /> AI Copywriter — 3 variasi siap pakai
          </div>
          <textarea
            value={magicPrompt}
            onChange={(e) => setMagicPrompt(e.target.value)}
            rows={2}
            placeholder="Topik atau teks yang ingin ditulis ulang…"
            className="w-full rounded-lg bg-black/35 border border-white/12 p-2 text-[12px] text-white placeholder:text-white/35 outline-none focus:border-[#02C0CC] resize-none"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={magicKind}
              onChange={(e) => setMagicKind(e.target.value as typeof magicKind)}
              aria-label="Copy type"
              className="h-8 rounded-lg bg-black/35 border border-white/12 px-2 text-[11px] text-white outline-none"
            >
              <option value="headline">Headline</option>
              <option value="tagline">Tagline</option>
              <option value="body">Paragraf</option>
              <option value="social">Caption Sosial</option>
            </select>
            <select
              value={magicTone}
              onChange={(e) => setMagicTone(e.target.value as typeof magicTone)}
              aria-label="Copy tone"
              className="h-8 rounded-lg bg-black/35 border border-white/12 px-2 text-[11px] text-white outline-none"
            >
              <option value="corporate">Corporate</option>
              <option value="bold">Bold</option>
              <option value="minimal">Minimal</option>
              <option value="elegant">Elegant</option>
              <option value="playful">Playful</option>
              <option value="warm">Warm</option>
            </select>
          </div>
          <button
            type="button"
            disabled={magicBusy || !magicPrompt.trim() || readOnly}
            onClick={() => void runMagicWrite()}
            className="w-full h-8 rounded-lg bg-gradient-to-r from-[#7630D7] to-[#02C0CC] hover:brightness-110 text-white text-[11.5px] font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            {magicBusy ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
            {magicBusy ? 'Menulis variasi…' : 'Generate 3 Variasi'}
          </button>
          {magicOptions.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {magicOptions.map((opt, idx) => (
                <div key={idx} className="rounded-lg border border-white/10 bg-white/[0.04] p-2 space-y-1.5">
                  <p className="text-[11.5px] text-white/90 leading-snug">{opt}</p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() =>
                        addTextStyled({
                          text: opt,
                          fontSize: magicKind === 'headline' ? 42 : magicKind === 'tagline' ? 28 : 20,
                          fontFamily: magicKind === 'headline' ? brand.headingFont : brand.bodyFont,
                          bold: magicKind === 'headline',
                          width: 720,
                        })
                      }
                      className="flex-1 h-6 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold text-white cursor-pointer"
                    >
                      + Tambah ke Kanvas
                    </button>
                    {selectedTextEl && (
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => {
                          updateElements([selectedTextEl.id], { text: opt, spans: null })
                          toast({ title: 'Teks terpilih diganti' })
                        }}
                        className="h-6 px-2 rounded bg-[#02C0CC]/20 hover:bg-[#02C0CC]/35 text-[10px] font-semibold text-cyan-200 flex items-center gap-1 cursor-pointer"
                        title="Ganti teks elemen yang sedang dipilih"
                      >
                        <Replace size={10} /> Ganti
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2 mt-4">
        <button
          disabled={readOnly}
          onClick={() => addText('heading')}
          className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3.5 hover:border-[#7630D7] hover:bg-[#7630D7]/10 disabled:opacity-40 transition-all flex items-center gap-3 cursor-pointer"
          aria-label={t('Add a heading')}
        >
          <Heading1 size={20} className="text-white/50" />
          <span style={{ fontFamily: 'Montserrat', fontWeight: 800, fontSize: 24 }} className="leading-none text-white">{t('Add a heading')}</span>
        </button>
        <button
          disabled={readOnly}
          onClick={() => addText('subheading')}
          className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3.5 hover:border-[#7630D7] hover:bg-[#7630D7]/10 disabled:opacity-40 transition-all flex items-center gap-3 cursor-pointer"
          aria-label={t('Add a subheading')}
        >
          <Heading2 size={18} className="text-white/50" />
          <span style={{ fontFamily: 'Poppins', fontWeight: 700, fontSize: 18 }} className="leading-none text-white">{t('Add a subheading')}</span>
        </button>
        <button
          disabled={readOnly}
          onClick={() => addText('body')}
          className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3.5 hover:border-[#7630D7] hover:bg-[#7630D7]/10 disabled:opacity-40 transition-all flex items-center gap-3 cursor-pointer"
          aria-label={t('Add body text')}
        >
          <TypeIcon size={16} className="text-white/50" />
          <span style={{ fontFamily: 'Poppins', fontSize: 14 }} className="leading-none text-white/90">{t('Add a little bit of body text')}</span>
        </button>
      </div>

      {/* Canva-style Styled Text Lockups (18 grouped visual compositions) */}
      <div className="mt-5 flex items-center justify-between">
        <h4 className="text-xs font-semibold text-white/50 uppercase tracking-wide">Styled text lockups</h4>
        <span className="text-[10px] text-white/35">{visibleLockups.length} styles</span>
      </div>
      <div className="mt-2 flex gap-1 overflow-x-auto cv-tabscroll">
        {(['All', 'Promo', 'Editorial', 'Social', 'Business'] as const).map((c) => (
          <button
            key={c}
            onClick={() => setLockupCat(c)}
            className={cn(
              'shrink-0 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold border transition-colors cursor-pointer',
              lockupCat === c ? 'bg-[#7630D7] text-white border-transparent' : 'border-white/12 text-white/55 hover:text-white'
            )}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
        {visibleLockups.map((lockup) => {
          const hero = lockup.lines[0]
          const sub = lockup.lines[1]
          return (
            <button
              key={lockup.id}
              disabled={readOnly}
              onClick={() => insertStackedLockup(lockup.lines)}
              className="group rounded-xl border border-white/10 overflow-hidden text-left hover:border-[#7630D7] transition-all cursor-pointer disabled:opacity-40"
              aria-label={`Add ${lockup.name} text lockup`}
            >
              <div
                className="h-[82px] px-2.5 py-2 flex flex-col justify-center items-center text-center overflow-hidden"
                style={{ background: lockup.previewBg }}
              >
                <div
                  className="w-full truncate leading-tight"
                  style={{
                    fontFamily: hero.fontFamily,
                    fontWeight: hero.bold ? 800 : 500,
                    fontStyle: hero.italic ? 'italic' : 'normal',
                    fontSize: hero.fontSize > 85 ? 19 : 16,
                    color: hero.effect === 'hollow' ? 'transparent' : hero.fill,
                    WebkitTextStroke: hero.effect === 'hollow' || hero.effect === 'outline' ? `1px ${hero.effectColor ?? hero.fill}` : undefined,
                    textShadow: hero.effect === 'neon' ? `0 0 8px ${hero.effectColor ?? hero.fill}` : hero.effect === 'shadow' ? '1px 2px 3px rgba(0,0,0,0.65)' : undefined,
                    background: hero.effect === 'background' ? hero.effectBackground : undefined,
                    borderRadius: hero.effect === 'background' ? 4 : undefined,
                    padding: hero.effect === 'background' ? '1px 5px' : undefined,
                  }}
                >
                  {hero.text}
                </div>
                {sub && (
                  <div
                    className="w-full truncate mt-1 text-[9.5px]"
                    style={{
                      fontFamily: sub.fontFamily,
                      fontWeight: sub.bold ? 700 : 400,
                      color: sub.fill,
                      background: sub.effect === 'background' ? sub.effectBackground : undefined,
                      borderRadius: sub.effect === 'background' ? 4 : undefined,
                      padding: sub.effect === 'background' ? '1px 4px' : undefined,
                    }}
                  >
                    {sub.text}
                  </div>
                )}
              </div>
              <div className="px-2 py-1 bg-[#16181D] text-[10px] font-medium text-white/65 group-hover:text-white truncate">
                {lockup.name}
              </div>
            </button>
          )
        })}
      </div>

      <h4 className="mt-6 mb-2.5 text-xs font-semibold text-white/50 uppercase tracking-wide">{t('Font combinations')}</h4>
      <div className="grid grid-cols-2 gap-2.5">
        {FONT_STYLES.map((style) => (
          <button
            key={style.id}
            disabled={readOnly}
            onClick={() =>
              insertStackedLockup([
                {
                  text: style.name.replace(/&/g, 'and'),
                  fontFamily: style.heading.family,
                  bold: style.heading.weight >= 700,
                  fontSize: style.heading.size,
                  fill: '#0F172A',
                  align: 'left',
                },
                {
                  text: 'Pair it with a clean, readable body font.',
                  fontFamily: style.body.family,
                  bold: false,
                  fontSize: style.body.size,
                  fill: '#475569',
                  align: 'left',
                },
              ])
            }
            className="rounded-xl border border-white/10 bg-white/[0.03] p-3 hover:border-[#7630D7] hover:bg-[#7630D7]/10 disabled:opacity-40 transition-all text-left cursor-pointer"
            aria-label={t('Add {name} font pairing', { name: style.name })}
          >
            <div
              style={{ fontFamily: style.heading.family, fontWeight: style.heading.weight, fontSize: 19, lineHeight: 1.15 }}
              className="truncate text-white"
            >
              {style.name.split(' ')[0]}
            </div>
            <div
              style={{ fontFamily: style.body.family, fontWeight: style.body.weight, fontSize: 12, lineHeight: 1.4 }}
              className="mt-1 text-white/55 truncate"
            >
              {t('Body text sample')}
            </div>
          </button>
        ))}
      </div>

      {/* brand kit section — canva-style */}
      <div className="mt-6 rounded-xl border border-white/10 overflow-hidden">
        <div className="flex items-center gap-1.5 px-3 py-2.5 bg-white/[0.04]">
          <BookMarked size={13} className="text-white/60" />
          <span className="text-[11px] font-bold uppercase tracking-wide text-white/70">{t('Brand Kit')}</span>
        </div>
        <div className="p-3 flex items-center gap-3">
          <span
            className="text-white truncate"
            style={{ fontFamily: brand.headingFont, fontWeight: 800, fontSize: 18 }}
          >
            {brand.headingFont}
          </span>
          <span className="text-white/40 text-[11px]">{t('+ body font')}</span>
          <button
            disabled={readOnly}
            className="ml-auto h-8 px-3 rounded-lg bg-white/10 hover:bg-[#7630D7] disabled:opacity-40 text-[11px] font-semibold text-white transition-colors shrink-0 cursor-pointer"
            onClick={() =>
              insertStackedLockup([
                { text: 'Brand heading sample', fontFamily: brand.headingFont, bold: true, fontSize: 64, fill: brand.colors[0] || '#0F172A', align: 'left' },
                { text: 'And its matching brand body font.', fontFamily: brand.bodyFont, fontSize: 26, fill: '#475569', align: 'left' },
              ])
            }
            aria-label={t('Add brand font pair')}
          >
            {t('Use')}
          </button>
        </div>
      </div>
    </PanelShell>
  )
}
