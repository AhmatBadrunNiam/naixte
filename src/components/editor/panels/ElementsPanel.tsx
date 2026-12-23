'use client'

import { useMemo, useState } from 'react'
import { Square, Circle, Triangle, Star, Search, Hexagon, Frame, MapPin, Link2, X } from 'lucide-react'
import { Youtube } from '@/components/icons/BrandIcons'
import { GRAPHICS, STICKER_GROUPS } from '@/lib/editor-utils'
import { EMOJI_STICKERS, STICKER_PACKS, VECTOR_STICKER_COUNT } from '@/lib/stickers'
import { polygonPoints, starPointsEx, ptsToSvg } from '@/lib/shapes'
import { addChart, addEmbed, addFrame, addGraphic, addLine, addPhotoGrid, addPolygon, addShape, addStarVariant, addSticker, addPackSticker, addTable, PHOTO_GRID_PRESETS, type TableStyle } from '../add-element'
import { useEditorStore } from '@/store/editor-store'
import { cn } from '@/lib/utils'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FRAME_SHAPE_LABELS, type ChartKind, type FrameShape } from '@/lib/types'
import { frameClipPathD } from '@/lib/v06-geometry'

function GraphicIcon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 100 100" className="h-7 w-7" fill="currentColor" aria-hidden="true">
      <path d={path} fillRule="evenodd" />
    </svg>
  )
}

/** v0.22: one hero sticker per pack for the Elements-panel teaser row */
const FEATURED_STICKERS = STICKER_PACKS.map((p) => {
  const s = p.stickers[0]
  return { ...s, packName: p.name }
}).filter((s) => !!s.svg)

/** v0.18 (Wave 3): native polygon / star tiles — the SAME geometry the
 *  canvas and the SVG exporter draw (lib/shapes.ts), so the palette
 *  preview is always honest. */
function PolygonMini({ sides }: { sides: number }) {
  return (
    <svg viewBox="0 0 100 100" className="h-[26px] w-[26px]" aria-hidden="true">
      <polygon points={ptsToSvg(polygonPoints(sides))} fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth={5} />
    </svg>
  )
}

function StarMini({ points, ratio }: { points: number; ratio: number }) {
  return (
    <svg viewBox="0 0 100 100" className="h-[26px] w-[26px]" aria-hidden="true">
      <polygon points={ptsToSvg(starPointsEx(points, ratio))} fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth={5} />
    </svg>
  )
}

const BASIC_SHAPES = [
  { id: 'rect', label: 'Square', icon: Square },
  { id: 'rounded', label: 'Rounded', icon: null },
  { id: 'ellipse', label: 'Circle', icon: Circle },
  { id: 'triangle', label: 'Triangle', icon: Triangle },
  { id: 'star', label: 'Star', icon: Star },
] as const

const POLY_TILES: { label: string; sides: number }[] = [
  { label: 'Pentagon', sides: 5 },
  { label: 'Hexagon', sides: 6 },
  { label: 'Heptagon', sides: 7 },
  { label: 'Octagon', sides: 8 },
  { label: 'Nonagon', sides: 9 },
  { label: 'Decagon', sides: 10 },
]

/** v0.18 (Wave 3): star variants — parametric, editable post-insert */
const STAR_TILES: { label: string; points: number; ratio?: number }[] = [
  { label: '6-point', points: 6 },
  { label: '8-point', points: 8 },
  { label: '12-point', points: 12, ratio: 0.72 },
  { label: '16-point burst', points: 16, ratio: 0.8 },
  { label: 'Thin spike', points: 5, ratio: 0.3 },
  { label: 'Soft star', points: 5, ratio: 0.75 },
]

const GRAPHIC_GROUPS: { name: string; ids: string[] }[] = [
  { name: 'Decorative', ids: ['star', 'heart', 'blob', 'cloud', 'moon', 'sparkle', 'wave'] },
  { name: 'Badges & labels', ids: ['badge', 'banner', 'ribbon', 'frame', 'speech'] },
  { name: 'Icons', ids: ['bolt', 'check-circle', 'arrow'] },
]

