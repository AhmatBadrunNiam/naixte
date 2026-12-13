'use client'

import { useEffect, useState } from 'react'

export interface AICapabilitiesState {
  loaded: boolean
  configured: boolean
  vision: boolean
  designAgent: boolean
}

const DEFAULT_CAPS: AICapabilitiesState = {
  loaded: false,
  configured: false,
  vision: false,
  designAgent: false,
}

const CAPS_TTL_MS = 60_000
let capsCache: { data: AICapabilitiesState; ts: number } | null = null
let capsInflight: Promise<AICapabilitiesState> | null = null

function fetchCapabilitiesOnce(): Promise<AICapabilitiesState> {
  if (capsCache && Date.now() - capsCache.ts < CAPS_TTL_MS) {
    return Promise.resolve(capsCache.data)
  }
  if (capsInflight) return capsInflight
  const req = fetch('/api/ai/capabilities')
    .then((r) => (r.ok ? r.json() : null))
    .then(
      (
        data: {
          configured?: boolean
          capabilities?: { vision?: boolean; designAgent?: boolean }
        } | null,
      ): AICapabilitiesState => {
        const next: AICapabilitiesState = data
          ? {
              loaded: true,
              configured: Boolean(data.configured),
              vision: Boolean(data.capabilities?.vision),
              designAgent: Boolean(data.capabilities?.designAgent),
            }
          : { loaded: true, configured: false, vision: false, designAgent: false }
        capsCache = { data: next, ts: Date.now() }
        return next
      },
    )
    .catch((): AICapabilitiesState => ({ loaded: true, configured: false, vision: false, designAgent: false }))
    .finally(() => {
      if (capsInflight === req) capsInflight = null
    })
  capsInflight = req
  return req
}

/**
 * Client-side AI capability probe (public, secret-free, deduped + cached across mounts).
 * `configured=false` -> panels show "requires server AI provider" states.
 */
export function useAICapabilities(enabled = true) {
  const [state, setState] = useState<AICapabilitiesState>(() =>
    capsCache && Date.now() - capsCache.ts < CAPS_TTL_MS ? capsCache.data : DEFAULT_CAPS,
  )

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    void fetchCapabilitiesOnce().then((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
    }
  }, [enabled])

  return state
}
