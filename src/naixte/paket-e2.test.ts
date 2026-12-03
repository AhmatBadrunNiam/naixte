import { describe, expect, it } from 'vitest'
import { createPage, createShapeElement, createTextElement } from '@/lib/types'
import { isSafeRemoteImageUrl, renderSlideToPng } from './media-vision'

describe('Paket E2 — SSRF URL Guard & Headless Sharp PNG Renderer', () => {
  it('blocks private/local/non-https URLs and allows public https image URLs', () => {
    expect(isSafeRemoteImageUrl('https://images.pexels.com/photos/123/test.jpeg')).toBe(true)
    expect(isSafeRemoteImageUrl('http://images.pexels.com/photos/123/test.jpeg')).toBe(false)
    expect(isSafeRemoteImageUrl('https://localhost/secret.png')).toBe(false)
    expect(isSafeRemoteImageUrl('https://127.0.0.1/secret.png')).toBe(false)
    expect(isSafeRemoteImageUrl('https://169.254.169.254/latest/meta-data')).toBe(false)
    expect(isSafeRemoteImageUrl('https://192.168.1.5/photo.jpg')).toBe(false)
    expect(isSafeRemoteImageUrl('https://10.0.0.8/photo.jpg')).toBe(false)
    expect(isSafeRemoteImageUrl('https://[::1]/photo.jpg')).toBe(false)
  })

  it('renders a NAIXTE page to a valid PNG buffer via sharp without a browser', async () => {
    const page = {
      ...createPage({ type: 'gradient', from: '#0F172A', to: '#1E293B', angle: 135 }),
      elements: [
        createShapeElement('rect', { x: 80, y: 80, width: 920, height: 180, fill: '#02C0CC', cornerRadius: 20 }),
        createTextElement({ x: 120, y: 130, width: 840, height: 80, text: 'NAIXTE PNG Preview', fontSize: 48, fill: '#FFFFFF' }),
      ],
    }

    const rendered = await renderSlideToPng(page, 1080, 1350, 540)
    // PNG magic bytes: 89 50 4E 47
    expect(rendered.pngBytes[0]).toBe(0x89)
    expect(rendered.pngBytes[1]).toBe(0x50)
    expect(rendered.pngBytes[2]).toBe(0x4e)
    expect(rendered.pngBytes[3]).toBe(0x47)
    expect(rendered.width).toBe(540)
    expect(rendered.height).toBe(675)
    expect(rendered.base64.length).toBeGreaterThan(200)
  })
})
