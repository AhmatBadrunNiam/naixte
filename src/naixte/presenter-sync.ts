import type { PageData } from '@/lib/types'

export type BlankMode = 'none' | 'black' | 'white' | 'frozen'

export interface PresenterLaserPoint {
  /** Normalized 0..1 page coordinates */
  x: number
  y: number
  visible: boolean
}

export interface PresenterInkStroke {
  id: string
  tool: 'pen' | 'highlighter'
  color: string
  width: number
  /** Flattened normalized [x0, y0, x1, y1, ...] in 0..1 page coords */
  points: number[]
}

export interface PresenterSyncPayload {
  kind: 'SYNC_STATE'
  designId: string
  index: number
  fromIndex: number | null
  step: number
  playKey: number
  withTransition: boolean
  blankMode: BlankMode
  pages: PageData[]
  width: number
  height: number
  timestamp: number
  pagesVersion?: number
  inkStrokes?: PresenterInkStroke[]
}

export interface PresenterInkPayload {
  kind: 'INK_UPDATE'
  designId: string
  inkStrokes: PresenterInkStroke[]
}

export interface PresenterZoomPayload {
  kind: 'ZOOM_UPDATE'
  designId: string
  zoomed: boolean
}

export interface PresenterBlankPayload {
  kind: 'BLANK_UPDATE'
  designId: string
  blankMode: BlankMode
}

export interface PresenterLaserPayload {
  kind: 'LASER'
  designId: string
  laser: PresenterLaserPoint
}

export interface PresenterNavPayload {
  kind: 'AUDIENCE_NAV'
  designId: string
  delta: -1 | 1
}

export interface PresenterControlPayload {
  kind: 'AUDIENCE_HELLO' | 'AUDIENCE_PING' | 'AUDIENCE_PONG' | 'AUDIENCE_CLOSED' | 'CLOSE_AUDIENCE'
  designId: string
}

export type PresenterChannelMessage =
  | PresenterSyncPayload
  | PresenterInkPayload
  | PresenterZoomPayload
  | PresenterBlankPayload
  | PresenterLaserPayload
  | PresenterNavPayload
  | PresenterControlPayload

export interface PausedPresentationState {
  designId: string
  index: number
  step: number
  startedAt: number
  liveSync: boolean
  audienceOpen: boolean
  blankMode?: BlankMode
}

/** Shared hidden-slide filter so Presenter Console, Monitor 2 Audience, and
 *  Pause-to-Edit Live Dock always agree on visible slide indices. */
export function getVisibleSlides(rawPages: PageData[]): { pages: PageData[]; origIndices: number[] } {
  const pages: PageData[] = []
  const origIndices: number[] = []
  for (let i = 0; i < rawPages.length; i++) {
    const p = rawPages[i]
    if (!p?.hidden) {
      pages.push(p)
      origIndices.push(i)
    }
  }
  if (pages.length === 0 && rawPages.length > 0) {
    return { pages: [...rawPages], origIndices: rawPages.map((_, i) => i) }
  }
  return { pages, origIndices }
}

/** Map a raw page index to the nearest visible slide index. */
export function rawToVisibleSlideIndex(origIndices: number[], rawIdx: number): number {
  const exact = origIndices.indexOf(rawIdx)
  if (exact >= 0) return exact
  const next = origIndices.findIndex((idx) => idx > rawIdx)
  return next >= 0 ? next : Math.max(0, origIndices.length - 1)
}

export function presenterChannelName(designId: string): string {
  return `naixte-presenter-${designId}`
}

export function openPresenterChannel(designId: string): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined' || !designId) {
    return null
  }
  try {
    return new BroadcastChannel(presenterChannelName(designId))
  } catch {
    return null
  }
}

export function postPresenterMessage(
  channel: BroadcastChannel | null,
  msg: PresenterChannelMessage
): void {
  if (!channel) return
  try {
    channel.postMessage(msg)
  } catch {
    // channel closed or non-cloneable payload — ignore safely
  }
}

const PAUSED_KEY_PREFIX = 'naixte_paused_pres:'

export function savePausedPresentationStorage(state: PausedPresentationState | null, designId: string): void {
  if (typeof window === 'undefined' || !designId) return
  try {
    if (!state) window.sessionStorage.removeItem(PAUSED_KEY_PREFIX + designId)
    else window.sessionStorage.setItem(PAUSED_KEY_PREFIX + designId, JSON.stringify(state))
  } catch {
    // ignore storage quota errors
  }
}

export function loadPausedPresentationStorage(designId: string): PausedPresentationState | null {
  if (typeof window === 'undefined' || !designId) return null
  try {
    const raw = window.sessionStorage.getItem(PAUSED_KEY_PREFIX + designId)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PausedPresentationState
    if (parsed && parsed.designId === designId && Number.isFinite(parsed.index)) {
      return parsed
    }
  } catch {
    // ignore malformed json
  }
  return null
}

/** Open the clean Monitor-2 Audience window sized appropriately for dragging to second screen. */
export function openAudienceWindow(designId: string, startIndex = 0): Window | null {
  if (typeof window === 'undefined' || !designId) return null
  const url = `/present/${encodeURIComponent(designId)}?slide=${startIndex + 1}`
  const w = Math.max(960, Math.min(1600, window.screen.availWidth - 120))
  const h = Math.max(540, Math.min(900, window.screen.availHeight - 120))
  return window.open(
    url,
    `naixte-audience-${designId}`,
    `popup=yes,width=${w},height=${h},left=80,top=60,noopener=no`
  )
}
