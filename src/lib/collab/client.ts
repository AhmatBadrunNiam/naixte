'use client'

import type { Collaborator, CollabOp, CollabStatus, DesignEventRow, OpEnvelope, StreamFrame } from './protocol'
import { getClock } from './hlc'
import {
  MAX_QUEUE,
  getQueue as loadPersistedQueue,
  putQueue as persistQueue,
} from './offline-store'

/**
 * CollabSession — one per open design.
 *
 * Transport: SSE downstream (Postgres event log), POST upstream (batched).
 * - local ops queue and flush every 400 ms (≤ 20 per flush)
 * - cursor updates throttled (~300 ms), presence heartbeat every 15 s
 *   (v0.9.2: was 120 ms / 5 s — each write is a remote-DB upsert, and
 *   the old rates let a single moving mouse generate ~8 writes/s);
 *   v0.11.5: one announce fires immediately on join too — a fresh
 *   collaborator's presence row used to appear only at the first 15 s
 *   heartbeat, stacking an invisible-participant delay on top of the
 *   stream's old every-20th-tick frame cadence (QA finding F4)
 * - reconnect with exponential backoff (0.5 s → 8 s), gap-free replay via ?since
 * - v0.10 offline merge: the op queue and the replay cursor persist
 *   (IndexedDB / localStorage) — edits made offline survive reloads and
 *   flush on reconnect; nothing is dropped while the network is down
 *
 * Zustand stays the local rendering truth; collab never blocks input.
 */
export class CollabSession {
  readonly designId: string
  readonly pid: string
  readonly name: string
  readonly color: string

  status: CollabStatus = 'offline'
  lastSeq = 0

  private queue: OpEnvelope[] = []
  private flushTimer: ReturnType<typeof setInterval> | null = null
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private es: EventSource | null = null
  private backoff = 500
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false
  private processedEventIds = new Set<string>()
  private lastCursorSent = 0
  private pendingCursor: { page: number; x: number; y: number; selection?: string[] } | null = null
  private persistTimer: ReturnType<typeof setTimeout> | null = null
  private cursorTimer: ReturnType<typeof setTimeout> | null = null
  private flushing = false
  private booted = false
  /** Number of OTHER active collaborators reported by the latest SSE frame. */
  private remoteCollaboratorCount = 0

  // callbacks
  onStatus: ((s: CollabStatus) => void) | null = null
  onEvents: ((events: DesignEventRow[]) => void) | null = null
  onPresence: ((collaborators: Collaborator[]) => void) | null = null
  /** v0.10: pending-op count changes (offline badge) */
  onQueueDepth: ((n: number) => void) | null = null

  constructor(designId: string, pid: string, name: string, color: string) {
    this.designId = designId
    this.pid = pid
    this.name = name
    this.color = color
    // v0.10: resume the replay cursor from the last frame we consumed —
    // a reload must not replay the whole retained log over a fresh document
    try {
      const stored = Number(localStorage.getItem(`naixte-seq-${designId}`))
      if (Number.isFinite(stored) && stored > 0) this.lastSeq = stored
    } catch {
      /* storage unavailable — since=0 (gate-protected) */
    }
  }

  // ── lifecycle ─────────────────────────────────────────────

  // v0.11.1 fix: the browser's online/offline events are the only reliable
  // signal for a hard network cut — a silent SSE socket (server drop, NAT
  // timeout, emulated offline) never errors, so the status used to stay
  // "live" while every flush failed and queued. Listen and reflect it:
  // offline → honest 'offline' badge ("edits save locally"); online →
  // reconnect immediately instead of waiting out the backoff.
  private onOffline = () => this.setStatus('offline')
  private onOnline = () => {
    if (this.disposed) return
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.connect()
  }

  private onVisibilityChange = () => {
    if (this.disposed) return
    if (typeof document !== 'undefined' && !document.hidden) {
      void this.heartbeat()
      if (this.queue.length) void this.flush()
    }
  }

