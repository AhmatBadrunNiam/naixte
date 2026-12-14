'use client'

import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { QrCode, RefreshCw } from 'lucide-react'
import { useEditorStore, selectedElements } from '@/store/editor-store'
import { createImageElement, type ImageElement } from '@/lib/types'
import { AppHeader, type AppPanelProps } from './registry'
import { cn } from '@/lib/utils'
import { toast } from '@/hooks/use-toast'

export type QrMode = 'url' | 'whatsapp' | 'wifi' | 'vcard' | 'email'
export type QrEcc = 'L' | 'M' | 'Q' | 'H'

export interface QrBuilderFields {
  url: string
  waPhone: string
  waMessage: string
  wifiSsid: string
  wifiPass: string
  wifiAuth: 'WPA' | 'WEP' | 'nopass'
  vcardName: string
  vcardPhone: string
  vcardEmail: string
  vcardOrg: string
  emailTo: string
  emailSubject: string
}

/** Build a standards-compliant QR payload string for URL, WhatsApp, Wi-Fi, vCard, or Email. */
export function buildQrPayload(mode: QrMode, f: Partial<QrBuilderFields>): string {
  if (mode === 'whatsapp') {
    const digits = (f.waPhone ?? '').replace(/[^\d]/g, '')
    if (!digits) return ''
    const msg = (f.waMessage ?? '').trim()
    return msg ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}` : `https://wa.me/${digits}`
  }
  if (mode === 'wifi') {
    const ssid = (f.wifiSsid ?? '').trim()
    if (!ssid) return ''
    const esc = (v: string) => v.replace(/([\\;,:"])/g, '\\$1')
    const auth = f.wifiAuth ?? 'WPA'
    const pass = auth === 'nopass' ? '' : esc(f.wifiPass ?? '')
    return `WIFI:T:${auth};S:${esc(ssid)};P:${pass};;`
  }
  if (mode === 'vcard') {
    const name = (f.vcardName ?? '').trim()
    if (!name) return ''
    const lines = ['BEGIN:VCARD', 'VERSION:3.0', `FN:${name}`]
    if (f.vcardOrg?.trim()) lines.push(`ORG:${f.vcardOrg.trim()}`)
    if (f.vcardPhone?.trim()) lines.push(`TEL:${f.vcardPhone.trim()}`)
    if (f.vcardEmail?.trim()) lines.push(`EMAIL:${f.vcardEmail.trim()}`)
    lines.push('END:VCARD')
    return lines.join('\n')
  }
  if (mode === 'email') {
    const to = (f.emailTo ?? '').trim()
    if (!to) return ''
    const sub = (f.emailSubject ?? '').trim()
    return sub ? `mailto:${to}?subject=${encodeURIComponent(sub)}` : `mailto:${to}`
  }
  return (f.url ?? '').trim()
}

const MODES: { id: QrMode; label: string }[] = [
  { id: 'url', label: 'URL' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'wifi', label: 'Wi-Fi' },
  { id: 'vcard', label: 'vCard' },
  { id: 'email', label: 'Email' },
]

export function QRApp({ onClose }: AppPanelProps) {
  const state = useEditorStore()
  const readOnly = state.readOnly
  const selected = selectedElements(state)
  const selectedQr =
    selected.length === 1 && selected[0].type === 'image' && (selected[0] as ImageElement).qrConfig
      ? (selected[0] as ImageElement)
      : null

  const [mode, setMode] = useState<QrMode>(() => selectedQr?.qrConfig?.mode ?? 'url')
  const [fields, setFields] = useState<QrBuilderFields>({
    url: selectedQr?.qrConfig?.mode === 'url' ? selectedQr.qrConfig.value : 'https://naixte.id',
    waPhone: '6281234567890',
    waMessage: 'Halo, saya tertarik dengan produk Anda.',
    wifiSsid: 'NAIXTE-Guest',
    wifiPass: '',
    wifiAuth: 'WPA',
    vcardName: 'Ahmat Badrun Niam',
    vcardPhone: '+6281234567890',
    vcardEmail: 'halo@naixte.id',
    vcardOrg: 'NAIXTE Studio',
    emailTo: 'halo@naixte.id',
    emailSubject: 'Business Inquiry',
  })
  const [size, setSize] = useState(320)
  const [dark, setDark] = useState(() => selectedQr?.qrConfig?.dark ?? '#0F172A')
  const [light, setLight] = useState(() => selectedQr?.qrConfig?.light ?? '#FFFFFF')
  const [transparent, setTransparent] = useState(() => selectedQr?.qrConfig?.transparent ?? false)
  const [margin, setMargin] = useState(() => selectedQr?.qrConfig?.margin ?? 2)
  const [ecc, setEcc] = useState<QrEcc>(() => selectedQr?.qrConfig?.ecc ?? 'M')
  const [preview, setPreview] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const payload = buildQrPayload(mode, fields)

  // Auto-generate crisp live preview whenever settings change
  useEffect(() => {
    let active = true
    if (!payload) return
    const timer = setTimeout(() => {
      setBusy(true)
      QRCode.toDataURL(payload, {
        width: size * 2,
        margin,
        color: { dark, light: transparent ? '#00000000' : light },
        errorCorrectionLevel: ecc,
      })
        .then((url) => {
          if (active) setPreview(url)
        })
        .catch(() => {
          if (active) setPreview(null)
        })
        .finally(() => {
          if (active) setBusy(false)
        })
    }, 150)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [payload, size, dark, light, transparent, margin, ecc])

  const activePreview = payload ? preview : null

  const commitToCanvas = (replaceExisting: boolean) => {
    if (!activePreview || !payload || readOnly) return
    const store = useEditorStore.getState()
    const qrConfig = { mode, value: payload, dark, light, transparent, margin, ecc }
    if (replaceExisting && selectedQr) {
      store.updateElements([selectedQr.id], { src: activePreview, qrConfig })
      toast({ title: 'Selected QR code updated' })
      return
    }
    const x = Math.round((store.width - size) / 2)
    const y = Math.round((store.height - size) / 2)
    store.addElement(
      createImageElement(activePreview, size, size, {
        x,
        y,
        width: size,
        height: size,
        radius: 12,
        qrConfig,
        name: `QR · ${mode.toUpperCase()}`,
      })
    )
    toast({ title: 'QR code added to canvas' })
  }

  const inputCls =
    'w-full h-9 rounded-xl bg-white/[0.05] border border-white/10 px-3 text-[12px] text-white outline-none focus:border-[#7630D7] placeholder:text-white/30'

  return (
    <div className="space-y-3">
      <AppHeader icon={QrCode} title="QR Code Studio" onClose={onClose} />

      {/* Structured QR payload mode switcher */}
      <div className="grid grid-cols-5 gap-1 rounded-xl bg-white/[0.04] p-1 border border-white/[0.08]">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={cn(
              'h-7 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer',
              mode === m.id ? 'bg-[#7630D7] text-white' : 'text-white/55 hover:text-white'
            )}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Mode-specific fields */}
      <div className="space-y-2">
        {mode === 'url' && (
          <div>
            <label className="block text-[11px] font-semibold text-white/55 mb-1">Website URL or text</label>
            <input
              value={fields.url}
              onChange={(e) => setFields((f) => ({ ...f, url: e.target.value }))}
              placeholder="https://example.com"
              className={inputCls}
              aria-label="QR content"
            />
          </div>
        )}
        {mode === 'whatsapp' && (
          <>
            <div>
              <label className="block text-[11px] font-semibold text-white/55 mb-1">WhatsApp number (with country code)</label>
              <input
                value={fields.waPhone}
                onChange={(e) => setFields((f) => ({ ...f, waPhone: e.target.value }))}
                placeholder="6281234567890"
                className={inputCls}
                aria-label="WhatsApp phone"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-white/55 mb-1">Pre-filled message</label>
              <input
                value={fields.waMessage}
                onChange={(e) => setFields((f) => ({ ...f, waMessage: e.target.value }))}
                placeholder="Halo, saya mau pesan..."
                className={inputCls}
                aria-label="WhatsApp message"
              />
            </div>
          </>
        )}
        {mode === 'wifi' && (
          <>
            <div>
              <label className="block text-[11px] font-semibold text-white/55 mb-1">Wi-Fi Network (SSID)</label>
              <input
                value={fields.wifiSsid}
                onChange={(e) => setFields((f) => ({ ...f, wifiSsid: e.target.value }))}
                placeholder="Cafe-Guest-5G"
                className={inputCls}
                aria-label="Wi-Fi SSID"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={fields.wifiPass}
                onChange={(e) => setFields((f) => ({ ...f, wifiPass: e.target.value }))}
                placeholder="Password"
                className={inputCls}
                aria-label="Wi-Fi password"
              />
              <select
                value={fields.wifiAuth}
                onChange={(e) => setFields((f) => ({ ...f, wifiAuth: e.target.value as QrBuilderFields['wifiAuth'] }))}
                className="h-9 rounded-xl bg-white/[0.05] border border-white/10 px-2 text-[12px] text-white outline-none [color-scheme:dark]"
                aria-label="Wi-Fi security"
              >
                <option value="WPA">WPA/WPA2</option>
                <option value="WEP">WEP</option>
                <option value="nopass">Open</option>
              </select>
            </div>
          </>
        )}
        {mode === 'vcard' && (
          <div className="space-y-1.5">
            <input value={fields.vcardName} onChange={(e) => setFields((f) => ({ ...f, vcardName: e.target.value }))} placeholder="Full name" className={inputCls} aria-label="Contact name" />
            <input value={fields.vcardOrg} onChange={(e) => setFields((f) => ({ ...f, vcardOrg: e.target.value }))} placeholder="Company / Organization" className={inputCls} aria-label="Organization" />
            <input value={fields.vcardPhone} onChange={(e) => setFields((f) => ({ ...f, vcardPhone: e.target.value }))} placeholder="Phone number" className={inputCls} aria-label="Contact phone" />
            <input value={fields.vcardEmail} onChange={(e) => setFields((f) => ({ ...f, vcardEmail: e.target.value }))} placeholder="Email address" className={inputCls} aria-label="Contact email" />
          </div>
        )}
        {mode === 'email' && (
          <>
            <input value={fields.emailTo} onChange={(e) => setFields((f) => ({ ...f, emailTo: e.target.value }))} placeholder="recipient@company.com" className={inputCls} aria-label="Email address" />
            <input value={fields.emailSubject} onChange={(e) => setFields((f) => ({ ...f, emailSubject: e.target.value }))} placeholder="Subject" className={inputCls} aria-label="Email subject" />
          </>
        )}
      </div>

      {/* Styling controls: foreground, background, transparent, margin, ECC */}
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <label className="flex items-center justify-between gap-2 text-[11px] text-white/65">
            <span>Foreground</span>
            <input type="color" value={dark} onChange={(e) => setDark(e.target.value)} className="h-7 w-9 rounded bg-transparent border border-white/15 cursor-pointer" aria-label="QR foreground colour" />
          </label>
          <label className="flex items-center justify-between gap-2 text-[11px] text-white/65">
            <span>Background</span>
            <input type="color" value={light} disabled={transparent} onChange={(e) => setLight(e.target.value)} className="h-7 w-9 rounded bg-transparent border border-white/15 cursor-pointer disabled:opacity-35" aria-label="QR background colour" />
          </label>
        </div>
        <label className="flex items-center gap-2 text-[11px] text-white/75 cursor-pointer">
          <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} className="accent-[#02C0CC]" />
          Transparent background
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          <div>
            <span className="block text-[10px] text-white/45 mb-0.5">Size</span>
            <select value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-full h-8 rounded-lg bg-white/[0.05] border border-white/10 px-1.5 text-[11px] text-white [color-scheme:dark]" aria-label="QR size">
              {[180, 240, 320, 480].map((s) => <option key={s} value={s}>{s}px</option>)}
            </select>
          </div>
          <div>
            <span className="block text-[10px] text-white/45 mb-0.5">Margin</span>
            <select value={margin} onChange={(e) => setMargin(Number(e.target.value))} className="w-full h-8 rounded-lg bg-white/[0.05] border border-white/10 px-1.5 text-[11px] text-white [color-scheme:dark]" aria-label="QR margin">
              {[0, 1, 2, 4].map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <span className="block text-[10px] text-white/45 mb-0.5">Quality</span>
            <select value={ecc} onChange={(e) => setEcc(e.target.value as QrEcc)} className="w-full h-8 rounded-lg bg-white/[0.05] border border-white/10 px-1.5 text-[11px] text-white [color-scheme:dark]" aria-label="QR error correction">
              <option value="L">Low (L)</option>
              <option value="M">Med (M)</option>
              <option value="Q">High (Q)</option>
              <option value="H">Max (H)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Live Preview & Insert / Update */}
      {activePreview && (
        <div
          className="rounded-xl border border-white/12 p-3 flex flex-col items-center"
          style={{
            background: transparent
              ? 'repeating-conic-gradient(#262833 0% 25%, #1A1C24 0% 50%) 50% / 14px 14px'
              : light,
          }}
        >
          <img src={activePreview} alt="QR code preview" className="w-[152px] h-[152px]" />
          <div className="mt-3 w-full flex gap-2">
            {selectedQr && (
              <button
                type="button"
                disabled={busy || readOnly}
                className="flex-1 h-9 rounded-xl bg-[#02C0CC] hover:brightness-110 text-[#0B0F1A] text-[12px] font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                onClick={() => commitToCanvas(true)}
              >
                <RefreshCw size={12} /> Update QR
              </button>
            )}
            <button
              type="button"
              disabled={busy || readOnly}
              className="btn-cv flex-1 h-9 px-3 text-[12px] cursor-pointer disabled:opacity-40"
              onClick={() => commitToCanvas(false)}
            >
              Add to canvas
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
