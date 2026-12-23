'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useParams, useSearchParams } from 'next/navigation'
import { Maximize2, Minimize2, Radio, Snowflake } from 'lucide-react'
import type { PageData } from '@/lib/types'
import { ensureDocumentFonts } from '@/lib/fonts/loader'
import { pageSize } from '@/lib/editor-utils'
import {
  getVisibleSlides,
  openPresenterChannel,
  postPresenterMessage,
  type BlankMode,
  type PresenterChannelMessage,
  type PresenterInkStroke,
  type PresenterLaserPoint,
} from '@/naixte/presenter-sync'

const TransitionStage = dynamic(() => import('@/components/editor/canvas/transition-stage'), { ssr: false })

export default function AudienceDisplayPage() {
  const params = useParams<{ id: string }>()
  const searchParams = useSearchParams()
  const designId = typeof params?.id === 'string' ? params.id : ''
  const initialSlideParam = Math.max(0, (Number(searchParams?.get('slide')) || 1) - 1)

  const [pages, setPages] = useState<PageData[]>([])
  const [width, setWidth] = useState(1920)
  const [height, setHeight] = useState(1080)
  const [index, setIndex] = useState(initialSlideParam)
  const [fromIndex, setFromIndex] = useState<number | null>(null)
  const [step, setStep] = useState(0)
  const [playKey, setPlayKey] = useState(0)
  const [withTransition, setWithTransition] = useState(true)
  const [blankMode, setBlankMode] = useState<BlankMode>('none')
  const [laser, setLaser] = useState<PresenterLaserPoint>({ x: 0.5, y: 0.5, visible: false })
  const [inkStrokes, setInkStrokes] = useState<PresenterInkStroke[]>([])
  const [zoomed, setZoomed] = useState(false)
  const [connected, setConnected] = useState(false)
  const [isFs, setIsFs] = useState(false)
  const [hudVisible, setHudVisible] = useState(true)
  const [loadError, setLoadError] = useState<{ designId: string; message: string } | null>(null)
  const lastPagesVersionRef = useRef<number | null>(null)
  const connectedRef = useRef(false)
  const blankModeRef = useRef<BlankMode>('none')
  const channelRef = useRef<BroadcastChannel | null>(null)
  const lastOperatorHeartbeatRef = useRef<number>(0)

  useEffect(() => {
    connectedRef.current = connected
  }, [connected])

  useEffect(() => {
    blankModeRef.current = blankMode
  }, [blankMode])

  const [frozenSnapshot, setFrozenSnapshot] = useState<{
    pages: PageData[]
    index: number
    fromIndex: number | null
    step: number
    playKey: number
    withTransition: boolean
    inkStrokes: PresenterInkStroke[]
  } | null>(null)
  const latestLiveRef = useRef({ pages, index, fromIndex, step, playKey, withTransition, inkStrokes })

  useEffect(() => {
    latestLiveRef.current = { pages, index, fromIndex, step, playKey, withTransition, inkStrokes }
  }, [pages, index, fromIndex, step, playKey, withTransition, inkStrokes])

  const hideTimerRef = useRef<number | null>(null)

  // Initial document fetch (fallback before/between operator sync)
  useEffect(() => {
    if (!designId) return
    let cancelled = false
    void fetch(`/api/designs/${encodeURIComponent(designId)}`, { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok) {
          throw new Error(r.status === 404 ? 'Desain tidak ditemukan atau tidak dapat diakses.' : `Gagal memuat desain (HTTP ${r.status}).`)
        }
        return r.json()
      })
      .then((d) => {
        if (cancelled) return
        const rawPages = Array.isArray(d?.pages)
          ? d.pages
          : typeof d?.pages === 'string'
            ? (() => {
                try {
                  const parsed = JSON.parse(d.pages)
                  return Array.isArray(parsed) ? parsed : []
                } catch {
                  return []
                }
              })()
            : []
        if (!rawPages.length) {
          setLoadError({ designId, message: 'Desain ini belum memiliki slide untuk ditampilkan.' })
          return
        }
        const visible = getVisibleSlides(rawPages)
        setLoadError(null)
        setPages((prev) => (prev.length ? prev : visible.pages))
        setWidth(Number(d.width) || 1920)
        setHeight(Number(d.height) || 1080)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setLoadError({ designId, message: err instanceof Error ? err.message : 'Gagal memuat desain.' })
      })
    return () => {
      cancelled = true
    }
  }, [designId])

  // Load Google Fonts used across all slides
  useEffect(() => {
    if (pages.length) ensureDocumentFonts(pages)
  }, [pages])

  // Real-time BroadcastChannel sync with Operator Console & Editor
  useEffect(() => {
    if (!designId) return
    const ch = openPresenterChannel(designId)
    channelRef.current = ch
    if (!ch) return

    postPresenterMessage(ch, { kind: 'AUDIENCE_HELLO', designId })

    ch.onmessage = (ev: MessageEvent<PresenterChannelMessage>) => {
      const msg = ev.data
      if (!msg || msg.designId !== designId) return
      lastOperatorHeartbeatRef.current = Date.now()
      if (msg.kind === 'AUDIENCE_PING') {
        setConnected(true)
        postPresenterMessage(ch, { kind: 'AUDIENCE_PONG', designId })
        return
      }
      if (msg.kind === 'CLOSE_AUDIENCE') {
        window.close()
        return
      }
      if (msg.kind === 'LASER') {
        setLaser(msg.laser)
        return
      }
      if (msg.kind === 'INK_UPDATE') {
        setConnected(true)
        setInkStrokes(msg.inkStrokes)
        return
      }
      if (msg.kind === 'ZOOM_UPDATE') {
        setConnected(true)
        if (blankModeRef.current !== 'frozen') {
          setZoomed(Boolean(msg.zoomed))
        }
        return
      }
      if (msg.kind === 'BLANK_UPDATE') {
        setConnected(true)
        if (msg.blankMode === 'frozen') {
          setFrozenSnapshot((prev) => prev ?? latestLiveRef.current)
        } else {
          setFrozenSnapshot(null)
        }
        setBlankMode(msg.blankMode)
        return
      }
      if (msg.kind === 'SYNC_STATE') {
        setConnected(true)
        if (msg.blankMode === 'frozen') {
          setFrozenSnapshot((prev) => {
            if (prev) return prev
            if (latestLiveRef.current.pages.length) return latestLiveRef.current
            if (Array.isArray(msg.pages) && msg.pages.length) {
              return {
                pages: msg.pages,
                index: msg.index,
                fromIndex: msg.fromIndex,
                step: msg.step,
                playKey: msg.playKey,
                withTransition: false,
                inkStrokes: Array.isArray(msg.inkStrokes) ? msg.inkStrokes : [],
              }
            }
            return null
          })
          if (!latestLiveRef.current.pages.length && Array.isArray(msg.pages) && msg.pages.length) {
            setPages(msg.pages)
            setLoadError(null)
          }
          if (Number.isFinite(msg.width)) setWidth(msg.width)
          if (Number.isFinite(msg.height)) setHeight(msg.height)
          setBlankMode('frozen')
          return
        }
        setFrozenSnapshot(null)
        setBlankMode(msg.blankMode)
        if (Array.isArray(msg.pages) && msg.pages.length) {
          const sameVersion =
            typeof msg.pagesVersion === 'number' &&
            lastPagesVersionRef.current === msg.pagesVersion &&
            latestLiveRef.current.pages.length === msg.pages.length
          if (!sameVersion) {
            lastPagesVersionRef.current = typeof msg.pagesVersion === 'number' ? msg.pagesVersion : null
            setPages(msg.pages)
          }
          setLoadError(null)
        }
        if (Number.isFinite(msg.width)) setWidth(msg.width)
        if (Number.isFinite(msg.height)) setHeight(msg.height)
        setIndex(msg.index)
        setFromIndex(msg.fromIndex)
        setStep(msg.step)
        setPlayKey(msg.playKey)
        setWithTransition(msg.withTransition)
        if (Array.isArray(msg.inkStrokes)) setInkStrokes(msg.inkStrokes)
      }
    }

    // Heartbeat watchdog: if Operator tab closes/crashes without sending CLOSE_AUDIENCE,
    // automatically revert to standalone local navigation so Monitor 2 never freezes!
    const watchdog = window.setInterval(() => {
      if (connectedRef.current && lastOperatorHeartbeatRef.current > 0 && Date.now() - lastOperatorHeartbeatRef.current > 8500) {
        setConnected(false)
      }
    }, 3000)

    const onUnload = () => {
      postPresenterMessage(ch, { kind: 'AUDIENCE_CLOSED', designId })
      ch.close()
      channelRef.current = null
    }
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.clearInterval(watchdog)
      window.removeEventListener('beforeunload', onUnload)
      onUnload()
    }
  }, [designId])

  // Presenter remote / clicker navigation directly on Monitor 2 (keeps working even while Operator edits!)
  const sendAudienceNav = (delta: -1 | 1) => {
    if (blankModeRef.current === 'frozen') return
    if (connectedRef.current && designId) {
      const ch = openPresenterChannel(designId)
      if (ch) {
        postPresenterMessage(ch, { kind: 'AUDIENCE_NAV', designId, delta })
        ch.close()
      }
      return
    }
    setIndex((prev) => {
      const nextIdx = Math.max(0, Math.min(Math.max(0, pages.length - 1), prev + delta))
      if (nextIdx !== prev) {
        setFromIndex(prev)
        setStep(0)
        setInkStrokes([])
        setPlayKey((k) => k + 1)
      }
      return nextIdx
    })
  }
  const navFnRef = useRef(sendAudienceNav)
  useEffect(() => {
    navFnRef.current = sendAudienceNav
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) {
        e.preventDefault()
        navFnRef.current(1)
      } else if (['ArrowLeft', 'PageUp'].includes(e.key)) {
        e.preventDefault()
        navFnRef.current(-1)
      } else if (e.key.toLowerCase() === 'b') {
        setBlankMode((m) => {
          const nextMode: BlankMode = m === 'black' ? 'none' : 'black'
          if (connectedRef.current && channelRef.current && designId) {
            postPresenterMessage(channelRef.current, { kind: 'BLANK_UPDATE', designId, blankMode: nextMode })
          }
          return nextMode
        })
      } else if (e.key.toLowerCase() === 'w') {
        setBlankMode((m) => {
          const nextMode: BlankMode = m === 'white' ? 'none' : 'white'
          if (connectedRef.current && channelRef.current && designId) {
            postPresenterMessage(channelRef.current, { kind: 'BLANK_UPDATE', designId, blankMode: nextMode })
          }
          return nextMode
        })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [designId])

  // Track fullscreen changes + auto-hide HUD cursor chrome
  useEffect(() => {
    const onFs = () => setIsFs(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onFs)
    return () => {
      document.removeEventListener('fullscreenchange', onFs)
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current)
    }
  }, [])

  const revealHud = () => {
    setHudVisible(true)
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current)
    hideTimerRef.current = window.setTimeout(() => setHudVisible(false), 2600)
  }

  const activeData = useMemo(() => {
    if (blankMode === 'frozen' && frozenSnapshot) return frozenSnapshot
    return { pages, index, fromIndex, step, playKey, withTransition, inkStrokes }
  }, [blankMode, frozenSnapshot, pages, index, fromIndex, step, playKey, withTransition, inkStrokes])

  const safeIdx = Math.max(0, Math.min(activeData.index, Math.max(0, activeData.pages.length - 1)))
  const page = activeData.pages[safeIdx]
  const fromPage = activeData.fromIndex !== null ? activeData.pages[activeData.fromIndex] ?? null : null
  const ps = page ? pageSize(page, width, height) : { width, height }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen()
  }

  return (
    <div
      className={`h-screen w-screen relative overflow-hidden select-none transition-colors duration-200 ${blankMode === 'white' ? 'bg-white' : 'bg-black'}`}
      onMouseMove={revealHud}
      data-testid="audience-display-screen"
    >
      {/* Main Clean Audience Slide Stage (clickable to advance like PowerPoint) */}
      {page ? (
        <div
          className="w-full h-full flex items-center justify-center cursor-pointer"
          onClick={() => sendAudienceNav(1)}
        >
          <div
            className={`relative transition-transform duration-300 ${zoomed ? 'scale-[1.45]' : ''}`}
            style={{
              aspectRatio: `${ps.width} / ${ps.height}`,
              width: `min(100vw, calc(100vh * ${ps.width / ps.height}))`,
            }}
          >
            <TransitionStage
              page={page}
              from={fromPage}
              designWidth={width}
              designHeight={height}
              playKey={activeData.playKey}
              step={activeData.step}
              withTransition={activeData.withTransition}
            />

            {/* Blackout / Whiteout Surface (below ink & laser so Whiteboard drawing works!) */}
            {blankMode === 'black' && (
              <div className="absolute inset-0 bg-black z-20" aria-label="Screen blacked out" />
            )}
            {blankMode === 'white' && (
              <div className="absolute inset-0 bg-white z-20" aria-label="Whiteboard mode" />
            )}

            {/* Synced Ink / Pen / Highlighter Overlay (aspect-ratio accurate, visible on live, frozen, and Whiteboard!) */}
            {activeData.inkStrokes.length > 0 && (
              <svg
                viewBox={`0 0 ${ps.width} ${ps.height}`}
                className="pointer-events-none absolute inset-0 w-full h-full z-30"
              >
                {activeData.inkStrokes.map((st) => {
                  if (st.points.length < 4) return null
                  const d = st.points.reduce((acc, v, i) => {
                    const coord = (v * (i % 2 === 0 ? ps.width : ps.height)).toFixed(1)
                    return i % 2 === 0 ? `${acc}${i === 0 ? 'M' : ' L'}${coord}` : `${acc},${coord}`
                  }, '')
                  const unit = Math.min(ps.width, ps.height)
                  return (
                    <path
                      key={st.id}
                      d={d}
                      fill="none"
                      stroke={st.color}
                      strokeOpacity={st.tool === 'highlighter' ? 0.42 : 0.95}
                      strokeWidth={st.tool === 'highlighter' ? unit * 0.028 : unit * 0.006}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )
                })}
              </svg>
            )}

            {/* Synced Operator Red Laser Pointer (works on live + Whiteboard/Blackout) */}
            {laser.visible && blankMode !== 'frozen' && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute w-4 h-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 shadow-[0_0_16px_4px_rgba(239,68,68,0.85)] ring-2 ring-white/80 z-40"
                style={{ left: `${laser.x * 100}%`, top: `${laser.y * 100}%` }}
              />
            )}
          </div>
        </div>
      ) : loadError && loadError.designId === designId ? (
        <div className="h-full w-full flex flex-col items-center justify-center text-white/80 gap-3 px-6 text-center">
          <p className="text-sm font-medium">{loadError.message}</p>
          <p className="text-xs text-white/50">
            Menunggu sinkronisasi dari Console Presenter, atau muat ulang setelah masuk ke NAIXTE.
          </p>
        </div>
      ) : (
        <div className="h-full w-full flex flex-col items-center justify-center text-white/70 gap-3">
          <div className="h-8 w-8 rounded-full border-2 border-[#02C0CC] border-t-transparent animate-spin" />
          <p className="text-sm">Menyiapkan Layar Audience…</p>
        </div>
      )}

      {/* Minimal Auto-Hiding Monitor-2 Corner Controls (Hidden once mouse stays still) */}
      <div
        className={`fixed top-4 right-4 z-50 flex items-center gap-2 rounded-full border border-white/15 bg-black/75 backdrop-blur-md px-3 py-1.5 text-xs text-white transition-opacity duration-300 ${
          hudVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 font-medium text-white/85">
          {blankMode === 'frozen' ? (
            <>
              <Snowflake size={12} className="text-sky-400" />
              Frozen (Aman untuk Edit)
            </>
          ) : (
            <>
              <Radio size={12} className={connected ? 'text-emerald-400' : 'text-amber-400'} />
              Layar Audience · Slide {safeIdx + 1}/{activeData.pages.length || 1}
            </>
          )}
        </span>
        <button
          type="button"
          onClick={toggleFullscreen}
          className="inline-flex items-center gap-1 rounded-full bg-white/15 hover:bg-white/25 px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer"
          title="Fullscreen di Monitor 2"
        >
          {isFs ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          {isFs ? 'Keluar FS' : 'Fullscreen'}
        </button>
      </div>
    </div>
  )
}