const TABLE_STYLES: { id: TableStyle; label: string; swatch: React.CSSProperties }[] = [
  { id: 'classic', label: 'Classic', swatch: { background: '#FFFFFF', border: '1px solid #E0E1E6' } },
  { id: 'minimal', label: 'Minimal', swatch: { background: '#FFFFFF', borderTop: '2px solid #7630D7' } },
  { id: 'bold', label: 'Bold', swatch: { background: '#F6F2FC', border: '2px solid #7630D7' } },
  { id: 'soft', label: 'Soft', swatch: { background: '#F2FBFC', border: '1px solid #02C0CC' } },
]

/** v0.11.3: category strip config — one source of truth so every tab shares metrics. */
const CATEGORY_TABS = [
  { value: 'shapes', label: 'Shapes' },
  { value: 'lines', label: 'Lines' },
  { value: 'graphics', label: 'Graphics' },
  { value: 'stickers', label: 'Stickers' },
  { value: 'charts', label: 'Charts' },
  { value: 'tables', label: 'Tables' },
  { value: 'frames', label: 'Frames' },
  { value: 'grids', label: 'Grids' },
  { value: 'embeds', label: 'Embeds' },
] as const

/** v0.14 (D7): chart tiles — small pure-SVG minis (decorative, not live). */
const CHART_TILES: { kind: ChartKind; label: string; mini: React.ReactNode }[] = [
  {
    kind: 'bar',
    label: 'Bar',
    mini: (
      <svg viewBox="0 0 56 40" className="h-10 w-14" aria-hidden="true">
        <rect x="4" y="14" width="8" height="22" rx="2" fill="#7630D7" />
        <rect x="16" y="8" width="8" height="28" rx="2" fill="#02C0CC" />
        <rect x="28" y="18" width="8" height="18" rx="2" fill="#FF5C8A" />
        <rect x="40" y="4" width="8" height="32" rx="2" fill="#FFD166" />
      </svg>
    ),
  },
  {
    kind: 'line',
    label: 'Line',
    mini: (
      <svg viewBox="0 0 56 40" className="h-10 w-14" aria-hidden="true">
        <polyline points="4,30 18,22 30,26 44,10 52,14" fill="none" stroke="#7630D7" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="4" cy="30" r="3" fill="#7630D7" />
        <circle cx="18" cy="22" r="3" fill="#7630D7" />
        <circle cx="30" cy="26" r="3" fill="#7630D7" />
        <circle cx="44" cy="10" r="3" fill="#7630D7" />
        <circle cx="52" cy="14" r="3" fill="#7630D7" />
      </svg>
    ),
  },
  {
    kind: 'donut',
    label: 'Donut',
    mini: (
      <svg viewBox="0 0 56 40" className="h-10 w-14" aria-hidden="true">
        <circle cx="28" cy="20" r="14" fill="none" stroke="#7630D7" strokeWidth="8" strokeDasharray="44 88" transform="rotate(-90 28 20)" />
        <circle cx="28" cy="20" r="14" fill="none" stroke="#02C0CC" strokeWidth="8" strokeDasharray="30 88" strokeDashoffset="-44" transform="rotate(-90 28 20)" />
        <circle cx="28" cy="20" r="14" fill="none" stroke="#FFD166" strokeWidth="8" strokeDasharray="14 88" strokeDashoffset="-74" transform="rotate(-90 28 20)" />
      </svg>
    ),
  },
  {
    kind: 'scatter',
    label: 'Scatter',
    mini: (
      <svg viewBox="0 0 56 40" className="h-10 w-14" aria-hidden="true">
        <circle cx="8" cy="32" r="3" fill="#02C0CC" />
        <circle cx="16" cy="24" r="3" fill="#02C0CC" />
        <circle cx="22" cy="30" r="3" fill="#02C0CC" />
        <circle cx="30" cy="16" r="3" fill="#02C0CC" />
        <circle cx="38" cy="22" r="3" fill="#02C0CC" />
        <circle cx="46" cy="8" r="3" fill="#02C0CC" />
        <circle cx="50" cy="18" r="3" fill="#02C0CC" />
      </svg>
    ),
  },
]

