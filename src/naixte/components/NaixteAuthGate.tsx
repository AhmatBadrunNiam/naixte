'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Loader2, Lock, LogIn, Sparkles, UserPlus } from 'lucide-react'
import { useAppStore } from '@/store/app-store'
import { readDesignIdFromLocation } from '@/lib/design-url'
import { fetchMeCached, invalidateAuthCache, type AuthUser } from '@/lib/auth/client'

const LOGIN_ONLY_ENABLED = process.env.NEXT_PUBLIC_NAIXTE_LOGIN_ONLY !== '0'
const BRAND_NAME = process.env.NEXT_PUBLIC_NAIXTE_BRAND_NAME || 'NAIXTE'

/** goDashboard() rewrites the URL to `/`; /naixte/* are real routes and keep theirs */
function enterDashboard() {
  if (window.location.pathname.startsWith('/naixte/')) useAppStore.setState({ view: 'dashboard' })
  else useAppStore.getState().goDashboard()
}

async function fetchSessionUser(): Promise<AuthUser | null> {
  const user = await fetchMeCached()
  return user ?? null
}

/**
 * NAIXTE upstream-safe overlay gate.
 *
 * Keeps upstream NAIXTE components untouched:
 * - Unauthenticated users see the NAIXTE Login screen (never the public landing page).
 * - Authenticated users go straight to their PPT Dashboard (or deep-linked /design/<id>).
 * - Any navigation back to view='landing' redirects cleanly to 'dashboard'.
 * - Detects sign-out automatically without modifying Dashboard.tsx.
 */
export function NaixteAuthGate({ children }: { children: ReactNode }) {
  const view = useAppStore((s) => s.view)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [checking, setChecking] = useState(LOGIN_ONLY_ENABLED)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const deepLinkHandled = useRef(false)

  const openAfterAuth = useCallback(async () => {
    const designId = readDesignIdFromLocation()
    if (designId && !deepLinkHandled.current) {
      deepLinkHandled.current = true
      const controller = new AbortController()
      const timer = window.setTimeout(() => controller.abort(), 8000)
      try {
        const res = await fetch(`/api/designs/${encodeURIComponent(designId)}`, {
          cache: 'no-store',
          signal: controller.signal,
        })
        if (res.ok) {
          const design = await res.json()
          if (design && Array.isArray(design.pages)) {
            useAppStore.getState().openEditor(design)
            return
          }
        }
      } catch {
        // fall through so AppShell's DeepLinkHandler or Dashboard takes over
      } finally {
        window.clearTimeout(timer)
      }
    }
    if (useAppStore.getState().view === 'landing') {
      enterDashboard()
    }
  }, [])

  // Initial session check (bounded safety timer so the loading screen can never wedge forever)
  useEffect(() => {
    if (!LOGIN_ONLY_ENABLED) return
    let cancelled = false
    const safetyTimer = window.setTimeout(() => {
      if (!cancelled) setChecking(false)
    }, 10_000)
    void fetchSessionUser()
      .then(async (u) => {
        if (cancelled) return
        setUser(u)
        if (u) {
          await openAfterAuth()
        }
      })
      .finally(() => {
        window.clearTimeout(safetyTimer)
        if (!cancelled) setChecking(false)
      })
    return () => {
      cancelled = true
      window.clearTimeout(safetyTimer)
    }
  }, [openAfterAuth])

  // Prevent authenticated users from falling back onto the public landing page
  useEffect(() => {
    if (!LOGIN_ONLY_ENABLED || checking || !user) return
    if (view === 'landing') {
      enterDashboard()
    }
  }, [checking, user, view])

  // Observe POST /api/auth/logout without modifying upstream Dashboard/useAuth
  useEffect(() => {
    if (!LOGIN_ONLY_ENABLED || typeof window === 'undefined') return
    const originalFetch = window.fetch.bind(window)
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await originalFetch(input, init)
      try {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname : input.url
        const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()
        if (method === 'POST' && url.includes('/api/auth/logout') && response.ok) {
          deepLinkHandled.current = false
          try {
            for (const key of Object.keys(window.sessionStorage)) {
              if (key.startsWith('naixte_mcp_token:')) window.sessionStorage.removeItem(key)
            }
          } catch {
            // ignore storage errors
          }
          invalidateAuthCache(null)
          setUser(null)
          useAppStore.getState().goLanding()
        }
      } catch {
        // ignore observer errors
      }
      return response
    }
    return () => {
      window.fetch = originalFetch
    }
  }, [])

  if (!LOGIN_ONLY_ENABLED) {
    return <>{children}</>
  }

  if (checking) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#0F1117] text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-cyan-400 to-violet-600 flex items-center justify-center shadow-lg">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div className="flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
            <span>Memuat workspace {BRAND_NAME}…</span>
          </div>
        </div>
      </div>
    )
  }

  if (!user) {
    const handleSubmit = async (e: FormEvent) => {
      e.preventDefault()
      setError(null)
      setSubmitting(true)
      try {
        const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register'
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: username.trim(), password }),
        })
        const data = (await res.json().catch(() => ({}))) as { user?: AuthUser; error?: string }
        if (!res.ok || !data.user) {
          setError(data.error || (mode === 'login' ? 'Login gagal. Cek username & password.' : 'Gagal membuat akun.'))
          return
        }
        invalidateAuthCache(data.user)
        setUser(data.user)
        setPassword('')
        await openAfterAuth()
      } catch {
        setError('Koneksi ke server gagal. Coba lagi.')
      } finally {
        setSubmitting(false)
      }
    }

    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#0B0D14] text-zinc-100 p-4">
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#141722] p-7 shadow-2xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-violet-600 flex items-center justify-center shadow-md">
              <Sparkles className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">{BRAND_NAME}</h1>
              <p className="text-xs text-zinc-400">Workspace PPT &amp; Design AI-Ready</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/30 p-1 mb-5 border border-white/5">
            <button
              type="button"
              onClick={() => {
                setMode('login')
                setError(null)
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition ${
                mode === 'login' ? 'bg-white/10 text-white shadow' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <LogIn className="h-4 w-4" />
              Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register')
                setError(null)
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition ${
                mode === 'register' ? 'bg-white/10 text-white shadow' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <UserPlus className="h-4 w-4" />
              Daftar Akun
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="naixte-username" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Username
              </label>
              <input
                id="naixte-username"
                type="text"
                autoComplete="username"
                required
                minLength={3}
                maxLength={32}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="contoh: ahmat"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400"
              />
            </div>

            <div>
              <label htmlFor="naixte-password" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Password
              </label>
              <input
                id="naixte-password"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg hover:opacity-95 disabled:opacity-60 transition cursor-pointer"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
              {mode === 'login' ? 'Masuk ke Data PPT Saya' : 'Buat Akun & Masuk'}
            </button>
          </form>

          <p className="mt-5 text-center text-[11px] text-zinc-500">
            Data desain &amp; PPT privat per akun · Terhubung langsung ke MCP AI
          </p>
        </div>
      </div>
    )
  }

  // While view is still transitioning from 'landing' to 'dashboard', avoid flashing Landing
  if (view === 'landing') {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#0F1117] text-white">
        <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
      </div>
    )
  }

  return <>{children}</>
}