  start() {
    if (this.disposed) return
    this.connect()
    // v0.11.5 (F4): announce on join, not at the first 15 s heartbeat
    void this.heartbeat()
    this.flushTimer = setInterval(() => {
      if (this.queue.length > 0) void this.flush()
    }, 400)
    // v0.9.2: 15 s heartbeat — paused when browser tab is hidden to avoid background DB load
    this.heartbeatTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      void this.heartbeat()
    }, 15_000)
    if (typeof window !== 'undefined') {
      window.addEventListener('offline', this.onOffline)
      window.addEventListener('online', this.onOnline)
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange)
    }
    // v0.10: restore ops persisted while offline and flush them as soon as
    // we have a connection
    if (!this.booted) {
      this.booted = true
      void loadPersistedQueue(this.designId)
        .then((restored) => {
          if (this.disposed) return
          if (restored.length) {
            this.queue = [...restored, ...this.queue].slice(0, MAX_QUEUE) as OpEnvelope[]
            this.scheduleQueuePersist()
            void this.flush()
          }
          this.onQueueDepth?.(this.queue.length)
        })
        .catch(() => {
          /* IndexedDB blocked/unavailable */
        })
    }
  }

  dispose() {
    this.disposed = true
    this.setStatus('offline')
    if (this.flushTimer) clearInterval(this.flushTimer)
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer)
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    if (this.persistTimer) clearTimeout(this.persistTimer)
    if (this.cursorTimer) clearTimeout(this.cursorTimer)
    this.persistTimer = null
    this.cursorTimer = null
    if (typeof window !== 'undefined') {
      window.removeEventListener('offline', this.onOffline)
      window.removeEventListener('online', this.onOnline)
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange)
    }
    // v0.10: flush what we can one last time, then durably persist the rest directly
    void this.flush().finally(() => {
      if (this.queue.length) {
        void persistQueue(
          this.designId,
          this.queue as unknown as Array<{ eventId: string; hlc?: string; op: Record<string, unknown> }>,
        ).catch(() => {
          /* IndexedDB blocked/unavailable */
        })
      }
    })
    this.es?.close()
    this.es = null
  }

  private setStatus(s: CollabStatus) {
    if (this.status === s) return
    this.status = s
    this.onStatus?.(s)
  }

  private connect() {
    if (this.disposed) return
    this.setStatus('connecting')
    this.es?.close()
    const url = `/api/collab/${encodeURIComponent(this.designId)}/stream?since=${this.lastSeq}&pid=${encodeURIComponent(this.pid)}`
    const es = new EventSource(url)
    this.es = es

    es.onopen = () => {
      if (this.disposed || this.es !== es) return
      this.backoff = 500
      this.setStatus('live')
    }
    es.onmessage = (ev) => {
      try {
        const frame = JSON.parse(ev.data) as StreamFrame
        this.handleFrame(frame)
      } catch {
        /* malformed frame — ignore, the log replays on reconnect */
      }
    }
    es.onerror = () => {
      // EventSource auto-retries, but our since-param is stale in its retry URL
      // → close and reconnect manually with the fresh lastSeq
      es.close()
      if (this.es === es) this.es = null
      if (this.disposed) return
      this.setStatus('connecting')
      this.scheduleReconnect()
    }
  }

  private scheduleReconnect() {
    if (this.disposed || this.reconnectTimer) return
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect()
    }, this.backoff)
    this.backoff = Math.min(this.backoff * 1.8, 8_000)
  }

  private handleFrame(frame: StreamFrame) {
    if (typeof frame.seq === 'number' && frame.seq >= this.lastSeq) {
      // only advance on the server's max seq when we have consumed everything
    }
    const events = (frame.events ?? []).filter((e) => e.actorId !== this.pid && !this.processedEventIds.has(e.id))
    for (const e of frame.events ?? []) {
      this.processedEventIds.add(e.id)
    }
    // bound the dedupe set (old ids can never replay after log pruning)
    if (this.processedEventIds.size > 5_000) {
      this.processedEventIds = new Set([...this.processedEventIds].slice(-2_000))
    }
    if (events.length) {
      this.lastSeq = Math.max(this.lastSeq, ...events.map((e) => e.seq))
      this.onEvents?.(events)
    }
    if (typeof frame.seq === 'number') {
      // server max seq — safe to track even without events (ids are monotonic)
      if (frame.seq > this.lastSeq && (frame.events ?? []).length === 0) this.lastSeq = frame.seq
    }
    // v0.10: persist the replay cursor (tiny; survives reloads/crashes)
    if (this.lastSeq > 0) {
      try {
        localStorage.setItem(`naixte-seq-${this.designId}`, String(this.lastSeq))
      } catch {
        /* storage unavailable */
      }
    }
    const now = Date.now()
    const peers = (frame.presence ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      cursor: p.cursor ?? null,
      lastSeen: now,
    }))
    this.remoteCollaboratorCount = peers.length
    this.onPresence?.(peers)
  }

  // ── upstream ──────────────────────────────────────────────

  /** Queue a local op (deduped by eventId, applied optimistically locally). */
  emit(op: CollabOp, eventId: string) {
    if (this.disposed) return
    // v0.10: every emitted write carries an HLC stamp — replicas (and the
    // server's PUT merge) arbitrate by it, so replay order never matters
    const hlc = getClock(this.pid).nowHlc()
    // coalesce consecutive elements:update patches for the same ids (drags/typing)
    if (op.kind === 'elements:update') {
      const last = this.queue[this.queue.length - 1]
      if (last && last.op.kind === 'elements:update') {
        const prev = last.op
        if (
          prev.pageId === op.pageId &&
          prev.ids.length === op.ids.length &&
          op.ids.every((id) => prev.ids.includes(id))
        ) {
          last.op = { kind: 'elements:update', pageId: prev.pageId, ids: prev.ids, patch: { ...prev.patch, ...op.patch } }
          last.hlc = hlc
          return
        }
      }
    }
    // coalesce consecutive full-deck pages:replace ops (live PowerClip/color drags)
    if (op.kind === 'pages:replace') {
      const last = this.queue[this.queue.length - 1]
      if (last && last.op.kind === 'pages:replace') {
        last.op = op
        last.hlc = hlc
        last.eventId = eventId
        return
      }
    }
    this.queue.push({ eventId, hlc, op })
    if (this.queue.length > MAX_QUEUE) this.queue = this.queue.slice(-MAX_QUEUE)
    this.onQueueDepth?.(this.queue.length)
    this.scheduleQueuePersist()
    if (this.queue.length >= 20) void this.flush()
  }

  /** debounced durable persist of the pending queue (offline survival) */
  private scheduleQueuePersist(delay = 500) {
    if (this.disposed || this.persistTimer) return
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null
      if (this.disposed) return
      void persistQueue(
        this.designId,
        this.queue as unknown as Array<{ eventId: string; hlc?: string; op: Record<string, unknown> }>,
      )
    }, delay)
  }

  private async flush() {
    if (this.flushing || !this.queue.length) return
    this.flushing = true
    try {
      while (this.queue.length) {
        const batch = this.queue.splice(0, 20)
        try {
          const res = await fetch(`/api/collab/${encodeURIComponent(this.designId)}/events`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pid: this.pid, name: this.name, color: this.color, events: batch }),
          })
          if (res.ok) {
            if (!this.disposed) {
              this.onQueueDepth?.(this.queue.length)
              this.scheduleQueuePersist(100)
            }
          } else if (res.status === 403 || res.status === 404 || res.status === 503) {
            // v0.11.8: 403 = no write authority — drop queue instead of retrying forever.
            this.queue = []
            if (!this.disposed) {
              this.onQueueDepth?.(0)
              this.scheduleQueuePersist(0)
            }
            break
          } else {
            // transient server error — keep batch at front and pause until next tick
            this.queue = [...batch, ...this.queue].slice(0, MAX_QUEUE)
            break
          }
        } catch {
          // OFFLINE — retain batch at front and persist for retry on reconnect
          this.queue = [...batch, ...this.queue].slice(0, MAX_QUEUE)
          if (!this.disposed) {
            this.onQueueDepth?.(this.queue.length)
            this.scheduleQueuePersist(0)
          }
          break
        }
      }
    } finally {
      this.flushing = false
    }
  }

  private async heartbeat() {
    if (this.disposed) return
    try {
      await fetch(`/api/collab/${encodeURIComponent(this.designId)}/presence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pid: this.pid,
          name: this.name,
          color: this.color,
          cursor: this.pendingCursor,
        }),
      })
    } catch {
      /* offline — heartbeat retries on the next interval */
    }
  }

  /** Throttled cursor broadcast (page coords + current selection) with trailing flush. */
  sendCursor(cursor: { page: number; x: number; y: number; selection?: string[] }) {
    if (this.disposed) return
    this.pendingCursor = cursor
    // Skip high-frequency presence POSTs when editing solo or tab is hidden;
    // the 15s heartbeat still registers our presence for anyone who joins later.
    if (this.remoteCollaboratorCount === 0) return
    if (typeof document !== 'undefined' && document.hidden) return
    const now = Date.now()
    const remaining = 450 - (now - this.lastCursorSent)
    if (remaining > 0) {
      if (!this.cursorTimer) {
        this.cursorTimer = setTimeout(() => {
          this.cursorTimer = null
          if (!this.disposed && this.pendingCursor) this.sendCursor(this.pendingCursor)
        }, remaining)
      }
      return
    }
    if (this.cursorTimer) {
      clearTimeout(this.cursorTimer)
      this.cursorTimer = null
    }
    this.lastCursorSent = now
    void fetch(`/api/collab/${encodeURIComponent(this.designId)}/presence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pid: this.pid,
        name: this.name,
        color: this.color,
        cursor,
      }),
    }).catch(() => {
      /* offline */
    })
  }
}