/** One shared class ⇒ identical height, padding, type size and states on every tab.
 *  text-white/65 on the white@5% bar = 7.38:1 (WCAG AA, was ~1.3:1 via text-foreground). */
const CATEGORY_TAB_CLS =
  'h-7 flex-none whitespace-nowrap rounded-md px-3 text-xs text-white/65 hover:text-white/90 transition-colors data-[state=active]:bg-[#7630D7] data-[state=active]:text-white'

export function ElementsPanel() {
  const [tab, setTab] = useState('shapes')
  const [query, setQuery] = useState('')
  const [gridGap, setGridGap] = useState(16)
  const [gridRadius, setGridRadius] = useState(12)

  const filteredGraphics = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return null
    return GRAPHICS.filter((g) => g.name.toLowerCase().includes(q))
  }, [query])

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return null
    const items: Array<{ id: string; label: string; category: string; insert: () => void }> = []
    for (const s of BASIC_SHAPES) {
      if (s.label.toLowerCase().includes(q) || s.id.includes(q) || 'shape'.includes(q)) {
        items.push({ id: `shape-${s.id}`, label: s.label, category: 'Shapes', insert: () => addShape(s.id as 'rect') })
      }
    }
    for (const p of POLY_TILES) {
      if (p.label.toLowerCase().includes(q) || 'polygon'.includes(q)) {
        items.push({ id: `poly-${p.sides}`, label: p.label, category: 'Shapes', insert: () => addPolygon(p.sides) })
      }
    }
    for (const st of STAR_TILES) {
      if (st.label.toLowerCase().includes(q) || 'star'.includes(q)) {
        items.push({ id: `star-${st.label}`, label: st.label, category: 'Shapes', insert: () => addStarVariant(st.points, st.ratio) })
      }
    }
    const lineOpts = [
      { id: 'solid', label: 'Solid line' },
      { id: 'arrow', label: 'Arrow connector' },
      { id: 'dashed', label: 'Dashed line' },
      { id: 'dotted', label: 'Dotted line' },
    ] as const
    for (const l of lineOpts) {
      if (l.label.toLowerCase().includes(q) || 'line'.includes(q) || 'connector'.includes(q)) {
        items.push({ id: `line-${l.id}`, label: l.label, category: 'Lines', insert: () => addLine(l.id) })
      }
    }
    for (const g of GRAPHICS) {
      if (g.name.toLowerCase().includes(q) || 'graphic'.includes(q) || 'icon'.includes(q)) {
        items.push({ id: `gfx-${g.id}`, label: g.name, category: 'Graphics', insert: () => addGraphic(g.id) })
      }
    }
    for (const c of CHART_TILES) {
      if (c.label.toLowerCase().includes(q) || 'chart'.includes(q) || 'graph'.includes(q)) {
        items.push({ id: `chart-${c.kind}`, label: `${c.label} chart`, category: 'Charts', insert: () => addChart(c.kind) })
      }
    }
    for (const tb of TABLE_STYLES) {
      if (tb.label.toLowerCase().includes(q) || 'table'.includes(q)) {
        items.push({ id: `table-${tb.id}`, label: `${tb.label} table`, category: 'Tables', insert: () => addTable(tb.id) })
      }
    }
    for (const [shape, label] of Object.entries(FRAME_SHAPE_LABELS) as [FrameShape, string][]) {
      if (label.toLowerCase().includes(q) || 'frame'.includes(q)) {
        items.push({ id: `frame-${shape}`, label: `${label} frame`, category: 'Frames', insert: () => addFrame(shape) })
      }
    }
    for (const gr of PHOTO_GRID_PRESETS) {
      if (gr.label.toLowerCase().includes(q) || 'grid'.includes(q) || 'collage'.includes(q)) {
        items.push({ id: `grid-${gr.id}`, label: `${gr.label} grid`, category: 'Grids', insert: () => addPhotoGrid(gr.id, { gap: gridGap, radius: gridRadius }) })
      }
    }
    return items
  }, [query, gridGap, gridRadius])

  const searchPlaceholder = 'Search shapes, charts, tables, frames…'

  return (
    <Tabs value={tab} onValueChange={setTab} className="flex flex-col h-full bg-[#16181D] text-[#EDEEF2]">
      <div className="px-4 pt-4 pb-3 border-b border-white/[0.07] shrink-0">
        <h3 className="font-bold text-sm">Elements</h3>
        <div className="flex items-center gap-2 h-9 rounded-lg bg-white/[0.06] border border-white/10 px-2.5 mt-2.5">
          <Search size={13} className="text-white/40 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="bg-transparent outline-none text-[12px] text-white w-full placeholder:text-white/35"
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-white/45 hover:text-white cursor-pointer"
              aria-label="Clear element search"
            >
              <X size={13} />
            </button>
          )}
        </div>
        {!searchResults && (
          <TabsList
            aria-label="Element categories"
            className="cv-tabscroll mt-3 flex h-9 w-full items-center justify-start gap-1 overflow-x-auto rounded-lg bg-white/[0.05] p-1"
          >
            {CATEGORY_TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className={CATEGORY_TAB_CLS}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        )}
      </div>

      {searchResults && (
        <div className="flex-1 overflow-y-auto cv-scroll-dark p-4 space-y-3" data-testid="elements-unified-search">
          <div className="text-[11px] text-white/50">
            {searchResults.length} hasil untuk &ldquo;{query.trim()}&rdquo;
          </div>
          {searchResults.length === 0 ? (
            <div className="text-center text-xs text-white/40 py-8">
              Tidak ditemukan elemen yang cocok.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {searchResults.slice(0, 40).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.insert}
                  className="rounded-xl border border-white/10 bg-white/[0.04] hover:border-[#7630D7] hover:bg-[#7630D7]/15 p-2.5 text-left transition-colors cursor-pointer"
                >
                  <div className="text-[12px] font-semibold text-white truncate">{item.label}</div>
                  <div className="text-[10px] text-white/45 mt-0.5">{item.category}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {!searchResults && (<>

      <TabsContent value="shapes" className="flex-1 overflow-y-auto cv-scroll-dark p-4 mt-0">
        <SectionTitle>Basic shapes</SectionTitle>
        <div className="grid grid-cols-3 gap-2 mb-4">
          {BASIC_SHAPES.map((s) => (
            <ShapeTile key={s.id} label={s.label} onClick={() => addShape(s.id as 'rect')}>
              {s.icon ? <s.icon size={26} strokeWidth={1.6} className="text-white/80" /> : <span className="h-[22px] w-[22px] rounded-md border-2 border-white/80" aria-hidden="true" />}
            </ShapeTile>
          ))}
        </div>
        <SectionTitle>Polygons</SectionTitle>
        <div className="grid grid-cols-3 gap-2 mb-4">
          {POLY_TILES.map((s) => (
            <ShapeTile key={s.label} label={s.label} onClick={() => addPolygon(s.sides)}>
              <PolygonMini sides={s.sides} />
            </ShapeTile>
          ))}
        </div>
        <SectionTitle>Stars</SectionTitle>
        <div className="grid grid-cols-3 gap-2">
          {STAR_TILES.map((s) => (
            <ShapeTile key={s.label} label={s.label} onClick={() => addStarVariant(s.points, s.ratio)}>
              <StarMini points={s.points} ratio={s.ratio ?? 0.55} />
            </ShapeTile>
          ))}
        </div>
      </TabsContent>

      <TabsContent value="lines" className="flex-1 overflow-y-auto cv-scroll-dark p-4 mt-0">
        <SectionTitle>Lines & Smart Connectors</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {[
            { id: 'solid', label: 'Line', svg: <line x1="6" y1="20" x2="50" y2="20" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /> },
            { id: 'dashed', label: 'Dashed', svg: <line x1="6" y1="20" x2="50" y2="20" stroke="currentColor" strokeWidth="3" strokeDasharray="6 5" strokeLinecap="round" /> },
            { id: 'dotted', label: 'Dotted', svg: <line x1="6" y1="20" x2="50" y2="20" stroke="currentColor" strokeWidth="3" strokeDasharray="1 6" strokeLinecap="round" /> },
            { id: 'arrow', label: 'Arrow', svg: <><line x1="6" y1="20" x2="46" y2="20" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /><polygon points="52,20 40,13 43,20 40,27" fill="currentColor" /></> },
            { id: 'arrowBoth', label: 'Two-way', svg: <><line x1="12" y1="20" x2="44" y2="20" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /><polygon points="4,20 15,13 12,20 15,27" fill="currentColor" /><polygon points="52,20 41,13 44,20 41,27" fill="currentColor" /></> },
            { id: 'elbowArrow', label: 'Elbow Arrow', svg: <><polyline points="6,10 28,10 28,30 46,30" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /><polygon points="52,30 41,24 44,30 41,36" fill="currentColor" /></> },
            { id: 'curvedArrow', label: 'Curved Arrow', svg: <><path d="M 6 28 Q 28 4 46 26" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /><polygon points="51,30 40,26 45,24 46,18" fill="currentColor" /></> },
          ].map((l) => (
            <button
              key={l.id}
              onClick={() => addLine(l.id as 'solid')}
              className="flex flex-col items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-white/80 hover:border-[#7630D7] hover:bg-[#7630D7]/10 transition-all"
              aria-label={`Add ${l.label}`}
            >
              <svg viewBox="0 0 56 40" className="h-8 w-12" aria-hidden="true">
                {l.svg}
              </svg>
              <span className="text-[11px] text-white/60">{l.label}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-white/40">
          Drag either end handle to snap onto any shape. Drag the teal midpoint to bend elbow or curved connectors.
        </p>
      </TabsContent>

      <TabsContent value="graphics" className="flex-1 overflow-y-auto cv-scroll-dark p-4 mt-0">
        {filteredGraphics ? (
          <>
            <SectionTitle>{filteredGraphics.length ? `Results for “${query}”` : `No results for “${query}”`}</SectionTitle>
            <div className="grid grid-cols-3 gap-2">
              {filteredGraphics.map((g) => (
                <GraphicTile key={g.id} g={g} />
              ))}
            </div>
          </>
        ) : (
          GRAPHIC_GROUPS.map((group) => (
            <div key={group.name} className="mb-4">
              <SectionTitle>{group.name}</SectionTitle>
              <div className="grid grid-cols-3 gap-2">
                {group.ids
                  .map((id) => GRAPHICS.find((g) => g.id === id))
                  .filter((g): g is NonNullable<typeof g> => !!g)
                  .map((g) => (
                    <GraphicTile key={g.id} g={g} />
                  ))}
              </div>
            </div>
          ))
        )}
      </TabsContent>

      <TabsContent value="stickers" className="flex-1 overflow-y-auto cv-scroll-dark p-4 mt-0">
        {/* v0.22: the vector pack library — featured row + full-library launcher */}
        <h4 className="text-xs font-semibold text-white/50 mb-2">Sticker packs</h4>
        <div className="grid grid-cols-4 gap-1.5 mb-3">
          {FEATURED_STICKERS.map((s) => (
            <button
              key={s.id}
              onClick={() => addPackSticker(s)}
              className="aspect-square rounded-xl bg-white/[0.04] hover:bg-[#7630D7]/25 border border-white/10 hover:border-[#7630D7] hover:scale-105 transition-all flex items-center justify-center p-1"
              aria-label={`Add sticker ${s.name}`}
              title={`${s.name} — from the ${s.packName} pack`}
            >
              <span
                className="w-full h-full flex items-center justify-center [&>svg]:max-w-full [&>svg]:max-h-full"
                dangerouslySetInnerHTML={{ __html: s.svg }}
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
        <button
          onClick={() => useEditorStore.getState().setPanel('apps')}
          className="w-full mb-5 h-9 rounded-lg border border-[#7630D7]/50 text-[12px] font-semibold text-white/85 hover:bg-[#7630D7]/25 transition-colors"
        >
          Browse all {VECTOR_STICKER_COUNT + EMOJI_STICKERS.length} stickers in apps →
        </button>

        {STICKER_GROUPS.map((group) => (
          <div key={group.name} className="mb-5">
            <h4 className="text-xs font-semibold text-white/50 mb-2">{group.name}</h4>
            <div className="grid grid-cols-6 gap-1">
              {group.emojis.map((e) => (
                <button
                  key={e}
                  onClick={() => addSticker(e)}
                  className="h-9 w-9 rounded-lg text-xl leading-none flex items-center justify-center hover:bg-[#7630D7]/25 hover:scale-110 transition-all"
                  aria-label={`Add sticker ${e}`}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
        ))}
      </TabsContent>

      {/* v0.14 (D7): data-bound charts */}
      <TabsContent value="charts" className="flex-1 overflow-y-auto cv-scroll-dark p-4 mt-0">
        <p className="text-[11px] text-white/45 leading-relaxed mb-3">
          Charts are data-bound elements — select one on the canvas and use <span className="text-white/70">Edit data</span> in the toolbar to change labels, values, colours and kind.
        </p>
        <SectionTitle>Types</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {CHART_TILES.map((t) => (
            <button
              key={t.kind}
              onClick={() => addChart(t.kind)}
              className="flex flex-col items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 h-[92px] hover:border-[#7630D7] hover:bg-[#7630D7]/10 transition-all"
              aria-label={`Add ${t.label} chart`}
            >
              {t.mini}
              <span className="text-[11px] text-white/55">{t.label}</span>
            </button>
          ))}
        </div>
      </TabsContent>

      {/* v0.6: native tables */}
      <TabsContent value="tables" className="flex-1 overflow-y-auto cv-scroll-dark p-4 mt-0">
        <p className="text-[11px] text-white/45 leading-relaxed mb-3">
          Tables are native elements — click a cell on the canvas to edit it. Add or remove rows &amp; columns from the toolbar.
        </p>
        <SectionTitle>Styles</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {TABLE_STYLES.map((t) => (
            <button
              key={t.id}
              onClick={() => addTable(t.id)}
              className="flex flex-col items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 h-[92px] hover:border-[#7630D7] hover:bg-[#7630D7]/10 transition-all"
              aria-label={`Add ${t.label} table`}
            >
              <span className="w-14 h-10 rounded-md grid grid-cols-3 grid-rows-2 gap-px overflow-hidden" style={t.swatch} aria-hidden="true">
                {Array.from({ length: 6 }, (_, i) => (
                  <span key={i} className={cn('bg-current opacity-10', i < 3 && 'opacity-40')} />
                ))}
              </span>
              <span className="text-[11px] text-white/55">{t.label}</span>
            </button>
          ))}
        </div>
      </TabsContent>

      {/* v0.6+: 15 Canva-style drop-to-fill photo frames */}
      <TabsContent value="frames" className="flex-1 overflow-y-auto cv-scroll-dark p-4 mt-0 space-y-4">
        <p className="text-[11px] text-white/45 leading-relaxed">
          Drop an upload or photo onto any frame to clip it inside the shape. Adjust focal zoom and border from the toolbar.
        </p>
        {(
          [
            { title: 'Basic', shapes: ['rect', 'circle', 'ellipse', 'squircle', 'arch'] as FrameShape[] },
            { title: 'Organic & Badges', shapes: ['triangle', 'hexagon', 'diamond', 'star', 'heart', 'blob'] as FrameShape[] },
            { title: 'Devices & Editorial', shapes: ['polaroid', 'phone', 'laptop', 'browser'] as FrameShape[] },
          ] as const
        ).map((grp) => (
          <div key={grp.title}>
            <SectionTitle>{grp.title}</SectionTitle>
            <div className="grid grid-cols-3 gap-2">
              {grp.shapes.map((fs) => (
                <ShapeTile key={fs} label={FRAME_SHAPE_LABELS[fs]} onClick={() => addFrame(fs)}>
                  <FrameIconFor shape={fs} />
                </ShapeTile>
              ))}
            </div>
          </div>
        ))}
      </TabsContent>

      {/* Photo collage grids — multi-slot drop-to-fill FrameElement layouts */}
      <TabsContent value="grids" className="flex-1 overflow-y-auto cv-scroll-dark p-4 mt-0 space-y-4">
        <p className="text-[11px] text-white/55 leading-relaxed">
          Insert a collage layout of drop-to-fill photo frames. Adjust spacing and corner rounding before clicking any layout.
        </p>
        <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <label className="block">
            <div className="flex items-center justify-between text-[11px] text-white/70 mb-1">
              <span>Grid spacing</span>
              <span className="font-semibold text-white">{gridGap}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={48}
              step={2}
              value={gridGap}
              onChange={(e) => setGridGap(parseInt(e.target.value, 10))}
              className="w-full accent-[#7630D7]"
              aria-label="Grid spacing"
            />
          </label>
          <label className="block">
            <div className="flex items-center justify-between text-[11px] text-white/70 mb-1">
              <span>Corner rounding</span>
              <span className="font-semibold text-white">{gridRadius}px</span>
            </div>
            <input
              type="range"
              min={0}
              max={48}
              step={2}
              value={gridRadius}
              onChange={(e) => setGridRadius(parseInt(e.target.value, 10))}
              className="w-full accent-[#02C0CC]"
              aria-label="Grid corner rounding"
            />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {PHOTO_GRID_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => addPhotoGrid(preset.id, { gap: gridGap, radius: gridRadius })}
              className="flex flex-col items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 hover:border-[#7630D7] hover:bg-[#7630D7]/10 transition-all cursor-pointer"
              aria-label={`Add ${preset.label} photo grid`}
            >
              <svg viewBox="0 0 100 68" className="w-full h-14" aria-hidden="true">
                {preset.cells.map(([cx, cy, cw, ch], idx) => (
                  <rect
                    key={idx}
                    x={cx * 96 + 2 + (cx > 0 ? 1.5 : 0)}
                    y={cy * 64 + 2 + (cy > 0 ? 1.5 : 0)}
                    width={Math.max(4, cw * 96 - (cx > 0 ? 1.5 : 0) - (cx + cw < 0.999 ? 1.5 : 0))}
                    height={Math.max(4, ch * 64 - (cy > 0 ? 1.5 : 0) - (cy + ch < 0.999 ? 1.5 : 0))}
                    rx={Math.min(6, gridRadius / 4)}
                    fill="rgba(2, 192, 204, 0.22)"
                    stroke="rgba(255, 255, 255, 0.45)"
                    strokeWidth="1.2"
                  />
                ))}
              </svg>
              <span className="text-[11px] text-white/75 font-medium">{preset.label}</span>
            </button>
          ))}
        </div>
      </TabsContent>

      {/* v0.6: embed link cards */}
      <TabsContent value="embeds" className="flex-1 overflow-y-auto cv-scroll-dark p-4 mt-0">
        <p className="text-[11px] text-white/45 leading-relaxed mb-3">
          Embed cards open their link when clicked in Preview or shared views. Paste any URL — YouTube and Maps get a styled card.
        </p>
        <EmbedComposer />
      </TabsContent>
      </>)}
    </Tabs>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h4 className="text-[11px] font-bold text-white/45 uppercase tracking-wide mb-2.5">{children}</h4>
}

function FrameIconFor({ shape }: { shape: FrameShape }) {
  const w = shape === 'phone' ? 56 : shape === 'laptop' || shape === 'browser' ? 88 : 76
  const h = shape === 'laptop' ? 62 : shape === 'browser' ? 66 : shape === 'phone' ? 86 : 76
  const d = frameClipPathD(shape, w, h, 10)
  return (
    <svg viewBox={`-6 -6 ${w + 12} ${h + 12}`} className="h-7 w-7" aria-hidden="true">
      {(shape === 'polaroid' || shape === 'phone' || shape === 'browser') && (
        <rect x={0} y={0} width={w} height={h} rx={shape === 'phone' ? 10 : 6} fill="rgba(255,255,255,0.1)" stroke="rgba(255,255,255,0.5)" strokeWidth={3} />
      )}
      {shape === 'laptop' && (
        <>
          <rect x={7} y={0} width={w - 14} height={h * 0.82} rx={5} fill="rgba(255,255,255,0.1)" stroke="rgba(255,255,255,0.5)" strokeWidth={3} />
          <rect x={0} y={h * 0.82} width={w} height={h * 0.18} rx={3} fill="rgba(255,255,255,0.55)" />
        </>
      )}
      <path d={d} fill="rgba(2, 192, 204, 0.24)" stroke="rgba(255, 255, 255, 0.85)" strokeWidth={3.5} strokeDasharray="6 4" />
    </svg>
  )
}

function EmbedComposer() {
  const [url, setUrl] = useState('')
  return (
    <div>
      <SectionTitle>Add a link card</SectionTitle>
      <div className="flex items-center gap-2 h-10 rounded-lg bg-white/[0.06] border border-white/10 px-3">
        <Link2 size={14} className="text-white/40 shrink-0" />
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && url.trim()) {
              addEmbed(url)
              setUrl('')
            }
          }}
          className="bg-transparent outline-none text-[12px] text-white w-full placeholder:text-white/35"
          placeholder="https://youtube.com/watch?v=…"
          aria-label="Embed URL"
        />
        <button
          className="btn-cv h-7 px-3 text-[11px] shrink-0"
          onClick={() => {
            if (url.trim()) {
              addEmbed(url)
              setUrl('')
            }
          }}
        >
          Add
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 mt-4">
        <QuickEmbed
          icon={Youtube}
          label="YouTube video"
          placeholder="https://youtube.com/watch?v=dQw4w9WgXcQ"
        />
        <QuickEmbed
          icon={MapPin}
          label="Google Maps"
          placeholder="https://maps.google.com/?q=Paris"
        />
      </div>
    </div>
  )
}

function QuickEmbed({ icon: Icon, label, placeholder }: { icon: typeof Youtube; label: string; placeholder: string }) {
  return (
    <button
      onClick={() => addEmbed(placeholder)}
      className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 h-[92px] hover:border-[#7630D7] hover:bg-[#7630D7]/10 transition-all"
      aria-label={`Add ${label} embed`}
    >
      <Icon size={24} strokeWidth={1.6} className="text-white/80" />
      <span className="text-[11px] text-white/55">{label}</span>
    </button>
  )
}

function ShapeTile({ label, children, onClick }: { label: string; children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 h-[84px] hover:border-[#7630D7] hover:bg-[#7630D7]/10 transition-all"
      aria-label={`Add ${label}`}
    >
      <span className="h-7 flex items-center">{children}</span>
      <span className="text-[11px] text-white/55">{label}</span>
    </button>
  )
}

function GraphicTile({ g }: { g: { id: string; name: string; path: string } }) {
  return (
    <button
      onClick={() => addGraphic(g.id)}
      className={cn(
        'flex flex-col items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 h-[84px] text-white/80',
        'hover:border-[#7630D7] hover:bg-[#7630D7]/10 hover:text-white transition-all'
      )}
      aria-label={`Add ${g.name}`}
    >
      <GraphicIcon path={g.path} />
      <span className="text-[11px] text-white/55">{g.name}</span>
    </button>
  )
}
