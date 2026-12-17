'use client'

import Link from 'next/link'
import { useEffect } from 'react'

export default function GlobalRouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[NAIXTE RouteError]', error)
  }, [error])

  return (
    <div className="min-h-screen w-full bg-[#0f1014] text-white flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border border-white/10 bg-[#171920] p-6 shadow-2xl space-y-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-rose-400">NAIXTE Recovery</p>
          <h1 className="text-lg font-semibold text-white">Terjadi kendala tak terduga</h1>
          <p className="text-sm text-white/65">
            Halaman mengalami error saat memuat. Data desain yang sudah tersimpan tetap aman.
          </p>
        </div>
        {error?.message && (
          <pre className="rounded-lg bg-black/40 border border-white/10 p-3 text-[11px] text-rose-200/90 overflow-auto max-h-32 whitespace-pre-wrap">
            {error.message}
          </pre>
        )}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="flex-1 rounded-lg bg-[#7630D7] hover:bg-[#6625be] px-4 py-2 text-sm font-medium text-white transition"
          >
            Coba Lagi
          </button>
          <Link
            href="/"
            className="rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2 text-sm font-medium text-white/85 transition"
          >
            Ke Beranda
          </Link>
        </div>
      </div>
    </div>
  )
}
